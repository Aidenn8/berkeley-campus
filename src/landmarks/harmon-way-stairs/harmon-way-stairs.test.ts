import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import lm, { F, RUN } from './index';
import { colliderTop } from '../halls/check';
import { buildWith, realWorld } from '../memorial-stadium/testkit';
import { hasRealData, stats, walkableHeight } from '../wheeler-hall/testkit';

describe.skipIf(!hasRealData)('The stairs to Harmon Way on the shipped data', async () => {
  const w = await realWorld(), b = await buildWith(lm, w), lods: THREE.LOD[] = [];
  b.obj.traverse((o) => { if ((o as THREE.LOD).isLOD) lods.push(o as THREE.LOD); });

  it('stays small at every level', () => {
    const s = [0, 1, 2].map((i) => stats(lods[0].levels[i].object)); if (process.env.HALL_STATS) console.log(s.map((q) => `${q.tris} tris ${q.calls} draws`).join(' | '));
    expect(s.some((q) => q.nan)).toBe(false); expect(s[0].tris).toBeLessThan(1500); expect(s[2].tris).toBeLessThan(250); expect(s[0].calls).toBeLessThanOrEqual(4);
  });

  it('runs east up the slope, over the ground and close to it, in steps one can walk', () => {
    const [a, c] = [F.xz(RUN.s0, 0), F.xz(RUN.s1, 0)]; expect(a[0]).toBeCloseTo(-291, 0); expect(a[1]).toBeCloseTo(40.5, 0); expect(c[0]).toBeGreaterThan(a[0] + 7); expect(c[1]).toBeLessThan(a[1] - 2);
    expect((RUN.h1 - RUN.h0) / RUN.n).toBeGreaterThan(0.12);
    for (const v of [-2.2, 0, 2.2]) {
      let last = NaN;
      for (let u = RUN.s0 + 0.07; u < RUN.s1 + 1.3; u += 0.2) {
        const x = F.x(u, v), z = F.z(u, v), h = walkableHeight(b.walkables, x, z)!, d = h - w.heightAt(x, z);
        expect(h, `at ${u}, ${v}`).not.toBeNull(); expect(d, `at ${u}, ${v}`).toBeGreaterThan(-0.15); expect(d, `at ${u}, ${v}`).toBeLessThan(0.35);
        if (!Number.isNaN(last)) expect(Math.abs(h - last)).toBeLessThan(0.25); last = h;
        expect((colliderTop(b.colliders, x, z) ?? -1e3) - h, `free at ${u}, ${v}`).toBeLessThan(0.3);
      }
    }
  });
});
