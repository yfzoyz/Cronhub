// 通知渠道选择与收尾发送：scheduler / monitor / runtrack 三处原先各写一份，
// 现共用 notify.ts 的 notifyTargets / sendNotifications。
import { describe, expect, it } from "vitest";
import {
  notifyJobFailed,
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
