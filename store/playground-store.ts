/*
 * Simulation Playground store (Zustand, not persisted).
 *
 * Owns the parameters, the chosen scenario, playback state, the
 * model state from `lib/playground`, a bounded history of derived
 * metrics for the sparklines, and an event log. The page drives the
 * tick loop with requestAnimationFrame and calls `advance`; the
 * store turns each model step into history samples and events.
 *
 * Events come only from comparing the previous and next model
 * state — a count rising or falling, the database flag flipping,
 * or the dropped-request total growing. Nothing is invented.
 */

import { create } from "zustand";
import {
  DEFAULT_PARAMS,
  SCENARIOS,
  createInitialState,
  deriveMetrics,
  tick,
  type PlaygroundMetrics,
  type PlaygroundParams,
  type PlaygroundState,
  type ScenarioId,
} from "@/lib/playground";

/** How many metric samples the sparklines keep. */
const HISTORY_LIMIT = 120;

/** Minimum simulated seconds between history samples. */
const SAMPLE_INTERVAL_SEC = 0.25;

/** Minimum simulated seconds between "requests dropped" events. */
const DROP_EVENT_INTERVAL_SEC = 5;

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
  modelState: PlaygroundState;
  history: PlaygroundMetrics[];
  events: PlaygroundEvent[];
  nextEventId: number;
  lastSampleTimeSec: number;
  lastDropEventTimeSec: number;
  play: () => void;
  pause: () => void;
  step: () => void;
  setSpeed: (speed: number) => void;
  setScenario: (scenario: ScenarioId) => void;
  setParam: <K extends keyof PlaygroundParams>(
    key: K,
    value: PlaygroundParams[K],
  ) => void;
  reset: () => void;
  advance: (dtSec: number) => void;
}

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

/**
 * Events from the change between two model states. A server-count
 * change is labelled autoscaling only when autoscaling is on;
 * otherwise it is a plain count change.
 */
function deriveEvents(
  prev: PlaygroundState,
  next: PlaygroundState,
  params: PlaygroundParams,
  startId: number,
  lastDropEventTimeSec: number,
): { events: PlaygroundEvent[]; lastDropEventTimeSec: number } {
  const events: PlaygroundEvent[] = [];
  let id = startId;
  let lastDrop = lastDropEventTimeSec;

  if (next.serverCount > prev.serverCount) {
    events.push({
      id: id++,
      timeSec: next.timeSec,
      message: params.autoscalingEnabled
        ? `Scaled out to ${next.serverCount} servers (autoscaling)`
        : `Server count changed to ${next.serverCount}`,
    });
  }
  if (next.serverCount < prev.serverCount) {
    events.push({
      id: id++,
      timeSec: next.timeSec,
      message: params.autoscalingEnabled
        ? `Scaled in to ${next.serverCount} servers (autoscaling)`
        : `Server count changed to ${next.serverCount}`,
    });
  }
  if (!prev.dbFailed && next.dbFailed) {
    events.push({
      id: id++,
      timeSec: next.timeSec,
      message: "Database failed",
    });
  }
  if (prev.dbFailed && !next.dbFailed) {
    events.push({
      id: id++,
      timeSec: next.timeSec,
      message: "Database recovered",
    });
  }
  // Dropped requests only happen when the queue cannot take more,
  // so a growing dropped total is the model's own signal that the
  // queue is full. Throttled so a sustained overload logs one line
  // every few simulated seconds instead of one per tick.
  if (
    next.droppedTotal > prev.droppedTotal &&
    next.timeSec - lastDrop >= DROP_EVENT_INTERVAL_SEC
  ) {
    events.push({
      id: id++,
      timeSec: next.timeSec,
      message: "Queue full — requests are being dropped",
    });
    lastDrop = next.timeSec;
  }

  return { events, lastDropEventTimeSec: lastDrop };
}

const initialParams = paramsForScenario("baseline");
const initialModelState = createInitialState(initialParams);

export const usePlaygroundStore = create<PlaygroundStoreState>()((set) => ({
  params: initialParams,
  scenario: "baseline",
  playing: false,
  speed: 1,
  modelState: initialModelState,
  history: [deriveMetrics(initialModelState, initialParams)],
  events: initialEvents("baseline"),
  nextEventId: 1,
  lastSampleTimeSec: 0,
  lastDropEventTimeSec: -DROP_EVENT_INTERVAL_SEC,

  play: () => set({ playing: true }),
  pause: () => set({ playing: false }),

  step: () =>
    set((state) => {
      // A manual step is one small model step, scaled by speed like
      // the animation loop, and it never starts playback.
      const next = tick(
        state.modelState,
        state.params,
        state.scenario,
        STEP_DT_SEC * state.speed,
      );
      return applyTick(state, next);
    }),

  setSpeed: (speed) =>
    set({ speed: Math.min(Math.max(speed, 0.5), 3) }),

  setScenario: (scenario) => {
    const params = paramsForScenario(scenario);
    const modelState = createInitialState(params);
    set({
      scenario,
      params,
      modelState,
      history: [deriveMetrics(modelState, params)],
      events: initialEvents(scenario),
      nextEventId: 1,
      lastSampleTimeSec: 0,
      lastDropEventTimeSec: -DROP_EVENT_INTERVAL_SEC,
    });
  },

  // Changing a parameter mid-run keeps the current model state;
  // only future ticks use the new value.
  setParam: (key, value) =>
    set((state) => ({ params: { ...state.params, [key]: value } })),

  reset: () => {
    const params = paramsForScenario(usePlaygroundStore.getState().scenario);
    const modelState = createInitialState(params);
    set({
      params,
      modelState,
      playing: false,
      history: [deriveMetrics(modelState, params)],
      events: [
        { id: 0, timeSec: 0, message: "Simulation reset." },
      ],
      nextEventId: 1,
      lastSampleTimeSec: 0,
      lastDropEventTimeSec: -DROP_EVENT_INTERVAL_SEC,
    });
  },

  advance: (dtSec) =>
    set((state) => {
      const next = tick(state.modelState, state.params, state.scenario, dtSec);
      return applyTick(state, next);
    }),
}));

/**
 * Shared tail of `step` and `advance`: turn one model step into
 * history samples and events. Kept outside the store so both
 * actions use the same derivation.
 */
function applyTick(
  state: PlaygroundStoreState,
  next: PlaygroundState,
): Partial<PlaygroundStoreState> {
  const { events, lastDropEventTimeSec } = deriveEvents(
    state.modelState,
    next,
    state.params,
    state.nextEventId,
    state.lastDropEventTimeSec,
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

  return {
    modelState: next,
    history,
    events: [...state.events, ...events],
    nextEventId: state.nextEventId + events.length,
    lastSampleTimeSec,
    lastDropEventTimeSec,
  };
}
