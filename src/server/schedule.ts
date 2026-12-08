import { nextCronTime, parseCron } from "./cron";

export type Unit = "m" | "h" | "d" | "s";
export type ScheduleRule =
  | { type: "cron"; expr: string }
  | { type: "interval"; mode: "fixed"; value: number; unit: Unit }
  | { type: "interval"; mode: "random"; min: number; max: number; unit: Unit }
  // 脚本回写：下次运行时间由被触发的 workflow 脚本经 POST /api/report 回写
  // （如续期脚本按 VPS 到期日算出的精确时间）。调度器派发时先按
  // fallback_hours 写一个临时时间占位，脚本回写后覆盖；回写缺失（脚本
  // 崩溃/未配置）时按兜底间隔再次触发，永不断链。
  | { type: "script"; fallback_hours: number };

export const UNIT_MS: Record<Unit, number> = { m: 60_000, h: 3_600_000, d: 86_400_000, s: 1_000 };

/** IANA 时区名是否可用（运行时全 ICU 下等价于该时区是否存在） */
export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function validateSchedule(input: unknown): { ok: true; rule: ScheduleRule } | { ok: false; error: string } {
  if (typeof input !== "object" || input === null) return { ok: false, error: "调度规则必须是 JSON 对象" };
  const r = input as Record<string, unknown>;
  if (r.type === "cron") {
    if (typeof r.expr !== "string" || !r.expr.trim()) return { ok: false, error: "cron 表达式缺失" };
    try {
      parseCron(r.expr);
      // 预检可达性：字段合法但日期不存在（如 2 月 31 日）也要拒绝，
      // 否则入库后调度器每轮抛错。搜索窗口只有 366 天，闰日（2 月 29 日）
      // 在距下个闰日更远时会误拒，所以多起点试探：任一起点算得出即可达。
      const expr = r.expr.trim();
      const now = Date.now();
      let reachable = false;
      for (const offsetYears of [0, 1, 2, 3]) {
        try {
          nextCronTime(expr, now + offsetYears * 366 * 24 * 3600 * 1000);
          reachable = true;
          break;
        } catch { /* 换下一起点 */ }
      }
      if (!reachable) throw new Error("cron 表达式无可达时间（日期不存在）");
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    return { ok: true, rule: { type: "cron", expr: r.expr.trim() } };
  }
  if (r.type === "interval") {
    const unit = r.unit as Unit;
    if (!UNIT_MS[unit]) return { ok: false, error: "间隔单位必须是 m / h / d / s" };
    if (r.mode === "fixed") {
      const value = Number(r.value);
      // 秒级上限 86400（一天）：监控迁移回填用 value=interval_seconds（60-86400）
      // 的秒级规则；分/时/天沿用旧上限 1000。
      const max = unit === "s" ? 86400 : 1000;
      if (!Number.isInteger(value) || value < 1 || value > max) return { ok: false, error: `间隔值必须是 1-${max} 的整数` };
      return { ok: true, rule: { type: "interval", mode: "fixed", value, unit } };
    }
    if (r.mode === "random") {
      const min = Number(r.min), max = Number(r.max);
      if (!Number.isFinite(min) || !Number.isFinite(max) || min < 1 || min > 100_000 || max > 100_000 || max < min)
        return { ok: false, error: "随机间隔需满足 1 ≤ min ≤ max ≤ 100000" };
      return { ok: true, rule: { type: "interval", mode: "random", min, max, unit } };
    }
    return { ok: false, error: "间隔模式必须是 fixed / random" };
  }
  if (r.type === "script") {
    const fallback = r.fallback_hours === undefined ? 24 : Number(r.fallback_hours);
    if (!Number.isInteger(fallback) || fallback < 1 || fallback > 720)
      return { ok: false, error: "脚本回写兜底间隔必须是 1-720 的整数（小时）" };
    return { ok: true, rule: { type: "script", fallback_hours: fallback } };
  }
  return { ok: false, error: "调度类型必须是 cron / interval / script" };
}

export function computeNextRun(rule: ScheduleRule, plannedAt: number, rand: () => number = Math.random, tz?: string): number {
  if (rule.type === "script") return plannedAt + rule.fallback_hours * 3_600_000;
  if (rule.type === "cron") return nextCronTime(rule.expr, plannedAt, tz);
  const ms = UNIT_MS[rule.unit];
  if (rule.mode === "fixed") return plannedAt + rule.value * ms;
  return plannedAt + (rule.min + rand() * (rule.max - rule.min)) * ms;
}

const UNIT_NAME: Record<Unit, string> = { m: "分钟", h: "小时", d: "天", s: "秒" };

export function describeSchedule(rule: ScheduleRule): string {
  if (rule.type === "script") return "脚本回写";
  if (rule.type === "cron") return `cron ${rule.expr}`;
  if (rule.mode === "fixed") return `每 ${rule.value} ${UNIT_NAME[rule.unit]}`;
  return `每 ${rule.min}~${rule.max} ${UNIT_NAME[rule.unit]}（随机）`;
}

export function previewRuns(rule: ScheduleRule, count = 5, tz?: string): number[] {
  const out: number[] = [];
  let t = Date.now();
  for (let i = 0; i < count; i++) {
    t = computeNextRun(rule, t, Math.random, tz);
    out.push(t);
  }
  return out;
}
