import { describe, expect, it } from 'vitest';
import { CLOTHES_UNLOCK_ORDER, ITEM_IDS, STARTING_CLOTHES, type ItemId } from '../../src/state/clothes';
import { forceBooBoo } from '../../src/state/doctorActions';
import { FOOD_IDS, STARTING_FOODS, type FoodId } from '../../src/state/foods';
import { activityDone, forceNeed } from '../../src/state/needsActions';
import {
  CONFETTI,
  deliveryBlock,
  forcePresent,
  holdOffPresents,
  metNeedsBetween,
  metNeedsUntilGuaranteed,
  nextReward,
  normalizeRewardsState,
  openPresent,
  presentChance,
  presentContents,
  recordMetNeeds,
  UNLOCK_ORDER,
  unlockedCount,
  type Reward,
} from '../../src/state/rewards';
import { rngFromSeed } from '../../src/state/rng';
import { createDefaultState, migrate, MIGRATIONS, SAVE_VERSION, type GameState, type GiraffeId } from '../../src/state/schema';
import { reduce } from '../../src/state/store';
import { PRESENT_CHANCE, PRESENT_GUARANTEED_BY, PRESENT_MIN_MET_NEEDS } from '../../src/tuning';
import { placeById } from '../../src/world/places';

const clock = (now: number, seed = 1) => ({ now: () => now, seed: () => seed });
const constant = (v: number) => () => v;

/** A named fresh save (presents wait for names). */
function fresh(): GameState {
  let s = createDefaultState();
  s = reduce(s, { type: 'giraffe/rename', id: 'mommy', name: 'Rosie' });
  return reduce(s, { type: 'giraffe/rename', id: 'baby', name: 'Dot' });
}

/** Meets one 'hungry' need on `id` through the reducer (bubble, then a meal). */
function meetOne(s: GameState, id: GiraffeId, now: number, seed: number): GameState {
  s = reduce(s, forceNeed(id, 'hungry', clock(now)));
  return reduce(s, activityDone(id, 'feed', clock(now, seed)));
}

describe('present chance (build plan §1)', () => {
  it('none for the first 5 met needs, 30% on the 6th–9th, certain on the 10th', () => {
    expect(PRESENT_MIN_MET_NEEDS).toBe(5);
    expect(PRESENT_GUARANTEED_BY).toBe(10);
    for (let n = 1; n <= 5; n++) expect(presentChance(n)).toBe(0);
    for (let n = 6; n <= 9; n++) expect(presentChance(n)).toBe(PRESENT_CHANCE);
    expect(PRESENT_CHANCE).toBe(0.3);
    expect(presentChance(10)).toBe(1);
    expect(presentChance(11)).toBe(1);
  });

  it('an unlucky run gets its present exactly on the 10th met need', () => {
    let s = fresh();
    for (let n = 1; n <= 9; n++) {
      s = recordMetNeeds(s, 1, n, constant(0.999));
      expect(s.rewards).toEqual({ metNeeds: n, pending: null });
    }
    s = recordMetNeeds(s, 1, 10, constant(0.999));
    expect(s.rewards).toEqual({ metNeeds: 0, pending: { earnedAt: 10 } });
  });

  it('a lucky run gets it on the 6th, never before', () => {
    let s = fresh();
    for (let n = 1; n <= 5; n++) s = recordMetNeeds(s, 1, n, constant(0));
    expect(s.rewards.pending).toBeNull();
    s = recordMetNeeds(s, 1, 6, constant(0));
    expect(s.rewards).toEqual({ metNeeds: 0, pending: { earnedAt: 6 } });
  });

  it('a roll just under / over 30% decides it', () => {
    const five = { ...fresh(), rewards: { metNeeds: 5, pending: null } };
    expect(recordMetNeeds(five, 1, 1, constant(0.29)).rewards.pending).not.toBeNull();
    expect(recordMetNeeds(five, 1, 1, constant(0.3)).rewards).toEqual({ metNeeds: 6, pending: null });
  });

  it('counts several met needs at once and stops at the present', () => {
    const s = recordMetNeeds({ ...fresh(), rewards: { metNeeds: 8, pending: null } }, 2, 5, constant(0.999));
    expect(s.rewards).toEqual({ metNeeds: 0, pending: { earnedAt: 5 } });
    const t = recordMetNeeds(fresh(), 2, 5, constant(0.999));
    expect(t.rewards.metNeeds).toBe(2);
  });

  it("doesn't count while a present waits to be opened", () => {
    const s = { ...fresh(), rewards: { metNeeds: 0, pending: { earnedAt: 1 } } };
    expect(recordMetNeeds(s, 3, 5, constant(0))).toBe(s);
  });

  it('nothing met: same object', () => {
    const s = fresh();
    expect(recordMetNeeds(s, 0, 5, constant(0))).toBe(s);
  });

  it('metNeedsUntilGuaranteed', () => {
    expect(metNeedsUntilGuaranteed(0)).toBe(10);
    expect(metNeedsUntilGuaranteed(7)).toBe(3);
    expect(metNeedsUntilGuaranteed(12)).toBe(1);
  });
});

describe('counting met needs in the reducer', () => {
  it('a meal that meets "hungry" counts; one for a full giraffe does not', () => {
    let s = meetOne(fresh(), 'mommy', 1_000, 7);
    expect(s.rewards.metNeeds).toBe(1);
    s = reduce(s, activityDone('baby', 'feed', clock(2_000, 7)));
    expect(s.rewards.metNeeds).toBe(1);
  });

  it('the wrong activity does not count', () => {
    let s = reduce(fresh(), forceNeed('baby', 'hungry', clock(1)));
    s = reduce(s, activityDone('baby', 'bath', clock(2, 3)));
    expect(s.rewards.metNeeds).toBe(0);
  });

  it('dawn counts every sleeper whose "sleepy" was met', () => {
    const barn = placeById('barn').station;
    let s = fresh();
    for (const id of ['mommy', 'baby'] as const) {
      s = reduce(s, { type: 'giraffe/place', id, x: barn.x, y: barn.y });
      s = reduce(s, forceNeed(id, 'sleepy', clock(0)));
    }
    s = reduce(s, { type: 'bedtime/lightsOff', now: 1_000 });
    s = reduce(s, { type: 'bedtime/lightsOn', now: 5_000, seed: 3 });
    expect(s.night).toBeNull();
    expect(s.rewards.metNeeds).toBe(2);
  });

  it('the bandage (treatment done) counts', () => {
    const doc = placeById('doctor').station;
    let s = reduce(fresh(), forceBooBoo('baby', 'neck', clock(1_000)));
    s = reduce(s, { type: 'giraffe/place', id: 'baby', x: doc.x, y: doc.y });
    s = reduce(s, { type: 'doctor/washed', id: 'baby' });
    s = reduce(s, { type: 'doctor/ointment', id: 'baby' });
    s = reduce(s, { type: 'doctor/bandage', id: 'baby', now: 2_000, seed: 4 });
    expect(s.giraffes.baby.needs.active).toBeNull();
    expect(s.rewards.metNeeds).toBe(1);
  });

  it('a forced need replacing another is not a met need', () => {
    const a = reduce(fresh(), forceNeed('mommy', 'hungry', clock(1)));
    const b = reduce(a, forceNeed('mommy', 'dirty', clock(2)));
    expect(metNeedsBetween(a, b)).toBe(0);
  });

  it('is deterministic: same state + action → same present roll', () => {
    const base = { ...fresh(), rewards: { metNeeds: 7, pending: null } };
    const results = new Set<string>();
    let hits = 0;
    for (let seed = 0; seed < 200; seed++) {
      const a = meetOne(base, 'mommy', 1_000, seed);
      const b = meetOne(base, 'mommy', 1_000, seed);
      expect(a).toEqual(b);
      results.add(JSON.stringify(a.rewards));
      if (a.rewards.pending) hits += 1;
    }
    // Different seeds give both outcomes, roughly 30% presents.
    expect(results.size).toBe(2);
    expect(hits).toBeGreaterThan(30);
    expect(hits).toBeLessThan(95);
  });
});

describe('unlock order', () => {
  const earnedFoods = FOOD_IDS.filter((f) => !STARTING_FOODS.includes(f));

  it('holds every earnable food and clothes pair exactly once', () => {
    const foods = UNLOCK_ORDER.flatMap((r) => (r.kind === 'food' ? [r.food] : []));
    const pairs = UNLOCK_ORDER.flatMap((r) => (r.kind === 'clothes' ? [r.items] : []));
    expect(foods).toEqual(earnedFoods);
    expect(pairs).toEqual([...CLOTHES_UNLOCK_ORDER]);
    const items = pairs.flat();
    expect(new Set(items).size).toBe(items.length);
    expect([...STARTING_CLOTHES, ...items].sort()).toEqual([...ITEM_IDS].sort());
  });

  it('follows build plan §1: banana → watermelon → acacia, and dresses → shirts → flower hat → shoes → necklaces → bead hat', () => {
    expect(earnedFoods).toEqual(['banana', 'watermelon', 'acacia']);
    const clothesOrder = UNLOCK_ORDER.flatMap((r) => (r.kind === 'clothes' ? [r.items[0]!.split('.').slice(0, 2).join('.')] : []));
    expect(clothesOrder).toEqual(['dress.dots', 'shirt.stripes', 'hat.flower', 'shoes.sparkle', 'necklace.beads', 'hat.beads']);
  });

  it('interleaves foods and clothes, food first', () => {
    expect(UNLOCK_ORDER.map((r) => r.kind)).toEqual(['food', 'clothes', 'food', 'clothes', 'food', 'clothes', 'clothes', 'clothes', 'clothes']);
  });

  it('every clothes present is a mommy + baby pair of the same thing', () => {
    for (const pair of CLOTHES_UNLOCK_ORDER) {
      expect(pair.map((i) => i.split('.').pop())).toEqual(['mommy', 'baby']);
      expect(pair[0]!.replace('.mommy', '')).toBe(pair[1]!.replace('.baby', ''));
    }
  });

  it('the next reward skips what is already owned (e.g. clothes from a dev hook)', () => {
    let s = fresh();
    expect(nextReward(s.inventory)).toEqual({ kind: 'food', food: 'banana' });
    s = reduce(s, { type: 'clothes/unlock', items: ['dress.dots.mommy', 'dress.dots.baby'] });
    s = { ...s, inventory: { ...s.inventory, foods: [...s.inventory.foods, 'banana'] } };
    expect(nextReward(s.inventory)).toEqual({ kind: 'food', food: 'watermelon' });
    expect(unlockedCount(s.inventory)).toBe(2);
  });
});

describe('opening a present', () => {
  it('a food goes into the basket, in basket order', () => {
    let s = reduce(fresh(), { type: 'rewards/force', now: 5 });
    expect(presentContents(s)).toEqual({ kind: 'food', food: 'banana' });
    s = reduce(s, { type: 'rewards/open' });
    expect(s.inventory.foods).toEqual(['leaves', 'apple', 'carrot', 'banana']);
    expect(s.rewards.pending).toBeNull();
    expect(presentContents(s)).toBeNull();
  });

  it('a clothes pair goes onto both racks', () => {
    let s = reduce(fresh(), { type: 'rewards/force', now: 5 });
    s = reduce(s, { type: 'rewards/open' });
    s = reduce(s, { type: 'rewards/force', now: 6 });
    s = reduce(s, { type: 'rewards/open' });
    expect(s.inventory.clothes).toEqual(expect.arrayContaining(['dress.dots.mommy', 'dress.dots.baby']));
  });

  it('no present: nothing happens', () => {
    const s = fresh();
    expect(openPresent(s)).toBe(s);
    expect(reduce(s, { type: 'rewards/open' })).toBe(s);
  });

  it('force: one at a time, and it resets the count', () => {
    const s = reduce({ ...fresh(), rewards: { metNeeds: 4, pending: null } }, { type: 'rewards/force', now: 9 });
    expect(s.rewards).toEqual({ metNeeds: 0, pending: { earnedAt: 9 } });
    expect(forcePresent(s, 10)).toBe(s);
  });

  it('holdOff starts the count again', () => {
    const s = { ...fresh(), rewards: { metNeeds: 7, pending: null } };
    expect(holdOffPresents(s).rewards.metNeeds).toBe(0);
    expect(reduce(s, { type: 'rewards/holdOff' }).rewards.metNeeds).toBe(0);
    const zero = fresh();
    expect(holdOffPresents(zero)).toBe(zero);
  });
});

describe('a full playthrough', () => {
  it('unlocks everything in order, then gives confetti', () => {
    const rng = rngFromSeed(2024);
    let s = fresh();
    const opened: Reward[] = [];
    const gaps: number[] = [];
    let sinceLast = 0;
    let now = 1_000;
    for (let met = 0; met < 400 && opened.length < UNLOCK_ORDER.length + 3; met++) {
      const id: GiraffeId = met % 2 === 0 ? 'mommy' : 'baby';
      s = meetOne(s, id, (now += 1_000), Math.floor(rng() * 0x1_0000_0000));
      sinceLast += 1;
      if (s.rewards.pending) {
        gaps.push(sinceLast);
        sinceLast = 0;
        const inside = presentContents(s)!;
        const before = s.inventory;
        s = reduce(s, { type: 'rewards/open' });
        opened.push(inside);
        if (inside.kind === 'confetti') expect(s.inventory).toBe(before);
      }
    }
    expect(opened.slice(0, UNLOCK_ORDER.length)).toEqual([...UNLOCK_ORDER]);
    expect(opened.slice(UNLOCK_ORDER.length)).toEqual([CONFETTI, CONFETTI, CONFETTI]);
    // Every present came after 6..10 met needs.
    for (const gap of gaps) {
      expect(gap).toBeGreaterThanOrEqual(PRESENT_MIN_MET_NEEDS + 1);
      expect(gap).toBeLessThanOrEqual(PRESENT_GUARANTEED_BY);
    }
    // Everything is owned.
    expect(s.inventory.foods).toEqual([...FOOD_IDS]);
    expect(s.inventory.clothes).toEqual([...ITEM_IDS]);
    expect(unlockedCount(s.inventory)).toBe(UNLOCK_ORDER.length);
    expect(nextReward(s.inventory)).toEqual(CONFETTI);
  });
});

describe('delivery gating', () => {
  const pending = (s: GameState): GameState => reduce(s, { type: 'rewards/force', now: 1 });

  it('only with a present waiting, by day, with names', () => {
    expect(deliveryBlock(fresh())).toBe('none');
    expect(deliveryBlock(pending(fresh()))).toBeNull();
    expect(deliveryBlock(pending(createDefaultState()))).toBe('unnamed');
    expect(deliveryBlock({ ...pending(fresh()), night: { startedAt: 0, sleepers: [] } })).toBe('night');
  });

  it('not while a giraffe is treated at the doctor, or bathing', () => {
    const doc = placeById('doctor').station;
    let s = pending(reduce(fresh(), forceBooBoo('mommy', 'neck', clock(1))));
    expect(deliveryBlock(s)).toBeNull(); // hurt but not at the doctor yet
    s = reduce(s, { type: 'giraffe/place', id: 'mommy', x: doc.x, y: doc.y });
    expect(deliveryBlock(s)).toBe('treatment');

    const pond = placeById('pond').station;
    let b = pending(fresh());
    b = reduce(b, { type: 'giraffe/place', id: 'baby', x: pond.x, y: pond.y });
    expect(deliveryBlock(b)).toBe('bath');
    b = reduce(b, { type: 'bath/undress', id: 'baby', slot: 'hat' });
    b = reduce(b, { type: 'giraffe/place', id: 'baby', x: 1_000, y: 950 });
    expect(deliveryBlock(b)).toBe('bath'); // her hat is still on the pile
  });
});

describe('saving (v6 → v7)', () => {
  const env = { now: 80_000, rng: () => 0.5 };
  const v6 = {
    version: 6,
    settings: { muted: false, musicVolume: 0.3, sfxVolume: 0.4 },
    giraffes: {
      mommy: { name: 'Rosie', position: { x: 800, y: 900 }, inCart: false, outfit: { hat: 'hat.sun.mommy' } },
      baby: { name: 'Dot', position: { x: 900, y: 950 }, inCart: false },
    },
    cart: { x: 1200 },
    inventory: { foods: ['leaves', 'apple', 'carrot'], clothes: [...STARTING_CLOTHES, 'dress.dots.mommy', 'dress.dots.baby'] },
    night: null,
    lastBooBooAt: null,
  };

  it('upgrades a v6 save: count 0, no present waiting, progress read from the inventory', () => {
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(7);
    const raw = MIGRATIONS[6]!(structuredClone(v6), env);
    expect(raw.rewards).toEqual({ metNeeds: 0, pending: null });
    const s = migrate(structuredClone(v6), MIGRATIONS, env);
    expect(s.version).toBe(SAVE_VERSION);
    expect(s.rewards).toEqual({ metNeeds: 0, pending: null });
    expect(s.giraffes.mommy).toMatchObject({ name: 'Rosie', outfit: { hat: 'hat.sun.mommy' } });
    // The dresses (given by a dev hook before M8) count as earned: banana is next, then the shirts.
    expect(unlockedCount(s.inventory)).toBe(1);
    expect(nextReward(s.inventory)).toEqual({ kind: 'food', food: 'banana' });
  });

  it('a waiting present, the count and earned items survive a reload', () => {
    let s = fresh();
    s = reduce(s, { type: 'rewards/force', now: 10 });
    s = reduce(s, { type: 'rewards/open' }); // banana
    for (let i = 0; i < 3; i++) s = recordMetNeeds(s, 1, 20, constant(0.99));
    let loaded = migrate(JSON.parse(JSON.stringify(s)), MIGRATIONS, env);
    expect(loaded.rewards).toEqual({ metNeeds: 3, pending: null });
    expect(loaded.inventory.foods).toContain<FoodId>('banana');
    s = reduce(s, { type: 'rewards/force', now: 30 });
    loaded = migrate(JSON.parse(JSON.stringify(s)), MIGRATIONS, env);
    expect(loaded.rewards).toEqual({ metNeeds: 0, pending: { earnedAt: 30 } });
    expect(presentContents(loaded)).toEqual({ kind: 'clothes', items: ['dress.dots.mommy', 'dress.dots.baby'] satisfies ItemId[] });
  });

  it('normalizes bad saved rewards', () => {
    expect(normalizeRewardsState(undefined, 5)).toEqual({ metNeeds: 0, pending: null });
    expect(normalizeRewardsState({ metNeeds: -3, pending: 'yes' }, 5)).toEqual({ metNeeds: 0, pending: null });
    expect(normalizeRewardsState({ metNeeds: 4.7 }, 5)).toEqual({ metNeeds: 4, pending: null });
    expect(normalizeRewardsState({ metNeeds: 99 }, 5)).toEqual({ metNeeds: PRESENT_GUARANTEED_BY - 1, pending: null });
    expect(normalizeRewardsState({ metNeeds: 2, pending: { earnedAt: 900 } }, 500)).toEqual({ metNeeds: 2, pending: { earnedAt: 500 } });
    expect(normalizeRewardsState({ pending: {} }, 500)).toEqual({ metNeeds: 0, pending: { earnedAt: 500 } });
  });

  it('unknown foods in a save are dropped, earned ones kept', () => {
    const raw = { ...structuredClone(v6), version: 7, inventory: { foods: ['leaves', 'pizza', 'acacia'], clothes: [] } };
    expect(migrate(raw, MIGRATIONS, env).inventory.foods).toEqual(['leaves', 'apple', 'carrot', 'acacia']);
  });
});
