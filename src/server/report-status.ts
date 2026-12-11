// 脚本回写状态判定：回写请求本身打到 Cronhub，服务端落账（jobs.last_report_at
// + runs.reported_at/reported_next_run_at，见 routes/report.ts），列表接口再与
// runtrack 追踪的最近一次运行状态对一下就是结论，不用查 GitHub 日志、不用定时器。
import type { Env } from "./types";

/** 运行结束后回写请求的宽限：回写步在 workflow 末尾，正常几秒内就到；
 *  给 5 分钟盖住清理步骤、网络抖动与 runtrack 轮询回填的时间差。 */
export const REPORT_GRACE_MS = 5 * 60_000;
/** 没有结束时间（追踪放弃 unknown / 触发失败 / 未追踪历史行）时以触发时刻起算，
 *  宽限放宽到 2 小时：workflow 本身可能跑很久，不能按 5 分钟误报未回写。 */
export const REPORT_UNTRACKED_GRACE_MS = 2 * 3600_000;

export type WritebackState = "reported" | "waiting" | "missing" | "never";
export type WritebackStatus = { state: WritebackState; reported_at: number | null };

export type LatestRunForReport = {
  triggered_at: number;
  gh_state: string | null;
  gh_completed_at: number | null;
  reported_at: number | null;
};

/** 回写落账功能的上线时刻（迁移 11 的 applied_at）。此前的运行没有落账数据，
 *  不能判「未回写」——否则升级当天所有脚本任务全是假警报。查不到（迁移还没跑）
 *  返回 0，按全程有数据处理。 */
export async function writebackTrackedSince(env: Env): Promise<number> {
  const row = await env.DB.prepare("SELECT applied_at FROM schema_migrations WHERE id=11")
    .first<{ applied_at: number }>();
  return row?.applied_at ?? 0;
}

/**
 * 判定脚本回写任务的回写状态；非 script 任务返回 null（不显示噪音）。
 * - 最近一次运行已有回写（行上落账，或 jobs.last_report_at 不早于该次触发，
 *   盖住手动/外部触发没派发记录可挂的情况）→ reported，哪怕 workflow 还在
 *   收尾（回写步之后还有清理步）也算已回写
 * - 最近一次运行 waiting/running，或刚结束还在宽限内 → waiting
 * - 结束超宽限仍无回写 → missing（下次运行是兜底占位时间）
 * - 从没运行过：有回写记录 → reported；没有 → never
 * - 最近一次运行在落账功能上线前且无回写 → never（无数据，不误报）
 */
export function writebackStatus(
  job: { schedule_json: string; last_report_at: number | null },
  latestRun: LatestRunForReport | null,
  now: number,
  trackedSince = 0,
): WritebackStatus | null {
  let type = "";
  try {
    type = (JSON.parse(job.schedule_json) as { type?: string }).type ?? "";
  } catch { /* 损坏的 schedule_json 按非 script 处理 */ }
  if (type !== "script") return null;

  if (!latestRun) {
    return job.last_report_at
      ? { state: "reported", reported_at: job.last_report_at }
      : { state: "never", reported_at: null };
  }

  const reportedAt = latestRun.reported_at
    ?? (job.last_report_at != null && job.last_report_at >= latestRun.triggered_at
      ? job.last_report_at : null);
  if (reportedAt != null) return { state: "reported", reported_at: reportedAt };

  if (latestRun.triggered_at < trackedSince) return { state: "never", reported_at: null };
  if (latestRun.gh_state === "waiting" || latestRun.gh_state === "running")
    return { state: "waiting", reported_at: null };

  const deadline = latestRun.gh_completed_at != null
    ? latestRun.gh_completed_at + REPORT_GRACE_MS
    : latestRun.triggered_at + REPORT_UNTRACKED_GRACE_MS;
  return { state: now <= deadline ? "waiting" : "missing", reported_at: null };
}
