import { describe, expect, it } from 'vitest';
import {
  createDefaultState,
  migrate,
  MIGRATIONS,
  runMigrations,
  SAVE_VERSION,
  type MigrationChain,
} from '../../src/state/schema';
import { CART_MIN_X, GROUND_MIN_Y } from '../../src/tuning';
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
    state.settings = { muted: true, musicVolume: 0.25, sfxVolume: 0.5 };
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
    expect(result.settings).toEqual({ muted: false, musicVolume: 1, sfxVolume: defaults.settings.sfxVolume });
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
    expect(result.settings).toEqual(v1.settings);
    expect(result.giraffes.mommy).toEqual({ name: 'Rosie', position: START.mommy, inCart: false });
    expect(result.giraffes.baby).toEqual({ name: 'Dot', position: START.baby, inCart: false });
    expect(result.cart).toEqual(defaults.cart);
  });

  it('upgrades a v1 save with no giraffes', () => {
    const step = MIGRATIONS[1]!;
    const raw = step({ version: 1 });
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
