import { describe, expect, it } from 'vitest';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import studio from './index';

const F = new Frame(-846, 75, (-9.2 * Math.PI) / 180, 58.7);

describe('studio-building', () => {
  it.skipIf(!hasRealData)('stands on its outline within budget, with eave and roofs at their lidar heights', async () => {
    const b = await checkHall(studio, studio.replaces, { near: 25000, mid: 9000, far: 3400, draws: 5, shifted: 6 });
    const top = (u: number, v: number) => Math.max(colliderTop(b.colliders, ...F.xz(u, v)) ?? -Infinity, walkableHeight(b.walkables, ...F.xz(u, v)) ?? -Infinity);
    for (const [u, v, y] of [[-7, 0, 78.4], [8, -5, 78.5], [10, 6, 78.3], [0, 1, 81.3], [2.8, 3, 79.5]]) expect(Math.abs(top(u, v) - y), `roof at ${u}, ${v}`).toBeLessThan(0.75);
  });
});
