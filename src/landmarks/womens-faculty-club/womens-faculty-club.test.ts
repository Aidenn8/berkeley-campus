import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)("Women's Faculty Club on the shipped data", async () => {
  const built = await checkHall(lm, ['w24025450'], { near: 14_000, mid: 5_500, far: 1_500, draws: 5, shifted: 4 });
  const F = new Frame(256.6801, -3.365, (-0.542 * Math.PI) / 180, 99.78), roof = (u: number, v: number) => walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 99.78;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-8, 5.7, 14.5], [-8, 9.5, 12.4], [-18, 5.5, 12.4], [1.5, -7, 13.0]]) expect(Math.abs(roof(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.3);
    expect(colliderTop(built.colliders, F.x(-1.5, 12.2), F.z(-1.5, 12.2))! - 99.78).toBeCloseTo(6.2, 1);
  });
});
