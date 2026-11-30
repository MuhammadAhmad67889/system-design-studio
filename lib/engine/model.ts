/*
 * Playground model: the deterministic teaching model behind the
 * Simulation Playground, now owned by the engine layer.
 *
 * The model is a time-stepped queue: requests arrive at the offered
 * rate, servers work through them at a fixed capacity, and anything
 * past the queue cap is dropped. Every function here is pure — no
 * randomness, no clock, no I/O — so the same inputs always produce
 * the same trace. The engine in `runtime.ts` drives this model one
 * fixed step at a time through per-node runtimes; `lib/playground.ts`
 * keeps the old `tick`/`deriveMetrics` names working on top of it.
 *
 * Every number this model produces is an educational estimate from
 * these simple rules, not a benchmark of a real system.
 */

import { littlesLaw, utilization } from "@/lib/progress";
import {
  profileForScenario,
  trafficAt,
  type TrafficProfile,
} from "@/lib/engine/traffic";

export type ScenarioId =
  | 'baseline' | 'traffic-spike' | 'db-failure' | 'cache-miss'
  | 'server-overload' | 'autoscaling' | 'replication-lag'
  | 'queue-congestion' | 'network-latency';

export interface ScenarioDef {
  id: ScenarioId;
  title: string;
  description: string; // one plain sentence the learner will see
  params: Partial<PlaygroundParams>; // overrides applied when the scenario starts
}

/**
 * What each scenario does, in plain terms. Windows are in scenario
 * seconds (timeSec): most failure scripts run from 10s to 30s, then
 * the system returns to normal so the learner sees the recovery.
 * The overload scenarios are sustained instead — the point is what
 * happens when load stays above capacity.
 */
export const SCENARIOS: ScenarioDef[] = [
  {
    id: 'baseline',
    title: 'Baseline',
    description: 'Normal load with no failures, so you can see what healthy looks like.',
    params: {},
  },
  {
    id: 'traffic-spike',
    title: 'Traffic Spike',
    description: 'Offered load jumps to about four times normal from 10 to 30 seconds, then returns to normal.',
    params: {},
  },
  {
    id: 'db-failure',
    title: 'Database Failure',
    description: 'The database fails from 10 to 30 seconds, so requests that reach it error while cache hits still serve.',
    params: {},
  },
  {
    id: 'cache-miss',
    title: 'Cache Miss Storm',
    description: 'The cache hit rate drops to about 0.05 from 10 to 30 seconds, so almost every request reaches the database.',
    params: {},
  },
  {
    id: 'server-overload',
    title: 'Server Overload',
    description: 'Offered load stays well above capacity, so the queue grows and requests start dropping.',
    // 500 rps against the default 2 × 100 rps of capacity.
    params: { offeredRps: 500 },
  },
  {
    id: 'autoscaling',
    title: 'Autoscaling',
    description: 'Offered load stays well above capacity with autoscaling on, so new servers join until the load fits.',
    // Same overload as server-overload, but autoscaling is switched on.
    params: { offeredRps: 500, autoscalingEnabled: true, autoscaleMinServers: 2, autoscaleMaxServers: 6 },
  },
  {
    id: 'replication-lag',
    title: 'Replication Lag',
    description: 'Replication lag rises to 300 ms from 10 to 30 seconds, so database reads get slower.',
    params: {},
  },
  {
    id: 'queue-congestion',
    title: 'Queue Congestion',
    description: 'Offered load stays moderately above capacity, so the queue fills to its cap and requests start dropping.',
    // 250 rps against 200 rps of capacity: the queue grows by 50 per second.
    params: { offeredRps: 250 },
  },
  {
    id: 'network-latency',
    title: 'Network Latency',
    description: 'Network latency rises about 250 ms from 10 to 30 seconds, then returns to normal.',
    params: {},
  },
];

export interface PlaygroundParams {
  offeredRps: number;
  serverCount: number;
  perServerCapacityRps: number;
  // Share of reads that go to the few hot keys (0..1). The cache
  // holds those keys, so when it is healthy the measured hit
  // rate comes out near this number; when it is small, full, or
  // failed, the measured rate falls below it. The cache-miss
  // scenario drops this to 0.05 for its window.
  cacheHitRate: number;      // 0..1
  dbLatencyMs: number;
  networkLatencyMs: number;  // extra latency added by the network
  injectDbFailure: boolean;  // manual failure toggle from the UI
  autoscalingEnabled: boolean;
  autoscaleMinServers: number;
  autoscaleMaxServers: number;
  autoscaleCooldownSec: number;
  /** Utilization above this, sustained, triggers a scale-out. */
  scaleOutThreshold: number;
  /** Seconds utilization must stay above the scale-out line. */
  scaleOutSustainSec: number;
  /** Utilization below this, sustained, triggers a scale-in. */
  scaleInThreshold: number;
  /** Seconds utilization must stay below the scale-in line. */
  scaleInSustainSec: number;
  /** Seconds a new server takes before it starts serving. */
  scaleUpDelaySec: number;
}

export const DEFAULT_PARAMS: PlaygroundParams = {
  offeredRps: 100,
  serverCount: 2,
  perServerCapacityRps: 100,
  cacheHitRate: 0.8,
  dbLatencyMs: 20,
  networkLatencyMs: 10,
  injectDbFailure: false,
  autoscalingEnabled: false,
  autoscaleMinServers: 1,
  autoscaleMaxServers: 10,
  autoscaleCooldownSec: 30,
  scaleOutThreshold: 0.8,
  scaleOutSustainSec: 10,
  scaleInThreshold: 0.3,
  scaleInSustainSec: 30,
  scaleUpDelaySec: 0,
};

export interface PlaygroundState {
  timeSec: number;
  offeredRps: number;   // current offered load after the scenario script
  serverCount: number;  // live count (autoscaling changes this)
  queueDepth: number;   // items waiting (Little's Law L)
  dbFailed: boolean;
  cacheHitRate: number; // current, after the scenario script
  replicationLagMs: number;
  timeAboveThresholdSec: number; // sustained high-utilization time
  timeBelowThresholdSec: number; // sustained low-utilization time
  timeSinceScaleSec: number;     // cooldown clock
  droppedTotal: number;          // cumulative dropped requests
  servedTotal: number;           // cumulative served requests
  /** Measured served rate of the most recent step, in requests per second. */
  servedRps: number;
  /** Share of requests that are reads (0..1); the rest are writes. From the traffic profile. */
  readRatio: number;
  /** Average request size in kilobytes. From the traffic profile. */
  requestSizeKb: number;
  /** Latency the topology's links add to a request, in milliseconds. From the network layer. */
  linkLatencyMs: number;
  /** Start of the current error-rate window, in scenario seconds. */
  errorWindowStartSec: number;
  /** Requests that completed successfully inside the current error-rate window. */
  errorWindowOk: number;
  /** Requests that failed inside the current error-rate window. */
  errorWindowFailed: number;
  /** Start of the current cache hit-rate window, in scenario seconds. */
  cacheWindowStartSec: number;
  /** Cache hits inside the current cache window. */
  cacheWindowHits: number;
  /** Cache misses inside the current cache window. */
  cacheWindowMisses: number;
  /** Milliseconds one queue processing step adds to a request. */
  queueDelayMs: number;
  /** Milliseconds a request waited for a database connection. */
  dbQueueWaitMs: number;
  /** Extra network latency this tick, in milliseconds (the scenario's window writes here). */
  networkLatencyMs: number;
  /** Extra latency slow failures add this tick, in milliseconds. */
  extraLatencyMs: number;
  /** Servers accepted by autoscaling but not yet serving. */
  pendingServerCount: number;
  /** Seconds until the pending servers start serving. */
  pendingServerReadyInSec: number;
  /** Extra database latency in ms from a slow-query failure (0 when none is open). */
  extraDbLatencyMs: number;
  /** Serving capacity left as a share 0..1 (1 when no saturation failure is open). */
  capacityScale: number;
  /** Servers actually serving: the pool count minus any partial-outage share. */
  servingServerCount: number;
  /** Requests delivered twice by a message-duplication failure, in total. */
  duplicatedTotal: number;
  /** Requests that failed for any reason, in total (drops, database failures, rejections, dead letters, flaky failures). */
  failedTotal: number;
}

/**
 * The error rate is measured over this window of recent outcomes,
 * in scenario seconds — long enough to be stable, short enough to
 * follow a failure starting or ending.
 */
export const ERROR_RATE_WINDOW_SEC = 10;

export function createInitialState(params: PlaygroundParams): PlaygroundState {
  const safe = safeParams(params);
  return {
    timeSec: 0,
    offeredRps: safe.offeredRps,
    serverCount: safe.serverCount,
    queueDepth: 0,
    dbFailed: safe.injectDbFailure,
    cacheHitRate: safe.cacheHitRate,
    replicationLagMs: 0,
    timeAboveThresholdSec: 0,
    timeBelowThresholdSec: 0,
    // The cooldown starts already elapsed, so the first scale-out only
    // waits for the sustained high-utilization time, not for a cooldown
    // that never happened.
    timeSinceScaleSec: safe.autoscaleCooldownSec,
    droppedTotal: 0,
    servedTotal: 0,
    servedRps: 0,
    readRatio: 1,
    requestSizeKb: 1,
    linkLatencyMs: 0,
    errorWindowStartSec: 0,
    errorWindowOk: 0,
    errorWindowFailed: 0,
    cacheWindowStartSec: 0,
    cacheWindowHits: 0,
    cacheWindowMisses: 0,
    queueDelayMs: 0,
    dbQueueWaitMs: 0,
    networkLatencyMs: safe.networkLatencyMs,
    extraLatencyMs: 0,
    pendingServerCount: 0,
    pendingServerReadyInSec: 0,
    extraDbLatencyMs: 0,
    capacityScale: 1,
    servingServerCount: safe.serverCount,
    duplicatedTotal: 0,
    failedTotal: 0,
  };
}

/** Hard cap on the queue. Past it, arriving requests are dropped. */
export const MAX_QUEUE = 500;

/** Extra latency a request pays when the database it needs has failed. */
export const DB_FAILURE_PENALTY_MS = 500;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Finite number or the fallback, so bad input can never make NaN. */
function finiteNumber(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Params with impossible values cleaned up: negative rates become 0,
 * the cache hit rate is clamped to 0..1, counts are whole numbers.
 * The model never trusts raw input to keep its math finite.
 */
export function safeParams(params: PlaygroundParams): PlaygroundParams {
  return {
    offeredRps: Math.max(0, finiteNumber(params.offeredRps, 0)),
    serverCount: Math.max(0, Math.floor(finiteNumber(params.serverCount, 0))),
    perServerCapacityRps: Math.max(0, finiteNumber(params.perServerCapacityRps, 0)),
    cacheHitRate: clamp01(finiteNumber(params.cacheHitRate, 0)),
    dbLatencyMs: Math.max(0, finiteNumber(params.dbLatencyMs, 0)),
    networkLatencyMs: Math.max(0, finiteNumber(params.networkLatencyMs, 0)),
    injectDbFailure: params.injectDbFailure,
    autoscalingEnabled: params.autoscalingEnabled,
    autoscaleMinServers: Math.max(0, Math.floor(finiteNumber(params.autoscaleMinServers, 0))),
    autoscaleMaxServers: Math.max(0, Math.floor(finiteNumber(params.autoscaleMaxServers, 0))),
    autoscaleCooldownSec: Math.max(0, finiteNumber(params.autoscaleCooldownSec, 0)),
    scaleOutThreshold: clamp01(finiteNumber(params.scaleOutThreshold, 0.8)),
    scaleOutSustainSec: Math.max(0, finiteNumber(params.scaleOutSustainSec, 10)),
    scaleInThreshold: clamp01(finiteNumber(params.scaleInThreshold, 0.3)),
    scaleInSustainSec: Math.max(0, finiteNumber(params.scaleInSustainSec, 30)),
    scaleUpDelaySec: Math.max(0, finiteNumber(params.scaleUpDelaySec, 0)),
  };
}

/** True while the scenario clock is inside a half-open [start, end) window. */
function inWindow(timeSec: number, startSec: number, endSec: number): boolean {
  return timeSec >= startSec && timeSec < endSec;
}

export interface ScenarioScript {
  offeredRps: number;
  cacheHitRate: number;
  dbFailed: boolean;
  replicationLagMs: number;
  readRatio: number;
  requestSizeKb: number;
  concurrentUsers: number;
  /** Extra network latency this tick, in milliseconds. */
  networkLatencyMs: number;
}

/**
 * What the scenario changes at this moment in scenario time.
 * Each script is a pure function of timeSec: same time, same values.
 * The offered load comes from the traffic profile, not from a
 * hard-coded curve here: the profile for the scenario is the
 * default, and a caller may pass a different profile (for example
 * one the learner picked) while the scenario's failure script —
 * database down, cache hit rate, replication lag — still applies.
 */
export function scriptForScenario(
  scenario: ScenarioId,
  params: PlaygroundParams,
  timeSec: number,
  profile: TrafficProfile = profileForScenario(scenario, params.offeredRps),
  seed: number = 1,
): ScenarioScript {
  const load = trafficAt({ ...profile, seed }, timeSec);
  const script: ScenarioScript = {
    offeredRps: load.offeredRps,
    cacheHitRate: params.cacheHitRate,
    dbFailed: params.injectDbFailure,
    replicationLagMs: 0,
    readRatio: load.readRatio,
    requestSizeKb: load.requestSizeKb,
    concurrentUsers: load.concurrentUsers,
    networkLatencyMs: params.networkLatencyMs,
  };
  switch (scenario) {
    case 'baseline':
    case 'server-overload':
    case 'autoscaling':
    case 'queue-congestion':
      // No time-based script: the load comes from the profile and
      // any latency from the scenario's params override, and stays
      // for the whole run.
      break;
    case 'traffic-spike':
      // No time-based script here: the load spike lives in the
      // spike profile's 10s–30s window, which the generator applies.
      break;
    case 'db-failure':
      // 10s–30s: the database is down.
      if (inWindow(timeSec, 10, 30)) script.dbFailed = true;
      break;
    case 'cache-miss':
      // 10s–30s: almost nothing hits the cache, so the database
      // takes nearly every request.
      if (inWindow(timeSec, 10, 30)) script.cacheHitRate = 0.05;
      break;
    case 'replication-lag':
      // 10s–30s: replicas lag 300 ms behind the primary.
      if (inWindow(timeSec, 10, 30)) script.replicationLagMs = 300;
      break;
    case 'network-latency':
      // 10s–30s: the network adds about 250 ms to every request,
      // then returns to normal — the per-tick network field
      // carries the window, like the other scenarios.
      if (inWindow(timeSec, 10, 30)) script.networkLatencyMs = 260;
      break;
  }
  return script;
}

export interface PlaygroundMetrics {
  timeSec: number;
  offeredRps: number;
  servedRps: number;
  throughputRps: number;
  latencyMs: number;
  utilization: number;    // 0..1+ fraction of capacity in use
  errorRate: number;      // 0..1 fraction of offered requests erroring
  queueDepth: number;
  serverCount: number;
  cacheHitRate: number;
  dbLoadRps: number;
}

/** The named parts of one request's latency, in milliseconds. */
export interface LatencyTerms {
  /** One server's service time (1 / per-server capacity). */
  serviceMs: number;
  /** Waiting in the queue, from Little's Law (queue depth / served rate). */
  queueWaitMs: number;
  /** One queue processing step. */
  queueProcessingMs: number;
  /** Waiting for a database connection. */
  dbQueueMs: number;
  /** Network latency this tick (the scenario's window, or the base value). */
  networkMs: number;
  /** Latency the topology's own links add. Zero on the default topology. */
  linkMs: number;
  /** Database time, scaled by the share of requests that reach it. */
  dbMs: number;
  /** Replication lag, scaled by the same database share. */
  replicationMs: number;
  /** Extra latency while the database it needs has failed. */
  failurePenaltyMs: number;
  /** Extra latency from slow failures on any node this tick. */
  extraMs: number;
}

/**
 * Split the aggregate latency into its named terms. Tracing builds
 * a sampled request's hops from these same terms, so the two views
 * of latency can never drift apart. The sum of the terms is exactly
 * the latency `deriveMetrics` reports.
 */
export function latencyTerms(
  state: PlaygroundState,
  params: PlaygroundParams,
): LatencyTerms {
  const safe = safeParams(params);
  const servedRps = Math.max(0, finiteNumber(state.servedRps, 0));
  const queueDepth = Math.max(0, finiteNumber(state.queueDepth, 0));
  const cacheHitRate = clamp01(finiteNumber(state.cacheHitRate, 0));
  const replicationLagMs = Math.max(0, finiteNumber(state.replicationLagMs, 0));
  // A saturation failure leaves less capacity per server, so one
  // server's service time grows. The field falls back when a state
  // was recorded before it existed; the floor keeps the service
  // time finite when capacity is nearly gone.
  const capacityScale = Math.max(0.05, finiteNumber(state.capacityScale, 1));
  const serviceTimeSec =
    safe.perServerCapacityRps > 0
      ? 1 / (safe.perServerCapacityRps * capacityScale)
      : 0;
  // Little's Law: L = λW. We know L (queueDepth) and λ (served rate),
  // so the queue wait is W = L / λ. Running the law forward from that
  // wait recovers L, so the term below uses the law's own number.
  const queueWaitSec = servedRps > 0 ? queueDepth / servedRps : 0;
  const queueDepthByLaw = littlesLaw(servedRps, queueWaitSec);
  const queueWaitMs =
    servedRps > 0 ? (queueDepthByLaw / servedRps) * 1000 : 0;
  // Writes always reach the database; reads reach it only when
  // they miss the cache. With the default all-reads traffic the
  // share is exactly what it was before: 1 - cacheHitRate.
  const readRatio = clamp01(finiteNumber(state.readRatio, 1));
  const dbShare = (1 - readRatio) + readRatio * (1 - cacheHitRate);
  // A slow-query failure adds real milliseconds to database time.
  // The field falls back when a state was recorded before it existed.
  const extraDbLatencyMs = Math.max(
    0,
    finiteNumber(state.extraDbLatencyMs, 0),
  );
  return {
    serviceMs: serviceTimeSec * 1000,
    queueWaitMs,
    queueProcessingMs: Math.max(0, finiteNumber(state.queueDelayMs, 0)),
    dbQueueMs: Math.max(0, finiteNumber(state.dbQueueWaitMs, 0)),
    networkMs: Math.max(
      0,
      finiteNumber(state.networkLatencyMs, safe.networkLatencyMs),
    ),
    extraMs: Math.max(0, finiteNumber(state.extraLatencyMs, 0)),
    linkMs: Math.max(0, finiteNumber(state.linkLatencyMs, 0)),
    dbMs: (safe.dbLatencyMs + extraDbLatencyMs) * dbShare,
    replicationMs: replicationLagMs * dbShare,
    failurePenaltyMs: state.dbFailed
      ? DB_FAILURE_PENALTY_MS * dbShare
      : 0,
  };
}

/** The named latency terms added up, in milliseconds. */
export function latencyTotalMs(terms: LatencyTerms): number {
  return (
    terms.serviceMs +
    terms.queueWaitMs +
    terms.queueProcessingMs +
    terms.dbQueueMs +
    terms.networkMs +
    terms.linkMs +
    terms.dbMs +
    terms.replicationMs +
    terms.failurePenaltyMs +
    terms.extraMs
  );
}

export function deriveMetrics(state: PlaygroundState, params: PlaygroundParams): PlaygroundMetrics {
  const safe = safeParams(params);
  const offeredRps = Math.max(0, finiteNumber(state.offeredRps, 0));
  const serverCount = Math.max(0, Math.floor(finiteNumber(state.serverCount, 0)));
  const cacheHitRate = clamp01(finiteNumber(state.cacheHitRate, 0));
  const queueDepth = Math.max(0, finiteNumber(state.queueDepth, 0));

  // No load means no requests to measure: every rate is 0, not NaN.
  if (offeredRps <= 0) {
    return {
      timeSec: finiteNumber(state.timeSec, 0),
      offeredRps: 0,
      servedRps: 0,
      throughputRps: 0,
      latencyMs: 0,
      utilization: 0,
      errorRate: 0,
      queueDepth,
      serverCount,
      cacheHitRate,
      dbLoadRps: 0,
    };
  }

  // A saturation failure leaves less capacity per server, so one
  // server's service time grows; a partial outage leaves fewer
  // servers serving. Both fields fall back when a state was
  // recorded before they existed.
  const capacityScale = Math.max(0.05, finiteNumber(state.capacityScale, 1));
  const servingServerCount = Math.max(
    0,
    Math.floor(finiteNumber(state.servingServerCount, serverCount)),
  );
  const capacityRps =
    servingServerCount *
    safe.perServerCapacityRps *
    capacityScale;

  // Served rate is measured by the engine each step (served work
  // over the step), not derived from capacity: during a partition
  // on the delivery link nothing is served even though capacity
  // and a backlog exist, and the measured rate says so. Servers
  // drain a backlog at full capacity; otherwise they serve at
  // most what is offered — that is what the engine measures.
  const servedRps = Math.max(0, finiteNumber(state.servedRps, 0));

  const serviceTimeSec =
    safe.perServerCapacityRps > 0
      ? 1 / (safe.perServerCapacityRps * capacityScale)
      : 0;
  const currentUtilization =
    servingServerCount > 0 && serviceTimeSec > 0
      ? utilization(offeredRps / servingServerCount, serviceTimeSec)
      : 0;

  // Latency is a sum of visible terms, so the learner can see what
  // each part of the system adds. The terms come from one helper
  // (see latencyTerms) so tracing reads the same numbers.
  const terms = latencyTerms(state, params);
  const latencyMs = latencyTotalMs(terms);

  // Writes always reach the database; reads reach it only when
  // they miss the cache — the same share the latency terms use.
  const readRatio = clamp01(finiteNumber(state.readRatio, 1));
  const dbShare = (1 - readRatio) + readRatio * (1 - cacheHitRate);
  const dbLoadRps = servedRps * dbShare;

  // Error rate over the recent window of resolved outcomes (see
  // ERROR_RATE_WINDOW_SEC): failed requests over all requests
  // resolved in the window. The old formula mixed three different
  // things — the cumulative dropped share over the whole run, an
  // instantaneous overflow share while the queue was full, and a
  // database-failure share scaled by what had not already dropped
  // — so a failure that had ended could keep the rate high for
  // the rest of the run, and a fresh failure took time to show.
  // The windowed rate only counts what happened in the last
  // window, so it rises when a failure starts and falls when the
  // failure ends. With no capacity nothing can ever serve, so
  // every request errors.
  let errorRate: number;
  if (capacityRps <= 0) {
    errorRate = 1;
  } else {
    const windowOk = Math.max(0, finiteNumber(state.errorWindowOk, 0));
    const windowFailed = Math.max(0, finiteNumber(state.errorWindowFailed, 0));
    const windowTotal = windowOk + windowFailed;
    errorRate = windowTotal > 0 ? Math.min(1, windowFailed / windowTotal) : 0;
  }

  return {
    timeSec: finiteNumber(state.timeSec, 0),
    offeredRps,
    servedRps,
    throughputRps: servedRps,
    latencyMs,
    utilization: currentUtilization,
    errorRate,
    queueDepth,
    serverCount,
    cacheHitRate,
    dbLoadRps,
  };
}
