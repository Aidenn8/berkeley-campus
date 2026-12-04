import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Haviland Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025038'], { near: 50_000, mid: 15_000, far: 4_000, draws: 6 });
  const F = new Frame(-286.209, -183.159, (-17.686 * Math.PI) / 180, 85.19);

  it('has roofs to walk on at the height of the lidar surface', () => {
    for (const [u, v, h] of [[0, 20, 15.9], [9, 0, 17.1], [0, 0, 22.05], [-9, -20, 14.4]]) expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 85.19 - h)).toBeLessThan(0.25);
  });

  it('climbs the brick flight to the door, each tread above the ground', () => {
    const low = built.colliders.filter((c) => c.kind === 'box' && c.center[1] + c.half[1] < 87);
    let last: number | null = null;
    for (let u = -25.4; u < -11; u += 0.1) {
      const t = colliderTop(low, F.x(u, 0), F.z(u, 0))!;
      expect(t).toBeGreaterThan(built.world.heightAt(F.x(u, 0), F.z(u, 0)) - 0.02);
      if (last !== null) expect(t - last).toBeLessThan(0.2);
      last = t;
    }
    expect(last! - 85.19).toBeCloseTo(0.52, 2);
  });
});
