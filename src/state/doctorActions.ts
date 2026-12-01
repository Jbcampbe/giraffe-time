/**
 * Action creators for the doctor (M6): where wall-clock time and randomness enter, as in
 * needsActions.ts. Feeding, the playground and the Doctor scene dispatch these; tests pass a fake Clock.
 */
import { systemClock, type Clock } from './clock';
import type { BooBooCause, BooBooSpot } from './doctor';
import type { GiraffeId } from './schema';
import type { Action } from './store';

/** A risky moment (a tree-bark meal, a slide trip): maybe a boo-boo (rolled in the reducer). */
export function booBooChance(id: GiraffeId, cause: BooBooCause, clock: Clock = systemClock): Action {
  return { type: 'doctor/mishap', id, cause, now: clock.now(), seed: clock.seed() };
}

/** A boo-boo right now (dev/test hook). */
export function forceBooBoo(id: GiraffeId, spot: BooBooSpot, clock: Clock = systemClock): Action {
  return { type: 'doctor/force', id, spot, now: clock.now() };
}

/** The bandage went on (treatment done: 'hurt' is met). */
export function bandageOn(id: GiraffeId, clock: Clock = systemClock): Action {
  return { type: 'doctor/bandage', id, now: clock.now(), seed: clock.seed() };
}

/** No boo-boos for the next BOOBOO_MIN_INTERVAL_MS (dev/test hook, e.g. so a slide test never gets hurt). */
export function holdOffBooBoos(clock: Clock = systemClock): Action {
  return { type: 'doctor/holdOff', now: clock.now() };
}
