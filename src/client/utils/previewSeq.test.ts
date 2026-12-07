// 预览请求序号守卫：只有最新一次请求的响应能写回，旧响应后到即丢弃。
// 覆盖线上复现的场景：单位先改成“秒”（旧规则 {value:5, unit:"s"}），
// 数值再改成 60（新规则 {value:60, unit:"s"}），旧响应晚到不能覆盖新预览。
import { describe, expect, it } from "vitest";
import { createPreviewSeq } from "./previewSeq";

describe("createPreviewSeq", () => {
  it("只有最新一次请求的响应能写回", () => {
    const seq = createPreviewSeq();
    const first = seq.next();
    const second = seq.next();
    expect(seq.isCurrent(first)).toBe(false);
    expect(seq.isCurrent(second)).toBe(true);
  });

  it("乱序到达：后到的旧响应被丢弃，先到的新响应保留", () => {
    const seq = createPreviewSeq();
    const applied: string[] = [];
    const apply = (id: number, label: string) => {
      if (seq.isCurrent(id)) applied.push(label);
    };
    const slow = seq.next(); // 旧规则 {value:5, unit:"s"} 的请求
    const fast = seq.next(); // 新规则 {value:60, unit:"s"} 的请求
    apply(fast, "60s"); // 新响应先到：写回
    apply(slow, "5s"); // 旧响应后到：丢弃
    expect(applied).toEqual(["60s"]);
  });

  it("旧请求的报错也不能清掉新预览", () => {
    const seq = createPreviewSeq();
    const oldId = seq.next();
    seq.next();
    expect(seq.isCurrent(oldId)).toBe(false);
  });

  it("不同守卫实例互不干扰", () => {
    const a = createPreviewSeq();
    const b = createPreviewSeq();
    const idA = a.next();
    b.next();
    expect(a.isCurrent(idA)).toBe(true);
  });
});
