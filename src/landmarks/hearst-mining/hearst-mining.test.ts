import { describe, expect, it } from 'vitest';
import lm from './index';
import { fitFrame } from '../wheeler-hall/kit';
import { buildForTest, hasRealData, loadRealWorld, stats, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('Hearst Memorial Mining Building on the shipped data', async () => {
  const built = await buildForTest(lm);
  const world = await loadRealWorld();
  const b = world.buildings.find((x) => x.name === 'Hearst Memorial Mining Building')!;
  const s = stats(built.obj);

  it('views stand above the ground', () => {
    expect(lm.views!.length).toBeGreaterThanOrEqual(2);
    for (const v of lm.views!) expect(v.pos[1] - world.heightAt(v.pos[0], v.pos[2])).toBeGreaterThan(1.2);
  });

  it('replaces resolve to real OSM buildings', () => {
    for (const key of lm.replaces) expect(world.buildings.some((x) => x.name === key || x.id === key)).toBe(true);
  });

  it('frame matches the hard-coded one used by the views', () => {
    const { frame } = fitFrame(b);
    expect(frame.cx).toBeCloseTo(46.58, 0);
    expect(frame.cz).toBeCloseTo(-266.44, 0);
    expect((frame.theta * 180) / Math.PI).toBeCloseTo(-16.73, 1);
    expect(frame.base).toBeCloseTo(103.99, 1);
  });

  it('has no NaN positions, stays within budget', () => {
    expect(s.nan).toBe(false);
    expect(s.tris).toBeLessThanOrEqual(40000);
    expect(s.calls).toBeLessThanOrEqual(12);
    process.stderr.write(`hearst: ${s.tris} triangles, ${s.calls} draw calls\n`);
  });

  it('sits on its footprint and on the ground', () => {
    const c = s.box.getCenter(s.box.min.clone());
    expect(Math.hypot(c.x - b.center[0], c.z - b.center[1])).toBeLessThan(4);
    expect(Math.abs(s.box.min.y - (b.base - 0.6))).toBeLessThan(0.6);
    for (const [x, z] of b.footprint) expect(s.box.min.y).toBeLessThan(world.heightAt(x, z));
  });

  it('adds colliders, a lamp pair and walkable roofs at the right heights', () => {
    expect(built.colliders.length).toBeGreaterThan(8);
    expect(built.lamps.length).toBe(2);
    const { frame } = fitFrame(b);
    // side-range ridge at +17.5 m (lidar), pavilion skylight at ~+21.5 m
    const ridge = walkableHeight(built.walkables, frame.x(-19.9, -5), frame.z(-19.9, -5));
    expect(Math.abs(ridge! - (b.base + 17.66))).toBeLessThan(0.2);
    const sky = walkableHeight(built.walkables, frame.x(0, 25), frame.z(0, 25));
    expect(Math.abs(sky! - (b.base + 21.6))).toBeLessThan(0.4);
  });
});
