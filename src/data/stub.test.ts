import { describe, expect, it } from 'vitest';
import { makeStubWorld } from './stub';

describe('stub world', () => {
  const w = makeStubWorld();
  it('has finite ground everywhere, including far outside the core', () => {
    for (const [x, z] of [[0, 0], [299, -299], [2000, 0], [-5000, 0], [99999, 99999]]) expect(Number.isFinite(w.heightAt(x, z))).toBe(true);
  });
  it('shell attributes line up with buildings', () => {
    const s = w.shells[0];
    const nv = s.position.length / 3;
    expect(s.normal.length).toBe(nv * 3);
    expect(s.uv.length).toBe(nv * 2);
    expect(s.bid.length).toBe(nv);
    expect(Math.max(...s.index)).toBeLessThan(nv);
    expect(Math.max(...s.bid)).toBe(w.buildings.length - 1);
  });
  it('footprints are counter-clockwise seen from above (outward wall normals)', () => {
    for (const b of w.buildings) {
      let area = 0;
      const f = b.footprint;
      for (let i = 0; i < f.length; i++) { const [ax, az] = f[i], [bx, bz] = f[(i + 1) % f.length]; area += ax * bz - bx * az; }
      // With z pointing south, CCW seen from +y has negative signed area in the (x, z) plane.
      expect(area).toBeLessThan(0);
    }
  });
  it('wall normals point away from the building centre', () => {
    const s = w.shells[0];
    for (let v = 0; v < s.bid.length; v++) {
      if (s.part[v] !== 0) continue;
      const b = w.buildings[s.bid[v]];
      const out = (s.position[v * 3] - b.center[0]) * s.normal[v * 3] + (s.position[v * 3 + 2] - b.center[1]) * s.normal[v * 3 + 2];
      expect(out).toBeGreaterThan(0);
    }
  });

  it('has a consistent stub road network', () => {
    const t = w.traffic!;
    expect(t.nodes.length).toBe(20);
    for (const e of t.edges) {
      expect(e.a).toBeLessThan(t.nodes.length);
      expect(e.b).toBeLessThan(t.nodes.length);
      expect(e.points[0]).toEqual([t.nodes[e.a].x, t.nodes[e.a].z]);
      expect(e.points.at(-1)).toEqual([t.nodes[e.b].x, t.nodes[e.b].z]);
    }
    expect(t.nodes.filter((n) => n.control === 'signal')).toHaveLength(4);
    const r = t.busRoutes[0];
    expect(r.edges).toHaveLength(4);
    expect(r.edges.every((e) => e >= 0)).toBe(true);
    expect(Math.max(...t.ped.edges)).toBeLessThan(t.ped.nodes.length / 3);
  });
});
