// 首次访问设置接口测试：不连网、不碰真仓库，clone 失败用桩 exec 模拟。
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { verifyPasswordHash } from "../src/server/crypto";
import { KEY_PASSWORD_HASH } from "../src/server/settings";
import type { Env } from "../src/server/types";
import { handleSetupBackupKey, handleSetupPassword, handleSetupRestore, handleSetupStatus, needsSetup, type SetupDeps } from "./setup";
import type { SettingsStore } from "./backup";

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

describe("handleSetupRestore", () => {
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
});
