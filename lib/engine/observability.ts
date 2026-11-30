/*
 * Observability series: the full recorded run as chartable series.
 *
 * The metric cards show the last 30 simulated seconds (a bounded
 * sparkline window). The observability view instead reads the
 * history snapshots — one per simulated second, up to 300 — so
 * its throughput and error-rate series cover the whole run, not
 * a fresh window. These helpers turn snapshots into series; the
 * numbers stay the run's own recorded numbers.
 */

import type { SimulationSnapshot } from "@/lib/engine/history";
import type { PlaygroundMetrics } from "@/lib/engine/model";

/** One point of a series: the recorded time and the value then. */
export interface SeriesPoint {
  timeSec: number;
  value: number;
}

/** A series over the recorded run, with its own range. */
export interface SeriesRange {
  startSec: number;
  endSec: number;
  min: number;
  max: number;
  pointCount: number;
}

/**
 * One series from the snapshots: the picked metric at each
 * recorded second, in time order. Snapshots arrive in order,
 * so the series is already sorted.
 */
export function seriesFromSnapshots(
  snapshots: SimulationSnapshot[],
  pick: (metrics: PlaygroundMetrics) => number,
): SeriesPoint[] {
  return snapshots.map((snapshot) => ({
    timeSec: snapshot.timeSec,
    value: pick(snapshot.metrics),
  }));
}

/** The time span and value range of a series, or null when empty. */
export function seriesRange(series: SeriesPoint[]): SeriesRange | null {
  if (series.length === 0) return null;
  let min = Infinity;
  let max = -Infinity;
  for (const point of series) {
    if (point.value < min) min = point.value;
    if (point.value > max) max = point.value;
  }
  return {
    startSec: series[0]!.timeSec,
    endSec: series[series.length - 1]!.timeSec,
    min,
    max,
    pointCount: series.length,
  };
}
