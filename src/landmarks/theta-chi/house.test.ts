import { describe, expect, it } from 'vitest';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import house from './index';

const F = new Frame(596, 652, (-9.5 * Math.PI) / 180, 103);

describe('theta-chi', () => {
  it.skipIf(!hasRealData)('stands on its outline within budget, with the roofs at their lidar heights', async () => {
    const b = await checkHall(house, house.replaces, { near: 16000, mid: 6000, far: 2000, draws: 5, shifted: 4 });
    const top = (u: number, v: number) => Math.max(colliderTop(b.colliders, ...F.xz(u, v)) ?? -Infinity, walkableHeight(b.walkables, ...F.xz(u, v)) ?? -Infinity);
    for (const [u, v, y] of [[-8, -9.4, 113.5], [-5, -7.5, 112.8], [0, 1, 113.5], [-2, 4, 112.5], [2, 3, 112.7], [-4.6, -4.6, 113.5], [7.6, -4, 115.2], [12, 5, 112.9], [12, 11, 112.9]]) expect(Math.abs(top(u, v) - y), `roof at ${u}, ${v}`).toBeLessThan(0.75);
  });
});
