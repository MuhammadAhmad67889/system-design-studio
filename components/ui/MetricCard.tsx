import type { ReactNode } from "react";
import type { SimMetric } from "@/lib/types";

type MetricTone = NonNullable<SimMetric["tone"]>;

interface MetricCardProps {
  label: string;
  value: string;
  unit?: string;
  tone?: MetricTone;
  /** Short text marker next to the value, e.g. "Good" or "Watch". */
  marker?: string;
  /** Extra content below the value, e.g. a sparkline. */
  children?: ReactNode;
  className?: string;
}

const toneClasses: Record<MetricTone, string> = {
  default: "text-ink",
  good: "text-healthy",
  warn: "text-amber-ink",
  bad: "text-danger",
};

/*
 * The one metric rendering in the app: a label, a number, an
 * optional unit, an optional text marker, and optional extra content
 * below (a sparkline on the Playground). Tone colors the value but
 * the label — and the marker, when present — always carry the
 * meaning, so color is never the only signal. The radius and border
 * match Card exactly: rounded-lg, 1.5px line.
 */
export function MetricCard({
  label,
  value,
  unit,
  tone = "default",
  marker,
  children,
  className = "",
}: MetricCardProps) {
  return (
    <div
      className={`rounded-lg border-[1.5px] border-line bg-raised px-4 py-3 ${className}`}
    >
      <p className="font-display text-xs font-bold text-muted">{label}</p>
      <p
        className={`mt-1 font-mono text-2xl font-semibold ${toneClasses[tone]}`}
      >
        {value}
        {unit ? (
          <span className="ml-1 text-sm font-normal text-muted">{unit}</span>
        ) : null}
      </p>
      {marker ? (
        <p
          className={`mt-1 text-xs font-bold ${tone === "bad" ? "text-danger" : "text-ink"}`}
        >
          {marker}
        </p>
      ) : null}
      {children}
    </div>
  );
}
