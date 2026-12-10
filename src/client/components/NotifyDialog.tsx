import { useEffect, useState } from "react";
import { del, errText, get, post, put } from "../api";
import { useToast } from "./Toast";
import { CHANNEL_TYPE_LABEL, type Channel } from "../types";
import { Badge, Button, Dialog, Field, Input, NumInput, Skeleton, useConfirm } from "../ui";
import { validateName } from "../utils/validate";
import {
  ArrowLeft, BellRing, Building2, Layers, MessageCircle, Pencil, Plus, Radio,
  Search, Send, Smartphone, Trash2, Webhook, Zap, type LucideIcon,
} from "../ui/icons";

type ChannelType = Channel["type"];

type ChannelView = { id: number; name: string; type: ChannelType; url: string };

type FieldDef = { key: string; label: string; placeholder: string; required?: boolean };
type ChannelMeta = {
  value: ChannelType;
  desc: string;
  category: "办公协作" | "移动推送" | "基础服务";
  icon: LucideIcon;
  iconCls: string;
  fields: FieldDef[];
  compose: (f: Record<string, string>) => string;
  parse: (url: string) => Record<string, string> | null;
};

const trimSlash = (s: string) => s.trim().replace(/\/+$/, "");
const withHttps = (s: string) => (/^https?:\/\//.test(s.trim()) ? trimSlash(s) : `https://${trimSlash(s)}`);

/** 渠道目录（参考 baihu-panel 的选择/配置两步式）：配置字段在保存时拼成后端单 URL */
const CHANNELS: ChannelMeta[] = [
  {
    value: "telegram", desc: "TG 机器人", category: "移动推送", icon: Send, iconCls: "bg-sky-500/10 text-sky-500",
    fields: [
      { key: "token", label: "Bot Token", placeholder: "从 @BotFather 获取", required: true },
      { key: "chat_id", label: "Chat ID", placeholder: "聊天/群组 ID", required: true },
      { key: "api", label: "API 地址", placeholder: "自定义 API 地址，留空使用官方" },
    ],
    compose: (f) => `${withHttps(f.api || "https://api.telegram.org")}/bot${f.token.trim()}/sendMessage?chat_id=${encodeURIComponent(f.chat_id.trim())}`,
    parse: (url) => {
      const m = url.match(/^(https?:\/\/[^/]+)\/bot([^/]+)\/sendMessage\?chat_id=([^&]+)/);
      return m ? { api: m[1] === "https://api.telegram.org" ? "" : m[1], token: m[2], chat_id: decodeURIComponent(m[3]) } : null;
    },
  },
  {
    value: "bark", desc: "iOS 极速通知", category: "移动推送", icon: Smartphone, iconCls: "bg-blue-500/10 text-blue-500",
    fields: [
      { key: "key", label: "设备 Key", placeholder: "Bark App 内复制的 Key", required: true },
      { key: "server", label: "服务器地址", placeholder: "自建服务器地址，留空使用 api.day.app" },
    ],
    compose: (f) => `${withHttps(f.server || "https://api.day.app")}/${f.key.trim()}`,
    parse: (url) => {
      const m = url.match(/^(https?:\/\/[^/]+)\/(.+)$/);
      return m ? { server: m[1] === "https://api.day.app" ? "" : m[1], key: m[2] } : null;
    },
  },
  {
    value: "dingtalk", desc: "钉钉群机器人", category: "办公协作", icon: MessageCircle, iconCls: "bg-sky-500/10 text-sky-600",
    fields: [
      { key: "access_token", label: "Access Token", placeholder: "机器人 Webhook 里的 access_token", required: true },
      { key: "secret", label: "加签密钥", placeholder: "安全设置选「加签」时填 SEC…，否则留空" },
    ],
    compose: (f) => `https://oapi.dingtalk.com/robot/send?access_token=${encodeURIComponent(f.access_token.trim())}${f.secret.trim() ? `&secret=${encodeURIComponent(f.secret.trim())}` : ""}`,
    parse: (url) => {
      try {
        const u = new URL(url);
        const t = u.searchParams.get("access_token");
        return t ? { access_token: t, secret: u.searchParams.get("secret") ?? "" } : null;
      } catch { return null; }
    },
  },
  {
    value: "wecom", desc: "群机器人 Webhook", category: "办公协作", icon: Building2, iconCls: "bg-emerald-500/10 text-emerald-600",
    fields: [{ key: "key", label: "Webhook Key", placeholder: "群机器人地址里的 key", required: true }],
    compose: (f) => `https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=${encodeURIComponent(f.key.trim())}`,
    parse: (url) => {
      try {
        const k = new URL(url).searchParams.get("key");
        return k ? { key: k } : null;
      } catch { return null; }
    },
  },
  {
    value: "feishu", desc: "飞书群机器人", category: "办公协作", icon: Send, iconCls: "bg-teal-500/10 text-teal-500",
    fields: [{ key: "hook", label: "Webhook 地址", placeholder: "https://open.feishu.cn/open-apis/bot/v2/hook/…", required: true }],
    compose: (f) => f.hook.trim(),
    parse: (url) => ({ hook: url }),
  },
  {
    value: "pushplus", desc: "微信公众号推送", category: "移动推送", icon: Plus, iconCls: "bg-emerald-500/10 text-emerald-500",
    fields: [
      { key: "token", label: "Token", placeholder: "pushplus.plus 个人中心获取", required: true },
      { key: "topic", label: "群组编码", placeholder: "群组推送时填，留空发给自己" },
    ],
    compose: (f) => `https://www.pushplus.plus/send?token=${encodeURIComponent(f.token.trim())}${f.topic.trim() ? `&topic=${encodeURIComponent(f.topic.trim())}` : ""}`,
    parse: (url) => {
      try {
        const u = new URL(url);
        const t = u.searchParams.get("token");
        return t ? { token: t, topic: u.searchParams.get("topic") ?? "" } : null;
      } catch { return null; }
    },
  },
  {
    value: "serverchan", desc: "微信/多端推送", category: "移动推送", icon: Zap, iconCls: "bg-amber-500/10 text-amber-500",
    fields: [{ key: "sendkey", label: "SendKey", placeholder: "sct.ftqq.com 获取", required: true }],
    compose: (f) => `https://sctapi.ftqq.com/${f.sendkey.trim()}.send`,
    parse: (url) => {
      const m = url.match(/\/([^/]+)\.send(?:\?|$)/);
      return m ? { sendkey: m[1] } : null;
    },
  },
  {
    value: "pushme", desc: "轻量多端推送", category: "移动推送", icon: BellRing, iconCls: "bg-yellow-500/10 text-yellow-600",
    fields: [{ key: "push_key", label: "Push Key", placeholder: "PushMe App 内获取", required: true }],
    compose: (f) => `https://push.i-i.me/?push_key=${encodeURIComponent(f.push_key.trim())}`,
    parse: (url) => {
      try {
        const k = new URL(url).searchParams.get("push_key");
        return k ? { push_key: k } : null;
      } catch { return null; }
    },
  },
  {
    value: "gotify", desc: "私有消息推送", category: "基础服务", icon: Layers, iconCls: "bg-indigo-500/10 text-indigo-500",
    fields: [
      { key: "server", label: "服务器地址", placeholder: "https://gotify.example.com", required: true },
      { key: "token", label: "应用 Token", placeholder: "Gotify 面板 Apps 里创建应用后获取", required: true },
    ],
    compose: (f) => `${withHttps(f.server)}/message?token=${encodeURIComponent(f.token.trim())}`,
    parse: (url) => {
      const m = url.match(/^(https?:\/\/[^/]+)\/message\?token=([^&]+)/);
      return m ? { server: m[1], token: decodeURIComponent(m[2]) } : null;
    },
  },
  {
    value: "ntfy", desc: "Pub/Sub 极简推送", category: "基础服务", icon: Radio, iconCls: "bg-rose-500/10 text-rose-500",
    fields: [
      { key: "topic", label: "Topic", placeholder: "订阅主题名", required: true },
      { key: "server", label: "服务器地址", placeholder: "自建服务器地址，留空使用 ntfy.sh" },
      { key: "token", label: "访问令牌", placeholder: "需要鉴权时填 tk_…，否则留空" },
    ],
    compose: (f) => `${withHttps(f.server || "https://ntfy.sh")}/${f.topic.trim()}${f.token.trim() ? `?token=${encodeURIComponent(f.token.trim())}` : ""}`,
    parse: (url) => {
      try {
        const u = new URL(url);
        const topic = u.pathname.replace(/^\//, "");
        return topic ? { server: u.origin === "https://ntfy.sh" ? "" : u.origin, topic, token: u.searchParams.get("token") ?? "" } : null;
      } catch { return null; }
    },
  },
  {
    value: "generic", desc: "自定义 Webhook", category: "基础服务", icon: Webhook, iconCls: "bg-violet-500/10 text-violet-500",
    fields: [{ key: "url", label: "Webhook 地址", placeholder: "https://example.com/webhook", required: true }],
    compose: (f) => f.url.trim(),
    parse: (url) => ({ url }),
  },
];

const CATEGORIES = ["全部", "办公协作", "移动推送", "基础服务"] as const;

const TYPE_LABEL = CHANNEL_TYPE_LABEL;

/** 消息样例：与 monitor_down 事件的实际推送文案一致（纯文本渠道的最终观感） */
const SAMPLE_NOTIFY = [
  "[内网管理后台] [🔴 离线] 探测超时（10s 无响应）",
  "已联动触发「故障自动重启」",
].join("\n");

/**
 * 通知渠道管理：渠道列表 + 选择渠道（卡片网格）/ 配置渠道（按类型字段）两步式，
 * 参考 baihu-panel；字段保存时拼成后端单 URL。另含单渠道测试 + 全局自动停用阈值。
 */
export default function NotifyDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [channels, setChannels] = useState<ChannelView[] | null>(null);
  const [threshold, setThreshold] = useState(0);
  const [thresholdDraft, setThresholdDraft] = useState(0);
  const [savingThreshold, setSavingThreshold] = useState(false);
  /** null = 列表；"pick" = 选择渠道；"new" = 配置新渠道；对象 = 编辑 */
  const [editing, setEditing] = useState<ChannelView | "new" | "pick" | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<ChannelType>("telegram");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("全部");
  const [busy, setBusy] = useState(false);
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});

  async function load() {
    try {
      const [chs, cfg] = await Promise.all([
        get<{ channels: ChannelView[] }>("/api/notify/channels"),
        get<{ auto_pause_threshold: number }>("/api/notify/config"),
      ]);
      setChannels(chs.channels);
      setThreshold(cfg.auto_pause_threshold);
      setThresholdDraft(cfg.auto_pause_threshold);
    } catch (e) {
      toast(errText(e), "err");
    }
  }

  useEffect(() => {
    if (open) void load();
  }, [open]);

  function close() {
    onClose();
    setEditing(null);
    setFieldErr({}); setBusy(false);
  }

  function openPick() {
    setSearch(""); setCategory("全部");
    setEditing("pick");
  }

  function pickType(t: ChannelType) {
    setType(t);
    setName(TYPE_LABEL[t]);
    setFields({});
    setFieldErr({});
    setEditing("new");
  }

  function openEdit(ch: ChannelView) {
    const meta = CHANNELS.find((c) => c.value === ch.type);
    setEditing(ch);
    setName(ch.name); setType(ch.type);
    setFields(meta?.parse(ch.url) ?? {});
    setFieldErr({});
  }

  async function saveChannel() {
    const meta = CHANNELS.find((c) => c.value === type)!;
    const errs: Record<string, string> = {};
    const nameErr = validateName(name, "渠道名称");
    if (nameErr) errs.name = nameErr;
    for (const f of meta.fields) {
      if (f.required && !(fields[f.key] ?? "").trim()) errs[f.key] = `${f.label}必填`;
    }
    const url = meta.compose(fields);
    if (!Object.keys(errs).length && !/^https:\/\//.test(url)) errs[meta.fields[0].key] = "地址须以 https:// 开头";
    setFieldErr(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      if (editing === "new") {
        await post("/api/notify/channels", { name: name.trim(), type, url });
        toast("渠道已添加");
      } else if (editing !== null && editing !== "pick") {
        await put(`/api/notify/channels/${editing.id}`, { name: name.trim(), type, url });
        toast("渠道已更新");
      }
      setEditing(null);
      await load();
    } catch (e) {
      toast(errText(e), "err");
    } finally {
      setBusy(false);
    }
  }

  async function testChannel(ch: ChannelView) {
    setBusy(true);
    try {
      await post(`/api/notify/channels/${ch.id}/test`);
      toast(`测试消息已发送到「${ch.name}」，请到对应渠道查收`);
    } catch (e) {
      toast(errText(e), "err");
    } finally {
      setBusy(false);
    }
  }

  async function removeChannel(ch: ChannelView) {
    const ok = await confirm({
      title: `删除渠道「${ch.name}」？`,
      description: "正在使用该渠道的任务将不再收到推送（任务仍正常调度）。",
      confirmText: "删除",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await del(`/api/notify/channels/${ch.id}`);
      toast("渠道已删除");
      await load();
    } catch (e) {
      toast(errText(e), "err");
    }
  }

  async function saveThreshold() {
    const t = Number(thresholdDraft);
    if (!Number.isInteger(t) || t < 0 || t > 100) {
      toast("阈值必须是 0-100 的整数（0 = 不自动停用）", "err");
      return;
    }
    setSavingThreshold(true);
    try {
      await put("/api/notify/config", { auto_pause_threshold: t });
      setThreshold(t);
      toast("自动停用阈值已保存");
    } catch (e) {
      toast(errText(e), "err");
    } finally {
      setSavingThreshold(false);
    }
  }

  const meta = CHANNELS.find((c) => c.value === type)!;
  const MetaIcon = meta.icon;
  const visible = CHANNELS.filter((c) =>
    (category === "全部" || c.category === category) &&
    (!search.trim() || `${TYPE_LABEL[c.value]} ${c.desc}`.toLowerCase().includes(search.trim().toLowerCase())));

  return (
    <Dialog open={open} onClose={close}
      title={editing === "pick" ? "选择通知渠道" : editing === null ? "通知设置" : "配置通知渠道"}
      width={editing === "pick" ? "max-w-2xl" : "max-w-lg"}
      footer={editing === null ? (
        <Button variant="secondary" onClick={close}>关闭</Button>
      ) : editing === "pick" ? (
        <Button variant="secondary" onClick={() => setEditing(null)}>取消</Button>
      ) : (
        <>
          {editing === "new" && (
            <Button variant="secondary" onClick={openPick} icon={<ArrowLeft className="size-3.5" />}>上一步</Button>
          )}
          <Button variant="secondary" onClick={() => setEditing(null)}>取消</Button>
          <Button variant="primary" loading={busy} onClick={() => void saveChannel()}>保存</Button>
        </>
      )}>
      {editing === "pick" ? (
        <div>
          <p className="-mt-1 mb-3 text-sm text-fg-muted">点击选择您需要接入的消息推送服务</p>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
              <Input aria-label="搜索渠道" value={search} placeholder="搜索渠道，如 微信、钉钉、Server酱"
                className="pl-8" onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div className="flex rounded-lg bg-surface p-0.5">
              {CATEGORIES.map((c) => (
                <button key={c} type="button" onClick={() => setCategory(c)}
                  className={`rounded-md px-2.5 py-1 text-xs transition-colors ${category === c ? "bg-panel font-medium text-fg shadow-sm" : "text-fg-muted hover:text-fg"}`}>
                  {c}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {visible.map((c) => {
              const Icon = c.icon;
              return (
                <button key={c.value} type="button" onClick={() => pickType(c.value)}
                  className="flex items-center gap-2.5 rounded-xl border border-border px-3 py-2.5 text-left transition-colors hover:border-fg-subtle hover:bg-panel-hover">
                  <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${c.iconCls}`}>
                    <Icon className="size-4.5" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-fg">{TYPE_LABEL[c.value]}</span>
                    <span className="block truncate text-xs text-fg-subtle">{c.desc}</span>
                  </span>
                </button>
              );
            })}
            {visible.length === 0 && (
              <p className="col-span-full py-6 text-center text-sm text-fg-subtle">没有匹配的渠道</p>
            )}
          </div>
        </div>
      ) : editing === null ? (
        <div className="space-y-6">
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">通知渠道</h3>
              <Button size="sm" variant="secondary" onClick={openPick} icon={<Plus className="size-3.5" />}>添加</Button>
            </div>
            {channels === null ? (
              <div className="space-y-2" aria-busy="true">
                <Skeleton className="h-14 w-full rounded-lg" />
                <Skeleton className="h-14 w-full rounded-lg" />
              </div>
            ) : channels.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border py-6 text-center text-sm text-fg-subtle">
                还没有渠道，点右上角「添加」创建第一个
              </p>
            ) : (
              <div className="divide-y divide-border/60 rounded-lg border border-border">
                {channels.map((ch) => {
                  const m = CHANNELS.find((c) => c.value === ch.type);
                  const Icon = m?.icon ?? BellRing;
                  return (
                    <div key={ch.id} className="flex items-center gap-3 px-3 py-2.5">
                      <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${m?.iconCls ?? "bg-surface text-fg-muted"}`}>
                        <Icon className="size-4.5" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-fg">{ch.name}</span>
                          <Badge>{TYPE_LABEL[ch.type]}</Badge>
                        </div>
                        <p className="mt-0.5 truncate font-mono text-xs text-fg-subtle" title={ch.url}>{ch.url}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void testChannel(ch)}>测试</Button>
                        <button type="button" aria-label={`编辑「${ch.name}」`} title="编辑"
                          className="rounded-md p-1.5 text-fg-muted transition-colors hover:bg-panel-hover hover:text-fg"
                          onClick={() => openEdit(ch)}>
                          <Pencil className="size-4" aria-hidden />
                        </button>
                        <button type="button" aria-label={`删除「${ch.name}」`} title="删除"
                          className="rounded-md p-1.5 text-fg-muted transition-colors hover:bg-danger-soft hover:text-danger"
                          onClick={() => void removeChannel(ch)}>
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-subtle">自动停用</h3>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-fg">同一任务连续失败</span>
              <div className="w-16">
                <NumInput aria-label="连续失败次数" min={0} max={100}
                  value={thresholdDraft}
                  onChange={setThresholdDraft} />
              </div>
              <span className="text-sm text-fg">次后自动停用并发送通知</span>
              <Button size="sm" variant="secondary" loading={savingThreshold} onClick={() => void saveThreshold()}
                disabled={thresholdDraft === threshold}>保存</Button>
            </div>
            <p className="mt-1.5 text-xs text-fg-subtle">
              仅统计定时触发的失败，成功即清零重新计数；设为 0 表示不自动停用。
            </p>
          </section>

          <details className="rounded-lg border border-border px-3 py-2.5">
            <summary className="cursor-pointer text-xs font-medium text-fg-muted">消息格式预览</summary>
            <pre className="mt-2 overflow-x-auto rounded-md bg-surface px-3 py-2 font-mono text-xs whitespace-pre-wrap text-fg-muted">{SAMPLE_NOTIFY}</pre>
            <p className="mt-2 text-xs text-fg-subtle">
              每条通知一行：「[对象名] [状态] 原因」，状态带 emoji（🔴 离线、✅ 恢复、❌ 失败、⛔ 自动停用、🔑 PAT
              失效、🔔 测试）；仅联动触发这类罕见信息才另起一行。企业微信、钉钉与 Telegram 渠道首行加粗，其余为纯文本。
            </p>
          </details>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void saveChannel(); }} noValidate>
          <p className="-mt-1 mb-3 text-sm text-fg-muted">配置推送参数并绑定消息通知</p>
          <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-border px-3 py-2.5">
            <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${meta.iconCls}`}>
              <MetaIcon className="size-4.5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="truncate text-sm font-medium text-fg">{TYPE_LABEL[type]}</span>
                <Badge>{meta.category}</Badge>
              </span>
              <span className="block truncate text-xs text-fg-subtle">{meta.desc}</span>
            </span>
            {editing === "new" && (
              <button type="button" onClick={openPick}
                className="flex shrink-0 items-center gap-1 text-xs text-fg-muted transition-colors hover:text-fg">
                <ArrowLeft className="size-3.5" aria-hidden />更换渠道
              </button>
            )}
          </div>
          <Field label="名称" error={fieldErr.name ?? null}>
            {({ id, describedBy }) => (
              <Input id={id} aria-describedby={describedBy} invalid={!!fieldErr.name}
                value={name} placeholder="如 运维通知"
                onChange={(e) => setName(e.target.value)} />
            )}
          </Field>
          <p className="mb-2 mt-4 text-xs font-medium text-fg-subtle">参数配置</p>
          {meta.fields.map((f) => (
            <Field key={f.key} label={f.required ? `${f.label} *` : f.label} error={fieldErr[f.key] ?? null}>
              {({ id, describedBy }) => (
                <Input id={id} aria-describedby={describedBy} invalid={!!fieldErr[f.key]}
                  value={fields[f.key] ?? ""} placeholder={f.placeholder}
                  onChange={(e) => setFields((prev) => ({ ...prev, [f.key]: e.target.value }))} />
              )}
            </Field>
          ))}
          {typeof editing === "object" && (
            <button type="button" disabled={busy}
              className="text-xs text-fg-muted underline-offset-2 hover:underline"
              onClick={() => { setEditing(null); void testChannel(editing); }}>
              不做修改，先发送测试
            </button>
          )}
        </form>
      )}
    </Dialog>
  );
}
