import { beforeEach, describe, expect, it } from "vitest";
import { usePlaygroundStore } from "@/store/playground-store";
import { compareExperimentWindows } from "@/lib/engine/chaos";
import {
  parsePlaygroundRun,
  serializePlaygroundRun,
} from "@/lib/playground-persistence";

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

describe("chaos experiments through the store", () => {
  it("starting an experiment injects the failure and captures the baseline", () => {
    store().play();
    advanceSeconds(5);
    store().startExperiment({
      type: "database-crash",
      targetNodeId: "db",
      targetEdgeId: null,
      severity: 1,
      durationSec: 30,
    });
    const experiments = store().experiments;
    expect(experiments).toHaveLength(1);
    const experiment = experiments[0]!;
    expect(experiment.status).toBe("running");
    expect(experiment.startedAtSec).toBeCloseTo(5, 6);
    expect(experiment.endsAtSec).toBeCloseTo(35, 6);
    expect(experiment.baseline.sampleCount).toBeGreaterThan(0);
    expect(experiment.baselineTimeSec).toBeCloseTo(5, 6);
    expect(store().engine.failures).toHaveLength(1);
    expect(store().engine.failures[0]?.kind).toBe("crash");
    expect(store().engine.failures[0]?.nodeId).toBe("db");
  });

  it("a packet-loss experiment raises the error rate while it runs", () => {
    store().play();
    advanceSeconds(5);
    store().startExperiment({
      type: "packet-loss",
      targetNodeId: "servers",
      targetEdgeId: null,
      severity: 0.5,
      durationSec: 30,
    });
    advanceSeconds(10);
    const during = store().simHistory.snapshots.filter(
      (snapshot) => snapshot.timeSec >= 5 && snapshot.timeSec < 15,
    );
    expect(during.length).toBeGreaterThan(5);
    const maxError = Math.max(...during.map((s) => s.metrics.errorRate));
    expect(maxError).toBeGreaterThan(0.1);
    expect(store().experiments[0]?.status).toBe("running");
  });

  it("a duration ends the experiment on its own at the right time", () => {
    store().play();
    advanceSeconds(5);
    store().startExperiment({
      type: "database-crash",
      targetNodeId: "db",
      targetEdgeId: null,
      severity: 1,
      durationSec: 10,
    });
    advanceSeconds(8);
    expect(store().experiments[0]?.status).toBe("running");
    expect(store().engine.failures).toHaveLength(1);
    advanceSeconds(10);
    expect(store().experiments[0]?.status).toBe("ended");
    expect(store().experiments[0]?.endedAtSec).toBeCloseTo(15, 6);
    expect(store().engine.failures).toHaveLength(0);
    // The system serves again after the failure ends.
    const served = store().engine.state.servedRps;
    expect(served).toBeGreaterThan(50);
  });

  it("records an end snapshot at once, so the after column never waits for the next 1/s tick", () => {
    store().play();
    advanceSeconds(5);
    store().startExperiment({
      type: "database-crash",
      targetNodeId: "db",
      targetEdgeId: null,
      severity: 1,
      // Ends at t=15.5, half a second off the whole-second
      // snapshot grid, so the regular 1/s snapshot cannot be the
      // one that fills the after column.
      durationSec: 10.5,
    });
    // Advance in small steps and stop the moment the experiment
    // ends — before the next whole-second snapshot at t=16.
    for (let i = 0; i < 60; i += 1) {
      store().advance(0.2);
      if (store().experiments[0]?.status === "ended") break;
    }
    const experiment = store().experiments[0]!;
    expect(experiment.status).toBe("ended");
    // endedAtSec is the end of the advance that crossed the
    // expiry, so it lands one step past 15.5 — still before the
    // next whole-second snapshot at t=16.
    expect(experiment.endedAtSec).toBeGreaterThanOrEqual(15.5);
    expect(experiment.endedAtSec).toBeLessThan(16);
    // The snapshot at the end time is already in the history, so
    // the comparison's after column has numbers the moment the
    // experiment ends.
    expect(
      store().simHistory.snapshots.some(
        (snapshot) => snapshot.timeSec >= experiment.endedAtSec!,
      ),
    ).toBe(true);
    const comparison = compareExperimentWindows(
      store().simHistory,
      experiment,
    );
    expect(comparison.after).not.toBeNull();
  });

  it("stopping an experiment by hand ends it early and heals its partitions", () => {
    store().play();
    advanceSeconds(5);
    store().startExperiment({
      type: "network-partition",
      targetNodeId: null,
      targetEdgeId: "e-servers-db",
      severity: 1,
      durationSec: 120,
    });
    advanceSeconds(3);
    expect(store().engine.partitions).toHaveLength(1);
    const id = store().experiments[0]!.id;
    store().stopExperiment(id);
    expect(store().experiments[0]?.status).toBe("stopped");
    expect(store().experiments[0]?.endedAtSec).toBeCloseTo(8, 6);
    expect(store().engine.partitions[0]?.healedAtSec).toBeCloseTo(8, 6);
    advanceSeconds(5);
    expect(store().engine.state.dbFailed).toBe(false);
  });

  it("only one experiment runs at a time", () => {
    store().play();
    advanceSeconds(2);
    store().startExperiment({
      type: "database-crash",
      targetNodeId: "db",
      targetEdgeId: null,
      severity: 1,
      durationSec: 30,
    });
    store().startExperiment({
      type: "cache-crash",
      targetNodeId: "cache",
      targetEdgeId: null,
      severity: 1,
      durationSec: 30,
    });
    expect(store().experiments).toHaveLength(1);
    expect(store().experiments[0]?.type).toBe("database-crash");
  });

  it("a restart during the experiment is tracked as the recovery mechanism, and recovery is timed", () => {
    store().play();
    advanceSeconds(5);
    store().startExperiment({
      type: "database-crash",
      targetNodeId: "db",
      targetEdgeId: null,
      severity: 1,
      durationSec: 60,
    });
    advanceSeconds(5);
    const failureId = store().experiments[0]!.failureId!;
    store().healFailure(failureId);
    advanceSeconds(15);
    const experiment = store().experiments[0]!;
    expect(experiment.status).toBe("ended");
    expect(experiment.recoveryMechanisms).toContain("Node restarted");
    expect(experiment.recoveredAtSec).not.toBeNull();
    expect(experiment.recoveredAtSec!).toBeGreaterThanOrEqual(15);
    expect(experiment.recoveredAtSec!).toBeLessThanOrEqual(25);
  });

  it("the report export holds the real recorded experiment", () => {
    store().play();
    advanceSeconds(5);
    store().startExperiment({
      type: "database-crash",
      targetNodeId: "db",
      targetEdgeId: null,
      severity: 1,
      durationSec: 10,
    });
    advanceSeconds(15);
    const id = store().experiments[0]!.id;
    const json = store().exportExperimentReport(id);
    expect(json).not.toBeNull();
    const parsed = JSON.parse(json!);
    expect(parsed.format).toBe("system-design-studio-chaos-experiment");
    expect(parsed.report.type).toBe("database-crash");
    expect(parsed.report.requestsImpacted).toBeGreaterThan(0);
    expect(parsed.report.errorRate.during).toBeGreaterThan(
      parsed.report.errorRate.before,
    );
    expect(parsed.report.lessons.length).toBeGreaterThan(0);
    expect(parsed.snapshots.length).toBeGreaterThan(0);
    expect(store().exportExperimentReport(999)).toBeNull();
  });

  it("reset clears the experiments", () => {
    store().play();
    advanceSeconds(2);
    store().startExperiment({
      type: "cache-crash",
      targetNodeId: "cache",
      targetEdgeId: null,
      severity: 1,
      durationSec: 30,
    });
    expect(store().experiments).toHaveLength(1);
    store().reset();
    expect(store().experiments).toHaveLength(0);
    expect(store().engine.failures).toHaveLength(0);
  });

  it("experiments survive a save and restore round-trip", () => {
    store().play();
    advanceSeconds(5);
    store().startExperiment({
      type: "slow-queries",
      targetNodeId: "db",
      targetEdgeId: null,
      severity: 0.5,
      durationSec: 30,
    });
    advanceSeconds(5);
    const json = serializePlaygroundRun(store());
    expect(json).not.toBeNull();
    const restored = parsePlaygroundRun(JSON.parse(json!));
    expect(restored).not.toBeNull();
    expect(restored!.experiments).toHaveLength(1);
    expect(restored!.experiments[0]?.type).toBe("slow-queries");
    expect(restored!.experiments[0]?.status).toBe("running");
    expect(restored!.engine.failures).toHaveLength(1);
  });
});
