import { describe, expect, it } from 'vitest';
import moffitt from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Moffitt Library', () => {
  it('stands on its footprint, in budget, with roof, terrace, plaza and court at the measured heights', async () => {
    const { colliders, levels } = await checkHall(moffitt, ['w24025027']);
    expect(levels[0].box.max.y).toBeGreaterThan(73.72 + 25);
    expect(levels[0].box.max.y).toBeLessThan(73.72 + 26);
    // frame: theta -16.43 degrees about (-266.3, -52.3)
    const c = Math.cos(-0.28676), s = Math.sin(-0.28676);
    const top = (u: number, v: number) => colliderTop(colliders, -266.317 + u * c - v * s, -52.31 + u * s + v * c)! - 73.72;
    expect(top(0, -10)).toBeCloseTo(21.2, 1); // roof
    expect(top(-28, 12)).toBeCloseTo(8.25, 1); // west terrace
    expect(top(40, 8)).toBeCloseTo(12.5, 1); // upper plaza
    expect(top(35, 0)).toBeCloseTo(8.5, 1); // sunken court
  });
});
