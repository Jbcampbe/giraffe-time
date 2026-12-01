/**
 * Placeholder dress-up art (M7), baked from Graphics; a loaded texture with the same key wins (M9):
 * the two clothes racks at the shed and a sparkle for "it's on!".
 *
 * A rack's texture is drawn around its pivot: the top middle of its item grid (the point in
 * `places.ts`), so the rails line up with `rackCellPoint` (state/dressUp.ts). The sign on top shows
 * whose rack it is without words: a big giraffe face for mommy, a small one for the baby.
 */
import type Phaser from 'phaser';
import { rackCapacity } from '../state/dressUp';
import type { GiraffeId } from '../state/schema';
import { RACK_CELL_PX, RACK_COLUMNS } from '../tuning';
import { bake } from './giraffeArt';

export const DRESSUP_TEXTURE = {
  rack: { mommy: 'dressUp.rack.mommy', baby: 'dressUp.rack.baby' },
  sparkle: 'dressUp.sparkle',
} as const;

const OUTLINE = 0x6b4220;
const SIGN_H = 96;
const SIDE = 26;
const LEGS = 36;

/** The rack texture's box around its pivot (the grid's top middle). */
export function rackBox(id: GiraffeId): { left: number; top: number; right: number; bottom: number } {
  const rows = Math.ceil(rackCapacity(id) / RACK_COLUMNS);
  const halfW = (RACK_COLUMNS * RACK_CELL_PX) / 2 + SIDE;
  return { left: -halfW, top: -SIGN_H - 14, right: halfW, bottom: rows * RACK_CELL_PX + LEGS };
}

/** A giraffe face for the rack sign (r = head radius). */
function face(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number): void {
  g.fillStyle(0xffcb4c, 1);
  g.fillRect(x - r * 0.5, y - r * 1.45, r * 0.16, r * 0.6);
  g.fillRect(x + r * 0.34, y - r * 1.45, r * 0.16, r * 0.6);
  g.fillStyle(0xc0702c, 1);
  g.fillCircle(x - r * 0.42, y - r * 1.5, r * 0.18);
  g.fillCircle(x + r * 0.42, y - r * 1.5, r * 0.18);
  g.fillStyle(0xffcb4c, 1);
  g.fillCircle(x, y, r);
  g.lineStyle(4, OUTLINE, 1);
  g.strokeCircle(x, y, r);
  g.fillStyle(0x2b1d14, 1);
  g.fillCircle(x - r * 0.35, y - r * 0.12, r * 0.14);
  g.fillCircle(x + r * 0.35, y - r * 0.12, r * 0.14);
  g.fillStyle(0xff8fab, 0.8);
  g.fillCircle(x - r * 0.6, y + r * 0.3, r * 0.15);
  g.fillCircle(x + r * 0.6, y + r * 0.3, r * 0.15);
  g.lineStyle(3, OUTLINE, 1);
  g.beginPath();
  g.arc(x, y + r * 0.25, r * 0.3, 0.2 * Math.PI, 0.8 * Math.PI);
  g.strokePath();
}

function drawRack(g: Phaser.GameObjects.Graphics, id: GiraffeId): void {
  const b = rackBox(id);
  const rows = Math.ceil(rackCapacity(id) / RACK_COLUMNS);
  const wood = id === 'mommy' ? 0xd98f5c : 0x8fd1b0;
  const woodDark = id === 'mommy' ? 0xa8643a : 0x5aa383;
  const halfW = b.right;
  const gridH = rows * RACK_CELL_PX;
  // Back panel, so the clothes read against the busy world.
  g.fillStyle(0xfff6ea, 0.92);
  g.fillRoundedRect(-halfW + 10, -6, halfW * 2 - 20, gridH + 12, 16);
  // Posts and feet.
  g.fillStyle(wood, 1);
  g.fillRoundedRect(-halfW, -SIGN_H / 2, SIDE - 6, gridH + LEGS + SIGN_H / 2 - 8, 8);
  g.fillRoundedRect(halfW - SIDE + 6, -SIGN_H / 2, SIDE - 6, gridH + LEGS + SIGN_H / 2 - 8, 8);
  g.fillStyle(woodDark, 1);
  g.fillRoundedRect(-halfW - 6, gridH + LEGS - 16, SIDE + 18, 16, 8);
  g.fillRoundedRect(halfW - SIDE - 12, gridH + LEGS - 16, SIDE + 18, 16, 8);
  g.lineStyle(4, OUTLINE, 1);
  g.strokeRoundedRect(-halfW, -SIGN_H / 2, SIDE - 6, gridH + LEGS + SIGN_H / 2 - 8, 8);
  g.strokeRoundedRect(halfW - SIDE + 6, -SIGN_H / 2, SIDE - 6, gridH + LEGS + SIGN_H / 2 - 8, 8);
  // One rail per row, with a little hook over every cell.
  for (let r = 0; r < rows; r++) {
    const y = r * RACK_CELL_PX + 6;
    g.fillStyle(woodDark, 1);
    g.fillRoundedRect(-halfW + 8, y - 5, halfW * 2 - 16, 10, 5);
    g.lineStyle(3, 0x9a9a9a, 1);
    for (let c = 0; c < RACK_COLUMNS; c++) {
      const x = (c - (RACK_COLUMNS - 1) / 2) * RACK_CELL_PX;
      g.beginPath();
      g.arc(x, y + 8, 7, Math.PI, 0.25 * Math.PI, true);
      g.strokePath();
    }
  }
  // Sign: whose rack this is (a big face for mommy, a small one for the baby).
  const signY = -SIGN_H / 2 - 4;
  g.fillStyle(0xffffff, 1);
  g.fillRoundedRect(-halfW + 18, signY - SIGN_H / 2 + 8, halfW * 2 - 36, SIGN_H - 12, 18);
  g.lineStyle(5, woodDark, 1);
  g.strokeRoundedRect(-halfW + 18, signY - SIGN_H / 2 + 8, halfW * 2 - 36, SIGN_H - 12, 18);
  face(g, 0, signY + 12, id === 'mommy' ? 26 : 17);
}

function drawSparkle(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0xfff6b0, 1);
  g.fillTriangle(0, -26, -7, 0, 7, 0);
  g.fillTriangle(0, 26, -7, 0, 7, 0);
  g.fillTriangle(-26, 0, 0, -7, 0, 7);
  g.fillTriangle(26, 0, 0, -7, 0, 7);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(0, 0, 6);
}

/** Bakes the dress-up textures that aren't loaded yet. Safe to call repeatedly. */
export function ensureDressUpTextures(scene: Phaser.Scene): void {
  for (const id of ['mommy', 'baby'] as const) {
    bake(scene, { key: DRESSUP_TEXTURE.rack[id], ...rackBox(id) }, (g) => drawRack(g, id));
  }
  bake(scene, { key: DRESSUP_TEXTURE.sparkle, left: -28, top: -28, right: 28, bottom: 28 }, drawSparkle);
}
