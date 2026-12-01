/**
 * Thought-bubble icons, one per need (zero reading: the picture is the prompt).
 * Drawn with the canvas API and baked (M9); a loaded texture with the same key wins.
 *
 *   hungry → a leaf   dirty → mud + soap bubbles   sleepy → a bed with a moon (and two little z's)
 *   bored  → a ball   hurt  → a bandage
 */
import type Phaser from 'phaser';
import type { NeedKind } from '../state/needs';
import { blobPoints } from './artGeometry';
import { bakeCanvas, css, ellipsePath, heartPath, line, outlined, roundRectPath, smoothPath, softDot, type Ctx } from './canvasArt';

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

function leaf(ctx: Ctx): void {
  // A big, round acacia-style leaf on a short stem, tilted up to the right.
  ctx.save();
  ctx.rotate(0.6);
  const shape = new Path2D();
  shape.moveTo(0, 46);
  shape.bezierCurveTo(-46, 24, -40, -38, 0, -54);
  shape.bezierCurveTo(40, -38, 46, 24, 0, 46);
  shape.closePath();
  const g = ctx.createLinearGradient(-30, 0, 30, 0);
  g.addColorStop(0, css(0x86dc5e));
  g.addColorStop(1, css(0x4fa83a));
  outlined(ctx, shape, g, 0x2f6e22, 4);
  line(ctx, 0x2f6e22, 4.5, (c) => {
    c.moveTo(0, 58);
    c.lineTo(0, -40);
  });
  for (const y of [-24, -4, 16]) {
    line(ctx, 0x2f6e22, 3, (c) => {
      c.moveTo(0, y + 12);
      c.quadraticCurveTo(-8, y + 4, -18, y);
      c.moveTo(0, y + 12);
      c.quadraticCurveTo(8, y + 4, 18, y);
    });
  }
  softDot(ctx, -16, -16, 9, 16, 0xffffff, 0.5);
  ctx.restore();
}

function dirty(ctx: Ctx): void {
  // A muddy splat with shiny soap bubbles.
  const mud = smoothPath(blobPoints(-10, 20, 38, 28, 7, { points: 9, wobble: 0.22 }));
  ellipsePath(-46, 36, 9, 7, 0, mud);
  ellipsePath(30, 46, 8, 6, 0, mud);
  ellipsePath(-34, -12, 7, 7, 0, mud);
  outlined(ctx, mud, css(0x8a5a32), 0x5a3a1c, 3);
  ctx.fillStyle = css(0xa8743f);
  ctx.fill(smoothPath(blobPoints(-16, 14, 20, 12, 3, { points: 7, wobble: 0.2 })));
  softDot(ctx, -22, 8, 8, 4, 0xffffff, 0.45);
  for (const [x, y, r] of [
    [28, -20, 24],
    [-4, -40, 14],
    [46, 16, 12],
  ] as const) {
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(1, css(0xc9ecff, 0.95));
    outlined(ctx, ellipsePath(x, y, r, r), g, 0x4f9fd0, 3);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x - r * 0.38, y - r * 0.38, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = css(0xffb3d9, 0.6);
    ctx.beginPath();
    ctx.arc(x + r * 0.35, y + r * 0.35, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }
}

function sleepy(ctx: Ctx): void {
  // A little bed with a pillow and a blanket, a moon and two little z's above it.
  // The moon: a yellow disk with a bite of the (white) bubble taken out of it.
  outlined(ctx, ellipsePath(26, -30, 21, 21), css(0xffd23f), 0xc99a1a, 2.5);
  ctx.fillStyle = '#ffffff';
  ctx.fill(ellipsePath(37, -39, 18, 18));
  for (const [x, y, s] of [
    [-30, -26, 1],
    [-8, -46, 0.7],
  ] as const) {
    line(ctx, 0x6fa8ff, 5 * s, (c) => {
      c.moveTo(x - 8 * s, y - 8 * s);
      c.lineTo(x + 8 * s, y - 8 * s);
      c.lineTo(x - 8 * s, y + 8 * s);
      c.lineTo(x + 8 * s, y + 8 * s);
    });
  }
  const wood = new Path2D();
  roundRectPath(-56, -4, 16, 60, 6, wood); // headboard
  roundRectPath(42, 22, 14, 34, 5, wood); // foot post
  roundRectPath(-50, 30, 102, 14, 4, wood); // frame
  outlined(ctx, wood, css(0x9a6438), OUTLINE, 2.5);
  outlined(ctx, roundRectPath(-44, 4, 34, 24, 10), '#ffffff', 0x9cc4dc, 2.5); // pillow
  outlined(ctx, roundRectPath(-14, 10, 64, 24, 8), css(0x6fa8ff), 0x3f78c8, 2.5); // blanket
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const [x, y] of [
    [4, 18],
    [24, 24],
    [38, 16],
  ] as const) {
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function bored(ctx: Ctx): void {
  // A striped beach ball.
  const r = 48;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  for (const [a0, a1, color] of [
    [-Math.PI / 2, -Math.PI / 6, 0xff5e7e],
    [Math.PI / 6, Math.PI / 2, 0x4aa8ff],
    [(5 * Math.PI) / 6, (7 * Math.PI) / 6, 0xffd23f],
  ] as const) {
    ctx.fillStyle = css(color);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, a0, a1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, 9, 0, Math.PI * 2);
  ctx.fill();
  line(ctx, OUTLINE, 5, (c) => c.arc(0, 0, r, 0, Math.PI * 2));
  softDot(ctx, -18, -22, 14, 9, 0xffffff, 0.9);
}

function hurt(ctx: Ctx): void {
  // A soft bandage, tilted, with a little heart.
  ctx.save();
  ctx.rotate(-0.55);
  outlined(ctx, roundRectPath(-58, -20, 116, 40, 20), css(0xf5c99b), 0xc98a5b, 3);
  ctx.fillStyle = css(0xfbe3c8);
  ctx.fill(roundRectPath(-20, -16, 40, 32, 8));
  ctx.fillStyle = css(0xd9a77a);
  for (const [x, y] of [
    [-40, -6],
    [-40, 6],
    [40, -6],
    [40, 6],
  ] as const) {
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = css(0xff9ec0);
  ctx.fill(heartPath(0, 0, 20));
  ctx.restore();
}

const DRAW: Record<NeedKind, (ctx: Ctx) => void> = {
  hungry: leaf,
  dirty,
  sleepy,
  bored,
  hurt,
};

/** Bakes every need icon that isn't loaded yet. Safe to call repeatedly. */
export function ensureNeedIconTextures(scene: Phaser.Scene): void {
  for (const kind of Object.keys(NEED_ICON) as NeedKind[]) {
    bakeCanvas(scene, { key: NEED_ICON[kind], ...BOX }, DRAW[kind]);
  }
}
