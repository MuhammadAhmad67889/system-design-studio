import type { ReactNode } from "react";

interface CardProps {
  children: ReactNode;
  className?: string;
}

/* Plain card shell: one radius, one 1.5px border — the same
   treatment as MetricCard. Depth comes from the border, not a
   shadow — shadows are reserved for floating surfaces. */
export function Card({ children, className = "" }: CardProps) {
  return (
    <div
      className={`rounded-lg border-[1.5px] border-line bg-surface ${className}`}
    >
      {children}
    </div>
  );
}
