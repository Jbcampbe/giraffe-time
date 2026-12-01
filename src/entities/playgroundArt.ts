/**
 * Placeholder playground art (M5), baked from Graphics; a loaded texture with the same key wins
 * (M9): the slide, the swing frame and its two swings (big and little), the trampoline and its
 * mat, and the ball. The merry-go-round (`MerryView`) is baked too; turning just moves its images.
 *
 * Each texture is drawn around a pivot (its box's (0, 0)); `boxOrigin` (bathArt.ts) puts that
 * pivot on the image's position. Pivots: the slide's top platform (a rider's feet), the swing
 * frame's top bar middle, a swing's pivot (where its ropes hang from), the trampoline mat's
 * middle, and the ball's center.
 */
import type Phaser from 'phaser';
import { PLAYGROUND } from '../state/playground';
import { bakeCanvas, clipped, css, ellipsePath, line, outlined, softDot } from './canvasArt';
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

const MERRY_R = PLAYGROUND.merry.rx + 40;
const MERRY_RY = PLAYGROUND.merry.ry + 16;
const MERRY_LIFT = 26; // disk top above the ground

export const MERRY_TEXTURE = {
  base: 'play.merry.base',
  disk: 'play.merry.disk',
  bar: 'play.merry.bar',
  top: 'play.merry.top',
} as const;

function ensureMerryTextures(scene: Phaser.Scene): void {
  const R = MERRY_R;
  const Ry = MERRY_RY;
  // Shadow and the side of the disk (it doesn't turn visibly).
  bakeCanvas(scene, { key: MERRY_TEXTURE.base, left: -R - 14, top: -MERRY_LIFT - Ry - 8, right: R + 14, bottom: Ry + 14 }, (ctx) => {
    softDot(ctx, 0, 6, R + 10, Ry + 5, 0x3f2a14, 0.3);
    const side = new Path2D();
    side.ellipse(0, -MERRY_LIFT + 14, R, Ry, 0, 0, Math.PI);
    side.lineTo(-R, -MERRY_LIFT);
    side.ellipse(0, -MERRY_LIFT, R, Ry, 0, Math.PI, 0, true);
    side.closePath();
    outlined(ctx, side, css(0xb63c2c), OUTLINE, 4);
  });
  // The turning top, seen from above (round); the scene squashes it into an ellipse.
  bakeCanvas(scene, { key: MERRY_TEXTURE.disk, left: -R - 6, top: -R - 6, right: R + 6, bottom: R + 6 }, (ctx) => {
    const n = MERRY_COLORS.length;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = css(MERRY_COLORS[i]!);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, R, (i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2);
      ctx.closePath();
      ctx.fill();
    }
    softDot(ctx, -R * 0.3, -R * 0.3, R * 0.5, R * 0.5, 0xffffff, 0.3);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.16, 0, Math.PI * 2);
    ctx.fill();
    line(ctx, OUTLINE, 6, (c) => c.arc(0, 0, R - 1, 0, Math.PI * 2));
  });
  // A handle bar (its foot at the bottom middle).
  bakeCanvas(scene, { key: MERRY_TEXTURE.bar, left: -8, top: -52, right: 8, bottom: 4 }, (ctx) => {
    const bar = (c: CanvasRenderingContext2D): void => {
      c.moveTo(0, -2);
      c.lineTo(0, -44);
    };
    line(ctx, OUTLINE, 11, bar);
    line(ctx, 0xffffff, 6, bar);
    outlined(ctx, ellipsePath(0, -45, 4, 4), css(0xffd23f), OUTLINE, 2);
  });
  // Center pole and a little striped roof.
  bakeCanvas(scene, { key: MERRY_TEXTURE.top, left: -70, top: -214, right: 70, bottom: -MERRY_LIFT + 4 }, (ctx) => {
    const pole = (c: CanvasRenderingContext2D): void => {
      c.moveTo(0, -MERRY_LIFT);
      c.lineTo(0, -150);
    };
    line(ctx, OUTLINE, 16, pole);
    line(ctx, 0xe0533d, 10, pole);
    const roof = new Path2D();
    roof.moveTo(-62, -148);
    roof.quadraticCurveTo(-20, -170, 0, -204);
    roof.quadraticCurveTo(20, -170, 62, -148);
    roof.closePath();
    outlined(ctx, roof, css(0xffd23f), OUTLINE, 4);
    clipped(ctx, roof, () => {
      ctx.fillStyle = css(0xff5e7e);
      for (const x of [-40, 0, 40]) {
        ctx.beginPath();
        ctx.moveTo(0, -210);
        ctx.lineTo(x - 10, -140);
        ctx.lineTo(x + 10, -140);
        ctx.closePath();
        ctx.fill();
      }
    });
    outlined(ctx, ellipsePath(0, -208, 7, 7), css(0xff5e7e), OUTLINE, 2);
    for (let i = 0; i < 5; i++) outlined(ctx, ellipsePath(-48 + i * 24, -148, 8, 6), css(0xffffff), OUTLINE, 2);
  });
}

/**
 * The merry-go-round seen from the side: a low turning disk with colored wedges and handle bars
 * (their positions follow `turn`, in radians), and a center pole with a little striped roof.
 * Placed around its center on the ground. Everything is baked once; turning only moves Images
 * (the round top rotates inside a container squashed into an ellipse).
 */
export class MerryView {
  readonly container: Phaser.GameObjects.Container;
  private readonly disk: Phaser.GameObjects.Image;
  private readonly bars: Phaser.GameObjects.Image[];

  constructor(scene: Phaser.Scene, x: number, y: number) {
    ensureMerryTextures(scene);
    const base = scene.add.image(0, 0, MERRY_TEXTURE.base).setOrigin(
      (MERRY_R + 14) / (2 * MERRY_R + 28),
      (MERRY_LIFT + MERRY_RY + 8) / (MERRY_LIFT + 2 * MERRY_RY + 22),
    );
    this.disk = scene.add.image(0, 0, MERRY_TEXTURE.disk);
    const holder = scene.add.container(0, -MERRY_LIFT, [this.disk]).setScale(1, MERRY_RY / MERRY_R);
    this.bars = MERRY_COLORS.map(() => scene.add.image(0, 0, MERRY_TEXTURE.bar).setOrigin(0.5, 52 / 56));
    const top = scene.add.image(0, 0, MERRY_TEXTURE.top).setOrigin(70 / 140, 214 / (214 - MERRY_LIFT + 4));
    this.container = scene.add.container(x, y, [base, holder, ...this.bars, top]);
    this.setTurn(0);
  }

  setTurn(turn: number): void {
    this.disk.setRotation(turn);
    const n = this.bars.length;
    this.bars.forEach((bar, i) => {
      const a = turn + (i / n) * Math.PI * 2;
      bar.setPosition(Math.cos(a) * MERRY_R * 0.8, -MERRY_LIFT + Math.sin(a) * MERRY_RY * 0.8);
    });
  }
}
