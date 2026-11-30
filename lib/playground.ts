/*
 * Deterministic simulation model for the Playground.
 *
 * The model itself now lives in `lib/engine`: the topology in
 * `topology.ts`, the scenario scripts and metric derivation in
 * `model.ts`, and the event-driven tick in `runtime.ts`. This file
 * keeps the names the Playground UI, the store, and the tests
 * already use — `tick`, `deriveMetrics`, `createInitialState`,
 * `SCENARIOS`, `DEFAULT_PARAMS` — working on top of the engine, so
 * nothing that reads the model has to change for the engine split.
 *
 * `tick` runs the engine in fixed steps (plus a remainder step for
 * any leftover time), so a caller passing dt=1 gets the same
 * behaviour as twenty 0.05s engine steps. The live page does not
 * call this directly any more: the store advances the engine
 * through the scheduler, which owns simulation time.
 *
 * Every number this model produces is an educational estimate from
 * these simple rules, not a benchmark of a real system.
 */

import { FIXED_STEP_SEC } from "@/lib/engine/scheduler";
import { engineAdvance, engineFromState, engineSnapshot } from "@/lib/engine/runtime";
import {
  SCENARIOS,
  DEFAULT_PARAMS,
  MAX_QUEUE,
  createInitialState,
  deriveMetrics,
  type PlaygroundMetrics,
  type PlaygroundParams,
  type PlaygroundState,
  type ScenarioDef,
  type ScenarioId,
} from "@/lib/engine/model";

export {
  SCENARIOS,
  DEFAULT_PARAMS,
  MAX_QUEUE,
  createInitialState,
  deriveMetrics,
};
export type {
  PlaygroundMetrics,
  PlaygroundParams,
  PlaygroundState,
  ScenarioDef,
  ScenarioId,
};

/**
 * One model step, kept for existing callers. Builds an engine from
 * the given state, runs it for dtSec, and returns the aggregate
 * snapshot. Pure, like before: same inputs, same trace.
 */
export function tick(
  state: PlaygroundState,
  params: PlaygroundParams,
  scenario: ScenarioId,
  dtSec: number,
): PlaygroundState {
  if (!Number.isFinite(dtSec) || dtSec <= 0) return state;
  const engine = engineFromState(state, params, scenario);
  const advanced = engineAdvance(engine, dtSec, FIXED_STEP_SEC);
  return engineSnapshot(advanced);
}
