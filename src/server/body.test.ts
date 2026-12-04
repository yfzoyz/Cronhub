import { describe, expect, it } from "vitest";
import { parseIdParam, parseJsonObject } from "./body";

/** 伪造最小 Hono Context：json() 返回给定值或抛错，param() 返回给定 id。 */
function jsonCtx(value: unknown) {
  return {
    req: {
      json: async () => value,
      param: () => undefined,
    },
  };
}

function brokenJsonCtx() {
  return {
    req: {
      json: async () => {
        throw new SyntaxError("Unexpected token");
      },
      param: () => undefined,
    },
  };
}

function idCtx(id: string | undefined) {
  return {
    req: {
      json: async () => ({}),
      param: (name: string) => (name === "id" ? id : undefined),
    },
  };
}

describe("parseJsonObject", () => {
  it("returns a plain object as-is", async () => {
    await expect(parseJsonObject(jsonCtx({ a: 1, b: "x" }))).resolves.toEqual({ a: 1, b: "x" });
    await expect(parseJsonObject(jsonCtx({}))).resolves.toEqual({});
  });

  it("returns null for JSON null", async () => {
    await expect(parseJsonObject(jsonCtx(null))).resolves.toBeNull();
  });

  it("returns null for arrays", async () => {
    await expect(parseJsonObject(jsonCtx([1, 2, 3]))).resolves.toBeNull();
    await expect(parseJsonObject(jsonCtx([]))).resolves.toBeNull();
  });

  it("returns null for scalars", async () => {
    await expect(parseJsonObject(jsonCtx("text"))).resolves.toBeNull();
    await expect(parseJsonObject(jsonCtx(42))).resolves.toBeNull();
    await expect(parseJsonObject(jsonCtx(true))).resolves.toBeNull();
    await expect(parseJsonObject(jsonCtx(undefined))).resolves.toBeNull();
  });

  it("returns null when the body is not valid JSON", async () => {
    await expect(parseJsonObject(brokenJsonCtx())).resolves.toBeNull();
  });
});

describe("parseIdParam", () => {
  it("accepts positive integers", () => {
    expect(parseIdParam(idCtx("1"))).toBe(1);
    expect(parseIdParam(idCtx("42"))).toBe(42);
    expect(parseIdParam(idCtx("9007199254740991"))).toBe(9007199254740991);
  });

  it("rejects zero", () => {
    expect(parseIdParam(idCtx("0"))).toBeNull();
  });

  it("rejects negatives", () => {
    expect(parseIdParam(idCtx("-1"))).toBeNull();
    expect(parseIdParam(idCtx("-42"))).toBeNull();
  });

  it("rejects decimals and scientific notation", () => {
    expect(parseIdParam(idCtx("1.5"))).toBeNull();
    expect(parseIdParam(idCtx("1e3"))).toBeNull();
    expect(parseIdParam(idCtx("1."))).toBeNull();
  });

  it("rejects non-numeric and empty values", () => {
    expect(parseIdParam(idCtx("abc"))).toBeNull();
    expect(parseIdParam(idCtx("12a"))).toBeNull();
    expect(parseIdParam(idCtx(""))).toBeNull();
    expect(parseIdParam(idCtx(" 1"))).toBeNull();
    expect(parseIdParam(idCtx("1 "))).toBeNull();
    expect(parseIdParam(idCtx(undefined))).toBeNull();
  });

  it("rejects integers beyond the safe range", () => {
    expect(parseIdParam(idCtx("9007199254740992"))).toBeNull();
    expect(parseIdParam(idCtx("99999999999999999999999"))).toBeNull();
  });
});
