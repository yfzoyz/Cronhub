// 调度预览回归：/api/cron/preview 返回的未来触发时间必须按规则步进。
// 线上复现（2026-12-08 02:57，v1.0.4）：新建监控把间隔改成 60 秒后，
// 预览显示约 5 秒一跳。服务端计算本身已验证正确（60 秒固定间隔就是
// 60 秒一跳），此处把计算钉死；真正的根因在前端 ScheduleEditor 的
// 预览请求竞态（旧响应后到覆盖新预览），见 utils/previewSeq 的守卫。
import { describe, expect, it } from "vitest";
import miscRoutes from "./routes/misc";
import { computeNextRun, previewRuns, validateSchedule } from "./schedule";
import { freshDb, makeEnv } from "./test-db";

describe("previewRuns", () => {
  it("60 秒固定间隔：预览 60 秒一跳", () => {
    const times = previewRuns({ type: "interval", mode: "fixed", value: 60, unit: "s" }, 5);
    expect(times).toHaveLength(5);
    for (let i = 1; i < times.length; i++) {
      expect(times[i] - times[i - 1]).toBe(60_000);
    }
  });

  it("5 分钟固定间隔：预览 5 分钟一跳", () => {
    const times = previewRuns({ type: "interval", mode: "fixed", value: 5, unit: "m" }, 5);
    expect(times).toHaveLength(5);
    for (let i = 1; i < times.length; i++) {
      expect(times[i] - times[i - 1]).toBe(300_000);
    }
  });

  it("cron 表达式：每天 03:30（UTC），5 个未来时间严格递增", () => {
    const now = Date.now();
    const times = previewRuns({ type: "cron", expr: "30 3 * * *" }, 5);
    expect(times).toHaveLength(5);
    for (let i = 0; i < times.length; i++) {
      expect(times[i]).toBeGreaterThan(now);
      const d = new Date(times[i]);
      expect(d.getUTCHours()).toBe(3);
      expect(d.getUTCMinutes()).toBe(30);
      if (i > 0) expect(times[i]).toBeGreaterThan(times[i - 1]);
    }
  });

  it("cron 随机间隔：基准时刻前后 N 分钟内随机，不重复、不漂移", () => {
    const rule = { type: "cron", expr: "30 3 * * *", jitter_minutes: 30 } as const;
    const before = Date.UTC(2026, 0, 1, 0, 0, 0);
    // 窗口外抽取：rand=0 → 基准-30 分，rand=0.5 → 基准本身，rand→1 → 基准+30 分内
    expect(computeNextRun(rule, before, () => 0)).toBe(Date.UTC(2026, 0, 1, 3, 0, 0));
    expect(computeNextRun(rule, before, () => 0.5)).toBe(Date.UTC(2026, 0, 1, 3, 30, 0));
    expect(computeNextRun(rule, before, () => 0.999999)).toBeLessThan(Date.UTC(2026, 0, 1, 4, 0, 0));
    // 已在窗口内（03:20，窗口 03:00~04:00）：抽取截到现在之后，不落过去
    const inWindow = computeNextRun(rule, Date.UTC(2026, 0, 1, 3, 20, 0), () => 0);
    expect(inWindow).toBeGreaterThan(Date.UTC(2026, 0, 1, 3, 20, 0));
    expect(inWindow).toBeLessThanOrEqual(Date.UTC(2026, 0, 1, 4, 0, 0));
    // 推进口径：本次提前到 03:00 触发，下一轮必须是次日窗口，不能把
    // 当天 03:30 基准再抽一次重复触发
    expect(computeNextRun(rule, Date.UTC(2026, 0, 1, 3, 0, 0), () => 0, undefined, { fromActual: true }))
      .toBe(Date.UTC(2026, 0, 2, 3, 0, 0));
    expect(computeNextRun(rule, Date.UTC(2026, 0, 1, 3, 59, 0), () => 0.5, undefined, { fromActual: true }))
      .toBe(Date.UTC(2026, 0, 2, 3, 30, 0));
    // 无 jitter 的旧规则行为不变
    expect(computeNextRun({ type: "cron", expr: "30 3 * * *" }, before, () => 0.5))
      .toBe(Date.UTC(2026, 0, 1, 3, 30, 0));
  });

  it("cron 随机间隔校验：0 不入库，非法值拒绝", () => {
    expect(validateSchedule({ type: "cron", expr: "30 3 * * *", jitter_minutes: 0 }))
      .toEqual({ ok: true, rule: { type: "cron", expr: "30 3 * * *" } });
    expect(validateSchedule({ type: "cron", expr: "30 3 * * *", jitter_minutes: 30 }))
      .toEqual({ ok: true, rule: { type: "cron", expr: "30 3 * * *", jitter_minutes: 30 } });
    for (const bad of [-1, 1.5, 1441, "x"]) {
      expect(validateSchedule({ type: "cron", expr: "30 3 * * *", jitter_minutes: bad }).ok).toBe(false);
    }
  });

  it("随机间隔：步长落在 [min, max] 内", () => {
    const times = previewRuns({ type: "interval", mode: "random", min: 30, max: 90, unit: "s" }, 5);
    expect(times).toHaveLength(5);
    for (let i = 1; i < times.length; i++) {
      const step = times[i] - times[i - 1];
      expect(step).toBeGreaterThanOrEqual(30_000);
      expect(step).toBeLessThanOrEqual(90_000);
    }
  });
});

describe("GET /cron/preview", () => {
  it("60 秒固定间隔：接口返回 60 秒一跳", async () => {
    const env = makeEnv(freshDb());
    const rule = encodeURIComponent(JSON.stringify({ type: "interval", mode: "fixed", value: 60, unit: "s" }));
    const res = await miscRoutes.request(`/cron/preview?rule=${rule}`, {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { times: number[] } };
    expect(body.ok).toBe(true);
    expect(body.data.times).toHaveLength(5);
    for (let i = 1; i < body.data.times.length; i++) {
      expect(body.data.times[i] - body.data.times[i - 1]).toBe(60_000);
    }
  });

  it("非法规则报 400", async () => {
    const env = makeEnv(freshDb());
    const rule = encodeURIComponent(JSON.stringify({ type: "interval", mode: "fixed", value: 0, unit: "s" }));
    const res = await miscRoutes.request(`/cron/preview?rule=${rule}`, {}, env);
    expect(res.status).toBe(400);
  });
});
