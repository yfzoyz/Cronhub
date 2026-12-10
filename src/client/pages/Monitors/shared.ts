import type { DragEvent } from "react";
import type { Monitor, Schedule } from "../../types";
import { describeLocal } from "../Jobs/schedule";

/** 手动拖动排序：卡片/列表行共用的拖拽 props（手柄发起，整行/整卡为落点） */
export type MonitorDragProps = {
  dragging: boolean;
  dragOver: boolean;
  onDragStart: (e: DragEvent) => void;
  onDragOver: (e: DragEvent) => void;
  onDrop: (e: DragEvent) => void;
  onDragEnd: () => void;
};

/** 监控状态 → 徽章文案与色调。停用优先于运行状态（停用是管理动作）。 */
export function statusBadge(m: Monitor): { tone: "success" | "danger" | "warn" | "neutral"; label: string } {
  if (m.enabled !== 1) return { tone: "neutral", label: "已停用" };
  if (isPausedNow(m)) return { tone: "neutral", label: "暂停中" };
  if (m.status === "down") return { tone: "danger", label: "故障" };
  if (m.status === "up") return { tone: "success", label: "正常" };
  return { tone: "warn", label: "待探测" };
}

const minuteFmtCache = new Map<string, Intl.DateTimeFormat>();

/** 指定时区下 now 的本地钟点（当日 0 点起的分钟数）；时区名非法返回 null */
function tzMinuteOfDay(now: number, tz?: string | null): number | null {
  const key = tz || "UTC";
  let fmt = minuteFmtCache.get(key);
  if (!fmt) {
    try {
      fmt = new Intl.DateTimeFormat("en-US", { timeZone: key, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
      minuteFmtCache.set(key, fmt);
    } catch {
      return null;
    }
  }
  const [h, m] = fmt.format(new Date(now)).split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
}

function hhmmMinute(v: string | null): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v ?? "");
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h <= 23 && min <= 59 ? h * 60 + min : null;
}

/**
 * 监控的调度规则对象：schedule_json 为准；缺失/损坏时按旧 interval_seconds
 * 换算成固定间隔（分钟取整，至少 1 分钟），与服务端回落口径一致。
 */
export function monitorSchedule(m: Pick<Monitor, "schedule_json" | "interval_seconds">): Schedule {
  if (m.schedule_json) {
    try {
      const v = JSON.parse(m.schedule_json) as unknown;
      if (v && typeof v === "object" && ((v as Schedule).type === "cron" || (v as Schedule).type === "interval")) {
        return v as Schedule;
      }
    } catch { /* 损坏按旧间隔回落 */ }
  }
  return { type: "interval", mode: "fixed", value: Math.max(1, Math.round(m.interval_seconds / 60)), unit: "m" };
}

/** 监控的调度描述（卡片/列表行用）：cron 带生效时区，间隔显示固定/随机文案 */
export function describeMonitorSchedule(m: Pick<Monitor, "schedule_json" | "interval_seconds" | "timezone">): string {
  return describeLocal(monitorSchedule(m), m.timezone);
}

/** 当前是否处于暂停窗口（跨天窗口已处理；起止相同视为零长不暂停） */
export function isPausedNow(m: Monitor, now = Date.now()): boolean {
  if (m.enabled !== 1) return false;
  const start = hhmmMinute(m.pause_start);
  const end = hhmmMinute(m.pause_end);
  if (start === null || end === null || start === end) return false;
  const cur = tzMinuteOfDay(now, m.timezone);
  if (cur === null) return false;
  return start < end ? cur >= start && cur < end : cur >= start || cur < end;
}
