import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { colliderTop } from '../halls/check';
import { buildForTest, hasRealData, stats } from '../wheeler-hall/testkit';
import entrance from './index';

describe('oxford-entrance', () => {
  it.skipIf(!hasRealData)('is a light model with solid piers, fence and hedges and a gap between the hedges', async () => {
    const b = await buildForTest(entrance), lod = b.obj as THREE.LOD, s = lod.levels.map((l) => stats(l.object));
    if (process.env.HALL_STATS) console.log(entrance.id, s.map((q) => `${q.tris} tris ${q.calls} draws`).join(' | '), b.colliders.length, 'colliders');
    expect(s.some((q) => q.nan)).toBe(false);
    [23000, 4000, 900].forEach((n, i) => expect(s[i].tris).toBeLessThan(n));
    expect(s[0].calls).toBeLessThanOrEqual(3);
    const over = (x: number, z: number) => (colliderTop(b.colliders, x, z) ?? -Infinity) - b.world.heightAt(x, z);
    for (const [x, z] of [[-684.2, 150], [-691.9, 141.7]]) expect(over(x, z), `pier at ${x}, ${z}`).toBeGreaterThan(1.2);
    expect(over(-689.5, 147.1), 'fence').toBeGreaterThan(0.8);
    for (const [x, z] of [[-691, 151], [-684.5, 151.4]]) expect(over(x, z), `hedge at ${x}, ${z}`).toBeGreaterThan(0.2);
    for (const [x, z] of [[-687.2, 152], [-695.5, 148], [-690, 156]]) expect(over(x, z), `free ground at ${x}, ${z}`).toBe(-Infinity);
    for (const v of entrance.views!) expect(v.pos[1]).toBeGreaterThan(b.world.heightAt(v.pos[0], v.pos[2]) + 1.2);
  });
});
