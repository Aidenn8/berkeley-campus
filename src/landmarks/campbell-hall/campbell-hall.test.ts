import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Campbell Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w24024499'], { near: 25_000, mid: 10_000, far: 4_500, draws: 5, shifted: 2.5 });
  const F = new Frame(63.22, -102.0166, (-17.403 * Math.PI) / 180, 102.12), top = (u: number, v: number) => colliderTop(built.colliders, F.x(u, v), F.z(u, v))! - 102.12;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[1, -18, 27.4], [1, -15.5, 29.0], [1, -12, 28.0]]) expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 102.12 - h), `at ${u}, ${v}`).toBeLessThan(0.5);
    for (const [u, v, h] of [[1, 4, 25.3], [-14, 1, 21.5], [1, 15, 21.5], [5, -3, 28.5], [14, 5, 25.1]]) expect(Math.abs(top(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.5);
  });

  it('can be walked through the loggia and over the terrace', () => {
    for (const u of [-10, -4, 2]) expect(Math.abs(top(u, -17.6) - 26)).toBeLessThan(4); // roofed
    expect(built.colliders.some((c) => c.kind === 'box' && Math.abs(c.center[1] + c.half[1] - 102.12 - 1.13) < 0.02)).toBe(true);
  });
});
