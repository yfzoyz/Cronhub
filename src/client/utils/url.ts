/**
 * 外链 href 协议白名单：服务端返回的 URL 理论上可信，但一旦被污染
 * （如历史数据、导入数据），javascript:/data: 等协议会被直接当 href 渲染。
 * 这里在渲染层再挡一次，非法协议返回 undefined，调用方退化为纯文本。
 */

/** 仅 http:/https: 返回原值，否则 undefined。 */
export function safeHttpUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? url : undefined;
  } catch {
    return undefined;
  }
}

/** 触发 URL 的脱敏展示名：仅 origin + pathname，query（含凭据）不展示。解析失败返回原文。 */
export function linkUrlLabel(url: string): string {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`;
  } catch {
    return url;
  }
}

/** 仅 https://github.com/ 前缀返回原值，否则 undefined（GitHub 运行外链专用）。 */
export function safeGithubUrl(url?: string | null): string | undefined {
  if (!url || !url.startsWith("https://github.com/")) return undefined;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "github.com" ? url : undefined;
  } catch {
    return undefined;
  }
}
