import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CACHE_CONFIG,
  cacheConfigFromNode,
  cacheConfigProblems,
  cacheHitRate,
  cacheInvalidate,
  cacheLookup,
  cacheTrim,
  cacheWarmUp,
  createCacheState,
  evictionCandidate,
} from '@/lib/engine/cache';

function config(overrides: Partial<typeof DEFAULT_CACHE_CONFIG> = {}) {
  return { ...DEFAULT_CACHE_CONFIG, ...overrides };
}

describe('cacheConfigFromNode', () => {
  it('fills in defaults and clamps impossible values', () => {
    expect(cacheConfigFromNode({})).toEqual(DEFAULT_CACHE_CONFIG);
    const parsed = cacheConfigFromNode({
      capacity: 0,
      ttlSec: 99999,
      evictionPolicy: 'bogus',
      failed: 'yes',
    });
    expect(parsed.capacity).toBe(1);
    expect(parsed.ttlSec).toBe(3600);
    expect(parsed.evictionPolicy).toBe('lru');
    expect(parsed.failed).toBe(false);
  });

  it('names problems with bad values', () => {
    expect(cacheConfigProblems({ capacity: 0 })).toHaveLength(1);
    expect(cacheConfigProblems({ ttlSec: -1 })).toHaveLength(1);
    expect(cacheConfigProblems({ evictionPolicy: 'random' })).toHaveLength(1);
    expect(cacheConfigProblems({ failed: 1 })).toHaveLength(1);
    expect(cacheConfigProblems({ capacity: 50, ttlSec: 60 })).toHaveLength(0);
  });
});

describe('cacheLookup', () => {
  it('hits a key it has seen and never counts it as a miss', () => {
    let state = createCacheState(config(), 0, false);
    const first = cacheLookup(state, 'hot-0', 0, config());
    expect(first.hit).toBe(false);
    state = first.state;
    const second = cacheLookup(state, 'hot-0', 0.05, config());
    expect(second.hit).toBe(true);
    expect(second.state.hits).toBe(1);
    expect(second.state.misses).toBe(1);
  });

  it('misses a key it has never seen and inserts it', () => {
    const state = createCacheState(config(), 0, false);
    const result = cacheLookup(state, 'cold-1', 0, config());
    expect(result.hit).toBe(false);
    expect(result.state.entries).toHaveLength(1);
    expect(result.state.entries[0]?.key).toBe('cold-1');
  });

  it('routes every lookup to a miss while the cache is failed', () => {
    const state = createCacheState(config({ failed: true }), 0, false);
    const first = cacheLookup(state, 'hot-0', 0, config({ failed: true }));
    expect(first.hit).toBe(false);
    expect(first.state.entries).toHaveLength(0);
    const second = cacheLookup(first.state, 'hot-0', 0.05, config({ failed: true }));
    expect(second.hit).toBe(false);
    expect(cacheHitRate(second.state)).toBe(0);
  });

  it('treats an expired entry as a miss and replaces it', () => {
    let state = createCacheState(config({ ttlSec: 1 }), 0, false);
    state = cacheLookup(state, 'hot-0', 0, config({ ttlSec: 1 })).state;
    // A hit refreshes the TTL, so the entry lives 1s from the
    // last use (0.5s), not from the insert.
    const fresh = cacheLookup(state, 'hot-0', 0.5, config({ ttlSec: 1 }));
    expect(fresh.hit).toBe(true);
    const expired = cacheLookup(state, 'hot-0', 1.6, config({ ttlSec: 1 }));
    expect(expired.hit).toBe(false);
    expect(expired.state.entries).toHaveLength(1);
  });

  it('expires entries at once when the TTL is zero', () => {
    let state = createCacheState(config({ ttlSec: 0 }), 0, false);
    state = cacheLookup(state, 'hot-0', 0, config({ ttlSec: 0 })).state;
    const again = cacheLookup(state, 'hot-0', 0.05, config({ ttlSec: 0 }));
    expect(again.hit).toBe(false);
  });
});

describe('eviction', () => {
  it('LRU evicts the least recently used entry', () => {
    let state = createCacheState(config({ capacity: 2 }), 0, false);
    state = cacheLookup(state, 'a', 0, config({ capacity: 2 })).state;
    state = cacheLookup(state, 'b', 0, config({ capacity: 2 })).state;
    // Touch 'a' so 'b' is the least recently used.
    state = cacheLookup(state, 'a', 0, config({ capacity: 2 })).state;
    const result = cacheLookup(state, 'c', 0, config({ capacity: 2 }));
    expect(result.evicted).toBe(1);
    expect(result.state.entries.map((entry) => entry.key).sort()).toEqual(['a', 'c']);
    expect(result.state.evictions).toBe(1);
  });

  it('LFU evicts the least frequently used entry', () => {
    let state = createCacheState(config({ capacity: 2, evictionPolicy: 'lfu' }), 0, false);
    const cfg = config({ capacity: 2, evictionPolicy: 'lfu' });
    state = cacheLookup(state, 'a', 0, cfg).state;
    state = cacheLookup(state, 'b', 0, cfg).state;
    // 'a' is used twice, 'b' once: 'b' goes first.
    state = cacheLookup(state, 'a', 0, cfg).state;
    const result = cacheLookup(state, 'c', 0, cfg);
    expect(result.state.entries.map((entry) => entry.key).sort()).toEqual(['a', 'c']);
  });

  it('FIFO evicts the oldest inserted entry', () => {
    let state = createCacheState(config({ capacity: 2, evictionPolicy: 'fifo' }), 0, false);
    const cfg = config({ capacity: 2, evictionPolicy: 'fifo' });
    state = cacheLookup(state, 'a', 0, cfg).state;
    state = cacheLookup(state, 'b', 0, cfg).state;
    // Touching 'a' does not save it under FIFO: it was inserted first.
    state = cacheLookup(state, 'a', 0, cfg).state;
    const result = cacheLookup(state, 'c', 0, cfg);
    expect(result.state.entries.map((entry) => entry.key).sort()).toEqual(['b', 'c']);
  });

  it('evictionCandidate picks by policy on a known set', () => {
    const entries = [
      { key: 'a', insertedAtSec: 0, insertedSeq: 1, lastUsedSeq: 3, useCount: 5 },
      { key: 'b', insertedAtSec: 0, insertedSeq: 2, lastUsedSeq: 1, useCount: 1 },
      { key: 'c', insertedAtSec: 0, insertedSeq: 3, lastUsedSeq: 2, useCount: 1 },
    ];
    expect(evictionCandidate(entries, 'lru')?.key).toBe('b');
    // 'b' and 'c' tie on use count; 'b' was used least recently.
    expect(evictionCandidate(entries, 'lfu')?.key).toBe('b');
    expect(evictionCandidate(entries, 'fifo')?.key).toBe('a');
  });

  it('trims entries back to a shrunken capacity', () => {
    let state = createCacheState(config({ capacity: 3 }), 0, false);
    for (const key of ['a', 'b', 'c']) {
      state = cacheLookup(state, key, 0, config({ capacity: 3 })).state;
    }
    const trimmed = cacheTrim(state, config({ capacity: 1 }));
    expect(trimmed.entries).toHaveLength(1);
    expect(trimmed.evictions).toBe(2);
  });
});

describe('invalidation and warm-up', () => {
  it('invalidation drops only the matching entries', () => {
    let state = createCacheState(config(), 0, false);
    for (const key of ['hot-0', 'hot-1', 'cold-1']) {
      state = cacheLookup(state, key, 0, config()).state;
    }
    const { state: next, removed } = cacheInvalidate(state, 'hot-');
    expect(removed).toBe(2);
    expect(next.entries.map((entry) => entry.key)).toEqual(['cold-1']);
    expect(next.invalidations).toBe(2);
    // The invalidated keys miss again on the next lookup.
    expect(cacheLookup(next, 'hot-0', 0.05, config()).hit).toBe(false);
    expect(cacheLookup(next, 'cold-1', 0.05, config()).hit).toBe(true);
  });

  it('invalidation with "all" empties the cache', () => {
    let state = createCacheState(config(), 0, false);
    state = cacheLookup(state, 'hot-0', 0, config()).state;
    const { state: next, removed } = cacheInvalidate(state, 'all');
    expect(removed).toBe(1);
    expect(next.entries).toHaveLength(0);
  });

  it('warm-up pre-fills entries before traffic arrives', () => {
    const warmed = createCacheState(config(), 0, true);
    expect(warmed.entries.map((entry) => entry.key)).toEqual([
      'hot-0',
      'hot-1',
      'hot-2',
    ]);
    expect(warmed.misses).toBe(0);
    expect(cacheLookup(warmed, 'hot-0', 0.05, config()).hit).toBe(true);
    const cold = createCacheState(config(), 0, false);
    expect(cacheLookup(cold, 'hot-0', 0.05, config()).hit).toBe(false);
  });

  it('warm-up does not duplicate keys that are already present', () => {
    let state = createCacheState(config(), 0, false);
    state = cacheLookup(state, 'hot-0', 0, config()).state;
    const warmed = cacheWarmUp(state, ['hot-0', 'hot-1'], 0.05, config());
    expect(warmed.entries).toHaveLength(2);
  });

  it('reports the measured hit rate over the whole run', () => {
    let state = createCacheState(config(), 0, false);
    state = cacheLookup(state, 'a', 0, config()).state;
    state = cacheLookup(state, 'a', 0, config()).state;
    state = cacheLookup(state, 'b', 0, config()).state;
    expect(cacheHitRate(state)).toBeCloseTo(1 / 3);
  });
});
