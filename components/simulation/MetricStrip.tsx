"use client";

/*
 * MetricStrip: one MetricCard per simulation metric.
 * Tone is shown with colour and a small text marker together —
 * colour is never the only signal.
 */

import { MetricCard } from "@/components/ui/MetricCard";
import type { SimMetric } from "@/lib/types";

type MetricTone = NonNullable<SimMetric["tone"]>;

/** Short text marker shown next to warn and bad values. */
const TONE_MARKER: Partial<Record<MetricTone, string>> = {
  good: "Good",
  warn: "Watch",
  bad: "Attention",
};

export function MetricStrip({ metrics }: { metrics: SimMetric[] }) {
  if (metrics.length === 0) return null;
  return (
    <div
      className="grid grid-cols-2 gap-3 sm:grid-cols-4"
      aria-label="Step metrics"
    >
      {metrics.map((metric, index) => (
        <MetricCard
          key={`${index}:${metric.label}`}
          label={metric.label}
          value={metric.value}
          unit={metric.unit}
          tone={metric.tone ?? "default"}
          marker={TONE_MARKER[metric.tone ?? "default"]}
        />
      ))}
    </div>
  );
}
