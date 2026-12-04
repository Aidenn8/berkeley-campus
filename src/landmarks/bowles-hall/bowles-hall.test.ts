import { describe, expect, it } from 'vitest';
import hall, { flagstones } from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';
import { Frame } from '../halls/kit';

const BASE = 124.51;
const F = new Frame(417.8935, -141.8537, (22.92 * Math.PI) / 180, BASE);

describe('flagstones', () => {
  it('fill a walk with stones that keep their distance', () => {
    const stones = flagstones(10, 2.4), area = (r: [number, number][]) => Math.abs(r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * y; }, 0)) / 2;
    expect(stones.length).toBeGreaterThan(20);
    const sum = stones.reduce((s, { ring }) => s + area(ring), 0);
    expect(sum).toBeGreaterThan(10 * 2.4 * 0.6); expect(sum).toBeLessThan(10 * 2.4 * 1.1);
    for (const { ring } of stones) for (const [s, t] of ring) { expect(s).toBeGreaterThan(-1); expect(s).toBeLessThan(11); expect(Math.abs(t)).toBeLessThan(1.8); }
  });
});

describe.skipIf(!hasRealData)('Bowles Hall', () => {
  it('stands on its footprint, in budget, with roofs, tower and wings at the surveyed heights', async () => {
    const { colliders, levels } = await checkHall(hall, ['w24025052'], { near: 40_000, mid: 14_000, far: 5_500, draws: 8 });
    const top = (u: number, v: number) => colliderTop(colliders, ...F.xz(u, v))! - BASE;
    expect(Math.abs(top(12, -11.7) - 27.35)).toBeLessThan(0.6); // main ridge
    expect(Math.abs(top(30, -2) - 24.3)).toBeLessThan(0.6); // east wing
    expect(Math.abs(top(-10.3, 14) - 21.35)).toBeLessThan(0.6); // west wing
    expect(top(-9, -8)).toBeCloseTo(25.6, 1); // tower
    expect(top(-6.2, -5.1)).toBeCloseTo(29.8, 1); // its turret
    expect(top(-13.5, -2)).toBeCloseTo(20.2, 1); // flat block in the corner
    expect(top(-32, -8)).toBeCloseTo(15.4, 1); // annex
    expect(levels[0].box.max.y - BASE).toBeLessThan(39);
  });

  it('has an open arcade reached by the steps to the door', async () => {
    const { colliders } = await checkHall(hall, ['w24025052'], { near: 40_000, mid: 14_000, far: 5_500, draws: 8 });
    for (const [u, v, floor] of [[10, -4.8, 7.0], [10, -5.7, 7.7], [10, -6.5, 7.85], [10, -8, 7.85], [5, -8, 7.85], [20, -8, 7.85]]) {
      const [x, z] = F.xz(u, v);
      for (const c of colliders) {
        if (c.kind === 'cylinder' || colliderTop([c], x, z) === null) continue;
        const [lo, hi] = c.kind === 'box' ? [c.center[1] - c.half[1], c.center[1] + c.half[1]] : [c.yMin, c.yMax];
        expect(hi < BASE + floor + 0.2 || lo > BASE + floor + 2.2).toBe(true);
      }
    }
  });
});
