import { describe, expect, it } from 'vitest';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import hotel from './index';

const F = new Frame(138, 461, (-9.95 * Math.PI) / 180, 84);

describe('hotel-durant', () => {
  it.skipIf(!hasRealData)('stands on its outline within budget, with roofs, roof houses and low front parts at their lidar heights', async () => {
    const b = await checkHall(hotel, hotel.replaces, { near: 25000, mid: 9000, far: 3600, draws: 5, shifted: 8 });
    const top = (u: number, v: number) => Math.max(colliderTop(b.colliders, ...F.xz(u, v)) ?? -Infinity, walkableHeight(b.walkables, ...F.xz(u, v)) ?? -Infinity);
    for (const [u, v, y] of [[-20, -10, 107.4], [-8, -4, 107.4], [12, 14, 107.4], [18, -9, 107.4], [3, -3, 111], [10, -2, 112], [10, -15, 88.3], [-8, -15.5, 89.4], [-5, 6, 88.3], [-20, 6, 90.4]]) expect(Math.abs(top(u, v) - y), `roof at ${u}, ${v}`).toBeLessThan(0.75);
  });
});
