import { Hono } from "hono";
import { computeNextRun, isValidTimezone, validateSchedule, type ScheduleRule } from "../schedule";
import { triggerJobOnce } from "../scheduler";
import { parseIdParam, parseJsonObject } from "../body";
import { isValidRef, isValidRepo, isValidWorkflow } from "../repo";
import { writebackStatus, writebackTrackedSince, type LatestRunForReport } from "../report-status";
import type { Env, JobRow } from "../types";

const jobRoutes = new Hono<{ Bindings: Env }>();

/** 查一组 id 在指定表中缺失的那些（联动任务/通知渠道可能被并发删除）。
 * 调用方自行拼错误文案（去重与否各处口径不同，见 assertChannelsExist / assertLinkJobsExist）。 */
export async function findMissingIds(env: Env, table: "jobs" | "notify_channels", ids: Array<number | null>): Promise<number[]> {
  const real = ids.filter((x): x is number => typeof x === "number");
  if (real.length === 0) return [];
  const rows = await env.DB.prepare(`SELECT id FROM ${table}`).all<{ id: number }>();
  const known = new Set((rows.results ?? []).map((r) => r.id));
  return real.filter((id) => !known.has(id));
}

/** 校验所选通知渠道都存在（渠道可能被并发删除）；返回错误文案或 null。
 * 任务的失败通知与监控的状态变化通知共用同一组渠道。 */
export async function assertChannelsExist(env: Env, idsJson: string | null): Promise<string | null> {
  if (!idsJson) return null;
  const ids = JSON.parse(idsJson) as number[];
  const missing = await findMissingIds(env, "notify_channels", ids);
  return missing.length ? `通知渠道不存在（id: ${missing.join(", ")}），请重新选择` : null;
}

/** 布尔归一：enabled 缺省开（仅 0/false 关），notify 缺省关（仅 1/true 开）。任务/监控共用。 */
export const enabledFlag = (v: unknown): number => (v === 0 || v === false ? 0 : 1);
export const notifyFlag = (v: unknown): number => (v === 1 || v === true ? 1 : 0);

/** 通知渠道多选解析：正整数去重后序列化 JSON；缺省/空 = 全部渠道（NULL）。 */
export function parseNotifyChannelIds(v: unknown): string | null {
  if (!Array.isArray(v)) return null;
  const ids = [...new Set(v.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  return ids.length ? JSON.stringify(ids) : null;
}

/** 时区字段校验：空 = NULL，非空必须是合法 IANA 时区名。 */
export function parseTimezoneField(v: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (typeof v !== "string" || !v.trim()) return { ok: true, value: null };
  const timezone = v.trim();
  if (!isValidTimezone(timezone)) return { ok: false, error: "时区名称无效（应为 IANA 时区，如 Asia/Shanghai）" };
  return { ok: true, value: timezone };
}

/** 手动拖动排序路由：ids 为拖动后的完整顺序，依次写入 sort_order 0..n-1。
 * 必须注册在 PUT /:id 之前，否则 "reorder" 会被当作 id。 */
export function registerReorderRoute(
  routes: Hono<{ Bindings: Env }>,
  table: "jobs" | "monitors",
  notFoundError: string,
): void {
  routes.put("/reorder", async (c) => {
    const body = await parseJsonObject(c);
    const ids = body?.ids;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 1000
      || !ids.every((x) => Number.isInteger(x) && (x as number) > 0)
      || new Set(ids).size !== ids.length) {
      return c.json({ ok: false, error: "ids 必须是不重复的正整数数组" }, 400);
    }
    const found = await c.env.DB.prepare(
      `SELECT COUNT(*) AS n FROM ${table} WHERE id IN (${ids.map(() => "?").join(",")})`,
    ).bind(...ids).first<{ n: number }>();
    if (!found || found.n !== ids.length) {
      return c.json({ ok: false, error: notFoundError }, 404);
    }
    await c.env.DB.batch(ids.map((id, i) =>
      c.env.DB.prepare(`UPDATE ${table} SET sort_order=? WHERE id=?`).bind(i, id)));
    return c.json({ ok: true, data: { ids } });
  });
}

type JobInput = {
  name: string;
  account_id: number;
  repo: string;
  trigger_type: "workflow_dispatch" | "repository_dispatch";
  workflow_id: string | null;
  event_type: string | null;
  ref: string | null;
  inputs_json: string | null;
  notify: number;
  notify_channel_ids: string | null;
  timezone: string | null;
};

function validateJobBody(body: Record<string, unknown>): { ok: true; data: JobInput; schedule: ScheduleRule; enabled: number } | { ok: false; error: string } {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 100) return { ok: false, error: "任务名必填（≤100 字）" };
  const account_id = Number(body.account_id);
  if (!Number.isInteger(account_id) || account_id < 1) return { ok: false, error: "请选择账号" };
  const repo = typeof body.repo === "string" ? body.repo.trim() : "";
  if (!isValidRepo(repo)) return { ok: false, error: "仓库格式应为 owner/repo" };
  const trigger_type = body.trigger_type;
  if (trigger_type !== "workflow_dispatch" && trigger_type !== "repository_dispatch")
    return { ok: false, error: "触发类型必须是 workflow_dispatch / repository_dispatch" };

  let workflow_id: string | null = null;
  let event_type: string | null = null;
  let ref: string | null = null;
  if (trigger_type === "workflow_dispatch") {
    workflow_id = typeof body.workflow_id === "string" ? body.workflow_id.trim() : "";
    if (!isValidWorkflow(workflow_id))
      return { ok: false, error: "请填写 workflow 文件名（如 run.yml）或 workflow ID" };
    ref = typeof body.ref === "string" && body.ref.trim() ? body.ref.trim() : "main";
    if (!isValidRef(ref)) return { ok: false, error: "分支 / 标签名非法（如 main、feature/x、v1.0）" };
  } else {
    event_type = typeof body.event_type === "string" ? body.event_type.trim() : "";
    if (!event_type || event_type.length > 100) return { ok: false, error: "请填写 repository_dispatch 事件类型" };
  }

  let inputs_json: string | null = null;
  if (typeof body.inputs_json === "string" && body.inputs_json.trim()) {
    try {
      const v = JSON.parse(body.inputs_json);
      if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error();
    } catch {
      return { ok: false, error: "inputs / payload 必须是 JSON 对象" };
    }
    inputs_json = body.inputs_json.trim();
  }

  const sv = validateSchedule(body.schedule);
  if (!sv.ok) return { ok: false, error: sv.error };

  const enabled = enabledFlag(body.enabled);
  // 失败通知默认关闭，需要显式开启
  const notify = notifyFlag(body.notify);
  const notify_channel_ids = parseNotifyChannelIds(body.notify_channel_ids);
  const tz = parseTimezoneField(body.timezone);
  if (!tz.ok) return { ok: false, error: tz.error };
  const timezone = tz.value;
  return { ok: true, data: { name, account_id, repo, trigger_type, workflow_id, event_type, ref, inputs_json, notify, notify_channel_ids, timezone }, schedule: sv.rule, enabled };
}

jobRoutes.get("/", async (c) => {
  const rows = await c.env.DB.prepare(
    "SELECT j.*, a.name AS account_name FROM jobs j LEFT JOIN accounts a ON j.account_id=a.id ORDER BY j.enabled DESC, j.sort_order ASC, j.id DESC",
  ).all<JobRow & { account_name: string | null }>();
  const jobs = rows.results ?? [];
  // 脚本回写状态现算（report-status.ts）：只有 script 任务逐个走 idx_runs_job
  // 取最近一次运行，其余任务 writeback=null，列表成本只随脚本任务数增长。
  const now = Date.now();
  const trackedSince = jobs.length ? await writebackTrackedSince(c.env) : 0;
  const data = [];
  for (const job of jobs) {
    let writeback = writebackStatus(job, null, now, trackedSince);
    if (writeback) {
      const latest = await c.env.DB.prepare(
        "SELECT triggered_at, gh_state, gh_completed_at, reported_at FROM runs WHERE job_id=? ORDER BY triggered_at DESC, id DESC LIMIT 1",
      ).bind(job.id).first<LatestRunForReport>();
      writeback = writebackStatus(job, latest, now, trackedSince);
    }
    data.push({ ...job, writeback });
  }
  return c.json({ ok: true, data });
});

jobRoutes.post("/", async (c) => {
  const body = await parseJsonObject(c);
  if (!body) return c.json({ ok: false, error: "请求体必须是 JSON 对象" }, 400);
  const v = validateJobBody(body);
  if (!v.ok) return c.json({ ok: false, error: v.error }, 400);
  const acc = await c.env.DB.prepare("SELECT id FROM accounts WHERE id=?").bind(v.data.account_id).first();
  if (!acc) return c.json({ ok: false, error: "所选账号不存在" }, 400);
  const chErr = await assertChannelsExist(c.env, v.data.notify_channel_ids);
  if (chErr) return c.json({ ok: false, error: chErr }, 400);

  const now = Date.now();
  const next_run_at = computeNextRun(v.schedule, now, Math.random, v.data.timezone ?? undefined);
  const job = await c.env.DB.prepare(
    "INSERT INTO jobs (name, account_id, repo, trigger_type, workflow_id, event_type, ref, inputs_json, schedule_json, notify, notify_channel_ids, timezone, enabled, sort_order, next_run_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,(SELECT COALESCE(MIN(sort_order), 0) - 1 FROM jobs),?,?,?) RETURNING *",
  )
    .bind(v.data.name, v.data.account_id, v.data.repo, v.data.trigger_type, v.data.workflow_id, v.data.event_type,
      v.data.ref, v.data.inputs_json, JSON.stringify(v.schedule), v.data.notify, v.data.notify_channel_ids, v.data.timezone, v.enabled, next_run_at, now, now)
    .first<JobRow>();
  return c.json({ ok: true, data: job }, 201);
});

registerReorderRoute(jobRoutes, "jobs", "任务不存在");

jobRoutes.put("/:id", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id 必须是正整数" }, 400);
  const job = await c.env.DB.prepare("SELECT * FROM jobs WHERE id=?").bind(id).first<JobRow>();
  if (!job) return c.json({ ok: false, error: "任务不存在" }, 404);
  const body = await parseJsonObject(c);
  if (!body) return c.json({ ok: false, error: "请求体必须是 JSON 对象" }, 400);
  const v = validateJobBody(body);
  if (!v.ok) return c.json({ ok: false, error: v.error }, 400);
  const acc = await c.env.DB.prepare("SELECT id FROM accounts WHERE id=?").bind(v.data.account_id).first();
  if (!acc) return c.json({ ok: false, error: "所选账号不存在" }, 400);
  const chErr = await assertChannelsExist(c.env, v.data.notify_channel_ids);
  if (chErr) return c.json({ ok: false, error: chErr }, 400);

  const now = Date.now();
  // 脚本回写任务编辑保留原下次时间（回写报的时间），不冲成兜底占位
  const wasScript = (() => { try { return JSON.parse(job.schedule_json).type === "script"; } catch { return false; } })();
  const next_run_at = wasScript && v.schedule.type === "script"
    ? job.next_run_at
    : computeNextRun(v.schedule, now, Math.random, v.data.timezone ?? undefined);
  await c.env.DB.prepare(
    "UPDATE jobs SET name=?, account_id=?, repo=?, trigger_type=?, workflow_id=?, event_type=?, ref=?, inputs_json=?, schedule_json=?, notify=?, notify_channel_ids=?, timezone=?, enabled=?, next_run_at=?, updated_at=? WHERE id=?",
  )
    .bind(v.data.name, v.data.account_id, v.data.repo, v.data.trigger_type, v.data.workflow_id, v.data.event_type,
      v.data.ref, v.data.inputs_json, JSON.stringify(v.schedule), v.data.notify, v.data.notify_channel_ids, v.data.timezone, v.enabled, next_run_at, now, id)
    .run();
  const updated = await c.env.DB.prepare("SELECT * FROM jobs WHERE id=?").bind(id).first<JobRow>();
  return c.json({ ok: true, data: updated });
});

jobRoutes.post("/:id/toggle", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id 必须是正整数" }, 400);
  const job = await c.env.DB.prepare("SELECT * FROM jobs WHERE id=?").bind(id).first<JobRow>();
  if (!job) return c.json({ ok: false, error: "任务不存在" }, 404);
  const newEnabled = job.enabled === 1 ? 0 : 1;
  let nextRun = job.next_run_at;
  if (newEnabled === 1) {
    // schedule_json 可能因历史数据损坏而无法解析，JSON.parse 直接抛出去就是 500。
    // 这里吞掉异常、沿用原 next_run_at：启用本身照常生效，调度器下一轮发现规则
    // 损坏会按既有逻辑跳过并推进冷却时间，任务列表里的「下次运行」暂时失真。
    try {
      const sv = validateSchedule(JSON.parse(job.schedule_json));
      if (sv.ok && !(sv.rule.type === "script" && job.next_run_at > Date.now())) nextRun = computeNextRun(sv.rule, Date.now(), Math.random, job.timezone ?? undefined);
    } catch { /* 规则损坏，保持原值 */ }
  }
  // 手动启停顺带清零 fail_streak：启停都是管理员在场操作，旧计数对下一次
  // 无人值守周期没有意义，也让「enabled=0 且 fail_streak>0」唯一表示自动停用。
  await c.env.DB.prepare("UPDATE jobs SET enabled=?, next_run_at=?, updated_at=?, fail_streak=0 WHERE id=?")
    .bind(newEnabled, nextRun, Date.now(), id).run();
  return c.json({ ok: true, data: { enabled: newEnabled, next_run_at: nextRun } });
});

jobRoutes.post("/:id/trigger", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id 必须是正整数" }, 400);
  const result = await triggerJobOnce(c.env, id, "manual");
  if ("notFound" in result) return c.json({ ok: false, error: "任务不存在" }, 404);
  // 不用 502：站点前面套 Cloudflare 时，源站 502 可能被换成 CF 的 HTML
  // 错误页，前端只剩「响应解析失败」，GitHub 的真实原因（如 workflow
  // 已禁用）就看不到了。400 能原样透传 JSON 报错。
  if (!result.ok) return c.json({ ok: false, error: result.error ?? "触发失败" }, 400);
  return c.json({ ok: true, data: null });
});

jobRoutes.delete("/:id", async (c) => {
  const id = parseIdParam(c);
  if (id === null) return c.json({ ok: false, error: "id 必须是正整数" }, 400);
  // batch 是原子事务：原先两条顺序执行，中间失败会留下「runs 删了、job 还在」的半删状态。
  // 联动引用一并置空：删除被监控联动的任务后，monitors 不留悬挂 id。
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE monitors SET on_down_job_id=NULL, updated_at=? WHERE on_down_job_id=?").bind(Date.now(), id),
    c.env.DB.prepare("UPDATE monitors SET on_up_job_id=NULL, updated_at=? WHERE on_up_job_id=?").bind(Date.now(), id),
    c.env.DB.prepare("DELETE FROM runs WHERE job_id=?").bind(id),
    c.env.DB.prepare("DELETE FROM jobs WHERE id=?").bind(id),
  ]);
  return c.json({ ok: true, data: null });
});

export default jobRoutes;
