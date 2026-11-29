import { describe, expect, it } from 'vitest';
import {
  buildCalculatorSearch,
  parseCalculatorParams,
  CALCULATOR_PARAM_KEYS,
} from '@/lib/calculator-url';

describe('parseCalculatorParams', () => {
  it('keeps finite numeric values as their raw strings', () => {
    const parsed = parseCalculatorParams(
      new URLSearchParams('dailyActiveUsers=5000&peakMultiplier=2.5&serverCapacityRps=0'),
    );
    expect(parsed).toEqual({
      dailyActiveUsers: '5000',
      peakMultiplier: '2.5',
      serverCapacityRps: '0',
    });
  });

  it('ignores missing, empty, and non-numeric values', () => {
    const parsed = parseCalculatorParams(
      new URLSearchParams('dailyActiveUsers=&peakMultiplier=abc&avgPayloadKb=2'),
    );
    expect(parsed).toEqual({ avgPayloadKb: '2' });
  });

  it('ignores keys outside the calculator fields', () => {
    const parsed = parseCalculatorParams(
      new URLSearchParams('dailyActiveUsers=100&unknown=5'),
    );
    expect(parsed).toEqual({ dailyActiveUsers: '100' });
  });
});

describe('buildCalculatorSearch', () => {
  it('encodes every field in key order', () => {
    const values = {
      dailyActiveUsers: '1000000',
      requestsPerUserPerDay: '20',
      peakMultiplier: '3',
      avgPayloadKb: '2',
      readWriteRatio: '9',
      storagePerUserMb: '10',
      retentionDays: '365',
      serverCapacityRps: '1000',
    };
    const search = buildCalculatorSearch(values);
    expect(new URLSearchParams(search).get('peakMultiplier')).toBe('3');
    expect([...new URLSearchParams(search).keys()]).toEqual([
      ...CALCULATOR_PARAM_KEYS,
    ]);
  });

  it('round-trips through parseCalculatorParams', () => {
    const values = {
      dailyActiveUsers: '2500',
      requestsPerUserPerDay: '12',
      peakMultiplier: '4',
      avgPayloadKb: '3',
      readWriteRatio: '4',
      storagePerUserMb: '5',
      retentionDays: '90',
      serverCapacityRps: '500',
    };
    const parsed = parseCalculatorParams(
      new URLSearchParams(buildCalculatorSearch(values)),
    );
    expect(parsed).toEqual(values);
  });
});
