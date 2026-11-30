/**
 * Test helpers for the Howard buildings: decode the shipped public/data in node and build a landmark with a
 * minimal ctx that records colliders, walkable meshes and lamps.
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

export const hasRealData = (() => { try { readFileSync(join(real, 'world.json')); return true; } catch { return false; } })();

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

export interface BuiltLandmark {
  obj: THREE.Object3D;
  colliders: Collider[];
  walkables: THREE.Mesh[];
  lamps: THREE.Vector3[];
  world: World;
}

export async function buildForTest(lm: Landmark): Promise<BuiltLandmark> {
  const world = await loadRealWorld();
  const colliders: Collider[] = [];
  const walkables: THREE.Mesh[] = [];
  const lamps: THREE.Vector3[] = [];
  const find = (key: string) => world.buildings.find((b) => b.id === key || b.name === key);
  const ctx: LandmarkCtx = {
    THREE,
    world,
    env: { night: 0, hours: 12 } as LandmarkCtx['env'],
    heightAt: (x, z) => world.heightAt(x, z),
    building: (k) => find(k) ?? world.buildings.find((b) => b.name?.toLowerCase() === k.toLowerCase()),
    mats: testMaterials(),
    addCollider: (c) => { colliders.push(c); },
    addWalkable: (m) => { m.updateMatrixWorld(true); walkables.push(m); },
    addLamp: (x, y, z) => { lamps.push(new THREE.Vector3(x, y, z)); },
  };
  const obj = await lm.build(ctx);
  return { obj, colliders, walkables, lamps, world };
}

/** Triangles and draw calls (one per mesh) of a built object. */
export function stats(obj: THREE.Object3D): { tris: number; calls: number; nan: boolean; box: THREE.Box3 } {
  let tris = 0, calls = 0, nan = false;
  const box = new THREE.Box3();
  obj.updateMatrixWorld(true);
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    calls++;
    const g = m.geometry;
    const pos = g.getAttribute('position');
    tris += g.getIndex() ? g.getIndex()!.count / 3 : pos.count / 3;
    for (let i = 0; i < pos.array.length; i++) if (!Number.isFinite(pos.array[i])) { nan = true; break; }
    g.computeBoundingBox();
    box.union(g.boundingBox!.clone().applyMatrix4(m.matrixWorld));
  });
  return { tris, calls, nan, box };
}

/** Highest walkable-mesh surface under (x, z), by a downward ray. */
export function walkableHeight(meshes: THREE.Mesh[], x: number, z: number): number | null {
  const rc = new THREE.Raycaster(new THREE.Vector3(x, 1000, z), new THREE.Vector3(0, -1, 0));
  let best: number | null = null;
  for (const m of meshes) {
    const saved = m.visible;
    m.visible = true;
    for (const h of rc.intersectObject(m, false)) best = best === null ? h.point.y : Math.max(best, h.point.y);
    m.visible = saved;
  }
  return best;
}
