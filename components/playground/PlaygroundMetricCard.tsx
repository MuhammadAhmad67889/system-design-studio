/*
 * One Playground metric: the shared MetricCard for the number,
 * a sparkline of its recent history, and the estimate label.
 * The value, tone and sparkline series all come from the caller,
 * which reads them from `deriveMetrics` and the tick history.
 * MetricCard already draws its own bordered box, so the sparkline
 * and label sit directly under it instead of inside another card.
 */

import { MetricCard } from "@/components/ui/MetricCard";
import { EstimateLabel } from "@/components/ui/EstimateLabel";
import { Sparkline } from "@/components/playground/Sparkline";
import type { SimMetric } from "@/lib/types";

type MetricTone = NonNullable<SimMetric["tone"]>;

interface PlaygroundMetricCardProps {
  label: string;
  value: string;
  unit?: string;
  tone?: MetricTone;
  history: number[];
}

export function PlaygroundMetricCard({
  label,
  value,
  unit,
  tone = "default",
  history,
}: PlaygroundMetricCardProps) {
  return (
    <div className="flex flex-col">
      <MetricCard label={label} value={value} unit={unit} tone={tone} />
      <div className="mt-2 rounded-xl border-[1.5px] border-line bg-raised px-4 py-2">
        <Sparkline values={history} label={`${label} over time`} />
      </div>
      <EstimateLabel className="mt-2" />
    </div>
  );
}
