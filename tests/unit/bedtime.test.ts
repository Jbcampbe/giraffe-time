import { describe, expect, it } from 'vitest';
import {
  canEndNightEarly,
  endNight,
  giraffesInBarn,
  isDawn,
  isInBarn,
  isViewAtBarn,
  nightEndsAt,
  nightProgress,
  normalizeNightState,
  startNight,
  tickNight,
} from '../../src/state/bedtime';
import { lightsOff, lightsOn } from '../../src/state/bedtimeActions';
import { ALLOWED_NEEDS } from '../../src/state/needs';
import { forceNeed, needsTick } from '../../src/state/needsActions';
import { createDefaultState, type GameState } from '../../src/state/schema';
import { reduce } from '../../src/state/store';
import { CART_SEATS } from '../../src/state/world';
import { BEDTIME_SWITCH_VIEW_MARGIN, NIGHT_LENGTH_MS, NIGHT_MIN_MS } from '../../src/tuning';
import { placeById, START } from '../../src/world/places';

const clock = (now: number, seed = 1) => ({ now: () => now, seed: () => seed });
const barn = placeById('barn');
const rng = () => 0.5;

/** Default state (needs far in the future) with mommy standing in the barn. */
function mommyInBarn(): GameState {
  return reduce(createDefaultState({ now: 0, rng: () => 0.99 }), {
    type: 'giraffe/place',
    id: 'mommy',
    x: barn.station.x,
    y: barn.station.y,
  });
}

describe('who is in the barn', () => {
  it('a giraffe standing within the barn footprint', () => {
    const g = { position: { x: barn.x, y: 900 }, inCart: false };
    expect(isInBarn(g, 'mommy', START.cartX)).toBe(true);
    expect(isInBarn({ ...g, position: { x: barn.x - barn.width / 2, y: 900 } }, 'mommy', START.cartX)).toBe(true);
    expect(isInBarn({ ...g, position: { x: barn.x + barn.width / 2 + 1, y: 900 } }, 'mommy', START.cartX)).toBe(false);
    expect(isInBarn({ ...g, position: { x: placeById('pond').x, y: 900 } }, 'mommy', START.cartX)).toBe(false);
  });

  it('a giraffe riding in the cart counts by its seat, not its last ground spot', () => {
    const inCart = { position: { x: placeById('pond').x, y: 900 }, inCart: true };
    expect(isInBarn(inCart, 'baby', barn.x - CART_SEATS.baby)).toBe(true);
    expect(isInBarn(inCart, 'baby', placeById('savanna').x)).toBe(false);
    const leftBehind = { position: { x: barn.x, y: 900 }, inCart: true };
    expect(isInBarn(leftBehind, 'mommy', placeById('savanna').x)).toBe(false);
  });

  it('nobody is in the barn on a fresh save; lists in canonical order', () => {
    expect(giraffesInBarn(createDefaultState())).toEqual([]);
    let s = mommyInBarn();
    expect(giraffesInBarn(s)).toEqual(['mommy']);
    s = reduce(s, { type: 'giraffe/place', id: 'baby', x: barn.x - 100, y: 1000 });
    expect(giraffesInBarn(s)).toEqual(['mommy', 'baby']);
  });
});

describe('night timing', () => {
  const night = { startedAt: 1_000, sleepers: [] };

  it('dawn comes NIGHT_LENGTH_MS after the lights go off', () => {
    expect(nightEndsAt(night)).toBe(1_000 + NIGHT_LENGTH_MS);
    expect(isDawn(night, 1_000 + NIGHT_LENGTH_MS - 1)).toBe(false);
    expect(isDawn(night, 1_000 + NIGHT_LENGTH_MS)).toBe(true);
    expect(nightProgress(night, 0)).toBe(0);
    expect(nightProgress(night, 1_000 + NIGHT_LENGTH_MS / 2)).toBeCloseTo(0.5);
    expect(nightProgress(night, 10 ** 12)).toBe(1);
  });

  it('the night is 90 s by default (build plan §1)', () => {
    expect(NIGHT_LENGTH_MS).toBe(90_000);
  });

  it('the switch can end the night early, but not right away', () => {
    expect(canEndNightEarly(night, 1_000 + NIGHT_MIN_MS - 1)).toBe(false);
    expect(canEndNightEarly(night, 1_000 + NIGHT_MIN_MS)).toBe(true);
  });
});

describe('start / end night (pure)', () => {
  it('startNight records who is in the barn; a second call is a no-op', () => {
    const s = startNight(mommyInBarn(), 500);
    expect(s.night).toEqual({ startedAt: 500, sleepers: ['mommy'] });
    expect(startNight(s, 900)).toBe(s);
  });

  it('endNight meets the sleepers’ sleepy need only', () => {
    let s = mommyInBarn();
    s = reduce(s, forceNeed('mommy', 'sleepy', clock(10)));
    s = reduce(s, forceNeed('baby', 'sleepy', clock(10)));
    s = startNight(s, 100);
    const morning = endNight(s, 100 + NIGHT_LENGTH_MS, rng);
    expect(morning.night).toBeNull();
    expect(morning.giraffes.mommy.needs).toMatchObject({ active: null, lastResolved: 'sleepy' });
    expect(morning.giraffes.mommy.needs.nextNeedAt).toBeGreaterThan(100 + NIGHT_LENGTH_MS);
    // Baby stayed outside: still sleepy.
    expect(morning.giraffes.baby.needs.active).toBe('sleepy');
  });

  it('endNight leaves other needs alone', () => {
    let s = reduce(mommyInBarn(), forceNeed('mommy', 'hungry', clock(10)));
    s = endNight(startNight(s, 100), 200, rng);
    expect(s.night).toBeNull();
    expect(s.giraffes.mommy.needs.active).toBe('hungry');
  });

  it('endNight and tickNight return the same object by day', () => {
    const s = mommyInBarn();
    expect(endNight(s, 0, rng)).toBe(s);
    expect(tickNight(s, 10 ** 9, rng)).toBe(s);
  });

  it('tickNight only ends the night at dawn', () => {
    const s = startNight(mommyInBarn(), 0);
    expect(tickNight(s, NIGHT_LENGTH_MS - 1, rng)).toBe(s);
    expect(tickNight(s, NIGHT_LENGTH_MS, rng).night).toBeNull();
  });

  it('normalizeNightState', () => {
    expect(normalizeNightState(undefined, 0)).toBeNull();
    expect(normalizeNightState(null, 0)).toBeNull();
    expect(normalizeNightState([], 0)).toBeNull();
    expect(normalizeNightState({ startedAt: 5, sleepers: ['baby', 'mommy'] }, 10)).toEqual({ startedAt: 5, sleepers: ['mommy', 'baby'] });
    expect(normalizeNightState({ startedAt: 50, sleepers: 'mommy' }, 10)).toEqual({ startedAt: 10, sleepers: [] });
  });
});

describe('bedtime reducers', () => {
  it('lightsOff starts the night with the giraffes in the barn as sleepers', () => {
    const s = reduce(mommyInBarn(), lightsOff(clock(1_000)));
    expect(s.night).toEqual({ startedAt: 1_000, sleepers: ['mommy'] });
    expect(reduce(s, lightsOff(clock(2_000)))).toBe(s);
  });

  it('the lights can go off with nobody in the barn (nobody sleeps)', () => {
    const s = reduce(createDefaultState(), lightsOff(clock(1_000)));
    expect(s.night).toEqual({ startedAt: 1_000, sleepers: [] });
  });

  it('lightsOn ends the night early (after NIGHT_MIN_MS) and meets sleepy', () => {
    let s = reduce(mommyInBarn(), forceNeed('mommy', 'sleepy', clock(0)));
    s = reduce(s, lightsOff(clock(1_000)));
    // A quick double tap doesn't undo the night.
    expect(reduce(s, lightsOn(clock(1_000 + NIGHT_MIN_MS - 1)))).toBe(s);
    const morning = reduce(s, lightsOn(clock(1_000 + NIGHT_MIN_MS)));
    expect(morning.night).toBeNull();
    expect(morning.giraffes.mommy.needs).toMatchObject({ active: null, lastResolved: 'sleepy' });
  });

  it('lightsOn by day changes nothing', () => {
    const s = mommyInBarn();
    expect(reduce(s, lightsOn(clock(5)))).toBe(s);
  });

  it('needs/tick brings dawn once the night is over (also after time away)', () => {
    let s = reduce(mommyInBarn(), forceNeed('mommy', 'sleepy', clock(0)));
    s = reduce(s, lightsOff(clock(1_000)));
    expect(reduce(s, needsTick(clock(1_000 + NIGHT_LENGTH_MS - 1)))).toBe(s);
    const morning = reduce(s, needsTick(clock(1_000 + NIGHT_LENGTH_MS)));
    expect(morning.night).toBeNull();
    expect(morning.giraffes.mommy.needs.active).toBeNull();
    // Came back hours later: the night still ends (and meets the need) on the first tick.
    const later = reduce(s, needsTick(clock(10 * 60 * 60_000)));
    expect(later.night).toBeNull();
    expect(later.giraffes.mommy.needs.lastResolved).toBe('sleepy');
  });

  it('no new needs appear while the lights are off', () => {
    const start = createDefaultState({ now: 0, rng: () => 0 }); // needs due at NEED_INTERVAL_MIN_MS
    const dark = reduce(start, lightsOff(clock(1)));
    const due = 60_000;
    expect(reduce(dark, needsTick(clock(due)))).toBe(dark);
    // Once it's day again they come as usual.
    const day = reduce(dark, needsTick(clock(1 + NIGHT_LENGTH_MS)));
    expect(day.night).toBeNull();
    expect(day.giraffes.mommy.needs.active).not.toBeNull();
  });

  it('sleepy may now appear as a need (M4)', () => {
    expect(ALLOWED_NEEDS).toContain('sleepy');
  });
});

describe('switch visibility', () => {
  it('shows while the camera center is at the barn', () => {
    expect(isViewAtBarn(barn.x)).toBe(true);
    expect(isViewAtBarn(barn.x + barn.width / 2 + BEDTIME_SWITCH_VIEW_MARGIN)).toBe(true);
    expect(isViewAtBarn(barn.x + barn.width / 2 + BEDTIME_SWITCH_VIEW_MARGIN + 1)).toBe(false);
    expect(isViewAtBarn(placeById('pond').x)).toBe(false);
  });

  it('shows at the left end of the world (camera scrolled fully left)', () => {
    expect(isViewAtBarn(1920 / 2)).toBe(true);
  });

  it('is hidden at the start view (between mommy and the cart)', () => {
    expect(isViewAtBarn((START.mommy.x + START.cartX) / 2)).toBe(false);
  });
});
