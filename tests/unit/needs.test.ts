import { describe, expect, it } from 'vitest';
import {
  ACTIVITIES,
  ACTIVITY_RESOLVES,
  NEED_ACTIVITY,
  NEED_KINDS,
  TICKABLE_NEED_KINDS,
  activityResolves,
  addHurt,
  createNeedsState,
  moodOf,
  normalizeNeedsState,
  resolveNeed,
  tickNeeds,
  type NeedsState,
} from '../../src/state/needs';
import { NEED_INTERVAL_MAX_MS, NEED_INTERVAL_MIN_MS } from '../../src/tuning';

/** mulberry32: small seeded rng. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const fixed = (v: number) => () => v;

describe('createNeedsState', () => {
  it('schedules the first need within the interval', () => {
    for (let s = 0; s < 50; s++) {
      const st = createNeedsState(1000, seeded(s));
      expect(st.active).toBeNull();
      expect(st.activeSince).toBeNull();
      expect(st.nextNeedAt).toBeGreaterThanOrEqual(1000 + NEED_INTERVAL_MIN_MS);
      expect(st.nextNeedAt).toBeLessThanOrEqual(1000 + NEED_INTERVAL_MAX_MS);
    }
  });
  it('hits the exact bounds for rng 0 and ~1', () => {
    expect(createNeedsState(0, fixed(0)).nextNeedAt).toBe(NEED_INTERVAL_MIN_MS);
    expect(createNeedsState(0, fixed(1)).nextNeedAt).toBeLessThanOrEqual(NEED_INTERVAL_MAX_MS);
  });
  it('tolerates a bad rng', () => {
    expect(Number.isFinite(createNeedsState(0, () => NaN).nextNeedAt)).toBe(true);
  });
});

describe('tickNeeds', () => {
  const base = (): NeedsState => ({ active: null, activeSince: null, nextNeedAt: 5000, lastResolved: null });

  it('does nothing before nextNeedAt', () => {
    const st = base();
    expect(tickNeeds(st, 4999, seeded(1))).toBe(st);
  });
  it('creates a need at nextNeedAt', () => {
    const out = tickNeeds(base(), 5000, seeded(1));
    expect(out.active).not.toBeNull();
    expect(out.activeSince).toBe(5000);
  });
  it('never ticks hurt', () => {
    for (let s = 0; s < 200; s++) {
      expect(tickNeeds(base(), 9000, seeded(s)).active).not.toBe('hurt');
    }
  });
  it('covers every tickable kind over many seeds', () => {
    const seen = new Set<string>();
    for (let s = 0; s < 200; s++) seen.add(tickNeeds(base(), 9000, seeded(s)).active!);
    expect([...seen].sort()).toEqual([...TICKABLE_NEED_KINDS].sort());
  });
  it('keeps at most one active need and does not change it', () => {
    const active = { ...base(), active: 'sleepy' as const, activeSince: 100 };
    expect(tickNeeds(active, 999999, seeded(3))).toBe(active);
  });
  it('respects allowed kinds', () => {
    for (let s = 0; s < 50; s++) {
      expect(tickNeeds(base(), 6000, seeded(s), { allowed: ['hungry'] }).active).toBe('hungry');
    }
  });
  it('ignores hurt in allowed and does nothing if nothing is allowed', () => {
    const st = base();
    expect(tickNeeds(st, 6000, seeded(1), { allowed: ['hurt'] })).toBe(st);
    expect(tickNeeds(st, 6000, seeded(1), { allowed: [] })).toBe(st);
  });
  it('avoids repeating the last resolved need', () => {
    for (let s = 0; s < 100; s++) {
      const st = { ...base(), lastResolved: 'hungry' as const };
      expect(tickNeeds(st, 6000, seeded(s)).active).not.toBe('hungry');
    }
  });
  it('repeats the last resolved need if it is the only option', () => {
    const st = { ...base(), lastResolved: 'hungry' as const };
    expect(tickNeeds(st, 6000, seeded(1), { allowed: ['hungry'] }).active).toBe('hungry');
  });
  it('produces at most one need after a huge time jump and does not mutate input', () => {
    const st = base();
    const frozen = JSON.stringify(st);
    const out = tickNeeds(st, 1e12, seeded(4));
    expect(out.active).not.toBeNull();
    expect(out.activeSince).toBe(1e12);
    expect(JSON.stringify(st)).toBe(frozen);
    expect(tickNeeds(out, 2e12, seeded(5))).toBe(out);
  });
  it('is deterministic for the same seed', () => {
    expect(tickNeeds(base(), 6000, seeded(9))).toEqual(tickNeeds(base(), 6000, seeded(9)));
  });
});

describe('resolveNeed', () => {
  const active: NeedsState = { active: 'dirty', activeSince: 10, nextNeedAt: 0, lastResolved: null };

  it('clears a matching need and schedules the next', () => {
    const { state, resolved } = resolveNeed(active, 'dirty', 20_000, seeded(1));
    expect(resolved).toBe(true);
    expect(state.active).toBeNull();
    expect(state.activeSince).toBeNull();
    expect(state.lastResolved).toBe('dirty');
    expect(state.nextNeedAt).toBeGreaterThanOrEqual(20_000 + NEED_INTERVAL_MIN_MS);
    expect(state.nextNeedAt).toBeLessThanOrEqual(20_000 + NEED_INTERVAL_MAX_MS);
  });
  it('does nothing for a mismatched kind', () => {
    const out = resolveNeed(active, 'hungry', 20_000, seeded(1));
    expect(out.resolved).toBe(false);
    expect(out.state).toBe(active);
  });
  it('does nothing when no need is active', () => {
    const idle = createNeedsState(0, seeded(1));
    const out = resolveNeed(idle, 'hungry', 5, seeded(1));
    expect(out).toEqual({ state: idle, resolved: false });
  });
  it('does not immediately re-tick after resolving', () => {
    const { state } = resolveNeed(active, 'dirty', 20_000, seeded(1));
    expect(tickNeeds(state, 20_001, seeded(2)).active).toBeNull();
  });
});

describe('moodOf and addHurt', () => {
  it('is happy with no need and sad with any need', () => {
    const idle = createNeedsState(0, seeded(1));
    expect(moodOf(idle)).toBe('happy');
    for (const kind of NEED_KINDS) {
      expect(moodOf({ ...idle, active: kind, activeSince: 1 })).toBe('sad');
    }
  });
  it('addHurt sets hurt and replaces another need', () => {
    const idle = createNeedsState(0, seeded(1));
    const hurt = addHurt({ ...idle, active: 'bored', activeSince: 1 }, 50);
    expect(hurt.active).toBe('hurt');
    expect(hurt.activeSince).toBe(50);
    expect(moodOf(hurt)).toBe('sad');
  });
  it('addHurt is idempotent and keeps the original time', () => {
    const hurt = addHurt(createNeedsState(0, seeded(1)), 50);
    expect(addHurt(hurt, 99)).toBe(hurt);
  });
  it('resolving hurt works', () => {
    const hurt = addHurt(createNeedsState(0, seeded(1)), 50);
    const out = resolveNeed(hurt, 'hurt', 100, seeded(2));
    expect(out.resolved).toBe(true);
    expect(moodOf(out.state)).toBe('happy');
  });
});

describe('activity mapping', () => {
  it('maps each activity to its need', () => {
    expect(ACTIVITY_RESOLVES).toEqual({
      feed: 'hungry',
      bath: 'dirty',
      sleep: 'sleepy',
      play: 'bored',
      doctor: 'hurt',
    });
  });
  it('is a bijection with NEED_ACTIVITY', () => {
    expect(ACTIVITIES).toHaveLength(NEED_KINDS.length);
    for (const a of ACTIVITIES) expect(NEED_ACTIVITY[ACTIVITY_RESOLVES[a]]).toBe(a);
    expect(activityResolves('feed', 'hungry')).toBe(true);
    expect(activityResolves('feed', 'dirty')).toBe(false);
  });
});

describe('normalizeNeedsState', () => {
  it('passes a valid state through', () => {
    const valid: NeedsState = { active: 'bored', activeSince: 10, nextNeedAt: 500, lastResolved: 'dirty' };
    expect(normalizeNeedsState(valid, 100, seeded(1))).toEqual(valid);
  });
  it('builds a fresh state from garbage', () => {
    for (const raw of [undefined, null, 5, 'x', [], {}]) {
      const out = normalizeNeedsState(raw, 1000, seeded(1));
      expect(out).toEqual(createNeedsState(1000, seeded(1)));
    }
  });
  it('drops unknown kinds and bad numbers', () => {
    const out = normalizeNeedsState(
      { active: 'angry', activeSince: 'x', nextNeedAt: NaN, lastResolved: 'zzz' },
      1000,
      seeded(1),
    );
    expect(out.active).toBeNull();
    expect(out.activeSince).toBeNull();
    expect(out.lastResolved).toBeNull();
    expect(Number.isFinite(out.nextNeedAt)).toBe(true);
  });
  it('repairs an active need missing its timestamp', () => {
    const out = normalizeNeedsState({ active: 'hungry', nextNeedAt: 1 }, 777, seeded(1));
    expect(out.active).toBe('hungry');
    expect(out.activeSince).toBe(777);
  });
  it('clamps a nextNeedAt far in the future (clock went backwards)', () => {
    const out = normalizeNeedsState({ active: null, nextNeedAt: 1e15 }, 1000, seeded(1));
    expect(out.nextNeedAt).toBe(1000 + NEED_INTERVAL_MAX_MS);
  });
  it('a long-overdue loaded state yields exactly one need on tick', () => {
    const loaded = normalizeNeedsState({ active: null, nextNeedAt: 10 }, 9e9, seeded(1));
    const out = tickNeeds(loaded, 9e9, seeded(2));
    expect(out.active).not.toBeNull();
    expect(tickNeeds(out, 9e9 + 1, seeded(3))).toBe(out);
  });
});
