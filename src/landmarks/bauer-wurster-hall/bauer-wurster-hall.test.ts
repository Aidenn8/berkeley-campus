import { describe, expect, it } from 'vitest';
import hall from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';
import { Frame } from '../halls/kit';

const F = new Frame(272.4417, 163.3645, (-9.412 * Math.PI) / 180, 97.25);

describe.skipIf(!hasRealData)('Bauer Wurster Hall', () => {
  it('stands on its footprint, in budget, with its blocks, tower, light well and courtyard at the surveyed heights', async () => {
    const { colliders, levels } = await checkHall(hall, ['r6415953'], { near: 26_000, mid: 12_000, far: 5_000, draws: 6 });
    const top = (u: number, v: number) => colliderTop(colliders, ...F.xz(u, v))! - 97.25;
    expect(top(-30, -44)).toBeCloseTo(14.8, 1); // north block
    expect(top(-14.5, 0)).toBeCloseTo(13.95, 1); // link
    expect(top(15, 42)).toBeCloseTo(18.2, 1); // south block
    expect(top(20, -24)).toBeCloseTo(39.3, 1); // studio tower
    expect(top(-5, -30)).toBeCloseTo(48.2, 1); // service tower
    expect(top(-14.5, -22)).toBeCloseTo(44.6, 1); // balcony room over the light well
    expect(top(-18.5, -24)).toBeLessThan(7); // light well
    expect(top(4, 2)).toBeCloseTo(6.4, 1); // brick terrace, lidar 6.2 - 6.4
    expect(top(5, 17)).toBeLessThan(2.6); // sunk yard
    expect(levels[0].box.max.y - 97.25).toBeLessThan(53);
  });
});
