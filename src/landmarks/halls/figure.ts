/**
 * Smooth solid figures (animals in bronze) from tapered limbs that flow into each other: each limb is a round cone, the
 * figure is their smooth union, cut into triangles once at build time. Own plain models, nobody's surface is copied.
 */
import * as THREE from 'three';
import type { PaveLayout } from '../materials';
import type { LandmarkCtx } from '../types';
import { hallMaterials, type HallMats, type V3 } from './kit';

export interface Limb {
  a: V3; b: V3;
  /** Radius at a and at b. */
  ra: number; rb: number;
  /** How far it flows into what came before it (m), 0.1 if not given. */
  soft?: number;
}

/** Distance to a round cone (a sphere of radius ra at a, of rb at b, and their common hull). */
function cone(l: Limb, x: number, y: number, z: number): number {
  const bx = l.b[0] - l.a[0], by = l.b[1] - l.a[1], bz = l.b[2] - l.a[2], L2 = bx * bx + by * by + bz * bz, px = x - l.a[0], py = y - l.a[1], pz = z - l.a[2];
  const rr = l.ra - l.rb, a2 = L2 - rr * rr;
  if (a2 <= 0) return Math.min(Math.hypot(px, py, pz) - l.ra, Math.hypot(x - l.b[0], y - l.b[1], z - l.b[2]) - l.rb);
  const il2 = 1 / L2, yy = px * bx + py * by + pz * bz, zz = yy - L2;
  const ex = px * L2 - bx * yy, ey = py * L2 - by * yy, ez = pz * L2 - bz * yy, x2 = ex * ex + ey * ey + ez * ez, y2 = yy * yy * L2, z2 = zz * zz * L2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - l.rb;
  if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - l.ra;
  return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - l.ra;
}

/** Shallow tool marks and fur: waves of a hand's breadth that break off and turn, 0 to 1. */
const coat = (x: number, y: number, z: number): number => {
  const w = Math.sin(x * 4.3 + y * 2.9) + Math.sin(z * 5.1 - y * 3.7 + 1), a = x * 19 + w * 2.2, b = z * 21 - w * 1.7 + y * 4, c = y * 15 + w * 2.6 + x * 5;
  return 0.5 + 0.2 * Math.sin(a) * Math.sin(b + 1.3) + 0.2 * Math.sin(b * 1.31) * Math.sin(c) + 0.1 * Math.sin(a * 1.7 + c);
};

/** The figure's surface in cells of `cell` metres (surface nets); normals follow the solid, so few triangles look round. `fur`: depth of the marks on it. */
export function figure(limbs: Limb[], cell: number, fur = 0): THREE.BufferGeometry {
  const lo = [0, 1, 2].map((i) => Math.min(...limbs.flatMap((l) => [l.a[i] - l.ra, l.b[i] - l.rb])) - cell * 1.5), hi = [0, 1, 2].map((i) => Math.max(...limbs.flatMap((l) => [l.a[i] + l.ra, l.b[i] + l.rb])) + cell * 1.5);
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell) + 1);
  const f = (x: number, y: number, z: number): number => {
    let d = 1e9;
    for (const l of limbs) { const e = cone(l, x, y, z), k = l.soft ?? 0.1, h = Math.max(0, k - Math.abs(d - e)) / (k || 1); d = Math.min(d, e) - (h * h * k) / 4; }
    return fur ? d + fur * coat(x, y, z) : d;
  };
  const F = new Float32Array(n[0] * n[1] * n[2]), id = (i: number, j: number, k: number): number => i + n[0] * (j + n[1] * k);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) F[id(i, j, k)] = f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const vert = new Int32Array(F.length).fill(-1), pos: number[] = [], nor: number[] = [], idx: number[] = [], e = cell * 0.2;
  for (let k = 0; k + 1 < n[2]; k++) for (let j = 0; j + 1 < n[1]; j++) for (let i = 0; i + 1 < n[0]; i++) {
    let sx = 0, sy = 0, sz = 0, m = 0;
    for (let c = 0; c < 8; c++) for (const ax of [1, 2, 4]) {
      if (c & ax) continue;
      const g = (q: number): number => F[id(i + (q & 1), j + ((q >> 1) & 1), k + ((q >> 2) & 1))], p = g(c), q = g(c | ax);
      if (p < 0 === q < 0) continue;
      const t = p / (p - q); m++;
      sx += (c & 1) + (ax === 1 ? t : 0); sy += ((c >> 1) & 1) + (ax === 2 ? t : 0); sz += ((c >> 2) & 1) + (ax === 4 ? t : 0);
    }
    if (!m) continue;
    const x = lo[0] + (i + sx / m) * cell, y = lo[1] + (j + sy / m) * cell, z = lo[2] + (k + sz / m) * cell;
    const gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e), L = Math.hypot(gx, gy, gz) || 1;
    vert[id(i, j, k)] = pos.length / 3; pos.push(x, y, z); nor.push(gx / L, gy / L, gz / L);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean): void => { if (Math.min(a, b, c, d) < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k + 1 < n[2]; k++) for (let j = 1; j + 1 < n[1]; j++) for (let i = 1; i + 1 < n[0]; i++) {
    const p = F[id(i, j, k)] < 0;
    if (p !== F[id(i + 1, j, k)] < 0) quad(vert[id(i, j - 1, k - 1)], vert[id(i, j, k - 1)], vert[id(i, j, k)], vert[id(i, j - 1, k)], !p);
    if (p !== F[id(i, j + 1, k)] < 0) quad(vert[id(i - 1, j, k - 1)], vert[id(i - 1, j, k)], vert[id(i, j, k)], vert[id(i, j, k - 1)], !p);
    if (p !== F[id(i, j, k + 1)] < 0) quad(vert[id(i - 1, j - 1, k)], vert[id(i, j - 1, k)], vert[id(i, j, k)], vert[id(i - 1, j, k)], !p);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

/** Kit materials whose copper is dark or gilt bronze in the figure's own colours (drawn with the other plain surfaces). */
export function withBronze(ctx: LandmarkCtx, pave?: PaveLayout): HallMats {
  const m = new THREE.MeshStandardMaterial({ name: 'landmark bronze', roughness: 0.62, metalness: 0.25, vertexColors: true });
  return { ...hallMaterials(ctx, pave), copper: m };
}
