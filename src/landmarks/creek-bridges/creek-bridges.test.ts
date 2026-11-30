import { describe, expect, it } from 'vitest';
import bridges, { BRIDGES } from './index';
import { buildWith, realWorld, walkHeight } from '../memorial-stadium/testkit';

describe('creek-bridges on the real world data', () => {
  it('builds within budget, with colliders and walkable decks at path level over the creek', async () => {
    const w = await realWorld();
    const b = await buildWith(bridges, w);
    process.stderr.write(`creek-bridges: ${b.triangles} triangles, ${b.visible.length} meshes, ${b.colliders.length} colliders, ${b.walkables.length} walkables\n`);
    expect(bridges.replaces).toEqual([]);
    expect(b.hasNaN).toBe(false);
    expect(b.triangles).toBeLessThanOrEqual(40000);
    expect(b.visible.length).toBeLessThanOrEqual(12);
    expect(b.colliders.length).toBeGreaterThan(BRIDGES.length);
    expect(b.walkables.length).toBe(1);
    // The scene spans the campus creek from the Grinnell bridge to the Faculty Club.
    expect(b.box.min.x).toBeLessThan(-620);
    expect(b.box.max.x).toBeGreaterThan(190);

    for (const s of BRIDGES) {
      const ends = [s.a, s.b].map(([x, z]) => ({ walk: walkHeight(b.walkables, x, z), ground: w.heightAt(x, z) }));
      for (const e of ends) {
        expect(e.walk, s.name).not.toBeNull();
        // Decks meet the paths: within a step of the lidar ground at each OSM end.
        expect(Math.abs(e.walk! - e.ground), s.name).toBeLessThan(0.45);
      }
      const mx = (s.a[0] + s.b[0]) / 2, mz = (s.a[1] + s.b[1]) / 2;
      const mid = walkHeight(b.walkables, mx, mz);
      expect(mid, s.name).not.toBeNull();
      // Never below the ground under the middle of the deck.
      expect(mid!, s.name).toBeGreaterThan(w.heightAt(mx, mz) - 0.05);
      // A walkway, not a jump: no step between the ends and the middle beyond the camber and slope.
      const lo = Math.min(ends[0].walk!, ends[1].walk!), hi = Math.max(ends[0].walk!, ends[1].walk!);
      expect(mid!, s.name).toBeLessThan(hi + 0.6);
      expect(mid!, s.name).toBeGreaterThan(lo - 0.3);
    }
  });

  it('the Class of 1910 Bridge crosses the ravine on an arch, its steps climb to the gate on the north bank', async () => {
    const w = await realWorld();
    const b = await buildWith(bridges, w);
    // Deck over the creek well above the bed.
    const bedX = 105.8, bedZ = 13.4;
    const deck = walkHeight(b.walkables, bedX, bedZ)!;
    expect(deck - w.heightAt(bedX, bedZ)).toBeGreaterThan(2.0);
    // The gate stands past the head of the steps, at the north bank's level.
    const gate = (b.obj.userData.hearst as { arch: [number, number, number] }).arch;
    expect(Math.abs(gate[1] - 2.5 - w.heightAt(gate[0], gate[2]))).toBeLessThan(0.6);
  });
});
