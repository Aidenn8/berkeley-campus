import { describe, expect, it } from 'vitest';
import hall from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';
import { Frame } from '../halls/kit';

const BASE = 113.53;
const F = new Frame(557.6424, 256.6409, (-9.35 * Math.PI) / 180, BASE);
const BUDGET = { near: 41_000, mid: 21_000, far: 9_000, draws: 9 };

describe.skipIf(!hasRealData)('International House', () => {
  it('stands on its footprint, in budget, with ridges, towers and terraces at the surveyed heights', async () => {
    const { colliders, levels } = await checkHall(hall, ['r945393'], BUDGET);
    const top = (u: number, v: number) => colliderTop(colliders, ...F.xz(u, v))! - BASE;
    expect(top(4, -4.2)).toBeCloseTo(44.4, 1); // dome
    for (const [u, v, h] of [[4, 12, 30.5], [4, -20, 27.35], [4, -32, 24.25], [24, -4.15, 30.45], [26, 30.65, 27.35], [-27.8, 13, 17.7], [-12, -4.15, 18.35], [-38, 30.6, 14.45]]) expect(Math.abs(top(u, v) - h)).toBeLessThan(0.7);
    expect(Math.abs(top(4, 30.6) - 34.2)).toBeLessThan(0.8); // south tower
    expect(top(14, 12)).toBeCloseTo(9.65, 1); // terrace over the dining room
    expect(top(-18, -22)).toBeCloseTo(13.5, 1); // auditorium
    expect(levels[0].box.max.y - BASE).toBeLessThan(45);
  });

  it('has steps one can climb from the avenue to the door, and an open belfry', async () => {
    const { colliders } = await checkHall(hall, ['r945393'], BUDGET);
    const top = (u: number, v: number) => colliderTop(colliders, ...F.xz(u, v));
    let last = -0.75;
    for (let u = -52; u <= -40.6; u += 0.1) { const h = top(u, 12)! - BASE; expect(h - last).toBeLessThan(0.3); expect(h).toBeGreaterThan(last - 0.01); last = h; }
    expect(last).toBeCloseTo(1.3, 1);
    // between the piers of an arched opening there is room to stand
    const [x, z] = F.xz(4 - 5.1, -4.2 - 1.2);
    for (const c of colliders) if (c.kind === 'box' && colliderTop([c], x, z) !== null) expect(c.center[1] + c.half[1] < BASE + 31.1 || c.center[1] - c.half[1] > BASE + 33.5).toBe(true);
  });
});
