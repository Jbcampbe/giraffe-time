/**
 * Placeholder art for the big world: parallax sky, ground and one building per place.
 * Positions come from src/world/places.ts. Everything here is decoration: depth below
 * the giraffes (which sort by their feet y, always >= GROUND_MIN_Y).
 */
import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, HORIZON_Y, WORLD_WIDTH } from '../tuning';
import { placeById, PLACES, type Place } from '../world/places';

const OUTLINE = 0x6b4220;
/** Buildings stand with their base here (just below the horizon line). */
const BASE_Y = HORIZON_Y + 50;
export const SCENERY_DEPTH = 100;

export function drawWorld(scene: Phaser.Scene): void {
  drawSky(scene);
  drawGround(scene);
  for (const place of PLACES) {
    const g = scene.add.graphics().setDepth(SCENERY_DEPTH);
    switch (place.id) {
      case 'barn':
        drawBarn(g, place);
        break;
      case 'savanna':
        drawSavanna(g, place);
        break;
      case 'pond':
        drawPond(g, place);
        break;
      case 'playground':
        drawPlayground(g, place);
        break;
      case 'doctor':
        drawDoctor(g, place);
        break;
      case 'shed':
        drawShed(g, place);
        break;
    }
  }
}

function drawSky(scene: Phaser.Scene): void {
  const sky = scene.add.graphics().setScrollFactor(0).setDepth(0);
  sky.fillGradientStyle(0x6ec6f0, 0x6ec6f0, 0xc8ecfb, 0xc8ecfb, 1);
  sky.fillRect(0, 0, GAME_WIDTH, HORIZON_Y + 10);

  const sun = scene.add.graphics().setScrollFactor(0.04).setDepth(1);
  sun.fillStyle(0xfff2a8, 0.5);
  sun.fillCircle(300, 190, 125);
  sun.fillStyle(0xffe066, 1);
  sun.fillCircle(300, 190, 90);

  const clouds = scene.add.graphics().setScrollFactor(0.25).setDepth(2);
  clouds.fillStyle(0xffffff, 0.92);
  const span = WORLD_WIDTH * 0.25 + GAME_WIDTH;
  for (let i = 0, cx = 520; cx < span; i++, cx += 520 + ((i * 137) % 260)) {
    const cy = 110 + ((i * 89) % 170);
    clouds.fillEllipse(cx, cy, 230, 80);
    clouds.fillEllipse(cx + 70, cy - 26, 150, 84);
    clouds.fillEllipse(cx - 62, cy - 14, 124, 64);
  }

  const hills = scene.add.graphics().setScrollFactor(0.55).setDepth(3);
  const hillSpan = WORLD_WIDTH * 0.55 + GAME_WIDTH;
  hills.fillStyle(0xb5df86, 1);
  for (let x = -200, i = 0; x < hillSpan + 600; x += 640, i++) {
    hills.fillEllipse(x, HORIZON_Y + 50, 1000 + (i % 3) * 180, 300 + (i % 2) * 70);
  }
  hills.fillStyle(0x9bd16b, 1);
  for (let x = 120, i = 0; x < hillSpan + 600; x += 760, i++) {
    hills.fillEllipse(x, HORIZON_Y + 60, 900 + (i % 2) * 200, 220);
  }
}

function drawGround(scene: Phaser.Scene): void {
  const g = scene.add.graphics().setDepth(10);
  g.fillStyle(0xa6d672, 1);
  g.fillRect(0, HORIZON_Y, WORLD_WIDTH, GAME_HEIGHT - HORIZON_Y);
  g.fillStyle(0x93c860, 1);
  g.fillRect(0, HORIZON_Y, WORLD_WIDTH, 14);
  // A soft sandy path where the giraffes walk.
  g.fillStyle(0xf0d58c, 1);
  g.fillRoundedRect(-40, 880, WORLD_WIDTH + 80, 150, 70);
  g.fillStyle(0xe6c876, 1);
  for (let x = 60; x < WORLD_WIDTH; x += 230) g.fillEllipse(x, 960 + ((x / 230) % 3) * 18, 34, 12);

  // Grass tufts and little flowers.
  for (let x = 40, i = 0; x < WORLD_WIDTH; x += 170, i++) {
    const y = i % 2 === 0 ? 845 + (i % 5) * 6 : 1050 + (i % 3) * 8;
    g.fillStyle(0x6fb04a, 1);
    g.fillTriangle(x - 14, y, x - 4, y - 30, x + 2, y);
    g.fillTriangle(x - 4, y, x + 6, y - 38, x + 14, y);
    g.fillTriangle(x + 8, y, x + 20, y - 26, x + 24, y);
    if (i % 3 === 0) {
      const colors = [0xff8fab, 0xffffff, 0xffd23f];
      g.fillStyle(colors[i % colors.length]!, 1);
      g.fillCircle(x + 40, y - 8, 8);
      g.fillStyle(0xffb000, 1);
      g.fillCircle(x + 40, y - 8, 3);
    }
  }
}

function acacia(g: Phaser.GameObjects.Graphics, x: number, baseY: number, height: number, width: number): void {
  // Trunk forking into branches.
  g.fillStyle(0x8a5a32, 1);
  g.fillRoundedRect(x - 18, baseY - height * 0.6, 36, height * 0.6, 12);
  g.lineStyle(18, 0x8a5a32, 1);
  g.lineBetween(x, baseY - height * 0.55, x - width * 0.22, baseY - height * 0.92);
  g.lineBetween(x, baseY - height * 0.55, x + width * 0.24, baseY - height * 0.9);
  // Flat umbrella canopy.
  g.fillStyle(0x4f9d3a, 1);
  g.fillEllipse(x, baseY - height, width, height * 0.26);
  g.fillStyle(0x62b347, 1);
  g.fillEllipse(x - width * 0.22, baseY - height * 1.04, width * 0.5, height * 0.18);
  g.fillEllipse(x + width * 0.2, baseY - height * 1.05, width * 0.55, height * 0.17);
  g.fillStyle(0x7cc85a, 1);
  g.fillEllipse(x + width * 0.02, baseY - height * 1.1, width * 0.4, height * 0.1);
}

function drawBarn(g: Phaser.GameObjects.Graphics, place: Place): void {
  const x = place.x;
  const w = 460;
  const wallTop = BASE_Y - 270;
  // Roof (gambrel shape).
  g.fillStyle(0x9c3b2e, 1);
  g.fillPoints(
    [
      new Phaser.Math.Vector2(x - w / 2 - 30, wallTop + 10),
      new Phaser.Math.Vector2(x - w / 2 + 40, wallTop - 120),
      new Phaser.Math.Vector2(x, wallTop - 190),
      new Phaser.Math.Vector2(x + w / 2 - 40, wallTop - 120),
      new Phaser.Math.Vector2(x + w / 2 + 30, wallTop + 10),
    ],
    true,
  );
  // Walls.
  g.fillStyle(0xd9473a, 1);
  g.fillRect(x - w / 2, wallTop, w, BASE_Y - wallTop);
  g.lineStyle(6, OUTLINE, 1);
  g.strokeRect(x - w / 2, wallTop, w, BASE_Y - wallTop);
  // Hay loft window with hay.
  g.fillStyle(0xffffff, 1);
  g.fillRect(x - 60, wallTop - 110, 120, 90);
  g.fillStyle(0xf5d36b, 1);
  g.fillRect(x - 48, wallTop - 70, 96, 50);
  g.lineStyle(10, 0xffffff, 1);
  // Big door with a white X.
  const dw = 200;
  const dh = 200;
  g.fillStyle(0xb8362b, 1);
  g.fillRect(x - dw / 2, BASE_Y - dh, dw, dh);
  g.strokeRect(x - dw / 2, BASE_Y - dh, dw, dh);
  g.lineBetween(x - dw / 2, BASE_Y - dh, x + dw / 2, BASE_Y);
  g.lineBetween(x + dw / 2, BASE_Y - dh, x - dw / 2, BASE_Y);
  // Moon sign above the door: this is where the giraffes sleep.
  g.fillStyle(0xfff2a8, 1);
  g.fillCircle(x + w / 2 - 70, wallTop + 60, 34);
  g.fillStyle(0xd9473a, 1);
  g.fillCircle(x + w / 2 - 56, wallTop + 50, 30);
  // Hay bales.
  g.fillStyle(0xf2cc5a, 1);
  g.fillRoundedRect(x - w / 2 - 110, BASE_Y - 80, 120, 80, 14);
  g.fillRoundedRect(x - w / 2 - 80, BASE_Y - 150, 100, 72, 14);
}

function drawSavanna(g: Phaser.GameObjects.Graphics, place: Place): void {
  // Tall golden grass.
  g.fillStyle(0xe4c25a, 1);
  for (let x = place.x - place.width / 2; x < place.x + place.width / 2; x += 34) {
    const h = 50 + ((x * 7) % 40);
    g.fillTriangle(x, BASE_Y + 10, x + 12, BASE_Y + 10 - h, x + 24, BASE_Y + 10);
  }
  const size = FOOD_TREE_SIZE.savanna;
  for (const tree of place.foodTrees ?? []) acacia(g, tree.x, BASE_Y, size.height, size.width);
  acacia(g, place.x, BASE_Y - 20, 380, 360);
}

function drawPond(g: Phaser.GameObjects.Graphics, place: Place): void {
  const x = place.x;
  const y = BASE_Y + 40;
  g.fillStyle(0x7a5a38, 0.25);
  g.fillEllipse(x, y + 6, place.width + 30, 150);
  g.fillStyle(0x4fb3e8, 1);
  g.fillEllipse(x, y, place.width, 130);
  g.fillStyle(0x8fd8f7, 1);
  g.fillEllipse(x - 60, y - 16, place.width * 0.6, 50);
  g.fillStyle(0xffffff, 0.7);
  g.fillEllipse(x + 140, y - 20, 90, 12);
  g.fillEllipse(x - 180, y + 18, 70, 10);
  // Lily pads with a flower.
  g.fillStyle(0x58a845, 1);
  g.fillEllipse(x + 220, y + 20, 70, 26);
  g.fillEllipse(x - 250, y - 10, 60, 22);
  g.fillStyle(0xff8fab, 1);
  g.fillCircle(x + 228, y + 14, 10);
  // Reeds.
  for (const rx of [x - place.width / 2 + 20, x - place.width / 2 + 50, x + place.width / 2 - 40]) {
    g.lineStyle(6, 0x4f8f3a, 1);
    g.lineBetween(rx, y + 10, rx + 6, y - 120);
    g.fillStyle(0x8a5a32, 1);
    g.fillRoundedRect(rx - 3, y - 125, 16, 46, 8);
  }
}

function drawPlayground(g: Phaser.GameObjects.Graphics, place: Place): void {
  const x0 = place.x - place.width / 2;
  // Slide: ladder on the left, slope down to the right.
  const sx = x0 + 60;
  const top = BASE_Y - 330;
  g.lineStyle(12, 0x3d7fd9, 1);
  g.lineBetween(sx, BASE_Y, sx, top);
  g.lineBetween(sx + 60, BASE_Y, sx + 60, top);
  g.lineStyle(8, 0x3d7fd9, 1);
  for (let y = BASE_Y - 40; y > top; y -= 50) g.lineBetween(sx, y, sx + 60, y);
  g.fillStyle(0xffd23f, 1);
  g.fillRect(sx - 10, top - 14, 90, 20);
  g.fillStyle(0xff7a59, 1);
  g.fillPoints(
    [
      new Phaser.Math.Vector2(sx + 70, top),
      new Phaser.Math.Vector2(sx + 270, BASE_Y - 30),
      new Phaser.Math.Vector2(sx + 270, BASE_Y),
      new Phaser.Math.Vector2(sx + 70, top + 40),
    ],
    true,
  );

  // Swing set: big swing and little swing.
  const wx = place.x + 60;
  const wTop = BASE_Y - 360;
  g.lineStyle(14, 0xb05cd6, 1);
  g.lineBetween(wx - 160, BASE_Y, wx - 120, wTop);
  g.lineBetween(wx + 160, BASE_Y, wx + 120, wTop);
  g.lineBetween(wx - 130, wTop, wx + 130, wTop);
  g.lineStyle(4, 0x6b4220, 1);
  g.lineBetween(wx - 90, wTop, wx - 90, BASE_Y - 110);
  g.lineBetween(wx - 10, wTop, wx - 10, BASE_Y - 110);
  g.lineBetween(wx + 40, wTop, wx + 40, BASE_Y - 70);
  g.lineBetween(wx + 90, wTop, wx + 90, BASE_Y - 70);
  g.fillStyle(0xff5e7e, 1);
  g.fillRoundedRect(wx - 104, BASE_Y - 114, 108, 18, 8);
  g.fillStyle(0x4fc3a1, 1);
  g.fillRoundedRect(wx + 30, BASE_Y - 74, 70, 16, 8);

  // Merry-go-round.
  const mx = place.x + 330;
  g.fillStyle(0xffd23f, 1);
  g.fillTriangle(mx - 110, BASE_Y - 150, mx + 110, BASE_Y - 150, mx, BASE_Y - 230);
  g.lineStyle(8, 0xe0533d, 1);
  g.lineBetween(mx, BASE_Y - 150, mx, BASE_Y - 30);
  g.fillStyle(0xe0533d, 1);
  g.fillEllipse(mx, BASE_Y - 30, 240, 50);
  g.fillStyle(0xffffff, 1);
  g.fillEllipse(mx, BASE_Y - 38, 200, 30);

  // Trampoline and ball in front.
  const tx = place.x - 150;
  g.fillStyle(0x3d7fd9, 1);
  g.fillEllipse(tx, BASE_Y + 40, 220, 50);
  g.fillStyle(0x2b2b5e, 1);
  g.fillEllipse(tx, BASE_Y + 36, 180, 32);
  g.lineStyle(6, 0x3d7fd9, 1);
  g.lineBetween(tx - 90, BASE_Y + 50, tx - 90, BASE_Y + 75);
  g.lineBetween(tx + 90, BASE_Y + 50, tx + 90, BASE_Y + 75);
  g.fillStyle(0xff5e7e, 1);
  g.fillCircle(place.x + 200, BASE_Y + 50, 30);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(place.x + 192, BASE_Y + 42, 9);

  // Trees next to the playground (a food source too).
  const size = FOOD_TREE_SIZE.playground;
  for (const tree of place.foodTrees ?? []) acacia(g, tree.x, BASE_Y, size.height, size.width);
}

function drawDoctor(g: Phaser.GameObjects.Graphics, place: Place): void {
  const x = place.x;
  const w = 380;
  const wallTop = BASE_Y - 250;
  g.fillStyle(0x8fd3f4, 1);
  g.fillTriangle(x - w / 2 - 30, wallTop + 6, x + w / 2 + 30, wallTop + 6, x, wallTop - 150);
  g.fillStyle(0xffffff, 1);
  g.fillRect(x - w / 2, wallTop, w, BASE_Y - wallTop);
  g.lineStyle(6, OUTLINE, 1);
  g.strokeRect(x - w / 2, wallTop, w, BASE_Y - wallTop);
  // The big red plus.
  g.fillStyle(0xe63946, 1);
  g.fillRoundedRect(x - 22, wallTop - 120, 44, 110, 10);
  g.fillRoundedRect(x - 55, wallTop - 87, 110, 44, 10);
  // Door and windows.
  g.fillStyle(0x6fb6e8, 1);
  g.fillRoundedRect(x - 50, BASE_Y - 150, 100, 150, { tl: 50, tr: 50, bl: 0, br: 0 });
  g.fillStyle(0xffd23f, 1);
  g.fillCircle(x + 30, BASE_Y - 70, 8);
  g.fillStyle(0xbfe8ff, 1);
  g.fillRoundedRect(x - w / 2 + 30, wallTop + 50, 80, 70, 10);
  g.fillRoundedRect(x + w / 2 - 110, wallTop + 50, 80, 70, 10);
  // Small plus on the door.
  g.fillStyle(0xe63946, 1);
  g.fillRect(x - 6, BASE_Y - 125, 12, 36);
  g.fillRect(x - 18, BASE_Y - 113, 36, 12);
}

function drawShed(g: Phaser.GameObjects.Graphics, place: Place): void {
  const x = place.x;
  const w = 300;
  const wallTop = BASE_Y - 220;
  g.fillStyle(0xb05cd6, 1);
  g.fillTriangle(x - w / 2 - 26, wallTop + 6, x + w / 2 + 26, wallTop + 6, x, wallTop - 120);
  g.fillStyle(0xffb3cf, 1);
  g.fillRect(x - w / 2, wallTop, w, BASE_Y - wallTop);
  g.lineStyle(6, OUTLINE, 1);
  g.strokeRect(x - w / 2, wallTop, w, BASE_Y - wallTop);
  // Door.
  g.fillStyle(0xff7fae, 1);
  g.fillRoundedRect(x - 55, BASE_Y - 150, 110, 150, 12);
  g.fillStyle(0xffd23f, 1);
  g.fillCircle(x + 34, BASE_Y - 75, 8);
  // A big bow on the roof: this is where the clothes are.
  const by = wallTop - 52;
  g.fillStyle(0xff3d7f, 1);
  g.fillTriangle(x, by, x - 60, by - 34, x - 60, by + 34);
  g.fillTriangle(x, by, x + 60, by - 34, x + 60, by + 34);
  g.fillCircle(x, by, 16);
  // Hanger icon on the wall.
  g.lineStyle(6, 0xffffff, 1);
  g.lineBetween(x - w / 2 + 30, wallTop + 80, x - w / 2 + 75, wallTop + 50);
  g.lineBetween(x - w / 2 + 120, wallTop + 80, x - w / 2 + 75, wallTop + 50);
  g.lineBetween(x - w / 2 + 30, wallTop + 80, x - w / 2 + 120, wallTop + 80);
  g.strokeCircle(x - w / 2 + 75, wallTop + 40, 9);
}

/** Size of the food trees per place (height from the ground to the canopy, canopy width). */
const FOOD_TREE_SIZE = {
  savanna: { height: 460, width: 440 },
  playground: { height: 430, width: 400 },
} as const;

/**
 * Where leaf clusters hang under each food tree's canopy, in world coordinates
 * (two per tree, low enough for mommy to reach).
 */
export function foodTreeLeafSpots(place: Place): { x: number; y: number }[] {
  const size = place.id === 'savanna' || place.id === 'playground' ? FOOD_TREE_SIZE[place.id] : null;
  if (!size) return [];
  const y = BASE_Y - size.height * 0.87 + 22;
  return (place.foodTrees ?? []).flatMap((tree) => [
    { x: tree.x - size.width * 0.3, y },
    { x: tree.x + size.width * 0.3, y: y + 8 },
  ]);
}

/** Center of the place's building in world coordinates (for camera jumps and tests). */
export function placeCenter(id: Parameters<typeof placeById>[0]): { x: number; y: number } {
  return { x: placeById(id).x, y: BASE_Y - 150 };
}
