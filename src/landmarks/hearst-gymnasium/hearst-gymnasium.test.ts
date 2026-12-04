import { describe, expect, it } from 'vitest';
import gym from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';
import { Frame } from '../halls/kit';

const F = new Frame(84.8328, 275.6948, (-17.163 * Math.PI) / 180, 88.98);

describe.skipIf(!hasRealData)('Hearst Memorial Gymnasium', () => {
  it('stands on its footprint, in budget, with halls, ranges, decks and courts at the surveyed heights', async () => {
    const { colliders, levels } = await checkHall(gym, ['r1734951'], { near: 60_000, mid: 24_000, far: 9_000, draws: 6 });
    const top = (u: number, v: number) => colliderTop(colliders, ...F.xz(u, v))! - 88.98;
    for (const u of [-40.25, 0, 40.25]) expect(top(u, 17)).toBeCloseTo(15.2, 1); // lidar 15.2
    expect(top(20, 18)).toBeCloseTo(12.65, 1); // ranges 12.6 - 12.7
    expect(top(-42, -10)).toBeCloseTo(12.3, 1); // wings 12.3
    expect(top(0, -22)).toBeCloseTo(7.15, 1); // pool deck 7.1 - 7.3
    expect(top(28.5, -10)).toBeLessThan(4); // sunk courts 3.6
    expect(top(-50, 20)).toBeCloseTo(3.7, 1); // west walk 3.6
    expect(levels[0].box.max.y - 88.98).toBeLessThan(17.5);
  });
});
