import type { ReactNode } from "react";
import { CHANNEL_TYPE_LABEL, type Channel } from "../types";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Checkbox } from "./Checkbox";
import { useDrawerClose } from "./Drawer";
import { Switch } from "./Switch";

/** 取消按钮：走 Drawer 的 attemptClose（dirty 时二次确认），不在 Drawer 内时回退 onClose。须渲染在 Drawer 子树内才能拿到 context。 */
export function CancelButton({ onClose }: { onClose: () => void }) {
  const attemptClose = useDrawerClose();
  return (
    <Button type="button" variant="secondary" onClick={() => { if (attemptClose) void attemptClose(); else onClose(); }}>
      取消
    </Button>
  );
}

export function Group({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-xs font-semibold tracking-wide text-fg-subtle uppercase">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** 通知多选：全部渠道 = null；开关开着但一个渠道都没勾 → 阻止保存 */
export function notifyChannelError(
  notify: number,
  channels: Channel[],
  channelIds: number[] | null,
): string | null {
  return notify === 1 && channels.length > 0
    && channelIds !== null && channelIds.length === 0
    ? "请至少勾选一个渠道，或勾选「全部渠道」"
    : null;
}

type NotifyChannelPickerProps = {
  title: string;
  switchLabel: string;
  emptyText: string;
  notify: number;
  channelIds: number[] | null;
  channels: Channel[];
  error: string | null;
  onNotifyChange: (notify: number) => void;
  onChannelIdsChange: (channelIds: number[] | null) => void;
};

/** 通知开关 + 渠道多选（任务/监控表单共用，标题与空提示由调用方传入） */
export function NotifyChannelPicker({
  title, switchLabel, emptyText, notify, channelIds, channels, error,
  onNotifyChange, onChannelIdsChange,
}: NotifyChannelPickerProps) {
  return (
    <div>
      <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2.5">
        <span className="text-sm text-fg">{title}</span>
        <Switch checked={notify === 1} label={switchLabel}
          onChange={v => onNotifyChange(v ? 1 : 0)} />
      </div>
      {notify === 1 && (channels.length > 0 ? (
        // 勾选范围：「全部」是快捷项（含以后新增的渠道）；
        // 取消全部后可逐个勾选，一个都不勾时保存被阻止
        <div className="mt-2 space-y-2 rounded-lg border border-border px-3 py-2.5">
          <Checkbox checked={channelIds === null}
            onChange={on => onChannelIdsChange(on ? null : channels.map(ch => ch.id))}>
            全部渠道
          </Checkbox>
          {channelIds !== null && (
            <div className="space-y-2 border-t border-border/60 pt-2">
              {channels.map(ch => (
                <Checkbox key={ch.id} checked={channelIds!.includes(ch.id)}
                  onChange={on => onChannelIdsChange(
                    on
                      ? [...channelIds!, ch.id]
                      : channelIds!.filter(id => id !== ch.id),
                  )}>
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
          {emptyText}
        </p>
      ))}
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
