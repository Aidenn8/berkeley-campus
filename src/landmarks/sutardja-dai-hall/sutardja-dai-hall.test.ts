import { describe, expect, it } from 'vitest';
import sutardja from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Sutardja Dai Hall', () => {
  it('stands on its footprint, in budget, with decks, bridge and roofs at the measured heights', async () => {
    const { colliders } = await checkHall(sutardja, ['w24024350'], { newer: ['w44075226'], near: 42_000, mid: 18_000, far: 6_000, draws: 4 });
    const a = (-16.861 * Math.PI) / 180, top = (u: number, v: number) => colliderTop(colliders, -55.6088 + u * Math.cos(a) - v * Math.sin(a), -314.5123 + u * Math.sin(a) + v * Math.cos(a))! - 103.05;
    // lidar over 103.05: west deck, canopy, south deck, bridge, flat laboratory roof
    for (const [u, v, h] of [[-34, 20, 4.6], [-12, 1, 9.2], [0, 27, 18], [36, 24.6, 18.2], [15, -5, 20.1]]) expect(top(u, v)).toBeCloseTo(h, 1);
  });
});
