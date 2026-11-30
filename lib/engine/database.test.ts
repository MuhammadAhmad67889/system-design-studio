import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DATABASE_CONFIG,
  checkReadYourWrite,
  createDbState,
  databaseConfigFromNode,
  databaseConfigProblems,
  databaseStep,
  recordTestWrite,
  shardForKey,
} from '@/lib/engine/database';

function config(overrides: Partial<typeof DEFAULT_DATABASE_CONFIG> = {}) {
  return { ...DEFAULT_DATABASE_CONFIG, ...overrides };
}

describe('databaseConfigFromNode', () => {
  it('fills in defaults and clamps impossible values', () => {
    expect(databaseConfigFromNode({})).toEqual(DEFAULT_DATABASE_CONFIG);
    const parsed = databaseConfigFromNode({
      replicaCount: 99,
      replicationLagMs: -5,
      maxConnections: 0,
      shardCount: 100,
    });
    expect(parsed.replicaCount).toBe(8);
    expect(parsed.replicationLagMs).toBe(0);
    expect(parsed.maxConnections).toBe(1);
    expect(parsed.shardCount).toBe(64);
  });

  it('names problems with bad values', () => {
    expect(databaseConfigProblems({ replicaCount: 9 })).toHaveLength(1);
    expect(databaseConfigProblems({ maxConnections: 0 })).toHaveLength(1);
    expect(databaseConfigProblems({ shardCount: 0 })).toHaveLength(1);
    expect(databaseConfigProblems({ replicationLagMs: 20000 })).toHaveLength(1);
    expect(databaseConfigProblems({ replicaCount: 2 })).toHaveLength(0);
  });
});

describe('shardForKey', () => {
  it('splits keys across shards and keeps one key on one shard', () => {
    const shards = new Set<number>();
    for (let i = 0; i < 100; i += 1) {
      shards.add(shardForKey(`user-${i}`, 4));
    }
    expect(shards.size).toBe(4);
    expect(shardForKey('hot-0', 4)).toBe(shardForKey('hot-0', 4));
  });

  it('skews one shard when a single hot key dominates', () => {
    const counts = [0, 0, 0, 0];
    for (let i = 0; i < 100; i += 1) {
      const shard = shardForKey('hot-0', 4);
      counts[shard] = (counts[shard] ?? 0) + 1;
    }
    expect(Math.max(...counts)).toBe(100);
    expect(counts.filter((count) => count === 0)).toHaveLength(3);
  });

  it('does not shard when the shard count is one', () => {
    for (let i = 0; i < 20; i += 1) {
      expect(shardForKey(`user-${i}`, 1)).toBe(0);
    }
  });
});

describe('read/write split', () => {
  it('sends reads to the replicas in turn and writes to the primary', () => {
    const state = createDbState(config({ replicaCount: 2 }));
    const ops = [
      { kind: 'read' as const, key: 'hot-0' },
      { kind: 'read' as const, key: 'hot-1' },
      { kind: 'read' as const, key: 'hot-2' },
      { kind: 'write' as const, key: 'hot-0' },
    ];
    const result = databaseStep(state, ops, 1, 0.05, config({ replicaCount: 2 }));
    expect(result.admitted).toHaveLength(4);
    // Two reads went to replica 0, one to replica 1 (round-robin);
    // the write went to the primary.
    expect(result.state.replicaLoadRps).toEqual([40, 20]);
    expect(result.state.primaryLoadRps).toBe(20);
    expect(result.state.readsTotal).toBe(3);
    expect(result.state.writesTotal).toBe(1);
  });

  it('sends reads to the primary when there are no replicas', () => {
    const state = createDbState(config({ replicaCount: 0 }));
    const ops = [
      { kind: 'read' as const, key: 'hot-0' },
      { kind: 'write' as const, key: 'hot-0' },
    ];
    const result = databaseStep(state, ops, 1, 0.05, config({ replicaCount: 0 }));
    expect(result.state.primaryLoadRps).toBe(40);
    expect(result.state.replicaLoadRps).toEqual([]);
  });
});

describe('replication lag and read-your-write', () => {
  it('fails the read-your-write check inside the lag and passes after it', () => {
    const state = createDbState(config({ replicationLagMs: 300 }));
    const { state: written } = recordTestWrite(state, 10);
    expect(checkReadYourWrite(written, 'ryw-0', 10.1, 300)).toBe(false);
    expect(checkReadYourWrite(written, 'ryw-0', 10.29, 300)).toBe(false);
    expect(checkReadYourWrite(written, 'ryw-0', 10.3, 300)).toBe(true);
    expect(checkReadYourWrite(written, 'ryw-0', 11, 300)).toBe(true);
  });

  it('passes for a key with no recent write', () => {
    const state = createDbState(config({ replicationLagMs: 300 }));
    expect(checkReadYourWrite(state, 'never-written', 10, 300)).toBe(true);
  });

  it('counts stale reads when a replica serves a fresh write too early', () => {
    const state = createDbState(config({ replicaCount: 1, replicationLagMs: 300 }));
    const write = databaseStep(
      state,
      [{ kind: 'write', key: 'hot-0' }],
      10,
      0.05,
      config({ replicaCount: 1, replicationLagMs: 300 }),
    );
    const read = databaseStep(
      write.state,
      [{ kind: 'read', key: 'hot-0' }],
      10.1,
      0.05,
      config({ replicaCount: 1, replicationLagMs: 300 }),
    );
    expect(read.staleReads).toBe(1);
    expect(read.state.staleReads).toBe(1);
    const late = databaseStep(
      read.state,
      [{ kind: 'read', key: 'hot-0' }],
      10.5,
      0.05,
      config({ replicaCount: 1, replicationLagMs: 300 }),
    );
    expect(late.staleReads).toBe(0);
  });

  it('never counts a stale read when the lag is zero', () => {
    const state = createDbState(config({ replicaCount: 1, replicationLagMs: 0 }));
    const write = databaseStep(
      state,
      [{ kind: 'write', key: 'hot-0' }],
      10,
      0.05,
      config({ replicaCount: 1, replicationLagMs: 0 }),
    );
    const read = databaseStep(
      write.state,
      [{ kind: 'read', key: 'hot-0' }],
      10,
      0.05,
      config({ replicaCount: 1, replicationLagMs: 0 }),
    );
    expect(read.staleReads).toBe(0);
  });
});

describe('connection limits', () => {
  it('queues excess operations and serves them on a later step', () => {
    const cfg = config({ maxConnections: 2 });
    let state = createDbState(cfg);
    const ops = Array.from({ length: 5 }, (_, i) => ({
      kind: 'read' as const,
      key: `user-${i}`,
    }));
    const first = databaseStep(state, ops, 1, 0.05, cfg);
    expect(first.admitted).toHaveLength(2);
    expect(first.queued).toHaveLength(3);
    expect(first.rejected).toHaveLength(0);
    expect(first.state.connectionsInUse).toBe(2);
    state = first.state;
    const second = databaseStep(state, [], 1.05, 0.05, cfg);
    expect(second.admitted).toHaveLength(2);
    expect(second.state.connectionQueue).toHaveLength(1);
    const third = databaseStep(second.state, [], 1.1, 0.05, cfg);
    expect(third.admitted).toHaveLength(1);
    expect(third.state.connectionQueue).toHaveLength(0);
  });

  it('rejects operations when the connection queue is full', () => {
    const cfg = config({ maxConnections: 1 });
    let state = createDbState(cfg);
    // Fill the queue past its cap: 1 admitted + 200 queued, the rest rejected.
    const ops = Array.from({ length: 250 }, (_, i) => ({
      kind: 'read' as const,
      key: `user-${i}`,
    }));
    const result = databaseStep(state, ops, 1, 0.05, cfg);
    expect(result.admitted).toHaveLength(1);
    expect(result.queued).toHaveLength(200);
    expect(result.rejected.length).toBeGreaterThan(0);
    expect(result.state.rejectedTotal).toBe(result.rejected.length);
    state = result.state;
    // A later step with no new work still drains the queue.
    const drain = databaseStep(state, [], 1.05, 0.05, cfg);
    expect(drain.admitted).toHaveLength(1);
  });

  it('measures per-shard load from the admitted operations', () => {
    const cfg = config({ shardCount: 4, maxConnections: 20 });
    const state = createDbState(cfg);
    const ops = Array.from({ length: 20 }, (_, i) => ({
      kind: 'read' as const,
      key: `user-${i}`,
    }));
    const result = databaseStep(state, ops, 1, 0.05, cfg);
    const total = result.state.shardLoadRps.reduce((sum, value) => sum + value, 0);
    expect(total).toBeCloseTo(400);
    expect(result.state.shardLoadRps.some((value) => value > 0)).toBe(true);
  });
});
