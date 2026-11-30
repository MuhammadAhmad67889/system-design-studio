/*
 * Recovery Manager: how a failed node comes back, and why it
 * sometimes cannot.
 *
 * Two recoveries exist. A restart takes a real delay: the node
 * stays down while the restart runs and only serves again once
 * the delay has elapsed — healing is a transition, not an instant
 * reset. A replica promotion moves the database primary's role to
 * a replica: writes go to the promoted replica from then on, and
 * the failed primary stops being the database's single point of
 * failure for writes.
 *
 * When recovery cannot happen, the manager says why in words
 * tied to the actual state — how many servers are left, whether
 * autoscaling can add one, how many replicas exist — never a
 * generic message. The manager is pure: it reads state and
 * returns records and sentences, it never touches the engine.
 */

import type { InjectedFailure } from "@/lib/engine/failure";

/** Seconds a restart takes before the node serves again. */
export const RESTART_DELAY_SEC = 5;

/** What can be done about one failure right now. */
export interface RecoveryOption {
  /** Restart the node (takes the restart delay). Always offered. */
  restart: { delaySec: number };
  /** Promote a replica (database only, needs a healthy replica). */
  promote: { replicaIndex: number } | null;
}

/** Start a restart: the failure keeps doing damage until readyAtSec. */
export function startRestart(
  failure: InjectedFailure,
  nowSec: number,
  delaySec: number = RESTART_DELAY_SEC,
): InjectedFailure {
  return {
    ...failure,
    status: "recovering",
    recoveryKind: "restart",
    readyAtSec: nowSec + delaySec,
  };
}

/** The recovery options for a failure, from the live state. */
export function recoveryOptionsFor(
  failure: InjectedFailure,
  replicaCount: number,
): RecoveryOption {
  return {
    restart: { delaySec: RESTART_DELAY_SEC },
    promote:
      failure.nodeType === "database" && failure.kind === "crash" && replicaCount > 0
        ? { replicaIndex: 0 }
        : null,
  };
}

/**
 * Why this failure cannot be recovered — a plain sentence tied to
 * the actual numbers — or null when recovery is possible. The
 * checks run in order: a database with no replica cannot promote,
 * and a last server down with autoscaling at its minimum cannot
 * be replaced.
 */
export function explainNonRecovery(options: {
  failure: InjectedFailure;
  replicaCount: number;
  serverCount: number;
  autoscalingEnabled: boolean;
  autoscaleMinServers: number;
  autoscaleMaxServers: number;
}): string | null {
  const { failure, replicaCount, serverCount, autoscalingEnabled, autoscaleMinServers, autoscaleMaxServers } = options;
  if (failure.nodeType === "database" && failure.kind === "crash" && replicaCount === 0) {
    return "No replica to promote: the database has 0 read replicas, so there is nothing to take over from the failed primary. Add a replica first, or restart the database instead.";
  }
  if (
    failure.nodeType === "server-pool" &&
    failure.kind === "crash" &&
    serverCount <= 1
  ) {
    if (!autoscalingEnabled) {
      return `The last app server is down and autoscaling is off, so no new server can start. Turn autoscaling on, or restart the server instead.`;
    }
    if (autoscaleMaxServers <= serverCount) {
      return `The last app server is down and autoscaling is already at its maximum of ${autoscaleMaxServers} servers, so no new server can start. Raise the maximum, or restart the server instead.`;
    }
    if (autoscaleMinServers >= autoscaleMaxServers) {
      return `The last app server is down and the autoscaling minimum (${autoscaleMinServers}) leaves no room to add a server. Lower the minimum, or restart the server instead.`;
    }
    return null;
  }
  return null;
}

/**
 * What a failure that leaves the node up is actually doing, in
 * one plain sentence. Crash and partitioned-off are the only
 * kinds that take a node down; every other kind degrades it,
 * so the recovery message must not say "node is down".
 */
function activeFailureDescription(failure: InjectedFailure): string {
  const share = Math.round(failure.magnitude * 100);
  switch (failure.kind) {
    case "slow":
      return `The node is slow (about ${failure.slowLatencyMs} ms of extra latency) — it keeps serving, just late.`;
    case "slow-queries":
      return `Database queries are slow (about ${failure.magnitude} ms extra per query) — the database keeps answering, just late.`;
    case "flaky":
      return "The node fails some requests and serves others.";
    case "packet-loss":
      return `About ${share}% of requests to this node are dropped on the way.`;
    case "saturated":
      return `The node serves at about ${share}% of its normal capacity.`;
    case "burst":
      return `The client is sending about ${failure.magnitude.toFixed(1)}x its usual traffic.`;
    case "replication-delay":
      return `Replicas lag about ${failure.magnitude} ms behind the primary.`;
    case "consumer-failure":
      return `About ${share}% of the queue's consumers have stopped taking work.`;
    case "duplication":
      return `About ${share}% of messages are delivered twice.`;
    case "delivery-delay":
      return `Messages wait about ${failure.magnitude} ms longer before delivery.`;
    case "partial-outage":
      return `About ${share}% of the server pool is down — the rest keeps serving.`;
    default:
      return "The node is degraded, not down.";
  }
}

/**
 * The recovery story for one failure, for the UI: what is
 * happening now, what happens next, and — when nothing can
 * happen — why not.
 */
export function recoveryStatusFor(options: {
  failure: InjectedFailure;
  replicaCount: number;
  serverCount: number;
  autoscalingEnabled: boolean;
  autoscaleMinServers: number;
  autoscaleMaxServers: number;
  nowSec: number;
}): {
  state: "recovering" | "failed" | "blocked";
  message: string;
} {
  const { failure, nowSec } = options;
  if (failure.status === "recovering" && failure.readyAtSec !== null) {
    const remaining = Math.max(0, failure.readyAtSec - nowSec);
    return {
      state: "recovering",
      message: `Restarting — back in about ${remaining.toFixed(1)}s.`,
    };
  }
  const blocked = explainNonRecovery(options);
  if (blocked) {
    return { state: "blocked", message: blocked };
  }
  if (failure.nodeType === "database" && failure.kind === "crash" && options.replicaCount > 0) {
    return {
      state: "failed",
      message: `Database primary is down. Promote replica 1 to take over writes, or restart the database (about ${RESTART_DELAY_SEC}s).`,
    };
  }
  if (failure.kind !== "crash" && failure.kind !== "partitioned-off") {
    const clears =
      failure.endsAtSec !== null
        ? `It clears on its own at t=${failure.endsAtSec.toFixed(1)}s`
        : "It runs until it is stopped";
    return {
      state: "failed",
      message: `${activeFailureDescription(failure)} ${clears} — or restart the node to clear it now (about ${RESTART_DELAY_SEC}s).`,
    };
  }
  return {
    state: "failed",
    message: `Node is down. Restart it — it serves again after about ${RESTART_DELAY_SEC}s.`,
  };
}
