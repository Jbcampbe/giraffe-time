/**
 * Pure geometry for the procedural art (M9): organic giraffe spots, smooth closed curves and
 * spot layouts. No Phaser and no canvas here, so it can be unit-tested; the art modules turn the
 * results into canvas paths (see canvasArt.ts).
 */
import { rngFromSeed } from '../state/rng';

export interface Pt {
  x: number;
  y: number;
}

/** One cubic Bézier segment (the start point is the previous segment's end). */
export interface CubicSeg {
  c1: Pt;
  c2: Pt;
  to: Pt;
}

/** A smooth closed curve through `points` (Catmull-Rom turned into cubic Béziers). */
export function smoothClosedCurve(points: readonly Pt[], tension = 1): { start: Pt; segs: CubicSeg[] } {
  const n = points.length;
  if (n < 3) throw new Error('smoothClosedCurve needs at least 3 points');
  const at = (i: number): Pt => points[((i % n) + n) % n]!;
  const k = tension / 6;
  const segs: CubicSeg[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    segs.push({
      c1: { x: p1.x + (p2.x - p0.x) * k, y: p1.y + (p2.y - p0.y) * k },
      c2: { x: p2.x - (p3.x - p1.x) * k, y: p2.y - (p3.y - p1.y) * k },
      to: { x: p2.x, y: p2.y },
    });
  }
  return { start: { ...at(0) }, segs };
}

/**
 * The outline points of one organic spot: a wobbly rounded patch around (cx, cy) with average
 * radii (rx, ry), rotated by `angle`. `wobble` (0..0.5) is how far each point strays from the
 * ellipse. Deterministic for a given seed.
 */
export function blobPoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
  { points = 7, wobble = 0.22, angle = 0 }: { points?: number; wobble?: number; angle?: number } = {},
): Pt[] {
  const rng = rngFromSeed(seed);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const out: Pt[] = [];
  const phase = rng() * Math.PI * 2;
  for (let i = 0; i < points; i++) {
    const a = phase + (i / points) * Math.PI * 2 + (rng() - 0.5) * (Math.PI / points) * 0.6;
    const f = 1 - wobble + rng() * wobble * 2;
    const lx = Math.cos(a) * rx * f;
    const ly = Math.sin(a) * ry * f;
    out.push({ x: cx + lx * cos - ly * sin, y: cy + lx * sin + ly * cos });
  }
  return out;
}

export interface SpotSpec {
  x: number;
  y: number;
  /** Average radius (before wobble). */
  r: number;
  /** Squash: the spot is r wide and r * aspect tall. */
  aspect: number;
  angle: number;
  seed: number;
}

/**
 * Lays out non-overlapping spots inside an ellipse centered on (0, 0) with radii (rx, ry):
 * each spot (radius r plus `gap`) stays inside the ellipse shrunk by `margin`, and away from
 * the `avoid` circles (e.g. where the neck joins). Deterministic for a given seed; returns at
 * most `count` spots (fewer if they don't fit).
 */
export function layoutSpots(
  rx: number,
  ry: number,
  count: number,
  seed: number,
  {
    minR,
    maxR,
    gap = 6,
    margin = 4,
    avoid = [],
    tries = 400,
  }: { minR: number; maxR: number; gap?: number; margin?: number; avoid?: readonly { x: number; y: number; r: number }[]; tries?: number },
): SpotSpec[] {
  const rng = rngFromSeed(seed);
  const spots: SpotSpec[] = [];
  for (let t = 0; t < tries && spots.length < count; t++) {
    // Bigger spots first, so the small ones fill the gaps (and smaller ones as tries run out).
    const progress = Math.min(1, Math.max(spots.length / Math.max(1, count - 1), (t / tries) * 1.5));
    const r = maxR - (maxR - minR) * (progress * 0.7 + rng() * 0.3);
    const x = (rng() * 2 - 1) * rx;
    const y = (rng() * 2 - 1) * ry;
    if (!circleInEllipse(x, y, r + margin, rx, ry)) continue;
    if (spots.some((s) => Math.hypot(s.x - x, s.y - y) < s.r + r + gap)) continue;
    if (avoid.some((a) => Math.hypot(a.x - x, a.y - y) < a.r + r)) continue;
    spots.push({ x, y, r, aspect: 0.72 + rng() * 0.3, angle: (rng() - 0.5) * 0.9, seed: Math.floor(rng() * 1e9) });
  }
  return spots;
}

/** True if a circle (x, y, r) lies inside the ellipse (0, 0, rx, ry) (checked on 16 rim points). */
export function circleInEllipse(x: number, y: number, r: number, rx: number, ry: number): boolean {
  if (r >= rx || r >= ry) return false;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if ((px / rx) ** 2 + (py / ry) ** 2 > 1) return false;
  }
  return true;
}
