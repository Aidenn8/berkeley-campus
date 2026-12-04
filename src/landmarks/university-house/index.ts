/**
 * University House (Albert Pissis, 1911): the chancellor's villa of grey-buff sandstone, with rough quoins, hooded windows, a
 * bracketed cornice under a red tiled roof, a round bay with a balustrade to the west and an arcaded porch between two wings to
 * the south; on the lawn below, a clock dial planted in a ring of box.
 *
 * Sources, all looked at:
 * - Wikimedia Commons: "University House (Berkeley, CA).JPG", "University House, Berkeley", "-2", "-3" (2023), "University House
 *   Berkeley California 01" to "03", "University House Berkeley south side 2009-11-07.JPG", "University House UC Berkeley.jpg".
 * - https://en.wikipedia.org/wiki/University_House,_Berkeley (architect, years of building).
 * - Roof edges 12.1, flat top 14.1, porch and bay terraces 7.2, chimneys, the low round room to the east (5.5) and the place of the
 *   clock: USGS lidar 2021 and NAIP aerial.
 * The north and east sides have no photograph: windows repeat the other fronts, the round garden room is known from above only.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, hash, type UV, type V3, type WallRef } from '../halls/kit';
import { edges } from '../north/flat';
import { Face, envelope, flat, flight, layRoof, pE, pN, pS, pW, rect, roofSolids, tint, type Wing } from '../north/parts';
import { tube } from '../newer/parts';
import { scallops, shrubs } from '../campus/parts';

const BASE = 91.21;
const F = new Frame(-391.1913, -267.6259, (-9.32 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const WALL = 0xb4ac9c, PALE = 0xbfb8aa, QUOIN = 0x928878, SASH = 0xb9b5aa, TILE = 0x94594c, TOP = 0xb3b1aa, DOOR = 0x6a4338, DARK = 0x9d9586, HEDGE = 0x77883f;
// Walls in plan, the outside on the right of travel: south side first.
const P: UV[] = [[-10.4, 12.0], [-4.0, 12.0], [-4.0, 9.8], [4.2, 9.8], [4.2, 12.0], [10.4, 12.0], [10.4, -11.8], [-0.2, -11.8], [-0.2, -2.7], [-10.4, -2.7]];
const E = 12.1, SL = 0.56, FLAT = 14.1, FL = 2.4;
const ROOF: Wing[] = [
  { poly: rect(-11.3, 11.3, -3.6, 10.7), planes: [pW(-11.3, E, SL), pE(11.3, E, SL), pS(10.7, E, SL), pN(-3.6, E, SL), flat(FLAT)] },
  { poly: rect(-1.1, 11.3, -12.7, 8), planes: [pW(-1.1, E, SL), pE(11.3, E, SL), pN(-12.7, E, SL), flat(FLAT)] },
  { poly: rect(-11.3, -3.1, 0, 12.9), planes: [pW(-11.3, E, SL), pE(-3.1, E, SL), pS(12.9, E, SL), flat(FLAT)] },
  { poly: rect(3.3, 11.3, 0, 12.9), planes: [pW(3.3, E, SL), pE(11.3, E, SL), pS(12.9, E, SL), flat(FLAT)] },
];
type Ground = (u: number, v: number) => number;

function balusters(k: HallKit, line: V3[], color: number): void {
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]], L = Math.hypot(b[0] - a[0], b[2] - a[2]), w: WallRef = { p0: [a[0], a[2]], dir: [(b[0] - a[0]) / L, (b[2] - a[2]) / L] };
    k.wbox('stone', w, 0, L, a[1], a[1] + 0.14, -0.14, 0.14, color); k.wbox('stone', w, 0, L, a[1] + 0.68, a[1] + 0.82, -0.14, 0.14, color);
    if (k.detail === 0) for (let s = 0.17; s < L; s += 0.24) k.lathe('stone', a[0] + w.dir[0] * s, a[1] + 0.14, a[2] + w.dir[1] * s, [[0.05, 0], [0.085, 0.16], [0.045, 0.36], [0.06, 0.54]], color, 5); else k.wbox('stone', w, 0, L, a[1] + 0.14, a[1] + 0.68, -0.05, 0.05, tint(color, 0.82), 'bt');
  }
}

/** Plain front: plinth, two floors, hoods over the upper windows, quoins, entablature with brackets. */
function side(k: HallKit, i: number, g: Ground, lower: number[], upper: number[], quoins: [boolean, boolean]): void {
  const { w, len } = edges([P[i], P[(i + 1) % P.length]])[0];
  const f = new Face(k, w, len, [{ y0: -0.5, y1: FL, color: PALE }, { y0: FL, y1: 11.9, color: WALL }], { frame: SASH, depth: 0.28, blinds: 0.6, blindColor: 0xd4d1c6, ground: (s) => g(w.p0[0] + w.dir[0] * s, w.p0[1] + w.dir[1] * s) });
  for (const s of lower) f.group(s, 1, 1.15, 0, 3.4, 5.9, { panes: [1, 2], t: 0.24, trim: PALE, out: 0.07, sill: PALE });
  for (const s of upper) {
    f.group(s, 1, 1.1, 0, 7.75, 9.95, { panes: [1, 2], t: 0.22, trim: PALE, out: 0.07, sill: PALE });
    f.then(() => { k.wbox('stone', w, s - 0.95, s + 0.95, 10.45, 10.6, 0, 0.3, PALE, 'k'); if (k.detail === 0) { k.wbox('stone', w, s - 0.8, s + 0.8, 10.2, 10.45, 0, 0.1, PALE, 'k'); for (const q of [-0.72, 0.72]) k.wbox('stone', w, s + q - 0.08, s + q + 0.08, 10.1, 10.45, 0, 0.22, PALE, 'k'); } });
  }
  f.then(() => {
    k.wbox('stone', w, -0.1, len + 0.1, FL - 0.15, FL + 0.05, 0, 0.1, PALE, 'k'); k.wbox('stone', w, -0.05, len + 0.05, 7.0, 7.2, 0, 0.08, PALE, 'k');
    k.wbox('stone', w, -0.05, len + 0.05, 10.95, 11.1, 0, 0.08, PALE, 'k'); k.wbox('stone', w, -0.85, len + 0.85, 11.85, E - 0.02, 0, 0.86, PALE, 'k');
    if (k.detail === 0) { for (let s = 0.2; s < len; s += 0.52) k.wbox('stone', w, s - 0.1, s + 0.1, 11.55, 11.85, 0, 0.68, DARK, 'kt'); for (let s = 0.1; s < len; s += 0.26) k.wbox('stone', w, s, s + 0.14, 11.36, 11.5, 0, 0.16, PALE, 'k'); } else if (k.detail === 1) k.wbox('stone', w, -0.3, len + 0.3, 11.55, 11.85, 0, 0.45, DARK, 'kt');
    k.wbox('stone', w, 0, len, 11.5, 11.56, 0, 0.2, PALE, 'k');
    if (k.detail < 2) quoins.forEach((on, q) => { if (on) for (let y = FL + 0.1, j = 0; y < 10.8; y += 0.43, j++) { const b = j % 2 ? 0.75 : 0.45, s = q ? len - b : 0; k.panel('stone', w, s, s + b, y, y + (k.detail ? 0.43 : 0.4), 0.035, tint(QUOIN, 0.88 + 0.24 * hash(y, q, i))); } });
  });
  f.done();
}

/** Round bay to the west: seven facets, windows in every other one, paired pilasters, balustrade on top. */
function bay(k: HallKit, s?: Solids): void {
  const r = 3.05, n = 7, c: UV = [-10.4, 4.3], R = (rr: number): UV[] => Array.from({ length: n + 1 }, (_, i) => { const a = (Math.PI * i) / n; return [c[0] - Math.sin(a) * rr, c[1] - Math.cos(a) * rr]; });
  if (s) { s.prism(R(r), -0.5, 7.2); return; }
  edges(R(r)).slice(0, n).forEach((e, i) => {
    const win = i % 2 === 1;
    k.wall(e.w, e.len, -0.3, 7.2, win ? [{ s0: e.len / 2 - 0.52, s1: e.len / 2 + 0.52, y0: 3.2, y1: 5.9, panes: [1, 2], depth: 0.22 }] : [], { color: WALL, frameColor: SASH, blinds: 0.8, blindColor: 0xd4d1c6 });
    if (k.detail === 2) return;
    k.wbox('stone', e.w, -0.03, e.len + 0.03, -0.3, 2.5, 0, 0.12, PALE, 'k'); k.wbox('stone', e.w, 0, e.len, 2.9, 3.15, 0, 0.12, PALE, 'k');
    for (const q of win ? [] : [0.2, e.len - 0.2]) { k.wbox('stone', e.w, q - 0.14, q + 0.14, 3.15, 6.05, 0, 0.1, PALE, 'k'); k.wbox('stone', e.w, q - 0.2, q + 0.2, 6.05, 6.25, 0, 0.16, PALE, 'k'); }
    k.wbox('stone', e.w, -0.04, e.len + 0.04, 6.25, 6.4, 0, 0.14, PALE, 'k'); k.wbox('stone', e.w, -0.05, e.len + 0.05, 6.75, 6.9, 0, 0.16, PALE, 'k'); k.wbox('stone', e.w, -0.12, e.len + 0.12, 6.9, 7.2, 0, 0.4, PALE, 'k');
  });
  k.hpoly('stone', R(r + 0.3), [], 7.21, TOP); balusters(k, R(r + 0.12).map(([u, v]) => [u, 7.2, v] as V3), PALE);
}

/** Porch between the wings: three round arches on piers with columns before them, terrace above, steps and door. */
const A0 = -4.0, A1 = 4.2, AV = 12.35, AM = 0.1;
function porch(k: HallKit, g: Ground, s?: Solids): void {
  const L = A1 - A0, d = L / 3, w: WallRef = { p0: [A0, AV], dir: DIR.S }, y0 = g(AM, 16) + 0.02;
  flight(k, [[AM - 4.3, 15.4], [AM + 4.3, 15.4]], [[AM - 4.0, 13.1], [AM + 4.0, 13.1]], y0, FL, 8, 0xa9a195, s);
  if (s) { s.box(A0 - 0.5, A1 + 0.5, 9.7, 13.15, -0.5, FL); for (let i = 0; i <= 3; i++) s.box(A0 + i * d - 0.5, A0 + i * d + 0.5, AV - 0.6, AV + 0.5, FL, 7.2); s.box(A0, A1, 9.8, AV + 0.3, 6.3, 7.2); return; }
  k.box('stone', A0 - 0.2, A1 + 0.2, 0, FL, 11.9, 13.1, 0xa9a195, 'b'); k.hpoly('stone', rect(A0, A1, 9.8, 12) as UV[], [], FL + 0.005, 0xa08c7f);
  for (let i = 0; i <= 3; i++) {
    const c = A0 + i * d, a = Math.max(A0, c - d * 0.17), b = Math.min(A1, c + d * 0.17);
    k.box('stone', a, b, FL, 4.95, AV - 0.5, AV, WALL, 'bt');
    if (k.detail === 2) continue;
    k.box('stone', a - 0.05, b + 0.05, 4.8, 4.98, AV - 0.55, AV + 0.06, PALE, '');
    const u = Math.min(A1 - 0.3, Math.max(A0 + 0.3, c)), v = AV + 0.42; // column, its block of entablature, carved bracket
    k.box('stone', u - 0.3, u + 0.3, FL, 2.95, v - 0.3, v + 0.3, PALE, 'b'); k.column('stone', u, v, 3.0, 5.95, 0.21, 0.18, PALE, k.detail ? 8 : 14); k.lathe('stone', u, 5.9, v, [[0.18, 0], [0.2, 0.1], [0.3, 0.26], [0.3, 0.34]], PALE, k.detail ? 6 : 10);
    k.box('stone', u - 0.3, u + 0.3, 6.24, 6.95, AV - 0.1, v + 0.3, PALE, ''); k.box('stone', u - 0.38, u + 0.38, 6.95, 7.2, AV - 0.1, v + 0.42, PALE, ''); k.box('stone', u - 0.26, u + 0.26, 7.2, 8.05, v - 0.35, v + 0.2, PALE, 'b');
  }
  if (k.detail < 2) { scallops(k, w, 0, L, 4.95, () => 6.3, 3, 0, WALL); scallops(k, { p0: [A1, AV - 0.5], dir: DIR.N }, 0, L, 4.95, () => 6.3, 3, 0, WALL); } else k.box('stone', A0, A1, 5.4, 6.3, AV - 0.5, AV, WALL, '');
  if (k.detail === 0) for (let i = 0; i < 3; i++) for (let j = 0; j < 8; j++) { const c = A0 + (i + 0.5) * d, r = d * 0.33, a = (Math.PI * j) / 8, b = (Math.PI * (j + 1)) / 8, q = (t: number, v: number): V3 => [c + Math.cos(t) * r, 4.95 + Math.sin(t) * r, v]; k.poly('stone', [q(a, AV), q(a, AV - 0.5), q(b, AV - 0.5), q(b, AV)], PALE, 0.85); }
  k.box('stone', A0, A1, 6.3, 6.95, AV - 0.5, AV + 0.08, PALE, 'b'); k.box('stone', A0, A1, 6.95, 7.2, 9.8, AV + 0.35, PALE, ''); k.hpoly('stone', rect(A0, A1, 9.8, AV) as UV[], [], 6.94, 0xa8a294, true);
  balusters(k, [[A0, 7.2, AV + 0.1], [A1, 7.2, AV + 0.1]], PALE);
  // wall behind: door and two windows below, three arched windows above
  const b: WallRef = { p0: [A0, 9.8], dir: DIR.S }, pos = [0, 1, 2].map((i) => (i + 0.5) * d);
  k.wall(b, L, FL, 11.9, [{ s0: pos[1] - 0.75, s1: pos[1] + 0.75, y0: FL, y1: 5.2, fill: 'door', doorColor: DOOR, depth: 0.25 }, { s0: pos[0] - 0.6, s1: pos[0] + 0.6, y0: 3.2, y1: 5.7, panes: [1, 2], depth: 0.25 }, { s0: pos[2] - 0.6, s1: pos[2] + 0.6, y0: 3.2, y1: 5.7, panes: [1, 2], depth: 0.25 }, ...pos.map((x) => ({ s0: x - 0.6, s1: x + 0.6, y0: 7.3, y1: 9.6, panes: [1, 1] as [number, number], arch: true, depth: 0.25 }))], { color: WALL, frameColor: SASH, blinds: 0.3 });
  k.wbox('stone', b, 0, L, 11.5, 11.85, 0, 0.4, DARK, 'kt'); k.wbox('stone', b, 0, L, 11.85, E - 0.02, 0, 0.86, PALE, 'k');
  if (k.detail === 0) for (const x of pos) k.wbox('stone', b, x - 0.9, x + 0.9, 8.85, 8.98, 0, 0.08, PALE, 'k');
}

/** Low round room on the garden side with its flat roof, and the balcony over its middle. */
function garden(k: HallKit, s?: Solids): void {
  const n = 10, R = (f: number): UV[] => Array.from({ length: n + 1 }, (_, i) => { const a = (Math.PI * i) / n; return [10.4 + Math.sin(a) * 5.3 * f, 0.1 + Math.cos(a) * 6.5 * f]; });
  if (s) { s.prism(R(1), -0.5, 5.5); return; }
  edges(R(1)).slice(0, n).forEach((e, i) => { k.wall(e.w, e.len, 0, 5.2, i && i < n - 1 ? [{ s0: 0.2, s1: e.len - 0.2, y0: 2.5, y1: 4.7, panes: [2, 3], depth: 0.15 }] : [], { color: PALE, frameColor: SASH, blinds: 0.2 }); k.wbox('stone', e.w, -0.06, e.len + 0.06, 5.2, 5.5, 0, 0.2, PALE, 'k'); });
  k.hpoly('stone', R(1.03), [], 5.51, 0xb29f93);
  k.box('stone', 10.4, 12.8, 5.5, 7.2, -1.2, 2.1, WALL, 'b'); balusters(k, [[10.5, 7.2, 2.0], [12.7, 7.2, 2.0], [12.7, 7.2, -1.1], [10.5, 7.2, -1.1]], PALE);
}

/** Dial of clipped box on the lawn with the hours in grey santolina and white hands. */
const CLOCK: UV = [-24.6, 21.8];
function clock(k: HallKit, g: Ground): void {
  if (k.detail === 2) return;
  const n = k.detail ? 14 : 26, r = 3.2, H = (u: number, v: number): number => g(CLOCK[0] + u, CLOCK[1] + v);
  for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI, b = ((i + 1) / n) * 2 * Math.PI, q = (t: number, rr: number, h: number): V3 => [CLOCK[0] + Math.cos(t) * rr, H(Math.cos(t) * r, Math.sin(t) * r) + h, CLOCK[1] + Math.sin(t) * rr]; k.upPoly('stone', [q(a, r, 0.62), q(b, r, 0.62), q(b, r - 0.7, 0.62), q(a, r - 0.7, 0.62)], HEDGE); k.quad('stone', q(b, r + 0.08, -0.3), q(a, r + 0.08, -0.3), q(a, r, 0.62), q(b, r, 0.62), HEDGE, 0.82); k.quad('stone', q(a, r - 0.78, -0.1), q(b, r - 0.78, -0.1), q(b, r - 0.7, 0.62), q(a, r - 0.7, 0.62), HEDGE, 0.7); k.upPoly('stone', [q(a, r - 0.7, 0.06), q(b, r - 0.7, 0.06), q(b, 0.01, 0.06), q(a, 0.01, 0.06)], 0x7b6459); }
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * Math.PI; shrubs(k, [CLOCK[0] + Math.cos(a) * 1.6, CLOCK[1] + Math.sin(a) * 1.6], [CLOCK[0] + Math.cos(a) * 2.1, CLOCK[1] + Math.sin(a) * 2.15], H(Math.cos(a) * 1.8, Math.sin(a) * 1.8), H(Math.cos(a) * 1.8, Math.sin(a) * 1.8), 0.3, 0x93a095); }
  const y = H(0, 0); k.lathe('stone', CLOCK[0], y, CLOCK[1], [[0.5, 0], [0.5, 0.18], [0.2, 0.2], [0.13, 0.84], [0.001, 0.86]], 0xcfccc3, 12);
  for (const [a, l] of [[0.35, 2.0], [2.3, 1.35]]) { const q = (t: number, o: number): V3 => [CLOCK[0] + Math.cos(a) * t - Math.sin(a) * o, y + 0.86, CLOCK[1] + Math.sin(a) * t + Math.cos(a) * o]; k.upPoly('stone', [q(-0.5, 0.06), q(0, 0.18), q(l, 0.03), q(l, -0.03), q(0, -0.18), q(-0.5, -0.06)], 0xd6d0bd); }
}

function make(k: HallKit, g: Ground): void {
  side(k, 0, g, [3.2], [3.2], [true, true]); side(k, 1, g, [], [], [false, false]); side(k, 3, g, [], [], [false, false]); side(k, 4, g, [3.1], [3.1], [true, true]);
  side(k, 5, g, [3.2, 20.6], [3.2, 6.6, 10.0, 13.4, 17.0, 20.6], [true, true]); side(k, 6, g, [2.4, 5.3, 8.2], [2.4, 5.3, 8.2], [true, true]);
  side(k, 7, g, [2.4, 6.4], [2.4, 6.4], [false, false]); side(k, 8, g, [2.4, 5.4, 8.2], [2.4, 5.4, 8.2], [false, true]); side(k, 9, g, [2.35, 12.1], [2.35, 5.5, 8.75, 12.1], [true, true]);
  bay(k); porch(k, g); garden(k); clock(k, g);
  const faces = envelope(ROOF).map((f) => (f.plane.a === 0 && f.plane.b === 0 ? { ...f, color: TOP } : f));
  layRoof(k, ROOF, faces, { color: TILE, lay: 'seam', pitch: 0.4, fascia: 0, mat: 'tile' });
  for (const [a, b, c, d, h] of [[-0.3, 4.3, 1.8, 5.1, 14.9], [5.6, 8.0, 1.6, 5.1, 14.9]]) { k.box('stone', a, b, 13.9, h - 0.15, c, d, TOP, 'b'); k.upPoly('stone', [[a, h - 0.14, c], [b, h - 0.14, c], [b, h, (c + d) / 2], [a, h, (c + d) / 2]], 0x7f9c93); k.upPoly('stone', [[a, h, (c + d) / 2], [b, h, (c + d) / 2], [b, h - 0.14, d], [a, h - 0.14, d]], 0x7f9c93); }
  k.box('stone', 5.1, 7.6, 14.0, 14.8, -8.2, -2.6, 0xa9aaa8, 'b');
  for (const [u, v, a, b, h] of [[-9.5, 8.1, 0.5, 0.6, 15.9], [-3.8, 4.0, 0.7, 1.0, 15.4], [9.7, 7.6, 0.5, 0.6, 15.6]]) { k.box('stone', u - a, u + a, 12.4, h, v - b, v + b, WALL, 'b'); if (k.detail < 2) { k.box('stone', u - a - 0.14, u + a + 0.14, h - 0.45, h - 0.28, v - b - 0.14, v + b + 0.14, PALE, ''); k.box('stone', u - a - 0.1, u + a + 0.1, h - 0.08, h, v - b - 0.1, v + b + 0.1, PALE, ''); } }
  if (k.detail < 2) { // dark columns of cypress by the wings, lamps at the steps
    for (const [u, v, h] of [[-11.2, 11.2, 4.6], [-9.0, 12.7, 2.9], [8.9, 12.7, 2.9]]) k.lathe('stone', u, g(u, v) - 0.1, v, [[0.18, 0], [0.5, h * 0.2], [0.46, h * 0.55], [0.2, h * 0.9], [0.001, h]], 0x3f5638, 8);
    for (const q of [-1, 1]) { tube(k, [AM + q * 4.6, g(AM, 16) - 0.1, 15.6], [AM + q * 4.6, g(AM, 16) + 2.5, 15.6], 0.06, 6, 0x2f3331); k.alwaysLit = true; k.lathe('frame', AM + q * 4.6, g(AM, 16) + 2.5, 15.6, [[0.08, 0], [0.24, 0.16], [0.24, 0.32], [0.001, 0.46]], 0xf2ecd8, 8); k.alwaysLit = false; }
  }
}

const hall: Landmark = {
  id: 'university-house',
  name: 'University House',
  replaces: ['w24025039'],
  views: [
    { name: 'University House over the planted clock', pos: at(-34, 0.6, 31), target: at(-6, 7, 5) },
    { name: 'University House, the south porch', pos: at(0.5, 2.4, 25), target: at(0.1, 6.5, 10) },
  ],
  clearTrees: [{ x: F.x(0, 15), z: F.z(0, 15), r: 4 }, { x: F.x(...CLOCK), z: F.z(...CLOCK), r: 3.6 }, { x: F.x(-13, 4), z: F.z(-13, 4), r: 2 }],
  clearProps: [{ x: F.x(0, 15), z: F.z(0, 15), r: 5 }, { x: F.x(...CLOCK), z: F.z(...CLOCK), r: 3.6 }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('university-house', F, 24, hallMaterials(ctx), (k) => make(k, g), 60, 170);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F, 1);
    roofSolids(s, walk, ROOF, envelope(ROOF), 11.8, 0.2);
    for (const r of [rect(-10.4, 10.4, -2.7, 9.8), rect(-0.2, 10.4, -11.8, 0), rect(-10.4, -4, 0, 12), rect(4.2, 10.4, 0, 12)]) s.prism(r as UV[], -0.5, 12);
    bay(s.k, s); porch(s.k, g, s); garden(s.k, s); s.post(CLOCK[0], CLOCK[1], 3.2, -2.5, g(...CLOCK) + 0.6);
    for (const q of [-1, 1]) ctx.addLamp(F.x(AM + q * 4.6, 15.6), BASE + g(AM, 16) + 2.7, F.z(AM + q * 4.6, 15.6), { intensity: 0.7 });
    ctx.addLamp(F.x(AM, 11), BASE + 5.9, F.z(AM, 11), { intensity: 0.6 });
    s.walk(walk, 'university-house-walkable');
    return lod as THREE.Object3D;
  },
};

export default hall;
