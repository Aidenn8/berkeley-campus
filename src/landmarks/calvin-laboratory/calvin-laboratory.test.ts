import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Calvin Laboratory on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025046'], { near: 25_000, mid: 9_000, far: 3_000, draws: 5 });
  const F = new Frame(342.9797, 113.4797, (17.401 * Math.PI) / 180, 107.79);

  it('has its ring of roof at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-14, 0, 16.2], [14, 0, 16.2], [0, 14, 16.6], [0, -16, 15.1]]) expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 107.79 - h), `at ${u}, ${v}`).toBeLessThan(0.45);
  });

  it('carries its canopy all the way round, clear of heads', () => {
    for (const [u, v] of [[0, -19.4], [19.4, 0], [0, 19.6], [-19.4, 0]]) expect(colliderTop(built.colliders, F.x(u, v), F.z(u, v))! - 107.79).toBeCloseTo(5.2, 1);
  });
});
