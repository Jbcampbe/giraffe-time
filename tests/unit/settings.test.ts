import { describe, expect, it } from 'vitest';
import type { Clock } from '../../src/state/clock';
import { booBooChance } from '../../src/state/doctorActions';
import { activityDone, forceNeed, needsTick } from '../../src/state/needsActions';
import { metNeedsUntilGuaranteed, presentChance, recordMetNeeds } from '../../src/state/rewards';
import { createDefaultState, migrate, MIGRATIONS, SAVE_VERSION, type GameState } from '../../src/state/schema';
import {
  createDefaultSettings,
  maxNeedWaitMs,
  needIntervalScale,
  normalizeSettings,
  stretchNeedTimer,
} from '../../src/state/settings';
import { reduce } from '../../src/state/store';
import {
  DEFAULT_MUSIC_VOLUME,
  DEFAULT_SFX_VOLUME,
  NEED_INTERVAL_MAX_MS,
  NEED_INTERVAL_MIN_MS,
  NEED_SLOWER_SCALE,
  PRESENT_CHANCE,
  PRESENT_GUARANTEED_BY,
  PRESENT_MORE_CHANCE,
  PRESENT_MORE_GUARANTEED_BY,
  PRESENT_MORE_MIN_MET_NEEDS,
} from '../../src/tuning';

const clock = (now: number, seed = 1): Clock => ({ now: () => now, seed: () => seed });

describe('settings defaults and normalize', () => {
  it('defaults are the normal game; reduce motion follows the device on a fresh save', () => {
    expect(createDefaultSettings()).toEqual({
      muted: false,
      musicVolume: DEFAULT_MUSIC_VOLUME,
      sfxVolume: DEFAULT_SFX_VOLUME,
      reduceMotion: false,
      needPace: 'normal',
      booBoos: true,
      presents: 'normal',
    });
    expect(createDefaultSettings(true).reduceMotion).toBe(true);
    expect(createDefaultState().settings).toEqual(createDefaultSettings());
    expect(createDefaultState({ now: 0, rng: () => 0.5, prefersReducedMotion: true }).settings.reduceMotion).toBe(true);
  });

  it('keeps good values and repairs bad ones', () => {
    const good = { muted: true, musicVolume: 0.2, sfxVolume: 0.3, reduceMotion: true, needPace: 'slower', booBoos: false, presents: 'more' };
    expect(normalizeSettings(good)).toEqual(good);
    expect(normalizeSettings({ reduceMotion: 'yes', needPace: 'fast', booBoos: 0, presents: null, musicVolume: -3 })).toEqual({
      ...createDefaultSettings(),
      musicVolume: 0,
    });
    expect(normalizeSettings('junk')).toEqual(createDefaultSettings());
  });

  it('a saved reduce-motion setting wins over the device preference', () => {
    const env = { now: 0, rng: () => 0.5, prefersReducedMotion: true };
    const saved = createDefaultState();
    saved.settings.reduceMotion = false;
    expect(migrate(JSON.parse(JSON.stringify(saved)), MIGRATIONS, env).settings.reduceMotion).toBe(false);
    // A current-version save missing the field gets the device preference.
    expect(migrate({ version: SAVE_VERSION, settings: {} }, MIGRATIONS, env).settings.reduceMotion).toBe(true);
  });

  it('round-trips every setting', () => {
    const state = createDefaultState();
    state.settings = { muted: true, musicVolume: 0.1, sfxVolume: 0.2, reduceMotion: true, needPace: 'slower', booBoos: false, presents: 'more' };
    expect(migrate(JSON.parse(JSON.stringify(state))).settings).toEqual(state.settings);
  });
});

describe('v7 → v8 migration (grown-up corner settings)', () => {
  const v7 = { version: 7, settings: { muted: true, musicVolume: 0.3, sfxVolume: 0.4 }, giraffes: { mommy: { name: 'Rosie' } } };

  it('is version 8', () => {
    expect(SAVE_VERSION).toBe(8);
  });

  it('keeps the sound settings and adds the normal-game toggles', () => {
    const result = migrate(structuredClone(v7));
    expect(result.version).toBe(8);
    expect(result.settings).toEqual({
      muted: true,
      musicVolume: 0.3,
      sfxVolume: 0.4,
      reduceMotion: false,
      needPace: 'normal',
      booBoos: true,
      presents: 'normal',
    });
    expect(result.giraffes.mommy.name).toBe('Rosie');
  });

  it('the step itself takes reduce motion from the device preference', () => {
    const raw = MIGRATIONS[7]!(structuredClone(v7), { now: 0, rng: () => 0.5, prefersReducedMotion: true });
    expect(raw.settings).toMatchObject({ muted: true, reduceMotion: true, needPace: 'normal', booBoos: true, presents: 'normal' });
    expect(MIGRATIONS[7]!({ version: 7 }, { now: 0, rng: () => 0.5 }).settings).toMatchObject({ reduceMotion: false });
  });
});

function withSettings(patch: Partial<GameState['settings']>): GameState {
  const s = createDefaultState({ now: 0, rng: () => 0.5 });
  return { ...s, settings: { ...s.settings, ...patch } };
}

describe('needs pace', () => {
  it('scale and the load-time cap', () => {
    expect(needIntervalScale({ needPace: 'normal' })).toBe(1);
    expect(needIntervalScale({ needPace: 'slower' })).toBe(NEED_SLOWER_SCALE);
    expect(maxNeedWaitMs({ needPace: 'slower' })).toBe(NEED_INTERVAL_MAX_MS * NEED_SLOWER_SCALE);
  });

  it('stretchNeedTimer only stretches a freshly scheduled timer', () => {
    const prev = { active: 'hungry' as const, activeSince: 0, nextNeedAt: 50, lastResolved: null };
    const next = { active: null, activeSince: null, nextNeedAt: 1_000 + 80_000, lastResolved: 'hungry' as const };
    expect(stretchNeedTimer(prev, next, 1_000, 2).nextNeedAt).toBe(1_000 + 160_000);
    expect(stretchNeedTimer(prev, next, 1_000, 1)).toBe(next);
    expect(stretchNeedTimer(prev, prev, 1_000, 2)).toBe(prev);
  });

  it('a met need waits twice as long with "slower"', () => {
    const run = (needPace: 'normal' | 'slower'): number => {
      let s = withSettings({ needPace });
      s = reduce(s, forceNeed('mommy', 'hungry', clock(1_000)));
      s = reduce(s, activityDone('mommy', 'feed', clock(2_000, 7)));
      return s.giraffes.mommy.needs.nextNeedAt - 2_000;
    };
    const normal = run('normal');
    expect(normal).toBeGreaterThanOrEqual(NEED_INTERVAL_MIN_MS);
    expect(normal).toBeLessThanOrEqual(NEED_INTERVAL_MAX_MS);
    expect(run('slower')).toBe(normal * NEED_SLOWER_SCALE);
  });

  it('ticks and toggles do not move an existing timer', () => {
    const s = withSettings({ needPace: 'slower' });
    const at = s.giraffes.mommy.needs.nextNeedAt;
    expect(reduce(s, needsTick(clock(at - 1))).giraffes.mommy.needs.nextNeedAt).toBe(at);
    const base = createDefaultState();
    const toggled = reduce(base, { type: 'settings/setNeedPace', needPace: 'slower' });
    expect(toggled.settings.needPace).toBe('slower');
    expect(toggled.giraffes).toBe(base.giraffes);
  });

  it('a slower save keeps its long timer across a reload', () => {
    const s = withSettings({ needPace: 'slower' });
    s.giraffes.mommy.needs = { ...s.giraffes.mommy.needs, nextNeedAt: 200_000 };
    expect(migrate(JSON.parse(JSON.stringify(s))).giraffes.mommy.needs.nextNeedAt).toBe(200_000);
    s.settings.needPace = 'normal';
    expect(migrate(JSON.parse(JSON.stringify(s))).giraffes.mommy.needs.nextNeedAt).toBe(NEED_INTERVAL_MAX_MS);
  });
});

describe('boo-boos toggle', () => {
  it('with boo-boos off, no risky moment ever gives one', () => {
    const off = withSettings({ booBoos: false });
    const on = withSettings({ booBoos: true });
    let hitsOn = 0;
    for (let seed = 0; seed < 400; seed++) {
      expect(reduce(off, booBooChance('mommy', 'slide', clock(1_000, seed)))).toBe(off);
      if (reduce(on, booBooChance('mommy', 'slide', clock(1_000, seed))).giraffes.mommy.doctor.booboo) hitsOn++;
    }
    expect(hitsOn).toBeGreaterThan(0);
  });

  it('a forced boo-boo (dev hook) still works', () => {
    const s = reduce(withSettings({ booBoos: false }), { type: 'doctor/force', id: 'baby', spot: 'neck', now: 5 });
    expect(s.giraffes.baby.doctor.booboo).not.toBeNull();
  });
});

describe('presents toggle', () => {
  it('"more often" uses the PRESENT_MORE_* roll', () => {
    expect(presentChance(PRESENT_MORE_MIN_MET_NEEDS, 'more')).toBe(0);
    expect(presentChance(PRESENT_MORE_MIN_MET_NEEDS + 1, 'more')).toBe(PRESENT_MORE_CHANCE);
    expect(presentChance(PRESENT_MORE_GUARANTEED_BY, 'more')).toBe(1);
    // The same count under the normal roll is still in the "never" range.
    expect(PRESENT_MORE_GUARANTEED_BY).toBeLessThan(PRESENT_GUARANTEED_BY);
    expect(presentChance(PRESENT_MORE_MIN_MET_NEEDS + 1)).toBe(0);
    expect(presentChance(PRESENT_GUARANTEED_BY - 1)).toBe(PRESENT_CHANCE);
    expect(metNeedsUntilGuaranteed(0, 'more')).toBe(PRESENT_MORE_GUARANTEED_BY);
    expect(metNeedsUntilGuaranteed(0)).toBe(PRESENT_GUARANTEED_BY);
  });

  it('recordMetNeeds guarantees a present sooner with "more"', () => {
    const never = (): number => 0.999;
    const base = { rewards: { metNeeds: 0, pending: null } };
    expect(recordMetNeeds(base, PRESENT_MORE_GUARANTEED_BY, 1, never, 'more').rewards.pending).toEqual({ earnedAt: 1 });
    expect(recordMetNeeds(base, PRESENT_MORE_GUARANTEED_BY, 1, never).rewards.pending).toBeNull();
  });

  it('the reducer rolls with the saved pace', () => {
    const meet = (state: GameState, n: number): GameState => {
      let s = state;
      for (let i = 0; i < n; i++) {
        s = reduce(s, forceNeed('mommy', 'hungry', clock(i * 10)));
        s = reduce(s, activityDone('mommy', 'feed', clock(i * 10 + 5, i)));
      }
      return s;
    };
    expect(meet(withSettings({ presents: 'more' }), PRESENT_MORE_GUARANTEED_BY).rewards.pending).not.toBeNull();
    expect(meet(withSettings({ presents: 'normal' }), PRESENT_MORE_MIN_MET_NEEDS + 1).rewards.pending).toBeNull();
  });
});

describe('settings actions', () => {
  it('set each toggle, and return the same state when nothing changes', () => {
    let s = createDefaultState();
    s = reduce(s, { type: 'settings/setReduceMotion', reduceMotion: true });
    s = reduce(s, { type: 'settings/setNeedPace', needPace: 'slower' });
    s = reduce(s, { type: 'settings/setBooBoos', booBoos: false });
    s = reduce(s, { type: 'settings/setPresents', presents: 'more' });
    expect(s.settings).toMatchObject({ reduceMotion: true, needPace: 'slower', booBoos: false, presents: 'more' });
    expect(reduce(s, { type: 'settings/setReduceMotion', reduceMotion: true })).toBe(s);
    expect(reduce(s, { type: 'settings/setNeedPace', needPace: 'slower' })).toBe(s);
    expect(reduce(s, { type: 'settings/setBooBoos', booBoos: false })).toBe(s);
    expect(reduce(s, { type: 'settings/setPresents', presents: 'more' })).toBe(s);
  });
});
