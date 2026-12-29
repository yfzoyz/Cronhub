/** 数据库预编译语句（node/database.ts 的 Prepared 与测试适配器同形）。 */
export type DbStatement = {
  bind(...params: unknown[]): DbStatement;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(col?: string): Promise<T | null>;
  run(): Promise<{ meta: { changes: number; last_row_id?: number } }>;
};

/** SQLite 数据库（node:sqlite 实现，见 node/database.ts）。 */
export type Database = {
  prepare(sql: string): DbStatement;
  batch(stmts: DbStatement[]): Promise<unknown[]>;
};

/** 静态资源服务（本地文件 + SPA 回退，见 node/assets.ts）。 */
export type Assets = {
  fetch(req: Request): Promise<Response>;
};

/** 进程内限流（见 node/ratelimit.ts）。测试环境可不注入。 */
type RateLimiter = {
  limit(key: { key: string }): Promise<{ success: boolean }>;
};

export type Env = {
  DB: Database;
  ASSETS: Assets;
  ADMIN_PASSWORD: string;
  TOKEN_ENC_KEY: string;
  RATE_LIMITER?: RateLimiter;
  /** 实例标识（域名），通知里标注来源实例；未注入则不显示 */
  INSTANCE_LABEL?: string;
};

export type AccountRow = {
  id: number;
  name: string;
  github_login: string | null;
  token_encrypted: string;
  token_fingerprint: string;
  status: string;
  last_verified_at: number | null;
  created_at: number;
  updated_at: number;
};

export type JobRow = {
  id: number;
  name: string;
  account_id: number;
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
  /** 失败告警开关：1 = 推送 webhook，0 = 静默 */
  notify: number;
  /** 失败通知发送渠道 id 的 JSON 数组；NULL = 全部渠道（仅 notify=1 时有意义） */
  notify_channel_ids: string | null;
  /** 定时调度连续失败计数；成功清零；手动启停时重置 */
  fail_streak: number;
  /** cron 计算时区（IANA 名称）；null = UTC */
  timezone: string | null;
  /** 手动拖动排序（越小越靠前，启用/停用分组内生效） */
  sort_order: number;
  /** 脚本回写任务最近一次回写成功时刻；NULL = 还没回写过 */
  last_report_at: number | null;
  created_at: number;
  updated_at: number;
};

export type MonitorRow = {
  id: number;
  name: string;
  url: string;
  method: "GET" | "HEAD";
  /** 期望状态码：逗号分隔的单码或区间字符串（"200" / "200,204" / "200-299"）；旧行为数字（0 = 任意 2xx） */
  expected_status: number | string;
  /** 响应体包含判定子串；NULL = 不检查（仅 GET 有意义） */
  keyword: string | null;
  /** 自定义请求头 JSON 对象；NULL = 仅默认头 */
  headers_json: string | null;
  timeout_ms: number;
  interval_seconds: number;
  /** 探测调度规则（cron / interval JSON）；NULL = 回落到 interval_seconds（旧监控迁移前） */
  schedule_json: string | null;
  enabled: number;
  /** 状态变化推送开关：1 = 推送，0 = 静默 */
  notify: number;
  /** 状态变化通知渠道 id 的 JSON 数组；NULL = 全部渠道（仅 notify=1 时有意义） */
  notify_channel_ids: string | null;
  /** 连续失败 N 次才判 down（防抖） */
  fail_threshold: number;
  /** down / up 状态转换时联动触发的任务；NULL = 不联动 */
  on_down_job_id: number | null;
  on_up_job_id: number | null;
  /** down / up 状态转换时 GET 访问一次的外部触发 URL；NULL = 不触发 */
  on_down_url: string | null;
  on_up_url: string | null;
  /** 暂停时段（本地时钟 HH:MM），NULL = 不暂停；窗口内跳过探测 */
  pause_start: string | null;
  pause_end: string | null;
  /** 暂停时段生效时区（IANA 名称，NULL = UTC） */
  timezone: string | null;
  /** 手动拖动排序（越小越靠前，启用/停用分组内生效） */
  sort_order: number;
  /** 运行状态（调度器维护）：pending=尚未探测 / up / down */
  status: "pending" | "up" | "down";
  /** 连续失败计数；成功清零；手动启停时重置 */
  fail_streak: number;
  last_latency_ms: number | null;
  next_run_at: number;
  last_run_at: number | null;
  created_at: number;
  updated_at: number;
};

export type ApiTokenRow = {
  id: number;
  name: string;
  /** 明文令牌的 SHA-256 十六进制哈希；校验按哈希查库，库泄露也还原不出明文 */
  token_hash: string;
  /** 明文前 10 字符（chb_ 前缀 + 6 位随机字符），列表脱敏展示用 */
  token_prefix: string;
  /** 最近一次通过该令牌成功调用 POST /api/report 的时间 */
  last_used_at: number | null;
  created_at: number;
  updated_at: number;
};
