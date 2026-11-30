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
  type PlaygroundMetrics,
  type PlaygroundParams,
  type ScenarioId,
} from "@/lib/engine/model";
import {
  createFailure,
  type FailureKind,
  type InjectedFailure,
} from "@/lib/engine/failure";
import {
  createPartition,
  healPartition,
} from "@/lib/engine/network";
import type { SimEvent } from "@/lib/engine/events";

function paramsFor(id: ScenarioId): PlaygroundParams {
  const def = SCENARIOS.find((s) => s.id === id);
  if (!def) throw new Error(`unknown scenario ${id}`);
  return { ...DEFAULT_PARAMS, ...def.params };
}

interface Injection {
  atSec: number;
  nodeId: string;
  nodeType: InjectedFailure["nodeType"];
  kind: FailureKind;
  magnitude?: number;
  durationSec?: number | null;
  chaosType?: string;
  slowLatencyMs?: number;
  partitionEdgeIds?: string[];
}

/**
 * Run a scenario for `seconds`, injecting failures and link
 * partitions at the given times. Returns the engine, the metrics
 * after every tick, and every event the engine emitted.
 */
function run(
  seconds: number,
  options: {
    scenario?: ScenarioId;
    overrides?: Partial<PlaygroundParams>;
    inject?: Injection[];
    partition?: { atSec: number; edgeId: string }[];
    healPartition?: { atSec: number; edgeId: string }[];
  } = {},
): { engine: EngineState; metrics: PlaygroundMetrics[]; events: SimEvent[] } {
  const scenario = options.scenario ?? "baseline";
  const params = { ...paramsFor(scenario), ...(options.overrides ?? {}) };
  let engine = createEngine(defaultPlaygroundTopology(), params, scenario);
  const metrics = [deriveMetrics(engineSnapshot(engine), params)];
  const events: SimEvent[] = [];
  let nextFailureId = 0;
  const steps = Math.round(seconds / FIXED_STEP_SEC);
  for (let i = 0; i < steps; i += 1) {
    const now = engine.state.timeSec;
    for (const injection of options.inject ?? []) {
      if (Math.abs(now - injection.atSec) < 1e-9) {
        engine = {
          ...engine,
          failures: [
            ...engine.failures,
            createFailure(
              nextFailureId++,
              injection.nodeId,
              injection.nodeType,
              injection.kind,
              now,
              {
                magnitude: injection.magnitude,
                durationSec: injection.durationSec,
                chaosType: injection.chaosType,
                slowLatencyMs: injection.slowLatencyMs,
                partitionEdgeIds: injection.partitionEdgeIds,
              },
            ),
          ],
        };
      }
    }
    for (const item of options.partition ?? []) {
      if (Math.abs(now - item.atSec) < 1e-9) {
        engine = {
          ...engine,
          partitions: [
            ...engine.partitions,
            createPartition(item.edgeId, now),
          ],
        };
      }
    }
    for (const item of options.healPartition ?? []) {
      if (Math.abs(now - item.atSec) < 1e-9) {
        engine = {
          ...engine,
          partitions: engine.partitions.map((partition) =>
            partition.edgeId === item.edgeId
              ? healPartition(partition, now)
              : partition,
          ),
        };
      }
    }
    engine = engineTick(engine, FIXED_STEP_SEC);
    metrics.push(deriveMetrics(engineSnapshot(engine), params));
    events.push(...engine.lastEvents);
  }
  return { engine, metrics, events };
}

function maxOf(
  metrics: PlaygroundMetrics[],
  pick: (m: PlaygroundMetrics) => number,
): number {
  return Math.max(...metrics.map(pick));
}

function meanOf(
  metrics: PlaygroundMetrics[],
  pick: (m: PlaygroundMetrics) => number,
): number {
  return metrics.reduce((sum, m) => sum + pick(m), 0) / metrics.length;
}

/** Metrics in a time window, by simulation time. */
function windowOf(
  metrics: PlaygroundMetrics[],
  fromSec: number,
  toSec: number,
): PlaygroundMetrics[] {
  return metrics.filter((m) => m.timeSec >= fromSec && m.timeSec < toSec);
}

describe("slow queries", () => {
  it("slow queries raise database latency by the injected amount", () => {
    const slow = run(20, {
      overrides: { cacheHitRate: 0 },
      inject: [
        {
          atSec: 5,
          nodeId: "db",
          nodeType: "database",
          kind: "slow-queries",
          magnitude: 260,
          chaosType: "slow-queries",
        },
      ],
    });
    const healthy = run(20, { overrides: { cacheHitRate: 0 } });
    const afterSlow = meanOf(windowOf(slow.metrics, 10, 20), (m) => m.latencyMs);
    const afterHealthy = meanOf(windowOf(healthy.metrics, 10, 20), (m) => m.latencyMs);
    expect(afterSlow - afterHealthy).toBeGreaterThan(200);
    // The database reads themselves carry the extra latency.
    const reads = slow.events.filter((event) => event.type === "DatabaseRead");
    expect(reads.length).toBeGreaterThan(0);
    expect(
      Math.max(...reads.map((event) => Number(event.payload.latencyMs))),
    ).toBeGreaterThanOrEqual(280);
  });
});

describe("packet loss", () => {
  it("packet loss drops the matching share: the error rate rises and the drops are counted", () => {
    const lossy = run(20, {
      inject: [
        {
          atSec: 5,
          nodeId: "servers",
          nodeType: "server-pool",
          kind: "packet-loss",
          magnitude: 0.25,
          chaosType: "packet-loss",
        },
      ],
    });
    const healthy = run(20);
    expect(maxOf(windowOf(lossy.metrics, 10, 20), (m) => m.errorRate)).toBeGreaterThan(0.15);
    expect(maxOf(windowOf(healthy.metrics, 10, 20), (m) => m.errorRate)).toBeLessThan(0.05);
    // About a quarter of the offered load is dropped over the window.
    const droppedAt10 = lossy.engine.state.droppedTotal;
    expect(droppedAt10).toBeGreaterThan(150);
    expect(healthy.engine.state.droppedTotal).toBe(0);
    expect(
      lossy.events.some(
        (event) => event.type === "RequestFailed" && event.payload.reason === "link-loss",
      ),
    ).toBe(true);
  });
});

describe("message duplication", () => {
  it("duplication delivers messages twice: served throughput rises above the offered load", () => {
    const duplicated = run(20, {
      inject: [
        {
          atSec: 5,
          nodeId: "queue",
          nodeType: "queue",
          kind: "duplication",
          magnitude: 0.5,
          chaosType: "message-duplication",
        },
      ],
    });
    const after = windowOf(duplicated.metrics, 10, 20);
    expect(meanOf(after, (m) => m.servedRps)).toBeGreaterThan(130);
    expect(meanOf(after, (m) => m.servedRps)).toBeLessThan(170);
    expect(duplicated.engine.state.duplicatedTotal).toBeGreaterThan(0);
    expect(
      duplicated.events.some((event) => event.type === "MessageDuplicated"),
    ).toBe(true);
  });
});

describe("partial outage", () => {
  it("a partial outage takes down only part of the pool: the rest keeps serving", () => {
    const partial = run(20, {
      overrides: { offeredRps: 150 },
      inject: [
        {
          atSec: 5,
          nodeId: "servers",
          nodeType: "server-pool",
          kind: "partial-outage",
          magnitude: 0.5,
          chaosType: "partial-outage",
        },
      ],
    });
    const after = windowOf(partial.metrics, 10, 20);
    // One of two servers is down: capacity is 100, not 0 and not
    // 200, so the pool serves far less than the healthy 150 req/s
    // but far more than a full crash (near 0) — and the queue,
    // starved of capacity, fills and starts failing items, which
    // pulls the served rate further down.
    const partialServed = meanOf(after, (m) => m.servedRps);
    const healthy = run(20, { overrides: { offeredRps: 150 } });
    const healthyServed = meanOf(windowOf(healthy.metrics, 10, 20), (m) => m.servedRps);
    expect(partialServed).toBeLessThan(healthyServed * 0.5);
    expect(partialServed).toBeGreaterThan(15);
    const pool = partial.engine.nodes.find((node) => node.id === "servers");
    expect(pool?.perServerRps).toHaveLength(1);
    expect(maxOf(after, (m) => m.queueDepth)).toBeGreaterThan(50);
    expect(
      healthy.engine.nodes.find((node) => node.id === "servers")?.perServerRps,
    ).toHaveLength(2);
  });
});

describe("saturation", () => {
  it("saturation reduces serving capacity: the pool serves far less than its healthy rate", () => {
    const saturated = run(20, {
      inject: [
        {
          atSec: 5,
          nodeId: "servers",
          nodeType: "server-pool",
          kind: "saturated",
          magnitude: 0.2,
          chaosType: "cpu-saturation",
        },
      ],
    });
    const after = windowOf(saturated.metrics, 10, 20);
    // Capacity is 2 x 100 x 0.2 = 40 req/s against 100 offered,
    // so the pool serves far less than the healthy 100 req/s —
    // and the queue, starved of capacity, fills and starts
    // failing items, which pulls the served rate further down.
    const saturatedServed = meanOf(after, (m) => m.servedRps);
    const healthy = run(20);
    const healthyServed = meanOf(windowOf(healthy.metrics, 10, 20), (m) => m.servedRps);
    expect(saturatedServed).toBeLessThan(healthyServed * 0.5);
    expect(saturatedServed).toBeGreaterThan(5);
    expect(maxOf(after, (m) => m.queueDepth)).toBeGreaterThan(100);
  });
});

describe("consumer failure, replication delay, delivery delay, bursts", () => {
  it("a consumer failure stops the queue draining", () => {
    const { metrics } = run(20, {
      inject: [
        {
          atSec: 5,
          nodeId: "queue",
          nodeType: "queue",
          kind: "consumer-failure",
          magnitude: 1,
          chaosType: "consumer-failure",
        },
      ],
    });
    expect(meanOf(windowOf(metrics, 10, 20), (m) => m.servedRps)).toBeLessThan(5);
    expect(maxOf(windowOf(metrics, 10, 20), (m) => m.queueDepth)).toBeGreaterThan(100);
  });

  it("replication delay raises latency by the lag share", () => {
    const delayed = run(20, {
      inject: [
        {
          atSec: 5,
          nodeId: "db",
          nodeType: "database",
          kind: "replication-delay",
          magnitude: 500,
          chaosType: "replication-delay",
        },
      ],
    });
    const healthy = run(20);
    const afterDelayed = meanOf(windowOf(delayed.metrics, 10, 20), (m) => m.latencyMs);
    const afterHealthy = meanOf(windowOf(healthy.metrics, 10, 20), (m) => m.latencyMs);
    expect(afterDelayed - afterHealthy).toBeGreaterThan(50);
  });

  it("delivery delay adds to end-to-end latency", () => {
    const delayed = run(20, {
      inject: [
        {
          atSec: 5,
          nodeId: "queue",
          nodeType: "queue",
          kind: "delivery-delay",
          magnitude: 250,
          chaosType: "delivery-delay",
        },
      ],
    });
    const healthy = run(20);
    const afterDelayed = meanOf(windowOf(delayed.metrics, 10, 20), (m) => m.latencyMs);
    const afterHealthy = meanOf(windowOf(healthy.metrics, 10, 20), (m) => m.latencyMs);
    expect(afterDelayed - afterHealthy).toBeGreaterThan(200);
  });

  it("a request burst multiplies the offered load", () => {
    const { metrics } = run(20, {
      inject: [
        {
          atSec: 5,
          nodeId: "users",
          nodeType: "client",
          kind: "burst",
          magnitude: 2.5,
          chaosType: "request-burst",
        },
      ],
    });
    expect(meanOf(windowOf(metrics, 10, 20), (m) => m.offeredRps)).toBeGreaterThan(230);
    expect(maxOf(windowOf(metrics, 10, 20), (m) => m.queueDepth)).toBeGreaterThan(100);
  });
});

describe("network partition and disconnect", () => {
  it("a partition on the database link fails database requests until it heals", () => {
    const { metrics } = run(25, {
      partition: [{ atSec: 5, edgeId: "e-servers-db" }],
      healPartition: [{ atSec: 15, edgeId: "e-servers-db" }],
    });
    expect(maxOf(windowOf(metrics, 10, 14), (m) => m.errorRate)).toBeGreaterThan(0.1);
    expect(meanOf(windowOf(metrics, 17, 25), (m) => m.errorRate)).toBeLessThan(0.05);
  });

  it("a network disconnect cuts the load balancer off: nothing is served", () => {
    const { metrics } = run(20, {
      inject: [
        {
          atSec: 5,
          nodeId: "lb",
          nodeType: "load-balancer",
          kind: "partitioned-off",
          chaosType: "network-disconnect",
          partitionEdgeIds: ["e-users-lb", "e-lb-queue"],
        },
      ],
    });
    expect(meanOf(windowOf(metrics, 10, 20), (m) => m.servedRps)).toBeLessThan(5);
  });
});

describe("duration and determinism", () => {
  it("a duration ends the failure at the right simulation time", () => {
    const short = run(12, {
      inject: [
        {
          atSec: 5,
          nodeId: "db",
          nodeType: "database",
          kind: "crash",
          durationSec: 10,
          chaosType: "database-crash",
        },
      ],
    });
    expect(short.engine.failures).toHaveLength(1);
    const long = run(25, {
      inject: [
        {
          atSec: 5,
          nodeId: "db",
          nodeType: "database",
          kind: "crash",
          durationSec: 10,
          chaosType: "database-crash",
        },
      ],
    });
    expect(long.engine.failures).toHaveLength(0);
    expect(meanOf(windowOf(long.metrics, 17, 25), (m) => m.servedRps)).toBeGreaterThan(90);
    expect(meanOf(windowOf(long.metrics, 17, 25), (m) => m.errorRate)).toBeLessThan(0.05);
    expect(
      long.events.some((event) => event.type === "FailureHealed"),
    ).toBe(true);
  });

  it("the same seed and the same chaos failures give the same trace", () => {
    const options = {
      inject: [
        {
          atSec: 5,
          nodeId: "servers",
          nodeType: "server-pool" as const,
          kind: "packet-loss" as const,
          magnitude: 0.25,
          chaosType: "packet-loss",
        },
        {
          atSec: 8,
          nodeId: "db",
          nodeType: "database" as const,
          kind: "slow-queries" as const,
          magnitude: 200,
          chaosType: "slow-queries",
        },
      ],
    };
    const first = run(20, options);
    const second = run(20, options);
    expect(
      second.metrics.map((m) => [m.timeSec, m.latencyMs, m.servedRps, m.errorRate]),
    ).toEqual(
      first.metrics.map((m) => [m.timeSec, m.latencyMs, m.servedRps, m.errorRate]),
    );
    expect(second.engine.state).toEqual(first.engine.state);
    expect(second.events).toEqual(first.events);
  });
});

describe("all eight scenarios keep their expected metric directions", () => {
  it("traffic spike raises latency and errors inside the window", () => {
    const engine = run(40, { scenario: "traffic-spike" }).engine;
    const slow = engine.traces.filter(
      (trace) =>
        (trace.outcome === "slow" || trace.outcome === "timed-out") &&
        trace.endTimeSec >= 10 &&
        trace.endTimeSec < 30,
    );
    expect(slow.length).toBeGreaterThan(0);
  });

  it("database failure raises the error rate while it lasts", () => {
    const { metrics } = run(40, { scenario: "db-failure" });
    expect(maxOf(windowOf(metrics, 15, 25), (m) => m.errorRate)).toBeGreaterThan(0.1);
    expect(metrics[metrics.length - 1]!.errorRate).toBeLessThan(0.05);
  });

  it("cache-miss storm drops the measured hit rate", () => {
    const { metrics } = run(40, { scenario: "cache-miss" });
    expect(
      Math.min(...windowOf(metrics, 15, 25).map((m) => m.cacheHitRate)),
    ).toBeLessThan(0.2);
  });

  it("autoscaling adds servers under sustained overload", () => {
    const { engine } = run(40, { scenario: "autoscaling" });
    expect(engineSnapshot(engine).serverCount).toBeGreaterThan(
      paramsFor("autoscaling").serverCount,
    );
  });

  it("replication lag raises latency inside the window", () => {
    const { metrics } = run(40, { scenario: "replication-lag" });
    const mid = maxOf(windowOf(metrics, 15, 25), (m) => m.latencyMs);
    const end = metrics[metrics.length - 1]!.latencyMs;
    expect(mid).toBeGreaterThan(end + 40);
  });

  it("queue congestion grows the queue", () => {
    const { engine } = run(20, { scenario: "queue-congestion" });
    expect(engineSnapshot(engine).queueDepth).toBeGreaterThan(0);
  });

  it("network latency is windowed: high inside, back to baseline after", () => {
    const { metrics } = run(40, { scenario: "network-latency" });
    expect(maxOf(windowOf(metrics, 15, 25), (m) => m.latencyMs)).toBeGreaterThan(150);
    expect(metrics[metrics.length - 1]!.latencyMs).toBeLessThan(100);
  });

  it("server overload fills the queue and drops requests", () => {
    const { engine } = run(20, { scenario: "server-overload" });
    const state = engineSnapshot(engine);
    expect(state.queueDepth).toBeGreaterThan(0);
    expect(state.droppedTotal).toBeGreaterThan(0);
  });
});
