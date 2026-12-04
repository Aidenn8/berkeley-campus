import { describe, expect, it } from 'vitest';
import lm, { F, L, STEPS } from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('2251 College on the shipped data', async () => {
  const built = await checkHall(lm, ['w109191426'], { near: 25_000, mid: 9_000, far: 2_500, draws: 5, shifted: 2.5 }), BASE = 102.34;
  const top = (u: number, v: number): number => (colliderTop(built.colliders, F.x(u, v), F.z(u, v)) ?? -1e3) - BASE;

  it('has its roofs at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-5.5, 0, 12.6], [-10, 0, 10.7], [0, 0, 10.2], [-8, 8, 11.35], [7, 0.5, 10.5]]) expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - BASE - h), `at ${u}, ${v}`).toBeLessThan(0.35);
    for (const [u, v, h] of [[8, -8, 8.57], [8, 8.5, 8.6]]) expect(Math.abs(top(u, v) - h)).toBeLessThan(0.3);
  });

  it('can be climbed from the pavement into the loggia', () => {
    const span = (c: (typeof built.colliders)[number]): [number, number] => (c.kind === 'box' ? [c.center[1] - c.half[1], c.center[1] + c.half[1]] : [c.yMin, c.yMax]);
    const free = (u: number, v: number, y: number): boolean => !built.colliders.some((c) => span(c)[0] < y + BASE && span(c)[1] > y + BASE && colliderTop([c], F.x(u, v), F.z(u, v)) !== null);
    let last = STEPS.y0;
    for (let u = STEPS.foot + 0.1; u < L.back - 0.3; u += 0.15) {
      const under = built.colliders.filter((c) => span(c)[1] < BASE + last + 0.5), h = (colliderTop(under, F.x(u, 0.45), F.z(u, 0.45)) ?? -1e3) - BASE;
      expect(Math.abs(h - last), `at ${u}`).toBeLessThan(0.36); expect(free(u, 0.45, h + 1.2), `free at ${u}`).toBe(true); last = h;
    }
    expect(last).toBeCloseTo(L.floor, 1);
  });
});
