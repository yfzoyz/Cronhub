// 解析 workflow yml 里 on.workflow_dispatch.inputs 的参数声明，
// 供任务表单把手写 JSON 换成下拉/开关/输入框。纯函数，不发请求。
import { parse } from "yaml";

export type WorkflowInputType = "choice" | "boolean" | "number" | "string" | "environment";

export type WorkflowInput = {
  name: string;
  description: string;
  required: boolean;
  /** 统一转字符串（触发时 inputs 也全按字符串发）；没写 default 为 null */
  default: string | null;
  type: WorkflowInputType;
  /** choice 的可选项，统一转字符串；其余类型为空数组 */
  options: string[];
};

export type WorkflowInputsResult = { has_dispatch: boolean; inputs: WorkflowInput[] };

const TYPES: WorkflowInputType[] = ["choice", "boolean", "number", "string", "environment"];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** 标量转字符串；对象/数组/null/undefined 不是合法的参数值，返回 null。 */
function scalarText(v: unknown): string | null {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return null;
}

/**
 * yml 文本 → workflow_dispatch 参数声明（保持声明顺序）。
 * YAML 本身写坏时抛错，调用方转成「yml 解析失败」；结构上不合规的
 * 片段（inputs 不是对象、某个参数不是对象等）按无参数/跳过处理，
 * 不因为一处怪写法让整个表单退回手写 JSON。
 */
export function parseWorkflowInputs(yml: string): WorkflowInputsResult {
  const doc: unknown = parse(yml);
  if (!isRecord(doc)) return { has_dispatch: false, inputs: [] };
  // YAML 1.1 会把裸键 on 解析成布尔 true；yaml 库默认 1.2 没这问题，
  // 但两种键都认，免得以后换解析选项时这里悄悄失效。
  const on = doc.on ?? (doc as Record<string, unknown>)[String(true)];

  // on 可以是字符串（on: workflow_dispatch）、数组（on: [push, workflow_dispatch]）
  // 或对象；只有对象形态带得了 inputs 声明。
  if (typeof on === "string") return { has_dispatch: on === "workflow_dispatch", inputs: [] };
  if (Array.isArray(on)) return { has_dispatch: on.includes("workflow_dispatch"), inputs: [] };
  if (!isRecord(on) || !("workflow_dispatch" in on)) return { has_dispatch: false, inputs: [] };

  const dispatch = on.workflow_dispatch;
  // workflow_dispatch: 后面留空（null）或没写 inputs = 有触发器、无参数
  if (!isRecord(dispatch) || !isRecord(dispatch.inputs)) return { has_dispatch: true, inputs: [] };

  const inputs: WorkflowInput[] = [];
  for (const [name, raw] of Object.entries(dispatch.inputs)) {
    // 参数声明留空（name: 后面什么都不写）是合法写法，按可选字符串处理
    const spec = isRecord(raw) ? raw : {};
    const type = TYPES.includes(spec.type as WorkflowInputType)
      ? (spec.type as WorkflowInputType)
      : "string";
    const options = Array.isArray(spec.options)
      ? spec.options.map(scalarText).filter((o): o is string => o !== null)
      : [];
    inputs.push({
      name,
      description: scalarText(spec.description) ?? "",
      required: spec.required === true,
      default: scalarText(spec.default),
      // choice 没写 options 时 GitHub 本身就拒收这个 workflow；
      // 表单没东西可下拉，降级成输入框让用户自己填
      type: type === "choice" && options.length === 0 ? "string" : type,
      options,
    });
  }
  return { has_dispatch: true, inputs };
}
