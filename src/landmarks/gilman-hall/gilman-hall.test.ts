import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Gilman Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24025037'], { near: 55_000, mid: 18_000, far: 6_000, draws: 7 });
  const B = 100.03, F = new Frame(132.545, -63.886, (-16.12 * Math.PI) / 180, B);

  it('has a roof to walk on at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-5.5, 2, 18.35], [-6, -23.3, 19.7], [4, 26.5, 18.3]]) expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - B - h)).toBeLessThan(0.25);
    expect(colliderTop(built.colliders, F.x(1, 0), F.z(1, 0))! - B).toBeCloseTo(19.45, 1);
  });

  it('climbs to the west door from both sides in steps a walker can take', () => {
    const low = built.colliders.filter((c) => c.kind === 'box' && c.center[1] + c.half[1] < B + 5.6);
    const path: [number, number][] = [];
    for (let v = 6; v > 1; v -= 0.1) path.push([-11.5, v]);
    for (let u = -11.5; u < -8.4; u += 0.1) path.push([u, 1]);
    for (const e of [-1, 1]) {
      let last: number | null = null;
      for (const [u, v] of path) {
        const t = colliderTop(low, F.x(u, e * v), F.z(u, e * v));
        if (t === null) continue;
        if (last !== null) expect(Math.abs(t - last)).toBeLessThan(0.4);
        last = t;
      }
      expect(last! - B).toBeCloseTo(5.5, 1);
    }
  });
});
