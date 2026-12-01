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

// --- Bath (pond) ----------------------------------------------------------
/** Scrubbing is done once this share of the body is soapy (coverage grid, see state/bath.ts). */
export const BATH_SCRUB_COVERAGE = 0.6;
/** Rinsing is done once at most this share of the body is still soapy. */
export const BATH_RINSE_LEFTOVER = 0.12;
/** Size of a coverage grid cell (game px). */
export const BATH_GRID_CELL_PX = 36;
/** The brush soaps cells within this radius of the pointer... */
export const BATH_BRUSH_RADIUS = 70;
/** ...and the water rinses cells within this radius. */
export const BATH_RINSE_RADIUS = 95;
/** Bubbles per newly soapy cell. */
export const BATH_BUBBLES_PER_CELL = 2;
/** At most one scrub / splash sound this often while dragging a tool. */
export const BATH_TOOL_SOUND_MS = 260;
/** A worn item dropped at least this far from its giraffe's body (game px) goes to the pile too. */
export const BATH_UNDRESS_DROP_DISTANCE = 90;
/** A pile item dropped within this distance of its giraffe's body is put back on. */
export const BATH_REDRESS_DROP_MARGIN = 40;
/** The fold animation before an item flies to the pile. */
export const BATH_FOLD_MS = 360;
/** Folded clothes on the pile are at most this wide (game px), so a big dress fits on the towel (M7). */
export const BATH_PILE_ITEM_MAX_PX = 170;

// --- Boo-boos -------------------------------------------------------------
/** Chance of a boo-boo per tree-bark meal. */
export const BOOBOO_CHANCE_TREE_BARK_MEAL = 0.05;
/** Chance of a boo-boo per slide trip. */
export const BOOBOO_CHANCE_SLIDE_TRIP = 0.1;
/** At most one boo-boo per 10 minutes. */
export const BOOBOO_MIN_INTERVAL_MS = 10 * 60_000;

// --- Doctor (M6) --------------------------------------------------------------
/** Washing is done after the wet brush has rubbed this far (game px) over the mark. */
export const DOCTOR_WASH_RUB_PX = 700;
/** The brush washes while its bristles are within this distance of the mark (game px). */
export const DOCTOR_WASH_RADIUS = 95;
/** One drag step never counts for more than this (a jump across the screen isn't rubbing). */
export const DOCTOR_WASH_MAX_STEP_PX = 120;
/** Ointment and the bandage stick when dropped within this distance of the mark (game px). */
export const DOCTOR_MARK_DROP_RADIUS = 120;
/** The bandage stays on this long after the treatment... */
export const DOCTOR_BANDAGE_STAY_MS = 2 * 60_000;
/** ...then fades away over this long. */
export const DOCTOR_BANDAGE_FADE_MS = 1_500;
/** At most one brush sound this often while rubbing. */
export const DOCTOR_TOOL_SOUND_MS = 260;
/** Mommy's kiss (a hurt baby at the doctor, mommy there too): the lean and the flying heart. */
export const DOCTOR_KISS_MS = 1_100;
/** Mommy walks over to stand this far beside the baby before the kiss (game px). */
export const DOCTOR_KISS_GAP_PX = 230;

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

// --- Bedtime (barn, M4) -------------------------------------------------------
// (NIGHT_LENGTH_MS, the night length itself, is in the Bedtime section above.)
/** The switch can't end the night until it has lasted this long (no instant off-on double taps). */
export const NIGHT_MIN_MS = 1_500;
/** How dark the world gets at night (alpha of the dark-blue overlay). */
export const NIGHT_DIM_ALPHA = 0.62;
/** Lights dim (and stars + moon fade in) over this long after the switch is flipped. */
export const NIGHT_FADE_MS = 2_500;
/** At dawn the lights come back (and the sky turns day) over this long. */
export const DAWN_FADE_MS = 2_200;
/** Sleeping giraffes close their eyes this slowly... */
export const NIGHT_EYE_CLOSE_MS = 2_600;
/** ...and open them this fast at dawn. */
export const DAWN_EYE_OPEN_MS = 900;
/** The switch shows while the camera's center is within the barn's footprint plus this margin (px). */
export const BEDTIME_SWITCH_VIEW_MARGIN = 220;
// --- Playground (M5) --------------------------------------------------------
// (HAT_TILT_CHANCE is in the Playground section above.)
/** "bored" is met after this many finished plays (a slide trip, a trampoline go, a merry-go-round ride, a ball nudge)... */
export const PLAY_RESOLVE_PLAYS = 1;
/** ...or after this much swinging (ms on a moving swing). */
export const PLAY_RESOLVE_MS = 6_000;
/** Slide: a beat at the top, then the slide down, then the landing bounce. */
export const SLIDE_START_DELAY_MS = 300;
export const SLIDE_DOWN_MS = 900;
export const SLIDE_LAND_MS = 420;
/** Trampoline: bounces per go (tapping the giraffe adds more, up to the max). */
export const TRAMPOLINE_BOUNCES = 4;
export const TRAMPOLINE_MAX_BOUNCES = 8;
/** One bounce (up and down), and how high (game px; the baby goes a little less high). */
export const TRAMPOLINE_BOUNCE_MS = 620;
export const TRAMPOLINE_BOUNCE_HEIGHT = 200;
/** Merry-go-round: one ride, and how fast it turns (turns per second). */
export const MERRY_RIDE_MS = 6_000;
export const MERRY_TURNS_PER_SECOND = 0.35;
/** Swings: one full swing (there and back), and how much a push or a pull-back can give. */
export const SWING_PERIOD_MS = 2_400;
/** Each tap adds this much swing (degrees of amplitude)... */
export const SWING_PUSH_DEGREES = 9;
/** ...up to this (also the most a pull-back drag can lift the seat). */
export const SWING_MAX_DEGREES = 32;
/** Swinging slowly dies down: amplitude kept per second. */
export const SWING_DAMPING_PER_SECOND = 0.9;
/** Below this amplitude the swing counts as still (no squeak, no play time). */
export const SWING_MOVING_DEGREES = 3;
/** Ball: a flick's roll distance per (px/s) of throw speed, capped. Taps give a small kick. */
export const BALL_ROLL_PER_SPEED = 0.35;
export const BALL_MAX_ROLL_PX = 700;
/** Share of the leftover roll the ball keeps after bouncing off a playground end. */
export const BALL_BOUNCE_KEEP = 0.5;
export const BALL_TAP_SPEED = 900;
/** Rolling speed of the ball (px/s) for the animation; and how long a giraffe waits before going to fetch it. */
export const BALL_ROLL_SPEED = 650;
export const BALL_FETCH_DELAY_MS = 350;
/** The hat-tilt gag: the hat slides, stays crooked for a beat, then a head shake fixes it. */
export const HAT_TILT_HOLD_MS = 700;

// --- Dress-up (shed, M7) ------------------------------------------------------
/** A giraffe (or the cart she rides in) within this distance of the shed's center can be dressed. */
export const DRESSUP_REACH_PX = 640;
/** Each rack shows its clothes in a grid this many columns wide... */
export const RACK_COLUMNS = 2;
/** ...of square cells this big (game px; also the item's touch target, >= MIN_HIT_AREA_PX). */
export const RACK_CELL_PX = 104;
/** A rack item dropped within this distance of a giraffe's body counts as dropped on her. */
export const DRESSUP_DROP_MARGIN = 40;
/** A worn item dropped at least this far from its giraffe's body (game px) goes back to its rack. */
export const DRESSUP_UNDRESS_DROP_DISTANCE = 90;

// --- Rewards (M8) -------------------------------------------------------------
// (The present roll itself, PRESENT_MIN_MET_NEEDS / PRESENT_CHANCE / PRESENT_GUARANTEED_BY, is in
// the Surprise presents section above.)
/** A present earned by a met need is delivered this long after (the giggle and heart play first). */
export const PRESENT_DELIVERY_DELAY_MS = 2_500;
/** Mommy and baby walk over to the front of the screen in at most this long. */
export const PRESENT_WALK_MAX_MS = 2_600;
/** Where they stand: this far left (mommy) / right (baby) of the screen's middle (game px). */
export const PRESENT_MOMMY_OFFSET_PX = 260;
export const PRESENT_BABY_OFFSET_PX = 230;
/** The "Thank you!" bubble shows this long before the box is handed over. */
export const PRESENT_THANKS_MS = 1_400;
/** The present box (also its touch target, >= MIN_HIT_AREA_PX) in game px. */
export const PRESENT_BOX_PX = 170;
/** Opening: the lid pops, then the new item flies to the basket / rack over this long. */
export const PRESENT_FLY_MS = 1_100;
/** Confetti pieces per opened present (an all-earned confetti present gets twice as many). */
export const PRESENT_CONFETTI_PIECES = 36;

// --- Grown-up corner (M10) ------------------------------------------------------
/** The grown-up corner opens after the corner button is held this long (a toddler tap does nothing). */
export const GROWNUPS_HOLD_MS = 2_000;
/** With reduce motion on, big one-off moves (trampoline bounces, the happy hop) are this much smaller. */
export const REDUCED_MOTION_SCALE = 0.35;
/** With reduce motion on, a present's confetti is this many pieces that fade in place (no flying). */
export const REDUCED_MOTION_CONFETTI_PIECES = 10;
/** "Reset everything" and "Bring back the set-aside save" need a second hold this long. */
export const GROWNUPS_CONFIRM_HOLD_MS = 1_500;
/** "Needs come: slower": each wait for a new need is this many times longer. */
export const NEED_SLOWER_SCALE = 2;
/** "Presents: more often": presents can start after this many met needs... */
export const PRESENT_MORE_MIN_MET_NEEDS = 2;
/** ...with this chance on each later met need... */
export const PRESENT_MORE_CHANCE = 0.5;
/** ...and one is guaranteed by this met need. */
export const PRESENT_MORE_GUARANTEED_BY = 5;
