import { describe, expect, it } from 'vitest';
import {
  applyBandage,
  bandageEndsAt,
  booBooCooldownOver,
  canGetBooBoo,
  CAUSE_SPOTS,
  expireBandages,
  forceBooBoo as giveForcedBooBoo,
  isAtDoctor,
  isAtDoctorHouse,
  isBandageOn,
  isWashed,
  kissWanted,
  markOintment,
  markWashed,
  normalizeDoctorState,
  normalizeLastBooBooAt,
  reconcileHurt,
  rollBooBoo,
  rubStroke,
  treatmentStepOf,
} from '../../src/state/doctor';
import { bandageOn, booBooChance, forceBooBoo, holdOffBooBoos } from '../../src/state/doctorActions';
import { lightsOff } from '../../src/state/bedtimeActions';
import { createNeedsState } from '../../src/state/needs';
import { forceNeed, needsTick } from '../../src/state/needsActions';
import { createDefaultState, migrate, MIGRATIONS, SAVE_VERSION, type GameState, type GiraffeId } from '../../src/state/schema';
import { reduce } from '../../src/state/store';
import { CART_SEATS } from '../../src/state/world';
import {
  BOOBOO_CHANCE_SLIDE_TRIP,
  BOOBOO_CHANCE_TREE_BARK_MEAL,
  BOOBOO_MIN_INTERVAL_MS,
  DOCTOR_BANDAGE_STAY_MS,
  DOCTOR_WASH_MAX_STEP_PX,
  DOCTOR_WASH_RUB_PX,
  NEED_INTERVAL_MAX_MS,
} from '../../src/tuning';
import { placeById } from '../../src/world/places';

const clock = (now: number, seed = 1) => ({ now: () => now, seed: () => seed });
const doctor = placeById('doctor');
/** A fresh day: needs far in the future. */
const fresh = (): GameState => createDefaultState({ now: 0, rng: () => 0.99 });
const at = (state: GameState, id: GiraffeId, x = doctor.station.x): GameState =>
  reduce(state, { type: 'giraffe/place', id, x, y: doctor.station.y });

/** Rolls a mishap with seeds 0..n-1 and counts the boo-boos. */
function countBooBoos(cause: 'bark' | 'slide', n: number): number {
  let hits = 0;
  for (let seed = 0; seed < n; seed++) {
    if (reduce(fresh(), booBooChance('mommy', cause, clock(1_000, seed))).giraffes.mommy.doctor.booboo) hits++;
  }
  return hits;
}

/** The first seed that gives a boo-boo for `cause` (at time 1_000 on a fresh save). */
function hitSeed(cause: 'bark' | 'slide'): number {
  for (let seed = 0; seed < 10_000; seed++) {
    if (reduce(fresh(), booBooChance('mommy', cause, clock(1_000, seed))).giraffes.mommy.doctor.booboo) return seed;
  }
  throw new Error('no seed hits');
}

describe('boo-boo chance', () => {
  it('is deterministic: the same state + action gives the same result', () => {
    const seed = hitSeed('bark');
    const a = reduce(fresh(), booBooChance('baby', 'bark', clock(1_000, seed)));
    const b = reduce(fresh(), booBooChance('baby', 'bark', clock(1_000, seed)));
    expect(a).toEqual(b);
    expect(a.giraffes.baby.doctor.booboo).not.toBeNull();
  });

  it('happens about as often as tuned (5% per tree-bark meal, 10% per slide trip)', () => {
    const n = 4_000;
    expect(Math.abs(countBooBoos('bark', n) / n - BOOBOO_CHANCE_TREE_BARK_MEAL)).toBeLessThan(0.015);
    expect(Math.abs(countBooBoos('slide', n) / n - BOOBOO_CHANCE_SLIDE_TRIP)).toBeLessThan(0.02);
  });

  it('a miss changes nothing (same object)', () => {
    const s = fresh();
    expect(rollBooBoo(s, 'mommy', 'bark', 1_000, () => 0.99)).toBe(s);
  });

  it('a hit marks the giraffe, shows "ouch" and starts the cooldown', () => {
    const s = rollBooBoo(fresh(), 'baby', 'slide', 1_000, () => 0);
    expect(s.giraffes.baby.doctor.booboo).toEqual({ spot: CAUSE_SPOTS.slide[0], cause: 'slide', at: 1_000, step: 'wash' });
    expect(s.giraffes.baby.needs).toMatchObject({ active: 'hurt', activeSince: 1_000 });
    expect(s.lastBooBooAt).toBe(1_000);
    expect(s.giraffes.mommy).toEqual(fresh().giraffes.mommy);
  });

  it('bark scratches the neck or side, a slide bumps a leg', () => {
    for (const r of [0, 0.03]) {
      const bark = rollBooBoo(fresh(), 'mommy', 'bark', 1, sequence([r, 0.7])).giraffes.mommy.doctor.booboo!;
      expect(bark.spot).toBe('side');
      const slide = rollBooBoo(fresh(), 'mommy', 'slide', 1, sequence([r, 0.2])).giraffes.mommy.doctor.booboo!;
      expect(slide.spot).toBe('frontLeg');
    }
  });

  it('replaces another need (one bubble at a time)', () => {
    const bored = reduce(fresh(), forceNeed('mommy', 'bored', clock(10)));
    expect(rollBooBoo(bored, 'mommy', 'bark', 20, () => 0).giraffes.mommy.needs.active).toBe('hurt');
  });

  it('at most one per 10 minutes, for both giraffes together', () => {
    const first = rollBooBoo(fresh(), 'mommy', 'bark', 1_000, () => 0);
    expect(rollBooBoo(first, 'baby', 'slide', 1_000 + BOOBOO_MIN_INTERVAL_MS - 1, () => 0)).toBe(first);
    const second = rollBooBoo(first, 'baby', 'slide', 1_000 + BOOBOO_MIN_INTERVAL_MS, () => 0);
    expect(second.giraffes.baby.doctor.booboo).not.toBeNull();
    expect(second.lastBooBooAt).toBe(1_000 + BOOBOO_MIN_INTERVAL_MS);
    expect(booBooCooldownOver(null, 0)).toBe(true);
  });

  it('holdOff starts the cooldown without a boo-boo (dev/test hook)', () => {
    const s = reduce(fresh(), holdOffBooBoos(clock(500)));
    expect(s.lastBooBooAt).toBe(500);
    expect(s.giraffes).toEqual(fresh().giraffes);
    expect(rollBooBoo(s, 'mommy', 'slide', 500 + BOOBOO_MIN_INTERVAL_MS - 1, () => 0)).toBe(s);
    expect(reduce(s, holdOffBooBoos(clock(500)))).toBe(s);
  });

  it('never on a giraffe already hurt or wearing a bandage, and never at night', () => {
    const later = 1_000 + BOOBOO_MIN_INTERVAL_MS * 3;
    const hurt = { ...rollBooBoo(fresh(), 'mommy', 'bark', 1_000, () => 0), lastBooBooAt: null };
    expect(canGetBooBoo(hurt, 'mommy', later)).toBe(false);
    expect(canGetBooBoo(hurt, 'baby', later)).toBe(true);
    const bandaged = treatAll(at(hurt, 'mommy'), 'mommy', 2_000);
    expect(bandaged.giraffes.mommy.doctor.bandage).not.toBeNull();
    expect(canGetBooBoo({ ...bandaged, lastBooBooAt: null }, 'mommy', 3_000)).toBe(false);
    const night = reduce(fresh(), lightsOff(clock(5)));
    expect(rollBooBoo(night, 'baby', 'slide', 10, () => 0)).toBe(night);
  });

  it('a forced boo-boo ignores chance and cooldown and does not start the cooldown', () => {
    const s = reduce(fresh(), forceBooBoo('baby', 'backLeg', clock(50)));
    expect(s.giraffes.baby.doctor.booboo).toEqual({ spot: 'backLeg', cause: 'slide', at: 50, step: 'wash' });
    expect(s.giraffes.baby.needs.active).toBe('hurt');
    expect(s.lastBooBooAt).toBeNull();
    expect(giveForcedBooBoo(s, 'mommy', 'neck', 60).giraffes.mommy.doctor.booboo?.cause).toBe('bark');
  });

  it('forcing the plain "hurt" need also gives a mark that can be treated', () => {
    const s = reduce(fresh(), forceNeed('mommy', 'hurt', clock(40)));
    expect(s.giraffes.mommy.doctor.booboo).toMatchObject({ spot: 'neck', step: 'wash', at: 40 });
    // Forcing it again keeps the same mark.
    expect(reduce(s, forceNeed('mommy', 'hurt', clock(50)))).toBe(s);
  });
});

function sequence(values: number[]): () => number {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)]!;
}

/** Wash, ointment, bandage at time `now`. */
function treatAll(state: GameState, id: GiraffeId, now: number): GameState {
  let s = reduce(state, { type: 'doctor/washed', id });
  s = reduce(s, { type: 'doctor/ointment', id });
  return reduce(s, bandageOn(id, clock(now, 3)));
}

describe('treatment at the doctor house', () => {
  const hurtBaby = (): GameState => reduce(fresh(), forceBooBoo('baby', 'frontLeg', clock(100)));

  it('only at the doctor house, standing on the ground (not in the cart)', () => {
    const s = hurtBaby();
    expect(treatmentStepOf(s.giraffes.baby)).toBeNull();
    expect(reduce(s, { type: 'doctor/washed', id: 'baby' })).toBe(s);
    const there = at(s, 'baby');
    expect(isAtDoctor(there.giraffes.baby)).toBe(true);
    expect(treatmentStepOf(there.giraffes.baby)).toBe('wash');
    const riding = reduce(there, { type: 'giraffe/enterCart', id: 'baby' });
    expect(isAtDoctor(riding.giraffes.baby)).toBe(false);
    expect(reduce(riding, { type: 'doctor/washed', id: 'baby' })).toBe(riding);
  });

  it('steps go in order: wash → ointment → bandage', () => {
    let s = at(hurtBaby(), 'baby');
    expect(reduce(s, { type: 'doctor/ointment', id: 'baby' })).toBe(s);
    expect(reduce(s, bandageOn('baby', clock(200)))).toBe(s);
    s = reduce(s, { type: 'doctor/washed', id: 'baby' });
    expect(s.giraffes.baby.doctor.booboo?.step).toBe('ointment');
    expect(reduce(s, { type: 'doctor/washed', id: 'baby' })).toBe(s);
    s = reduce(s, { type: 'doctor/ointment', id: 'baby' });
    expect(s.giraffes.baby.doctor.booboo?.step).toBe('bandage');
    expect(s.giraffes.baby.needs.active).toBe('hurt');
    // Treatment steps are pure helpers too.
    expect(markOintment(markWashed(at(hurtBaby(), 'baby'), 'baby'), 'baby').giraffes.baby.doctor.booboo?.step).toBe('bandage');
  });

  it('the bandage takes the boo-boo away, meets "hurt" and stays on for a while', () => {
    const s = treatAll(at(hurtBaby(), 'baby'), 'baby', 5_000);
    expect(s.giraffes.baby.doctor).toEqual({ booboo: null, bandage: { spot: 'frontLeg', appliedAt: 5_000 } });
    expect(s.giraffes.baby.needs).toMatchObject({ active: null, lastResolved: 'hurt' });
    expect(s.giraffes.baby.needs.nextNeedAt).toBeGreaterThan(5_000);
    expect(bandageEndsAt(s.giraffes.baby.doctor.bandage!)).toBe(5_000 + DOCTOR_BANDAGE_STAY_MS);
    expect(isBandageOn(s.giraffes.baby.doctor.bandage, 5_000 + DOCTOR_BANDAGE_STAY_MS - 1)).toBe(true);
    expect(isBandageOn(s.giraffes.baby.doctor.bandage, 5_000 + DOCTOR_BANDAGE_STAY_MS)).toBe(false);
  });

  it('a treatment meets only "hurt": a need forced over it stays', () => {
    let s = at(hurtBaby(), 'baby');
    s = reduce(s, forceNeed('baby', 'hungry', clock(150)));
    s = treatAll(s, 'baby', 300);
    expect(s.giraffes.baby.doctor.booboo).toBeNull();
    expect(s.giraffes.baby.needs.active).toBe('hungry');
  });

  it('needs/tick takes the bandage off once its time is up (day or night)', () => {
    const s = treatAll(at(hurtBaby(), 'baby'), 'baby', 5_000);
    const ends = 5_000 + DOCTOR_BANDAGE_STAY_MS;
    expect(reduce(s, needsTick(clock(ends - 1))).giraffes.baby.doctor.bandage).not.toBeNull();
    expect(reduce(s, needsTick(clock(ends))).giraffes.baby.doctor.bandage).toBeNull();
    const night = reduce(s, lightsOff(clock(ends - 10)));
    expect(reduce(night, needsTick(clock(ends))).giraffes.baby.doctor.bandage).toBeNull();
    expect(expireBandages(s, 0)).toBe(s);
  });

  it('a new boo-boo replaces a bandage', () => {
    const s = treatAll(at(hurtBaby(), 'baby'), 'baby', 5_000);
    const again = reduce(s, forceBooBoo('baby', 'neck', clock(6_000)));
    expect(again.giraffes.baby.doctor).toEqual({ booboo: { spot: 'neck', cause: 'bark', at: 6_000, step: 'wash' }, bandage: null });
  });

  it('applyBandage resolves with the rng it is given (deterministic)', () => {
    let s = at(hurtBaby(), 'baby');
    s = markOintment(markWashed(s, 'baby'), 'baby');
    expect(applyBandage(s, 'baby', 900, () => 0.25)).toEqual(applyBandage(s, 'baby', 900, () => 0.25));
  });
});

describe("mommy's kiss", () => {
  const hurtBabyAtDoctor = (): GameState => at(reduce(fresh(), forceBooBoo('baby', 'side', clock(100))), 'baby');

  it('is wanted while the hurt baby waits to be washed and mommy is at the doctor house', () => {
    const s = hurtBabyAtDoctor();
    expect(kissWanted(s)).toBe(false); // mommy is home at the barn
    const both = at(s, 'mommy', doctor.station.x - 200);
    expect(kissWanted(both)).toBe(true);
    expect(kissWanted(reduce(both, { type: 'doctor/washed', id: 'baby' }))).toBe(false);
  });

  it('counts mommy riding in the cart parked at the doctor house', () => {
    let s = hurtBabyAtDoctor();
    s = reduce(s, { type: 'cart/move', x: doctor.x - CART_SEATS.mommy });
    s = reduce(s, { type: 'giraffe/enterCart', id: 'mommy' });
    expect(isAtDoctorHouse(s.giraffes.mommy, 'mommy', s.cart.x)).toBe(true);
    expect(kissWanted(s)).toBe(true);
  });

  it('is not wanted for a hurt mommy', () => {
    let s = at(reduce(fresh(), forceBooBoo('mommy', 'neck', clock(100))), 'mommy');
    s = at(s, 'baby', doctor.station.x + 200);
    expect(kissWanted(s)).toBe(false);
  });
});

describe('washing with the brush', () => {
  const mark = { x: 500, y: 500 };

  it('counts moves that end on the mark, capped per move', () => {
    expect(rubStroke({ x: 440, y: 500 }, { x: 500, y: 500 }, mark, 90)).toBe(60);
    expect(rubStroke({ x: 500, y: 500 }, { x: 700, y: 500 }, mark, 90)).toBe(0);
    expect(rubStroke({ x: 0, y: 500 }, { x: 520, y: 500 }, mark, 90)).toBe(DOCTOR_WASH_MAX_STEP_PX);
  });

  it('is done after DOCTOR_WASH_RUB_PX of rubbing', () => {
    let rubbed = 0;
    let p = { x: 460, y: 500 };
    let moves = 0;
    while (!isWashed(rubbed)) {
      const next = { x: p.x === 460 ? 540 : 460, y: 500 };
      rubbed += rubStroke(p, next, mark, 90);
      p = next;
      moves++;
    }
    expect(moves).toBe(Math.ceil(DOCTOR_WASH_RUB_PX / 80));
  });
});

describe('saving (v5 → v6)', () => {
  const env = { now: 50_000, rng: () => 0.5 };
  const v5 = {
    version: 5,
    settings: { muted: false, musicVolume: 0.3, sfxVolume: 0.4 },
    giraffes: {
      mommy: { name: 'Rosie', position: { x: 800, y: 900 }, inCart: false, outfit: { hat: 'hat.sun.mommy' } },
      baby: { name: 'Dot', position: { x: 900, y: 950 }, inCart: false },
    },
    cart: { x: 1200 },
    night: null,
  };

  it('upgrades a v5 save: no boo-boos, no bandages, no cooldown', () => {
    const result = migrate(structuredClone(v5), MIGRATIONS, env);
    expect(result.version).toBe(SAVE_VERSION);
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(6);
    expect(result.lastBooBooAt).toBeNull();
    expect(result.giraffes.mommy.doctor).toEqual({ booboo: null, bandage: null });
    expect(result.giraffes.baby.doctor).toEqual({ booboo: null, bandage: null });
    expect(result.giraffes.mommy).toMatchObject({ name: 'Rosie', outfit: { hat: 'hat.sun.mommy' } });
  });

  it('the step itself adds the doctor state', () => {
    const raw = MIGRATIONS[5]!(structuredClone(v5), env);
    expect(raw).toMatchObject({ lastBooBooAt: null, cart: { x: 1200 } });
    expect((raw.giraffes as Record<string, unknown>).baby).toMatchObject({ name: 'Dot', doctor: { booboo: null, bandage: null } });
  });

  it('a v5 save with a dev-forced "hurt" need gets a mark to treat', () => {
    const raw = structuredClone(v5) as Record<string, unknown>;
    (raw.giraffes as Record<string, Record<string, unknown>>).baby!.needs = { active: 'hurt', activeSince: 40_000, nextNeedAt: 60_000 };
    const result = migrate(raw, MIGRATIONS, env);
    expect(result.giraffes.baby.doctor.booboo).toEqual({ spot: 'neck', cause: 'bark', at: 40_000, step: 'wash' });
  });

  it('round-trips a boo-boo mid-treatment, a bandage and the last boo-boo time', () => {
    let s = createDefaultState(env);
    s = reduce(s, forceBooBoo('baby', 'backLeg', clock(45_000)));
    s = at(s, 'baby');
    s = reduce(s, { type: 'doctor/washed', id: 'baby' });
    s = rollBooBoo(s, 'mommy', 'bark', 46_000, () => 0);
    s = treatAll(at(s, 'mommy', doctor.station.x - 200), 'mommy', 47_000);
    expect(s.lastBooBooAt).toBe(46_000);
    const loaded = migrate(JSON.parse(JSON.stringify(s)), MIGRATIONS, env);
    expect(loaded.giraffes.baby.doctor.booboo).toEqual({ spot: 'backLeg', cause: 'slide', at: 45_000, step: 'ointment' });
    expect(loaded.giraffes.baby.needs.active).toBe('hurt');
    expect(loaded.giraffes.mommy.doctor.bandage).toEqual({ spot: CAUSE_SPOTS.bark[0], appliedAt: 47_000 });
    expect(loaded.lastBooBooAt).toBe(46_000);
    expect(loaded).toEqual(s);
  });

  it('repairs malformed doctor state', () => {
    const now = 10_000;
    expect(normalizeDoctorState('ouch', now)).toEqual({ booboo: null, bandage: null });
    expect(normalizeDoctorState({ booboo: { spot: 'tail' } }, now).booboo).toBeNull();
    expect(normalizeDoctorState({ booboo: { spot: 'frontLeg', step: 'surgery', cause: 'shark', at: 'x' } }, now).booboo).toEqual({
      spot: 'frontLeg',
      cause: 'slide',
      at: now,
      step: 'wash',
    });
    // A time in the future (the clock went backwards) becomes now.
    expect(normalizeDoctorState({ booboo: { spot: 'neck', at: 99_999, step: 'bandage', cause: 'bark' } }, now).booboo?.at).toBe(now);
    expect(normalizeDoctorState({ bandage: { spot: 'neck', appliedAt: 99_999 } }, now).bandage).toEqual({ spot: 'neck', appliedAt: now });
    // A bandage that came off while the app was closed is gone.
    expect(normalizeDoctorState({ bandage: { spot: 'neck', appliedAt: now - DOCTOR_BANDAGE_STAY_MS } }, now).bandage).toBeNull();
    expect(normalizeDoctorState({ bandage: { spot: 'neck' } }, now).bandage).toBeNull();
    expect(normalizeLastBooBooAt('yesterday', now)).toBeNull();
    expect(normalizeLastBooBooAt(99_999, now)).toBe(now);
    expect(normalizeLastBooBooAt(5, now)).toBe(5);
  });

  it('keeps the mark and the "ouch" bubble together', () => {
    const needs = createNeedsState(0, () => 0.5);
    const booboo = { spot: 'side' as const, cause: 'bark' as const, at: 7, step: 'ointment' as const };
    expect(reconcileHurt(needs, { booboo, bandage: null }, 10).needs).toMatchObject({ active: 'hurt', activeSince: 7 });
    const dirty = { ...needs, active: 'dirty' as const, activeSince: 3 };
    expect(reconcileHurt(dirty, { booboo, bandage: null }, 10).needs).toBe(dirty);
    const none = { booboo: null, bandage: null };
    expect(reconcileHurt(needs, none, 10).doctor).toBe(none);
  });

  it('a fresh save has no boo-boos and a needs timer as before', () => {
    const s = fresh();
    expect(s.lastBooBooAt).toBeNull();
    expect(s.giraffes.mommy.needs.nextNeedAt).toBeLessThanOrEqual(NEED_INTERVAL_MAX_MS);
  });
});
