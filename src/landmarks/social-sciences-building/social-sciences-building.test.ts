import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Social Sciences Building on the shipped data', async () => {
  const built = await checkHall(lm, ['r11307389'], { near: 32_000, mid: 16_000, far: 6_000, draws: 5, newer: ['w1034706054'] });
  const F = new Frame(-10.7218, 213.6791, (-9.136 * Math.PI) / 180, 86.82), top = (u: number, v: number) => colliderTop(built.colliders, F.x(u, v), F.z(u, v));

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-40, 8, 35.2], [0, 8, 36.8], [30, 9, 38.7], [10, -12, 7.5], [-24, -8, 7.5], [-7, -18, 9.15]]) expect(Math.abs(top(u, v)! - 86.82 - h), `at ${u}, ${v}`).toBeLessThan(0.3);
  });

  it('leaves the court behind the gateway open', () => {
    for (const v of [-11, -8, -4]) expect(top(-7, v)).toBeNull();
  });
});
