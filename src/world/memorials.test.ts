import { describe, expect, it } from 'vitest';
import { makeStubWorld } from '../data/stub';
import { planCampusProps, SPROUL_BINS } from './campusProps';
import { marbleBench, memoModels, PLAQUES, REAL_MARK, yawOf } from './memorials';

describe('memorials', () => {
  it('a marble bench takes the place of the plain one and looks the same way', () => {
    const world = makeStubWorld();
    world.points.benches = [{ x: -433.84, z: 153.22, yaw: -0.175 }, { x: -430, z: 153, yaw: 0 }];
    const items = planCampusProps({ buildings: [], paths: [], points: world.points }, { heightAt: () => 3 }).filter((i) => i.kind === 'memoBench');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ x: -433.84, y: 3 });
    // a plain bench looks to -z at yaw 0, this one to +z: 10 degrees east of north
    expect(Math.sin(items[0].yaw)).toBeCloseTo(Math.sin((10 * Math.PI) / 180), 2);
    expect(Math.cos(items[0].yaw)).toBeCloseTo(-Math.cos((10 * Math.PI) / 180), 2);
    expect(marbleBench(-430, 153)).toBe(false);
  });

  it('plaques stand on the real campus only, turned to their compass bearing', () => {
    const world = makeStubWorld();
    const plan = () => planCampusProps({ buildings: [], paths: [], points: world.points }, { heightAt: () => 0 }).filter((i) => i.kind.startsWith('memo'));
    world.points.benches = [];
    world.points.fountains = [];
    expect(plan()).toHaveLength(0);
    world.points.fountains = [{ x: 0, z: 0, r: 3, name: REAL_MARK }] as never;
    expect(plan().map((i) => i.kind)).toEqual(PLAQUES.map((p) => p.kind));
    const bins = planCampusProps({ buildings: [], paths: [], points: world.points }, { heightAt: () => 0 }).filter((i) => i.kind === 'bin');
    expect(bins).toHaveLength(SPROUL_BINS.length);
    expect(yawOf(180)).toBeCloseTo(0);
    expect(yawOf(90)).toBeCloseTo(Math.PI / 2);
  });

  it('every inscription has all its letters', () => {
    for (const [k, g] of Object.entries(memoModels())) {
      expect(g.getAttribute('position').count / 3, k).toBeGreaterThan(k === 'memoBench' ? 60 : 250);
      expect(g.getAttribute('position').count / 3, k).toBeLessThan(1500);
      g.dispose();
    }
  });
});
