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
/** How often the needs driver advances needs (wall-clock). */
export const NEED_TICK_MS = 1_000;

// --- Feeding --------------------------------------------------------------
/** A food dropped within this distance of a mouth (game px) is eaten. */
export const MOUTH_DROP_RADIUS = 120;
/** A basket food pops back into the basket this long after being eaten. */
export const FOOD_RESPAWN_MS = 600;
/** Leaves grow back on a tree this long after being eaten. */
export const TREE_LEAF_REGROW_MS = 1_500;
/** The happy "need met" giggle and heart come this long after the first bite. */
export const NEED_MET_DELAY_MS = 450;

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

// --- World ------------------------------------------------------------------
/** The scrolling world is this wide (the screen is GAME_WIDTH). */
export const WORLD_WIDTH = 7200;
/** Where the sky meets the ground (buildings stand on it). */
export const HORIZON_Y = 740;
/** A giraffe's feet must be between these y values to be standing on the ground. */
export const GROUND_MIN_Y = 820;
export const GROUND_MAX_Y = 1040;
/** Giraffes keep at least this far from the world's left/right edges. */
export const WORLD_EDGE_MARGIN = 140;

// --- Dragging ---------------------------------------------------------------
/** A press has to move this far (game px) before it counts as a drag. */
export const DRAG_THRESHOLD_PX = 8;
/** Snap-back tween on a missed drop. */
export const SNAP_BACK_MS = 260;
/** While dragging near a screen edge, the camera pans toward it... */
export const EDGE_PAN_ZONE_PX = 160;
/** ...at up to this speed (game px per second). */
export const EDGE_PAN_SPEED = 1100;
/** A giraffe dropped in an invalid spot walks back to the ground at this speed (px/s). */
export const GIRAFFE_WALK_SPEED = 420;

// --- Cart -------------------------------------------------------------------
/** The cart's wheels touch the ground at this y. */
export const CART_Y = 1000;
/** Range of the cart's center x. */
export const CART_MIN_X = 400;
export const CART_MAX_X = WORLD_WIDTH - 400;
/** Drop zone around the cart for giraffes (half-width, height above CART_Y). */
export const CART_DROP_HALF_WIDTH = 260;
export const CART_DROP_HEIGHT = 520;

// --- Giraffe idle animation -------------------------------------------------
export const BLINK_INTERVAL_MIN_MS = 2_500;
export const BLINK_INTERVAL_MAX_MS = 5_500;
export const EAR_FLICK_INTERVAL_MIN_MS = 3_000;
export const EAR_FLICK_INTERVAL_MAX_MS = 7_000;
