/** Steel bars, stairwells, grilles, the lettering and the see-through glass of the station's entrances. */
import * as THREE from 'three';
import type { LandmarkCtx } from '../types';
import { HallKit, type MatKey, type UV, type V3, type WallRef } from '../halls/kit';

export const C = { steel: 0xb4b3b1, sign: 0x9ba1a5, plate: 0x5c5d5d, concrete: 0xa8a49b, brick: 0x8c4739, paleBrick: 0xbdb4a4, step: 0x8f8a80, nose: 0x3f3f3e, dark: 0x111214, rail: 0x8a8d8f, bronze: 0x3b3833, letter: 0x4c5358 };

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Rectangular bar between two points: `w` across (level), `d` in the upright plane. */
export function bar(k: HallKit, a: V3, b: V3, w: number, d: number, color: number, m: MatKey = 'metal'): void {
  const D = unit(sub(b, a)), A = unit(cross(D, Math.abs(D[1]) > 0.94 ? [0, 0, 1] : [0, 1, 0])), B = cross(A, D);
  const P = (p: V3, i: number, j: number): V3 => [p[0] + (A[0] * i * w + B[0] * j * d) / 2, p[1] + (A[1] * i * w + B[1] * j * d) / 2, p[2] + (A[2] * i * w + B[2] * j * d) / 2];
  const c = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  c.forEach(([i, j], n) => { const [p, q] = c[(n + 1) % 4]; k.quad(m, P(a, p, q), P(a, i, j), P(b, i, j), P(b, p, q), color); });
}

/** Triangles of the see-through glass, of the lights in it, or of a cut-out in the ground, in world space. */
export class Sheets {
  private at: number[] = [];
  private col: number[] = [];
  add(k: HallKit, pts: V3[], color = 0xffffff): void {
    const c = new THREE.Color(color), w = pts.map(([u, h, v]) => { const [x, z] = k.W(u, v); return [x, k.frame.base + h, z]; });
    for (let i = 1; i + 1 < w.length; i++) for (const p of [w[0], w[i], w[i + 1]]) { this.at.push(...p); this.col.push(c.r, c.g, c.b); }
  }
  mesh(name: string, mat: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.userData.castShadow = false;
    return m;
  }
}

export const paneMaterial = (): THREE.Material => new THREE.MeshStandardMaterial({ name: 'station glass', color: 0xc3d2d2, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.27, depthWrite: false, side: THREE.DoubleSide });

/** White light strips and the glass floor that glows after dark (bart.gov: "a glass floor that lights up at night"). */
export function glowMaterial(ctx: LandmarkCtx): { mat: THREE.Material; hook: THREE.Object3D['onBeforeRender'] } {
  const mat = new THREE.MeshStandardMaterial({ name: 'station light', vertexColors: true, roughness: 0.35, emissive: new THREE.Color(0.86, 0.9, 1), emissiveIntensity: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  // the darker the glass, the more it dims the lamps under it
  mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb * vColor.rgb * vColor.rgb;'); };
  return { mat, hook: () => { mat.emissiveIntensity = 2.6 * THREE.MathUtils.smoothstep(ctx.env.night, 0.15, 0.7); } };
}

/**
 * Drawn after everything solid and before the ground: leaves no colour, only depth, so the ground is not drawn over the
 * stairwell under it. (The terrain is one height per metre and cannot have a shaft in it.)
 */
export const cutMaterial = (): THREE.Material => new THREE.MeshBasicMaterial({ name: 'station cut-out', colorWrite: false });
export const CUT_ORDER = 400_000;

/** Stairwell of half width `hw` along +v: `line` is the floor, steps where it falls, landings where it is level. */
export interface Shaft { hw: number; line: UV[]; end: number; /** Level of the rim of the walls. */ rim: (v: number) => number; /** How far down the concrete of the rim goes. */ cap: (v: number) => number; wall: number; /** Height of the dark way on at the foot of the end wall. */ door?: number }

export const floorAt = (line: UV[], v: number): number => {
  for (let i = 1; i < line.length; i++) if (v <= line[i][0]) { const [a, b] = [line[i - 1], line[i]]; return a[1] + (b[1] - a[1]) * Math.max(0, (v - a[0]) / (b[0] - a[0])); }
  return line[line.length - 1][1];
};

/** Part of a polygon [v, h] with lo <= h <= hi. */
function level(poly: UV[], lo: number, hi: number): UV[] {
  let p = poly;
  for (const [s, at] of [[1, lo], [-1, -hi]]) {
    const out: UV[] = [];
    p.forEach((a, i) => { const b = p[(i + 1) % p.length], da = s * a[1] - at, db = s * b[1] - at; if (da >= 0) out.push(a); if (da * db < 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } });
    p = out;
  }
  return p;
}
const dim = (h: number): number => Math.max(0.3, Math.min(1, 1 + h * 0.17));

export function shaft(k: HallKit, s: Shaft): void {
  const { hw, line, end } = s, BAND = k.detail ? [-9, -2.4, 9] : [-9, -3.2, -2.2, -1.2, 9];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], drop = a[1] - b[1], n = drop > 0.1 ? Math.round(drop / (k.detail ? 0.5 : 0.165)) : 1, d = (b[0] - a[0]) / n;
    for (let j = 0; j < n; j++) {
      const v = a[0] + j * d, h = drop > 0.1 ? a[1] - (j + 1) * (drop / n) : a[1], up = h + drop / n;
      k.quad('stone', [-hw, h, v + d], [hw, h, v + d], [hw, h, v], [-hw, h, v], C.step, dim(h));
      if (drop <= 0.1) continue;
      k.quad('stone', [-hw, h, v], [hw, h, v], [hw, up, v], [-hw, up, v], C.step, dim(h) * 0.8);
      if (!k.detail) k.quad('stone', [-hw, h + 0.004, v + d], [hw, h + 0.004, v + d], [hw, h + 0.004, v + d - 0.05], [-hw, h + 0.004, v + d - 0.05], C.nose, dim(h));
    }
  }
  const cuts = [...new Set([...line.map((p) => p[0]), end])].filter((v) => v <= end).sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) for (const v of [[cuts[i - 1], cuts[i]]]) {
    const top = s.rim((v[0] + v[1]) / 2), cap = s.cap((v[0] + v[1]) / 2), face = (lo: number, hi: number, c: number) => {
      const p = level([[v[0], floorAt(line, v[0] + 1e-6)], [v[1], floorAt(line, v[1])], [v[1], top], [v[0], top]], lo, hi);
      if (p.length < 3) return;
      const sh = dim((Math.max(lo, -5) + Math.min(hi, 0)) / 2), at = (u: number): V3[] => p.map(([a, h]) => [u, h, a] as V3);
      k.poly('stone', at(-hw).reverse(), c, sh); k.poly('stone', at(hw), c, sh);
    };
    face(cap, 9, C.concrete);
    for (let j = 1; j < BAND.length; j++) if (Math.min(BAND[j], cap) > BAND[j - 1]) face(BAND[j - 1], Math.min(BAND[j], cap), s.wall);
  }
  const f = floorAt(line, end), top = s.rim(end), cap = s.cap(end), dh = f + (s.door ?? 2.1), back = (a: number, b: number, c: number, sh: number) => { if (b > a) k.quad('stone', [hw, a, end], [-hw, a, end], [-hw, b, end], [hw, b, end], c, sh); };
  back(f, dh, C.dark, 1); back(dh, Math.max(dh, cap), s.wall, dim(dh)); back(Math.max(dh, cap), top, C.concrete, 1);
}

/** Closed steel grille across a stairwell. */
export function grille(k: HallKit, u0: number, u1: number, v: number, y0: number, h: number): void {
  const n = Math.max(2, Math.round((u1 - u0) / (k.detail ? 0.5 : 0.13))), c = C.rail;
  for (const y of [y0 + 0.08, y0 + h * 0.5, y0 + h]) bar(k, [u0, y, v], [u1, y, v], 0.05, 0.06, c);
  for (let i = 0; i <= n; i++) { const u = u0 + ((u1 - u0) * i) / n; bar(k, [u, y0, v], [u, y0 + h, v], 0.028, 0.028, c); }
  if (!k.detail) k.box('metal', (u0 + u1) / 2 - 0.1, (u0 + u1) / 2 + 0.1, y0 + h * 0.42, y0 + h * 0.58, v - 0.05, v + 0.05, C.bronze, '');
}

/** Handrail following points, on posts. */
export function handrail(k: HallKit, pts: V3[], floor: (v: number) => number, color: number, posts: number[]): void {
  if (k.detail) return;
  for (let i = 1; i < pts.length; i++) bar(k, pts[i - 1], pts[i], 0.045, 0.045, color);
  for (const t of posts) { const p = pts[t]; bar(k, [p[0], floor(p[2]), p[2]], p, 0.05, 0.05, color); }
}

type Stroke = number[] | { c: [number, number, number, number, number, number] };
const arc = (...c: [number, number, number, number, number, number]): Stroke => ({ c });
const GLYPH: Record<string, [number, ...Stroke[]]> = {
  D: [0.7, [0.3, 0, 0, 0, 0, 1, 0.3, 1], arc(0.3, 0.5, 0.4, 0.5, -90, 90)],
  B: [0.58, [0.3, 0, 0, 0, 0, 1, 0.28, 1], [0, 0.53, 0.3, 0.53], arc(0.28, 0.765, 0.24, 0.235, -90, 90), arc(0.3, 0.265, 0.28, 0.265, -90, 90)],
  o: [0.6, arc(0.3, 0.36, 0.3, 0.36, 0, 360)],
  w: [0.84, [0, 0.72, 0.21, 0, 0.42, 0.7, 0.63, 0, 0.84, 0.72]],
  n: [0.52, [0, 0, 0, 0.72], arc(0.26, 0.45, 0.26, 0.27, 0, 180), [0.52, 0.45, 0.52, 0]],
  t: [0.36, [0.15, 0.95, 0.15, 0.16], [0, 0.72, 0.34, 0.72], arc(0.3, 0.15, 0.15, 0.15, 180, 280)],
  e: [0.58, [0.02, 0.38, 0.57, 0.38], arc(0.29, 0.36, 0.29, 0.36, 0, 315)],
  r: [0.34, [0, 0, 0, 0.72], arc(0.26, 0.42, 0.26, 0.3, 70, 180)],
  k: [0.5, [0, 0, 0, 1], [0.46, 0.72, 0, 0.3], [0.16, 0.44, 0.5, 0]],
  l: [0.04, [0.02, 0, 0.02, 1]],
  y: [0.52, [0, 0.72, 0.27, 0], [0.52, 0.72, 0.19, -0.22, 0.02, -0.24]],
};

/** The station's name in plain letters, capitals `h` high, centred at s on a wall. */
export function stationName(k: HallKit, w: WallRef, sc: number, y: number, h: number, out: number, text = 'Downtown Berkeley'): void {
  const gap = 0.2, width = [...text].reduce((t, ch) => t + (GLYPH[ch]?.[0] ?? 0.3) + gap, -gap) * h;
  if (k.detail) { if (k.detail === 1) k.panel('stone', w, sc - width / 2, sc + width / 2, y + h * 0.2, y + h * 0.55, out, C.letter); return; }
  const [px, pz] = w.p0, [dx, dz] = w.dir, P = (s: number, q: number): V3 => [px + dx * s - dz * out, q, pz + dz * s + dx * out], t = h * 0.085;
  let s = sc - width / 2;
  const line = (a: number, b: number, c: number, d: number) => {
    const L = Math.hypot(c - a, d - b) || 1, x = ((c - a) / L) * t, z = ((d - b) / L) * t, e = 0.6;
    k.quad('stone', P(a - x * e + z, b - z * e - x), P(c + x * e + z, d + z * e - x), P(c + x * e - z, d + z * e + x), P(a - x * e - z, b - z * e + x), C.letter);
  };
  for (const ch of text) {
    const g = GLYPH[ch];
    if (g) for (const st of g.slice(1) as Stroke[]) {
      if (Array.isArray(st)) for (let i = 0; i + 3 < st.length; i += 2) line(s + st[i] * h, y + st[i + 1] * h, s + st[i + 2] * h, y + st[i + 3] * h);
      else { const [cx, cy, rx, ry, a0, a1] = st.c, n = Math.max(3, Math.round((a1 - a0) / 36)), q = (i: number): UV => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [s + (cx + Math.cos(a) * rx) * h, y + (cy + Math.sin(a) * ry) * h]; }; for (let i = 0; i < n; i++) line(...q(i), ...q(i + 1)); }
    }
    s += ((g?.[0] ?? 0.3) + gap) * h;
  }
}
