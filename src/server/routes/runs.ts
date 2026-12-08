import { Hono } from "hono";
import { DEFAULT_RUN_RETENTION_DAYS, KEY_RUNS_RETENTION, getSetting, setSetting } from "../settings";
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

type LatestRunRow = {
  id: number;
  job_id: number;
  triggered_at: number;
  source: string;
  status: string;
  http_status: number | null;
  error_message: string | null;
  gh_run_id: number | null;
  gh_state: string | null;
  gh_conclusion: string | null;
  gh_run_url: string | null;
  gh_completed_at: number | null;
  job_name: string;
};

/**
 * 每任务最新一条运行（Dashboard 预览 / 任务页卡片）。
 * 逐 job 走 idx_runs_job 索引 LIMIT 1，不做 ROW_NUMBER() 全表扫描：
 * 旧写法对全部保留 runs 算窗口函数只返回 10 行，Dashboard 每 30 秒
 * 自动刷新，runs 越多烧得越多。limit 缺省 10（Dashboard），任务页传 100。
 */
runRoutes.get("/latest-by-job", async (c) => {
  const limit = Math.min(100, Math.max(1, Number(c.req.query("limit") ?? 10) || 10));
  const jobRows = await c.env.DB.prepare("SELECT id, name FROM jobs").all<{ id: number; name: string }>();
  const jobs = jobRows.results ?? [];
  const latest = await Promise.all(
    jobs.map(async (job) => {
      const row = await c.env.DB.prepare(
        `SELECT id, job_id, triggered_at, source, status, http_status, error_message,
                gh_run_id, gh_state, gh_conclusion, gh_run_url, gh_completed_at
         FROM runs WHERE job_id=? ORDER BY triggered_at DESC, id DESC LIMIT 1`,
      )
        .bind(job.id)
        .first<Omit<LatestRunRow, "job_name">>();
      return row ? { ...row, job_name: job.name } : null;
    }),
  );
  const rows = latest
    .filter((r): r is LatestRunRow => r !== null)
    .sort((a, b) => b.triggered_at - a.triggered_at || b.id - a.id)
    .slice(0, limit);
  return c.json({ ok: true, data: { rows } });
});

runRoutes.get("/", async (c) => {
  const jobId = Number(c.req.query("job_id") ?? 0);
  // 页码封顶：OFFSET 越深扫描越多，自动刷新下防深分页烧读额度
  const page = Math.min(200, Math.max(1, Number(c.req.query("page") ?? 1) || 1));
  // 旧链接可能带 gh= 参数（上一版的两段式筛选），按同语义迁移
  const statusKey = c.req.query("status") ?? c.req.query("gh") ?? "";
  const statusCond = Object.hasOwn(STATUS_FILTERS, statusKey) ? STATUS_FILTERS[statusKey] : undefined;
  const offset = (page - 1) * PAGE_SIZE;
  const conds: string[] = [];
  const binds: (number | string)[] = [];
  if (jobId > 0) { conds.push("r.job_id=?"); binds.push(jobId); }
  if (statusCond) conds.push(statusCond);
  const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";

  // count=0：自动刷新只取当前页行，不重算总数（COUNT(*) 要扫全部匹配行，
  // 每 30 秒一次纯属烧额度）；总数只在首屏/筛选/翻页时算。
  const withCount = c.req.query("count") !== "0";
  const cnt = withCount
    ? await c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM runs r ${where}`)
        .bind(...binds)
        .first<{ cnt: number }>()
    : null;
  const rows = await c.env.DB.prepare(
    `SELECT r.*, j.name AS job_name FROM runs r LEFT JOIN jobs j ON r.job_id=j.id ${where} ORDER BY r.triggered_at DESC, r.id DESC LIMIT ? OFFSET ?`,
  )
    .bind(...binds, PAGE_SIZE, offset)
    .all();
  return c.json({ ok: true, data: { total: cnt?.cnt ?? null, page, rows: rows.results ?? [] } });
});

runRoutes.get("/retention", async (c) => {
  const v = await getSetting(c.env, KEY_RUNS_RETENTION);
  const days = Number(v);
  return c.json({ ok: true, data: { days: Number.isFinite(days) && days > 0 ? days : DEFAULT_RUN_RETENTION_DAYS } });
});

runRoutes.put("/retention", async (c) => {
  const body = (await parseJsonObject(c)) as { days?: unknown } | null;
  if (!body) return c.json({ ok: false, error: "请求体必须是 JSON 对象" }, 400);
  const days = body.days;
  if (!Number.isInteger(days) || (days as number) < 1 || (days as number) > 3650) {
    return c.json({ ok: false, error: "保留期必须是 1-3650 的整数（天）" }, 400);
  }
  await setSetting(c.env, KEY_RUNS_RETENTION, String(days));
  return c.json({ ok: true, data: { days } });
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
