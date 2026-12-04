import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Bancroft Library on the shipped data', async () => {
  const built = await checkHall(lm, ['w24024508'], { near: 25_000, mid: 11_000, far: 4_000, draws: 5, shifted: 2 });
  const F = new Frame(-92.8082, -19.807, (-17.048 * Math.PI) / 180, 89.6);

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[16, 5, 21.1], [-12, 5, 20.7], [5, 22, 20.5], [5, -25, 20.7], [11, 5, 22.6]]) expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 89.6 - h), `at ${u}, ${v}`).toBeLessThan(0.5);
    for (const [u, v, h] of [[-18, 5, 11], [-17, 20, 12], [-17, 26, 5.6], [4, 0, 26.4]]) expect(Math.abs(colliderTop(built.colliders, F.x(u, v), F.z(u, v))! - 89.6 - h), `at ${u}, ${v}`).toBeLessThan(0.4);
  });

  it('has steps up to its door', () => {
    expect(colliderTop(built.colliders, F.x(23, -1.65), F.z(23, -1.65))! - 89.6).toBeCloseTo(5.75, 1);
  });
});
