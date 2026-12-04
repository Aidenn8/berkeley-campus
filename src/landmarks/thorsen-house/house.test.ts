import { describe, expect, it } from 'vitest';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import house from './index';

const F = new Frame(531, 332, (-7.7 * Math.PI) / 180, 111.5);

describe('thorsen-house', () => {
  it.skipIf(!hasRealData)('stands on its outline within budget, with roofs, chimneys and terrace at their lidar heights', async () => {
    const b = await checkHall(house, house.replaces, { near: 24500, mid: 7000, far: 2500, draws: 5, shifted: 12 });
    const top = (u: number, v: number) => Math.max(colliderTop(b.colliders, ...F.xz(u, v)) ?? -Infinity, walkableHeight(b.walkables, ...F.xz(u, v)) ?? -Infinity);
    for (const [u, v, y] of [[-8, 5, 120.9], [-6, 3, 121.7], [-3, -4, 123.1], [1, -4, 124.7], [5, -3, 123.2], [10, -4, 121.1], [8, -11, 121.3], [-12, -7, 120.9], [1, -9, 126.8], [-9.5, -10, 124]]) expect(Math.abs(top(u, v) - y), `roof at ${u}, ${v}`).toBeLessThan(0.75);
    expect(Math.abs(top(-14, 2) - 113.35), 'terrace').toBeLessThan(0.05);
  });
});
