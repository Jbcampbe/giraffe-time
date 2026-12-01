import { describe, expect, it } from 'vitest';
import {
  CART_SEATS,
  cartSeatPosition,
  clampCartX,
  edgePanVelocity,
  isInCartDropZone,
  isValidGiraffeSpot,
  nearestGroundSpot,
  walkDurationMs,
} from '../../src/state/world';
import {
  CART_MAX_X,
  CART_MIN_X,
  CART_Y,
  EDGE_PAN_SPEED,
  EDGE_PAN_ZONE_PX,
  GROUND_MAX_Y,
  GROUND_MIN_Y,
  WORLD_EDGE_MARGIN,
  WORLD_WIDTH,
} from '../../src/tuning';

describe('giraffe drop validity', () => {
  it('accepts the ground band and rejects the sky, below the ground and off the world', () => {
    expect(isValidGiraffeSpot({ x: 2000, y: GROUND_MIN_Y })).toBe(true);
    expect(isValidGiraffeSpot({ x: 2000, y: GROUND_MAX_Y })).toBe(true);
    expect(isValidGiraffeSpot({ x: 2000, y: 300 })).toBe(false);
    expect(isValidGiraffeSpot({ x: 2000, y: GROUND_MAX_Y + 1 })).toBe(false);
    expect(isValidGiraffeSpot({ x: 10, y: 900 })).toBe(false);
    expect(isValidGiraffeSpot({ x: WORLD_WIDTH, y: 900 })).toBe(false);
    expect(isValidGiraffeSpot({ x: Number.NaN, y: 900 })).toBe(false);
  });

  it('walks a sky drop straight down to the ground and keeps valid spots unchanged', () => {
    expect(nearestGroundSpot({ x: 2000, y: 200 })).toEqual({ x: 2000, y: GROUND_MIN_Y });
    expect(nearestGroundSpot({ x: -5, y: 2000 })).toEqual({ x: WORLD_EDGE_MARGIN, y: GROUND_MAX_Y });
    expect(nearestGroundSpot({ x: 2100, y: 900 })).toEqual({ x: 2100, y: 900 });
    expect(isValidGiraffeSpot(nearestGroundSpot({ x: Number.NaN, y: Number.NaN }))).toBe(true);
  });

  it('takes longer to walk further, with a minimum step', () => {
    expect(walkDurationMs({ x: 0, y: 0 }, { x: 0, y: 0 })).toBe(250);
    expect(walkDurationMs({ x: 0, y: 0 }, { x: 0, y: 2000 })).toBeGreaterThan(
      walkDurationMs({ x: 0, y: 0 }, { x: 0, y: 1000 }),
    );
  });
});

describe('cart', () => {
  it('clamps the cart to the world', () => {
    expect(clampCartX(-100)).toBe(CART_MIN_X);
    expect(clampCartX(1e9)).toBe(CART_MAX_X);
    expect(clampCartX(3000)).toBe(3000);
  });

  it('gives each giraffe its own seat so both fit', () => {
    const mommy = cartSeatPosition('mommy', 3000);
    const baby = cartSeatPosition('baby', 3000);
    expect(mommy.x).not.toBe(baby.x);
    expect(Math.abs(CART_SEATS.mommy - CART_SEATS.baby)).toBeGreaterThan(100);
    expect(mommy.y).toBeLessThan(CART_Y);
    // Seats move with the cart.
    expect(cartSeatPosition('baby', 3500).x - baby.x).toBe(500);
  });

  it('detects drops over the cart', () => {
    expect(isInCartDropZone({ x: 3000, y: CART_Y - 100 }, 3000)).toBe(true);
    expect(isInCartDropZone({ x: 3200, y: CART_Y - 400 }, 3000)).toBe(true);
    expect(isInCartDropZone({ x: 3600, y: CART_Y - 100 }, 3000)).toBe(false);
    expect(isInCartDropZone({ x: 3000, y: 100 }, 3000)).toBe(false);
  });
});

describe('edgePanVelocity', () => {
  it('is zero in the middle and ramps up toward each edge', () => {
    expect(edgePanVelocity(960, 1920)).toBe(0);
    expect(edgePanVelocity(0, 1920)).toBe(-EDGE_PAN_SPEED);
    expect(edgePanVelocity(1920, 1920)).toBe(EDGE_PAN_SPEED);
    const half = edgePanVelocity(1920 - EDGE_PAN_ZONE_PX / 2, 1920);
    expect(half).toBeCloseTo(EDGE_PAN_SPEED / 2);
  });
});
