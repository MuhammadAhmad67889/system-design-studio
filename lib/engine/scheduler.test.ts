import { describe, expect, it } from 'vitest';
import {
  FIXED_STEP_SEC,
  createScheduler,
  schedulerAdvance,
} from '@/lib/engine/scheduler';

describe('schedulerAdvance', () => {
  it('turns wall time into whole fixed steps', () => {
    const { scheduler, steps } = schedulerAdvance(createScheduler(), 1, 1);
    expect(steps).toBe(20);
    expect(scheduler.simTimeSec).toBe(1);
    expect(scheduler.accumulatorSec).toBe(0);
  });

  it('multiplies simulated time by the speed, not the step size', () => {
    const { scheduler, steps } = schedulerAdvance(createScheduler(), 1, 2);
    expect(steps).toBe(40);
    expect(scheduler.simTimeSec).toBe(2);
  });

  it('carries a sub-step remainder into the next call', () => {
    let scheduler = createScheduler();
    const first = schedulerAdvance(scheduler, 0.03, 1);
    expect(first.steps).toBe(0);
    expect(first.scheduler.accumulatorSec).toBeCloseTo(0.03);
    scheduler = first.scheduler;
    const second = schedulerAdvance(scheduler, 0.03, 1);
    expect(second.steps).toBe(1);
    expect(second.scheduler.simTimeSec).toBe(FIXED_STEP_SEC);
    expect(second.scheduler.accumulatorSec).toBeCloseTo(0.01);
  });

  it('gives the same simulated time whatever the frame sizes were', () => {
    // One second of wall time in uneven frames...
    let uneven = createScheduler();
    let unevenSteps = 0;
    for (const frame of [0.13, 0.07, 0.25, 0.11, 0.09, 0.2, 0.15]) {
      const result = schedulerAdvance(uneven, frame, 1);
      uneven = result.scheduler;
      unevenSteps += result.steps;
    }
    // ...matches one second in a single call, and one second at 60fps.
    const single = schedulerAdvance(createScheduler(), 1, 1);
    let frames = createScheduler();
    let frameSteps = 0;
    for (let i = 0; i < 60; i += 1) {
      const result = schedulerAdvance(frames, 1 / 60, 1);
      frames = result.scheduler;
      frameSteps += result.steps;
    }
    expect(unevenSteps).toBe(single.steps);
    expect(uneven.simTimeSec).toBe(single.scheduler.simTimeSec);
    expect(frameSteps).toBe(single.steps);
  });

  it('advances nothing for zero, negative, or non-finite wall time', () => {
    for (const wall of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const { steps, scheduler } = schedulerAdvance(createScheduler(), wall, 1);
      expect(steps).toBe(0);
      expect(scheduler.simTimeSec).toBe(0);
    }
  });

  it('treats a bad speed as 1x', () => {
    const { steps } = schedulerAdvance(createScheduler(), 1, 0);
    expect(steps).toBe(20);
  });

  it('keeps simulated time exact over many steps', () => {
    let scheduler = createScheduler();
    for (let i = 0; i < 100; i += 1) {
      scheduler = schedulerAdvance(scheduler, 0.1, 1).scheduler;
    }
    expect(scheduler.simTimeSec).toBe(10);
  });
});
