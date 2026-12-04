import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Old Art Gallery on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025029'], { near: 24_000, mid: 8_000, far: 2_500, draws: 5, shifted: 2 });
  const F = new Frame(-73.089, 165.784, (-9.56 * Math.PI) / 180, 83.68);

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[1.6, -5, 13.0], [-4, 3, 10.3], [7, 3, 10.5], [5.5, 14, 11.2]])
      expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 83.68 - h), `at ${u}, ${v}`).toBeLessThan(0.4);
    expect((colliderTop(built.colliders, F.x(-6, -12), F.z(-6, -12)) ?? 0) - 83.68).toBeCloseTo(4.95, 1);
  });
});
