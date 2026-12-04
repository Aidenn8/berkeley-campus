import { describe, expect, it } from 'vitest';
import lm from './index';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Starr Library on the shipped data', async () => {
  const built = await checkHall(lm, ['w24024349'], { near: 33_000, mid: 12_000, far: 3_500, draws: 6, shifted: 2.5 });
  const F = new Frame(-222.2, -162.37, (-16.605 * Math.PI) / 180, 85.73);
  const top = (u: number, v: number, below = 99): number => colliderTop(built.colliders.filter((c) => (c.kind === 'box' ? c.center[1] + c.half[1] : c.yMax) < 85.73 + below), F.x(u, v), F.z(u, v))! - 85.73;

  it('has a roof to walk on at the height of the lidar surface', () => {
    for (const [u, v, h] of [[0, 5, 21.1], [0, -9, 20.8], [-22, 0, 21.1], [24, 0, 20.4]]) expect(Math.abs(walkableHeight(built.walkables, F.x(u, v), F.z(u, v))! - 85.73 - h)).toBeLessThan(0.35);
  });

  it('leads from the hill over the bridge to the door, and from there down to the court and the Glade', () => {
    for (const v of [-20, -14, -8, -2, 3, 6]) expect(top(v < 0 ? 34.4 + (v + 20) * -0.14 : 31, v, 11)).toBeCloseTo(8.8, 2);
    const run = (u: number, v0: number, v1: number, y0: number, y1: number): void => {
      let last = y0;
      for (let v = v0; v1 > v0 ? v < v1 : v > v1; v += (v1 - v0) / 200) { const t = Math.max(top(u, v, 9.3), built.world.heightAt(F.x(u, v), F.z(u, v)) - 85.73); expect(Math.abs(t - last)).toBeLessThan(0.36); last = t; }
      expect(last).toBeCloseTo(y1, 0);
    };
    run(36, 6, 10, 8.8, 8.0); run(38.3, 7.5, 0, 8.0, 4.8); run(35, 13.8, 21, 4.4, 2.3);
  });
});
