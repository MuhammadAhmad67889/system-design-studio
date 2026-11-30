/*
 * Playground deep-link tests (Phase 6): ?scenario= opens the
 * Playground with that scenario active, and anything the model does
 * not know is ignored instead of crashing the page.
 */

import { describe, expect, it } from 'vitest';
import { parsePlaygroundScenario } from '@/lib/playground-deep-link';

describe('parsePlaygroundScenario', () => {
  it('returns the scenario for each of the four lesson-linked scenarios', () => {
    for (const id of ['cache-miss', 'server-overload', 'replication-lag', 'queue-congestion']) {
      expect(
        parsePlaygroundScenario(new URLSearchParams(`scenario=${id}`)),
      ).toBe(id);
    }
  });

  it('accepts the other scenarios too', () => {
    for (const id of ['baseline', 'traffic-spike', 'db-failure', 'autoscaling', 'network-latency']) {
      expect(
        parsePlaygroundScenario(new URLSearchParams(`scenario=${id}`)),
      ).toBe(id);
    }
  });

  it('returns null when there is no scenario parameter', () => {
    expect(parsePlaygroundScenario(new URLSearchParams(''))).toBe(null);
  });

  it('returns null for an unknown scenario instead of crashing', () => {
    expect(
      parsePlaygroundScenario(new URLSearchParams('scenario=not-a-scenario')),
    ).toBe(null);
  });

  it('returns null for an empty scenario value', () => {
    expect(parsePlaygroundScenario(new URLSearchParams('scenario='))).toBe(null);
  });
});
