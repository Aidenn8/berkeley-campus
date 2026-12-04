import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Hilgard Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025040'], { near: 34_000, mid: 12_000, far: 4_500, draws: 5, shifted: 2.5 });
  const F = new Frame(-487.6258, -134.6142, (-5.4 * Math.PI) / 180, 80.24);
  const top = (u: number, v: number): number => (colliderTop(built.colliders, F.x(u, v), F.z(u, v)) ?? 0) - 80.24;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-7, 0, 17.8], [0, 5, 15.4], [2, -12, 14.2], [-12, -24.5, 16.2], [5, -40, 15.0], [5, 41, 14.7], [8, -32, 15.5], [10, 38, 15.8]])
      expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 80.24 - h), `at ${u}, ${v}`).toBeLessThan(0.7);
    expect(top(-17.6, 10)).toBeCloseTo(16.95, 1);
  });

  it('can be entered up the steps between the lamps', () => {
    let last = top(-23.3, 1.25);
    for (let u = -23.3; u < -18.5; u += 0.06) { const t = Math.min(top(u, 1.25), 14) === 14 ? last : top(u, 1.25); expect(t - last).toBeLessThan(0.3); last = t; }
    expect(last).toBeCloseTo(3.6, 1);
  });
});
