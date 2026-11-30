import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { usePlaygroundStore } from "@/store/playground-store";
import { PlaygroundLoop } from "@/components/playground/PlaygroundLoop";
import {
  playgroundRunStorageKey,
  savePlaygroundRun,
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

afterEach(cleanup);

describe("PlaygroundLoop run continuity", () => {
  it("restores a saved run on mount instead of starting over", () => {
    // A run that started on /playground, saved when the page went
    // away — the shape a full load leaves behind.
    store().play();
    advanceSeconds(10);
    store().pause();
    const savedTimeSec = store().engine.state.timeSec;
    expect(savedTimeSec).toBe(10);
    const savedSnapshots = store().simHistory.snapshots.length;
    const savedTraces = store().engine.traces.length;
    expect(savedSnapshots).toBeGreaterThan(10);
    expect(savedTraces).toBeGreaterThan(0);
    savePlaygroundRun(store());

    // A fresh load: the store is back at t=0.
    store().reset();
    expect(store().engine.state.timeSec).toBe(0);

    // Mounting the loop — the layout on every Playground view —
    // brings the run back.
    render(<PlaygroundLoop />);
    expect(store().engine.state.timeSec).toBe(savedTimeSec);
    expect(store().simHistory.snapshots.length).toBe(savedSnapshots);
    expect(store().engine.traces.length).toBe(savedTraces);
    // A paused run stays paused: restoring must not autoplay it.
    expect(store().playing).toBe(false);
  });

  it("a remount does not rewind a live run to the saved copy", () => {
    store().play();
    advanceSeconds(10);
    store().pause();
    savePlaygroundRun(store());

    store().reset();
    const { unmount } = render(<PlaygroundLoop />);
    expect(store().engine.state.timeSec).toBe(10);

    // The run moves on from the restored moment.
    store().play();
    advanceSeconds(2);
    const liveTimeSec = store().engine.state.timeSec;
    expect(liveTimeSec).toBe(12);
    store().pause();

    // Leaving the route and coming back remounts the loop. The
    // saved copy is older than the live run now, and must not win.
    unmount();
    render(<PlaygroundLoop />);
    expect(store().engine.state.timeSec).toBe(liveTimeSec);
    // Returning to the route autoplays, as it did before: the
    // mount effect starts a live run that has nothing saved to
    // restore. The point here is the clock did not rewind.
    expect(store().playing).toBe(true);
  });

  it("with nothing saved, mounting the loop still autoplays a fresh run", () => {
    expect(window.sessionStorage.getItem(playgroundRunStorageKey())).toBeNull();
    render(<PlaygroundLoop />);
    expect(store().playing).toBe(true);
    expect(store().engine.state.timeSec).toBe(0);
  });
});
