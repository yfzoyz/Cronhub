import { Hono, type Context } from "hono";
import { decryptText } from "../crypto";
import { encodeRepo, encodeWorkflowId, githubHeaders } from "../github";
import { drainBody } from "../http";
import { isValidRepo } from "../repo";
import { parseWorkflowInputs } from "../workflow-inputs";
import type { AccountRow, Env } from "../types";

const githubRoutes = new Hono<{ Bindings: Env }>();

export type WorkflowItem = { id: string; name: string; path: string; state: string };
export type RepoItem = { full_name: string; private: boolean };

type TokenResult =
  | { ok: true; token: string }
  | { ok: false; status: 400 | 404 | 500; error: string };

/** 按 account_id 取账号并解密 PAT（仓库/workflow 列表共用）。 */
async function accountToken(c: Context<{ Bindings: Env }>): Promise<TokenResult> {
  const accountId = Number(c.req.query("account_id") ?? 0);
  if (!Number.isInteger(accountId) || accountId < 1) {
    return { ok: false, status: 400, error: "请先选择账号" };
  }
  const account = await c.env.DB.prepare("SELECT * FROM accounts WHERE id=?")
    .bind(accountId)
    .first<AccountRow>();
  if (!account) return { ok: false, status: 404, error: "账号不存在" };
  try {
    return { ok: true, token: await decryptText(account.token_encrypted, c.env.TOKEN_ENC_KEY) };
  } catch {
    return { ok: false, status: 500, error: "token 解密失败（TOKEN_ENC_KEY 是否变更？）" };
  }
}

/**
 * 列出 PAT 可访问的全部仓库（供任务表单仓库下拉）。
 * 不逐个筛 workflow：一次 /user/repos（每页 100，超量才分页，上限 10 页），
 * 公库/私库标记随列表返回，前端分组 + 本地搜索；选中后再查该仓库 workflow。
 */
githubRoutes.get("/repos", async (c) => {
  const auth = await accountToken(c);
  if (!auth.ok) return c.json({ ok: false, error: auth.error }, auth.status);

  const repos: RepoItem[] = [];
  const seen = new Set<string>();
  for (let page = 1; page <= 10; page++) {
    const url = "https://api.github.com/user/repos?per_page=100"
      + `&page=${page}&sort=pushed&direction=desc`
      + "&affiliation=owner,collaborator,organization_member";
    const res = await fetch(url, {
      headers: githubHeaders(auth.token, false),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    if (!res) return c.json({ ok: false, error: "请求 GitHub 失败，请稍后重试" }, 502);
    if (!res.ok) {
      await drainBody(res);
      if (res.status === 401) return c.json({ ok: false, error: "PAT 无效或已过期" }, 401);
      if (res.status === 403) return c.json({ ok: false, error: "PAT 缺少元数据读取权限（fine-grained 需勾选 Metadata: Read）" }, 403);
      return c.json({ ok: false, error: `GitHub API ${res.status}` }, 502);
    }
    const data = (await res.json()) as Array<{ full_name?: unknown; private?: unknown }>;
    if (!Array.isArray(data)) return c.json({ ok: false, error: "GitHub 返回格式异常" }, 502);
    for (const r of data) {
      const fullName = typeof r.full_name === "string" ? r.full_name : "";
      if (!isValidRepo(fullName) || seen.has(fullName)) continue;
      seen.add(fullName);
      repos.push({ full_name: fullName, private: r.private === true });
    }
    if (data.length < 100) break;
  }
  return c.json({ ok: true, data: { repos } });
});

/**
 * 列出仓库可触发的 workflows（供任务表单下拉选择）。
 * 仓库里任意有 Actions 读权限的 PAT 都可调用；数字 ID 直接可用于 dispatches
 * 端点，比文件名更稳（子目录重名文件不会歧义）。
 */
githubRoutes.get("/workflows", async (c) => {
  const repo = (c.req.query("repo") ?? "").trim();
  if (!isValidRepo(repo)) {
    return c.json({ ok: false, error: "请先选择账号并填写 owner/repo" }, 400);
  }
  const auth = await accountToken(c);
  if (!auth.ok) {
    // 保持原有文案：账号参数不合规时与仓库一起提示
    if (auth.status === 400) return c.json({ ok: false, error: "请先选择账号并填写 owner/repo" }, 400);
    return c.json({ ok: false, error: auth.error }, auth.status);
  }

  const res = await fetch(
    `https://api.github.com/repos/${encodeRepo(repo)}/actions/workflows?per_page=100`,
    { headers: githubHeaders(auth.token, false), signal: AbortSignal.timeout(15_000) },
  ).catch(() => null);
  if (!res) return c.json({ ok: false, error: "请求 GitHub 失败，请稍后重试" }, 502);
  if (!res.ok) {
    await drainBody(res);
    if (res.status === 404) return c.json({ ok: false, error: "仓库不存在，或 PAT 无权访问该仓库" }, 404);
    if (res.status === 403) return c.json({ ok: false, error: "PAT 缺少 Actions 读取权限（fine-grained 需勾选 Actions: Read）" }, 403);
    return c.json({ ok: false, error: `GitHub API ${res.status}` }, 502);
  }

  const data = (await res.json()) as {
    workflows?: Array<{ id: number; name: string | null; path: string; state: string }>;
  };
  const workflows: WorkflowItem[] = (data.workflows ?? []).map((w) => ({
    id: String(w.id),
    name: w.name ?? "",
    path: w.path,
    state: w.state,
  }));
  return c.json({ ok: true, data: { workflows } });
});

/**
 * 读某个 workflow 的参数声明（供任务表单把 inputs 做成下拉/开关/输入框）。
 * GitHub 的 workflow 列表接口不带参数信息，只能拉 yml 原文自己解析：
 * 先按数字 ID / 文件名查到文件 path，再按所选分支取 contents。
 * 参数以运行分支上的 yml 为准——换分支表单会重新拉。
 */
githubRoutes.get("/workflow-inputs", async (c) => {
  const repo = (c.req.query("repo") ?? "").trim();
  const workflowId = (c.req.query("workflow_id") ?? "").trim();
  const ref = (c.req.query("ref") ?? "").trim() || "main";
  if (!isValidRepo(repo) || !workflowId) {
    return c.json({ ok: false, error: "请先选择账号、填写 owner/repo 并选择 workflow" }, 400);
  }
  let encodedId: string;
  try {
    encodedId = encodeWorkflowId(workflowId);
  } catch {
    return c.json({ ok: false, error: "workflow 文件名非法" }, 400);
  }
  const auth = await accountToken(c);
  if (!auth.ok) {
    if (auth.status === 400) return c.json({ ok: false, error: "请先选择账号、填写 owner/repo 并选择 workflow" }, 400);
    return c.json({ ok: false, error: auth.error }, auth.status);
  }
  const get = (url: string) => fetch(url, {
    headers: githubHeaders(auth.token, false), signal: AbortSignal.timeout(15_000),
  }).catch(() => null);

  const meta = await get(`https://api.github.com/repos/${encodeRepo(repo)}/actions/workflows/${encodedId}`);
  if (!meta) return c.json({ ok: false, error: "请求 GitHub 失败，请稍后重试" }, 502);
  if (!meta.ok) {
    await drainBody(meta);
    if (meta.status === 401) return c.json({ ok: false, error: "PAT 无效或已过期" }, 401);
    if (meta.status === 404) return c.json({ ok: false, error: "workflow 不存在，或 PAT 无权访问该仓库" }, 404);
    if (meta.status === 403) return c.json({ ok: false, error: "PAT 缺少 Actions 读取权限（fine-grained 需勾选 Actions: Read）" }, 403);
    return c.json({ ok: false, error: `GitHub API ${meta.status}` }, 502);
  }
  const path = ((await meta.json()) as { path?: unknown }).path;
  if (typeof path !== "string" || !path) {
    return c.json({ ok: false, error: "GitHub 返回格式异常" }, 502);
  }

  // path 形如 .github/workflows/run.yml，分段编码同 workflow 文件名；
  // ref 只作 query 参数整体编码，分支名里带 / 或特殊字符也注入不了别的参数
  let encodedPath: string;
  try {
    encodedPath = encodeWorkflowId(path);
  } catch {
    return c.json({ ok: false, error: "GitHub 返回的 workflow 路径异常" }, 502);
  }
  const file = await get(
    `https://api.github.com/repos/${encodeRepo(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`,
  );
  if (!file) return c.json({ ok: false, error: "请求 GitHub 失败，请稍后重试" }, 502);
  if (!file.ok) {
    await drainBody(file);
    if (file.status === 401) return c.json({ ok: false, error: "PAT 无效或已过期" }, 401);
    if (file.status === 404) return c.json({ ok: false, error: `分支 ${ref} 上找不到这个 workflow 文件，或 PAT 无权访问` }, 404);
    if (file.status === 403) return c.json({ ok: false, error: "PAT 缺少 Contents 读取权限（fine-grained 需勾选 Contents: Read）" }, 403);
    return c.json({ ok: false, error: `GitHub API ${file.status}` }, 502);
  }
  const data = (await file.json()) as { content?: unknown; encoding?: unknown };
  if (typeof data.content !== "string" || data.encoding !== "base64") {
    return c.json({ ok: false, error: "GitHub 返回格式异常" }, 502);
  }
  // base64 里带换行；atob 出来的是字节串，中文说明要再按 UTF-8 解
  const bin = atob(data.content.replace(/\s/g, ""));
  const yml = new TextDecoder().decode(Uint8Array.from(bin, ch => ch.charCodeAt(0)));
  try {
    return c.json({ ok: true, data: parseWorkflowInputs(yml) });
  } catch {
    return c.json({ ok: false, error: "workflow yml 解析失败，文件本身可能有语法错误" }, 422);
  }
});

/**
 * 列出仓库的分支（供备份设置分支下拉）。分页上限同仓库列表；
 * 分支名只回名字，选中或手填新分支名都由备份同步逻辑处理（不存在自动新建）。
 */
githubRoutes.get("/branches", async (c) => {
  const repo = (c.req.query("repo") ?? "").trim();
  if (!isValidRepo(repo)) {
    return c.json({ ok: false, error: "请先选择账号并填写 owner/repo" }, 400);
  }
  const auth = await accountToken(c);
  if (!auth.ok) {
    if (auth.status === 400) return c.json({ ok: false, error: "请先选择账号并填写 owner/repo" }, 400);
    return c.json({ ok: false, error: auth.error }, auth.status);
  }

  const branches: string[] = [];
  const seen = new Set<string>();
  for (let page = 1; page <= 10; page++) {
    const res = await fetch(
      `https://api.github.com/repos/${encodeRepo(repo)}/branches?per_page=100&page=${page}`,
      { headers: githubHeaders(auth.token, false), signal: AbortSignal.timeout(15_000) },
    ).catch(() => null);
    if (!res) return c.json({ ok: false, error: "请求 GitHub 失败，请稍后重试" }, 502);
    if (!res.ok) {
      await drainBody(res);
      if (res.status === 401) return c.json({ ok: false, error: "PAT 无效或已过期" }, 401);
      if (res.status === 404) return c.json({ ok: false, error: "仓库不存在，或 PAT 无权访问该仓库" }, 404);
      if (res.status === 403) return c.json({ ok: false, error: "PAT 缺少元数据读取权限（fine-grained 需勾选 Metadata: Read）" }, 403);
      return c.json({ ok: false, error: `GitHub API ${res.status}` }, 502);
    }
    const data = (await res.json()) as Array<{ name?: unknown }>;
    if (!Array.isArray(data)) return c.json({ ok: false, error: "GitHub 返回格式异常" }, 502);
    for (const b of data) {
      const name = typeof b.name === "string" ? b.name : "";
      if (!name || seen.has(name)) continue;
      seen.add(name);
      branches.push(name);
    }
    if (data.length < 100) break;
  }
  return c.json({ ok: true, data: { branches } });
});

export default githubRoutes;
