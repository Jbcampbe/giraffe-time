/**
 * Placeholder clothes art, baked from Graphics under each item's `CLOTHES[id].art` key (a loaded
 * texture with the same key wins, M9). Items are drawn centered on their slot anchor
 * (see giraffeRig.ts `slots`), so a hat's brim sits on the head and a bow sits by the ear.
 * Baby-sized hats and bows are the same drawings, smaller; dresses, shirts, shoes and necklaces
 * are drawn from each giraffe's own body dimensions (giraffeRig.ts), so they fit her shape.
 *
 * Every slot has art (M7): sun / flower / bead hats, bows, polka-dot dresses, striped shirts
 * (both in the 'dress' slot), sparkly shoes and bead necklaces.
 */
import type Phaser from 'phaser';
import { CLOTHES, ITEM_IDS, type ClothingItem, type ItemId } from '../state/clothes';
import { bake } from './giraffeArt';
import { GIRAFFE_RIGS, type GiraffeDims } from './giraffeRig';

const OUTLINE = 0x6b4220;

/** Baby things are this much smaller than mommy things. */
const SIZE_SCALE = { mommy: 1, baby: 0.84 } as const;

function drawSunHat(g: Phaser.GameObjects.Graphics, s: number): void {
  // A straw sun hat with a pink ribbon and a daisy. The anchor is near the brim.
  g.fillStyle(0xf2cf6b, 1);
  g.fillEllipse(0, 14 * s, 176 * s, 38 * s); // brim
  g.lineStyle(5, OUTLINE, 1);
  g.strokeEllipse(0, 14 * s, 176 * s, 38 * s);
  g.fillStyle(0xf7dc85, 1);
  g.fillRoundedRect(-50 * s, -42 * s, 100 * s, 60 * s, { tl: 40 * s, tr: 40 * s, bl: 6 * s, br: 6 * s }); // crown
  g.lineStyle(5, OUTLINE, 1);
  g.strokeRoundedRect(-50 * s, -42 * s, 100 * s, 60 * s, { tl: 40 * s, tr: 40 * s, bl: 6 * s, br: 6 * s });
  g.fillStyle(0xff7fa8, 1);
  g.fillRect(-50 * s, -4 * s, 100 * s, 16 * s); // ribbon
  g.fillStyle(0xffffff, 1);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.fillCircle(30 * s + Math.cos(a) * 9 * s, 4 * s + Math.sin(a) * 9 * s, 6 * s);
  }
  g.fillStyle(0xffd23f, 1);
  g.fillCircle(30 * s, 4 * s, 6 * s);
}

function drawBow(g: Phaser.GameObjects.Graphics, s: number): void {
  // A big pink polka-dot bow.
  const pink = 0xff6f9f;
  g.fillStyle(pink, 1);
  g.fillTriangle(0, 0, -40 * s, -24 * s, -40 * s, 24 * s);
  g.fillTriangle(0, 0, 40 * s, -24 * s, 40 * s, 24 * s);
  g.fillCircle(-36 * s, 0, 22 * s);
  g.fillCircle(36 * s, 0, 22 * s);
  g.lineStyle(4, 0xb23a66, 1);
  g.strokeCircle(-36 * s, 0, 22 * s);
  g.strokeCircle(36 * s, 0, 22 * s);
  g.fillStyle(0xffffff, 0.9);
  for (const [x, y] of [
    [-40, -8],
    [-30, 10],
    [38, -6],
    [30, 12],
  ] as const) {
    g.fillCircle(x * s, y * s, 4 * s);
  }
  g.fillStyle(0xe2457c, 1);
  g.fillCircle(0, 0, 13 * s);
  g.lineStyle(4, 0xb23a66, 1);
  g.strokeCircle(0, 0, 13 * s);
}

/** A party sun hat in lilac, covered in flowers. */
function drawFlowerHat(g: Phaser.GameObjects.Graphics, s: number): void {
  g.fillStyle(0xc9a7f2, 1);
  g.fillEllipse(0, 14 * s, 172 * s, 36 * s); // brim
  g.lineStyle(5, 0x7a52b3, 1);
  g.strokeEllipse(0, 14 * s, 172 * s, 36 * s);
  g.fillStyle(0xd9bff7, 1);
  g.fillRoundedRect(-48 * s, -40 * s, 96 * s, 56 * s, { tl: 38 * s, tr: 38 * s, bl: 6 * s, br: 6 * s }); // crown
  g.lineStyle(5, 0x7a52b3, 1);
  g.strokeRoundedRect(-48 * s, -40 * s, 96 * s, 56 * s, { tl: 38 * s, tr: 38 * s, bl: 6 * s, br: 6 * s });
  const flower = (x: number, y: number, petal: number, color: number): void => {
    g.fillStyle(color, 1);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      g.fillCircle(x + Math.cos(a) * petal * 1.3, y + Math.sin(a) * petal * 1.3, petal);
    }
    g.fillStyle(0xffd23f, 1);
    g.fillCircle(x, y, petal * 0.9);
  };
  flower(-26 * s, -14 * s, 8 * s, 0xff7fa8);
  flower(4 * s, -26 * s, 7 * s, 0xffffff);
  flower(30 * s, -8 * s, 8 * s, 0x7fd0ff);
  flower(-58 * s, 10 * s, 6 * s, 0xffffff);
  flower(60 * s, 12 * s, 6 * s, 0xff7fa8);
}

/** A cozy knitted hat with strings of beads and a pompom. */
function drawBeadHat(g: Phaser.GameObjects.Graphics, s: number): void {
  g.fillStyle(0x5ec8b0, 1);
  g.fillRoundedRect(-62 * s, -34 * s, 124 * s, 52 * s, { tl: 56 * s, tr: 56 * s, bl: 10 * s, br: 10 * s }); // dome
  g.lineStyle(5, 0x2f7d6c, 1);
  g.strokeRoundedRect(-62 * s, -34 * s, 124 * s, 52 * s, { tl: 56 * s, tr: 56 * s, bl: 10 * s, br: 10 * s });
  g.fillStyle(0xfff3c4, 1);
  g.fillRoundedRect(-68 * s, 6 * s, 136 * s, 22 * s, 10 * s); // cuff
  g.lineStyle(4, 0x2f7d6c, 1);
  g.strokeRoundedRect(-68 * s, 6 * s, 136 * s, 22 * s, 10 * s);
  const beads = [0xff6f9f, 0xffd23f, 0x7fd0ff, 0xb57cf2];
  for (let i = 0; i < 9; i++) {
    g.fillStyle(beads[i % beads.length]!, 1);
    g.fillCircle((-56 + i * 14) * s, 17 * s, 5 * s);
  }
  for (let i = 0; i < 5; i++) {
    g.fillStyle(beads[(i + 1) % beads.length]!, 1);
    g.fillCircle((-36 + i * 18) * s, (-12 + Math.abs(i - 2) * 4) * s, 5 * s);
  }
  g.fillStyle(0xff8fc0, 1);
  g.fillCircle(0, -38 * s, 14 * s); // pompom
  g.lineStyle(4, 0xb23a66, 1);
  g.strokeCircle(0, -38 * s, 14 * s);
}

/** Half-size of each item's texture box around its slot anchor (boxes are symmetric). */
function itemHalf(item: ClothingItem): { w: number; h: number } {
  const s = SIZE_SCALE[item.size];
  const d = GIRAFFE_RIGS[item.size].dims;
  switch (item.slot) {
    case 'hat':
      return { w: 92 * s, h: 56 * s };
    case 'bow':
      return { w: 62 * s, h: 28 * s };
    case 'dress':
      return { w: d.bodyWidth / 2 + 16, h: d.bodyHeight / 2 + 44 };
    case 'shoes':
      return { w: Math.max(...d.legXs.map(Math.abs)) + d.legWidth / 2 + 16, h: 24 };
    case 'necklace':
      return { w: d.neckWidth / 2 + 26, h: 44 };
  }
}

/** A polka-dot dress: covers the lower torso and flares into a scalloped skirt. */
function drawDress(g: Phaser.GameObjects.Graphics, d: GiraffeDims): void {
  const bw = d.bodyWidth;
  const bh = d.bodyHeight;
  const top = -bh * 0.18;
  const bottom = bh / 2 + 26;
  const corners = { tl: 30, tr: 30, bl: 16, br: 16 };
  g.fillStyle(0xff8fc0, 1);
  g.fillRoundedRect(-bw / 2 - 6, top, bw + 12, bottom - top, corners);
  // Scalloped hem.
  const n = Math.round(bw / 34);
  for (let i = 0; i <= n; i++) g.fillCircle(-bw / 2 - 6 + ((bw + 12) * i) / n, bottom, 14);
  g.lineStyle(4, 0xb23a66, 1);
  g.strokeRoundedRect(-bw / 2 - 6, top, bw + 12, bottom - top, corners);
  // Waist ribbon with a tiny bow.
  g.fillStyle(0xffffff, 1);
  g.fillRect(-bw / 2 - 6, top + 6, bw + 12, 14);
  g.fillStyle(0xe2457c, 1);
  g.fillTriangle(0, top + 13, -18, top + 2, -18, top + 24);
  g.fillTriangle(0, top + 13, 18, top + 2, 18, top + 24);
  g.fillCircle(0, top + 13, 6);
  // Polka dots.
  g.fillStyle(0xffffff, 0.95);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 7; c++) {
      const x = -bw / 2 + 20 + c * ((bw - 40) / 6) + (r % 2) * 14;
      const y = top + 38 + r * ((bottom - top - 50) / 3);
      if (Math.abs(x) < bw / 2) g.fillCircle(x, y, 6);
    }
  }
}

/** A striped shirt: wraps the whole torso, with a collar where the neck starts. */
function drawShirt(g: Phaser.GameObjects.Graphics, d: GiraffeDims): void {
  const rx = d.bodyWidth / 2 + 8;
  const ry = d.bodyHeight / 2 + 8;
  g.fillStyle(0x6fb8ff, 1);
  g.fillEllipse(0, 0, rx * 2, ry * 2);
  g.fillStyle(0xffffff, 1);
  for (let y = -ry + 14; y < ry - 6; y += 26) {
    const half = rx * Math.sqrt(Math.max(0, 1 - ((y + 5) / ry) ** 2)) - 4;
    if (half > 6) g.fillRect(-half, y, half * 2, 10);
  }
  g.lineStyle(4, 0x2f6fb3, 1);
  g.strokeEllipse(0, 0, rx * 2, ry * 2);
  // Collar and two buttons.
  const cx = d.neckBase.x;
  const cy = Math.max(-ry + 10, d.neckBase.y - d.bodyY + 6);
  g.fillStyle(0xffffff, 1);
  g.fillTriangle(cx - 30, cy - 4, cx, cy + 20, cx - 6, cy - 10);
  g.fillTriangle(cx + 30, cy - 4, cx, cy + 20, cx + 6, cy - 10);
  g.fillStyle(0xffd23f, 1);
  g.fillCircle(cx - 14, cy + 34, 5);
  g.fillCircle(cx - 22, cy + 54, 5);
}

/** Sparkly shoes, one on each hoof (drawn around the shoes anchor, just above the feet). */
function drawShoes(g: Phaser.GameObjects.Graphics, d: GiraffeDims): void {
  const w = d.legWidth + 12;
  for (const lx of d.legXs) {
    g.fillStyle(0xe8457a, 1);
    g.fillRoundedRect(lx - w / 2, -14, w, 24, { tl: 8, tr: 8, bl: 10, br: 10 });
    g.fillCircle(lx + w / 2 - 2, 4, 7); // toe
    g.lineStyle(3, 0x9c2350, 1);
    g.strokeRoundedRect(lx - w / 2, -14, w, 24, { tl: 8, tr: 8, bl: 10, br: 10 });
    g.fillStyle(0xffffff, 1);
    g.fillCircle(lx - 4, -4, 3);
    g.fillCircle(lx + 6, 2, 2);
    g.fillStyle(0xffd23f, 1);
    g.fillCircle(lx, -14, 5); // a bead on the strap
  }
}

/** A string of beads around the neck with a flower pendant at the front. */
function drawNecklace(g: Phaser.GameObjects.Graphics, d: GiraffeDims): void {
  const rx = d.neckWidth / 2 + 10;
  const ry = 16;
  g.lineStyle(3, 0xb07a3c, 1);
  g.strokeEllipse(0, -4, rx * 2, ry * 2);
  const beads = [0xff6f9f, 0xffffff, 0x7fd0ff, 0xffffff, 0xb57cf2];
  const count = 9;
  for (let i = 0; i < count; i++) {
    const a = Math.PI * (0.05 + (0.9 * i) / (count - 1)); // the front (lower) half
    g.fillStyle(beads[i % beads.length]!, 1);
    g.fillCircle(Math.cos(a) * rx, -4 + Math.sin(a) * ry, 6);
  }
  // Flower pendant.
  g.fillStyle(0xffd23f, 1);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    g.fillCircle(Math.cos(a) * 7, ry + 12 + Math.sin(a) * 7, 6);
  }
  g.fillStyle(0xff6f9f, 1);
  g.fillCircle(0, ry + 12, 5);
}

/** The item's style: its id without the size (e.g. 'hat.flower'). */
function styleOf(id: ItemId): string {
  return id.slice(0, id.lastIndexOf('.'));
}

function drawItem(g: Phaser.GameObjects.Graphics, id: ItemId, item: ClothingItem): void {
  const s = SIZE_SCALE[item.size];
  const d = GIRAFFE_RIGS[item.size].dims;
  switch (styleOf(id)) {
    case 'hat.flower':
      return drawFlowerHat(g, s);
    case 'hat.beads':
      return drawBeadHat(g, s);
    case 'shirt.stripes':
      return drawShirt(g, d);
  }
  switch (item.slot) {
    case 'hat':
      return drawSunHat(g, s);
    case 'bow':
      return drawBow(g, s);
    case 'dress':
      return drawDress(g, d);
    case 'shoes':
      return drawShoes(g, d);
    case 'necklace':
      return drawNecklace(g, d);
  }
}

/** Two shoes side by side: how a pair of shoes looks on the dress-up rack. */
function drawShoePair(g: Phaser.GameObjects.Graphics, d: GiraffeDims): void {
  const w = d.legWidth + 12;
  drawShoes(g, { ...d, legXs: [-w / 2 - 4, w / 2 + 4, -w / 2 - 4, w / 2 + 4] });
}

/**
 * Texture key for an item hanging on a dress-up rack (M7): the item's own art, except shoes, which
 * hang as a pair (`<art>.pair`) instead of spread over four hooves.
 */
export function rackArtKey(id: ItemId): string {
  const item = CLOTHES[id];
  return item.slot === 'shoes' ? `${item.art}.pair` : item.art;
}

/** Bakes art for every clothing item that isn't loaded yet. Safe to call repeatedly. */
export function ensureClothesTextures(scene: Phaser.Scene): void {
  for (const id of ITEM_IDS) {
    const item = CLOTHES[id];
    const half = itemHalf(item);
    bake(scene, { key: item.art, left: -half.w, top: -half.h, right: half.w, bottom: half.h }, (g) => drawItem(g, id, item));
    if (item.slot === 'shoes') {
      const d = GIRAFFE_RIGS[item.size].dims;
      const pw = d.legWidth + 34;
      bake(scene, { key: rackArtKey(id), left: -pw, top: -24, right: pw, bottom: 24 }, (g) => drawShoePair(g, d));
    }
  }
}
