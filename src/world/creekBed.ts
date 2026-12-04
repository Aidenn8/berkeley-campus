/**
 * Creek beds. Under trees the lidar sees few points of the bed, so the ground grid has humps in it that hide the water for a
 * few metres at a time and break the creek into puddles. Where a hump stands less than a road fill above the water, the bed
 * is dug down to it, with sloping banks. Runs once, before anything reads the ground. Road fills and whatever crosses at
 * ground level stay as they are.
 */
import type { World } from '../data/types';
import { CREEK_LIFT, creekCrossings, creekRibbon } from './water';

/** Half-width (m) of the flat bed, how far out the banks are sloped, their slope (m per m), and the deepest cut (m). */
const BED = 1, REACH = 2, BANK = 1, DEEPEST = 0.7;

/** Digs the beds in world.terrain; returns how many ground cells were lowered. */
export function digCreekBeds(world: Pick<World, 'terrain' | 'creeks' | 'paths' | 'traffic' | 'heightAt'>): number {
  const g = world.terrain;
  const crossing = creekCrossings(world);
  // Every creek's cuts are worked out from the ground as surveyed, then made.
  const cap = new Map<number, number>();
  for (const c of world.creeks) {
    const rib = creekRibbon(c, (x, z) => world.heightAt(x, z), crossing);
    if (!rib) continue;
    const P = rib.getAttribute('position');
    const wet = new Set<number>(Array.from(rib.index!.array));
    for (let k = 1; k < P.count; k += 3) {
      if (!wet.has(k)) continue;
      const x = P.getX(k), z = P.getZ(k), bed = P.getY(k) - CREEK_LIFT;
      const i0 = Math.ceil((x - REACH - g.x0) / g.cell), i1 = Math.floor((x + REACH - g.x0) / g.cell);
      const j0 = Math.ceil((z - REACH - g.z0) / g.cell), j1 = Math.floor((z + REACH - g.z0) / g.cell);
      for (let j = Math.max(0, j0); j <= Math.min(g.nz - 1, j1); j++) {
        for (let i = Math.max(0, i0); i <= Math.min(g.nx - 1, i1); i++) {
          const r = Math.hypot(g.x0 + i * g.cell - x, g.z0 + j * g.cell - z), at = j * g.nx + i;
          if (r > REACH) continue;
          const y = Math.max(bed + Math.max(0, r - BED) * BANK, g.data[at] - DEEPEST);
          if (y < g.data[at] && y < (cap.get(at) ?? Infinity)) cap.set(at, y);
        }
      }
    }
    rib.dispose();
  }
  let dug = 0;
  for (const [at, y] of cap) {
    if (crossing(g.x0 + (at % g.nx) * g.cell, g.z0 + Math.floor(at / g.nx) * g.cell)) continue;
    g.data[at] = y;
    dug++;
  }
  return dug;
}
