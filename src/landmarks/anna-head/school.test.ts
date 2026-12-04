import { describe, expect, it } from 'vitest';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import school from './index';

const F = new Frame(90, 586, (-9.35 * Math.PI) / 180, 81);

describe('anna-head', () => {
  it.skipIf(!hasRealData)('stands on its outline within budget, with roofs, chimney, covered walk and landing at their lidar heights', async () => {
    const b = await checkHall(school, school.replaces, { near: 28000, mid: 8000, far: 3000, draws: 5, shifted: 12 });
    const top = (u: number, v: number) => Math.max(colliderTop(b.colliders, ...F.xz(u, v)) ?? -Infinity, walkableHeight(b.walkables, ...F.xz(u, v)) ?? -Infinity);
    for (const [u, v, y] of [[0, -3, 95.9], [-13, -10, 94.1], [5, -10, 94.4], [-3, -9, 92.9], [12, -5, 94.5], [1, -10, 94.5], [-18, -8, 88.5], [-21, 20, 91.6], [-27, 29, 91.6], [13, 10, 90.9], [15, 24, 92.5], [19, 24, 90.5], [14, 33, 92], [0, 8, 84.8], [-6, -12, 83.65]]) expect(Math.abs(top(u, v) - y), `roof at ${u}, ${v}`).toBeLessThan(0.8);
  });
});
