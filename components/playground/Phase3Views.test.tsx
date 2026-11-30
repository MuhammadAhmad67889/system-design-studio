import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TraceDetail } from "@/components/playground/TraceDetail";
import { RunSeriesChart } from "@/components/playground/RunSeriesChart";
import { sampleTrace, type SampleTraceInput } from "@/lib/engine/tracing";
import { defaultPlaygroundTopology } from "@/lib/engine/topology";
import {
  createInitialState,
  DEFAULT_PARAMS,
} from "@/lib/engine/model";
import { seriesFromSnapshots, seriesRange } from "@/lib/engine/observability";
import type { SimulationSnapshot } from "@/lib/engine/history";

afterEach(cleanup);

describe("TraceDetail", () => {
  it("shows the trace id, outcome, and one row per span with the duration", () => {
    const input: SampleTraceInput = {
      seed: 1,
      tickIndex: 20,
      request: { kind: "read", key: "hot-0" },
      state: {
        ...createInitialState(DEFAULT_PARAMS),
        timeSec: 1,
        servedRps: 100,
      },
      params: DEFAULT_PARAMS,
      topology: defaultPlaygroundTopology(),
      outcomes: {
        served: 10,
        queueDropped: 0,
        dbFailed: 0,
        rejected: 0,
        dbAdmitted: 10,
        deadLettered: 0,
        linkLost: 0,
        flakyFailed: 0,
      },
      dbFailedNow: false,
      cacheHitRate: 0,
    };
    const trace = sampleTrace(input)!;
    render(<TraceDetail trace={trace} />);
    expect(screen.getByText("Trace trace-1-20")).toBeTruthy();
    expect(screen.getByText("Success")).toBeTruthy();
    expect(screen.getAllByTestId("trace-span")).toHaveLength(
      trace.spans.length,
    );
    expect(
      screen.getByText(`${trace.durationMs.toFixed(1)} ms`),
    ).toBeTruthy();
    // The first span id is on the table.
    expect(screen.getByText("trace-1-20-span-0")).toBeTruthy();
  });
});

describe("RunSeriesChart", () => {
  it("labels the full recorded range, not just the last window", () => {
    const snapshots: SimulationSnapshot[] = Array.from(
      { length: 41 },
      (_, i) => {
        const state = {
          ...createInitialState(DEFAULT_PARAMS),
          timeSec: i,
        };
        return {
          timeSec: i,
          state,
          metrics: {
            timeSec: i,
            offeredRps: 100,
            servedRps: 100,
            throughputRps: 100,
            latencyMs: 20,
            utilization: 0.5,
            errorRate: 0,
            queueDepth: 0,
            serverCount: 2,
            cacheHitRate: 0.8,
            dbLoadRps: 20,
          },
          nodes: [],
        };
      },
    );
    const series = seriesFromSnapshots(snapshots, (m) => m.throughputRps);
    const range = seriesRange(series);
    render(
      <RunSeriesChart
        series={series}
        range={range}
        label="Served throughput"
        unit="req/s"
      />,
    );
    expect(screen.getByText(/t=0s – 40s/)).toBeTruthy();
    expect(screen.getByText(/41 points/)).toBeTruthy();
  });

  it("says plainly when nothing is recorded yet", () => {
    render(
      <RunSeriesChart
        series={[]}
        range={null}
        label="Served throughput"
        unit="req/s"
      />,
    );
    expect(screen.getByText(/No data recorded yet/)).toBeTruthy();
  });
});
