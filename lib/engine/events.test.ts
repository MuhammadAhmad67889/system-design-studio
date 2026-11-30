import { describe, expect, it } from 'vitest';
import {
  SIM_EVENT_TYPES,
  compareEvents,
  describeEvent,
  sortEvents,
  type SimEvent,
} from '@/lib/engine/events';

function event(overrides: Partial<SimEvent>): SimEvent {
  return {
    id: 0,
    timeSec: 0,
    type: 'RequestCreated',
    sourceId: 'users',
    payload: {},
    ...overrides,
  };
}

describe('SIM_EVENT_TYPES', () => {
  it('covers the full §6.3 taxonomy plus the step-2c behaviours and step-2d failure/recovery and the phase-4 duplication event: all 32 types, no duplicates', () => {
    expect(SIM_EVENT_TYPES).toHaveLength(32);
    expect(new Set(SIM_EVENT_TYPES).size).toBe(32);
    for (const type of [
      'RequestCreated',
      'RequestReceived',
      'RequestRouted',
      'CacheHit',
      'CacheMiss',
      'CacheEvicted',
      'CacheInvalidated',
      'CacheFailed',
      'DatabaseRead',
      'DatabaseWrite',
      'ConnectionQueued',
      'ConnectionRejected',
      'MessagePublished',
      'MessageConsumed',
      'MessageRetried',
      'MessageDeadLettered',
      'BackpressureApplied',
      'RequestCompleted',
      'RequestFailed',
      'NodeOverloaded',
      'NodeRecovered',
      'ServerAdded',
      'ServerRemoved',
      'ReplicationStarted',
      'ReplicationCompleted',
      'NetworkPartitionStarted',
      'NetworkPartitionEnded',
      'FailureInjected',
      'FailureHealed',
      'ReplicaPromoted',
      'ServerPending',
    ] as const) {
      expect(SIM_EVENT_TYPES).toContain(type);
    }
  });
});

describe('causal ordering', () => {
  it('orders by simulation time first, then by emission order', () => {
    const later = event({ id: 0, timeSec: 5, type: 'RequestCreated' });
    const earlier = event({ id: 1, timeSec: 1, type: 'RequestCompleted' });
    const sameTimeFirst = event({ id: 2, timeSec: 2, type: 'CacheHit' });
    const sameTimeSecond = event({ id: 3, timeSec: 2, type: 'CacheMiss' });
    expect(
      sortEvents([later, sameTimeSecond, earlier, sameTimeFirst]).map((item) => item.id),
    ).toEqual([1, 2, 3, 0]);
    expect(compareEvents(earlier, later)).toBeLessThan(0);
    expect(compareEvents(sameTimeFirst, sameTimeSecond)).toBeLessThan(0);
  });

  it('does not mutate the array it sorts', () => {
    const input = [event({ id: 1, timeSec: 2 }), event({ id: 0, timeSec: 1 })];
    const sorted = sortEvents(input);
    expect(input[0]?.id).toBe(1);
    expect(sorted[0]?.id).toBe(0);
  });
});

describe('describeEvent', () => {
  it('names queue-full drops the way the timeline did', () => {
    expect(
      describeEvent(
        event({
          type: 'RequestFailed',
          sourceId: 'queue',
          payload: { count: 12, reason: 'queue-full' },
        }),
      ),
    ).toBe('Queue full — requests are being dropped');
  });

  it('names autoscaling events with the new server count', () => {
    expect(
      describeEvent(
        event({ type: 'ServerAdded', sourceId: 'servers', payload: { serverCount: 3 } }),
      ),
    ).toBe('Scaled out to 3 servers (autoscaling)');
    expect(
      describeEvent(
        event({ type: 'ServerRemoved', sourceId: 'servers', payload: { serverCount: 2 } }),
      ),
    ).toBe('Scaled in to 2 servers (autoscaling)');
  });

  it('includes batch counts for flow events', () => {
    expect(
      describeEvent(
        event({ type: 'CacheHit', sourceId: 'cache', payload: { count: 40 } }),
      ),
    ).toBe('40 cache hits');
  });
});
