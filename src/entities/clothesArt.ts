/**
 * Placeholder clothes art, baked from Graphics under each item's `CLOTHES[id].art` key (a loaded
 * texture with the same key wins, M9). Items are drawn centered on their slot anchor
 * (see giraffeRig.ts `slots`), so a hat's brim sits on the head and a bow sits by the ear.
 * Baby-sized items are the same drawings, smaller.
 */
import type Phaser from 'phaser';
import { CLOTHES, ITEM_IDS, type ClothingItem } from '../state/clothes';
import { bake } from './giraffeArt';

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

function drawItem(g: Phaser.GameObjects.Graphics, item: ClothingItem): void {
  const s = SIZE_SCALE[item.size];
  if (item.slot === 'hat') drawSunHat(g, s);
  else drawBow(g, s);
}

/** Bakes art for every clothing item that isn't loaded yet. Safe to call repeatedly. */
export function ensureClothesTextures(scene: Phaser.Scene): void {
  for (const id of ITEM_IDS) {
    const item = CLOTHES[id];
    const s = SIZE_SCALE[item.size];
    const half = item.slot === 'hat' ? { w: 92, h: 48 } : { w: 62, h: 28 };
    bake(
      scene,
      { key: item.art, left: -half.w * s, top: -half.h * s, right: half.w * s, bottom: half.h * s },
      (g) => drawItem(g, item),
    );
  }
}
