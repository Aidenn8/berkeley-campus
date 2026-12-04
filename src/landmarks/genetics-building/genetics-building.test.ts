import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Genetics and Plant Biology Building on the shipped data', async () => {
  const built = await checkHall(lm, ['w24024685'], { near: 20_000, mid: 6_000, far: 2_500, draws: 5 });
  const F = new Frame(-610.1045, -148.1732, (-4.45 * Math.PI) / 180, 73.86), roof = (u: number, v: number) => walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 73.86;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-20, 10, 12.5], [-20, 7.3, 13.9], [0, 10, 12.1], [0, -0.8, 18.5], [0, -12, 12], [-13.5, -12, 11.9], [-13.5, 0, 11]]) expect(Math.abs(roof(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.6);
  });
});
