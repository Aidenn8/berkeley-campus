import { describe, expect, it } from 'vitest';
import lm from './index';
import { fitFrame } from './kit';
import { buildForTest, hasRealData, loadRealWorld, stats, walkableHeight } from './testkit';

describe.skipIf(!hasRealData)('Wheeler Hall on the shipped data', async () => {
  const built = await buildForTest(lm);
  const world = await loadRealWorld();
  const b = world.buildings.find((x) => x.name === 'Wheeler Hall')!;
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
    expect(frame.cx).toBeCloseTo(-116.86, 0);
    expect(frame.cz).toBeCloseTo(84.345, 0);
    expect((frame.theta * 180) / Math.PI).toBeCloseTo(-16.57, 1);
    expect(frame.base).toBeCloseTo(87.08, 1);
  });

  it('has no NaN positions, stays within budget', () => {
    expect(s.nan).toBe(false);
    expect(s.tris).toBeLessThanOrEqual(40000);
    expect(s.calls).toBeLessThanOrEqual(12);
    process.stderr.write(`wheeler: ${s.tris} triangles, ${s.calls} draw calls\n`);
  });

  it('sits on its footprint and on the ground', () => {
    const c = s.box.getCenter(new (s.box.min.constructor as typeof import('three').Vector3)());
    expect(Math.hypot(c.x - b.center[0], c.z - b.center[1])).toBeLessThan(3);
    expect(Math.abs(s.box.min.y - (b.base - 0.6))).toBeLessThan(0.5);
    // ground under the south terrace doors is the terrace height the facade was built for
    const { frame } = fitFrame(b);
    const g = world.heightAt(frame.x(0, 30), frame.z(0, 30));
    expect(Math.abs(g - (b.base + 2.7))).toBeLessThan(0.5);
    // every footprint corner: walls reach below the ground
    for (const [x, z] of b.footprint) expect(s.box.min.y).toBeLessThan(world.heightAt(x, z));
  });

  it('adds colliders and a walkable roof at the right heights', () => {
    expect(built.colliders.length).toBeGreaterThan(4);
    const { frame } = fitFrame(b);
    const deck = walkableHeight(built.walkables, frame.x(20, -5), frame.z(20, -5));
    expect(deck).not.toBeNull();
    expect(Math.abs(deck! - (b.base + 21.2))).toBeLessThan(0.05);
    const slope = walkableHeight(built.walkables, frame.x(0, -26), frame.z(0, -26));
    expect(slope!).toBeGreaterThan(b.base + 18.6);
    expect(slope!).toBeLessThan(b.base + 21.2);
  });
});
