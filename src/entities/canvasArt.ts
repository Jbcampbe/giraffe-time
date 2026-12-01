/**
 * Canvas 2D baking for the final procedural art (M9). Like `bake()` in giraffeArt.ts (which bakes
 * Phaser Graphics), each texture is drawn once around a pivot and stored under its key; a loaded
 * texture with the same key wins. The canvas API gives soft gradients, Bézier curves and clipping,
 * so spots stay inside a body and blush can be soft, while the game only ever draws Images.
 */
import type Phaser from 'phaser';
import { smoothClosedCurve, type Pt } from './artGeometry';

export type Ctx = CanvasRenderingContext2D;

export interface TexBox {
  key: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Draws `draw` around the box's pivot (0, 0) into a canvas texture, unless the key exists. */
export function bakeCanvas(scene: Phaser.Scene, spec: TexBox, draw: (ctx: Ctx) => void): void {
  if (scene.textures.exists(spec.key)) return;
  const w = Math.max(1, Math.ceil(spec.right - spec.left));
  const h = Math.max(1, Math.ceil(spec.bottom - spec.top));
  const tex = scene.textures.createCanvas(spec.key, w, h);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.save();
  ctx.translate(-spec.left, -spec.top);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  draw(ctx);
  ctx.restore();
  tex.refresh();
}

/** '#rrggbb' from 0xrrggbb, with optional alpha. */
export function css(color: number, alpha = 1): string {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}

/** Mixes two colors (t = 0 gives a, 1 gives b). */
export function mix(a: number, b: number, t: number): number {
  const ch = (shift: number): number => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

export function ellipsePath(cx: number, cy: number, rx: number, ry: number, rotation = 0, path = new Path2D()): Path2D {
  path.moveTo(cx + Math.cos(rotation) * rx, cy + Math.sin(rotation) * rx);
  path.ellipse(cx, cy, Math.max(0.1, rx), Math.max(0.1, ry), rotation, 0, Math.PI * 2);
  path.closePath();
  return path;
}

export function roundRectPath(x: number, y: number, w: number, h: number, r: number, path = new Path2D()): Path2D {
  const rr = Math.min(r, w / 2, h / 2);
  path.moveTo(x + rr, y);
  path.arcTo(x + w, y, x + w, y + h, rr);
  path.arcTo(x + w, y + h, x, y + h, rr);
  path.arcTo(x, y + h, x, y, rr);
  path.arcTo(x, y, x + w, y, rr);
  path.closePath();
  return path;
}

/** A smooth closed path through the points. */
export function smoothPath(points: readonly Pt[], path = new Path2D()): Path2D {
  const { start, segs } = smoothClosedCurve(points);
  path.moveTo(start.x, start.y);
  for (const s of segs) path.bezierCurveTo(s.c1.x, s.c1.y, s.c2.x, s.c2.y, s.to.x, s.to.y);
  path.closePath();
  return path;
}

export function polyPath(points: readonly Pt[], path = new Path2D()): Path2D {
  points.forEach((p, i) => (i === 0 ? path.moveTo(p.x, p.y) : path.lineTo(p.x, p.y)));
  path.closePath();
  return path;
}

/**
 * Fills a (possibly self-overlapping) path with an outline around the union only: the outline is
 * stroked at twice the width first, then the fill covers its inner half.
 */
export function outlined(ctx: Ctx, path: Path2D, fill: string | CanvasGradient, outline: number, width: number): void {
  ctx.strokeStyle = css(outline);
  ctx.lineWidth = width * 2;
  ctx.stroke(path);
  ctx.fillStyle = fill;
  ctx.fill(path);
}

/** Runs `draw` clipped to `path`. */
export function clipped(ctx: Ctx, path: Path2D, draw: () => void): void {
  ctx.save();
  ctx.clip(path);
  draw();
  ctx.restore();
}

/** A soft round glow (blush, highlights): a radial gradient from `color` to transparent. */
export function softDot(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: number, alpha: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, css(color, alpha));
  g.addColorStop(0.55, css(color, alpha * 0.75));
  g.addColorStop(1, css(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A vertical linear gradient between two colors over [y0, y1]. */
export function vGradient(ctx: Ctx, y0: number, y1: number, stops: readonly [number, number][]): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [t, color] of stops) g.addColorStop(t, css(color));
  return g;
}

/** A stroked curve with round ends. */
export function line(ctx: Ctx, color: number, width: number, build: (ctx: Ctx) => void, alpha = 1): void {
  ctx.strokeStyle = css(color, alpha);
  ctx.lineWidth = width;
  ctx.beginPath();
  build(ctx);
  ctx.stroke();
}

/** A five-petal flower (petals, then a yellow middle). */
export function flower(ctx: Ctx, x: number, y: number, petal: number, color: number, center = 0xffd23f, outline?: number): void {
  const p = new Path2D();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    ellipsePath(x + Math.cos(a) * petal * 1.05, y + Math.sin(a) * petal * 1.05, petal * 0.85, petal * 0.85, 0, p);
  }
  if (outline !== undefined) outlined(ctx, p, css(color), outline, Math.max(1.5, petal * 0.22));
  else {
    ctx.fillStyle = css(color);
    ctx.fill(p);
  }
  ctx.fillStyle = css(center);
  ctx.beginPath();
  ctx.arc(x, y, petal * 0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.beginPath();
  ctx.arc(x - petal * 0.22, y - petal * 0.22, petal * 0.22, 0, Math.PI * 2);
  ctx.fill();
}

/** A heart centered on (x, y), `size` wide. */
export function heartPath(x: number, y: number, size: number, path = new Path2D()): Path2D {
  const s = size / 2;
  path.moveTo(x, y + s * 0.9);
  path.bezierCurveTo(x - s * 1.25, y + s * 0.05, x - s * 0.95, y - s * 1.05, x, y - s * 0.45);
  path.bezierCurveTo(x + s * 0.95, y - s * 1.05, x + s * 1.25, y + s * 0.05, x, y + s * 0.9);
  path.closePath();
  return path;
}

/** A shiny highlight stroke (white, translucent) along an arc. */
export function shine(ctx: Ctx, x: number, y: number, r: number, a0: number, a1: number, width: number, alpha = 0.55): void {
  line(ctx, 0xffffff, width, (c) => c.arc(x, y, r, a0, a1), alpha);
}
