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
import { startRestart } from "@/lib/engine/recovery";

function paramsFor(): PlaygroundParams {
  return { ...DEFAULT_PARAMS };
}

/**
 * Run a scenario for `seconds`, injecting failures at the given
 * times (each entry: at this second, add this failure). Healing
 * is a restart started at a time with the default delay.
 */
function run(
  id: ScenarioId,
  seconds = 30,
  options: {
    inject?: { atSec: number; nodeId: string; nodeType: InjectedFailure["nodeType"]; kind: FailureKind }[];
    healAtSec?: number;
    overrides?: Partial<PlaygroundParams>;
  } = {},
): { engine: EngineState; metrics: PlaygroundMetrics[] } {
  const params = { ...paramsFor(), ...(options.overrides ?? {}) };
  let engine = createEngine(defaultPlaygroundTopology(), params, id);
  const metrics = [deriveMetrics(engineSnapshot(engine), params)];
  const steps = Math.round(seconds / FIXED_STEP_SEC);
  let nextFailureId = 0;
  for (let i = 0; i < steps; i += 1) {
    const now = engine.state.timeSec;
    for (const injection of options.inject ?? []) {
      if (Math.abs(now - injection.atSec) < 1e-9) {
        engine = {
          ...engine,
          failures: [
            ...engine.failures,
            createFailure(nextFailureId++, injection.nodeId, injection.nodeType, injection.kind, now),
          ],
        };
      }
    }
    if (
      options.healAtSec !== undefined &&
      Math.abs(now - options.healAtSec) < 1e-9
    ) {
      engine = {
        ...engine,
        failures: engine.failures.map((failure) => startRestart(failure, now)),
      };
    }
    engine = engineTick(engine, FIXED_STEP_SEC);
    metrics.push(deriveMetrics(engineSnapshot(engine), params));
  }
  return { engine, metrics };
}

function maxOf(metrics: PlaygroundMetrics[], pick: (m: PlaygroundMetrics) => number): number {
  return Math.max(...metrics.map(pick));
}

function meanOf(metrics: PlaygroundMetrics[], pick: (m: PlaygroundMetrics) => number): number {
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

describe("crash failures", () => {
  it("a crashed server pool stops serving and the queue grows", () => {
    const { engine, metrics } = run("baseline", 20, {
      inject: [{ atSec: 5, nodeId: "servers", nodeType: "server-pool", kind: "crash" }],
    });
    const after = windowOf(metrics, 10, 20);
    expect(meanOf(after, (m) => m.servedRps)).toBeLessThan(5);
    expect(maxOf(after, (m) => m.queueDepth)).toBeGreaterThan(100);
    expect(engine.nodes.find((n) => n.id === "servers")?.status).toBe("failed");
    expect(engine.nodes.find((n) => n.id === "servers")?.failureKind).toBe("crash");
  });

  it("a crashed database fails requests and shows as down", () => {
    const { engine, metrics } = run("baseline", 20, {
      inject: [{ atSec: 5, nodeId: "db", nodeType: "database", kind: "crash" }],
    });
    const after = windowOf(metrics, 10, 20);
    expect(maxOf(after, (m) => m.errorRate)).toBeGreaterThan(0.1);
    expect(engine.state.dbFailed).toBe(true);
    expect(engine.nodes.find((n) => n.id === "db")?.status).toBe("failed");
  });

  it("a crashed cache drops the measured hit rate and loads the database", () => {
    const crashed = run("baseline", 20, {
      inject: [{ atSec: 5, nodeId: "cache", nodeType: "cache", kind: "crash" }],
    });
    const healthy = run("baseline", 20);
    const afterCrashed = windowOf(crashed.metrics, 15, 20);
    const afterHealthy = windowOf(healthy.metrics, 15, 20);
    expect(meanOf(afterCrashed, (m) => m.cacheHitRate)).toBeLessThan(0.1);
    expect(meanOf(afterCrashed, (m) => m.dbLoadRps)).toBeGreaterThan(
      meanOf(afterHealthy, (m) => m.dbLoadRps) + 30,
    );
  });

  it("a crashed queue stops serving", () => {
    const { metrics } = run("baseline", 20, {
      inject: [{ atSec: 5, nodeId: "queue", nodeType: "queue", kind: "crash" }],
    });
    expect(meanOf(windowOf(metrics, 10, 20), (m) => m.servedRps)).toBeLessThan(5);
  });

  it("a crashed load balancer stops requests at the door", () => {
    const { metrics } = run("baseline", 20, {
      inject: [{ atSec: 5, nodeId: "lb", nodeType: "load-balancer", kind: "crash" }],
    });
    expect(meanOf(windowOf(metrics, 10, 20), (m) => m.servedRps)).toBeLessThan(5);
    expect(maxOf(windowOf(metrics, 10, 20), (m) => m.errorRate)).toBeGreaterThan(0.1);
  });
});

describe("slow failures", () => {
  it("a slow server pool adds about 250 ms of latency", () => {
    const slow = run("baseline", 20, {
      inject: [{ atSec: 5, nodeId: "servers", nodeType: "server-pool", kind: "slow" }],
    });
    const healthy = run("baseline", 20);
    const afterSlow = meanOf(windowOf(slow.metrics, 10, 20), (m) => m.latencyMs);
    const afterHealthy = meanOf(windowOf(healthy.metrics, 10, 20), (m) => m.latencyMs);
    expect(afterSlow - afterHealthy).toBeGreaterThan(200);
    expect(afterSlow - afterHealthy).toBeLessThan(300);
  });

  it("a slow database adds latency too", () => {
    const slow = run("baseline", 20, {
      inject: [{ atSec: 5, nodeId: "db", nodeType: "database", kind: "slow" }],
    });
    const healthy = run("baseline", 20);
    expect(
      meanOf(windowOf(slow.metrics, 10, 20), (m) => m.latencyMs),
    ).toBeGreaterThan(
      meanOf(windowOf(healthy.metrics, 10, 20), (m) => m.latencyMs) + 200,
    );
  });
});

describe("flaky failures", () => {
  it("a flaky server pool serves about half the requests and errors rise", () => {
    const flaky = run("baseline", 20, {
      inject: [{ atSec: 5, nodeId: "servers", nodeType: "server-pool", kind: "flaky" }],
    });
    const healthy = run("baseline", 20);
    const afterFlaky = meanOf(windowOf(flaky.metrics, 10, 20), (m) => m.servedRps);
    const afterHealthy = meanOf(windowOf(healthy.metrics, 10, 20), (m) => m.servedRps);
    expect(afterFlaky).toBeLessThan(afterHealthy * 0.7);
    expect(maxOf(windowOf(flaky.metrics, 10, 20), (m) => m.errorRate)).toBeGreaterThan(0.1);
  });

  it("a flaky database errors a share of requests", () => {
    const { metrics } = run("baseline", 20, {
      inject: [{ atSec: 5, nodeId: "db", nodeType: "database", kind: "flaky" }],
    });
    expect(maxOf(windowOf(metrics, 10, 20), (m) => m.errorRate)).toBeGreaterThan(0.05);
  });
});

describe("partitioned-off failures", () => {
  it("a partitioned-off server pool receives no traffic", () => {
    const { metrics } = run("baseline", 20, {
      inject: [{ atSec: 5, nodeId: "servers", nodeType: "server-pool", kind: "partitioned-off" }],
    });
    expect(meanOf(windowOf(metrics, 10, 20), (m) => m.servedRps)).toBeLessThan(5);
    expect(maxOf(windowOf(metrics, 10, 20), (m) => m.queueDepth)).toBeGreaterThan(100);
  });

  it("a partitioned-off database fails the requests bound for it", () => {
    const { metrics } = run("baseline", 20, {
      inject: [{ atSec: 5, nodeId: "db", nodeType: "database", kind: "partitioned-off" }],
    });
    expect(maxOf(windowOf(metrics, 10, 20), (m) => m.errorRate)).toBeGreaterThan(0.1);
  });
});

describe("healing", () => {
  it("a restarted node stays down for the delay, then serves again", () => {
    const { engine, metrics } = run("baseline", 25, {
      inject: [{ atSec: 5, nodeId: "servers", nodeType: "server-pool", kind: "crash" }],
      healAtSec: 10,
    });
    // The restart runs 10–15s: still nothing served at 12s.
    expect(meanOf(windowOf(metrics, 11, 14), (m) => m.servedRps)).toBeLessThan(5);
    expect(engine.nodes.find((n) => n.id === "servers")?.status).not.toBe("failed");
    // After the delay the pool serves again.
    expect(meanOf(windowOf(metrics, 17, 25), (m) => m.servedRps)).toBeGreaterThan(50);
    expect(engine.failures).toHaveLength(0);
    expect(
      engine.nodes.find((n) => n.id === "servers")?.failureKind,
    ).toBeNull();
  });
});

describe("determinism with failures", () => {
  it("the same seed and the same injected failures give the same trace", () => {
    const options = {
      inject: [
        { atSec: 5, nodeId: "servers", nodeType: "server-pool" as const, kind: "flaky" as const },
        { atSec: 8, nodeId: "db", nodeType: "database" as const, kind: "slow" as const },
      ],
    };
    const first = run("baseline", 20, options);
    const second = run("baseline", 20, options);
    expect(
      second.metrics.map((m) => [m.timeSec, m.latencyMs, m.servedRps, m.errorRate]),
    ).toEqual(
      first.metrics.map((m) => [m.timeSec, m.latencyMs, m.servedRps, m.errorRate]),
    );
    expect(second.engine.state).toEqual(first.engine.state);
  });
});
