import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import { BASE, FN, FS } from './common';

describe.skipIf(!hasRealData)('Physics North and South on the shipped data', async () => {
  const built = await checkHall(lm, ['w24024500'], { near: 75_000, mid: 25_000, far: 9_000, draws: 10 });
  const walk = (f: typeof FS, u: number, v: number) => walkableHeight(built.walkables, f.x(u, v), f.z(u, v))! - BASE;

  it('has roofs to walk on at the height of the lidar surface', () => {
    // south hall: middle of the eastern tiles, gable lines; north hall: western tiles, ridge, sunk deck, tiles of the link
    for (const [u, v, h] of [[12, 4, 20.0], [11.5, -23, 21.5], [0, 25.5, 20.4]]) expect(Math.abs(walk(FS, u, v) - h)).toBeLessThan(0.3);
    for (const [u, v, h] of [[-9, 0, 20.6], [-5.9, 2, 22.0], [2, 19, 21.2], [20, 22, 20.1]]) expect(Math.abs(walk(FN, u, v) - h)).toBeLessThan(0.35);
  });

  it('climbs to the west doors of the north hall and the southern oak door in steps a walker can take', () => {
    const low = built.colliders.filter((c) => c.kind === 'box' && c.center[1] + c.half[1] < BASE + 5.3);
    const climb = (f: typeof FS, path: [number, number][], end: number) => {
      let last: number | null = null;
      for (const [u, v] of path) {
        const t = colliderTop(low, f.x(u, v), f.z(u, v));
        if (t === null) continue;
        if (last !== null) expect(Math.abs(t - last)).toBeLessThan(0.4);
        last = t;
      }
      expect(last! - BASE).toBeCloseTo(end, 1);
    };
    climb(FN, Array.from({ length: 40 }, (_, i) => [-15.4 + i * 0.09, 0]), 1.1);
    climb(FS, Array.from({ length: 70 }, (_, i) => [21.6 - i * 0.1, 15.96]), 5.1);
  });
});
