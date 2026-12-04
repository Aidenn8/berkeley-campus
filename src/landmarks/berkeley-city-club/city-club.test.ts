import { describe, expect, it } from 'vitest';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import club from './index';

const F = new Frame(-426.4, 495.65, (-9.5 * Math.PI) / 180, 70);

describe('berkeley-city-club', () => {
  it.skipIf(!hasRealData)('stands on its outline within budget, with the roofs at their lidar heights', async () => {
    const b = await checkHall(club, club.replaces, { near: 25000, mid: 9000, far: 3000, draws: 4, shifted: 4 });
    const top = (u: number, v: number) => Math.max(colliderTop(b.colliders, ...F.xz(u, v)) ?? -Infinity, walkableHeight(b.walkables, ...F.xz(u, v)) ?? -Infinity);
    for (const [u, v, y] of [[-5.5, 0, 95.6], [-8, 14, 94.8], [-18, 12.2, 82], [14, 0, 80.4], [10, -14, 83.7], [14, 10, 80.7], [1, 7, 97.9]]) expect(Math.abs(top(u, v) - y), `roof at ${u}, ${v}`).toBeLessThan(0.6);
  });
});
