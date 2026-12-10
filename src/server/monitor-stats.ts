// 监控心跳统计：一条条件聚合 GROUP BY，替代各路由原先各自写的
// 同款查询（列表、状态页）与 8 条标量子查询（详情页 /:id/stats）。
// 只扫一次有界窗口（created_at>=?），不随表长大；详见 monitor.hotqueries.test.ts。
import type { Env } from "./types";

const DAY = 24 * 3600 * 1000;

/** 在线率百分比：无数据（总数 0/缺失）为 null，避免 0% 误读为全部离线。 */
export function uptimePct(total: unknown, up: unknown): number | null {
  return Number(total) > 0 ? Math.round((Number(up) / Number(total)) * 100) : null;
}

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

/**
 * 逐监控取心跳统计。with30d=false：7 天窗口（列表/状态页）；
 * with30d=true：30 天窗口并多算 t30/u30/max_latency_24h（详情页）。
 * 无心跳的监控不在返回的 Map 里，调用方按 0/null 处理。
 */
export async function fetchMonitorStats(
  env: Env,
  ids: number[],
  now: number,
  with30d = false,
): Promise<Map<number, MonitorStatsRow>> {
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
}
