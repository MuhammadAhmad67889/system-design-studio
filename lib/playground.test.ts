import { describe, expect, it } from 'vitest';
import {
  SCENARIOS,
  DEFAULT_PARAMS,
  createInitialState,
  tick,
  deriveMetrics,
} from '@/lib/playground';
import type { PlaygroundMetrics, PlaygroundParams, PlaygroundState, ScenarioId } from '@/lib/playground';

/** Params for a scenario: defaults plus the scenario's overrides. */
function paramsFor(id: ScenarioId): PlaygroundParams {
  const def = SCENARIOS.find((s) => s.id === id);
  if (!def) throw new Error(`unknown scenario ${id}`);
  return { ...DEFAULT_PARAMS, ...def.params };
}

interface RunResult {
  params: PlaygroundParams;
  states: PlaygroundState[];
  metrics: PlaygroundMetrics[];
}

/** Run a scenario for `ticks` steps of `dtSec`, keeping every state. */
function run(
  id: ScenarioId,
  ticks = 120,
  dtSec = 1,
  overrides: Partial<PlaygroundParams> = {},
): RunResult {
  const params = { ...paramsFor(id), ...overrides };
  let state = createInitialState(params);
  const states = [state];
  const metrics = [deriveMetrics(state, params)];
  for (let i = 0; i < ticks; i += 1) {
    state = tick(state, params, id, dtSec);
    states.push(state);
    metrics.push(deriveMetrics(state, params));
  }
  return { params, states, metrics };
}

function maxOf(metrics: PlaygroundMetrics[], pick: (m: PlaygroundMetrics) => number): number {
  return Math.max(...metrics.map(pick));
}

/** Every number in a metrics snapshot must be a real, finite number. */
function expectFiniteMetrics(metrics: PlaygroundMetrics[]): void {
  for (const m of metrics) {
    for (const value of Object.values(m)) {
      expect(Number.isFinite(value)).toBe(true);
    }
  }
}

describe('SCENARIOS', () => {
  it('has all 9 scenarios with baseline first and unique ids', () => {
    expect(SCENARIOS).toHaveLength(9);
    expect(SCENARIOS[0]?.id).toBe('baseline');
    const ids = SCENARIOS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives every scenario a title and a one-sentence description', () => {
    for (const s of SCENARIOS) {
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.description.length).toBeGreaterThan(0);
      expect(s.description.trim()).toMatch(/\.$/);
    }
  });
});

describe('createInitialState', () => {
  it('starts at time zero with an empty queue and empty totals', () => {
    const state = createInitialState(DEFAULT_PARAMS);
    expect(state.timeSec).toBe(0);
    expect(state.offeredRps).toBe(DEFAULT_PARAMS.offeredRps);
    expect(state.serverCount).toBe(DEFAULT_PARAMS.serverCount);
    expect(state.queueDepth).toBe(0);
    expect(state.dbFailed).toBe(false);
    expect(state.cacheHitRate).toBe(DEFAULT_PARAMS.cacheHitRate);
    expect(state.replicationLagMs).toBe(0);
    expect(state.droppedTotal).toBe(0);
    expect(state.servedTotal).toBe(0);
  });

  it('starts the cooldown clock already elapsed', () => {
    const state = createInitialState(DEFAULT_PARAMS);
    expect(state.timeSinceScaleSec).toBe(DEFAULT_PARAMS.autoscaleCooldownSec);
  });
});

describe('determinism and purity', () => {
  it('produces byte-identical traces for the same inputs over 120 ticks', () => {
    const first = run('traffic-spike');
    const second = run('traffic-spike');
    expect(JSON.stringify(first.states)).toBe(JSON.stringify(second.states));
    expect(JSON.stringify(first.metrics)).toBe(JSON.stringify(second.metrics));
  });

  it('does not mutate the state or params it is given', () => {
    const params = Object.freeze({ ...DEFAULT_PARAMS });
    const state = Object.freeze(createInitialState(params));
    const next = tick(state, params, 'traffic-spike', 1);
    expect(next).not.toBe(state);
    expect(next.timeSec).toBe(1);
    expect(state.timeSec).toBe(0);
    expect(state.queueDepth).toBe(0);
  });

  it('ignores a zero or negative step', () => {
    const state = createInitialState(DEFAULT_PARAMS);
    expect(tick(state, DEFAULT_PARAMS, 'baseline', 0)).toBe(state);
    expect(tick(state, DEFAULT_PARAMS, 'baseline', -1)).toBe(state);
  });
});

describe('baseline', () => {
  it('stays flat: no queue, no errors, steady latency', () => {
    const { metrics } = run('baseline');
    expectFiniteMetrics(metrics);
    expect(maxOf(metrics, (m) => m.queueDepth)).toBe(0);
    expect(maxOf(metrics, (m) => m.errorRate)).toBe(0);
    expect(maxOf(metrics, (m) => m.offeredRps)).toBe(DEFAULT_PARAMS.offeredRps);
    expect(maxOf(metrics, (m) => m.servedRps)).toBe(DEFAULT_PARAMS.offeredRps);
  });
});

describe('scenario directions', () => {
  it('traffic-spike raises offered load and latency during the window', () => {
    const spike = run('traffic-spike');
    const baseline = run('baseline');
    expect(maxOf(spike.metrics, (m) => m.offeredRps)).toBeCloseTo(
      DEFAULT_PARAMS.offeredRps * 4,
    );
    expect(maxOf(spike.metrics, (m) => m.latencyMs)).toBeGreaterThan(
      maxOf(baseline.metrics, (m) => m.latencyMs) * 2,
    );
    // After the window the load is back to normal.
    expect(spike.states[spike.states.length - 1]?.offeredRps).toBe(DEFAULT_PARAMS.offeredRps);
  });

  it('db-failure raises the error rate while the database is down', () => {
    const failed = run('db-failure');
    const baseline = run('baseline');
    expect(maxOf(failed.metrics, (m) => m.errorRate)).toBeGreaterThan(0.1);
    expect(maxOf(baseline.metrics, (m) => m.errorRate)).toBe(0);
    // Cache hits still serve, so the error rate stays below the
    // share of requests that reach the database.
    expect(maxOf(failed.metrics, (m) => m.errorRate)).toBeLessThanOrEqual(0.25);
  });

  it('cache-miss raises database load', () => {
    const miss = run('cache-miss');
    const baseline = run('baseline');
    expect(maxOf(miss.metrics, (m) => m.dbLoadRps)).toBeGreaterThan(50);
    expect(maxOf(baseline.metrics, (m) => m.dbLoadRps)).toBeCloseTo(
      DEFAULT_PARAMS.offeredRps * (1 - DEFAULT_PARAMS.cacheHitRate),
    );
  });

  it('server-overload grows the queue and starts erroring', () => {
    const { states, metrics } = run('server-overload');
    expect(maxOf(metrics, (m) => m.queueDepth)).toBeGreaterThan(100);
    expect(states[states.length - 1]?.droppedTotal).toBeGreaterThan(0);
    expect(metrics[metrics.length - 1]?.errorRate).toBeGreaterThan(0.3);
  });

  it('autoscaling recovers by adding servers', () => {
    const scaled = run('autoscaling');
    const overloaded = run('server-overload');
    const lastScaled = scaled.states[scaled.states.length - 1];
    expect(lastScaled?.serverCount).toBeGreaterThan(DEFAULT_PARAMS.serverCount);
    // Extra servers drain the backlog the overload scenario never clears.
    expect(lastScaled?.queueDepth).toBeLessThan(
      overloaded.states[overloaded.states.length - 1]?.queueDepth ?? 0,
    );
  });

  it('replication-lag raises latency during the window', () => {
    const lagged = run('replication-lag');
    const baseline = run('baseline');
    expect(maxOf(lagged.metrics, (m) => m.latencyMs)).toBeGreaterThan(
      maxOf(baseline.metrics, (m) => m.latencyMs) + 30,
    );
  });

  it('queue-congestion fills the queue to its cap', () => {
    const { metrics } = run('queue-congestion');
    expect(maxOf(metrics, (m) => m.queueDepth)).toBeGreaterThanOrEqual(450);
  });

  it('network-latency raises latency from 10 to 30 seconds, then returns to normal', () => {
    // The window changed in step 2d: the extra latency used to last
    // the whole run; now it applies only inside the 10-30s window.
    const slow = run('network-latency');
    const baseline = run('baseline');
    const inWindow = slow.metrics.filter((m) => m.timeSec >= 10 && m.timeSec < 30);
    const after = slow.metrics.filter((m) => m.timeSec >= 35);
    const baselineMax = maxOf(baseline.metrics, (m) => m.latencyMs);
    expect(maxOf(inWindow, (m) => m.latencyMs)).toBeGreaterThan(baselineMax + 200);
    expect(maxOf(after, (m) => m.latencyMs)).toBeLessThanOrEqual(baselineMax + 30);
  });
});

describe('autoscaling policy', () => {
  it('waits for 10 sustained seconds above 0.8 before the first scale-out', () => {
    const { states } = run('autoscaling');
    // states[i] is timeSec i: still 2 servers at 9s, scaled to 3 at 10s.
    expect(states[9]?.serverCount).toBe(DEFAULT_PARAMS.serverCount);
    expect(states[10]?.serverCount).toBe(DEFAULT_PARAMS.serverCount + 1);
  });

  it('never scales out twice within one cooldown', () => {
    const { states } = run('autoscaling');
    const scaleOutTimes: number[] = [];
    for (let i = 1; i < states.length; i += 1) {
      const before = states[i - 1]?.serverCount ?? 0;
      const after = states[i]?.serverCount ?? 0;
      if (after > before) scaleOutTimes.push(states[i]?.timeSec ?? 0);
    }
    expect(scaleOutTimes.length).toBeGreaterThan(1);
    for (let i = 1; i < scaleOutTimes.length; i += 1) {
      const gap = (scaleOutTimes[i] ?? 0) - (scaleOutTimes[i - 1] ?? 0);
      expect(gap).toBeGreaterThanOrEqual(DEFAULT_PARAMS.autoscaleCooldownSec);
    }
  });

  it('never scales out while utilization stays low', () => {
    const { states } = run('baseline', 120, 1, {
      serverCount: 4,
      offeredRps: 50,
      autoscalingEnabled: true,
      autoscaleMinServers: 1,
      autoscaleMaxServers: 6,
    });
    for (const state of states) {
      expect(state.serverCount).toBeLessThanOrEqual(4);
    }
    // Low load does scale in once the low-utilization time is sustained.
    expect(states[states.length - 1]?.serverCount).toBeLessThan(4);
  });
});

describe('boundary cases', () => {
  it('zero servers serves nothing, errors everything, and never crashes', () => {
    const { states, metrics } = run('baseline', 60, 1, { serverCount: 0 });
    expectFiniteMetrics(metrics);
    expect(states[states.length - 1]?.servedTotal).toBe(0);
    expect(metrics[metrics.length - 1]?.servedRps).toBe(0);
    expect(metrics[metrics.length - 1]?.errorRate).toBe(1);
    // Even before any tick, nothing can serve, so the error rate is 1.
    expect(deriveMetrics(createInitialState({ ...DEFAULT_PARAMS, serverCount: 0 }), {
      ...DEFAULT_PARAMS,
      serverCount: 0,
    }).errorRate).toBe(1);
  });

  it('100% cache miss sends all served traffic to the database', () => {
    const { metrics } = run('baseline', 30, 1, { cacheHitRate: 0 });
    const last = metrics[metrics.length - 1];
    expect(last?.dbLoadRps).toBeCloseTo(last?.servedRps ?? 0);
  });

  it('offered 0 leaves every rate at 0 with no NaN', () => {
    const { metrics } = run('baseline', 10, 1, { offeredRps: 0 });
    expectFiniteMetrics(metrics);
    for (const m of metrics) {
      expect(m.servedRps).toBe(0);
      expect(m.throughputRps).toBe(0);
      expect(m.latencyMs).toBe(0);
      expect(m.utilization).toBe(0);
      expect(m.errorRate).toBe(0);
      expect(m.dbLoadRps).toBe(0);
    }
  });

  it('the queue never exceeds its cap; the excess becomes drops', () => {
    const { states, metrics } = run('server-overload');
    expectFiniteMetrics(metrics);
    for (const state of states) {
      expect(state.queueDepth).toBeLessThanOrEqual(500);
    }
    expect(states[states.length - 1]?.droppedTotal).toBeGreaterThan(0);
  });
});
