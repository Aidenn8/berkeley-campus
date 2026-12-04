import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Senior Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['w25887540'], { near: 20_000, mid: 7_000, far: 2_000, draws: 4, shifted: 5 });
  const F = new Frame(213.26, 19.4, (-27.354 * Math.PI) / 180, 98.1);
  const top = (u: number, v: number): number => (colliderTop(built.colliders, F.x(u, v), F.z(u, v)) ?? 0) - 98.1;

  it('has its roof at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-11, 0.25, 8.2], [3, -4, 5.7], [3, -2, 7.0], [-11, 4.5, 5.75], [10, 4.5, 5.7]])
      expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 98.1 - h), `at ${u}, ${v}`).toBeLessThan(0.35);
  });

  it('has steps up to the deck before the door', () => {
    let last = top(-13.6, 3.5);
    for (let v = 3.5; v > 0.5; v -= 0.06) { const t = top(-13.6, v); expect(t - last).toBeLessThan(0.3); last = t; }
    expect(last).toBeCloseTo(1.55, 1);
  });
});
