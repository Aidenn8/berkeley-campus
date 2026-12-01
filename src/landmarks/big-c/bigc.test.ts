import { describe, expect, it } from 'vitest';
import { findBuilding } from '../registry';
import bigC, { letterOutline } from './index';
import { buildWith, realWorld, walkHeight } from '../memorial-stadium/testkit';
import { ringArea } from '../memorial-stadium/kit';

describe('big-c on the real world data', () => {
  it('replaces nothing it cannot find', async () => {
    const w = await realWorld();
    for (const k of bigC.replaces) expect(findBuilding(w, k)).toBeGreaterThanOrEqual(0);
  });

  it('is a 26 ft x 60 ft letter', () => {
    const o = letterOutline();
    const as = o.map((p) => p[0]), bs = o.map((p) => p[1]);
    expect(Math.max(...as) - Math.min(...as)).toBeCloseTo(7.9, 1);
    expect(Math.max(...bs) - Math.min(...bs)).toBeCloseTo(18.3, 1);
    expect(Math.abs(ringArea(o))).toBeGreaterThan(40);
  });

  it('lies on the hillside at the OSM node, within budget, walkable', async () => {
    const w = await realWorld();
    const b = await buildWith(bigC, w);
    process.stderr.write(`big-c: ${b.triangles} triangles, ${b.visible.length} meshes\n`);
    expect(b.hasNaN).toBe(false);
    expect(b.triangles).toBeLessThanOrEqual(40000);
    expect(b.visible.length).toBeLessThanOrEqual(12);
    expect(b.colliders.length + b.walkables.length).toBeGreaterThan(0);
    const cx = (b.box.min.x + b.box.max.x) / 2, cz = (b.box.min.z + b.box.max.z) / 2;
    // (the box also holds the worn-earth spur down to the trail, so its centre sits a few metres downhill)
    expect(Math.hypot(cx - 720.26, cz + 285.28)).toBeLessThan(8);
    // On a slope: the top surface follows the ground everywhere (0.45 m slab).
    for (const [x, z] of [[720.26, -285.28], [714, -282.5], [726, -291]]) {
      const y = walkHeight(b.walkables, x, z);
      if (y === null) continue;
      expect(Math.abs(y - (w.heightAt(x, z) + 0.45))).toBeLessThan(0.25);
    }
    expect(b.box.max.y - b.box.min.y).toBeGreaterThan(5); // spans the hillside, not a flat decal
  });
});
