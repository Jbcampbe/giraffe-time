import { describe, expect, it } from 'vitest';
import { activityDone, forceNeed } from '../../src/state/needsActions';
import { ALLOWED_NEEDS, ACTIVITY_RESOLVES } from '../../src/state/needs';
import {
  addPlay,
  angleToward,
  ballRollTarget,
  ballTapSpeed,
  canJoin,
  fitsStation,
  isAtPlayground,
  isSwinging,
  NO_PLAY,
  nudgeSpot,
  pickNudger,
  PLAYGROUND,
  pullSwing,
  pushSwing,
  rectContains,
  rollHatTilt,
  seatPoint,
  STATION_IDS,
  stationAt,
  stationCapacity,
  stationSpot,
  stepSwing,
  SWING_AT_REST,
  swingAngle,
  swingFor,
} from '../../src/state/playground';
import { rngFromSeed } from '../../src/state/rng';
import { createDefaultState, GIRAFFE_IDS } from '../../src/state/schema';
import { reduce } from '../../src/state/store';
import { isValidGiraffeSpot } from '../../src/state/world';
import {
  BALL_MAX_ROLL_PX,
  HAT_TILT_CHANCE,
  PLAY_RESOLVE_MS,
  PLAY_RESOLVE_PLAYS,
  SWING_MAX_DEGREES,
  SWING_MOVING_DEGREES,
  SWING_PERIOD_MS,
  SWING_PUSH_DEGREES,
} from '../../src/tuning';
import { placeAt, placeById } from '../../src/world/places';

const clock = (now: number, seed = 1) => ({ now: () => now, seed: () => seed });
const center = (r: { x: number; y: number; width: number; height: number }) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

describe('playground layout', () => {
  it('every station is in the playground, and every drop zone is too', () => {
    const pg = placeById('playground');
    for (const station of STATION_IDS) {
      const zone = PLAYGROUND.zones[station];
      expect(placeAt(center(zone).x)?.id).toBe('playground');
      expect(zone.width).toBeGreaterThanOrEqual(64);
      expect(zone.height).toBeGreaterThanOrEqual(64);
    }
    expect(Math.abs(PLAYGROUND.ball.home.x - pg.x)).toBeLessThan(pg.width / 2);
  });

  it('drop zones never overlap', () => {
    for (const a of STATION_IDS) {
      for (const b of STATION_IDS) {
        if (a === b) continue;
        const ra = PLAYGROUND.zones[a];
        const rb = PLAYGROUND.zones[b];
        const overlap = ra.x < rb.x + rb.width && rb.x < ra.x + ra.width && ra.y < rb.y + rb.height && rb.y < ra.y + ra.height;
        expect(overlap, `${a} / ${b}`).toBe(false);
      }
    }
  });

  it('station spots are on the ground band (where a giraffe is saved as standing)', () => {
    for (const station of STATION_IDS) {
      const spot = stationSpot(station);
      expect(isValidGiraffeSpot(spot), station).toBe(true);
    }
  });

  it('the slide goes down, and the swing seats hang at the back row', () => {
    expect(PLAYGROUND.slide.bottom.y).toBeGreaterThan(PLAYGROUND.slide.top.y);
    expect(PLAYGROUND.slide.bottom.x).toBeGreaterThan(PLAYGROUND.slide.top.x);
    for (const s of [PLAYGROUND.swings.big, PLAYGROUND.swings.small]) {
      expect(isValidGiraffeSpot(seatPoint(s, 0))).toBe(true);
    }
    expect(PLAYGROUND.swings.big.seatWidth).toBeGreaterThan(PLAYGROUND.swings.small.seatWidth);
  });

  it('rectContains', () => {
    const r = { x: 0, y: 0, width: 10, height: 10 };
    expect(rectContains(r, { x: 5, y: 5 })).toBe(true);
    expect(rectContains(r, { x: 11, y: 5 })).toBe(false);
  });
});

describe('who fits where', () => {
  it('the big swing is mommy\'s and the little one is baby\'s', () => {
    expect(swingFor('mommy')).toBe('big');
    expect(swingFor('baby')).toBe('small');
    expect(fitsStation('swing:big', 'mommy')).toBe(true);
    expect(fitsStation('swing:big', 'baby')).toBe(false);
    expect(fitsStation('swing:small', 'baby')).toBe(true);
    expect(fitsStation('swing:small', 'mommy')).toBe(false);
    for (const id of GIRAFFE_IDS) {
      for (const s of ['slide', 'trampoline', 'merry'] as const) expect(fitsStation(s, id)).toBe(true);
    }
  });

  it('one at a time, except the merry-go-round (both fit)', () => {
    expect(stationCapacity('merry')).toBe(2);
    expect(stationCapacity('slide')).toBe(1);
    expect(canJoin('slide', 'baby', ['mommy'])).toBe(false);
    expect(canJoin('slide', 'baby', [])).toBe(true);
    // Already on it (being moved): still fits.
    expect(canJoin('trampoline', 'baby', ['baby'])).toBe(true);
    expect(canJoin('merry', 'baby', ['mommy'])).toBe(true);
    expect(canJoin('swing:small', 'mommy', [])).toBe(false);
  });

  it('stationAt maps a drop point to a station, respecting size and who is already there', () => {
    for (const station of STATION_IDS) {
      const p = center(PLAYGROUND.zones[station]);
      const who = station === 'swing:small' ? 'baby' : 'mommy';
      expect(stationAt(p, who)).toBe(station);
    }
    expect(stationAt(center(PLAYGROUND.zones['swing:small']), 'mommy')).toBeNull();
    expect(stationAt(center(PLAYGROUND.zones.slide), 'baby', { slide: ['mommy'] })).toBeNull();
    expect(stationAt(center(PLAYGROUND.zones.merry), 'baby', { merry: ['mommy'] })).toBe('merry');
    // Plain ground, other places, and junk.
    expect(stationAt({ x: placeById('playground').x, y: 1060 }, 'mommy')).toBeNull();
    expect(stationAt({ x: 800, y: 600 }, 'mommy')).toBeNull();
    expect(stationAt({ x: Number.NaN, y: 600 }, 'mommy')).toBeNull();
  });

  it('isAtPlayground: standing within the playground, not riding in the cart', () => {
    const g = { position: stationSpot('trampoline'), inCart: false };
    expect(isAtPlayground(g)).toBe(true);
    expect(isAtPlayground({ ...g, inCart: true })).toBe(false);
    expect(isAtPlayground({ position: placeById('pond').station, inCart: false })).toBe(false);
  });
});

describe('playing meets "bored"', () => {
  it('"bored" can now appear (the playground exists)', () => {
    expect(ALLOWED_NEEDS).toContain('bored');
    expect(ACTIVITY_RESOLVES.play).toBe('bored');
  });

  it('a finished play (or enough swinging) counts as a full play, then progress starts over', () => {
    const rule = { plays: 2, ms: 1000 };
    const one = addPlay(NO_PLAY, { plays: 1 }, rule);
    expect(one).toEqual({ progress: { plays: 1, ms: 0 }, done: false });
    expect(addPlay(one.progress, { plays: 1 }, rule)).toEqual({ progress: NO_PLAY, done: true });
    const swing = addPlay(NO_PLAY, { ms: 600 }, rule);
    expect(swing.done).toBe(false);
    expect(addPlay(swing.progress, { ms: 400 }, rule).done).toBe(true);
    // Junk is ignored.
    expect(addPlay(NO_PLAY, { plays: -3, ms: Number.NaN }, rule)).toEqual({ progress: NO_PLAY, done: false });
  });

  it('with the default tuning, one slide trip (etc.) or PLAY_RESOLVE_MS of swinging is enough', () => {
    expect(addPlay(NO_PLAY, { plays: PLAY_RESOLVE_PLAYS }).done).toBe(true);
    expect(addPlay(NO_PLAY, { ms: PLAY_RESOLVE_MS - 1 }).done).toBe(false);
    expect(addPlay(NO_PLAY, { ms: PLAY_RESOLVE_MS }).done).toBe(true);
  });

  it("activityDone 'play' clears a bored giraffe (and leaves a hungry one alone)", () => {
    let s = reduce(createDefaultState(), forceNeed('baby', 'bored', clock(5)));
    s = reduce(s, forceNeed('mommy', 'hungry', clock(5)));
    expect(s.giraffes.baby.needs.active).toBe('bored');
    const played = reduce(s, activityDone('baby', 'play', clock(10)));
    expect(played.giraffes.baby.needs).toMatchObject({ active: null, lastResolved: 'bored' });
    expect(played.giraffes.baby.needs.nextNeedAt).toBeGreaterThan(10);
    expect(reduce(played, activityDone('mommy', 'play', clock(11)))).toBe(played);
  });
});

describe('the hat-tilt gag', () => {
  it('needs a hat', () => {
    for (let seed = 0; seed < 50; seed++) expect(rollHatTilt(seed, false, 1)).toBe(false);
  });

  it('is deterministic per seed and follows the chance', () => {
    expect(rollHatTilt(42, true)).toBe(rngFromSeed(42)() < HAT_TILT_CHANCE);
    expect(rollHatTilt(42, true)).toBe(rollHatTilt(42, true));
    expect(rollHatTilt(7, true, 0)).toBe(false);
    expect(rollHatTilt(7, true, 1)).toBe(true);
    let tilts = 0;
    const n = 4000;
    for (let seed = 0; seed < n; seed++) if (rollHatTilt(seed * 7919, true)) tilts++;
    expect(tilts / n).toBeGreaterThan(HAT_TILT_CHANCE - 0.03);
    expect(tilts / n).toBeLessThan(HAT_TILT_CHANCE + 0.03);
  });
});

describe('swings', () => {
  it('a push from rest starts it swinging; pushes add up to a max', () => {
    expect(isSwinging(SWING_AT_REST)).toBe(false);
    let s = pushSwing(SWING_AT_REST);
    expect(s.amplitude).toBe(SWING_PUSH_DEGREES);
    expect(isSwinging(s)).toBe(SWING_PUSH_DEGREES >= SWING_MOVING_DEGREES);
    for (let i = 0; i < 20; i++) s = pushSwing(s);
    expect(s.amplitude).toBe(SWING_MAX_DEGREES);
  });

  it('swings back and forth, squeaking ("turned") at each end, and slowly dies down', () => {
    let s = pushSwing(SWING_AT_REST);
    let turns = 0;
    let maxAngle = 0;
    let minAngle = 0;
    const step = 20;
    for (let t = 0; t < SWING_PERIOD_MS; t += step) {
      const r = stepSwing(s, step);
      s = r.motion;
      if (r.turned) turns++;
      maxAngle = Math.max(maxAngle, swingAngle(s));
      minAngle = Math.min(minAngle, swingAngle(s));
    }
    expect(turns).toBe(2);
    expect(maxAngle).toBeGreaterThan(SWING_PUSH_DEGREES * 0.8);
    expect(minAngle).toBeLessThan(-SWING_PUSH_DEGREES * 0.8);
    expect(s.amplitude).toBeLessThan(SWING_PUSH_DEGREES);
    for (let i = 0; i < 2000; i++) s = stepSwing(s, 100).motion;
    expect(s).toEqual(SWING_AT_REST);
  });

  it('a pull-back holds the seat at an angle; letting go swings from there', () => {
    const pulled = pullSwing(20);
    expect(swingAngle(pulled)).toBeCloseTo(20);
    expect(swingAngle(pullSwing(-15))).toBeCloseTo(-15);
    expect(pullSwing(500).amplitude).toBe(SWING_MAX_DEGREES);
    expect(pullSwing(Number.NaN)).toEqual(SWING_AT_REST);
    const later = stepSwing(pulled, SWING_PERIOD_MS / 2).motion;
    expect(swingAngle(later)).toBeLessThan(0);
  });

  it('angleToward / seatPoint agree', () => {
    const swing = PLAYGROUND.swings.big;
    expect(angleToward(swing.pivot, seatPoint(swing, 0))).toBeCloseTo(0);
    expect(angleToward(swing.pivot, seatPoint(swing, 25))).toBeCloseTo(25);
    expect(seatPoint(swing, 10).x).toBeGreaterThan(swing.pivot.x);
  });
});

describe('ball', () => {
  const { minX, maxX, home } = PLAYGROUND.ball;

  it('rolls further the harder it is flicked, capped', () => {
    const soft = ballRollTarget(home.x, 300);
    const hard = ballRollTarget(home.x, 900);
    expect(soft.x).toBeGreaterThan(home.x);
    expect(hard.x).toBeGreaterThan(soft.x);
    expect(ballRollTarget(home.x, -900).x).toBeLessThan(home.x);
    expect(ballRollTarget(home.x, 0)).toEqual({ x: home.x, bounced: false });
    expect(Math.abs(ballRollTarget(home.x, 1e9).x - home.x)).toBeLessThanOrEqual(BALL_MAX_ROLL_PX);
  });

  it('bounces off the playground ends and always stays inside', () => {
    const r = ballRollTarget(maxX - 50, 1e6);
    expect(r.bounced).toBe(true);
    expect(r.x).toBeGreaterThanOrEqual(minX);
    expect(r.x).toBeLessThanOrEqual(maxX);
    const l = ballRollTarget(minX + 10, -1e6);
    expect(l.bounced).toBe(true);
    expect(l.x).toBeGreaterThanOrEqual(minX);
    expect(ballRollTarget(Number.NaN, Number.NaN)).toEqual({ x: home.x, bounced: false });
  });

  it('a tap kicks it toward the far side', () => {
    expect(ballTapSpeed(home.x - 100, 500)).toBe(500);
    expect(ballTapSpeed(home.x + 100, 500)).toBe(-500);
  });

  it('the nearest free giraffe fetches it, from the far side, facing home', () => {
    expect(pickNudger(4000, [])).toBeNull();
    expect(pickNudger(4000, [{ id: 'mommy', x: 4600 }, { id: 'baby', x: 4100 }])).toBe('baby');
    const right = nudgeSpot(home.x + 200, 'baby');
    expect(right.x).toBeGreaterThan(home.x + 200);
    expect(right.facing).toBe(-1);
    const left = nudgeSpot(home.x - 200, 'mommy');
    expect(left.x).toBeLessThan(home.x - 200);
    expect(left.facing).toBe(1);
    expect(isValidGiraffeSpot(left)).toBe(true);
  });
});
