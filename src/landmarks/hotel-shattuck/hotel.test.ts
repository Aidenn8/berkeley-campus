import { describe, expect, it } from 'vitest';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import hotel from './index';

const F = new Frame(-941, 358, (-5.5 * Math.PI) / 180, 55);

describe('hotel-shattuck', () => {
  it.skipIf(!hasRealData)('stands on its outline within budget, with the roofs at their lidar heights', async () => {
    const b = await checkHall(hotel, hotel.replaces, { near: 26500, mid: 13000, far: 3400, draws: 4, shifted: 4 });
    const top = (u: number, v: number) => Math.max(colliderTop(b.colliders, ...F.xz(u, v)) ?? -Infinity, walkableHeight(b.walkables, ...F.xz(u, v)) ?? -Infinity);
    for (const [u, v, y] of [[9, -28.5, 81.6], [29, 0, 76.1], [29, -31.5, 77.4], [29, 21, 77.9], [22, 10, 75.3], [22, 0, 77.3], [-5, -20, 75.1], [10, 25, 62.3], [0, 2, 62], [-18, -18, 62.6], [29, 41.5, 78.1]]) expect(Math.abs(top(u, v) - y), `roof at ${u}, ${v}`).toBeLessThan(0.75);
  });
});
