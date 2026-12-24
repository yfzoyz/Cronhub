import type { PointerEvent } from "react";

/** 手动拖动排序：任务/监控卡片与列表行共用的拖拽 props（Pointer 手柄发起，整行/整卡为落点） */
export type DragProps = {
  dragging: boolean;
  dragOver: boolean;
  onHandlePointerDown: (e: PointerEvent) => void;
};

export type Account = {
  id: number;
  name: string;
  github_login: string | null;
  token_fingerprint: string;
  status: string;
  last_verified_at: number | null;
};

/** 通知渠道（Webhook 目标），在「账户 → 通知设置」里管理 */
export type Channel = {
  id: number;
  name: string;
  type: "wecom" | "feishu" | "dingtalk" | "telegram" | "bark" | "pushplus" | "serverchan" | "pushme" | "gotify" | "ntfy" | "generic";
  url: string;
};

/** API 令牌（脚本回写用），在「账户 → API 令牌」里管理 */
export type ApiToken = {
  id: number;
  name: string;
  /** 明文前 10 字符（chb_ 前缀 + 6 位随机字符），列表脱敏展示 */
  token_prefix: string;
  /** 最近一次通过该令牌成功触发调度的时间；从未使用为 null */
  last_used_at: number | null;
  created_at: number;
};

/** 渠道类型的中文标签（表单多选列表与渠道管理共用） */
export const CHANNEL_TYPE_LABEL: Record<Channel["type"], string> = {
  wecom: "企业微信",
  feishu: "飞书",
  dingtalk: "钉钉",
  telegram: "Telegram",
  bark: "Bark",
  pushplus: "PushPlus",
  serverchan: "Server酱",
  pushme: "PushMe",
  gotify: "Gotify",
  ntfy: "ntfy",
  generic: "通用 JSON",
};

export type Schedule = {
  type: "cron" | "interval" | "script" | "manual";
  expr?: string;
  /** cron 随机间隔（分钟）：基准时刻前后 N 分钟内随机触发，0/缺省 = 不随机 */
  jitter_minutes?: number;
  mode?: "fixed" | "random";
  value?: number;
  min?: number;
  max?: number;
  unit?: "m" | "h" | "d" | "s";
  /** 脚本回写类型：回写缺失时的兜底间隔（小时） */
  fallback_hours?: number;
};

export type Job = {
  id: number;
  name: string;
  account_id: number;
  account_name: string | null;
  repo: string;
  trigger_type: "workflow_dispatch" | "repository_dispatch";
  workflow_id: string | null;
  event_type: string | null;
  ref: string | null;
  inputs_json: string | null;
  schedule_json: string;
  enabled: number;
  next_run_at: number;
  last_run_at: number | null;
  /** 失败告警推送开关：1 = 推送，0 = 静默 */
  notify: number;
  /** 失败通知渠道 id 的 JSON 数组；null = 全部渠道（仅 notify=1 时有意义） */
  notify_channel_ids: string | null;
  /** 定时调度连续失败次数；> 0 且停用即为「已自动暂停」 */
  fail_streak: number;
  /** cron 计算时区（IANA 名称）；null/空 = UTC */
  timezone: string | null;
  /** 手动拖动排序（越小越靠前，启用/停用分组内生效） */
  sort_order: number;
  /** 脚本回写任务最近一次回写成功时刻；null = 还没回写过 */
  last_report_at: number | null;
  /** 回写状态（服务端现算，仅脚本回写任务有；其余为 null） */
  writeback: { state: "reported" | "waiting" | "missing" | "never"; reported_at: number | null } | null;
};

export type Run = {
  id: number;
  job_id: number;
  job_name?: string | null;
  triggered_at: number;
  source: "schedule" | "manual" | "monitor";
  status: "success" | "failed";
  http_status: number | null;
  error_message: string | null;
  /** workflow 真实结果追踪（runtrack 轮询回填；触发失败的行恒为 null） */
  gh_state: "waiting" | "running" | "done" | "unknown" | null;
  gh_conclusion: string | null;
  gh_run_url: string | null;
  /** 脚本回写落账：该轮回写时刻与回写的下次运行时间；null = 这轮没回写 */
  reported_at: number | null;
  reported_next_run_at: number | null;
  /** 所属任务的调度类型（运行记录页判断是否标回写状态） */
  job_schedule_type?: string | null;
};

/** 运行记录来源标签（定时 / 手动 / 监控联动触发） */
export const SOURCE_LABEL: Record<Run["source"], string> = {
  schedule: "定时",
  manual: "手动",
  monitor: "联动",
};

/**
 * 来源展示文案：脚本回写任务由调度器按回写时间派发，标「回写」不标「定时」
 * （它的节奏是脚本回写的，不是固定定时规则）；手动/联动触发照旧。
 */
export function sourceLabel(r: Pick<Run, "source" | "job_schedule_type">): string {
  if (r.source === "schedule" && r.job_schedule_type === "script") return "回写";
  return SOURCE_LABEL[r.source] ?? "定时";
}

export type Monitor = {
  id: number;
  name: string;
  url: string;
  method: "GET" | "HEAD";
  /** 期望状态码：逗号分隔的单码或区间，默认 "200-299" */
  expected_status: string;
  keyword: string | null;
  headers_json: string | null;
  timeout_ms: number;
  interval_seconds: number;
  /** 探测调度规则（cron / interval JSON）；NULL = 回落到 interval_seconds */
  schedule_json: string | null;
  enabled: number;
  notify: number;
  notify_channel_ids: string | null;
  fail_threshold: number;
  on_down_job_id: number | null;
  on_up_job_id: number | null;
  /** 状态切换时 GET 访问的外部触发 URL；NULL = 不触发 */
  on_down_url: string | null;
  on_up_url: string | null;
  /** 暂停时段（本地时钟 HH:MM），NULL = 不暂停；窗口内跳过探测 */
  pause_start: string | null;
  pause_end: string | null;
  /** 暂停时段生效时区（IANA 名称，NULL = UTC） */
  timezone: string | null;
  on_down_job_name: string | null;
  on_up_job_name: string | null;
  /** 手动拖动排序（越小越靠前，启用/停用分组内生效） */
  sort_order: number;
  /** 调度器维护的运行状态 */
  status: "pending" | "up" | "down";
  fail_streak: number;
  next_run_at: number;
  last_run_at: number | null;
  avg_latency_24h: number | null;
  /** 在线率（0-100 整数）；窗口内无数据为 null */
  uptime_24h: number | null;
  uptime_7d: number | null;
};

export type Heartbeat = {
  id: number;
  created_at: number;
  status: "up" | "down";
  http_status: number | null;
  latency_ms: number | null;
  error_message: string | null;
};

export type MonitorStats = {
  uptime_24h: number | null;
  uptime_7d: number | null;
  uptime_30d: number | null;
  avg_latency_24h: number | null;
  max_latency_24h: number | null;
};

/** 手动探测接口的返回（probeAndRecord 的 outcome） */
export type ProbeOutcome = {
  result: {
    status: "up" | "down";
    http_status: number | null;
    latency_ms: number;
    error: string | null;
  };
  linkJobName: string | null;
  linkError: string | null;
  /** URL 触发的脱敏展示名（成功时；不含 query） */
  linkUrlLabel: string | null;
  linkUrlError: string | null;
};

export type Stats = {
  accounts: number;
  total_jobs: number;
  enabled_jobs: number;
  total_monitors: number;
  /** 启用中且当前判定为 down 的监控数 */
  down_monitors: number;
  today_runs: number;
  failed_24h: number;
  /** 近 24h workflow 真实失败数（触发成功但 conclusion ≠ success） */
  gh_failed_24h: number;
  /** 近 7 天已有结论的 workflow 执行数（成功率卡的样本量） */
  gh_done_7d: number;
  /** 近 7 天 workflow 成功率（0-100 整数）；暂无已有结论的 run 为 null */
  success_rate_7d: number | null;
  /** 调度器最近一轮活动时间；从未运行过为 null */
  scheduler_last_run_at: number | null;
};

/** 公开状态页配置（管理端读写，单页） */
export type StatusPageConfig = {
  enabled: number;
  slug: string;
  title: string;
  monitor_ids: number[];
};

/** 公开状态页数据（访客视角；服务端已裁剪——无地址/错误详情/延迟明细） */
export type StatusPageData = {
  title: string;
  monitors: Array<{
    id: number;
    name: string;
    status: "up" | "down" | "pending";
    uptime_24h: number | null;
    uptime_7d: number | null;
    avg_latency_24h: number | null;
    beats: Array<{ created_at: number; status: "up" | "down"; http_status: number | null; latency_ms: number | null }>;
  }>;
};
