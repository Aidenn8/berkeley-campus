import { describe, expect, it } from 'vitest';
import { BELFRY_BIRDS, FLIGHT_SECONDS, belfryBird, belfryPath, hopPath } from './pigeons';

describe('belfry pigeons', () => {
  const p = { x: 0, y: 0, z: 0 };
  it('are in before the strike and back in after the flight', () => {
    for (let i = 0; i < BELFRY_BIRDS; i++) {
      expect(belfryPath(i, -0.1, p)).toBe(false);
      expect(belfryPath(i, FLIGHT_SECONDS + 1.5, p)).toBe(false);
    }
  });
  it('burst out to a ring round the tower, clear of its walls, and move smoothly', () => {
    for (let i = 0; i < BELFRY_BIRDS; i++) {
      const b = belfryBird(i);
      expect(belfryPath(i, b.delay + 12, p)).toBe(true);
      expect(Math.hypot(p.x, p.z)).toBeGreaterThan(8);
      expect(Math.abs(p.y)).toBeLessThan(25);
      let prev: { x: number; y: number; z: number } | null = null;
      for (let t = b.delay; t < b.delay + FLIGHT_SECONDS; t += 1 / 30) {
        const q = { x: 0, y: 0, z: 0 };
        belfryPath(i, t, q);
        if (prev) expect(Math.hypot(q.x - prev.x, q.y - prev.y, q.z - prev.z)).toBeLessThan(1.2);
        prev = q;
      }
    }
  });
});

describe('plaza pigeons', () => {
  it('hop from the start up an arc and land at the end', () => {
    const p = { x: 0, y: 0, z: 0 };
    hopPath(0, 10, 4, 3, p);
    expect([p.x, p.y, p.z]).toEqual([0, 0, 0]);
    hopPath(1, 10, 4, 3, p);
    expect(p.x).toBeCloseTo(10, 6); expect(p.z).toBeCloseTo(4, 6); expect(p.y).toBeCloseTo(0, 6);
    hopPath(0.3, 10, 4, 3, p);
    expect(p.y).toBeGreaterThan(2);
  });
});
