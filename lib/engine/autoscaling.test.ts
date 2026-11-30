import { describe, expect, it } from 'vitest';
import {
  autoscaleStep,
  serverUtilization,
  type AutoscaleConfig,
  type AutoscaleState,
} from '@/lib/engine/autoscaling';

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

describe('serverUtilization', () => {
  it('is arrivals per server times service time', () => {
    expect(serverUtilization(500, 2, 100)).toBeCloseTo(2.5);
    expect(serverUtilization(100, 2, 100)).toBeCloseTo(0.5);
  });

  it('is 0 with no servers or no capacity', () => {
    expect(serverUtilization(500, 0, 100)).toBe(0);
    expect(serverUtilization(500, 2, 0)).toBe(0);
  });
});

describe('autoscaleStep', () => {
  it('scales out after 10 sustained seconds above 0.8, one server', () => {
    const after9 = runFor(state(), 2.5, 9);
    expect(after9.serverCount).toBe(2);
    const after10 = autoscaleStep(after9, CONFIG, 2.5, 1);
    expect(after10.decision).toEqual({ kind: 'scale-out', serverCount: 3 });
    expect(after10.state.serverCount).toBe(3);
    // The decision resets the clocks and the cooldown.
    expect(after10.state.timeAboveThresholdSec).toBe(0);
    expect(after10.state.timeSinceScaleSec).toBe(0);
  });

  it('scales in after 30 sustained seconds below 0.3', () => {
    const after29 = runFor(state({ serverCount: 4 }), 0.125, 29);
    expect(after29.serverCount).toBe(4);
    const after30 = autoscaleStep(after29, CONFIG, 0.125, 1);
    expect(after30.decision).toEqual({ kind: 'scale-in', serverCount: 3 });
  });

  it('never scales twice within one cooldown', () => {
    let current = runFor(state(), 2.5, 10);
    expect(current.serverCount).toBe(3);
    // Still overloaded, but the cooldown has just restarted.
    current = runFor(current, 2.5, 29);
    expect(current.serverCount).toBe(3);
    current = autoscaleStep(current, CONFIG, 2.5, 1).state;
    expect(current.serverCount).toBe(4);
  });

  it('never scales past the min/max bounds', () => {
    const atMax = runFor(state({ serverCount: 6 }), 2.5, 60);
    expect(atMax.serverCount).toBe(6);
    const atMin = runFor(state({ serverCount: 1 }), 0.1, 60);
    expect(atMin.serverCount).toBe(1);
  });

  it('resets the sustained clocks when utilization drifts to the middle', () => {
    let current = runFor(state(), 2.5, 5);
    expect(current.timeAboveThresholdSec).toBe(5);
    current = autoscaleStep(current, CONFIG, 0.5, 1).state;
    expect(current.timeAboveThresholdSec).toBe(0);
    expect(current.timeBelowThresholdSec).toBe(0);
  });

  it('does nothing while disabled', () => {
    const after = runFor(state(), 2.5, 60, { ...CONFIG, enabled: false });
    expect(after.serverCount).toBe(2);
  });

  it('does not mutate the state it is given', () => {
    const initial = state();
    const frozen = Object.freeze({ ...initial });
    const result = autoscaleStep(frozen, CONFIG, 2.5, 1);
    expect(result.state).not.toBe(frozen);
    expect(frozen.serverCount).toBe(2);
  });
});
