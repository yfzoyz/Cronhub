// 列表顺序：启用在前、停用沉底，组内 id 倒序（任务 / 监控两个列表接口）。
// 任务/监控组内按手动拖动顺序 sort_order（PUT /reorder 保存）。
// 直接调用路由实例（jobRoutes / monitorRoutes）的 .request()，不走鉴权中间件；
// 数据库用 node:sqlite 内存库 + 轻量适配器（与 monitor.schedule.test.ts 同款）。
// 测试库：node:sqlite 内存库 + test-db.ts 的轻量适配器；schema.sql 用 ?raw 内联。
import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import jobRoutes from "./routes/jobs";
import monitorRoutes from "./routes/monitors";
import { freshDb, makeEnv } from "./test-db";
import type { Env } from "./types";

function insertJob(db: DatabaseSync, enabled: number): number {
  const info = db.prepare(
    `INSERT INTO jobs (name, account_id, repo, trigger_type, schedule_json, enabled, next_run_at, created_at, updated_at)
     VALUES ('J', 1, 'o/r', 'workflow_dispatch', '{"type":"cron","expr":"0 12 * * *"}', ?, 0, 0, 0)`,
  ).run(enabled);
  return Number(info.lastInsertRowid);
}

function insertMonitor(db: DatabaseSync, enabled: number, name = "M"): number {
  const info = db.prepare(
    `INSERT INTO monitors (name, url, method, expected_status, timeout_ms, interval_seconds, enabled, next_run_at, created_at, updated_at)
     VALUES (?, 'https://example.com/health', 'GET', '200-299', 10000, 300, ?, 0, 0, 0)`,
  ).run(name, enabled);
  return Number(info.lastInsertRowid);
}

async function getIds(route: { request: (input: string, init?: RequestInit, env?: Env) => Promise<Response> }, env: Env): Promise<number[]> {
  const res = await route.request("/", {}, env);
  expect(res.status).toBe(200);
  const body = (await res.json()) as { ok: boolean; data: Array<{ id: number }> };
  expect(body.ok).toBe(true);
  return body.data.map((r) => r.id);
}

describe("任务列表顺序", () => {
  it("混合：启用在前、组内 id 倒序", async () => {
    const db = freshDb();
    db.prepare("INSERT INTO accounts (name, token_encrypted, token_fingerprint, created_at, updated_at) VALUES ('a', 'x', 'y', 0, 0)").run();
    const id1 = insertJob(db, 0);
    const id2 = insertJob(db, 1);
    const id3 = insertJob(db, 0);
    const id4 = insertJob(db, 1);
    await expect(getIds(jobRoutes as never, makeEnv(db))).resolves.toEqual([id4, id2, id3, id1]);
  });

  it("全启用：id 倒序", async () => {
    const db = freshDb();
    db.prepare("INSERT INTO accounts (name, token_encrypted, token_fingerprint, created_at, updated_at) VALUES ('a', 'x', 'y', 0, 0)").run();
    const ids = [insertJob(db, 1), insertJob(db, 1), insertJob(db, 1)];
    await expect(getIds(jobRoutes as never, makeEnv(db))).resolves.toEqual(ids.reverse());
  });

  it("全停用：id 倒序", async () => {
    const db = freshDb();
    db.prepare("INSERT INTO accounts (name, token_encrypted, token_fingerprint, created_at, updated_at) VALUES ('a', 'x', 'y', 0, 0)").run();
    const ids = [insertJob(db, 0), insertJob(db, 0), insertJob(db, 0)];
    await expect(getIds(jobRoutes as never, makeEnv(db))).resolves.toEqual(ids.reverse());
  });

  it("手动拖动顺序：reorder 后按 sort_order 排，停用仍沉底", async () => {
    const db = freshDb();
    db.prepare("INSERT INTO accounts (name, token_encrypted, token_fingerprint, created_at, updated_at) VALUES ('a', 'x', 'y', 0, 0)").run();
    const a = insertJob(db, 1);
    const b = insertJob(db, 1);
    const c = insertJob(db, 1);
    const off = insertJob(db, 0);
    const env = makeEnv(db);
    const res = await (jobRoutes as never as {
      request: (input: string, init: RequestInit, env: Env) => Promise<Response>;
    }).request("/reorder", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids: [off, a, c, b] }),
    }, env);
    expect(res.status).toBe(200);
    await expect(getIds(jobRoutes as never, env)).resolves.toEqual([a, c, b, off]);
  });
});

describe("监控列表顺序", () => {
  it("混合：启用在前、组内 id 倒序", async () => {
    const db = freshDb();
    const id1 = insertMonitor(db, 0);
    const id2 = insertMonitor(db, 1);
    const id3 = insertMonitor(db, 0);
    const id4 = insertMonitor(db, 1);
    await expect(getIds(monitorRoutes as never, makeEnv(db))).resolves.toEqual([id4, id2, id3, id1]);
  });

  it("全启用：id 倒序", async () => {
    const db = freshDb();
    const ids = [insertMonitor(db, 1), insertMonitor(db, 1), insertMonitor(db, 1)];
    await expect(getIds(monitorRoutes as never, makeEnv(db))).resolves.toEqual(ids.reverse());
  });

  it("全停用：id 倒序", async () => {
    const db = freshDb();
    const ids = [insertMonitor(db, 0), insertMonitor(db, 0), insertMonitor(db, 0)];
    await expect(getIds(monitorRoutes as never, makeEnv(db))).resolves.toEqual(ids.reverse());
  });

  it("手动拖动顺序：reorder 后按 sort_order 排，停用仍沉底", async () => {
    const db = freshDb();
    const a = insertMonitor(db, 1, "PHP 哪吒");
    const b = insertMonitor(db, 1, "CF 隧道 A");
    const c = insertMonitor(db, 1, "GD 主站 api");
    const off = insertMonitor(db, 0, "ZZ 其它");
    const env = makeEnv(db);
    const res = await (monitorRoutes as never as {
      request: (input: string, init: RequestInit, env: Env) => Promise<Response>;
    }).request("/reorder", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids: [off, a, c, b] }),
    }, env);
    expect(res.status).toBe(200);
    await expect(getIds(monitorRoutes as never, env)).resolves.toEqual([a, c, b, off]);
  });

  it("reorder 校验：重复 id 400、不存在 id 404", async () => {
    const db = freshDb();
    const a = insertMonitor(db, 1);
    const env = makeEnv(db);
    const req = (ids: number[]) => (monitorRoutes as never as {
      request: (input: string, init: RequestInit, env: Env) => Promise<Response>;
    }).request("/reorder", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids }),
    }, env);
    expect((await req([a, a])).status).toBe(400);
    expect((await req([a, 99999])).status).toBe(404);
  });
});
