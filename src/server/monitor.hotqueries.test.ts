// 热查询回归：/beats 与监控列表统计不再全表扫描。
// - /beats：逐监控走索引 LIMIT，与旧 ROW_NUMBER() 窗口函数结果逐项比对一致。
// - 监控列表：条件聚合 GROUP BY + last_status 索引查找，与手工计算一致。
// - EXPLAIN QUERY PLAN 守卫：新查询不含 SCAN heartbeats，且走
//   idx_heartbeats_monitor；旧 /beats 写法仍含 SCAN（反向对照，证明守卫有效）。
// - 迁移 8：旧库的 2 列心跳索引被换成 3 列索引。
// - 状态页心跳条带与 /beats 同源（共用 fetchLatestBeats）。
// 测试库：node:sqlite 内存库 + schema.sql（与 list.order.test.ts 同款适配器）。
import { beforeEach, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import schemaSql from "../schema.sql?raw";
import monitorRoutes from "./routes/monitors";
import statusRoutes from "./routes/status";
import runRoutes from "./routes/runs";
import miscRoutes from "./routes/misc";
import { fetchLatestBeats, _resetBeatsCache } from "./beats";
import { fetchMonitorStats, _resetMonitorStatsCache } from "./monitor-stats";
import { pollGhRuns } from "./runtrack";
import { encryptText } from "./crypto";
import { ensureMigrated, _resetMigrated } from "./migrations";
import { freshDb, makeEnv } from "./test-db";
import type { Env } from "./types";

function insertMonitor(db: DatabaseSync, enabled: number): number {
  const info = db.prepare(
    `INSERT INTO monitors (name, url, method, expected_status, timeout_ms, interval_seconds, enabled, next_run_at, created_at, updated_at)
     VALUES ('M', 'https://example.com/health', 'GET', '200-299', 10000, 300, ?, 0, 0, 0)`,
  ).run(enabled);
  return Number(info.lastInsertRowid);
}

function insertHeartbeat(db: DatabaseSync, monitorId: number, createdAt: number, status: "up" | "down", latencyMs = 100): void {
  db.prepare(
    `INSERT INTO heartbeats (monitor_id, created_at, status, http_status, latency_ms, error_message)
     VALUES (?,?,?,?,?,NULL)`,
  ).run(monitorId, createdAt, status, 200, latencyMs);
}

/** 旧 /beats 写法（ROW_NUMBER() 全表扫描），只作比对基准与反向对照 */
const OLD_BEATS_SQL = `SELECT m.id AS monitor_id, h.id, h.created_at, h.status, h.http_status, h.latency_ms, h.error_message
   FROM monitors m
   LEFT JOIN (
     SELECT id, monitor_id, created_at, status, http_status, latency_ms, error_message,
            ROW_NUMBER() OVER (PARTITION BY monitor_id ORDER BY created_at DESC, id DESC) AS rn
     FROM heartbeats
   ) h ON h.monitor_id = m.id AND h.rn <= ?
   ORDER BY m.id, h.created_at ASC, h.id ASC`;

function oldBeatsOracle(db: DatabaseSync, per: number): Record<number, unknown[]> {
  const rows = db.prepare(OLD_BEATS_SQL).all(per) as Array<Record<string, unknown>>;
  const out: Record<number, unknown[]> = {};
  for (const r of rows) {
    const list = out[r.monitor_id as number] ?? (out[r.monitor_id as number] = []);
    if (r.id === null) continue;
    list.push({
      id: r.id,
      created_at: r.created_at,
      status: r.status,
      http_status: r.http_status,
      latency_ms: r.latency_ms,
      error_message: r.error_message,
    });
  }
  return out;
}

const DAY = 24 * 3600 * 1000;

beforeEach(() => {
  _resetBeatsCache();
  _resetMonitorStatsCache();
  _resetMigrated();
});

describe("/beats 逐监控索引 LIMIT", () => {
  it("与旧窗口函数结果一致：最新 40 条、旧→新排序、无心跳为空数组、同毫秒按 id 排", async () => {
    const db = freshDb();
    const env = makeEnv(db);
    const now = Date.now();
    const a = insertMonitor(db, 1);
    const b = insertMonitor(db, 1);
    const c = insertMonitor(db, 1);
    // A：120 条横跨 60 天（12 小时一条），新旧交错，含两个同毫秒时间戳
    for (let i = 0; i < 120; i++) {
      insertHeartbeat(db, a, now - (119 - i) * 12 * 3600 * 1000, i % 3 === 0 ? "down" : "up", 100 + i);
    }
    const tieAt = now - 3600 * 1000;
    insertHeartbeat(db, a, tieAt, "up", 111);
    insertHeartbeat(db, a, tieAt, "down", 222);
    // B：5 条最近心跳；C：无心跳
    for (let i = 0; i < 5; i++) insertHeartbeat(db, b, now - (5 - i) * 60 * 1000, "up", 50);
    const res = await monitorRoutes.request("/beats?per=40", {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: Record<number, unknown[]> };
    expect(body.ok).toBe(true);
    expect(body.data).toEqual(oldBeatsOracle(db, 40));
    expect(body.data[c]).toEqual([]);
    expect(body.data[a]).toHaveLength(40);
    expect(body.data[b]).toHaveLength(5);
  });
});

describe("监控列表统计：条件聚合 + 索引查找", () => {
  it("24h/7d 计数、可用率、平均延迟、最近心跳与手工计算一致", async () => {
    const db = freshDb();
    const env = makeEnv(db);
    const now = Date.now();
    const a = insertMonitor(db, 1);
    const b = insertMonitor(db, 1);
    const c = insertMonitor(db, 0);
    // A：24h 内 10 up（延迟 100）+ 2 down；7d 内另 20 up（延迟 50）+ 5 down；
    // 7d 外 3 up + 1 down（不应计入）；最新一条 1 分钟前 down。
    for (let i = 0; i < 10; i++) insertHeartbeat(db, a, now - (i + 1) * 3600 * 1000, "up", 100);
    for (let i = 0; i < 2; i++) insertHeartbeat(db, a, now - (i + 11) * 3600 * 1000, "down", 500);
    // 7d 内、24h 外：25h 起每 6 小时一条（最晚 139h < 7d）
    for (let i = 0; i < 20; i++) insertHeartbeat(db, a, now - (25 + i * 6) * 3600 * 1000, "up", 50);
    for (let i = 0; i < 5; i++) insertHeartbeat(db, a, now - (30 + i * 6) * 3600 * 1000, "down", 500);
    for (let i = 0; i < 3; i++) insertHeartbeat(db, a, now - (10 + i) * DAY, "up", 10);
    insertHeartbeat(db, a, now - 10 * DAY, "down", 10);
    insertHeartbeat(db, a, now - 60 * 1000, "down", 300);
    // C（停用）：1 条最近 up 心跳
    insertHeartbeat(db, c, now - 120 * 1000, "up", 80);
    const res = await monitorRoutes.request("/", {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: Array<Record<string, unknown>> };
    expect(body.ok).toBe(true);
    const byId = new Map(body.data.map((m) => [m.id as number, m]));
    const rowA = byId.get(a)!;
    expect(rowA.hb_24h_total).toBe(13);
    expect(rowA.hb_24h_up).toBe(10);
    expect(rowA.hb_7d_total).toBe(38);
    expect(rowA.hb_7d_up).toBe(30);
    expect(rowA.uptime_24h).toBe(Math.round((10 / 13) * 100));
    expect(rowA.uptime_7d).toBe(Math.round((30 / 38) * 100));
    expect(rowA.avg_latency_24h).toBe(100);
    expect(rowA.last_status).toBe("down");
    expect(rowA.last_heartbeat_at).toBe(now - 60 * 1000);
    const rowB = byId.get(b)!;
    expect(rowB.hb_24h_total).toBe(0);
    expect(rowB.hb_7d_total).toBe(0);
    expect(rowB.uptime_24h).toBeNull();
    expect(rowB.uptime_7d).toBeNull();
    expect(rowB.avg_latency_24h).toBeNull();
    expect(rowB.last_status).toBeNull();
    expect(rowB.last_heartbeat_at).toBeNull();
    const rowC = byId.get(c)!;
    expect(rowC.hb_24h_total).toBe(1);
    expect(rowC.uptime_24h).toBe(100);
    expect(rowC.last_status).toBe("up");
  });
});

describe("监控详情统计 /:id/stats：一条条件聚合", () => {
  it("24h/7d/30d 可用率、24h 总数、24h 平均/最大延迟与手工计算一致", async () => {
    const db = freshDb();
    const env = makeEnv(db);
    const now = Date.now();
    const a = insertMonitor(db, 1);
    const b = insertMonitor(db, 1);
    // A：24h 内 10 up（延迟 100+i）+ 2 down；7d 内、24h 外 20 up（50）+ 5 down；
    // 30d 内、7d 外 8 up（200）+ 2 down；30d 外 2 up + 1 down（不应计入）。
    for (let i = 0; i < 10; i++) insertHeartbeat(db, a, now - (i + 1) * 3600 * 1000, "up", 100 + i);
    for (let i = 0; i < 2; i++) insertHeartbeat(db, a, now - (i + 11) * 3600 * 1000, "down", 500);
    for (let i = 0; i < 20; i++) insertHeartbeat(db, a, now - (25 + i * 6) * 3600 * 1000, "up", 50);
    for (let i = 0; i < 5; i++) insertHeartbeat(db, a, now - (30 + i * 6) * 3600 * 1000, "down", 500);
    for (let i = 0; i < 8; i++) insertHeartbeat(db, a, now - (10 + i * 0.25) * DAY, "up", 200);
    for (let i = 0; i < 2; i++) insertHeartbeat(db, a, now - (11 + i * 0.5) * DAY, "down", 500);
    for (let i = 0; i < 2; i++) insertHeartbeat(db, a, now - (40 + i) * DAY, "up", 10);
    insertHeartbeat(db, a, now - 41 * DAY, "down", 10);
    const res = await monitorRoutes.request(`/${a}/stats`, {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: Record<string, unknown> };
    expect(body.ok).toBe(true);
    expect(body.data.uptime_24h).toBe(Math.round((10 / 12) * 100));
    expect(body.data.uptime_7d).toBe(Math.round((30 / 37) * 100));
    expect(body.data.uptime_30d).toBe(Math.round((38 / 47) * 100));
    expect(body.data.hb_24h_total).toBe(12);
    // 24h up 延迟 100..109：平均 104.5 → CAST 截断为 104，最大 109
    expect(body.data.avg_latency_24h).toBe(104);
    expect(body.data.max_latency_24h).toBe(109);
    // B：无心跳 → 可用率 null、总数 0、延迟 null
    const resB = await monitorRoutes.request(`/${b}/stats`, {}, env);
    const bodyB = (await resB.json()) as { ok: boolean; data: Record<string, unknown> };
    expect(bodyB.data.uptime_24h).toBeNull();
    expect(bodyB.data.uptime_7d).toBeNull();
    expect(bodyB.data.uptime_30d).toBeNull();
    expect(bodyB.data.hb_24h_total).toBe(0);
    expect(bodyB.data.avg_latency_24h).toBeNull();
    expect(bodyB.data.max_latency_24h).toBeNull();
  });
});

describe("EXPLAIN QUERY PLAN 回归守卫", () => {
  function plan(db: DatabaseSync, sql: string, ...params: unknown[]): string {
    const rows = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(params as unknown[])) as Array<{
      detail: string;
    }>;
    return rows.map((r) => r.detail).join("\n");
  }
  it("新查询走 idx_heartbeats_monitor 且无全表扫描", () => {
    const db = freshDb();
    const now = Date.now();
    const beats = plan(
      db,
      `SELECT id, created_at, status, http_status, latency_ms, error_message
       FROM heartbeats WHERE monitor_id=? ORDER BY created_at DESC, id DESC LIMIT ?`,
      1, 40,
    );
    expect(beats).toContain("USING INDEX idx_heartbeats_monitor");
    expect(beats).not.toContain("SCAN");
    const stats = plan(
      db,
      `SELECT monitor_id,
         SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS t24,
         SUM(CASE WHEN created_at>=? AND status='up' THEN 1 ELSE 0 END) AS u24,
         SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS t7,
         SUM(CASE WHEN created_at>=? AND status='up' THEN 1 ELSE 0 END) AS u7,
         CAST(AVG(CASE WHEN created_at>=? AND status='up' THEN latency_ms END) AS INTEGER) AS avg_latency_24h
       FROM heartbeats WHERE monitor_id IN (?,?,?) AND created_at>=? GROUP BY monitor_id`,
      now - DAY, now - DAY, now - 7 * DAY, now - 7 * DAY, now - DAY, 1, 2, 3, now - 7 * DAY,
    );
    expect(stats).toContain("USING INDEX idx_heartbeats_monitor");
    expect(stats).not.toContain("SCAN");
    const last = plan(
      db,
      `SELECT status FROM heartbeats WHERE monitor_id=? ORDER BY created_at DESC, id DESC LIMIT 1`,
      1,
    );
    expect(last).toContain("USING INDEX idx_heartbeats_monitor");
    expect(last).not.toContain("SCAN");
  });
  it("反向对照：旧 /beats 窗口函数仍是全表扫描（守卫能发现问题）", () => {
    const db = freshDb();
    const rows = db.prepare(`EXPLAIN QUERY PLAN ${OLD_BEATS_SQL}`).all(40) as Array<{ detail: string }>;
    const text = rows.map((r) => r.detail).join("\n");
    expect(text).toContain("SCAN");
  });
  it("心跳分页 ORDER BY created_at DESC, id DESC 走索引、无临时排序", () => {
    const db = freshDb();
    const page = plan(
      db,
      `SELECT * FROM heartbeats WHERE monitor_id=? AND (? = 0 OR id < ?) ORDER BY created_at DESC, id DESC LIMIT ?`,
      1, 0, 0, 50,
    );
    expect(page).toContain("USING INDEX idx_heartbeats_monitor");
    expect(page).not.toContain("SCAN");
    expect(page).not.toContain("TEMP B-TREE");
  });
});

describe("心跳分页 ORDER BY 对齐", () => {
  it("created_at DESC, id DESC 与旧 id DESC 顺序一致（含同毫秒按 id 排）", async () => {
    const db = freshDb();
    const env = makeEnv(db);
    const now = Date.now();
    const m = insertMonitor(db, 1);
    // 按时间顺序插入（真实探测的 created_at 随 id 单调增），含一对同毫秒
    insertHeartbeat(db, m, now - 3000, "up", 100);
    insertHeartbeat(db, m, now - 2000, "up", 400);
    insertHeartbeat(db, m, now - 1000, "down", 200);
    insertHeartbeat(db, m, now - 1000, "up", 300);
    insertHeartbeat(db, m, now, "up", 500);
    const res = await monitorRoutes.request(`/${m}/heartbeats?limit=50`, {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: Array<{ id: number; created_at: number }> };
    expect(body.ok).toBe(true);
    const ids = body.data.map((r) => r.id);
    expect(ids).toEqual([...ids].sort((a, b) => b - a)); // 与旧 id DESC 顺序一致
    const tie = body.data.filter((r) => r.created_at === now - 1000);
    expect(tie).toHaveLength(2);
    expect(tie[0].id).toBeGreaterThan(tie[1].id); // 同毫秒按 id 倒序
  });
});

describe("迁移 8：热查询索引补 id 列", () => {
  it("旧库心跳 2 列索引被换成 3 列，并记入 schema_migrations", async () => {
    const db = new DatabaseSync(":memory:");
    db.exec(
      schemaSql.replace(
        "CREATE INDEX IF NOT EXISTS idx_heartbeats_monitor ON heartbeats(monitor_id, created_at DESC, id DESC);",
        "CREATE INDEX IF NOT EXISTS idx_heartbeats_monitor ON heartbeats(monitor_id, created_at DESC);",
      ),
    );
    const before = db.prepare("PRAGMA index_info(idx_heartbeats_monitor)").all() as Array<{ name: string }>;
    expect(before.map((r) => r.name)).toEqual(["monitor_id", "created_at"]);
    _resetMigrated();
    await ensureMigrated(makeEnv(db));
    const after = db.prepare("PRAGMA index_info(idx_heartbeats_monitor)").all() as Array<{ name: string }>;
    expect(after.map((r) => r.name)).toEqual(["monitor_id", "created_at", "id"]);
    const applied = db.prepare("SELECT id FROM schema_migrations WHERE id=8").all() as Array<{ id: number }>;
    expect(applied).toHaveLength(1);
  });
});

describe("状态页心跳条带", () => {
  it("与 /beats 同源：启用监控的最新 40 条，停用监控不在结果里", async () => {
    const db = freshDb();
    const env = makeEnv(db);
    const now = Date.now();
    const a = insertMonitor(db, 1);
    const b = insertMonitor(db, 0);
    for (let i = 0; i < 50; i++) insertHeartbeat(db, a, now - (50 - i) * 60 * 1000, i % 4 === 0 ? "down" : "up", 90);
    for (let i = 0; i < 10; i++) insertHeartbeat(db, b, now - (10 - i) * 60 * 1000, "up", 90);
    db.prepare("INSERT INTO settings (key, value) VALUES ('status_page', ?)").run(
      JSON.stringify({ enabled: 1, slug: "pub", title: "T", monitor_ids: [a, b] }),
    );
    const res = await statusRoutes.request("/pub", {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: { monitors: Array<{ id: number; beats: Array<{ created_at: number; status: string }> }> };
    };
    expect(body.ok).toBe(true);
    expect(body.data.monitors).toHaveLength(1);
    expect(body.data.monitors[0].id).toBe(a);
    expect(body.data.monitors[0].beats).toHaveLength(40);
    const beatsRes = await monitorRoutes.request("/beats?per=40", {}, env);
    const beatsBody = (await beatsRes.json()) as { data: Record<number, Array<{ created_at: number; status: string; http_status: number | null; latency_ms: number | null }>> };
    const expected = (beatsBody.data[a] ?? []).map((x) => ({ created_at: x.created_at, status: x.status, http_status: x.http_status, latency_ms: x.latency_ms }));
    expect(body.data.monitors[0].beats).toEqual(expected);
  });
});

describe("统计/心跳缓存", () => {
  it("cacheMs 内第二次调用不重扫（返回同一份），重置后才看到新数据", async () => {
    const db = freshDb();
    const env = makeEnv(db);
    const now = Date.now();
    const a = insertMonitor(db, 1);
    insertHeartbeat(db, a, now - 60_000, "up", 100);
    const s1 = await fetchMonitorStats(env, [a], now, false, 5 * 60_000);
    expect(s1.get(a)?.t24).toBe(1);
    insertHeartbeat(db, a, now - 30_000, "up", 100);
    const s2 = await fetchMonitorStats(env, [a], now, false, 5 * 60_000);
    expect(s2.get(a)?.t24).toBe(1); // 缓存命中，未重扫
    _resetMonitorStatsCache();
    const s3 = await fetchMonitorStats(env, [a], now, false, 5 * 60_000);
    expect(s3.get(a)?.t24).toBe(2);

    const b1 = await fetchLatestBeats(env, [a], 40, 60_000);
    expect(b1.get(a)).toHaveLength(2);
    insertHeartbeat(db, a, now - 10_000, "down", 100);
    const b2 = await fetchLatestBeats(env, [a], 40, 60_000);
    expect(b2.get(a)).toHaveLength(2); // 缓存命中
    const b3 = await fetchLatestBeats(env, [a], 40); // 管理端不缓存
    expect(b3.get(a)).toHaveLength(3);
  });
});

function insertAccount(db: DatabaseSync): number {
  const info = db.prepare(
    "INSERT INTO accounts (name, token_encrypted, token_fingerprint, created_at, updated_at) VALUES ('a','x','y',0,0)",
  ).run();
  return Number(info.lastInsertRowid);
}

function insertJob(db: DatabaseSync, accountId: number, name = "J"): number {
  const info = db.prepare(
    `INSERT INTO jobs (name, account_id, repo, trigger_type, workflow_id, ref, schedule_json, enabled, next_run_at, created_at, updated_at)
     VALUES (?, ?, 'o/r', 'workflow_dispatch', 'run.yml', 'main', '{"type":"cron","expr":"0 12 * * *"}', 1, 0, 0, 0)`,
  ).run(name, accountId);
  return Number(info.lastInsertRowid);
}

function insertRun(
  db: DatabaseSync,
  jobId: number,
  triggeredAt: number,
  status = "success",
  ghState: string | null = null,
  ghRunId: number | null = null,
  ghConclusion: string | null = null,
): number {
  const info = db.prepare(
    `INSERT INTO runs (job_id, triggered_at, source, status, http_status, gh_state, gh_run_id, gh_conclusion)
     VALUES (?, ?, 'schedule', ?, 204, ?, ?, ?)`,
  ).run(jobId, triggeredAt, status, ghState, ghRunId, ghConclusion);
  return Number(info.lastInsertRowid);
}

describe("runs latest-by-job 逐 job 索引 LIMIT", () => {
  it("每任务最新一条、无 run 任务不出现、同时间戳按 id、limit 生效", async () => {
    const db = freshDb();
    const env = makeEnv(db);
    const acc = insertAccount(db);
    const j1 = insertJob(db, acc, "J1");
    const j2 = insertJob(db, acc, "J2");
    insertJob(db, acc, "J3-no-run");
    const now = Date.now();
    insertRun(db, j1, now - 3000);
    const latestJ1 = insertRun(db, j1, now - 1000);
    insertRun(db, j1, now - 1000); // 同毫秒，id 更大者为最新
    const latestJ1Tie = Number((db.prepare("SELECT MAX(id) AS id FROM runs WHERE job_id=?").get(j1) as { id: number }).id);
    expect(latestJ1Tie).toBeGreaterThan(latestJ1);
    const latestJ2 = insertRun(db, j2, now - 2000);
    const res = await runRoutes.request("/latest-by-job?limit=100", {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { rows: Array<{ id: number; job_id: number; job_name: string }> } };
    expect(body.data.rows.map((r) => r.id)).toEqual([latestJ1Tie, latestJ2]);
    expect(body.data.rows.map((r) => r.job_name)).toEqual(["J1", "J2"]);
    const res1 = await runRoutes.request("/latest-by-job?limit=1", {}, env);
    const body1 = (await res1.json()) as { data: { rows: Array<{ id: number }> } };
    expect(body1.data.rows).toHaveLength(1);
    expect(body1.data.rows[0].id).toBe(latestJ1Tie);
  });

  it("runs 列表 count=0 不算总数，缺省算总数", async () => {
    const db = freshDb();
    const env = makeEnv(db);
    const acc = insertAccount(db);
    const j = insertJob(db, acc);
    const now = Date.now();
    insertRun(db, j, now - 2000);
    insertRun(db, j, now - 1000, "failed");
    const res = await runRoutes.request("/?page=1", {}, env);
    const body = (await res.json()) as { data: { total: number | null; rows: unknown[] } };
    expect(body.data.total).toBe(2);
    expect(body.data.rows).toHaveLength(2);
    const res0 = await runRoutes.request("/?page=1&count=0", {}, env);
    const body0 = (await res0.json()) as { data: { total: number | null; rows: unknown[] } };
    expect(body0.data.total).toBeNull();
    expect(body0.data.rows).toHaveLength(2);
  });
});

describe("misc /stats 一条条件聚合", () => {
  it("今日/24h/7d 口径与旧子查询一致", async () => {
    const db = freshDb();
    const env = makeEnv(db);
    const acc = insertAccount(db);
    const j = insertJob(db, acc);
    insertMonitor(db, 1);
    const now = Date.now();
    insertRun(db, j, now - 60_000, "success", "done", 1, "success");
    insertRun(db, j, now - 120_000, "success", "done", 2, "failure");
    insertRun(db, j, now - 180_000, "failed");
    insertRun(db, j, now - 8 * DAY, "success", "done", 3, "success"); // 7d 外不计
    const res = await miscRoutes.request("/stats", {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: Record<string, number | null> };
    expect(body.data.accounts).toBe(1);
    expect(body.data.total_jobs).toBe(1);
    expect(body.data.total_monitors).toBe(1);
    expect(body.data.failed_24h).toBe(1);
    expect(body.data.gh_failed_24h).toBe(1);
    expect(body.data.gh_done_7d).toBe(2);
    expect(body.data.gh_success_7d).toBe(1);
    expect(body.data.success_rate_7d).toBe(50);
  });
});

describe("runtrack taken 查询时间界", () => {
  it("24h 外的旧绑定不阻塞新匹配，窗口内绑定仍排除", async () => {
    const db = freshDb();
    const key = "test-enc-key";
    const accInfo = db.prepare(
      "INSERT INTO accounts (name, token_encrypted, token_fingerprint, created_at, updated_at) VALUES ('a', ?, 'y', 0, 0)",
    ).run(await encryptText("pat", key));
    const acc = Number(accInfo.lastInsertRowid);
    const j = insertJob(db, acc);
    const now = Date.now();
    // 待匹配行
    const waiting = insertRun(db, j, now - 60_000, "success", "waiting");
    // 旧绑定（2 天前）占用 gh 111；窗口内绑定占用 gh 222
    insertRun(db, j, now - 2 * DAY, "success", "done", 111, "success");
    insertRun(db, j, now - 120_000, "success", "done", 222, "success");
    const env = makeEnv(db, { TOKEN_ENC_KEY: key });
    const fetchFn = async () => new Response(
        JSON.stringify({
          workflow_runs: [
            { id: 222, created_at: new Date(now - 55_000).toISOString(), updated_at: new Date(now - 50_000).toISOString(), head_branch: "main", status: "completed", conclusion: "success", html_url: "https://example.com/222" },
            { id: 111, created_at: new Date(now - 58_000).toISOString(), updated_at: new Date(now - 50_000).toISOString(), head_branch: "main", status: "completed", conclusion: "success", html_url: "https://example.com/111" },
            { id: 333, created_at: new Date(now - 40_000).toISOString(), updated_at: new Date(now - 35_000).toISOString(), head_branch: "main", status: "completed", conclusion: "success", html_url: "https://example.com/333" },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    const r = await pollGhRuns(env, now, fetchFn as typeof fetch, { channels: [] });
    expect(r.matched).toBe(1);
    const row = db.prepare("SELECT gh_run_id, gh_state FROM runs WHERE id=?").get(waiting) as {
      gh_run_id: number;
      gh_state: string;
    };
    // 111 离触发时刻最近且旧绑定已超窗口，应匹配 111 而非 333
    expect(row.gh_run_id).toBe(111);
    expect(row.gh_state).toBe("done");
  });
});
