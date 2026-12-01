/**
 * Art for the big world (M9): sky, sun, clouds, two layers of parallax hills, the ground and one
 * building or scene per place. Positions come from src/world/places.ts. Everything here is
 * decoration: depth below the giraffes (which sort by their feet y, always >= GROUND_MIN_Y).
 *
 * Performance (M10): nothing here is a live Graphics object. Each piece is drawn once with the
 * canvas API into a texture (bakeCanvas) and shown as plain Images: the sky is a thin gradient
 * strip stretched to the screen, the hills and the ground are tiles repeated side by side, and
 * each place is one texture no wider than 2048 px.
 */
import type Phaser from 'phaser';
import { blobPoints } from '../entities/artGeometry';
import {
  bakeCanvas,
  clipped,
  css,
  ellipsePath,
  flower,
  heartPath,
  line,
  mix,
  outlined,
  polyPath,
  roundRectPath,
  smoothPath,
  softDot,
  type Ctx,
  type TexBox,
} from '../entities/canvasArt';
import { GAME_HEIGHT, GAME_WIDTH, HORIZON_Y, WORLD_WIDTH } from '../tuning';
import { placeById, PLACES, type Place } from '../world/places';

const OUTLINE = 0x6b4220;
const LINE = 5;
/** Buildings stand with their base here (just below the horizon line). */
const BASE_Y = HORIZON_Y + 50;
export const SCENERY_DEPTH = 100;

const SKY_H = HORIZON_Y + 10;
const GROUND_TILE_W = 1200;
const HILL_TILE_W = 1200;
const HILL_TILE_H = 320;

export const WORLD_TEXTURE = {
  sky: 'world.sky',
  sun: 'world.sun',
  cloud: (i: number): string => `world.cloud.${i}`,
  hillsFar: 'world.hills.far',
  hillsNear: 'world.hills.near',
  ground: 'world.ground',
  sand: 'world.sand',
  place: (id: string): string => `world.place.${id}`,
} as const;

/** Bakes a texture whose box is in world coordinates and shows it there as an Image. */
function worldImage(scene: Phaser.Scene, box: TexBox, draw: (ctx: Ctx) => void): Phaser.GameObjects.Image {
  bakeCanvas(scene, box, draw);
  return scene.add.image(box.left, box.top, box.key).setOrigin(0, 0);
}

export function drawWorld(scene: Phaser.Scene): void {
  drawSky(scene);
  drawGround(scene);
  // A soft sandy patch under the playground: a small blurry texture, stretched.
  bakeCanvas(scene, { key: WORLD_TEXTURE.sand, left: -64, top: -32, right: 64, bottom: 32 }, (ctx) =>
    softDot(ctx, 0, 0, 62, 30, 0xf6e2a4, 0.9),
  );
  const playground = placeById('playground');
  scene.add
    .image(playground.x, BASE_Y + 150, WORLD_TEXTURE.sand)
    .setDisplaySize(((playground.width + 80) * 64) / 62, (240 * 32) / 30)
    .setDepth(SCENERY_DEPTH - 1);
  for (const place of PLACES) {
    const box = placeBox(place);
    worldImage(scene, box, (ctx) => DRAW_PLACE[place.id](ctx, place)).setDepth(SCENERY_DEPTH).setName(`scenery:${place.id}`);
  }
}

// --- Sky, sun, clouds, hills ------------------------------------------------------------

function drawSky(scene: Phaser.Scene): void {
  bakeCanvas(scene, { key: WORLD_TEXTURE.sky, left: 0, top: 0, right: 4, bottom: SKY_H }, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, SKY_H);
    g.addColorStop(0, css(0x4fb8ee));
    g.addColorStop(0.55, css(0x8fd4f5));
    g.addColorStop(1, css(0xdff5fc));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, SKY_H);
  });
  scene.add.image(0, 0, WORLD_TEXTURE.sky).setOrigin(0, 0).setDisplaySize(GAME_WIDTH, SKY_H).setScrollFactor(0).setDepth(0);

  bakeCanvas(scene, { key: WORLD_TEXTURE.sun, left: -150, top: -150, right: 150, bottom: 150 }, drawSun);
  scene.add.image(300, 190, WORLD_TEXTURE.sun).setScrollFactor(0.04).setDepth(1);

  for (let i = 0; i < 3; i++) {
    bakeCanvas(scene, { key: WORLD_TEXTURE.cloud(i), left: -170, top: -90, right: 170, bottom: 60 }, (ctx) => drawCloud(ctx, i));
  }
  const span = WORLD_WIDTH * 0.25 + GAME_WIDTH;
  for (let i = 0, cx = 520; cx < span; i++, cx += 520 + ((i * 137) % 260)) {
    const cy = 110 + ((i * 89) % 170);
    const s = 0.8 + ((i * 53) % 40) / 100;
    scene.add.image(cx, cy, WORLD_TEXTURE.cloud(i % 3)).setScale(s).setScrollFactor(0.25).setDepth(2);
  }

  bakeCanvas(scene, { key: WORLD_TEXTURE.hillsFar, left: 0, top: 0, right: HILL_TILE_W, bottom: HILL_TILE_H }, (ctx) =>
    drawHills(ctx, 0xb4e3a8, 0x9fd894, 70, 1),
  );
  bakeCanvas(scene, { key: WORLD_TEXTURE.hillsNear, left: 0, top: 0, right: HILL_TILE_W, bottom: HILL_TILE_H }, (ctx) =>
    drawHills(ctx, 0x9fd77a, 0x8ccb66, 130, 2),
  );
  const top = HORIZON_Y + 20 - HILL_TILE_H;
  for (const [key, factor, depth, offset] of [
    [WORLD_TEXTURE.hillsFar, 0.35, 3, -300],
    [WORLD_TEXTURE.hillsNear, 0.55, 4, 0],
  ] as const) {
    const hillSpan = WORLD_WIDTH * factor + GAME_WIDTH;
    for (let x = offset; x < hillSpan; x += HILL_TILE_W) {
      scene.add.image(x, top, key).setOrigin(0, 0).setScrollFactor(factor).setDepth(depth);
    }
  }
}

function drawSun(ctx: Ctx): void {
  softDot(ctx, 0, 0, 150, 150, 0xfff4b0, 0.55);
  // Soft rays.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    line(ctx, 0xffe680, 14, (c) => {
      c.moveTo(Math.cos(a) * 104, Math.sin(a) * 104);
      c.lineTo(Math.cos(a) * 128, Math.sin(a) * 128);
    }, 0.8);
  }
  const g = ctx.createRadialGradient(-26, -26, 10, 0, 0, 92);
  g.addColorStop(0, css(0xfff6b8));
  g.addColorStop(1, css(0xffd84a));
  outlined(ctx, ellipsePath(0, 0, 88, 88), g, 0xf5b83a, 4);
  // A sleepy happy face.
  for (const s of [-1, 1]) {
    line(ctx, 0xc98a2a, 6, (c) => {
      c.moveTo(s * 30 - 12, -8);
      c.quadraticCurveTo(s * 30, 4, s * 30 + 12, -8);
    });
    softDot(ctx, s * 52, 18, 18, 11, 0xff9a7a, 0.6);
  }
  line(ctx, 0xc98a2a, 6, (c) => {
    c.moveTo(-18, 26);
    c.quadraticCurveTo(0, 42, 18, 26);
  });
}

function drawCloud(ctx: Ctx, variant: number): void {
  const puffs: [number, number, number][][] = [
    [
      [-90, 0, 50],
      [-30, -30, 66],
      [44, -22, 58],
      [100, 4, 44],
      [0, 10, 56],
    ],
    [
      [-70, 2, 46],
      [-10, -36, 60],
      [60, -6, 52],
      [10, 12, 50],
    ],
    [
      [-110, 8, 38],
      [-56, -18, 52],
      [6, -40, 58],
      [70, -14, 52],
      [120, 10, 36],
      [0, 14, 48],
    ],
  ];
  const p = new Path2D();
  for (const [x, y, r] of puffs[variant % puffs.length]!) ellipsePath(x, y, r, r * 0.82, 0, p);
  ctx.save();
  ctx.beginPath();
  ctx.rect(-170, -90, 340, 116);
  ctx.clip();
  const g = ctx.createLinearGradient(0, -70, 0, 26);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.55, '#ffffff');
  g.addColorStop(1, css(0xd6ecfb));
  ctx.fillStyle = g;
  ctx.fill(p);
  ctx.restore();
}

/** One hill tile: a wavy ridge whose waves repeat exactly every HILL_TILE_W px (seamless). */
function drawHills(ctx: Ctx, color: number, shade: number, amp: number, seed: number): void {
  const W = HILL_TILE_W;
  const H = HILL_TILE_H;
  const ridge = (x: number): number =>
    H - 70 - amp * (0.55 + 0.45 * Math.sin(((x / W) * 2 + seed * 0.3) * Math.PI * 2)) - amp * 0.35 * Math.sin(((x / W) * 3 + seed) * Math.PI * 2);
  const path = new Path2D();
  path.moveTo(0, H);
  for (let x = 0; x <= W; x += 8) path.lineTo(x, ridge(x));
  path.lineTo(W, H);
  path.closePath();
  const g = ctx.createLinearGradient(0, H - 70 - amp * 1.4, 0, H);
  g.addColorStop(0, css(mix(color, 0xffffff, 0.15)));
  g.addColorStop(1, css(shade));
  ctx.fillStyle = g;
  ctx.fill(path);
  // Little round bushes along the ridge.
  for (let i = 0; i < 5; i++) {
    const x = ((i * 0.21 + seed * 0.13) % 1) * W;
    const y = ridge(x) + 14;
    const bush = new Path2D();
    ellipsePath(x, y, 22, 18, 0, bush);
    ellipsePath(x + 18, y + 4, 16, 13, 0, bush);
    ctx.fillStyle = css(mix(shade, 0x2f7a3a, 0.35));
    ctx.fill(bush);
    softDot(ctx, x - 6, y - 6, 10, 6, 0xffffff, 0.25);
  }
}

// --- Ground -------------------------------------------------------------------------------

function drawGround(scene: Phaser.Scene): void {
  const H = GAME_HEIGHT - HORIZON_Y;
  bakeCanvas(scene, { key: WORLD_TEXTURE.ground, left: 0, top: 0, right: GROUND_TILE_W, bottom: H }, (ctx) => drawGroundTile(ctx, H));
  for (let x = 0; x < WORLD_WIDTH; x += GROUND_TILE_W) {
    scene.add.image(x, HORIZON_Y, WORLD_TEXTURE.ground).setOrigin(0, 0).setDepth(10);
  }
}

function drawGroundTile(ctx: Ctx, H: number): void {
  const W = GROUND_TILE_W;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, css(0x9fd46a));
  g.addColorStop(1, css(0x8cc95a));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = css(0x8bc65a);
  ctx.fillRect(0, 0, W, 12);
  // Soft lighter grass patches.
  for (let i = 0; i < 8; i++) {
    softDot(ctx, (i * 157) % W, 40 + ((i * 71) % 60), 90, 18, 0xb8e486, 0.5);
  }
  // The sandy path where the giraffes walk (y 880..1030 in the world).
  const top = 880 - HORIZON_Y;
  const bottom = 1030 - HORIZON_Y;
  ctx.fillStyle = css(0xe2c070);
  ctx.fillRect(0, top - 2, W, bottom - top + 6);
  const pg = ctx.createLinearGradient(0, top, 0, bottom);
  pg.addColorStop(0, css(0xf6e0a0));
  pg.addColorStop(1, css(0xeed08a));
  ctx.fillStyle = pg;
  ctx.fillRect(0, top + 2, W, bottom - top - 4);
  // Pebbles and footprints-ish dots.
  for (let x = 60, i = 0; x < W; x += 230, i++) {
    const y = top + 70 + (i % 3) * 18;
    outlined(ctx, ellipsePath(x, y, 15, 6), css(0xe6c876), 0xd4b060, 1.5);
    ctx.fillStyle = css(0xd9bb6c);
    ctx.fill(ellipsePath(x + 90, y - 30 + (i % 2) * 50, 5, 3));
  }
  // Grass tufts and little flowers (period: the tile width).
  for (let x = 40, i = 0; x < W; x += 150, i++) {
    const y = i % 2 === 0 ? 845 - HORIZON_Y + (i % 5) * 6 : 1052 - HORIZON_Y + (i % 3) * 6;
    tuft(ctx, x, y, 1);
    if (i % 3 === 0) {
      const colors = [0xff8fab, 0xffffff, 0xffd23f, 0xb59cff];
      flower(ctx, x + 40, y - 10, 6, colors[i % colors.length]!, 0xffb000);
    }
  }
}

function tuft(ctx: Ctx, x: number, y: number, s: number): void {
  const blades = new Path2D();
  for (const [dx, h, lean] of [
    [-12, 26, -8],
    [0, 36, 2],
    [12, 24, 9],
  ] as const) {
    blades.moveTo(x + (dx - 6) * s, y);
    blades.quadraticCurveTo(x + (dx + lean * 0.3) * s, y - h * 0.5 * s, x + (dx + lean) * s, y - h * s);
    blades.quadraticCurveTo(x + (dx + 2) * s, y - h * 0.4 * s, x + (dx + 6) * s, y);
    blades.closePath();
  }
  ctx.fillStyle = css(0x5ea83f);
  ctx.fill(blades);
}

// --- Places -------------------------------------------------------------------------------

/** Size of the food trees per place (height from the ground to the canopy, canopy width). */
const FOOD_TREE_SIZE = {
  savanna: { height: 460, width: 440 },
  playground: { height: 430, width: 400 },
} as const;

/** Each place's texture box, in world coordinates. */
function placeBox(place: Place): TexBox {
  const key = WORLD_TEXTURE.place(place.id);
  const x = place.x;
  switch (place.id) {
    case 'barn':
      return { key, left: x - 420, top: BASE_Y - 500, right: x + 300, bottom: BASE_Y + 20 };
    case 'savanna':
      return { key, left: x - 560, top: BASE_Y - 590, right: x + 560, bottom: BASE_Y + 30 };
    case 'pond':
      return { key, left: x - place.width / 2 - 40, top: BASE_Y - 140, right: x + place.width / 2 + 40, bottom: BASE_Y + 120 };
    case 'playground': {
      // Only the trees: the sandy patch is a small soft texture stretched (see drawWorld).
      const trees = (place.foodTrees ?? []).map((t) => t.x);
      return { key, left: Math.min(x, ...trees) - 240, top: BASE_Y - 520, right: Math.max(x, ...trees) + 240, bottom: BASE_Y + 30 };
    }
    case 'doctor':
      return { key, left: x - 260, top: BASE_Y - 440, right: x + 260, bottom: BASE_Y + 20 };
    case 'shed':
      return { key, left: x - 220, top: BASE_Y - 380, right: x + 220, bottom: BASE_Y + 20 };
  }
}

const DRAW_PLACE: Record<Place['id'], (ctx: Ctx, place: Place) => void> = {
  barn: drawBarn,
  savanna: drawSavanna,
  pond: drawPond,
  playground: drawPlayground,
  doctor: drawDoctor,
  shed: drawShed,
};

function groundShadow(ctx: Ctx, x: number, w: number): void {
  softDot(ctx, x, BASE_Y - 2, w / 2, 18, 0x3f6a2a, 0.35);
}

function acacia(ctx: Ctx, x: number, baseY: number, height: number, width: number, seed: number): void {
  groundShadow(ctx, x, width * 0.7);
  // Trunk forking into branches (outline first, then wood).
  const branches = (c: Ctx): void => {
    c.moveTo(x, baseY);
    c.quadraticCurveTo(x - 6, baseY - height * 0.35, x + 4, baseY - height * 0.55);
    c.moveTo(x + 2, baseY - height * 0.5);
    c.quadraticCurveTo(x - width * 0.12, baseY - height * 0.7, x - width * 0.24, baseY - height * 0.93);
    c.moveTo(x + 2, baseY - height * 0.52);
    c.quadraticCurveTo(x + width * 0.14, baseY - height * 0.7, x + width * 0.25, baseY - height * 0.92);
    c.moveTo(x + 2, baseY - height * 0.6);
    c.lineTo(x + 6, baseY - height * 0.95);
  };
  line(ctx, OUTLINE, 32, branches);
  line(ctx, 0x9a6438, 22, branches);
  line(ctx, 0xb47a48, 8, (c) => {
    c.moveTo(x - 4, baseY - 10);
    c.quadraticCurveTo(x - 8, baseY - height * 0.3, x - 2, baseY - height * 0.5);
  }, 0.8);
  // Flat umbrella canopy: puffs with one outline around them all.
  const cy = baseY - height;
  const canopy = new Path2D();
  const puffs: [number, number, number, number][] = [
    [0, 0, 0.5, 0.14],
    [-0.3, -0.03, 0.22, 0.13],
    [0.3, -0.02, 0.22, 0.13],
    [-0.12, -0.07, 0.24, 0.13],
    [0.14, -0.08, 0.24, 0.13],
    [0, -0.1, 0.2, 0.1],
  ];
  for (const [fx, fy, fw, fh] of puffs) ellipsePath(x + fx * width, cy + fy * height, fw * width, fh * height, 0, canopy);
  const g = ctx.createLinearGradient(0, cy - height * 0.22, 0, cy + height * 0.14);
  g.addColorStop(0, css(0x86cf5e));
  g.addColorStop(0.6, css(0x5fae43));
  g.addColorStop(1, css(0x4a9636));
  outlined(ctx, canopy, g, 0x2f6e22, LINE);
  clipped(ctx, canopy, () => {
    for (let i = 0; i < 6; i++) {
      const bx = x + (((i * 0.37 + seed * 0.11) % 1) - 0.5) * width * 0.8;
      const by = cy - height * (0.06 + ((i * 0.29) % 0.08));
      softDot(ctx, bx, by, width * 0.09, height * 0.035, 0xb6ec88, 0.7);
    }
    ctx.fillStyle = css(0x3f8a30, 0.5);
    ctx.fill(ellipsePath(x, cy + height * 0.12, width * 0.48, height * 0.05));
  });
}

function drawBarn(ctx: Ctx, place: Place): void {
  const x = place.x;
  const w = 460;
  const wallTop = BASE_Y - 270;
  groundShadow(ctx, x - 40, w + 260);
  // Hay bales on the left.
  for (const [bx, by, bw, bh] of [
    [x - w / 2 - 110, BASE_Y - 80, 120, 80],
    [x - w / 2 - 80, BASE_Y - 150, 100, 72],
  ] as const) {
    const bale = roundRectPath(bx, by, bw, bh, 16);
    outlined(ctx, bale, css(0xf2cc5a), 0xb8892c, 4);
    clipped(ctx, bale, () => {
      for (let i = 0; i < 9; i++) {
        line(ctx, 0xd9ad3e, 3, (c) => {
          c.moveTo(bx + 10 + i * (bw / 9), by + 8);
          c.lineTo(bx + 4 + i * (bw / 9), by + bh - 8);
        }, 0.7);
      }
      ctx.fillStyle = css(0xc0392b);
      ctx.fillRect(bx + bw * 0.3, by, 7, bh);
      ctx.fillRect(bx + bw * 0.65, by, 7, bh);
    });
  }
  // Roof (gambrel shape) with an overhang.
  const roof = polyPath([
    { x: x - w / 2 - 34, y: wallTop + 14 },
    { x: x - w / 2 + 34, y: wallTop - 120 },
    { x, y: wallTop - 194 },
    { x: x + w / 2 - 34, y: wallTop - 120 },
    { x: x + w / 2 + 34, y: wallTop + 14 },
  ]);
  const walls = roundRectPath(x - w / 2, wallTop - 4, w, BASE_Y - wallTop + 4, 6);
  const wg = ctx.createLinearGradient(0, wallTop, 0, BASE_Y);
  wg.addColorStop(0, css(0xe85a48));
  wg.addColorStop(1, css(0xcf4334));
  outlined(ctx, walls, wg, OUTLINE, LINE);
  clipped(ctx, walls, () => {
    for (let px = x - w / 2 + 38; px < x + w / 2; px += 38) {
      line(ctx, 0xb8362b, 3, (c) => {
        c.moveTo(px, wallTop);
        c.lineTo(px, BASE_Y);
      }, 0.6);
    }
  });
  outlined(ctx, roof, css(0x9c3b2e), OUTLINE, LINE);
  clipped(ctx, roof, () => {
    for (let ry = wallTop - 180; ry < wallTop + 20; ry += 24) {
      line(ctx, 0x7f2c22, 3, (c) => {
        c.moveTo(x - w, ry);
        c.lineTo(x + w, ry);
      }, 0.5);
    }
    softDot(ctx, x - 80, wallTop - 120, 120, 30, 0xffffff, 0.18);
  });
  // White trim along the roof edge.
  line(ctx, 0xffffff, 8, (c) => {
    c.moveTo(x - w / 2 - 26, wallTop + 8);
    c.lineTo(x - w / 2 + 38, wallTop - 112);
    c.lineTo(x, wallTop - 182);
    c.lineTo(x + w / 2 - 38, wallTop - 112);
    c.lineTo(x + w / 2 + 26, wallTop + 8);
  });
  // Hay loft window with hay.
  const loft = roundRectPath(x - 62, wallTop - 112, 124, 92, 10);
  outlined(ctx, loft, css(0x5a2a1e), OUTLINE, 4);
  clipped(ctx, loft, () => {
    const hay = new Path2D();
    for (let i = 0; i < 7; i++) ellipsePath(x - 54 + i * 18, wallTop - 40, 16, 22, 0, hay);
    ctx.fillStyle = css(0xf5d36b);
    ctx.fill(hay);
  });
  line(ctx, 0xffffff, 8, (c) => c.rect(x - 62, wallTop - 112, 124, 92));
  // Big door with a white X.
  const dw = 200;
  const dh = 200;
  const door = new Path2D();
  door.rect(x - dw / 2, BASE_Y - dh, dw, dh);
  outlined(ctx, door, css(0xb8362b), OUTLINE, 4);
  line(ctx, 0xffffff, 10, (c) => {
    c.rect(x - dw / 2 + 5, BASE_Y - dh + 5, dw - 10, dh - 10);
    c.moveTo(x - dw / 2 + 5, BASE_Y - dh + 5);
    c.lineTo(x + dw / 2 - 5, BASE_Y - 5);
    c.moveTo(x + dw / 2 - 5, BASE_Y - dh + 5);
    c.lineTo(x - dw / 2 + 5, BASE_Y - 5);
  });
  line(ctx, 0xffffff, 8, (c) => {
    c.moveTo(x, BASE_Y - dh);
    c.lineTo(x, BASE_Y);
  });
  // Moon sign above the door: this is where the giraffes sleep.
  const mx = x + w / 2 - 70;
  const my = wallTop + 62;
  outlined(ctx, ellipsePath(mx, my, 42, 42), css(0x2f3d7a), OUTLINE, 4);
  const moon = new Path2D();
  moon.arc(mx - 2, my, 26, Math.PI * 0.3, Math.PI * 1.7, false);
  moon.arc(mx + 10, my - 6, 22, Math.PI * 1.55, Math.PI * 0.45, true);
  moon.closePath();
  ctx.fillStyle = css(0xfff2a8);
  ctx.fill(moon);
  for (const [sx, sy] of [
    [mx + 18, my - 20],
    [mx + 24, my + 14],
  ] as const) {
    ctx.fillStyle = css(0xfff2a8);
    ctx.beginPath();
    ctx.arc(sx, sy, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // A little window on the left with a flower box.
  const win = roundRectPath(x - w / 2 + 36, wallTop + 34, 70, 60, 8);
  outlined(ctx, win, css(0xffe9a8), OUTLINE, 4);
  line(ctx, 0xffffff, 5, (c) => {
    c.moveTo(x - w / 2 + 71, wallTop + 34);
    c.lineTo(x - w / 2 + 71, wallTop + 94);
    c.moveTo(x - w / 2 + 36, wallTop + 64);
    c.lineTo(x - w / 2 + 106, wallTop + 64);
  });
  outlined(ctx, roundRectPath(x - w / 2 + 30, wallTop + 94, 82, 16, 5), css(0x9a6438), OUTLINE, 3);
  for (let i = 0; i < 4; i++) flower(ctx, x - w / 2 + 42 + i * 20, wallTop + 92, 6, [0xff8fab, 0xffd23f, 0xffffff, 0xb59cff][i]!);
}

function drawSavanna(ctx: Ctx, place: Place): void {
  // Tall golden grass.
  for (let x = place.x - place.width / 2, i = 0; x < place.x + place.width / 2; x += 30, i++) {
    const h = 50 + ((i * 37) % 40);
    const blade = new Path2D();
    blade.moveTo(x, BASE_Y + 12);
    blade.quadraticCurveTo(x + 10, BASE_Y + 12 - h * 0.6, x + 14 + (i % 3) * 4, BASE_Y + 12 - h);
    blade.quadraticCurveTo(x + 16, BASE_Y + 12 - h * 0.5, x + 26, BASE_Y + 12);
    blade.closePath();
    ctx.fillStyle = css(i % 2 ? 0xe8c75e : 0xdcb64c);
    ctx.fill(blade);
  }
  const size = FOOD_TREE_SIZE.savanna;
  acacia(ctx, place.x, BASE_Y - 20, 380, 360, 3);
  (place.foodTrees ?? []).forEach((tree, i) => acacia(ctx, tree.x, BASE_Y, size.height, size.width, i));
  // A few rocks.
  for (const [rx, ry, rw] of [
    [place.x - 140, BASE_Y + 8, 34],
    [place.x + 380, BASE_Y + 4, 26],
  ] as const) {
    outlined(ctx, smoothPath(blobPoints(rx, ry, rw, rw * 0.6, rx)), css(0xc9bba6), 0x8a7a66, 3);
    softDot(ctx, rx - rw * 0.3, ry - rw * 0.25, rw * 0.35, rw * 0.15, 0xffffff, 0.5);
  }
}

function drawPond(ctx: Ctx, place: Place): void {
  const x = place.x;
  const y = BASE_Y + 40;
  // Sandy rim, then water with a lighter middle and soft ripples.
  ctx.fillStyle = css(0xe9d48e);
  ctx.fill(ellipsePath(x, y + 6, place.width / 2 + 18, 76));
  const water = ellipsePath(x, y, place.width / 2, 65);
  const wg = ctx.createRadialGradient(x - 60, y - 20, 20, x, y, place.width / 2);
  wg.addColorStop(0, css(0x9ee0fa));
  wg.addColorStop(0.6, css(0x5fbdee));
  wg.addColorStop(1, css(0x3fa0dc));
  outlined(ctx, water, wg, 0x2f86bf, 4);
  clipped(ctx, water, () => {
    for (const [rx, ry, rw] of [
      [x + 140, y - 20, 50],
      [x - 180, y + 18, 40],
      [x - 20, y + 30, 60],
    ] as const) {
      line(ctx, 0xffffff, 4, (c) => c.ellipse(rx, ry, rw, rw * 0.16, 0, Math.PI * 1.1, Math.PI * 1.9), 0.7);
    }
  });
  // Lily pads with a flower.
  for (const [lx, ly, lw] of [
    [x + 220, y + 20, 38],
    [x - 250, y - 10, 32],
    [x + 270, y - 22, 24],
  ] as const) {
    const pad = new Path2D();
    pad.ellipse(lx, ly, lw, lw * 0.38, 0, 0.25, Math.PI * 2 - 0.05);
    pad.lineTo(lx, ly);
    pad.closePath();
    outlined(ctx, pad, css(0x6cc04e), 0x3f8a30, 2.5);
  }
  flower(ctx, x + 226, y + 12, 8, 0xff9ec0, 0xffd23f, 0xd9668e);
  // Reeds (cattails) and stones at the edges.
  for (const rx of [x - place.width / 2 + 20, x - place.width / 2 + 50, x + place.width / 2 - 40, x + place.width / 2 - 14]) {
    line(ctx, 0x4f8f3a, 6, (c) => {
      c.moveTo(rx, y + 10);
      c.quadraticCurveTo(rx + 8, y - 60, rx + 6, y - 120);
    });
    outlined(ctx, roundRectPath(rx - 3, y - 128, 16, 46, 8), css(0x8a5a32), OUTLINE, 2.5);
  }
  for (const [sx, sy, sw] of [
    [x - place.width / 2 + 90, y + 60, 26],
    [x + place.width / 2 - 100, y + 64, 22],
  ] as const) {
    outlined(ctx, smoothPath(blobPoints(sx, sy, sw, sw * 0.6, sx)), css(0xd2c6b4), 0x8a7a66, 3);
  }
}

function drawPlayground(ctx: Ctx, place: Place): void {
  // The slide, swings, trampoline, merry-go-round and ball are interactive: they are drawn by
  // src/scenes/activities/Playground.ts (art in src/entities/playgroundArt.ts). The sandy patch
  // under them is drawn by drawWorld. Here: trees next to the playground (a food source too).
  const size = FOOD_TREE_SIZE.playground;
  (place.foodTrees ?? []).forEach((tree, i) => acacia(ctx, tree.x, BASE_Y, size.height, size.width, i + 5));
}

function drawDoctor(ctx: Ctx, place: Place): void {
  const x = place.x;
  const w = 380;
  const wallTop = BASE_Y - 250;
  groundShadow(ctx, x, w + 80);
  const walls = roundRectPath(x - w / 2, wallTop - 4, w, BASE_Y - wallTop + 4, 8);
  const wg = ctx.createLinearGradient(0, wallTop, 0, BASE_Y);
  wg.addColorStop(0, '#ffffff');
  wg.addColorStop(1, css(0xeef6f8));
  outlined(ctx, walls, wg, OUTLINE, LINE);
  const roof = new Path2D();
  roof.moveTo(x - w / 2 - 34, wallTop + 10);
  roof.quadraticCurveTo(x - w / 2 - 20, wallTop - 4, x - w / 2 + 20, wallTop - 30);
  roof.lineTo(x - 16, wallTop - 150);
  roof.quadraticCurveTo(x, wallTop - 160, x + 16, wallTop - 150);
  roof.lineTo(x + w / 2 - 20, wallTop - 30);
  roof.quadraticCurveTo(x + w / 2 + 20, wallTop - 4, x + w / 2 + 34, wallTop + 10);
  roof.closePath();
  outlined(ctx, roof, css(0x8fd3f4), OUTLINE, LINE);
  clipped(ctx, roof, () => {
    for (let ry = wallTop - 140; ry < wallTop + 20; ry += 22) {
      line(ctx, 0x6fbde6, 3, (c) => {
        c.moveTo(x - w, ry);
        c.lineTo(x + w, ry);
      }, 0.7);
    }
  });
  // The big red plus in a white circle (on the roof).
  const py = wallTop - 66;
  outlined(ctx, ellipsePath(x, py, 64, 64), '#ffffff', OUTLINE, 4);
  const plus = new Path2D();
  roundRectPath(x - 18, py - 46, 36, 92, 10, plus);
  roundRectPath(x - 46, py - 18, 92, 36, 10, plus);
  outlined(ctx, plus, css(0xe63946), 0xa8242f, 3);
  softDot(ctx, x - 10, py - 26, 10, 6, 0xffffff, 0.5);
  // Door and windows with curtains.
  const door = roundRectPath(x - 52, BASE_Y - 152, 104, 152, 50);
  outlined(ctx, door, css(0x6fb6e8), OUTLINE, 4);
  outlined(ctx, ellipsePath(x + 32, BASE_Y - 70, 7, 7), css(0xffd23f), OUTLINE, 2);
  const small = new Path2D();
  roundRectPath(x - 6, BASE_Y - 128, 12, 36, 3, small);
  roundRectPath(x - 18, BASE_Y - 116, 36, 12, 3, small);
  ctx.fillStyle = '#ffffff';
  ctx.fill(small);
  for (const wx of [x - w / 2 + 30, x + w / 2 - 110]) {
    const win = roundRectPath(wx, wallTop + 46, 80, 72, 12);
    outlined(ctx, win, css(0xbfe8ff), OUTLINE, 4);
    clipped(ctx, win, () => {
      ctx.fillStyle = css(0xffc9d6);
      ctx.fill(ellipsePath(wx + 6, wallTop + 46, 22, 70));
      ctx.fill(ellipsePath(wx + 74, wallTop + 46, 22, 70));
      softDot(ctx, wx + 40, wallTop + 70, 16, 10, 0xffffff, 0.7);
    });
  }
  // A heart sign by the door.
  outlined(ctx, heartPath(x + w / 2 - 70, BASE_Y - 80, 40), css(0xff9ec0), 0xd9668e, 3);
}

function drawShed(ctx: Ctx, place: Place): void {
  const x = place.x;
  const w = 300;
  const wallTop = BASE_Y - 220;
  groundShadow(ctx, x, w + 60);
  const walls = roundRectPath(x - w / 2, wallTop - 4, w, BASE_Y - wallTop + 4, 8);
  outlined(ctx, walls, css(0xffb3cf), OUTLINE, LINE);
  clipped(ctx, walls, () => {
    // Wallpaper dots.
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 9; c++) {
        ctx.beginPath();
        ctx.arc(x - w / 2 + 16 + c * 34 + (r % 2) * 17, wallTop + 16 + r * 36, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
  const roof = new Path2D();
  roof.moveTo(x - w / 2 - 30, wallTop + 10);
  roof.quadraticCurveTo(x - w / 2 - 10, wallTop - 10, x - 14, wallTop - 118);
  roof.quadraticCurveTo(x, wallTop - 128, x + 14, wallTop - 118);
  roof.quadraticCurveTo(x + w / 2 + 10, wallTop - 10, x + w / 2 + 30, wallTop + 10);
  roof.closePath();
  outlined(ctx, roof, css(0xb05cd6), OUTLINE, LINE);
  // Scalloped trim under the roof.
  for (let i = 0; i < 11; i++) {
    const sx = x - w / 2 - 10 + i * 32;
    outlined(ctx, ellipsePath(sx, wallTop + 10, 15, 11), css(0xd99af0), OUTLINE, 2.5);
  }
  // Door with a heart window.
  const door = roundRectPath(x - 55, BASE_Y - 150, 110, 150, 14);
  outlined(ctx, door, css(0xff7fae), OUTLINE, 4);
  outlined(ctx, heartPath(x, BASE_Y - 108, 40), css(0xffe9f2), OUTLINE, 3);
  outlined(ctx, ellipsePath(x + 34, BASE_Y - 70, 7, 7), css(0xffd23f), OUTLINE, 2);
  // A big bow on the roof: this is where the clothes are.
  const by = wallTop - 58;
  const bow = new Path2D();
  for (const side of [-1, 1]) {
    bow.moveTo(x, by);
    bow.bezierCurveTo(x + side * 30, by - 46, x + side * 76, by - 34, x + side * 66, by);
    bow.bezierCurveTo(x + side * 76, by + 34, x + side * 30, by + 44, x, by);
  }
  outlined(ctx, bow, css(0xff3d7f), 0xa8244f, 4);
  outlined(ctx, ellipsePath(x, by, 16, 18), css(0xff6f9f), 0xa8244f, 4);
  softDot(ctx, x - 40, by - 14, 14, 6, 0xffffff, 0.6);
  // Hanger sign on the wall (no words: a picture).
  const hx = x - w / 2 + 75;
  const hy = wallTop + 66;
  outlined(ctx, roundRectPath(hx - 56, hy - 40, 112, 80, 14), '#ffffff', OUTLINE, 3);
  line(ctx, 0x8a5a32, 5, (c) => {
    c.moveTo(hx, hy - 12);
    c.lineTo(hx + 34, hy + 18);
    c.lineTo(hx - 34, hy + 18);
    c.closePath();
    c.moveTo(hx, hy - 12);
    c.arc(hx + 2, hy - 20, 8, Math.PI * 0.6, Math.PI * 2.1);
  });
  // A window with a dress in it.
  const wx = x + w / 2 - 80;
  const wy = wallTop + 34;
  const win = roundRectPath(wx - 40, wy, 80, 80, 12);
  outlined(ctx, win, css(0xfff2f8), OUTLINE, 4);
  const dress = new Path2D();
  dress.moveTo(wx - 12, wy + 18);
  dress.lineTo(wx + 12, wy + 18);
  dress.lineTo(wx + 26, wy + 68);
  dress.lineTo(wx - 26, wy + 68);
  dress.closePath();
  outlined(ctx, dress, css(0xff8fc0), 0xb23a66, 2.5);
}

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
