"use client";

/*
 * PlaygroundLoop owns the simulation's tick loop for every page
 * under /playground — the Playground itself, the observability
 * view, and the tracing view — so the run keeps advancing while
 * the learner looks at another view of it.
 *
 * Each frame hands the real elapsed time (capped at 0.25s so a
 * backgrounded tab cannot jump the simulation forward) to the
 * store, whose scheduler turns it into fixed simulation steps at
 * the playback speed. When the user prefers reduced motion the
 * run starts paused and only the Step button moves it forward.
 *
 * The loop also owns the run's survival across full page loads.
 * The store lives in memory, so a refresh — or a navigation the
 * browser loads fresh instead of routing client-side — used to
 * restart the run from t=0. The loop saves the run to
 * sessionStorage while it advances and flushes once more when the
 * page is hidden or unloaded, and on mount it restores a saved
 * run into a store that is still fresh. A restored run keeps its
 * own playing/paused state; only a store with nothing in it yet
 * is ever restored into, so restoring can never rewind a live run.
 */

import { useEffect } from "react";
import { usePlaygroundStore } from "@/store/playground-store";
import {
  isFreshPlaygroundRun,
  loadPlaygroundRun,
  savePlaygroundRun,
} from "@/lib/playground-persistence";

/** Longest real time one animation frame may advance the model. */
const MAX_FRAME_DT_SEC = 0.25;

/** How often the live run is saved while it advances, in milliseconds. */
const SAVE_INTERVAL_MS = 1000;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function PlaygroundLoop() {
  const playing = usePlaygroundStore((state) => state.playing);

  // On mount: a saved run comes back when the store is still
  // fresh, and keeps its own playing/paused state — except the
  // reduced-motion preference always wins, so a restored playing
  // run starts paused for those readers. With nothing saved, the
  // run autoplays as before (unless reduced motion is preferred).
  useEffect(() => {
    const store = usePlaygroundStore.getState();
    const saved = isFreshPlaygroundRun(store) ? loadPlaygroundRun() : null;
    if (saved !== null) {
      store.restoreRun(saved);
      if (prefersReducedMotion()) {
        usePlaygroundStore.getState().pause();
      }
      return;
    }
    if (!prefersReducedMotion()) {
      store.play();
    }
  }, []);

  // Tick loop: real elapsed time per frame, capped so a
  // backgrounded tab cannot jump the simulation forward. The
  // scheduler turns that wall time into fixed simulation steps and
  // applies the playback speed — this loop never scales time itself.
  // The store is read fresh each frame so the loop never goes stale.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const store = usePlaygroundStore.getState();
      const dt = Math.min((now - last) / 1000, MAX_FRAME_DT_SEC);
      last = now;
      store.advance(dt);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  // Save the run while this view is open: at most once a second
  // while it advances, and once more whenever the page is hidden,
  // unloaded, or this loop unmounts — the exact moments a
  // navigation or refresh needs the saved copy to be current.
  // The saved run is large (hundreds of kilobytes once the
  // recorded history grows), so the interval skips a save when
  // neither the clock nor the timeline has moved since the last
  // one — a paused or stopped run is not re-serialized every
  // second. The hide/unload flushes always save: they are what
  // carries a settings change made while paused.
  useEffect(() => {
    let lastSavedTimeSec = -1;
    let lastSavedEventId = -1;
    const saveIfAdvanced = () => {
      const state = usePlaygroundStore.getState();
      const timeSec = state.engine.state.timeSec;
      if (
        timeSec === lastSavedTimeSec &&
        state.nextEventId === lastSavedEventId
      ) {
        return;
      }
      lastSavedTimeSec = timeSec;
      lastSavedEventId = state.nextEventId;
      savePlaygroundRun(state);
    };
    const flush = () => {
      savePlaygroundRun(usePlaygroundStore.getState());
    };
    const onVisibilityChange = () => {
      if (document.hidden) flush();
    };
    const timer = window.setInterval(saveIfAdvanced, SAVE_INTERVAL_MS);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      flush();
    };
  }, []);

  return null;
}
