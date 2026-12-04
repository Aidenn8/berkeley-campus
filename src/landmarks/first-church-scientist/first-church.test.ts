import { describe, expect, it } from 'vitest';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import church from './index';

const F = new Frame(176, 698, (-9.7 * Math.PI) / 180, 83);

describe('first-church-scientist', () => {
  it.skipIf(!hasRealData)('stands on its outline within budget, with the roofs at their lidar heights', async () => {
    const b = await checkHall(church, church.replaces, { near: 28000, mid: 8000, far: 2500, draws: 4, shifted: 4 });
    const top = (u: number, v: number) => Math.max(colliderTop(b.colliders, ...F.xz(u, v)) ?? -Infinity, walkableHeight(b.walkables, ...F.xz(u, v)) ?? -Infinity);
    for (const [u, v, y] of [[-8, 0, 93], [-8, -17, 94], [24.3, 0, 94.6], [-17, 3.2, 89.65], [-17, -10.2, 89.75], [-17, -4, 93], [0, -6, 92.5], [-7, 5, 92.8], [-1, 6, 89.65], [4, 12, 87.15]]) expect(Math.abs(top(u, v) - y), `roof at ${u}, ${v}`).toBeLessThan(0.5);
    // One can walk in under the porch as far as the doors.
    for (let v = 24; v > 18; v--) expect(top(-7.7, v), `porch at v ${v}`).toBeLessThan(84.5);
  });
});
