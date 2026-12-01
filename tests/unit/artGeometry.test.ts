import { describe, expect, it } from 'vitest';
import { blobPoints, circleInEllipse, layoutSpots, smoothClosedCurve } from '../../src/entities/artGeometry';

describe('art geometry (M9)', () => {
  it('smoothClosedCurve passes through every point and closes the loop', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    const { start, segs } = smoothClosedCurve(pts);
    expect(start).toEqual(pts[0]);
    expect(segs).toHaveLength(4);
    expect(segs.map((s) => s.to)).toEqual([pts[1], pts[2], pts[3], pts[0]]);
    expect(() => smoothClosedCurve(pts.slice(0, 2))).toThrow();
  });

  it('blobPoints is deterministic and stays near the ellipse', () => {
    const a = blobPoints(50, -20, 30, 20, 42, { points: 8, wobble: 0.2 });
    const b = blobPoints(50, -20, 30, 20, 42, { points: 8, wobble: 0.2 });
    expect(a).toEqual(b);
    expect(a).toHaveLength(8);
    for (const p of a) {
      const r = Math.hypot((p.x - 50) / 30, (p.y + 20) / 20);
      expect(r).toBeGreaterThanOrEqual(0.8 - 1e-9);
      expect(r).toBeLessThanOrEqual(1.2 + 1e-9);
    }
    expect(blobPoints(50, -20, 30, 20, 43, { points: 8 })).not.toEqual(a);
  });

  it('circleInEllipse', () => {
    expect(circleInEllipse(0, 0, 10, 100, 50)).toBe(true);
    expect(circleInEllipse(95, 0, 10, 100, 50)).toBe(false);
    expect(circleInEllipse(0, 0, 60, 100, 50)).toBe(false);
  });

  it('layoutSpots places non-overlapping spots inside the ellipse, away from avoided areas', () => {
    const avoid = [{ x: 60, y: -20, r: 20 }];
    const spots = layoutSpots(140, 60, 12, 77, { minR: 12, maxR: 26, gap: 6, margin: 4, avoid });
    expect(spots.length).toBeGreaterThanOrEqual(6);
    expect(spots.length).toBeLessThanOrEqual(12);
    for (const s of spots) {
      expect(circleInEllipse(s.x, s.y, s.r + 4, 140, 60)).toBe(true);
      expect(s.r).toBeGreaterThanOrEqual(12);
      expect(s.r).toBeLessThanOrEqual(26);
      expect(Math.hypot(s.x - 60, s.y + 20)).toBeGreaterThanOrEqual(20 + s.r);
    }
    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        const a = spots[i]!;
        const b = spots[j]!;
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.r + b.r + 6);
      }
    }
    expect(layoutSpots(140, 60, 12, 77, { minR: 12, maxR: 26, gap: 6, margin: 4, avoid })).toEqual(spots);
  });
});
