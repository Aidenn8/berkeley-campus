import { describe, expect, it } from 'vitest';
import hildebrand from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Hildebrand Hall', () => {
  it('stands on its footprint, in budget, with roof, panels, machine rooms and chimneys at the measured heights', async () => {
    const { colliders } = await checkHall(hildebrand, ['w24025035'], { near: 20_000, mid: 9_000, far: 3_500, draws: 3 });
    const a = (-17.296 * Math.PI) / 180, top = (u: number, v: number) => colliderTop(colliders, 185.3172 + u * Math.cos(a) - v * Math.sin(a), -60.4457 + u * Math.sin(a) + v * Math.cos(a))! - 101.13;
    // lidar over 101.13: roof, panels along the west side, machine room, its tower, a chimney
    for (const [u, v, h] of [[10, -20, 18.5], [-17.2, 0, 19.9], [4, -8, 22.2], [-11.5, -4, 25.8], [13, 17.7, 22.65]]) expect(top(u, v)).toBeCloseTo(h, 1);
  });
});
