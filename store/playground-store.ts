/*
 * Simulation Playground store (Zustand).
 *
 * Owns the parameters, the chosen scenario, playback state, the
 * engine from `lib/engine`, a scheduler that turns wall-clock time
 * into fixed simulation steps, a bounded history of derived metrics
 * for the sparklines, and an event log. The page drives the loop
 * with requestAnimationFrame and calls `advance` with real elapsed
 * time; the scheduler owns how much simulated time that becomes.
 *
 * The run itself is saved to sessionStorage by the Playground
 * loop (see lib/playground-persistence), so a full page load in
 * the same tab — a refresh, or a navigation the browser loads
 * fresh — resumes the run instead of starting a new one. A new
 * tab starts fresh: sessionStorage does not cross tabs.
 * `restoreRun` is how a saved run comes back; Reset stays the
 * explicit way to start over.
 *
 * Timeline events come only from the engine's typed events — a
 * scale decision, the database failing or recovering, or the queue
 * dropping requests. Nothing is invented.
 */

import { create } from "zustand";
import {
  DEFAULT_PARAMS,
  SCENARIOS,
  createInitialState,
  deriveMetrics,
  type PlaygroundMetrics,
  type PlaygroundParams,
  type PlaygroundState,
  type ScenarioId,
} from "@/lib/playground";
import {
  FIXED_STEP_SEC,
  createScheduler,
  schedulerAdvance,
  type SchedulerState,
} from "@/lib/engine/scheduler";
import {
  createEngine,
  engineSnapshot,
  engineTick,
  nodeConfigFor,
  type EngineState,
  type NodeRuntime,
} from "@/lib/engine/runtime";
import {
  cacheConfigFromNode,
  cacheInvalidate,
  cacheWarmUp,
} from "@/lib/engine/cache";
import {
  checkReadYourWrite,
  recordTestWrite,
} from "@/lib/engine/database";
import {
  describeEvent,
  type SimEvent,
} from "@/lib/engine/events";
import {
  defaultPlaygroundTopology,
  type Topology,
} from "@/lib/engine/topology";
import {
  REQUESTS_PER_USER_PER_SEC,
  profileForScenario,
  type TrafficProfile,
} from "@/lib/engine/traffic";
import type { RouterStrategy } from "@/lib/engine/router";
import {
  createPartition,
  healPartition,
} from "@/lib/engine/network";
import {
  createFailure,
  type FailureKind,
} from "@/lib/engine/failure";
import {
  RESTART_DELAY_SEC,
  startRestart,
} from "@/lib/engine/recovery";
import {
  databaseConfigFromNode,
} from "@/lib/engine/database";
import {
  HISTORY_SNAPSHOT_INTERVAL_SEC,
  createHistory,
  exportHistory as exportHistoryJson,
  makeSnapshot,
  recordEvents,
  recordSnapshot,
  snapshotAt,
  type SimulationHistory,
  type SimulationSnapshot,
} from "@/lib/engine/history";
import {
  averageSnapshots,
  buildExperimentReport,
  chaosTypeDef,
  createExperiment,
  emptyWindowAverages,
  exportExperimentReport as exportExperimentReportJson,
  incidentEdges,
  isChaosPartitionOpen,
  magnitudeFor,
  type ChaosExperiment,
  type ChaosExperimentInput,
} from "@/lib/engine/chaos";

/** How many metric samples the sparklines keep. */
const HISTORY_LIMIT = 120;

/**
 * Most timeline entries kept: the timeline is a live view, not the
 * record — the full event archive lives in simHistory (capped at
 * 10,000). Without a cap the array grew by every derived event for
 * the whole run, and the timeline re-rendered all of them each tick.
 */
const MAX_TIMELINE_EVENTS = 200;

/** Minimum simulated seconds between history samples. */
const SAMPLE_INTERVAL_SEC = 0.25;

/** Minimum simulated seconds between "requests dropped" events. */
const DROP_EVENT_INTERVAL_SEC = 5;

/** Minimum simulated seconds between dead-letter and rejection timeline entries. */
const DLQ_EVENT_INTERVAL_SEC = 5;

/** A read-your-write test in progress: the key written, and the read result when checked. */
export interface RywTest {
  key: string;
  writtenAtSec: number;
  result: "fresh" | "stale" | null;
  checkedAtSec: number | null;
}

/** Simulated seconds advanced by one manual Step press, before speed. */
const STEP_DT_SEC = 0.1;

export interface PlaygroundEvent {
  id: number;
  timeSec: number;
  message: string;
}

interface PlaygroundStoreState {
  params: PlaygroundParams;
  scenario: ScenarioId;
  playing: boolean;
  speed: number;
  /** The engine: topology, per-node runtimes, aggregate state. */
  engine: EngineState;
  topology: Topology;
  /** Turns wall-clock time into fixed simulation steps. */
  scheduler: SchedulerState;
  /** Per-node runtimes, for the diagram. */
  nodeRuntimes: NodeRuntime[];
  modelState: PlaygroundState;
  history: PlaygroundMetrics[];
  events: PlaygroundEvent[];
  nextEventId: number;
  lastSampleTimeSec: number;
  lastDropEventTimeSec: number;
  /** The recorded run: snapshots plus the full event archive. */
  simHistory: SimulationHistory;
  /** A recorded moment the learner is viewing instead of the live run, or null when live. */
  scrub: { timeSec: number; snapshot: SimulationSnapshot } | null;
  lastSnapshotTimeSec: number;
  lastDlqEventTimeSec: number;
  lastRejectedEventTimeSec: number;
  /** The read-your-write test key, if the learner started one. */
  rywTest: RywTest | null;
  /** True once the run has ended (Stop, or the duration cap): playback stays off and Reset starts a new run. */
  stopped: boolean;
  /** Why the run ended, in plain words, or null while it is live. */
  stoppedReason: string | null;
  /** Longest a run may last, in simulated seconds. The run stops when it is reached. */
  maxDurationSec: number;
  /** Chaos experiments run against this run, newest last. */
  experiments: ChaosExperiment[];
  play: () => void;
  pause: () => void;
  stop: () => void;
  setMaxDurationSec: (seconds: number) => void;
  step: () => void;
  setSpeed: (speed: number) => void;
  setScenario: (scenario: ScenarioId) => void;
  setParam: <K extends keyof PlaygroundParams>(
    key: K,
    value: PlaygroundParams[K],
  ) => void;
  reset: () => void;
  advance: (wallDtSec: number) => void;
  setTrafficProfile: (patch: Partial<TrafficProfile>) => void;
  setRouterStrategy: (strategy: RouterStrategy) => void;
  partitionLink: (edgeId: string) => void;
  healLink: (edgeId: string) => void;
  setNodeConfig: (nodeId: string, patch: Record<string, unknown>) => void;
  invalidateCache: (prefix: string) => void;
  warmCache: () => void;
  writeTestKey: () => void;
  readTestKey: () => void;
  scrubTo: (timeSec: number) => void;
  returnToLive: () => void;
  exportHistory: () => string;
  injectFailure: (nodeId: string, kind: FailureKind) => void;
  healFailure: (failureId: number) => void;
  promoteReplica: () => void;
  /**
   * Start a chaos experiment: one failure type, one target, a
   * severity, and a duration. Only one experiment runs at a time,
   * so the before/after comparison always belongs to one failure.
   * Starting captures the baseline from the run so far.
   */
  startExperiment: (input: ChaosExperimentInput) => void;
  /** Stop a running experiment by hand: its failure ends at once. */
  stopExperiment: (id: number) => void;
  /** The experiment's report as a JSON document, or null when it does not exist. */
  exportExperimentReport: (id: number) => string | null;
  /**
   * Replace the live run with a run saved earlier in this tab
   * (see lib/playground-persistence). The saved run keeps its own
   * playback state; the scrub view never carries over — a restored
   * run always opens on the live moment.
   */
  restoreRun: (run: PlaygroundRunData) => void;
}

/**
 * The data fields of the store — everything a run is, without the
 * actions. This is the shape a saved run carries, so a restore is
 * a plain assignment of these fields and nothing else.
 */
export type PlaygroundRunData = Pick<
  PlaygroundStoreState,
  | "params"
  | "scenario"
  | "playing"
  | "speed"
  | "engine"
  | "topology"
  | "scheduler"
  | "nodeRuntimes"
  | "modelState"
  | "history"
  | "events"
  | "nextEventId"
  | "lastSampleTimeSec"
  | "lastDropEventTimeSec"
  | "simHistory"
  | "lastSnapshotTimeSec"
  | "lastDlqEventTimeSec"
  | "lastRejectedEventTimeSec"
  | "rywTest"
  | "stopped"
  | "stoppedReason"
  | "maxDurationSec"
  | "experiments"
>;

/** Starting parameters for a scenario: defaults plus its overrides. */
function paramsForScenario(scenario: ScenarioId): PlaygroundParams {
  const def = SCENARIOS.find((item) => item.id === scenario);
  return { ...DEFAULT_PARAMS, ...(def?.params ?? {}) };
}

function initialEvents(scenario: ScenarioId): PlaygroundEvent[] {
  const def = SCENARIOS.find((item) => item.id === scenario);
  return [
    {
      id: 0,
      timeSec: 0,
      message: def ? `${def.title} scenario loaded.` : "Simulation ready.",
    },
  ];
}

function freshEngine(
  scenario: ScenarioId,
  params: PlaygroundParams,
  routerStrategy: RouterStrategy = "round-robin",
): EngineState {
  return createEngine(defaultPlaygroundTopology(), params, scenario, 1, {
    profile: profileForScenario(scenario, params.offeredRps),
    routerStrategy,
  });
}

/** A fresh history for a run, seeded with its opening snapshot. */
function freshHistory(
  scenario: ScenarioId,
  params: PlaygroundParams,
  engine: EngineState,
): SimulationHistory {
  const modelState = engineSnapshot(engine);
  return recordSnapshot(
    createHistory(scenario, engine.seed, params),
    makeSnapshot(modelState, deriveMetrics(modelState, params), engine.nodes),
  );
}

/**
 * Timeline entries from the engine's typed events. Only the events
 * the old timeline showed become entries: scaling, the database
 * failing or recovering, network partitions starting or ending,
 * and the queue dropping requests (throttled so a sustained
 * overload logs one line every few simulated seconds instead of
 * one per tick). The step-2c behaviours add their own entries the
 * same way: cache failure, backpressure starting, dead-lettered
 * messages and rejected connections (both throttled). Flow batches
 * (requests created, cache hits) stay in the engine; the timeline
 * is for things the learner should notice.
 */
function deriveEvents(
  engineEvents: SimEvent[],
  params: PlaygroundParams,
  startId: number,
  lastDropEventTimeSec: number,
  lastDlqEventTimeSec: number,
  lastRejectedEventTimeSec: number,
): {
  events: PlaygroundEvent[];
  lastDropEventTimeSec: number;
  lastDlqEventTimeSec: number;
  lastRejectedEventTimeSec: number;
} {
  const events: PlaygroundEvent[] = [];
  let id = startId;
  let lastDrop = lastDropEventTimeSec;
  let lastDlq = lastDlqEventTimeSec;
  let lastRejected = lastRejectedEventTimeSec;

  for (const event of engineEvents) {
    if (event.type === "ServerAdded" || event.type === "ServerRemoved") {
      const serverCount =
        typeof event.payload.serverCount === "number" ? event.payload.serverCount : 0;
      const direction = event.type === "ServerAdded" ? "out" : "in";
      events.push({
        id: id++,
        timeSec: event.timeSec,
        message: params.autoscalingEnabled
          ? describeEvent(event)
          : `Server count changed to ${serverCount} (scaled ${direction})`,
      });
    } else if (event.type === "NodeOverloaded" && event.sourceId === "db") {
      events.push({ id: id++, timeSec: event.timeSec, message: "Database failed" });
    } else if (event.type === "NodeRecovered" && event.sourceId === "db") {
      events.push({ id: id++, timeSec: event.timeSec, message: "Database recovered" });
    } else if (event.type === "CacheFailed") {
      events.push({
        id: id++,
        timeSec: event.timeSec,
        message: "Cache failed — all reads go to the database",
      });
    } else if (event.type === "FailureInjected") {
      events.push({ id: id++, timeSec: event.timeSec, message: describeEvent(event) });
    } else if (event.type === "FailureHealed") {
      events.push({ id: id++, timeSec: event.timeSec, message: describeEvent(event) });
    } else if (event.type === "ReplicaPromoted") {
      events.push({ id: id++, timeSec: event.timeSec, message: describeEvent(event) });
    } else if (event.type === "ServerPending") {
      events.push({ id: id++, timeSec: event.timeSec, message: describeEvent(event) });
    } else if (event.type === "BackpressureApplied") {
      events.push({
        id: id++,
        timeSec: event.timeSec,
        message: "Backpressure — arrivals slowed while the queue is near full",
      });
    } else if (
      event.type === "MessageDeadLettered" &&
      event.timeSec - lastDlq >= DLQ_EVENT_INTERVAL_SEC
    ) {
      events.push({ id: id++, timeSec: event.timeSec, message: describeEvent(event) });
      lastDlq = event.timeSec;
    } else if (
      event.type === "ConnectionRejected" &&
      event.timeSec - lastRejected >= DLQ_EVENT_INTERVAL_SEC
    ) {
      events.push({ id: id++, timeSec: event.timeSec, message: describeEvent(event) });
      lastRejected = event.timeSec;
    } else if (event.type === "NetworkPartitionStarted") {
      const edgeId =
        typeof event.payload.edgeId === "string" ? event.payload.edgeId : "a link";
      events.push({
        id: id++,
        timeSec: event.timeSec,
        message: `Network partition started on ${edgeId}`,
      });
    } else if (event.type === "NetworkPartitionEnded") {
      const edgeId =
        typeof event.payload.edgeId === "string" ? event.payload.edgeId : "a link";
      events.push({
        id: id++,
        timeSec: event.timeSec,
        message: `Network partition ended on ${edgeId}`,
      });
    } else if (
      event.type === "RequestFailed" &&
      event.payload.reason === "queue-full" &&
      event.timeSec - lastDrop >= DROP_EVENT_INTERVAL_SEC
    ) {
      events.push({
        id: id++,
        timeSec: event.timeSec,
        message: "Queue full — requests are being dropped",
      });
      lastDrop = event.timeSec;
    }
  }

  return { events, lastDropEventTimeSec: lastDrop, lastDlqEventTimeSec: lastDlq, lastRejectedEventTimeSec: lastRejected };
}

const initialParams = paramsForScenario("baseline");
const initialEngine = freshEngine("baseline", initialParams);
const initialModelState = createInitialState(initialParams);

export const usePlaygroundStore = create<PlaygroundStoreState>()((set, get) => ({
  params: initialParams,
  scenario: "baseline",
  playing: false,
  speed: 1,
  engine: initialEngine,
  topology: initialEngine.topology,
  scheduler: createScheduler(),
  nodeRuntimes: initialEngine.nodes,
  modelState: initialModelState,
  history: [deriveMetrics(initialModelState, initialParams)],
  events: initialEvents("baseline"),
  nextEventId: 1,
  lastSampleTimeSec: 0,
  lastDropEventTimeSec: -DROP_EVENT_INTERVAL_SEC,
  simHistory: freshHistory("baseline", initialParams, initialEngine),
  scrub: null,
  lastSnapshotTimeSec: 0,
  lastDlqEventTimeSec: -DLQ_EVENT_INTERVAL_SEC,
  lastRejectedEventTimeSec: -DLQ_EVENT_INTERVAL_SEC,
  rywTest: null,
  stopped: false,
  stoppedReason: null,
  maxDurationSec: 300,
  experiments: [],

  // Play resumes a paused run, but never a stopped one: Stop ends
  // the run, and only Reset starts a new one.
  play: () =>
    set((state) => (state.stopped ? {} : { playing: true, scrub: null })),
  pause: () => set({ playing: false }),

  // Stop ends the run and freezes the state: the diagram, the
  // metrics, and the history all keep the full record, and
  // playback stays off until Reset starts a new run.
  stop: () =>
    set((state) => {
      if (state.stopped) return {};
      const timeSec = state.engine.state.timeSec;
      return {
        playing: false,
        stopped: true,
        stoppedReason: `Stopped at t=${timeSec.toFixed(1)}s.`,
        events: [
          ...state.events,
          {
            id: state.nextEventId,
            timeSec,
            message: `Simulation stopped at t=${timeSec.toFixed(1)}s. The history below keeps the full record.`,
          },
        ],
        nextEventId: state.nextEventId + 1,
      };
    }),

  setMaxDurationSec: (seconds) =>
    set({
      maxDurationSec: Math.min(1800, Math.max(30, Math.floor(seconds) || 300)),
    }),

  step: () =>
    set((state) => {
      if (state.stopped) return {};
      // A manual step feeds a small amount of wall-equivalent time
      // into the scheduler, which turns it into whole fixed steps
      // scaled by speed. It never starts playback. Stepping returns
      // to the live run when the learner was viewing history.
      const { scheduler, steps } = schedulerAdvance(
        state.scheduler,
        STEP_DT_SEC,
        state.speed,
      );
      if (steps === 0) return { scheduler, scrub: null };
      return { ...applySteps(state, scheduler, steps), scrub: null };
    }),

  setSpeed: (speed) =>
    set({ speed: Math.min(Math.max(speed, 0.5), 3) }),

  setScenario: (scenario) => {
    const params = paramsForScenario(scenario);
    const strategy = get().engine.router.strategy;
    const engine = freshEngine(scenario, params, strategy);
    const modelState = engineSnapshot(engine);
    set({
      scenario,
      params,
      engine,
      topology: engine.topology,
      nodeRuntimes: engine.nodes,
      modelState,
      history: [deriveMetrics(modelState, params)],
      events: initialEvents(scenario),
      nextEventId: 1,
      lastSampleTimeSec: 0,
      lastDropEventTimeSec: -DROP_EVENT_INTERVAL_SEC,
      simHistory: freshHistory(scenario, params, engine),
      scrub: null,
      lastSnapshotTimeSec: 0,
      lastDlqEventTimeSec: -DLQ_EVENT_INTERVAL_SEC,
      lastRejectedEventTimeSec: -DLQ_EVENT_INTERVAL_SEC,
      rywTest: null,
      scheduler: createScheduler(),
      stopped: false,
      stoppedReason: null,
      experiments: [],
    });
  },

  // Changing a parameter mid-run keeps the current model state;
  // only future ticks use the new value. The live server count is
  // engine state, not a param, so the Servers slider takes effect
  // on the next reset or scenario change — as before. The offered
  // load is also the traffic profile's base rate, so it moves with
  // the slider.
  setParam: (key, value) =>
    set((state) => {
      const params = { ...state.params, [key]: value };
      let engine = { ...state.engine, params };
      if (key === "offeredRps" && typeof value === "number") {
        engine = {
          ...engine,
          profile: {
            ...engine.profile,
            baseRps: value,
            concurrentUsers: Math.round(
              value / REQUESTS_PER_USER_PER_SEC,
            ),
          },
        };
      }
      return { params, engine };
    }),

  reset: () => {
    const params = paramsForScenario(get().scenario);
    const strategy = get().engine.router.strategy;
    const engine = freshEngine(get().scenario, params, strategy);
    const modelState = engineSnapshot(engine);
    set({
      params,
      engine,
      topology: engine.topology,
      nodeRuntimes: engine.nodes,
      modelState,
      playing: false,
      history: [deriveMetrics(modelState, params)],
      events: [
        { id: 0, timeSec: 0, message: "Simulation reset." },
      ],
      nextEventId: 1,
      lastSampleTimeSec: 0,
      lastDropEventTimeSec: -DROP_EVENT_INTERVAL_SEC,
      simHistory: freshHistory(
        get().scenario,
        params,
        engine,
      ),
      scrub: null,
      lastSnapshotTimeSec: 0,
      lastDlqEventTimeSec: -DLQ_EVENT_INTERVAL_SEC,
      lastRejectedEventTimeSec: -DLQ_EVENT_INTERVAL_SEC,
      rywTest: null,
      scheduler: createScheduler(),
      stopped: false,
      stoppedReason: null,
      experiments: [],
    });
  },

  advance: (wallDtSec) =>
    set((state) => {
      if (state.stopped) return {};
      const { scheduler, steps } = schedulerAdvance(
        state.scheduler,
        wallDtSec,
        state.speed,
      );
      if (steps === 0) return { scheduler };
      return applySteps(state, scheduler, steps);
    }),

  // The traffic profile owns the load curve; changing it mid-run
  // keeps the current state and only future ticks use it. Setting
  // concurrent users sets the base rate (one request per second
  // per user), and the offered-load slider follows.
  setTrafficProfile: (patch) =>
    set((state) => {
      const profile = { ...state.engine.profile, ...patch };
      let params = state.params;
      let engineParams = state.engine.params;
      if (patch.concurrentUsers !== undefined) {
        const baseRps = patch.concurrentUsers * REQUESTS_PER_USER_PER_SEC;
        profile.baseRps = baseRps;
        profile.concurrentUsers = patch.concurrentUsers;
        params = { ...params, offeredRps: baseRps };
        engineParams = { ...engineParams, offeredRps: baseRps };
      }
      if (patch.baseRps !== undefined) {
        profile.concurrentUsers = Math.round(
          patch.baseRps / REQUESTS_PER_USER_PER_SEC,
        );
      }
      const seed = patch.seed ?? state.engine.seed;
      return {
        params,
        engine: {
          ...state.engine,
          params: engineParams,
          profile,
          seed,
        },
      };
    }),

  setRouterStrategy: (strategy) =>
    set((state) => ({
      engine: {
        ...state.engine,
        router: { ...state.engine.router, strategy },
      },
    })),

  partitionLink: (edgeId) =>
    set((state) => {
      if (
        state.engine.partitions.some(
          (partition) =>
            partition.edgeId === edgeId && partition.healedAtSec === null,
        )
      ) {
        return {};
      }
      return {
        engine: {
          ...state.engine,
          partitions: [
            ...state.engine.partitions,
            createPartition(edgeId, state.engine.state.timeSec),
          ],
        },
      };
    }),

  healLink: (edgeId) =>
    set((state) => ({
      engine: {
        ...state.engine,
        partitions: state.engine.partitions.map((partition) =>
          partition.edgeId === edgeId && partition.healedAtSec === null
            ? healPartition(partition, state.engine.state.timeSec)
            : partition,
        ),
      },
    })),

  // Inject a failure on any node. The failure is a real engine
  // record, so the next ticks apply its effect; the injection
  // itself is an engine event, so it lands in the history archive
  // as well as the timeline. The same kind twice on one node is a
  // no-op — the first failure is already doing that damage.
  injectFailure: (nodeId, kind) =>
    set((state) => {
      const node = state.topology.nodes.find((item) => item.id === nodeId);
      if (!node) return {};
      const timeSec = state.engine.state.timeSec;
      if (
        state.engine.failures.some(
          (failure) => failure.nodeId === nodeId && failure.kind === kind,
        )
      ) {
        return {};
      }
      const failureId = state.engine.nextEventId;
      const failure = createFailure(failureId, nodeId, node.type, kind, timeSec);
      const simEvent: SimEvent = {
        id: failureId,
        timeSec,
        type: "FailureInjected",
        sourceId: nodeId,
        payload: { kind, nodeType: node.type },
      };
      return {
        engine: {
          ...state.engine,
          failures: [...state.engine.failures, failure],
          nextEventId: failureId + 1,
        },
        simHistory: recordEvents(state.simHistory, [simEvent]),
        events: [
          ...state.events,
          {
            id: state.nextEventId,
            timeSec,
            message: `Failure injected on ${node.label} (${kind})`,
          },
        ],
        nextEventId: state.nextEventId + 1,
      };
    }),

  // Heal a failure by restarting the node. The restart takes a
  // real delay: the failure stays open — still doing damage —
  // until the engine's ticks run the delay out, and only then
  // does the node serve again.
  healFailure: (failureId) =>
    set((state) => {
      const failure = state.engine.failures.find((item) => item.id === failureId);
      if (!failure || failure.status === "recovering") return {};
      const timeSec = state.engine.state.timeSec;
      const node = state.topology.nodes.find((item) => item.id === failure.nodeId);
      const restarted = startRestart(failure, timeSec, RESTART_DELAY_SEC);
      return {
        engine: {
          ...state.engine,
          failures: state.engine.failures.map((item) =>
            item.id === failureId ? restarted : item,
          ),
        },
        events: [
          ...state.events,
          {
            id: state.nextEventId,
            timeSec,
            message: `Restarting ${node?.label ?? failure.nodeId} — back in about ${RESTART_DELAY_SEC}s.`,
          },
        ],
        nextEventId: state.nextEventId + 1,
      };
    }),

  // Promote the first read replica to primary after the database
  // primary crashed. Writes go to the promoted replica from the
  // next tick on, and the crash failure is over: the replica has
  // taken the primary's role, so there is nothing left to restart.
  // With no replicas, or no crashed primary, this does nothing —
  // the panel explains why instead of offering the button.
  promoteReplica: () =>
    set((state) => {
      const crash = state.engine.failures.find(
        (failure) => failure.nodeType === "database" && failure.kind === "crash",
      );
      if (!crash) return {};
      const config = databaseConfigFromNode(nodeConfigFor(state.topology, "database"));
      if (config.replicaCount <= 0) return {};
      const timeSec = state.engine.state.timeSec;
      const replicaIndex = 0;
      const simEvent: SimEvent = {
        id: state.engine.nextEventId,
        timeSec,
        type: "ReplicaPromoted",
        sourceId: "db",
        payload: { replicaIndex },
      };
      return {
        engine: {
          ...state.engine,
          failures: state.engine.failures.filter((item) => item.id !== crash.id),
          db: { ...state.engine.db, promotedReplica: replicaIndex },
          nextEventId: state.engine.nextEventId + 1,
        },
        simHistory: recordEvents(state.simHistory, [simEvent]),
        events: [
          ...state.events,
          {
            id: state.nextEventId,
            timeSec,
            message: `Replica 1 promoted to primary — writes now go to replica 1.`,
          },
        ],
        nextEventId: state.nextEventId + 1,
      };
    }),

  // Start a chaos experiment. One runs at a time, so the
  // before/after comparison always belongs to one failure. The
  // baseline is the average of the run so far (up to the last 30
  // recorded seconds), or the live moment when the run has just
  // started. A node target injects a failure on that node; an
  // edge target partitions that link; a network disconnect
  // partitions every link touching its node. The failure is a
  // real engine record with a duration, so the engine ends it on
  // its own at the right simulation time.
  startExperiment: (input) =>
    set((state) => {
      if (state.stopped) return {};
      if (state.experiments.some((item) => item.status === "running")) return {};
      const def = chaosTypeDef(input.type);
      if (!def) return {};
      const timeSec = state.engine.state.timeSec;
      const topology = state.topology;
      let targetLabel = "";
      if (def.target === "edge") {
        const edge = topology.edges.find((item) => item.id === input.targetEdgeId);
        if (!edge) return {};
        const fromLabel =
          topology.nodes.find((node) => node.id === edge.from)?.label ?? edge.from;
        const toLabel =
          topology.nodes.find((node) => node.id === edge.to)?.label ?? edge.to;
        targetLabel = `${fromLabel} to ${toLabel} link`;
      } else {
        const node = topology.nodes.find((item) => item.id === input.targetNodeId);
        if (!node) return {};
        if (def.nodeTypes.length > 0 && !def.nodeTypes.includes(node.type)) return {};
        targetLabel = node.label;
      }
      const severity =
        def.severity === null
          ? 1
          : Math.min(1, Math.max(0, input.severity));
      const { value: magnitude, summary: effectSummary } = magnitudeFor(
        input.type,
        severity,
      );
      const beforeSnapshots = state.simHistory.snapshots.filter(
        (snapshot) => snapshot.timeSec < timeSec,
      );
      const baseline =
        averageSnapshots(beforeSnapshots.slice(-30)) ??
        averageSnapshots([
          makeSnapshot(
            state.modelState,
            deriveMetrics(state.modelState, state.params),
            state.nodeRuntimes,
          ),
        ]) ??
        emptyWindowAverages(timeSec, timeSec);
      const replicaCount = databaseConfigFromNode(
        nodeConfigFor(topology, "database"),
      ).replicaCount;
      const initialArchitecture = {
        scenario: state.scenario,
        seed: state.engine.seed,
        offeredRps: state.params.offeredRps,
        serverCount: state.modelState.serverCount,
        replicaCount,
        nodes: topology.nodes.map((node) => ({
          id: node.id,
          label: node.label,
          type: node.type,
        })),
      };

      let failureId: number | null = null;
      let failures = state.engine.failures;
      let partitions = state.engine.partitions;
      let nextEngineEventId = state.engine.nextEventId;
      const partitionEdgeIds: string[] = [];
      const newEvents: SimEvent[] = [];
      if (def.target === "edge" && input.targetEdgeId !== null) {
        if (
          partitions.some(
            (partition) =>
              partition.edgeId === input.targetEdgeId &&
              partition.healedAtSec === null,
          )
        ) {
          return {};
        }
        partitionEdgeIds.push(input.targetEdgeId);
        partitions = [
          ...partitions,
          createPartition(input.targetEdgeId, timeSec),
        ];
      } else if (def.baseKind !== null && input.targetNodeId !== null) {
        const node = topology.nodes.find(
          (item) => item.id === input.targetNodeId,
        );
        if (!node) return {};
        if (
          failures.some(
            (failure) =>
              failure.nodeId === input.targetNodeId &&
              failure.kind === def.baseKind,
          )
        ) {
          return {};
        }
        if (input.type === "network-disconnect") {
          const freshEdges = incidentEdges(topology, input.targetNodeId).filter(
            (edgeId) =>
              !partitions.some(
                (partition) =>
                  partition.edgeId === edgeId && partition.healedAtSec === null,
              ),
          );
          partitionEdgeIds.push(...freshEdges);
          partitions = [
            ...partitions,
            ...freshEdges.map((edgeId) => createPartition(edgeId, timeSec)),
          ];
        }
        failureId = nextEngineEventId;
        nextEngineEventId += 1;
        const failure = createFailure(
          failureId,
          input.targetNodeId,
          node.type,
          def.baseKind,
          timeSec,
          {
            severity,
            magnitude,
            slowLatencyMs:
              def.baseKind === "slow" ? magnitude : undefined,
            durationSec: input.durationSec,
            chaosType: input.type,
            partitionEdgeIds,
          },
        );
        failures = [...failures, failure];
        newEvents.push({
          id: failureId,
          timeSec,
          type: "FailureInjected",
          sourceId: input.targetNodeId,
          payload: {
            kind: def.baseKind,
            chaosType: input.type,
            severity,
            ...(input.durationSec !== null
              ? { durationSec: input.durationSec }
              : {}),
          },
        });
      } else {
        return {};
      }

      const experimentId =
        Math.max(0, ...state.experiments.map((item) => item.id)) + 1;
      const experiment = createExperiment(
        experimentId,
        input,
        timeSec,
        targetLabel,
        effectSummary,
        baseline,
        initialArchitecture,
        failureId,
        partitionEdgeIds,
      );
      const durationText =
        input.durationSec !== null
          ? ` for ${input.durationSec}s`
          : " until stopped";
      return {
        engine: {
          ...state.engine,
          failures,
          partitions,
          nextEventId: nextEngineEventId,
        },
        experiments: [...state.experiments, experiment],
        simHistory: recordEvents(state.simHistory, newEvents),
        events: [
          ...state.events,
          {
            id: state.nextEventId,
            timeSec,
            message: `Chaos experiment started: ${def.label} on ${targetLabel} (${effectSummary})${durationText}.`,
          },
        ],
        nextEventId: state.nextEventId + 1,
        scrub: null,
      };
    }),

  // Stop a running experiment by hand: its failure leaves the
  // engine at once and its partitioned edges heal, so the system
  // starts recovering from the next tick. The engine would not
  // announce a removal it did not make, so the store records the
  // heal in the history archive itself.
  stopExperiment: (id) =>
    set((state) => {
      const experiment = state.experiments.find((item) => item.id === id);
      if (!experiment || experiment.status !== "running") return {};
      const timeSec = state.engine.state.timeSec;
      const def = chaosTypeDef(experiment.type);
      const failures = state.engine.failures.filter(
        (item) => item.id !== experiment.failureId,
      );
      const partitions = state.engine.partitions.map((partition) =>
        experiment.partitionEdgeIds.includes(partition.edgeId) &&
        partition.healedAtSec === null
          ? healPartition(partition, timeSec)
          : partition,
      );
      const newEvents: SimEvent[] = [];
      let nextEngineEventId = state.engine.nextEventId;
      if (experiment.failureId !== null && experiment.targetNodeId !== null) {
        newEvents.push({
          id: nextEngineEventId,
          timeSec,
          type: "FailureHealed",
          sourceId: experiment.targetNodeId,
          payload: { kind: "stopped" },
        });
        nextEngineEventId += 1;
      }
      return {
        engine: {
          ...state.engine,
          failures,
          partitions,
          nextEventId: nextEngineEventId,
        },
        experiments: state.experiments.map((item) =>
          item.id === id
            ? { ...item, status: "stopped", endedAtSec: timeSec }
            : item,
        ),
        simHistory: recordEvents(state.simHistory, newEvents),
        events: [
          ...state.events,
          {
            id: state.nextEventId,
            timeSec,
            message: `Chaos experiment stopped: ${def?.label ?? experiment.type} on ${experiment.targetLabel}.`,
          },
        ],
        nextEventId: state.nextEventId + 1,
      };
    }),

  exportExperimentReport: (id) => {
    const experiment = get().experiments.find((item) => item.id === id);
    if (!experiment) return null;
    const state = get();
    const report = buildExperimentReport(
      experiment,
      state.simHistory,
      state.topology,
    );
    return exportExperimentReportJson(report, state.simHistory, experiment);
  },

  // Behaviour config lives on the topology nodes, so changing it
  // mid-run takes effect on the next tick: the engine reads the
  // node config fresh every step, and the cache, database, and
  // queue states carry over.
  setNodeConfig: (nodeId, patch) =>
    set((state) => {
      const topology = {
        ...state.topology,
        nodes: state.topology.nodes.map((node) =>
          node.id === nodeId
            ? { ...node, config: { ...node.config, ...patch } }
            : node,
        ),
      };
      return {
        topology,
        engine: { ...state.engine, topology },
      };
    }),

  // Drop cache entries by key prefix ("all" drops the whole
  // cache). The invalidation is a real engine event, so it lands
  // in the history archive as well as the timeline.
  invalidateCache: (prefix) =>
    set((state) => {
      const { state: cache, removed } = cacheInvalidate(state.engine.cache, prefix);
      const eventId = state.engine.nextEventId;
      const timeSec = state.engine.state.timeSec;
      const simEvent: SimEvent = {
        id: eventId,
        timeSec,
        type: "CacheInvalidated",
        sourceId: "cache",
        payload: { count: removed, prefix },
      };
      return {
        engine: { ...state.engine, cache, nextEventId: eventId + 1 },
        simHistory: recordEvents(state.simHistory, [simEvent]),
        events: [
          ...state.events,
          {
            id: state.nextEventId,
            timeSec,
            message: `Cache invalidated (${removed} entries removed)`,
          },
        ],
        nextEventId: state.nextEventId + 1,
      };
    }),

  // Fill the cache with its warm keys now, instead of waiting
  // for traffic to fetch them.
  warmCache: () =>
    set((state) => {
      const config = cacheConfigFromNode(nodeConfigFor(state.topology, "cache"));
      const before = state.engine.cache.entries.length;
      const cache = cacheWarmUp(
        state.engine.cache,
        config.warmKeys,
        state.engine.state.timeSec,
        config,
      );
      const added = cache.entries.length - before;
      return {
        engine: { ...state.engine, cache },
        events: [
          ...state.events,
          {
            id: state.nextEventId,
            timeSec: state.engine.state.timeSec,
            message: `Cache warmed (${added} entries added)`,
          },
        ],
        nextEventId: state.nextEventId + 1,
      };
    }),

  // Write a test key to the primary, then read it back: the read
  // is stale while the replication lag has not passed, fresh
  // after it. The write is a real primary write in the engine's
  // database state, so the check measures the same visibility
  // rule the engine applies to real reads.
  writeTestKey: () =>
    set((state) => {
      const { state: db, key } = recordTestWrite(
        state.engine.db,
        state.engine.state.timeSec,
      );
      return {
        engine: { ...state.engine, db },
        rywTest: {
          key,
          writtenAtSec: state.engine.state.timeSec,
          result: null,
          checkedAtSec: null,
        },
      };
    }),

  readTestKey: () =>
    set((state) => {
      if (!state.rywTest) return {};
      const lagMs = state.engine.state.replicationLagMs;
      const fresh = checkReadYourWrite(
        state.engine.db,
        state.rywTest.key,
        state.engine.state.timeSec,
        lagMs,
      );
      return {
        rywTest: {
          ...state.rywTest,
          result: fresh ? "fresh" : "stale",
          checkedAtSec: state.engine.state.timeSec,
        },
      };
    }),

  // Show a recorded moment instead of the live run. The snapshot
  // is the recorded state at that time; playback pauses while the
  // learner looks back.
  scrubTo: (timeSec) =>
    set((state) => {
      const snapshot = snapshotAt(state.simHistory, timeSec);
      if (!snapshot) return {};
      return {
        scrub: { timeSec: snapshot.timeSec, snapshot },
        playing: false,
      };
    }),

  returnToLive: () => set({ scrub: null }),

  exportHistory: () => exportHistoryJson(get().simHistory),

  restoreRun: (run) => set({ ...run, scrub: null }),
}));

/**
 * Shared tail of `step` and `advance`: run the engine for `steps`
 * fixed steps, then turn the result into history samples and
 * timeline events. Kept outside the store so both actions use the
 * same derivation.
 */
function applySteps(
  state: PlaygroundStoreState,
  scheduler: SchedulerState,
  steps: number,
): Partial<PlaygroundStoreState> {
  let engine = state.engine;
  const stepEvents: SimEvent[] = [];
  for (let i = 0; i < steps; i += 1) {
    engine = engineTick(engine, FIXED_STEP_SEC);
    stepEvents.push(...engine.lastEvents);
  }
  const next = engineSnapshot(engine);

  const { events, lastDropEventTimeSec, lastDlqEventTimeSec, lastRejectedEventTimeSec } = deriveEvents(
    stepEvents,
    state.params,
    state.nextEventId,
    state.lastDropEventTimeSec,
    state.lastDlqEventTimeSec,
    state.lastRejectedEventTimeSec,
  );

  // Sample at most every quarter simulated second, so the bounded
  // history covers about 30 simulated seconds instead of 2.
  let history = state.history;
  let lastSampleTimeSec = state.lastSampleTimeSec;
  if (next.timeSec - state.lastSampleTimeSec >= SAMPLE_INTERVAL_SEC) {
    history = [...state.history, deriveMetrics(next, state.params)].slice(
      -HISTORY_LIMIT,
    );
    lastSampleTimeSec = next.timeSec;
  }

  // Record the run: one snapshot per simulated second for the
  // history view, and every engine event into the archive. Both
  // lists are capped inside the history module.
  let simHistory = recordEvents(state.simHistory, stepEvents);
  let lastSnapshotTimeSec = state.lastSnapshotTimeSec;
  if (next.timeSec - state.lastSnapshotTimeSec >= HISTORY_SNAPSHOT_INTERVAL_SEC) {
    simHistory = recordSnapshot(
      simHistory,
      makeSnapshot(next, deriveMetrics(next, state.params), engine.nodes),
    );
    lastSnapshotTimeSec = next.timeSec;
  }

  // The duration cap ends the run for real: playback stops, the
  // state freezes, and only Reset starts a new run. The timeline
  // says why, in plain words.
  const capped =
    !state.stopped &&
    state.maxDurationSec > 0 &&
    next.timeSec >= state.maxDurationSec;
  const cappedEvent: PlaygroundEvent | null = capped
    ? {
        id: state.nextEventId + events.length,
        timeSec: next.timeSec,
        message: `Simulation stopped: reached the maximum run length of ${state.maxDurationSec}s. Reset to run again.`,
      }
    : null;

  // Chaos experiments, tracked from this advance's ticks. A
  // running experiment ends when its failure has left the engine
  // (its duration ran out) and its partitions have all healed.
  // Recovery mechanisms come from this advance's events: a
  // scale-out, a promotion, or a restart that actually finished
  // (a failure that simply ended on its duration is not a
  // restart). Recovery is when the error rate returns to the
  // baseline range after having risen clearly above it.
  let experiments = state.experiments;
  if (experiments.length > 0) {
    const liveMetrics = deriveMetrics(next, state.params);
    experiments = experiments.map((experiment) => {
      let updated = experiment;
      if (updated.status === "running") {
        const failureGone =
          updated.failureId === null ||
          !engine.failures.some((item) => item.id === updated.failureId);
        const partitionsOpen = updated.partitionEdgeIds.some((edgeId) =>
          isChaosPartitionOpen(engine.partitions, edgeId, next.timeSec),
        );
        if (failureGone && !partitionsOpen) {
          updated = {
            ...updated,
            status: "ended",
            endedAtSec: next.timeSec,
          };
        }
      }
      const mechanisms = [...updated.recoveryMechanisms];
      const failureBefore = state.engine.failures.find(
        (item) => item.id === updated.failureId,
      );
      for (const event of stepEvents) {
        if (event.timeSec < updated.startedAtSec) continue;
        if (
          event.type === "ServerAdded" &&
          !mechanisms.includes("Autoscaling added a server")
        ) {
          mechanisms.push("Autoscaling added a server");
        } else if (
          event.type === "ReplicaPromoted" &&
          !mechanisms.includes("Replica promoted to primary")
        ) {
          mechanisms.push("Replica promoted to primary");
        } else if (
          event.type === "FailureHealed" &&
          event.sourceId === updated.targetNodeId &&
          failureBefore?.status === "recovering" &&
          !mechanisms.includes("Node restarted")
        ) {
          mechanisms.push("Node restarted");
        }
      }
      updated = { ...updated, recoveryMechanisms: mechanisms };
      if (updated.recoveredAtSec === null) {
        if (liveMetrics.errorRate > updated.baseline.errorRate + 0.05) {
          updated = { ...updated, sawDegradation: true };
        } else if (
          updated.sawDegradation &&
          liveMetrics.errorRate <= updated.baseline.errorRate + 0.02
        ) {
          updated = { ...updated, recoveredAtSec: next.timeSec };
        }
      }
      return updated;
    });
  }

  // An ended experiment needs a snapshot at or after its end time,
  // or the comparison's "after" column shows "—" until the next 1/s
  // snapshot lands. This covers both endings: a duration expiring
  // (ended on this advance) and a hand stop (ended by the button,
  // so the first advance after it records the post-failure state).
  // Recording the same second twice is safe: recordSnapshot
  // replaces it.
  const needsAfterSnapshot = experiments.some(
    (experiment) =>
      experiment.endedAtSec !== null &&
      !simHistory.snapshots.some(
        (snapshot) => snapshot.timeSec >= experiment.endedAtSec!,
      ),
  );
  if (needsAfterSnapshot) {
    simHistory = recordSnapshot(
      simHistory,
      makeSnapshot(next, deriveMetrics(next, state.params), engine.nodes),
    );
    lastSnapshotTimeSec = next.timeSec;
  }

  return {
    scheduler,
    engine,
    nodeRuntimes: engine.nodes,
    modelState: next,
    history,
    events: [
      ...state.events,
      ...events,
      ...(cappedEvent ? [cappedEvent] : []),
      // Keep only the newest entries: the timeline is a live view,
      // the full record is the history archive.
    ].slice(-MAX_TIMELINE_EVENTS),
    nextEventId: state.nextEventId + events.length + (cappedEvent ? 1 : 0),
    lastSampleTimeSec,
    lastDropEventTimeSec,
    lastDlqEventTimeSec,
    lastRejectedEventTimeSec,
    simHistory,
    lastSnapshotTimeSec,
    playing: capped ? false : state.playing,
    stopped: capped ? true : state.stopped,
    stoppedReason: capped
      ? `Reached the maximum run length of ${state.maxDurationSec}s.`
      : state.stoppedReason,
    experiments,
  };
}
