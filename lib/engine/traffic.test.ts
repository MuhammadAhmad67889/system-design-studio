import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BURST_DURATION_SEC,
  DEFAULT_BURST_INTERVAL_SEC,
  DEFAULT_RAMP_SECONDS,
  profileForScenario,
  safeTrafficProfile,
  trafficAt,
  defaultTrafficProfile,
  trafficProfileLabel,
  type TrafficProfile,
} from '@/lib/engine/traffic';

function profile(overrides: Partial<TrafficProfile>): TrafficProfile {
  return { ...defaultTrafficProfile(100), ...overrides };
}

describe('trafficAt', () => {
  it('holds the base rate for a normal profile', () => {
    const load = trafficAt(profile({ kind: 'normal' }), 25);
    expect(load.offeredRps).toBe(100);
  });

  it('scales low to a quarter and high to double the base rate', () => {
    expect(trafficAt(profile({ kind: 'low' }), 0).offeredRps).toBe(25);
    expect(trafficAt(profile({ kind: 'high' }), 0).offeredRps).toBe(200);
  });

  it('spikes to the peak inside its window and returns to base outside it', () => {
    const spike = profile({
      kind: 'spike',
      peakRps: 400,
      windowStartSec: 10,
      windowEndSec: 30,
    });
    expect(trafficAt(spike, 5).offeredRps).toBe(100);
    expect(trafficAt(spike, 10).offeredRps).toBe(400);
    expect(trafficAt(spike, 29.9).offeredRps).toBe(400);
    expect(trafficAt(spike, 30).offeredRps).toBe(100);
  });

  it('holds the peak for a sustained profile', () => {
    const sustained = profile({ kind: 'sustained', peakRps: 500 });
    expect(trafficAt(sustained, 0).offeredRps).toBe(500);
    expect(trafficAt(sustained, 90).offeredRps).toBe(500);
  });

  it('declines from the base rate to a quarter of it over the ramp', () => {
    const decline = profile({ kind: 'decline', rampSeconds: 20 });
    expect(trafficAt(decline, 0).offeredRps).toBe(100);
    expect(trafficAt(decline, 10).offeredRps).toBeCloseTo(62.5);
    expect(trafficAt(decline, 20).offeredRps).toBe(25);
    expect(trafficAt(decline, 60).offeredRps).toBe(25);
  });

  it('bursts to the peak for part of each cycle and rests at base otherwise', () => {
    const burst = profile({
      kind: 'burst',
      peakRps: 400,
      burstIntervalSec: DEFAULT_BURST_INTERVAL_SEC,
      burstDurationSec: DEFAULT_BURST_DURATION_SEC,
    });
    expect(trafficAt(burst, 0.5).offeredRps).toBe(400);
    expect(trafficAt(burst, 2).offeredRps).toBe(100);
    expect(trafficAt(burst, 5.5).offeredRps).toBe(400);
  });

  it('ramps linearly from the base rate to the peak', () => {
    const ramp = profile({
      kind: 'ramp',
      peakRps: 300,
      rampSeconds: DEFAULT_RAMP_SECONDS,
    });
    expect(trafficAt(ramp, 0).offeredRps).toBe(100);
    expect(trafficAt(ramp, 10).offeredRps).toBe(200);
    expect(trafficAt(ramp, 20).offeredRps).toBe(300);
    expect(trafficAt(ramp, 60).offeredRps).toBe(300);
  });

  it('is deterministic for the random profile: same seed, same trace', () => {
    const random = profile({ kind: 'random', seed: 7 });
    const first = Array.from({ length: 120 }, (_, i) => trafficAt(random, i * 0.5).offeredRps);
    const second = Array.from({ length: 120 }, (_, i) => trafficAt(random, i * 0.5).offeredRps);
    expect(first).toEqual(second);
    // A different seed draws a different trace.
    const other = profile({ kind: 'random', seed: 8 });
    const third = Array.from({ length: 120 }, (_, i) => trafficAt(other, i * 0.5).offeredRps);
    expect(third).not.toEqual(first);
    // Every draw stays within half to one-and-a-half times the base rate.
    for (const value of first) {
      expect(value).toBeGreaterThanOrEqual(50);
      expect(value).toBeLessThanOrEqual(150);
    }
  });

  it('carries the read ratio, request size, and concurrent users through', () => {
    const load = trafficAt(
      profile({ readRatio: 0.5, requestSizeKb: 8, concurrentUsers: 40 }),
      0,
    );
    expect(load.readRatio).toBe(0.5);
    expect(load.requestSizeKb).toBe(8);
    expect(load.concurrentUsers).toBe(40);
  });
});

describe('profileForScenario', () => {
  it('keeps the spike scenario at four times base inside 10s–30s', () => {
    const spike = profileForScenario('traffic-spike', 100);
    expect(spike.kind).toBe('spike');
    expect(trafficAt(spike, 5).offeredRps).toBe(100);
    expect(trafficAt(spike, 15).offeredRps).toBe(400);
    expect(trafficAt(spike, 35).offeredRps).toBe(100);
  });

  it('keeps the overload scenarios sustained at their params rate', () => {
    expect(profileForScenario('server-overload', 500).kind).toBe('sustained');
    expect(trafficAt(profileForScenario('server-overload', 500), 50).offeredRps).toBe(500);
    expect(trafficAt(profileForScenario('autoscaling', 500), 50).offeredRps).toBe(500);
    expect(trafficAt(profileForScenario('queue-congestion', 250), 50).offeredRps).toBe(250);
  });

  it('keeps the failure scenarios at the normal rate', () => {
    for (const scenario of ['baseline', 'db-failure', 'cache-miss', 'replication-lag', 'network-latency'] as const) {
      expect(trafficAt(profileForScenario(scenario, 100), 15).offeredRps).toBe(100);
    }
  });
});

describe('safeTrafficProfile', () => {
  it('clamps impossible values instead of passing them on', () => {
    const safe = safeTrafficProfile(
      profile({ baseRps: -5, readRatio: 2, requestSizeKb: -1, concurrentUsers: -3 }),
    );
    expect(safe.baseRps).toBe(0);
    expect(safe.readRatio).toBe(1);
    expect(safe.requestSizeKb).toBe(0);
    expect(safe.concurrentUsers).toBe(0);
  });
});

describe('trafficProfileLabel', () => {
  it('names every kind', () => {
    expect(trafficProfileLabel('random')).toBe('Random');
    expect(trafficProfileLabel('sustained')).toBe('Sustained high');
  });
});
