import { describe, expect, it } from 'vitest';
import pimentel from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Pimentel Hall', () => {
  it('stands on its oval footprint, in budget, with roof and rim at the measured heights', async () => {
    const { colliders } = await checkHall(pimentel, ['w24024504'], { near: 10_000, mid: 4_000, far: 1_000, draws: 4 });
    const a = (-14.571 * Math.PI) / 180, top = (u: number, v: number) => colliderTop(colliders, 156.71 + u * Math.cos(a) - v * Math.sin(a), -152.004 + u * Math.sin(a) + v * Math.cos(a))! - 106.52;
    for (const [u, v, h] of [[0, 0, 6.1], [8, 5, 6.1], [0, 12.05, 6.3]]) expect(top(u, v)).toBeCloseTo(h, 1);
  });
});
