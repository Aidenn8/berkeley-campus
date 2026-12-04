import { describe, expect, it } from 'vitest';
import soda from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Soda Hall', () => {
  it('stands on its footprint, in budget, stepping down to the north at the measured heights', async () => {
    const { colliders } = await checkHall(soda, ['w280300979'], { near: 40_000, mid: 16_000, far: 5_000, draws: 4 });
    const a = (-9.849 * Math.PI) / 180, top = (u: number, v: number) => colliderTop(colliders, -81.6568 + u * Math.cos(a) - v * Math.sin(a), -400.3647 + u * Math.sin(a) + v * Math.cos(a))! - 108.93;
    // lidar over 108.93
    for (const [v, h] of [[-24.5, 4.2], [-18, 8.2], [-12, 12.3], [-7, 16.4], [0, 20.6], [13, 24.4]]) expect(top(3, v)).toBeCloseTo(h, 0);
  });
});
