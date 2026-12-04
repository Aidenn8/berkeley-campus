import { describe, expect, it } from 'vitest';
import chou from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Chou Hall', () => {
  it('stands on its footprint, in budget, with terrace and roof at the measured heights', async () => {
    const { colliders } = await checkHall(chou, ['w431329214'], { near: 40_000, mid: 16_000, far: 5_000 });
    // lidar over 104.09: terrace 22.9, roof 28.0
    expect(colliderTop(colliders, 306.3, -40.9)! - 104.09).toBeCloseTo(28, 1);
    expect(colliderTop(colliders, 294.0, -29.6)! - 104.09).toBeGreaterThan(22);
  });
});
