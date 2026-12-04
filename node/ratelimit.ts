// Workers Ratelimit binding（simple: 5 次 / 60 秒）的进程内实现。
// 单进程部署足够；进程重启计数清零，与原内存计数方案的取舍一致。
export function makeRateLimiter(limit = 5, windowMs = 60_000) {
  const hits = new Map<string, number[]>();
  return {
    async limit({ key }: { key: string }): Promise<{ success: boolean }> {
      const now = Date.now();
      const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (arr.length >= limit) {
        hits.set(key, arr);
        return { success: false };
      }
      arr.push(now);
      hits.set(key, arr);
      if (hits.size > 10_000) hits.clear(); // 防无界增长
      return { success: true };
    },
  };
}
