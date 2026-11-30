/** Test helpers: decode the real baked world in node and build a landmark against a minimal ctx. */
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
export function realWorld(): Promise<World> {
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
  lamps: [number, number, number][];
  visible: THREE.Mesh[];
  triangles: number;
  box: THREE.Box3;
  hasNaN: boolean;
}

export async function buildWith(lm: Landmark, world: World): Promise<Built> {
  const colliders: Collider[] = [];
  const walkables: THREE.Mesh[] = [];
  const lamps: [number, number, number][] = [];
  const mat = () => new THREE.MeshStandardMaterial();
  const mats = new Proxy({} as Record<string, THREE.Material>, {
    get: (t, k: string) => (t[k] ??= mat()),
  }) as unknown as SharedMaterials;
  const ctx: LandmarkCtx = {
    THREE,
    world,
    env: { hours: 12, night: 0 } as LandmarkCtx['env'],
    heightAt: (x, z) => world.heightAt(x, z),
    building: (k) => { const i = findBuilding(world, k); return i >= 0 ? world.buildings[i] : undefined; },
    mats,
    addCollider: (c) => { colliders.push(c); },
    addWalkable: (m) => { m.updateMatrixWorld(true); walkables.push(m); },
    addLamp: (x, y, z) => { lamps.push([x, y, z]); },
  };
  const obj = await lm.build(ctx);
  obj.updateMatrixWorld(true);
  const visible: THREE.Mesh[] = [];
  let triangles = 0;
  let hasNaN = false;
  const box = new THREE.Box3();
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    visible.push(m);
    const g = m.geometry;
    const pos = g.getAttribute('position');
    triangles += (g.index ? g.index.count : pos.count) / 3;
    for (let i = 0; i < pos.array.length; i++) if (!Number.isFinite(pos.array[i])) { hasNaN = true; break; }
    g.computeBoundingBox();
    box.union(g.boundingBox!.clone().applyMatrix4(m.matrixWorld));
  });
  return { obj, colliders, walkables, lamps, visible, triangles, box, hasNaN };
}

/** Height of the highest walkable-mesh surface under (x, z), or null. */
export function walkHeight(walkables: THREE.Mesh[], x: number, z: number): number | null {
  const rc = new THREE.Raycaster(new THREE.Vector3(x, 1000, z), new THREE.Vector3(0, -1, 0));
  let best: number | null = null;
  for (const w of walkables) {
    const mesh = new THREE.Mesh(w.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    mesh.matrixWorld.copy(w.matrixWorld);
    for (const hit of rc.intersectObject(mesh)) if (best === null || hit.point.y > best) best = hit.point.y;
  }
  return best;
}
