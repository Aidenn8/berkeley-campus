/**
 * Triangle clusters for the landmark batches (batch.ts): a mesh's triangles are split by the way they face and then by
 * place, each cluster with a bounding sphere and a cone of normals, so a pass can leave out the clusters that cannot
 * put a pixel on screen: outside the view, or with every triangle turned away. Culling is exact: it only ever drops
 * triangles the GPU would have clipped or back-face culled. Pure maths on plain arrays, unit-tested.
 */
import type * as THREE from 'three';

/** Floats per cluster: centre xyz, radius, cone axis xyz, cos and sin of its half angle, support (see below). */
export const CLUSTER_STRIDE = 10;

/** A mesh is split only above this many triangles; smaller ones are cheaper to draw whole. */
export const SPLIT_TRIS = 900;
/** A facing with fewer triangles than this goes in with the mixed rest. */
const MIN_FACING = 220;
/** Clusters above this size and extent are halved. */
const MAX_TRIS = 2000, MIN_EXTENT = 24;

/** Growing list of clusters: bounds in `data`, index range (in indices) in `range`. */
export class ClusterList {
  count = 0;
  data = new Float64Array(CLUSTER_STRIDE * 1024);
  range = new Uint32Array(2 * 1024);
  private grow() {
    const d = new Float64Array(this.data.length * 2); d.set(this.data); this.data = d;
    const r = new Uint32Array(this.range.length * 2); r.set(this.range); this.range = r;
  }
  next(): number {
    if ((this.count + 1) * CLUSTER_STRIDE > this.data.length) this.grow();
    return this.count++;
  }
}

/** Scratch arrays, reused from mesh to mesh. */
let nrm = new Float32Array(0), mid = new Float32Array(0), face = new Uint8Array(0), order = new Uint32Array(0), part = new Uint32Array(0);

/**
 * Splits `tris` (corner indices into `pos`) into clusters, writing their indices one after another into `out` from
 * `at` on. Triangles without area are dropped; the rest keep their order within a cluster. Returns the end of the
 * indices written.
 */
export function clusterTriangles(pos: Float32Array, tris: Uint32Array, n: number, out: Uint32Array, at: number, list: ClusterList): number {
  if (nrm.length < n * 3) {
    nrm = new Float32Array(n * 3); mid = new Float32Array(n * 3); face = new Uint8Array(n); order = new Uint32Array(n); part = new Uint32Array(n);
  }
  const split = n > SPLIT_TRIS;
  let m = 0, c4 = 0, s4 = 0;
  for (let t = 0; t < n; t++) {
    const a = tris[t * 3] * 3, b = tris[t * 3 + 1] * 3, c = tris[t * 3 + 2] * 3;
    const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
    const ux = pos[b] - ax, uy = pos[b + 1] - ay, uz = pos[b + 2] - az, vx = pos[c] - ax, vy = pos[c + 1] - ay, vz = pos[c + 2] - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!(l > 1e-10)) continue;
    nx /= l; ny /= l; nz /= l;
    nrm[t * 3] = nx; nrm[t * 3 + 1] = ny; nrm[t * 3 + 2] = nz;
    if (split) {
      mid[t * 3] = ax + (ux + vx) / 3; mid[t * 3 + 1] = ay + (uy + vy) / 3; mid[t * 3 + 2] = az + (uz + vz) / 3;
      if (ny < 0.3 && ny > -0.3) { // cos and sin of four times the bearing, weighted by area: the building's own axes
        const h = nx * nx + nz * nz, c2 = (nx * nx - nz * nz) / h, s2 = (2 * nx * nz) / h;
        c4 += l * (c2 * c2 - s2 * s2); s4 += l * 2 * c2 * s2;
      }
    }
    order[m++] = t;
  }
  if (!m) return at;
  if (!split) return emit(pos, tris, order, 0, m, out, at, list);

  // By facing: up, down, and the four sides of the building; small groups together as the mixed rest.
  const th = Math.atan2(s4, c4) / 4, cs = Math.cos(th), sn = Math.sin(th);
  const size = [0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < m; i++) {
    const t = order[i], nx = nrm[t * 3], ny = nrm[t * 3 + 1], nz = nrm[t * 3 + 2];
    let f: number;
    if (ny > 0.72) f = 4;
    else if (ny < -0.72) f = 5;
    else { const u = nx * cs + nz * sn, v = -nx * sn + nz * cs; f = Math.abs(u) > Math.abs(v) ? (u > 0 ? 0 : 1) : v > 0 ? 2 : 3; }
    face[t] = f; size[f]++;
  }
  // Sorted by facing, keeping the order within each.
  const from = [0, 0, 0, 0, 0, 0, 0, 0], to = size.map((s, f) => (s < MIN_FACING ? 6 : f));
  size.forEach((s, f) => { from[to[f] + 1] += s; });
  for (let f = 0; f < 7; f++) from[f + 1] += from[f];
  const fill = from.slice();
  for (let i = 0; i < m; i++) { const t = order[i]; part[fill[to[face[t]]]++] = t; }
  order.set(part.subarray(0, m));
  for (let f = 0; f < 7; f++) if (from[f + 1] > from[f]) at = halve(pos, tris, from[f], from[f + 1], out, at, list);
  return at;
}

const bins = new Uint32Array(256);

/** Emits the triangles order[from..to) as one cluster, or as two halves (about the median along the longer side) while it is big. */
function halve(pos: Float32Array, tris: Uint32Array, from: number, to: number, out: Uint32Array, at: number, list: ClusterList): number {
  const n = to - from;
  if (n > MAX_TRIS) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = from; i < to; i++) {
      const t = order[i] * 3, x = mid[t], z = mid[t + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const axis = x1 - x0 > z1 - z0 ? 0 : 2, lo = axis ? z0 : x0, ext = axis ? z1 - z0 : x1 - x0;
    if (ext > MIN_EXTENT) {
      const k = 255.99 / ext;
      bins.fill(0);
      for (let i = from; i < to; i++) bins[((mid[order[i] * 3 + axis] - lo) * k) | 0]++;
      let cut = 0, below = 0;
      while (below + bins[cut] <= n / 2) below += bins[cut++];
      // Everything in one bin at the very start: the cut goes behind it.
      if (!below) below += bins[cut++];
      if (below < n) {
        let a = from, b = 0;
        for (let i = from; i < to; i++) { const t = order[i]; if (((mid[t * 3 + axis] - lo) * k | 0) < cut) order[a++] = t; else part[b++] = t; }
        for (let i = 0; i < b; i++) order[a + i] = part[i];
        return halve(pos, tris, a, to, out, halve(pos, tris, from, a, out, at, list), list);
      }
    }
  }
  return emit(pos, tris, order, from, to, out, at, list);
}

function emit(pos: Float32Array, tris: Uint32Array, ts: Uint32Array, from: number, to: number, out: Uint32Array, at: number, list: ClusterList): number {
  const c = list.next(), d = list.data, o = c * CLUSTER_STRIDE;
  list.range[c * 2] = at; list.range[c * 2 + 1] = (to - from) * 3;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, ax = 0, ay = 0, az = 0;
  for (let i = from; i < to; i++) {
    const t = ts[i];
    ax += nrm[t * 3]; ay += nrm[t * 3 + 1]; az += nrm[t * 3 + 2];
    for (let k = 0; k < 3; k++) {
      const v = tris[t * 3 + k], x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
      out[at++] = v;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, l = Math.hypot(ax, ay, az);
  if (l > 1e-6) { ax /= l; ay /= l; az /= l; } else { ax = 0; ay = 1; az = 0; }
  let r2 = 0, cos = 1, sup = Infinity;
  for (let i = from; i < to; i++) {
    const t = ts[i], nx = nrm[t * 3], ny = nrm[t * 3 + 1], nz = nrm[t * 3 + 2];
    cos = Math.min(cos, nx * ax + ny * ay + nz * az);
    for (let k = 0; k < 3; k++) {
      const v = tris[t * 3 + k] * 3, x = pos[v] - cx, y = pos[v + 1] - cy, z = pos[v + 2] - cz;
      r2 = Math.max(r2, x * x + y * y + z * z);
      sup = Math.min(sup, nx * x + ny * y + nz * z);
    }
  }
  d[o] = cx; d[o + 1] = cy; d[o + 2] = cz; d[o + 3] = Math.sqrt(r2);
  d[o + 4] = ax; d[o + 5] = ay; d[o + 6] = az;
  // A cone of 80 degrees and more says nothing: marked by a cosine of -1.
  if (cos < 0.17) { d[o + 7] = -1; d[o + 8] = 0; } else { d[o + 7] = cos; d[o + 8] = Math.sqrt(Math.max(0, 1 - cos * cos)); }
  // Support: the least distance of any triangle's plane from the centre, along its own normal.
  d[o + 9] = sup;
  return at;
}

/** True when every triangle of the cluster at `o` is seen from behind by an eye at (x, y, z). */
export function facesAway(d: Float64Array, o: number, x: number, y: number, z: number): boolean {
  const cos = d[o + 7];
  if (cos < 0) return false;
  const vx = x - d[o], vy = y - d[o + 1], vz = z - d[o + 2], along = vx * d[o + 4] + vy * d[o + 5] + vz * d[o + 6], v2 = vx * vx + vy * vy + vz * vz;
  // The largest n · v over normals n in the cone.
  const most = along >= Math.sqrt(v2) * cos ? Math.sqrt(v2) : along * cos + Math.sqrt(Math.max(0, v2 - along * along)) * d[o + 8];
  return most < d[o + 9] - 1e-3;
}

/** True when every triangle of the cluster at `o` faces the direction (x, y, z), a unit vector. */
export function facesTo(d: Float64Array, o: number, x: number, y: number, z: number): boolean {
  return d[o + 7] >= 0 && d[o + 4] * x + d[o + 5] * y + d[o + 6] * z > d[o + 8] + 1e-4;
}

/** Six inward planes (normal xyz, constant) of a camera's view volume. */
export function viewPlanes(out: Float64Array, proj: THREE.Matrix4, view: THREE.Matrix4): Float64Array {
  const p = proj.elements, v = view.elements, m: number[] = [];
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) m.push(p[r] * v[c * 4] + p[4 + r] * v[c * 4 + 1] + p[8 + r] * v[c * 4 + 2] + p[12 + r] * v[c * 4 + 3]);
  for (let i = 0; i < 6; i++) {
    const r = i >> 1, s = i & 1 ? -1 : 1;
    const a = m[3] + s * m[r], b = m[7] + s * m[4 + r], c = m[11] + s * m[8 + r], d = m[15] + s * m[12 + r], l = Math.hypot(a, b, c) || 1;
    out[i * 4] = a / l; out[i * 4 + 1] = b / l; out[i * 4 + 2] = c / l; out[i * 4 + 3] = d / l;
  }
  return out;
}

export function sphereInView(p: Float64Array, x: number, y: number, z: number, r: number): boolean {
  for (let i = 0; i < 24; i += 4) if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -r) return false;
  return true;
}

/** The same for a sphere swept along (dx, dy, dz): where a caster's shadow can fall. */
export function sweptInView(p: Float64Array, x: number, y: number, z: number, r: number, dx: number, dy: number, dz: number): boolean {
  for (let i = 0; i < 24; i += 4) {
    const a = p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3], b = p[i] * dx + p[i + 1] * dy + p[i + 2] * dz;
    if ((b > 0 ? a + b : a) < -r) return false;
  }
  return true;
}

/** Index ranges to draw (byte offsets and index counts, as the multi-draw extension takes them), neighbours joined. */
export class Ranges {
  n = 0;
  starts = new Int32Array(64);
  counts = new Int32Array(64);
  private end = 0;
  private gap = 0;
  /** `slack`: culled indices between two drawn clusters that are drawn anyway, to save a draw. */
  constructor(readonly slack = 0) {}
  reset(): void { this.n = 0; this.end = this.gap = -1; }
  /** A cluster left out although its mesh is shown: may be drawn to bridge a gap. */
  skip(start: number, count: number): void { if (start === this.gap) this.gap += count; }
  add(start: number, count: number): void {
    if (this.n && start === this.gap && this.gap - this.end <= this.slack) this.counts[this.n - 1] += start + count - this.end;
    else {
      if (this.n === this.starts.length) {
        const s = new Int32Array(this.n * 2), c = new Int32Array(this.n * 2);
        s.set(this.starts); c.set(this.counts); this.starts = s; this.counts = c;
      }
      this.starts[this.n] = start * 4; this.counts[this.n++] = count;
    }
    this.end = this.gap = start + count;
  }
}
