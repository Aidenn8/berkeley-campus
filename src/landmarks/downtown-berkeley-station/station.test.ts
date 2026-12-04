import { describe, expect, it } from 'vitest';
import station from './index';
import { WAYS } from './entrances';
import { floorAt } from './parts';
import { colliderTop } from '../halls/check';
import { buildForTest, hasRealData, stats } from '../wheeler-hall/testkit';
import { createPhysics } from '../../engine/physics/world';
import { digPits } from '../registry';
import type * as THREE from 'three';


describe.skipIf(!hasRealData)('Downtown Berkeley station', () => {
  it('stays within its budget at every level of detail', async () => {
    const { obj } = await buildForTest(station);
    const lods: THREE.LOD[] = [];
    obj.traverse((o) => { if ((o as THREE.LOD).isLOD) lods.push(o as THREE.LOD); });
    for (const l of lods) {
      const s = l.levels.map((x) => stats(x.object));
      if (process.env.HALL_STATS) console.log(l.name, s.map((x) => `${x.tris} tris ${x.calls} draws`).join(' | '));
      for (const x of s) expect(x.nan).toBe(false);
      expect(s[0].tris).toBeLessThan(l.name === 'station plaza' ? 40_000 : 12_000);
      expect(s[s.length - 1].tris).toBeLessThan(2_500);
    }
    expect(lods).toHaveLength(8);
  });

  it('has a cut-out over each stairwell whenever the stairs under it are drawn, and only then', async () => {
    const { obj } = await buildForTest(station);
    for (const w of WAYS) {
      const lod = obj.children.find((o) => o.name === `station ${w.id}`) as THREE.LOD;
      const has = lod.levels.map((l) => l.object.children.some((m) => m.name.endsWith('cut-out')));
      expect(has).toEqual([true, true, false]);
    }
  });

  it('lets one walk down each flight to a closed grille and no further', async () => {
    const { colliders, world } = await buildForTest(station);
    const w2 = { ...world, heightAt: world.heightAt.bind(world) } as typeof world;
    digPits(w2, station.pits!);
    const ph = createPhysics(w2);
    for (const c of colliders) ph.addCollider(c);
    for (const w of WAYS) {
      const [a0, a1] = [w.s.line[0][0], w.gate];
      expect(floorAt(w.s.line, a0) - floorAt(w.s.line, a0 + 0.4)).toBeLessThan(0.45); // a step up from there to the street
      for (let v = a0 + 0.4; v < a1 - 0.48; v += 0.1) {
        const [x, z] = w.frame.xz(0, v), y = w.frame.base + floorAt(w.s.line, v);
        expect(Math.abs(w2.heightAt(x, z) - y), w.id).toBeLessThan(0.02);
        expect(ph.capsuleFree(x, y + 0.02, z), `${w.id} ${v}`).toBe(true);
      }
      const [x, z] = w.frame.xz(0, a1), top = colliderTop(colliders, x, z)!;
      expect(top - (w.frame.base + floorAt(w.s.line, a1))).toBeGreaterThan(2); // too high to jump
      expect(w.frame.base + floorAt(w.s.line, a1)).toBeLessThan(w.frame.base - 1);
    }
  });

  it('leaves the ground alone outside the stairwells', async () => {
    const { world } = await buildForTest(station);
    const w2 = { ...world, heightAt: world.heightAt.bind(world) } as typeof world;
    digPits(w2, station.pits!);
    for (const w of WAYS) for (const [u, v] of [[0, w.s.line[0][0] - 0.5], [w.s.hw + 0.5, 5], [-w.s.hw - 0.5, 5], [0, w.s.end + 0.6]]) {
      const [x, z] = w.frame.xz(u, v);
      expect(w2.heightAt(x, z)).toBe(world.heightAt(x, z));
    }
  });
});
