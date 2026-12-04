/** Checks every hall shares: it replaces real shells, sits on the footprint, stays within budget at each level. */
import { expect } from 'vitest';
import * as THREE from 'three';
import type { Landmark } from '../types';
import { buildForTest, stats, type BuiltLandmark } from '../wheeler-hall/testkit';

export interface HallBudget { near?: number; mid?: number; far?: number; draws?: number; /** Shells that not every bake has (older or newer than public/data). */ newer?: string[]; /** How far the model may lie off OSM's outline (m), where the lidar shows that the outline is shifted. */ shifted?: number }

export async function checkHall(lm: Landmark, shells: string[], budget: HallBudget = {}): Promise<BuiltLandmark & { levels: ReturnType<typeof stats>[] }> {
  const built = await buildForTest(lm);
  const { world, obj, colliders } = built;
  expect([...lm.replaces].sort()).toEqual([...shells, ...(budget.newer ?? [])].sort());
  const feet = shells.map((n) => {
    const b = world.buildings.find((x) => x.id === n || x.name === n);
    expect(b, n).toBeTruthy();
    return b!;
  });
  // the object is one LOD, or a group holding LODs
  obj.updateMatrixWorld(true);
  const lods: THREE.LOD[] = [];
  obj.traverse((o) => { if ((o as THREE.LOD).isLOD) lods.push(o as THREE.LOD); });
  expect(lods.length).toBeGreaterThan(0);
  const levels = [0, 1, 2].map((i) => {
    let tris = 0, calls = 0, nan = false;
    const box = new THREE.Box3();
    for (const l of lods) { const s = stats(l.levels[i].object); tris += s.tris; calls += s.calls; nan ||= s.nan; box.union(s.box); }
    return { tris, calls, nan, box };
  });
  if (process.env.HALL_STATS) console.log(lm.id, levels.map((l) => `${l.tris} tris ${l.calls} draws`).join(' | '), colliders.length, 'colliders');
  for (const l of levels) expect(l.nan).toBe(false);
  expect(levels[0].tris).toBeLessThanOrEqual(budget.near ?? 60_000);
  expect(levels[1].tris).toBeLessThanOrEqual(budget.mid ?? 20_000);
  expect(levels[2].tris).toBeLessThanOrEqual(budget.far ?? 8_000);
  expect(levels[0].calls).toBeLessThanOrEqual(budget.draws ?? 12);
  // plan: the model covers the footprint and does not wander off it
  const foot = new THREE.Box3();
  for (const b of feet) for (const [x, z] of b.footprint) foot.expandByPoint(new THREE.Vector3(x, 0, z));
  const off = budget.shifted ?? 1.5;
  for (const l of levels) {
    expect(l.box.min.x).toBeLessThan(foot.min.x + off); expect(l.box.max.x).toBeGreaterThan(foot.max.x - off);
    expect(l.box.min.z).toBeLessThan(foot.min.z + off); expect(l.box.max.z).toBeGreaterThan(foot.max.z - off);
  }
  // it reaches into the ground all round the footprint's lowest corner
  const low = Math.min(...feet.flatMap((b) => b.footprint.map(([x, z]) => world.heightAt(x, z))));
  expect(levels[0].box.min.y).toBeLessThan(low + 0.5);
  expect(colliders.length).toBeGreaterThan(2);
  for (const v of lm.views ?? []) {
    expect(v.pos[1], `${v.name} above the ground`).toBeGreaterThan(world.heightAt(v.pos[0], v.pos[2]) + 1.2);
  }
  return { ...built, levels };
}

/** Top of the highest collider over a world point (m above sea level), or null. */
export function colliderTop(colliders: BuiltLandmark['colliders'], x: number, z: number): number | null {
  let best: number | null = null;
  for (const c of colliders) {
    let inside = false, top = 0;
    if (c.kind === 'prism') {
      top = c.yMax;
      const p = c.polygon;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside;
    } else if (c.kind === 'box') {
      const a = c.yaw ?? 0, dx = x - c.center[0], dz = z - c.center[2], u = dx * Math.cos(a) - dz * Math.sin(a), v = dx * Math.sin(a) + dz * Math.cos(a);
      inside = Math.abs(u) <= c.half[0] && Math.abs(v) <= c.half[2]; top = c.center[1] + c.half[1];
    } else { inside = Math.hypot(x - c.center[0], z - c.center[1]) <= c.radius; top = c.yMax; }
    if (inside) best = best === null ? top : Math.max(best, top);
  }
  return best;
}
