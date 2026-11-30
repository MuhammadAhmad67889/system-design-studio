/*
 * Autoscaling Manager: the scale-out / scale-in policy, extracted
 * from the Playground model unchanged, now configurable.
 *
 * Defaults preserve the original policy exactly: scale out one
 * server after 10 sustained seconds above 0.8 utilization; scale
 * in one server after 30 sustained seconds below 0.3; never more
 * than one server per event; never inside the cooldown after a
 * scaling event; never past the min/max bounds.
 *
 * Every part of that policy is now a setting: the thresholds, the
 * sustain times, the cooldown, and the min/max server counts all
 * come from the config, and a scale-up delay holds a new server
 * back — it only starts serving once the delay has elapsed, and
 * until then it is visible as a pending server. The manager is
 * pure: it reads the live numbers and returns a decision, it
 * never touches engine state itself.
 */

import { utilization } from "@/lib/progress";

/** Utilization above this, sustained, triggers a scale-out. */
export const SCALE_OUT_UTILIZATION = 0.8;
/** How long utilization must stay above the scale-out line. */
export const SCALE_OUT_SUSTAIN_SEC = 10;
/** Utilization below this, sustained, triggers a scale-in. */
export const SCALE_IN_UTILIZATION = 0.3;
/** How long utilization must stay below the scale-in line. */
export const SCALE_IN_SUSTAIN_SEC = 30;
/** Seconds a new server takes to start serving, when no delay is set. */
export const SCALE_UP_DELAY_SEC = 0;
/** How long after a scaling event the next one must wait. */
export const SCALE_COOLDOWN_SEC = 30;

export interface AutoscaleConfig {
  enabled: boolean;
  minServers: number;
  maxServers: number;
  cooldownSec: number;
  /** Utilization above this, sustained, triggers a scale-out. */
  scaleOutThreshold?: number;
  /** Seconds utilization must stay above the scale-out line. */
  scaleOutSustainSec?: number;
  /** Utilization below this, sustained, triggers a scale-in. */
  scaleInThreshold?: number;
  /** Seconds utilization must stay below the scale-in line. */
  scaleInSustainSec?: number;
  /** Seconds a new server takes before it starts serving. */
  scaleUpDelaySec?: number;
}

/** The config with every optional field filled in from the defaults. */
export interface ResolvedAutoscaleConfig {
  enabled: boolean;
  minServers: number;
  maxServers: number;
  cooldownSec: number;
  scaleOutThreshold: number;
  scaleOutSustainSec: number;
  scaleInThreshold: number;
  scaleInSustainSec: number;
  scaleUpDelaySec: number;
}

/** Fill in the defaults for any setting the caller did not give. */
export function resolveAutoscaleConfig(
  config: AutoscaleConfig,
): ResolvedAutoscaleConfig {
  return {
    enabled: config.enabled,
    minServers: config.minServers,
    maxServers: config.maxServers,
    cooldownSec: config.cooldownSec,
    scaleOutThreshold: config.scaleOutThreshold ?? SCALE_OUT_UTILIZATION,
    scaleOutSustainSec: config.scaleOutSustainSec ?? SCALE_OUT_SUSTAIN_SEC,
    scaleInThreshold: config.scaleInThreshold ?? SCALE_IN_UTILIZATION,
    scaleInSustainSec: config.scaleInSustainSec ?? SCALE_IN_SUSTAIN_SEC,
    scaleUpDelaySec: Math.max(0, config.scaleUpDelaySec ?? SCALE_UP_DELAY_SEC),
  };
}

export interface AutoscaleState {
  serverCount: number;
  /** Sustained seconds above the scale-out line. */
  timeAboveThresholdSec: number;
  /** Sustained seconds below the scale-in line. */
  timeBelowThresholdSec: number;
  /** Seconds since the last scaling event. */
  timeSinceScaleSec: number;
  /** Servers accepted but not yet serving (scale-up delay). */
  pendingServers?: number;
  /** Seconds until the pending servers start serving. */
  pendingReadyInSec?: number;
}

export type AutoscaleDecision =
  | { kind: "none" }
  | { kind: "scale-out"; serverCount: number }
  | { kind: "scale-out-pending"; serverCount: number; readyInSec: number }
  | { kind: "scale-in"; serverCount: number };

/**
 * Utilization of one server at this offered load: arrivals per
 * server times service time. With no servers there is nothing in
 * use, so utilization is 0.
 */
export function serverUtilization(
  offeredRps: number,
  serverCount: number,
  perServerCapacityRps: number,
): number {
  const serviceTimeSec = perServerCapacityRps > 0 ? 1 / perServerCapacityRps : 0;
  if (serverCount <= 0 || serviceTimeSec <= 0) return 0;
  return utilization(offeredRps / serverCount, serviceTimeSec);
}

/**
 * Advance the sustained-time clocks by dtSec, then decide. The
 * clocks only count while utilization stays on one side of a
 * threshold; drifting back to the middle resets both. A decision
 * resets the clocks and the cooldown, and changes the count by
 * exactly one server.
 *
 * With a scale-up delay, a scale-out decision first parks the new
 * server as pending: the count does not change and the server
 * serves nothing until the delay elapses, at which point the
 * count rises by one and a scale-out decision fires. The pending
 * server counts down even while utilization falls, so a server
 * accepted in an overload still arrives.
 */
export function autoscaleStep(
  state: AutoscaleState,
  config: AutoscaleConfig,
  currentUtilization: number,
  dtSec: number,
): { state: AutoscaleState; decision: AutoscaleDecision } {
  const resolved = resolveAutoscaleConfig(config);
  const pendingServers = state.pendingServers ?? 0;
  const pendingReadyInSec = state.pendingReadyInSec ?? 0;

  let timeAboveThresholdSec = state.timeAboveThresholdSec;
  let timeBelowThresholdSec = state.timeBelowThresholdSec;
  if (currentUtilization > resolved.scaleOutThreshold) {
    timeAboveThresholdSec += dtSec;
    timeBelowThresholdSec = 0;
  } else if (currentUtilization < resolved.scaleInThreshold) {
    timeBelowThresholdSec += dtSec;
    timeAboveThresholdSec = 0;
  } else {
    timeAboveThresholdSec = 0;
    timeBelowThresholdSec = 0;
  }

  const timeSinceScaleSec = state.timeSinceScaleSec + dtSec;
  const base: AutoscaleState = {
    serverCount: state.serverCount,
    timeAboveThresholdSec,
    timeBelowThresholdSec,
    timeSinceScaleSec,
    pendingServers,
    pendingReadyInSec,
  };

  if (!resolved.enabled) return { state: base, decision: { kind: "none" } };

  // A pending server counts down first: when its delay elapses it
  // joins the pool, one server, and the decision fires then — not
  // when it was accepted.
  if (pendingServers > 0) {
    const remaining = pendingReadyInSec - dtSec;
    if (remaining <= 0) {
      return {
        state: {
          serverCount: state.serverCount + pendingServers,
          timeAboveThresholdSec: 0,
          timeBelowThresholdSec: 0,
          timeSinceScaleSec,
          pendingServers: 0,
          pendingReadyInSec: 0,
        },
        decision: { kind: "scale-out", serverCount: state.serverCount + pendingServers },
      };
    }
    return {
      state: { ...base, pendingReadyInSec: remaining },
      decision: { kind: "none" },
    };
  }

  const cooldownElapsed = timeSinceScaleSec >= resolved.cooldownSec;
  if (
    currentUtilization > resolved.scaleOutThreshold &&
    timeAboveThresholdSec >= resolved.scaleOutSustainSec &&
    cooldownElapsed &&
    state.serverCount < resolved.maxServers
  ) {
    if (resolved.scaleUpDelaySec > 0) {
      return {
        state: {
          serverCount: state.serverCount,
          timeAboveThresholdSec: 0,
          timeBelowThresholdSec: 0,
          timeSinceScaleSec: 0,
          pendingServers: 1,
          pendingReadyInSec: resolved.scaleUpDelaySec,
        },
        decision: {
          kind: "scale-out-pending",
          serverCount: state.serverCount,
          readyInSec: resolved.scaleUpDelaySec,
        },
      };
    }
    return {
      state: {
        serverCount: state.serverCount + 1,
        timeAboveThresholdSec: 0,
        timeBelowThresholdSec: 0,
        timeSinceScaleSec: 0,
        pendingServers: 0,
        pendingReadyInSec: 0,
      },
      decision: { kind: "scale-out", serverCount: state.serverCount + 1 },
    };
  }
  if (
    currentUtilization < resolved.scaleInThreshold &&
    timeBelowThresholdSec >= resolved.scaleInSustainSec &&
    cooldownElapsed &&
    state.serverCount > resolved.minServers
  ) {
    return {
      state: {
        serverCount: state.serverCount - 1,
        timeAboveThresholdSec: 0,
        timeBelowThresholdSec: 0,
        timeSinceScaleSec: 0,
        pendingServers: 0,
        pendingReadyInSec: 0,
      },
      decision: { kind: "scale-in", serverCount: state.serverCount - 1 },
    };
  }
  return { state: base, decision: { kind: "none" } };
}
