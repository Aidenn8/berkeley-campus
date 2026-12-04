import { describe, expect, it } from 'vitest';
import type { World } from '../data/types';
import creekBridges from '../landmarks/creek-bridges';
import { hasRealWorld, loadRealWorld } from '../landmarks/doe-library/testctx';
import { trunkRadius } from './colliders';
import { footOf, stairWays, trunksOff, type Way } from './trunks';

const trees = (rows: [number, number, number, number, number][]): World['trees'] => ({
  count: rows.length, x: Float32Array.from(rows, (r) => r[0]), z: Float32Array.from(rows, (r) => r[1]), y: new Float32Array(rows.length),
  height: Float32Array.from(rows, (r) => r[2]), radius: Float32Array.from(rows, (r) => r[3]), species: Uint8Array.from(rows, (r) => r[4]),
}) as unknown as World['trees'];

/** Trunks whose foot reaches over the edge of a way. */
function onWays(t: World['trees'], ways: Way[]): number {
  let n = 0;
  for (let i = 0; i < t.count; i++) for (const { a, b, half } of ways) {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), px = t.x[i] - a[0], pz = t.z[i] - a[1];
    const u = (px * dx + pz * dz) / l, v = (pz * dx - px * dz) / l;
    if (u >= 0 && u <= l && Math.abs(v) < half + footOf(trunkRadius(t.species[i], t.height[i], t.radius[i])) - 0.05) { n++; break; }
  }
  return n;
}

describe('trunks beside bridges and stairs', () => {
  it('goes sideways, to its own side, onto the ground there', () => {
    const way: Way = { a: [0, 0], b: [10, 0], half: 1.5 };
    const t = trees([[5, 1.4, 41, 10, 1], [5, -1.4, 41, 10, 1], [5, 6, 41, 10, 1], [20, 0, 41, 10, 1]]);
    expect(trunksOff({ trees: t, heightAt: (_x, z) => z }, [way])).toBe(2);
    expect(onWays(t, [way])).toBe(0);
    expect([t.x[0], t.x[1]]).toEqual([5, 5]);
    expect(t.z[0]).toBeGreaterThan(1.5);
    expect(t.z[1]).toBeCloseTo(-t.z[0], 5);
    expect(t.y[0]).toBeCloseTo(t.z[0], 5);
    expect([t.z[2], t.x[3]]).toEqual([6, 20]);
  });

  it.skipIf(!hasRealWorld())('leaves every bridge and nearly every stair of the map free, and moves none far', async () => {
    const w = await loadRealWorld();
    const decks = creekBridges.decks!, ways = [...stairWays(w.paths), ...decks];
    const x = w.trees.x.slice(), z = w.trees.z.slice();
    expect(onWays(w.trees, ways)).toBeGreaterThan(0);
    const moved = trunksOff(w, ways);
    expect(moved).toBeLessThan(160);
    expect(onWays(w.trees, decks)).toBe(0);
    expect(onWays(w.trees, ways)).toBeLessThan(moved * 0.1);
    if (process.env.HALL_STATS) console.log('moved', moved, 'left', onWays(w.trees, ways), Array.from(x, (v, i) => Math.hypot(w.trees.x[i] - v, w.trees.z[i] - z[i])).sort((a, b) => b - a).slice(0, 8).map((v) => v.toFixed(2)).join(' '));
    for (let i = 0; i < w.trees.count; i++) expect(Math.hypot(w.trees.x[i] - x[i], w.trees.z[i] - z[i])).toBeLessThan(5);
  });
});
