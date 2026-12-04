import { describe, expect, it } from 'vitest';
import lm, { DECK, F, STAIRS } from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Minor Hall Addition on the shipped data', async () => {
  const built = await checkHall(lm, ['r14526854'], { near: 25_000, mid: 9_000, far: 2_500, draws: 5, shifted: 2.5 }), BASE = 99.81;
  const top = (u: number, v: number, under = 1e3): number => (colliderTop(built.colliders.filter((c) => (c.kind === 'box' ? c.center[1] + c.half[1] : c.yMax) < BASE + under), F.x(u, v), F.z(u, v)) ?? -1e3) - BASE;

  it('has its roofs and plaza at the height of the lidar surface', () => {
    for (const [u, v, h] of [[-15, 6, 17.75], [18, 12, 17.75], [12, 6, 21.3], [23, 10, 13.4], [10, -10, 5.35], [-18, -10, 5.33], [10, 25, 5.33], [-19, 25, 5.32], [-5, -10.5, 5.32]]) expect(Math.abs(top(u, v) - h), `at ${u}, ${v}`).toBeLessThan(0.3);
  });

  it('leaves the court open under the bridge', () => {
    for (let v = -16; v < 1; v += 0.5) expect(top(-4.9, v, 4), `at ${v}`).toBeLessThan(2);
  });

  it('can be climbed to the plaza at both ends', () => {
    for (const [u0, u1, f, h] of STAIRS) {
      const u = (u0 + u1) / 2, n = 60; let last = top(u, f + (h - f) * 0.01);
      for (let i = 1; i <= n; i++) { const y = top(u, f + ((h - f) * 1.08 * i) / n, last + 0.5); expect(y - last, `at ${u}, ${i}`).toBeGreaterThan(-0.02); expect(y - last).toBeLessThan(0.3); last = y; }
      expect(last).toBeCloseTo(DECK, 1);
    }
  });
});
