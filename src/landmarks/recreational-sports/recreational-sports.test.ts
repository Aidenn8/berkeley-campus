import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Recreational Sports Facility on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025442'], { near: 14_000, mid: 5_000, far: 1_800, draws: 5, shifted: 2.5 });
  const F = new Frame(-430.2921, 379.9716, (-8.949 * Math.PI) / 180, 70.31), top = (u: number, v: number) => colliderTop(built.colliders, F.x(u, v), F.z(u, v))! - 70.31;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-5, 10, 21.5], [-5, -15, 14.8], [-5, -28, 10.2], [41, 0, 14.7]]) expect(Math.abs(top(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.3);
  });
});
