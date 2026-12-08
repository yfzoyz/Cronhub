// D1 轻量迁移：schema.sql 只负责新建库（CREATE TABLE IF NOT EXISTS 全量建表），
// 已有库的结构变更走这里的有序迁移列表，fetch 与 scheduled 入口各自先调
// ensureMigrated。isolate 内缓存检查结果，冷启动只多一条 SELECT。
import type { Env } from "./types";

type Migration = { id: number; name: string; statements: string[] };

// 迁移一旦发布不可修改：只允许在数组末尾追加新条目（id 递增）。
// 注意 ADD COLUMN 类语句对「用新版 schema.sql 新建的库」会报 duplicate
// column，execMigration 会按已生效处理（见该函数内注释）。
const MIGRATIONS: Migration[] = [
  {
    // 覆盖旧方案 1+2 两条迁移的合并版（发布前收敛为一条，避免无意义的版本分层）。
    // 若本地开发库在会话期间应用过中间版本（schema_migrations 里有旧 id 记录），
    // 直接重置本地库（删 .wrangler/state 后 npm run db:local），不要为此追加新迁移。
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
    // 外部触发调度器的 API 令牌：管理后台创建，库存 SHA-256 哈希（不可逆），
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
    // 热查询索引补 id 列：旧索引 (monitor_id, created_at DESC) /
    // (job_id, triggered_at DESC) 不能完全满足 ORDER BY ... DESC, id DESC，
    // 逐监控/逐任务取最新 N 条仍需排序，/beats 与 latest-by-job 的
    // ROW_NUMBER() 全表扫描更是指望不上它（曾烧完 D1 每日读额度）。
    // 新索引让这两类查询走索引查找只读 N 行；runs 另补状态筛选索引，
    // runtrack 待追踪索引对齐 (gh_state, status, triggered_at)。
    // 旧索引同名，CREATE IF NOT EXISTS 不会重建，必须先 DROP 再建。
    id: 8,
    name: "hot-query-indexes",
    statements: [
      "DROP INDEX IF EXISTS idx_heartbeats_monitor",
      `CREATE INDEX IF NOT EXISTS idx_heartbeats_monitor ON heartbeats(monitor_id, created_at DESC, id DESC)`,
      "DROP INDEX IF EXISTS idx_runs_job",
      `CREATE INDEX IF NOT EXISTS idx_runs_job ON runs(job_id, triggered_at DESC, id DESC)`,
      "DROP INDEX IF EXISTS idx_runs_time",
      `CREATE INDEX IF NOT EXISTS idx_runs_time ON runs(triggered_at DESC, id DESC)`,
      "DROP INDEX IF EXISTS idx_runs_gh_pending",
      `CREATE INDEX IF NOT EXISTS idx_runs_gh_pending ON runs(gh_state, status, triggered_at DESC, id DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_runs_status_time ON runs(status, triggered_at DESC, id DESC)`,
    ],
  },
  {
    // 心跳小时预聚合：统计查询改扫 heartbeat_hourly 小时汇总行，
    // 消耗只随监控数量增长，不再随心跳条数放大（监控加多了也不烧读额度）。
    // 触发器随 heartbeats 增删自动维护汇总，清空/清理/删监控都自动同步；
    // 回填用 ON CONFLICT 覆盖重算，重复执行幂等。
    id: 9,
    name: "heartbeat-hourly-rollup",
    statements: [
      `CREATE TABLE IF NOT EXISTS heartbeat_hourly (
        monitor_id INTEGER NOT NULL,
        hour_start INTEGER NOT NULL,
        total INTEGER NOT NULL DEFAULT 0,
        up INTEGER NOT NULL DEFAULT 0,
        latency_sum INTEGER NOT NULL DEFAULT 0,
        latency_count INTEGER NOT NULL DEFAULT 0,
        max_latency INTEGER,
        PRIMARY KEY (monitor_id, hour_start)
      )`,
      `INSERT INTO heartbeat_hourly (monitor_id, hour_start, total, up, latency_sum, latency_count, max_latency)
       SELECT monitor_id,
              (created_at / 3600000) * 3600000,
              COUNT(*),
              SUM(CASE WHEN status = 'up' THEN 1 ELSE 0 END),
              COALESCE(SUM(CASE WHEN status = 'up' THEN latency_ms END), 0),
              COUNT(CASE WHEN status = 'up' THEN latency_ms END),
              MAX(CASE WHEN status = 'up' THEN latency_ms END)
       FROM heartbeats
       GROUP BY monitor_id, (created_at / 3600000) * 3600000
       ON CONFLICT(monitor_id, hour_start) DO UPDATE SET
         total = excluded.total,
         up = excluded.up,
         latency_sum = excluded.latency_sum,
         latency_count = excluded.latency_count,
         max_latency = excluded.max_latency`,
      `CREATE TRIGGER IF NOT EXISTS trg_heartbeats_hourly_insert
       AFTER INSERT ON heartbeats
       BEGIN
         INSERT INTO heartbeat_hourly (monitor_id, hour_start, total, up, latency_sum, latency_count, max_latency)
         VALUES (
           NEW.monitor_id,
           (NEW.created_at / 3600000) * 3600000,
           1,
           CASE WHEN NEW.status = 'up' THEN 1 ELSE 0 END,
           CASE WHEN NEW.status = 'up' AND NEW.latency_ms IS NOT NULL THEN NEW.latency_ms ELSE 0 END,
           CASE WHEN NEW.status = 'up' AND NEW.latency_ms IS NOT NULL THEN 1 ELSE 0 END,
           CASE WHEN NEW.status = 'up' THEN NEW.latency_ms ELSE NULL END
         )
         ON CONFLICT(monitor_id, hour_start) DO UPDATE SET
           total = total + 1,
           up = up + excluded.up,
           latency_sum = latency_sum + excluded.latency_sum,
           latency_count = latency_count + excluded.latency_count,
           max_latency = CASE
             WHEN excluded.max_latency IS NULL THEN max_latency
             WHEN max_latency IS NULL OR excluded.max_latency > max_latency THEN excluded.max_latency
             ELSE max_latency
           END;
       END`,
      `CREATE TRIGGER IF NOT EXISTS trg_heartbeats_hourly_delete
       AFTER DELETE ON heartbeats
       BEGIN
         UPDATE heartbeat_hourly SET
           total = total - 1,
           up = up - CASE WHEN OLD.status = 'up' THEN 1 ELSE 0 END,
           latency_sum = latency_sum - CASE WHEN OLD.status = 'up' AND OLD.latency_ms IS NOT NULL THEN OLD.latency_ms ELSE 0 END,
           latency_count = latency_count - CASE WHEN OLD.status = 'up' AND OLD.latency_ms IS NOT NULL THEN 1 ELSE 0 END,
           max_latency = (
             SELECT MAX(latency_ms) FROM heartbeats
             WHERE monitor_id = OLD.monitor_id AND status = 'up'
               AND created_at >= (OLD.created_at / 3600000) * 3600000
               AND created_at < (OLD.created_at / 3600000) * 3600000 + 3600000
           )
         WHERE monitor_id = OLD.monitor_id
           AND hour_start = (OLD.created_at / 3600000) * 3600000;
         DELETE FROM heartbeat_hourly
         WHERE monitor_id = OLD.monitor_id
           AND hour_start = (OLD.created_at / 3600000) * 3600000
           AND total <= 0;
       END`,
    ],
  },
  {
    // 公开状态页功能删除：清掉存量配置行，接口与页面已随代码移除。
    id: 10,
    name: "remove-status-page",
    statements: ["DELETE FROM settings WHERE key = 'status_page'"],
  },
];

let migrated = false;

export function _resetMigrated(): void {
  migrated = false;
}

export async function ensureMigrated(env: Env): Promise<void> {
  if (migrated) return;
  // 先读后建：表已存在时冷启动只多一条 SELECT，不再每冷 isolate 发一条
  // CREATE TABLE IF NOT EXISTS（写语句）。表不存在才建（全新库）。
  let applied: { results?: Array<{ id: number }> };
  try {
    applied = await env.DB.prepare("SELECT id FROM schema_migrations").all<{ id: number }>();
  } catch (e) {
    if (!/no such table/i.test((e as Error).message ?? "")) throw e;
    await env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)",
    ).run();
    applied = { results: [] };
  }
  const appliedIds = new Set((applied.results ?? []).map((r) => r.id));
  for (const m of MIGRATIONS) {
    if (appliedIds.has(m.id)) continue;
    await execMigration(env, m);
  }
  migrated = true;
}

async function execMigration(env: Env, m: Migration): Promise<void> {
  // 不用 batch 做整段事务：多 isolate 并发冷启动时，后到的一方会撞上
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
