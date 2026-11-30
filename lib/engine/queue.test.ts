import { describe, expect, it } from 'vitest';
import {
  DEFAULT_QUEUE_CONFIG,
  backpressureFactor,
  consumerCapacityPerStep,
  createQueueState,
  itemFailureProbability,
  processQueueItems,
  queueConfigFromNode,
  queueConfigProblems,
} from '@/lib/engine/queue';

function config(overrides: Partial<typeof DEFAULT_QUEUE_CONFIG> = {}) {
  return { ...DEFAULT_QUEUE_CONFIG, ...overrides };
}

/** A draw that always succeeds (above any failure chance below 1). */
const succeed = () => 1;
/** A draw that always fails. */
const fail = () => 0;

describe('queueConfigFromNode', () => {
  it('fills in defaults and clamps impossible values', () => {
    expect(queueConfigFromNode({})).toEqual(DEFAULT_QUEUE_CONFIG);
    const parsed = queueConfigFromNode({
      consumerCount: 0,
      processingDelayMs: 5000,
      retryLimit: 99,
      backpressureEnabled: 'yes',
    });
    expect(parsed.consumerCount).toBe(1);
    expect(parsed.processingDelayMs).toBe(1000);
    expect(parsed.retryLimit).toBe(10);
    expect(parsed.backpressureEnabled).toBe(false);
  });

  it('names problems with bad values', () => {
    expect(queueConfigProblems({ consumerCount: 0 })).toHaveLength(1);
    expect(queueConfigProblems({ retryLimit: 11 })).toHaveLength(1);
    expect(queueConfigProblems({ backpressureThreshold: 2 })).toHaveLength(1);
    expect(queueConfigProblems({ consumerCount: 4 })).toHaveLength(0);
  });
});

describe('consumerCapacityPerStep', () => {
  it('grows with consumer count and shrinks with processing delay', () => {
    expect(consumerCapacityPerStep(config({ consumerCount: 8 }), 0.05)).toBeCloseTo(40);
    expect(consumerCapacityPerStep(config({ consumerCount: 1 }), 0.05)).toBeCloseTo(5);
    expect(consumerCapacityPerStep(config({ consumerCount: 8, processingDelayMs: 100 }), 0.05)).toBeCloseTo(4);
    expect(consumerCapacityPerStep(config({ consumerCount: 20 }), 0.05)).toBeCloseTo(100);
  });

  it('has no consumer limit when the processing delay is zero', () => {
    expect(consumerCapacityPerStep(config({ processingDelayMs: 0 }), 0.05)).toBe(
      Number.POSITIVE_INFINITY,
    );
  });
});

describe('itemFailureProbability', () => {
  it('is zero inside the timeout and grows past it', () => {
    expect(itemFailureProbability(0, config())).toBe(0);
    expect(itemFailureProbability(2, config())).toBe(0);
    expect(itemFailureProbability(2.5, config())).toBeCloseTo(0.5);
    expect(itemFailureProbability(10, config())).toBe(0.9);
  });
});

describe('backpressureFactor', () => {
  it('lets everything through when backpressure is off', () => {
    expect(backpressureFactor(500, 500, config())).toBe(1);
  });

  it('lets everything through below the threshold', () => {
    const on = config({ backpressureEnabled: true, backpressureThreshold: 0.8 });
    expect(backpressureFactor(399, 500, on)).toBe(1);
    expect(backpressureFactor(400, 500, on)).toBe(1);
  });

  it('slows arrivals past the threshold, down to a quarter at the cap', () => {
    const on = config({ backpressureEnabled: true, backpressureThreshold: 0.8 });
    expect(backpressureFactor(450, 500, on)).toBeCloseTo(0.625);
    expect(backpressureFactor(500, 500, on)).toBe(0.25);
  });
});

describe('processQueueItems', () => {
  it('succeeds every item when nothing fails', () => {
    const result = processQueueItems(
      createQueueState(),
      10,
      [],
      0,
      3,
      5,
      succeed,
    );
    expect(result.succeeded).toBe(10);
    expect(result.deadLettered).toBe(0);
    expect(result.retries).toBe(0);
    expect(result.state.dlqTotal).toBe(0);
  });

  it('retries a bounded number of times, then dead-letters the item', () => {
    // Every attempt fails: with retry limit 3 the item uses 4
    // attempts, and the dead-letter entry records all of them.
    const result = processQueueItems(
      createQueueState(),
      1,
      ['hot-0'],
      1,
      3,
      5,
      fail,
    );
    expect(result.succeeded).toBe(0);
    expect(result.deadLettered).toBe(1);
    expect(result.retries).toBe(3);
    expect(result.state.dlqEntries).toHaveLength(1);
    expect(result.state.dlqEntries[0]?.attempts).toBe(4);
    expect(result.state.dlqEntries[0]?.key).toBe('hot-0');
    expect(result.state.dlqEntries[0]?.failedAtSec).toBe(5);
  });

  it('respects a retry limit of zero: one attempt, then the dead-letter queue', () => {
    const result = processQueueItems(
      createQueueState(),
      2,
      ['a', 'b'],
      1,
      0,
      5,
      fail,
    );
    expect(result.deadLettered).toBe(2);
    expect(result.retries).toBe(0);
    expect(result.state.dlqEntries.map((entry) => entry.attempts)).toEqual([1, 1]);
  });

  it('counts a retry that eventually succeeds', () => {
    // Fail once, then succeed: one retry, no dead letter.
    const draws = [0, 1];
    let index = 0;
    const draw = () => draws[index++] ?? 1;
    const result = processQueueItems(
      createQueueState(),
      1,
      ['hot-0'],
      0.5,
      3,
      5,
      draw,
    );
    expect(result.succeeded).toBe(1);
    expect(result.deadLettered).toBe(0);
    expect(result.retries).toBe(1);
    expect(result.state.retriesTotal).toBe(1);
  });

  it('keeps only the newest dead-letter entries for inspection', () => {
    const result = processQueueItems(
      createQueueState(),
      60,
      Array.from({ length: 60 }, (_, i) => `key-${i}`),
      1,
      0,
      5,
      fail,
    );
    expect(result.state.dlqTotal).toBe(60);
    expect(result.state.dlqEntries).toHaveLength(50);
    expect(result.state.dlqEntries[0]?.key).toBe('key-10');
    expect(result.state.dlqEntries[49]?.key).toBe('key-59');
  });
});
