/**
 * Parts of John Galen Howard's twin science halls (Gilman Hall, 1917, and Physics South, 1924): two pavilions under low
 * pediments joined by nine bays of paired sashes between engaged Ionic columns, on a base of banded blocks, with tiled
 * slopes round a flat middle. Both halls have the same plan (found in the lidar: pavilions 46 m apart, bays of 4 m).
 */
import * as THREE from 'three';
import { ashlar, console as bracket, dormerSlope, gaps, rake } from './classic';
import { HallKit, PAL, type HallOpening, type V3, type WallRef } from './kit';

/** Bays between the pavilions. */
export const BAYS = 9;

/** Plan sizes, heights above the hall's base, and colours of one hall. */
export interface IonicOrder {
  /** Half length of a long front, width of a pavilion on it, step back of the middle (also the overhang of the eaves). */
  long: number; pav: number; inset: number;
  /** Top of the pavilions' gables. */
  ridge: number;
  foot: number;
  ledge: [number, number];
  base: [number, number];
  low: [number, number];
  up: [number, number];
  cap: number;
  eave: number;
  /** Height of the base's courses (0.52 if left out). */
  course?: number;
  stone: number; light: number; dark: number; line: number; sash: number;
}

export const shift = (w: WallRef, s: number, out: number): WallRef => ({ p0: [w.p0[0] + w.dir[0] * s - w.dir[1] * out, w.p0[1] + w.dir[1] * s + w.dir[0] * out], dir: w.dir });

/** n sashes side by side, parted by narrow piers. */
export const sashes = (s: number, n: number, y0: number, y1: number, o: Partial<HallOpening> = {}): HallOpening[] =>
  Array.from({ length: n }, (_, i) => { const c = s + (i - (n - 1) / 2) * 1.46; return { s0: c - 0.54, s1: c + 0.54, y0, y1, panes: [2, 4] as [number, number], ...o }; });

/** Fluted column standing half out of a wall, volutes to the front. */
export function ionicColumn(k: HallKit, w: WallRef, s: number, y0: number, y1: number, r: number, out: number, color: number): void {
  const [dx, dz] = w.dir, x = w.p0[0] + dx * s - dz * out, z = w.p0[1] + dz * s + dx * out, top = y1 - 0.62, pale = color;
  k.wbox('stone', w, s - r * 1.35, s + r * 1.35, y0, y0 + 0.2, 0, out + r * 1.35, pale, 'kb');
  if (k.detail < 2) k.lathe('stone', x, y0 + 0.2, z, [[r * 1.28, 0], [r * 1.32, 0.1], [r * 1.12, 0.2], [r * 1.16, 0.3], [r, 0.38]], pale, k.detail ? 8 : 14);
  k.column('stone', x, z, y0 + 0.2, top, r, r * 0.86, pale, [32, 10, 6][k.detail], k.detail === 0 ? 0.08 : 0);
  k.wbox('stone', w, s - r * 1.2, s + r * 1.2, y1 - 0.14, y1, 0, out + r * 1.2, pale, 'kt');
  if (k.detail === 2) { k.wbox('stone', w, s - r * 1.4, s + r * 1.4, top, y1 - 0.14, 0, out + r, pale, 'kt'); return; }
  k.lathe('stone', x, top - 0.02, z, [[r * 0.9, 0], [r * 1.06, 0.1], [r * 1.02, 0.2]], pale, k.detail ? 8 : 14);
  k.wbox('stone', w, s - r * 1.05, s + r * 1.05, y1 - 0.14 - r * 0.62, y1 - 0.14, 0, out + r * 1.02, pale, 'kt');
  for (const e of [-1, 1]) {
    const R = r * 0.6, c = s + e * r * 1.06, cx = w.p0[0] + dx * c - dz * out, cz = w.p0[1] + dz * c + dx * out;
    const g = new THREE.CylinderGeometry(R, R, r * 2.1, k.detail ? 8 : 14);
    k.geom('stone', g, new THREE.Matrix4().makeBasis(new THREE.Vector3(dx, 0, dz), new THREE.Vector3(-dz, 0, dx), new THREE.Vector3(0, -1, 0)).setPosition(cx, y1 - 0.14 - R * 0.95, cz), pale);
    g.dispose();
    if (k.detail === 0) for (const [a, shade] of [[0.62, 0.72], [0.4, 1.06], [0.16, 0.7]]) { const d = new THREE.CircleGeometry(R * a, 10); k.geom('stone', d, new THREE.Matrix4().makeBasis(new THREE.Vector3(dx, 0, dz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-dz, 0, dx)).setPosition(cx - dz * (r * 1.05 + 0.015 - a * 0.01), y1 - 0.14 - R * 0.95, cz + dx * (r * 1.05 + 0.015 - a * 0.01)), new THREE.Color(pale).multiplyScalar(shade)); d.dispose(); }
  }
}

/** Flat pier with shallow flutes and a moulded cap. */
export function pier(k: HallKit, w: WallRef, s: number, width: number, y0: number, y1: number, o: IonicOrder, flutes = true): void {
  const a = s - width / 2, b = s + width / 2;
  k.wbox('stone', w, a, b, y0, y1, 0, 0.12, o.light, 'kbt');
  if (k.detail === 2) return;
  k.wbox('stone', w, a - 0.06, b + 0.06, y0, y0 + 0.36, 0, 0.18, o.light, 'kb'); k.wbox('stone', w, a - 0.05, b + 0.05, y1 - 0.5, y1 - 0.32, 0, 0.17, o.light, 'k'); k.wbox('stone', w, a - 0.09, b + 0.09, y1 - 0.14, y1, 0, 0.21, o.light, 'kt');
  if (k.detail === 0) { if (flutes) gaps(k, w, a + 0.08, b - 0.08, 0.19, 0.4, y0 + 0.5, y1 - 0.6, 0.125, o.dark); gaps(k, w, a, b, 0.16, 0.45, y1 - 0.3, y1 - 0.16, 0.126, o.line); }
}

/** Leaf-carved panel between the two window rows. */
function carved(k: HallKit, w: WallRef, s: number, half: number, o: IonicOrder): void {
  const y0 = o.low[1] + 0.38, y1 = o.up[0] - 0.42;
  k.wbox('stone', w, s - half - 0.12, s + half + 0.12, o.up[0] - 0.2, o.up[0], 0, 0.14, o.light, 'k');
  if (k.detail === 2) return;
  k.panel('stone', w, s - half, s + half, y0, y1, 0.012, o.dark);
  if (k.detail) return;
  // a row of fans, each under its own arch, on small scrolls
  const n = Math.round(half * 4.6), p = (2 * half) / n, h = (y1 - y0) * 0.86, [px, pz] = w.p0, [dx, dz] = w.dir, P = (t: number, y: number, out: number): V3 => [px + dx * t - dz * out, y, pz + dz * t + dx * out];
  for (let i = 0; i < n; i++) {
    const c = s - half + (i + 0.5) * p, b = y0 + (y1 - y0) * 0.08, R = p * 0.47;
    for (let q = -2; q <= 2; q++) { const t = q * 0.62, l = h * (0.72 - 0.06 * q * q), ex = c + Math.sin(t) * Math.min(l, R * 1.5), ey = b + h * 0.2 + Math.cos(t) * l, nx = Math.cos(t) * p * 0.09, ny = -Math.sin(t) * p * 0.09; k.poly('stone', [P(c, b + h * 0.12, 0.02), P(ex + nx, ey * 0.92 + b * 0.08 + ny, 0.045), P(ex, ey, 0.03), P(ex - nx, ey * 0.92 + b * 0.08 - ny, 0.045)], o.light); }
    for (let q = 0; q < 6; q++) { const A = (Math.PI * q) / 6, B = (Math.PI * (q + 1)) / 6, z = (a1: number, r: number): V3 => P(c + Math.cos(a1) * r, b + h * 0.45 + Math.sin(a1) * h * 0.55 * (r / R), 0.035); k.poly('stone', [z(A, R * 0.86), z(A, R), z(B, R), z(B, R * 0.86)], o.stone); }
    k.panel('stone', w, c - p * 0.42, c + p * 0.42, b, b + h * 0.1, 0.035, o.light);
  }
  for (const y of [y0 + 0.02, y1 - 0.05]) k.panel('stone', w, s - half, s + half, y, y + 0.03, 0.03, o.light);
}

/** Architrave, dentils and cornice; `e0`/`e1` = the ends turn a corner (1), stop square (0) or run into a wall (-1). */
export function entablature(k: HallKit, w: WallRef, s0: number, s1: number, o: IonicOrder, e0: number, e1: number): void {
  const y = o.cap, T = o.eave, h = T - y, bar = (a: number, b: number, out: number, c: number, skip = 'k'): void => k.wbox('stone', w, s0 - e0 * out, s1 + e1 * out, a, b, 0, out, c, skip);
  bar(y, y + h * 0.36, 0.1, o.stone); bar(y + h * 0.36, y + h * 0.42, 0.17, o.light);
  bar(y + h * 0.42, y + h * 0.6, 0.22, k.detail === 2 ? o.dark : o.stone);
  if (k.detail < 2) gaps(k, w, s0, s1, k.detail ? 0.5 : 0.25, 0.5, y + h * 0.45, y + h * 0.59, 0.225, o.line);
  bar(y + h * 0.6, y + h * 0.82, o.inset * 0.8, o.stone); bar(y + h * 0.82, T, o.inset, o.light);
}

/** Low gable over a pavilion: plain field, sloping cornice with dentils under it. */
export function pediment(k: HallKit, w: WallRef, s: number, half: number, rise: number, o: IonicOrder): void {
  const T = o.eave, [px, pz] = w.p0, [dx, dz] = w.dir, P = (t: number, y: number, out: number): V3 => [px + dx * t - dz * out, y, pz + dz * t + dx * out];
  k.poly('stone', [P(s - half, T, 0.04), P(s + half, T, 0.04), P(s, T + rise, 0.04)], o.light);
  for (const e of [-1, 1]) {
    const a: [number, number] = [s + e * half, T + 0.02], b: [number, number] = [s, T + rise + 0.02], [p, q] = e < 0 ? [a, b] : [b, a];
    rake(k, w, p[0], p[1], q[0], q[1], 0.24, 0, o.inset, 'stone', o.light);
    if (k.detail < 2) rake(k, w, p[0], p[1] - 0.24, q[0], q[1] - 0.24, 0.2, 0, o.inset * 0.62, 'stone', o.stone);
    if (k.detail === 0) for (let i = 1; i < 18; i++) { const f = 0.2 + (i / 18) * 0.78, t = s + e * half * (1 - f), y = T + rise * f - 0.52; k.panel('stone', w, t - 0.07, t + 0.07, y - 0.15, y, 0.055, o.line); }
  }
}

export interface Portal { sill: number; head: number; half: number; hood: number; wood: number; out: number }

/** Deep stone door case with scrolled brackets and a shelf, panelled leaves and a glazed light over them. */
export function portal(k: HallKit, w: WallRef, s: number, d: Portal, o: IonicOrder): void {
  const { half: H, sill: A, head: B, hood: T, out: O } = d;
  for (const e of [-1, 1]) {
    k.wbox('stone', w, s + e * (H + 0.22) - 0.22, s + e * (H + 0.22) + 0.22, A - 2.5, B + 0.44, -0.05, O - 0.12, o.light, 'k');
    k.wbox('stone', w, s + e * (H + 0.6) - 0.16, s + e * (H + 0.6) + 0.16, A - 2.5, T - 0.5, -0.05, O, o.stone, 'k');
    if (k.detail === 0) { k.panel('stone', w, s + e * (H + 0.22) - 0.05, s + e * (H + 0.22) + 0.05, A + 0.3, B + 0.3, O - 0.115, o.dark); for (let y = A + 0.8; y < T - 2.2; y += 0.95) k.panel('stone', w, s + e * (H + 0.6) - 0.06, s + e * (H + 0.6) + 0.06, y, y + 0.12, O + 0.008, o.dark); }
    bracket(k, shift(w, 0, O), s + e * (H + 0.92), T - 0.44, 1.5, 0.28, 0.5, o.light);
    k.wbox('stone', w, s + e * (H + 0.92) - 0.16, s + e * (H + 0.92) + 0.16, T - 2.0, T - 0.44, -0.05, O, o.stone, 'k');
  }
  k.wbox('stone', w, s - H - 0.44, s + H + 0.44, B, B + 0.44, -0.05, O - 0.12, o.light, 'k'); k.wbox('stone', w, s - H - 0.76, s + H + 0.76, B + 0.44, T - 0.5, -0.05, O - 0.04, o.stone, 'k');
  k.wbox('stone', w, s - H - 1.1, s + H + 1.1, T - 0.5, T - 0.3, -0.05, O + 0.34, o.stone, 'k'); k.wbox('stone', w, s - H - 1.3, s + H + 1.3, T - 0.3, T, -0.05, O + 0.56, o.light, 'k');
  if (k.detail === 0) gaps(k, w, s - H - 1.05, s + H + 1.05, 0.22, 0.5, T - 0.48, T - 0.34, O + 0.345, o.line);
  // leaves, lintel and transom stand back in the opening
  const D = -0.55, g = A + (B - A) * 0.6, l = A + (B - A) * 0.7, W2 = new THREE.Color(d.wood), lo = W2.clone().multiplyScalar(0.72).getHex(), hi = W2.clone().multiplyScalar(1.15).getHex();
  k.panel('wood', w, s - H, s + H, A, l, D, d.wood); k.alwaysLit = true; k.panel('glass', w, s - H, s + H, l, B, D, 0xffffff); k.alwaysLit = false;
  if (k.detail === 2) return;
  k.wbox('wood', w, s - H, s + H, g, l, D, D + 0.12, d.wood, 'k'); k.wbox('wood', w, s - H, s + H, B - 0.18, B, D, D + 0.1, d.wood, 'k');
  for (const e of [-1, 1]) { k.wbox('wood', w, s + e * (H - 0.12) - 0.12, s + e * (H - 0.12) + 0.12, A, B, D, D + 0.1, d.wood, 'k'); k.panel('wood', w, s + e * H * 0.45 - 0.03, s + e * H * 0.45 + 0.03, l, B, D + 0.03, d.wood); }
  if (B - l > 1.8) k.panel('wood', w, s - H, s + H, (l + B) / 2 - 0.03, (l + B) / 2 + 0.03, D + 0.03, d.wood);
  k.panel('wood', w, s - 0.03, s + 0.03, l, B, D + 0.03, d.wood); k.panel('wood', w, s - 0.015, s + 0.015, A, g, D + 0.02, 0x2a1a10);
  for (const [y, t, out] of [[g, 0.14, 0.2], [l - 0.16, 0.16, 0.24], [l - 0.24, 0.08, 0.18]]) k.wbox('wood', w, s - H, s + H, y, y + t, D, D + out, hi, 'k');
  if (k.detail === 0) for (const e of [-1, 1]) gaps(k, w, s + e * (H - 0.12) - 0.1, s + e * (H - 0.12) + 0.1, 0.05, 0.45, A + 0.3, g, D + 0.105, lo);
  if (k.detail === 0) for (const e of [-1, 1]) for (const [a, b] of [[0.06, 0.24], [0.3, 0.7], [0.76, 0.95]]) {
    const c = s + e * (H - 0.24) * 0.5, q = (H - 0.24) * 0.36, y0 = A + (g - A) * a, y1 = A + (g - A) * b;
    k.panel('wood', w, c - q, c + q, y0, y1, D + 0.012, lo); k.panel('wood', w, c - q + 0.05, c + q - 0.05, y0 + 0.05, y1 - 0.05, D + 0.018, hi); k.panel('wood', w, c - q + 0.11, c + q - 0.11, y0 + 0.11, y1 - 0.11, D + 0.024, d.wood);
  }
}

export interface LongFront {
  /** Bays (0 to 8) that hold a door instead of the lower window pair. */
  doors?: number[];
  door?: Portal;
  /** Engaged columns, or flat piers on a court. */
  columns: boolean;
  /** Ground height above the hall's base along the front: basement windows stop above it. */
  ground?: (s: number) => number;
  panes?: [number, number];
}

const look = (o: IonicOrder) => ({ color: o.stone, depth: 0.34, frameColor: o.sash, litFraction: 0.4, groundShade: 0.94, blinds: 0.55, blindColor: 0xdcdacb });

/** A long front; `w` starts at a corner of the pavilions' plane. */
export function longFront(k: HallKit, w: WallRef, o: IonicOrder, f: LongFront): void {
  const { long: c, pav: PAV, inset } = o, L = 2 * c, N = L - 2 * PAV, BAY = N / BAYS, mid = shift(w, PAV, -inset), panes = f.panes ?? [2, 4];
  const basement = (s: number, n: number, at: number): HallOpening[] => { const y = Math.max(o.base[0], (f.ground?.(at) ?? -99) + 0.35); return y > o.base[1] - 0.6 ? [] : sashes(s, n, y, o.base[1], { panes: [2, 3] }); };
  for (const e of [0, 1]) {
    const p = shift(w, e * (L - PAV), 0), m = PAV / 2, ops = [...sashes(m, 3, ...o.low, { panes }), ...sashes(m, 3, ...o.up, { panes }), ...basement(m, 3, e * (L - PAV) + m)];
    k.wall(p, PAV, o.foot, o.eave, ops, look(o));
    for (const q of [1.25, PAV - 1.25]) pier(k, p, q, 1.9, o.ledge[1], o.cap, o, false);
    carved(k, p, m, 2.05, o);
    if (k.detail === 0) { ashlar(k, p, 0, PAV, o.ledge[0] - 10 * (o.course ?? 0.52), o.ledge[0], o.course ?? 0.52, 1e3, ops, o.line); }
    for (const [y0, y1, out] of [[o.ledge[0], o.ledge[0] + 0.2, 0.1], [o.ledge[0] + 0.2, o.ledge[1], 0.2]]) k.wbox('stone', p, -out, PAV + out, y0, y1, 0, out, o.light, 'k');
    k.wbox('stone', w, e ? L - PAV : PAV - 0.2, e ? L - PAV + 0.2 : PAV, o.foot, o.eave, -inset - 0.02, 0.002, o.stone, 'kbt');
    entablature(k, p, 0, PAV, o, 1, 1);
  }
  const ops: HallOpening[] = [], doorAt = new Set(f.doors ?? []);
  for (let i = 0; i < BAYS; i++) {
    const s = (i + 0.5) * BAY;
    ops.push(...sashes(s, 2, ...o.up, { panes }));
    if (doorAt.has(i) && f.door) { ops.push({ s0: s - f.door.half, s1: s + f.door.half, y0: f.door.sill, y1: f.door.head, fill: 'none', depth: 0.56 }); portal(k, mid, s, f.door, o); }
    else { ops.push(...sashes(s, 2, ...o.low, { panes }), ...basement(s, 2, PAV + s)); carved(k, mid, s, 1.28, o); }
  }
  k.wall(mid, N, o.foot, o.eave, ops, look(o));
  for (let i = 1; i < BAYS; i++) {
    if (f.columns) { k.wbox('stone', mid, i * BAY - 0.52, i * BAY + 0.52, o.ledge[1], o.cap, 0, 0.1, o.stone, 'kbt'); ionicColumn(k, mid, i * BAY, o.ledge[1], o.cap, 0.47, 0.36, o.light); } else pier(k, mid, i * BAY, 0.95, o.ledge[1], o.cap, o);
  }
  if (k.detail === 0) ashlar(k, mid, 0, N, o.ledge[0] - 10 * (o.course ?? 0.52), o.ledge[0], o.course ?? 0.52, 1e3, ops, o.line);
  let a = 0;
  const run = (b: number): void => { for (const [y0, y1, out] of [[o.ledge[0], o.ledge[0] + 0.2, 0.3], [o.ledge[0] + 0.2, o.ledge[1], f.columns ? 0.85 : 0.3]]) k.wbox('stone', mid, a, b, y0, y1, 0, out, o.light, 'k'); };
  for (const i of [...doorAt].sort((x, y) => x - y)) { const s = (i + 0.5) * BAY, h = (f.door?.half ?? 0) + 0.7; run(s - h); a = s + h; }
  run(N);
  entablature(k, mid, 0, N, o, 0, 0);
  for (const e of [-1, 1]) pediment(k, w, c + e * (c - PAV / 2), PAV / 2 + inset, o.ridge - o.eave, o);
}

export interface SlopeOpts { slope: number; deck: number; cuts: number[]; frame: number; run?: number; half?: number; tile?: number }

/** Roof behind a long front: the slope of the middle with its sunk dormers, and the inner halves of the two gables up to the valleys. */
export function longRoof(k: HallKit, w: WallRef, o: IonicOrder, r: SlopeOpts): void {
  const y = o.eave + 0.05, half = o.pav / 2 + o.inset, sE = o.pav + o.inset, L = 2 * o.long, R = o.ridge + 0.05, tile = r.tile ?? PAL.tile;
  const [px, pz] = w.p0, [dx, dz] = w.dir, P = (s: number, d: number, h: number): V3 => [px + dx * s + dz * d, h, pz + dz * s - dx * d];
  const depth = (r.deck - o.eave) / r.slope, g = half * r.slope / (o.ridge - o.eave);
  dormerSlope(k, [P(sE, 0, 0)[0], P(sE, 0, 0)[2]], w.dir, L - 2 * sE, y, r.slope, depth, r.cuts.map((c) => c + o.long - sE), { sA: -g, sB: -g, run: r.run ?? 2.5, half: r.half ?? 0.85, floor: 0.2, tile, cheek: 0xcfc5ad, frame: r.frame });
  if (k.detail === 2) for (const c of r.cuts) { const H = r.half ?? 0.85, q = (d: number): number => y + 0.12 + d * r.slope; k.upPoly('copper', [P(o.long + c - H, 0.5, q(0.5)), P(o.long + c + H, 0.5, q(0.5)), P(o.long + c + H, 2.2, q(2.2)), P(o.long + c - H, 2.2, q(2.2))], 0xaeb0a8); }
  for (const e of [0, 1]) {
    const S = (s: number): number => (e ? L - s : s), d1 = (o.ridge - o.eave) / r.slope;
    k.slope([P(S(sE), -o.inset + 0.12, y), P(S(sE), 0, y), P(S(sE - half), d1, R), P(S(sE - half), -o.inset + 0.12, R)], tile);
    k.cap(P(S(sE - half), -o.inset + 0.1, R), P(S(sE - half), d1, R), tile);
    if (k.detail === 0) k.cap(P(S(sE), 0, y), P(S(sE - half), d1, R), 0x7a4a38, 0.2, 0.05, 'copper');
  }
}

/** Outer halves of the gables along a short end; `w` starts at a corner of the walls. */
export function sideRoof(k: HallKit, w: WallRef, len: number, o: IonicOrder, r: SlopeOpts): void {
  const half = o.pav / 2 + o.inset, e = o.inset - 0.12, p = shift(w, -e, o.inset);
  dormerSlope(k, p.p0, w.dir, len + 2 * e, o.eave + 0.05, (o.ridge - o.eave) / half, half, r.cuts.map((c) => c + len / 2 + e), { run: r.run ?? 2.6, half: r.half ?? 0.6, floor: 0.1, tile: r.tile ?? PAL.tile, cheek: 0xe0d8c2, frame: r.frame });
  const q = shift(w, 0, o.inset - half);
  k.cap([q.p0[0] - w.dir[0] * e, o.ridge + 0.05, q.p0[1] - w.dir[1] * e], [q.p0[0] + w.dir[0] * (len + e), o.ridge + 0.05, q.p0[1] + w.dir[1] * (len + e)], r.tile ?? PAL.tile);
}

/** Round bar between two points. */
export function bar(k: HallKit, a: V3, b: V3, r: number, color: number, m: 'metal' | 'copper' | 'frame' = 'metal', seg = 5): void {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), seg, 1, true);
  k.geom(m, g, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), new THREE.Vector3(1, 1, 1)), color);
  g.dispose();
}

/** A short end: pairs of sashes between flat piers. */
export function shortFront(k: HallKit, w: WallRef, len: number, bays: number, pitch: number, o: IonicOrder, f: { ground?: (s: number) => number; panes?: [number, number] }): void {
  const m = len / 2, ops: HallOpening[] = [], panes = f.panes ?? [2, 4];
  for (let i = 0; i < bays; i++) {
    const s = m + (i - (bays - 1) / 2) * pitch, y = Math.max(o.base[0], (f.ground?.(s) ?? -99) + 0.35);
    ops.push(...sashes(s, 2, ...o.up, { panes }), ...sashes(s, 2, ...o.low, { panes })); carved(k, w, s, 1.28, o);
    if (y < o.base[1] - 0.6) ops.push(...sashes(s, 2, y, o.base[1], { panes: [2, 3] }));
  }
  k.wall(w, len, o.foot, o.eave, ops, look(o));
  if (m - (bays / 2) * pitch > 2.6) for (const q of [1.25, len - 1.25]) pier(k, w, q, 1.9, o.ledge[1], o.cap, o, false);
  for (let i = 0; i <= bays; i++) { const s = m + (i - bays / 2) * pitch; pier(k, w, Math.min(len - 0.5, Math.max(0.5, s)), 0.95, o.ledge[1], o.cap, o, i > 0 && i < bays); }
  if (k.detail === 0) ashlar(k, w, 0, len, o.ledge[0] - 10 * (o.course ?? 0.52), o.ledge[0], o.course ?? 0.52, 1e3, ops, o.line);
  for (const [y0, y1, out] of [[o.ledge[0], o.ledge[0] + 0.2, 0.1], [o.ledge[0] + 0.2, o.ledge[1], 0.2]]) k.wbox('stone', w, -out, len + out, y0, y1, 0, out, o.light, 'k');
  entablature(k, w, 0, len, o, 1, 1);
}
