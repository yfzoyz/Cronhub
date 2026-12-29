// 备份与恢复：定时备份、手动备份、备份仓库配置、恢复。
// 依赖本地文件与 git，挂在 node/server.ts，不进 src/server。
// 定时备份是内置定时：node/server.ts 的 interval tick 每秒调
// 一次 runBackupIfDue，到点直接在服务器上跑 ~/backup.sh（WAL checkpoint
// 后推备份私库），每天最多一次；手动备份随时跑，不占每日一次的名额。
// 恢复会覆盖 cronhub.db + config.json（配置与密码回到备份时的状态），
// 恢复前先把当前数据打回滚包，恢复后 detached 重启站点。
import { execFile, spawn } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { formatNotifyTime, getChannels, notifyBackupFailed, notifyBackupWarning, sendNotify, type NotifyPayload } from "../src/server/notify";
import { isValidTimezone } from "../src/server/schedule";
import { jsonErr, jsonOk, readJsonBody } from "./http";
import type { Env } from "../src/server/types";

// ---- settings 键（见 src/schema.sql 的 settings 表说明）----

export const KEY_BACKUP_ENABLED = "backup_enabled";
export const KEY_BACKUP_TIME = "backup_time";
export const KEY_BACKUP_TIMEZONE = "backup_timezone";
export const KEY_BACKUP_REPO = "backup_repo";
/** 备份分支（空 = 仓库默认分支；填了就推到该分支，不存在时自动新建） */
export const KEY_BACKUP_BRANCH = "backup_branch";
/** 备份认证账号：>0 = 复用该 GitHub 账号的 Token（HTTPS）；0/空 = 未选账号，备份明确失败 */
export const KEY_BACKUP_ACCOUNT_ID = "backup_account_id";
/** backup.sh 从该环境变量读 GitHub Token（运行时注入，不落盘） */
export const BACKUP_TOKEN_ENV = "CRONHUB_BACKUP_GITHUB_TOKEN";
const KEY_BACKUP_LAST_AT = "backup_last_at";
export const KEY_BACKUP_LAST_STATUS = "backup_last_status";
const KEY_BACKUP_LAST_ERROR = "backup_last_error";
/** 当天已跑过的日期（备份时区下的 YYYY-MM-DD）：每天只备份一次的凭据 */
export const KEY_BACKUP_LAST_DATE = "backup_last_date";

export const DEFAULT_BACKUP_TIME = "02:30";
const DEFAULT_BACKUP_TIMEZONE = "Asia/Shanghai";
/** 备份脚本执行超时：git 推私库通常几秒，180 秒是上限 */
const BACKUP_TIMEOUT_MS = 180_000;

/** 备份 zip 名：Cronhub-2026-08-18-04-31-26.zip（北京时间，定宽，文件名排序即时间排序） */
export const BACKUP_ZIP_RE = /^Cronhub-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.zip$/;
/** 仓库工作树里最多保留的备份 zip 个数 */
export const MAX_BACKUPS = 5;

/** zip 文件名里的时间读成北京时间 ISO；格式不对返回 null */
export function zipNameToIso(name: string): string | null {
  const m = /^Cronhub-(\d{4})-(\d{2})-(\d{2})-(\d{2})-(\d{2})-(\d{2})\.zip$/.exec(name);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+08:00`;
}

/** settings 表的最小读写口：node/server.ts 用 getSetting/setSetting 适配，
 * 测试用内存 Map 适配，备份模块本身不直接碰数据库。 */
export interface SettingsStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

// ---- 进程内互斥：定时、手动、外部 token 触发共用一把锁 ----

let backupRunning = false;
export function isBackupRunning(): boolean {
  return backupRunning;
}
export function tryAcquireBackupLock(): boolean {
  if (backupRunning) return false;
  backupRunning = true;
  return true;
}
export function releaseBackupLock(): void {
  backupRunning = false;
}
/** 测试隔离用 */
export function _resetBackupLock(): void {
  backupRunning = false;
}

// ---- 时间与时区（做法与 src/server/monitor.ts 的时区换算一致，用 Intl）----

export function isValidBackupTime(v: string): boolean {
  const m = /^(\d{2}):(\d{2})$/.exec(v);
  if (!m) return false;
  return Number(m[1]) <= 23 && Number(m[2]) <= 59;
}

/** 备份分支名：空 = 默认分支；非空只允许字母、数字、. _ / -，1–100 字符，
 * 不能以 / 开头或结尾、不能含 .. 或 //、不能以 - 或 . 开头（前者会被 git
 * 当成选项，后者 git 本身就不接受）。字符集限定后插进 backup.sh 也安全。 */
export function isValidBackupBranch(b: string): boolean {
  if (b === "") return true;
  if (b.length > 100) return false;
  if (!/^[A-Za-z0-9._\/-]+$/.test(b)) return false;
  if (b.startsWith("/") || b.endsWith("/")) return false;
  if (b.includes("..") || b.includes("//")) return false;
  if (b.startsWith("-") || b.startsWith(".")) return false;
  if (b.endsWith(".lock")) return false;
  return true;
}

/** 指定时刻在 tz 下的 UTC 偏移（毫秒）：把 ts 当成本地时间读出来，与 ts 的差 */
function tzOffsetMs(tz: string, ts: number): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = dtf.formatToParts(new Date(ts));
  const get = (t: string): number => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUTC = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return asUTC - ts;
}

/** tz 下某日某时对应的 UTC 时间戳（迭代修正偏移，夏令时切换日也可用） */
export function zonedTimeToUtc(dateStr: string, timeStr: string, tz: string): number {
  const target = Date.parse(`${dateStr}T${timeStr}:00Z`);
  let utc = target - tzOffsetMs(tz, target);
  for (let i = 0; i < 3; i++) {
    const next = target - tzOffsetMs(tz, utc);
    if (next === utc) break;
    utc = next;
  }
  return utc;
}

/** now 在 tz 下的日历日期 YYYY-MM-DD */
export function dateInTimezone(now: number, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now));
}

/** 下一次备份时刻：今天的定时已过就取明天同一时间 */
export function nextBackupAt(now: number, time: string, tz: string): number {
  const today = dateInTimezone(now, tz);
  let cand = zonedTimeToUtc(today, time, tz);
  if (cand <= now) {
    const tomorrow = dateInTimezone(now + 24 * 3600 * 1000, tz);
    cand = zonedTimeToUtc(tomorrow, time, tz);
    if (cand <= now) cand = zonedTimeToUtc(dateInTimezone(cand + 24 * 3600 * 1000, tz), time, tz);
  }
  return cand;
}

// ---- 备份仓库地址与账号 Token 认证 ----

type ParsedRepo = { httpsUrl: string; shorthand: string };

const SSH_RE = /^git@github\.com:([A-Za-z0-9_][A-Za-z0-9_.-]*)\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\.git$/;
const HTTPS_RE = /^https:\/\/github\.com\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\.git$/;
const SHORT_RE = /^([A-Za-z0-9_][A-Za-z0-9_.-]*)\/([A-Za-z0-9_][A-Za-z0-9_.-]*)$/;

/** 仓库地址三种写法，都只认 github.com，其他一律拒绝（防 SSRF 与命令注入）：
 * 简写 账号/仓库（末尾多余的 .git 去掉）、完整 HTTPS、完整 SSH（存量配置兼容），
 * 内部一律归一化成 HTTPS 地址（备份只走账号 Token + HTTPS）。
 * 简写不带主机头，所以只含 :// 或 @ 的都不会误进简写。 */
export function parseBackupRepo(repo: string): ParsedRepo | null {
  const trimmed = repo.trim();
  const m = SSH_RE.exec(trimmed) ?? HTTPS_RE.exec(trimmed);
  if (m) {
    const [, owner, name] = m as unknown as [string, string, string];
    return { httpsUrl: `https://github.com/${owner}/${name}.git`, shorthand: `${owner}/${name}` };
  }
  const sh = SHORT_RE.exec(trimmed);
  if (!sh) return null;
  const [, owner, rawName] = sh as unknown as [string, string, string];
  if (owner.includes("..") || rawName.includes("..")) return null;
  const name = rawName.endsWith(".git") ? rawName.slice(0, -4) : rawName;
  if (!name) return null;
  return { httpsUrl: `https://github.com/${owner}/${name}.git`, shorthand: `${owner}/${name}` };
}

/** 从一段脚本/文本里提取第一个 GitHub 仓库地址（SSH 或 HTTPS 完整写法），
 * 提不到返回 null。供自迁移兜底用：旧站的仓库地址可能只嵌在旧 ~/backup.sh 里。 */
function extractRepoFromScript(content: string): ParsedRepo | null {
  const m =
    /(git@github\.com:[A-Za-z0-9_][A-Za-z0-9_.-]*\/[A-Za-z0-9_][A-Za-z0-9_.-]*\.git|https:\/\/github\.com\/[A-Za-z0-9_][A-Za-z0-9_.-]*\/[A-Za-z0-9_][A-Za-z0-9_.-]*\.git)/.exec(
      content,
    );
  if (!m) return null;
  return parseBackupRepo(m[1]);
}

/** 当前备份仓库与分支：settings 优先，缺失时回退 config.json（恢复换库后
 * settings 可能没有，config 里的地址能跟着走）；分支空 = 仓库默认分支。
 * 仓库地址回简写 账号/仓库（界面显示与表单回填用；git 远程在同步时
 * 再归一化成 HTTPS）。 */
async function resolveBackupRepoBranch(
  store: SettingsStore,
  configPath: string,
): Promise<{ repo: string | null; branch: string; accountId: number }> {
  const cfg = readLiveConfig(configPath);
  const rawRepo = (await store.get(KEY_BACKUP_REPO)) ?? cfg.BACKUP_REPO ?? null;
  const repo = rawRepo ? (parseBackupRepo(rawRepo)?.shorthand ?? rawRepo) : null;
  const branch = (await store.get(KEY_BACKUP_BRANCH)) ?? cfg.BACKUP_BRANCH ?? "";
  const rawAccount = (await store.get(KEY_BACKUP_ACCOUNT_ID)) ?? cfg.BACKUP_ACCOUNT_ID ?? "";
  const accountId = Number.parseInt(rawAccount, 10);
  return { repo, branch, accountId: Number.isInteger(accountId) && accountId > 0 ? accountId : 0 };
}

/** 账号 Token 解析口：node/server.ts 用 accounts 表 + decryptText 适配；
 * 账号不存在/解密失败返回 null。备份模块本身不直接碰数据库。 */
export type AccountTokenResolver = (accountId: number) => Promise<string | null>;

/** 取备份认证：备份只走账号 Token。未选账号（存量站）或账号被删/解密失败
 * 都明确抛错，不静默回退任何其他方式。 */
async function resolveBackupAuth(
  store: SettingsStore,
  deps: { configPath: string; resolveAccountToken?: AccountTokenResolver },
): Promise<{ accountId: number; token: string }> {
  const { accountId } = await resolveBackupRepoBranch(store, deps.configPath);
  if (accountId === 0) {
    throw new Error("尚未选择备份账号，请在备份设置里选择 GitHub 账号");
  }
  const token = deps.resolveAccountToken ? await deps.resolveAccountToken(accountId) : null;
  if (!token) {
    throw new Error("备份所选的 GitHub 账号不存在或 Token 无法解密，请在备份设置里重新选择账号");
  }
  return { accountId, token };
}

/** git 凭据 env：credential helper 运行时从环境变量读 Token，
 * Token 不进 remote URL、不进脚本、不回显到 git 输出。 */
function gitTokenEnv(token: string): NodeJS.ProcessEnv {
  return {
    [BACKUP_TOKEN_ENV]: token,
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "credential.helper",
    GIT_CONFIG_VALUE_0: `!f() { echo username=x-access-token; echo "password=$${BACKUP_TOKEN_ENV}"; }; f`,
  };
}

/** backup.sh 子进程的认证 env：运行时解密账号 Token 注入
 * （未选账号/账号被删时抛错，调用方按备份失败处理）。 */
export async function backupGitEnv(
  store: SettingsStore,
  deps: { configPath: string; resolveAccountToken?: AccountTokenResolver },
): Promise<NodeJS.ProcessEnv> {
  const { token } = await resolveBackupAuth(store, deps);
  return gitTokenEnv(token);
}

/** 输出脱敏：万一 git 输出里带了 Token，回传/记录前抹掉 */
function redactToken(text: string, token: string | null): string {
  return token ? text.split(token).join("***") : text;
}

// ---- config.json 的 live 读写（BACKUP_TOKEN 改后立即生效，不靠启动时快照）----

export function readLiveConfig(configPath: string): Record<string, string> {
  try {
    const raw = JSON.parse(readFileSync(configPath, "utf8")) as unknown;
    if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw as Record<string, string>;
  } catch {
    /* 无文件或损坏按空配置处理 */
  }
  return {};
}

export function writeLiveConfig(configPath: string, cfg: Record<string, string>): void {
  writeFileSync(configPath, `${JSON.stringify(cfg, null, 2)}\n`, "utf8");
  chmodSync(configPath, 0o600);
}

// ---- ~/backup.sh 模板（WAL checkpoint 后打 zip 推私库）----

/**
 * 打包命令片段（bash）：把 db 与 cfg 打成 zip，两个文件都在 zip 根目录。
 * 工具链 fallback：优先 zip -j，没有则用 python3 zipfile，都没有就明确失败。
 * 参数是已转义/已加引号的 shell 片段（调用方负责 shellQuote）。
 * 单独抽出来是为了测试能用受控 PATH 覆盖 fallback（见 backup.test.ts）。
 */
export function buildZipPackSnippet(db: string, cfg: string, zip: string): string {
  return `if command -v zip >/dev/null 2>&1; then
  zip -j ${zip} ${db} ${cfg}
elif command -v python3 >/dev/null 2>&1; then
  python3 - ${db} ${cfg} ${zip} <<'PYEOF'
import sys, zipfile
with zipfile.ZipFile(sys.argv[3], "w", zipfile.ZIP_DEFLATED) as z:
    z.write(sys.argv[1], "cronhub.db")
    z.write(sys.argv[2], "config.json")
PYEOF
else
  echo "备份失败：服务器上既没有 zip 也没有 python3，无法压缩" >&2
  exit 1
fi`;
}

/**
 * 解压命令片段（bash）：把 zip 里的文件解到 destDir。
 * 优先 unzip，没有则用 python3 zipfile，都没有就明确失败。
 * 参数是已转义/已加引号的 shell 片段（调用方负责 shellQuote）。
 */
export function buildZipExtractSnippet(zip: string, destDir: string): string {
  return `if command -v unzip >/dev/null 2>&1; then
  unzip -o -q ${zip} -d ${destDir}
elif command -v python3 >/dev/null 2>&1; then
  python3 -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])' ${zip} ${destDir}
else
  echo "恢复失败：服务器上既没有 unzip 也没有 python3，无法解压" >&2
  exit 1
fi`;
}

/**
 * 生成 ~/backup.sh 的内容。branch 为空 = 仓库默认分支（模板与之前逐字一致）；
 * 填了分支时：本地已有克隆就 fetch 后切到该分支再拉，没有就 clone -b，远端
 * 还没有该分支时 clone 默认分支再 checkout -b 新建，首次 push 用 -u。
 * 保留逻辑按分支自然生效（每分支各留最新 5 个 zip）。
 */
export function buildBackupScriptContent(opts: {
  appDir: string;
  backupDir: string;
  /** HTTPS 仓库地址；Token 经 CRONHUB_BACKUP_GITHUB_TOKEN 环境变量注入，
   * 脚本里不含 Token 明文 */
  backupRepo: string;
  branch?: string;
}): string {
  const branch = opts.branch ?? "";
  if (!isValidBackupBranch(branch)) throw new Error("备份分支名格式不对");
  // 同步段：无分支时保持旧的三行不变（已部署站的自迁移比对靠它幂等）。
  const syncBlock = branch
    ? `BRANCH=${shellQuote(branch)}
if [ -d "$BK/.git" ]; then
  cd "$BK"
  git remote set-url origin ${opts.backupRepo} 2>/dev/null || git remote add origin ${opts.backupRepo}
  git fetch origin
  git checkout "$BRANCH" 2>/dev/null || git checkout -b "$BRANCH"
  git pull --ff-only origin "$BRANCH" || true
else
  git clone -b "$BRANCH" ${opts.backupRepo} "$BK" 2>/dev/null || { git clone ${opts.backupRepo} "$BK" && cd "$BK" && git checkout -b "$BRANCH"; }
  cd "$BK"
fi`
    : `[ -d "$BK/.git" ] || git clone ${opts.backupRepo} "$BK"
cd "$BK"
git remote set-url origin ${opts.backupRepo} 2>/dev/null || git remote add origin ${opts.backupRepo}
git pull --ff-only`;
  const pushCmd = branch ? `git push -u origin "$BRANCH"` : "git push";
  const authBlock = `if [ -z "\${${BACKUP_TOKEN_ENV}:-}" ]; then
  echo "备份失败：未提供 GitHub Token（${BACKUP_TOKEN_ENV}），请在面板里触发备份" >&2
  exit 1
fi
export GIT_TERMINAL_PROMPT=0
export GIT_CONFIG_COUNT=1
export GIT_CONFIG_KEY_0=credential.helper
export GIT_CONFIG_VALUE_0='!f() { echo username=x-access-token; echo "password=$${BACKUP_TOKEN_ENV}"; }; f'`;
  return `#!/bin/bash
set -e
APPDIR=${opts.appDir}
BK=${opts.backupDir}
${authBlock}
${syncBlock}
NODE=""
for v in 26 24 22 20 18; do
  B=/usr/local/bin/node$v
  [ -x "$B" ] || continue
  if $B -e "require('node:sqlite')" 2>/dev/null; then NODE=$B; break; fi
done
[ -n "$NODE" ] || NODE=$(command -v node || echo node)
$NODE -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(process.argv[1]);db.exec('PRAGMA wal_checkpoint(TRUNCATE)');db.close()" "$APPDIR/cronhub.db" || true
# 备份是单个 zip：Cronhub-<北京时间>.zip，里面只有根目录的 cronhub.db 与 config.json
# 时间只取一次：文件名与仓库 README 里的时间是同一时刻
TS=$(TZ=Asia/Shanghai date +%Y-%m-%d-%H-%M-%S)
NAME="Cronhub-$TS.zip"
${buildZipPackSnippet('"$APPDIR/cronhub.db"', '"$APPDIR/config.json"', '"$NAME"')}
# GitHub 单文件 100MB 硬上限（>50MB 警告）：只警告不拦截，大小用 wc -c 取精确字节数。
# 警告行固定格式 BACKUP_SIZE_WARNING，服务端据此经通知渠道发警告。
BYTES=$(wc -c < "$NAME" | tr -d ' ')
if [ "$BYTES" -gt 52428800 ]; then
  echo "BACKUP_SIZE_WARNING name=$NAME bytes=$BYTES" >&2
  echo "警告：备份文件 $NAME 大小 $BYTES 字节，已超过 50MB，接近 GitHub 单文件 100MB 上限" >&2
fi
# 只留最新 ${MAX_BACKUPS} 个 zip，删更旧的；旧格式散文件一并删掉
COUNT=$(ls Cronhub-*.zip 2>/dev/null | wc -l)
if [ "$COUNT" -gt ${MAX_BACKUPS} ]; then
  ls Cronhub-*.zip | sort | head -n $((COUNT - ${MAX_BACKUPS})) | while IFS= read -r OLD; do rm -f -- "$OLD"; done
fi
rm -f cronhub.db config.json
# 仓库 README 与 zip 在同一次提交里更新（备份失败时 set -e 已提前退出，不会写到它）
# 大小用 wc -c 取精确字节数再格式化：du 量的是磁盘块占用（FreeBSD 手册写明
# du 显示 file system block usage，真实大小要用 -A），在 serv00 上曾把
# 168054 字节的 zip 报成 512B；本地复现 1462 字节的 zip 被 du 报成 4.0K。
# README 每行末尾两个空格是 Markdown 硬换行，否则 GitHub 渲染会连成一行。
if [ "$BYTES" -ge 1073741824 ]; then
  SIZE="$((BYTES / 1073741824))G"
elif [ "$BYTES" -ge 1048576 ]; then
  SIZE="$((BYTES / 1048576))M"
elif [ "$BYTES" -ge 1024 ]; then
  SIZE="$((BYTES / 1024))K"
else
  SIZE="$BYTES"B
fi
SHOW_DATE=$(printf '%s' "$TS" | cut -d- -f1-3)
SHOW_TIME=$(printf '%s' "$TS" | cut -d- -f4-6 | tr '-' ':')
{
  printf '%s  \n' "Cronhub 备份" "最新备份: $NAME" "备份时间: $SHOW_DATE $SHOW_TIME" "文件大小: $SIZE"
} > README.md
git add -A
git -c user.name="ct8-backup" -c user.email="backup@ct8.local" commit -m "backup $(TZ=Asia/Shanghai date +%Y-%m-%dT%H:%M:%S+08:00)" || exit 0
${pushCmd}
`;
}

/**
 * 自迁移：只要配了备份仓库，就按当前模板重生成 ~/backup.sh
 * （内容相同就不写，幂等）。线上站升级后不用重新保存设置，第一次新备份
 * （定时/手动/token）就自动切到当前格式（HTTPS + 账号 Token）。
 * 兜底：旧站的仓库地址可能只嵌在旧 ~/backup.sh 里，settings 与 config 都没有
 * BACKUP_REPO（22:20/22:22 两次备份因此没切到 zip）；这时从旧脚本里提取地址
 * 再迁移，并把地址记到 settings 与 config，面板也能显示仓库地址。
 */
export async function ensureCurrentBackupScript(
  store: SettingsStore,
  deps: { home: string; appDir: string; configPath: string; backupScript?: string },
): Promise<void> {
  const p = deps.backupScript ?? join(deps.home, "backup.sh");
  let cur = "";
  try {
    cur = readFileSync(p, "utf8");
  } catch {
    /* 没有就新建 */
  }
  const { repo, branch } = await resolveBackupRepoBranch(store, deps.configPath);
  let parsed = repo ? parseBackupRepo(repo) : null;
  if (!parsed) {
    parsed = cur ? extractRepoFromScript(cur) : null;
    if (!parsed) return;
    await store.set(KEY_BACKUP_REPO, parsed.httpsUrl);
    const cfg = readLiveConfig(deps.configPath);
    cfg.BACKUP_REPO = parsed.httpsUrl;
    writeLiveConfig(deps.configPath, cfg);
  }
  const content = buildBackupScriptContent({
    appDir: deps.appDir,
    backupDir: join(deps.home, "cronhub-backup-repo"),
    backupRepo: parsed.httpsUrl,
    branch,
  });
  if (cur !== content) {
    writeFileSync(p, content, "utf8");
    chmodSync(p, 0o755);
  }
}

/** 写 ~/backup.sh 并补 BACKUP_TOKEN / 仓库 / 分支到 config.json
 * （config 没有 BACKUP_TOKEN 才生成，保留其他键含 BACKUP_ACCOUNT_ID，600 权限）。 */
function writeBackupScriptAndConfig(
  parsed: ParsedRepo,
  branch: string,
  deps: { home: string; appDir: string; configPath: string },
): void {
  const scriptPath = join(deps.home, "backup.sh");
  writeFileSync(
    scriptPath,
    buildBackupScriptContent({
      appDir: deps.appDir,
      backupDir: join(deps.home, "cronhub-backup-repo"),
      backupRepo: parsed.httpsUrl,
      branch,
    }),
    "utf8",
  );
  chmodSync(scriptPath, 0o755);
  const cfg = readLiveConfig(deps.configPath);
  if (!cfg.BACKUP_TOKEN) cfg.BACKUP_TOKEN = Buffer.from(randomBytes(24)).toString("hex");
  cfg.BACKUP_REPO = parsed.httpsUrl;
  cfg.BACKUP_BRANCH = branch;
  writeLiveConfig(deps.configPath, cfg);
}

/** 配置备份仓库：校验地址与所选账号（必填，Token 须可解密）→ 写 ~/backup.sh
 * → 补 BACKUP_TOKEN。仓库地址同时记到 settings 与 config.json 的 BACKUP_REPO
 * （恢复会换库，config 里的地址能跟着走）；分支与账号同理双写。
 * branch 不传 = 沿用已有分支（只换仓库时不重置分支）。 */
export async function ensureBackupSetup(
  repo: string,
  store: SettingsStore,
  deps: {
    home: string;
    appDir: string;
    configPath: string;
    resolveAccountToken?: AccountTokenResolver;
  },
  branch: string | undefined,
  accountId: number,
): Promise<void> {
  const parsed = parseBackupRepo(repo);
  if (!parsed) throw new Error("备份仓库地址格式不对");
  const existing = await resolveBackupRepoBranch(store, deps.configPath);
  const effectiveBranch = branch ?? existing.branch;
  if (!isValidBackupBranch(effectiveBranch)) throw new Error("备份分支名格式不对");
  if (!Number.isInteger(accountId) || accountId <= 0) {
    throw new Error("请选择 GitHub 账号");
  }
  const token = deps.resolveAccountToken ? await deps.resolveAccountToken(accountId) : null;
  if (!token) {
    throw new Error("所选 GitHub 账号不存在或 Token 无法解密，请重新选择账号");
  }
  writeBackupScriptAndConfig(parsed, effectiveBranch, deps);
  const cfg = readLiveConfig(deps.configPath);
  cfg.BACKUP_ACCOUNT_ID = String(accountId);
  writeLiveConfig(deps.configPath, cfg);
  await store.set(KEY_BACKUP_REPO, parsed.httpsUrl);
  await store.set(KEY_BACKUP_BRANCH, effectiveBranch);
  await store.set(KEY_BACKUP_ACCOUNT_ID, String(accountId));
}

/** 首次设置恢复后补写 ~/backup.sh 与 BACKUP_TOKEN（写进恢复后的 config.json，
 * 保留恢复出的 BACKUP_ACCOUNT_ID，后续备份照常走该账号 Token；
 * 恢复出的 config 没有账号时，后续备份会提示去备份设置选账号）。 */
export async function ensureRestoredBackupScript(
  repo: string,
  deps: { home: string; appDir: string; configPath: string },
  branch: string,
): Promise<void> {
  const parsed = parseBackupRepo(repo);
  if (!parsed) throw new Error("备份仓库地址格式不对");
  if (!isValidBackupBranch(branch)) throw new Error("备份分支名格式不对");
  writeBackupScriptAndConfig(parsed, branch, deps);
}

// ---- 执行器（可注入桩，测试不跑真 git/真备份）----

type ExecResult = { ok: boolean; output: string };
export type ExecFn = (
  file: string,
  args: string[],
  opts?: { timeout?: number; env?: NodeJS.ProcessEnv },
) => Promise<ExecResult>;

function execFileAsync(
  file: string,
  args: string[],
  opts: { timeout?: number; env?: NodeJS.ProcessEnv } = {},
): Promise<ExecResult> {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { timeout: opts.timeout ?? BACKUP_TIMEOUT_MS, maxBuffer: 1 << 20, env: { ...process.env, ...opts.env } },
      (err, stdout, stderr) => {
        const output = `${stdout}\n${stderr}`.trim().slice(-20000);
        if (err) resolve({ ok: false, output: output || String(err.message) });
        else resolve({ ok: true, output });
      },
    );
  });
}

/** shell 单引号转义（路径是服务端配置，仍做转义防意外字符） */
export function shellQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

export type BackupDeps = {
  home: string;
  appDir: string;
  domain: string;
  configPath: string;
  /** 默认 ~/backup.sh */
  backupScript?: string;
  /** 默认 ~/cronhub-backup-repo */
  backupDir?: string;
  /** 默认 node:sqlite checkpoint；失败不阻断（backup.sh 自己也会 checkpoint） */
  checkpoint?: () => Promise<void>;
  /** 备份失败时的通知（默认走已有通知渠道） */
  notifyFailure?: (error: string) => Promise<void>;
  /** 备份成功但 zip 超 50MB 时的警告通知（默认走已有通知渠道） */
  notifyWarning?: (message: string) => Promise<void>;
  /** 默认 detached：sleep 2 后 devil www restart（让本次响应先发出去） */
  restart?: (domain: string) => void;
  /** 备份认证账号的 Token 解析（server.ts 注入） */
  resolveAccountToken?: AccountTokenResolver;
  exec?: ExecFn;
  /** 默认 bash -c；恢复与回滚包走 shell（tar/git show 需重定向） */
  shell?: (cmd: string, env?: NodeJS.ProcessEnv) => Promise<ExecResult>;
};

function backupScriptPath(deps: BackupDeps): string {
  return deps.backupScript ?? join(deps.home, "backup.sh");
}

export function backupRepoDir(deps: BackupDeps): string {
  return deps.backupDir ?? join(deps.home, "cronhub-backup-repo");
}

async function defaultCheckpoint(dbPath: string): Promise<void> {
  if (!existsSync(dbPath)) return;
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(dbPath);
  try {
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  } finally {
    db.close();
  }
}

function defaultRestart(domain: string): void {
  const child = spawn("bash", ["-c", `sleep 2; devil www restart "${domain}"`], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();
}

function makeBackupNotify(env: Env, make: (message: string) => NotifyPayload): (message: string) => Promise<void> {
  return async (message: string) => {
    try {
      const channels = await getChannels(env);
      if (channels.length === 0) return;
      const payload = make(message.slice(0, 500));
      await Promise.allSettled(channels.map((ch) => sendNotify(ch, payload)));
    } catch {
      /* 告警失败不影响备份流程本身 */
    }
  };
}

export function makeNotifyFailure(env: Env): (error: string) => Promise<void> {
  return makeBackupNotify(env, (error) => notifyBackupFailed({ error, instance: env.INSTANCE_LABEL, time: formatNotifyTime(Date.now()) }));
}

export function makeNotifyWarning(env: Env): (message: string) => Promise<void> {
  return makeBackupNotify(env, (message) => notifyBackupWarning({ message, instance: env.INSTANCE_LABEL, time: formatNotifyTime(Date.now()) }));
}

// ---- 备份执行 ----

type BackupResult = { ok: boolean; error?: string; sizeWarningBytes?: number };

async function doBackup(store: SettingsStore, deps: BackupDeps): Promise<BackupResult> {
  try {
    await (deps.checkpoint ?? (() => defaultCheckpoint(join(deps.appDir, "cronhub.db"))))();
  } catch {
    /* checkpoint 失败不阻断，backup.sh 里还会再做一次 */
  }
  // 运行时解密账号 Token 注入 env（未选账号/账号被删在此抛错，startBackup 记为失败）
  const { token } = await resolveBackupAuth(store, deps);
  const exec = deps.exec ?? execFileAsync;
  const r = await exec("bash", [backupScriptPath(deps)], {
    timeout: BACKUP_TIMEOUT_MS,
    env: gitTokenEnv(token),
  });
  if (!r.ok) {
    return { ok: false, error: redactToken(r.output || "备份脚本执行失败", token).slice(0, 500) };
  }
  // backup.sh 超 50MB 时输出固定格式警告行，解析出实际大小供通知用
  const warn = /BACKUP_SIZE_WARNING\b[^\n]*\bbytes=(\d+)/.exec(r.output);
  return warn ? { ok: true, sizeWarningBytes: Number(warn[1]) } : { ok: true };
}

/**
 * 跑一次备份并记 last_*。daily=true 时先把当天的日期占下来（即使失败也不在
 * 当天重试——每天只备份一次）；daily=false 是手动触发，不写 last_date，
 * 不占每日一次的名额。
 */
export async function startBackup(
  store: SettingsStore,
  deps: BackupDeps,
  opts: { daily: boolean; now?: number },
): Promise<BackupResult> {
  if (!tryAcquireBackupLock()) return { ok: false, error: "备份正在进行中" };
  try {
    const now = opts.now ?? Date.now();
    if (opts.daily) {
      const tz = (await store.get(KEY_BACKUP_TIMEZONE)) || DEFAULT_BACKUP_TIMEZONE;
      await store.set(KEY_BACKUP_LAST_DATE, dateInTimezone(now, tz));
    }
    await store.set(KEY_BACKUP_LAST_AT, String(now));
    await store.set(KEY_BACKUP_LAST_STATUS, "running");
    await store.set(KEY_BACKUP_LAST_ERROR, "");
    let result: BackupResult;
    try {
      // 自迁移：配了仓库就先按当前模板重生成 backup.sh（幂等），再跑备份
      await ensureCurrentBackupScript(store, deps);
      result = await doBackup(store, deps);
    } catch (e) {
      result = { ok: false, error: `备份执行异常：${e instanceof Error ? e.message : "未知错误"}`.slice(0, 500) };
    }
    await store.set(KEY_BACKUP_LAST_AT, String(Date.now()));
    await store.set(KEY_BACKUP_LAST_STATUS, result.ok ? "success" : "failed");
    await store.set(KEY_BACKUP_LAST_ERROR, result.ok ? "" : (result.error ?? "备份失败"));
    if (!result.ok && deps.notifyFailure) {
      try {
        await deps.notifyFailure(result.error ?? "备份失败");
      } catch {
        /* 通知失败不影响结果记录 */
      }
    }
    if (result.ok && result.sizeWarningBytes && deps.notifyWarning) {
      try {
        const mb = (result.sizeWarningBytes / 1024 / 1024).toFixed(1);
        await deps.notifyWarning(`备份文件 ${mb} MB，已超过 50MB，接近 GitHub 单文件 100MB 上限`);
      } catch {
        /* 通知失败不影响结果记录 */
      }
    }
    return result;
  } finally {
    releaseBackupLock();
  }
}

// 同一轮 tick 内重复检查的互斥：检查本身很快，但 startBackup 是异步长任务，
// 占位写 last_date 之前不能让下一秒的 tick 再认领一次。
let dueCheckRunning = false;

/**
 * 定时检查（interval tick 每秒调一次，不阻塞 tick）：启用、已配置、到了
 * 当天定时时刻、今天还没跑过，才跑。返回 ran=false 时 reason 说明原因。
 */
export async function runBackupIfDue(
  store: SettingsStore,
  deps: BackupDeps,
  now: number = Date.now(),
): Promise<{ ran: boolean; reason?: string; ok?: boolean }> {
  if (dueCheckRunning) return { ran: false, reason: "checking" };
  dueCheckRunning = true;
  try {
    const enabled = await store.get(KEY_BACKUP_ENABLED);
    if (enabled !== "1") return { ran: false, reason: "disabled" };
    // 自迁移先跑：配了仓库就按当前模板重生成 backup.sh，旧站不用重新保存设置
    try {
      await ensureCurrentBackupScript(store, deps);
    } catch {
      return { ran: false, reason: "migrate-failed" };
    }
    if (!existsSync(backupScriptPath(deps))) return { ran: false, reason: "not-configured" };
    const time = (await store.get(KEY_BACKUP_TIME)) || DEFAULT_BACKUP_TIME;
    const tz = (await store.get(KEY_BACKUP_TIMEZONE)) || DEFAULT_BACKUP_TIMEZONE;
    const today = dateInTimezone(now, tz);
    if ((await store.get(KEY_BACKUP_LAST_DATE)) === today) return { ran: false, reason: "already-done" };
    if (now < zonedTimeToUtc(today, time, tz)) return { ran: false, reason: "not-due" };
    if (isBackupRunning()) return { ran: false, reason: "running" };
    // 先占位写当天日期，再后台启动（startBackup 里还会再写一次，无妨）
    await store.set(KEY_BACKUP_LAST_DATE, today);
    void startBackup(store, deps, { daily: true, now }).catch((e) =>
      console.error("backup error:", e instanceof Error ? e.message : e),
    );
    return { ran: true };
  } finally {
    dueCheckRunning = false;
  }
}

type BackupStatus = {
  configured: boolean;
  enabled: boolean;
  time: string;
  timezone: string;
  repo: string | null;
  /** 备份分支：空字符串 = 仓库默认分支 */
  branch: string;
  /** 备份认证账号：>0 = 该 GitHub 账号 Token；0 = 未选账号 */
  accountId: number;
  nextRunAt: number | null;
  lastAt: number | null;
  lastStatus: string | null;
  lastError: string | null;
  running: boolean;
};

export async function readBackupStatus(store: SettingsStore, deps: BackupDeps): Promise<BackupStatus> {
  const [enabled, time, tz, lastAt, lastStatus, lastError, lastDate] = await Promise.all([
    store.get(KEY_BACKUP_ENABLED),
    store.get(KEY_BACKUP_TIME),
    store.get(KEY_BACKUP_TIMEZONE),
    store.get(KEY_BACKUP_LAST_AT),
    store.get(KEY_BACKUP_LAST_STATUS),
    store.get(KEY_BACKUP_LAST_ERROR),
    store.get(KEY_BACKUP_LAST_DATE),
  ]);
  const { repo, branch, accountId } = await resolveBackupRepoBranch(store, deps.configPath);
  const t = time && isValidBackupTime(time) ? time : DEFAULT_BACKUP_TIME;
  const zone = tz && isValidTimezone(tz) ? tz : DEFAULT_BACKUP_TIMEZONE;
  const isEnabled = enabled === "1";
  const configured = existsSync(backupScriptPath(deps));
  const now = Date.now();
  let nextRunAt: number | null = null;
  if (isEnabled && configured) {
    const today = dateInTimezone(now, zone);
    // 今天已跑过（定时或占位）→ 下一次是明天同一时间；否则按今天/明天算
    nextRunAt =
      lastDate === today
        ? zonedTimeToUtc(dateInTimezone(now + 24 * 3600 * 1000, zone), t, zone)
        : nextBackupAt(now, t, zone);
  }
  const lastAtNum = lastAt ? Number(lastAt) : NaN;
  return {
    configured,
    enabled: isEnabled,
    time: t,
    timezone: zone,
    repo,
    branch,
    accountId,
    nextRunAt,
    lastAt: Number.isFinite(lastAtNum) && lastAtNum > 0 ? lastAtNum : null,
    lastStatus: lastStatus || null,
    lastError: lastError || null,
    running: isBackupRunning(),
  };
}

// ---- 备份列表与恢复 ----

export type ZipEntry = { name: string; size: number; date: string };
export type TarEntry = { name: string; mtime: number; size: number };

/** 仓库工作树里的备份（纯文件系统，不连网、不跑 git）：zip 按文件名倒序
 * （即时间倒序）最多 MAX_BACKUPS 个。 */
export function listRepoBackups(dir: string): { zips: ZipEntry[] } {
  const zips: ZipEntry[] = [];
  let names: string[] = [];
  try {
    names = readdirSync(dir);
  } catch {
    return { zips };
  }
  for (const name of names) {
    if (!BACKUP_ZIP_RE.test(name)) continue;
    try {
      const st = statSync(join(dir, name));
      if (!st.isFile()) continue;
      zips.push({ name, size: st.size, date: zipNameToIso(name) ?? "" });
    } catch {
      /* 单个文件读失败跳过 */
    }
  }
  zips.sort((a, b) => (a.name < b.name ? 1 : a.name > b.name ? -1 : 0));
  return { zips: zips.slice(0, MAX_BACKUPS) };
}

export async function listBackups(deps: BackupDeps): Promise<{ zips: ZipEntry[]; tars: TarEntry[] }> {
  const { zips } = listRepoBackups(backupRepoDir(deps));
  const tars: TarEntry[] = [];
  try {
    for (const name of readdirSync(deps.home)) {
      if (!/^[^\n/]+-backup-\d{8}-\d{6}\.tar\.gz$/.test(name)) continue;
      try {
        const st = statSync(join(deps.home, name));
        if (st.isFile()) tars.push({ name, mtime: st.mtimeMs, size: st.size });
      } catch {
        /* 单个文件读失败跳过 */
      }
    }
  } catch {
    /* 家目录读失败时只返回仓库部分 */
  }
  tars.sort((a, b) => b.mtime - a.mtime);
  return { zips, tars };
}

export function validateRestoreTarget(sel: { file?: string; tar?: string }): {
  file?: string;
  tar?: string;
} {
  const { file, tar } = sel;
  const count = (file ? 1 : 0) + (tar ? 1 : 0);
  if (count !== 1) throw new Error("请选择一个备份");
  if (file && !BACKUP_ZIP_RE.test(file)) throw new Error("备份文件名格式不对");
  if (tar) {
    if (tar.includes("/") || tar.includes("..") || !/^[^\n/]+-backup-\d{8}-\d{6}\.tar\.gz$/.test(tar)) {
      throw new Error("备份包路径不合法");
    }
  }
  return { file, tar };
}

/**
 * 备份仓库同步（HTTPS + Token）：没有就 clone，有就 pull，并切到指定分支。
 * branch 为空 = 默认分支（行为与之前一致）；填了分支时：
 *  - 没有本地克隆：先 clone -b，远端还没有该分支就 clone 默认分支再 checkout -b 新建；
 *  - 已有克隆：fetch 后 checkout（远端已有则自动建跟踪分支），没有就 checkout -b 新建，
 *    切过去后再拉一次（远端还没有该分支时拉取失败不阻断，备份时首次 push 会建分支）。
 * 分支名非法直接抛错（防命令注入；exec 是 argv 数组本已安全，再加一道校验）。
 */
export async function syncBackupRepo(
  repo: string,
  deps: { home: string; backupDir?: string; exec?: ExecFn; token: string; timeoutMs?: number },
  branch = "",
): Promise<void> {
  const parsed = parseBackupRepo(repo);
  if (!parsed) throw new Error("备份仓库地址格式不对");
  if (!isValidBackupBranch(branch)) throw new Error("备份分支名格式不对");
  const dir = deps.backupDir ?? join(deps.home, "cronhub-backup-repo");
  const exec = deps.exec ?? execFileAsync;
  if (!deps.token) throw new Error("未提供 GitHub Token");
  const remoteUrl = parsed.httpsUrl;
  const env = gitTokenEnv(deps.token);
  const cloneFailed = new Error(
    "拉取备份仓库失败，请检查 GitHub Token 对备份仓库的 Contents 读写权限",
  );
  if (!existsSync(join(dir, ".git"))) {
    if (branch) {
      const r = await exec("git", ["clone", "-b", branch, remoteUrl, dir], { env, timeout: deps.timeoutMs });
      if (!r.ok) {
        // 分支在远端还不存在：clone 默认分支，再新建本地分支
        const r2 = await exec("git", ["clone", remoteUrl, dir], { env, timeout: deps.timeoutMs });
        if (!r2.ok) throw cloneFailed;
        const r3 = await exec("git", ["-C", dir, "checkout", "-b", branch], { env, timeout: deps.timeoutMs });
        if (!r3.ok) throw new Error("创建备份分支失败");
      }
    } else {
      const r = await exec("git", ["clone", remoteUrl, dir], { env, timeout: deps.timeoutMs });
      if (!r.ok) throw cloneFailed;
    }
  } else if (branch) {
    // 换过备份仓库时旧克隆的 origin 还是旧地址：先改过来再 fetch，
    // 否则列表/恢复/备份全都还在读旧仓库
    const setUrl = await exec("git", ["-C", dir, "remote", "set-url", "origin", remoteUrl], { env, timeout: deps.timeoutMs });
    if (!setUrl.ok) await exec("git", ["-C", dir, "remote", "add", "origin", remoteUrl], { env, timeout: deps.timeoutMs });
    // fetch 失败不阻断：本地已有该分支时仍可切过去用（离线也能列出/恢复本地备份）
    await exec("git", ["-C", dir, "fetch", "origin"], { env, timeout: deps.timeoutMs });
    const co = await exec("git", ["-C", dir, "checkout", branch], { env, timeout: deps.timeoutMs });
    if (!co.ok) {
      const nb = await exec("git", ["-C", dir, "checkout", "-b", branch], { env, timeout: deps.timeoutMs });
      if (!nb.ok) throw new Error("切换备份分支失败");
    } else {
      // 切到已有的分支后拉一次；远端还没有该分支时失败不阻断
      await exec("git", ["-C", dir, "pull", "--ff-only", "origin", branch], { env, timeout: deps.timeoutMs });
    }
  } else {
    const setUrl = await exec("git", ["-C", dir, "remote", "set-url", "origin", remoteUrl], { env, timeout: deps.timeoutMs });
    if (!setUrl.ok) await exec("git", ["-C", dir, "remote", "add", "origin", remoteUrl], { env, timeout: deps.timeoutMs });
    const r = await exec("git", ["-C", dir, "pull", "--ff-only"], { env, timeout: deps.timeoutMs });
    if (!r.ok) throw new Error("备份仓库更新失败");
  }
}

/**
 * 恢复：先把当前 db+config 打回滚包 → checkpoint → 覆盖 db/config（config 600）
 * → 删 -wal/-shm → onRestored（首次设置恢复时用来补写 backup.sh）→ detached 重启。
 * file 限 Cronhub-<北京时间>.zip 格式、tar 限家目录直属的 *-backup-*.tar.gz，
 * 拒绝任何含路径的输入；zip 从仓库已提交的版本取（git show HEAD），解压后
 * 必须齐 cronhub.db 与 config.json 两个文件才继续。
 */
export async function restoreBackup(
  _store: SettingsStore,
  deps: BackupDeps,
  sel: { file?: string; tar?: string },
  opts: { onRestored?: () => Promise<void> } = {},
): Promise<{ restoring: true; preRestore: string }> {
  const target = validateRestoreTarget(sel);
  const shell = deps.shell ?? ((cmd: string, env?: NodeJS.ProcessEnv) => execFileAsync("bash", ["-c", cmd], { env }));
  const ts = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").split(".")[0];
  const preRestore = join(deps.home, `cronhub-pre-restore-${ts}.tar.gz`);
  const dbPath = join(deps.appDir, "cronhub.db");
  const cfgPath = join(deps.appDir, "config.json");

  // 回滚包：只含现有的 db/config
  const files: string[] = [];
  if (existsSync(dbPath)) files.push("cronhub.db");
  if (existsSync(cfgPath)) files.push("config.json");
  if (files.length > 0) {
    const r = await shell(
      `cd ${shellQuote(deps.appDir)} && tar -czf ${shellQuote(preRestore)} ${files.map(shellQuote).join(" ")}`,
    );
    if (!r.ok) throw new Error("当前数据打包失败，已停止恢复");
  }

  try {
    await (deps.checkpoint ?? (() => defaultCheckpoint(dbPath)))();
  } catch {
    /* checkpoint 失败不阻断，继续覆盖 */
  }

  if (target.file) {
    const dir = backupRepoDir(deps);
    const tmp = mkdtempSync(join(tmpdir(), "cronhub-restore-"));
    try {
      const zipTmp = join(tmp, target.file);
      const r = await shell(
        `git -C ${shellQuote(dir)} show HEAD:${shellQuote(target.file)} > ${shellQuote(zipTmp)}`,
      );
      if (!r.ok) throw new Error("从备份仓库取备份文件失败");
      const extDir = join(tmp, "extracted");
      mkdirSync(extDir, { recursive: true });
      const r2 = await shell(buildZipExtractSnippet(zipTmp, extDir));
      if (!r2.ok) throw new Error("备份解压失败");
      const dbSrc = join(extDir, "cronhub.db");
      const cfgSrc = join(extDir, "config.json");
      if (!existsSync(dbSrc) || !existsSync(cfgSrc)) throw new Error("备份里没有 cronhub.db 或 config.json");
      cpSync(dbSrc, dbPath);
      cpSync(cfgSrc, cfgPath);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  } else {
    const tarPath = join(deps.home, target.tar as string);
    if (!existsSync(tarPath)) throw new Error("备份包不存在");
    const list = await shell(`tar -tzf ${shellQuote(tarPath)}`);
    if (!list.ok) throw new Error("备份包无法读取");
    const entries = list.output.split("\n").map((s) => s.trim()).filter(Boolean);
    // tar 结构可能是 <域名>/public_nodejs/cronhub.db，按后缀定位
    const dbEntry = entries.find((e) => e.endsWith("/cronhub.db"));
    const cfgEntry = entries.find((e) => e.endsWith("/config.json"));
    if (!dbEntry || !cfgEntry) throw new Error("备份包里没有 cronhub.db 或 config.json");
    const tmp = mkdtempSync(join(tmpdir(), "cronhub-restore-"));
    try {
      const r = await shell(
        `tar -xzf ${shellQuote(tarPath)} -C ${shellQuote(tmp)} ${shellQuote(dbEntry)} ${shellQuote(cfgEntry)}`,
      );
      if (!r.ok) throw new Error("备份包解包失败");
      cpSync(join(tmp, dbEntry), dbPath);
      cpSync(join(tmp, cfgEntry), cfgPath);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  chmodSync(cfgPath, 0o600);
  rmSync(join(deps.appDir, "cronhub.db-wal"), { force: true });
  rmSync(join(deps.appDir, "cronhub.db-shm"), { force: true });

  await opts.onRestored?.();
  (deps.restart ?? defaultRestart)(deps.domain);
  return { restoring: true as const, preRestore };
}

// ---- 管理员接口（挂 node/server.ts，管理员会话鉴权；GET/POST /api/backup 的
// token 版触发保留在 server.ts 不动，供外部触发兼容）----

type BackupAdminDeps = {
  isAdmin: (req: Request) => Promise<boolean>;
  store: SettingsStore;
  deps: BackupDeps;
};

/** /api/backup/status|config|run|list|restore 的分发（不含 token 版 /api/backup） */
export async function handleBackupAdmin(req: Request, admin: BackupAdminDeps): Promise<Response> {
  if (!(await admin.isAdmin(req))) return jsonErr("未登录", 401);
  const { store, deps } = admin;
  const p = new URL(req.url).pathname;
  const method = req.method;

  if (p === "/api/backup/status" && method === "GET") {
    return jsonOk(await readBackupStatus(store, deps));
  }

  if (p === "/api/backup/config" && method === "POST") {
    const body = await readJsonBody(req);
    if (!body) return jsonErr("请求体必须是 JSON 对象", 400);
    const enabled = body.enabled === true || body.enabled === 1 || body.enabled === "1";
    const time = typeof body.time === "string" ? body.time : "";
    const timezone = typeof body.timezone === "string" ? body.timezone : "";
    const repo = typeof body.repo === "string" ? body.repo.trim() : "";
    // branch 不传 = 不改分支；传空字符串 = 改回默认分支
    const branch = typeof body.branch === "string" ? body.branch.trim() : undefined;
    // 备份是可选项：accountId 不传 = 沿用已选账号；传 0 = 不使用备份（清除账号）；
    // 只有开启定时备份或填了仓库地址时才必须有有效账号
    const accountId =
      body.accountId === undefined ? undefined : Number(body.accountId);
    if (!isValidBackupTime(time)) return jsonErr("备份时间格式不对，用 HH:MM（如 02:30）", 400);
    if (timezone && !isValidTimezone(timezone)) return jsonErr("时区名称无效", 400);
    if (repo && !parseBackupRepo(repo)) return jsonErr("备份仓库地址格式不对", 400);
    if (branch !== undefined && !isValidBackupBranch(branch)) {
      return jsonErr("备份分支名格式不对：只能用字母、数字、. _ / -，不能以 / 开头或结尾、不能含 ..", 400);
    }
    if (accountId !== undefined && (!Number.isInteger(accountId) || accountId < 0)) {
      return jsonErr("账号选择无效", 400);
    }
    if (accountId !== undefined && accountId > 0) {
      const token = deps.resolveAccountToken
        ? await deps.resolveAccountToken(accountId)
        : null;
      if (!token) return jsonErr("所选 GitHub 账号不存在或 Token 无法解密，请重新选择账号", 400);
    }
    if (enabled) {
      const effAccountId =
        accountId ?? (await resolveBackupRepoBranch(store, deps.configPath)).accountId;
      if (effAccountId <= 0) {
        return jsonErr("开启定时备份需要选择 GitHub 账号；不用备份请关闭定时备份并选「不使用备份」", 400);
      }
    }
    try {
      if (repo) {
        const effAccountId =
          accountId ?? (await resolveBackupRepoBranch(store, deps.configPath)).accountId;
        if (effAccountId <= 0) return jsonErr("填了备份仓库需要选择 GitHub 账号；不用备份请清空仓库地址并选「不使用备份」", 400);
        await ensureBackupSetup(
          repo,
          store,
          {
            home: deps.home,
            appDir: deps.appDir,
            configPath: deps.configPath,
            resolveAccountToken: deps.resolveAccountToken,
          },
          branch,
          effAccountId,
        );
      } else if (branch !== undefined || accountId !== undefined) {
        // 只改分支/账号（accountId=0 = 不使用备份，清除账号双写）；账号有效性已在上面校验
        const cfg = readLiveConfig(deps.configPath);
        if (branch !== undefined) {
          await store.set(KEY_BACKUP_BRANCH, branch);
          cfg.BACKUP_BRANCH = branch;
        }
        if (accountId !== undefined) {
          await store.set(KEY_BACKUP_ACCOUNT_ID, String(accountId));
          cfg.BACKUP_ACCOUNT_ID = String(accountId);
        }
        writeLiveConfig(deps.configPath, cfg);
        await ensureCurrentBackupScript(store, deps);
      }
      if (enabled && !existsSync(backupScriptPath(deps))) {
        return jsonErr("还没有配置备份仓库，请先填仓库地址保存", 400);
      }
      await store.set(KEY_BACKUP_ENABLED, enabled ? "1" : "0");
      await store.set(KEY_BACKUP_TIME, time);
      if (timezone) await store.set(KEY_BACKUP_TIMEZONE, timezone);
      const status = await readBackupStatus(store, deps);
      // 保存后尽量把本地克隆切到新分支（后台跑，失败不阻断保存；下次备份时
      // 脚本里也会切，列表/恢复时也会再同步一次）
      void (async () => {
        try {
          const effRepo = status.repo;
          if (effRepo && status.accountId > 0) {
            const { token } = await resolveBackupAuth(store, deps);
            await syncBackupRepo(
              effRepo,
              { home: deps.home, backupDir: backupRepoDir(deps), exec: deps.exec, token },
              status.branch,
            );
          }
        } catch {
          /* 同步失败不影响已保存的配置 */
        }
      })();
      return jsonOk(status);
    } catch (e) {
      return jsonErr(`保存失败：${e instanceof Error ? e.message : "未知错误"}`, 500);
    }
  }

  if (p === "/api/backup/run" && method === "POST") {
    if (isBackupRunning()) return jsonErr("备份正在进行中", 409);
    void startBackup(store, deps, { daily: false }).catch((e) =>
      console.error("manual backup error:", e instanceof Error ? e.message : e),
    );
    return jsonOk({ started: true });
  }

  if (p === "/api/backup/list" && method === "GET") {
    // 未选账号/账号被删等认证问题明确报错；网络同步失败仍返回本地列表
    let token: string;
    try {
      ({ token } = await resolveBackupAuth(store, deps));
    } catch (e) {
      return jsonErr(e instanceof Error ? e.message : "备份认证不可用", 500);
    }
    try {
      const { repo, branch } = await resolveBackupRepoBranch(store, deps.configPath);
      if (repo) {
        await syncBackupRepo(
          repo,
          { home: deps.home, backupDir: backupRepoDir(deps), exec: deps.exec, token, timeoutMs: 20_000 },
          branch,
        );
      }
    } catch {
      /* 同步失败不阻断列表展示 */
    }
    return jsonOk(await listBackups(deps));
  }

  if (p === "/api/backup/restore" && method === "POST") {
    const body = await readJsonBody(req);
    if (!body) return jsonErr("请求体必须是 JSON 对象", 400);
    const file = typeof body.file === "string" ? body.file : undefined;
    const tar = typeof body.tar === "string" ? body.tar : undefined;
    if (body.legacy !== undefined || file === "legacy") {
      return jsonErr("旧格式备份已不再支持，请用 zip 格式备份恢复", 400);
    }
    try {
      // 从仓库恢复（zip）时，先把本地克隆切到当前配置的分支再恢复，
      // 保证恢复的是该分支的备份；默认分支时不强制同步（离线也能从本地克隆恢复）。
      if (file) {
        const { repo, branch } = await resolveBackupRepoBranch(store, deps.configPath);
        if (repo && branch) {
          const { token } = await resolveBackupAuth(store, deps);
          await syncBackupRepo(
            repo,
            { home: deps.home, backupDir: backupRepoDir(deps), exec: deps.exec, token },
            branch,
          );
        }
      }
      const r = await restoreBackup(store, deps, { file, tar });
      return jsonOk(r);
    } catch (e) {
      return jsonErr(`恢复失败：${e instanceof Error ? e.message : "未知错误"}`, 500);
    }
  }

  return jsonErr("Not Found", 404);
}
