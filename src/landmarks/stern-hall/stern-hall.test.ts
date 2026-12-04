import { describe, expect, it } from 'vitest';
import lm, { F } from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Stern Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w473599694'], { near: 25_000, mid: 10_000, far: 3_500, draws: 5, shifted: 2.5 }), BASE = 126.77;
  const top = (u: number, v: number): number => (colliderTop(built.colliders, F.x(u, v), F.z(u, v)) ?? -1e3) - BASE;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[40, -8, 14.2], [0, -8, 14.2], [-45, -23, 14.3], [-30, -24, 13.05], [9, 12, 11.65], [-25, 5, 11.7], [56, 10, 14.8], [56, 36, 11.6], [-21, -12, 17.7], [48.8, -8.5, 14.3]]) expect(Math.abs(top(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.55);
  });

  it('leaves the car court, the porch and the garden between the wings open', () => {
    for (const [u, v] of [[30, 4], [40, 10], [48, 10], [-5, 5], [63.5, 10]]) expect(top(u, v), `at ${u}, ${v}`).toBeLessThan(9);
    const low = built.colliders.filter((c) => (c.kind === 'box' ? c.center[1] - c.half[1] : c.yMin) < BASE + 6); expect((colliderTop(low, F.x(51.3, -3), F.z(51.3, -3)) ?? -1e3) - BASE).toBeLessThan(4);
  });
});
