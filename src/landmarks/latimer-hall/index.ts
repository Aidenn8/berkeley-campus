/**
 * Latimer Hall (Anshen and Allen, 1960-66; strengthened 2001): nine storeys of laboratories behind two rows of hollow concrete
 * columns whose ducts drain the fume hoods and turn over into the roof, balconies and deep beams by turns between them, red
 * terracotta at the foot and round the roof, and the double stairs into the court on the south side.
 *
 * Evidence
 * - Columns 7 ft 3 in wide, 27 ft apart, beams 5.5 ft deep at every other floor, the elevation and photos of the north-east
 *   corner, the columns and the foot: "Bracing Berkeley" (PEER 2006/01), Latimer Hall.
 * - Plan and heights: OSM w24024502 (drawn 1.8 m too far south) and lidar 2021 over 104.51 m: plaza 2.1, beams 33.9, columns
 *   35.7, machine rooms 37.2 to 40.5; landing of the stairs 0.5, court -2.9. Balconies: the elevation, scaled to these.
 * - North side from Gayley Road, the court and its stairs from below: Openverse photos; doors: campus access guide.
 * - The glass bridge to Lewis Hall in the lidar of 2021 is gone: Heathcock Hall stands there.
 * Approximate: which bays of the ground floor are tile and which glass on the south side; the west end, whose windows repeat the
 * east end's; the machines on the roof.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hash, lettering, type UV, type V3, type WallRef } from '../halls/kit';
import { curtain, edges, plant, roofDeck } from '../north/flat';
import { patterned } from '../north/pattern';
import { TERRACOTTA, crossTiles } from '../north/terracotta';

const BASE = 104.51, F = new Frame(167.4307, -118.5973, (-16.265 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
const CONC = 0xada9a0, ROUGH = 0x98938a, SLAB = 0xb7b3aa, WHITE = 0xd9d5ca, BAR = 0x6d6d68, FRAME = 0xb4b2aa, DARK = 0x2f2d2a, METAL = 0xc3c8c9, ROOF = 0xb3aca2;
/** Ground, floors by turns a thin slab with a railing and a deep beam, roof. */
const G = 2.14, SLABS: [number, number][] = [[6.75, 7.42], [14.5, 14.92], [21.9, 22.32], [29.2, 29.62]], BEAMS: [number, number][] = [[10.6, 12.25], [18, 19.65], [25.35, 27], [32.6, 33.9]], TOP = 35.7, FLAT = 33.3;
/** Faces: [direction of outwards, column front, beams, glass, wall of the ground floor]. */
const SIDES = [{ n: 1, col: 14.85, beam: 14.72, glass: 12.35, foot: 10.95 }, { n: -1, col: -17.85, beam: -17.72, glass: -15.35, foot: -13.95 }];
const COLS: [number, number][] = [[-29.35, -27.4], [-21.7, -19.5], [-13.45, -11.25], [-5.2, -3], [3, 5.2], [11.25, 13.45], [19.5, 21.7], [27.4, 29.35]];
const BAYS = COLS.slice(1).map(([b], i): [number, number] => [COLS[i][1], b]);
/** Windows of one storey lie between these heights. */
const GLASS: [number, number][] = [[7.42, 10.95], [12.25, 14.5], [14.92, 18.35], [19.65, 21.9], [22.32, 25.7], [27, 29.2], [29.62, 32.95]];
/** A wall reference along a side, from its left end seen from outside. */
const ref = (n: number, v: number, u: number): WallRef => ({ p0: [u, v], dir: [n, 0] });
const run = (n: number, u0: number, u1: number): number => (n > 0 ? u0 : u1);

function column(k: HallKit, u0: number, u1: number, s: (typeof SIDES)[number]): void {
  const n = s.n, w = ref(n, s.col, run(n, u0, u1)), len = u1 - u0, back = Math.abs(s.col - s.glass);
  // the new layer in front, the old hollow column behind it
  k.wbox('stone', w, 0, len, -4, 33.9, -0.48, 0, CONC, 'bt'); k.wbox('stone', w, 0.06, len - 0.06, -4, 33.9, -back - 0.1, -0.48, ROUGH, 'bt');
  if (k.detail < 2) for (const y of [6.85, 10.55, 14.5, 17.95, 21.9, 25.3, 29.2, 32.55]) k.panel('stone', w, 0, len, y, y + 0.05, 0.012, CONC, 0.5);
  // head, where the ducts turn over: rounded at the back, an arched mouth in front
  k.wbox('stone', w, 0, len, 33.9, TOP, -0.95, 0, CONC, 'b'); k.wbox('stone', w, 0.12, len - 0.12, 33.2, 35.3, -1.75, -0.95, ROUGH, 'b');
  const c = len / 2, r = 0.62, y0 = 33.75, yc = 34.75, P = (a: number, y: number, o: number): V3 => [w.p0[0] + n * a, y, s.col + n * o];
  if (k.detail < 2) {
    const m = k.detail ? 4 : 8, arc = Array.from({ length: m + 1 }, (_, i): [number, number] => [c + r * Math.cos((i * Math.PI) / m), yc + r * Math.sin((i * Math.PI) / m)]);
    k.poly('stone', [P(c - r, y0, 0.015), P(c + r, y0, 0.015), ...arc.map(([a, y]) => P(a, y, 0.015))], 0x6f6a61, 0.8);
    k.poly('stone', [P(c - r, y0 + 0.25, 0.02), P(c + r, y0 + 0.05, 0.02), P(c + r * 0.4, yc + 0.1, 0.02), P(c - r * 0.5, yc + 0.35, 0.02)], 0x8d877b);
  }
  // pipe to the machine room
  k.box('stone', u0 + 0.5, u1 - 0.5, 33.6, 35.05, n > 0 ? 9.6 : s.col + 1.7, n > 0 ? s.col - 1.7 : -11.9, METAL, 'b');
}

function side(k: HallKit, s: (typeof SIDES)[number]): void {
  const n = s.n, U0 = -28.4, U1 = 28.4, L = U1 - U0, sv = (v: number) => (s.beam - v) * n;
  for (const [u0, u1] of COLS) column(k, u0, u1, s);
  const B = ref(n, s.beam, run(n, U0, U1)), E = ref(n, s.beam - n * 0.35, run(n, U0, U1));
  for (const [y0, y1] of BEAMS) {
    k.wbox('stone', B, 0, L, y0, y1, -0.48, 0, SLAB, '');
    const z = [s.glass - n * 0.1, s.beam - n * 0.47].sort((a, b) => a - b), R: UV[] = [[U0, z[0]], [U1, z[0]], [U1, z[1]], [U0, z[1]]];
    k.hpoly('stone', R, [], y0 + 0.5, 0x8d897f, true); if (y1 < 33) k.hpoly('stone', R, [], y0 + 0.95, ROUGH);
    if (k.detail === 0) for (const [a, b] of BAYS) for (const f of [0.22, 0.78]) for (const d of [0.4, 0.75]) { const u = n > 0 ? a - U0 + f * (b - a) : U1 - a - f * (b - a); k.panel('stone', B, u - 0.07, u + 0.07, y0 + d * (y1 - y0), y0 + d * (y1 - y0) + 0.14, 0.012, DARK); }
  }
  for (const [y0, y1] of SLABS) {
    k.wbox('stone', E, 0, L, y0, y1, -sv(s.glass) + 0.25, 0, SLAB, '');
    for (const [a, b] of BAYS) {
      const p = n > 0 ? a - U0 : U1 - b, q = p + b - a;
      if (k.detail < 2) k.wbox('stone', E, p, q, y1 + 0.95, y1 + 1.02, -0.1, -0.03, BAR, 'k');
      if (k.detail === 0) { const m = 26, d = (q - p) / m; for (let i = 1; i < m; i++) k.wbox('stone', E, p + i * d - 0.013, p + i * d + 0.013, y1, y1 + 0.95, -0.08, -0.05, BAR, 'btk'); }
      else if (k.detail === 1) for (const f of [0.25, 0.5, 0.75]) k.panel('stone', E, p, q, y1 + f, y1 + f + 0.05, -0.06, BAR);
    }
  }
  // laboratories behind
  const W = ref(n, s.glass, run(n, U0, U1));
  if (k.detail === 2) for (const [y0, y1] of GLASS) curtain(k, W, 0, L, y0, y1, 1.36, 9, FRAME, { depth: 0.04 });
  else for (const [a, b] of BAYS) {
    const p = n > 0 ? a - U0 : U1 - b, q = p + b - a;
    for (const [y0, y1] of GLASS) {
      const x = hash(p, y0, n);
      k.panel('stone', W, p, q, y0, y0 + 0.35, 0.005, 0x8f8b82);
      curtain(k, W, p, q, y0 + 0.35, y1, k.detail ? 2 : 1.2, 9, FRAME, { depth: 0.07, t: 0.09 });
      if (k.detail === 0) { k.wbox('stone', W, p, q, y0 + 1.55, y0 + 1.62, -0.06, 0.02, FRAME, 'kb'); if (x < 0.55) k.panel('stone', W, p + (x * 4 % 3) * 1.2, p + (x * 4 % 3) * 1.2 + 1.1, y1 - 1.2, y1 - 0.05, -0.05, 0xd2cfc4, 0.85); }
    }
  }
  // ground floor: white bulkhead, tiled wall with the glass of the lobby in the middle
  const H = ref(n, s.glass + n * 0.1, run(n, U0, U1)), T = ref(n, s.foot, run(n, U0, U1)), C = 5.95;
  k.wbox('stone', H, 0, L, C, 6.8, -0.12, 0, WHITE, 'tk'); { const z = [s.glass + n * 0.1, s.foot].sort((a, b) => a - b); k.hpoly('stone', [[U0, z[0]], [U1, z[0]], [U1, z[1]], [U0, z[1]]], [], C, 0xb9b5aa, true); }
  if (n > 0) lettering(k, H, L / 2, 6.22, 'LATIMER HALL', 0.27, 0x3a3a38, 0.02, 0.15);
  const z = [s.foot, s.col - n * 0.05].sort((a, b) => a - b); k.hpoly('stone', [[-29, z[0]], [29, z[0]], [29, z[1]], [-29, z[1]]], [], G + 0.01, 0xa39d92);
  k.panel('stucco', T, 0, L, G - 3, C, 0, TERRACOTTA);
  const lobby = (a: number, b: number, doors: boolean): void => {
    k.panel('stone', T, a, b, G, C, 0.02, DARK); curtain(k, { p0: [T.p0[0], T.p0[1] + n * 0.12], dir: T.dir }, a, b, G + 0.02, C, (b - a) / Math.round((b - a) / 1.15), 2.55, DARK, { lit: true, depth: 0.05, t: 0.1 });
    if (doors && k.detail === 0) for (const c of [0.27, 0.73]) { const m = a + c * (b - a); k.wbox('stone', T, m - 0.05, m + 0.05, G, G + 2.2, 0.1, 0.17, 0x191816, 'b'); for (const o of [-0.2, 0.2]) k.wbox('stone', T, m + o - 0.02, m + o + 0.02, G + 0.8, G + 1.4, 0.14, 0.2, 0x8d8a82, ''); }
  };
  lobby(L / 2 - 2.95, L / 2 + 2.95, true);
  for (const [i, a, b] of [[4, 0.72, 1], [5, 0.1, 0.75], [6, 0.08, 0.3]] as [number, number, number][]) { const [u0, u1] = BAYS[6 - i], p = n > 0 ? u0 - U0 : U1 - u1; lobby(p + a * (u1 - u0), p + b * (u1 - u0), false); }
  { const p = L / 2 + (n > 0 ? 1 : -1) * 16.5; k.wbox('stone', T, p - 0.6, p + 0.6, G, G + 2.3, 0, 0.05, 0x3d3a35, 'b'); }
  if (k.detail < 2) for (const [a, b] of BAYS) { const u = (a + b) / 2; k.alwaysLit = true; k.box('glass', u - 0.08, u + 0.08, 4.5, 5.4, s.foot + n * 1.7 - 0.08, s.foot + n * 1.7 + 0.08, 0xffffff, ''); k.alwaysLit = false; k.box('stone', u - 0.03, u + 0.03, 5.4, C, s.foot + n * 1.7 - 0.03, s.foot + n * 1.7 + 0.03, DARK, 'bt'); }
  // pierced tiles round the roof
  for (const [a, b] of BAYS) k.box('stucco', a - 0.02, b + 0.02, 33.9, 35.08, s.beam - n * 0.35 - 0.06, s.beam - n * 0.35 + 0.06, TERRACOTTA, 'b');
}

function ends(k: HallKit): void {
  for (const n of [1, -1]) {
    const X = n * 28.95, va = n > 0 ? 12.4 : -15.4, w: WallRef = { p0: [X, va], dir: [0, -n] }, L = 27.8, sv = (v: number) => (va - v) * n;
    const win = [-8.1, -5.9, -0.8, 1.6].map(sv), rows = [19.2, 22.85, 26.5, 30.2];
    k.wall(w, L, -4, 33, rows.flatMap((y) => win.map((s) => ({ s0: s - 0.32, s1: s + 0.32, y0: y, y1: y + 1.6, depth: 0.12, lit: hash(s, y, n) < 0.4 }))), { color: CONC, depth: 0.12, groundShade: 0.9 });
    k.wbox('stucco', w, 0, L, 33, 35.05, -0.25, 0.1, TERRACOTTA, 'b'); // solid here, tiles over the edge of the roof
    for (const y of [14.45, 18.1, 21.75, 25.4, 29.05, 32.75]) k.wbox('stone', w, 0, L, y, y + 0.25, 0, 0.14, SLAB, 'k');
    if (k.detail === 0) for (let s = 1.26; s < L - 0.3; s += 1.26) if (!win.some((x) => Math.abs(x - s) < 0.4)) k.panel('stone', w, s, s + 0.04, 18.4, 32.7, 0.012, CONC, 0.72);
    // the thicker walls of 2001, stepped, with the deep doorway at the north-east corner
    const t0 = n > 0 ? L - 5.2 : 0, t1 = n > 0 ? L : 5.2;
    k.wall({ p0: [X + n * 0.32, va], dir: [0, -n] }, L, -4, 14.4, n > 0 ? [{ s0: L - 2.7, s1: L - 0.5, y0: G - 0.1, y1: 5.6, depth: 1, fill: 'door', doorColor: 0x35322e }] : [], { color: 0xb1aea6, depth: 1, groundShade: 0.9 });
    k.wbox('stone', w, 0, L, 14.2, 14.4, 0, 0.32, 0xb1aea6, 'b'); k.wbox('stone', w, t0, t1, 14.4, 18.05, 0, 0.32, 0xb1aea6, 'b');
  }
}

function roof(k: HallKit): void {
  k.hpoly('stone', [[-28.8, -17.3], [28.8, -17.3], [28.8, 14.3], [-28.8, 14.3]], [], FLAT, ROOF);
  const A: UV[] = [[-28.1, 9.7], [15, 9.7], [15, -0.3], [4, -0.3], [4, -11.5], [-12.5, -11.5], [-12.5, -12.6], [-28.1, -12.6]];
  for (const e of edges(A)) k.wall(e.w, e.len, FLAT, 37.3, [], { color: 0xc9cdcb, depth: 0.1, groundShade: 0.95 });
  roofDeck(k, A, 37.1, 37.3, 0xd5d7d4, 0xc9cdcb, 0.25);
  plant(k, 3.4, 10.5, -8.2, 3.5, 33, 40.5, 0xc6c4bb, 0); plant(k, 17, 24, -9.5, 5.6, 35.3, 38.4, 0xb9c1c5, 0.6); plant(k, 17.6, 23.4, -8.8, 5, 33, 35.3, 0x7c8285, 0);
  for (const [a, b, c, d] of [[-24, -17, -5.2, 2.2], [-15.5, -9.5, -5.2, 2.2], [-6.5, 0, -5.2, 2]]) plant(k, a, b, c, d, 37.1, 39.4, 0xa9b1b4, 0.45);
  if (k.detail < 2) for (const [u, v] of [[19, -6], [19, -2], [19, 2], [22, -6], [22, -2], [22, 2]]) k.column('stone', u, v, 38.4, 39.2, 0.75, 0.75, 0x9fa6a9, k.detail ? 6 : 10);
  if (k.detail === 0) for (const [a, b, c, d, h] of [[12, 14.5, -9, -6, 35], [-3, 1, -14.5, -12.8, 34.6], [25.5, 27.5, -2, 2, 35.2], [12.5, 14, -13.5, -11, 34.8]]) plant(k, a, b, c, d, FLAT, h, 0xadb3b5, 0.5);
}

/** Stairs into the court: straight down to a landing over the lower door, then two flights that curl back under it. */
const COURT = -2.92, LAND = 0.5, UC = 0.6, WALL = 19.93, HALFW = 0.75;
const CURL: [number, number, number][] = [[1.55, 23.15, LAND], [3.1, 23.15, -0.18], [4.45, 23.85, -0.82], [4.95, 25.05, -1.4], [4.35, 26.1, -1.95], [3.1, 26.55, -2.48], [2.05, 26.5, COURT]];
/** Left and right edge of the curling flight after a share `t` of its way; `n` mirrors it. */
function curl(t: number, n: number): { l: UV; r: UV } {
  const x = t * (CURL.length - 1), i = Math.min(CURL.length - 2, Math.floor(x)), f = x - i, P = (j: number) => CURL[Math.min(CURL.length - 1, Math.max(0, j))];
  const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3);
  const dr = (a: number, b: number, c: number, d: number) => 0.5 * (c - a + 2 * (2 * a - 5 * b + 4 * c - d) * f + 3 * (3 * b - a - 3 * c + d) * f * f);
  const q = [P(i - 1), P(i), P(i + 1), P(i + 2)], u = cr(q[0][0], q[1][0], q[2][0], q[3][0]), v = cr(q[0][1], q[1][1], q[2][1], q[3][1]), du = dr(q[0][0], q[1][0], q[2][0], q[3][0]), dv = dr(q[0][1], q[1][1], q[2][1], q[3][1]), m = Math.hypot(du, dv) || 1;
  const A: UV = [UC + n * (u + (dv / m) * HALFW), v - (du / m) * HALFW], B: UV = [UC + n * (u - (dv / m) * HALFW), v + (du / m) * HALFW];
  return { l: A, r: B };
}
const N1 = 10, N2 = 20, drop = (i: number, n: number, a: number, b: number) => a + ((b - a) * i) / n;
function stairs(k: HallKit): void {
  const w: WallRef = { p0: [UC - 1.75, WALL], dir: [1, 0] }, pale = 0xd8d2c5, step = 0xa7a196;
  k.wall(w, 3.5, COURT - 1.5, G + 0.04, [{ s0: 1.05, s1: 2.45, y0: COURT, y1: COURT + 2.15, depth: 0.15, fill: 'door', doorColor: 0x45453b }], { color: 0xa9a59a, depth: 0.15, groundShade: 0.95 });
  for (const [a, b, c, d] of [[0.65, 1.05, COURT, COURT + 2.55], [2.45, 2.85, COURT, COURT + 2.55], [1.05, 2.45, COURT + 2.15, COURT + 2.55]]) k.wbox('stucco', w, a, b, c, d, 0, 0.08, TERRACOTTA, 'b');
  const twice = (a: V3, b: V3, c: V3, d: V3, color: number, shade = 1) => { k.quad('stone', a, b, c, d, color, shade); k.quad('stone', d, c, b, a, color, shade); };
  const L0 = UC - 1.55, L1 = UC + 1.55, n1 = k.detail ? 5 : N1, V0 = 20, V1 = 22.1, dv = (V1 - V0) / n1;
  for (let i = 0; i < n1; i++) { const y = drop(i + 1, n1, 2.2, LAND), v = V0 + i * dv; k.box('stone', L0, L1, y - 0.02, y + (2.2 - LAND) / n1, v - 0.02, v + 0.02, step, 'b'); k.hpoly('stone', [[L0, v], [L1, v], [L1, v + dv], [L0, v + dv]], [], y, step); }
  for (const u of [L0, L1]) twice([u, 1.75, V0], [u, 0.05, V1], [u, 0.65, V1], [u, 2.35, V0], pale);
  k.poly('stone', [[L0, 1.75, V0], [L1, 1.75, V0], [L1, 0.05, V1], [L0, 0.05, V1]], pale, 0.7);
  k.box('stone', L0, L1, LAND - 0.4, LAND, V1, 23.95, pale, '');
  const rails = (p: V3, q: V3, bars: number) => {
    const d = (o: number, t: number): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + o, p[2] + (q[2] - p[2]) * t]; twice(d(0.92, 0), d(0.92, 1), d(0.99, 1), d(0.99, 0), BAR);
    if (k.detail === 0) for (let i = 0; i < bars; i++) { const a = d(0, (i + 0.5) / bars); k.box('stone', a[0] - 0.014, a[0] + 0.014, a[1], a[1] + 0.93, a[2] - 0.014, a[2] + 0.014, BAR, 'bt'); }
  };
  for (const u of [L0 + 0.05, L1 - 0.05]) { rails([u, 2.2, V0], [u, LAND, V1], 12); rails([u, LAND, V1], [u, LAND, 22.4], 2); }
  rails([L0 + 0.1, LAND, 23.9], [L1 - 0.1, LAND, 23.9], 16);
  const n2 = k.detail ? 8 : N2;
  for (const n of [1, -1]) for (let i = 0; i < n2; i++) {
    const a = curl(i / n2, n), b = curl((i + 1) / n2, n), y = drop(i + 1, n2 + 0.0001, LAND, COURT), y1 = drop(i, n2, LAND, COURT), V = (p: UV, h: number): V3 => [p[0], h, p[1]];
    twice(V(a.l, y), V(a.r, y), V(a.r, y1), V(a.l, y1), step, 0.8); k.upPoly('stone', [V(a.l, y), V(a.r, y), V(b.r, y), V(b.l, y)], step);
    const under: V3[] = [V(a.l, y1 - 0.5), V(b.l, y - 0.5), V(b.r, y - 0.5), V(a.r, y1 - 0.5)]; k.poly('stone', n > 0 ? under : under.reverse(), pale, 0.7);
    for (const s of ['l', 'r'] as const) { twice(V(a[s], y1 - 0.5), V(b[s], y - 0.5), V(b[s], y + 0.1), V(a[s], y1 + 0.1), pale); rails(V(a[s], y1), V(b[s], y), k.detail ? 1 : 1); }
  }
}

function make(k: HallKit): void { for (const s of SIDES) side(k, s); ends(k); roof(k); if (k.detail < 2) stairs(k); }

const latimer: Landmark = {
  id: 'latimer-hall',
  name: 'Latimer Hall',
  replaces: ['w24024502'],
  views: [
    { name: 'From the plaza', pos: at3(40, 4.2, 44), target: at3(2, 18, 12) },
    { name: 'North side', pos: at3(26, 5, -28), target: at3(-6, 16, -16) },
  ],
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('latimer-hall', F, 48, patterned(ctx, F, 'chemistry terracotta', crossTiles(0.4, 33.88)), make, 75, 210);
    const s = new Solids(ctx, new HallKit(F));
    s.box(-28.95, 28.95, -15.35, 12.35, 5.95, FLAT); s.box(-28.95, 28.95, -13.95, 10.95, -5, 5.95); s.box(-29, 29, -17.7, 14.7, -5, G);
    for (const d of SIDES) {
      const [a, b] = [d.glass, d.col].sort((x, y) => x - y), [p, q] = [d.beam - d.n * 0.48, d.beam].sort((x, y) => x - y), [e, f] = [d.glass, d.beam - d.n * 0.35].sort((x, y) => x - y);
      for (const [u0, u1] of COLS) { s.box(u0, u1, a, b, -5, 33.6); s.box(u0, u1, d.n > 0 ? 13 : -17.85, d.n > 0 ? 14.85 : -16, 33.6, TOP); }
      for (const [y0, y1] of BEAMS) { s.box(-28.4, 28.4, p, q, y0, y1); s.box(-28.4, 28.4, a, b - 0.3, y0 + 0.5, y0 + 0.95); }
      for (const [y0, y1] of SLABS) s.box(-28.4, 28.4, e, f, y0, y1);
      const v = d.beam - d.n * 0.35; s.box(-28.4, 28.4, v - 0.1, v + 0.1, 33.6, 35.08);
    }
    for (const n of [1, -1]) s.box(n > 0 ? 28.7 : -29.05, n > 0 ? 29.05 : -28.7, -15.4, 12.4, 33, 35.05);
    s.box(-28.1, 15, -0.3, 9.7, FLAT, 37.1); s.box(-28.1, 4, -11.5, -0.3, FLAT, 37.1); s.box(-28.1, -12.5, -12.6, -11.5, FLAT, 37.1); s.box(3.4, 10.5, -8.2, 3.5, FLAT, 40.5); s.box(17, 24, -9.5, 5.6, FLAT, 38.4);
    for (const [a, b] of [[-24, -17], [-15.5, -9.5], [-6.5, 0]]) s.box(a, b, -5.2, 2.2, 37, 39.4);
    // the stairs, where the court is dug out (newer ground data)
    if (ctx.heightAt(F.x(UC, 25), F.z(UC, 25)) - BASE < -2) {
      s.box(UC - 1.75, UC + 1.75, WALL - 0.3, WALL, COURT - 1, G + 0.04);
      for (let i = 0; i < N1; i++) { const y = drop(i + 1, N1, 2.2, LAND), v = 20 + i * 0.21; s.box(UC - 1.55, UC + 1.55, v, v + 0.21, y - 0.45, y); }
      s.box(UC - 1.55, UC + 1.55, 22.1, 23.95, LAND - 0.4, LAND);
      for (const n of [1, -1]) for (let i = 0; i < N2; i++) { const a = curl(i / N2, n), b = curl((i + 1) / N2, n), y = drop(i + 1, N2, LAND, COURT); s.prism([a.l, a.r, b.r, b.l], y - 0.5, y); }
    }
    return lod;
  },
};
export default latimer;
