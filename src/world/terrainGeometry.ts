/**
 * Terrain geometry builders (pure three.js buffers, no WebGL): square chunk height fields with skirts, and the
 * outer ring as one non-uniform grid with the core rectangle cut out.
 */
import * as THREE from 'three';
import type { Rect } from './heights';

export type HeightFn = (x: number, z: number) => number;

/**
 * Height for a coarse vertex that never puts the mesh above the fine ground around it: the minimum of the
 * ground at the vertex and at half-step offsets (a 3 x 3 stencil). Concave ground (stadium bowls, hill cuts,
 * stepped seating) otherwise pokes up through landmarks built on the fine ground.
 */
export function conservativeHeight(h: HeightFn, x: number, z: number, step: number): number {
  const d = step / 2;
  let lo = Infinity;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) lo = Math.min(lo, h(x + i * d, z + j * d));
  return lo;
}

/**
 * A size x size chunk with its corner at (x0, z0), one vertex every `step` metres, plus a skirt hanging
 * `skirt` metres below each edge so neighbouring chunks at other steps never show a crack.
 * Normals come from central differences of the height field (seamless across chunk borders).
 * Steps above 1 m use conservative (never above the fine ground) heights.
 */
export function chunkGeometry(h: HeightFn, x0: number, z0: number, size: number, step: number, skirt: number): THREE.BufferGeometry {
  const n = Math.round(size / step);
  const m = n + 3; // one extra ring for normals
  const hs = new Float32Array(m * m);
  const sample = step > 1 ? (x: number, z: number) => conservativeHeight(h, x, z, step) : h;
  for (let j = 0; j < m; j++) {
    const z = z0 + (j - 1) * step;
    for (let i = 0; i < m; i++) hs[j * m + i] = sample(x0 + (i - 1) * step, z);
  }
  const grid = (n + 1) * (n + 1);
  const nv = grid + 4 * (n + 1);
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const inv = 1 / (2 * step);
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const v = j * (n + 1) + i;
      const c = (j + 1) * m + (i + 1);
      pos[v * 3] = x0 + i * step;
      pos[v * 3 + 1] = hs[c];
      pos[v * 3 + 2] = z0 + j * step;
      const dx = (hs[c + 1] - hs[c - 1]) * inv;
      const dz = (hs[c + m] - hs[c - m]) * inv;
      const l = Math.hypot(dx, 1, dz);
      nor[v * 3] = -dx / l; nor[v * 3 + 1] = 1 / l; nor[v * 3 + 2] = -dz / l;
    }
  }
  const idxCount = n * n * 6 + 4 * n * 6;
  const index = nv > 65535 ? new Uint32Array(idxCount) : new Uint16Array(idxCount);
  let k = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, b = a + 1, d = a + n + 1, e = d + 1;
      // Alternate the diagonal so slopes don't show a uniform grain.
      if ((i + j) & 1) { index[k++] = a; index[k++] = d; index[k++] = b; index[k++] = b; index[k++] = d; index[k++] = e; }
      else { index[k++] = a; index[k++] = d; index[k++] = e; index[k++] = a; index[k++] = e; index[k++] = b; }
    }
  }
  // Skirts: north (j = 0), south (j = n), west (i = 0), east (i = n).
  const edges: [number, (t: number) => number, boolean][] = [
    [grid, (t) => t, true],
    [grid + (n + 1), (t) => n * (n + 1) + t, false],
    [grid + 2 * (n + 1), (t) => t * (n + 1), false],
    [grid + 3 * (n + 1), (t) => t * (n + 1) + n, true],
  ];
  for (const [base, top, flip] of edges) {
    for (let t = 0; t <= n; t++) {
      const s = top(t), v = base + t;
      pos[v * 3] = pos[s * 3]; pos[v * 3 + 1] = pos[s * 3 + 1] - skirt; pos[v * 3 + 2] = pos[s * 3 + 2];
      nor[v * 3] = nor[s * 3]; nor[v * 3 + 1] = nor[s * 3 + 1]; nor[v * 3 + 2] = nor[s * 3 + 2];
    }
    for (let t = 0; t < n; t++) {
      const a = top(t), b = top(t + 1), c = base + t, d = base + t + 1;
      if (flip) { index[k++] = a; index[k++] = b; index[k++] = c; index[k++] = b; index[k++] = d; index[k++] = c; }
      else { index[k++] = a; index[k++] = c; index[k++] = b; index[k++] = b; index[k++] = c; index[k++] = d; }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/**
 * Grid line positions along one axis: dense near the hole, sparser outward, always including the hole edges
 * and the outer limits.
 */
export function ringLines(lo: number, holeLo: number, holeHi: number, hi: number, bands: readonly [number, number][]): number[] {
  const spacing = (d: number) => {
    for (const [limit, s] of bands) if (d < limit) return s;
    return bands[bands.length - 1][1];
  };
  const out: number[] = [];
  // Inside the hole: coarse lines (quads there are skipped anyway, but lines are shared with the other axis).
  const inner: number[] = [];
  const s0 = bands[0][1];
  for (let v = holeLo; v < holeHi - 1e-6; v += s0) inner.push(v);
  inner.push(holeHi);
  const left: number[] = [];
  for (let v = holeLo; v > lo + 1e-6;) { v -= spacing(holeLo - v); left.push(Math.max(v, lo)); }
  const right: number[] = [];
  for (let v = holeHi; v < hi - 1e-6;) { v += spacing(v - holeHi); right.push(Math.min(v, hi)); }
  out.push(...left.reverse(), ...inner, ...right);
  return out.filter((v, i) => i === 0 || v > out[i - 1] + 1e-6);
}

/** The outer ring: a non-uniform grid over `outer`, with quads inside `hole` left out. */
export function ringGeometry(h: HeightFn, outer: Rect, hole: Rect, bands: readonly [number, number][]): THREE.BufferGeometry {
  const xs = ringLines(outer.minX, hole.minX, hole.maxX, outer.maxX, bands);
  const zs = ringLines(outer.minZ, hole.minZ, hole.maxZ, outer.maxZ, bands);
  const nx = xs.length, nz = zs.length;
  const pos = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const v = (j * nx + i) * 3;
      pos[v] = xs[i]; pos[v + 1] = h(xs[i], zs[j]); pos[v + 2] = zs[j];
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
      if (cx > hole.minX && cx < hole.maxX && cz > hole.minZ && cz < hole.maxZ) continue;
      const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(nx * nz > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/**
 * A chunk built as four quadrants, each at its own step (a 1 m quadrant next to the camera, 2 m ones further
 * out), every quadrant with its own skirt so mixed steps never crack. `steps` order: (x0, z0), (x1, z0),
 * (x0, z1), (x1, z1). Same vertex layout as chunkGeometry, so it renders with the same material.
 */
export function quadChunkGeometry(h: HeightFn, x0: number, z0: number, size: number, steps: readonly [number, number, number, number]): THREE.BufferGeometry {
  const half = size / 2;
  const parts = steps.map((step, q) => chunkGeometry(h, x0 + (q & 1) * half, z0 + (q >> 1) * half, half, step, Math.max(2, step * 0.75)));
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.getAttribute('position').count; ni += p.getIndex()!.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
  const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const p of parts) {
    const P = p.getAttribute('position').array as Float32Array, N = p.getAttribute('normal').array as Float32Array;
    pos.set(P, vo * 3); nor.set(N, vo * 3);
    const I = p.getIndex()!.array;
    for (let i = 0; i < I.length; i++) index[io + i] = I[i] + vo;
    vo += P.length / 3; io += I.length;
    p.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}
