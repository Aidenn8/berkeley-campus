import { describe, expect, it } from 'vitest';
import hall from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';
import { Frame } from '../halls/kit';

const BASE = 89.05;
const F = new Frame(25.9792, 82.5384, (-17.103 * Math.PI) / 180, BASE);

describe.skipIf(!hasRealData)('Stephens Hall', () => {
  it('stands on its footprint, in budget, with its blocks, terraces and turrets at the surveyed heights', async () => {
    const { colliders, levels } = await checkHall(hall, ['w24025424'], { near: 32_000, mid: 13_000, far: 5_000, draws: 7 });
    const top = (u: number, v: number) => colliderTop(colliders, ...F.xz(u, v))! - BASE;
    expect(top(16, -28)).toBeCloseTo(18.8, 1); // north-east wing
    expect(top(0, -10)).toBeCloseTo(25.5, 1); // tall block
    expect(top(-4.25, -20.65)).toBeCloseTo(28.1, 1); // its corner turret
    expect(top(12, -8)).toBeCloseTo(22.7, 1); // rooms over the passage
    expect(top(-10, 10)).toBeCloseTo(16.3, 1); // south wing
    expect(top(-21, -8.6)).toBeCloseTo(16.3, 1); // round-ended bay
    expect(top(-17.2, 0)).toBeCloseTo(7.9, 1); // west terrace
    expect(top(1, 8)).toBeCloseTo(7.9, 1); // east deck
    expect(top(-10, 34)).toBeCloseTo(5.7, 1); // garage
    expect(levels[0].box.max.y - BASE).toBeLessThan(32);
  });

  it('can be walked through: court, vaulted passage, steps, landing over the glade', async () => {
    const { colliders } = await checkHall(hall, ['w24025424'], { near: 32_000, mid: 13_000, far: 5_000, draws: 7 });
    // every solid on the way ends at the floor or starts above a head
    const steps = [[-21.4, 7.3], [-14, 7.3], [-8, 7.3], [-5.8, 6.2], [-4.5, 4.9], [-2, 4.9]] as const;
    for (const [v, floor] of steps) {
      const [x, z] = F.xz(7.55, v);
      for (const c of colliders) {
        if (c.kind === 'cylinder') { expect(Math.hypot(x - c.center[0], z - c.center[1]) > c.radius + 0.3).toBe(true); continue; }
        const [lo, hi] = c.kind === 'box' ? [c.center[1] - c.half[1], c.center[1] + c.half[1]] : [c.yMin, c.yMax];
        if (colliderTop([c], x, z) === null) continue;
        expect(hi < BASE + floor + 0.25 || lo > BASE + floor + 2.2).toBe(true);
      }
    }
  });

  it('has the horseshoe stair from South Drive to the west court', async () => {
    const { colliders } = await checkHall(hall, ['w24025424'], { near: 32_000, mid: 13_000, far: 5_000, draws: 7 });
    const h = [[-29.4, -3.05], [-27.2, -3.8], [-25.6, -3.6]].map(([u, v]) => colliderTop(colliders, ...F.xz(u, v))! - BASE);
    expect(h[0]).toBeCloseTo(3.52, 1);
    expect(h[1]).toBeLessThan(h[0]);
    expect(h[2]).toBeLessThan(h[1]);
    expect(h[2]).toBeGreaterThan(1.7);
  });
});
