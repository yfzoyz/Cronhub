import { describe, expect, it } from "vitest";
import { nextCronTime } from "./cron";

describe("cron DST wallToUtc", () => {
  it("America/New_York spring-forward day 03:30 EDT = 07:30 UTC", () => {
    // 2026-03-08 是美国春跳日（02:00 EST -> 03:00 EDT）。
    // 从当天 00:00 EST（05:00 UTC）之后找下一个 03:30 墙上时间，
    // 应为 03:30 EDT = 07:30 UTC，单遍偏移会算成 08:30 UTC。
    const from = Date.UTC(2026, 2, 8, 5, 0, 0);
    const next = nextCronTime("30 3 * * *", from, "America/New_York");
    expect(next).toBe(Date.UTC(2026, 2, 8, 7, 30, 0));
  });

  it("normal day 03:30 EST = 08:30 UTC", () => {
    const from = Date.UTC(2026, 0, 15, 5, 0, 0); // 2026-01-15 00:00 EST
    const next = nextCronTime("30 3 * * *", from, "America/New_York");
    expect(next).toBe(Date.UTC(2026, 0, 15, 8, 30, 0));
  });
});
