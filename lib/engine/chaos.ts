/*
 * Chaos engineering: the failure catalogue, the experiment record,
 * the before/after comparison, and the experiment report.
 *
 * A chaos experiment is one failure type, one target, a severity,
 * and a duration, run against the live engine. Every type maps to
 * a real engine mechanism — a crash stops a node serving, packet
 * loss drops the matching share of traffic on the request path,
 * slow queries add real milliseconds to database time, saturation
 * leaves less serving capacity, duplication delivers messages
 * twice — never to a label with nothing behind it. The two types
 * the engine cannot measure as real resources (CPU saturation and
 * memory pressure) are modelled as reduced serving capacity, and
 * the UI says so plainly wherever they appear.
 *
 * The comparison and the report are views over the recorded
 * history: snapshots before, during, and after the experiment,
 * averaged per window. Lessons are sentences computed from those
 * numbers, not canned text.
 */

import type { FailureKind, InjectedFailure } from "@/lib/engine/failure";
import type {
  SimulationHistory,
  SimulationSnapshot,
} from "@/lib/engine/history";
import { snapshotAt } from "@/lib/engine/history";
import type { ScenarioId } from "@/lib/engine/model";
import {
  pathEdges,
  type LinkPartition,
} from "@/lib/engine/network";
import type { SimNodeType, Topology } from "@/lib/engine/topology";

/** The failure types the chaos lab offers, in both waves. */
export type ChaosFailureType =
  // Wave 1 — infrastructure
  | "server-crash"
  | "database-crash"
  | "cache-crash"
  | "queue-crash"
  | "load-balancer-crash"
  | "network-disconnect"
  // Wave 1 — performance
  | "high-latency"
  | "packet-loss"
  | "slow-queries"
  | "cpu-saturation"
  | "memory-pressure"
  | "request-burst"
  // Wave 2 — distributed systems
  | "network-partition"
  | "replication-delay"
  | "consumer-failure"
  | "message-duplication"
  | "delivery-delay"
  | "partial-outage";

/** Which wave of the roadmap a type belongs to. */
export type ChaosWave = 1 | 2;

/** The unit a type's magnitude is measured in. */
export type ChaosMagnitudeUnit = "ms" | "share" | "factor" | "scale" | "none";

/** One failure type in the catalogue. */
export interface ChaosFailureTypeDef {
  id: ChaosFailureType;
  label: string;
  description: string;
  wave: ChaosWave;
  group: "Infrastructure" | "Performance" | "Distributed systems";
  /** "node" targets a component; "edge" targets one link. */
  target: "node" | "edge";
  /** Node types this failure may target; empty means any node. */
  nodeTypes: SimNodeType[];
  /**
   * The base failure kind it runs as in the engine, or null when
   * the experiment only partitions an edge and needs no failure
   * record. High latency runs as "slow" — the mechanism is the
   * same, only the magnitude comes from the severity.
   */
  baseKind: FailureKind | null;
  /** Severity control; null when the type is binary and severity has no effect. */
  severity: { label: string; default: number } | null;
  magnitudeUnit: ChaosMagnitudeUnit;
  /** True when the type is a capacity model, not a measured resource (saturation). */
  capacityModel: boolean;
}

/** The full catalogue: all 18 types from the master prompt's §7. */
export const CHAOS_FAILURE_TYPES: ChaosFailureTypeDef[] = [
  {
    id: "server-crash",
    label: "Application server crash",
    description: "The app server pool stops serving, so the queue grows.",
    wave: 1,
    group: "Infrastructure",
    target: "node",
    nodeTypes: ["server-pool"],
    baseKind: "crash",
    severity: null,
    magnitudeUnit: "none",
    capacityModel: false,
  },
  {
    id: "database-crash",
    label: "Database crash",
    description: "The database stops answering, so requests that reach it fail.",
    wave: 1,
    group: "Infrastructure",
    target: "node",
    nodeTypes: ["database"],
    baseKind: "crash",
    severity: null,
    magnitudeUnit: "none",
    capacityModel: false,
  },
  {
    id: "cache-crash",
    label: "Cache crash",
    description: "The cache stops answering, so every read falls through to the database.",
    wave: 1,
    group: "Infrastructure",
    target: "node",
    nodeTypes: ["cache"],
    baseKind: "crash",
    severity: null,
    magnitudeUnit: "none",
    capacityModel: false,
  },
  {
    id: "queue-crash",
    label: "Queue crash",
    description: "The queue stops handing out work, so nothing is served.",
    wave: 1,
    group: "Infrastructure",
    target: "node",
    nodeTypes: ["queue"],
    baseKind: "crash",
    severity: null,
    magnitudeUnit: "none",
    capacityModel: false,
  },
  {
    id: "load-balancer-crash",
    label: "Load balancer crash",
    description: "Requests stop at the door, before they reach the queue.",
    wave: 1,
    group: "Infrastructure",
    target: "node",
    nodeTypes: ["load-balancer"],
    baseKind: "crash",
    severity: null,
    magnitudeUnit: "none",
    capacityModel: false,
  },
  {
    id: "network-disconnect",
    label: "Network disconnect",
    description: "A node is cut off from its links: it stays up, but no traffic reaches it.",
    wave: 1,
    group: "Infrastructure",
    target: "node",
    nodeTypes: [],
    baseKind: "partitioned-off",
    severity: null,
    magnitudeUnit: "none",
    capacityModel: false,
  },
  {
    id: "high-latency",
    label: "High latency",
    description: "Requests passing through the node take much longer.",
    wave: 1,
    group: "Performance",
    target: "node",
    nodeTypes: [],
    baseKind: "slow",
    severity: { label: "Extra latency", default: 0.5 },
    magnitudeUnit: "ms",
    capacityModel: false,
  },
  {
    id: "packet-loss",
    label: "Packet loss",
    description: "A share of the traffic on the node's links is dropped.",
    wave: 1,
    group: "Performance",
    target: "node",
    nodeTypes: ["client", "load-balancer", "queue", "server-pool"],
    baseKind: "packet-loss",
    severity: { label: "Loss share", default: 0.5 },
    magnitudeUnit: "share",
    capacityModel: false,
  },
  {
    id: "slow-queries",
    label: "Slow database queries",
    description: "Every database query takes longer, so database-bound requests slow down.",
    wave: 1,
    group: "Performance",
    target: "node",
    nodeTypes: ["database"],
    baseKind: "slow-queries",
    severity: { label: "Extra query time", default: 0.5 },
    magnitudeUnit: "ms",
    capacityModel: false,
  },
  {
    id: "cpu-saturation",
    label: "CPU saturation",
    description: "The server pool has less capacity to serve with.",
    wave: 1,
    group: "Performance",
    target: "node",
    nodeTypes: ["server-pool"],
    baseKind: "saturated",
    severity: { label: "Saturation", default: 0.5 },
    magnitudeUnit: "scale",
    capacityModel: true,
  },
  {
    id: "memory-pressure",
    label: "Memory pressure",
    description: "The server pool has less capacity to serve with.",
    wave: 1,
    group: "Performance",
    target: "node",
    nodeTypes: ["server-pool"],
    baseKind: "saturated",
    severity: { label: "Pressure", default: 0.5 },
    magnitudeUnit: "scale",
    capacityModel: true,
  },
  {
    id: "request-burst",
    label: "Request burst",
    description: "A burst of extra load arrives from the users.",
    wave: 1,
    group: "Performance",
    target: "node",
    nodeTypes: ["client"],
    baseKind: "burst",
    severity: { label: "Burst size", default: 0.5 },
    magnitudeUnit: "factor",
    capacityModel: false,
  },
  {
    id: "network-partition",
    label: "Network partition",
    description: "One link stops carrying traffic, splitting the system in two.",
    wave: 2,
    group: "Distributed systems",
    target: "edge",
    nodeTypes: [],
    baseKind: null,
    severity: null,
    magnitudeUnit: "none",
    capacityModel: false,
  },
  {
    id: "replication-delay",
    label: "Replication delay",
    description: "Writes take longer to reach the replicas, so reads go stale.",
    wave: 2,
    group: "Distributed systems",
    target: "node",
    nodeTypes: ["database"],
    baseKind: "replication-delay",
    severity: { label: "Extra lag", default: 0.5 },
    magnitudeUnit: "ms",
    capacityModel: false,
  },
  {
    id: "consumer-failure",
    label: "Consumer failure",
    description: "Queue consumers stop, so the queue stops draining.",
    wave: 2,
    group: "Distributed systems",
    target: "node",
    nodeTypes: ["queue"],
    baseKind: "consumer-failure",
    severity: { label: "Consumers down", default: 1 },
    magnitudeUnit: "share",
    capacityModel: false,
  },
  {
    id: "message-duplication",
    label: "Message duplication",
    description: "A share of messages is delivered twice, so served work rises above the offered load.",
    wave: 2,
    group: "Distributed systems",
    target: "node",
    nodeTypes: ["queue"],
    baseKind: "duplication",
    severity: { label: "Duplicated share", default: 0.5 },
    magnitudeUnit: "share",
    capacityModel: false,
  },
  {
    id: "delivery-delay",
    label: "Message delivery delay",
    description: "Messages take longer to travel through the queue.",
    wave: 2,
    group: "Distributed systems",
    target: "node",
    nodeTypes: ["queue"],
    baseKind: "delivery-delay",
    severity: { label: "Extra delay", default: 0.5 },
    magnitudeUnit: "ms",
    capacityModel: false,
  },
  {
    id: "partial-outage",
    label: "Partial outage",
    description: "Only part of the server pool goes down — the rest keeps serving.",
    wave: 2,
    group: "Distributed systems",
    target: "node",
    nodeTypes: ["server-pool"],
    baseKind: "partial-outage",
    severity: { label: "Share of the pool down", default: 0.5 },
    magnitudeUnit: "share",
    capacityModel: false,
  },
];

/** The catalogue entry for a type, or undefined for an unknown id. */
export function chaosTypeDef(type: ChaosFailureType): ChaosFailureTypeDef | undefined {
  return CHAOS_FAILURE_TYPES.find((item) => item.id === type);
}

/** True when the id names a chaos failure type. */
export function isChaosFailureType(value: string): value is ChaosFailureType {
  return CHAOS_FAILURE_TYPES.some((item) => item.id === value);
}

/**
 * The magnitude a severity produces, in the type's own unit, plus
 * a plain summary for the UI. Severity is clamped to 0..1.
 */
export function magnitudeFor(
  type: ChaosFailureType,
  severity: number,
): { value: number; summary: string } {
  const s = Math.min(1, Math.max(0, severity));
  switch (type) {
    case "high-latency": {
      const value = Math.round(50 + 450 * s);
      return { value, summary: `+${value} ms latency` };
    }
    case "packet-loss": {
      const value = 0.5 * s;
      return { value, summary: `${Math.round(value * 100)}% of traffic lost` };
    }
    case "slow-queries": {
      const value = Math.round(20 + 480 * s);
      return { value, summary: `+${value} ms per database query` };
    }
    case "cpu-saturation": {
      const value = 1 - 0.8 * s;
      return {
        value,
        summary: `capacity down to ${Math.round(value * 100)}%`,
      };
    }
    case "memory-pressure": {
      const value = 1 - 0.6 * s;
      return {
        value,
        summary: `capacity down to ${Math.round(value * 100)}%`,
      };
    }
    case "request-burst": {
      const value = 1 + 3 * s;
      return { value, summary: `${value.toFixed(1)}x offered load` };
    }
    case "replication-delay": {
      const value = Math.round(100 + 900 * s);
      return { value, summary: `+${value} ms replication lag` };
    }
    case "consumer-failure": {
      return {
        value: s,
        summary: `${Math.round(s * 100)}% of consumers down`,
      };
    }
    case "message-duplication": {
      return {
        value: s,
        summary: `${Math.round(s * 100)}% of messages delivered twice`,
      };
    }
    case "delivery-delay": {
      const value = Math.round(500 * s);
      return { value, summary: `+${value} ms delivery delay` };
    }
    case "partial-outage": {
      return {
        value: s,
        summary: `${Math.round(s * 100)}% of the pool down`,
      };
    }
    default:
      return { value: 0, summary: "stops serving" };
  }
}

/** The edges incident to a node, in definition order. */
export function incidentEdges(topology: Topology, nodeId: string): string[] {
  return topology.edges
    .filter((edge) => edge.from === nodeId || edge.to === nodeId)
    .map((edge) => edge.id);
}

/** The node ids on the request path (client to server pool), in travel order. */
export function requestPathNodeIds(topology: Topology): string[] {
  const client = topology.nodes.find((node) => node.type === "client");
  const pool = topology.nodes.find((node) => node.type === "server-pool");
  if (!client || !pool) return [];
  const edges = pathEdges(topology, client.id, pool.id);
  const ids = [client.id];
  for (const edge of edges) ids.push(edge.to);
  return ids;
}

/**
 * What the open chaos failures do to the engine this tick. Crash,
 * slow, flaky, and partitioned-off keep their existing paths in
 * the runtime; this struct carries only the effects the new kinds
 * add. Every field is a plain function of the open failures, so
 * the same failures at the same time always give the same effect.
 */
export interface ChaosEffects {
  /** Extra loss per edge id, from packet-loss failures. */
  linkLoss: Record<string, number>;
  /** Extra database latency in ms, from slow-query failures. */
  dbLatencyMs: number;
  /** Extra replication lag in ms, from replication-delay failures. */
  replicationLagMs: number;
  /** Serving capacity left as a share 0..1, from saturation failures. */
  capacityScale: number;
  /** Offered-load multiplier, from burst failures. */
  burstFactor: number;
  /** Consumer capacity left as a share 0..1, from consumer failures. */
  consumerScale: number;
  /** Share of served messages delivered twice, from duplication failures. */
  duplicateShare: number;
  /** Extra queue delay in ms, from delivery-delay failures. */
  deliveryDelayMs: number;
  /** Share of the server pool down, from partial-outage failures. */
  poolOutageShare: number;
}

/** No chaos effect: the engine behaves as if no failure were open. */
export function emptyChaosEffects(): ChaosEffects {
  return {
    linkLoss: {},
    dbLatencyMs: 0,
    replicationLagMs: 0,
    capacityScale: 1,
    burstFactor: 1,
    consumerScale: 1,
    duplicateShare: 0,
    deliveryDelayMs: 0,
    poolOutageShare: 0,
  };
}

/**
 * The combined effect of the open failures at this simulation
 * time. Shares combine the way independent chances do (one minus
 * the product of what each lets through); latencies add; capacity
 * scales multiply. A failure that has ended is gone from the
 * list, so its effect ends with it.
 */
export function chaosEffectsForFailures(
  failures: InjectedFailure[],
  topology: Topology,
  timeSec: number,
): ChaosEffects {
  const effects = emptyChaosEffects();
  const open = failures.filter(
    (failure) => failure.startedAtSec <= timeSec,
  );
  // Packet loss applies to the edges the target node has on the
  // request path: those are the links the engine actually drops
  // traffic on, so the loss the learner sees is the loss the
  // engine applied.
  const requestPath = pathEdges(
    topology,
    topology.nodes.find((node) => node.type === "client")?.id ?? "",
    topology.nodes.find((node) => node.type === "server-pool")?.id ?? "",
  );
  for (const failure of open) {
    switch (failure.kind) {
      case "packet-loss": {
        const share = Math.min(1, Math.max(0, failure.magnitude));
        for (const edge of requestPath) {
          if (edge.from !== failure.nodeId && edge.to !== failure.nodeId) {
            continue;
          }
          const kept = (1 - (effects.linkLoss[edge.id] ?? 0)) * (1 - share);
          effects.linkLoss[edge.id] = 1 - kept;
        }
        break;
      }
      case "slow-queries":
        effects.dbLatencyMs += Math.max(0, failure.magnitude);
        break;
      case "saturated":
        effects.capacityScale *= Math.min(
          1,
          Math.max(0, failure.magnitude),
        );
        break;
      case "burst":
        effects.burstFactor *= Math.max(0, failure.magnitude);
        break;
      case "replication-delay":
        effects.replicationLagMs += Math.max(0, failure.magnitude);
        break;
      case "consumer-failure":
        effects.consumerScale *= 1 - Math.min(1, Math.max(0, failure.magnitude));
        break;
      case "duplication": {
        const kept = (1 - effects.duplicateShare) * (1 - Math.min(1, Math.max(0, failure.magnitude)));
        effects.duplicateShare = 1 - kept;
        break;
      }
      case "delivery-delay":
        effects.deliveryDelayMs += Math.max(0, failure.magnitude);
        break;
      case "partial-outage": {
        const kept = (1 - effects.poolOutageShare) * (1 - Math.min(1, Math.max(0, failure.magnitude)));
        effects.poolOutageShare = 1 - kept;
        break;
      }
      default:
        // Crash, slow, flaky, and partitioned-off run through
        // their existing engine paths, not through this struct.
        break;
    }
  }
  return effects;
}

/** How many servers a partial outage takes down, in whole servers. */
export function poolDownServers(
  effects: ChaosEffects,
  serverCount: number,
): number {
  return Math.round(Math.max(0, serverCount) * effects.poolOutageShare);
}

/** The architecture the experiment started from, for the report. */
export interface InitialArchitecture {
  scenario: ScenarioId;
  seed: number;
  offeredRps: number;
  serverCount: number;
  replicaCount: number;
  nodes: { id: string; label: string; type: SimNodeType }[];
}

/** One chaos experiment, live or finished. */
export interface ChaosExperiment {
  id: number;
  type: ChaosFailureType;
  targetNodeId: string | null;
  targetEdgeId: string | null;
  targetLabel: string;
  severity: number;
  /** Seconds the failure lasts; null runs until stopped by hand. */
  durationSec: number | null;
  startedAtSec: number;
  /** When the duration runs out, or null while it runs until stopped. */
  endsAtSec: number | null;
  /** When the experiment actually ended, or null while it runs. */
  endedAtSec: number | null;
  status: "running" | "ended" | "stopped";
  /** The injected failure's id, or null when the experiment only partitions an edge. */
  failureId: number | null;
  /** Edges this experiment partitions; healed when it ends. */
  partitionEdgeIds: string[];
  effectSummary: string;
  baselineTimeSec: number;
  baseline: WindowAverages;
  initialArchitecture: InitialArchitecture;
  /** True once the error rate rose clearly above the baseline during the experiment. */
  sawDegradation: boolean;
  /** When the error rate returned to its baseline range, or null while it has not. */
  recoveredAtSec: number | null;
  /** Recovery mechanisms that ran during the experiment, in plain words. */
  recoveryMechanisms: string[];
}

/** The input for starting an experiment: what the learner picked. */
export interface ChaosExperimentInput {
  type: ChaosFailureType;
  targetNodeId: string | null;
  targetEdgeId: string | null;
  severity: number;
  durationSec: number | null;
}

/** Create an experiment record for a run that is about to start it. */
export function createExperiment(
  id: number,
  input: ChaosExperimentInput,
  startedAtSec: number,
  targetLabel: string,
  effectSummary: string,
  baseline: WindowAverages,
  initialArchitecture: InitialArchitecture,
  failureId: number | null,
  partitionEdgeIds: string[],
): ChaosExperiment {
  return {
    id,
    type: input.type,
    targetNodeId: input.targetNodeId,
    targetEdgeId: input.targetEdgeId,
    targetLabel,
    severity: input.severity,
    durationSec: input.durationSec,
    startedAtSec,
    endsAtSec:
      input.durationSec !== null ? startedAtSec + input.durationSec : null,
    endedAtSec: null,
    status: "running",
    failureId,
    partitionEdgeIds,
    effectSummary,
    baselineTimeSec: startedAtSec,
    baseline,
    initialArchitecture,
    sawDegradation: false,
    recoveredAtSec: null,
    recoveryMechanisms: [],
  };
}

/** Seconds until a running experiment ends on its own, or null when it runs until stopped. */
export function experimentTimeRemaining(
  experiment: ChaosExperiment,
  nowSec: number,
): number | null {
  if (experiment.endsAtSec === null) return null;
  return Math.max(0, experiment.endsAtSec - nowSec);
}

/** The average metrics over a set of snapshots, or null when there are none. */
export interface WindowAverages {
  fromSec: number;
  toSec: number;
  sampleCount: number;
  errorRate: number;
  latencyMs: number;
  throughputRps: number;
  queueDepth: number;
  offeredRps: number;
  /** Average load per node id, in requests per second. */
  perNodeLoad: Record<string, number>;
}

/** Averages with no samples yet: zeros, labelled by the window they cover. */
export function emptyWindowAverages(fromSec: number, toSec: number): WindowAverages {
  return {
    fromSec,
    toSec,
    sampleCount: 0,
    errorRate: 0,
    latencyMs: 0,
    throughputRps: 0,
    queueDepth: 0,
    offeredRps: 0,
    perNodeLoad: {},
  };
}

/** Average a set of snapshots: each snapshot is one simulated second, so the mean is the plain mean. */
export function averageSnapshots(
  snapshots: SimulationSnapshot[],
): WindowAverages | null {
  if (snapshots.length === 0) return null;
  const first = snapshots[0]!;
  const last = snapshots[snapshots.length - 1]!;
  const totals = snapshots.reduce(
    (sum, snapshot) => ({
      errorRate: sum.errorRate + snapshot.metrics.errorRate,
      latencyMs: sum.latencyMs + snapshot.metrics.latencyMs,
      throughputRps: sum.throughputRps + snapshot.metrics.throughputRps,
      queueDepth: sum.queueDepth + snapshot.metrics.queueDepth,
      offeredRps: sum.offeredRps + snapshot.metrics.offeredRps,
    }),
    { errorRate: 0, latencyMs: 0, throughputRps: 0, queueDepth: 0, offeredRps: 0 },
  );
  const perNodeLoad: Record<string, number> = {};
  for (const snapshot of snapshots) {
    for (const node of snapshot.nodes) {
      perNodeLoad[node.id] = (perNodeLoad[node.id] ?? 0) + node.loadRps;
    }
  }
  for (const nodeId of Object.keys(perNodeLoad)) {
    perNodeLoad[nodeId] = (perNodeLoad[nodeId] ?? 0) / snapshots.length;
  }
  const count = snapshots.length;
  return {
    fromSec: first.timeSec,
    toSec: last.timeSec,
    sampleCount: count,
    errorRate: totals.errorRate / count,
    latencyMs: totals.latencyMs / count,
    throughputRps: totals.throughputRps / count,
    queueDepth: totals.queueDepth / count,
    offeredRps: totals.offeredRps / count,
    perNodeLoad,
  };
}

/** The before / during / after windows for one experiment, read from the recorded snapshots. */
export interface ExperimentComparison {
  before: WindowAverages | null;
  during: WindowAverages | null;
  after: WindowAverages | null;
}

/**
 * Split the recorded run into the three windows around an
 * experiment. "Before" is everything recorded before it started;
 * "during" is the experiment itself; "after" is everything since
 * it ended — null while the experiment still runs, so the column
 * stays honestly empty instead of guessing.
 */
export function compareExperimentWindows(
  history: SimulationHistory,
  experiment: ChaosExperiment,
): ExperimentComparison {
  const snapshots = history.snapshots;
  const endSec = experiment.endedAtSec ?? Number.POSITIVE_INFINITY;
  return {
    before: averageSnapshots(
      snapshots.filter((snapshot) => snapshot.timeSec < experiment.startedAtSec),
    ),
    during: averageSnapshots(
      snapshots.filter(
        (snapshot) =>
          snapshot.timeSec >= experiment.startedAtSec &&
          snapshot.timeSec < endSec,
      ),
    ),
    after:
      experiment.endedAtSec === null
        ? null
        : averageSnapshots(
            snapshots.filter(
              (snapshot) => snapshot.timeSec >= experiment.endedAtSec!,
            ),
          ),
  };
}

/**
 * The components an experiment affects: the target, plus
 * everything downstream of it along the graph — a database
 * failure affects the servers that read from it, a load balancer
 * failure affects everything behind it. For an edge target, both
 * ends of the link plus everything downstream of its far end.
 */
export function affectedNodeIds(
  topology: Topology,
  experiment: ChaosExperiment,
): string[] {
  const seen = new Set<string>();
  const visit = (nodeId: string) => {
    if (seen.has(nodeId)) return;
    seen.add(nodeId);
    for (const edge of topology.edges) {
      if (edge.from === nodeId) visit(edge.to);
    }
  };
  if (experiment.targetNodeId !== null) {
    visit(experiment.targetNodeId);
  } else if (experiment.targetEdgeId !== null) {
    const edge = topology.edges.find((item) => item.id === experiment.targetEdgeId);
    if (edge) {
      seen.add(edge.from);
      visit(edge.to);
    }
  }
  return topology.nodes
    .filter((node) => seen.has(node.id))
    .map((node) => node.id);
}

/** One number to one decimal place, for report sentences. */
function oneDecimal(value: number): string {
  return value.toFixed(1);
}

/** A latency in whole milliseconds, for report sentences. */
function wholeMs(value: number): string {
  return String(Math.round(value));
}

/** The experiment report: every number computed from the recorded run. */
export interface ChaosExperimentReport {
  type: ChaosFailureType;
  typeLabel: string;
  targetLabel: string;
  effectSummary: string;
  severity: number;
  durationSec: number | null;
  startedAtSec: number;
  endedAtSec: number | null;
  status: ChaosExperiment["status"];
  initialArchitecture: InitialArchitecture;
  affectedComponents: string[];
  requestsImpacted: number;
  requestsOfferedDuring: number;
  errorRate: { before: number | null; during: number | null; after: number | null };
  latency: { before: number | null; during: number | null; after: number | null };
  throughput: { before: number | null; during: number | null; after: number | null };
  queueDepth: { before: number | null; during: number | null; after: number | null };
  /** Seconds from the failure ending until the error rate returned to baseline; null when it has not. */
  recoveryTimeSec: number | null;
  /** True when the error rate recovered while the failure was still active. */
  recoveredWhileActive: boolean;
  recoveryNote: string;
  recoveryMechanisms: string[];
  /** Lessons computed from the recorded numbers, not canned text. */
  lessons: string[];
}

/**
 * Build the report for an experiment from the recorded history.
 * Requests impacted are the failed requests between the snapshot
 * just before the experiment and the snapshot at its end (or the
 * latest snapshot while it still runs). Recovery time is measured
 * from when the failure ended — or from when it started, when the
 * system recovered while it was still active.
 */
export function buildExperimentReport(
  experiment: ChaosExperiment,
  history: SimulationHistory,
  topology: Topology,
): ChaosExperimentReport {
  const def = chaosTypeDef(experiment.type);
  const comparison = compareExperimentWindows(history, experiment);
  const startSnap = snapshotAt(history, experiment.startedAtSec);
  const endSnap = snapshotAt(
    history,
    experiment.endedAtSec ?? Number.POSITIVE_INFINITY,
  );
  const failedBefore = startSnap?.state.failedTotal ?? 0;
  const failedAfter = endSnap?.state.failedTotal ?? 0;
  const requestsImpacted = Math.max(0, Math.round(failedAfter - failedBefore));
  const duringSnapshots = history.snapshots.filter(
    (snapshot) =>
      snapshot.timeSec >= experiment.startedAtSec &&
      (experiment.endedAtSec === null ||
        snapshot.timeSec < experiment.endedAtSec),
  );
  const requestsOfferedDuring = Math.round(
    duringSnapshots.reduce(
      (sum, snapshot) => sum + snapshot.metrics.offeredRps,
      0,
    ),
  );

  const recoveredWhileActive =
    experiment.recoveredAtSec !== null &&
    (experiment.endedAtSec === null ||
      experiment.recoveredAtSec < experiment.endedAtSec);
  const recoveryTimeSec =
    experiment.recoveredAtSec === null
      ? null
      : recoveredWhileActive
        ? experiment.recoveredAtSec - experiment.startedAtSec
        : experiment.recoveredAtSec - (experiment.endedAtSec ?? experiment.recoveredAtSec);
  let recoveryNote: string;
  if (experiment.recoveredAtSec !== null && recoveredWhileActive) {
    recoveryNote = `The error rate returned to its baseline ${oneDecimal(recoveryTimeSec ?? 0)}s after the failure started, while it was still active — the system compensated on its own.`;
  } else if (experiment.recoveredAtSec !== null) {
    recoveryNote = `The error rate returned to its baseline ${oneDecimal(recoveryTimeSec ?? 0)}s after the failure ended.`;
  } else if (experiment.status === "running") {
    recoveryNote = "The error rate has not returned to its baseline yet — the experiment is still running.";
  } else {
    recoveryNote = "The error rate had not returned to its baseline by the end of the recorded run.";
  }
  if (experiment.recoveryMechanisms.length > 0) {
    recoveryNote += ` Recovery mechanisms that ran: ${experiment.recoveryMechanisms.join("; ")}.`;
  } else if (experiment.status === "ended") {
    recoveryNote += " No restart, replica promotion, or scale-out ran — the failure ended when its duration elapsed.";
  } else if (experiment.status === "stopped") {
    recoveryNote += " No restart, replica promotion, or scale-out ran — the experiment was stopped by hand.";
  }

  const affectedIds = affectedNodeIds(topology, experiment);
  const affectedComponents = topology.nodes
    .filter((node) => affectedIds.includes(node.id))
    .map((node) => node.label);

  const before = comparison.before;
  const during = comparison.during;
  const after = comparison.after;
  const lessons: string[] = [];
  if (before !== null && during !== null) {
    const latencyChange = during.latencyMs - before.latencyMs;
    if (latencyChange > 20) {
      lessons.push(
        `Latency rose from ${wholeMs(before.latencyMs)} ms to ${wholeMs(during.latencyMs)} ms (+${wholeMs(latencyChange)} ms) while ${def?.label ?? experiment.type} was active on ${experiment.targetLabel}.`,
      );
    } else if (latencyChange < -20) {
      lessons.push(
        `Latency fell from ${wholeMs(before.latencyMs)} ms to ${wholeMs(during.latencyMs)} ms while ${def?.label ?? experiment.type} was active on ${experiment.targetLabel} — the failure took load off the system instead of slowing it.`,
      );
    } else {
      lessons.push(
        `Latency barely moved (from ${wholeMs(before.latencyMs)} ms to ${wholeMs(during.latencyMs)} ms) while ${def?.label ?? experiment.type} was active — the system absorbed this failure without slowing requests.`,
      );
    }
    const errorChange = (during.errorRate - before.errorRate) * 100;
    if (errorChange > 2) {
      lessons.push(
        `The error rate rose from ${oneDecimal(before.errorRate * 100)}% to ${oneDecimal(during.errorRate * 100)}% — about ${Math.round(errorChange)} of every 100 requests failed during the experiment, ${requestsImpacted} failed requests in total.`,
      );
    } else if (requestsImpacted > 0) {
      lessons.push(
        `${requestsImpacted} requests failed during the experiment, but the average error rate stayed near its baseline (${oneDecimal(during.errorRate * 100)}% during, ${oneDecimal(before.errorRate * 100)}% before) — the failures were brief against the run.`,
      );
    } else {
      lessons.push(
        `No requests failed during the experiment: the error rate stayed at ${oneDecimal(during.errorRate * 100)}% against a baseline of ${oneDecimal(before.errorRate * 100)}%.`,
      );
    }
    const queueChange = during.queueDepth - before.queueDepth;
    if (queueChange > 20) {
      lessons.push(
        `The queue absorbed the failure, growing from ${Math.round(before.queueDepth)} to ${Math.round(during.queueDepth)} waiting requests${requestsImpacted > 0 ? ` before ${requestsImpacted} requests were dropped or failed` : " without dropping any"}.`,
      );
    }
    if (experiment.type === "message-duplication" && during.throughputRps > before.throughputRps + 10) {
      lessons.push(
        `Duplicate deliveries raised served throughput above the offered load: ${Math.round(during.throughputRps)} req/s served against about ${Math.round(during.offeredRps)} req/s offered.`,
      );
    }
    if (experiment.type === "partial-outage") {
      const down = Math.round(
        experiment.initialArchitecture.serverCount *
          magnitudeFor(experiment.type, experiment.severity).value,
      );
      lessons.push(
        `Only part of the pool was down: ${down} of ${experiment.initialArchitecture.serverCount} servers stopped serving, and the remaining servers kept taking requests.`,
      );
    }
    if (def?.capacityModel) {
      lessons.push(
        `Capacity fell to about ${Math.round(magnitudeFor(experiment.type, experiment.severity).value * 100)}% of normal while the pool was saturated — modelled as reduced serving capacity, not measured CPU or memory.`,
      );
    }
    if (experiment.recoveredAtSec !== null) {
      lessons.push(
        `The system recovered ${recoveredWhileActive ? "while the failure was still active" : `${oneDecimal(recoveryTimeSec ?? 0)}s after the failure ended}`}.`,
      );
    } else if (experiment.status !== "running") {
      lessons.push(
        "The system had not recovered by the end of the recorded run — check whether the architecture has a healthy replica, a spare server, or autoscaling headroom to recover with.",
      );
    }
  } else {
    lessons.push(
      "Not enough of the run was recorded yet to compare before and during — let the run continue for a few seconds and open the report again.",
    );
  }

  return {
    type: experiment.type,
    typeLabel: def?.label ?? experiment.type,
    targetLabel: experiment.targetLabel,
    effectSummary: experiment.effectSummary,
    severity: experiment.severity,
    durationSec: experiment.durationSec,
    startedAtSec: experiment.startedAtSec,
    endedAtSec: experiment.endedAtSec,
    status: experiment.status,
    initialArchitecture: experiment.initialArchitecture,
    affectedComponents,
    requestsImpacted,
    requestsOfferedDuring,
    errorRate: {
      before: before?.errorRate ?? null,
      during: during?.errorRate ?? null,
      after: after?.errorRate ?? null,
    },
    latency: {
      before: before?.latencyMs ?? null,
      during: during?.latencyMs ?? null,
      after: after?.latencyMs ?? null,
    },
    throughput: {
      before: before?.throughputRps ?? null,
      during: during?.throughputRps ?? null,
      after: after?.throughputRps ?? null,
    },
    queueDepth: {
      before: before?.queueDepth ?? null,
      during: during?.queueDepth ?? null,
      after: after?.queueDepth ?? null,
    },
    recoveryTimeSec,
    recoveredWhileActive,
    recoveryNote,
    recoveryMechanisms: [...experiment.recoveryMechanisms],
    lessons,
  };
}

/**
 * The report as a JSON document: the report itself plus the
 * snapshots and events the experiment covers, so the numbers can
 * be checked against the record. Only what the run recorded is
 * in it — nothing invented.
 */
export function exportExperimentReport(
  report: ChaosExperimentReport,
  history: SimulationHistory,
  experiment: ChaosExperiment,
): string {
  const endSec = experiment.endedAtSec ?? Number.POSITIVE_INFINITY;
  return JSON.stringify(
    {
      format: "system-design-studio-chaos-experiment",
      version: 1,
      report,
      snapshots: history.snapshots.filter(
        (snapshot) =>
          snapshot.timeSec >= experiment.startedAtSec &&
          snapshot.timeSec < endSec,
      ),
      events: history.events.filter(
        (event) =>
          event.timeSec >= experiment.startedAtSec &&
          event.timeSec < endSec,
      ),
    },
    null,
    2,
  );
}

/**
 * Validate saved experiments the way the run persistence does: a
 * bad entry is dropped, never allowed to break the run. Used when
 * a saved run comes back from sessionStorage.
 */
export function parseChaosExperiments(value: unknown): ChaosExperiment[] {
  if (!Array.isArray(value)) return [];
  const experiments: ChaosExperiment[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.id !== "number" || !Number.isFinite(record.id)) continue;
    if (typeof record.type !== "string" || !isChaosFailureType(record.type)) continue;
    if (
      record.status !== "running" &&
      record.status !== "ended" &&
      record.status !== "stopped"
    ) {
      continue;
    }
    const startedAtSec =
      typeof record.startedAtSec === "number" && Number.isFinite(record.startedAtSec)
        ? record.startedAtSec
        : 0;
    const baseline =
      typeof record.baseline === "object" && record.baseline !== null
        ? (record.baseline as WindowAverages)
        : emptyWindowAverages(startedAtSec, startedAtSec);
    const architecture =
      typeof record.initialArchitecture === "object" &&
      record.initialArchitecture !== null
        ? (record.initialArchitecture as InitialArchitecture)
        : {
            scenario: "baseline" as ScenarioId,
            seed: 1,
            offeredRps: 0,
            serverCount: 0,
            replicaCount: 0,
            nodes: [],
          };
    experiments.push({
      id: record.id,
      type: record.type,
      targetNodeId: typeof record.targetNodeId === "string" ? record.targetNodeId : null,
      targetEdgeId: typeof record.targetEdgeId === "string" ? record.targetEdgeId : null,
      targetLabel: typeof record.targetLabel === "string" ? record.targetLabel : record.type,
      severity:
        typeof record.severity === "number" && Number.isFinite(record.severity)
          ? record.severity
          : 0.5,
      durationSec:
        typeof record.durationSec === "number" && Number.isFinite(record.durationSec)
          ? record.durationSec
          : null,
      startedAtSec,
      endsAtSec:
        typeof record.endsAtSec === "number" && Number.isFinite(record.endsAtSec)
          ? record.endsAtSec
          : null,
      endedAtSec:
        typeof record.endedAtSec === "number" && Number.isFinite(record.endedAtSec)
          ? record.endedAtSec
          : null,
      status: record.status,
      failureId:
        typeof record.failureId === "number" && Number.isFinite(record.failureId)
          ? record.failureId
          : null,
      partitionEdgeIds: Array.isArray(record.partitionEdgeIds)
        ? record.partitionEdgeIds.filter((id): id is string => typeof id === "string")
        : [],
      effectSummary:
        typeof record.effectSummary === "string" ? record.effectSummary : "",
      baselineTimeSec:
        typeof record.baselineTimeSec === "number" &&
        Number.isFinite(record.baselineTimeSec)
          ? record.baselineTimeSec
          : startedAtSec,
      baseline,
      initialArchitecture: architecture,
      sawDegradation: record.sawDegradation === true,
      recoveredAtSec:
        typeof record.recoveredAtSec === "number" &&
        Number.isFinite(record.recoveredAtSec)
          ? record.recoveredAtSec
          : null,
      recoveryMechanisms: Array.isArray(record.recoveryMechanisms)
        ? record.recoveryMechanisms.filter(
            (entry): entry is string => typeof entry === "string",
          )
        : [],
    });
  }
  return experiments;
}

/** True while a link partition is still open at this simulation time. */
export function isChaosPartitionOpen(
  partitions: LinkPartition[],
  edgeId: string,
  timeSec: number,
): boolean {
  return partitions.some(
    (partition) =>
      partition.edgeId === edgeId &&
      timeSec >= partition.startedAtSec &&
      (partition.healedAtSec === null || timeSec < partition.healedAtSec),
  );
}
