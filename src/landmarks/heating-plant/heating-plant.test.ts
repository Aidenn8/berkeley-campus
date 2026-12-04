import { describe, expect, it } from 'vitest';
import lm, { F } from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Central Heating Plant on the shipped data', async () => {
  const built = await checkHall(lm, ['w28134905', 'w1228693172'], { near: 25_000, mid: 8_000, far: 2_500, draws: 5, shifted: 3 });
  const top = (u: number, v: number): number => (colliderTop(built.colliders, F.x(u, v), F.z(u, v)) ?? -1e3) - 70.24;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[0, -18, 13.1], [14, -10, 13.6], [4, -10, 15.8], [-5, 15, 11.15], [-18, 12, 8.2], [14, 16, 10.95], [-16, 4, 6.1]]) expect(Math.abs(top(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.45);
  });

  it('leaves the yard and the pavement before the front open', () => {
    for (const [u, v] of [[-14, -8], [19, -8], [24, 15]]) expect(top(u, v), `at ${u}, ${v}`).toBeLessThan(2);
  });
});
