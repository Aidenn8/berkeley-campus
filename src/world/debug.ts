/**
 * Minimal debug view of a World: terrain (ground-map tiles if present, else a fallback colour), the outer
 * ring with the Bay, building shells in a flat material, tree placeholders, lamps that glow at night and
 * creek ribbons. Registers building prisms (and pitched roofs as walkable meshes) with the engine physics.
 * The real world renderer replaces this.
 */
import * as THREE from 'three';
import type { Engine } from '../engine/types';
import { PART, ROOF, type MeshChunk, type World } from '../data/types';
import { buildingSolids } from './zones';

export interface DebugWorld {
  group: THREE.Group;
  colliders: number;
  dispose(): void;
}

const GRASS = new THREE.Color(0x7d9a52);
const DRY = new THREE.Color(0xc2a865);
const SOIL = new THREE.Color(0x8f7d5e);
const SAND = new THREE.Color(0xb9ab8a);
const BAY = new THREE.Color(0x3d6f8f);

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Height-field mesh sampled from world.heightAt over [x0, x1] x [z0, z1]. */
function heightPatch(world: World, x0: number, z0: number, x1: number, z1: number, step: number, drop = 0, colour = true): THREE.BufferGeometry {
  const nx = Math.max(2, Math.round((x1 - x0) / step) + 1);
  const nz = Math.max(2, Math.round((z1 - z0) / step) + 1);
  const pos = new Float32Array(nx * nz * 3);
  const uv = new Float32Array(nx * nz * 2);
  const col = colour ? new Float32Array(nx * nz * 3) : null;
  const c = new THREE.Color();
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const x = x0 + (x1 - x0) * (ix / (nx - 1));
      const z = z0 + (z1 - z0) * (iz / (nz - 1));
      const y = world.heightAt(x, z) - drop;
      const i = iz * nx + ix;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      uv[i * 2] = ix / (nx - 1); uv[i * 2 + 1] = 1 - iz / (nz - 1);
      if (col) {
        const n = hash2(Math.floor(x / 9), Math.floor(z / 9)) * 0.5 + hash2(Math.floor(x / 3.1), Math.floor(z / 3.1)) * 0.5;
        if (y + drop <= 0.4) c.copy(BAY);
        else if (y + drop < 3) c.copy(SAND);
        else {
          // Golden grass up the eastern hills, green on the flats.
          c.copy(GRASS).lerp(DRY, THREE.MathUtils.smoothstep(y + drop, 120, 260));
          c.lerp(SOIL, 0.12 * n);
          c.multiplyScalar(0.92 + 0.12 * n);
        }
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
    }
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let k = 0;
  for (let iz = 0; iz < nz - 1; iz++) {
    for (let ix = 0; ix < nx - 1; ix++) {
      const a = iz * nx + ix, b = a + 1, d = a + nx, e = d + 1;
      idx[k++] = a; idx[k++] = d; idx[k++] = b;
      idx[k++] = b; idx[k++] = d; idx[k++] = e;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  return g;
}

function shellGeometry(world: World, chunk: MeshChunk): { geo: THREE.BufferGeometry; roofs: THREE.BufferGeometry | null } {
  const nv = chunk.position.length / 3;
  const col = new Float32Array(nv * 3);
  const c = new THREE.Color();
  for (let v = 0; v < nv; v++) {
    const b = world.buildings[chunk.bid[v]];
    const part = chunk.part[v];
    c.setHex(part === PART.roof ? b.roofColor : b.wallColor);
    if (part === PART.wall) {
      // Faint floor bands so heights read in screenshots.
      const vv = chunk.uv[v * 2 + 1];
      c.multiplyScalar(vv < 0.6 ? 0.82 : 1);
    }
    col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
  }
  // Drop triangles of buildings a landmark replaces.
  const keep: number[] = [];
  const roofTris: number[] = [];
  for (let t = 0; t < chunk.index.length; t += 3) {
    const a = chunk.index[t], b = chunk.index[t + 1], d = chunk.index[t + 2];
    const bld = world.buildings[chunk.bid[a]];
    if (bld?.landmark) continue;
    keep.push(a, b, d);
    if (chunk.part[a] === PART.roof && bld && (bld.zones?.[chunk.zone?.[a] ?? 0] ?? bld).roof !== ROOF.flat) roofTris.push(a, b, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(chunk.position, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(chunk.normal, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(keep);
  let roofs: THREE.BufferGeometry | null = null;
  if (roofTris.length) {
    roofs = new THREE.BufferGeometry();
    roofs.setAttribute('position', new THREE.BufferAttribute(chunk.position, 3));
    roofs.setIndex(roofTris);
  }
  return { geo, roofs };
}

const SPECIES_COLOR = [0x4f6b33, 0x3c5a34, 0x7d8f68, 0x6f8a3c, 0x5f7f3a, 0x40603a, 0x5d7a38, 0x4a6660, 0x4c6a34, 0x6f8a3c, 0x456838, 0x9a4a30, 0xc2a53a, 0xb0803a, 0x8a5a36, 0x5e6a32];

export function buildDebugWorld(engine: Engine, world: World): DebugWorld {
  const group = new THREE.Group();
  group.name = 'debug world';
  const disposables: { dispose(): void }[] = [];
  const handles: number[] = [];
  const track = <T extends { dispose(): void }>(x: T) => { disposables.push(x); return x; };

  // Outer ring (horizon + Bay), slightly lowered under the core.
  const o = world.outer;
  const outerGeo = track(heightPatch(world, o.x0, o.z0, o.x0 + (o.nx - 1) * o.cell, o.z0 + (o.nz - 1) * o.cell, Math.max(o.cell, 60), 1.5));
  const groundMat = track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  const outer = new THREE.Mesh(outerGeo, groundMat);
  outer.name = 'outer terrain';
  outer.receiveShadow = true;
  group.add(outer);

  // Core terrain: one patch per ground tile (textured), or a fallback-coloured mesh.
  const t = world.terrain;
  const tx1 = t.x0 + (t.nx - 1) * t.cell, tz1 = t.z0 + (t.nz - 1) * t.cell;
  const coreStep = Math.max(t.cell, Math.ceil(Math.sqrt(((tx1 - t.x0) * (tz1 - t.z0)) / 350_000)));
  if (world.ground.length > 0) {
    const loader = new THREE.TextureLoader();
    for (const tile of world.ground) {
      const tex = track(loader.load(tile.url));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      const mat = track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
      const geo = track(heightPatch(world, tile.x0, tile.z0, tile.x1, tile.z1, coreStep, 0, false));
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = true;
      group.add(m);
    }
  } else {
    const core = new THREE.Mesh(track(heightPatch(world, t.x0, t.z0, tx1, tz1, coreStep)), groundMat);
    core.name = 'core terrain';
    core.receiveShadow = true;
    group.add(core);
  }

  // Building shells + colliders.
  const shellMat = track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }));
  for (const chunk of world.shells) {
    const { geo, roofs } = shellGeometry(world, chunk);
    track(geo);
    const m = new THREE.Mesh(geo, shellMat);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    if (roofs) {
      track(roofs);
      const rm = new THREE.Mesh(roofs);
      rm.visible = false;
      engine.physics.addWalkable(rm);
    }
  }
  for (const b of world.buildings) {
    if (b.landmark) continue;
    for (const s of buildingSolids(b)) handles.push(engine.physics.addCollider({ kind: 'prism', ...s, climbable: true }));
  }

  // Trees: trunk + crown instances.
  const n = world.trees.count;
  if (n > 0) {
    const trunkGeo = track(new THREE.CylinderGeometry(0.16, 0.24, 1, 6));
    trunkGeo.translate(0, 0.5, 0);
    const crownGeo = track(new THREE.IcosahedronGeometry(1, 1));
    const trunkMat = track(new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.9 }));
    const crownMat = track(new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }));
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const h = world.trees.height[i], r = world.trees.radius[i];
      const x = world.trees.x[i], z = world.trees.z[i], y = world.trees.y[i];
      const sp = world.trees.species[i];
      const tall = sp === 1 || sp === 2 || sp === 5; // redwood, eucalyptus, pine: narrow crowns
      const crownH = tall ? h * 0.7 : Math.min(h * 0.6, r * 1.8);
      const trunkH = h - crownH * 0.75;
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, hash2(x, z) * Math.PI * 2);
      m4.compose(p.set(x, y, z), q, s.set(1 + h / 40, trunkH, 1 + h / 40));
      trunks.setMatrixAt(i, m4);
      const cr = tall ? Math.min(r, h * 0.18) : r;
      m4.compose(p.set(x, y + h - crownH / 2, z), q, s.set(cr, crownH / 2, cr));
      crowns.setMatrixAt(i, m4);
      c.setHex(SPECIES_COLOR[sp] ?? SPECIES_COLOR[0]).multiplyScalar(0.85 + 0.3 * hash2(z, x));
      crowns.setColorAt(i, c);
    }
    for (const im of [trunks, crowns]) {
      im.castShadow = true;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      group.add(im);
    }
    disposables.push({ dispose: () => { trunks.dispose(); crowns.dispose(); } });
  }

  // Lamps: dark posts, bulbs that glow at night (HDR so bloom picks them up).
  const lamps = world.points.lamps;
  let bulbMat: THREE.MeshBasicMaterial | null = null;
  if (lamps.length) {
    const postGeo = track(new THREE.CylinderGeometry(0.06, 0.09, 4, 6));
    postGeo.translate(0, 2, 0);
    const bulbGeo = track(new THREE.SphereGeometry(0.22, 12, 8));
    const postMat = track(new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.6, metalness: 0.3 }));
    bulbMat = track(new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: true }));
    const posts = new THREE.InstancedMesh(postGeo, postMat, lamps.length);
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, lamps.length);
    const m4 = new THREE.Matrix4();
    lamps.forEach(([x, z], i) => {
      const y = world.heightAt(x, z);
      posts.setMatrixAt(i, m4.makeTranslation(x, y, z));
      bulbs.setMatrixAt(i, m4.makeTranslation(x, y + 4.1, z));
      handles.push(engine.physics.addCollider({ kind: 'cylinder', center: [x, z], radius: 0.12, yMin: y - 0.5, yMax: y + 4.2, climbable: false }));
    });
    posts.castShadow = true;
    posts.computeBoundingSphere();
    bulbs.computeBoundingSphere();
    group.add(posts, bulbs);
    disposables.push({ dispose: () => { posts.dispose(); bulbs.dispose(); } });
  }

  // Creek ribbons.
  const waterMat = track(new THREE.MeshStandardMaterial({ color: 0x3f6f86, roughness: 0.25, metalness: 0.1 }));
  for (const creek of world.creeks) {
    const pts = creek.points;
    if (pts.length < 2) continue;
    const pos: number[] = [], idx: number[] = [];
    let k = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.ceil(len / 2));
      const nx = -(bz - az) / len * creek.width / 2, nz = (bx - ax) / len * creek.width / 2;
      for (let s = 0; s <= steps; s++) {
        if (i > 0 && s === 0) continue;
        const x = ax + (bx - ax) * (s / steps), z = az + (bz - az) * (s / steps);
        pos.push(x + nx, world.heightAt(x + nx, z + nz) + 0.15, z + nz, x - nx, world.heightAt(x - nx, z - nz) + 0.15, z - nz);
        if (k > 0) idx.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k - 1, 2 * k + 1, 2 * k);
        k++;
      }
    }
    const g = track(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, waterMat);
    m.receiveShadow = true;
    group.add(m);
  }
  for (const pond of world.ponds) {
    const shape = new THREE.Shape(pond.ring.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = track(new THREE.ShapeGeometry(shape));
    g.rotateX(-Math.PI / 2);
    g.translate(0, pond.level, 0);
    group.add(new THREE.Mesh(g, waterMat));
  }

  engine.scene.add(group);
  const off = engine.onUpdate(() => {
    if (bulbMat) {
      const nt = engine.env.night;
      // Off-white by day, warm HDR glow at night (continuous, never flashing).
      bulbMat.color.setRGB(1.0, 0.82, 0.55).multiplyScalar(0.6 + 5.5 * nt);
    }
  });

  return {
    group,
    colliders: handles.length,
    dispose() {
      off();
      for (const h of handles) engine.physics.removeCollider(h);
      engine.scene.remove(group);
      for (const d of disposables) d.dispose();
    },
  };
}
