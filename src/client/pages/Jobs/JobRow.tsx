import { Badge, DragHandle, RowActions, Switch } from "../../ui";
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

/** 列表视图：表格行，信息密度高于卡片网格 */
export default function JobRow({ job, lastRun, triggering, onToggle, onTrigger, onEdit, onRemove, drag }: Props) {
  const scheduleJson = parseSchedule(job.schedule_json);
  const schedule = describeLocal(scheduleJson, job.timezone, job.next_run_at);
  const dTz = displayTzOf(scheduleJson, job.timezone); // 「下次运行」与调度列同时区
  const line = lastLine(job, lastRun);
  const LineIcon = line && LINE_ICON[line.tone];
  const wb = writebackBadge(job);

  return (
    <tr data-drag-id={job.id}
      className={cx(
        "border-b border-border/60 last:border-0",
        "transition-colors duration-fast ease-smooth hover:bg-panel-hover",
        drag.dragging && "opacity-40",
        drag.dragOver && "bg-panel-hover",
      )}>
      <td className="py-2.5 pl-2 pr-3">
        <div className="flex items-start gap-1">
          <DragHandle name={job.name} drag={drag} className="mt-0.5 shrink-0 touch-none select-none cursor-grab text-fg-subtle hover:text-fg active:cursor-grabbing" />
          <div className="min-w-0">
            <div className="font-medium text-fg">{job.name}</div>
            <div className="mt-0.5 text-xs text-fg-subtle">{job.account_name ?? "账号已删除"}</div>
          </div>
        </div>
      </td>
      <td className="p-3 text-xs">
        <div className="font-mono text-fg">{job.repo}</div>
        <div className="mt-0.5 font-mono text-fg-muted">{targetOf(job)}</div>
      </td>
      <td className="p-3 text-xs whitespace-nowrap">
        <div className="text-fg-muted">{schedule}</div>
        {job.enabled === 1 && scheduleJson.type === "manual" ? (
          // 不定时没有下次时间（next_run_at 是远期哨兵，不露）
          <div className="mt-0.5 text-fg-muted">手动 / 联动触发</div>
        ) : job.enabled === 1 ? (
          <div className="mt-0.5 tabular-nums text-fg-muted">
            下次 {fmtShortTz(job.next_run_at, dTz)}{" "}
            <span className="text-fg-subtle">{relativeTime(job.next_run_at)}</span>
          </div>
        ) : (
          <div className="mt-0.5 text-fg-subtle">—</div>
        )}
      </td>
      <td className="p-3 text-xs whitespace-nowrap">
        {line && LineIcon ? (
          <span className={`inline-flex items-center gap-1.5 ${LINE_CLS[line.tone]}`}>
            <LineIcon className="size-3.5 shrink-0" aria-hidden />
            <span className="tabular-nums">{line.text}</span>
          </span>
        ) : (
          <span className="text-fg-subtle">—</span>
        )}
        {wb && <div className="mt-1"><Badge tone={wb.tone}>{wb.text}</Badge></div>}
      </td>
      <td className="p-3 text-center">
        {/* fail_streak>0 且停用 = 调度器自动停的（手动启停会清零计数） */}
        {job.enabled === 1 ? (
          <Badge tone="success">启用</Badge>
        ) : (job.fail_streak ?? 0) > 0 ? (
          <Badge tone="warn">已自动暂停</Badge>
        ) : (
          <Badge tone="neutral">停用</Badge>
        )}
      </td>
      <td className="p-3">
        <div className="flex justify-center">
          <Switch checked={job.enabled === 1} onChange={() => onToggle()} label={`启用「${job.name}」`} />
        </div>
      </td>
      <td className="py-2.5 pr-3 pl-3">
        {/* 触发/编辑/删除语义配色：绿/蓝/红；按钮簇与标题一起居中，空白对称分布 */}
        <RowActions className="flex items-center justify-center gap-1" triggerLabel="立即触发" triggering={triggering}
          onTrigger={onTrigger} onEdit={onEdit} onRemove={onRemove} />
      </td>
    </tr>
  );
}
