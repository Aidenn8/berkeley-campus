/**
 * The outside: the wall of 1923 with its arches, the blocks over the two ends, the press box of 2012 and what stands on the rim.
 * Sources: photographs of the north gate, the west front and the aerials (Wikimedia Commons, 2015, 2024 and 2025); outlines and heights
 * from the 2021 lidar.
 */
import type { LandmarkCtx } from '../types';
import { archedWall, type Style } from '../gothic/parts';
import { bar } from '../halls/ionic';
import { HallKit, hash, lettering, PAL, Solids, wallAB, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';
import { Arch, archRing } from '../wheeler-hall/kit';
import { TUNNEL_IN, type Bowl } from './bowl';
import { pointAt, polyLength } from './kit';
import { AISLES, FLAGPOLES, LAMPS, MASTS, PARAPET, PRESS, PRESS_BACK, RIM, TERRACE } from './plan';

const W = { cream: 0xd8d2c2, light: 0xe5e0d2, shade: 0xb9b3a3, dark: 0x25282c, white: 0xe7e8e5, grey: 0x8d9297, navy: 0x1c2f55, steel: 0xb9bec2, louvre: 0x5b6064, screen: 0x15181d };
const ST: Style = { wall: W.cream, trim: W.light, sash: PAL.copper, depth: 0.8 };
const N_HALF = 8.2;

/** The wall on the line a-b whose face looks towards (or away from) a point. */
export const facing = (a: UV, b: UV, p: UV, to: boolean): WallRef => { const { w } = wallAB(a, b); return (-w.dir[1] * (p[0] - a[0]) + w.dir[0] * (p[1] - a[1]) > 0) === to ? w : wallAB(b, a).w; };

interface Bay { w: WallRef; len: number; g: number; mid: UV }

/** The outside wall in bays of about 7.6 m, from the block over the north end round to it again. Bays on the hill side, where the rim is no more than a step above the ground, have no wall. */
export function bays(ctx: LandmarkCtx, k: HallKit, ring: UV[]): Bay[] {
  const L = polyLength(ring), at = (s: number): UV => pointAt(ring, s), ends: number[] = [];
  for (let s = 0; s < L; s += 0.05) { const p = at(s); if (p[0] < -100 && Math.abs(Math.abs(p[1]) - N_HALF) < 0.03 && !ends.some((e) => Math.abs(e - s) < 1)) ends.push(s); }
  if (ends.length !== 2) throw new Error('memorial-stadium: no north end in the outline');
  let [s0, s1] = ends;
  if (Math.hypot(at((s0 + s1) / 2)[0] + 116, at((s0 + s1) / 2)[1]) < 12) [s0, s1] = [s1, s0 + L]; // the long way round
  const n = Math.round((s1 - s0) / 7.6), out: Bay[] = [], ground = (p: UV) => ctx.heightAt(...k.frame.xz(...p)) - k.frame.base;
  for (let i = 0; i < n; i++) {
    const a = at(s0 + ((s1 - s0) * i) / n), b = at(s0 + ((s1 - s0) * (i + 1)) / n), m: UV = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const w = facing(a, b, [0, 0], false), len = Math.hypot(a[0] - b[0], a[1] - b[1]), o = (p: UV, d: number): UV => [p[0] - w.dir[1] * d, p[1] + w.dir[0] * d], g = Math.min(ground(o(a, 1.6)), ground(o(b, 1.6)), ground(o(m, 1.6)));
    if (g < RIM - 0.4) out.push({ w, len, g, mid: m });
  }
  return out;
}

export function facade(k: HallKit, list: Bay[]): void {
  const A = new Arch(k), near = k.detail === 0, far = k.detail === 2;
  for (const [j, { w, len, g, mid }] of list.entries()) {
    const y0 = g - 0.5, H = PARAPET - g, c = len / 2, press = mid[1] > 60 && Math.abs(mid[0]) < 66;
    // On the plaza by the south wall the arches are gates and stand on the paving (photograph of 26 November 2010).
    const plaza = H > 11 && H < 15 && mid[0] > 0, full = H > 17, ops: HallOpening[] = [];
    if (full) ops.push({ s0: c - 1.15, s1: c + 1.15, y0: g + 0.02, y1: g + 4.1, fill: 'none', depth: 0.8 }, { s0: c - 1.9, s1: c + 1.9, y0: g + 6.3, y1: g + 15.9, arch: true, fill: 'window', depth: 0.9 });
    else if (plaza) ops.push({ s0: c - 1.9, s1: c + 1.9, y0: g + 0.02, y1: g + 9.3, arch: true, fill: 'none', depth: 0.9 });
    if (far) {
      k.panel('stone', w, 0, len, y0, PARAPET, 0, W.cream);
      for (const o of ops) k.panel('stone', w, o.s0 + 0.15, o.s1 - 0.15, o.y0, o.y1 - (o.arch ? 0.5 : 0), 0.04, W.dark);
      if (H > 8) k.panel('stone', w, 0, len, PARAPET - 2.7, PARAPET - 2.3, 0.04, W.shade);
      k.wbox('stone', w, 0, len, PARAPET - 0.25, PARAPET, -0.75, 0, W.light, '');
      continue;
    }
    k.wall(w, len, y0, PARAPET - 0.02, ops, { color: W.cream, depth: 0.8, groundShade: 0.93 });
    k.wbox('stone', w, 0, len, PARAPET - 0.25, PARAPET, -0.75, 0.12, W.light, '');
    k.wbox('stone', w, 0, len, RIM - 0.3, PARAPET - 0.25, -0.7, -0.6, W.cream, 'f');
    if (H < 8) continue;
    const top = full ? g + 14.0 : g + 7.4, high = full || plaza;
    A.band(w, 0, len, PARAPET - 2.5, PARAPET - 1.9, 0.5, W.light, false);
    A.band(w, 0, len, PARAPET - 2.9, PARAPET - 2.5, 0.22, W.cream, false);
    if (full) A.band(w, 0, len, g + 5.2, g + 5.7, 0.28, W.light, false);
    if (!high) continue;
    archRing(k, w, c, top, 1.9, 0.75, 0.14, W.light, near ? 10 : 5);
    if (full) { // glass in the head, a band of louvres, the dark concourse behind a railing
      k.panel('stone', w, c - 1.88, c + 1.88, g + 6.3, g + 11.4, -0.86, W.dark); k.panel('stone', w, c - 1.88, c + 1.88, g + 11.2, g + 12.5, -0.8, W.louvre);
      k.wbox('metal', w, c - 1.9, c + 1.9, g + 7.35, g + 7.43, -0.2, -0.12, W.dark, '');
    }
    if (!near) continue;
    if (full) for (let s = c - 1.8; s < c + 1.9; s += 0.3) k.panel('metal', w, s, s + 0.04, g + 6.3, g + 7.35, -0.15, W.dark);
    // Joints of the courses, deep in the lower storey and round the arches.
    for (let y = g + 0.7; y < PARAPET - 3.1; y += 0.9) {
      const r = y > top ? Math.sqrt(Math.max(0, 2.65 ** 2 - (y - top) ** 2)) : full && y < g + 5.2 ? (y < g + 4.1 ? 1.15 : 0) : !full || y > g + 6.2 ? 2.65 : 0;
      for (const [p, q] of r ? [[0, c - r], [c + r, len]] : [[0, len]]) k.panel('stone', w, p, q, y, y + 0.05, 0.008, W.shade);
    }
    if (full && !press && hash(j, 3) < 0.5) { // some of the arches have a balcony on consoles
      k.wbox('stone', w, c - 2.5, c + 2.5, g + 5.7, g + 6.2, 0, 1.1, W.light); for (const s of [-2, 2]) k.wbox('stone', w, c + s - 0.25, c + s + 0.25, g + 4.4, g + 5.7, 0, 0.7, W.cream);
      k.wbox('metal', w, c - 2.4, c + 2.4, g + 7.2, g + 7.28, 1.0, 1.06, W.dark, '');
    }
  }
}

/** The block over the north gate with the stadium's name, its arch and the way through, and its twin at the other end. Screen towards the field at the north. */
export function endBlocks(k: HallKit, bowl: Bowl, south: number): void {
  const T = 30.0, near = k.detail === 0, A = new Arch(k);
  const n: WallRef = { p0: [-117.4, -N_HALF], dir: [0, 1] }, g = bowl.gate - 0.3, len = 2 * N_HALF; // faces -u
  archedWall(k, n, len, g, T, { s: N_HALF, half: 3.2, foot: g, spring: 14.9, rise: 3.2 }, 2.4, ST, near ? 0.8 : 0.5);
  { // behind the arch: dark over the way through, and the reveal closed down to it
    const u = -114.98, t = 3.3, h = 6.0; k.poly('stone', [[u, h, -4.4], [u, h, 4.4], [u, RIM, 4.4], [u, RIM, -4.4]], W.dark);
    k.poly('stone', [[u, h, t], [u, h, -t], [TUNNEL_IN, h, -t], [TUNNEL_IN, h, t]], W.dark);
    k.quad('stone', [u, g, t], [TUNNEL_IN, g, t], [TUNNEL_IN, h + 0.2, t], [u, h + 0.2, t], W.shade, 0.8); k.quad('stone', [TUNNEL_IN, g, -t], [u, g, -t], [u, h + 0.2, -t], [TUNNEL_IN, h + 0.2, -t], W.shade, 0.8);
  }
  for (const s of [-1, 1]) {
    const u = s * 113, o = s * 117.4, u0 = Math.min(u, o), u1 = Math.max(u, o), y0 = s < 0 ? g : south - 0.4;
    for (const v of [-N_HALF, N_HALF]) {
      const w = facing([u0, v], [u1, v], [u0, 0], false);
      k.panel('stone', w, 0, u1 - u0, y0, T, 0, W.cream);
      A.band(w, 0, u1 - u0, T - 0.9, T - 0.3, 0.22, W.light, false);
    }
    k.box('stone', u0 - 0.15, u1 + 0.15, T - 0.02, T + 0.25, -N_HALF - 0.15, N_HALF + 0.15, W.light, '');
    k.box('stone', u0 + 0.3, u1 - 0.3, T + 0.25, T + 0.75, -5.3, 5.3, W.light);
    // Towards the field.
    const f: WallRef = s < 0 ? { p0: [-113, N_HALF], dir: [0, -1] } : { p0: [113, -N_HALF], dir: [0, 1] };
    k.panel('stone', f, 0, len, RIM - 0.2, T, 0, W.cream);
    if (s < 0) { k.wbox('metal', f, -0.2, len + 0.2, RIM + 2, T + 0.5, 0.02, 0.55, 0x2a2e33, ''); k.panel('metal', f, 0.2, len - 0.2, RIM + 2.4, T + 0.1, 0.57, W.screen); }
  }
  // South: the face towards the road, with a niche.
  const so: WallRef = { p0: [117.4, N_HALF], dir: [0, -1] };
  k.wall(so, len, south - 0.4, T, [{ s0: N_HALF - 1.7, s1: N_HALF + 1.7, y0: south, y1: south + 5.6, arch: true, fill: 'none', depth: 1.2 }], { color: W.cream });
  for (const w of [n, so]) { A.band(w, 0, len, T - 0.9, T - 0.3, 0.22, W.light); A.band(w, 0, len, PARAPET - 0.3, PARAPET + 0.2, 0.3, W.light); }
  if (near) ['CALIFORNIA', 'MEMORIAL', 'STADIUM'].forEach((t, i) => lettering(k, n, N_HALF, 27.0 - i * 1.9, t, 1.15, W.shade, 0.02, 0.1));
  if (near) for (let y = g + 0.8; y < PARAPET - 0.6; y += 0.72) { const r = y > 14.9 ? Math.sqrt(Math.max(0, 16 - (y - 14.9) ** 2)) : 4; for (const [p, q] of [[0, N_HALF - r], [N_HALF + r, len]]) k.panel('stone', n, p, q, y, y + 0.05, 0.008, W.shade); }
}

/** The room over the lower rows at the south end (2024), with words towards the field. */
export function southClub(k: HallKit): void {
  const H = 6.3, f: WallRef = { p0: [73.2, -7.6], dir: [0, 1] };
  k.panel('stone', f, 0, 15.2, 1.5, H, 0, W.navy);
  k.box('stone', 72.6, 84.5, H, H + 0.35, -8, 8, 0x6b7075, '');
  for (const v of [-7.6, 7.6]) k.box('stone', 73.2, 84, 1.5, H, v - 0.1, v + 0.1, W.grey, 'b');
  lettering(k, f, 7.6, 4.5, 'THIS IS BEAR TERRITORY', 0.75, 0xf0b323, 0.05, 0.16);
}

export function pressBox(k: HallKit): void {
  const near = k.detail === 0, far = k.detail === 2, sh = (d: number): UV[] => PRESS.map(([u, v]) => [u * (d > 1 ? 0.995 : 1), v + d]), n = PRESS.length;
  const face = (p: UV[], y0: number, y1: number, m: 'stone' | 'glass', c: number, flip = false) => { // towards the field, or away from it
    for (let i = 0; i + 1 < n; i++) { const q = flip ? wallAB(p[i], p[i + 1]) : wallAB(p[i + 1], p[i]); k.panel(m, q.w, 0, q.len, y0, y1, 0, c, 1, m === 'glass' ? { s0: i, y0 } : undefined); }
  };
  const deck = (a: UV[], b: UV[], y: number, c: number, down = false) => { for (let i = 0; i + 1 < n; i++) { const p: V3[] = [[a[i][0], y, a[i][1]], [a[i + 1][0], y, a[i + 1][1]], [b[i + 1][0], y, b[i + 1][1]], [b[i][0], y, b[i][1]]]; if (down) k.poly('stone', p, c, 0.8); else k.upPoly('stone', p, c); } };
  const slab = (a: UV[], b: UV[], y0: number, y1: number, c = W.white) => { face(a, y0, y1, 'stone', c); deck(a, b, y0, c, true); if (!far) deck(a, b, y1, c); };
  const edge = sh(0), wall = sh(1.9), room = sh(4.4), back: UV[] = PRESS.map(([u]) => [u, PRESS_BACK(u)]), terrace: UV[] = PRESS.map(([u]) => [u, TERRACE(u)]);
  // Towards the field, from the last free row up: a plain wall, the dark board along the front, two storeys of boxes and an open deck between.
  face(wall, 11.6, 15.7, 'stone', W.grey); slab(sh(1), wall, 15.7, 17.0, W.navy);
  face(wall, 17.0, 20.3, 'glass', 0xffffff); slab(sh(0.3), wall, 20.3, 21.0);
  face(room, 21.0, 24.6, 'glass', 0xffffff); deck(sh(0.3), room, 21.0, W.grey); slab(sh(0.3), room, 24.6, 25.3);
  face(wall, 25.3, 29.0, 'glass', 0xffffff);
  // Main roof at 153.9 m and the raised part of it at 155.0 m; the back wall; the terrace that hangs 5 m out over the old wall, at 150.6 m.
  slab(edge, back, 29.0, 30.05); face(back, 29.0, 30.05, 'stone', W.white, true); if (far) deck(edge, back, 30.05, W.white);
  const mid = PRESS.filter(([u]) => Math.abs(u) <= 50), a = mid.map(([u, v]): UV => [u, v + 0.4]), b = mid.map(([u]): UV => [u, PRESS_BACK(u) - 2.7]);
  for (let i = 0; i + 1 < mid.length; i++) {
    k.upPoly('stone', [[a[i][0], 31.1, a[i][1]], [a[i + 1][0], 31.1, a[i + 1][1]], [b[i + 1][0], 31.1, b[i + 1][1]], [b[i][0], 31.1, b[i][1]]], W.white);
    const f = wallAB(a[i + 1], a[i]), r = wallAB(b[i], b[i + 1]); k.panel('stone', f.w, 0, f.len, 30, 31.1, 0, W.white, 0.95); k.panel('stone', r.w, 0, r.len, 30, 31.1, 0, W.white, 0.95);
  }
  face(back, PARAPET - 0.3, 24.2, 'stone', W.white, true); face(back, 24.2, 26.5, 'stone', W.grey, true); face(back, 26.8, 29.0, 'glass', 0xffffff, true);
  for (let i = 0; i + 1 < n; i++) { const q = wallAB(terrace[i], terrace[i + 1]); k.panel('stone', q.w, 0, q.len, 26.4, 26.85, 0, W.white); k.panel('metal', q.w, 0, q.len, 27.85, 27.95, 0, W.steel); }
  deck(back, terrace, 26.85, W.white); deck(back, terrace, 26.4, W.white, true);
  // Ends: the walls, and the terrace carried round them.
  for (const s of [-1, 1]) {
    const e = s < 0 ? 0 : n - 1, p = wall[e], q = back[e], u = p[0], end: UV[] = [[s * 58, 66.3], [s * 60.5, 67.2], [s * 65, 72.6], [s * 65.2, 83.9], [s * 58, TERRACE(58)]];
    const side = s < 0 ? wallAB([u, p[1]], [u, q[1]]) : wallAB([u, q[1]], [u, p[1]]);
    k.panel('stone', side.w, 0, side.len, 11.6, 21.5, 0, W.white); k.panel('glass', side.w, 0.6, side.len - 0.6, 21.6, 24.6, 0.02, 0xffffff); k.panel('stone', side.w, 0, side.len, 21.5, 30.05, 0, W.white);
    k.hpoly('stone', end, [], 26.85, W.white); k.hpoly('stone', end, [], 26.4, W.white, true);
    for (let i = 0; i + 1 < end.length; i++) {
      const r = wallAB(end[i], end[i + 1]), w = facing(end[i], end[i + 1], [s * 58, 76], false); 
      k.panel('stone', w, 0, r.len, 26.4, 26.85, 0, W.white); k.panel('metal', w, 0, r.len, 27.85, 27.95, 0, W.steel);
    }
  }
  if (far) return;
  // Steel that carries the terrace, down to the old wall; posts of the front.
  const step = near ? 4.6 : 9.2;
  for (let u = -55.2; u <= 55.3; u += step) {
    const v = TERRACE(u), w0 = PRESS_BACK(u) + 1.1;
    bar(k, [u, 26.4, v - 0.2], [u, PARAPET + 0.1, w0], 0.11, W.steel, 'metal', 4);
    if (near && u < 55) { const m = TERRACE(u + step / 2); bar(k, [u, PARAPET + 0.1, w0], [u + step / 2, 26.4, m - 0.2], 0.06, W.steel, 'metal', 4); bar(k, [u + step, PARAPET + 0.1, PRESS_BACK(u + step) + 1.1], [u + step / 2, 26.4, m - 0.2], 0.06, W.steel, 'metal', 4); }
  }
  for (let i = 1; i + 1 < n; i++) { const [u, v] = sh(1.2)[i]; k.box('stone', u - 0.12, u + 0.12, 17, 29, v - 0.15, v + 0.15, W.grey, 'bt'); }
  if (near) for (let u = -46; u <= 46; u += 11.5) { const v = 70.5 - 0.00118 * u * u; k.box('metal', u - 1.6, u + 1.6, 31.2, 32.4, v + 0.6, v + 0.9, W.grey, ''); } // lights on the roof
}

/** Flagpoles, lamps and floodlights on the rim, and the small board on the hill side. */
export function rimPosts(k: HallKit, ctx: LandmarkCtx | null, ground: (p: UV) => number): void {
  for (const [u, v] of FLAGPOLES) for (const s of [-1, 1]) k.column('metal', s * u, v, RIM, 32.3, 0.11, 0.07, W.white, k.detail ? 4 : 6);
  for (const [u, v] of LAMPS) for (const s of [-1, 1]) {
    if (k.detail < 2) { k.column('metal', s * u, v, RIM, 26.9, 0.08, 0.08, W.grey, 4); k.column('metal', s * u, v, 24.4, 25.3, 0.3, 0.3, 0x3a3e42, k.detail ? 4 : 7); }
    if (ctx) { const [x, z] = k.frame.xz(s * u, v); ctx.addLamp(x, k.frame.base + 24.2, z, { intensity: 0.8 }); }
  }
  for (const [u, v] of MASTS) {
    k.column('metal', u, v, ground([u, v]) - 0.2, 36.4, 0.26, 0.16, W.steel, 7);
    const d = Math.hypot(u, v), w: WallRef = { p0: [u + (v / d) * 1.8, v - (u / d) * 1.8], dir: [-v / d, u / d] };
    k.wbox('metal', w, 0, 3.6, 33.2, 36.2, 0.15, 0.35, 0x53585d, '');
    if (k.detail === 0) for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) k.panel('metal', w, 0.15 + c * 0.86, 0.85 + c * 0.86, 33.35 + r, 34.1 + r, 0.37, 0xdfe3e4);
  }
  const a = AISLES[3].o, b = AISLES[4].o, w = facing(a, b, [0, 0], true), len = Math.hypot(a[0] - b[0], a[1] - b[1]);
  k.wbox('metal', w, 0.6, len - 0.6, 21.2, 24.6, -0.6, -0.25, W.navy, '');
  for (const s of [2, len - 2]) k.wbox('metal', w, s - 0.12, s + 0.12, RIM, 21.2, -0.55, -0.3, W.grey, '');
}

export function outsideColliders(solids: Solids, list: Bay[], bowl: Bowl, south: number): void {
  const pt = (w: WallRef, s: number, o: number): UV => [w.p0[0] + w.dir[0] * s - w.dir[1] * o, w.p0[1] + w.dir[1] * s + w.dir[0] * o];
  for (const { w, len, g } of list) solids.prism([pt(w, 0, 0), pt(w, len, 0), pt(w, len, -0.7), pt(w, 0, -0.7)], g - 1, PARAPET);
  const N = N_HALF;
  solids.box(-117.4, -113, -N, -3.2, bowl.gate - 1, 30.3); solids.box(-117.4, -113, 3.2, N, bowl.gate - 1, 30.3); solids.box(-117.4, -113, -3.2, 3.2, 6, 30.3);
  solids.box(113, 117.4, -N, N, south - 1, 30.3);
  solids.box(73.2, 84, -7.7, 7.7, 0.5, 6.65);
  const back = PRESS.map(([u]): UV => [u, PRESS_BACK(u)]).reverse();
  solids.prism([...PRESS.map(([u, v]): UV => [u, v + 1.9]), ...back], 11.2, 30);
  for (const p of MASTS) solids.post(...p, 0.3, RIM - 1, 36);
}
