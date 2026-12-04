import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { createSessionToken, verifyPassword, verifyPasswordHash, verifySessionToken } from "../crypto";
import { getAuthState } from "../settings";
import { parseJsonObject } from "../body";
import type { Env } from "../types";

// 登录限速：按 IP 每 60 秒 5 次（配额在 wrangler.jsonc 的 ratelimits 里
// 配置——binding 的 simple 变体只支持 10/60 秒窗口），走 Workers
// Ratelimit binding——跨实例共享计数，实例重启不丢。限流在 PBKDF2
// 验密之前执行（先占配额再算哈希），被限流的请求不再消耗 CPU 预算；
// 成功登录也计入配额（5 次/分/IP 对单管理员足够）。原先的模块级内存
// 计数有两个问题：多实例各自计数，分布式爆破轻松绕过；且不分 IP，
// 攻击者错 5 次就把全局锁 10 分钟，等于把合法管理员也锁在门外。
// 按 IP 仍有 NAT 共享出口的误伤可能，属该方案的固有取舍。
const authRoutes = new Hono<{ Bindings: Env }>();

authRoutes.post("/login", async (c) => {
  // 非对象 / 非法 JSON 体视为空密码走 401，不 500（与原手写解析同语义）
  let password = "";
  const body = await parseJsonObject(c);
  if (body && typeof body.password === "string") password = body.password;

  // 限流前置：先占配额再做 PBKDF2，避免被限流后仍可发包烧 CPU。
  const rl = c.env.RATE_LIMITER;
  if (rl) {
    const key = c.req.header("CF-Connecting-IP") ?? "unknown";
    const r = await rl.limit({ key });
    if (!r.success) return c.json({ ok: false, error: "尝试次数过多，请稍后再试" }, 429);
  }

  // 密码来源：settings 里存过 PBKDF2 哈希就用它；否则回退到部署变量
  // ADMIN_PASSWORD（初始状态）。环境变量仅在从未改过密码时有效。
  const state = await getAuthState(c.env);
  const ok = !!password && (state.hash
    ? await verifyPasswordHash(state.hash, password)
    : await verifyPassword(password, c.env.ADMIN_PASSWORD));
  if (!ok) {
    return c.json({ ok: false, error: "密码错误" }, 401);
  }
  // 会话密钥用 TOKEN_ENC_KEY 派生，不再绑定登录密码（见 crypto.ts）。
  const token = await createSessionToken(c.env.TOKEN_ENC_KEY, state.epoch);
  setCookie(c, "session", token, {
    httpOnly: true,
    secure: true, // localhost 下现代浏览器同样接受 Secure Cookie
    sameSite: "Strict",
    path: "/",
    maxAge: 7 * 24 * 3600,
  });
  return c.json({ ok: true, data: null });
});

authRoutes.post("/logout", (c) => {
  deleteCookie(c, "session", {
    httpOnly: true,
    secure: true,
    sameSite: "Strict",
    path: "/",
  });
  return c.json({ ok: true, data: null });
});

authRoutes.get("/me", async (c) => {
  const token = getCookie(c, "session");
  const { epoch } = await getAuthState(c.env);
  if (token && (await verifySessionToken(token, c.env.TOKEN_ENC_KEY, epoch))) {
    return c.json({ ok: true, data: null });
  }
  return c.json({ ok: false, error: "未登录" }, 401);
});

export default authRoutes;
