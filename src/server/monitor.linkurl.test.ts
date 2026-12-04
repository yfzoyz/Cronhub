import { describe, expect, it, vi } from "vitest";
import { SubrequestBudget } from "./budget";
import { linkUrlLabel, triggerLinkUrl } from "./monitor";

function res(status: number, headers: Record<string, string> = {}): Response {
  return new Response(null, { status, headers });
}

describe("linkUrlLabel 脱敏", () => {
  it("只保留 origin+路径，不带 query 凭据", () => {
    expect(linkUrlLabel("https://pellafree.oyz.workers.dev/restart?pwd=123456&account=admin@nezha.loc.cc"))
      .toBe("https://pellafree.oyz.workers.dev/restart");
  });
  it("非法 URL 回退占位名", () => {
    expect(linkUrlLabel("not a url")).toBe("触发URL");
  });
});

describe("triggerLinkUrl", () => {
  it("200 成功，label 脱敏", async () => {
    const fetchFn = vi.fn(async () => res(200));
    const r = await triggerLinkUrl("https://example.com/restart?pwd=secret", fetchFn as never);
    expect(r.ok).toBe(true);
    expect(r.label).toBe("https://example.com/restart");
    expect(r.error).toBeNull();
  });

  it("500 判失败，错误不含 query", async () => {
    const fetchFn = vi.fn(async () => res(500));
    const r = await triggerLinkUrl("https://example.com/restart?pwd=secret", fetchFn as never);
    expect(r.ok).toBe(false);
    expect(r.error).toContain("500");
    expect(r.error).not.toContain("secret");
  });

  it("内网 URL 直接拒绝且不发请求", async () => {
    const fetchFn = vi.fn(async () => res(200));
    const r = await triggerLinkUrl("http://169.254.169.254/latest/meta-data/", fetchFn as never);
    expect(r.ok).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("重定向跳内网被拦", async () => {
    const fetchFn = vi.fn(async () => res(302, { location: "http://127.0.0.1/admin" }));
    const r = await triggerLinkUrl("https://example.com/restart", fetchFn as never);
    expect(r.ok).toBe(false);
    expect(r.error).toContain("重定向目标不安全");
  });

  it("重定向到公网跟随成功", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(res(302, { location: "https://example.com/done" }))
      .mockResolvedValueOnce(res(204));
    const r = await triggerLinkUrl("https://example.com/restart", fetchFn as never);
    expect(r.ok).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("预算耗尽跳过且不发请求", async () => {
    const budget = new SubrequestBudget(0);
    const fetchFn = vi.fn(async () => res(200));
    const r = await triggerLinkUrl("https://example.com/restart", fetchFn as never, budget);
    expect(r.ok).toBe(false);
    expect(r.error).toContain("预算耗尽");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("网络错误不泄漏 URL 参数", async () => {
    const fetchFn = vi.fn(async () => { throw new Error("fetch failed https://example.com/restart?pwd=secret"); });
    const r = await triggerLinkUrl("https://example.com/restart?pwd=secret", fetchFn as never);
    expect(r.ok).toBe(false);
    expect(r.error).toBe("网络错误");
  });
});
