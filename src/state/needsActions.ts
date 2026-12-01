/**
 * Action creators for needs: the thin layer where wall-clock time and randomness enter
 * (from a Clock) before an action reaches the pure reducer. Scenes and systems dispatch these;
 * tests pass a fake Clock.
 */
import { systemClock, type Clock } from './clock';
import type { Activity, NeedKind } from './needs';
import type { GiraffeId } from './schema';
import type { Action } from './store';

export function needsTick(clock: Clock = systemClock): Action {
  return { type: 'needs/tick', now: clock.now(), seed: clock.seed() };
}

export function activityDone(id: GiraffeId, activity: Activity, clock: Clock = systemClock): Action {
  return { type: 'needs/activityDone', id, activity, now: clock.now(), seed: clock.seed() };
}

export function forceNeed(id: GiraffeId, kind: NeedKind, clock: Clock = systemClock): Action {
  return { type: 'needs/force', id, kind, now: clock.now() };
}
