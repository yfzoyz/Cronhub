import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { errText, put } from "../api";
import type { DragProps } from "../types";
import { computeReorderIds } from "./dragSort";

type DragItem = { id: number; enabled: number; sort_order: number };

/**
 * 手动拖动排序（任务/监控共用）。用 Pointer Events 而非 HTML5 draggable：
 * QQ 浏览器的 HTML5 拖放不触发，Pointer 方案同时兼容触屏。
 * 手柄 pointerdown 开始，移动时按坐标命中带 data-drag-id 的行/卡片为落点，
 * pointerup 保存（乐观更新，失败回滚）。启用在前、停用沉底，组内 sort_order。
 */
export function useDragSort<T extends DragItem>(opts: {
  list: T[] | null;
  setList: (next: T[]) => void;
  filtered: T[];
  saveUrl: string;
  onError: (msg: string) => void;
}): { dragId: number | null; dragProps: (item: T) => DragProps } {
  const [dragId, setDragId] = useState<number | null>(null);
  const [dragOverId, setDragOverId] = useState<number | null>(null);
  const stateRef = useRef(opts);
  stateRef.current = opts;
  const dragRef = useRef<{ fromId: number; overId: number | null } | null>(null);

  useEffect(() => {
    if (dragId === null) return;
    const onMove = (e: PointerEvent) => {
      // 拖到视口边缘自动滚动，长列表也能拖到底
      if (e.clientY < 80) window.scrollBy(0, -12);
      else if (e.clientY > window.innerHeight - 80) window.scrollBy(0, 12);
      const el = document.elementFromPoint(e.clientX, e.clientY)
        ?.closest<HTMLElement>("[data-drag-id]");
      const overId = el ? Number(el.dataset.dragId) : null;
      if (dragRef.current) dragRef.current.overId = overId;
      setDragOverId((prev) => (prev === overId ? prev : overId));
    };
    const onUp = () => {
      const drag = dragRef.current;
      dragRef.current = null;
      setDragId(null);
      setDragOverId(null);
      if (!drag || drag.overId === null) return;
      const { list, setList, filtered, saveUrl, onError } = stateRef.current;
      if (!list) return;
      const byOrder = (a: T, b: T) =>
        b.enabled - a.enabled || (a.sort_order ?? 0) - (b.sort_order ?? 0) || b.id - a.id;
      const fullIds = computeReorderIds(
        [...list].sort(byOrder).map((x) => x.id),
        filtered.map((x) => x.id),
        drag.fromId,
        drag.overId,
      );
      if (!fullIds) return;
      const prev = list;
      const rank = new Map(fullIds.map((id, i) => [id, i]));
      setList(list.map((x) => ({ ...x, sort_order: rank.get(x.id) ?? x.sort_order })));
      put(saveUrl, { ids: fullIds }).catch((e) => {
        setList(prev);
        onError(errText(e));
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [dragId]);

  const dragProps = (item: T): DragProps => ({
    dragging: dragId === item.id,
    dragOver: dragOverId === item.id && dragId !== null && dragId !== item.id,
    onHandlePointerDown: (e: ReactPointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      dragRef.current = { fromId: item.id, overId: item.id };
      setDragId(item.id);
      setDragOverId(item.id);
    },
  });

  return { dragId, dragProps };
}
