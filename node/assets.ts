// ASSETS binding 的本地文件实现：等价于 Workers 静态资源 + SPA 回退
// （wrangler.jsonc 的 not_found_handling: single-page-application）。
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

export function makeAssets(root: string) {
  return {
    async fetch(req: Request): Promise<Response> {
      const url = new URL(req.url);
      let rel = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
      if (rel === "/" || rel === ".") rel = "index.html";
      const file = join(root, rel);
      try {
        const data = await readFile(file);
        const ext = rel.slice(rel.lastIndexOf("."));
        return new Response(data, {
          headers: { "content-type": MIME[ext] ?? "application/octet-stream" },
        });
      } catch {
        // SPA 回退：无扩展名的路径回 index.html，其余 404
        if (!/\.[a-z0-9]+$/i.test(rel)) {
          const html = await readFile(join(root, "index.html"));
          return new Response(html, { headers: { "content-type": MIME[".html"] } });
        }
        return new Response("Not Found", { status: 404 });
      }
    },
  };
}
