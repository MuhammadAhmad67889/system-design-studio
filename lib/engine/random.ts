/*
 * Deterministic random numbers for the engine.
 *
 * The model today needs no randomness, so nothing in a tick calls
 * this yet. It exists so the traffic generator (step 2b) can draw
 * random traffic from a seed instead of from Math.random: same
 * seed, same trace. Mulberry32 is small, fast, and good enough for
 * teaching traffic; it is not for security use.
 */

/** A seeded generator: returns a float in [0, 1) on every call. */
export type SeededRandom = () => number;

/** Mulberry32. The seed is forced to a 32-bit integer. */
export function createSeededRandom(seed: number): SeededRandom {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
