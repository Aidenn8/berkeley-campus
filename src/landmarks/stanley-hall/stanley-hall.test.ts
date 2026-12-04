import { describe, expect, it } from 'vitest';
import stanley from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Stanley Hall', () => {
  it('stands on its footprint, in budget, with terraces and tower at the measured heights', async () => {
    const { colliders } = await checkHall(stanley, ['w24025051'], { near: 40_000, mid: 18_000, far: 6_000, draws: 4 });
    const a = (-18.032 * Math.PI) / 180, top = (u: number, v: number) => colliderTop(colliders, 149.9403 + u * Math.cos(a) - v * Math.sin(a), -218.4389 + u * Math.sin(a) + v * Math.cos(a))! - 108.05;
    // lidar over 108.05: west roof, two terraces, glass hall, north block, south-east corner, curved wall
    for (const [u, v, h] of [[-28, 0, 15.65], [-18, 0, 20.3], [-5, 0, 25.05], [-8, 15, 19.85], [18, -24, 38.1], [26, 28, 29.7], [32, 10, 20.35]]) expect(top(u, v)).toBeCloseTo(h, 1);
  });
});
