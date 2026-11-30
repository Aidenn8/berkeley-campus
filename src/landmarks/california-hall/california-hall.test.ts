import { describe, expect, it } from 'vitest';
import lm from './index';
import { fitFrame } from '../wheeler-hall/kit';
import { buildForTest, hasRealData, loadRealWorld, stats, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('California Hall on the shipped data', async () => {
  const built = await buildForTest(lm);
  const world = await loadRealWorld();
  const b = world.buildings.find((x) => x.name === 'California Hall')!;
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
    expect(frame.cx).toBeCloseTo(-222.85, 0);
    expect(frame.cz).toBeCloseTo(21.315, 0);
    expect((frame.theta * 180) / Math.PI).toBeCloseTo(-17.26, 1);
    expect(frame.base).toBeCloseTo(82.06, 1);
  });

  it('has no NaN positions, stays within budget', () => {
    expect(s.nan).toBe(false);
    expect(s.tris).toBeLessThanOrEqual(40000);
    expect(s.calls).toBeLessThanOrEqual(12);
    process.stderr.write(`california: ${s.tris} triangles, ${s.calls} draw calls\n`);
  });

  it('sits on its footprint and on the ground', () => {
    const c = s.box.getCenter(s.box.min.clone());
    expect(Math.hypot(c.x - b.center[0], c.z - b.center[1])).toBeLessThan(3);
    expect(Math.abs(s.box.min.y - (b.base - 0.6))).toBeLessThan(0.5);
    for (const [x, z] of b.footprint) expect(s.box.min.y).toBeLessThan(world.heightAt(x, z));
    // the base course reaches above the ground all round (no buried ground-floor windows)
    for (const [x, z] of b.footprint) expect(world.heightAt(x, z) - b.base).toBeLessThan(1.5);
  });

  it('adds colliders and a walkable roof at the right height', () => {
    expect(built.colliders.length).toBeGreaterThan(2);
    const { frame } = fitFrame(b);
    const ridge = walkableHeight(built.walkables, frame.x(0, 0), frame.z(0, 0));
    expect(Math.abs(ridge! - (b.base + 19.27))).toBeLessThan(0.1);
    const eave = walkableHeight(built.walkables, frame.x(0, -31.0), frame.z(0, -31.0));
    expect(eave!).toBeGreaterThan(b.base + 13.0);
    expect(eave!).toBeLessThan(b.base + 14.0);
  });
});
