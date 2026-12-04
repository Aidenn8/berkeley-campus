/**
 * C. V. Starr East Asian Library (2008, Tod Williams Billie Tsien): white granite under a low tiled roof, with cast bronze
 * screens in a bar lattice over cracked ice, slots of windows, and on the east a stone bridge from the hill to the door,
 * beside a tower of dark granite with the stairs down to the court.
 *
 * Sources, all looked at:
 * - Plans of all four levels, section and photographs (east front, night view of the Glade front, bridge) on the
 *   architects' page, https://twbta.com/work/academic/c-v-starr-east-asian-library/. The plans' scale bars are 27 % off:
 *   plans and section were scaled to the lidar.
 * - Wikimedia Commons, "C. V. Starr East Asian Library exterior 1" to "6" and "stairs 1" (2010), "9418 Starr East" (from the
 *   Campanile, 2016), "University of California, Berkeley East Asian Library" (Glade front, straight on), "Chang-Lin Tien
 *   Center for East Asian Studies" (2023); Flickr "brand new building - ucb campus" (the screen close up).
 * - Screens on three sides, cast in China: https://newsarchive.berkeley.edu/news/berkeleyan/2007/10/24_library.shtml;
 *   70 ft of windows facing Observatory Hill on the north: Architectural Record, article 8139.
 * - Levels and places over the base 85.73 m: USGS lidar 2021 (court 4.35, bridge 8.8, stair platform 8.0, canopy 12.0,
 *   cornice 18.9, ridge 24.0). The map's outline lies 1.6 m too far south.
 * The west front and the north windows' exact bars follow the plans only: no photograph of them was found.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { dormerSlope } from '../halls/classic';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, hash, lettering, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';
import { curtain, edges, sheet } from '../north/flat';
import { flight, joints, parapet, tint } from '../north/parts';
import { guard, shift, tube } from '../newer/parts';
import { leaves } from '../town/parts';

const BASE = 85.73;
const F = new Frame(-222.2, -162.37, (-16.605 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const U0 = -28.93, U1 = 29.67, V0 = -15.1, V1 = 12.0; // wall faces
const L2 = 4.35, L3 = 8.8, TOP = 18.4, EAVE = 18.9, LOW = 8.55;
const WHITE = 0xdedcd8, CONC = 0xb0aba1, DARK = 0x7b7878, PYLON = 0x47464a, BRONZE = 0x6d5837, GLINT = 0x8a6f42, DEEP = 0x2f2a25, EDGE = 0x3b2d27, TILE = 0xa2705c, GOLD = 0x94753f, STEEL = 0x9ba0a1, PAVE = 0x9a9892, STEP = 0xaba49a;

/** Wall of granite slabs, 1.22 by 2.45 m, hung down from the cornice. */
function slabs(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, ops: HallOpening[]): void {
  const p = shift(w, s0), at0 = ops.map((o) => ({ ...o, s0: o.s0 - s0, s1: o.s1 - s0 }));
  k.wall(p, s1 - s0, y0, TOP, at0, { color: WHITE, depth: 0.22, frameColor: EDGE, litFraction: 0.4, groundShade: 0.96 });
  if (k.detail > 0) return;
  joints(k, p, 0, s1 - s0, y0, TOP, at0, { pitch: 1.22, dir: 'v', dark: 0.62, w: 0.022 }, WHITE);
  const n = Math.round((TOP - y0) / 2.45);
  joints(k, p, 0, s1 - s0, TOP - n * 2.45, TOP, at0, { pitch: 2.45, dark: 0.62, w: 0.022 }, WHITE);
}

/** Segments of a cracked-ice pattern: the rectangle is split by slanting cuts until the pieces are small. */
function ice(w: number, h: number, seed: number, small: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const split = (p: [number, number][], d: number): void => {
    let area = 0;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) area += p[j][0] * p[i][1] - p[i][0] * p[j][1];
    if (Math.abs(area) / 2 < small || d > 7) return;
    let cx = 0, cy = 0, x0 = 9, x1 = 0, y0 = 9, y1 = 0;
    for (const [x, y] of p) { cx += x / p.length; cy += y / p.length; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const r = hash(cx, cy, seed), a = (x1 - x0 > y1 - y0 ? Math.PI / 2 : 0) + (r - 0.5) * 1.5 + (d < 2 ? 0 : 0.35 * (r > 0.5 ? 1 : -1)), nx = -Math.sin(a), ny = Math.cos(a), o = nx * cx + ny * cy + (hash(cy, seed) - 0.5) * 0.14;
    const A: [number, number][] = [], B: [number, number][] = [], cut: [number, number][] = [];
    for (let i = 0; i < p.length; i++) {
      const q = p[i], s = p[(i + 1) % p.length], e = nx * q[0] + ny * q[1] - o, f = nx * s[0] + ny * s[1] - o;
      (e >= 0 ? A : B).push(q);
      if (e >= 0 !== f >= 0) { const t = e / (e - f), m: [number, number] = [q[0] + (s[0] - q[0]) * t, q[1] + (s[1] - q[1]) * t]; A.push(m); B.push(m); cut.push(m); }
    }
    if (cut.length !== 2) return;
    out.push([...cut[0], ...cut[1]]);
    split(A, d + 1); split(B, d + 1);
  };
  split([[0, 0], [w, 0], [w, h], [0, h]], 0);
  return out;
}

/** Bronze screen of n castings standing `out` in front of a wall: a lattice of bars, cracked ice below `mid` (if given). */
function screen(k: HallKit, w: WallRef, s0: number, s1: number, n: number, y0: number, y1: number, out: number, mid?: number): void {
  const p = (s1 - s0) / n, [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz * out, nz = dx * out, P = (s: number, y: number): V3 => [px + dx * s + nx, y, pz + dz * s + nz];
  const bar = (a: number, b: number, c: number, d: number, t: number, col: number): void => { const L = Math.hypot(c - a, d - b) || 1, ox = (-(d - b) / L) * t, oy = ((c - a) / L) * t; k.quad('metal', P(a - ox, b - oy), P(c - ox, d - oy), P(c + ox, d + oy), P(a + ox, b + oy), col); };
  // ends, top and foot of the frame close the gap to the wall
  k.wbox('metal', w, s0 - 0.07, s1 + 0.07, y0 - 0.14, y0, 0, out + 0.04, DEEP, 'k');
  for (const s of [s0, s1]) k.wbox('metal', w, s - 0.05, s + 0.05, y0, y1, 0, out + 0.03, EDGE, 'kbt');
  if (k.detail === 2) { // seen from across the Glade: one brown net, a little darker where the bars are fewer
    k.panel('metal', w, s0, s1, y0, y1, out, 0x57462e);
    if (mid) k.panel('metal', w, s0, s1, mid, mid + 0.14, out + 0.02, BRONZE);
    return;
  }
  const near = k.detail === 0, lo = mid ?? y0;
  for (const y of mid ? [y0 + 0.05, mid, y1 - 0.05] : [y0 + 0.05, y1 - 0.05]) k.wbox('metal', w, s0, s1, y - 0.05, y + 0.05, out - 0.08, out + 0.02, BRONZE, near ? 'k' : 'kbt');
  for (let i = 0; i < n; i++) {
    const a = s0 + i * p, q = p / 6;
    k.wbox('metal', w, a - 0.05, a + 0.05, y0, y1, out - 0.1, out + 0.03, BRONZE, 'kbt');
    for (let j = 1; j < 6; j += near ? 1 : 2) { if (near) k.wbox('metal', w, a + j * q - 0.02, a + j * q + 0.02, lo, y1, out - 0.07, out, BRONZE, 'kbt'); else bar(a + j * q, lo, a + j * q, y1, 0.045, 0x5f4d31); }
    for (let j = 0; j < 6; j++) for (let y = y1 - 0.25 - 0.4 * hash(i, j, 1), r = 0; y > lo + 0.2; r++) {
      if (near || (r + j) % 3 === 0) bar(a + j * q, y, a + (near ? j + 1 : Math.min(6, j + 2)) * q, y, near ? 0.026 : 0.045, r % 2 ? BRONZE : GLINT);
      const g = hash(i, j, r);
      y -= g < 0.22 ? 0.14 : 0.34 + 0.42 * g;
    }
    if (!mid) continue;
    for (let j = 1; j < 6; j += near ? 1 : 2) bar(a + j * q, mid - 0.62, a + j * q, mid, near ? 0.02 : 0.04, BRONZE);
    for (const [x, y, u, v] of ice(p, mid - 0.45 - y0, i % 5, near ? 0.085 : 0.4)) bar(a + x, y0 + y, a + u, y0 + v, near ? 0.026 : 0.05, hash(x, y) < 0.5 ? BRONZE : GLINT);
  }
}

const SA = -17.6 - U0, SB = 17.9 - U0; // the Glade screen along the south wall
const S = (u: number): number => u - U0;
const slot = (u: number, y0: number, y1: number, w = 0.17): HallOpening => ({ s0: S(u) - w / 2, s1: S(u) + w / 2, y0, y1, depth: 0.28, fill: w > 0.3 ? 'window' : 'blind' });

function south(k: HallKit): void {
  const w: WallRef = { p0: [U0, V1], dir: DIR.S };
  slabs(k, w, 0, SA, LOW, [-26.9, -24.5, -22.1, -19.8].map((u) => slot(u, LOW + 0.1, 13.5)));
  slabs(k, w, SB, U1 - U0, 3.4, [slot(20.1, 6.6, 13.5), slot(22.3, 6.6, 13.5), slot(25.75, 8.4, 16.2, 0.62), slot(27.4, 6.6, 13.5)]);
  // dark paint in the thin slots
  if (k.detail < 2) for (const u of [-26.9, -24.5, -22.1, -19.8, 20.1, 22.3, 27.4]) k.panel('metal', w, S(u) - 0.085, S(u) + 0.085, u < 0 ? LOW + 0.1 : 6.6, 13.5, -0.27, 0x34302d);
  // behind the screen: dark wall with the windows of both reading floors
  k.wall(shift(w, SA), SB - SA, LOW, TOP, [], { color: DEEP, groundShade: 1 });
  const on = k.alwaysLit;
  k.alwaysLit = 'mixed';
  for (const [y0, y1] of [[9.0, 12.3], [13.9, 16.4]]) for (const [a, b] of [[-17.5, -9.1], [-1.5, 17.8]]) {
    const n = Math.round((b - a) / (k.detail === 2 ? 5 : 1.68));
    for (let i = 0; i < n; i++) k.panel('glass', w, S(a + ((b - a) * i) / n) + 0.05, S(a + ((b - a) * (i + 1)) / n) - 0.05, y0, y1, 0.03, 0xffffff);
  }
  k.alwaysLit = on;
  screen(k, w, SA, SB, 21, 8.7, 18.62, 0.62, 13.3);
  if (k.detail < 2) for (let i = 3; i < 21; i += 3) { const s = SA + ((SB - SA) * i) / 21; k.wbox('metal', w, s - 0.04, s + 0.04, 12.2, 16.5, 0.64, 0.98, GOLD, 'k'); }
  // the tall blade beside the window
  k.wbox('metal', w, S(25.36) - 0.05, S(25.36) + 0.05, 8.4, 16.3, 0, 0.75, 0x4a3f30, 'k');
  // concrete foot with the deep windows of the lower floor
  const ops: HallOpening[] = [-26.9, -24.4, -21.9, -19.4, -16.9, -14.4, -11.9].map((u) => ({ s0: S(u) - 0.62, s1: S(u) + 0.62, y0: 0.75, y1: 4.1, depth: 0.4, panes: [1, 1] as [number, number] }));
  k.wall(w, SB, -3, LOW, ops, { color: CONC, depth: 0.4, frameColor: 0x2c2624, litFraction: 0.5, groundShade: 0.88 });
  joints(k, w, 0, SB, -0.9, LOW, ops, { pitch: 2.36, dark: 0.82, w: 0.02 }, CONC);
  joints(k, w, 0, SB, -0.9, LOW, ops, { pitch: 4.88, dir: 'v', dark: 0.82, w: 0.02 }, CONC);
  for (const o of ops) k.panel('stone', w, o.s0, o.s1, 3.0, 4.1, k.detail === 2 ? 0.02 : -0.36, 0x7c2f27); // red panel over each
  // dark granite wainscot with its bench
  k.wbox('stone', w, S(14.2), S(28.3), 3.4, 6.45, 0, 0.32, DARK, 'k');
  if (k.detail === 0) { joints(k, shift(w, S(14.2), 0.32), 0, 14.1, 4.3, 6.45, [], { pitch: 1.08, dir: 'h', dark: 0.7, w: 0.02, block: 1.7 }, DARK); k.wbox('stone', w, S(19), S(28), 4.6, 4.8, 0.32, 0.78, PYLON, 'k'); }
}

function east(k: HallKit): void {
  const w: WallRef = { p0: [U1, V1], dir: DIR.E }, s = (v: number): number => V1 - v;
  const hole = (a: number, b: number, y0: number, y1: number): HallOpening => ({ s0: s(a), s1: s(b), y0, y1, fill: 'none', depth: 0.02 });
  const ops = [hole(6.75, -6.6, L3, 12.05), hole(3.2, -6.6, L2 + 0.05, 7.85), { s0: s(-13.7), s1: s(-14.7), y0: L2 + 0.02, y1: L2 + 2.2, fill: 'door' as const, doorColor: 0x77797a, depth: 0.12 }];
  slabs(k, w, 0, V1 - V0, 3.2, k.detail === 2 ? [] : ops);
  // bronze and glass under the canopy, the same again in the court below
  const bronze = (a: number, b: number, y0: number, y1: number, out: number, c = GOLD): void => k.panel('metal', w, s(a), s(b), y0, y1, out, c);
  for (const [a, y0, y1] of [[6.75, L3, 12.05], [3.2, L2 + 0.05, 7.85]] as const) {
    bronze(a, 3.2, y0, y1, 0.012, 0x8a6c3a); bronze(-2.95, -6.6, y0, y1, 0.012);
    k.panel('stone', w, s(3.2), s(-2.95), y0, y1, 0.012, 0x3a2c1f);
    k.alwaysLit = true;
    const n = k.detail === 2 ? 1 : 4, q = 6.15 / n;
    for (let i = 0; i < n; i++) k.panel('glass', w, s(3.2) + i * q + 0.05, s(3.2) + (i + 1) * q - 0.05, y0 + 0.08, y1 - 0.08, 0.03, 0xffffff, 1, { s0: 8, y0 });
    if (y0 === L3 && k.detail < 2) for (let i = 0; i < 3; i++) k.panel('glass', w, s(6.0) + i * 0.82 + 0.1, s(6.0) + i * 0.82 + 0.72, L3 + 0.1, L3 + 2.35, 0.03, 0xffffff, 1, { s0: 5, y0 });
    k.alwaysLit = false;
    if (k.detail > 0) continue;
    k.wbox('metal', w, s(3.2), s(-2.95), y0 + 2.4, y0 + 2.48, 0.03, 0.09, 0x3a2c1f, 'k');
    for (const v of [-3.55, -4.65, -5.6]) k.panel('metal', w, s(v) - 0.015, s(v) + 0.015, y0, y1, 0.02, 0x4c3a20);
    k.panel('metal', w, s(-3.6), s(-4.6), y0 + 0.02, y0 + 2.35, 0.018, 0xa68747);
    if (y0 === L3) for (let i = 0; i <= 3; i++) k.wbox('metal', w, s(6.0) + i * 0.82 + 0.01, s(6.0) + i * 0.82 + 0.1, L3, L3 + 2.45, 0.02, 0.08, 0x6d5329, 'k');
  }
  k.panel('metal', w, s(3.48), s(-6.67), 12.3, 18.5, 0.02, DEEP);
  k.alwaysLit = 'mixed';
  for (const [a, b] of [[2.2, 0.3], [0.2, -1.6], [-1.7, -3.5]]) k.panel('glass', w, s(a), s(b), 13.6, 16.6, 0.04, 0xffffff);
  k.alwaysLit = false;
  screen(k, w, s(3.48), s(-6.67), 6, 12.35, 18.6, 0.42);
  // canopy of pale glass on thin ribs, held out from the wall
  sheet(k, [[U1 + 0.1, 12.02, -10.3], [U1 + 2.75, 12.16, -10.3], [U1 + 2.75, 12.16, 7.0], [U1 + 0.1, 12.02, 7.0]], 0xbcd8d0, 0.05, 1.02);
  k.box('metal', U1, U1 + 0.12, 11.95, 12.15, -10.3, 7.0, 0x5a5f5e);
  if (k.detail < 2) for (let v = -9.5; v < 7; v += 1.94) k.box('metal', U1 + 0.1, U1 + 2.6, 11.86, 11.97, v - 0.05, v + 0.05, 0x4b4f50, '');
  // the bent bronze post in front of the corner slab
  if (k.detail < 2) { tube(k, [U1 + 0.85, 11.0, 9.5], [U1 + 0.85, 16.4, 9.5], 0.15, k.detail ? 5 : 8, 0x4f4334); for (const y of [11.35, 12.25, 13.5, 14.4, 15.9]) k.box('metal', U1, U1 + 0.85, y - 0.05, y + 0.05, 9.45, 9.55, 0x4f4334, ''); }
  lettering(k, w, s(8.6), 9.85, 'C.V. STARR EAST ASIAN LIBRARY', 0.2, 0x57534f, 0.025, 0.15, 45);
  lettering(k, w, s(-10.45), 9.85, 'CHANG-LIN TIEN CENTER FOR EAST ASIAN STUDIES', 0.19, 0x57534f, 0.025, 0.16, 45);
}

function westAndNorth(k: HallKit): void {
  const w: WallRef = { p0: [U0, V0], dir: DIR.W }, n: WallRef = { p0: [U1, V0], dir: DIR.N }, sw = (v: number): number => v - V0, sn = (u: number): number => U1 - u;
  const win = (a: number, b: number, y0: number, y1: number, panes: [number, number]): HallOpening => ({ s0: Math.min(a, b), s1: Math.max(a, b), y0, y1, panes, depth: 0.25 });
  k.wall(w, V1 - V0, -3, LOW, [], { color: CONC, groundShade: 0.88 });
  joints(k, w, 0, V1 - V0, 3.8, LOW, [], { pitch: 2.36, dark: 0.82, w: 0.02 }, CONC);
  slabs(k, w, 0, V1 - V0, LOW, [win(sw(-6.5), sw(-3.1), 9.6, 12.4, [3, 1])]);
  k.panel('metal', w, sw(-1.1), sw(3.4), 8.7, 18.4, 0.02, DEEP);
  k.alwaysLit = 'mixed';
  for (const y of [9.0, 13.9]) for (let i = 0; i < 3; i++) k.panel('glass', w, sw(-1.0) + i * 1.5, sw(-1.0) + i * 1.5 + 1.35, y, y + 2.9, 0.04, 0xffffff);
  k.alwaysLit = false;
  screen(k, w, sw(-1.1), sw(3.4), 3, 8.7, 18.55, 0.55, 13.3);
  // north: a row of windows on the court, 70 ft of glass on each reading floor
  const low = [6.3, 9.36, 12.42, 15.48, 18.54, 21.6, 24.66].map((u) => win(sn(u + 0.6), sn(u - 0.6), 5.2, 7.9, [1, 2]));
  k.wall(n, U1 - U0, -3, LOW, low, { color: CONC, depth: 0.35, frameColor: 0x2c2624, litFraction: 0.5, groundShade: 0.9 });
  joints(k, n, 0, U1 - U0, 3.8, LOW, low, { pitch: 2.36, dark: 0.82, w: 0.02 }, CONC);
  const gap = (y0: number, y1: number): HallOpening => ({ s0: sn(26.1), s1: sn(4.8), y0, y1, fill: 'none', depth: 0.02 });
  slabs(k, n, 0, U1 - U0, LOW, [gap(9.3, 12.6), gap(14.5, 17.5), win(sn(-1.7), sn(0.05), 9.6, 12.4, [1, 1]), win(sn(-11.6), sn(-10.3), 9.6, 12.4, [1, 1]), win(sn(-19.9), sn(-12.9), 9.6, 12.4, [4, 1]), win(sn(-24.5), sn(-23.2), 9.6, 12.4, [1, 1]), win(sn(-6), sn(-2), 14.9, 17.2, [2, 1])]);
  k.alwaysLit = 'mixed';
  for (const [y0, y1] of [[9.3, 12.6], [14.5, 17.5]]) curtain(k, shift(n, sn(26.1), 0.03), 0, 21.3, y0, y1, 1.52, 4, EDGE, { depth: 0.02 });
  k.alwaysLit = false;
}

const EV = 0.58, EU = 0.45; // cornice beyond the walls
const R = { u0: -27.1, u1: 27.8, v0: -13.85, v1: 10.85, y: 18.84, sl: 0.425 };

function roof(k: HallKit): void {
  const a = U0 - EU, b = U1 + EU, c = V0 - EV, d = V1 + EV;
  k.box('metal', a, b, EAVE - 0.24, EAVE, c, d, EDGE, '');
  // soffit rising outwards from the head of the wall
  const lo = EAVE - 0.24, q = (u: number, v: number): V3 => [u, lo, v], p = (u: number, v: number): V3 => [u, TOP, v], SOFF = 0x5b3429;
  for (const f of [[p(U0, V1), p(U1, V1), q(b, d), q(a, d)], [p(U1, V0), p(U0, V0), q(a, c), q(b, c)], [p(U1, V1), p(U1, V0), q(b, c), q(b, d)], [p(U0, V0), p(U0, V1), q(a, d), q(a, c)]] as V3[][]) k.poly('metal', f, SOFF, 0.8);
  const W = R.u1 - R.u0, D = R.v1 - R.v0, run = D / 2, was = k.alwaysLit, o = { sA: 1, sB: 1, run: 1.75, tile: TILE, cheek: 0x4b4039, frame: 0x3b3633 };
  k.alwaysLit = 'never'; // louvres, not windows, at the back of the sunk hatches
  dormerSlope(k, [R.u0, R.v1], DIR.S, W, R.y, R.sl, run, [-2.4 - R.u0], { ...o, half: 2.9 });
  dormerSlope(k, [R.u1, R.v0], DIR.N, W, R.y, R.sl, run, [R.u1 + 3.2], { ...o, half: 2.9 });
  dormerSlope(k, [R.u1, R.v1], DIR.E, D, R.y, R.sl, run, [R.v1 + 1.6], { ...o, half: 2.9 });
  dormerSlope(k, [R.u0, R.v0], DIR.W, D, R.y, R.sl, run, [], o);
  k.alwaysLit = was;
  const ry = R.y + run * R.sl, rv = (R.v0 + R.v1) / 2, r0 = R.u0 + run, r1 = R.u1 - run;
  for (const [s, u] of [[R.u0, r0], [R.u1, r1]]) for (const v of [R.v0, R.v1]) k.cap([s, R.y + 0.06, v], [u, ry + 0.06, rv], tint(TILE, 1.05));
  k.box('metal', r0 - 0.1, r1 + 0.1, ry - 0.2, ry + 0.42, rv - 0.2, rv + 0.2, 0x4d3a33);
  // four long skylights on the northern slope
  const Y = (v: number, up: number): number => R.y + (v - R.v0) * R.sl + up;
  for (const [x, y] of [[-12.4, -7.9], [-7.5, -1.1], [-0.6, 5.4], [5.9, 13.6]]) {
    k.upPoly('metal', [[x - 0.12, Y(-6.6, 0.16), -6.6], [y + 0.12, Y(-6.6, 0.16), -6.6], [y + 0.12, Y(-2.4, 0.16), -2.4], [x - 0.12, Y(-2.4, 0.16), -2.4]], 0x59605e);
    const n = k.detail === 0 ? Math.round((y - x) / 1.1) : 1, p = (y - x) / n;
    for (let i = 0; i < n; i++) k.upPoly('frame', [[x + i * p + 0.04, Y(-6.5, 0.2), -6.5], [x + (i + 1) * p - 0.04, Y(-6.5, 0.2), -6.5], [x + (i + 1) * p - 0.04, Y(-2.5, 0.2), -2.5], [x + i * p + 0.04, Y(-2.5, 0.2), -2.5]], 0xb9d2cd);
    k.quad('metal', [y + 0.12, Y(-6.6, -0.05), -6.6], [x - 0.12, Y(-6.6, -0.05), -6.6], [x - 0.12, Y(-6.6, 0.16), -6.6], [y + 0.12, Y(-6.6, 0.16), -6.6], 0x59605e);
  }
}

// The bridge, the deck before the door, and the stair tower, in plan (outside on the right of travel).
const DECK: UV[] = [[U1, 6.9], [37.0, 6.9], [37.0, 3.3], [32.1, 2.6], [35.35, -20.3], [33.35, -20.65], [30.35, -6.5], [U1, -6.4]];
const APRON: UV[] = [[35.35, -20.3], [36.3, -22.2], [37.0, -25.6], [32.6, -25.6], [33.35, -20.65]];
const LAND = 8.0;

function bridge(k: HallKit, solids?: Solids): void {
  if (solids) { solids.prism(DECK, 7.95, L3); solids.prism(APRON, 4, L3); }
  else {
    k.hpoly('stone', APRON, [], L3, PAVE); for (const { w, len } of edges(APRON)) k.wbox('stone', w, 0, len, 4, L3 - 0.01, -0.1, 0, CONC, 'kbt');
    k.hpoly('stone', DECK, [], L3, PAVE); k.hpoly('stone', DECK, [], 7.95, 0x8f8a80, true);
    for (const { w, len } of edges(DECK).slice(0, 7)) k.wbox('stone', w, 0, len, 7.95, L3, -0.1, 0.0, 0x6f7473, 'kbt');
    if (k.detail === 0) for (let v = -19.8; v < 6.8; v += 0.9) { // courses of the paving
      const a = v < -6.4 ? 33.35 + ((v + 20.65) / 14.15) * -3 : U1, b = v < 2.6 ? 35.35 - ((v + 20.3) / 22.9) * 3.25 : 37;
      k.upPoly('stone', [[a, L3 + 0.004, v], [b, L3 + 0.004, v], [b, L3 + 0.004, v + 0.03], [a, L3 + 0.004, v + 0.03]], 0x7f7d78);
    }
  }
  // piers: one under the bridge, the tall one beside it; both stand on the court
  const box = (u: number, v: number, a: number, top: number): void => { if (solids) solids.box(u - a, u + a, v - a, v + a, 3.8, top); else k.box('stone', u - a, u + a, 3.8, top, v - a, v + a, PYLON); };
  box(32.15, -7.9, 0.5, 7.95); box(33.75, -7.55, 0.46, 13.7);
  if (!solids && k.detail === 0) for (const y of [6.6, 8.9, 11.3]) k.box('stone', 33.75 - 0.465, 33.75 + 0.465, y, y + 0.02, -7.55 - 0.465, -7.55 + 0.465, 0x39383b);
  // wall side: steel rail; hill side: wall of the hill itself
  if (solids) { parapet(k, [[33.35, -20.65], [30.35, -6.5]], [L3, L3], [9.85, 9.85], 0.08, 0, undefined, solids); parapet(k, [[35.35, -20.3], [32.15, 2.65], [37.0, 3.35]], [L3, L3, L3], [9.85, 9.85, 9.85], 0.08, 0, undefined, solids); }
  else { guard(k, [[33.35, L3, -20.65], [30.35, L3, -6.5]], STEEL, 1.05, 6, 1.6); guard(k, [[35.35, L3, -20.3], [32.15, L3, 2.65], [37.0, L3, 3.35]], STEEL, 1.07, 0, 2.3); }
}

function tower(k: HallKit, solids?: Solids): void {
  const wall = (pts: UV[], lo: number[], hi: number[], th = 0.3, c = DARK): void => parapet(k, pts, lo, hi, th, c, undefined, solids);
  // steps from the deck to the platform, the platform, and the long flight down to the court
  flight(k, [[35.2, 8.5], [36.95, 8.5]], [[35.2, 6.9], [36.95, 6.9]], LAND, L3, 5, PAVE, solids);
  flight(k, [[37.3, 0.9], [39.35, 0.9]], [[37.3, 6.65], [39.35, 6.65]], 4.85, LAND, 20, PAVE, solids);
  const P: UV[] = [[35.15, 13.3], [39.3, 13.3], [39.4, 6.65], [37.2, 6.65], [37.2, 8.5], [35.15, 8.5]];
  if (solids) { solids.prism([P[0], P[1], P[2], P[3], [37.2, 13.3]], 7.0, LAND); solids.box(35.15, 37.25, 8.5, 13.3, 7.0, LAND); }
  else { k.hpoly('stone', P, [], LAND, PAVE); k.hpoly('stone', [[35.0, 13.45], [39.45, 13.45], [39.55, 11], [35.0, 11]], [], 6.92, 0x8d887f, true); }
  // granite walls round them, stepped down along the flight; a slot in the inner one
  wall([[35.15, 8.5], [35.15, 13.3], [39.3, 13.3], [39.45, 7.0]], [6.92, 6.92, 6.92, 6.92], [9.05, 9.05, 9.05, 9.05]);
  wall([[39.45, 7.0], [39.5, 3.6]], [4.2, 4.2], [8.05, 8.05]); wall([[39.5, 3.6], [39.55, 0.9]], [4.2, 4.2], [6.4, 6.4]);
  wall([[37.1, 9.0], [37.1, 7.0]], [4.2, 4.2], [9.9, 9.9]); wall([[37.1, 7.0], [37.1, 6.3]], [4.2, 4.2], [5.2, 5.2]); wall([[37.1, 7.0], [37.1, 6.3]], [8.6, 8.6], [9.9, 9.9]); wall([[37.1, 6.3], [37.1, 1.8]], [4.2, 4.2], [9.9, 9.9]);
  if (solids) { solids.box(36.95, 39.5, 6.65, 11.0, 4, 7.2); return; }
  k.box('stone', 36.95, 39.55, 4.1, 7.0, 6.65, 11.0, DARK); k.box('stone', 36.8, 37.15, 4.1, 6.95, 3.7, 11.1, 0xa29b8f);
  if (k.detail > 0) return;
  const face: WallRef = { p0: [39.62, 13.3], dir: DIR.E }; // joints of the slabs on the side to the road
  for (let i = 0; i < 9; i++) for (let j = 0, y = 4.5 + 0.5 * hash(i, 3); y < (i < 4 ? 9 : i < 6 ? 8 : 6.3) - 0.3; j++, y += 0.9 + 0.9 * hash(i, j)) if (i > 1 || y > 7) k.panel('stone', face, i * 1.3 + 0.02, i * 1.3 + 1.3, y, y + 0.022, i * -0.012, 0x4c4a4c);
  for (let i = 1; i < 9; i++) k.panel('stone', face, i * 1.3, i * 1.3 + 0.022, i < 2 ? 7 : 4.3, i < 5 ? 9 : i < 7 ? 8 : 6.4, i * -0.012, 0x4c4a4c);
  for (const u of [39.3, 37.5]) { tube(k, [u - 0.08, 5.7, 1], [u - 0.08, LAND + 0.9, 6.6], 0.022, 5, STEEL); }
}

/** Retaining walls and planters of the court, the switchback path and the broad steps to the Glade. */
function site(k: HallKit, ctx: LandmarkCtx, solids?: Solids): void {
  const g = (u: number, v: number): number => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
  const wall = (pts: UV[], hi: number[], th = 0.3, lo?: number[], c = CONC): void => parapet(k, pts, lo ?? pts.map(([u, v]) => Math.min(g(u, v), g(u + 0.8, v + 0.8), g(u - 0.8, v - 0.8)) - 0.7), hi, th, c, undefined, solids);
  // along the road east of the court
  wall([[39.4, -17.2], [39.4, -10.9]], [9.0, 9.0]); wall([[39.4, -10.9], [39.4, -4.6]], [7.85, 7.85]);
  wall([[40.9, -8.8], [40.75, -3.4]], [8.1, 8.1]); wall([[40.75, -3.4], [40.65, 0.9]], [7.1, 7.1]); wall([[40.65, 0.9], [40.5, 5.0]], [5.9, 5.7]);
  if (!solids && k.detail === 0) for (let v = 1.1; v < 5; v += 0.17) k.box('metal', 40.62 - 0.012, 40.62 + 0.012, 5.7, 7.0, v - 0.012, v + 0.012, 0xc5c2b8, 'bt');
  flight(k, [[39.55, -4.5], [40.7, -4.5]], [[39.55, -7.9], [40.7, -7.9]], 4.9, 6.2, 8, STEP, solids);
  // the hill behind the court, and the stair up it
  wall([[9.8, -24.0], [17.0, -22.8]], [9.0, 9.0]); wall([[17.0, -22.8], [25.0, -21.6]], [9.9, 9.9]); wall([[25.0, -21.6], [33.4, -20.4]], [10.6, 10.6]);
  wall([[35.5, -20.2], [36.4, -22.2]], [9.9, 9.9]); wall([[36.4, -22.2], [39.0, -30]], [9.9, 10.6]); wall([[37.6, -17.6], [39.3, -24.5]], [9.5, 10.0]); wall([[39.3, -24.5], [40.9, -31]], [10.0, 11.0]);
  flight(k, [[35.9, -18.9], [37.75, -18.5]], [[39.2, -29.6], [40.6, -29.4]], 4.45, 9.1, 30, STEP, solids);
  // south: planter of junipers under the screen, then the path that turns back on itself between two low walls
  wall([[-6.4, 12.1], [-6.4, 14.5], [18.2, 14.5]], [4.9, 4.9, 4.9], 0.22, [-0.6, -0.6, 3.2]);
  wall([[-6.4, 14.6], [-2.7, 14.6], [-2.7, 18.4], [12, 19.9]], [3.0, 3.6, 3.9, 4.1], 0.25, [-0.6, -0.3, 0, 0.6]); wall([[12, 19.9], [27.8, 21.45]], [3.9, 3.35], 0.25, [0.6, 1.1]);
  wall([[31.3, 14.9], [31.3, 19.9], [0.9, 17.15], [0.9, 16.1], [31.3, 14.95]], [4.95, 4.85, 4.45, 4.45, 4.95], 0.22);
  flight(k, [[31.5, 19.8], [38.8, 19.8]], [[31.5, 14.9], [38.8, 14.9]], 2.35, L2 + 0.04, 13, STEP, solids);
  wall([[39.0, 14.7], [39.0, 20]], [4.9, 2.95], 0.25);
  // terraces on the west side, over the machine rooms
  const block = (u0: number, u1: number, v0: number, v1: number, y: number): void => { if (solids) solids.box(u0, u1, v0, v1, -3, y); else { k.box('stone', u0, u1, -3, y, v0, v1, CONC); if (k.detail === 0) k.box('stone', u0 + 0.25, u1 - 0.25, y, y + 0.01, v0 + 0.25, v1 - 0.25, 0xa7a196); } };
  block(-36.1, -31.1, -17.0, -6.9, 7.1); block(-36.1, U0, -6.9, 4.1, 4.3); block(-31.1, U0, -17.0, -6.9, 4.3);
  // planted box on the north side, its wall leaning in
  const N: UV[] = [[1.3, V0], [0.2, -18.0], [-21.4, -20.9], [-25.5, -17.2], [-25.5, V0]];
  if (solids) solids.prism(N, -2, 7.6);
  else { edges(N).slice(0, 4).forEach(({ w, len }) => k.wbox('stone', w, 0, len, -1.5, 7.7, -0.3, 0, CONC, 'kb')); k.hpoly('plant', N, [], 7.5, 0x3d5530); }
  if (solids) return;
  const row = (a: UV, b: UV, y: number, y1: number, r: number, color: number): void => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (r * (k.detail === 2 ? 3 : 1.35)));
    for (let i = 0; i <= n; i++) { const t = i / n, q = hash(i, a[1], r); k.bush(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + (q - 0.5) * r * 0.6, y + (y1 - y) * t + (q - 0.5) * r * 0.5, r * (0.8 + 0.4 * q) * (k.detail === 2 ? 1.5 : 1), tint(color, 0.88 + 0.24 * hash(q, i)), 0.75, k.detail ? 2 : 1); }
  };
  row([0, -17.2], [-23.5, -18.6], 8.0, 8.0, 1.1, 0x486231); row([-1, -16], [-24.5, -16], 8.6, 8.6, 1.25, 0x55733b);
  // low shrubs between the walls of the path
  row([4, 16.8], [29.5, 18.0], 4.1, 4.65, 0.75, 0x4a5e38); row([-1.5, 17.2], [26, 20.2], 3.4, 3.3, 0.8, 0x52663c);
  // twisted junipers against the wall
  for (let i = 0; i < 8; i++) {
    const u = -4.6 + i * 2.95 + hash(i, 3) * 0.6, h = 3.3 + 1.5 * hash(i, 7), y = 4.5, lean = (hash(i, 9) - 0.4) * 1.5;
    if (k.detail < 2) k.column('wood', u, 13.4, y - 0.3, y + h * 0.5, 0.12, 0.06, 0x6a5848, 5);
    const n = k.detail === 2 ? 2 : 4;
    for (let j = 0; j < n; j++) { const t = (j + 0.4) / n, a = j * 2.4 + i; leaves(k, u + lean * t + Math.cos(a) * 0.45 * (1 - t * 0.5), 13.35 + Math.sin(a) * 0.3, y + 0.6 + h * t, (1.0 - 0.55 * t) * (k.detail === 2 ? 1.2 : 1), j % 2 ? 0x3d5634 : 0x4a673c, 1.3); }
  }
}

/** See-through panes of the balustrades (the only thing here that is not in the shared meshes). */
function panes(): THREE.Mesh {
  const line: V3[] = [[35.35, L3, -20.3], [32.15, L3, 2.65], [37.0, L3, 3.35]], pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < 2; i++) {
    const n = i ? 2 : 10;
    for (let j = 0; j < n; j++) {
      const q = (t: number): V3 => [line[i][0] + (line[i + 1][0] - line[i][0]) * t, 0, line[i][2] + (line[i + 1][2] - line[i][2]) * t], a = q((j + 0.02) / n), b = q((j + 0.98) / n), o = pos.length / 3;
      for (const [p, y] of [[a, L3 - 0.35], [b, L3 - 0.35], [b, L3 + 1.02], [a, L3 + 1.02]] as [V3, number][]) pos.push(...at(p[0], y, p[2]));
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: 'starr balustrade glass', color: 0xa9cbc8, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }));
  m.name = 'starr-balustrade'; m.castShadow = false; m.renderOrder = 2;
  return m;
}

const circle = (u: number, v: number, r: number) => ({ x: F.x(u, v), z: F.z(u, v), r });

const starr: Landmark = {
  id: 'starr-library',
  name: 'C. V. Starr East Asian Library',
  replaces: ['w24024349'],
  views: [
    { name: 'Starr Library from the Glade steps', pos: at(50, 6.2, 38), target: at(12, 9, 4) },
    { name: 'Starr Library, the bridge and the door', pos: at(47, 8.6, -14), target: at(29, 10, 2) },
    { name: 'Starr Library from the Campanile side', pos: at(80, 50, 130), target: at(0, 9, 0) },
  ],
  clearTrees: [circle(33, -2, 8), circle(36, -14, 5), circle(37, 10, 4), circle(12, 13.5, 2), circle(0, 13.5, 2), circle(6, 13.5, 2), circle(17, 13.5, 2), circle(35, 17.5, 4)],
  clearProps: [circle(33, -2, 7.5), circle(35, -14, 5), circle(37, 10, 4), circle(35, 17.5, 3.6)],
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('starr-library', F, 34, hallMaterials(ctx), (k) => {
      south(k); east(k); westAndNorth(k); roof(k); bridge(k); tower(k); site(k, ctx);
    }, 60, 170);
    const glass = panes();
    glass.position.set(-F.cx, -F.base, -F.cz);
    lod.levels[0].object.add(glass);
    const s = new Solids(ctx, new HallKit(F));
    s.box(U0, U1, V0, V1, -3, TOP); s.box(U0 - EU, U1 + EU, V0 - EV, V1 + EV, EAVE - 0.3, EAVE);
    s.box(SA + U0, SB + U0, V1, V1 + 0.65, 8.56, EAVE); // the screen
    s.box(14.2, 28.3, V1, V1 + 0.32, 3.4, 6.45);
    s.box(U1 + 0.1, U1 + 2.75, -10.3, 7.0, 11.97, 12.15); // canopy
    bridge(s.k, s); tower(s.k, s); site(s.k, ctx, s);
    const wk = new HallKit(F, 1), run = (R.v1 - R.v0) / 2, ry = R.y + run * R.sl, rv = (R.v0 + R.v1) / 2, r0 = R.u0 + run, r1 = R.u1 - run;
    wk.upPoly('tile', [[R.u0, R.y, R.v1], [R.u1, R.y, R.v1], [r1, ry, rv], [r0, ry, rv]], 0); wk.upPoly('tile', [[R.u0, R.y, R.v0], [R.u1, R.y, R.v0], [r1, ry, rv], [r0, ry, rv]], 0);
    wk.upPoly('tile', [[R.u0, R.y, R.v0], [R.u0, R.y, R.v1], [r0, ry, rv]], 0); wk.upPoly('tile', [[R.u1, R.y, R.v0], [R.u1, R.y, R.v1], [r1, ry, rv]], 0);
    s.walk(wk, 'starr-walkable');
    return lod as THREE.Object3D;
  },
};

export default starr;
