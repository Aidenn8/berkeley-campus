/**
 * The Law Building (Warren Perry, 1951, with later wings; south addition by Ratcliff, 2011): the blank concrete west wall
 * with its two bronze quotations over the doors, the library's tall piers and louvred windows above the roof terrace, the
 * glass reading room under its thin canopy on Bancroft Way, the cream north block with its bowed reading room and drum.
 *
 * Evidence
 * - 0.5 m lidar surface (2021): every roof, the terrace, courts, steps, canopy; aerial photograph (2022) for roof plan.
 * - Photographs: campus access guide (west front, doors), "Boalt Hall ... Law School" and "UC Berkeley Boalt Hall" (Commons,
 *   the two quotations), "Berkeley (panoramio 1)" (Commons, from Bancroft Way), "Boaltsouthside" (Commons, the piers),
 *   "Berkeley boalt hall exp" (Commons, north front), "Wurster Hall from Sather Tower" (Flickr, roofs from the north-west).
 * Approximate: the east ends, the light courts between the blocks and the fronts on the two south courts, of which only
 * parts are in photographs.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, hash, lettering, letteringWidth, wallAB, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';
import { at, eastWall, northWall, on, southWall, westWall } from '../gothic/parts';
import { down } from '../music/parts';
import { CARDOZO, HOLMES } from './quotes';

const BASE = 99.93;
const F = new Frame(386.6039, 232.607, (-9.712 * Math.PI) / 180, BASE);
const P3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
type Rect = [u0: number, u1: number, v0: number, v1: number];

const CONC = 0xb0aeaa, LEDGE = 0x857c6d, CREAM = 0xd8ccb8, WARM = 0xd9c3a4, PALE = 0xe0d8ca, TILE = 0xb27459, SASH = 0x5d6463, BRONZE = 0x4c5462, LETTER = 0x98a0ac, STEEL = 0x7d858a, PAVE = 0xc2b59f, SLATE = 0x74787b, WOODEN = 0xa87443, RED = 0xb4796a;
/** West wing, its upper wall and roof; the ledge over the doors. */
const W: Rect = [-58.3, -32.8, -16.7, 39.8], WY = 13.55, WM = 0.385, L0 = 3.75, L1 = 4.12, OUT = 0.85, T = 0.93, COURT = 4.2;
const DOORS = [15.35, 41.4];
/** Library with its piers; range to the west of it; range to the east. */
const LIB: Rect = [-17.5, 25.8, 1, 14.4], LF = 15.7, LY = 19, BAYS = 7, C0 = -14.2, C1 = 22.5;
const MID: Rect = [-36.4, -9.9, -13.2, 12.7], EA: Rect = [24, 57.4, -0.2, 12.9];
const ST: Rect = [-9.9, 19.5, -19.3, 0.9], NE: Rect = [19.5, 49, -19.3, 0.5], WELL: Rect = [24, 41, -9.6, -5.6], NO: Rect = [-10, 48.6, -41.8, -27.2];
/** Reading room, terrace on its roof, canopy round it. */
const RR: Rect = [-14.7, 21.9, 21.4, 39.6], DECK = 9.2, CAN: Rect = [-17.9, 25.1, 21.4, 41.8], CY = 8.55;
const DRUM = { u: 17.3, v: -27.3, r: 14.2, y: 26 }, BOW = { u: 18.3, v: -32.6, r: 13.9 };

const wallsOf = ([a, b, c, d]: Rect): Record<'w' | 'e' | 'n' | 's', [WallRef, number]> => ({ w: [westWall(a, c), d - c], e: [eastWall(b, d), d - c], n: [northWall(b, c), b - a], s: [southWall(a, d), b - a] });
const grow = ([a, b, c, d]: Rect, g: number): Rect => [a - g, b + g, c - g, d + g];
const poly = ([a, b, c, d]: Rect): UV[] => [[a, c], [b, c], [b, d], [a, d]];

/** Openings of two sashes side by side round each centre, for every storey's sill. */
const pairs = (centres: number[], sills: number[], h = 1.95, w = 1.35, gap = 0.58): HallOpening[] => sills.flatMap((y) => centres.flatMap((c) => [-1, 1].map((e): HallOpening => ({ s0: c + (e * (w + gap)) / 2 - w / 2, s1: c + (e * (w + gap)) / 2 + w / 2, y0: y, y1: y + h, panes: [1, 2] }))));
const row = (len: number, pitch: number, from = 0): number[] => { const n = Math.max(1, Math.floor((len - from - 3.4) / pitch) + 1), o = from + (len - from - (n - 1) * pitch) / 2; return Array.from({ length: n }, (_, i) => o + i * pitch); };
function plain(k: HallKit, w: WallRef, len: number, y0: number, y1: number, ops: HallOpening[], color: number, sills = true, blinds = 0.35): void {
  k.wall(w, len, y0, y1, ops, { color, depth: 0.22, blinds, blindColor: 0xdedbd0, litFraction: 0.5, groundShade: 0.93, frameColor: SASH });
  if (k.detail === 0 && sills) for (const o of ops) if ((o.fill ?? 'window') === 'window') k.wbox('stone', w, o.s0 - 0.08, o.s1 + 0.08, o.y0 - 0.1, o.y0, 0, 0.07, color, 'k');
}

/** Hipped roof over a rectangle; `cut` stops it at that distance from the eaves. */
function hip(k: HallKit, [a, b, c, d]: Rect, y: number, m: number, rib = 0.5, cut = 99): number {
  const t = Math.min((b - a) / 2, (d - c) / 2, cut), h = y + m * t, e: V3[] = [[a, y, c], [b, y, c], [b, y, d], [a, y, d]], i: V3[] = [[a + t, h, c + t], [b - t, h, c + t], [b - t, h, d - t], [a + t, h, d - t]];
  for (let n = 0; n < 4; n++) { const q = (n + 1) % 4, pts = [e[n], e[q], i[q], i[n]]; if (Math.hypot(i[q][0] - i[n][0], i[q][2] - i[n][2]) < 0.01) pts.pop(); k.slope(pts, TILE, rib); k.cap(e[n], i[n], TILE); if (pts.length === 4) k.cap(i[n], i[q], TILE); }
  return h;
}
const hipSolid = (s: Solids, [a, b, c, d]: Rect, y: number, m: number, n: number, cut = 99): void => { const t = Math.min((b - a) / 2, (d - c) / 2, cut); for (let i = 0; i < n; i++) { const o = (t * i) / n; s.box(a + o, b - o, c + o, d - o, y - 0.6, y + (m * t * (i + 0.5)) / n); } };
/** Flat top of the walls round a roof. */
const rim = (k: HallKit, r: Rect, inner: Rect, y: number, color: number) => { k.hpoly('stone', poly(r), [poly(inner)], y, color); };

/** Glass in steel bars: nc by the rows `ys` between y0 and y1. */
function glazing(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number, nc: number, ys: number[], color = STEEL, back = 0, lit: boolean | 'mixed' = 'mixed'): void {
  k.alwaysLit = lit; k.panel('glass', w, s0, s1, y0, y1, back, 0xffffff); k.alwaysLit = false; if (k.detail === 2) return;
  const b = 0.045; for (let i = 0; i <= nc; i++) { const s = s0 + ((s1 - s0) * i) / nc; if (k.detail === 0) k.wbox('metal', w, s - b, s + b, y0, y1, back, back + 0.07, color, 'tbk'); else k.panel('metal', w, s - b, s + b, y0, y1, back + 0.03, color); } for (const y of [y0 + b, ...ys, y1 - b]) k.panel('metal', w, s0, s1, y - b, y + b, back + 0.05, color);
}
/** Steel posts with cables. */
function rail(k: HallKit, w: WallRef, len: number, y: number, h = 1.07): void {
  if (k.detail === 2) return; k.wbox('metal', w, 0, len, y + h - 0.05, y + h, -0.03, 0.03, 0xa9afb1, ''); const n = Math.max(1, Math.round(len / 1.5)); for (let i = 0; i <= n; i++) k.wbox('metal', w, (len * i) / n - 0.025, (len * i) / n + 0.025, y, y + h, -0.02, 0.02, 0xa9afb1, 'tb');
  if (k.detail === 0) for (let j = 1; j < 7; j++) for (const x of [w, { p0: at(w, len, 0), dir: [-w.dir[0], -w.dir[1]] as UV }]) k.panel('metal', x, 0, len, y + j * 0.145 - 0.007, y + j * 0.145 + 0.007, 0, 0x9aa0a2);
}

/** One of the two bronze tablets: fifteen lines of raised capitals on a dark ground. */
function tablet(k: HallKit, w: WallRef, sc: number, lines: string[]): void {
  const hw = 4, y0 = 5.75, y1 = 11.85; k.wbox('metal', w, sc - hw, sc + hw, y0, y1, 0, 0.12, BRONZE, 'k'); if (k.detail === 2) return; const p = (y1 - y0 - 0.14) / lines.length;
  lines.forEach((l, i) => {
    const y = y1 - 0.07 - (i + 1) * p + p * 0.13, words = l.split(/ +/), last = / {3,}/.test(l), wide = words.map(letteringWidth), sum = wide.reduce((t, x) => t + x, 0), h = Math.min(p * 0.74, (2 * hw - 0.36) / (sum + 0.8 * (words.length - 1))), space = (2 * hw - 0.36 - sum * h) / (words.length - 1); let s = sc - hw + 0.18;
    if (k.detail) { lettering(k, w, sc, y, l, h, LETTER, 0.15); return; }
    words.forEach((t, j) => { if (last && j === words.length - 1) s = sc + hw - 0.18 - wide[j] * h; lettering(k, w, s + (wide[j] * h) / 2, y, t, h, LETTER, 0.15, 0.17, 55); s += wide[j] * h + (last ? 0.62 * h : space); });
  });
}

/** West wing: blank upper wall with the tablets, dark ledge, deep-set windows and two doors below it. */
export function west(k: HallKit): void {
  const [a, b, c, d] = W, w = westWall(a, c), L = d - c, g: Rect = [a + 0.7, b - 0.9, c + 0.7, d - 0.9];
  k.wall(w, L, L1, WY, [], { color: CONC, groundShade: 1 }); k.wbox('stone', w, -0.02, L + 0.5, L0, L1, -0.9, OUT, LEDGE, 'k'); if (k.detail < 2) k.wbox('stone', w, 0, L, L1, L1 + 0.05, 0, OUT - 0.25, 0x9d9484, 'k'); tablet(k, w, DOORS[0], CARDOZO); tablet(k, w, DOORS[1], HOLMES);
  // below: piers, sills that slope out to the ground, two entrances
  const low: WallRef = westWall(a + 0.25, c), ws: number[] = []; for (const [s, n] of [[DOORS[0] - 3.6 - 4.1, 2], [DOORS[0] - 3.6 - 9.3, 2], [DOORS[0] + 3.5, 4], [DOORS[1] - 3.5 - 8.2, 4], [DOORS[1] + 3.6, 2], [DOORS[1] + 3.6 + 5.2, 2]]) for (let i = 0; i < n; i++) ws.push(s + i * 2.05 + 0.3);
  plain(k, low, L, -0.8, L0, [...ws.map((s): HallOpening => ({ s0: s, s1: s + 1.4, y0: T + 1.05, y1: L0, depth: 0.55, panes: [1, 2] })), ...DOORS.map((s): HallOpening => ({ s0: s - 2.15, s1: s + 2.15, y0: T, y1: L0, depth: 1.3, fill: 'none' }))], CONC, false, 0.12);
  if (k.detail === 0) for (const s of ws) k.quad('stone', at3(low, s, 0.02, T + 1.05), at3(low, s, 0.1, T), at3(low, s + 1.4, 0.1, T), at3(low, s + 1.4, 0.02, T + 1.05), 0xcbc2b0, 1);
  for (const s of DOORS) { const q: WallRef = { p0: at(low, 0, -1.28), dir: low.dir }; glazing(k, q, s - 2.1, s + 2.1, T + 0.2, 3.15, 4, [T + 0.46], 0xb4b8ba); k.panel('metal', q, s - 2.15, s + 2.15, 3.15, L0, 0.02, 0x2c2e30); k.panel('metal', q, s - 2.15, s + 2.15, 2.95, 3.15, 0.09, 0xb9bdbf); if (!k.detail) { lettering(k, q, s, 3.37, 'BERKELEY LAW', 0.2, 0xb9bdbf, 0.04, 0.14); for (const e of [-0.2, 0.2]) k.wbox('metal', q, s + e - 0.02, s + e + 0.02, T + 0.6, T + 1.9, 0.12, 0.16, 0xc9cdcf, ''); } k.hpoly('paving', [at(low, s - 2.15, 0.28), at(low, s + 2.15, 0.28), at(low, s + 2.15, -1.3), at(low, s - 2.15, -1.3)], [], T + 0.2, PAVE); k.wbox('stone', low, s - 2.15, s + 2.15, T - 0.3, T + 0.2, -0.1, 0.28, 0xb5ac9c, 'bk'); }
  // south end over the steps, east front on the court, north end
  const sw = southWall(a, d), nw = northWall(b, c), ew = eastWall(b, d); plain(k, sw, b - a, -1.5, WY, [...pairs([4.4, 10.2, 16, 21.4], [10.1]), ...pairs([16, 21.4], [5.5], 2.1), { s0: 4, s1: 7.2, y0: 1.3, y1: L0, fill: 'none', depth: 0.8 }], CONC); k.wbox('stone', sw, -0.85, b - a - 6.5, L0, L1, 0, OUT, LEDGE, 'k'); k.panel('metal', { p0: at(sw, 0, -0.78), dir: sw.dir }, 4, 7.2, 1.3, L0, 0, 0x3a3d3e);
  plain(k, nw, b - a, -0.5, WY, [...pairs([4, 10, 16], [10.1]), ...pairs([4, 10, 16], [5.2])], CONC); const cs = [4.7, 9.8, 14.9, 20, 25.1]; plain(k, ew, d - MID[3], -1, WY, [...pairs(cs, [10.3]), ...pairs(cs.slice(1), [5.6], 2.1), { s0: 3.6, s1: 5.8, y0: COURT, y1: 7.6, fill: 'none', depth: 0.3 }], CONC); glazing(k, { p0: at(ew, 0, -0.28), dir: ew.dir }, 3.65, 5.75, COURT, 7.55, 2, [5.2, 6.3], 0xd9d3c4); if (k.detail < 2) for (const [x0, x1, z0, z1] of [[3.3, 6.1, 7.6, 7.9], [3.3, 3.6, COURT, 7.6], [5.8, 6.1, COURT, 7.6]]) k.wbox('stone', ew, x0, x1, z0, z1, 0, 0.1, PALE, 'k');
  k.wall({ p0: at(ew, d - MID[2], 0), dir: ew.dir }, MID[2] - c, -0.5, WY, [], { color: CONC });
  rim(k, W, g, WY, 0xc9c2b4); hip(k, g, WY + 0.02, WM);
  // louvred boxes of the ventilation on the tiles
  const vent = (u: number, v: number, f: 'w' | 'e' | 's') => { const y = WY + WM * (f === 'w' ? u - g[0] : f === 'e' ? g[1] - u : g[3] - v), o: Rect = f === 's' ? [u - 0.95, u + 0.95, v - 1.8, v + 0.2] : f === 'w' ? [u - 0.2, u + 1.8, v - 0.95, v + 0.95] : [u - 1.8, u + 0.2, v - 0.95, v + 0.95]; k.box('metal', o[0], o[1], y - 0.2, y + 0.75, o[2], o[3], 0x6c7774); };
  for (const v of [-0.9, 12.2, 25.3]) vent(-53.2, v, 'w'); vent(-36.6, 25.3, 'e'); vent(-44.5, 36.2, 's'); k.box('stone', -46.5, -43, 15, 16.9, -13.6, -10.4, 0xc9cec8);
}
const at3 = (w: WallRef, s: number, out: number, y: number): V3 => on(w)(s, out, y);

/** Range between the west wing and the library. */
export function middle(k: HallKit): void {
  const [a, b, c, d] = MID, y = 16.5, S = southWall(W[1], d), N = northWall(b, c); plain(k, S, LIB[0] - W[1], -1, y, [...pairs([3.7, 8.2, 12.7], [11.9]), ...pairs([3.7, 12.7], [5.8], 2.1), { s0: 7, s1: 9.4, y0: COURT, y1: 7.4, fill: 'door', doorColor: 0x4b5352 }], CREAM); plain(k, N, b - W[1], 0, y, [...pairs([4, 8.4, 13.4, 17.8], [5.6, 9.2, 12.8], 1.9)], CREAM);
  const rib = 1e6, r: [V3[], V3[]] = [[[a, y, d], [LIB[0] + 1, y, d], [LIB[0] + 1, 19.1, 5.4], [a + 2, 19.1, 5.4]], [[b, y, c], [a, y, c], [a + 2, 18.6, -8.2], [b, 18.6, -8.2]]]; for (const p of r) k.slope(p, TILE, 0.5);
  k.wall(westWall(a, c), d - c, 13.4, y, [], { color: PALE }); k.slope([[a, y, c], [a, y, d], [a + 2, 19.1, 5.4], [a + 2, 18.6, -8.2]], TILE, rib); k.hpoly('roof', [[a + 2, -8.2], [b, -8.2], [b, 5.4], [a + 2, 5.4]], [], 16.7, 0xb9a79c);
  k.quad('stone', [b, 16.7, 5.4], [a + 2, 16.7, 5.4], [a + 2, 19.1, 5.4], [b, 19.1, 5.4], PALE); k.quad('stone', [a + 2, 16.7, -8.2], [b, 16.7, -8.2], [b, 18.6, -8.2], [a + 2, 18.6, -8.2], PALE); k.quad('stone', [a + 2, 16.7, 5.4], [a + 2, 16.7, -8.2], [a + 2, 18.6, -8.2], [a + 2, 19.1, 5.4], PALE);
  k.box('stone', -30, -26.4, 16.7, 21.1, -9.2, -3, 0xe4e2dc); k.box('metal', -24.5, -19, 16.7, 18.2, -5.5, -3.4, 0xa9aeae);
}

/** Library: blank frieze on tall piers, pairs of louvred windows set back behind them. */
export function library(k: HallKit): void {
  const [a, b, c, d] = LIB, f = southWall(a, LF), L = b - a, p = (C1 - C0) / BAYS, y0 = 9.4, y1 = 16.1; k.wall(f, L, 2.5, y0, [], { color: CONC }); k.wall(f, L, y1, LY, [], { color: CONC, groundShade: 1 }); for (const [x0, x1] of [[a, C0], [C1, b]]) k.wall(southWall(x0, LF), x1 - x0, y0, y1, [], { color: CONC, groundShade: 1 }); if (k.detail < 2) k.wbox('stone', f, C0 - a - 0.6, C1 - a + 0.6, 16.9, 17, 0, 0.07, 0x9e9585, 'k');
  for (const [w, u] of [[eastWall(b, LF), b], [westWall(a, d - 2), a]] as [WallRef, number][]) { void u; k.wall(w, w.dir[1] > 0 ? LF - d + 2 : LF - c, 2.5, LY, [], { color: CONC }); }
  const back: WallRef = southWall(C0, d); k.hpoly('stone', [[C0, d], [C1, d], [C1, LF], [C0, LF]], [], y1, 0xa79e8d, true); for (const [u, n] of [[C0, 1], [C1, -1]]) { const q: V3[] = [[u, y0, LF], [u, y0, d], [u, y1, d], [u, y1, LF]]; k.poly('stone', n > 0 ? q : [...q].reverse(), CONC, 0.85); } k.hpoly('paving', [[C0, d], [C1, d], [C1, LF], [C0, LF]], [], y0 + 0.02, CONC);
  const wins = Array.from({ length: BAYS }, (_, i) => [i * p + 0.62, i * p + p / 2 + 0.2]).flat().map((s): HallOpening => ({ s0: s, s1: s + p / 2 - 0.82, y0: y0 + 0.3, y1: y1 - 0.35, fill: 'none', depth: 0.3 })); k.wall(back, C1 - C0, y0, y1, wins, { color: CONC });
  for (const o of wins) { const q: WallRef = { p0: at(back, 0, -0.28), dir: back.dir }; k.panel('glassDark', q, o.s0, o.s1, o.y0, o.y1, 0, 0x5b646c); if (k.detail === 0) for (let y = o.y0 + 0.1; y < o.y1 - 0.2; y += 0.42) k.quad('metal', at3(q, o.s0, 0.16, y), at3(q, o.s1, 0.16, y), at3(q, o.s1, 0.05, y + 0.22), at3(q, o.s0, 0.05, y + 0.22), 0xd2d4d1); else if (k.detail === 1) for (let y = o.y0 + 0.3; y < o.y1 - 0.4; y += 0.84) k.panel('metal', q, o.s0, o.s1, y, y + 0.42, 0.05, 0xb9bcba); }
  for (let i = 1; i < BAYS; i++) k.wbox('stone', f, C0 - a + i * p - 0.36, C0 - a + i * p + 0.36, y0, y1, -0.95, 0, CONC, 'tb');
  rim(k, [a, b, c, LF], [a + 1, b - 0.4, c + 0.9, d - 0.3], LY, 0xc9c2b4); hip(k, [a + 1, b - 0.4, c + 0.9, d - 0.3], LY + 0.02, 0.42);
  // range to the east
  const [e0, e1, e2, e3] = EA, y = 18, r = 6.35, yr = 20.95; plain(k, southWall(b, e3), e1 - b, 2, y, [...pairs(row(e1 - b, 5.2), [14.6], 1.95), ...pairs(row(e1 - b, 5.2).filter((s) => s < 11), [5.8, 10.2], 2)], CREAM); plain(k, northWall(e1, 0.4), e1 - NE[1], 6, y, pairs([3.6], [10.6, 14.4]), CREAM); const ee = eastWall(e1, e3); plain(k, ee, e3 - 0.4, 6, y, pairs([4, 8.8], [10.6, 14.4]), CREAM); k.poly('stone', [at3(ee, 0, 0, y), at3(ee, e3 - e2, 0, y), [e1, yr, r]], CREAM);
  k.slope([[e0, y, e3], [e1, y, e3], [e1, yr, r], [e0, yr, r]], TILE, 0.5); k.slope([[e1, y, e2], [e0, y, e2], [e0, yr, r], [e1, yr, r]], TILE, 0.5); k.cap([e0, yr, r], [e1, yr, r], TILE);
}

/** Cream blocks behind: the stacks with their tiled brim and lift tower, offices round a light well, glass roof, stair towers. */
export function stacks(k: HallKit): void {
  const [a, b, c, d] = ST, y = 26.1, q = wallsOf(ST); plain(k, q.w[0], q.w[1], 2, y, [{ s0: 17.6, s1: 18.9, y0: 22.2, y1: 24.6 }, { s0: 13.2, s1: 14.6, y0: 17.2, y1: 19.6, fill: 'none', depth: 0.3 }], WARM, false); k.panel('metal', { p0: at(q.w[0], 0, -0.28), dir: q.w[0].dir }, 13.2, 14.6, 17.2, 19.6, 0, 0x8c8778); plain(k, q.s[0], q.s[1], 16, y, [], PALE); plain(k, q.n[0], q.n[1], 13, y, [], PALE); plain(k, q.e[0], q.e[1], 18, y, [], PALE);
  const g: Rect = [a + 1.5, b - 1.8, c + 1.5, d - 1.5], cut = 4, n = grow(g, -cut); rim(k, ST, g, y, 0xe2ddd2); const h = hip(k, g, y + 0.02, 0.42, 1e6, cut); k.hpoly('roof', poly(n), [], 25.5, 0xd9dbd8); for (const [w, l] of Object.values(wallsOf(n))) { const r: WallRef = { p0: at(w, l, 0), dir: [-w.dir[0], -w.dir[1]] }; k.panel('stone', r, 0, l, 25.5, h, 0, 0xcfcac0); }
  k.box('metal', -3.6, 5.6, 25.5, 29.4, -13, -9.6, 0x55605f); k.box('metal', 7, 12.8, 25.5, 28.2, -12.6, -5.4, 0xc3c7c5); k.box('metal', -2, 3, 25.5, 27.1, -7, -5.2, 0xb3b8b6);
  k.box('stone', 18.3, 22.2, 18, 30.6, -8.4, -1.6, 0xe4ded2);
  // offices
  const o = wallsOf(NE), t = 21.3, cs = row(NE[3] - NE[2], 5.4); plain(k, o.e[0], o.e[1], 6, t, pairs(cs, [10.6, 14.3, 18], 1.8), CREAM); plain(k, o.n[0], o.n[1], 13, t, [], CREAM); plain(k, o.s[0], o.s[1], 17.5, t, [], CREAM); k.hpoly('roof', poly(NE), [poly(WELL)], t - 0.05, RED); for (const [w, l] of Object.values(wallsOf(WELL))) { const r: WallRef = { p0: at(w, l, 0), dir: [-w.dir[0], -w.dir[1]] }; plain(k, r, l, 14.6, t, l > 8 ? pairs(row(l, 4.2), [18], 1.8) : [], CREAM); } k.hpoly('roof', poly(WELL), [], 14.6, 0x9aa09e); if (k.detail < 2) for (const [w, l] of Object.values(o)) k.wbox('stone', w, 0, l, t - 0.05, t + 0.25, -0.35, 0, PALE, 'b'); k.box('stone', 26, 38, 17.5, 21.35, 0.4, 6.6, CREAM); k.box('metal', 31, 37, t, 22.5, -17.5, -13.6, 0xb9beba);
  // glass roof between the blocks, stair towers at both ends
  const s0 = 2.2, s1 = 40, G = (v: number) => 14.4 + ((-19.4 - v) / 7.6) * 3.6; k.alwaysLit = 'mixed'; k.upPoly('glass', [[s0, G(-27), -27], [s1, G(-27), -27], [s1, G(-19.4), -19.4], [s0, G(-19.4), -19.4]], 0xffffff); k.alwaysLit = false; for (let i = 0; i <= 14; i++) { const u = s0 + ((s1 - s0) * i) / 14; k.upPoly('metal', [[u - 0.12, G(-27) + 0.15, -27], [u + 0.12, G(-27) + 0.15, -27], [u + 0.12, G(-19.4) + 0.15, -19.4], [u - 0.12, G(-19.4) + 0.15, -19.4]], 0xd7d9d6); }
  for (const [r, top, g0] of [[[-9.9, 2.2, -25, -19.3], 25.6, 3], [[40, 48.9, -25, -19.3], 24.6, 7]] as [Rect, number, number][]) { for (const [n2, [w, l]] of Object.entries(wallsOf(r))) if (n2 !== 's') plain(k, w, l, g0, top, l < 7 ? [{ s0: 1.8, s1: 3.9, y0: g0 + 2, y1: top - 1.6, panes: [2, 8] }] : [], PALE, false); k.hpoly('roof', poly(r), [], top - 0.02, 0xdedad0); k.panel('stone', southWall(r[0], r[3]), 0, r[1] - r[0], 20, top, 0, PALE); }
  for (const [u, e] of [[-9.6, -1], [48.4, 1]]) { const w = e < 0 ? westWall(u, NO[3]) : eastWall(u, -25); k.wall(w, 2.2, 3, 12, [], { color: PALE }); }
}

/** North block: rounded paired windows, the long band of glass that bows out over the garage, the drum on the roof. */
export function north(k: HallKit): void {
  const [a, b, c, d] = NO, y = 22.1, N = northWall(b, c), L = b - a, S = (u: number) => b - u, cs = Array.from({ length: 8 }, (_, i) => -6 + i * 7), pw = 1.62, g = [10.7, 13.35], up = cs.flatMap((u) => [15.35, 18.9].map((z): HallOpening => ({ s0: S(u) - pw, s1: S(u) + pw, y0: z, y1: z + 1.85, depth: 0.45, panes: [2, 1] })));
  const half = Math.sqrt(BOW.r ** 2 - (BOW.v - c) ** 2), bw = [BOW.u - half, BOW.u + half], flatW: [number, number][] = [[a + 1.2, a + 5.2], [a + 6, a + 10], [a + 10.8, bw[0] - 0.6]], flatE: [number, number][] = [[bw[1] + 0.6, bw[1] + 5]];
  plain(k, N, L, 3, y, [...up, ...[...flatW, ...flatE].map(([p, q]): HallOpening => ({ s0: S(q), s1: S(p), y0: g[0], y1: g[1], depth: 0.3, fill: 'none' })), ...flatW.map(([p, q]): HallOpening => ({ s0: S(q), s1: S(p), y0: 4, y1: 8.9, depth: 2.6, fill: 'none' })), ...[36, 43].map((u): HallOpening => ({ s0: S(u) - pw, s1: S(u) + pw, y0: 11.5, y1: 13.35, depth: 0.45, panes: [2, 1] }))], PALE, false, 0.08);
  const in3: WallRef = { p0: at(N, 0, -0.28), dir: N.dir }; for (const [p, q] of [...flatW, ...flatE]) glazing(k, in3, S(q), S(p), g[0], g[1], 3, [11.6, 12.5], 0xe6e8e6); for (const [p, q] of flatW) k.panel('stone', { p0: at(N, 0, -2.55), dir: N.dir }, S(q), S(p), 4, 8.9, 0, 0x3c3a37);
  if (k.detail < 2) { for (const o of up) { const s = (o.s0 + o.s1) / 2, [u, v] = at(N, s, -0.12); k.column('stone', u, v, o.y0, o.y1, 0.27, 0.27, PALE, k.detail ? 6 : 10); k.wbox('stone', N, o.s0 - 0.15, o.s1 + 0.15, o.y0 - 0.22, o.y0, 0, 0.16, PALE, 'k'); } k.wbox('stone', N, 0, L, 10.4, 10.62, 0, 0.14, PALE, 'k'); if (!k.detail) for (const u of [a + 0.6, a + 5.6, a + 10.4]) { const [x, z] = at(N, S(u), 0.05); k.column('stone', x, z, 3.5, 10.4, 0.45, 0.45, 0xd6cfc2, 12); } for (const z of [14.6, 18.2]) k.panel('stone', N, 0, L, z, z + 0.035, 0.006, 0xb9b2a5); }
  // bow
  const n = k.detail === 2 ? 5 : 12, t0 = Math.asin(half / BOW.r), p = (i: number): UV => { const t = t0 - (2 * t0 * i) / n; return [BOW.u + BOW.r * Math.sin(t), BOW.v - BOW.r * Math.cos(t)]; };
  for (let i = 0; i < n; i++) { const { w, len } = wallAB(p(i), p(i + 1)); k.panel('stone', w, 0, len, 13.35, 14.5, 0.1, PALE); k.panel('stone', w, 0, len, 8.9, g[0], 0.1, PALE); glazing(k, w, 0, len, g[0], g[1], 2, [11.6, 12.5], 0xe6e8e6); k.panel('stone', w, 0, len, 3, 8.9, -0.35, 0xb5aea2); if (k.detail < 2) { k.wbox('stone', w, -0.03, len + 0.03, 10.4, 10.62, 0.1, 0.26, PALE, 'ek'); k.wbox('metal', w, 0, len, 15.1, 15.17, 0, 0.07, 0xd9dcda, 'e'); if (!k.detail) { k.wbox('metal', w, 0, len, 14.8, 14.84, 0.01, 0.05, 0xd9dcda, 'e'); for (let j = 0; j < 9; j++) k.panel('stone', w, 0, len, 5.2 + j * 0.4, 5.28 + j * 0.4, -0.33, 0x968f84); } } }
  k.hpoly('paving', [...Array.from({ length: n + 1 }, (_, i) => p(i))], [], 14.2, 0xcac3b6); if (k.detail < 2) for (let i = 0; i <= n; i += 3) { const [u, v] = p(i); k.column('stone', u, v, 4, 13.4, 0.42, 0.42, 0xd6cfc2, k.detail ? 6 : 12); k.column('metal', u, v, 14.5, 15.1, 0.03, 0.03, 0xd9dcda, 5); }
  // ends and back
  plain(k, westWall(a, c), d - c, 2.5, y, pairs([3.6, 8, 12], [11.5, 15.35, 18.9], 1.8), PALE); plain(k, eastWall(b, d), d - c, 7, y, pairs([3, 7.2, 11.4], [11.5, 15.35, 18.9], 1.8), PALE); plain(k, southWall(a, d), b - a, 14, y, [], PALE);
  // roof with the round yard for the machines cut out of it
  const r: Rect = [a + 0.6, b - 1.1, c + 0.6, d - 0.8], m = 0.53, rv = (r[2] + r[3]) / 2, hh = (r[3] - r[2]) / 2, ry = y + m * hh, D = DRUM, yv = (v: number) => y + 0.02 + m * (hh - Math.abs(v - rv)), cu = (v: number, e: number) => D.u + e * Math.sqrt(Math.max(0, D.r ** 2 - (v - D.v) ** 2)); rim(k, NO, r, y, 0xe2ddd2);
  for (const e of [-1, 1]) { const x = e < 0 ? r[0] : r[1], xi = x - e * hh, pt = (u: number, v: number): V3 => [u, yv(v), v], arc = (v0: number, v1: number) => Array.from({ length: 7 }, (_, i) => { const v = v0 + ((v1 - v0) * i) / 6; return pt(cu(v, e), v); }); k.slope([pt(x, r[2]), ...arc(r[2], rv), pt(xi, rv)], TILE, 1e6); k.slope([pt(x, r[3]), ...arc(r[3], rv), pt(xi, rv)], TILE, 1e6); k.slope([pt(x, r[2]), pt(x, r[3]), pt(xi, rv)], TILE, 1e6); k.cap(pt(xi, rv), pt(cu(rv, e), rv), TILE); for (const v of [r[2], r[3]]) k.cap(pt(x, v), pt(xi, rv), TILE); } void ry;
  const dn = k.detail === 2 ? 8 : 20, a0 = Math.asin((r[3] - D.v) / D.r), dp = (i: number): UV => { const t = -a0 + ((Math.PI + 2 * a0) * i) / dn; return [D.u + D.r * Math.cos(t), D.v - D.r * Math.sin(t)]; }; for (let i = 0; i < dn; i++) { const { w, len } = wallAB(dp(i), dp(i + 1)); k.panel('stone', w, 0, len, y - 0.2, D.y, 0, 0xc6c0b5); k.panel('stone', { p0: at(w, len, -0.15), dir: [-w.dir[0], -w.dir[1]] }, 0, len, 21.8, D.y, 0, 0xd5d0c6); k.hpoly('stone', [at(w, 0, 0), at(w, len, 0), at(w, len, -0.15), at(w, 0, -0.15)], [], D.y, 0xd9d4ca); if (!k.detail) for (let j = 0; j < 6; j++) k.panel('stone', w, 0, len, 22.6 + j * 0.56, 22.62 + j * 0.56, 0.008, 0xa7a196); }
  k.hpoly('roof', Array.from({ length: dn + 1 }, (_, i) => dp(i)), [], 21.8, 0xdfe0dc); for (const [u0, u1, v0, v1, h] of [[14, 18, -31.5, -29.4, 23.8], [21, 25, -35.5, -32.5, 22.9], [9, 12.5, -33, -30, 23.1], [24.5, 28, -31, -29.5, 22.8]]) k.box('metal', u0, u1, 21.8, h, v0, v1, 0xb4bab8);
}

/** South addition: glass reading room, canopy with a timber underside, terrace with its planting and the stair pavilion. */
export function south(k: HallKit): void {
  const q = wallsOf(RR), z = [4.15, 8.2], rows = [5.2, 6.7]; glazing(k, q.w[0], 0, q.w[1], z[0], z[1], 12, rows); glazing(k, q.e[0], 0, q.e[1], z[0], z[1], 12, rows);
  // towards Bancroft Way: glass, a wall of pale blocks, glass behind slats
  const s = q.s[0], B = [7, 23.4]; glazing(k, s, 0, B[0], 3.9, z[1], 5, rows); glazing(k, s, B[1], q.s[1], 3.9, z[1], 9, rows); k.wbox('stone', s, B[0], B[1], 3, 8.1, 0, 0.35, 0xd6cbb8, 'bk'); if (!k.detail) { for (let i = 1; i < 9; i++) k.panel('stone', s, B[0], B[1], 3 + i * 0.57, 3.02 + i * 0.57, 0.356, 0xb1a795); for (let i = 1; i < 14; i++) k.panel('stone', s, B[0] + i * 1.17, B[0] + i * 1.17 + 0.015, 3, 8.1, 0.356, 0xb8ae9d); }
  const line: WallRef = { p0: at(s, 0, 1.25), dir: s.dir }; for (const [p0, p1] of [[-0.4, B[0]], [B[1], q.s[1] - 1.2]]) { if (k.detail === 2) { k.panel('metal', line, p0, p1, 4.9, 6.4, 0, 0x9b9a94); continue; } const n = Math.round((p1 - p0) / 1.5); for (let i = 0; i <= n; i++) k.wbox('metal', line, p0 + ((p1 - p0) * i) / n - 0.04, p0 + ((p1 - p0) * i) / n + 0.04, 3.6, 6.5, -0.1, 0, 0x59605f, 'tb'); for (let y = 4.55; y < 6.4; y += k.detail ? 0.34 : 0.17) k.wbox('metal', line, p0, p1, y, y + (k.detail ? 0.16 : 0.085), 0, 0.05, 0xd9d4c7, k.detail ? 'tbek' : 'ek'); }
  if (k.detail === 0) for (let i = 1; i < 7; i++) k.wbox('metal', line, B[0] + (i * (B[1] - B[0])) / 7 - 0.04, B[0] + (i * (B[1] - B[0])) / 7 + 0.04, 3.6, 6.5, -0.1, 0, 0x59605f, 'tb');
  // canopy, fascia, deck
  const ring = poly(CAN), hole = poly(grow(RR, 0)), edge: Rect = [RR[0] - 0.4, RR[1] + 0.4, RR[2], RR[3] + 0.5]; k.hpoly('wood', ring, [hole], CY - 0.28, WOODEN, true); k.hpoly('metal', ring, [poly(edge)], CY, 0x8d9498); for (const n of ['w', 's', 'e'] as const) { const [w, l] = wallsOf(CAN)[n]; k.panel('metal', w, 0, l, CY - 0.28, CY, 0, 0x9aa1a5); const [e, m] = wallsOf(edge)[n]; k.panel('metal', e, 0, m, CY, DECK + 0.12, 0, 0x8b9297); k.panel('metal', wallsOf(grow(RR, 0.02))[n][0], 0, wallsOf(RR)[n][1], z[1], CY - 0.2, 0, 0x3f4648); rail(k, e, m, DECK + 0.12); if (k.detail === 0) { const c = Math.round(l / 3.6); for (let i = 1; i < c; i++) k.wbox('metal', w, (l * i) / c - 0.04, (l * i) / c + 0.04, CY - 0.36, CY - 0.27, -2.6, -0.1, 0x3f4648, 'tk'); } }
  k.hpoly('paving', poly(edge), [], DECK, PAVE); if (k.detail === 0) { for (let u = edge[0] + 1.8; u < edge[1]; u += 1.8) k.upPoly('paving', [[u, DECK + 0.008, edge[2]], [u + 0.03, DECK + 0.008, edge[2]], [u + 0.03, DECK + 0.008, edge[3]], [u, DECK + 0.008, edge[3]]], 0x9d927e); for (let v = edge[2] + 1.8; v < edge[3]; v += 1.8) k.upPoly('paving', [[edge[0], DECK + 0.008, v], [edge[1], DECK + 0.008, v], [edge[1], DECK + 0.008, v + 0.03], [edge[0], DECK + 0.008, v + 0.03]], 0x9d927e); }
  // glass roof along the library's piers
  const G: Rect = [-15.3, 23.1, LF, 21.4]; k.alwaysLit = true; k.upPoly('glass', [[G[0], 9.5, G[2]], [G[1], 9.5, G[2]], [G[1], 9.38, G[3]], [G[0], 9.38, G[3]]], 0xffffff); k.alwaysLit = false; { for (let i = 0; i < 21; i++) if (i % 4 !== 1) { const u = G[0] + ((G[1] - G[0]) * i) / 21, x = G[0] + ((G[1] - G[0]) * (i + 1)) / 21; k.upPoly('stucco', [[u, 9.53, G[2]], [x, 9.53, G[2]], [x, 9.41, G[3]], [u, 9.41, G[3]]], i % 3 ? 0x7fa6b0 : 0x729aa6); } for (let i = 0; i <= 21; i++) { const u = G[0] + ((G[1] - G[0]) * i) / 21, b = i % 3 ? 0.035 : 0.12; k.upPoly('metal', [[u - b, 9.56, G[2]], [u + b, 9.56, G[2]], [u + b, 9.44, G[3]], [u - b, 9.44, G[3]]], 0xc9d0d2); } k.wbox('metal', southWall(G[0], G[3]), 0, G[1] - G[0], DECK, 9.5, 0, 0.15, 0x9aa1a5, 'k'); } glazing(k, westWall(G[0], G[2]), 0, 5.7, 4.1, 9.4, 4, rows); glazing(k, eastWall(G[1], G[3]), 0, 5.7, 4.1, 9.4, 4, rows);
  // pavilion over the stairs
  for (const [u0, u1] of [[-1, 2], [6.3, 9.4]]) { k.box('stone', u0, u1, DECK, 13.35, 23, 28.7, 0xd6cbb8); if (!k.detail) for (let i = 1; i < 7; i++) { const w = southWall(u0, 28.7); k.panel('stone', w, 0, u1 - u0, DECK + i * 0.6, DECK + i * 0.6 + 0.02, 0.006, 0xb1a795); k.panel('stone', i % 2 ? eastWall(9.4, 28.7) : westWall(-1, 23), 0, 5.7, DECK + i * 0.6, DECK + i * 0.6 + 0.02, 0.006, 0xb1a795); } } k.box('stone', 2, 6.3, 12.2, 12.75, LF, 28.7, 0xc9ccca); glazing(k, southWall(2, 28), 0, 4.3, DECK, 12.2, 4, [11.4], 0x3f4648, 0, true); for (const w of [westWall(2, LF), eastWall(6.3, 23)]) glazing(k, w, 0, 7.3, DECK, 12.2, 5, [11.2]); k.box('metal', 1.2, 7.1, 12.15, 12.6, 28, 31.2, 0x7b8286, '');
  // beds and small trees
  for (const b of BEDS) { const c = b.reduce((t, q): UV => [t[0] + q[0] / b.length, t[1] + q[1] / b.length], [0, 0] as UV); b.forEach((q, i) => { const x = b[(i + 1) % b.length], { w, len } = wallAB(q, x), h = DECK + 0.45; k.panel('stone', w, 0, len, DECK, h, 0, 0x8c7563); k.panel('stone', { p0: at(w, len, 0), dir: [-w.dir[0], -w.dir[1]] }, 0, len, DECK, h, 0, 0x8c7563); if (k.detail < 2) for (let j = 0; j < 1; j++) { const f = 0.5, g = 0.3 + 0.25 * hash(i, j, c[0]), e = (n: 0 | 1) => (q[n] + (x[n] - q[n]) * f) * (1 - g) + c[n] * g; k.bush(e(0), e(1), DECK + 0.5, 0.42 + 0.2 * hash(j, i), (i + j) % 3 ? 0x7d8256 : 0x94594a, 0.75, k.detail ? 2 : 1); } }); k.hpoly('plant', b, [], DECK + 0.4, 0x6c6a45); }
  for (const [u, v, h] of OLIVES) tree(k, u, v, DECK + 0.3, h, 1.5, 0x7b8a66, 0x8b9873); if (k.detail === 0) for (const [u, v] of SEATS) table(k, u, v, DECK, false);
}
const BEDS: UV[][] = [
  [[-9.4, 37.6], [-10.6, 29.3], [-9.8, 25.5], [-10.3, 23.5], [-12.5, 23.8], [-13.9, 28.1], [-12.1, 37.8]], [[-5.6, 37.9], [-4.3, 35.1], [-6.2, 28.7], [-7.9, 28.3], [-6.6, 35.4], [-7.2, 37.5]],
  [[-4, 26], [-4.3, 27.7], [-1.3, 32.6], [1.1, 33.1], [-0.2, 29.4], [-1.6, 27.8], [-2.7, 25.9]], [[10.2, 36.5], [14.7, 35.9], [16.8, 33.7], [12.9, 32.1], [10.2, 32.2], [8.3, 33.9]], [[20.6, 36.4], [21.7, 33.9], [19.9, 24.6], [17.2, 24.7]],
];
const OLIVES: UV3[] = [[-11.6, 26.4, 4.6], [-11.9, 30.2, 5], [-11.2, 34.4, 4.4], [19.7, 30, 5], [20.3, 34, 5.2]];
type UV3 = [number, number, number];
const SEATS: UV[] = [[-7.9, 25.2], [-2.2, 36.6], [3.4, 36.8], [5, 33.4], [14.2, 29.4], [12.6, 24.8]];

/** Small tree: leaves all over an uneven crown, a darker mass inside. */
function tree(k: HallKit, u: number, v: number, y: number, h: number, r: number, c0: number, c1: number): void {
  const cy = y + h * 0.66, ry = h * 0.36; if (k.detail === 2) { k.bush(u, v, cy, r * 0.95, c0, ry / r); return; } k.column('wood', u, v, y, y + h * 0.7, 0.07, 0.04, 0x6b5747, 5); k.bush(u, v, cy, r * (k.detail ? 1 : 0.86), k.detail ? c0 : new THREE.Color(c0).multiplyScalar(0.72).getHex(), ry / r, k.detail ? 1 : 2); if (k.detail) return;
  const n = 190; for (let i = 0; i < n; i++) { const z = 1 - (2 * (i + 0.5)) / n, t = i * 2.39996, o = Math.sqrt(1 - z * z), m = (0.82 + 0.16 * Math.sin(t * 3 + u) * Math.cos(z * 5 + v) + 0.16 * hash(i, u, v)) * (z < -0.3 ? 0.94 : 1), d: V3 = [Math.cos(t) * o, z, Math.sin(t) * o]; k.sprig([u + d[0] * r * m, cy + d[1] * ry * m, v + d[2] * r * m], d, 0.3 + 0.16 * hash(i, v), i % 3 ? c0 : c1, i * 7 + Math.round(u)); }
}
/** Clipped hedge in slightly uneven lengths. */
function clipped(k: HallKit, u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, color: number): void {
  const n = k.detail ? 1 : Math.max(1, Math.round((u1 - u0) / 1.6)); for (let i = 0; i < n; i++) { const a = u0 + ((u1 - u0) * i) / n, b = u0 + ((u1 - u0) * (i + 1)) / n, t = (hash(i, u0) - 0.5) * 0.06, c = new THREE.Color(color).multiplyScalar(0.92 + 0.16 * hash(i, 4, v1)).getHex(), y = y1 + (hash(i, 8, u1) - 0.5) * 0.06, e = 0.1; k.box('plant', a, b, y0, y - e, v0 + t, v1 + t, c, 'bt'); k.upPoly('plant', [[a, y, v0 + t + e], [b, y, v0 + t + e], [b, y, v1 + t - e], [a, y, v1 + t - e]], c, 1.06); k.upPoly('plant', [[a, y - e, v0 + t], [b, y - e, v0 + t], [b, y, v0 + t + e], [a, y, v0 + t + e]], c); k.upPoly('plant', [[a, y, v1 + t - e], [b, y, v1 + t - e], [b, y - e, v1 + t], [a, y - e, v1 + t]], c); for (const x of i ? (i < n - 1 ? [] : [b]) : n > 1 ? [a] : [a, b]) { const p: V3[] = [[x, y - e, v0 + t], [x, y, v0 + t + e], [x, y, v1 + t - e], [x, y - e, v1 + t]]; k.poly('plant', x === a ? p.reverse() : p, c); } }
}
function table(k: HallKit, u: number, v: number, y: number, shade: boolean): void {
  k.column('metal', u, v, y, y + 0.72, 0.04, 0.04, 0x8d9396, 5); k.column('metal', u, v, y + 0.72, y + 0.76, 0.52, 0.52, 0xb4b9bb, 10); k.upPoly('metal', Array.from({ length: 10 }, (_, i): V3 => [u + 0.52 * Math.cos((i * Math.PI) / 5), y + 0.765, v - 0.52 * Math.sin((i * Math.PI) / 5)]), 0xb4b9bb);
  for (let i = 0; i < 3; i++) { const t = i * 2.1 + u, a = u + Math.cos(t) * 0.95, b = v + Math.sin(t) * 0.95; k.box('metal', a - 0.21, a + 0.21, y + 0.42, y + 0.46, b - 0.21, b + 0.21, 0x8d9396, ''); const c = Math.cos(t), z = Math.sin(t); for (const e of [-1, 1]) for (const f of [-1, 1]) k.box('metal', a + e * 0.18 - 0.012, a + e * 0.18 + 0.012, y, y + 0.42, b + f * 0.18 - 0.012, b + f * 0.18 + 0.012, 0x7c8285, 'tb'); const B: V3[] = [[a + c * 0.21 + z * 0.2, y + 0.55, b + z * 0.21 - c * 0.2], [a + c * 0.21 - z * 0.2, y + 0.55, b + z * 0.21 + c * 0.2], [a + c * 0.27 - z * 0.2, y + 0.88, b + z * 0.27 + c * 0.2], [a + c * 0.27 + z * 0.2, y + 0.88, b + z * 0.27 - c * 0.2]]; k.poly('metal', B, 0x8d9396); k.poly('metal', [...B].reverse(), 0x8d9396); }
  if (shade) { k.column('metal', u, v, y + 0.7, y + 2.9, 0.025, 0.025, 0xc9cdcf, 5); k.lathe('stucco', u, y + 2.2, v, [[1.5, 0], [1.46, 0.02], [0.75, 0.38], [0, 0.66]], 0x3c78b4, 8); k.lathe('stucco', u, y + 2.18, v, [[0, 0.58], [1.48, 0]], 0x2c5c8c, 8); }
}
const UMBRELLAS: UV[] = [[-63.6, 12], [-67.4, 17], [-65, 20.6], [-65.4, 5], [-65.6, 29], [-61.8, 36]];
const STEP = { n: 22, u0: -51.7, t: 0.55, v0: 39.8, v1: 43.6 }, TREES: UV3[] = [[-26.7, 18.4, 5], [-20.6, 18.4, 5.2], [-26.4, 27.4, 5.8], [-20.8, 27, 4.6], [-26.9, 35.5, 5.6], [-20.8, 35.5, 5.4]];
const HEDGES: Rect[] = [[-27.6, -19.4, 21.5, 22.2], [-27.6, -19.4, 31.4, 32.1], [-30.5, -19, 13.1, 14]];
const riser = (COURT - T) / STEP.n;

/** Court between the wings, the long flight up to it, walls and planting along Bancroft Way, terrace before the doors. */
export function courts(k: HallKit): void {
  k.hpoly('paving', [[W[1], MID[3]], [LIB[0], MID[3]], [LIB[0], LF], [-15.3, LF], [-15.3, 21.4], [RR[0], 21.4], [RR[0], 43.4], [-39.6, 43.4], [-39.6, STEP.v0], [W[1], STEP.v0]], [], COURT, PAVE); k.hpoly('plant', [[RR[0], 39.6], [16, 39.6], [16, 44.4], [-39.6, 44.4], [-39.6, 43.4], [RR[0], 43.4]], [], 4.02, 0x59643f);
  const R = southWall(-58.6, 44.4), z = (s: number) => { const u = s - 58.6; return u < STEP.u0 ? 1.9 : u < -39.6 ? 1.9 + ((u - STEP.u0) / (-39.6 - STEP.u0)) * 3.3 : 4.1; }; for (const [p, q] of [[6.9, 19], [19, 74.6]]) { const f = on(R), y0 = -2, a = p === 19 ? 4.1 : z(p), b = q === 19 ? 5.2 : z(q); k.quad('stone', f(p, 0, y0), f(q, 0, y0), f(q, 0, b), f(p, 0, a), 0xbdb3a4); if (p < 19) { k.quad('stone', f(q, -0.35, y0), f(p, -0.35, y0), f(p, -0.35, a), f(q, -0.35, b), 0xb4aa9b); k.quad('stone', f(p, 0, a), f(q, 0, b), f(q, -0.35, b), f(p, -0.35, a), 0xcac1b2); } else k.wbox('stone', R, p, q, 3.9, 4.12, -0.3, 0.02, 0xc6bdae, 'k'); }
  { const f = on(R); k.quad('stone', f(6.9, -0.35, -2), f(6.9, 0, -2), f(6.9, 0, 1.9), f(6.9, -0.35, 1.9), 0xb8ae9f); }
  if (k.detail === 2) k.quad('stone', [STEP.u0, T, STEP.v1], [-39.6, COURT, STEP.v1], [-39.6, COURT, STEP.v0], [STEP.u0, T, STEP.v0], 0xb9af9e); else for (let i = 0; i < STEP.n; i++) { const u = STEP.u0 + i * STEP.t, y = T + (i + 1) * riser; k.quad('stone', [u, y - riser, STEP.v0], [u, y - riser, STEP.v1 + 0.5], [u, y, STEP.v1 + 0.5], [u, y, STEP.v0], 0xa89e8e); k.upPoly('stone', [[u, y, STEP.v0], [u + STEP.t, y, STEP.v0], [u + STEP.t, y, STEP.v1 + 0.5], [u, y, STEP.v1 + 0.5]], 0xc0b6a5); }
  if (k.detail < 2) { for (const v of [STEP.v0 + 0.35, STEP.v1 - 0.2]) { const n = 6; for (let i = 0; i <= n; i++) { const u = STEP.u0 + ((-39.6 - STEP.u0) * i) / n, y = T + ((COURT - T) * i) / n; k.box('metal', u - 0.025, u + 0.025, y, y + 1, v - 0.025, v + 0.025, 0xa9afb1, 'tb'); } for (const e of [0, 0.05]) { const p: V3[] = [[STEP.u0, T + 0.95 + e, v - 0.025], [-39.6, COURT + 0.95 + e, v - 0.025], [-39.6, COURT + 0.95 + e, v + 0.025], [STEP.u0, T + 0.95 + e, v + 0.025]]; if (e) k.upPoly('metal', p, 0xa9afb1); else down(k, p, 0x8d9396); } for (const e of [-1, 1]) { const p: V3[] = [[STEP.u0, T + 0.95, v + e * 0.025], [-39.6, COURT + 0.95, v + e * 0.025], [-39.6, COURT + 1, v + e * 0.025], [STEP.u0, T + 1, v + e * 0.025]]; k.poly('metal', e > 0 ? p : [...p].reverse(), 0xa9afb1); } } rail(k, southWall(-39.6, 43.3), 24.7, COURT, 1); }
  // hedges, seats and trees of the court, shrubs on the bank
  for (const [a, b, c, d] of HEDGES) { k.box('stone', a - 0.15, b + 0.15, COURT, COURT + 0.45, c - 0.15, d + 0.15, 0xc3b9a9); clipped(k, a, b, COURT + 0.4, COURT + 1.15, c, d, 0x5d7044); if (k.detail < 2 && c > 15) k.box('wood', a, b, COURT + 0.38, COURT + 0.46, d + 0.15, d + 0.7, 0x9a7b58, ''); if (!k.detail) for (let x = a + 0.3; x < b; x += (b - a - 0.6) / 2 - 0.001) k.box('stone', x - 0.09, x + 0.09, COURT, COURT + 0.38, d + 0.1, d + 0.6, 0xa89e8f, 'bt'); }
  for (const [u, v, h] of TREES) tree(k, u, v, COURT, h, 1.8, 0x86a04a, 0x9cb254); if (k.detail < 2) for (let i = 0; i < (k.detail ? 8 : 20); i++) { const n = k.detail ? 8 : 20, u = -38.6 + (53.5 * i) / n; k.bush(u, 43.95, 4.1, 0.5, i % 4 === 1 ? 0xa9a08c : 0x5d7042, 0.75, 1); if (u > -14) k.bush(u, 42.6, 4.1, 0.55, i % 3 ? 0x5d7042 : 0x6d7f4c, 0.9, 1); }
  // west terrace: pavers of three tints, wall and hedges along the walk, steps between them
  k.hpoly('paving', TERRACE, [], T, 0xb9ad99); if (!k.detail) for (let i = -6; i < 12; i++) for (let j = i < 0 ? 47 : 0; j < 51; j++) { const u = -58.3 - (i + 1) * 1.2, v = -16.6 + j * 1.2; if ([[u, v], [u + 1.2, v], [u, v + 1.2], [u + 1.2, v + 1.2]].every((q) => inside(q as UV))) k.upPoly('paving', [[u + 0.015, T + 0.008, v + 0.015], [u + 1.185, T + 0.008, v + 0.015], [u + 1.185, T + 0.008, v + 1.185], [u + 0.015, T + 0.008, v + 1.185]], [0xc6b898, 0xaaa69e, 0xbcb3a2, 0xb3a58e][Math.floor(hash(i, j, 3) * 4)]); }
  TERRACE.forEach((q, i) => { const x = TERRACE[i + 1]; if (!x || GAPS.includes(i)) return; const { w, len } = wallAB(q, x); k.panel('stone', w, 0, len, -2, T + 0.06, 0, 0xb3a498); if (k.detail < 2) k.wbox('stone', w, 0, len, T + 0.02, T + 0.1, -0.3, 0.02, 0xc2b4a7, 'k'); if (!HEDGED.includes(i)) return; const deg = (Math.atan2(w.dir[1], w.dir[0]) * 180) / Math.PI; k.sub(...at(w, 0, 0), deg, () => clipped(k, 0, len, T, T + 1.2, -1.45, -0.32, 0x4a6439)); if (i === GAP + 1) { lettering(k, w, 2.2, 0.64, 'BERKELEY LAW', 0.26, 0x454a50, 0.04, 0.17); lettering(k, w, 2.2, 0.49, 'UNIVERSITY OF CALIFORNIA', 0.1, 0x454a50, 0.03, 0.17); } });
  for (let i = 1; i < 7; i++) k.box('stone', ST0.u - i * 0.36, ST0.u + 0.2, -1.2, T - i * 0.155, ST0.v0, ST0.v1, i % 2 ? 0xb5a89a : 0xbdb0a2);
  foot((u0, u1, y0, y1, v0, v1, c) => k.box('stone', u0, u1, y0, y1, v0, v1, c)); if (k.detail < 2) rail(k, southWall(-63, FOOT.v1 - 0.35), STEP.u0 + 63, T, 1);
  if (k.detail < 2) { for (const [u, v] of UMBRELLAS) table(k, u, v, T, true); for (const v of [ST0.v0 + 0.15, (ST0.v0 + ST0.v1) / 2, ST0.v1 - 0.15]) { const a = ST0.u - 2.3, b = ST0.u + 0.35; for (const [u, y] of [[a, 0], [b, T]]) k.box('metal', u - 0.025, u + 0.025, y - 0.3, y + 0.95, v - 0.025, v + 0.025, 0xa9afb1, 'b'); const q = (u: number, e: number, y: number): V3 => [u, y, v + e]; k.upPoly('metal', [q(a, -0.03, 0.95), q(a, 0.03, 0.95), q(b, 0.03, T + 0.95), q(b, -0.03, T + 0.95)], 0xb9bfc1); for (const e of [-1, 1]) { const p = [q(a, e * 0.03, 0.89), q(b, e * 0.03, T + 0.89), q(b, e * 0.03, T + 0.95), q(a, e * 0.03, 0.95)]; k.poly('metal', e > 0 ? p : p.reverse(), 0xa9afb1); } } }
  for (const [u, v] of LAMPS) { k.column('metal', u, v, T - 0.3, T + 4.3, 0.09, 0.07, 0x8b9196, 8); k.lathe('metal', u, T + 4.2, v, [[0, 0], [0.16, 0.04], [0.2, 0.2], [0.1, 0.34]], 0x8b9196, 8); k.lathe('frame', u, T + 4.66, v, [[0.1, 0], [0.62, 0.1], [0.64, 0.13], [0, 0.2]], 0xe9e4cf, 12); }
  // slate wall with the name at the corner of Bancroft Way and Piedmont Avenue
  k.box('stone', 25.4, 36.4, 3.5, 7.3, 43.6, 44.3, SLATE); const sl = southWall(25.4, 44.3); k.panel('stone', sl, 0.6, 5.6, 5.75, 7.05, 0.01, 0x565b5f); lettering(k, sl, 3.1, 6.35, 'BERKELEY LAW', 0.42, 0x9ba0a3, 0.05, 0.14); lettering(k, sl, 3.1, 5.98, 'UNIVERSITY OF CALIFORNIA', 0.16, 0x9ba0a3, 0.04, 0.15);
}
/** Steps from the walk to the terrace at the foot of the long flight: lidar -1.0 at u -66.9, 0.9 from u -63 on; tiers of 0.46 m to sit on beside them. */
const FOOT = { n: 11, t: 0.34, r: 0.16, v0: 39.9, v1: 44 }, TIERS: [number, number, number][] = [[36.7, 38.3, -64.7], [38.3, FOOT.v0, -64.1]];
function foot(put: (u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, color: number) => void): void {
  for (let i = 1; i <= FOOT.n; i++) put(-63 - i * FOOT.t, -62.9, -2, T - i * FOOT.r, FOOT.v0, FOOT.v1, i % 2 ? 0xb5a89a : 0xbdb0a2);
  for (const [v0, v1, u] of TIERS) for (let i = 0; i < 4; i++) put(u - i * 1.02, u + 2, -2, T + 0.1 - i * 0.46, v0, v1, i % 2 ? 0xb5a89a : 0xbdb0a2);
}
/** Edge of the west terrace from north to south, round to the foot of the long flight; steps stand in the gaps. */
const TERRACE: UV[] = [[-58.3, -16.7], [-63.9, -16.7], [-66.1, -12.2], [-69.2, -4.5], [-69.9, 0], [-71.5, 5.1], [-71.9, 10.3], [-71.4, 15.4], [-70.3, 20.6], [-68.7, 24.4], [-66.8, 29], [-65.2, 33], [-63.8, 36.5], [-63, FOOT.v0], [-63, FOOT.v1], [STEP.u0, FOOT.v1], [STEP.u0, 39.8], [-58.3, 39.8]], GAP = 3, GAPS = [GAP, 13, 15, 16], HEDGED = [1, 2, 4, 5, 6, 7];
const ST0 = { u: -69.2, v0: -4.4, v1: -0.1 }, LAMPS: UV[] = [[-61.6, 5.2], [-61.6, 19], [-61.6, -9.5], [-61.6, 32]];
const inside = ([u, v]: UV): boolean => { let c = false; TERRACE.forEach(([a, b], i) => { const [x, y] = TERRACE[(i + 1) % TERRACE.length]; if (b > v !== y > v && u < ((x - a) * (v - b)) / (y - b) + a) c = !c; }); return c; };

const hall: Landmark = {
  id: 'law-building',
  name: 'The Law Building',
  replaces: ['w27293995', 'w314724579'],
  views: [
    { name: 'The Law Building, west doors', pos: P3(-76, 2.4, 2), target: P3(-58, 6.6, 6) },
    { name: 'The Law Building from Bancroft Way', pos: P3(42, 8.2, 62), target: P3(2, 9.5, 24) },
    { name: 'The Law Building, north block', pos: P3(-12, 7.4, -62), target: P3(16, 14, -42) },
    { name: 'The Law Building, roofs', pos: P3(-84, 52, 78), target: P3(-4, 8, 4) },
  ],
  clearTrees: [...TREES.map(([u, v]): UV3 => [u, v, 3]), [-45.6, 41.8, 5] as UV3, [-53, 42, 3] as UV3, [2, 30, 12] as UV3, [-10, 31, 8] as UV3, [15, 31, 8] as UV3].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  clearProps: [...TREES.map(([u, v]): UV3 => [u, v, 5]), [-45.6, 41.8, 5] as UV3, [-38, 42, 4] as UV3, ...UMBRELLAS.map(([u, v]): UV3 => [u, v, 1.8]), ...[-12, -6, -1.5, 3, 8, 13, 18].map((v): UV3 => [-69.4, v, 2.8]), ...LAMPS.map(([u, v]): UV3 => [u, v, 1])].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('law-building', F, 74, hallMaterials(ctx, { bearing: (9.712 * Math.PI) / 180, slab: 1.2 }), (k) => { west(k); middle(k); library(k); stacks(k); north(k); south(k); courts(k); }, 50, 190);
    const k = new HallKit(F), s = new Solids(ctx, k), box = ([a, b, c, d]: Rect, y0: number, y1: number) => s.box(a, b, c, d, y0, y1);
    const door = (i: number): UV => [W[2] + DOORS[i] - 2.15, W[2] + DOORS[i] + 2.15], a0 = W[0] + 0.25, a1 = a0 + 1.3; box([a1, W[1], W[2], W[3]], -2, WY); box([W[0], a1, W[2], W[3]], L0, WY); s.box(a0, a1, W[2], door(0)[0], -2, L0); s.box(a0, a1, door(0)[1], door(1)[0], -2, L0); s.box(a0, a1, door(1)[1], W[3], -2, L0); for (const i of [0, 1]) s.box(W[0] - 0.05, a1, door(i)[0], door(i)[1], -1, T + 0.2); s.box(W[0] - OUT, W[0], W[2], W[3], L0, L1); hipSolid(s, [W[0] + 0.7, W[1] - 0.9, W[2] + 0.7, W[3] - 0.9], WY, WM, 5);
    box([MID[0], MID[1], MID[2], MID[3]], 0, 16.7); s.box(MID[0], MID[1], 5.4, 8.9, 16.5, 18.3); s.box(MID[0], MID[1], 8.9, 12.6, 16.5, 17.2); s.box(MID[0], MID[1], -13, -8.2, 16.5, 17.6); s.box(-30, -26.4, -9.2, -3, 16.7, 21.1);
    box(LIB, 2, LY); s.box(LIB[0], C0, LIB[3], LF, 2, LY); s.box(C1, LIB[1], LIB[3], LF, 2, LY); s.box(C0, C1, LIB[3], LF, 16.1, LY); s.box(C0, C1, LIB[3], LF, 8, 9.42); for (let i = 1; i < BAYS; i++) { const u = C0 + (i * (C1 - C0)) / BAYS; s.box(u - 0.36, u + 0.36, LF - 0.95, LF, 9, 16.1); } hipSolid(s, [LIB[0] + 1, LIB[1] - 0.4, LIB[2] + 0.9, LIB[3] - 0.3], LY, 0.42, 4);
    box([LIB[1], EA[1], EA[2], EA[3]], 2, 18); for (let i = 0; i < 4; i++) s.box(EA[0], EA[1], EA[2] + i * 1.6, EA[3] - i * 1.6, 17.6, 18 + 0.45 * 1.6 * (i + 0.5)); s.box(26, 38, 0.4, 6.6, 17.5, 21.35);
    const G: Rect = [ST[0] + 1.5, ST[1] - 1.8, ST[2] + 1.5, ST[3] - 1.5], n = grow(G, -4); box(ST, 2, 25.5); for (const r of [[ST[0], ST[1], ST[2], n[2]], [ST[0], ST[1], n[3], ST[3]], [ST[0], n[0], n[2], n[3]], [n[1], ST[1], n[2], n[3]]] as Rect[]) box(r, 25.4, 26.6); s.box(18.3, 22.2, -8.4, -1.6, 18, 30.6); s.box(-3.6, 5.6, -13, -9.6, 25.5, 29.4); s.box(7, 12.8, -12.6, -5.4, 25.5, 28.2);
    box([NE[0], NE[1], NE[2], WELL[2]], 6, 21.3); box([NE[0], NE[1], WELL[3], NE[3]], 6, 21.3); box([NE[0], WELL[0], WELL[2], WELL[3]], 6, 21.3); box([WELL[1], NE[1], WELL[2], WELL[3]], 6, 21.3); box(WELL, 6, 14.6); s.box(2.2, 40, -27.2, -23.2, 5, 16.6); s.box(2.2, 40, -23.2, -19.3, 5, 14.9); s.box(-9.9, 2.2, -25, -19.3, 2, 25.6); s.box(40, 48.9, -25, -19.3, 5, 24.6);
    box(NO, 2.5, 21.9); const nr: Rect = [NO[0] + 0.6, NO[1] - 1.1, NO[2] + 0.6, NO[3] - 0.8]; hipSolid(s, [nr[0], 3.4, nr[2], nr[3]], 22.1, 0.53, 3); hipSolid(s, [31.2, nr[1], nr[2], nr[3]], 22.1, 0.53, 3); const m = 10; for (let i = 0; i < m; i++) { const t = (Math.PI * i) / m, q = (Math.PI * (i + 1)) / m, p = (x: number, r: number): UV => [DRUM.u + r * Math.cos(x), DRUM.v - r * Math.sin(x)]; s.prism([p(t, DRUM.r), p(q, DRUM.r), p(q, DRUM.r - 0.3), p(t, DRUM.r - 0.3)], 21.5, DRUM.y); }
    const half = Math.sqrt(BOW.r ** 2 - (BOW.v - NO[2]) ** 2), t0 = Math.asin(half / BOW.r); s.prism(Array.from({ length: 9 }, (_, i): UV => { const t = t0 - (2 * t0 * i) / 8; return [BOW.u + BOW.r * Math.sin(t), BOW.v - BOW.r * Math.cos(t)]; }), 3, 14.5);
    box(RR, 2, DECK); s.box(-15.3, 23.1, LF, 21.4, 2, 9.5); box([CAN[0], RR[0], CAN[2], CAN[3]], CY - 0.28, CY); box([RR[1], CAN[1], CAN[2], CAN[3]], CY - 0.28, CY); box([RR[0], RR[1], RR[3], CAN[3]], CY - 0.28, CY); const e: Rect = [RR[0] - 0.4, RR[1] + 0.4, RR[2], RR[3] + 0.5]; box(e, CY - 0.2, DECK); s.box(e[0], e[0] + 0.1, e[2], e[3], DECK, DECK + 1.15); s.box(e[1] - 0.1, e[1], e[2], e[3], DECK, DECK + 1.15); s.box(e[0], e[1], e[3] - 0.1, e[3], DECK, DECK + 1.15); for (const [u0, u1] of [[-1, 2], [6.3, 9.4]]) s.box(u0, u1, 23, 28.7, DECK, 13.35); s.box(2, 6.3, LF, 28, DECK, 12.75); s.box(1.2, 7.1, 28, 31.2, 12.15, 12.6); for (const b of BEDS) s.prism(b, DECK, DECK + 0.45); for (const [u, v] of OLIVES) s.post(u, v, 0.15, DECK, DECK + 3);
    const l = RR[0] - 0.4; s.box(l, l + RR[1] - RR[0], RR[3] + 1.1, RR[3] + 1.3, 3.5, 6.4);
    s.box(W[1], RR[0], MID[3], 44.4, -2, COURT); s.box(-39.6, W[1], STEP.v0, 44.4, -2, COURT); s.box(RR[0], 16, 39.6, 44.4, -1, 4.02); for (let i = 0; i < STEP.n; i++) s.box(STEP.u0 + i * STEP.t, -39.6, STEP.v0, 44.1, T + i * riser - 0.4, T + (i + 1) * riser); s.box(-63, STEP.u0, 43.6, 43.7, T, T + 1); foot((u0, u1, y0, y1, v0, v1) => s.box(u0, u1, v0, v1, y0, y1)); for (let i = 0; i < 4; i++) s.box(STEP.u0 + i * 3.02, STEP.u0 + (i + 1) * 3.02, 44.05, 44.4, -2, 1.9 + (i + 0.5) * 0.825);
    for (const [a, b, c, d] of HEDGES) s.box(a - 0.15, b + 0.15, c - 0.15, d + (c > 15 ? 0.75 : 0.15), COURT, COURT + 0.46); for (const [u, v] of TREES) s.post(u, v, 0.12, COURT, COURT + 3);
    s.prism(TERRACE, -2, T); for (let i = 1; i < 7; i++) s.box(ST0.u - i * 0.36, ST0.u + 0.2, ST0.v0, ST0.v1, -1.2, T - i * 0.155); for (const i of HEDGED) { const { w, len } = wallAB(TERRACE[i], TERRACE[i + 1]); s.prism([at(w, 0, -0.32), at(w, len, -0.32), at(w, len, -1.45), at(w, 0, -1.45)], T, T + 1.2); } for (const [u, v] of UMBRELLAS) s.post(u, v, 0.5, T, T + 0.77);
    for (const [u, v] of LAMPS) { s.post(u, v, 0.12, T - 0.3, T + 4.6); const [x, z] = F.xz(u, v); ctx.addLamp(x, BASE + T + 4.5, z, { intensity: 0.9 }); } for (const i of [0, 1]) { const [x, z] = F.xz(a0 + 0.5, W[2] + DOORS[i]); ctx.addLamp(x, BASE + L0 + 0.15, z, { intensity: 0.5 }); } for (const u of [-9, 3, 15]) { const [x, z] = F.xz(u, 40.8); ctx.addLamp(x, BASE + CY - 0.12, z, { intensity: 0.5 }); } s.box(25.4, 36.4, 43.6, 44.3, 3, 7.3);
    return lod;
  },
};

export default hall;
