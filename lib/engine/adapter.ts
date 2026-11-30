/*
 * Visualization Adapter: engine state → view models.
 *
 * Both diagram renderers — the isometric slabs and the flat 2D
 * boxes — read the same view model from here, and neither reads
 * engine state directly. A view model carries, per node, the
 * health, load, queue depth, latency, and failure state the
 * picture needs, and per edge the traffic, latency, loss, and
 * whether the edge is blocked. A partitioned or failed link is
 * blocked in the view model, so both renderers draw it blocked.
 */

import { isEdgePartitioned, type LinkPartition } from "@/lib/engine/network";
import { chaosEffectsForFailures } from "@/lib/engine/chaos";
import {
  failureStateForNode,
  isNodePartitionedOff,
  slowLatencyForNode,
  type FailureKind,
  type InjectedFailure,
} from "@/lib/engine/failure";
import type {
  NodeRuntime,
} from "@/lib/engine/runtime";
import {
  diagramKindFor,
  type Topology,
} from "@/lib/engine/topology";
import type { PlaygroundMetrics, PlaygroundState } from "@/lib/engine/model";
import type { SimulationSnapshot } from "@/lib/engine/history";
import type { NodeStatus } from "@/lib/types";

/** The failure a node shows in the diagram, or "none". Every failure kind the injector offers can show up here. */
export type NodeFailureView = "none" | FailureKind;

/** One node as the diagram sees it. */
export interface NodeView {
  id: string;
  type: string;
  label: string;
  x: number;
  y: number;
  status: NodeStatus;
  loadRps: number;
  utilization: number;
  queueDepth: number;
  latencyMs: number;
  serverCount: number;
  pendingServers: number;
  failure: NodeFailureView;
  failureStatus: "active" | "recovering" | null;
  recoveringReadyInSec: number;
  sublabel: string;
}

/** One edge as the diagram sees it. */
export interface EdgeView {
  id: string;
  from: string;
  to: string;
  label: string;
  trafficRps: number;
  latencyMs: number;
  lossRate: number;
  /** No traffic crosses a blocked edge: partitioned, or touching a failed or cut-off node. */
  blocked: boolean;
  partitioned: boolean;
}

/** Everything one diagram render needs. */
export interface DiagramViewModel {
  nodes: NodeView[];
  edges: EdgeView[];
  dbFailed: boolean;
  timeSec: number;
}

/** The line under a node, from its view state. */
function sublabelForView(
  kind: string,
  node: NodeRuntime,
  metrics: PlaygroundMetrics,
  state: PlaygroundState,
): string {
  switch (kind) {
    case "client":
      return `${Math.round(metrics.offeredRps)} req/s offered`;
    case "lb":
      return "Spreads requests";
    case "queue":
      return `${Math.round(state.queueDepth)} waiting`;
    case "server":
      return `${state.serverCount} servers · ${Math.round(metrics.utilization * 100)}% busy`;
    case "db":
      return `${Math.round(metrics.dbLoadRps)} req/s`;
    case "cache":
      return `${Math.round(metrics.cacheHitRate * 100)}% hit rate`;
    default:
      return "";
  }
}

/** Latency a node adds to a request, in milliseconds. */
function latencyForNode(
  topologyNode: Topology["nodes"][number],
  state: PlaygroundState,
  failures: InjectedFailure[],
  timeSec: number,
): number {
  let latency = topologyNode.latencyMs;
  if (topologyNode.type === "database") {
    // Replication lag and slow queries both add real time to a
    // database request; the state carries both numbers.
    latency += state.replicationLagMs + (state.extraDbLatencyMs ?? 0);
  }
  const failure = failureStateForNode(failures, topologyNode.id, timeSec);
  if (failure?.kind === "slow") {
    latency += slowLatencyForNode(failures, topologyNode.id, timeSec);
  }
  return latency;
}

/**
 * Build the view model from live engine numbers. Partitions and
 * injected failures decide which edges are blocked; node
 * runtimes decide health and load.
 */
export function buildViewModel(options: {
  topology: Topology;
  nodes: NodeRuntime[];
  state: PlaygroundState;
  metrics: PlaygroundMetrics;
  partitions?: LinkPartition[];
  failures?: InjectedFailure[];
  timeSec?: number;
}): DiagramViewModel {
  const { topology, nodes, state, metrics } = options;
  const partitions = options.partitions ?? [];
  const failures = options.failures ?? [];
  const timeSec = options.timeSec ?? state.timeSec;
  const runtimesById = new Map(nodes.map((node) => [node.id, node]));
  // Packet loss lives on the open failures, so the edges need the
  // combined chaos effect to show the loss the engine applies.
  const chaosEffects = chaosEffectsForFailures(failures, topology, timeSec);

  const nodeViews: NodeView[] = topology.nodes.map((topologyNode) => {
    const kind = diagramKindFor(topologyNode.type);
    const runtime = runtimesById.get(topologyNode.id);
    const failure = failureStateForNode(failures, topologyNode.id, timeSec);
    const view: NodeView = {
      id: topologyNode.id,
      type: kind,
      label: topologyNode.label,
      x: topologyNode.x,
      y: topologyNode.y,
      status: runtime?.status ?? "healthy",
      loadRps: runtime?.loadRps ?? 0,
      utilization: runtime?.utilization ?? 0,
      queueDepth: runtime?.queueDepth ?? 0,
      latencyMs: latencyForNode(topologyNode, state, failures, timeSec),
      serverCount: runtime?.serverCount ?? 0,
      pendingServers:
        topologyNode.type === "server-pool" ? state.pendingServerCount : 0,
      failure: failure?.kind ?? "none",
      failureStatus: failure?.status ?? null,
      recoveringReadyInSec: runtime?.recoveringReadyInSec ?? 0,
      sublabel: "",
    };
    view.sublabel = runtime
      ? sublabelForView(kind, runtime, metrics, state)
      : "";
    return view;
  });

  const edgeViews: EdgeView[] = topology.edges.map((edge) => {
    const toRuntime = runtimesById.get(edge.to);
    const fromRuntime = runtimesById.get(edge.from);
    const partitioned = isEdgePartitioned(partitions, edge.id, timeSec);
    const toCutOff = isNodePartitionedOff(failures, edge.to, timeSec);
    const fromCutOff = isNodePartitionedOff(failures, edge.from, timeSec);
    const toFailed = toRuntime?.status === "failed";
    const fromFailed = fromRuntime?.status === "failed";
    // A packet-loss failure adds real loss to the edges it
    // touches, so the edge shows the combined loss the engine
    // actually applies, not just the link's own rate.
    const chaosLoss = chaosEffects.linkLoss[edge.id] ?? 0;
    return {
      id: edge.id,
      from: edge.from,
      to: edge.to,
      label: edge.label,
      trafficRps: toRuntime?.loadRps ?? 0,
      latencyMs: edge.latencyMs,
      lossRate: 1 - (1 - edge.lossRate) * (1 - chaosLoss),
      blocked: partitioned || toCutOff || fromCutOff || toFailed || fromFailed,
      partitioned,
    };
  });

  return {
    nodes: nodeViews,
    edges: edgeViews,
    dbFailed: state.dbFailed,
    timeSec,
  };
}

/**
 * Build the view model from a recorded snapshot, for the history
 * scrubber. Snapshots carry no partition or failure records, so
 * an edge is blocked here when its destination node is failed —
 * the same rule the live view applies to a failed node.
 */
export function buildViewModelFromSnapshot(
  snapshot: SimulationSnapshot,
  topology: Topology,
): DiagramViewModel {
  return buildViewModel({
    topology,
    nodes: snapshot.nodes,
    state: snapshot.state,
    metrics: snapshot.metrics,
    partitions: [],
    failures: [],
    timeSec: snapshot.timeSec,
  });
}
