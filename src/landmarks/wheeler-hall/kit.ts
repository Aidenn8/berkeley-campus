/**
 * Small modelling kit for the Howard granite buildings (Wheeler Hall, California Hall, Hearst Mining).
 *
 * Everything is modelled in a local frame aligned with the building: x = u (along the footprint's first
 * axis), y = metres above the building's base, z = v (u rotated 90 degrees, so +v points roughly south on
 * campus). `Frame` maps that to world space. Geometry is accumulated straight into one vertex/index buffer
 * per material key and turned into one mesh per material at the end, so a landmark costs one draw call per
 * material it uses. Vertex colours carry the shading detail (no textures).
 */
import * as THREE from 'three';
import type { Building, XZ } from '../../data/types';
import type { LandmarkCtx } from '../types';

export type MatKey =
  | 'stone' | 'tile' | 'glass' | 'glassDark' | 'copper' | 'wood' | 'frame' | 'metal' | 'roof' | 'stucco'
  | 'paving' | 'plant';

export type V3 = [number, number, number];

/** Building-aligned frame: theta is the angle of the local +u axis in the world x-z plane. */
export class Frame {
  readonly c: number;
  readonly s: number;
  readonly matrix = new THREE.Matrix4();
  constructor(readonly cx: number, readonly cz: number, readonly theta: number, readonly base: number) {
    this.c = Math.cos(theta);
    this.s = Math.sin(theta);
    // local (u, h, v) -> world (cx + u c - v s, base + h, cz + u s + v c); a proper rotation (det +1).
    this.matrix.set(this.c, 0, -this.s, cx, 0, 1, 0, base, this.s, 0, this.c, cz, 0, 0, 0, 1);
  }
  x(u: number, v: number): number { return this.cx + u * this.c - v * this.s; }
  z(u: number, v: number): number { return this.cz + u * this.s + v * this.c; }
  xz(u: number, v: number): XZ { return [this.x(u, v), this.z(u, v)]; }
  /** Local (u, v) of a world point. */
  uv(x: number, z: number): [number, number] {
    const dx = x - this.cx, dz = z - this.cz;
    return [dx * this.c + dz * this.s, -dx * this.s + dz * this.c];
  }
  /** three.js rotation.y of the local frame (for box colliders). */
  get yaw(): number { return -this.theta; }
}

/**
 * Orientation and extent of a footprint: theta from the length-weighted edge directions (mod 90 degrees),
 * centre = centre of the oriented bounding box.
 */
export function fitFrame(b: Building): { frame: Frame; halfU: number; halfV: number } {
  const f = b.footprint;
  let sx = 0, sy = 0;
  for (let i = 0; i < f.length; i++) {
    const [ax, az] = f[i], [bx, bz] = f[(i + 1) % f.length];
    const L = Math.hypot(bx - ax, bz - az), a = Math.atan2(bz - az, bx - ax);
    sx += L * Math.cos(4 * a);
    sy += L * Math.sin(4 * a);
  }
  const theta = Math.atan2(sy, sx) / 4;
  const c = Math.cos(theta), s = Math.sin(theta);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, z] of f) {
    const u = x * c + z * s, v = -x * s + z * c;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  return { frame: new Frame(cu * c - cv * s, cu * s + cv * c, theta, b.base), halfU: (u1 - u0) / 2, halfV: (v1 - v0) / 2 };
}

/** Deterministic hash in [0, 1). */
export function hash(...n: number[]): number {
  let h = 2166136261;
  for (const v of n) {
    h ^= Math.round(v * 1000) | 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
  }
  return ((h >>> 0) % 100000) / 100000;
}

/** Triangles of one material while a building is being modelled: growing arrays. */
export class Acc {
  /** Vertices: position, normal, colour. */
  v = new Float32Array(9 * 256);
  idx = new Uint32Array(3 * 256);
  /** Glass: window id per vertex (0 = none), so a whole window is lit or dark. */
  pane: Float32Array | null;
  /** Vertices and indices in use. */
  nv = 0;
  ni = 0;
  constructor(glass: boolean) { this.pane = glass ? new Float32Array(256) : null; }
  /** Adds a vertex and returns its number. */
  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color, pane: number): number {
    const o = this.nv * 9;
    if (o === this.v.length) {
      const v = new Float32Array(o * 2); v.set(this.v); this.v = v;
      if (this.pane) { const p = new Float32Array(this.nv * 2); p.set(this.pane); this.pane = p; }
    }
    const v = this.v;
    v[o] = x; v[o + 1] = y; v[o + 2] = z; v[o + 3] = nx; v[o + 4] = ny; v[o + 5] = nz; v[o + 6] = c.r; v[o + 7] = c.g; v[o + 8] = c.b;
    if (this.pane) this.pane[this.nv] = pane;
    return this.nv++;
  }
  tri(a: number, b: number, c: number): void {
    if (this.ni === this.idx.length) { const i = new Uint32Array(this.ni * 2); i.set(this.idx); this.idx = i; }
    this.idx[this.ni] = a; this.idx[this.ni + 1] = b; this.idx[this.ni + 2] = c;
    this.ni += 3;
  }
  /** The triangles of a geometry whose first vertex is number `i0` here. */
  tris(g: THREE.BufferGeometry, i0: number): void {
    const idx = g.getIndex(), n = idx ? idx.count : g.getAttribute('position').count;
    for (let i = 0; i + 2 < n; i += 3) if (idx) this.tri(i0 + idx.getX(i), i0 + idx.getX(i + 1), i0 + idx.getX(i + 2)); else this.tri(i0 + i, i0 + i + 1, i0 + i + 2);
  }
}

/** Linear colours of the hex ones in use (the conversion takes three powers). */
const linear = new Map<number, THREE.Color>();
function tint(color: number | THREE.Color, shade: number): THREE.Color {
  if (typeof color !== 'number') return tmpC.set(color).multiplyScalar(shade);
  let c = linear.get(color);
  if (!c) linear.set(color, (c = new THREE.Color(color)));
  return tmpC.copy(c).multiplyScalar(shade);
}

const tmpV = new THREE.Vector3();
const tmpN = new THREE.Vector3();
const tmpC = new THREE.Color();

/** An opening cut into a wall: s along the wall, y = height above base. Arched openings have y1 = crown. */
export interface Opening {
  s0: number;
  s1: number;
  y0: number;
  y1: number;
  arch?: boolean;
  /** Reveal depth (m), default the wall's depth. */
  depth?: number;
  /** What fills the back of the opening. 'none' leaves it open (dark void panel). */
  fill?: 'window' | 'door' | 'none' | 'blind';
  /** Muntin grid: [columns, rows] of panes. */
  panes?: [number, number];
  /** Window glows at night (uses the shared lit glass). Default: hashed. */
  lit?: boolean;
  frame?: MatKey;
  doorColor?: number;
  /** Stone sill below the opening. */
  sill?: boolean;
  /** Arched door: wood below the springline, glazed fanlight above. */
  fanlight?: boolean;
}

export interface WallOpts {
  color: number;
  /** Default reveal depth. */
  depth?: number;
  mat?: MatKey;
  /** Fraction of windows lit at night. */
  litFraction?: number;
  /** Darken toward the ground: colour multiplier at y0. */
  groundShade?: number;
  /** Sash bar colour. */
  frameColor?: number;
}

/** Id of a window (1 to 400) from its place on the wall: the same in every level of detail. */
export const paneId = (w: WallRef, op: { s0: number; y0: number }): number => 1 + Math.floor(399 * hash(w.p0[0] * 0.7 + op.s0, op.y0, w.p0[1] + w.dir[0] * 3));

export class Kit {
  protected readonly acc = new Map<MatKey, Acc>();
  /** Id of the window being drawn (see Acc.pane). */
  protected pane = 0;
  readonly normalMatrix = new THREE.Matrix3();
  constructor(readonly frame: Frame) {
    this.normalMatrix.getNormalMatrix(frame.matrix);
  }

  protected A(m: MatKey): Acc {
    let a = this.acc.get(m);
    if (!a) { a = new Acc(m === 'glass' || m === 'glassDark'); this.acc.set(m, a); }
    return a;
  }

  triangles(): number {
    let n = 0;
    for (const a of this.acc.values()) n += a.ni / 3;
    return n;
  }

  /** Raw vertex in local coordinates. */
  protected vert(a: Acc, x: number, y: number, z: number, nx: number, ny: number, nz: number, col: THREE.Color): number {
    return a.vertex(x, y, z, nx, ny, nz, col, this.pane);
  }

  /** Planar polygon (convex, listed counter-clockwise seen from the front). Normal from the winding. */
  poly(m: MatKey, pts: V3[], color: number | THREE.Color, shade = 1): void {
    if (pts.length < 3) return;
    const a = this.A(m);
    const [p0, p1, p2] = pts;
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    tint(color, shade);
    const i0 = a.nv;
    for (const p of pts) this.vert(a, p[0], p[1], p[2], nx, ny, nz, tmpC);
    for (let i = 1; i < pts.length - 1; i++) a.tri(i0, i0 + i, i0 + i + 1);
  }

  quad(m: MatKey, p0: V3, p1: V3, p2: V3, p3: V3, color: number | THREE.Color, shade = 1): void {
    this.poly(m, [p0, p1, p2, p3], color, shade);
  }

  /** Axis-aligned box in the local frame. `skip` drops faces: 'b' bottom, 't' top. */
  box(m: MatKey, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: number | THREE.Color, skip = 'b'): void {
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (z1 < z0) [z0, z1] = [z1, z0];
    if (!skip.includes('t')) this.quad(m, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], color);
    if (!skip.includes('b')) this.quad(m, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], color, 0.7);
    this.quad(m, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color); // +z
    this.quad(m, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], color); // -z
    this.quad(m, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], color); // +x
    this.quad(m, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color); // -x
  }

  /** Box along a wall: s along `dir` from P0, `out` = distance in front of the wall plane (negative = into it). */
  wbox(m: MatKey, w: WallRef, s0: number, s1: number, y0: number, y1: number, out0: number, out1: number, color: number | THREE.Color, skip = 'b'): void {
    const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx;
    const P = (s: number, o: number, y: number): V3 => [px + dx * s + nx * o, y, pz + dz * s + nz * o];
    const c = color;
    // front (outward), top, ends, bottom
    this.quad(m, P(s0, out1, y0), P(s1, out1, y0), P(s1, out1, y1), P(s0, out1, y1), c);
    if (!skip.includes('t')) this.quad(m, P(s0, out1, y1), P(s1, out1, y1), P(s1, out0, y1), P(s0, out0, y1), c);
    if (!skip.includes('b')) this.quad(m, P(s0, out0, y0), P(s1, out0, y0), P(s1, out1, y0), P(s0, out1, y0), c, 0.75);
    if (!skip.includes('e')) {
      this.quad(m, P(s1, out1, y0), P(s1, out0, y0), P(s1, out0, y1), P(s1, out1, y1), c);
      this.quad(m, P(s0, out0, y0), P(s0, out1, y0), P(s0, out1, y1), P(s0, out0, y1), c);
    }
    if (skip.includes('k')) return; // no back face
    if (out0 > 0.001) this.quad(m, P(s1, out0, y0), P(s0, out0, y0), P(s0, out0, y1), P(s1, out0, y1), c, 0.8);
  }

  /** Any BufferGeometry placed with a local matrix; normals transformed properly. */
  geom(m: MatKey, g: THREE.BufferGeometry, local: THREE.Matrix4, color: number | THREE.Color, shadeByY?: (y: number) => number): void {
    const a = this.A(m);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    let nor = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
    if (!nor) { g.computeVertexNormals(); nor = g.getAttribute('normal') as THREE.BufferAttribute; }
    const nm = new THREE.Matrix3().getNormalMatrix(local);
    const base = new THREE.Color(color);
    const i0 = a.nv;
    for (let i = 0; i < pos.count; i++) {
      tmpV.fromBufferAttribute(pos, i);
      const ly = tmpV.y;
      tmpV.applyMatrix4(local);
      tmpN.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      tmpC.copy(base);
      if (shadeByY) tmpC.multiplyScalar(shadeByY(ly));
      this.vert(a, tmpV.x, tmpV.y, tmpV.z, tmpN.x, tmpN.y, tmpN.z, tmpC);
    }
    a.tris(g, i0);
  }

  /** Vertical cylinder (or cone frustum) with optional fluting: n facets, every other one pushed in. */
  column(m: MatKey, x: number, z: number, y0: number, y1: number, r0: number, r1: number, color: number | THREE.Color, seg = 16, flute = 0): void {
    const a = this.A(m);
    const col = new THREE.Color(color);
    const i0 = a.nv;
    const n = seg;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2;
      const k = flute > 0 && i % 2 === 1 ? 1 - flute : 1;
      const ct = Math.cos(t), st = Math.sin(t);
      const slope = (r0 - r1) / (y1 - y0);
      const nl = Math.hypot(1, slope);
      const shade = flute > 0 && i % 2 === 1 ? 0.86 : 1;
      tmpC.copy(col).multiplyScalar(shade);
      this.vert(a, x + ct * r0 * k, y0, z + st * r0 * k, ct / nl, slope / nl, st / nl, tmpC);
      this.vert(a, x + ct * r1 * k, y1, z + st * r1 * k, ct / nl, slope / nl, st / nl, tmpC);
    }
    for (let i = 0; i < n; i++) {
      const b = i0 + i * 2;
      a.tri(b, b + 1, b + 3); a.tri(b, b + 3, b + 2);
    }
  }

  /** Horizontal cylinder along the local x axis (or z if alongZ). */
  hcyl(m: MatKey, cx: number, cy: number, cz: number, len: number, r: number, color: number | THREE.Color, alongZ = false, seg = 10): void {
    const g = new THREE.CylinderGeometry(r, r, len, seg, 1, false);
    const mat = new THREE.Matrix4().makeRotationZ(Math.PI / 2);
    if (alongZ) mat.makeRotationX(Math.PI / 2);
    mat.setPosition(cx, cy, cz);
    this.geom(m, g, mat, color);
    g.dispose();
  }

  /** Lathe (profile of [radius, height] pairs) at a local point. */
  lathe(m: MatKey, x: number, y: number, z: number, profile: [number, number][], color: number | THREE.Color, seg = 10): void {
    const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(Math.max(r, 0.0001), h)), seg);
    this.geom(m, g, new THREE.Matrix4().makeTranslation(x, y, z), color);
    g.dispose();
  }

  /**
   * A wall plane with openings: the face (with holes), reveals, and what fills each opening.
   * The wall runs from p0 along dir for `len`; its outward normal is (-dir.z, dir.x).
   */
  wall(w: WallRef, len: number, y0: number, y1: number, openings: Opening[], o: WallOpts): void {
    const m = o.mat ?? 'stone';
    const depth = o.depth ?? 0.35;
    const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx;
    const shape = new THREE.Shape();
    shape.moveTo(0, y0); shape.lineTo(len, y0); shape.lineTo(len, y1); shape.lineTo(0, y1); shape.lineTo(0, y0);
    const outlines: THREE.Vector2[][] = [];
    for (const op of openings) {
      const pts = openingOutline(op);
      outlines.push(pts);
      shape.holes.push(new THREE.Path(pts.slice().reverse()));
    }
    const g = new THREE.ShapeGeometry(shape, 8);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const a = this.A(m);
    const base = new THREE.Color(o.color);
    const gs = o.groundShade ?? 0.9;
    const i0 = a.nv;
    for (let i = 0; i < pos.count; i++) {
      const s = pos.getX(i), y = pos.getY(i);
      const k = gs + (1 - gs) * Math.min(1, Math.max(0, (y - y0) / 6));
      tmpC.copy(base).multiplyScalar(k);
      this.vert(a, px + dx * s, y, pz + dz * s, nx, 0, nz, tmpC);
    }
    // ShapeGeometry faces +z in (s, y); our mapping (s -> dir, y -> up, z -> n) keeps that winding.
    a.tris(g, i0);
    g.dispose();

    const P = (s: number, y: number, out: number): V3 => [px + dx * s + nx * out, y, pz + dz * s + nz * out];
    openings.forEach((op, k) => {
      this.pane = paneId(w, op);
      const d = op.depth ?? depth;
      const pts = outlines[k];
      // reveals (counter-clockwise outline -> interior on the left of each edge)
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        this.quad(m, P(p.x, p.y, 0), P(q.x, q.y, 0), P(q.x, q.y, -d), P(p.x, p.y, -d), o.color, p.y === q.y && p.y === op.y0 ? 0.95 : 0.72);
      }
      const fill = op.fill ?? 'window';
      if (fill === 'door' && op.arch && op.fanlight) {
        const r = (op.s1 - op.s0) / 2, ys = op.y1 - r;
        const doorOp: Opening = { ...op, arch: false, y1: ys, fanlight: false };
        const dg = new THREE.ShapeGeometry(new THREE.Shape(openingOutline(doorOp)), 1);
        this.flat('wood', dg, (s, y) => P(s, y, -d), [nx, 0, nz], op.doorColor ?? 0x8a6a42);
        dg.dispose();
        const fan = new THREE.Shape();
        fan.moveTo(op.s1, ys);
        fan.absarc((op.s0 + op.s1) / 2, ys, r, 0, Math.PI, false);
        fan.lineTo(op.s1, ys);
        const fg = new THREE.ShapeGeometry(fan, 10);
        this.flat('glass', fg, (s, y) => P(s, y, -d), [nx, 0, nz], 0xffffff);
        fg.dispose();
        this.muntins(w, { ...op, y0: ys - 0.12 }, -d + 0.03, op.frame ?? 'frame', o.frameColor);
        // door leaves: centre split and panel lines
        const cs = (op.s0 + op.s1) / 2;
        this.quad('metal', P(cs - 0.03, op.y0, -d + 0.02), P(cs + 0.03, op.y0, -d + 0.02), P(cs + 0.03, ys, -d + 0.02), P(cs - 0.03, ys, -d + 0.02), 0x3a2a1a);
        return;
      }
      const back = new THREE.Shape(pts);
      const bg = new THREE.ShapeGeometry(back, 8);
      const lit = op.lit ?? hash(w.p0[0] + op.s0, op.y0, w.p0[1]) < (o.litFraction ?? 0.45);
      const fm: MatKey = fill === 'door' ? 'wood' : fill === 'window' ? (lit ? 'glass' : 'glassDark') : 'stone';
      const fcol = fill === 'door' ? (op.doorColor ?? 0x8a6a42) : fill === 'none' ? 0x3a3a3a : fill === 'blind' ? o.color : 0xffffff;
      this.flat(fm, bg, (s, y) => P(s, y, -d), [nx, 0, nz], fcol, fill === 'blind' ? 0.8 : 1);
      bg.dispose();
      if (fill === 'window' && op.panes) this.muntins(w, op, -d + 0.03, op.frame ?? 'frame', o.frameColor);
      if (op.sill) this.wbox('stone', w, op.s0 - 0.12, op.s1 + 0.12, op.y0 - 0.16, op.y0, -0.05, 0.12, o.color);
    });
    this.pane = 0;
  }

  /** A flat ShapeGeometry mapped through f with a fixed normal. */
  flat(m: MatKey, g: THREE.BufferGeometry, f: (s: number, y: number) => V3, n: V3, color: number | THREE.Color, shade = 1): void {
    const a = this.A(m);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    tint(color, shade);
    const i0 = a.nv;
    for (let i = 0; i < pos.count; i++) {
      const p = f(pos.getX(i), pos.getY(i));
      this.vert(a, p[0], p[1], p[2], n[0], n[1], n[2], tmpC);
    }
    a.tris(g, i0);
  }

  /** Sash bars inside an opening, as thin front-facing strips. */
  muntins(w: WallRef, op: Opening, out: number, m: MatKey, frameColor = 0xffffff): void {
    const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx;
    const P = (s: number, y: number): V3 => [px + dx * s + nx * out, y, pz + dz * s + nz * out];
    const [cols, rows] = op.panes!;
    const t = 0.05;
    const top = op.arch ? op.y1 - (op.s1 - op.s0) / 2 : op.y1;
    const col = frameColor;
    // frame
    const bar = (s0: number, s1: number, y0: number, y1: number) => this.quad(m, P(s0, y0), P(s1, y0), P(s1, y1), P(s0, y1), col);
    bar(op.s0, op.s1, op.y0, op.y0 + 0.09);
    bar(op.s0, op.s0 + 0.08, op.y0, top);
    bar(op.s1 - 0.08, op.s1, op.y0, top);
    if (!op.arch) bar(op.s0, op.s1, op.y1 - 0.08, op.y1);
    for (let i = 1; i < cols; i++) {
      const s = op.s0 + ((op.s1 - op.s0) * i) / cols;
      bar(s - t / 2, s + t / 2, op.y0, op.arch ? op.y1 - 0.05 : top);
    }
    for (let j = 1; j < rows; j++) {
      const y = op.y0 + ((top - op.y0) * j) / rows;
      bar(op.s0, op.s1, y - t / 2, y + t / 2);
    }
    if (op.arch) {
      // spring bar and radial bars in the fanlight
      bar(op.s0, op.s1, top - t / 2, top + t / 2);
      const r = (op.s1 - op.s0) / 2, cs = (op.s0 + op.s1) / 2;
      for (const ang of [Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) {
        const ex = cs + Math.cos(ang) * r, ey = top + Math.sin(ang) * r;
        const ox = -Math.sin(ang) * t / 2, oy = Math.cos(ang) * t / 2;
        this.quad(m, P(cs - ox, top - oy), P(cs + ox, top + oy), P(ex + ox, ey + oy), P(ex - ox, ey - oy), col);
      }
    }
  }

  /**
   * One planar roof face covered in rolled clay tiles. The face is the convex polygon `poly` given in
   * plane coordinates (t along the eave from e0, r = horizontal run inward from the eave line); its height
   * is yEave + r * slope. Ribs run straight up the slope every `pitch` metres.
   */
  tileFace(e0: [number, number], dir: [number, number], yEave: number, slope: number, poly: [number, number][], color: number, pitch = 0.32): void {
    const [ex, ez] = e0, [dx, dz] = dir;
    const ix = dz, iz = -dx; // inward = left of dir... callers pass dir so that inward is (dz, -dx)
    const P = (t: number, r: number, lift = 0): V3 => {
      const ln = Math.hypot(1, slope);
      // lift along the face normal
      const nh = -slope / ln, ny = 1 / ln;
      return [ex + dx * t + ix * r + ix * nh * lift, yEave + r * slope + ny * lift, ez + dz * t + iz * r + iz * nh * lift];
    };
    const pts = poly.map(([t, r]) => P(t, r));
    // base face (counter-clockwise from above requires reversing depending on winding: ensure normal points up)
    this.upPoly('tile', pts, color, 0.8);
    // ribs
    let t0 = Infinity, t1 = -Infinity;
    for (const [t] of poly) { t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
    const hw = pitch * 0.32, lift = 0.075;
    const base = new THREE.Color(color);
    for (let t = t0 + pitch * 0.5; t < t1; t += pitch) {
      const span = clipVertical(poly, t);
      if (!span || span[1] - span[0] < 0.15) continue;
      const [r0, r1] = span;
      const k = 0.92 + hash(t, r0, ex) * 0.16;
      const c = base.clone().multiplyScalar(k);
      const cl = c.clone().multiplyScalar(0.8);
      // left flank, crown, right flank
      this.upPoly('tile', [P(t - hw * 1.4, r0, 0), P(t - hw * 1.4, r1, 0), P(t - hw * 0.5, r1, lift), P(t - hw * 0.5, r0, lift)], cl);
      this.upPoly('tile', [P(t - hw * 0.5, r0, lift), P(t - hw * 0.5, r1, lift), P(t + hw * 0.5, r1, lift), P(t + hw * 0.5, r0, lift)], c.multiplyScalar(1.08));
      this.upPoly('tile', [P(t + hw * 0.5, r0, lift), P(t + hw * 0.5, r1, lift), P(t + hw * 1.4, r1, 0), P(t + hw * 1.4, r0, 0)], cl.multiplyScalar(1.05));
      // rounded tile end at the eave
      if (r0 < 0.05) this.poly('tile', [P(t - hw * 1.4, r0, 0), P(t + hw * 1.4, r0, 0), P(t + hw * 0.5, r0, lift), P(t - hw * 0.5, r0, lift)], cl, 0.75);
    }
  }

  /** Horizontal polygon (local u, v outline, optional holes) at height y, facing up (or down). */
  hpoly(m: MatKey, outer: [number, number][], holes: [number, number][][], y: number, color: number | THREE.Color, down = false): void {
    const sh = new THREE.Shape(outer.map(([u, v]) => new THREE.Vector2(u, -v)));
    for (const h of holes) sh.holes.push(new THREE.Path(h.map(([u, v]) => new THREE.Vector2(u, -v))));
    const g = new THREE.ShapeGeometry(sh, 1);
    if (down) {
      const idx = g.getIndex()!;
      for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, a); }
    }
    this.flat(m, g, (u, nv) => [u, y, -nv], [0, down ? -1 : 1, 0], color);
    g.dispose();
  }

  /** Polygon whose normal is forced to point up (+y) by fixing the winding. */
  upPoly(m: MatKey, pts: V3[], color: number | THREE.Color, shade = 1): void {
    const [p0, p1, p2] = pts;
    const ny = (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2]);
    this.poly(m, ny >= 0 ? pts : pts.slice().reverse(), color, shade);
  }

  /** A full hip roof over the rectangle [x0,x1] x [z0,z1] (eave line), rising at `slope`, with tiles. */
  hipRoof(x0: number, x1: number, z0: number, z1: number, yEave: number, slope: number, color: number, opts: { ridgeY?: number; pitch?: number; openTop?: boolean } = {}): { ridgeY: number } {
    const w = x1 - x0, d = z1 - z0;
    let run = Math.min(w, d) / 2;
    if (opts.ridgeY !== undefined) run = Math.min(run, (opts.ridgeY - yEave) / slope);
    // south (+z) face: eave from (x0,z1) to (x1,z1), inward = -z
    this.tileFace([x0, z1], [1, 0], yEave, slope, trap(w, run), color, opts.pitch);
    this.tileFace([x1, z0], [-1, 0], yEave, slope, trap(w, run), color, opts.pitch);
    this.tileFace([x1, z1], [0, -1], yEave, slope, trap(d, run), color, opts.pitch);
    this.tileFace([x0, z0], [0, 1], yEave, slope, trap(d, run), color, opts.pitch);
    const ry = yEave + run * slope;
    // flat top if truncated
    if (!opts.openTop && w - 2 * run > 0.01 && d - 2 * run > 0.01) this.upPoly('tile', [[x0 + run, ry, z0 + run], [x1 - run, ry, z0 + run], [x1 - run, ry, z1 - run], [x0 + run, ry, z1 - run]], color, 0.85);
    return { ridgeY: ry };
  }

  /**
   * Glazed hip-roofed lantern (skylight) over [x0,x1] x [z0,z1] from yBase rising at `slope`: glass faces,
   * copper glazing bars every `bar` metres, copper curb and ridge.
   */
  glassHip(x0: number, x1: number, z0: number, z1: number, yBase: number, slope: number, bar = 1.0, lift = 0.25): { ridgeY: number } {
    const w = x1 - x0, d = z1 - z0;
    const run = Math.min(w, d) / 2;
    const y0 = yBase + lift, ry = y0 + run * slope;
    const faces: [[number, number], [number, number], number][] = [
      [[x0, z1], [1, 0], w], [[x1, z0], [-1, 0], w], [[x1, z1], [0, -1], d], [[x0, z0], [0, 1], d],
    ];
    const cu = PAL.copper;
    for (const [[ex, ez], [dx, dz], L] of faces) {
      const ix = dz, iz = -dx;
      const P = (t: number, r: number, up = 0): V3 => [ex + dx * t + ix * r, y0 + r * slope + up, ez + dz * t + iz * r];
      const poly = trap(L, run);
      this.upPoly('glass', poly.map(([t, r]) => P(t, r)), 0xffffff);
      // curb (vertical copper fascia) and its cap
      this.poly('copper', [P(-0.15, -0.15, -lift - 0.1), P(L + 0.15, -0.15, -lift - 0.1), P(L + 0.15, -0.15, 0.08), P(-0.15, -0.15, 0.08)], cu, 0.85);
      this.upPoly('copper', [P(-0.15, -0.15, 0.08), P(L + 0.15, -0.15, 0.08), P(L - 0.1, 0.12, 0.08), P(0.1, 0.12, 0.08)], cu, 1.05);
      // glazing bars up the slope and two purlins across it
      for (let t = bar; t < L - 0.2; t += bar) {
        const span = clipVertical(poly, t);
        if (!span) continue;
        const hw = 0.07;
        this.upPoly('copper', [P(t - hw, span[0], 0.05), P(t + hw, span[0], 0.05), P(t + hw, span[1], 0.05), P(t - hw, span[1], 0.05)], cu);
      }
      for (const fr of [0.35, 0.7]) {
        const r = run * fr;
        const t0 = poly.length === 3 ? r : r, t1 = L - r;
        if (t1 - t0 > 0.2) this.upPoly('copper', [P(t0, r - 0.06, 0.05), P(t1, r - 0.06, 0.05), P(t1, r + 0.06, 0.05), P(t0, r + 0.06, 0.05)], cu, 0.95);
      }
      // hip bars
      const [a, b, c, e] = [poly[0], poly[1], poly[2], poly[poly.length - 1]];
      for (const [p, q] of [[a, e], [b, c]] as const) {
        const ax = P(p[0], p[1], 0.06), bx = P(q[0], q[1], 0.06);
        const sx = -dx * 0.08, sz = -dz * 0.08;
        this.upPoly('copper', [[ax[0] - sx, ax[1], ax[2] - sz], [ax[0] + sx, ax[1], ax[2] + sz], [bx[0] + sx, bx[1], bx[2] + sz], [bx[0] - sx, bx[1], bx[2] - sz]], cu, 0.9);
      }
    }
    // ridge cap
    if (Math.abs(w - d) > 0.01) {
      const alongX = w > d;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      if (alongX) this.box('copper', x0 + run - 0.1, x1 - run + 0.1, ry - 0.05, ry + 0.16, cz - 0.12, cz + 0.12, cu);
      else this.box('copper', cx - 0.12, cx + 0.12, ry - 0.05, ry + 0.16, z0 + run - 0.1, z1 - run + 0.1, cu);
    }
    return { ridgeY: ry };
  }

  /** Build one mesh per material (keys that share a material are merged into one draw call). */
  build(mats: Record<MatKey, THREE.Material>, name: string): THREE.Group {
    const g = new THREE.Group();
    g.name = name;
    const byMat = new Map<THREE.Material, Acc[]>();
    for (const [k, a] of this.acc) {
      if (!a.ni) continue;
      const m = mats[k];
      byMat.set(m, [...(byMat.get(m) ?? []), a]);
    }
    const e = this.frame.matrix.elements, ne = this.normalMatrix.elements;
    for (const [m, list] of byMat) {
      let nv = 0, ni = 0;
      for (const a of list) { nv += a.nv; ni += a.ni; }
      // Straight into the final arrays, placed in the world.
      const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), pane = list.every((a) => a.pane) ? new Float32Array(nv) : null;
      let o = 0, oi = 0;
      for (const a of list) {
        const off = o / 3, V = a.v, I = a.idx;
        if (pane && a.pane) pane.set(a.pane.subarray(0, a.nv), off);
        for (let i = 0, n = a.nv * 9; i < n; i += 9, o += 3) {
          const x = V[i], y = V[i + 1], z = V[i + 2], nx = V[i + 3], ny = V[i + 4], nz = V[i + 5];
          pos[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          const wx = ne[0] * nx + ne[3] * ny + ne[6] * nz, wy = ne[1] * nx + ne[4] * ny + ne[7] * nz, wz = ne[2] * nx + ne[5] * ny + ne[8] * nz, l = 1 / (Math.sqrt(wx * wx + wy * wy + wz * wz) || 1);
          nor[o] = wx * l; nor[o + 1] = wy * l; nor[o + 2] = wz * l;
          col[o] = V[i + 6]; col[o + 1] = V[i + 7]; col[o + 2] = V[i + 8];
        }
        for (let i = 0; i < a.ni; i++) idx[oi++] = I[i] + off;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      if (pane) geo.setAttribute('aPane', new THREE.BufferAttribute(pane, 1));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      const mesh = new THREE.Mesh(geo, m);
      mesh.name = `${name}-${m.name || 'part'}`;
      g.add(mesh);
    }
    return g;
  }
}

/** A straight wall: start point and unit direction in local (u, v). Outward normal = (-dir.v, dir.u). */
export interface WallRef { p0: [number, number]; dir: [number, number] }

export function openingOutline(op: Opening): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  if (op.arch) {
    const r = (op.s1 - op.s0) / 2, cs = (op.s0 + op.s1) / 2, ys = op.y1 - r;
    pts.push(new THREE.Vector2(op.s0, op.y0), new THREE.Vector2(op.s1, op.y0));
    const n = 10;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI;
      pts.push(new THREE.Vector2(cs + Math.cos(a) * r, ys + Math.sin(a) * r));
    }
  } else {
    pts.push(new THREE.Vector2(op.s0, op.y0), new THREE.Vector2(op.s1, op.y0), new THREE.Vector2(op.s1, op.y1), new THREE.Vector2(op.s0, op.y1));
  }
  return pts;
}

/** Trapezoid (hip face) in (t, r) for an eave of length L and run R (45-degree hips at both ends). */
export function trap(L: number, R: number): [number, number][] {
  if (L - 2 * R <= 0.001) return [[0, 0], [L, 0], [L / 2, L / 2]];
  return [[0, 0], [L, 0], [L - R, R], [R, R]];
}

/** Interval of r where the vertical line t crosses the convex polygon, or null. */
export function clipVertical(poly: [number, number][], t: number): [number, number] | null {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ta, ra] = poly[i], [tb, rb] = poly[(i + 1) % poly.length];
    if ((t < Math.min(ta, tb)) || (t > Math.max(ta, tb))) continue;
    if (Math.abs(tb - ta) < 1e-9) { lo = Math.min(lo, ra, rb); hi = Math.max(hi, ra, rb); continue; }
    const r = ra + ((t - ta) / (tb - ta)) * (rb - ra);
    lo = Math.min(lo, r); hi = Math.max(hi, r);
  }
  return hi > lo ? [lo, hi] : null;
}

const matCache = new WeakMap<object, Record<MatKey, THREE.Material>>();

/**
 * Materials for the kit, one set per shared-material set: vertex-coloured clones of the shared materials
 * (colour set to white so the vertex colours carry the palette) that keep the shared shader detail hooks
 * and uniforms, and the shared glass itself (it picks lit panes at night per world cell).
 */
export function kitMaterials(ctx: LandmarkCtx): Record<MatKey, THREE.Material> {
  const hit = matCache.get(ctx.mats);
  if (hit) return hit;
  const vc = (src: THREE.Material) => {
    const m = (src as THREE.MeshStandardMaterial).clone();
    m.onBeforeCompile = src.onBeforeCompile;
    m.customProgramCacheKey = src.customProgramCacheKey;
    m.vertexColors = true;
    m.color.set(0xffffff);
    m.name = `${src.name || 'landmark'} (vertex colour)`;
    return m;
  };
  const mats: Record<MatKey, THREE.Material> = {
    stone: vc(ctx.mats.granite),
    tile: vc(ctx.mats.redTile),
    glass: ctx.mats.glass,
    glassDark: ctx.mats.glass,
    copper: vc(ctx.mats.copper),
    wood: vc(ctx.mats.wood),
    frame: vc(ctx.mats.paintWhite),
    metal: vc(ctx.mats.metalDark),
    roof: vc(ctx.mats.concrete),
    stucco: vc(ctx.mats.stucco),
    paving: ctx.mats.paving ?? vc(ctx.mats.concrete),
    plant: vc(ctx.mats.grass),
  };
  matCache.set(ctx.mats, mats);
  return mats;
}

/** Palette (sRGB hex) close to the shared materials' base colours. */
export const PAL = {
  granite: 0xd9d3c5,
  graniteWarm: 0xdcd4c2,
  graniteDark: 0xb3ab9b,
  tile: 0xb0533a,
  copper: 0x6f9b88,
  roof: 0x9d988f,
  oak: 0xc9a468,
  doorDark: 0x6a4a2e,
  frameWhite: 0xf1eee7,
  frameDark: 0x4a524a,
  stuccoYellow: 0xe2cf9c,
} as const;

/** Openings' horizontal extent at height y (arches narrow toward the crown). */
function openingSpanAt(op: Opening, y: number): [number, number] | null {
  if (y < op.y0 || y > op.y1) return null;
  if (!op.arch) return [op.s0, op.s1];
  const r = (op.s1 - op.s0) / 2, cs = (op.s0 + op.s1) / 2, ys = op.y1 - r;
  if (y <= ys) return [op.s0, op.s1];
  const h = Math.sqrt(Math.max(0, r * r - (y - ys) * (y - ys)));
  return [cs - h, cs + h];
}

/** Intervals of [s0, s1] left after removing every opening's span over the band [y0, y1]. */
export function freeSpans(s0: number, s1: number, y0: number, y1: number, openings: Opening[], pad = 0): [number, number][] {
  const cuts: [number, number][] = [];
  for (const op of openings) {
    let lo = Infinity, hi = -Infinity;
    for (const y of [y0, (y0 + y1) / 2, y1]) {
      const sp = openingSpanAt(op, y);
      if (sp) { lo = Math.min(lo, sp[0]); hi = Math.max(hi, sp[1]); }
    }
    if (hi > lo) cuts.push([lo - pad, hi + pad]);
  }
  cuts.sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let cur = s0;
  for (const [a, b] of cuts) {
    if (b <= cur) continue;
    if (a > cur) out.push([cur, Math.min(a, s1)]);
    cur = Math.max(cur, b);
    if (cur >= s1) break;
  }
  if (cur < s1) out.push([cur, s1]);
  return out.filter(([a, b]) => b - a > 0.02);
}

/** Architectural helpers shared by the three buildings. */
export class Arch {
  constructor(readonly k: Kit) {}

  /** Rusticated courses: proud blocks with dark joints between, cut around openings. */
  rustication(w: WallRef, s0: number, s1: number, y0: number, y1: number, course: number, openings: Opening[], color: number, out = 0.07): void {
    const n = Math.max(1, Math.round((y1 - y0) / course));
    const h = (y1 - y0) / n;
    const joint = new THREE.Color(color).multiplyScalar(0.55);
    const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx;
    const P = (s: number, y: number): V3 => [px + dx * s + nx * 0.01, y, pz + dz * s + nz * 0.01];
    for (let i = 0; i < n; i++) {
      const a = y0 + i * h + 0.045, b = y0 + (i + 1) * h - 0.045;
      for (const [p, q] of freeSpans(s0, s1, a, b, openings, 0)) {
        this.k.wbox('stone', w, p, q, a, b, 0, out, color, 'bk');
      }
      // dark joint behind the gap between courses
      if (i > 0) for (const [p, q] of freeSpans(s0, s1, a - 0.09, a, openings, 0)) this.k.quad('stone', P(p, a - 0.09), P(q, a - 0.09), P(q, a), P(p, a), joint);
    }
  }

  /** Flat horizontal band (string course, plinth, frieze) along a wall; ends extend by `out`. */
  band(w: WallRef, s0: number, s1: number, y0: number, y1: number, out: number, color: number, ext = true): void {
    const e = ext ? out : 0;
    this.k.wbox('stone', w, s0 - e, s1 + e, y0, y1, -0.02, out, color, 'k');
  }

  /**
   * Classical cornice stack topping a wall at yTop: bed mould, modillions, corona, cymatium.
   * `scale` scales every projection/height (1 = Wheeler's main cornice, ~1.3 m tall).
   */
  cornice(w: WallRef, s0: number, s1: number, yTop: number, color: number, scale = 1, modSpacing = 0.68, mods = true): void {
    const S = scale;
    const dark = new THREE.Color(color).multiplyScalar(0.78).getHex();
    this.band(w, s0, s1, yTop - 1.3 * S, yTop - 1.1 * S, 0.16 * S, color);
    this.band(w, s0, s1, yTop - 1.1 * S, yTop - 0.78 * S, 0.26 * S, dark);
    if (mods) {
      const L = s1 - s0;
      const n = Math.max(1, Math.floor(L / (modSpacing * S)));
      const step = L / n;
      for (let i = 0; i < n; i++) {
        const c = s0 + (i + 0.5) * step;
        this.k.wbox('stone', w, c - 0.09 * S, c + 0.09 * S, yTop - 1.08 * S, yTop - 0.76 * S, 0.2 * S, 0.62 * S, color, 'k');
      }
    }
    this.band(w, s0, s1, yTop - 0.78 * S, yTop - 0.22 * S, 0.8 * S, color);
    this.band(w, s0, s1, yTop - 0.22 * S, yTop, 0.7 * S, new THREE.Color(color).multiplyScalar(1.04).getHex());
  }

  /** Quoins: alternating long and short proud blocks at the s = sEdge end of a wall. */
  quoins(w: WallRef, sEdge: number, inward: 1 | -1, y0: number, y1: number, course: number, color: number): void {
    const n = Math.max(1, Math.round((y1 - y0) / course));
    const h = (y1 - y0) / n;
    for (let i = 0; i < n; i++) {
      const len = i % 2 === 0 ? 1.05 : 0.65;
      const a = y0 + i * h + 0.03, b = y0 + (i + 1) * h - 0.03;
      const p = sEdge, q = sEdge + inward * len;
      this.k.wbox('stone', w, Math.min(p, q), Math.max(p, q), a, b, 0, 0.06, color, 'k');
    }
  }

  /** Flat (optionally fluted) pilaster with a simple Ionic capital. */
  pilaster(w: WallRef, sc: number, width: number, y0: number, y1: number, out: number, color: number, fluted = true): void {
    const k = this.k;
    k.wbox('stone', w, sc - width / 2 - 0.05, sc + width / 2 + 0.05, y0, y0 + 0.35, 0, out + 0.06, color, 'k');
    const shaft1 = y1 - 0.45;
    if (fluted) {
      const nf = 5;
      const fw = width / (nf * 2 + 1);
      for (let i = 0; i < nf * 2 + 1; i++) {
        const a = sc - width / 2 + i * fw, b = a + fw;
        const o = i % 2 === 0 ? out : out - 0.05;
        k.wbox('stone', w, a, b, y0 + 0.35, shaft1, 0, o, i % 2 === 0 ? color : new THREE.Color(color).multiplyScalar(0.85).getHex(), 'kb');
      }
    } else {
      k.wbox('stone', w, sc - width / 2, sc + width / 2, y0 + 0.35, shaft1, 0, out, color, 'kb');
    }
    this.ionicCap(w, sc, width, shaft1, out, color);
  }

  /** Ionic capital at the head of a pilaster/column face: echinus band, two volutes, abacus. */
  ionicCap(w: WallRef, sc: number, width: number, y: number, out: number, color: number): void {
    const k = this.k;
    const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx;
    k.wbox('stone', w, sc - width / 2 - 0.04, sc + width / 2 + 0.04, y, y + 0.14, 0, out + 0.05, color, 'k');
    const r = width * 0.2;
    for (const side of [-1, 1]) {
      const s = sc + side * (width / 2 - r * 0.6);
      const cx = px + dx * s + nx * (out + 0.02), cz = pz + dz * s + nz * (out + 0.02);
      // volute: short cylinder with its axis along the wall normal
      const g = new THREE.CylinderGeometry(r, r, 0.12, 10);
      const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(dx, 0, dz), new THREE.Vector3(nx, 0, nz), new THREE.Vector3(0, -1, 0));
      m.setPosition(cx, y + 0.14 + r * 0.9, cz);
      k.geom('stone', g, m, color);
      g.dispose();
    }
    k.wbox('stone', w, sc - width / 2 - 0.12, sc + width / 2 + 0.12, y + 0.14 + r * 1.7, y + 0.14 + r * 1.7 + 0.1, 0, out + 0.12, color, 'k');
  }

  /** Free-standing Ionic column (local frame), fluted shaft. */
  ionicColumn(x: number, z: number, y0: number, y1: number, d: number, color: number, faceAngle: number): void {
    const k = this.k;
    const r = d / 2;
    k.box('stone', x - r * 1.25, x + r * 1.25, y0, y0 + 0.22, z - r * 1.25, z + r * 1.25, color);
    k.column('stone', x, z, y0 + 0.22, y0 + 0.42, r * 1.18, r * 1.05, color, 16);
    const capY = y1 - 0.55;
    k.column('stone', x, z, y0 + 0.42, capY, r, r * 0.86, color, 24, 0.07);
    k.column('stone', x, z, capY, capY + 0.2, r * 0.95, r * 1.08, color, 16);
    // volutes on the two faces perpendicular to faceAngle (axis along the facade normal)
    const fx = Math.cos(faceAngle), fz = Math.sin(faceAngle); // along the facade
    for (const side of [-1, 1]) {
      const g = new THREE.CylinderGeometry(r * 0.42, r * 0.42, r * 2.1, 10);
      const m = new THREE.Matrix4().makeRotationX(Math.PI / 2);
      m.premultiply(new THREE.Matrix4().makeRotationY(-faceAngle));
      m.setPosition(x + fx * side * r * 0.95, capY + 0.28, z + fz * side * r * 0.95);
      k.geom('stone', g, m, color);
      g.dispose();
    }
    const a = r * 1.35;
    k.box('stone', x - a, x + a, capY + 0.42, y1, z - a, z + a, color);
  }

  /** Lidded urn on a pedestal (local frame). */
  urn(x: number, z: number, y: number, h: number, color: number): void {
    const s = h / 2;
    this.k.box('stone', x - 0.42 * s, x + 0.42 * s, y, y + 0.75 * s, z - 0.42 * s, z + 0.42 * s, color);
    this.k.lathe('stone', x, y + 0.75 * s, z, [
      [0.0, 0], [0.3 * s, 0], [0.3 * s, 0.07 * s], [0.13 * s, 0.13 * s], [0.12 * s, 0.22 * s], [0.2 * s, 0.3 * s], [0.31 * s, 0.48 * s],
      [0.33 * s, 0.68 * s], [0.27 * s, 0.86 * s], [0.34 * s, 0.9 * s], [0.34 * s, 0.97 * s], [0.18 * s, 1.0 * s], [0.12 * s, 1.1 * s],
      [0.07 * s, 1.18 * s], [0, 1.2 * s],
    ], color, 10);
  }

  /** Iron railing along a wall line (local), at `out` in front of the wall. */
  railing(w: WallRef, s0: number, s1: number, y0: number, h: number, out: number, spacing = 0.14): void {
    const k = this.k;
    const c = 0x2e3236;
    k.wbox('metal', w, s0, s1, y0 + h - 0.05, y0 + h, out - 0.03, out + 0.03, c, 'k');
    k.wbox('metal', w, s0, s1, y0 + 0.08, y0 + 0.12, out - 0.02, out + 0.02, c, 'k');
    const n = Math.max(1, Math.floor((s1 - s0) / spacing));
    for (let i = 0; i <= n; i++) {
      const s = s0 + ((s1 - s0) * i) / n;
      k.wbox('metal', w, s - 0.012, s + 0.012, y0, y0 + h, out - 0.012, out + 0.012, c, 'kbt');
    }
  }

  /** Copper eave gutter along a wall top. */
  gutter(w: WallRef, s0: number, s1: number, y: number, out: number, color = PAL.copper): void {
    this.k.wbox('copper', w, s0 - out, s1 + out, y, y + 0.22, out - 0.2, out, color, 'k');
  }
}

/** Wall direction helpers in local (u, v): the outward normal is (-dir.v, dir.u). */
export const DIR = {
  /** faces +v (south side of a building oriented like the campus grid) */
  S: [1, 0] as [number, number],
  N: [-1, 0] as [number, number],
  E: [0, -1] as [number, number],
  W: [0, 1] as [number, number],
};

/** WallRef for an outward-facing wall between two local points a -> b (outward = left of travel). */
export function wallAB(a: [number, number], b: [number, number]): { w: WallRef; len: number } {
  const du = b[0] - a[0], dv = b[1] - a[1];
  const len = Math.hypot(du, dv);
  return { w: { p0: a, dir: [du / len, dv / len] }, len };
}

/** Proud moulding following a round arch (archivolt): ring between r and r + width, `out` in front. */
export function archRing(k: Kit, w: WallRef, sc: number, ys: number, r: number, width: number, out: number, color: number, seg = 14): void {
  const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx;
  const P = (s: number, y: number, o: number): V3 => [px + dx * s + nx * o, y, pz + dz * s + nz * o];
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI, a1 = ((i + 1) / seg) * Math.PI;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const R = r + width;
    // front face (counter-clockwise seen from the front)
    k.poly('stone', [P(sc + c0 * r, ys + s0 * r, out), P(sc + c0 * R, ys + s0 * R, out), P(sc + c1 * R, ys + s1 * R, out), P(sc + c1 * r, ys + s1 * r, out)], color);
    // outer edge
    k.poly('stone', [P(sc + c0 * R, ys + s0 * R, 0), P(sc + c1 * R, ys + s1 * R, 0), P(sc + c1 * R, ys + s1 * R, out), P(sc + c0 * R, ys + s0 * R, out)], color, 0.9);
    // inner edge
    k.poly('stone', [P(sc + c1 * r, ys + s1 * r, 0), P(sc + c0 * r, ys + s0 * r, 0), P(sc + c0 * r, ys + s0 * r, out), P(sc + c1 * r, ys + s1 * r, out)], color, 0.75);
  }
}

/** A carved inscription suggested by a row of small dark letter blocks centred at s on a wall. */
export function inscription(k: Kit, w: WallRef, sc: number, y: number, letters: string, h: number, color: number): void {
  const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx;
  const P = (s: number, yy: number): V3 => [px + dx * s + nx * 0.012, yy, pz + dz * s + nz * 0.012];
  const cw = h * 0.78, gap = h * 0.22;
  const total = letters.length * (cw + gap);
  let s = sc - total / 2;
  for (const ch of letters) {
    if (ch !== ' ') {
      const narrow = 'IJL1'.includes(ch) ? 0.35 : 1;
      const a = s + (cw * (1 - narrow)) / 2, b = a + cw * narrow;
      k.quad('stone', P(a, y), P(b, y), P(b, y + h), P(a, y + h), color);
    }
    s += cw + gap;
  }
}
