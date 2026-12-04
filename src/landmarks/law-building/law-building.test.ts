import { describe, expect, it } from 'vitest';
import hall from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';
import { Frame } from '../halls/kit';
import { CARDOZO, HOLMES } from './quotes';

const BASE = 99.93;
const F = new Frame(386.6039, 232.607, (-9.712 * Math.PI) / 180, BASE);
const BUDGET = { near: 47_000, mid: 13_500, far: 4_200, draws: 10 };
const IDS = ['w27293995', 'w314724579'];

describe.skipIf(!hasRealData)('The Law Building', () => {
  it('stands on its footprint, in budget, with roofs, terrace and court at the surveyed heights', async () => {
    const { colliders, levels } = await checkHall(hall, IDS, BUDGET);
    const top = (u: number, v: number) => colliderTop(colliders, ...F.xz(u, v))! - BASE;
    // west wing at the eaves and near the ridge, range behind it, terrace, court, shaft, centre block's brim, north block
    for (const [u, v, h, e] of [[-56.8, 10, 13.8, 0.6], [-46.2, 10, 18.2, 0.8], [-25, 0, 16.7, 0.5], [0, 34.5, 9.2, 0.1], [-24, 24, 4.2, 0.1], [20, -5, 30.6, 0.1], [0, -18.5, 26.6, 0.2], [20, -30, 21.9, 0.6]]) expect(Math.abs(top(u, v) - h)).toBeLessThan(e);
    expect(levels[0].box.max.y - BASE).toBeLessThan(32);
  });

  it('can be entered at both doors and climbed by the steps to the court', async () => {
    const { colliders } = await checkHall(hall, IDS, BUDGET);
    const free = (u: number, v: number, floor: number) => { const [x, z] = F.xz(u, v); for (const c of colliders) if (c.kind === 'box' && colliderTop([c], x, z) !== null) expect(c.center[1] + c.half[1] < BASE + floor + 0.35 || c.center[1] - c.half[1] > BASE + floor + 2.1).toBe(true); };
    for (const v of [-1.35, 24.7]) for (let u = -61; u < -57; u += 0.3) free(u, v, 0.93);
    const top = (u: number, v: number) => colliderTop(colliders, ...F.xz(u, v))! - BASE;
    let last = 0; for (let u = -71.2; u < -68.6; u += 0.1) { const y = top(u, -2.2); expect(y - last).toBeLessThan(0.36); last = y; }
    // from the walk (1.0 below) over the terrace at the foot of the stairs, in one go
    last = -1.0; for (let u = -66.7; u < -38; u += 0.2) { const y = top(u, 42); expect(y - last).toBeLessThan(0.36); last = y; }
    expect(last).toBeCloseTo(4.2, 1);
  });

  it('has both quotations in capitals the letter set knows', () => {
    for (const t of [CARDOZO, HOLMES]) { expect(t.length).toBe(15); for (const l of t) expect(l).toMatch(/^[A-Z. ]+$/); }
  });
});
