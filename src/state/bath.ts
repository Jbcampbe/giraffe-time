/**
 * Bath time at the pond (M3), pure logic: who is in the bath, the 4-step flow, the clothes pile,
 * and the scrub/rinse coverage grid. No Phaser (scenes render this and dispatch actions).
 *
 * Flow per giraffe (each one independently):
 *   1. undress: drag each worn item off; it goes to the giraffe's pile (`bath.pile`, saved).
 *   2. scrub:   the brush makes bubbles until BATH_SCRUB_COVERAGE of the body is covered.
 *   3. rinse:   the water washes bubbles away until at most BATH_RINSE_LEFTOVER is left;
 *               then `bath/rinsed` (saved) and `needs/activityDone 'bath'` (clears 'dirty').
 *   4. redress: drag the items from the pile back on (optional; only after rinsing).
 *
 * The pile lives in each giraffe's state, so a reload mid-bath never loses clothes, and pile items
 * stay attributable to their giraffe. Scrub/rinse progress (the bubbles) is not saved: it is a few
 * seconds of play and simply restarts.
 */
import { BATH_RINSE_LEFTOVER, BATH_SCRUB_COVERAGE } from '../tuning';
import { placeAt } from '../world/places';
import { CLOTHES, fits, isItemId, wornItems, type ClothingSlot, type ItemId, type Outfit } from './clothes';
import type { GiraffeId, GiraffeState } from './schema';

/** Saved per-giraffe bath state. */
export interface BathState {
  /** Items taken off at the pond, waiting in the corner pile (in the order they were laid down). */
  pile: ItemId[];
  /** True once the giraffe was rinsed since its last undress: the pile may be put back on. */
  rinsed: boolean;
}

export function createBathState(): BathState {
  return { pile: [], rinsed: false };
}

/**
 * Who gets a bath: a giraffe standing on the ground within the pond's footprint.
 * A giraffe riding in the cart does not count (lift it out first: you can't scrub in a cart).
 */
export function isAtBath(g: Pick<GiraffeState, 'position' | 'inCart'>): boolean {
  return !g.inCart && placeAt(g.position.x)?.id === 'pond';
}

export type BathStep = 'undress' | 'scrub' | 'rinse' | 'redress';

export interface BathStepInput {
  /** Number of items worn. */
  worn: number;
  /** Number of items in this giraffe's pile. */
  pile: number;
  rinsed: boolean;
  /** True once this bath's scrubbing reached the coverage threshold (not saved). */
  scrubbed: boolean;
}

/**
 * Which step the giraffe is on. Clothes come off before scrubbing; the pile only goes back on
 * after rinsing; once everything is back on (or nothing was worn) the next bath can start.
 */
export function bathStep({ worn, pile, rinsed, scrubbed }: BathStepInput): BathStep {
  if (rinsed && pile > 0) return 'redress';
  if (worn > 0) return 'undress';
  return scrubbed ? 'rinse' : 'scrub';
}

/** `bathStep` for a giraffe's saved state plus the scene's scrub progress. */
export function bathStepOf(g: Pick<GiraffeState, 'outfit' | 'bath'>, scrubbed: boolean): BathStep {
  return bathStep({ worn: wornItems(g.outfit).length, pile: g.bath.pile.length, rinsed: g.bath.rinsed, scrubbed });
}

type Dressable = Pick<GiraffeState, 'outfit' | 'bath' | 'position' | 'inCart'>;

/**
 * Takes the item in `slot` off and lays it on the pile (step 1). Only at the pond, and only in the
 * undress step (never while putting clothes back on). Returns the same object when nothing changes.
 */
export function undressToPile<G extends Dressable>(g: G, slot: ClothingSlot): G {
  const item = g.outfit[slot];
  if (!item || !isAtBath(g)) return g;
  if (bathStepOf(g, false) !== 'undress') return g;
  const outfit: Outfit = { ...g.outfit };
  delete outfit[slot];
  return { ...g, outfit, bath: { pile: [...g.bath.pile.filter((i) => i !== item), item], rinsed: false } };
}

/** The giraffe was rinsed clean (step 3 done). Only at the pond. */
export function markRinsed<G extends Dressable>(g: G): G {
  if (g.bath.rinsed || !isAtBath(g)) return g;
  return { ...g, bath: { ...g.bath, rinsed: true } };
}

/**
 * Puts `item` from giraffe `id`'s pile back on (step 4): only after rinsing, and only an item of
 * the giraffe's size. If the slot is somehow taken, the old item swaps onto the pile.
 */
export function redressFromPile<G extends Dressable>(g: G, id: GiraffeId, item: ItemId): G {
  if (!g.bath.rinsed || !g.bath.pile.includes(item) || !fits(item, id)) return g;
  const slot = CLOTHES[item].slot;
  const displaced = g.outfit[slot];
  const pile = g.bath.pile.filter((i) => i !== item);
  if (displaced) pile.push(displaced);
  return { ...g, outfit: { ...g.outfit, [slot]: item }, bath: { ...g.bath, pile } };
}

/**
 * Validates a saved bath state for giraffe `id`: keeps owned items of its size that are not worn
 * or piled elsewhere (`taken`, which it extends).
 */
export function normalizeBathState(raw: unknown, id: GiraffeId, owned: readonly ItemId[], taken: Set<ItemId>): BathState {
  const r = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const pile: ItemId[] = [];
  for (const item of Array.isArray(r.pile) ? r.pile : []) {
    if (!isItemId(item) || !owned.includes(item) || taken.has(item) || !fits(item, id)) continue;
    pile.push(item);
    taken.add(item);
  }
  return { pile, rinsed: r.rinsed === true };
}

// --- Scrub / rinse coverage ----------------------------------------------------

/** Body shapes the grid is laid over, in any consistent coordinates (the scene uses giraffe-local). */
export type BodyShape =
  | { kind: 'rect'; x: number; y: number; width: number; height: number }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  /** A thick line segment (a neck). */
  | { kind: 'capsule'; ax: number; ay: number; bx: number; by: number; r: number };

/**
 * A grid of square cells over the body's bounding box. Only cells whose center lies on the body
 * (`mask`) count. `bubbles[i]` is true while cell i is soapy.
 */
export interface BathGrid {
  x0: number;
  y0: number;
  cell: number;
  cols: number;
  rows: number;
  mask: readonly boolean[];
  /** How many cells are on the body. */
  bodyCells: number;
  bubbles: readonly boolean[];
}

function shapeBounds(s: BodyShape): { x0: number; y0: number; x1: number; y1: number } {
  switch (s.kind) {
    case 'rect':
      return { x0: s.x, y0: s.y, x1: s.x + s.width, y1: s.y + s.height };
    case 'ellipse':
      return { x0: s.cx - s.rx, y0: s.cy - s.ry, x1: s.cx + s.rx, y1: s.cy + s.ry };
    case 'capsule':
      return {
        x0: Math.min(s.ax, s.bx) - s.r,
        y0: Math.min(s.ay, s.by) - s.r,
        x1: Math.max(s.ax, s.bx) + s.r,
        y1: Math.max(s.ay, s.by) + s.r,
      };
  }
}

export function shapeContains(s: BodyShape, x: number, y: number): boolean {
  switch (s.kind) {
    case 'rect':
      return x >= s.x && x <= s.x + s.width && y >= s.y && y <= s.y + s.height;
    case 'ellipse': {
      if (s.rx <= 0 || s.ry <= 0) return false;
      const dx = (x - s.cx) / s.rx;
      const dy = (y - s.cy) / s.ry;
      return dx * dx + dy * dy <= 1;
    }
    case 'capsule': {
      const vx = s.bx - s.ax;
      const vy = s.by - s.ay;
      const len2 = vx * vx + vy * vy;
      const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - s.ax) * vx + (y - s.ay) * vy) / len2));
      return Math.hypot(x - (s.ax + vx * t), y - (s.ay + vy * t)) <= s.r;
    }
  }
}

/** Lays a grid of `cell`-sized squares over the shapes. */
export function createBathGrid(shapes: readonly BodyShape[], cell: number): BathGrid {
  const size = Math.max(1, cell);
  if (shapes.length === 0) return { x0: 0, y0: 0, cell: size, cols: 0, rows: 0, mask: [], bodyCells: 0, bubbles: [] };
  const b = shapes.map(shapeBounds).reduce((a, s) => ({
    x0: Math.min(a.x0, s.x0),
    y0: Math.min(a.y0, s.y0),
    x1: Math.max(a.x1, s.x1),
    y1: Math.max(a.y1, s.y1),
  }));
  const cols = Math.max(1, Math.ceil((b.x1 - b.x0) / size));
  const rows = Math.max(1, Math.ceil((b.y1 - b.y0) / size));
  const mask: boolean[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = b.x0 + (c + 0.5) * size;
      const cy = b.y0 + (r + 0.5) * size;
      mask.push(shapes.some((s) => shapeContains(s, cx, cy)));
    }
  }
  return {
    x0: b.x0,
    y0: b.y0,
    cell: size,
    cols,
    rows,
    mask,
    bodyCells: mask.filter(Boolean).length,
    bubbles: mask.map(() => false),
  };
}

/** Center of cell `index`. */
export function cellCenter(grid: BathGrid, index: number): { x: number; y: number } {
  const c = index % grid.cols;
  const r = Math.floor(index / grid.cols);
  return { x: grid.x0 + (c + 0.5) * grid.cell, y: grid.y0 + (r + 0.5) * grid.cell };
}

/** Body cells whose center is within `radius` of (x, y). */
export function bodyCellsNear(grid: BathGrid, x: number, y: number, radius: number): number[] {
  const out: number[] = [];
  if (grid.cols === 0) return out;
  const c0 = Math.max(0, Math.floor((x - radius - grid.x0) / grid.cell));
  const c1 = Math.min(grid.cols - 1, Math.floor((x + radius - grid.x0) / grid.cell));
  const r0 = Math.max(0, Math.floor((y - radius - grid.y0) / grid.cell));
  const r1 = Math.min(grid.rows - 1, Math.floor((y + radius - grid.y0) / grid.cell));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const i = r * grid.cols + c;
      if (!grid.mask[i]) continue;
      const p = cellCenter(grid, i);
      if (Math.hypot(p.x - x, p.y - y) <= radius) out.push(i);
    }
  }
  return out;
}

/** The brush at (x, y): soaps body cells within `radius`. `changed` lists the newly soapy cells. */
export function scrubAt(grid: BathGrid, x: number, y: number, radius: number): { grid: BathGrid; changed: number[] } {
  const changed = bodyCellsNear(grid, x, y, radius).filter((i) => !grid.bubbles[i]);
  if (changed.length === 0) return { grid, changed };
  const bubbles = [...grid.bubbles];
  for (const i of changed) bubbles[i] = true;
  return { grid: { ...grid, bubbles }, changed };
}

/** The water at (x, y): rinses body cells within `radius`. `changed` lists the cells rinsed. */
export function rinseAt(grid: BathGrid, x: number, y: number, radius: number): { grid: BathGrid; changed: number[] } {
  const changed = bodyCellsNear(grid, x, y, radius).filter((i) => grid.bubbles[i]);
  if (changed.length === 0) return { grid, changed };
  const bubbles = [...grid.bubbles];
  for (const i of changed) bubbles[i] = false;
  return { grid: { ...grid, bubbles }, changed };
}

/** Washes every remaining bubble away (the last splash). */
export function clearBubbles(grid: BathGrid): BathGrid {
  return grid.bubbles.some(Boolean) ? { ...grid, bubbles: grid.mask.map(() => false) } : grid;
}

/** Share of the body covered in bubbles, 0..1. */
export function coverage(grid: BathGrid): number {
  if (grid.bodyCells === 0) return 0;
  let soapy = 0;
  for (let i = 0; i < grid.bubbles.length; i++) if (grid.bubbles[i] && grid.mask[i]) soapy++;
  return soapy / grid.bodyCells;
}

/** Scrubbing is done once enough of the body is soapy. */
export function isScrubbed(grid: BathGrid, threshold = BATH_SCRUB_COVERAGE): boolean {
  return grid.bodyCells > 0 && coverage(grid) >= threshold;
}

/** Rinsing is done once (almost) all bubbles are gone. */
export function isRinsed(grid: BathGrid, leftover = BATH_RINSE_LEFTOVER): boolean {
  return coverage(grid) <= leftover;
}
