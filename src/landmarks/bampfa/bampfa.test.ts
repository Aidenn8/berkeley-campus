import { describe, expect, it } from 'vitest';
import bampfa from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Berkeley Art Museum and Pacific Film Archive', () => {
  it('stands on its footprint, in budget, with plant, theatre and entrance box at the measured heights', async () => {
    const { colliders } = await checkHall(bampfa, ['w396383943'], { near: 16_000, mid: 7_000, far: 2_200, draws: 3 });
    const a = (-7.311 * Math.PI) / 180, top = (u: number, v: number) => colliderTop(colliders, -756.5681 + u * Math.cos(a) - v * Math.sin(a), 130.0136 + u * Math.sin(a) + v * Math.cos(a))! - 59.6;
    for (const [u, v, h] of [[26, 24, 13.2], [5, -15, 9.15], [-10, -15, 7.1], [14, 36, 12]]) expect(top(u, v)).toBeCloseTo(h, 1);
  });
});
