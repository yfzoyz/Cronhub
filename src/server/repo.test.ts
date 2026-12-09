// 仓库 / workflow / ref 校验：routes/github.ts、routes/jobs.ts、
// routes/report.ts 三处原先各写一份，现共用 repo.ts。
import { describe, expect, it } from "vitest";
import { isValidRef, isValidRepo, isValidWorkflow } from "./repo";

describe("isValidRepo", () => {
  it("owner/repo 通过；缺斜杠/多斜杠/空段/./.. 拒绝", () => {
    expect(isValidRepo("octocat/Cronhub")).toBe(true);
    expect(isValidRepo("a/b-c.d_e")).toBe(true);
    expect(isValidRepo("owner")).toBe(false);
    expect(isValidRepo("a/b/c")).toBe(false);
    expect(isValidRepo("a//b")).toBe(false);
    expect(isValidRepo("./b")).toBe(false);
    expect(isValidRepo("a/../b")).toBe(false);
  });
});

describe("isValidWorkflow", () => {
  it("文件名/子目录/数字 ID 通过；?#\\ 与 .. 拒绝", () => {
    expect(isValidWorkflow("run.yml")).toBe(true);
    expect(isValidWorkflow("build/test.yml")).toBe(true);
    expect(isValidWorkflow("123456")).toBe(true);
    expect(isValidWorkflow("a?b.yml")).toBe(false);
    expect(isValidWorkflow("a#b")).toBe(false);
    expect(isValidWorkflow("a\\b")).toBe(false);
    expect(isValidWorkflow("../x.yml")).toBe(false);
    expect(isValidWorkflow("a/../b.yml")).toBe(false);
    expect(isValidWorkflow("-x.yml")).toBe(false);
  });
});

describe("isValidRef", () => {
  it("分支/标签/SHA 通过；以 . 开头、含 ..、.lock 结尾拒绝", () => {
    expect(isValidRef("main")).toBe(true);
    expect(isValidRef("feature/x")).toBe(true);
    expect(isValidRef("v1.0")).toBe(true);
    expect(isValidRef("refs/heads/main")).toBe(true);
    expect(isValidRef(".hidden")).toBe(false);
    expect(isValidRef("a..b")).toBe(false);
    expect(isValidRef("x.lock")).toBe(false);
    expect(isValidRef("-x")).toBe(false);
  });
});
