import { createMiddleware } from "hono/factory";
import { Hono } from "hono";
import { SubrequestBudget, WAKE_FETCH_BUDGET } from "../budget";
import { sha256Hex } from "../crypto";
import { runDueJobs, type WaitUntilHost } from "../scheduler";
import { runDueMonitors } from "../monitor";
import { getChannels, type ChannelRow } from "../notify";
import type { ApiTokenRow, Env } from "../types";

/** 外部触发令牌校验：Bearer 令牌 → SHA-256 哈希查库，命中后更新 last_used_at。
 * 认证前先按 IP 限流：无令牌洪水也会烧 D1 读数配额，按 IP 压到 5 次/分。
 * scope 区分调用方（trigger 触发 / report 回写）：限流 key 用 `${scope}:${ip}`，
 * 两条链路独立计数，互不抢配额。 */
export function requireApiToken(scope: "trigger" | "report") {
  return createMiddleware<{ Bindings: Env }>(async (c, next) => {
    const rl = c.env.RATE_LIMITER;
    if (rl) {
      const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
      const r = await rl.limit({ key: `${scope}:${ip}` });
      if (!r.success) return c.json({ ok: false, error: "请求过于频繁，请稍后再试" }, 429);
    }
    const m = /^Bearer\s+(\S+)$/.exec(c.req.header("Authorization") ?? "");
    const token = m?.[1] ?? "";
    if (!token) return c.json({ ok: false, error: "缺少 API Token（Authorization: Bearer <token>）" }, 401);
    const row = await c.env.DB.prepare("SELECT * FROM api_tokens WHERE token_hash=?")
      .bind(await sha256Hex(token))
      .first<ApiTokenRow>();
    if (!row) return c.json({ ok: false, error: "API Token 无效或已撤销" }, 401);
    // last_used_at 节流更新：5 分钟内不重复写（高频外部触发时省写额度，
    // 展示精度到 5 分钟足够）
    const nowMs = Date.now();
    if (!row.last_used_at || nowMs - row.last_used_at >= 5 * 60_000) {
      await c.env.DB.prepare("UPDATE api_tokens SET last_used_at=? WHERE id=?").bind(nowMs, row.id).run();
    }
    await next();
  });
}

const triggerRoutes = new Hono<{ Bindings: Env }>();
triggerRoutes.use("*", requireApiToken("trigger"));

// 跑一轮完整调度，与 scheduled 处理器同构：到期任务 + 到期监控探测，调度器
// 心跳随 runDueJobs 开头自动写入（外部驱动时仪表盘判活依然成立）。两函数都
// 绝不外抛；与平台 cron 并存也安全——任务认领靠乐观锁，重复唤醒只会空跑。
// GET/HEAD 一并支持：心跳监控只能发 GET/HEAD，带 Bearer 令牌探这里
// 即可外部驱动一轮调度（令牌走请求头，非 Cookie，无 CSRF 面）。
triggerRoutes.on(["GET", "HEAD", "POST"], "/", async (c) => {
  // 第二层限流：令牌校验通过后的全局配额，保护调度本体不被高频触发
  // （认证前还有一层按 IP 的洪水防护，见 requireApiToken）。
  const rl = c.env.RATE_LIMITER;
  if (rl) {
    const r = await rl.limit({ key: "api_trigger" });
    if (!r.success) return c.json({ ok: false, error: "触发过于频繁，请稍后再试" }, 429);
  }
  const now = Date.now();
  // ctx 存在于真实 fetch 环境（通知收尾等挂 waitUntil 不阻塞响应）；
  // Hono .request() 的测试环境没有，兜底就地 await。
  let ctx: WaitUntilHost | undefined;
  try {
    ctx = c.executionCtx;
  } catch { /* 测试环境无 ExecutionContext */ }
  // 与 scheduled 同构：一次调用共享一个子请求预算（并发共享同一计数器，
  // tryAcquire 同步执行无竞态），fetch 总量封顶防免费版 50 subrequest 爆掉
  const budget = new SubrequestBudget(WAKE_FETCH_BUDGET);
  let channels: ChannelRow[] = [];
  try {
    channels = await getChannels(c.env);
  } catch { /* 视同无渠道 */ }
  const [jobs, monitors] = await Promise.all([
    runDueJobs(c.env, now, ctx, budget, channels),
    runDueMonitors(c.env, now, ctx, budget, channels),
  ]);
  return c.json({
    ok: true,
    data: { triggered: jobs.triggered, failed: jobs.failed, probed: monitors.probed, down: monitors.down },
  });
});

export default triggerRoutes;
