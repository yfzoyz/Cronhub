// 热升级（仅 Node 版）：版本检查与一键升级。
// 只按发行版检查，不跟分支的每次推送：只有发布了 GitHub Release 才算
// 新版本，小修小改不触发更新。流程：先调 Releases API 取最新发行版
// 的 tag，没有发行版时直接返回无更新（带说明，不是错误）；有 tag 后
// 用 git/trees API 取该 tag 的整棵树，按 "path blob-sha" 行清单算
// dist-node/ 的组合哈希（version.json 每次构建的 builtAt 都不同，排
// 除在外），与本地站点目录的哈希比对；commit 与 tag 只做展示。
// 检查只在用户点开「检查更新」弹窗时触发；菜单入口是否显示靠本地的
// GET /api/version 探测，不连 GitHub。
// 接口只挂在 node/server.ts，不进 src/server——CF Workers 版无法自我
// 升级；升级不碰用户数据与配置：内置升级步骤只换 app.js/public/
// version.json/schema.sql，不覆盖 config.json 与 cronhub.db。
// 注意：升级不再调 install.sh（install.sh 只做全新安装与卸载）；升级步骤
// 由 buildUpgradeCommand 拼装（git 拉取发行版 tag + 拷文件 + devil 重启），
// 测试覆盖命令内容。
import { closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { jsonErr, jsonOk } from "./http";

type VersionInfo = { commit: string; builtAt: string | null };
type CheckResult =
  | { supported: true; current: string; latest: string; updateAvailable: boolean; note?: string }
  | { supported: true; error: string };

const SHA_RE = /^[0-9a-f]{7,40}$/;
const RELEASE_TAG_RE = /^v\d+(?:\.\d+){2,3}$/;

/** 发行版 tag 只认 vX.Y.Z 或 vX.Y.Z.W：它会被拼进升级 bash 命令，必须先校验。 */
export function isValidReleaseTag(tag: string): boolean {
  return RELEASE_TAG_RE.test(tag);
}

const GITHUB_BRANCH = "serv00-ct8";
const GITHUB_RELEASES_LATEST_URL = "https://api.github.com/repos/yfzoyz/Cronhub/releases/latest";
/** 发行版列表（最新在前），用来把本地内容哈希反查成发行版号。 */
const GITHUB_RELEASES_URL = "https://api.github.com/repos/yfzoyz/Cronhub/releases?per_page=20";
/** 反查时最多比对的发行版数（够用了，列表很短）。 */
const MAX_RELEASES_TO_MATCH = 10;
/** git/trees API 地址（ref 可以是分支名或发行版 tag）。 */
const treesUrl = (ref: string): string =>
  `https://api.github.com/repos/yfzoyz/Cronhub/git/trees/${encodeURIComponent(ref)}?recursive=1`;
/** dist-node 在远端树里的目录前缀；本地站点目录就是 dist-node 的内容本身。 */
const DIST_NODE_PREFIX = "dist-node/";
/** 每次构建都会变（builtAt），不参与内容比较。 */
const EXCLUDED_FROM_HASH = "dist-node/version.json";

/** 一键升级的步骤（前后端共用同一份顺序；前端进度条按此渲染）。 */
export const UPGRADE_STEPS = [
  "备份数据库",
  "备份站点目录",
  "拉取代码",
  "复制文件",
  "重启服务",
  "验证上线",
] as const;

type UpgradeProgressStatus = "idle" | "running" | "done" | "failed";

type UpgradeProgress = {
  status: UpgradeProgressStatus;
  /** 已完成步数（0..totalSteps） */
  stepIndex: number;
  totalSteps: number;
  /** 当前步骤名；全部完成时为"完成" */
  step: string;
  steps: string[];
  error: string;
  startedAt: string | null;
  updatedAt: string | null;
  /** 进度文件所在的升级备份目录（没有进度时为 null） */
  backupDir: string | null;
};

/** running 状态超过这么久没有更新，视为升级进程已中断（不等它一辈子）。 */
export const UPGRADE_PROGRESS_STALE_MS = 10 * 60 * 1000;

/** 写进度文件（Node 侧：升级启动时写初始状态；bash 侧用同格式覆盖更新）。 */
export function writeProgressFile(
  file: string,
  state: Omit<UpgradeProgress, "steps" | "backupDir"> & { steps?: string[]; backupDir?: string | null },
): void {
  const full: UpgradeProgress = { steps: [...UPGRADE_STEPS], backupDir: null, ...state };
  writeFileSync(file, `${JSON.stringify(full)}\n`, "utf8");
}

/** 找到最新的升级进度文件：备份目录按时间戳命名，字典序即时间序；
 * 只认含有 progress.json 的目录（旧的手动备份目录里没有）。 */
export function findLatestProgressFile(home: string): string | null {
  const base = join(home, "cronhub-upgrade-backup");
  let names: string[];
  try {
    names = readdirSync(base);
  } catch {
    return null;
  }
  const dirs = names
    .filter((n) => {
      try {
        return statSync(join(base, n)).isDirectory();
      } catch {
        return false;
      }
    })
    .sort()
    .reverse();
  for (const d of dirs) {
    const p = join(base, d, "progress.json");
    if (existsSync(p)) return p;
  }
  return null;
}

/** 读最新一次升级的进度（状态在磁盘上，服务重启后照样能读到）。
 * 没有升级过返回 idle；running 但超过 10 分钟没更新视为已中断，报 failed。 */
export function readUpgradeProgress(home: string): UpgradeProgress {
  const idle: UpgradeProgress = {
    status: "idle",
    stepIndex: 0,
    totalSteps: UPGRADE_STEPS.length,
    step: "",
    steps: [...UPGRADE_STEPS],
    error: "",
    startedAt: null,
    updatedAt: null,
    backupDir: null,
  };
  const file = findLatestProgressFile(home);
  if (!file) return idle;
  const backupDir = dirname(file);
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    const status =
      raw.status === "running" || raw.status === "done" || raw.status === "failed" ? raw.status : "failed";
    const stepIndex =
      typeof raw.stepIndex === "number" && Number.isFinite(raw.stepIndex)
        ? Math.max(0, Math.min(UPGRADE_STEPS.length, Math.floor(raw.stepIndex)))
        : 0;
    const updatedAt = typeof raw.updatedAt === "string" ? raw.updatedAt : null;
    const startedAt = typeof raw.startedAt === "string" ? raw.startedAt : null;
    const error = typeof raw.error === "string" ? raw.error : "";
    const step =
      typeof raw.step === "string" && raw.step
        ? raw.step
        : stepIndex >= UPGRADE_STEPS.length
          ? "完成"
          : (UPGRADE_STEPS[stepIndex] ?? "");
    let out: UpgradeProgress = {
      status,
      stepIndex,
      totalSteps: UPGRADE_STEPS.length,
      step,
      steps: [...UPGRADE_STEPS],
      error,
      startedAt,
      updatedAt,
      backupDir,
    };
    if (status === "running") {
      const t = updatedAt ? Date.parse(updatedAt) : NaN;
      if (Number.isNaN(t) || Date.now() - t > UPGRADE_PROGRESS_STALE_MS) {
        out = { ...out, status: "failed", error: "升级过程超过 10 分钟没有进展，可能已中断" };
      }
    }
    return out;
  } catch {
    return { ...idle, status: "failed", error: "进度文件损坏，无法读取", backupDir };
  }
}

/** 升级成功自动删旧备份：只删进度为 done 且完成超过宽限期的备份目录。
 * 失败/进行中的备份保留备查；没有 progress.json 的目录（如手动备份）不动。
 * 宽限期默认 10 分钟，与进度 stale 判定一致——前端 180 秒轮询窗口内绝
 * 不会删，网络抖动也不会让已完成的升级误报失败。返回删掉的目录。 */
export const UPGRADE_BACKUP_CLEANUP_GRACE_MS = 10 * 60 * 1000;
/** 新进程定期清理的间隔。 */
const UPGRADE_BACKUP_CLEANUP_INTERVAL_MS = 60_000;

export function cleanupSuccessfulUpgradeBackups(
  home: string,
  now: number = Date.now(),
  graceMs: number = UPGRADE_BACKUP_CLEANUP_GRACE_MS,
): string[] {
  const base = join(home, "cronhub-upgrade-backup");
  let names: string[];
  try {
    names = readdirSync(base);
  } catch {
    return [];
  }
  const deleted: string[] = [];
  for (const name of names) {
    const dir = join(base, name);
    try {
      if (!statSync(dir).isDirectory()) continue;
      const file = join(dir, "progress.json");
      if (!existsSync(file)) continue;
      const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
      if (raw.status !== "done") continue; // 失败/进行中保留备查
      const updatedAt = typeof raw.updatedAt === "string" ? Date.parse(raw.updatedAt) : NaN;
      if (Number.isNaN(updatedAt) || now - updatedAt < graceMs) continue;
      rmSync(dir, { recursive: true, force: true });
      deleted.push(dir);
    } catch {
      continue; // 单个目录读/删失败不拖垮整轮清理
    }
  }
  return deleted;
}

/** 启动定期清理（由升级后的新进程负责删，升级脚本本身不管删）：
 * 新进程起来后每分钟扫一次，把已完成超过宽限期的升级备份删掉；失败的
 * 保留。unref，不阻止进程退出；只在 node/server.ts 启动时调一次。 */
export function startUpgradeBackupCleanup(home: string): void {
  const run = () => {
    try {
      cleanupSuccessfulUpgradeBackups(home);
    } catch {
      /* 清理失败不影响主服务 */
    }
  };
  run();
  setInterval(run, UPGRADE_BACKUP_CLEANUP_INTERVAL_MS).unref();
}

export function isValidSha(s: string): boolean {
  return SHA_RE.test(s);
}

/** git blob SHA：sha1("blob <len>\\0" + 内容)，与 GitHub contents API 返回的 sha 一致。 */
export function gitBlobSha(content: Buffer): string {
  const h = createHash("sha1");
  h.update(`blob ${content.length}\0`);
  h.update(content);
  return h.digest("hex");
}

/** 若干 "path blob-sha" 行（按 path 排序）拼成的组合哈希。 */
export function combineDirHash(entries: Array<{ path: string; sha: string }>): string {
  const lines = [...entries]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map((e) => `${e.path} ${e.sha}`)
    .join("\n");
  return createHash("sha1").update(lines, "utf8").digest("hex");
}

/** 本地站点目录的 dist-node 内容哈希。
 * 只算部署的程序文件（app.js 与 public/ 下的文件）；站点目录里的用户
 * 数据（cronhub.db、config.json 等）不参与比较，version.json 每次构建
 * 的 builtAt 都不同，同样排除。一个程序文件都读不到时返回 null。 */
export function readLocalDirHash(appDir: string): string | null {
  const entries: Array<{ path: string; sha: string }> = [];
  const walk = (dir: string, rel: string): void => {
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      const full = join(dir, name);
      const relPath = rel ? `${rel}/${name}` : name;
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        walk(full, relPath);
      } else if (st.isFile()) {
        if (relPath !== "app.js" && !relPath.startsWith("public/")) continue;
        const remotePath = `${DIST_NODE_PREFIX}${relPath}`;
        if (remotePath === EXCLUDED_FROM_HASH) continue;
        try {
          entries.push({ path: remotePath, sha: gitBlobSha(readFileSync(full)) });
        } catch {
          // 单个文件读失败时跳过，不让一次损坏拖垮整个比较
        }
      }
    }
  };
  walk(appDir, "");
  if (entries.length === 0) return null;
  return combineDirHash(entries);
}

/** 有新版本当且仅当远端 dist-node 内容哈希已知且与本地不同；本地算不出哈希时有远端哈希即视为可升级。 */
export function hasContentUpdate(localHash: string | null, remoteHash: string): boolean {
  if (!remoteHash || !isValidSha(remoteHash)) return false;
  if (!localHash) return true;
  return localHash !== remoteHash;
}

/** 读站点目录的 version.json；缺失或损坏时 current="dev"。 */
export function readVersion(appDir: string): VersionInfo {
  try {
    const raw = JSON.parse(readFileSync(join(appDir, "version.json"), "utf8")) as {
      commit?: unknown;
      builtAt?: unknown;
    };
    const commit = typeof raw.commit === "string" && isValidSha(raw.commit) ? raw.commit : "dev";
    const builtAt = typeof raw.builtAt === "string" ? raw.builtAt : null;
    return { commit, builtAt };
  } catch {
    return { commit: "dev", builtAt: null };
  }
}

/** GitHub API 错误：限流时带上恢复时间，调用方可据此短时缓存失败，避免反复重试。 */
export class GitHubApiError extends Error {
  readonly status: number;
  readonly rateLimitResetAt: number | null;
  constructor(status: number, rateLimitResetAt: number | null) {
    const resetText = rateLimitResetAt
      ? `，约 ${new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(rateLimitResetAt))} 后恢复`
      : "";
    super(rateLimitResetAt ? `GitHub API 限流（${status}）${resetText}` : `GitHub API ${status}`);
    this.name = "GitHubApiError";
    this.status = status;
    this.rateLimitResetAt = rateLimitResetAt;
  }
}

function githubApiError(res: Response): GitHubApiError {
  const remaining = res.headers.get("x-ratelimit-remaining");
  const reset = Number(res.headers.get("x-ratelimit-reset"));
  const rateLimited = (res.status === 403 || res.status === 429) && remaining === "0" && Number.isFinite(reset) && reset > 0;
  return new GitHubApiError(res.status, rateLimited ? reset * 1000 : null);
}

/** 取发行版列表的 tag（最新在前）；列表取不到时返回空数组（调用方回退显示）。 */
export async function fetchReleaseTags(fetchFn: typeof fetch = fetch): Promise<string[]> {
  const res = await fetchFn(GITHUB_RELEASES_URL, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "cronhub-node-upgrade" },
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 404) return [];
  if (!res.ok) throw githubApiError(res);
  const data = (await res.json()) as unknown;
  if (!Array.isArray(data)) throw new Error("GitHub 返回异常");
  const tags: string[] = [];
  for (const e of data as Array<{ tag_name?: unknown }>) {
    if (typeof e.tag_name === "string" && e.tag_name) tags.push(e.tag_name);
  }
  return tags.slice(0, MAX_RELEASES_TO_MATCH);
}

/** 检查更新的 GitHub 侧缓存：只缓存 GitHub API 返回的发行版数据（最新 tag、
 * 最新 tag 的 dist-node 哈希、发行版列表、各 tag 的树哈希），短窗口 5 分钟。
 * 本地 version.json / 内容哈希每次实时算，不参与缓存；升级进度读进度文件，
 * 同样每次实时读。升级启动时清缓存（新进程本就会重建内存缓存）。
 * 刚发版后 5 分钟内检查可能仍显示旧发行版，属可接受的延迟。 */
export const UPGRADE_CHECK_CACHE_TTL_MS = 5 * 60 * 1000;

type GitHubReleaseSnapshot = {
  at: number;
  /** 最新发行版 tag；null = 仓库没有任何发行版 */
  latestTag: string | null;
  /** 最新 tag 的 dist-node 组合哈希；无发行版时为 null */
  latestHash: string | null;
  /** 发行版列表（最新在前） */
  tags: string[];
  /** 各 tag 的 dist-node 组合哈希（取不到的 tag 不在里面） */
  hashByTag: Map<string, string>;
};

let githubSnapshot: GitHubReleaseSnapshot | null = null;
/** 限流失败短时缓存到 GitHub 给出的恢复时间，期间不再打 API。 */
let githubRateLimitFailure: { until: number; message: string } | null = null;

/** 清掉检查更新的 GitHub 缓存（测试用；升级启动时也会清）。 */
export function clearUpgradeCheckCache(): void {
  githubSnapshot = null;
  githubRateLimitFailure = null;
}

/** 纯函数：按 tag 顺序（最新在前）找第一个内容哈希与本地一致的发行版号；都没有时回退。 */
export function resolveDisplayVersionFromHashes(
  localHash: string | null,
  fallback: string,
  tags: string[],
  hashByTag: Map<string, string>,
): string {
  if (!localHash) return fallback;
  for (const tag of tags) {
    if (hashByTag.get(tag) === localHash) return tag;
  }
  return fallback;
}

/** 取（或复用）GitHub 发行版快照：缓存命中时零外部调用；未命中时按需取，
 * 不再把最近 10 个发行版的树全取一遍（未认证 GitHub API 每 IP 每小时只有
 * 60 次，ct8 是共享出口 IP）。本地已是最新版只调 2 次；本地是上一版调
 * 4 次（最新 tag + 最新树 + 列表 + 上一版树，匹配上立即停）。
 * 任一关键调用失败时抛错；限流失败缓存到恢复时间，期间不再打 API。 */
async function loadGitHubReleaseSnapshot(
  fetchFn: typeof fetch = fetch,
  now: number,
  localHash: string | null,
): Promise<GitHubReleaseSnapshot> {
  if (githubSnapshot !== null && now - githubSnapshot.at < UPGRADE_CHECK_CACHE_TTL_MS) {
    return githubSnapshot;
  }
  if (githubRateLimitFailure !== null && now < githubRateLimitFailure.until) {
    throw new Error(githubRateLimitFailure.message);
  }
  try {
    const release = await fetchLatestRelease(fetchFn);
    if (!release) {
      const snap: GitHubReleaseSnapshot = { at: now, latestTag: null, latestHash: null, tags: [], hashByTag: new Map() };
      githubSnapshot = snap;
      return snap;
    }
    const latestHash = await fetchRemoteDirHash(fetchFn, release.tag);
    const hashByTag = new Map<string, string>([[release.tag, latestHash]]);
    let tags: string[] = [release.tag];
    if (localHash && localHash !== latestHash) {
      try {
        tags = await fetchReleaseTags(fetchFn);
      } catch {
        tags = [release.tag];
      }
      for (const tag of tags) {
        if (tag === release.tag) continue;
        try {
          const hash = await fetchRemoteDirHash(fetchFn, tag);
          hashByTag.set(tag, hash);
          if (hash === localHash) break;
        } catch {
          // 某个旧发行版的树取不到只影响当前版本显示，继续往下找
        }
      }
    }
    const snap: GitHubReleaseSnapshot = { at: now, latestTag: release.tag, latestHash, tags, hashByTag };
    githubSnapshot = snap;
    githubRateLimitFailure = null;
    return snap;
  } catch (e) {
    if (e instanceof GitHubApiError && e.rateLimitResetAt !== null) {
      githubRateLimitFailure = { until: e.rateLimitResetAt, message: e.message };
    }
    throw e;
  }
}

/** 把本地内容哈希反查成发行版号：逐个发行版算 dist-node 哈希，第一个
 * 与本地相同的 tag 就是当前版本（如 v1.0.1）；都对不上（本地比所有发行版
 * 都新，或列表取不到）时回退到 version.json 的构建 commit。升级判定本身
 * 不走这里，只改“当前版本”的显示，失败时绝不让整个检查报错。 */
export async function resolveCurrentDisplayVersion(
  localHash: string | null,
  fallback: string,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  if (!localHash) return fallback;
  try {
    const tags = await fetchReleaseTags(fetchFn);
    const hashByTag = new Map<string, string>();
    for (const tag of tags) {
      try {
        const hash = await fetchRemoteDirHash(fetchFn, tag);
        hashByTag.set(tag, hash);
        if (hash === localHash) break;
      } catch {
        // 某个发行版的树取不到就跳过，不拖垮整个检查
      }
    }
    return resolveDisplayVersionFromHashes(localHash, fallback, tags, hashByTag);
  } catch {
    // 列表取不到就回退显示，不报错
  }
  return fallback;
}

/** 取最新发行版的 tag；仓库还没有任何发行版时返回 null（404 不是错误）。
 * 只有正式发布的版本才算更新，小修小改的推送不触发。 */
export async function fetchLatestRelease(fetchFn: typeof fetch = fetch): Promise<{ tag: string } | null> {
  const res = await fetchFn(GITHUB_RELEASES_LATEST_URL, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "cronhub-node-upgrade" },
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw githubApiError(res);
  const data = (await res.json()) as { tag_name?: unknown };
  if (typeof data.tag_name !== "string" || !data.tag_name) throw new Error("GitHub 返回异常");
  return { tag: data.tag_name };
}

/** 取指定 ref（发行版 tag，默认分支）上 dist-node/ 的组合哈希（决定是否有更新）。
 * 用 git/trees API 一次拿到整棵树，只取 blob 类型的 dist-node/ 文件，
 * 排除每次构建都变的 version.json；树被截断时直接抛错，不拿半棵树比较。 */
export async function fetchRemoteDirHash(fetchFn: typeof fetch = fetch, ref: string = GITHUB_BRANCH): Promise<string> {
  const res = await fetchFn(treesUrl(ref), {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "cronhub-node-upgrade" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw githubApiError(res);
  const data = (await res.json()) as { tree?: unknown; truncated?: unknown };
  if (!Array.isArray(data.tree)) throw new Error("GitHub 返回异常");
  if (data.truncated === true) throw new Error("GitHub 树被截断，无法比较");
  const entries: Array<{ path: string; sha: string }> = [];
  for (const e of data.tree as Array<{ path?: unknown; sha?: unknown; type?: unknown }>) {
    if (e.type !== "blob" || typeof e.path !== "string" || typeof e.sha !== "string") continue;
    if (!e.path.startsWith(DIST_NODE_PREFIX) || e.path === EXCLUDED_FROM_HASH) continue;
    if (!isValidSha(e.sha)) throw new Error("GitHub 返回异常");
    entries.push({ path: e.path, sha: e.sha });
  }
  if (entries.length === 0) throw new Error("GitHub 树里没有 dist-node 文件");
  return combineDirHash(entries);
}

export type UpgradeDeps = {
  /** 站点目录（生产上就是 dist-node 内容所在目录） */
  appDir: string;
  /** 用户家目录：备份放 ~/cronhub-upgrade-backup/，install.sh 拉取的源码在 ~/cronhub-src/ */
  home: string;
  /** 站点域名，站点域名（不能靠 $USER 默认值）（不能靠 $USER 默认值） */
  domain: string;
  /** 管理员会话校验（node/server.ts 用会话 Cookie 实现） */
  isAdmin: (req: Request) => Promise<boolean>;
  /** 升级前对当前库做 WAL checkpoint（可选） */
  checkpoint?: () => void;
  /** 测试注入：fetch 实现 */
  fetchFn?: typeof fetch;
  /** 测试注入：spawn 实现（默认 node:child_process 的 spawn） */
  spawnImpl?: typeof spawn;
  /** 测试注入：验证上线用的地址（默认 https://<domain>/）；传 "" 跳过验证 */
  verifyUrl?: string;
  /** 测试注入：附加到升级子进程的环境变量（如 fake git/devil 的 PATH） */
  spawnEnv?: NodeJS.ProcessEnv;
};

export async function handleVersion(req: Request, deps: UpgradeDeps): Promise<Response> {
  if (!(await deps.isAdmin(req))) return jsonErr("未登录", 401);
  return jsonOk(readVersion(deps.appDir));
}

export async function handleUpgradeCheck(req: Request, deps: UpgradeDeps): Promise<Response> {
  if (!(await deps.isAdmin(req))) return jsonErr("未登录", 401);
  // 本地版本与内容哈希每次实时算，不进缓存（缓存只覆盖 GitHub 侧数据）
  const versionCommit = readVersion(deps.appDir).commit;
  const localHash = readLocalDirHash(deps.appDir);
  try {
    const snap = await loadGitHubReleaseSnapshot(deps.fetchFn, Date.now(), localHash);
    if (!snap.latestTag) {
      // 还没有任何发行版：不算有更新，也不算错误，前端显示提示即可
      return jsonOk({
        supported: true,
        current: versionCommit,
        latest: "",
        updateAvailable: false,
        note: "暂无发行版",
      } satisfies CheckResult);
    }
    // “当前版本”显示：本地内容与某个发行版一致时显示该发行版号（如 v1.0.1），
    // 对不上时才回退到 version.json 的构建 commit；升级判定仍只看哈希
    const current = resolveDisplayVersionFromHashes(localHash, versionCommit, snap.tags, snap.hashByTag);
    return jsonOk({
      supported: true,
      current,
      latest: snap.latestTag,
      updateAvailable: hasContentUpdate(localHash, snap.latestHash ?? ""),
    } satisfies CheckResult);
  } catch (e) {
    // GitHub 不可达时不 500：前端据此显示“检查失败”，菜单入口本身仍有效
    return jsonOk({
      supported: true,
      error: `检查失败：${e instanceof Error ? e.message : "网络异常"}`,
    } satisfies CheckResult);
  }
}

let upgradeRunning = false;

/** 升级进度查询（仅管理员）：最新一次升级的步骤状态；没有升级过返回 idle。 */
export async function handleUpgradeProgress(req: Request, deps: UpgradeDeps): Promise<Response> {
  if (!(await deps.isAdmin(req))) return jsonErr("未登录", 401);
  return jsonOk(readUpgradeProgress(deps.home));
}

/**
 * 内置升级命令（install.sh 只做全新安装与卸载，升级不再经过它）：
 * 拉取 ~/cronhub-src 到目标发行版 tag（没有就 clone 该 tag）→ 拷 dist-node 的
 * app.js、version.json、public/、src/schema.sql 到站点目录 → 权限
 * → devil www restart → 验证首页 200。只换程序文件，不碰 config.json 与 cronhub.db。
 * 传了 progressFile 时，关键步骤前后往进度文件写状态（见 progress()/fail()），
 * 服务重启后新进程照样能读到；不传时保持原来的纯命令。任一步骤失败时
 * fail() 先自动回退（备份里的程序文件拷回 + 重启服务）再写 failed 进度；
 * 成功后备份目录不由脚本删，改由新进程定期清理（见
 * cleanupSuccessfulUpgradeBackups），失败的备份保留备查。
 */
export function buildUpgradeCommand(deps: UpgradeDeps, progressFile: string | undefined, targetTag: string): string {
  if (!isValidReleaseTag(targetTag)) throw new Error(`发行版号不合法：${targetTag}`);
  const srcDir = join(deps.home, "cronhub-src");
  // 验证上线用的地址：默认站点的 https 首页；传空字符串时跳过验证（单元测试用）。
  const verifyUrl = deps.verifyUrl === undefined ? `https://${deps.domain}/` : deps.verifyUrl;
  const lines: string[] = ["set -e"];
  // progress <已完成步数> <running|done|failed> <当前步骤名> <错误文本>：
  // 错误文本只用固定文案（无引号/反斜杠/换行），printf 直接写 JSON 是安全的。
  // rollback()：任一步骤失败时自动回退——把备份里的程序文件（app.js、
  // version.json、public/、src/schema.sql）拷回站点目录，删 -wal/-shm 后
  // 重启服务，再写 failed 进度。数据库文件本身不覆盖（升级脚本从不写库，
  // 回退拷库会丢掉升级窗口内写入的心跳/任务数据；新代码的迁移都是追加式，
  // 旧代码跑在已迁移的库上没问题），与面板原有的手动回滚口径一致。
  if (progressFile) {
    lines.push(
      `PROGRESS_FILE="${progressFile}"`,
      `VERIFY_URL="${verifyUrl}"`,
      `APP_DIR="${deps.appDir}"`,
      `BACKUP_DIR="$(dirname "$PROGRESS_FILE")"`,
      `progress() { local now; now=$(date -u +%Y-%m-%dT%H:%M:%SZ); printf '{"status":"%s","stepIndex":%s,"totalSteps":${UPGRADE_STEPS.length},"step":"%s","error":"%s","updatedAt":"%s"}\\n' "$2" "$1" "$3" "$4" "$now" > "$PROGRESS_FILE.tmp" && mv "$PROGRESS_FILE.tmp" "$PROGRESS_FILE" || true; }`,
      `rollback() { local ok=1; cp "$BACKUP_DIR/app.js" "$APP_DIR/app.js" 2>/dev/null || ok=0; cp "$BACKUP_DIR/version.json" "$APP_DIR/version.json" 2>/dev/null || true; rm -rf "$APP_DIR/public" 2>/dev/null || true; cp -r "$BACKUP_DIR/public" "$APP_DIR/public" 2>/dev/null || ok=0; cp "$BACKUP_DIR/src/schema.sql" "$APP_DIR/src/schema.sql" 2>/dev/null || true; chmod -R a+rX "$APP_DIR/public" 2>/dev/null || true; chmod 644 "$APP_DIR/app.js" "$APP_DIR/version.json" 2>/dev/null || true; rm -f "$APP_DIR/cronhub.db-wal" "$APP_DIR/cronhub.db-shm" 2>/dev/null || true; if [ "$ok" = "1" ] && devil www restart "${deps.domain}" 2>/dev/null; then progress "$1" failed "$2" "$3（已自动回退到升级前版本）" || true; else progress "$1" failed "$2" "$3（自动回退失败，请按备份手动恢复）" || true; fi; }`,
      `fail() { rollback "$1" "$2" "$3"; exit 1; }`,
    );
  }
  // 有进度文件时在关键步骤前后打点；没有时不产生空行（保持旧命令原样）。
  const mark = (idx: number, status: "running" | "done", step: string): void => {
    if (progressFile) lines.push(`progress ${idx} ${status} "${step}" "" || true`);
  };
  const guard = (idx: number, step: string, err: string): string =>
    progressFile ? ` || fail ${idx} "${step}" "${err}"` : "";
  mark(2, "running", "拉取代码");
  if (!existsSync(join(srcDir, ".git"))) {
    lines.push(
      `git clone --depth 1 --branch ${targetTag} https://github.com/yfzoyz/Cronhub.git "${srcDir}"${guard(2, "拉取代码", "拉取代码失败")}`,
    );
  } else {
    lines.push(
      `cd "${srcDir}" && git fetch --force --depth 1 origin tag ${targetTag} && git reset --hard FETCH_HEAD${guard(2, "拉取代码", "拉取代码失败")}`,
    );
  }
  if (progressFile) {
    lines.push(`[ -f "${srcDir}/dist-node/app.js" ] || fail 2 "拉取代码" "发行版里没有 dist-node/app.js"`);
  } else {
    lines.push(`[ -f "${srcDir}/dist-node/app.js" ] || { echo "发行版里没有 dist-node/app.js"; exit 1; }`);
  }
  mark(3, "running", "复制文件");
  lines.push(`mkdir -p "${deps.appDir}/src"${guard(3, "复制文件", "复制文件失败")}`);
  lines.push(`cp "${srcDir}/dist-node/app.js" "${deps.appDir}/app.js"${guard(3, "复制文件", "复制文件失败")}`);
  lines.push(
    `cp "${srcDir}/dist-node/version.json" "${deps.appDir}/version.json" 2>/dev/null || echo "警告: 发行版里没有 version.json（旧构建）"`,
  );
  lines.push(`rm -rf "${deps.appDir}/public"${guard(3, "复制文件", "复制文件失败")}`);
  lines.push(`cp -r "${srcDir}/dist-node/public" "${deps.appDir}/public"${guard(3, "复制文件", "复制文件失败")}`);
  lines.push(`cp "${srcDir}/src/schema.sql" "${deps.appDir}/src/schema.sql"${guard(3, "复制文件", "复制文件失败")}`);
  lines.push(`chmod -R a+rX "${deps.appDir}/public"${guard(3, "复制文件", "复制文件失败")}`);
  lines.push(`chmod 644 "${deps.appDir}/app.js" "${deps.appDir}/version.json"${guard(3, "复制文件", "复制文件失败")}`);
  mark(4, "running", "重启服务");
  lines.push(`devil www restart "${deps.domain}"${guard(4, "重启服务", "重启服务失败")}`);
  if (progressFile) {
    if (verifyUrl) {
      mark(5, "running", "验证上线");
      lines.push(`code="000"`);
      lines.push(
        `for i in $(seq 1 15); do code=$(curl -sk -o /dev/null -w '%{http_code}' --max-time 5 "$VERIFY_URL" 2>/dev/null || echo "000"); [ "$code" = "200" ] && break; sleep 1; done`,
      );
      lines.push(`[ "$code" = "200" ] || fail 5 "验证上线" "验证上线失败：首页返回 $code"`);
    }
    mark(6, "done", "完成");
  }
  return lines.join("\n");
}

/** 一键升级：先取最新发行版 tag 并锁定它，再备份当前站点目录，
 * detached 后台跑内置升级命令，立即返回 {upgrading:true}。只拉该 tag
 * 的文件，分支后续更新不会被带进来；取不到发行版时不启动升级。
 * 命令末尾会 devil www restart，旧进程被新进程取代；进度写在备份目录的
 * progress.json 里，前端轮询 /api/upgrade/progress 看步骤，不再只靠
 * /api/upgrade/check 的 updateAvailable 判定成败。 */
export async function handleUpgradeApply(req: Request, deps: UpgradeDeps): Promise<Response> {
  if (req.method !== "POST") return jsonErr("Method Not Allowed", 405);
  if (upgradeRunning) return jsonErr("升级已在进行中", 409);
  if (!(await deps.isAdmin(req))) return jsonErr("未登录", 401);
  if (upgradeRunning) return jsonErr("升级已在进行中", 409);
  // 服务重启后内存标记会丢：再看进度文件，running 且新鲜说明上一次升级还没跑完
  if (readUpgradeProgress(deps.home).status === "running") return jsonErr("升级已在进行中", 409);
  upgradeRunning = true;
  // 升级后本地内容变了：清掉检查更新的 GitHub 缓存，下次检查重新取
  clearUpgradeCheckCache();
  try {
    const release = await fetchLatestRelease(deps.fetchFn);
    if (!release) throw new Error("暂无发行版，无法升级");
    if (!isValidReleaseTag(release.tag)) throw new Error(`发行版号不合法：${release.tag}`);
    deps.checkpoint?.();
    const ts = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").split(".")[0];
    const backupDir = join(deps.home, "cronhub-upgrade-backup", ts);
    if (backupDir === deps.appDir || backupDir.startsWith(`${deps.appDir}/`)) {
      throw new Error("备份目录不能在站点目录内");
    }
    mkdirSync(backupDir, { recursive: true });
    cpSync(deps.appDir, backupDir, { recursive: true });
    // 进度文件：前两步（备份数据库、备份站点目录）已在上面同步做完，写在备份目录里，
    // 服务重启后新进程照样能读到
    const progressFile = join(backupDir, "progress.json");
    const nowIso = new Date().toISOString();
    writeProgressFile(progressFile, {
      status: "running",
      stepIndex: 2,
      totalSteps: UPGRADE_STEPS.length,
      step: UPGRADE_STEPS[2],
      error: "",
      startedAt: nowIso,
      updatedAt: nowIso,
      backupDir,
    });
    const logPath = join(backupDir, "upgrade.log");
    const cmd = buildUpgradeCommand(deps, progressFile, release.tag);
    const logFd = openSync(logPath, "a");
    const spawnFn = deps.spawnImpl ?? spawn;
    const child = spawnFn("bash", ["-c", cmd], {
      detached: true,
      stdio: ["ignore", logFd, logFd],
      env: { ...process.env, DOMAIN: deps.domain, HOME: deps.home, ...(deps.spawnEnv ?? {}) },
    });
    child.on("exit", () => {
      upgradeRunning = false;
    });
    child.on("error", () => {
      upgradeRunning = false;
    });
    closeSync(logFd); // 子进程已继承 fd，父进程关掉自己的那份防泄漏
    child.unref();
    return jsonOk({ upgrading: true, backupDir, latest: release.tag, current: readVersion(deps.appDir).commit });
  } catch (e) {
    upgradeRunning = false;
    return jsonErr(`升级启动失败：${e instanceof Error ? e.message : "未知错误"}`, 500);
  }
}
