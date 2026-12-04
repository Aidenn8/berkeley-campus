import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('University House on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025039'], { near: 26_000, mid: 9_000, far: 3_000, draws: 5, shifted: 6 });
  const F = new Frame(-391.1913, -267.6259, (-9.32 * Math.PI) / 180, 91.21);
  const top = (u: number, v: number): number => (colliderTop(built.colliders, F.x(u, v), F.z(u, v)) ?? 0) - 91.21;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-9, 4, 13.3], [10, 1.5, 12.9], [-9, 11.5, 12.9], [0, 10, 12.5], [8.5, -9, 13.6]])
      expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 91.21 - h), `at ${u}, ${v}`).toBeLessThan(0.5);
    expect(top(-12.5, 4.3)).toBeCloseTo(7.2, 1);
  });

  it('has steps up to the porch', () => {
    let last = top(0.1, 15.3);
    for (let v = 15.3; v > 12.6; v -= 0.06) { const t = top(0.1, v); expect(t - last).toBeLessThan(0.3); last = t; }
    expect(last).toBeCloseTo(2.4, 1);
  });
});
