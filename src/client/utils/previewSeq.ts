/**
 * 预览请求序号守卫：ScheduleEditor 的预览请求有 400ms 防抖，但请求发出后
 * 无法取消；用户连续改规则时旧请求可能比新请求晚到，若无条件写入就会把
 * 预览刷回旧规则的结果（线上复现：新建监控时先把单位改成“秒”再把数值
 * 改成 60，预览却停在 5 秒一跳——那是单位改完、数值还没改时的旧规则
 * {value:5, unit:"s"} 的响应后到并覆盖了新规则的响应）。只有最新一次
 * 请求的响应（或报错）能写回，旧的到达即丢弃。
 */
export function createPreviewSeq() {
  let latest = 0;
  return {
    /** 为一次新请求取号，调用后旧号全部作废。 */
    next(): number {
      latest += 1;
      return latest;
    },
    /** 该号是否仍是最新一次请求。 */
    isCurrent(id: number): boolean {
      return id === latest;
    },
  };
}
