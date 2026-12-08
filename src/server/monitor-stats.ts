// 监控心跳统计：一条条件聚合 GROUP BY，替代各路由原先各自写的
// 同款查询（列表、状态页）与 8 条标量子查询（详情页 /:id/stats）。
// 只扫一次有界窗口（created_at>=?），不随表长大；详见 monitor.hotqueries.test.ts。
// 注意：7 天窗口本身仍随探测量放大（1 分钟监控稳态约 1 万行/个），
// 列表/状态页走 15 分钟 isolate 级缓存（cacheMs），页面长时间打开也不会
// 每分钟重扫；详情页不缓存，打开/刷新时算最新值。
import type { Env } from "./types";

export const DAY = 24 * 3600 * 1000;

export type MonitorStatsRow = {
  monitor_id: number;
  t24: number | null;
  u24: number | null;
  t7: number | null;
  u7: number | null;
  /** 仅 with30d 时有值（30 天窗口的总数/成功数） */
  t30: number | null;
  u30: number | null;
  avg_latency_24h: number | null;
  /** 仅 with30d 时有值（24h 成功心跳的最大延迟） */
  max_latency_24h: number | null;
};

type CacheEntry = { at: number; promise: Promise<Map<number, MonitorStatsRow>> };
const cache = new Map<string, CacheEntry>();

/** 测试隔离用：清掉模块级缓存 */
export function _resetMonitorStatsCache(): void {
  cache.clear();
}

/**
 * 逐监控取心跳统计。with30d=false：7 天窗口（列表/状态页）；
 * with30d=true：30 天窗口并多算 t30/u30/max_latency_24h（详情页）。
 * 无心跳的监控不在返回的 Map 里，调用方按 0/null 处理。
 * cacheMs>0 时同一组监控在 TTL 内只扫一次（并发请求共享同一 Promise）。
 */
export async function fetchMonitorStats(
  env: Env,
  ids: number[],
  now: number,
  with30d = false,
  cacheMs = 0,
): Promise<Map<number, MonitorStatsRow>> {
  const load = async (): Promise<Map<number, MonitorStatsRow>> => {
    const out = new Map<number, MonitorStatsRow>();
    if (ids.length === 0) return out;
    const placeholders = ids.map(() => "?").join(",");
    const extra = with30d
      ? `,
       SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS t30,
       SUM(CASE WHEN created_at>=? AND status='up' THEN 1 ELSE 0 END) AS u30,
       MAX(CASE WHEN created_at>=? AND status='up' THEN latency_ms END) AS max_latency_24h`
      : "";
    const rows = await env.DB.prepare(
      `SELECT monitor_id,
       SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS t24,
       SUM(CASE WHEN created_at>=? AND status='up' THEN 1 ELSE 0 END) AS u24,
       SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS t7,
       SUM(CASE WHEN created_at>=? AND status='up' THEN 1 ELSE 0 END) AS u7,
       CAST(AVG(CASE WHEN created_at>=? AND status='up' THEN latency_ms END) AS INTEGER) AS avg_latency_24h
       ${extra}
     FROM heartbeats WHERE monitor_id IN (${placeholders}) AND created_at>=?
     GROUP BY monitor_id`,
    )
      .bind(
        now - DAY,
        now - DAY,
        now - 7 * DAY,
        now - 7 * DAY,
        now - DAY,
        ...(with30d ? [now - 30 * DAY, now - 30 * DAY, now - DAY] : []),
        ...ids,
        now - (with30d ? 30 : 7) * DAY,
      )
      .all<MonitorStatsRow>();
    for (const r of rows.results ?? []) {
      out.set(r.monitor_id, {
        monitor_id: r.monitor_id,
        t24: r.t24 ?? null,
        u24: r.u24 ?? null,
        t7: r.t7 ?? null,
        u7: r.u7 ?? null,
        t30: r.t30 ?? null,
        u30: r.u30 ?? null,
        avg_latency_24h: r.avg_latency_24h ?? null,
        max_latency_24h: r.max_latency_24h ?? null,
      });
    }
    return out;
  };
  if (cacheMs <= 0 || ids.length === 0) return load();
  const key = `${with30d ? 30 : 7}:${[...ids].sort((a, b) => a - b).join(",")}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < cacheMs) return hit.promise;
  const promise = load();
  cache.set(key, { at: Date.now(), promise });
  promise.catch(() => {
    if (cache.get(key)?.promise === promise) cache.delete(key);
  });
  return promise;
}
