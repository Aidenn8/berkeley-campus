import { describe, expect, it } from 'vitest';
import type { Building } from '../data/types';
import { Boxes, createSites, fenceRuns } from './sites';
import { SITES, type BuildingSite } from './sitesData';

const flat = () => 80;
const square: [number, number][] = [[0, 0], [40, 0], [40, 30], [0, 30]];
const site = (o: Partial<BuildingSite> = {}): BuildingSite => ({ id: 'works', fence: 'screened', screen: 0x2c4c8c, outline: square, cranes: [], ...o });
const house = (ring: [number, number][]): Building => ({ footprint: ring, holes: [] }) as unknown as Building;

describe('boxes', () => {
  it('face outwards whichever way round the axes are given', () => {
    for (const [b, d] of [[[0, 2, 0], [0, 0, 3]], [[0, 0, 3], [0, 2, 0]]] as [[number, number, number], [number, number, number]][]) {
      const o = new Boxes();
      o.add([5, 6, 7], [1, 0.3, 0], b, d, 0xffffff);
      expect(o.pos.length).toBe(36 * 3);
      for (let t = 0; t < 12; t++) {
        const p = [0, 1, 2].map((i) => o.pos.slice((t * 3 + i) * 3, (t * 3 + i) * 3 + 3));
        const e1 = p[1].map((v, i) => v - p[0][i]), e2 = p[2].map((v, i) => v - p[0][i]);
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const mid = [0, 1, 2].map((i) => (p[0][i] + p[1][i] + p[2][i]) / 3 - [5, 6, 7][i]);
        expect(n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2]).toBeGreaterThan(0); // winding
        const m = o.nor.slice(t * 9, t * 9 + 3);
        expect(m[0] * mid[0] + m[1] * mid[1] + m[2] * mid[2]).toBeGreaterThan(0); // shading
      }
    }
  });
});

describe('fences', () => {
  it('go all the way round in short panels', () => {
    const runs = fenceRuns(square, 2.6, () => true);
    expect(runs.reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0)).toBeCloseTo(140, 6);
    expect(Math.max(...runs.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1])))).toBeLessThan(2.75);
  });

  it('stop where a building closes the site, and can be climbed', () => {
    const all = createSites([], flat, [site()]);
    const some = createSites([house([[10, -5], [30, -5], [30, 5], [10, 5]])], flat, [site()]);
    expect(some.colliders.length).toBeLessThan(all.colliders.length - 5);
    expect(all.colliders.every((c) => c.climbable)).toBe(true);
    for (const c of some.colliders) if (c.kind === 'box') expect(c.center[0] > 11 && c.center[0] < 29 && Math.abs(c.center[2]) < 1).toBe(false);
  });

  it('follow sloping ground', () => {
    const v = createSites([], (x) => 80 + x * 0.2, [site()]);
    for (const c of v.colliders) if (c.kind === 'box') expect(c.center[1] - c.half[1]).toBeLessThan(80 + c.center[0] * 0.2);
  });

  it('are containers two high inside the line round People\'s Park', () => {
    const v = createSites([], flat, [site({ fence: 'containers' })]);
    expect(v.colliders.length).toBeGreaterThan(6);
    for (const c of v.colliders) {
      if (c.kind !== 'box') continue;
      expect(c.center[0]).toBeGreaterThan(1); expect(c.center[0]).toBeLessThan(39);
      expect(c.center[2]).toBeGreaterThan(1); expect(c.center[2]).toBeLessThan(29);
      expect(c.center[1] + c.half[1]).toBeCloseTo(80 + 5.13, 1);
    }
  });

  it.each([[0], [55]])('cranes reach their height, jib at %i degrees', (slope) => {
    const v = createSites([], flat, [site({ cranes: [{ x: 20, z: 15, h: 60, color: 0xb5483e, jib: [90, 40, slope] }] })]);
    const g = (v.group.children[1] as unknown as { geometry: { boundingBox: { max: { x: number; y: number } }; computeBoundingBox(): void } }).geometry;
    g.computeBoundingBox();
    expect(g.boundingBox.max.y - 80).toBeGreaterThan(58);
    expect(g.boundingBox.max.y - 80).toBeLessThan(63);
    expect(g.boundingBox.max.x).toBeCloseTo(20 + 1.4 + 40 * Math.cos((slope * Math.PI) / 180), 0); // points east
  });
});

describe('the sites of December 2026', () => {
  it('are in the box, and cheap to draw', () => {
    expect(SITES.length).toBeGreaterThan(10);
    const v = createSites([], flat);
    let tris = 0;
    v.group.traverse((o) => { const g = (o as unknown as { geometry?: { attributes: { position: { count: number } } } }).geometry; if (g) tris += g.attributes.position.count / 3; });
    expect(tris).toBeLessThan(250_000);
    for (const s of SITES) for (const [x, z] of s.outline) expect(x > -1100 && x < 1420 && z > -800 && z < 980).toBe(true);
    if (process.env.SITES) console.log(Math.round(tris), 'triangles,', v.colliders.length, 'colliders', v.group.children.map((c) => `${c.name} ${(c as unknown as { geometry: { attributes: { position: { count: number } } } }).geometry.attributes.position.count / 3}`).join(', '));
  });
});
