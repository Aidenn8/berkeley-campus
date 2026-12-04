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

  it('has the size of the letter in the aerial: 18 m along its back, 9 m across, its mouth to the south-east', () => {
    const o = letterOutline(), d = [Math.cos(-0.56), Math.sin(-0.56)], along = o.map(([x, z]) => x * d[0] + z * d[1]), across = o.map(([x, z]) => -x * d[1] + z * d[0]);
    expect(Math.max(...along) - Math.min(...along)).toBeGreaterThan(15.5); expect(Math.max(...along) - Math.min(...along)).toBeLessThan(18.5);
    expect(Math.max(...across) - Math.min(...across)).toBeGreaterThan(7.5); expect(Math.max(...across) - Math.min(...across)).toBeLessThan(10);
    expect(Math.abs(ringArea(o))).toBeGreaterThan(28);
  });

  it('lies on the hillside at the OSM node, within budget, walkable', async () => {
    const w = await realWorld();
    const b = await buildWith(bigC, w);
    process.stderr.write(`big-c: ${b.triangles} triangles, ${b.visible.length} meshes\n`);
    expect(b.hasNaN).toBe(false);
    expect(b.triangles).toBeLessThanOrEqual(40000);
    expect(b.visible.length).toBeLessThanOrEqual(12);
    expect(b.walkables.length).toBeGreaterThan(0);
    const cx = (b.box.min.x + b.box.max.x) / 2, cz = (b.box.min.z + b.box.max.z) / 2;
    expect(Math.hypot(cx - 720.26, cz + 285.28)).toBeLessThan(2);
    // on a slope: the flat slab follows the ground everywhere
    for (const [x, z] of [[714, -282.5], [719, -289.8], [727, -290.5]]) {
      const y = walkHeight(b.walkables, x, z);
      expect(y, `${x}, ${z}`).not.toBeNull();
      expect(Math.abs(y! - (w.heightAt(x, z) + 0.12))).toBeLessThan(0.15);
    }
    expect(b.box.max.y - b.box.min.y).toBeGreaterThan(5); // spans the hillside, not a flat decal
  });
});
