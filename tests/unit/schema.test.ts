import { describe, expect, it } from 'vitest';
import {
  createDefaultState,
  migrate,
  MIGRATIONS,
  runMigrations,
  SAVE_VERSION,
  type MigrationChain,
} from '../../src/state/schema';
import { EPOCH_ENV } from '../../src/state/clock';
import { STARTING_CLOTHES, STARTING_OUTFITS } from '../../src/state/clothes';
import { STARTING_FOODS } from '../../src/state/foods';
import { normalizeNeedsState } from '../../src/state/needs';
import { CART_MIN_X, GROUND_MIN_Y, NEED_INTERVAL_MAX_MS, NEED_INTERVAL_MIN_MS } from '../../src/tuning';
import { START } from '../../src/world/places';

describe('migrate', () => {
  it('returns defaults when there is no save', () => {
    expect(migrate(undefined)).toEqual(createDefaultState());
  });

  it('returns defaults for garbage', () => {
    for (const raw of [null, 42, 'save', [], { version: 'one' }, { version: 0 }, { settings: {} }]) {
      expect(migrate(raw)).toEqual(createDefaultState());
    }
  });

  it('returns defaults for a save from a newer version', () => {
    expect(migrate({ version: SAVE_VERSION + 1, settings: { muted: true } })).toEqual(createDefaultState());
  });

  it('round-trips a current save', () => {
    const state = createDefaultState();
    state.settings = { ...state.settings, muted: true, musicVolume: 0.25, sfxVolume: 0.5 };
    state.giraffes.mommy.name = 'Rosie';
    expect(migrate(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('fills missing fields with defaults and drops malformed ones', () => {
    const result = migrate({
      version: SAVE_VERSION,
      settings: { muted: 'yes', musicVolume: 7 },
      giraffes: { baby: { name: 'Dot' }, mommy: { name: 3 } },
      junk: true,
    });
    const defaults = createDefaultState();
    expect(result.settings).toEqual({ ...defaults.settings, muted: false, musicVolume: 1 });
    expect(result.giraffes.mommy.name).toBeNull();
    expect(result.giraffes.baby.name).toBe('Dot');
    expect(result.giraffes.baby.position).toEqual(defaults.giraffes.baby.position);
    expect(result.giraffes.baby.inCart).toBe(false);
    expect(result.cart).toEqual(defaults.cart);
    expect(result).not.toHaveProperty('junk');
  });

  it('has a contiguous migration chain up to SAVE_VERSION', () => {
    expect(runMigrations({ version: 1 }, MIGRATIONS, SAVE_VERSION)).not.toBeNull();
  });

  it('round-trips positions, cart riders and the cart', () => {
    const state = createDefaultState();
    state.giraffes.mommy.position = { x: 3000, y: 900 };
    state.giraffes.baby.inCart = true;
    state.cart.x = 4100;
    expect(migrate(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('snaps saved positions onto the ground and clamps the cart', () => {
    const result = migrate({
      version: SAVE_VERSION,
      giraffes: { mommy: { position: { x: 2000, y: 10 } }, baby: { position: 'up' , inCart: 'yes' } },
      cart: { x: -99999 },
    });
    expect(result.giraffes.mommy.position).toEqual({ x: 2000, y: GROUND_MIN_Y });
    expect(result.giraffes.baby.position).toEqual(createDefaultState().giraffes.baby.position);
    expect(result.giraffes.baby.inCart).toBe(false);
    expect(result.cart.x).toBe(CART_MIN_X);
  });
});

describe('v1 → v2 migration', () => {
  const v1 = {
    version: 1,
    settings: { muted: true, musicVolume: 0.3, sfxVolume: 0.4 },
    giraffes: { mommy: { name: 'Rosie' }, baby: { name: 'Dot' } },
  };

  it('keeps names and settings, and adds start positions and the cart', () => {
    const result = migrate(structuredClone(v1));
    const defaults = createDefaultState();
    expect(result.version).toBe(SAVE_VERSION);
    expect(result.settings).toMatchObject(v1.settings);
    expect(result.giraffes.mommy).toMatchObject({ name: 'Rosie', position: START.mommy, inCart: false });
    expect(result.giraffes.baby).toMatchObject({ name: 'Dot', position: START.baby, inCart: false });
    expect(result.cart).toEqual(defaults.cart);
  });

  it('upgrades a v1 save with no giraffes', () => {
    const step = MIGRATIONS[1]!;
    const raw = step({ version: 1 }, EPOCH_ENV);
    expect(raw.cart).toEqual({ x: START.cartX });
    expect(migrate({ version: 1 }).giraffes.mommy.name).toBeNull();
  });
});

describe('runMigrations', () => {
  const chain: MigrationChain = {
    1: (raw) => ({ ...raw, a: 'added in 2' }),
    2: (raw) => ({ ...raw, b: `${String(raw.a)} then 3` }),
  };

  it('applies each step in order and stamps the version', () => {
    expect(runMigrations({ version: 1 }, chain, 3)).toEqual({ version: 3, a: 'added in 2', b: 'added in 2 then 3' });
  });

  it('starts from the save version', () => {
    expect(runMigrations({ version: 2, a: 'x' }, chain, 3)).toEqual({ version: 3, a: 'x', b: 'x then 3' });
  });

  it('is a no-op at the target version', () => {
    expect(runMigrations({ version: 3, z: 1 }, chain, 3)).toEqual({ version: 3, z: 1 });
  });

  it('fails on a gap in the chain', () => {
    expect(runMigrations({ version: 1 }, { 1: (r) => r }, 3)).toBeNull();
  });

  it('does not mutate the input', () => {
    const raw = { version: 1 };
    runMigrations(raw, chain, 3);
    expect(raw).toEqual({ version: 1 });
  });
});

describe('v2 → v3 migration (needs + food basket)', () => {
  const v2 = {
    version: 2,
    settings: { muted: true, musicVolume: 0.3, sfxVolume: 0.4 },
    giraffes: {
      mommy: { name: 'Rosie', position: { x: 3000, y: 900 }, inCart: false },
      baby: { name: 'Dot', position: { x: 3100, y: 950 }, inCart: true },
    },
    cart: { x: 3200 },
  };
  const env = { now: 1_000_000, rng: () => 0.5 };

  it('keeps everything from v2 and adds fresh needs timed from the load time', () => {
    const result = migrate(structuredClone(v2), MIGRATIONS, env);
    expect(result.version).toBe(SAVE_VERSION);
    expect(result.settings).toMatchObject(v2.settings);
    expect(result.cart).toEqual(v2.cart);
    expect(result.giraffes.mommy).toMatchObject(v2.giraffes.mommy);
    expect(result.giraffes.baby).toMatchObject(v2.giraffes.baby);
    for (const id of ['mommy', 'baby'] as const) {
      const needs = result.giraffes[id].needs;
      expect(needs.active).toBeNull();
      expect(needs.activeSince).toBeNull();
      expect(needs.lastResolved).toBeNull();
      expect(needs.nextNeedAt).toBeGreaterThanOrEqual(env.now + NEED_INTERVAL_MIN_MS);
      expect(needs.nextNeedAt).toBeLessThanOrEqual(env.now + NEED_INTERVAL_MAX_MS);
    }
  });

  it('gives the basket the starting foods', () => {
    expect(migrate(structuredClone(v2), MIGRATIONS, env).inventory.foods).toEqual([...STARTING_FOODS]);
  });

  it('the step itself uses normalizeNeedsState with the env', () => {
    const raw = MIGRATIONS[2]!({ version: 2 }, env) as { giraffes: Record<string, { needs: unknown }> };
    expect(raw.giraffes.mommy!.needs).toEqual(normalizeNeedsState(undefined, env.now, env.rng));
  });

  it('upgrades a v1 save all the way', () => {
    const result = migrate({ version: 1, giraffes: { baby: { name: 'Dot' } } }, MIGRATIONS, env);
    expect(result.giraffes.baby.name).toBe('Dot');
    expect(result.giraffes.baby.needs.active).toBeNull();
    expect(result.inventory.foods).toEqual([...STARTING_FOODS]);
  });
});

describe('v3 needs + inventory normalization', () => {
  const env = { now: 5_000_000, rng: () => 0.25 };

  it('round-trips an active need and timers', () => {
    const state = createDefaultState(env);
    state.giraffes.baby.needs = { active: 'hungry', activeSince: 4_900_000, nextNeedAt: 4_800_000, lastResolved: 'hungry' };
    expect(migrate(JSON.parse(JSON.stringify(state)), MIGRATIONS, env)).toEqual(state);
  });

  it('repairs malformed needs and food lists', () => {
    const result = migrate(
      {
        version: SAVE_VERSION,
        giraffes: { mommy: { needs: { active: 'grumpy', nextNeedAt: 'soon' } }, baby: { needs: 7 } },
        inventory: { foods: ['carrot', 'pizza', 'carrot', 3] },
      },
      MIGRATIONS,
      env,
    );
    expect(result.giraffes.mommy.needs.active).toBeNull();
    expect(result.giraffes.mommy.needs.nextNeedAt).toBeGreaterThan(env.now);
    expect(result.giraffes.baby.needs.active).toBeNull();
    expect(result.inventory.foods).toEqual(['leaves', 'apple', 'carrot']);
  });

  it('caps a timer saved far in the future (clock went backwards)', () => {
    const state = createDefaultState(env);
    state.giraffes.mommy.needs.nextNeedAt = env.now + 10 * NEED_INTERVAL_MAX_MS;
    const result = migrate(JSON.parse(JSON.stringify(state)), MIGRATIONS, env);
    expect(result.giraffes.mommy.needs.nextNeedAt).toBe(env.now + NEED_INTERVAL_MAX_MS);
  });

  it('missing inventory gets the starting foods', () => {
    expect(migrate({ version: SAVE_VERSION }, MIGRATIONS, env).inventory.foods).toEqual([...STARTING_FOODS]);
  });
});

describe('v3 → v4 migration (clothes + bath pile)', () => {
  const v3 = {
    version: 3,
    settings: { muted: false, musicVolume: 0.3, sfxVolume: 0.4 },
    giraffes: {
      mommy: {
        name: 'Rosie',
        position: { x: 3000, y: 900 },
        inCart: false,
        needs: { active: 'hungry', activeSince: 10, nextNeedAt: 20, lastResolved: null },
      },
      baby: { name: 'Dot', position: { x: 3100, y: 950 }, inCart: true },
    },
    cart: { x: 3200 },
    inventory: { foods: ['leaves', 'apple', 'carrot'] },
  };
  const env = { now: 1_000, rng: () => 0.5 };

  it('keeps everything from v3, adds the starting clothes, and dresses both giraffes', () => {
    const result = migrate(structuredClone(v3), MIGRATIONS, env);
    expect(result.version).toBe(SAVE_VERSION);
    expect(result.giraffes.mommy).toMatchObject({ name: 'Rosie', position: v3.giraffes.mommy.position });
    expect(result.giraffes.mommy.needs.active).toBe('hungry');
    expect(result.giraffes.baby).toMatchObject({ name: 'Dot', inCart: true });
    expect(result.inventory).toEqual({ foods: ['leaves', 'apple', 'carrot'], clothes: [...STARTING_CLOTHES] });
    expect(result.giraffes.mommy.outfit).toEqual(STARTING_OUTFITS.mommy);
    expect(result.giraffes.baby.outfit).toEqual(STARTING_OUTFITS.baby);
    expect(result.giraffes.mommy.bath).toEqual({ pile: [], rinsed: false });
  });

  it('the step itself adds outfit, bath and inventory.clothes', () => {
    const raw = MIGRATIONS[3]!(structuredClone(v3), env) as {
      giraffes: Record<string, { outfit: unknown; bath: unknown; name: unknown }>;
      inventory: { foods: unknown; clothes: unknown };
    };
    expect(raw.giraffes.mommy!.outfit).toEqual({ hat: 'hat.sun.mommy', bow: 'bow.pink.mommy' });
    expect(raw.giraffes.baby!.bath).toEqual({ pile: [], rinsed: false });
    expect(raw.giraffes.mommy!.name).toBe('Rosie');
    expect(raw.inventory).toEqual({ foods: ['leaves', 'apple', 'carrot'], clothes: [...STARTING_CLOTHES] });
  });

  it('upgrades a v1 save all the way to dressed giraffes', () => {
    const result = migrate({ version: 1 }, MIGRATIONS, env);
    expect(result.giraffes.baby.outfit).toEqual(STARTING_OUTFITS.baby);
    expect(result.inventory.clothes).toEqual([...STARTING_CLOTHES]);
  });
});

describe('v4 clothes + bath normalization', () => {
  it('round-trips an undressed giraffe with a pile mid-bath', () => {
    const state = createDefaultState();
    state.giraffes.mommy.outfit = { bow: 'bow.pink.mommy' };
    state.giraffes.mommy.bath = { pile: ['hat.sun.mommy'], rinsed: true };
    state.giraffes.baby.outfit = {};
    expect(migrate(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('a missing outfit gets the starting outfit, an empty one stays empty', () => {
    const result = migrate({ version: SAVE_VERSION, giraffes: { mommy: {}, baby: { outfit: {} } } });
    expect(result.giraffes.mommy.outfit).toEqual(STARTING_OUTFITS.mommy);
    expect(result.giraffes.baby.outfit).toEqual({});
  });

  it('drops wrong-size, wrong-slot, unknown, duplicated and unowned items', () => {
    const result = migrate({
      version: SAVE_VERSION,
      giraffes: {
        mommy: {
          outfit: { hat: 'hat.sun.baby', bow: 'hat.sun.mommy', dress: 'gown' },
          bath: { pile: ['hat.sun.mommy', 'hat.sun.mommy', 'bow.pink.baby', 'bow.pink.mommy', 7], rinsed: 'yes' },
        },
        baby: {
          outfit: { hat: 'hat.sun.baby', bow: 'bow.pink.baby' },
          bath: { pile: ['hat.sun.baby'] }, // already worn
        },
      },
      inventory: { clothes: ['crown', 'hat.sun.baby'] },
    });
    expect(result.giraffes.mommy.outfit).toEqual({});
    expect(result.giraffes.mommy.bath).toEqual({ pile: ['hat.sun.mommy', 'bow.pink.mommy'], rinsed: false });
    expect(result.giraffes.baby.outfit).toEqual({ hat: 'hat.sun.baby', bow: 'bow.pink.baby' });
    expect(result.giraffes.baby.bath.pile).toEqual([]);
    expect(result.inventory.clothes).toEqual([...STARTING_CLOTHES]);
  });

  it('an item worn and also piled keeps the worn copy', () => {
    const result = migrate({
      version: SAVE_VERSION,
      giraffes: { mommy: { outfit: { hat: 'hat.sun.mommy' }, bath: { pile: ['hat.sun.mommy'] } } },
    });
    expect(result.giraffes.mommy.outfit).toEqual({ hat: 'hat.sun.mommy' });
    expect(result.giraffes.mommy.bath.pile).toEqual([]);
  });
});

describe('v4 → v5 migration (bedtime)', () => {
  const v4 = {
    version: 4,
    settings: { muted: true, musicVolume: 0.3, sfxVolume: 0.4 },
    giraffes: {
      mommy: { name: 'Rosie', position: { x: 800, y: 900 }, inCart: false, outfit: { hat: 'hat.sun.mommy' } },
      baby: { name: 'Dot', position: { x: 900, y: 950 }, inCart: false },
    },
    cart: { x: 1200 },
    inventory: { foods: ['leaves', 'apple', 'carrot'], clothes: [...STARTING_CLOTHES] },
  };
  const env = { now: 5_000, rng: () => 0.5 };

  it('keeps everything from v4 and starts in daytime', () => {
    const result = migrate(structuredClone(v4), MIGRATIONS, env);
    expect(result.version).toBe(SAVE_VERSION);
    expect(result.night).toBeNull();
    expect(result.settings.muted).toBe(true);
    expect(result.giraffes.mommy).toMatchObject({ name: 'Rosie', outfit: { hat: 'hat.sun.mommy' } });
  });

  it('the step itself adds night: null', () => {
    expect(MIGRATIONS[4]!(structuredClone(v4), env)).toMatchObject({ night: null, cart: { x: 1200 } });
  });

  it('a fresh save is daytime', () => {
    expect(createDefaultState().night).toBeNull();
  });

  it('round-trips a night in progress', () => {
    const state = createDefaultState();
    state.night = { startedAt: -2_000, sleepers: ['baby'] };
    expect(migrate(JSON.parse(JSON.stringify(state))).night).toEqual({ startedAt: -2_000, sleepers: ['baby'] });
  });

  it('repairs a malformed night', () => {
    const at = (night: unknown) => migrate({ ...createDefaultState(env), night }, MIGRATIONS, env).night;
    expect(at('dark')).toBeNull();
    expect(at({ sleepers: ['mommy'] })).toBeNull();
    expect(at({ startedAt: Number.NaN })).toBeNull();
    expect(at({ startedAt: 10, sleepers: ['baby', 'cat', 'mommy', 'baby'] })).toEqual({ startedAt: 10, sleepers: ['mommy', 'baby'] });
    expect(at({ startedAt: 10 })).toEqual({ startedAt: 10, sleepers: [] });
    // A start in the future (the clock went backwards) is moved to the load time.
    expect(at({ startedAt: 99_999, sleepers: [] })).toEqual({ startedAt: env.now, sleepers: [] });
  });
});
