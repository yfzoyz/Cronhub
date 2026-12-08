import { describe, expect, it } from "vitest";
import { normalizeNumInputText, numInputChange } from "./NumInput";

describe("NumInput 文本归一化", () => {
  it("删空显示空串，传给表单的数值仍为 0", () => {
    expect(numInputChange("")).toEqual({ text: "", value: 0 });
  });

  it("删空后再输入 1 显示 1，不拼成 01", () => {
    expect(numInputChange("1")).toEqual({ text: "1", value: 1 });
    expect(numInputChange("01")).toEqual({ text: "1", value: 1 });
    expect(normalizeNumInputText("007")).toBe("7");
  });

  it("单个 0 与正常多位数不变", () => {
    expect(numInputChange("0")).toEqual({ text: "0", value: 0 });
    expect(numInputChange("10")).toEqual({ text: "10", value: 10 });
    expect(numInputChange("90")).toEqual({ text: "90", value: 90 });
  });
});
