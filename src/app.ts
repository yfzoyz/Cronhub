// Cronhub 应用入口（纯 Node 版）：Hono 路由装配 + 安全响应头 +
// fetch/scheduled 处理器，供 node/server.ts 调用。
import { Hono } from "hono";
import authRoutes from "./server/routes/auth";
import accountRoutes from "./server/routes/accounts";
import jobRoutes from "./server/routes/jobs";
import monitorRoutes from "./server/routes/monitors";
import runRoutes from "./server/routes/runs";
import miscRoutes from "./server/routes/misc";
import passwordRoutes from "./server/routes/password";
import notifyRoutes from "./server/routes/notify";
import githubRoutes from "./server/routes/github";
import tokenRoutes from "./server/routes/tokens";
import reportRoutes from "./server/routes/report";
import statusRoutes from "./server/routes/status";
import statusPageRoutes from "./server/routes/status-page";
import { requireAuth } from "./server/middleware";
import { runDueJobs, type WaitUntilHost } from "./server/scheduler";
import { runDueMonitors } from "./server/monitor";
import { ensureMigrated } from "./server/migrations";
import type { Env } from "./server/types";

const app = new Hono<{ Bindings: Env }>();

app.route("/api/auth", authRoutes);
// 脚本回写下次运行时间：走 API 令牌，不走管理员会话
app.route("/api/report", reportRoutes);
// 公开状态页数据：只读、无认证，注册须在 /api 404 catchall 之前
app.route("/api/status", statusRoutes);

const protectedApi = new Hono<{ Bindings: Env }>();
protectedApi.use("*", requireAuth);
protectedApi.route("/accounts", accountRoutes);
protectedApi.route("/jobs", jobRoutes);
protectedApi.route("/monitors", monitorRoutes);
protectedApi.route("/runs", runRoutes);
protectedApi.route("/password", passwordRoutes);
protectedApi.route("/notify", notifyRoutes);
protectedApi.route("/github", githubRoutes);
protectedApi.route("/tokens", tokenRoutes);
protectedApi.route("/status-page", statusPageRoutes);
protectedApi.route("/", miscRoutes); // /stats 与 /cron/preview
app.route("/api", protectedApi);

app.all("/api/*", (c) => c.json({ ok: false, error: "Not Found" }, 404));
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

// 全站安全响应头：API 与静态资源统一在出口补齐（静态资源响应头不可直接改，
// 须新建 Response）。CSP 只允许同源脚本（主题脚本已外置到 /theme-init.js）；
// style 放开 'unsafe-inline' 是因为 React 内联 style 属性需要。
const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};

function withSecurityHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export default {
  fetch: (req: Request, env: Env) =>
    ensureMigrated(env)
      .then(() => app.fetch(req, env))
      .then(withSecurityHeaders),
  scheduled: async (env: Env, ctx: WaitUntilHost) => {
    await ensureMigrated(env);
    await runDueJobs(env, Date.now(), ctx);
    await runDueMonitors(env, Date.now(), ctx);
  },
};
