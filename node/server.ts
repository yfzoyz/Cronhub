// Cronhub Node 入口：复用 Workers 版 src/worker.ts 的 fetch/scheduled 处理器，
// 只替换运行时绑定（D1→node:sqlite、ASSETS→本地文件、Ratelimit→进程内）。
// 调度两种驱动：
//  - SCHEDULER_MODE=interval（默认）：进程内每 60 秒跑一轮 scheduled
//  - SCHEDULER_MODE=cron：不自驱，靠外部 crontab 每分钟 POST /api/trigger
//    （Passenger 托管时进程可能被空闲回收，推荐 cron 模式兼保活）
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import worker from "../src/worker";
import { D1Shim } from "./d1shim";
import { makeAssets } from "./assets";
import { makeRateLimiter } from "./ratelimit";

const here =
  typeof __dirname !== "undefined" ? __dirname : dirname(fileURLToPath(import.meta.url));
// 打包后 app.js 在项目根；源码直跑时在 node/ 下，向上找含 public/ 的目录
const root = existsSync(join(here, "public")) ? here : join(here, "..");

// 配置来源：环境变量优先，其次同目录 config.json（Passenger 下传环境变量
// 不方便，部署时把密钥写进 config.json 并 chmod 600）
let fileCfg: Record<string, string> = {};
try {
  fileCfg = JSON.parse(readFileSync(join(root, "config.json"), "utf8"));
} catch { /* 无配置文件时只用环境变量 */ }
const cfg = (k: string) => process.env[k] ?? fileCfg[k] ?? "";

const dbPath = cfg("DB_PATH") || join(root, "cronhub.db");
const db = new D1Shim(dbPath);
db.execSync(readFileSync(join(root, "src/schema.sql"), "utf8"));

const env = {
  DB: db,
  ASSETS: makeAssets(join(root, "public")),
  RATE_LIMITER: makeRateLimiter(),
  ADMIN_PASSWORD: cfg("ADMIN_PASSWORD"),
  TOKEN_ENC_KEY: cfg("TOKEN_ENC_KEY"),
};
if (!env.ADMIN_PASSWORD || !env.TOKEN_ENC_KEY) {
  console.error("缺少 ADMIN_PASSWORD / TOKEN_ENC_KEY 环境变量，拒绝启动");
  process.exit(1);
}

const ctx = {
  waitUntil(p: Promise<unknown>) {
    Promise.resolve(p).catch((e) => console.error("waitUntil error:", e));
  },
  passThroughOnException() {},
};

const port = Number(process.env.PORT ?? 3000);
serve(
  {
    fetch: (req: Request) => worker.fetch(req, env as never, ctx as never),
    port,
  },
  (info) => console.log(`cronhub-node listening on :${info.port} (db=${dbPath})`),
);

if ((cfg("SCHEDULER_MODE") || "interval") === "interval") {
  const tick = () =>
    worker
      .scheduled({} as never, env as never, ctx as never)
      .catch((e) => console.error("scheduled error:", e));
  setInterval(tick, 60_000);
  tick();
}
