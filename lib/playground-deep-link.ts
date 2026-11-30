/*
 * Playground deep-links: a lesson links to /playground?scenario=<id>
 * and the Playground opens with that scenario active. Only the nine
 * scenario ids the model knows are accepted; anything else (a typo,
 * an old link) is ignored and the Playground keeps its current
 * scenario. Pure, so Vitest can test it without a router.
 */

import { SCENARIOS, type ScenarioId } from '@/lib/engine/model';

const KNOWN_SCENARIOS: ReadonlySet<string> = new Set(
  SCENARIOS.map((scenario) => scenario.id),
);

/** The scenario a query string asks for, or null when it asks for none it can have. */
export function parsePlaygroundScenario(search: URLSearchParams): ScenarioId | null {
  const raw = search.get('scenario');
  if (raw === null || raw.trim() === '') return null;
  if (!KNOWN_SCENARIOS.has(raw)) return null;
  return raw as ScenarioId;
}
