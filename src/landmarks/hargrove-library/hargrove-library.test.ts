import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Hargrove Music Library on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025047'], { near: 10_000, mid: 4_000, far: 1_500, draws: 5 });
  const F = new Frame(150.285, 176.95, (-13.437 * Math.PI) / 180, 93.1), top = (u: number, v: number) => colliderTop(built.colliders, F.x(u, v), F.z(u, v))! - 93.1;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-8, 0, 14.4], [8, 10, 14.4], [1.5, 0, 16.35]]) expect(Math.abs(top(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.2);
  });
});
