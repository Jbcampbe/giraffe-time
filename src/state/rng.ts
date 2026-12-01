/**
 * Seeded randomness for pure game logic. Reducers never call Math.random(): an action carries a
 * `seed` (drawn by the dispatcher, see clock.ts) and the reducer turns it into an Rng here, so the
 * same state + action always gives the same result.
 */
import type { Rng } from './needs';

/** mulberry32: a small, fast seeded generator returning values in [0, 1). */
export function rngFromSeed(seed: number): Rng {
  let a = Number.isFinite(seed) ? Math.trunc(seed) | 0 : 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
