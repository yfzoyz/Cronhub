// /api/github/repos：仓库下拉一次拉全部（不逐个筛 workflow），带公库/私库标记。
import { afterEach, describe, expect, it, vi } from "vitest";
import { encryptText } from "../crypto";
import { freshDb, makeEnv } from "../test-db";
import githubRoutes from "./github";

const SECRET = "test-token-enc-key";

async function setup() {
  const db = freshDb();
  const now = Date.now();
  db.prepare(
    "INSERT INTO accounts (name, token_encrypted, token_fingerprint, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
  ).run("acc", await encryptText("ghp_test", SECRET), "fp", now, now);
  const env = makeEnv(db);
  (env as { TOKEN_ENC_KEY: string }).TOKEN_ENC_KEY = SECRET;
  return env;
}

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("/api/github/repos 仓库列表", () => {
  it("返回全部仓库并带私库标记，去重且过滤非法名", async () => {
    const env = await setup();
    const fetchMock = vi.fn(async (_url: string) => jsonRes([
      { full_name: "alice/private-repo", private: true },
      { full_name: "alice/public-repo", private: false },
      { full_name: "alice/private-repo", private: true },
      { full_name: "not-a-repo", private: false },
    ]));
    vi.stubGlobal("fetch", fetchMock);

    const res = await githubRoutes.request("/repos?account_id=1", {}, env);
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { repos: unknown[] } };
    expect(body.data.repos).toEqual([
      { full_name: "alice/private-repo", private: true },
      { full_name: "alice/public-repo", private: false },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("per_page=100");
  });

  it("超过 100 个仓库时分页拉取", async () => {
    const env = await setup();
    const page1 = Array.from({ length: 100 }, (_, i) => ({
      full_name: `alice/repo-${i}`, private: i % 2 === 0,
    }));
    const fetchMock = vi.fn(async (url: string) =>
      jsonRes(url.includes("page=2") ? [{ full_name: "alice/last", private: false }] : page1));
    vi.stubGlobal("fetch", fetchMock);

    const res = await githubRoutes.request("/repos?account_id=1", {}, env);
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { repos: unknown[] } };
    expect(body.data.repos).toHaveLength(101);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("PAT 缺元数据权限时 403 提示", async () => {
    const env = await setup();
    vi.stubGlobal("fetch", vi.fn(async () => jsonRes({ message: "Forbidden" }, 403)));
    const res = await githubRoutes.request("/repos?account_id=1", {}, env);
    expect(res.status).toBe(403);
    const body = await res.json() as { error: string };
    expect(body.error).toContain("Metadata");
  });

  it("未选账号 400", async () => {
    const env = await setup();
    const res = await githubRoutes.request("/repos", {}, env);
    expect(res.status).toBe(400);
  });
});

describe("/api/github/branches 分支列表", () => {
  it("返回分支名并去重", async () => {
    const env = await setup();
    const fetchMock = vi.fn(async (_url: string) => jsonRes([
      { name: "main" }, { name: "cronhub-ct8" }, { name: "main" }, { name: "" },
    ]));
    vi.stubGlobal("fetch", fetchMock);
    const res = await githubRoutes.request("/branches?account_id=1&repo=alice%2Fbackup", {}, env);
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { branches: string[] } };
    expect(body.data.branches).toEqual(["main", "cronhub-ct8"]);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/repos/alice/backup/branches");
  });

  it("仓库格式不对 400、仓库不存在 404", async () => {
    const env = await setup();
    vi.stubGlobal("fetch", vi.fn(async () => jsonRes({ message: "Not Found" }, 404)));
    expect((await githubRoutes.request("/branches?account_id=1&repo=nope", {}, env)).status).toBe(400);
    expect((await githubRoutes.request("/branches?account_id=1&repo=alice%2Fbackup", {}, env)).status).toBe(404);
  });
});
