/**
 * Clothes art (M9: final look, drawn with the canvas API and baked under each item's
 * `CLOTHES[id].art` key; a loaded texture with the same key wins). Items are drawn centered on
 * their slot anchor (see giraffeRig.ts `slots`), so a hat's brim sits on the head and a bow sits
 * by the ear. Baby-sized hats and bows are the same drawings, smaller; dresses, shirts, shoes and
 * necklaces are drawn from each giraffe's own body (giraffeRig.ts dims and the torso shape in
 * giraffeArt.ts), so they hug her shape.
 *
 * Every slot has art (M7): sun / flower / bead hats, bows, polka-dot dresses, striped shirts
 * (both in the 'dress' slot), sparkly shoes and bead necklaces.
 */
import type Phaser from 'phaser';
import { CLOTHES, ITEM_IDS, type ClothingItem, type ItemId } from '../state/clothes';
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
  roundRectPath,
  softDot,
  type Ctx,
} from './canvasArt';
import { neckExitPoint, torsoPath } from './giraffeArt';
import { GIRAFFE_RIGS, type GiraffeDims } from './giraffeRig';

/** Baby things are this much smaller than mommy things. */
const SIZE_SCALE = { mommy: 1, baby: 0.84 } as const;
const LINE = 4;

// --- Hats and bows (head slots) -------------------------------------------------------

function crownPath(w: number, top: number, bottom: number): Path2D {
  const p = new Path2D();
  p.moveTo(-w / 2, bottom);
  p.bezierCurveTo(-w / 2 - 2, top + (bottom - top) * 0.2, -w * 0.32, top, 0, top);
  p.bezierCurveTo(w * 0.32, top, w / 2 + 2, top + (bottom - top) * 0.2, w / 2, bottom);
  p.closePath();
  return p;
}

function brim(ctx: Ctx, s: number, fill: number, outline: number, w = 176, h = 40): void {
  const p = ellipsePath(0, 14 * s, (w / 2) * s, (h / 2) * s);
  const g = ctx.createLinearGradient(0, 0, 0, 34 * s);
  g.addColorStop(0, css(mix(fill, 0xffffff, 0.25)));
  g.addColorStop(1, css(fill));
  outlined(ctx, p, g, outline, LINE);
  // The underside shows as a darker crescent.
  clipped(ctx, p, () => {
    ctx.fillStyle = css(mix(fill, outline, 0.25));
    ctx.fill(ellipsePath(0, 22 * s, (w / 2) * s * 0.95, (h / 2) * s * 0.6));
    ctx.fillStyle = css(mix(fill, 0xffffff, 0.15));
    ctx.fill(ellipsePath(0, 11 * s, (w / 2) * s * 0.92, (h / 2) * s * 0.75));
  });
}

function drawSunHat(ctx: Ctx, s: number): void {
  // A straw sun hat with a pink ribbon and a daisy. The anchor is near the brim.
  const straw = 0xf3cf6a;
  const out = 0x9a6a2a;
  brim(ctx, s, straw, out);
  const crown = crownPath(102 * s, -44 * s, 16 * s);
  const g = ctx.createLinearGradient(0, -44 * s, 0, 16 * s);
  g.addColorStop(0, css(0xfbe39a));
  g.addColorStop(1, css(straw));
  outlined(ctx, crown, g, out, LINE);
  clipped(ctx, crown, () => {
    // Woven straw lines.
    for (let y = -30; y < 16; y += 9) {
      line(ctx, 0xe0b552, 2, (c) => {
        c.moveTo(-60 * s, y * s);
        c.quadraticCurveTo(0, (y - 4) * s, 60 * s, y * s);
      }, 0.7);
    }
    ctx.fillStyle = css(0xff7fa8);
    ctx.fillRect(-60 * s, -6 * s, 120 * s, 16 * s);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillRect(-60 * s, -4 * s, 120 * s, 4 * s);
    softDot(ctx, -22 * s, -30 * s, 20 * s, 8 * s, 0xffffff, 0.6);
  });
  flower(ctx, 32 * s, 2 * s, 8 * s, 0xffffff, 0xffd23f, out);
}

function drawBow(ctx: Ctx, s: number): void {
  // A big pink polka-dot bow with ribbon tails.
  const out = 0xb23a66;
  const pink = 0xff6f9f;
  const tails = new Path2D();
  tails.moveTo(-4 * s, 4 * s);
  tails.lineTo(-18 * s, 26 * s);
  tails.lineTo(-8 * s, 22 * s);
  tails.lineTo(-2 * s, 27 * s);
  tails.lineTo(2 * s, 6 * s);
  tails.moveTo(4 * s, 4 * s);
  tails.lineTo(18 * s, 25 * s);
  tails.lineTo(8 * s, 21 * s);
  tails.lineTo(4 * s, 26 * s);
  tails.lineTo(0, 6 * s);
  outlined(ctx, tails, css(mix(pink, out, 0.2)), out, 2.5);
  const loops = new Path2D();
  for (const side of [-1, 1]) {
    loops.moveTo(0, 0);
    loops.bezierCurveTo(side * 26 * s, -34 * s, side * 64 * s, -22 * s, side * 56 * s, 0);
    loops.bezierCurveTo(side * 64 * s, 22 * s, side * 26 * s, 30 * s, 0, 0);
  }
  const g = ctx.createLinearGradient(0, -24 * s, 0, 24 * s);
  g.addColorStop(0, css(0xff9cbf));
  g.addColorStop(1, css(pink));
  outlined(ctx, loops, g, out, 3.5);
  clipped(ctx, loops, () => {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (const [x, y] of [
      [-40, -6],
      [-26, 10],
      [-50, 10],
      [40, -6],
      [26, 10],
      [50, 10],
      [-30, -12],
      [30, -12],
    ] as const) {
      ctx.beginPath();
      ctx.arc(x * s, y * s, 3.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    softDot(ctx, -34 * s, -12 * s, 12 * s, 5 * s, 0xffffff, 0.6);
    softDot(ctx, 34 * s, -12 * s, 12 * s, 5 * s, 0xffffff, 0.6);
  });
  outlined(ctx, ellipsePath(0, 0, 12 * s, 14 * s), css(0xe2457c), out, 3);
  softDot(ctx, -3 * s, -4 * s, 4 * s, 4 * s, 0xffffff, 0.7);
}

/** A party sun hat in lilac, covered in flowers. */
function drawFlowerHat(ctx: Ctx, s: number): void {
  const out = 0x7a52b3;
  brim(ctx, s, 0xc9a7f2, out, 172, 38);
  const crown = crownPath(98 * s, -42 * s, 15 * s);
  const g = ctx.createLinearGradient(0, -42 * s, 0, 15 * s);
  g.addColorStop(0, css(0xe6d4fb));
  g.addColorStop(1, css(0xcfb3f5));
  outlined(ctx, crown, g, out, LINE);
  clipped(ctx, crown, () => {
    ctx.fillStyle = css(0x9b7bd8);
    ctx.fillRect(-60 * s, -2 * s, 120 * s, 12 * s);
    softDot(ctx, -20 * s, -28 * s, 18 * s, 8 * s, 0xffffff, 0.6);
  });
  flower(ctx, -26 * s, -16 * s, 9 * s, 0xff7fa8, 0xffd23f, out);
  flower(ctx, 4 * s, -28 * s, 8 * s, 0xffffff, 0xffd23f, out);
  flower(ctx, 30 * s, -10 * s, 9 * s, 0x7fd0ff, 0xffd23f, out);
  flower(ctx, -60 * s, 12 * s, 7 * s, 0xffffff, 0xff9ec0, out);
  flower(ctx, 62 * s, 14 * s, 7 * s, 0xff7fa8, 0xffd23f, out);
  // Two little leaves.
  for (const [x, y, a] of [
    [-44, -4, -0.6],
    [48, 2, 0.5],
  ] as const) {
    outlined(ctx, ellipsePath(x * s, y * s, 8 * s, 4 * s, a), css(0x7cc85a), 0x3f8f2f, 1.5);
  }
}

/** A cozy knitted hat with strings of beads and a pompom. */
function drawBeadHat(ctx: Ctx, s: number): void {
  const out = 0x2f7d6c;
  const dome = crownPath(124 * s, -36 * s, 20 * s);
  const g = ctx.createLinearGradient(0, -36 * s, 0, 20 * s);
  g.addColorStop(0, css(0x86dcc6));
  g.addColorStop(1, css(0x4fbfa5));
  outlined(ctx, dome, g, out, LINE);
  clipped(ctx, dome, () => {
    // Knit ribs.
    for (let x = -60; x <= 60; x += 14) {
      line(ctx, 0x3fa58c, 3, (c) => {
        c.moveTo(x * s, 20 * s);
        c.quadraticCurveTo(x * 0.85 * s, -6 * s, x * 0.4 * s, -36 * s);
      }, 0.6);
    }
    softDot(ctx, -24 * s, -20 * s, 22 * s, 9 * s, 0xffffff, 0.5);
  });
  // Pompom.
  const pom = new Path2D();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ellipsePath(Math.cos(a) * 8 * s, -40 * s + Math.sin(a) * 8 * s, 8 * s, 8 * s, 0, pom);
  }
  outlined(ctx, pom, css(0xff8fc0), 0xb23a66, 3);
  softDot(ctx, -5 * s, -45 * s, 6 * s, 5 * s, 0xffffff, 0.7);
  const beads = [0xff6f9f, 0xffd23f, 0x7fd0ff, 0xb57cf2];
  for (let i = 0; i < 5; i++) {
    const x = (-36 + i * 18) * s;
    const y = (-12 + Math.abs(i - 2) * 4) * s;
    outlined(ctx, ellipsePath(x, y, 5 * s, 5 * s), css(beads[(i + 1) % beads.length]!), out, 1.5);
  }
  const cuff = roundRectPath(-68 * s, 6 * s, 136 * s, 22 * s, 11 * s);
  outlined(ctx, cuff, css(0xfff3c4), out, 3.5);
  for (let i = 0; i < 9; i++) {
    const x = (-56 + i * 14) * s;
    outlined(ctx, ellipsePath(x, 17 * s, 5 * s, 5 * s), css(beads[i % beads.length]!), out, 1.5);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.arc(x - 1.5 * s, 15.5 * s, 1.6 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

// --- Body slots --------------------------------------------------------------------------

/** Half-size of each item's texture box around its slot anchor (boxes are symmetric). */
function itemHalf(item: ClothingItem): { w: number; h: number } {
  const s = SIZE_SCALE[item.size];
  const d = GIRAFFE_RIGS[item.size].dims;
  switch (item.slot) {
    case 'hat':
      return { w: 92 * s, h: 56 * s };
    case 'bow':
      return { w: 66 * s, h: 34 * s };
    case 'dress':
      return { w: d.bodyWidth * 0.56 + 12, h: d.bodyHeight / 2 + 48 };
    case 'shoes':
      return { w: Math.max(...d.legXs.map(Math.abs)) + d.legWidth / 2 + 16, h: 30 };
    case 'necklace':
      return { w: d.neckWidth / 2 + 26, h: 44 };
  }
}

/** The torso (without the neck) in the dress slot's coordinates (centered on bodyY), a bit roomier. */
function clothTorso(d: GiraffeDims, grow = 1.05): Path2D {
  const p = new Path2D();
  p.addPath(torsoPath(d, false), new DOMMatrix().scale(grow, grow).translate(0, -d.bodyY));
  return p;
}

/** A polka-dot dress: a bodice over the lower torso with lace trim, flaring into a scalloped skirt. */
function drawDress(ctx: Ctx, d: GiraffeDims): void {
  const bw = d.bodyWidth;
  const bh = d.bodyHeight;
  const pink = 0xff8fc0;
  const out = 0xb23a66;
  const neckline = -bh * 0.16;
  const torso = clothTorso(d);
  const above = new Path2D();
  above.rect(-bw, neckline, bw * 2, bh * 2);
  // Skirt: from the waist down, flaring out, with a scalloped hem.
  const waist = bh * 0.12;
  const hem = bh / 2 + 30;
  const half = bw * 0.5 + 4;
  const skirt = new Path2D();
  skirt.moveTo(-half + 8, waist);
  skirt.lineTo(half - 8, waist);
  skirt.lineTo(half + 10, hem);
  const n = Math.max(6, Math.round((half * 2 + 20) / 30));
  const step = (half * 2 + 20) / n;
  for (let i = 0; i < n; i++) {
    const x0 = half + 10 - i * step;
    skirt.quadraticCurveTo(x0 - step / 2, hem + 16, x0 - step, hem);
  }
  skirt.closePath();
  // Outlines first (bodice clipped below the neckline), then fills.
  ctx.save();
  ctx.clip(above);
  ctx.strokeStyle = css(out);
  ctx.lineWidth = LINE * 2;
  ctx.stroke(torso);
  ctx.restore();
  ctx.strokeStyle = css(out);
  ctx.lineWidth = LINE * 2;
  ctx.stroke(skirt);
  const g = ctx.createLinearGradient(0, neckline, 0, hem);
  g.addColorStop(0, css(0xffa9cf));
  g.addColorStop(1, css(pink));
  ctx.fillStyle = g;
  ctx.fill(skirt);
  ctx.save();
  ctx.clip(above);
  ctx.fill(torso);
  ctx.restore();
  const cloth = new Path2D(skirt);
  cloth.addPath(torso);
  ctx.save();
  ctx.clip(above);
  ctx.clip(cloth);
  // Polka dots.
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 10; c++) {
      const x = -bw / 2 + 10 + c * (bw / 8.5) + (r % 2) * (bw / 17);
      const y = neckline + 22 + r * 22;
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Skirt folds and a soft shine.
  for (let i = -2; i <= 2; i++) {
    line(ctx, 0xe86aa0, 3, (c) => {
      c.moveTo(i * bw * 0.16, waist + 14);
      c.lineTo(i * bw * 0.19, hem - 2);
    }, 0.5);
  }
  softDot(ctx, -bw * 0.15, neckline + 18, bw * 0.25, 10, 0xffffff, 0.45);
  ctx.restore();
  // Lace trim along the neckline.
  clipped(ctx, torso, () => {
    for (let x = -bw * 0.6; x <= bw * 0.6; x += 13) {
      outlined(ctx, ellipsePath(x, neckline + 1, 7, 6), '#ffffff', 0xe2a1bf, 1.2);
    }
  });
  // Waist ribbon with a bow.
  clipped(ctx, cloth, () => {
    ctx.fillStyle = css(0xffffff);
    ctx.fillRect(-bw, waist - 7, bw * 2, 13);
    ctx.fillStyle = css(0xffd1e4);
    ctx.fillRect(-bw, waist + 2, bw * 2, 3);
  });
  const bx = bw * 0.2;
  const bowP = new Path2D();
  for (const side of [-1, 1]) {
    bowP.moveTo(bx, waist);
    bowP.bezierCurveTo(bx + side * 10, waist - 16, bx + side * 24, waist - 10, bx + side * 20, waist);
    bowP.bezierCurveTo(bx + side * 24, waist + 10, bx + side * 10, waist + 14, bx, waist);
  }
  outlined(ctx, bowP, css(0xe2457c), out, 2);
  outlined(ctx, ellipsePath(bx, waist, 5, 5.5), css(0xe2457c), out, 2);
}

/** A striped shirt: wraps the whole torso, with short sleeves on the near legs and a collar. */
function drawShirt(ctx: Ctx, d: GiraffeDims): void {
  const bw = d.bodyWidth;
  const bh = d.bodyHeight;
  const out = 0x2f6fb3;
  const torso = clothTorso(d, 1.04);
  // Sleeves over the tops of the near legs.
  const sleeves = new Path2D();
  for (const lx of [d.legXs[1], d.legXs[3]]) {
    roundRectPath(lx - d.legWidth * 0.75, bh * 0.2, d.legWidth * 1.5, bh * 0.34, 10, sleeves);
  }
  const all = new Path2D(torso);
  all.addPath(sleeves);
  outlined(ctx, all, css(0x6fb8ff), out, LINE);
  clipped(ctx, all, () => {
    ctx.fillStyle = '#ffffff';
    for (let y = -bh / 2 - 4; y < bh; y += 24) ctx.fillRect(-bw, y, bw * 2, 11);
    softDot(ctx, -bw * 0.15, -bh * 0.3, bw * 0.3, bh * 0.12, 0xffffff, 0.5);
    // A soft shadow toward the belly.
    softDot(ctx, 0, bh * 0.55, bw * 0.5, bh * 0.2, 0x2f6fb3, 0.25);
  });
  // Sleeve cuffs.
  for (const lx of [d.legXs[1], d.legXs[3]]) {
    outlined(ctx, roundRectPath(lx - d.legWidth * 0.8, bh * 0.48, d.legWidth * 1.6, 9, 4), css(0xffd23f), out, 2);
  }
  // Collar around where the neck comes out, and two buttons.
  const exit = neckExitPoint(d);
  const cx = exit.x;
  const cy = exit.y - d.bodyY + 6;
  const collar = new Path2D();
  for (const side of [-1, 1]) {
    collar.moveTo(cx, cy + 12);
    collar.quadraticCurveTo(cx + side * 30, cy + 20, cx + side * (d.neckWidth / 2 + 12), cy - 6);
    collar.lineTo(cx + side * 4, cy - 2);
    collar.closePath();
  }
  outlined(ctx, collar, '#ffffff', out, 2.5);
  for (const k of [0, 1]) {
    const bx = cx - 10 - k * 8;
    const by = cy + 30 + k * 20;
    outlined(ctx, ellipsePath(bx, by, 5, 5), css(0xffd23f), out, 1.5);
  }
}

/** Sparkly shoes, one on each hoof (drawn around the shoes anchor, just above the feet). */
function drawShoes(ctx: Ctx, d: GiraffeDims, legXs: readonly number[] = d.legXs): void {
  const w = d.legWidth * 0.8 + 12;
  const h = d.legWidth * 0.62 + 10;
  legXs.forEach((lx, i) => {
    const far = legXs.length === 4 && (i === 0 || i === 2);
    const pink = far ? 0xd63c6e : 0xec4f84;
    const out = 0x9c2350;
    // The ground is at y = +8 (the anchor sits 8 px above the feet).
    const top = 8 - h;
    const shoe = new Path2D();
    shoe.moveTo(lx - w / 2, top + 6);
    shoe.quadraticCurveTo(lx - w / 2, top, lx - w / 2 + 6, top);
    shoe.lineTo(lx + w / 2 - 6, top);
    shoe.quadraticCurveTo(lx + w / 2, top, lx + w / 2, top + 6);
    shoe.lineTo(lx + w / 2 + 4, 4);
    shoe.quadraticCurveTo(lx + w / 2 + 5, 9, lx + w / 2 - 2, 9);
    shoe.lineTo(lx - w / 2 + 4, 9);
    shoe.quadraticCurveTo(lx - w / 2 - 2, 9, lx - w / 2, 2);
    shoe.closePath();
    const g = ctx.createLinearGradient(0, top, 0, 9);
    g.addColorStop(0, css(mix(pink, 0xffffff, 0.25)));
    g.addColorStop(1, css(pink));
    outlined(ctx, shoe, g, out, 3);
    // Sole, strap, bead and sparkles.
    ctx.fillStyle = css(0xffffff, 0.9);
    ctx.fillRect(lx - w / 2 + 2, 5, w, 3);
    line(ctx, out, 3, (c) => {
      c.moveTo(lx - w / 2 + 2, top + h * 0.35);
      c.lineTo(lx + w / 2 - 2, top + h * 0.35);
    });
    outlined(ctx, ellipsePath(lx, top + h * 0.35, 4.5, 4.5), css(0xffd23f), out, 1.5);
    ctx.fillStyle = '#ffffff';
    for (const [sx, sy, r] of [
      [-0.3, 0.65, 2.2],
      [0.28, 0.72, 1.8],
      [0.05, 0.85, 1.4],
    ] as const) {
      ctx.beginPath();
      ctx.arc(lx + sx * w, top + sy * h, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** A string of beads around the neck with a flower pendant at the front. */
function drawNecklace(ctx: Ctx, d: GiraffeDims): void {
  const rx = d.neckWidth / 2 + 8;
  const ry = 14;
  line(ctx, 0xb07a3c, 2.5, (c) => c.ellipse(0, -4, rx, ry, 0, Math.PI * 0.02, Math.PI * 0.98));
  const beads = [0xff6f9f, 0xffffff, 0x7fd0ff, 0xffffff, 0xb57cf2];
  const count = 9;
  for (let i = 0; i < count; i++) {
    const a = Math.PI * (0.06 + (0.88 * i) / (count - 1)); // the front (lower) half
    const x = Math.cos(a) * rx;
    const y = -4 + Math.sin(a) * ry;
    outlined(ctx, ellipsePath(x, y, 5.5, 5.5), css(beads[i % beads.length]!), 0x8a5a2c, 1.3);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(x - 1.8, y - 1.8, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Heart pendant with a little flower.
  outlined(ctx, heartPath(0, ry + 14, 22), css(0xffd23f), 0xb07a3c, 2);
  flower(ctx, 0, ry + 13, 3.2, 0xff6f9f, 0xffffff);
}

/** The item's style: its id without the size (e.g. 'hat.flower'). */
function styleOf(id: ItemId): string {
  return id.slice(0, id.lastIndexOf('.'));
}

function drawItem(ctx: Ctx, id: ItemId, item: ClothingItem): void {
  const s = SIZE_SCALE[item.size];
  const d = GIRAFFE_RIGS[item.size].dims;
  switch (styleOf(id)) {
    case 'hat.flower':
      return drawFlowerHat(ctx, s);
    case 'hat.beads':
      return drawBeadHat(ctx, s);
    case 'shirt.stripes':
      return drawShirt(ctx, d);
  }
  switch (item.slot) {
    case 'hat':
      return drawSunHat(ctx, s);
    case 'bow':
      return drawBow(ctx, s);
    case 'dress':
      return drawDress(ctx, d);
    case 'shoes':
      return drawShoes(ctx, d);
    case 'necklace':
      return drawNecklace(ctx, d);
  }
}

/** Two shoes side by side: how a pair of shoes looks on the dress-up rack. */
function drawShoePair(ctx: Ctx, d: GiraffeDims): void {
  const w = d.legWidth * 0.8 + 12;
  drawShoes(ctx, d, [-w / 2 - 4, w / 2 + 4]);
}

/**
 * Texture key for an item hanging on a dress-up rack (M7): the item's own art, except shoes, which
 * hang as a pair (`<art>.pair`) instead of spread over four hooves.
 */
export function rackArtKey(id: ItemId): string {
  const item = CLOTHES[id];
  return item.slot === 'shoes' ? `${item.art}.pair` : item.art;
}

/** Bakes art for every clothing item that isn't loaded yet. Safe to call repeatedly. */
export function ensureClothesTextures(scene: Phaser.Scene): void {
  for (const id of ITEM_IDS) {
    const item = CLOTHES[id];
    const half = itemHalf(item);
    bakeCanvas(scene, { key: item.art, left: -half.w, top: -half.h, right: half.w, bottom: half.h }, (c) => drawItem(c, id, item));
    if (item.slot === 'shoes') {
      const d = GIRAFFE_RIGS[item.size].dims;
      const pw = d.legWidth + 34;
      bakeCanvas(scene, { key: rackArtKey(id), left: -pw, top: -28, right: pw, bottom: 24 }, (c) => drawShoePair(c, d));
    }
  }
}
