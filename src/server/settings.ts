// settings 表读写 + 认证状态的进程内缓存。
// 缓存只为给 requireAuth 省一次数据库读：每 10 秒最多回源一次；
// 改密路由写库后立即失效缓存。
import type { Hono } from "hono";
import { parseJsonObject } from "./body";
import type { Env } from "./types";

export const KEY_PASSWORD_HASH = "admin_password_hash";
export const KEY_SESSION_EPOCH = "session_epoch";
export const KEY_RUNS_RETENTION = "runs_retention_days";
/** 调度器心跳：scheduled 入口每轮写入，仪表盘据此展示调度器是否存活 */
export const KEY_SCHEDULER_HEARTBEAT = "scheduler_last_run_at";
/** 连续失败自动停用阈值（0 = 不自动停用） */
export const KEY_AUTO_PAUSE_THRESHOLD = "notify_auto_pause_threshold";
/** 运行记录保留期默认值（天），与调度器/清理接口的兜底一致 */
export const DEFAULT_RUN_RETENTION_DAYS = 90;
/** 心跳记录保留期（天）：每监控每天最多 1440 条（1 分钟粒度），默认 30 天控制数据量 */
export const KEY_HEARTBEATS_RETENTION = "heartbeats_retention_days";
export const DEFAULT_HEARTBEAT_RETENTION_DAYS = 30;

/** 读取单个配置；无缓存（调用频率低：改密/改保留期/每分钟的调度清理）。 */
export async function getSetting(env: Env, key: string): Promise<string | null> {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key=?")
    .bind(key)
    .first<{ value: string }>();
  return row?.value ?? null;
}

type AuthState = { hash: string | null; epoch: number };

let cache: (AuthState & { at: number }) | null = null;
const CACHE_TTL = 10_000;

export async function getAuthState(env: Env): Promise<AuthState> {
  if (cache && Date.now() - cache.at < CACHE_TTL) {
    return { hash: cache.hash, epoch: cache.epoch };
  }
  const [hash, epochStr] = await Promise.all([
    getSetting(env, KEY_PASSWORD_HASH),
    getSetting(env, KEY_SESSION_EPOCH),
  ]);
  const state: AuthState = {
    hash: hash ?? null,
    epoch: Number(epochStr ?? 0) || 0,
  };
  cache = { ...state, at: Date.now() };
  return state;
}

export async function setSetting(env: Env, key: string, value: string): Promise<void> {
  await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)")
    .bind(key, value)
    .run();
}

/** 连续失败自动停用阈值；未配置/非法值收敛为 0（不自动停用） */
export async function getAutoPauseThreshold(env: Env): Promise<number> {
  try {
    const v = Number(await getSetting(env, KEY_AUTO_PAUSE_THRESHOLD));
    return Number.isInteger(v) && v >= 0 && v <= 100 ? v : 0;
  } catch {
    return 0; // 数据库瞬时错误视同未开启，不阻断调度
  }
}

// ---- 保留期（runs / heartbeats 两处接口与自动清理共用）----

/** 保留期读接口：配置值无效时回退默认天数。 */
export async function getRetentionDays(env: Env, key: string, defaultDays: number): Promise<number> {
  const days = Number(await getSetting(env, key));
  return Number.isFinite(days) && days > 0 ? days : defaultDays;
}

/** 保留期写接口的请求体校验：必须是 1-3650 的整数（天）。 */
export function parseRetentionDays(body: { days?: unknown } | null): { ok: true; days: number } | { ok: false; error: string } {
  if (!body) return { ok: false, error: "请求体必须是 JSON 对象" };
  const days = body.days;
  if (!Number.isInteger(days) || (days as number) < 1 || (days as number) > 3650) {
    return { ok: false, error: "保留期必须是 1-3650 的整数（天）" };
  }
  return { ok: true, days: days as number };
}

/** 按保留期清理旧行：runs 用 triggered_at，heartbeats 用 created_at。 */
export async function cleanupOldRows(
  env: Env,
  table: "runs" | "heartbeats",
  key: string,
  defaultDays: number,
  now: number,
): Promise<void> {
  const retentionDays = await getRetentionDays(env, key, defaultDays);
  const col = table === "runs" ? "triggered_at" : "created_at";
  await env.DB.prepare(`DELETE FROM ${table} WHERE ${col} < ?`)
    .bind(now - retentionDays * 24 * 3600 * 1000)
    .run();
}

/** 注册保留期 GET/PUT + 立即清理三条路由（runs / heartbeats 共用）。
 * failedOnly=true 时清理接口额外支持只删失败行（runs 专用分支）。 */
export function registerRetentionRoutes(
  routes: Hono<{ Bindings: Env }>,
  opts: { key: string; defaultDays: number; table: "runs" | "heartbeats"; failedOnly?: boolean },
): void {
  const col = opts.table === "runs" ? "triggered_at" : "created_at";
  routes.get("/retention", async (c) => {
    const days = await getRetentionDays(c.env, opts.key, opts.defaultDays);
    return c.json({ ok: true, data: { days } });
  });
  routes.put("/retention", async (c) => {
    const body = (await parseJsonObject(c)) as { days?: unknown } | null;
    const parsed = parseRetentionDays(body);
    if (!parsed.ok) return c.json({ ok: false, error: parsed.error }, 400);
    await setSetting(c.env, opts.key, String(parsed.days));
    return c.json({ ok: true, data: { days: parsed.days } });
  });
  routes.post("/cleanup", async (c) => {
    const body = (await parseJsonObject(c)) as { days?: unknown; failedOnly?: unknown } | null;
    if (!body) return c.json({ ok: false, error: "请求体必须是 JSON 对象" }, 400);
    // days 显式给出时必须合法，不再静默回退默认（缺省才用默认保留期）
    // 立即清理允许 0 天（清掉全部，含今天的）；自动保留期仍须 ≥1（parseRetentionDays）
    if (body.days !== undefined && (!Number.isInteger(body.days) || (body.days as number) < 0 || (body.days as number) > 3650)) {
      return c.json({ ok: false, error: "保留期必须是 0-3650 的整数（天）" }, 400);
    }
    const days = body.days === undefined ? opts.defaultDays : (body.days as number);
    const cutoff = Date.now() - days * 24 * 3600 * 1000;
    const failedOnly = opts.failedOnly === true && body.failedOnly === true;
    const r = await c.env.DB.prepare(
      // 失败口径与运行记录列表一致：触发失败 + workflow 执行失败（conclusion ≠ success）
      `DELETE FROM ${opts.table} WHERE ${col} < ?${failedOnly ? " AND (status='failed' OR (status='success' AND gh_state='done' AND COALESCE(gh_conclusion,'')!='success'))" : ""}`,
    ).bind(cutoff).run();
    return c.json({ ok: true, data: { deleted: r.meta.changes ?? 0 } });
  });
}

// ---- 公开状态页（单页）：配置 JSON 存 settings，损坏按未启用处理 ----

const KEY_STATUS_PAGE = "status_page";

export type StatusPageConfig = {
  /** 1 = 对外开放 */
  enabled: number;
  slug: string;
  title: string;
  monitor_ids: number[];
};

export async function getStatusPage(env: Env): Promise<StatusPageConfig | null> {
  const raw = await getSetting(env, KEY_STATUS_PAGE);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StatusPageConfig;
    if (!parsed || typeof parsed.slug !== "string" || !Array.isArray(parsed.monitor_ids)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function setStatusPage(env: Env, config: StatusPageConfig): Promise<void> {
  await setSetting(env, KEY_STATUS_PAGE, JSON.stringify(config));
}

export function invalidateAuthState(): void {
  cache = null;
}
