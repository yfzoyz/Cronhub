// 保留期读写与自动清理：routes/runs.ts、routes/monitors.ts 的保留期接口与
// scheduler / monitor 的自动清理原先各写一份，现共用 settings.ts 的
// getRetentionDays / parseRetentionDays / cleanupOldRows。
import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import {
  DEFAULT_HEARTBEAT_RETENTION_DAYS,
  DEFAULT_RUN_RETENTION_DAYS,
  KEY_HEARTBEATS_RETENTION,
  KEY_RUNS_RETENTION,
  cleanupOldRows,
  getRetentionDays,
  parseRetentionDays,
} from "./settings";
import { freshDb, makeEnv } from "./test-db";

const DAY = 24 * 3600 * 1000;

function seedJob(db: DatabaseSync): number {
  db.prepare("INSERT INTO accounts (name, token_encrypted, token_fingerprint, created_at, updated_at) VALUES ('a', 'x', 'y', 0, 0)").run();
  const info = db.prepare(
    `INSERT INTO jobs (name, account_id, repo, trigger_type, schedule_json, enabled, next_run_at, created_at, updated_at)
     VALUES ('J', 1, 'o/r', 'workflow_dispatch', '{"type":"cron","expr":"0 12 * * *"}', 1, 0, 0, 0)`,
  ).run();
  return Number(info.lastInsertRowid);
}

function seedMonitor(db: DatabaseSync): number {
  const info = db.prepare(
    `INSERT INTO monitors (name, url, method, expected_status, timeout_ms, interval_seconds, enabled, next_run_at, created_at, updated_at)
     VALUES ('M', 'https://example.com/health', 'GET', '200-299', 10000, 300, 1, 0, 0, 0)`,
  ).run();
  return Number(info.lastInsertRowid);
}

describe("parseRetentionDays", () => {
  it("非对象/非法天数报对应错误；1-3650 整数通过", () => {
    expect(parseRetentionDays(null)).toEqual({ ok: false, error: "请求体必须是 JSON 对象" });
    expect(parseRetentionDays({})).toEqual({ ok: false, error: "保留期必须是 1-3650 的整数（天）" });
    expect(parseRetentionDays({ days: 0 }).ok).toBe(false);
    expect(parseRetentionDays({ days: 3651 }).ok).toBe(false);
    expect(parseRetentionDays({ days: 1.5 }).ok).toBe(false);
    expect(parseRetentionDays({ days: "30" }).ok).toBe(false);
    expect(parseRetentionDays({ days: 30 })).toEqual({ ok: true, days: 30 });
    expect(parseRetentionDays({ days: 3650 })).toEqual({ ok: true, days: 3650 });
  });
});

describe("getRetentionDays", () => {
  it("未配置/非法/≤0 回退默认；合法配置返回配置值", async () => {
    const db = freshDb();
    const env = makeEnv(db);
    expect(await getRetentionDays(env, KEY_RUNS_RETENTION, DEFAULT_RUN_RETENTION_DAYS)).toBe(90);
    db.prepare("INSERT INTO settings (key, value) VALUES (?,?)").run(KEY_RUNS_RETENTION, "15");
    expect(await getRetentionDays(env, KEY_RUNS_RETENTION, DEFAULT_RUN_RETENTION_DAYS)).toBe(15);
    db.prepare("UPDATE settings SET value=? WHERE key=?").run("abc", KEY_RUNS_RETENTION);
    expect(await getRetentionDays(env, KEY_RUNS_RETENTION, DEFAULT_RUN_RETENTION_DAYS)).toBe(90);
    db.prepare("UPDATE settings SET value=? WHERE key=?").run("0", KEY_RUNS_RETENTION);
    expect(await getRetentionDays(env, KEY_RUNS_RETENTION, DEFAULT_RUN_RETENTION_DAYS)).toBe(90);
  });
});

describe("cleanupOldRows", () => {
  it("只删早于保留期 cutoff 的行；runs 与 heartbeats 各走自己的时间列", async () => {
    const db = freshDb();
    const env = makeEnv(db);
    const now = Date.now();
    const jobId = seedJob(db);
    const monitorId = seedMonitor(db);
    db.prepare("INSERT INTO settings (key, value) VALUES (?,?)").run(KEY_RUNS_RETENTION, "30");
    for (const [offset, n] of [[40, 2], [10, 3]] as const) {
      for (let i = 0; i < n; i++) {
        db.prepare("INSERT INTO runs (job_id, triggered_at, source, status) VALUES (?,?,?,?)")
          .run(jobId, now - offset * DAY, "manual", "success");
        db.prepare("INSERT INTO heartbeats (monitor_id, created_at, status, http_status, latency_ms) VALUES (?,?,?,?,?)")
          .run(monitorId, now - offset * DAY, "up", 200, 100);
      }
    }
    await cleanupOldRows(env, "runs", KEY_RUNS_RETENTION, DEFAULT_RUN_RETENTION_DAYS, now);
    await cleanupOldRows(env, "heartbeats", KEY_HEARTBEATS_RETENTION, DEFAULT_HEARTBEAT_RETENTION_DAYS, now);
    const runs = db.prepare("SELECT COUNT(*) AS c FROM runs").get() as { c: number };
    const beats = db.prepare("SELECT COUNT(*) AS c FROM heartbeats").get() as { c: number };
    expect(runs.c).toBe(3);
    expect(beats.c).toBe(3);
  });
});
