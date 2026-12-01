/**
 * Dress-up at the shed (M7), pure logic: who can be dressed, what hangs on each rack, and putting
 * clothes on / taking them off. No Phaser (the DressUp scene renders this and dispatches actions).
 *
 * - The racks are not saved: a rack shows every owned item of its size that nobody wears and that
 *   isn't lying on a bath pile (`rackItems`). So "back to the rack" just means "not worn any more",
 *   and outfits + `inventory.clothes` (already in the save) are all the state there is.
 * - A giraffe can be dressed while she is at the shed: standing within DRESSUP_REACH_PX of it, or
 *   riding in the cart parked there.
 * - Wearing an item replaces whatever was in its slot; the old item goes back to its rack.
 *   A dress and a shirt share the `'dress'` slot (see clothes.ts), so they swap too.
 * - Wrong-size items are refused (`wearRefusal` says why; the scene wiggles).
 * - Dress-up meets no need: there is no "wants to dress up" bubble in the design (ALLOWED_NEEDS),
 *   it is just play.
 */
import { DRESSUP_REACH_PX, RACK_CELL_PX, RACK_COLUMNS } from '../tuning';
import { placeById } from '../world/places';
import { CLOTHES, fits, ITEM_IDS, normalizeClothes, wornItems, type ClothingSize, type ClothingSlot, type ItemId, type Outfit } from './clothes';
import { GIRAFFE_IDS, type GameState, type GiraffeId, type GiraffeState } from './schema';

/** Where the giraffe is for dress-up: her cart's x while riding, else where she stands. */
export function dressUpX(g: Pick<GiraffeState, 'position' | 'inCart'>, cartX: number): number {
  return g.inCart ? cartX : g.position.x;
}

/** True while the giraffe is at the shed (standing there, or riding in the cart parked there). */
export function isAtShed(g: Pick<GiraffeState, 'position' | 'inCart'>, cartX: number): boolean {
  return Math.abs(dressUpX(g, cartX) - placeById('shed').x) <= DRESSUP_REACH_PX;
}

/** Items that are not free to hang on a rack: worn by a giraffe, or lying on a bath pile. */
export function itemsInUse(state: GameState): Set<ItemId> {
  const out = new Set<ItemId>();
  for (const id of GIRAFFE_IDS) {
    for (const item of wornItems(state.giraffes[id].outfit)) out.add(item);
    for (const item of state.giraffes[id].bath.pile) out.add(item);
  }
  return out;
}

/** What hangs on the `size` rack: owned items of that size that are free, in ITEM_IDS order. */
export function rackItems(state: GameState, size: ClothingSize): ItemId[] {
  const used = itemsInUse(state);
  return ITEM_IDS.filter((item) => CLOTHES[item].size === size && state.inventory.clothes.includes(item) && !used.has(item));
}

export type WearRefusal =
  /** Not in `inventory.clothes` (not earned yet). */
  | 'not-owned'
  /** Not on a rack right now (worn, or on a bath pile). */
  | 'in-use'
  /** Mommy's things don't fit the baby, and the other way round. */
  | 'wrong-size'
  /** The giraffe isn't at the shed. */
  | 'not-at-shed';

/** Why giraffe `id` can't put `item` on from its rack right now, or null if she can. */
export function wearRefusal(state: GameState, id: GiraffeId, item: ItemId): WearRefusal | null {
  if (!state.inventory.clothes.includes(item)) return 'not-owned';
  if (itemsInUse(state).has(item)) return 'in-use';
  if (!fits(item, id)) return 'wrong-size';
  if (!isAtShed(state.giraffes[id], state.cart.x)) return 'not-at-shed';
  return null;
}

function withOutfit(state: GameState, id: GiraffeId, outfit: Outfit): GameState {
  return { ...state, giraffes: { ...state.giraffes, [id]: { ...state.giraffes[id], outfit } } };
}

/**
 * Giraffe `id` puts `item` on from its rack. Whatever was in that slot goes back to its rack.
 * Refused (same state object) for any `wearRefusal`.
 */
export function wearFromRack(state: GameState, id: GiraffeId, item: ItemId): GameState {
  if (wearRefusal(state, id, item) !== null) return state;
  return withOutfit(state, id, { ...state.giraffes[id].outfit, [CLOTHES[item].slot]: item });
}

/** Giraffe `id` takes off the item in `slot`; it goes back to its rack. Only at the shed. */
export function takeOffToRack(state: GameState, id: GiraffeId, slot: ClothingSlot): GameState {
  const g = state.giraffes[id];
  if (!g.outfit[slot] || !isAtShed(g, state.cart.x)) return state;
  const outfit: Outfit = { ...g.outfit };
  delete outfit[slot];
  return withOutfit(state, id, outfit);
}

/** Adds items to `inventory.clothes` (rewards, M8; dev hooks). Unknown ids are ignored. */
export function unlockClothes(state: GameState, items: readonly ItemId[]): GameState {
  const clothes = normalizeClothes([...state.inventory.clothes, ...items]);
  if (clothes.length === state.inventory.clothes.length) return state;
  return { ...state, inventory: { ...state.inventory, clothes } };
}

// --- Rack geometry (world coordinates) ----------------------------------------------

export interface Point {
  x: number;
  y: number;
}

/** How many cells a rack has: room for every item of its size in the catalog. */
export function rackCapacity(size: ClothingSize): number {
  return ITEM_IDS.filter((item) => CLOTHES[item].size === size).length;
}

/** Center of cell `index` of a rack whose grid's top middle is `rack`, filled row by row. */
export function rackCellPoint(rack: Point, index: number, columns = RACK_COLUMNS, cell = RACK_CELL_PX): Point {
  const col = index % columns;
  const row = Math.floor(index / columns);
  return { x: rack.x + (col - (columns - 1) / 2) * cell, y: rack.y + (row + 0.5) * cell };
}

/** The rack's item grid (its drop zone), as a rectangle. */
export function rackGridBounds(
  rack: Point,
  size: ClothingSize,
  columns = RACK_COLUMNS,
  cell = RACK_CELL_PX,
): { x: number; y: number; width: number; height: number } {
  const rows = Math.max(1, Math.ceil(rackCapacity(size) / columns));
  return { x: rack.x - (columns * cell) / 2, y: rack.y, width: columns * cell, height: rows * cell };
}

/** True when (x, y) lies on the rack's grid, grown by `margin` on every side. */
export function isOverRack(rack: Point, size: ClothingSize, x: number, y: number, margin = 0): boolean {
  const b = rackGridBounds(rack, size);
  return x >= b.x - margin && x <= b.x + b.width + margin && y >= b.y - margin && y <= b.y + b.height + margin;
}
