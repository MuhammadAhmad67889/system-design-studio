import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePlaygroundStore } from "@/store/playground-store";
import {
  isFreshPlaygroundRun,
  loadPlaygroundRun,
  parsePlaygroundRun,
  playgroundRunStorageKey,
  savePlaygroundRun,
  serializePlaygroundRun,
} from "@/lib/playground-persistence";

function store() {
  return usePlaygroundStore.getState();
}

/** Advance the store by `seconds` of wall time at speed 1. */
function advanceSeconds(seconds: number): void {
  for (let i = 0; i < seconds; i += 1) {
    store().advance(1);
  }
}

beforeEach(() => {
  store().setScenario("baseline");
  store().setMaxDurationSec(300);
  store().reset();
  window.sessionStorage.removeItem(playgroundRunStorageKey());
});

describe("playground run persistence", () => {
  it("a fresh store counts as fresh, and a run that advanced does not", () => {
    expect(isFreshPlaygroundRun(store())).toBe(true);
    store().play();
    advanceSeconds(2);
    expect(isFreshPlaygroundRun(store())).toBe(false);
  });

  it("round-trips a run: time, snapshots, traces, scenario, settings, and failures survive", () => {
    store().setScenario("db-failure");
    store().setSpeed(2);
    store().play();
    advanceSeconds(10);
    store().injectFailure("db", "crash");
    advanceSeconds(5);
    const before = store();
    expect(before.engine.state.timeSec).toBeGreaterThan(10);
    expect(before.engine.traces.length).toBeGreaterThan(0);
    expect(before.engine.failures.length).toBe(1);

    const json = serializePlaygroundRun(before);
    expect(json).not.toBeNull();
    const restored = parsePlaygroundRun(JSON.parse(json!));
    expect(restored).not.toBeNull();
    expect(restored!.engine.state.timeSec).toBe(before.engine.state.timeSec);
    expect(restored!.scenario).toBe("db-failure");
    expect(restored!.speed).toBe(2);
    expect(restored!.simHistory.snapshots.length).toBe(
      before.simHistory.snapshots.length,
    );
    expect(restored!.engine.traces.length).toBe(before.engine.traces.length);
    expect(restored!.engine.traces[0]!.traceId).toBe(
      before.engine.traces[0]!.traceId,
    );
    expect(restored!.engine.failures.length).toBe(1);
    expect(restored!.engine.failures[0]!.kind).toBe("crash");
    expect(restored!.history.length).toBe(before.history.length);
    expect(restored!.events.length).toBe(before.events.length);
    expect(restored!.params.offeredRps).toBe(before.params.offeredRps);
  });

  it("restoreRun applies a saved run to a fresh store", () => {
    store().play();
    advanceSeconds(10);
    const json = serializePlaygroundRun(store());
    const saved = parsePlaygroundRun(JSON.parse(json!))!;
    store().reset();
    expect(store().engine.state.timeSec).toBe(0);
    store().restoreRun(saved);
    expect(store().engine.state.timeSec).toBeGreaterThan(10);
    expect(store().simHistory.snapshots.length).toBeGreaterThan(10);
    expect(store().engine.traces.length).toBeGreaterThan(0);
  });

  it("save and load round-trip through sessionStorage", () => {
    store().play();
    advanceSeconds(6);
    savePlaygroundRun(store());
    const loaded = loadPlaygroundRun();
    expect(loaded).not.toBeNull();
    expect(loaded!.engine.state.timeSec).toBe(
      store().engine.state.timeSec,
    );
    expect(loaded!.simHistory.snapshots.length).toBe(
      store().simHistory.snapshots.length,
    );
  });

  it("load returns null when nothing was saved", () => {
    expect(loadPlaygroundRun()).toBeNull();
  });

  it("a corrupt saved document loads nothing, so the run starts fresh", () => {
    const bad = [
      "not json at all",
      JSON.stringify({ version: 99 }),
      JSON.stringify({ version: 1, scenario: "no-such-scenario" }),
      JSON.stringify({ version: 1, scenario: "baseline" }),
      JSON.stringify({
        version: 1,
        scenario: "baseline",
        engine: { state: { timeSec: "soon" } },
      }),
      JSON.stringify({
        version: 1,
        scenario: "baseline",
        engine: { state: { timeSec: 5 }, nodes: {}, traces: [] },
      }),
    ];
    for (const text of bad) {
      window.sessionStorage.setItem(playgroundRunStorageKey(), text);
      expect(loadPlaygroundRun()).toBeNull();
    }
  });

  it("a bad setting falls back to its default instead of rejecting the run", () => {
    store().play();
    advanceSeconds(3);
    const saved = JSON.parse(serializePlaygroundRun(store())!);
    saved.speed = "fast";
    saved.maxDurationSec = -5;
    const restored = parsePlaygroundRun(saved);
    expect(restored).not.toBeNull();
    expect(restored!.speed).toBe(1);
    expect(restored!.maxDurationSec).toBe(30);
    expect(restored!.engine.state.timeSec).toBeGreaterThan(0);
  });

  it("a save that throws (full or blocked storage) never throws to the caller", () => {
    store().play();
    advanceSeconds(3);
    const spy = vi
      .spyOn(window.sessionStorage, "setItem")
      .mockImplementation(() => {
        throw new Error("QuotaExceededError");
      });
    try {
      expect(() => savePlaygroundRun(store())).not.toThrow();
    } finally {
      spy.mockRestore();
    }
  });

  it("a load that throws (blocked storage) returns null instead of crashing", () => {
    const spy = vi
      .spyOn(window.sessionStorage, "getItem")
      .mockImplementation(() => {
        throw new Error("denied");
      });
    try {
      expect(loadPlaygroundRun()).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});
