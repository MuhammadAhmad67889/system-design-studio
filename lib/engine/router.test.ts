import { describe, expect, it } from 'vitest';
import {
  createRouter,
  hashKey,
  resizeRouter,
  routeBatch,
  routeSingle,
  releaseConnections,
  recordServed,
} from '@/lib/engine/router';

describe('routeSingle', () => {
  it('round-robin cycles through the servers in order', () => {
    let router = createRouter('round-robin', 3);
    const picks: number[] = [];
    for (let i = 0; i < 7; i += 1) {
      const result = routeSingle(router, `key-${i}`, 3);
      picks.push(result.serverIndex);
      router = result.state;
    }
    expect(picks).toEqual([0, 1, 2, 0, 1, 2, 0]);
  });

  it('least-connections picks the server with the fewest in flight', () => {
    const router = {
      ...createRouter('least-connections', 3),
      connections: [5, 1, 3],
    };
    const result = routeSingle(router, 'any-key', 3);
    expect(result.serverIndex).toBe(1);
    expect(result.state.connections).toEqual([5, 2, 3]);
  });

  it('least-connections breaks ties on the lowest index, so the choice is stable', () => {
    const router = createRouter('least-connections', 3);
    const result = routeSingle(router, 'any-key', 3);
    expect(result.serverIndex).toBe(0);
  });

  it('hash pins the same key to the same server every time', () => {
    let router = createRouter('hash', 4);
    const picks: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const result = routeSingle(router, 'hot-user', 4);
      picks.push(result.serverIndex);
      router = result.state;
    }
    expect(new Set(picks).size).toBe(1);
  });

  it('hash spreads different keys across servers', () => {
    let router = createRouter('hash', 4);
    const picks = new Set<number>();
    for (let i = 0; i < 20; i += 1) {
      const result = routeSingle(router, `user-${i}`, 4);
      picks.add(result.serverIndex);
      router = result.state;
    }
    expect(picks.size).toBeGreaterThan(1);
  });

  it('returns -1 with no servers to route to', () => {
    const router = createRouter('round-robin', 0);
    const result = routeSingle(router, 'key', 0);
    expect(result.serverIndex).toBe(-1);
  });

  it('is deterministic: the same decisions from the same starting state', () => {
    const run = () => {
      let router = createRouter('least-connections', 3);
      const picks: number[] = [];
      for (let i = 0; i < 10; i += 1) {
        const result = routeSingle(router, `key-${i % 3}`, 3);
        picks.push(result.serverIndex);
        router = result.state;
      }
      return picks;
    };
    expect(run()).toEqual(run());
  });
});

describe('hashKey', () => {
  it('gives the same number for the same key and different numbers for different keys', () => {
    expect(hashKey('hot-0')).toBe(hashKey('hot-0'));
    expect(hashKey('hot-0')).not.toBe(hashKey('hot-1'));
  });
});

describe('routeBatch', () => {
  it('accounts for every request in the batch', () => {
    const router = createRouter('round-robin', 3);
    const { perServerCounts } = routeBatch(router, 90, ['a', 'b', 'c'], 3);
    expect(perServerCounts.reduce((sum, count) => sum + count, 0)).toBe(90);
  });

  it('round-robin spreads a batch evenly across the servers', () => {
    const router = createRouter('round-robin', 3);
    const { perServerCounts } = routeBatch(router, 90, ['a', 'b', 'c'], 3);
    expect(perServerCounts).toEqual([30, 30, 30]);
  });

  it('hash pins a skewed key set onto one server', () => {
    const router = createRouter('hash', 4);
    const { perServerCounts } = routeBatch(router, 100, ['same-key'], 4);
    const max = Math.max(...perServerCounts);
    expect(max).toBe(100);
  });

  it('routes an unkeyed batch as one decision', () => {
    const router = createRouter('round-robin', 2);
    const { perServerCounts } = routeBatch(router, 10, [], 2);
    expect(perServerCounts.reduce((sum, count) => sum + count, 0)).toBe(10);
  });
});

describe('resizeRouter', () => {
  it('keeps existing counts and starts new servers at zero', () => {
    const router = {
      ...createRouter('round-robin', 2),
      connections: [4, 2],
      perServerServedTotal: [100, 50],
    };
    const resized = resizeRouter(router, 4);
    expect(resized.connections).toEqual([4, 2, 0, 0]);
    expect(resized.perServerServedTotal).toEqual([100, 50, 0, 0]);
  });
});

describe('releaseConnections and recordServed', () => {
  it('drains served work from the in-flight counts, never below zero', () => {
    const router = {
      ...createRouter('round-robin', 2),
      connections: [3, 1],
    };
    const released = releaseConnections(router, [5, 0.5]);
    expect(released.connections).toEqual([0, 0.5]);
  });

  it('adds served work to the per-server totals', () => {
    const router = createRouter('round-robin', 2);
    const recorded = recordServed(router, [10, 20]);
    expect(recorded.perServerServedTotal).toEqual([10, 20]);
  });
});
