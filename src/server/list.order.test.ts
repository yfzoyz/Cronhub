// 列表顺序：启用在前、停用沉底，组内 id 倒序（任务 / 监控两个列表接口）。
// 直接调用路由实例（jobRoutes / monitorRoutes）的 .request()，不走鉴权中间件；
// D1 用 node:sqlite 内存库 + 轻量适配器（与 monitor.schedule.test.ts 同款）。
// node:sqlite 类型见同目录 node-sqlite.d.ts；schema.sql 用 ?raw 内联。
import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import schemaSql from "../schema.sql?raw";
import jobRoutes from "./routes/jobs";
import monitorRoutes from "./routes/monitors";
import type { Env } from "./types";

/** D1 最小适配：prepare/bind/first/all/run；其余 D1 方法本测试不涉及 */
class Stmt {
  constructor(private db: DatabaseSync, private sql: string, private params: unknown[] = []) {}
  bind(...params: unknown[]) { return new Stmt(this.db, this.sql, params); }
  first<T>(): T | null {
    return (this.db.prepare(this.sql).get(...this.params) as T | undefined) ?? null;
  }
  all<T>(): { results: T[] } {
    return { results: this.db.prepare(this.sql).all(...this.params) as T[] };
  }
  run(): { meta: { changes: number } } {
    return { meta: { changes: this.db.prepare(this.sql).run(...this.params).changes } };
  }
}

function makeEnv(db: DatabaseSync): Env {
  const fake = { prepare: (sql: string) => new Stmt(db, sql) };
  return { DB: fake } as unknown as Env;
}

function freshDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(schemaSql);
  return db;
}

function insertJob(db: DatabaseSync, enabled: number): number {
  const info = db.prepare(
    `INSERT INTO jobs (name, account_id, repo, trigger_type, schedule_json, enabled, next_run_at, created_at, updated_at)
     VALUES ('J', 1, 'o/r', 'workflow_dispatch', '{"type":"cron","expr":"0 12 * * *"}', ?, 0, 0, 0)`,
  ).run(enabled);
  return Number(info.lastInsertRowid);
}

function insertMonitor(db: DatabaseSync, enabled: number): number {
  const info = db.prepare(
    `INSERT INTO monitors (name, url, method, expected_status, timeout_ms, interval_seconds, enabled, next_run_at, created_at, updated_at)
     VALUES ('M', 'https://example.com/health', 'GET', '200-299', 10000, 300, ?, 0, 0, 0)`,
  ).run(enabled);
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
});
