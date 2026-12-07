// 仓库 / workflow / ref 校验：routes/github.ts、routes/jobs.ts、
// routes/report.ts 三处原先各写一份，口径统一在此。
export const REPO_RE = /^[\w.-]+\/[\w.-]+$/;
// workflow 文件名（可含子目录，如 build/test.yml，也接受数字 ID）与分支/标签 ref
// （feature/x、release/v1.0、refs/heads/main、40 位 SHA）的公共字符集：\w . / -。
// 旧版用 [\w.-]+ 把斜杠挡在了外面，feature/x 这类最常见的分支名直接 400。
export const SLUG_RE = /^(?!-)[\w.\-/]+(?<![\/.])$/;

/** 路径段不得为 `.`/`..`（防拼进 GitHub API URL 时路径穿越）。 */
export function hasDotSegment(s: string): boolean {
  return s.split("/").some((p) => p === "." || p === "..");
}

export function isValidRepo(repo: string): boolean {
  return REPO_RE.test(repo) && !hasDotSegment(repo);
}

/** workflow 文件名/ID：SLUG 字符集且无 `.`/`..` 段、无 `..`。
 * （原 report.ts 另有 /[?#\\]/ 检查，SLUG_RE 字符集本就不含这些字符，是冗余项，已并入。） */
export function isValidWorkflow(workflow: string): boolean {
  return SLUG_RE.test(workflow) && !hasDotSegment(workflow) && !workflow.includes("..");
}

/** git check-ref-format 的关键规则子集：不以 - 或 . 开头、不含 ..、不以 .lock 结尾。 */
export function isValidRef(ref: string): boolean {
  return SLUG_RE.test(ref) && !ref.startsWith(".") && !ref.includes("..") && !ref.endsWith(".lock");
}
