import { describe, expect, it } from 'vitest';
import haas from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import { Frame } from '../halls/kit';

const F = new Frame(364, 32, (-4.9 * Math.PI) / 180, 108.71);

describe.skipIf(!hasRealData)('Haas School of Business', () => {
  it('stands on its footprints, in budget, with roofs, terrace and gate at the measured heights', async () => {
    const { colliders, walkables, levels } = await checkHall(haas, ['w32224838', 'w32224854', 'w1371942534', 'w1037015080'], { near: 64_000, mid: 25_000, far: 9_000, newer: ['haas-link'] });
    expect(levels[0].box.max.y).toBeLessThan(108.71 + 30);
    // lidar over 108.71: south ridge 25.1, faculty ridge 26.1, Cheit ridge 17.6
    for (const [u, v, h] of [[12, 33, 25.1], [10, -15.2, 25.9], [-51.5, -10, 17.6]]) expect(Math.abs(walkableHeight(walkables, F.x(u, v), F.z(u, v))! - 108.71 - h)).toBeLessThan(0.6);
    expect(colliderTop(colliders, F.x(37, 18), F.z(37, 18))! - 108.71).toBeCloseTo(9.25, 1);
    // both gates can be walked through
    const inside = (u: number, v: number, y: number) => colliders.some((c) => c.kind === 'prism' && c.yMin < y && c.yMax > y && colliderTop([c], F.x(u, v), F.z(u, v)) !== null);
    for (const [u, v, y] of [[-34.2, 11.7, 111.5], [27.3, 17.3, 119.6]]) expect(inside(u, v, y)).toBe(false);
    // the three flights of the west gate, landings at 108.2 and 106.85 m: a line down the stairs rises nowhere and drops one riser at a time
    const r = (47.8 * Math.PI) / 180, top = (a: number, t: number) => { const u = -34.2 + a * Math.cos(r) - t * Math.sin(r), v = 11.7 + a * Math.sin(r) + t * Math.cos(r); return colliderTop(colliders, F.x(u, v), F.z(u, v)); };
    for (const a of [-1.8, 2.5]) { let last = top(a, 5)!; expect(last).toBeCloseTo(109.63, 1); for (let t = 5.05; t < 27; t += 0.1) { const h = top(a, t)!; expect(h - last, `${a}, ${t}`).toBeLessThan(0.02); expect(h - last, `${a}, ${t}`).toBeGreaterThan(-0.2); last = h; } expect(last).toBeLessThan(106.6); }
    expect(top(1, 14)).toBeCloseTo(108.22, 1); expect(top(2, 23)).toBeCloseTo(106.85, 1);
  });
});
