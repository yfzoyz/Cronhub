import { Hono } from "hono";
import { getStatusPage } from "../settings";
import type { Env, MonitorRow } from "../types";

const statusRoutes = new Hono<{ Bindings: Env }>();

const DAY = 24 * 3600 * 1000;
const BEATS = 40;

type StatsRow = {
  monitor_id: number;
  t24: number | null;
  u24: number | null;
  t7: number | null;
  u7: number | null;
  avg_latency_24h: number | null;
};

type BeatRow = {
  monitor_id: number;
  id: number;
  created_at: number;
  status: string;
  http_status: number | null;
  latency_ms: number | null;
};

// 公开状态页数据：只暴露配置选中的启用中监控，地址/错误详情在服务端裁剪
// （心跳保留状态码与耗时供悬停展示，error_message 不出库）。
// 查询合并为 3 条（监控 IN 查询 + 条件聚合 + 窗口函数取每监控前 BEATS 条），
// 不再逐监控发查询；输出字段与顺序与逐监控版本一致。
statusRoutes.get("/:slug", async (c) => {
  const cfg = await getStatusPage(c.env);
  const slug = c.req.param("slug");
  if (!cfg || cfg.enabled !== 1 || cfg.slug !== slug) {
    return c.json({ ok: false, error: "状态页不存在或未开放" }, 404);
  }

  const now = Date.now();
  const ids = [...new Set(cfg.monitor_ids)].slice(0, 20);

  // ① 启用中的选中监控（停用的自动从公开页消失）
  const monitorById = new Map<number, MonitorRow>();
  if (ids.length > 0) {
    const rows = await c.env.DB.prepare(
      `SELECT * FROM monitors WHERE id IN (${ids.map(() => "?").join(",")}) AND enabled=1`,
    )
      .bind(...ids)
      .all<MonitorRow>();
    for (const m of rows.results ?? []) monitorById.set(m.id, m);
  }
  const enabledIds = ids.filter((id) => monitorById.has(id));

  // ②③ 统计与心跳条带（仅对启用中的监控查；无启用监控时跳过）
  const statsById = new Map<number, StatsRow>();
  const beatsById = new Map<number, BeatRow[]>();
  if (enabledIds.length > 0) {
    const placeholders = enabledIds.map(() => "?").join(",");
    const [statsRows, beatRows] = await Promise.all([
      c.env.DB.prepare(
        `SELECT monitor_id,
           SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS t24,
           SUM(CASE WHEN created_at>=? AND status='up' THEN 1 ELSE 0 END) AS u24,
           SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS t7,
           SUM(CASE WHEN created_at>=? AND status='up' THEN 1 ELSE 0 END) AS u7,
           CAST(AVG(CASE WHEN created_at>=? AND status='up' THEN latency_ms END) AS INTEGER) AS avg_latency_24h
         FROM heartbeats
         WHERE monitor_id IN (${placeholders}) AND created_at>=?
         GROUP BY monitor_id`,
      )
        .bind(now - DAY, now - DAY, now - 7 * DAY, now - 7 * DAY, now - DAY, ...enabledIds, now - 7 * DAY)
        .all<StatsRow>(),
      c.env.DB.prepare(
        `SELECT monitor_id, id, created_at, status, http_status, latency_ms FROM (
           SELECT monitor_id, id, created_at, status, http_status, latency_ms,
                  ROW_NUMBER() OVER (PARTITION BY monitor_id ORDER BY created_at DESC, id DESC) AS rn
           FROM heartbeats
           WHERE monitor_id IN (${placeholders})
         ) WHERE rn <= ?`,
      )
        .bind(...enabledIds, BEATS)
        .all<BeatRow>(),
    ]);
    for (const s of statsRows.results ?? []) statsById.set(s.monitor_id, s);
    for (const b of beatRows.results ?? []) {
      const list = beatsById.get(b.monitor_id) ?? [];
      list.push(b);
      beatsById.set(b.monitor_id, list);
    }
    // 窗口按新→旧取前 BEATS 条，输出旧→新（与逐监控版 reverse() 同序）
    for (const list of beatsById.values()) {
      list.sort((a, b) => a.created_at - b.created_at || a.id - b.id);
    }
  }

  const pct = (t: unknown, u: unknown) => (Number(t) > 0 ? Math.round((Number(u) / Number(t)) * 100) : null);
  const monitors = enabledIds.map((id) => {
    const m = monitorById.get(id)!;
    const s = statsById.get(id);
    return {
      id: m.id,
      name: m.name,
      status: m.status,
      uptime_24h: pct(s?.t24, s?.u24),
      uptime_7d: pct(s?.t7, s?.u7),
      avg_latency_24h: s?.avg_latency_24h ?? null,
      beats: (beatsById.get(id) ?? []).map((b) => ({
        created_at: b.created_at,
        status: b.status as "up" | "down",
        http_status: b.http_status,
        latency_ms: b.latency_ms,
      })),
    };
  });

  const down = monitors.filter((m) => m.status === "down").length;
  // 浏览器短缓存，吸收页面 30s 轮询的重复请求
  c.header("Cache-Control", "public, max-age=15");
  return c.json({
    ok: true,
    data: { title: cfg.title, overall: down > 0 ? "down" : "up", monitors },
  });
});

export default statusRoutes;
