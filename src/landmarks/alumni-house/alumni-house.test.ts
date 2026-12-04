import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Alumni House on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025427'], { near: 12_000, mid: 4_000, far: 1_200, draws: 5 });
  const F = new Frame(-302.0833, 257.7591, (-9.206 * Math.PI) / 180, 73.35), top = (u: number, v: number) => colliderTop(built.colliders, F.x(u, v), F.z(u, v))! - 73.35;

  it('has its roofs at the height of the lidar surface', () => {
    expect(Math.abs(top(-22, 0) - 6.85)).toBeLessThan(0.1);
    expect(Math.abs(top(-8, 8) - 6.65)).toBeLessThan(0.1);
    for (const [u, v, h] of [[5, -2, 9.3], [5, 5, 8.6], [5, 12, 8], [5, 20, 8.6]]) expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 73.35 - h), `at ${u}, ${v}`).toBeLessThan(0.2);
  });
});
