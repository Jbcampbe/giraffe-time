/**
 * Bedtime at the barn (M4), pure logic: who sleeps in the barn, when the night starts and ends,
 * and what dawn resolves. No Phaser (the Bedtime scene module renders this and dispatches actions).
 *
 * Flow:
 *   1. The switch (shown only while the camera is at the barn) is flipped: `bedtime/lightsOff`.
 *      The night starts (`state.night`, saved) and remembers who is in the barn right now
 *      (`sleepers`). Lights dim everywhere, the sleepers close their eyes, stars and a moon come out.
 *   2. Dawn comes NIGHT_LENGTH_MS later (detected by `needs/tick`, so a night that ended while the
 *      app was closed ends on the first tick after loading), or earlier when the switch is flipped
 *      back (`bedtime/lightsOn`, not before NIGHT_MIN_MS so a double tap doesn't undo it).
 *   3. At dawn every sleeper's 'sleepy' need is met (like any activity: other needs stay).
 *
 * Giraffes outside the barn when the lights go off stay awake (eyes open) and are not resolved:
 * the barn is where you sleep, so a sleepy giraffe left outside is still sleepy in the morning.
 * A giraffe riding in the cart counts if its seat is inside the barn (pulling both in the cart
 * to the barn and turning the lights off is the natural way to put them to bed).
 *
 * No new needs appear while the lights are off (see `needs/tick` in store.ts).
 */
import { BEDTIME_SWITCH_VIEW_MARGIN, NIGHT_LENGTH_MS, NIGHT_MIN_MS } from '../tuning';
import { placeAt, placeById } from '../world/places';
import { ACTIVITY_RESOLVES, resolveNeed, type Rng } from './needs';
import type { GameState, GiraffeId, GiraffeState } from './schema';
import { cartSeatPosition } from './world';

/** Saved night state: null during the day. */
export interface NightState {
  /** When the lights went off (wall-clock ms). */
  startedAt: number;
  /** Who was in the barn when the lights went off: they sleep, and wake up rested. */
  sleepers: GiraffeId[];
}

/** Giraffe ids in their canonical order (kept local: schema.ts imports this module). */
const IDS: readonly GiraffeId[] = ['mommy', 'baby'];

/** Where the giraffe is right now: its ground spot, or its cart seat while riding. */
export function giraffeX(g: Pick<GiraffeState, 'position' | 'inCart'>, id: GiraffeId, cartX: number): number {
  return g.inCart ? cartSeatPosition(id, cartX).x : g.position.x;
}

/** True when the giraffe is inside the barn (standing, or riding in the cart parked there). */
export function isInBarn(g: Pick<GiraffeState, 'position' | 'inCart'>, id: GiraffeId, cartX: number): boolean {
  return placeAt(giraffeX(g, id, cartX))?.id === 'barn';
}

/** Everyone in the barn right now, in canonical order. */
export function giraffesInBarn(state: Pick<GameState, 'giraffes' | 'cart'>): GiraffeId[] {
  return IDS.filter((id) => isInBarn(state.giraffes[id], id, state.cart.x));
}

/** When the night ends by itself. */
export function nightEndsAt(night: NightState): number {
  return night.startedAt + NIGHT_LENGTH_MS;
}

/** True once the night has lasted NIGHT_LENGTH_MS. */
export function isDawn(night: NightState, now: number): boolean {
  return now >= nightEndsAt(night);
}

/** How far through the night we are, 0..1. */
export function nightProgress(night: NightState, now: number): number {
  if (NIGHT_LENGTH_MS <= 0) return 1;
  return Math.min(1, Math.max(0, (now - night.startedAt) / NIGHT_LENGTH_MS));
}

/** The switch may end the night early once it has lasted NIGHT_MIN_MS. */
export function canEndNightEarly(night: NightState, now: number): boolean {
  return now - night.startedAt >= NIGHT_MIN_MS;
}

/**
 * Lights off: starts the night with whoever is in the barn now as the sleepers.
 * A no-op (same object) if it is already night.
 */
export function startNight<S extends Pick<GameState, 'giraffes' | 'cart' | 'night'>>(state: S, now: number): S {
  if (state.night) return state;
  return { ...state, night: { startedAt: now, sleepers: giraffesInBarn(state) } };
}

/** Dawn: the night ends and every sleeper's 'sleepy' need is met. Same object if it is day. */
export function endNight<S extends Pick<GameState, 'giraffes' | 'night'>>(state: S, now: number, rng: Rng): S {
  const night = state.night;
  if (!night) return state;
  let giraffes = state.giraffes;
  for (const id of night.sleepers) {
    const { state: needs, resolved } = resolveNeed(giraffes[id].needs, ACTIVITY_RESOLVES.sleep, now, rng);
    if (resolved) giraffes = { ...giraffes, [id]: { ...giraffes[id], needs } };
  }
  return { ...state, giraffes, night: null };
}

/** Ends the night if dawn has come; otherwise returns the same object. */
export function tickNight<S extends Pick<GameState, 'giraffes' | 'night'>>(state: S, now: number, rng: Rng): S {
  return state.night && isDawn(state.night, now) ? endNight(state, now, rng) : state;
}

/** Lights on by the switch: ends the night early, unless it only just started. */
export function switchLightsOn<S extends Pick<GameState, 'giraffes' | 'night'>>(state: S, now: number, rng: Rng): S {
  if (!state.night) return state;
  if (!isDawn(state.night, now) && !canEndNightEarly(state.night, now)) return state;
  return endNight(state, now, rng);
}

function isGiraffeId(v: unknown): v is GiraffeId {
  return typeof v === 'string' && (IDS as readonly string[]).includes(v);
}

/**
 * Validates a saved night. Anything malformed means day. A start time in the future (the clock
 * went backwards) is moved to `now`, so the night never lasts longer than NIGHT_LENGTH_MS.
 * A night that is already over is kept: the first `needs/tick` ends it (and meets the needs).
 */
export function normalizeNightState(raw: unknown, now: number): NightState | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.startedAt !== 'number' || !Number.isFinite(r.startedAt)) return null;
  const listed = Array.isArray(r.sleepers) ? r.sleepers.filter(isGiraffeId) : [];
  return { startedAt: Math.min(r.startedAt, now), sleepers: IDS.filter((id) => listed.includes(id)) };
}

/** True while the camera looks at the barn (its center x within the barn plus a margin): the switch shows. */
export function isViewAtBarn(viewCenterX: number): boolean {
  const barn = placeById('barn');
  return Math.abs(viewCenterX - barn.x) <= barn.width / 2 + BEDTIME_SWITCH_VIEW_MARGIN;
}
