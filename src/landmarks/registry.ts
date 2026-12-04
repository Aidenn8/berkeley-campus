/**
 * Landmark registry. Every folder src/landmarks/<id>/index.ts whose default export is a Landmark is found
 * automatically, so landmark builders never edit a shared list.
 *
 * Order at startup: markReplaced(world) → build the world view (which skips replaced buildings) →
 * buildLandmarks(...).
 */
import * as THREE from 'three';
import type { World } from '../data/types';
import type { Engine } from '../engine/types';
import { stairWays, trunksOff } from '../world/trunks';
import type { Landmark, LandmarkCtx, SharedMaterials } from './types';

const modules = import.meta.glob<{ default: Landmark }>('./*/index.ts', { eager: true });

export const LANDMARKS: Landmark[] = Object.values(modules)
  .map((m) => m.default)
  .filter((l): l is Landmark => !!l && typeof l.build === 'function')
  .sort((a, b) => a.id.localeCompare(b.id));

/** Resolve a name or OSM id ("w123") to a building index. Exact name match first, then case-insensitive. */
export function findBuilding(world: World, nameOrId: string): number {
  const byId = world.buildings.findIndex((b) => b.id === nameOrId);
  if (byId >= 0) return byId;
  const exact = world.buildings.findIndex((b) => b.name === nameOrId);
  if (exact >= 0) return exact;
  const lower = nameOrId.toLowerCase();
  return world.buildings.findIndex((b) => b.name?.toLowerCase() === lower);
}

/** Sets Building.landmark on every building a landmark replaces. Returns unresolved names per landmark. */
export function markReplaced(world: World, list: Landmark[] = LANDMARKS): Map<string, string[]> {
  const missing = new Map<string, string[]>();
  for (const lm of list) {
    for (const key of lm.replaces) {
      const i = findBuilding(world, key);
      if (i < 0) { missing.set(lm.id, [...(missing.get(lm.id) ?? []), key]); continue; }
      world.buildings[i].landmark = lm.id;
    }
  }
  for (const [id, keys] of missing) console.warn(`landmark ${id}: no building matches ${keys.join(', ')}`);
  clearTrees(world, list.flatMap((l) => l.clearTrees ?? []));
  trunksOff(world, [...stairWays(world.paths), ...list.flatMap((l) => l.decks ?? [])]);
  clearProps(world, list.flatMap((l) => l.clearProps ?? []));
  clearShops(world, new Set(list.filter((l) => l.clearShops).map((l) => l.id)));
  digPits(world, list.flatMap((l) => l.pits ?? []));
  return missing;
}

/** Lowers World.heightAt to the floor of the landmarks' stairwells. The drawn terrain stays as it is. */
export function digPits(world: World, pits: NonNullable<Landmark['pits']>): void {
  if (!pits.length) return;
  const ground = world.heightAt.bind(world), span = (ring: [number, number][], i: 0 | 1) => [Math.min(...ring.map((p) => p[i])), Math.max(...ring.map((p) => p[i]))];
  const list = pits.map((p) => ({ ...p, x: span(p.ring, 0), z: span(p.ring, 1) }));
  world.heightAt = (x, z) => {
    for (const p of list) {
      if (x < p.x[0] || x > p.x[1] || z < p.z[0] || z > p.z[1]) continue;
      let inside = false;
      for (let i = 0, j = p.ring.length - 1; i < p.ring.length; j = i++) {
        const [ax, az] = p.ring[i], [bx, bz] = p.ring[j];
        if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
      }
      if (inside) return p.height(x, z);
    }
    return ground(x, z);
  };
}

/** Drops the shop fronts, and the businesses in them, of buildings replaced by the given landmarks. Returns how many fronts went. */
export function clearShops(world: World, ids: ReadonlySet<string>): number {
  if (!world.shops || !ids.size) return 0;
  const { fronts, list, facades } = world.shops, at = new Map<number, number>();
  const replaced = (b: number) => ids.has(world.buildings[b]?.landmark ?? '');
  const kept = fronts.filter((f, i) => { const gone = replaced(f.building); if (!gone) at.set(i, at.size); return !gone; });
  world.shops = { ...world.shops, ...(facades ? { facades: facades.filter((f) => !replaced(f.building)) } : {}), fronts: kept, list: list.filter((s) => at.has(s.front)).map((s) => ({ ...s, front: at.get(s.front)! })) };
  return fronts.length - kept.length;
}

type Circle = { x: number; z: number; r: number; art?: boolean };
const inAny = (cs: Circle[], x: number, z: number) => cs.some((c) => (x - c.x) ** 2 + (z - c.z) ** 2 <= c.r * c.r);

/** Removes lamps, benches, bike racks and fountains whose position lies inside any circle. Returns how many went. */
export function clearProps(world: World, circles: Circle[]): number {
  if (!circles.length) return 0;
  const p = world.points;
  const before = p.lamps.length + p.benches.length + p.bikeRacks.length + p.fountains.length;
  world.points = {
    lamps: p.lamps.filter(([x, z]) => !inAny(circles, x, z)),
    benches: p.benches.filter((b) => !inAny(circles, b.x, b.z)),
    bikeRacks: p.bikeRacks.filter((b) => !inAny(circles, b.x, b.z)),
    fountains: p.fountains.filter((f) => !inAny(circles, f.x, f.z)),
  };
  const art = circles.filter((c) => c.art);
  if (art.length && world.details) world.details = { ...world.details, artwork: world.details.artwork.filter((a) => !inAny(art, a.x, a.z)), signs: world.details.signs.filter((s) => s.kind !== 'info' || !inAny(art, s.x, s.z)) };
  const q = world.points;
  return before - (q.lamps.length + q.benches.length + q.bikeRacks.length + q.fountains.length);
}

/** Removes trees whose trunk lies inside any circle, compacting World.trees in place. Returns how many went. */
export function clearTrees(world: World, circles: { x: number; z: number; r: number }[]): number {
  if (!circles.length) return 0;
  const t = world.trees;
  let w = 0;
  for (let i = 0; i < t.count; i++) {
    const hit = circles.some((c) => (t.x[i] - c.x) ** 2 + (t.z[i] - c.z) ** 2 <= c.r * c.r);
    if (hit) continue;
    if (w !== i) {
      t.x[w] = t.x[i]; t.z[w] = t.z[i]; t.y[w] = t.y[i];
      t.height[w] = t.height[i]; t.radius[w] = t.radius[i]; t.species[w] = t.species[i];
    }
    w++;
  }
  const removed = t.count - w;
  world.trees = {
    count: w, x: t.x.subarray(0, w), z: t.z.subarray(0, w), y: t.y.subarray(0, w),
    height: t.height.subarray(0, w), radius: t.radius.subarray(0, w), species: t.species.subarray(0, w), ...(t.under ? { under: t.under } : {}),
  };
  return removed;
}

export interface LandmarkScene {
  group: THREE.Group;
  built: string[];
  failed: { id: string; error: unknown }[];
  lamps: THREE.Vector3[];
}

export interface LampSpec { pos: THREE.Vector3; scale: number }

/** All landmark lamps as one instanced mesh (one draw call). */
export function instanceLamps(lamps: LampSpec[], mats: SharedMaterials): THREE.InstancedMesh | null {
  if (!lamps.length) return null;
  const geo = new THREE.SphereGeometry(0.22, 12, 8);
  const mesh = new THREE.InstancedMesh(geo, mats.lampGlow, lamps.length);
  const m = new THREE.Matrix4();
  lamps.forEach((l, i) => mesh.setMatrixAt(i, m.makeScale(l.scale, l.scale, l.scale).setPosition(l.pos)));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.name = 'landmark lamps';
  mesh.castShadow = false;
  return mesh;
}

export function createLandmarkCtx(engine: Engine, world: World, mats: SharedMaterials, lamps: LampSpec[]): LandmarkCtx {
  return {
    THREE,
    world,
    env: engine.env,
    heightAt: (x, z) => world.heightAt(x, z),
    building: (nameOrId) => {
      const i = findBuilding(world, nameOrId);
      return i >= 0 ? world.buildings[i] : undefined;
    },
    mats,
    addCollider: (c) => { engine.physics.addCollider(c); },
    addWalkable: (mesh) => { mesh.updateMatrixWorld(true); engine.physics.addWalkable(mesh); },
    addLamp: (x, y, z, opts) => {
      lamps.push({ pos: new THREE.Vector3(x, y, z), scale: opts?.intensity ? Math.max(0.5, Math.min(3, opts.intensity)) : 1 });
    },
  };
}

/** Builds each landmark in isolation: one that throws is reported and skipped, never breaks the game. */
export async function buildLandmarks(
  engine: Engine, world: World, mats: SharedMaterials, list: Landmark[] = LANDMARKS,
): Promise<LandmarkScene> {
  const group = new THREE.Group();
  group.name = 'landmarks';
  const lampSpecs: LampSpec[] = [];
  const ctx = createLandmarkCtx(engine, world, mats, lampSpecs);
  const built: string[] = [];
  const failed: { id: string; error: unknown }[] = [];
  for (const lm of list) {
    try {
      const obj = await lm.build(ctx);
      obj.name ||= lm.id;
      obj.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) { o.castShadow = o.userData.castShadow !== false; o.receiveShadow = true; }
      });
      group.add(obj);
      built.push(lm.id);
    } catch (error) {
      console.error(`landmark ${lm.id} failed to build`, error);
      failed.push({ id: lm.id, error });
    }
  }
  const lampMesh = instanceLamps(lampSpecs, mats);
  if (lampMesh) group.add(lampMesh);
  engine.scene.add(group);
  return { group, built, failed, lamps: lampSpecs.map((l) => l.pos) };
}
