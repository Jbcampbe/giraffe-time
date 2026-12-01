/**
 * Placeholder bedtime art (M4), baked from Graphics; a loaded texture with the same key wins (M9):
 * the light switch (on = day, off = night), the moon and a star.
 */
import type Phaser from 'phaser';
import { MIN_HIT_AREA_PX } from '../tuning';
import { bake } from './giraffeArt';

export const BEDTIME_TEXTURE = {
  switchOn: 'bedtime.switch.on',
  switchOff: 'bedtime.switch.off',
  moon: 'bedtime.moon',
  star: 'bedtime.star',
} as const;

/** The switch plate, centered on its middle; well over MIN_HIT_AREA_PX on each side. */
export const SWITCH_BOX = {
  left: -Math.max(60, MIN_HIT_AREA_PX / 2),
  top: -Math.max(80, MIN_HIT_AREA_PX / 2),
  right: Math.max(60, MIN_HIT_AREA_PX / 2),
  bottom: Math.max(80, MIN_HIT_AREA_PX / 2),
};
export const MOON_BOX = { left: -110, top: -110, right: 110, bottom: 110 };
export const STAR_BOX = { left: -20, top: -20, right: 20, bottom: 20 };

const OUTLINE = 0x6b4220;

function starPoints(cx: number, cy: number, outer: number, inner: number): Phaser.Types.Math.Vector2Like[] {
  const pts: Phaser.Types.Math.Vector2Like[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return pts;
}

/** A wall switch plate with a big rocker: up and sunny (on), or down with a moon (off). */
function drawSwitch(g: Phaser.GameObjects.Graphics, on: boolean): void {
  // Plate.
  g.fillStyle(0x000000, 0.18);
  g.fillRoundedRect(-52, -68, 112, 152, 24);
  g.fillStyle(0xfff6e0, 1);
  g.fillRoundedRect(-56, -76, 112, 152, 24);
  g.lineStyle(6, OUTLINE, 1);
  g.strokeRoundedRect(-56, -76, 112, 152, 24);
  // Screws.
  g.fillStyle(0xc9b48f, 1);
  g.fillCircle(0, -62, 5);
  g.fillCircle(0, 62, 5);
  // Slot.
  g.fillStyle(0x8a6a48, 1);
  g.fillRoundedRect(-30, -48, 60, 96, 14);
  // Rocker: the pressed-in half is darker.
  const top = on ? -46 : -6;
  g.fillStyle(on ? 0xffd23f : 0x3b4a8c, 1);
  g.fillRoundedRect(-26, top, 52, 52, 12);
  g.lineStyle(4, OUTLINE, 1);
  g.strokeRoundedRect(-26, top, 52, 52, 12);
  const cy = top + 26;
  if (on) {
    // A little sun.
    g.fillStyle(0xff9f1c, 1);
    g.fillCircle(0, cy, 11);
    g.lineStyle(4, 0xff9f1c, 1);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      g.lineBetween(Math.cos(a) * 15, cy + Math.sin(a) * 15, Math.cos(a) * 21, cy + Math.sin(a) * 21);
    }
  } else {
    // A little crescent moon.
    g.fillStyle(0xfff3a0, 1);
    g.fillCircle(0, cy, 15);
    g.fillStyle(0x3b4a8c, 1);
    g.fillCircle(8, cy - 6, 13);
  }
}

function drawMoon(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0xfff6c8, 0.12);
  g.fillCircle(0, 0, 108);
  g.fillStyle(0xfff6c8, 0.2);
  g.fillCircle(0, 0, 90);
  g.fillStyle(0xfff3b0, 1);
  g.fillCircle(0, 0, 70);
  g.fillStyle(0xe8d98a, 1);
  g.fillCircle(-22, -18, 13);
  g.fillCircle(24, 12, 17);
  g.fillCircle(-8, 32, 9);
  // A sleepy face.
  g.lineStyle(5, 0xc7a950, 1);
  g.beginPath();
  g.arc(-24, 0, 10, 0.15 * Math.PI, 0.85 * Math.PI);
  g.strokePath();
  g.beginPath();
  g.arc(20, -8, 10, 0.15 * Math.PI, 0.85 * Math.PI);
  g.strokePath();
  g.fillStyle(0xffb0b8, 0.7);
  g.fillCircle(-36, 18, 8);
  g.fillCircle(36, 10, 8);
}

function drawStar(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0xfff6c8, 0.3);
  g.fillCircle(0, 0, 18);
  g.fillStyle(0xfff3a0, 1);
  g.fillPoints(starPoints(0, 0, 15, 6.5), true);
}

/** Bakes every bedtime texture that isn't loaded yet. Safe to call repeatedly. */
export function ensureBedtimeTextures(scene: Phaser.Scene): void {
  bake(scene, { key: BEDTIME_TEXTURE.switchOn, ...SWITCH_BOX }, (g) => drawSwitch(g, true));
  bake(scene, { key: BEDTIME_TEXTURE.switchOff, ...SWITCH_BOX }, (g) => drawSwitch(g, false));
  bake(scene, { key: BEDTIME_TEXTURE.moon, ...MOON_BOX }, drawMoon);
  bake(scene, { key: BEDTIME_TEXTURE.star, ...STAR_BOX }, drawStar);
}
