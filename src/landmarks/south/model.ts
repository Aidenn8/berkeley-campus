/**
 * Geometry helpers shared by the landmarks around Upper and Lower Sproul. Everything is written in the plan frame
 * of sproul-hall/frame.ts (u east along the buildings, v south, y metres above sea level): the whole group of
 * buildings is square to it. Model is the house Kit plus cheap direct quads; Wall is a vertical face seen from
 * outside, with s running left to right, so openings, glazing, letters and railings are written as on an elevation.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit } from '../sproul-hall/kit';
import { TH, frameMatrix, wx, wz } from '../sproul-hall/frame';
import type { Collider } from '../../engine/types';
import type { LandmarkCtx } from '../types';

export type P3 = [number, number, number];
export type UV = [number, number];
export type Tint = number | THREE.Color;

const tc = new THREE.Color();

interface Raw { p: number[]; n: number[]; c: number[] }

export class Model extends Kit {
  private raw = new Map<string, Raw>();

  constructor() { super(frameMatrix()); }

  /** Triangle, counter-clockwise from the front. */
  tri(key: string, a: P3, b: P3, c: P3, tint: Tint): void {
    let r = this.raw.get(key);
    if (!r) { r = { p: [], n: [], c: [] }; this.raw.set(key, r); }
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    if (tint instanceof THREE.Color) tc.copy(tint); else tc.set(tint);
    r.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) { r.n.push(nx, ny, nz); r.c.push(tc.r, tc.g, tc.b); }
    this.tris++;
  }

  quad(key: string, a: P3, b: P3, c: P3, d: P3, tint: Tint): void {
    this.tri(key, a, b, c, tint);
    this.tri(key, a, c, d, tint);
  }

  /** Both sides (thin sheets seen from either side). */
  sheet(key: string, a: P3, b: P3, c: P3, d: P3, tint: Tint): void {
    this.quad(key, a, b, c, d, tint);
    this.quad(key, d, c, b, a, tint);
  }

  /** Axis-aligned block without the faces named in skip (b bottom, t top, w e n s sides). Bottom is skipped by default. */
  block(key: string, u0: number, y0: number, v0: number, u1: number, y1: number, v1: number, tint: Tint, skip = 'b'): void {
    if (u1 < u0) [u0, u1] = [u1, u0];
    if (v1 < v0) [v0, v1] = [v1, v0];
    if (y1 < y0) [y0, y1] = [y1, y0];
    const q = (a: P3, b: P3, c: P3, d: P3) => this.quad(key, a, b, c, d, tint);
    if (!skip.includes('t')) q([u0, y1, v1], [u1, y1, v1], [u1, y1, v0], [u0, y1, v0]);
    if (!skip.includes('b')) q([u0, y0, v0], [u1, y0, v0], [u1, y0, v1], [u0, y0, v1]);
    if (!skip.includes('s')) q([u0, y0, v1], [u1, y0, v1], [u1, y1, v1], [u0, y1, v1]);
    if (!skip.includes('n')) q([u1, y0, v0], [u0, y0, v0], [u0, y1, v0], [u1, y1, v0]);
    if (!skip.includes('e')) q([u1, y0, v1], [u1, y0, v0], [u1, y1, v0], [u1, y1, v1]);
    if (!skip.includes('w')) q([u0, y0, v0], [u0, y0, v1], [u0, y1, v1], [u0, y1, v0]);
  }

  /** Vertical prism over a plan polygon (either winding), with a flat top and optionally a soffit. */
  slab(key: string, poly: UV[], y0: number, y1: number, tint: Tint, o: { top?: Tint | null; bottom?: Tint | null; topKey?: string; sides?: boolean } = {}): void {
    const area = poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
    const pts = area < 0 ? poly : [...poly].reverse(); // counter-clockwise seen from above (v points down the page)
    if (o.sides !== false) pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; this.quad(key, [p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], tint); });
    const idx = THREE.ShapeUtils.triangulateShape(pts.map(([x, y]) => new THREE.Vector2(x, y)), []);
    const face = (y: number, up: boolean, t: Tint, k: string) => {
      for (const [i, j, l] of idx) {
        const [a, b, c] = [pts[i], pts[j], pts[l]];
        const s = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); // > 0: clockwise from above
        const abc: [P3, P3, P3] = [[a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]]];
        if ((s < 0) === up) this.tri(k, abc[0], abc[1], abc[2], t); else this.tri(k, abc[0], abc[2], abc[1], t);
      }
    };
    if (o.top !== null) face(y1, true, o.top ?? tint, o.topKey ?? key);
    if (o.bottom !== undefined && o.bottom !== null) face(y0, false, o.bottom, key);
  }

  /** A straight member between two points with a w x t section (no end caps). */
  beam(key: string, a: P3, b: P3, w: number, t: number, tint: Tint): void {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
    if (d.lengthSq() < 1e-8) return;
    d.normalize();
    const side = Math.abs(d.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(-d.z, 0, d.x).normalize();
    const up = new THREE.Vector3().crossVectors(side, d).normalize();
    side.multiplyScalar(w / 2); up.multiplyScalar(t / 2);
    const c = (P: THREE.Vector3, i: number, j: number): P3 => [P.x + side.x * i + up.x * j, P.y + side.y * i + up.y * j, P.z + side.z * i + up.z * j];
    const ring: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) {
      const [a1, b1] = ring[i], [a2, b2] = ring[(i + 1) % 4];
      const p = c(A, a1, b1), q = c(A, a2, b2), r = c(B, a2, b2), s = c(B, a1, b1);
      // outward: away from the axis
      const mid = [(p[0] + r[0]) / 2 - (A.x + B.x) / 2, (p[1] + r[1]) / 2 - (A.y + B.y) / 2, (p[2] + r[2]) / 2 - (A.z + B.z) / 2];
      const n = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).cross(new THREE.Vector3(r[0] - p[0], r[1] - p[1], r[2] - p[2]));
      if (n.x * mid[0] + n.y * mid[1] + n.z * mid[2] > 0) this.quad(key, p, q, r, s, tint); else this.quad(key, s, r, q, p, tint);
    }
  }

  /** Round post or drum (smooth-shaded), open at the bottom. */
  post(key: string, u: number, v: number, y0: number, y1: number, r: number, seg: number, tint: Tint, r1 = r): void {
    this.cyl(key, u, v, y0, y1, r, r1, seg, tint);
  }

  override meshes(mats: Record<string, THREE.Material>): THREE.Mesh[] {
    for (const [key, r] of this.raw) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(r.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(r.n, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(r.c, 3));
      g.applyMatrix4(frameMatrix());
      const list = this.parts.get(key);
      if (list) list.push(g); else this.parts.set(key, [g]);
    }
    this.raw.clear();
    return super.meshes(mats);
  }
}

/** A vertical face from plan point a to b, walking counter-clockwise round the building (so outside is on the left hand of the plan, and s runs left to right seen from outside). */
export class Wall {
  readonly len: number;
  readonly d: UV;
  readonly n: UV;
  constructor(readonly a: UV, readonly b: UV) {
    this.len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    this.d = [(b[0] - a[0]) / this.len, (b[1] - a[1]) / this.len];
    this.n = [-this.d[1], this.d[0]];
  }
  /** Point at s along, y up, o out from the face. */
  P(s: number, y: number, o = 0): P3 { return [this.a[0] + this.d[0] * s + this.n[0] * o, y, this.a[1] + this.d[1] * s + this.n[1] * o]; }
  uv(s: number, o = 0): UV { return [this.a[0] + this.d[0] * s + this.n[0] * o, this.a[1] + this.d[1] * s + this.n[1] * o]; }

  rect(m: Model, key: string, s0: number, s1: number, y0: number, y1: number, o: number, t: Tint): void {
    if (s1 - s0 < 1e-4 || y1 - y0 < 1e-4) return;
    m.quad(key, this.P(s0, y0, o), this.P(s1, y0, o), this.P(s1, y1, o), this.P(s0, y1, o), t);
  }
  /** Box standing on the face from o0 to o1 out; faces: f front, l r sides, t top, b bottom. */
  box(m: Model, key: string, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, t: Tint, faces = 'flrtb'): void {
    if (s1 - s0 < 1e-4 || y1 - y0 < 1e-4) return;
    const P = (s: number, y: number, o: number) => this.P(s, y, o);
    if (faces.includes('f')) m.quad(key, P(s0, y0, o1), P(s1, y0, o1), P(s1, y1, o1), P(s0, y1, o1), t);
    if (faces.includes('k')) m.quad(key, P(s1, y0, o0), P(s0, y0, o0), P(s0, y1, o0), P(s1, y1, o0), t);
    if (faces.includes('l')) m.quad(key, P(s0, y0, o0), P(s0, y0, o1), P(s0, y1, o1), P(s0, y1, o0), t);
    if (faces.includes('r')) m.quad(key, P(s1, y0, o1), P(s1, y0, o0), P(s1, y1, o0), P(s1, y1, o1), t);
    if (faces.includes('t')) m.quad(key, P(s0, y1, o1), P(s1, y1, o1), P(s1, y1, o0), P(s0, y1, o0), t);
    if (faces.includes('b')) m.quad(key, P(s0, y0, o0), P(s1, y0, o0), P(s1, y0, o1), P(s0, y0, o1), t);
  }

  /** Wall surface with rectangular openings; every opening gets its reveal. Rows must not overlap in height. */
  punched(m: Model, key: string, s0: number, s1: number, y0: number, y1: number, rows: { y0: number; y1: number; at: [number, number][] }[], depth: number, t: Tint, reveal: Tint, o = 0): void {
    const rs = rows.filter((r) => r.at.length).sort((a, b) => a.y0 - b.y0);
    let y = y0;
    for (const r of rs) {
      this.rect(m, key, s0, s1, y, r.y0, o, t);
      const at = [...r.at].sort((a, b) => a[0] - b[0]);
      let s = s0;
      for (const [a, b] of at) {
        this.rect(m, key, s, a, r.y0, r.y1, o, t);
        m.quad(key, this.P(a, r.y0, o), this.P(a, r.y0, o - depth), this.P(a, r.y1, o - depth), this.P(a, r.y1, o), reveal);
        m.quad(key, this.P(b, r.y0, o - depth), this.P(b, r.y0, o), this.P(b, r.y1, o), this.P(b, r.y1, o - depth), reveal);
        m.quad(key, this.P(a, r.y0, o), this.P(b, r.y0, o), this.P(b, r.y0, o - depth), this.P(a, r.y0, o - depth), t);
        m.quad(key, this.P(a, r.y1, o - depth), this.P(b, r.y1, o - depth), this.P(b, r.y1, o), this.P(a, r.y1, o), reveal);
        s = b;
      }
      this.rect(m, key, s, s1, r.y0, r.y1, o, t);
      y = r.y1;
    }
    this.rect(m, key, s0, s1, y, y1, o, t);
  }

  /** Sheet of glass with bars: vertical lines at cols (count or positions), horizontal ones at ys. */
  glazing(core: Model, fine: Model, s0: number, s1: number, y0: number, y1: number, g: { o?: number; cols?: number | number[]; ys?: number[]; bar?: number; out?: number; tint?: Tint; glass?: string; key?: string; frame?: boolean }): void {
    const o = g.o ?? 0, w = (g.bar ?? 0.06) / 2, out = g.out ?? 0.05, t = g.tint ?? 0x8a8f93, key = g.key ?? 'paint';
    this.rect(core, g.glass ?? 'glass', s0, s1, y0, y1, o, 0xffffff);
    const cols = typeof g.cols === 'number' ? Array.from({ length: g.cols - 1 }, (_, i) => s0 + ((s1 - s0) * (i + 1)) / (g.cols as number)) : g.cols ?? [];
    for (const s of cols) this.box(fine, key, s - w, s + w, y0, y1, o, o + out, t, 'flr');
    for (const y of g.ys ?? []) this.box(fine, key, s0, s1, y - w, y + w, o, o + out * 0.9, t, 'ftb');
    if (g.frame !== false) {
      this.box(fine, key, s0, s0 + w * 1.6, y0, y1, o, o + out, t, 'fr'); this.box(fine, key, s1 - w * 1.6, s1, y0, y1, o, o + out, t, 'fl');
      this.box(fine, key, s0, s1, y0, y0 + w * 1.6, o, o + out, t, 'ft'); this.box(fine, key, s0, s1, y1 - w * 1.6, y1, o, o + out, t, 'fb');
    }
  }
}

/** Closed ring of walls round a polygon (either winding). */
export function walls(poly: UV[]): Wall[] {
  const area = poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
  const pts = area < 0 ? poly : [...poly].reverse();
  return pts.map((p, i) => new Wall(p, pts[(i + 1) % pts.length]));
}

// ---- colliders -----------------------------------------------------------------------------------------------

export class Solids {
  list: Collider[] = [];
  walkables: THREE.Mesh[] = [];
  box(u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, walkableTop = true): void {
    const u = (u0 + u1) / 2, v = (v0 + v1) / 2;
    this.list.push({ kind: 'box', center: [wx(u, v), (y0 + y1) / 2, wz(u, v)], half: [Math.abs(u1 - u0) / 2, Math.abs(y1 - y0) / 2, Math.abs(v1 - v0) / 2], yaw: TH, walkableTop });
  }
  poly(pts: UV[], y0: number, y1: number, walkableTop = false): void {
    const area = pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
    const p = area < 0 ? pts : [...pts].reverse();
    this.list.push({ kind: 'prism', polygon: p.map(([u, v]) => [wx(u, v), wz(u, v)] as [number, number]), yMin: y0, yMax: y1, walkableTop });
  }
  round(u: number, v: number, r: number, y0: number, y1: number): void {
    this.list.push({ kind: 'cylinder', center: [wx(u, v), wz(u, v)], radius: r, yMin: y0, yMax: y1 });
  }
  /** Sloping surface to walk on (a quad a b c d, any height at each corner). */
  ramp(a: P3, b: P3, c: P3, d: P3, name: string): void {
    const g = new THREE.BufferGeometry();
    const tris = [a, b, c, a, c, d], up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0;
    g.setAttribute('position', new THREE.Float32BufferAttribute((up ? tris : [a, c, b, a, d, c]).flat(), 3));
    g.computeVertexNormals();
    g.applyMatrix4(frameMatrix());
    const m = new THREE.Mesh(g);
    m.name = name;
    this.walkables.push(m);
  }
  /** Uneven surface to walk on: height y(u, v) sampled on a grid. */
  field(y: (u: number, v: number) => number, u0: number, u1: number, v0: number, v1: number, nu: number, nv: number, name: string): void {
    const pos: number[] = [], at = (i: number, j: number): P3 => { const u = u0 + ((u1 - u0) * i) / nu, v = v0 + ((v1 - v0) * j) / nv; return [u, y(u, v), v]; };
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j + 1), d = at(i + 1, j); pos.push(...a, ...b, ...c, ...a, ...c, ...d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    g.applyMatrix4(frameMatrix());
    const m = new THREE.Mesh(g);
    m.name = name;
    this.walkables.push(m);
  }
  register(ctx: LandmarkCtx): void {
    for (const c of this.list) ctx.addCollider(c);
    for (const w of this.walkables) ctx.addWalkable(w);
  }
}

// ---- assembling ------------------------------------------------------------------------------------------------

/** Materials that throw shadows; paving, glass and lamp globes have something solid behind or above them. */
const CASTS = new Set(['paint', 'metal', 'brick', 'stone', 'roof', 'leaf']);

/**
 * Group with two levels of detail: near by, core and fine geometry merged by material; beyond range the core alone.
 * Parts that only the core has share one geometry between the levels.
 */
export function assemble(name: string, core: Model, fine: Model, mats: Record<string, THREE.Material>, centre: UV, y: number, range: number): THREE.Group {
  const group = new THREE.Group(), lod = new THREE.LOD(), far = new THREE.Group(), near = new THREE.Group();
  group.name = name; lod.name = `${name}-lod`; far.name = `${name}-core`; near.name = `${name}-near`;
  const put = (g: THREE.Group, key: string, geo: THREE.BufferGeometry) => { const m = new THREE.Mesh(geo, mats[key]); m.name = key; if (!CASTS.has(key)) { m.castShadow = false; m.userData.castShadow = false; } g.add(m); };
  const cores = core.meshes(mats), fines = new Map(fine.meshes(mats).map((m) => [m.name, m.geometry]));
  for (const m of cores) {
    const extra = fines.get(m.name);
    fines.delete(m.name);
    put(far, m.name, m.geometry);
    const both = extra ? mergeGeometries([m.geometry, extra], false) : m.geometry;
    if (!both) throw new Error(`merge failed for ${name} ${m.name}`);
    put(near, m.name, both);
  }
  for (const [key, geo] of fines) put(near, key, geo);
  lod.position.set(wx(...centre), y, wz(...centre));
  for (const g of [near, far]) g.position.copy(lod.position).negate();
  lod.addLevel(near, 0);
  lod.addLevel(far, range, 0.04);
  group.add(lod);
  group.userData.tris = core.tris + fine.tris;
  return group;
}

/** The materials these landmarks share, coloured by vertex colour. */
export function southMats(ctx: LandmarkCtx): Record<string, THREE.Material> {
  const tinted = (m: THREE.Material, o: { rough?: number; metal?: number } = {}) => {
    const c = (m as THREE.MeshStandardMaterial).clone();
    c.color.set(0xffffff);
    c.vertexColors = true;
    if (o.rough !== undefined) c.roughness = o.rough;
    if (o.metal !== undefined) c.metalness = o.metal;
    return c;
  };
  const paving = (ctx.mats.paving as THREE.MeshStandardMaterial | undefined)?.clone()
    ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  paving.userData.pave = { bearing: TH, slab: 0.9 };
  return {
    paint: tinted(ctx.mats.concrete, { rough: 0.85 }),
    metal: tinted(ctx.mats.metalDark, { rough: 0.5, metal: 0.35 }),
    brick: tinted(ctx.mats.brick),
    leaf: tinted(ctx.mats.grass),
    glass: ctx.mats.glass,
    paving,
  };
}

/** A copy of a shared material in another colour that keeps following its night glow. */
export function follow(src: THREE.Material, color: number, glow = 1, emissive?: number): { mat: THREE.MeshStandardMaterial; bind(m: THREE.Object3D): void } {
  const s = src as THREE.MeshStandardMaterial, mat = s.clone();
  mat.color.set(color);
  if (emissive !== undefined) mat.emissive.set(emissive);
  mat.emissiveIntensity = 0;
  return {
    mat,
    bind: (root) => root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material === mat) m.onBeforeRender = () => { mat.emissiveIntensity = s.emissiveIntensity * glow; };
    }),
  };
}

/** Window glass of rooms that are in use in the evening: every pane glows, not a share of them. */
export function warmGlass(ctx: LandmarkCtx, color = 0x27313b, glow = 0.7, emissive?: number): { mat: THREE.MeshStandardMaterial; bind(m: THREE.Object3D): void } {
  const f = follow(ctx.mats.glass, color, glow, emissive), base = f.mat.onBeforeCompile;
  f.mat.onBeforeCompile = function (this: THREE.Material, shader, renderer) {
    base.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('totalEmissiveRadiance *= lmGlass;', 'totalEmissiveRadiance *= (0.5 + 0.35 * lmGlass) * (0.45 + 1.0 * wFbm3(vLmPos.xz * 0.45 + vLmPos.y * vec2(0.9, -0.7)));');
  };
  f.mat.customProgramCacheKey = () => 'lm4-glass-warm2';
  return f;
}
