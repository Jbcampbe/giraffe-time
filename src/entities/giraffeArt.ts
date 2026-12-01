/**
 * Giraffe art (M9: the final cute look, still generated in code). Every part is drawn once with
 * the canvas API (canvasArt.ts) and baked into a texture whose key and box come from the rig
 * (giraffeRig.ts). If a texture with the same key was already loaded (hand-made art), it is left
 * alone.
 *
 * Look: a warm outline around every shape, a lighter belly and muzzle, darker far legs, organic
 * spots (artGeometry.ts) clipped to the body, a fuzzy mane and fuzzy ossicone tips, big shiny eyes
 * with two catchlights (mommy has long lashes), soft blush, small smile. The baby's head is huge
 * next to her body (see BABY_DIMS).
 *
 * `bake()` (Phaser Graphics → texture) stays for the other art modules.
 */
import type Phaser from 'phaser';
import { blobPoints, layoutSpots, type Pt } from './artGeometry';
import {
  bakeCanvas,
  clipped,
  css,
  ellipsePath,
  heartPath,
  line,
  mix,
  outlined,
  smoothPath,
  softDot,
  type Ctx,
} from './canvasArt';
import {
  EXPRESSIONS,
  GIRAFFE_RIGS,
  SHARED_TEXTURES,
  type Expression,
  type GiraffeDims,
  type GiraffeVariant,
  type PartSpec,
} from './giraffeRig';

export interface GiraffePalette {
  coat: number;
  coatLight: number;
  coatFar: number;
  belly: number;
  spot: number;
  spotLight: number;
  outline: number;
  hoof: number;
  muzzle: number;
  mane: number;
  tip: number;
}

export const GIRAFFE_PALETTES: Record<GiraffeVariant, GiraffePalette> = {
  mommy: {
    coat: 0xffc64a,
    coatLight: 0xffdd7e,
    coatFar: 0xf0ac38,
    belly: 0xfff0c6,
    spot: 0xe3843a,
    spotLight: 0xef9c4e,
    outline: 0x7a4626,
    hoof: 0x7a4a2c,
    muzzle: 0xfff0cf,
    mane: 0xc9713a,
    tip: 0x8a5232,
  },
  baby: {
    coat: 0xffd365,
    coatLight: 0xffe596,
    coatFar: 0xf5bb4c,
    belly: 0xfff4d6,
    spot: 0xf29c4f,
    spotLight: 0xf8b468,
    outline: 0x7a4626,
    hoof: 0x82502e,
    muzzle: 0xfff5dd,
    mane: 0xd8864a,
    tip: 0x96603a,
  },
};

const EYE_DARK = 0x2a1810;
const EYE_IRIS = 0x6e4326;
const BLUSH = 0xff7f9e;
const MOUTH_IN = 0xa8394f;
const TONGUE = 0xff8fa6;
/** Outline width of every giraffe part (the clothes and props use the same warm brown). */
export const GIRAFFE_LINE = 5;
const LINE = GIRAFFE_LINE;

type Box = Pick<PartSpec, 'key' | 'left' | 'top' | 'right' | 'bottom'>;

/** Draws `draw` around the box's pivot (0, 0) and bakes it into a texture, unless it exists. */
export function bake(scene: Phaser.Scene, spec: Box, draw: (g: Phaser.GameObjects.Graphics) => void): void {
  if (scene.textures.exists(spec.key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.translateCanvas(-spec.left, -spec.top);
  draw(g);
  g.generateTexture(spec.key, Math.ceil(spec.right - spec.left), Math.ceil(spec.bottom - spec.top));
  g.destroy();
}

/** Puts an image for a part at its anchor, with the origin on the part's pivot. */
export function partImage(scene: Phaser.Scene, spec: PartSpec, key = spec.key): Phaser.GameObjects.Image {
  const w = Math.ceil(spec.right - spec.left);
  const h = Math.ceil(spec.bottom - spec.top);
  return scene.add.image(spec.x, spec.y, key).setOrigin(-spec.left / w, -spec.top / h);
}

// --- Spots --------------------------------------------------------------------------

/** One organic spot with a soft lighter middle. */
function spot(ctx: Ctx, x: number, y: number, rx: number, ry: number, angle: number, seed: number, p: GiraffePalette): void {
  ctx.fillStyle = css(p.spot);
  ctx.fill(smoothPath(blobPoints(x, y, rx, ry, seed, { points: 7, wobble: 0.2, angle })));
  ctx.fillStyle = css(p.spotLight, 0.55);
  ctx.fill(smoothPath(blobPoints(x - rx * 0.12, y - ry * 0.16, rx * 0.55, ry * 0.5, seed + 7, { points: 6, wobble: 0.18, angle })));
}

// --- Body (legs, tail, torso) -----------------------------------------------------

function legPath(x: number, top: number, d: GiraffeDims): { leg: Path2D; hoof: Path2D; hoofTop: number } {
  const lw = d.legWidth;
  const hoofH = lw * 0.62;
  const ankle = -hoofH + 2;
  const knee = -d.legHeight * 0.44;
  const kh = lw * 0.5;
  const wt = lw * 0.55;
  const wk = lw * 0.5;
  const wa = lw * 0.4;
  const leg = new Path2D();
  leg.moveTo(x - wt, top);
  leg.lineTo(x - wk, knee - kh);
  leg.quadraticCurveTo(x - wk - lw * 0.12, knee, x - wk + 1, knee + kh);
  leg.lineTo(x - wa, ankle);
  leg.lineTo(x + wa, ankle);
  leg.lineTo(x + wk - 1, knee + kh);
  leg.quadraticCurveTo(x + wk + lw * 0.12, knee, x + wk, knee - kh);
  leg.lineTo(x + wt, top);
  leg.closePath();
  const hw = wa + 4;
  const hoof = new Path2D();
  hoof.moveTo(x - hw + 2, -hoofH);
  hoof.lineTo(x + hw - 2, -hoofH);
  hoof.quadraticCurveTo(x + hw + 2, -hoofH * 0.4, x + hw, -3);
  hoof.quadraticCurveTo(x + hw, 0, x + hw - 4, 0);
  hoof.lineTo(x - hw + 4, 0);
  hoof.quadraticCurveTo(x - hw, 0, x - hw, -3);
  hoof.quadraticCurveTo(x - hw - 2, -hoofH * 0.4, x - hw + 2, -hoofH);
  hoof.closePath();
  return { leg, hoof, hoofTop: -hoofH };
}

function drawLeg(ctx: Ctx, d: GiraffeDims, p: GiraffePalette, x: number, top: number, near: boolean, seed: number): void {
  const { leg, hoof, hoofTop } = legPath(x, top, d);
  const both = new Path2D(leg);
  both.addPath(hoof);
  const base = near ? p.coat : p.coatFar;
  const g = ctx.createLinearGradient(x - d.legWidth / 2, 0, x + d.legWidth / 2, 0);
  g.addColorStop(0, css(mix(base, near ? p.coatLight : p.coat, 0.5)));
  g.addColorStop(1, css(base));
  outlined(ctx, both, g, p.outline, LINE);
  clipped(ctx, leg, () => {
    // One soft spot high on the leg.
    const sp = near ? p.spot : mix(p.spot, p.coatFar, 0.3);
    ctx.fillStyle = css(sp);
    ctx.fill(smoothPath(blobPoints(x + d.legWidth * 0.08, top + d.legWidth * 1.3, d.legWidth * 0.34, d.legWidth * 0.3, seed)));
  });
  ctx.fillStyle = css(p.hoof);
  ctx.fill(hoof);
  softDot(ctx, x - d.legWidth * 0.2, hoofTop * 0.55, d.legWidth * 0.12, -hoofTop * 0.25, 0xffffff, 0.35);
  line(ctx, p.outline, LINE * 0.8, (c) => {
    c.moveTo(x - d.legWidth * 0.4, hoofTop + 1);
    c.lineTo(x + d.legWidth * 0.4, hoofTop + 1);
  });
}

/** The torso's ellipses (cx, cy, rx, ry, rotation), in root coordinates. */
function torsoEllipses(d: GiraffeDims): [number, number, number, number, number][] {
  const bw = d.bodyWidth;
  const bh = d.bodyHeight;
  return [
    [0, d.bodyY, bw / 2, bh / 2, 0],
    [bw * 0.28, d.bodyY - bh * 0.08, bw * 0.25, bh * 0.42, -0.25],
    [-bw * 0.27, d.bodyY - bh * 0.03, bw * 0.25, bh * 0.46, 0.1],
  ];
}

/** Where the middle of the neck comes out of the torso (root coordinates): a collar goes here. */
export function neckExitPoint(d: GiraffeDims): { x: number; y: number } {
  const inside = (x: number, y: number): boolean =>
    torsoEllipses(d).some(([cx, cy, rx, ry, rot]) => {
      const c = Math.cos(-rot);
      const s = Math.sin(-rot);
      const lx = (x - cx) * c - (y - cy) * s;
      const ly = (x - cx) * s + (y - cy) * c;
      return (lx / rx) ** 2 + (ly / ry) ** 2 <= 1;
    });
  const dx = d.neckTop.x - d.neckBase.x;
  const dy = d.neckTop.y - d.neckBase.y;
  let t = 0;
  while (t < 1 && inside(d.neckBase.x + dx * t, d.neckBase.y + dy * t)) t += 0.01;
  return { x: d.neckBase.x + dx * t, y: d.neckBase.y + dy * t };
}

/**
 * The torso: a body, a chest rising toward the neck and a round rump. With `withNeck`, the root of
 * the neck is part of the shape too, so one outline goes around both.
 */
export function torsoPath(d: GiraffeDims, withNeck: boolean): Path2D {
  const all = new Path2D();
  for (const [cx, cy, rx, ry, rot] of torsoEllipses(d)) ellipsePath(cx, cy, rx, ry, rot, all);
  if (withNeck) all.addPath(neckPath(d), new DOMMatrix().translate(d.neckBase.x, d.neckBase.y));
  return all;
}

function drawTail(ctx: Ctx, d: GiraffeDims, p: GiraffePalette): void {
  const bw = d.bodyWidth;
  const bh = d.bodyHeight;
  const x0 = -bw / 2 + 12;
  const y0 = d.bodyY - bh * 0.22;
  const x1 = -bw / 2 - bw * 0.12;
  const y1 = d.bodyY + bh * 0.55;
  const w = Math.max(6, d.legWidth * 0.26);
  const curve = (c: Ctx): void => {
    c.moveTo(x0, y0);
    c.bezierCurveTo(x0 - bw * 0.16, y0 - bh * 0.05, x1 - bw * 0.04, y1 - bh * 0.5, x1, y1);
  };
  line(ctx, p.outline, w + LINE * 2, curve);
  line(ctx, p.coat, w, curve);
  // The tuft: a fuzzy teardrop.
  const tuft = new Path2D();
  const tw = d.legWidth * 0.32;
  const th = d.legWidth * 0.8;
  for (const [fx, fy, fr] of [
    [0, 0.25, 1],
    [-0.45, 0.5, 0.6],
    [0.45, 0.5, 0.6],
    [0, 0.75, 0.7],
  ] as const) {
    ellipsePath(x1 + fx * tw, y1 + fy * th, tw * fr, tw * fr * 1.1, 0, tuft);
  }
  outlined(ctx, tuft, css(p.mane), p.outline, LINE * 0.8);
  softDot(ctx, x1 - tw * 0.3, y1 + th * 0.3, tw * 0.4, tw * 0.4, 0xffffff, 0.25);
}

function drawBody(ctx: Ctx, d: GiraffeDims, p: GiraffePalette, variant: GiraffeVariant): void {
  const top = d.bodyY + d.bodyHeight * 0.1;
  drawLeg(ctx, d, p, d.legXs[0], top, false, 11);
  drawLeg(ctx, d, p, d.legXs[2], top, false, 12);
  drawTail(ctx, d, p);
  drawLeg(ctx, d, p, d.legXs[1], top, true, 13);
  drawLeg(ctx, d, p, d.legXs[3], top, true, 14);

  const bw = d.bodyWidth;
  const bh = d.bodyHeight;
  const all = torsoPath(d, true);
  const fill = ctx.createLinearGradient(0, d.bodyY - bh / 2, 0, d.bodyY + bh / 2);
  fill.addColorStop(0, css(p.coat));
  fill.addColorStop(0.5, css(p.coat));
  fill.addColorStop(1, css(mix(p.coat, p.coatFar, 0.6)));
  outlined(ctx, all, fill, p.outline, LINE);
  clipped(ctx, all, () => {
    // Lighter belly.
    softDot(ctx, bw * 0.04, d.bodyY + bh * 0.44, bw * 0.42, bh * 0.3, p.belly, 0.95);
    const spots = layoutSpots(bw * 0.47, bh * 0.36, variant === 'baby' ? 9 : 12, variant === 'baby' ? 2024 : 77, {
      minR: bw * 0.045,
      maxR: bw * 0.09,
      gap: bw * 0.022,
      margin: -bw * 0.02,
      avoid: [{ x: d.neckBase.x, y: d.neckBase.y - d.bodyY, r: d.neckWidth * 0.55 }],
    });
    for (const s of spots) spot(ctx, s.x, d.bodyY - bh * 0.08 + s.y, s.r, s.r * s.aspect, s.angle, s.seed, p);
    // A soft shine along the back.
    softDot(ctx, -bw * 0.08, d.bodyY - bh * 0.36, bw * 0.3, bh * 0.1, 0xffffff, 0.3);
  });
}

// --- Neck ---------------------------------------------------------------------------

/** The neck's frame in neck coordinates (the base at 0, 0): axis, front normal, widths. */
function neckFrame(d: GiraffeDims): {
  dx: number;
  dy: number;
  len: number;
  ux: number;
  uy: number;
  nx: number;
  ny: number;
  wb: number;
  wt: number;
  at: (t: number, side: number) => Pt;
} {
  const dx = d.neckTop.x - d.neckBase.x;
  const dy = d.neckTop.y - d.neckBase.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy; // the front side
  const ny = ux;
  const wb = d.neckWidth / 2;
  const wt = (d.neckWidth * 0.8) / 2;
  const at = (t: number, side: number): Pt => {
    const w = wb + (wt - wb) * t;
    return { x: dx * t + nx * w * side, y: dy * t + ny * w * side };
  };
  return { dx, dy, len, ux, uy, nx, ny, wb, wt, at };
}

/** The neck's shape in neck coordinates, reaching 30 px below the base (into the chest). */
function neckPath(d: GiraffeDims): Path2D {
  const { dx, dy, ux, uy, nx, ny, wb, wt, at } = neckFrame(d);
  const neck = new Path2D();
  const b0 = at(0, -1);
  const t0 = at(1, -1);
  const t1 = at(1, 1);
  const b1 = at(0, 1);
  const mid = (a: Pt, b: Pt, bend: number): Pt => ({ x: (a.x + b.x) / 2 + nx * bend, y: (a.y + b.y) / 2 + ny * bend });
  neck.moveTo(b0.x - ux * 30, b0.y - uy * 30);
  neck.lineTo(b0.x, b0.y);
  const cb = mid(b0, t0, -2);
  neck.quadraticCurveTo(cb.x, cb.y, t0.x, t0.y);
  neck.arc(dx, dy, wt, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
  const cf = mid(t1, b1, -wb * 0.18); // a gentle curve in the throat
  neck.quadraticCurveTo(cf.x, cf.y, b1.x, b1.y);
  neck.lineTo(b1.x - ux * 30, b1.y - uy * 30);
  neck.closePath();
  return neck;
}

function drawNeck(ctx: Ctx, d: GiraffeDims, p: GiraffePalette): void {
  const { dx, dy, len, ux, uy, nx, ny, wb, wt, at } = neckFrame(d);

  // The mane: a fuzzy strip along the back edge, behind the neck.
  const mane = new Path2D();
  const r = Math.max(7, d.neckWidth * 0.17);
  const count = Math.round((len * 1.02) / (r * 1.2));
  for (let i = 0; i <= count; i++) {
    const t = -0.04 + (i / count) * 1.08;
    const w = wb + (wt - wb) * Math.min(1, t);
    ellipsePath(dx * t - nx * (w + r * 0.15), dy * t - ny * (w + r * 0.15), r, r, 0, mane);
  }
  outlined(ctx, mane, css(p.mane), p.outline, LINE * 0.8);

  const neck = neckPath(d);
  const g = ctx.createLinearGradient(-nx * wb, -ny * wb, nx * wb, ny * wb);
  g.addColorStop(0, css(mix(p.coat, p.coatFar, 0.35)));
  g.addColorStop(0.4, css(p.coat));
  g.addColorStop(1, css(p.coat));
  outlined(ctx, neck, g, p.outline, LINE);
  clipped(ctx, neck, () => {
    const spots: [number, number, number][] = d.neckWidth > 50
      ? [
          [0.34, -0.42, 0.28],
          [0.5, 0.42, 0.25],
          [0.67, -0.3, 0.28],
          [0.84, 0.4, 0.22],
        ]
      : [
          [0.42, -0.4, 0.3],
          [0.72, 0.4, 0.27],
        ];
    spots.forEach(([t, side, fr], i) => {
      const c = at(t, side);
      const rr = d.neckWidth * fr;
      spot(ctx, c.x, c.y, rr, rr * 0.78, Math.atan2(uy, ux), 300 + i * 17, p);
    });
    // Soft throat (lighter front).
    const f0 = at(0.3, 0.75);
    const f1 = at(0.95, 0.75);
    line(ctx, p.belly, wb * 0.35, (c) => {
      c.moveTo(f0.x, f0.y);
      c.lineTo(f1.x, f1.y);
    }, 0.45);
  });

  // Where the neck enters the torso it stops: the body texture draws the neck's root as part of the
  // torso's outline (torsoPath), so the neck's sides flow into the back and chest.
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.translate(-d.neckBase.x, -d.neckBase.y);
  ctx.fill(torsoPath(d, false));
  ctx.restore();
}

// --- Head -------------------------------------------------------------------------

function headShapes(d: GiraffeDims): { cranium: Path2D; muzzle: Path2D; all: Path2D } {
  const hw = d.headWidth / 2;
  const hh = d.headHeight / 2;
  const cranium = ellipsePath(0, -hh * 0.1, hw, hh * 0.9);
  const muzzle = ellipsePath(0, hh * 0.5, hw * 0.74, hh * 0.47);
  const all = new Path2D(cranium);
  all.addPath(muzzle);
  return { cranium, muzzle, all };
}

function drawOssicone(ctx: Ctx, d: GiraffeDims, p: GiraffePalette, side: -1 | 1): void {
  const hw = d.headWidth / 2;
  const hh = d.headHeight / 2;
  const w = Math.max(14, d.hornHeight * 0.42);
  const bx = side * hw * 0.34;
  const by = -hh * 0.62;
  const tx = bx + side * d.hornHeight * 0.22;
  const ty = -hh * 0.72 - d.hornHeight;
  const stalk = new Path2D();
  stalk.moveTo(bx - w * 0.62, by + 10);
  stalk.quadraticCurveTo((bx + tx) / 2 - w * 0.45, (by + ty) / 2, tx - w * 0.36, ty);
  stalk.lineTo(tx + w * 0.36, ty);
  stalk.quadraticCurveTo((bx + tx) / 2 + w * 0.45, (by + ty) / 2, bx + w * 0.62, by + 10);
  stalk.closePath();
  outlined(ctx, stalk, css(p.coat), p.outline, LINE);
  // A fuzzy round tip.
  const tip = new Path2D();
  const tr = w * 0.62;
  ellipsePath(tx, ty, tr, tr * 0.92, 0, tip);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    ellipsePath(tx + Math.cos(a) * tr * 0.72, ty + Math.sin(a) * tr * 0.65, tr * 0.42, tr * 0.42, 0, tip);
  }
  outlined(ctx, tip, css(p.tip), p.outline, LINE * 0.8);
  softDot(ctx, tx - tr * 0.3, ty - tr * 0.3, tr * 0.38, tr * 0.32, 0xffffff, 0.45);
}

function drawHead(ctx: Ctx, d: GiraffeDims, p: GiraffePalette, variant: GiraffeVariant): void {
  const hw = d.headWidth / 2;
  const hh = d.headHeight / 2;
  drawOssicone(ctx, d, p, -1);
  drawOssicone(ctx, d, p, 1);

  const { cranium, muzzle, all } = headShapes(d);
  const g = ctx.createRadialGradient(-hw * 0.3, -hh * 0.55, hw * 0.1, 0, -hh * 0.1, hw * 1.1);
  g.addColorStop(0, css(p.coatLight));
  g.addColorStop(0.6, css(p.coat));
  g.addColorStop(1, css(mix(p.coat, p.coatFar, 0.55)));
  outlined(ctx, all, g, p.outline, LINE);
  clipped(ctx, cranium, () => {
    // Forehead spots.
    const spots: [number, number, number, number][] =
      variant === 'baby'
        ? [
            [-0.08, -0.76, 0.15, 0.09],
            [0.52, -0.6, 0.08, 0.06],
          ]
        : [
            [-0.1, -0.74, 0.16, 0.1],
            [0.5, -0.6, 0.1, 0.07],
            [-0.58, -0.5, 0.08, 0.06],
          ];
    spots.forEach(([fx, fy, fw, fh], i) => spot(ctx, fx * hw, fy * hh, fw * d.headWidth, fh * d.headHeight, 0, 900 + i * 31, p));
  });
  // Muzzle: lighter, with a soft shine.
  ctx.fillStyle = css(p.muzzle);
  ctx.fill(muzzle);
  clipped(ctx, muzzle, () => softDot(ctx, -hw * 0.2, hh * 0.3, hw * 0.4, hh * 0.18, 0xffffff, 0.5));
  // Nostrils.
  for (const s of [-1, 1]) {
    ctx.fillStyle = css(p.outline, 0.75);
    ctx.fill(ellipsePath(s * hw * 0.2, hh * 0.3, hw * 0.055, hh * 0.04, s * 0.5));
  }
  // A little tuft of hair between the ossicones.
  const tuft = new Path2D();
  for (const [fx, fy, fr] of [
    [-0.14, -0.93, 0.1],
    [0.02, -0.99, 0.11],
    [0.17, -0.92, 0.09],
  ] as const) {
    ellipsePath(fx * hw, fy * hh, fr * hw, fr * hw * 0.9, 0, tuft);
  }
  outlined(ctx, tuft, css(p.mane), p.outline, LINE * 0.7);
  // Soft rosy cheeks with a tiny shine.
  for (const s of [-1, 1]) {
    softDot(ctx, s * hw * 0.64, hh * 0.2, hw * 0.24, hh * 0.15, BLUSH, 0.85);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.arc(s * hw * 0.62 - hw * 0.06, hh * 0.15, Math.max(2, hw * 0.03), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawEar(ctx: Ctx, d: GiraffeDims, p: GiraffePalette, side: -1 | 1): void {
  const ew = d.earWidth - 2;
  const eh = d.earHeight;
  const leaf = (sx: number, sy: number, ox: number): Path2D => {
    const path = new Path2D();
    const X = (x: number): number => side * (ox + x * sx);
    path.moveTo(X(0), -eh * 0.3 * sy);
    path.bezierCurveTo(X(ew * 0.35), -eh * 0.62 * sy, X(ew * 0.8), -eh * 0.42 * sy, X(ew), -eh * 0.04);
    path.bezierCurveTo(X(ew * 0.8), eh * 0.42 * sy, X(ew * 0.3), eh * 0.52 * sy, X(0), eh * 0.3 * sy);
    path.closePath();
    return path;
  };
  outlined(ctx, leaf(1, 1, 0), css(p.coat), p.outline, LINE);
  ctx.fillStyle = css(0xffa3b8);
  ctx.fill(leaf(0.62, 0.55, ew * 0.18));
  softDot(ctx, side * ew * 0.42, -eh * 0.08, ew * 0.18, eh * 0.12, 0xffffff, 0.35);
}

function drawEyes(ctx: Ctx, d: GiraffeDims, open: boolean, variant: GiraffeVariant): void {
  const ew = d.eyeWidth;
  const eh = d.eyeHeight;
  for (const s of [-1, 1] as const) {
    const x = s * d.eyeSpacing;
    if (open) {
      const eye = ellipsePath(x, 0, ew / 2, eh / 2);
      const g = ctx.createRadialGradient(x, eh * 0.28, 0, x, eh * 0.1, eh * 0.55);
      g.addColorStop(0, css(EYE_IRIS));
      g.addColorStop(0.55, css(mix(EYE_IRIS, EYE_DARK, 0.6)));
      g.addColorStop(1, css(EYE_DARK));
      ctx.fillStyle = g;
      ctx.fill(eye);
      // Two catchlights (the same light in both eyes) and a tiny sparkle.
      ctx.fillStyle = '#ffffff';
      ctx.fill(ellipsePath(x + ew * 0.14, -eh * 0.17, ew * 0.24, eh * 0.2, -0.3));
      ctx.fill(ellipsePath(x - ew * 0.16, eh * 0.22, ew * 0.11, ew * 0.11));
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fill(ellipsePath(x + ew * 0.2, eh * 0.2, ew * 0.05, ew * 0.05));
      if (variant === 'mommy') {
        // Long curly lashes on the outer top, and a soft lid line.
        line(ctx, EYE_DARK, 3.5, (c) => c.ellipse(x, 0, ew / 2 + 1, eh / 2 + 1, 0, Math.PI * 1.15, Math.PI * 1.85));
        for (const [a, l] of [
          [-0.15, 1],
          [0.25, 0.9],
          [0.6, 0.75],
        ] as const) {
          const bx = x + s * Math.cos(-Math.PI / 2 + a + 0.6) * ew * 0.5;
          const by = Math.sin(-Math.PI / 2 + a + 0.6) * eh * 0.5;
          line(ctx, EYE_DARK, 3.5, (c) => {
            c.moveTo(bx, by);
            c.quadraticCurveTo(bx + s * 6 * l, by - 4 * l, bx + s * 12 * l, by - 10 * l + a * 8);
          });
        }
      }
    } else {
      // Closed: a sleepy smile-shaped lid line (and lashes for mommy).
      const w = ew * 0.55;
      line(ctx, EYE_DARK, 5, (c) => {
        c.moveTo(x - w, -eh * 0.02);
        c.quadraticCurveTo(x, eh * 0.32, x + w, -eh * 0.02);
      });
      if (variant === 'mommy') {
        for (const f of [0.35, 0.75]) {
          const bx = x + s * w * f;
          const by = eh * 0.1 + (1 - f) * eh * 0.06;
          line(ctx, EYE_DARK, 3, (c) => {
            c.moveTo(bx, by);
            c.lineTo(bx + s * 6, by + 7);
          });
        }
      }
    }
  }
}

function drawMouth(ctx: Ctx, expression: Expression, d: GiraffeDims, p: GiraffePalette): void {
  // The baby's mouth is a little smaller than mommy's (tiny mouths read younger).
  const scale = d.headWidth > 165 ? 0.88 : 1;
  const o = p.outline;
  if (expression === 'happy') {
    // A small open smile with a pink tongue.
    const w = 15 * scale;
    const path = new Path2D();
    path.moveTo(-w, -2);
    path.quadraticCurveTo(0, 2, w, -2);
    path.bezierCurveTo(w * 0.8, 16 * scale, -w * 0.8, 16 * scale, -w, -2);
    path.closePath();
    outlined(ctx, path, css(MOUTH_IN), o, 2.5);
    clipped(ctx, path, () => {
      ctx.fillStyle = css(TONGUE);
      ctx.fill(ellipsePath(0, 12 * scale, w * 0.6, 7 * scale));
    });
    // Little smile corners.
    line(ctx, o, 3, (c) => {
      c.moveTo(-w - 4, -5);
      c.quadraticCurveTo(-w - 1, -1, -w + 1, -2);
      c.moveTo(w + 4, -5);
      c.quadraticCurveTo(w + 1, -1, w - 1, -2);
    });
  } else if (expression === 'neutral') {
    line(ctx, o, 4.5, (c) => {
      c.moveTo(-10 * scale, 2);
      c.quadraticCurveTo(0, 7 * scale, 10 * scale, 2);
    });
  } else if (expression === 'sad') {
    line(ctx, o, 5, (c) => {
      c.moveTo(-16 * scale, 11 * scale);
      c.quadraticCurveTo(0, -8 * scale, 16 * scale, 11 * scale);
    });
    // Worried eyebrows over the eyes (inner ends up).
    const hh = d.headHeight / 2;
    const browY = -hh * 0.12 - d.eyeHeight / 2 - 7 - hh * 0.5;
    for (const s of [-1, 1]) {
      const x = s * d.eyeSpacing;
      line(ctx, o, 5, (c) => {
        c.moveTo(x + s * d.eyeWidth * 0.5, browY + 6);
        c.quadraticCurveTo(x, browY + 2, x - s * d.eyeWidth * 0.42, browY - 8);
      });
    }
  } else {
    // Chewing: a round open mouth.
    const path = ellipsePath(0, 4 * scale, 12 * scale, 11 * scale);
    outlined(ctx, path, css(MOUTH_IN), o, 2.5);
    clipped(ctx, path, () => {
      ctx.fillStyle = css(TONGUE);
      ctx.fill(ellipsePath(0, 12 * scale, 9 * scale, 6 * scale));
    });
  }
}

// --- Shared: bubble, heart, shadow --------------------------------------------------

function drawBubble(ctx: Ctx): void {
  const puffs: [number, number, number][] = [
    [0, -4, 74],
    [-62, 8, 52],
    [62, 8, 52],
    [-32, 46, 46],
    [34, 46, 46],
    [-38, -46, 46],
    [38, -48, 48],
  ];
  const cloud = new Path2D();
  for (const [x, y, r] of puffs) ellipsePath(x, y, r, r, 0, cloud);
  const trail = new Path2D();
  ellipsePath(-84, 102, 18, 18, 0, trail);
  ellipsePath(-110, 134, 11, 11, 0, trail);
  const g = ctx.createLinearGradient(0, -100, 0, 100);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.7, '#ffffff');
  g.addColorStop(1, css(0xe6f3fb));
  outlined(ctx, cloud, g, 0x8fbedb, 5);
  outlined(ctx, trail, '#ffffff', 0x8fbedb, 4);
  softDot(ctx, -44, -60, 26, 12, 0xffffff, 0.8);
}

/** A soft heart: the bubble's stand-in icon when the requested icon has no texture yet. */
export const PLACEHOLDER_ICON = 'icon.placeholder';

function drawHeart(ctx: Ctx): void {
  const path = heartPath(0, 2, 80);
  const g = ctx.createLinearGradient(0, -36, 0, 40);
  g.addColorStop(0, css(0xff8fb0));
  g.addColorStop(1, css(0xff4f80));
  outlined(ctx, path, g, 0xc23a66, 3);
  softDot(ctx, -16, -12, 10, 7, 0xffffff, 0.85);
}

function drawShadow(ctx: Ctx): void {
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 100);
  g.addColorStop(0, 'rgba(60,40,20,0.28)');
  g.addColorStop(0.7, 'rgba(60,40,20,0.2)');
  g.addColorStop(1, 'rgba(60,40,20,0)');
  ctx.save();
  ctx.scale(1, 0.2);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 100, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Generates every giraffe texture that isn't loaded yet. Safe to call repeatedly. */
export function ensureGiraffeTextures(scene: Phaser.Scene): void {
  for (const variant of ['mommy', 'baby'] as const) {
    const rig = GIRAFFE_RIGS[variant];
    const d = rig.dims;
    const p = GIRAFFE_PALETTES[variant];
    bakeCanvas(scene, rig.body, (c) => drawBody(c, d, p, variant));
    bakeCanvas(scene, rig.neck, (c) => drawNeck(c, d, p));
    bakeCanvas(scene, rig.headParts.head, (c) => drawHead(c, d, p, variant));
    bakeCanvas(scene, rig.headParts.earLeft, (c) => drawEar(c, d, p, -1));
    bakeCanvas(scene, rig.headParts.earRight, (c) => drawEar(c, d, p, 1));
    bakeCanvas(scene, rig.headParts.eyesOpen, (c) => drawEyes(c, d, true, variant));
    bakeCanvas(scene, rig.headParts.eyesClosed, (c) => drawEyes(c, d, false, variant));
    for (const e of EXPRESSIONS) bakeCanvas(scene, rig.headParts.mouth[e], (c) => drawMouth(c, e, d, p));
  }
  bakeCanvas(scene, { key: SHARED_TEXTURES.shadow, left: -100, top: -20, right: 100, bottom: 20 }, drawShadow);
  bakeCanvas(scene, { key: SHARED_TEXTURES.bubble, left: -136, top: -110, right: 136, bottom: 150 }, drawBubble);
  bakeCanvas(scene, { key: PLACEHOLDER_ICON, left: -44, top: -40, right: 44, bottom: 48 }, drawHeart);
}
