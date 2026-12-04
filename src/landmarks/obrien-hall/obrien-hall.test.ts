import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)("O'Brien Hall on the shipped data", async () => {
  const built = await checkHall(lm, ['w24025434', 'w109190447'], { near: 12_000, mid: 6_000, far: 2_500, draws: 5, shifted: 2 });
  const F = new Frame(-125, -251.5, (-17.169 * Math.PI) / 180, 97.43), top = (u: number, v: number) => colliderTop(built.colliders, F.x(u, v), F.z(u, v))! - 97.43;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[12, -10, 18.3], [10, 15, 19.75], [14.8, 36, 13.0]]) expect(Math.abs(top(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.3);
  });
});
