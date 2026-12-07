// 热升级版本比较与接口逻辑（只测 node/upgrade.ts 的纯逻辑与 handler，
// 不连真实 GitHub、不碰真实主机；fetch 与 oneclick 均可注入桩）。
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  fetchLatestAppJsSha,
  fetchLatestCommit,
  gitBlobSha,
  handleUpgradeApply,
  handleUpgradeCheck,
  handleVersion,
  hasContentUpdate,
  isValidSha,
  readAppJsSha,
  readVersion,
  type UpgradeDeps,
} from "./upgrade";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function tmpHome(): string {
  return mkdtempSync(join(tmpdir(), "cronhub-upgrade-test-"));
}

function makeAppDir(home: string, commit = "a".repeat(40)): string {
  const appDir = join(home, "app");
  mkdirSync(appDir, { recursive: true });
  writeFileSync(join(appDir, "version.json"), JSON.stringify({ commit, builtAt: "2026-12-07T00:00:00Z" }));
  writeFileSync(join(appDir, "app.js"), "// fake app\n");
  mkdirSync(join(appDir, "public"), { recursive: true });
  writeFileSync(join(appDir, "public", "index.html"), "<html/>\n");
  return appDir;
}

function makeDeps(home: string, appDir: string, extra: Partial<UpgradeDeps> = {}): UpgradeDeps {
  return {
    appDir,
    home,
    domain: "test.ct8.pl",
    isAdmin: async () => true,
    ...extra,
  };
}

async function body(res: Response): Promise<Record<string, unknown>> {
  return (await res.json()) as Record<string, unknown>;
}

describe("gitBlobSha / hasContentUpdate", () => {
  it("git blob SHA 与 git hash-object 一致", () => {
    // printf 'hello\n' | git hash-object --stdin = ce013625030ba8dba906f756967f9e9ca394464a
    expect(gitBlobSha(Buffer.from("hello\n"))).toBe("ce013625030ba8dba906f756967f9e9ca394464a");
    expect(gitBlobSha(Buffer.from("hello world\n"))).toBe("3b18e512dba79e4c8300dd08aeb37f8e728b8dad");
  });

  it("内容相同无更新，不同有更新，本地缺失视为可升级", () => {
    const a = "a".repeat(40);
    const b = "b".repeat(40);
    expect(hasContentUpdate(a, a)).toBe(false);
    expect(hasContentUpdate(a, b)).toBe(true);
    expect(hasContentUpdate(null, b)).toBe(true);
    expect(hasContentUpdate(a, "")).toBe(false);
    expect(hasContentUpdate(a, "not-a-sha")).toBe(false);
    expect(hasContentUpdate(null, "not-a-sha")).toBe(false);
  });

  it("readAppJsSha 读本地 app.js 的 blob SHA，缺失返回 null", () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    expect(readAppJsSha(appDir)).toBe(gitBlobSha(Buffer.from("// fake app\n")));
    const empty = join(home, "empty");
    mkdirSync(empty, { recursive: true });
    expect(readAppJsSha(empty)).toBe(null);
    rmSync(home, { recursive: true, force: true });
  });
});

describe("readVersion", () => {
  it("读 version.json", () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    expect(readVersion(appDir)).toEqual({ commit: "a".repeat(40), builtAt: "2026-12-07T00:00:00Z" });
    rmSync(home, { recursive: true, force: true });
  });

  it("无 version.json / 损坏时 current=dev", () => {
    const home = tmpHome();
    const empty = join(home, "empty");
    mkdirSync(empty, { recursive: true });
    expect(readVersion(empty).commit).toBe("dev");
    writeFileSync(join(empty, "version.json"), "{bad json");
    expect(readVersion(empty).commit).toBe("dev");
    writeFileSync(join(empty, "version.json"), JSON.stringify({ commit: "xyz" }));
    expect(readVersion(empty).commit).toBe("dev");
    rmSync(home, { recursive: true, force: true });
  });
});

describe("fetchLatestCommit", () => {
  it("解析 GitHub commits API 的 sha", async () => {
    const sha = "c".repeat(40);
    const fakeFetch = vi.fn(async () => new Response(JSON.stringify({ sha }), { status: 200 }));
    await expect(fetchLatestCommit(fakeFetch as unknown as typeof fetch)).resolves.toBe(sha);
  });

  it("API 失败或返回异常时抛错", async () => {
    const bad = vi.fn(async () => new Response("nope", { status: 500 }));
    await expect(fetchLatestCommit(bad as unknown as typeof fetch)).rejects.toThrow();
    const noSha = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }));
    await expect(fetchLatestCommit(noSha as unknown as typeof fetch)).rejects.toThrow();
  });
});

describe("fetchLatestAppJsSha", () => {
  it("解析 GitHub contents API 的 blob sha", async () => {
    const sha = "d".repeat(40);
    const fakeFetch = vi.fn(async () => new Response(JSON.stringify({ sha }), { status: 200 }));
    await expect(fetchLatestAppJsSha(fakeFetch as unknown as typeof fetch)).resolves.toBe(sha);
  });

  it("API 失败或返回异常时抛错", async () => {
    const bad = vi.fn(async () => new Response("nope", { status: 500 }));
    await expect(fetchLatestAppJsSha(bad as unknown as typeof fetch)).rejects.toThrow();
    const noSha = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }));
    await expect(fetchLatestAppJsSha(noSha as unknown as typeof fetch)).rejects.toThrow();
  });
});

describe("handleVersion / handleUpgradeCheck", () => {
  it("未登录返回 401", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    const deps = makeDeps(home, appDir, { isAdmin: async () => false });
    expect((await handleVersion(new Request("http://x/api/version"), deps)).status).toBe(401);
    expect((await handleUpgradeCheck(new Request("http://x/api/upgrade/check"), deps)).status).toBe(401);
    expect((await handleUpgradeApply(new Request("http://x/api/upgrade/apply", { method: "POST" }), deps)).status).toBe(401);
    rmSync(home, { recursive: true, force: true });
  });

  it("check：按 app.js 内容哈希判断，相同内容即使 commit 不同也不提示更新", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home, "a".repeat(40));
    const localSha = gitBlobSha(Buffer.from("// fake app\n"));
    // 远端 app.js 内容与本地一致，但远端 commit 不同 → 不提示更新
    const stub = (commitSha: string, appJsSha: string) =>
      vi.fn(async (url: string) =>
        new Response(JSON.stringify({ sha: String(url).includes("contents") ? appJsSha : commitSha }), { status: 200 }));
    const r1 = await handleUpgradeCheck(
      new Request("http://x/api/upgrade/check"),
      makeDeps(home, appDir, { fetchFn: stub("b".repeat(40), localSha) as unknown as typeof fetch }),
    );
    const d1 = (await body(r1)).data as Record<string, unknown>;
    expect(d1).toMatchObject({ supported: true, current: "a".repeat(40), latest: "b".repeat(40), updateAvailable: false });
    // 远端 app.js 内容不同 → 提示更新
    const r2 = await handleUpgradeCheck(
      new Request("http://x/api/upgrade/check"),
      makeDeps(home, appDir, { fetchFn: stub("b".repeat(40), "c".repeat(40)) as unknown as typeof fetch }),
    );
    expect(((await body(r2)).data as Record<string, unknown>).updateAvailable).toBe(true);
    rmSync(home, { recursive: true, force: true });
  });

  it("check：GitHub 不可达时返回 error 而不是 500", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    const down = vi.fn(async () => {
      throw new Error("fetch failed");
    });
    const r = await handleUpgradeCheck(new Request("http://x/api/upgrade/check"), makeDeps(home, appDir, { fetchFn: down as unknown as typeof fetch }));
    expect(r.status).toBe(200);
    const d = (await body(r)).data as Record<string, unknown>;
    expect(d.supported).toBe(true);
    expect(typeof d.error).toBe("string");
    rmSync(home, { recursive: true, force: true });
  });
});

describe("handleUpgradeApply", () => {
  it("备份当前目录并后台执行 oneclick（桩脚本）", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    const marker = join(home, "upgraded.txt");
    const stub = join(home, "oneclick-stub.sh");
    writeFileSync(stub, `#!/bin/bash\necho "upgraded $DOMAIN" > "${marker}"\n`);
    const deps = makeDeps(home, appDir, { oneclickPath: stub });
    const res = await handleUpgradeApply(new Request("http://x/api/upgrade/apply", { method: "POST" }), deps);
    expect(res.status).toBe(200);
    const data = (await body(res)).data as Record<string, unknown>;
    expect(data.upgrading).toBe(true);
    expect(typeof data.backupDir).toBe("string");
    const backupDir = data.backupDir as string;
    // 备份里有升级前的 app.js 与 version.json
    expect(existsSync(join(backupDir, "app.js"))).toBe(true);
    expect(JSON.parse(readFileSync(join(backupDir, "version.json"), "utf8")).commit).toBe("a".repeat(40));
    // 后台桩脚本确实跑了（带 DOMAIN）
    for (let i = 0; i < 50 && !existsSync(marker); i++) await sleep(100);
    expect(existsSync(marker)).toBe(true);
    expect(readFileSync(marker, "utf8")).toContain("test.ct8.pl");
    await sleep(300); // 等子进程退出，upgradeRunning 复位
    rmSync(home, { recursive: true, force: true });
  }, 15_000);

  it("升级进行中时第二次 apply 返回 409", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    const stub = join(home, "oneclick-slow.sh");
    writeFileSync(stub, "#!/bin/bash\nsleep 2\n");
    const deps = makeDeps(home, appDir, { oneclickPath: stub });
    const req = () => new Request("http://x/api/upgrade/apply", { method: "POST" });
    const [r1, r2] = await Promise.all([handleUpgradeApply(req(), deps), handleUpgradeApply(req(), deps)]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    await sleep(2500);
    rmSync(home, { recursive: true, force: true });
  }, 15_000);
});
