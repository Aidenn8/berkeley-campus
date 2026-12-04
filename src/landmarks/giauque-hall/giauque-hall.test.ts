import { describe, expect, it } from 'vitest';
import giauque from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Giauque Hall', () => {
  it('is the western part of the plaza, with the light well, the cupola and the stairs at the measured heights', async () => {
    const { colliders } = await checkHall(giauque, ['w1248812994'], { near: 12_000, mid: 5_000, far: 2_000, draws: 4 });
    const a = (-16.661 * Math.PI) / 180, top = (u: number, v: number) => colliderTop(colliders, 153.5953 + u * Math.cos(a) - v * Math.sin(a), -62.5935 + u * Math.sin(a) + v * Math.cos(a))! - 100.74;
    // lidar over 100.74: terrace, wall of the light well, parapet, landing and foot of the stairs, eaves of the cupola
    for (const [u, v, h] of [[8, 0, 5.93], [-3.1, 0, 7.87], [1.2, 18, 7], [2, 16, 3.8], [10, 19, 1.2], [1.8, -9.6, 10.76]]) expect(top(u, v)).toBeCloseTo(h, 1);
  });
});
