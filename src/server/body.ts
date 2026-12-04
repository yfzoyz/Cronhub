// 请求体与路径参数的统一解析：JSON 体必须是普通对象（null / 数组 / 标量 /
// 解析失败一律视为非法），路径 :id 必须是正整数。两处校验口径全仓一致，
// 避免各路由手写解析时把 null 当 {} 继续往下走、或把 NaN 绑进 SQL。

type JsonBodyContext = {
  req: {
    json(): Promise<unknown>;
  };
};

type IdParamContext = {
  req: {
    param(name: string): string | undefined;
  };
};

/** 解析 JSON 请求体：结果是普通对象时返回它，否则（null / 数组 / 标量 /
 * 解析失败）返回 null，调用方据此返回 400。 */
export async function parseJsonObject(c: JsonBodyContext): Promise<Record<string, unknown> | null> {
  let value: unknown;
  try {
    value = await c.req.json();
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/** 解析路径参数 :id：纯数字、正整数且在安全整数范围内时返回数值，否则返回 null。 */
export function parseIdParam(c: IdParamContext): number | null {
  const raw = c.req.param("id");
  if (!raw || !/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return id;
}
