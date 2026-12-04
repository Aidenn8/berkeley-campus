import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Durant Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025026'], { near: 45_000, mid: 14_000, far: 4_000, draws: 5 });
  const F = new Frame(-201.885, 90.605, (-16.03 * Math.PI) / 180, 80.7);
  const top = (u: number, v: number) => colliderTop(built.colliders, F.x(u, v), F.z(u, v));

  it('has tiles to walk on at the height of the lidar surface and a curb round the skylight', () => {
    for (const [u, v, h] of [[9, 0, 16.2], [0, 10, 15.95], [-11, 4, 15.2]]) expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 80.7 - h)).toBeLessThan(0.2);
    expect(top(0, 0)! - 80.7).toBeCloseTo(18.0, 1);
  });

  it('climbs to both doors in steps a walker can take', () => {
    const low = built.colliders.filter((c) => c.kind === 'box' && c.center[1] + c.half[1] < 84);
    for (const e of [-1, 1]) {
      let last: number | null = null;
      for (let v = 15.3; v > 12.65; v -= 0.1) {
        const t = colliderTop(low, F.x(0, e * v), F.z(0, e * v));
        if (t === null) continue;
        if (last !== null) expect(Math.abs(t - last)).toBeLessThan(0.4);
        last = t;
      }
      expect(last! - 80.7).toBeCloseTo(2.55, 1);
    }
  });
});
