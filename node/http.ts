// Node 入口 admin 接口共用的 JSON 响应 helper（upgrade/backup/setup 三处原先各写一份）。
export const jsonOk = (data: unknown, status = 200) => Response.json({ ok: true, data }, { status });
export const jsonErr = (error: string, status: number) => Response.json({ ok: false, error }, { status });

/** /api/* 动态响应一律不缓存：响应上已有明确 Cache-Control（如公开状态页
 * 的 15 秒短缓存）时不动，否则写 no-store，保证每次读到的都是最新数据。
 * 注意与静态资源缓存的区别：长期缓存只给带 content hash 的 /assets/* 文件
 *（见 node/assets.ts），动态数据绝不进长期缓存；检查更新的 GitHub 发行版
 * 数据缓存在服务端进程内存里（见 node/upgrade.ts），响应本身仍是 no-store。 */
export function applyApiCacheHeaders(pathname: string, res: Response): Response {
  if (pathname.startsWith("/api/") && !res.headers.has("cache-control")) {
    res.headers.set("Cache-Control", "no-store");
  }
  return res;
}

export async function readJsonBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const b = (await req.json()) as unknown;
    return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
