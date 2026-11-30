import { describe, expect, it } from 'vitest';
import { createSeededRandom } from '@/lib/engine/random';

describe('createSeededRandom', () => {
  it('produces the same sequence for the same seed', () => {
    const first = createSeededRandom(42);
    const second = createSeededRandom(42);
    const a = Array.from({ length: 20 }, () => first());
    const b = Array.from({ length: 20 }, () => second());
    expect(a).toEqual(b);
  });

  it('produces a different sequence for a different seed', () => {
    const first = createSeededRandom(1);
    const second = createSeededRandom(2);
    const a = Array.from({ length: 20 }, () => first());
    const b = Array.from({ length: 20 }, () => second());
    expect(a).not.toEqual(b);
  });

  it('stays in [0, 1)', () => {
    const random = createSeededRandom(7);
    for (let i = 0; i < 1000; i += 1) {
      const value = random();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});
