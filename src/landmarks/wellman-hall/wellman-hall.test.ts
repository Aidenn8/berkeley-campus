import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Wellman Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025041'], { near: 25_000, mid: 10_000, far: 3_500, draws: 5, shifted: 1.5 });
  const F = new Frame(-434.9816, -111.7041, (-16.316 * Math.PI) / 180, 80.05);

  it('has tiles, skylight and the cone of the round hall at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-20, -10, 15.8], [10, -10, 15.9], [24, -4, 14.5], [-10, -4, 19.8], [0, 3, 19.7], [0, 12, 15.2], [7, 9, 14.6], [-6, 9, 15.1]])
      expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 80.05 - h), `at ${u}, ${v}`).toBeLessThan(0.45);
  });

  it('is solid round the door and free in front of it', () => {
    expect(colliderTop(built.colliders, F.x(0, 13), F.z(0, 13))!).toBeGreaterThan(80.05 + 12);
    expect(colliderTop(built.colliders, F.x(0, 17), F.z(0, 17)) ?? 0).toBeLessThan(80.05 + 1.8);
  });
});
