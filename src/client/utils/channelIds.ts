/** 解析服务端的 notify_channel_ids（JSON 数组，null = 全部渠道；损坏按全部渠道处理） */
export function parseChannelIds(raw: string | null | undefined): number[] | null {
  try {
    const parsed = JSON.parse(raw ?? "null") as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is number => typeof x === "number") : null;
  } catch { /* 损坏按全部渠道处理 */ }
  return null;
}
