import { useCallback, useEffect, useRef, useState } from "react";
import { errText, get, post } from "../api";
import { Button, Dialog } from "../ui";

type Props = { open: boolean; onClose: () => void };

type CheckData = {
  supported: true;
  current: string;
  latest: string;
  updateAvailable: boolean;
  note?: string;
  error?: string;
};
type ApplyData = { upgrading: boolean; backupDir: string; current: string };
type ProgressData = {
  status: "idle" | "running" | "done" | "failed";
  stepIndex: number;
  totalSteps: number;
  step: string;
  steps: string[];
  error: string;
  updatedAt: string | null;
  backupDir: string | null;
};

type Status =
  | "checking"
  | "uptodate"
  | "available"
  | "upgrading"
  | "done"
  | "failed"
  | "checkfailed";

// commit 显示前 7 位；发行版 tag（如 v1.0.0）短，直接全显示
const short = (s: string) => (s === "dev" ? "dev（本地构建）" : s.length <= 12 ? s : s.slice(0, 7));
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
// 升级后等新进程起来：每 2 秒问一次进度，最多等 180 秒
const PROGRESS_POLL_MS = 2_000;
const PROGRESS_POLL_MAX = 90;
const PROGRESS_TIMEOUT_MS = 180_000;

/**
 * 检查更新（仅 Node 版有入口，CF 版没有 /api/version，菜单里不显示）。
 * 打开即自动检查（这是用户手动点的，不算自动触发）；只按 GitHub 发行版
 * 检查，小修小改不触发更新。有新版本时一键升级，后台跑内置升级步骤
 * （git 拉取分支 + 拷程序文件 + 重启 + 验证首页），升级期间每 2 秒轮询
 * /api/upgrade/progress 渲染进度条与当前步骤。成功/失败按进度本身判定
 * （步骤全部完成 + 验证上线通过才算成功），不再拿 updateAvailable 当成功
 * 标准——站上代码比最新发行版新时它永远是 true，之前会在这里误报失败。
 * 检查接口只用来最后刷新一次版本显示。
 */
export default function UpgradeDialog({ open, onClose }: Props) {
  const [status, setStatus] = useState<Status>("checking");
  const [check, setCheck] = useState<CheckData | null>(null);
  const [backupDir, setBackupDir] = useState("");
  const [failReason, setFailReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ProgressData | null>(null);
  const alive = useRef(true);

  const doCheck = useCallback(async () => {
    setStatus("checking");
    setCheck(null);
    setFailReason("");
    try {
      const r = await get<CheckData>("/api/upgrade/check");
      if (!alive.current) return;
      setCheck(r);
      setStatus(r.error ? "checkfailed" : r.updateAvailable ? "available" : "uptodate");
    } catch (err) {
      if (!alive.current) return;
      setFailReason(errText(err));
      setStatus("checkfailed");
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    if (open) void doCheck();
    return () => {
      alive.current = false;
    };
  }, [open, doCheck]);

  function close() {
    onClose();
    setStatus("checking");
    setCheck(null);
    setBackupDir("");
    setFailReason("");
    setBusy(false);
    setProgress(null);
  }

  async function upgrade() {
    if (!check || check.error || !check.updateAvailable) return;
    setBusy(true);
    setFailReason("");
    setProgress(null);
    try {
      const r = await post<ApplyData>("/api/upgrade/apply");
      if (!alive.current) return;
      setBackupDir(r.backupDir);
      setStatus("upgrading");
      // 进度是升级过程本身的状态：步骤全部完成 + 验证上线通过才算成功。
      // 检查接口只用来最后刷新一次版本显示，不再拿 updateAvailable 当成功标准。
      const start = Date.now();
      for (let i = 0; i < PROGRESS_POLL_MAX; i++) {
        await sleep(PROGRESS_POLL_MS);
        if (!alive.current) return;
        let p: ProgressData;
        try {
          p = await get<ProgressData>("/api/upgrade/progress");
        } catch {
          continue; // 新进程重启期间请求会失败（网络异常），那是正常的，等它起来
        }
        if (!alive.current) return;
        setProgress(p);
        if (p.status === "done") {
          try {
            const c = await get<CheckData>("/api/upgrade/check");
            if (alive.current) setCheck(c);
          } catch {
            /* 版本显示刷新失败不影响成功结论 */
          }
          if (!alive.current) return;
          setStatus("done");
          return;
        }
        if (p.status === "failed") {
          setFailReason(p.error || "升级失败。");
          setStatus("failed");
          return;
        }
        if (Date.now() - start > PROGRESS_TIMEOUT_MS) {
          setFailReason("180 秒内升级没有完成，升级可能失败或卡住。");
          setStatus("failed");
          return;
        }
      }
      setFailReason("180 秒内升级没有完成，升级可能失败或卡住。");
      setStatus("failed");
    } catch (err) {
      if (!alive.current) return;
      setFailReason(errText(err));
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={close} title="检查更新" width="max-w-md"
      footer={status === "available" ? (
        <>
          <Button variant="secondary" onClick={close}>取消</Button>
          <Button variant="primary" loading={busy} onClick={() => void upgrade()}>立即升级</Button>
        </>
      ) : (status === "checkfailed" || status === "failed") ? (
        <>
          <Button variant="secondary" onClick={close}>关闭</Button>
          <Button variant="primary" loading={busy} onClick={() => void doCheck()}>重新检查</Button>
        </>
      ) : (
        <Button variant="secondary" onClick={close}>关闭</Button>
      )}>
      {status === "checking" && <p className="text-sm text-fg-muted">正在检查新版本…</p>}
      {status === "uptodate" && check && (
        <div className="space-y-1 text-sm">
          {check.note ? <p>{check.note}，请等待发布新版本。</p> : <p>当前已是最新版本。</p>}
          {/* 已是最新时本地内容与最新发行版一致，直接显示发行版号（如 v1.0.0）而不是构建 commit */}
          <p className="text-fg-muted">当前版本：<code>{short(check.latest || check.current)}</code></p>
        </div>
      )}
      {status === "available" && check && (
        <div className="space-y-1 text-sm">
          <p>发现新版本，可以升级。</p>
          <p className="text-fg-muted">当前版本：<code>{short(check.current)}</code></p>
          <p className="text-fg-muted">最新发行版：<code>{short(check.latest)}</code></p>
          <p className="text-fg-muted">升级会先备份当前站点目录，再后台更新并重启；数据与配置不会动；失败时自动回退到升级前版本，成功后备份自动删除。</p>
        </div>
      )}
      {status === "upgrading" && (
        <div className="space-y-2 text-sm">
          <p>
            正在升级…
            {progress ? `（${progress.stepIndex}/${progress.totalSteps} 步）` : ""}
          </p>
          {progress && (
            <>
              <div className="h-2 w-full overflow-hidden rounded bg-border">
                <div
                  className="h-full bg-success transition-all"
                  style={{ width: `${Math.round((progress.stepIndex / Math.max(1, progress.totalSteps)) * 100)}%` }}
                />
              </div>
              <p className="text-fg-muted">当前步骤：{progress.step || "准备中…"}</p>
              <ul className="space-y-0.5">
                {progress.steps.map((s, i) => (
                  <li
                    key={s}
                    className={i < progress.stepIndex ? "text-success" : i === progress.stepIndex ? "text-fg" : "text-fg-muted"}
                  >
                    {i < progress.stepIndex ? "✓ " : i === progress.stepIndex ? "… " : "· "}
                    {s}
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="text-fg-muted">不要关闭页面，升级完成后这里会自动显示结果。</p>
        </div>
      )}
      {status === "done" && check && (
        <div className="space-y-1 text-sm">
          <p className="text-success">升级完成，服务已重启。</p>
          <p className="text-fg-muted">当前版本：<code>{short(check.current)}</code></p>
          {check.updateAvailable ? (
            <p className="text-fg-muted">
              最新发行版仍是 <code>{short(check.latest)}</code>，站上代码比发行版新，属正常现象；
              发新版后检查更新会恢复正常。
            </p>
          ) : check.latest ? (
            <p className="text-fg-muted">当前已是最新发行版 <code>{short(check.latest)}</code>。</p>
          ) : null}
          {backupDir && <p className="text-fg-muted">旧版本备份在：<code className="break-all">{backupDir}</code>，升级成功后将自动删除。</p>}
        </div>
      )}
      {status === "checkfailed" && (
        <div className="space-y-1 text-sm">
          <p>检查新版本失败。{failReason ? `（${failReason}）` : ""}</p>
          <p className="text-fg-muted">可能是 GitHub 暂时不可达，稍后点“重新检查”再试。</p>
        </div>
      )}
      {status === "failed" && (
        <div className="space-y-1 text-sm">
          <p>升级失败。{failReason}</p>
          {backupDir && (
            <p className="text-fg-muted">
              备份保留在：<code className="break-all">{backupDir}</code>。如自动回退失败，可按此目录手动恢复：
              拷回 app.js、public、version.json，删 cronhub.db-wal / cronhub.db-shm 后执行{" "}
              <code>devil www restart &lt;域名&gt;</code>。
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
