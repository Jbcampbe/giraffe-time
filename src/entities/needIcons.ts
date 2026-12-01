/**
 * Thought-bubble icons, one per need (zero reading: the picture is the prompt).
 * Placeholder art baked from Graphics; a loaded texture with the same key wins (final art, M9).
 *
 *   hungry → a leaf   dirty → mud + soap bubbles   sleepy → a bed with a moon
 *   bored  → a ball   hurt  → a bandage
 */
import type Phaser from 'phaser';
import type { NeedKind } from '../state/needs';
import { bake } from './giraffeArt';

/** Texture key of each need's bubble icon. Pass to `Giraffe.showBubble`, or use `Giraffe.setNeed`. */
export const NEED_ICON: Readonly<Record<NeedKind, string>> = {
  hungry: 'icon.need.hungry',
  dirty: 'icon.need.dirty',
  sleepy: 'icon.need.sleepy',
  bored: 'icon.need.bored',
  hurt: 'icon.need.hurt',
};

const BOX = { left: -60, top: -60, right: 60, bottom: 60 };
const OUTLINE = 0x5a3a1c;

function leaf(g: Phaser.GameObjects.Graphics): void {
  // A big, round acacia-style leaf on a short stem, tilted up to the right.
  g.rotateCanvas(-0.6);
  g.fillStyle(0x3f8f2f, 1);
  g.fillEllipse(0, -4, 64, 104);
  g.fillStyle(0x66c24a, 1);
  g.fillEllipse(-2, -8, 52, 90);
  g.lineStyle(5, 0x2f6e22, 1);
  g.lineBetween(0, 50, 0, -48);
  g.lineStyle(3, 0x2f6e22, 1);
  for (const y of [-26, -6, 14]) {
    g.lineBetween(0, y + 12, -16, y);
    g.lineBetween(0, y + 12, 16, y);
  }
  g.rotateCanvas(0.6);
}

function dirty(g: Phaser.GameObjects.Graphics): void {
  // A muddy splat with shiny soap bubbles.
  g.fillStyle(0x8a5a32, 1);
  g.fillCircle(-8, 18, 34);
  g.fillCircle(-38, 30, 16);
  g.fillCircle(24, 34, 18);
  g.fillCircle(-24, -6, 14);
  g.fillStyle(0xa8743f, 1);
  g.fillCircle(-12, 12, 18);
  for (const [x, y, r] of [
    [30, -24, 24],
    [-6, -40, 15],
    [44, 12, 12],
  ] as const) {
    g.fillStyle(0xd9f2ff, 0.95);
    g.fillCircle(x, y, r);
    g.lineStyle(4, 0x6fb6e0, 1);
    g.strokeCircle(x, y, r);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(x - r * 0.35, y - r * 0.35, r * 0.28);
  }
}

function sleepy(g: Phaser.GameObjects.Graphics): void {
  // A little bed with a pillow and a blanket, and a moon above it.
  g.fillStyle(0xffd23f, 1);
  g.fillCircle(30, -34, 22);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(40, -42, 20); // bite out of the moon (the bubble is white)
  g.fillStyle(0x8a5a32, 1);
  g.fillRoundedRect(-56, -6, 14, 60, 6); // headboard
  g.fillRoundedRect(44, 22, 12, 32, 5); // foot post
  g.fillRect(-48, 30, 98, 12); // frame
  g.fillStyle(0xffffff, 1);
  g.fillRoundedRect(-44, 4, 34, 24, 10); // pillow
  g.lineStyle(3, 0x9cc4dc, 1);
  g.strokeRoundedRect(-44, 4, 34, 24, 10);
  g.fillStyle(0x6fa8ff, 1);
  g.fillRoundedRect(-14, 10, 64, 24, { tl: 12, tr: 6, bl: 2, br: 2 }); // blanket
  g.fillStyle(0xffffff, 0.8);
  g.fillCircle(4, 20, 4);
  g.fillCircle(24, 22, 4);
}

function bored(g: Phaser.GameObjects.Graphics): void {
  // A striped beach ball.
  const r = 50;
  g.fillStyle(0xffffff, 1);
  g.fillCircle(0, 0, r);
  g.fillStyle(0xff5e7e, 1);
  g.slice(0, 0, r, -Math.PI / 2, -Math.PI / 6, false);
  g.fillPath();
  g.fillStyle(0x4aa8ff, 1);
  g.slice(0, 0, r, Math.PI / 6, Math.PI / 2, false);
  g.fillPath();
  g.fillStyle(0xffd23f, 1);
  g.slice(0, 0, r, (5 * Math.PI) / 6, (7 * Math.PI) / 6, false);
  g.fillPath();
  g.lineStyle(5, OUTLINE, 1);
  g.strokeCircle(0, 0, r);
  g.fillStyle(0xffffff, 0.9);
  g.fillEllipse(-18, -22, 22, 14);
}

function hurt(g: Phaser.GameObjects.Graphics): void {
  // A soft bandage, tilted.
  g.rotateCanvas(-0.55);
  g.fillStyle(0xf5c99b, 1);
  g.fillRoundedRect(-58, -20, 116, 40, 20);
  g.lineStyle(4, 0xc98a5b, 1);
  g.strokeRoundedRect(-58, -20, 116, 40, 20);
  g.fillStyle(0xfbe3c8, 1);
  g.fillRoundedRect(-20, -16, 40, 32, 8);
  g.fillStyle(0xd9a77a, 1);
  for (const [x, y] of [
    [-40, -6],
    [-40, 6],
    [40, -6],
    [40, 6],
  ] as const) {
    g.fillCircle(x, y, 3);
  }
  g.rotateCanvas(0.55);
}

const DRAW: Record<NeedKind, (g: Phaser.GameObjects.Graphics) => void> = {
  hungry: leaf,
  dirty,
  sleepy,
  bored,
  hurt,
};

/** Bakes every need icon that isn't loaded yet. Safe to call repeatedly. */
export function ensureNeedIconTextures(scene: Phaser.Scene): void {
  for (const kind of Object.keys(NEED_ICON) as NeedKind[]) {
    bake(scene, { key: NEED_ICON[kind], ...BOX }, DRAW[kind]);
  }
}
