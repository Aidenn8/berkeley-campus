import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Anthony Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025030'], { near: 14_000, mid: 5_000, far: 1_500, draws: 5, shifted: 1.5 });
  const F = new Frame(-33.191, 152.3011, (-19.579 * Math.PI) / 180, 86.64), roof = (u: number, v: number) => walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 86.64;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-5, 2, 6.35], [1, -6, 6.05], [0, 9, 5.75], [-5, 5, 5.55]]) expect(Math.abs(roof(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.3);
  });
  it('lets you walk under the pergola', () => {
    expect(colliderTop(built.colliders, F.x(-6.8, 8.6), F.z(-6.8, 8.6))! - 86.64).toBeCloseTo(1.1, 1);
  });
});
