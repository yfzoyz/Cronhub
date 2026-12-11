// 数据库轻量迁移：schema.sql 只负责新建库（CREATE TABLE IF NOT EXISTS 全量建表），
// 已有库的结构变更走这里的有序迁移列表，fetch 与 scheduled 入口各自先调
// ensureMigrated。进程内缓存检查结果，冷启动只多一条 SELECT。
import type { Env } from "./types";

type Migration = { id: number; name: string; statements: string[] };

// 迁移一旦发布不可修改：只允许在数组末尾追加新条目（id 递增）。
// 注意 ADD COLUMN 类语句对「用新版 schema.sql 新建的库」会报 duplicate
// column，execMigration 会按已生效处理（见该函数内注释）。
const MIGRATIONS: Migration[] = [
  {
    // 覆盖旧方案 1+2 两条迁移的合并版（发布前收敛为一条，避免无意义的版本分层）。
    // 若本地开发库在会话期间应用过中间版本（schema_migrations 里有旧 id 记录），
    // 直接重置本地库（删 ./cronhub.db 后重跑），不要为此追加新迁移。
    id: 1,
    name: "notify-fail-streak-timezone-channels",
    statements: [
      // 任务级失败通知开关（默认关闭）与连续失败计数（自动停用依据）
      "ALTER TABLE jobs ADD COLUMN notify INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE jobs ADD COLUMN fail_streak INTEGER NOT NULL DEFAULT 0",
      // cron 计算时区（NULL=UTC）与失败通知渠道多选（JSON 数组，NULL=全部渠道）
      "ALTER TABLE jobs ADD COLUMN timezone TEXT",
      "ALTER TABLE jobs ADD COLUMN notify_channel_ids TEXT",
      // 通知渠道表：任务失败等事件推送的 Webhook 目标，可配置多个
      `CREATE TABLE IF NOT EXISTS notify_channels (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        url TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      // 旧的单一 notify_config 自动迁移成「默认渠道」，阈值拆到独立设置键
      `INSERT INTO settings (key, value)
       SELECT 'notify_auto_pause_threshold', COALESCE(json_extract(value, '$.auto_pause_threshold'), '0')
       FROM settings WHERE key = 'notify_config'`,
      `INSERT INTO notify_channels (name, type, url, created_at, updated_at)
       SELECT '默认渠道', json_extract(value, '$.type'), json_extract(value, '$.url'),
              strftime('%s','now') * 1000, strftime('%s','now') * 1000
       FROM settings WHERE key = 'notify_config' AND json_extract(value, '$.url') IS NOT NULL`,
      "DELETE FROM settings WHERE key = 'notify_config'",
    ],
  },
  {
    // GitHub workflow 真实执行结果追踪：dispatch API 只返回 204，workflow 是否
    // 跑完、成败与否由 runtrack 轮询器（src/server/runtrack.ts）回填这几列。
    // 语义见 schema.sql runs 表注释。
    id: 2,
    name: "gh-run-tracking",
    statements: [
      "ALTER TABLE runs ADD COLUMN gh_run_id INTEGER",
      "ALTER TABLE runs ADD COLUMN gh_state TEXT CHECK (gh_state IN ('waiting','running','done','unknown'))",
      "ALTER TABLE runs ADD COLUMN gh_conclusion TEXT",
      "ALTER TABLE runs ADD COLUMN gh_run_url TEXT",
      "ALTER TABLE runs ADD COLUMN gh_completed_at INTEGER",
      // 轮询器每轮查 waiting/running 的待追踪行；不带 job_id，走 (gh_state, triggered_at)
      `CREATE INDEX IF NOT EXISTS idx_runs_gh_pending ON runs(gh_state, triggered_at)`,
    ],
  },
  {
    // HTTP 心跳监控（src/server/monitor.ts）：monitors 定义与运行状态、heartbeats
    // 每次探测记录。字段语义详见 schema.sql 同名表的注释。
    id: 3,
    name: "heartbeat-monitors",
    statements: [
      `CREATE TABLE IF NOT EXISTS monitors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        url TEXT NOT NULL,
        method TEXT NOT NULL DEFAULT 'GET' CHECK (method IN ('GET','HEAD')),
        expected_status INTEGER NOT NULL DEFAULT 0,
        keyword TEXT,
        headers_json TEXT,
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
      )`,
      `CREATE INDEX IF NOT EXISTS idx_monitors_due ON monitors(enabled, next_run_at)`,
      `CREATE TABLE IF NOT EXISTS heartbeats (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        monitor_id INTEGER NOT NULL REFERENCES monitors(id),
        created_at INTEGER NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('up','down')),
        http_status INTEGER,
        latency_ms INTEGER,
        error_message TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS idx_heartbeats_monitor ON heartbeats(monitor_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_heartbeats_time ON heartbeats(created_at)`,
    ],
  },
  {
    // 监控暂停时段：窗口内跳过探测（不产生心跳/告警/联动）。
    // pause_start/pause_end 为本地时钟 HH:MM 字符串，可跨天；timezone 为其生效时区。
    id: 4,
    name: "monitor-pause-window",
    statements: [
      "ALTER TABLE monitors ADD COLUMN pause_start TEXT",
      "ALTER TABLE monitors ADD COLUMN pause_end TEXT",
      "ALTER TABLE monitors ADD COLUMN timezone TEXT",
    ],
  },
  {
    // 脚本回写的 API 令牌：管理后台创建，库存 SHA-256 哈希（不可逆），
    // 明文仅创建响应返回一次。字段语义见 schema.sql api_tokens 表注释。
    id: 5,
    name: "api-tokens",
    statements: [
      `CREATE TABLE IF NOT EXISTS api_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        token_prefix TEXT NOT NULL,
        last_used_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
    ],
  },
  {
    // 监控状态切换时 GET 访问外部触发 URL（与联动任务并行，互不影响）。
    id: 6,
    name: "monitor-link-urls",
    statements: [
      "ALTER TABLE monitors ADD COLUMN on_down_url TEXT",
      "ALTER TABLE monitors ADD COLUMN on_up_url TEXT",
    ],
  },
  {
    // 监控日历式调度：schedule_json（cron / interval，与任务共用 schedule.ts
    // 规则；script 不支持）。timezone 列已存在（id 4 暂停时段），直接复用为
    // cron 生效时区。回填：现有监控按 interval_seconds 生成等价固定间隔
    // （单位 s），探测节律与之前完全一致。
    id: 7,
    name: "monitor-schedule-json",
    statements: [
      "ALTER TABLE monitors ADD COLUMN schedule_json TEXT",
      "UPDATE monitors SET schedule_json = json_object('type','interval','mode','fixed','value', interval_seconds, 'unit','s') WHERE schedule_json IS NULL",
    ],
  },
  {
    // 心跳索引补 id 列：旧索引 (monitor_id, created_at DESC) 不能完全满足
    // ORDER BY created_at DESC, id DESC，逐监控取最新 N 条与 last_status 仍需
    // 排序（created_at 相同毫秒的行按 id 排），/beats 的 ROW_NUMBER() 全表
    // 扫描更是指望不上它。新索引 (monitor_id, created_at DESC, id DESC) 让
    // 这两类查询走索引查找只读 N 行。旧索引与新索引同名，CREATE IF NOT
    // EXISTS 不会重建，必须先 DROP 再建。
    id: 8,
    name: "heartbeats-monitor-index-id",
    statements: [
      "DROP INDEX IF EXISTS idx_heartbeats_monitor",
      `CREATE INDEX IF NOT EXISTS idx_heartbeats_monitor ON heartbeats(monitor_id, created_at DESC, id DESC)`,
    ],
  },
  {
    // 监控手动拖动排序：sort_order 越小越靠前（启用/停用分组内生效）。
    // 存量按原顺序（id 倒序）回填为 -id，升级后排列与之前一致。
    id: 9,
    name: "monitor-sort-order",
    statements: [
      "ALTER TABLE monitors ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0",
      "UPDATE monitors SET sort_order = -id",
    ],
  },
  {
    // 定时任务手动拖动排序：与监控同口径，存量按原顺序（id 倒序）回填。
    id: 10,
    name: "job-sort-order",
    statements: [
      "ALTER TABLE jobs ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0",
      "UPDATE jobs SET sort_order = -id",
    ],
  },
  {
    // 脚本回写落账：/api/report 成功时记回写时刻（jobs 最近一次 + runs 该轮
    // 回写时刻与回写的下次运行时间），任务列表据此现算已回写/等待/未回写
    // （见 report-status.ts）。列均可空，旧备份恢复后迁移补列即可；本迁移的
    // applied_at 同时作「落账功能上线时刻」，此前的运行不判未回写。
    id: 11,
    name: "script-writeback-ledger",
    statements: [
      "ALTER TABLE jobs ADD COLUMN last_report_at INTEGER",
      "ALTER TABLE runs ADD COLUMN reported_at INTEGER",
      "ALTER TABLE runs ADD COLUMN reported_next_run_at INTEGER",
    ],
  },
];

let migrated = false;
let migrating: Promise<void> | null = null;

export function _resetMigrated(): void {
  migrated = false;
  migrating = null;
}

export async function ensureMigrated(env: Env): Promise<void> {
  if (migrated) return;
  // 冷启动并发合并：首批请求共用同一次迁移，不重复查库/撞唯一约束
  if (!migrating) {
    migrating = runMigrations(env).catch((e) => {
      migrating = null; // 失败清掉，下次请求重试
      throw e;
    });
  }
  return migrating;
}

async function runMigrations(env: Env): Promise<void> {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)",
  ).run();
  const applied = await env.DB.prepare("SELECT id FROM schema_migrations").all<{ id: number }>();
  const appliedIds = new Set((applied.results ?? []).map((r) => r.id));
  for (const m of MIGRATIONS) {
    if (appliedIds.has(m.id)) continue;
    await execMigration(env, m);
  }
  migrated = true;
}

async function execMigration(env: Env, m: Migration): Promise<void> {
  // 不用 batch 做整段事务：并发冷启动时，后到的一方会撞上
  // duplicate column，batch 会整体失败重试再失败。逐条执行并容忍
  // 「列已存在」类错误（新库经 schema.sql 建表后同样触发），迁移行用
  // INSERT OR IGNORE 防并发重复写入。
  for (const sql of m.statements) {
    try {
      await env.DB.prepare(sql).run();
    } catch (e) {
      const msg = (e as Error).message ?? "";
      if (!/duplicate column|already exists/i.test(msg)) throw e;
    }
  }
  await env.DB.prepare(
    "INSERT OR IGNORE INTO schema_migrations (id, name, applied_at) VALUES (?,?,?)",
  )
    .bind(m.id, m.name, Date.now())
    .run();
}
