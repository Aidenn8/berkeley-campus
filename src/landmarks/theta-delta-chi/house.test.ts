import { describe, expect, it } from 'vitest';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import house from './index';

const F = new Frame(268, 383, (-9.5 * Math.PI) / 180, 90);

describe('theta-delta-chi', () => {
  it.skipIf(!hasRealData)('stands on its outline within budget, with the roofs at their lidar heights', async () => {
    const b = await checkHall(house, house.replaces, { near: 18000, mid: 5000, far: 2000, draws: 4, shifted: 4 });
    const top = (u: number, v: number) => Math.max(colliderTop(b.colliders, ...F.xz(u, v)) ?? -Infinity, walkableHeight(b.walkables, ...F.xz(u, v)) ?? -Infinity);
    for (const [u, v, y] of [[2, -6, 107.3], [-4.4, 6, 105.5], [-7.6, 6, 102.8], [-2, 6, 103], [9.2, -3.6, 104.9], [9, -10, 103.2], [-5, -11, 113.9 - 10], [4.4, -10.8, 105.8]]) expect(Math.abs(top(u, v) - y), `roof at ${u}, ${v}`).toBeLessThan(0.7);
  });
});
