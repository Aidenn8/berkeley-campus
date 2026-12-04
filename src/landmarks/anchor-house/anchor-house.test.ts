import { describe, expect, it } from 'vitest';
import anchor from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Anchor House', () => {
  it('stands on its outline at full height, in budget, with the court open to the sky', async () => {
    const { colliders } = await checkHall(anchor, ['w1024370045'], { near: 40_000, mid: 14_000, far: 5_000, draws: 5 });
    const top = (x: number, z: number) => colliderTop(colliders, x, z)! - 64.5;
    expect(top(-792, -80)).toBeCloseTo(50.7, 0); // west range
    expect(top(-756, -90)).toBeCloseTo(50.7, 0); // east range
    expect(top(-772, -84)).toBeCloseTo(6.35, 1); // court on level 2
  });
});
