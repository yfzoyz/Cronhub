import type { DragProps } from "../types";
import { Activity, GripVertical, LoaderCircle, Pencil, Play, Trash2 } from "./icons";
import { iconActionDanger, iconActionInfo, iconActionSuccess } from "./styles";

/** 拖动排序手柄（任务/监控卡片与列表行共用，class 由调用方原样传入） */
export function DragHandle({ name, drag, className }: {
  name: string;
  drag: DragProps;
  className: string;
}) {
  return (
    <span title="拖动排序" aria-label={`拖动「${name}」排序`}
      onPointerDown={drag.onHandlePointerDown}
      className={className}>
      <GripVertical className="size-4" aria-hidden />
    </span>
  );
}

type RowActionsProps = {
  className: string;
  triggerLabel: string;
  triggering: boolean;
  onTrigger: () => void;
  onEdit: () => void;
  onRemove: () => void;
  /** 监控的查看详情按钮；任务不传 */
  onDetail?: () => void;
};

/** 行/卡片动作按钮簇：[详情] 触发/编辑/删除，语义配色蓝/绿/蓝/红 */
export function RowActions({
  className, triggerLabel, triggering, onTrigger, onEdit, onRemove, onDetail,
}: RowActionsProps) {
  return (
    <div className={className}>
      {onDetail && (
        <button type="button" className={iconActionInfo} aria-label="查看详情" title="查看详情" onClick={onDetail}>
          <Activity className="size-4" aria-hidden />
        </button>
      )}
      <button type="button" className={iconActionSuccess} aria-label={triggerLabel} title={triggerLabel}
        disabled={triggering} onClick={onTrigger}>
        {triggering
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
  );
}
