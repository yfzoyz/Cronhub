type ApiResp<T> = { ok: true; data: T } | { ok: false; error: string };

// 网络挂死（弱网、代理黑洞）时骨架屏会永远转下去，30s 是耐心的上限
const TIMEOUT_MS = 30_000;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers },
    });
  } catch {
    // 网络断开、DNS 失败或超时：给一句可读文案，而不是把裸 TypeError 冒给 toast
    throw new Error("网络异常或请求超时，请稍后重试");
  }
  if (res.status === 401 && !path.startsWith("/api/auth/")) {
    location.href = "/login";
    throw new Error("未登录");
  }
  const json = (await res.json().catch(
    () => ({ ok: false, error: `响应解析失败（HTTP ${res.status}）` }),
  )) as ApiResp<T>;
  if (!json.ok) throw new Error(json.error);
  return json.data;
}

// 在途 GET 合并：同一 URL 并发请求（如初始加载与自动刷新同 tick）只发一次，
// 共享同一个 Promise，完成后清除。仅 GET，错误语义不变（共享同一次拒绝）。
const inflightGets = new Map<string, Promise<unknown>>();

export const get = <T,>(path: string): Promise<T> => {
  const existing = inflightGets.get(path);
  if (existing) return existing as Promise<T>;
  const p = request<T>(path).finally(() => {
    // 写操作 clear() 后新 GET 可能已把同 path 换成新 Promise；旧请求结算时
    // 只删自己那条，避免把还在飞的新请求误摘（误摘仅多发一次请求，无正确性问题）
    if (inflightGets.get(path) === p) inflightGets.delete(path);
  });
  inflightGets.set(path, p);
  return p;
};
// 写操作发出前清掉在途 GET：避免慢网下后台轮询的旧 GET 被操作后的
// 立即刷新复用、拿到修改前快照（clear 后在途请求照常完成，只是不再被复用）。
export const post = <T,>(path: string, body?: unknown) => {
  inflightGets.clear();
  return request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
};
export const put = <T,>(path: string, body: unknown) => {
  inflightGets.clear();
  return request<T>(path, { method: "PUT", body: JSON.stringify(body) });
};
export const del = <T,>(path: string) => {
  inflightGets.clear();
  return request<T>(path, { method: "DELETE" });
};

/** 统一的报错文案提取：catch 到的未必是 Error（Promise.reject 可以扔任何值）。 */
export function errText(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "string" && e) return e;
  return "操作失败，请重试";
}
