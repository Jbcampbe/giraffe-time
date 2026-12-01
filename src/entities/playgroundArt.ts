/**
 * Placeholder playground art (M5), baked from Graphics; a loaded texture with the same key wins
 * (M9): the slide, the swing frame and its two swings (big and little), the trampoline and its
 * mat, and the ball. The merry-go-round's turning platform is drawn live (`drawMerry`).
 *
 * Each texture is drawn around a pivot (its box's (0, 0)); `boxOrigin` (bathArt.ts) puts that
 * pivot on the image's position. Pivots: the slide's top platform (a rider's feet), the swing
 * frame's top bar middle, a swing's pivot (where its ropes hang from), the trampoline mat's
 * middle, and the ball's center.
 */
import type Phaser from 'phaser';
import { PLAYGROUND } from '../state/playground';
import { bake } from './giraffeArt';

export const PLAY_TEXTURE = {
  slide: 'play.slide',
  swingFrame: 'play.swingFrame',
  swingBig: 'play.swing.big',
  swingSmall: 'play.swing.small',
  trampoline: 'play.trampoline',
  mat: 'play.trampoline.mat',
  ball: 'play.ball',
} as const;

const OUTLINE = 0x6b4220;

const slide = PLAYGROUND.slide;
const SLIDE_DX = slide.bottom.x - slide.top.x;
const SLIDE_DY = slide.bottom.y - slide.top.y;
/** Ground under the slide, relative to its top platform. */
const SLIDE_GROUND = SLIDE_DY + 20;
export const SLIDE_BOX = { left: -130, top: -90, right: SLIDE_DX + 110, bottom: SLIDE_GROUND + 14 };

const big = PLAYGROUND.swings.big;
const small = PLAYGROUND.swings.small;
/** The swing frame's top bar middle (world), and its size. */
export const SWING_FRAME_AT = { x: (big.pivot.x + small.pivot.x) / 2, y: big.pivot.y };
const FRAME_HALF = (small.pivot.x - big.pivot.x) / 2 + 150;
const FRAME_HEIGHT = big.length + 20;
export const SWING_FRAME_BOX = { left: -FRAME_HALF - 60, top: -30, right: FRAME_HALF + 60, bottom: FRAME_HEIGHT + 10 };

export function swingBox(seatWidth: number, length: number): { left: number; top: number; right: number; bottom: number } {
  return { left: -seatWidth / 2 - 14, top: -12, right: seatWidth / 2 + 14, bottom: length + 34 };
}

const TRAMP_HALF = PLAYGROUND.trampoline.width / 2;
export const TRAMPOLINE_BOX = { left: -TRAMP_HALF - 16, top: -34, right: TRAMP_HALF + 16, bottom: 62 };
export const MAT_BOX = { left: -TRAMP_HALF + 10, top: -16, right: TRAMP_HALF - 10, bottom: 16 };
const BALL_R = PLAYGROUND.ball.radius;
export const BALL_BOX = { left: -BALL_R - 4, top: -BALL_R - 4, right: BALL_R + 4, bottom: BALL_R + 4 };

function drawSlide(g: Phaser.GameObjects.Graphics): void {
  // Ladder up the back.
  const lx0 = -100;
  const lx1 = -40;
  g.lineStyle(16, 0x2f62a8, 1);
  g.lineBetween(lx0, SLIDE_GROUND, lx0 + 12, -6);
  g.lineBetween(lx1, SLIDE_GROUND, lx1 + 12, -6);
  g.lineStyle(10, 0x3d7fd9, 1);
  g.lineBetween(lx0, SLIDE_GROUND, lx0 + 12, -6);
  g.lineBetween(lx1, SLIDE_GROUND, lx1 + 12, -6);
  g.lineStyle(8, 0x3d7fd9, 1);
  for (let y = SLIDE_GROUND - 40; y > 10; y -= 46) {
    const t = (SLIDE_GROUND - y) / (SLIDE_GROUND + 6);
    g.lineBetween(lx0 + 12 * t, y, lx1 + 12 * t, y);
  }
  // A support post under the middle of the chute.
  g.lineStyle(12, 0x2f62a8, 1);
  g.lineBetween(SLIDE_DX * 0.45, SLIDE_DY * 0.45 + 12, SLIDE_DX * 0.45, SLIDE_GROUND);
  // The top platform with a little railing and a flag.
  g.fillStyle(0xffd23f, 1);
  g.fillRoundedRect(-110, 0, 150, 22, 8);
  g.lineStyle(5, OUTLINE, 1);
  g.strokeRoundedRect(-110, 0, 150, 22, 8);
  g.lineStyle(8, 0x3d7fd9, 1);
  g.lineBetween(-104, 0, -104, -70);
  g.lineBetween(-104, -70, -60, -70);
  g.lineStyle(4, OUTLINE, 1);
  g.lineBetween(-104, -70, -104, -88);
  g.fillStyle(0xff5e7e, 1);
  g.fillTriangle(-102, -88, -102, -64, -72, -76);
  // The chute: a wide orange slope with side rails, flattening out at the bottom.
  const chute = (dy: number): Phaser.Math.Vector2[] => [
    { x: 20, y: 6 + dy },
    { x: SLIDE_DX * 0.82, y: SLIDE_DY * 0.92 + dy },
    { x: SLIDE_DX + 20, y: SLIDE_DY + 4 + dy },
    { x: SLIDE_DX + 90, y: SLIDE_DY + 4 + dy },
  ] as Phaser.Math.Vector2[];
  g.lineStyle(34, OUTLINE, 1);
  g.strokePoints(chute(10), false);
  g.lineStyle(26, 0xff7a59, 1);
  g.strokePoints(chute(10), false);
  g.lineStyle(8, 0xffb199, 1);
  g.strokePoints(chute(2), false);
}

function drawSwingFrame(g: Phaser.GameObjects.Graphics): void {
  const purple = 0xb05cd6;
  const dark = 0x7e3a9e;
  for (const side of [-1, 1]) {
    const topX = side * (FRAME_HALF - 30);
    g.lineStyle(22, dark, 1);
    g.lineBetween(topX, 0, topX - 60, FRAME_HEIGHT);
    g.lineBetween(topX, 0, topX + 60, FRAME_HEIGHT);
    g.lineStyle(14, purple, 1);
    g.lineBetween(topX, 0, topX - 60, FRAME_HEIGHT);
    g.lineBetween(topX, 0, topX + 60, FRAME_HEIGHT);
  }
  g.fillStyle(dark, 1);
  g.fillRoundedRect(-FRAME_HALF, -14, FRAME_HALF * 2, 28, 12);
  g.fillStyle(purple, 1);
  g.fillRoundedRect(-FRAME_HALF + 4, -10, FRAME_HALF * 2 - 8, 16, 8);
}

function drawSwing(g: Phaser.GameObjects.Graphics, seatWidth: number, length: number, seat: number): void {
  const half = seatWidth / 2 - 10;
  // Two ropes from the hooks down to the seat ends (parallel, so the seat stays level).
  g.fillStyle(0x7a4a24, 1);
  g.fillCircle(-half, 0, 7);
  g.fillCircle(half, 0, 7);
  g.lineStyle(6, 0x8a5a32, 1);
  g.lineBetween(-half, 0, -half, length);
  g.lineBetween(half, 0, half, length);
  g.fillStyle(seat, 1);
  g.fillRoundedRect(-seatWidth / 2, length - 2, seatWidth, 22, 10);
  g.lineStyle(5, OUTLINE, 1);
  g.strokeRoundedRect(-seatWidth / 2, length - 2, seatWidth, 22, 10);
}

function drawTrampoline(g: Phaser.GameObjects.Graphics): void {
  // Legs, then the springy blue frame ring (the mat is its own texture so it can stretch).
  g.lineStyle(10, 0x2f62a8, 1);
  for (const x of [-TRAMP_HALF + 20, -30, 30, TRAMP_HALF - 20]) g.lineBetween(x, 8, x + (x < 0 ? -8 : 8), 56);
  g.fillStyle(0x3d7fd9, 1);
  g.fillEllipse(0, 0, TRAMP_HALF * 2 + 24, 54);
  g.lineStyle(5, 0x1f4f8a, 1);
  g.strokeEllipse(0, 0, TRAMP_HALF * 2 + 24, 54);
  g.fillStyle(0xffd23f, 1);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    g.fillCircle(Math.cos(a) * (TRAMP_HALF + 4), Math.sin(a) * 21, 5);
  }
}

function drawMat(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0x2b2b5e, 1);
  g.fillEllipse(0, 0, MAT_BOX.right * 2, 28);
  g.fillStyle(0x4a4a8e, 1);
  g.fillEllipse(-20, -3, MAT_BOX.right * 1.1, 10);
}

function drawBall(g: Phaser.GameObjects.Graphics): void {
  const r = BALL_R;
  g.fillStyle(0xff5e7e, 1);
  g.fillCircle(0, 0, r);
  // Stripes (so you can see it roll).
  g.fillStyle(0xffffff, 1);
  g.fillRect(-r * 0.86, -r * 0.18, r * 1.72, r * 0.36);
  g.fillStyle(0xffd23f, 1);
  g.fillRect(-r * 0.18, -r * 0.86, r * 0.36, r * 1.72);
  g.lineStyle(5, 0xb83a5a, 1);
  g.strokeCircle(0, 0, r);
  g.fillStyle(0xffffff, 0.7);
  g.fillCircle(-r * 0.38, -r * 0.42, r * 0.2);
}

/** Bakes every playground texture that isn't loaded yet. Safe to call repeatedly. */
export function ensurePlaygroundTextures(scene: Phaser.Scene): void {
  bake(scene, { key: PLAY_TEXTURE.slide, ...SLIDE_BOX }, drawSlide);
  bake(scene, { key: PLAY_TEXTURE.swingFrame, ...SWING_FRAME_BOX }, drawSwingFrame);
  bake(scene, { key: PLAY_TEXTURE.swingBig, ...swingBox(big.seatWidth, big.length) }, (g) =>
    drawSwing(g, big.seatWidth, big.length, 0xff5e7e),
  );
  bake(scene, { key: PLAY_TEXTURE.swingSmall, ...swingBox(small.seatWidth, small.length) }, (g) =>
    drawSwing(g, small.seatWidth, small.length, 0x4fc3a1),
  );
  bake(scene, { key: PLAY_TEXTURE.trampoline, ...TRAMPOLINE_BOX }, drawTrampoline);
  bake(scene, { key: PLAY_TEXTURE.mat, ...MAT_BOX }, drawMat);
  bake(scene, { key: PLAY_TEXTURE.ball, ...BALL_BOX }, drawBall);
}

const MERRY_COLORS = [0xff5e7e, 0xffd23f, 0x4fc3a1, 0x3d7fd9, 0xb05cd6, 0xff9b3d] as const;

/**
 * The merry-go-round seen from the side: a low turning disk with colored wedges and handle bars
 * (their positions follow `turn`, in radians), and a center pole with a little striped roof.
 * Drawn around its center on the ground.
 */
export function drawMerry(g: Phaser.GameObjects.Graphics, turn: number): void {
  const { rx, ry } = PLAYGROUND.merry;
  const R = rx + 40;
  const Ry = ry + 16;
  const lift = 26; // disk top above the ground
  g.clear();
  g.fillStyle(0x000000, 0.15);
  g.fillEllipse(0, 6, R * 2 + 20, Ry * 2 + 10);
  // Side of the disk.
  g.fillStyle(0xb63c2c, 1);
  g.fillEllipse(0, -lift + 14, R * 2, Ry * 2);
  g.fillRect(-R, -lift, R * 2, 14);
  // Top: wedges.
  const n = MERRY_COLORS.length;
  for (let i = 0; i < n; i++) {
    const a0 = turn + (i / n) * Math.PI * 2;
    const a1 = turn + ((i + 1) / n) * Math.PI * 2;
    const pts: { x: number; y: number }[] = [{ x: 0, y: -lift }];
    for (let k = 0; k <= 8; k++) {
      const a = a0 + ((a1 - a0) * k) / 8;
      pts.push({ x: Math.cos(a) * R, y: -lift + Math.sin(a) * Ry });
    }
    g.fillStyle(MERRY_COLORS[i]!, 1);
    g.fillPoints(pts as Phaser.Math.Vector2[], true);
  }
  g.lineStyle(5, OUTLINE, 1);
  g.strokeEllipse(0, -lift, R * 2, Ry * 2);
  // Handle bars at the wedge edges (back ones first would be hidden by riders anyway).
  g.lineStyle(7, 0xffffff, 1);
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * Math.PI * 2;
    const x = Math.cos(a) * R * 0.8;
    const y = -lift + Math.sin(a) * Ry * 0.8;
    g.lineBetween(x, y, x, y - 46);
  }
  // Center pole and roof.
  g.lineStyle(12, 0xe0533d, 1);
  g.lineBetween(0, -lift, 0, -150);
  g.fillStyle(0xffd23f, 1);
  g.fillTriangle(-60, -150, 60, -150, 0, -200);
  g.lineStyle(4, OUTLINE, 1);
  g.strokeTriangle(-60, -150, 60, -150, 0, -200);
}
