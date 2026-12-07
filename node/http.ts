// Node 版 admin 接口共用的 JSON 响应 helper（upgrade/backup/setup 三处原先各写一份）。
export const jsonOk = (data: unknown, status = 200) => Response.json({ ok: true, data }, { status });
export const jsonErr = (error: string, status: number) => Response.json({ ok: false, error }, { status });

export async function readJsonBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const b = (await req.json()) as unknown;
    return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
