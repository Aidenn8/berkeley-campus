import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import lm from './index';
import { figure } from '../halls/figure';
import { colliderTop } from '../halls/check';
import { BEAR, NW, STAIRS } from './north-west';
import { ALONG, SW, UP } from './south-west';
import { buildWith, realWorld } from '../memorial-stadium/testkit';
import { hasRealData, stats, walkableHeight } from '../wheeler-hall/testkit';

describe('figures from limbs', () => {
  it('are closed, face outwards and keep their size', () => {
    const g = figure([{ a: [0, 1, 0], b: [0, 2, 0], ra: 0.5, rb: 0.3 }, { a: [0, 1.6, 0], b: [0.8, 1.6, 0], ra: 0.2, rb: 0.1 }], 0.08), p = g.getAttribute('position'), n = g.getAttribute('normal'), ix = g.getIndex()!;
    g.computeBoundingBox(); const b = g.boundingBox!;
    expect(b.min.y).toBeCloseTo(0.5, 1); expect(b.max.y).toBeCloseTo(2.3, 1); expect(b.max.x).toBeCloseTo(0.9, 1);
    const v = [0, 1, 2].map(() => new THREE.Vector3()), edges = new Map<string, number>(); let vol = 0, off = 0;
    for (let i = 0; i < ix.count; i += 3) {
      const t = [0, 1, 2].map((j) => ix.getX(i + j)); t.forEach((q, j) => { v[j].fromBufferAttribute(p, q); const e = [q, t[(j + 1) % 3]].sort((a, c) => a - c).join(); edges.set(e, (edges.get(e) ?? 0) + 1); });
      vol += v[0].dot(v[1].clone().cross(v[2])) / 6;
      const f = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])); if (f.dot(new THREE.Vector3().fromBufferAttribute(n, t[0])) < 0) off++;
    }
    expect(vol).toBeGreaterThan(0.6); expect(off / (ix.count / 3)).toBeLessThan(0.02);
    expect([...edges.values()].filter((c) => c !== 2).length).toBe(0);
  });
});

describe.skipIf(!hasRealData)('The approaches of the stadium on the shipped data', async () => {
  const w = await realWorld(), b = await buildWith(lm, w), lods: THREE.LOD[] = [];
  b.obj.traverse((o) => { if ((o as THREE.LOD).isLOD) lods.push(o as THREE.LOD); });
  const level = (l: THREE.LOD, i: number) => stats(l.levels[i].object);
  const places: [typeof NW, typeof UP][] = [[NW, STAIRS], [SW, UP], [SW, ALONG]];

  it('stays within budget at every level', () => {
    expect(lods.length).toBe(2);
    for (const l of lods) {
      const s = [0, 1, 2].map((i) => level(l, i)); if (process.env.HALL_STATS) console.log(l.name, s.map((q) => `${q.tris} tris ${q.calls} draws`).join(' | '), b.colliders.length, 'colliders');
      expect(s.some((q) => q.nan)).toBe(false); expect(s[0].tris).toBeLessThanOrEqual(25_000); expect(s[1].tris).toBeLessThanOrEqual(8_000); expect(s[2].tris).toBeLessThanOrEqual(2_500); expect(s[0].calls).toBeLessThanOrEqual(5);
    }
  });

  it('climbs in steps one can walk, over the ground and close to it', () => {
    for (const [F, runs] of places) for (const r of runs) {
      const a = (r.deg * Math.PI) / 180, n = Math.ceil((r.s1 - r.s0) / 0.25); let last = NaN;
      expect((r.h1 - r.h0) / r.n, 'riser').toBeGreaterThan(0.12); expect((r.h1 - r.h0) / r.n, 'riser').toBeLessThan(0.17);
      for (let i = 0; i <= n; i++) {
        const s = r.s0 + 0.02 + ((r.s1 - r.s0 - 0.04) * i) / n, u = r.p[0] + Math.cos(a) * s, v = r.p[1] + Math.sin(a) * s, x = F.x(u, v), z = F.z(u, v), h = walkableHeight(b.walkables, x, z)!;
        expect(h, `at ${x}, ${z}`).not.toBeNull(); expect(h - w.heightAt(x, z), `at ${x}, ${z}`).toBeGreaterThan(-0.12); expect(h - w.heightAt(x, z), `at ${x}, ${z}`).toBeLessThan(0.45);
        if (i) expect(Math.abs(h - last)).toBeLessThan(0.3); last = h;
      }
    }
  });

  it('has the bear standing at its place, taller than a person, and the old one gone', () => {
    const [x, z] = NW.xz(...BEAR); expect(Math.hypot(x - 464.04, z - 48.72)).toBeLessThan(0.3);
    const top = colliderTop(b.colliders, x, z)! - w.heightAt(x, z); expect(top).toBeGreaterThan(2.3); expect(top).toBeLessThan(3);
    expect(lm.clearProps!.some((c) => c.art && Math.hypot(c.x - 464.04, c.z - 48.72) < c.r)).toBe(true);
  });

  it('walls off the terrace and leaves the plaza, the walk and the way up open', () => {
    expect(colliderTop(b.colliders, 540.3, 191.78)! - w.heightAt(540.3, 191.78)).toBeGreaterThan(1);
    for (const [x, z] of [[527, 190], [533, 193], [457, 43], [466, 37], [505, 168], [523.4, 189.2]]) expect((colliderTop(b.colliders, x, z) ?? -1e3) - w.heightAt(x, z), `at ${x}, ${z}`).toBeLessThan(0.3);
  });
});
