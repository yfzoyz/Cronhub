import { cx } from "./styles";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse-soft rounded-md bg-panel-hover", className)} />;
}

export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div className={cx("rounded-xl border border-border bg-panel p-4", className)}>
      <Skeleton className="h-3 w-16" />
      <Skeleton className="mt-3 h-7 w-12" />
    </div>
  );
}
