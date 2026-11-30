import { beforeEach, describe, expect, it } from "vitest";
import { usePlaygroundStore } from "@/store/playground-store";

function store() {
  return usePlaygroundStore.getState();
}

/** Advance the store by `seconds` of wall time at speed 1. */
function advanceSeconds(seconds: number): void {
  for (let i = 0; i < seconds; i += 1) {
    store().advance(1);
  }
}

beforeEach(() => {
  store().setScenario("baseline");
  store().setMaxDurationSec(300);
  store().reset();
});

describe("store request tracing", () => {
  it("samples one trace per simulated second while the run advances", () => {
    store().play();
    advanceSeconds(5);
    const traces = store().engine.traces;
    expect(traces.length).toBeGreaterThanOrEqual(4);
    expect(traces.length).toBeLessThanOrEqual(6);
    for (const trace of traces) {
      expect(trace.traceId).toMatch(/^trace-1-\d+$/);
      const sum = trace.spans.reduce((total, span) => total + span.latencyMs, 0);
      expect(trace.durationMs).toBeCloseTo(sum, 9);
    }
  });

  it("a database-failure run samples failed traces through the store", () => {
    store().setScenario("db-failure");
    store().reset();
    store().play();
    advanceSeconds(25);
    const failed = store().engine.traces.filter(
      (trace) => trace.outcome === "failed",
    );
    expect(failed.length).toBeGreaterThan(0);
    for (const trace of failed) {
      expect(trace.spans[trace.spans.length - 1]!.status).toBe("failed");
    }
  });

  it("reset clears the sampled traces", () => {
    store().play();
    advanceSeconds(5);
    expect(store().engine.traces.length).toBeGreaterThan(0);
    store().reset();
    expect(store().engine.traces).toHaveLength(0);
  });

  it("the observability series source grows past the 30-second sparkline window", () => {
    store().play();
    advanceSeconds(35);
    const snapshots = store().simHistory.snapshots;
    expect(snapshots.length).toBeGreaterThan(30);
    expect(snapshots[snapshots.length - 1]!.timeSec).toBeGreaterThan(30);
  });
});
