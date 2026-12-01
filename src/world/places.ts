/**
 * The six places in the world, in one data module so every milestone can find its station.
 * Pure data: no Phaser imports (ESLint enforces this).
 *
 * World coordinates: x runs 0..WORLD_WIDTH left to right, y runs 0..GAME_HEIGHT top to bottom.
 * Buildings stand on HORIZON_Y; giraffes walk on the ground band GROUND_MIN_Y..GROUND_MAX_Y.
 */
import { CART_MAX_X, CART_MIN_X, GROUND_MIN_Y, GROUND_MAX_Y } from '../tuning';

export type PlaceId = 'barn' | 'savanna' | 'pond' | 'playground' | 'doctor' | 'shed';

/** What happens at a place (matches the design doc). */
export type PlaceActivity = 'sleep' | 'feed' | 'bath' | 'play' | 'doctor' | 'dressup';

export interface Place {
  id: PlaceId;
  activity: PlaceActivity;
  /** Center x of the place's building/scenery. */
  x: number;
  /** Rough width of the building/scenery (for drawing and "is the cart here?" checks). */
  width: number;
  /** Where giraffes stand to do the activity (on the ground band, in front of the building). */
  station: { x: number; y: number };
  /**
   * Food trees: leaf clusters hang from them that can be dragged to a giraffe's mouth
   * (the savanna's trees, and the trees next to the playground).
   */
  foodTrees?: readonly { x: number }[];
  /**
   * The food basket (savanna only). It stands in the foreground, in front of the ground band,
   * so a giraffe can never hide it.
   */
  basket?: { x: number; y: number };
  /**
   * The bath props (pond only), all in the foreground: the corner pile where undressed clothes
   * are laid, and the rest spots of the scrub brush and the water can.
   */
  bath?: { pile: { x: number; y: number }; brush: { x: number; y: number }; water: { x: number; y: number } };
  /**
   * The doctor's things (doctor house only), in the foreground on a little tray: the bucket of
   * warm water (the soft brush rests in it), the ointment bottle and the bandage.
   */
  doctor?: { bucket: { x: number; y: number }; ointment: { x: number; y: number }; bandage: { x: number; y: number } };
  /**
   * The dress-up racks (shed only), in the foreground: mommy-sized and baby-sized. Each point is
   * the top middle of the rack's item grid (see `rackCellPoint` in state/dressUp.ts). Both stand
   * left of the shed, so a cart parked at the shed keeps its handle clear.
   */
  dressUp?: { racks: { mommy: { x: number; y: number }; baby: { x: number; y: number } } };
}

const STATION_Y = Math.round((GROUND_MIN_Y + GROUND_MAX_Y) / 2);

export const PLACES: readonly Place[] = [
  { id: 'barn', activity: 'sleep', x: 800, width: 620, station: { x: 800, y: STATION_Y } },
  {
    id: 'savanna',
    activity: 'feed',
    x: 2000,
    width: 900,
    station: { x: 2000, y: STATION_Y },
    foodTrees: [{ x: 1720 }, { x: 2280 }],
    // Right of the station, clear of the cart's handle when the cart starts (or parks) here.
    basket: { x: 2230, y: GROUND_MAX_Y + 38 },
  },
  {
    id: 'pond',
    activity: 'bath',
    x: 3200,
    width: 760,
    station: { x: 3200, y: STATION_Y },
    // Pile in the right-hand corner; tools on the left (clear of a cart parked at the pond).
    bath: {
      pile: { x: 3690, y: GROUND_MAX_Y - 10 },
      brush: { x: 2580, y: GROUND_MAX_Y - 24 },
      water: { x: 2720, y: GROUND_MAX_Y - 56 },
    },
  },
  {
    id: 'playground',
    activity: 'play',
    x: 4350,
    width: 900,
    station: { x: 4350, y: STATION_Y },
    foodTrees: [{ x: 4960 }],
  },
  {
    id: 'doctor',
    activity: 'doctor',
    x: 5650,
    width: 520,
    station: { x: 5650, y: STATION_Y },
    // Left of the house, clear of a cart parked here (its handle sticks out to the right).
    doctor: {
      bucket: { x: 5070, y: GROUND_MAX_Y + 22 },
      ointment: { x: 5210, y: GROUND_MAX_Y - 140 },
      bandage: { x: 5340, y: GROUND_MAX_Y - 8 },
    },
  },
  {
    id: 'shed',
    activity: 'dressup',
    x: 6550,
    width: 460,
    station: { x: 6550, y: STATION_Y },
    dressUp: { racks: { mommy: { x: 6040, y: 640 }, baby: { x: 6272, y: 640 } } },
  },
];

export function placeById(id: PlaceId): Place {
  const place = PLACES.find((p) => p.id === id);
  if (!place) throw new Error(`Unknown place ${id}`);
  return place;
}

/** The place whose center is nearest to world x. */
export function nearestPlace(x: number): Place {
  let best = PLACES[0]!;
  for (const place of PLACES) if (Math.abs(place.x - x) < Math.abs(best.x - x)) best = place;
  return best;
}

/** The place whose footprint contains world x, or null between places. */
export function placeAt(x: number): Place | null {
  return PLACES.find((p) => Math.abs(p.x - x) <= p.width / 2) ?? null;
}

/** Where the giraffes and cart start on a fresh save: in front of the barn, home. */
export const START = {
  mommy: { x: 1180, y: 930 },
  baby: { x: 1400, y: 980 },
  cartX: Math.min(CART_MAX_X, Math.max(CART_MIN_X, 1720)),
} as const;
