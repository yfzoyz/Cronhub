// 调度预览回归：/api/cron/preview 返回的未来触发时间必须按规则步进。
// 线上复现（2026-12-08 02:57，v1.0.4）：新建监控把间隔改成 60 秒后，
// 预览显示约 5 秒一跳。服务端计算本身已验证正确（60 秒固定间隔就是
// 60 秒一跳），此处把计算钉死；真正的根因在前端 ScheduleEditor 的
// 预览请求竞态（旧响应后到覆盖新预览），见 utils/previewSeq 的守卫。
import { describe, expect, it } from "vitest";
import miscRoutes from "./routes/misc";
import { previewRuns } from "./schedule";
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
