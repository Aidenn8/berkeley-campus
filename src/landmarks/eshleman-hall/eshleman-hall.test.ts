import { describe, expect, it } from 'vitest';
import lm, { F1, PASS } from './index';
import { buildForTest, hasRealData } from '../sproul-hall/testctx';
import { commonChecks, footprintMisfit, stand, walk } from '../south/checks';

describe.skipIf(!hasRealData)('Eshleman Hall on the shipped data', async () => {
  const built = await buildForTest(lm);
  commonChecks(lm, built, { tris: 60000, far: 20000, calls: 20, farCalls: 12, lamps: [6, 12] });

  it('stands on the footprint of the building it replaces', () => {
    for (const m of footprintMisfit(built, 'Eshleman Hall', 91)) expect(Math.abs(m)).toBeLessThan(4.3); // its lowest corner block is below 91
    for (const m of footprintMisfit(built, 'Eshleman Hall', 87)) expect(Math.abs(m)).toBeLessThan(0.6);
  });

  it('the passage leads from Bancroft Way to the plaza at street level', () => {
    const u = (PASS.u0 + PASS.u1) / 2 + 2.5, w = walk(built, [u, 84], [u, 54], stand(built, u, 84, 81));
    expect(w.max).toBeLessThan(0.41);
    expect(Math.abs(w.end - F1)).toBeLessThan(0.3);
  });

  it('roofs stand at the lidar heights', () => {
    for (const [u, v, y] of [[-110, 63, 101.3], [-133.5, 72, 99.9], [-150, 65, 100.1], [-162, 73, 95.7], [-170, 73, 91.9]]) expect(Math.abs(stand(built, u, v) - y), `${u},${v}`).toBeLessThan(0.45);
  });
});
