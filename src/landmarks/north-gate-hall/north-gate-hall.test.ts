import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('North Gate Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025048'], { near: 30_000, mid: 12_000, far: 4_000, draws: 6, shifted: 1.5 });
  const F = new Frame(-157.7113, -311.6118, (-9.552 * Math.PI) / 180, 97.71);

  it('has every roof at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-24, -15, 9.1], [-27, -8, 7.6], [-21, -2.2, 7.6], [-8, -15, 12.5], [2, -11, 10.5], [5, -18, 11.0], [12, 0, 12.1], [8, 4, 10.3], [23, -10, 14.4], [27, 0, 12.4], [23, 0, 12.8], [-22, 5, 6.75], [-24, 15, 9.1], [-18, 18, 6.8], [-8, 18, 7.6]])
      expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 97.71 - h), `at ${u}, ${v}`).toBeLessThan(0.4);
  });

  it('leaves the court open and has steps up to the west door', () => {
    for (const [u, v] of [[-8, 0], [3.9, 9], [-3, 8]]) expect(colliderTop(built.colliders, F.x(u, v), F.z(u, v)) ?? 0).toBeLessThan(97.71 + 4.3);
    let last = colliderTop(built.colliders, F.x(-37, -9.8), F.z(-37, -9.8))!;
    for (let u = -37; u < -29.2; u += 0.1) { const t = colliderTop(built.colliders, F.x(u, -9.8), F.z(u, -9.8))!; expect(t - last).toBeLessThan(0.3); last = t; }
    expect(last).toBeCloseTo(97.71 + 1.25, 1);
  });
});
