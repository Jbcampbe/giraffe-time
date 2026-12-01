/**
 * The save-game shape and its versioned migrations. Pure TypeScript, no Phaser.
 *
 * To change the shape:
 *  1. bump SAVE_VERSION,
 *  2. add a migration keyed by the *old* version that upgrades a raw save by one step,
 *  3. update createDefaultState() and normalize() for the new fields,
 *  4. add a test in tests/unit/schema.test.ts.
 */
import { DEFAULT_MUSIC_VOLUME, DEFAULT_SFX_VOLUME } from '../tuning';

export const SAVE_VERSION = 1;

export type GiraffeId = 'mommy' | 'baby';
export const GIRAFFE_IDS: readonly GiraffeId[] = ['mommy', 'baby'];

export interface Settings {
  muted: boolean;
  /** 0..1 */
  musicVolume: number;
  /** 0..1 */
  sfxVolume: number;
}

/**
 * Per-giraffe state. Later milestones add fields here, e.g.
 * position (M1), needs (M2), outfit slots (M7), boo-boo (M6).
 */
export interface GiraffeState {
  /** null until the player has picked a name. */
  name: string | null;
}

export interface GameState {
  version: typeof SAVE_VERSION;
  settings: Settings;
  giraffes: Record<GiraffeId, GiraffeState>;
  // Later: inventory (foods, clothes), unlock progress, met-need counter, world/cart state.
}

export function createDefaultState(): GameState {
  return {
    version: SAVE_VERSION,
    settings: {
      muted: false,
      musicVolume: DEFAULT_MUSIC_VOLUME,
      sfxVolume: DEFAULT_SFX_VOLUME,
    },
    giraffes: {
      mommy: { name: null },
      baby: { name: null },
    },
  };
}

// --- Migrations -------------------------------------------------------------

/** A raw, untrusted save object. */
export type RawSave = Record<string, unknown>;
/** Upgrades a raw save from version N to version N + 1. */
export type Migration = (raw: RawSave) => RawSave;
/** Keyed by the version the migration upgrades *from*. */
export type MigrationChain = Readonly<Record<number, Migration>>;

/** The real migration chain. Empty while SAVE_VERSION is 1. */
export const MIGRATIONS: MigrationChain = {};

function isRecord(value: unknown): value is RawSave {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Runs `chain` on `raw` until it reaches `target`.
 * Returns null if the save is unusable (not an object, no version, a missing step,
 * or a version newer than this build knows).
 */
export function runMigrations(raw: unknown, chain: MigrationChain, target: number): RawSave | null {
  if (!isRecord(raw)) return null;
  let current: RawSave = raw;
  let version = current.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || version > target) {
    return null;
  }
  while (version < target) {
    const step = chain[version];
    if (!step) return null;
    current = step({ ...current });
    version += 1;
    current.version = version;
  }
  return current;
}

function clamp01(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

function normalizeName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Fills in defaults and drops anything malformed from a current-version raw save. */
function normalize(raw: RawSave): GameState {
  const defaults = createDefaultState();
  const settings = isRecord(raw.settings) ? raw.settings : {};
  const giraffes = isRecord(raw.giraffes) ? raw.giraffes : {};

  const giraffeState = (id: GiraffeId): GiraffeState => {
    const g = isRecord(giraffes[id]) ? giraffes[id] : {};
    return { name: normalizeName(g.name) };
  };

  return {
    version: SAVE_VERSION,
    settings: {
      muted: typeof settings.muted === 'boolean' ? settings.muted : defaults.settings.muted,
      musicVolume: clamp01(settings.musicVolume, defaults.settings.musicVolume),
      sfxVolume: clamp01(settings.sfxVolume, defaults.settings.sfxVolume),
    },
    giraffes: {
      mommy: giraffeState('mommy'),
      baby: giraffeState('baby'),
    },
  };
}

/**
 * Turns any loaded value (or undefined for "no save yet") into a valid, current GameState.
 * Never throws: an unusable save falls back to the defaults.
 */
export function migrate(raw: unknown, chain: MigrationChain = MIGRATIONS): GameState {
  const upgraded = runMigrations(raw, chain, SAVE_VERSION);
  return upgraded ? normalize(upgraded) : createDefaultState();
}
