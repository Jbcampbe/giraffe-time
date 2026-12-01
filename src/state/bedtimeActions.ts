/**
 * Action creators for bedtime (M4): where wall-clock time and randomness enter, as in
 * needsActions.ts. The Bedtime scene dispatches these; tests pass a fake Clock.
 */
import { systemClock, type Clock } from './clock';
import type { Action } from './store';

/** The switch turned the lights off: the night starts. */
export function lightsOff(clock: Clock = systemClock): Action {
  return { type: 'bedtime/lightsOff', now: clock.now() };
}

/** The switch turned the lights back on: the night ends early (dawn). */
export function lightsOn(clock: Clock = systemClock): Action {
  return { type: 'bedtime/lightsOn', now: clock.now(), seed: clock.seed() };
}
