// 备份与恢复（仅 Node 版有入口，CF 版没有 /api/backup/status，菜单里不显示）。
// 定时备份每天最多一次（内置定时，到点服务器自己跑）；手动备份随时跑，
// 不占每天一次的名额。恢复会把任务、监控、配置和密码都还原成备份那天的
// 样子，恢复前当前数据会自动打回滚包，恢复后站点重启、需要重新登录。
import { useCallback, useEffect, useRef, useState } from "react";
import { errText, get, post } from "../api";
import { Button, Dialog, Field, Input, Switch, Textarea, useConfirm } from "../ui";
import { fmtTimeTz } from "../utils/time";

type Props = { open: boolean; onClose: () => void };

type BackupStatusData = {
  configured: boolean;
  enabled: boolean;
  time: string;
  timezone: string;
  repo: string | null;
  branch: string;
  nextRunAt: number | null;
  lastAt: number | null;
  lastStatus: string | null;
  lastError: string | null;
  running: boolean;
};

type ZipEntry = { name: string; size: number; date: string };
type LegacyEntry = { date: string };
type TarEntry = { name: string; mtime: number; size: number };
type BackupListData = { zips: ZipEntry[]; legacy: LegacyEntry | null; tars: TarEntry[] };

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const POLL_MS = 3_000;

function fmtSize(size: number): string {
  if (size >= 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`;
  if (size >= 1024) return `${Math.round(size / 1024)} KB`;
  return `${size} B`;
}

function statusText(s: string | null): string {
  if (s === "success") return "成功";
  if (s === "failed") return "失败";
  if (s === "running") return "进行中";
  return "还没有备份过";
}

export default function BackupDialog({ open, onClose }: Props) {
  const confirm = useConfirm();
  const [status, setStatus] = useState<BackupStatusData | null>(null);
  const [list, setList] = useState<BackupListData | null>(null);
  const [pubKey, setPubKey] = useState("");
  const [copied, setCopied] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [time, setTime] = useState("02:30");
  const [timezone, setTimezone] = useState("Asia/Shanghai");
  const [repo, setRepo] = useState("");
  const [branch, setBranch] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const s = await get<BackupStatusData>("/api/backup/status");
      if (!alive.current) return;
      setStatus(s);
      setEnabled(s.enabled);
      setTime(s.time);
      setTimezone(s.timezone);
      setRepo(s.repo ?? "");
      setBranch(s.branch ?? "");
      const l = await get<BackupListData>("/api/backup/list");
      if (!alive.current) return;
      setList(l);
    } catch (err) {
      if (!alive.current) return;
      setError(errText(err));
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    if (open) {
      setError("");
      setInfo("");
      void load();
    }
    return () => {
      alive.current = false;
    };
  }, [open, load]);

  function close() {
    onClose();
    setError("");
    setInfo("");
    setBusy(false);
    setSaving(false);
  }

  async function saveConfig() {
    setSaving(true);
    setError("");
    try {
      const s = await post<BackupStatusData>("/api/backup/config", {
        enabled,
        time,
        timezone,
        repo: repo.trim() || undefined,
        branch: branch.trim(),
      });
      if (!alive.current) return;
      setStatus(s);
      setInfo("已保存。" + (s.configured ? "" : "还没有备份仓库，定时备份还跑不起来。"));
      // 分支可能改了，重新拉恢复列表
      await load();
    } catch (err) {
      if (!alive.current) return;
      setError(errText(err));
    } finally {
      setSaving(false);
    }
  }

  async function fetchKey() {
    setError("");
    try {
      const r = await get<{ publicKey: string }>("/api/backup/key");
      setPubKey(r.publicKey);
    } catch (err) {
      setError(errText(err));
    }
  }

  async function copyKey() {
    if (!pubKey) return;
    try {
      await navigator.clipboard.writeText(pubKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("复制失败，请手动选中公钥复制");
    }
  }

  async function runNow() {
    setBusy(true);
    setError("");
    setInfo("备份进行中，请稍候…");
    try {
      await post("/api/backup/run");
      // 轮询状态直到跑完（备份最长 3 分钟，3 秒一轮、最多 70 轮）
      for (let i = 0; i < 70; i++) {
        await sleep(POLL_MS);
        if (!alive.current) return;
        try {
          const s = await get<BackupStatusData>("/api/backup/status");
          if (!s.running) {
            setStatus(s);
            setInfo(s.lastStatus === "success" ? "备份完成。" : `备份失败：${s.lastError ?? "未知原因"}`);
            await load();
            return;
          }
        } catch {
          /* 状态接口短暂失败就等下一轮 */
        }
      }
      setInfo("备份还在跑，稍后刷新页面看结果。");
    } catch (err) {
      if (!alive.current) return;
      setError(errText(err));
      setInfo("");
    } finally {
      setBusy(false);
    }
  }

  // 恢复后站点重启：先等到一次请求失败（重启中），再等到恢复响应，就刷新页面
  // （恢复后密码可能变了，旧登录会失效，刷新后去登录页）。
  async function restore(sel: { file?: string; tar?: string; legacy?: boolean }, label: string) {
    const ok = await confirm({
      title: "确定要恢复这个备份吗？",
      description: `将恢复到 ${label}。任务、监控、配置和密码都会回到备份那天的样子；恢复前现在的数据会自动留一份回滚包。`,
      confirmText: "恢复",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    setError("");
    setInfo("正在恢复，服务器会重启一次，请稍候…");
    try {
      const r = await post<{ restoring: boolean; preRestore: string }>("/api/backup/restore", sel);
      if (!r.restoring) throw new Error("恢复没有启动");
      let sawDown = false;
      for (let i = 0; i < 40; i++) {
        await sleep(POLL_MS);
        if (!alive.current) return;
        try {
          await fetch("/api/auth/me", { signal: AbortSignal.timeout(5_000) });
          if (sawDown) {
            location.reload();
            return;
          }
        } catch {
          sawDown = true;
        }
      }
      setInfo(`恢复已提交，但 120 秒内没确认到重启完成。回滚包在：${r.preRestore}，请手动检查站点状态。`);
    } catch (err) {
      if (!alive.current) return;
      setError(errText(err));
      setInfo("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={close} title="备份与恢复" width="max-w-lg"
      footer={<Button variant="secondary" onClick={close}>关闭</Button>}>
      <div className="space-y-5 text-sm">
        {error && <p className="text-sm text-danger">{error}</p>}
        {info && <p className="text-sm text-fg-muted">{info}</p>}

        <section className="space-y-3">
          <h3 className="font-medium">定时备份</h3>
          <div className="flex items-center gap-3">
            <Switch label="每天自动备份一次" checked={enabled} onChange={setEnabled} />
            <span className="text-fg-muted">{enabled ? "已开启" : "已关闭"}</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="每天几点备份">
              {({ id, describedBy }) => (
                <Input id={id} type="time" aria-describedby={describedBy}
                  value={time} onChange={e => setTime(e.target.value)} />
              )}
            </Field>
            <Field label="时区">
              {({ id, describedBy }) => (
                <Input id={id} aria-describedby={describedBy}
                  value={timezone} onChange={e => setTimezone(e.target.value)} />
              )}
            </Field>
          </div>
          {status && (
            <div className="space-y-1 text-fg-muted">
              <p>下次备份：{status.nextRunAt ? fmtTimeTz(status.nextRunAt, status.timezone) : "未安排"}</p>
              <p>上次备份：{status.lastAt ? fmtTimeTz(status.lastAt, status.timezone) : "—"}（{statusText(status.lastStatus)}）</p>
              {status.lastStatus === "failed" && status.lastError && <p className="text-danger">失败原因：{status.lastError}</p>}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" loading={saving} onClick={() => void saveConfig()}>保存设置</Button>
            <Button variant="primary" loading={busy} disabled={status?.running} onClick={() => void runNow()}>
              {status?.running ? "备份进行中…" : "立即备份"}
            </Button>
          </div>
          <p className="text-xs text-fg-muted">手动点的“立即备份”随时能跑，不占每天一次的名额。</p>
        </section>

        <section className="space-y-3 border-t border-border pt-4">
          <h3 className="font-medium">备份仓库</h3>
          <Field label="仓库地址" hint="填 账号/仓库，如 yfzoyz/cronhub-ct8-backup，也可填完整 git 地址；填好后点上面的“保存设置”">
            {({ id, describedBy }) => (
              <Input id={id} autoComplete="off" placeholder="yfzoyz/cronhub-ct8-backup"
                aria-describedby={describedBy} value={repo} onChange={e => setRepo(e.target.value)} />
            )}
          </Field>
          <Field label="分支（可选）" hint="留空用仓库默认分支；填分支名可把备份存到该分支，不存在时自动新建">
            {({ id, describedBy }) => (
              <Input id={id} autoComplete="off" placeholder="如 ct8，留空为默认分支"
                aria-describedby={describedBy} value={branch} onChange={e => setBranch(e.target.value)} />
            )}
          </Field>
          <p className="text-fg-muted">
            状态：{status ? (status.configured ? "已配置" : "未配置") : "读取中…"}
            {status?.repo ? `（${status.repo}）` : ""}
          </p>
          <div className="space-y-2">
            <Button variant="secondary" onClick={() => void fetchKey()}>查看部署公钥</Button>
            {pubKey && (
              <>
                <Textarea readOnly rows={3} value={pubKey} className="font-mono text-xs" aria-label="部署公钥" />
                <p className="text-xs text-fg-muted">把公钥加到备份仓库的 Settings → Deploy keys（勾选 Allow write access）。</p>
                <Button variant="secondary" onClick={() => void copyKey()}>{copied ? "已复制" : "复制公钥"}</Button>
              </>
            )}
          </div>
        </section>

        <section className="space-y-3 border-t border-border pt-4">
          <h3 className="font-medium">恢复备份</h3>
          {!list && <p className="text-fg-muted">正在读取备份列表…</p>}
          {list && list.zips.length === 0 && !list.legacy && list.tars.length === 0 && (
            <p className="text-fg-muted">还没有可恢复的备份。</p>
          )}
          {list && list.zips.length > 0 && (
            <div className="space-y-2">
              <p className="text-fg-muted">备份仓库{status?.branch ? `（分支 ${status.branch}）` : "（默认分支）"}（最新 5 个）：</p>
              {list.zips.map(z => (
                <div key={z.name} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate">
                    <code>{z.name}</code>{" "}
                    <span className="text-fg-muted">{z.date.replace("T", " ").replace("+08:00", " 北京时间")} · {fmtSize(z.size)}</span>
                  </span>
                  <Button variant="secondary" loading={busy} onClick={() => void restore({ file: z.name }, z.name)}>恢复</Button>
                </div>
              ))}
            </div>
          )}
          {list && list.legacy && (
            <div className="space-y-2">
              <p className="text-fg-muted">旧格式备份：</p>
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">
                  旧格式备份（cronhub.db + config.json，最新一次）
                  {list.legacy.date && <span className="text-fg-muted"> · {list.legacy.date.replace("T", " ").replace("+08:00", " 北京时间")}</span>}
                </span>
                <Button variant="secondary" loading={busy} onClick={() => void restore({ legacy: true }, "旧格式备份")}>恢复</Button>
              </div>
            </div>
          )}
          {list && list.tars.length > 0 && (
            <div className="space-y-2">
              <p className="text-fg-muted">服务器上的备份包（卸载时打的包）：</p>
              {list.tars.map(t => (
                <div key={t.name} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate">
                    <code>{t.name}</code> <span className="text-fg-muted">{fmtSize(t.size)}</span>
                  </span>
                  <Button variant="secondary" loading={busy} onClick={() => void restore({ tar: t.name }, t.name)}>恢复</Button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </Dialog>
  );
}
