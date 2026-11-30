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
  type PlaygroundParams,
} from "@/lib/engine/model";
import { defaultTrafficProfile } from "@/lib/engine/traffic";
import { createFailure } from "@/lib/engine/failure";
import {
  RESTART_DELAY_SEC,
  explainNonRecovery,
  recoveryOptionsFor,
  recoveryStatusFor,
  startRestart,
} from "@/lib/engine/recovery";

describe("startRestart", () => {
  it("marks the failure recovering with a real ready time", () => {
    const failure = createFailure(0, "servers", "server-pool", "crash", 5);
    const restarted = startRestart(failure, 10);
    expect(restarted.status).toBe("recovering");
    expect(restarted.recoveryKind).toBe("restart");
    expect(restarted.readyAtSec).toBe(10 + RESTART_DELAY_SEC);
  });

  it("honours an explicit delay", () => {
    const failure = createFailure(0, "servers", "server-pool", "crash", 5);
    expect(startRestart(failure, 10, 2).readyAtSec).toBe(12);
  });
});

describe("recoveryOptionsFor", () => {
  it("offers promotion for a crashed database with replicas", () => {
    const failure = createFailure(0, "db", "database", "crash", 5);
    expect(recoveryOptionsFor(failure, 2).promote).toEqual({ replicaIndex: 0 });
    expect(recoveryOptionsFor(failure, 2).restart.delaySec).toBe(RESTART_DELAY_SEC);
  });

  it("offers no promotion without replicas, or for a non-database node", () => {
    const dbFailure = createFailure(0, "db", "database", "crash", 5);
    expect(recoveryOptionsFor(dbFailure, 0).promote).toBeNull();
    const serverFailure = createFailure(1, "servers", "server-pool", "crash", 5);
    expect(recoveryOptionsFor(serverFailure, 2).promote).toBeNull();
  });
});

describe("explainNonRecovery", () => {
  it("names the missing replica for a database with none", () => {
    const failure = createFailure(0, "db", "database", "crash", 5);
    const message = explainNonRecovery({
      failure,
      replicaCount: 0,
      serverCount: 2,
      autoscalingEnabled: false,
      autoscaleMinServers: 1,
      autoscaleMaxServers: 6,
    });
    expect(message).toContain("0 read replicas");
    expect(message).toContain("Add a replica first");
  });

  it("names autoscaling being off when the last server is down", () => {
    const failure = createFailure(0, "servers", "server-pool", "crash", 5);
    const message = explainNonRecovery({
      failure,
      replicaCount: 2,
      serverCount: 1,
      autoscalingEnabled: false,
      autoscaleMinServers: 1,
      autoscaleMaxServers: 6,
    });
    expect(message).toContain("last app server is down");
    expect(message).toContain("autoscaling is off");
  });

  it("names the maximum when autoscaling cannot add a server", () => {
    const failure = createFailure(0, "servers", "server-pool", "crash", 5);
    const message = explainNonRecovery({
      failure,
      replicaCount: 2,
      serverCount: 1,
      autoscalingEnabled: true,
      autoscaleMinServers: 1,
      autoscaleMaxServers: 1,
    });
    expect(message).toContain("maximum of 1 servers");
  });

  it("returns null when recovery is possible", () => {
    const failure = createFailure(0, "servers", "server-pool", "crash", 5);
    expect(
      explainNonRecovery({
        failure,
        replicaCount: 2,
        serverCount: 1,
        autoscalingEnabled: true,
        autoscaleMinServers: 1,
        autoscaleMaxServers: 6,
      }),
    ).toBeNull();
    const dbFailure = createFailure(0, "db", "database", "crash", 5);
    expect(
      explainNonRecovery({
        failure: dbFailure,
        replicaCount: 2,
        serverCount: 2,
        autoscalingEnabled: false,
        autoscaleMinServers: 1,
        autoscaleMaxServers: 6,
      }),
    ).toBeNull();
  });
});

describe("recoveryStatusFor", () => {
  it("says how long a restart has left, in plain words", () => {
    const failure = startRestart(
      createFailure(0, "servers", "server-pool", "crash", 5),
      10,
    );
    const status = recoveryStatusFor({
      failure,
      replicaCount: 2,
      serverCount: 2,
      autoscalingEnabled: false,
      autoscaleMinServers: 1,
      autoscaleMaxServers: 6,
      nowSec: 12,
    });
    expect(status.state).toBe("recovering");
    expect(status.message).toContain("back in about 3.0s");
  });

  it("offers promotion for a crashed database with replicas", () => {
    const failure = createFailure(0, "db", "database", "crash", 5);
    const status = recoveryStatusFor({
      failure,
      replicaCount: 2,
      serverCount: 2,
      autoscalingEnabled: false,
      autoscaleMinServers: 1,
      autoscaleMaxServers: 6,
      nowSec: 6,
    });
    expect(status.state).toBe("failed");
    expect(status.message).toContain("Promote replica 1");
  });

  it("never calls a slow node down: it says what the failure does and when it clears", () => {
    const failure = createFailure(0, "db", "database", "slow-queries", 6, {
      magnitude: 260,
      durationSec: 30,
    });
    const status = recoveryStatusFor({
      failure,
      replicaCount: 0,
      serverCount: 2,
      autoscalingEnabled: false,
      autoscaleMinServers: 1,
      autoscaleMaxServers: 6,
      nowSec: 10,
    });
    expect(status.state).toBe("failed");
    expect(status.message).not.toContain("Node is down");
    expect(status.message).toContain("260 ms extra per query");
    expect(status.message).toContain("clears on its own at t=36.0s");
  });

  it("says a failure without a duration runs until it is stopped", () => {
    const failure = createFailure(0, "servers", "server-pool", "packet-loss", 6, {
      magnitude: 0.25,
    });
    const status = recoveryStatusFor({
      failure,
      replicaCount: 0,
      serverCount: 2,
      autoscalingEnabled: false,
      autoscaleMinServers: 1,
      autoscaleMaxServers: 6,
      nowSec: 10,
    });
    expect(status.message).toContain("25% of requests");
    expect(status.message).toContain("runs until it is stopped");
  });

  it("still calls a crashed node down", () => {
    const failure = createFailure(0, "cache", "cache", "crash", 6);
    const status = recoveryStatusFor({
      failure,
      replicaCount: 0,
      serverCount: 2,
      autoscalingEnabled: false,
      autoscaleMinServers: 1,
      autoscaleMaxServers: 6,
      nowSec: 10,
    });
    expect(status.message).toContain("Node is down");
  });
});

describe("restart through the engine", () => {
  it("keeps the node down for the delay, then serves again", () => {
    const params: PlaygroundParams = { ...DEFAULT_PARAMS };
    let engine = createEngine(defaultPlaygroundTopology(), params, "baseline");
    // Crash the pool at t=5, restart at t=10.
    const steps = Math.round(20 / FIXED_STEP_SEC);
    let servedWhileRestarting = 0;
    let servedAfterRestart = 0;
    for (let i = 0; i < steps; i += 1) {
      const now = engine.state.timeSec;
      if (Math.abs(now - 5) < 1e-9) {
        engine = {
          ...engine,
          failures: [createFailure(0, "servers", "server-pool", "crash", now)],
        };
      }
      if (Math.abs(now - 10) < 1e-9) {
        engine = {
          ...engine,
          failures: engine.failures.map((failure) => startRestart(failure, now)),
        };
      }
      engine = engineTick(engine, FIXED_STEP_SEC);
      const metrics = deriveMetrics(engineSnapshot(engine), params);
      if (engine.state.timeSec >= 11 && engine.state.timeSec < 14) {
        servedWhileRestarting += metrics.servedRps;
      }
      if (engine.state.timeSec >= 17 && engine.state.timeSec < 20) {
        servedAfterRestart += metrics.servedRps;
      }
    }
    expect(servedWhileRestarting).toBe(0);
    expect(servedAfterRestart).toBeGreaterThan(0);
    expect(engine.failures).toHaveLength(0);
  });
});

describe("replica promotion through the engine", () => {
  it("moves writes to the promoted replica and clears the failure", () => {
    const params: PlaygroundParams = { ...DEFAULT_PARAMS };
    // Half the traffic writes, so writes are visible in the loads.
    const profile = { ...defaultTrafficProfile(100), readRatio: 0.5 };
    let engine: EngineState = createEngine(defaultPlaygroundTopology(), params, "baseline", 1, {
      profile,
    });
    // Crash the database at t=5, then promote replica 1 at t=8,
    // the way the store does it: the crash leaves the list and
    // the promoted replica takes the primary's role.
    const steps = Math.round(20 / FIXED_STEP_SEC);
    for (let i = 0; i < steps; i += 1) {
      const now = engine.state.timeSec;
      if (Math.abs(now - 5) < 1e-9) {
        engine = {
          ...engine,
          failures: [createFailure(0, "db", "database", "crash", now)],
        };
      }
      if (Math.abs(now - 8) < 1e-9) {
        engine = {
          ...engine,
          failures: [],
          db: { ...engine.db, promotedReplica: 0 },
        };
      }
      engine = engineTick(engine, FIXED_STEP_SEC);
    }
    const detail = engine.nodes.find((node) => node.id === "db")?.dbDetail;
    expect(engine.state.dbFailed).toBe(false);
    expect(detail?.primaryReplica).toBe(0);
    // Writes land on the promoted replica, not the old primary.
    expect(detail?.primaryLoadRps ?? 0).toBe(0);
    expect(detail?.replicaLoadRps[0] ?? 0).toBeGreaterThan(0);
    expect(detail?.writesTotal ?? 0).toBeGreaterThan(0);
  });

  it("before promotion, writes go to the primary", () => {
    const params: PlaygroundParams = { ...DEFAULT_PARAMS };
    const profile = { ...defaultTrafficProfile(100), readRatio: 0.5 };
    let engine: EngineState = createEngine(defaultPlaygroundTopology(), params, "baseline", 1, {
      profile,
    });
    const steps = Math.round(10 / FIXED_STEP_SEC);
    for (let i = 0; i < steps; i += 1) {
      engine = engineTick(engine, FIXED_STEP_SEC);
    }
    const detail = engine.nodes.find((node) => node.id === "db")?.dbDetail;
    expect(detail?.primaryReplica).toBeNull();
    expect(detail?.primaryLoadRps ?? 0).toBeGreaterThan(0);
  });
});
