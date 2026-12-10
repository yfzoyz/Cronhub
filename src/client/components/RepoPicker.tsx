// 仓库 / 分支下拉选择（任务表单与备份设置共用）：
// 选账号后一次拉全部仓库，私有/公开分组、本地搜索；输入框本身可手动填，
// 列表获取失败也不挡手填。分支同理：选仓库后拉分支列表，可手填新分支名。
import { useEffect, useState } from "react";
import { errText, get } from "../api";
import { Input } from "../ui";
import { ChevronDown } from "../ui/icons";

type RepoItem = { full_name: string; private: boolean };

/** 列表按账号/仓库缓存 5 分钟：反复开关表单不重复打 GitHub API。 */
const repoCache = new Map<number, { at: number; repos: RepoItem[] }>();
const branchCache = new Map<string, { at: number; branches: string[] }>();
const CACHE_MS = 5 * 60_000;

/** 把仓库写法归一成 owner/repo（完整 URL / SSH / 简写都认），认不出返回空。 */
export function repoShorthand(value: string): string {
  const v = value.trim().replace(/\.git$/, "");
  const m = /^(?:https:\/\/github\.com\/|git@github\.com:)?([\w.-]+\/[\w.-]+)$/.exec(v);
  return m ? m[1] : "";
}

type ComboProps = {
  id?: string;
  describedBy?: string;
  invalid?: boolean;
  value: string;
  placeholder?: string;
  listLabel: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  /** 下拉内容；open 时渲染，pick 选中一项并收起 */
  children: (pick: (v: string) => void) => React.ReactNode;
  /** 输入框下方的状态行（失败重试等） */
  footer?: React.ReactNode;
};

function Combo({ id, describedBy, invalid, value, placeholder, listLabel, onChange, onBlur, children, footer }: ComboProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="relative">
        <Input id={id} aria-describedby={describedBy} invalid={invalid}
          value={value} placeholder={placeholder} autoComplete="off"
          role="combobox" aria-expanded={open} aria-controls={id ? `${id}-list` : undefined}
          onFocus={() => setOpen(true)}
          onBlur={() => { onBlur?.(); setTimeout(() => setOpen(false), 120); }}
          onKeyDown={e => { if (e.key === "Escape") setOpen(false); }}
          onChange={e => { onChange(e.target.value); setOpen(true); }}
          className="pr-9" />
        <button type="button" aria-label={`展开${listLabel}`} tabIndex={-1}
          onMouseDown={e => e.preventDefault()}
          onClick={() => setOpen(o => !o)}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-fg-subtle hover:text-fg">
          <ChevronDown aria-hidden className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        {open && (
          <div id={id ? `${id}-list` : undefined} role="listbox" aria-label={listLabel}
            className="animate-in-pop absolute top-[calc(100%+0.375rem)] left-0 z-30 max-h-72 w-full overflow-y-auto rounded-lg border border-border bg-panel p-1 shadow-lg">
            {children(v => { onChange(v); setOpen(false); })}
          </div>
        )}
      </div>
      {footer}
    </>
  );
}

function ComboNote({ children }: { children: React.ReactNode }) {
  return <p className="px-2.5 py-2 text-sm text-fg-subtle">{children}</p>;
}

function ComboOption({ label, selected, onPick }: { label: string; selected: boolean; onPick: () => void }) {
  return (
    <div role="option" aria-selected={selected}
      onMouseDown={e => e.preventDefault()}
      onClick={onPick}
      className={`cursor-pointer truncate rounded-md px-2.5 py-1.5 text-sm text-fg transition-colors duration-fast hover:bg-panel-hover ${selected ? "bg-panel-hover" : ""}`}>
      {label}
    </div>
  );
}

function RetryFooter({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div className="mt-1.5 flex items-center justify-between gap-3">
      <span className="min-w-0 truncate text-xs text-fg-subtle">{text}</span>
      <button type="button" onClick={onRetry}
        className="shrink-0 text-xs text-fg-muted underline-offset-2 hover:text-fg hover:underline">
        重试获取
      </button>
    </div>
  );
}

type PickerProps = Omit<ComboProps, "listLabel" | "children" | "footer"> & { accountId: number };

export function RepoPicker({ accountId, value, ...rest }: PickerProps) {
  const [repos, setRepos] = useState<RepoItem[] | null>(null);
  const [err, setErr] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (accountId <= 0) { setRepos(null); setErr(""); return; }
    const cached = repoCache.get(accountId);
    if (cached && Date.now() - cached.at < CACHE_MS) {
      setRepos(cached.repos); setErr(""); return;
    }
    setRepos(null); setErr("");
    let alive = true;
    (async () => {
      try {
        const d = await get<{ repos: RepoItem[] }>(`/api/github/repos?account_id=${accountId}`);
        if (!alive) return;
        repoCache.set(accountId, { at: Date.now(), repos: d.repos });
        setRepos(d.repos);
      } catch (e) {
        if (alive) { setRepos(null); setErr(errText(e)); }
      }
    })();
    return () => { alive = false; };
  }, [accountId, retry]);

  const query = (repoShorthand(value) || value.trim()).toLowerCase();
  // 输入恰好是某个已选仓库时展示全部（打开下拉能直接换仓库），改动输入后才按文本过滤
  const exact = (repos ?? []).some(r => r.full_name.toLowerCase() === query);
  const filtered = (repos ?? []).filter(r =>
    !query || exact || r.full_name.toLowerCase().includes(query));
  const groups = [
    { label: "私有仓库", items: filtered.filter(r => r.private) },
    { label: "公开仓库", items: filtered.filter(r => !r.private) },
  ].filter(g => g.items.length > 0);
  const loading = accountId > 0 && repos === null && !err;

  return (
    <Combo {...rest} value={value} listLabel="仓库列表"
      footer={err ? (
        <RetryFooter text={`获取仓库列表失败：${err}`}
          onRetry={() => { repoCache.delete(accountId); setRetry(n => n + 1); }} />
      ) : undefined}>
      {pick => accountId <= 0 ? (
        <ComboNote>先选择 GitHub 账号，再从列表选仓库（也可手动输入）</ComboNote>
      ) : loading ? (
        <ComboNote>正在获取仓库列表…</ComboNote>
      ) : err ? (
        <ComboNote>获取仓库列表失败：{err}，可手动输入</ComboNote>
      ) : groups.length === 0 ? (
        <ComboNote>{repos && repos.length > 0 ? "没有匹配的仓库，可手动输入" : "该账号下没有仓库，可手动输入"}</ComboNote>
      ) : groups.map(group => (
        <div key={group.label}>
          <p className="sticky top-0 z-10 -mx-1 border-b border-border bg-panel-hover px-3.5 py-1.5 text-sm font-bold text-fg">
            {group.label}
            <span className="ml-1.5 text-xs font-semibold text-fg-muted">（{group.items.length}）</span>
          </p>
          {group.items.map(r => (
            <ComboOption key={r.full_name} label={r.full_name}
              selected={r.full_name.toLowerCase() === query}
              onPick={() => pick(r.full_name)} />
          ))}
        </div>
      ))}
    </Combo>
  );
}

export function BranchPicker({ accountId, repo, value, ...rest }: PickerProps & { repo: string }) {
  const shorthand = repoShorthand(repo);
  const cacheKey = `${accountId}:${shorthand.toLowerCase()}`;
  const [branches, setBranches] = useState<string[] | null>(null);
  const [err, setErr] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (accountId <= 0 || !shorthand) { setBranches(null); setErr(""); return; }
    const cached = branchCache.get(cacheKey);
    if (cached && Date.now() - cached.at < CACHE_MS) {
      setBranches(cached.branches); setErr(""); return;
    }
    setBranches(null); setErr("");
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const d = await get<{ branches: string[] }>(
          `/api/github/branches?account_id=${accountId}&repo=${encodeURIComponent(shorthand)}`);
        if (!alive) return;
        branchCache.set(cacheKey, { at: Date.now(), branches: d.branches });
        setBranches(d.branches);
      } catch (e) {
        if (alive) { setBranches(null); setErr(errText(e)); }
      }
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [accountId, shorthand, cacheKey, retry]);

  const query = value.trim().toLowerCase();
  const exact = (branches ?? []).some(b => b.toLowerCase() === query);
  const filtered = (branches ?? []).filter(b =>
    !query || exact || b.toLowerCase().includes(query));
  const loading = accountId > 0 && !!shorthand && branches === null && !err;

  return (
    <Combo {...rest} value={value} listLabel="分支列表"
      footer={err ? (
        <RetryFooter text={`获取分支列表失败：${err}`}
          onRetry={() => { branchCache.delete(cacheKey); setRetry(n => n + 1); }} />
      ) : undefined}>
      {pick => accountId <= 0 || !shorthand ? (
        <ComboNote>先选择账号和仓库，再从列表选分支（也可手动输入）</ComboNote>
      ) : loading ? (
        <ComboNote>正在获取分支列表…</ComboNote>
      ) : err ? (
        <ComboNote>获取分支列表失败：{err}，可手动输入</ComboNote>
      ) : filtered.length === 0 ? (
        <ComboNote>{branches && branches.length > 0 ? "没有匹配的分支，可手动输入新分支名" : "该仓库还没有分支，可手动输入"}</ComboNote>
      ) : filtered.map(b => (
        <ComboOption key={b} label={b} selected={b === value.trim()} onPick={() => pick(b)} />
      ))}
    </Combo>
  );
}
