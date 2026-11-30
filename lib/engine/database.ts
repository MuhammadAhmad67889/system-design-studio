/*
 * Database behaviour: read/write split, replicas with real
 * replication lag, connection limits, and sharding.
 *
 * Every database operation is one record with a kind (read or
 * write) and a key. Writes always go to the primary; reads go
 * to the replicas in turn, or to the primary when there are no
 * replicas. A write is visible on a replica only after the
 * replication lag has passed, so a read of the same key inside
 * the lag window is measurably stale — the engine counts those
 * stale reads instead of pretending the replica is up to date.
 * A shard is picked by hashing the key, so one hot key lands on
 * one shard and skews it.
 *
 * Connections are the scarce resource: each connection serves
 * one operation per simulation step. When more operations arrive
 * than there are connections, the excess waits in a connection
 * queue; when that queue is full too, the operation is rejected.
 * The queue is first-in first-out, and queued operations are
 * attempted again on later steps.
 */

import { hashKey } from "@/lib/engine/router";

/** What the topology node config says about the database. */
export interface DatabaseConfig {
  /** Read replicas; 0 means reads go to the primary too. */
  replicaCount: number;
  /** Milliseconds a write takes to reach a replica. */
  replicationLagMs: number;
  /** Connections; each serves one operation per simulation step. */
  maxConnections: number;
  /** Shards; 1 means the database is not sharded. */
  shardCount: number;
}

/** The database's defaults, used when the node config says nothing. */
export const DEFAULT_DATABASE_CONFIG: DatabaseConfig = {
  replicaCount: 2,
  replicationLagMs: 0,
  maxConnections: 20,
  shardCount: 1,
};

/** Bounds the config values are clamped to. */
export const DB_REPLICA_MIN = 0;
export const DB_REPLICA_MAX = 8;
export const DB_LAG_MIN_MS = 0;
export const DB_LAG_MAX_MS = 10000;
export const DB_CONNECTIONS_MIN = 1;
export const DB_CONNECTIONS_MAX = 1000;
export const DB_SHARD_MIN = 1;
export const DB_SHARD_MAX = 64;

/** Most operations the connection queue holds before it starts rejecting. */
export const DB_CONNECTION_QUEUE_CAP = 200;
/** Most recent writes remembered for the read-your-write check. */
export const DB_RECENT_WRITES_CAP = 100;

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.floor(value)));
}

/**
 * Read a database config out of a topology node's free-form
 * config record, filling in defaults and clamping impossible
 * values.
 */
export function databaseConfigFromNode(
  config: Record<string, unknown>,
): DatabaseConfig {
  return {
    replicaCount: clampInt(
      finiteNumber(config.replicaCount, DEFAULT_DATABASE_CONFIG.replicaCount),
      DB_REPLICA_MIN,
      DB_REPLICA_MAX,
    ),
    replicationLagMs: clampInt(
      finiteNumber(config.replicationLagMs, DEFAULT_DATABASE_CONFIG.replicationLagMs),
      DB_LAG_MIN_MS,
      DB_LAG_MAX_MS,
    ),
    maxConnections: clampInt(
      finiteNumber(config.maxConnections, DEFAULT_DATABASE_CONFIG.maxConnections),
      DB_CONNECTIONS_MIN,
      DB_CONNECTIONS_MAX,
    ),
    shardCount: clampInt(
      finiteNumber(config.shardCount, DEFAULT_DATABASE_CONFIG.shardCount),
      DB_SHARD_MIN,
      DB_SHARD_MAX,
    ),
  };
}

/** Plain-language problems with a database config, empty when it is usable. */
export function databaseConfigProblems(config: Record<string, unknown>): string[] {
  const problems: string[] = [];
  const check = (key: string, min: number, max: number, label: string) => {
    const value = config[key];
    if (value === undefined) return;
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < min ||
      value > max
    ) {
      problems.push(`${label} must be between ${min} and ${max}.`);
    }
  };
  check("replicaCount", DB_REPLICA_MIN, DB_REPLICA_MAX, "Replica count");
  check("replicationLagMs", DB_LAG_MIN_MS, DB_LAG_MAX_MS, "Replication lag");
  check("maxConnections", DB_CONNECTIONS_MIN, DB_CONNECTIONS_MAX, "Connection limit");
  check("shardCount", DB_SHARD_MIN, DB_SHARD_MAX, "Shard count");
  return problems;
}

/** One database operation: a read or a write of one key. */
export interface DbOperation {
  kind: "read" | "write";
  key: string;
}

/** A write the replicas have not necessarily caught up with yet. */
export interface RecentWrite {
  key: string;
  writtenAtSec: number;
}

/** The database's live state, carried by the engine. */
export interface DbState {
  /** Operations waiting for a free connection, oldest first. */
  connectionQueue: DbOperation[];
  /** Operations rejected because the connection queue was full. */
  rejectedTotal: number;
  /** Operations that waited in the connection queue and later ran. */
  queuedTotal: number;
  /** Writes served by the primary, in total. */
  writesTotal: number;
  /** Reads served, in total. */
  readsTotal: number;
  /** Reads that saw a stale replica inside the lag window. */
  staleReads: number;
  /** Next replica a read goes to (round-robin). */
  nextReplica: number;
  /** Recent writes, for the read-your-write check. */
  recentWrites: RecentWrite[];
  /** Counter for read-your-write test keys. */
  testWriteSeq: number;
  /** Load this step, per destination, in operations per second. */
  primaryLoadRps: number;
  replicaLoadRps: number[];
  shardLoadRps: number[];
  /** Connections in use this step. */
  connectionsInUse: number;
  /**
   * Replica index that took over as primary after a promotion,
   * or null while the original primary serves writes. Writes go
   * to this replica while it is set.
   */
  promotedReplica: number | null;
}

/** A fresh database state for the given config. */
export function createDbState(config: DatabaseConfig): DbState {
  return {
    connectionQueue: [],
    rejectedTotal: 0,
    queuedTotal: 0,
    writesTotal: 0,
    readsTotal: 0,
    staleReads: 0,
    nextReplica: 0,
    recentWrites: [],
    testWriteSeq: 0,
    primaryLoadRps: 0,
    replicaLoadRps: Array.from({ length: config.replicaCount }, () => 0),
    shardLoadRps: Array.from({ length: config.shardCount }, () => 0),
    connectionsInUse: 0,
    promotedReplica: null,
  };
}

/** Which shard a key lives on: its hash, modulo the shard count. */
export function shardForKey(key: string, shardCount: number): number {
  const count = Math.max(1, Math.floor(shardCount));
  return hashKey(key) % count;
}

/**
 * The read-your-write check: true when a replica would serve the
 * fresh value of `key` at `timeSec`, false while the write is
 * still inside the lag window. A key with no recent write is
 * always fresh — there is nothing new to miss. When a key was
 * written several times, the latest write is the one that
 * matters: an older write may be past the lag while a newer one
 * is still catching up.
 */
export function checkReadYourWrite(
  state: DbState,
  key: string,
  timeSec: number,
  lagMs: number,
): boolean {
  let latest: RecentWrite | undefined;
  for (const write of state.recentWrites) {
    if (write.key === key) latest = write;
  }
  if (!latest) return true;
  return timeSec >= latest.writtenAtSec + lagMs / 1000;
}

/**
 * Record a write the learner made by hand (the read-your-write
 * test key): it counts as a primary write and the replicas need
 * the lag before they show it. Returns the new state and the
 * key that was written.
 */
export function recordTestWrite(
  state: DbState,
  timeSec: number,
): { state: DbState; key: string } {
  const key = `ryw-${state.testWriteSeq}`;
  const recentWrites = [...state.recentWrites, { key, writtenAtSec: timeSec }].slice(
    -DB_RECENT_WRITES_CAP,
  );
  return {
    state: {
      ...state,
      testWriteSeq: state.testWriteSeq + 1,
      writesTotal: state.writesTotal + 1,
      recentWrites,
    },
    key,
  };
}

export interface DbStepResult {
  state: DbState;
  /** Operations that ran this step. */
  admitted: DbOperation[];
  /** Operations that waited this step (still in the queue). */
  queued: DbOperation[];
  /** Operations rejected this step (the queue was full). */
  rejected: DbOperation[];
  /** New operations that joined the queue this step. */
  queuedNew: number;
  /** Admitted reads that saw a stale replica. */
  staleReads: number;
  /** Operations that failed because the database was down. */
  failedCount: number;
}

/**
 * Run one step's database operations through the connection
 * limit. Queued operations from earlier steps run first, then
 * the new ones, in order. Each connection serves one operation
 * per step; the rest wait, and anything past the queue cap is
 * rejected. Writes go to the primary and are remembered for the
 * read-your-write check; reads go to the replicas in turn (or
 * the primary when there are none). Per-destination and
 * per-shard loads are measured for this step, in operations
 * per second.
 *
 * When the database is down (`dbFailed`), every waiting and new
 * operation fails at once: nothing runs, nothing queues, and
 * the queue is cleared — a down database refuses what was
 * waiting for it too. The loads still measure the attempted
 * operations, so the database node shows the load that hit it.
 */
export function databaseStep(
  state: DbState,
  operations: DbOperation[],
  timeSec: number,
  dtSec: number,
  config: DatabaseConfig,
  dbFailed = false,
): DbStepResult {
  const waiting = [...state.connectionQueue, ...operations];
  const capacity = Math.max(0, config.maxConnections);
  const admitted = dbFailed ? [] : waiting.slice(0, capacity);
  const stillWaiting = dbFailed ? [] : waiting.slice(capacity);
  const overflow = dbFailed ? [] : stillWaiting.slice(DB_CONNECTION_QUEUE_CAP);
  const queued = dbFailed ? [] : stillWaiting.slice(0, DB_CONNECTION_QUEUE_CAP);
  const failedCount = dbFailed ? waiting.length : 0;
  // New operations that joined the queue this step: the ones in
  // the new batch that were neither admitted nor rejected.
  const queuedNew = dbFailed
    ? 0
    : operations.filter((operation) => {
        const index = waiting.indexOf(operation);
        return index >= capacity && index < capacity + DB_CONNECTION_QUEUE_CAP;
      }).length;

  let staleReads = 0;
  let readsTotal = state.readsTotal;
  let writesTotal = state.writesTotal;
  let nextReplica = state.nextReplica;
  const replicaLoads = Array.from({ length: config.replicaCount }, () => 0);
  const shardLoads = Array.from({ length: config.shardCount }, () => 0);
  let primaryOps = 0;
  const recentWrites = [...state.recentWrites];
  const lagSec = config.replicationLagMs / 1000;

  // Loads measure what was attempted: the admitted operations
  // normally, everything waiting when the database is down (a
  // failed write never lands, so it is not remembered for the
  // read-your-write check and does not count in the totals).
  const measured = dbFailed ? waiting : admitted;
  // A promoted replica takes the primary's job: writes land on
  // it, and the original primary serves nothing.
  const promoted =
    state.promotedReplica !== null &&
    state.promotedReplica >= 0 &&
    state.promotedReplica < config.replicaCount
      ? state.promotedReplica
      : null;
  for (const operation of measured) {
    const shard = shardForKey(operation.key, config.shardCount);
    shardLoads[shard] = (shardLoads[shard] ?? 0) + 1;
    if (operation.kind === "write") {
      if (promoted !== null) {
        replicaLoads[promoted] = (replicaLoads[promoted] ?? 0) + 1;
      } else {
        primaryOps += 1;
      }
      if (!dbFailed) {
        writesTotal += 1;
        recentWrites.push({ key: operation.key, writtenAtSec: timeSec });
      }
    } else {
      if (!dbFailed) readsTotal += 1;
      if (config.replicaCount > 0) {
        const replica = nextReplica % config.replicaCount;
        replicaLoads[replica] = (replicaLoads[replica] ?? 0) + 1;
        nextReplica += 1;
        // A read that errors at a failed database never sees a
        // stale replica — it sees nothing at all.
        if (!dbFailed) {
          let latest: RecentWrite | undefined;
          for (const item of recentWrites) {
            if (item.key === operation.key) latest = item;
          }
          if (latest && timeSec < latest.writtenAtSec + lagSec) {
            staleReads += 1;
          }
        }
      } else {
        primaryOps += 1;
      }
    }
  }
  // Old writes stop mattering once the lag has passed for all of
  // them; keep only the ones a read could still catch stale.
  const keptWrites = recentWrites
    .filter((item) => timeSec < item.writtenAtSec + lagSec + 1)
    .slice(-DB_RECENT_WRITES_CAP);

  const rate = dtSec > 0 ? 1 / dtSec : 0;
  return {
    state: {
      ...state,
      connectionQueue: queued,
      rejectedTotal: state.rejectedTotal + overflow.length,
      queuedTotal: state.queuedTotal + queuedNew,
      writesTotal,
      readsTotal,
      staleReads: state.staleReads + staleReads,
      nextReplica,
      recentWrites: keptWrites,
      primaryLoadRps: primaryOps * rate,
      replicaLoadRps: replicaLoads.map((count) => count * rate),
      shardLoadRps: shardLoads.map((count) => count * rate),
      connectionsInUse: admitted.length,
    },
    admitted,
    queued,
    rejected: overflow,
    queuedNew,
    staleReads,
    failedCount,
  };
}
