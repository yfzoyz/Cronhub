// 监控心跳统计：小时预聚合（heartbeat_hourly，触发器维护）+ 边界原始扫描。
// 整小时部分只扫汇总行（7 天 = 168 行/监控），与心跳条数、探测频率无关；
// 窗口头尾不满一小时的片段扫原始 heartbeats 补齐，口径与旧的逐条
// 条件聚合完全一致。列表另加 15 分钟 isolate 级缓存，
// 页面长时间打开也不会反复查；详情页不缓存。
import type { Env } from "./types";

export const DAY = 24 * 3600 * 1000;
const HOUR = 3600 * 1000;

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

type PartialRow = {
  monitor_id: number;
  t24: number | null;
  u24: number | null;
  t7: number | null;
  u7: number | null;
  t30: number | null;
  u30: number | null;
  lat_sum24: number | null;
  lat_count24: number | null;
  max24: number | null;
};

type CacheEntry = { at: number; promise: Promise<Map<number, MonitorStatsRow>> };
const cache = new Map<string, CacheEntry>();

/** 测试隔离用：清掉模块级缓存 */
export function _resetMonitorStatsCache(): void {
  cache.clear();
}

const ceilHour = (t: number) => Math.ceil(t / HOUR) * HOUR;
const floorHour = (t: number) => Math.floor(t / HOUR) * HOUR;

/**
 * 逐监控取心跳统计。with30d=false：7 天窗口（列表）；
 * with30d=true：30 天窗口并多算 t30/u30/max_latency_24h（详情页）。
 * 无心跳的监控不在返回的 Map 里，调用方按 0/null 处理。
 * cacheMs>0 时同一组监控在 TTL 内只查一次（并发请求共享同一 Promise）。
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
    const start24 = now - DAY;
    const start7 = now - 7 * DAY;
    const start30 = now - 30 * DAY;
    const outerStart = with30d ? start30 : start7;
    const floorNow = floorHour(now);
    const placeholders = ids.map(() => "?").join(",");

    // ① 整小时部分：扫预聚合汇总行（每监控至多 168/720 行）
    const rollupRows = await env.DB.prepare(
      `SELECT monitor_id,
         SUM(CASE WHEN hour_start>=? THEN total ELSE 0 END) AS t24,
         SUM(CASE WHEN hour_start>=? THEN up ELSE 0 END) AS u24,
         SUM(CASE WHEN hour_start>=? THEN total ELSE 0 END) AS t7,
         SUM(CASE WHEN hour_start>=? THEN up ELSE 0 END) AS u7,
         SUM(CASE WHEN hour_start>=? THEN total ELSE 0 END) AS t30,
         SUM(CASE WHEN hour_start>=? THEN up ELSE 0 END) AS u30,
         SUM(CASE WHEN hour_start>=? THEN latency_sum ELSE 0 END) AS lat_sum24,
         SUM(CASE WHEN hour_start>=? THEN latency_count ELSE 0 END) AS lat_count24,
         MAX(CASE WHEN hour_start>=? THEN max_latency END) AS max24
       FROM heartbeat_hourly
       WHERE monitor_id IN (${placeholders}) AND hour_start>=? AND hour_start<?
       GROUP BY monitor_id`,
    )
      .bind(
        ceilHour(start24), ceilHour(start24),
        ceilHour(start7), ceilHour(start7),
        ceilHour(start30), ceilHour(start30),
        ceilHour(start24), ceilHour(start24), ceilHour(start24),
        ...ids,
        ceilHour(outerStart), floorNow,
      )
      .all<PartialRow>();
    const partial = new Map<number, PartialRow>();
    for (const r of rollupRows.results ?? []) partial.set(r.monitor_id, r);

    // ② 边界片段：各窗口起始的不满一小时 + 当前小时，逐监控走索引范围扫。
    // 每片段至多一小时的心跳（1 分钟监控 60 条），与保留期长度无关。
    // 片段带标记：起始片段只补它自己那个窗口（更宽窗口的整小时汇总
    // 已包含该小时桶，重复计入会双算），当前小时片段补全部窗口。
    const segmentDefs: Array<{ start: number; tag: number }> = with30d
      ? [{ start: start30, tag: 30 }, { start: start7, tag: 7 }, { start: start24, tag: 24 }]
      : [{ start: start7, tag: 7 }, { start: start24, tag: 24 }];
    const segments: Array<{ start: number; end: number | null; tag: number }> = segmentDefs
      .filter(({ start }) => ceilHour(start) > start)
      .map(({ start, tag }) => ({ start, end: ceilHour(start), tag }));
    segments.push({ start: floorNow, end: null, tag: 0 });
    const segmentSql = segments
      .map(({ end, tag }) =>
        end === null
          ? `SELECT created_at, status, latency_ms, ${tag} AS seg FROM heartbeats WHERE monitor_id=? AND created_at>=?`
          : `SELECT created_at, status, latency_ms, ${tag} AS seg FROM heartbeats WHERE monitor_id=? AND created_at>=? AND created_at<?`,
      )
      .join(" UNION ALL ");
    await Promise.all(
      ids.map(async (id) => {
        const binds: number[] = [];
        for (const { start: segStart, end: segEnd } of segments) {
          binds.push(id, segStart);
          if (segEnd !== null) binds.push(segEnd);
        }
        const raw = await env.DB.prepare(
          `SELECT
             SUM(CASE WHEN seg IN (24, 0) THEN 1 ELSE 0 END) AS t24,
             SUM(CASE WHEN seg IN (24, 0) AND status='up' THEN 1 ELSE 0 END) AS u24,
             SUM(CASE WHEN seg IN (7, 0) THEN 1 ELSE 0 END) AS t7,
             SUM(CASE WHEN seg IN (7, 0) AND status='up' THEN 1 ELSE 0 END) AS u7,
             SUM(CASE WHEN seg IN (30, 0) THEN 1 ELSE 0 END) AS t30,
             SUM(CASE WHEN seg IN (30, 0) AND status='up' THEN 1 ELSE 0 END) AS u30,
             COALESCE(SUM(CASE WHEN seg IN (24, 0) AND status='up' THEN latency_ms END), 0) AS lat_sum24,
             COUNT(CASE WHEN seg IN (24, 0) AND status='up' THEN latency_ms END) AS lat_count24,
             MAX(CASE WHEN seg IN (24, 0) AND status='up' THEN latency_ms END) AS max24
           FROM (${segmentSql})`,
        )
          .bind(...binds)
          .first<Omit<PartialRow, "monitor_id">>();
        const base = partial.get(id);
        const merged: PartialRow = {
          monitor_id: id,
          t24: (base?.t24 ?? 0) + (raw?.t24 ?? 0),
          u24: (base?.u24 ?? 0) + (raw?.u24 ?? 0),
          t7: (base?.t7 ?? 0) + (raw?.t7 ?? 0),
          u7: (base?.u7 ?? 0) + (raw?.u7 ?? 0),
          t30: (base?.t30 ?? 0) + (raw?.t30 ?? 0),
          u30: (base?.u30 ?? 0) + (raw?.u30 ?? 0),
          lat_sum24: (base?.lat_sum24 ?? 0) + (raw?.lat_sum24 ?? 0),
          lat_count24: (base?.lat_count24 ?? 0) + (raw?.lat_count24 ?? 0),
          max24:
            base?.max24 == null ? (raw?.max24 ?? null)
            : raw?.max24 == null ? base.max24
            : Math.max(base.max24, raw.max24),
        };
        partial.set(id, merged);
      }),
    );

    for (const id of ids) {
      const r = partial.get(id);
      if (!r) continue;
      const outerTotal = with30d ? (r.t30 ?? 0) : (r.t7 ?? 0);
      if (outerTotal <= 0) continue;
      const latCount = r.lat_count24 ?? 0;
      out.set(id, {
        monitor_id: id,
        t24: r.t24 ?? 0,
        u24: r.u24 ?? 0,
        t7: r.t7 ?? 0,
        u7: r.u7 ?? 0,
        t30: with30d ? (r.t30 ?? 0) : null,
        u30: with30d ? (r.u30 ?? 0) : null,
        avg_latency_24h: latCount > 0 ? Math.trunc((r.lat_sum24 ?? 0) / latCount) : null,
        max_latency_24h: with30d ? (r.max24 ?? null) : null,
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
