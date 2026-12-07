// 首次访问设置接口测试：不连网、不碰真仓库，clone 失败用桩 exec 模拟。
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { verifyPasswordHash } from "../src/server/crypto";
import { KEY_PASSWORD_HASH } from "../src/server/settings";
import type { Env } from "../src/server/types";
import { handleSetupBackupKey, handleSetupBackups, handleSetupPassword, handleSetupRestore, handleSetupStatus, needsSetup, type SetupDeps } from "./setup";
import type { ExecFn, SettingsStore } from "./backup";

function tmpHome(): string {
  return mkdtempSync(join(tmpdir(), "cronhub-setup-test-"));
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

function makeSetup(home: string, store: SettingsStore, extra: Partial<SetupDeps> = {}) {
  const appDir = join(home, "app");
  mkdirSync(appDir, { recursive: true });
  let tokenKey = "";
  const deps: SetupDeps = {
    env: { TOKEN_ENC_KEY: "" } as unknown as Env,
    store,
    configPath: join(appDir, "config.json"),
    backupDeps: {
      home,
      appDir,
      domain: "test.ct8.pl",
      configPath: join(appDir, "config.json"),
      checkpoint: async () => {},
      restart: () => {},
    },
    adminPassword: () => "",
    setTokenEncKey: (k: string) => {
      tokenKey = k;
    },
    ...extra,
  };
  return { deps, getToken: () => tokenKey };
}

const postReq = (body: unknown) =>
  new Request("http://x/api/setup/password", { method: "POST", body: JSON.stringify(body) });

describe("needsSetup", () => {
  it("无哈希且无部署密码 → 需要设置；有任一 → 不需要", async () => {
    const home = tmpHome();
    const { store } = memStore();
    const { deps } = makeSetup(home, store);
    expect(await needsSetup(deps)).toBe(true);
    const { deps: withPw } = makeSetup(home, store, { adminPassword: () => "old-admin-pw" });
    expect(await needsSetup(withPw)).toBe(false);
    const { store: s2 } = memStore({ [KEY_PASSWORD_HASH]: "pbkdf2-sha256$10000$abc$def" });
    const { deps: withHash } = makeSetup(home, s2);
    expect(await needsSetup(withHash)).toBe(false);
    rmSync(home, { recursive: true, force: true });
  });
});

describe("handleSetupPassword", () => {
  it("密码 8–100 位，成功后写哈希与 TOKEN_ENC_KEY，接口永久关闭", async () => {
    const home = tmpHome();
    const { store, map } = memStore();
    const { deps, getToken } = makeSetup(home, store);
    writeFileSync(deps.configPath, JSON.stringify({ SCHEDULER_MODE: "interval" }));
    const short = await handleSetupPassword(postReq({ password: "1234567" }), deps);
    expect(short.status).toBe(400);
    const ok = await handleSetupPassword(postReq({ password: "new-admin-password" }), deps);
    expect(ok.status).toBe(200);
    const hash = map.get(KEY_PASSWORD_HASH) ?? "";
    expect(hash.startsWith("pbkdf2-sha256$")).toBe(true);
    expect(await verifyPasswordHash(hash, "new-admin-password")).toBe(true);
    expect(await verifyPasswordHash(hash, "wrong")).toBe(false);
    const cfg = JSON.parse(readFileSync(deps.configPath, "utf8")) as Record<string, string>;
    expect(cfg.SCHEDULER_MODE).toBe("interval");
    expect(cfg.TOKEN_ENC_KEY).toMatch(/^[0-9a-f]{64}$/);
    expect(getToken()).toBe(cfg.TOKEN_ENC_KEY);
    // 第二次调用：已设置，403
    expect((await handleSetupPassword(postReq({ password: "another-password" }), deps)).status).toBe(403);
    expect((await handleSetupStatus(new Request("http://x/api/setup/status"), deps)).status).toBe(200);
    const status = (await (await handleSetupStatus(new Request("http://x/api/setup/status"), deps)).json()) as {
      data: { needsSetup: boolean };
    };
    expect(status.data.needsSetup).toBe(false);
    rmSync(home, { recursive: true, force: true });
  });

  it("已有 TOKEN_ENC_KEY 时保留，不轮换", async () => {
    const home = tmpHome();
    const { store } = memStore();
    const { deps, getToken } = makeSetup(home, store);
    writeFileSync(deps.configPath, JSON.stringify({ TOKEN_ENC_KEY: "a".repeat(64) }));
    expect((await handleSetupPassword(postReq({ password: "new-admin-password" }), deps)).status).toBe(200);
    expect(getToken()).toBe("a".repeat(64));
    rmSync(home, { recursive: true, force: true });
  });
});

describe("handleSetupBackupKey", () => {
  it("返回部署公钥；已设置后 403", async () => {
    const home = tmpHome();
    const { store } = memStore();
    const runner = vi.fn((file: string, args: string[]) => {
      if (args.includes("-f")) writeFileSync(args[args.indexOf("-f") + 1], "fake-key");
      return { stdout: "ssh-ed25519 AAAAC3FAKE cronhub-backup@ct8" };
    });
    const { deps } = makeSetup(home, store, { keyRunner: runner });
    const res = await handleSetupBackupKey(new Request("http://x/api/setup/backup-key"), deps);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { publicKey: string } };
    expect(body.data.publicKey).toContain("ssh-ed25519");
    const { store: s2 } = memStore({ [KEY_PASSWORD_HASH]: "pbkdf2-sha256$10000$a$b" });
    const { deps: done } = makeSetup(home, s2);
    expect((await handleSetupBackupKey(new Request("http://x/api/setup/backup-key"), done)).status).toBe(403);
    rmSync(home, { recursive: true, force: true });
  });
});

describe("handleSetupBackups", () => {
  const fakeRunner = () =>
    vi.fn((file: string, args: string[]) => {
      if (args.includes("-f")) writeFileSync(args[args.indexOf("-f") + 1], "fake-key");
      return { stdout: "ssh-ed25519 AAAAC3FAKE cronhub-backup@ct8" };
    });

  function makeRepo(home: string, zips: string[], legacy: boolean): void {
    const repoDir = join(home, "cronhub-backup-repo");
    mkdirSync(repoDir, { recursive: true });
    mkdirSync(join(repoDir, ".git"), { recursive: true });
    for (const z of zips) writeFileSync(join(repoDir, z), "z");
    if (legacy) {
      writeFileSync(join(repoDir, "cronhub.db"), "old");
      writeFileSync(join(repoDir, "config.json"), "{}");
    }
  }

  it("非法仓库地址 400；已设置后 403", async () => {
    const home = tmpHome();
    const { store } = memStore();
    const { deps } = makeSetup(home, store, { keyRunner: fakeRunner(), exec: async () => ({ ok: true, output: "" }) });
    const bad = await handleSetupBackups(
      new Request("http://x/api/setup/backups", { method: "POST", body: JSON.stringify({ repo: "https://example.com/x.git" }) }),
      deps,
    );
    expect(bad.status).toBe(400);
    const { store: s2 } = memStore({ [KEY_PASSWORD_HASH]: "pbkdf2-sha256$10000$a$b" });
    const { deps: done } = makeSetup(home, s2);
    expect(
      (await handleSetupBackups(
        new Request("http://x/api/setup/backups", { method: "POST", body: JSON.stringify({ repo: "git@github.com:o/r.git" }) }),
        done,
      )).status,
    ).toBe(403);
    rmSync(home, { recursive: true, force: true });
  });

  it("返回 zip 列表 + 旧格式兜底；空仓库返回空列表", async () => {
    const home = tmpHome();
    const { store } = memStore();
    makeRepo(home, ["Cronhub-2026-12-07-02-30-00.zip", "Cronhub-2026-12-01-02-30-00.zip"], true);
    const { deps } = makeSetup(home, store, { keyRunner: fakeRunner(), exec: async () => ({ ok: true, output: "" }) });
    const req = () =>
      new Request("http://x/api/setup/backups", { method: "POST", body: JSON.stringify({ repo: "git@github.com:o/r.git" }) });
    const res = await handleSetupBackups(req(), deps);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { zips: Array<{ name: string }>; legacy: unknown } };
    expect(body.data.zips.map((z) => z.name)).toEqual([
      "Cronhub-2026-12-07-02-30-00.zip",
      "Cronhub-2026-12-01-02-30-00.zip",
    ]);
    expect(body.data.legacy).not.toBe(null);
    // 空仓库：既无 zip 又无旧格式文件
    rmSync(join(home, "cronhub-backup-repo", "Cronhub-2026-12-07-02-30-00.zip"));
    rmSync(join(home, "cronhub-backup-repo", "Cronhub-2026-12-01-02-30-00.zip"));
    rmSync(join(home, "cronhub-backup-repo", "cronhub.db"));
    rmSync(join(home, "cronhub-backup-repo", "config.json"));
    const res2 = await handleSetupBackups(req(), deps);
    expect(res2.status).toBe(200);
    const body2 = (await res2.json()) as { data: { zips: unknown[]; legacy: unknown } };
    expect(body2.data.zips).toEqual([]);
    expect(body2.data.legacy).toBe(null);
    rmSync(home, { recursive: true, force: true });
  });
});

describe("handleSetupRestore", () => {
  function git(cwd: string, ...args: string[]) {
    execFileSync("git", args, { cwd, stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } });
  }

  function makeBackupRepo(home: string): string {
    const repoDir = join(home, "cronhub-backup-repo");
    mkdirSync(repoDir, { recursive: true });
    git(repoDir, "init", "-q");
    execFileSync(
      "python3",
      ["-c", "import zipfile;z=zipfile.ZipFile('Cronhub-2026-12-07-02-30-00.zip','w');z.writestr('cronhub.db','zip-db');z.writestr('config.json','{\"ADMIN_PASSWORD\":\"zip\"}')"],
      { cwd: repoDir },
    );
    writeFileSync(join(repoDir, "cronhub.db"), "legacy-db");
    writeFileSync(join(repoDir, "config.json"), JSON.stringify({ ADMIN_PASSWORD: "legacy" }));
    git(repoDir, "add", "-A");
    git(repoDir, "commit", "-qm", "backup 2026-12-07T02:30:00+08:00");
    return repoDir;
  }

  function fakeRunner() {
    return vi.fn((file: string, args: string[]) => {
      if (args.includes("-f")) writeFileSync(args[args.indexOf("-f") + 1], "fake-key");
      return { stdout: "ssh-ed25519 AAAAC3FAKE" };
    });
  }

  function setupWithRepo(home: string, store: SettingsStore) {
    return makeSetup(home, store, {
      keyRunner: fakeRunner(),
      exec: async () => ({ ok: true, output: "" }),
    });
  }
  it("非法仓库地址 400；已设置后 403", async () => {
    const home = tmpHome();
    const { store } = memStore();
    const { deps } = makeSetup(home, store);
    const bad = await handleSetupRestore(
      new Request("http://x/api/setup/restore", { method: "POST", body: JSON.stringify({ repo: "https://example.com/x.git" }) }),
      deps,
    );
    expect(bad.status).toBe(400);
    const { store: s2 } = memStore({ [KEY_PASSWORD_HASH]: "pbkdf2-sha256$10000$a$b" });
    const { deps: done } = makeSetup(home, s2);
    expect(
      (await handleSetupRestore(
        new Request("http://x/api/setup/restore", { method: "POST", body: JSON.stringify({ repo: "git@github.com:o/r.git" }) }),
        done,
      )).status,
    ).toBe(403);
    rmSync(home, { recursive: true, force: true });
  });

  it("clone 失败时 500 且不恢复", async () => {
    const home = tmpHome();
    const { store } = memStore();
    const runner = vi.fn((file: string, args: string[]) => {
      if (args.includes("-f")) writeFileSync(args[args.indexOf("-f") + 1], "fake-key");
      return { stdout: "ssh-ed25519 AAAAC3FAKE" };
    });
    const { deps } = makeSetup(home, store, {
      keyRunner: runner,
      exec: async () => ({ ok: false, output: "ssh: connect to host github.com port 22: Connection refused" }),
    });
    const res = await handleSetupRestore(
      new Request("http://x/api/setup/restore", { method: "POST", body: JSON.stringify({ repo: "git@github.com:o/r.git" }) }),
      deps,
    );
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("拉取备份仓库失败");
    rmSync(home, { recursive: true, force: true });
  });

  it("按 file 选 zip 恢复；不传 file 默认最新 zip；file=legacy 恢复旧格式", async () => {
    const home = tmpHome();
    const { store } = memStore();
    makeBackupRepo(home);
    const { deps } = setupWithRepo(home, store);
    const appDir = join(home, "app");
    writeFileSync(join(appDir, "cronhub.db"), "old-db");
    writeFileSync(join(appDir, "config.json"), JSON.stringify({ ADMIN_PASSWORD: "old" }));
    const req = (body: unknown) =>
      new Request("http://x/api/setup/restore", { method: "POST", body: JSON.stringify(body) });
    // 选 zip
    const r1 = await handleSetupRestore(req({ repo: "git@github.com:o/r.git", file: "Cronhub-2026-12-07-02-30-00.zip" }), deps);
    expect(r1.status).toBe(200);
    expect(readFileSync(join(appDir, "cronhub.db"), "utf8")).toBe("zip-db");
    // 不传 file：默认最新 zip（同一个）
    writeFileSync(join(appDir, "cronhub.db"), "old-db");
    const r2 = await handleSetupRestore(req({ repo: "git@github.com:o/r.git" }), deps);
    expect(r2.status).toBe(200);
    expect(readFileSync(join(appDir, "cronhub.db"), "utf8")).toBe("zip-db");
    // legacy
    writeFileSync(join(appDir, "cronhub.db"), "old-db");
    const r3 = await handleSetupRestore(req({ repo: "git@github.com:o/r.git", file: "legacy" }), deps);
    expect(r3.status).toBe(200);
    expect(readFileSync(join(appDir, "cronhub.db"), "utf8")).toBe("legacy-db");
    rmSync(home, { recursive: true, force: true });
  });

  it("选中的备份不存在 400；仓库里没有备份 400", async () => {
    const home = tmpHome();
    const { store } = memStore();
    makeBackupRepo(home);
    const { deps } = setupWithRepo(home, store);
    const req = (body: unknown) =>
      new Request("http://x/api/setup/restore", { method: "POST", body: JSON.stringify(body) });
    const r1 = await handleSetupRestore(
      req({ repo: "git@github.com:o/r.git", file: "Cronhub-2026-12-08-02-30-00.zip" }),
      deps,
    );
    expect(r1.status).toBe(400);
    expect(((await r1.json()) as { error: string }).error).toContain("选中的备份不存在");
    // 空仓库：删掉 zip 与散文件
    const repoDir = join(home, "cronhub-backup-repo");
    rmSync(join(repoDir, "Cronhub-2026-12-07-02-30-00.zip"));
    rmSync(join(repoDir, "cronhub.db"));
    rmSync(join(repoDir, "config.json"));
    const r2 = await handleSetupRestore(req({ repo: "git@github.com:o/r.git" }), deps);
    expect(r2.status).toBe(400);
    expect(((await r2.json()) as { error: string }).error).toContain("仓库里没有可恢复的备份");
    rmSync(home, { recursive: true, force: true });
  });
});

describe("handleSetupBackups（分支）", () => {
  function fakeRunner() {
    return vi.fn((file: string, args: string[]) => {
      if (args.includes("-f")) writeFileSync(args[args.indexOf("-f") + 1], "fake-key");
      return { stdout: "ssh-ed25519 AAAAC3FAKE" };
    });
  }

  function makeRepo(home: string): void {
    const repoDir = join(home, "cronhub-backup-repo");
    mkdirSync(repoDir, { recursive: true });
    mkdirSync(join(repoDir, ".git"), { recursive: true });
    writeFileSync(join(repoDir, "Cronhub-2026-12-07-02-30-00.zip"), "z");
  }

  it("分支透传：同步切到该分支，响应里带回分支名", async () => {
    const home = tmpHome();
    const { store } = memStore();
    makeRepo(home);
    const calls: string[][] = [];
    const exec: ExecFn = async (_f, args) => {
      calls.push([...args]);
      return { ok: true, output: "" };
    };
    const { deps } = makeSetup(home, store, { keyRunner: fakeRunner(), exec });
    const res = await handleSetupBackups(
      new Request("http://x/api/setup/backups", {
        method: "POST",
        body: JSON.stringify({ repo: "git@github.com:o/r.git", branch: "ct8" }),
      }),
      deps,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { zips: Array<{ name: string }>; branch: string } };
    expect(body.data.branch).toBe("ct8");
    expect(body.data.zips.map((z) => z.name)).toEqual(["Cronhub-2026-12-07-02-30-00.zip"]);
    expect(calls.some((c) => c.includes("checkout") && c.includes("ct8"))).toBe(true);
    rmSync(home, { recursive: true, force: true });
  });

  it("非法分支 400", async () => {
    const home = tmpHome();
    const { store } = memStore();
    const { deps } = makeSetup(home, store, { keyRunner: fakeRunner(), exec: async () => ({ ok: true, output: "" }) });
    const res = await handleSetupBackups(
      new Request("http://x/api/setup/backups", {
        method: "POST",
        body: JSON.stringify({ repo: "git@github.com:o/r.git", branch: "../evil" }),
      }),
      deps,
    );
    expect(res.status).toBe(400);
    rmSync(home, { recursive: true, force: true });
  });
});

describe("handleSetupRestore（分支）", () => {
  function git(cwd: string, ...args: string[]) {
    execFileSync("git", args, { cwd, stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } });
  }

  it("从分支恢复后，backup.sh 与 config 都按该分支配好", async () => {
    const home = tmpHome();
    const { store } = memStore();
    const repoDir = join(home, "cronhub-backup-repo");
    mkdirSync(repoDir, { recursive: true });
    git(repoDir, "init", "-q");
    execFileSync(
      "python3",
      ["-c", "import zipfile;z=zipfile.ZipFile('Cronhub-2026-12-07-02-30-00.zip','w');z.writestr('cronhub.db','zip-db');z.writestr('config.json','{\"ADMIN_PASSWORD\":\"zip\"}')"],
      { cwd: repoDir },
    );
    git(repoDir, "add", "-A");
    git(repoDir, "commit", "-qm", "backup 2026-12-07T02:30:00+08:00");
    const runner = vi.fn((file: string, args: string[]) => {
      if (args.includes("-f")) writeFileSync(args[args.indexOf("-f") + 1], "fake-key");
      return { stdout: "ssh-ed25519 AAAAC3FAKE" };
    });
    const { deps } = makeSetup(home, store, { keyRunner: runner, exec: async () => ({ ok: true, output: "" }) });
    const appDir = join(home, "app");
    writeFileSync(join(appDir, "cronhub.db"), "old-db");
    writeFileSync(join(appDir, "config.json"), JSON.stringify({ ADMIN_PASSWORD: "old" }));
    const res = await handleSetupRestore(
      new Request("http://x/api/setup/restore", {
        method: "POST",
        body: JSON.stringify({ repo: "git@github.com:o/r.git", branch: "ct8", file: "Cronhub-2026-12-07-02-30-00.zip" }),
      }),
      deps,
    );
    expect(res.status).toBe(200);
    expect(readFileSync(join(appDir, "cronhub.db"), "utf8")).toBe("zip-db");
    expect(readFileSync(join(home, "backup.sh"), "utf8")).toContain("BRANCH='ct8'");
    const cfg = JSON.parse(readFileSync(join(appDir, "config.json"), "utf8")) as Record<string, string>;
    expect(cfg.BACKUP_BRANCH).toBe("ct8");
    expect(cfg.BACKUP_REPO).toBe("git@github.com:o/r.git");
    rmSync(home, { recursive: true, force: true });
  });
});
