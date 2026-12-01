/**
 * Reduce motion (M10). The setting lives in `settings.reduceMotion` (grown-up corner; a fresh save
 * starts from the device's `prefers-reduced-motion`). When it is on:
 *
 * - Looping tweens (`repeat: -1`: idle breathing and head sway, the waddle, drop-target and tool
 *   bobs, the present box wobble, "tap me" pulses) don't move anything. A loop that also fades
 *   keeps only its fade (a glow still pulses, so valid drop targets still show); a loop that only
 *   moves starts paused. This is done centrally by `installReducedMotion`, which wraps
 *   `TweenManager.add`, so scenes need no per-call changes for loops. Turning the setting on
 *   pauses the moving loops already running; turning it off resumes them.
 * - Big one-off motion is toned down where it is made: scenes ask `reducedMotion()` or pick a value
 *   with `motion(full, calm)` (confetti fades in place instead of flying, trampoline bounces are
 *   lower, the present lid fades instead of flying off).
 *
 * Every interaction still works, and every animation that shows state (eyes closing, a need
 * bubble appearing, the night falling) still plays.
 */
import Phaser from 'phaser';
import { app, hasAppContext } from './context';

/** True while the reduce-motion setting is on. */
export function reducedMotion(): boolean {
  return hasAppContext() && app().store.getState().settings.reduceMotion;
}

/** `full` normally, `calm` with reduced motion. */
export function motion<T>(full: T, calm: T): T {
  return reducedMotion() ? calm : full;
}

/** The device's `prefers-reduced-motion: reduce` (false where matchMedia is missing). */
export function prefersReducedMotion(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Tween properties that move something (as opposed to fading it). */
const MOVING_KEYS = ['x', 'y', 'angle', 'rotation', 'scale', 'scaleX', 'scaleY'] as const;

type TweenConfig = Record<string, unknown>;

function isPlainLoopConfig(config: unknown): config is TweenConfig {
  if (typeof config !== 'object' || config === null || Array.isArray(config)) return false;
  if (config instanceof Phaser.Tweens.BaseTween) return false;
  return (config as TweenConfig).repeat === -1;
}

/**
 * A looping tween config made calm: its moving properties dropped when it also fades, or the
 * whole loop paused when it only moves. Null when the loop doesn't move anything.
 */
export function calmLoopConfig(config: TweenConfig): { config: TweenConfig; paused: boolean } | null {
  const moving = MOVING_KEYS.filter((k) => k in config);
  if (moving.length === 0) return null;
  if ('alpha' in config) {
    const calm = { ...config };
    for (const k of moving) delete calm[k];
    return { config: calm, paused: false };
  }
  return { config: { ...config, paused: true }, paused: true };
}

/** Loops this module paused (at creation, or when the setting turned on), to resume when it turns off. */
const pausedLoops = new Set<Phaser.Tweens.Tween>();
let patched = false;

function isMovingLoop(tween: Phaser.Tweens.BaseTween): tween is Phaser.Tweens.Tween {
  if (!(tween instanceof Phaser.Tweens.Tween)) return false;
  return tween.data.some((d) => {
    const data = d as Phaser.Tweens.TweenData;
    return data.repeat === -1 && (MOVING_KEYS as readonly string[]).includes(data.key);
  });
}

/**
 * Wraps `TweenManager.add` (once) so looping tweens stay still with reduced motion on, and pauses
 * / resumes running loops when the setting changes. Call once after the app context is set.
 */
export function installReducedMotion(game: Phaser.Game): void {
  if (!patched) {
    patched = true;
    const proto = Phaser.Tweens.TweenManager.prototype;
    const original = proto.add;
    proto.add = function (this: Phaser.Tweens.TweenManager, config) {
      if (!reducedMotion() || !isPlainLoopConfig(config)) return original.call(this, config);
      const calm = calmLoopConfig(config);
      if (!calm) return original.call(this, config);
      const tween = original.call(this, calm.config as Phaser.Types.Tweens.TweenBuilderConfig);
      if (calm.paused) pausedLoops.add(tween);
      return tween;
    };
  }

  const { store } = app();
  store.subscribe((state, prev) => {
    if (state.settings.reduceMotion === prev.settings.reduceMotion) return;
    if (state.settings.reduceMotion) {
      for (const tween of allTweens(game)) {
        if (isMovingLoop(tween) && !tween.isPaused()) {
          tween.pause();
          pausedLoops.add(tween);
        }
      }
    } else {
      for (const tween of pausedLoops) {
        if (!tween.isDestroyed() && !tween.isRemoved() && tween.isPaused()) tween.resume();
      }
      pausedLoops.clear();
    }
  });
}

/** How many moving loops are playing right now (e2e: 0 with reduced motion on). */
export function movingLoopsPlaying(game: Phaser.Game): number {
  return allTweens(game).filter((t) => isMovingLoop(t) && !t.isPaused()).length;
}

function allTweens(game: Phaser.Game): Phaser.Tweens.BaseTween[] {
  return game.scene.getScenes(false).flatMap((scene) => {
    const tweens = scene.tweens as Phaser.Tweens.TweenManager | undefined;
    return tweens ? tweens.getTweens() : [];
  });
}
