/**
 * Collision for the world: building prisms (landmarks skipped; flat roofs walkable, pitched roofs via
 * walkable meshes), tree trunks, lamp posts (not climbable), benches (you can stand on them) and fountain rims.
 */
import { ROOF, SPECIES, type Points, type World } from '../data/types';
import type { Collider, Physics } from '../engine/types';
import { LAMP_HEIGHT } from './props';

export interface ColliderCounts { buildings: number; trees: number; lamps: number; benches: number; fountains: number; total: number }

/** Trunk radius (m) for a tree of this species and height. */
export function trunkRadius(species: number, height: number, crown: number): number {
  const k = species === SPECIES.redwood ? 0.15 : species === SPECIES.palm ? 0.16 : species === SPECIES.eucalyptus ? 0.075 : 0.085;
  return Math.max(0.12, Math.min(1.2, k * Math.max(crown, 0.8) + (species === SPECIES.redwood ? height * 0.006 : 0)));
}

/** Height of the bare trunk (to where the crown starts) as a share of the tree height. */
export function trunkShare(species: number): number {
  switch (species) {
    case SPECIES.redwood: return 0.3;
    case SPECIES.eucalyptus: return 0.55;
    case SPECIES.palm: return 0.86;
    case SPECIES.pine: return 0.5;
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

/** Every collider the world view registers (pure; returned in registration order). */
export function worldColliders(world: World, points: Points = pointsOutsideLandmarks(world)): { list: Collider[]; counts: ColliderCounts } {
  const list: Collider[] = [];
  const counts: ColliderCounts = { buildings: 0, trees: 0, lamps: 0, benches: 0, fountains: 0, total: 0 };
  for (const b of world.buildings) {
    if (b.landmark || b.footprint.length < 3) continue;
    const flat = b.roof === ROOF.flat;
    list.push({ kind: 'prism', polygon: b.footprint, yMin: b.base - 1, yMax: flat ? b.top : b.eave, climbable: true, walkableTop: flat });
    counts.buildings++;
  }
  const t = world.trees;
  for (let i = 0; i < t.count; i++) {
    const h = t.height[i];
    if (h < 3) continue;
    const sp = t.species[i];
    const r = trunkRadius(sp, h, t.radius[i]);
    list.push({ kind: 'cylinder', center: [t.x[i], t.z[i]], radius: r, yMin: t.y[i] - 0.5, yMax: t.y[i] + h * trunkShare(sp), climbable: true });
    counts.trees++;
  }
  for (const [x, z] of points.lamps) {
    const y = world.heightAt(x, z);
    list.push({ kind: 'cylinder', center: [x, z], radius: 0.14, yMin: y - 0.5, yMax: y + LAMP_HEIGHT + 0.3, climbable: false });
    counts.lamps++;
  }
  for (const b of points.benches) {
    const y = world.heightAt(b.x, b.z);
    list.push({ kind: 'box', center: [b.x, y + 0.24, b.z], half: [0.9, 0.24, 0.25], yaw: b.yaw, climbable: true, walkableTop: true });
    counts.benches++;
  }
  for (const f of points.fountains) {
    const y = world.heightAt(f.x, f.z);
    const r = Math.max(1.2, f.r) + 0.12;
    list.push({ kind: 'cylinder', center: [f.x, f.z], radius: r, yMin: y - 0.5, yMax: y + 0.52, climbable: true, walkableTop: true });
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
