/**
 * The save-game shape and its versioned migrations. Pure TypeScript, no Phaser.
 *
 * To change the shape:
 *  1. bump SAVE_VERSION,
 *  2. add a migration keyed by the *old* version that upgrades a raw save by one step,
 *  3. update createDefaultState() and normalize() for the new fields,
 *  4. add a test in tests/unit/schema.test.ts.
 */
import { START } from '../world/places';
import { createBathState, normalizeBathState, type BathState } from './bath';
import { normalizeNightState, type NightState } from './bedtime';
import { normalizeClothes, normalizeOutfit, STARTING_CLOTHES, STARTING_OUTFITS, type ItemId, type Outfit } from './clothes';
import { EPOCH_ENV, type SaveEnv } from './clock';
import { createDoctorState, normalizeDoctorState, normalizeLastBooBooAt, reconcileHurt, type DoctorState } from './doctor';
import { normalizeFoods, STARTING_FOODS, type FoodId } from './foods';
import { createNeedsState, normalizeNeedsState, type NeedsState } from './needs';
import { createRewardsState, normalizeRewardsState, type RewardsState } from './rewards';
import { createDefaultSettings, maxNeedWaitMs, normalizeSettings, type Settings } from './settings';
import { clampCartX, nearestGroundSpot } from './world';

export const SAVE_VERSION = 8;

export type GiraffeId = 'mommy' | 'baby';
export const GIRAFFE_IDS: readonly GiraffeId[] = ['mommy', 'baby'];

/** Sound, motion and the grown-up corner's tuning toggles (see settings.ts). */
export type { Settings } from './settings';

/**
 * Per-giraffe state. Later milestones add fields here.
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
  /** The thought-bubble need and its timers (wall-clock ms, see clock.ts and needs.ts). */
  needs: NeedsState;
  /** What the giraffe wears, one item per slot (clothes stay on everywhere except the bath). */
  outfit: Outfit;
  /** The bath's clothes pile and whether the giraffe was rinsed since undressing (see bath.ts). */
  bath: BathState;
  /** The boo-boo being treated and the bandage on (M6, see doctor.ts). */
  doctor: DoctorState;
}

/** Things the player owns. Rewards (M8) add to these. */
export interface Inventory {
  /** Foods in the basket (always includes the starting foods), in FOOD_IDS order. */
  foods: FoodId[];
  /** Every clothing item owned (worn, in a bath pile, or on a rack), in ITEM_IDS order. */
  clothes: ItemId[];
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
  inventory: Inventory;
  /** The night (M4, see bedtime.ts): when the lights went off and who sleeps; null by day. */
  night: NightState | null;
  /** When the last boo-boo happened (M6): at most one per BOOBOO_MIN_INTERVAL_MS. null: never. */
  lastBooBooAt: number | null;
  /**
   * Rewards (M8, see rewards.ts): met needs since the last present and the present waiting to be
   * opened. Unlock progress is the inventory itself.
   */
  rewards: RewardsState;
}

/**
 * A fresh save. `env` supplies the time and rng for the first need timers; the default
 * (EPOCH_ENV) is deterministic for tests, the game passes the real clock (see persistence.ts).
 */
export function createDefaultState(env: SaveEnv = EPOCH_ENV): GameState {
  return {
    version: SAVE_VERSION,
    settings: createDefaultSettings(env.prefersReducedMotion === true),
    giraffes: {
      mommy: defaultGiraffe('mommy', env),
      baby: defaultGiraffe('baby', env),
    },
    cart: { x: START.cartX },
    inventory: { foods: [...STARTING_FOODS], clothes: [...STARTING_CLOTHES] },
    night: null,
    lastBooBooAt: null,
    rewards: createRewardsState(),
  };
}

function defaultGiraffe(id: GiraffeId, env: SaveEnv): GiraffeState {
  return {
    name: null,
    position: { ...START[id] },
    inCart: false,
    needs: createNeedsState(env.now, env.rng),
    outfit: { ...STARTING_OUTFITS[id] },
    bath: createBathState(),
    doctor: createDoctorState(),
  };
}

// --- Migrations -------------------------------------------------------------

/** A raw, untrusted save object. */
export type RawSave = Record<string, unknown>;
/**
 * Upgrades a raw save from version N to version N + 1. `env` gives the load time and an rng
 * for steps that must create timers (never call Date.now()/Math.random() in a migration).
 */
export type Migration = (raw: RawSave, env: SaveEnv) => RawSave;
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
  /** v2 → v3 (M2): giraffes get needs (first need timer starts at load time); the food basket appears. */
  2: (raw, env) => {
    const giraffes = isRecord(raw.giraffes) ? raw.giraffes : {};
    const upgrade = (id: GiraffeId): RawSave => ({
      ...(isRecord(giraffes[id]) ? giraffes[id] : {}),
      needs: normalizeNeedsState(undefined, env.now, env.rng),
    });
    return {
      ...raw,
      giraffes: { ...giraffes, mommy: upgrade('mommy'), baby: upgrade('baby') },
      inventory: { foods: [...STARTING_FOODS] },
    };
  },
  /**
   * v3 → v4 (M3): clothes. Both giraffes own and wear their starting hat and bow; the bath pile
   * starts empty.
   */
  3: (raw) => {
    const giraffes = isRecord(raw.giraffes) ? raw.giraffes : {};
    const upgrade = (id: GiraffeId): RawSave => ({
      ...(isRecord(giraffes[id]) ? giraffes[id] : {}),
      outfit: { ...STARTING_OUTFITS[id] },
      bath: createBathState(),
    });
    const inventory = isRecord(raw.inventory) ? raw.inventory : {};
    return {
      ...raw,
      giraffes: { ...giraffes, mommy: upgrade('mommy'), baby: upgrade('baby') },
      inventory: { ...inventory, clothes: [...STARTING_CLOTHES] },
    };
  },
  /** v4 → v5 (M4): bedtime. Saves from before the barn had a light switch load in daytime. */
  4: (raw) => ({ ...raw, night: null }),
  /** v5 → v6 (M6): doctor. No boo-boos or bandages yet, and no boo-boo has happened. */
  5: (raw) => {
    const giraffes = isRecord(raw.giraffes) ? raw.giraffes : {};
    const upgrade = (id: GiraffeId): RawSave => ({
      ...(isRecord(giraffes[id]) ? giraffes[id] : {}),
      doctor: createDoctorState(),
    });
    return { ...raw, giraffes: { ...giraffes, mommy: upgrade('mommy'), baby: upgrade('baby') }, lastBooBooAt: null };
  },
  /**
   * v6 → v7 (M8): rewards. The met-need count starts at 0 and no present is waiting. Unlock
   * progress needs no field: it is read from the inventory (clothes a dev hook already gave count
   * as earned, so the next present brings the first item still missing).
   */
  6: (raw) => ({ ...raw, rewards: createRewardsState() }),
  /**
   * v7 → v8 (M10): the grown-up corner's settings. Sound settings are kept; the tuning toggles start
   * at the normal game; reduce motion starts from the device's preference (`env.prefersReducedMotion`),
   * as for a fresh save, since this save never had the setting.
   */
  7: (raw, env) => {
    const settings = isRecord(raw.settings) ? raw.settings : {};
    const defaults = createDefaultSettings(env.prefersReducedMotion === true);
    return {
      ...raw,
      settings: {
        ...settings,
        reduceMotion: defaults.reduceMotion,
        needPace: defaults.needPace,
        booBoos: defaults.booBoos,
        presents: defaults.presents,
      },
    };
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
export function runMigrations(
  raw: unknown,
  chain: MigrationChain,
  target: number,
  env: SaveEnv = EPOCH_ENV,
): RawSave | null {
  if (!isRecord(raw)) return null;
  let current: RawSave = raw;
  let version = current.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || version > target) {
    return null;
  }
  while (version < target) {
    const step = chain[version];
    if (!step) return null;
    current = step({ ...current }, env);
    version += 1;
    current.version = version;
  }
  return current;
}

function normalizeName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Fills in defaults and drops anything malformed from a current-version raw save. */
function normalize(raw: RawSave, env: SaveEnv): GameState {
  const defaults = createDefaultState(env);
  const settings = normalizeSettings(raw.settings, defaults.settings);
  const maxNeedWait = maxNeedWaitMs(settings);
  const giraffes = isRecord(raw.giraffes) ? raw.giraffes : {};
  const inventory = isRecord(raw.inventory) ? raw.inventory : {};
  const clothes = normalizeClothes(inventory.clothes);
  /** Each item is worn or piled at most once; outfits win over piles, mommy over baby. */
  const taken = new Set<ItemId>();
  const outfits = {} as Record<GiraffeId, Outfit>;
  for (const id of GIRAFFE_IDS) {
    const g = isRecord(giraffes[id]) ? giraffes[id] : {};
    // A save without the field gets the starting outfit; an empty outfit stays empty.
    outfits[id] = normalizeOutfit('outfit' in g ? g.outfit : defaults.giraffes[id].outfit, id, clothes, taken);
  }

  const giraffeState = (id: GiraffeId): GiraffeState => {
    const g = isRecord(giraffes[id]) ? giraffes[id] : {};
    const pos = isRecord(g.position) ? g.position : {};
    const position =
      typeof pos.x === 'number' && typeof pos.y === 'number'
        ? nearestGroundSpot({ x: pos.x, y: pos.y })
        : { ...defaults.giraffes[id].position };
    // The mark and the 'hurt' bubble always come together (M6).
    const { needs, doctor } = reconcileHurt(
      normalizeNeedsState(g.needs, env.now, env.rng, maxNeedWait),
      normalizeDoctorState(g.doctor, env.now),
      env.now,
    );
    return {
      name: normalizeName(g.name),
      position,
      inCart: g.inCart === true,
      needs,
      outfit: outfits[id],
      bath: normalizeBathState(g.bath, id, clothes, taken),
      doctor,
    };
  };
  const cart = isRecord(raw.cart) ? raw.cart : {};

  return {
    version: SAVE_VERSION,
    settings,
    giraffes: {
      mommy: giraffeState('mommy'),
      baby: giraffeState('baby'),
    },
    cart: { x: typeof cart.x === 'number' ? clampCartX(cart.x) : defaults.cart.x },
    inventory: { foods: normalizeFoods(inventory.foods), clothes },
    night: normalizeNightState(raw.night, env.now),
    lastBooBooAt: normalizeLastBooBooAt(raw.lastBooBooAt, env.now),
    rewards: normalizeRewardsState(raw.rewards, env.now),
  };
}

/**
 * Turns any loaded value (or undefined for "no save yet") into a valid, current GameState.
 * Never throws: an unusable save falls back to the defaults.
 * `env` is the load time + rng (the game passes the real clock; the default is EPOCH_ENV).
 */
export function migrate(raw: unknown, chain: MigrationChain = MIGRATIONS, env: SaveEnv = EPOCH_ENV): GameState {
  const upgraded = runMigrations(raw, chain, SAVE_VERSION, env);
  return upgraded ? normalize(upgraded, env) : createDefaultState(env);
}
