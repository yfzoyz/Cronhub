// 热升级（仅 Node 版）：版本检查与一键升级。
// 版本比较按内容不按 commit：快照推送每次都会产生新的远端 commit，
// 即使内容没变，拿 commit 比会对刚升完级的站误报“有更新”。所以是否
// 有更新看 dist-node/app.js 的内容哈希（GitHub contents API 返回的
// blob SHA，与本地 app.js 的 git blob SHA 对比）；commit 只做展示。
// 接口只挂在 node/server.ts，不进 src/server——CF Workers 版无法自我
// 升级；前端靠 GET /api/upgrade/check 是否 200 来探测能力，CF 版没有
// 这个接口（404）即不显示入口。
// 升级不碰用户数据与配置：oneclick.sh upgrade 只换 app.js/public/
// version.json，不覆盖 config.json 与 cronhub.db。
import { cpSync, existsSync, mkdirSync, openSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";

export type VersionInfo = { commit: string; builtAt: string | null };
export type CheckResult =
  | { supported: true; current: string; latest: string; updateAvailable: boolean }
  | { supported: true; error: string };

const SHA_RE = /^[0-9a-f]{7,40}$/;
export const GITHUB_BRANCH = "serv00-ct8";
export const GITHUB_COMMITS_URL = `https://api.github.com/repos/yfzoyz/Cronhub/commits/${GITHUB_BRANCH}`;
export const GITHUB_APPJS_URL = `https://api.github.com/repos/yfzoyz/Cronhub/contents/dist-node/app.js?ref=${GITHUB_BRANCH}`;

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

/** 本地 app.js 的 git blob SHA；文件缺失或不可读时返回 null。 */
export function readAppJsSha(appDir: string): string | null {
  try {
    return gitBlobSha(readFileSync(join(appDir, "app.js")));
  } catch {
    return null;
  }
}

/** 有新版本当且仅当远端 app.js 内容哈希已知且与本地不同；本地无 app.js 时有远端哈希即视为可升级。 */
export function hasContentUpdate(localSha: string | null, remoteSha: string): boolean {
  if (!remoteSha || !isValidSha(remoteSha)) return false;
  if (!localSha) return true;
  return localSha !== remoteSha;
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

/** 取 serv00-ct8 分支最新 commit SHA（仅展示用，不决定是否有更新）。 */
export async function fetchLatestCommit(fetchFn: typeof fetch = fetch): Promise<string> {
  const res = await fetchFn(GITHUB_COMMITS_URL, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "cronhub-node-upgrade" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}`);
  const data = (await res.json()) as { sha?: unknown };
  if (typeof data.sha !== "string" || !isValidSha(data.sha)) throw new Error("GitHub 返回异常");
  return data.sha;
}

/** 取 serv00-ct8 分支上 dist-node/app.js 的 blob SHA（决定是否有更新）。 */
export async function fetchLatestAppJsSha(fetchFn: typeof fetch = fetch): Promise<string> {
  const res = await fetchFn(GITHUB_APPJS_URL, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "cronhub-node-upgrade" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}`);
  const data = (await res.json()) as { sha?: unknown };
  if (typeof data.sha !== "string" || !isValidSha(data.sha)) throw new Error("GitHub 返回异常");
  return data.sha;
}

export type UpgradeDeps = {
  /** 站点目录（生产上就是 dist-node 内容所在目录） */
  appDir: string;
  /** 用户家目录：备份放 ~/cronhub-upgrade-backup/，oneclick 在 ~/cronhub-src/ */
  home: string;
  /** 站点域名，传给 oneclick.sh 的 DOMAIN（不能靠 $USER 默认值） */
  domain: string;
  /** 管理员会话校验（node/server.ts 用会话 Cookie 实现） */
  isAdmin: (req: Request) => Promise<boolean>;
  /** 升级前对当前库做 WAL checkpoint（可选） */
  checkpoint?: () => void;
  /** 测试注入：fetch 实现 */
  fetchFn?: typeof fetch;
  /** 测试注入：oneclick.sh 路径；默认 ~/cronhub-src/oneclick.sh */
  oneclickPath?: string;
};

const jsonOk = (data: unknown, status = 200) => Response.json({ ok: true, data }, { status });
const jsonErr = (error: string, status: number) => Response.json({ ok: false, error }, { status });

export async function handleVersion(req: Request, deps: UpgradeDeps): Promise<Response> {
  if (!(await deps.isAdmin(req))) return jsonErr("未登录", 401);
  return jsonOk(readVersion(deps.appDir));
}

export async function handleUpgradeCheck(req: Request, deps: UpgradeDeps): Promise<Response> {
  if (!(await deps.isAdmin(req))) return jsonErr("未登录", 401);
  const current = readVersion(deps.appDir).commit;
  try {
    const [latest, remoteSha] = await Promise.all([
      // 最新 commit 只做展示，取失败不影响更新判断
      fetchLatestCommit(deps.fetchFn).catch(() => ""),
      fetchLatestAppJsSha(deps.fetchFn),
    ]);
    return jsonOk({
      supported: true,
      current,
      latest,
      updateAvailable: hasContentUpdate(readAppJsSha(deps.appDir), remoteSha),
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

/** 一键升级：先备份当前站点目录，再 detached 后台跑 oneclick.sh upgrade，
 * 立即返回 {upgrading:true}。oneclick 末尾会 devil www restart，旧进程被
 * 新进程取代；前端轮询 /api/upgrade/check 直到 updateAvailable 变成 false。 */
export async function handleUpgradeApply(req: Request, deps: UpgradeDeps): Promise<Response> {
  if (upgradeRunning) return jsonErr("升级已在进行中", 409);
  if (!(await deps.isAdmin(req))) return jsonErr("未登录", 401);
  if (upgradeRunning) return jsonErr("升级已在进行中", 409);
  upgradeRunning = true;
  try {
    deps.checkpoint?.();
    const ts = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").split(".")[0];
    const backupDir = join(deps.home, "cronhub-upgrade-backup", ts);
    if (backupDir === deps.appDir || backupDir.startsWith(`${deps.appDir}/`)) {
      throw new Error("备份目录不能在站点目录内");
    }
    mkdirSync(backupDir, { recursive: true });
    cpSync(deps.appDir, backupDir, { recursive: true });
    const logPath = join(backupDir, "upgrade.log");
    const script = deps.oneclickPath ?? join(deps.home, "cronhub-src", "oneclick.sh");
    const srcDir = join(deps.home, "cronhub-src");
    // oneclick 不存在时先 clone 分支；存在时它自己 git pull 更新
    const cmd = existsSync(script)
      ? `bash "${script}" upgrade`
      : `git clone --depth 1 --branch ${GITHUB_BRANCH} https://github.com/yfzoyz/Cronhub.git "${srcDir}" && bash "${srcDir}/oneclick.sh" upgrade`;
    const logFd = openSync(logPath, "a");
    const child = spawn("bash", ["-c", cmd], {
      detached: true,
      stdio: ["ignore", logFd, logFd],
      env: { ...process.env, DOMAIN: deps.domain, HOME: deps.home },
    });
    child.on("exit", () => {
      upgradeRunning = false;
    });
    child.on("error", () => {
      upgradeRunning = false;
    });
    child.unref();
    return jsonOk({ upgrading: true, backupDir, current: readVersion(deps.appDir).commit });
  } catch (e) {
    upgradeRunning = false;
    return jsonErr(`升级启动失败：${e instanceof Error ? e.message : "未知错误"}`, 500);
  }
}
