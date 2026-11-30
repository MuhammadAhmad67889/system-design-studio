/*
 * Queue behaviour: consumers, processing delays, retry, the
 * dead-letter queue, and backpressure.
 *
 * Consumers are the workers that pick items off the queue: each
 * one finishes one item per processing delay, so the queue's
 * drain rate is consumers over delay — more consumers drain a
 * backlog faster, fewer drain it slower. Every request the
 * queue hands out waits one processing delay, which adds to
 * end-to-end latency.
 *
 * Processing fails when an item has waited too long: past the
 * item timeout, the failure chance grows with the wait, so a
 * healthy queue loses nothing and a congested one starts
 * failing items. A failed item is retried, up to the retry
 * limit, and an item that fails every attempt lands in the
 * dead-letter queue, where it stays visible with its key, its
 * attempt count, and the time it failed. Retries happen at
 * once, inside the same step — the queue does not model a
 * retry delay, only the bounded attempt count.
 *
 * Backpressure is the queue defending itself: once the depth
 * passes the threshold, new arrivals are slowed in proportion
 * to how full the queue is, so the offered load actually drops
 * instead of piling up to the cap.
 */

export interface QueueConfig {
  /** Workers picking items off the queue. */
  consumerCount: number;
  /** Milliseconds one consumer spends on one item. */
  processingDelayMs: number;
  /** Retries after the first failed attempt, before the dead-letter queue. */
  retryLimit: number;
  /** When true, arrivals slow as the queue fills. */
  backpressureEnabled: boolean;
  /** Depth, as a share of the cap, where backpressure starts. */
  backpressureThreshold: number;
  /** Seconds an item may wait before it starts failing. */
  itemTimeoutSec: number;
}

/** The queue's defaults, used when the node config says nothing. */
export const DEFAULT_QUEUE_CONFIG: QueueConfig = {
  consumerCount: 8,
  processingDelayMs: 10,
  retryLimit: 3,
  backpressureEnabled: false,
  backpressureThreshold: 0.8,
  itemTimeoutSec: 2,
};

/** Bounds the config values are clamped to. */
export const QUEUE_CONSUMERS_MIN = 1;
export const QUEUE_CONSUMERS_MAX = 64;
export const QUEUE_DELAY_MIN_MS = 0;
export const QUEUE_DELAY_MAX_MS = 1000;
export const QUEUE_RETRY_MIN = 0;
export const QUEUE_RETRY_MAX = 10;
export const QUEUE_THRESHOLD_MIN = 0;
export const QUEUE_THRESHOLD_MAX = 1;
export const QUEUE_TIMEOUT_MIN_SEC = 0;
export const QUEUE_TIMEOUT_MAX_SEC = 60;

/** Most dead-letter entries kept for inspection; the count itself is unbounded. */
export const DLQ_ENTRIES_CAP = 50;

/** One item that exhausted its retries. */
export interface DlqEntry {
  id: string;
  key: string;
  attempts: number;
  failedAtSec: number;
}

/** The queue's live state, carried by the engine. */
export interface QueueState {
  /** Items that failed every attempt, in total. */
  dlqTotal: number;
  /** Dead-letter entries kept for inspection, oldest first. */
  dlqEntries: DlqEntry[];
  /** Retry attempts in total (not counting first attempts). */
  retriesTotal: number;
  /** Arrivals turned away by backpressure, in total. */
  shedTotal: number;
  /** True while backpressure is slowing arrivals. */
  shedding: boolean;
  /** Counter for dead-letter entry ids. */
  nextDlqId: number;
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.floor(value)));
}

/**
 * Read a queue config out of a topology node's free-form config
 * record, filling in defaults and clamping impossible values.
 */
export function queueConfigFromNode(
  config: Record<string, unknown>,
): QueueConfig {
  return {
    consumerCount: clampInt(
      finiteNumber(config.consumerCount, DEFAULT_QUEUE_CONFIG.consumerCount),
      QUEUE_CONSUMERS_MIN,
      QUEUE_CONSUMERS_MAX,
    ),
    processingDelayMs: Math.min(
      QUEUE_DELAY_MAX_MS,
      Math.max(
        QUEUE_DELAY_MIN_MS,
        finiteNumber(config.processingDelayMs, DEFAULT_QUEUE_CONFIG.processingDelayMs),
      ),
    ),
    retryLimit: clampInt(
      finiteNumber(config.retryLimit, DEFAULT_QUEUE_CONFIG.retryLimit),
      QUEUE_RETRY_MIN,
      QUEUE_RETRY_MAX,
    ),
    backpressureEnabled: config.backpressureEnabled === true,
    backpressureThreshold: Math.min(
      QUEUE_THRESHOLD_MAX,
      Math.max(
        QUEUE_THRESHOLD_MIN,
        finiteNumber(
          config.backpressureThreshold,
          DEFAULT_QUEUE_CONFIG.backpressureThreshold,
        ),
      ),
    ),
    itemTimeoutSec: Math.min(
      QUEUE_TIMEOUT_MAX_SEC,
      Math.max(
        QUEUE_TIMEOUT_MIN_SEC,
        finiteNumber(config.itemTimeoutSec, DEFAULT_QUEUE_CONFIG.itemTimeoutSec),
      ),
    ),
  };
}

/** Plain-language problems with a queue config, empty when it is usable. */
export function queueConfigProblems(config: Record<string, unknown>): string[] {
  const problems: string[] = [];
  const check = (key: string, min: number, max: number, label: string) => {
    const value = config[key];
    if (value === undefined) return;
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < min ||
      value > max
    ) {
      problems.push(`${label} must be between ${min} and ${max}.`);
    }
  };
  check("consumerCount", QUEUE_CONSUMERS_MIN, QUEUE_CONSUMERS_MAX, "Consumer count");
  check("processingDelayMs", QUEUE_DELAY_MIN_MS, QUEUE_DELAY_MAX_MS, "Processing delay");
  check("retryLimit", QUEUE_RETRY_MIN, QUEUE_RETRY_MAX, "Retry limit");
  check(
    "backpressureThreshold",
    QUEUE_THRESHOLD_MIN,
    QUEUE_THRESHOLD_MAX,
    "Backpressure threshold",
  );
  check("itemTimeoutSec", QUEUE_TIMEOUT_MIN_SEC, QUEUE_TIMEOUT_MAX_SEC, "Item timeout");
  if (
    config.backpressureEnabled !== undefined &&
    typeof config.backpressureEnabled !== "boolean"
  ) {
    problems.push("Backpressure flag must be a boolean.");
  }
  return problems;
}

/** A fresh queue state. */
export function createQueueState(): QueueState {
  return {
    dlqTotal: 0,
    dlqEntries: [],
    retriesTotal: 0,
    shedTotal: 0,
    shedding: false,
    nextDlqId: 0,
  };
}

/**
 * How many items the consumers finish in one step: each
 * consumer finishes one item per processing delay. A zero delay
 * means no consumer limit — the servers are the bottleneck.
 */
export function consumerCapacityPerStep(
  config: QueueConfig,
  dtSec: number,
): number {
  if (config.processingDelayMs <= 0) return Number.POSITIVE_INFINITY;
  return (config.consumerCount * dtSec) / (config.processingDelayMs / 1000);
}

/**
 * The chance one processing attempt fails, from how long the
 * item waited. Inside the timeout nothing fails; past it the
 * chance grows with the extra wait, up to 0.9. A healthy queue
 * (no wait) loses nothing.
 */
export function itemFailureProbability(waitSec: number, config: QueueConfig): number {
  const extra = waitSec - config.itemTimeoutSec;
  if (extra <= 0) return 0;
  return Math.min(0.9, extra);
}

/**
 * The share of arrivals backpressure lets through at this
 * depth: full flow below the threshold, then falling linearly
 * to a quarter of the flow at the cap. Disabled backpressure
 * always lets everything through.
 */
export function backpressureFactor(
  queueDepth: number,
  maxQueue: number,
  config: QueueConfig,
): number {
  if (!config.backpressureEnabled) return 1;
  if (maxQueue <= 0) return 1;
  const thresholdDepth = config.backpressureThreshold * maxQueue;
  if (queueDepth < thresholdDepth) return 1;
  const progress = (queueDepth - thresholdDepth) / Math.max(1, maxQueue - thresholdDepth);
  return Math.max(0.25, 1 - 0.75 * progress);
}

export interface ProcessItemsResult {
  state: QueueState;
  /** Items that succeeded and leave the queue served. */
  succeeded: number;
  /** Items that failed every attempt and left for the dead-letter queue. */
  deadLettered: number;
  /** Retry attempts used this step. */
  retries: number;
  /** Positions, in the input order, of the items that succeeded. */
  succeededIndices: number[];
}

/**
 * Process `count` items, one attempt at a time. Each attempt
 * draws from `draw` (a seeded draw in [0, 1)): below the
 * failure chance the attempt fails and the item is retried,
 * up to the retry limit; an item that fails every attempt
 * lands in the dead-letter queue with its key. `keys` gives
 * each item its key for the dead-letter entries; missing keys
 * are named by position.
 */
export function processQueueItems(
  state: QueueState,
  count: number,
  keys: string[],
  failureProbability: number,
  retryLimit: number,
  timeSec: number,
  draw: () => number,
): ProcessItemsResult {
  let succeeded = 0;
  let deadLettered = 0;
  let retries = 0;
  let nextDlqId = state.nextDlqId;
  const dlqEntries = [...state.dlqEntries];
  const succeededIndices: number[] = [];
  const attempts = Math.max(0, retryLimit) + 1;
  for (let i = 0; i < count; i += 1) {
    let failed = false;
    let used = 0;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      used = attempt + 1;
      if (draw() >= failureProbability) {
        failed = false;
        break;
      }
      failed = true;
      if (attempt + 1 < attempts) {
        retries += 1;
      }
    }
    if (failed) {
      deadLettered += 1;
      dlqEntries.push({
        id: `msg-${nextDlqId}`,
        key: keys[i] ?? `msg-${nextDlqId}`,
        attempts: used,
        failedAtSec: timeSec,
      });
      nextDlqId += 1;
    } else {
      succeeded += 1;
      succeededIndices.push(i);
    }
  }
  return {
    state: {
      ...state,
      dlqTotal: state.dlqTotal + deadLettered,
      dlqEntries: dlqEntries.slice(-DLQ_ENTRIES_CAP),
      retriesTotal: state.retriesTotal + retries,
      nextDlqId,
    },
    succeeded,
    deadLettered,
    retries,
    succeededIndices,
  };
}
