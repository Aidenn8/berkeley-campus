import { describe, expect, it } from 'vitest';
import lm from './index';
import { fitFrame } from './kit';
import { checkHall, colliderTop } from '../halls/check';
import { hasRealData, walkableHeight } from './testkit';

describe.skipIf(!hasRealData)('Wheeler Hall on the shipped data', async () => {
  const built = await checkHall(lm, ['Wheeler Hall'], { near: 60_000, mid: 20_000, far: 8_000, draws: 6 });
  const { world } = built;
  const b = world.buildings.find((x) => x.name === 'Wheeler Hall')!;
  const { frame } = fitFrame(b);

  it('frame matches the hard-coded one', () => {
    expect(frame.cx).toBeCloseTo(-116.86, 0);
    expect(frame.cz).toBeCloseTo(84.345, 0);
    expect((frame.theta * 180) / Math.PI).toBeCloseTo(-16.57, 1);
    expect(frame.base).toBeCloseTo(87.08, 1);
  });

  it('has its south terrace at the height of the ground there', () => {
    const g = world.heightAt(frame.x(0, 30), frame.z(0, 30));
    expect(Math.abs(g - (b.base + 2.7))).toBeLessThan(0.5);
    expect(colliderTop(built.colliders, frame.x(0, 31), frame.z(0, 31))!).toBeCloseTo(b.base + 2.75, 0);
  });

  it('has a walkable roof at the heights of the lidar surface', () => {
    expect(Math.abs(walkableHeight(built.walkables, frame.x(20, -5), frame.z(20, -5))! - (b.base + 21.2))).toBeLessThan(0.05);
    const slope = walkableHeight(built.walkables, frame.x(0, -26), frame.z(0, -26))!;
    expect(slope).toBeGreaterThan(b.base + 18.6);
    expect(slope).toBeLessThan(b.base + 21.2);
  });

  it('climbs to the north door in steps a walker can take', () => {
    let last = b.base;
    for (let v = -34.8; v < -28.2; v += 0.15) {
      const t = colliderTop(built.colliders, frame.x(-19, v), frame.z(-19, v))!;
      expect(t - last).toBeLessThan(0.4);
      last = t;
    }
    expect(last).toBeCloseTo(b.base + 2.82, 1);
  });
});
