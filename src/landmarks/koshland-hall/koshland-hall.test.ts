import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Koshland Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24024682'], { near: 25_000, mid: 9_000, far: 3_500, draws: 5, shifted: 2.5 });
  const F = new Frame(-622.548, -202.8169, (-3.972 * Math.PI) / 180, 72.62), roof = (u: number, v: number) => walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 72.62;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-12, 25, 21.2], [-12, 21.6, 23.1], [1, 25, 21.2], [1, 15, 27], [20, 11.5, 20.9], [20, -10, 21.3], [23, 0.5, 20.7], [1, -24, 21.5]]) expect(Math.abs(roof(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.6);
  });
});
