import { createMiddleware } from "hono/factory";
import { sha256Hex } from "../crypto";
import type { ApiTokenRow, Env } from "../types";

/** 脚本回写令牌校验：Bearer 头或 ?token= 查询参数 → SHA-256 哈希查库，命中后更新 last_used_at。
 * 认证前先按 IP 限流：无令牌洪水也会烧 D1 读数配额，按 IP 压到 5 次/分。 */
export function requireApiToken() {
  return createMiddleware<{ Bindings: Env }>(async (c, next) => {
    const rl = c.env.RATE_LIMITER;
    if (rl) {
      const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
      const r = await rl.limit({ key: `report:${ip}` });
      if (!r.success) return c.json({ ok: false, error: "请求过于频繁，请稍后再试" }, 429);
    }
    const m = /^Bearer\s+(\S+)$/.exec(c.req.header("Authorization") ?? "");
    const token = m?.[1] ?? c.req.query("token") ?? "";
    if (!token) return c.json({ ok: false, error: "缺少 API Token（Authorization: Bearer <token> 或 ?token=<token>）" }, 401);
    const row = await c.env.DB.prepare("SELECT * FROM api_tokens WHERE token_hash=?")
      .bind(await sha256Hex(token))
      .first<ApiTokenRow>();
    if (!row) return c.json({ ok: false, error: "API Token 无效或已撤销" }, 401);
    await c.env.DB.prepare("UPDATE api_tokens SET last_used_at=? WHERE id=?").bind(Date.now(), row.id).run();
    await next();
  });
}
