import { describe, expect, it } from 'vitest';
import { redressFromPile, undressToPile, markRinsed } from '../../src/state/bath';
import {
  CLOTHES,
  CLOTHES_UNLOCK_ORDER,
  CLOTHING_SLOTS,
  ITEM_IDS,
  STARTING_CLOTHES,
  STARTING_OUTFITS,
  type ItemId,
} from '../../src/state/clothes';
import { EPOCH_ENV } from '../../src/state/clock';
import {
  isAtShed,
  isOverRack,
  itemsInUse,
  rackCapacity,
  rackCellPoint,
  rackGridBounds,
  rackItems,
  takeOffToRack,
  unlockClothes,
  wearFromRack,
  wearRefusal,
} from '../../src/state/dressUp';
import { ALLOWED_NEEDS, NEED_ACTIVITY } from '../../src/state/needs';
import { createLocalStorageBackend, loadState, saveState } from '../../src/state/persistence';
import { createDefaultState, GIRAFFE_IDS, migrate, SAVE_VERSION, type GameState } from '../../src/state/schema';
import { reduce } from '../../src/state/store';
import { DRESSUP_REACH_PX, GAME_HEIGHT, MIN_HIT_AREA_PX, RACK_CELL_PX, WORLD_WIDTH } from '../../src/tuning';
import { placeById } from '../../src/world/places';

const shed = placeById('shed');
const pond = placeById('pond');
const ALL: ItemId[] = [...ITEM_IDS];

/** Default state with both giraffes standing at the shed, owning every item. */
function atShed(): GameState {
  let s = createDefaultState();
  s = reduce(s, { type: 'giraffe/place', id: 'mommy', x: shed.station.x, y: shed.station.y });
  s = reduce(s, { type: 'giraffe/place', id: 'baby', x: shed.station.x + 150, y: 1000 });
  return reduce(s, { type: 'clothes/unlock', items: ALL });
}

describe('clothes catalog (M7)', () => {
  it('has an item of every slot for both sizes', () => {
    for (const size of GIRAFFE_IDS) {
      const slots = new Set(ITEM_IDS.filter((i) => CLOTHES[i].size === size).map((i) => CLOTHES[i].slot));
      expect([...slots].sort()).toEqual([...CLOTHING_SLOTS].sort());
    }
  });

  it('dresses and shirts share the one dress slot', () => {
    expect(CLOTHES['dress.dots.mommy'].slot).toBe('dress');
    expect(CLOTHES['shirt.stripes.mommy'].slot).toBe('dress');
  });

  it('starting clothes + the unlock order cover every item exactly once, in matching pairs', () => {
    const unlocks = CLOTHES_UNLOCK_ORDER.flat();
    expect([...STARTING_CLOTHES, ...unlocks].sort()).toEqual([...ITEM_IDS].sort());
    expect(new Set(unlocks).size).toBe(unlocks.length);
    for (const pair of CLOTHES_UNLOCK_ORDER) {
      expect(pair.map((i) => CLOTHES[i].size).sort()).toEqual(['baby', 'mommy']);
      expect(CLOTHES[pair[0]!].slot).toBe(CLOTHES[pair[1]!].slot);
    }
    // Build plan §1: dresses → shirts → flower hat → shoes → necklaces → bead hat.
    expect(CLOTHES_UNLOCK_ORDER.map((p) => p[0]!.split('.').slice(0, 2).join('.'))).toEqual([
      'dress.dots',
      'shirt.stripes',
      'hat.flower',
      'shoes.sparkle',
      'necklace.beads',
      'hat.beads',
    ]);
  });

  it('dress-up meets no need', () => {
    expect(Object.values(NEED_ACTIVITY)).not.toContain('dressup');
    expect(ALLOWED_NEEDS).not.toContain('dressup');
  });
});

describe('who can be dressed', () => {
  it('a giraffe at the shed, or riding in the cart parked there', () => {
    const s = atShed();
    expect(isAtShed(s.giraffes.mommy, s.cart.x)).toBe(true);
    expect(isAtShed({ position: { x: pond.x, y: 900 }, inCart: false }, s.cart.x)).toBe(false);
    expect(isAtShed({ position: { x: shed.x + DRESSUP_REACH_PX, y: 900 }, inCart: false }, 0)).toBe(true);
    expect(isAtShed({ position: { x: shed.x - DRESSUP_REACH_PX - 1, y: 900 }, inCart: false }, 0)).toBe(false);
    // In the cart, the cart's position counts (not her last ground spot).
    expect(isAtShed({ position: { x: pond.x, y: 900 }, inCart: true }, shed.x)).toBe(true);
    expect(isAtShed({ position: { x: shed.x, y: 900 }, inCart: true }, pond.x)).toBe(false);
  });

  it('the dress-up area does not reach the doctor house', () => {
    const doctor = placeById('doctor');
    expect(shed.x - DRESSUP_REACH_PX).toBeGreaterThanOrEqual(doctor.x + doctor.width / 2);
  });
});

describe('racks', () => {
  it('a fresh save has empty racks: both giraffes wear their hat and bow', () => {
    const s = createDefaultState();
    expect(rackItems(s, 'mommy')).toEqual([]);
    expect(rackItems(s, 'baby')).toEqual([]);
    expect([...itemsInUse(s)].sort()).toEqual([...STARTING_CLOTHES].sort());
  });

  it('show owned, free items of their size only', () => {
    const s = atShed();
    expect(rackItems(s, 'mommy')).toEqual(ITEM_IDS.filter((i) => CLOTHES[i].size === 'mommy' && !STARTING_CLOTHES.includes(i)));
    for (const item of rackItems(s, 'baby')) expect(CLOTHES[item].size).toBe('baby');
    // Not owned yet: not on the rack.
    expect(rackItems(createDefaultState(), 'mommy')).not.toContain('dress.dots.mommy');
  });

  it('items lying on a bath pile are not on a rack', () => {
    let s = reduce(createDefaultState(), { type: 'giraffe/place', id: 'mommy', x: pond.x, y: 900 });
    s = reduce(s, { type: 'bath/undress', id: 'mommy', slot: 'hat' });
    expect(s.giraffes.mommy.bath.pile).toEqual(['hat.sun.mommy']);
    expect(rackItems(s, 'mommy')).toEqual([]);
    expect(wearRefusal(s, 'mommy', 'hat.sun.mommy')).toBe('in-use');
  });

  it('cells are big enough to touch, inside the rack, and on screen', () => {
    for (const size of GIRAFFE_IDS) {
      const rack = shed.dressUp!.racks[size];
      const b = rackGridBounds(rack, size);
      expect(RACK_CELL_PX).toBeGreaterThanOrEqual(MIN_HIT_AREA_PX);
      const seen = new Set<string>();
      for (let i = 0; i < rackCapacity(size); i++) {
        const p = rackCellPoint(rack, i);
        expect(isOverRack(rack, size, p.x, p.y)).toBe(true);
        seen.add(`${p.x},${p.y}`);
      }
      expect(seen.size).toBe(rackCapacity(size));
      expect(b.y + b.height).toBeLessThanOrEqual(GAME_HEIGHT);
      expect(b.x + b.width).toBeLessThanOrEqual(WORLD_WIDTH);
      // Within reach of the shed, so a giraffe standing by her rack can be dressed.
      expect(Math.abs(rack.x - shed.x)).toBeLessThan(DRESSUP_REACH_PX);
    }
    const m = rackGridBounds(shed.dressUp!.racks.mommy, 'mommy');
    const b = rackGridBounds(shed.dressUp!.racks.baby, 'baby');
    expect(m.x + m.width).toBeLessThanOrEqual(b.x); // side by side, not overlapping
    expect(isOverRack(shed.dressUp!.racks.mommy, 'mommy', b.x + b.width / 2, b.y + 10)).toBe(false);
  });
});

describe('putting clothes on', () => {
  it('refuses the wrong size (no change at all)', () => {
    const s = atShed();
    expect(wearRefusal(s, 'baby', 'dress.dots.mommy')).toBe('wrong-size');
    expect(wearFromRack(s, 'baby', 'dress.dots.mommy')).toBe(s);
    expect(reduce(s, { type: 'dressUp/wear', id: 'mommy', item: 'shoes.sparkle.baby' })).toBe(s);
  });

  it('puts an item on from the rack', () => {
    const s = atShed();
    const next = reduce(s, { type: 'dressUp/wear', id: 'mommy', item: 'dress.dots.mommy' });
    expect(next.giraffes.mommy.outfit).toEqual({ ...STARTING_OUTFITS.mommy, dress: 'dress.dots.mommy' });
    expect(rackItems(next, 'mommy')).not.toContain('dress.dots.mommy');
    expect(next.giraffes.baby).toBe(s.giraffes.baby);
  });

  it('replaces what was in the slot; the old item goes back to its rack', () => {
    const s = atShed();
    expect(rackItems(s, 'baby')).not.toContain('hat.sun.baby');
    const next = reduce(s, { type: 'dressUp/wear', id: 'baby', item: 'hat.flower.baby' });
    expect(next.giraffes.baby.outfit.hat).toBe('hat.flower.baby');
    expect(next.giraffes.baby.outfit.bow).toBe('bow.pink.baby');
    expect(rackItems(next, 'baby')).toContain('hat.sun.baby');
    expect(rackItems(next, 'baby')).not.toContain('hat.flower.baby');
  });

  it('a shirt swaps a dress off (same slot)', () => {
    let s = reduce(atShed(), { type: 'dressUp/wear', id: 'mommy', item: 'dress.dots.mommy' });
    s = reduce(s, { type: 'dressUp/wear', id: 'mommy', item: 'shirt.stripes.mommy' });
    expect(s.giraffes.mommy.outfit.dress).toBe('shirt.stripes.mommy');
    expect(rackItems(s, 'mommy')).toContain('dress.dots.mommy');
  });

  it('can wear all five slots at once', () => {
    let s = atShed();
    for (const item of ['dress.dots.baby', 'shoes.sparkle.baby', 'necklace.beads.baby', 'hat.beads.baby'] as const) {
      s = reduce(s, { type: 'dressUp/wear', id: 'baby', item });
    }
    expect(s.giraffes.baby.outfit).toEqual({
      dress: 'dress.dots.baby',
      shoes: 'shoes.sparkle.baby',
      necklace: 'necklace.beads.baby',
      hat: 'hat.beads.baby',
      bow: 'bow.pink.baby',
    });
  });

  it('refuses items not owned, not on a rack, or a giraffe away from the shed', () => {
    const fresh = reduce(createDefaultState(), { type: 'giraffe/place', id: 'mommy', x: shed.x, y: 900 });
    expect(wearRefusal(fresh, 'mommy', 'dress.dots.mommy')).toBe('not-owned');
    const s = atShed();
    expect(wearRefusal(s, 'mommy', 'hat.sun.mommy')).toBe('in-use'); // she's wearing it
    const away = reduce(s, { type: 'giraffe/place', id: 'mommy', x: pond.x, y: 900 });
    expect(wearRefusal(away, 'mommy', 'dress.dots.mommy')).toBe('not-at-shed');
    expect(reduce(away, { type: 'dressUp/wear', id: 'mommy', item: 'dress.dots.mommy' })).toBe(away);
    expect(wearRefusal(s, 'mommy', 'dress.dots.mommy')).toBeNull();
  });

  it('works for a giraffe riding in the cart parked at the shed', () => {
    let s = reduce(createDefaultState(), { type: 'clothes/unlock', items: ALL });
    s = reduce(s, { type: 'giraffe/enterCart', id: 'baby' });
    expect(reduce(s, { type: 'dressUp/wear', id: 'baby', item: 'dress.dots.baby' })).toBe(s);
    s = reduce(s, { type: 'cart/move', x: shed.x });
    expect(reduce(s, { type: 'dressUp/wear', id: 'baby', item: 'dress.dots.baby' }).giraffes.baby.outfit.dress).toBe('dress.dots.baby');
  });
});

describe('taking clothes off', () => {
  it('back to the rack', () => {
    const s = atShed();
    const next = reduce(s, { type: 'dressUp/takeOff', id: 'mommy', slot: 'bow' });
    expect(next.giraffes.mommy.outfit).toEqual({ hat: 'hat.sun.mommy' });
    expect(rackItems(next, 'mommy')).toContain('bow.pink.mommy');
    // And on again.
    const again = reduce(next, { type: 'dressUp/wear', id: 'mommy', item: 'bow.pink.mommy' });
    expect(again.giraffes.mommy.outfit).toEqual(STARTING_OUTFITS.mommy);
  });

  it('nothing to take off, or away from the shed: no change', () => {
    const s = atShed();
    expect(takeOffToRack(s, 'mommy', 'shoes')).toBe(s);
    const home = createDefaultState();
    expect(reduce(home, { type: 'dressUp/takeOff', id: 'mommy', slot: 'hat' })).toBe(home);
  });
});

describe('clothes/unlock', () => {
  it('adds items in catalog order, ignores junk, and is idempotent', () => {
    const s = createDefaultState();
    const next = reduce(s, { type: 'clothes/unlock', items: ['necklace.beads.baby', 'dress.dots.mommy'] });
    expect(next.inventory.clothes).toEqual([...STARTING_CLOTHES, 'dress.dots.mommy', 'necklace.beads.baby']);
    expect(reduce(next, { type: 'clothes/unlock', items: ['dress.dots.mommy'] })).toBe(next);
    expect(unlockClothes(s, ['crown' as ItemId])).toBe(s);
  });
});

describe('outfits are saved (no save-format change)', () => {
  function dressed(): GameState {
    let s = atShed();
    s = reduce(s, { type: 'dressUp/wear', id: 'mommy', item: 'dress.dots.mommy' });
    s = reduce(s, { type: 'dressUp/wear', id: 'mommy', item: 'necklace.beads.mommy' });
    s = reduce(s, { type: 'dressUp/takeOff', id: 'mommy', slot: 'bow' });
    s = reduce(s, { type: 'dressUp/wear', id: 'baby', item: 'shirt.stripes.baby' });
    s = reduce(s, { type: 'dressUp/wear', id: 'baby', item: 'shoes.sparkle.baby' });
    return reduce(s, { type: 'dressUp/wear', id: 'baby', item: 'hat.flower.baby' });
  }

  it('serialize → migrate keeps outfits, owned clothes and racks', () => {
    const s = dressed();
    expect(s.version).toBe(SAVE_VERSION);
    const loaded = migrate(JSON.parse(JSON.stringify(s)), undefined, EPOCH_ENV);
    for (const id of GIRAFFE_IDS) expect(loaded.giraffes[id].outfit).toEqual(s.giraffes[id].outfit);
    expect(loaded.inventory.clothes).toEqual(s.inventory.clothes);
    expect(rackItems(loaded, 'mommy')).toEqual(rackItems(s, 'mommy'));
    expect(rackItems(loaded, 'baby')).toEqual(rackItems(s, 'baby'));
    expect(loaded.giraffes.mommy.outfit).toEqual({ dress: 'dress.dots.mommy', necklace: 'necklace.beads.mommy', hat: 'hat.sun.mommy' });
  });

  it('round-trips through saveState / loadState', async () => {
    const data = new Map<string, string>();
    const backend = createLocalStorageBackend({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) });
    const s = dressed();
    await saveState(s, backend);
    const loaded = await loadState(backend, EPOCH_ENV);
    for (const id of GIRAFFE_IDS) expect(loaded.giraffes[id].outfit).toEqual(s.giraffes[id].outfit);
  });
});

describe('the bath with the new slots', () => {
  it('undresses all five slots to the pile and puts them back on after rinsing', () => {
    let s = atShed();
    for (const item of ['dress.dots.mommy', 'shoes.sparkle.mommy', 'necklace.beads.mommy'] as const) {
      s = reduce(s, { type: 'dressUp/wear', id: 'mommy', item });
    }
    const outfit = s.giraffes.mommy.outfit;
    expect(Object.keys(outfit).sort()).toEqual([...CLOTHING_SLOTS].sort());
    let g = { ...s.giraffes.mommy, position: { x: pond.x, y: 900 } };
    for (const slot of CLOTHING_SLOTS) g = undressToPile(g, slot);
    expect(g.outfit).toEqual({});
    expect([...g.bath.pile].sort()).toEqual(Object.values(outfit).sort());
    g = markRinsed(g);
    for (const item of [...g.bath.pile]) g = redressFromPile(g, 'mommy', item);
    expect(g.outfit).toEqual(outfit);
    expect(g.bath.pile).toEqual([]);
  });
});
