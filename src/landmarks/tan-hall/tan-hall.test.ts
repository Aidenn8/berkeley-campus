import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Tan Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24024503'], { near: 24_000, mid: 8_000, far: 3_000, draws: 5, shifted: 2.6 });
  const F = new Frame(120.0879, -117.775, (-16.241 * Math.PI) / 180, 104.34), roof = (u: number, v: number) => walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 104.34;

  it('has its roof at the height of the lidar surface', () => {
    for (const [u, v, h] of [[0, -19, 27.7], [0, -13, 32.3], [-13, 3, 27.1], [-8, 5, 31.0], [0, 8, 34.5]]) expect(Math.abs(roof(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.6);
  });
});
