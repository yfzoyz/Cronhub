import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import ErrorBoundary from "./components/ErrorBoundary";
import RequireAuth from "./components/RequireAuth";
import { ToastProvider } from "./components/Toast";
import { ConfirmProvider } from "./ui/ConfirmDialog";
import { Skeleton } from "./ui/Skeleton";

// 路由级懒加载：各页面拆独立 chunk，首屏只下当前路由代码。
const Login = lazy(() => import("./pages/Login"));
const Setup = lazy(() => import("./pages/Setup"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Jobs = lazy(() => import("./pages/Jobs"));
const Monitors = lazy(() => import("./pages/Monitors"));
const Accounts = lazy(() => import("./pages/Accounts"));
const Runs = lazy(() => import("./pages/Runs"));
const StatusPage = lazy(() => import("./pages/StatusPage"));

/** 页面 chunk 加载中的占位：与各页首屏骨架同风格，避免白屏跳动。 */
function PageFallback() {
  return (
    <div aria-busy="true" className="space-y-4">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-72" />
      <Skeleton className="h-40 w-full rounded-xl" />
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <ErrorBoundary>
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            {/* 首次访问设置：仅 Node 版有 /api/setup，CF 版打开会跳回登录 */}
            <Route path="/setup" element={<Setup />} />
            {/* 公开状态页：免登录，独立渲染（不套 Layout/RequireAuth） */}
            <Route path="/status/:slug" element={<StatusPage />} />
            <Route element={<RequireAuth><Layout /></RequireAuth>}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/jobs" element={<Jobs />} />
              <Route path="/monitors" element={<Monitors />} />
              <Route path="/accounts" element={<Accounts />} />
              <Route path="/runs" element={<Runs />} />
            </Route>
          </Routes>
        </Suspense>
        </ErrorBoundary>
      </ConfirmProvider>
    </ToastProvider>
  );
}
