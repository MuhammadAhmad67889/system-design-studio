import { describe, expect, it } from "vitest";
import { createEngine, engineTick } from "@/lib/engine/runtime";
import { buildViewModel, buildViewModelFromSnapshot } from "@/lib/engine/adapter";
import { createPartition } from "@/lib/engine/network";
import { createFailure } from "@/lib/engine/failure";
import { makeSnapshot } from "@/lib/engine/history";
import { defaultPlaygroundTopology } from "@/lib/engine/topology";
import { DEFAULT_PARAMS, deriveMetrics } from "@/lib/engine/model";

describe("buildViewModel", () => {
  it("exposes per-node health, load, queue depth, latency, and failure state", () => {
    const engine = createEngine(defaultPlaygroundTopology(), DEFAULT_PARAMS, "baseline");
    const viewModel = buildViewModel({
      topology: engine.topology,
      nodes: engine.nodes,
      state: engine.state,
      metrics: deriveMetrics(engine.state, DEFAULT_PARAMS),
    });
    expect(viewModel.nodes).toHaveLength(6);
    const servers = viewModel.nodes.find((node) => node.id === "servers");
    expect(servers?.status).toBe("healthy");
    expect(servers?.loadRps).toBeGreaterThan(0);
    expect(servers?.serverCount).toBe(2);
    expect(servers?.failure).toBe("none");
    expect(servers?.failureStatus).toBeNull();
    const queue = viewModel.nodes.find((node) => node.id === "queue");
    expect(queue?.queueDepth).toBe(0);
    expect(typeof queue?.latencyMs).toBe("number");
    for (const node of viewModel.nodes) {
      expect(node.sublabel.length).toBeGreaterThan(0);
    }
  });

  it("exposes per-edge traffic, latency, loss, and blocked state", () => {
    const engine = createEngine(defaultPlaygroundTopology(), DEFAULT_PARAMS, "baseline");
    const viewModel = buildViewModel({
      topology: engine.topology,
      nodes: engine.nodes,
      state: engine.state,
      metrics: deriveMetrics(engine.state, DEFAULT_PARAMS),
    });
    expect(viewModel.edges).toHaveLength(5);
    const edge = viewModel.edges.find((item) => item.id === "e-users-lb");
    expect(edge?.trafficRps).toBeGreaterThan(0);
    expect(edge?.latencyMs).toBe(0);
    expect(edge?.lossRate).toBe(0);
    expect(edge?.blocked).toBe(false);
    expect(edge?.partitioned).toBe(false);
  });

  it("marks a partitioned edge blocked", () => {
    const engine = createEngine(defaultPlaygroundTopology(), DEFAULT_PARAMS, "baseline");
    const partitions = [createPartition("e-queue-servers", 0)];
    const viewModel = buildViewModel({
      topology: engine.topology,
      nodes: engine.nodes,
      state: engine.state,
      metrics: deriveMetrics(engine.state, DEFAULT_PARAMS),
      partitions,
      timeSec: 1,
    });
    const edge = viewModel.edges.find((item) => item.id === "e-queue-servers");
    expect(edge?.partitioned).toBe(true);
    expect(edge?.blocked).toBe(true);
    // The other edges stay open.
    expect(
      viewModel.edges.find((item) => item.id === "e-users-lb")?.blocked,
    ).toBe(false);
  });

  it("marks an edge blocked when its destination node has crashed", () => {
    const engine = createEngine(defaultPlaygroundTopology(), DEFAULT_PARAMS, "baseline");
    let current = engine;
    const crashed = {
      ...current,
      failures: [createFailure(0, "db", "database", "crash", 0)],
    };
    current = engineTick(crashed, 0.05);
    const viewModel = buildViewModel({
      topology: current.topology,
      nodes: current.nodes,
      state: current.state,
      metrics: deriveMetrics(current.state, DEFAULT_PARAMS),
      failures: current.failures,
    });
    const edge = viewModel.edges.find((item) => item.id === "e-servers-db");
    expect(edge?.blocked).toBe(true);
    const db = viewModel.nodes.find((node) => node.id === "db");
    expect(db?.failure).toBe("crash");
    expect(db?.status).toBe("failed");
  });

  it("adds a slow node's latency to its view latency", () => {
    const engine = createEngine(defaultPlaygroundTopology(), DEFAULT_PARAMS, "baseline");
    const failures = [createFailure(0, "servers", "server-pool", "slow", 0)];
    const viewModel = buildViewModel({
      topology: engine.topology,
      nodes: engine.nodes,
      state: engine.state,
      metrics: deriveMetrics(engine.state, DEFAULT_PARAMS),
      failures,
      timeSec: 1,
    });
    const servers = viewModel.nodes.find((node) => node.id === "servers");
    expect(servers?.latencyMs).toBeGreaterThanOrEqual(250);
    expect(servers?.failure).toBe("slow");
  });

  it("is deterministic: the same engine state builds the same view model", () => {
    const engine = createEngine(defaultPlaygroundTopology(), DEFAULT_PARAMS, "baseline");
    const input = {
      topology: engine.topology,
      nodes: engine.nodes,
      state: engine.state,
      metrics: deriveMetrics(engine.state, DEFAULT_PARAMS),
    };
    expect(buildViewModel(input)).toEqual(buildViewModel(input));
  });
});

describe("buildViewModelFromSnapshot", () => {
  it("builds the same shape from a recorded snapshot", () => {
    const engine = createEngine(defaultPlaygroundTopology(), DEFAULT_PARAMS, "baseline");
    const snapshot = makeSnapshot(
      engine.state,
      deriveMetrics(engine.state, DEFAULT_PARAMS),
      engine.nodes,
    );
    const viewModel = buildViewModelFromSnapshot(snapshot, engine.topology);
    expect(viewModel.nodes).toHaveLength(6);
    expect(viewModel.edges).toHaveLength(5);
    expect(viewModel.timeSec).toBe(0);
    expect(viewModel.dbFailed).toBe(false);
  });
});
