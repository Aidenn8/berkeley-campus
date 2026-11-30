import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/** A bone index, or a blend [boneA, boneB, t] = (1 - t) * A + t * B. */
export type Weight = number | readonly [number, number, number];
type PerVertex<T> = T | ((p: THREE.Vector3) => T);

const tmp = new THREE.Vector3();

/**
 * Collects pieces into one skinned, vertex-coloured geometry. Each vertex carries a colour slot (resolved from the
 * look) and belongs to a named part (which the rig can hide by collapsing it onto a zero-scale bone).
 */
export class GeoBuilder {
  readonly pos: number[] = [];
  readonly nrm: number[] = [];
  readonly slot: number[] = [];
  readonly si: number[] = [];
  readonly sw: number[] = [];
  readonly idx: number[] = [];
  readonly parts = new Map<string, Array<[number, number]>>();
  private part = 'base';

  setPart(name: string): void {
    this.part = name;
  }

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  /** Adds an indexed geometry with normals (positions already in body space). */
  add(g: THREE.BufferGeometry, slot: PerVertex<number> | number[], w: PerVertex<Weight>): void {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const base = this.vertexCount;
    for (let i = 0; i < p.count; i++) {
      tmp.fromBufferAttribute(p, i);
      this.pos.push(tmp.x, tmp.y, tmp.z);
      this.nrm.push(n.getX(i), n.getY(i), n.getZ(i));
      this.slot.push(typeof slot === 'function' ? slot(tmp) : Array.isArray(slot) ? slot[i] : slot);
      const wt = typeof w === 'function' ? w(tmp) : w;
      if (typeof wt === 'number') {
        this.si.push(wt, 0, 0, 0);
        this.sw.push(1, 0, 0, 0);
      } else {
        const t = Math.min(1, Math.max(0, wt[2]));
        this.si.push(wt[0], wt[1], 0, 0);
        this.sw.push(1 - t, t, 0, 0);
      }
    }
    const index = g.getIndex();
    if (index) for (let i = 0; i < index.count; i++) this.idx.push(base + index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    const ranges = this.parts.get(this.part) ?? [];
    const last = ranges[ranges.length - 1];
    if (last && last[0] + last[1] === base) last[1] += p.count;
    else ranges.push([base, p.count]);
    this.parts.set(this.part, ranges);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(this.pos.length), 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    return g;
  }
}

/** Removes UVs, welds seams and recomputes smooth normals. */
export function smooth(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-5);
  m.computeVertexNormals();
  g.dispose();
  return m;
}

/**
 * Superellipsoid "blob": a sphere pushed towards a box by `power` (1 = sphere, < 1 = boxier), then scaled,
 * optionally deformed, rotated and moved.
 */
export function blob(
  center: readonly number[],
  radii: readonly number[],
  opts: {
    seg?: [number, number];
    power?: number;
    /** Optional: deform the unit-sphere point before scaling (in place). */
    shape?: (p: THREE.Vector3) => void;
    rot?: THREE.Euler | THREE.Quaternion;
    /** Cut: keep only the cap above this polar angle (radians from +y), like SphereGeometry thetaLength. */
    theta?: number;
  } = {},
): THREE.BufferGeometry {
  const [ws, hs] = opts.seg ?? [12, 8];
  const g = new THREE.SphereGeometry(1, ws, hs, 0, Math.PI * 2, 0, opts.theta ?? Math.PI);
  const pw = opts.power ?? 1;
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    tmp.fromBufferAttribute(p, i);
    if (pw !== 1) {
      tmp.set(
        Math.sign(tmp.x) * Math.abs(tmp.x) ** pw,
        Math.sign(tmp.y) * Math.abs(tmp.y) ** pw,
        Math.sign(tmp.z) * Math.abs(tmp.z) ** pw,
      );
    }
    if (opts.shape) opts.shape(tmp);
    tmp.set(tmp.x * radii[0], tmp.y * radii[1], tmp.z * radii[2]);
    if (opts.rot) {
      if (opts.rot instanceof THREE.Euler) tmp.applyEuler(opts.rot);
      else tmp.applyQuaternion(opts.rot);
    }
    tmp.set(tmp.x + center[0], tmp.y + center[1], tmp.z + center[2]);
    p.setXYZ(i, tmp.x, tmp.y, tmp.z);
  }
  return smooth(g);
}

export interface Ring {
  y: number;
  /** Half widths in x and z; 0 makes a pole (closed end). */
  rx: number;
  rz: number;
  cx?: number;
  cz?: number;
  slot: number;
}

/**
 * Vertical tube through a list of rings (bottom to top), cross-section a superellipse with exponent `power`
 * (2 = ellipse, higher = squarer). Returns geometry plus per-vertex slots in vertex order.
 */
export function ringTube(rings: Ring[], segs: number, power = 2): { geo: THREE.BufferGeometry; slots: number[] } {
  const pos: number[] = [];
  const slots: number[] = [];
  const starts: number[] = [];
  const e = 2 / power;
  for (const r of rings) {
    starts.push(pos.length / 3);
    const cx = r.cx ?? 0;
    const cz = r.cz ?? 0;
    if (r.rx === 0 && r.rz === 0) {
      pos.push(cx, r.y, cz);
      slots.push(r.slot);
      continue;
    }
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pos.push(cx + r.rx * Math.sign(c) * Math.abs(c) ** e, r.y, cz + r.rz * Math.sign(s) * Math.abs(s) ** e);
      slots.push(r.slot);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < rings.length - 1; i++) {
    const lo = rings[i];
    const hi = rings[i + 1];
    const loPole = lo.rx === 0 && lo.rz === 0;
    const hiPole = hi.rx === 0 && hi.rz === 0;
    for (let j = 0; j < segs; j++) {
      const j1 = (j + 1) % segs;
      const a = loPole ? starts[i] : starts[i] + j;
      const b = loPole ? starts[i] : starts[i] + j1;
      const c = hiPole ? starts[i + 1] : starts[i + 1] + j;
      const d = hiPole ? starts[i + 1] : starts[i + 1] + j1;
      if (!loPole) idx.push(a, c, b);
      if (!hiPole) idx.push(b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geo: g, slots };
}

/**
 * Tube along a 3D path with an elliptical cross-section (rx along the frame normal, ry along the binormal),
 * using rotation-minimising frames. `up` hints where the frame normal should point at the start.
 */
export function pathTube(
  points: THREE.Vector3[],
  rx: number | number[],
  ry: number | number[],
  segs: number,
  opts: { up?: THREE.Vector3; caps?: boolean } = {},
): THREE.BufferGeometry {
  const n = points.length;
  const T: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(n - 1, i + 1)];
    T.push(new THREE.Vector3().subVectors(b, a).normalize());
  }
  const up = (opts.up ?? new THREE.Vector3(0, 1, 0)).clone();
  let N = up.clone().addScaledVector(T[0], -up.dot(T[0]));
  if (N.lengthSq() < 1e-8) N = new THREE.Vector3(1, 0, 0).addScaledVector(T[0], -T[0].x);
  N.normalize();
  const pos: number[] = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) N.addScaledVector(T[i], -N.dot(T[i])).normalize();
    const Bn = new THREE.Vector3().crossVectors(T[i], N);
    const rxi = Array.isArray(rx) ? rx[i] : rx;
    const ryi = Array.isArray(ry) ? ry[i] : ry;
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const v = points[i].clone().addScaledVector(N, Math.cos(a) * rxi).addScaledVector(Bn, Math.sin(a) * ryi);
      pos.push(v.x, v.y, v.z);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < segs; j++) {
      const j1 = (j + 1) % segs;
      const a = i * segs + j;
      const b = i * segs + j1;
      const c = (i + 1) * segs + j;
      const d = (i + 1) * segs + j1;
      idx.push(a, b, c, b, d, c);
    }
  }
  if (opts.caps) {
    const s0 = pos.length / 3;
    pos.push(points[0].x, points[0].y, points[0].z);
    const s1 = s0 + 1;
    pos.push(points[n - 1].x, points[n - 1].y, points[n - 1].z);
    for (let j = 0; j < segs; j++) {
      const j1 = (j + 1) % segs;
      idx.push(s0, j1, j);
      idx.push(s1, (n - 1) * segs + j, (n - 1) * segs + j1);
    }
  }
  // Make the winding face outward: check one side triangle against its ring centre.
  const pa = new THREE.Vector3(pos[idx[0] * 3], pos[idx[0] * 3 + 1], pos[idx[0] * 3 + 2]);
  const pb = new THREE.Vector3(pos[idx[1] * 3], pos[idx[1] * 3 + 1], pos[idx[1] * 3 + 2]);
  const pc = new THREE.Vector3(pos[idx[2] * 3], pos[idx[2] * 3 + 1], pos[idx[2] * 3 + 2]);
  const fn = new THREE.Vector3().crossVectors(pb.clone().sub(pa), pc.clone().sub(pa));
  const out = pa.clone().sub(points[0]);
  if (fn.dot(out) < 0) {
    for (let i = 0; i < idx.length; i += 3) {
      const t = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = t;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Cylinder between two points. */
export function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, segs = 6, caps = true): THREE.BufferGeometry {
  return pathTube([a, b], r, r, segs, { caps });
}

/** Smooth 0..1 ramp. */
export function ramp(x: number, a: number, b: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
