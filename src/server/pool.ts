// 有界并发 worker 池：调度派发 / 监控探测 / 结果追踪共用。
// worker 从共享下标取任务，单任务异常由调用方的处理函数自行消化。
export async function runPool<T>(
  items: readonly T[],
  concurrency: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) await fn(items[next++]);
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker()),
  );
}
