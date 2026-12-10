import { Badge, Card, Switch, iconActionDanger, iconActionInfo, iconActionSuccess } from "../../ui";
import { Activity, Globe, GripVertical, LoaderCircle, Pencil, Play, Timer, Trash2 } from "../../ui/icons";
import { cx } from "../../ui/styles";
import type { Heartbeat, Monitor } from "../../types";
import { relativeTime } from "../../utils/time";
import { linkUrlLabel, safeHttpUrl } from "../../utils/url";
import HeartbeatBar from "../../ui/HeartbeatBar";
import { describeMonitorSchedule, statusBadge, type MonitorDragProps } from "./shared";

type Props = {
  monitor: Monitor;
  /** 该监控最近的心跳（旧→新）；首屏未拉到前为 undefined */
  beats?: Heartbeat[];
  probing: boolean;
  onToggle: () => void;
  onProbe: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onDetail: () => void;
  drag: MonitorDragProps;
};

export default function MonitorCard({ monitor: m, beats, probing, onToggle, onProbe, onEdit, onRemove, onDetail, drag }: Props) {
  const badge = statusBadge(m);
  const safeUrl = safeHttpUrl(m.url);
  // 联动行：任务联动与 URL 触发并列展示；URL 只写「访问 URL」，脱敏地址放 title
  const linkParts = [
    m.on_down_job_name && `离线→${m.on_down_job_name}`,
    m.on_down_url && "离线→访问 URL",
    m.on_up_job_name && `恢复→${m.on_up_job_name}`,
    m.on_up_url && "恢复→访问 URL",
  ].filter(Boolean) as string[];
  const downTitle = [m.on_down_job_name, m.on_down_url && `访问 ${linkUrlLabel(m.on_down_url)}`].filter(Boolean).join(" + ") || "无";
  const upTitle = [m.on_up_job_name, m.on_up_url && `访问 ${linkUrlLabel(m.on_up_url)}`].filter(Boolean).join(" + ") || "无";
  return (
    // 卡片内有按钮，整卡 hover 只提边框不做底色变化，避免噪音
    <div onDragOver={drag.onDragOver} onDrop={drag.onDrop}
      className={cx(drag.dragging && "opacity-40", drag.dragOver && "rounded-xl ring-2 ring-border-strong")}>
    <Card className="flex h-full flex-col gap-2.5 p-4 transition-colors duration-fast ease-smooth hover:border-border-strong">
      <div className="flex items-center gap-2">
        <span draggable title="拖动排序" aria-label={`拖动「${m.name}」排序`}
          onDragStart={drag.onDragStart} onDragEnd={drag.onDragEnd}
          className="shrink-0 cursor-grab text-fg-subtle hover:text-fg active:cursor-grabbing">
          <GripVertical className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1 truncate font-medium text-fg">{m.name}</span>
        <Badge tone={badge.tone}>{badge.label}</Badge>
      </div>

      <div className="flex items-center gap-2 text-xs text-fg-muted">
        <Globe className="size-3.5 shrink-0" aria-hidden />
        {safeUrl ? (
          <a href={safeUrl} target="_blank" rel="noreferrer" title={m.url}
            className="min-w-0 truncate font-mono transition-colors duration-fast ease-smooth hover:text-fg">
            {m.url}
          </a>
        ) : (
          <span title={m.url} className="min-w-0 truncate font-mono">{m.url}</span>
        )}
      </div>

      <HeartbeatBar beats={beats ?? []} slots={40} onClick={onDetail} />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-muted">
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <Timer className="size-3.5 shrink-0" aria-hidden />{describeMonitorSchedule(m)}
        </span>
        {m.pause_start && m.pause_end && (
          <span className="text-fg-subtle">暂停 {m.pause_start}–{m.pause_end}</span>
        )}
        {m.uptime_24h !== null ? (
          <span className="tabular-nums">24h 在线 {m.uptime_24h}%</span>
        ) : (
          <span className="text-fg-subtle">暂无在线率数据</span>
        )}
        {m.avg_latency_24h !== null && <span className="tabular-nums">均 {m.avg_latency_24h}ms</span>}
        {m.enabled === 1 && m.next_run_at > 0 && (
          <span className="ml-auto tabular-nums text-fg-subtle">下次 {relativeTime(m.next_run_at)}</span>
        )}
      </div>

      {linkParts.length > 0 && (
        <p className="truncate text-xs text-fg-subtle" title={`离线联动：${downTitle} / 恢复联动：${upTitle}`}>
          联动：{linkParts.join("，")}
        </p>
      )}

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3">
        <Switch checked={m.enabled === 1} onChange={() => onToggle()} label={`启用「${m.name}」`} />
        <div className="flex items-center gap-1">
          <button type="button" className={iconActionInfo} aria-label="查看详情" title="查看详情" onClick={onDetail}>
            <Activity className="size-4" aria-hidden />
          </button>
          <button type="button" className={iconActionSuccess} aria-label="立即检测" title="立即检测"
            disabled={probing} onClick={onProbe}>
            {probing
              ? <LoaderCircle className="size-4 animate-spin" aria-hidden />
              : <Play className="size-4" aria-hidden />}
          </button>
          <button type="button" className={iconActionInfo} aria-label="编辑" title="编辑" onClick={onEdit}>
            <Pencil className="size-4" aria-hidden />
          </button>
          <button type="button" className={iconActionDanger} aria-label="删除" title="删除" onClick={onRemove}>
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      </div>
    </Card>
    </div>
  );
}
