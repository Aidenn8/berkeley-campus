import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Creekside Center on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025425'], { near: 25_000, mid: 10_000, far: 3_500, draws: 5, shifted: 2 });
  const F = new Frame(-300.725, 193.635, (-2.325 * Math.PI) / 180, 73.46);

  it('has its low roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-16.5, -5, 9.2], [-13.5, -2, 8.7], [-7, -7, 6.15], [3.5, 0, 10.1], [0, -7, 9.6], [14, 6, 9.9], [10, -3, 8.9]]) expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 73.46 - h), `at ${u}, ${v}`).toBeLessThan(0.3);
    expect(colliderTop(built.colliders, F.x(5, -5), F.z(5, -5))! - 73.46).toBeCloseTo(11.2, 1);
  });

  it('leaves the plaza before the door open', () => {
    for (const [u, v] of [[12, 0], [14, -3], [17, -7]]) expect((colliderTop(built.colliders, F.x(u, v), F.z(u, v)) ?? -1e3) - 73.46).toBeLessThan(3.6);
  });
});
