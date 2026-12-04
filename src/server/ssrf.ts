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

/** 把 IPv6 字面量展开成 8 组 16 位整数；无法解析返回 null。
 * WHATWG URL 会把 IPv4-mapped 形式规范化为十六进制组（如 ::ffff:127.0.0.1 →
 * ::ffff:7f00:1），故不能只靠正则匹配点分十进制尾巴，必须展开后按组判定。
 * 点分尾巴（::ffff:1.2.3.4）先转成两组十六进制再展开，兼容未规范化的输入。 */
function expandIpv6(h: string): number[] | null {
  let s = h;
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (v4) {
    const n = ipv4ToInt(v4[1]);
    if (n === null) return null;
    const hi = ((n >>> 16) & 0xffff).toString(16);
    const lo = (n & 0xffff).toString(16);
    s = s.slice(0, s.length - v4[1].length) + hi + ":" + lo;
  }
  const parsePart = (part: string): number[] | null => {
    if (part === "") return [];
    const out: number[] = [];
    for (const g of part.split(":")) {
      if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
      out.push(parseInt(g, 16));
    }
    return out;
  };
  const halves = s.split("::");
  if (halves.length > 2) return null;
  if (halves.length === 1) {
    const groups = parsePart(halves[0]);
    return groups && groups.length === 8 ? groups : null;
  }
  const left = parsePart(halves[0]);
  const right = parsePart(halves[1]);
  if (!left || !right) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 0) return null;
  return [...left, ...Array(missing).fill(0), ...right];
}

/** 取展开后最后 32 位拼成点分 IPv4（mapped / NAT64 /96 的嵌入地址） */
function embeddedIpv4(groups: number[]): string {
  const hi = groups[6], lo = groups[7];
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
}

function isPrivateIpv6(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "::1" || h === "::") return true;
  const groups = expandIpv6(h);
  if (!groups) return true; // 形似 IPv6 又解析不了，按不安全处理
  const g0 = groups[0];
  if ((g0 & 0xffc0) === 0xfe80) return true; // fe80::/10 链路本地
  if ((g0 & 0xfe00) === 0xfc00) return true; // fc00::/7 唯一本地
  if ((g0 & 0xff00) === 0xff00) return true; // ff00::/8 组播
  // IPv4-mapped ::ffff:0:0/96：前 5 组 0、第 6 组 ffff，末 32 位即 IPv4
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return isPrivateIpv4(embeddedIpv4(groups));
  }
  // IPv4-translated ::ffff:0:0:0/96：前 4 组 0、第 5 组 ffff、第 6 组 0，末 32 位即 IPv4
  if (groups.slice(0, 4).every((g) => g === 0) && groups[4] === 0xffff && groups[5] === 0) {
    return isPrivateIpv4(embeddedIpv4(groups));
  }
  // NAT64 64:ff9b::/96（末 32 位即 IPv4）与本地用 64:ff9b:1::/48
  // （RFC 6052 /48 布局：IPv4 前 16 位在第 4 组，u 八位组占第 5 组高字节，
  // 后 16 位横跨第 5 组低字节与第 6 组高字节）
  if (groups[0] === 0x64 && groups[1] === 0xff9b) {
    if (groups[2] === 0 && groups[3] === 0 && groups[4] === 0 && groups[5] === 0) {
      return isPrivateIpv4(embeddedIpv4(groups));
    }
    if (groups[2] === 1) {
      const ip = `${(groups[3] >> 8) & 0xff}.${groups[3] & 0xff}.${groups[4] & 0xff}.${(groups[5] >> 8) & 0xff}`;
      return isPrivateIpv4(ip);
    }
  }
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
  // 去掉末尾点号再判定：localhost. / metadata.google.internal. 与无点形式
  // 解析到同一主机，不去点会绕过下面的内网域名拦截
  const host = url.hostname.toLowerCase().replace(/\.+$/, "");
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
  const n = name.trim().toLowerCase();
  return DANGEROUS_HEADERS.has(n) || n.startsWith("cf-");
}
