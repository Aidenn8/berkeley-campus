import { describe, expect, it } from 'vitest';
import hall from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';
import { Frame } from '../halls/kit';

const BASE = 98.53;
const F = new Frame(183.1186, 106.912, (-9.024 * Math.PI) / 180, BASE);
const BUDGET = { near: 13_000, mid: 3_200, far: 1_200, draws: 9, newer: ['w312354278'] };

describe.skipIf(!hasRealData)('Hertz Hall', () => {
  it('stands on its footprint, in budget, with hall, low ring and covered walk at the surveyed heights', async () => {
    const { colliders, levels } = await checkHall(hall, ['w24024671'], BUDGET);
    const top = (u: number, v: number) => colliderTop(colliders, ...F.xz(u, v))! - BASE;
    for (const [u, v, h] of [[6.5, 0, 14.65], [0, -10, 13.1], [15, 8, 12.9], [6, 24.8, 14.65], [-15, -16, 6.0], [-12, 2, 4.9], [-24, 14.3, 4.7]]) expect(Math.abs(top(u, v) - h)).toBeLessThan(0.5);
    expect(levels[0].box.max.y - BASE).toBeLessThan(15.6);
  });

  it('leaves the covered walk and the porch open to walk through', async () => {
    const { colliders } = await checkHall(hall, ['w24024671'], BUDGET);
    const free = (u: number, v: number) => { const [x, z] = F.xz(u, v); for (const c of colliders) if (c.kind === 'box' && colliderTop([c], x, z) !== null) expect(c.center[1] + c.half[1] < BASE + 0.6 || c.center[1] - c.half[1] > BASE + 2.3).toBe(true); };
    for (let u = -37; u < -11; u += 0.5) free(u, 14.1);
    for (let v = 33; v > 22.4; v -= 0.4) free(7, v); // middle bay of the porch, under the balcony
    for (let u = 2.2; u < 12; u += 0.4) free(u, 22.6); // behind the piers
  });
});
