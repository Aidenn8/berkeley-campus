import { describe, expect, it } from 'vitest';
import hall from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';
import { Frame } from '../halls/kit';

const BASE = 91.95;
const F = new Frame(213.4255, 248.9537, (-9.596 * Math.PI) / 180, BASE);
const BUDGET = { near: 14_000, mid: 7_000, far: 2_600, draws: 9, newer: ['w1080852429'] };

describe.skipIf(!hasRealData)('Anthropology & Art Practice Building', () => {
  it('stands on its footprint, in budget, with its roofs, skylights and balcony at the surveyed heights', async () => {
    const { colliders, levels } = await checkHall(hall, ['w24025043'], BUDGET);
    const top = (u: number, v: number) => colliderTop(colliders, ...F.xz(u, v))! - BASE;
    for (const [u, v, h] of [[-10, -34, 20.75], [30, 0, 19.5], [8, 36, 12.8], [26.7, 30, 8.66]]) expect(top(u, v)).toBeCloseTo(h, 1);
    expect(top(18, -13)).toBeGreaterThan(20.4); // skylights
    expect(top(34.1, 0)).toBeCloseTo(19.5, 1); // eaves over the balcony
    expect(levels[0].box.max.y - BASE).toBeLessThan(22);
  });

  it('lets one walk through the arcade, in at the gate and up to the recessed doors', async () => {
    const { colliders } = await checkHall(hall, ['w24025043'], BUDGET);
    // nothing between knee height and the head along the way
    const free = (u: number, v: number) => { const [x, z] = F.xz(u, v); for (const c of colliders) if (c.kind === 'box' && colliderTop([c], x, z) !== null) expect(c.center[1] + c.half[1] < BASE + 5.6 || c.center[1] - c.half[1] > BASE + 7.1).toBe(true); };
    for (let v = 18.5; v < 56; v += 0.5) free(26.7, v);
    for (let u = 26.7; u > 0; u -= 0.4) free(u, 48.5);
    for (let u = 38; u > 28.6; u -= 0.4) free(u, -23);
  });
});
