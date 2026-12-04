import { describe, expect, it } from 'vitest';
import lks from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Li Ka Shing Center', () => {
  it('stands on its footprint, in budget, with roofs, shelf, crown and auditorium at the measured heights', async () => {
    const { colliders } = await checkHall(lks, ['w109187413'], { near: 26_000, mid: 12_000, far: 4_500, draws: 3 });
    const a = (-4.351 * Math.PI) / 180, top = (u: number, v: number) => colliderTop(colliders, -669.5069 + u * Math.cos(a) - v * Math.sin(a), -96.4055 + u * Math.sin(a) + v * Math.cos(a))! - 68.04;
    // lidar over 68.04: south strip, east shelf, west end, crown, auditorium, canopy
    for (const [u, v, h] of [[-10, 14, 27.3], [25, -20, 22.5], [-30, 0, 27.4], [12, -9, 36], [20, 35, 12.45], [33, 0, 11.45]]) expect(top(u, v)).toBeCloseTo(h, 1);
  });
});
