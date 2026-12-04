const REPO_RE = /^[\w.-]+\/[\w.-]+$/;

/** 合法返回 null，否则返回中文错误文案。 */
export function validateRepo(v: string): string | null {
  if (!v.trim()) return "仓库不能为空";
  return REPO_RE.test(v.trim()) ? null : "格式应为 owner/repo";
}

/** 留空视为合法（inputs 是可选的）。 */
export function validateInputsJson(v: string): string | null {
  if (!v.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(v);
  } catch {
    return "不是合法的 JSON";
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return "必须是 JSON 对象，不能是数组或基本类型";
  }
  return null;
}

// ---- 以下与服务端校验对齐（routes/jobs.ts、routes/monitors.ts、
// routes/accounts.ts、routes/notify.ts），文案与服务端一致。 ----

/**
 * 名称校验：任务名/监控名/备注名/渠道名称统一 ≤100 字。
 * label 传服务端文案里的称呼（如 "任务名"），空或超长返回「{label}必填（≤100 字）」。
 */
export function validateName(v: string, label: string): string | null {
  const t = v.trim();
  return !t || t.length > 100 ? `${label}必填（≤100 字）` : null;
}

/** 监控探测 URL：必填、≤2048 字符、http/https。 */
export function validateMonitorUrl(v: string): string | null {
  const t = v.trim();
  if (!t || t.length > 2048) return "URL 必填（≤2048 字符）";
  try {
    const u = new URL(t);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "URL 必须是 http/https 地址";
    return null;
  } catch {
    return "URL 格式无效";
  }
}

/** 联动触发 URL：可选，≤2048 字符，http/https（公网校验在服务端）。 */
export function validateTriggerUrl(v: string): string | null {
  const t = v.trim();
  if (!t) return null;
  if (t.length > 2048) return "URL 过长（≤2048 字符）";
  try {
    const u = new URL(t);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "URL 必须是 http/https 地址";
    return null;
  } catch {
    return "URL 格式无效";
  }
}

/** 关键词：可选，≤200 字符。 */
export function validateKeyword(v: string): string | null {
  return v.trim().length > 200 ? "关键词长度不能超过 200 字符" : null;
}

/** 自定义请求头：可选，≤4096 字符，且为字符串值的 JSON 对象。 */
export function validateHeadersJson(v: string): string | null {
  const t = v.trim();
  if (!t) return null;
  if (v.length > 4096) return "自定义请求头过大（≤4KB）";
  try {
    const parsed = JSON.parse(t) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return "必须是 JSON 对象，如 {\"X-Token\": \"abc\"}";
    }
    if (!Object.values(parsed).every(x => typeof x === "string")) return "请求头的值必须是字符串";
    return null;
  } catch {
    return "不是合法的 JSON";
  }
}

/**
 * GitHub PAT：≥20 字符。
 * required=true（新建账号）用服务端新建文案；false（编辑时留空=不修改）
 * 空值合法，非空过短用服务端更新文案。
 */
export function validateToken(v: string, required = true): string | null {
  const t = v.trim();
  if (!t) return required ? "token 长度太短，请粘贴完整的 PAT" : null;
  if (t.length < 20) return required ? "token 长度太短，请粘贴完整的 PAT" : "token 长度太短";
  return null;
}
