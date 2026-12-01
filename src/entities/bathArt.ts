/**
 * Bath art (M3; the mud layer redrawn with the canvas API in M9), baked once; a loaded texture with
 * the same key wins:
 * mud spots for a dirty giraffe, soap bubbles, water drops, the scrub brush, the watering can and
 * the towel the clothes pile sits on.
 */
import type Phaser from 'phaser';
import type { GiraffeId } from '../state/schema';
import { blobPoints } from './artGeometry';
import { bakeCanvas, css, smoothPath, softDot, type Ctx } from './canvasArt';
import { bake } from './giraffeArt';
import { GIRAFFE_RIGS, type PartSpec } from './giraffeRig';

export const BATH_TEXTURE = {
  bubble: 'bath.bubble',
  drop: 'bath.drop',
  brush: 'bath.brush',
  water: 'bath.water',
  towel: 'bath.towel',
  sparkle: 'bath.sparkle',
} as const;

/** Texture boxes around each prop's working point (the bristles' middle, the can's rose). */
export const BRUSH_BOX = { left: -80, top: -110, right: 90, bottom: 40 };
export const WATER_BOX = { left: -36, top: -100, right: 200, bottom: 74 };
export const TOWEL_BOX = { left: -190, top: -40, right: 190, bottom: 40 };

/** The mud layer: a root part covering the torso and neck (drawn over them, under the necklace). */
export function mudPart(id: GiraffeId): PartSpec {
  const d = GIRAFFE_RIGS[id].dims;
  return {
    key: `giraffe.${id}.mud`,
    x: 0,
    y: 0,
    left: -d.bodyWidth / 2 - 10,
    top: d.neckTop.y - 20,
    right: d.neckTop.x + d.neckWidth,
    bottom: 0,
  };
}

/** An organic mud splat with a lighter wet shine and a few flecks around it (canvas, M9). */
function blob(ctx: Ctx, x: number, y: number, r: number, seed: number): void {
  ctx.fillStyle = css(0x8a5a32, 0.9);
  ctx.fill(smoothPath(blobPoints(x, y, r * 1.1, r * 0.75, seed, { points: 8, wobble: 0.28 })));
  ctx.fillStyle = css(0xa8743f, 0.9);
  ctx.fill(smoothPath(blobPoints(x - r * 0.15, y - r * 0.12, r * 0.55, r * 0.35, seed + 1, { points: 6, wobble: 0.2 })));
  softDot(ctx, x - r * 0.35, y - r * 0.3, r * 0.22, r * 0.12, 0xffffff, 0.35);
  ctx.fillStyle = css(0x8a5a32, 0.9);
  for (const [dx, dy, fr] of [
    [-1.45, -0.55, 0.2],
    [1.4, -0.45, 0.16],
    [1.15, 0.85, 0.18],
  ] as const) {
    ctx.beginPath();
    ctx.arc(x + dx * r, y + dy * r, Math.max(2.5, fr * r), 0, Math.PI * 2);
    ctx.fill();
  }
}

export function ensureMudTexture(scene: Phaser.Scene, id: GiraffeId): void {
  const part = mudPart(id);
  const d = GIRAFFE_RIGS[id].dims;
  bakeCanvas(scene, part, (ctx) => {
    const w = d.bodyWidth / 2;
    const h = d.bodyHeight / 2;
    let seed = 50;
    for (const [fx, fy, fr] of [
      [-0.55, 0.2, 0.1],
      [-0.1, 0.45, 0.08],
      [0.3, 0.1, 0.09],
      [0.05, -0.35, 0.06],
      [0.62, 0.45, 0.06],
    ] as const) {
      blob(ctx, fx * w, d.bodyY + fy * h, fr * d.bodyWidth, seed++);
    }
    // Splashes on the legs, and one on the neck.
    blob(ctx, d.legXs[1], -d.legHeight * 0.35, d.legWidth * 0.4, seed++);
    blob(ctx, d.legXs[3], -d.legHeight * 0.55, d.legWidth * 0.38, seed++);
    const t = 0.55;
    blob(
      ctx,
      d.neckBase.x + (d.neckTop.x - d.neckBase.x) * t,
      d.neckBase.y + (d.neckTop.y - d.neckBase.y) * t,
      d.neckWidth * 0.26,
      seed,
    );
  });
}

function drawBubble(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0xeaf8ff, 0.85);
  g.fillCircle(0, 0, 20);
  g.lineStyle(3, 0x8fcbea, 1);
  g.strokeCircle(0, 0, 20);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(-7, -7, 6);
  g.fillStyle(0xffc6e0, 0.6);
  g.fillCircle(8, 8, 4);
}

function drawDrop(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0x4fb3e8, 1);
  g.fillCircle(0, 4, 9);
  g.fillTriangle(-8, 1, 8, 1, 0, -14);
  g.fillStyle(0xffffff, 0.8);
  g.fillCircle(-3, 3, 3);
}

function drawSparkle(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0xfff3a0, 1);
  g.fillTriangle(-6, 0, 6, 0, 0, -26);
  g.fillTriangle(-6, 0, 6, 0, 0, 26);
  g.fillTriangle(0, -6, 0, 6, -26, 0);
  g.fillTriangle(0, -6, 0, 6, 26, 0);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(0, 0, 6);
}

function drawBrush(g: Phaser.GameObjects.Graphics): void {
  const outline = 0x6b4220;
  // Handle, sticking up and to the right.
  g.lineStyle(26, outline, 1);
  g.lineBetween(10, -20, 62, -88);
  g.lineStyle(18, 0xe7a35a, 1);
  g.lineBetween(10, -20, 62, -88);
  g.fillStyle(0xff6f91, 1);
  g.fillCircle(64, -90, 16);
  // Bristles.
  g.fillStyle(0xfff1b8, 1);
  g.fillRoundedRect(-66, -4, 132, 34, 10);
  g.lineStyle(3, 0xd9c27a, 1);
  for (let x = -54; x <= 54; x += 12) g.lineBetween(x, 2, x, 28);
  // Wooden back.
  g.fillStyle(0xd88a3e, 1);
  g.fillRoundedRect(-74, -36, 148, 40, 20);
  g.lineStyle(5, outline, 1);
  g.strokeRoundedRect(-74, -36, 148, 40, 20);
  g.fillStyle(0xffffff, 0.35);
  g.fillRoundedRect(-58, -30, 70, 10, 5);
}

function drawWaterCan(g: Phaser.GameObjects.Graphics): void {
  const outline = 0x1f5f8a;
  // Spout from the body down-left to the rose at (0, 0).
  g.lineStyle(26, outline, 1);
  g.lineBetween(14, -8, 78, 8);
  g.lineStyle(16, 0x6fc2ef, 1);
  g.lineBetween(14, -8, 78, 8);
  // Handle (top and back).
  g.lineStyle(14, outline, 1);
  g.beginPath();
  g.arc(130, -26, 56, Math.PI * 1.05, Math.PI * 1.95, false);
  g.strokePath();
  g.lineStyle(14, outline, 1);
  g.beginPath();
  g.arc(182, 10, 30, -Math.PI * 0.5, Math.PI * 0.5, false);
  g.strokePath();
  // Body.
  g.fillStyle(0x4aa8e8, 1);
  g.fillRoundedRect(76, -34, 108, 104, 22);
  g.lineStyle(6, outline, 1);
  g.strokeRoundedRect(76, -34, 108, 104, 22);
  g.fillStyle(0xffffff, 0.35);
  g.fillRoundedRect(90, -24, 18, 70, 9);
  // A white flower on the side.
  g.fillStyle(0xffffff, 1);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    g.fillCircle(140 + Math.cos(a) * 12, 18 + Math.sin(a) * 12, 9);
  }
  g.fillStyle(0xffd23f, 1);
  g.fillCircle(140, 18, 8);
  // The rose (sprinkler head).
  g.fillStyle(0x6fc2ef, 1);
  g.fillEllipse(0, 0, 30, 46);
  g.lineStyle(5, outline, 1);
  g.strokeEllipse(0, 0, 30, 46);
  g.fillStyle(outline, 1);
  for (const [x, y] of [
    [-4, -10],
    [-4, 4],
    [-4, 16],
    [4, -4],
    [4, 10],
  ] as const) {
    g.fillCircle(x, y, 2.5);
  }
}

function drawTowel(g: Phaser.GameObjects.Graphics): void {
  // A soft striped towel spread on the grass: the corner where clothes are laid.
  g.fillStyle(0x000000, 0.12);
  g.fillEllipse(0, 18, 380, 50);
  g.fillStyle(0xffffff, 1);
  g.fillRoundedRect(-180, -30, 360, 60, 22);
  g.fillStyle(0xff9ec0, 1);
  for (const x of [-140, -60, 20, 100]) g.fillRect(x, -30, 34, 60);
  g.lineStyle(5, 0xd9668e, 1);
  g.strokeRoundedRect(-180, -30, 360, 60, 22);
  // Fringe.
  g.lineStyle(4, 0xd9668e, 1);
  for (let y = -22; y <= 22; y += 11) {
    g.lineBetween(-186, y, -176, y);
    g.lineBetween(176, y, 186, y);
  }
}

/** Bakes every bath prop texture that isn't loaded yet. Safe to call repeatedly. */
export function ensureBathTextures(scene: Phaser.Scene): void {
  bake(scene, { key: BATH_TEXTURE.bubble, left: -24, top: -24, right: 24, bottom: 24 }, drawBubble);
  bake(scene, { key: BATH_TEXTURE.drop, left: -12, top: -16, right: 12, bottom: 16 }, drawDrop);
  bake(scene, { key: BATH_TEXTURE.sparkle, left: -28, top: -28, right: 28, bottom: 28 }, drawSparkle);
  bake(scene, { key: BATH_TEXTURE.brush, ...BRUSH_BOX }, drawBrush);
  bake(scene, { key: BATH_TEXTURE.water, ...WATER_BOX }, drawWaterCan);
  bake(scene, { key: BATH_TEXTURE.towel, ...TOWEL_BOX }, drawTowel);
}

/** Origin (0..1) that puts a box's (0, 0) point on the image's position. */
export function boxOrigin(box: { left: number; top: number; right: number; bottom: number }): { x: number; y: number } {
  return { x: -box.left / (box.right - box.left), y: -box.top / (box.bottom - box.top) };
}
