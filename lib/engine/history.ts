/*
 * Simulation History: the recorded run, for replay and export.
 *
 * While a simulation runs, the store records two things: a
 * snapshot every second of simulated time (the aggregate state,
 * its metrics, and the per-node runtimes) and every event the
 * engine emits, in order. Scrubbing back is a lookup, not a
 * re-simulation: the snapshot at or before the requested time is
 * the recorded state at that time, and its metrics are re-derived
 * from the recorded state, so the numbers the learner sees while
 * scrubbing are the numbers the run actually produced.
 *
 * Both lists are bounded — snapshots to five minutes of simulated
 * time, events to ten thousand — so a long run cannot grow the
 * history without limit. When a list is full the oldest entries
 * leave first. Export writes the whole recorded history (scenario,
 * seed, snapshots, events) as JSON the learner can download.
 */

import { deriveMetrics, type PlaygroundMetrics, type PlaygroundParams, type PlaygroundState, type ScenarioId } from "@/lib/engine/model";
import type { NodeRuntime } from "@/lib/engine/runtime";
import type { SimEvent } from "@/lib/engine/events";

/** Seconds of simulated time between snapshots. */
export const HISTORY_SNAPSHOT_INTERVAL_SEC = 1;
/** Most snapshots kept: five minutes of simulated time at one snapshot a second. */
export const MAX_HISTORY_SNAPSHOTS = 300;
/** Most events kept in the archive: about 80 simulated seconds at the engine's usual event rate. */
export const MAX_HISTORY_EVENTS = 10000;

/** One recorded moment: the state, its metrics, and the node runtimes at that time. */
export interface SimulationSnapshot {
  timeSec: number;
  state: PlaygroundState;
  metrics: PlaygroundMetrics;
  nodes: NodeRuntime[];
}

/** The recorded run: its snapshots and its full event archive. */
export interface SimulationHistory {
  scenario: ScenarioId;
  seed: number;
  /** The parameters the run used — kept so a scrubbed view can re-derive metrics with the real inputs. */
  params: PlaygroundParams;
  snapshots: SimulationSnapshot[];
  events: SimEvent[];
  /** Snapshots dropped because the list hit its cap, oldest first. */
  droppedSnapshots: number;
  /** Events dropped because the archive hit its cap, oldest first. */
  droppedEvents: number;
}

/** An empty history for a run that has just started. */
export function createHistory(
  scenario: ScenarioId,
  seed: number,
  params: PlaygroundParams,
): SimulationHistory {
  return { scenario, seed, params, snapshots: [], events: [], droppedSnapshots: 0, droppedEvents: 0 };
}

/** One snapshot from live engine numbers. */
export function makeSnapshot(
  state: PlaygroundState,
  metrics: PlaygroundMetrics,
  nodes: NodeRuntime[],
): SimulationSnapshot {
  return { timeSec: state.timeSec, state, metrics, nodes };
}

/**
 * Add a snapshot, keeping the list within its cap by dropping the
 * oldest. A snapshot for a time already recorded replaces it, so
 * re-recording the same second cannot duplicate it.
 */
export function recordSnapshot(
  history: SimulationHistory,
  snapshot: SimulationSnapshot,
): SimulationHistory {
  const existing = history.snapshots.findIndex(
    (item) => item.timeSec === snapshot.timeSec,
  );
  const snapshots =
    existing >= 0
      ? history.snapshots.map((item, index) => (index === existing ? snapshot : item))
      : [...history.snapshots, snapshot];
  const kept = snapshots.slice(-MAX_HISTORY_SNAPSHOTS);
  return {
    ...history,
    snapshots: kept,
    droppedSnapshots: history.droppedSnapshots + (snapshots.length - kept.length),
  };
}

/** Append events to the archive, keeping it within its cap by dropping the oldest. */
export function recordEvents(
  history: SimulationHistory,
  events: SimEvent[],
): SimulationHistory {
  if (events.length === 0) return history;
  const all = [...history.events, ...events];
  const kept = all.slice(-MAX_HISTORY_EVENTS);
  return {
    ...history,
    events: kept,
    droppedEvents: history.droppedEvents + (all.length - kept.length),
  };
}

/**
 * The recorded state at a time: the latest snapshot at or before
 * it, or the earliest snapshot when the time is before the first
 * one. Null when nothing has been recorded yet.
 */
export function snapshotAt(
  history: SimulationHistory,
  timeSec: number,
): SimulationSnapshot | null {
  if (history.snapshots.length === 0) return null;
  let found: SimulationSnapshot | null = null;
  for (const snapshot of history.snapshots) {
    if (snapshot.timeSec <= timeSec) {
      found = snapshot;
    } else {
      break;
    }
  }
  return found ?? history.snapshots[0] ?? null;
}

/**
 * Re-derive the metrics for a recorded snapshot from its recorded
 * state and the run's own parameters, so a scrubbed view shows the
 * run's own numbers computed fresh rather than a stored copy that
 * could drift from the state.
 */
export function metricsAtSnapshot(
  history: SimulationHistory,
  snapshot: SimulationSnapshot,
): PlaygroundMetrics {
  return deriveMetrics(snapshot.state, history.params);
}

/**
 * The recorded history as a JSON document: scenario, seed, the
 * caps that bound it, and the snapshots and events themselves.
 * The document is the real record — it contains only what the run
 * recorded, nothing invented.
 */
export function exportHistory(history: SimulationHistory): string {
  return JSON.stringify(
    {
      format: "system-design-studio-simulation-history",
      version: 1,
      scenario: history.scenario,
      seed: history.seed,
      params: history.params,
      caps: {
        maxSnapshots: MAX_HISTORY_SNAPSHOTS,
        maxEvents: MAX_HISTORY_EVENTS,
        snapshotIntervalSec: HISTORY_SNAPSHOT_INTERVAL_SEC,
      },
      snapshotCount: history.snapshots.length,
      eventCount: history.events.length,
      droppedSnapshots: history.droppedSnapshots,
      droppedEvents: history.droppedEvents,
      snapshots: history.snapshots,
      events: history.events,
    },
    null,
    2,
  );
}
