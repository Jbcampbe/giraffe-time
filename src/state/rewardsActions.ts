/**
 * Action creators for rewards (M8): where wall-clock time enters, as in needsActions.ts.
 * (The present roll itself rides on the seed of the action that met the need.)
 */
import { systemClock, type Clock } from './clock';
import type { Action } from './store';

/** A present right now (dev/test hook). */
export function forcePresent(clock: Clock = systemClock): Action {
  return { type: 'rewards/force', now: clock.now() };
}
