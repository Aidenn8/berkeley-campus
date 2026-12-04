/**
 * Trunks beside bridges and stairs. The lidar shows where the middle of a crown is, not where the trunk stands, so a
 * big trunk can end up on a footbridge or a flight of steps. Those few go sideways until the way is free.
 */
import type { World } from '../data/types';
import { trunkRadius } from './colliders';

/** A straight way trunks keep off: its middle line and half its width with the rails (m). */
export interface Way { a: readonly [number, number]; b: readonly [number, number]; half: number }

/** How far from its middle a trunk's foot reaches (m), given its collision radius: the foot is flared. */
export const footOf = (radius: number): number => radius * 1.4 + 0.1;
const REACH = footOf(1.2);

/** Moves trunks off the ways, in place. Returns how many moved. */
export function trunksOff(world: Pick<World, 'trees' | 'heightAt'>, ways: Way[]): number {
  const CELL = 12, cells = new Map<string, Way[]>();
  for (const w of ways) {
    const r = w.half + REACH, c = (v: number) => Math.floor(v / CELL);
    for (let i = c(Math.min(w.a[0], w.b[0]) - r); i <= c(Math.max(w.a[0], w.b[0]) + r); i++) {
      for (let j = c(Math.min(w.a[1], w.b[1]) - r); j <= c(Math.max(w.a[1], w.b[1]) + r); j++) {
        const k = `${i},${j}`, l = cells.get(k);
        if (l) l.push(w); else cells.set(k, [w]);
      }
    }
  }
  const t = world.trees;
  let moved = 0;
  for (let i = 0; i < t.count; i++) {
    const near = cells.get(`${Math.floor(t.x[i] / CELL)},${Math.floor(t.z[i] / CELL)}`);
    if (!near) continue;
    const r = footOf(trunkRadius(t.species[i], t.height[i], t.radius[i]));
    let hit = false;
    for (const { a, b, half } of near) {
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1e-6, ux = dx / l, uz = dz / l;
      const px = t.x[i] - a[0], pz = t.z[i] - a[1], u = px * ux + pz * uz, v = pz * ux - px * uz, need = half + r;
      if (u < -r || u > l + r || Math.abs(v) >= need - 0.01) continue;
      const push = (v < 0 ? -need : need) - v;
      t.x[i] -= uz * push;
      t.z[i] += ux * push;
      hit = true;
    }
    if (hit) { t.y[i] = world.heightAt(t.x[i], t.z[i]); moved++; }
  }
  return moved;
}

/** The flights of steps of the walking map, as ways. */
export function stairWays(paths: World['paths']): Way[] {
  return paths.filter((p) => p.kind === 'steps').flatMap((p) => p.points.slice(1).map((b, i) => ({ a: p.points[i], b, half: p.width / 2 })));
}
