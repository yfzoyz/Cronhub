// 脚本回写状态判定（report-status.ts）：各分支 + 宽限边界。
import { describe, expect, it } from "vitest";
import { REPORT_GRACE_MS, REPORT_UNTRACKED_GRACE_MS, writebackStatus, type LatestRunForReport } from "./report-status";

const NOW = 1_800_000_000_000;
const script = (last_report_at: number | null = null) =>
  ({ schedule_json: JSON.stringify({ type: "script", fallback_hours: 24 }), last_report_at });
const run = (over: Partial<LatestRunForReport> = {}): LatestRunForReport =>
  ({ triggered_at: NOW - 3600_000, gh_state: "done", gh_completed_at: NOW - 3500_000, reported_at: null, ...over });

describe("writebackStatus", () => {
  it("非 script 任务与损坏的 schedule_json 返回 null", () => {
    expect(writebackStatus({ schedule_json: JSON.stringify({ type: "cron", expr: "0 0 * * *" }), last_report_at: null }, run(), NOW)).toBeNull();
    expect(writebackStatus({ schedule_json: "{bad", last_report_at: null }, run(), NOW)).toBeNull();
  });

  it("从没运行过：无回写 never，有回写（外部触发）reported", () => {
    expect(writebackStatus(script(), null, NOW)).toEqual({ state: "never", reported_at: null });
    expect(writebackStatus(script(NOW - 1000), null, NOW)).toEqual({ state: "reported", reported_at: NOW - 1000 });
  });

  it("最近一轮已落账 → reported，workflow 还在收尾也算", () => {
    const at = NOW - 3400_000;
    expect(writebackStatus(script(at), run({ reported_at: at }), NOW)).toEqual({ state: "reported", reported_at: at });
    expect(writebackStatus(script(at), run({ gh_state: "running", gh_completed_at: null, reported_at: at }), NOW)?.state).toBe("reported");
  });

  it("行上没落账但 jobs.last_report_at 不早于触发 → reported；早于触发不算这轮", () => {
    expect(writebackStatus(script(NOW - 3400_000), run(), NOW)?.state).toBe("reported");
    expect(writebackStatus(script(NOW - 7200_000), run(), NOW)?.state).toBe("missing");
  });

  it("waiting/running → waiting", () => {
    expect(writebackStatus(script(), run({ gh_state: "waiting", gh_completed_at: null }), NOW)?.state).toBe("waiting");
    expect(writebackStatus(script(), run({ gh_state: "running", gh_completed_at: null }), NOW)?.state).toBe("waiting");
  });

  it("刚结束在 5 分钟宽限内 waiting，超宽限 missing", () => {
    const done = (completedAgo: number) => run({ gh_completed_at: NOW - completedAgo });
    expect(writebackStatus(script(), done(REPORT_GRACE_MS - 1), NOW)?.state).toBe("waiting");
    expect(writebackStatus(script(), done(REPORT_GRACE_MS + 1), NOW)?.state).toBe("missing");
  });

  it("无结束时间（unknown/触发失败/未追踪）按触发后 2 小时宽限", () => {
    const untracked = (state: string | null, ago: number) =>
      run({ gh_state: state, gh_completed_at: null, triggered_at: NOW - ago });
    expect(writebackStatus(script(), untracked("unknown", REPORT_UNTRACKED_GRACE_MS - 1), NOW)?.state).toBe("waiting");
    expect(writebackStatus(script(), untracked("unknown", REPORT_UNTRACKED_GRACE_MS + 1), NOW)?.state).toBe("missing");
    expect(writebackStatus(script(), untracked(null, REPORT_UNTRACKED_GRACE_MS + 1), NOW)?.state).toBe("missing");
  });

  it("落账上线前的运行无回写 → never 不误报；有回写照常 reported", () => {
    const since = NOW - 1800_000;
    expect(writebackStatus(script(), run(), NOW, since)?.state).toBe("never");
    expect(writebackStatus(script(NOW - 3400_000), run({ reported_at: NOW - 3400_000 }), NOW, since)?.state).toBe("reported");
  });
});
