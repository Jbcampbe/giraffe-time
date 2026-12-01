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
import { START } from '../world/places';
import { clampCartX, nearestGroundSpot } from './world';

export const SAVE_VERSION = 2;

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
 * needs (M2), outfit slots (M7), boo-boo (M6).
 */
export interface GiraffeState {
  /** null until the player has picked a name. */
  name: string | null;
  /**
   * Where the giraffe's feet stand in world coordinates (always on the ground band).
   * While `inCart` is true the giraffe rides in its cart seat instead, and this keeps
   * its last ground spot.
   */
  position: { x: number; y: number };
  /** True while riding in the cart. */
  inCart: boolean;
}

export interface CartState {
  /** Center x of the cart in world coordinates (it always stands at CART_Y). */
  x: number;
}

export interface GameState {
  version: typeof SAVE_VERSION;
  settings: Settings;
  giraffes: Record<GiraffeId, GiraffeState>;
  cart: CartState;
  // Later: inventory (foods, clothes), unlock progress, met-need counter.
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
      mommy: { name: null, position: { ...START.mommy }, inCart: false },
      baby: { name: null, position: { ...START.baby }, inCart: false },
    },
    cart: { x: START.cartX },
  };
}

// --- Migrations -------------------------------------------------------------

/** A raw, untrusted save object. */
export type RawSave = Record<string, unknown>;
/** Upgrades a raw save from version N to version N + 1. */
export type Migration = (raw: RawSave) => RawSave;
/** Keyed by the version the migration upgrades *from*. */
export type MigrationChain = Readonly<Record<number, Migration>>;

/** The real migration chain. */
export const MIGRATIONS: MigrationChain = {
  /** v1 → v2 (M1): giraffes get a world position and an in-cart flag; the cart appears. */
  1: (raw) => {
    const giraffes = isRecord(raw.giraffes) ? raw.giraffes : {};
    const upgrade = (id: GiraffeId): RawSave => ({
      ...(isRecord(giraffes[id]) ? giraffes[id] : {}),
      position: { ...START[id] },
      inCart: false,
    });
    return { ...raw, giraffes: { ...giraffes, mommy: upgrade('mommy'), baby: upgrade('baby') }, cart: { x: START.cartX } };
  },
};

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
    const pos = isRecord(g.position) ? g.position : {};
    const position =
      typeof pos.x === 'number' && typeof pos.y === 'number'
        ? nearestGroundSpot({ x: pos.x, y: pos.y })
        : { ...defaults.giraffes[id].position };
    return { name: normalizeName(g.name), position, inCart: g.inCart === true };
  };
  const cart = isRecord(raw.cart) ? raw.cart : {};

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
    cart: { x: typeof cart.x === 'number' ? clampCartX(cart.x) : defaults.cart.x },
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
