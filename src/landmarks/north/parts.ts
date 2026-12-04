/**
 * Parts shared by the buildings on the north and west edges of campus, on top of the halls kit:
 * - `envelope`: pitched roofs written as wings (a convex plan and the planes over it). The visible upper surface is
 *   worked out by clipping, so wings may overlap freely and valleys, hips and dormers come out where they meet;
 * - `layRoof`: that surface laid in shingle courses, standing seams or flat, with fascia and soffit on its free edges;
 * - `Face`: one elevation as stacked bands (base, middle, attic) with windows, trim round groups of windows, and the
 *   joints of boards, blocks or panels drawn between them.
 * No index.ts here: the registry must not take this folder for a landmark.
 */
import * as THREE from 'three';
import { freeSpans } from '../wheeler-hall/kit';
import { ashlar } from '../halls/classic';
import { HallKit, Solids, hash, type HallOpening, type MatKey, type UV, type V3, type WallRef } from '../halls/kit';

export const tint = (c: number, f: number): number => new THREE.Color(c).multiplyScalar(f).getHex();

/** Roof plane: height = c + a u + b v. */
export interface Plane { a: number; b: number; c: number }
/** Plane at height y over the point (u, v), rising by `s` per metre towards the direction (du, dv). */
export function plane(u: number, v: number, y: number, du: number, dv: number, s: number): Plane {
  const l = Math.hypot(du, dv) || 1, a = (du / l) * s, b = (dv / l) * s;
  return { a, b, c: y - a * u - b * v };
}
/** Planes of a hip or gable roof named by the side their eave is on: `pN(v, y, s)` has its eave on the line v. */
export const pN = (v: number, y: number, s: number) => plane(0, v, y, 0, 1, s);
export const pS = (v: number, y: number, s: number) => plane(0, v, y, 0, -1, s);
export const pW = (u: number, y: number, s: number) => plane(u, 0, y, 1, 0, s);
export const pE = (u: number, y: number, s: number) => plane(u, 0, y, -1, 0, s);
export const flat = (y: number): Plane => ({ a: 0, b: 0, c: y });
export const at = (p: Plane, u: number, v: number): number => p.c + p.a * u + p.b * v;

export interface Wing { poly: UV[]; planes: Plane[]; color?: number }
export const rect = (u0: number, u1: number, v0: number, v1: number): UV[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
export const heightOn = (w: Wing, u: number, v: number): number => Math.min(...w.planes.map((p) => at(p, u, v)));

/** Half-plane f(u, v) = a u + b v + c >= 0. */
type Half = [a: number, b: number, c: number];
const EPS = 1e-4;
export function clip(poly: UV[], h: Half): UV[] {
  const out: UV[] = [], f = (p: UV) => h[0] * p[0] + h[1] * p[1] + h[2];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], a = f(p), b = f(q);
    if (a >= -EPS) out.push(p);
    if ((a > EPS && b < -EPS) || (a < -EPS && b > EPS)) { const t = a / (a - b); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}
const area = (p: UV[]): number => { let s = 0; for (let i = 0; i < p.length; i++) { const [a, b] = p[i], [c, d] = p[(i + 1) % p.length]; s += a * d - c * b; } return s / 2; };
/** Inward half-planes of a convex polygon of either winding. */
function halves(poly: UV[]): Half[] {
  const s = area(poly) >= 0 ? 1 : -1;
  return poly.map((p, i) => { const q = poly[(i + 1) % poly.length], dx = q[0] - p[0], dy = q[1] - p[1]; return [-dy * s, dx * s, (dy * p[0] - dx * p[1]) * s] as Half; });
}

export interface RoofFace { poly: UV[]; plane: Plane; wing: number; color?: number }

/** Upper surface of overlapping wings as convex pieces, each on one plane. */
export function envelope(wings: Wing[]): RoofFace[] {
  const out: RoofFace[] = [];
  wings.forEach((w, i) => w.planes.forEach((p, j) => {
    let face = w.poly;
    w.planes.forEach((q, m) => { if (m !== j) face = clip(face, [q.a - p.a, q.b - p.b, q.c - p.c + (m < j ? -1e-5 : 1e-5)]); });
    if (face.length < 3 || Math.abs(area(face)) < 0.02) return;
    let parts = [face];
    wings.forEach((o, n) => {
      if (n === i) return;
      // where the other wing's roof is above this plane (ties go to the earlier wing)
      const tie = n < i ? 0.004 : -0.004;
      const cut: Half[] = [...halves(o.poly), ...o.planes.map((q) => [q.a - p.a, q.b - p.b, q.c - p.c + tie] as Half)];
      const next: UV[][] = [];
      for (let part of parts) {
        for (const h of cut) {
          const outside = clip(part, [-h[0], -h[1], -h[2]]);
          if (outside.length > 2 && Math.abs(area(outside)) > 0.02) next.push(outside);
          part = clip(part, h);
          if (part.length < 3 || Math.abs(area(part)) < 0.02) break;
        }
      }
      parts = next;
    });
    for (const poly of parts) out.push({ poly, plane: p, wing: i, color: w.color });
  }));
  return out;
}

export interface RoofStyle {
  color: number;
  /** shingle: courses across the slope; seam: metal with standing ribs up it; flat: plain. */
  lay?: 'shingle' | 'seam' | 'flat';
  /** Height of a course, or distance of the ribs (m). */
  pitch?: number;
  /** Depth of the edge board (0 = none), its colour, and the colour of the underside. */
  fascia?: number; fasciaColor?: number; soffitColor?: number;
  mat?: MatKey;
}

/** One sloping convex piece given in plan, laid in courses or seams. */
export function pitched(k: HallKit, poly: UV[], p: Plane, o: RoofStyle): void {
  const m = o.mat ?? 'stone', P = ([u, v]: UV, up = 0): V3 => [u, at(p, u, v) + up, v];
  const s = Math.hypot(p.a, p.b), lay = s < 0.02 ? 'flat' : (o.lay ?? 'shingle');
  if (k.detail === 2 || lay === 'flat') { k.upPoly(m, poly.map((q) => P(q)), o.color); return; }
  const gu = p.a / s, gv = p.b / s;
  const r = (q: UV) => q[0] * gu + q[1] * gv, t = (q: UV) => -q[0] * gv + q[1] * gu;
  if (lay === 'seam') {
    k.upPoly(m, poly.map((q) => P(q)), o.color);
    if (k.detail > 0) return;
    const ts = poly.map(t), pit = o.pitch ?? 0.6, hw = 0.03;
    for (let x = Math.ceil(Math.min(...ts) / pit) * pit; x < Math.max(...ts); x += pit) {
      const c = clip(clip(poly, [-gv, gu, -(x - hw)]), [gv, -gu, x + hw]);
      if (c.length > 2) k.upPoly(m, c.map((q) => P(q, 0.05)), o.color, 0.8);
    }
    return;
  }
  const step = ((o.pitch ?? 0.42) * (k.detail === 0 ? 1 : 5)) / Math.hypot(1, s), rs = poly.map(r);
  for (let i = Math.floor(Math.min(...rs) / step); i * step < Math.max(...rs); i++) {
    const strip = clip(clip(poly, [gu, gv, -i * step]), [-gu, -gv, (i + 1) * step]);
    if (strip.length < 3) continue;
    if (k.detail > 0) { k.upPoly(m, strip.map((q) => P(q)), o.color, 0.93 + 0.12 * hash(i, p.a, p.b)); continue; }
    const ts = strip.map(t), a = Math.min(...ts), b = Math.max(...ts), run = 8;
    for (let j = Math.floor(a / run - hash(i, 3)), off = hash(i, 3) * run; j * run + off < b; j++) {
      const piece = clip(clip(strip, [-gv, gu, -(j * run + off)]), [gv, -gu, (j + 1) * run + off]);
      if (piece.length > 2) k.upPoly(m, piece.map((q) => P(q)), o.color, 0.88 + 0.2 * hash(i, j, p.a * 9, p.b * 7));
    }
    // shadow line at the foot of the course
    const foot = clip(strip, [-gu, -gv, i * step + 0.045]);
    if (foot.length > 2) k.upPoly(m, foot.map((q) => P(q, 0.012)), o.color, 0.62);
  }
}

/** Lays an envelope: every face, plus fascia and soffit along the edges that lie on a wing's outline. */
export function layRoof(k: HallKit, wings: Wing[], faces: RoofFace[], o: RoofStyle): void {
  const fd = o.fascia ?? 0.28, fc = o.fasciaColor ?? tint(o.color, 0.6), sc = o.soffitColor ?? tint(o.color, 0.8);
  for (const f of faces) {
    pitched(k, f.poly, f.plane, { ...o, color: f.color ?? o.color });
    if (fd <= 0) continue;
    if (k.detail < 2) { // seen from below past the walls
      const u = f.poly.map(([a, b]) => [a, at(f.plane, a, b) - fd, b] as V3);
      k.poly('stone', area(f.poly) >= 0 ? u : u.reverse(), sc, 0.8);
    }
    const w = wings[f.wing], sgn = area(f.poly) >= 0 ? 1 : -1;
    for (const h of halves(w.poly)) {
      const l = Math.hypot(h[0], h[1]);
      for (let i = 0; i < f.poly.length; i++) {
        const p = f.poly[i], q = f.poly[(i + 1) % f.poly.length];
        const on = (x: UV) => Math.abs(h[0] * x[0] + h[1] * x[1] + h[2]) / l < 0.01;
        if (!on(p) || !on(q) || Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.15) continue;
        const [a, b] = sgn > 0 ? [q, p] : [p, q]; // so that the board faces outwards
        // hidden against a higher neighbour
        const mid: UV = [(a[0] + b[0]) / 2 - (h[0] / l) * 0.2, (a[1] + b[1]) / 2 - (h[1] / l) * 0.2], my = at(f.plane, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        if (wings.some((x, n) => n !== f.wing && halves(x.poly).every((g) => (g[0] * mid[0] + g[1] * mid[1] + g[2]) / Math.hypot(g[0], g[1]) > -0.01) && heightOn(x, mid[0], mid[1]) > my - 0.05)) continue;
        const A = at(f.plane, a[0], a[1]), B = at(f.plane, b[0], b[1]);
        k.quad('stone', [a[0], A - fd, a[1]], [b[0], B - fd, b[1]], [b[0], B + 0.02, b[1]], [a[0], A + 0.02, a[1]], fc);
      }
    }
  }
}

/** Surface to stand on and solid walls under it. */
export function roofSolids(s: Solids, walk: HallKit, wings: Wing[], faces: RoofFace[], y0: number, inset = 0.7): void {
  for (const f of faces) walk.upPoly('tile', f.poly.map(([u, v]) => [u, at(f.plane, u, v), v] as V3), 0);
  for (const w of wings) {
    const c: UV = [w.poly.reduce((a, p) => a + p[0], 0) / w.poly.length, w.poly.reduce((a, p) => a + p[1], 0) / w.poly.length];
    const poly = w.poly.map(([u, v]) => { const d = Math.hypot(u - c[0], v - c[1]) || 1, f = Math.max(0, 1 - (inset * 1.3) / d); return [c[0] + (u - c[0]) * f, c[1] + (v - c[1]) * f] as UV; });
    s.prism(poly, y0, Math.min(...poly.map(([u, v]) => heightOn(w, u, v))) - 0.1);
  }
}

export interface Joints { pitch: number; dir?: 'h' | 'v'; dark?: number; w?: number; /** Length of blocks: staggered joints. */ block?: number }
export interface Band { y0: number; y1: number; color: number; joints?: Joints; depth?: number; mat?: MatKey }
export interface FaceOpts { frame?: number; trim?: number; blinds?: number; blindColor?: number; depth?: number; /** Ground at s along the wall (local height): nothing opens below it. */ ground?: (s: number) => number; shade?: number }
export interface GroupOpts { panes?: [number, number]; t?: number; trim?: number; depth?: number; lit?: boolean; fill?: HallOpening['fill']; doorColor?: number; sill?: number; below?: number; out?: number; arch?: boolean }

export class Face {
  readonly ops: HallOpening[] = [];
  private after: (() => void)[] = [];
  constructor(readonly k: HallKit, readonly w: WallRef, readonly len: number, readonly bands: Band[], readonly o: FaceOpts = {}) {}

  open(op: HallOpening): boolean {
    const g = this.o.ground?.((op.s0 + op.s1) / 2) ?? -1e9;
    const top = this.bands[this.bands.length - 1].y1;
    if (op.s0 < 0.05 || op.s1 > this.len - 0.05 || op.y1 > top - 0.02 || op.y1 < g + 0.9) return false;
    const y0 = Math.max(op.y0, g + (op.fill === 'door' ? 0.03 : 0.3));
    this.ops.push({ ...op, y0 });
    return true;
  }

  /** n windows side by side with trim boards round and between them; `below` adds a panel of the trim down to that height. */
  group(sc: number, n: number, w: number, gap: number, y0: number, y1: number, g: GroupOpts = {}): void {
    const t = g.t ?? 0.22, W = n * w + (n - 1) * gap, a = sc - W / 2, k = this.k, c = g.trim ?? this.o.trim ?? 0x4d5359, out = g.out ?? 0.05;
    // from afar a group is one opening
    if (k.detail === 2 && n > 1 && !g.arch) { this.open({ s0: a, s1: a + W, y0, y1, depth: g.depth, lit: g.lit, fill: g.fill, doorColor: g.doorColor }); return; }
    let any = false;
    for (let i = 0; i < n; i++) any = this.open({ s0: a + i * (w + gap), s1: a + i * (w + gap) + w, y0, y1, panes: g.panes, depth: g.depth, lit: g.lit, fill: g.fill, doorColor: g.doorColor, arch: g.arch }) || any;
    if (!any || t <= 0 || k.detail === 2) return;
    const yb = g.below ?? y0;
    this.after.push(() => {
      const s0 = a - t, s1 = a + W + t;
      k.panel('stone', this.w, s0, s1, y1, y1 + t, out, c);
      k.panel('stone', this.w, s0, s1, yb - t, y0, out, c);
      k.panel('stone', this.w, s0, a, y0, y1, out, c);
      k.panel('stone', this.w, a + W, s1, y0, y1, out, c);
      if (k.detail === 0) for (let i = 1; i < n; i++) k.panel('stone', this.w, a + i * (w + gap) - gap, a + i * (w + gap), y0, y1, out, c);
      if (g.sill !== undefined) k.wbox('stone', this.w, a - 0.08, a + W + 0.08, y0 - 0.12, y0, 0, out + 0.1, g.sill, 'k');
      if (g.below !== undefined && k.detail === 0) for (let i = 0; i < n; i++) { const s = a + i * (w + gap); k.panel('stone', this.w, s + 0.1, s + w - 0.1, yb, y0 - 0.2, out + 0.01, c, 0.86); }
    });
  }

  /** Anything to draw on the finished wall. */
  then(fn: (w: WallRef) => void): void { this.after.push(() => fn(this.w)); }

  done(): void {
    const { k, w, len } = this;
    for (const b of this.bands) {
      const ops = this.ops.filter((o) => o.y1 > b.y0 + 0.02 && o.y0 < b.y1 - 0.02).map((o) => ({ ...o, y0: Math.max(o.y0, b.y0 + 0.001), y1: Math.min(o.y1, b.y1 - 0.001) }));
      const depth = b.depth ?? this.o.depth ?? 0.22;
      k.wall(w, len, b.y0, b.y1, ops, { color: b.color, depth, mat: b.mat, frameColor: this.o.frame ?? 0x3d7d74, blinds: this.o.blinds ?? 0.25, blindColor: this.o.blindColor, groundShade: this.o.shade ?? 1 });
      if (b.joints && k.detail === 0) joints(k, w, 0, len, b.y0, b.y1, ops, b.joints, b.color);
    }
    for (const f of this.after) f();
  }
}

/** Joints between boards, blocks or panels on a wall, cut round the openings (near only). */
export function joints(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number, ops: HallOpening[], j: Joints, color: number): void {
  if (k.detail > 0) return;
  const c = tint(color, j.dark ?? 0.72), h = (j.w ?? 0.03) / 2;
  if (j.block) { ashlar(k, w, s0, s1, y0, y1, j.pitch, j.block, ops, c); return; }
  if (j.dir === 'v') {
    const n = Math.max(1, Math.round((s1 - s0) / j.pitch)), p = (s1 - s0) / n;
    for (let i = 1; i < n; i++) {
      const s = s0 + i * p;
      let y = y0;
      for (const o of ops.filter((q) => q.s0 < s + h && q.s1 > s - h).sort((a, b) => a.y0 - b.y0)) { if (o.y0 > y + 0.05) k.panel('stone', w, s - h, s + h, y, o.y0, 0.008, c); y = Math.max(y, o.y1); }
      if (y1 > y + 0.05) k.panel('stone', w, s - h, s + h, y, y1, 0.008, c);
    }
    return;
  }
  const n = Math.max(1, Math.round((y1 - y0) / j.pitch)), p = (y1 - y0) / n;
  for (let i = 1; i < n; i++) { const y = y0 + i * p; for (const [a, b] of freeSpans(s0, s1, y - h, y + h, ops)) k.panel('stone', w, a, b, y - h, y + h, 0.008, c); }
}

/** Triangular (or any convex) piece of wall above the eaves, listed as (s, y) from the left. */
export function gable(k: HallKit, w: WallRef, pts: [number, number][], color: number, out = 0, m: MatKey = 'stone'): void {
  const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz * out, nz = dx * out;
  k.poly(m, pts.map(([s, y]) => [px + dx * s + nx, y, pz + dz * s + nz] as V3), color);
}

/** Straight flight between two lines: `n` risers from y0 (at the foot, `a0`-`a1`) up to y1 (at the head, `b0`-`b1`). */
export function flight(k: HallKit, foot: [UV, UV], head: [UV, UV], y0: number, y1: number, n: number, color: number, solids?: Solids): void {
  const mix = (p: UV, q: UV, t: number): UV => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  for (let i = 0; i < n; i++) {
    const a = mix(foot[0], head[0], i / n), b = mix(foot[1], head[1], i / n), c = mix(foot[1], head[1], (i + 1) / n), d = mix(foot[0], head[0], (i + 1) / n);
    const lo = y0 + ((y1 - y0) * i) / n, hi = y0 + ((y1 - y0) * (i + 1)) / n;
    const e = mix(a, d, 0.14), f = mix(b, c, 0.14);
    if (solids) { solids.prism([a, b, c, d], y0 - 1.5, hi); continue; }
    if (k.detail === 2) { if (i % 3 === 1) k.upPoly('stone', [[a[0], lo, a[1]], [b[0], lo, b[1]], [mix(foot[1], head[1], Math.min(1, (i + 2) / n))[0], hi + (hi - lo), mix(foot[1], head[1], Math.min(1, (i + 2) / n))[1]], [mix(foot[0], head[0], Math.min(1, (i + 2) / n))[0], hi + (hi - lo), mix(foot[0], head[0], Math.min(1, (i + 2) / n))[1]]], color); continue; }
    twoSided(k, [a[0], lo, a[1]], [b[0], lo, b[1]], [b[0], hi, b[1]], [a[0], hi, a[1]], [a[0] - d[0], a[1] - d[1]], color, 0.72);
    k.upPoly('stone', [[a[0], hi, a[1]], [b[0], hi, b[1]], [f[0], hi, f[1]], [e[0], hi, e[1]]], color, 1.08);
    k.upPoly('stone', [[e[0], hi, e[1]], [f[0], hi, f[1]], [c[0], hi, c[1]], [d[0], hi, d[1]]], color);
  }
}
/** Upright quad turned so that its face looks along `n`. */
function twoSided(k: HallKit, a: V3, b: V3, c: V3, d: V3, n: UV, color: number, shade: number): void {
  // normal of a -> b -> c for a vertical quad: ((b-a) x up)
  const nx = -(b[2] - a[2]), nz = b[0] - a[0];
  if (nx * n[0] + nz * n[1] >= 0) k.quad('stone', a, b, c, d, color, shade); else k.quad('stone', b, a, d, c, color, shade);
}

/** Wall of even thickness along a line in plan with a level or sloping top, and its collider. */
export function parapet(k: HallKit, pts: UV[], bottom: number[], top: number[], th: number, color: number, cap?: number, solids?: Solids): void {
  const dir = (i: number): UV => { const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]; };
  const mitre = pts.map((_, i): UV => { // half thickness at each corner, so the segments meet
    const m = dir(Math.min(i, pts.length - 2)), n = dir(Math.max(0, i - 1)), c = Math.max(0.4, 1 + m[0] * n[0] + m[1] * n[1]);
    return [((m[0] + n[0]) / c) * (th / 2), ((m[1] + n[1]) / c) * (th / 2)];
  });
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    const q = (p: UV, s: number, e = 1): UV => { const n = mitre[p === a ? i : i + 1]; return [p[0] + n[0] * s * e, p[1] + n[1] * s * e]; };
    if (solids) {
      const n = Math.max(1, Math.ceil(Math.abs(top[i + 1] - top[i]) / 0.5));
      for (let j = 0; j < n; j++) { const m = (t: number, s: number): UV => { const [x, y] = [q(a, s), q(b, s)]; return [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t]; }; solids.prism([m(j / n, 1), m((j + 1) / n, 1), m((j + 1) / n, -1), m(j / n, -1)], Math.min(bottom[i], bottom[i + 1]), top[i] + ((top[i + 1] - top[i]) * (j + 0.5)) / n); }
      continue;
    }
    const [a1, b1, a2, b2] = [q(a, 1), q(b, 1), q(a, -1), q(b, -1)], V = (p: UV, y: number): V3 => [p[0], y, p[1]];
    k.quad('stone', V(a1, bottom[i]), V(b1, bottom[i + 1]), V(b1, top[i + 1]), V(a1, top[i]), color);
    k.quad('stone', V(b2, bottom[i + 1]), V(a2, bottom[i]), V(a2, top[i]), V(b2, top[i + 1]), color);
    const e = cap === undefined ? 1 : 1.25, c = cap ?? color, h = cap === undefined ? 0 : 0.1;
    k.upPoly('stone', [V(q(a, 1, e), top[i] + h), V(q(b, 1, e), top[i + 1] + h), V(q(b, -1, e), top[i + 1] + h), V(q(a, -1, e), top[i] + h)], c, 1.05);
    if (cap !== undefined && k.detail < 2) for (const s of [1, -1] as const) { const [p, r] = s > 0 ? [a, b] : [b, a], [tp, tr] = s > 0 ? [top[i], top[i + 1]] : [top[i + 1], top[i]]; k.quad('stone', V(q(p, s, e), tp - 0.06), V(q(r, s, e), tr - 0.06), V(q(r, s, e), tr + h), V(q(p, s, e), tp + h), c); }
    for (const [p, y0, y1, s] of [[a, bottom[i], top[i], -1], [b, bottom[i + 1], top[i + 1], 1]] as const) {
      if (s < 0 ? i > 0 : i + 2 < pts.length) continue;
      const l = q(p, s), r = q(p, -s);
      k.quad('stone', V(l, y0), V(r, y0), V(r, y1 + h), V(l, y1 + h), color, 0.95);
    }
  }
}

/** Height of the roof surface over a point, or null outside every wing. */
export function roofAt(wings: Wing[], u: number, v: number): number | null {
  let best: number | null = null;
  for (const w of wings) {
    if (!halves(w.poly).every((g) => (g[0] * u + g[1] * v + g[2]) / Math.hypot(g[0], g[1]) > -0.02)) continue;
    const h = heightOn(w, u, v);
    if (best === null || h > best) best = h;
  }
  return best;
}

/** Where the roof stands over a wall line: the lowest height along it, and the outline of the wall above that. */
export function crown(wings: Wing[], a: UV, b: UV, drop = 0.14): { top: number; line: [number, number][] } {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.round(L / 0.2)), pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) { const t = Math.min(0.9995, Math.max(0.0005, i / n)), h = roofAt(wings, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); if (h !== null) pts.push([(L * i) / n, h - drop]); }
  if (!pts.length) return { top: 0, line: [] };
  const keep: [number, number][] = [];
  pts.forEach((p, i) => {
    const q = pts[i - 1], r = pts[i + 1];
    if (!q || !r || Math.abs((p[1] - q[1]) / (p[0] - q[0]) - (r[1] - p[1]) / (r[0] - p[0])) > 0.03) keep.push(p);
  });
  return { top: Math.min(...keep.map((p) => p[1])), line: keep };
}

/** The piece of wall between its level top and a gable or sloping roof over it. */
export function crownWall(k: HallKit, w: WallRef, c: { top: number; line: [number, number][] }, color: number, j?: Joints, m: MatKey = 'stone'): void {
  if (c.line.length < 2 || Math.max(...c.line.map((p) => p[1])) - c.top < 0.12) return;
  const s0 = c.line[0][0], s1 = c.line[c.line.length - 1][0], lo = c.top - 0.02;
  const g = new THREE.ShapeGeometry(new THREE.Shape([[s0, lo], [s1, lo], ...c.line.slice().reverse()].map(([s, y]) => new THREE.Vector2(s, y))), 1);
  const [px, pz] = w.p0, [dx, dz] = w.dir;
  k.flat(m, g, (s, y) => [px + dx * s, y, pz + dz * s], [-dz, 0, dx], color);
  g.dispose();
  if (!j || k.detail > 0) return;
  const y = (s: number): number => { for (let i = 0; i + 1 < c.line.length; i++) { const [a, b] = [c.line[i], c.line[i + 1]]; if (s >= a[0] && s <= b[0]) return a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0] || 1); } return lo; };
  const col = tint(color, j.dark ?? 0.72), h = (j.w ?? 0.03) / 2;
  if (j.dir === 'v') for (let s = s0 + j.pitch; s < s1 - 0.1; s += j.pitch) { if (y(s) - lo > 0.1) k.panel('stone', w, s - h, s + h, lo, y(s) - 0.05, 0.008, col); }
}

/** Free-standing round arch between radius r and R about (sc, yc) on straight legs down to y0, `depth` thick behind the wall plane. */
export function archBand(k: HallKit, w: WallRef, sc: number, y0: number, yc: number, r: number, R: number, depth: number, color: number, solids?: Solids): void {
  const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx;
  const P = (s: number, y: number, o: number): V3 => [px + dx * s + nx * o, y, pz + dz * s + nz * o];
  if (solids) {
    const leg = (a: number, b: number, lo: number, hi: number) => solids.prism([P(a, 0, 0), P(b, 0, 0), P(b, 0, -depth), P(a, 0, -depth)].map((p) => [p[0], p[2]] as UV), lo, hi);
    for (const e of [-1, 1]) {
      leg(sc + Math.min(e * r, e * R), sc + Math.max(e * r, e * R), y0, yc + (R - r));
      for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 8, b = ((i + 1) * Math.PI) / 8, x0 = Math.cos(b) * r, x1 = Math.cos(a) * R; leg(sc + Math.min(e * x0, e * x1), sc + Math.max(e * x0, e * x1), yc + Math.sin(a) * r, yc + Math.sin(b) * R); }
    }
    return;
  }
  const n = k.detail === 0 ? 24 : k.detail === 1 ? 14 : 8, ang = Array.from({ length: n + 1 }, (_, i) => (i / n) * Math.PI);
  const ring: [number, number, number, number][] = [[1, 0, y0 - yc, 0], ...ang.map((a) => [Math.cos(a), Math.sin(a), 0, 1] as [number, number, number, number]), [-1, 0, y0 - yc, 0]];
  for (let i = 0; i + 1 < ring.length; i++) {
    const [c0, s0, d0] = ring[i], [c1, s1, d1] = ring[i + 1], q = (rr: number, c: number, s: number, d: number, o: number) => P(sc + c * rr, yc + s * rr + d, o);
    k.quad('stone', q(r, c0, s0, d0, 0), q(R, c0, s0, d0, 0), q(R, c1, s1, d1, 0), q(r, c1, s1, d1, 0), color, i % 2 ? 1 : 0.97);
    k.quad('stone', q(R, c0, s0, d0, -depth), q(r, c0, s0, d0, -depth), q(r, c1, s1, d1, -depth), q(R, c1, s1, d1, -depth), color, i % 2 ? 1 : 0.97);
    k.quad('stone', q(r, c1, s1, d1, 0), q(r, c1, s1, d1, -depth), q(r, c0, s0, d0, -depth), q(r, c0, s0, d0, 0), color, 0.78);
    k.quad('stone', q(R, c0, s0, d0, 0), q(R, c0, s0, d0, -depth), q(R, c1, s1, d1, -depth), q(R, c1, s1, d1, 0), color, 0.95);
  }
}
