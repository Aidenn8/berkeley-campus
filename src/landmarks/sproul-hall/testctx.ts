/**
 * Test helpers: decode the shipped public/data in node and build a landmark with a minimal ctx that records
 * colliders, walkable meshes and lamps.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { decodeWorld, gunzip, type WorldFile } from '../../data/load';
import type { World } from '../../data/types';
import type { Collider } from '../../engine/types';
import type { Landmark, LandmarkCtx, SharedMaterials } from '../types';

const real = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'public', 'data');
const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

export const hasRealData = (() => {
  try { readFileSync(join(real, 'world.json')); return true; } catch { return false; }
})();

let cached: Promise<World> | null = null;
export function loadRealWorld(): Promise<World> {
  cached ??= (async () => {
    const rj = JSON.parse(readFileSync(join(real, 'world.json')).toString()) as WorldFile;
    const packs: Record<string, ArrayBuffer> = {};
    for (const [name, p] of Object.entries(rj.packs)) packs[name] = await gunzip(ab(readFileSync(join(real, p.file))));
    return decodeWorld(rj, packs, 'https://example.org/data/');
  })();
  return cached;
}

function testMaterials(): SharedMaterials {
  const m = (c: number) => new THREE.MeshStandardMaterial({ color: c });
  return {
    granite: m(0xd9d3c5), graniteDark: m(0xa59f91), redTile: m(0xb0533a), brick: m(0x98503a), concrete: m(0xb9b4a9),
    stucco: m(0xe0d4bd), bronze: m(0x6e5434), copper: m(0x6f9b88), glass: m(0x27313b), wood: m(0x7a5a3c), gold: m(0xd9a72e),
    paintWhite: m(0xf1eee7), metalDark: m(0x3b3e42), grass: m(0x6c8f45), water: m(0x3e6c7b), lampGlow: m(0xfff1d8),
  };
}

export interface Built {
  obj: THREE.Object3D;
  colliders: Collider[];
  walkables: THREE.Mesh[];
  lamps: THREE.Vector3[];
  world: World;
}

export async function buildForTest(lm: Landmark): Promise<Built> {
  const world = await loadRealWorld();
  const colliders: Collider[] = [];
  const walkables: THREE.Mesh[] = [];
  const lamps: THREE.Vector3[] = [];
  const ctx: LandmarkCtx = {
    THREE,
    world,
    env: { night: 0, hours: 12 } as LandmarkCtx['env'],
    heightAt: (x, z) => world.heightAt(x, z),
    building: (k) => world.buildings.find((b) => b.id === k || b.name === k),
    mats: testMaterials(),
    addCollider: (c) => { colliders.push(c); },
    addWalkable: (m) => { m.updateMatrixWorld(true); walkables.push(m); },
    addLamp: (x, y, z) => { lamps.push(new THREE.Vector3(x, y, z)); },
  };
  const obj = await lm.build(ctx);
  obj.updateMatrixWorld(true);
  return { obj, colliders, walkables, lamps, world };
}

/** Triangles and draw calls (one per mesh), NaN check and world bounding box of an object. */
export function stats(obj: THREE.Object3D): { tris: number; calls: number; nan: boolean; box: THREE.Box3 } {
  let tris = 0, calls = 0, nan = false;
  const box = new THREE.Box3();
  obj.updateMatrixWorld(true);
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    calls++;
    const pos = m.geometry.getAttribute('position');
    tris += m.geometry.getIndex() ? m.geometry.getIndex()!.count / 3 : pos.count / 3;
    for (let i = 0; i < pos.array.length; i++) if (!Number.isFinite(pos.array[i])) { nan = true; break; }
    m.geometry.computeBoundingBox();
    box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld));
  });
  return { tris, calls, nan, box };
}

/** Highest walkable-mesh surface under (x, z), by a downward ray, or null. */
export function walkableHeight(meshes: THREE.Mesh[], x: number, z: number): number | null {
  const rc = new THREE.Raycaster(new THREE.Vector3(x, 1000, z), new THREE.Vector3(0, -1, 0));
  let best: number | null = null;
  for (const m of meshes) {
    m.material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const hit = rc.intersectObject(m, false)[0];
    if (hit && (best === null || hit.point.y > best)) best = hit.point.y;
  }
  return best;
}

function inPoly(poly: [number, number][], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Whether a collider's footprint contains (x, z). */
export function colliderContains(c: Collider, x: number, z: number): boolean {
  if (c.kind === 'cylinder') return Math.hypot(x - c.center[0], z - c.center[1]) <= c.radius;
  if (c.kind === 'prism') return inPoly(c.polygon, x, z);
  const [cx, , cz] = c.center, cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
  const dx = x - cx, dz = z - cz;
  const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
  return Math.abs(lx) <= c.half[0] && Math.abs(lz) <= c.half[2];
}

export function colliderTop(c: Collider): number {
  return c.kind === 'box' ? c.center[1] + c.half[1] : c.yMax;
}

export function colliderBottom(c: Collider): number {
  return c.kind === 'box' ? c.center[1] - c.half[1] : c.yMin;
}

/** Where a player would stand at (x, z): terrain, walkable collider tops and walkable meshes (like groundAt). */
export function standHeight(b: Built, x: number, z: number, yFrom = Infinity): number {
  let best = b.world.heightAt(x, z);
  for (const c of b.colliders) {
    if (!c.walkableTop) continue;
    const top = colliderTop(c);
    if (top <= yFrom && top > best && colliderContains(c, x, z)) best = top;
  }
  const w = walkableHeight(b.walkables, x, z);
  if (w !== null && w <= yFrom && w > best) best = w;
  return best;
}
