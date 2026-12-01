import { describe, expect, it } from 'vitest';
import {
  bathStep,
  bathStepOf,
  bodyCellsNear,
  cellCenter,
  clearBubbles,
  coverage,
  createBathGrid,
  isAtBath,
  isRinsed,
  isScrubbed,
  markRinsed,
  redressFromPile,
  rinseAt,
  scrubAt,
  shapeContains,
  undressToPile,
  type BodyShape,
} from '../../src/state/bath';
import {
  CLOTHES,
  CLOTHING_SLOTS,
  fits,
  isItemId,
  ITEM_IDS,
  normalizeClothes,
  normalizeOutfit,
  STARTING_CLOTHES,
  STARTING_OUTFITS,
  wornItems,
} from '../../src/state/clothes';
import { activityDone, forceNeed } from '../../src/state/needsActions';
import { ALLOWED_NEEDS } from '../../src/state/needs';
import { createDefaultState, GIRAFFE_IDS, type GameState } from '../../src/state/schema';
import { reduce } from '../../src/state/store';
import { BATH_RINSE_LEFTOVER, BATH_SCRUB_COVERAGE } from '../../src/tuning';
import { placeById } from '../../src/world/places';

const clock = (now: number) => ({ now: () => now, seed: () => 1 });
const pond = placeById('pond');

/** Default state with mommy standing at the pond. */
function atPond(): GameState {
  return reduce(createDefaultState(), { type: 'giraffe/place', id: 'mommy', x: pond.station.x, y: pond.station.y });
}

describe('clothes catalog', () => {
  it('starts with 1 hat and 1 bow each for mommy and baby', () => {
    for (const id of GIRAFFE_IDS) {
      const mine = STARTING_CLOTHES.filter((i) => CLOTHES[i].size === id);
      expect(mine.map((i) => CLOTHES[i].slot).sort()).toEqual(['bow', 'hat']);
    }
    expect(createDefaultState().inventory.clothes).toEqual([...STARTING_CLOTHES]);
  });

  it('every item has a known slot, a size and its own art key', () => {
    const arts = new Set<string>();
    for (const id of ITEM_IDS) {
      expect(CLOTHING_SLOTS).toContain(CLOTHES[id].slot);
      expect(GIRAFFE_IDS).toContain(CLOTHES[id].size);
      arts.add(CLOTHES[id].art);
    }
    expect(arts.size).toBe(ITEM_IDS.length);
  });

  it('starting outfits are the right size, in the right slot, and owned', () => {
    for (const id of GIRAFFE_IDS) {
      const outfit = STARTING_OUTFITS[id];
      for (const [slot, item] of Object.entries(outfit)) {
        expect(CLOTHES[item].slot).toBe(slot);
        expect(fits(item, id)).toBe(true);
        expect(STARTING_CLOTHES).toContain(item);
      }
      expect(createDefaultState().giraffes[id].outfit).toEqual(outfit);
    }
  });

  it('isItemId / fits / wornItems', () => {
    expect(isItemId('hat.sun.baby')).toBe(true);
    expect(isItemId('crown')).toBe(false);
    expect(isItemId('toString')).toBe(false);
    expect(fits('hat.sun.baby', 'baby')).toBe(true);
    expect(fits('hat.sun.baby', 'mommy')).toBe(false);
    expect(wornItems({ bow: 'bow.pink.baby', hat: 'hat.sun.baby' })).toEqual(['hat.sun.baby', 'bow.pink.baby']);
  });

  it('normalizeClothes keeps starters, drops junk and dupes', () => {
    expect(normalizeClothes(undefined)).toEqual([...STARTING_CLOTHES]);
    expect(normalizeClothes(['bow.pink.baby', 'x', 'bow.pink.baby'])).toEqual([...STARTING_CLOTHES]);
  });

  it('normalizeOutfit respects size, slot, ownership and items already taken', () => {
    const taken = new Set(['bow.pink.mommy'] as const);
    const out = normalizeOutfit(
      { hat: 'hat.sun.mommy', bow: 'bow.pink.mommy', shoes: 'hat.sun.mommy' },
      'mommy',
      STARTING_CLOTHES,
      taken as Set<never>,
    );
    expect(out).toEqual({ hat: 'hat.sun.mommy' });
    expect(normalizeOutfit({ hat: 'hat.sun.mommy' }, 'mommy', [], new Set())).toEqual({});
    expect(normalizeOutfit('junk', 'baby', STARTING_CLOTHES, new Set())).toEqual({});
  });
});

describe('who is in the bath', () => {
  it('a giraffe standing within the pond counts; one in the cart or elsewhere does not', () => {
    const s = atPond();
    expect(isAtBath(s.giraffes.mommy)).toBe(true);
    expect(isAtBath(s.giraffes.baby)).toBe(false);
    expect(isAtBath({ ...s.giraffes.mommy, inCart: true })).toBe(false);
    expect(isAtBath({ position: { x: pond.x + pond.width / 2 + 1, y: 900 }, inCart: false })).toBe(false);
    expect(isAtBath({ position: { x: pond.x - pond.width / 2, y: 900 }, inCart: false })).toBe(true);
  });
});

describe('bathStep', () => {
  it('undress → scrub → rinse → redress', () => {
    expect(bathStep({ worn: 2, pile: 0, rinsed: false, scrubbed: false })).toBe('undress');
    expect(bathStep({ worn: 1, pile: 1, rinsed: false, scrubbed: false })).toBe('undress');
    expect(bathStep({ worn: 0, pile: 2, rinsed: false, scrubbed: false })).toBe('scrub');
    expect(bathStep({ worn: 0, pile: 2, rinsed: false, scrubbed: true })).toBe('rinse');
    expect(bathStep({ worn: 0, pile: 2, rinsed: true, scrubbed: false })).toBe('redress');
    expect(bathStep({ worn: 1, pile: 1, rinsed: true, scrubbed: false })).toBe('redress');
  });

  it('once everything is back on (or nothing was worn) the next bath starts', () => {
    expect(bathStep({ worn: 2, pile: 0, rinsed: true, scrubbed: false })).toBe('undress');
    expect(bathStep({ worn: 0, pile: 0, rinsed: true, scrubbed: false })).toBe('scrub');
  });

  it('bathStepOf reads a giraffe', () => {
    expect(bathStepOf(createDefaultState().giraffes.baby, false)).toBe('undress');
  });
});

describe('bath reducers (outfit + pile)', () => {
  it('undress moves a worn item to the pile, only at the pond', () => {
    const away = createDefaultState();
    expect(reduce(away, { type: 'bath/undress', id: 'mommy', slot: 'hat' })).toBe(away);

    let s = atPond();
    s = reduce(s, { type: 'bath/undress', id: 'mommy', slot: 'hat' });
    expect(s.giraffes.mommy.outfit).toEqual({ bow: 'bow.pink.mommy' });
    expect(s.giraffes.mommy.bath).toEqual({ pile: ['hat.sun.mommy'], rinsed: false });
    s = reduce(s, { type: 'bath/undress', id: 'mommy', slot: 'bow' });
    expect(s.giraffes.mommy.outfit).toEqual({});
    expect(s.giraffes.mommy.bath.pile).toEqual(['hat.sun.mommy', 'bow.pink.mommy']);
    // Nothing left in that slot: no change.
    expect(reduce(s, { type: 'bath/undress', id: 'mommy', slot: 'bow' })).toBe(s);
  });

  it('redress needs a rinse first, then puts pile items back in their slots', () => {
    let s = atPond();
    s = reduce(s, { type: 'bath/undress', id: 'mommy', slot: 'hat' });
    s = reduce(s, { type: 'bath/undress', id: 'mommy', slot: 'bow' });
    expect(reduce(s, { type: 'bath/redress', id: 'mommy', item: 'hat.sun.mommy' })).toBe(s);

    s = reduce(s, { type: 'bath/rinsed', id: 'mommy' });
    expect(s.giraffes.mommy.bath.rinsed).toBe(true);
    expect(reduce(s, { type: 'bath/rinsed', id: 'mommy' })).toBe(s);

    // Wrong size (not in her pile, and baby-sized): nothing happens.
    expect(reduce(s, { type: 'bath/redress', id: 'mommy', item: 'hat.sun.baby' })).toBe(s);
    expect(reduce(s, { type: 'bath/redress', id: 'baby', item: 'hat.sun.mommy' })).toBe(s);

    s = reduce(s, { type: 'bath/redress', id: 'mommy', item: 'bow.pink.mommy' });
    expect(s.giraffes.mommy.outfit).toEqual({ bow: 'bow.pink.mommy' });
    expect(s.giraffes.mommy.bath.pile).toEqual(['hat.sun.mommy']);
    // Partly dressed but still rinsed with a pile: no new undressing until the pile is empty.
    expect(reduce(s, { type: 'bath/undress', id: 'mommy', slot: 'bow' })).toBe(s);

    s = reduce(s, { type: 'bath/redress', id: 'mommy', item: 'hat.sun.mommy' });
    expect(s.giraffes.mommy.outfit).toEqual(STARTING_OUTFITS.mommy);
    expect(s.giraffes.mommy.bath.pile).toEqual([]);
    expect(bathStepOf(s.giraffes.mommy, false)).toBe('undress');

    // A new bath: undressing clears the rinsed flag again.
    s = reduce(s, { type: 'bath/undress', id: 'mommy', slot: 'hat' });
    expect(s.giraffes.mommy.bath).toEqual({ pile: ['hat.sun.mommy'], rinsed: false });
  });

  it('rinsed only counts at the pond', () => {
    const s = createDefaultState();
    expect(reduce(s, { type: 'bath/rinsed', id: 'baby' })).toBe(s);
  });

  it('redressFromPile works anywhere once rinsed; markRinsed is idempotent', () => {
    const g = {
      ...createDefaultState().giraffes.mommy,
      outfit: { hat: 'hat.sun.mommy' as const },
      bath: { pile: ['bow.pink.mommy' as const], rinsed: true },
    };
    const out = redressFromPile(g, 'mommy', 'bow.pink.mommy');
    expect(out.outfit).toEqual({ hat: 'hat.sun.mommy', bow: 'bow.pink.mommy' });
    expect(out.bath).toEqual({ pile: [], rinsed: true });
    expect(markRinsed(g)).toBe(g);
  });

  it('dirty is allowed to tick, and a bath (activityDone) clears it', () => {
    expect(ALLOWED_NEEDS).toContain('dirty');
    let s = reduce(atPond(), forceNeed('mommy', 'dirty', clock(1000)));
    expect(s.giraffes.mommy.needs.active).toBe('dirty');
    s = reduce(s, activityDone('mommy', 'bath', clock(2000)));
    expect(s.giraffes.mommy.needs).toMatchObject({ active: null, lastResolved: 'dirty' });
  });

  it('undressToPile ignores a giraffe in the cart at the pond', () => {
    const g = { ...atPond().giraffes.mommy, inCart: true };
    expect(undressToPile(g, 'hat')).toBe(g);
  });
});

describe('coverage grid', () => {
  const body: BodyShape[] = [{ kind: 'rect', x: 0, y: 0, width: 100, height: 100 }];

  it('lays cells over the shapes and masks only body cells', () => {
    const grid = createBathGrid(body, 10);
    expect(grid.cols).toBe(10);
    expect(grid.rows).toBe(10);
    expect(grid.bodyCells).toBe(100);
    expect(coverage(grid)).toBe(0);

    const round = createBathGrid([{ kind: 'ellipse', cx: 0, cy: 0, rx: 50, ry: 50 }], 10);
    expect(round.bodyCells).toBeLessThan(100);
    expect(round.bodyCells).toBeGreaterThan(60);
    expect(cellCenter(round, 0)).toEqual({ x: -45, y: -45 });
    expect(round.mask[0]).toBe(false);
  });

  it('capsule and rect hit tests', () => {
    const neck: BodyShape = { kind: 'capsule', ax: 0, ay: 0, bx: 0, by: -100, r: 10 };
    expect(shapeContains(neck, 5, -50)).toBe(true);
    expect(shapeContains(neck, 15, -50)).toBe(false);
    expect(shapeContains(neck, 0, -108)).toBe(true);
    expect(shapeContains({ kind: 'ellipse', cx: 0, cy: 0, rx: 0, ry: 5 }, 0, 0)).toBe(false);
  });

  it('scrubbing soaps cells near the brush; repeat strokes change nothing', () => {
    const grid = createBathGrid(body, 10);
    const first = scrubAt(grid, 50, 50, 15);
    expect(first.changed.length).toBeGreaterThan(0);
    expect(coverage(first.grid)).toBeCloseTo(first.changed.length / 100);
    const again = scrubAt(first.grid, 50, 50, 15);
    expect(again.changed).toEqual([]);
    expect(again.grid).toBe(first.grid);
    // The input grid is never mutated.
    expect(coverage(grid)).toBe(0);
  });

  it('the brush off the body does nothing', () => {
    const grid = createBathGrid(body, 10);
    expect(scrubAt(grid, 500, 500, 30).changed).toEqual([]);
    expect(bodyCellsNear(createBathGrid([], 10), 0, 0, 10)).toEqual([]);
  });

  it('reaches the scrub threshold by sweeping, then rinses back down', () => {
    let grid = createBathGrid(body, 10);
    for (let y = 5; y < 100 && !isScrubbed(grid); y += 20) {
      for (let x = 5; x < 100; x += 10) grid = scrubAt(grid, x, y, 12).grid;
    }
    expect(coverage(grid)).toBeGreaterThanOrEqual(BATH_SCRUB_COVERAGE);
    expect(isRinsed(grid)).toBe(false);
    for (let y = 5; y < 100; y += 20) {
      for (let x = 5; x < 100; x += 10) grid = rinseAt(grid, x, y, 15).grid;
    }
    expect(coverage(grid)).toBeLessThanOrEqual(BATH_RINSE_LEFTOVER);
    expect(isRinsed(grid)).toBe(true);
    expect(coverage(clearBubbles(grid))).toBe(0);
  });

  it('an empty grid is never scrubbed', () => {
    expect(isScrubbed(createBathGrid([], 10))).toBe(false);
  });
});
