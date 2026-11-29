/*
 * Deterministic simulation model for the Playground.
 *
 * The model is a time-stepped queue: requests arrive at the offered
 * rate, servers work through them at a fixed capacity, and anything
 * past the queue cap is dropped. One tick advances the state by
 * dtSec, and every function here is pure — no randomness, no clock,
 * no I/O — so the same inputs always produce the same trace.
 *
 * Every number this model produces is an educational estimate from
 * these simple rules, not a benchmark of a real system.
 */

import { littlesLaw, utilization } from '@/lib/progress';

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
    description: 'Network latency stays about 250 ms higher than normal, so every request takes longer.',
    // The state has no per-tick network field for a window to write to,
    // so this scenario carries the extra latency as a params override:
    // the default 10 ms plus about 250 ms, for the whole run.
    params: { networkLatencyMs: 260 },
  },
];

export interface PlaygroundParams {
  offeredRps: number;
  serverCount: number;
  perServerCapacityRps: number;
  cacheHitRate: number;      // 0..1
  dbLatencyMs: number;
  networkLatencyMs: number;  // extra latency added by the network
  injectDbFailure: boolean;  // manual failure toggle from the UI
  autoscalingEnabled: boolean;
  autoscaleMinServers: number;
  autoscaleMaxServers: number;
  autoscaleCooldownSec: number;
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
}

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
  };
}

/** Hard cap on the queue. Past it, arriving requests are dropped. */
const MAX_QUEUE = 500;

/** Utilization above this, sustained, triggers a scale-out. */
const SCALE_OUT_UTILIZATION = 0.8;
/** How long utilization must stay above the scale-out line. */
const SCALE_OUT_SUSTAIN_SEC = 10;
/** Utilization below this, sustained, triggers a scale-in. */
const SCALE_IN_UTILIZATION = 0.3;
/** How long utilization must stay below the scale-in line. */
const SCALE_IN_SUSTAIN_SEC = 30;
/** Extra latency a request pays when the database it needs has failed. */
const DB_FAILURE_PENALTY_MS = 500;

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
function safeParams(params: PlaygroundParams): PlaygroundParams {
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
  };
}

/** True while the scenario clock is inside a half-open [start, end) window. */
function inWindow(timeSec: number, startSec: number, endSec: number): boolean {
  return timeSec >= startSec && timeSec < endSec;
}

interface ScenarioScript {
  offeredRps: number;
  cacheHitRate: number;
  dbFailed: boolean;
  replicationLagMs: number;
}

/**
 * What the scenario changes at this moment in scenario time.
 * Each script is a pure function of timeSec: same time, same values.
 */
function scriptForScenario(
  scenario: ScenarioId,
  params: PlaygroundParams,
  timeSec: number,
): ScenarioScript {
  const script: ScenarioScript = {
    offeredRps: params.offeredRps,
    cacheHitRate: params.cacheHitRate,
    dbFailed: params.injectDbFailure,
    replicationLagMs: 0,
  };
  switch (scenario) {
    case 'baseline':
    case 'server-overload':
    case 'autoscaling':
    case 'queue-congestion':
    case 'network-latency':
      // No time-based script: the load or latency comes from the
      // scenario's params override and stays for the whole run.
      break;
    case 'traffic-spike':
      // 10s–30s: four times the normal offered load, then back to normal.
      if (inWindow(timeSec, 10, 30)) script.offeredRps = params.offeredRps * 4;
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
  }
  return script;
}

export function tick(
  state: PlaygroundState,
  params: PlaygroundParams,
  scenario: ScenarioId,
  dtSec: number,
): PlaygroundState {
  if (!Number.isFinite(dtSec) || dtSec <= 0) return state;
  const safe = safeParams(params);
  const nextTimeSec = state.timeSec + dtSec;
  const script = scriptForScenario(scenario, safe, nextTimeSec);

  const offeredRps = script.offeredRps;
  const cacheHitRate = script.cacheHitRate;
  const dbFailed = script.dbFailed;
  const replicationLagMs = script.replicationLagMs;

  // Utilization of one server: arrivals per server times service time.
  // With no servers there is nothing in use, so utilization is 0.
  let serverCount = Math.max(0, Math.floor(finiteNumber(state.serverCount, 0)));
  const serviceTimeSec = safe.perServerCapacityRps > 0 ? 1 / safe.perServerCapacityRps : 0;
  const currentUtilization =
    serverCount > 0 && serviceTimeSec > 0
      ? utilization(offeredRps / serverCount, serviceTimeSec)
      : 0;

  // Sustained time only counts while utilization stays on one side of
  // a threshold; drifting back to the middle resets both clocks.
  let timeAboveThresholdSec = state.timeAboveThresholdSec;
  let timeBelowThresholdSec = state.timeBelowThresholdSec;
  if (currentUtilization > SCALE_OUT_UTILIZATION) {
    timeAboveThresholdSec += dtSec;
    timeBelowThresholdSec = 0;
  } else if (currentUtilization < SCALE_IN_UTILIZATION) {
    timeBelowThresholdSec += dtSec;
    timeAboveThresholdSec = 0;
  } else {
    timeAboveThresholdSec = 0;
    timeBelowThresholdSec = 0;
  }

  let timeSinceScaleSec = state.timeSinceScaleSec + dtSec;

  // Autoscaling is a policy on the live numbers, not a preset: one
  // server at a time, only after the sustained time and the cooldown
  // have both elapsed, and never past the min/max bounds.
  if (safe.autoscalingEnabled) {
    const cooldownElapsed = timeSinceScaleSec >= safe.autoscaleCooldownSec;
    if (
      currentUtilization > SCALE_OUT_UTILIZATION &&
      timeAboveThresholdSec >= SCALE_OUT_SUSTAIN_SEC &&
      cooldownElapsed &&
      serverCount < safe.autoscaleMaxServers
    ) {
      serverCount += 1;
      timeAboveThresholdSec = 0;
      timeBelowThresholdSec = 0;
      timeSinceScaleSec = 0;
    } else if (
      currentUtilization < SCALE_IN_UTILIZATION &&
      timeBelowThresholdSec >= SCALE_IN_SUSTAIN_SEC &&
      cooldownElapsed &&
      serverCount > safe.autoscaleMinServers
    ) {
      serverCount -= 1;
      timeAboveThresholdSec = 0;
      timeBelowThresholdSec = 0;
      timeSinceScaleSec = 0;
    }
  }

  // Queue accounting for this tick. Servers work through the backlog
  // first, then new arrivals; whatever is left waits in the queue,
  // and anything past the cap is dropped. Requests that reach a
  // failed database still take up server time, so they count as
  // served here — the error rate in deriveMetrics accounts for them.
  const capacityRps = serverCount * safe.perServerCapacityRps;
  const arrivals = offeredRps * dtSec;
  const serviceThisTick = capacityRps * dtSec;
  const totalWork = state.queueDepth + arrivals;
  const servedThisTick = Math.min(totalWork, serviceThisTick);
  const queueAfter = totalWork - servedThisTick;
  const droppedThisTick = Math.max(0, queueAfter - MAX_QUEUE);

  return {
    timeSec: nextTimeSec,
    offeredRps,
    serverCount,
    queueDepth: Math.min(queueAfter, MAX_QUEUE),
    dbFailed,
    cacheHitRate,
    replicationLagMs,
    timeAboveThresholdSec,
    timeBelowThresholdSec,
    timeSinceScaleSec,
    droppedTotal: state.droppedTotal + droppedThisTick,
    servedTotal: state.servedTotal + servedThisTick,
  };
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

export function deriveMetrics(state: PlaygroundState, params: PlaygroundParams): PlaygroundMetrics {
  const safe = safeParams(params);
  const offeredRps = Math.max(0, finiteNumber(state.offeredRps, 0));
  const serverCount = Math.max(0, Math.floor(finiteNumber(state.serverCount, 0)));
  const cacheHitRate = clamp01(finiteNumber(state.cacheHitRate, 0));
  const queueDepth = Math.max(0, finiteNumber(state.queueDepth, 0));
  const replicationLagMs = Math.max(0, finiteNumber(state.replicationLagMs, 0));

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

  const capacityRps = serverCount * safe.perServerCapacityRps;

  // Servers drain a backlog at full capacity; otherwise they serve
  // at most what is offered. With no capacity, nothing is served.
  const servedRps =
    capacityRps <= 0 ? 0 : queueDepth > 0 ? capacityRps : Math.min(offeredRps, capacityRps);

  const serviceTimeSec = safe.perServerCapacityRps > 0 ? 1 / safe.perServerCapacityRps : 0;
  const currentUtilization =
    serverCount > 0 && serviceTimeSec > 0
      ? utilization(offeredRps / serverCount, serviceTimeSec)
      : 0;

  // Latency is a sum of visible terms, so the learner can see what
  // each part of the system adds.
  const serviceTimeMs = serviceTimeSec * 1000;
  // Little's Law: L = λW. We know L (queueDepth) and λ (served rate),
  // so the queue wait is W = L / λ. Running the law forward from that
  // wait recovers L, so the term below uses the law's own number.
  const queueWaitSec = servedRps > 0 ? queueDepth / servedRps : 0;
  const queueDepthByLaw = littlesLaw(servedRps, queueWaitSec);
  const queueWaitMs = servedRps > 0 ? (queueDepthByLaw / servedRps) * 1000 : 0;
  const networkMs = safe.networkLatencyMs;
  // Only the requests that miss the cache reach the database, so the
  // database latency, the replication lag, and the failure penalty
  // all count in proportion to that share.
  const dbShare = 1 - cacheHitRate;
  const dbMs = safe.dbLatencyMs * dbShare;
  const replicationMs = replicationLagMs * dbShare;
  const failurePenaltyMs = state.dbFailed ? DB_FAILURE_PENALTY_MS * dbShare : 0;
  const latencyMs =
    serviceTimeMs + queueWaitMs + networkMs + dbMs + replicationMs + failurePenaltyMs;

  const dbLoadRps = servedRps * dbShare;

  // Error rate from what has actually happened plus what is happening
  // now: the dropped share of resolved requests, the share being
  // dropped right now because the queue is full, and the share of
  // database-bound requests failing while the database is down.
  // With no capacity nothing can ever serve, so every request errors.
  let errorRate: number;
  if (capacityRps <= 0) {
    errorRate = 1;
  } else {
    const resolvedTotal = state.servedTotal + state.droppedTotal;
    const droppedShare = resolvedTotal > 0 ? state.droppedTotal / resolvedTotal : 0;
    const overflowShare =
      queueDepth >= MAX_QUEUE ? Math.max(0, (offeredRps - capacityRps) / offeredRps) : 0;
    const droppedNow = Math.max(droppedShare, overflowShare);
    const failureShare = state.dbFailed ? dbShare * (1 - droppedNow) : 0;
    errorRate = Math.min(1, droppedNow + failureShare);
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
