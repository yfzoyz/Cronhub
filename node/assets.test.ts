// 静态资源缓存头（node/assets.ts）：只缓存带 content hash 的 /assets/*，
// 入口文件 no-cache，/api/* 不走这里（见 node/http.test.ts）。
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cacheControlFor, makeAssets } from "./assets";

function tmpPublic(): string {
  const root = mkdtempSync(join(tmpdir(), "cronhub-assets-test-"));
  mkdirSync(join(root, "assets"), { recursive: true });
  writeFileSync(join(root, "assets", "index-AbC12345.js"), "// fake hashed js\n");
  writeFileSync(join(root, "assets", "index-Xy987654.css"), "/* fake hashed css */\n");
  writeFileSync(join(root, "index.html"), "<html/>\n");
  writeFileSync(join(root, "theme-init.js"), "// theme\n");
  writeFileSync(join(root, "favicon.svg"), "<svg/>\n");
  writeFileSync(join(root, "other.txt"), "plain\n");
  return root;
}

describe("cacheControlFor", () => {
  it("带哈希的 /assets/* → 长期 immutable", () => {
    expect(cacheControlFor("/assets/index-AbC12345.js")).toBe("public, max-age=31536000, immutable");
    expect(cacheControlFor("assets/index-Xy987654.css")).toBe("public, max-age=31536000, immutable");
  });
  it("index.html / theme-init.js / favicon.svg → no-cache", () => {
    expect(cacheControlFor("/index.html")).toBe("no-cache");
    expect(cacheControlFor("theme-init.js")).toBe("no-cache");
    expect(cacheControlFor("/favicon.svg")).toBe("no-cache");
  });
  it("其它文件不设缓存头", () => {
    expect(cacheControlFor("/other.txt")).toBeUndefined();
    expect(cacheControlFor("/robots.txt")).toBeUndefined();
  });
});

describe("makeAssets 缓存头", () => {
  it("带哈希的静态文件带 immutable；入口文件带 no-cache", async () => {
    const root = tmpPublic();
    const assets = makeAssets(root);
    const js = await assets.fetch(new Request("http://x/assets/index-AbC12345.js"));
    expect(js.status).toBe(200);
    expect(js.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    const css = await assets.fetch(new Request("http://x/assets/index-Xy987654.css"));
    expect(css.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    const html = await assets.fetch(new Request("http://x/index.html"));
    expect(html.headers.get("cache-control")).toBe("no-cache");
    const theme = await assets.fetch(new Request("http://x/theme-init.js"));
    expect(theme.headers.get("cache-control")).toBe("no-cache");
    const icon = await assets.fetch(new Request("http://x/favicon.svg"));
    expect(icon.headers.get("cache-control")).toBe("no-cache");
    rmSync(root, { recursive: true, force: true });
  });
  it("畸形百分号编码返回 400 不抛错", async () => {
    const root = tmpPublic();
    const assets = makeAssets(root);
    const res = await assets.fetch(new Request("http://x/%E0%A4%A"));
    expect(res.status).toBe(400);
    rmSync(root, { recursive: true, force: true });
  });
  it("首页与 SPA 回退都返回 index.html 且带 no-cache", async () => {
    const root = tmpPublic();
    const assets = makeAssets(root);
    const home = await assets.fetch(new Request("http://x/"));
    expect(home.status).toBe(200);
    expect(await home.text()).toBe("<html/>\n");
    expect(home.headers.get("cache-control")).toBe("no-cache");
    const spa = await assets.fetch(new Request("http://x/login"));
    expect(spa.status).toBe(200);
    expect(await spa.text()).toBe("<html/>\n");
    expect(spa.headers.get("cache-control")).toBe("no-cache");
    rmSync(root, { recursive: true, force: true });
  });
  it("404 与其它文件不带长期缓存头", async () => {
    const root = tmpPublic();
    const assets = makeAssets(root);
    const missing = await assets.fetch(new Request("http://x/assets/nope-12345678.js"));
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBeNull();
    const other = await assets.fetch(new Request("http://x/other.txt"));
    expect(other.status).toBe(200);
    expect(other.headers.get("cache-control")).toBeNull();
    rmSync(root, { recursive: true, force: true });
  });
});
