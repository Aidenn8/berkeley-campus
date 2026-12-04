import { describe, expect, it } from 'vitest';
import lm, { CANOPY } from './index';
import { buildForTest, hasRealData } from '../sproul-hall/testctx';
import { commonChecks, stand, walk } from '../south/checks';

describe.skipIf(!hasRealData)('Bancroft entrance on the shipped data', async () => {
  const built = await buildForTest(lm);
  commonChecks(lm, built, { tris: 30000, far: 9000, calls: 12, farCalls: 8, lamps: [2, 8] });

  it('you can walk from the crossing into the plaza between the bollards, and along Bancroft Way', () => {
    let w = walk(built, [-34, 85], [-34, 60], stand(built, -34, 85, 84));
    expect(w.max).toBeLessThan(0.3);
    w = walk(built, [-60, 81], [22, 79], stand(built, -60, 81, 84));
    expect(w.max).toBeLessThan(0.3);
  });

  it('the canopy stands clear over the planter and its ledge can be sat on', () => {
    expect(Math.abs(stand(built, CANOPY.u, CANOPY.v + CANOPY.h - 0.1) - CANOPY.edge)).toBeLessThan(0.1);
    expect(stand(built, -8, 75.3, 84.5)).toBeCloseTo(83.72, 1);
  });
});
