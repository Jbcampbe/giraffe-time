/**
 * Settings (saved in `state.settings`), pure TypeScript, no Phaser.
 *
 * The sound settings come from the HUD (mute) and the grown-up corner (volumes). M10 adds the
 * grown-up corner's options: reduce motion and three tuning toggles. The pure game rules read the
 * toggles from state, so they stay deterministic:
 *  - `needPace: 'slower'`: every newly scheduled need waits NEED_SLOWER_SCALE times longer
 *    (`stretchNeedTimers`, applied by `reduce`).
 *  - `booBoos: false`: risky moments never roll a boo-boo (`doctor/mishap` is ignored). A forced
 *    boo-boo (dev hook) still works.
 *  - `presents: 'more'`: the surprise-present roll uses PRESENT_MORE_* (`presentRule`).
 * Defaults are the normal game (build plan §1).
 */
import {
  DEFAULT_MUSIC_VOLUME,
  DEFAULT_SFX_VOLUME,
  NEED_INTERVAL_MAX_MS,
  NEED_SLOWER_SCALE,
  PRESENT_CHANCE,
  PRESENT_GUARANTEED_BY,
  PRESENT_MIN_MET_NEEDS,
  PRESENT_MORE_CHANCE,
  PRESENT_MORE_GUARANTEED_BY,
  PRESENT_MORE_MIN_MET_NEEDS,
} from '../tuning';
import type { NeedsState } from './needs';

export type NeedPace = 'normal' | 'slower';
export const NEED_PACES: readonly NeedPace[] = ['normal', 'slower'];
export type PresentPace = 'normal' | 'more';
export const PRESENT_PACES: readonly PresentPace[] = ['normal', 'more'];

export interface Settings {
  muted: boolean;
  /** 0..1 */
  musicVolume: number;
  /** 0..1 */
  sfxVolume: number;
  /** Calmer animation (M10): no looping wobbles, bounces or flying confetti; see src/motion.ts. */
  reduceMotion: boolean;
  /** How often needs come (M10 grown-up corner). */
  needPace: NeedPace;
  /** Whether slide trips and tree-bark meals can give boo-boos (M10 grown-up corner). */
  booBoos: boolean;
  /** How often surprise presents come (M10 grown-up corner). */
  presents: PresentPace;
}

/**
 * Fresh settings. `prefersReducedMotion` is the device's `prefers-reduced-motion` (only read for a
 * fresh save, or a save from before the setting existed; after that the saved setting wins).
 */
export function createDefaultSettings(prefersReducedMotion = false): Settings {
  return {
    muted: false,
    musicVolume: DEFAULT_MUSIC_VOLUME,
    sfxVolume: DEFAULT_SFX_VOLUME,
    reduceMotion: prefersReducedMotion,
    needPace: 'normal',
    booBoos: true,
    presents: 'normal',
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clamp01(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

function oneOf<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return typeof value === 'string' && (options as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** Validates saved settings, filling anything missing or malformed from `defaults`. Never throws. */
export function normalizeSettings(raw: unknown, defaults: Settings = createDefaultSettings()): Settings {
  const s = isRecord(raw) ? raw : {};
  return {
    muted: typeof s.muted === 'boolean' ? s.muted : defaults.muted,
    musicVolume: clamp01(s.musicVolume, defaults.musicVolume),
    sfxVolume: clamp01(s.sfxVolume, defaults.sfxVolume),
    reduceMotion: typeof s.reduceMotion === 'boolean' ? s.reduceMotion : defaults.reduceMotion,
    needPace: oneOf(s.needPace, NEED_PACES, defaults.needPace),
    booBoos: typeof s.booBoos === 'boolean' ? s.booBoos : defaults.booBoos,
    presents: oneOf(s.presents, PRESENT_PACES, defaults.presents),
  };
}

// --- Needs pace ------------------------------------------------------------------

/** How much longer each wait for a new need is (1 = normal). */
export function needIntervalScale(settings: Pick<Settings, 'needPace'>): number {
  return settings.needPace === 'slower' ? NEED_SLOWER_SCALE : 1;
}

/** The longest a need timer may be ahead of now (saved timers beyond it are pulled in on load). */
export function maxNeedWaitMs(settings: Pick<Settings, 'needPace'>): number {
  return NEED_INTERVAL_MAX_MS * needIntervalScale(settings);
}

/**
 * Applies the needs pace to a timer `reduce` just scheduled: if `next` has a new `nextNeedAt`
 * (a need was met, or the state was created), the wait from `now` is multiplied by `scale`.
 * Same object when nothing changes.
 */
export function stretchNeedTimer(prev: NeedsState, next: NeedsState, now: number, scale: number): NeedsState {
  if (scale === 1 || prev === next || prev.nextNeedAt === next.nextNeedAt || next.nextNeedAt <= now) return next;
  return { ...next, nextNeedAt: now + Math.round((next.nextNeedAt - now) * scale) };
}

// --- Presents pace ---------------------------------------------------------------

/** The surprise-present roll (see rewards.ts `presentChance`). */
export interface PresentRule {
  /** Met needs 1..minMetNeeds never give a present... */
  minMetNeeds: number;
  /** ...each later one gives one with this chance... */
  chance: number;
  /** ...and this one always does. */
  guaranteedBy: number;
}

export const PRESENT_RULES: Readonly<Record<PresentPace, PresentRule>> = {
  normal: { minMetNeeds: PRESENT_MIN_MET_NEEDS, chance: PRESENT_CHANCE, guaranteedBy: PRESENT_GUARANTEED_BY },
  more: { minMetNeeds: PRESENT_MORE_MIN_MET_NEEDS, chance: PRESENT_MORE_CHANCE, guaranteedBy: PRESENT_MORE_GUARANTEED_BY },
};

export function presentRule(pace: PresentPace = 'normal'): PresentRule {
  return PRESENT_RULES[pace];
}
