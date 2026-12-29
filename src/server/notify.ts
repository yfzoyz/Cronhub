// 失败告警 webhook：把任务失败 / 自动停用 / PAT 失效推送到外部渠道。
// 告警是尽力而为——超时单次尝试、任何失败静默返回 false，绝不允许告警
// 故障反过来拖垮或打断调度循环本身。
import { checkPublicUrl } from "./ssrf";
import { drainBody } from "./http";
import type { Env } from "./types";

export type NotifyType =
  | "wecom" | "feishu" | "dingtalk" | "telegram" | "bark"
  | "pushplus" | "serverchan" | "pushme" | "gotify" | "ntfy" | "generic";

const TYPES: NotifyType[] = [
  "wecom", "feishu", "dingtalk", "telegram", "bark",
  "pushplus", "serverchan", "pushme", "gotify", "ntfy", "generic",
];

export function isNotifyType(v: unknown): v is NotifyType {
  return typeof v === "string" && (TYPES as string[]).includes(v);
}

export type ChannelRow = {
  id: number;
  name: string;
  type: NotifyType;
  url: string;
  created_at: number;
  updated_at: number;
};

export async function getChannels(env: Env): Promise<ChannelRow[]> {
  const rows = await env.DB.prepare("SELECT * FROM notify_channels ORDER BY id").all<ChannelRow>();
  return rows.results ?? [];
}

export async function getChannel(env: Env, id: number): Promise<ChannelRow | null> {
  const row = await env.DB.prepare("SELECT * FROM notify_channels WHERE id=?").bind(id).first<ChannelRow>();
  return row ?? null;
}

export type NotifyPayload = {
  event:
    | "job_failed"
    | "job_auto_paused"
    | "account_invalid"
    | "workflow_failed"
    | "monitor_down"
    | "monitor_up"
    | "test";
  title: string;
  body: string;
  /** 仪表盘链接：Telegram 做成按钮，其余渠道附在正文末行 */
  link?: string;
};

const JSON_HEADERS = { "Content-Type": "application/json" };

/** Telegram parse_mode=HTML 下的正文转义：错误信息常含 URL 与尖括号 */
function escHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** 渠道适配：统一转成各平台 webhook 的请求体。第一行（标题）加粗、正文原样，
 * 正文为空时输出单行消息。emoji 状态嵌在方括号里，各渠道观感一致。
 * 渠道配置只有一个 URL 字段，令牌等参数都编码在 URL 里（见 NotifyDialog 提示）。
 * 渠道清单参考 baihu-panel（engigu/baihu-panel），只收单 URL 能配的简单渠道；
 * 邮件/短信/企业微信应用/微信公众号/WxPusher/VoceChat 等多字段的未收。 */
export async function buildNotifyRequest(cfg: { type: NotifyType; url: string }, p: NotifyPayload): Promise<{ url: string; headers: Record<string, string>; body: string }> {
  // Telegram 用按钮承载链接，其余渠道把链接附在正文末行
  if (p.link && cfg.type !== "telegram" && cfg.type !== "generic") {
    p = { ...p, body: p.body ? `${p.body}\nActions Cronhub 仪表盘: ${p.link}` : `Actions Cronhub 仪表盘: ${p.link}` };
  }
  const text = p.body ? `${p.title}\n${p.body}` : p.title;
  const form = (fields: Record<string, string>) => ({
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });
  switch (cfg.type) {
    case "wecom": // 企业微信群机器人：支持 markdown，首行加粗即可，正文保持简洁换行
      return { url: cfg.url, headers: JSON_HEADERS, body: JSON.stringify({ msgtype: "markdown", markdown: { content: p.body ? `**${p.title}**\n${p.body}` : `**${p.title}**` } }) };
    case "feishu": // 飞书自定义机器人：text 消息不渲染 markdown，纯文本单行已足够清晰
      return { url: cfg.url, headers: JSON_HEADERS, body: JSON.stringify({ msg_type: "text", content: { text } }) };
    case "dingtalk": { // 钉钉群机器人；URL 可带 &secret=SEC…（加签），发送前剥掉并换算 timestamp/sign
      const u = new URL(cfg.url);
      const secret = u.searchParams.get("secret");
      u.searchParams.delete("secret");
      if (secret) {
        const ts = Date.now();
        const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
        const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}\n${secret}`));
        u.searchParams.set("timestamp", String(ts));
        u.searchParams.set("sign", btoa(String.fromCharCode(...new Uint8Array(sig))));
      }
      return { url: u.toString(), headers: JSON_HEADERS, body: JSON.stringify({ msgtype: "markdown", markdown: { title: p.title, text: p.body ? `**${p.title}**\n\n${p.body}` : `**${p.title}**` } }) };
    }
    case "telegram":
      // URL 自带 chat_id：https://api.telegram.org/bot<TOKEN>/sendMessage?chat_id=<ID>
      return { url: cfg.url, headers: JSON_HEADERS, body: JSON.stringify({ text: p.body ? `<b>${escHtml(p.title)}</b>\n${escHtml(p.body)}` : `<b>${escHtml(p.title)}</b>`, parse_mode: "HTML", ...(p.link ? { reply_markup: { inline_keyboard: [[{ text: "Actions Cronhub 仪表盘", url: p.link }]] } } : {}) }) };
    case "bark": // Bark（iOS 推送），url 形如 https://api.day.app/<deviceKey>
      return { url: cfg.url, headers: JSON_HEADERS, body: JSON.stringify({ title: p.title, body: p.body, group: "Cronhub" }) };
    case "pushplus": { // PushPlus：https://www.pushplus.plus/send?token=<TOKEN>（可带 topic/channel）
      const u = new URL(cfg.url);
      const token = u.searchParams.get("token") ?? "";
      const topic = u.searchParams.get("topic");
      const channel = u.searchParams.get("channel");
      u.search = "";
      return { url: u.toString(), headers: JSON_HEADERS, body: JSON.stringify({ token, title: p.title, content: p.body || p.title, ...(topic ? { topic } : {}), ...(channel ? { channel } : {}) }) };
    }
    case "serverchan": // Server酱：https://sctapi.ftqq.com/<SendKey>.send
      return { url: cfg.url, ...form({ title: p.title, desp: p.body }) };
    case "pushme": { // PushMe：https://push.i-i.me/?push_key=<KEY>
      const u = new URL(cfg.url);
      const pushKey = u.searchParams.get("push_key") ?? "";
      u.search = "";
      return { url: u.toString(), ...form({ push_key: pushKey, title: p.title, content: p.body }) };
    }
    case "gotify": // Gotify：https://<host>/message?token=<TOKEN>
      return { url: cfg.url, headers: JSON_HEADERS, body: JSON.stringify({ title: p.title, message: p.body || p.title, priority: 5 }) };
    case "ntfy": { // ntfy：https://ntfy.sh/<topic>（可带 ?token=tk_…）
      const u = new URL(cfg.url);
      const token = u.searchParams.get("token");
      u.search = "";
      const title64 = btoa(String.fromCharCode(...new TextEncoder().encode(p.title)));
      return {
        url: u.toString(),
        headers: { "Content-Type": "text/plain; charset=utf-8", Title: `=?utf-8?B?${title64}?=`, Priority: "4", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: p.body || p.title,
      };
    }
    case "generic": // 通用 JSON POST，原文透传全部字段
      return { url: cfg.url, headers: JSON_HEADERS, body: JSON.stringify(p) };
  }
}

export async function sendNotify(
  cfg: { type: NotifyType; url: string },
  payload: NotifyPayload,
  fetchFn: typeof fetch = fetch,
  timeoutMs = 8_000,
): Promise<boolean> {
  const req = await buildNotifyRequest(cfg, payload);
  // 发送前复验 SSRF（防存量脏数据）；重定向不跟随，防 302 跳内网
  if (!checkPublicUrl(req.url, true).ok) return false;
  try {
    const res = await fetchFn(req.url, {
      method: "POST",
      headers: req.headers,
      body: req.body,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const ok = res.ok;
    await drainBody(res);
    return ok;
  } catch {
    return false;
  }
}

/** 通知渠道选择：notify=0 关闭；channel_ids 为 JSON 数组多选；NULL/空/损坏 = 全部渠道 */
export function notifyTargets(
  row: { notify: number | null; notify_channel_ids: string | null },
  channels: ChannelRow[],
): ChannelRow[] {
  if (row.notify !== 1) return [];
  if (!row.notify_channel_ids) return channels;
  try {
    const ids = JSON.parse(row.notify_channel_ids) as unknown;
    if (!Array.isArray(ids) || ids.length === 0) return channels;
    const set = new Set(ids.filter((x): x is number => typeof x === "number"));
    return channels.filter((ch) => set.has(ch.id)); // 所选渠道全被删时为空 → 不发送
  } catch {
    return channels; // JSON 损坏按全部兜底
  }
}

/** 待发送的通知：调度器/监控/结果追踪三处收尾共用 */
export type QueuedNotification = { channels: ChannelRow[]; payload: NotifyPayload };

/** 告警收尾统一发送：有渠道才发，单条失败不影响其余（allSettled）。 */
export async function sendNotifications(
  notifications: QueuedNotification[],
  channels: ChannelRow[],
  fetchFn: typeof fetch,
): Promise<void> {
  if (notifications.length === 0 || channels.length === 0) return;
  const sends: Promise<boolean>[] = [];
  for (const n of notifications) {
    for (const ch of n.channels) sends.push(sendNotify(ch, n.payload, fetchFn, 8_000));
  }
  await Promise.allSettled(sends);
}

// ---- 统一文案构造 ----
// 全部事件的文案只有一个源头，版式刻意极简：每条通知一行——
// 「[对象名] [emoji 状态] 原因」，在通知栏一眼读完；仅联动触发这类罕见
// 附加信息才另起一行。调整版式只改这里与 buildNotifyRequest（渠道打包），
// 调用方永远只传结构化字段。

type NotifyEvent = NotifyPayload["event"];

function compose(event: NotifyEvent, line: string, extra?: string, link?: string): NotifyPayload {
  return { event, title: line, body: extra ?? "", ...(link ? { link } : {}) };
}

/** 实例仪表盘链接：实例名是域名才拼（本地/用户名不拼） */
function dashboardLink(instance?: string | null, path = "/monitors"): string | undefined {
  return instance && instance.includes(".") ? `https://${instance}${path}` : undefined;
}

export function notifyJobFailed(p: MonitorNotifyContext & { name: string; error?: string | null }): NotifyPayload {
  return compose("job_failed", `[❌ 触发失败] ${p.name}`, withTime(p, p.error ? [p.error] : []), dashboardLink(p.instance, "/jobs"));
}

export function notifyJobAutoPaused(p: MonitorNotifyContext & { name: string; error?: string | null }): NotifyPayload {
  return compose("job_auto_paused", `[⛔ 已自动停用] ${p.name}`, withTime(p, p.error ? [p.error] : []), dashboardLink(p.instance, "/jobs"));
}

export function notifyWorkflowFailed(p: MonitorNotifyContext & { name: string; conclusion: string; runUrl?: string | null }): NotifyPayload {
  const lines = [`结论: ${p.conclusion}`];
  if (p.runUrl) lines.push(p.runUrl);
  return compose("workflow_failed", `[❌ 执行失败] ${p.name}`, withTime(p, lines), dashboardLink(p.instance, "/runs"));
}

export function notifyAccountInvalid(p: MonitorNotifyContext & { name: string }): NotifyPayload {
  return compose("account_invalid", `[🔑 PAT 已失效] ${p.name}`, withTime(p, ["请到「账号」页更新令牌"]), dashboardLink(p.instance, "/accounts"));
}

export function notifyBackupFailed(p: MonitorNotifyContext & { error: string }): NotifyPayload {
  return compose("job_failed", "[❌ 备份失败] 定时备份", withTime(p, [p.error]), dashboardLink(p.instance, "/"));
}

export function notifyBackupWarning(p: MonitorNotifyContext & { message: string }): NotifyPayload {
  return compose("job_failed", "[⚠️ 备份文件过大] 定时备份", withTime(p, [p.message]), dashboardLink(p.instance, "/"));
}

/** 监控通知上下文：来源实例 + 目标 URL + 时间，多实例同名监控靠这几行分辨。
 *  版式参考探针警报：标题 [状态] 名字，正文 目标/详情/时间，仪表盘按钮标来源实例。 */
export type MonitorNotifyContext = { target?: string | null; instance?: string | null; time?: string | null };

/** 北京时间字符串（通知时间行），如 2026-12-29 07:50:28 CST */
export function formatNotifyTime(now: number): string {
  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")} CST`;
}

function contextLines(p: MonitorNotifyContext, detail?: string | null): string[] {
  const lines: string[] = [];
  if (p.target) lines.push(`目标: ${p.target}`);
  if (detail) lines.push(detail);
  return lines;
}

function withTime(p: MonitorNotifyContext, lines: string[]): string | undefined {
  if (p.time) lines.push(`时间: ${p.time}`);
  return lines.length ? lines.join("\n") : undefined;
}

/** 联动附加行：任务与 URL 触发可同时存在，各占一行；URL 只带脱敏 label */
function linkExtra(p: MonitorNotifyContext & { linkJobName?: string | null; linkUrlLabel?: string | null }, detail?: string | null): string | undefined {
  const lines = contextLines(p, detail);
  if (p.linkJobName) lines.push(`已联动触发「${p.linkJobName}」`);
  if (p.linkUrlLabel) lines.push(`已访问触发URL ${p.linkUrlLabel}`);
  return withTime(p, lines);
}

export function notifyMonitorDown(p: MonitorNotifyContext & { name: string; error?: string | null; linkJobName?: string | null; linkUrlLabel?: string | null }): NotifyPayload {
  return compose("monitor_down", `[🔴 离线] ${p.name}`, linkExtra(p, p.error), dashboardLink(p.instance));
}

export function notifyMonitorUp(p: MonitorNotifyContext & { name: string; httpStatus?: number | null; latencyMs?: number | null; linkJobName?: string | null; linkUrlLabel?: string | null }): NotifyPayload {
  const probe = p.httpStatus != null
    ? `HTTP ${p.httpStatus}${p.latencyMs != null ? ` · ${p.latencyMs}ms` : ""}`
    : null;
  return compose("monitor_up", `[✅ 恢复] ${p.name}`, linkExtra(p, probe), dashboardLink(p.instance));
}

/** 监控联动触发失败：event 复用 job_failed（通用接收端按事件分发），文案独立 */
export function notifyLinkJobFailed(p: MonitorNotifyContext & { name: string; error?: string | null }): NotifyPayload {
  return compose("job_failed", `[❌ 联动触发失败] ${p.name}`, withTime(p, contextLines(p, p.error)), dashboardLink(p.instance));
}

/** 监控 URL 触发失败：event 复用 job_failed，文案独立；error 不含 URL query */
export function notifyLinkUrlFailed(p: MonitorNotifyContext & { name: string; error?: string | null }): NotifyPayload {
  return compose("job_failed", `[❌ URL触发失败] ${p.name}`, withTime(p, contextLines(p, p.error)), dashboardLink(p.instance));
}

export function notifyTest(p: MonitorNotifyContext = {}): NotifyPayload {
  return compose("test", "[🔔 连通正常]", withTime(p, []), dashboardLink(p.instance, "/"));
}
