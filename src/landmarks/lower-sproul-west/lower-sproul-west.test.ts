import { describe, expect, it } from 'vitest';
import lm, { FOOT, RAMP, TOP, UP } from './index';
import { buildForTest, hasRealData } from '../sproul-hall/testctx';
import { commonChecks, stand, walk } from '../south/checks';

describe.skipIf(!hasRealData)('west stairs of Lower Sproul on the shipped data', async () => {
  const built = await buildForTest(lm);
  commonChecks(lm, built, { tris: 30000, far: 6000, calls: 14, farCalls: 8, lamps: [4, 10] });

  it('the stairs climb from the walk to the plaza', () => {
    const at = (s: number): [number, number] => [FOOT[0] + UP[0] * s, FOOT[1] + UP[1] * s];
    const w = walk(built, at(-4), at(20), stand(built, ...at(-4), 79));
    expect(w.max).toBeLessThan(0.3);
    expect(w.end).toBeCloseTo(TOP, 1);
  });

  it('the ramps can be walked without a step from the bottom to the plaza', () => {
    let y = stand(built, RAMP[0][0] - 0.3, RAMP[0][2] - 0.5, 79);
    for (let i = 0; i < 3; i++) { const w = walk(built, [RAMP[i][0], RAMP[i][2]], [RAMP[i + 1][0], RAMP[i + 1][2]], y); expect(w.max).toBeLessThan(0.25); y = w.end; }
    const w = walk(built, [RAMP[3][0], RAMP[3][2]], [-135, -3], y);
    expect(w.max).toBeLessThan(0.25);
    expect(Math.abs(w.end - 79.9)).toBeLessThan(0.15);
  });
});
