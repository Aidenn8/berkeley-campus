import { describe, expect, it } from 'vitest';
import hall from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';
import { Frame } from '../halls/kit';

const BASE = 93.69;
const F = new Frame(120.5845, 131.7874, (-8.787 * Math.PI) / 180, BASE);

describe.skipIf(!hasRealData)('Morrison Hall', () => {
  it('stands on its footprint, in budget, with its stepped roofs at the surveyed heights and a doorway to stand in', async () => {
    const { colliders, levels } = await checkHall(hall, ['w24024670'], { near: 10_000, mid: 2_500, far: 1_200, draws: 8 });
    const top = (u: number, v: number) => colliderTop(colliders, ...F.xz(u, v))! - BASE;
    // ridges and slopes of the four roofs (lidar, 0.5 m)
    for (const [u, v, h] of [[-27, 1.5, 14.9], [-12, -2, 15.8], [4, -1, 15.0], [20, -2, 14.5], [-12, 7.5, 13.2], [20, -10.5, 12.5]]) expect(Math.abs(top(u, v) - h)).toBeLessThan(0.45);
    expect(levels[0].box.max.y - BASE).toBeLessThan(16.6);
    // recessed east door: nothing between knee height and the head
    for (let u = 33; u > 28; u -= 0.4) { const [x, z] = F.xz(u, -1.4); for (const c of colliders) if (c.kind === 'box' && colliderTop([c], x, z) !== null) expect(c.center[1] + c.half[1] < BASE + 5.2 || c.center[1] - c.half[1] > BASE + 7).toBe(true); }
  });
});
