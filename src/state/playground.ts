/**
 * The playground (M5), pure logic: where each station is, which giraffe fits where, when playing
 * meets the "bored" need, the swing's motion, the ball's roll, and the hat-tilt gag's roll.
 * No Phaser (src/scenes/activities/Playground.ts renders this and dispatches actions).
 *
 * Stations (giraffes are dropped onto the first five; the ball is flicked):
 *   slide       drop at the top: "wheee" down the chute, a bounce on landing, then off to the side.
 *   swing:big   mommy's swing; swing:small: baby's. Tap (or pull back and let go) to push. Squeaky.
 *   trampoline  a few boings (tap the giraffe for more), then a hop off.
 *   merry       a merry-go-round ride with music (both giraffes fit).
 *   ball        flick it: it rolls, then the nearest free giraffe walks over and nudges it back.
 *
 * Nothing here is saved: a play is a few seconds long. Where a giraffe ends up is saved as usual
 * (`giraffe/place` with `stationSpot`), and a finished play resolves "bored" through
 * `needs/activityDone 'play'` (see `addPlay`).
 */
import {
  BALL_BOUNCE_KEEP,
  BALL_MAX_ROLL_PX,
  BALL_ROLL_PER_SPEED,
  HAT_TILT_CHANCE,
  PLAY_RESOLVE_MS,
  PLAY_RESOLVE_PLAYS,
  SWING_DAMPING_PER_SECOND,
  SWING_MAX_DEGREES,
  SWING_MOVING_DEGREES,
  SWING_PERIOD_MS,
  SWING_PUSH_DEGREES,
} from '../tuning';
import { placeAt, placeById } from '../world/places';
import { rngFromSeed } from './rng';
import type { GiraffeId, GiraffeState } from './schema';
import { nearestGroundSpot, type Point } from './world';

// --- Geometry -------------------------------------------------------------------

export type SwingId = 'big' | 'small';
export const SWING_IDS: readonly SwingId[] = ['big', 'small'];

/** Where a giraffe can be dropped to play. */
export type StationId = 'slide' | 'swing:big' | 'swing:small' | 'trampoline' | 'merry';
export const STATION_IDS: readonly StationId[] = ['slide', 'swing:big', 'swing:small', 'trampoline', 'merry'];

/** Everything that counts as a play (the ball is flicked, not a drop target). */
export type PlayKind = StationId | 'ball';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function rectContains(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
}

export interface SwingGeometry {
  /** Where the ropes hang from. */
  pivot: Point;
  /** Rope length: the seat (the rider's feet) hangs this far below the pivot. */
  length: number;
  /** Seat width (art). */
  seatWidth: number;
}

const PX = placeById('playground').x;
const BACK_Y = 880; // the back row stands here (slide foot, swing seats)
const FRONT_Y = 1000; // the front row (trampoline, merry-go-round)

/**
 * The playground layout in world coordinates, relative to the playground's place in places.ts.
 * Drop zones (`zones`) are tested against the pointer, which holds a giraffe by its middle, so
 * they reach up above each station. They never overlap.
 */
export const PLAYGROUND = {
  slide: {
    /** The rider's feet on the platform at the top... */
    top: { x: PX - 360, y: 600 },
    /** ...at the end of the chute... */
    bottom: { x: PX - 120, y: BACK_Y },
    /** ...and where she hops off to. */
    exit: { x: PX - 40, y: BACK_Y + 20 },
  },
  swings: {
    big: { pivot: { x: PX + 170, y: 170 }, length: BACK_Y - 170, seatWidth: 170 },
    small: { pivot: { x: PX + 380, y: 170 }, length: BACK_Y - 170, seatWidth: 120 },
  } satisfies Record<SwingId, SwingGeometry>,
  trampoline: {
    /** The middle of the mat (the rider's feet). */
    mat: { x: PX - 220, y: FRONT_Y },
    width: 240,
    exit: { x: PX - 400, y: FRONT_Y + 10 },
  },
  merry: {
    center: { x: PX + 240, y: FRONT_Y + 10 },
    /** Riders go round an ellipse of these radii. */
    rx: 120,
    ry: 22,
    exit: { x: PX + 430, y: FRONT_Y },
  },
  ball: {
    home: { x: PX + 10, y: 1045 },
    radius: 42,
    minX: PX - 390,
    maxX: PX + 390,
  },
  zones: {
    slide: { x: PX - 470, y: 300, width: 280, height: 460 },
    'swing:big': { x: PX + 80, y: 260, width: 185, height: 500 },
    'swing:small': { x: PX + 280, y: 260, width: 190, height: 500 },
    trampoline: { x: PX - 340, y: 760, width: 240, height: 315 },
    merry: { x: PX + 80, y: 760, width: 320, height: 315 },
  } satisfies Record<StationId, Rect>,
} as const;

/** The swing that fits a giraffe: the big one for mommy, the little one for the baby. */
export function swingFor(id: GiraffeId): SwingId {
  return id === 'mommy' ? 'big' : 'small';
}

/** Which giraffes a station fits: a swing only fits its own giraffe; the rest fit both. */
export function fitsStation(station: StationId, id: GiraffeId): boolean {
  if (station === 'swing:big') return swingFor(id) === 'big';
  if (station === 'swing:small') return swingFor(id) === 'small';
  return true;
}

/** How many giraffes a station takes at once (both fit on the merry-go-round). */
export function stationCapacity(station: StationId): number {
  return station === 'merry' ? 2 : 1;
}

/** Whether giraffe `id` may join a station that `occupants` are already on. */
export function canJoin(station: StationId, id: GiraffeId, occupants: readonly GiraffeId[]): boolean {
  if (!fitsStation(station, id)) return false;
  const others = occupants.filter((o) => o !== id);
  return others.length < stationCapacity(station);
}

/** The station a giraffe dropped with the pointer at `p` plays on, or null (just the ground). */
export function stationAt(p: Point, id: GiraffeId, occupancy: Partial<Record<StationId, readonly GiraffeId[]>> = {}): StationId | null {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  for (const station of STATION_IDS) {
    if (!rectContains(PLAYGROUND.zones[station], p)) continue;
    return canJoin(station, id, occupancy[station] ?? []) ? station : null;
  }
  return null;
}

/**
 * Where a giraffe playing on `station` is saved as standing (always on the ground band): where she
 * ends up after the play, or under the swing seat she sits on.
 */
export function stationSpot(station: StationId): Point {
  switch (station) {
    case 'slide':
      return nearestGroundSpot(PLAYGROUND.slide.exit);
    case 'swing:big':
    case 'swing:small': {
      const s = PLAYGROUND.swings[station === 'swing:big' ? 'big' : 'small'];
      return nearestGroundSpot({ x: s.pivot.x, y: s.pivot.y + s.length });
    }
    case 'trampoline':
      return nearestGroundSpot(PLAYGROUND.trampoline.exit);
    case 'merry':
      return nearestGroundSpot(PLAYGROUND.merry.exit);
  }
}

/** A giraffe standing on the ground within the playground (not riding in the cart). */
export function isAtPlayground(g: Pick<GiraffeState, 'position' | 'inCart'>): boolean {
  return !g.inCart && placeAt(g.position.x)?.id === 'playground';
}

// --- Meeting "bored" ------------------------------------------------------------

/** How much a giraffe has played since its last met "bored" (not saved). */
export interface PlayProgress {
  /** Finished plays (slide trips, trampoline goes, rides, ball nudges). */
  plays: number;
  /** Time spent on a moving swing (ms). */
  ms: number;
}

export const NO_PLAY: PlayProgress = Object.freeze({ plays: 0, ms: 0 });

/**
 * Adds a finished play (`plays`) and/or swinging time (`ms`). `done` is true when this counts as
 * a full play session: then the scene dispatches `activityDone(id, 'play')` (which clears "bored"
 * if that is the need) and the progress starts over.
 */
export function addPlay(
  progress: PlayProgress,
  add: { plays?: number; ms?: number },
  rule: { plays: number; ms: number } = { plays: PLAY_RESOLVE_PLAYS, ms: PLAY_RESOLVE_MS },
): { progress: PlayProgress; done: boolean } {
  const plays = progress.plays + Math.max(0, add.plays ?? 0);
  const ms = progress.ms + Math.max(0, Number.isFinite(add.ms) ? add.ms! : 0);
  if (plays >= rule.plays || ms >= rule.ms) return { progress: NO_PLAY, done: true };
  return { progress: { plays, ms }, done: false };
}

// --- The hat-tilt gag -----------------------------------------------------------

/**
 * Whether the hat slides sideways during this play (HAT_TILT_CHANCE per playground activity).
 * Only a giraffe wearing a hat. `seed` comes from a Clock (never Math.random in game logic).
 */
export function rollHatTilt(seed: number, wearingHat: boolean, chance: number = HAT_TILT_CHANCE): boolean {
  if (!wearingHat) return false;
  return rngFromSeed(seed)() < chance;
}

// --- Swings ---------------------------------------------------------------------

/** A swing's motion: angle = amplitude * sin(phase) (degrees; positive swings to the right). */
export interface SwingMotion {
  amplitude: number;
  phase: number;
}

export const SWING_AT_REST: SwingMotion = Object.freeze({ amplitude: 0, phase: 0 });

export function swingAngle(s: SwingMotion): number {
  return s.amplitude * Math.sin(s.phase);
}

/** Moving enough to squeak and to count as playing. */
export function isSwinging(s: SwingMotion): boolean {
  return s.amplitude >= SWING_MOVING_DEGREES;
}

/**
 * Advances the swing by `dtMs`. `turned` is true when it passed the end of a swing (where it
 * squeaks). It slowly dies down; below a small amplitude it comes to rest.
 */
export function stepSwing(s: SwingMotion, dtMs: number): { motion: SwingMotion; turned: boolean } {
  const dt = Math.max(0, Number.isFinite(dtMs) ? dtMs : 0);
  if (s.amplitude <= 0 || dt === 0) return { motion: s, turned: false };
  const phase = s.phase + (2 * Math.PI * dt) / SWING_PERIOD_MS;
  // The ends of a swing are at phase π/2 + kπ.
  const turned = Math.floor((phase - Math.PI / 2) / Math.PI) !== Math.floor((s.phase - Math.PI / 2) / Math.PI);
  let amplitude = s.amplitude * Math.pow(SWING_DAMPING_PER_SECOND, dt / 1000);
  if (amplitude < 0.5) amplitude = 0;
  return { motion: { amplitude, phase: amplitude === 0 ? 0 : phase % (2 * Math.PI) }, turned };
}

/** A tap: a push adds swing (keeping its place in the swing), up to SWING_MAX_DEGREES. */
export function pushSwing(s: SwingMotion): SwingMotion {
  // From rest, a push starts it swinging forward from the middle.
  const phase = s.amplitude === 0 ? 0 : s.phase;
  return { amplitude: Math.min(SWING_MAX_DEGREES, s.amplitude + SWING_PUSH_DEGREES), phase };
}

/** A pull-back drag holds the seat at `degrees`; letting go swings from there. */
export function pullSwing(degrees: number): SwingMotion {
  const d = Number.isFinite(degrees) ? Math.max(-SWING_MAX_DEGREES, Math.min(SWING_MAX_DEGREES, degrees)) : 0;
  if (Math.abs(d) < 0.01) return SWING_AT_REST;
  return { amplitude: Math.abs(d), phase: d > 0 ? Math.PI / 2 : -Math.PI / 2 };
}

/** The angle (degrees) of a rope from `pivot` toward the point `p` (0 = straight down). */
export function angleToward(pivot: Point, p: Point): number {
  return (Math.atan2(p.x - pivot.x, Math.max(1, p.y - pivot.y)) * 180) / Math.PI;
}

/** Where the seat (the rider's feet) is at `degrees`. */
export function seatPoint(swing: SwingGeometry, degrees: number): Point {
  const a = (degrees * Math.PI) / 180;
  return { x: swing.pivot.x + swing.length * Math.sin(a), y: swing.pivot.y + swing.length * Math.cos(a) };
}

// --- Ball -----------------------------------------------------------------------

/**
 * Where a ball flicked at `speed` (px/s, signed) from `x` stops: it rolls further the harder the
 * flick (capped), and bounces off the playground's ends. `bounced` says it hit an end.
 */
export function ballRollTarget(x: number, speed: number): { x: number; bounced: boolean } {
  const { minX, maxX } = PLAYGROUND.ball;
  const from = Math.min(maxX, Math.max(minX, Number.isFinite(x) ? x : PLAYGROUND.ball.home.x));
  const v = Number.isFinite(speed) ? speed : 0;
  const dist = Math.max(-BALL_MAX_ROLL_PX, Math.min(BALL_MAX_ROLL_PX, v * BALL_ROLL_PER_SPEED));
  let to = from + dist;
  let bounced = false;
  // Reflect off the ends, losing some roll (at most twice: the roll is shorter than the playground).
  for (let i = 0; i < 2; i++) {
    if (to > maxX) {
      to = maxX - (to - maxX) * BALL_BOUNCE_KEEP;
      bounced = true;
    } else if (to < minX) {
      to = minX + (minX - to) * BALL_BOUNCE_KEEP;
      bounced = true;
    }
  }
  return { x: Math.min(maxX, Math.max(minX, to)), bounced };
}

/** The kick a tap gives: toward the far side of the playground from where the ball is. */
export function ballTapSpeed(x: number, speed: number): number {
  return x <= PLAYGROUND.ball.home.x ? Math.abs(speed) : -Math.abs(speed);
}

/** Which free giraffe fetches the ball: the nearest one (or null if nobody is free). */
export function pickNudger(ballX: number, candidates: readonly { id: GiraffeId; x: number }[]): GiraffeId | null {
  let best: { id: GiraffeId; d: number } | null = null;
  for (const c of candidates) {
    const d = Math.abs(c.x - ballX);
    if (!best || d < best.d) best = { id: c.id, d };
  }
  return best?.id ?? null;
}

/** How far from the ball's middle a giraffe stands to nudge it (it nudges with its nose). */
export const NUDGE_DISTANCE: Readonly<Record<GiraffeId, number>> = { mommy: 230, baby: 160 };

/**
 * Where a giraffe stands to nudge the ball back home: on the far side of the ball, facing home
 * (facing 1 = right). If the ball is already home, it stands to its left.
 */
export function nudgeSpot(ballX: number, id: GiraffeId): { x: number; y: number; facing: 1 | -1 } {
  const side = ballX > PLAYGROUND.ball.home.x ? 1 : -1;
  const spot = nearestGroundSpot({ x: ballX + side * NUDGE_DISTANCE[id], y: PLAYGROUND.ball.home.y - 15 });
  return { ...spot, facing: side === 1 ? -1 : 1 };
}
