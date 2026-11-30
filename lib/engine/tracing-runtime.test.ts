import { describe, expect, it } from "vitest";
import { FIXED_STEP_SEC } from "@/lib/engine/scheduler";
import {
  createEngine,
  engineSnapshot,
  engineTick,
  type EngineState,
} from "@/lib/engine/runtime";
import { defaultPlaygroundTopology } from "@/lib/engine/topology";
import {
  DEFAULT_PARAMS,
  SCENARIOS,
  deriveMetrics,
  type PlaygroundParams,
  type ScenarioId,
} from "@/lib/engine/model";
import { TRACE_CAP } from "@/lib/engine/tracing";

/** Params for a scenario: defaults plus the scenario's overrides. */
function paramsFor(id: ScenarioId): PlaygroundParams {
  const def = SCENARIOS.find((s) => s.id === id);
  if (!def) throw new Error(`unknown scenario ${id}`);
  return { ...DEFAULT_PARAMS, ...def.params };
}

/** Run a scenario for `seconds` of simulated time in fixed steps. */
function run(
  id: ScenarioId,
  seconds: number,
  overrides: Partial<PlaygroundParams> = {},
): EngineState {
  const params = { ...paramsFor(id), ...overrides };
  let engine = createEngine(defaultPlaygroundTopology(), params, id);
  const steps = Math.round(seconds / FIXED_STEP_SEC);
  for (let i = 0; i < steps; i += 1) {
    engine = engineTick(engine, FIXED_STEP_SEC);
  }
  return engine;
}

describe("engine request tracing", () => {
  it("samples traces while a healthy run serves traffic", () => {
    const engine = run("baseline", 10);
    expect(engine.traces.length).toBeGreaterThan(0);
    expect(engine.traces.length).toBeLessThanOrEqual(TRACE_CAP);
    for (const trace of engine.traces) {
      expect(trace.traceId).toMatch(/^trace-1-\d+$/);
      expect(trace.spans.length).toBeGreaterThanOrEqual(1);
      const sum = trace.spans.reduce((total, span) => total + span.latencyMs, 0);
      expect(trace.durationMs).toBeCloseTo(sum, 9);
      expect(trace.endTimeSec).toBeGreaterThan(0);
      expect(trace.startTimeSec).toBeLessThanOrEqual(trace.endTimeSec);
    }
  });

  it("is deterministic: the same seed gives the same sampled traces", () => {
    const first = run("traffic-spike", 30);
    const second = run("traffic-spike", 30);
    expect(second.traces).toEqual(first.traces);
  });

  it("caps the ring buffer at 200 on a long run", () => {
    // One sample per simulated second: 300s of run is 300 samples.
    const engine = run("baseline", 300);
    expect(engine.traces.length).toBe(TRACE_CAP);
    // The oldest kept trace is from well after the run started.
    expect(engine.traces[0]!.tickIndex).toBe(2020);
    expect(engine.traces[engine.traces.length - 1]!.endTimeSec).toBeCloseTo(
      300,
      0,
    );
  });

  it("a database-failure run samples failed traces at the database", () => {
    const engine = run("db-failure", 40);
    const failed = engine.traces.filter((trace) => trace.outcome === "failed");
    expect(failed.length).toBeGreaterThan(0);
    for (const trace of failed) {
      expect(trace.failureReason).not.toBeNull();
      const last = trace.spans[trace.spans.length - 1]!;
      expect(last.status).toBe("failed");
    }
    // The failures cluster inside the 10–30s window.
    const inWindow = failed.filter(
      (trace) => trace.endTimeSec >= 10 && trace.endTimeSec < 30,
    );
    expect(inWindow.length).toBeGreaterThan(0);
  });

  it("a healthy baseline run samples no failed traces", () => {
    const engine = run("baseline", 20);
    expect(
      engine.traces.filter((trace) => trace.outcome === "failed"),
    ).toHaveLength(0);
  });

  it("an overloaded run samples slow or timed-out traces", () => {
    const engine = run("server-overload", 30);
    const slow = engine.traces.filter(
      (trace) => trace.outcome === "slow" || trace.outcome === "timed-out",
    );
    expect(slow.length).toBeGreaterThan(0);
  });
});

describe("all eight scenarios keep their expected metric directions", () => {
  it("traffic spike raises latency and errors inside the window", () => {
    const engine = run("traffic-spike", 40);
    expect(engineSnapshot(engine).timeSec).toBeCloseTo(40, 6);
    // The spike window is over by t=40, so check the recorded
    // trace instead: slow traces cluster inside 10–30s.
    const slow = engine.traces.filter(
      (trace) =>
        (trace.outcome === "slow" || trace.outcome === "timed-out") &&
        trace.endTimeSec >= 10 &&
        trace.endTimeSec < 30,
    );
    expect(slow.length).toBeGreaterThan(0);
  });

  it("database failure raises the error rate while it lasts", () => {
    const params = paramsFor("db-failure");
    let engine = createEngine(defaultPlaygroundTopology(), params, "db-failure");
    let midError = 0;
    for (let i = 0; i < Math.round(40 / FIXED_STEP_SEC); i += 1) {
      engine = engineTick(engine, FIXED_STEP_SEC);
      if (engineSnapshot(engine).timeSec >= 15 && engineSnapshot(engine).timeSec < 25) {
        midError = Math.max(midError, deriveMetrics(engineSnapshot(engine), params).errorRate);
      }
    }
    expect(midError).toBeGreaterThan(0.1);
    expect(deriveMetrics(engineSnapshot(engine), params).errorRate).toBeLessThan(0.05);
  });

  it("cache-miss storm drops the measured hit rate", () => {
    const params = paramsFor("cache-miss");
    let engine = createEngine(defaultPlaygroundTopology(), params, "cache-miss");
    let midHit = 1;
    for (let i = 0; i < Math.round(40 / FIXED_STEP_SEC); i += 1) {
      engine = engineTick(engine, FIXED_STEP_SEC);
      const timeSec = engineSnapshot(engine).timeSec;
      if (timeSec >= 15 && timeSec < 25) {
        midHit = Math.min(midHit, deriveMetrics(engineSnapshot(engine), params).cacheHitRate);
      }
    }
    expect(midHit).toBeLessThan(0.2);
  });

  it("autoscaling adds servers under sustained overload", () => {
    const engine = run("autoscaling", 40);
    expect(engineSnapshot(engine).serverCount).toBeGreaterThan(
      paramsFor("autoscaling").serverCount,
    );
  });

  it("replication lag raises latency inside the window", () => {
    const params = paramsFor("replication-lag");
    let engine = createEngine(defaultPlaygroundTopology(), params, "replication-lag");
    let midLatency = 0;
    let endLatency = 0;
    for (let i = 0; i < Math.round(40 / FIXED_STEP_SEC); i += 1) {
      engine = engineTick(engine, FIXED_STEP_SEC);
      const timeSec = engineSnapshot(engine).timeSec;
      const latency = deriveMetrics(engineSnapshot(engine), params).latencyMs;
      if (timeSec >= 15 && timeSec < 25) midLatency = Math.max(midLatency, latency);
      if (timeSec >= 39) endLatency = latency;
    }
    expect(midLatency).toBeGreaterThan(endLatency + 40);
  });

  it("queue congestion grows the queue", () => {
    const engine = run("queue-congestion", 20);
    expect(engineSnapshot(engine).queueDepth).toBeGreaterThan(0);
  });

  it("network latency is windowed: high inside, back to baseline after", () => {
    const params = paramsFor("network-latency");
    let engine = createEngine(defaultPlaygroundTopology(), params, "network-latency");
    let midLatency = 0;
    let endLatency = 0;
    for (let i = 0; i < Math.round(40 / FIXED_STEP_SEC); i += 1) {
      engine = engineTick(engine, FIXED_STEP_SEC);
      const timeSec = engineSnapshot(engine).timeSec;
      const latency = deriveMetrics(engineSnapshot(engine), params).latencyMs;
      if (timeSec >= 15 && timeSec < 25) midLatency = Math.max(midLatency, latency);
      if (timeSec >= 39) endLatency = latency;
    }
    expect(midLatency).toBeGreaterThan(150);
    expect(endLatency).toBeLessThan(100);
  });

  it("server overload fills the queue and drops requests", () => {
    const engine = run("server-overload", 20);
    const state = engineSnapshot(engine);
    expect(state.queueDepth).toBeGreaterThan(0);
    expect(state.droppedTotal).toBeGreaterThan(0);
  });
});
