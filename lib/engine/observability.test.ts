import { describe, expect, it } from "vitest";
import {
  seriesFromSnapshots,
  seriesRange,
} from "@/lib/engine/observability";
import {
  createInitialState,
  DEFAULT_PARAMS,
  deriveMetrics,
  type PlaygroundMetrics,
} from "@/lib/engine/model";
import type { SimulationSnapshot } from "@/lib/engine/history";

function snapshotAt(timeSec: number, latencyMs: number): SimulationSnapshot {
  const state = { ...createInitialState(DEFAULT_PARAMS), timeSec };
  const metrics: PlaygroundMetrics = {
    ...deriveMetrics(state, DEFAULT_PARAMS),
    latencyMs,
    throughputRps: timeSec * 10,
    errorRate: timeSec >= 10 && timeSec < 30 ? 0.2 : 0,
  };
  return { timeSec, state, metrics, nodes: [] };
}

describe("seriesFromSnapshots", () => {
  it("maps each snapshot to its time and picked value, in order", () => {
    const snapshots = [0, 1, 2, 35].map((timeSec) =>
      snapshotAt(timeSec, 20 + timeSec),
    );
    const series = seriesFromSnapshots(snapshots, (m) => m.throughputRps);
    expect(series).toEqual([
      { timeSec: 0, value: 0 },
      { timeSec: 1, value: 10 },
      { timeSec: 2, value: 20 },
      { timeSec: 35, value: 350 },
    ]);
  });

  it("covers the whole recorded run, not just the last 30 seconds", () => {
    const snapshots = Array.from({ length: 61 }, (_, i) =>
      snapshotAt(i, 20),
    );
    const series = seriesFromSnapshots(snapshots, (m) => m.latencyMs);
    expect(series).toHaveLength(61);
    expect(series[0]!.timeSec).toBe(0);
    expect(series[60]!.timeSec).toBe(60);
    expect(seriesRange(series)).toEqual({
      startSec: 0,
      endSec: 60,
      min: 20,
      max: 20,
      pointCount: 61,
    });
  });

  it("an empty run has no range", () => {
    expect(seriesRange([])).toBeNull();
  });

  it("the error-rate series shows the failure window, then falls back", () => {
    const snapshots = [0, 15, 25, 35].map((timeSec) =>
      snapshotAt(timeSec, 20),
    );
    const series = seriesFromSnapshots(snapshots, (m) => m.errorRate);
    expect(series.map((point) => point.value)).toEqual([0, 0.2, 0.2, 0]);
  });
});
