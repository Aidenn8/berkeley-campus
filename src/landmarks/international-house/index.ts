/**
 * International House (George Kelham, 1930): cream board-marked concrete under low red tile roofs, the belfry with its
 * dome over the hinge of two long ranges, the pyramid-roofed south tower, the entrance court on Piedmont Avenue with its
 * wooden balcony, brick steps and the two gabled wings with their scrolled round windows.
 *
 * Evidence
 * - 0.5 m lidar surface (2021): every ridge, eaves and step, the octagon and dome, chimneys, terraces, entrance steps.
 * - Photographs: "International House from Sather Tower" (Commons, 2022; the whole west side), "I-House Berkeley front"
 *   and "International House, The Daily Californian" (Commons; entrance), Piedmont Way record views CA-2-21, 28, 29, 31
 *   (Library of Congress; south wing, dome, chimney), "I House at Sunset" (Flickr; the east end), campus access guide.
 * Approximate: the fronts to the gardens (north, east) and to the alley in the south repeat the pattern of the west side.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, hash, lettering, wallAB, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';
import { ashlar } from '../halls/classic';
import { archedWall, at, eastWall, facets, leader, northWall, octagon, on, southWall, westWall, type Style } from '../gothic/parts';

const BASE = 113.53;
const F = new Frame(557.6424, 256.6409, (-9.35 * Math.PI) / 180, BASE);
const P3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const WALL = 0xe4d3b1, TRIM = 0xe8dabc, JOINT = 0xd4c3a1, TILE = 0xa2664b, SASH = 0x55483f, GUTTER = 0x74796a, IRON = 0x2b2e30, ROOF = 0xc7c2b4, BRICK = 0x8a5548, STEP = 0x9a6252, PLAZA = 0xbfae93, LILAC = 0x8f8286, BEAM = 0x57453a;
const ST: Style = { wall: WALL, trim: TRIM, sash: SASH };

/** Range: along `ax` from a to b, walls at c0 and c1, ridge height, pitch. */
interface Range { ax: 'u' | 'v'; a: number; b: number; c0: number; c1: number; ridge: number; pitch: number }
const mid = (r: Range) => (r.c0 + r.c1) / 2, eaves = (r: Range) => r.ridge - (r.pitch * (r.c1 - r.c0)) / 2;
const U0 = -1.9, U1 = 9.85;
const R = {
  belfryS: { ax: 'v', a: 1.9, b: 24.5, c0: U0, c1: U1, ridge: 30.5, pitch: 0.39 },
  north: { ax: 'v', a: -28.1, b: -10.3, c0: U0, c1: U1, ridge: 27.35, pitch: 0.37 },
  north2: { ax: 'v', a: -37.3, b: -28.1, c0: U0, c1: U1, ridge: 24.25, pitch: 0.37 },
  stub: { ax: 'v', a: 36.8, b: 40, c0: U0, c1: U1, ridge: 26.9, pitch: 0.39 },
  east: { ax: 'u', a: U1, b: 34.9, c0: -10.2, c1: 1.9, ridge: 30.45, pitch: 0.38 },
  east2: { ax: 'u', a: 34.9, b: 40.3, c0: -10.2, c1: 1.9, ridge: 27.4, pitch: 0.38 },
  south: { ax: 'u', a: U1, b: 16.9, c0: 24.6, c1: 36.7, ridge: 30.4, pitch: 0.38 },
  south2: { ax: 'u', a: 16.9, b: 34.9, c0: 24.6, c1: 36.7, ridge: 27.35, pitch: 0.38 },
  south3: { ax: 'u', a: 34.9, b: 40.3, c0: 24.6, c1: 36.7, ridge: 24.35, pitch: 0.38 },
  front: { ax: 'v', a: -4.1, b: 30.6, c0: -34.7, c1: -20.9, ridge: 17.7, pitch: 0.39 },
  courtN: { ax: 'u', a: -34.7, b: U0, c0: -10.2, c1: 1.9, ridge: 18.35, pitch: 0.4 },
  courtS: { ax: 'u', a: -34.7, b: U0, c0: 24.6, c1: 36.7, ridge: 18.1, pitch: 0.3 },
  wingN: { ax: 'u', a: -42.7, b: -34.7, c0: -10.2, c1: 1.9, ridge: 14.55, pitch: 0.36 },
  wingS: { ax: 'u', a: -42.7, b: -34.7, c0: 24.5, c1: 36.7, ridge: 14.45, pitch: 0.33 },
} satisfies Record<string, Range>;

const T = { u: (U0 + U1) / 2, v: -4.2, v0: -10.3, v1: 1.9, ledge: 30.35, floor: 31.05, stage: 36.4, top: 39.8, half: 3.7, face: 5.5, oct: 5.0 };
const TS = { v0: 24.5, v1: 36.8, eave: 32.0, apex: 34.2 };
const ROWS = [21.85, 18.83, 15.82, 12.8, 9.8, 6.8, 3.8], H = 1.63;
const HALL = { u0: -33.7, u1: -4.4, v0: -31.4, v1: -15.4, eave: 11.75, flat: 13.5, a: -27.9, b: -8.5, c: -26.7, d: -19.8 };
const ENT = { u: -39.1, v0: 5.5, v1: 21.3, floor: 1.3, eave: 6.1, back: 8.4, land: 0.5 };

const sash = (s: number, y: number, w = 1.18, h = H): HallOpening => ({ s0: s - w / 2, s1: s + w / 2, y0: y, y1: y + h });
const rows = (ss: number[], ys: number[]): HallOpening[] => ys.flatMap((y) => ss.map((s) => sash(s, y)));
const pairs = (len: number, n: number, gap = 2.2): number[] => Array.from({ length: n }, (_, i) => ((i + 0.5) * len) / n).flatMap((c) => [c - gap / 2, c + gap / 2]);

/** Concrete wall with dark double-hung windows; `gutter` along its top under the tiles. */
function wall(k: HallKit, w: WallRef, len: number, y0: number, y1: number, ops: HallOpening[], o: { gutter?: boolean; boards?: boolean; plain?: boolean } = {}): void {
  k.wall(w, len, y0, y1, ops, { color: WALL, depth: 0.24, blinds: 0.42, blindColor: 0xc9ad83, litFraction: 0.45, groundShade: 0.94 });
  if (k.detail === 0 && !o.plain) for (const p of ops) {
    if ((p.fill ?? 'window') !== 'window') continue;
    const f = -0.21, m = (p.y0 + p.y1) / 2, b = 0.06, c = (p.s0 + p.s1) / 2, top = p.arch ? p.y1 - (p.s1 - p.s0) / 2 : p.y1;
    k.panel('metal', w, p.s0, p.s0 + b, p.y0, top, f, SASH); k.panel('metal', w, p.s1 - b, p.s1, p.y0, top, f, SASH); k.panel('metal', w, p.s0, p.s1, p.y0, p.y0 + b, f, SASH); if (!p.arch) k.panel('metal', w, p.s0, p.s1, p.y1 - b, p.y1, f, SASH);
    k.panel('metal', w, p.s0, p.s1, m - 0.035, m + 0.035, f + 0.01, SASH); k.panel('metal', w, c - 0.015, c + 0.015, p.y0, p.arch ? p.y1 : p.y1, f + 0.005, SASH);
  }
  if (k.detail === 0 && o.boards) ashlar(k, w, 0, len, y0 + 0.3, y1, 0.6, 99, ops, JOINT, 0.005);
  if (o.gutter) { if (k.detail < 2) k.wbox('stone', w, 0, len, y1 - 0.34, y1 - 0.1, 0, 0.1, TRIM, 'k'); k.wbox('copper', w, 0, len, y1 - 0.12, y1 + 0.03, 0, 0.42, GUTTER, 'k'); }
}

/** Tiled plane; `ribbed` ones show their rows of tiles near by. */
const ribbed = (k: HallKit, ...p: V3[]): void => k.slope(p, TILE, 0.36);
const roof = (k: HallKit, ...p: V3[]): void => k.slope(p, TILE, 1e6);
const rp = (r: Range, a: number, c: number, y: number): V3 => (r.ax === 'u' ? [a, y, c] : [c, y, a]);

/** Both slopes of a range, its ridge, the verge over its free ends. */
function gabled(k: HallKit, r: Range, free: [boolean, boolean] = [false, true], over?: [number, number]): void {
  const m = mid(r), e = eaves(r), o = over ? -0.03 : 0.38, a = r.a - (free[0] ? 0.1 : 0), b = r.b + (free[1] ? 0.1 : 0), y = e + 0.1 - o * r.pitch;
  if (over) for (const [c, s] of [[r.c0, -1], [r.c1, 1]]) roof(k, rp(r, over[0], c, e + 0.11), rp(r, over[1], c, e + 0.11), rp(r, over[1], c + s * 0.38, e + 0.1 - 0.38 * r.pitch), rp(r, over[0], c + s * 0.38, e + 0.1 - 0.38 * r.pitch));
  roof(k, rp(r, a, r.c0 - o, y), rp(r, b, r.c0 - o, y), rp(r, b, m, r.ridge + 0.1), rp(r, a, m, r.ridge + 0.1)); roof(k, rp(r, a, r.c1 + o, y), rp(r, b, r.c1 + o, y), rp(r, b, m, r.ridge + 0.1), rp(r, a, m, r.ridge + 0.1));
  k.cap(rp(r, a, m, r.ridge + 0.1), rp(r, b, m, r.ridge + 0.1), TILE);
}

/** Wall of the range ending in a gable, seen from outside along `w`. */
function gable(k: HallKit, w: WallRef, r: Range, y0: number, ops: HallOpening[]): void {
  const L = r.c1 - r.c0, e = eaves(r), q = on(w); wall(k, w, L, y0, e, ops);
  k.poly('stone', [q(0, 0, e), q(L, 0, e), q(L / 2, 0, r.ridge + 0.05)], WALL);
  if (k.detail < 2) for (const s of [-1, 1]) { const a = s > 0 ? L + 0.1 : -0.1, p = (f: number, out: number, up: number): V3 => q(a + (L / 2 - a) * f, out, e - 0.04 + (r.ridge + 0.06 - e) * f + up), f: V3[] = [p(0, 0.1, -0.12), p(1, 0.1, -0.12), p(1, 0.1, 0.1), p(0, 0.1, 0.1)]; k.poly('tile', s > 0 ? [...f].reverse() : f, TILE, 0.85); }
}

/** Little pierced quatrefoil panel over a window. */
function pierced(k: HallKit, w: WallRef, s: number, y: number, r = 0.2): void {
  if (k.detail) { if (k.detail === 1) k.panel('stone', w, s - r * 1.6, s + r * 1.6, y - r * 0.8, y + r * 0.8, 0.01, 0xd2c3a6); return; }
  for (const [a, b] of [[0, 0], [-1.45, 0.85], [1.45, 0.85], [-1.45, -0.85], [1.45, -0.85]]) { const q = on(w), c = s + a * r, d = y + b * r, t = r * 0.42; k.poly('stone', [q(c - t, 0.008, d), q(c, 0.008, d - t), q(c + t, 0.008, d), q(c, 0.008, d + t)], 0x6b5b48); }
}

/** Chimney with a tiled cap and a lattice in its side. */
function chimney(k: HallKit, u: number, v: number, y0: number, y1: number, a = 0.85, b = 0.6): void {
  k.box('stone', u - a, u + a, y0, y1, v - b, v + b, WALL); const n = y1 + 0.5;
  roof(k, [u - a - 0.15, y1, v - b - 0.15], [u + a + 0.15, y1, v - b - 0.15], [u + a + 0.15, n, v], [u - a - 0.15, n, v]); roof(k, [u - a - 0.15, y1, v + b + 0.15], [u + a + 0.15, y1, v + b + 0.15], [u + a + 0.15, n, v], [u - a - 0.15, n, v]);
  for (const [w, l] of [[westWall(u - a, v - b), b * 2], [eastWall(u + a, v + b), b * 2], [southWall(u - a, v + b), a * 2], [northWall(u + a, v - b), a * 2]] as [WallRef, number][]) { if (k.detail === 2) continue; k.panel('stone', w, 0.22, l - 0.22, y1 - 0.75, y1 - 0.2, 0.01, 0x4a3f36); if (!k.detail) for (let i = 1; i < 5; i++) k.panel('tile', w, 0.22 + ((l - 0.44) * i) / 5 - 0.03, 0.22 + ((l - 0.44) * i) / 5 + 0.03, y1 - 0.75, y1 - 0.2, 0.02, 0xa8604a); }
  for (const [w, l] of [[westWall(u - a, v - b), b * 2], [eastWall(u + a, v + b), b * 2]] as [WallRef, number][]) { const q = on(w); k.poly('stone', [q(0, 0, y1), q(l, 0, y1), q(l / 2, 0, n)], WALL); }
}

/** Canted end bay of a range with its lattice windows and hipped tile cap; wall `w` is the gable it stands before. */
function apse(k: HallKit, w: WallRef, sc: number, y0: number, eave: number, ys: number[]): void {
  const half = 1.7, cant = 1.15, pr = 2.45, q = on(w), fs = facets(w, sc, half, cant, pr, 1.3);
  fs.forEach(({ w: f, len }, i) => { const win = i >= 1 && i <= 3; wall(k, f, len, y0, eave, win ? ys.map((y) => sash(len / 2, y, 0.95)) : [], {}); k.wbox('copper', f, -0.1, len + 0.1, eave - 0.12, eave + 0.02, 0, 0.3, GUTTER, 'k'); if (win && k.detail < 2) for (const s of i === 2 ? [0.6, len / 2, len - 0.6] : [len / 2]) lattice(k, f, s, eave - 1.7, 0.5, 1.15); });
  const o = 0.35, P: V3[] = [q(sc - half - cant - o, 0, eave), q(sc - half - cant - o, 1.35, eave), q(sc - half - 0.15, pr + o, eave), q(sc + half + 0.15, pr + o, eave), q(sc + half + cant + o, 1.35, eave), q(sc + half + cant + o, 0, eave)], r0 = q(sc - half * 0.5, 0.9, eave + 1.25), r1 = q(sc + half * 0.5, 0.9, eave + 1.25), b0 = q(sc - half * 0.5, 0, eave + 1.25), b1 = q(sc + half * 0.5, 0, eave + 1.25);
  roof(k, P[0], P[1], r0, b0); roof(k, P[1], P[2], r0); roof(k, P[2], P[3], r1, r0); roof(k, P[3], P[4], r1); roof(k, P[4], P[5], b1, r1); k.upPoly('tile', [b0, r0, r1, b1], TILE);
}

/** Pierced stone screen in a small window. */
function lattice(k: HallKit, w: WallRef, s: number, y: number, wd: number, h: number, arch = false): void {
  if (k.detail === 2) return;
  k.panel('stone', w, s - wd / 2, s + wd / 2, y, y + h, 0.012, 0xcfc0a4); const n = Math.max(2, Math.round(wd / 0.24)), m = Math.round(h / 0.24);
  if (k.detail === 0) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const c = s - wd / 2 + ((i + 0.5) * wd) / n, d = y + ((j + 0.5) * h) / m, t = 0.07; k.panel('stone', w, c - t, c + t, d - t, d + t, 0.018, 0x5a4c3d); }
  if (arch) { const q = on(w); k.poly('stone', [q(s - wd / 2, 0.012, y + h), q(s + wd / 2, 0.012, y + h), q(s + wd * 0.3, 0.012, y + h + wd * 0.4), q(s, 0.012, y + h + wd * 0.5), q(s - wd * 0.3, 0.012, y + h + wd * 0.4)], 0x8d7d66); if (!k.detail) k.wbox('stone', w, s - wd / 2 - 0.15, s + wd / 2 + 0.15, y + h * 0.62, y + h * 0.62 + 0.09, 0, 0.07, TRIM, 'k'); }
}

/** Long range west and east of the belfry's south side: arched windows in sunk panels under a small corbel table. */
function arcadeRow(k: HallKit, w: WallRef, len: number, y0: number, r: Range, low: number[]): void {
  const e = eaves(r), n = 4, ss = pairs(len, n, 2.15), arches = ss.map((s) => ({ ...sash(s, 24.95, 1.26, 2.05), arch: true }));
  wall(k, w, len, y0, e, [...arches, ...rows(ss, low)], { gutter: true });
  if (k.detail === 2) return;
  for (let i = 0; i < n; i++) {
    const c = ((i + 0.5) * len) / n, a = c - 2.3, b = c + 2.3;
    k.wbox('stone', w, a, b, e - 3.5, e - 3.34, 0, 0.09, TRIM, 'k'); k.wbox('stone', w, a, b, e - 0.78, e - 0.62, 0, 0.1, TRIM, 'k');
    for (const s of [a, b]) k.wbox('stone', w, s - 0.05, s + 0.05, e - 3.34, e - 0.62, 0, 0.06, TRIM, 'k');
    if (k.detail === 0) { for (let j = 0; j < 14; j++) k.wbox('stone', w, a + 0.12 + j * 0.33, a + 0.26 + j * 0.33, e - 0.98, e - 0.78, 0, 0.09, TRIM, 'k'); k.wbox('stone', w, a + 0.06, b - 0.06, e - 1.75, e - 1.68, 0, 0.05, TRIM, 'k'); }
    if (i + 1 < n) k.wbox('stone', w, b + 0.1, a + len / n - 0.1, e - 1.05, e - 0.96, 0, 0.06, TRIM, 'k');
  }
}

export function spine(k: HallKit): void {
  const { belfryS: S, north: N, north2: M, stub: B } = R, low = [21.85, 18.83, 15.82, 12.8, 9.8];
  arcadeRow(k, westWall(U0, S.a), S.b - S.a, 4.2, S, low); arcadeRow(k, eastWall(U1, S.b), S.b - S.a, 9.3, S, low); gabled(k, S, [false, false]);
  // north range and its lower end
  const Ln = N.b - N.a, sn = [1.95, 4.2, 8.1, 10.3, 14.2, 16.3], e = eaves(N);
  const wn = westWall(U0, N.a), en = eastWall(U1, N.b);
  wall(k, wn, Ln, 8.8, e, rows(sn, low), { gutter: true }); wall(k, en, Ln, 4.5, e, rows(sn.map((s) => Ln - s), low), { gutter: true });
  for (const w of [wn, en]) for (const s of sn) pierced(k, w, w === wn ? s : Ln - s, e - 0.78); leader(k, wn, 0.2, 9, e, GUTTER); gabled(k, N, [true, false]);
  gable(k, northWall(U1, N.a), N, 20, []);
  const Lm = M.b - M.a, sm = pairs(Lm, 2, 2.2), em = eaves(M);
  wall(k, westWall(U0, M.a), Lm, 0, em, rows(sm, [18.83, 15.82, 12.8, 9.8]), { gutter: true }); wall(k, eastWall(U1, M.b), Lm, 6, em, rows(sm, [18.83, 15.82, 12.8, 9.8]), { gutter: true });
  gable(k, northWall(U1, M.a), M, 4, rows([1.6, U1 - U0 - 1.6], [18.83, 15.82, 12.8])); gabled(k, M, [true, false]); apse(k, northWall(U1, M.a), mid(M) - U0, 4, em - 0.1, [15.82, 12.8]);
  // pierced vault of the vent on the north ridge
  k.box('stone', 3.4, 4.6, 26, 28.5, -26.2, -25.0, WALL); if (k.detail < 2) for (const s of [0, 90]) k.sub(4, -25.6, s, () => { for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 6, b = ((i + 1) * Math.PI) / 6, p = (t: number, r: number, z: number): V3 => [r * Math.cos(t), 28.5 + 1.15 * Math.sin(t) * (r / 0.6), z]; for (const z of [-0.4, 0.4]) { k.quad('stone', p(a, 0.44, z), p(a, 0.6, z), p(b, 0.6, z), p(b, 0.44, z), WALL); k.quad('stone', p(b, 0.44, z), p(b, 0.6, z), p(a, 0.6, z), p(a, 0.44, z), WALL); } k.upPoly('stone', [p(a, 0.6, -0.4), p(b, 0.6, -0.4), p(b, 0.6, 0.4), p(a, 0.6, 0.4)], WALL); } });
  // south tower
  const L = TS.v1 - TS.v0, W = U1 - U0, c3 = [L / 2 - 2.25, L / 2, L / 2 + 2.25], t3 = [W / 2 - 2.25, W / 2, W / 2 + 2.25], sides: [WallRef, number, number, number[], number[]][] = [[westWall(U0, TS.v0), L, 15.8, c3, [25.05, 21.95, 18.9]], [southWall(U0, TS.v1), W, 24, t3, []], [eastWall(U1, TS.v1), L, 27.5, c3, []], [northWall(U1, TS.v0), W, 27.5, t3, []]];
  for (const [w, len, y0, ss, ys] of sides) {
    wall(k, w, len, y0, TS.eave, rows(ss, ys), { gutter: true }); if (w === sides[3][0] || w === sides[2][0]) continue;
    for (const s of ss) { lattice(k, w, s + 0.08, 28.55, 0.8, 1.2); if (k.detail < 2) { k.wbox('stone', w, s - 0.5, s + 0.55, 28.1, 28.4, 0, 0.1, TRIM, 'k'); k.panel('stone', w, s - 0.48, s - 0.34, 28.4, 29.85, 0.014, 0xb9a98c); } } if (k.detail < 2) k.wbox('stone', w, ss[0], ss[2], 29.4, 29.52, 0, 0.07, TRIM, 'k');
  }
  const o = 0.42, a = U0 - o, b = U1 + o, c = TS.v0 - o, d = TS.v1 + o, y = TS.eave + 0.02, A: V3 = [T.u, TS.apex, (c + d) / 2]; roof(k, [a, y, c], [b, y, c], A); roof(k, [a, y, d], [b, y, d], A); roof(k, [a, y, c], [a, y, d], A); roof(k, [b, y, c], [b, y, d], A); for (const p of [[a, c], [b, c], [a, d], [b, d]]) k.cap([p[0], y, p[1]], A, TILE);
  // stub to the alley
  const eb = eaves(B); gable(k, southWall(U0, B.b), B, 3, rows(t3, ROWS)); wall(k, westWall(U0, B.a), B.b - B.a, 3, eb, [], { gutter: true }); wall(k, eastWall(U1, B.b), B.b - B.a, 4, eb, [], { gutter: true }); gabled(k, B);
}

/** Belfry: square shaft, corner turrets with tiled caps, arched openings under scrolled gables, octagon and dome. */
export function belfry(k: HallKit): void {
  const W = U1 - U0, L = T.v1 - T.v0, { u: cu, v: cv, ledge, floor, stage, half: h, face, oct } = T;
  const shaft: [WallRef, number, number, number[]][] = [[westWall(U0, T.v0), L, 8.4, [27.15, 24.1, 21.05, 18.45]], [northWall(U1, T.v0), W, 8.4, [27.6, 24.6]], [eastWall(U1, T.v1), L, 27.5, []], [southWall(U0, T.v1), W, 8.4, []]];
  for (const [w, len, y0, ys] of shaft) wall(k, w, len, y0, ledge, ys.map((y) => sash(len / 2, y, 1.25, 1.75)), {});
  if (k.detail === 0) { const [w, len] = shaft[0]; ashlar(k, w, 0, len, 15, ledge, 0.62, 99, [27.15, 24.1, 21.05, 18.45].map((y) => sash(len / 2, y, 1.25, 1.75)), JOINT, 0.005); }
  k.hpoly('stone', [[U0, T.v0], [U1, T.v0], [U1, T.v1], [U0, T.v1]], [], ledge, TRIM);
  // turrets
  const s = 2.9;
  for (const a of [0, 1]) for (const b of [0, 1]) {
    const u0 = a ? U1 - s : U0, v0 = b ? T.v1 - s : T.v0, u1 = u0 + s, v1 = v0 + s, y = 32.35, m: V3 = [u0 + s / 2, 33.45, v0 + s / 2], o = 0.22;
    for (const [w] of [[westWall(u0, v0)], [southWall(u0, v1)], [eastWall(u1, v1)], [northWall(u1, v0)]] as [WallRef][]) { k.quad('stone', on(w)(0, 0, ledge), on(w)(s, 0, ledge), on(w)(s, 0, y), on(w)(0, 0, y), WALL); lattice(k, w, s / 2, 29.95, 0.5, 1.35, true); if (k.detail < 2) k.wbox('stone', w, -0.06, s + 0.06, y - 0.16, y, 0, 0.08, TRIM, 'k'); }
    const c: V3[] = [[u0 - o, y, v0 - o], [u1 + o, y, v0 - o], [u1 + o, y, v1 + o], [u0 - o, y, v1 + o]]; c.forEach((p, i) => { ribbed(k, p, c[(i + 1) % 4], m); k.cap(p, m, TILE, 0.2, 0.1); });
  }
  // four arched faces with their gables
  k.box('stone', cu - h, cu + h, ledge, floor, cv - h, cv + h, TRIM); k.hpoly('stone', [[cu - oct, cv - oct], [cu + oct, cv - oct], [cu + oct, cv + oct], [cu - oct, cv + oct]], [], stage - 0.1, 0x8f846f, true);
  const walls: WallRef[] = [westWall(cu - face, cv - h), southWall(cu - h, cv + face), eastWall(cu + face, cv + h), northWall(cu + h, cv - face)], th = 0.85;
  walls.forEach((w) => {
    const q = on(w), n: V3 = [-w.dir[1], 0, w.dir[0]], A = { half: 0.78, foot: floor, spring: 34.27, rise: 0.78 };
    for (const [x, sc] of [[0, 2.5], [h, 1.2]]) {
      archedWall(k, { p0: at(w, x, 0), dir: w.dir }, h, floor, stage, { s: sc, ...A }, th, ST, 0);
      const back: WallRef = { p0: at(w, x + h, -th), dir: [-w.dir[0], -w.dir[1]] }; archedWall(k, back, h, floor, stage, { s: h - sc, ...A }, 0.01, { ...ST, wall: 0xc9bb9f }, 0);
      const c = x + sc; if (k.detail < 2) { k.wbox('metal', w, c - 0.78, c + 0.78, floor + 0.95, floor + 1.0, -0.25, -0.2, IRON, ''); if (!k.detail) for (let i = 1; i < 9; i++) k.panel('metal', w, c - 0.78 + i * 0.173 - 0.012, c - 0.78 + i * 0.173 + 0.012, floor, floor + 0.95, -0.2, IRON); }
    }
    // impost over the middle pier, sloping sill
    if (k.detail < 2) k.wbox('stone', w, h - 0.5, h + 0.5, 33.75, 33.95, -0.4, 0.07, TRIM, '');
    k.quad('stone', q(0, 0.42, ledge), q(2 * h, 0.42, ledge), q(2 * h, 0, floor), q(0, 0, floor), TRIM);
    // scrolled gable: shoulders, step, round head
    const sh = new THREE.Shape(), z = stage, R0 = 1.55, st = 2.35; sh.moveTo(0, z); sh.lineTo(2 * h, z); sh.lineTo(2 * h, z + 0.12); sh.lineTo(h + st, z + 0.12); sh.lineTo(h + st, z + 0.72); sh.lineTo(h + R0, z + 0.72); sh.absarc(h, z + 0.72, R0, 0, Math.PI, false); sh.lineTo(h - st, z + 0.72); sh.lineTo(h - st, z + 0.12); sh.lineTo(0, z + 0.12);
    const g = new THREE.ShapeGeometry(sh, k.detail === 2 ? 4 : 10); k.flat('stone', g, (x, y) => q(x, 0, y), n, WALL); g.dispose();
    const seg = k.detail === 2 ? 5 : 12, top: [number, number][] = [[2 * h, z + 0.12], [h + st, z + 0.12], [h + st, z + 0.72], [h + R0, z + 0.72], ...Array.from({ length: seg + 1 }, (_, i): [number, number] => [h + R0 * Math.cos((i * Math.PI) / seg), z + 0.72 + R0 * Math.sin((i * Math.PI) / seg)]), [h - R0, z + 0.72], [h - st, z + 0.72], [h - st, z + 0.12], [0, z + 0.12]];
    for (let i = 1; i < top.length; i++) { const [a, ya] = top[i - 1], [b, yb] = top[i]; if (a === b && ya === yb) continue; k.quad('stone', q(a, 0.07, ya), q(a, -th - 0.6, ya), q(b, -th - 0.6, yb), q(b, 0.07, yb), TRIM); if (k.detail < 2) k.quad('stone', q(a, 0.07, ya - 0.14), q(a, 0.07, ya), q(b, 0.07, yb), q(b, 0.07, yb - 0.14), TRIM); }
    if (k.detail < 2) { k.panel('stone', w, h - 0.28, h + 0.28, 35.85, 37.15, 0.01, 0x75664f); const c = Array.from({ length: 7 }, (_, i): V3 => q(h + 0.28 * Math.cos((i * Math.PI) / 6), 0.01, 37.15 + 0.28 * Math.sin((i * Math.PI) / 6))); k.poly('stone', c, 0x75664f); k.wbox('stone', w, h - 0.5, h - 0.28, 36.75, 36.87, 0, 0.07, TRIM, 'k'); k.wbox('stone', w, h + 0.28, h + 0.5, 36.75, 36.87, 0, 0.07, TRIM, 'k'); }
    // returns to the octagon
    for (const e of [0, 2 * h]) { const d = face - (oct * Math.SQRT2 - h), p: V3[] = [q(e, 0, ledge), q(e, -d, ledge), q(e, -d, z + 0.12), q(e, 0, z + 0.12)]; k.poly('stone', e ? p : [...p].reverse(), WALL, 0.96); }
  });
  // octagon
  const p = (i: number, y: number): V3 => { const t = ((i + 0.5) / 8) * Math.PI * 2, e = oct / Math.cos(Math.PI / 8); return [cu + e * Math.cos(t), y, cv - e * Math.sin(t)]; };
  for (let i = 0; i < 8; i++) k.quad('stone', p(i, i % 2 ? stage : ledge), p(i + 1, i % 2 ? stage : ledge), p(i + 1, T.top), p(i, T.top), WALL, i % 2 ? 1 : 0.99);
  k.upPoly('stone', Array.from({ length: 8 }, (_, i) => p(i, T.top)), TRIM); if (k.detail < 2) octagon(k, cu, cv, oct + 0.05, oct + 0.05, T.top - 0.12, T.top + 0.02, TRIM);
  octagon(k, cu, cv, 4.3, 4.3, T.top, 40.95, WALL); const n = k.detail === 0 ? 10 : 6; k.lathe('stone', cu, 40.95, cv, Array.from({ length: n + 1 }, (_, i): [number, number] => [4.08 * Math.cos((i * Math.PI) / 2 / n), 3.55 * Math.sin((i * Math.PI) / 2 / n)]), 0xe0cba8, [40, 24, 12][k.detail]);
}

export function eastRanges(k: HallKit): void {
  const { east: A, east2: B, south: S, south2: D, south3: E } = R, low = [24.9, ...ROWS];
  const len = A.b - A.a, pa = pairs(len, 4), cut = (ys: number[], n: number) => ys.slice(0, n);
  wall(k, northWall(A.b, A.c0), len, 6, eaves(A), rows(pa, cut(low, 6)), { gutter: true }); wall(k, southWall(A.a, A.c1), len, 4.2, eaves(A), rows(pa, cut(low, 7)), { gutter: true }); gabled(k, A);
  gable(k, eastWall(A.b, A.c1), A, 24.5, []);
  const lb = B.b - B.a, pb = [1.6, 3.8]; wall(k, northWall(B.b, B.c0), lb, 8, eaves(B), rows(pb, ROWS.slice(0, 4)), { gutter: true }); wall(k, southWall(B.a, B.c1), lb, 7, eaves(B), rows(pb, ROWS.slice(0, 4)), { gutter: true }); gabled(k, B);
  gable(k, eastWall(B.b, B.c1), B, 8, rows([1.7, B.c1 - B.c0 - 1.7], ROWS.slice(0, 4))); apse(k, eastWall(B.b, B.c1), (B.c1 - B.c0) / 2, 8, eaves(B) - 0.05, ROWS.slice(1, 4));
  const ls = S.b - S.a, ld = D.b - D.a, ps = pairs(ls, 1), pd = pairs(ld, 3);
  wall(k, northWall(S.b, S.c0), ls, 9.3, eaves(S), rows(ps, cut(low, 6)), { gutter: true }); wall(k, southWall(S.a, S.c1), ls, 4, eaves(S), rows(ps, low.slice(0, 7)), { gutter: true }); gabled(k, S); gable(k, eastWall(S.b, S.c1), S, 24.5, []);
  wall(k, northWall(D.b, D.c0), ld, 4, eaves(D), rows(pd, ROWS.slice(0, 6)), { gutter: true }); wall(k, southWall(D.a, D.c1), ld, 4.5, eaves(D), rows(pd, ROWS.slice(0, 5)), { gutter: true }); gabled(k, D); gable(k, eastWall(D.b, D.c1), D, 21.5, []);
  wall(k, northWall(E.b, E.c0), lb, 7, eaves(E), rows(pb, ROWS.slice(1, 4)), { gutter: true }); wall(k, southWall(E.a, E.c1), lb, 6.5, eaves(E), rows(pb, ROWS.slice(1, 4)), { gutter: true }); gabled(k, E);
  gable(k, eastWall(E.b, E.c1), E, 7.5, rows([1.7, E.c1 - E.c0 - 1.7], ROWS.slice(1, 4))); apse(k, eastWall(E.b, E.c1), (E.c1 - E.c0) / 2, 7.5, eaves(E) - 0.05, ROWS.slice(2, 4));
  chimney(k, 12.2, -2.0, 28, 32.4); chimney(k, 22, 32.2, 25.5, 28.9);
  // dining room under its roof terrace
  const w = eastWall(19.1, 24.6), l = 22.7; wall(k, w, l, 3.8, 9.7, Array.from({ length: 5 }, (_, i) => ({ s0: 1.3 + i * 4.4, s1: 3.8 + i * 4.4, y0: 5.0, y1: 8.7, arch: true }))); k.hpoly('paving', [[U1, 1.9], [19.1, 1.9], [19.1, 24.6], [U1, 24.6]], [], 9.65, 0xb4785f);
  k.wbox('stone', w, 0, l, 9.65, 10.35, -0.25, 0, WALL, 'b'); if (k.detail < 2) k.wbox('stone', w, 0, l, 10.35, 10.45, -0.3, 0.06, TRIM, '');
}

/** Scrolled round window of the two gables to the street. */
function oculus(k: HallKit, w: WallRef, s: number, y: number): void {
  const q = on(w), n = k.detail === 0 ? 18 : 8, r = 0.72, ring = (a: number, o: number): V3 => q(s + o * Math.cos(a), o > r ? 0.1 : 0.02, y + o * Math.sin(a)), z = (p: number) => (p * Math.PI * 2) / n;
  k.poly('glassDark', Array.from({ length: n }, (_, i) => q(s + r * Math.cos(z(i)), 0.02, y + r * Math.sin(z(i)))), 0xffffff); if (k.detail === 2) return;
  for (let i = 0; i < n; i++) { const a = z(i), b = z(i + 1), R0 = (t: number) => 0.98 + 0.12 * Math.abs(Math.cos(2 * t)); k.quad('stone', ring(a, r), ring(b, r), ring(b, R0(b)), ring(a, R0(a)), TRIM, i < n / 2 ? 1.02 : 0.93); }
  for (const e of [-1, 1]) { k.wbox('stone', w, s + e * 1.02 - 0.16, s + e * 1.02 + 0.16, y + 0.18, y + 0.42, 0, 0.14, TRIM, 'k'); k.wbox('stone', w, s + e * 0.98 - 0.13, s + e * 0.98 + 0.13, y - 0.62, y - 0.4, 0, 0.12, TRIM, 'k'); }
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 6, b = ((i + 1) * Math.PI) / 6, p = (t: number, o: number, d: number): V3 => q(s + o * Math.cos(t), d, y + 0.72 + o * 0.75 * Math.sin(t)); k.quad('stone', p(a, 0.5, 0.12), p(a, 0.72, 0.14), p(b, 0.72, 0.14), p(b, 0.5, 0.12), TRIM); k.quad('stone', p(a, 0.72, 0.14), p(a, 0.72, 0), p(b, 0.72, 0), p(b, 0.72, 0.14), TRIM); }
  if (!k.detail) for (let i = -3; i <= 3; i++) { const h = Math.sqrt(r * r - (i * 0.19) ** 2); k.panel('metal', w, s + i * 0.19 - 0.018, s + i * 0.19 + 0.018, y - h, y + h, 0.06, IRON); }
}

/** Wrought grille standing before a window, with its crest. */
function grille(k: HallKit, w: WallRef, s: number, y0: number, y1: number, half: number): void {
  if (k.detail === 2) return;
  const n = 8, c = IRON;
  for (let i = 0; i <= n; i++) { const x = s - half + (2 * half * i) / n; k.panel('metal', w, x - 0.014, x + 0.014, y0, y1 + (k.detail ? 0 : [0.3, 0.1, 0.35, 0.15, 0.6][Math.min(i, n - i)]), 0.18, c); }
  for (const y of [y0, (y0 + y1) / 2, y1]) k.wbox('metal', w, s - half - 0.05, s + half + 0.05, y - 0.02, y + 0.02, 0, 0.2, c, 'k');
  if (!k.detail) for (const e of [-1, 1]) for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3, b = ((i + 1) * Math.PI) / 3, q = on(w), p = (t: number, o: number): V3 => q(s + e * half * 0.5 + o * Math.cos(t), 0.19, y1 + 0.24 + o * Math.sin(t)); k.quad('metal', p(a, 0.13), p(a, 0.17), p(b, 0.17), p(b, 0.13), c); }
}

/** The house on the avenue: two gabled wings, the long front between them with its balcony, the ranges round the court. */
export function streetSide(k: HallKit): void {
  const { front: D, courtN: N, courtS: S, wingN: A, wingS: C } = R, e = eaves(D), ys = [12.65, 9.65];
  // long front over the entrance, behind it the court
  const w = westWall(-34.7, A.c1), L = C.c0 - A.c1, ws = Array.from({ length: 8 }, (_, i) => 1.4 + i * 2.83), bal = [5.2, 17.45];
  wall(k, w, L, 8.2, e, [...rows([ws[0], ws[1], ws[6], ws[7]], [ys[0]]), ...ws.slice(2, 6).map((s): HallOpening => ({ s0: s - 0.55, s1: s + 0.55, y0: 12.15, y1: 14.2 })), ...rows(ws, [ys[1]])], { gutter: true, boards: true });
  wall(k, eastWall(-20.9, S.c0), S.c0 - N.c1, 8.5, eaves(D), rows(pairs(S.c0 - N.c1, 4), ys), { gutter: true }); gabled(k, D, [false, false], [N.c1, S.c0]);
  for (const s of [0.15, L - 0.15]) leader(k, w, s, 8.5, e, GUTTER);
  // balcony: beams, floor, turned posts, lilac rail, its own run of tiles
  const [b0, b1] = bal, out = 1.5, fl = 12.1, q = on(w), by = e - 0.62, n = 4, post = (i: number) => b0 + 0.12 + ((b1 - b0 - 0.24) * i) / n;
  k.wbox('stone', w, b0, b1, fl - 0.2, fl, 0, out + 0.08, TRIM, 'k'); ribbed(k, q(b0 - 0.35, out + 0.45, by), q(b1 + 0.35, out + 0.45, by), q(b1 + 0.35, -0.1, e + 0.16), q(b0 - 0.35, -0.1, e + 0.16)); if (k.detail < 2) k.wbox('copper', w, b0 - 0.35, b1 + 0.35, by - 0.14, by, out + 0.4, out + 0.52, GUTTER, '');
  k.poly('wood', [q(b0 - 0.3, 0, e - 0.02), q(b1 + 0.3, 0, e - 0.02), q(b1 + 0.3, out + 0.4, by - 0.08), q(b0 - 0.3, out + 0.4, by - 0.08)], BEAM, 0.8); k.wbox('wood', w, b0, b1, by - 0.12, by + 0.06, out - 0.1, out + 0.06, LILAC, '');
  for (let i = 0; i <= n; i++) {
    const s = post(i), [u, , v] = q(s, out - 0.03, 0); k.column('wood', u, v, fl, by - 0.1, 0.085, 0.07, LILAC, k.detail ? 4 : 8); if (k.detail < 2) { k.wbox('wood', w, s - 0.5, s + 0.5, by - 0.28, by - 0.12, out - 0.09, out + 0.03, LILAC, ''); k.wbox('wood', w, s - 0.28, s + 0.28, by - 0.42, by - 0.28, out - 0.09, out + 0.03, LILAC, ''); k.wbox('stone', w, s - 0.12, s + 0.12, fl - 0.52, fl - 0.2, 0, out * 0.95, TRIM, 'k'); k.wbox('stone', w, s - 0.12, s + 0.12, fl - 0.8, fl - 0.52, 0, out * 0.5, TRIM, 'k'); }
  }
  if (k.detail < 2) { k.wbox('wood', w, b0, b1, fl + 0.9, fl + 0.97, out - 0.07, out + 0.01, LILAC, ''); for (const s of [b0 + 0.06, b1 - 0.06]) { const r = (s < 8 ? wallAB(at(w, s, 0), at(w, s, out)) : wallAB(at(w, s, out), at(w, s, 0))).w; k.wbox('wood', r, 0, out, fl + 0.9, fl + 0.97, -0.04, 0.04, LILAC, ''); for (let i = 1; i < 6; i++) k.wbox('wood', r, i * 0.25 - 0.02, i * 0.25 + 0.02, fl, fl + 0.9, -0.02, 0.02, LILAC, 'tb'); } }
  if (k.detail === 0) { const m = 62; for (let i = 1; i < m; i++) { const s = b0 + ((b1 - b0) * i) / m; k.wbox('wood', w, s - 0.022, s + 0.022, fl, fl + 0.9, out - 0.05, out - 0.01, LILAC, 'tb'); } for (let i = 0; i < 24; i++) { const s = b0 + 0.3 + i * 0.51; k.wbox('wood', w, s - 0.06, s + 0.06, fl - 0.36, fl - 0.2, 0, out - 0.1, BEAM, 'tk'); } } else if (k.detail === 1) k.panel('wood', w, b0, b1, fl + 0.05, fl + 0.85, out - 0.06, 0xb3a59d);
  // ranges north and south of the court
  const ln = U0 - N.a, pn = pairs(ln, 5), cs = pairs(U0 + 20.9, 3);
  wall(k, northWall(U0, N.c0), ln, 4.8, eaves(N), rows(pn, ys), { gutter: true }); wall(k, southWall(-20.9, N.c1), U0 + 20.9, 8.4, eaves(N), rows(cs, ys), { gutter: true }); gabled(k, N, [true, false]); gable(k, westWall(N.a, N.c0), N, 12, []);
  wall(k, northWall(U0, S.c0), U0 + 20.9, 8.4, eaves(S), rows(cs, ys), { gutter: true });
  const sw = (a: number, b: number, z: number, y1: number, ss: number[]) => wall(k, southWall(a, z), b - a, -0.6, y1, [...rows(ss, [12.65, 9.65, 6.65]), ...ss.map((s) => sash(s, 3.5, 1.18, 1.75)), ...(a < -30 ? ss.map((s) => sash(s, 0.75, 1.18, 1.5)) : [])], { gutter: true });
  sw(S.a, -19.8, S.c1, eaves(S), pairs(14.9, 3)); sw(-19.8, -4.3, 38, 15.55, pairs(15.5, 3)); sw(-4.3, U0, S.c1, eaves(S), []); for (const [a, b] of [[westWall(-19.8, S.c1), 1.3], [eastWall(-4.3, 38), 1.3]] as [WallRef, number][]) wall(k, a, b, 0, 15.8, []);
  gabled(k, S, [true, false]); roof(k, [-20.1, 15.55, 38.35], [-4, 15.55, 38.35], [-4, 16.15, 36.4], [-20.1, 16.15, 36.4]); gable(k, westWall(S.a, S.c0), S, 12, []);
  chimney(k, -33.9, mid(N), 17, 20.4, 0.6, 0.8); chimney(k, -33.9, mid(S), 17, 20.2, 0.6, 0.8);
  // gabled wings
  for (const [r, sN, cafe] of [[A, false, true], [C, true, false]] as [Range, boolean, boolean][]) {
    const g = westWall(r.a, r.c0), Lw = r.c1 - r.c0, c = Lw / 2, x3 = [c - 3.2, c, c + 3.2], mids = x3.map((s) => ({ ...sash(s, 5.0, 1.2, 2.1), depth: 0.4 })), lows = cafe ? [] : x3.map((s) => ({ ...sash(s, 0.75, 1.25, 2.5), depth: 0.4 }));
    wall(k, g, Lw, -0.6, eaves(r), [...mids, ...lows], { boards: true }); const qg = on(g); k.poly('stone', [qg(0, 0, eaves(r)), qg(Lw, 0, eaves(r)), qg(c, 0, r.ridge + 0.05)], WALL);
    if (k.detail < 2) for (const s of [-1, 1]) { const a = s > 0 ? Lw + 0.1 : -0.1, p = (f: number, o: number, up: number): V3 => qg(a + (c - a) * f, o, eaves(r) - 0.04 + (r.ridge + 0.06 - eaves(r)) * f + up), f: V3[] = [p(0, 0.14, -0.12), p(1, 0.14, -0.12), p(1, 0.14, 0.12), p(0, 0.14, 0.12)]; k.poly('tile', s > 0 ? [...f].reverse() : f, TILE, 0.85); }
    oculus(k, g, c, 10.6); gabled(k, r); if (!cafe) for (const s of x3) grille(k, g, s, 0.7, 3.3, 0.72);
    const lr = r.b - r.a, u3 = [1.5, 4, 6.5]; wall(k, southWall(r.a, r.c1), lr, sN ? -0.6 : 8.6, eaves(r), [...rows(u3, [9.75]), ...(sN ? [...rows(u3, [5.2]), ...rows(u3, [0.9])] : [])], { gutter: true }); wall(k, northWall(r.b, r.c0), lr, sN ? 8.6 : 7.5, eaves(r), rows(u3, [9.75]), { gutter: true });
  }
  // low pieces between the wings and the entrance
  const shed = (z0: number, z1: number, hi: number, lo: number, south: boolean) => {
    const a = -42.7, b = -34.7, g = westWall(a, z0), l = z1 - z0, qg = on(g); wall(k, g, l, -0.6, lo, [sash(l / 2, 1.9, 1.0, 1.9)], {}); k.poly('stone', south ? [qg(0, 0, lo), qg(l, 0, lo), qg(0, 0, hi)] : [qg(0, 0, lo), qg(l, 0, lo), qg(l, 0, hi)], WALL);
    const s = south ? southWall(a, z1) : northWall(b, z0); wall(k, s, b - a, -0.6, lo, [sash(south ? 1.6 : b - a - 1.6, 2.6, 1.05, 1.7)], { gutter: true }); grille(k, s, south ? 1.6 : b - a - 1.6, 2.45, 4.35, 0.7); grille(k, g, l / 2, 1.8, 3.85, 0.65); pierced(k, g, l / 2, lo - 1.1, 0.26); pierced(k, s, south ? 1.6 : b - a - 1.6, lo - 1.4, 0.26);
    const z = south ? z1 + 0.4 : z0 - 0.4, y = south ? z0 : z1; ribbed(k, [a - 0.1, lo - 0.02, z], [b, lo - 0.02, z], [b, hi + 0.08, y], [a - 0.1, hi + 0.08, y]);
  };
  shed(A.c1, 5.5, 9.4, 8.0, true); shed(21.3, C.c0, 9.3, 8.0, false);
}

/** Entrance between the wings: glass doors, the name under the eaves, brick steps, planters, the cafe's glass front. */
export function entrance(k: HallKit): void {
  const { u, v0, v1, floor, eave, back, land } = ENT, w = westWall(u, v0), L = v1 - v0, q = on(w);
  const glass = (a: number, b: number, y0: number, y1: number): HallOpening => ({ s0: a, s1: b, y0, y1, depth: 0.2, lit: true });
  k.alwaysLit = 'mixed'; wall(k, w, L, -0.2, eave, [glass(1.3, 4.35, 2.2, 4.75), glass(5.75, 9.1, 1.25, 4.75), glass(10.6, 14.1, 2.2, 4.75)], { plain: true }); k.alwaysLit = false;
  if (k.detail < 2) for (const [a, b, y, m] of [[1.3, 4.35, 2.2, [2.05, 3.55]], [5.75, 9.1, 4.0, [6.6, 8.3]], [10.6, 14.1, 2.2, [11.35, 13.35]]] as [number, number, number, number[]][]) { for (const s of [a, ...m, b - 0.08]) k.wbox('metal', w, s, s + 0.08, y, 4.75, -0.19, -0.1, SASH, 'k'); for (const z of [y, 4.1, 4.67]) k.wbox('metal', w, a, b, z, z + 0.08, -0.19, -0.1, SASH, 'k'); }
  k.wbox('stone', w, 0.4, L - 0.4, 4.85, 4.95, 0, 0.06, TRIM, 'k');
  const word = '*INTERNATIONAL*HOUSE*', pitch = (L - 2.2) / (word.length - 1); [...word].forEach((c, i) => { const s = 1.1 + i * pitch; if (c === '*') { if (k.detail < 2) k.panel('stone', w, s - 0.05, s + 0.05, 5.17, 5.27, 0.02, 0xa08a55); } else lettering(k, w, s, 5.07, c, 0.3, 0xa08a55, 0.02, 0.12); });
  ribbed(k, q(-0.1, 0.55, eave - 0.1), q(L + 0.1, 0.55, eave - 0.1), q(L + 0.1, -4.5, back + 0.05), q(-0.1, -4.5, back + 0.05)); k.wbox('copper', w, 0, L, eave - 0.22, eave - 0.06, 0.4, 0.58, GUTTER, '');
  k.wbox('wood', w, 0, L, eave - 0.1, eave, 0, 0.45, BEAM, 'k'); if (!k.detail) for (let i = 0; i < 34; i++) k.wbox('wood', w, 0.3 + i * 0.46, 0.44 + i * 0.46, eave - 0.26, eave - 0.1, 0, 0.42, BEAM, 'tk');
  // vestibule
  const [a, b, d, h] = [4.75, 10.05, 1.35, 3.95]; k.wbox('metal', w, a, b, h - 0.28, h, 0, d, SASH, 'k'); k.wbox('metal', w, a, b, 3.2, 3.3, d - 0.08, d, SASH, ''); k.wbox('metal', w, a, b, floor, floor + 0.12, d - 0.1, d, SASH, 'bk'); for (const s of [a, a + 1.3, a + 2.6, b - 1.4, b - 0.1]) k.wbox('metal', w, s, s + 0.1, floor, h - 0.28, d - 0.1, d, SASH, 'tb'); for (const s of [a, b - 0.1]) k.wbox('metal', w, s, s + 0.1, floor, h - 0.28, 0, 0.1, SASH, 'tbk');
  k.alwaysLit = true; k.panel('glass', w, a + 0.1, b - 0.1, floor + 0.1, h - 0.28, d - 0.06, 0xffffff); k.panel('glass', wallAB(at(w, a + 0.05, 0), at(w, a + 0.05, d)).w, 0, d, floor + 0.1, h - 0.28, 0, 0xffffff); k.panel('glass', wallAB(at(w, b - 0.05, d), at(w, b - 0.05, 0)).w, 0, d, floor + 0.1, h - 0.28, 0, 0xffffff); k.alwaysLit = false;
  lettering(k, w, (a + b) / 2, h - 0.22, '2299', 0.17, 0xc9a44a, d + 0.015, 0.2);
  for (const s of [4.75, 10.15]) { const [x, , z] = q(s, 0.3, 0); if (k.detail < 2) { k.column('frame', x, z, 4.0, 4.4, 0.1, 0.15, 0xf3ead2, 6); k.lathe('metal', x, 4.4, z, [[0.2, 0], [0.12, 0.14], [0.02, 0.3]], IRON, 6); k.wbox('metal', w, s - 0.02, s + 0.02, 4.62, 4.66, 0, 0.3, IRON, ''); } }
  // terrace, upper steps, landing of sandstone squares in brick, lower steps
  const slab = (x0: number, x1: number, z0: number, z1: number, y: number, c: number, y0 = -1.6) => k.box('paving', x0, x1, y0, y, z0, z1, c);
  slab(-41.8, u, 5.5, 21.3, floor, BRICK); for (let i = 1; i < 5; i++) slab(-41.8 - i * 0.7, -41.8 - (i - 1) * 0.7, 9, 17.8, floor - i * 0.16, STEP);
  slab(-47.2, -42.7, 7.2, 20.6, land, BRICK); if (k.detail < 2) for (let i = 0; i < 2; i++) for (let j = 0; j < 8; j++) k.hpoly('paving', [[-47 + i * 1.22, 7.45 + j * 1.64], [-45.95 + i * 1.22, 7.45 + j * 1.64], [-45.95 + i * 1.22, 8.85 + j * 1.64], [-47 + i * 1.22, 8.85 + j * 1.64]], [], land + 0.012, [PLAZA, 0xc9a97c, 0xb9a284][(i * 5 + j * 3) % 3]);
  for (let i = 1; i < 8; i++) slab(-47.2 - i * 0.7, -47.2 - (i - 1) * 0.7, 10.2, 18, land - i * 0.145, STEP);
  if (k.detail === 0) { for (let i = 0; i < 5; i++) k.box('paving', -41.8 - i * 0.7 - 0.02, -41.8 - i * 0.7 + 0.04, floor - i * 0.16 - 0.05, floor - i * 0.16 + 0.006, 9, 17.8, 0xcdbfae, 'b'); for (let i = 0; i < 8; i++) k.box('paving', -47.2 - i * 0.7 - 0.02, -47.2 - i * 0.7 + 0.04, land - i * 0.145 - 0.05, land - i * 0.145 + 0.006, 10.2, 18, 0xcdbfae, 'b'); }
  // planters with flax, low walls
  const tub = (x0: number, x1: number, z0: number, z1: number, y: number) => { k.box('stone', x0, x1, -1.6, y, z0, z1, WALL); if (k.detail < 2) k.hpoly('stone', [[x0 + 0.2, z0 + 0.2], [x1 - 0.2, z0 + 0.2], [x1 - 0.2, z1 - 0.2], [x0 + 0.2, z1 - 0.2]], [], y + 0.01, 0x4d4032); const m = k.detail === 2 ? 2 : Math.round(((x1 - x0) * (z1 - z0)) / 0.75); for (let i = 0; i < m; i++) flax(k, x0 + 0.5 + (x1 - x0 - 1) * hash(i, x0), z0 + 0.5 + (z1 - z0 - 1) * hash(i, z1, 2), y, i); };
  tub(-42.6, -40.0, 5.6, 8.6, 2.0); tub(-42.6, -40.0, 18.2, 21.2, 2.0); tub(-50.2, -46.9, 18.2, 20.6, 1.2); tub(-47.4, -44.9, 5.8, 7.2, 1.35);
  k.box('stone', -51.4, -47.2, -1.6, 0.55, 9.9, 10.2, WALL);
  // terrace in front of the cafe with its iron fence, the cafe itself
  k.box('stone', -49.2, -42.7, -1.6, 1.28, -9.2, 5.6, WALL); k.hpoly('paving', [[-49.2, -9.2], [-42.7, -9.2], [-42.7, 5.6], [-49.2, 5.6]], [], 1.3, 0xb7afa3); fence(k, wallAB([-49.1, -9.1], [-49.1, 5.5]), 1.3, 1.05); fence(k, wallAB([-49.1, 5.5], [-47.4, 5.5]), 1.3, 1.05);
  const cw = westWall(-46.6, -9.0), cl = 10.0, cf = 5.2; k.wbox('stone', cw, 0, cl, 1.1, 1.6, -0.2, 0, WALL, 'b'); for (const [g, l] of [[cw, cl], [southWall(-46.6, 1.0), 3.9], [northWall(-42.7, -9.0), 3.9]] as [WallRef, number][]) {
    k.alwaysLit = 'mixed'; k.panel('glass', g, 0, l, 1.6, 4.1, -0.08, 0xffffff); k.alwaysLit = false; k.wbox('stone', g, 0, l, 1.1, 1.6, -0.3, 0, WALL, 'b'); k.wbox('stone', g, -0.12, l + 0.12, 4.1, cf, -0.3, 0.12, WALL, ''); const m = Math.round(l / 1.25); for (let i = 0; i <= m; i++) k.wbox('metal', g, Math.max(0, (i * l) / m - 0.05), Math.min(l, (i * l) / m + 0.05), 1.6, 4.1, -0.1, 0.0, 0x6d6459, 'tb'); if (k.detail < 2) k.wbox('metal', g, 0, l, 3.42, 3.5, -0.1, -0.01, 0x6d6459, 'k');
  }
  lettering(k, cw, cl / 2, 4.42, 'INTERNATIONAL HOUSE', 0.44, 0x4d463d, 0.13, 0.16); k.hpoly('roof', [[-46.7, -9.1], [-42.7, -9.1], [-42.7, 1.1], [-46.7, 1.1]], [], cf - 0.1, ROOF);
  // rails on the steps, fence before the south wing, lamps
  rail(k, [-47.1, land, 13.6], [-52.2, -0.65, 13.6]); rail(k, [-41.7, floor, 14.4], [-44.7, land, 14.4]); fence(k, wallAB([-45.6, 21.2], [-45.6, 37.2]), 0.25, 1.9); fence(k, wallAB([-45.6, 37.2], [-42.7, 37.2]), 0.4, 1.9);
  if (k.detail < 2) for (const [x, z] of LAMPS) { k.column('metal', x, z, land, land + 2.75, 0.07, 0.05, IRON, 8); k.column('metal', x, z, land, land + 0.5, 0.16, 0.1, IRON, 8); k.column('frame', x, z, land + 2.75, land + 3.2, 0.13, 0.2, 0xf3ead2, 6); k.lathe('metal', x, land + 3.2, z, [[0.25, 0], [0.14, 0.12], [0.02, 0.25]], IRON, 6); }
  if (k.detail < 2) for (const [x, z] of [[-39.8, 8.95], [-39.8, 17.4]] as UV[]) { k.box('wood', x - 0.25, x + 0.25, floor + 0.42, floor + 0.48, z, z + 1.5, 0x94785a, ''); k.box('wood', x + 0.22, x + 0.28, floor + 0.48, floor + 0.95, z, z + 1.5, 0x94785a); for (const e of [0.08, 1.36]) k.box('wood', x - 0.2, x + 0.2, floor, floor + 0.42, z + e, z + e + 0.07, 0x7f664b); }
}
const LAMPS: UV[] = [[-46.6, 8.0], [-46.6, 19.9]];

function flax(k: HallKit, u: number, v: number, y: number, seed: number): void {
  const n = k.detail === 0 ? 8 : 4, h = 1.15 + 0.4 * hash(seed, 3);
  for (let i = 0; i < n; i++) { const a = i * 2.4 + seed, c = Math.cos(a), s = Math.sin(a), r = 0.3 + 0.5 * hash(i, seed), t = 0.055, H0 = h * (0.7 + 0.3 * hash(i, seed, 1)), p: V3[] = [[u - s * t, y, v + c * t], [u + s * t, y, v - c * t], [u + c * r * 0.55 + s * t, y + H0 * 0.75, v + s * r * 0.55 - c * t], [u + c * r, y + H0, v + s * r], [u + c * r * 0.55 - s * t, y + H0 * 0.75, v + s * r * 0.55 + c * t]], col = i % 3 ? 0x6f8144 : 0x97a054; k.poly('plant', p, col); k.poly('plant', [...p].reverse(), col, 0.85); }
}

/** Black iron fence. */
function fence(k: HallKit, { w: r, len: L }: { w: WallRef; len: number }, y: number, h: number): void {
  if (k.detail === 2) return;
  for (const q of [0.14, h - 0.18]) k.wbox('metal', r, 0, L, y + q, y + q + 0.04, -0.02, 0.02, IRON, '');
  const n = Math.round(L / (k.detail ? 1.5 : 0.14)); for (let i = 0; i <= n; i++) { const s = (L * i) / n, t = i % 12 === 0 || k.detail ? 0.03 : 0.011; k.wbox('metal', r, s - t, s + t, y, y + h, -t, t, IRON, 'tb'); }
}

function rail(k: HallKit, a: V3, b: V3): void {
  if (k.detail === 2) return;
  const n = k.detail ? 3 : Math.round(Math.hypot(a[0] - b[0], a[2] - b[2]) / 0.15), p = (i: number, h: number): V3 => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n + h, a[2] + ((b[2] - a[2]) * i) / n], t = 0.03;
  for (const h of [0.14, 0.95]) for (const e of [-1, 1]) { const x = p(0, h), y = p(n, h), f: V3[] = [[x[0], x[1], x[2] + e * t], [y[0], y[1], y[2] + e * t], [y[0], y[1] + 0.05, y[2] + e * t], [x[0], x[1] + 0.05, x[2] + e * t]]; k.poly('metal', e > 0 ? [...f].reverse() : f, IRON); if (e > 0) k.upPoly('metal', [[x[0], x[1] + 0.05, x[2] - t], [y[0], y[1] + 0.05, y[2] - t], [y[0], y[1] + 0.05, y[2] + t], [x[0], x[1] + 0.05, x[2] + t]], IRON); }
  for (let i = 0; i <= n; i++) { const [x, y, z] = p(i, 0), r = i === 0 || i === n || i === n >> 1 ? 0.04 : 0.011; k.box('metal', x - r, x + r, y - 0.1, y + (r > 0.02 ? 1.05 : 0.95), z - r, z + r, IRON); }
}

/** Auditorium north of the court, its low aisle to the street, the flat roofs between, the garden court. */
export function auditorium(k: HallKit): void {
  const { u0, u1, v0, v1, eave, flat, a, b, c, d } = HALL, lu = u1 - u0, lv = v1 - v0, big = (n: number, l: number, y: number) => Array.from({ length: n }, (_, i): HallOpening[] => { const s = ((i + 0.5) * l) / n; return [-0.85, 0.85].map((e) => ({ s0: s + e - 0.6, s1: s + e + 0.6, y0: y, y1: y + 2.9, arch: true })); }).flat();
  wall(k, northWall(u1 + 2.5, v0), lu + 2.5, -0.2, eave, [...big(6, lu, 7.3), ...rows(pairs(lu, 6), [3.2])], { gutter: true }); wall(k, southWall(u0, v1), lu, 4.8, eave, big(6, lu, 8.0).filter((o) => o.s0 < 14), { gutter: true }); wall(k, westWall(u0, v0), lv, 8.5, eave, [], { gutter: true }); wall(k, eastWall(u1, v1), lv, 8.8, eave, [], { gutter: true });
  const o = 0.35, A: V3 = [u0 - o, eave, v0 - o], B: V3 = [u1 + o, eave, v0 - o], C: V3 = [u1 + o, eave, v1 + o], D: V3 = [u0 - o, eave, v1 + o], p = (x: number, z: number): V3 => [x, flat, z]; roof(k, A, B, p(b, c), p(a, c)); roof(k, D, C, p(b, d), p(a, d)); roof(k, A, D, p(a, d), p(a, c)); roof(k, B, C, p(b, d), p(b, c)); k.hpoly('tile', [[a, c], [b, c], [b, d], [a, d]], [], flat, 0xa87873); for (const [x, y] of [[A, p(a, c)], [B, p(b, c)], [C, p(b, d)], [D, p(a, d)]]) k.cap(x, y, TILE);
  // aisle: long low roof to the street with the arched doorway at its south end
  const x = -38.6, X = -42.7, z = -15.5, hi = 8.85, y = (u: number) => hi - 0.39 * (u0 - 0.4 - u); wall(k, westWall(x, v0), z - v0, -0.4, y(x), rows(pairs(z - v0, 3), [3.6]).map((q) => ({ ...q, y1: q.y0 + 1.9 })), { gutter: true });
  const q2 = (w: WallRef, s0: number, s1: number, y0: number, t0: number, t1: number) => k.poly('stone', [on(w)(s0, 0, y0), on(w)(s1, 0, y0), on(w)(s1, 0, t1), on(w)(s0, 0, t0)], WALL);
  q2(northWall(u0, v0), 0, u0 - x, -0.4, hi - 0.1, y(x)); q2(northWall(x, z), 0, x - X, -0.6, y(x), y(X)); roof(k, [x - 0.4, y(x) - 0.14, v0 - 0.1], [x - 0.4, y(x) - 0.14, z], [u0 + 0.1, hi, z], [u0 + 0.1, hi, v0 - 0.1]); roof(k, [X - 0.4, y(X) - 0.14, z - 0.1], [X - 0.4, y(X) - 0.14, R.wingN.c0], [u0 + 0.1, hi, R.wingN.c0], [u0 + 0.1, hi, z - 0.1]);
  const dw = westWall(X, z), dl = R.wingN.c0 - z; wall(k, dw, dl, -0.8, y(X), [{ s0: dl / 2 - 1.45, s1: dl / 2 + 1.45, y0: 0.1, y1: 3.9, arch: true, depth: 0.9, fill: 'door', doorColor: 0x4f3a2a }], { gutter: true }); if (k.detail < 2) for (let i = 0; i < 4; i++) k.box('paving', X - (i + 1) * 0.36, X - i * 0.36, -1.5, 0.1 - i * 0.17, z + 0.7, R.wingN.c0 - 0.7, 0xaaa294);
  // flat roofs
  const box = (p0: number, p1: number, r0: number, r1: number, h: number) => k.hpoly('roof', [[p0, r0], [p1, r0], [p1, r1], [p0, r1]], [], h, ROOF); box(u0, -17, v1, R.courtN.c0, 5.0); box(-17, u1, v1, R.courtN.c0, 8.3); box(u1, U0, v0, R.courtN.c0, 9.0); k.quad('stone', [-17, 5, R.courtN.c0], [-17, 5, v1], [-17, 8.3, v1], [-17, 8.3, R.courtN.c0], WALL);
  if (k.detail < 2) for (const [m, r] of [[-14, -13], [-10.5, -13], [-7, -12.6]]) k.box('metal', m - 0.9, m + 0.9, 8.3, 9.4, r - 0.8, r + 0.8, 0xb9bab5);
  // court: paving, terrace, arcades with flat roofs
  const c0 = -20.9, c1 = U0, n0 = 5.1, n1 = 21, fl = 4.05, tr = 4.6; k.hpoly('paving', [[c0, n0], [-6.2, n0], [-6.2, n1], [c0, n1]], [], fl, 0xa87762); k.box('paving', -6.2, c1, fl, tr, n0, n1, 0xb9a68c);
  for (const [w, l] of [[southWall(c0, n0), c1 - c0], [northWall(c1, n1), c1 - c0]] as [WallRef, number][]) wall(k, w, l, fl - 0.2, 8.5, Array.from({ length: 5 }, (_, i) => ({ s0: 1.0 + i * 3.75, s1: 3.4 + i * 3.75, y0: l && w.dir[0] > 0 ? (i > 3 ? tr : fl) : i < 1 ? tr : fl, y1: 7.4, arch: true, depth: 0.4, lit: true })), {});
  wall(k, eastWall(c0, n1), n1 - n0, fl - 0.2, 8.5, Array.from({ length: 4 }, (_, i) => ({ s0: 0.8 + i * 3.9, s1: 3.2 + i * 3.9, y0: fl, y1: 6.8, arch: true, depth: 0.4 })), {}); box(c0, c1, R.courtN.c1, n0, 8.5); box(c0, c1, n1, R.courtS.c0, 8.5);
  if (k.detail < 2) { k.column('stone', -11, 13, fl, fl + 0.5, 1.5, 1.5, TRIM, 8); k.column('stone', -11, 13, fl, fl + 1.5, 0.2, 0.14, TRIM, 6); k.lathe('stone', -11, fl + 1.4, 13, [[0.14, 0], [0.7, 0.2], [0.72, 0.28]], TRIM, 10); }
}

const hall: Landmark = {
  id: 'international-house',
  name: 'International House',
  replaces: ['r945393'],
  views: [
    { name: 'International House from Piedmont Avenue', pos: P3(-72, 1.5, 4), target: P3(-30, 12, 8) },
    { name: 'International House, the entrance', pos: P3(-52, 1.6, 16), target: P3(-38, 7, 12.5) },
    { name: 'International House, the dome', pos: P3(-62, 34, -40), target: P3(4, 33, -4) },
    { name: 'International House from the hill', pos: P3(86, 34, -30), target: P3(10, 24, 4) },
  ],
  clearTrees: [[-45, 13, 9], [-46, -4, 6], [-44.5, 1, 4]].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  clearProps: [[-45, 13, 8], [-47, 18, 4], [-46, 0, 7], [-46, -7, 4]].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('international-house', F, 60, hallMaterials(ctx, { bearing: (9.35 * Math.PI) / 180, slab: 1.2 }), (k) => { spine(k); belfry(k); eastRanges(k); streetSide(k); entrance(k); auditorium(k); }, 60, 180);
    const k = new HallKit(F), s = new Solids(ctx, k);
    for (const r of Object.values(R) as Range[]) {
      const e = eaves(r), n = 4, m = mid(r), y0 = -1.5; const put = (c0: number, c1: number, y: number, yb = y0) => (r.ax === 'u' ? s.box(r.a, r.b, c0, c1, yb, y) : s.box(c0, c1, r.a, r.b, yb, y));
      put(r.c0, r.c1, e); for (let i = 0; i < n; i++) put(r.c0 + ((m - r.c0) * (i + 0.5)) / n, r.c1 + ((m - r.c1) * (i + 0.5)) / n, e + ((r.ridge - e) * (i + 0.75)) / n, e - 0.5);
    }
    s.box(U0, U1, T.v0, T.v1, 0, T.ledge); s.box(T.u - T.half, T.u + T.half, T.v - T.half, T.v + T.half, T.ledge, T.floor); s.box(T.u - 4.9, T.u + 4.9, T.v - 4.9, T.v + 4.9, T.stage, T.top); s.post(T.u, T.v, 4.2, T.top, 41.2); s.post(T.u, T.v, 3.1, 41.2, 43.2); s.post(T.u, T.v, 1.5, 43.2, 44.4);
    for (const a of [-1, 1]) for (const b of [-1, 1]) s.box(T.u + a * 4.5 - 0.9, T.u + a * 4.5 + 0.9, T.v + b * 4.5 - 0.9, T.v + b * 4.5 + 0.9, T.ledge, T.stage); for (const a of [0, 1]) for (const b of [0, 1]) s.box(a ? U1 - 2.9 : U0, a ? U1 : U0 + 2.9, b ? T.v1 - 2.9 : T.v0, b ? T.v1 : T.v0 + 2.9, T.ledge, 32.6);
    for (const e of [-1, 1]) { s.box(T.u + e * 5.1 - 0.4, T.u + e * 5.1 + 0.4, T.v - 0.42, T.v + 0.42, T.floor, T.stage); s.box(T.u - 0.42, T.u + 0.42, T.v + e * 5.1 - 0.4, T.v + e * 5.1 + 0.4, T.floor, T.stage); }
    s.box(U0, U1, TS.v0, TS.v1, 0, TS.eave); for (let i = 0; i < 4; i++) { const f = ((i + 0.5) / 4) * 5.8; s.box(U0 + f, U1 - f, TS.v0 + f, TS.v1 - f, TS.eave - 0.3, TS.eave + ((TS.apex - TS.eave) * (i + 0.75)) / 4); }
    s.prism([[0.9, -37.3], [0.9, -38.6], [2.2, -39.8], [5.7, -39.8], [7, -38.6], [7, -37.3]], 0, eaves(R.north2) + 0.4); for (const r of [R.east2, R.south3]) { const m = mid(r); s.prism([[40.3, m - 2.85], [41.6, m - 2.85], [42.75, m - 1.7], [42.75, m + 1.7], [41.6, m + 2.85], [40.3, m + 2.85]], 5, eaves(r) + 0.4); }
    s.box(U1, 19.1, 1.9, 24.6, 2, 9.65); s.box(18.85, 19.1, 1.9, 24.6, 9, 10.35); s.box(-19.8, -4.3, 36.7, 38, -1, 15.8);
    s.box(HALL.u0, HALL.u1, HALL.v0, HALL.v1, -1, HALL.eave); s.box(HALL.a + 2, HALL.b - 2, HALL.c + 1, HALL.d - 1, 11, HALL.flat); s.box(HALL.a - 2.5, HALL.b + 1.8, HALL.c - 2.2, HALL.d + 2, 11, 12.8); s.box(-38.6, HALL.u0, HALL.v0, -10.2, -1, 7.6); s.box(-42.7, -38.6, -15.5, -10.2, -1, 6.1);
    s.box(HALL.u0, -17, HALL.v1, -10.2, -1, 5); s.box(-17, HALL.u1, HALL.v1, -10.2, -1, 8.3); s.box(HALL.u1, U0, HALL.v0, -10.2, -1, 9); s.box(-20.9, U0, 1.9, 5.1, 0, 8.5); s.box(-20.9, U0, 21, 24.6, 0, 8.5); s.box(-20.9, -6.2, 5.1, 21, -1, 4.05); s.box(-6.2, U0, 5.1, 21, -1, 4.6);
    // entrance, sheds, terraces, steps, planters
    const E = ENT; s.box(E.u, -34.7, E.v0, E.v1, -1, 7.2); s.box(-42.7, -34.7, 1.9, 5.5, -1, 8.6); s.box(-42.7, -34.7, 21.3, 24.6, -1, 8.6); s.box(E.u - 1.35, E.u, E.v0 + 4.75, E.v0 + 10.05, 1, 3.95);
    s.box(-41.8, E.u, E.v0, E.v1, -1.6, E.floor); for (let i = 1; i < 5; i++) s.box(-41.8 - i * 0.7, -41.8 - (i - 1) * 0.7, 9, 17.8, -1.6, E.floor - i * 0.16); s.box(-47.2, -42.5, 7.2, 20.6, -1.6, E.land); for (let i = 1; i < 8; i++) s.box(-47.2 - i * 0.7, -47.2 - (i - 1) * 0.7, 10.2, 18, -1.8, E.land - i * 0.145);
    for (const [a, b, c, d, y] of [[-42.6, -40, 5.6, 8.6, 2], [-42.6, -40, 18.2, 21.2, 2], [-50.2, -46.9, 18.2, 20.6, 1.2], [-47.4, -44.9, 5.8, 7.2, 1.35], [-51.4, -47.2, 9.9, 10.2, 0.55], [-49.2, -42.7, -9.2, 5.6, 1.3], [-49.2, -49, -9.2, 5.6, 2.35], [-46.6, -42.7, -9, 1, 5.1], [-45.65, -45.55, 21.2, 37.2, 2.1], [-34.5, -33.3, -5, -3.3, 20.4], [-34.5, -33.3, 29.8, 31.5, 20.2]]) s.box(a, b, c, d, -1.6, y);
    for (const z of [13.6]) s.box(-52.2, -47.1, z - 0.04, z + 0.04, -1, 0.7); s.box(-44.7, -41.7, 14.36, 14.44, 0, 2);
    for (const [u, v, y, i] of [[-39.4, E.v0 + 4.75, 4.2, 0.7], [-39.4, E.v0 + 10.15, 4.2, 0.7], ...LAMPS.map(([a, b]) => [a, b, E.land + 2.98, 0.9])]) { const [x, z] = F.xz(u, v); ctx.addLamp(x, BASE + y, z, { intensity: i }); }
    return lod;
  },
};

export default hall;
