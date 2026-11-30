/*
 * Failure Injector: a failure aimed at any node, not just the
 * database.
 *
 * A failure names a node and a kind. Crash stops the node
 * serving; slow adds latency to requests that pass through it;
 * flaky fails a share of the requests that reach it; partitioned
 * off cuts the node off from its links, so no traffic reaches it.
 * Failures are plain data on the engine — a node id, a kind, a
 * start time — so a run replays exactly: the same failure at the
 * same simulation time does the same damage. The engine applies
 * the effect every tick while the failure is open; healing is the
 * Recovery Manager's job, and a failure being healed (restarting)
 * still has its effect until the restart finishes.
 */

import type { SimNodeType } from "@/lib/engine/topology";

/** The failure kinds the injector offers. */
export type FailureKind =
  | "crash"
  | "slow"
  | "flaky"
  | "partitioned-off"
  | "packet-loss"
  | "slow-queries"
  | "saturated"
  | "burst"
  | "replication-delay"
  | "consumer-failure"
  | "duplication"
  | "delivery-delay"
  | "partial-outage";

/** Plain-language label for a failure kind. */
export function failureKindLabel(kind: FailureKind): string {
  switch (kind) {
    case "crash":
      return "Crash (stops serving)";
    case "slow":
      return "Slow (adds latency)";
    case "flaky":
      return "Flaky (fails some requests)";
    case "partitioned-off":
      return "Partitioned off (no traffic reaches it)";
    case "packet-loss":
      return "Packet loss (drops a share of traffic)";
    case "slow-queries":
      return "Slow queries (database answers slowly)";
    case "saturated":
      return "Saturated (reduced serving capacity)";
    case "burst":
      return "Request burst (extra load)";
    case "replication-delay":
      return "Replication delay (replicas lag behind)";
    case "consumer-failure":
      return "Consumer failure (queue consumers stop)";
    case "duplication":
      return "Message duplication (deliveries repeat)";
    case "delivery-delay":
      return "Delivery delay (messages arrive late)";
    case "partial-outage":
      return "Partial outage (part of the pool is down)";
  }
}

/** Extra latency a slow node adds, in milliseconds. */
export const SLOW_FAILURE_LATENCY_MS = 250;
/** Share of requests a flaky node fails, 0..1. */
export const FLAKY_FAILURE_SHARE = 0.5;

/** One injected failure, live on the engine. */
export interface InjectedFailure {
  /** Monotonic per run, so the timeline can name it. */
  id: number;
  nodeId: string;
  nodeType: SimNodeType;
  kind: FailureKind;
  startedAtSec: number;
  /** "active" while it is doing damage; "recovering" while a restart runs. */
  status: "active" | "recovering";
  /** How the failure is being recovered, once healing starts. */
  recoveryKind: "restart" | "promote" | null;
  /** Simulation time the restart finishes, while recovering. */
  readyAtSec: number | null;
  /** Extra latency in ms, for a slow failure. */
  slowLatencyMs: number;
  /** Share of requests that fail, for a flaky failure. */
  flakyFailShare: number;
  /**
   * How strong the failure is, 0..1. The chaos lab sets this;
   * plain FailurePanel injections use the kind's default.
   */
  severity: number;
  /**
   * The failure's strength in its own unit — milliseconds for
   * slow queries, replication delay, and delivery delay; a share
   * 0..1 for packet loss, duplication, consumer failure, and
   * partial outage; the remaining capacity 0..1 for saturation;
   * a load multiplier for bursts. Zero for the kinds that carry
   * their strength in slowLatencyMs / flakyFailShare instead.
   */
  magnitude: number;
  /**
   * Simulation time the failure ends on its own, or null while it
   * runs until healed or stopped. The engine removes the failure
   * at this time; the chaos lab sets it from the duration.
   */
  endsAtSec: number | null;
  /** The chaos experiment type that created this failure, or null for a plain injection. */
  chaosType: string | null;
  /** Edges this failure partitions; healed when the failure ends. */
  partitionEdgeIds: string[];
}

/** Options for a failure beyond its node, kind, and start time. */
export interface CreateFailureOptions {
  severity?: number;
  magnitude?: number;
  /** Extra latency in ms, for a slow failure; defaults to the standard slow latency. */
  slowLatencyMs?: number;
  /** Seconds the failure lasts before ending on its own; null runs until healed. */
  durationSec?: number | null;
  chaosType?: string | null;
  partitionEdgeIds?: string[];
}

/** Create a failure record for a node at a simulation time. */
export function createFailure(
  id: number,
  nodeId: string,
  nodeType: SimNodeType,
  kind: FailureKind,
  startedAtSec: number,
  options: CreateFailureOptions = {},
): InjectedFailure {
  const severity =
    options.severity ??
    (kind === "crash" || kind === "partitioned-off" ? 1 : 0.5);
  return {
    id,
    nodeId,
    nodeType,
    kind,
    startedAtSec,
    status: "active",
    recoveryKind: null,
    readyAtSec: null,
    slowLatencyMs:
      kind === "slow"
        ? (options.slowLatencyMs ?? SLOW_FAILURE_LATENCY_MS)
        : 0,
    flakyFailShare: kind === "flaky" ? FLAKY_FAILURE_SHARE : 0,
    severity,
    magnitude: options.magnitude ?? 0,
    endsAtSec:
      options.durationSec !== undefined && options.durationSec !== null
        ? startedAtSec + options.durationSec
        : null,
    chaosType: options.chaosType ?? null,
    partitionEdgeIds: options.partitionEdgeIds ?? [],
  };
}

/** True when the failure's duration has run out at this simulation time. */
export function isFailureExpired(
  failure: InjectedFailure,
  timeSec: number,
): boolean {
  return failure.endsAtSec !== null && timeSec >= failure.endsAtSec;
}

/** The failures open on one node at this simulation time, in order. */
export function failuresForNode(
  failures: InjectedFailure[],
  nodeId: string,
  timeSec: number,
): InjectedFailure[] {
  return failures.filter(
    (failure) => failure.nodeId === nodeId && failure.startedAtSec <= timeSec,
  );
}

/** True while the node has an open failure of this kind. */
export function hasFailureKind(
  failures: InjectedFailure[],
  nodeId: string,
  kind: FailureKind,
  timeSec: number,
): boolean {
  return failuresForNode(failures, nodeId, timeSec).some(
    (failure) => failure.kind === kind,
  );
}

/** True while the node is crashed — it serves nothing. */
export function isNodeCrashed(
  failures: InjectedFailure[],
  nodeId: string,
  timeSec: number,
): boolean {
  return hasFailureKind(failures, nodeId, "crash", timeSec);
}

/** True while the node is cut off from its links. */
export function isNodePartitionedOff(
  failures: InjectedFailure[],
  nodeId: string,
  timeSec: number,
): boolean {
  return hasFailureKind(failures, nodeId, "partitioned-off", timeSec);
}

/** Extra latency the node's slow failures add, in milliseconds. */
export function slowLatencyForNode(
  failures: InjectedFailure[],
  nodeId: string,
  timeSec: number,
): number {
  return failuresForNode(failures, nodeId, timeSec)
    .filter((failure) => failure.kind === "slow")
    .reduce((sum, failure) => sum + failure.slowLatencyMs, 0);
}

/** Share of requests the node's flaky failures fail, 0..1. */
export function flakyShareForNode(
  failures: InjectedFailure[],
  nodeId: string,
  timeSec: number,
): number {
  const share = failuresForNode(failures, nodeId, timeSec)
    .filter((failure) => failure.kind === "flaky")
    .reduce((total, failure) => total + failure.flakyFailShare, 0);
  return Math.min(1, share);
}

/**
 * The failure state a node shows in the diagram: the kind that is
 * doing damage, or null when the node is healthy. A recovering
 * node still shows its failure until the restart finishes.
 */
export function failureStateForNode(
  failures: InjectedFailure[],
  nodeId: string,
  timeSec: number,
): { kind: FailureKind; status: "active" | "recovering" } | null {
  const open = failuresForNode(failures, nodeId, timeSec);
  if (open.length === 0) return null;
  const first = open[0]!;
  return { kind: first.kind, status: first.status };
}
