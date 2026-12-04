import { describe, expect, it } from 'vitest';
import lm, { BEAR, PLANTERS, STAIR } from './index';
import { buildForTest, hasRealData } from '../sproul-hall/testctx';
import { toU, toV } from '../sproul-hall/frame';
import { commonChecks, stand, walk } from '../south/checks';

describe.skipIf(!hasRealData)('Lower Sproul on the shipped data', async () => {
  const built = await buildForTest(lm);
  commonChecks(lm, built, { tris: 60000, far: 26000, calls: 18, farCalls: 10, lamps: [8, 14] });

  it('steps and ramp climb to Upper Sproul without a jump', () => {
    for (const v of [-2, -0.9, 0.5, -14, -13.2]) {
      const w = walk(built, [STAIR.u0 - 2, v], [STAIR.u1 + 2, v], stand(built, STAIR.u0 - 2, v));
      expect(w.max, `v ${v}`).toBeLessThanOrEqual(0.41);
      expect(Math.abs(w.end - 83.3)).toBeLessThan(0.2);
    }
    // the zigzag: up the first leg, round the tip of a bed, down to the stairs' landing and on
    let y = stand(built, -73.2, -2.4);
    for (const [a, b] of [[[-73.2, -2.4], [-71.5, -11.9]], [[-71.5, -11.9], [-69, -11.9]], [[-69, -11.9], [-67.2, -3]], [[-67.2, -3], [-64.6, -2.9]], [[-64.6, -2.9], [-63.1, -11.9]], [[-63.1, -11.9], [-60.5, -11.9]], [[-60.5, -11.9], [-59.1, -2.9]]] as [[number, number], [number, number]][]) {
      const w = walk(built, a, b, y);
      expect(w.max).toBeLessThanOrEqual(0.41);
      y = w.end;
    }
    expect(Math.abs(y - 83.35)).toBeLessThan(0.15);
  });

  it('no step lies under the terrain', () => {
    for (let u = STAIR.u0 + 0.1; u < STAIR.u1; u += 0.4) for (const v of [-14, -12, -8, -4, -2, 0]) expect(stand(built, u, v)).toBeGreaterThan(stand({ ...built, colliders: [], walkables: [] }, u, v) + 0.005);
  });

  it('planters stand round real trees and the bear on its column', () => {
    const t = built.world.trees;
    for (const [u, v] of PLANTERS) {
      let best = Infinity;
      for (let i = 0; i < t.count; i++) best = Math.min(best, Math.hypot(toU(t.x[i], t.z[i]) - u, toV(t.x[i], t.z[i]) - v));
      expect(best).toBeLessThan(2.2);
    }
    expect(built.colliders.some((c) => c.kind === 'box' && Math.hypot(toU(c.center[0], c.center[2]) - BEAR[0], toV(c.center[0], c.center[2]) - BEAR[1]) < 0.1 && c.center[1] + c.half[1] > 86)).toBe(true);
  });
});
