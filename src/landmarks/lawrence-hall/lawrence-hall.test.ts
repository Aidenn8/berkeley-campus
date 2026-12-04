import { describe, expect, it } from 'vitest';
import lawrence, { inset } from './index';
import { colliderTop } from '../halls/check';
import { buildForTest, hasRealData, stats } from '../wheeler-hall/testkit';
import type * as THREE from 'three';

describe('inset', () => {
  it('moves a ring inwards by the distance', () => {
    expect(inset([[0, 10], [20, 10], [20, 0], [0, 0]], 2)).toEqual([[2, 8], [18, 8], [18, 2], [2, 2]]);
  });
});

describe.skipIf(!hasRealData)('Lawrence Hall of Science', () => {
  it('stands on the hill at the edge of the map, in budget, with roofs at the measured heights', async () => {
    const { obj, colliders, world } = await buildForTest(lawrence), lod = obj as THREE.LOD;
    const L = [0, 1, 2].map((i) => stats(lod.levels[i].object));
    if (process.env.HALL_STATS) console.log('lawrence-hall', L.map((l) => `${l.tris} tris ${l.calls} draws`).join(' | '), colliders.length, 'colliders');
    expect(L.every((l) => !l.nan)).toBe(true);
    expect(L[0].tris).toBeLessThan(6000); expect(L[1].tris).toBeLessThan(3500); expect(L[2].tris).toBeLessThan(1800);
    expect(L[0].calls).toBeLessThanOrEqual(5);
    const top = (x: number, z: number) => colliderTop(colliders, x, z)!;
    // lidar 2021: flat roof, lantern, wings (their collider is level between eave and ridge), lobby, plaza beyond the edge
    expect(top(976, -744)).toBeCloseTo(350.3, 0);
    expect(top(976, -762)).toBeGreaterThan(356);
    for (const x of [957, 996]) expect(Math.abs(top(x, -756) - 353)).toBeLessThan(1);
    expect(top(976, -825)).toBeCloseTo(344.8, 1);
    // the terrace runs level up to the glass front, and nobody is shut in under the canopy
    expect(world.heightAt(976, -738)).toBeGreaterThan(344); expect(world.heightAt(976, -738)).toBeLessThan(345.2);
    expect(colliders.some((c) => c.kind === 'prism' && c.yMin < 346 && c.yMax > 345 && inside(c.polygon, 976, -741))).toBe(false);
    // it goes down into the slope under the wings and the yard
    expect(L[0].box.min.y).toBeLessThan(332);
  });
});

function inside(p: readonly (readonly [number, number])[], x: number, z: number): boolean {
  let r = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) r = !r;
  return r;
}
