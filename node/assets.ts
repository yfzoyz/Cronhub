// ASSETS binding 的本地文件实现：等价于 Workers 静态资源 + SPA 回退
// （wrangler.jsonc 的 not_found_handling: single-page-application）。
// 缓存口径（只分静态资源与动态数据，不混用）：
//  - /assets/*：Vite 输出，文件名自带 content hash，内容变即 URL 变 →
//    长期缓存（public, max-age=31536000, immutable），回访用户零请求；
//  - index.html / theme-init.js / favicon.svg：未哈希的入口文件 → no-cache，
//    每次重新取，保证新版 JS 一定能拿到（旧版 index.html 绝不能被长期缓存）；
//  - 其它文件：不设缓存头（保持原样）。
// /api/* 的动态数据不在这里走：Node 入口（node/server.ts）统一给 /api/*
// 响应补 no-store（已有明确 Cache-Control 的除外，如状态页的 15 秒），
// 保证每次读到的都是最新数据。
import { readFile } from "node:fs/promises";
import { join, normalize } from "node:path";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".map": "application/json",
};

/** 带 content hash 的静态资源目录（Vite 输出）。 */
const HASHED_ASSETS_PREFIX = "assets/";
/** 未哈希的入口文件：每次重新取，绝不长期缓存。 */
const NO_CACHE_FILES = new Set(["index.html", "theme-init.js", "favicon.svg"]);

/** 按路径取缓存头：hashed 资源 → 长期 immutable；入口文件 → no-cache；其余 → 不设。 */
export function cacheControlFor(rel: string): string | undefined {
  const clean = rel.replace(/^\//, "");
  if (clean.startsWith(HASHED_ASSETS_PREFIX)) return "public, max-age=31536000, immutable";
  if (NO_CACHE_FILES.has(clean)) return "no-cache";
  return undefined;
}

export function makeAssets(root: string) {
  return {
    async fetch(req: Request): Promise<Response> {
      const url = new URL(req.url);
      let decoded: string;
      try {
        decoded = decodeURIComponent(url.pathname);
      } catch {
        return new Response("Bad Request", { status: 400 });
      }
      let rel = normalize(decoded).replace(/^(\.\.[/\\])+/, "");
      if (rel === "/" || rel === ".") rel = "index.html";
      const file = join(root, rel);
      try {
        const data = await readFile(file);
        const ext = rel.slice(rel.lastIndexOf("."));
        const headers: Record<string, string> = { "content-type": MIME[ext] ?? "application/octet-stream" };
        const cc = cacheControlFor(rel);
        if (cc) headers["cache-control"] = cc;
        return new Response(data, { headers });
      } catch {
        // SPA 回退：无扩展名的路径回 index.html，其余 404
        if (!/\.[a-z0-9]+$/i.test(rel)) {
          const html = await readFile(join(root, "index.html"));
          return new Response(html, {
            headers: { "content-type": MIME[".html"], "cache-control": "no-cache" },
          });
        }
        return new Response("Not Found", { status: 404 });
      }
    },
  };
}
