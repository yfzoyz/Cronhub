// 首次访问设置（仅 Node 版）：全新安装后第一次打开站点，没有管理员密码，
// 必须先设置密码，或从备份仓库拉取还原。挂 node/server.ts，不进 src/server
// （CF 版有自己的部署变量，不走这套）。
// 安全要点：未设置完成前，登录一律拒绝（node/server.ts 在 /api/auth/login
// 前拦截）；设置接口只在 needsSetup 时可用，成功一次后永久关闭；
// TOKEN_ENC_KEY 生成后立即写 config.json 并更新内存，不用重启。
import { randomBytes } from "node:crypto";
import { hashPassword } from "../src/server/crypto";
import { invalidateAuthState, KEY_PASSWORD_HASH } from "../src/server/settings";
import type { Env } from "../src/server/types";
import {
  BACKUP_ZIP_RE,
  backupRepoDir,
  ensureBackupSetup,
  ensureDeployKey,
  isValidBackupBranch,
  listRepoBackups,
  parseBackupRepo,
  readLiveConfig,
  restoreBackup,
  syncBackupRepo,
  writeLiveConfig,
  type BackupDeps,
  type ExecFn,
  type KeyRunner,
  type SettingsStore,
} from "./backup";

export type SetupDeps = {
  env: Env;
  store: SettingsStore;
  configPath: string;
  backupDeps: BackupDeps;
  /** 部署变量/配置里的 ADMIN_PASSWORD（live 读）：有它就不算未设置 */
  adminPassword: () => string;
  /** 更新内存里的 env.TOKEN_ENC_KEY 与 fileCfg（免重启生效） */
  setTokenEncKey: (key: string) => void;
  keyRunner?: KeyRunner;
  exec?: ExecFn;
  shell?: (cmd: string, env?: NodeJS.ProcessEnv) => Promise<{ ok: boolean; output: string }>;
};

/** 还需要首次设置 = settings 里没有密码哈希，且部署变量/配置里也没有管理员密码 */
export async function needsSetup(deps: SetupDeps): Promise<boolean> {
  const hash = await deps.store.get(KEY_PASSWORD_HASH);
  if (hash) return false;
  return !deps.adminPassword();
}

const jsonOk = (data: unknown, status = 200) => Response.json({ ok: true, data }, { status });
const jsonErr = (error: string, status: number) => Response.json({ ok: false, error }, { status });

async function readJsonBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const b = (await req.json()) as unknown;
    return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function handleSetupStatus(_req: Request, deps: SetupDeps): Promise<Response> {
  return jsonOk({ needsSetup: await needsSetup(deps) });
}

export async function handleSetupPassword(req: Request, deps: SetupDeps): Promise<Response> {
  if (req.method !== "POST") return jsonErr("Method Not Allowed", 405);
  if (!(await needsSetup(deps))) return jsonErr("已完成首次设置", 403);
  const body = await readJsonBody(req);
  const pw = body && typeof body.password === "string" ? body.password : "";
  if (pw.length < 8 || pw.length > 100) return jsonErr("密码至少 8 位，最多 100 位", 400);
  await deps.store.set(KEY_PASSWORD_HASH, await hashPassword(pw));
  invalidateAuthState();
  // TOKEN_ENC_KEY：已有就保留（恢复过的配置里可能已有），没有才生成
  const cfg = readLiveConfig(deps.configPath);
  let key = cfg.TOKEN_ENC_KEY ?? "";
  if (!key) {
    key = randomBytes(32).toString("hex");
    cfg.TOKEN_ENC_KEY = key;
    if (!cfg.SCHEDULER_MODE) cfg.SCHEDULER_MODE = "interval";
    writeLiveConfig(deps.configPath, cfg);
  }
  deps.setTokenEncKey(key);
  return jsonOk({ done: true });
}

export async function handleSetupBackupKey(_req: Request, deps: SetupDeps): Promise<Response> {
  if (!(await needsSetup(deps))) return jsonErr("已完成首次设置", 403);
  try {
    const { publicKey } = ensureDeployKey(deps.backupDeps.home, deps.keyRunner);
    return jsonOk({ publicKey });
  } catch (e) {
    return jsonErr(`生成部署公钥失败：${e instanceof Error ? e.message : "未知错误"}`, 500);
  }
}

/** 拉取备份仓库的备份列表（供首次设置时选择）：zip（最新 5 个）+ 旧格式兜底项。
 * branch 可选，空 = 默认分支；仓库里既无 zip 又无旧格式文件时返回空列表
 * （前端显示“仓库里没有可恢复的备份”）。 */
export async function handleSetupBackups(req: Request, deps: SetupDeps): Promise<Response> {
  if (req.method !== "POST") return jsonErr("Method Not Allowed", 405);
  if (!(await needsSetup(deps))) return jsonErr("已完成首次设置", 403);
  const body = await readJsonBody(req);
  const repo = body && typeof body.repo === "string" ? body.repo.trim() : "";
  const parsed = parseBackupRepo(repo);
  if (!parsed) {
    return jsonErr("仓库地址格式不对，只支持 git@github.com:账号/仓库.git 或 https://github.com/账号/仓库.git", 400);
  }
  const branch = body && typeof body.branch === "string" ? body.branch.trim() : "";
  if (!isValidBackupBranch(branch)) return jsonErr("备份分支名格式不对", 400);
  const backupDeps: BackupDeps = { ...deps.backupDeps, exec: deps.exec, shell: deps.shell };
  try {
    ensureDeployKey(backupDeps.home, deps.keyRunner);
    await syncBackupRepo(parsed.sshUrl, { home: backupDeps.home, backupDir: backupRepoDir(backupDeps), exec: deps.exec }, branch);
    const { zips, legacy } = listRepoBackups(backupRepoDir(backupDeps));
    return jsonOk({ zips, legacy, branch });
  } catch (e) {
    return jsonErr(`拉取备份列表失败：${e instanceof Error ? e.message : "未知错误"}`, 500);
  }
}

export async function handleSetupRestore(req: Request, deps: SetupDeps): Promise<Response> {
  if (req.method !== "POST") return jsonErr("Method Not Allowed", 405);
  if (!(await needsSetup(deps))) return jsonErr("已完成首次设置", 403);
  const body = await readJsonBody(req);
  const repo = body && typeof body.repo === "string" ? body.repo.trim() : "";
  const parsed = parseBackupRepo(repo);
  if (!parsed) {
    return jsonErr("仓库地址格式不对，只支持 git@github.com:账号/仓库.git 或 https://github.com/账号/仓库.git", 400);
  }
  const fileRaw = body && typeof body.file === "string" ? body.file.trim() : "";
  const branch = body && typeof body.branch === "string" ? body.branch.trim() : "";
  if (!isValidBackupBranch(branch)) return jsonErr("备份分支名格式不对", 400);
  const backupDeps: BackupDeps = { ...deps.backupDeps, exec: deps.exec, shell: deps.shell };
  try {
    ensureDeployKey(backupDeps.home, deps.keyRunner);
    await syncBackupRepo(parsed.sshUrl, { home: backupDeps.home, backupDir: backupRepoDir(backupDeps), exec: deps.exec }, branch);
    const { zips, legacy } = listRepoBackups(backupRepoDir(backupDeps));
    // 选备份：file 是 zip 名或 "legacy"；不传默认最新一个 zip，没有 zip 就用
    // 旧格式兜底；既无 zip 又无旧格式时明确报错。
    let sel: { file?: string; legacy?: boolean };
    if (fileRaw === "legacy") {
      if (!legacy) return jsonErr("仓库里没有旧格式备份", 400);
      sel = { legacy: true };
    } else if (fileRaw) {
      if (!BACKUP_ZIP_RE.test(fileRaw) || !zips.some((z) => z.name === fileRaw)) {
        return jsonErr("选中的备份不存在", 400);
      }
      sel = { file: fileRaw };
    } else if (zips.length > 0) {
      sel = { file: zips[0].name };
    } else if (legacy) {
      sel = { legacy: true };
    } else {
      return jsonErr("仓库里没有可恢复的备份", 400);
    }
    await restoreBackup(deps.store, backupDeps, sel, {
      // 恢复后、重启前补写 backup.sh 与 BACKUP_TOKEN（写进恢复后的 config.json，
      // 这样重启后定时备份立即可用；settings 的写入走旧库、重启后丢弃，无妨）
      onRestored: async () => {
        await ensureBackupSetup(parsed.sshUrl, deps.store, {
          home: backupDeps.home,
          appDir: backupDeps.appDir,
          configPath: backupDeps.configPath,
          keyRunner: deps.keyRunner,
        }, branch);
      },
    });
    return jsonOk({ restoring: true });
  } catch (e) {
    return jsonErr(`恢复失败：${e instanceof Error ? e.message : "未知错误"}`, 500);
  }
}
