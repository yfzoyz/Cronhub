import { Hono } from "hono";
import { requireApiToken } from "./api-token";
import { decryptText } from "../crypto";
import { encodeRepo, encodeWorkflowId } from "../github";
import { drainBody } from "../http";
import { parseJsonObject } from "../body";
import { isValidRepo, isValidWorkflow } from "../repo";
import type { AccountRow, Env, JobRow } from "../types";

// 定位字段校验：与 jobs.ts 同口径，见 ../repo。
const PLATFORM_RE = /^[a-z0-9_-]+$/i;

/** 脚本回写下次运行时间：被触发的 workflow 脚本运行结束后，把自己算出的
 * 精确下次运行时间回写到调度器（调度类型为「脚本回写」的任务专用）。
 * 鉴权走 API 令牌（requireApiToken，含按 IP 限流）。
 *
 * 请求体（JSON）：
 *   任务定位（三选一）：
 *     - job_id: number
 *     - repo + workflow: "owner/repo" + workflow 文件名
 *     - platform + account: 如 "hax" + "F1"，等价 workflow="hax_f1.yml"
 *       （兼容已有的续期脚本回写格式，repo 可选）
 *   时间（二选一）：
 *     - next_run_utc: ISO 字符串，如 "2026-12-05T04:15:00Z"
 *     - next_run_at: 毫秒 epoch
 *
 * 语义：回写时间覆盖调度器派发时写入的兜底临时时间；已过去的时间钳制
 * 到 now+5 分钟（避免脚本反复回写过去时间形成热循环）；超过 366 天拒绝。
 * 仅调度类型为 script 的任务接受回写，其余返回 400，避免与规则调度打架。
 */
const reportRoutes = new Hono<{ Bindings: Env }>();
reportRoutes.use("*", requireApiToken());

const MIN_LEAD_MS = 5 * 60_000;
const MAX_LEAD_MS = 366 * 24 * 3600_000;

reportRoutes.post("/", async (c) => {
  const body = await parseJsonObject(c);
  if (!body) return c.json({ ok: false, error: "请求体必须是 JSON 对象" }, 400);

  // ---- 解析回写时间 ----
  let ts = NaN;
  if (typeof body.next_run_at === "number") ts = body.next_run_at;
  else if (typeof body.next_run_utc === "string") ts = Date.parse(body.next_run_utc);
  else if (typeof body.next_run_at === "string") ts = Date.parse(body.next_run_at);
  if (!Number.isFinite(ts)) return c.json({ ok: false, error: "缺少有效的 next_run_utc / next_run_at" }, 400);
  const now = Date.now();
  if (ts - now > MAX_LEAD_MS) return c.json({ ok: false, error: "下次运行时间超过 366 天，拒绝回写" }, 400);
  if (ts <= now) ts = now + MIN_LEAD_MS;

  // ---- 定位任务 ----
  let job: JobRow | null = null;
  if (typeof body.job_id === "number" && Number.isInteger(body.job_id)) {
    job = await c.env.DB.prepare("SELECT * FROM jobs WHERE id=?").bind(body.job_id).first<JobRow>();
  } else {
    let workflow = typeof body.workflow === "string" ? body.workflow.trim() : "";
    if (!workflow && typeof body.platform === "string" && typeof body.account === "string") {
      const platform = body.platform.trim(), account = body.account.trim();
      if (!PLATFORM_RE.test(platform) || !PLATFORM_RE.test(account))
        return c.json({ ok: false, error: "platform/account 格式非法" }, 400);
      workflow = `${platform.toLowerCase()}_${account.toLowerCase()}.yml`;
    }
    if (!workflow) return c.json({ ok: false, error: "缺少任务定位（job_id 或 workflow 或 platform+account）" }, 400);
    if (!isValidWorkflow(workflow))
      return c.json({ ok: false, error: "workflow 格式非法" }, 400);
    const repo = typeof body.repo === "string" ? body.repo.trim() : "";
    if (repo && !isValidRepo(repo))
      return c.json({ ok: false, error: "repo 格式应为 owner/repo" }, 400);
    const rows = repo
      ? await c.env.DB.prepare("SELECT * FROM jobs WHERE workflow_id=? AND repo=?").bind(workflow, repo).all<JobRow>()
      : await c.env.DB.prepare("SELECT * FROM jobs WHERE workflow_id=?").bind(workflow).all<JobRow>();
    const list = rows.results ?? [];
    if (list.length > 1)
      return c.json({ ok: false, error: `workflow=${workflow} 匹配到多个任务，请带 repo 区分` }, 400);
    job = list[0] ?? null;

    // 下拉创建的任务 workflow_id 存的是 GitHub 数字 ID 而非文件名：
    // 按文件名未命中时，用该仓库任一任务的 PAT 向 GitHub 反查数字 ID 再匹配。
    if (!job && repo && /\.ya?ml$/.test(workflow)) {
      try {
        const cand = await c.env.DB.prepare("SELECT * FROM jobs WHERE repo=?").bind(repo).all<JobRow>();
        const cands = cand.results ?? [];
        const accId = cands[0]?.account_id;
        if (accId != null) {
          const acc = await c.env.DB.prepare("SELECT * FROM accounts WHERE id=?").bind(accId).first<AccountRow>();
          if (acc?.token_encrypted) {
            const token = await decryptText(acc.token_encrypted, c.env.TOKEN_ENC_KEY);
            const r = await fetch(`https://api.github.com/repos/${encodeRepo(repo)}/actions/workflows/${encodeWorkflowId(workflow)}`, {
              headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "cronhub" },
              signal: AbortSignal.timeout(15_000),
            });
            if (r.ok) {
              const d = (await r.json()) as { id?: number };
              if (d.id) job = cands.find((j) => j.workflow_id === String(d.id)) ?? null;
            } else {
              await drainBody(r);
            }
          }
        }
      } catch { /* 反查失败按未找到处理 */ }
    }
  }
  if (!job) return c.json({ ok: false, error: "未找到对应任务" }, 404);

  // ---- 仅脚本回写类型接受回写 ----
  let ruleType = "";
  try {
    ruleType = (JSON.parse(job.schedule_json) as { type?: string }).type ?? "";
  } catch { /* 损坏的 schedule_json 按非 script 处理 */ }
  if (ruleType !== "script")
    return c.json({ ok: false, error: `任务「${job.name}」的调度类型不是脚本回写（当前 ${ruleType || "未知"}），拒绝回写` }, 400);

  await c.env.DB.prepare("UPDATE jobs SET next_run_at=?, last_report_at=?, updated_at=? WHERE id=?")
    .bind(ts, now, now, job.id)
    .run();
  // 落账到运行记录：挂该任务触发时刻不晚于回写时刻的最近一行（就是刚跑完
  // 这轮；同一轮重复回写以最后一次为准，与 jobs.next_run_at 一致）。手动/外部
  // 触发没有派发记录时查不到行，只更新上面的 jobs 字段，状态判定照样认。
  const latest = await c.env.DB.prepare(
    "SELECT id FROM runs WHERE job_id=? AND triggered_at<=? ORDER BY triggered_at DESC, id DESC LIMIT 1",
  ).bind(job.id, now).first<{ id: number }>();
  if (latest) {
    await c.env.DB.prepare("UPDATE runs SET reported_at=?, reported_next_run_at=? WHERE id=?")
      .bind(now, ts, latest.id)
      .run();
  }
  return c.json({ ok: true, data: { job_id: job.id, next_run_at: ts } });
});

export default reportRoutes;
