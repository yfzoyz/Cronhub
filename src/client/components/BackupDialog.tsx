// 备份与恢复。
// 定时备份每天最多一次（内置定时，到点服务器自己跑）；手动备份随时跑，
// 不占每天一次的名额。恢复会把任务、监控、配置和密码都还原成备份那天的
// 样子，恢复前当前数据会自动打回滚包，恢复后站点重启、需要重新登录。
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { errText, get, post } from "../api";
import { Button, Dialog, Field, Input, Select, Switch, useConfirm } from "../ui";
import type { Account } from "../types";
import { BranchPicker, RepoPicker } from "./RepoPicker";
import { sleep } from "../utils/sleep";
import { fmtTimeTz } from "../utils/time";

type Props = { open: boolean; onClose: () => void };

type BackupStatusData = {
  configured: boolean;
  enabled: boolean;
  time: string;
  timezone: string;
  repo: string | null;
  branch: string;
  accountId: number;
  nextRunAt: number | null;
  lastAt: number | null;
  lastStatus: string | null;
  lastError: string | null;
  running: boolean;
};

type ZipEntry = { name: string; size: number; date: string };
type TarEntry = { name: string; size: number };
type BackupListData = { zips: ZipEntry[]; tars: TarEntry[] };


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
  const [listError, setListError] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [time, setTime] = useState("02:30");
  const [timezone, setTimezone] = useState("Asia/Shanghai");
  const [repo, setRepo] = useState("");
  const [branch, setBranch] = useState("");
  const [accountId, setAccountId] = useState(0);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountsLoaded, setAccountsLoaded] = useState(false);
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
      setAccountId(s.accountId ?? 0);
      get<Account[]>("/api/accounts")
        .then(a => { if (alive.current) { setAccounts(a); setAccountsLoaded(true); } })
        .catch(() => {});
      setListError("");
      get<BackupListData>("/api/backup/list")
        .then(l => { if (alive.current) setList(l); })
        .catch(err => {
          if (!alive.current) return;
          setList({ zips: [], tars: [] });
          setListError(errText(err));
        });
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

  // 开关切换即保存 enabled 状态（只带已保存的时间/时区，不动表单里未保存的
  // 修改；accountId/branch 不传 = 沿用）。关闭后选项全部收起，所以关闭必须
  // 当场保存；打开时若还没配置好（没仓库/没选账号）只展开选项，等填好点
  // 「保存设置」再落盘。保存失败回滚开关并报错。
  async function toggleEnabled(next: boolean) {
    setEnabled(next);
    setError("");
    if (!status) return;
    if (next && !(status.configured && accountId > 0)) return;
    try {
      const s = await post<BackupStatusData>("/api/backup/config", {
        enabled: next,
        time: status.time,
        timezone: status.timezone,
      });
      if (!alive.current) return;
      setStatus(s);
      setInfo(next ? "定时备份已开启。" : "定时备份已关闭。");
    } catch (err) {
      if (!alive.current) return;
      setEnabled(!next);
      setError(errText(err));
    }
  }

  async function saveConfig() {
    // 备份是可选项：只有开启定时备份时才必须选账号；选「不使用备份」(0)
    // 时不提交仓库地址，直接按不用备份保存（清掉已选账号）
    if (enabled && accountId <= 0) {
      setError("开启定时备份需要选择 GitHub 账号；不用备份请关闭定时备份并选「不使用备份」");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const s = await post<BackupStatusData>("/api/backup/config", {
        enabled,
        time,
        timezone,
        repo: accountId > 0 ? repo.trim() || undefined : undefined,
        branch: branch.trim(),
        accountId,
      });
      if (!alive.current) return;
      setStatus(s);
      setInfo(accountId <= 0
        ? "已保存（不使用备份）。"
        : "已保存。" + (s.configured ? "" : "还没有备份仓库，定时备份还跑不起来。"));
      // 分支可能改了，重新拉恢复列表
      await load();
    } catch (err) {
      if (!alive.current) return;
      setError(errText(err));
    } finally {
      setSaving(false);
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
  async function restore(sel: { file?: string; tar?: string }, label: string) {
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
            <Switch label="每天自动备份一次" checked={enabled} onChange={v => void toggleEnabled(v)} />
            <span className="text-fg-muted">{enabled ? "已开启" : "已关闭"}</span>
          </div>
          {enabled && (
            <>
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
              {accountsLoaded && accounts.length === 0 ? (
                <p className="text-fg-muted">
                  还没有 GitHub 账号，备份需要复用账号的 Token。请先到
                  <Link to="/accounts" onClick={close} className="font-medium text-fg underline">账号页添加账号</Link>
                  ，再回来选择。
                </p>
              ) : (
                <Field label="GitHub 账号" hint="备份是可选项，不用就选「不使用备份」；使用时复用该账号已保存的 Token，Token 需对备份仓库有 Contents 读写 + Metadata 只读权限">
                  {({ id, describedBy }) => (
                    <Select id={id} aria-describedby={describedBy} value={accountId}
                      onChange={e => setAccountId(Number(e.target.value))}>
                      <option value={0}>不使用备份</option>
                      {accounts.map(a => (
                        <option key={a.id} value={a.id}>
                          {a.github_login ? `${a.name}（${a.github_login}）` : a.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              )}
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <Field label="仓库">
                    {({ id, describedBy }) => (
                      <RepoPicker id={id} describedBy={describedBy}
                        accountId={open ? accountId : 0} value={repo} placeholder="账号/仓库"
                        onChange={setRepo} />
                    )}
                  </Field>
                </div>
                <Field label="分支">
                  {({ id, describedBy }) => (
                    <BranchPicker id={id} describedBy={describedBy}
                      accountId={open ? accountId : 0} repo={repo} value={branch} placeholder="main"
                      onChange={setBranch} />
                  )}
                </Field>
              </div>
              <p className="text-xs text-fg-muted">留空用仓库默认分支；填分支名可把备份存到该分支，不存在时自动新建</p>
              {status && (
                <div className="space-y-1 text-fg-muted">
                  <p>状态：{status.configured ? "已配置" : "未配置"}{status.repo ? `（${status.repo}）` : ""}</p>
                  <p>下次备份：{status.nextRunAt ? fmtTimeTz(status.nextRunAt, status.timezone) : "未安排"}</p>
                  <p>上次备份：{status.lastAt ? fmtTimeTz(status.lastAt, status.timezone) : "—"}（{statusText(status.lastStatus)}）</p>
                  {status.lastStatus === "failed" && status.lastError && <p className="text-danger">失败原因：{status.lastError}</p>}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" loading={saving} disabled={!status} onClick={() => void saveConfig()}>保存设置</Button>
                <Button variant="primary" loading={busy}
                  disabled={!status?.configured || accountId <= 0 || status?.running}
                  onClick={() => void runNow()}>
                  {status?.running ? "备份进行中…" : "立即备份"}
                </Button>
              </div>
              <p className="text-xs text-fg-muted">手动点的“立即备份”随时能跑，不占每天一次的名额。</p>
            </>
          )}
        </section>

        <section className="space-y-3 border-t border-border pt-4">
          <h3 className="font-medium">恢复备份</h3>
          {!list && <p className="text-fg-muted">正在读取备份列表…</p>}
          {listError && <p className="text-danger">读取备份列表失败：{listError}</p>}
          {list && list.zips.length === 0 && list.tars.length === 0 && (
            <p className="text-fg-muted">还没有可恢复的备份。</p>
          )}
          {list && list.zips.length > 0 && (
            <div className="space-y-2">
              <p className="text-fg-muted">备份仓库{status?.branch ? `（分支 ${status.branch}）` : "（默认分支）"}（最新 5 个）：</p>
              {list.zips.map(z => (
                <div key={z.name} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate">
                    <code>{z.name}</code>
                    <span className="text-fg-muted"> · {fmtSize(z.size)}</span>
                  </span>
                  <Button variant="secondary" loading={busy} onClick={() => void restore({ file: z.name }, z.name)}>恢复</Button>
                </div>
              ))}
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
