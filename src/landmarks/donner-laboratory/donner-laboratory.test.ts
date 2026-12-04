import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Donner Laboratory on the shipped data', async () => {
  const built = await checkHall(lm, ['w24026114'], { near: 25_000, mid: 11_000, far: 4_000, draws: 5, shifted: 2 });
  const F = new Frame(120.8979, -284.5357, (-16.914 * Math.PI) / 180, 109.8);

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[5, 21.5, 16.8], [-10, 26, 14.8], [-23, 21.5, 14.6]]) expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 109.8 - h), `at ${u}, ${v}`).toBeLessThan(0.5);
    for (const [u, v, h] of [[-14, -14, 17.4], [0, -3, 17.4], [-14, -4, 17.2], [-4, 12, 12.7], [-15, 11, 5.7]]) expect(Math.abs(colliderTop(built.colliders, F.x(u, v), F.z(u, v))! - 109.8 - h), `at ${u}, ${v}`).toBeLessThan(0.4);
  });
});
