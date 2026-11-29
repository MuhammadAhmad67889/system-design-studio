import type { ReactNode } from "react";

interface CardProps {
  children: ReactNode;
  className?: string;
}

/* Plain card shell: one radius, one 2px border. Depth comes from the
 border, not a shadow — shadows are reserved for floating surfaces. */
export function Card({ children, className = "" }: CardProps) {
  return (
    <div className={`rounded-md border-2 border-line bg-surface ${className}`}>
      {children}
    </div>
  );
}
