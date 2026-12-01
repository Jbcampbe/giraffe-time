/**
 * Placeholder food + basket art (baked from Graphics; loaded textures with the same keys win),
 * and each food's crunch sound. Add a new food's drawing and sound here (see src/state/foods.ts).
 */
import type Phaser from 'phaser';
import type { SoundName } from '../../audio/sfx';
import { bake } from '../../entities/giraffeArt';
import type { FoodId } from '../../state/foods';

export const FOOD_TEXTURE: Readonly<Record<FoodId, string>> = {
  leaves: 'food.leaves',
  apple: 'food.apple',
  carrot: 'food.carrot',
  banana: 'food.banana',
  watermelon: 'food.watermelon',
  acacia: 'food.acacia',
};

/** The crunch variant for each food (build plan §4). */
export const FOOD_SOUND: Readonly<Record<FoodId, SoundName>> = {
  leaves: 'eat.leaf',
  apple: 'eat.apple',
  carrot: 'eat.carrot',
  banana: 'eat.banana',
  watermelon: 'eat.watermelon',
  acacia: 'eat.acacia',
};

/** The basket is two layers so foods sit *in* it: the back (inside) below them, the front above. */
export const BASKET_TEXTURE = { back: 'food.basket.back', front: 'food.basket.front' } as const;
/** Basket texture box around its origin (the middle of its bottom edge). */
export const BASKET_BOX = { left: -180, top: -110, right: 180, bottom: 8 };
/** Height of the basket rim above its bottom: foods rest a bit below it. */
export const BASKET_RIM_Y = -84;

const BOX = { left: -55, top: -55, right: 55, bottom: 55 };
const OUTLINE = 0x5a3a1c;

function leafAt(g: Phaser.GameObjects.Graphics, x: number, y: number, angle: number, size: number): void {
  g.translateCanvas(x, y);
  g.rotateCanvas(angle);
  g.fillStyle(0x3f8f2f, 1);
  g.fillEllipse(0, -size * 0.5, size * 0.62, size);
  g.fillStyle(0x6cc94e, 1);
  g.fillEllipse(-1, -size * 0.52, size * 0.48, size * 0.86);
  g.lineStyle(3, 0x2f6e22, 1);
  g.lineBetween(0, 0, 0, -size * 0.9);
  g.rotateCanvas(-angle);
  g.translateCanvas(-x, -y);
}

function drawLeaves(g: Phaser.GameObjects.Graphics): void {
  // A little twig with a bunch of leaves.
  g.lineStyle(8, 0x8a5a32, 1);
  g.lineBetween(0, 48, 0, 10);
  leafAt(g, 0, 14, -0.9, 58);
  leafAt(g, 0, 14, 0.9, 58);
  leafAt(g, 0, 18, -0.35, 70);
  leafAt(g, 0, 18, 0.35, 70);
  leafAt(g, 0, 20, 0, 76);
}

function drawApple(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0xd8323c, 1);
  g.fillCircle(-14, 8, 34);
  g.fillCircle(14, 8, 34);
  g.fillCircle(0, 20, 32);
  g.lineStyle(4, 0x8e1d26, 1);
  g.strokeCircle(-14, 8, 34);
  g.strokeCircle(14, 8, 34);
  g.fillStyle(0xd8323c, 1);
  g.fillCircle(0, 12, 34);
  g.fillStyle(0xffffff, 0.55);
  g.fillEllipse(-18, -6, 14, 22);
  g.lineStyle(6, 0x6b4220, 1);
  g.lineBetween(0, -20, 4, -42);
  g.fillStyle(0x5fb043, 1);
  g.fillEllipse(20, -38, 30, 14);
}

function drawCarrot(g: Phaser.GameObjects.Graphics): void {
  // Leafy top.
  g.fillStyle(0x4f9d3a, 1);
  g.fillEllipse(-12, -36, 14, 36);
  g.fillEllipse(12, -36, 14, 36);
  g.fillStyle(0x6cc94e, 1);
  g.fillEllipse(0, -40, 14, 42);
  // Body: a rounded triangle pointing down.
  g.fillStyle(0xff8a1f, 1);
  g.fillTriangle(-26, -18, 26, -18, 0, 52);
  g.fillCircle(-13, -14, 14);
  g.fillCircle(13, -14, 14);
  g.fillEllipse(0, -18, 52, 18);
  g.lineStyle(3, 0xd0640e, 1);
  g.lineBetween(-12, 2, 0, 2);
  g.lineBetween(4, 16, 14, 16);
  g.lineBetween(-8, 30, 0, 30);
}

function drawBanana(g: Phaser.GameObjects.Graphics): void {
  // A little bunch of two bananas: fat crescents, stems up top.
  const banana = (dx: number, tilt: number): void => {
    g.translateCanvas(dx, 0);
    g.rotateCanvas(tilt);
    g.fillStyle(0xe0b21c, 1);
    g.fillEllipse(0, 6, 40, 92);
    g.fillStyle(0xffe14d, 1);
    g.fillEllipse(-3, 4, 32, 84);
    g.fillStyle(0xfff3a0, 0.8);
    g.fillEllipse(-8, -4, 8, 44);
    g.fillStyle(0x6b4220, 1);
    g.fillRoundedRect(-5, -46, 10, 14, 3);
    g.fillCircle(0, 50, 5);
    g.rotateCanvas(-tilt);
    g.translateCanvas(-dx, 0);
  };
  banana(-14, -0.35);
  banana(14, 0.35);
}

function drawWatermelon(g: Phaser.GameObjects.Graphics): void {
  // A big smiley slice: green rind, pale band, pink flesh, black seeds.
  g.fillStyle(0x2f8a3a, 1);
  g.slice(0, -20, 54, 0, Math.PI, false);
  g.fillPath();
  g.fillStyle(0xd9f2b0, 1);
  g.slice(0, -20, 46, 0, Math.PI, false);
  g.fillPath();
  g.fillStyle(0xff6f8e, 1);
  g.slice(0, -20, 40, 0, Math.PI, false);
  g.fillPath();
  g.fillStyle(0x2b1d14, 1);
  for (const [x, y] of [[-22, -6], [0, 2], [22, -6], [-10, 8], [10, 8]] as const) g.fillEllipse(x, y, 6, 10);
}

function drawAcacia(g: Phaser.GameObjects.Graphics): void {
  // A sprig of acacia: a green stem with fluffy yellow pompom flowers.
  g.lineStyle(7, 0x4f8a2f, 1);
  g.lineBetween(0, 50, 0, -10);
  g.lineBetween(0, 14, -26, -14);
  g.lineBetween(0, 6, 26, -20);
  g.fillStyle(0x6cc94e, 1);
  g.fillEllipse(-14, 30, 22, 10);
  g.fillEllipse(14, 24, 22, 10);
  for (const [x, y, r] of [[0, -26, 20], [-30, -22, 17], [30, -28, 17]] as const) {
    g.fillStyle(0xf2b800, 1);
    g.fillCircle(x, y, r);
    g.fillStyle(0xffe066, 1);
    g.fillCircle(x - 3, y - 3, r * 0.7);
    g.fillStyle(0xfff4b0, 1);
    for (let a = 0; a < 6; a++) g.fillCircle(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, 3);
  }
}

const BASKET_W = BASKET_BOX.right - BASKET_BOX.left - 30;

function drawBasketBack(g: Phaser.GameObjects.Graphics): void {
  const w = BASKET_W;
  // The inside of the basket and its back rim.
  g.fillStyle(0xe8b06a, 1);
  g.fillEllipse(0, BASKET_RIM_Y, w + 24, 60);
  g.fillStyle(0x8a5a32, 1);
  g.fillEllipse(0, BASKET_RIM_Y + 4, w - 8, 44);
  g.lineStyle(5, OUTLINE, 1);
  g.strokeEllipse(0, BASKET_RIM_Y, w + 24, 60);
}

function drawBasketFront(g: Phaser.GameObjects.Graphics): void {
  const w = BASKET_W;
  // Body: a wide bowl.
  g.fillStyle(0xd99a52, 1);
  g.fillRoundedRect(-w / 2, -86, w, 86, { tl: 8, tr: 8, bl: 44, br: 44 });
  // Weave.
  g.lineStyle(5, 0xb7793a, 1);
  for (let y = -64; y < 0; y += 20) g.lineBetween(-w / 2 + 10, y, w / 2 - 10, y);
  for (let x = -w / 2 + 34; x < w / 2; x += 36) g.lineBetween(x, -80, x + (x < 0 ? 6 : -6), -6);
  g.lineStyle(6, OUTLINE, 1);
  g.strokeRoundedRect(-w / 2, -86, w, 86, { tl: 8, tr: 8, bl: 44, br: 44 });
  // Front rim.
  g.fillStyle(0xe8b06a, 1);
  g.fillRoundedRect(-w / 2 - 12, -92, w + 24, 24, 12);
  g.lineStyle(5, OUTLINE, 1);
  g.strokeRoundedRect(-w / 2 - 12, -92, w + 24, 24, 12);
}

const DRAW: Record<FoodId, (g: Phaser.GameObjects.Graphics) => void> = {
  leaves: drawLeaves,
  apple: drawApple,
  carrot: drawCarrot,
  banana: drawBanana,
  watermelon: drawWatermelon,
  acacia: drawAcacia,
};

export function ensureFoodTextures(scene: Phaser.Scene): void {
  for (const food of Object.keys(FOOD_TEXTURE) as FoodId[]) {
    bake(scene, { key: FOOD_TEXTURE[food], ...BOX }, DRAW[food]);
  }
  bake(scene, { key: BASKET_TEXTURE.back, ...BASKET_BOX }, drawBasketBack);
  bake(scene, { key: BASKET_TEXTURE.front, ...BASKET_BOX }, drawBasketFront);
}
