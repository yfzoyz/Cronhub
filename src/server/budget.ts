// 单次唤醒（scheduled / POST /api/trigger）的共享子请求预算：免费版 Workers
// 单次调用上限 50 subrequest（含 D1 等非 fetch 请求），任务派发 + GitHub
// 追踪 + 监控探测 + 联动 + 通知若各自按上限跑，基础求和已超 50（30+20+10）。
// 故一次唤醒建一个计数器贯穿全链路，每次 fetch（含重试、重定向每一跳）计 1，
// 总量封顶 40，给 D1 查询等留余量。预算耗尽时：未派发的任务保持到期留到
// 下一分钟（不推进 next_run_at、不计失败）、未开始的探测跳过不落库、通知跳过。
// 不传预算（手动触发/手动探测/测试等单次调用路径）时行为与改造前一致。

/** 一次唤醒允许的 fetch 总数上限（免费版 50 subrequest 中留 10 给 D1 等） */
export const WAKE_FETCH_BUDGET = 40;

export class SubrequestBudget {
  private used = 0;

  constructor(readonly limit: number = WAKE_FETCH_BUDGET) {}

  /** 预占一次 fetch 名额；已耗尽返回 false（调用方应跳过本次请求） */
  tryAcquire(): boolean {
    if (this.used >= this.limit) return false;
    this.used++;
    return true;
  }

  get exhausted(): boolean {
    return this.used >= this.limit;
  }

  get remaining(): number {
    return Math.max(0, this.limit - this.used);
  }

  get usedCount(): number {
    return this.used;
  }
}

/** 预算在「已开始但还没发请求」的临界点耗尽时抛出，由调用方静默跳过 */
export class BudgetExhaustedError extends Error {
  constructor() {
    super("子请求预算耗尽");
    this.name = "BudgetExhaustedError";
  }
}
