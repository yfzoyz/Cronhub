// GitHub workflow 真实执行结果追踪。dispatch API 只返回 204（HTTP 层成功），
// workflow 是否真的跑完、成败与否由本模块轮询 GitHub Runs API 回填到 runs 表的
// gh_* 列。与调度器同样遵循「尽力而为」：任何 GitHub/D1 异常只影响本轮追踪，
// 绝不外抛、绝不影响触发循环本身。
import type { SubrequestBudget } from "./budget";
import { decryptText } from "./crypto";
import { getWorkflowRun, listWorkflowRuns, type WorkflowRunSummary } from "./github";
import { notifyWorkflowFailed, sendNotify, type ChannelRow, type NotifyPayload } from "./notify";
import type { AccountRow, Env, JobRow } from "./types";

/** 触发后超过这么久仍没等到 workflow 完成（或连 run 都没匹配到）就放弃，
 *  gh_state 置 unknown 停止轮询。取 24h：GitHub run 排队极端情况可达数小时。 */
export const TRACK_WINDOW_MS = 24 * 3600 * 1000;

/** 匹配 run 的时间窗口下沿：dispatch created_at 与 run created_at 之间允许的
 *  时钟偏差 + GitHub 侧入队延迟。 */
const CREATED_BEFORE_MS = 2 * 60 * 1000;

/** 单轮追踪的 runs 上限：与任务派发/监控探测共享免费版单次调用 50
 * subrequest 预算，压到 20 防极端积压拖长 scheduled 并挤占配额。 */
const TRACK_LIMIT = 20;
/** 追踪并发度：串行 20 条最坏 20×15s 拖满墙钟，有界并发 5 压住窗口。 */
const TRACK_CONCURRENCY = 5;

/** GitHub 列表分页大小：窗口内匹配足够；长跑 run 掉出分页时走 getWorkflowRun 兜底 */
const LIST_PER_PAGE = 20;

type TrackRow = {
  run_id: number;
  job_id: number;
  triggered_at: number;
  gh_run_id: number | null;
  gh_state: string | null;
  repo: string;
  trigger_type: JobRow["trigger_type"];
  workflow_id: string | null;
  event_type: string | null;
  ref: string | null;
  job_name: string;
  notify: number;
  notify_channel_ids: string | null;
};

export type RunTrackResult = { matched: number; updated: number; expired: number };

/**
 * 一轮追踪：
 * 1. 查出待追踪行（成功触发的、gh_state 处于 waiting/running、未超窗口）；
 * 2. waiting 行按「时间窗口 + 分支/事件过滤」在 GitHub runs 列表里匹配 gh_run_id
 *    （同窗口多条取 created_at 最接近者，已被占用的 run id 先到先得不重复绑定）；
 * 3. running 行刷新最新状态，completed → done 并回填 conclusion；
 * 4. conclusion ≠ success 时按任务级渠道配置发 workflow_failed 告警；
 * 5. 超窗口的行置 unknown 停止追踪。
 *
 * 所有 D1/网络异常消化在本轮内，失败的部分下轮自然重试。
 */
export async function pollGhRuns(
  env: Env,
  now: number = Date.now(),
  fetchFn: typeof fetch = fetch,
  opts?: { waitUntil?: (p: Promise<unknown>) => void; budget?: SubrequestBudget; channels?: ChannelRow[] },
): Promise<RunTrackResult> {
  const budget = opts?.budget;
  const cutoff = now - TRACK_WINDOW_MS;

  // 待追踪行：只追成功触发的（触发本身失败没有 run 可言）；waiting/running 都查，
  // waiting 匹配、running 刷新；到期未决的一并取出置 unknown。
  const due = await env.DB.prepare(
    `SELECT r.id AS run_id, r.job_id, r.triggered_at, r.gh_run_id, r.gh_state,
            j.repo, j.trigger_type, j.workflow_id, j.event_type, j.ref, j.name AS job_name,
            j.account_id, j.notify, j.notify_channel_ids
     FROM runs r JOIN jobs j ON r.job_id = j.id
     WHERE r.status='success' AND r.gh_state IN ('waiting','running')
       AND r.triggered_at > ?
     ORDER BY r.triggered_at ASC LIMIT ?`,
  )
    .bind(cutoff, TRACK_LIMIT)
    .all<TrackRow & { account_id: number }>();
  const rows = due.results ?? [];

  const expired = await env.DB.prepare(
    `SELECT id, job_id FROM runs
     WHERE status='success' AND gh_state IN ('waiting','running') AND triggered_at <= ? LIMIT ?`,
  )
    .bind(cutoff, TRACK_LIMIT)
    .all<{ id: number; job_id: number }>();
  for (const row of expired.results ?? []) {
    try {
      await env.DB.prepare("UPDATE runs SET gh_state='unknown' WHERE id=?").bind(row.id).run();
    } catch { /* 置态失败下轮重试 */ }
  }

  const result: RunTrackResult = { matched: 0, updated: 0, expired: expired.results?.length ?? 0 };
  if (rows.length === 0) return result;

  // 账号与渠道整轮读一次；PAT 解密失败（TOKEN_ENC_KEY 变更）跳过该账号本轮。
  const accounts = new Map<number, { token: string; login: string | null }>();
  const deletedAccountIds = new Set<number>();
  for (const accountId of new Set(rows.map((r) => r.account_id))) {
    try {
      const account = await env.DB.prepare("SELECT * FROM accounts WHERE id=?").bind(accountId).first<AccountRow>();
      if (!account) { deletedAccountIds.add(accountId); continue; }
      accounts.set(accountId, { token: await decryptText(account.token_encrypted, env.TOKEN_ENC_KEY), login: account.github_login });
    } catch { /* 解密失败：该账号本轮跳过，行保持原态下轮再试 */ }
  }
  // 渠道整轮读一次；调用方（调度器）已读过时直接复用，省一次 D1 读
  let channels: ChannelRow[] = opts?.channels ?? [];
  if (!opts?.channels) {
    try {
      channels = await env.DB.prepare("SELECT * FROM notify_channels ORDER BY id").all<ChannelRow>().then((r) => r.results ?? []);
    } catch { /* 视同无渠道，只回填状态不发通知 */ }
  }

  const notifications: Array<{ channels: ChannelRow[]; payload: NotifyPayload }> = [];

  /** 任务级渠道选择，与 scheduler.jobNotifyTargets 同语义（拷贝以保持模块解耦） */
  function jobNotifyTargets(row: TrackRow, all: ChannelRow[]): ChannelRow[] {
    if (row.notify !== 1) return [];
    if (!row.notify_channel_ids) return all;
    try {
      const ids = JSON.parse(row.notify_channel_ids) as unknown;
      if (!Array.isArray(ids) || ids.length === 0) return all;
      const set = new Set(ids.filter((x): x is number => typeof x === "number"));
      return all.filter((ch) => set.has(ch.id));
    } catch {
      return all;
    }
  }

  /** 匹配到的 run 已完成？completed 且有 conclusion 即有结论（success/failure/…） */
  function isCompleted(r: WorkflowRunSummary): boolean {
    return r.status === "completed" && r.conclusion !== null;
  }

  // repo 级去重：缓存 Promise 而非结果，同 repo 同批并发只发一次列表拉取
  // （缓存结果的话并发协程在首个 fetch 返回前都会各自再发一次）。
  const repoListCache = new Map<string, Promise<WorkflowRunSummary[] | null>>();
  // 本轮已认领的 gh_run_id：matchRun 选中后同步登记，防同批并发把同一条
  // GitHub run 绑给多条 runs 行（DB 占用查询看不到同批未落库的认领）。
  const claimedRunIds = new Set<number>();
  // 同 repo 已占用 gh_run_id 集合整轮只查一次（Promise 合并并发），
  // 不再每行重复扫同 repo 全部历史绑定记录。
  const takenByRepo = new Map<string, Promise<Set<number>>>();

  // 有界并发逐行处理；行内异常消化，不影响其余行。
  async function processRow(row: (typeof rows)[number]): Promise<void> {
    try {
      // 账号已删除的行永远追不到结果，直接置 unknown 释放追踪名额
      if (deletedAccountIds.has(row.account_id ?? 0)) {
        await env.DB.prepare("UPDATE runs SET gh_state='unknown' WHERE id=?").bind(row.run_id).run();
        return;
      }
      const account = accounts.get(row.account_id ?? 0);
      if (!account) return;

      let current: WorkflowRunSummary | null = null;

      if (row.gh_run_id) {
        // 已绑定：直接按 id 刷新（列表分页可能已覆盖不到长跑 run）。
        const res = await getWorkflowRun(account.token, row.repo, row.gh_run_id, fetchFn, 15_000, { budget });
        if (res.ok) current = res.run;
      } else {
        // 未绑定：在窗口内匹配。同 repo 共享同一次列表拉取（Promise 合并）。
        const cacheKey = `${row.repo}|${row.trigger_type}|${row.workflow_id ?? ""}`;
        let listPromise = repoListCache.get(cacheKey);
        if (!listPromise) {
          listPromise = listWorkflowRuns(account.token, {
            repo: row.repo,
            workflowId: row.trigger_type === "workflow_dispatch" ? row.workflow_id : null,
            event: row.trigger_type === "repository_dispatch" ? "repository_dispatch" : "workflow_dispatch",
          }, fetchFn, 15_000, { budget }).then((res) => (res.ok ? res.runs : null));
          repoListCache.set(cacheKey, listPromise);
        }
        const list = await listPromise;
        if (!list) return; // GitHub 侧异常/预算耗尽：本轮跳过，下轮重试
        current = await matchRun(row, list, env, now, claimedRunIds, takenByRepo);
      }

      if (!current) return; // 没匹配到：保持 waiting，下轮再试（窗口内）

      if (!row.gh_run_id) {
        result.matched++;
      }

      if (isCompleted(current)) {
        const failed = current.conclusion !== "success";
        // 绑定带条件防并发重复绑定/重复告警：必须带 gh_state IN
        // ('waiting','running')——只比 gh_run_id 的话，先落 done 的实例
        // 之后，另一个带着同一 run_id 的实例仍能命中并重复发失败告警。
        // 未绑定行只认领 IS NULL，已绑定行只认领自己那条 run。
        const upd = row.gh_run_id
          ? await env.DB.prepare(
              `UPDATE runs SET gh_state='done', gh_run_id=?, gh_conclusion=?, gh_run_url=?, gh_completed_at=? WHERE id=? AND gh_state IN ('waiting','running') AND gh_run_id=?`,
            )
              .bind(current.run_id, current.conclusion, current.html_url, current.updated_at, row.run_id, current.run_id)
              .run()
          : await env.DB.prepare(
              `UPDATE runs SET gh_state='done', gh_run_id=?, gh_conclusion=?, gh_run_url=?, gh_completed_at=? WHERE id=? AND gh_state IN ('waiting','running') AND gh_run_id IS NULL`,
            )
              .bind(current.run_id, current.conclusion, current.html_url, current.updated_at, row.run_id)
              .run();
        if ((upd.meta.changes ?? 0) !== 1) return;
        result.updated++;
        if (failed) {
          const targets = jobNotifyTargets(row, channels);
          if (targets.length > 0) {
            notifications.push({
              channels: targets,
              payload: notifyWorkflowFailed({
                name: row.job_name ?? `任务#${row.job_id}`,
                conclusion: current.conclusion ?? "unknown",
                runUrl: current.html_url,
              }),
            });
          }
        }
      } else {
        // 仍在排队/执行：绑定 id、推进到 running。两条都带 gh_state 条件，
        // 禁止把并发实例已落 done 的行改回 running。
        if (!row.gh_run_id) {
          await env.DB.prepare(`UPDATE runs SET gh_state='running', gh_run_id=?, gh_run_url=? WHERE id=? AND gh_run_id IS NULL AND gh_state IN ('waiting','running')`)
            .bind(current.run_id, current.html_url, row.run_id)
            .run();
        } else if (row.gh_state !== "running") {
          await env.DB.prepare(`UPDATE runs SET gh_state='running' WHERE id=? AND gh_state='waiting'`).bind(row.run_id).run();
        }
      }
    } catch { /* 单行失败不影响其余行 */ }
  }
  let nextRow = 0;
  async function trackWorker(): Promise<void> {
    while (nextRow < rows.length) {
      const row = rows[nextRow++];
      await processRow(row);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(TRACK_CONCURRENCY, rows.length) }, () => trackWorker()),
  );

  // 告警收尾统一发送：有 waitUntil 就交给运行时收尾，否则就地等待。
  if (notifications.length > 0 && channels.length > 0) {
    const sends: Promise<boolean>[] = [];
    for (const n of notifications) {
      for (const ch of n.channels) sends.push(sendNotify(ch, n.payload, fetchFn, 8_000, budget));
    }
    const all = Promise.allSettled(sends);
    if (opts?.waitUntil) opts.waitUntil(all);
    else await all;
  }

  return result;
}

type ListRunsOk = Extract<import("./github").ListRunsResult, { ok: true }>;

/**
 * 窗口匹配：run.created_at ∈ [triggered_at − CREATED_BEFORE_MS, now]，分支一致
 * （workflow_dispatch 按 ref；repository_dispatch 无 ref 概念，仅事件过滤）。
 * 同窗口多条取 created_at 最接近 triggered_at 的；已被同 repo 其他 runs 行占用
 * 的 gh_run_id 先到先得，排除（避免两个任务共享 repo 时把同一条 run 绑给双方）。
 */
async function matchRun(
  row: TrackRow,
  list: WorkflowRunSummary[],
  env: Env,
  now: number,
  // 本轮同批已认领集合：选中 best 后在任何 await 之前同步登记，
  // 防并发协程把同一条 run 重复绑给多行
  claimedRunIds: Set<number>,
  takenByRepo: Map<string, Promise<Set<number>>>,
): Promise<WorkflowRunSummary | null> {
  const windowStart = row.triggered_at - CREATED_BEFORE_MS;
  // 排除已占用：只查追踪窗口内（24h）同 repo 已绑定的 gh_run_id——
  // 更早的绑定不可能与本轮候选 run 冲突（候选 created_at 在窗口内，
  // 且超窗口的行已被置 unknown 停止追踪）。旧写法无时间界，扫全部历史。
  let takenPromise = takenByRepo.get(row.repo);
  if (!takenPromise) {
    takenPromise = (async () => {
      try {
        const r = await env.DB.prepare(
          `SELECT DISTINCT r2.gh_run_id AS gid FROM runs r2
           JOIN jobs j2 ON r2.job_id = j2.id
           WHERE r2.gh_run_id IS NOT NULL AND j2.repo = ? AND r2.triggered_at > ?`,
        )
          .bind(row.repo, now - TRACK_WINDOW_MS)
          .all<{ gid: number }>();
        return new Set((r.results ?? []).map((x) => x.gid));
      } catch {
        return new Set<number>(); // 查询失败时不做占用排除（宽松匹配优于放弃）
      }
    })();
    takenByRepo.set(row.repo, takenPromise);
  }
  const taken = await takenPromise;

  // workflow_dispatch 的 ref 为空时派发侧默认 main，匹配也按 main 对齐，
  // 否则会误绑其他分支 push 触发的 run。
  const effectiveRef = row.trigger_type === "workflow_dispatch" ? (row.ref || "main") : null;
  const candidates = list
    .filter((r) => r.created_at >= windowStart && r.created_at <= now)
    .filter((r) => !taken.has(r.run_id) && !claimedRunIds.has(r.run_id))
    .filter((r) => effectiveRef == null || r.head_branch === effectiveRef);
  if (candidates.length === 0) return null;
  // created_at 最接近 triggered_at 者
  let best = candidates[0];
  let bestDelta = Math.abs(candidates[0].created_at - row.triggered_at);
  for (const c of candidates.slice(1)) {
    const d = Math.abs(c.created_at - row.triggered_at);
    if (d < bestDelta) {
      best = c;
      bestDelta = d;
    }
  }
  // 同步认领（此后到返回无 await）：同批并发协程过滤时即可见
  claimedRunIds.add(best.run_id);
  return best;
}
