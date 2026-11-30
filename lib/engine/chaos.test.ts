import { describe, expect, it } from "vitest";
import {
  CHAOS_FAILURE_TYPES,
  affectedNodeIds,
  averageSnapshots,
  buildExperimentReport,
  chaosEffectsForFailures,
  chaosTypeDef,
  compareExperimentWindows,
  createExperiment,
  emptyWindowAverages,
  exportExperimentReport,
  incidentEdges,
  isChaosFailureType,
  magnitudeFor,
  parseChaosExperiments,
  type ChaosExperiment,
} from "@/lib/engine/chaos";
import { createFailure } from "@/lib/engine/failure";
import {
  createHistory,
  makeSnapshot,
  recordSnapshot,
  type SimulationHistory,
  type SimulationSnapshot,
} from "@/lib/engine/history";
import {
  DEFAULT_PARAMS,
  createInitialState,
  deriveMetrics,
  type PlaygroundState,
} from "@/lib/engine/model";
import { defaultPlaygroundTopology } from "@/lib/engine/topology";

/** One snapshot at a time, with the aggregate numbers the test sets. */
function snapshotAtTime(
  timeSec: number,
  overrides: Partial<PlaygroundState> = {},
): SimulationSnapshot {
  const state = {
    ...createInitialState(DEFAULT_PARAMS),
    ...overrides,
    timeSec,
  };
  return makeSnapshot(state, deriveMetrics(state, DEFAULT_PARAMS), []);
}

/** A history of snapshots from t=0 to t=20 with a failure window at 10–15s. */
function windowedHistory(): SimulationHistory {
  let history = createHistory("baseline", 1, DEFAULT_PARAMS);
  for (let t = 0; t <= 20; t += 1) {
    const during = t >= 10 && t < 15;
    const failedTotal = t <= 10 ? 0 : t < 15 ? (t - 10) * 10 : 50;
    history = recordSnapshot(
      history,
      snapshotAtTime(t, {
        offeredRps: 100,
        servedRps: during ? 50 : 100,
        queueDepth: during ? 100 : t >= 15 ? 5 : 0,
        failedTotal,
      }),
    );
  }
  // The aggregate latency and error rate are derived, so set them
  // on the recorded metrics directly: the snapshots carry what the
  // test wants the comparison to see.
  history = {
    ...history,
    snapshots: history.snapshots.map((snapshot) => {
      const during =
        snapshot.timeSec >= 10 && snapshot.timeSec < 15;
      const after = snapshot.timeSec >= 15;
      return {
        ...snapshot,
        metrics: {
          ...snapshot.metrics,
          latencyMs: during ? 500 : after ? 30 : 25,
          errorRate: during ? 0.2 : 0,
        },
      };
    }),
  };
  return history;
}

function testExperiment(
  overrides: Partial<ChaosExperiment> = {},
): ChaosExperiment {
  const experiment = createExperiment(
    1,
    {
      type: "database-crash",
      targetNodeId: "db",
      targetEdgeId: null,
      severity: 1,
      durationSec: 5,
    },
    10,
    "Database",
    "stops serving",
    emptyWindowAverages(0, 10),
    {
      scenario: "baseline",
      seed: 1,
      offeredRps: 100,
      serverCount: 2,
      replicaCount: 2,
      nodes: defaultPlaygroundTopology().nodes.map((node) => ({
        id: node.id,
        label: node.label,
        type: node.type,
      })),
    },
    0,
    [],
  );
  return { ...experiment, ...overrides };
}

describe("chaos failure catalogue", () => {
  it("covers all 18 types from the master prompt, six per group", () => {
    expect(CHAOS_FAILURE_TYPES).toHaveLength(18);
    expect(
      CHAOS_FAILURE_TYPES.filter((item) => item.group === "Infrastructure"),
    ).toHaveLength(6);
    expect(
      CHAOS_FAILURE_TYPES.filter((item) => item.group === "Performance"),
    ).toHaveLength(6);
    expect(
      CHAOS_FAILURE_TYPES.filter(
        (item) => item.group === "Distributed systems",
      ),
    ).toHaveLength(6);
    expect(CHAOS_FAILURE_TYPES.filter((item) => item.wave === 1)).toHaveLength(12);
    expect(CHAOS_FAILURE_TYPES.filter((item) => item.wave === 2)).toHaveLength(6);
    const ids = CHAOS_FAILURE_TYPES.map((item) => item.id);
    expect(new Set(ids).size).toBe(18);
    for (const item of CHAOS_FAILURE_TYPES) {
      expect(item.label.length).toBeGreaterThan(0);
      expect(item.description.length).toBeGreaterThan(0);
    }
  });

  it("every node target type exists in the topology; only the partition targets an edge", () => {
    const topology = defaultPlaygroundTopology();
    const types = new Set(topology.nodes.map((node) => node.type));
    for (const item of CHAOS_FAILURE_TYPES) {
      for (const nodeType of item.nodeTypes) {
        expect(types.has(nodeType)).toBe(true);
      }
    }
    expect(
      CHAOS_FAILURE_TYPES.filter((item) => item.target === "edge").map(
        (item) => item.id,
      ),
    ).toEqual(["network-partition"]);
  });

  it("identifies known types and rejects unknown ids", () => {
    expect(isChaosFailureType("packet-loss")).toBe(true);
    expect(isChaosFailureType("no-such-failure")).toBe(false);
    expect(chaosTypeDef("slow-queries")?.label).toBe("Slow database queries");
  });
});

describe("severity to magnitude", () => {
  it("maps severity to the type's own unit", () => {
    expect(magnitudeFor("high-latency", 0.5).value).toBe(275);
    expect(magnitudeFor("packet-loss", 0.5).value).toBeCloseTo(0.25, 9);
    expect(magnitudeFor("slow-queries", 0.5).value).toBe(260);
    expect(magnitudeFor("cpu-saturation", 1).value).toBeCloseTo(0.2, 9);
    expect(magnitudeFor("memory-pressure", 1).value).toBeCloseTo(0.4, 9);
    expect(magnitudeFor("request-burst", 0).value).toBe(1);
    expect(magnitudeFor("request-burst", 1).value).toBe(4);
    expect(magnitudeFor("replication-delay", 0.5).value).toBe(550);
    expect(magnitudeFor("partial-outage", 0.5).value).toBe(0.5);
    expect(magnitudeFor("database-crash", 1).value).toBe(0);
  });

  it("clamps severity to 0..1", () => {
    expect(magnitudeFor("packet-loss", 2).value).toBeCloseTo(0.5, 9);
    expect(magnitudeFor("packet-loss", -1).value).toBe(0);
  });

  it("marks saturation types as capacity models", () => {
    expect(chaosTypeDef("cpu-saturation")?.capacityModel).toBe(true);
    expect(chaosTypeDef("memory-pressure")?.capacityModel).toBe(true);
    expect(chaosTypeDef("high-latency")?.capacityModel).toBe(false);
  });
});

describe("chaos effects from failures", () => {
  it("packet loss touches only the request-path edges incident to the target", () => {
    const topology = defaultPlaygroundTopology();
    const failure = createFailure(0, "servers", "server-pool", "packet-loss", 5, {
      magnitude: 0.25,
      chaosType: "packet-loss",
    });
    const effects = chaosEffectsForFailures([failure], topology, 5);
    expect(effects.linkLoss["e-queue-servers"]).toBeCloseTo(0.25, 9);
    expect(effects.linkLoss["e-servers-db"]).toBeUndefined();
    // A database node is not on the request path, so its loss
    // would touch nothing — the catalogue does not offer it.
    const dbFailure = createFailure(1, "db", "database", "packet-loss", 5, {
      magnitude: 0.25,
      chaosType: "packet-loss",
    });
    expect(chaosEffectsForFailures([dbFailure], topology, 5).linkLoss).toEqual({});
  });

  it("saturation scales multiply and duplication shares combine", () => {
    const topology = defaultPlaygroundTopology();
    const failures = [
      createFailure(0, "servers", "server-pool", "saturated", 5, {
        magnitude: 0.5,
        chaosType: "cpu-saturation",
      }),
      createFailure(1, "servers", "server-pool", "saturated", 5, {
        magnitude: 0.5,
        chaosType: "memory-pressure",
      }),
      createFailure(2, "queue", "queue", "duplication", 5, {
        magnitude: 0.5,
        chaosType: "message-duplication",
      }),
      createFailure(3, "queue", "queue", "duplication", 5, {
        magnitude: 0.5,
        chaosType: "message-duplication",
      }),
    ];
    const effects = chaosEffectsForFailures(failures, topology, 5);
    expect(effects.capacityScale).toBeCloseTo(0.25, 9);
    expect(effects.duplicateShare).toBeCloseTo(0.75, 9);
  });

  it("slow queries and replication delay add up; crashes add no chaos effect", () => {
    const topology = defaultPlaygroundTopology();
    const failures = [
      createFailure(0, "db", "database", "slow-queries", 5, {
        magnitude: 100,
        chaosType: "slow-queries",
      }),
      createFailure(1, "db", "database", "slow-queries", 5, {
        magnitude: 150,
        chaosType: "slow-queries",
      }),
      createFailure(2, "db", "database", "replication-delay", 5, {
        magnitude: 300,
        chaosType: "replication-delay",
      }),
      createFailure(3, "db", "database", "crash", 5),
    ];
    const effects = chaosEffectsForFailures(failures, topology, 5);
    expect(effects.dbLatencyMs).toBe(250);
    expect(effects.replicationLagMs).toBe(300);
    expect(effects.capacityScale).toBe(1);
  });

  it("a failure that has not started yet has no effect", () => {
    const topology = defaultPlaygroundTopology();
    const failure = createFailure(0, "db", "database", "slow-queries", 10, {
      magnitude: 200,
      chaosType: "slow-queries",
    });
    expect(chaosEffectsForFailures([failure], topology, 5).dbLatencyMs).toBe(0);
    expect(chaosEffectsForFailures([failure], topology, 10).dbLatencyMs).toBe(200);
  });
});

describe("affected components and incident edges", () => {
  it("a database failure affects only the database; a load balancer failure affects everything behind it", () => {
    const topology = defaultPlaygroundTopology();
    const dbExperiment = testExperiment();
    expect(affectedNodeIds(topology, dbExperiment)).toEqual(["db"]);
    const lbExperiment = testExperiment({
      type: "load-balancer-crash",
      targetNodeId: "lb",
      targetLabel: "Load Balancer",
    });
    expect(affectedNodeIds(topology, lbExperiment)).toEqual([
      "lb",
      "queue",
      "servers",
      "db",
      "cache",
    ]);
  });

  it("an edge partition affects both ends of the link", () => {
    const topology = defaultPlaygroundTopology();
    const experiment = testExperiment({
      type: "network-partition",
      targetNodeId: null,
      targetEdgeId: "e-servers-db",
      targetLabel: "App Servers to Database link",
    });
    expect(affectedNodeIds(topology, experiment)).toEqual(["servers", "db"]);
  });

  it("incident edges are the links touching a node", () => {
    const topology = defaultPlaygroundTopology();
    expect(incidentEdges(topology, "servers")).toEqual([
      "e-queue-servers",
      "e-servers-db",
      "e-servers-cache",
    ]);
  });
});

describe("before / during / after comparison", () => {
  it("splits the recorded snapshots into the three windows", () => {
    const history = windowedHistory();
    const experiment = testExperiment({
      endedAtSec: 15,
      status: "ended",
    });
    const comparison = compareExperimentWindows(history, experiment);
    expect(comparison.before?.sampleCount).toBe(10);
    expect(comparison.during?.sampleCount).toBe(5);
    expect(comparison.after?.sampleCount).toBe(6);
    expect(comparison.before?.latencyMs).toBeCloseTo(25, 9);
    expect(comparison.during?.latencyMs).toBeCloseTo(500, 9);
    expect(comparison.after?.latencyMs).toBeCloseTo(30, 9);
    expect(comparison.during?.errorRate).toBeCloseTo(0.2, 9);
  });

  it("the after window stays empty while the experiment runs", () => {
    const history = windowedHistory();
    const experiment = testExperiment({ status: "running", endedAtSec: null });
    const comparison = compareExperimentWindows(history, experiment);
    expect(comparison.after).toBeNull();
    expect(comparison.during?.sampleCount).toBe(11);
  });

  it("averaging an empty set is null", () => {
    expect(averageSnapshots([])).toBeNull();
  });
});

describe("experiment report", () => {
  it("computes requests impacted, error rate, and latency change from the recorded run", () => {
    const history = windowedHistory();
    const experiment = testExperiment({ endedAtSec: 15, status: "ended" });
    const report = buildExperimentReport(
      experiment,
      history,
      defaultPlaygroundTopology(),
    );
    expect(report.requestsImpacted).toBe(50);
    expect(report.requestsOfferedDuring).toBe(500);
    expect(report.errorRate.before).toBeCloseTo(0, 9);
    expect(report.errorRate.during).toBeCloseTo(0.2, 9);
    expect(report.latency.before).toBeCloseTo(25, 9);
    expect(report.latency.during).toBeCloseTo(500, 9);
    expect(report.recoveryTimeSec).toBeNull();
    expect(report.recoveryMechanisms).toEqual([]);
    expect(report.affectedComponents).toEqual(["Database"]);
  });

  it("derives lessons from the recorded numbers, with the numbers in the sentences", () => {
    const history = windowedHistory();
    const experiment = testExperiment({ endedAtSec: 15, status: "ended" });
    const report = buildExperimentReport(
      experiment,
      history,
      defaultPlaygroundTopology(),
    );
    const text = report.lessons.join(" ");
    expect(text).toContain("Latency rose from 25 ms to 500 ms (+475 ms)");
    expect(text).toContain("50 failed requests in total");
    expect(text).toContain("growing from 0 to 100 waiting requests");
    expect(text).toContain("had not recovered by the end of the recorded run");
  });

  it("measures recovery time from the failure's end, or from its start when it recovered while active", () => {
    const history = windowedHistory();
    const afterEnd = testExperiment({
      endedAtSec: 15,
      status: "ended",
      recoveredAtSec: 20,
    });
    expect(
      buildExperimentReport(afterEnd, history, defaultPlaygroundTopology())
        .recoveryTimeSec,
    ).toBe(5);
    const whileActive = testExperiment({
      endedAtSec: 15,
      status: "ended",
      recoveredAtSec: 12,
    });
    const activeReport = buildExperimentReport(
      whileActive,
      history,
      defaultPlaygroundTopology(),
    );
    expect(activeReport.recoveredWhileActive).toBe(true);
    expect(activeReport.recoveryTimeSec).toBe(2);
  });

  it("names the recovery mechanisms that ran", () => {
    const history = windowedHistory();
    const experiment = testExperiment({
      endedAtSec: 15,
      status: "ended",
      recoveredAtSec: 18,
      recoveryMechanisms: ["Autoscaling added a server"],
    });
    const report = buildExperimentReport(
      experiment,
      history,
      defaultPlaygroundTopology(),
    );
    expect(report.recoveryNote).toContain("Autoscaling added a server");
    expect(report.recoveryTimeSec).toBe(3);
  });
});

describe("experiment report export and saved experiments", () => {
  it("exports the report with only the snapshots and events the experiment covers", () => {
    const history = windowedHistory();
    const experiment = testExperiment({ endedAtSec: 15, status: "ended" });
    const report = buildExperimentReport(
      experiment,
      history,
      defaultPlaygroundTopology(),
    );
    const parsed = JSON.parse(
      exportExperimentReport(report, history, experiment),
    );
    expect(parsed.format).toBe("system-design-studio-chaos-experiment");
    expect(parsed.report.requestsImpacted).toBe(50);
    expect(parsed.snapshots).toHaveLength(5);
    expect(parsed.snapshots[0].timeSec).toBe(10);
  });

  it("parses saved experiments and drops bad entries", () => {
    const experiment = testExperiment();
    expect(parseChaosExperiments([experiment])).toHaveLength(1);
    expect(parseChaosExperiments("not an array")).toEqual([]);
    expect(
      parseChaosExperiments([
        { id: "one", type: "database-crash" },
        { id: 2, type: "no-such-type", status: "running" },
        experiment,
      ]),
    ).toHaveLength(1);
    expect(parseChaosExperiments([experiment])[0]?.type).toBe("database-crash");
  });
});
