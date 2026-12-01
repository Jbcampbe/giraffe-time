/**
 * Pure need-ticking logic (build plan §2). No Phaser, no Date.now(), no Math.random():
 * game-time (ms) and an rng are passed in so everything is deterministic under test.
 *
 * A giraffe has at most one active need ("thought bubble"). Nothing bad ever happens when a need
 * is unmet: the giraffe just looks sad (see `moodOf`).
 */
import { NEED_INTERVAL_MAX_MS, NEED_INTERVAL_MIN_MS } from '../tuning';

export type NeedKind = 'hungry' | 'dirty' | 'sleepy' | 'bored' | 'hurt';
export const NEED_KINDS: readonly NeedKind[] = ['hungry', 'dirty', 'sleepy', 'bored', 'hurt'];
/** Needs that ticking may produce. 'hurt' only comes from boo-boos (`addHurt`). */
export const TICKABLE_NEED_KINDS: readonly NeedKind[] = ['hungry', 'dirty', 'sleepy', 'bored'];

/**
 * Needs that ticking may produce right now: only those whose activity exists in the game, so a
 * kid is never shown a bubble they can't fix. Each activity milestone adds its need here
 * (M3 bath: 'dirty', M4 bedtime: 'sleepy', M5 playground: 'bored'). 'hurt' never ticks
 * (boo-boos come from `addHurt`, M6).
 */
export const ALLOWED_NEEDS: readonly NeedKind[] = [
  'hungry', // M2 feeding
  'dirty', // M3 bath
  'sleepy', // M4 bedtime
  'bored', // M5 playground
];

export type Activity = 'feed' | 'bath' | 'sleep' | 'play' | 'doctor';
export const ACTIVITIES: readonly Activity[] = ['feed', 'bath', 'sleep', 'play', 'doctor'];

/** Which need each activity resolves. */
export const ACTIVITY_RESOLVES: Readonly<Record<Activity, NeedKind>> = {
  feed: 'hungry',
  bath: 'dirty',
  sleep: 'sleepy',
  play: 'bored',
  doctor: 'hurt',
};

/** Which activity resolves a need (inverse of ACTIVITY_RESOLVES). */
export const NEED_ACTIVITY: Readonly<Record<NeedKind, Activity>> = {
  hungry: 'feed',
  dirty: 'bath',
  sleepy: 'sleep',
  bored: 'play',
  hurt: 'doctor',
};

export function activityResolves(activity: Activity, kind: NeedKind): boolean {
  return ACTIVITY_RESOLVES[activity] === kind;
}

/** Per-giraffe needs state. Times are game-time in ms. */
export interface NeedsState {
  /** The single thought bubble, or null. */
  active: NeedKind | null;
  /** When `active` appeared; null iff active is null. */
  activeSince: number | null;
  /** When the next need should appear (ignored while one is active). */
  nextNeedAt: number;
  /** The most recently resolved need, used to avoid immediate repeats. */
  lastResolved: NeedKind | null;
}

export type Rng = () => number;

export interface TickOptions {
  /** Kinds allowed to appear (e.g. only 'hungry' before other activities exist). 'hurt' is ignored. */
  allowed?: readonly NeedKind[];
}

export type Mood = 'happy' | 'sad';

function unit(rng: Rng): number {
  const v = rng();
  return Number.isFinite(v) ? Math.min(Math.max(v, 0), 0.999999999) : 0;
}

function randomInterval(rng: Rng): number {
  return Math.round(NEED_INTERVAL_MIN_MS + unit(rng) * (NEED_INTERVAL_MAX_MS - NEED_INTERVAL_MIN_MS));
}

export function createNeedsState(now: number, rng: Rng): NeedsState {
  return { active: null, activeSince: null, nextNeedAt: now + randomInterval(rng), lastResolved: null };
}

function pickNeed(allowed: readonly NeedKind[], last: NeedKind | null, rng: Rng): NeedKind | null {
  const pool = TICKABLE_NEED_KINDS.filter((k) => allowed.includes(k));
  if (pool.length === 0) return null;
  const fresh = pool.filter((k) => k !== last);
  const choices = fresh.length > 0 ? fresh : pool;
  return choices[Math.floor(unit(rng) * choices.length)]!;
}

/**
 * Advances needs to `now`. Produces at most one need per call, however long the gap:
 * after a long time away a single bubble appears, never a pile of them.
 */
export function tickNeeds(state: NeedsState, now: number, rng: Rng, opts: TickOptions = {}): NeedsState {
  if (state.active !== null) return state;
  if (now < state.nextNeedAt) return state;
  const kind = pickNeed(opts.allowed ?? TICKABLE_NEED_KINDS, state.lastResolved, rng);
  if (kind === null) return state;
  return { ...state, active: kind, activeSince: now };
}

/** Clears the active need if it matches `kind`, and schedules the next one. */
export function resolveNeed(
  state: NeedsState,
  kind: NeedKind,
  now: number,
  rng: Rng,
): { state: NeedsState; resolved: boolean } {
  if (state.active !== kind) return { state, resolved: false };
  return {
    state: { active: null, activeSince: null, nextNeedAt: now + randomInterval(rng), lastResolved: kind },
    resolved: true,
  };
}

/** A boo-boo: 'hurt' takes over the single bubble slot (replacing any other need). */
export function addHurt(state: NeedsState, now: number): NeedsState {
  if (state.active === 'hurt') return state;
  return { ...state, active: 'hurt', activeSince: now };
}

/** Sad while any need is active; nothing worse ever happens. */
export function moodOf(state: NeedsState): Mood {
  return state.active === null ? 'happy' : 'sad';
}

function isNeedKind(v: unknown): v is NeedKind {
  return typeof v === 'string' && (NEED_KINDS as readonly string[]).includes(v);
}

/**
 * Validates an untrusted value (from a save) into a valid NeedsState. Never throws.
 * `maxWaitMs` is the longest a saved timer may be ahead of `now` (longer with slower needs, M10).
 */
export function normalizeNeedsState(raw: unknown, now: number, rng: Rng, maxWaitMs: number = NEED_INTERVAL_MAX_MS): NeedsState {
  const r: Record<string, unknown> =
    typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fresh = createNeedsState(now, rng);
  const active = isNeedKind(r.active) ? r.active : null;
  const since = r.activeSince;
  const activeSince =
    active === null ? null : typeof since === 'number' && Number.isFinite(since) ? since : now;
  const next = r.nextNeedAt;
  let nextNeedAt = typeof next === 'number' && Number.isFinite(next) ? next : fresh.nextNeedAt;
  // Guard against a clock that went backwards: never wait longer than one max interval.
  nextNeedAt = Math.min(nextNeedAt, now + maxWaitMs);
  return {
    active,
    activeSince,
    nextNeedAt,
    lastResolved: isNeedKind(r.lastResolved) ? r.lastResolved : null,
  };
}
