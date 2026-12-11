// workflow yml 参数声明解析（workflow-inputs.ts）：各类型、on 的几种
// 写法、默认值类型归一、畸形输入。示例全是通用占位。
import { describe, expect, it } from "vitest";
import { parseWorkflowInputs } from "./workflow-inputs";

describe("parseWorkflowInputs", () => {
  it("choice + boolean + string：顺序、默认值、选项、说明都对", () => {
    const r = parseWorkflowInputs(`
name: Cleanup
on:
  workflow_dispatch:
    inputs:
      environment:
        description: '目标环境'
        required: false
        default: 'staging'
        type: choice
        options:
          - staging
          - production
      dry_run:
        description: '只演练不真删'
        required: false
        default: true
        type: boolean
      keep_days:
        description: '保留最近几天'
        required: true
        type: string
jobs:
  cleanup:
    runs-on: ubuntu-latest
`);
    expect(r.has_dispatch).toBe(true);
    expect(r.inputs).toEqual([
      { name: "environment", description: "目标环境", required: false, default: "staging", type: "choice", options: ["staging", "production"] },
      { name: "dry_run", description: "只演练不真删", required: false, default: "true", type: "boolean", options: [] },
      { name: "keep_days", description: "保留最近几天", required: true, default: null, type: "string", options: [] },
    ]);
  });

  it("无 inputs：workflow_dispatch 留空 / 只有别的键，都是有触发器无参数", () => {
    expect(parseWorkflowInputs("on:\n  workflow_dispatch:\n")).toEqual({ has_dispatch: true, inputs: [] });
    expect(parseWorkflowInputs("on:\n  workflow_dispatch:\n    inputs:\n")).toEqual({ has_dispatch: true, inputs: [] });
    expect(parseWorkflowInputs("on:\n  push:\n  workflow_dispatch: {}\n")).toEqual({ has_dispatch: true, inputs: [] });
  });

  it("on 为字符串 / 数组：只判有没有触发器，带不了参数", () => {
    expect(parseWorkflowInputs("on: workflow_dispatch\n")).toEqual({ has_dispatch: true, inputs: [] });
    expect(parseWorkflowInputs("on: push\n")).toEqual({ has_dispatch: false, inputs: [] });
    expect(parseWorkflowInputs("on: [push, workflow_dispatch]\n")).toEqual({ has_dispatch: true, inputs: [] });
    expect(parseWorkflowInputs("on:\n  - push\n  - schedule\n")).toEqual({ has_dispatch: false, inputs: [] });
  });

  it("没有 workflow_dispatch / 没有 on / 空文件", () => {
    expect(parseWorkflowInputs("on:\n  schedule:\n    - cron: '0 0 * * *'\n")).toEqual({ has_dispatch: false, inputs: [] });
    expect(parseWorkflowInputs("name: x\njobs: {}\n")).toEqual({ has_dispatch: false, inputs: [] });
    expect(parseWorkflowInputs("")).toEqual({ has_dispatch: false, inputs: [] });
  });

  it("引号键 \"on\" 与数字/布尔默认值、数字 options 都归一成字符串", () => {
    const r = parseWorkflowInputs(`
"on":
  workflow_dispatch:
    inputs:
      keep_days:
        type: number
        default: 30
      copies:
        type: choice
        default: 5
        options: [1, 5, 10]
      compress:
        type: boolean
        default: false
`);
    expect(r.inputs.map(i => [i.name, i.default, i.type, i.options])).toEqual([
      ["keep_days", "30", "number", []],
      ["copies", "5", "choice", ["1", "5", "10"]],
      ["compress", "false", "boolean", []],
    ]);
  });

  it("未知 type 当 string；choice 没 options 降级输入框；参数声明留空按可选字符串", () => {
    const r = parseWorkflowInputs(`
on:
  workflow_dispatch:
    inputs:
      note:
        type: fancy
      target:
        type: choice
      anything:
`);
    expect(r.inputs.map(i => [i.name, i.type, i.required, i.default])).toEqual([
      ["note", "string", false, null],
      ["target", "string", false, null],
      ["anything", "string", false, null],
    ]);
  });

  it("environment 类型保留；description 缺省为空串", () => {
    const r = parseWorkflowInputs("on:\n  workflow_dispatch:\n    inputs:\n      env:\n        type: environment\n        required: true\n");
    expect(r.inputs).toEqual([
      { name: "env", description: "", required: true, default: null, type: "environment", options: [] },
    ]);
  });

  it("畸形 YAML 抛错（调用方转「yml 解析失败」），结构怪但合法的不抛", () => {
    expect(() => parseWorkflowInputs("on:\n  workflow_dispatch:\n   inputs: [unclosed\n")).toThrow();
    expect(() => parseWorkflowInputs("\t- bad indent\n\tkey: v\n")).toThrow();
    expect(parseWorkflowInputs("on: 42\n")).toEqual({ has_dispatch: false, inputs: [] });
    expect(parseWorkflowInputs("on:\n  workflow_dispatch:\n    inputs: hello\n")).toEqual({ has_dispatch: true, inputs: [] });
    expect(parseWorkflowInputs("- just\n- a list\n")).toEqual({ has_dispatch: false, inputs: [] });
  });
});
