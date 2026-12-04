import { describe, expect, it } from 'vitest';
import pavilion from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import { Frame } from '../halls/kit';

const F = new Frame(-382.0383, 298.584, (-9.576 * Math.PI) / 180, 71.78);

describe.skipIf(!hasRealData)('Haas Pavilion', () => {
  it('stands on its footprint, in budget, with the roof and wings at the measured heights', async () => {
    const { colliders, walkables } = await checkHall(pavilion, ['w24025440'], { near: 40_000, mid: 15_000, far: 5_000 });
    // lidar over 71.78: crown 32.5, 28.2 thirty metres out, low wing 12.0
    for (const [u, h] of [[0, 32.5], [30, 28.6]]) expect(Math.abs(walkableHeight(walkables, F.x(u, 3), F.z(u, 3))! - 71.78 - h)).toBeLessThan(0.5);
    expect(colliderTop(colliders, F.x(-25, 52), F.z(-25, 52))! - 71.78).toBeCloseTo(11.95, 1);
    // the porch floor is free to walk on
    expect(colliders.some((c) => c.kind === 'prism' && c.yMin < 78.5 && c.yMax > 78.5 && colliderTop([c], F.x(36, 0), F.z(36, 0)) !== null)).toBe(false);
  });
});
