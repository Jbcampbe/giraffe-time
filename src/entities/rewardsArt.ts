/**
 * Placeholder present art (M8), baked from Graphics; a loaded texture with the same key wins (M9):
 * the present box (body and lid, so the lid can pop off), mommy's "Thank you!" speech bubble (a
 * heart in it; the words are added as text on top), confetti and a big sparkle star.
 */
import type Phaser from 'phaser';
import { PRESENT_BOX_PX } from '../tuning';
import { bake } from './giraffeArt';

export const REWARDS_TEXTURE = {
  box: 'present.box',
  lid: 'present.lid',
  thanks: 'present.thanks',
  confetti: 'present.confetti',
  star: 'present.star',
} as const;

const H = PRESENT_BOX_PX / 2;
/** The box body: origin at the middle of its bottom edge. */
export const BOX_BODY = { left: -H, top: -PRESENT_BOX_PX * 0.78, right: H, bottom: 0 };
/** The lid (with the bow): origin at the middle of its bottom edge, sitting on the body's top. */
export const BOX_LID = { left: -H - 14, top: -96, right: H + 14, bottom: 4 };
/** The speech bubble: origin at the tip of its tail (pointing down at mommy's head). */
export const THANKS_BOX = { left: -150, top: -190, right: 150, bottom: 0 };
/** Where the heart sits in the bubble (and the words above it), relative to the tail tip. */
export const THANKS_HEART_Y = -78;
export const THANKS_TEXT_Y = -148;

const PAPER = 0xff8fb8;
const PAPER_DARK = 0xe9679a;
const RIBBON = 0xffe066;
const RIBBON_DARK = 0xe0b21c;
const OUTLINE = 0x8a3a5c;

function drawBody(g: Phaser.GameObjects.Graphics): void {
  const { left, top, right } = BOX_BODY;
  const w = right - left;
  const h = -top;
  g.fillStyle(PAPER, 1);
  g.fillRoundedRect(left, top, w, h, 14);
  // Polka dots.
  g.fillStyle(0xffffff, 0.55);
  for (const [x, y] of [[-48, -30], [40, -36], [-20, -92], [52, -100], [-56, -110]] as const) g.fillCircle(x, y, 9);
  g.fillStyle(PAPER_DARK, 1);
  g.fillRect(left, -18, w, 18);
  // The ribbon down the middle.
  g.fillStyle(RIBBON, 1);
  g.fillRect(-16, top, 32, h);
  g.fillStyle(RIBBON_DARK, 1);
  g.fillRect(10, top, 6, h);
  g.lineStyle(6, OUTLINE, 1);
  g.strokeRoundedRect(left, top, w, h, 14);
}

function drawLid(g: Phaser.GameObjects.Graphics): void {
  const { left, right } = BOX_LID;
  const w = right - left;
  // The bow: two loops and a knot.
  g.fillStyle(RIBBON, 1);
  g.fillEllipse(-36, -62, 70, 46);
  g.fillEllipse(36, -62, 70, 46);
  g.lineStyle(5, RIBBON_DARK, 1);
  g.strokeEllipse(-36, -62, 70, 46);
  g.strokeEllipse(36, -62, 70, 46);
  g.fillStyle(RIBBON_DARK, 1);
  g.fillCircle(0, -52, 16);
  // The lid itself.
  g.fillStyle(PAPER, 1);
  g.fillRoundedRect(left, -40, w, 44, 12);
  g.fillStyle(RIBBON, 1);
  g.fillRect(-16, -40, 32, 44);
  g.lineStyle(6, OUTLINE, 1);
  g.strokeRoundedRect(left, -40, w, 44, 12);
}

function drawHeart(g: Phaser.GameObjects.Graphics, x: number, y: number, s: number, color: number): void {
  g.fillStyle(color, 1);
  g.fillCircle(x - 18 * s, y - 10 * s, 22 * s);
  g.fillCircle(x + 18 * s, y - 10 * s, 22 * s);
  g.fillTriangle(x - 38 * s, y, x + 38 * s, y, x, y + 40 * s);
}

function drawThanks(g: Phaser.GameObjects.Graphics): void {
  // A round speech bubble with a tail pointing down, a big heart inside.
  g.fillStyle(0xffffff, 1);
  g.fillRoundedRect(-140, -182, 280, 150, 60);
  g.fillTriangle(-30, -40, 22, -40, -6, -2);
  g.lineStyle(6, 0xd0a0b4, 1);
  g.strokeRoundedRect(-140, -182, 280, 150, 60);
  g.fillStyle(0xffffff, 1);
  g.fillRect(-26, -46, 44, 12);
  g.lineBetween(-30, -36, -6, -2);
  g.lineBetween(22, -36, -6, -2);
  drawHeart(g, 0, THANKS_HEART_Y, 0.95, 0xff5c8a);
}

function drawConfetti(g: Phaser.GameObjects.Graphics): void {
  // White, so each piece can be tinted any color.
  g.fillStyle(0xffffff, 1);
  g.fillRoundedRect(-9, -5, 18, 10, 3);
}

function drawStar(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0xfff3a0, 1);
  const pts: { x: number; y: number }[] = [];
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const r = k % 2 === 0 ? 40 : 16;
    pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  g.fillPoints(pts, true);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(0, 0, 9);
}

export function ensureRewardsTextures(scene: Phaser.Scene): void {
  bake(scene, { key: REWARDS_TEXTURE.box, ...BOX_BODY }, drawBody);
  bake(scene, { key: REWARDS_TEXTURE.lid, ...BOX_LID }, drawLid);
  bake(scene, { key: REWARDS_TEXTURE.thanks, ...THANKS_BOX }, drawThanks);
  bake(scene, { key: REWARDS_TEXTURE.confetti, left: -10, top: -6, right: 10, bottom: 6 }, drawConfetti);
  bake(scene, { key: REWARDS_TEXTURE.star, left: -42, top: -42, right: 42, bottom: 42 }, drawStar);
}
