// Cronhub Node 入口：调用 src/app.ts 的 fetch/scheduled 处理器，
// 注入运行时实现（数据库 node:sqlite、静态资源本地文件、限流进程内）。
// 调度进程内精确自驱：每秒查库里最近的 next_run_at，到点唤醒跑一轮
// （秒级精度，上限 60 秒保底轮询 runtrack）。外部触发接口已删除。
// Passenger 托管时进程可能被空闲回收，建议配一个低频保活 ping
// （只保活进程，不参与调度，见 install.sh）
//
// Node 入口专属接口（不进 src/server）：
//  - 首次访问设置 /api/setup/*（见 node/setup.ts）：全新安装后没有管理员密码，
//    首次访问必须先设置密码或从备份恢复（/api/setup/backups 拉取备份列表选备份）；
//    设置完成前登录一律 401
//  - 备份与恢复 /api/backup/status|config|run|list|restore（见 node/backup.ts），
//    定时备份是内置定时（interval tick 里检查，每天最多一次）；
//    token 版 GET/POST /api/backup 保留，供外部触发兼容
//  - 热升级 /api/version、/api/upgrade/*（见 node/upgrade.ts）
import { readFileSync, existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import { serve } from "@hono/node-server";
import app from "../src/app";
import { decryptText, verifySessionToken } from "../src/server/crypto";
import type { Env } from "../src/server/types";
import { getAuthState, getSetting, KEY_PASSWORD_HASH, setSetting } from "../src/server/settings";
import { SqliteDatabase } from "./database";
import { applyApiCacheHeaders } from "./http";
import { makeAssets } from "./assets";
import { makeRateLimiter } from "./ratelimit";
import { handleUpgradeApply, handleUpgradeCheck, handleUpgradeProgress, handleVersion, readVersion, startUpgradeBackupCleanup } from "./upgrade";
import {
  BACKUP_TOKEN_ENV,
  backupGitEnv,
  ensureCurrentBackupScript,
  handleBackupAdmin,
  isBackupRunning,
  makeNotifyFailure,
  makeNotifyWarning,
  readLiveConfig,
  releaseBackupLock,
  runBackupIfDue,
  tryAcquireBackupLock,
  type BackupDeps,
  type SettingsStore,
} from "./backup";
import { handleSetupBackups, handleSetupPassword, handleSetupRestore, handleSetupStatus, needsSetup, type SetupDeps } from "./setup";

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
const configPath = join(root, "config.json");

const dbPath = cfg("DB_PATH") || join(root, "cronhub.db");
const db = new SqliteDatabase(dbPath);
db.execSync(readFileSync(join(root, "src/schema.sql"), "utf8"));

const env: Env = {
  DB: db,
  ASSETS: makeAssets(join(root, "public")),
  RATE_LIMITER: makeRateLimiter(),
  ADMIN_PASSWORD: cfg("ADMIN_PASSWORD"),
  TOKEN_ENC_KEY: cfg("TOKEN_ENC_KEY"),
  // 实例标识：通知标注来源。优先显式配置，其次 DOMAIN，最后站点父目录名
  // （ct8/serv00 上是 ~/domains/<域名>/public_nodejs，父目录即域名）
  INSTANCE_LABEL: cfg("INSTANCE_LABEL") || cfg("DOMAIN") || basename(dirname(root)),
};
// 全新安装没有管理员密码与密钥时不再拒绝启动：正常启动，等首次访问 /setup
// 设置密码或从备份恢复。未设置完成前登录一律 401（下面 /api/auth/login 拦截）。
if (!env.ADMIN_PASSWORD || !env.TOKEN_ENC_KEY) {
  console.error("尚未配置管理员密码/密钥：首次访问请打开 /setup 设置密码或从备份恢复");
}

const ctx = {
  waitUntil(p: Promise<unknown>) {
    Promise.resolve(p).catch((e) => console.error("waitUntil error:", e));
  },
};

// settings 表读写（备份模块与设置模块共用；getSetting/setSetting 直接读库，无缓存）
const store: SettingsStore = {
  get: (k) => getSetting(env, k),
  set: (k, v) => setSetting(env, k, v),
};

// 外部触发备份：POST/GET /api/backup（Bearer BACKUP_TOKEN 或 ?token=），
// 执行 ~/backup.sh（WAL checkpoint 后推 GitHub 私库）。供外部定时任务触发，
// 令牌每次请求从 config.json live 读（setup/轮换后立即生效，不靠启动时快照）。
// 未配置 BACKUP_TOKEN 时该端点不存在（404）。与手动/定时备份共用进程内互斥锁。
const backupScript = cfg("BACKUP_SCRIPT") || join(process.env.HOME || root, "backup.sh");
const tokenOk = (req: Request): boolean => {
  const backupToken = readLiveConfig(configPath).BACKUP_TOKEN ?? "";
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
const handleBackup = async (req: Request): Promise<Response> => {
  if (!readLiveConfig(configPath).BACKUP_TOKEN) return new Response("not found", { status: 404 });
  if (!tokenOk(req))
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  if (isBackupRunning())
    return Response.json({ ok: false, error: "backup already running" }, { status: 409 });
  // 自迁移：配了仓库就先按当前模板重生成 backup.sh（幂等），再跑备份
  try {
    await ensureCurrentBackupScript(store, backupDeps);
  } catch (e) {
    return Response.json(
      { ok: false, error: `备份脚本更新失败：${e instanceof Error ? e.message : "未知错误"}` },
      { status: 500 },
    );
  }
  // 运行时解密账号 Token 注入 env（未选账号/账号被删明确报错）
  let gitEnv: NodeJS.ProcessEnv;
  try {
    gitEnv = await backupGitEnv(store, backupDeps);
  } catch (e) {
    return Response.json(
      { ok: false, error: e instanceof Error ? e.message : "备份认证不可用" },
      { status: 500 },
    );
  }
  if (!tryAcquireBackupLock())
    return Response.json({ ok: false, error: "backup already running" }, { status: 409 });
  return new Promise((resolve) => {
    execFile(
      "bash",
      [backupScript],
      { timeout: 180_000, maxBuffer: 1 << 20, env: { ...process.env, ...gitEnv } },
      (err, stdout, stderr) => {
      releaseBackupLock();
      const token = gitEnv[BACKUP_TOKEN_ENV];
      const raw = `${stdout}\n${stderr}`.trim();
      const out = (token ? raw.split(token).join("***") : raw).slice(-2000);
      if (err) resolve(Response.json({ ok: false, error: String(err.message), output: out }, { status: 500 }));
      else resolve(Response.json({ ok: true, output: out }));
      },
    );
  });
};

const port = Number(process.env.PORT ?? 3000);

// ---- 热升级与备份恢复 ----
// 站点目录：生产上 app.js 与 version.json 同在站点根；源码直跑时用 dist-node/
const appDir = existsSync(join(here, "version.json"))
  ? here
  : existsSync(join(root, "dist-node", "version.json"))
    ? join(root, "dist-node")
    : here;
// 域名从站点路径 ~/domains/<域名>/public_nodejs 推导（不能靠 install.sh 默认的
// $USER.ct8.pl，自定义域名与默认值不同）
const upgradeDomain = process.env.DOMAIN || basename(dirname(appDir));
const homeDir = process.env.HOME || root;

// 管理员会话校验（会话 Cookie + epoch，与 requireAuth 一致）
const isAdmin = async (req: Request): Promise<boolean> => {
  const cookie = req.headers.get("cookie") || "";
  let token = "";
  for (const part of cookie.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === "session") token = rest.join("=");
  }
  if (!token) return false;
  const { epoch } = await getAuthState(env);
  return verifySessionToken(token, env.TOKEN_ENC_KEY, epoch);
};
const upgradeDeps = {
  appDir,
  home: homeDir,
  domain: upgradeDomain,
  isAdmin,
  checkpoint: () => db.execSync("PRAGMA wal_checkpoint(TRUNCATE)"),
};

// 升级成功自动删旧备份：新进程每分钟清理已完成超过宽限期的升级备份
// （失败的保留备查；手动备份目录不动）。由新进程负责删，升级脚本不管。
startUpgradeBackupCleanup(homeDir);

const backupDeps: BackupDeps = {
  home: homeDir,
  appDir,
  domain: upgradeDomain,
  configPath,
  checkpoint: async () => {
    db.execSync("PRAGMA wal_checkpoint(TRUNCATE)");
  },
  notifyFailure: makeNotifyFailure(env),
  notifyWarning: makeNotifyWarning(env),
  // 备份复用账号 Token：按 id 查 accounts 解密，账号不存在/解密失败返回 null
  resolveAccountToken: async (accountId: number) => {
    try {
      const row = await env.DB.prepare("SELECT token_encrypted FROM accounts WHERE id=?")
        .bind(accountId)
        .first<{ token_encrypted: string }>();
      if (!row?.token_encrypted) return null;
      return (await decryptText(row.token_encrypted, env.TOKEN_ENC_KEY)) || null;
    } catch {
      return null;
    }
  },
};
const backupAdminDeps = { isAdmin, store, deps: backupDeps };

const setupDeps: SetupDeps = {
  env: env,
  store,
  configPath,
  backupDeps,
  adminPassword: () => cfg("ADMIN_PASSWORD"),
  setTokenEncKey: (key: string) => {
    env.TOKEN_ENC_KEY = key;
    fileCfg.TOKEN_ENC_KEY = key;
  },
};

// 入口路由：/api/* 先走 Node 入口专属 handler，其余交给 app
//（Hono 应用 + 静态资源）。入口统一给 /api/* 动态响应补 no-store
//（见 node/http.ts 的 applyApiCacheHeaders），静态资源缓存头由 makeAssets 定。
async function handleNodeRequest(req: Request): Promise<Response> {
  const p = new URL(req.url).pathname;
  if (p === "/api/backup") return handleBackup(req);
  if (p === "/api/setup/status") return handleSetupStatus(req, setupDeps);
  if (p === "/api/setup/password") return handleSetupPassword(req, setupDeps);
  if (p === "/api/setup/backups") return handleSetupBackups(req, setupDeps);
  if (p === "/api/setup/restore") return handleSetupRestore(req, setupDeps);
  // 未完成首次设置时登录一律拒绝（空密码也拒绝；verifyPassword("", "")
  // 本就会相等，auth.ts 虽有 !!password 守卫，这里再拦一道并给明确提示）
  if (p === "/api/auth/login") {
    try {
      if (await needsSetup(setupDeps)) {
        return Response.json({ ok: false, error: "请先完成首次设置" }, { status: 401 });
      }
    } catch {
      /* 设置状态读失败时不阻断登录，走 app 的正常校验 */
    }
  }
  if (
    p === "/api/backup/status" ||
    p === "/api/backup/config" ||
    p === "/api/backup/run" ||
    p === "/api/backup/list" ||
    p === "/api/backup/restore"
  ) {
    return handleBackupAdmin(req, backupAdminDeps);
  }
  if (p === "/api/version") return handleVersion(req, upgradeDeps);
  if (p === "/api/upgrade/check") return handleUpgradeCheck(req, upgradeDeps);
  if (p === "/api/upgrade/apply") return handleUpgradeApply(req, upgradeDeps);
  if (p === "/api/upgrade/progress") return handleUpgradeProgress(req, upgradeDeps);
  return app.fetch(req, env);
}

serve(
  {
    fetch: async (req: Request) =>
      applyApiCacheHeaders(new URL(req.url).pathname, await handleNodeRequest(req)),
    port,
  },
  (info) => {
    console.log(`cronhub-node listening on :${info.port} (db=${dbPath}) version=${readVersion(appDir).commit}`);
    void (async () => {
      try {
        const hash = await getSetting(env, KEY_PASSWORD_HASH);
        if (!hash && !cfg("ADMIN_PASSWORD")) {
          console.log("尚未设置管理员密码：首次访问请打开 /setup 设置密码或从备份恢复");
        }
      } catch {
        /* 读不到就跳过提示 */
      }
    })();
  },
);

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
    await app
      .scheduled(env, ctx)
      .catch((e) => console.error("scheduled error:", e));
    // 定时备份（内置定时，每天最多一次）：不阻塞 tick
    void runBackupIfDue(store, backupDeps).catch((e) =>
      console.error("backup due check error:", e),
    );
  }
  setTimeout(tick, 1_000);
};
tick();
