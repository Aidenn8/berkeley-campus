import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Minor Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24024672'], { near: 20_000, mid: 8_000, far: 4_000, draws: 5, shifted: 2 });
  const F = new Frame(272.955, 62.76, (-4.763 * Math.PI) / 180, 103.12);

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-8, 0, 19.8], [7, -10, 19.8], [4.9, -30, 17.2], [-7.5, -26, 18.1], [4.5, 29.5, 17.7]])
      expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 103.12 - h), `at ${u}, ${v}`).toBeLessThan(0.5);
  });
});
