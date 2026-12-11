// workflow 参数控件与存量 inputs_json 之间的互转（纯逻辑，表单在 JobForm.tsx）。
// 数据库存的始终是 JSON 字符串，下拉/开关/输入框只是它的另一种填法。

export type WorkflowInput = {
  name: string;
  description: string;
  required: boolean;
  default: string | null;
  type: "choice" | "boolean" | "number" | "string" | "environment";
  options: string[];
};

export type WorkflowInputsInfo = { has_dispatch: boolean; inputs: WorkflowInput[] };

/** 单个参数的初始控件值：有默认用默认，控件永远停在合法值上。 */
export function initialValue(i: WorkflowInput): string {
  if (i.type === "choice") {
    // default 不在 options 里是 yml 写错了（GitHub 也会拒），
    // 下拉停在第一项而不是空值，免得保存出一份必失败的参数
    return i.default !== null && i.options.includes(i.default) ? i.default : (i.options[0] ?? "");
  }
  if (i.type === "boolean") return i.default === "true" ? "true" : "false";
  return i.default ?? "";
}

export const defaultValues = (inputs: WorkflowInput[]): Record<string, string> =>
  Object.fromEntries(inputs.map(i => [i.name, initialValue(i)]));

/**
 * 控件值 → inputs_json。值统一字符串（开关 "true"/"false"，GitHub 按
 * 声明类型转换）。空值省略键：可选参数清空 = 不传、由 GitHub 用 yml
 * 默认值；必填参数为空时表单本来就挡着保存，不会走到触发。
 * 全部省略时返回空串，和手写模式「留空」一个存法。
 */
export function valuesToJson(inputs: WorkflowInput[], values: Record<string, string>): string {
  const out: Record<string, string> = {};
  for (const i of inputs) {
    const v = values[i.name] ?? "";
    if (v !== "") out[i.name] = v;
  }
  return Object.keys(out).length ? JSON.stringify(out) : "";
}

/**
 * 存量 inputs_json 能不能无损回填到控件：能则给控件值（没存的键用
 * 默认值补齐显示），不能返回 null，表单停在手写 JSON 模式。
 * 「不能」包括：JSON 坏了、不是对象、有声明外的键（yml 改过参数）、
 * choice 值不在 options 里、开关不是 true/false、值是对象/数组。
 * 宁可退回手写，也不能悄悄丢掉老任务的参数。
 */
export function matchExisting(json: string, inputs: WorkflowInput[]): Record<string, string> | null {
  const values = defaultValues(inputs);
  if (!json.trim()) return values;
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const byName = new Map(inputs.map(i => [i.name, i]));
  for (const [key, raw] of Object.entries(parsed)) {
    const spec = byName.get(key);
    if (!spec) return null;
    if (typeof raw !== "string" && typeof raw !== "number" && typeof raw !== "boolean") return null;
    const v = String(raw);
    if (spec.type === "choice" && !spec.options.includes(v)) return null;
    if (spec.type === "boolean" && v !== "true" && v !== "false") return null;
    values[key] = v;
  }
  return values;
}

/** 控件模式下还缺哪些必填参数（下拉和开关永远有值，实际只有输入框会缺）。 */
export const missingRequired = (inputs: WorkflowInput[], values: Record<string, string>): string[] =>
  inputs.filter(i => i.required && !(values[i.name] ?? "").trim()).map(i => i.name);
