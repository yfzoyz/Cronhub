import { useEffect, useRef, useState } from "react";
import { errText, get } from "../../api";
import type { Account, Channel, Schedule } from "../../types";
import { Button, CancelButton, Drawer, Field, Group, Input, NotifyChannelPicker, notifyChannelError, Segmented, Select, Switch, Textarea } from "../../ui";
import { RepoPicker } from "../../components/RepoPicker";
import { validateInputsJson, validateName, validateRepo } from "../../utils/validate";
import { EMPTY_SCHEDULE, LOCAL_TZ } from "./schedule";
import ScheduleEditor from "./ScheduleEditor";
import { defaultValues, matchExisting, missingRequired, valuesToJson, type WorkflowInputsInfo } from "./workflowInputs";

type WorkflowItem = { id: string; name: string; path: string; state: string };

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
  const set = (patch: Partial<JobFormData>) => onChange({ ...form, ...patch });
  const touch = (k: Key) => () => setTouched(t => ({ ...t, [k]: true }));
  const err = (k: Key) => (touched[k] ? errors[k] : null);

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

  // ---- workflow 参数：选定 workflow 后读 yml 声明，下拉/开关/输入框填，
  // 存的仍是 inputs_json。读不到、或存量参数对不上声明时退回手写 JSON ----
  const [inputsInfo, setInputsInfo] = useState<WorkflowInputsInfo | null>(null);
  const [inputValues, setInputValues] = useState<Record<string, string>>({});
  const [inputsErr, setInputsErr] = useState("");
  const [inputsManual, setInputsManual] = useState(false);
  const [inputsMismatch, setInputsMismatch] = useState(false);
  const [inputsRetry, setInputsRetry] = useState(0);
  const [inputTouched, setInputTouched] = useState<Record<string, boolean>>({});
  // 参数声明由这四样共同决定；任何一样变了就重新读
  const inputsKey = repoReady && form.workflow_id.trim()
    ? [form.account_id, form.repo.trim(), form.workflow_id.trim(), form.ref.trim() || "main"].join("\n")
    : null;
  // 表单每次打开都是新挂载：打开那一刻的目标就是老任务的存量目标，
  // 它第一次读回来时要回填存量参数，绝不能按默认值清掉。之后用户主动
  // 换到别的 workflow/分支才清旧值按新声明的默认值来。settledKey 记
  // 「已经读回来并定过值的目标」：切触发方式来回、失败重试读到同一个
  // 目标时同样保留当前值，不重复清。
  const openingKey = useRef(inputsKey);
  const settledKey = useRef<string | null>(null);
  // 请求回来时表单可能已被继续编辑（比如在打任务名），写回 inputs_json
  // 必须基于最新 form，不能用发请求时闭包里的旧快照
  const formRef = useRef(form);
  formRef.current = form;
  // 定时开关关掉前的规则：再打开时原样恢复，不用重填（编辑不定时任务时
  // 没有旧规则，打开开关给默认间隔）
  const lastTimed = useRef<Schedule>(
    form.schedule.type === "manual" ? EMPTY_SCHEDULE : form.schedule,
  );

  useEffect(() => {
    if (!inputsKey) { setInputsInfo(null); setInputsErr(""); return; }
    setInputsErr("");
    setInputsInfo(null); // 旧 workflow 的参数控件不能再填
    const [accountId, repo, workflowId, ref] = inputsKey.split("\n");
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const d = await get<WorkflowInputsInfo>(
          `/api/github/workflow-inputs?account_id=${accountId}&repo=${encodeURIComponent(repo)}`
          + `&workflow_id=${encodeURIComponent(workflowId)}&ref=${encodeURIComponent(ref)}`,
        );
        if (!alive) return;
        const preserve = inputsKey === settledKey.current
          || (inputsKey === openingKey.current && settledKey.current === null);
        settledKey.current = inputsKey;
        setInputsInfo(d);
        setInputTouched({});
        if (preserve) {
          const matched = matchExisting(formRef.current.inputs_json, d.inputs);
          if (matched) {
            // 只回填控件、不重写 inputs_json：没存的键显示默认值，
            // 语义和存量一致，编辑任务一打开不会被判成改动过
            setInputValues(matched); setInputsManual(false); setInputsMismatch(false);
          } else {
            setInputValues(defaultValues(d.inputs)); setInputsManual(true); setInputsMismatch(true);
          }
        } else {
          const values = defaultValues(d.inputs);
          setInputValues(values); setInputsManual(false); setInputsMismatch(false);
          onChange({ ...formRef.current, inputs_json: valuesToJson(d.inputs, values) });
        }
      } catch (e) {
        if (alive) { setInputsInfo(null); setInputsErr(errText(e)); }
      }
    }, 400); // 分支是手打的，防抖比列表稍长，少打几次注定 404 的请求
    return () => { alive = false; clearTimeout(t); };
    // onChange 是父组件的 setForm，身份稳定；目标变化全由 inputsKey 表达
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputsKey, inputsRetry]);

  const inputsLoading = !!inputsKey && inputsInfo === null && !inputsErr;
  const useInputControls = !!inputsInfo?.has_dispatch && !inputsManual;
  const missingInputs = useInputControls ? missingRequired(inputsInfo!.inputs, inputValues) : [];
  const blocked = Object.values(errors).some(Boolean) || !!schedErr || missingInputs.length > 0;

  function setInputValue(name: string, value: string) {
    const values = { ...inputValues, [name]: value };
    setInputValues(values);
    set({ inputs_json: valuesToJson(inputsInfo!.inputs, values) });
  }

  /** 手写 JSON 切回控件：先验存量对不对得上声明，对不上就留在手写并说明。 */
  function backToControls() {
    const matched = matchExisting(form.inputs_json, inputsInfo!.inputs);
    if (matched) {
      setInputValues(matched); setInputsManual(false); setInputsMismatch(false);
    } else {
      setInputsMismatch(true);
    }
  }

  const notifyError = notifyChannelError(form.notify, channels, form.channelIds);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    // 点保存时把所有字段标记为已触碰，漏填的字段一次性全部亮红，而不是逐个试。
    setTouched(ALL_TOUCHED);
    if (inputsInfo) setInputTouched(Object.fromEntries(inputsInfo.inputs.map(i => [i.name, true])));
    if (blocked || notifyError) return;
    onSubmit();
  }

  /** 手写 JSON 文本框（手动模式 / 读取失败 / repository_dispatch 共用）。 */
  const jsonBox = (hint: string) => (
    <>
      <Textarea rows={3} className="font-mono text-xs" value={form.inputs_json}
        aria-label="inputs / payload" invalid={!!err("inputs_json")}
        placeholder='{"key":"value"}' onBlur={touch("inputs_json")}
        onChange={e => set({ inputs_json: e.target.value })} />
      <p className="mt-1.5 text-xs text-fg-muted">{hint}</p>
      {err("inputs_json") && <p role="alert" className="mt-1.5 text-xs text-danger">{err("inputs_json")}</p>}
    </>
  );

  // 参数区右上角唯一的动作，样式同 Workflow 字段下方的切换行
  const inputsAction = inputsErr
    ? { label: "重试读取", run: () => setInputsRetry(n => n + 1) }
    : inputsInfo?.has_dispatch
      ? (inputsManual
        ? { label: "从参数选择", run: backToControls }
        : { label: "改为手动 JSON", run: () => { setInputsManual(true); setInputsMismatch(false); } })
      : null;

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
              <RepoPicker id={id} describedBy={describedBy} invalid={!!err("repo")}
                accountId={open ? form.account_id : 0} value={form.repo} placeholder="alice/repo1"
                onBlur={touch("repo")}
                onChange={repo => set({ repo })} />
            )}
          </Field>
          {/* 标题与开关同行，不嵌套 Field 避免出现两层「失败通知」文案；
              校验错误只在这一处显示 */}
          <NotifyChannelPicker title="失败通知" switchLabel="失败通知"
            emptyText="还没有通知渠道。到「账户 → 通知设置」添加后即可选择推送目标；自动停用不受此影响。"
            notify={form.notify} channelIds={form.channelIds} channels={channels} error={notifyError}
            onNotifyChange={notify => set({ notify })}
            onChannelIdsChange={channelIds => set({ channelIds })} />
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

          {form.trigger_type === "repository_dispatch" ? (
            <div className="mb-4">
              <span className="mb-1.5 block text-sm font-medium text-fg">inputs / payload</span>
              {jsonBox("自由 JSON 对象，workflow 里用 github.event.client_payload 读取；不需要参数可留空")}
            </div>
          ) : (
            <div className="mb-4">
              <div className="mb-1.5 flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-fg">参数（inputs）</span>
                {inputsAction && (
                  <button type="button" onClick={inputsAction.run}
                    className="shrink-0 text-xs text-fg-muted underline-offset-2 hover:text-fg hover:underline">
                    {inputsAction.label}
                  </button>
                )}
              </div>
              {!inputsKey ? (
                <p className="text-xs text-fg-subtle">选择账号、仓库和 workflow 后，这里会按它的参数声明显示下拉和开关</p>
              ) : inputsLoading ? (
                <p className="text-xs text-fg-subtle">正在读取 workflow 的参数声明…</p>
              ) : inputsErr ? (
                <>
                  <p className="mb-1.5 text-xs text-danger">读取参数声明失败：{inputsErr}。可以先按手写 JSON 填。</p>
                  {jsonBox("JSON 对象，键名要和 workflow 声明的 inputs 一一对应；不需要参数可留空")}
                </>
              ) : !inputsInfo!.has_dispatch ? (
                <>
                  {/* 只提示不挡保存：用户可能正要去给 yml 加触发器，或分支还没切对 */}
                  <p className="mb-1.5 text-xs text-danger">
                    这个 workflow 没有声明 workflow_dispatch，按现在这样触发会被 GitHub 拒绝。换一个 workflow，或先在它的 yml 里加上触发器声明。
                  </p>
                  {jsonBox("JSON 对象，可留空")}
                </>
              ) : inputsManual ? (
                <>
                  {inputsMismatch && (
                    <p className="mb-1.5 text-xs text-danger">
                      当前参数和这个 workflow 的声明对不上（有声明外的键、或选项值已不在列表里），先按手写 JSON 显示，不会替你丢掉任何键。改对之后可切回「从参数选择」。
                    </p>
                  )}
                  {jsonBox("JSON 对象，键名要和 workflow 声明的 inputs 一一对应；不需要参数可留空")}
                </>
              ) : inputsInfo!.inputs.length === 0 ? (
                <p className="text-xs text-fg-subtle">这个 workflow 没有参数</p>
              ) : (
                inputsInfo!.inputs.map(i => {
                  const value = inputValues[i.name] ?? "";
                  const missing = inputTouched[i.name] && missingInputs.includes(i.name);
                  // 直接显示 yml 里写的名字（description），不露 enable_f1 这种键名；
                  // 没写 description 的才退回键名
                  const displayName = i.description?.trim() || i.name;
                  return (
                    <Field key={i.name} label={i.required ? `${displayName}（必填）` : displayName}
                      error={missing ? "必填参数，请填写" : null}>
                      {({ id, describedBy }) => (
                        i.type === "choice" ? (
                          <Select id={id} aria-describedby={describedBy} value={value}
                            onBlur={() => setInputTouched(t => ({ ...t, [i.name]: true }))}
                            onChange={e => setInputValue(i.name, e.target.value)}>
                            {i.options.map(o => <option key={o} value={o}>{o}</option>)}
                          </Select>
                        ) : i.type === "boolean" ? (
                          <div className="flex items-center gap-2.5 py-1">
                            <Switch label={displayName} checked={value === "true"}
                              onChange={v => setInputValue(i.name, v ? "true" : "false")} />
                            <span className="text-sm text-fg-muted">{value === "true" ? "开" : "关"}</span>
                          </div>
                        ) : (
                          <Input id={id} aria-describedby={describedBy} invalid={!!missing}
                            type={i.type === "number" ? "number" : "text"}
                            step={i.type === "number" ? "any" : undefined}
                            value={value}
                            placeholder={i.default ? `留空则用默认 ${i.default}` : undefined}
                            onBlur={() => setInputTouched(t => ({ ...t, [i.name]: true }))}
                            onChange={e => setInputValue(i.name, e.target.value)} />
                        )
                      )}
                    </Field>
                  );
                })
              )}
            </div>
          )}
        </Group>

        <Group title="调度规则" action={(
          <span className="flex items-center gap-2">
            <span className="text-xs text-fg-muted">定时触发</span>
            <Switch label="定时触发" checked={form.schedule.type !== "manual"}
              onChange={on => {
                if (on) set({ schedule: lastTimed.current });
                else {
                  lastTimed.current = form.schedule;
                  set({ schedule: { type: "manual" } });
                }
              }} />
          </span>
        )}>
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
