// 不定时（manual）调度：只建不自动触发，靠手动/监控联动触发。
import { describe, expect, it } from "vitest";
import { sha256Hex } from "./crypto";
import { computeNextRun, describeSchedule, MANUAL_NEXT_RUN_AT, previewRuns, validateSchedule } from "./schedule";
import { runDueJobs } from "./scheduler";
import { freshDb, makeEnv } from "./test-db";
import { validateMonitorBody } from "./routes/monitors";
import reportRoutes from "./routes/report";

describe("manual schedule rule", () => {
  it("validate 接受 manual，多余字段丢弃归一化", () => {
    const v = validateSchedule({ type: "manual", expr: "ignored", value: 5 });
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.rule).toEqual({ type: "manual" });
  });

  it("computeNextRun 恒返回远期哨兵（与起点无关）", () => {
    expect(MANUAL_NEXT_RUN_AT).toBe(Date.UTC(9999, 0, 1));
    expect(computeNextRun({ type: "manual" }, Date.now())).toBe(MANUAL_NEXT_RUN_AT);
    expect(computeNextRun({ type: "manual" }, 0)).toBe(MANUAL_NEXT_RUN_AT);
  });

  it("describe 显示「定时已关闭」，preview 为空", () => {
    expect(describeSchedule({ type: "manual" })).toBe("定时已关闭");
    expect(previewRuns({ type: "manual" })).toEqual([]);
  });

  it("监控拒绝 manual 调度", () => {
    const v = validateMonitorBody({
      name: "m", url: "https://example.com/health",
      schedule_json: JSON.stringify({ type: "manual" }),
    });
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.error).toContain("不定时");
  });

  it("调度器遇到 next_run_at 被改坏的 manual 任务：跳过派发并推回哨兵", async () => {
    const db = freshDb();
    const now = Date.now();
    db.prepare(
      "INSERT INTO accounts (name, token_encrypted, token_fingerprint, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    ).run("acc", "enc", "fp", now, now);
    // 哨兵被改成过去时间，模拟旧数据/异常：调度器也不能误触发
    db.prepare(
      `INSERT INTO jobs (name, account_id, repo, trigger_type, workflow_id, schedule_json, enabled, next_run_at, created_at, updated_at)
       VALUES (?, 1, ?, 'workflow_dispatch', ?, ?, 1, ?, ?, ?)`,
    ).run("联动任务", "octocat/example", "run.yml",
      JSON.stringify({ type: "manual" }), now - 60_000, now, now);

    const r = await runDueJobs(makeEnv(db), now);
    expect(r.triggered).toBe(0);
    expect(r.failed).toBe(0);
    const job = db.prepare("SELECT next_run_at FROM jobs WHERE id=1").get() as { next_run_at: number };
    expect(job.next_run_at).toBe(MANUAL_NEXT_RUN_AT);
    const runs = db.prepare("SELECT COUNT(*) AS n FROM runs").get() as { n: number };
    expect(runs.n).toBe(0);
  });

  it("report 回写拒绝 manual 任务，next_run_at 不被改成近期", async () => {
    const db = freshDb();
    const now = Date.now();
    const token = "chb_testtoken123";
    db.prepare(
      "INSERT INTO api_tokens (name, token_hash, token_prefix, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    ).run("test", await sha256Hex(token), token.slice(0, 10), now, now);
    db.prepare(
      "INSERT INTO accounts (name, token_encrypted, token_fingerprint, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    ).run("acc", "enc", "fp", now, now);
    db.prepare(
      `INSERT INTO jobs (name, account_id, repo, trigger_type, workflow_id, schedule_json, enabled, next_run_at, created_at, updated_at)
       VALUES (?, 1, ?, 'workflow_dispatch', ?, ?, 1, ?, ?, ?)`,
    ).run("联动任务", "octocat/example", "run.yml",
      JSON.stringify({ type: "manual" }), MANUAL_NEXT_RUN_AT, now, now);

    const res = await reportRoutes.request("/", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ job_id: 1, next_run_at: now + 3600_000 }),
    }, makeEnv(db));
    expect(res.status).toBe(400);
    const job = db.prepare("SELECT next_run_at FROM jobs WHERE id=1").get() as { next_run_at: number };
    expect(job.next_run_at).toBe(MANUAL_NEXT_RUN_AT);
  });
});
