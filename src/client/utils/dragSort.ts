/** 启用在前、停用沉底，组内按手动拖动顺序 sort_order（任务/监控共用） */
export function byOrder<T extends { id: number; enabled: number; sort_order?: number }>(a: T, b: T): number {
  return b.enabled - a.enabled || (a.sort_order ?? 0) - (b.sort_order ?? 0) || b.id - a.id;
}

/**
 * 拖放落点 → 完整新顺序。filteredIds 是当前筛选下可见顺序，fullIds 是全部顺序；
 * 筛选内的槽位依次填拖动后的顺序，筛选外保持原位。无效拖动返回 null。
 */
export function computeReorderIds(
  fullIds: number[],
  filteredIds: number[],
  fromId: number,
  toId: number,
): number[] | null {
  if (fromId === toId) return null;
  const ids = [...filteredIds];
  const from = ids.indexOf(fromId);
  const to = ids.indexOf(toId);
  if (from < 0 || to < 0) return null;
  ids.splice(from, 1);
  ids.splice(to, 0, fromId);
  const inFilter = new Set(filteredIds);
  let k = 0;
  return fullIds.map((id) => (inFilter.has(id) ? ids[k++] : id));
}
