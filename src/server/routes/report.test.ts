// 脚本回写 /api/report：外部触发接口删除后，回写功能必须原样可用。
import { describe, expect, it } from "vitest";
import { sha256Hex } from "../crypto";
import { freshDb, makeEnv } from "../test-db";
import reportRoutes from "./report";

const TOKEN = "chb_testtoken123";

async function setup() {
  const db = freshDb();
  const now = Date.now();
  db.prepare(
    "INSERT INTO api_tokens (name, token_hash, token_prefix, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
  ).run("test", await sha256Hex(TOKEN), TOKEN.slice(0, 10), now, now);
  db.prepare(
    "INSERT INTO accounts (name, token_encrypted, token_fingerprint, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
  ).run("acc", "enc", "fp", now, now);
  db.prepare(
    `INSERT INTO jobs (name, account_id, repo, trigger_type, workflow_id, schedule_json, next_run_at, created_at, updated_at)
     VALUES (?, 1, ?, 'workflow_dispatch', ?, ?, ?, ?, ?)`,
  ).run("回写任务", "octocat/example", "run.yml",
    JSON.stringify({ type: "script", fallback_hours: 24 }), now, now, now);
  return { db, env: makeEnv(db) };
}

describe("/api/report 脚本回写", () => {
  it("带令牌回写成功并更新 next_run_at", async () => {
    const { db, env } = await setup();
    const target = Date.now() + 3600_000;
    const res = await reportRoutes.request("/", {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ repo: "octocat/example", workflow: "run.yml", next_run_at: target }),
    }, env);
    expect(res.status).toBe(200);
    const row = db.prepare("SELECT next_run_at FROM jobs WHERE id=1").get() as { next_run_at: number };
    expect(row.next_run_at).toBe(target);
  });

  it("?token= 查询参数回写成功", async () => {
    const { env } = await setup();
    const res = await reportRoutes.request(`/?token=${TOKEN}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ job_id: 1, next_run_at: Date.now() + 3600_000 }),
    }, env);
    expect(res.status).toBe(200);
  });

  it("回写落账：jobs.last_report_at + 最近一轮 runs，重复回写以最后一次为准", async () => {
    const { db, env } = await setup();
    const now = Date.now();
    // 更早一轮 + 最近一轮 + 未来行（时钟异常不该被挂）
    for (const t of [now - 7200_000, now - 3600_000, now + 3600_000])
      db.prepare("INSERT INTO runs (job_id, triggered_at, source, status, gh_state) VALUES (1, ?, 'schedule', 'success', 'done')").run(t);
    const post = (target: number) => reportRoutes.request("/", {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ job_id: 1, next_run_at: target }),
    }, env);
    const t1 = now + 86400_000, t2 = now + 2 * 86400_000;
    expect((await post(t1)).status).toBe(200);
    expect((await post(t2)).status).toBe(200);
    const job = db.prepare("SELECT next_run_at, last_report_at FROM jobs WHERE id=1").get() as
      { next_run_at: number; last_report_at: number };
    expect(job.next_run_at).toBe(t2);
    expect(job.last_report_at).toBeGreaterThanOrEqual(now);
    const runs = db.prepare("SELECT reported_at, reported_next_run_at FROM runs ORDER BY id").all() as
      Array<{ reported_at: number | null; reported_next_run_at: number | null }>;
    expect(runs[0].reported_at).toBeNull();
    expect(runs[1].reported_at).toBe(job.last_report_at);
    expect(runs[1].reported_next_run_at).toBe(t2);
    expect(runs[2].reported_at).toBeNull();
  });

  it("没有派发记录（外部触发）回写照常更新 jobs", async () => {
    const { db, env } = await setup();
    const res = await reportRoutes.request("/", {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ job_id: 1, next_run_at: Date.now() + 3600_000 }),
    }, env);
    expect(res.status).toBe(200);
    const job = db.prepare("SELECT last_report_at FROM jobs WHERE id=1").get() as { last_report_at: number | null };
    expect(job.last_report_at).not.toBeNull();
  });

  it("无令牌 401", async () => {
    const { env } = await setup();
    const res = await reportRoutes.request("/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ job_id: 1, next_run_at: Date.now() + 3600_000 }),
    }, env);
    expect(res.status).toBe(401);
  });
});
