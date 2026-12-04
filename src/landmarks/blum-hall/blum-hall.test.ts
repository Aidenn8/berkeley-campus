import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Blum Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025049', 'w220721651'], { near: 25_000, mid: 10_000, far: 4_000, draws: 5, shifted: 1.5 });
  const F = new Frame(-90.5951, -327.8008, (-9.68 * Math.PI) / 180, 104.4);

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-10, -2, 14.2], [10, -2, 19.4], [10, 4, 16.5], [-10, 4, 11.4], [-28.5, 10, 13.5], [-24, 10, 11.5], [-33, 10, 11.5]]) expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 104.4 - h), `at ${u}, ${v}`).toBeLessThan(0.4);
  });

  it('joins the two buildings with a footbridge', () => {
    expect(colliderTop(built.colliders, F.x(-20.8, 2.5), F.z(-20.8, 2.5))! - 104.4).toBeCloseTo(8, 1);
  });
});
