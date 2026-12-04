import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Hesse Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025438'], { near: 12_000, mid: 4_000, far: 2_000, draws: 5 });
  const F = new Frame(-125, -251.5, (-17.169 * Math.PI) / 180, 97.43), top = (u: number, v: number) => colliderTop(built.colliders, F.x(u, v), F.z(u, v))! - 97.43;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-25, 2, 9.35], [-12, -9, 8.15], [-10, -16.9, 10.15], [-15, 15.7, 15.8]]) expect(Math.abs(top(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.3);
  });
});
