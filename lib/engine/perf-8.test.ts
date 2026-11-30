import { beforeEach, describe, expect, it } from "vitest";
import { usePlaygroundStore } from "@/store/playground-store";
import {
  createEngine,
  engineTick,
  type EngineState,
} from "@/lib/engine/runtime";
import { FIXED_STEP_SEC } from "@/lib/engine/scheduler";
import {
  type Topology,
} from "@/lib/engine/topology";
import {
  DEFAULT_PARAMS,
  SCENARIOS,
  type PlaygroundParams,
  type ScenarioId,
} from "@/lib/engine/model";
import { MAX_HISTORY_EVENTS, MAX_HISTORY_SNAPSHOTS } from "@/lib/engine/history";
import { buildSearchIndex, getSearchIndex } from "@/lib/content";

function store() {
  return usePlaygroundStore.getState();
}

function paramsFor(id: ScenarioId): PlaygroundParams {
  const def = SCENARIOS.find((s) => s.id === id);
  if (!def) throw new Error(`unknown scenario ${id}`);
  return { ...DEFAULT_PARAMS, ...def.params };
}

beforeEach(() => {
  store().setScenario("baseline");
  store().setMaxDurationSec(600);
  store().reset();
});

describe("performance guards (Phase 8)", () => {
  it("a 400-second high-load run keeps every history list within its cap", () => {
    store().setScenario("traffic-spike");
    store().play();
    // Offered load far above capacity, with failures on the way, so
    // the event archive and the timeline both fill hard.
    for (let i = 0; i < 400; i += 1) {
      store().advance(1);
      if (i === 50) store().injectFailure("db", "crash");
      if (i === 120) {
        const failureId = store().engine.failures[0]?.id;
        if (failureId !== undefined) store().healFailure(failureId);
      }
    }
    expect(store().engine.state.timeSec).toBeGreaterThanOrEqual(400);
    expect(store().simHistory.snapshots.length).toBeLessThanOrEqual(
      MAX_HISTORY_SNAPSHOTS,
    );
    expect(store().simHistory.events.length).toBeLessThanOrEqual(
      MAX_HISTORY_EVENTS,
    );
    expect(store().simHistory.droppedSnapshots).toBeGreaterThan(0);
    // The timeline is a live view, capped at the newest 200 — the
    // full record is the history archive above.
    expect(store().events.length).toBeLessThanOrEqual(200);
    expect(store().history.length).toBeLessThanOrEqual(120);
  });

  it("an advance with no full step does no model work", () => {
    store().play();
    store().advance(1);
    const before = store().modelState;
    // 1ms of wall time is far below one 0.05s fixed step.
    store().advance(0.001);
    expect(store().modelState).toBe(before);
  });

  it("a 200-node topology ticks without blowing up", () => {
    // A long chain of servers behind one load balancer: the shape
    // a large architecture would have, run through the real engine.
    const nodes: Topology["nodes"] = [
      {
        id: "users",
        type: "client",
        label: "Users",
        x: 0,
        y: 0,
        capacityRps: 100000,
        latencyMs: 0,
        failure: { canFail: false },
        config: {},
      },
      {
        id: "lb",
        type: "load-balancer",
        label: "Load Balancer",
        x: 200,
        y: 0,
        capacityRps: 100000,
        latencyMs: 1,
        failure: { canFail: false },
        config: {},
      },
    ];
    const edges: Topology["edges"] = [
      {
        id: "e-users-lb",
        from: "users",
        to: "lb",
        label: "requests",
        latencyMs: 1,
        lossRate: 0,
      },
    ];
    for (let i = 0; i < 198; i += 1) {
      nodes.push({
        id: `server-${i}`,
        type: "server-pool",
        label: `Server ${i}`,
        x: 400 + i * 200,
        y: 0,
        capacityRps: 100,
        latencyMs: 5,
        failure: { canFail: false },
        config: {},
      });
      edges.push({
        id: `e-${i}`,
        from: i === 0 ? "lb" : `server-${i - 1}`,
        to: `server-${i}`,
        label: "requests",
        latencyMs: 1,
        lossRate: 0,
      });
    }
    const params = { ...paramsFor("baseline"), offeredRps: 500 };
    let engine: EngineState = createEngine(
      { nodes, edges },
      params,
      "baseline",
    );
    const start = performance.now();
    const steps = 20;
    for (let i = 0; i < steps; i += 1) {
      engine = engineTick(engine, FIXED_STEP_SEC);
    }
    const elapsedMs = performance.now() - start;
    expect(engine.state.timeSec).toBeCloseTo(steps * FIXED_STEP_SEC, 6);
    // Generous on purpose: this guards against a quadratic blowup,
    // not a millisecond regression. The number is logged so a
    // later run can compare it.
    console.log(
      `perf-8: 200-node topology, ${steps} ticks: ${elapsedMs.toFixed(1)}ms`,
    );
    expect(elapsedMs).toBeLessThan(5000);
  });

  it("the search index is built once and reused across queries", () => {
    const start = performance.now();
    const fresh = buildSearchIndex();
    const buildMs = performance.now() - start;
    // Warm the cache, then time a repeat read: this is what every
    // keystroke in the search box or palette pays now.
    const warmed = getSearchIndex();
    expect(warmed).toEqual(fresh);
    const cachedStart = performance.now();
    const cached = getSearchIndex();
    const cachedMs = performance.now() - cachedStart;
    expect(cached).toBe(warmed);
    console.log(
      `perf-8: search index build ${buildMs.toFixed(1)}ms, cached read ${cachedMs.toFixed(3)}ms`,
    );
  });
});
