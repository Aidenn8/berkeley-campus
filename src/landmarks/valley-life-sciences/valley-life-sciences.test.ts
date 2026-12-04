import { describe, expect, it } from 'vitest';
import vlsb from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Valley Life Sciences Building', () => {
  it('stands on its footprint, in budget, with roofs, wells and stairs at the measured heights', async () => {
    const { colliders, levels } = await checkHall(vlsb, ['Valley Life Sciences Building']);
    expect(levels[0].box.max.y).toBeGreaterThan(70.41 + 31);
    expect(levels[0].box.max.y).toBeLessThan(70.41 + 32.6);
    const a = (-17.202 * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const top = (u: number, v: number) => colliderTop(colliders, -376.041 + u * c - v * s, 67.477 + u * s + v * c)! - 70.41;
    expect(top(15, -30)).toBeCloseTo(25.35, 0); // north wing
    expect(top(40, 28)).toBeCloseTo(28.6, 1); // south-east pavilion
    expect(top(24, 0)).toBeCloseTo(5.7, 1); // the court
    expect(top(60, 0)).toBeCloseTo(14.8, 1); // auditorium
    expect(top(-3.1, -38)).toBeCloseTo(4.62, 1); // landing of the north stairs
  });
});
