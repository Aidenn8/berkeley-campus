/**
 * Shared modelling kit for the big halls (Dwinelle, Evans, Moffitt, Valley Life Sciences, Haviland, ...): the
 * Wheeler kit plus
 * - parts turned against the building's own frame (`sub`), for buildings laid out on more than one axis;
 * - three levels of detail from the same description: 0 near (reveals, glazing bars, tile ribs, railings),
 *   1 middle (reveals only), 2 far (flat walls with flat windows);
 * - long window grids (`grid`), hipped roofs of any plan (`slope`), draped paving, steps and railings;
 * - one vertex-coloured material for everything solid, so a hall costs about five draws.
 * No index.ts here: the registry must not take this folder for a landmark.
 */
import * as THREE from 'three';
import type { PaveLayout } from '../materials';
import type { XZ } from '../../data/types';
import type { Collider } from '../../engine/types';
import type { LandmarkCtx } from '../types';
import { Frame, Kit, clipVertical, hash, kitMaterials, openingOutline, paneId, type Acc, type MatKey, type Opening, type V3, type WallOpts, type WallRef } from '../wheeler-hall/kit';

export { DIR, Frame, PAL, Arch, archRing, hash, wallAB, type Opening, type V3, type WallRef, type MatKey } from '../wheeler-hall/kit';
export type Detail = 0 | 1 | 2;
export type UV = [number, number];

/** A window with a pale blind drawn part of the way down (share of its height, 0 = none). */
export interface HallOpening extends Opening { blind?: number }

export interface HallWallOpts extends WallOpts {
  /** Share of windows with a blind partly down. */
  blinds?: number;
  blindColor?: number;
}

const white = new THREE.Color(1, 1, 1);
/** A window number whose hash in the glass shader (materials.ts, wHash13) is about 0.016, so it lights among the first. */
const LIT_PANE = 62;
/** More such numbers, of different brightness, and one that never lights (hash 0.998). */
const LIT_MIX = [23, 222, 85, 362, 109, 46, 381, 130, 355, 43, 84, 111], DARK_PANE = 390;

/**
 * Triangle corners of a ball of radius 1 (three's icosahedron split `detail` times, unrounded), made once, and for each
 * corner the number of the point it lies on.
 */
const balls: { at: Float64Array; point: Uint16Array; points: number }[] = [];
function ball(detail: number): (typeof balls)[number] {
  if (balls[detail]) return balls[detail];
  const t = (1 + Math.sqrt(5)) / 2, n = detail + 1, at: number[] = [], seen = new Map<string, number>(), point: number[] = [];
  const P = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const F = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  const put = (q: THREE.Vector3) => {
    const c = q.clone().normalize(), k = c.toArray().map((x) => Math.round(x * 1e6)).join();
    if (!seen.has(k)) seen.set(k, seen.size);
    at.push(c.x, c.y, c.z); point.push(seen.get(k)!);
  };
  for (let f = 0; f < F.length; f += 3) {
    const [a, b, c] = [P[F[f]], P[F[f + 1]], P[F[f + 2]]], v: THREE.Vector3[][] = [];
    for (let i = 0; i <= n; i++) {
      const p = a.clone().lerp(c, i / n), q = b.clone().lerp(c, i / n);
      v.push(Array.from({ length: n - i + 1 }, (_, j) => (i === n ? p : p.clone().lerp(q, j / (n - i)))));
    }
    for (let i = 0; i < n; i++) for (let j = 0, k = 0; j < 2 * (n - i) - 1; j++, k = j >> 1) {
      put(v[i][k + 1]);
      if (j % 2) { put(v[i + 1][k + 1]); put(v[i + 1][k]); } else { put(v[i + 1][k]); put(v[i][k]); }
    }
  }
  return (balls[detail] = { at: Float64Array.from(at), point: Uint16Array.from(point), points: seen.size });
}

export class HallKit extends Kit {
  private tc = 1;
  private ts = 0;
  private tu = 0;
  private tv = 0;
  constructor(frame: Frame, readonly detail: Detail = 0) { super(frame); }

  /** Runs `fn` with local coordinates turned by `deg` (as a frame bearing) about (u0, v0) of the building frame. */
  sub(u0: number, v0: number, deg: number, fn: () => void): void {
    const save = [this.tc, this.ts, this.tu, this.tv];
    const a = (deg * Math.PI) / 180;
    this.tc = Math.cos(a); this.ts = Math.sin(a); this.tu = u0; this.tv = v0;
    fn();
    [this.tc, this.ts, this.tu, this.tv] = save;
  }
  /** Building-frame coordinates of a point of the current part. */
  up2(u: number, v: number): UV { return [this.tu + u * this.tc - v * this.ts, this.tv + u * this.ts + v * this.tc]; }
  /** World (x, z) of a point of the current part. */
  W(u: number, v: number): XZ { const [a, b] = this.up2(u, v); return this.frame.xz(a, b); }
  /** three.js rotation.y of the current part, for box colliders. */
  get yawHere(): number { return this.frame.yaw - Math.atan2(this.ts, this.tc); }

  /** While set, glass belongs to a window that is lit whenever any is (a reading room open all evening); 'mixed': each a little
   * brighter or dimmer; 'never': glass with no room behind it (a parapet). */
  alwaysLit: boolean | 'mixed' | 'never' = false;

  protected override vert(a: Acc, x: number, y: number, z: number, nx: number, ny: number, nz: number, col: THREE.Color): number {
    const pane = this.pane;
    if (this.alwaysLit) this.pane = this.alwaysLit === 'never' ? DARK_PANE : this.alwaysLit === 'mixed' ? LIT_MIX[Math.round(pane) % LIT_MIX.length] : LIT_PANE;
    const i = super.vert(a, this.tu + x * this.tc - z * this.ts, y, this.tv + x * this.ts + z * this.tc, nx * this.tc - nz * this.ts, ny, nx * this.ts + nz * this.tc, col);
    this.pane = pane;
    return i;
  }

  override muntins(w: WallRef, op: Opening, out: number, m: MatKey, frameColor = 0xffffff): void {
    if (this.detail === 0) super.muntins(w, op, out, m, frameColor);
  }

  override tileFace(e0: UV, dir: UV, yEave: number, slope: number, poly: [number, number][], color: number, pitch = 0.32): void {
    super.tileFace(e0, dir, yEave, slope, poly, color, this.detail === 0 ? pitch : 1e6);
  }

  override wall(w: WallRef, len: number, y0: number, y1: number, openings: HallOpening[], o: HallWallOpts): void {
    const far = this.detail === 2;
    if (far) this.farWall(w, len, y0, y1, openings, o);
    else super.wall(w, len, y0, y1, this.detail === 1 ? openings.map((op) => ({ ...op, sill: false, panes: undefined })) : openings, o);
    const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx;
    for (const op of openings) {
      if ((op.fill ?? 'window') !== 'window' || op.arch) continue;
      const r = hash(px + op.s0 * 1.7, op.y0 * 3.1, pz + 5);
      const b = op.blind ?? (r < (o.blinds ?? 0) ? 0.25 + 0.75 * hash(op.s0, op.y0, px + pz) : 0);
      if (b < 0.05) continue;
      const d = far ? -0.02 : -(op.depth ?? o.depth ?? 0.35) + 0.015;
      const P = (s: number, y: number): V3 => [px + dx * s + nx * d, y, pz + dz * s + nz * d];
      const yb = op.y1 - (op.y1 - op.y0) * Math.min(1, b);
      this.quad('frame', P(op.s0, yb), P(op.s1, yb), P(op.s1, op.y1), P(op.s0, op.y1), o.blindColor ?? 0xbdb9ae, 0.85 + 0.15 * r);
    }
  }

  /** Far version of a wall: the face with holes and the panes flush in them, nothing else. */
  private farWall(w: WallRef, len: number, y0: number, y1: number, ops: Opening[], o: HallWallOpts): void {
    const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx;
    const P = (s: number, y: number): V3 => [px + dx * s, y, pz + dz * s];
    const shape = new THREE.Shape([new THREE.Vector2(0, y0), new THREE.Vector2(len, y0), new THREE.Vector2(len, y1), new THREE.Vector2(0, y1)]);
    for (const op of ops) {
      const pts = openingOutline(op);
      shape.holes.push(new THREE.Path(pts.slice().reverse()));
      const fill = op.fill ?? 'window';
      this.pane = paneId(w, op);
      const blind = fill === 'window' && !op.arch ? hash(px + op.s0 * 1.7, op.y0 * 3.1, pz + 5) : 1;
      const g = new THREE.ShapeGeometry(new THREE.Shape(pts), 4);
      const shaded = fill === 'window' && blind < (o.blinds ?? 0) * 0.6;
      const m: MatKey = shaded ? 'frame' : fill === 'door' ? 'wood' : fill === 'window' ? 'glass' : 'stone';
      const c = shaded ? (o.blindColor ?? 0xbdb9ae) : fill === 'door' ? (op.doorColor ?? 0x8a6a42) : fill === 'none' ? 0x3a3a3a : o.color;
      this.flat(m, g, P, [nx, 0, nz], m === 'glass' ? white : c, fill === 'blind' ? 0.85 : 1);
      g.dispose();
    }
    this.pane = 0;
    const g = new THREE.ShapeGeometry(shape, 4);
    this.flat(o.mat ?? 'stone', g, P, [nx, 0, nz], o.color);
    g.dispose();
  }

  /** One flat roof slope given by its corners (u, h, v), any plan (convex), laid with clay tiles running up it. */
  slope(pts: V3[], color: number, pitch = 0.32): void {
    const [a, b, c] = pts;
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    let ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    let nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const run = Math.hypot(nx, nz);
    if (run < 1e-6) { this.upPoly('tile', pts, color, 0.85); return; }
    // inward (uphill) horizontal direction = -n.xz; tileFace wants inward = (dir.v, -dir.u)
    const iu = -nx / run, iv = -nz / run, dir: UV = [-iv, iu], sl = run / ny;
    let low = pts[0];
    for (const p of pts) if (p[1] < low[1]) low = p;
    const e0: UV = [low[0], low[2]];
    let poly = pts.map((p) => [(p[0] - e0[0]) * dir[0] + (p[2] - e0[1]) * dir[1], (p[0] - e0[0]) * iu + (p[2] - e0[1]) * iv] as [number, number]);
    // shift t so the ribs start at the same phase whatever the corner
    const t0 = Math.min(...poly.map((p) => p[0]));
    poly = poly.map(([t, r]) => [t - t0, r]);
    this.tileFace([e0[0] + dir[0] * t0, e0[1] + dir[1] * t0], dir, low[1], sl, poly, color, pitch);
  }

  /** Ridge / hip cap: a row of half-round tiles as a low box along a 3D line. */
  cap(a: V3, b: V3, color: number, w = 0.28, h = 0.14, m: MatKey = 'tile'): void {
    if (this.detail === 2) return;
    const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, px = (-dz / L) * (w / 2), pz = (dx / L) * (w / 2);
    const q = (p: V3, s: number, up: number): V3 => [p[0] + px * s, p[1] + up, p[2] + pz * s];
    this.upPoly(m, [q(a, -1, 0.02), q(b, -1, 0.02), q(b, -0.4, h), q(a, -0.4, h)], color, 0.9);
    this.upPoly(m, [q(a, -0.4, h), q(b, -0.4, h), q(b, 0.4, h), q(a, 0.4, h)], color, 1.05);
    this.upPoly(m, [q(a, 0.4, h), q(b, 0.4, h), q(b, 1, 0.02), q(a, 1, 0.02)], color, 0.9);
  }

  /** Projecting band along a wall (cornice, string course, slab edge) with its underside. */
  ledge(w: WallRef, s0: number, s1: number, y0: number, y1: number, out: number, color: number, m: MatKey = 'stone'): void {
    this.wbox(m, w, s0, s1, y0, y1, 0, out, color, 'k');
  }

  /** Open metal railing along a wall line: top rail, bottom rail, posts and a diamond lattice (or plain pickets). */
  lattice(w: WallRef, s0: number, s1: number, y0: number, h: number, out: number, color: number, pitch = 0.85): void {
    if (this.detail === 2) return;
    const m: MatKey = 'metal', t = 0.035;
    this.wbox(m, w, s0, s1, y0 + h - 0.05, y0 + h, out - t, out + t, color, 'k');
    this.wbox(m, w, s0, s1, y0 + 0.06, y0 + 0.1, out - t, out + t, color, 'k');
    if (this.detail === 1) return;
    const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx;
    const P = (s: number, y: number): V3 => [px + dx * s + nx * out, y, pz + dz * s + nz * out];
    const n = Math.max(1, Math.round((s1 - s0) / pitch)), d = (s1 - s0) / n;
    const bar = (a: number, ya: number, b: number, yb: number) => {
      const l = Math.hypot(b - a, yb - ya), ox = (-(yb - ya) / l) * 0.024, oy = ((b - a) / l) * 0.024;
      this.quad(m, P(a - ox, ya - oy), P(b - ox, yb - oy), P(b + ox, yb + oy), P(a + ox, ya + oy), color);
      this.quad(m, P(b - ox, yb - oy), P(a - ox, ya - oy), P(a + ox, ya + oy), P(b + ox, yb + oy), color);
    };
    for (let i = 0; i <= n; i++) bar(s0 + i * d, y0, s0 + i * d, y0 + h);
    const lo = y0 + 0.1, hi = y0 + h - 0.05, mid = (lo + hi) / 2;
    for (let i = 0; i < n; i++) {
      const a = s0 + i * d, b = a + d, c = (a + b) / 2;
      bar(a, mid, c, hi); bar(c, hi, b, mid); bar(a, mid, c, lo); bar(c, lo, b, mid);
    }
  }

  /** Flat panel lying on the plane of a wall, `out` in front of it. `id`: the corner of the window this pane is part of, which lights as one. */
  panel(m: MatKey, w: WallRef, s0: number, s1: number, y0: number, y1: number, out: number, color: number, shade = 1, id?: { s0: number; y0: number }): void {
    const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz * out, nz = dx * out;
    const P = (s: number, y: number): V3 => [px + dx * s + nx, y, pz + dz * s + nz];
    if (m === 'glass') this.pane = paneId(w, id ?? { s0, y0 });
    this.quad(m, P(s0, y0), P(s1, y0), P(s1, y1), P(s0, y1), color, shade);
    this.pane = 0;
  }

  /** A weathering wash on a wall face: one quad whose shade runs from `shadeTop` to `shadeBot`. */
  wash(w: WallRef, s0: number, s1: number, y0: number, y1: number, out: number, color: number, shadeTop: number, shadeBot: number): void {
    const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx, sc = (s0 + s1) / 2, h = (y1 - y0) / 2;
    const g = new THREE.PlaneGeometry(s1 - s0, y1 - y0);
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(dx, 0, dz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, 0, nz));
    m.setPosition(px + dx * sc + nx * out, y0 + h, pz + dz * sc + nz * out);
    this.geom('stone', g, m, color, (y) => shadeBot + ((shadeTop - shadeBot) * (y + h)) / (2 * h));
    g.dispose();
  }

  /** Clipped shrub or leaf mass: a lumpy ball centred at y. */
  bush(u: number, v: number, y: number, r: number, color: number, squash = 0.8, detail: number = this.detail): void {
    const { at, point, points } = ball(2 - detail), a = this.A('plant'), base = new THREE.Color(color), c = new THREE.Color(), f = Math.fround;
    // The lump of a corner hangs on its rounded place: corners of one point share a vertex when they round alike.
    const lump = new Float64Array(points), vertex = new Int32Array(points).fill(-1), t = [0, 0, 0];
    for (let i = 0; i < point.length; i++) {
      const px = f(at[i * 3] * r), py = f(at[i * 3 + 1] * r), pz = f(at[i * 3 + 2] * r), x = px / r, yy = py / r, z = pz / r, k = point[i];
      const n = 0.8 + 0.4 * hash(Math.round(x * 9), Math.round(yy * 9), Math.round(z * 9) + u);
      if (vertex[k] < 0 || lump[k] !== n) {
        // rounded shading, tipped a little by the lumps
        const qy = yy + (n - 1) * 0.8, l = 1 / Math.hypot(x, qy, z), h = f(py * n * squash);
        lump[k] = n;
        vertex[k] = this.vert(a, f(px * n) + u, h + y, f(pz * n) + v, x * l, qy * l, z * l, c.copy(base).multiplyScalar(0.72 + (0.4 * (h + r)) / (2 * r)));
      }
      t[i % 3] = vertex[k];
      if (i % 3 === 2) a.tri(t[0], t[1], t[2]);
    }
  }

  /** One sprig of leaves: a small blade at (u, h, v) leaning out of a surface with normal n, shaded like the surface. */
  sprig(p: V3, n: V3, size: number, color: number, seed: number): void {
    const a = this.A('plant'), t = (hash(seed, 3) - 0.5) * 1.6, lean = 0.25 + 0.5 * hash(seed, 5);
    const l = Math.hypot(n[0], n[2]) || 1, sx = -n[2] / l, sz = n[0] / l; // sideways along the surface
    const ux = n[0] * lean + sx * t * 0.5, uy = 1, uz = n[2] * lean + sz * t * 0.5, ul = Math.hypot(ux, uy, uz);
    const at = (w: number, h: number): V3 => [p[0] + sx * w * size + (ux / ul) * h * size, p[1] + (uy / ul) * h * size, p[2] + sz * w * size + (uz / ul) * h * size];
    const c = new THREE.Color(color).multiplyScalar(0.8 + 0.4 * hash(seed, 7)), i0 = a.nv;
    const q = [at(0, -0.4), at(0.42, 0.15), at(0.05, 0.9), at(-0.4, 0.2)];
    q.forEach((v, i) => this.vert(a, v[0], v[1], v[2], n[0] * 0.8, 0.45 + n[1], n[2] * 0.8, i === 0 ? c.clone().multiplyScalar(0.6) : c));
    // both ways round: seen from inside the hedge line as well
    a.tri(i0, i0 + 1, i0 + 2); a.tri(i0, i0 + 2, i0 + 3); a.tri(i0, i0 + 2, i0 + 1); a.tri(i0, i0 + 3, i0 + 2);
  }

  /** Small ornamental tree: a thin leaning trunk under a handful of leaf masses. */
  littleTree(u: number, v: number, y: number, h: number, spread: number, color: number, color2 = color): void {
    if (this.detail < 2) this.column('wood', u, v, y, y + h * 0.72, 0.07, 0.035, 0x6b5747, 6);
    const n = this.detail === 0 ? 8 : this.detail === 1 ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + u, d = spread * (i ? 0.35 + 0.45 * hash(i, u, v) : 0), r = spread * (0.38 + 0.2 * hash(i, v, 5)) * (this.detail === 2 ? 1.5 : 1);
      this.bush(u + Math.cos(a) * d, v + Math.sin(a) * d, y + h * (0.62 + 0.34 * hash(i, 9, u)), r, i % 2 ? color : color2, 0.92);
    }
  }

  /** Paving (or lawn) laid over the terrain on the local rectangle, following it in `cell` steps. */
  drape(ground: (u: number, v: number) => number, u0: number, u1: number, v0: number, v1: number, off: number, color: number | ((u: number, v: number) => number), cell = 1.5, m: MatKey = 'paving', keep?: (u: number, v: number) => boolean): void {
    const nu = Math.max(1, Math.round(Math.abs(u1 - u0) / cell)), nv = Math.max(1, Math.round(Math.abs(v1 - v0) / cell));
    const h: number[] = [];
    const U = (i: number) => u0 + ((u1 - u0) * i) / nu, V = (j: number) => v0 + ((v1 - v0) * j) / nv;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) h.push(ground(U(i), V(j)) + off);
    const H = (i: number, j: number) => h[j * (nu + 1) + i];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const uc = (U(i) + U(i + 1)) / 2, vc = (V(j) + V(j + 1)) / 2;
      if (keep && !keep(uc, vc)) continue;
      const c = typeof color === 'number' ? color : color(uc, vc);
      const p: V3[] = [[U(i), H(i, j), V(j)], [U(i + 1), H(i + 1, j), V(j)], [U(i + 1), H(i + 1, j + 1), V(j + 1)], [U(i), H(i, j + 1), V(j + 1)]];
      this.upPoly(m, [p[0], p[1], p[2]], c);
      this.upPoly(m, [p[0], p[2], p[3]], c);
    }
  }
}

/** Evenly spaced centres: n of them, the middle of the run at `mid`. */
export const centres = (n: number, mid: number, pitch: number): number[] => Array.from({ length: n }, (_, i) => mid + (i - (n - 1) / 2) * pitch);

export interface Row { y0: number; y1: number; w: number; panes?: [number, number]; sill?: boolean; depth?: number; skip?: (i: number) => boolean; fill?: Opening['fill']; lit?: boolean }

/** A grid of rectangular windows: every row on every centre. */
export function grid(at: number[], rows: Row[]): HallOpening[] {
  const out: HallOpening[] = [];
  for (const r of rows) at.forEach((s, i) => {
    if (r.skip?.(i)) return;
    out.push({ s0: s - r.w / 2, s1: s + r.w / 2, y0: r.y0, y1: r.y1, panes: r.panes, sill: r.sill, depth: r.depth, fill: r.fill, lit: r.lit });
  });
  return out;
}

export type HallMats = Record<MatKey, THREE.Material>;

const matCache = new WeakMap<object, HallMats>();

/** Kit materials with everything solid on one vertex-coloured material (one draw). */
export function hallMaterials(ctx: LandmarkCtx, pave?: PaveLayout): HallMats {
  let m = matCache.get(ctx.mats);
  if (!m) {
    const k = kitMaterials(ctx);
    m = { ...k, roof: k.stone, stucco: k.stone, frame: k.stone, wood: k.stone, metal: k.stone, copper: k.stone };
    matCache.set(ctx.mats, m);
  }
  if (!pave || !ctx.mats.paving) return m;
  const p = (ctx.mats.paving as THREE.MeshStandardMaterial).clone();
  p.userData = { ...p.userData, pave };
  p.name = 'landmark paving';
  return { ...m, paving: p };
}

/**
 * Builds the three levels of detail and returns them as one LOD object at the building's centre. `near` and
 * `mid` are distances beyond the building's own half-diagonal `size` at which the coarser versions take over.
 */
export function buildLevels(name: string, frame: Frame, size: number, mats: HallMats, make: (k: HallKit) => void, near = 70, mid = 190): THREE.LOD {
  const lod = new THREE.LOD();
  lod.name = name;
  lod.position.set(frame.cx, frame.base, frame.cz);
  for (const d of [0, 1, 2] as Detail[]) {
    const k = new HallKit(frame, d);
    make(k);
    const g = k.build(mats, `${name}-${d}`);
    for (const c of g.children) c.position.set(-frame.cx, -frame.base, -frame.cz);
    g.userData.triangles = k.triangles();
    lod.addLevel(g, d === 0 ? 0 : size + (d === 1 ? near : mid), 0.03);
  }
  lod.userData.triangles = lod.levels[0].object.userData.triangles;
  return lod;
}

/** Colliders in a hall's frame: heights above its base, parts turned like the kit's. */
export class Solids {
  constructor(readonly ctx: LandmarkCtx, readonly k: HallKit) {}
  prism(pts: UV[], y0: number, y1: number, opts: { walkableTop?: boolean; climbable?: boolean } = {}): void {
    const b = this.k.frame.base;
    this.ctx.addCollider({ kind: 'prism', polygon: pts.map(([u, v]) => this.k.W(u, v)), yMin: b + y0, yMax: b + y1, walkableTop: true, ...opts });
  }
  box(u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, opts: Partial<Collider> = {}): void {
    const [x, z] = this.k.W((u0 + u1) / 2, (v0 + v1) / 2), b = this.k.frame.base;
    this.ctx.addCollider({ kind: 'box', center: [x, b + (y0 + y1) / 2, z], half: [Math.abs(u1 - u0) / 2, (y1 - y0) / 2, Math.abs(v1 - v0) / 2], yaw: this.k.yawHere, walkableTop: true, ...opts } as Collider);
  }
  post(u: number, v: number, r: number, y0: number, y1: number): void {
    this.ctx.addCollider({ kind: 'cylinder', center: this.k.W(u, v), radius: r, yMin: this.k.frame.base + y0, yMax: this.k.frame.base + y1 });
  }
  /** Invisible walkable surface from a kit that only holds 'tile' polygons. */
  walk(surface: HallKit, name: string): void {
    const g = surface.build({ tile: new THREE.MeshBasicMaterial({ visible: false }) } as never, name);
    const m = g.children[0] as THREE.Mesh;
    m.removeFromParent();
    m.visible = false;
    this.ctx.addWalkable(m);
  }
}

/** A campus lamp post (fluted black post, glass lantern), its light and its collider. */
export function lampPost(k: HallKit, ctx: LandmarkCtx, u: number, v: number, g: number, light: boolean, h = 4.0): void {
  const c = 0x23272a;
  k.column('metal', u, v, g - 0.2, g + 0.7, 0.2, 0.13, c, 8);
  k.column('metal', u, v, g + 0.7, g + h - 0.35, 0.075, 0.06, c, 6);
  k.lathe('metal', u, g + h - 0.4, v, [[0.07, 0], [0.13, 0.08], [0.15, 0.14], [0, 0.15]], c, 8);
  k.lathe('frame', u, g + h - 0.26, v, [[0.12, 0], [0.2, 0.42], [0, 0.43]], 0xf0dfae, 8);
  k.lathe('metal', u, g + h + 0.16, v, [[0.25, 0], [0.21, 0.06], [0.06, 0.2], [0.03, 0.34], [0, 0.4]], c, 8);
  if (light && k.detail === 0) {
    const [x, z] = k.W(u, v);
    ctx.addLamp(x, k.frame.base + g + h, z, { intensity: 1 });
    ctx.addCollider({ kind: 'cylinder', center: [x, z], radius: 0.16, yMin: k.frame.base + g - 0.2, yMax: k.frame.base + g + h + 0.4 });
  }
}

/** Capitals as strokes in a box 1 high ('A|w': polylines of x,y pairs; 'c' arcs are cx,cy,rx,ry,from,to in degrees). */
type Glyph = [width: number, ...strokes: (number[] | { c: [number, number, number, number, number, number] })[]];
const arc = (cx: number, cy: number, rx: number, ry: number, a: number, b: number) => ({ c: [cx, cy, rx, ry, a, b] as [number, number, number, number, number, number] });
const GLYPHS: Record<string, Glyph> = {
  A: [0.78, [0, 0, 0.39, 1, 0.78, 0], [0.15, 0.36, 0.63, 0.36]],
  B: [0.58, [0.3, 0, 0, 0, 0, 1, 0.28, 1], [0, 0.53, 0.3, 0.53], arc(0.28, 0.765, 0.24, 0.235, -90, 90), arc(0.3, 0.265, 0.28, 0.265, -90, 90)],
  C: [0.78, arc(0.46, 0.5, 0.46, 0.5, 48, 312)],
  D: [0.74, [0.3, 0, 0, 0, 0, 1, 0.3, 1], arc(0.3, 0.5, 0.44, 0.5, -90, 90)],
  E: [0.52, [0.52, 0, 0, 0, 0, 1, 0.5, 1], [0, 0.52, 0.42, 0.52]],
  F: [0.5, [0, 0, 0, 1, 0.5, 1], [0, 0.52, 0.42, 0.52]],
  G: [0.8, arc(0.46, 0.5, 0.46, 0.5, 48, 318), [0.8, 0.17, 0.8, 0.46, 0.54, 0.46]],
  H: [0.7, [0, 0, 0, 1], [0.7, 0, 0.7, 1], [0, 0.52, 0.7, 0.52]],
  I: [0.06, [0.03, 0, 0.03, 1]],
  J: [0.36, [0.36, 1, 0.36, 0.22], arc(0.16, 0.22, 0.2, 0.22, 180, 360)],
  K: [0.64, [0, 0, 0, 1], [0.6, 1, 0, 0.42], [0.2, 0.6, 0.64, 0]],
  L: [0.5, [0, 1, 0, 0, 0.5, 0]],
  M: [0.86, [0, 0, 0.08, 1, 0.43, 0.12, 0.78, 1, 0.86, 0]],
  N: [0.74, [0, 0, 0, 1, 0.74, 0, 0.74, 1]],
  O: [0.94, arc(0.47, 0.5, 0.47, 0.5, 0, 360)],
  P: [0.54, [0, 0, 0, 1, 0.28, 1], [0, 0.48, 0.28, 0.48], arc(0.28, 0.74, 0.26, 0.26, -90, 90)],
  Q: [0.94, arc(0.47, 0.5, 0.47, 0.5, 0, 360), [0.56, 0.26, 0.92, -0.08]],
  R: [0.6, [0, 0, 0, 1, 0.28, 1], [0, 0.5, 0.28, 0.5], arc(0.28, 0.75, 0.26, 0.25, -90, 90), [0.26, 0.5, 0.6, 0]],
  S: [0.54, arc(0.28, 0.75, 0.24, 0.25, 30, 240), arc(0.27, 0.26, 0.27, 0.26, -150, 75)],
  T: [0.66, [0, 1, 0.66, 1], [0.33, 1, 0.33, 0]],
  U: [0.68, [0, 1, 0, 0.32], [0.68, 1, 0.68, 0.32], arc(0.34, 0.32, 0.34, 0.32, 180, 360)],
  V: [0.74, [0, 1, 0.37, 0, 0.74, 1]],
  W: [1.06, [0, 1, 0.27, 0, 0.53, 0.94, 0.79, 0, 1.06, 1]],
  X: [0.68, [0, 0, 0.64, 1], [0.04, 1, 0.68, 0]],
  Y: [0.7, [0, 1, 0.35, 0.48, 0.7, 1], [0.35, 0.48, 0.35, 0]],
  Z: [0.64, [0.02, 1, 0.62, 1, 0, 0, 0.64, 0]],
  '.': [0.06, [0.03, 0, 0.03, 0.08]],
  '-': [0.3, [0, 0.42, 0.3, 0.42]],
  '&': [0.7, arc(0.3, 0.78, 0.18, 0.2, 0, 360), arc(0.28, 0.28, 0.28, 0.28, 60, 330), [0.2, 0.62, 0.7, 0]],
};

/** Width of a text set by `lettering`, in letter heights. */
export const letteringWidth = (text: string): number => [...text].reduce((t, ch) => t + (GLYPHS[ch]?.[0] ?? 0.5) + 0.24, -0.24);

/** Plain-text lettering on a wall (a building's name), centred at s, cap height h. */
export function lettering(k: HallKit, w: WallRef, sc: number, y: number, text: string, h: number, color: number, out = 0.02, weight = 0.12, arcStep = 30): void {
  const gap = 0.24, space = 0.5;
  let total = -gap;
  for (const ch of text) total += (GLYPHS[ch]?.[0] ?? space) + gap;
  if (k.detail > 0) {
    if (k.detail === 1) k.panel('stone', w, sc - (total * h) / 2, sc + (total * h) / 2, y + h * 0.35, y + h * 0.65, out * 0.5, color);
    return;
  }
  const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz * out, nz = dx * out, t = (h * weight) / 2;
  const P = (s: number, yy: number): V3 => [px + dx * s + nx, yy, pz + dz * s + nz];
  const stroke = (s0: number, y0: number, s1: number, y1: number) => {
    const L = Math.hypot(s1 - s0, y1 - y0) || 1, ax = (s1 - s0) / L, ay = (y1 - y0) / L, e = t * 0.7;
    const a = s0 - ax * e, b = y0 - ay * e, c = s1 + ax * e, d = y1 + ay * e;
    k.quad('stone', P(a + ay * t, b - ax * t), P(c + ay * t, d - ax * t), P(c - ay * t, d + ax * t), P(a - ay * t, b + ax * t), color);
  };
  let s = sc - (total * h) / 2;
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (!g) { s += (space + gap) * h; continue; }
    for (const st of g.slice(1) as Exclude<Glyph[number], number>[]) {
      if (Array.isArray(st)) for (let i = 0; i + 3 < st.length; i += 2) stroke(s + st[i] * h, y + st[i + 1] * h, s + st[i + 2] * h, y + st[i + 3] * h);
      else {
        const [cx, cy, rx, ry, a0, a1] = st.c, n = Math.max(3, Math.round(Math.abs(a1 - a0) / arcStep));
        for (let i = 0; i < n; i++) {
          const p = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180, q = ((a0 + ((a1 - a0) * (i + 1)) / n) * Math.PI) / 180;
          stroke(s + (cx + Math.cos(p) * rx) * h, y + (cy + Math.sin(p) * ry) * h, s + (cx + Math.cos(q) * rx) * h, y + (cy + Math.sin(q) * ry) * h);
        }
      }
    }
    s += (g[0] + gap) * h;
  }
}

export { clipVertical };
