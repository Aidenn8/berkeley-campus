/**
 * Giannini Hall (William Charles Hays, 1930): a C of board-marked concrete in a modern classical manner. To the south-east a
 * travertine-coloured entrance front with tall piers stands on its own steps over a walled terrace; the court side is a
 * two-storey loggia of square piers with an iron gate on the tiled steps.
 *
 * Sources, all looked at:
 * - Wikimedia Commons, "Giannini Hall (Berkeley, CA).JPG" (south-east front) and "Giannini Hall", "-2", "-3", "-4" (2014: court
 *   side, gate, urns, piers); east side from afar in a picture of the creek bridge.
 * - https://en.wikipedia.org/wiki/Giannini_Hall and https://noehill.com/alameda/nat1982004646.asp (architect, year, plan).
 * - Roof planes (edge 13.95, flat top 18.4), entrance front (10.3, piers 11.2), landing 2.6, terrace 1.4, loggia floor 4.5:
 *   USGS lidar 2021; tiles, hatches and terrace: NAIP aerial.
 * The ends of the wings and the north-east side were not seen in photographs: their windows repeat the south-east front.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, hash, lettering, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';
import { edges, offset } from '../north/flat';
import { Face, envelope, flat, flight, gable, layRoof, pE, pW, roofSolids, tint, type Wing } from '../north/parts';
import { guard, tube } from '../newer/parts';
import { eave, hatches, shrubs } from '../campus/parts';

const BASE = 79.64;
const F = new Frame(-402.6272, -160.27, (-28.05 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const WALL = 0xb1ab9d, FOOT = 0xa9a397, PALE = 0xbfbab0, STONE = 0xc3bcb3, SASH = 0x2e3b38, TILE = 0x93594c, TOP = 0xac7f6b, STEP = 0xb9b3a9, RED = 0x7d4a43, IRON = 0x3d4245, MOSS = 0x7f8476;
// Roof edge in plan, the outside on the right of travel, and the walls under it.
const Q: UV[] = [[-17.4, 40.2], [-4.2, 42.8], [16.2, 29.1], [16.2, -26.8], [0.9, -41.5], [-12.4, -44.2], [-16.3, -24.4], [-8.0, -22.7], [-5.0, -19.4], [-5.0, 19.2], [-8.4, 21.5], [-13.6, 20.5]];
const W = offset(Q, 0.65);
const E = 13.95, SL = 0.53, TOPY = 18.4, e = (i: number) => eave(Q[i], Q[(i + 1) % Q.length], E, SL);
const ROOF: Wing[] = [
  { poly: [Q[8], Q[9], Q[2], Q[3]], planes: [pW(-5, E, SL), pE(16.2, E, SL), flat(TOPY)] },
  { poly: [Q[11], Q[10], [9, 24.85], Q[2], Q[1], Q[0]], planes: [e(0), e(1), e(2), e(10), e(11), flat(TOPY)] },
  { poly: [Q[3], Q[4], Q[5], Q[6], Q[7], [8, -19.4]], planes: [e(2), e(3), e(4), e(5), e(6), flat(TOPY)] },
  { poly: [Q[10], Q[9], [3, 19.2], [3, 28], [-8.4, 28]], planes: [e(9), flat(TOPY)] },
  { poly: [Q[8], Q[7], [-8, -28], [3, -28], [3, -19.4]], planes: [e(7), flat(TOPY)] },
];
const FLOOR = 4.5, LOG = -1.7; // loggia: floor, wall behind
const GATE = 0; // the middle bay of the court side

type Ground = (u: number, v: number) => number;

function trim(k: HallKit, w: WallRef, len: number, gap?: [number, number]): void {
  for (const [a, b] of gap ? [[-0.15, gap[0]], [gap[1], len + 0.15]] : [[-0.15, len + 0.15]]) {
    k.wbox('stone', w, a, b, 3.75, 4.15, 0, 0.2, FOOT, 'k'); if (k.detail < 2) k.wbox('stone', w, a, b, 4.15, 4.4, 0, 0.1, PALE, 'k');
  }
  k.wbox('stone', w, -0.1, len + 0.1, 12.95, 13.15, 0, 0.14, PALE, 'k');
  if (k.detail === 0) for (let s = 0.1; s < len; s += 0.4) k.wbox('stone', w, s, s + 0.2, 13.15, 13.36, 0, 0.16, PALE, 'kt');
  k.wbox('stone', w, -0.45, len + 0.45, 13.36, 13.6, 0, 0.45, PALE, 'k'); k.wbox('stone', w, -0.6, len + 0.6, 13.6, E - 0.03, 0, 0.62, tint(PALE, 0.95), 'k');
}
const ground = (g: Ground, w: WallRef) => (s: number): number => g(w.p0[0] + w.dir[0] * s, w.p0[1] + w.dir[1] * s);

/** Plain side: cellar, two floors of broad steel windows. */
function side(k: HallKit, i: number, g: Ground, pos: number[]): void {
  const { w, len } = edges([W[i], W[(i + 1) % 12]])[0];
  const f = new Face(k, w, len, [{ y0: -1.5, y1: 3.8, color: FOOT }, { y0: 3.8, y1: 13.4, color: WALL }], { frame: SASH, depth: 0.35, blinds: 0.35, blindColor: 0xc9c9c2, ground: ground(g, w) });
  for (const s of pos) {
    f.group(s, 1, 1.8, 0, 1.75, 3.2, { panes: [3, 2], t: 0 });
    f.group(s, 1, 1.8, 0, 5.0, 7.8, { panes: [3, 4], t: 0, sill: PALE }); f.group(s, 1, 1.8, 0, 9.7, 12.35, { panes: [3, 4], t: 0, sill: PALE });
  }
  f.then(() => trim(k, w, len));
  f.done();
}

/** East side: tall bays in threes between flat pilasters, a narrow window between the groups, cast figures by the top windows. */
function east(k: HallKit, g: Ground): void {
  const { w, len } = edges([W[2], W[3]])[0], m = (len - 50.4) / 2;
  const f = new Face(k, w, len, [{ y0: -1.5, y1: 3.8, color: FOOT }, { y0: 3.8, y1: 13.4, color: WALL }], { frame: SASH, depth: 0.5, blinds: 0.35, blindColor: 0xc9c9c2, ground: ground(g, w) });
  for (let i = 0; i <= 24; i++) {
    const s = m + i * 2.1;
    if (i % 4 === 0) { f.group(s, 1, 0.9, 0, 5.3, 7.9, { panes: [2, 4], t: 0, sill: PALE }); f.group(s, 1, 0.9, 0, 9.9, 12.1, { panes: [2, 3], t: 0, sill: PALE }); continue; }
    f.group(s, 1, 1.35, 0, 1.95, 3.3, { panes: [3, 2], t: 0 }); f.group(s, 1, 1.35, 0, 4.9, 8.3, { panes: [3, 5], t: 0 }); f.group(s, 1, 1.35, 0, 9.6, 12.2, { panes: [3, 4], t: 0 });
  }
  f.then(() => {
    trim(k, w, len);
    for (let i = 0; i < 6; i++) for (const q of [0.95, 3.15, 5.25, 7.45]) {
      const s = m + i * 8.4 + q; k.wbox('stone', w, s - 0.17, s + 0.17, 4.4, 12.95, 0, 0.14, PALE, 'kb');
      if (k.detail === 0) { k.wbox('stone', w, s - 0.2, s + 0.2, 9.9, 11.3, 0.14, 0.34, PALE, 'k'); k.wbox('stone', w, s - 0.13, s + 0.13, 11.3, 11.62, 0.14, 0.34, PALE, 'k'); k.wbox('stone', w, s - 0.24, s + 0.24, 11.62, 12.0, 0.14, 0.38, PALE, 'k'); }
    }
  });
  f.done();
}

/** Court side: cellar under the loggia floor, wall behind, eight square piers, entablature. */
function court(k: HallKit, g: Ground): void {
  const u0 = W[8][0], w: WallRef = { p0: [u0, W[8][1]], dir: DIR.W }, len = W[9][1] - W[8][1], s = (v: number): number => v - W[8][1], bays = Array.from({ length: 9 }, (_, i) => (i - 4) * 4.2);
  const f = new Face(k, w, len, [{ y0: -1.5, y1: 4.0, color: FOOT }], { frame: SASH, depth: 0.4, blinds: 0.4, ground: ground(g, w) });
  for (const v of bays) if (v !== GATE) f.group(s(v), 1, 2.5, 0, 1.35, 3.6, { panes: [5, 3], t: 0 });
  f.then(() => { k.wbox('stone', w, 0, len, 4.0, FLOOR, -0.6, 0.12, FOOT, 'b'); });
  f.done();
  k.hpoly('stone', [[u0, W[9][1]], [LOG, W[9][1]], [LOG, W[8][1]], [u0, W[8][1]]], [], FLOOR + 0.005, tint(STEP, 0.95));
  const b: WallRef = { p0: [LOG, W[8][1]], dir: DIR.W }, h = new Face(k, b, len, [{ y0: FLOOR - 0.1, y1: 12.7, color: tint(WALL, 0.97) }], { frame: SASH, depth: 0.3, blinds: 0.4, blindColor: 0xc9c9c2 });
  for (const v of bays) {
    h.group(s(v), 1, v === GATE ? 3.0 : 2.1, 0, 9.5, 12.0, { panes: [v === GATE ? 6 : 4, 3], t: 0 });
    if (v === GATE) h.open({ s0: s(v) - 1.3, s1: s(v) + 1.3, y0: FLOOR, y1: 8.0, panes: [4, 4], fill: 'door', doorColor: 0x3f3a33, depth: 0.5 } as HallOpening); else h.group(s(v), 1, 1.7, 0, FLOOR + 0.35, 7.8, { panes: [3, 4], t: 0 });
  }
  h.done();
  for (const [v, d] of [[W[8][1], DIR.S], [W[9][1], DIR.N]] as [number, UV][]) k.panel('stone', { p0: [d === DIR.S ? u0 : LOG, v], dir: d }, 0, LOG - u0, FLOOR, 12.7, 0, WALL);
  for (let i = 0; i <= 9; i++) {
    const v = (i - 4.5) * 4.2, a = i === 0 ? W[8][1] : v - 0.66, c = i === 9 ? W[9][1] : v + 0.66, u = u0 + 0.02;
    k.box('stone', u, u + 1.15, FLOOR, 12.7, a, c, PALE, 'bt');
    if (k.detail === 2) continue;
    k.box('stone', u - 0.1, u + 1.25, FLOOR, 5.65, a - 0.1, c + 0.1, PALE, 'b'); k.box('stone', u - 0.16, u + 1.31, 5.65, 5.9, a - 0.16, c + 0.16, tint(PALE, 0.94), '');
    k.box('stone', u - 0.1, u + 1.25, 12.05, 12.4, a - 0.1, c + 0.1, tint(PALE, 0.96), ''); k.box('stone', u - 0.05, u + 1.2, 12.4, 12.7, a - 0.05, c + 0.05, PALE, '');
    k.panel('stone', { p0: [u, a], dir: DIR.W }, 0.28, c - a - 0.28, 6.3, 11.8, 0.012, tint(PALE, 1.05));
    k.box('stone', u + 1.1, LOG, 12.2, 12.68, v - 0.3, v + 0.3, WALL, 't');
  }
  k.hpoly('stone', [[u0, W[8][1]], [LOG, W[8][1]], [LOG, W[9][1]], [u0, W[9][1]]], [], 12.68, tint(WALL, 0.86), true);
  k.box('stone', u0, u0 + 1.2, 12.7, 13.4, W[8][1], W[9][1], PALE, 't');
  trim(k, { p0: w.p0, dir: w.dir }, len, [0, len]);
  for (let i = 0; i < 9; i++) if (i !== 4) guard(k, [[u0 + 0.25, FLOOR, (i - 4) * 4.2 - 1.45], [u0 + 0.25, FLOOR, (i - 4) * 4.2 + 1.45]], IRON, 1.0, 1, 0.16);
  // tiled steps, concrete strings, iron gate with its fan, urns, the old junipers
  const foot = -10.6, head = -5.9;
  flight(k, [[foot, -1.75], [foot, 1.75]], [[head, -1.6], [head, 1.6]], 2.3, FLOOR, 12, RED);
  k.box('stone', head, u0 + 0.6, 1, FLOOR, -1.9, 1.9, RED, 'b');
  for (const q of [-1, 1]) {
    const a = q > 0 ? 1.7 : -2.25, c = q > 0 ? 2.25 : -1.7;
    for (const v of [a, c]) k.poly('stone', (v === a ? [[foot - 0.2, 1, v], [foot - 0.2, 2.7, v], [head, 4.95, v], [u0, 4.95, v], [u0, 1, v]] : [[u0, 1, v], [u0, 4.95, v], [head, 4.95, v], [foot - 0.2, 2.7, v], [foot - 0.2, 1, v]]) as V3[], FOOT);
    k.upPoly('stone', [[foot - 0.2, 2.7, a], [head, 4.95, a], [head, 4.95, c], [foot - 0.2, 2.7, c]], PALE); k.upPoly('stone', [[head, 4.95, a], [u0, 4.95, a], [u0, 4.95, c], [head, 4.95, c]], PALE);
    k.quad('stone', [foot - 0.2, 1, c], [foot - 0.2, 1, a], [foot - 0.2, 2.7, a], [foot - 0.2, 2.7, c], FOOT);
    if (k.detail === 2) continue;
    tube(k, [foot, 3.55, q * 1.98], [head, 5.85, q * 1.98], 0.035, 4, IRON);
    for (const [u, v] of [[-5.75, 1.75], [-5.75, 1.25], [-5.2, 1.75]]) tube(k, [u, FLOOR, q * v], [u, 8.1, q * v], 0.045, 5, IRON);
    k.box('stone', u0 + 0.1, u0 + 0.75, FLOOR, 5.5, q * 14.7 - q * 2.1 - 0.33, q * 14.7 - q * 2.1 + 0.33, PALE, 'b');
    k.lathe('stone', u0 + 0.42, 5.5, q * 12.6, [[0.2, 0], [0.3, 0.1], [0.16, 0.22], [0.38, 0.4], [0.36, 0.62], [0.5, 0.98], [0.52, 1.06], [0.2, 1.22], [0.1, 1.34], [0.13, 1.48], [0.001, 1.68]], 0xc0aea0, k.detail === 0 ? 10 : 6);
    shrubs(k, [-7.2, q * 5.2], [-7.6, q * 2.9], g(-7.5, q * 4) - 0.2, g(-7.5, q * 4) + 3.1, 1.5, 0x4f6a42, 0.95);
  }
  if (k.detail < 2) {
    k.box('metal', -5.85, -5.15, 8.1, 8.2, -1.95, 1.95, IRON, ''); k.box('metal', -5.8, -5.7, 7.3, 7.36, -1.75, 1.75, IRON, '');
    const p = (r: number, a: number): V3 => [-5.7, 8.2 + Math.sin(a) * r * 0.85, Math.cos(a) * r], n = k.detail === 0 ? 12 : 6;
    for (let i = 0; i < n; i++) { const a = (Math.PI * i) / n, b = (Math.PI * (i + 1)) / n; tube(k, p(1.75, a), p(1.75, b), 0.045, 4, IRON); if (k.detail === 0) { tube(k, p(1.4, a), p(1.4, b), 0.02, 3, IRON); if (i) tube(k, p(0.45, a), p(1.75, a), 0.018, 3, IRON); tube(k, p(0.45, a), p(0.45, b), 0.02, 3, IRON); } }
  }
}

/** Entrance front to the south-east: steps in plan like the front itself, piers, broad windows, parapet with a scoop over the door. */
const SE = { u: 5.85, v: 35.95, deg: -34.15 }, C = -0.9, Z0 = -0.65, Z1 = 1.2, LAND = 2.6, TERR = 1.4;
const stepRing = (j: number): UV[] => { const a = 7.15 + 0.36 * j, b = 4.2 + 0.2 * j, c = 3.5 + 0.4 * j; return [[C - a, Z0], [C - a, 0.95], [C - b, c], [C + b, c], [C + a, 0.95], [C + a, Z0]]; };
function entrance(k: HallKit, s?: Solids): void {
  const N = 6, h = (LAND - TERR) / N;
  for (let j = N - 1; j >= 0; j--) {
    const r = stepRing(j), y = LAND - j * h;
    if (s) { s.prism(r, 0, y); continue; }
    if (k.detail === 2 && j % 3) continue;
    k.hpoly('stone', r, [], y, STEP);
    for (let i = 0; i < 5; i++) { const { w, len } = edges([r[i], r[i + 1]])[0]; k.panel('stone', w, 0, len, j === N - 1 ? 0.8 : y - h - (k.detail === 2 ? 0.5 : 0), y, 0, tint(STEP, 0.82)); }
  }
  // front: chamfered corners
  const P: UV[] = [[C - 6.95, Z0], [C - 6.95, 0.55], [C - 6.3, Z1], [C + 6.3, Z1], [C + 6.95, 0.55], [C + 6.95, Z0]];
  if (s) { s.prism([P[0], P[1], P[2], [C - 1.45, Z1], [C - 1.45, Z0]], 0, 10.3); s.prism([[C + 1.45, Z0], [C + 1.45, Z1], P[3], P[4], P[5]], 0, 10.3); s.box(C - 1.45, C + 1.45, Z0, Z1, 8.0, 9.4); return; }
  for (const i of [0, 1, 3, 4]) { const { w, len } = edges([P[i], P[i + 1]])[0]; k.panel('stone', w, 0, len, TERR - 0.4, 10.3, 0, STONE); k.wbox('stone', w, 0, len, 8.5, 8.7, 0, 0.05, STONE, 'k'); }
  const w: WallRef = { p0: [C - 6.3, Z1], dir: DIR.S }, L = 12.6, m = 6.3;
  for (const q of [-1, 1]) {
    const win: HallOpening = { s0: 1.35, s1: 3.35, y0: 4.35, y1: 7.85, panes: [6, 6], depth: 0.45 };
    k.wall({ p0: [q < 0 ? C - 6.3 : C + 1.45, Z1], dir: DIR.S }, 4.85, TERR - 0.4, 8.05, [q < 0 ? win : { ...win, s0: 1.5, s1: 3.5 }], { color: STONE, frameColor: SASH, blinds: 0, litFraction: 0.9 });
    k.box('stone', q < 0 ? C - 1.6 : C + 1.45, q < 0 ? C - 1.45 : C + 1.6, LAND, 8.05, Z1 - 1.5, Z1 - 0.01, STONE, 'tb');
  }
  k.box('stone', C - 1.6, C + 1.6, 8.05, 8.3, Z1 - 1.5, Z1 - 0.01, tint(STONE, 0.9), 't'); k.panel('stone', w, 0, L, 8.05, 9.4, 0, STONE);
  // crest in strips: low by the corners, a step up to the piers, a half round scooped out over the door
  const r = 1.2, n = k.detail === 0 ? 10 : 4, crest: [number, number][] = [[0, 10.3], [m - 3.3, 10.3], [m - 2.9, 10.65], [m - r - 0.01, 10.65], ...Array.from({ length: n + 1 }, (_, i): [number, number] => { const a = (Math.PI * i) / n; return [m - r * Math.cos(a), 10.6 - r * Math.sin(a) * 0.98]; }), [m + r + 0.01, 10.65], [m + 2.9, 10.65], [m + 3.3, 10.3], [L, 10.3]];
  for (let i = 0; i + 1 < crest.length; i++) {
    const [a, b] = [crest[i], crest[i + 1]], u = C - 6.3;
    gable(k, w, [[a[0], 9.4], [b[0], 9.4], b, a], STONE); k.poly('stone', [[u + b[0], 9.3, Z1 - 0.9], [u + a[0], 9.3, Z1 - 0.9], [u + a[0], a[1], Z1 - 0.9], [u + b[0], b[1], Z1 - 0.9]], tint(STONE, 0.92));
    k.upPoly('stone', [[u + a[0], a[1], Z1], [u + b[0], b[1], Z1], [u + b[0], b[1], Z1 - 0.9], [u + a[0], a[1], Z1 - 0.9]], tint(STONE, 1.04));
  }
  k.hpoly('stone', [[C - 6.9, Z1 - 0.9], [C + 6.9, Z1 - 0.9], [C + 6.9, Z0], [C - 6.9, Z0]], [], 9.35, 0xa8a49a);
  for (const q of [-1, 1]) {
    k.wbox('stone', w, m + q * 2.2 - 0.57, m + q * 2.2 + 0.57, LAND, 11.2, -0.9, 0.14, STONE, 'b'); k.wbox('stone', w, m + q * 5.65 - 0.53, m + q * 5.65 + 0.53, TERR, 10.42, -0.9, 0.14, STONE, 'b');
    if (k.detail === 2) continue;
    k.wbox('stone', w, m + q * 2.2 - 0.62, m + q * 2.2 + 0.62, 8.5, 8.72, 0, 0.19, STONE, 'k'); k.wbox('stone', w, m + q * 5.65 - 0.58, m + q * 5.65 + 0.58, 8.5, 8.72, 0, 0.19, STONE, 'k');
    // carved panels: a tall plant in a frame, as plain relief
    for (const [c, wd, y0, y1] of [[m + q * 2.2, 0.34, 8.95, 10.95], [m + q * 5.65, 0.32, 8.95, 10.1]]) {
      k.panel('stone', w, c - wd, c + wd, y0, y1, 0.15, tint(STONE, 0.86));
      if (k.detail === 0) { k.wbox('stone', w, c - 0.04, c + 0.04, y0, y1 - 0.3, 0.14, 0.2, STONE, 'k'); for (let y = y0 + 0.12; y < y1 - 0.4; y += 0.2) k.wbox('stone', w, c - 0.2, c + 0.2, y, y + 0.09, 0.14, 0.19, STONE, 'k'); k.wbox('stone', w, c - 0.24, c + 0.24, y1 - 0.45, y1 - 0.08, 0.14, 0.23, STONE, 'k'); }
    }
  }
  k.wbox('stone', w, 1.2, L - 1.2, 8.5, 8.68, 0, 0.06, STONE, 'k');
  lettering(k, w, m, 8.98, 'GIANNINI HALL', 0.36, 0x8f877d, 0.015, 0.1, 30);
  // door of green bronze at the back of the porch
  const d: WallRef = { p0: [C - 1.45, Z1 - 1.45], dir: DIR.S };
  k.hpoly('stone', [[C - 1.5, Z1 + 0.01], [C + 1.5, Z1 + 0.01], [C + 1.5, Z1 - 1.5], [C - 1.5, Z1 - 1.5]], [], LAND + 0.005, STEP);
  k.wall(d, 2.9, LAND, 8.05, [{ s0: 0.55, s1: 2.35, y0: LAND + 0.05, y1: 6.0, panes: [6, 8], depth: 0.08, lit: true }, { s0: 0.4, s1: 2.5, y0: 6.45, y1: 7.8, panes: [6, 3], depth: 0.1, lit: true }], { color: 0x3f5149, frameColor: SASH, mat: 'metal', litFraction: 1 });
  if (k.detail === 0) { guard(k, [[C - 0.95, 9.75, Z1 - 0.4], [C + 0.95, 9.75, Z1 - 0.4]], IRON, 0.95, 1, 0.14); for (const q of [-1, 1]) tube(k, [C + q * 1.9, LAND + 0.9, 3.3], [C + q * 1.9, TERR + 0.9, 5.4], 0.03, 4, IRON); }
}

/** Retaining wall in front of the terrace: thick posts, iron between them, plain beyond. */
function terrace(k: HallKit, s?: Solids): void {
  const V = 12.65, T = 0.45, post = [-9.1, -3.75, 1.95, 7.3].map((x) => x + 0.0), lo = -1.6;
  if (s) { s.box(-15, 14, V, V + T, lo, 1.55); for (const x of post) s.box(x - 0.9, x + 0.9, V - 0.08, V + T + 0.08, lo, 2.3); s.box(-15, -10, V, V + T, lo, 2.2); s.box(8.2, 14, V, V + T, lo, 2.2); s.box(-8.2, 6.4, V + 0.15, V + 0.3, 1.5, 2.4, { walkableTop: false }); return; }
  k.box('stone', -8.2, 6.4, lo, 1.55, V, V + T, MOSS, 'b'); for (const [a, b] of [[-15, -10], [8.2, 14]]) k.box('stone', a, b, lo, 2.2, V, V + T, MOSS, 'b');
  for (const x of post) { k.box('stone', x - 0.9, x + 0.9, lo, 2.3, V - 0.08, V + T + 0.08, MOSS, 'b'); if (k.detail < 2) k.box('stone', x - 0.45, x + 0.45, lo, 2.18, V + T + 0.08, V + T + 0.2, MOSS, 'bk'); }
  for (let i = 0; i < 3; i++) guard(k, [[post[i] + 0.9, 1.55, V + 0.22], [post[i + 1] - 0.9, 1.55, V + 0.22]], IRON, 0.75, 1, 0.16);
}

function roof(k: HallKit): void {
  const faces = envelope(ROOF).map((f) => (f.plane.a === 0 && f.plane.b === 0 ? { ...f, color: TOP } : f));
  layRoof(k, ROOF, faces, { color: TILE, lay: 'seam', pitch: 0.42, fascia: 0, mat: 'tile' });
  const H: UV[] = [];
  for (let i = -4; i <= 4; i++) H.push([-1.5, i * 4.2 + (i > 0 ? 0 : 0)]); // seen in the aerial, 4.2 m apart
  for (let i = -5; i <= 4; i++) H.push([14.5, i * 4.2 + 0.4]);
  for (const [a, b] of [[[2.4, -38], [11.4, -29]], [[-2, 39.3], [12.2, 29.6]]] as [UV, UV][]) for (let t = 0; t < 4; t++) H.push([a[0] + ((b[0] - a[0]) * t) / 3, a[1] + ((b[1] - a[1]) * t) / 3]);
  H.push([-10, -37.6], [-10.7, -34], [-11.2, -30.6], [-5, -41.1], [-1.9, -40.4], [-11.4, 27.8], [-12, 31.4], [-12.5, 34.9], [-9, 40], [-6.2, 40.5]);
  hatches(k, ROOF, H, 0.7, 0xb5b1a8);
  for (const [u, v, h] of [[10.2, 21.5, 19.3], [-3.4, -34, 19.2]]) { k.box('stone', u - 0.55, u + 0.55, 16, h, v - 0.45, v + 0.45, TILE, 'b'); if (k.detail < 2) k.box('stone', u - 0.68, u + 0.68, h - 0.3, h - 0.12, v - 0.58, v + 0.58, TILE, ''); }
}

function make(k: HallKit, g: Ground): void {
  const len = (i: number): number => Math.hypot(W[(i + 1) % 12][0] - W[i][0], W[(i + 1) % 12][1] - W[i][1]), row = (i: number, n: number, m = 2.4): number[] => Array.from({ length: n }, (_, j) => (n < 2 ? len(i) / 2 : m + ((len(i) - 2 * m) * j) / (n - 1)));
  const mid = len(1) / 2 + C;
  side(k, 0, g, row(0, 3)); side(k, 1, g, [mid - 8.4, mid - 4.1, mid, mid + 4.1, mid + 8.4]); side(k, 3, g, row(3, 5)); side(k, 4, g, row(4, 3)); side(k, 5, g, row(5, 5)); side(k, 6, g, row(6, 2, 2)); side(k, 7, g, row(7, 1)); side(k, 9, g, row(9, 1)); side(k, 10, g, row(10, 1)); side(k, 11, g, row(11, 5));
  east(k, g); court(k, g); roof(k);
  k.sub(SE.u, SE.v, SE.deg, () => {
    entrance(k); terrace(k);
    if (k.detail < 2) k.drape((u, v) => g(...k.up2(u, v)), -11, 9, 5.5, 12.6, 0.03, (u, v) => tint(0xb0a19a, 0.95 + 0.1 * hash(Math.round(u) + Math.round(v) * 31)), 1.2, 'paving');
  });
}

const hall: Landmark = {
  id: 'giannini-hall',
  name: 'Giannini Hall',
  replaces: ['w24025042'],
  views: [
    { name: 'Giannini Hall, the entrance over its terrace', pos: at(25, 1.9, 56), target: at(5, 7, 35) },
    { name: 'Giannini Hall, the loggia on the court', pos: at(-25, 4.2, 7), target: at(-4, 8, -2) },
  ],
  clearTrees: [{ x: F.x(-8, 0), z: F.z(-8, 0), r: 2.6 }, { x: F.x(5.3, 36), z: F.z(5.3, 36), r: 4 }],
  clearProps: [{ x: F.x(-8, 0), z: F.z(-8, 0), r: 3 }, { x: F.x(7.5, 39), z: F.z(7.5, 39), r: 6 }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('giannini-hall', F, 50, hallMaterials(ctx), (k) => make(k, g), 70, 190);
    const k = new HallKit(F), s = new Solids(ctx, k), walk = new HallKit(F, 1);
    roofSolids(s, walk, ROOF.slice(1), envelope(ROOF), -1.5, 0.65);
    s.prism([[LOG, W[8][1]], [LOG, W[9][1]], W[2], W[3]], -1.5, 13.9);
    s.box(W[8][0], LOG, W[8][1], W[9][1], -1.5, FLOOR); s.box(W[8][0], LOG, W[8][1], W[9][1], 12.7, 13.9);
    for (let i = 0; i <= 9; i++) s.box(W[8][0], W[8][0] + 1.2, (i - 4.5) * 4.2 - 0.7, (i - 4.5) * 4.2 + 0.7, FLOOR, 12.7);
    for (let i = 0; i < 9; i++) if (i !== 4) s.box(W[8][0] + 0.2, W[8][0] + 0.3, (i - 4) * 4.2 - 1.5, (i - 4) * 4.2 + 1.5, FLOOR, FLOOR + 1, { walkableTop: false });
    flight(k, [[-10.6, -1.75], [-10.6, 1.75]], [[-5.9, -1.6], [-5.9, 1.6]], 2.3, FLOOR, 12, RED, s); s.box(-5.95, W[8][0] + 0.3, -1.9, 1.9, 0, FLOOR);
    for (const q of [-1, 1]) s.box(-10.8, W[8][0], Math.min(q * 1.7, q * 2.25), Math.max(q * 1.7, q * 2.25), 0, 3.6);
    k.sub(SE.u, SE.v, SE.deg, () => { entrance(k, s); terrace(k, s); });
    ctx.addLamp(F.x(-3, 0), BASE + 8.6, F.z(-3, 0), { intensity: 0.6 });
    const [pu, pv] = [SE.u + Math.cos((SE.deg * Math.PI) / 180) * C - Math.sin((SE.deg * Math.PI) / 180) * 0.6, SE.v + Math.sin((SE.deg * Math.PI) / 180) * C + Math.cos((SE.deg * Math.PI) / 180) * 0.6]; ctx.addLamp(F.x(pu, pv), BASE + 7.7, F.z(pu, pv), { intensity: 0.7 });
    s.walk(walk, 'giannini-walkable');
    return lod as THREE.Object3D;
  },
};

export default hall;
