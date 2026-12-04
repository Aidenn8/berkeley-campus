import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Mulford Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24024684'], { near: 24_000, mid: 8_000, far: 3_500, draws: 5, shifted: 1.8 });
  const F = new Frame(-586.2871, -63.6936, (-5.029 * Math.PI) / 180, 73.78), roof = (u: number, v: number) => walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 73.78;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[0, 7.7, 21.7], [0, 13, 18.9], [-35, 0, 17.9], [-28.3, -5, 21.5], [34, 0, 18.1], [0, 1, 18.0]]) expect(Math.abs(roof(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.4);
  });
});
