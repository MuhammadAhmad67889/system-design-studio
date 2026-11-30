/*
 * Scheduler: owns simulation time separately from wall-clock time.
 *
 * The page's animation loop hands the scheduler real elapsed time
 * (however uneven the frames are); the scheduler turns it into a
 * whole number of fixed-size simulation steps. A slow frame never
 * jumps the model forward by a large step, and the same total
 * wall time always produces the same simulated time, whatever the
 * frame sizes were. Speed multiplies simulated time, not step size,
 * so the model itself never sees the speed.
 */

/** One simulation step, in seconds. Small enough that a manual Step at 0.5x speed is exactly one step. */
export const FIXED_STEP_SEC = 0.05;

export interface SchedulerState {
  /** Leftover simulated seconds not yet enough for a whole step. */
  accumulatorSec: number;
  /** Total simulated seconds handed out as steps so far. */
  simTimeSec: number;
}

export function createScheduler(): SchedulerState {
  return { accumulatorSec: 0, simTimeSec: 0 };
}

export interface SchedulerAdvance {
  scheduler: SchedulerState;
  /** Whole fixed steps to run now. */
  steps: number;
}

/**
 * Feed wall-clock seconds in; get whole fixed steps out. Negative
 * or zero wall time advances nothing, and a leftover smaller than
 * one step stays in the accumulator for the next call.
 */
export function schedulerAdvance(
  scheduler: SchedulerState,
  wallDtSec: number,
  speed: number,
): SchedulerAdvance {
  const safeWall = Number.isFinite(wallDtSec) && wallDtSec > 0 ? wallDtSec : 0;
  const safeSpeed = Number.isFinite(speed) && speed > 0 ? speed : 1;
  // Round first: a wall sum like 0.09999999999999999 is one float
  // step short of 0.1 and must still count as two fixed steps.
  const accumulatorSec =
    Math.round((scheduler.accumulatorSec + safeWall * safeSpeed) * 1e9) / 1e9;
  // Round the quotient too: 0.15 / 0.05 is 2.9999999999999996 in
  // float, and that must still count as three fixed steps.
  const steps = Math.floor(
    Math.round((accumulatorSec / FIXED_STEP_SEC) * 1e9) / 1e9,
  );
  const leftover = accumulatorSec - steps * FIXED_STEP_SEC;
  return {
    scheduler: {
      // Same rounding as the engine: repeated 0.05s steps must not
      // drift the simulated clock by float dust.
      accumulatorSec: Math.round(leftover * 1e9) / 1e9,
      simTimeSec: Math.round((scheduler.simTimeSec + steps * FIXED_STEP_SEC) * 1e9) / 1e9,
    },
    steps,
  };
}
