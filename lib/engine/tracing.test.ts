import { describe, expect, it } from "vitest";
import {
  appendTrace,
  filterTraces,
  sampleTrace,
  type SampledTrace,
  TRACE_CAP,
  traceOutcomeCounts,
  type SampleTraceInput,
  type TickOutcomes,
} from "@/lib/engine/tracing";
import { defaultPlaygroundTopology } from "@/lib/engine/topology";
import {
  createInitialState,
  DEFAULT_PARAMS,
  latencyTerms,
  latencyTotalMs,
  deriveMetrics,
} from "@/lib/engine/model";

/** A healthy tick's outcomes: everything served, nothing failed. */
const HEALTHY: TickOutcomes = {
  served: 10,
  queueDropped: 0,
  dbFailed: 0,
  rejected: 0,
  dbAdmitted: 10,
  deadLettered: 0,
  linkLost: 0,
  flakyFailed: 0,
};

function input(overrides: Partial<SampleTraceInput> = {}): SampleTraceInput {
  const state = createInitialState(DEFAULT_PARAMS);
  return {
    seed: 1,
    tickIndex: 20,
    request: { kind: "read", key: "hot-0" },
    state: { ...state, timeSec: 1, servedRps: 100, queueDepth: 0 },
    params: DEFAULT_PARAMS,
    topology: defaultPlaygroundTopology(),
    outcomes: HEALTHY,
    dbFailedNow: false,
    cacheHitRate: 0.8,
    ...overrides,
  };
}

describe("latencyTerms", () => {
  it("sums to exactly the latency deriveMetrics reports", () => {
    const cases = [
      createInitialState(DEFAULT_PARAMS),
      {
        ...createInitialState(DEFAULT_PARAMS),
        timeSec: 20,
        offeredRps: 400,
        serverCount: 2,
        queueDepth: 120,
        servedRps: 180,
        cacheHitRate: 0.4,
        replicationLagMs: 300,
        dbFailed: true,
        networkLatencyMs: 260,
        extraLatencyMs: 250,
        queueDelayMs: 50,
        dbQueueWaitMs: 20,
        linkLatencyMs: 15,
      },
      {
        ...createInitialState(DEFAULT_PARAMS),
        offeredRps: 0,
        servedRps: 0,
      },
    ];
    for (const state of cases) {
      const terms = latencyTerms(state, DEFAULT_PARAMS);
      const metrics = deriveMetrics(state, DEFAULT_PARAMS);
      if (state.offeredRps <= 0) {
        // No load means no latency to measure.
        expect(metrics.latencyMs).toBe(0);
      } else {
        expect(latencyTotalMs(terms)).toBeCloseTo(metrics.latencyMs, 9);
      }
    }
  });
});

describe("sampleTrace", () => {
  it("returns null when the tick resolved nothing", () => {
    expect(
      sampleTrace(
        input({
          outcomes: {
            served: 0,
            queueDropped: 0,
            dbFailed: 0,
            rejected: 0,
            dbAdmitted: 0,
            deadLettered: 0,
            linkLost: 0,
            flakyFailed: 0,
          },
        }),
      ),
    ).toBeNull();
  });

  it("carries a real trace id and one span id per hop", () => {
    const trace = sampleTrace(input());
    expect(trace).not.toBeNull();
    expect(trace!.traceId).toBe("trace-1-20");
    expect(trace!.spans.length).toBeGreaterThanOrEqual(1);
    expect(trace!.spans.length).toBeLessThanOrEqual(4);
    for (const [index, span] of trace!.spans.entries()) {
      expect(span.id).toBe(`trace-1-20-span-${index}`);
      expect(span.componentLabel.length).toBeGreaterThan(0);
    }
  });

  it("per-hop latencies sum to the trace duration", () => {
    for (const tickIndex of [1, 20, 200, 600]) {
      const trace = sampleTrace(input({ tickIndex }));
      expect(trace).not.toBeNull();
      const sum = trace!.spans.reduce((total, span) => total + span.latencyMs, 0);
      expect(trace!.durationMs).toBeCloseTo(sum, 9);
    }
  });

  it("is deterministic: the same seed and tick give the same trace", () => {
    expect(sampleTrace(input())).toEqual(sampleTrace(input()));
    expect(sampleTrace(input({ seed: 2 }))).not.toEqual(sampleTrace(input()));
  });

  it("a healthy tick samples a success with the request's own kind and key", () => {
    const trace = sampleTrace(input());
    expect(trace!.outcome).toBe("success");
    expect(trace!.kind).toBe("read");
    expect(trace!.key).toBe("hot-0");
    expect(trace!.failureReason).toBeNull();
    expect(trace!.spans.every((span) => span.status === "ok")).toBe(true);
  });

  it("a slow tick samples a slow trace, and a very slow one times out", () => {
    const slow = sampleTrace(
      input({
        state: {
          ...input().state,
          queueDepth: 10,
          servedRps: 10,
        },
      }),
    );
    expect(slow!.outcome).toBe("slow");
    expect(slow!.durationMs).toBeGreaterThan(500);
    const timedOut = sampleTrace(
      input({
        state: {
          ...input().state,
          queueDepth: 500,
          servedRps: 10,
        },
      }),
    );
    expect(timedOut!.outcome).toBe("timed-out");
    expect(timedOut!.durationMs).toBeGreaterThan(2000);
  });

  it("a tick where the database failed everything samples a failed trace at the database hop", () => {
    const trace = sampleTrace(
      input({
        outcomes: { ...HEALTHY, served: 0, dbFailed: 10 },
        dbFailedNow: true,
        // No cache hit rate: the sampled read must reach the database.
        cacheHitRate: 0,
        state: { ...input().state, dbFailed: true },
      }),
    );
    expect(trace!.outcome).toBe("failed");
    expect(trace!.failureReason).toBe("database-down");
    expect(trace!.spans[trace!.spans.length - 1]!.componentId).toBe("db");
    expect(trace!.spans[trace!.spans.length - 1]!.status).toBe("failed");
  });

  it("a served request cannot fail at the queue: drops strike before serving, so it samples a success", () => {
    const trace = sampleTrace(
      input({
        outcomes: { ...HEALTHY, queueDropped: 10 },
      }),
    );
    expect(trace!.outcome).toBe("success");
    expect(trace!.failureReason).toBeNull();
  });

  it("a tick that rejected every database operation samples a failed trace at the database", () => {
    // Every sampled tick draws the same way, so try several ticks
    // and require that a rejection lands on at least one of them.
    const rejected = [];
    for (let tickIndex = 1; tickIndex <= 20; tickIndex += 1) {
      const trace = sampleTrace(
        input({
          tickIndex,
          outcomes: { ...HEALTHY, served: 0, rejected: 10, dbAdmitted: 0 },
          cacheHitRate: 0,
        }),
      );
      if (trace!.outcome === "failed") rejected.push(trace!);
    }
    expect(rejected.length).toBeGreaterThan(0);
    for (const trace of rejected) {
      expect(trace.failureReason).toBe("connection-rejected");
      expect(trace.spans[trace.spans.length - 1]!.componentId).toBe("db");
    }
  });

  it("a cache hit ends at the cache, a miss ends at the database", () => {
    const hit = sampleTrace(input({ cacheHitRate: 1 }));
    expect(hit!.spans[hit!.spans.length - 1]!.componentId).toBe("cache");
    expect(hit!.cacheHit).toBe(true);
    const miss = sampleTrace(input({ cacheHitRate: 0 }));
    expect(miss!.spans[miss!.spans.length - 1]!.componentId).toBe("db");
    expect(miss!.cacheHit).toBe(false);
  });

  it("a write always goes to the database", () => {
    const trace = sampleTrace(
      input({ request: { kind: "write", key: "hot-1" }, cacheHitRate: 1 }),
    );
    expect(trace!.spans[trace!.spans.length - 1]!.componentId).toBe("db");
    expect(trace!.cacheHit).toBe(false);
  });
});

describe("appendTrace", () => {
  it("enforces the ring-buffer cap", () => {
    let traces: SampledTrace[] = [];
    for (let i = 0; i < TRACE_CAP + 50; i += 1) {
      const trace = sampleTrace(input({ tickIndex: i }));
      traces = appendTrace(traces, trace);
    }
    expect(traces.length).toBe(TRACE_CAP);
    expect(traces[0]!.tickIndex).toBe(50);
    expect(traces[traces.length - 1]!.tickIndex).toBe(TRACE_CAP + 49);
  });

  it("ignores a null sample", () => {
    expect(appendTrace([], null)).toEqual([]);
  });
});

describe("filterTraces", () => {
  const traces = [
    sampleTrace(input({ tickIndex: 1 }))!,
    sampleTrace(
      input({
        tickIndex: 2,
        outcomes: { ...HEALTHY, served: 0, dbFailed: 10 },
        dbFailedNow: true,
        cacheHitRate: 0,
        state: { ...input().state, dbFailed: true, timeSec: 2 },
      }),
    )!,
    sampleTrace(input({ tickIndex: 3, state: { ...input().state, timeSec: 3 } }))!,
  ];

  it("filters by outcome", () => {
    expect(
      filterTraces(traces, {
        outcome: "failed",
        componentId: "all",
        fromSec: null,
        toSec: null,
      }),
    ).toHaveLength(1);
    expect(
      filterTraces(traces, {
        outcome: "success",
        componentId: "all",
        fromSec: null,
        toSec: null,
      }),
    ).toHaveLength(2);
  });

  it("filters by a component the trace crossed", () => {
    expect(
      filterTraces(traces, {
        outcome: "all",
        componentId: "db",
        fromSec: null,
        toSec: null,
      }),
    ).toHaveLength(1);
    expect(
      filterTraces(traces, {
        outcome: "all",
        componentId: "users",
        fromSec: null,
        toSec: null,
      }),
    ).toHaveLength(3);
  });

  it("filters by time range on the end time", () => {
    expect(
      filterTraces(traces, {
        outcome: "all",
        componentId: "all",
        fromSec: 2,
        toSec: 2,
      }),
    ).toHaveLength(1);
  });

  it("counts outcomes for the summary", () => {
    expect(traceOutcomeCounts(traces)).toEqual({
      success: 2,
      failed: 1,
      "timed-out": 0,
      slow: 0,
    });
  });
});
