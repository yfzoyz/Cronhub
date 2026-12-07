// /api/* 动态响应不缓存（node/http.ts）：入口统一补 no-store，
// 已有明确 Cache-Control（如公开状态页的 15 秒短缓存）时不动。
import { describe, expect, it } from "vitest";
import { applyApiCacheHeaders } from "./http";

describe("applyApiCacheHeaders", () => {
  it("/api/* 无缓存头时补 no-store", () => {
    const res = applyApiCacheHeaders("/api/stats", Response.json({ ok: true }));
    expect(res.headers.get("cache-control")).toBe("no-store");
    const check = applyApiCacheHeaders("/api/upgrade/check", Response.json({ ok: true }));
    expect(check.headers.get("cache-control")).toBe("no-store");
    const progress = applyApiCacheHeaders("/api/upgrade/progress", Response.json({ ok: true }));
    expect(progress.headers.get("cache-control")).toBe("no-store");
  });
  it("已有明确 Cache-Control 时不动（公开状态页的 15 秒短缓存）", () => {
    const res = new Response(JSON.stringify({ ok: true }), {
      headers: { "content-type": "application/json", "cache-control": "public, max-age=15" },
    });
    const out = applyApiCacheHeaders("/api/status", res);
    expect(out.headers.get("cache-control")).toBe("public, max-age=15");
  });
  it("非 /api 路径不动（静态资源缓存头由 makeAssets 定）", () => {
    const res = applyApiCacheHeaders("/assets/index-AbC12345.js", new Response("// js"));
    expect(res.headers.get("cache-control")).toBeNull();
    const html = applyApiCacheHeaders("/", new Response("<html/>"));
    expect(html.headers.get("cache-control")).toBeNull();
  });
});
