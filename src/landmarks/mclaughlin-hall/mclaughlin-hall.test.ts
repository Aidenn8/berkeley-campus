import { describe, expect, it } from 'vitest';
import mclaughlin from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('McLaughlin Hall', () => {
  it('stands on its footprints, in budget, with porch, roofs and breezeway at the measured heights', async () => {
    const { colliders } = await checkHall(mclaughlin, ['w24025435', 'w109190447'], { near: 40_000, mid: 18_000, far: 6_000, draws: 5 });
    const a = (-17.071 * Math.PI) / 180, top = (u: number, v: number) => colliderTop(colliders, -108.71 + u * Math.cos(a) - v * Math.sin(a), -195.84 + u * Math.sin(a) + v * Math.cos(a))! - 93.17;
    // lidar over 93.17: flat roof, pavilion, porch, breezeway
    for (const [u, v, h] of [[-5, 0, 23.4], [16, 4, 27.1], [24.4, 3.65, 18.85], [15, -20, 17.4]]) expect(top(u, v)).toBeCloseTo(h, 1);
  });
});
