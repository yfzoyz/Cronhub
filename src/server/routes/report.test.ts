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
