import { beforeEach, describe, expect, it } from "vitest";
import { usePlaygroundStore } from "@/store/playground-store";
import { deriveMetrics } from "@/lib/playground";
import {
  createHistory,
  recordEvents,
} from "@/lib/engine/history";
import { DEFAULT_PARAMS } from "@/lib/engine/model";
import type { SimEvent } from "@/lib/engine/events";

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
});

describe("Stop", () => {
  it("ends the run, freezes the state, and keeps the history", () => {
    store().play();
    advanceSeconds(3);
    const timeBefore = store().modelState.timeSec;
    expect(timeBefore).toBeGreaterThanOrEqual(3);
    const snapshotCount = store().simHistory.snapshots.length;
    const eventCount = store().events.length;
    store().stop();
    expect(store().playing).toBe(false);
    expect(store().stopped).toBe(true);
    expect(store().stoppedReason).toContain("Stopped at");
    advanceSeconds(5);
    expect(store().modelState.timeSec).toBe(timeBefore);
    expect(store().simHistory.snapshots.length).toBe(snapshotCount);
    expect(store().events.length).toBeGreaterThanOrEqual(eventCount);
    expect(
      store().events.some((event) => event.message.includes("Simulation stopped")),
    ).toBe(true);
    // Play does not resume a stopped run; only Reset starts a new one.
    store().play();
    expect(store().playing).toBe(false);
    store().reset();
    expect(store().stopped).toBe(false);
    expect(store().modelState.timeSec).toBe(0);
  });
});

describe("duration cap", () => {
  it("stops the run at the cap with a plain message", () => {
    store().setMaxDurationSec(30);
    store().play();
    advanceSeconds(40);
    expect(store().stopped).toBe(true);
    expect(store().playing).toBe(false);
    expect(store().modelState.timeSec).toBeGreaterThanOrEqual(30);
    expect(store().modelState.timeSec).toBeLessThan(31);
    expect(store().stoppedReason).toContain("30s");
    expect(
      store().events.some((event) =>
        event.message.includes("maximum run length of 30s"),
      ),
    ).toBe(true);
    // Further advances do nothing.
    const timeSec = store().modelState.timeSec;
    advanceSeconds(5);
    expect(store().modelState.timeSec).toBe(timeSec);
  });
});

describe("network-latency window through the store", () => {
  it("raises latency from 10 to 30 seconds, then returns to baseline", () => {
    store().setScenario("network-latency");
    store().play();
    let latencyAt15 = 0;
    let latencyAt40 = 0;
    for (let i = 0; i < 45; i += 1) {
      store().advance(1);
      const state = store();
      const latency = deriveMetrics(state.modelState, state.params).latencyMs;
      if (state.modelState.timeSec >= 15 && latencyAt15 === 0) {
        latencyAt15 = latency;
      }
      if (state.modelState.timeSec >= 40) {
        latencyAt40 = latency;
      }
    }
    expect(latencyAt15).toBeGreaterThan(200);
    expect(latencyAt40).toBeLessThan(60);
  });
});

describe("autoscaling configurability through the store", () => {
  it("a lower scale-out threshold scales out sooner", () => {
    store().setParam("offeredRps", 120);
    store().setParam("autoscalingEnabled", true);
    store().setParam("scaleOutThreshold", 0.5);
    store().play();
    advanceSeconds(12);
    expect(store().modelState.serverCount).toBe(3);
  });

  it("the default threshold does not scale out at the same load", () => {
    store().setParam("offeredRps", 120);
    store().setParam("autoscalingEnabled", true);
    store().play();
    advanceSeconds(12);
    expect(store().modelState.serverCount).toBe(2);
  });

  it("a scale-up delay holds the new server back, then it joins", () => {
    store().setScenario("autoscaling");
    store().setParam("scaleUpDelaySec", 5);
    store().play();
    advanceSeconds(12);
    expect(store().modelState.serverCount).toBe(2);
    expect(store().modelState.pendingServerCount).toBe(1);
    advanceSeconds(6);
    expect(store().modelState.serverCount).toBe(3);
    expect(store().modelState.pendingServerCount).toBe(0);
  });
});

describe("failure injection through the store", () => {
  it("a crash stops the pool, and a restart recovers it after the delay", () => {
    store().play();
    store().injectFailure("servers", "crash");
    expect(store().engine.failures).toHaveLength(1);
    advanceSeconds(2);
    const during = store();
    expect(deriveMetrics(during.modelState, during.params).servedRps).toBeLessThan(5);
    const failureId = store().engine.failures[0]?.id ?? -1;
    store().healFailure(failureId);
    expect(store().engine.failures[0]?.status).toBe("recovering");
    advanceSeconds(2);
    const restarting = store();
    expect(deriveMetrics(restarting.modelState, restarting.params).servedRps).toBeLessThan(5);
    advanceSeconds(5);
    const after = store();
    expect(store().engine.failures).toHaveLength(0);
    expect(deriveMetrics(after.modelState, after.params).servedRps).toBeGreaterThan(50);
  });

  it("promoting a replica after a database crash moves the primary role", () => {
    store().play();
    store().injectFailure("db", "crash");
    advanceSeconds(1);
    expect(store().modelState.dbFailed).toBe(true);
    store().promoteReplica();
    expect(store().engine.failures).toHaveLength(0);
    expect(store().engine.db.promotedReplica).toBe(0);
    advanceSeconds(1);
    expect(store().modelState.dbFailed).toBe(false);
    expect(
      store().events.some((event) => event.message.includes("promoted to primary")),
    ).toBe(true);
  });

  it("the same failure kind twice on one node is a no-op", () => {
    store().injectFailure("servers", "crash");
    store().injectFailure("servers", "crash");
    expect(store().engine.failures).toHaveLength(1);
  });
});

describe("history caps", () => {
  it("drops the oldest events past 10000 and says how many", () => {
    let history = createHistory("baseline", 1, DEFAULT_PARAMS);
    const events: SimEvent[] = Array.from({ length: 10001 }, (_, i) => ({
      id: i,
      timeSec: i,
      type: "RequestCreated",
      sourceId: "users",
      payload: { count: 1 },
    }));
    history = recordEvents(history, events);
    expect(history.events).toHaveLength(10000);
    expect(history.droppedEvents).toBe(1);
    expect(history.events[0]?.id).toBe(1);
  });
});
