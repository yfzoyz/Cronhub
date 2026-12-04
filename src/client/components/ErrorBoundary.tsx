import { Component, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  /** 出错时渲染的内容；不传则显示默认的刷新提示。传 null 表示静默吞掉（如弹窗 chunk）。 */
  fallback?: ReactNode;
};

type State = { hasError: boolean };

/**
 * 路由/弹窗级错误边界：发版后静态 chunk 文件名带 hash 变化，老标签页
 * 拉取失效 chunk 会让 lazy import() 抛错，未捕获时会击穿 Suspense 整页白屏。
 * 这里兜住并提示刷新（刷新后会拿到新版 index 与新 chunk）。
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    // 只打控制台，不上报：单管理员自托管工具，刷新即恢复
    console.error("ErrorBoundary 捕获渲染错误:", error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    if (this.props.fallback !== undefined) return this.props.fallback;
    return (
      <div className="mx-auto max-w-md space-y-4 py-16 text-center">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          页面加载失败，可能是站点刚更新了版本。刷新页面即可恢复。
        </p>
        <button
          type="button"
          onClick={() => location.reload()}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-300"
        >
          刷新页面
        </button>
      </div>
    );
  }
}
