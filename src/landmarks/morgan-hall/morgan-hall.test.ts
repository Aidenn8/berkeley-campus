import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Morgan Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24024680'], { near: 20_000, mid: 7_000, far: 2_500, draws: 5, shifted: 5 });
  const F = new Frame(-557.445, -134.4454, (-5.271 * Math.PI) / 180, 75.88), top = (u: number, v: number) => colliderTop(built.colliders, F.x(u, v), F.z(u, v))! - 75.88;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-10, 22, 17.6], [6, -24, 17.6], [-10, -15, 20.5], [3, 25, 8.95]]) expect(Math.abs(top(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.2);
  });
});
