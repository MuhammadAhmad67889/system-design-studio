/*
 * RunSeriesChart: a hand-rolled SVG line over one metric across
 * the whole recorded run. No charting library — the points are
 * scaled into a 600x160 viewBox and drawn as one polyline, with
 * the time span and the value range as text below, so the chart
 * is never the only place the numbers live.
 */

import type { SeriesPoint, SeriesRange } from "@/lib/engine/observability";

interface RunSeriesChartProps {
  series: SeriesPoint[];
  range: SeriesRange | null;
  label: string;
  /** Unit shown after the values, e.g. "req/s" or "%". */
  unit: string;
  /** Divide values by this before drawing and labelling (100 turns a 0..1 rate into %). */
  scale?: number;
}

const WIDTH = 600;
const HEIGHT = 160;
const PAD = 8;

export function RunSeriesChart({
  series,
  range,
  label,
  unit,
  scale = 1,
}: RunSeriesChartProps) {
  if (series.length === 0 || !range) {
    return (
      <div>
        <p className="text-sm text-muted">
          No data recorded yet — run the simulation and the series
          appears here.
        </p>
      </div>
    );
  }

  const min = range.min * scale;
  const max = range.max * scale;
  const span = max - min;
  const points = series
    .map((point, i) => {
      const x =
        series.length === 1
          ? WIDTH / 2
          : PAD +
            (i / (series.length - 1)) * (WIDTH - PAD * 2);
      const y =
        span === 0
          ? HEIGHT / 2
          : HEIGHT -
            PAD -
            ((point.value * scale - min) / span) * (HEIGHT - PAD * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const last = series[series.length - 1]!;
  return (
    <div>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        className="h-40 w-full"
        role="img"
        aria-label={`${label} over the recorded run, from t=${range.startSec.toFixed(0)}s to t=${range.endSec.toFixed(0)}s`}
      >
        <polyline
          points={points}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <p className="mt-1 flex flex-wrap justify-between gap-2 font-mono text-xs text-muted">
        <span>
          t={range.startSec.toFixed(0)}s – {range.endSec.toFixed(0)}s ·{" "}
          {range.pointCount} points
        </span>
        <span>
          min {min.toFixed(1)} {unit} · max {max.toFixed(1)} {unit} ·
          now {(last.value * scale).toFixed(1)} {unit}
        </span>
      </p>
    </div>
  );
}
