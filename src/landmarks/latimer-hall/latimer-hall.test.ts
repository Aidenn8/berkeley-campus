import { describe, expect, it } from 'vitest';
import latimer from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Latimer Hall', () => {
  it('stands on its footprint, in budget, with roof, beams, columns and machine rooms at the measured heights', async () => {
    const { colliders } = await checkHall(latimer, ['w24024502'], { near: 32_000, mid: 12_000, far: 4_000, draws: 3, shifted: 1.9 });
    const a = (-16.265 * Math.PI) / 180, top = (u: number, v: number) => colliderTop(colliders, 167.4307 + u * Math.cos(a) - v * Math.sin(a), -118.5973 + u * Math.sin(a) + v * Math.cos(a))! - 104.51;
    // lidar over 104.51: flat roof, machine rooms, lift house, columns of both sides 8.23 m apart, the beam between them
    for (const [u, v, h] of [[26, 8, 33.3], [-20, 6, 37.1], [7, 0, 40.5], [4.1, 14.4, 35.7], [12.35, 14.4, 35.7], [-20.6, -17.4, 35.7], [8, 14.6, 33.9]]) expect(top(u, v)).toBeCloseTo(h, 1);
  });
});
