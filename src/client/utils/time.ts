// 模块级缓存单个格式化器复用，避免列表每行渲染都新建 Intl.DateTimeFormat。
// 注意：Intl.DateTimeFormat 默认只有日期，字段须显式补齐才与
// toLocaleString("zh-CN", { hour12: false }) 的默认输出（日期+时分秒）一致。
const fmtTimeFmt = new Intl.DateTimeFormat("zh-CN", {
  hour12: false,
  year: "numeric", month: "numeric", day: "numeric",
  hour: "numeric", minute: "numeric", second: "numeric",
});

export const fmtTime = (ms?: number | null): string =>
  ms ? fmtTimeFmt.format(new Date(ms)) : "-";

/** 两位数补零 */
const pad2 = (n: number): string => String(n).padStart(2, "0");

/** MM-DD HH:mm，用于列表里的紧凑显示 */
export function fmtShort(ms?: number | null): string {
  if (!ms) return "-";
  const d = new Date(ms);
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

// ---- 指定时区的时间显示：任务调度相关时间按任务生效时区展示（如 UTC 任务的
// 「下次运行」直接显示 UTC 时刻），与本机时区无关。tz 为空 = 本机时区。 ----

const tzFmtCache = new Map<string, Intl.DateTimeFormat>();

type TzParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

/** 本机时区部件：tzParts 对非法时区的兜底（不崩页，退化为本机时间显示）。 */
function localParts(ms: number): TzParts {
  const d = new Date(ms);
  return {
    year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(),
    hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds(),
  };
}

function tzParts(ms: number, tz: string): TzParts {
  try {
    let f = tzFmtCache.get(tz);
    if (!f) {
      f = new Intl.DateTimeFormat("en-US", {
        timeZone: tz, hourCycle: "h23",
        year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit",
      });
      tzFmtCache.set(tz, f);
    }
    const out = {} as Record<string, number>;
    for (const p of f.formatToParts(new Date(ms))) {
      if (p.type !== "literal") out[p.type] = Number(p.value);
    }
    return out as unknown as TzParts;
  } catch {
    // 非法 IANA 时区（Intl 构造抛 RangeError，如历史脏数据）：回退本机时区部件
    return localParts(ms);
  }
}

/** fmtShort 的时区变体：MM-DD HH:mm，按指定 IANA 时区显示 */
export function fmtShortTz(ms: number | null | undefined, tz?: string | null): string {
  if (!ms) return "-";
  if (!tz) return fmtShort(ms);
  const t = tzParts(ms, tz);
  return `${pad2(t.month)}-${pad2(t.day)} ${pad2(t.hour)}:${pad2(t.minute)}`;
}

/** 把时刻合成 cron 表达式（分 时 * * *，指定时区），脚本回写调度描述与 cron 统一格式用；无时间返回 null */
export function fmtCronExprTz(ms: number | null | undefined, tz?: string | null): string | null {
  if (!ms) return null;
  const t = tz ? tzParts(ms, tz) : localParts(ms);
  return `${t.minute} ${t.hour} * * *`;
}

/** fmtTime 的时区变体：YYYY/M/D HH:mm:ss，按指定 IANA 时区显示 */
export function fmtTimeTz(ms: number | null | undefined, tz?: string | null): string {
  if (!ms) return "-";
  if (!tz) return fmtTime(ms);
  const t = tzParts(ms, tz);
  return `${t.year}/${t.month}/${t.day} ${pad2(t.hour)}:${pad2(t.minute)}:${pad2(t.second)}`;
}

/** 备份时间 ISO（2026-12-07T22:47:56+08:00）→ 展示写法（2026-12-07 22:47:56 北京时间） */
export function fmtBackupDate(iso: string): string {
  return iso.replace("T", " ").replace("+08:00", " 北京时间");
}

const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;

/** 相对时间。now 参数仅供测试注入。 */
export function relativeTime(ms: number | null | undefined, now: number = Date.now()): string {
  if (!ms) return "-";
  const diff = ms - now;
  const abs = Math.abs(diff);
  const future = diff > 0;
  if (abs < MIN) return future ? "即将" : "刚刚";
  const [n, unit] =
    abs < HOUR ? [Math.floor(abs / MIN), "分钟"] :
    abs < DAY  ? [Math.floor(abs / HOUR), "小时"] :
                 [Math.floor(abs / DAY), "天"];
  return `${n} ${unit}${future ? "后" : "前"}`;
}
