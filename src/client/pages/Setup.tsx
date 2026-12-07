// 首次访问设置（仅 Node 版）：全新安装后第一次打开站点，没有管理员密码，
// 必须先设置密码，或从备份恢复。公开路由，不套 RequireAuth/Layout。
// 两种方式二选一，文案给小白看，不用术语。
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { errText, get, post } from "../api";
import { Logo } from "../components/Logo";
import SiteFooter from "../components/SiteFooter";
import ThemeToggle from "../components/ThemeToggle";
import { Button, Field, Input, Segmented, Textarea } from "../ui";

type Mode = "password" | "restore";

type SetupBackupList = {
  zips: Array<{ name: string; size: number; date: string }>;
  legacy: { date: string } | null;
  branch: string;
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export default function Setup() {
  const nav = useNavigate();
  const [mode, setMode] = useState<Mode>("password");
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [repo, setRepo] = useState("");
  const [branch, setBranch] = useState("");
  const [pubKey, setPubKey] = useState("");
  const [copied, setCopied] = useState(false);
  const [backups, setBackups] = useState<SetupBackupList | null>(null);
  const [selected, setSelected] = useState("");
  const [listBusy, setListBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);

  // 已设置过就直接去登录（CF 版没有这个接口，404 也去登录）
  useEffect(() => {
    alive.current = true;
    (async () => {
      try {
        const res = await fetch("/api/setup/status", { signal: AbortSignal.timeout(5_000) });
        if (!res.ok) {
          nav("/login", { replace: true });
          return;
        }
        const j = (await res.json()) as { ok?: boolean; data?: { needsSetup?: boolean } };
        if (alive.current && j.data?.needsSetup === false) nav("/login", { replace: true });
      } catch {
        nav("/login", { replace: true });
      } finally {
        if (alive.current) setChecking(false);
      }
    })();
    return () => {
      alive.current = false;
    };
  }, [nav]);

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      setError("密码至少 8 位");
      return;
    }
    if (password !== confirm) {
      setError("两次输入的密码不一样");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await post("/api/setup/password", { password });
      nav("/login", { replace: true });
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  async function fetchKey() {
    setBusy(true);
    setError("");
    try {
      const r = await get<{ publicKey: string }>("/api/setup/backup-key");
      setPubKey(r.publicKey);
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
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

  async function fetchBackups() {
    if (!repo.trim()) {
      setError("请先填备份仓库地址");
      return;
    }
    setListBusy(true);
    setError("");
    setInfo("");
    try {
      const r = await post<SetupBackupList>("/api/setup/backups", { repo: repo.trim(), branch: branch.trim() || undefined });
      setBackups(r);
      if (r.zips.length > 0) setSelected(r.zips[0].name);
      else if (r.legacy) setSelected("legacy");
      else {
        setSelected("");
        setInfo("仓库里没有可恢复的备份。");
      }
    } catch (err) {
      setError(errText(err));
    } finally {
      setListBusy(false);
    }
  }

  async function submitRestore(e: React.FormEvent) {
    e.preventDefault();
    if (!repo.trim()) {
      setError("请先填备份仓库地址");
      return;
    }
    if (!selected) {
      setError("请先点“拉取备份列表”，再选一个备份");
      return;
    }
    setBusy(true);
    setError("");
    setInfo("正在恢复选中的备份，服务器会重启一次，请稍候…");
    try {
      const r = await post<{ restoring: boolean }>("/api/setup/restore", { repo: repo.trim(), branch: branch.trim() || undefined, file: selected });
      if (!r.restoring) throw new Error("恢复没有启动");
      // 恢复后站点会重启：轮询设置状态，直到不再需要首次设置（说明备份里的
      // 密码已生效），再去登录页。超时也不报错，给出下一步。
      for (let i = 0; i < 40; i++) {
        await sleep(3_000);
        if (!alive.current) return;
        try {
          const s = await get<{ needsSetup: boolean }>("/api/setup/status");
          if (!s.needsSetup) {
            nav("/login", { replace: true });
            return;
          }
        } catch {
          /* 重启中请求会失败，等下一轮 */
        }
      }
      setInfo("恢复已提交，但还没确认完成。请直接打开登录页，用备份时的密码登录试试。");
    } catch (err) {
      setError(errText(err));
      setInfo("");
    } finally {
      setBusy(false);
    }
  }

  if (checking) {
    return (
      <div className="flex min-h-screen flex-col bg-surface text-fg">
        <div className="flex flex-1 items-center justify-center px-4">
          <p className="text-sm text-fg-muted">正在检查…</p>
        </div>
        <SiteFooter />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-surface text-fg">
      <div className="flex justify-end p-4">
        <ThemeToggle />
      </div>

      <div className="flex flex-1 items-start justify-center px-4 pb-24 sm:items-center sm:pb-32">
        <div className="w-full max-w-md rounded-2xl border border-border bg-panel p-7 shadow-sm">
          <div className="mb-6 flex flex-col items-center gap-3">
            <Logo className="size-10" />
            <div className="text-center">
              <h1 className="text-base font-semibold">第一次使用，先设置一下</h1>
              <p className="mt-0.5 text-xs text-fg-muted">刚装好，还没有管理员密码。选一种方式继续。</p>
            </div>
          </div>

          <div className="mb-5 flex justify-center">
            <Segmented<Mode>
              label="设置方式"
              value={mode}
              onChange={setMode}
              options={[
                { value: "password", label: "设置新密码" },
                { value: "restore", label: "从备份恢复" },
              ]}
            />
          </div>

          {mode === "password" ? (
            <form onSubmit={submitPassword} className="space-y-4">
              <Field label="管理密码" hint="至少 8 位，以后登录就用它" error={error || null}>
                {({ id, describedBy }) => (
                  <Input id={id} type="password" autoFocus autoComplete="new-password"
                    aria-describedby={describedBy} invalid={!!error}
                    value={password} onChange={e => setPassword(e.target.value)} />
                )}
              </Field>
              <Field label="再输一次确认">
                {({ id, describedBy }) => (
                  <Input id={id} type="password" autoComplete="new-password"
                    aria-describedby={describedBy}
                    value={confirm} onChange={e => setConfirm(e.target.value)} />
                )}
              </Field>
              <Button type="submit" variant="primary" className="w-full" loading={busy}
                disabled={password.length === 0 || confirm.length === 0}>保存密码并去登录</Button>
            </form>
          ) : (
            <form onSubmit={submitRestore} className="space-y-4">
              <Field label="备份仓库地址" hint="就是以前备份用的那个私库，填 账号/仓库，如 yfzoyz/cronhub-ct8-backup，也可填完整 git 地址" error={error || null}>
                {({ id, describedBy }) => (
                  <Input id={id} autoFocus autoComplete="off" placeholder="yfzoyz/cronhub-ct8-backup"
                    aria-describedby={describedBy} invalid={!!error}
                    value={repo} onChange={e => setRepo(e.target.value)} />
                )}
              </Field>
              <Field label="分支（可选）" hint="留空用仓库默认分支；备份在别的分支就填分支名">
                {({ id, describedBy }) => (
                  <Input id={id} autoComplete="off" placeholder="如 ct8，留空为默认分支"
                    aria-describedby={describedBy}
                    value={branch} onChange={e => setBranch(e.target.value)} />
                )}
              </Field>
              <div className="space-y-2">
                <Button type="button" variant="secondary" loading={busy} onClick={() => void fetchKey()}>
                  获取部署公钥
                </Button>
                {pubKey && (
                  <>
                    <Textarea readOnly rows={3} value={pubKey} className="font-mono text-xs" aria-label="部署公钥" />
                    <p className="text-xs text-fg-muted">
                      先把上面这段公钥加到备份仓库的 Settings → Deploy keys（勾选 Allow write access），再点下面的恢复。
                    </p>
                    <Button type="button" variant="secondary" onClick={() => void copyKey()}>
                      {copied ? "已复制" : "复制公钥"}
                    </Button>
                  </>
                )}
              </div>
              <div className="space-y-2">
                <Button type="button" variant="secondary" loading={listBusy} onClick={() => void fetchBackups()}>
                  拉取备份列表
                </Button>
                {backups && backups.zips.length === 0 && !backups.legacy && (
                  <p className="text-sm text-fg-muted">仓库里没有可恢复的备份。</p>
                )}
                {backups && (backups.zips.length > 0 || backups.legacy) && (
                  <div className="space-y-2" role="radiogroup" aria-label="选择要恢复的备份">
                    <p className="text-sm text-fg-muted">分支：{backups.branch || "默认分支"}</p>
                    {backups.zips.map(z => (
                      <label key={z.name} className="flex cursor-pointer items-center gap-2 text-sm">
                        <input type="radio" name="setup-backup" value={z.name}
                          checked={selected === z.name} onChange={() => setSelected(z.name)} />
                        <span className="min-w-0 flex-1 truncate">
                          <code>{z.name}</code>{" "}
                          <span className="text-fg-muted">{z.date.replace("T", " ").replace("+08:00", " 北京时间")}</span>
                        </span>
                      </label>
                    ))}
                    {backups.legacy && (
                      <label className="flex cursor-pointer items-center gap-2 text-sm">
                        <input type="radio" name="setup-backup" value="legacy"
                          checked={selected === "legacy"} onChange={() => setSelected("legacy")} />
                        <span>旧格式备份（cronhub.db + config.json，最新一次）</span>
                      </label>
                    )}
                  </div>
                )}
              </div>
              {info && <p className="text-sm text-fg-muted">{info}</p>}
              <Button type="submit" variant="primary" className="w-full" loading={busy}
                disabled={repo.trim().length === 0 || selected.length === 0}>恢复选中备份</Button>
              <p className="text-xs text-fg-muted">
                恢复后，任务、监控和密码都会回到备份那天的样子；恢复前现在的数据会自动留一份回滚包。
              </p>
            </form>
          )}
        </div>
      </div>

      <SiteFooter />
    </div>
  );
}
