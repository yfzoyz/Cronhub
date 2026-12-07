// 热升级版本比较与接口逻辑（只测 node/upgrade.ts 的纯逻辑与 handler，
// 不连真实 GitHub、不碰真实主机；fetch 与 oneclick 均可注入桩）。
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  combineDirHash,
  fetchLatestCommit,
  fetchRemoteDirHash,
  gitBlobSha,
  handleUpgradeApply,
  handleUpgradeCheck,
  handleVersion,
  hasContentUpdate,
  isValidSha,
  readLocalDirHash,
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

  it("readLocalDirHash 只算程序文件：version.json、数据库与配置不参与", () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    const expected = combineDirHash([
      { path: "dist-node/app.js", sha: gitBlobSha(Buffer.from("// fake app\n")) },
      { path: "dist-node/public/index.html", sha: gitBlobSha(Buffer.from("<html/>\n")) },
    ]);
    expect(readLocalDirHash(appDir)).toBe(expected);
    // version.json 内容变了（builtAt 每次构建都不同）也不影响哈希
    writeFileSync(join(appDir, "version.json"), JSON.stringify({ commit: "b".repeat(40), builtAt: "2026-12-08T00:00:00Z" }));
    expect(readLocalDirHash(appDir)).toBe(expected);
    // 站点目录里的用户数据不参与比较
    writeFileSync(join(appDir, "cronhub.db"), "fake db");
    writeFileSync(join(appDir, "config.json"), "{}");
    expect(readLocalDirHash(appDir)).toBe(expected);
    // 只改前端文件 → 哈希变了
    writeFileSync(join(appDir, "public", "index.html"), "<html>new</html>\n");
    expect(readLocalDirHash(appDir)).not.toBe(expected);
    // 空目录算不出哈希
    const empty = join(home, "empty");
    mkdirSync(empty, { recursive: true });
    expect(readLocalDirHash(empty)).toBe(null);
    rmSync(home, { recursive: true, force: true });
  });
});

describe("combineDirHash", () => {
  it("与顺序无关，只与内容有关", () => {
    const a = [
      { path: "dist-node/app.js", sha: "a".repeat(40) },
      { path: "dist-node/public/index.html", sha: "b".repeat(40) },
    ];
    const b = [a[1], a[0]];
    expect(combineDirHash(a)).toBe(combineDirHash(b));
    expect(combineDirHash(a)).toBe(createHash("sha1").update(`dist-node/app.js ${"a".repeat(40)}\ndist-node/public/index.html ${"b".repeat(40)}`, "utf8").digest("hex"));
    const c = [
      { path: "dist-node/app.js", sha: "a".repeat(40) },
      { path: "dist-node/public/index.html", sha: "c".repeat(40) },
    ];
    expect(combineDirHash(c)).not.toBe(combineDirHash(a));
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

describe("fetchRemoteDirHash", () => {
  const treeBody = {
    tree: [
      { path: "dist-node/app.js", sha: "a".repeat(40), type: "blob" },
      { path: "dist-node/public/index.html", sha: "b".repeat(40), type: "blob" },
      { path: "dist-node/version.json", sha: "c".repeat(40), type: "blob" },
      { path: "dist-node/public", sha: "d".repeat(40), type: "tree" },
      { path: "README.md", sha: "e".repeat(40), type: "blob" },
      { path: "node/upgrade.ts", sha: "f".repeat(40), type: "blob" },
    ],
    truncated: false,
  };
  const expected = combineDirHash([
    { path: "dist-node/app.js", sha: "a".repeat(40) },
    { path: "dist-node/public/index.html", sha: "b".repeat(40) },
  ]);

  it("只取 dist-node/ 下的 blob，排除 version.json 与目录项", async () => {
    const fakeFetch = vi.fn(async () => new Response(JSON.stringify(treeBody), { status: 200 }));
    await expect(fetchRemoteDirHash(fakeFetch as unknown as typeof fetch)).resolves.toBe(expected);
  });

  it("API 失败 / 树被截断 / 树缺失 / 没有 dist-node 文件时抛错", async () => {
    const bad = vi.fn(async () => new Response("nope", { status: 500 }));
    await expect(fetchRemoteDirHash(bad as unknown as typeof fetch)).rejects.toThrow();
    const truncated = vi.fn(async () => new Response(JSON.stringify({ ...treeBody, truncated: true }), { status: 200 }));
    await expect(fetchRemoteDirHash(truncated as unknown as typeof fetch)).rejects.toThrow(/截断/);
    const noTree = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }));
    await expect(fetchRemoteDirHash(noTree as unknown as typeof fetch)).rejects.toThrow();
    const noDist = vi.fn(async () => new Response(JSON.stringify({ tree: [{ path: "README.md", sha: "e".repeat(40), type: "blob" }], truncated: false }), { status: 200 }));
    await expect(fetchRemoteDirHash(noDist as unknown as typeof fetch)).rejects.toThrow(/dist-node/);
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

  it("check：按 dist-node 整目录哈希判断，相同内容即使 commit 不同也不提示更新", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home, "a".repeat(40));
    const localHash = readLocalDirHash(appDir) as string;
    const remoteTree = (appJsSha: string, indexSha: string, versionSha = "f".repeat(40)) => ({
      tree: [
        { path: "dist-node/app.js", sha: appJsSha, type: "blob" },
        { path: "dist-node/public/index.html", sha: indexSha, type: "blob" },
        { path: "dist-node/version.json", sha: versionSha, type: "blob" },
      ],
      truncated: false,
    });
    // 远端 dist-node 内容与本地一致，但远端 commit 不同 → 不提示更新
    const stub = (commitSha: string, tree: unknown) =>
      vi.fn(async (url: string) =>
        new Response(JSON.stringify(String(url).includes("git/trees") ? tree : { sha: commitSha }), { status: 200 }));
    const sameTree = remoteTree(gitBlobSha(Buffer.from("// fake app\n")), gitBlobSha(Buffer.from("<html/>\n")));
    expect(combineDirHash([
      { path: "dist-node/app.js", sha: gitBlobSha(Buffer.from("// fake app\n")) },
      { path: "dist-node/public/index.html", sha: gitBlobSha(Buffer.from("<html/>\n")) },
    ])).toBe(localHash);
    const r1 = await handleUpgradeCheck(
      new Request("http://x/api/upgrade/check"),
      makeDeps(home, appDir, { fetchFn: stub("b".repeat(40), sameTree) as unknown as typeof fetch }),
    );
    const d1 = (await body(r1)).data as Record<string, unknown>;
    expect(d1).toMatchObject({ supported: true, current: "a".repeat(40), latest: "b".repeat(40), updateAvailable: false });
    // 只改前端文件（app.js 不变）→ 提示更新
    const frontOnly = remoteTree(gitBlobSha(Buffer.from("// fake app\n")), gitBlobSha(Buffer.from("<html>new</html>\n")));
    const r2 = await handleUpgradeCheck(
      new Request("http://x/api/upgrade/check"),
      makeDeps(home, appDir, { fetchFn: stub("b".repeat(40), frontOnly) as unknown as typeof fetch }),
    );
    expect(((await body(r2)).data as Record<string, unknown>).updateAvailable).toBe(true);
    // 只改 version.json（builtAt）→ 不提示更新
    const versionOnly = remoteTree(gitBlobSha(Buffer.from("// fake app\n")), gitBlobSha(Buffer.from("<html/>\n")), "0".repeat(40));
    const r3 = await handleUpgradeCheck(
      new Request("http://x/api/upgrade/check"),
      makeDeps(home, appDir, { fetchFn: stub("b".repeat(40), versionOnly) as unknown as typeof fetch }),
    );
    expect(((await body(r3)).data as Record<string, unknown>).updateAvailable).toBe(false);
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
