import { describe, expect, it } from 'vitest';
import {
  createDefaultState,
  migrate,
  MIGRATIONS,
  runMigrations,
  SAVE_VERSION,
  type MigrationChain,
} from '../../src/state/schema';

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
    expect(result.giraffes).toEqual({ mommy: { name: null }, baby: { name: 'Dot' } });
    expect(result).not.toHaveProperty('junk');
  });

  it('has a contiguous migration chain up to SAVE_VERSION', () => {
    // With the real (currently empty) chain, a version-1 save must reach SAVE_VERSION.
    expect(runMigrations({ version: 1 }, MIGRATIONS, SAVE_VERSION)).not.toBeNull();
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
