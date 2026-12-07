// Cronhub Node 入口：复用 Workers 版 src/worker.ts 的 fetch/scheduled 处理器，
// 只替换运行时绑定（D1→node:sqlite、ASSETS→本地文件、Ratelimit→进程内）。
// 调度两种驱动：
//  - SCHEDULER_MODE=interval（默认）：进程内精确调度——每轮跑完后查库里最近的
//    next_run_at，setTimeout 到点唤醒（秒级精度，上限 60 秒保底轮询 runtrack）
//  - SCHEDULER_MODE=cron：不自驱，靠外部 crontab 每分钟 POST /api/trigger
// Passenger 托管时进程可能被空闲回收，interval 模式建议配一个低频保活 ping
// （只保活进程，不参与调度，见 oneclick.sh）
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import { basename, dirname } from "node:path";
import { serve } from "@hono/node-server";
import worker from "../src/worker";
import { verifySessionToken } from "../src/server/crypto";
import { getAuthState } from "../src/server/settings";
import { D1Shim } from "./d1shim";
import { makeAssets } from "./assets";
import { makeRateLimiter } from "./ratelimit";
import { handleUpgradeApply, handleUpgradeCheck, handleVersion, readVersion } from "./upgrade";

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

// 外部触发备份：POST/GET /api/backup（Bearer BACKUP_TOKEN 或 ?token=），
// 执行 ~/backup.sh（WAL checkpoint 后推 GitHub 私库）。供 GitHub Actions
// 定时 workflow 或外部 cron 服务调用，替代主机 crontab（可能被管理员清理）。
// 未配置 BACKUP_TOKEN 时该端点不存在（404）。
const backupToken = cfg("BACKUP_TOKEN");
const backupScript = cfg("BACKUP_SCRIPT") || join(process.env.HOME || root, "backup.sh");
let backupRunning = false;
const tokenOk = (req: Request): boolean => {
  if (!backupToken) return false;
  const url = new URL(req.url);
  const given =
    (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "") ||
    url.searchParams.get("token") ||
    "";
  const a = Buffer.from(given);
  const b = Buffer.from(backupToken);
  return a.length === b.length && timingSafeEqual(a, b);
};
const handleBackup = (req: Request): Promise<Response> => {
  if (!backupToken) return Promise.resolve(new Response("not found", { status: 404 }));
  if (!tokenOk(req))
    return Promise.resolve(Response.json({ ok: false, error: "unauthorized" }, { status: 401 }));
  if (backupRunning)
    return Promise.resolve(Response.json({ ok: false, error: "backup already running" }, { status: 409 }));
  backupRunning = true;
  return new Promise((resolve) => {
    execFile("bash", [backupScript], { timeout: 180_000, maxBuffer: 1 << 20 }, (err, stdout, stderr) => {
      backupRunning = false;
      const out = `${stdout}\n${stderr}`.trim().slice(-2000);
      if (err) resolve(Response.json({ ok: false, error: String(err.message), output: out }, { status: 500 }));
      else resolve(Response.json({ ok: true, output: out }));
    });
  });
};

const port = Number(process.env.PORT ?? 3000);

// ---- 热升级（仅 Node 版，见 node/upgrade.ts）----
// 站点目录：生产上 app.js 与 version.json 同在站点根；源码直跑时用 dist-node/
const appDir = existsSync(join(here, "version.json"))
  ? here
  : existsSync(join(root, "dist-node", "version.json"))
    ? join(root, "dist-node")
    : here;
// 域名从站点路径 ~/domains/<域名>/public_nodejs 推导，传给 oneclick.sh
//（不能靠 oneclick 默认的 $USER.ct8.pl，新站域名是 ct8.cronjob.loc.cc）
const upgradeDomain = process.env.DOMAIN || basename(dirname(appDir));
const homeDir = process.env.HOME || root;

// 管理员会话校验（复用 Workers 版同一套会话 Cookie + epoch，与 requireAuth 一致）
const isAdmin = async (req: Request): Promise<boolean> => {
  const cookie = req.headers.get("cookie") || "";
  let token = "";
  for (const part of cookie.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === "session") token = rest.join("=");
  }
  if (!token) return false;
  const { epoch } = await getAuthState(env as never);
  return verifySessionToken(token, env.TOKEN_ENC_KEY, epoch);
};
const upgradeDeps = {
  appDir,
  home: homeDir,
  domain: upgradeDomain,
  isAdmin,
  checkpoint: () => db.execSync("PRAGMA wal_checkpoint(TRUNCATE)"),
};

serve(
  {
    fetch: (req: Request) => {
      const p = new URL(req.url).pathname;
      if (p === "/api/backup") return handleBackup(req);
      if (p === "/api/version") return handleVersion(req, upgradeDeps);
      if (p === "/api/upgrade/check") return handleUpgradeCheck(req, upgradeDeps);
      if (p === "/api/upgrade/apply") return handleUpgradeApply(req, upgradeDeps);
      return worker.fetch(req, env as never, ctx as never);
    },
    port,
  },
  (info) => console.log(`cronhub-node listening on :${info.port} (db=${dbPath}) version=${readVersion(appDir).commit}`),
);

if ((cfg("SCHEDULER_MODE") || "interval") === "interval") {
  // 精确调度：每秒查一次最近到期时间（纯本地 SQLite 查询，零外部请求），
  // 到点立刻跑一轮 scheduled；无到期时每 60 秒保底一轮（runtrack 轮询与
  // 心跳靠保底轮推进，GitHub API 轮询频率不变）
  const nextDue = async (): Promise<number> => {
    try {
      const row = await env.DB.prepare(
        "SELECT MIN(next_run_at) AS due FROM (SELECT next_run_at FROM jobs WHERE enabled=1 UNION ALL SELECT next_run_at FROM monitors WHERE enabled=1)",
      ).first<{ due: number | null }>();
      return row?.due ?? 0;
    } catch {
      return 0;
    }
  };
  let lastFull = 0;
  const tick = async () => {
    const now = Date.now();
    const due = await nextDue();
    if ((due > 0 && due <= now) || now - lastFull >= 60_000) {
      lastFull = now;
      await worker
        .scheduled({} as never, env as never, ctx as never)
        .catch((e) => console.error("scheduled error:", e));
    }
    setTimeout(tick, 1_000);
  };
  tick();
}
