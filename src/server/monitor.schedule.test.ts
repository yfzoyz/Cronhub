// 监控日历式调度：migration 回填 + runDueMonitors 按 schedule_json 推进 next_run_at。
// D1 用 node:sqlite 内存库 + 轻量适配器（D1 prepare/bind/first/all/run 子集）。
// node:sqlite 类型见同目录 node-sqlite.d.ts；schema.sql 用 ?raw 内联。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import schemaSql from "../schema.sql?raw";
import { ensureMigrated, _resetMigrated } from "./migrations";
import { nextProbeAt, runDueMonitors } from "./monitor";
import { computeNextRun, describeSchedule, validateSchedule } from "./schedule";
import { validateMonitorBody } from "./routes/monitors";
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

/** 周一 2026-12-07 03:00 UTC（Asia/Shanghai 当日 11:00） */
const MON = Date.UTC(2026, 11, 7, 3, 0, 0);

function freshDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(schemaSql);
  return db;
}

function insertMonitor(db: DatabaseSync, opts: {
  scheduleJson: string | null;
  intervalSeconds?: number;
  nextRunAt: number;
  timezone?: string | null;
}): number {
  const info = db.prepare(
    `INSERT INTO monitors (name, url, method, expected_status, timeout_ms, interval_seconds, schedule_json,
       enabled, notify, fail_threshold, status, fail_streak, next_run_at, timezone, created_at, updated_at)
     VALUES ('M', 'https://example.com/health', 'GET', '200-299', 10000, ?, ?, 1, 0, 1, 'pending', 0, ?, ?, ?, ?)`,
  ).run(opts.intervalSeconds ?? 300, opts.scheduleJson, opts.nextRunAt, opts.timezone ?? null, opts.nextRunAt, opts.nextRunAt);
  return Number(info.lastInsertRowid);
}

function nextRunAtOf(db: DatabaseSync, id: number): number {
  return Number((db.prepare("SELECT next_run_at AS v FROM monitors WHERE id=?").get(id) as { v: number }).v);
}

function heartbeatCount(db: DatabaseSync): number {
  return Number((db.prepare("SELECT COUNT(*) AS c FROM heartbeats").get() as { c: number }).c);
}

describe("秒级间隔单位", () => {
  it("validateSchedule 接受 s，86400 为上限", () => {
    expect(validateSchedule({ type: "interval", mode: "fixed", value: 900, unit: "s" }).ok).toBe(true);
    expect(validateSchedule({ type: "interval", mode: "fixed", value: 86400, unit: "s" }).ok).toBe(true);
    expect(validateSchedule({ type: "interval", mode: "fixed", value: 86401, unit: "s" }).ok).toBe(false);
    // CF 分钟级调度：秒级规则最低 60 秒
    expect(validateSchedule({ type: "interval", mode: "fixed", value: 59, unit: "s" }).ok).toBe(false);
    expect(validateSchedule({ type: "interval", mode: "fixed", value: 60, unit: "s" }).ok).toBe(true);
    expect(validateSchedule({ type: "interval", mode: "random", min: 30, max: 90, unit: "s" }).ok).toBe(false);
    expect(validateSchedule({ type: "interval", mode: "random", min: 60, max: 90, unit: "s" }).ok).toBe(true);
    expect(validateSchedule({ type: "interval", mode: "fixed", value: 1001, unit: "m" }).ok).toBe(false);
    expect(validateSchedule({ type: "interval", mode: "fixed", value: 1000, unit: "m" }).ok).toBe(true);
  });

  it("computeNextRun 与 describeSchedule 支持秒", () => {
    expect(computeNextRun({ type: "interval", mode: "fixed", value: 90, unit: "s" }, MON)).toBe(MON + 90_000);
    expect(describeSchedule({ type: "interval", mode: "fixed", value: 90, unit: "s" })).toBe("每 90 秒");
  });
});

describe("validateMonitorBody 调度校验", () => {
  const base = { name: "M", url: "https://example.com/health" };
  const cron = JSON.stringify({ type: "cron", expr: "15 4 * * 1" });

  it("拒绝 script 类型", () => {
    const r = validateMonitorBody({ ...base, schedule_json: JSON.stringify({ type: "script", fallback_hours: 24 }) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("不支持脚本回写");
  });

  it("接受 cron 并规范化存入", () => {
    const r = validateMonitorBody({ ...base, schedule_json: cron });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.schedule_json).toBe(cron);
  });

  it("拒绝非法 cron 与非法 JSON", () => {
    expect(validateMonitorBody({ ...base, schedule_json: JSON.stringify({ type: "cron", expr: "99 99 * * *" }) }).ok).toBe(false);
    expect(validateMonitorBody({ ...base, schedule_json: "{not json" }).ok).toBe(false);
  });

  it("未传时新建默认固定 5 分钟，更新沿用已有规则", () => {
    const created = validateMonitorBody(base);
    expect(created.ok).toBe(true);
    if (created.ok) expect(created.data.schedule_json).toBe(JSON.stringify({ type: "interval", mode: "fixed", value: 5, unit: "m" }));
    const kept = validateMonitorBody(base, cron);
    expect(kept.ok).toBe(true);
    if (kept.ok) expect(kept.data.schedule_json).toBe(cron);
  });
});

describe("migration 7 回填", () => {
  /** 迁移 7 之前的旧库形态：无 pause/timezone/link-url/schedule_json 列 */
  function oldDb(): DatabaseSync {
    const db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE jobs (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL);
      CREATE TABLE runs (id INTEGER PRIMARY KEY AUTOINCREMENT, job_id INTEGER NOT NULL, triggered_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'success');
      CREATE TABLE monitors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL, url TEXT NOT NULL,
        method TEXT NOT NULL DEFAULT 'GET' CHECK (method IN ('GET','HEAD')),
        expected_status INTEGER NOT NULL DEFAULT 0,
        keyword TEXT, headers_json TEXT,
        timeout_ms INTEGER NOT NULL DEFAULT 10000,
        interval_seconds INTEGER NOT NULL DEFAULT 300,
        enabled INTEGER NOT NULL DEFAULT 1,
        notify INTEGER NOT NULL DEFAULT 0,
        notify_channel_ids TEXT,
        fail_threshold INTEGER NOT NULL DEFAULT 1,
        on_down_job_id INTEGER REFERENCES jobs(id),
        on_up_job_id INTEGER REFERENCES jobs(id),
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','up','down')),
        fail_streak INTEGER NOT NULL DEFAULT 0,
        last_latency_ms INTEGER,
        next_run_at INTEGER NOT NULL,
        last_run_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE heartbeats (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        monitor_id INTEGER NOT NULL REFERENCES monitors(id),
        created_at INTEGER NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('up','down')),
        http_status INTEGER, latency_ms INTEGER, error_message TEXT
      );
    `);
    return db;
  }

  beforeEach(() => _resetMigrated());

  it("interval_seconds 回填为等价秒级固定间隔，重复迁移不改写", async () => {
    const db = oldDb();
    db.prepare("INSERT INTO monitors (name, url, interval_seconds, next_run_at, created_at, updated_at) VALUES ('A', 'https://a.example/', 900, ?, ?, ?)")
      .run(MON, MON, MON);
    db.prepare("INSERT INTO monitors (name, url, interval_seconds, next_run_at, created_at, updated_at) VALUES ('B', 'https://b.example/', 86400, ?, ?, ?)")
      .run(MON, MON, MON);
    const env = makeEnv(db);
    await ensureMigrated(env);
    const rows = db.prepare("SELECT name, schedule_json AS j FROM monitors ORDER BY name").all() as Array<{ name: string; j: string }>;
    expect(rows[0].j).toBe(JSON.stringify({ type: "interval", mode: "fixed", value: 900, unit: "s" }));
    expect(rows[1].j).toBe(JSON.stringify({ type: "interval", mode: "fixed", value: 86400, unit: "s" }));
    for (const r of rows) {
      expect(validateSchedule(JSON.parse(r.j)).ok).toBe(true);
    }
    // 回填规则与旧间隔算出的下次时间一致
    expect(computeNextRun({ type: "interval", mode: "fixed", value: 900, unit: "s" }, MON)).toBe(MON + 900_000);
    const applied = db.prepare("SELECT id FROM schema_migrations WHERE id=7").get();
    expect(applied).not.toBeUndefined();
    // 再次迁移不改写已有 schedule_json
    _resetMigrated();
    db.prepare("UPDATE monitors SET schedule_json='{\"type\":\"cron\",\"expr\":\"0 0 * * *\"}' WHERE name='A'").run();
    await ensureMigrated(env);
    const kept = db.prepare("SELECT schedule_json AS j FROM monitors WHERE name='A'").get() as { j: string };
    expect(kept.j).toBe('{"type":"cron","expr":"0 0 * * *"}');
  });
});

describe("runDueMonitors 按 schedule_json 调度", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("每周一 cron：下次落到下周一 04:15 UTC", async () => {
    const db = freshDb();
    const now = MON + 2 * 3600_000; // 周一 05:00 UTC（当日 04:15 已过）
    const id = insertMonitor(db, {
      scheduleJson: JSON.stringify({ type: "cron", expr: "15 4 * * 1" }),
      nextRunAt: now, timezone: "UTC",
    });
    const r = await runDueMonitors(makeEnv(db), now);
    expect(r).toEqual({ probed: 1, down: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(nextRunAtOf(db, id)).toBe(Date.UTC(2026, 11, 14, 4, 15, 0));
    expect(heartbeatCount(db)).toBe(1);
  });

  it("每月 1 号 cron 按 Asia/Shanghai 墙上时间", async () => {
    const db = freshDb();
    const id = insertMonitor(db, {
      scheduleJson: JSON.stringify({ type: "cron", expr: "15 4 1 * *" }),
      nextRunAt: MON, timezone: "Asia/Shanghai",
    });
    const r = await runDueMonitors(makeEnv(db), MON);
    expect(r).toEqual({ probed: 1, down: 0 });
    // 下次 = 2027-01-01 04:15 Asia/Shanghai = 2026-12-31 20:15 UTC
    expect(nextRunAtOf(db, id)).toBe(Date.UTC(2026, 11, 31, 20, 15, 0));
    expect(heartbeatCount(db)).toBe(1);
  });

  it("每 15 天固定间隔", async () => {
    const db = freshDb();
    const id = insertMonitor(db, {
      scheduleJson: JSON.stringify({ type: "interval", mode: "fixed", value: 15, unit: "d" }),
      nextRunAt: MON,
    });
    const r = await runDueMonitors(makeEnv(db), MON);
    expect(r).toEqual({ probed: 1, down: 0 });
    expect(nextRunAtOf(db, id)).toBe(MON + 15 * 86_400_000);
  });

  it("损坏的 schedule_json 降温 30 分钟且不探测", async () => {
    const db = freshDb();
    const id = insertMonitor(db, {
      scheduleJson: '{"type":"bogus"}',
      nextRunAt: MON,
    });
    const r = await runDueMonitors(makeEnv(db), MON);
    expect(r).toEqual({ probed: 0, down: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(nextRunAtOf(db, id)).toBe(MON + 30 * 60_000);
    expect(heartbeatCount(db)).toBe(0);
  });

  it("schedule_json 为 NULL 时回落 interval_seconds", async () => {
    const db = freshDb();
    const id = insertMonitor(db, {
      scheduleJson: null, intervalSeconds: 600, nextRunAt: MON,
    });
    const r = await runDueMonitors(makeEnv(db), MON);
    expect(r).toEqual({ probed: 1, down: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(nextRunAtOf(db, id)).toBe(MON + 600_000);
    expect(heartbeatCount(db)).toBe(1);
  });
});

describe("nextProbeAt 积压快进", () => {
  it("算出的时间仍在过去时从 now 重算", () => {
    const r = nextProbeAt(
      { schedule_json: JSON.stringify({ type: "interval", mode: "fixed", value: 5, unit: "m" }), next_run_at: MON - 60 * 60_000, timezone: null },
      MON,
    );
    expect(r).toEqual({ kind: "ok", nextRunAt: MON + 5 * 60_000 });
  });

  it("NULL 回落、损坏返回 invalid、script 视为损坏", () => {
    expect(nextProbeAt({ schedule_json: null, next_run_at: MON, timezone: null }, MON)).toEqual({ kind: "fallback" });
    expect(nextProbeAt({ schedule_json: "{bad", next_run_at: MON, timezone: null }, MON)).toEqual({ kind: "invalid" });
    expect(nextProbeAt(
      { schedule_json: JSON.stringify({ type: "script", fallback_hours: 24 }), next_run_at: MON, timezone: null },
      MON,
    )).toEqual({ kind: "invalid" });
  });
});
