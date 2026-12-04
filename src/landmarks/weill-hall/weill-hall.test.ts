import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Weill Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24024679'], { near: 25_000, mid: 11_000, far: 5_000, draws: 5 });
  const F = new Frame(-477.4545, 76.1365, (-16.875 * Math.PI) / 180, 68.23);

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-10, 0, 32.3], [10, 0, 32.4], [-8.5, -43, 31], [-14, 10, 30]]) expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 68.23 - h), `at ${u}, ${v}`).toBeLessThan(0.5);
  });

  it('lets you walk in under the lattice up to the glass', () => {
    expect(colliderTop(built.colliders, F.x(9.7, -40.4), F.z(9.7, -40.4)) ?? 0).toBeGreaterThan(68.23 + 24);
  });
});
