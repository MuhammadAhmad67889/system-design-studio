/*
 * Playground run persistence: the live run, saved to
 * sessionStorage so it survives a full page load in the same tab.
 *
 * Why this exists: the Playground store lives in memory, so a
 * refresh — or a navigation the browser loads fresh instead of
 * routing client-side — used to restart the run from t=0, and the
 * observability and tracing views could not show a run that
 * started on /playground. Saving the run to sessionStorage keeps
 * the three views coordinated across those loads, while a new tab
 * still starts a fresh run: sessionStorage does not cross tabs.
 *
 * Why sessionStorage, and why not the store's persist middleware:
 * the saved run is large (the recorded history alone is hundreds
 * of kilobytes past half a minute, over two megabytes at the
 * 300-second cap) and the tick loop updates the store about sixty
 * times a second — serializing on every update would cost several
 * hundred milliseconds of main-thread time per second. So the
 * Playground loop saves at most once a second while the run
 * advances, and flushes once more whenever the page is hidden or
 * unloaded, which is the exact moment a navigation needs it.
 * Nothing here is written on the server: every access is guarded
 * and every failure (blocked storage, a full quota) just means no
 * restore, never a crash.
 *
 * The saved shape is versioned, and loading validates it the way
 * the progress store does: a field that fails validation falls
 * back to its default, and a structurally broken payload loads
 * nothing at all — the run starts fresh instead of crashing.
 */

import { SCENARIOS, type ScenarioId } from "@/lib/playground";
import { parseChaosExperiments } from "@/lib/engine/chaos";
import type { PlaygroundRunData } from "@/store/playground-store";

/** Storage key: the version is part of it, so a future shape change never reads an old one. */
const STORAGE_KEY = "sds-playground-run-v1";

/** The version written into the saved document. */
const SAVED_VERSION = 1;function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A finite number, or the fallback when the value is anything else. */
function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** The value when it is an array, or null when it is not. */
function arrayOrNull(value: unknown): unknown[] | null {
  return Array.isArray(value) ? value : null;
}

/** True when the value is a record whose named fields are all arrays. */
function hasArrayFields(
  value: unknown,
  fields: string[],
): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  return fields.every((field) => Array.isArray(value[field]));
}

/**
 * True when the stored state is still the fresh run the store
 * starts with — t=0, the opening snapshot, the opening timeline
 * entry — and nothing has happened yet. A restore only ever
 * applies to a fresh store: once a run has advanced, re-applying
 * an older saved copy would rewind it.
 */
export function isFreshPlaygroundRun(state: {
  engine: { state: { timeSec: number } };
  simHistory: { snapshots: unknown[] };
  events: unknown[];
}): boolean {
  return (
    state.engine.state.timeSec === 0 &&
    state.simHistory.snapshots.length <= 1 &&
    state.events.length <= 1
  );
}

/**
 * The data fields a saved run carries, picked explicitly so no
 * store action (a function) ever reaches storage.
 */
function runData(state: PlaygroundRunData): PlaygroundRunData {
  return {
    params: state.params,
    scenario: state.scenario,
    playing: state.playing,
    speed: state.speed,
    engine: state.engine,
    topology: state.topology,
    scheduler: state.scheduler,
    nodeRuntimes: state.nodeRuntimes,
    modelState: state.modelState,
    history: state.history,
    events: state.events,
    nextEventId: state.nextEventId,
    lastSampleTimeSec: state.lastSampleTimeSec,
    lastDropEventTimeSec: state.lastDropEventTimeSec,
    simHistory: state.simHistory,
    lastSnapshotTimeSec: state.lastSnapshotTimeSec,
    lastDlqEventTimeSec: state.lastDlqEventTimeSec,
    lastRejectedEventTimeSec: state.lastRejectedEventTimeSec,
    rywTest: state.rywTest,
    stopped: state.stopped,
    stoppedReason: state.stoppedReason,
    maxDurationSec: state.maxDurationSec,
    experiments: state.experiments,
  };
}

/** The saved run as a JSON string, or null when it cannot be built. */
export function serializePlaygroundRun(state: PlaygroundRunData): string | null {
  try {
    return JSON.stringify({ ...runData(state), version: SAVED_VERSION });
  } catch {
    // A value that cannot serialize (a hand-edited topology config
    // holding a cycle, say) just means no save this time.
    return null;
  }
}

/**
 * A parsed document, validated into run data — or null when the
 * shape is wrong. The engine is the part the tick loop trusts, so
 * its load-bearing fields are checked: the clock, the node and
 * trace lists, and every collection the engine iterates. A field
 * that is only a setting falls back to its default instead of
 * rejecting the whole run.
 */
export function parsePlaygroundRun(value: unknown): PlaygroundRunData | null {
  if (!isRecord(value)) return null;
  if (value.version !== SAVED_VERSION) return null;

  const scenarioIds = SCENARIOS.map((item) => item.id);
  if (
    typeof value.scenario !== "string" ||
    !scenarioIds.includes(value.scenario as ScenarioId)
  ) {
    return null;
  }
  if (!isRecord(value.params)) return null;

  // The engine core: the clock, and every list the tick loop walks.
  const engine = value.engine;
  if (!isRecord(engine)) return null;
  if (!isRecord(engine.state)) return null;
  const timeSec = engine.state.timeSec;
  if (typeof timeSec !== "number" || !Number.isFinite(timeSec) || timeSec < 0) {
    return null;
  }
  if (
    !hasArrayFields(engine, ["nodes", "traces", "failures", "partitions", "lastEvents"])
  ) {
    return null;
  }
  if (!isRecord(engine.cache) || !Array.isArray(engine.cache.entries)) return null;
  if (
    !isRecord(engine.db) ||
    !Array.isArray(engine.db.connectionQueue) ||
    !Array.isArray(engine.db.recentWrites)
  ) {
    return null;
  }
  if (!isRecord(engine.queue)) return null;
  if (
    !isRecord(engine.router) ||
    !Array.isArray(engine.router.connections) ||
    !Array.isArray(engine.router.perServerServedTotal)
  ) {
    return null;
  }
  if (!isRecord(engine.profile) || !isRecord(engine.params)) return null;
  if (!hasArrayFields(engine.topology, ["nodes", "edges"])) return null;
  if (typeof engine.seed !== "number" || !Number.isFinite(engine.seed)) return null;

  if (!hasArrayFields(value.topology, ["nodes", "edges"])) return null;

  const scheduler = value.scheduler;
  if (
    !isRecord(scheduler) ||
    typeof scheduler.accumulatorSec !== "number" ||
    !Number.isFinite(scheduler.accumulatorSec) ||
    typeof scheduler.simTimeSec !== "number" ||
    !Number.isFinite(scheduler.simTimeSec)
  ) {
    return null;
  }

  if (!isRecord(value.modelState)) return null;
  if (
    typeof value.modelState.timeSec !== "number" ||
    !Number.isFinite(value.modelState.timeSec)
  ) {
    return null;
  }

  const nodeRuntimes = arrayOrNull(value.nodeRuntimes);
  const history = arrayOrNull(value.history);
  const events = arrayOrNull(value.events);
  if (nodeRuntimes === null || history === null || events === null) return null;

  const simHistory = value.simHistory;
  if (!isRecord(simHistory)) return null;
  if (!Array.isArray(simHistory.snapshots) || !Array.isArray(simHistory.events)) {
    return null;
  }

  // The read-your-write test, if one was in progress: a bad shape
  // drops the test, not the run.
  let rywTest: PlaygroundRunData["rywTest"] = null;
  if (isRecord(value.rywTest)) {
    const key = value.rywTest.key;
    const writtenAtSec = value.rywTest.writtenAtSec;
    const result = value.rywTest.result;
    const checkedAtSec = value.rywTest.checkedAtSec;
    if (
      typeof key === "string" &&
      typeof writtenAtSec === "number" &&
      Number.isFinite(writtenAtSec) &&
      (result === "fresh" || result === "stale" || result === null) &&
      (checkedAtSec === null ||
        (typeof checkedAtSec === "number" && Number.isFinite(checkedAtSec)))
    ) {
      rywTest = {
        key,
        writtenAtSec,
        result,
        checkedAtSec,
      };
    }
  }

  return {
    params: value.params as unknown as PlaygroundRunData["params"],
    scenario: value.scenario as PlaygroundRunData["scenario"],
    playing: value.playing === true,
    speed: Math.min(Math.max(finiteNumber(value.speed, 1), 0.5), 3),
    engine: engine as unknown as PlaygroundRunData["engine"],
    topology: value.topology as unknown as PlaygroundRunData["topology"],
    scheduler: scheduler as unknown as PlaygroundRunData["scheduler"],
    nodeRuntimes: nodeRuntimes as PlaygroundRunData["nodeRuntimes"],
    modelState: value.modelState as unknown as PlaygroundRunData["modelState"],
    history: history as PlaygroundRunData["history"],
    events: events as PlaygroundRunData["events"],
    nextEventId: Math.max(0, Math.floor(finiteNumber(value.nextEventId, 1))),
    lastSampleTimeSec: finiteNumber(value.lastSampleTimeSec, 0),
    lastDropEventTimeSec: finiteNumber(value.lastDropEventTimeSec, 0),
    simHistory: simHistory as unknown as PlaygroundRunData["simHistory"],
    lastSnapshotTimeSec: finiteNumber(value.lastSnapshotTimeSec, 0),
    lastDlqEventTimeSec: finiteNumber(value.lastDlqEventTimeSec, 0),
    lastRejectedEventTimeSec: finiteNumber(value.lastRejectedEventTimeSec, 0),
    rywTest,
    stopped: value.stopped === true,
    stoppedReason:
      typeof value.stoppedReason === "string" ? value.stoppedReason : null,
    maxDurationSec: Math.min(
      Math.max(Math.floor(finiteNumber(value.maxDurationSec, 300)), 30),
      1800,
    ),
    // Chaos experiments: a bad entry is dropped, never allowed
    // to break the run — a saved run without them loads as a run
    // with no experiments.
    experiments: parseChaosExperiments(value.experiments),
  };
}

/** Save the live run to sessionStorage. Never throws. */
export function savePlaygroundRun(state: PlaygroundRunData): void {
  if (typeof window === "undefined") return;
  let storage: Storage | null = null;
  try {
    storage = window.sessionStorage;
  } catch {
    return;
  }
  if (storage === null) return;
  const json = serializePlaygroundRun(state);
  if (json === null) return;
  try {
    storage.setItem(STORAGE_KEY, json);
  } catch {
    // Blocked storage, or a run too large for the quota: the live
    // run is unaffected, it just will not survive a reload.
  }
}

/** Load the saved run, or null when there is none or it is broken. */
export function loadPlaygroundRun(): PlaygroundRunData | null {
  if (typeof window === "undefined") return null;
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  return parsePlaygroundRun(parsed);
}

/** Drop the saved run, so the next load starts fresh. Never throws. */
export function clearPlaygroundRun(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to do: the key is already unreachable.
  }
}

/** The storage key, exposed so tests can seed or inspect it directly. */
export function playgroundRunStorageKey(): string {
  return STORAGE_KEY;
}
