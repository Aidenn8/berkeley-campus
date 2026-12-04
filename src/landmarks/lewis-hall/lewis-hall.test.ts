import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Lewis Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025034'], { near: 16_000, mid: 6_000, far: 2_500, draws: 5 });
  const F = new Frame(233.56, -103.7321, (-39.07 * Math.PI) / 180, 104.69), roof = (u: number, v: number) => walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 104.69;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-6, -10, 20.2], [10, -10, 20.7], [0, -33, 19.5], [-8, 25.5, 12.2]]) expect(Math.abs(roof(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.7);
    expect(Math.abs(colliderTop(built.colliders, F.x(8, 15), F.z(8, 15))! - 104.69 - 13.7)).toBeLessThan(0.3);
  });
});
