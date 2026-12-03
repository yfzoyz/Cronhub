import { describe, expect, it } from "vitest";
import { computeNextRun, describeSchedule, validateSchedule } from "./schedule";

describe("script schedule rule", () => {
  it("accepts script with default fallback 24h", () => {
    const v = validateSchedule({ type: "script" });
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.rule).toEqual({ type: "script", fallback_hours: 24 });
  });

  it("accepts explicit fallback_hours", () => {
    const v = validateSchedule({ type: "script", fallback_hours: 12 });
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.rule).toEqual({ type: "script", fallback_hours: 12 });
  });

  it("rejects out-of-range fallback_hours", () => {
    expect(validateSchedule({ type: "script", fallback_hours: 0 }).ok).toBe(false);
    expect(validateSchedule({ type: "script", fallback_hours: 721 }).ok).toBe(false);
    expect(validateSchedule({ type: "script", fallback_hours: 1.5 }).ok).toBe(false);
  });

  it("computeNextRun advances by fallback interval (provisional placeholder)", () => {
    const t0 = Date.UTC(2026, 11, 3, 4, 15, 0);
    expect(computeNextRun({ type: "script", fallback_hours: 24 }, t0)).toBe(t0 + 24 * 3600_000);
    expect(computeNextRun({ type: "script", fallback_hours: 1 }, t0)).toBe(t0 + 3600_000);
  });

  it("describeSchedule mentions fallback", () => {
    expect(describeSchedule({ type: "script", fallback_hours: 24 })).toContain("脚本回写");
    expect(describeSchedule({ type: "script", fallback_hours: 24 })).toContain("24");
  });
});
