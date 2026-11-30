/**
 * Small geometry kit shared by the stadium, Greek Theatre and Big C modules: a flat-shaded, vertex-coloured
 * triangle accumulator whose faces are oriented by an explicit outward hint (so mirrored local frames never
 * flip a face), plus 2D polygon helpers (resampling, ray hits, offsets) in world x/z.
 */
import * as THREE from 'three';

export type V3 = [number, number, number];
export type P2 = [number, number];

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _n = new THREE.Vector3();

/** Flat-shaded triangles with per-vertex colour (linear RGB, from sRGB hex). */
export class Mesher {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  private c = new THREE.Color();
  private cache = new Map<number, [number, number, number]>();

  private rgb(hex: number): [number, number, number] {
    let v = this.cache.get(hex);
    if (!v) {
      this.c.setHex(hex);
      v = [this.c.r, this.c.g, this.c.b];
      this.cache.set(hex, v);
    }
    return v;
  }

  get triangles(): number {
    return this.pos.length / 9;
  }

  /** One triangle, wound so its normal points along `hint` (any vector on the outward side). */
  tri(p: V3, q: V3, r: V3, hint: V3, color: number): void {
    _a.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    _b.set(r[0] - p[0], r[1] - p[1], r[2] - p[2]);
    _n.crossVectors(_a, _b);
    const len = _n.length();
    if (len < 1e-9) return;
    _n.multiplyScalar(1 / len);
    if (_n.x * hint[0] + _n.y * hint[1] + _n.z * hint[2] < 0) {
      const t = q; q = r; r = t;
      _n.negate();
    }
    const [cr, cg, cb] = this.rgb(color);
    for (const v of [p, q, r]) {
      this.pos.push(v[0], v[1], v[2]);
      this.nor.push(_n.x, _n.y, _n.z);
      this.col.push(cr, cg, cb);
    }
  }

  /** A triangle with a colour per vertex (for soft bands such as bench rows), oriented like tri(). */
  triC(p: V3, q: V3, r: V3, hint: V3, cp: number, cq: number, cr: number): void {
    _a.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    _b.set(r[0] - p[0], r[1] - p[1], r[2] - p[2]);
    _n.crossVectors(_a, _b);
    const len = _n.length();
    if (len < 1e-9) return;
    _n.multiplyScalar(1 / len);
    if (_n.x * hint[0] + _n.y * hint[1] + _n.z * hint[2] < 0) {
      const t = q; q = r; r = t;
      const tc = cq; cq = cr; cr = tc;
      _n.negate();
    }
    for (const [v, c] of [[p, cp], [q, cq], [r, cr]] as [V3, number][]) {
      const [cr2, cg, cb] = this.rgb(c);
      this.pos.push(v[0], v[1], v[2]);
      this.nor.push(_n.x, _n.y, _n.z);
      this.col.push(cr2, cg, cb);
    }
  }

  quadC(a: V3, b: V3, c: V3, d: V3, hint: V3, ca: number, cb: number, cc: number, cd: number): void {
    this.triC(a, b, c, hint, ca, cb, cc);
    this.triC(a, c, d, hint, ca, cc, cd);
  }

  /** A planar convex polygon (fan). */
  face(pts: V3[], hint: V3, color: number): void {
    for (let i = 1; i + 1 < pts.length; i++) this.tri(pts[0], pts[i], pts[i + 1], hint, color);
  }

  quad(a: V3, b: V3, c: V3, d: V3, hint: V3, color: number): void {
    this.tri(a, b, c, hint, color);
    this.tri(a, c, d, hint, color);
  }

  /**
   * Oriented box: centre (x, z), bottom y0, top y1, half extents along its own axes; `yaw` rotates the local
   * x axis (east at yaw 0) toward +z. `skipBottom` drops the hidden bottom face.
   */
  box(x: number, z: number, y0: number, y1: number, hx: number, hz: number, yaw: number, color: number, skipBottom = true, topColor = color): void {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const ax: P2 = [c * hx, s * hx];
    const az: P2 = [-s * hz, c * hz];
    const corner = (i: number, j: number, y: number): V3 => [x + ax[0] * i + az[0] * j, y, z + ax[1] * i + az[1] * j];
    const sides: [number, number, number, number][] = [[1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1]];
    for (const [i0, j0, i1, j1] of sides) {
      const mi = (i0 + i1) / 2, mj = (j0 + j1) / 2;
      const hint: V3 = [ax[0] * mi + az[0] * mj, 0, ax[1] * mi + az[1] * mj];
      this.quad(corner(i0, j0, y0), corner(i1, j1, y0), corner(i1, j1, y1), corner(i0, j0, y1), hint, color);
    }
    this.quad(corner(-1, -1, y1), corner(1, -1, y1), corner(1, 1, y1), corner(-1, 1, y1), [0, 1, 0], topColor);
    if (!skipBottom) this.quad(corner(-1, -1, y0), corner(1, -1, y0), corner(1, 1, y0), corner(-1, 1, y0), [0, -1, 0], color);
  }

  /** A box spanning a segment a→b in plan (width w across it), from y0 to y1. */
  beam(a: P2, b: P2, w: number, y0: number, y1: number, color: number, topColor = color): void {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) return;
    this.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, y0, y1, len / 2, w / 2, Math.atan2(dz, dx), color, true, topColor);
  }

  /** Vertical cylinder (open bottom), `seg` sides. */
  cylinder(x: number, z: number, y0: number, y1: number, r: number, seg: number, color: number, cap = true, r1 = r): void {
    for (let i = 0; i < seg; i++) {
      const t0 = (i / seg) * Math.PI * 2, t1 = ((i + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
      const hint: V3 = [Math.cos((t0 + t1) / 2), 0, Math.sin((t0 + t1) / 2)];
      this.quad([x + c0 * r, y0, z + s0 * r], [x + c1 * r, y0, z + s1 * r], [x + c1 * r1, y1, z + s1 * r1], [x + c0 * r1, y1, z + s0 * r1], hint, color);
      if (cap) this.tri([x, y1, z], [x + c0 * r1, y1, z + s0 * r1], [x + c1 * r1, y1, z + s1 * r1], [0, 1, 0], color);
    }
  }

  /** Horizontal polygon (any simple ring, holes allowed) at height y, facing up (or down). */
  flat(ring: P2[], y: number | ((x: number, z: number) => number), color: number, holes: P2[][] = [], down = false): void {
    const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
    const hv = holes.map((h) => h.map(([x, z]) => new THREE.Vector2(x, z)));
    const tris = THREE.ShapeUtils.triangulateShape(contour, hv);
    const all = [...ring, ...holes.flat()];
    const Y = typeof y === 'number' ? () => y : y;
    const v = (i: number): V3 => [all[i][0], Y(all[i][0], all[i][1]), all[i][1]];
    for (const [i, j, k] of tris) this.tri(v(i), v(j), v(k), [0, down ? -1 : 1, 0], color);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** A lit vertex-coloured material in the campus style (no textures). */
export function vcMaterial(roughness = 0.88): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0 });
}

/** Simple indexed geometry for invisible walkable surfaces: quads given as rows of points. */
export class WalkBuilder {
  pos: number[] = [];
  idx: number[] = [];
  /** A strip grid: rows[k][i] are points; connects (k, i) to (k+1, i+1). `closed` wraps i. */
  grid(rows: V3[][], closed = false): void {
    const base = this.pos.length / 3;
    const n = rows[0].length;
    for (const r of rows) for (const p of r) this.pos.push(p[0], p[1], p[2]);
    const cols = closed ? n : n - 1;
    for (let k = 0; k + 1 < rows.length; k++) {
      for (let i = 0; i < cols; i++) {
        const i1 = (i + 1) % n;
        const a = base + k * n + i, b = base + k * n + i1, c = base + (k + 1) * n + i1, d = base + (k + 1) * n + i;
        this.idx.push(a, b, c, a, c, d);
      }
    }
  }
  tri(a: V3, b: V3, c: V3): void {
    const base = this.pos.length / 3;
    this.pos.push(...a, ...b, ...c);
    this.idx.push(base, base + 1, base + 2);
  }
  mesh(): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingBox();
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ visible: false }));
    m.visible = false;
    m.name = 'walkable';
    return m;
  }
}

// ---------- 2D helpers (x, z) ----------

export function polyLength(ring: P2[], closed = true): number {
  let L = 0;
  const n = ring.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    L += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return L;
}

/** Point at arc length s along a closed ring. */
export function pointAt(ring: P2[], s: number): P2 {
  const L = polyLength(ring);
  s = ((s % L) + L) % L;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (s <= d || i === n - 1) {
      const t = d > 0 ? Math.min(1, s / d) : 0;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    s -= d;
  }
  return ring[0];
}

/** Distance from origin o along unit dir d to the nearest crossing of a closed ring (Infinity if none). */
export function rayHit(ring: P2[], o: P2, d: P2): number {
  let best = Infinity;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const ex = b[0] - a[0], ez = b[1] - a[1];
    const den = d[0] * ez - d[1] * ex;
    if (Math.abs(den) < 1e-12) continue;
    const wx = a[0] - o[0], wz = a[1] - o[1];
    const t = (wx * ez - wz * ex) / den;
    const u = (wx * d[1] - wz * d[0]) / den;
    if (t > 1e-6 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t;
  }
  return best;
}

/** Farthest crossing (for a ray leaving a ring from inside, this is the exit through the outer side). */
export function rayHitFar(ring: P2[], o: P2, d: P2): number {
  let best = -Infinity;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const ex = b[0] - a[0], ez = b[1] - a[1];
    const den = d[0] * ez - d[1] * ex;
    if (Math.abs(den) < 1e-12) continue;
    const wx = a[0] - o[0], wz = a[1] - o[1];
    const t = (wx * ez - wz * ex) / den;
    const u = (wx * d[1] - wz * d[0]) / den;
    if (t > 1e-6 && u >= -1e-9 && u <= 1 + 1e-9 && t > best) best = t;
  }
  return best;
}

export function pointInRing(x: number, z: number, ring: P2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Signed area (positive = counter-clockwise seen from +y, i.e. x east, z south). */
export function ringArea(ring: P2[]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return a / 2;
}

/** Circular moving-average smoothing of a closed list of values. */
export function smoothCircular(v: number[], radius: number, passes = 1): number[] {
  let cur = v.slice();
  const n = cur.length;
  for (let p = 0; p < passes; p++) {
    const out = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = -radius; k <= radius; k++) s += cur[(i + k + n) % n];
      out[i] = s / (2 * radius + 1);
    }
    cur = out;
  }
  return cur;
}

/** Linear interpolation in a table of [x, y] pairs (x ascending); `wrap` makes it periodic over `period`. */
export function lerpTable(table: [number, number][], x: number, period = 0): number {
  if (period > 0) {
    x = ((x % period) + period) % period;
    const ext: [number, number][] = [[table[table.length - 1][0] - period, table[table.length - 1][1]], ...table, [table[0][0] + period, table[0][1]]];
    table = ext;
  }
  if (x <= table[0][0]) return table[0][1];
  for (let i = 0; i + 1 < table.length; i++) {
    const [x0, y0] = table[i], [x1, y1] = table[i + 1];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return table[table.length - 1][1];
}

/**
 * Arched outline (round head) in a local (u, v) plane: u from -w/2..w/2, v from v0 to the springing vs, then a
 * semicircle. Counter-clockwise starting at the bottom-left.
 */
export function archOutline(w: number, v0: number, vs: number, seg = 8): P2[] {
  const r = w / 2;
  const pts: P2[] = [[-r, v0], [r, v0], [r, vs]];
  for (let i = 1; i < seg; i++) {
    const t = (i / seg) * Math.PI;
    pts.push([Math.cos(t) * r, vs + Math.sin(t) * r]);
  }
  pts.push([-r, vs]);
  return pts;
}
