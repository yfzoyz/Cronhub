import { Badge, Card, DragHandle, RowActions, Switch } from "../../ui";
import { ArrowRight, GitBranch, Timer } from "../../ui/icons";
import { cx } from "../../ui/styles";
import type { DragProps, Job, Run } from "../../types";
import { fmtShortTz, relativeTime } from "../../utils/time";
import { describeLocal, displayTzOf, parseSchedule } from "./schedule";
import { lastLine, LINE_CLS, LINE_ICON, targetOf, writebackBadge } from "./shared";

type Props = {
  job: Job;
  /** 最近 50 条运行记录里属于该任务的最新一条；查不到为 undefined */
  lastRun?: Run;
  triggering: boolean;
  onToggle: () => void;
  onTrigger: () => void;
  onEdit: () => void;
  onRemove: () => void;
  drag: DragProps;
};

/** 卡片视图：窄卡片进自适应网格，比通栏行卡片放得下更多列 */
export default function JobCard({ job, lastRun, triggering, onToggle, onTrigger, onEdit, onRemove, drag }: Props) {
  const scheduleJson = parseSchedule(job.schedule_json);
  const schedule = describeLocal(scheduleJson, job.timezone, job.next_run_at);
  const dTz = displayTzOf(scheduleJson, job.timezone); // 「下次运行」与调度列同时区
  const line = lastLine(job, lastRun);
  const LineIcon = line && LINE_ICON[line.tone];
  const wb = writebackBadge(job);

  return (
    // 卡片内有按钮，整卡 hover 只提边框不做底色变化，避免噪音
    <div data-drag-id={job.id}
      className={cx(drag.dragging && "opacity-40", drag.dragOver && "rounded-xl ring-2 ring-border-strong")}>
    <Card className="flex h-full flex-col gap-2.5 p-4 transition-colors duration-fast ease-smooth hover:border-border-strong">
      <div className="flex items-center gap-2">
        <DragHandle name={job.name} drag={drag} className="shrink-0 touch-none select-none cursor-grab text-fg-subtle hover:text-fg active:cursor-grabbing" />
        <span className="min-w-0 flex-1 truncate font-medium text-fg">{job.name}</span>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
        <span className="inline-flex items-center gap-1.5 font-mono">
          <GitBranch className="size-3.5 shrink-0" aria-hidden />{job.repo}
        </span>
        <span className="truncate font-mono">{targetOf(job)}</span>
        <span className="shrink-0 text-fg-subtle">{job.account_name ?? "账号已删除"}</span>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-muted">
        <span className="inline-flex items-center gap-1.5">
          <Timer className="size-3.5 shrink-0" aria-hidden />{schedule}
        </span>
        {job.enabled === 1 && (scheduleJson.type === "manual" ? (
          // 不定时没有下次时间（next_run_at 是远期哨兵，不露）；调度描述已是「不定时」
          <span className="inline-flex items-center gap-1.5">
            <ArrowRight className="size-3.5 shrink-0" aria-hidden />
            手动 / 联动触发
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <ArrowRight className="size-3.5 shrink-0" aria-hidden />
            下次 {fmtShortTz(job.next_run_at, dTz)}
            <span className="text-fg-subtle">{relativeTime(job.next_run_at)}</span>
          </span>
        ))}
      </div>

      {line && LineIcon && (
        <div className={`inline-flex items-center gap-1.5 text-xs ${LINE_CLS[line.tone]}`}>
          <LineIcon className="size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 truncate tabular-nums">{line.text}</span>
        </div>
      )}

      {wb && <div><Badge tone={wb.tone}>{wb.text}</Badge></div>}

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3">
        <div className="flex items-center gap-2">
          {/* fail_streak>0 且停用 = 调度器自动停的（手动启停会清零计数） */}
          {job.enabled === 1 ? (
            <Badge tone="success">启用</Badge>
          ) : (job.fail_streak ?? 0) > 0 ? (
            <Badge tone="warn">已自动暂停</Badge>
          ) : (
            <Badge tone="neutral">停用</Badge>
          )}
          <Switch checked={job.enabled === 1} onChange={() => onToggle()} label={`启用「${job.name}」`} />
        </div>
        {/* 触发/编辑/删除语义配色：绿/蓝/红，删除 hover 红色提醒 */}
        <RowActions className="flex items-center gap-1" triggerLabel="立即触发" triggering={triggering}
          onTrigger={onTrigger} onEdit={onEdit} onRemove={onRemove} />
      </div>
    </Card>
    </div>
  );
}
