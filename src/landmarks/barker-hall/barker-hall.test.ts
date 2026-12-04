import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Barker Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24024683'], { near: 25_000, mid: 10_000, far: 3_500, draws: 5, shifted: 2 });
  const F = new Frame(-674.3786, -205.8801, (-5.094 * Math.PI) / 180, 68.72);

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[0, -13, 31], [0, 15, 30.3], [18, 0, 30.9], [-18, 0, 30.7]]) expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 68.72 - h), `at ${u}, ${v}`).toBeLessThan(0.4);
    expect(Math.abs(colliderTop(built.colliders, F.x(0, 0), F.z(0, 0))! - 68.72 - 34)).toBeLessThan(0.3);
    expect(Math.abs(colliderTop(built.colliders, F.x(-12.5, 19), F.z(-12.5, 19))! - 68.72 - 8.05)).toBeLessThan(0.1);
  });
});
