/**
 * Bowles Hall (George Kelham, 1929): the castle over the football field. Board-marked concrete, steep red tile roofs,
 * stone-coped gables and dormers, a battlemented tower with an octagonal stair turret, an oriel over the Tudor door,
 * an arcade along the court.
 *
 * Evidence
 * - 0.5 m lidar surface (2021): ridges, eaves, all gables and dormers, tower, chimneys, annexes, the clipped yews.
 * - The wall of the pavement and its ivy: steps of the lidar, the aerial (2022). Flagstones: photo of the porch.
 * - Photographs: "Bowles Hall exterior 1-3" (Commons, 2005), "Bowles Residential Hall 2016" and "from Maxwell Family
 *   Field" (Commons), "Bowles Hall" (Flickr: the porch, the oriel, the court from the arcade, the tower).
 * Approximate: the north, east and west fronts (no photographs found; gables, bays and dormers from the lidar).
 */
import * as THREE from 'three';
import type { XZ } from '../../data/types';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, hash, lettering, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';
import { ashlar } from '../halls/classic';
import { archedWall, block, coping, corbel, dormer, eastWall, facets, gable, gothicWall, leader, northWall, octagon, on, southWall, stack, string, tiles, westWall, winBox, type ArchSpec, type Lights, type Style } from '../gothic/parts';
import { balustrade } from '../hearst-gymnasium/parts';

const BASE = 124.51;
const F = new Frame(417.8935, -141.8537, (22.92 * Math.PI) / 180, BASE);
const P3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const ST: Style = { wall: 0xb7ae9b, trim: 0xa99e86, sash: 0x857f70, depth: 0.2, blinds: 0.6, blindColor: 0xd3d4d0 };
const JOINT = 0x9d9583;
const TILE = 0x9a5d49;
const GUTTER = 0x4c5f57;
const ROOF = 0xb9b7b0;
const BRICK = 0x94564a;
const YEW = 0x37503a;

/** Main block: u from, to (south eaves), v, eaves, ridge, pitch. */
const M = { u0: -15.2, u1: 24.1, e: 35.5, n: -17.2, s: -6.2, eave: 20.0, ridge: 27.35, mid: -11.7, pitch: 1.336, hip: 27.5 };
const E = { ridge: 24.3, mid: 30, k: 1.22, s0: 0.3, s1: 8.0, low: 14.2, apex: 19.9, lm: 29.05, u1: 34, stub: 37.7 };
const W = { u0: -15.9, u1: -4.7, n: -0.5, s: 20.6, s2: 27.6, mid: -10.3, ridge: 21.35, eave: 15.0, pitch: 1.14, low: 11.35, lmid: -9.95, lridge: 17.1 };
const TW = { u0: -11.6, u1: -4.7, v0: -10.5, v1: -3.5, flat: 20.2, roof: 25.6, top: 26.75 };
const ARCH = { floor: 7.85, at: [-0.1, 4.95, 10, 15.05, 20.1], half: 1.5, spring: 10.75, rise: 1.25, back: -9.7 };
const TURRET = { u: -6.2, v: -5.1, r: 1.75, top: 29.6 };
const YEWS = [[-2, 9], [5.2, 12], [7.4, 11.4], [11.8, 12], [1.6, 15], [6.6, 16.6], [-2, 16.8], [4, 17.8], [1.4, 20.2], [-2.6, 26.8], [1.8, 29], [-2.4, 22.4]];
const YEW_G = [5.6, 4.5, 4.7, 4.6, 3.0, 3.0, 2.4, 2.2, 1.4, -0.1, -0.7, 1.0];

const w2 = (s: number, y: number, t = 1, lh = 1.95): Lights => ({ s, y, n: 2, t, lw: 0.5, lh, lead: [2, 5] });
const w4 = (s: number, y: number, t = 1, lh = 1.9): Lights => ({ s, y, n: 4, t, lw: 0.52, lh, lead: [2, lh > 1.5 ? 5 : 3] });
const w3 = (s: number, y: number, lh = 1.9): Lights => ({ s, y, n: 3, lw: 0.52, lh, lead: [2, 5] });

/** Concrete wall with the marks of its boards; `eaves`: gutter along its top, broken at the gables given as [centre, half width]. */
function face(k: HallKit, w: WallRef, len: number, y0: number, y1: number, wins: Lights[], eaves: boolean | [number, number][] = false): void {
  gothicWall(k, w, len, y0, y1, wins, ST);
  if (k.detail === 0) ashlar(k, w, 0, len, Math.max(y0, -0.6), y1, 0.44, 99, wins.map(winBox).map((o) => ({ ...o, s0: o.s0 - 0.14, s1: o.s1 + 0.14 })), JOINT, 0.005);
  if (!eaves) return;
  let a = 0;
  for (const [c, h] of [...(eaves === true ? [] : eaves), [len + 1, 1] as [number, number]].sort((p, q) => p[0] - q[0])) { if (c - h > a) k.wbox('copper', w, a, Math.min(len, c - h), y1 - 0.14, y1 + 0.02, 0, 0.2, GUTTER, 'k'); a = c + h; }
}

export function mainBlock(k: HallKit): void {
  const { u0, u1, e, n, s: sv, eave, ridge, mid, hip, pitch } = M, g = { tile: TILE, slit: 23.9 };
  // south front on its arcade
  const ends = [W.u1, 2.42, 7.4, 12.55, 17.55, u1], q0 = 12.75;
  ARCH.at.forEach((c, i) => {
    const w = southWall(ends[i], sv), len = ends[i + 1] - ends[i], a: ArchSpec = { s: c - ends[i], half: ARCH.half, foot: ARCH.floor, spring: ARCH.spring, rise: ARCH.rise, tudor: true }, door = i === 2;
    archedWall(k, w, len, ARCH.floor - 0.1, q0, a, 0.7, ST, 0.34);
    if (!door) { k.wbox('stone', w, 0, len, 5.5, ARCH.floor - 0.1, 0, 0.02, ST.wall, 'bk'); const r: WallRef = { p0: [ends[i], sv - 0.35], dir: [1, 0] }; balustrade(k, r, a.s - a.half, a.s + a.half, ARCH.floor, 0.9, ST.trim, 9, 0.12); if (!k.detail) { for (let j = 1; j < 14; j++) k.panel('metal', r, a.s - a.half + j * 0.214 - 0.012, a.s - a.half + j * 0.214 + 0.012, ARCH.floor + 0.9, ARCH.floor + 2, -0.1, 0x23211f); k.panel('metal', r, a.s - a.half, a.s + a.half, ARCH.floor + 1.97, ARCH.floor + 2.01, -0.09, 0x23211f); } }
    else {
      // the carved frame over the door, with the name
      const q = on(w), T = a.s; k.wbox('stone', w, T - 1.95, T + 1.95, 12.28, 12.62, 0, 0.1, 0xb6a585, 'k');
      for (const x of [-1, 1]) { k.poly('stone', x > 0 ? [q(T + 0.5, 0.02, 12.28), q(T + 1.35, 0.02, 11.6), q(T + 1.95, 0.02, 11.3), q(T + 1.95, 0.02, 12.28)] : [q(T - 0.5, 0.02, 12.28), q(T - 1.95, 0.02, 12.28), q(T - 1.95, 0.02, 11.3), q(T - 1.35, 0.02, 11.6)], 0xa99878); k.wbox('stone', w, T + x * 2.0 - 0.08, T + x * 2.0 + 0.08, 10.6, 12.72, 0, 0.14, ST.trim, 'k'); }
      k.wbox('stone', w, T - 2.08, T + 2.08, 12.62, 12.76, 0, 0.16, ST.trim, 'k');
      if (k.detail < 2) lettering(k, w, T, 12.45, 'BOWLES HALL', 0.19, 0x6b5d45, 0.115, 0.035);
      const st = 5; for (let j = 0; j < st; j++) k.box('paving', c - 1.75 - j * 0.28, c + 1.75 + j * 0.28, 5.5, ARCH.floor - (j + 1) * 0.17, sv + j * 0.36, sv + (j + 1) * 0.36, BRICK);
    }
  });
  // inside the arcade: paving, beams, the back wall with its windows and the oak door
  const bw = southWall(W.u1, ARCH.back), bl = u1 - W.u1;
  k.hpoly('paving', [[W.u1, ARCH.back], [u1, ARCH.back], [u1, sv], [W.u1, sv]], [], ARCH.floor, BRICK); k.hpoly('stone', [[W.u1, ARCH.back], [u1, ARCH.back], [u1, sv], [W.u1, sv]], [], q0 - 0.1, 0x564e41, true);
  k.wall(bw, bl, ARCH.floor, q0, ARCH.at.flatMap((c, i): HallOpening[] => (i === 2 ? [{ s0: c - W.u1 - 0.85, s1: c - W.u1 + 0.85, y0: ARCH.floor, y1: ARCH.floor + 2.75, fill: 'door' as const, doorColor: 0x6b4126, arch: true }] : [{ s0: c - W.u1 - 1.5, s1: c - W.u1 + 1.5, y0: ARCH.floor + 0.6, y1: ARCH.floor + 2.9, panes: [6, 4] as [number, number] }])), { color: 0x857c6b, depth: 0.15, litFraction: 0.9 });
  if (k.detail < 2) for (let i = 0; i < 12; i++) k.box('wood', W.u1 + 1.2 + i * 2.4, W.u1 + 1.45 + i * 2.4, q0 - 0.38, q0 - 0.1, ARCH.back, sv - 0.7, 0x3d3126, 't');
  for (const c of [7.4, 12.55]) k.box('stone', c - 0.2, c + 0.2, ARCH.floor, q0, ARCH.back, sv - 0.7, ST.wall);
  // storeys above
  const w = southWall(W.u1, sv), s = (u: number) => u - W.u1, rows = [13.85, 17.3];
  const between = [3.25, 5.55, 13.75, 16.05, -3.6, 23.0].flatMap((u) => rows.map((y) => w2(s(u), y)));
  face(k, w, bl, q0, eave, [...between, ...[0, 20].flatMap((u) => [w4(s(u), 13.85), { ...w4(s(u), 17.3), label: true }])], [0, 10, 20].map((u) => [s(u), 3]));
  if (k.detail === 0) for (const u of [0, 20]) for (const x of [-1.02, -0.34, 0.34, 1.02]) k.panel('stone', w, s(u) + x - 0.27, s(u) + x + 0.27, 15.95, 17.1, 0.012, ST.trim);
  for (const u of [0, 10, 20]) gable(k, w, s(u), 2.85, eave, 23.05, 25.95, 5.4, ST, { ...g, wins: [w4(s(u), 20.75, 1, 1.25)] });
  for (const u of [5, 15]) dormer(k, w, { s: s(u), y: 20.7, n: 4, lw: 0.52, lh: 1.45, lead: [2, 4] }, eave, pitch, ST, TILE);
  dormer(k, w, { s: s(-3.75), y: 20.7, n: 2, lw: 0.52, lh: 1.45, lead: [2, 4] }, eave, pitch, ST, TILE, 0.05);
  for (const u of [2.5, 17.5]) leader(k, w, s(u), 7.5, eave, GUTTER);
  // oriel over the door
  const oc = s(10), st: Style = { ...ST, wall: 0xbdb5a0 }, o = { half: 1.0, cant: 0.62, pr: 0.95 }, q = on(w);
  corbel(k, w, oc, o.half, o.cant, o.pr, 12.85, 13.95, ST);
  facets(w, oc, o.half, o.cant, o.pr).forEach(({ w: f, len }, i) => {
    const m = len / 2, n3 = i === 1 ? 3 : 1, lw = i === 1 ? 0.46 : 0.5;
    gothicWall(k, f, len, 13.95, 19.35, [{ s: m, y: 14.15, n: n3, lw, lh: 1.85, lead: [2, 5] }, { s: m, y: 17.15, n: n3, lw, lh: 1.75, arch: true, lead: [2, 5] }], st);
    if (!k.detail) for (let j = 0; j < n3; j++) { const x = m + (j - (n3 - 1) / 2) * (lw + 0.15); k.wbox('stone', f, x - 0.24, x + 0.24, 16.2, 16.98, 0, 0.03, 0x9e9680, 'k'); k.wbox('stone', f, x - 0.13, x + 0.13, 16.4, 16.82, 0.03, 0.09, ST.trim, 'k'); }
    string(k, f, -0.05, len + 0.05, 19.35, ST, 0.22, 0.4); k.wbox('stone', f, 0, len, 19.35, 19.95, -0.2, 0.04, st.wall, 'bk'); if (k.detail < 2) k.wbox('stone', f, -0.05, len + 0.05, 19.95, 20.07, -0.25, 0.12, ST.trim, 'k');
  });
  k.poly('stone', [q(oc - 1.62, 0, 20.05), q(oc + 1.62, 0, 20.05), q(oc + 1, 0.95, 20.0), q(oc - 1, 0.95, 20.0)].reverse(), ST.trim); k.upPoly('stone', [q(oc - 1.62, 0, 20.05), q(oc + 1.62, 0, 20.05), q(oc + 1, 0.95, 20.0), q(oc - 1, 0.95, 20.0)], ST.trim);
  // roof
  tiles(k, TILE, [u0, eave, sv - 0.04], [33.5, eave, sv - 0.04], [hip, ridge, mid], [u0, ridge, mid]); tiles(k, TILE, [u0, eave, n + 0.04], [33.5, eave, n + 0.04], [hip, ridge, mid], [u0, ridge, mid]);
  k.cap([u0, ridge, mid], [hip, ridge, mid], TILE);
  // north front: gables, dormers, the flat-topped stair block, the bay
  const nw = northWall(e, n), t = (u: number) => e - u, nr = [10.3, 13.85, 17.3], nu = [-13.6, -11, -8.4, -6, -3.4, 3.4, 5.6, 15, 17.2, 19.7, 22.2, 24.6, 27, 30, 32.6];
  face(k, nw, e - u0, 7, eave, nu.flatMap((u) => nr.map((y) => w2(t(u), y))).concat([w3(t(0), 10.3)]), [[t(-9.7), 2.95], [t(0), 2.95], [t(10.4), 2.5], [t(19.7), 2.95], [t(30), 2.95]]);
  for (const u of [-9.7, 0, 19.7]) gable(k, nw, t(u), 2.8, eave, 22.9, 25.9, 5.4, ST, { ...g, wins: [w4(t(u), 20.75, 1, 1.25)] });
  gable(k, nw, t(30), 2.8, eave, 21.1, 24.4, 3, ST, { ...g, slit: 22.6 });
  for (const u of [-13.6, -4.8, 4.9, 15.2, 25]) dormer(k, nw, { s: t(u), y: 20.6, n: u < -13 ? 2 : 4, lw: 0.52, lh: 1.4, lead: [2, 4] }, eave, pitch, ST, TILE);
  facets(nw, t(0), 1.35, 0.65, 0.8).forEach(({ w: f, len }, i) => face(k, f, len, 7, 20.2, nr.map((y) => ({ s: len / 2, y, n: i === 1 ? 4 : 1, lw: i === 1 ? 0.5 : 0.55, lh: 1.95, lead: [2, 5] as [number, number] }))));
  block(k, 'stone', [[-2, n], [-1.35, n - 0.8], [1.35, n - 0.8], [2, n]], 20.2, 20.4, ST.trim);
  for (const [f, l] of [[northWall(12.9, n - 0.02), 5], [westWall(7.9, n), 6], [eastWall(12.9, n + 6), 6]] as [WallRef, number][]) face(k, f, l, eave, 25, l === 5 ? [w2(2.5, 21.2)] : []);
  k.hpoly('roof', [[7.9, n], [12.9, n], [12.9, n + 6], [7.9, n + 6]], [], 25, ROOF);
  // west gable over the annex; chimneys
  const ww = westWall(u0, n), wq = on(ww), d = sv - n;
  face(k, ww, d, 13.5, eave, [w2(2.2, 16.6), w2(8.6, 16.6)]); gable(k, ww, d / 2, d / 2, eave, eave, ridge + 0.45, 0, ST, { tile: TILE }); void wq;
  stack(k, ww, d / 2 - 0.4, 1.1, 0.7, 13.5, 28.6, 30.9, ST, 0.9);
  k.box('stone', 23.9, 25.1, 24, 29.2, -13.2, -10.8, ST.wall); for (const z of [-12.6, -11.4]) { octagon(k, 24.5, z, 0.5, 0.42, 29.2, 30.1, ST.wall, false); octagon(k, 24.5, z, 0.5, 0.5, 30.1, 30.4, ST.trim); }
}

/** East wing: hipped into the main roof, then a lower gabled end with a stub to the side. */
export function eastWing(k: HallKit): void {
  const { ridge, mid, k: sl, s0, s1, low, apex, lm, u1, stub } = E, e = M.e, ee = ridge - sl * (e - mid), g = { tile: TILE };
  const ew = eastWall(e, s0), el = s0 - M.n, t = (v: number) => s0 - v, rows = [6.95, 10.3, 13.85];
  face(k, ew, el, 5, ee, [-15.4, -12.8, -10.2, -7.6, -2, 0.2 - 1.5].flatMap((v) => rows.map((y) => w2(t(v), y))), [[t(-11.7), 2.55], [t(-4.9), 2.35]]);
  facets(ew, t(-5.15), 0.95, 0.5, 0.6).forEach(({ w, len }, i) => face(k, w, len, 5, 16.6, rows.map((y) => ({ s: len / 2, y, n: i === 1 ? 3 : 1, lw: 0.48, lh: 1.95, lead: [2, 5] as [number, number] }))));
  block(k, 'stone', [[e, -6.6], [e + 0.6, -6.1], [e + 0.6, -4.2], [e, -3.7]], 16.6, 16.8, ST.trim);
  gable(k, ew, t(-11.7), 2.4, ee, 20.6, 23.2, 4, ST, { ...g, wins: [w3(t(-11.7), 18.3, 1.6)], slit: 21.3 }); gable(k, ew, t(-4.9), 2.2, ee, 20.3, 22.6, 4, ST, { ...g, wins: [w3(t(-4.9), 18.3, 1.6)], slit: 20.9 });
  tiles(k, TILE, [e - 0.04, ee, M.n], [e - 0.04, ee, s0], [mid, ridge, s0], [mid, ridge, M.n]); tiles(k, TILE, [mid, ridge, -9.4], [M.hip, M.ridge, M.mid], [mid, ridge, -14]);
  tiles(k, TILE, [27.2, 20.95, M.s - 2], [27.2, 20.95, s0], [mid, ridge, s0], [mid, ridge, M.s - 2]); k.hpoly('tile', [[M.u1, M.s - 2], [27.3, M.s - 2], [27.3, s0], [M.u1, s0]], [], 20.95, TILE);
  k.cap([mid, ridge, M.s - 3.2], [mid, ridge, s0], TILE);
  // court side and the upper south gable
  const cw = westWall(M.u1, M.s), cl = s1 - M.s, c = (v: number) => v - M.s;
  face(k, cw, s0 - M.s, 5, 20.95, [-4.6, -2].flatMap((v) => [...rows, 17.3].map((y) => w2(c(v), y))), true);
  face(k, { p0: [M.u1, s0], dir: [0, 1] }, s1 - s0, 3, low, [2.1, 5.4].flatMap((s) => [6.95, 10.3].map((y) => w2(s, y))), true); void cl;
  const sw = southWall(M.u1, s0), q = on(sw), x = (u: number) => u - M.u1;
  k.poly('stone', [q(0, 0, 13), q(x(e), 0, 13), q(x(e), 0, ee + 0.3), q(x(mid), 0, ridge + 0.45), q(x(27.2), 0, 21.25), q(0, 0, 21.2)], ST.wall); k.poly('stone', [q(x(e), -0.35, ee), q(0, -0.35, 20.9), q(0, -0.35, 21.2), q(x(27.2), -0.35, 21.25), q(x(mid), -0.35, ridge + 0.45), q(x(e), -0.35, ee + 0.3)], ST.wall, 0.9);
  for (const [a, ya, b, yb] of [[27.2, 21.25, mid, ridge + 0.45], [e + 0.1, ee + 0.25, mid, ridge + 0.45]]) { const p = (f: number, out: number, up: number): V3 => q(x(a + (b - a) * f), out, ya + (yb - ya) * f + up), f: V3[] = [p(0, 0.1, -0.2), p(1, 0.1, -0.2), p(1, 0.1, 0.04), p(0, 0.1, 0.04)]; k.poly('stone', a > b ? [...f].reverse() : f, ST.trim); k.upPoly('stone', [p(0, 0.1, 0.04), p(1, 0.1, 0.04), p(1, -0.45, 0.04), p(0, -0.45, 0.04)], ST.trim); }
  face(k, eastWall(u1, 2.35), 2.35 - s0, 2.5, low, [], true); face(k, { p0: [u1, s0], dir: [1, 0] }, e - u1, 3, 13.05, []);
  // low end: gable to the lawn, stub with its own gable to the east
  const fw = southWall(M.u1, s1), half = (u1 - M.u1) / 2, r3 = [6.95, 10.3];
  face(k, fw, u1 - M.u1, 2.5, low - 0.3, [2.75, 7.35].flatMap((s) => r3.map((y) => w4(s, y)))); gable(k, fw, half, half, low - 0.3, low - 0.3, apex + 0.5, s1 - s0, ST, { ...g, slit: 17.0 });
  // (window of the top room, set on the gable's face)
  gothicWall(k, { p0: [M.u1 + half - 1.6, s1 + 0.03], dir: [1, 0] }, 3.2, 13.5, 15.6, [w4(1.6, 13.75, 1, 1.6)], { ...ST, depth: 0.14 }); k.wbox('stone', fw, half - 1.6, half + 1.6, 15.55, 15.6, 0, 0.04, ST.wall, 'bk');
  const se = 14.6, sn = 2.3, sm = (sn + s1) / 2, sr = 18.3;
  face(k, southWall(u1, s1), stub - u1, 2.5, se, r3.map((y) => w2(1.9, y)), true); face(k, eastWall(stub, s1), s1 - sn, 2.5, se, r3.map((y) => w2(2.85, y))); face(k, northWall(stub, sn), stub - e + 1.5, 2.5, se, [], true);
  gable(k, eastWall(stub, s1), (s1 - sn) / 2, (s1 - sn) / 2, se, se, sr + 0.5, stub - lm, ST, { ...g, slit: 16.4 }); void sm;
  k.box('stone', 31.4, 34.4, 14, 19.6, s0 + 0.05, 2.5, ST.wall); leader(k, fw, u1 - M.u1, 3, se, GUTTER);
}

/** West wing down the slope: two gabled lengths, tall stair gable, bay, the side door. */
export function westWing(k: HallKit): void {
  const { u0, u1, n, s, s2, mid, ridge, eave, pitch, low, lmid, lridge } = W, g = { tile: TILE }, L = s - n, rows = [2.3, 5.6, 8.9, 12.2];
  const ew = eastWall(u1, s2), t = (v: number) => s2 - v, main: WallRef = { p0: [u1, s], dir: [0, -1] }, m = (v: number) => s - v;
  face(k, ew, s2 - s, -1.5, low, [...rows.slice(0, 3).map((y) => w2(t(25.3), y)), w2(t(22.0), 8.9)], true);
  face(k, main, L, -0.5, eave, [...rows.slice(1).flatMap((y) => [15.3, 11.6, 9.7, 1.2].map((v) => (v === 15.3 ? w3(m(v), y) : w2(m(v), y)))), w2(m(18.2), 7.4, 1, 1.6), w2(m(18.2), 10.7, 1, 1.6)], [[m(18.2), 2], [m(4.4), 2.3]]);
  gable(k, main, m(18.2), 1.85, eave, 17.5, 20.1, 5, ST, { ...g, slit: 18.2, wins: [] });
  gothicWall(k, { p0: [u1 + 0.04, 18.95], dir: [0, -1] }, 1.5, 13.7, 17.5, [w2(0.75, 13.9, 2, 1.65)], { ...ST, depth: 0.12 }); k.wbox('stone', main, m(18.95), m(17.45), 17.44, 17.5, 0, 0.05, ST.wall, 'bk');
  for (const v of [15.2, 10.6]) dormer(k, main, { s: m(v), y: 15.7, n: 4, lw: 0.5, lh: 1.35, lead: [2, 4] }, eave, pitch, ST, TILE);
  gable(k, main, m(4.4), 2.15, eave, 17.3, 19.9, 5, ST, { ...g, slit: 18.1, wins: [w4(m(4.4), 15.3, 1, 1.35)] });
  const bay = (w: WallRef, c: number, half: number, y0: number, y1: number, ys: number[]) => {
    const pr = 0.75; facets(w, c, half, 0.55, pr).forEach(({ w: f, len }, i) => { face(k, f, len, y0, y1, ys.map((y) => ({ s: len / 2, y, n: i === 1 ? (half > 1.2 ? 4 : 3) : 1, lw: i === 1 ? 0.48 : 0.5, lh: 1.9, lead: [2, 5] as [number, number] }))); if (k.detail < 2) k.wbox('stone', f, -0.04, len + 0.04, y1 - 0.12, y1 + 0.1, -0.1, 0.12, ST.trim, 'k'); string(k, f, 0, len, y1 - 0.75, ST, 0.12, 0.24); });
    const q = on(w); k.upPoly('stone', [q(c - half - 0.55, 0, y1 + 0.08), q(c + half + 0.55, 0, y1 + 0.08), q(c + half, pr, y1), q(c - half, pr, y1)], ST.trim);
  };
  bay(main, m(4.4), 1.05, 4.5, 14.9, [5.6, 8.9, 12.2]);
  // low length: wall dormer, little oriel, porch roof and door
  const wd: WallRef = { p0: [u1, 23.7], dir: [0, -1] }; face(k, wd, 23.7 - s, low, 14.1, [w2(1.6, 12.0, 1, 1.75)], true); k.quad('stone', [u1, low, 23.7], [u1 - 3, low, 23.7], [u1 - 3, 14.1, 23.7], [u1, 14.1, 23.7], ST.wall); k.hpoly('tile', [[u1 - 3.2, s], [u1 + 0.15, s], [u1 + 0.15, 23.8], [u1 - 3.2, 23.8]], [], 14.12, TILE);
  corbel(k, ew, t(21.9), 0.62, 0.42, 0.7, 4.7, 5.15, ST); facets(ew, t(21.9), 0.62, 0.42, 0.7).forEach(({ w, len }, i) => gothicWall(k, w, len, 5.15, 8.1, [{ s: len / 2, y: 5.9, n: i === 1 ? 2 : 1, lw: 0.44, lh: 1.85, lead: [2, 5] }], ST));
  { const q = on(ew), c = t(21.9); k.poly('stone', [q(c - 1.04, 0, 8.6), q(c - 0.62, 0.8, 8.1), q(c + 0.62, 0.8, 8.1), q(c + 1.04, 0, 8.6)], ST.trim); k.poly('stone', [q(c - 1.1, 0, 8.1), q(c - 0.62, 0.8, 8.1), q(c - 1.04, 0, 8.6)], ST.trim); k.poly('stone', [q(c + 0.62, 0.8, 8.1), q(c + 1.1, 0, 8.1), q(c + 1.04, 0, 8.6)], ST.trim); }
  k.wbox('tile', ew, t(23.5), t(20.2), 4.15, 4.35, 0, 2.0, 0x6d6a60, ''); if (k.detail < 2) for (const v of [23.2, 20.5]) { const [a, , b] = on(ew)(t(v), 1.75, 0); k.box('wood', a - 0.12, a + 0.12, 0.2, 4.15, b - 0.12, b + 0.12, 0x5b4a38); }
  k.wbox('wood', ew, t(22.6), t(21.2), 1.05, 3.45, 0, 0.05, 0x5f3d25, 'k'); k.wbox('paving', ew, t(23.4), t(20.3), -0.6, 1.05, 0, 2.0, 0xa9a294, 'k'); for (let i = 0; i < 4; i++) k.wbox('paving', ew, t(23.4) - (i + 1) * 0.36, t(23.4) - i * 0.36, -0.8, 1.05 - (i + 1) * 0.22, 0, 1.6, 0xa9a294, 'k');
  // south gables
  const gw = (z: number, a: number, b: number, yb: number, ys: number, c: number, ap: number, slit: number) => { const w = southWall(a, z), x = (u: number) => u - a, q = on(w); k.poly('stone', [q(0, 0, yb), q(b - a, 0, yb), q(b - a, 0, ys), q(x(c), 0, ap), q(0, 0, ys)], ST.wall); k.poly('stone', [q(b - a, -0.35, yb), q(0, -0.35, yb), q(0, -0.35, ys), q(x(c), -0.35, ap), q(b - a, -0.35, ys)], ST.wall, 0.9); gable(k, w, x(c), Math.min(x(c), b - c), ys, ys, ap, 0, ST, { tile: TILE, slit }); };
  face(k, southWall(-15.2, s2), u1 + 15.2, -1.5, low + 0.2, [w4(2.2, 2.3), w4(8.6, 2.3), w2(1.6, 5.6), w2(9.2, 5.6), w2(1.6, 8.9), w2(9.2, 8.9)]);
  gw(s2, -15.2, u1, low + 0.15, low + 0.2, lmid, lridge + 0.55, 14.8); gw(s, u0, u1, low - 1, eave + 0.2, mid, ridge + 0.5, 18.9);
  bay(southWall(-15.2, s2), 5.2, 1.5, -1.5, 10.1, [2.3, 5.6, 8.9 - 0.9]); gothicWall(k, { p0: [-11.6, s2 + 0.03], dir: [1, 0] }, 3.3, 11.6, 14, [w4(1.65, 11.9, 1, 1.7)], { ...ST, depth: 0.14 });
  // west front
  const ww = westWall(u0, n), x = (v: number) => v - n;
  face(k, ww, L, 2, eave, [1.2, 7.4, 9.4, 11.4, 17, 19].flatMap((v) => rows.slice(v < 12 ? 2 : 1).map((y) => w2(x(v), y))), [[x(4.4), 2.3], [x(14.1), 2.3]]);
  gable(k, ww, x(4.4), 2.15, eave, 17.3, 19.9, 5, ST, { ...g, slit: 18.1, wins: [w4(x(4.4), 15.3, 1, 1.35)] }); gable(k, ww, x(14.1), 2.15, eave, 17.0, 19.5, 5, ST, { ...g, slit: 17.7, wins: [w4(x(14.1), 15.3, 1, 1.3)] });
  bay(ww, x(4.5), 1.05, 5, 14.9, [8.9, 12.2]); bay(ww, x(14.1), 1.05, 3, 14.9, [5.6, 8.9, 12.2]); for (const v of [9.4, 18.2]) dormer(k, ww, { s: x(v), y: 15.7, n: 4, lw: 0.5, lh: 1.35, lead: [2, 4] }, eave, pitch, ST, TILE);
  face(k, westWall(-15.2, s), s2 - s, -0.5, low, [w2(6.2, 8.4)], true);
  const sh = { a: -20, v0: 21.3, v1: 26, e: 10.6, r: 13.1 }; face(k, southWall(sh.a, sh.v1), 4.8, 0, sh.e, [w3(2.4, 2.4), w3(2.4, 5.8)], true); face(k, northWall(-15.2, sh.v0), 4.8, 1, sh.e, [w2(2.4, 5.8)], true);
  face(k, westWall(sh.a, sh.v0), sh.v1 - sh.v0, 0, sh.e, [w2(2.35, 5.8), w2(2.35, 2.8)]); gable(k, westWall(sh.a, sh.v0), 2.35, 2.35, sh.e, sh.e, sh.r + 0.5, 6, ST, g);
  // roofs, chimney
  for (const [a, b, c, r, z0, z1, ye] of [[u0, u1, mid, ridge, n, s, eave], [-15.2, u1, lmid, lridge, s, s2, low]]) { for (const e of [a + 0.04, b - 0.04]) tiles(k, TILE, [e, ye, z0], [e, ye, z1 - 0.1], [c, r, z1 - 0.1], [c, r, z0]); k.cap([c, r, z0], [c, r, z1 - 0.1], TILE); }
  k.box('stone', -9.4, -7.6, 18, 22.4, 5.9, 7.7, ST.wall); for (const a of [-8.95, -8.05]) { octagon(k, a, 6.8, 0.52, 0.42, 22.4, 23.0, ST.trim, false); octagon(k, a, 6.8, 0.4, 0.4, 23.0, 25.0, ST.wall, false); octagon(k, a, 6.8, 0.52, 0.52, 25.0, 25.3, ST.trim); }
  k.quad('stone', [u0, eave - 1, n], [u1, eave - 1, n], [u1, eave - 1, n], [u0, eave - 1, n], ST.wall);
}

/** Flat block in the corner of the court and the tower with its turret. */
export function tower(k: HallKit): void {
  const { u0, u1, v0, v1, flat, roof, top } = TW, a = -15.6, top0 = flat + 0.75, rows = [10.3, 13.85, 17.3];
  const ew = eastWall(u1, W.n), ss = southWall(a, W.n), ww = westWall(a, M.s);
  face(k, ew, W.n - M.s, 5, top0, rows.map((y) => w3(2.6, y))); coping(k, ew, 0, W.n - M.s, flat, top0, ST);
  face(k, ss, u1 - a, W.eave - 1, top0, [w2(2.4, 18.2, 1, 1.5), w2(8.6, 18.2, 1, 1.5)]); coping(k, ss, 0, u1 - a, flat, top0, ST);
  face(k, ww, W.n - M.s, 5, top0, rows.map((y) => w2(2.8, y))); coping(k, ww, 0, W.n - M.s, flat, top0, ST);
  k.hpoly('roof', [[a, M.s], [u1, M.s], [u1, W.n], [a, W.n]], [], flat, ROOF);
  const sides: [WallRef, number, Lights[]][] = [[southWall(u0, v1), u1 - u0, [w2(2.2, 21.4, 1, 1.5)]], [eastWall(u1, v1), v1 - v0, [{ s: 4.6, y: 22.6, n: 1, lw: 0.4, lh: 1.2, near: true }]], [northWall(u1, v0), u1 - u0, []], [westWall(u0, v0), v1 - v0, []]];
  for (const [w, len, wins] of sides) {
    face(k, w, len, flat, roof, wins); string(k, w, 0, len, roof + 0.1, ST, 0.2, 0.4);
    // open parapet of little arches
    k.wbox('stone', w, 0, len, roof + 0.1, roof + 0.35, -0.3, 0.05, ST.wall, 'b'); k.wbox('stone', w, -0.05, len + 0.05, top - 0.22, top, -0.34, 0.09, ST.trim, '');
    const n = k.detail === 2 ? 1 : Math.round(len / 0.62); if (k.detail === 2) k.quad('stone', on(w)(0, -0.1, roof + 0.35), on(w)(len, -0.1, roof + 0.35), on(w)(len, -0.1, top - 0.22), on(w)(0, -0.1, top - 0.22), ST.wall, 0.7); else for (let i = 0; i <= n; i++) { const s = (i * len) / n; k.wbox('stone', w, Math.max(0, s - 0.13), Math.min(len, s + 0.13), roof + 0.35, top - 0.22, -0.26, 0.02, ST.wall, 'tb'); }
  }
  k.hpoly('roof', [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [], roof, ROOF);
  const T = TURRET; octagon(k, T.u, T.v, T.r, T.r, flat, T.top, ST.wall);
  if (k.detail < 2) { for (const y of [roof + 0.1, 29.0]) { octagon(k, T.u, T.v, T.r + 0.02, T.r + 0.15, y - 0.4, y - 0.12, ST.trim, false); octagon(k, T.u, T.v, T.r + 0.15, T.r + 0.15, y - 0.12, y + 0.02, ST.trim); } }
  for (let i = 0; i < 8; i++) { const t = ((i + 0.5) / 8) * Math.PI * 2, d = T.r / Math.cos(Math.PI / 8) - 0.2; k.sub(T.u + d * Math.cos(t), T.v - d * Math.sin(t), (-t * 180) / Math.PI, () => k.box('stone', -0.18, 0.2, T.top, T.top + 0.85, -0.46, 0.46, ST.wall)); }
  if (k.detail < 2) { octagon(k, T.u, T.v, T.r * 0.82, T.r * 0.82, T.top, T.top + 0.02, ROOF); k.column('metal', T.u, T.v, T.top, 38.6, 0.07, 0.035, 0xe4e4e0, 6); }
}

/** Low service buildings on the hill side. */
export function annexes(k: HallKit): void {
  const box = (a: number, b: number, c: number, d: number, y0: number, y1: number, rows: number[], skip = '') => {
    const L: [WallRef, number, string][] = [[northWall(b, c), b - a, 'n'], [southWall(a, d), b - a, 's'], [westWall(a, c), d - c, 'w'], [eastWall(b, d), d - c, 'e']];
    for (const [w, len, id] of L) if (!skip.includes(id)) { const n = Math.max(1, Math.round(len / 3.6)); face(k, w, len, y0, y1 + 0.55, rows.flatMap((y) => Array.from({ length: n }, (_, i) => w3(((i + 0.5) * len) / n, y, 1.6)))); coping(k, w, 0, len, y1, y1 + 0.55, ST); }
    k.hpoly('roof', [[a, c], [b, c], [b, d], [a, d]], [], y1, ROOF);
  };
  box(-37.5, -27.9, -15.4, -3.6, 5.5, 15.4, [8.6, 11.9]); box(-37.2, -27.9, -20.5, -15.4, 8, 14.1, [11.6], 's'); box(-27.9, M.u0, -17.4, -6.2, 6, 14.5, [8.6, 11.9], 'ew'); box(-23.2, -12.4, -20.5, -17.2, 7.5, 14.4, [9.0, 11.9], 's');
  box(3.7, 11.7, -28.3, M.n, 7.5, 12.6, [9.2], 's'); box(11.7, 13.2, -25.5, -21, 7.5, 12.6, [], 'w');
  k.wbox('stone', southWall(-23, M.s), 0, 7, 10.0, 10.25, 0, 1.8, ST.trim, ''); if (k.detail < 2) for (const u of [-22.8, -16.2]) k.box('metal', u - 0.06, u + 0.06, 7, 10, -4.62, -4.5, GUTTER);
}

/** Yew clipped to a barrel: a dark body, near with loose tufts on its skin. */
function yew(k: HallKit, u: number, v: number, g: number, h: number): void {
  const d = k.detail, n = [12, 8, 5][d], r = 0.95 + 0.14 * hash(u, v), prof: [number, number][] = d === 2 ? [[0.8, 0.1], [1, 0.75], [0, 1]] : [[0.6, 0.02], [0.9, 0.18], [1.02, 0.5], [0.94, 0.78], [0.62, 0.94], [0, 1]];
  const body = new THREE.LatheGeometry(prof.map(([a, y]) => new THREE.Vector2(a * r * 0.94, y * h)), n);
  k.geom('plant', body, new THREE.Matrix4().makeTranslation(u, g, v), YEW, (y) => 0.62 + (0.42 * y) / h); body.dispose();
  if (d) return;
  for (let i = 0; i < 230; i++) {
    const a = hash(i, u) * Math.PI * 2, f = 0.04 + 0.94 * hash(i, v, 3), j = Math.max(0, prof.findIndex((p) => p[1] >= f) - 1), [r0, f0] = prof[j], [r1, f1] = prof[j + 1], q = r * (r0 + ((r1 - r0) * (f - f0)) / (f1 - f0)) * 0.92, c = Math.cos(a), z = Math.sin(a), w = 0.08 + 0.05 * hash(i, 5), y = g + h * f;
    k.poly('plant', [[u + q * c - z * w, y, v + q * z + c * w], [u + q * c + z * w, y, v + q * z - c * w], [u + (q + 0.1) * c, y + 0.2, v + (q + 0.1) * z]], i % 3 ? YEW : 0x3e5941, 0.75 + 0.4 * f);
  }
}

/** Clipped yews along the stairs, ivy hedge under the arcade, kerb of the upper lawn. */
export function planting(k: HallKit): void {
  YEWS.forEach(([u, v], i) => yew(k, u, v, YEW_G[i] - 0.1, 4.4 + ((i * 7) % 5) * 0.16));
  if (k.detail === 2) return;
  for (const [a, b] of [[-4, 7.4], [12.9, 23.8]]) for (let u = a + 0.5; u < b; u += 1.1) k.bush(u, M.s + 0.75, 7.15, 0.62, 0x4a6436, 0.75, Math.max(1, k.detail) as 1);
  for (const [u, v] of [[8, 8.6], [13.5, 8.4]]) k.bush(u, v, 6.4, 1.15, 0x77792f, 0.85, k.detail);
  k.box('stone', 13.4, M.u1, 4.5, 7.05, 7.3, 7.6, ST.wall);
}

/** Retaining wall behind the pavement of Stadium Rim Way: [x, z] of its face and its top, steps of the lidar (2021). */
const RIM: V3[] = [[405.4, 121.9, -102.9], [406.4, 121.95, -103.4], [410, 122.1, -104.8], [415, 122.35, -106.2], [420, 122.7, -107.5], [425, 122.85, -107.85], [430, 123.25, -107.75], [433.6, 123.45, -107.5]];
/** The ivy behind it, up to the lawn (aerial: a dark strip 1.5 m wide). */
const IVY = 2.1;
/** Flagstone walks of the court: from the steps of the door, and across to the east wing; width. */
const FLAGS: [XZ, XZ, number][] = [[[429.1, -143.6], [426.7, -137.2], 2.9], [[426.7, -137.2], [424, -131.6], 2.5], [[428.2, -136.6], [439.4, -131.9], 1.7]];
type Ground = (x: number, z: number) => number;

/** Retaining wall with its ivy, and irregular stones with grass between them; `g`: ground height in the world. */
export function court(k: HallKit, g: Ground): void {
  const P = (x: number, y: number, z: number): V3 => { const [u, v] = F.uv(x, z); return [u, y - BASE, v]; };
  for (let i = 0; i + 1 < RIM.length; i++) {
    const [a, b] = [RIM[i], RIM[i + 1]], l = Math.hypot(b[0] - a[0], b[2] - a[2]), nx = (b[2] - a[2]) / l, nz = -(b[0] - a[0]) / l;
    const at = (p: V3, d: number, y: number) => P(p[0] + nx * d, y, p[2] + nz * d), lawn = (p: V3) => Math.max(g(p[0] + nx * IVY, p[2] + nz * IVY) + 0.06, p[1] - 0.3);
    k.quad('stone', at(a, 0, a[1] - 2), at(b, 0, b[1] - 2), at(b, 0, b[1]), at(a, 0, a[1]), ST.wall, 0.95); k.upPoly('stone', [at(a, 0, a[1]), at(b, 0, b[1]), at(b, 0.28, b[1]), at(a, 0.28, a[1])], ST.wall, 1.05);
    k.upPoly('plant', [at(a, 0.28, a[1] - 0.06), at(b, 0.28, b[1] - 0.06), at(b, IVY, lawn(b)), at(a, IVY, lawn(a))], 0x3f5a33, 0.85);
    if (k.detail === 0) for (let s = 0.4, n = 0; s < l; s += 1.2, n++) { const t = s / l, [u, , v] = at([a[0] + (b[0] - a[0]) * t, 0, a[2] + (b[2] - a[2]) * t], 0.75 + 0.7 * hash(i, s), 0); k.bush(u, v, a[1] + (b[1] - a[1]) * t - BASE - 0.12, 0.62 + 0.14 * hash(s, i), hash(s, 3) > 0.5 ? 0x3c5730 : 0x4a6638, 0.36, 1 + (n & 1) as 1 | 2); }
  }
  for (const [a, b, w] of FLAGS) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, q = (s: number, t: number, up: number) => { const x = a[0] + dx * s - dz * t, z = a[1] + dz * s + dx * t; return P(x, g(x, z) + up, z); };
    if (k.detail > 0) { const n = k.detail > 1 ? 1 : 4; for (let i = 0; i < n; i++) k.upPoly('stone', [q((i * l) / n, -w / 2, 0.05), q(((i + 1) * l) / n, -w / 2, 0.05), q(((i + 1) * l) / n, w / 2, 0.05), q((i * l) / n, w / 2, 0.05)], 0x97978a); continue; }
    for (const { ring, h } of flagstones(l, w)) k.upPoly('stone', ring.map(([s, t]) => q(s, t, 0.05)), h > 0.6 ? 0xb3afa5 : h > 0.25 ? 0xa39f95 : 0xaba08f, 0.94 + 0.12 * h);
  }
}

/** Stones of a walk of this length and width: cells of scattered points, drawn in from one another. */
export function flagstones(length: number, width: number): { ring: UV[]; h: number }[] {
  const A = 0.98, B = 0.72, nt = Math.ceil(width / B) + 2, seeds: (UV & { h?: number })[] = [], out: { ring: UV[]; h: number }[] = [];
  for (let i = -1; i <= length / A + 1; i++) for (let j = -nt; j <= nt; j++) seeds.push([(i + 0.5 + 0.5 * (hash(i, j, 1) - 0.5) + (j & 1) * 0.5) * A, (j + 0.62 * (hash(i, j, 2) - 0.5)) * B]);
  seeds.forEach((c, n) => {
    if (c[0] < 0.1 || c[0] > length - 0.1 || Math.abs(c[1]) > width / 2 - 0.25) return;
    let ring: UV[] = [[c[0] - 1, c[1] - 1], [c[0] + 1, c[1] - 1], [c[0] + 1, c[1] + 1], [c[0] - 1, c[1] + 1]];
    seeds.forEach((o, m) => {
      const ds = o[0] - c[0], dt = o[1] - c[1], d = Math.hypot(ds, dt);
      if (m === n || d > 2.2) return;
      const f = ([s, t]: UV) => ((s - c[0]) * ds + (t - c[1]) * dt) / d - d / 2 + 0.045, next: UV[] = [];
      ring.forEach((p, i) => { const e = ring[(i + 1) % ring.length], fp = f(p), fe = f(e); if (fp <= 0) next.push(p); if (fp <= 0 !== fe <= 0) { const t = fp / (fp - fe); next.push([p[0] + (e[0] - p[0]) * t, p[1] + (e[1] - p[1]) * t]); } });
      ring = next;
    });
    if (ring.length > 2) out.push({ ring, h: hash(n, 7) });
  });
  return out;
}

const hall: Landmark = {
  id: 'bowles-hall',
  name: 'Bowles Hall',
  replaces: ['w24025052'],
  views: [
    { name: 'Bowles Hall from Stadium Rim Way', pos: P3(12, 2, 62), target: P3(2, 13, 2) },
    { name: 'Bowles Hall, the court', pos: P3(15, 8.4, 12), target: P3(3, 15, -6) },
    { name: 'Bowles Hall, the oriel and the door', pos: P3(12, 8.4, 5), target: P3(10, 14, -6) },
    { name: 'Bowles Hall from the hill', pos: P3(-50, 36, -55), target: P3(0, 14, 0) },
  ],
  clearTrees: [[1, 10, 6.5], [4, 17.5, 6.5], [-0.5, 25, 4.5], [10, -2.5, 6], [0, -3.4, 4], [19, -3, 5.5], [10.5, 9.5, 4], [10, 2.5, 4], [1.8, 29, 2.2]].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  clearProps: [...RIM.slice(1, -1).map(([x, , z]): [number, number, number] => [...F.uv(x, z - 0.8), 1.6]), [10, -4.2, 4.5], [-2.6, 22, 3.5], ...YEWS.map(([u, v]) => [u, v, 1.3])].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('bowles-hall', F, 46, hallMaterials(ctx, { bearing: (-22.92 * Math.PI) / 180, slab: 1.2 }), (k) => { mainBlock(k); eastWing(k); westWing(k); tower(k); annexes(k); planting(k); court(k, ctx.heightAt); }, 60, 210);
    const k = new HallKit(F), s = new Solids(ctx, k), A = ARCH;
    for (let i = 0; i + 1 < RIM.length; i++) { const [a, b] = [RIM[i], RIM[i + 1]]; s.prism([F.uv(a[0], a[2]), F.uv(b[0], b[2]), F.uv(b[0], b[2] - 0.3), F.uv(a[0], a[2] - 0.3)], Math.min(a[1], b[1]) - BASE - 2, Math.max(a[1], b[1]) - BASE); }
    // arcade: floor, piers, back wall; the house over it
    s.box(W.u1, M.u1, A.back, M.s, 4, A.floor); s.box(M.u0, M.e, M.n, A.back, 4, M.eave); s.box(W.u1, M.u1, A.back, M.s, 12.4, M.eave); s.box(M.u1, M.e, A.back, M.s, 3, M.eave);
    const edges = [W.u1, ...A.at.flatMap((c) => [c - A.half, c + A.half]), M.u1]; for (let i = 0; i < edges.length; i += 2) s.box(edges[i], edges[i + 1], M.s - 0.7, M.s, 4, 12.4);
    for (const i of [0, 1, 3, 4]) s.box(A.at[i] - A.half, A.at[i] + A.half, M.s - 0.5, M.s - 0.2, 7, A.floor + 0.9); for (const c of [7.4, 12.55]) s.box(c - 0.2, c + 0.2, A.back, M.s, 7, 12.4);
    for (let j = 0; j < 5; j++) s.box(A.at[2] - 1.75 - j * 0.28, A.at[2] + 1.75 + j * 0.28, M.s + j * 0.36, M.s + (j + 1) * 0.36, 4, A.floor - (j + 1) * 0.17);
    // roofs as stepped slabs
    const steps = (a: number, b: number, c0: number, c1: number, mid: number, y0: number, r: number, along: 'u' | 'v', n = 5) => { for (let i = 0; i < n; i++) { const f = (i + 0.5) / n, p = c0 + (mid - c0) * f, q = c1 + (mid - c1) * f, y = y0 + (r - y0) * ((i + 0.75) / n); if (along === 'u') s.box(a, b, p, q, y0 - 0.5, y); else s.box(p, q, a, b, y0 - 0.5, y); } };
    steps(M.u0, M.hip + 1.5, M.n, M.s, M.mid, M.eave, M.ridge, 'u'); for (const u of [0, 10, 20]) s.box(u - 2.85, u + 2.85, M.s - 0.4, M.s, M.eave, 23.1);
    s.box(M.u1, M.e, M.s, E.s0, 3, 17.6); steps(M.s, E.s0, M.u1 - 2, M.e, E.mid, 17.6, E.ridge, 'v'); s.box(M.u1, 27.3, M.s, E.s0, 17, 20.95);
    s.box(M.u1, E.u1, E.s0, E.s1, 2, 13.9); steps(E.s0, E.s1, M.u1, E.u1, E.lm, 13.9, E.apex, 'v'); s.box(E.u1, E.stub, 2.3, E.s1, 2, 14.6); steps(E.u1, E.stub, 2.3, E.s1, 5.15, 14.6, 18.3, 'u', 4); s.box(31.4, 34.4, E.s0, 2.5, 14, 19.6);
    s.box(W.u0, W.u1, W.n, W.s, -1, W.eave); steps(W.n, W.s, W.u0, W.u1, W.mid, W.eave, W.ridge, 'v'); s.box(-15.2, W.u1, W.s, W.s2, -2, W.low); steps(W.s, W.s2, -15.2, W.u1, W.lmid, W.low, W.lridge, 'v'); s.box(-20, -15.2, 21.3, 26, 0, 10.6); steps(-20, -15.2, 21.3, 26, 23.65, 10.6, 13.1, 'u', 3);
    s.box(-15.6, W.u1, M.s, W.n, 4, TW.flat); s.box(TW.u0, TW.u1, TW.v0, TW.v1, TW.flat, TW.roof); s.post(TURRET.u, TURRET.v, TURRET.r, TW.flat, TURRET.top + 0.2);
    s.prism([[-11.5, 28.35], [-12.05, 27.6], [-7.95, 27.6], [-8.5, 28.35]], -2, 10.1); s.box(W.u1, W.u1 + 2, 20.3, 23.4, -1, 1.05); for (let i = 0; i < 4; i++) s.box(W.u1, W.u1 + 1.6, 23.4 + i * 0.36, 23.4 + (i + 1) * 0.36, -1, 1.05 - (i + 1) * 0.22); for (const [c, y] of [[4.4, 14.9]]) s.box(W.u1, W.u1 + 0.75, c - 1.1, c + 1.1, 4, y);
    s.box(-37.5, -27.9, -15.4, -3.6, 5, 15.4); s.box(-37.2, -27.9, -20.5, -15.4, 7, 14.1); s.box(-27.9, M.u0, -17.4, -6.2, 5, 14.5); s.box(-23.2, -12.4, -20.5, -17.2, 7, 14.4); s.box(3.7, 11.7, -28.3, M.n, 7, 12.6); s.box(11.7, 13.2, -25.5, -21, 7, 12.6);
    YEWS.forEach(([u, v], i) => s.post(u, v, 0.8, YEW_G[i] - 0.5, YEW_G[i] + 4.2)); s.box(13.4, M.u1, 7.3, 7.6, 4, 7.05);
    for (const c of [4.95, 10, 15.05]) { const [x, z] = F.xz(c, -8); ctx.addLamp(x, BASE + 11.9, z, { intensity: 0.7 }); } { const [x, z] = F.xz(W.u1 + 1, 21.9); ctx.addLamp(x, BASE + 3.95, z, { intensity: 0.6 }); }
    return lod;
  },
};

export default hall;
