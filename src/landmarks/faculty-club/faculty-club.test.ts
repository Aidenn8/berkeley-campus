import { describe, expect, it } from 'vitest';
import { findBuilding } from '../registry';
import club from './index';
import { buildWith, realWorld, walkHeight } from '../memorial-stadium/testkit';

describe('faculty-club on the real world data', () => {
  it('replaces the baked Faculty Club shell', async () => {
    const w = await realWorld();
    expect(club.replaces).toEqual(['Faculty Club']);
    for (const k of club.replaces) expect(findBuilding(w, k)).toBeGreaterThanOrEqual(0);
  });

  it('builds within budget on the real footprint, with colliders and walkable roofs', async () => {
    const w = await realWorld();
    const b = await buildWith(club, w);
    process.stderr.write(`faculty-club: ${b.triangles} triangles, ${b.visible.length} meshes, ${b.colliders.length} colliders, ${b.lamps.length} lamps\n`);
    expect(b.hasNaN).toBe(false);
    expect(b.triangles).toBeLessThanOrEqual(40000);
    expect(b.visible.length).toBeLessThanOrEqual(12);
    expect(b.colliders.length).toBeGreaterThan(5);
    const fc = w.buildings[findBuilding(w, 'Faculty Club')];
    // Building blocks (excluding the glade pieces) sit on the footprint: their prism colliders' centroid is
    // close to the footprint centre, and the lowest wall base is at most 0.5 m under the lowest corner.
    const prisms = b.colliders.filter((c) => c.kind === 'prism');
    let sx = 0, sz = 0, n = 0, base = Infinity;
    for (const p of prisms) if (p.kind === 'prism') {
      for (const [x, z] of p.polygon) { sx += x; sz += z; n++; }
      base = Math.min(base, p.yMin);
    }
    expect(Math.hypot(sx / n - fc.center[0], sz / n - fc.center[1])).toBeLessThan(6);
    expect(Math.abs(base - fc.base)).toBeLessThan(0.5);
    // Every footprint corner is inside or within 1.5 m of a block.
    const distTo = (x: number, z: number, poly: [number, number][]) => {
      let inside = false, d = Infinity;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [ax, az] = poly[j], [bx, bz] = poly[i];
        if ((bz > z) !== (az > z) && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
        const L2 = (bx - ax) ** 2 + (bz - az) ** 2;
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L2));
        d = Math.min(d, Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z));
      }
      return inside ? 0 : d;
    };
    for (const [x, z] of fc.footprint) {
      let best = Infinity;
      for (const p of prisms) if (p.kind === 'prism') best = Math.min(best, distTo(x, z, p.polygon as [number, number][]));
      expect(best, `corner ${x}, ${z}`).toBeLessThan(1.5);
    }
    // Roofs: the tower top is near the lidar ridge (108.6 m), and the hall wing roof is walkable near its ridge.
    expect(b.box.max.y).toBeGreaterThan(108.4);
    expect(b.box.max.y).toBeLessThan(111.0);
    const hall = walkHeight(b.walkables, 175 + 0.9026 * -5 + 0.4305 * 3.4, 25 - 0.4305 * -5 + 0.9026 * 3.4);
    expect(hall).not.toBeNull();
    expect(Math.abs(hall! - 106.2)).toBeLessThan(0.4);
  });
});
