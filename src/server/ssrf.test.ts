import { describe, expect, it } from "vitest";
import { checkPublicUrl, isDangerousHeader } from "./ssrf";

describe("checkPublicUrl IPv4-mapped IPv6", () => {
  it("blocks hex-normalized mapped private addresses (WHATWG URL 规范化形式)", () => {
    // new URL() 会把 ::ffff:127.0.0.1 规范化为 ::ffff:7f00:1，只匹配点分
    // 十进制的正则永远命中不了——必须展开成 8 组按末 32 位判定
    expect(checkPublicUrl("http://[::ffff:127.0.0.1]/").ok).toBe(false);
    expect(checkPublicUrl("http://[::ffff:7f00:1]/").ok).toBe(false);
    expect(checkPublicUrl("http://[::ffff:169.254.169.254]/").ok).toBe(false);
    expect(checkPublicUrl("http://[::ffff:a9fe:a9fe]/").ok).toBe(false);
    expect(checkPublicUrl("http://[::ffff:10.0.0.1]/").ok).toBe(false);
    expect(checkPublicUrl("http://[::ffff:0:1]/").ok).toBe(false); // 0.0.0.1
    expect(checkPublicUrl("http://[::ffff:192.168.1.1]/").ok).toBe(false);
  });

  it("blocks IPv4-translated ::ffff:0:xxxx form", () => {
    expect(checkPublicUrl("http://[::ffff:0:7f00:1]/").ok).toBe(false); // 127.0.0.1
    expect(checkPublicUrl("http://[::ffff:0:a00:1]/").ok).toBe(false); // 10.0.0.1
  });

  it("allows mapped public addresses", () => {
    expect(checkPublicUrl("http://[::ffff:8.8.8.8]/").ok).toBe(true);
    expect(checkPublicUrl("http://[::ffff:808:808]/").ok).toBe(true); // 8.8.8.8 十六进制形式
    expect(checkPublicUrl("http://[::ffff:0:808:808]/").ok).toBe(true);
  });

  it("blocks NAT64-embedded private addresses", () => {
    expect(checkPublicUrl("http://[64:ff9b::a9fe:a9fe]/").ok).toBe(false); // /96 → 169.254.169.254
    expect(checkPublicUrl("http://[64:ff9b::7f00:1]/").ok).toBe(false); // /96 → 127.0.0.1
    // /48（RFC 6052 布局）→ 169.254.169.254
    expect(checkPublicUrl("http://[64:ff9b:1:a9fe:a9:fe00::]/").ok).toBe(false);
  });

  it("allows NAT64-embedded public addresses", () => {
    expect(checkPublicUrl("http://[64:ff9b::808:808]/").ok).toBe(true); // 8.8.8.8
  });

  it("still blocks plain private IPv6 and allows public IPv6", () => {
    expect(checkPublicUrl("http://[::1]/").ok).toBe(false);
    expect(checkPublicUrl("http://[fe80::1]/").ok).toBe(false);
    expect(checkPublicUrl("http://[fd00::1]/").ok).toBe(false);
    expect(checkPublicUrl("http://[2606:4700:4700::1111]/").ok).toBe(true);
  });
});

describe("checkPublicUrl trailing dot hostnames", () => {
  it("blocks localhost. and metadata.google.internal. with trailing dot", () => {
    expect(checkPublicUrl("http://localhost./").ok).toBe(false);
    expect(checkPublicUrl("http://metadata.google.internal./").ok).toBe(false);
    expect(checkPublicUrl("http://foo.local./").ok).toBe(false);
    expect(checkPublicUrl("http://127.0.0.1./").ok).toBe(false);
  });

  it("allows ordinary public URLs", () => {
    expect(checkPublicUrl("https://example.com/health").ok).toBe(true);
    expect(checkPublicUrl("https://example.com./health").ok).toBe(true);
    expect(checkPublicUrl("http://8.8.8.8/").ok).toBe(true);
  });
});

describe("isDangerousHeader", () => {
  it("trims whitespace before matching", () => {
    expect(isDangerousHeader(" Host ")).toBe(true);
    expect(isDangerousHeader("CF-Ray")).toBe(true);
    expect(isDangerousHeader("X-Custom")).toBe(false);
  });
});
