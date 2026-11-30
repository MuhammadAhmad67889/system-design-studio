/*
 * Request tracing: a sampled view over request lifecycles.
 *
 * The engine works in batches — it counts requests, it never
 * follows one request from users to database — so a full request
 * log would be invented. Instead the engine samples one real
 * request per second of simulated time (the first request it
 * dealt that tick, rotating through the batch) and records that
 * request's journey through the hops the topology actually has,
 * with per-hop latencies taken from the engine's own latency
 * terms for that tick.
 *
 * The sampled request's outcome follows its own path, never a
 * batch average: a read that hit the cache never reaches the
 * database, so it cannot fail there; a read or write that did
 * reach a down database fails, because the engine failed every
 * database operation that tick; a connection rejection or a
 * flaky failure is drawn with the tick's real per-operation
 * share, so about that share of sampled requests fails that
 * way. Failures that strike before a request is served — a
 * full queue dropping it, a lost link, a dead letter — cannot
 * fail a request the engine did serve, so they never appear
 * on a sampled trace: a served request under overload shows
 * up as slow or timed-out instead, from its real queue wait.
 * The draws are seeded by the run seed and the tick index, so
 * the same seed gives the same traces.
 *
 * A trace is an educational approximation: the cache hit for
 * the sampled read is drawn from the measured hit rate (the
 * engine records hits in aggregate, not per request), and the
 * trace id is built from the run seed and tick index. Both are
 * labelled as such in the UI. Anything the engine does not
 * record is left out, never filled in.
 */

import {
  DB_FAILURE_PENALTY_MS,
  latencyTerms,
  type LatencyTerms,
  type PlaygroundParams,
  type PlaygroundState,
} from "@/lib/engine/model";
import { createSeededRandom } from "@/lib/engine/random";
import type { Topology } from "@/lib/engine/topology";
import type { DealtRequest } from "@/lib/engine/runtime";

/** Most sampled traces kept: the ring buffer drops the oldest first. */
export const TRACE_CAP = 200;

/** Sample one request every this many ticks (one simulated second). */
export const TRACE_SAMPLE_EVERY_TICKS = 20;

/** A request slower than this is "slow". */
export const TRACE_SLOW_MS = 500;

/** A request slower than this never finished in time. */
export const TRACE_TIMEOUT_MS = 2000;

/** What happened to the sampled request, from the engine's own state. */
export type TraceOutcome = "success" | "failed" | "timed-out" | "slow";

/** Why a sampled request failed, in the engine's own words. */
export type TraceFailureReason =
  | "queue-full"
  | "database-down"
  | "connection-rejected"
  | "dead-letter"
  | "link-loss"
  | "flaky-node";

/** One hop of a sampled request: a span with its own id and latency. */
export interface TraceSpan {
  id: string;
  name: string;
  componentId: string;
  componentLabel: string;
  latencyMs: number;
  status: "ok" | "failed";
}

/** One sampled request, end to end. */
export interface SampledTrace {
  traceId: string;
  /** Tick the request was sampled in. */
  tickIndex: number;
  /** Simulation time the request finished, in seconds. */
  endTimeSec: number;
  /** Simulation time the request started, in seconds (end minus duration). */
  startTimeSec: number;
  /** Sum of the spans the request actually traversed, in milliseconds. */
  durationMs: number;
  outcome: TraceOutcome;
  failureReason: TraceFailureReason | null;
  /** "read" or "write", from the dealing that tick. */
  kind: "read" | "write";
  /** The request key the engine dealt that tick. */
  key: string;
  /** True when the sampled read hit the cache (drawn from the measured hit rate). */
  cacheHit: boolean;
  spans: TraceSpan[];
}

/** The tick's real outcome counts, in requests. */
export interface TickOutcomes {
  served: number;
  queueDropped: number;
  dbFailed: number;
  rejected: number;
  /** Database operations admitted this tick (the rejection share's denominator). */
  dbAdmitted: number;
  deadLettered: number;
  linkLost: number;
  flakyFailed: number;
}

export interface SampleTraceInput {
  seed: number;
  tickIndex: number;
  request: DealtRequest;
  state: PlaygroundState;
  params: PlaygroundParams;
  topology: Topology;
  outcomes: TickOutcomes;
  /** True when the database is down this tick (scenario or injected crash). */
  dbFailedNow: boolean;
  /** The measured cache hit rate this tick. */
  cacheHitRate: number;
}

/** Label of a topology node, for the span that crosses it. */
function labelFor(topology: Topology, nodeId: string): string {
  return (
    topology.nodes.find((node) => node.id === nodeId)?.label ?? nodeId
  );
}

/** The four hops a request crosses, with per-hop latencies from the tick's own terms. */
function hopsFor(
  input: SampleTraceInput,
  terms: LatencyTerms,
  cacheHit: boolean,
): { name: string; componentId: string; latencyMs: number }[] {
  const state = input.state;
  const dbLatencyMs = Math.max(0, input.params.dbLatencyMs);
  const dataLatencyMs = cacheHit
    ? 0
    : dbLatencyMs +
      (input.request.kind === "read" ? Math.max(0, state.replicationLagMs) : 0) +
      Math.max(0, state.dbQueueWaitMs) +
      (input.dbFailedNow ? DB_FAILURE_PENALTY_MS : 0);
  return [
    {
      name: "Users → Load Balancer",
      componentId: "users",
      latencyMs: terms.networkMs + terms.linkMs,
    },
    {
      name: "Load Balancer → Queue",
      componentId: "lb",
      latencyMs: terms.queueWaitMs + terms.queueProcessingMs,
    },
    {
      name: "Queue → App Servers",
      componentId: "servers",
      latencyMs: terms.serviceMs + terms.extraMs,
    },
    cacheHit
      ? {
          name: "App Servers → Cache",
          componentId: "cache",
          latencyMs: dataLatencyMs,
        }
      : {
          name: "App Servers → Database",
          componentId: "db",
          latencyMs: dataLatencyMs,
        },
  ];
}

/**
 * Sample one request from a tick. Null when the tick resolved
 * nothing — a tick with no served and no failed requests has no
 * request to sample. The outcome draw is weighted by the tick's
 * real outcome counts, so a failure-heavy tick samples failures
 * in proportion and a healthy tick samples successes.
 */
export function sampleTrace(input: SampleTraceInput): SampledTrace | null {
  const total =
    input.outcomes.served +
    input.outcomes.queueDropped +
    input.outcomes.dbFailed +
    input.outcomes.rejected +
    input.outcomes.deadLettered +
    input.outcomes.linkLost +
    input.outcomes.flakyFailed;
  if (total <= 0) return null;

  const draw = createSeededRandom(input.seed * 1000003 + input.tickIndex);
  const cacheDraw = draw();
  const rejectDraw = draw();
  const flakyDraw = draw();
  const terms = latencyTerms(input.state, input.params);
  const cacheHit =
    input.request.kind === "read" && cacheDraw < input.cacheHitRate;
  const hops = hopsFor(input, terms, cacheHit);
  const traceId = `trace-${input.seed}-${input.tickIndex}`;

  const spanFor = (
    hopIndex: number,
    status: "ok" | "failed",
  ): TraceSpan => {
    const hop = hops[hopIndex]!;
    return {
      id: `${traceId}-span-${hopIndex}`,
      name: hop.name,
      componentId: hop.componentId,
      componentLabel: labelFor(input.topology, hop.componentId),
      latencyMs: hop.latencyMs,
      status,
    };
  };

  // The outcome follows the sampled request's own path. A read
  // that hit the cache never reaches the database, so database
  // failures cannot fail it. A request that did reach a down
  // database fails: the engine failed every database operation
  // that tick. A rejection is drawn with the tick's real share
  // of rejected database operations, and a flaky failure with
  // the tick's real share of flaky failures among attempted
  // requests. Queue drops, link loss, and dead letters strike
  // before a request is served, so they cannot fail one the
  // engine served — such a request shows up as slow or
  // timed-out from its real queue wait instead.
  let failed: { reason: TraceFailureReason; hop: number } | null = null;
  if (!cacheHit && input.dbFailedNow) {
    failed = { reason: "database-down", hop: 3 };
  } else if (
    !cacheHit &&
    input.outcomes.rejected > 0 &&
    input.outcomes.dbAdmitted + input.outcomes.rejected > 0 &&
    rejectDraw <
      input.outcomes.rejected /
        (input.outcomes.dbAdmitted + input.outcomes.rejected)
  ) {
    failed = { reason: "connection-rejected", hop: 3 };
  } else if (
    input.outcomes.flakyFailed > 0 &&
    flakyDraw <
      input.outcomes.flakyFailed /
        (input.outcomes.served + input.outcomes.flakyFailed)
  ) {
    failed = { reason: "flaky-node", hop: 2 };
  }

  let spans: TraceSpan[];
  let outcome: TraceOutcome;
  let failureReason: TraceFailureReason | null = null;
  if (failed) {
    // A failed request only crosses the hops up to the one that
    // failed it; the failing span carries the failure.
    spans = hops
      .slice(0, failed.hop + 1)
      .map((_, hopIndex) =>
        spanFor(hopIndex, hopIndex === failed.hop ? "failed" : "ok"),
      );
    outcome = "failed";
    failureReason = failed.reason;
  } else {
    spans = hops.map((_, hopIndex) => spanFor(hopIndex, "ok"));
    const durationMs = spans.reduce((sum, span) => sum + span.latencyMs, 0);
    outcome =
      durationMs > TRACE_TIMEOUT_MS
        ? "timed-out"
        : durationMs > TRACE_SLOW_MS
          ? "slow"
          : "success";
  }

  const durationMs = spans.reduce((sum, span) => sum + span.latencyMs, 0);
  const endTimeSec = input.state.timeSec;
  return {
    traceId,
    tickIndex: input.tickIndex,
    endTimeSec,
    startTimeSec: Math.max(0, endTimeSec - durationMs / 1000),
    durationMs,
    outcome,
    failureReason,
    kind: input.request.kind,
    key: input.request.key,
    cacheHit,
    spans,
  };
}

/** Append a sampled trace, keeping the ring buffer within its cap. */
export function appendTrace(
  traces: SampledTrace[],
  trace: SampledTrace | null,
): SampledTrace[] {
  if (!trace) return traces;
  return [...traces, trace].slice(-TRACE_CAP);
}

/** Filters for the tracing list: all three narrow the same list. */
export interface TraceFilters {
  outcome: "all" | TraceOutcome;
  componentId: "all" | string;
  fromSec: number | null;
  toSec: number | null;
}

/** The no-filter state: every sampled trace. */
export const ALL_TRACE_FILTERS: TraceFilters = {
  outcome: "all",
  componentId: "all",
  fromSec: null,
  toSec: null,
};

/**
 * Narrow the sampled traces: by outcome, by a component the trace
 * crossed, and by the simulation time the trace ended in. A null
 * time bound means that side is open.
 */
export function filterTraces(
  traces: SampledTrace[],
  filters: TraceFilters,
): SampledTrace[] {
  return traces.filter((trace) => {
    if (filters.outcome !== "all" && trace.outcome !== filters.outcome) {
      return false;
    }
    if (
      filters.componentId !== "all" &&
      !trace.spans.some((span) => span.componentId === filters.componentId)
    ) {
      return false;
    }
    if (filters.fromSec !== null && trace.endTimeSec < filters.fromSec) {
      return false;
    }
    if (filters.toSec !== null && trace.endTimeSec > filters.toSec) {
      return false;
    }
    return true;
  });
}

/** How many sampled traces fall in each outcome, for the list summary. */
export function traceOutcomeCounts(
  traces: SampledTrace[],
): Record<TraceOutcome, number> {
  const counts: Record<TraceOutcome, number> = {
    success: 0,
    failed: 0,
    "timed-out": 0,
    slow: 0,
  };
  for (const trace of traces) {
    counts[trace.outcome] += 1;
  }
  return counts;
}
