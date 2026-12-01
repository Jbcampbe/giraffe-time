import { describe, expect, it } from 'vitest';
import { EPOCH_ENV, saveEnvFrom, systemClock, type Clock } from '../../src/state/clock';
import { FOOD_IDS, isFoodId, normalizeFoods, STARTING_FOODS } from '../../src/state/foods';
import { ALLOWED_NEEDS, TICKABLE_NEED_KINDS } from '../../src/state/needs';
import { activityDone, forceNeed, needsTick } from '../../src/state/needsActions';
import { rngFromSeed } from '../../src/state/rng';
import { createDefaultState, GIRAFFE_IDS } from '../../src/state/schema';
import { reduce } from '../../src/state/store';
import { NEED_INTERVAL_MAX_MS, NEED_INTERVAL_MIN_MS } from '../../src/tuning';

const fakeClock = (now: number, seed = 42): Clock => ({ now: () => now, seed: () => seed });

describe('rngFromSeed', () => {
  it('is deterministic and in [0, 1)', () => {
    const a = rngFromSeed(123);
    const b = rngFromSeed(123);
    for (let i = 0; i < 200; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(rngFromSeed(1)()).not.toBe(rngFromSeed(2)());
  });

  it('survives non-finite seeds', () => {
    expect(Number.isFinite(rngFromSeed(Number.NaN)())).toBe(true);
  });
});

describe('clock', () => {
  it('systemClock gives wall-clock time and integer seeds', () => {
    const before = Date.now();
    expect(systemClock.now()).toBeGreaterThanOrEqual(before);
    const seed = systemClock.seed();
    expect(Number.isInteger(seed)).toBe(true);
    expect(seed).toBeGreaterThanOrEqual(0);
    expect(seed).toBeLessThan(2 ** 32);
  });

  it('saveEnvFrom reads the clock', () => {
    const env = saveEnvFrom(fakeClock(77, 9));
    expect(env.now).toBe(77);
    expect(env.rng()).toBe(rngFromSeed(9)());
  });

  it('EPOCH_ENV is deterministic', () => {
    expect(createDefaultState()).toEqual(createDefaultState(EPOCH_ENV));
  });
});

describe('ALLOWED_NEEDS', () => {
  it('only holds tickable needs, without duplicates', () => {
    expect(new Set(ALLOWED_NEEDS).size).toBe(ALLOWED_NEEDS.length);
    for (const k of ALLOWED_NEEDS) expect(TICKABLE_NEED_KINDS).toContain(k);
    expect(ALLOWED_NEEDS).not.toContain('hurt');
  });

  it('includes hungry (feeding exists since M2)', () => {
    expect(ALLOWED_NEEDS).toContain('hungry');
  });
});

describe('foods', () => {
  it('starts with leaves, apples and carrots', () => {
    expect([...STARTING_FOODS]).toEqual(['leaves', 'apple', 'carrot']);
    expect(createDefaultState().inventory.foods).toEqual(['leaves', 'apple', 'carrot']);
    for (const f of STARTING_FOODS) expect(FOOD_IDS).toContain(f);
  });

  it('isFoodId', () => {
    expect(isFoodId('apple')).toBe(true);
    expect(isFoodId('pizza')).toBe(false);
    expect(isFoodId(3)).toBe(false);
  });

  it('normalizeFoods dedupes, drops unknowns, keeps starters, and sorts in basket order', () => {
    expect(normalizeFoods(undefined)).toEqual(['leaves', 'apple', 'carrot']);
    expect(normalizeFoods(['carrot', 'carrot', 'x', null])).toEqual(['leaves', 'apple', 'carrot']);
  });
});

describe('needs reducers', () => {
  const start = createDefaultState({ now: 0, rng: () => 0 }); // first needs due at NEED_INTERVAL_MIN_MS

  it('needs/tick does nothing before a need is due (same object)', () => {
    expect(reduce(start, needsTick(fakeClock(1000)))).toBe(start);
  });

  it('needs/tick makes only allowed needs appear, for every giraffe', () => {
    for (let seed = 0; seed < 40; seed++) {
      const s = reduce(start, needsTick(fakeClock(NEED_INTERVAL_MIN_MS, seed)));
      for (const id of GIRAFFE_IDS) {
        const needs = s.giraffes[id].needs;
        expect(ALLOWED_NEEDS).toContain(needs.active);
        expect(needs.activeSince).toBe(NEED_INTERVAL_MIN_MS);
      }
    }
  });

  it('needs/tick is deterministic for the same action', () => {
    const action = needsTick(fakeClock(NEED_INTERVAL_MAX_MS, 7));
    expect(reduce(start, action)).toEqual(reduce(start, action));
  });

  it('needs/tick does not touch unrelated state', () => {
    const s = reduce(start, needsTick(fakeClock(NEED_INTERVAL_MIN_MS)));
    expect(s.settings).toBe(start.settings);
    expect(s.cart).toBe(start.cart);
    expect(s.giraffes.mommy.position).toBe(start.giraffes.mommy.position);
  });

  it('feeding a hungry giraffe resolves the need and schedules the next one', () => {
    const now = 500_000;
    const hungry = reduce(start, forceNeed('baby', 'hungry', fakeClock(now)));
    expect(hungry.giraffes.baby.needs.active).toBe('hungry');
    expect(hungry.giraffes.mommy).toBe(start.giraffes.mommy);

    const fed = reduce(hungry, activityDone('baby', 'feed', fakeClock(now + 10)));
    const needs = fed.giraffes.baby.needs;
    expect(needs.active).toBeNull();
    expect(needs.lastResolved).toBe('hungry');
    expect(needs.nextNeedAt).toBeGreaterThanOrEqual(now + 10 + NEED_INTERVAL_MIN_MS);
    expect(needs.nextNeedAt).toBeLessThanOrEqual(now + 10 + NEED_INTERVAL_MAX_MS);
  });

  it('feeding a giraffe that is not hungry changes nothing', () => {
    expect(reduce(start, activityDone('mommy', 'feed', fakeClock(10)))).toBe(start);
    const dirty = reduce(start, forceNeed('mommy', 'dirty', fakeClock(10)));
    expect(reduce(dirty, activityDone('mommy', 'feed', fakeClock(20)))).toBe(dirty);
  });

  it('needs/force replaces the current need; forcing the same one is a no-op', () => {
    const a = reduce(start, forceNeed('mommy', 'sleepy', fakeClock(10)));
    expect(reduce(a, forceNeed('mommy', 'sleepy', fakeClock(20)))).toBe(a);
    const b = reduce(a, forceNeed('mommy', 'hungry', fakeClock(30)));
    expect(b.giraffes.mommy.needs).toMatchObject({ active: 'hungry', activeSince: 30 });
    const hurt = reduce(b, forceNeed('mommy', 'hurt', fakeClock(40)));
    expect(hurt.giraffes.mommy.needs).toMatchObject({ active: 'hurt', activeSince: 40 });
  });

  it('a forced need blocks ticking until it is resolved', () => {
    const s = reduce(start, forceNeed('baby', 'hungry', fakeClock(10)));
    const later = reduce(s, needsTick(fakeClock(10 * NEED_INTERVAL_MAX_MS)));
    expect(later.giraffes.baby.needs).toEqual(s.giraffes.baby.needs);
  });
});
