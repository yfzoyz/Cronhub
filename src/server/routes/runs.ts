import { Hono } from "hono";
import { DEFAULT_RUN_RETENTION_DAYS, KEY_RUNS_RETENTION, getRetentionDays, parseRetentionDays, setSetting } from "../settings";
import type { Env } from "../types";
import { parseJsonObject } from "../body";

const runRoutes = new Hono<{ Bindings: Env }>();
const PAGE_SIZE = 50;

/** 状态互斥：失败包含触发与执行失败；成功仅包含执行成功及未追踪的触发成功历史行。 */
const STATUS_FILTERS: Record<string, string> = {
  failed: "(r.status='failed' OR (r.status='success' AND r.gh_state='done' AND COALESCE(r.gh_conclusion,'')!='success'))",
  success: "(r.status='success' AND (r.gh_state IS NULL OR (r.gh_state='done' AND r.gh_conclusion='success')))",
  running: "(r.status='success' AND r.gh_state='running')",
  waiting: "(r.status='success' AND r.gh_state='waiting')",
  unknown: "(r.status='success' AND r.gh_state='unknown')",
};

/** Dashboard preview: one newest run per task, ordered by its latest trigger time. */
runRoutes.get("/latest-by-job", async (c) => {
  // 逐任务走 idx_runs_job 索引 LIMIT 1，不再对整张 runs 表算 ROW_NUMBER()
  // （仪表盘每 30 秒轮询，成本不再随 runs 总行数增长，只随任务数增长）
  const jobRows = await c.env.DB.prepare("SELECT id FROM jobs").all<{ id: number }>();
  const latest: Array<Record<string, unknown>> = [];
  for (const j of jobRows.results ?? []) {
    const row = await c.env.DB.prepare(
      `SELECT r.id, r.job_id, r.triggered_at, r.source, r.status, r.http_status,
         r.error_message, r.gh_run_id, r.gh_state, r.gh_conclusion, r.gh_run_url,
         r.gh_completed_at, j.name AS job_name
       FROM runs r LEFT JOIN jobs j ON j.id=r.job_id
       WHERE r.job_id=? ORDER BY r.triggered_at DESC, r.id DESC LIMIT 1`,
    )
      .bind(j.id)
      .first<Record<string, unknown>>();
    if (row) latest.push(row);
  }
  latest.sort(
    (a, b) =>
      Number(b.triggered_at) - Number(a.triggered_at) || Number(b.id) - Number(a.id),
  );
  return c.json({ ok: true, data: { rows: latest.slice(0, 10) } });
});

runRoutes.get("/", async (c) => {
  const jobId = Number(c.req.query("job_id") ?? 0);
  const page = Math.max(1, Number(c.req.query("page") ?? 1) || 1);
  // 旧链接可能带 gh= 参数（上一版的两段式筛选），按同语义迁移
  const statusKey = c.req.query("status") ?? c.req.query("gh") ?? "";
  const statusCond = Object.hasOwn(STATUS_FILTERS, statusKey) ? STATUS_FILTERS[statusKey] : undefined;
  const offset = (page - 1) * PAGE_SIZE;
  const conds: string[] = [];
  const binds: (number | string)[] = [];
  if (jobId > 0) { conds.push("r.job_id=?"); binds.push(jobId); }
  if (statusCond) conds.push(statusCond);
  const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";

  const cnt = await c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM runs r ${where}`)
    .bind(...binds)
    .first<{ cnt: number }>();
  const rows = await c.env.DB.prepare(
    `SELECT r.*, j.name AS job_name FROM runs r LEFT JOIN jobs j ON r.job_id=j.id ${where} ORDER BY r.triggered_at DESC, r.id DESC LIMIT ? OFFSET ?`,
  )
    .bind(...binds, PAGE_SIZE, offset)
    .all();
  return c.json({ ok: true, data: { total: cnt?.cnt ?? 0, page, rows: rows.results ?? [] } });
});

runRoutes.get("/retention", async (c) => {
  const days = await getRetentionDays(c.env, KEY_RUNS_RETENTION, DEFAULT_RUN_RETENTION_DAYS);
  return c.json({ ok: true, data: { days } });
});

runRoutes.put("/retention", async (c) => {
  const body = (await parseJsonObject(c)) as { days?: unknown } | null;
  const parsed = parseRetentionDays(body);
  if (!parsed.ok) return c.json({ ok: false, error: parsed.error }, 400);
  await setSetting(c.env, KEY_RUNS_RETENTION, String(parsed.days));
  return c.json({ ok: true, data: { days: parsed.days } });
});

runRoutes.post("/cleanup", async (c) => {
  const body = (await parseJsonObject(c)) as { days?: unknown; failedOnly?: unknown } | null;
  if (!body) return c.json({ ok: false, error: "请求体必须是 JSON 对象" }, 400);
  // days 显式给出时必须合法，不再静默回退默认（缺省才用默认保留期）
  if (body.days !== undefined && (!Number.isInteger(body.days) || (body.days as number) < 1 || (body.days as number) > 3650)) {
    return c.json({ ok: false, error: "保留期必须是 1-3650 的整数（天）" }, 400);
  }
  const days = body.days === undefined ? DEFAULT_RUN_RETENTION_DAYS : (body.days as number);
  const failedOnly = body.failedOnly === true;
  const cutoff = Date.now() - days * 24 * 3600 * 1000;
  const r = failedOnly
    ? await c.env.DB.prepare("DELETE FROM runs WHERE triggered_at < ? AND status='failed'").bind(cutoff).run()
    : await c.env.DB.prepare("DELETE FROM runs WHERE triggered_at < ?").bind(cutoff).run();
  return c.json({ ok: true, data: { deleted: r.meta.changes ?? 0 } });
});

export default runRoutes;
