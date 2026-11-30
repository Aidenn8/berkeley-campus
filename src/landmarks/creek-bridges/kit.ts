/**
 * Geometry helpers shared by the creek bridges and the Faculty Club: sheared bars along 3D segments,
 * vertical slabs with holes (arches, gateways), tinted rubble faces, and vertex-coloured copies of the shared
 * landmark materials that keep their world-space detail shader.
 */
import * as THREE from 'three';
import { Mesher, type P2, type V3 } from '../memorial-stadium/kit';

export type { P2, V3 };

/**
 * A vertex-coloured copy of a shared material. The copy keeps the shared detail shader (weathering, tile
 * courses, brick coursing), and its base colour is white so the vertex colours give the final tone.
 */
export function vcFrom(base: THREE.Material, opts: { roughness?: number; metalness?: number } = {}): THREE.MeshStandardMaterial {
  const src = base as THREE.MeshStandardMaterial;
  const m = src.clone();
  m.vertexColors = true;
  if (m.color) m.color.set(0xffffff);
  m.onBeforeCompile = src.onBeforeCompile;
  m.customProgramCacheKey = src.customProgramCacheKey;
  if (opts.roughness !== undefined) m.roughness = opts.roughness;
  if (opts.metalness !== undefined) m.metalness = opts.metalness;
  return m;
}

/** Deterministic pseudo-random in [0, 1). */
export function hash01(n: number): number {
  let x = (n | 0) * 374761393 + 668265263;
  x = (x ^ (x >>> 13)) * 1274126177;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** Mix two sRGB hex colours (t = 0 gives a). */
export function mixHex(a: number, b: number, t: number): number {
  const ch = (s: number) => {
    const x = (a >> s) & 255, y = (b >> s) & 255;
    return Math.round(x + (y - x) * t) & 255;
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Scale an sRGB hex colour. */
export function shade(c: number, k: number): number {
  const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((c >> s) & 255) * k)));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * A bar along the 3D segment p0 -> p1: horizontal width w across the segment, vertical height h (centred on
 * the segment). Its long sides stay vertical even when the bar slopes (a sheared box), so rails and stringers
 * meet vertical posts cleanly. 12 triangles (10 with skipEnds).
 */
export function bar(m: Mesher, p0: V3, p1: V3, w: number, h: number, color: number, skipEnds = false, topColor = color): void {
  const dx = p1[0] - p0[0], dz = p1[2] - p0[2];
  let len = Math.hypot(dx, dz);
  let sx: number, sz: number;
  if (len < 1e-6) { sx = 1; sz = 0; len = 0; } else { sx = -dz / len; sz = dx / len; }
  const hw = w / 2, hh = h / 2;
  const c = (p: V3, s: number, t: number): V3 => [p[0] + sx * hw * s, p[1] + hh * t, p[2] + sz * hw * s];
  const a00 = c(p0, -1, -1), a10 = c(p0, 1, -1), a11 = c(p0, 1, 1), a01 = c(p0, -1, 1);
  const b00 = c(p1, -1, -1), b10 = c(p1, 1, -1), b11 = c(p1, 1, 1), b01 = c(p1, -1, 1);
  m.quad(a10, b10, b11, a11, [sx, 0, sz], color);
  m.quad(a00, a01, b01, b00, [-sx, 0, -sz], color);
  m.quad(a01, a11, b11, b01, [0, 1, 0], topColor);
  m.quad(a00, b00, b10, a10, [0, -1, 0], color);
  if (!skipEnds) {
    const ux = len ? dx / len : 0, uz = len ? dz / len : 0;
    const uy = len ? 0 : 1;
    m.quad(a00, a10, a11, a01, [-ux, -uy, -uz], color);
    m.quad(b00, b01, b11, b10, [ux, uy, uz], color);
  }
}

/** A thin strut between two arbitrary points (square section s), for braces and diagonals. 8 triangles. */
export function strut(m: Mesher, p0: V3, p1: V3, s: number, color: number): void {
  const d = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
  const len = d.length();
  if (len < 1e-6) return;
  d.divideScalar(len);
  const up = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const a = new THREE.Vector3().crossVectors(d, up).normalize().multiplyScalar(s / 2);
  const b = new THREE.Vector3().crossVectors(a, d).normalize().multiplyScalar(s / 2);
  const P = (p: V3, i: number, j: number): V3 => [p[0] + a.x * i + b.x * j, p[1] + a.y * i + b.y * j, p[2] + a.z * i + b.z * j];
  const corners: [number, number][] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let k = 0; k < 4; k++) {
    const [i0, j0] = corners[k], [i1, j1] = corners[(k + 1) % 4];
    const hint: V3 = [a.x * (i0 + i1) + b.x * (j0 + j1), a.y * (i0 + i1) + b.y * (j0 + j1), a.z * (i0 + i1) + b.z * (j0 + j1)];
    m.quad(P(p0, i0, j0), P(p0, i1, j1), P(p1, i1, j1), P(p1, i0, j0), hint, color);
  }
}

/**
 * A planar slab with holes, extruded between two parallel planes. `at(s, t, k)` maps outline coordinates
 * (s, t) and side k (0 front, 1 back) to world space; `front` points out of the front face.
 */
export function slab(m: Mesher, outline: P2[], holes: P2[][], at: (s: number, t: number, k: number) => V3, front: V3, color: number, sideColor = color, faces: { front?: boolean; back?: boolean } = {}): void {
  const contour = outline.map(([s, t]) => new THREE.Vector2(s, t));
  const hv = holes.map((h) => h.map(([s, t]) => new THREE.Vector2(s, t)));
  const tris = THREE.ShapeUtils.triangulateShape(contour, hv);
  const all = [...outline, ...holes.flat()];
  const back: V3 = [-front[0], -front[1], -front[2]];
  for (const [i, j, k] of tris) {
    if (faces.front !== false) m.tri(at(all[i][0], all[i][1], 0), at(all[j][0], all[j][1], 0), at(all[k][0], all[k][1], 0), front, color);
    if (faces.back !== false) m.tri(at(all[i][0], all[i][1], 1), at(all[j][0], all[j][1], 1), at(all[k][0], all[k][1], 1), back, color);
  }
  const ring = (pts: P2[], inward: boolean) => {
    let cs = 0, ct = 0;
    for (const [s, t] of pts) { cs += s; ct += t; }
    cs /= pts.length; ct /= pts.length;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      const ms = (p[0] + q[0]) / 2, mt = (p[1] + q[1]) / 2;
      const o = at(ms, mt, 0);
      const c = at(cs, ct, 0);
      const hint: V3 = inward ? [c[0] - o[0], c[1] - o[1], c[2] - o[2]] : [o[0] - c[0], o[1] - c[1], o[2] - c[2]];
      m.quad(at(p[0], p[1], 0), at(q[0], q[1], 0), at(q[0], q[1], 1), at(p[0], p[1], 1), hint, sideColor);
    }
  };
  ring(outline, false);
  for (const h of holes) ring(h, true);
}

/**
 * A wall face tiled into cells with random tints from a palette (rubble masonry, shingle courses).
 * The face is the quad spanned by origin o, along-axis a (unit, horizontal), up to heights bottom(s)..top(s)
 * for s in [0, len]; it faces `hint`.
 */
export function tiledFace(
  m: Mesher, o: V3, a: V3, len: number, bottom: (s: number) => number, top: (s: number) => number, hint: V3,
  palette: number[], cellW: number, cellH: number, seed: number, offset = 0,
): void {
  const P = (s: number, y: number): V3 => [o[0] + a[0] * s, y, o[2] + a[2] * s];
  // Rows follow the face between bottom and top; each row has its own stone widths (offset > 0 staggers the
  // joints like rubble or shingles; 0 keeps a regular grid).
  let hiAll = -Infinity, loAll = Infinity;
  for (let s = 0; s <= len + 1e-6; s += Math.max(0.25, len / 16)) { hiAll = Math.max(hiAll, top(s)); loAll = Math.min(loAll, bottom(s)); }
  const nY = Math.max(1, Math.round((hiAll - loAll) / cellH));
  for (let j = 0; j < nY; j++) {
    const f0 = j / nY, f1 = (j + 1) / nY;
    const cuts = [0];
    let s = offset > 0 ? cellW * (0.3 + 0.7 * hash01(seed * 31 + j * 977)) : cellW;
    while (s < len - cellW * 0.3) {
      cuts.push(s);
      s += offset > 0 ? cellW * (0.6 + 0.8 * hash01(seed * 131 + j * 7919 + cuts.length * 104729)) : cellW;
    }
    cuts.push(len);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const s0 = cuts[i], s1 = cuts[i + 1];
      const b0 = bottom(s0), b1 = bottom(s1), t0 = top(s0), t1 = top(s1);
      const y00 = b0 + (t0 - b0) * f0, y01 = b0 + (t0 - b0) * f1;
      const y10 = b1 + (t1 - b1) * f0, y11 = b1 + (t1 - b1) * f1;
      const c = palette[Math.floor(hash01(seed * 7919 + i * 104729 + j * 1299709) * palette.length)];
      m.quad(P(s0, y00), P(s1, y10), P(s1, y11), P(s0, y01), hint, c);
    }
  }
}

/** Points of a circular arc in a vertical plane: returns [s, t] pairs from angle a0 to a1. */
export function arcPts(cs: number, ct: number, r: number, a0: number, a1: number, n: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cs + r * Math.cos(a), ct + r * Math.sin(a)]);
  }
  return out;
}
