// SSRF 防护：监控探测与通知 Webhook 只允许访问公网 http(s) 地址。
// 校验在创建/更新时做一次、真正 fetch 前再复验一次（防存量脏数据），
// 重定向逐跳复验 Location。仅拦截 IP 字面量与明显内网主机名——
// 域名解析到私网（DNS rebinding）在 Workers 里无法预解析，属于残余风险。

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n >>> 0;
}

function isPrivateIpv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  if (n === null) return true; // 形似 IP 又解析不了，按不安全处理
  const inRange = (base: string, bits: number) => {
    const b = ipv4ToInt(base)!;
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    return (n & mask) === (b & mask);
  };
  return (
    inRange("0.0.0.0", 8) || inRange("10.0.0.0", 8) || inRange("100.64.0.0", 10) ||
    inRange("127.0.0.0", 8) || inRange("169.254.0.0", 16) || inRange("172.16.0.0", 12) ||
    inRange("192.0.0.0", 24) || inRange("192.0.2.0", 24) || inRange("192.168.0.0", 16) ||
    inRange("198.18.0.0", 15) || inRange("198.51.100.0", 24) || inRange("203.0.113.0", 24) ||
    inRange("224.0.0.0", 4) || inRange("240.0.0.0", 4)
  );
}

function isPrivateIpv6(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "::1" || h === "::") return true;
  if (/^fe[89ab]/.test(h)) return true; // fe80::/10 链路本地
  if (/^f[cd]/.test(h)) return true; // fc00::/7 唯一本地
  if (/^ff/.test(h)) return true; // ff00::/8 组播
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(h);
  if (mapped) return isPrivateIpv4(mapped[1]);
  return false;
}

/** 公网 URL 校验；httpsOnly=true 时只允许 https（通知渠道用）。 */
export function checkPublicUrl(raw: string, httpsOnly = false): { ok: true; url: URL } | { ok: false; error: string } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, error: "URL 格式无效" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { ok: false, error: "URL 必须是 http/https 地址" };
  if (httpsOnly && url.protocol !== "https:") return { ok: false, error: "Webhook 地址必须是 https:// 开头的完整 URL" };
  if (url.username || url.password) return { ok: false, error: "URL 不能内嵌用户名密码" };
  const host = url.hostname.toLowerCase();
  if (!host) return { ok: false, error: "URL 格式无效" };
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return { ok: false, error: "URL 不能指向内网地址" };
  }
  if (host.includes(":")) {
    if (isPrivateIpv6(host)) return { ok: false, error: "URL 不能指向内网地址" };
  } else if (/^[\d.]+$/.test(host)) {
    if (isPrivateIpv4(host)) return { ok: false, error: "URL 不能指向内网地址" };
  }
  return { ok: true, url };
}

/** 危险请求头黑名单：禁止覆盖 Host/长度/Cloudflare 内部头等。 */
const DANGEROUS_HEADERS = new Set([
  "host", "content-length", "transfer-encoding", "connection",
  "cf-connecting-ip", "cf-ipcountry", "cf-ray", "cf-visitor", "cf-worker",
  "x-forwarded-for", "x-forwarded-proto", "x-forwarded-host",
]);

export function isDangerousHeader(name: string): boolean {
  const n = name.toLowerCase();
  return DANGEROUS_HEADERS.has(n) || n.startsWith("cf-");
}
