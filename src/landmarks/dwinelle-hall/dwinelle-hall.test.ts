import { describe, expect, it } from 'vitest';
import dwinelle from './index';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Dwinelle Hall', () => {
  it('stands on its footprint, in budget, with roofs, court and plaza at the measured heights', async () => {
    const { colliders, walkables, world, levels } = await checkHall(dwinelle, ['Dwinelle Hall']);
    expect(levels[0].box.max.y).toBeGreaterThan(103); // penthouse 28 m over the base
    expect(levels[0].box.max.y).toBeLessThan(106);
    // lidar: classroom ridge 27.0, auditorium gravel about 16 above 75.67
    expect(walkableHeight(walkables, -226.7, 168.3)! - 75.67).toBeCloseTo(27.0, 0);
    // flat range between court and plaza side
    expect(colliderTop(colliders, -244, 122)! - 75.67).toBeCloseTo(21.9, 1);
    // Ishi Court stays open to the sky
    const c = colliderTop(colliders, -264.9, 126.4);
    expect(c === null || c < world.heightAt(-264.9, 126.4) + 1).toBe(true);
    // entrance terrace: 8.7 above the base, landing 9.5
    expect(colliderTop(colliders, -206, 163.5)! - 75.67).toBeCloseTo(8.7, 1);
  });
});
