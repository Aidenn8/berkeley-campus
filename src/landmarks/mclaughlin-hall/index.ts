/**
 * McLaughlin Hall (George Kelham, 1931), first home of the College of Engineering: a granite-like block whose corner pavilion
 * carries gables, fluted corner pilasters and a porch lettered ENGINEERING; with the glass O'Brien Breezeway at its north side.
 *
 * Evidence
 * - Plan: OSM w24025435 and w109190447. Heights: lidar 2021 over 93.17 m: plaza 6.9, porch 18.1, eaves 22.0, tiles up to 24.2 round a
 *   flat roof at 23.4, shoulders of the gables 25.7, attic 28.2; breezeway 17.3, its railing 18.3.
 * - East front measured on a frontal photo (Flickr), with the campus access guide and campus photos; both gables, attic and roofs
 *   from two photos taken from above; breezeway by day and by night. Roof colours: aerial 2022.
 * Approximate: the long south, west and north sides are in no photo, they repeat the bay north of the pavilion over a basement;
 * the lower half of the pavilion's south side is mostly behind pines; the carved disc in the gables is left plain.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, PAL, Solids, buildLevels, hallMaterials, lettering, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { corinthian, corinthianPilaster, gaps, palmette, rake } from '../halls/classic';
import { curtain, edges, facade, rail, roofDeck, sheet } from '../north/flat';
import { flight, gable, type Band, type Face } from '../north/parts';

const BASE = 93.17, F = new Frame(-108.71, -195.84, (-17.071 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
const STONE = 0xc2bfb5, LIGHT = 0xcbc8be, JOINT = 0x8d8a80, BRONZE = 0x403b36, RED = 0x84473b, DECK = 0xbab6ac, BAR = 0x3b3e40;
// pavilion at the south-east corner, long block behind it
const E0 = 23.7, S0 = 10.9, TN = -3.6, TW = 9, W0 = -23.7, N0 = -10.4, S1 = 10.4, E1 = 23.1, L = S0 - TN;
const BELT = 7.6, EAVE = 21.95, SLOPE = 0.33, RUN = 7.3, FLOOR = 8.3, MID = S0 - L / 2;
const ATTIC: UV[] = [[10.9, 9.8], [21.6, 9.8], [22.6, 8.8], [22.6, -1.5], [21.6, -2.5], [10.9, -2.5], [9.9, -1.5], [9.9, 8.8]];
const BW = { u0: 12.7, u1: 17.8, v0: -35.9, v1: N0, y: 17.3 };
const J = { pitch: 0.57, dark: 0.8, w: 0.022, block: 1.2 };
const wall = (y0: number, y1: number): Band => ({ y0, y1, color: STONE, joints: J });

/** Base mould, and the eaves course under the tiles. */
function courses(k: HallKit, w: WallRef, len: number, eave: boolean): void {
  k.wbox('stone', w, -0.2, len + 0.2, BELT, 8.05, 0, 0.28, LIGHT, '');
  if (eave) { k.wbox('stone', w, 0, len, 21.1, 21.5, 0, 0.1, LIGHT, 'k'); k.wbox('stone', w, -0.2, len + 0.2, 21.5, EAVE, 0, 0.32, LIGHT, 'k'); if (k.detail === 0) gaps(k, w, 0.1, len - 0.1, 0.36, 0.5, 21.22, 21.46, 0.105, JOINT); }
}

/** A bay of the long fronts: tall window between flat jambs under a shelf, a small one over it, two in the basement. */
function bay(f: Face, s: number, tall = true): void {
  const { k } = f;
  f.group(s, 1, 1.9, 0, 19.05, 21, { trim: LIGHT, t: 0.3, out: 0.05, panes: [3, 3] });
  if (tall) {
    f.open({ s0: s - 1.5, s1: s + 1.5, y0: 9.6, y1: 16.7, panes: [5, 9], depth: 0.45 });
    f.then((q) => {
      k.wbox('stone', q, s - 2.75, s + 2.75, 17.85, 18.25, 0, 0.3, LIGHT, 'k'); k.wbox('stone', q, s - 1.6, s + 1.6, 9.3, 9.6, 0, 0.16, LIGHT, 'k');
      if (k.detail < 2) for (const d of [-1, 1]) { k.wbox('stone', q, s + d * 2.12 - 0.48, s + d * 2.12 + 0.48, 8.05, 16.9, 0, 0.1, LIGHT, 'kb'); k.wbox('stone', q, s + d * 2.12 - 0.56, s + d * 2.12 + 0.56, 16.6, 16.95, 0, 0.18, LIGHT, 'k'); }
      for (const d of [-0.55, 0.55]) if (k.detail === 0) k.wbox('stone', q, s + d - 0.07, s + d + 0.07, 9.6, 16.7, -0.42, -0.28, BRONZE, 'bt');
    });
  }
  for (const [a, b] of [[4.1, 6.5], [0.4, 2.7]]) for (const d of [-0.95, 0.95]) f.open({ s0: s + d - 0.65, s1: s + d + 0.65, y0: a, y1: b, panes: [3, 3], depth: 0.3 });
}

/** Gabled face of the pavilion; `porch` has the columns and the door, the other one flat pilasters. */
function front(k: HallKit, w: WallRef, porch: boolean, ground: (s: number) => number): void {
  const c = L / 2;
  facade(k, { w, len: L }, [wall(-1.5, BELT), wall(BELT, 26)], { frame: BRONZE, blinds: 0.2, blindColor: 0xd5d2c6, ground }, (f) => {
    for (const d of [-1, 1]) {
      f.open({ s0: c + d * 3.65 - 0.8, s1: c + d * 3.65 + 0.8, y0: 9.7, y1: 17, panes: [3, 9], depth: 0.5 });
      f.group(c + d * 3.65, 1, 1.5, 0, 19.05, 21, { trim: LIGHT, t: 0.32, out: 0.05, panes: [3, 3] });
      f.then((q) => { k.wbox('stone', q, c + d * 3.85 - 1.3, c + d * 3.85 + 1.3, 17.85, 18.25, 0, 0.3, LIGHT, 'k'); k.wbox('stone', q, c + d * 4.68 - 0.2, c + d * 4.68 + 0.2, 8.05, 17, 0, 0.1, LIGHT, 'kb'); });
    }
    f.open({ s0: c - 1.4, s1: c + 1.4, y0: porch ? 12.3 : 9.7, y1: 17, panes: [5, porch ? 5 : 9], depth: 0.5 });
    if (porch) f.open({ s0: c - 0.92, s1: c + 0.92, y0: FLOOR + 0.02, y1: 11.5, panes: [2, 1], depth: 0.6, fill: 'door', doorColor: 0x2e2c2a });
    f.open({ s0: c - 0.97, s1: c + 0.97, y0: 19.05, y1: 21.75, panes: [3, 4], depth: 0.4 });
    for (const a of [4.1, 0.6]) for (const d of [-3.65, 0, 3.65]) if (!porch) f.open({ s0: c + d - 0.7, s1: c + d + 0.7, y0: a, y1: a + 2.3, panes: [3, 3], depth: 0.3 });
  });
  courses(k, w, L, false);
  // fluted pilasters at the corners
  for (const s of [0.82, L - 0.82]) {
    k.wbox('stone', w, s - 0.82, s + 0.82, 8.05, 21.4, 0, 0.18, STONE, 'kb'); k.wbox('stone', w, s - 0.88, s + 0.88, 21.4, 22.2, 0, 0.24, LIGHT, 'k'); k.wbox('stone', w, s - 0.98, s + 0.98, 22.2, 22.42, 0, 0.34, LIGHT, 'k');
    if (k.detail < 2) { gaps(k, w, s - 0.7, s + 0.7, k.detail ? 0.47 : 0.235, 0.36, 8.7, 21.2, 0.186, 0xa3a096); palmette(k, w, s, 21.52, 0.56, 0.28, 'stone', LIGHT); }
  }
  // window of the middle with its small pediment
  for (const d of [-1, 1]) k.wbox('stone', w, c + d * 1.3 - 0.3, c + d * 1.3 + 0.3, 19, 22, 0, 0.14, LIGHT, 'kb');
  k.wbox('stone', w, c - 1.6, c + 1.6, 21.8, 22.35, 0, 0.16, LIGHT, 'k'); k.wbox('stone', w, c - 1.8, c + 1.8, 22.35, 22.55, 0, 0.42, LIGHT, 'k');
  if (k.detail < 2) { gable(k, w, [[c - 1.7, 22.55], [c + 1.7, 22.55], [c, 23.35]], STONE, 0.14); for (const d of [-1, 1]) rake(k, w, c + d * 1.85, 22.75, c, 23.62, 0.2, 0.1, 0.42, 'stone', LIGHT); }
  // gable over the shoulders, with a plain disc
  gable(k, w, [[1.7, 26], [L - 1.7, 26], [c, 27.85]], STONE, 0);
  for (const s of [0.75, L - 0.75]) { k.wbox('stone', w, s - 1.05, s + 1.05, 25.55, 26.05, -0.4, 0.26, LIGHT, ''); }
  for (const d of [-1, 1]) rake(k, w, c + d * (c - 1.6), 26.05, c, 28.0, 0.45, -0.4, 0.26, 'stone', LIGHT);
  const ring = (r: number, o: number, col: number) => { const n = k.detail === 0 ? 24 : 10, p: V3[] = []; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, s = c + Math.cos(a) * r; p.push([w.p0[0] + w.dir[0] * s - w.dir[1] * o, 25.3 + Math.sin(a) * r, w.p0[1] + w.dir[1] * s + w.dir[0] * o]); } k.poly('stone', p, col); };
  if (k.detail < 2) { ring(0.88, 0.03, LIGHT); ring(0.74, 0.04, 0xaaa79d); ring(0.66, 0.05, STONE); ring(0.34, 0.06, 0xaaa79d); ring(0.29, 0.07, LIGHT); }
  // porch, or its flat echo
  const out = porch ? 1.75 : 0.55, sh: WallRef = { p0: [w.p0[0] - w.dir[1] * out, w.p0[1] + w.dir[0] * out], dir: w.dir };
  k.wbox('stone', w, c - 2.95, c + 2.95, 17.1, 18, 0, out, STONE, 'k'); k.wbox('stone', w, c - 3.2, c + 3.2, 18, 18.35, 0, out + 0.28, LIGHT, 'k'); k.wbox('stone', w, c - 3.05, c + 3.05, 18.35, 18.85, 0, out + 0.1, LIGHT, 'k');
  if (!porch) { for (const d of [-2.2, 2.2]) corinthianPilaster(k, w, c + d, 1.05, 8.05, 17.1, 0.36, LIGHT); return; }
  if (k.detail < 2) lettering(k, sh, c, 17.22, 'ENGINEERING', 0.6, 0x6b685f, 0.02, 0.13);
  const u = E0 + 1.1, v = (s: number) => S0 - s;
  for (const d of [-2.2, 2.2]) { corinthian(k, u, v(c + d), 8.1, 17.1, 0.56, LIGHT); k.box('stone', E0, E0 + 2.7, 5, 8.1, v(c + d) - 0.75, v(c + d) + 0.75, STONE, 'b'); if (k.detail === 0) k.box('stone', E0, E0 + 2.8, 7.75, 8.12, v(c + d) - 0.82, v(c + d) + 0.82, LIGHT, 'b'); }
  for (const d of [-1, 1]) k.wbox('stone', w, c + d * 1.2 - 0.27, c + d * 1.2 + 0.27, FLOOR, 11.9, 0, 0.12, LIGHT, 'kb');
  k.wbox('stone', w, c - 1.55, c + 1.55, 11.55, 12.2, 0, 0.16, LIGHT, 'k');
  if (k.detail === 0) lettering(k, w, c, 11.72, 'MC LAUGHLIN HALL', 0.2, 0x6b685f, 0.17, 0.12);
}

/** Steps of the porch: a narrow flight between the pedestals, three wider treads at its foot. */
const STEPS = (g: (u: number, v: number) => number): [number, number, number, number, number, number][] => { const y = g(27.9, MID); return [[27.75, 26.75, y, y + 0.42, 3, 2.6], [26.4, 24.9, y + 0.42, FLOOR, 6, 1.45]]; };
function porchSteps(k: HallKit, g: (u: number, v: number) => number, s?: Solids): void {
  for (const [u0, u1, a, b, n, h] of STEPS(g)) flight(k, [[u0, MID + h], [u0, MID - h]], [[u1, MID + h], [u1, MID - h]], a, b, n, LIGHT, s);
  const y = g(27.9, MID) + 0.42;
  if (s) { s.box(E0, 24.9, MID - 1.45, MID + 1.45, 5, FLOOR); s.box(26.4, 26.75, MID - 2.6, MID + 2.6, 5, y); return; }
  k.box('stone', E0, 24.9, 5, FLOOR, MID - 1.45, MID + 1.45, LIGHT, 'b'); k.box('stone', 26.4, 26.75, 5, y, MID - 2.6, MID + 2.6, LIGHT, 'b');
  if (k.detail < 2) for (const d of [0, 1]) { const q: V3[] = [[26.7, y + 0.85, MID], [24.8, FLOOR + 0.9, MID], [24.8, FLOOR + 0.96, MID], [26.7, y + 0.91, MID]]; k.poly('stone', d ? q : q.reverse(), 0x6d7072); }
}

function roofs(k: HallKit): void {
  const T = PAL.tile, ev = 0.5, xe = E1 + ev, xw = W0 - ev, zn = N0 - ev, zs = S1 + ev, top = EAVE + RUN * SLOPE;
  k.tileFace([xe, zn], [-1, 0], EAVE, SLOPE, [[0, 0], [xe - xw, 0], [xe - xw - RUN, RUN], [RUN, RUN]], T);
  k.tileFace([xe, zn + RUN], [0, -1], EAVE, SLOPE, [[0, 0], [RUN, 0], [0, RUN]], T);
  k.tileFace([xw, zn], [0, 1], EAVE, SLOPE, [[0, 0], [zs - zn, 0], [zs - zn - RUN, RUN], [RUN, RUN]], T);
  k.tileFace([xw, zs], [1, 0], EAVE, SLOPE, [[0, 0], [TW - xw, 0], [TW - xw, RUN], [RUN, RUN]], T);
  for (const [a, b] of [[[xe, EAVE, zn], [xe - RUN, top, zn + RUN]], [[xw, EAVE, zn], [xw + RUN, top, zn + RUN]], [[xw, EAVE, zs], [xw + RUN, top, zs - RUN]]] as [V3, V3][]) k.cap(a, b, T);
  // flat roof in the middle, behind low red walls
  const u0 = xw + RUN, v0 = zn + RUN, v1 = zs - RUN, R: [V3, V3][] = [[[u0, 0, v0], [TW, 0, v0]], [[TW, 0, v1], [u0, 0, v1]], [[u0, 0, v1], [u0, 0, v0]]];
  for (const [a, b] of R) { k.quad('stone', [a[0], 23.35, a[2]], [b[0], 23.35, b[2]], [b[0], top + 0.1, b[2]], [a[0], top + 0.1, a[2]], RED); k.cap([a[0], top, a[2]], [b[0], top, b[2]], T); }
  k.hpoly('stone', [[u0, v1], [TW, v1], [TW, v0], [u0, v0]], [], 23.4, DECK);
  if (k.detail < 2) { k.box('stone', -15.4, -12.8, 23.4, 25.3, -1.6, 1.4, 0xb9b8b2); k.box('stone', -9, -6, 23.4, 25.2, -1.2, 1.2, 0xb3b1aa); k.box('stone', -13.3, -12.7, 22.8, 27.2, -7.3, -6.7, 0xa8a59c); }
  // attic over the pavilion
  facade(k, wallAB([E0, TN], [E1 - 0.1, TN]), [wall(0, 22.5)], {}); facade(k, wallAB([E0 - L, S1 - 0.1], [E0 - L, S0]), [wall(-1.5, 22.5)], {});
  for (const w of [wallAB([E0, TN], [TW, TN]), wallAB([TW, TN], [TW, S0])]) { facade(k, w, [wall(22.4, 26)], {}); k.wbox('stone', w.w, 0, w.len, 25.6, 26.05, -0.4, 0.2, LIGHT, ''); }
  k.hpoly('stone', [[TW, S0], [E0, S0], [E0, TN], [TW, TN]], [], 25.7, DECK);
  edges(ATTIC).forEach((e) => { facade(k, e, [wall(25.6, 28.2)], {}); k.wbox('stone', e.w, -0.06, e.len + 0.06, 26.95, 27.3, 0, 0.16, LIGHT, 'k'); });
  roofDeck(k, ATTIC, 27.1, 28.2, DECK, LIGHT, 0.35);
  if (k.detail < 2) { // dish on its mast
    k.column('stone', 16, 2.6, 27.1, 32.2, 0.06, 0.05, 0x9a9d9e, 6);
    const disc = (r: number, u: number): V3[] => Array.from({ length: 12 }, (_, i) => [u + 0.22 * Math.cos((i / 6) * Math.PI) ** 2, 30.9 + r * Math.sin((i / 6) * Math.PI), 2.6 + r * Math.cos((i / 6) * Math.PI)] as V3);
    k.poly('stone', disc(1.05, 15.7), 0xd2d3d1); k.poly('stone', disc(1.05, 15.68).reverse(), 0xc3c5c3);
  }
}

/** Two storeys of glass between this building and O'Brien Hall. */
function breezeway(k: HallKit, g: (u: number, v: number) => number): void {
  const { u0, u1, v0, v1, y } = BW, len = v1 - v0, low = Math.min(g(u1, v0), g(u1, v1), g(u0, v0), g(u0, v1));
  for (const [w, G] of [[{ p0: [u1, v1], dir: [0, -1] }, 7.95], [{ p0: [u0, v0], dir: [0, 1] }, 7.45]] as [WallRef, number][]) {
    k.wbox('stone', w, 0, len, low - 1, G, -0.2, 0, 0x8f8b83, 'k');
    curtain(k, w, 0, len, G, 12.35, 1.17, 1.46, BAR, { lit: true, t: 0.1 }); curtain(k, w, 0, len, 12.75, y, 1.17, 2.27, BAR, { lit: true, t: 0.1 });
    k.wbox('stone', w, 0, len, 12.35, 12.75, -0.1, 0.1, 0x55585a, 'k'); k.wbox('stone', w, 0, len, y, y + 0.22, -0.1, 0.12, BAR, 'k');
    if (k.detail < 2) for (let i = 0; i <= 8; i++) k.wbox('stone', w, (i * len) / 8 - 0.09, (i * len) / 8 + 0.09, G, y, 0, 0.16, BAR, 'bt');
    rail(k, w, 0.1, len - 0.1, y + 0.1, 0.95, -0.1, BAR, 3);
  }
  k.hpoly('stone', [[u0, v1], [u1, v1], [u1, v0], [u0, v0]], [], y + 0.1, 0xb4b1a9);
  // doors at the north end under an arched hood
  const w: WallRef = { p0: [u1, v1], dir: [0, -1] }, a = 19.2, b = 24.2;
  k.wbox('stone', w, a, b, 7.95, 10.35, 0, 0.14, 0x4b3126, 'b');
  for (let i = 0; i < 4; i++) k.wall({ p0: [u1 + 0.16, v1 - a - 0.12 - i * 1.22], dir: [0, -1] }, 1.12, 8, 10.25, [{ s0: 0.1, s1: 1.02, y0: 8.15, y1: 10.15, panes: [1, 2], depth: 0.05, lit: true }], { color: 0x4b3126, depth: 0.05, groundShade: 1 });
  const n = k.detail === 0 ? 8 : 4, Y = (t: number) => 10.55 + 1.0 * (1 - (2 * t - 1) ** 2);
  for (let i = 0; i < n; i++) { const p = i / n, q = (i + 1) / n, V = (t: number) => v1 - (a - 0.8) - t * (b - a + 1.8); sheet(k, [[u1, Y(p), V(p)], [u1 + 2.3, Y(p), V(p)], [u1 + 2.3, Y(q), V(q)], [u1, Y(q), V(q)]], 0xb9b3a6, 0.1); }
  // blue umbrellas over the tables on the terrace
  if (k.detail < 2) for (const v of UMB) { const h = g(22, v); k.column('stone', 22, v, h, h + 2.6, 0.04, 0.04, 0xb8b9b8, 5); k.lathe('stone', 22, h + 2.05, v, [[1.5, 0], [0.75, 0.32], [0, 0.56]], 0x27397c, 8); k.lathe('stone', 22, h + 2.0, v, [[0, 0.5], [1.5, 0.02]], 0x1d2a5c, 8); k.lathe('stone', 22, h + 0.7, v, [[0.7, 0], [0.7, 0.06], [0, 0.07]], 0xa7a498, 8); }
}
const UMB = [-25.9, -21.1, -16.4];

function make(k: HallKit, g: (u: number, v: number) => number): void {
  const along = (a: UV, d: UV) => (s: number) => g(a[0] + d[0] * s - d[1], a[1] + d[1] * s + d[0]);
  front(k, { p0: [E0, S0], dir: [0, -1] }, true, along([E0, S0], [0, -1]));
  front(k, { p0: [E0 - L, S0], dir: [1, 0] }, false, along([E0 - L, S0], [1, 0]));
  const o = { frame: BRONZE, blinds: 0.25, blindColor: 0xd5d2c6 }, sides: [UV, UV, (f: Face) => void][] = [
    [[E1, TN], [E1, N0], (f) => bay(f, 3.5)],
    [[E1, N0], [W0, N0], (f) => { for (let i = 0; i < 8; i++) bay(f, 3.45 + 5.72 * i, i !== 1); }],
    [[W0, N0], [W0, S1], (f) => { for (let i = 0; i < 3; i++) bay(f, 4 + 6.4 * i); }],
    [[W0, S1], [TW, S1], (f) => { for (let i = 0; i < 6; i++) bay(f, 2.95 + 5.36 * i); }],
  ];
  for (const [a, b, fn] of sides) { const e = wallAB(a, b); facade(k, e, [wall(-3, BELT), wall(BELT, EAVE)], { ...o, ground: along(a, e.w.dir as UV) }, fn); courses(k, e.w, e.len, true); }
  roofs(k); breezeway(k, g); porchSteps(k, g);
}

const mclaughlin: Landmark = {
  id: 'mclaughlin-hall',
  name: 'McLaughlin Hall',
  replaces: ['w24025435', 'w109190447'],
  views: [
    { name: 'East front from the terrace', pos: at3(44, 9.5, -4), target: at3(22, 16, 0) },
    { name: 'From above the pines', pos: at3(60, 42, 44), target: at3(8, 18, 0) },
  ],
  clearTrees: [[25.5, MID], [30, MID]].map(([u, v]) => ({ x: F.x(u, v), z: F.z(u, v), r: 3 })),
  clearProps: [[26, MID], [20, -32]].map(([u, v]) => ({ x: F.x(u, v), z: F.z(u, v), r: 3 })),
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('mclaughlin-hall', F, 34, hallMaterials(ctx), (k) => make(k, g), 55, 160);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F);
    // low tiles: walk on the slopes
    const xe = E1 + 0.5, xw = W0 - 0.5, zn = N0 - 0.5, zs = S1 + 0.5, top = EAVE + RUN * SLOPE, V = (u: number, y: number, v: number): V3 => [u, y, v];
    walk.upPoly('tile', [V(xe, EAVE, zn), V(xw, EAVE, zn), V(xw + RUN, top, zn + RUN), V(xe - RUN, top, zn + RUN)], 0); walk.upPoly('tile', [V(xe, EAVE, zn), V(xe, EAVE, zn + RUN), V(xe - RUN, top, zn + RUN)], 0);
    walk.upPoly('tile', [V(xw, EAVE, zn), V(xw, EAVE, zs), V(xw + RUN, top, zs - RUN), V(xw + RUN, top, zn + RUN)], 0); walk.upPoly('tile', [V(xw, EAVE, zs), V(TW, EAVE, zs), V(TW, top, zs - RUN), V(xw + RUN, top, zs - RUN)], 0);
    s.walk(walk, 'mclaughlin roofs');
    s.prism([[W0, S1], [TW, S1], [E1, S1], [E1, N0], [W0, N0]], -4, 21.6); s.box(xw + RUN, TW, zn + RUN, zs - RUN, 21, 23.4);
    s.box(E0 - L, E0, TN, S0, 4, 25.7); s.prism(ATTIC, 25, 27.1);
    for (let i = 0; i < ATTIC.length; i++) { const a = ATTIC[i], b = ATTIC[(i + 1) % ATTIC.length], e = wallAB(a, b), n: UV = [e.w.dir[1] * 0.35, -e.w.dir[0] * 0.35]; s.prism([a, b, [b[0] + n[0], b[1] + n[1]], [a[0] + n[0], a[1] + n[1]]], 27, 28.2); }
    s.box(E0, E0 + 1.75, MID - 2.95, MID + 2.95, 17.1, 18.85);
    for (const d of [-2.2, 2.2]) { s.post(E0 + 1.1, MID + d, 0.62, 8, 17.1); s.box(E0, E0 + 2.7, MID + d - 0.75, MID + d + 0.75, 5, 8.1); }
    porchSteps(s.k, g, s);
    s.box(BW.u0, BW.u1, BW.v0, BW.v1, 4, BW.y + 0.1); for (const u of [BW.u0, BW.u1 - 0.15]) s.box(u, u + 0.15, BW.v0, BW.v1, BW.y, BW.y + 1.05);
    for (const v of UMB) s.post(22, v, 0.7, g(22, v), g(22, v) + 0.76);
    return lod;
  },
};
export default mclaughlin;
