import { describe, expect, it } from 'vitest';
import { checkHall, colliderTop } from '../halls/check';
import { Frame } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import church from './index';

const F = new Frame(-469, 459.5, (-9.5 * Math.PI) / 180, 68);

describe('st-marks', () => {
  it.skipIf(!hasRealData)('stands on its outline within budget, with the roofs at their lidar heights', async () => {
    const b = await checkHall(church, church.replaces, { near: 16000, mid: 7500, far: 2500, draws: 4, shifted: 4 });
    const top = (u: number, v: number) => Math.max(colliderTop(b.colliders, ...F.xz(u, v)) ?? -Infinity, walkableHeight(b.walkables, ...F.xz(u, v)) ?? -Infinity);
    for (const [u, v, y] of [[-12, 0.4, 81.7], [-12, 4, 80.2], [-12, -10, 74.6], [-8, 10, 74.8], [1, -10, 80.6], [20.4, 0.3, 82.7], [14, 0, 80.2], [8, -10, 75.3]]) expect(Math.abs(top(u, v) - y), `roof at ${u}, ${v}`).toBeLessThan(0.6);
  });
});
