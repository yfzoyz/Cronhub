import { describe, expect, it } from "vitest";
import { computeReorderIds } from "./dragSort";

describe("computeReorderIds", () => {
  it("向下拖：移到目标位置", () => {
    expect(computeReorderIds([1, 2, 3, 4], [1, 2, 3, 4], 1, 3)).toEqual([2, 3, 1, 4]);
  });
  it("向上拖：移到目标位置", () => {
    expect(computeReorderIds([1, 2, 3, 4], [1, 2, 3, 4], 4, 2)).toEqual([1, 4, 2, 3]);
  });
  it("筛选外保持原位", () => {
    expect(computeReorderIds([1, 2, 3, 4, 5], [2, 4], 4, 2)).toEqual([1, 4, 3, 2, 5]);
  });
  it("同位置/不在筛选内返回 null", () => {
    expect(computeReorderIds([1, 2], [1, 2], 1, 1)).toBeNull();
    expect(computeReorderIds([1, 2, 3], [1, 2], 3, 1)).toBeNull();
  });
});
