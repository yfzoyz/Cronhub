import { describe, expect, it } from "vitest";
import { createSessionToken, verifySessionToken } from "./crypto";

const SECRET = "test-token-enc-key-0123456789abcdef";

describe("session token epoch binding", () => {
  it("verifies a freshly issued token", async () => {
    const token = await createSessionToken(SECRET, 3, 1_700_000_000_000);
    await expect(verifySessionToken(token, SECRET, 3, 1_700_000_000_000)).resolves.toBe(true);
  });

  it("rejects tampered epoch (改密踢出不可绕过)", async () => {
    const token = await createSessionToken(SECRET, 0, 1_700_000_000_000);
    const tampered = token.replace(/^0\./, "1.");
    // epoch 已入签名：把 0 改成 1 后即使按 epoch=1 验也应失败
    await expect(verifySessionToken(tampered, SECRET, 1, 1_700_000_000_000)).resolves.toBe(false);
  });

  it("rejects old epoch after password change", async () => {
    const token = await createSessionToken(SECRET, 0, 1_700_000_000_000);
    await expect(verifySessionToken(token, SECRET, 1, 1_700_000_000_000)).resolves.toBe(false);
  });

  it("rejects two-part legacy token and wrong secret", async () => {
    const token = await createSessionToken(SECRET, 0, 1_700_000_000_000);
    const twoPart = token.split(".").slice(1).join(".");
    await expect(verifySessionToken(twoPart, SECRET, 0, 1_700_000_000_000)).resolves.toBe(false);
    await expect(verifySessionToken(token, "other-secret", 0, 1_700_000_000_000)).resolves.toBe(false);
    await expect(verifySessionToken(token, "", 0, 1_700_000_000_000)).resolves.toBe(false);
  });
});
