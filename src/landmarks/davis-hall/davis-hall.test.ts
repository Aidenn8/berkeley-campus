import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Davis Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24024351'], { near: 20_000, mid: 5_000, far: 2_000, draws: 5 });
  const F = new Frame(-41.3292, -272.2552, (-16.244 * Math.PI) / 180, 102.16), top = (u: number, v: number) => colliderTop(built.colliders, F.x(u, v), F.z(u, v))! - 102.16;

  it('has its walls, ridges and middle at the height of the lidar surface', () => {
    for (const [u, v, h] of [[10, 15, 26.6], [0, 5.5, 30.0], [-32, 1, 27.6]]) expect(Math.abs(top(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.7);
  });
  it('can be walked on at both ends', () => {
    for (const [u, v] of [[-33.5, -8], [30, 5]]) expect(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 102.16).toBeCloseTo(5.61, 1);
  });
});
