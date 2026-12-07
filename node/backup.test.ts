// 备份与恢复（仅 Node 版）：纯逻辑与 handler 测试，不跑真备份、不推真仓库。
// git/tar 的恢复 happy path 用本地临时仓库 + 真实 git/tar 跑（本机有 git/tar），
// 不连网、不碰线上站。
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  buildBackupScriptContent,
  dateInTimezone,
  ensureBackupSetup,
  ensureDeployKey,
  isValidBackupTime,
  isValidTimezone,
  listBackups,
  nextBackupAt,
  parseBackupRepo,
  readBackupStatus,
  restoreBackup,
  runBackupIfDue,
  startBackup,
  zonedTimeToUtc,
  _resetBackupLock,
  DEFAULT_BACKUP_TIME,
  KEY_BACKUP_ENABLED,
  KEY_BACKUP_LAST_DATE,
  KEY_BACKUP_LAST_STATUS,
  KEY_BACKUP_TIME,
  type BackupDeps,
  type ExecFn,
  type SettingsStore,
} from "./backup";

function tmpHome(): string {
  return mkdtempSync(join(tmpdir(), "cronhub-backup-test-"));
}

function memStore(initial: Record<string, string> = {}): { store: SettingsStore; map: Map<string, string> } {
  const map = new Map(Object.entries(initial));
  return {
    store: {
      get: async (k: string) => map.get(k) ?? null,
      set: async (k: string, v: string) => {
        map.set(k, v);
      },
    },
    map,
  };
}

function makeDeps(home: string, extra: Partial<BackupDeps> = {}): BackupDeps {
  const appDir = join(home, "app");
  mkdirSync(appDir, { recursive: true });
  return {
    home,
    appDir,
    domain: "test.ct8.pl",
    configPath: join(appDir, "config.json"),
    checkpoint: async () => {},
    restart: () => {},
    ...extra,
  };
}

const okExec: ExecFn = async () => ({ ok: true, output: "" });
const failExec: ExecFn = async () => ({ ok: false, output: "boom" });

describe("parseBackupRepo", () => {
  it("只接受 github.com 的 ssh/https 两种写法", () => {
    expect(parseBackupRepo("git@github.com:oyz6/cronhub-ct8-backup.git")).toMatchObject({
      owner: "oyz6",
      name: "cronhub-ct8-backup",
      sshUrl: "git@github.com:oyz6/cronhub-ct8-backup.git",
    });
    expect(parseBackupRepo("https://github.com/oyz6/cronhub-ct8-backup.git")).toMatchObject({
      owner: "oyz6",
      httpsUrl: "https://github.com/oyz6/cronhub-ct8-backup.git",
    });
    expect(parseBackupRepo("https://github.com/oyz6/cronhub-ct8-backup")).toBe(null);
    expect(parseBackupRepo("git@gitlab.com:oyz6/x.git")).toBe(null);
    expect(parseBackupRepo("git@github.com:oyz6/x.git; rm -rf /")).toBe(null);
    expect(parseBackupRepo("https://github.com/oyz6/x.git\nmalicious")).toBe(null);
    expect(parseBackupRepo("")).toBe(null);
  });
});

describe("时间与时区", () => {
  it("isValidBackupTime / isValidTimezone", () => {
    expect(isValidBackupTime("02:30")).toBe(true);
    expect(isValidBackupTime("2:30")).toBe(false);
    expect(isValidBackupTime("24:00")).toBe(false);
    expect(isValidBackupTime("23:60")).toBe(false);
    expect(isValidTimezone("Asia/Shanghai")).toBe(true);
    expect(isValidTimezone("No/Such")).toBe(false);
    expect(isValidTimezone("")).toBe(false);
  });

  it("Asia/Shanghai 下的日期与时刻换算（UTC+8，无夏令时）", () => {
    // 2026-12-07 02:00 CST = 2026-12-06 18:00 UTC
    expect(dateInTimezone(Date.UTC(2026, 11, 6, 18, 0, 0), "Asia/Shanghai")).toBe("2026-12-07");
    expect(zonedTimeToUtc("2026-12-07", "02:30", "Asia/Shanghai")).toBe(Date.UTC(2026, 11, 6, 18, 30));
    // 01:00 CST 当天 02:30 未到 → 今天；08:00 CST 当天已过 → 明天
    expect(nextBackupAt(Date.UTC(2026, 11, 6, 17, 0, 0), "02:30", "Asia/Shanghai")).toBe(
      Date.UTC(2026, 11, 6, 18, 30),
    );
    expect(nextBackupAt(Date.UTC(2026, 11, 7, 0, 0, 0), "02:30", "Asia/Shanghai")).toBe(
      Date.UTC(2026, 11, 7, 18, 30),
    );
  });
});

describe("buildBackupScriptContent", () => {
  it("模板含 checkpoint、拷库、推私库，且走 deploy key", () => {
    const s = buildBackupScriptContent({
      appDir: "/home/u/domains/x/public_nodejs",
      backupDir: "/home/u/cronhub-backup-repo",
      backupRepo: "git@github.com:o/r.git",
    });
    expect(s).toContain("git clone git@github.com:o/r.git");
    expect(s).toContain("wal_checkpoint(TRUNCATE)");
    expect(s).toContain('cp "$APPDIR/cronhub.db" ./cronhub.db');
    expect(s).toContain('cp "$APPDIR/config.json" ./config.json');
    expect(s).toContain("git push");
    expect(s).toContain("GIT_SSH_COMMAND");
    expect(s).not.toContain("BACKUP_TOKEN");
  });
});

describe("ensureDeployKey", () => {
  it("没有才生成，.pub 每次从私钥重建", () => {
    const home = tmpHome();
    const fakeKey = "ssh-ed25519 AAAAC3FAKE cronhub-backup@ct8";
    const runner = vi.fn((file: string, args: string[]) => {
      if (args.includes("-f")) writeFileSync(args[args.indexOf("-f") + 1], "fake-private-key");
      return { stdout: fakeKey };
    });
    const r1 = ensureDeployKey(home, runner);
    expect(r1).toEqual({ publicKey: fakeKey, created: true });
    expect(readFileSync(join(home, ".ssh", "cronhub_backup.pub"), "utf8").trim()).toBe(fakeKey);
    const r2 = ensureDeployKey(home, runner);
    expect(r2.created).toBe(false);
    expect(r2.publicKey).toBe(fakeKey);
    rmSync(home, { recursive: true, force: true });
  });
});

describe("ensureBackupSetup", () => {
  it("写 backup.sh、补 BACKUP_TOKEN、记仓库地址；非法地址拒绝", async () => {
    const home = tmpHome();
    const deps = makeDeps(home);
    writeFileSync(deps.configPath, JSON.stringify({ SCHEDULER_MODE: "interval" }));
    const { store, map } = memStore();
    const runner = vi.fn((file: string, args: string[]) => {
      if (args.includes("-f")) writeFileSync(args[args.indexOf("-f") + 1], "fake-private-key");
      return { stdout: "ssh-ed25519 AAAAC3FAKE cronhub-backup@ct8" };
    });
    await ensureBackupSetup("git@github.com:oyz6/cronhub-ct8-backup.git", store, {
      home,
      appDir: deps.appDir,
      configPath: deps.configPath,
      keyRunner: runner,
    });
    const script = readFileSync(join(home, "backup.sh"), "utf8");
    expect(script).toContain("git@github.com:oyz6/cronhub-ct8-backup.git");
    expect(script).toContain(deps.appDir);
    expect(statSync(join(home, "backup.sh")).mode & 0o777).toBe(0o755);
    const cfg = JSON.parse(readFileSync(deps.configPath, "utf8")) as Record<string, string>;
    expect(cfg.SCHEDULER_MODE).toBe("interval");
    expect(typeof cfg.BACKUP_TOKEN).toBe("string");
    expect(cfg.BACKUP_TOKEN.length).toBeGreaterThanOrEqual(32);
    expect(cfg.BACKUP_REPO).toBe("git@github.com:oyz6/cronhub-ct8-backup.git");
    expect(map.get("backup_repo")).toBe("git@github.com:oyz6/cronhub-ct8-backup.git");
    await expect(
      ensureBackupSetup("https://example.com/x.git", store, { home, appDir: deps.appDir, configPath: deps.configPath }),
    ).rejects.toThrow();
    rmSync(home, { recursive: true, force: true });
  });

  it("已有 BACKUP_TOKEN 时不轮换", async () => {
    const home = tmpHome();
    const deps = makeDeps(home);
    writeFileSync(deps.configPath, JSON.stringify({ BACKUP_TOKEN: "existing-token-value-0123456789" }));
    const { store } = memStore();
    const runner = vi.fn((file: string, args: string[]) => {
      if (args.includes("-f")) writeFileSync(args[args.indexOf("-f") + 1], "k");
      return { stdout: "ssh-ed25519 AAAA" };
    });
    await ensureBackupSetup("https://github.com/o/r.git", store, {
      home,
      appDir: deps.appDir,
      configPath: deps.configPath,
      keyRunner: runner,
    });
    const cfg = JSON.parse(readFileSync(deps.configPath, "utf8")) as Record<string, string>;
    expect(cfg.BACKUP_TOKEN).toBe("existing-token-value-0123456789");
    rmSync(home, { recursive: true, force: true });
  });
});

describe("runBackupIfDue / startBackup", () => {
  it("未启用、未配置、未到点都不跑", async () => {
    _resetBackupLock();
    const home = tmpHome();
    const deps = makeDeps(home, { exec: okExec });
    const { store } = memStore({ [KEY_BACKUP_ENABLED]: "0" });
    expect(await runBackupIfDue(store, deps, Date.UTC(2026, 11, 6, 19, 0))).toEqual(
      expect.objectContaining({ ran: false, reason: "disabled" }),
    );
    const { store: s2 } = memStore({ [KEY_BACKUP_ENABLED]: "1" });
    expect(await runBackupIfDue(s2, deps, Date.UTC(2026, 11, 6, 19, 0))).toEqual(
      expect.objectContaining({ ran: false, reason: "not-configured" }),
    );
    writeFileSync(join(home, "backup.sh"), "#!/bin/bash\n");
    expect(await runBackupIfDue(s2, deps, Date.UTC(2026, 11, 6, 17, 0))).toEqual(
      expect.objectContaining({ ran: false, reason: "not-due" }),
    );
    rmSync(home, { recursive: true, force: true });
  });

  it("到点跑一次，当天不再跑；手动备份不占名额", async () => {
    _resetBackupLock();
    const home = tmpHome();
    const exec = vi.fn<ExecFn>(async () => ({ ok: true, output: "" }));
    const deps = makeDeps(home, { exec });
    writeFileSync(join(home, "backup.sh"), "#!/bin/bash\n");
    // 2026-12-07 03:00 CST：02:30 已过
    const now = Date.UTC(2026, 11, 6, 19, 0, 0);
    const { store, map } = memStore({ [KEY_BACKUP_ENABLED]: "1", [KEY_BACKUP_TIME]: "02:30" });
    expect(await runBackupIfDue(store, deps, now)).toEqual(expect.objectContaining({ ran: true }));
    await new Promise((r) => setTimeout(r, 50));
    expect(exec).toHaveBeenCalledTimes(1);
    expect(map.get(KEY_BACKUP_LAST_DATE)).toBe("2026-12-07");
    expect(map.get(KEY_BACKUP_LAST_STATUS)).toBe("success");
    expect(await runBackupIfDue(store, deps, now + 60_000)).toEqual(
      expect.objectContaining({ ran: false, reason: "already-done" }),
    );
    // 手动备份：跑，但不改 last_date
    map.delete(KEY_BACKUP_LAST_DATE);
    await startBackup(store, deps, { daily: false, now });
    expect(exec).toHaveBeenCalledTimes(2);
    expect(map.has(KEY_BACKUP_LAST_DATE)).toBe(false);
    expect(map.get(KEY_BACKUP_LAST_STATUS)).toBe("success");
    rmSync(home, { recursive: true, force: true });
  });

  it("失败只通知一次、不抛错；进行中再次启动被拒绝", async () => {
    _resetBackupLock();
    const home = tmpHome();
    const notify = vi.fn(async () => {});
    const deps = makeDeps(home, { exec: failExec, notifyFailure: notify });
    writeFileSync(join(home, "backup.sh"), "#!/bin/bash\n");
    const { store, map } = memStore({ [KEY_BACKUP_ENABLED]: "1" });
    const r = await startBackup(store, deps, { daily: true, now: Date.UTC(2026, 11, 6, 19, 0) });
    expect(r.ok).toBe(false);
    expect(map.get(KEY_BACKUP_LAST_STATUS)).toBe("failed");
    expect(map.get("backup_last_error")).toContain("boom");
    expect(notify).toHaveBeenCalledTimes(1);
    // 进行中互斥：先占锁再调 startBackup
    const { tryAcquireBackupLock, releaseBackupLock } = await import("./backup");
    expect(tryAcquireBackupLock()).toBe(true);
    expect((await startBackup(store, deps, { daily: false })).ok).toBe(false);
    releaseBackupLock();
    rmSync(home, { recursive: true, force: true });
  });

  it("readBackupStatus：下次备份按今天/明天算", async () => {
    _resetBackupLock();
    const home = tmpHome();
    const deps = makeDeps(home, { exec: okExec });
    writeFileSync(join(home, "backup.sh"), "#!/bin/bash\n");
    const { store } = memStore({ [KEY_BACKUP_ENABLED]: "1", [KEY_BACKUP_TIME]: DEFAULT_BACKUP_TIME });
    const st = await readBackupStatus(store, deps);
    expect(st.configured).toBe(true);
    expect(st.enabled).toBe(true);
    expect(st.time).toBe("02:30");
    expect(st.timezone).toBe("Asia/Shanghai");
    expect(typeof st.nextRunAt).toBe("number");
    rmSync(home, { recursive: true, force: true });
  });
});

describe("listBackups", () => {
  it("git log 与家目录 tar 包都列出", async () => {
    const home = tmpHome();
    const deps = makeDeps(home, {
      exec: (async (file: string, args: string[]) => {
        if (file === "git") {
          return {
            ok: true,
            output: `${"a".repeat(40)}\0 2026-12-07 02:30:00 +0800\0backup 2026-12-07T02:30:00Z\n`,
          };
        }
        return { ok: true, output: "" };
      }) as ExecFn,
    });
    mkdirSync(join(home, "cronhub-backup-repo", ".git"), { recursive: true });
    writeFileSync(join(home, "ct8.cronjob.loc.cc-backup-20261207-120000.tar.gz"), "fake-tar");
    writeFileSync(join(home, "random.txt"), "x");
    const { commits, tars } = await listBackups(deps);
    expect(commits).toHaveLength(1);
    expect(commits[0].short).toBe("a".repeat(7));
    expect(commits[0].subject).toContain("backup 2026-12-07");
    expect(tars).toHaveLength(1);
    expect(tars[0].name).toContain("backup-20261207-120000.tar.gz");
    rmSync(home, { recursive: true, force: true });
  });
});

describe("restoreBackup", () => {
  function git(cwd: string, ...args: string[]) {
    execFileSync("git", args, { cwd, stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } });
  }

  it("非法目标全部拒绝", async () => {
    const home = tmpHome();
    const deps = makeDeps(home);
    const { store } = memStore();
    await expect(restoreBackup(store, deps, { commit: "xyz" })).rejects.toThrow();
    await expect(restoreBackup(store, deps, { commit: "abc", tar: "x.tar.gz" })).rejects.toThrow();
    await expect(restoreBackup(store, deps, {})).rejects.toThrow();
    await expect(restoreBackup(store, deps, { tar: "../evil.tar.gz" })).rejects.toThrow();
    await expect(restoreBackup(store, deps, { tar: "/tmp/x-backup-20261207-120000.tar.gz" })).rejects.toThrow();
    await expect(restoreBackup(store, deps, { tar: "x-backup-20261207-120000.tar.gz" })).rejects.toThrow(/不存在/);
    rmSync(home, { recursive: true, force: true });
  });

  it("从备份仓库 commit 恢复：回滚包、覆盖、删 WAL、重启", async () => {
    const home = tmpHome();
    const deps = makeDeps(home);
    const { store } = memStore();
    // 当前数据
    writeFileSync(join(deps.appDir, "cronhub.db"), "old-db");
    writeFileSync(join(deps.appDir, "config.json"), JSON.stringify({ ADMIN_PASSWORD: "old" }));
    writeFileSync(join(deps.appDir, "cronhub.db-wal"), "wal");
    // 备份仓库：真实 git 仓库 + 一次提交
    const repoDir = join(home, "cronhub-backup-repo");
    mkdirSync(repoDir, { recursive: true });
    git(repoDir, "init", "-q");
    writeFileSync(join(repoDir, "cronhub.db"), "new-db");
    writeFileSync(join(repoDir, "config.json"), JSON.stringify({ ADMIN_PASSWORD: "new" }));
    git(repoDir, "add", "-A");
    git(repoDir, "commit", "-qm", "backup 2026-12-07T02:30:00Z");
    const head = execFileSync("git", ["-C", repoDir, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    const restarted: string[] = [];
    const r = await restoreBackup(store, { ...deps, restart: (d) => restarted.push(d) }, { commit: head });
    expect(r.restoring).toBe(true);
    expect(readFileSync(join(deps.appDir, "cronhub.db"), "utf8")).toBe("new-db");
    expect(readFileSync(join(deps.appDir, "config.json"), "utf8")).toContain("new");
    expect(existsSync(join(deps.appDir, "cronhub.db-wal"))).toBe(false);
    expect(restarted).toEqual(["test.ct8.pl"]);
    expect(existsSync(r.preRestore)).toBe(true);
    // 回滚包里有旧数据
    const list = execFileSync("tar", ["-tzf", r.preRestore], { encoding: "utf8" });
    expect(list).toContain("cronhub.db");
    expect(list).toContain("config.json");
    // config 权限 600
    expect(readFileSync(join(deps.appDir, "config.json"), "utf8")).toBeTruthy();
    expect(statSync(join(deps.appDir, "config.json")).mode & 0o777).toBe(0o600);
    rmSync(home, { recursive: true, force: true });
  });

  it("从卸载 tar 包恢复（<域名>/public_nodejs/ 结构）", async () => {
    const home = tmpHome();
    const deps = makeDeps(home);
    const { store } = memStore();
    writeFileSync(join(deps.appDir, "cronhub.db"), "old-db");
    writeFileSync(join(deps.appDir, "config.json"), "{}");
    const src = join(home, "src");
    mkdirSync(join(src, "ct8.cronjob.loc.cc", "public_nodejs"), { recursive: true });
    writeFileSync(join(src, "ct8.cronjob.loc.cc", "public_nodejs", "cronhub.db"), "tar-db");
    writeFileSync(join(src, "ct8.cronjob.loc.cc", "public_nodejs", "config.json"), JSON.stringify({ ADMIN_PASSWORD: "tar" }));
    execFileSync("tar", ["-czf", join(home, "ct8.cronjob.loc.cc-backup-20261207-120000.tar.gz"), "-C", src, "ct8.cronjob.loc.cc"], { stdio: "ignore" });
    const restarted: string[] = [];
    const r = await restoreBackup(store, { ...deps, restart: (d) => restarted.push(d) }, { tar: "ct8.cronjob.loc.cc-backup-20261207-120000.tar.gz" });
    expect(r.restoring).toBe(true);
    expect(readFileSync(join(deps.appDir, "cronhub.db"), "utf8")).toBe("tar-db");
    expect(restarted).toEqual(["test.ct8.pl"]);
    rmSync(home, { recursive: true, force: true });
  });

  it("备份包里缺文件时拒绝且不覆盖", async () => {
    const home = tmpHome();
    const deps = makeDeps(home);
    const { store } = memStore();
    writeFileSync(join(deps.appDir, "cronhub.db"), "old-db");
    const src = join(home, "src");
    mkdirSync(join(src, "x"), { recursive: true });
    writeFileSync(join(src, "x", "cronhub.db"), "tar-db");
    execFileSync("tar", ["-czf", join(home, "x-backup-20261207-120000.tar.gz"), "-C", src, "x"], { stdio: "ignore" });
    await expect(
      restoreBackup(store, deps, { tar: "x-backup-20261207-120000.tar.gz" }),
    ).rejects.toThrow(/config\.json/);
    expect(readFileSync(join(deps.appDir, "cronhub.db"), "utf8")).toBe("old-db");
    rmSync(home, { recursive: true, force: true });
  });
});
