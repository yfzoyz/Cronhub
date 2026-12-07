import type { ReactNode } from "react";
import { cx } from "./styles";

type Props = { className?: string; children: ReactNode };

export function Card({ className, children }: Props) {
  return (
    <div className={cx(
      "rounded-xl border border-border bg-panel",
      className,
    )}>
      {children}
    </div>
  );
}
