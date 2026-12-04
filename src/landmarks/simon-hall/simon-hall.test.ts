import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Simon Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w27293997'], { near: 18_000, mid: 8_000, far: 2_500, draws: 5, shifted: 2.5 });
  const F = new Frame(445.3784, 238.6107, (-10.006 * Math.PI) / 180, 104.65), top = (u: number, v: number) => colliderTop(built.colliders, F.x(u, v), F.z(u, v))! - 104.65;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[10, 0, 27.1], [3.3, 2, 29.8], [16, 5, 29.8], [-16, 5, 8.3], [12, -20, 8.6]]) expect(Math.abs(top(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.4);
  });
});
