import { describe, expect, it } from 'vitest';
import hall from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';
import { Frame } from '../halls/kit';

const BASE = 85.38;
const F = new Frame(-25.6563, 127.3393, (-17.094 * Math.PI) / 180, BASE);

describe.skipIf(!hasRealData)('Philosophy Hall', () => {
  it('stands on its footprint, in budget, with every roof and the porch steps at the surveyed heights', async () => {
    const { colliders, levels } = await checkHall(hall, ['w24025422'], { near: 22_000, mid: 6_000, far: 2_500, draws: 7 });
    const top = (u: number, v: number) => colliderTop(colliders, ...F.xz(u, v))! - BASE;
    expect(top(21, -10)).toBeCloseTo(19.2, 1); // tall block
    expect(top(0, -8)).toBeCloseTo(17.1, 1); // west part
    expect(top(14.65, -15.25)).toBeCloseTo(22, 1); // turret
    expect(top(-15, -6)).toBeCloseTo(12.9, 1); // low wing, upper storey
    expect(top(-15, 0)).toBeCloseTo(10, 1); // its deck
    expect(top(12, 0)).toBeCloseTo(17, 1); // link
    expect(Math.abs(top(8, 12.1) - 21.1)).toBeLessThan(0.4); // ridge of the gable
    expect(top(12, -15)).toBeGreaterThan(19); // tower over the porch
    expect(top(12, -16.3)).toBeCloseTo(8.7, 1); // top step
    expect(top(12, -19.2)).toBeLessThan(7.6); // foot of the steps
    expect(levels[0].box.max.y - BASE).toBeLessThan(23.5);
  });
});
