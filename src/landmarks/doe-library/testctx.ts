/** Test helpers: decode the shipped world in node and build a landmark with a minimal ctx. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { decodeWorld, gunzip, type WorldFile } from '../../data/load';
import type { World } from '../../data/types';
import type { Collider } from '../../engine/types';
import { findBuilding } from '../registry';
import type { Landmark, LandmarkCtx, SharedMaterials } from '../types';

const real = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'public', 'data');
const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

let cached: Promise<World> | null = null;
export function hasRealWorld(): boolean {
  try { readFileSync(join(real, 'world.json')); return true; } catch { return false; }
}
export function loadRealWorld(): Promise<World> {
  cached ??= (async () => {
    const rj = JSON.parse(readFileSync(join(real, 'world.json')).toString()) as WorldFile;
    const packs: Record<string, ArrayBuffer> = {};
    for (const [name, p] of Object.entries(rj.packs)) packs[name] = await gunzip(ab(readFileSync(join(real, p.file))));
    return decodeWorld(rj, packs, 'https://example.org/data/');
  })();
  return cached;
}

export interface Built {
  obj: THREE.Object3D;
  colliders: Collider[];
  walkables: THREE.Mesh[];
  lamps: number;
  triangles: number;
  meshes: number;
  box: THREE.Box3;
}

export async function buildWith(world: World, lm: Landmark): Promise<Built> {
  const colliders: Collider[] = [];
  const walkables: THREE.Mesh[] = [];
  let lamps = 0;
  const std = () => new THREE.MeshStandardMaterial();
  const mats = {
    granite: std(), graniteDark: std(), redTile: std(), brick: std(), concrete: std(), stucco: std(), bronze: std(),
    copper: std(), glass: std(), wood: std(), gold: std(), paintWhite: std(), metalDark: std(), grass: std(), water: std(),
    lampGlow: std(),
  } as SharedMaterials;
  const ctx: LandmarkCtx = {
    THREE,
    world,
    env: { night: 0, hours: 12 } as LandmarkCtx['env'],
    heightAt: (x, z) => world.heightAt(x, z),
    building: (k) => { const i = findBuilding(world, k); return i >= 0 ? world.buildings[i] : undefined; },
    mats,
    addCollider: (c) => { colliders.push(c); },
    addWalkable: (m) => { m.updateMatrixWorld(true); walkables.push(m); },
    addLamp: () => { lamps++; },
  };
  const obj = await lm.build(ctx);
  obj.updateMatrixWorld(true);
  let triangles = 0, meshes = 0;
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    meshes++;
    const g = m.geometry;
    triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  });
  const box = new THREE.Box3().setFromObject(obj, true);
  return { obj, colliders, walkables, lamps, triangles, meshes, box };
}

/** Every position attribute of every mesh is finite. */
export function allFinite(obj: THREE.Object3D): boolean {
  let ok = true;
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const a = m.geometry.getAttribute('position').array as ArrayLike<number>;
    for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) { ok = false; break; }
  });
  return ok;
}

/** Highest standable surface at (x, z) from the colliders and walkables (simple, for tests). */
export function standAt(b: Built, x: number, z: number, yFrom = 1e9): number {
  let best = -Infinity;
  const inPoly = (poly: [number, number][], px: number, pz: number) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i], [xj, zj] = poly[j];
      if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  };
  for (const c of b.colliders) {
    if (!c.walkableTop) continue;
    let top = -Infinity;
    if (c.kind === 'prism' && inPoly(c.polygon, x, z)) top = c.yMax;
    if (c.kind === 'cylinder' && Math.hypot(x - c.center[0], z - c.center[1]) <= c.radius) top = c.yMax;
    if (c.kind === 'box') {
      const dx = x - c.center[0], dz = z - c.center[2], cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
      const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
      if (Math.abs(lx) <= c.half[0] && Math.abs(lz) <= c.half[2]) top = c.center[1] + c.half[1];
    }
    if (top <= yFrom && top > best) best = top;
  }
  const ray = new THREE.Raycaster(new THREE.Vector3(x, yFrom === 1e9 ? 1000 : yFrom + 0.01, z), new THREE.Vector3(0, -1, 0));
  for (const m of b.walkables) {
    const hit = ray.intersectObject(m, false)[0];
    if (hit && hit.point.y > best) best = hit.point.y;
  }
  return best;
}
