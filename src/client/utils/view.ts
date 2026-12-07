// 视图记忆（卡片/列表）：Jobs 与 Monitors 两页共用，键不同。
export type ViewMode = "card" | "list";

export function loadView(key: string): ViewMode {
  try {
    return localStorage.getItem(key) === "list" ? "list" : "card";
  } catch {
    return "card";
  }
}

export function saveView(key: string, v: ViewMode): void {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* 隐私模式等存不进就算了 */
  }
}
