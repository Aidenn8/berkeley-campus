import { describe, expect, it } from 'vitest';
import uab from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Undergraduate Academic Building', () => {
  it('stands on its plan, in budget, with the plaza open under the raised floors and a court on the lecture hall', async () => {
    const { colliders } = await checkHall(uab, ['w1460053154'], { near: 40_000, mid: 16_000, far: 6_000, draws: 5 });
    const top = (x: number, z: number) => colliderTop(colliders, x, z)! - 72.7;
    expect(top(-327, 115)).toBeCloseTo(22.6, 0); // roof of the bar
    expect(top(-322, 150)).toBeCloseTo(4.3, 1); // the court
    expect(top(-309.5, 149)).toBeCloseTo(13.4, 0); // the wing
    // nothing but the legs stands on the plaza under the two raised floors
    const low = colliders.filter((c) => (c.kind === 'prism' ? c.yMin : c.kind === 'box' ? c.center[1] - c.half[1] : 0) < 74 && c.kind === 'prism');
    for (const c of low) if (c.kind === 'prism') expect(c.polygon.some(([x, z]) => Math.hypot(x + 366, z - 134) < 5)).toBe(false);
  });
});
