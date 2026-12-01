import { describe, expect, it } from 'vitest';
import { ROOF, type Building } from '../data/types';
import { rooftopUnits } from './buildings';

const square = (index: number, side: number, x0 = 0): Building => ({
  index, id: `w${index}`, mat: 3, roof: ROOF.flat, base: 0, eave: 10, top: 10, levels: 3,
  footprint: [[x0, 0], [x0 + side, 0], [x0 + side, side], [x0, side]], holes: [], wallColor: 0xcccccc, roofColor: 0x888888,
} as unknown as Building);

describe('rooftop units', () => {
  it('mid-size flat roofs (200-450 m2) get small vent boxes only; small roofs get none', () => {
    const mid = rooftopUnits([square(0, 18)]); // 324 m2
    expect(mid.length).toBeGreaterThan(0);
    for (const u of mid) expect(Math.max(u.sx, u.sz)).toBeLessThan(5);
    expect(rooftopUnits([square(1, 12)])).toHaveLength(0); // 144 m2
  });

  it('units stay inside the footprint, clear of its edges', () => {
    for (const u of rooftopUnits([square(2, 40, 100)])) {
      expect(u.x).toBeGreaterThan(100 + 1.5);
      expect(u.x).toBeLessThan(140 - 1.5);
      expect(u.z).toBeGreaterThan(1.5);
      expect(u.z).toBeLessThan(40 - 1.5);
    }
  });
});
