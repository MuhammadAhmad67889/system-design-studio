import { describe, expect, it } from 'vitest';
import {
  MAX_HISTORY_EVENTS,
  MAX_HISTORY_SNAPSHOTS,
  createHistory,
  exportHistory,
  makeSnapshot,
  metricsAtSnapshot,
  recordEvents,
  recordSnapshot,
  snapshotAt,
  type SimulationSnapshot,
} from '@/lib/engine/history';
import {
  DEFAULT_PARAMS,
  createInitialState,
  deriveMetrics,
  type PlaygroundState,
} from '@/lib/engine/model';
import type { NodeRuntime } from '@/lib/engine/runtime';
import type { SimEvent } from '@/lib/engine/events';

function snapshotAtTime(timeSec: number): SimulationSnapshot {
  const state: PlaygroundState = {
    ...createInitialState(DEFAULT_PARAMS),
    timeSec,
    offeredRps: 100 + timeSec,
  };
  return makeSnapshot(state, deriveMetrics(state, DEFAULT_PARAMS), []);
}

function eventAt(id: number, timeSec: number): SimEvent {
  return {
    id,
    timeSec,
    type: 'RequestCreated',
    sourceId: 'users',
    payload: { count: 5 },
  };
}

describe('recordSnapshot', () => {
  it('keeps snapshots in time order', () => {
    let history = createHistory('baseline', 1, DEFAULT_PARAMS);
    history = recordSnapshot(history, snapshotAtTime(0));
    history = recordSnapshot(history, snapshotAtTime(1));
    history = recordSnapshot(history, snapshotAtTime(2));
    expect(history.snapshots.map((item) => item.timeSec)).toEqual([0, 1, 2]);
  });

  it('replaces a snapshot for a time already recorded instead of duplicating it', () => {
    let history = createHistory('baseline', 1, DEFAULT_PARAMS);
    history = recordSnapshot(history, snapshotAtTime(1));
    history = recordSnapshot(history, snapshotAtTime(1));
    expect(history.snapshots).toHaveLength(1);
  });

  it('caps the list at the maximum, dropping the oldest first', () => {
    let history = createHistory('baseline', 1, DEFAULT_PARAMS);
    for (let i = 0; i < MAX_HISTORY_SNAPSHOTS + 10; i += 1) {
      history = recordSnapshot(history, snapshotAtTime(i));
    }
    expect(history.snapshots).toHaveLength(MAX_HISTORY_SNAPSHOTS);
    expect(history.snapshots[0]?.timeSec).toBe(10);
  });
});

describe('recordEvents', () => {
  it('caps the archive at the maximum, dropping the oldest first', () => {
    let history = createHistory('baseline', 1, DEFAULT_PARAMS);
    const events = Array.from({ length: MAX_HISTORY_EVENTS + 5 }, (_, i) =>
      eventAt(i, i * 0.05),
    );
    history = recordEvents(history, events);
    expect(history.events).toHaveLength(MAX_HISTORY_EVENTS);
    expect(history.events[0]?.id).toBe(5);
  });
});

describe('snapshotAt', () => {
  it('returns the latest snapshot at or before the requested time', () => {
    let history = createHistory('baseline', 1, DEFAULT_PARAMS);
    for (const time of [0, 1, 2, 5]) {
      history = recordSnapshot(history, snapshotAtTime(time));
    }
    expect(snapshotAt(history, 3)?.timeSec).toBe(2);
    expect(snapshotAt(history, 5)?.timeSec).toBe(5);
    expect(snapshotAt(history, 0)?.timeSec).toBe(0);
  });

  it('returns the earliest snapshot when the time is before the first one', () => {
    let history = createHistory('baseline', 1, DEFAULT_PARAMS);
    history = recordSnapshot(history, snapshotAtTime(2));
    expect(snapshotAt(history, 0)?.timeSec).toBe(2);
  });

  it('returns null when nothing has been recorded', () => {
    const history = createHistory('baseline', 1, DEFAULT_PARAMS);
    expect(snapshotAt(history, 5)).toBeNull();
  });
});

describe('metricsAtSnapshot', () => {
  it('re-derives the recorded metrics from the recorded state', () => {
    const history = createHistory('baseline', 1, DEFAULT_PARAMS);
    const snapshot = snapshotAtTime(3);
    expect(metricsAtSnapshot(history, snapshot)).toEqual(snapshot.metrics);
  });
});

describe('exportHistory', () => {
  it('exports the real recorded snapshots and events as JSON', () => {
    let history = createHistory('traffic-spike', 7, DEFAULT_PARAMS);
    history = recordSnapshot(history, snapshotAtTime(0));
    history = recordSnapshot(history, snapshotAtTime(1));
    history = recordEvents(history, [eventAt(0, 0.05), eventAt(1, 0.1)]);
    const parsed = JSON.parse(exportHistory(history)) as {
      scenario: string;
      seed: number;
      snapshotCount: number;
      eventCount: number;
      snapshots: SimulationSnapshot[];
      events: SimEvent[];
    };
    expect(parsed.scenario).toBe('traffic-spike');
    expect(parsed.seed).toBe(7);
    expect(parsed.snapshotCount).toBe(2);
    expect(parsed.eventCount).toBe(2);
    expect(parsed.snapshots[1]?.timeSec).toBe(1);
    expect(parsed.events[0]?.type).toBe('RequestCreated');
  });

  it('round-trips: scrubbing to a time reproduces the recorded state at that time', () => {
    let history = createHistory('baseline', 1, DEFAULT_PARAMS);
    for (const time of [0, 1, 2, 3]) {
      history = recordSnapshot(history, snapshotAtTime(time));
    }
    const exported = JSON.parse(exportHistory(history)) as {
      snapshots: SimulationSnapshot[];
    };
    const restored = createHistory('baseline', 1, DEFAULT_PARAMS);
    const withSnapshots = exported.snapshots.reduce(
      (acc, item) => recordSnapshot(acc, item),
      restored,
    );
    expect(snapshotAt(withSnapshots, 2.4)?.state.offeredRps).toBe(102);
    expect(snapshotAt(withSnapshots, 2.4)?.timeSec).toBe(2);
  });
});

describe('makeSnapshot', () => {
  it('keeps the node runtimes with the snapshot', () => {
    const state = createInitialState(DEFAULT_PARAMS);
    const node: NodeRuntime = {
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
      servedTotal: 0,
      overloaded: false,
      perServerRps: [50, 50],
      failureKind: null,
      failureStatus: null,
      recoveringReadyInSec: 0,
    };
    const snapshot = makeSnapshot(state, deriveMetrics(state, DEFAULT_PARAMS), [node]);
    expect(snapshot.nodes[0]?.perServerRps).toEqual([50, 50]);
  });
});
