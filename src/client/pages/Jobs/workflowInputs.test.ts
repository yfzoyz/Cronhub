// 参数控件 ↔ inputs_json 互转与老任务回填判定（workflowInputs.ts）。
import { describe, expect, it } from "vitest";
import { defaultValues, matchExisting, missingRequired, valuesToJson, type WorkflowInput } from "./workflowInputs";

const INPUTS: WorkflowInput[] = [
  { name: "environment", description: "目标环境", required: false, default: "staging", type: "choice", options: ["staging", "production"] },
  { name: "dry_run", description: "", required: false, default: "true", type: "boolean", options: [] },
  { name: "keep_days", description: "", required: true, default: null, type: "string", options: [] },
  { name: "note", description: "", required: false, default: null, type: "string", options: [] },
];

describe("workflowInputs", () => {
  it("默认值：choice 停默认项、开关按默认、没默认的输入框为空", () => {
    expect(defaultValues(INPUTS)).toEqual({ environment: "staging", dry_run: "true", keep_days: "", note: "" });
  });

  it("choice 的 default 不在 options 里时停第一项；开关没默认是关", () => {
    const odd: WorkflowInput[] = [
      { name: "environment", description: "", required: false, default: "dev", type: "choice", options: ["staging", "production"] },
      { name: "compress", description: "", required: false, default: null, type: "boolean", options: [] },
    ];
    expect(defaultValues(odd)).toEqual({ environment: "staging", compress: "false" });
  });

  it("控件转 JSON：全字符串、空值省略键、全空返回空串", () => {
    expect(valuesToJson(INPUTS, { environment: "production", dry_run: "false", keep_days: "7", note: "" }))
      .toBe('{"environment":"production","dry_run":"false","keep_days":"7"}');
    expect(valuesToJson([INPUTS[3]], { note: "" })).toBe("");
    expect(valuesToJson([], {})).toBe("");
  });

  it("老任务回填：存量值盖默认、没存的键补默认、数字/布尔存量也认", () => {
    expect(matchExisting('{"environment":"production","keep_days":"7"}', INPUTS))
      .toEqual({ environment: "production", dry_run: "true", keep_days: "7", note: "" });
    expect(matchExisting('{"dry_run":false,"keep_days":30}', INPUTS))
      .toEqual({ environment: "staging", dry_run: "false", keep_days: "30", note: "" });
    expect(matchExisting("", INPUTS)).toEqual(defaultValues(INPUTS));
    expect(matchExisting("{}", INPUTS)).toEqual(defaultValues(INPUTS));
  });

  it("对不上声明一律 null（停手写模式，不丢键）", () => {
    expect(matchExisting('{"renamed":"x"}', INPUTS)).toBeNull();          // 声明外的键
    expect(matchExisting('{"environment":"dev"}', INPUTS)).toBeNull();    // choice 值不在 options
    expect(matchExisting('{"dry_run":"yes"}', INPUTS)).toBeNull();        // 开关不是 true/false
    expect(matchExisting('{"note":{"a":1}}', INPUTS)).toBeNull();         // 值是对象
    expect(matchExisting("{bad json", INPUTS)).toBeNull();
    expect(matchExisting("[1,2]", INPUTS)).toBeNull();
    expect(matchExisting('{"note":"x"}', [])).toBeNull();                 // workflow 已无参数但存量有键
  });

  it("必填缺失只报空着的必填项", () => {
    expect(missingRequired(INPUTS, defaultValues(INPUTS))).toEqual(["keep_days"]);
    expect(missingRequired(INPUTS, { ...defaultValues(INPUTS), keep_days: "7" })).toEqual([]);
    expect(missingRequired(INPUTS, { ...defaultValues(INPUTS), keep_days: "  " })).toEqual(["keep_days"]);
  });
});
