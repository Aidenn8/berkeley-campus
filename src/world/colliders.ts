/**
 * Collision for the world: building prisms (landmarks skipped; flat roofs walkable, pitched roofs via
 * walkable meshes), tree trunks, lamp posts (not climbable), benches (you can stand on them) and fountain rims.
 */
import { ROOF, SPECIES, type Points, type World } from '../data/types';
import type { Collider, Physics } from '../engine/types';
import { raisedWalls } from './buildingDetail';
import { basinOf } from './fountains';
import { LAMP_HEIGHT, MAST_HEIGHT } from './props';
import { MODEL, modelOf, pollardRadius } from './treeShapes';
import { buildingSolids } from './zones';

export interface ColliderCounts { buildings: number; trees: number; lamps: number; benches: number; fountains: number; total: number }

/** Trunk radius (m) for a tree of this species and height. */
export function trunkRadius(species: number, height: number, crown: number): number {
  const m = modelOf(species, height);
  if (m === MODEL.plane) return Math.max(0.12, 0.09 * pollardRadius(height, crown));
  const k = m === MODEL.redwood ? 0.1 : m === MODEL.palm ? 0.15 : m === MODEL.fanPalm ? 0.13 : m === MODEL.stonePine ? 0.07 : 0.085;
  return Math.max(0.12, Math.min(1.2, k * Math.max(crown, 0.8)));
}

/** Height of the bare trunk (to where the crown starts) as a share of the tree height. */
export function trunkShare(species: number): number {
  switch (species) {
    case SPECIES.oak: case SPECIES.evergreen: return 0.32;
    case SPECIES.redwood: case SPECIES.dawnRedwood: case SPECIES.poplar: case SPECIES.cedar: return 0.25;
    case SPECIES.eucalyptus: case SPECIES.stonePine: return 0.52;
    case SPECIES.palm: case SPECIES.fanPalm: return 0.82;
    default: return 0.42;
  }
}

/**
 * Street furniture outside the footprints of buildings that landmarks replace: a hand-built landmark owns its
 * own ground (roof gardens, terraces, plazas on a platform), so data lamps/benches inside it would be buried.
 */
export function pointsOutsideLandmarks(world: Pick<World, 'buildings' | 'points'>): Points {
  const rings = world.buildings.filter((b) => b.landmark && b.footprint.length >= 3).map((b) => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of b.footprint) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    return { ring: b.footprint, minX, maxX, minZ, maxZ };
  });
  const inside = (x: number, z: number) => rings.some((r) => {
    if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) return false;
    let c = false;
    for (let i = 0, j = r.ring.length - 1; i < r.ring.length; j = i++) {
      const [xi, zi] = r.ring[i], [xj, zj] = r.ring[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  });
  const p = world.points;
  return {
    lamps: p.lamps.filter(([x, z]) => !inside(x, z)),
    benches: p.benches.filter((b) => !inside(b.x, b.z)),
    fountains: p.fountains.filter((f) => !inside(f.x, f.z)),
    bikeRacks: p.bikeRacks.filter((b) => !inside(b.x, b.z)),
  };
}

/** Trunk colliders for generated trees (e.g. the grove fill): same sizes as the data trees. */
export function treeColliders(trees: readonly { x: number; z: number; y: number; h: number; r: number; species: number }[]): Collider[] {
  return trees.filter((t) => t.h >= 3).map((t) => ({
    kind: 'cylinder' as const, center: [t.x, t.z] as [number, number], radius: trunkRadius(t.species, t.h, t.r),
    yMin: t.y - 0.5, yMax: t.y + t.h * trunkShare(t.species), climbable: true,
  }));
}

/**
 * Gable ends and the high sides of lean-to roofs that stand on a lower roof of the same building: the prism of a pitched
 * zone stops at its eave, so someone on the lower roof would walk in under the slope. Columns of about a metre up to the wall's top.
 */
export function gableColliders(world: Pick<World, 'buildings' | 'shells'>): Collider[] {
  const out: Collider[] = [];
  for (const chunk of world.shells) {
    for (const w of raisedWalls(world.buildings, chunk)) {
      const b = world.buildings[w.bid], z = b.zones?.[w.zone];
      if (!z || z.roof === ROOF.flat || z.open) continue;
      const from = Math.max(z.eave - b.base, w.bottom);
      if (Math.max(w.topA, w.topB) < from + 0.6) continue;
      const len = Math.hypot(w.bx - w.ax, w.bz - w.az), n = Math.max(1, Math.round(len));
      const nl = Math.hypot(w.nx, w.nz) || 1, ix = (-w.nx / nl) * 0.3, iz = (-w.nz / nl) * 0.3;
      for (let i = 0; i < n; i++) {
        const s = i / n, e = (i + 1) / n, top = w.topA + (w.topB - w.topA) * (s + e) / 2 - 0.1;
        if (top < from + 0.4) continue;
        const x0 = w.ax + (w.bx - w.ax) * s, z0 = w.az + (w.bz - w.az) * s, x1 = w.ax + (w.bx - w.ax) * e, z1 = w.az + (w.bz - w.az) * e;
        out.push({
          kind: 'prism', polygon: [[x0, z0], [x1, z1], [x1 + ix, z1 + iz], [x0 + ix, z0 + iz]],
          yMin: b.base + from - 0.1, yMax: b.base + top, climbable: true,
        });
      }
    }
  }
  return out;
}

/** Every collider the world view registers (pure; returned in registration order). */
export function worldColliders(world: World, points: Points = pointsOutsideLandmarks(world)): { list: Collider[]; counts: ColliderCounts } {
  const list: Collider[] = [];
  const counts: ColliderCounts = { buildings: 0, trees: 0, lamps: 0, benches: 0, fountains: 0, total: 0 };
  for (const b of world.buildings) {
    if (b.landmark || b.footprint.length < 3) continue;
    for (const s of buildingSolids(b)) list.push({ kind: 'prism', ...s, climbable: true });
    counts.buildings++;
  }
  list.push(...gableColliders(world));
  const t = world.trees;
  for (let i = 0; i < t.count; i++) {
    const h = t.height[i];
    if (h < 3) continue;
    const sp = t.species[i];
    const r = trunkRadius(sp, h, t.radius[i]);
    list.push({ kind: 'cylinder', center: [t.x[i], t.z[i]], radius: r, yMin: t.y[i] - 0.5, yMax: t.y[i] + h * trunkShare(sp), climbable: true });
    counts.trees++;
  }
  for (const [x, z, arm] of points.lamps) {
    const y = world.heightAt(x, z);
    list.push({ kind: 'cylinder', center: [x, z], radius: 0.14, yMin: y - 0.5, yMax: y + (arm === undefined ? LAMP_HEIGHT + 0.3 : MAST_HEIGHT - 1.5), climbable: false });
    counts.lamps++;
  }
  for (const b of points.benches) {
    const y = world.heightAt(b.x, b.z);
    list.push({ kind: 'box', center: [b.x, y + 0.24, b.z], half: [0.9, 0.24, 0.25], yaw: b.yaw, climbable: true, walkableTop: true });
    counts.benches++;
  }
  for (const f of points.fountains) {
    const b = basinOf(f), y = world.heightAt(b.x, b.z);
    list.push({ kind: 'cylinder', center: [b.x, b.z], radius: b.r + (b.still ? 0 : 0.12), yMin: y - 0.5, yMax: y + b.top, climbable: true, walkableTop: true });
    counts.fountains++;
  }
  counts.total = list.length;
  return { list, counts };
}

/** Registers the world's colliders; returns handles (for dispose) and counts. */
export function registerColliders(world: World, physics: Pick<Physics, 'addCollider'>, points?: Points): { handles: number[]; counts: ColliderCounts } {
  const { list, counts } = worldColliders(world, points);
  const handles = list.map((c) => physics.addCollider(c));
  return { handles, counts };
}
