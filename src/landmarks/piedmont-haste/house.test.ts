import { describe, expect, it } from 'vitest';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import house from './index';

const F = new Frame(505, 562, (-9.5 * Math.PI) / 180, 99);

describe('piedmont-haste', () => {
  it.skipIf(!hasRealData)('stands on its outline within budget, with the roofs at their lidar heights', async () => {
    const b = await checkHall(house, house.replaces, { near: 18000, mid: 6000, far: 2500, draws: 5, shifted: 4 });
    const top = (u: number, v: number) => Math.max(colliderTop(b.colliders, ...F.xz(u, v)) ?? -Infinity, walkableHeight(b.walkables, ...F.xz(u, v)) ?? -Infinity);
    for (const [u, v, y] of [[9, -5, 114.1], [9, 5, 114.1], [14, -8, 113.6], [-8, 0, 110.7], [-15, 4, 111], [-14, -5, 112.6], [-7, 10.5, 112.2], [14.5, -0.6, 117.5]]) expect(Math.abs(top(u, v) - y), `roof at ${u}, ${v}`).toBeLessThan(0.95);
  });
});
