/*
 * Traffic Generator: the load shape a simulation runs under.
 *
 * A profile is a plain description of how offered load changes
 * over scenario time — a flat rate, a spike window, a ramp, bursts,
 * a decline, or seeded random jitter — plus the shape of the
 * requests themselves (read/write ratio, request size, concurrent
 * users). The generator is a pure function of (profile, timeSec):
 * same profile and same time always give the same load, and the
 * random profile draws from a seeded generator keyed by the time
 * step, never from Math.random, so a whole run replays exactly.
 *
 * The scenario scripts in `model.ts` own the failure behaviour
 * (database down, cache hit rate, replication lag); the profile
 * owns the load curve. Each scenario maps to one default profile,
 * so the scenarios keep the load they always had — the spike
 * scenario is a spike profile with a 10s–30s window at four times
 * the base rate, the overload scenarios are sustained profiles —
 * and a learner can then pick a different profile while the
 * scenario's failure script still applies.
 */

import { createSeededRandom } from "@/lib/engine/random";
import type { ScenarioId } from "@/lib/engine/model";

/** The load shapes the generator can produce. */
export type TrafficProfileKind =
  | "normal"
  | "low"
  | "high"
  | "spike"
  | "sustained"
  | "decline"
  | "burst"
  | "ramp"
  | "random";

/** One load shape per kind, for the profile picker. */
export const TRAFFIC_PROFILE_KINDS: TrafficProfileKind[] = [
  "normal",
  "low",
  "high",
  "spike",
  "sustained",
  "decline",
  "burst",
  "ramp",
  "random",
];

/** Plain-language label for a profile kind. */
export function trafficProfileLabel(kind: TrafficProfileKind): string {
  switch (kind) {
    case "normal":
      return "Normal";
    case "low":
      return "Low";
    case "high":
      return "High";
    case "spike":
      return "Spike";
    case "sustained":
      return "Sustained high";
    case "decline":
      return "Decline";
    case "burst":
      return "Burst";
    case "ramp":
      return "Ramp up";
    case "random":
      return "Random";
  }
}

/** Requests one simulated user makes per second, on average. */
export const REQUESTS_PER_USER_PER_SEC = 1;
/** How often the random profile draws a new jitter value, in seconds. */
export const RANDOM_STEP_SEC = 0.5;
/** The random profile swings the load this far either side of the base rate. */
export const RANDOM_JITTER = 0.5;
/** Low load is a quarter of the base rate; high load is double. */
export const LOW_LOAD_FACTOR = 0.25;
export const HIGH_LOAD_FACTOR = 2;
/** A decline settles at a quarter of the base rate. */
export const DECLINE_END_FACTOR = 0.25;
/** Default spike window, in scenario seconds — the same window the spike scenario always used. */
export const DEFAULT_SPIKE_START_SEC = 10;
export const DEFAULT_SPIKE_END_SEC = 30;
/** Default spike peak: four times the base rate. */
export const SPIKE_PEAK_FACTOR = 4;
/** Default burst shape: a short burst every few seconds. */
export const DEFAULT_BURST_INTERVAL_SEC = 5;
export const DEFAULT_BURST_DURATION_SEC = 1;
/** Default ramp: this long to climb from the base rate to the peak. */
export const DEFAULT_RAMP_SECONDS = 20;
/** Default seed, matching the engine default. */
export const DEFAULT_TRAFFIC_SEED = 1;

/** A complete description of the load a run generates. */
export interface TrafficProfile {
  kind: TrafficProfileKind;
  /** Load at rest, in requests per second. */
  baseRps: number;
  /** Ceiling for spike, sustained, burst, and ramp profiles. */
  peakRps: number;
  /** Spike window, in scenario seconds. */
  windowStartSec: number;
  windowEndSec: number;
  /** Seconds a ramp takes to climb from base to peak. */
  rampSeconds: number;
  /** Burst cycle: one burst this often, lasting this long. */
  burstIntervalSec: number;
  burstDurationSec: number;
  /** Seed for the random profile. */
  seed: number;
  /** Share of requests that are reads (0..1); the rest are writes. */
  readRatio: number;
  /** Average request size, in kilobytes. */
  requestSizeKb: number;
  /** Simulated users generating the load. */
  concurrentUsers: number;
}

/** The load the generator produces at one moment in scenario time. */
export interface TrafficLoad {
  offeredRps: number;
  readRatio: number;
  requestSizeKb: number;
  concurrentUsers: number;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function finiteNumber(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * A profile with impossible values cleaned up: negative rates
 * become 0, the read ratio is clamped to 0..1, counts are whole
 * numbers, and a window that ends before it starts is emptied.
 * The generator never trusts raw input to keep its math finite.
 */
export function safeTrafficProfile(profile: TrafficProfile): TrafficProfile {
  const baseRps = Math.max(0, finiteNumber(profile.baseRps, 0));
  const windowStartSec = Math.max(0, finiteNumber(profile.windowStartSec, 0));
  return {
    kind: profile.kind,
    baseRps,
    peakRps: Math.max(0, finiteNumber(profile.peakRps, baseRps)),
    windowStartSec,
    windowEndSec: Math.max(
      windowStartSec,
      finiteNumber(profile.windowEndSec, windowStartSec),
    ),
    rampSeconds: Math.max(0, finiteNumber(profile.rampSeconds, 0)),
    burstIntervalSec: Math.max(0.1, finiteNumber(profile.burstIntervalSec, 1)),
    burstDurationSec: Math.max(0, finiteNumber(profile.burstDurationSec, 0)),
    seed: Math.floor(finiteNumber(profile.seed, DEFAULT_TRAFFIC_SEED)),
    readRatio: clamp01(finiteNumber(profile.readRatio, 1)),
    requestSizeKb: Math.max(0, finiteNumber(profile.requestSizeKb, 1)),
    concurrentUsers: Math.max(
      0,
      Math.floor(finiteNumber(profile.concurrentUsers, baseRps)),
    ),
  };
}

/** The default profile for a plain base rate: flat, all reads, 1 KB requests. */
export function defaultTrafficProfile(baseRps: number): TrafficProfile {
  const safeBase = Math.max(0, finiteNumber(baseRps, 0));
  return {
    kind: "normal",
    baseRps: safeBase,
    peakRps: safeBase,
    windowStartSec: DEFAULT_SPIKE_START_SEC,
    windowEndSec: DEFAULT_SPIKE_END_SEC,
    rampSeconds: DEFAULT_RAMP_SECONDS,
    burstIntervalSec: DEFAULT_BURST_INTERVAL_SEC,
    burstDurationSec: DEFAULT_BURST_DURATION_SEC,
    seed: DEFAULT_TRAFFIC_SEED,
    readRatio: 1,
    requestSizeKb: 1,
    concurrentUsers: Math.round(safeBase / REQUESTS_PER_USER_PER_SEC),
  };
}

/**
 * The load profile each scenario runs under by default. The spike
 * and overload scenarios keep the load curves they always had;
 * the failure scenarios run at the normal rate and let their
 * failure script do the work.
 */
export function profileForScenario(
  scenario: ScenarioId,
  baseRps: number,
): TrafficProfile {
  const profile = defaultTrafficProfile(baseRps);
  switch (scenario) {
    case "traffic-spike":
      return {
        ...profile,
        kind: "spike",
        peakRps: baseRps * SPIKE_PEAK_FACTOR,
      };
    case "server-overload":
    case "autoscaling":
    case "queue-congestion":
      return { ...profile, kind: "sustained", peakRps: baseRps };
    default:
      return profile;
  }
}

/**
 * The offered load at one moment in scenario time. Every kind is
 * a plain function of time, except random, which draws one jitter
 * value per half-second step from a generator seeded by the profile
 * seed and the step index — so the same seed gives the same jitter
 * at the same time on every run, with no state to carry.
 */
export function trafficAt(profile: TrafficProfile, timeSec: number): TrafficLoad {
  const safe = safeTrafficProfile(profile);
  const time = Math.max(0, finiteNumber(timeSec, 0));
  let offeredRps = safe.baseRps;
  switch (safe.kind) {
    case "normal":
      offeredRps = safe.baseRps;
      break;
    case "low":
      offeredRps = safe.baseRps * LOW_LOAD_FACTOR;
      break;
    case "high":
      offeredRps = safe.baseRps * HIGH_LOAD_FACTOR;
      break;
    case "spike":
      offeredRps =
        time >= safe.windowStartSec && time < safe.windowEndSec
          ? safe.peakRps
          : safe.baseRps;
      break;
    case "sustained":
      offeredRps = safe.peakRps;
      break;
    case "decline": {
      if (safe.rampSeconds <= 0) {
        offeredRps = safe.baseRps * DECLINE_END_FACTOR;
      } else {
        const progress = Math.min(1, time / safe.rampSeconds);
        offeredRps =
          safe.baseRps * (1 - progress * (1 - DECLINE_END_FACTOR));
      }
      break;
    }
    case "burst": {
      const inCycle = time % safe.burstIntervalSec;
      offeredRps =
        inCycle < safe.burstDurationSec ? safe.peakRps : safe.baseRps;
      break;
    }
    case "ramp": {
      if (safe.rampSeconds <= 0) {
        offeredRps = safe.peakRps;
      } else {
        const progress = Math.min(1, time / safe.rampSeconds);
        offeredRps = safe.baseRps + progress * (safe.peakRps - safe.baseRps);
      }
      break;
    }
    case "random": {
      const stepIndex = Math.floor(time / RANDOM_STEP_SEC);
      const draw = createSeededRandom(safe.seed * 1000003 + stepIndex);
      const jitter = (draw() * 2 - 1) * RANDOM_JITTER;
      offeredRps = Math.max(0, safe.baseRps * (1 + jitter));
      break;
    }
  }
  return {
    offeredRps,
    readRatio: safe.readRatio,
    requestSizeKb: safe.requestSizeKb,
    concurrentUsers:
      safe.concurrentUsers > 0
        ? safe.concurrentUsers
        : Math.round(offeredRps / REQUESTS_PER_USER_PER_SEC),
  };
}
