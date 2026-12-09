// /api/trigger 方法覆盖：外部保活监控常用 HEAD 探测，只认 POST 时
// 带对令牌也会 404（Uptime Kuma ct8-keepalive 实测）。GET/HEAD/POST
// 都应带令牌跑一轮调度返回 200，无令牌一律 401。
import { describe, expect, it } from "vitest";
import { sha256Hex } from "../crypto";
import { freshDb, makeEnv } from "../test-db";
import triggerRoutes from "./trigger";

const TOKEN = "chb_testtoken123";

async function envWithToken() {
  const db = freshDb();
  db.prepare(
    "INSERT INTO api_tokens (name, token_hash, token_prefix, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
  ).run("test", await sha256Hex(TOKEN), TOKEN.slice(0, 10), Date.now(), Date.now());
  return makeEnv(db);
}

describe("/api/trigger 方法覆盖", () => {
  it("GET/HEAD/POST 带令牌都跑一轮调度返回 200", async () => {
    const env = await envWithToken();
    for (const method of ["GET", "HEAD", "POST"]) {
      const res = await triggerRoutes.request("/", {
        method,
        headers: { Authorization: `Bearer ${TOKEN}` },
      }, env);
      expect(res.status).toBe(200);
    }
  });

  it("无令牌一律 401（HEAD 也不例外）", async () => {
    const env = await envWithToken();
    for (const method of ["GET", "HEAD", "POST"]) {
      const res = await triggerRoutes.request("/", { method }, env);
      expect(res.status).toBe(401);
    }
  });
});
