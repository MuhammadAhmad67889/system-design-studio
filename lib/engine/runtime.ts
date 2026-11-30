/*
 * Simulation Engine: per-node runtimes, event processor, scheduler
 * input — the event-driven core that replaces the single-module
 * `tick()` model.
 *
 * How a step runs (one fixed step, dtSec):
 *   1. The scenario script sets the offered load (from the traffic
 *      profile), cache hit rate, database failure, and replication
 *      lag for this step's time.
 *   2. The server-pool runtime runs the autoscaling policy; a
 *      scale decision goes through the event queue as a ServerAdded
 *      / ServerRemoved event, and the processor applies it before
 *      the queue drains, so a new server serves in the same step.
 *      Partition transitions emit their Started / Ended events.
 *   3. Backpressure slows arrivals when the queue is near full;
 *      the network layer applies link latency, loss, and
 *      partitions to the arrivals; the router sends the survivors
 *      to the pool's servers.
 *   4. The queue runtime works through the backlog first and new
 *      arrivals after, limited by server capacity and by what its
 *      consumers can finish in the step. Items that waited too
 *      long may fail: they are retried up to the retry limit,
 *      and items that fail every attempt land in the dead-letter
 *      queue.
 *   5. Each surviving request is dealt a kind and a key by exact
 *      quota — the configured cache hit rate is the share of
 *      reads dealt to the three hot keys, the rest get keys that
 *      never repeat — and reads go through the real entry-level
 *      cache: a hit skips the database, a miss (or a write) goes
 *      to it. Database operations split reads to the replicas
 *      and writes to the primary, through the connection limit,
 *      sharded by key hash.
 *   6. The event processor drains the queue in causal order
 *      (simulation time, then emission order) and applies the
 *      cross-node effects: overload flags and the timeline's
 *      event list for the step.
 *   7. Node views (status, load, queue depth, cache / database /
 *      queue detail) and the aggregate snapshot are derived from
 *      the runtimes, so the diagram, the metric cards, and the
 *      timeline all read one state.
 *
 * The engine is pure: no randomness, no clock, no I/O. Same seed
 * + same inputs = same trace. Randomness comes only from seeded
 * generators keyed by the engine seed and the tick index.
 */

import {
  autoscaleStep,
  serverUtilization,
  SCALE_OUT_UTILIZATION,
  type AutoscaleConfig,
} from "@/lib/engine/autoscaling";
import {
  failureStateForNode,
  flakyShareForNode,
  isFailureExpired,
  isNodeCrashed,
  isNodePartitionedOff,
  slowLatencyForNode,
  type FailureKind,
  type InjectedFailure,
} from "@/lib/engine/failure";
import {
  chaosEffectsForFailures,
  poolDownServers,
} from "@/lib/engine/chaos";
import {
  cacheConfigFromNode,
  cacheLookup,
  cacheTrim,
  createCacheState,
  type CacheState,
} from "@/lib/engine/cache";
import {
  databaseConfigFromNode,
  databaseStep,
  createDbState,
  type DbOperation,
  type DbState,
} from "@/lib/engine/database";
import {
  backpressureFactor,
  consumerCapacityPerStep,
  createQueueState,
  itemFailureProbability,
  processQueueItems,
  queueConfigFromNode,
  type DlqEntry,
  type QueueConfig,
  type QueueState,
} from "@/lib/engine/queue";
import {
  sortEvents,
  type SimEvent,
  type SimEventType,
} from "@/lib/engine/events";
import {
  defaultPlaygroundTopology,
  validateTopology,
  type SimNodeType,
  type Topology,
} from "@/lib/engine/topology";
import {
  ERROR_RATE_WINDOW_SEC,
  MAX_QUEUE,
  createInitialState,
  deriveMetrics,
  safeParams,
  scriptForScenario,
  type PlaygroundMetrics,
  type PlaygroundParams,
  type PlaygroundState,
  type ScenarioId,
} from "@/lib/engine/model";
import {
  profileForScenario,
  type TrafficProfile,
} from "@/lib/engine/traffic";
import {
  ROUTER_BATCH_KEYS,
  createRouter,
  recordServed,
  releaseConnections,
  resizeRouter,
  routeBatch,
  type RouterState,
  type RouterStrategy,
} from "@/lib/engine/router";
import {
  healPartition,
  isEdgePartitioned,
  isPathPartitioned,
  pathEdges,
  pathLatencyMs,
  pathLossRateWithExtra,
  type LinkPartition,
} from "@/lib/engine/network";
import { createSeededRandom } from "@/lib/engine/random";
import {
  appendTrace,
  sampleTrace,
  TRACE_SAMPLE_EVERY_TICKS,
  type SampledTrace,
} from "@/lib/engine/tracing";
import {
  FIXED_STEP_SEC,
} from "@/lib/engine/scheduler";
import type { NodeStatus } from "@/lib/types";

export type { SimEvent, SimEventType };

/**
 * Simulation times are sums of 0.05s fixed steps; without rounding,
 * twenty additions of 0.05 land on 1.0000000000000002 instead of 1.
 * Rounding to nanoseconds keeps times and clocks exact for the
 * comparisons the model makes (window edges, sustain times).
 */
function roundTime(value: number): number {
  return Math.round(value * 1e9) / 1e9;
}

/** Live state of one node: what the diagram and later steps read. */
export interface CacheNodeDetail {
  hits: number;
  misses: number;
  hitRate: number;
  entries: number;
  evictions: number;
  invalidations: number;
  failed: boolean;
}

export interface DbNodeDetail {
  primaryLoadRps: number;
  replicaLoadRps: number[];
  shardLoadRps: number[];
  connectionsInUse: number;
  connectionQueueDepth: number;
  rejectedTotal: number;
  staleReads: number;
  writesTotal: number;
  readsTotal: number;
  /** Replica index serving writes after a promotion, or null while the original primary does. */
  primaryReplica: number | null;
}

export interface QueueNodeDetail {
  consumerCount: number;
  processingDelayMs: number;
  retriesTotal: number;
  dlqCount: number;
  dlqEntries: DlqEntry[];
  shedTotal: number;
  backpressureActive: boolean;
}

export interface NodeRuntime {
  id: string;
  type: SimNodeType;
  status: NodeStatus;
  loadRps: number;
  utilization: number;
  queueDepth: number;
  serverCount: number;
  cacheHitRate: number;
  dbFailed: boolean;
  replicationLagMs: number;
  droppedTotal: number;
  servedTotal: number;
  /** True while the node is past its overload line. */
  overloaded: boolean;
  /** Served rate per server in the pool; only the server-pool node carries it. */
  perServerRps: number[];
  /** Failure kind open on this node, or null when it is healthy. */
  failureKind: FailureKind | null;
  /** "active" while the failure does damage, "recovering" while a restart runs. */
  failureStatus: "active" | "recovering" | null;
  /** Seconds until a restarting node serves again, 0 when not restarting. */
  recoveringReadyInSec: number;
  /** Cache detail; only the cache node carries it. */
  cacheDetail?: CacheNodeDetail;
  /** Database detail; only the database node carries it. */
  dbDetail?: DbNodeDetail;
  /** Queue detail; only the queue node carries it. */
  queueDetail?: QueueNodeDetail;
}

export interface EngineState {
  topology: Topology;
  params: PlaygroundParams;
  scenario: ScenarioId;
  seed: number;
  /** The traffic profile that owns this run's load curve. */
  profile: TrafficProfile;
  /** Router state: strategy, in-flight counts, per-server totals. */
  router: RouterState;
  /** Open and recently healed link partitions. */
  partitions: LinkPartition[];
  /** Failures injected on nodes (any node, any kind). */
  failures: InjectedFailure[];
  /** Entry-level cache state. */
  cache: CacheState;
  /** Database state: connection queue, replicas, shards, recent writes. */
  db: DbState;
  /** Queue state: retries, dead-letter queue, backpressure. */
  queue: QueueState;
  /** Fractional requests carried to the next tick, so a low rate
   *  serves its exact share over time instead of rounding up or
   *  down every step. */
  carry: number;
  /** Aggregate snapshot, same shape as the old model state. */
  state: PlaygroundState;
  nodes: NodeRuntime[];
  nextEventId: number;
  /** Events from the most recent tick, in causal order. */
  lastEvents: SimEvent[];
  /** Sampled request traces for this run, newest last, capped at 200. */
  traces: SampledTrace[];
}

/** Default seed: the model needs no randomness yet, but the seed is part of the engine's identity. */
export const DEFAULT_SEED = 1;

function nodeByType(nodes: NodeRuntime[], type: SimNodeType): NodeRuntime | undefined {
  return nodes.find((node) => node.type === type);
}

/**
 * True when a node cut off from its links sits on the path from
 * one node to another: traffic cannot cross a node that receives
 * nothing.
 */
function pathHasPartitionedOff(
  topology: Topology,
  failures: InjectedFailure[],
  fromId: string,
  toId: string,
  timeSec: number,
): boolean {
  const edges = pathEdges(topology, fromId, toId);
  const nodeIds = new Set<string>([fromId]);
  for (const edge of edges) {
    nodeIds.add(edge.from);
    nodeIds.add(edge.to);
  }
  for (const nodeId of nodeIds) {
    if (isNodePartitionedOff(failures, nodeId, timeSec)) return true;
  }
  return false;
}

/** The config record of the first topology node of a type, or an empty one. */
export function nodeConfigFor(topology: Topology, type: SimNodeType): Record<string, unknown> {
  return topology.nodes.find((node) => node.type === type)?.config ?? {};
}

/** One request the engine is about to serve: its kind and its key. */
export interface DealtRequest {
  kind: "read" | "write";
  key: string;
}

/**
 * Deal one tick's requests their kind and key, by exact quota
 * rather than by sampling: the read share is the traffic
 * profile's read ratio, and the hot share of reads is the
 * configured cache hit rate — the share of reads that go to the
 * three hot keys. Cold reads get keys that never repeat, so they
 * always miss; hot reads hit whenever the cache holds them. The
 * measured hit rate is therefore the configured rate when the
 * cache is healthy, and falls below it when the cache is small,
 * short-lived, evicting, or failed. Writes go to the hot keys
 * too, so a later read of the same key can catch a replica
 * behind. The dealing is a plain function of the tick index, so
 * the same tick always deals the same requests.
 */
export function dealRequests(
  count: number,
  readRatio: number,
  hotShare: number,
  tickIndex: number,
): DealtRequest[] {
  const reads = Math.round(count * Math.min(1, Math.max(0, readRatio)));
  const hotReads = Math.round(reads * Math.min(1, Math.max(0, hotShare)));
  const requests: DealtRequest[] = [];
  let hotIndex = 0;
  for (let i = 0; i < count; i += 1) {
    if (i < reads) {
      if (i < hotReads) {
        requests.push({ kind: "read", key: `hot-${(tickIndex + hotIndex) % 3}` });
        hotIndex += 1;
      } else {
        requests.push({ kind: "read", key: `cold-${tickIndex}-${i}` });
      }
    } else {
      requests.push({ kind: "write", key: `hot-${(tickIndex + hotIndex) % 3}` });
      hotIndex += 1;
    }
  }
  return requests;
}

/**
 * Split a total across servers in proportion to weights (the
 * in-flight counts when splitting served work). With no weight
 * anywhere the split is even, so a server never starves for want
 * of a weight. The parts sum to the total.
 */
function splitAcross(weights: number[], total: number): number[] {
  const count = weights.length;
  if (count === 0) return [];
  const weightTotal = weights.reduce((sum, weight) => sum + Math.max(0, weight), 0);
  if (weightTotal <= 0) {
    return Array.from({ length: count }, () => total / count);
  }
  return weights.map((weight) => (total * Math.max(0, weight)) / weightTotal);
}

/**
 * The request keys for one tick, drawn from a generator seeded by
 * the engine seed and the tick index — deterministic, with no
 * state to carry. Most keys are one of three hot keys, so hash
 * routing pins most traffic onto a few servers while round-robin
 * and least-connections spread it; the rest are spread over a
 * thousand ordinary users.
 */
function routingKeys(seed: number, tickIndex: number): string[] {
  const draw = createSeededRandom(seed * 1000003 + tickIndex);
  const keys: string[] = [];
  for (let i = 0; i < ROUTER_BATCH_KEYS; i += 1) {
    if (draw() < 0.7) {
      keys.push(`hot-${Math.floor(draw() * 3)}`);
    } else {
      keys.push(`user-${Math.floor(draw() * 1000)}`);
    }
  }
  return keys;
}

/**
 * Server-pool status from the same thresholds the diagram used
 * before the engine existed, so the picture does not change.
 */
function serverPoolStatus(utilizationValue: number, errorRate: number): NodeStatus {
  if (utilizationValue >= 0.95 || errorRate >= 0.1) return "degraded";
  if (utilizationValue >= 0.7 || errorRate >= 0.02) return "busy";
  return "healthy";
}

function queueStatus(queueDepth: number): NodeStatus {
  if (queueDepth >= 200) return "degraded";
  if (queueDepth > 0) return "busy";
  return "healthy";
}

/**
 * Fresh node views from an aggregate state: loads, statuses, and
 * the per-node numbers the diagram shows. Overload flags are the
 * only memory not in the aggregate state, so they are passed in.
 * Cache, database, and queue detail come from their own states;
 * `cacheLookups` is this tick's lookup count, for the cache
 * node's load.
 */
function buildNodeViews(
  topology: Topology,
  state: PlaygroundState,
  params: PlaygroundParams,
  metrics: PlaygroundMetrics,
  overloadedById: Map<string, boolean>,
  servedRps: number,
  perServerRps: number[] = [],
  cache: CacheState | null = null,
  db: DbState | null = null,
  queue: QueueState | null = null,
  queueConfig: QueueConfig | null = null,
  cacheLookups = 0,
  dtSec = 0,
  failures: InjectedFailure[] = [],
  timeSec = 0,
): NodeRuntime[] {
  // A failure outranks the load-based status: a crash is failed,
  // a slow, flaky, or cut-off node is degraded, until it recovers.
  const statusRank = (status: NodeStatus): number => {
    switch (status) {
      case "failed":
        return 3;
      case "degraded":
        return 2;
      case "busy":
        return 1;
      default:
        return 0;
    }
  };
  const worstStatus = (a: NodeStatus, b: NodeStatus): NodeStatus =>
    statusRank(a) >= statusRank(b) ? a : b;
  return topology.nodes.map((topologyNode) => {
    const overloaded = overloadedById.get(topologyNode.id) ?? false;
    const failureState = failureStateForNode(failures, topologyNode.id, timeSec);
    const failureStatusForView: NodeStatus =
      failureState?.kind === "crash"
        ? "failed"
        : failureState
          ? "degraded"
          : "healthy";
    const base: NodeRuntime = {
      id: topologyNode.id,
      type: topologyNode.type,
      status: "healthy",
      loadRps: 0,
      utilization: 0,
      queueDepth: 0,
      serverCount: 0,
      cacheHitRate: state.cacheHitRate,
      dbFailed: state.dbFailed,
      replicationLagMs: state.replicationLagMs,
      droppedTotal: state.droppedTotal,
      servedTotal: state.servedTotal,
      overloaded,
      perServerRps: [],
      failureKind: failureState?.kind ?? null,
      failureStatus: failureState?.status ?? null,
      recoveringReadyInSec:
        failureState?.status === "recovering"
          ? Math.max(
              0,
              (failures.find(
                (failure) =>
                  failure.nodeId === topologyNode.id &&
                  failure.status === "recovering",
              )?.readyAtSec ?? timeSec) - timeSec,
            )
          : 0,
    };
    switch (topologyNode.type) {
      case "client":
        return { ...base, loadRps: state.offeredRps, status: worstStatus("healthy", failureStatusForView) };
      case "load-balancer":
        return {
          ...base,
          loadRps: state.offeredRps,
          utilization: metrics.utilization,
          status: worstStatus(metrics.utilization >= 0.7 ? "busy" : "healthy", failureStatusForView),
        };
      case "queue":
        return {
          ...base,
          loadRps: state.offeredRps,
          queueDepth: state.queueDepth,
          status: worstStatus(queueStatus(state.queueDepth), failureStatusForView),
          queueDetail: queue
            ? {
                consumerCount: queueConfig?.consumerCount ?? 0,
                processingDelayMs: queueConfig?.processingDelayMs ?? 0,
                retriesTotal: queue.retriesTotal,
                dlqCount: queue.dlqTotal,
                dlqEntries: queue.dlqEntries,
                shedTotal: queue.shedTotal,
                backpressureActive: queue.shedding,
              }
            : undefined,
        };
      case "server-pool":
        return {
          ...base,
          loadRps: state.offeredRps,
          utilization: metrics.utilization,
          serverCount: state.serverCount,
          status: worstStatus(serverPoolStatus(metrics.utilization, metrics.errorRate), failureStatusForView),
          perServerRps,
        };
      case "cache":
        return {
          ...base,
          loadRps: dtSec > 0 ? cacheLookups / dtSec : 0,
          cacheHitRate: state.cacheHitRate,
          status: worstStatus(cache?.failed ? "degraded" : "healthy", failureStatusForView),
          cacheDetail: cache
            ? {
                hits: cache.hits,
                misses: cache.misses,
                hitRate: state.cacheHitRate,
                entries: cache.entries.length,
                evictions: cache.evictions,
                invalidations: cache.invalidations,
                failed: cache.failed,
              }
            : undefined,
        };
      case "database":
        return {
          ...base,
          loadRps: db
            ? db.primaryLoadRps +
              db.replicaLoadRps.reduce((sum, value) => sum + value, 0)
            : servedRps * (1 - state.cacheHitRate),
          status: worstStatus(state.dbFailed ? "failed" : "healthy", failureStatusForView),
          dbDetail: db
            ? {
                primaryLoadRps: db.primaryLoadRps,
                replicaLoadRps: db.replicaLoadRps,
                shardLoadRps: db.shardLoadRps,
                connectionsInUse: db.connectionsInUse,
                connectionQueueDepth: db.connectionQueue.length,
                rejectedTotal: db.rejectedTotal,
                staleReads: db.staleReads,
                writesTotal: db.writesTotal,
                readsTotal: db.readsTotal,
                primaryReplica: db.promotedReplica,
              }
            : undefined,
        };
    }
  });
}

/**
 * Create an engine. Throws a plain Error naming every problem
 * when the topology is invalid — the caller shows the message,
 * the engine never starts on a broken graph.
 */
export function createEngine(
  topology: Topology,
  params: PlaygroundParams,
  scenario: ScenarioId,
  seed: number = DEFAULT_SEED,
  options: {
    profile?: TrafficProfile;
    routerStrategy?: RouterStrategy;
  } = {},
): EngineState {
  const problems = validateTopology(topology);
  if (problems.length > 0) {
    throw new Error(`Invalid topology: ${problems.join(" ")}`);
  }
  const safe = safeParams(params);
  const state = createInitialState(safe);
  const metrics = deriveMetrics(state, safe);
  const overloadedById = new Map<string, boolean>();
  for (const node of topology.nodes) {
    overloadedById.set(node.id, false);
  }
  const profile = options.profile ?? {
    ...profileForScenario(scenario, safe.offeredRps),
    seed,
  };
  // A profile carries its own seed; when one is given it is the
  // run's seed, so two runs with different profile seeds differ.
  const seedValue = options.profile ? profile.seed : seed;
  const cacheConfig = cacheConfigFromNode(nodeConfigFor(topology, "cache"));
  const dbConfig = databaseConfigFromNode(nodeConfigFor(topology, "database"));
  const queueConfig = queueConfigFromNode(nodeConfigFor(topology, "queue"));
  const cache = createCacheState(cacheConfig, 0, true);
  const db = createDbState(dbConfig);
  const queue = createQueueState();
  return {
    topology,
    params: safe,
    scenario,
    seed: seedValue,
    profile,
    router: createRouter(options.routerStrategy ?? "round-robin", safe.serverCount),
    partitions: [],
    failures: [],
    cache,
    db,
    queue,
    carry: 0,
    state,
    nodes: buildNodeViews(
      topology,
      state,
      safe,
      metrics,
      overloadedById,
      0,
      [],
      cache,
      db,
      queue,
      queueConfig,
    ),
    nextEventId: 0,
    lastEvents: [],
    traces: [],
  };
}

/**
 * Rebuild an engine from a bare aggregate state (the old `tick`
 * compatibility path). Overload flags are derived from the state
 * itself, so a mid-overload state does not re-emit its overload
 * event on the next step.
 */
export function engineFromState(
  state: PlaygroundState,
  params: PlaygroundParams,
  scenario: ScenarioId,
  topology: Topology = defaultPlaygroundTopology(),
): EngineState {
  const safe = safeParams(params);
  const metrics = deriveMetrics(state, safe);
  const overloadedById = new Map<string, boolean>();
  for (const node of topology.nodes) {
    let overloaded = false;
    if (node.type === "server-pool") {
      overloaded =
        serverUtilization(state.offeredRps, state.serverCount, safe.perServerCapacityRps) >
        SCALE_OUT_UTILIZATION;
    } else if (node.type === "queue") {
      overloaded = state.queueDepth >= MAX_QUEUE;
    } else if (node.type === "database") {
      overloaded = state.dbFailed;
    }
    overloadedById.set(node.id, overloaded);
  }
  const servedRps = metrics.servedRps;
  const cacheConfig = cacheConfigFromNode(nodeConfigFor(topology, "cache"));
  const dbConfig = databaseConfigFromNode(nodeConfigFor(topology, "database"));
  const queueConfig = queueConfigFromNode(nodeConfigFor(topology, "queue"));
  const cache = createCacheState(cacheConfig, state.timeSec, true);
  const db = createDbState(dbConfig);
  const queue = createQueueState();
  return {
    topology,
    params: safe,
    scenario,
    seed: DEFAULT_SEED,
    profile: profileForScenario(scenario, safe.offeredRps),
    router: createRouter("round-robin", state.serverCount),
    partitions: [],
    failures: [],
    cache,
    db,
    queue,
    carry: 0,
    state,
    nodes: buildNodeViews(
      topology,
      state,
      safe,
      metrics,
      overloadedById,
      servedRps,
      [],
      cache,
      db,
      queue,
      queueConfig,
    ),
    nextEventId: 0,
    lastEvents: [],
    traces: [],
  };
}

/** The aggregate snapshot: what the metric cards and sparklines read. */
export function engineSnapshot(engine: EngineState): PlaygroundState {
  return engine.state;
}

/** The per-node runtimes: what the diagram reads. */
export function engineNodes(engine: EngineState): NodeRuntime[] {
  return engine.nodes;
}

/**
 * One fixed engine step. Pure: returns a new engine, never
 * mutates the one it is given.
 */
export function engineTick(engine: EngineState, dtSec: number): EngineState {
  if (!Number.isFinite(dtSec) || dtSec <= 0) return engine;
  const safe = safeParams(engine.params);
  const prev = engine.state;
  const nextTimeSec = roundTime(prev.timeSec + dtSec);
  const script = scriptForScenario(
    engine.scenario,
    safe,
    nextTimeSec,
    engine.profile,
    engine.seed,
  );

  const events: SimEvent[] = [];
  let nextEventId = engine.nextEventId;
  const emit = (
    type: SimEventType,
    sourceId: string,
    payload: Record<string, number | string | boolean>,
    destinationId?: string,
  ): void => {
    events.push({
      id: nextEventId,
      timeSec: nextTimeSec,
      type,
      sourceId,
      destinationId,
      payload,
    });
    nextEventId += 1;
  };

  const serverNode = nodeByType(engine.nodes, "server-pool");
  const queueNode = nodeByType(engine.nodes, "queue");
  const dbNode = nodeByType(engine.nodes, "database");

  // Recovery first: a restart that has run its delay finishes
  // this step — the failure leaves the list and the node serves
  // again from here on. The healed node announces itself once.
  // A failure whose duration has run out ends the same way: it
  // leaves the list, its partitioned edges heal, and the node
  // serves again. A restart in progress is never cut short by
  // the duration — the restart finishes first.
  let failures = engine.failures;
  const expiredPartitionEdgeIds: string[] = [];
  {
    const stillOpen: InjectedFailure[] = [];
    for (const failure of failures) {
      if (
        failure.status === "recovering" &&
        failure.readyAtSec !== null &&
        nextTimeSec >= failure.readyAtSec
      ) {
        emit("FailureHealed", failure.nodeId, { kind: failure.kind });
      } else if (
        failure.status === "active" &&
        isFailureExpired(failure, nextTimeSec)
      ) {
        emit("FailureHealed", failure.nodeId, { kind: failure.kind });
        expiredPartitionEdgeIds.push(...failure.partitionEdgeIds);
      } else {
        stillOpen.push(failure);
      }
    }
    failures = stillOpen;
  }
  // The open chaos failures decide this tick's extra effects:
  // packet loss, slow queries, saturation, bursts, replication
  // delay, consumer failure, duplication, delivery delay, and
  // partial outage. Crash, slow, flaky, and partitioned-off keep
  // their existing paths below.
  const effects = chaosEffectsForFailures(failures, engine.topology, nextTimeSec);
  const dbCrashed = dbNode ? isNodeCrashed(failures, dbNode.id, nextTimeSec) : false;
  const cacheNodeEarly = nodeByType(engine.nodes, "cache");
  const cacheCrashed = cacheNodeEarly
    ? isNodeCrashed(failures, cacheNodeEarly.id, nextTimeSec)
    : false;
  // Extra latency the slow failures on every node add this tick.
  const extraLatencyMs = engine.topology.nodes.reduce(
    (sum, node) => sum + slowLatencyForNode(failures, node.id, nextTimeSec),
    0,
  );

  // Phase 1 — server-pool runtime: autoscaling first, so a new
  // server serves in this same step. The decision travels as an
  // event and the processor applies the count change at once.
  let serverCount = prev.serverCount;
  let pendingServerCount = prev.pendingServerCount;
  let pendingServerReadyInSec = prev.pendingServerReadyInSec;
  let timeAboveThresholdSec = prev.timeAboveThresholdSec;
  let timeBelowThresholdSec = prev.timeBelowThresholdSec;
  let timeSinceScaleSec = prev.timeSinceScaleSec;
  // A burst multiplies the offered load, a partial outage takes
  // down part of the pool, and saturation leaves less capacity
  // per server — all three shape the utilization the autoscaling
  // policy sees, so they are folded in before it decides.
  const offeredRps = script.offeredRps * effects.burstFactor;
  const effectivePrevServerCount = serverNode
    ? Math.max(
        0,
        prev.serverCount - poolDownServers(effects, prev.serverCount),
      )
    : 0;
  const utilizationNow = serverNode
    ? serverUtilization(
        offeredRps,
        effectivePrevServerCount,
        safe.perServerCapacityRps * effects.capacityScale,
      )
    : 0;
  if (serverNode) {
    const config: AutoscaleConfig = {
      enabled: safe.autoscalingEnabled,
      minServers: safe.autoscaleMinServers,
      maxServers: safe.autoscaleMaxServers,
      cooldownSec: safe.autoscaleCooldownSec,
      scaleOutThreshold: safe.scaleOutThreshold,
      scaleOutSustainSec: safe.scaleOutSustainSec,
      scaleInThreshold: safe.scaleInThreshold,
      scaleInSustainSec: safe.scaleInSustainSec,
      scaleUpDelaySec: safe.scaleUpDelaySec,
    };
    const result = autoscaleStep(
      {
        serverCount: prev.serverCount,
        timeAboveThresholdSec: prev.timeAboveThresholdSec,
        timeBelowThresholdSec: prev.timeBelowThresholdSec,
        timeSinceScaleSec: prev.timeSinceScaleSec,
        pendingServers: prev.pendingServerCount,
        pendingReadyInSec: prev.pendingServerReadyInSec,
      },
      config,
      utilizationNow,
      dtSec,
    );
    serverCount = result.state.serverCount;
    pendingServerCount = result.state.pendingServers ?? 0;
    pendingServerReadyInSec = result.state.pendingReadyInSec ?? 0;
    timeAboveThresholdSec = roundTime(result.state.timeAboveThresholdSec);
    timeBelowThresholdSec = roundTime(result.state.timeBelowThresholdSec);
    timeSinceScaleSec = roundTime(result.state.timeSinceScaleSec);
    if (result.decision.kind === "scale-out") {
      emit("ServerAdded", serverNode.id, { serverCount });
    } else if (result.decision.kind === "scale-out-pending") {
      emit("ServerPending", serverNode.id, {
        serverCount,
        readyInSec: result.decision.readyInSec,
      });
    } else if (result.decision.kind === "scale-in") {
      emit("ServerRemoved", serverNode.id, { serverCount });
    }
  }

  // A partial outage takes down only part of the pool: the
  // servers that are down serve nothing, and the router only
  // sends work to the ones still up.
  const effectiveServerCount = Math.max(
    0,
    serverCount - poolDownServers(effects, serverCount),
  );

  // Phase 1b — network partitions: a partition that opened
  // produces one NetworkPartitionStarted event, a healed one one
  // NetworkPartitionEnded event, and the healed record then leaves
  // the list so the link carries traffic again. Each transition
  // fires once, tracked by the flags on the partition record.
  let partitions = engine.partitions;
  // Edges a duration-ended failure partitioned heal now: the
  // transition loop below announces the heal on this tick.
  if (expiredPartitionEdgeIds.length > 0) {
    partitions = partitions.map((partition) =>
      expiredPartitionEdgeIds.includes(partition.edgeId) &&
      partition.healedAtSec === null
        ? healPartition(partition, nextTimeSec)
        : partition,
    );
  }
  {
    const nextPartitions: LinkPartition[] = [];
    for (const partition of partitions) {
      const edge = engine.topology.edges.find((item) => item.id === partition.edgeId);
      const sourceId = edge?.from ?? partition.edgeId;
      const destinationId = edge?.to;
      if (!partition.startedEmitted && nextTimeSec >= partition.startedAtSec) {
        emit("NetworkPartitionStarted", sourceId, { edgeId: partition.edgeId }, destinationId);
        nextPartitions.push({ ...partition, startedEmitted: true });
      } else if (
        partition.healedAtSec !== null &&
        !partition.endedEmitted &&
        nextTimeSec >= partition.healedAtSec
      ) {
        emit("NetworkPartitionEnded", sourceId, { edgeId: partition.edgeId }, destinationId);
        // Healed and announced: the record leaves the list.
      } else {
        nextPartitions.push(partition);
      }
    }
    partitions = nextPartitions;
  }

  // Phase 2 — network layer, router, and queue runtime. Requests
  // travel from the client node to the queue, then from the queue
  // to the server pool, along topology edges: link latency adds to
  // end-to-end latency, link loss drops the matching share, and a
  // partition on any link on a segment stops that segment — blocked
  // arrivals never reach the queue, and a partitioned delivery
  // link means the servers serve nothing while the queue waits.
  // Backpressure slows arrivals first, when the queue is near
  // full: the shed load never enters the queue. The surviving
  // arrivals are routed to the servers, then the servers work
  // through the backlog first and new arrivals after, limited by
  // server capacity and by what the queue's consumers can finish
  // in the step; whatever is left waits, and anything past the
  // cap is dropped.
  const clientNode = nodeByType(engine.nodes, "client");
  const lbNode = nodeByType(engine.nodes, "load-balancer");
  const cacheNode = nodeByType(engine.nodes, "cache");
  const clientId = clientNode?.id ?? "users";
  const serverId = serverNode?.id ?? "servers";
  const queueId = queueNode?.id ?? "queue";
  const queueConfig = queueConfigFromNode(nodeConfigFor(engine.topology, "queue"));
  const cacheConfig = cacheConfigFromNode(nodeConfigFor(engine.topology, "cache"));
  const dbConfig = databaseConfigFromNode(nodeConfigFor(engine.topology, "database"));
  const arrivalPartitioned =
    isPathPartitioned(
      engine.topology,
      partitions,
      clientId,
      queueId,
      nextTimeSec,
    ) ||
    pathHasPartitionedOff(engine.topology, failures, clientId, queueId, nextTimeSec);
  const deliveryPartitioned =
    isPathPartitioned(
      engine.topology,
      partitions,
      queueId,
      serverId,
      nextTimeSec,
    ) ||
    pathHasPartitionedOff(engine.topology, failures, queueId, serverId, nextTimeSec);
  const arrivalLoss = arrivalPartitioned
    ? 0
    : pathLossRateWithExtra(engine.topology, effects.linkLoss, clientId, queueId);
  const deliveryLoss = deliveryPartitioned
    ? 0
    : pathLossRateWithExtra(engine.topology, effects.linkLoss, queueId, serverId);
  const mainPath = pathEdges(engine.topology, clientId, serverId);

  // Backpressure: the queue sheds arrivals in proportion to how
  // full it already is, so the offered load actually drops
  // instead of piling up to the cap.
  const bpFactor = backpressureFactor(prev.queueDepth, MAX_QUEUE, queueConfig);
  const offeredThisTick = offeredRps * dtSec;
  const arrivalsRaw = offeredThisTick * bpFactor;
  const shedThisTick = offeredThisTick - arrivalsRaw;
  let queueState = engine.queue;
  queueState = {
    ...queueState,
    shedTotal: queueState.shedTotal + shedThisTick,
    shedding: shedThisTick > 0,
  };
  const backpressureStarted = shedThisTick > 0 && !engine.queue.shedding;
  const linkLostArrivals = arrivalPartitioned ? 0 : arrivalsRaw * arrivalLoss;
  const blockedThisTick = arrivalPartitioned ? arrivalsRaw : 0;
  // A crashed load balancer or client stops requests at the door,
  // and a flaky one fails its share of them outright. Either way
  // those requests never reach the queue, and they count as failed.
  const lbCrashed = lbNode ? isNodeCrashed(failures, lbNode.id, nextTimeSec) : false;
  const clientCrashed = clientNode
    ? isNodeCrashed(failures, clientNode.id, nextTimeSec)
    : false;
  const lbFlakyShare = lbNode ? flakyShareForNode(failures, lbNode.id, nextTimeSec) : 0;
  const clientFlakyShare = clientNode
    ? flakyShareForNode(failures, clientNode.id, nextTimeSec)
    : 0;
  const crashedArrivals = lbCrashed || clientCrashed ? arrivalsRaw - linkLostArrivals - blockedThisTick : 0;
  const flakyArrivals =
    lbCrashed || clientCrashed
      ? 0
      : (arrivalsRaw - linkLostArrivals - blockedThisTick) *
        Math.min(1, lbFlakyShare + clientFlakyShare);
  const failedArrivalsThisTick = crashedArrivals + flakyArrivals;
  const arrivals = arrivalsRaw - linkLostArrivals - blockedThisTick - failedArrivalsThisTick;

  // The database and cache links: a partitioned database link
  // fails the requests bound for it, and a partitioned cache link
  // means reads cannot reach the cache, so they fall through to
  // the database instead.
  const dbEdge = dbNode
    ? engine.topology.edges.find((edge) => edge.from === serverId && edge.to === dbNode.id)
    : undefined;
  const cacheEdge = cacheNode
    ? engine.topology.edges.find((edge) => edge.from === serverId && edge.to === cacheNode.id)
    : undefined;
  const dbEdgePartitioned =
    (dbEdge ? isEdgePartitioned(partitions, dbEdge.id, nextTimeSec) : false) ||
    (dbNode ? isNodePartitionedOff(failures, dbNode.id, nextTimeSec) : false);
  const cacheEdgePartitioned =
    (cacheEdge ? isEdgePartitioned(partitions, cacheEdge.id, nextTimeSec) : false) ||
    (cacheNode ? isNodePartitionedOff(failures, cacheNode.id, nextTimeSec) : false);
  const cacheBypass = cacheEdgePartitioned;

  // Route the surviving arrivals to the pool: the router splits
  // them across the servers by its strategy, and the in-flight
  // counts remember who is still busy for least-connections.
  let router = resizeRouter(engine.router, effectiveServerCount);
  const edgeIntoPool =
    mainPath.length > 0 ? mainPath[mainPath.length - 1] : undefined;
  if (arrivals > 0 && effectiveServerCount > 0) {
    const tickIndex = Math.round(nextTimeSec / FIXED_STEP_SEC);
    const routed = routeBatch(
      router,
      arrivals,
      routingKeys(engine.seed, tickIndex),
      effectiveServerCount,
    );
    router = {
      ...routed.state,
      lastEdgeId: edgeIntoPool?.id ?? null,
    };
  }

  // A crashed server pool has no capacity at all, and a crashed
  // queue has no consumers to finish anything: both serve
  // nothing while they are down, and the backlog grows instead.
  const poolCrashed = serverNode
    ? isNodeCrashed(failures, serverNode.id, nextTimeSec)
    : false;
  const queueCrashed = queueNode
    ? isNodeCrashed(failures, queueNode.id, nextTimeSec)
    : false;
  const capacityRps = poolCrashed
    ? 0
    : effectiveServerCount * safe.perServerCapacityRps * effects.capacityScale;
  const serviceThisTick = capacityRps * dtSec;
  const consumerCapThisTick = queueCrashed
    ? 0
    : consumerCapacityPerStep(queueConfig, dtSec) * effects.consumerScale;
  const totalWork = prev.queueDepth + arrivals;
  const servedBeforeLoss = deliveryPartitioned
    ? 0
    : Math.min(totalWork, serviceThisTick, consumerCapThisTick);
  const linkLostServed = servedBeforeLoss * deliveryLoss;
  const attemptedThisTick = servedBeforeLoss - linkLostServed;

  // Whole requests, with the fractional part carried to the next
  // tick, so a low rate serves its exact share over time instead
  // of rounding up or down every step.
  const tickIndex = Math.round(nextTimeSec / FIXED_STEP_SEC);
  const withCarry = attemptedThisTick + engine.carry;
  const itemCount = Math.floor(withCarry);
  const nextCarry = withCarry - itemCount;

  // Queue processing: each item waits one processing delay, and
  // an item that waited too long may fail. The wait is the queue
  // depth over the servers' capacity — a stable number — rather
  // than over the measured served rate, which would feed back:
  // failures lower the served rate, which lengthens the wait,
  // which fails more items. Failed items retry up to the retry
  // limit; items that fail every attempt leave for the
  // dead-letter queue and never reach the servers.
  const waitSec = prev.queueDepth / Math.max(1, capacityRps);
  const failProb = itemFailureProbability(waitSec, queueConfig);
  const dealt = dealRequests(
    itemCount,
    script.readRatio,
    script.cacheHitRate,
    tickIndex,
  );
  const queueDraw = createSeededRandom(engine.seed * 7919 + tickIndex);
  const processed = processQueueItems(
    queueState,
    itemCount,
    dealt.map((item) => item.key),
    failProb,
    queueConfig.retryLimit,
    nextTimeSec,
    queueDraw,
  );
  queueState = processed.state;
  // A flaky queue or server pool fails its share of the items it
  // consumed: they leave the queue — they were attempted — but
  // they never complete, so they count as failed, not served.
  const queueFlakyShare = queueNode
    ? flakyShareForNode(failures, queueNode.id, nextTimeSec)
    : 0;
  const poolFlakyShare = serverNode
    ? flakyShareForNode(failures, serverNode.id, nextTimeSec)
    : 0;
  const queueFlakyFailed = Math.floor(processed.succeeded * queueFlakyShare);
  const afterQueueFlaky = processed.succeeded - queueFlakyFailed;
  const poolFlakyFailed = Math.floor(afterQueueFlaky * poolFlakyShare);
  const servedThisTick = afterQueueFlaky - poolFlakyFailed;
  // A duplication failure delivers a share of the served work
  // twice: the duplicates are extra served work on top of the
  // consumed items, so served throughput can rise above the
  // offered load — that is the honest tell of duplication. The
  // duplicates do not consume queue items or database operations
  // a second time; they are repeat deliveries of the same work.
  const duplicatesThisTick = Math.floor(
    servedThisTick * effects.duplicateShare,
  );
  const servedWithDuplicates = servedThisTick + duplicatesThisTick;
  const succeededOps = processed.succeededIndices
    .slice(0, servedThisTick)
    .map((index) => dealt[index]!);
  const queueAfter = totalWork - processed.succeeded - processed.deadLettered;
  const queueDroppedThisTick = Math.max(0, queueAfter - MAX_QUEUE);
  const queueDepth = Math.min(queueAfter, MAX_QUEUE);
  const droppedThisTick =
    queueDroppedThisTick + linkLostArrivals + linkLostServed + blockedThisTick + failedArrivalsThisTick;
  const servedRps = dtSec > 0 ? servedWithDuplicates / dtSec : 0;

  // Cache: each surviving read goes through the real entries. A
  // hit skips the database; a miss inserts the key and goes to
  // it. Writes skip the cache. A partitioned cache link means
  // reads cannot reach the cache, so they miss without inserting.
  // The cache reads its failure from the config it is given, so
  // an injected crash joins the configured failure here: the
  // lookups below then miss, exactly like a configured failure.
  const effectiveCacheConfig = {
    ...cacheConfig,
    failed: cacheConfig.failed || cacheCrashed,
  };
  let cacheState = cacheTrim(engine.cache, effectiveCacheConfig);
  let cacheHits = 0;
  let cacheMisses = 0;
  let evictedThisTick = 0;
  const dbOps: DbOperation[] = [];
  for (const op of succeededOps) {
    if (op.kind === "write") {
      dbOps.push({ kind: "write", key: op.key });
      continue;
    }
    if (cacheBypass) {
      cacheState = { ...cacheState, misses: cacheState.misses + 1 };
      cacheMisses += 1;
      dbOps.push({ kind: "read", key: op.key });
      continue;
    }
    const lookup = cacheLookup(cacheState, op.key, nextTimeSec, effectiveCacheConfig);
    cacheState = lookup.state;
    evictedThisTick += lookup.evicted;
    if (lookup.hit) {
      cacheHits += 1;
    } else {
      cacheMisses += 1;
      dbOps.push({ kind: "read", key: op.key });
    }
  }
  cacheState = { ...cacheState, failed: cacheConfig.failed || cacheCrashed };
  // A flaky cache turns its share of hits into misses: those
  // reads fall through to the database like any other miss.
  const cacheFlakyShare = cacheNode
    ? flakyShareForNode(failures, cacheNode.id, nextTimeSec)
    : 0;
  const cacheFlakyHits = Math.floor(cacheHits * cacheFlakyShare);
  if (cacheFlakyHits > 0) {
    cacheHits -= cacheFlakyHits;
    cacheMisses += cacheFlakyHits;
    cacheState = {
      ...cacheState,
      hits: cacheState.hits - cacheFlakyHits,
      misses: cacheState.misses + cacheFlakyHits,
    };
    for (let i = 0; i < cacheFlakyHits; i += 1) {
      dbOps.push({ kind: "read", key: `flaky-${tickIndex}-${i}` });
    }
  }
  const cacheLookups = cacheHits + cacheMisses;
  // The failure is announced once, when it starts — including
  // when the engine starts failed, where there is no transition
  // to notice. Recovering clears the announcement so a later
  // failure announces again.
  const cacheFailedNow = cacheConfig.failed || cacheCrashed;
  const cacheFailedAnnounced = cacheFailedNow && !engine.cache.failedAnnounced;
  if (cacheFailedAnnounced) {
    cacheState = { ...cacheState, failedAnnounced: true };
  } else if (!cacheFailedNow && engine.cache.failedAnnounced) {
    cacheState = { ...cacheState, failedAnnounced: false };
  }

  // Database: reads to the replicas, writes to the primary,
  // through the connection limit, sharded by key hash. The
  // replication lag is the configured base lag plus the
  // scenario's lag window. A failed database refuses every
  // operation, including what was already waiting.
  const effectiveLagMs =
    dbConfig.replicationLagMs + script.replicationLagMs + effects.replicationLagMs;
  const dbFailedNow = script.dbFailed || dbEdgePartitioned || dbCrashed;
  const dbResult = databaseStep(
    engine.db,
    dbOps,
    nextTimeSec,
    dtSec,
    { ...dbConfig, replicationLagMs: effectiveLagMs },
    dbFailedNow,
  );
  const dbState = dbResult.state;
  // A flaky database fails its share of the operations that were
  // admitted. A step admits only a few operations, so a share of
  // a small count would round to nothing every step: each
  // operation draws from a generator seeded by the tick, so about
  // the configured share fails over time, deterministically.
  const dbFlakyShare = dbNode ? flakyShareForNode(failures, dbNode.id, nextTimeSec) : 0;
  const dbFlakyDraw = createSeededRandom(engine.seed * 104729 + tickIndex);
  let dbFlakyFailed = 0;
  for (let i = 0; i < dbResult.admitted.length; i += 1) {
    if (dbFlakyShare > 0 && dbFlakyDraw() < dbFlakyShare) {
      dbFlakyFailed += 1;
    }
  }
  const dbFailedCount = dbResult.failedCount + dbFlakyFailed;
  const rejectedThisTick = dbResult.rejected.length;
  const admittedReads = dbResult.admitted.filter((op) => op.kind === "read").length;
  const admittedWrites = dbResult.admitted.filter((op) => op.kind === "write").length;
  // A request that waited for a database connection pays that
  // wait in latency, capped so a starved connection queue does
  // not report an unbounded number.
  const dbQueueWaitMs =
    Math.min(dbState.connectionQueue.length, 50) * safe.dbLatencyMs;

  // Link latency from the measured shares this tick: what
  // reached the database and what hit the cache.
  const dbShareMeasured =
    succeededOps.length > 0 ? dbOps.length / succeededOps.length : 0;
  const hitShareMeasured =
    succeededOps.length > 0 ? cacheHits / succeededOps.length : 0;
  const linkLatencyMs =
    pathLatencyMs(engine.topology, clientId, serverId) +
    dbShareMeasured * (dbNode ? pathLatencyMs(engine.topology, serverId, dbNode.id) : 0) +
    hitShareMeasured *
      (cacheNode ? pathLatencyMs(engine.topology, serverId, cacheNode.id) : 0);

  // Split the served work across the servers in proportion to
  // their in-flight counts — a server holding more of the queue
  // does more of the work — and drain those counts as the work
  // completes. Queue-overflow drops were waiting in flight too,
  // so they come out of the in-flight counts as well, as do the
  // items that left for the dead-letter queue.
  const servedPerServer = splitAcross(router.connections, servedWithDuplicates);
  router = recordServed(releaseConnections(router, servedPerServer), servedPerServer);
  if (queueDroppedThisTick > 0) {
    router = releaseConnections(
      router,
      splitAcross(router.connections, queueDroppedThisTick),
    );
  }
  if (processed.deadLettered > 0) {
    router = releaseConnections(
      router,
      splitAcross(router.connections, processed.deadLettered),
    );
  }
  const perServerRps =
    dtSec > 0 ? servedPerServer.map((served) => served / dtSec) : [];

  // Phase 3 — flow runtimes in graph order: client creates the
  // requests, the queue publishes them, the load balancer
  // receives and routes them, the queue consumes the ones its
  // consumers finish, the servers complete them, the cache and
  // the database take their shares. Zero-count batches are
  // skipped: no requests, no event.
  if (clientNode && arrivalsRaw > 0) {
    emit("RequestCreated", clientNode.id, { count: arrivalsRaw });
  }
  if (queueNode && arrivals > 0) {
    emit("MessagePublished", queueNode.id, { count: arrivals });
  }
  if (lbNode && arrivals > 0) {
    emit("RequestReceived", lbNode.id, { count: arrivals });
    emit(
      "RequestRouted",
      lbNode.id,
      {
        count: arrivals,
        serverIndex: router.lastServerIndex,
        strategy: router.strategy,
        edgeId: edgeIntoPool?.id ?? "",
      },
      edgeIntoPool?.to,
    );
  }
  if (queueNode && queueDroppedThisTick > 0) {
    emit("RequestFailed", queueNode.id, {
      count: queueDroppedThisTick,
      reason: "queue-full",
    });
  }
  if (lbNode && linkLostArrivals + linkLostServed > 0) {
    emit("RequestFailed", lbNode.id, {
      count: linkLostArrivals + linkLostServed,
      reason: "link-loss",
    });
  }
  if (lbNode && failedArrivalsThisTick > 0) {
    emit("RequestFailed", lbNode.id, {
      count: failedArrivalsThisTick,
      reason: "flaky-node",
    });
  }
  if (serverNode && queueFlakyFailed + poolFlakyFailed > 0) {
    emit("RequestFailed", serverNode.id, {
      count: queueFlakyFailed + poolFlakyFailed,
      reason: "flaky-node",
    });
  }
  if (lbNode && blockedThisTick > 0) {
    emit("RequestFailed", lbNode.id, {
      count: blockedThisTick,
      reason: "network-partition",
    });
  }
  if (queueNode && processed.retries > 0) {
    emit("MessageRetried", queueNode.id, { count: processed.retries });
  }
  if (queueNode && processed.deadLettered > 0) {
    emit("MessageDeadLettered", queueNode.id, {
      count: processed.deadLettered,
    });
  }
  if (queueNode && processed.succeeded > 0) {
    emit("MessageConsumed", queueNode.id, { count: processed.succeeded });
  }
  if (queueNode && duplicatesThisTick > 0) {
    emit("MessageDuplicated", queueNode.id, { count: duplicatesThisTick });
  }
  if (serverNode && servedThisTick > 0) {
    emit("RequestCompleted", serverNode.id, { count: servedThisTick });
  }
  if (cacheNode && cacheHits > 0) {
    emit("CacheHit", cacheNode.id, { count: cacheHits });
  }
  if (cacheNode && cacheMisses > 0) {
    emit("CacheMiss", cacheNode.id, { count: cacheMisses });
  }
  if (cacheNode && evictedThisTick > 0) {
    emit("CacheEvicted", cacheNode.id, { count: evictedThisTick });
  }
  if (cacheNode && cacheFailedAnnounced) {
    emit("CacheFailed", cacheNode.id, {});
  }
  if (dbNode && admittedReads > 0) {
    emit("DatabaseRead", dbNode.id, {
      count: admittedReads,
      latencyMs: safe.dbLatencyMs + effectiveLagMs + effects.dbLatencyMs,
    });
  }
  if (dbNode && admittedWrites > 0) {
    emit("DatabaseWrite", dbNode.id, {
      count: admittedWrites,
      latencyMs: safe.dbLatencyMs,
    });
  }
  if (dbNode && dbResult.queuedNew > 0) {
    emit("ConnectionQueued", dbNode.id, { count: dbResult.queuedNew });
  }
  if (dbNode && rejectedThisTick > 0) {
    emit("ConnectionRejected", dbNode.id, { count: rejectedThisTick });
  }
  if (dbNode && dbResult.failedCount > 0) {
    emit("RequestFailed", dbNode.id, {
      count: dbResult.failedCount,
      reason: "database-down",
    });
  }
  if (dbNode && dbFlakyFailed > 0) {
    emit("RequestFailed", dbNode.id, {
      count: dbFlakyFailed,
      reason: "flaky-node",
    });
  }
  if (queueNode && backpressureStarted) {
    emit("BackpressureApplied", queueNode.id, { count: shedThisTick });
  }

  // The error-rate window: this tick's outcomes join the current
  // window, or start a fresh one when the window has run out. A
  // request completes when its queue processing succeeds and its
  // database operation (if it has one) runs: cache hits complete
  // at once, database operations complete when admitted — an
  // operation admitted this tick from the connection queue
  // completes now, even though its request was served earlier.
  // Failures are the drops plus the database failures, the
  // connection rejections, and the dead-lettered items.
  const windowOkThisTick =
    cacheHits + dbResult.admitted.length - dbFlakyFailed + duplicatesThisTick;
  const windowFailedThisTick =
    droppedThisTick + dbFailedCount + rejectedThisTick + processed.deadLettered + queueFlakyFailed + poolFlakyFailed;
  let errorWindowStartSec = prev.errorWindowStartSec;
  let errorWindowOk = prev.errorWindowOk;
  let errorWindowFailed = prev.errorWindowFailed;
  if (nextTimeSec >= prev.errorWindowStartSec + ERROR_RATE_WINDOW_SEC) {
    errorWindowStartSec = nextTimeSec;
    errorWindowOk = windowOkThisTick;
    errorWindowFailed = windowFailedThisTick;
  } else {
    errorWindowOk = prev.errorWindowOk + windowOkThisTick;
    errorWindowFailed = prev.errorWindowFailed + windowFailedThisTick;
  }

  // The cache hit-rate window works the same way: this tick's
  // lookups join the current window, or start a fresh one. The
  // measured rate is what the metric cards and the database
  // load read — not the configured rate.
  let cacheWindowStartSec = prev.cacheWindowStartSec;
  let cacheWindowHits = prev.cacheWindowHits;
  let cacheWindowMisses = prev.cacheWindowMisses;
  if (nextTimeSec >= prev.cacheWindowStartSec + ERROR_RATE_WINDOW_SEC) {
    cacheWindowStartSec = nextTimeSec;
    cacheWindowHits = cacheHits;
    cacheWindowMisses = cacheMisses;
  } else {
    cacheWindowHits = prev.cacheWindowHits + cacheHits;
    cacheWindowMisses = prev.cacheWindowMisses + cacheMisses;
  }
  const cacheWindowTotal = cacheWindowHits + cacheWindowMisses;
  const measuredHitRate =
    cacheWindowTotal > 0 ? cacheWindowHits / cacheWindowTotal : prev.cacheHitRate;

  // Phase 4 — transition events: overload and recovery are edges,
  // not levels, so each fires once when the line is crossed.
  const overloadedById = new Map<string, boolean>();
  for (const node of engine.nodes) {
    overloadedById.set(node.id, node.overloaded);
  }
  if (serverNode) {
    const overloadedNow = utilizationNow > SCALE_OUT_UTILIZATION;
    if (overloadedNow && !serverNode.overloaded) {
      emit("NodeOverloaded", serverNode.id, { utilization: utilizationNow });
      overloadedById.set(serverNode.id, true);
    } else if (!overloadedNow && serverNode.overloaded) {
      emit("NodeRecovered", serverNode.id, { utilization: utilizationNow });
      overloadedById.set(serverNode.id, false);
    }
  }
  if (queueNode) {
    const overloadedNow = queueDepth >= MAX_QUEUE;
    if (overloadedNow && !queueNode.overloaded) {
      emit("NodeOverloaded", queueNode.id, { queueDepth });
      overloadedById.set(queueNode.id, true);
    } else if (!overloadedNow && queueNode.overloaded) {
      emit("NodeRecovered", queueNode.id, { queueDepth });
      overloadedById.set(queueNode.id, false);
    }
  }
  if (dbNode) {
    // A crash injected on the database fails it like the
    // scenario's failure does. When the crash heals this tick the
    // FailureHealed event already says so, so no second
    // "recovered" line is emitted for the same moment.
    const dbDownNow = script.dbFailed || dbCrashed;
    const healedDbCrash = events.some(
      (event) => event.type === "FailureHealed" && event.sourceId === dbNode.id,
    );
    if (dbDownNow && !dbNode.overloaded) {
      emit("NodeOverloaded", dbNode.id, { reason: "database-down" });
      overloadedById.set(dbNode.id, true);
    } else if (!dbDownNow && dbNode.overloaded && !healedDbCrash) {
      emit("NodeRecovered", dbNode.id, {});
      overloadedById.set(dbNode.id, false);
    }
    if (effectiveLagMs > 0 && prev.replicationLagMs === 0) {
      emit("ReplicationStarted", dbNode.id, { lagMs: effectiveLagMs });
    } else if (effectiveLagMs === 0 && prev.replicationLagMs > 0) {
      emit("ReplicationCompleted", dbNode.id, {});
    }
  }

  // Phase 5 — the aggregate snapshot and fresh node views. The
  // processor's job is done above: events are drained in causal
  // order (they are emitted in flow order within one step, and
  // sorted here so the guarantee holds whatever order a future
  // runtime emits in).
  const nextState: PlaygroundState = {
    timeSec: nextTimeSec,
    offeredRps,
    serverCount,
    queueDepth,
    dbFailed: script.dbFailed || dbCrashed,
    cacheHitRate: measuredHitRate,
    replicationLagMs: effectiveLagMs,
    timeAboveThresholdSec,
    timeBelowThresholdSec,
    timeSinceScaleSec,
    droppedTotal: prev.droppedTotal + droppedThisTick,
    servedTotal: prev.servedTotal + servedWithDuplicates,
    servedRps,
    readRatio: script.readRatio,
    requestSizeKb: script.requestSizeKb,
    linkLatencyMs,
    errorWindowStartSec,
    errorWindowOk,
    errorWindowFailed,
    cacheWindowStartSec,
    cacheWindowHits,
    cacheWindowMisses,
    queueDelayMs: queueConfig.processingDelayMs + effects.deliveryDelayMs,
    dbQueueWaitMs,
    networkLatencyMs: script.networkLatencyMs,
    extraLatencyMs,
    pendingServerCount,
    pendingServerReadyInSec,
    extraDbLatencyMs: effects.dbLatencyMs,
    capacityScale: effects.capacityScale,
    servingServerCount: effectiveServerCount,
    duplicatedTotal: (prev.duplicatedTotal ?? 0) + duplicatesThisTick,
    failedTotal: (prev.failedTotal ?? 0) + windowFailedThisTick,
  };
  const metrics = deriveMetrics(nextState, safe);
  const nodes = buildNodeViews(
    engine.topology,
    nextState,
    safe,
    metrics,
    overloadedById,
    servedRps,
    perServerRps,
    cacheState,
    dbState,
    queueState,
    queueConfig,
    cacheLookups,
    dtSec,
    failures,
    nextTimeSec,
  );

  // Request tracing: sample one real request per simulated
  // second — the request at a rotating position in this tick's
  // served batch, so the sample moves through the batch instead
  // of always taking its first request. The sampler weighs the
  // outcome by this tick's real outcome counts, so a tick that
  // failed requests can sample a failed trace, and a healthy
  // tick samples a success. A tick that served nothing, or a
  // tick between sampling seconds, samples nothing.
  const sampledRequest =
    succeededOps.length > 0 && tickIndex % TRACE_SAMPLE_EVERY_TICKS === 0
      ? succeededOps[tickIndex % succeededOps.length] ?? null
      : null;
  const sampledTrace =
    sampledRequest === null
      ? null
      : sampleTrace({
          seed: engine.seed,
          tickIndex,
          request: sampledRequest,
          state: nextState,
          params: safe,
          topology: engine.topology,
          outcomes: {
            served: servedThisTick,
            queueDropped: queueDroppedThisTick,
            dbFailed: dbFailedCount,
            rejected: rejectedThisTick,
            dbAdmitted: dbResult.admitted.length,
            deadLettered: processed.deadLettered,
            linkLost: linkLostArrivals + linkLostServed,
            flakyFailed:
              queueFlakyFailed + poolFlakyFailed + dbFlakyFailed + failedArrivalsThisTick,
          },
          dbFailedNow,
          cacheHitRate: measuredHitRate,
        });

  return {
    topology: engine.topology,
    params: safe,
    scenario: engine.scenario,
    seed: engine.seed,
    profile: engine.profile,
    router,
    partitions,
    failures,
    cache: cacheState,
    db: dbState,
    queue: queueState,
    carry: nextCarry,
    state: nextState,
    nodes,
    nextEventId,
    lastEvents: sortEvents(events),
    traces: appendTrace(engine.traces, sampledTrace),
  };
}

/**
 * Advance an engine by wall-clock seconds through the fixed-step
 * scheduler is the store's job; this helper runs the engine for a
 * whole number of fixed steps plus any remainder, so the old
 * `tick(state, params, scenario, dt)` callers keep working with
 * any dt they pass.
 */
export function engineAdvance(engine: EngineState, dtSec: number, stepSec: number): EngineState {
  if (!Number.isFinite(dtSec) || dtSec <= 0) return engine;
  const wholeSteps = Math.floor(dtSec / stepSec);
  let next = engine;
  for (let i = 0; i < wholeSteps; i += 1) {
    next = engineTick(next, stepSec);
  }
  const remainder = dtSec - wholeSteps * stepSec;
  if (remainder > 1e-9) {
    next = engineTick(next, remainder);
  }
  return next;
}
