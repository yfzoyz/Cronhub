// HTTP 心跳监控：周期性探测外部地址（默认浏览器 UA + 可自定义请求头，模拟真实
// 访问），状态变化推送通知并可联动触发任务（离线自动恢复场景）。探测是尽力而为：
// 单个监控的任何异常只影响自己，绝不拖垮其余监控与调度循环。
import { BudgetExhaustedError, type SubrequestBudget } from "./budget";
import { notifyLinkJobFailed, notifyLinkUrlFailed, notifyMonitorDown, notifyMonitorUp, getChannels, sendNotify, type ChannelRow, type NotifyPayload } from "./notify";
import { triggerJobOnce, type WaitUntilHost } from "./scheduler";
import {
  DEFAULT_HEARTBEAT_RETENTION_DAYS,
  KEY_HEARTBEATS_RETENTION,
  getSetting,
} from "./settings";
import { checkPublicUrl, isDangerousHeader } from "./ssrf";
import { computeNextRun, validateSchedule } from "./schedule";
import type { Env, MonitorRow } from "./types";

/** 单轮探测并发度：单探测最坏 30s 超时，并发 5 压住 cron 触发的墙钟窗口。 */
const PROBE_CONCURRENCY = 5;
/** 每轮探测上限：探测与任务派发/GitHub 追踪/通知共享免费版单次调用 50 subrequest 预算，
 * 故压到 10（重定向逐跳还会放大），给同轮任务派发与追踪留配额。 */
const PROBES_PER_WAKE = 10;
/** 关键词检查最多读取的响应体字节数：只需"包含"判定，读完超大响应纯属浪费。 */
const KEYWORD_MAX_BYTES = 1024 * 1024;

/** 模拟真实浏览器访问的默认请求头；headers_json 里的同名头覆盖这里 */
const DEFAULT_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
};

export type ProbeResult = {
  status: "up" | "down";
  http_status: number | null;
  latency_ms: number;
  error: string | null;
};

/** 读取响应体前 maxBytes 字节后中断连接（关键词只需子串判定，无需读完整个响应）。 */
async function readBodyPrefix(res: Response, maxBytes = KEYWORD_MAX_BYTES): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let bytes = 0;
  let text = "";
  try {
    while (bytes < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      text += decoder.decode(value, { stream: true });
    }
  } catch { /* 读一半断了通常也够判定 */ } finally {
    try { await reader.cancel(); } catch { /* 流可能已自然结束 */ }
  }
  return text;
}

/** 及时释放不再需要的响应体，避免连接挂着等 GC。 */
async function drainBody(res: Response): Promise<void> {
  try { await res.body?.cancel(); } catch { /* 已结束的流 cancel 会报错，忽略 */ }
}

/** 触发 URL 的脱敏展示名：只保留 origin+路径，绝不带 query（常含 pwd/token）。 */
export function linkUrlLabel(raw: string): string {
  try {
    const u = new URL(raw);
    return `${u.origin}${u.pathname}`;
  } catch {
    return "触发URL";
  }
}

export type LinkUrlResult = { ok: boolean; label: string; error: string | null };

/**
 * 状态切换时 GET 访问一次外部触发 URL（如重启接口）。
 * 与探测同口径：fetch 前 SSRF 复验、重定向手动逐跳复验（最多 3 跳）、
 * 每跳计入共享子请求预算。成功 = 最终状态码 200-399。尽力而为，
 * 绝不外抛；错误文案只带脱敏 label，不泄漏 query 里的凭据。
 */
export async function triggerLinkUrl(
  rawUrl: string,
  fetchFn: typeof fetch = fetch,
  budget?: SubrequestBudget,
  timeoutMs = 10_000,
): Promise<LinkUrlResult> {
  const label = linkUrlLabel(rawUrl);
  const urlCheck = checkPublicUrl(rawUrl);
  if (!urlCheck.ok) return { ok: false, label, error: `URL 不安全：${urlCheck.error}` };
  if (budget && !budget.tryAcquire()) {
    return { ok: false, label, error: "子请求预算耗尽，URL 触发跳过" };
  }
  try {
    let target = urlCheck.url.href;
    let res = await fetchFn(target, {
      method: "GET",
      headers: { "User-Agent": "cronhub-monitor-trigger", Accept: "*/*" },
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    for (let hop = 0; hop < 3 && res.status >= 300 && res.status < 400; hop++) {
      const loc = res.headers.get("location");
      if (!loc) break;
      const next = new URL(loc, target);
      const hopCheck = checkPublicUrl(next.href);
      if (!hopCheck.ok) {
        await drainBody(res);
        return { ok: false, label, error: `重定向目标不安全：${hopCheck.error}` };
      }
      if (budget && !budget.tryAcquire()) break; // 停在当前 3xx 按成功判定
      await drainBody(res);
      target = hopCheck.url.href;
      res = await fetchFn(target, {
        method: "GET",
        headers: { "User-Agent": "cronhub-monitor-trigger", Accept: "*/*" },
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
    }
    const status = res.status;
    await drainBody(res);
    if (status >= 200 && status < 400) return { ok: true, label, error: null };
    return { ok: false, label, error: `状态码 ${status}` };
  } catch (e) {
    const err = e as Error;
    const timedOut = err.name === "TimeoutError" || err.name === "AbortError";
    return { ok: false, label, error: timedOut ? `访问超时（${Math.round(timeoutMs / 1000)}s 无响应）` : "网络错误" };
  }
}

/**
 * 解析期望状态码配置为区间列表：紧凑字符串（"200" / "200,204" / "200-299"）
 * 与旧数字（0 = 任意 2xx，N = 单码）均兼容，无法解析时兜底 200-299。
 */
export function parseExpectedCodes(raw: unknown): Array<[number, number]> {
  if (typeof raw === "number") return raw === 0 ? [[200, 299]] : [[raw, raw]];
  if (typeof raw !== "string") return [[200, 299]];
  const ranges: Array<[number, number]> = [];
  for (const t of raw.split(",").map(s => s.trim()).filter(Boolean)) {
    const m = /^(\d{3})-(\d{3})$/.exec(t);
    if (m) { ranges.push([Number(m[1]), Number(m[2])]); continue; }
    if (/^\d{3}$/.test(t)) { const n = Number(t); ranges.push([n, n]); }
  }
  return ranges.length ? ranges : [[200, 299]];
}

/** 区间列表的规范字符串形式（"200" / "200-299" / "200,204"），列表接口与错误文案用 */
export function normalizeExpectedCodes(raw: unknown): string {
  return parseExpectedCodes(raw)
    .map(([lo, hi]) => (lo === hi ? String(lo) : `${lo}-${hi}`))
    .join(",");
}

// ---- 暂停时段（窗口内跳过探测：不请求、不记心跳、不告警不联动）----

const minuteFmtCache = new Map<string, Intl.DateTimeFormat>();

/** 指定时区下 now 的本地钟点（当日 0 点起的分钟数）；时区名非法返回 null */
function localMinuteOfDay(now: number, tz?: string | null): number | null {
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

function hhmmToMinute(v: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((v ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h <= 23 && min <= 59 ? h * 60 + min : null;
}

/** 当前是否处于暂停窗口（跨天窗口如 22:00-06:00 已处理；起止相同视为零长不暂停） */
export function inPauseWindow(m: Pick<MonitorRow, "pause_start" | "pause_end" | "timezone">, now: number): boolean {
  const start = hhmmToMinute(m.pause_start);
  const end = hhmmToMinute(m.pause_end);
  if (start === null || end === null || start === end) return false;
  const cur = localMinuteOfDay(now, m.timezone);
  if (cur === null) return false;
  return start < end ? cur >= start && cur < end : cur >= start || cur < end;
}

/** 窗口结束时刻的时间戳（now 之后的下一个 end），用于把下次探测排到窗口外 */
function pauseEndsAt(m: Pick<MonitorRow, "pause_end" | "timezone">, now: number): number | null {
  const end = hhmmToMinute(m.pause_end);
  const cur = localMinuteOfDay(now, m.timezone);
  if (end === null || cur === null) return null;
  const ahead = (end - cur + 1440) % 1440;
  // 唤醒时刻与整点存在分钟内偏差，至少前进 1 分钟保证落在窗口结束之后
  return now + Math.max(ahead, 1) * 60_000;
}

/** 跨 origin 重定向时必须剥离的敏感头（与 Fetch 标准自动跟随时的行为对齐） */
const SENSITIVE_HEADERS = new Set(["authorization", "cookie", "proxy-authorization"]);

function stripSensitiveHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (!SENSITIVE_HEADERS.has(k.toLowerCase())) out[k] = v;
  }
  return out;
}

export async function probeMonitor(
  monitor: MonitorRow,
  fetchFn: typeof fetch = fetch,
  // 共享子请求预算：首跳与重定向每跳各计 1；reserved=调用方已预占首跳名额。
  // 首跳无名额时抛 BudgetExhaustedError（探测视为未开始，调用方不落库）；
  // 重定向中途耗尽则停在当前响应按状态码判定，不再跟随。
  budget?: SubrequestBudget,
  reserved = false,
): Promise<ProbeResult> {
  const started = performance.now();
  // fetch 前复验 SSRF（防存量脏数据绕过创建校验）
  const urlCheck = checkPublicUrl(monitor.url);
  if (!urlCheck.ok) {
    return { status: "down", http_status: null, latency_ms: 0, error: `URL 不安全：${urlCheck.error}` };
  }
  if (budget && !reserved && !budget.tryAcquire()) throw new BudgetExhaustedError();
  let headers: Record<string, string> = { ...DEFAULT_HEADERS };
  if (monitor.headers_json) {
    try {
      const parsed = JSON.parse(monitor.headers_json) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === "string" && !isDangerousHeader(k)) headers[k] = v;
        }
      }
    } catch { /* headers_json 损坏按默认头兜底，创建时已校验过 */ }
  }

  let res: Response;
  try {
    // 重定向手动逐跳复验 Location（最多 3 跳），防 302 跳内网
    let target = urlCheck.url.href;
    res = await fetchFn(target, {
      method: monitor.method,
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(monitor.timeout_ms),
    });
    for (let hop = 0; hop < 3 && res.status >= 300 && res.status < 400; hop++) {
      const loc = res.headers.get("location");
      if (!loc) break;
      const next = new URL(loc, target);
      const hopCheck = checkPublicUrl(next.href);
      if (!hopCheck.ok) {
        await drainBody(res);
        return { status: "down", http_status: res.status, latency_ms: Math.round(performance.now() - started), error: `重定向目标不安全：${hopCheck.error}` };
      }
      // 预算耗尽：停在当前 3xx 响应按状态码判定，不再跟随（不计探测失败；
      // 须在 drainBody 之前 break，保住关键词检查要读的响应体）
      if (budget && !budget.tryAcquire()) break;
      await drainBody(res);
      // 跨 origin 跳转剥离敏感头，防监控配置里的认证头泄漏给第三方域名
      // （手动跟随不会像 redirect:"follow" 那样由运行时自动剥离）
      if (next.origin !== new URL(target).origin) headers = stripSensitiveHeaders(headers);
      target = hopCheck.url.href;
      res = await fetchFn(target, {
        method: monitor.method,
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(monitor.timeout_ms),
      });
    }
  } catch (e) {
    const err = e as Error;
    // Workers 上超时抛 TimeoutError；部分运行时以 AbortError 表现，一并识别
    const timedOut = err.name === "TimeoutError" || err.name === "AbortError";
    return {
      status: "down",
      http_status: null,
      latency_ms: Math.round(performance.now() - started),
      error: timedOut
        ? `探测超时（${Math.round(monitor.timeout_ms / 1000)}s 无响应）`
        : `网络错误：${err.message}`.slice(0, 500),
    };
  }
  const latency = Math.round(performance.now() - started);
  const ranges = parseExpectedCodes(monitor.expected_status);
  const expectedOk = ranges.some(([lo, hi]) => res.status >= lo && res.status <= hi);
  if (!expectedOk) {
    await drainBody(res);
    return {
      status: "down",
      http_status: res.status,
      latency_ms: latency,
      error: `状态码 ${res.status}（期望 ${normalizeExpectedCodes(monitor.expected_status)}）`,
    };
  }
  // 关键词检查只在 GET 上进行（HEAD 无响应体）
  if (monitor.keyword && monitor.method === "GET") {
    const body = await readBodyPrefix(res);
    if (!body.includes(monitor.keyword)) {
      return {
        status: "down",
        http_status: res.status,
        latency_ms: latency,
        error: `响应体未包含关键词「${monitor.keyword}」`,
      };
    }
  } else {
    await drainBody(res);
  }
  return { status: "up", http_status: res.status, latency_ms: latency, error: null };
}

export type ProbeOutcome = {
  result: ProbeResult;
  /** 发生 down 转换（达到阈值且原状态非 down）：仅调度路径会出现 */
  downTransition: boolean;
  /** 发生 up 恢复转换（原状态为 down 且本次成功） */
  upTransition: boolean;
  /** 落库后的连续失败计数 */
  failStreak: number;
  /** 联动任务名（成功触发时，通知文案用） */
  linkJobName: string | null;
  /** 联动触发失败的错误描述 */
  linkError: string | null;
  /** URL 触发的脱敏展示名（成功访问时，通知文案用；不含 query） */
  linkUrlLabel: string | null;
  /** URL 触发失败的错误描述 */
  linkUrlError: string | null;
};

/**
 * 探测一次并落库：写 heartbeats、按状态机更新 monitors、状态转换时触发联动任务。
 * source=schedule 计入 fail_streak 并参与 down 判定；manual 只记录与恢复，不累计失败
 * （管理员在场，对齐任务手动触发不计入无人值守保护的语义）。
 */
export async function probeAndRecord(
  env: Env,
  monitor: MonitorRow,
  now: number,
  source: "schedule" | "manual",
  fetchFn: typeof fetch = fetch,
  budget?: SubrequestBudget,
  reserved = false,
): Promise<ProbeOutcome> {
  // BudgetExhaustedError 直接外抛：探测未开始，不写心跳（调度路径静默跳过）
  const result = await probeMonitor(monitor, fetchFn, budget, reserved);
  await env.DB.prepare(
    "INSERT INTO heartbeats (monitor_id, created_at, status, http_status, latency_ms, error_message) VALUES (?,?,?,?,?,?)",
  )
    .bind(monitor.id, now, result.status, result.http_status, result.latency_ms, result.error)
    .run();

  const prevStatus = monitor.status;
  const prevFailStreak = monitor.fail_streak ?? 0;
  let failStreak = prevFailStreak;
  let status = prevStatus;
  let downTransition = false;
  let upTransition = false;
  if (result.status === "up") {
    failStreak = 0;
    upTransition = prevStatus === "down";
    status = "up";
  } else if (source === "schedule") {
    failStreak += 1;
    if (prevStatus !== "down" && failStreak >= (monitor.fail_threshold || 1)) {
      downTransition = true;
      status = "down";
    }
  }
  // 条件更新防竞态：探测耗时期间若已有并发探测改了状态，本次不覆盖、
  // 也不重复触发联动/通知（以先落库的一方为准）。除 status 外还要比
  // fail_streak 快照：状态未切换时（up 且 streak 未达阈值）管理员手动
  // toggle/手动探测清零计数后，只比 status 仍会命中并用旧快照覆盖。
  const upd = await env.DB.prepare(
    "UPDATE monitors SET status=?, fail_streak=?, last_latency_ms=?, last_run_at=?, updated_at=? WHERE id=? AND status=? AND fail_streak=?",
  )
    .bind(status, failStreak, result.latency_ms, now, now, monitor.id, prevStatus, prevFailStreak)
    .run();
  if ((upd.meta.changes ?? 0) !== 1) {
    downTransition = false;
    upTransition = false;
    const cur = await env.DB.prepare("SELECT fail_streak FROM monitors WHERE id=?")
      .bind(monitor.id).first<{ fail_streak: number }>();
    if (cur) failStreak = cur.fail_streak;
  }

  // 状态转换时的任务联动：down 触发恢复脚本 / up 触发善后脚本。联动任务往往就是
  // 停用定时调度、只留给联动用的，因此不受任务 enabled 状态限制。
  let linkJobName: string | null = null;
  let linkError: string | null = null;
  const linkJobId = downTransition
    ? monitor.on_down_job_id
    : upTransition
      ? monitor.on_up_job_id
      : null;
  if (linkJobId) {
    const job = await env.DB.prepare("SELECT id, name FROM jobs WHERE id=?")
      .bind(linkJobId)
      .first<{ id: number; name: string }>();
    if (!job) {
      linkError = "联动任务不存在（可能已被删除）";
    } else {
      const r = await triggerJobOnce(env, linkJobId, "monitor", budget);
      if ("notFound" in r) linkError = "联动任务不存在";
      else if (!r.ok) linkError = r.error ?? "触发失败";
      else linkJobName = job.name;
    }
  }

  // 状态转换时的 URL 触发：与联动任务并行独立，任一失败不影响另一个。
  let linkUrlLabel: string | null = null;
  let linkUrlError: string | null = null;
  const linkUrl = downTransition
    ? monitor.on_down_url
    : upTransition
      ? monitor.on_up_url
      : null;
  if (linkUrl) {
    const r = await triggerLinkUrl(linkUrl, fetchFn, budget);
    if (r.ok) linkUrlLabel = r.label;
    else linkUrlError = r.error ?? "访问失败";
  }
  return { result, downTransition, upTransition, failStreak, linkJobName, linkError, linkUrlLabel, linkUrlError };
}

/** 监控级渠道选择：notify=0 关闭；channel_ids 为 JSON 数组多选；NULL/空/损坏 = 全部渠道 */
function monitorNotifyTargets(monitor: MonitorRow, channels: ChannelRow[]): ChannelRow[] {
  if (monitor.notify !== 1) return [];
  if (!monitor.notify_channel_ids) return channels;
  try {
    const ids = JSON.parse(monitor.notify_channel_ids) as unknown;
    if (!Array.isArray(ids) || ids.length === 0) return channels;
    const set = new Set(ids.filter((x): x is number => typeof x === "number"));
    return channels.filter((ch) => set.has(ch.id)); // 所选渠道全被删时为空 → 不发送
  } catch {
    return channels; // JSON 损坏按全部兜底
  }
}

/** 下次探测时间的三种结论：ok=按规则算出；invalid=schedule_json 损坏；
 * fallback=schedule_json 为 NULL，用旧 interval_seconds 回落。 */
export type NextProbe =
  | { kind: "ok"; nextRunAt: number }
  | { kind: "invalid" }
  | { kind: "fallback" };

/**
 * 按 schedule_json 算下次探测时间（与任务调度同规则，cron 按 monitor.timezone
 * 算墙上时间；script 不支持，视为损坏）。算出的时间仍在过去（停机/漏跑积压）
 * 时从 now 重算快进，本轮立即补探一次，之后恢复正常节奏。
 */
export function nextProbeAt(
  monitor: Pick<MonitorRow, "schedule_json" | "next_run_at" | "timezone">,
  now: number,
): NextProbe {
  if (!monitor.schedule_json) return { kind: "fallback" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(monitor.schedule_json);
  } catch {
    return { kind: "invalid" };
  }
  const v = validateSchedule(parsed);
  if (!v.ok || v.rule.type === "script") return { kind: "invalid" };
  let next = computeNextRun(v.rule, monitor.next_run_at, Math.random, monitor.timezone ?? undefined);
  if (next <= now) next = computeNextRun(v.rule, now, Math.random, monitor.timezone ?? undefined);
  return { kind: "ok", nextRunAt: next };
}

export async function runDueMonitors(
  env: Env,
  now: number = Date.now(),
  ctx?: WaitUntilHost,
  // 一次唤醒的共享子请求预算（见 budget.ts）；不传时行为与改造前一致
  budget?: SubrequestBudget,
  // 调用方已读的通知渠道（整轮复用，省一次 D1 读）；不传时自己读
  sharedChannels?: ChannelRow[],
): Promise<{ probed: number; down: number }> {
  const due = await env.DB.prepare(
    "SELECT * FROM monitors WHERE enabled=1 AND next_run_at<=? ORDER BY next_run_at ASC LIMIT ?",
  )
    .bind(now, PROBES_PER_WAKE)
    .all<MonitorRow>();
  const rows = due.results ?? [];

  // 渠道读失败视同无渠道：照常探测，只是不发通知（同任务调度的取舍）
  let channels: ChannelRow[] = sharedChannels ?? [];
  if (!sharedChannels) {
    try {
      channels = await getChannels(env);
    } catch { /* 视同无渠道 */ }
  }
  const notifications: Array<{ channels: ChannelRow[]; payload: NotifyPayload }> = [];

  let probed = 0;
  let down = 0;

  async function processMonitor(monitor: MonitorRow): Promise<void> {
    try {
      // 暂停窗口内：跳过本轮探测（不请求不记心跳），下次探测直接排到窗口结束之后
      if (inPauseWindow(monitor, now)) {
        const endsAt = pauseEndsAt(monitor, now);
        if (endsAt !== null) {
          await env.DB.prepare("UPDATE monitors SET next_run_at=?, updated_at=? WHERE id=?")
            .bind(endsAt, now, monitor.id).run();
        }
        return;
      }
      // 调度规则：schedule_json 为准；损坏 → next_run_at 推进 +30 分钟降温、
      // 本轮跳过探测（复用乐观锁，不与并发认领冲突）；NULL → 回落 interval_seconds。
      const probe = nextProbeAt(monitor, now);
      let newNext: number;
      if (probe.kind === "invalid") {
        await env.DB.prepare(
          "UPDATE monitors SET next_run_at=?, updated_at=? WHERE id=? AND next_run_at=? AND enabled=1",
        )
          .bind(now + 30 * 60_000, now, monitor.id, monitor.next_run_at)
          .run();
        return;
      }
      newNext = probe.kind === "ok"
        ? probe.nextRunAt
        : now + monitor.interval_seconds * 1000;
      // 预算预占须在认领之前：耗尽时跳过本轮且不落库（保持到期，下分钟再探）
      if (budget && !budget.tryAcquire()) return;
      // 乐观锁认领：先推进 next_run_at 再探测，多 isolate 并发时只有一个实例执行
      const claim = await env.DB.prepare(
        "UPDATE monitors SET next_run_at=?, updated_at=? WHERE id=? AND next_run_at=? AND enabled=1",
      )
        .bind(newNext, now, monitor.id, monitor.next_run_at)
        .run();
      if ((claim.meta.changes ?? 0) !== 1) return;

      const outcome = await probeAndRecord(env, monitor, now, "schedule", fetch, budget, !!budget);
      probed++;
      if (outcome.result.status === "down") down++;
      const mChannels = monitorNotifyTargets(monitor, channels);
      if (outcome.downTransition) {
        if (mChannels.length > 0) {
          notifications.push({
            channels: mChannels,
            payload: notifyMonitorDown({
              name: monitor.name,
              error: outcome.result.error,
              linkJobName: outcome.linkJobName,
              linkUrlLabel: outcome.linkUrlLabel,
            }),
          });
          // 联动触发失败也是无人值守事故，走同一组渠道告警（notify 关闭时静默）
          if (outcome.linkError) {
            notifications.push({
              channels: mChannels,
              payload: notifyLinkJobFailed({
                name: monitor.name,
                error: outcome.linkError,
              }),
            });
          }
          if (outcome.linkUrlError) {
            notifications.push({
              channels: mChannels,
              payload: notifyLinkUrlFailed({
                name: monitor.name,
                error: outcome.linkUrlError,
              }),
            });
          }
        }
      }
      if (outcome.upTransition && mChannels.length > 0) {
        notifications.push({
          channels: mChannels,
          payload: notifyMonitorUp({
            name: monitor.name,
            httpStatus: outcome.result.http_status,
            latencyMs: outcome.result.latency_ms,
            linkJobName: outcome.linkJobName,
            linkUrlLabel: outcome.linkUrlLabel,
          }),
        });
        if (outcome.linkUrlError) {
          notifications.push({
            channels: mChannels,
            payload: notifyLinkUrlFailed({
              name: monitor.name,
              error: outcome.linkUrlError,
            }),
          });
        }
      }
    } catch (e) {
      // 预算在临界点耗尽：探测未开始，静默跳过不落库、不计 down
      if (e instanceof BudgetExhaustedError) return;
      down++;
      // 落库/联动阶段抛错时本轮结果丢失，写一条降级心跳保底可查；
      // next_run_at 已在认领时推进，不会热循环。
      try {
        await env.DB.prepare(
          "INSERT INTO heartbeats (monitor_id, created_at, status, http_status, latency_ms, error_message) VALUES (?,?,?,?,?,?)",
        )
          .bind(monitor.id, now, "down", null, null, `调度器内部错误: ${(e as Error).message}`.slice(0, 500))
          .run();
      } catch { /* 保底也失败就等下轮 */ }
    }
  }

  // 有界并发：探测超时上限 30s（timeout_ms 校验上界），并发 5 保证最坏情况下
  // 20 个监控也不会拖满 cron 触发的墙钟窗口。
  let next = 0;
  async function worker(): Promise<void> {
    while (next < rows.length) {
      const monitor = rows[next++];
      await processMonitor(monitor);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(PROBE_CONCURRENCY, rows.length) }, () => worker()),
  );

  // 通知在探测收尾后统一发送（有 ctx 挂 waitUntil，无 ctx 就地等待）；
  // allSettled 保证单条失败不影响其余。
  const tail = (async () => {
    if (notifications.length > 0 && channels.length > 0) {
      const sends: Promise<boolean>[] = [];
      for (const n of notifications) {
        for (const ch of n.channels) sends.push(sendNotify(ch, n.payload, fetch, 8_000, budget));
      }
      await Promise.allSettled(sends);
    }
  })();
  if (ctx) ctx.waitUntil(tail);
  else await tail;

  // 心跳保留期清理：每监控每天最多 1440 条（1 分钟粒度），默认 30 天。
  // 只在每小时第一分钟跑且单批封顶 10000 行（同 runs 清理，防每分钟
  // 空删 + 积压无界删除尖峰）。清理失败不影响本轮探测结果。
  if (Math.floor(now / 60_000) % 60 === 0) {
    try {
      const configured = Number(await getSetting(env, KEY_HEARTBEATS_RETENTION));
      const retentionDays = Number.isFinite(configured) && configured > 0
        ? configured
        : DEFAULT_HEARTBEAT_RETENTION_DAYS;
      await env.DB.prepare(
        "DELETE FROM heartbeats WHERE id IN (SELECT id FROM heartbeats WHERE created_at < ? ORDER BY created_at ASC LIMIT 10000)",
      )
        .bind(now - retentionDays * 24 * 3600 * 1000)
        .run();
    } catch { /* 清理失败时忽略，下小时重试 */ }
  }

  return { probed, down };
}
