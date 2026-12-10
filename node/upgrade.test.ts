// 热升级版本比较与接口逻辑（只测 node/upgrade.ts 的纯逻辑与 handler，
// 不连真实 GitHub、不碰真实主机；fetch 可注入桩）。
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildUpgradeCommand,
  cleanupSuccessfulUpgradeBackups,
  clearUpgradeCheckCache,
  combineDirHash,
  fetchLatestRelease,
  fetchReleaseTags,
  fetchRemoteDirHash,
  findLatestProgressFile,
  gitBlobSha,
  handleUpgradeApply,
  handleUpgradeCheck,
  handleUpgradeProgress,
  handleVersion,
  hasContentUpdate,
  isValidReleaseTag,
  isValidSha,
  readLocalDirHash,
  readUpgradeProgress,
  readVersion,
  resolveCurrentDisplayVersion,
  resolveDisplayVersionFromHashes,
  UPGRADE_BACKUP_CLEANUP_GRACE_MS,
  UPGRADE_CHECK_CACHE_TTL_MS,
  UPGRADE_PROGRESS_STALE_MS,
  UPGRADE_STEPS,
  writeProgressFile,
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
    // apply 默认锁定最新发行版 tag；测试里桩成 v1.0.8，不连真实 GitHub
    fetchFn: (async () =>
      new Response(JSON.stringify({ tag_name: "v1.0.8" }), { status: 200 })) as unknown as typeof fetch,
    ...extra,
  };
}

async function body(res: Response): Promise<Record<string, unknown>> {
  return (await res.json()) as Record<string, unknown>;
}

// 检查更新的 GitHub 缓存是模块级内存：每个测试开始前清掉，避免桩数据互相串味
beforeEach(() => clearUpgradeCheckCache());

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

describe("fetchLatestRelease", () => {
  it("解析 GitHub releases/latest 的 tag_name", async () => {
    const fakeFetch = vi.fn(async () => new Response(JSON.stringify({ tag_name: "v1.0.0" }), { status: 200 }));
    await expect(fetchLatestRelease(fakeFetch as unknown as typeof fetch)).resolves.toEqual({ tag: "v1.0.0" });
  });

  it("没有任何发行版（404）时返回 null，不是错误", async () => {
    const notFound = vi.fn(async () => new Response(JSON.stringify({ message: "Not Found" }), { status: 404 }));
    await expect(fetchLatestRelease(notFound as unknown as typeof fetch)).resolves.toBe(null);
  });

  it("API 失败或返回异常时抛错", async () => {
    const bad = vi.fn(async () => new Response("nope", { status: 500 }));
    await expect(fetchLatestRelease(bad as unknown as typeof fetch)).rejects.toThrow();
    const noTag = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }));
    await expect(fetchLatestRelease(noTag as unknown as typeof fetch)).rejects.toThrow();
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

  it("按传入的 ref（发行版 tag）取树", async () => {
    let seenUrl = "";
    const fakeFetch = vi.fn(async (url: string) => {
      seenUrl = url;
      return new Response(JSON.stringify(treeBody), { status: 200 });
    });
    await fetchRemoteDirHash(fakeFetch as unknown as typeof fetch, "v1.0.0");
    expect(seenUrl).toContain("git/trees/v1.0.0");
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

  it("check：只按发行版判断——有发行版且内容不同才提示更新", async () => {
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
    expect(combineDirHash([
      { path: "dist-node/app.js", sha: gitBlobSha(Buffer.from("// fake app\n")) },
      { path: "dist-node/public/index.html", sha: gitBlobSha(Buffer.from("<html/>\n")) },
    ])).toBe(localHash);
    // 按 URL 分流的桩：releases/latest 返回 tag，git/trees 返回树
    const stub = (tree: unknown, releaseStatus = 200, treeStatus = 200) =>
      vi.fn(async (url: string) => {
        if (String(url).includes("releases/latest")) {
          return new Response(JSON.stringify({ tag_name: "v1.0.0" }), { status: releaseStatus });
        }
        return new Response(JSON.stringify(tree), { status: treeStatus });
      });
    const sameTree = remoteTree(gitBlobSha(Buffer.from("// fake app\n")), gitBlobSha(Buffer.from("<html/>\n")));
    // 发行版内容与本地一致 → 无更新，最新版本显示 tag
    const r1 = await handleUpgradeCheck(
      new Request("http://x/api/upgrade/check"),
      makeDeps(home, appDir, { fetchFn: stub(sameTree) as unknown as typeof fetch }),
    );
    const d1 = (await body(r1)).data as Record<string, unknown>;
    expect(d1).toMatchObject({ supported: true, current: "v1.0.0", latest: "v1.0.0", updateAvailable: false });
    // 只改前端文件（app.js 不变）→ 提示更新
    const frontOnly = remoteTree(gitBlobSha(Buffer.from("// fake app\n")), gitBlobSha(Buffer.from("<html>new</html>\n")));
    // 两次检查用的桩数据不同：清掉第一次的 GitHub 缓存再查第二次
    clearUpgradeCheckCache();
    const r2 = await handleUpgradeCheck(
      new Request("http://x/api/upgrade/check"),
      makeDeps(home, appDir, { fetchFn: stub(frontOnly) as unknown as typeof fetch }),
    );
    const d2 = (await body(r2)).data as Record<string, unknown>;
    expect(d2).toMatchObject({ latest: "v1.0.0", updateAvailable: true });
    rmSync(home, { recursive: true, force: true });
  });

  it("check：没有任何发行版时无更新且带说明，不是错误", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    const notFound = vi.fn(async (url: string) => {
      if (String(url).includes("releases/latest")) {
        return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
      }
      return new Response(JSON.stringify({ tree: [], truncated: false }), { status: 200 });
    });
    const r = await handleUpgradeCheck(
      new Request("http://x/api/upgrade/check"),
      makeDeps(home, appDir, { fetchFn: notFound as unknown as typeof fetch }),
    );
    expect(r.status).toBe(200);
    const d = (await body(r)).data as Record<string, unknown>;
    expect(d).toMatchObject({ supported: true, updateAvailable: false, latest: "" });
    expect(typeof d.note).toBe("string");
    expect(d.error).toBeUndefined();
    rmSync(home, { recursive: true, force: true });
  });

  it("check：releases API 失败或 tag 的树 API 失败时返回 error", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    const treeBody = {
      tree: [
        { path: "dist-node/app.js", sha: "a".repeat(40), type: "blob" },
        { path: "dist-node/public/index.html", sha: "b".repeat(40), type: "blob" },
      ],
      truncated: false,
    };
    // releases 500
    const relFail = vi.fn(async (url: string) => {
      if (String(url).includes("releases/latest")) {
        return new Response("nope", { status: 500 });
      }
      return new Response(JSON.stringify(treeBody), { status: 200 });
    });
    const r1 = await handleUpgradeCheck(
      new Request("http://x/api/upgrade/check"),
      makeDeps(home, appDir, { fetchFn: relFail as unknown as typeof fetch }),
    );
    expect(typeof ((await body(r1)).data as Record<string, unknown>).error).toBe("string");
    // 有发行版，但 tag 的树 500
    const treeFail = vi.fn(async (url: string) => {
      if (String(url).includes("releases/latest")) {
        return new Response(JSON.stringify({ tag_name: "v1.0.0" }), { status: 200 });
      }
      return new Response("nope", { status: 500 });
    });
    const r2 = await handleUpgradeCheck(
      new Request("http://x/api/upgrade/check"),
      makeDeps(home, appDir, { fetchFn: treeFail as unknown as typeof fetch }),
    );
    expect(typeof ((await body(r2)).data as Record<string, unknown>).error).toBe("string");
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

describe("handleUpgradeCheck GitHub 缓存（只缓存 GitHub 侧数据）", () => {
  // 桩：releases/latest 与发行版列表固定，树按 tag 返回；记下每次调用的 URL
  const treeFor = (appJs: string, index: string) => ({
    tree: [
      { path: "dist-node/app.js", sha: appJs, type: "blob" },
      { path: "dist-node/public/index.html", sha: index, type: "blob" },
      { path: "dist-node/version.json", sha: "f".repeat(40), type: "blob" },
    ],
    truncated: false,
  });
  const makeCountingStub = (trees: Record<string, unknown>, latestTag = "v1.0.2") => {
    const calls: string[] = [];
    const fn = vi.fn(async (url: string) => {
      calls.push(String(url));
      if (String(url).includes("releases/latest")) {
        return new Response(JSON.stringify({ tag_name: latestTag }), { status: 200 });
      }
      if (String(url).includes("/releases?")) {
        return new Response(JSON.stringify([{ tag_name: "v1.0.2" }, { tag_name: "v1.0.1" }]), { status: 200 });
      }
      const m = String(url).match(/git\/trees\/([^?]+)/);
      const tree = m ? trees[decodeURIComponent(m[1])] : undefined;
      if (!tree) return new Response("nope", { status: 404 });
      return new Response(JSON.stringify(tree), { status: 200 });
    });
    return { fn, calls };
  };
  const countKind = (calls: string[], kind: string) => calls.filter((u) => u.includes(kind)).length;

  it("第二次检查不调 GitHub：缓存命中零外部调用", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home, "a".repeat(40));
    const localAppJs = gitBlobSha(Buffer.from("// fake app\n"));
    const localIndex = gitBlobSha(Buffer.from("<html/>\n"));
    const same = treeFor(localAppJs, localIndex);
    const { fn, calls } = makeCountingStub({ "v1.0.2": same, "v1.0.1": same });
    const deps = makeDeps(home, appDir, { fetchFn: fn as unknown as typeof fetch });
    const r1 = await handleUpgradeCheck(new Request("http://x/api/upgrade/check"), deps);
    const d1 = (await body(r1)).data as Record<string, unknown>;
    expect(d1).toMatchObject({ latest: "v1.0.2", updateAvailable: false });
    expect(calls.length).toBe(2); // 本地已是最新版：latest 1 + 最新 tag 树 1，不再取列表和旧版树
    expect(countKind(calls, "releases/latest")).toBe(1);
    expect(countKind(calls, "/releases?")).toBe(0);
    expect(countKind(calls, "git/trees")).toBe(1);
    const r2 = await handleUpgradeCheck(new Request("http://x/api/upgrade/check"), deps);
    const d2 = (await body(r2)).data as Record<string, unknown>;
    expect(d2).toEqual(d1);
    expect(calls.length).toBe(2); // 第二次零新增调用
    rmSync(home, { recursive: true, force: true });
  });

  it("本地文件改了，第二次检查实时反映（本地哈希不进缓存）", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home, "a".repeat(40));
    const localAppJs = gitBlobSha(Buffer.from("// fake app\n"));
    const localIndex = gitBlobSha(Buffer.from("<html/>\n"));
    const same = treeFor(localAppJs, localIndex);
    const { fn, calls } = makeCountingStub({ "v1.0.2": same, "v1.0.1": same });
    const deps = makeDeps(home, appDir, { fetchFn: fn as unknown as typeof fetch });
    const r1 = await handleUpgradeCheck(new Request("http://x/api/upgrade/check"), deps);
    expect(((await body(r1)).data as Record<string, unknown>).updateAvailable).toBe(false);
    // 只改本地前端文件（GitHub 侧桩不变）：本地哈希实时重算，应提示更新
    writeFileSync(join(appDir, "public", "index.html"), "<html>new</html>\n");
    const r2 = await handleUpgradeCheck(new Request("http://x/api/upgrade/check"), deps);
    const d2 = (await body(r2)).data as Record<string, unknown>;
    expect(d2.updateAvailable).toBe(true);
    expect(d2.current).toBe("a".repeat(40)); // 与发行版对不上，回退构建 commit
    expect(calls.length).toBe(2); // 仍是第一次那 2 次调用，GitHub 侧用了缓存
    rmSync(home, { recursive: true, force: true });
  });

  it("缓存过期后重新调 GitHub", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home, "a".repeat(40));
    const localAppJs = gitBlobSha(Buffer.from("// fake app\n"));
    const localIndex = gitBlobSha(Buffer.from("<html/>\n"));
    const same = treeFor(localAppJs, localIndex);
    const { fn, calls } = makeCountingStub({ "v1.0.2": same, "v1.0.1": same });
    const deps = makeDeps(home, appDir, { fetchFn: fn as unknown as typeof fetch });
    const t0 = Date.now();
    await handleUpgradeCheck(new Request("http://x/api/upgrade/check"), deps);
    expect(calls.length).toBe(2);
    const spy = vi.spyOn(Date, "now").mockImplementation(() => t0 + UPGRADE_CHECK_CACHE_TTL_MS + 1000);
    try {
      await handleUpgradeCheck(new Request("http://x/api/upgrade/check"), deps);
    } finally {
      spy.mockRestore();
    }
    expect(calls.length).toBe(4); // 过期后重新取（仍是 2 次）
    rmSync(home, { recursive: true, force: true });
  });

  it("GitHub 失败不缓存：失败可立即重试", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home, "a".repeat(40));
    const down = vi.fn(async () => {
      throw new Error("fetch failed");
    });
    const depsDown = makeDeps(home, appDir, { fetchFn: down as unknown as typeof fetch });
    const r1 = await handleUpgradeCheck(new Request("http://x/api/upgrade/check"), depsDown);
    expect(typeof ((await body(r1)).data as Record<string, unknown>).error).toBe("string");
    const r2 = await handleUpgradeCheck(new Request("http://x/api/upgrade/check"), depsDown);
    expect(typeof ((await body(r2)).data as Record<string, unknown>).error).toBe("string");
    expect(down.mock.calls.length).toBe(2); // 两次都重新调了，没被缓存的失败结果挡住
    rmSync(home, { recursive: true, force: true });
  });

  it("本地是上一版时只调 4 次，匹配上立即停，不取更旧发行版的树", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home, "a".repeat(40));
    const localAppJs = gitBlobSha(Buffer.from("// fake app\n"));
    const localIndex = gitBlobSha(Buffer.from("<html/>\n"));
    const v101 = treeFor(localAppJs, localIndex);
    const v102 = treeFor(localAppJs, gitBlobSha(Buffer.from("<html>new</html>\n")));
    const calls: string[] = [];
    const fn = vi.fn(async (url: string) => {
      const u = String(url);
      calls.push(u);
      if (u.includes("releases/latest")) return new Response(JSON.stringify({ tag_name: "v1.0.2" }), { status: 200 });
      if (u.includes("/releases?")) {
        return new Response(JSON.stringify([{ tag_name: "v1.0.2" }, { tag_name: "v1.0.1" }, { tag_name: "v1.0.0" }]), { status: 200 });
      }
      if (u.includes("git/trees/v1.0.2")) return new Response(JSON.stringify(v102), { status: 200 });
      if (u.includes("git/trees/v1.0.1")) return new Response(JSON.stringify(v101), { status: 200 });
      return new Response("nope", { status: 404 });
    });
    const deps = makeDeps(home, appDir, { fetchFn: fn as unknown as typeof fetch });
    const r = await handleUpgradeCheck(new Request("http://x/api/upgrade/check"), deps);
    const d = (await body(r)).data as Record<string, unknown>;
    expect(d).toMatchObject({ current: "v1.0.1", latest: "v1.0.2", updateAvailable: true });
    expect(calls.length).toBe(4);
    expect(calls.some((u) => u.includes("git/trees/v1.0.0"))).toBe(false);
    rmSync(home, { recursive: true, force: true });
  });

  it("GitHub 限流时报恢复时间，恢复前不再打 API", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home, "a".repeat(40));
    const reset = Math.floor(Date.now() / 1000) + 1800;
    const limited = vi.fn(async () =>
      new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
        status: 403,
        headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(reset) },
      }),
    );
    const deps = makeDeps(home, appDir, { fetchFn: limited as unknown as typeof fetch });
    const r1 = await handleUpgradeCheck(new Request("http://x/api/upgrade/check"), deps);
    const e1 = String(((await body(r1)).data as Record<string, unknown>).error);
    expect(e1).toMatch(/限流/);
    expect(e1).toMatch(/后恢复/);
    const r2 = await handleUpgradeCheck(new Request("http://x/api/upgrade/check"), deps);
    expect(String(((await body(r2)).data as Record<string, unknown>).error)).toBe(e1);
    expect(limited.mock.calls.length).toBe(1); // 第二次直接回缓存的限流结果
    rmSync(home, { recursive: true, force: true });
  });

  it("resolveDisplayVersionFromHashes：按 tag 顺序取第一个匹配的", () => {
    const hashByTag = new Map([
      ["v1.0.2", "b".repeat(40)],
      ["v1.0.1", "a".repeat(40)],
    ]);
    expect(resolveDisplayVersionFromHashes("a".repeat(40), "fallback", ["v1.0.2", "v1.0.1"], hashByTag)).toBe("v1.0.1");
    expect(resolveDisplayVersionFromHashes("b".repeat(40), "fallback", ["v1.0.2", "v1.0.1"], hashByTag)).toBe("v1.0.2");
    expect(resolveDisplayVersionFromHashes("c".repeat(40), "fallback", ["v1.0.2", "v1.0.1"], hashByTag)).toBe("fallback");
    expect(resolveDisplayVersionFromHashes(null, "fallback", ["v1.0.2"], hashByTag)).toBe("fallback");
  });
});

describe("resolveCurrentDisplayVersion（当前版本显示发行版号）", () => {
  const treeFor = (appJs: string, index: string) => ({
    tree: [
      { path: "dist-node/app.js", sha: appJs, type: "blob" },
      { path: "dist-node/public/index.html", sha: index, type: "blob" },
      { path: "dist-node/version.json", sha: "f".repeat(40), type: "blob" },
    ],
    truncated: false,
  });
  // 本地内容 = v1.0.1 的树；最新发行版是 v1.0.2（前端改过，内容不同）
  const localAppJs = gitBlobSha(Buffer.from("// fake app\n"));
  const localIndex = gitBlobSha(Buffer.from("<html/>\n"));
  const v101Tree = treeFor(localAppJs, localIndex);
  const v102Tree = treeFor(localAppJs, gitBlobSha(Buffer.from("<html>new</html>\n")));
  const localHash = combineDirHash([
    { path: "dist-node/app.js", sha: localAppJs },
    { path: "dist-node/public/index.html", sha: localIndex },
  ]);
  const stub = (trees: Record<string, unknown>) =>
    vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("releases/latest")) return new Response(JSON.stringify({ tag_name: "v1.0.2" }), { status: 200 });
      if (u.includes("/releases?")) {
        return new Response(JSON.stringify([{ tag_name: "v1.0.2" }, { tag_name: "v1.0.1" }, { tag_name: "v1.0.0" }]), { status: 200 });
      }
      const m = u.match(/git\/trees\/([^?]+)/);
      const tree = m ? trees[decodeURIComponent(m[1])] : undefined;
      if (!tree) return new Response("nope", { status: 404 });
      return new Response(JSON.stringify(tree), { status: 200 });
    });

  it("本地与旧发行版一致时显示旧发行版号", async () => {
    const f = stub({ "v1.0.2": v102Tree, "v1.0.1": v101Tree });
    await expect(resolveCurrentDisplayVersion(localHash, "13ffdd8", f as unknown as typeof fetch)).resolves.toBe("v1.0.1");
  });

  it("本地与最新发行版一致时显示最新发行版号", async () => {
    const f = stub({ "v1.0.2": v101Tree, "v1.0.1": v101Tree });
    await expect(resolveCurrentDisplayVersion(localHash, "13ffdd8", f as unknown as typeof fetch)).resolves.toBe("v1.0.2");
  });

  it("本地与任何发行版都不一致时回退到构建 commit", async () => {
    const f = stub({ "v1.0.2": v102Tree, "v1.0.1": v102Tree });
    await expect(resolveCurrentDisplayVersion(localHash, "13ffdd8", f as unknown as typeof fetch)).resolves.toBe("13ffdd8");
  });

  it("本地算不出哈希 / 列表取不到 / 某发行版树失败时都不抛错，回退显示", async () => {
    await expect(resolveCurrentDisplayVersion(null, "13ffdd8", stub({}) as unknown as typeof fetch)).resolves.toBe("13ffdd8");
    const listFail = vi.fn(async (url: string) => {
      if (String(url).includes("/releases?")) return new Response("nope", { status: 500 });
      return new Response(JSON.stringify(v101Tree), { status: 200 });
    });
    await expect(resolveCurrentDisplayVersion(localHash, "13ffdd8", listFail as unknown as typeof fetch)).resolves.toBe("13ffdd8");
    // v1.0.2 的树 500，跳过后在 v1.0.1 匹配上
    const treeFail = vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("/releases?")) {
        return new Response(JSON.stringify([{ tag_name: "v1.0.2" }, { tag_name: "v1.0.1" }]), { status: 200 });
      }
      if (u.includes("git/trees/v1.0.2")) return new Response("nope", { status: 500 });
      return new Response(JSON.stringify(v101Tree), { status: 200 });
    });
    await expect(resolveCurrentDisplayVersion(localHash, "13ffdd8", treeFail as unknown as typeof fetch)).resolves.toBe("v1.0.1");
  });

  it("fetchReleaseTags：解析发行版列表，404 返回空数组", async () => {
    const f = stub({});
    await expect(fetchReleaseTags(f as unknown as typeof fetch)).resolves.toEqual(["v1.0.2", "v1.0.1", "v1.0.0"]);
    const notFound = vi.fn(async () => new Response(JSON.stringify({ message: "Not Found" }), { status: 404 }));
    await expect(fetchReleaseTags(notFound as unknown as typeof fetch)).resolves.toEqual([]);
  });

  it("check：有更新时 current 显示已装的发行版号，latest 显示最新发行版", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home, "a".repeat(40));
    const f = stub({ "v1.0.2": v102Tree, "v1.0.1": v101Tree });
    const r = await handleUpgradeCheck(new Request("http://x/api/upgrade/check"), makeDeps(home, appDir, { fetchFn: f as unknown as typeof fetch }));
    const d = (await body(r)).data as Record<string, unknown>;
    expect(d).toMatchObject({ current: "v1.0.1", latest: "v1.0.2", updateAvailable: true });
    rmSync(home, { recursive: true, force: true });
  });
});

describe("buildUpgradeCommand", () => {
  it("含 git 拉取、拷程序文件、devil 重启，且不含 install.sh", () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    mkdirSync(join(home, "cronhub-src", ".git"), { recursive: true });
    const cmd = buildUpgradeCommand(makeDeps(home, appDir), undefined, "v1.0.8");
    expect(cmd).toContain("git fetch --force --depth 1 origin tag v1.0.8");
    expect(cmd).toContain("git reset --hard FETCH_HEAD");
    expect(cmd).not.toContain("origin/serv00-ct8");
    expect(cmd).toContain(`cp "${join(home, "cronhub-src", "dist-node", "app.js")}"`);
    expect(cmd).toContain(`cp -r "${join(home, "cronhub-src", "dist-node", "public")}"`);
    expect(cmd).toContain(`cp "${join(home, "cronhub-src", "src", "schema.sql")}"`);
    expect(cmd).toContain('devil www restart "test.ct8.pl"');
    expect(cmd).not.toContain("install.sh");
    rmSync(home, { recursive: true, force: true });
  });

  it("没有 ~/cronhub-src/.git 时先 clone 发行版 tag", () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    const cmd = buildUpgradeCommand(makeDeps(home, appDir), undefined, "v1.0.8");
    expect(cmd).toContain("git clone --depth 1 --branch v1.0.8");
    expect(cmd).not.toContain("git fetch");
    rmSync(home, { recursive: true, force: true });
  });

  it("发行版 tag 只认 vX.Y.Z / vX.Y.Z.W，非法值不拼进 bash 命令", () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    expect(isValidReleaseTag("v1.0.8")).toBe(true);
    expect(isValidReleaseTag("v1.0.8.1")).toBe(true);
    expect(isValidReleaseTag("serv00-ct8")).toBe(false);
    expect(isValidReleaseTag("v1.0.8; rm -rf /")).toBe(false);
    expect(() => buildUpgradeCommand(makeDeps(home, appDir), undefined, "v1.0.8; rm -rf /")).toThrow(/发行版号不合法/);
    rmSync(home, { recursive: true, force: true });
  });
});

describe("handleUpgradeApply", () => {
  // fake git/devil：放进 PATH，升级子进程实际跑内置命令（不连网）
  function fakeBin(home: string, devilBody: string): string {
    const bin = join(home, "bin");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "git"), "#!/bin/bash\nexit 0\n");
    writeFileSync(join(bin, "devil"), `#!/bin/bash\n${devilBody}\n`);
    chmodSync(join(bin, "git"), 0o755);
    chmodSync(join(bin, "devil"), 0o755);
    return bin;
  }

  it("备份当前目录并后台跑内置升级命令（fake git/devil）", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    const marker = join(home, "restarted.txt");
    const bin = fakeBin(home, `echo "restarted $*" > "${marker}"`);
    // 模拟拉取后的 ~/cronhub-src（fake git 是 no-op，文件需事先放好）
    const srcDir = join(home, "cronhub-src");
    mkdirSync(join(srcDir, ".git"), { recursive: true });
    mkdirSync(join(srcDir, "dist-node", "public"), { recursive: true });
    mkdirSync(join(srcDir, "src"), { recursive: true });
    writeFileSync(join(srcDir, "dist-node", "app.js"), "// new app\n");
    writeFileSync(join(srcDir, "dist-node", "version.json"), JSON.stringify({ commit: "b".repeat(40), builtAt: "2026-12-08T00:00:00Z" }));
    writeFileSync(join(srcDir, "dist-node", "public", "index.html"), "<html>new</html>\n");
    writeFileSync(join(srcDir, "src", "schema.sql"), "-- new schema\n");
    const deps = makeDeps(home, appDir, { verifyUrl: "", spawnEnv: { PATH: `${bin}:${process.env.PATH ?? ""}` } });
    const res = await handleUpgradeApply(new Request("http://x/api/upgrade/apply", { method: "POST" }), deps);
    expect(res.status).toBe(200);
    const data = (await body(res)).data as Record<string, unknown>;
    expect(data.upgrading).toBe(true);
    expect(typeof data.backupDir).toBe("string");
    const backupDir = data.backupDir as string;
    // 备份里有升级前的 app.js 与 version.json
    expect(existsSync(join(backupDir, "app.js"))).toBe(true);
    expect(JSON.parse(readFileSync(join(backupDir, "version.json"), "utf8")).commit).toBe("a".repeat(40));
    // 后台升级确实跑了：新文件已拷入、devil 重启被调用（带域名）
    for (let i = 0; i < 50 && !existsSync(marker); i++) await sleep(100);
    expect(existsSync(marker)).toBe(true);
    expect(readFileSync(marker, "utf8")).toContain("test.ct8.pl");
    expect(readFileSync(join(appDir, "app.js"), "utf8")).toBe("// new app\n");
    expect(readFileSync(join(appDir, "public", "index.html"), "utf8")).toBe("<html>new</html>\n");
    expect(readFileSync(join(appDir, "src", "schema.sql"), "utf8")).toBe("-- new schema\n");
    await sleep(300); // 等子进程退出，upgradeRunning 复位
    rmSync(home, { recursive: true, force: true });
  }, 15_000);

  it("apply 锁定最新发行版 tag 拉取，不拉分支最新头", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    const gitLog = join(home, "git.log");
    const bin = join(home, "bin");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "git"), `#!/bin/bash\necho "$@" >> "${gitLog}"\nexit 0\n`);
    writeFileSync(join(bin, "devil"), "#!/bin/bash\nexit 0\n");
    chmodSync(join(bin, "git"), 0o755);
    chmodSync(join(bin, "devil"), 0o755);
    const srcDir = join(home, "cronhub-src");
    mkdirSync(join(srcDir, ".git"), { recursive: true });
    mkdirSync(join(srcDir, "dist-node", "public"), { recursive: true });
    mkdirSync(join(srcDir, "src"), { recursive: true });
    writeFileSync(join(srcDir, "dist-node", "app.js"), "// new app\n");
    writeFileSync(join(srcDir, "dist-node", "version.json"), JSON.stringify({ commit: "b".repeat(40), builtAt: "2026-12-08T00:00:00Z" }));
    writeFileSync(join(srcDir, "dist-node", "public", "index.html"), "<html>new</html>\n");
    writeFileSync(join(srcDir, "src", "schema.sql"), "-- new schema\n");
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ tag_name: "v1.0.9" }), { status: 200 }));
    const deps = makeDeps(home, appDir, {
      verifyUrl: "",
      fetchFn: fetchFn as unknown as typeof fetch,
      spawnEnv: { PATH: `${bin}:${process.env.PATH ?? ""}` },
    });
    const res = await handleUpgradeApply(new Request("http://x/api/upgrade/apply", { method: "POST" }), deps);
    expect(res.status).toBe(200);
    const data = (await body(res)).data as Record<string, unknown>;
    expect(data.latest).toBe("v1.0.9");
    for (let i = 0; i < 50 && !existsSync(gitLog); i++) await sleep(100);
    const log = readFileSync(gitLog, "utf8");
    expect(log).toContain("fetch --force --depth 1 origin tag v1.0.9");
    expect(log).toContain("reset --hard FETCH_HEAD");
    expect(log).not.toContain("serv00-ct8");
    await sleep(300);
    rmSync(home, { recursive: true, force: true });
  }, 15_000);

  it("没有发行版时 apply 不启动升级，也不建备份", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ message: "Not Found" }), { status: 404 }));
    const deps = makeDeps(home, appDir, { fetchFn: fetchFn as unknown as typeof fetch });
    const res = await handleUpgradeApply(new Request("http://x/api/upgrade/apply", { method: "POST" }), deps);
    expect(res.status).toBe(500);
    expect(String((await body(res)).error)).toMatch(/暂无发行版/);
    expect(existsSync(join(home, "cronhub-upgrade-backup"))).toBe(false);
    rmSync(home, { recursive: true, force: true });
  });

  it("升级进行中时第二次 apply 返回 409", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    mkdirSync(join(home, "cronhub-src", ".git"), { recursive: true });
    const bin = fakeBin(home, "sleep 2");
    const deps = makeDeps(home, appDir, { verifyUrl: "", spawnEnv: { PATH: `${bin}:${process.env.PATH ?? ""}` } });
    const req = () => new Request("http://x/api/upgrade/apply", { method: "POST" });
    const [r1, r2] = await Promise.all([handleUpgradeApply(req(), deps), handleUpgradeApply(req(), deps)]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    await sleep(2500);
    rmSync(home, { recursive: true, force: true });
  }, 15_000);

  it("启动时在备份目录写初始进度：前两步完成，当前步骤是拉取代码", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    // fake git 故意睡 3 秒：apply 返回后脚本还在拉取阶段，初始进度可断言
    const bin = join(home, "bin");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "git"), "#!/bin/bash\nsleep 3\n");
    writeFileSync(join(bin, "devil"), "#!/bin/bash\nexit 0\n");
    chmodSync(join(bin, "git"), 0o755);
    chmodSync(join(bin, "devil"), 0o755);
    const srcDir = join(home, "cronhub-src");
    mkdirSync(join(srcDir, ".git"), { recursive: true });
    mkdirSync(join(srcDir, "dist-node", "public"), { recursive: true });
    mkdirSync(join(srcDir, "src"), { recursive: true });
    writeFileSync(join(srcDir, "dist-node", "app.js"), "// new app\n");
    writeFileSync(join(srcDir, "dist-node", "version.json"), JSON.stringify({ commit: "b".repeat(40), builtAt: "2026-12-08T00:00:00Z" }));
    writeFileSync(join(srcDir, "dist-node", "public", "index.html"), "<html>new</html>\n");
    writeFileSync(join(srcDir, "src", "schema.sql"), "-- new schema\n");
    const deps = makeDeps(home, appDir, { verifyUrl: "", spawnEnv: { PATH: `${bin}:${process.env.PATH ?? ""}` } });
    const res = await handleUpgradeApply(new Request("http://x/api/upgrade/apply", { method: "POST" }), deps);
    expect(res.status).toBe(200);
    const data = (await body(res)).data as Record<string, unknown>;
    const pf = join(data.backupDir as string, "progress.json");
    const initial = JSON.parse(readFileSync(pf, "utf8")) as Record<string, unknown>;
    expect(initial.status).toBe("running");
    expect(initial.stepIndex).toBe(2);
    expect(initial.step).toBe("拉取代码");
    expect(initial.totalSteps).toBe(6);
    // 脚本跑完：进度走到 done
    for (let i = 0; i < 100; i++) {
      const cur = JSON.parse(readFileSync(pf, "utf8")) as Record<string, unknown>;
      if (cur.status === "done") break;
      await sleep(100);
    }
    const done = JSON.parse(readFileSync(pf, "utf8")) as Record<string, unknown>;
    expect(done.status).toBe("done");
    expect(done.stepIndex).toBe(6);
    expect(done.step).toBe("完成");
    await sleep(300);
    rmSync(home, { recursive: true, force: true });
  }, 15_000);

  it("进度文件显示 running 且新鲜时，第二次 apply 返回 409（重启后内存标记已丢也能拦住）", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    const dir = join(home, "cronhub-upgrade-backup", "20261207-100000");
    mkdirSync(dir, { recursive: true });
    const now = new Date().toISOString();
    writeProgressFile(join(dir, "progress.json"), {
      status: "running",
      stepIndex: 4,
      totalSteps: 6,
      step: "重启服务",
      error: "",
      startedAt: now,
      updatedAt: now,
      backupDir: dir,
    });
    const res = await handleUpgradeApply(new Request("http://x/api/upgrade/apply", { method: "POST" }), makeDeps(home, appDir));
    expect(res.status).toBe(409);
    rmSync(home, { recursive: true, force: true });
  });

  it("验证上线：首页返回 200 时进度走到 done", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    const marker = join(home, "restarted.txt");
    const bin = fakeBin(home, `echo "restarted $*" > "${marker}"`);
    const srcDir = join(home, "cronhub-src");
    mkdirSync(join(srcDir, ".git"), { recursive: true });
    mkdirSync(join(srcDir, "dist-node", "public"), { recursive: true });
    mkdirSync(join(srcDir, "src"), { recursive: true });
    writeFileSync(join(srcDir, "dist-node", "app.js"), "// new app\n");
    writeFileSync(join(srcDir, "dist-node", "version.json"), JSON.stringify({ commit: "b".repeat(40), builtAt: "2026-12-08T00:00:00Z" }));
    writeFileSync(join(srcDir, "dist-node", "public", "index.html"), "<html>new</html>\n");
    writeFileSync(join(srcDir, "src", "schema.sql"), "-- new schema\n");
    const server = createServer((_req, res) => {
      res.writeHead(200);
      res.end("ok");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;
    const deps = makeDeps(home, appDir, {
      verifyUrl: `http://127.0.0.1:${port}/`,
      spawnEnv: { PATH: `${bin}:${process.env.PATH ?? ""}` },
    });
    const res = await handleUpgradeApply(new Request("http://x/api/upgrade/apply", { method: "POST" }), deps);
    expect(res.status).toBe(200);
    const data = (await body(res)).data as Record<string, unknown>;
    const pf = join(data.backupDir as string, "progress.json");
    for (let i = 0; i < 100; i++) {
      const cur = JSON.parse(readFileSync(pf, "utf8")) as Record<string, unknown>;
      if (cur.status === "done") break;
      await sleep(100);
    }
    const done = JSON.parse(readFileSync(pf, "utf8")) as Record<string, unknown>;
    expect(done.status).toBe("done");
    expect(done.stepIndex).toBe(6);
    expect(existsSync(marker)).toBe(true);
    expect(readFileSync(join(appDir, "app.js"), "utf8")).toBe("// new app\n");
    server.close();
    await sleep(300);
    rmSync(home, { recursive: true, force: true });
  }, 15_000);

  it("验证上线：首页一直不通时进度报 failed（不卡住）", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    const bin = fakeBin(home, "exit 0");
    const srcDir = join(home, "cronhub-src");
    mkdirSync(join(srcDir, ".git"), { recursive: true });
    mkdirSync(join(srcDir, "dist-node", "public"), { recursive: true });
    mkdirSync(join(srcDir, "src"), { recursive: true });
    writeFileSync(join(srcDir, "dist-node", "app.js"), "// new app\n");
    writeFileSync(join(srcDir, "dist-node", "version.json"), JSON.stringify({ commit: "b".repeat(40), builtAt: "2026-12-08T00:00:00Z" }));
    writeFileSync(join(srcDir, "dist-node", "public", "index.html"), "<html>new</html>\n");
    writeFileSync(join(srcDir, "src", "schema.sql"), "-- new schema\n");
    const deps = makeDeps(home, appDir, {
      verifyUrl: "http://127.0.0.1:1/",
      spawnEnv: { PATH: `${bin}:${process.env.PATH ?? ""}` },
    });
    const res = await handleUpgradeApply(new Request("http://x/api/upgrade/apply", { method: "POST" }), deps);
    expect(res.status).toBe(200);
    const data = (await body(res)).data as Record<string, unknown>;
    const pf = join(data.backupDir as string, "progress.json");
    // 验证循环最多 15 次重试（每次 curl 立即拒连 + 睡 1 秒），约 15 秒后报 failed
    for (let i = 0; i < 200; i++) {
      const cur = JSON.parse(readFileSync(pf, "utf8")) as Record<string, unknown>;
      if (cur.status === "failed") break;
      await sleep(100);
    }
    const failed = JSON.parse(readFileSync(pf, "utf8")) as Record<string, unknown>;
    expect(failed.status).toBe("failed");
    expect(failed.step).toBe("验证上线");
    expect(String(failed.error)).toMatch(/验证上线失败/);
    await sleep(300);
    rmSync(home, { recursive: true, force: true });
  }, 40_000);

  it("验证失败时自动回退：程序文件拷回旧版、服务重启、备份保留", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    // fake devil：每次调用追加一行到 marker（升级重启 + 回退重启至少 2 次）
    const marker = join(home, "restarted.txt");
    const bin = join(home, "bin");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "git"), "#!/bin/bash\nexit 0\n");
    writeFileSync(join(bin, "devil"), `#!/bin/bash\necho "restart $*" >> "${marker}"\n`);
    chmodSync(join(bin, "git"), 0o755);
    chmodSync(join(bin, "devil"), 0o755);
    const srcDir = join(home, "cronhub-src");
    mkdirSync(join(srcDir, ".git"), { recursive: true });
    mkdirSync(join(srcDir, "dist-node", "public"), { recursive: true });
    mkdirSync(join(srcDir, "src"), { recursive: true });
    writeFileSync(join(srcDir, "dist-node", "app.js"), "// new app\n");
    writeFileSync(join(srcDir, "dist-node", "version.json"), JSON.stringify({ commit: "b".repeat(40), builtAt: "2026-12-08T00:00:00Z" }));
    writeFileSync(join(srcDir, "dist-node", "public", "index.html"), "<html>new</html>\n");
    writeFileSync(join(srcDir, "src", "schema.sql"), "-- new schema\n");
    const deps = makeDeps(home, appDir, {
      verifyUrl: "http://127.0.0.1:1/",
      spawnEnv: { PATH: `${bin}:${process.env.PATH ?? ""}` },
    });
    const res = await handleUpgradeApply(new Request("http://x/api/upgrade/apply", { method: "POST" }), deps);
    expect(res.status).toBe(200);
    const data = (await body(res)).data as Record<string, unknown>;
    const backupDir = data.backupDir as string;
    const pf = join(backupDir, "progress.json");
    for (let i = 0; i < 200; i++) {
      const cur = JSON.parse(readFileSync(pf, "utf8")) as Record<string, unknown>;
      if (cur.status === "failed") break;
      await sleep(100);
    }
    const failed = JSON.parse(readFileSync(pf, "utf8")) as Record<string, unknown>;
    expect(failed.status).toBe("failed");
    expect(String(failed.error)).toMatch(/验证上线失败/);
    expect(String(failed.error)).toMatch(/已自动回退到升级前版本/);
    // 程序文件已拷回旧版（回退前是新版内容）
    expect(readFileSync(join(appDir, "app.js"), "utf8")).toBe("// fake app\n");
    expect(readFileSync(join(appDir, "public", "index.html"), "utf8")).toBe("<html/>\n");
    expect(readFileSync(join(appDir, "version.json"), "utf8")).toContain("a".repeat(40));
    // devil 重启至少调了两次（升级一次 + 回退一次）
    expect(readFileSync(marker, "utf8").trim().split("\n").length).toBeGreaterThanOrEqual(2);
    // 失败的备份保留备查，不删
    expect(existsSync(backupDir)).toBe(true);
    await sleep(300);
    rmSync(home, { recursive: true, force: true });
  }, 40_000);

  it("验证成功后进度接口返回 done；清理只删超过宽限期的成功备份", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    const bin = fakeBin(home, "exit 0");
    const srcDir = join(home, "cronhub-src");
    mkdirSync(join(srcDir, ".git"), { recursive: true });
    mkdirSync(join(srcDir, "dist-node", "public"), { recursive: true });
    mkdirSync(join(srcDir, "src"), { recursive: true });
    writeFileSync(join(srcDir, "dist-node", "app.js"), "// new app\n");
    writeFileSync(join(srcDir, "dist-node", "version.json"), JSON.stringify({ commit: "b".repeat(40), builtAt: "2026-12-08T00:00:00Z" }));
    writeFileSync(join(srcDir, "dist-node", "public", "index.html"), "<html>new</html>\n");
    writeFileSync(join(srcDir, "src", "schema.sql"), "-- new schema\n");
    const server = createServer((_req, res) => {
      res.writeHead(200);
      res.end("ok");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;
    const deps = makeDeps(home, appDir, {
      verifyUrl: `http://127.0.0.1:${port}/`,
      spawnEnv: { PATH: `${bin}:${process.env.PATH ?? ""}` },
    });
    const res = await handleUpgradeApply(new Request("http://x/api/upgrade/apply", { method: "POST" }), deps);
    expect(res.status).toBe(200);
    const data = (await body(res)).data as Record<string, unknown>;
    const backupDir = data.backupDir as string;
    const pf = join(backupDir, "progress.json");
    for (let i = 0; i < 100; i++) {
      const cur = JSON.parse(readFileSync(pf, "utf8")) as Record<string, unknown>;
      if (cur.status === "done") break;
      await sleep(100);
    }
    // 弹窗轮询的就是这个接口：成功后应返回 done（任务 3 的后端闭环）
    const pr = await handleUpgradeProgress(new Request("http://x/api/upgrade/progress"), deps);
    expect(((await body(pr)).data as Record<string, unknown>).status).toBe("done");
    // 宽限期内不删
    expect(cleanupSuccessfulUpgradeBackups(home)).toEqual([]);
    expect(existsSync(backupDir)).toBe(true);
    // 超过宽限期后删掉，站点新文件不受影响
    const doneAt = (JSON.parse(readFileSync(pf, "utf8")) as Record<string, unknown>).updatedAt as string;
    expect(
      cleanupSuccessfulUpgradeBackups(home, Date.parse(doneAt) + UPGRADE_BACKUP_CLEANUP_GRACE_MS + 1000),
    ).toEqual([backupDir]);
    expect(existsSync(backupDir)).toBe(false);
    expect(readFileSync(join(appDir, "app.js"), "utf8")).toBe("// new app\n");
    server.close();
    await sleep(300);
    rmSync(home, { recursive: true, force: true });
  }, 15_000);
});

describe("升级进度（进度文件与接口）", () => {
  it("没有升级过时返回 idle", () => {
    const home = tmpHome();
    expect(readUpgradeProgress(home)).toMatchObject({
      status: "idle",
      stepIndex: 0,
      totalSteps: 6,
      steps: [...UPGRADE_STEPS],
    });
    expect(findLatestProgressFile(home)).toBe(null);
    rmSync(home, { recursive: true, force: true });
  });

  it("writeProgressFile 写入后能读回；只认含 progress.json 的最新备份目录", () => {
    const home = tmpHome();
    const base = join(home, "cronhub-upgrade-backup");
    const oldDir = join(base, "20261207-100000");
    const newDir = join(base, "20261207-110000");
    mkdirSync(oldDir, { recursive: true });
    mkdirSync(newDir, { recursive: true });
    // 更新的空备份目录（没有 progress.json）不影响查找
    mkdirSync(join(base, "20261207-120000"), { recursive: true });
    const now = new Date().toISOString();
    writeProgressFile(join(newDir, "progress.json"), {
      status: "running",
      stepIndex: 3,
      totalSteps: 6,
      step: "复制文件",
      error: "",
      startedAt: now,
      updatedAt: now,
      backupDir: newDir,
    });
    expect(findLatestProgressFile(home)).toBe(join(newDir, "progress.json"));
    expect(readUpgradeProgress(home)).toMatchObject({
      status: "running",
      stepIndex: 3,
      step: "复制文件",
      backupDir: newDir,
    });
    rmSync(home, { recursive: true, force: true });
  });

  it("running 超过 10 分钟没更新视为已中断，报 failed", () => {
    const home = tmpHome();
    const dir = join(home, "cronhub-upgrade-backup", "20261207-100000");
    mkdirSync(dir, { recursive: true });
    const stale = new Date(Date.now() - UPGRADE_PROGRESS_STALE_MS - 60_000).toISOString();
    writeProgressFile(join(dir, "progress.json"), {
      status: "running",
      stepIndex: 4,
      totalSteps: 6,
      step: "重启服务",
      error: "",
      startedAt: stale,
      updatedAt: stale,
      backupDir: dir,
    });
    const p = readUpgradeProgress(home);
    expect(p.status).toBe("failed");
    expect(p.error).toMatch(/10 分钟/);
    expect(p.step).toBe("重启服务");
    rmSync(home, { recursive: true, force: true });
  });

  it("进度文件损坏时报 failed，不抛错", () => {
    const home = tmpHome();
    const dir = join(home, "cronhub-upgrade-backup", "20261207-100000");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "progress.json"), "{bad json");
    const p = readUpgradeProgress(home);
    expect(p.status).toBe("failed");
    expect(p.error).toMatch(/损坏/);
    rmSync(home, { recursive: true, force: true });
  });

  it("handleUpgradeProgress：未登录 401；没有进度时返回 idle", async () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    const noAuth = makeDeps(home, appDir, { isAdmin: async () => false });
    expect((await handleUpgradeProgress(new Request("http://x/api/upgrade/progress"), noAuth)).status).toBe(401);
    const res = await handleUpgradeProgress(new Request("http://x/api/upgrade/progress"), makeDeps(home, appDir));
    expect(res.status).toBe(200);
    expect(((await body(res)).data as Record<string, unknown>).status).toBe("idle");
    rmSync(home, { recursive: true, force: true });
  });
});

describe("cleanupSuccessfulUpgradeBackups（升级成功自动删旧备份）", () => {
  function seed(home: string, name: string, status: string, updatedAt: string | null, withProgress = true): string {
    const dir = join(home, "cronhub-upgrade-backup", name);
    mkdirSync(dir, { recursive: true });
    if (withProgress) {
      writeProgressFile(join(dir, "progress.json"), {
        status: status as "done" | "failed" | "running",
        stepIndex: 6,
        totalSteps: 6,
        step: "完成",
        error: "",
        startedAt: updatedAt,
        updatedAt,
        backupDir: dir,
      });
    }
    return dir;
  }

  it("只删已完成超过宽限期的备份，失败/进行中/近期完成/无进度文件/损坏的保留", () => {
    const home = tmpHome();
    const old = new Date(Date.now() - UPGRADE_BACKUP_CLEANUP_GRACE_MS - 60_000).toISOString();
    const recent = new Date().toISOString();
    const doneOld = seed(home, "20261207-100000", "done", old);
    const doneRecent = seed(home, "20261207-110000", "done", recent);
    const failed = seed(home, "20261207-120000", "failed", old);
    const running = seed(home, "20261207-130000", "running", recent);
    const noProgress = seed(home, "20261207-140000", "done", old, false);
    const broken = join(home, "cronhub-upgrade-backup", "20261207-150000");
    mkdirSync(broken, { recursive: true });
    writeFileSync(join(broken, "progress.json"), "{bad json");
    expect(cleanupSuccessfulUpgradeBackups(home)).toEqual([doneOld]);
    expect(existsSync(doneOld)).toBe(false);
    for (const d of [doneRecent, failed, running, noProgress, broken]) expect(existsSync(d)).toBe(true);
    // 宽限期内不删：刚完成的这次再扫一次也不删
    expect(cleanupSuccessfulUpgradeBackups(home)).toEqual([]);
    rmSync(home, { recursive: true, force: true });
  });

  it("没有备份目录 / 非目录项时返回空数组，不抛错", () => {
    const home = tmpHome();
    expect(cleanupSuccessfulUpgradeBackups(home)).toEqual([]);
    writeFileSync(join(home, "cronhub-upgrade-backup"), "not a dir");
    expect(cleanupSuccessfulUpgradeBackups(home)).toEqual([]);
    rmSync(home, { recursive: true, force: true });
  });
});

describe("buildUpgradeCommand（带进度上报）", () => {
  it("传 progressFile 时含进度函数、步骤打点、失败守卫与验证步骤", () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    mkdirSync(join(home, "cronhub-src", ".git"), { recursive: true });
    const progressFile = join(home, "cronhub-upgrade-backup", "20261207-100000", "progress.json");
    const cmd = buildUpgradeCommand(makeDeps(home, appDir), progressFile, "v1.0.8");
    expect(cmd).toContain(`PROGRESS_FILE="${progressFile}"`);
    expect(cmd).toContain(`VERIFY_URL="https://test.ct8.pl/"`);
    expect(cmd).toContain("progress() {");
    expect(cmd).toContain("rollback() {");
    expect(cmd).toContain(`fail() { rollback "$1" "$2" "$3"; exit 1; }`);
    expect(cmd).toContain('progress 2 running "拉取代码"');
    expect(cmd).toContain('fail 2 "拉取代码" "拉取代码失败"');
    expect(cmd).toContain('progress 3 running "复制文件"');
    expect(cmd).toContain('progress 4 running "重启服务"');
    expect(cmd).toContain('progress 5 running "验证上线"');
    expect(cmd).toContain("curl -sk -o /dev/null -w '%{http_code}'");
    expect(cmd).toContain('fail 5 "验证上线"');
    expect(cmd).toContain('progress 6 done "完成"');
    rmSync(home, { recursive: true, force: true });
  });

  it("不传 progressFile 时不含任何进度代码（旧命令原样）", () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    mkdirSync(join(home, "cronhub-src", ".git"), { recursive: true });
    const cmd = buildUpgradeCommand(makeDeps(home, appDir), undefined, "v1.0.8");
    expect(cmd).not.toContain("PROGRESS_FILE");
    expect(cmd).not.toContain("progress()");
    expect(cmd).not.toContain("fail()");
    expect(cmd).not.toContain("curl");
    expect(cmd).toContain("git fetch --force --depth 1 origin tag v1.0.8");
    rmSync(home, { recursive: true, force: true });
  });

  it("传 progressFile 时含自动回退：失败先拷回备份的程序文件再重启", () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    mkdirSync(join(home, "cronhub-src", ".git"), { recursive: true });
    const progressFile = join(home, "cronhub-upgrade-backup", "20261207-100000", "progress.json");
    const cmd = buildUpgradeCommand(makeDeps(home, appDir), progressFile, "v1.0.8");
    expect(cmd).toContain(`BACKUP_DIR="$(dirname "$PROGRESS_FILE")"`);
    expect(cmd).toContain("rollback() {");
    expect(cmd).toContain(`cp "$BACKUP_DIR/app.js" "$APP_DIR/app.js"`);
    expect(cmd).toContain(`cp -r "$BACKUP_DIR/public" "$APP_DIR/public"`);
    expect(cmd).toContain(`cp "$BACKUP_DIR/src/schema.sql" "$APP_DIR/src/schema.sql"`);
    expect(cmd).toContain(`rm -f "$APP_DIR/cronhub.db-wal" "$APP_DIR/cronhub.db-shm"`);
    expect(cmd).toContain("已自动回退到升级前版本");
    expect(cmd).toContain("自动回退失败，请按备份手动恢复");
    expect(cmd).toContain(`fail() { rollback "$1" "$2" "$3"; exit 1; }`);
    // 数据库文件本身不覆盖（升级窗口内写入的数据不能丢），只删 -wal/-shm
    expect(cmd).not.toContain(`cp "$BACKUP_DIR/cronhub.db"`);
    rmSync(home, { recursive: true, force: true });
  });

  it("verifyUrl 为空时跳过验证步骤", () => {
    const home = tmpHome();
    const appDir = makeAppDir(home);
    mkdirSync(join(home, "cronhub-src", ".git"), { recursive: true });
    const cmd = buildUpgradeCommand(makeDeps(home, appDir, { verifyUrl: "" }), join(home, "p.json"), "v1.0.8");
    expect(cmd).not.toContain("curl");
    expect(cmd).not.toContain('progress 5 running "验证上线"');
    expect(cmd).toContain('progress 6 done "完成"');
    rmSync(home, { recursive: true, force: true });
  });
});
