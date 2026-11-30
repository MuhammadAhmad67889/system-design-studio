/*
 * Extra calculator tests (Phase 6): each of the six tools computes
 * the right outputs on known inputs, and the shareable URLs
 * round-trip.
 */

import { describe, expect, it } from 'vitest';
import {
  availabilityTool,
  cacheSizingTool,
  concurrentUsersTool,
  databaseCapacityTool,
  extraTools,
  getExtraTool,
  latencyBudgetTool,
  replicationTool,
} from '@/lib/extra-calculators';
import {
  buildExtraToolSearch,
  parseExtraTool,
  parseExtraToolParams,
} from '@/lib/extra-calculator-url';

function valueOf(outputs: { label: string; value: number }[], label: string): number {
  const found = outputs.find((output) => output.label === label);
  if (!found) throw new Error(`missing output ${label}`);
  return found.value;
}

describe('extra calculator tools', () => {
  it('has six tools with fields and formulas', () => {
    expect(extraTools.map((tool) => tool.id)).toEqual([
      'concurrent-users',
      'database-capacity',
      'cache-sizing',
      'availability-downtime',
      'replication-requirements',
      'latency-budget',
    ]);
    for (const tool of extraTools) {
      expect(tool.fields.length).toBeGreaterThanOrEqual(1);
      for (const field of tool.fields) {
        expect(field.label.trim().length).toBeGreaterThan(0);
        expect(field.defaultValue.trim().length).toBeGreaterThan(0);
      }
      const outputs = tool.compute(
        Object.fromEntries(tool.fields.map((field) => [field.key, Number(field.defaultValue)])),
      );
      expect(outputs.length).toBeGreaterThanOrEqual(3);
      for (const output of outputs) {
        expect(output.formula.trim().length).toBeGreaterThan(0);
        expect(Number.isFinite(output.value)).toBe(true);
      }
    }
  });

  it('computes concurrent users: 100K DAU, 15-minute sessions, peak x3', () => {
    const outputs = concurrentUsersTool.compute({
      dailyActiveUsers: 100000,
      avgSessionMin: 15,
      peakMultiplier: 3,
    });
    // 100,000 x 15 / 1440 = 1041.67 average; x3 = 3125 peak.
    expect(valueOf(outputs, 'Average concurrent users')).toBeCloseTo(1041.67, 1);
    expect(valueOf(outputs, 'Peak concurrent users')).toBeCloseTo(3125, 0);
    expect(valueOf(outputs, 'New sessions per second')).toBeCloseTo(1.16, 1);
  });

  it('computes database capacity: 1M rows/day, 1 KB rows, 365 days, 50% indexes, x3 replicas', () => {
    const outputs = databaseCapacityTool.compute({
      rowsPerDay: 1000000,
      avgRowKb: 1,
      retentionDays: 365,
      indexOverheadPct: 50,
      replicationFactor: 3,
    });
    // Raw: 1M x 1 KB x 365 / 1024 / 1024 = 348.09 GB; with indexes x1.5 = 522.14; x3 = 1566.41.
    expect(valueOf(outputs, 'Raw data')).toBeCloseTo(348.09, 1);
    expect(valueOf(outputs, 'With indexes')).toBeCloseTo(522.14, 1);
    expect(valueOf(outputs, 'Total with replication')).toBeCloseTo(1566.41, 1);
    expect(valueOf(outputs, 'Daily growth')).toBeCloseTo(0.95, 1);
  });

  it('computes cache sizing: 100 GB dataset, 10% hot, 25% overhead, 1000 RPS, 90% hits', () => {
    const outputs = cacheSizingTool.compute({
      datasetGb: 100,
      hotSetPct: 10,
      overheadPct: 25,
      readRps: 1000,
      hitRatePct: 90,
    });
    expect(valueOf(outputs, 'Hot set size')).toBe(10);
    expect(valueOf(outputs, 'Cache memory needed')).toBe(12.5);
    expect(valueOf(outputs, 'Reads served from cache')).toBeCloseTo(900, 5);
    expect(valueOf(outputs, 'Reads reaching the database')).toBeCloseTo(100, 5);
  });

  it('computes availability downtime: 99.9% allows about 526 minutes a year', () => {
    const outputs = availabilityTool.compute({ availabilityPct: 99.9 });
    // (1 - 0.999) x 525,600 minutes a year = 525.6.
    expect(valueOf(outputs, 'Downtime per year')).toBeCloseTo(525.6, 0);
    expect(valueOf(outputs, 'Downtime per month')).toBeCloseTo(43.8, 0);
    expect(valueOf(outputs, 'Downtime per week')).toBeCloseTo(10.08, 1);
    expect(valueOf(outputs, 'Downtime per day')).toBeCloseTo(1.44, 1);
  });

  it('computes replication requirements: 5000 read RPS, 1000 RPS per replica', () => {
    const outputs = replicationTool.compute({
      readRps: 5000,
      writeRps: 500,
      replicaCapacityRps: 1000,
      primaryCapacityRps: 1000,
    });
    expect(valueOf(outputs, 'Read replicas needed')).toBe(5);
    expect(valueOf(outputs, 'Total database nodes')).toBe(6);
    expect(valueOf(outputs, 'Primary write utilization')).toBe(50);
    expect(valueOf(outputs, 'Writes the primary can still take')).toBe(500);
  });

  it('computes latency budget: 200 ms total, 4 hops, 40 ms network, 30 ms DB', () => {
    const outputs = latencyBudgetTool.compute({
      totalBudgetMs: 200,
      hops: 4,
      networkMs: 40,
      dbMs: 30,
    });
    expect(valueOf(outputs, 'Budget left for services')).toBe(130);
    expect(valueOf(outputs, 'Budget per hop')).toBe(32.5);
    expect(valueOf(outputs, 'Budget used by network and DB')).toBe(35);
    expect(valueOf(outputs, 'Network plus database')).toBe(70);
  });

  it('returns 0, not NaN, for empty inputs', () => {
    for (const tool of extraTools) {
      const outputs = tool.compute({});
      for (const output of outputs) {
        expect(Number.isFinite(output.value)).toBe(true);
        expect(output.value).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe('extra calculator shareable URLs', () => {
  it('round-trips a tool and its values', () => {
    const search = buildExtraToolSearch('cache-sizing', {
      datasetGb: '250',
      hotSetPct: '20',
      overheadPct: '10',
      readRps: '500',
      hitRatePct: '95',
    });
    const params = new URLSearchParams(search);
    expect(parseExtraTool(params)).toBe('cache-sizing');
    expect(parseExtraToolParams(params, 'cache-sizing')).toEqual({
      datasetGb: '250',
      hotSetPct: '20',
      overheadPct: '10',
      readRps: '500',
      hitRatePct: '95',
    });
  });

  it('falls back to capacity for an unknown tool', () => {
    expect(parseExtraTool(new URLSearchParams('tool=nope'))).toBe('capacity');
    expect(parseExtraTool(new URLSearchParams(''))).toBe('capacity');
  });

  it('ignores non-numeric values instead of crashing', () => {
    const params = new URLSearchParams(
      'tool=concurrent-users&concurrent-users.dailyActiveUsers=abc&concurrent-users.avgSessionMin=15',
    );
    expect(parseExtraToolParams(params, 'concurrent-users')).toEqual({
      avgSessionMin: '15',
    });
  });

  it('namespaces fields per tool, so two tools can share a field name', () => {
    const search = buildExtraToolSearch('cache-sizing', {
      datasetGb: '100',
      hotSetPct: '10',
      overheadPct: '25',
      readRps: '1000',
      hitRatePct: '90',
    });
    expect(search).toContain('cache-sizing.readRps=1000');
    expect(getExtraTool('replication-requirements')).toBeDefined();
  });
});
