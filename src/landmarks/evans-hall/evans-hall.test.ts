import { describe, expect, it } from 'vitest';
import evans from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Evans Hall', () => {
  it('stands on its footprint, in budget, with roof and terrace at the measured heights', async () => {
    const { colliders, levels } = await checkHall(evans, ['Evans Hall']);
    expect(levels[0].box.max.y).toBeGreaterThan(95.97 + 55);
    expect(levels[0].box.max.y).toBeLessThan(95.97 + 60);
    // lidar: roof 50.0, podium terrace 7.2 above 95.97
    expect(colliderTop(colliders, -2.4, -171)! - 95.97).toBeCloseTo(49.95, 1);
    expect(colliderTop(colliders, -24.9, -166.2)! - 95.97).toBeCloseTo(7.2, 1);
  });
});
