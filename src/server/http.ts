// 服务端共用的 HTTP 小工具。
/** 及时释放不再需要的响应体，避免连接挂着等 GC。 */
export async function drainBody(res: Response): Promise<void> {
  try {
    await res.body?.cancel();
  } catch {
    /* 已结束的流 cancel 会报错，忽略 */
  }
}
