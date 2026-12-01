/**
 * Clothes (pure data + validation). Each item fits one outfit slot on one giraffe size.
 * The dress-up shed (M7, see dressUp.ts) shows the owned items nobody wears on its two racks;
 * rewards (M8) add more items in `CLOTHES_UNLOCK_ORDER`.
 *
 * Slots: the design's five ("dress or shirt", hat, shoes, necklace, bow). Dresses and shirts share
 * the one `'dress'` slot (it covers the torso), so a giraffe wears a dress *or* a shirt, and putting
 * on one swaps the other back to the rack. The slot keeps the name `'dress'` because it is saved.
 *
 * To add an item: extend ItemId and CLOTHES here, then give it art in
 * src/entities/clothesArt.ts (texture key = `CLOTHES[id].art`).
 */
import type { GiraffeId } from './schema';

/** Outfit slots (the same names as the giraffe rig's `OutfitSlot`). */
export type ClothingSlot = 'dress' | 'shoes' | 'necklace' | 'hat' | 'bow';
export const CLOTHING_SLOTS: readonly ClothingSlot[] = ['dress', 'shoes', 'necklace', 'hat', 'bow'];

/** Clothes come mommy-sized or baby-sized; a giraffe only wears its own size. */
export type ClothingSize = GiraffeId;

export type ItemId =
  // Starting clothes (build plan §1).
  | 'hat.sun.mommy'
  | 'bow.pink.mommy'
  | 'hat.sun.baby'
  | 'bow.pink.baby'
  // Earned (M8), see CLOTHES_UNLOCK_ORDER.
  | 'dress.dots.mommy'
  | 'dress.dots.baby'
  | 'shirt.stripes.mommy'
  | 'shirt.stripes.baby'
  | 'hat.flower.mommy'
  | 'hat.flower.baby'
  | 'shoes.sparkle.mommy'
  | 'shoes.sparkle.baby'
  | 'necklace.beads.mommy'
  | 'necklace.beads.baby'
  | 'hat.beads.mommy'
  | 'hat.beads.baby';

export interface ClothingItem {
  slot: ClothingSlot;
  size: ClothingSize;
  /** Texture key of the item's art (placeholder art is baked in clothesArt.ts). */
  art: string;
}

/** Every known item, in rack order (the art key is always `clothes.<item id>`). */
export const CLOTHES: Readonly<Record<ItemId, ClothingItem>> = {
  'hat.sun.mommy': { slot: 'hat', size: 'mommy', art: 'clothes.hat.sun.mommy' },
  'bow.pink.mommy': { slot: 'bow', size: 'mommy', art: 'clothes.bow.pink.mommy' },
  'hat.sun.baby': { slot: 'hat', size: 'baby', art: 'clothes.hat.sun.baby' },
  'bow.pink.baby': { slot: 'bow', size: 'baby', art: 'clothes.bow.pink.baby' },
  'dress.dots.mommy': { slot: 'dress', size: 'mommy', art: 'clothes.dress.dots.mommy' },
  'dress.dots.baby': { slot: 'dress', size: 'baby', art: 'clothes.dress.dots.baby' },
  'shirt.stripes.mommy': { slot: 'dress', size: 'mommy', art: 'clothes.shirt.stripes.mommy' },
  'shirt.stripes.baby': { slot: 'dress', size: 'baby', art: 'clothes.shirt.stripes.baby' },
  'hat.flower.mommy': { slot: 'hat', size: 'mommy', art: 'clothes.hat.flower.mommy' },
  'hat.flower.baby': { slot: 'hat', size: 'baby', art: 'clothes.hat.flower.baby' },
  'shoes.sparkle.mommy': { slot: 'shoes', size: 'mommy', art: 'clothes.shoes.sparkle.mommy' },
  'shoes.sparkle.baby': { slot: 'shoes', size: 'baby', art: 'clothes.shoes.sparkle.baby' },
  'necklace.beads.mommy': { slot: 'necklace', size: 'mommy', art: 'clothes.necklace.beads.mommy' },
  'necklace.beads.baby': { slot: 'necklace', size: 'baby', art: 'clothes.necklace.beads.baby' },
  'hat.beads.mommy': { slot: 'hat', size: 'mommy', art: 'clothes.hat.beads.mommy' },
  'hat.beads.baby': { slot: 'hat', size: 'baby', art: 'clothes.hat.beads.baby' },
};

export const ITEM_IDS: readonly ItemId[] = Object.keys(CLOTHES) as ItemId[];

/** What a giraffe wears: at most one item per slot. */
export type Outfit = Partial<Record<ClothingSlot, ItemId>>;

/** Build plan §1: 1 hat and 1 bow each for mommy and baby. */
export const STARTING_CLOTHES: readonly ItemId[] = ['hat.sun.mommy', 'bow.pink.mommy', 'hat.sun.baby', 'bow.pink.baby'];

/**
 * The clothes rewards unlock (M8), in this fixed order (build plan §1: dresses → shirts →
 * flower hat → shoes → necklaces → bead hat). Each entry is one present: a matching pair, one for
 * mommy's rack and one for the baby's. Together with STARTING_CLOTHES this covers every item.
 */
export const CLOTHES_UNLOCK_ORDER: readonly (readonly ItemId[])[] = [
  ['dress.dots.mommy', 'dress.dots.baby'],
  ['shirt.stripes.mommy', 'shirt.stripes.baby'],
  ['hat.flower.mommy', 'hat.flower.baby'],
  ['shoes.sparkle.mommy', 'shoes.sparkle.baby'],
  ['necklace.beads.mommy', 'necklace.beads.baby'],
  ['hat.beads.mommy', 'hat.beads.baby'],
];

/** A fresh save starts with both giraffes wearing their hat and bow. */
export const STARTING_OUTFITS: Readonly<Record<GiraffeId, Outfit>> = {
  mommy: { hat: 'hat.sun.mommy', bow: 'bow.pink.mommy' },
  baby: { hat: 'hat.sun.baby', bow: 'bow.pink.baby' },
};

export function isItemId(value: unknown): value is ItemId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(CLOTHES, value);
}

export function isClothingSlot(value: unknown): value is ClothingSlot {
  return typeof value === 'string' && (CLOTHING_SLOTS as readonly string[]).includes(value);
}

/** True when `item` is the right size for giraffe `id`. */
export function fits(item: ItemId, id: GiraffeId): boolean {
  return CLOTHES[item].size === id;
}

/** The worn items, in slot order. */
export function wornItems(outfit: Outfit): ItemId[] {
  const out: ItemId[] = [];
  for (const slot of CLOTHING_SLOTS) {
    const item = outfit[slot];
    if (item) out.push(item);
  }
  return out;
}

/**
 * Validates a saved clothes list: drops unknown entries and duplicates, and makes sure the
 * starting clothes are always there (they can never be lost). Returned in ITEM_IDS order.
 */
export function normalizeClothes(raw: unknown): ItemId[] {
  const out: ItemId[] = [];
  for (const item of [...STARTING_CLOTHES, ...(Array.isArray(raw) ? raw : [])]) {
    if (isItemId(item) && !out.includes(item)) out.push(item);
  }
  return out.sort((a, b) => ITEM_IDS.indexOf(a) - ITEM_IDS.indexOf(b));
}

/**
 * Validates a saved outfit for giraffe `id`: keeps only owned items of the right size in their
 * own slot, skipping any item in `taken` (already worn or in a pile elsewhere). Adds what it keeps
 * to `taken`.
 */
export function normalizeOutfit(raw: unknown, id: GiraffeId, owned: readonly ItemId[], taken: Set<ItemId>): Outfit {
  const r = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: Outfit = {};
  for (const slot of CLOTHING_SLOTS) {
    const item = r[slot];
    if (!isItemId(item) || !owned.includes(item) || taken.has(item)) continue;
    if (CLOTHES[item].slot !== slot || !fits(item, id)) continue;
    out[slot] = item;
    taken.add(item);
  }
  return out;
}
