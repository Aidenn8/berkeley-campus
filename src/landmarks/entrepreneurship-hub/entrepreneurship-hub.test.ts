import { describe, expect, it } from 'vitest';
import lm, { F, T } from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Haas Entrepreneurship Hub on the shipped data', async () => {
  const built = await checkHall(lm, ['w118112324'], { near: 25_000, mid: 9_000, far: 2_500, draws: 5, shifted: 4.6 }), BASE = 110.8;
  const walk = (u: number, v: number): number => (walkableHeight(built.walkables, F.x(u, v), F.z(u, v)) ?? -1e3) - BASE, top = (u: number, v: number, under = 1e3): number => (colliderTop(built.colliders.filter((c) => (c.kind === 'box' ? c.center[1] + c.half[1] : c.yMax) < BASE + under), F.x(u, v), F.z(u, v)) ?? -1e3) - BASE;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[0, -2, 11.85], [0, -5, 10.2], [0, 1.5, 10.2], [5.5, 3, 11.2], [5.5, -6.5, 11.2], [-3.2, 4, 12], [-5, 5, 10.2]]) expect(Math.abs(walk(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.45);
    for (const [u, v, h] of [[-11, 1.5, 6.44], [-11, -2.8, 9.34]]) expect(Math.abs(top(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.3);
  });

  it('can be entered from the pavement by the two flights and the ramp', () => {
    let last = T.foot; for (let u = T.a - 0.1; u > 0.8; u -= 0.15) { const h = Math.max(top(u, 4.4, last + 0.5), walk(u, 4.4)); expect(Math.abs(h - last), `at ${u}`).toBeLessThan(0.3); last = h; }
    expect(last).toBeCloseTo(T.floor, 1);
  });
});
