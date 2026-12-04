import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('McCone Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025437'], { near: 25_000, mid: 11_000, far: 4_500, draws: 5, shifted: 2 });
  const F = new Frame(-166.8316, -227.416, (-17.22 * Math.PI) / 180, 93.21), top = (u: number, v: number) => colliderTop(built.colliders, F.x(u, v), F.z(u, v))! - 93.21;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-12, 20, 24.5], [17, 10, 24.5], [2, 0, 28.25], [-14.5, -6, 20.3]]) expect(Math.abs(top(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.3);
  });

  it('has steps up to the south door', () => {
    const z = [37.9, 39.2, 39.6, 39.95, 40.3].map((v) => top(-0.9, v));
    expect(z[0]).toBeGreaterThan(4); // the balcony is over the landing
    for (let i = 2; i < z.length; i++) expect(z[i]).toBeLessThan(z[i - 1]);
  });
});
