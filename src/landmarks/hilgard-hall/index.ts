/**
 * Hilgard Hall (John Galen Howard, 1917): cast concrete with bands and panels of pink sgraffito; to the west ten fluted columns
 * between broad piers, a frieze with ox heads, and over it the words "To rescue for human society the native values of rural life".
 *
 * Sources, all looked at:
 * - Wikimedia Commons, "Hilgard Hall (Berkeley, CA).JPG" and "Hilgard Hall-2" to "-20" (2014): west front from three sides, door,
 *   frieze, corner piers, the side with the balcony.
 * - https://en.wikipedia.org/wiki/Hilgard_Hall and https://noehill.com/alameda/nat1982004647.asp (architect, year, inscription).
 * - Roof planes (eaves 13.4, flat top 17.8, attic 16.95, gutter 12.9 behind it), steps and court: USGS lidar 2021; tiles, pale
 *   flat top and hatches: NAIP aerial.
 * The court side (east) was seen only from above: its windows repeat those of the sides.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { medallion } from '../halls/classic';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, hash, lettering, type UV, type WallRef } from '../halls/kit';
import { edges } from '../north/flat';
import { Face, envelope, flat, flight, gable, layRoof, pE, pW, rect, roofAt, roofSolids, tint, type Wing } from '../north/parts';
import { guard } from '../newer/parts';
import { eave, hatches, pilaster } from '../campus/parts';

const BASE = 80.24;
const F = new Frame(-487.6258, -134.6142, (-5.4 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const WALL = 0xaeaa9f, FOOT = 0xb8b0a3, PALE = 0xbfbcb1, PINK = 0xbba9ab, SASH = 0x6a4339, TILE = 0x8f6256, TOP = 0xaa9b88, BRICK = 0x80514a, DARK = 0x86817a;
// Walls in plan, the outside on the right of travel; the west front lies between the last corner and the first.
const P: UV[] = [[-16.9, 30.3], [2.6, 43.6], [16.8, 41.3], [12.9, 20.8], [7.4, 21.8], [3.9, 19.0], [3.5, -18.8], [9.9, -25.2], [13.3, -25.8], [10.2, -43.8], [0.2, -42.3], [-16.8, -27.7]];
const V0 = -20.9, V1 = 23.4, VC = 1.25, FRONT = -18.2, BACK = -16.2; // portico: ends, middle, plane of the columns, wall behind
const E = 13.35, SL = 0.55, OV = 0.8, e = (i: number) => eave(P[i], P[(i + 1) % P.length], E, SL, OV);
const out = (u: number, v: number): UV => [u, v];
const ROOF: Wing[] = [
  { poly: rect(-13.5, 4.5, V0 - 0.2, V1 + 0.3), planes: [pE(4.5, E, SL), flat(17.8), pW(-13.5, 16.25, 0.45)] },
  { poly: rect(-6, 4.5, -29, 32), planes: [pE(4.5, E, SL), flat(17.8)] },
  { poly: [out(-13.6, 28.3), out(-17.65, 30.8), out(2.4, 44.5), out(17.7, 42.0), out(13.5, 19.9)], planes: [e(0), e(1), e(2), e(3), flat(17.8)] },
  { poly: [out(14.2, -24.9), out(10.8, -44.7), out(-0.1, -43.2), out(-17.6, -28.0), out(-13.6, -19.9)], planes: [e(8), e(9), e(10), e(7), flat(17.8)] },
  { poly: [[7.6, 21.0], [4.3, 18.3], [-3, 18.3], [-3, 28], [7.6, 28]], planes: [e(4), flat(17.8)] },
  { poly: [[4.2, -18.2], [10.2, -24.2], [10.2, -30], [-3, -30], [-3, -18.2]], planes: [e(6), flat(17.8)] },
  { poly: [[-17.65, -28.0], [-17.65, V0 - 0.2], [-6, V0 - 0.2], [-6, -37.8]], planes: [pW(-17.65, E, SL), e(10), flat(17.8)] },
  { poly: [[-17.65, V1 + 0.3], [-17.65, 30.8], [-6, 38.6], [-6, V1 + 0.3]], planes: [pW(-17.65, E, SL), e(0), flat(17.8)] },
];

const BAYS = Array.from({ length: 11 }, (_, i) => VC + (i - 5) * 3.66 + Math.sign(i - 5) * 0.12); // middles of the bays between piers and columns
const COLS = Array.from({ length: 10 }, (_, i) => (BAYS[i] + BAYS[i + 1]) / 2);

/** A wing wall: foot with cellar windows, two floors of windows, piers with pink panels at the corners, moulded eaves. */
function side(k: HallKit, a: UV, b: UV, g: (u: number, v: number) => number, at: number[], o: { piers?: number; balcony?: boolean } = {}): void {
  const { w, len } = edges([a, b])[0], f = new Face(k, w, len, [{ y0: -1.5, y1: 3.0, color: FOOT }, { y0: 3.0, y1: 13.0, color: WALL }], { frame: SASH, depth: 0.35, blinds: 0.4, blindColor: 0xc9c6bb, ground: (s) => g(w.p0[0] + w.dir[0] * s, w.p0[1] + w.dir[1] * s) });
  for (const s of at) {
    f.group(s, 1, 1.6, 0, 1.35, 2.65, { panes: [3, 2], t: 0 });
    f.group(s, 1, 1.75, 0, 4.5, 7.5, { panes: [4, 4], t: 0, sill: PALE });
    f.group(s, 1, 1.6, 0, 9.9, 12.2, { panes: [3, 3], t: 0, sill: PALE });
  }
  f.then(() => {
    k.wbox('stone', w, -0.2, len + 0.2, 2.95, 3.55, 0, 0.26, FOOT, 'k');
    if (k.detail < 2) { k.wbox('stone', w, -0.1, len + 0.1, 3.55, 3.8, 0, 0.12, FOOT, 'k'); k.wbox('stone', w, -0.2, len + 0.2, -1.5, 1.2, 0, 0.14, FOOT, 'kb'); }
    k.wbox('stone', w, -0.3, len + 0.3, 12.9, 13.12, 0, 0.35, PALE, 'k'); k.wbox('stone', w, -0.6, len + 0.6, 13.12, E - 0.02, 0, 0.72, PALE, 'k');
    if (o.piers) for (const q of [0.95, len - 0.95]) pilaster(k, w, q, 1.3, 3.8, 12.9, 0.14, PALE, PINK);
    if (o.balcony) { // concrete balcony on four brackets between the floors
      const m = len / 2, h = (at[2] - at[1]) / 2 + 1.5;
      k.wbox('stone', w, m - h, m + h, 8.5, 8.75, 0, 1.3, PALE); k.wbox('stone', w, m - h, m + h, 9.55, 9.75, 1.1, 1.32, PALE);
      if (k.detail === 0) { for (let s = m - h + 0.15; s < m + h; s += 0.33) k.wbox('stone', w, s - 0.07, s + 0.07, 8.75, 9.55, 1.14, 1.26, PALE, 'kbt'); } else k.wbox('stone', w, m - h, m + h, 8.75, 9.55, 1.16, 1.24, tint(PALE, 0.85), 'bt');
      for (const q of [-1, -0.36, 0.36, 1]) { k.wbox('stone', w, m + q * (h - 0.3) - 0.18, m + q * (h - 0.3) + 0.18, 8.0, 8.5, 0, 1.0, WALL, 'k'); if (k.detail < 2) k.wbox('stone', w, m + q * (h - 0.3) - 0.15, m + q * (h - 0.3) + 0.15, 7.55, 8.0, 0, 0.55, WALL, 'k'); }
    }
  });
  f.done();
}
const spread = (len: number, n: number, edge = 2.6): number[] => Array.from({ length: n }, (_, i) => (n < 2 ? len / 2 : edge + ((len - 2 * edge) * i) / (n - 1)));

function front(k: HallKit): void {
  const w: WallRef = { p0: [BACK, V0], dir: DIR.W }, s = (v: number): number => v - V0, L = V1 - V0;
  const f = new Face(k, w, L, [{ y0: 3, y1: 12.9, color: tint(WALL, 0.97) }], { frame: SASH, depth: 0.3, blinds: 0.45, blindColor: 0xc9c6bb });
  BAYS.forEach((v, i) => {
    if (i === 5) { f.open({ s0: s(v) - 1.1, s1: s(v) + 1.1, y0: 9.1, y1: 12.2, fill: 'none', depth: 0.5 }); return; }
    f.group(s(v), 1, 2.05, 0, 4.4, 7.5, { panes: [4, 4], t: 0 }); f.group(s(v), 1, 2.05, 0, 9.15, 11.95, { panes: [4, 4], t: 0 });
    f.then(() => {
      k.panel('stone', w, s(v) - 1.1, s(v) + 1.1, 7.75, 8.85, 0.02, PINK);
      k.wbox('stone', w, s(v) - 1.2, s(v) + 1.2, 8.9, 9.1, 0, 0.2, PALE, 'k'); if (k.detail < 2) k.wbox('stone', w, s(v) - 1.2, s(v) + 1.2, 7.52, 7.72, 0, 0.12, PALE, 'k');
      if (k.detail === 0) { medallion(k, w, s(v), 8.3, 0.46, PALE, tint(PINK, 1.16), 0.03); for (const q of [-1, 1]) k.panel('stone', w, s(v) + q * 0.92 - 0.09, s(v) + q * 0.92 + 0.09, 7.85, 8.75, 0.03, tint(PINK, 1.16)); }
    });
  });
  f.done();
  // foot under the columns, broad moulding, cellar windows
  const b: WallRef = { p0: [FRONT - 0.15, V0 - 0.25], dir: DIR.W }, bl = L + 0.5, ops = BAYS.filter((_, i) => i !== 5).map((v) => ({ s0: v - b.p0[1] - 0.95, s1: v - b.p0[1] + 0.95, y0: 1.35, y1: 2.65, panes: [4, 2] as [number, number], depth: 0.3 }));
  k.wall(b, bl, -0.5, 3.0, ops, { color: FOOT, frameColor: SASH, blinds: 0.3 });
  k.wbox('stone', b, -0.15, bl + 0.15, 2.95, 3.5, 0, 0.26, FOOT, 'k'); k.wbox('stone', b, -0.05, bl + 0.05, 3.5, 4.15, -2, 0.02, PALE, 'k');
  for (const [v, n] of [[V0 - 0.25, -1], [V1 + 0.25, 1]] as const) { const [p0, dir]: [UV, UV] = n < 0 ? [[-13, v], DIR.N] : [[FRONT - 0.15, v], DIR.S]; k.panel('stone', { p0, dir }, 0, 5.35, -0.5, 4.15, 0, FOOT); }
  for (const v of COLS) {
    const u = FRONT + 0.72;
    k.column('stone', u, v, 4.45, 12.25, 0.62, 0.5, PALE, k.detail === 0 ? 32 : k.detail === 1 ? 12 : 6, k.detail === 0 ? 0.07 : 0);
    if (k.detail < 2) { k.lathe('stone', u, 4.15, v, [[0.76, 0], [0.78, 0.14], [0.68, 0.22], [0.7, 0.3], [0.62, 0.34]], PALE, k.detail === 0 ? 20 : 10); k.lathe('stone', u, 12.2, v, [[0.5, 0], [0.56, 0.05], [0.52, 0.12], [0.78, 0.42]], PALE, k.detail === 0 ? 20 : 10); }
    k.box('stone', u - 0.8, u + 0.8, 12.6, 12.8, v - 0.8, v + 0.8, PALE, '');
    if (k.detail < 2) k.wbox('stone', w, s(v) - 0.55, s(v) + 0.55, 4.15, 12.8, 0, 0.35, WALL, 'kbt');
  }
  // end piers with two panels of sgraffito on each face
  for (const [a, c] of [[V0, BAYS[0] - 1.75], [BAYS[10] + 1.75, V1]]) {
    k.box('stone', FRONT, BACK + 0.2, 4.1, 12.9, a, c, PALE, 'bt');
    const pw: WallRef = { p0: [FRONT, a], dir: DIR.W }, pl = c - a, n = Math.max(1, Math.round(pl / 1.5));
    for (let i = 0; i < n; i++) k.panel('stone', pw, (pl * i) / n + 0.22, (pl * (i + 1)) / n - 0.22, 4.7, 12.3, 0.015, PINK);
    if (k.detail < 2) { k.wbox('stone', pw, -0.08, pl + 0.08, 4.1, 4.45, 0, 0.1, PALE, 'k'); k.wbox('stone', pw, -0.06, pl + 0.06, 12.45, 12.8, 0, 0.1, PALE, 'k'); }
  }
  // beam, frieze, cornice, attic
  const B = (o: number, y0: number, y1: number, c: number, skip = ''): void => k.box('stone', FRONT - o, -17.0, y0, y1, V0 - o, V1 + o, c, skip);
  k.box('stone', FRONT - 0.05, -13.4, 12.8, 12.9, V0 - 0.05, V1 + 0.05, PALE, 't'); k.box('stone', FRONT - 0.05, -17.0, 12.9, 13.2, V0 - 0.05, V1 + 0.05, PALE, 'b'); B(0.02, 13.2, 14.0, PINK, 'bt'); B(0.1, 13.2, 13.28, PALE, 'b');
  B(0.28, 14.0, 14.16, PALE); B(0.85, 14.28, 14.5, PALE); B(1.0, 14.5, 14.68, tint(PALE, 0.94));
  const fw: WallRef = { p0: [FRONT, V0], dir: DIR.W };
  if (k.detail === 0) for (let t = 0.1; t < L; t += 0.42) k.wbox('stone', fw, t, t + 0.22, 14.06, 14.28, 0, 0.42, DARK, 'kt');
  if (k.detail < 2) for (const t of [0.5, ...COLS.map(s), L - 0.5]) { // ox heads
    k.wbox('stone', fw, t - 0.17, t + 0.17, 13.26, 13.82, 0, 0.2, PALE, 'k');
    if (k.detail > 0) continue;
    k.wbox('stone', fw, t - 0.12, t + 0.12, 13.2, 13.42, 0.2, 0.28, PALE, 'k'); for (const q of [-1, 1]) k.wbox('stone', fw, t + (q > 0 ? 0.17 : -0.36), t + (q > 0 ? 0.36 : -0.17), 13.74, 13.86, 0.02, 0.14, PALE, 'k');
  }
  if (k.detail === 0) for (let i = 0; i + 1 < COLS.length; i++) for (const q of [0.3, 0.5, 0.7]) medallion(k, fw, s(COLS[i] + (COLS[i + 1] - COLS[i]) * q), 13.6, q === 0.5 ? 0.24 : 0.2, tint(PINK, 1.2), tint(PINK, 1.12), 0.04);
  const aw: WallRef = { p0: [FRONT - 0.05, V0 - 0.1], dir: DIR.W }, al = L + 0.2;
  k.box('stone', FRONT - 0.05, -17.05, 14.6, 16.95, V0 - 0.1, V1 + 0.1, PALE, 'b');
  k.wbox('stone', aw, -0.12, al + 0.12, 16.6, 16.82, 0, 0.14, tint(PALE, 0.93), 'k');
  if (k.detail < 2) { k.panel('stone', aw, 3.2, 3.26, 14.95, 16.4, 0.01, DARK); k.panel('stone', aw, al - 3.26, al - 3.2, 14.95, 16.4, 0.01, DARK); for (const t of [1.7, al - 1.7]) medallion(k, aw, t, 15.7, 0.5, PALE, tint(PALE, 0.82), 0.02); }
  lettering(k, aw, al / 2, 15.68, 'TO RESCUE FOR HUMAN SOCIETY THE NATIVE VALUES OF RURAL LIFE', 0.74, 0x7d776c, 0.02, 0.1, 30);
  // gutter behind the attic, the wall of the roof over it, little house over the door
  k.hpoly('stone', rect(-17.1, -13.4, V0, V1).reverse() as UV[], [], 12.95, 0xc4c1b8);
  const back: WallRef = { p0: [-13.45, V0 - 0.2], dir: DIR.W };
  k.panel('stone', back, 0, L + 0.4, 12.9, 16.25, 0, WALL);
  for (const [v, dir, a] of [[V0 - 0.2, DIR.S, -17.6], [V1 + 0.3, DIR.N, -13.4]] as [number, UV, number][]) { const h = (u: number): number => roofAt(ROOF.slice(6), u, v)! - 0.05; gable(k, { p0: [a, v], dir }, [[0, 12.9], [4.2, 12.9], [4.2, h(a + dir[0] * 4.2)], [0, h(a)]], WALL); }
  k.box('stone', -16.6, -13.5, 12.9, 17.4, VC - 2.1, VC + 2.1, WALL, 'b');
}

function door(k: HallKit, s?: Solids): void {
  const y0 = 1.22, fl = 3.6, v = VC, foot = -23.5, head = -19.9;
  flight(k, [[foot, v - 1.9], [foot, v + 1.9]], [[head, v - 1.75], [head, v + 1.75]], y0, fl, 13, BRICK, s);
  for (const q of [-1, 1]) { const [a, b] = q > 0 ? [v + 1.9, v + 3.0] : [v - 3.0, v - 1.9]; if (s) { s.box(-21.9, FRONT, a, b, 0, 4.1); continue; } k.box('stone', -21.9, FRONT, 0.4, 3.85, a, b, FOOT, 'b'); k.box('stone', -22.0, FRONT, 3.85, 4.1, a - 0.1, b + 0.1, PALE, ''); }
  if (s) { s.box(head, BACK + 0.2, v - 1.95, v + 1.95, 0, fl); return; }
  k.box('stone', head, BACK + 0.3, 0.4, fl, v - 1.95, v + 1.95, BRICK, 'b');
  for (const q of [-1, 1]) { // grey steps beside the bricks, and the rails
    if (k.detail < 2) for (let i = 0; i < 3; i++) k.box('stone', foot - 0.5 + i * 0.5, -21.9, 0.6, y0 + 0.17 * (i + 1), q > 0 ? v + 1.9 : v - 3.6 + i * 0.35, q > 0 ? v + 3.6 - i * 0.35 : v - 1.9, 0xb5b3ac, 'b');
    guard(k, [[foot - 0.3, y0, v + q * 1.7], [head, fl, v + q * 1.55]], 0x5d3d34, 0.95, 1, 1.2);
    const u = -20.9, z = v + q * 2.45, n = k.detail === 0 ? 10 : 6;
    k.lathe('stone', u, 4.1, z, [[0.42, 0], [0.44, 0.2], [0.3, 0.35], [0.38, 0.8], [0.3, 1.2], [0.36, 1.6], [0.18, 1.8], [0.2, 2.1], [0.13, 2.25], [0.12, 3.0], [0.2, 3.1], [0.1, 3.16]], PALE, n);
    k.alwaysLit = true; k.lathe('frame', u, 7.25, z, [[0.12, 0], [0.3, 0.18], [0.34, 0.4], [0.28, 0.65], [0.1, 0.82], [0.001, 0.84]], 0xf1ead2, n); k.alwaysLit = false;
    k.lathe('metal', u, 8.05, z, [[0.08, 0], [0.03, 0.14], [0.001, 0.26]], 0x333230, 6);
  }
  // frame, bronze screen doors, head with the basket of fruit
  const w: WallRef = { p0: [BACK - 0.35, v - 2], dir: DIR.W }, m = 2;
  for (const q of [-1, 1]) k.wbox('stone', w, m + (q > 0 ? 1.12 : -1.62), m + (q > 0 ? 1.62 : -1.12), fl, 8.0, -0.4, 0.2, PALE, 'kb');
  k.wbox('stone', w, m - 1.62, m + 1.62, 7.6, 8.15, -0.4, 0.2, PALE, 'k'); k.wbox('stone', w, m - 1.5, m + 1.5, 8.15, 8.95, -0.4, 0.14, PALE, 'k'); k.wbox('stone', w, m - 1.85, m + 1.85, 8.95, 9.2, -0.4, 0.45, PALE, '');
  k.panel('metal', w, m - 1.12, m + 1.12, fl, 7.6, -0.2, 0x8f7f63);
  if (k.detail === 0) {
    for (let x = -1.05; x <= 1.06; x += 0.15) k.panel('metal', w, m + x - 0.03, m + x + 0.03, fl + 0.1, 6.6, -0.18, 0xb8a988); for (let y = fl + 0.15; y < 6.6; y += 0.15) k.panel('metal', w, m - 1.05, m + 1.05, y - 0.03, y + 0.03, -0.175, 0xb8a988);
    k.panel('metal', w, m - 0.015, m + 0.015, fl, 6.6, -0.17, 0x4f4636); k.panel('metal', w, m - 1.1, m + 1.1, 6.6, 6.75, -0.17, 0xa99a7b);
    lettering(k, w, m, 7.12, 'HILGARD HALL', 0.17, 0x5a4f3d, -0.185, 0.14, 45); medallion(k, w, m, 8.55, 0.28, PALE, DARK, 0.16);
  }
  if (k.detail < 2) { const u = BACK - 0.42, n = k.detail === 0 ? 12 : 8; k.lathe('stone', u, 9.2, v, [[0.4, 0], [0.34, 0.12], [0.62, 0.62], [0.66, 0.7], [0.55, 0.85], [0.35, 1.2], [0.001, 1.4]], PALE, n); for (const q of [-1, 1]) for (let i = 0; i < 3; i++) k.lathe('stone', u, 9.2, v + q * (0.75 + i * 0.28), [[0.001, 0], [0.2 - i * 0.02, 0.1], [0.22 - i * 0.02, 0.26], [0.001, 0.46 - i * 0.06]], PALE, 7); }
}

function roof(k: HallKit): void {
  const faces = envelope(ROOF).map((f) => (f.plane.a === 0 && f.plane.b === 0 ? { ...f, color: TOP } : f));
  layRoof(k, ROOF, faces, { color: TILE, lay: 'seam', pitch: 0.42, fascia: 0, mat: 'tile' });
  const H: UV[] = [];
  P.forEach((a, i) => {
    if (i === 11) return;
    const b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), d: UV = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = Math.round((L - 4) / 4.1);
    for (let j = 0; j < n; j++) { const t = 3 + ((L - 6) * (j + 0.5)) / n; H.push([a[0] + d[0] * t + d[1] * 2.1, a[1] + d[1] * t - d[0] * 2.1]); }
  });
  hatches(k, ROOF, H, 0.65, 0xb9b4ab);
  for (const [u, v] of [[-9.3, -26], [-6.2, -29], [-9.4, -20.5], [-4.9, -20.5], [-9.4, -12], [-5, -2], [-9.4, 14], [-9.2, 20], [-4.6, 28.6], [8.6, 34.4]]) { k.box('stone', u - 0.55, u + 0.55, 16.5, 19.2, v - 0.55, v + 0.55, WALL, 'b'); if (k.detail < 2) k.box('stone', u - 0.68, u + 0.68, 18.9, 19.1, v - 0.68, v + 0.68, PALE, ''); }
}

function make(k: HallKit, g: (u: number, v: number) => number): void {
  const len = (i: number): number => Math.hypot(P[(i + 1) % 12][0] - P[i][0], P[(i + 1) % 12][1] - P[i][1]), wing = (i: number, n: number, o?: { piers?: number; balcony?: boolean }, edge?: number): void => side(k, P[i], P[(i + 1) % 12], g, spread(len(i), n, edge), o);
  wing(0, 4, { piers: 1, balcony: true }, 4.2); wing(1, 3, { piers: 1 }, 3.4); wing(2, 5, { piers: 1 }, 3.2); wing(3, 1); wing(4, 1); wing(5, 9); wing(6, 2); wing(7, 0); wing(8, 4, { piers: 1 }, 3.2); wing(9, 2, { piers: 1 }, 3.3); wing(10, 4, { piers: 1, balcony: true }, 4.0);
  side(k, P[11], [-16.8, V0], g, [3.9], {}); side(k, [-16.9, V1], P[0], g, [3.4], {});
  front(k); door(k); roof(k);
  // brick walk up to the steps
  if (k.detail < 2) k.drape(g, -31, -23.6, VC - 1.9, VC + 1.9, 0.035, (_, v) => tint(BRICK, 0.94 + 0.12 * hash(Math.round(v * 2))), 0.95, 'paving');
}

const circle = (u: number, v: number, r: number) => ({ x: F.x(u, v), z: F.z(u, v), r });

const hall: Landmark = {
  id: 'hilgard-hall',
  name: 'Hilgard Hall',
  replaces: ['w24025040'],
  views: [
    { name: 'Hilgard Hall, the west front', pos: at(-46, 2.2, 4), target: at(-18, 8, 1) },
    { name: 'Hilgard Hall from the north-west', pos: at(-48, 2, -44), target: at(-14, 8, -6) },
  ],
  clearTrees: [circle(-21, VC, 4)],
  clearProps: [circle(-22, VC, 4)],
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number): number => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('hilgard-hall', F, 50, hallMaterials(ctx), (k) => make(k, g), 70, 190);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F, 1);
    roofSolids(s, walk, ROOF, envelope(ROOF), -1.5, 0.8);
    s.box(BACK, -13.3, V0, V1, -1, 12.95); s.box(FRONT - 0.2, BACK, V0 - 0.2, V1 + 0.2, -1, 4.15); s.box(FRONT - 0.05, -17.05, V0, V1, 12.8, 16.95); s.box(FRONT - 1, -17, V0 - 1, V1 + 1, 14.3, 14.68);
    for (const [a, b] of [[V0, BAYS[0] - 1.75], [BAYS[10] + 1.75, V1]]) s.box(FRONT, BACK, a, b, 4, 12.9);
    for (const v of COLS) s.post(FRONT + 0.72, v, 0.6, 4.1, 12.8);
    door(s.k, s);
    for (const q of [-1, 1]) ctx.addLamp(F.x(-20.9, VC + q * 2.45), BASE + 7.65, F.z(-20.9, VC + q * 2.45), { intensity: 0.8 });
    s.walk(walk, 'hilgard-walkable');
    return lod as THREE.Object3D;
  },
};

export default hall;
