/**
 * Placeholder doctor art (M6), baked from Graphics; a loaded texture with the same key wins (M9).
 * Nothing scary: soft pinks, mint and cream, no red and no blood.
 *
 * - On the giraffe: the boo-boo mark (a soft pink scratch), the ointment dab and the bandage.
 * - Props at the doctor house: the bucket of warm water (with steam), the little soft brush that
 *   rests in it, the ointment bottle, the bandage, the little tray they sit on, and mommy's kiss heart.
 */
import type Phaser from 'phaser';
import type { BooBooSpot } from '../state/doctor';
import type { GiraffeId } from '../state/schema';
import { bake } from './giraffeArt';
import { GIRAFFE_RIGS } from './giraffeRig';

export const DOCTOR_TEXTURE = {
  mark: 'doctor.mark',
  dab: 'doctor.dab',
  bandage: 'doctor.bandage',
  bucket: 'doctor.bucket',
  brush: 'doctor.brush',
  ointment: 'doctor.ointment',
  tray: 'doctor.tray',
  kiss: 'doctor.kiss',
  steam: 'doctor.steam',
} as const;

/** Texture boxes around each prop's working point (the brush's bristles, the bottle's nozzle). */
export const MARK_BOX = { left: -36, top: -24, right: 36, bottom: 24 };
export const DAB_BOX = { left: -24, top: -18, right: 24, bottom: 18 };
export const BANDAGE_BOX = { left: -62, top: -24, right: 62, bottom: 24 };
export const BUCKET_BOX = { left: -80, top: -96, right: 80, bottom: 8 };
export const DOCTOR_BRUSH_BOX = { left: -36, top: -128, right: 40, bottom: 26 };
export const OINTMENT_BOX = { left: -34, top: -16, right: 34, bottom: 132 };
export const TRAY_BOX = { left: -150, top: -26, right: 150, bottom: 30 };

/**
 * Where a boo-boo spot sits on a giraffe's rig, in rig-root coordinates (feet at 0, 0, facing
 * right), how the bandage lies there (degrees) and how big the mark is drawn.
 */
export function booBooSpotPoint(id: GiraffeId, spot: BooBooSpot): { x: number; y: number; angle: number; scale: number } {
  const d = GIRAFFE_RIGS[id].dims;
  const size = id === 'baby' ? 0.85 : 1;
  switch (spot) {
    case 'neck': {
      // The middle of the neck that shows between the chest and the chin.
      const t = id === 'baby' ? 0.5 : 0.56;
      return {
        x: d.neckBase.x + (d.neckTop.x - d.neckBase.x) * t,
        y: d.neckBase.y + (d.neckTop.y - d.neckBase.y) * t,
        angle: -12,
        scale: 0.8 * size,
      };
    }
    case 'side':
      return { x: -d.bodyWidth * 0.12, y: d.bodyY - d.bodyHeight * 0.05, angle: -10, scale: size };
    case 'frontLeg':
      return { x: d.legXs[3], y: -d.legHeight * 0.5, angle: 90, scale: 0.7 * size };
    case 'backLeg':
      return { x: d.legXs[1], y: -d.legHeight * 0.5, angle: 90, scale: 0.7 * size };
  }
}

function drawMark(g: Phaser.GameObjects.Graphics): void {
  // A soft pink rub with three light little scratch lines: a "boo-boo", never a wound.
  g.fillStyle(0xffb3c6, 0.9);
  g.fillEllipse(0, 0, 64, 38);
  g.fillStyle(0xffc9d6, 1);
  g.fillEllipse(-4, -3, 44, 24);
  g.lineStyle(4, 0xf58fae, 1);
  for (const dy of [-8, 0, 8]) g.lineBetween(-16, dy + 4, 14, dy - 4);
}

function drawDab(g: Phaser.GameObjects.Graphics): void {
  // A shiny mint dollop of ointment.
  g.fillStyle(0xd9fff0, 0.95);
  g.fillEllipse(0, 4, 42, 24);
  g.fillEllipse(-2, -4, 26, 18);
  g.fillCircle(2, -10, 6);
  g.lineStyle(3, 0x8fd9bb, 1);
  g.strokeEllipse(0, 4, 42, 24);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(-6, -4, 4);
}

function drawBandage(g: Phaser.GameObjects.Graphics): void {
  // A cream bandage strip with a soft pad and little holes, and a tiny heart on the pad.
  g.fillStyle(0xf5c99b, 1);
  g.fillRoundedRect(-58, -20, 116, 40, 20);
  g.lineStyle(4, 0xc98a5b, 1);
  g.strokeRoundedRect(-58, -20, 116, 40, 20);
  g.fillStyle(0xfbe3c8, 1);
  g.fillRoundedRect(-22, -16, 44, 32, 8);
  g.fillStyle(0xd9a77a, 1);
  for (const [x, y] of [
    [-42, -6],
    [-42, 6],
    [42, -6],
    [42, 6],
  ] as const) {
    g.fillCircle(x, y, 3);
  }
  g.fillStyle(0xff9ec0, 1);
  g.fillCircle(-4, -2, 5);
  g.fillCircle(4, -2, 5);
  g.fillTriangle(-9, 0, 9, 0, 0, 9);
}

function drawBucket(g: Phaser.GameObjects.Graphics): void {
  const outline = 0x2f6f8f;
  // Shadow, a light-blue bucket with a handle, warm water inside.
  g.fillStyle(0x000000, 0.12);
  g.fillEllipse(0, 2, 150, 20);
  g.lineStyle(7, outline, 1);
  g.beginPath();
  g.arc(0, -70, 62, Math.PI * 1.02, Math.PI * 1.98, false);
  g.strokePath();
  g.fillStyle(0x8fd3f4, 1);
  g.fillPoints(
    [
      { x: -66, y: -72 },
      { x: 66, y: -72 },
      { x: 52, y: 0 },
      { x: -52, y: 0 },
    ] as Phaser.Types.Math.Vector2Like[],
    true,
  );
  g.lineStyle(6, outline, 1);
  g.strokePoints(
    [
      { x: -66, y: -72 },
      { x: 66, y: -72 },
      { x: 52, y: 0 },
      { x: -52, y: 0 },
    ] as Phaser.Types.Math.Vector2Like[],
    true,
  );
  g.fillStyle(0xbfeeff, 1);
  g.fillEllipse(0, -72, 128, 22);
  g.fillStyle(0xffffff, 0.6);
  g.fillEllipse(-24, -74, 40, 8);
  g.lineStyle(6, outline, 1);
  g.strokeEllipse(0, -72, 132, 24);
  // A little heart on the side.
  g.fillStyle(0xffffff, 1);
  g.fillCircle(-7, -38, 8);
  g.fillCircle(7, -38, 8);
  g.fillTriangle(-14, -35, 14, -35, 0, -20);
}

function drawSteam(g: Phaser.GameObjects.Graphics): void {
  // One curly wisp of warm steam.
  g.lineStyle(7, 0xffffff, 0.8);
  g.beginPath();
  g.arc(0, -10, 10, Math.PI * 0.5, Math.PI * 1.5, false);
  g.strokePath();
  g.beginPath();
  g.arc(0, 10, 10, Math.PI * 1.5, Math.PI * 0.5, false);
  g.strokePath();
}

function drawBrush(g: Phaser.GameObjects.Graphics): void {
  const outline = 0x6b4220;
  // A little soft brush standing up: a long handle with fluffy pastel bristles at (0, 0).
  g.lineStyle(20, outline, 1);
  g.lineBetween(0, -20, 6, -112);
  g.lineStyle(13, 0xb8e3c9, 1);
  g.lineBetween(0, -20, 6, -112);
  g.fillStyle(0xffd23f, 1);
  g.fillCircle(6, -114, 11);
  g.fillStyle(0xd8b4f0, 1);
  g.fillRoundedRect(-18, -32, 36, 20, 6);
  g.lineStyle(4, outline, 1);
  g.strokeRoundedRect(-18, -32, 36, 20, 6);
  g.fillStyle(0xfff6e0, 1);
  g.fillEllipse(0, 2, 56, 40);
  g.fillCircle(-18, 10, 12);
  g.fillCircle(18, 10, 12);
  g.fillCircle(0, 16, 12);
  g.lineStyle(3, 0xe8d2a8, 1);
  for (const x of [-14, -5, 5, 14]) g.lineBetween(x, -10, x * 1.2, 14);
}

function drawOintment(g: Phaser.GameObjects.Graphics): void {
  const outline = 0x3f7f6a;
  // A little squeeze bottle, nozzle down at (0, 0): white body, mint cap, a green leaf on the label.
  g.fillStyle(0xa6e3cc, 1);
  g.fillTriangle(-10, 34, 10, 34, 0, 4);
  g.lineStyle(4, outline, 1);
  g.strokeTriangle(-10, 34, 10, 34, 0, 4);
  g.fillStyle(0xa6e3cc, 1);
  g.fillRoundedRect(-22, 30, 44, 22, 8);
  g.lineStyle(4, outline, 1);
  g.strokeRoundedRect(-22, 30, 44, 22, 8);
  g.fillStyle(0xffffff, 1);
  g.fillRoundedRect(-30, 50, 60, 78, 18);
  g.lineStyle(5, outline, 1);
  g.strokeRoundedRect(-30, 50, 60, 78, 18);
  g.fillStyle(0x6fcf97, 1);
  g.fillEllipse(0, 90, 22, 34);
  g.lineStyle(3, 0x3f9f6a, 1);
  g.lineBetween(0, 76, 0, 104);
  g.fillStyle(0xffffff, 0.5);
  g.fillRoundedRect(-22, 58, 10, 50, 5);
}

function drawTray(g: Phaser.GameObjects.Graphics): void {
  // A little white tray with a mint rim, where the doctor things wait.
  g.fillStyle(0x000000, 0.12);
  g.fillEllipse(0, 22, 290, 26);
  g.fillStyle(0xffffff, 1);
  g.fillRoundedRect(-140, -20, 280, 40, 18);
  g.lineStyle(5, 0x8fd9bb, 1);
  g.strokeRoundedRect(-140, -20, 280, 40, 18);
  g.fillStyle(0xe8fff4, 1);
  g.fillRoundedRect(-126, -12, 252, 12, 6);
}

function drawKiss(g: Phaser.GameObjects.Graphics): void {
  // A soft pink heart.
  g.fillStyle(0xff9ec0, 1);
  g.fillCircle(-14, -6, 17);
  g.fillCircle(14, -6, 17);
  g.fillTriangle(-30, 0, 30, 0, 0, 30);
  g.fillStyle(0xffffff, 0.7);
  g.fillCircle(-18, -11, 5);
}

/** Bakes every doctor texture that isn't loaded yet. Safe to call repeatedly. */
export function ensureDoctorTextures(scene: Phaser.Scene): void {
  bake(scene, { key: DOCTOR_TEXTURE.mark, ...MARK_BOX }, drawMark);
  bake(scene, { key: DOCTOR_TEXTURE.dab, ...DAB_BOX }, drawDab);
  bake(scene, { key: DOCTOR_TEXTURE.bandage, ...BANDAGE_BOX }, drawBandage);
  bake(scene, { key: DOCTOR_TEXTURE.bucket, ...BUCKET_BOX }, drawBucket);
  bake(scene, { key: DOCTOR_TEXTURE.steam, left: -16, top: -24, right: 16, bottom: 24 }, drawSteam);
  bake(scene, { key: DOCTOR_TEXTURE.brush, ...DOCTOR_BRUSH_BOX }, drawBrush);
  bake(scene, { key: DOCTOR_TEXTURE.ointment, ...OINTMENT_BOX }, drawOintment);
  bake(scene, { key: DOCTOR_TEXTURE.tray, ...TRAY_BOX }, drawTray);
  bake(scene, { key: DOCTOR_TEXTURE.kiss, left: -34, top: -26, right: 34, bottom: 34 }, drawKiss);
}
