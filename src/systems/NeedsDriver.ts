/**
 * Ticks needs about once a second (NEED_TICK_MS) while the World scene runs. Game time is
 * wall-clock (see src/state/clock.ts): the action carries `now` + `seed`; the reducer decides.
 * The tick only changes state (and saves) when a need actually appears.
 */
import Phaser from 'phaser';
import { systemClock, type Clock } from '../state/clock';
import { needsTick } from '../state/needsActions';
import type { Store } from '../state/store';
import { NEED_TICK_MS } from '../tuning';

export function startNeedsDriver(scene: Phaser.Scene, store: Store, clock: Clock = systemClock): () => void {
  const tick = (): void => store.dispatch(needsTick(clock));
  tick();
  const timer = scene.time.addEvent({ delay: NEED_TICK_MS, loop: true, callback: tick });
  const stop = (): void => timer.remove(false);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, stop);
  return stop;
}
