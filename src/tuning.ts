/**
 * Every tunable number in the game lives here (build plan §1).
 * Pure constants: no Phaser imports.
 */

// --- Screen ---------------------------------------------------------------
export const GAME_WIDTH = 1920;
export const GAME_HEIGHT = 1080;
/** Smallest touch target, in game pixels. */
export const MIN_HIT_AREA_PX = 64;

// --- Needs ----------------------------------------------------------------
/** A new need appears every 60–120 s per giraffe. */
export const NEED_INTERVAL_MIN_MS = 60_000;
export const NEED_INTERVAL_MAX_MS = 120_000;
/** At most one thought bubble per giraffe at a time. */
export const MAX_BUBBLES_PER_GIRAFFE = 1;

// --- Boo-boos -------------------------------------------------------------
/** Chance of a boo-boo per tree-bark meal. */
export const BOOBOO_CHANCE_TREE_BARK_MEAL = 0.05;
/** Chance of a boo-boo per slide trip. */
export const BOOBOO_CHANCE_SLIDE_TRIP = 0.1;
/** At most one boo-boo per 10 minutes. */
export const BOOBOO_MIN_INTERVAL_MS = 10 * 60_000;

// --- Bedtime --------------------------------------------------------------
/** How long the night lasts; the switch can end it early. */
export const NIGHT_LENGTH_MS = 90_000;

// --- Surprise presents ----------------------------------------------------
/** Presents can start after this many met needs... */
export const PRESENT_MIN_MET_NEEDS = 5;
/** ...with this chance on each later met need... */
export const PRESENT_CHANCE = 0.3;
/** ...and one is guaranteed by this met need. */
export const PRESENT_GUARANTEED_BY = 10;

// --- Playground -----------------------------------------------------------
/** Chance of the hat-tilt gag per playground activity. */
export const HAT_TILT_CHANCE = 0.15;

// --- Sound ----------------------------------------------------------------
export const DEFAULT_MUSIC_VOLUME = 0.6;
export const DEFAULT_SFX_VOLUME = 0.9;

// --- Saving ---------------------------------------------------------------
/** Debounce between a state change and the save write. */
export const SAVE_DEBOUNCE_MS = 400;
