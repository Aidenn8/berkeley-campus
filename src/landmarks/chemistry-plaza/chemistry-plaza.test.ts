import { describe, expect, it } from 'vitest';
import plaza from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Chemistry Plaza', () => {
  it('has its kiosk, basin and round planters where the lidar has them', async () => {
    const { colliders } = await checkHall(plaza, [], { near: 3_500, mid: 900, far: 300, draws: 3 });
    const a = (-17.296 * Math.PI) / 180, top = (u: number, v: number) => colliderTop(colliders, 185.3172 + u * Math.cos(a) - v * Math.sin(a), -60.4457 + u * Math.sin(a) + v * Math.cos(a))! - 101.13;
    // lidar over 101.13 in Hildebrand Hall's frame: kiosk, rim of the basin, walls of the two planters
    for (const [u, v, h] of [[30, -13, 10], [36.8, -23, 5.93], [27, 0, 6.85], [24.6, -34.2, 6.5]]) expect(top(u, v)).toBeCloseTo(h, 0);
  });
});
