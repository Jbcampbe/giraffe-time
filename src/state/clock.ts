/**
 * The one place where wall-clock time and randomness enter game state.
 *
 * Game time is wall-clock milliseconds (Date.now()), so needs keep progressing sensibly across
 * reloads and while the app is closed (normalizeNeedsState caps how far ahead a saved timer can
 * be, and tickNeeds produces at most one need however long the gap).
 *
 * Reducers stay pure: action creators (e.g. needsActions.ts) read `now` and a random `seed` from a
 * Clock and put them *in the action*; the reducer builds an Rng from the seed (rng.ts). Tests pass
 * a fake Clock (or write the action by hand) to get deterministic results.
 */
import type { Rng } from './needs';
import { rngFromSeed } from './rng';

export interface Clock {
  /** Wall-clock ms. */
  now(): number;
  /** A random 32-bit integer seed for one action. */
  seed(): number;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  seed: () => Math.floor(Math.random() * 0x1_0000_0000),
};

/** Time + randomness for loading/migrating a save (normalizing timers, fresh needs). */
export interface SaveEnv {
  now: number;
  rng: Rng;
  /**
   * The device asks for reduced motion (`prefers-reduced-motion`). Only used where a save gets the
   * reduce-motion setting for the first time (a fresh save, or a v7 save migrating). Default false.
   */
  prefersReducedMotion?: boolean;
}

/**
 * Deterministic env: time 0 and a constant rng. The default for createDefaultState()/migrate()
 * so tests can compare states; the real game loads with saveEnvFrom(systemClock).
 */
export const EPOCH_ENV: SaveEnv = Object.freeze({ now: 0, rng: () => 0.5 });

export function saveEnvFrom(clock: Clock): SaveEnv {
  return { now: clock.now(), rng: rngFromSeed(clock.seed()) };
}
