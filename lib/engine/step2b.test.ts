import { describe, expect, it } from 'vitest';
import { FIXED_STEP_SEC } from '@/lib/engine/scheduler';
import {
  createEngine,
  engineSnapshot,
  engineTick,
  type EngineState,
} from '@/lib/engine/runtime';
import { defaultPlaygroundTopology } from '@/lib/engine/topology';
import {
  DEFAULT_PARAMS,
  SCENARIOS,
  deriveMetrics,
  type PlaygroundMetrics,
  type PlaygroundParams,
  type ScenarioId,
} from '@/lib/engine/model';
import { defaultTrafficProfile } from '@/lib/engine/traffic';
import { createPartition, healPartition } from '@/lib/engine/network';
import type { RouterStrategy } from '@/lib/engine/router';
import type { TrafficProfile } from '@/lib/engine/traffic';

/** Params for a scenario: defaults plus the scenario's overrides. */
function paramsFor(id: ScenarioId): PlaygroundParams {
  const def = SCENARIOS.find((s) => s.id === id);
  if (!def) throw new Error(`unknown scenario ${id}`);
  return { ...DEFAULT_PARAMS, ...def.params };
}

interface RunResult {
  engine: EngineState;
  states: EngineState[];
  metrics: PlaygroundMetrics[];
  events: EngineState['lastEvents'][number][];
}

/**
 * Run a scenario for `seconds` of simulated time in fixed steps,
 * optionally with a traffic profile, a router strategy, and a
 * partition opened at a time (and healed at a later time).
 */
function run(
  id: ScenarioId,
  seconds = 60,
  options: {
    profile?: TrafficProfile;
    routerStrategy?: RouterStrategy;
    partitionEdgeId?: string;
    partitionAtSec?: number;
    healAtSec?: number;
    overrides?: Partial<PlaygroundParams>;
  } = {},
): RunResult {
  const params = { ...paramsFor(id), ...(options.overrides ?? {}) };
  let engine = createEngine(defaultPlaygroundTopology(), params, id, 1, {
    profile: options.profile,
    routerStrategy: options.routerStrategy,
  });
  const states = [engine];
  const metrics = [deriveMetrics(engineSnapshot(engine), params)];
  const events: RunResult['events'] = [];
  const steps = Math.round(seconds / FIXED_STEP_SEC);
  for (let i = 0; i < steps; i += 1) {
    if (
      options.partitionEdgeId !== undefined &&
      options.partitionAtSec !== undefined &&
      Math.abs(engine.state.timeSec - options.partitionAtSec) < 1e-9
    ) {
      engine = {
        ...engine,
        partitions: [
          ...engine.partitions,
          createPartition(options.partitionEdgeId, engine.state.timeSec),
        ],
      };
    }
    if (
      options.partitionEdgeId !== undefined &&
      options.healAtSec !== undefined &&
      Math.abs(engine.state.timeSec - options.healAtSec) < 1e-9
    ) {
      engine = {
        ...engine,
        partitions: engine.partitions.map((item) =>
          item.edgeId === options.partitionEdgeId
            ? healPartition(item, engine.state.timeSec)
            : item,
        ),
      };
    }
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

describe('determinism with the new engine pieces', () => {
  it('produces identical states, metrics, events, and routing for the same seed and inputs', () => {
    const options = {
      profile: { ...defaultTrafficProfile(100), kind: 'random' as const, seed: 7 },
      routerStrategy: 'hash' as const,
    };
    const first = run('baseline', 30, options);
    const second = run('baseline', 30, options);
    expect(JSON.stringify(first.states.map((item) => item.state))).toBe(
      JSON.stringify(second.states.map((item) => item.state)),
    );
    expect(JSON.stringify(first.metrics)).toBe(JSON.stringify(second.metrics));
    expect(JSON.stringify(first.events)).toBe(JSON.stringify(second.events));
    expect(
      JSON.stringify(first.states.map((item) => item.router)),
    ).toBe(JSON.stringify(second.states.map((item) => item.router)));
  });

  it('changes the trace when the seed changes', () => {
    const first = run('baseline', 30, {
      profile: { ...defaultTrafficProfile(100), kind: 'random', seed: 7 },
    });
    const second = run('baseline', 30, {
      profile: { ...defaultTrafficProfile(100), kind: 'random', seed: 8 },
    });
    expect(JSON.stringify(first.metrics)).not.toBe(JSON.stringify(second.metrics));
  });
});

describe('router behaviour through the engine', () => {
  it('round-robin spreads served work evenly across the two servers', () => {
    const { engine } = run('baseline', 30, { routerStrategy: 'round-robin' });
    const totals = engine.router.perServerServedTotal;
    const served = totals.reduce((sum, value) => sum + value, 0);
    expect(served).toBeGreaterThan(0);
    for (const total of totals) {
      expect(total / served).toBeGreaterThan(0.4);
      expect(total / served).toBeLessThan(0.6);
    }
  });

  it('hash concentrates served work on one server for the skewed key set', () => {
    const { engine } = run('baseline', 30, { routerStrategy: 'hash' });
    const totals = engine.router.perServerServedTotal;
    const served = totals.reduce((sum, value) => sum + value, 0);
    const maxShare = Math.max(...totals) / served;
    expect(maxShare).toBeGreaterThan(0.55);
  });

  it('least-connections spreads served work evenly across the servers', () => {
    const { engine } = run('baseline', 30, { routerStrategy: 'least-connections' });
    const totals = engine.router.perServerServedTotal;
    const served = totals.reduce((sum, value) => sum + value, 0);
    for (const total of totals) {
      expect(total / served).toBeGreaterThan(0.4);
      expect(total / served).toBeLessThan(0.6);
    }
  });

  it('records the routing decision on the engine: edge, server, and strategy', () => {
    const { engine } = run('baseline', 5, { routerStrategy: 'hash' });
    expect(engine.router.lastEdgeId).toBe('e-queue-servers');
    expect(engine.router.lastServerIndex).toBeGreaterThanOrEqual(0);
    const routed = engine.lastEvents.find((event) => event.type === 'RequestRouted');
    expect(routed?.payload.strategy).toBe('hash');
    expect(typeof routed?.payload.serverIndex).toBe('number');
  });

  it('shows per-server load on the server-pool runtime', () => {
    const { engine } = run('baseline', 5);
    const servers = engine.nodes.find((node) => node.id === 'servers');
    expect(servers?.perServerRps).toHaveLength(2);
    expect(servers?.perServerRps.reduce((sum, value) => sum + value, 0)).toBeCloseTo(100);
  });
});

describe('network layer through the engine', () => {
  it('adds link latency to end-to-end latency', () => {
    const slowTopology = defaultPlaygroundTopology();
    const edge = slowTopology.edges.find((item) => item.id === 'e-queue-servers');
    if (edge) edge.latencyMs = 100;
    const params = paramsFor('baseline');
    let slow = createEngine(slowTopology, params, 'baseline');
    let plain = createEngine(defaultPlaygroundTopology(), params, 'baseline');
    for (let i = 0; i < 20; i += 1) {
      slow = engineTick(slow, FIXED_STEP_SEC);
      plain = engineTick(plain, FIXED_STEP_SEC);
    }
    const slowLatency = deriveMetrics(engineSnapshot(slow), params).latencyMs;
    const plainLatency = deriveMetrics(engineSnapshot(plain), params).latencyMs;
    expect(slowLatency - plainLatency).toBeCloseTo(100);
  });

  it('drops the matching share when a link loses requests', () => {
    const lossyTopology = defaultPlaygroundTopology();
    const edge = lossyTopology.edges.find((item) => item.id === 'e-users-lb');
    if (edge) edge.lossRate = 0.5;
    const params = paramsFor('baseline');
    let engine = createEngine(lossyTopology, params, 'baseline');
    const servedRates: number[] = [];
    for (let i = 0; i < 200; i += 1) {
      engine = engineTick(engine, FIXED_STEP_SEC);
      servedRates.push(deriveMetrics(engineSnapshot(engine), params).servedRps);
    }
    // Half the arrivals are lost on the link, so about half the offered load is served.
    // Served work is whole requests per step, so one step reads 40 or 60 req/s
    // and the mean over the run is the half that was lost.
    const meanServed = servedRates.reduce((sum, value) => sum + value, 0) / servedRates.length;
    expect(meanServed).toBeGreaterThan(40);
    expect(meanServed).toBeLessThan(60);
    expect(engine.state.droppedTotal).toBeGreaterThan(0);
  });

  it('stops traffic on a partitioned link and emits the partition events', () => {
    const result = run('queue-congestion', 20, {
      partitionEdgeId: 'e-queue-servers',
      partitionAtSec: 5,
      healAtSec: 10,
    });
    const types = result.events.map((event) => event.type);
    expect(types).toContain('NetworkPartitionStarted');
    expect(types).toContain('NetworkPartitionEnded');
    const during = result.metrics.filter((m) => m.timeSec >= 6 && m.timeSec < 10);
    expect(during.every((m) => m.servedRps === 0)).toBe(true);
    const after = result.metrics.filter((m) => m.timeSec > 11);
    expect(after.some((m) => m.servedRps > 0)).toBe(true);
    // While the delivery link is down the queue keeps growing:
    // arrivals still reach it, but nothing is served, so by t=9
    // it has filled to its cap from the 250 it held at t=5.
    const atStart = engineSnapshot(result.states[Math.round(5 / FIXED_STEP_SEC)]!);
    const mid = engineSnapshot(result.states[Math.round(9 / FIXED_STEP_SEC)]!);
    expect(atStart.queueDepth).toBe(250);
    expect(mid.queueDepth).toBe(500);
  });

  it('fails database-bound requests when the database link is partitioned', () => {
    const result = run('baseline', 20, {
      partitionEdgeId: 'e-servers-db',
      partitionAtSec: 5,
      healAtSec: 15,
    });
    const during = result.metrics.filter((m) => m.timeSec >= 6 && m.timeSec < 15);
    expect(Math.max(...during.map((m) => m.errorRate))).toBeGreaterThan(0.1);
    expect(result.events.map((event) => event.type)).toContain('NetworkPartitionStarted');
  });
});

describe('windowed error rate through the engine', () => {
  it('rises while the database is down and falls after it recovers', () => {
    const { metrics } = run('db-failure', 45);
    const during = metrics.filter((m) => m.timeSec >= 15 && m.timeSec < 25);
    expect(Math.max(...during.map((m) => m.errorRate))).toBeGreaterThan(0.1);
    // Ten seconds after the recovery the window holds only healthy outcomes.
    const after = metrics.filter((m) => m.timeSec >= 40);
    expect(Math.max(...after.map((m) => m.errorRate))).toBe(0);
  });

  it('stays at zero for a healthy baseline run', () => {
    const { metrics } = run('baseline', 30);
    expect(maxOf(metrics, (m) => m.errorRate)).toBe(0);
  });
});

describe('all 8 scenarios through the engine with the new pieces', () => {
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

describe('read/write ratio through the engine', () => {
  it('sends more load to the database when writes rise', () => {
    const reads = run('baseline', 30, {
      profile: { ...defaultTrafficProfile(100), readRatio: 1 },
    });
    const writes = run('baseline', 30, {
      profile: { ...defaultTrafficProfile(100), readRatio: 0 },
    });
    const readsDb = maxOf(reads.metrics, (m) => m.dbLoadRps);
    const writesDb = maxOf(writes.metrics, (m) => m.dbLoadRps);
    expect(writesDb).toBeGreaterThan(readsDb);
    expect(writesDb).toBeCloseTo(100);
  });
});
