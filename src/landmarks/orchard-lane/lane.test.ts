import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { colliderTop } from '../halls/check';
import { buildForTest, hasRealData, stats, walkableHeight } from '../wheeler-hall/testkit';
import lane from './index';
import { F, floors, PIECES } from './lane';

describe('orchard-lane', () => {
  it('rises without a break from Panoramic Way to the top, in steps of 15 to 19 cm', () => {
    for (const p of PIECES) if (p.n) { const r = (p.y[1] - p.y[0]) / p.n; expect(r).toBeGreaterThan(0.145); expect(r).toBeLessThan(0.19); }
    PIECES.slice(1).forEach((p, i) => { const d = p.y[0] - PIECES[i].y[1]; expect(d).toBeGreaterThanOrEqual(0); expect(d).toBeLessThan(0.25); });
  });

  it.skipIf(!hasRealData)('is a light model one can walk up from end to end, between solid walls', async () => {
    const b = await buildForTest(lane), lod = b.obj as THREE.LOD, s = lod.levels.map((l) => stats(l.object));
    if (process.env.HALL_STATS) console.log(lane.id, s.map((q) => `${q.tris} tris ${q.calls} draws`).join(' | '), b.colliders.length, 'colliders');
    expect(s.some((q) => q.nan)).toBe(false);
    [12_000, 6000, 1500].forEach((n, i) => expect(s[i].tris).toBeLessThan(n));
    // along the middle of every piece: something to stand on, never a wall in the way, no jump of more than a step
    let last: number | null = null;
    for (const p of PIECES) for (let t = 0.02; t < 1; t += 0.05) {
      const x = p.a[0] + (p.b[0] - p.a[0]) * t, z = p.a[1] + (p.b[1] - p.a[1]) * t, h = walkableHeight(b.walkables, x, z)!;
      expect(h, `floor at ${x.toFixed(1)}, ${z.toFixed(1)}`).not.toBeNull();
      expect(Math.abs(h - (p.y[0] + (p.y[1] - p.y[0]) * t))).toBeLessThan(0.12);
      expect(colliderTop(b.colliders, x, z) ?? -Infinity, `free way at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(h + 0.1);
      if (last !== null) expect(Math.abs(h - last)).toBeLessThan(0.5);
      last = h;
    }
    // beside the stair stand walls
    for (const i of [2, 3, 4, 5, 6]) {
      const p = PIECES[i], l = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]), nx = -(p.b[1] - p.a[1]) / l, nz = (p.b[0] - p.a[0]) / l, w = (p.w[0] + p.w[1]) / 4 + 0.17;
      for (const e of [-1, 1]) { const x = (p.a[0] + p.b[0]) / 2 + nx * w * e, z = (p.a[1] + p.b[1]) / 2 + nz * w * e; expect(colliderTop(b.colliders, x, z) ?? -Infinity).toBeGreaterThan((p.y[0] + p.y[1]) / 2 + 0.3); }
    }
    // the survey agrees with the floors
    const off = floors().flatMap((f) => { const c = f.ring.reduce((a, q) => [a[0] + q[0] / f.ring.length, a[1] + q[1] / f.ring.length], [0, 0]) as [number, number], [x, z] = F.xz(...c); return [Math.abs(b.world.heightAt(x, z) - F.base - f.at(...c))]; });
    expect(Math.max(...off)).toBeLessThan(0.7);
  });
});
