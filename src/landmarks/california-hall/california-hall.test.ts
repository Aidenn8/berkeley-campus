import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('California Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['California Hall'], { near: 45_000, mid: 14_000, far: 4_000, draws: 5 });
  const F = new Frame(-222.85, 21.315, (-17.262 * Math.PI) / 180, 82.06);

  it('has a walkable roof at the height of the lidar surface', () => {
    const ridge = walkableHeight(built.walkables, F.x(0, 0), F.z(0, 0));
    expect(Math.abs(ridge! - (82.06 + 19.27))).toBeLessThan(0.1);
    expect(colliderTop(built.colliders, F.x(-5, 10), F.z(-5, 10))).toBeCloseTo(82.06 + 13, 1);
  });

  it('climbs the west bank in steps a walker can take', () => {
    let last: number | null = null;
    for (let u = -28.1; u < -23.2; u += 0.2) {
      const t = colliderTop(built.colliders, F.x(u, -0.95), F.z(u, -0.95));
      if (t === null) continue;
      if (last !== null) expect(Math.abs(t - last)).toBeLessThan(0.4);
      last = t;
    }
    expect(last).not.toBeNull();
  });
});
