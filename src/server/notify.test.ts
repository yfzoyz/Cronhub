// 通知渠道选择与收尾发送：scheduler / monitor / runtrack 三处原先各写一份，
// 现共用 notify.ts 的 notifyTargets / sendNotifications。
import { describe, expect, it } from "vitest";
import {
  buildNotifyRequest,
  notifyAccountInvalid,
  notifyBackupFailed,
  notifyJobAutoPaused,
  notifyJobFailed,
  notifyWorkflowFailed,
  notifyLinkUrlFailed,
  notifyMonitorDown,
  notifyMonitorUp,
  notifyTargets,
  sendNotifications,
  type ChannelRow,
} from "./notify";

const ch = (id: number): ChannelRow => ({
  id,
  name: `C${id}`,
  type: "generic",
  url: "https://example.com/hook",
  created_at: 0,
  updated_at: 0,
});

describe("notifyTargets", () => {
  const all = [ch(1), ch(2), ch(3)];
  it("notify=0 关闭", () => {
    expect(notifyTargets({ notify: 0, notify_channel_ids: null }, all)).toEqual([]);
    expect(notifyTargets({ notify: 0, notify_channel_ids: "[1]" }, all)).toEqual([]);
  });
  it("channel_ids 为 NULL/空数组/损坏 JSON = 全部渠道", () => {
    expect(notifyTargets({ notify: 1, notify_channel_ids: null }, all)).toEqual(all);
    expect(notifyTargets({ notify: 1, notify_channel_ids: "[]" }, all)).toEqual(all);
    expect(notifyTargets({ notify: 1, notify_channel_ids: "not-json" }, all)).toEqual(all);
  });
  it("多选只发所选渠道；所选全被删时不发", () => {
    expect(notifyTargets({ notify: 1, notify_channel_ids: "[1,3]" }, all)).toEqual([ch(1), ch(3)]);
    expect(notifyTargets({ notify: 1, notify_channel_ids: "[9]" }, all)).toEqual([]);
  });
  it("非数字条目忽略", () => {
    expect(notifyTargets({ notify: 1, notify_channel_ids: "[1,\"2\",null]" }, all)).toEqual([ch(1)]);
  });
});

describe("sendNotifications", () => {
  it("按所选渠道逐个发送；无渠道/无通知时不发请求", async () => {
    const calls: string[] = [];
    const fetchFn = (async (url: string) => {
      calls.push(url);
      return { ok: true, body: null } as unknown as Response;
    }) as unknown as typeof fetch;
    const payload = notifyJobFailed({ name: "J" });
    await sendNotifications([{ channels: [ch(1), ch(2)], payload }], [ch(1), ch(2)], fetchFn);
    expect(calls).toEqual(["https://example.com/hook", "https://example.com/hook"]);
    await sendNotifications([{ channels: [ch(1)], payload }], [], fetchFn);
    await sendNotifications([], [ch(1)], fetchFn);
    expect(calls).toHaveLength(2);
  });
  it("单条失败不影响其余（allSettled，不抛异常）", async () => {
    const fetchFn = (async () => {
      throw new Error("boom");
    }) as unknown as typeof fetch;
    const payload = notifyJobFailed({ name: "J" });
    await sendNotifications([{ channels: [ch(1), ch(2)], payload }], [ch(1), ch(2)], fetchFn);
  });
});

describe("buildNotifyRequest 新渠道", () => {
  const payload = { event: "test" as const, title: "标题", body: "正文" };
  it("钉钉加签：secret 剥离并换算 timestamp/sign", async () => {
    const r = await buildNotifyRequest({ type: "dingtalk", url: "https://oapi.dingtalk.com/robot/send?access_token=abc&secret=SECxyz" }, payload);
    const u = new URL(r.url);
    expect(u.searchParams.get("access_token")).toBe("abc");
    expect(u.searchParams.get("secret")).toBeNull();
    expect(u.searchParams.get("timestamp")).toMatch(/^\d+$/);
    expect(u.searchParams.get("sign")).toBeTruthy();
    expect(JSON.parse(r.body).msgtype).toBe("markdown");
  });
  it("PushPlus token 从 URL 提取进请求体", async () => {
    const r = await buildNotifyRequest({ type: "pushplus", url: "https://www.pushplus.plus/send?token=tok1&topic=g1" }, payload);
    expect(r.url).toBe("https://www.pushplus.plus/send");
    expect(JSON.parse(r.body)).toMatchObject({ token: "tok1", topic: "g1", title: "标题", content: "正文" });
  });
  it("Server酱 / PushMe 表单体", async () => {
    const a = await buildNotifyRequest({ type: "serverchan", url: "https://sctapi.ftqq.com/SCT1.send" }, payload);
    expect(new URLSearchParams(a.body).get("title")).toBe("标题");
    const b = await buildNotifyRequest({ type: "pushme", url: "https://push.i-i.me/?push_key=k1" }, payload);
    expect(b.url).toBe("https://push.i-i.me/");
    expect(new URLSearchParams(b.body).get("push_key")).toBe("k1");
  });
  it("Gotify / ntfy", async () => {
    const g = await buildNotifyRequest({ type: "gotify", url: "https://gotify.example.com/message?token=t1" }, payload);
    expect(JSON.parse(g.body)).toMatchObject({ title: "标题", message: "正文" });
    const n = await buildNotifyRequest({ type: "ntfy", url: "https://ntfy.sh/mytopic?token=tk_1" }, payload);
    expect(n.url).toBe("https://ntfy.sh/mytopic");
    expect(n.headers.Authorization).toBe("Bearer tk_1");
    expect(n.body).toBe("正文");
  });
});

describe("监控通知带目标与实例", () => {
  const ctx = { target: "https://example.com/api/auth/me", instance: "cron.example.com", time: "2026-12-29 07:50:28 CST" };
  it("离线：标题状态+名字，正文目标/详情/触发/时间", () => {
    const p = notifyMonitorDown({ name: "M", error: "状态码 530（期望 200）", ...ctx, linkUrlLabel: "https://example.com/hook" });
    expect(p.title).toBe("[🔴 离线] M");
    expect(p.body).toBe("目标: https://example.com/api/auth/me\n状态码 530（期望 200）\n已访问触发URL https://example.com/hook\n时间: 2026-12-29 07:50:28 CST");
  });
  it("恢复与 URL 触发失败同样版式；无上下文不加行", () => {
    const up = notifyMonitorUp({ name: "M", httpStatus: 401, latencyMs: 10, ...ctx });
    expect(up.title).toBe("[✅ 恢复] M");
    expect(up.body).toContain("HTTP 401 · 10ms");
    expect(notifyLinkUrlFailed({ name: "M", error: "状态码 403", ...ctx }).title).toBe("[❌ URL触发失败] M");
    expect(notifyMonitorDown({ name: "M" }).body).toBe("");
  });
});

describe("仪表盘链接", () => {
  it("Telegram 做按钮、其余渠道附正文末行", async () => {
    const p = notifyMonitorDown({ name: "M", instance: "cron.example.com" });
    expect(p.link).toBe("https://cron.example.com/monitors");
    const tg = await buildNotifyRequest({ type: "telegram", url: "https://api.telegram.org/botX/sendMessage?chat_id=1" }, p);
    expect(JSON.parse(tg.body).reply_markup.inline_keyboard[0][0]).toEqual({ text: "Actions Cronhub 仪表盘", url: "https://cron.example.com/monitors" });
    const feishu = await buildNotifyRequest({ type: "feishu", url: "https://example.com/hook" }, p);
    expect(JSON.parse(feishu.body).content.text).toContain("Actions Cronhub 仪表盘: https://cron.example.com/monitors");
    expect(notifyMonitorDown({ name: "M", instance: "localhost" }).link).toBeUndefined();
  });
});

describe("全部通知统一版式", () => {
  const ctx = { instance: "cron.example.com", time: "2026-12-29 11:16:00 CST" };
  it("任务/workflow/账号/备份同版式，按钮指向对应页", () => {
    expect(notifyJobFailed({ name: "J", error: "boom", ...ctx })).toMatchObject({ title: "[❌ 触发失败] J", body: "boom\n时间: 2026-12-29 11:16:00 CST", link: "https://cron.example.com/jobs" });
    expect(notifyJobAutoPaused({ name: "J", ...ctx }).title).toBe("[⛔ 已自动停用] J");
    const wf = notifyWorkflowFailed({ name: "J", conclusion: "failure", runUrl: "https://github.com/x/y/actions/runs/1", ...ctx });
    expect(wf.title).toBe("[❌ 执行失败] J");
    expect(wf.body).toContain("结论: failure");
    expect(wf.link).toBe("https://cron.example.com/runs");
    expect(notifyAccountInvalid({ name: "A", ...ctx }).link).toBe("https://cron.example.com/accounts");
    expect(notifyBackupFailed({ error: "x", ...ctx }).title).toBe("[❌ 备份失败] 定时备份");
  });
});
