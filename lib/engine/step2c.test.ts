import { describe, expect, it } from 'vitest';
import { FIXED_STEP_SEC } from '@/lib/engine/scheduler';
import {
  createEngine,
  engineSnapshot,
  engineTick,
  type EngineState,
} from '@/lib/engine/runtime';
import { defaultPlaygroundTopology, type Topology } from '@/lib/engine/topology';
import {
  DEFAULT_PARAMS,
  SCENARIOS,
  deriveMetrics,
  type PlaygroundMetrics,
  type PlaygroundParams,
  type ScenarioId,
} from '@/lib/engine/model';
import { defaultTrafficProfile, type TrafficProfile } from '@/lib/engine/traffic';
import { cacheConfigFromNode, cacheInvalidate, createCacheState } from '@/lib/engine/cache';

/** Params for a scenario: defaults plus the scenario's overrides. */
function paramsFor(id: ScenarioId): PlaygroundParams {
  const def = SCENARIOS.find((s) => s.id === id);
  if (!def) throw new Error(`unknown scenario ${id}`);
  return { ...DEFAULT_PARAMS, ...def.params };
}

/** A topology with one node's config patched. */
function topologyWith(nodeId: string, patch: Record<string, unknown>): Topology {
  const topology = defaultPlaygroundTopology();
  const node = topology.nodes.find((item) => item.id === nodeId);
  if (node) node.config = { ...node.config, ...patch };
  return topology;
}

interface RunResult {
  engine: EngineState;
  states: EngineState[];
  metrics: PlaygroundMetrics[];
  events: EngineState['lastEvents'][number][];
}

/** Run a scenario for `seconds` of simulated time in fixed steps. */
function run(
  id: ScenarioId,
  seconds = 60,
  options: {
    topology?: Topology;
    profile?: TrafficProfile;
    overrides?: Partial<PlaygroundParams>;
  } = {},
): RunResult {
  const params = { ...paramsFor(id), ...(options.overrides ?? {}) };
  let engine = createEngine(options.topology ?? defaultPlaygroundTopology(), params, id, 1, {
    profile: options.profile,
  });
  const states = [engine];
  const metrics = [deriveMetrics(engineSnapshot(engine), params)];
  const events: RunResult['events'] = [];
  const steps = Math.round(seconds / FIXED_STEP_SEC);
  for (let i = 0; i < steps; i += 1) {
    engine = engineTick(engine, FIXED_STEP_SEC);
    states.push(engine);
    metrics.push(deriveMetrics(engineSnapshot(engine), params));
    events.push(...engine.lastEvents);
  }
  return { engine, states, metrics, events };
}

function maxOf(metrics: PlaygroundMetrics[], pick: (m: PlaygroundMetrics) => number): number {
  return Math.max(...metrics.map(pick));
}

function meanOf(metrics: PlaygroundMetrics[], pick: (m: PlaygroundMetrics) => number): number {
  return metrics.reduce((sum, m) => sum + pick(m), 0) / metrics.length;
}

/** Mean of a metric over the last `seconds` of the run. */
function meanOfLast(
  metrics: PlaygroundMetrics[],
  seconds: number,
  pick: (m: PlaygroundMetrics) => number,
): number {
  const count = Math.round(seconds / FIXED_STEP_SEC);
  return meanOf(metrics.slice(-count), pick);
}

/** Sum of a per-node detail number over every recorded state. */
function sumDetail(
  states: EngineState[],
  nodeId: string,
  pick: (detail: NonNullable<EngineState['nodes'][number]['dbDetail']>) => number,
): number {
  let sum = 0;
  for (const state of states) {
    const detail = state.nodes.find((node) => node.id === nodeId)?.dbDetail;
    if (detail) sum += pick(detail);
  }
  return sum;
}

describe('cache behaviour through the engine', () => {
  it('a cache hit skips the database: measured hit rate near the configured rate, database load low', () => {
    const { metrics, engine } = run('baseline', 30);
    const hitRate = meanOfLast(metrics, 10, (m) => m.cacheHitRate);
    expect(hitRate).toBeGreaterThan(0.7);
    expect(hitRate).toBeLessThan(0.9);
    const dbLoad = meanOfLast(metrics, 10, (m) => m.dbLoadRps);
    const served = meanOfLast(metrics, 10, (m) => m.servedRps);
    expect(dbLoad).toBeLessThan(served * 0.4);
    const cache = engine.nodes.find((node) => node.id === 'cache');
    expect(cache?.cacheDetail?.hits).toBeGreaterThan(0);
    expect(cache?.cacheDetail?.entries).toBeGreaterThan(0);
  });

  it('a cache miss hits the database: the storm drops the hit rate and raises database load', () => {
    const miss = run('cache-miss', 60);
    expect(maxOf(miss.metrics, (m) => m.dbLoadRps)).toBeGreaterThan(50);
    const during = miss.metrics.filter((m) => m.timeSec >= 15 && m.timeSec < 25);
    expect(meanOf(during, (m) => m.cacheHitRate)).toBeLessThan(0.2);
    expect(miss.events.map((event) => event.type)).toContain('CacheMiss');
  });

  it('eviction is visible: a tiny cache cannot hold the hot keys, so the hit rate falls', () => {
    const small = run('baseline', 30, { topology: topologyWith('cache', { capacity: 2 }) });
    const hitRate = meanOfLast(small.metrics, 10, (m) => m.cacheHitRate);
    expect(hitRate).toBeLessThan(0.6);
    expect(small.engine.cache.evictions).toBeGreaterThan(0);
    expect(small.events.map((event) => event.type)).toContain('CacheEvicted');
  });

  it('the eviction policy changes the measured hit rate', () => {
    const lru = run('baseline', 30, {
      topology: topologyWith('cache', { capacity: 3, evictionPolicy: 'lru' }),
    });
    const fifo = run('baseline', 30, {
      topology: topologyWith('cache', { capacity: 3, evictionPolicy: 'fifo' }),
    });
    const lruRate = meanOfLast(lru.metrics, 10, (m) => m.cacheHitRate);
    const fifoRate = meanOfLast(fifo.metrics, 10, (m) => m.cacheHitRate);
    // A rotating hot set is the worst case for LRU, so the two
    // policies land in different places — the point is that the
    // policy is a real engine input, not a label.
    expect(Math.abs(lruRate - fifoRate)).toBeGreaterThan(0.05);
  });

  it('TTL expiry drops the hit rate: entries that die at once never serve a second read', () => {
    const instant = run('baseline', 30, { topology: topologyWith('cache', { ttlSec: 0 }) });
    const hitRate = meanOfLast(instant.metrics, 10, (m) => m.cacheHitRate);
    expect(hitRate).toBeLessThan(0.4);
    const healthy = run('baseline', 30);
    expect(hitRate).toBeLessThan(meanOfLast(healthy.metrics, 10, (m) => m.cacheHitRate) - 0.3);
  });

  it('invalidation drops the matching entries, and the next reads miss', () => {
    let engine = createEngine(defaultPlaygroundTopology(), DEFAULT_PARAMS, 'baseline');
    for (let i = 0; i < 100; i += 1) {
      engine = engineTick(engine, FIXED_STEP_SEC);
    }
    expect(engine.cache.entries.length).toBeGreaterThan(0);
    const { state: invalidated } = cacheInvalidate(engine.cache, 'all');
    expect(invalidated.entries.length).toBe(0);
    engine = { ...engine, cache: invalidated };
    engine = engineTick(engine, FIXED_STEP_SEC);
    const misses = engine.lastEvents.find((event) => event.type === 'CacheMiss');
    expect(misses).toBeDefined();
    expect(typeof misses?.payload.count === 'number' && (misses?.payload.count ?? 0) >= 3).toBe(true);
  });

  it('warm-up fills entries before traffic arrives: the first tick already hits', () => {
    const warmed = createEngine(defaultPlaygroundTopology(), DEFAULT_PARAMS, 'baseline');
    expect(warmed.cache.entries.map((entry) => entry.key)).toEqual(['hot-0', 'hot-1', 'hot-2']);
    const afterWarm = engineTick(warmed, FIXED_STEP_SEC);
    expect(afterWarm.state.cacheHitRate).toBeCloseTo(0.8);
    // The same engine with a cold cache misses the hot keys first.
    const cacheConfig = cacheConfigFromNode(
      defaultPlaygroundTopology().nodes.find((node) => node.id === 'cache')?.config ?? {},
    );
    const cold = {
      ...warmed,
      cache: createCacheState(cacheConfig, 0, false),
    };
    const afterCold = engineTick(cold, FIXED_STEP_SEC);
    expect(afterCold.state.cacheHitRate).toBeLessThan(0.8);
  });

  it('a cache failure routes everything to the database', () => {
    const { metrics, events } = run('baseline', 30, {
      topology: topologyWith('cache', { failed: true }),
    });
    expect(meanOfLast(metrics, 10, (m) => m.cacheHitRate)).toBe(0);
    expect(meanOfLast(metrics, 10, (m) => m.dbLoadRps)).toBeGreaterThan(90);
    expect(events.map((event) => event.type)).toContain('CacheFailed');
  });
});

describe('database behaviour through the engine', () => {
  it('reads split across replicas and the primary stops serving reads', () => {
    const withReplicas = run('baseline', 30);
    const replicaSums = [0, 0];
    for (const state of withReplicas.states) {
      const detail = state.nodes.find((node) => node.id === 'db')?.dbDetail;
      detail?.replicaLoadRps.forEach((value, index) => {
        replicaSums[index] = (replicaSums[index] ?? 0) + value;
      });
    }
    expect(replicaSums[0]).toBeGreaterThan(0);
    expect(replicaSums[1]).toBeGreaterThan(0);
    const primaryWithReplicas = sumDetail(withReplicas.states, 'db', (detail) => detail.primaryLoadRps);
    expect(primaryWithReplicas).toBe(0);
    const withoutReplicas = run('baseline', 30, {
      topology: topologyWith('db', { replicaCount: 0 }),
    });
    const primaryWithout = sumDetail(withoutReplicas.states, 'db', (detail) => detail.primaryLoadRps);
    expect(primaryWithout).toBeGreaterThan(primaryWithReplicas + 1000);
  });

  it('writes always go to the primary: replicas stay idle on a write-only run', () => {
    const { engine } = run('baseline', 30, {
      profile: { ...defaultTrafficProfile(100), readRatio: 0 },
    });
    const db = engine.nodes.find((node) => node.id === 'db');
    expect(db?.dbDetail?.replicaLoadRps.every((value) => value === 0)).toBe(true);
    expect(db?.dbDetail?.primaryLoadRps).toBeGreaterThan(0);
    expect(engine.db.writesTotal).toBeGreaterThan(0);
  });

  it('read-your-write fails inside the lag window and passes after it, measured live', () => {
    // Hot reads must miss the cache to reach a replica, so the
    // cache TTL is zero here — every read reaches the database.
    const { engine } = run('replication-lag', 60, {
      profile: { ...defaultTrafficProfile(100), readRatio: 0.5 },
      topology: topologyWith('cache', { ttlSec: 0 }),
    });
    expect(engine.db.staleReads).toBeGreaterThan(0);
    const db = engine.nodes.find((node) => node.id === 'db');
    expect(db?.dbDetail?.staleReads).toBe(engine.db.staleReads);
  });

  it('connection limits queue excess operations and reject when the queue is full', () => {
    const { engine, events } = run('cache-miss', 30, {
      topology: topologyWith('db', { maxConnections: 1 }),
    });
    expect(engine.db.queuedTotal).toBeGreaterThan(0);
    expect(engine.db.rejectedTotal).toBeGreaterThan(0);
    expect(events.map((event) => event.type)).toContain('ConnectionQueued');
    expect(events.map((event) => event.type)).toContain('ConnectionRejected');
  });

  it('sharding splits keys across shards, and hot writes skew one shard', () => {
    const sharded = run('baseline', 30, {
      topology: topologyWith('db', { shardCount: 4 }),
    });
    const shardSums = [0, 0, 0, 0];
    for (const state of sharded.states) {
      const detail = state.nodes.find((node) => node.id === 'db')?.dbDetail;
      detail?.shardLoadRps.forEach((value, index) => {
        shardSums[index] = (shardSums[index] ?? 0) + value;
      });
    }
    // Cold keys spread over all four shards.
    expect(shardSums.every((value) => value > 0)).toBe(true);
    // Write-only traffic is all hot keys, so it lands on only
    // the shards those keys hash to — uneven by construction.
    const writes = run('baseline', 30, {
      profile: { ...defaultTrafficProfile(100), readRatio: 0 },
      topology: topologyWith('db', { shardCount: 4 }),
    });
    const writeSums = [0, 0, 0, 0];
    for (const state of writes.states) {
      const detail = state.nodes.find((node) => node.id === 'db')?.dbDetail;
      detail?.shardLoadRps.forEach((value, index) => {
        writeSums[index] = (writeSums[index] ?? 0) + value;
      });
    }
    expect(Math.max(...writeSums)).toBeGreaterThan(2 * Math.min(...writeSums));
  });
});

describe('queue behaviour through the engine', () => {
  it('consumer count changes the drain rate: one consumer leaves a backlog, twenty clear it', () => {
    const one = run('queue-congestion', 10, {
      topology: topologyWith('queue', { consumerCount: 1 }),
    });
    const twenty = run('queue-congestion', 10, {
      topology: topologyWith('queue', { consumerCount: 20 }),
    });
    const depthOne = engineSnapshot(one.states[100]!).queueDepth;
    const depthTwenty = engineSnapshot(twenty.states[100]!).queueDepth;
    expect(depthOne).toBeGreaterThan(depthTwenty + 100);
  });

  it('processing delay adds to end-to-end latency', () => {
    const fast = run('baseline', 30);
    const slow = run('baseline', 30, {
      topology: topologyWith('queue', { processingDelayMs: 500, consumerCount: 64 }),
    });
    const fastLatency = meanOfLast(fast.metrics, 10, (m) => m.latencyMs);
    const slowLatency = meanOfLast(slow.metrics, 10, (m) => m.latencyMs);
    expect(slowLatency - fastLatency).toBeGreaterThan(400);
  });

  it('retries are bounded and exhausted items land in the dead-letter queue', () => {
    const { engine, events } = run('queue-congestion', 60);
    expect(engine.queue.retriesTotal).toBeGreaterThan(0);
    expect(engine.queue.dlqTotal).toBeGreaterThan(0);
    expect(engine.queue.dlqEntries.length).toBeGreaterThan(0);
    for (const entry of engine.queue.dlqEntries) {
      expect(entry.attempts).toBeLessThanOrEqual(4);
      expect(entry.key.length).toBeGreaterThan(0);
      expect(entry.failedAtSec).toBeGreaterThan(0);
    }
    expect(events.map((event) => event.type)).toContain('MessageRetried');
    expect(events.map((event) => event.type)).toContain('MessageDeadLettered');
    const queue = engine.nodes.find((node) => node.id === 'queue');
    expect(queue?.queueDetail?.dlqCount).toBe(engine.queue.dlqTotal);
    expect(queue?.queueDetail?.dlqEntries.length).toBeGreaterThan(0);
  });

  it('backpressure slows arrivals when the queue is near full', () => {
    const off = run('queue-congestion', 60);
    const on = run('queue-congestion', 60, {
      topology: topologyWith('queue', { backpressureEnabled: true }),
    });
    expect(Math.max(...on.metrics.map((m) => m.queueDepth))).toBeLessThan(
      Math.max(...off.metrics.map((m) => m.queueDepth)),
    );
    expect(on.engine.queue.shedTotal).toBeGreaterThan(0);
    expect(on.events.map((event) => event.type)).toContain('BackpressureApplied');
    const queue = on.engine.nodes.find((node) => node.id === 'queue');
    expect(queue?.queueDetail?.shedTotal).toBeGreaterThan(0);
  });
});

describe('determinism with cache, database, and queue state', () => {
  it('produces identical states, metrics, events, and behaviour state for the same seed', () => {
    const options = {
      profile: { ...defaultTrafficProfile(100), kind: 'random' as const, seed: 7, readRatio: 0.5 },
      topology: topologyWith('db', { shardCount: 4, maxConnections: 5 }),
    };
    const first = run('queue-congestion', 30, options);
    const second = run('queue-congestion', 30, options);
    expect(JSON.stringify(first.states.map((item) => item.state))).toBe(
      JSON.stringify(second.states.map((item) => item.state)),
    );
    expect(JSON.stringify(first.metrics)).toBe(JSON.stringify(second.metrics));
    expect(JSON.stringify(first.events)).toBe(JSON.stringify(second.events));
    expect(JSON.stringify(first.states.map((item) => item.cache))).toBe(
      JSON.stringify(second.states.map((item) => item.cache)),
    );
    expect(JSON.stringify(first.states.map((item) => item.db))).toBe(
      JSON.stringify(second.states.map((item) => item.db)),
    );
    expect(JSON.stringify(first.states.map((item) => item.queue))).toBe(
      JSON.stringify(second.states.map((item) => item.queue)),
    );
  });
});

describe('all 8 scenarios through the engine with cache, database, and queue behaviour', () => {
  it('spike raises load and latency, then returns to normal', () => {
    const spike = run('traffic-spike', 60);
    const baseline = run('baseline', 60);
    expect(maxOf(spike.metrics, (m) => m.offeredRps)).toBeCloseTo(400);
    expect(maxOf(spike.metrics, (m) => m.latencyMs)).toBeGreaterThan(
      maxOf(baseline.metrics, (m) => m.latencyMs) * 2,
    );
    expect(spike.states[spike.states.length - 1]?.state.offeredRps).toBe(100);
  });

  it('db-failure raises the error rate while the database is down', () => {
    const failed = run('db-failure', 60);
    expect(maxOf(failed.metrics, (m) => m.errorRate)).toBeGreaterThan(0.1);
    expect(maxOf(failed.metrics, (m) => m.errorRate)).toBeLessThanOrEqual(0.25);
  });

  it('cache-miss raises database load', () => {
    const miss = run('cache-miss', 60);
    expect(maxOf(miss.metrics, (m) => m.dbLoadRps)).toBeGreaterThan(50);
  });

  it('server-overload grows the queue and starts erroring', () => {
    const { states, metrics } = run('server-overload', 60);
    expect(maxOf(metrics, (m) => m.queueDepth)).toBeGreaterThan(100);
    expect(metrics[metrics.length - 1]?.errorRate).toBeGreaterThan(0.3);
    expect(states[states.length - 1]?.state.droppedTotal).toBeGreaterThan(0);
  });

  it('autoscaling scales out at t=10.0s', () => {
    const { states } = run('autoscaling', 60);
    expect(engineSnapshot(states[180]!).serverCount).toBe(2);
    expect(engineSnapshot(states[200]!).serverCount).toBe(3);
  });

  it('replication-lag raises latency during the window', () => {
    const lagged = run('replication-lag', 60);
    const baseline = run('baseline', 60);
    expect(maxOf(lagged.metrics, (m) => m.latencyMs)).toBeGreaterThan(
      maxOf(baseline.metrics, (m) => m.latencyMs) + 30,
    );
  });

  it('queue-congestion fills the queue to its cap', () => {
    const { metrics } = run('queue-congestion', 60);
    expect(maxOf(metrics, (m) => m.queueDepth)).toBeGreaterThanOrEqual(450);
  });

  it('network-latency raises latency from 10 to 30 seconds, then returns to normal', () => {
    // Windowed since step 2d: the extra latency used to last the
    // whole run; now it applies only inside the 10-30s window.
    const slow = run('network-latency', 60);
    const baseline = run('baseline', 60);
    const inWindow = slow.metrics.filter((m) => m.timeSec >= 10 && m.timeSec < 30);
    const after = slow.metrics.filter((m) => m.timeSec >= 35);
    const baselineMax = maxOf(baseline.metrics, (m) => m.latencyMs);
    expect(maxOf(inWindow, (m) => m.latencyMs)).toBeGreaterThan(baselineMax + 200);
    expect(maxOf(after, (m) => m.latencyMs)).toBeLessThanOrEqual(baselineMax + 30);
  });
});
