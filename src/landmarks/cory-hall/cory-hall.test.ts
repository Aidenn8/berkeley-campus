import { describe, expect, it } from 'vitest';
import cory from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Cory Hall', () => {
  it('stands on its footprint, in budget, with roof, courtyard and keystones at the measured heights', async () => {
    const { colliders } = await checkHall(cory, ['r18935'], { near: 42_000, mid: 18_000, far: 6_000, draws: 3 });
    const a = (-14.498 * Math.PI) / 180, top = (u: number, v: number) => colliderTop(colliders, 20.0088 + u * Math.cos(a) - v * Math.sin(a), -334.2323 + u * Math.sin(a) + v * Math.cos(a))! - 103.94;
    // lidar over 103.94
    expect(top(0, 20)).toBeCloseTo(31.35, 1);
    expect(top(-6, 0)).toBeCloseTo(11, 0);
    for (const [u, v] of [[-20.8, 28.3], [-34.5, 15.4], [15.2, -25.7], [-15.6, -28.1]]) expect(top(u, v)).toBeGreaterThan(36);
  });
});
