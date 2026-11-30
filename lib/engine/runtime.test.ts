import { describe, expect, it } from 'vitest';
import { FIXED_STEP_SEC } from '@/lib/engine/scheduler';
import {
  createEngine,
  engineFromState,
  engineTick,
  engineSnapshot,
  type EngineState,
} from '@/lib/engine/runtime';
import { defaultPlaygroundTopology } from '@/lib/engine/topology';
import {
  DEFAULT_PARAMS,
  SCENARIOS,
  createInitialState,
  deriveMetrics,
  type PlaygroundMetrics,
  type PlaygroundParams,
  type ScenarioId,
} from '@/lib/engine/model';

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
  /** Every event the engine emitted, in run order. */
  events: EngineState['lastEvents'][number][];
}

/** Run a scenario for `seconds` of simulated time in fixed steps. */
function run(
  id: ScenarioId,
  seconds = 120,
  overrides: Partial<PlaygroundParams> = {},
): RunResult {
  const params = { ...paramsFor(id), ...overrides };
  let engine = createEngine(defaultPlaygroundTopology(), params, id);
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

function eventTypes(events: RunResult['events']): string[] {
  return events.map((event) => event.type);
}

describe('createEngine', () => {
  it('starts at time zero with the default topology driving six node runtimes', () => {
    const engine = createEngine(defaultPlaygroundTopology(), DEFAULT_PARAMS, 'baseline');
    expect(engineSnapshot(engine).timeSec).toBe(0);
    expect(engine.nodes).toHaveLength(6);
    expect(engine.nodes.map((node) => node.id)).toEqual([
      'users',
      'lb',
      'queue',
      'servers',
      'db',
      'cache',
    ]);
    expect(engine.lastEvents).toEqual([]);
  });

  it('throws a plain error for an invalid topology', () => {
    const topology = defaultPlaygroundTopology();
    topology.edges.push({
      id: 'e-bad',
      from: 'servers',
      to: 'servers',
      label: 'loop',
      latencyMs: 0,
      lossRate: 0,
    });
    expect(() => createEngine(topology, DEFAULT_PARAMS, 'baseline')).toThrow(
      'Invalid topology: Edge e-bad is a self-loop on node servers.',
    );
  });

  it('starts the server pool from the params, with the cooldown already elapsed', () => {
    const engine = createEngine(defaultPlaygroundTopology(), DEFAULT_PARAMS, 'baseline');
    const servers = engine.nodes.find((node) => node.id === 'servers');
    expect(servers?.serverCount).toBe(DEFAULT_PARAMS.serverCount);
    expect(engineSnapshot(engine).timeSinceScaleSec).toBe(
      DEFAULT_PARAMS.autoscaleCooldownSec,
    );
  });
});

describe('determinism', () => {
  it('produces identical states, metrics, and events for the same seed and inputs', () => {
    const first = run('traffic-spike');
    const second = run('traffic-spike');
    expect(JSON.stringify(first.states.map((item) => item.state))).toBe(
      JSON.stringify(second.states.map((item) => item.state)),
    );
    expect(JSON.stringify(first.metrics)).toBe(JSON.stringify(second.metrics));
    expect(JSON.stringify(first.events)).toBe(JSON.stringify(second.events));
  });

  it('does not mutate the engine it is given', () => {
    const engine = createEngine(defaultPlaygroundTopology(), DEFAULT_PARAMS, 'baseline');
    const frozen = Object.freeze(engine);
    const next = engineTick(frozen, FIXED_STEP_SEC);
    expect(next).not.toBe(frozen);
    expect(next.state.timeSec).toBe(FIXED_STEP_SEC);
    expect(frozen.state.timeSec).toBe(0);
  });

  it('ignores a zero or negative step', () => {
    const engine = createEngine(defaultPlaygroundTopology(), DEFAULT_PARAMS, 'baseline');
    expect(engineTick(engine, 0)).toBe(engine);
    expect(engineTick(engine, -1)).toBe(engine);
  });
});

describe('causal ordering', () => {
  it('emits every step’s events in causal order', () => {
    const { events } = run('autoscaling', 60);
    for (let i = 1; i < events.length; i += 1) {
      const prev = events[i - 1]!;
      const next = events[i]!;
      const ordered =
        next.timeSec > prev.timeSec ||
        (next.timeSec === prev.timeSec && next.id > prev.id);
      expect(ordered).toBe(true);
    }
    // Event ids are unique and monotonic across the whole run.
    const ids = events.map((event) => event.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (let i = 1; i < ids.length; i += 1) {
      expect(ids[i]).toBeGreaterThan(ids[i - 1]!);
    }
  });

  it('emits flow events in graph order within a step', () => {
    const engine = createEngine(defaultPlaygroundTopology(), DEFAULT_PARAMS, 'baseline');
    const next = engineTick(engine, FIXED_STEP_SEC);
    const types = next.lastEvents.map((event) => event.type);
    const created = types.indexOf('RequestCreated');
    const received = types.indexOf('RequestReceived');
    const routed = types.indexOf('RequestRouted');
    const completed = types.indexOf('RequestCompleted');
    expect(created).toBeGreaterThanOrEqual(0);
    expect(received).toBeGreaterThan(created);
    expect(routed).toBeGreaterThan(received);
    expect(completed).toBeGreaterThan(routed);
  });
});

describe('scenario directions through the engine', () => {
  it('traffic-spike raises offered load and latency during the window', () => {
    const spike = run('traffic-spike');
    const baseline = run('baseline');
    expect(maxOf(spike.metrics, (m) => m.offeredRps)).toBeCloseTo(
      DEFAULT_PARAMS.offeredRps * 4,
    );
    expect(maxOf(spike.metrics, (m) => m.latencyMs)).toBeGreaterThan(
      maxOf(baseline.metrics, (m) => m.latencyMs) * 2,
    );
    const last = spike.states[spike.states.length - 1]!;
    expect(engineSnapshot(last).offeredRps).toBe(DEFAULT_PARAMS.offeredRps);
  });

  it('db-failure raises the error rate and emits database events', () => {
    const failed = run('db-failure');
    const baseline = run('baseline');
    expect(maxOf(failed.metrics, (m) => m.errorRate)).toBeGreaterThan(0.1);
    expect(maxOf(baseline.metrics, (m) => m.errorRate)).toBe(0);
    const types = eventTypes(failed.events);
    expect(types).toContain('NodeOverloaded');
    expect(types).toContain('NodeRecovered');
    expect(types).toContain('RequestFailed');
    // The database node reads failed while it was down.
    const db = failed.engine.nodes.find((node) => node.id === 'db');
    expect(db?.status).toBe('healthy');
  });

  it('cache-miss raises database load and emits cache-miss events', () => {
    const miss = run('cache-miss');
    const baseline = run('baseline');
    expect(maxOf(miss.metrics, (m) => m.dbLoadRps)).toBeGreaterThan(50);
    expect(maxOf(baseline.metrics, (m) => m.dbLoadRps)).toBeCloseTo(
      DEFAULT_PARAMS.offeredRps * (1 - DEFAULT_PARAMS.cacheHitRate),
    );
    expect(eventTypes(miss.events)).toContain('CacheMiss');
  });

  it('server-overload grows the queue, drops requests, and overloads the queue node', () => {
    const { states, metrics, events } = run('server-overload');
    expect(maxOf(metrics, (m) => m.queueDepth)).toBeGreaterThan(100);
    const last = engineSnapshot(states[states.length - 1]!);
    expect(last.droppedTotal).toBeGreaterThan(0);
    expect(metrics[metrics.length - 1]?.errorRate).toBeGreaterThan(0.3);
    expect(eventTypes(events)).toContain('NodeOverloaded');
    expect(eventTypes(events)).toContain('RequestFailed');
  });

  it('autoscaling scales out at t=10.0s and recovers', () => {
    const scaled = run('autoscaling');
    const overloaded = run('server-overload');
    const at9 = engineSnapshot(scaled.states[180]!);
    const at10 = engineSnapshot(scaled.states[200]!);
    expect(at9.timeSec).toBe(9);
    expect(at9.serverCount).toBe(DEFAULT_PARAMS.serverCount);
    expect(at10.timeSec).toBe(10);
    expect(at10.serverCount).toBe(DEFAULT_PARAMS.serverCount + 1);
    const lastScaled = engineSnapshot(scaled.states[scaled.states.length - 1]!);
    expect(lastScaled.serverCount).toBeGreaterThan(DEFAULT_PARAMS.serverCount);
    expect(lastScaled.queueDepth).toBeLessThan(
      engineSnapshot(overloaded.states[overloaded.states.length - 1]!).queueDepth,
    );
    expect(eventTypes(scaled.events)).toContain('ServerAdded');
  });

  it('replication-lag raises latency and emits replication events', () => {
    const lagged = run('replication-lag');
    const baseline = run('baseline');
    expect(maxOf(lagged.metrics, (m) => m.latencyMs)).toBeGreaterThan(
      maxOf(baseline.metrics, (m) => m.latencyMs) + 30,
    );
    const types = eventTypes(lagged.events);
    expect(types).toContain('ReplicationStarted');
    expect(types).toContain('ReplicationCompleted');
  });

  it('queue-congestion fills the queue to its cap', () => {
    const { metrics } = run('queue-congestion');
    expect(maxOf(metrics, (m) => m.queueDepth)).toBeGreaterThanOrEqual(450);
  });

  it('network-latency raises latency from 10 to 30 seconds, then returns to normal', () => {
    // Windowed since step 2d: the extra latency used to last the
    // whole run; now it applies only inside the 10-30s window.
    const slow = run('network-latency');
    const baseline = run('baseline');
    const inWindow = slow.metrics.filter((m) => m.timeSec >= 10 && m.timeSec < 30);
    const after = slow.metrics.filter((m) => m.timeSec >= 35);
    const baselineMax = maxOf(baseline.metrics, (m) => m.latencyMs);
    expect(maxOf(inWindow, (m) => m.latencyMs)).toBeGreaterThan(baselineMax + 200);
    expect(maxOf(after, (m) => m.latencyMs)).toBeLessThanOrEqual(baselineMax + 30);
  });

  it('baseline stays flat: no queue, no errors, no scale events', () => {
    const { metrics, events } = run('baseline');
    expect(maxOf(metrics, (m) => m.queueDepth)).toBe(0);
    expect(maxOf(metrics, (m) => m.errorRate)).toBe(0);
    expect(eventTypes(events)).not.toContain('ServerAdded');
    expect(eventTypes(events)).not.toContain('NodeOverloaded');
  });
});

describe('node runtimes', () => {
  it('tracks per-node load and status the diagram reads', () => {
    const { engine } = run('server-overload', 30);
    const servers = engine.nodes.find((node) => node.id === 'servers');
    const queue = engine.nodes.find((node) => node.id === 'queue');
    const users = engine.nodes.find((node) => node.id === 'users');
    expect(servers?.status).toBe('degraded');
    expect(servers?.utilization).toBeGreaterThan(0.95);
    expect(queue?.queueDepth).toBeGreaterThan(0);
    expect(queue?.status).not.toBe('healthy');
    expect(users?.loadRps).toBe(500);
  });

  it('marks the database failed while it is down, healthy after', () => {
    const { states } = run('db-failure', 40);
    const mid = states[Math.round(20 / FIXED_STEP_SEC)]!;
    const dbMid = mid.nodes.find((node) => node.id === 'db');
    expect(engineSnapshot(mid).dbFailed).toBe(true);
    expect(dbMid?.status).toBe('failed');
    const last = states[states.length - 1]!;
    const dbLast = last.nodes.find((node) => node.id === 'db');
    expect(engineSnapshot(last).dbFailed).toBe(false);
    expect(dbLast?.status).toBe('healthy');
  });
});

describe('engineFromState', () => {
  it('rebuilds an engine that continues the same trace', () => {
    const params = paramsFor('autoscaling');
    let engine = createEngine(defaultPlaygroundTopology(), params, 'autoscaling');
    for (let i = 0; i < 100; i += 1) {
      engine = engineTick(engine, FIXED_STEP_SEC);
    }
    // Rebuild from the snapshot and run on: the server count at
    // t=10s must match the uninterrupted run.
    const rebuilt = engineFromState(engineSnapshot(engine), params, 'autoscaling');
    let continued = rebuilt;
    for (let i = 0; i < 100; i += 1) {
      continued = engineTick(continued, FIXED_STEP_SEC);
    }
    let direct = engine;
    for (let i = 0; i < 100; i += 1) {
      direct = engineTick(direct, FIXED_STEP_SEC);
    }
    expect(engineSnapshot(continued).serverCount).toBe(
      engineSnapshot(direct).serverCount,
    );
    expect(engineSnapshot(continued).timeSec).toBe(engineSnapshot(direct).timeSec);
  });

  it('does not re-emit an overload event for a state already overloaded', () => {
    const state = createInitialState({ ...DEFAULT_PARAMS, offeredRps: 500 });
    const overloaded = { ...state, timeSec: 5, offeredRps: 500 };
    const engine = engineFromState(overloaded, { ...DEFAULT_PARAMS, offeredRps: 500 }, 'baseline');
    const next = engineTick(engine, FIXED_STEP_SEC);
    const serverOverloads = next.lastEvents.filter(
      (event) => event.type === 'NodeOverloaded' && event.sourceId === 'servers',
    );
    expect(serverOverloads).toHaveLength(0);
  });
});
