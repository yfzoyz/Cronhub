import type { Env } from "./types";

export type BeatRow = {
  id: number;
  created_at: number;
  status: string;
  http_status: number | null;
  latency_ms: number | null;
  error_message: string | null;
};

type CacheEntry = { at: number; promise: Promise<Map<number, BeatRow[]>> };
const cache = new Map<string, CacheEntry>();

/** 测试隔离用：清掉模块级缓存 */
export function _resetBeatsCache(): void {
  cache.clear();
}

/**
 * 取每监控最新 per 条心跳（旧→新排序，无心跳的监控返回空数组）。
 * 逐监控走索引 LIMIT（idx_heartbeats_monitor），不做全表 ROW_NUMBER()：
 * 旧写法先对整张 heartbeats 表算窗口函数再过滤 rn，表越大每次读的行越多
 * （曾占 D1 当天读行数的 5.84M/7.94M）；这里每监控只读 per 行。
 * cacheMs>0 时走 isolate 级缓存（公开状态页用，吸收高频轮询/机器人请求）；
 * 管理端默认不缓存，手动探测后立即能看到新心跳。
 */
export async function fetchLatestBeats(
  env: Env,
  monitorIds: number[],
  per: number,
  cacheMs = 0,
): Promise<Map<number, BeatRow[]>> {
  const load = async (): Promise<Map<number, BeatRow[]>> => {
    const out = new Map<number, BeatRow[]>();
    await Promise.all(
      monitorIds.map(async (id) => {
        const rows = await env.DB.prepare(
          `SELECT id, created_at, status, http_status, latency_ms, error_message
           FROM heartbeats WHERE monitor_id=? ORDER BY created_at DESC, id DESC LIMIT ?`,
        )
          .bind(id, per)
          .all<BeatRow>();
        const list = (rows.results ?? []).slice().sort((a, b) => a.created_at - b.created_at || a.id - b.id);
        out.set(id, list);
      }),
    );
    return out;
  };
  if (cacheMs <= 0) return load();
  const key = `${per}:${[...monitorIds].sort((a, b) => a - b).join(",")}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < cacheMs) return hit.promise;
  const promise = load();
  cache.set(key, { at: Date.now(), promise });
  // 加载失败不缓存，下次请求重试
  promise.catch(() => {
    if (cache.get(key)?.promise === promise) cache.delete(key);
  });
  return promise;
}
