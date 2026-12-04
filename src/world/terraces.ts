/**
 * Raised paved decks over the terrain: Chemistry Plaza, the walks round Davis Hall, the terrace of the sports centre and the
 * others of pipeline/levels.json. Their tops wear the ground material (terrain.ts draws them with the tile they lie in);
 * the retaining walls with their parapets and the footbridges are concrete. World.heightAt knows the decks and steps, so
 * only walls and bridges need colliders.
 */
import * as THREE from 'three';
import type { GroundTile, Terraces, XZ } from '../data/types';
import { deckLevel } from '../data/terraces';
import type { Collider } from '../engine/types';
import { hash1 } from './glsl';
import { Boxes } from './sites';

/** Thickness of the walls, inside their outline (m). */
const WALL = 0.3;
const BRIDGE = 0.45;
/** Width of the slots in an open parapet. */
const SLOT = 0.19;
const CONCRETE = 0xa9a498, COPING = 0xb9b4a8;

/** Part of a ring inside a square cell (Sutherland-Hodgman; parts may stay joined by a line of no width). */
export function clipToCell(ring: readonly XZ[], x0: number, z0: number, x1: number, z1: number): XZ[] {
  let p: XZ[] = ring as XZ[];
  for (const [axis, at, sign] of [[0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]] as const) {
    const out: XZ[] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], da = (a[axis] - at) * sign, db = (b[axis] - at) * sign;
      if (da >= 0) out.push(a);
      if (da >= 0 !== db >= 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    p = out;
    if (!p.length) break;
  }
  return p;
}

/** Tops of the decks and steps, one geometry for each ground tile that has any. */
export function deckTops(t: Terraces, tiles: readonly GroundTile[]): { tile: number; geometry: THREE.BufferGeometry }[] {
  const pos = tiles.map((): number[] => []);
  const face = (ring: readonly XZ[], level: (x: number, z: number) => number) => {
    const x = ring.reduce((s, p) => s + p[0], 0) / ring.length, z = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    const out = pos[tiles.findIndex((q) => x >= q.x0 && x < q.x1 && z >= q.z0 && z < q.z1)];
    if (!out) return;
    for (const tri of THREE.ShapeUtils.triangulateShape(ring.map(([a, b]) => new THREE.Vector2(a, b)), [])) {
      const [a, b, c] = tri.map((i) => ring[i]);
      const turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(turn) < 1e-6) continue;
      for (const p of turn > 0 ? [a, c, b] : [a, b, c]) out.push(p[0], level(p[0], p[1]), p[1]); // facing up
    }
  };
  for (const d of t.decks) {
    if (d.built) continue;
    const nz = d.y.length / d.nx;
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < d.nx - 1; i++) {
        const x = d.x0 + i * d.cell, z = d.z0 + j * d.cell, p = clipToCell(d.ring, x, z, x + d.cell, z + d.cell);
        if (p.length > 2) face(p, (u, v) => deckLevel(d, u, v));
      }
    }
  }
  for (const r of t.ramps) {
    if (r.built) continue;
    const w = r.width / 2;
    const dir = r.pts.slice(1).map(([x, z], i): XZ => { const [a, b] = r.pts[i], l = Math.hypot(x - a, z - b); return [(x - a) / l, (z - b) / l]; });
    // square to the way at the ends, mitred at the bends
    const side = r.pts.map((_, i): XZ => {
      const a = dir[Math.max(0, i - 1)], b = dir[Math.min(dir.length - 1, i)], k = w / (1 + a[0] * b[0] + a[1] * b[1]);
      return [-(a[1] + b[1]) * k, (a[0] + b[0]) * k];
    });
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az, ay] = r.pts[i - 1], [bx, bz, by] = r.pts[i], [sa, sb] = [side[i - 1], side[i]], [dx, dz] = dir[i - 1], l = Math.hypot(bx - ax, bz - az);
      face([[ax + sa[0], az + sa[1]], [bx + sb[0], bz + sb[1]], [bx - sb[0], bz - sb[1]], [ax - sa[0], az - sa[1]]],
        (x, z) => ay + (by - ay) * Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l)));
    }
  }
  return pos.flatMap((p, tile) => {
    if (!p.length) return [];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geometry.computeVertexNormals(); // flat faces: the decks are level to a few centimetres a metre
    geometry.computeBoundingSphere();
    return [{ tile, geometry }];
  });
}

/** The walls and bridges: boxes to draw, and what to bump into. */
export function terraceWalls(t: Terraces): { boxes: Boxes; colliders: Collider[] } {
  const boxes = new Boxes(), colliders: Collider[] = [];
  const wall = (a: XZ, b: XZ, ya: number, yb: number, foot: number, parapet: number, thick: number, shade: number, slots = 0) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    if (l < 0.05) return;
    const ix = (-dz / l) * thick, iz = (dx / l) * thick, rise = (yb - ya) / 2, top = (ya + yb) / 2 + parapet, low = foot - 0.4 - Math.abs(rise);
    const mx = (a[0] + b[0] + ix) / 2, mz = (a[1] + b[1] + iz) / 2;
    // an open parapet: a plinth, concrete panels with slots between them, a rail on top
    const solid = slots > 0 ? top - parapet + 0.14 : top, n = slots > 0 ? Math.max(1, Math.round(l / slots)) : 0, gap = SLOT / l / 2;
    boxes.add([mx, (solid + low) / 2, mz], [dx / 2, rise, dz / 2], [0, (solid - low) / 2, 0], [ix / 2, 0, iz / 2], CONCRETE, shade);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5, h = 0.5 / n - gap;
      boxes.add([mx + dx * t, (solid + top) / 2 + rise * 2 * t, mz + dz * t], [dx * h, rise * 2 * h, dz * h], [0, (top - solid) / 2, 0], [(ix / 2) * 0.7, 0, (iz / 2) * 0.7], CONCRETE, shade * (0.98 + 0.04 * hash1(i * 7 + mx)));
    }
    if (n) boxes.add([mx, top - 0.06, mz], [dx / 2, rise, dz / 2], [0, 0.1, 0], [ix / 2, 0, iz / 2], CONCRETE, shade);
    if (parapet <= 0) return;
    boxes.add([mx, top + 0.035, mz], [dx / 2, rise, dz / 2], [0, 0.035, 0], [(ix / 2) * 1.25, 0, (iz / 2) * 1.25], COPING, shade);
    colliders.push({ kind: 'prism', polygon: [a, b, [b[0] + ix, b[1] + iz], [a[0] + ix, a[1] + iz]], yMin: low, yMax: top + Math.abs(rise) + 0.07, climbable: false, walkableTop: true });
  };
  t.walls.forEach(([ax, az, bx, bz, ya, yb, foot, parapet], i) => wall([ax, az], [bx, bz], ya, yb, foot, parapet, WALL, 0.97 + 0.06 * hash1(i * 13 + 5), t.slots?.[i]));
  for (const { ring: [p, q, r, s], y } of t.bridges) {
    boxes.add([(p[0] + r[0]) / 2, y - BRIDGE / 2 + 0.01, (p[1] + r[1]) / 2], [(q[0] - p[0]) / 2, 0, (q[1] - p[1]) / 2], [0, BRIDGE / 2, 0],
      [(s[0] - p[0]) / 2, 0, (s[1] - p[1]) / 2], COPING, 0.97);
    colliders.push({ kind: 'prism', polygon: [p, q, r, s], yMin: y - BRIDGE, yMax: y, climbable: false, walkableTop: true });
    for (const [a, b] of [[s, p], [q, r]] as const) wall(a, b, y, y, y - BRIDGE + 0.4, 1.05, 0.2, 1);
  }
  return { boxes, colliders };
}

export interface TerracesView {
  group: THREE.Group;
  colliders: Collider[];
  dispose(): void;
}

export function createTerraces(t: Terraces | undefined): TerracesView {
  const group = new THREE.Group();
  group.name = 'terraces';
  if (!t) return { group, colliders: [], dispose() {} };
  const { boxes, colliders } = terraceWalls(t);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  mat.name = 'terrace walls';
  const mesh = new THREE.Mesh(boxes.geometry(), mat);
  mesh.name = 'terrace walls';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  if (boxes.pos.length) group.add(mesh);
  return { group, colliders, dispose() { mesh.geometry.dispose(); mat.dispose(); } };
}
