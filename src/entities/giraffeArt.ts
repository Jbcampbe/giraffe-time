/**
 * Placeholder giraffe art, drawn with Phaser Graphics and baked into textures whose keys and
 * boxes come from the rig (giraffeRig.ts). If a texture with the same key was already loaded
 * (final art), it is left alone.
 */
import Phaser from 'phaser';
import {
  EXPRESSIONS,
  GIRAFFE_RIGS,
  SHARED_TEXTURES,
  type Expression,
  type GiraffeDims,
  type GiraffeVariant,
  type PartSpec,
} from './giraffeRig';

interface Palette {
  coat: number;
  coatFar: number;
  spot: number;
  outline: number;
  hoof: number;
  muzzle: number;
  mane: number;
}

const PALETTES: Record<GiraffeVariant, Palette> = {
  mommy: {
    coat: 0xffcb4c,
    coatFar: 0xf0b33a,
    spot: 0xe5862c,
    outline: 0x8a5426,
    hoof: 0x7a4a24,
    muzzle: 0xfff0c4,
    mane: 0xc0702c,
  },
  baby: {
    coat: 0xffdb6e,
    coatFar: 0xf3c556,
    spot: 0xf2a24e,
    outline: 0x8a5426,
    hoof: 0x7a4a24,
    muzzle: 0xfff4d6,
    mane: 0xd48a40,
  },
};

const EYE = 0x2b1d14;
const BLUSH = 0xff8fab;
const LINE = 5;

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

function drawLeg(g: Phaser.GameObjects.Graphics, x: number, top: number, width: number, color: number, p: Palette): void {
  const h = -top;
  g.fillStyle(color, 1);
  g.fillRoundedRect(x - width / 2, top, width, h, width / 2);
  g.lineStyle(LINE, p.outline, 1);
  g.strokeRoundedRect(x - width / 2, top, width, h, width / 2);
  const hoof = width * 0.62;
  g.fillStyle(p.hoof, 1);
  g.fillRoundedRect(x - width / 2, -hoof, width, hoof, { tl: 2, tr: 2, bl: width / 2, br: width / 2 });
}

function drawBody(g: Phaser.GameObjects.Graphics, d: GiraffeDims, p: Palette): void {
  const top = d.bodyY + d.bodyHeight * 0.1;
  drawLeg(g, d.legXs[0], top, d.legWidth, p.coatFar, p);
  drawLeg(g, d.legXs[2], top, d.legWidth, p.coatFar, p);

  // Tail: a curve from the rump with a tuft.
  const tx = -d.bodyWidth / 2 + 8;
  const ty = d.bodyY - d.bodyHeight * 0.18;
  const curve = new Phaser.Curves.QuadraticBezier(
    new Phaser.Math.Vector2(tx, ty),
    new Phaser.Math.Vector2(tx - d.bodyWidth * 0.2, ty + d.bodyHeight * 0.1),
    new Phaser.Math.Vector2(tx - d.bodyWidth * 0.17, ty + d.bodyHeight * 0.65),
  );
  g.lineStyle(Math.max(6, d.legWidth * 0.25), p.outline, 1);
  curve.draw(g, 16);
  const end = curve.getEndPoint();
  g.fillStyle(p.hoof, 1);
  g.fillEllipse(end.x, end.y + 10, d.legWidth * 0.7, d.legWidth * 1.1);

  drawLeg(g, d.legXs[1], top, d.legWidth, p.coat, p);
  drawLeg(g, d.legXs[3], top, d.legWidth, p.coat, p);

  g.fillStyle(p.coat, 1);
  g.fillEllipse(0, d.bodyY, d.bodyWidth, d.bodyHeight);
  g.lineStyle(LINE, p.outline, 1);
  g.strokeEllipse(0, d.bodyY, d.bodyWidth, d.bodyHeight);

  const spots: [number, number, number][] = [
    [-0.42, -0.15, 0.085],
    [-0.15, -0.35, 0.095],
    [0.15, -0.2, 0.08],
    [0.4, -0.05, 0.07],
    [-0.25, 0.25, 0.08],
    [0.08, 0.3, 0.075],
    [-0.62, 0.15, 0.05],
  ];
  g.fillStyle(p.spot, 1);
  for (const [fx, fy, fr] of spots) {
    const r = fr * d.bodyWidth;
    g.fillEllipse(fx * (d.bodyWidth / 2), d.bodyY + fy * (d.bodyHeight / 2), r * 1.25, r);
  }
}

function drawNeck(g: Phaser.GameObjects.Graphics, d: GiraffeDims, p: Palette): void {
  const dx = d.neckTop.x - d.neckBase.x;
  const dy = d.neckTop.y - d.neckBase.y;
  const len = Math.hypot(dx, dy);
  const nx = -dy / len;
  const ny = dx / len;
  const wb = d.neckWidth / 2;
  const wt = (d.neckWidth * 0.8) / 2;
  const pts = [
    new Phaser.Math.Vector2(nx * wb, ny * wb),
    new Phaser.Math.Vector2(dx + nx * wt, dy + ny * wt),
    new Phaser.Math.Vector2(dx - nx * wt, dy - ny * wt),
    new Phaser.Math.Vector2(-nx * wb, -ny * wb),
  ];

  // Mane along the back (left) edge.
  g.fillStyle(p.mane, 1);
  const maneCount = Math.round(len / 26);
  for (let i = 1; i < maneCount; i++) {
    const t = i / maneCount;
    const w = wb + (wt - wb) * t;
    g.fillCircle(dx * t - nx * (w + 3), dy * t - ny * (w + 3), Math.max(7, d.neckWidth * 0.16));
  }

  g.fillStyle(p.coat, 1);
  g.fillPoints(pts, true);
  g.fillCircle(0, 0, wb);
  g.lineStyle(LINE, p.outline, 1);
  g.lineBetween(pts[0]!.x, pts[0]!.y, pts[1]!.x, pts[1]!.y);
  g.lineBetween(pts[2]!.x, pts[2]!.y, pts[3]!.x, pts[3]!.y);

  g.fillStyle(p.spot, 1);
  const spots: [number, number, number][] = [
    [0.22, -0.35, 0.3],
    [0.48, 0.3, 0.26],
    [0.74, -0.25, 0.24],
  ];
  for (const [t, side, fr] of spots) {
    const w = wb + (wt - wb) * t;
    g.fillEllipse(dx * t + nx * w * side, dy * t + ny * w * side, d.neckWidth * fr * 1.1, d.neckWidth * fr);
  }
}

function drawHead(g: Phaser.GameObjects.Graphics, d: GiraffeDims, p: Palette, variant: GiraffeVariant): void {
  const hw = d.headWidth / 2;
  const hh = d.headHeight / 2;

  // Little horns (ossicones) with round tops.
  const hornW = Math.max(12, d.hornHeight * 0.38);
  for (const s of [-1, 1]) {
    const x = s * hw * 0.36;
    const top = -hh * 0.6 - d.hornHeight;
    g.fillStyle(p.coat, 1);
    g.fillRoundedRect(x - hornW / 2, top, hornW, d.hornHeight + hh * 0.3, hornW / 2);
    g.lineStyle(LINE, p.outline, 1);
    g.strokeRoundedRect(x - hornW / 2, top, hornW, d.hornHeight + hh * 0.3, hornW / 2);
    g.fillStyle(p.hoof, 1);
    g.fillCircle(x, top, hornW * 0.78);
  }

  g.fillStyle(p.coat, 1);
  g.fillEllipse(0, 0, d.headWidth, d.headHeight);
  g.lineStyle(LINE, p.outline, 1);
  g.strokeEllipse(0, 0, d.headWidth, d.headHeight);

  // Forehead spot.
  g.fillStyle(p.spot, 1);
  g.fillEllipse(-hw * 0.05, -hh * 0.62, hw * 0.34, hh * 0.22);
  if (variant === 'mommy') g.fillEllipse(hw * 0.55, -hh * 0.35, hw * 0.2, hh * 0.16);

  // Muzzle.
  g.fillStyle(p.muzzle, 1);
  g.fillEllipse(0, hh * 0.45, d.headWidth * 0.68, d.headHeight * 0.48);
  g.fillStyle(p.outline, 0.85);
  g.fillEllipse(-hw * 0.2, hh * 0.3, 9, 6);
  g.fillEllipse(hw * 0.2, hh * 0.3, 9, 6);

  // Rosy cheeks.
  g.fillStyle(BLUSH, 0.55);
  g.fillEllipse(-hw * 0.66, hh * 0.18, hw * 0.36, hh * 0.24);
  g.fillEllipse(hw * 0.66, hh * 0.18, hw * 0.36, hh * 0.24);
}

function drawEar(g: Phaser.GameObjects.Graphics, d: GiraffeDims, p: Palette, side: -1 | 1): void {
  const cx = (side * d.earWidth) / 2;
  g.fillStyle(p.coat, 1);
  g.fillEllipse(cx, 0, d.earWidth, d.earHeight);
  g.lineStyle(LINE, p.outline, 1);
  g.strokeEllipse(cx, 0, d.earWidth, d.earHeight);
  g.fillStyle(BLUSH, 0.8);
  g.fillEllipse(cx + side * 3, 0, d.earWidth * 0.55, d.earHeight * 0.42);
}

function drawEyes(g: Phaser.GameObjects.Graphics, d: GiraffeDims, open: boolean, variant: GiraffeVariant): void {
  for (const s of [-1, 1]) {
    const x = s * d.eyeSpacing;
    if (open) {
      g.fillStyle(EYE, 1);
      g.fillEllipse(x, 0, d.eyeWidth, d.eyeHeight);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(x + d.eyeWidth * 0.16, -d.eyeHeight * 0.18, d.eyeWidth * 0.22);
      g.fillCircle(x - d.eyeWidth * 0.14, d.eyeHeight * 0.18, d.eyeWidth * 0.1);
      if (variant === 'mommy') {
        // Lashes on the outer side.
        g.lineStyle(4, EYE, 1);
        const ox = x + s * d.eyeWidth * 0.45;
        g.lineBetween(ox, -d.eyeHeight * 0.25, ox + s * 10, -d.eyeHeight * 0.45);
        g.lineBetween(ox - s * 4, -d.eyeHeight * 0.4, ox + s * 2, -d.eyeHeight * 0.62);
      }
    } else {
      g.lineStyle(6, EYE, 1);
      g.beginPath();
      g.arc(x, -d.eyeHeight * 0.15, d.eyeWidth * 0.5, Math.PI * 0.1, Math.PI * 0.9, false);
      g.strokePath();
    }
  }
}

function drawMouth(g: Phaser.GameObjects.Graphics, expression: Expression, p: Palette): void {
  if (expression === 'chew') {
    // Open, munching mouth.
    g.fillStyle(0xb8475a, 1);
    g.fillEllipse(0, 0, 30, 24);
    g.lineStyle(5, p.outline, 1);
    g.strokeEllipse(0, 0, 30, 24);
    g.fillStyle(0xff8fab, 1);
    g.fillEllipse(0, 6, 16, 8);
    return;
  }
  g.lineStyle(5, p.outline, 1);
  g.beginPath();
  if (expression === 'happy') {
    g.arc(0, -8, 15, Math.PI * 0.15, Math.PI * 0.85, false);
  } else if (expression === 'sad') {
    g.arc(0, 14, 14, Math.PI * 1.15, Math.PI * 1.85, false);
  } else {
    g.moveTo(-9, 2);
    g.lineTo(9, 2);
  }
  g.strokePath();
}

function drawBubble(g: Phaser.GameObjects.Graphics): void {
  const puffs: [number, number, number][] = [
    [0, -6, 72],
    [-62, 6, 52],
    [62, 6, 52],
    [-32, 44, 46],
    [34, 44, 46],
    [-36, -48, 44],
    [36, -50, 46],
  ];
  const trail: [number, number, number][] = [
    [-82, 100, 18],
    [-108, 132, 11],
  ];
  g.lineStyle(10, 0x9cc4dc, 1);
  for (const [x, y, r] of [...puffs, ...trail]) g.strokeCircle(x, y, r);
  g.fillStyle(0xffffff, 1);
  for (const [x, y, r] of [...puffs, ...trail]) g.fillCircle(x, y, r);
}

/** A soft heart: the bubble's stand-in icon when the requested icon has no texture yet. */
export const PLACEHOLDER_ICON = 'icon.placeholder';

function drawHeart(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0xff6f91, 1);
  g.fillCircle(-18, -10, 22);
  g.fillCircle(18, -10, 22);
  g.fillTriangle(-38, 0, 38, 0, 0, 40);
}

/** Generates every placeholder giraffe texture that isn't loaded yet. Safe to call repeatedly. */
export function ensureGiraffeTextures(scene: Phaser.Scene): void {
  for (const variant of ['mommy', 'baby'] as const) {
    const rig = GIRAFFE_RIGS[variant];
    const d = rig.dims;
    const p = PALETTES[variant];
    bake(scene, rig.body, (g) => drawBody(g, d, p));
    bake(scene, rig.neck, (g) => drawNeck(g, d, p));
    bake(scene, rig.headParts.head, (g) => drawHead(g, d, p, variant));
    bake(scene, rig.headParts.earLeft, (g) => drawEar(g, d, p, -1));
    bake(scene, rig.headParts.earRight, (g) => drawEar(g, d, p, 1));
    bake(scene, rig.headParts.eyesOpen, (g) => drawEyes(g, d, true, variant));
    bake(scene, rig.headParts.eyesClosed, (g) => drawEyes(g, d, false, variant));
    for (const e of EXPRESSIONS) bake(scene, rig.headParts.mouth[e], (g) => drawMouth(g, e, p));
  }
  bake(scene, { key: SHARED_TEXTURES.shadow, left: -100, top: -20, right: 100, bottom: 20 }, (g) => {
    g.fillStyle(0x000000, 0.18);
    g.fillEllipse(0, 0, 200, 40);
  });
  bake(scene, { key: SHARED_TEXTURES.bubble, left: -136, top: -110, right: 136, bottom: 150 }, drawBubble);
  bake(scene, { key: PLACEHOLDER_ICON, left: -44, top: -40, right: 44, bottom: 48 }, drawHeart);
}
