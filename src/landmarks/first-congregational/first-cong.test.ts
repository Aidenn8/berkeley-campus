import { describe, expect, it } from 'vitest';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import church from './index';

const F = new Frame(-329.5, 551.3, (-9.5 * Math.PI) / 180, 70.7);

describe('first-congregational', () => {
  it.skipIf(!hasRealData)('stands on its outline within budget, with the roofs at their lidar heights', async () => {
    const b = await checkHall(church, church.replaces, { near: 18500, mid: 7500, far: 2600, draws: 4, shifted: 4 });
    const top = (u: number, v: number) => Math.max(colliderTop(b.colliders, ...F.xz(u, v)) ?? -Infinity, walkableHeight(b.walkables, ...F.xz(u, v)) ?? -Infinity);
    for (const [u, v, y] of [[-4, 12, 93.8], [4, 12, 89.1], [-12, 12, 88.2], [0, -24, 81.7], [-4, -15.5, 80.7], [20.3, -16, 82.5], [24, -16, 80.9], [10, 10, 77.7], [11, -2, 92.2]]) expect(Math.abs(top(u, v) - y), `roof at ${u}, ${v}`).toBeLessThan(0.65);
  });
});
