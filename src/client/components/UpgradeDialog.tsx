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
// 升级后等新进程起来：每 3 秒问一次版本，最多等 120 秒
const POLL_MS = 3_000;
const POLL_MAX = 40;

/**
 * 检查更新（仅 Node 版有入口，CF 版没有 /api/version，菜单里不显示）。
 * 打开即自动检查（这是用户手动点的，不算自动触发）；只按 GitHub 发行版
 * 检查，小修小改不触发更新。有新版本时一键升级，后台跑 oneclick.sh upgrade，
 * 轮询 /api/upgrade/check 直到显示无更新（按发行版 tag 的 dist-node 目录内容哈希判断）。
 */
export default function UpgradeDialog({ open, onClose }: Props) {
  const [status, setStatus] = useState<Status>("checking");
  const [check, setCheck] = useState<CheckData | null>(null);
  const [backupDir, setBackupDir] = useState("");
  const [failReason, setFailReason] = useState("");
  const [busy, setBusy] = useState(false);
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
  }

  async function upgrade() {
    if (!check || check.error || !check.updateAvailable) return;
    setBusy(true);
    setFailReason("");
    try {
      const r = await post<ApplyData>("/api/upgrade/apply");
      if (!alive.current) return;
      setBackupDir(r.backupDir);
      setStatus("upgrading");
      // 新进程重启期间请求会失败（网络异常），那是正常的，等它起来。
      // 成功标准是再次检查显示无更新（按 dist-node 目录内容哈希判断，不按 commit，
      // 快照推送会让远端 commit 一直比本地构建 commit 新）。
      for (let i = 0; i < POLL_MAX; i++) {
        await sleep(POLL_MS);
        if (!alive.current) return;
        try {
          const c = await get<CheckData>("/api/upgrade/check");
          if (!c.error && !c.updateAvailable) {
            setCheck(c);
            setStatus("done");
            return;
          }
        } catch {
          /* 还在重启，等下一轮 */
        }
      }
      setFailReason("120 秒内新版本没有上线，升级可能失败或卡住。");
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
          <p className="text-fg-muted">当前版本：<code>{short(check.current)}</code></p>
          {check.latest && <p className="text-fg-muted">最新发行版：<code>{short(check.latest)}</code></p>}
        </div>
      )}
      {status === "available" && check && (
        <div className="space-y-1 text-sm">
          <p>发现新版本，可以升级。</p>
          <p className="text-fg-muted">当前版本：<code>{short(check.current)}</code></p>
          <p className="text-fg-muted">最新发行版：<code>{short(check.latest)}</code></p>
          <p className="text-fg-muted">升级会先备份当前站点目录，再后台更新并重启；数据与配置不会动。</p>
        </div>
      )}
      {status === "upgrading" && (
        <div className="space-y-1 text-sm">
          <p>正在后台升级并重启，请稍候…</p>
          <p className="text-fg-muted">不要关闭页面，升级完成后这里会自动显示结果。</p>
        </div>
      )}
      {status === "done" && check && (
        <div className="space-y-1 text-sm">
          <p className="text-success">升级完成，当前已是最新发行版 <code>{short(check.latest)}</code>。</p>
          {backupDir && <p className="text-fg-muted">旧版本备份在：<code className="break-all">{backupDir}</code></p>}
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
          <p>升级没有在预期时间内完成。{failReason}</p>
          {backupDir && (
            <p className="text-fg-muted">
              回滚方法：把 <code className="break-all">{backupDir}</code> 里的 app.js、public、version.json
              拷回站点目录，删 cronhub.db-wal / cronhub.db-shm 后执行{" "}
              <code>devil www restart &lt;域名&gt;</code>。
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
