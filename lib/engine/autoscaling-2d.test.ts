import { describe, expect, it } from "vitest";
import {
  autoscaleStep,
  resolveAutoscaleConfig,
  SCALE_COOLDOWN_SEC,
  SCALE_IN_SUSTAIN_SEC,
  SCALE_IN_UTILIZATION,
  SCALE_OUT_SUSTAIN_SEC,
  SCALE_OUT_UTILIZATION,
  SCALE_UP_DELAY_SEC,
  type AutoscaleConfig,
  type AutoscaleState,
} from "@/lib/engine/autoscaling";

const CONFIG: AutoscaleConfig = {
  enabled: true,
  minServers: 1,
  maxServers: 6,
  cooldownSec: 30,
};

function state(overrides: Partial<AutoscaleState> = {}): AutoscaleState {
  return {
    serverCount: 2,
    timeAboveThresholdSec: 0,
    timeBelowThresholdSec: 0,
    timeSinceScaleSec: 30,
    pendingServers: 0,
    pendingReadyInSec: 0,
    ...overrides,
  };
}

/** Step the policy for `seconds` at a fixed utilization, 1s at a time. */
function runFor(
  initial: AutoscaleState,
  utilization: number,
  seconds: number,
  config: AutoscaleConfig = CONFIG,
): AutoscaleState {
  let current = initial;
  for (let i = 0; i < seconds; i += 1) {
    current = autoscaleStep(current, config, utilization, 1).state;
  }
  return current;
}

describe("resolveAutoscaleConfig", () => {
  it("fills the defaults that preserve the original policy exactly", () => {
    const resolved = resolveAutoscaleConfig(CONFIG);
    expect(resolved.scaleOutThreshold).toBe(SCALE_OUT_UTILIZATION);
    expect(resolved.scaleOutSustainSec).toBe(SCALE_OUT_SUSTAIN_SEC);
    expect(resolved.scaleInThreshold).toBe(SCALE_IN_UTILIZATION);
    expect(resolved.scaleInSustainSec).toBe(SCALE_IN_SUSTAIN_SEC);
    expect(resolved.scaleUpDelaySec).toBe(SCALE_UP_DELAY_SEC);
    expect(resolved.cooldownSec).toBe(SCALE_COOLDOWN_SEC);
  });
});

describe("configurable thresholds", () => {
  it("a lower scale-out threshold scales out sooner", () => {
    // Utilization 0.6 is below the default 0.8 line: nothing happens.
    expect(runFor(state(), 0.6, 30).serverCount).toBe(2);
    // With the line at 0.5, the same load scales out after 10s.
    const low = { ...CONFIG, scaleOutThreshold: 0.5 };
    expect(runFor(state(), 0.6, 9, low).serverCount).toBe(2);
    expect(runFor(state(), 0.6, 10, low).serverCount).toBe(3);
  });

  it("a shorter scale-out sustain time scales out sooner", () => {
    const fast = { ...CONFIG, scaleOutSustainSec: 3 };
    expect(runFor(state(), 2.5, 2, fast).serverCount).toBe(2);
    expect(runFor(state(), 2.5, 3, fast).serverCount).toBe(3);
  });

  it("a higher scale-in threshold scales in sooner", () => {
    // Utilization 0.5 is above the default 0.3 line: nothing happens.
    expect(runFor(state({ serverCount: 4 }), 0.5, 60).serverCount).toBe(4);
    const high = { ...CONFIG, scaleInThreshold: 0.6 };
    expect(runFor(state({ serverCount: 4 }), 0.5, 29, high).serverCount).toBe(4);
    expect(runFor(state({ serverCount: 4 }), 0.5, 30, high).serverCount).toBe(3);
  });

  it("a shorter scale-in sustain time scales in sooner", () => {
    const fast = { ...CONFIG, scaleInSustainSec: 5 };
    expect(runFor(state({ serverCount: 4 }), 0.125, 5, fast).serverCount).toBe(3);
  });
});

describe("configurable cooldown and bounds", () => {
  it("a longer cooldown delays the next scale event", () => {
    const slow = { ...CONFIG, cooldownSec: 60 };
    // The cooldown starts elapsed, so the first scale waits only
    // for the sustain time.
    let current = runFor(state({ timeSinceScaleSec: 60 }), 2.5, 10, slow);
    expect(current.serverCount).toBe(3);
    current = runFor(current, 2.5, 59, slow);
    expect(current.serverCount).toBe(3);
    current = autoscaleStep(current, slow, 2.5, 1).state;
    expect(current.serverCount).toBe(4);
  });

  it("a zero cooldown lets the next scale event follow the sustain time alone", () => {
    const instant = { ...CONFIG, cooldownSec: 0 };
    // First scale at 10s, second at 20s: only the 10s sustain stands between them.
    const current = runFor(state(), 2.5, 20, instant);
    expect(current.serverCount).toBe(4);
  });

  it("the maximum bounds the server count", () => {
    const capped = { ...CONFIG, maxServers: 2 };
    expect(runFor(state(), 2.5, 60, capped).serverCount).toBe(2);
  });

  it("the minimum bounds the server count", () => {
    const floored = { ...CONFIG, minServers: 3 };
    expect(runFor(state({ serverCount: 4 }), 0.125, 60, floored).serverCount).toBe(3);
  });
});

describe("scale-up delay", () => {
  it("holds the new server back until the delay elapses, then serves", () => {
    const delayed = { ...CONFIG, scaleUpDelaySec: 5 };
    const after10 = runFor(state(), 2.5, 10, delayed);
    expect(after10.serverCount).toBe(2);
    expect(after10.pendingServers).toBe(1);
    expect(after10.pendingReadyInSec).toBe(5);
    const after14 = runFor(after10, 2.5, 4, delayed);
    expect(after14.serverCount).toBe(2);
    expect(after14.pendingServers).toBe(1);
    const after15 = autoscaleStep(after14, delayed, 2.5, 1);
    expect(after15.decision).toEqual({ kind: "scale-out", serverCount: 3 });
    expect(after15.state.serverCount).toBe(3);
    expect(after15.state.pendingServers).toBe(0);
  });

  it("announces the pending server when the decision is made", () => {
    const delayed = { ...CONFIG, scaleUpDelaySec: 5 };
    const after9 = runFor(state(), 2.5, 9, delayed);
    const decision = autoscaleStep(after9, delayed, 2.5, 1);
    expect(decision.decision).toEqual({
      kind: "scale-out-pending",
      serverCount: 2,
      readyInSec: 5,
    });
  });

  it("with no delay the server joins at once, as before", () => {
    const after10 = runFor(state(), 2.5, 10);
    expect(after10.serverCount).toBe(3);
    expect(after10.pendingServers).toBe(0);
  });
});
