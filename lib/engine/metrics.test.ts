import { describe, expect, it } from 'vitest';
import {
  LATENCY_BUCKETS_MS,
  collectMetrics,
  latencyHistogram,
  percentile,
  windowedErrorRate,
} from '@/lib/engine/metrics';
import {
  DEFAULT_PARAMS,
  createInitialState,
  deriveMetrics,
} from '@/lib/engine/model';
import type { NodeRuntime } from '@/lib/engine/runtime';

describe('percentile', () => {
  it('returns known percentiles on a known distribution', () => {
    const values = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    expect(percentile(values, 50)).toBe(50);
    expect(percentile(values, 95)).toBe(100);
    expect(percentile(values, 0)).toBe(10);
    expect(percentile(values, 100)).toBe(100);
  });

  it('returns 0 for an empty list instead of NaN', () => {
    expect(percentile([], 50)).toBe(0);
  });
});

describe('latencyHistogram', () => {
  it('counts samples into the named buckets', () => {
    const buckets = latencyHistogram([10, 60, 150, 300, 700, 2000]);
    expect(buckets.map((bucket) => bucket.count)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(buckets.map((bucket) => bucket.upToMs)).toEqual([
      ...LATENCY_BUCKETS_MS,
      null,
    ]);
  });

  it('is empty when there are no samples', () => {
    const buckets = latencyHistogram([]);
    expect(buckets.every((bucket) => bucket.count === 0)).toBe(true);
  });
});

describe('windowedErrorRate', () => {
  it('is failed over all resolved outcomes in the window', () => {
    expect(windowedErrorRate(80, 20)).toBe(0.2);
    expect(windowedErrorRate(0, 10)).toBe(1);
  });

  it('is 0 when the window has no outcomes', () => {
    expect(windowedErrorRate(0, 0)).toBe(0);
  });
});

describe('collectMetrics', () => {
  function nodes(): NodeRuntime[] {
    return [
      {
        id: 'servers',
        type: 'server-pool',
        status: 'healthy',
        loadRps: 100,
        utilization: 0.5,
        queueDepth: 0,
        serverCount: 2,
        cacheHitRate: 0.8,
        dbFailed: false,
        replicationLagMs: 0,
        droppedTotal: 0,
        servedTotal: 100,
        overloaded: false,
        perServerRps: [50, 50],
        failureKind: null,
        failureStatus: null,
        recoveringReadyInSec: 0,
      },
    ];
  }

  it('adds per-node numbers, percentiles, a histogram, and bytes per second', () => {
    const state = createInitialState(DEFAULT_PARAMS);
    // Served rate is measured by the engine; give this state a measured rate to aggregate.
    const measured = { ...state, servedRps: 100 };
    const base = deriveMetrics(measured, DEFAULT_PARAMS);
    const samples = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    const extended = collectMetrics(base, nodes(), samples, {
      ...measured,
      requestSizeKb: 2,
    });
    expect(extended.perNode.servers?.loadRps).toBe(100);
    expect(extended.perNode.servers?.serverCount).toBe(2);
    expect(extended.latencyP50Ms).toBe(50);
    expect(extended.latencyP95Ms).toBe(100);
    expect(extended.latencyHistogram.reduce((sum, bucket) => sum + bucket.count, 0)).toBe(10);
    // 100 req/s served at 2 KB each.
    expect(extended.bytesPerSec).toBeCloseTo(100 * 2 * 1024);
  });

  it('keeps the aggregate metrics unchanged', () => {
    const state = createInitialState(DEFAULT_PARAMS);
    const base = deriveMetrics(state, DEFAULT_PARAMS);
    const extended = collectMetrics(base, nodes(), [25], state);
    expect(extended.offeredRps).toBe(base.offeredRps);
    expect(extended.latencyMs).toBe(base.latencyMs);
    expect(extended.errorRate).toBe(base.errorRate);
  });
});
