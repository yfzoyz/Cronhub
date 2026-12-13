import { nextCronTime, parseCron } from "./cron";

type Unit = "m" | "h" | "d" | "s";
export type ScheduleRule =
  // jitter_minutes：以 cron 基准时刻为中心，前后 N 分钟内随机触发
  // （实际时刻 = 基准 ± N 分钟内均匀抽取，带秒级随机；缺省/0 = 不随机，
  // 旧规则不变）。N 应小于 cron 周期的一半，否则会跳过部分轮次。
  | { type: "cron"; expr: string; jitter_minutes?: number }
  | { type: "interval"; mode: "fixed"; value: number; unit: Unit }
  | { type: "interval"; mode: "random"; min: number; max: number; unit: Unit }
  // 脚本回写：下次运行时间由被触发的 workflow 脚本经 POST /api/report 回写
  // （如续期脚本按 VPS 到期日算出的精确时间）。调度器派发时先按
  // fallback_hours 写一个临时时间占位，脚本回写后覆盖；回写缺失（脚本
  // 崩溃/未配置）时按兜底间隔再次触发，永不断链。
  | { type: "script"; fallback_hours: number }
  // 不定时：任务只建不自动触发，靠手动触发按钮或监控联动触发，
  // 调度器永不派发（next_run_at 用远期哨兵占位，见 MANUAL_NEXT_RUN_AT）。
  | { type: "manual" };

/**
 * 不定时任务的 next_run_at 哨兵：jobs.next_run_at 是 NOT NULL，不改库，
 * 用远期时间占位让调度器永不到期；显示层按 schedule 类型判断，
 * 显示「不定时」而不是这个时间，哨兵值不露给用户。
 */
export const MANUAL_NEXT_RUN_AT = Date.UTC(9999, 0, 1);

const UNIT_MS: Record<Unit, number> = { m: 60_000, h: 3_600_000, d: 86_400_000, s: 1_000 };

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
    const jitter = r.jitter_minutes === undefined ? 0 : Number(r.jitter_minutes);
    if (!Number.isInteger(jitter) || jitter < 0 || jitter > 1440)
      return { ok: false, error: "随机间隔必须是 0-1440 的整数（分钟）" };
    // 0 不入库：旧规则 JSON 保持原样，describe/比对不被无意义字段污染
    return { ok: true, rule: jitter > 0
      ? { type: "cron", expr: r.expr.trim(), jitter_minutes: jitter }
      : { type: "cron", expr: r.expr.trim() } };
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
  if (r.type === "manual") {
    // 只认 type，多余字段直接丢弃（归一化入库，与其他类型同口径）
    return { ok: true, rule: { type: "manual" } };
  }
  if (r.type === "script") {
    const fallback = r.fallback_hours === undefined ? 24 : Number(r.fallback_hours);
    if (!Number.isInteger(fallback) || fallback < 1 || fallback > 720)
      return { ok: false, error: "脚本回写兜底间隔必须是 1-720 的整数（小时）" };
    return { ok: true, rule: { type: "script", fallback_hours: fallback } };
  }
  return { ok: false, error: "调度类型必须是 cron / interval / script / manual" };
}

/**
 * 算下次实际触发时刻。plannedAt 的两种口径（仅 cron ±随机时有区别）：
 * - 缺省（新建/编辑/启用/停机快进/预览首个）：plannedAt 是「现在」，
 *   取窗口尚未结束的最近基准（基准+N > 现在），在窗口剩余部分抽取，
 *   结果恒在未来；
 * - fromActual（调度器推进）：plannedAt 是本次实际触发时刻（基准±N 内），
 *   下一基准必须 > plannedAt+N，否则会把同一基准再抽一次重复触发
 *   （提前触发时 plannedAt 在基准之前，直接 nextCronTime 会算回同一基准）。
 *   由此实际时刻严格递增、不重复、不漂移；N ≥ 周期一半时会跳过轮次。
 */
export function computeNextRun(
  rule: ScheduleRule, plannedAt: number, rand: () => number = Math.random, tz?: string,
  opts?: { fromActual?: boolean },
): number {
  if (rule.type === "manual") return MANUAL_NEXT_RUN_AT;
  if (rule.type === "script") return plannedAt + rule.fallback_hours * 3_600_000;
  if (rule.type === "cron") {
    const jitterMs = (rule.jitter_minutes ?? 0) * 60_000;
    if (jitterMs <= 0) return nextCronTime(rule.expr, plannedAt, tz);
    if (opts?.fromActual) {
      const base = nextCronTime(rule.expr, plannedAt + jitterMs, tz);
      return base - jitterMs + Math.floor(rand() * 2 * jitterMs);
    }
    // 窗口未结束的最近基准；抽取下限截到现在之后（至少晚 1 秒），
    // 窗口只剩不到 1 秒时顺延到下一基准整窗抽取。
    let base = nextCronTime(rule.expr, plannedAt - jitterMs, tz);
    let low = Math.max(-jitterMs, plannedAt - base + 1_000);
    if (low >= jitterMs) {
      base = nextCronTime(rule.expr, base, tz);
      low = -jitterMs;
    }
    return base + low + Math.floor(rand() * (jitterMs - low));
  }
  const ms = UNIT_MS[rule.unit];
  if (rule.mode === "fixed") return plannedAt + rule.value * ms;
  return plannedAt + (rule.min + rand() * (rule.max - rule.min)) * ms;
}

const UNIT_NAME: Record<Unit, string> = { m: "分钟", h: "小时", d: "天", s: "秒" };

export function describeSchedule(rule: ScheduleRule): string {
  if (rule.type === "manual") return "定时已关闭";
  if (rule.type === "script") return "脚本回写";
  if (rule.type === "cron")
    return rule.jitter_minutes ? `cron ${rule.expr} ±${rule.jitter_minutes} 分钟随机` : `cron ${rule.expr}`;
  if (rule.mode === "fixed") return `每 ${rule.value} ${UNIT_NAME[rule.unit]}`;
  return `每 ${rule.min}~${rule.max} ${UNIT_NAME[rule.unit]}（随机）`;
}

export function previewRuns(rule: ScheduleRule, count = 5, tz?: string): number[] {
  if (rule.type === "manual") return []; // 不定时没有未来触发时间可预览
  const out: number[] = [];
  let t = Date.now();
  for (let i = 0; i < count; i++) {
    // 首个按「现在」口径，之后按实际触发时刻推进（与调度器一致）
    t = computeNextRun(rule, t, Math.random, tz, i > 0 ? { fromActual: true } : undefined);
    out.push(t);
  }
  return out;
}
