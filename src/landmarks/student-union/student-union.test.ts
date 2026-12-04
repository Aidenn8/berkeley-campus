import { describe, expect, it } from 'vitest';
import lm, { L1, L2, L3 } from './index';
import { buildForTest, hasRealData } from '../sproul-hall/testctx';
import { commonChecks, footprintMisfit, stand, walk } from '../south/checks';

describe.skipIf(!hasRealData)('Student Union on the shipped data', async () => {
  const built = await buildForTest(lm);
  commonChecks(lm, built, { tris: 60000, far: 22000, calls: 20, farCalls: 12, lamps: [6, 12] });

  it('stands on the footprint of the building it replaces', () => {
    const [a, b, c, d] = footprintMisfit(built, 'Martin Luther King Jr. Student Union', 97);
    for (const m of [a, b, c, d]) expect(Math.abs(m)).toBeLessThan(18); // only the tall part, which the footprint's low wings surround
    expect(Math.abs(b)).toBeLessThan(2.5);
  });

  it('steps and ramp lead from Upper Sproul to the shop floor', () => {
    for (const v of [12, 20, 53, 60]) {
      const w = walk(built, [-40, v], [-45.8, v], stand(built, -40, v, 84));
      expect(w.max).toBeLessThanOrEqual(0.41);
      expect(w.end).toBeCloseTo(L2, 1);
    }
    const r = walk(built, [-43.5, 25], [-43.5, 50.5], stand(built, -43.5, 25, 84));
    expect(r.max).toBeLessThanOrEqual(0.41);
    expect(r.end).toBeCloseTo(L2, 1);
  });

  it('the outside stair climbs from Lower Sproul to the terrace', () => {
    const a = walk(built, [-99, 22.5], [-99, 44.6], stand(built, -99, 22.5, 80.5), 0.05);
    expect(a.max).toBeLessThanOrEqual(0.41);
    expect(Math.abs(a.end - L3)).toBeLessThan(0.3);
    expect(stand(built, -90, 20, 90)).toBeCloseTo(L3, 1);
    expect(Math.abs(stand(built, -110, 20) - L1)).toBeLessThan(0.3);
  });

  it('roofs stand at the lidar heights', () => {
    expect(Math.abs(stand(built, -65, 25) - 100.9)).toBeLessThan(0.8);
    expect(Math.abs(stand(built, -64, 43) - 107.2)).toBeLessThan(0.2);
    expect(Math.abs(stand(built, -90, 52) - 89.05)).toBeLessThan(0.2);
    expect(Math.abs(stand(built, -95, 60) - 88.4)).toBeLessThan(0.2);
  });
});
