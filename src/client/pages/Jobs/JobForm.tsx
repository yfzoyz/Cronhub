import { useEffect, useState, type ReactNode } from "react";
import { errText, get } from "../../api";
import { CHANNEL_TYPE_LABEL, type Account, type Channel, type Schedule } from "../../types";
import { Badge, Button, Checkbox, Drawer, Field, Input, Segmented, Select, Switch, Textarea, useDrawerClose } from "../../ui";
import { ChevronDown } from "../../ui/icons";
import { validateInputsJson, validateName, validateRepo } from "../../utils/validate";
import { EMPTY_SCHEDULE, LOCAL_TZ } from "./schedule";
import ScheduleEditor from "./ScheduleEditor";

type WorkflowItem = { id: string; name: string; path: string; state: string };
type RepoItem = { full_name: string; private: boolean };

/** 仓库列表按账号缓存 5 分钟：反复开关表单不重复打 GitHub API。 */
const repoCache = new Map<number, { at: number; repos: RepoItem[] }>();
const REPO_CACHE_MS = 5 * 60_000;

export type JobFormData = {
  id?: number;
  name: string;
  account_id: number;
  repo: string;
  trigger_type: "workflow_dispatch" | "repository_dispatch";
  workflow_id: string;
  event_type: string;
  ref: string;
  inputs_json: string;
  schedule: Schedule;
  notify: number;
  /** 失败通知渠道多选；null = 全部渠道（含以后新增的） */
  channelIds: number[] | null;
  timezone: string;
};

export const EMPTY_FORM: JobFormData = {
  name: "", account_id: 0, repo: "", trigger_type: "workflow_dispatch",
  workflow_id: "", event_type: "", ref: "main", inputs_json: "",
  schedule: EMPTY_SCHEDULE, notify: 0, channelIds: null, timezone: LOCAL_TZ,
};

type Key = "name" | "account_id" | "repo" | "workflow_id" | "event_type" | "inputs_json";

const ALL_TOUCHED: Record<Key, boolean> = {
  name: true, account_id: true, repo: true,
  workflow_id: true, event_type: true, inputs_json: true,
};

/** 全部校验规则集中在这里。合法为 null，否则为中文文案。 */
function validate(f: JobFormData): Record<Key, string | null> {
  return {
    name: validateName(f.name, "任务名"),
    account_id: f.account_id > 0 ? null : "请选择账号",
    repo: validateRepo(f.repo),
    workflow_id: f.trigger_type === "workflow_dispatch" && !f.workflow_id.trim()
      ? "请填写 workflow 文件名（如 run.yml）或 ID" : null,
    event_type: f.trigger_type === "repository_dispatch" && !f.event_type.trim()
      ? "请填写 repository_dispatch 事件类型" : null,
    inputs_json: validateInputsJson(f.inputs_json),
  };
}

/** 取消按钮：走 Drawer 的 attemptClose（dirty 时二次确认），不在 Drawer 内时回退 onClose。须渲染在 Drawer 子树内才能拿到 context。 */
function CancelButton({ onClose }: { onClose: () => void }) {
  const attemptClose = useDrawerClose();
  return (
    <Button type="button" variant="secondary" onClick={() => { if (attemptClose) void attemptClose(); else onClose(); }}>
      取消
    </Button>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-6">
      <h3 className="mb-3 text-xs font-semibold tracking-wide text-fg-subtle uppercase">{title}</h3>
      {children}
    </section>
  );
}

type Props = {
  open: boolean;
  form: JobFormData;
  accounts: Account[];
  channels: Channel[];
  busy: boolean;
  /** 由父组件对比快照算出，交给 Drawer 决定是否二次确认 */
  dirty: boolean;
  onChange: (next: JobFormData) => void;
  onClose: () => void;
  onSubmit: () => void;
};

export default function JobForm({
  open, form, accounts, channels, busy, dirty, onChange, onClose, onSubmit,
}: Props) {
  const [touched, setTouched] = useState<Partial<Record<Key, boolean>>>({});
  const [schedErr, setSchedErr] = useState<string | null>(null);

  const errors = validate(form);
  const blocked = Object.values(errors).some(Boolean) || !!schedErr;
  const set = (patch: Partial<JobFormData>) => onChange({ ...form, ...patch });
  const touch = (k: Key) => () => setTouched(t => ({ ...t, [k]: true }));
  const err = (k: Key) => (touched[k] ? errors[k] : null);

  // ---- 仓库：选账号后一次拉全部仓库（不筛 workflow），下拉按私库/公库分组、本地搜索；
  //      输入框本身可手动填任意 owner/repo，列表获取失败也不挡手填 ----
  const [repos, setRepos] = useState<RepoItem[] | null>(null);
  const [repoErr, setRepoErr] = useState("");
  const [repoRetry, setRepoRetry] = useState(0);
  const [repoOpen, setRepoOpen] = useState(false);

  useEffect(() => {
    if (!open || form.account_id <= 0) { setRepos(null); setRepoErr(""); return; }
    const cached = repoCache.get(form.account_id);
    if (cached && Date.now() - cached.at < REPO_CACHE_MS) {
      setRepos(cached.repos); setRepoErr(""); return;
    }
    setRepos(null); setRepoErr("");
    let alive = true;
    (async () => {
      try {
        const d = await get<{ repos: RepoItem[] }>(`/api/github/repos?account_id=${form.account_id}`);
        if (!alive) return;
        repoCache.set(form.account_id, { at: Date.now(), repos: d.repos });
        setRepos(d.repos);
      } catch (e) {
        if (alive) { setRepos(null); setRepoErr(errText(e)); }
      }
    })();
    return () => { alive = false; };
  }, [open, form.account_id, repoRetry]);

  const repoQuery = form.repo.trim().toLowerCase();
  // 输入恰好是某个已选仓库时展示全部（编辑任务打开下拉能直接换仓库），改动输入后才按文本过滤
  const repoExact = (repos ?? []).some(r => r.full_name.toLowerCase() === repoQuery);
  const repoFiltered = (repos ?? []).filter(r =>
    !repoQuery || repoExact || r.full_name.toLowerCase().includes(repoQuery));
  const repoGroups = [
    { label: "私有仓库", items: repoFiltered.filter(r => r.private) },
    { label: "公开仓库", items: repoFiltered.filter(r => !r.private) },
  ].filter(g => g.items.length > 0);
  const repoLoading = open && form.account_id > 0 && repos === null && !repoErr;

  // ---- workflow：账号 + 仓库就绪后防抖拉取列表；获取失败/用户偏好时退回手动输入 ----
  const [workflows, setWorkflows] = useState<WorkflowItem[] | null>(null);
  const [wfErr, setWfErr] = useState("");
  const [wfManual, setWfManual] = useState(false);
  const [wfRetry, setWfRetry] = useState(0);
  const repoReady = form.trigger_type === "workflow_dispatch" && form.account_id > 0 && validateRepo(form.repo) === null;

  useEffect(() => {
    if (!repoReady) { setWorkflows(null); setWfErr(""); return; }
    setWfErr(""); // 换账号/仓库或重试时清掉上一次的失败提示
    setWorkflows(null); // 旧仓库的 workflow 列表不能再选
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const d = await get<{ workflows: WorkflowItem[] }>(
          `/api/github/workflows?account_id=${form.account_id}&repo=${encodeURIComponent(form.repo.trim())}`,
        );
        if (alive) { setWorkflows(d.workflows); }
      } catch (e) {
        if (alive) { setWorkflows(null); setWfErr(errText(e)); }
      }
    }, 300); // 与 cron 预览一致的防抖
    return () => { alive = false; clearTimeout(t); };
  }, [form.account_id, form.repo, repoReady, wfRetry]);

  const wfLoading = repoReady && workflows === null && !wfErr;
  const wfListReady = !!workflows && workflows.length > 0;
  const wfFromList = wfListReady && workflows!.some(w => w.id === form.workflow_id);
  const useWfList = !wfManual && wfListReady;

  // workflow 字段下方的唯一状态行：左侧状态说明，右侧唯一的动作（切换输入方式/重试）
  let wfStatus = "";
  let wfActionLabel: string | null = null;
  let wfAction: (() => void) | null = null;
  if (repoReady) {
    if (wfErr) {
      wfStatus = `获取列表失败：${wfErr}`;
      wfActionLabel = "重试获取";
      wfAction = () => setWfRetry(n => n + 1);
    } else if (wfLoading) {
      wfStatus = "正在获取 workflow 列表…";
      wfActionLabel = "改为手动输入";
      wfAction = () => setWfManual(true);
    } else if (workflows !== null && workflows.length === 0) {
      wfStatus = "该仓库没有可触发的 workflow，可手动输入文件名";
    } else if (wfListReady) {
      wfActionLabel = wfManual ? "从列表选择" : "改为手动输入";
      wfAction = () => setWfManual(!wfManual);
    }
  } else {
    wfStatus = "选择账号并填写仓库后，可从列表选择 workflow";
  }

  // 失败通知多选：全部渠道 = null；开关开着但一个渠道都没勾 → 阻止保存
  const notifyError = form.notify === 1 && channels.length > 0
    && form.channelIds !== null && form.channelIds.length === 0
    ? "请至少勾选一个渠道，或勾选「全部渠道」"
    : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    // 点保存时把所有字段标记为已触碰，漏填的字段一次性全部亮红，而不是逐个试。
    setTouched(ALL_TOUCHED);
    if (blocked || notifyError) return;
    onSubmit();
  }

  return (
    <Drawer open={open} onClose={onClose} dirty={dirty}
      title={form.id ? "编辑任务" : "新建任务"}>
      <form onSubmit={submit} noValidate>
        <Group title="基本信息">
          <Field label="任务名" error={err("name")}>
            {({ id, describedBy }) => (
              <Input id={id} aria-describedby={describedBy} invalid={!!err("name")}
                value={form.name} onBlur={touch("name")}
                onChange={e => set({ name: e.target.value })} />
            )}
          </Field>
          <Field label="GitHub 账号" error={err("account_id")}>
            {({ id, describedBy }) => (
              <Select id={id} aria-describedby={describedBy} invalid={!!err("account_id")}
                value={form.account_id} onBlur={touch("account_id")}
                onChange={e => set({ account_id: Number(e.target.value) })}>
                <option value={0}>请选择…</option>
                {accounts.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.name}{a.github_login ? `（@${a.github_login}）` : ""}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="仓库" hint="可从列表选择，也可手动输入 owner/repo" error={err("repo")}>
            {({ id, describedBy }) => (
              <>
                <div className="relative">
                  <Input id={id} aria-describedby={describedBy} invalid={!!err("repo")}
                    value={form.repo} placeholder="alice/repo1" autoComplete="off"
                    role="combobox" aria-expanded={repoOpen} aria-controls={`${id}-repos`}
                    onFocus={() => setRepoOpen(true)}
                    onBlur={() => { touch("repo")(); setTimeout(() => setRepoOpen(false), 120); }}
                    onKeyDown={e => { if (e.key === "Escape") setRepoOpen(false); }}
                    onChange={e => { set({ repo: e.target.value }); setRepoOpen(true); }}
                    className="pr-9" />
                  <button type="button" aria-label="展开仓库列表" tabIndex={-1}
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => setRepoOpen(o => !o)}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-fg-subtle hover:text-fg">
                    <ChevronDown aria-hidden className={`size-4 transition-transform ${repoOpen ? "rotate-180" : ""}`} />
                  </button>
                  {repoOpen && form.account_id > 0 && (
                    <div id={`${id}-repos`} role="listbox" aria-label="仓库列表"
                      className="animate-in-pop absolute top-[calc(100%+0.375rem)] left-0 z-30 max-h-72 w-full overflow-y-auto rounded-lg border border-border bg-panel p-1 shadow-lg">
                      {repoLoading && (
                        <p className="px-2.5 py-2 text-sm text-fg-subtle">正在获取仓库列表…</p>
                      )}
                      {!repoLoading && repoErr && (
                        <p className="px-2.5 py-2 text-sm text-fg-subtle">
                          获取仓库列表失败：{repoErr}，可手动输入
                        </p>
                      )}
                      {!repoLoading && !repoErr && repoGroups.length === 0 && (
                        <p className="px-2.5 py-2 text-sm text-fg-subtle">
                          {repos && repos.length > 0 ? "没有匹配的仓库，可手动输入" : "该账号下没有仓库，可手动输入"}
                        </p>
                      )}
                      {repoGroups.map(group => (
                        <div key={group.label}>
                          <p className="sticky top-0 z-10 -mx-1 border-b border-border bg-panel-hover px-3.5 py-1.5 text-sm font-bold text-fg">
                            {group.label}
                            <span className="ml-1.5 text-xs font-semibold text-fg-muted">（{group.items.length}）</span>
                          </p>
                          {group.items.map(r => (
                            <div key={r.full_name} role="option"
                              aria-selected={r.full_name === form.repo.trim()}
                              onMouseDown={e => e.preventDefault()}
                              onClick={() => { set({ repo: r.full_name }); setRepoOpen(false); }}
                              className={`cursor-pointer truncate rounded-md px-2.5 py-1.5 text-sm text-fg transition-colors duration-fast hover:bg-panel-hover ${r.full_name === form.repo.trim() ? "bg-panel-hover" : ""}`}>
                              {r.full_name}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {repoErr && (
                  <div className="mt-1.5 flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate text-xs text-fg-subtle">获取仓库列表失败：{repoErr}</span>
                    <button type="button"
                      onClick={() => { repoCache.delete(form.account_id); setRepoRetry(n => n + 1); }}
                      className="shrink-0 text-xs text-fg-muted underline-offset-2 hover:text-fg hover:underline">
                      重试获取
                    </button>
                  </div>
                )}
              </>
            )}
          </Field>
          <div>
            {/* 标题与开关同行，不嵌套 Field 避免出现两层「失败通知」文案；
                校验错误只在这一处显示 */}
            <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2.5">
              <span className="text-sm text-fg">失败通知</span>
              <Switch checked={form.notify === 1} label="失败通知"
                onChange={v => set({ notify: v ? 1 : 0 })} />
            </div>
            {form.notify === 1 && (channels.length > 0 ? (
              // 勾选范围：「全部」是快捷项（含以后新增的渠道）；
              // 取消全部后可逐个勾选，一个都不勾时保存被阻止
              <div className="mt-2 space-y-2 rounded-lg border border-border px-3 py-2.5">
                <Checkbox checked={form.channelIds === null}
                  onChange={on => set({ channelIds: on ? null : channels.map(ch => ch.id) })}>
                  全部渠道
                </Checkbox>
                {form.channelIds !== null && (
                  <div className="space-y-2 border-t border-border/60 pt-2">
                    {channels.map(ch => (
                      <Checkbox key={ch.id} checked={form.channelIds!.includes(ch.id)}
                        onChange={on => set({
                          channelIds: on
                            ? [...form.channelIds!, ch.id]
                            : form.channelIds!.filter(id => id !== ch.id),
                        })}>
                        <span className="inline-flex max-w-full items-center gap-2">
                          <span className="truncate">{ch.name}</span>
                          <Badge>{CHANNEL_TYPE_LABEL[ch.type]}</Badge>
                        </span>
                      </Checkbox>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-2 text-xs text-fg-subtle">
                还没有通知渠道。到「账户 → 通知设置」添加后即可选择推送目标；自动停用不受此影响。
              </p>
            ))}
            {notifyError && <p role="alert" className="mt-2 text-xs text-danger">{notifyError}</p>}
          </div>
        </Group>

        <Group title="触发方式">
          <div className="mb-4">
            <Segmented
              label="触发方式"
              value={form.trigger_type}
              options={[
                { value: "workflow_dispatch", label: "workflow_dispatch" },
                { value: "repository_dispatch", label: "repository_dispatch" },
              ]}
              onChange={trigger_type => set({ trigger_type })}
            />
          </div>

          {form.trigger_type === "workflow_dispatch" ? (
            <>
              {/* 单一字段两种形态：列表就绪 → 下拉；未就绪/加载中/失败/手动偏好 → 输入框。
                  状态与切换动作集中在控件下方的一行，格式说明交给 placeholder 与校验文案 */}
              <Field label="Workflow" error={err("workflow_id")}>
                {({ id, describedBy }) => (
                  <>
                    {useWfList ? (
                      <Select id={id} aria-describedby={describedBy} invalid={!!err("workflow_id")}
                        value={form.workflow_id} onBlur={touch("workflow_id")}
                        onChange={e => set({ workflow_id: e.target.value })}>
                        <option value="" hidden>从列表选择 workflow</option>
                        {!wfFromList && form.workflow_id && (
                          <option value={form.workflow_id}>当前保存：{form.workflow_id}</option>
                        )}
                        {workflows!.map(w => (
                          <option key={w.id} value={w.id}>
                            {w.name ? `${w.name}（${w.path}）` : w.path}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Input id={id} aria-describedby={describedBy} invalid={!!err("workflow_id")}
                        value={form.workflow_id} placeholder="run.yml 或数字 ID" onBlur={touch("workflow_id")}
                        onChange={e => set({ workflow_id: e.target.value })} />
                    )}
                    <div className="mt-1.5 flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate text-xs text-fg-subtle">{wfStatus}</span>
                      {wfAction && (
                        <button type="button" onClick={wfAction}
                          className="shrink-0 text-xs text-fg-muted underline-offset-2 hover:text-fg hover:underline">
                          {wfActionLabel}
                        </button>
                      )}
                    </div>
                  </>
                )}
              </Field>
              <Field label="分支 / Ref">
                {({ id }) => (
                  <Input id={id} value={form.ref}
                    onChange={e => set({ ref: e.target.value })} />
                )}
              </Field>
            </>
          ) : (
            <Field label="事件类型（event_type）" error={err("event_type")}>
              {({ id, describedBy }) => (
                <Input id={id} aria-describedby={describedBy} invalid={!!err("event_type")}
                  value={form.event_type} placeholder="cron" onBlur={touch("event_type")}
                  onChange={e => set({ event_type: e.target.value })} />
              )}
            </Field>
          )}

          <Field label="inputs / payload" hint="JSON 对象，可留空" error={err("inputs_json")}>
            {({ id, describedBy }) => (
              <Textarea id={id} aria-describedby={describedBy} invalid={!!err("inputs_json")}
                rows={3} className="font-mono text-xs" value={form.inputs_json}
                placeholder='{"key":"value"}' onBlur={touch("inputs_json")}
                onChange={e => set({ inputs_json: e.target.value })} />
            )}
          </Field>
        </Group>

        <Group title="调度规则">
          <ScheduleEditor value={form.schedule} timezone={form.timezone} cronJitter
            onTimezoneChange={tz => set({ timezone: tz })}
            onError={setSchedErr}
            onChange={schedule => set({ schedule })} />
        </Group>

        <div className="sticky bottom-0 -mx-5 flex gap-2 border-t border-border bg-panel px-5 py-3">
          <Button type="submit" variant="primary" loading={busy} disabled={form.account_id === 0}>保存</Button>
          <CancelButton onClose={onClose} />
        </div>
      </form>
    </Drawer>
  );
}
