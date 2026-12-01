/**
 * Pure world geometry: where giraffes may stand, cart seating, edge auto-pan.
 * No Phaser imports, so scenes ask these helpers instead of deciding outcomes themselves.
 */
import {
  CART_DROP_HALF_WIDTH,
  CART_DROP_HEIGHT,
  CART_MAX_X,
  CART_MIN_X,
  CART_Y,
  EDGE_PAN_SPEED,
  EDGE_PAN_ZONE_PX,
  GIRAFFE_WALK_SPEED,
  GROUND_MAX_Y,
  GROUND_MIN_Y,
  WORLD_EDGE_MARGIN,
  WORLD_WIDTH,
} from '../tuning';
import type { GiraffeId } from './schema';

export interface Point {
  x: number;
  y: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const finiteOr = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);

/** True when a giraffe's feet at `p` stand on the ground band (not in the sky, not off the world). */
export function isValidGiraffeSpot(p: Point): boolean {
  return (
    Number.isFinite(p.x) &&
    Number.isFinite(p.y) &&
    p.y >= GROUND_MIN_Y &&
    p.y <= GROUND_MAX_Y &&
    p.x >= WORLD_EDGE_MARGIN &&
    p.x <= WORLD_WIDTH - WORLD_EDGE_MARGIN
  );
}

/** The nearest spot on the ground band: where a giraffe dropped at `p` walks back to. */
export function nearestGroundSpot(p: Point): Point {
  return {
    x: clamp(finiteOr(p.x, WORLD_WIDTH / 2), WORLD_EDGE_MARGIN, WORLD_WIDTH - WORLD_EDGE_MARGIN),
    y: clamp(finiteOr(p.y, GROUND_MIN_Y), GROUND_MIN_Y, GROUND_MAX_Y),
  };
}

/** How long the walk from `from` to `to` takes, in ms (at least a short step). */
export function walkDurationMs(from: Point, to: Point): number {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  return Math.max(250, Math.round((distance / GIRAFFE_WALK_SPEED) * 1000));
}

export function clampCartX(x: number): number {
  return clamp(finiteOr(x, CART_MIN_X), CART_MIN_X, CART_MAX_X);
}

/** Height of the cart's floor above CART_Y (where riding giraffes' feet go). */
export const CART_FLOOR_HEIGHT = 70;

/**
 * Seat offsets from the cart's center x. Each giraffe has its own seat, so both always fit:
 * mommy sits at the back (left), baby at the front (right, nearer the handle).
 */
export const CART_SEATS: Readonly<Record<GiraffeId, number>> = { mommy: -78, baby: 92 };

/** World position of a riding giraffe's feet. */
export function cartSeatPosition(id: GiraffeId, cartX: number): Point {
  return { x: cartX + CART_SEATS[id], y: CART_Y - CART_FLOOR_HEIGHT };
}

/** True when `p` (the pointer, in world coordinates) is over the cart's drop zone. */
export function isInCartDropZone(p: Point, cartX: number): boolean {
  return (
    Math.abs(p.x - cartX) <= CART_DROP_HALF_WIDTH && p.y <= CART_Y + 40 && p.y >= CART_Y - CART_DROP_HEIGHT
  );
}

/**
 * Camera auto-pan while dragging near a screen edge. `screenX` is the pointer's x on screen
 * (0..screenWidth). Returns a signed speed in px/s: negative pans left, positive pans right.
 * Speed ramps up linearly the closer the pointer is to the edge.
 */
export function edgePanVelocity(screenX: number, screenWidth: number): number {
  if (screenX < EDGE_PAN_ZONE_PX) {
    return -EDGE_PAN_SPEED * Math.min(1, (EDGE_PAN_ZONE_PX - screenX) / EDGE_PAN_ZONE_PX);
  }
  if (screenX > screenWidth - EDGE_PAN_ZONE_PX) {
    return EDGE_PAN_SPEED * Math.min(1, (screenX - (screenWidth - EDGE_PAN_ZONE_PX)) / EDGE_PAN_ZONE_PX);
  }
  return 0;
}
