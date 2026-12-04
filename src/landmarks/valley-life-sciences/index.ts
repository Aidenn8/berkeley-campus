/**
 * Valley Life Sciences Building (1930, George W. Kelham; rebuilt inside 1994): a concrete block a hundred metres long
 * round two light wells, with giant pilastered fronts north and south, four corner pavilions with carved names, the low
 * Chan Shun Auditorium with its portal on the east and a low wing with a bridge to the Life Sciences Addition on the west.
 *
 * Evidence
 * - Plan: OSM r94099 and the aerial. Heights above 70.41 m: 0.5 m lidar surface (2021): roofs 25.3, pavilion parapets
 *   26.8 and 28.6, cornice ledges 20.4, cross wing 29.3, atrium ridge 31.3, auditorium 14.7 to 15.6, portal 16.9,
 *   court 5.7, blocks in the wells 19.1 and 23.2, stacks 31.8, landings 4.6 (middle) and 5.6 (north pavilions).
 * - North front: the square-on photo "Exterior of the Valley Life Sciences Building" by dllu (Commons): 15 bays of
 *   4.37 m, tall windows from 6.9 to 17.35, frieze 18 to 19.4, dentil cornice to 20.4, attic windows, reeded band,
 *   parapet with shells at half the bay pitch. South front and pavilions: "VLSB exterior 1/3", "Physiology", the
 *   Bacteriology and Zoology pictures. East side: "VLSB2", "VLSB exterior 2", "Valley Life Sciences Building/Chan Shun
 *   Auditorium". Light well: "VLSB exterior 4".
 * - Names carved on the pavilions as read in those photos. Three of the eight faces (north-east N, both west) are not in
 *   any of them and stay blank.
 * Approximate: the west wing's windows, the walls of the light wells, reliefs (simplified shapes).
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Arch, DIR, Frame, HallKit, Solids, buildLevels, centres, hallMaterials, lettering, wallAB, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';
import { diamonds, gaps, griffin, medallion, shell, wings } from '../halls/classic';

const BASE = 70.41;
const F = new Frame(-376.0411, 67.4768, (-17.202 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const STONE = 0xd5cfc1;
const TRIM = 0xdad5c8;
const CUT = 0x9b9587;
const WELL = 0xd8c28e;
const DARK = 0x35332f;
const BRONZE = 0x3a352f;
const ROOF = 0x9c9b97;
const PALE = 0xc9cccc;
const STEP = 0xa99d8c;
const PAVE = 0xb5a898;

const U0 = -35.9, U1 = 29.7, UC = (U0 + U1) / 2; // main fronts between the pavilions
const N = -36.6, S = 34.7; // main wall planes
const PITCH = 4.37;
const TOP = 25.95;
const PAV: { r: [number, number, number, number]; n: 1 | -1; e: 1 | -1; side?: string; end?: string }[] = [
  { r: [-55.5, -35.9, -37.5, -22], n: -1, e: -1, side: 'PSYCHOLOGY' },
  { r: [29.7, 49.6, -37.5, -22], n: -1, e: 1, end: 'BOTANY' },
  { r: [-55.5, -35.9, 21, 35.6], n: 1, e: -1, side: 'PHYSIOLOGY' },
  { r: [29.7, 49.6, 21, 35.6], n: 1, e: 1, side: 'BACTERIOLOGY', end: 'ZOOLOGY' },
];
/** Plan of the auditorium's east wall, north to south of its portal. */
const CURVE: UV[] = [[72.9, 4.4], [71.6, 9.2], [70.1, 13.9], [70.1, 21.5]];
const PORT = { u0: 69, u1: 74.9, v0: -4.9, v1: 4.3 };

const orient = (p: UV[]): UV[] => {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length]; a += x0 * -y1 - x1 * -y0; }
  return a > 0 ? p : p.slice().reverse();
};
const rect = (u0: number, u1: number, v0: number, v1: number): UV[] => orient([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);

/** Steps down from a landing along +v (dir 1) or -v (-1); the top tread starts at v. */
function flightV(k: HallKit, u0: number, u1: number, v: number, dir: 1 | -1, yTop: number, yBot: number, run: number, n: number): void {
  const rise = (yTop - yBot) / n;
  for (let i = 1; i < n; i++) { const a = v + dir * (i - 1) * run, b = v + dir * i * run; k.box('stone', u0, u1, yBot - 0.6, yTop - i * rise, Math.min(a, b), Math.max(a, b), i % 2 ? STEP : 0xb3a796); }
}
function flightSolids(s: Solids, u0: number, u1: number, v: number, dir: 1 | -1, yTop: number, yBot: number, run: number, n: number): void {
  const rise = (yTop - yBot) / n;
  for (let i = 1; i < n; i++) { const a = v + dir * (i - 1) * run, b = v + dir * i * run; s.box(u0, u1, Math.min(a, b), Math.max(a, b), yBot - 0.6, yTop - i * rise); }
}
function handrail(k: HallKit, u: number, v: number, dir: 1 | -1, yTop: number, yBot: number, len: number, color = 0x6f4b3c): void {
  if (k.detail) return;
  const e = v + dir * len, t = 0.025;
  const bar = (dy: number) => {
    for (const x of [-t, t]) { const q: V3[] = [[u + x, yTop + dy - t, v], [u + x, yBot + dy - t, e], [u + x, yBot + dy + t, e], [u + x, yTop + dy + t, v]]; k.poly('metal', (x < 0) === (dir < 0) ? q.reverse() : q, color); }
    k.upPoly('metal', [[u - t, yTop + dy + t, v], [u + t, yTop + dy + t, v], [u + t, yBot + dy + t, e], [u - t, yBot + dy + t, e]], color);
  };
  bar(0.9); bar(0.5);
  for (const f of [0, 0.5, 1]) k.column('metal', u, v + (e - v) * f, yTop + (yBot - yTop) * f, yTop + (yBot - yTop) * f + 0.9, t, t, color, 5);
}

/** Dentil cornice at 20.4 with its frieze moulding. */
function cornice(k: HallKit, w: WallRef, a: number, b: number, out: number): void {
  k.wbox('stone', w, a, b, 20.02, 20.42, 0, out, TRIM, 'k');
  k.wbox('stone', w, a, b, 19.45, 20.02, 0, out * 0.55, TRIM, 'k');
  if (k.detail < 2) { gaps(k, w, a, b, k.detail ? 1.1 : 0.4, 0.45, 19.66, 19.98, out * 0.55 + 0.012, CUT); }
}
/** Head of the main walls: reeded band, lip, parapet and shells. */
function head(k: HallKit, w: WallRef, L: number, shells: number[]): void {
  if (k.detail === 0) gaps(k, w, 0, L, 0.3, 0.4, 24.0, 25.0, 0.012, CUT);
  k.wbox('stone', w, 0, L, 23.82, 23.92, 0, 0.06, TRIM, 'k');
  k.wbox('stone', w, 0, L, 25.08, 25.28, 0, 0.32, TRIM, 'k');
  k.wbox('stone', w, 0, L, TOP - 0.1, TOP, -0.4, 0.1, TRIM, 'k');
  if (k.detail === 0) gaps(k, w, 0, L, 0.55, 0.5, 25.45, 25.7, 0.012, 0xb9b3a5);
  if (k.detail === 0) for (const s of shells) shell(k, w, s, TOP - 0.25, 0.1, 0.75, TRIM);
  else if (k.detail === 1) for (const s of shells) k.wbox('stone', w, s - 0.28, s + 0.28, TOP, TOP + 0.45, -0.15, 0.1, TRIM, 'bk');
}

function front(k: HallKit, w: WallRef, L: number, low: (c: number) => number): void {
  const c0 = L / 2, bays = centres(15, c0, PITCH), ops: HallOpening[] = [];
  bays.forEach((c, i) => {
    const mid = Math.abs(i - 7) <= 1;
    ops.push(mid ? { s0: c - 1.28, s1: c + 1.28, y0: 4.62, y1: 17.35, depth: 1.05, lit: true } : { s0: c - 1.28, s1: c + 1.28, y0: 6.88, y1: 17.35, depth: 0.9, panes: [4, 13] });
    ops.push({ s0: c - 0.88, s1: c + 0.88, y0: 20.48, y1: 22.5, depth: 0.28, panes: [4, 4] });
    if (Math.abs(i - 7) > 1 && k.detail < 2) for (const d of [-0.85, 0.85]) ops.push({ s0: c + d - 0.48, s1: c + d + 0.48, y0: low(c), y1: 4.5, depth: 0.3, panes: [2, 2] });
  });
  k.wall(w, L, -0.8, TOP, ops, { color: STONE, depth: 0.5, frameColor: DARK, litFraction: 0.4, groundShade: 0.95, blinds: 0.05 });
  k.wbox('stone', w, 0, L, 17.85, 18.02, 0, 0.14, TRIM, 'k');
  cornice(k, w, 0, L, 0.6);
  head(k, w, L, centres(31, c0, PITCH / 2).filter((s) => s > 0.4 && s < L - 0.4));
  const A = new Arch(k);
  for (let i = 0; i <= 15; i++) {
    const s = c0 + (i - 7.5) * PITCH, hw = 0.84;
    if (k.detail === 2) continue;
    k.wbox('stone', w, s - hw, s + hw, i > 5 && i < 10 ? 4.62 : 6.88, 17.0, 0, 0.14, TRIM, 'b');
    if (k.detail === 0) { gaps(k, w, s - hw, s + hw, 0.21, 0.42, 9.2, 16.9, 0.152, 0xb4ae9f); A.ionicCap(w, s, hw * 2, 17.0, 0.16, TRIM); } else k.wbox('stone', w, s - hw - 0.1, s + hw + 0.1, 17.0, 17.85, 0, 0.26, TRIM, 'bk');
  }
  if (k.detail < 2) bays.forEach((c, i) => {
    const mid = Math.abs(i - 7) <= 1, r = Math.abs(i - 7);
    if (!mid) {
      for (const d of [-0.42, 0.42]) k.wbox('metal', w, c + d - 0.04, c + d + 0.04, 6.88, 17.35, -0.88, -0.78, 0x857a68, 'bt');
      if (k.detail === 0) { medallion(k, w, c, 6.05, 0.52, STONE, CUT); for (const d of [-1.05, 1.05]) gaps(k, { p0: [w.p0[0], w.p0[1]], dir: w.dir }, c + d - 0.14, c + d + 0.14, 0.28, 0.9, 5.5, 6.6, 0.012, 0xb4ae9f); }
      if (k.detail === 0 && r > 1) for (const d of [-1.6, -0.55, 0.55, 1.6]) medallion(k, w, c + d, 18.75, 0.2, STONE, CUT);
    }
    // battered surrounds of the attic windows
    const P = (s: number, y: number): V3 => { const [px, pz] = w.p0, [dx, dz] = w.dir; return [px + dx * s - dz * 0.07, y, pz + dz * s + dx * 0.07]; };
    k.poly('stone', [P(c - 1.32, 20.45), P(c - 0.88, 20.45), P(c - 0.88, 22.5), P(c - 1.2, 22.95)], TRIM);
    k.poly('stone', [P(c + 0.88, 20.45), P(c + 1.32, 20.45), P(c + 1.2, 22.95), P(c + 0.88, 22.5)], TRIM);
    k.poly('stone', [P(c - 0.88, 22.5), P(c + 0.88, 22.5), P(c + 1.2, 22.95), P(c - 1.2, 22.95)], TRIM);
    k.wbox('stone', w, c - 1.3, c + 1.3, 22.95, 23.07, 0, 0.14, TRIM, 'k');
  });
  k.wbox('stone', w, 0, c0 - 1.5 * PITCH - 0.9, 4.72, 5.14, 0, 0.1, TRIM, 'k'); k.wbox('stone', w, c0 + 1.5 * PITCH + 0.9, L, 4.72, 5.14, 0, 0.1, TRIM, 'k');
  if (k.detail === 0) for (const [a, b] of [[0, c0 - 11], [c0 + 11, L]]) { gaps(k, w, a, b, 0.62, 0.5, 4.86, 5.02, 0.11, CUT); for (const y of [1.3, 2.1, 2.9]) k.panel('stone', w, a, b, y, y + 0.03, 0.01, CUT); }
  lettering(k, w, c0, 18.32, 'THE LIFE SCIENCES', 0.86, 0x8d8677, 0.02, 0.13);
  // the three doorways: grille, canopy, bronze doors
  for (const i of [6, 7, 8]) {
    const c = bays[i];
    if (k.detail === 0) diamonds(k, w, c - 1.28, c + 1.28, 8.9, 17.35, -0.72, 0.64, 0.07, 0x4a443c);
    if (k.detail < 2) {
      k.wbox('metal', w, c - 1.28, c + 1.28, 7.35, 7.5, -1.0, -0.85, BRONZE, ''); k.wbox('metal', w, c - 1.28, c + 1.28, 4.62, 4.72, -1.0, -0.88, BRONZE, 'b');
      for (const d of [-1.28, -0.66, -0.05, 0.56, 1.18]) k.wbox('metal', w, c + d, c + d + 0.1, 4.62, 8.0, -1.0, -0.86, BRONZE, 'b');
      k.wbox('metal', w, c - 1.28, c + 1.28, 6.75, 6.9, -1.0, -0.86, BRONZE, '');
    }
    k.wbox('metal', w, c - 1.45, c + 1.45, 8.0, 8.95, -0.7, 1.5, BRONZE, '');
  }
  ['VALLEY', 'LIFE SCIENCES', 'BUILDING'].forEach((t, i) => lettering(k, { p0: [w.p0[0] - w.dir[1] * 1.5, w.p0[1] + w.dir[0] * 1.5], dir: w.dir }, c0, 8.64 - i * 0.24, t, 0.16, 0xd8d3c6, 0.01, 0.16));
}

/** One exposed face of a corner pavilion. */
function pavilion(k: HallKit, w: WallRef, L: number, name: string | undefined, kind: 'stairs' | 'door' | 'plain'): void {
  const c = L / 2, half = 4.35, sill = kind === 'stairs' ? 5.62 : 6.9;
  const ops: HallOpening[] = [{ s0: c - half, s1: c + half, y0: sill, y1: 17.9, depth: 1.75, lit: false }];
  if (k.detail < 2) for (const d of [-1, 1]) ops.push({ s0: c + d * 7.1 - 0.2, s1: c + d * 7.1 + 0.2, y0: 20.9, y1: 22.4, depth: 0.4 });
  if (kind === 'door') {
    ops.push({ s0: c - 1.25, s1: c + 1.25, y0: 1.35, y1: 4.5, depth: 0.5, panes: [2, 2], lit: true });
    if (k.detail < 2) for (const d of [-7.4, -5.8, 5.8, 7.4]) ops.push({ s0: c + d - 0.5, s1: c + d + 0.5, y0: 2.3, y1: 4.5, depth: 0.3, panes: [2, 3] });
  }
  k.wall(w, L, -0.8, 26.8, ops, { color: STONE, depth: 0.5, frameColor: DARK, groundShade: 0.95 });
  cornice(k, w, c - half - 2.0, c + half + 2.0, 0.85);
  if (k.detail < 2) {
    for (const d of [-1, 1]) {
      const a = c + d * (half + 0.78);
      k.wbox('stone', w, a - 0.74, a + 0.74, sill, 19.45, 0, 0.16, TRIM, 'b');
      if (k.detail === 0) gaps(k, w, a - 0.74, a + 0.74, 0.21, 0.42, sill + 0.6, 17.6, 0.172, 0xb4ae9f);
      // free-standing columns with the beam and bull's heads over them
      const u = c + d * 1.5, [px, pz] = w.p0, [dx, dz] = w.dir, x = px + dx * u + dz * 0.62, z = pz + dz * u - dx * 0.62;
      if (k.detail === 0) { new Arch(k).ionicColumn(x, z, sill, 17.9, 1.15, TRIM, Math.atan2(dz, dx)); k.wbox('stone', w, u - 0.36, u + 0.36, 18.0, 19.35, 0, 0.16, TRIM, 'k'); k.wbox('stone', w, u - 0.5, u + 0.5, 18.95, 19.2, 0, 0.22, TRIM, 'k'); } else k.column('stone', x, z, sill, 17.9, 0.56, 0.5, TRIM, 8);
      // shoulder ledge and beast
      const e0 = d < 0 ? 0 : c + 5.6, e1 = d < 0 ? c - 5.6 : L;
      k.wbox('stone', w, e0, e1, 22.7, 23.02, 0, 0.14, TRIM, 'k');
      if (k.detail === 0) { gaps(k, w, e0, e1, 0.4, 0.5, 22.45, 22.68, 0.012, CUT); griffin(k, w, c + d * 6.0, 20.44, 1.95, 0.05, TRIM, d > 0); }
    }
    for (let i = 0; i < 3; i++) { const a = c + (i - 1) * 2.95; if (k.detail === 0) diamonds(k, w, a - 1.3, a + 1.3, sill, 17.9, -1.55, 0.86, 0.09, 0x57534c); }
    // stepped ornaments along the parapet
    const n = L > 17 ? 5 : 4;
    for (const s of centres(n, c, 3.1)) { k.wbox('stone', w, s - 0.62, s + 0.62, 25.55, 25.95, 0, 0.1, TRIM, 'k'); k.wbox('stone', w, s - 0.36, s + 0.36, 25.0, 26.95, 0, 0.14, TRIM, 'k'); if (k.detail === 0) gaps(k, w, s - 0.3, s + 0.3, 0.3, 0.45, 25.2, 26.6, 0.15, CUT); }
    for (const s of [0.45, L - 0.45]) k.wbox('stone', w, s - 0.36, s + 0.36, 23.6, 27.15, 0, 0.1, TRIM, 'k');
  }
  k.wbox('stone', w, 0, L, 26.68, 26.84, -0.5, 0.08, TRIM, 'k');
  if (name) lettering(k, w, c, 23.75, name, 1.02, 0x8d8677, 0.02, 0.12);
}

function pavilions(k: HallKit): void {
  for (const p of PAV) {
    const [u0, u1, v0, v1] = p.r, i = 0.95;
    const side: WallRef = p.n > 0 ? { p0: [u0, v1], dir: DIR.S } : { p0: [u1, v0], dir: DIR.N };
    const end: WallRef = p.e > 0 ? { p0: [u1, v1], dir: DIR.E } : { p0: [u0, v0], dir: DIR.W };
    pavilion(k, side, u1 - u0, p.side, p.n < 0 ? 'stairs' : 'door');
    pavilion(k, end, v1 - v0, p.end, 'plain');
    // faces over the roofs next door
    const inU: WallRef = p.e > 0 ? { p0: [u0, v0], dir: DIR.W } : { p0: [u1, v1], dir: DIR.E }, inV: WallRef = p.n > 0 ? { p0: [u1, v0], dir: DIR.N } : { p0: [u0, v1], dir: DIR.S };
    k.wall(inU, v1 - v0, p.n < 0 || p.n > 0 ? 20 : 25, 26.8, [], { color: STONE, groundShade: 1 });
    k.wall(inV, u1 - u0, 25, 26.8, [], { color: STONE, groundShade: 1 });
    k.hpoly('roof', rect(u0, u1, v0, v1), [], 26.78, TRIM);
    // upper tier
    const t: [number, number, number, number] = [u0 + i, u1 - i, v0 + i, v1 - i];
    k.box('stone', t[0], t[1], 26.78, 28.6, t[2], t[3], STONE);
    k.box('stone', t[0] - 0.12, t[1] + 0.12, 28.45, 28.62, t[2] - 0.12, t[3] + 0.12, TRIM);
    k.hpoly('roof', rect(t[0] + 0.3, t[1] - 0.3, t[2] + 0.3, t[3] - 0.3), [], 28.64, PALE);
    if (k.detail === 0) for (const [a, b] of [[[t[0], t[3]], [t[1], t[3]]], [[t[1], t[3]], [t[1], t[2]]], [[t[1], t[2]], [t[0], t[2]]], [[t[0], t[2]], [t[0], t[3]]]] as [UV, UV][]) { const { w, len } = wallAB(a, b); gaps(k, w, 0, len, 0.42, 0.5, 28.05, 28.3, 0.015, CUT); }
    // the pair of steel stacks and dark machinery
    const su = p.e > 0 ? u1 - 4.0 : u0 + 4.0;
    for (const d of [-2.1, 2.1]) {
      const v = p.n > 0 ? v1 - 7.8 + d : v0 + 8.3 + d;
      k.column('metal', su, v, 28.6, 31.8, 0.82, 0.82, 0xc3c8ca, k.detail === 2 ? 6 : 14); k.hpoly('metal', Array.from({ length: 8 }, (_, j) => [su + 0.74 * Math.cos((j * Math.PI) / 4), v - 0.74 * Math.sin((j * Math.PI) / 4)] as UV), [], 31.75, 0x4a4d4f);
      if (k.detail === 0) for (const y of [29.4, 30.5, 31.6]) k.column('metal', su, v, y, y + 0.14, 0.88, 0.88, 0xaeb4b6, 14);
    }
    if (k.detail < 2) for (const v of [v0 + 2.6, v1 - 3.4]) k.box('metal', (u0 + u1) / 2 - 5, (u0 + u1) / 2 + 2, 28.6, 29.5, v, v + 1.2, 0xb2b7b8);
  }
}

/** Plain wall of a light well with a grid of sash windows. */
function wellWall(k: HallKit, w: WallRef, L: number, y0: number, y1: number, color: number, pitch = 3.6, storey = 4.1): void {
  const n = Math.max(1, Math.floor((L - 1) / pitch)), ops: HallOpening[] = [];
  for (let y = y0 + 1.2; y + 2 < y1 - 0.6; y += storey) for (const c of centres(n, L / 2, pitch)) ops.push({ s0: c - 0.85, s1: c + 0.85, y0: y, y1: y + 2, depth: 0.2, panes: [2, 2] });
  k.wall(w, L, y0, y1, k.detail === 2 ? [] : ops, { color, depth: 0.2, frameColor: DARK, litFraction: 0.4, groundShade: 1, blinds: 0.15 });
}

function roofs(k: HallKit): void {
  const y = 25.3;
  // ring of roofs round the wells
  for (const r of [[U0, U1, N + 0.4, -22], [U0, U1, 21, S - 0.4], [U1, 48.6, -22, 21], [-54.3, -34.5, -22, 21]]) k.hpoly('roof', rect(r[0], r[1], r[2], r[3]), [], y, ROOF);
  for (const [a, b] of [[[U0, -22], [U1, -22]], [[U1, 21], [U0, 21]]] as [UV, UV][]) { const { w, len } = wallAB(a, b); wellWall(k, w, len, 5.2, 25.9, STONE); }
  { const { w, len } = wallAB([U1, -22], [U1, 21]); wellWall(k, w, len, 5.2, 25.9, STONE); }
  { const { w, len } = wallAB([-34.5, 21], [-34.5, -22]); wellWall(k, w, len, 14, 25.9, STONE); }
  // parapet backs
  for (const [a, b, c, d] of [[U0, U1, N, N + 0.4], [U0, U1, S - 0.4, S], [48.6, 49, -22, 21], [-54.7, -54.3, -22, 21], [U0, U1, -22.3, -22], [U0, U1, 21, 21.3], [U1, U1 + 0.3, -22, 21], [-34.8, -34.5, -22, 21]]) k.box('stone', a, b, 25.2, TOP, c, d, STONE, 'b');
  // west roof machinery
  k.box('stone', -54, -45.6, y, 32.2, -8.8, 6.2, 0xc9c6bd); k.box('stone', -54, -46.4, y, 31.8, -21.5, -15.6, 0xc9c6bd); k.box('stone', -43.8, -36, y, 30.8, 7.6, 12.6, 0xbcc0c1); k.box('metal', -44, -35, y, 26.3, -14, 6, 0xc4ccd2);
  if (k.detail < 2) for (const v of [-19, -11, 2, 15]) k.box('metal', 40, 44.5, y, y + 0.8, v, v + 3.4, 0xc7cbca);
  // light wells: floor of the west one, the court of the east one
  k.hpoly('roof', rect(-34.5, -9.5, -22, 21), [], 14.45, ROOF);
  k.hpoly('paving', rect(3.5, U1, -22, 21), [], 5.7, PAVE);
  for (const [v0, v1] of [[-22, -9], [7.5, 21]]) {
    // blocks in the corners of the wells
    const s: [UV, UV][] = [[[3.5, v1], [18, v1]], [[18, v1], [18, v0]], [[18, v0], [3.5, v0]]];
    for (const [a, b] of s) { const { w, len } = wallAB(a, b); wellWall(k, w, len, 5.2, 19.1, WELL, 4.2); }
    k.hpoly('roof', rect(3.5, 18, v0, v1), [], 19.1, 0xc59f9a);
    k.box('stone', -24, -9.5, 14.4, 19.1, v0 + 0.2, v1 - 0.2, WELL); k.box('stone', -22, -10.6, 19.1, 23.2, v0 + 1.2, v1 - 1.2, 0xcfcfca);
    if (k.detail === 0) for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) k.box('metal', -20.6 + i * 3.4, -18.4 + i * 3.4, 23.2, 23.9, v0 + 2.6 + j * 4.4, v0 + 5.2 + j * 4.4, 0xa9b0b4);
  }
  if (k.detail === 0) for (const [u, v] of [[22, -17], [26, -13], [23, 16], [27, 12], [13, -3], [20, 1]]) { k.column('stone', u, v, 5.7, 6.2, 0.8, 0.9, TRIM, 12); k.littleTree(u, v, 6.1, 3.2, 1.1, 0x6d8a45); }

  // ---- the cross wing with the glass-roofed atrium
  const c = { u0: -9.6, u1: 3.5, v0: -34.3, v1: 32.7, h: 29.5 }, g0 = -5.5, g1 = 3.9, vm = (g0 + g1) / 2;
  for (const [a, b, e] of [[[c.u1, c.v1], [c.u1, c.v0], 1], [[c.u0, c.v0], [c.u0, c.v1], -1]] as [UV, UV, number][]) {
    const { w, len } = wallAB(a, b), S0 = (v: number) => (e > 0 ? c.v1 - v : v - c.v0), span = (p: number, q: number) => [Math.min(S0(p), S0(q)), Math.max(S0(p), S0(q))] as const;
    const base = e > 0 ? 5.2 : 14, ops: HallOpening[] = [];
    const [a0, a1] = span(g0, g1); // glazed gable bay
    ops.push({ s0: a0, s1: a1, y0: 26.2, y1: 29.5, depth: 0.1, panes: [8, 3], lit: true, frame: 'frame' });
    ops.push({ s0: a0 + 1.2, s1: a1 - 1.2, y0: base + 1, y1: 24.6, depth: 0.2, panes: [6, e > 0 ? 10 : 6], lit: true });
    if (k.detail < 2) for (const [p, q] of [[g0 - 2.6, g0 - 0.8], [g1 + 0.8, g1 + 2.6]]) { const [s0, s1] = span(p, q); for (let y = base + 1.4; y < 23; y += 4.1) ops.push({ s0, s1, y0: y, y1: y + 1.9, depth: 0.2, panes: [2, 2] }); ops.push({ s0, s1, y0: 26.4, y1: 28.0, depth: 1.2, fill: 'none' }); }
    k.wall(w, len, e > 0 ? 5.2 : 14, c.h, ops, { color: 0xd6cfc0, depth: 0.2, frameColor: 0xe6e6e2, groundShade: 1 });
  }
  for (const [a, b] of [[[c.u0, c.v1], [c.u1, c.v1]], [[c.u1, c.v0], [c.u0, c.v0]]] as [UV, UV][]) { const { w, len } = wallAB(a, b); k.wall(w, len, 25, c.h, [{ s0: 1.3, s1: len - 1.3, y0: 26.9, y1: 28.6, fill: 'none', depth: 0.3 }], { color: 0xc9c5b9, groundShade: 1 }); if (k.detail === 0) for (let y = 27.0; y < 28.6; y += 0.22) k.wbox('stone', w, 1.3, len - 1.3, y, y + 0.08, -0.25, -0.05, 0x9b978b, ''); }
  k.hpoly('roof', rect(c.u0, c.u1, c.v0, g0), [], 29.3, ROOF); k.hpoly('roof', rect(c.u0, c.u1, g1, c.v1), [], 29.3, ROOF);
  if (k.detail < 2) for (const [a, b, d, e] of [[c.u0, c.u1, c.v0, c.v0 + 0.5], [c.u0, c.u1, c.v1 - 0.5, c.v1], [c.u0, c.u0 + 0.5, c.v0, g0], [c.u0, c.u0 + 0.5, g1, c.v1], [c.u1 - 0.5, c.u1, c.v0, g0], [c.u1 - 0.5, c.u1, g1, c.v1]]) k.box('stone', a, b, 29.2, 29.55, d, e, 0xdedbd2);
  k.box('stone', -6.4, 0.4, 29.3, 31.0, 13.2, 17.6, 0xbdbab1);
  const ridge = 31.7;
  for (const s of [-1, 1]) {
    const ve = s < 0 ? g0 : g1, q: V3[] = [[c.u0, 29.4, ve], [c.u1, 29.4, ve], [c.u1, ridge, vm], [c.u0, ridge, vm]];
    k.upPoly('glass', q, 0xffffff);
    if (k.detail === 0) { for (let i = 0; i <= 10; i++) { const u = c.u0 + ((c.u1 - c.u0) * i) / 10; k.upPoly('metal', [[u - 0.04, 29.46, ve], [u + 0.04, 29.46, ve], [u + 0.04, ridge + 0.06, vm], [u - 0.04, ridge + 0.06, vm]], 0xe8e8e4); } for (const f of [0.02, 0.35, 0.68, 0.98]) { const y0 = 29.46 + (ridge - 29.4) * f, v = ve + (vm - ve) * f; k.upPoly('metal', [[c.u0, y0, v - 0.04], [c.u1, y0, v - 0.04], [c.u1, y0 + 0.03, v + 0.04], [c.u0, y0 + 0.03, v + 0.04]], 0xe8e8e4); } }
  }
  for (const [u, e] of [[c.u0, -1], [c.u1, 1]]) { const t: V3[] = [[u, 29.4, g0], [u, 29.4, g1], [u, ridge, vm]]; k.poly('glass', e > 0 ? t.slice().reverse() : t, 0xffffff); }
}

/** Auditorium wall panel: windows between reeded strips, bull's heads, medallions, cornice. */
function audWall(k: HallKit, a: UV, b: UV, wins: number[], strips: number[]): void {
  const { w, len } = wallAB(a, b);
  k.wall(w, len, 3.2, 15.6, wins.map((c) => ({ s0: c - 0.8, s1: c + 0.8, y0: 8.0, y1: 13.4, depth: 0.45, panes: [3, 7] as [number, number], lit: true })), { color: STONE, depth: 0.45, frameColor: DARK, groundShade: 0.95 });
  k.wbox('stone', w, -0.02, len + 0.02, 15.2, 15.62, -0.4, 0.34, TRIM, 'k'); k.wbox('stone', w, 0, len, 14.55, 15.2, 0, 0.12, TRIM, 'k'); k.wbox('stone', w, 0, len, 5.0, 5.12, 0, 0.1, TRIM, 'k');
  if (k.detail === 2) return;
  if (k.detail === 0) { gaps(k, w, 0, len, 0.5, 0.5, 14.95, 15.12, 0.13, CUT); gaps(k, w, 0, len, 0.6, 0.5, 5.2, 5.5, 0.012, 0xb4ae9f); }
  for (const s of strips) {
    k.wbox('stone', w, s - 0.45, s + 0.45, 7.7, 13.5, 0, 0.07, TRIM, 'b'); k.wbox('stone', w, s - 0.55, s + 0.55, 13.3, 13.5, 0, 0.14, TRIM, 'k');
    if (k.detail === 0) { gaps(k, w, s - 0.4, s + 0.4, 0.2, 0.4, 8.0, 13.2, 0.08, 0xb4ae9f); k.wbox('stone', w, s - 0.2, s + 0.2, 13.6, 14.35, 0, 0.14, TRIM, 'k'); k.wbox('stone', w, s - 0.34, s + 0.34, 14.05, 14.25, 0, 0.18, TRIM, 'k'); }
  }
  if (k.detail === 0) for (const c of wins) { medallion(k, w, c, 6.7, 0.5, STONE, CUT); for (const d of [-0.95, 0.95]) k.panel('stone', w, c + d - 0.12, c + d + 0.12, 6.2, 7.25, 0.012, 0xb4ae9f); }
}

function auditorium(k: HallKit): void {
  const P = PORT, m = (p: UV): UV => [p[0], -p[1]];
  const C = CURVE;
  for (const n of [false, true]) {
    const seg = (i: number) => { const a = n ? m(C[i]) : C[i], b = n ? m(C[i + 1]) : C[i + 1]; return n ? ([a, b] as const) : ([b, a] as const); };
    const L = (i: number) => Math.hypot(C[i][0] - C[i + 1][0], C[i][1] - C[i + 1][1]);
    audWall(k, seg(0)[0], seg(0)[1], [L(0) / 2], [0.5, L(0) - 0.5]);
    audWall(k, seg(1)[0], seg(1)[1], [L(1) / 2], [0.5, L(1) - 0.5]);
    audWall(k, seg(2)[0], seg(2)[1], [L(2) / 2], [1.0, 2.2, L(2) - 2.2, L(2) - 1.0]);
    // long sides back to the main block
    const v = n ? -21.5 : 21.5, a: UV = [49, v], b: UV = [70.1, v];
    audWall(k, n ? b : a, n ? a : b, [4.2, 10.5, 16.8], [1.0, 2.2, 6.6, 8.0, 13.0, 14.4, 18.9, 20.1]);
  }
  const roof: UV[] = [[49, -21.5], ...C.slice().reverse().map(m), ...C, [49, 21.5]];
  k.hpoly('roof', orient(roof), [], 14.75, ROOF);
  for (const [v0, v1] of [[-21.2, -11.5], [11.5, 21.2]]) { k.box('roof', 49, 69.4, 14.6, 15.1, v0, v1, PALE); if (k.detail < 2) for (let i = 0; i < 4; i++) k.box('metal', 52 + i * 4, 53.4 + i * 4, 15.1, 15.9, v0 + 2, v1 - 2, 0xd4d9dc); }
  // ---- portal
  const w: WallRef = { p0: [P.u1, P.v1], dir: DIR.E }, len = P.v1 - P.v0, c = len / 2;
  k.wall(w, len, 3.2, 16.8, [{ s0: c - 2.62, s1: c + 2.62, y0: 6.5, y1: 14.3, depth: 1.7, lit: true }], { color: STONE, groundShade: 0.96 });
  for (const [a, b] of [[[P.u0, P.v1], [P.u1, P.v1]], [[P.u1, P.v0], [P.u0, P.v0]]] as [UV, UV][]) { const s = wallAB(a, b); k.wall(s.w, s.len, 3.2, 16.8, [], { color: STONE, groundShade: 0.96 }); }
  { const s = wallAB([P.u0, P.v0], [P.u0, P.v1]); k.wall(s.w, s.len, 14, 16.8, [], { color: STONE, groundShade: 1 }); }
  k.box('stone', P.u0 - 0.3, P.u1 + 0.5, 16.75, 17.0, P.v0 - 0.5, P.v1 + 0.5, TRIM, '');
  const vm = (P.v0 + P.v1) / 2, e = P.u1 + 0.45, i0 = P.u0 - 0.2;
  for (const s of [-1, 1]) k.upPoly('stone', [[i0, 17.0, vm + s * (len / 2 + 0.4)], [e, 17.0, vm + s * (len / 2 + 0.4)], [e, 17.75, vm], [i0, 17.75, vm]], TRIM);
  k.poly('stone', [[e, 17.0, vm + len / 2 + 0.4], [e, 17.0, vm - len / 2 - 0.4], [e, 17.75, vm]], STONE); k.poly('stone', [[i0, 17.0, vm - len / 2 - 0.4], [i0, 17.0, vm + len / 2 + 0.4], [i0, 17.75, vm]], STONE);
  if (k.detail === 2) return;
  for (const s of [0.1, len - 0.1]) shell(k, w, s, 17.0, 0.42, 0.9, TRIM);
  k.wbox('stone', w, 0, len, 15.3, 15.42, 0, 0.08, TRIM, 'k');
  if (k.detail === 0) wings(k, w, c, 16.05, 2.9, 1.0, 0.02, TRIM, CUT);
  k.wbox('stone', w, c - 2.85, c + 2.85, 14.3, 15.2, 0, 0.12, TRIM, 'k');
  lettering(k, w, c, 14.62, 'CHAN SHUN AUDITORIUM', 0.2, 0x5d574c, 0.13, 0.14);
  for (const d of [-1, 1]) {
    if (k.detail === 0) { new Arch(k).ionicColumn(P.u1 - 0.55, vm + d * 2.06, 6.5, 14.3, 0.95, TRIM, Math.PI / 2); k.wbox('stone', w, c + d * 2.4 - 0.36, c + d * 2.4 + 0.36, 14.4, 15.1, 0, 0.16, TRIM, 'k'); } else k.column('stone', P.u1 - 0.55, vm + d * 2.06, 6.5, 14.3, 0.46, 0.42, TRIM, 8);
    k.box('stone', P.u1, 77.2, 3.4, 6.65, vm + d * 3.65 - 0.95, vm + d * 3.65 + 0.95, STONE);
    k.box('stone', P.u1, 77.3, 6.4, 6.7, vm + d * 3.65 - 1.0, vm + d * 3.65 + 1.0, TRIM);
  }
  k.wbox('metal', w, c - 2.62, c - 1.55, 6.5, 14.3, -1.68, -1.5, BRONZE, 'b'); k.wbox('metal', w, c + 1.55, c + 2.62, 6.5, 14.3, -1.68, -1.5, BRONZE, 'b');
  if (k.detail === 0) diamonds(k, w, c - 1.55, c + 1.55, 10.2, 14.3, -1.5, 0.62, 0.07, 0x57534c);
  for (const y of [6.5, 8.9, 10.05]) k.wbox('metal', w, c - 1.55, c + 1.55, y, y + 0.16, -1.68, -1.52, BRONZE, 'b');
  for (const d of [-1.55, -0.55, 0.45, 1.43]) k.wbox('metal', w, c + d, c + d + 0.12, 6.5, 10.2, -1.68, -1.52, BRONZE, 'b');
  // steps, the lowest ones wider
  for (let i = 1; i < 12; i++) { const a = 75.1 + (i - 1) * 0.31, hw = i > 7 ? 2.7 + (i - 7) * 0.75 : 2.7; k.box('stone', a, a + 0.31, 3.6, 6.5 - i * 0.165, vm - hw, vm + hw, i % 2 ? 0xb6ada0 : 0xc0b8ab); if (i > 7) k.box('stone', 77.2, a, 3.6, 6.5 - i * 0.165, vm - hw, vm + hw, 0xb6ada0); }
  k.box('stone', P.u1 - 1.7, 75.1, 3.6, 6.5, vm - 2.65, vm + 2.65, 0xb6ada0);
  for (const d of [-0.75, 0.75]) if (k.detail === 0) for (const y of [0.45, 0.9]) { const q: V3[] = [[75.2, 6.5 + y, vm + d - 0.025], [78.4, 4.75 + y, vm + d - 0.025], [78.4, 4.75 + y, vm + d + 0.025], [75.2, 6.5 + y, vm + d + 0.025]]; k.upPoly('metal', q, BRONZE); for (const z of [-0.025, 0.025]) k.poly('metal', z > 0 ? [[75.2, 6.45 + y, vm + d + z], [78.4, 4.7 + y, vm + d + z], [78.4, 4.75 + y, vm + d + z], [75.2, 6.5 + y, vm + d + z]] : [[75.2, 6.5 + y, vm + d + z], [78.4, 4.75 + y, vm + d + z], [78.4, 4.7 + y, vm + d + z], [75.2, 6.45 + y, vm + d + z]], BRONZE); }
}

function eastWest(k: HallKit): void {
  // east wall over the auditorium: a row of round-headed windows
  const w: WallRef = { p0: [49, 21], dir: DIR.E }, L = 43;
  k.wall(w, L, 14, TOP, centres(18, L / 2, 2.33).map((c) => ({ s0: c - 0.5, s1: c + 0.5, y0: 17.1, y1: 21.8, arch: true, depth: 0.35, panes: [2, 6] as [number, number] })), { color: STONE, depth: 0.35, frameColor: DARK, groundShade: 1, litFraction: 0.5 });
  k.wbox('stone', w, 0, L, 16.75, 16.95, 0, 0.12, TRIM, 'k');
  head(k, w, L, centres(19, L / 2, PITCH / 2));
  // west wall and the low wing
  const x: WallRef = { p0: [-54.7, -22], dir: DIR.W };
  k.wall(x, 43, 14, TOP, centres(9, 21.5, 4.37).map((c) => ({ s0: c - 0.88, s1: c + 0.88, y0: 18.6, y1: 21.6, depth: 0.28, panes: [4, 4] as [number, number] })), { color: STONE, depth: 0.28, frameColor: DARK, groundShade: 1 });
  head(k, x, 43, centres(19, 21.5, PITCH / 2));
  const lw: [UV, UV][] = [[[-73.9, -21.6], [-73.9, 20.9]], [[-73.9, 20.9], [-54.7, 20.9]], [[-54.7, -21.6], [-73.9, -21.6]]];
  lw.forEach(([a, b], i) => {
    const { w: q, len } = wallAB(a, b), n = i ? 4 : 9;
    k.wall(q, len, -0.8, 15.4, centres(n, len / 2, 4.5).flatMap((c, j) => (i === 0 && j === 5 ? [] : [{ s0: c - 1.0, s1: c + 1.0, y0: 7.2, y1: 12.8, depth: 0.4, panes: [3, 7] as [number, number] }])).concat(i === 0 ? [{ s0: 22.4, s1: 24.8, y0: 5.4, y1: 8.4, depth: 0.5, panes: [2, 2] as [number, number] }] : []), { color: STONE, depth: 0.4, frameColor: DARK, groundShade: 0.95 });
    k.wbox('stone', q, 0, len, 15.0, 15.45, -0.4, 0.3, TRIM, 'k'); k.wbox('stone', q, 0, len, 5.0, 5.2, 0, 0.1, TRIM, 'k');
  });
  k.hpoly('roof', rect(-73.5, -54.7, -21.2, 20.5), [], 14.8, ROOF);
  for (const [v0, v1] of [[-21.2, -12.4], [11.6, 20.5]]) k.box('roof', -72.5, -57.8, 14.6, 15.4, v0, v1, PALE);
  k.box('glass', -57.4, -55, 14.8, 15.3, -18, 18.5, 0xffffff);
  // bridge and level path to the Life Sciences Addition
  k.box('stone', -82.5, -54.7, 22.3, 22.75, 5.5, 9.0, TRIM, ''); k.box('stone', -82.5, -54.7, 19.0, 19.5, 5.5, 9.0, STONE, '');
  for (const [a, b] of [[[-82.5, 9.0], [-54.7, 9.0]], [[-54.7, 5.5], [-82.5, 5.5]]] as [UV, UV][]) { const s = wallAB(a, b); k.wall(s.w, s.len, 19.4, 22.4, centres(7, s.len / 2, 3.8).map((c) => ({ s0: c - 1.6, s1: c + 1.6, y0: 20.2, y1: 22.0, depth: 0.15, panes: [3, 1] as [number, number], lit: true })), { color: STONE, depth: 0.15, frameColor: DARK, groundShade: 1 }); }
  k.box('stone', -82.5, -73.9, 4.7, 5.3, -3.2, 5.2, 0xbdb6a8, '');
  for (const v of [-3.2, 4.95]) k.box('stone', -82.5, -73.9, 5.3, 6.3, v, v + 0.25, STONE);
}

const lowN = () => 3.15;
function outside(k: HallKit, ctx: LandmarkCtx): void {
  const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
  // ---- middle stairs, north and south, with stepped cheek walls and flat corner blocks
  for (const d of [-1, 1] as const) {
    const wall = d < 0 ? N : S, e = d < 0 ? 2.3 : 2.15, v = wall + d * 2.9;
    k.box('stone', UC - 6.2, UC + 6.2, 1.2, 4.62, Math.min(wall, v), Math.max(wall, v), STEP);
    flightV(k, UC - 6.2, UC + 6.2, v, d, 4.62, e, 0.335, 14);
    for (const s of [-1, 1]) {
      const a = UC + s * 7.05, bx = (y: number, p: number, q: number) => { const [m, n] = [wall + d * p, wall + d * q]; k.box('stone', a - 0.85, a + 0.85, 0.8, y, Math.min(m, n), Math.max(m, n), STONE); };
      bx(5.3, 0, 3.1); bx(4.6, 3.1, 4.9); bx(3.9, 4.9, 6.3);
      const b = UC + s * 10.9, lo = d < 0 ? 3.9 : 3.85; k.box('stone', b - 0.85, b + 0.85, 0.8, lo, Math.min(wall + d * 4.4, wall + d * 6), Math.max(wall + d * 4.4, wall + d * 6), STONE); k.box('stone', b - 0.85, b + 0.85, 0.8, lo - 0.7, Math.min(wall, wall + d * 4.4), Math.max(wall, wall + d * 4.4), STONE);
      handrail(k, UC + s * 2.1, v, d, 4.62, e, 4.4);
      if (k.detail === 0) for (const f of [0, 0.33, 0.66, 1]) k.column('metal', UC + s * 2.1 + 0.18, v + d * 4.4 * f, 4.62 + (e - 4.62) * f - 0.1, 4.62 + (e - 4.62) * f + 0.95, 0.11, 0.11, 0xb9c4d4, 8);
    }
    k.drape(g, UC - 12, UC + 12, Math.min(wall + d * 7.3, wall + d * 11), Math.max(wall + d * 7.3, wall + d * 11), 0.07, PAVE, 1.4);
    if (k.detail === 0) for (const i of [-1, 0, 1]) ctx.addLamp(F.x(UC + i * PITCH, wall + d * 0.6), BASE + 7.9, F.z(UC + i * PITCH, wall + d * 0.6), { intensity: 0.6 });
  }
  // north: the half-round terrace with its benches
  {
    const cu = UC, cv = -50, R = 7.6, n = 20, P = (r: number, i: number): V3 => { const a = Math.PI + (Math.PI * i) / n, u = cu + r * Math.cos(a), v = cv + r * Math.sin(a); return [u, Math.max(g(u, v) + 0.1, 2.42), v]; };
    k.drape((u, v) => Math.max(g(u, v) + 0.08, 2.42), cu - 12, cu + 12, -50, -47.2, 0, PAVE, 1.4);
    for (let i = 0; i < n; i++) for (const [a, b] of [[0, 2.6], [2.6, 5.2], [5.2, R]]) { const q = a ? [P(a, i), P(b, i), P(b, i + 1), P(a, i + 1)] : [P(0, i), P(b, i), P(b, i + 1)]; k.upPoly('paving', q, PAVE); }
    for (let i = 0; i < n; i++) { const a = P(R, i), b = P(R, i + 1); k.poly('stone', [[b[0], a[1] - 0.7, b[2]], [a[0], a[1] - 0.7, a[2]], a, b], STEP); }
    for (const s of [-1, 1]) { k.box('stone', cu + s * 8.6 - 2.3, cu + s * 8.6 + 2.3, 2.2, 2.95, -50.4, -49.5, TRIM); k.box('stone', cu + s * 6.7 - 0.45, cu + s * 6.7 + 0.45, 2.2, 2.95, -52.2, -49.5, TRIM); k.box('stone', cu + s * 14 - 2, cu + s * 14 + 2, 2.2, 3.0, -50.6, -49.8, TRIM); }
  }
  // north pavilions: broad stairs; south pavilions: a few steps to the basement door
  for (const p of PAV) {
    const [u0, u1, v0, v1] = p.r, c = (u0 + u1) / 2;
    if (p.n < 0) {
      const a = c - 5.0, b = c + 5.0, e = p.e > 0 ? 3.65 : 2.95;
      k.box('stone', a, b, 1, 5.62, v0 - 3.2, v0, STEP); flightV(k, a, b, v0 - 3.2, -1, 5.62, e, 0.46, 16);
      for (const s of [a - 0.6, b + 0.6]) k.box('stone', s - 0.6, s + 0.6, 1, 5.75, v0 - 9.2, v0, STONE);
      for (const s of [-1.8, 1.8]) handrail(k, c + s, v0 - 3.2, -1, 5.62, e, 6.9, 0x6a6c6b);
    } else {
      const e = g(c, v1 + 2.5);
      k.box('stone', c - 1.8, c + 1.8, e - 0.6, 1.35 + (p.e > 0 ? 0 : 0), v1, v1 + 1.3, STEP);
      if (e < 1.2) flightV(k, c - 1.8, c + 1.8, v1 + 1.3, 1, 1.35, e, 0.36, Math.max(2, Math.round((1.35 - e) / 0.16)));
      for (const s of [-2.2, 2.2]) k.box('stone', c + s - 0.35, c + s + 0.35, e - 0.8, Math.max(e + 0.5, 1.5), v1, v1 + 2.2, STONE);
    }
  }
}

const vlsb: Landmark = {
  id: 'valley-life-sciences',
  name: 'Valley Life Sciences Building',
  replaces: ['Valley Life Sciences Building'],
  views: [
    { name: 'VLSB north front', pos: at(-3.1, 4.5, -84), target: at(-3.1, 13.5, -37) },
    { name: 'Chan Shun Auditorium', pos: at(99, 9.4, 10), target: at(60, 13, -2) },
    { name: 'VLSB south front', pos: at(42, 5.2, 66), target: at(-6, 12.5, 35) },
  ],
  clearTrees: [{ x: F.x(UC, -44), z: F.z(UC, -44), r: 7 }, { x: F.x(UC, 40), z: F.z(UC, 40), r: 6 }, { x: F.x(-45.7, -42), z: F.z(-45.7, -42), r: 5 }, { x: F.x(39.6, -42), z: F.z(39.6, -42), r: 5 }, { x: F.x(76, 0), z: F.z(76, 0), r: 3 }, ...[[24, -13], [24, 0], [24, 12], [10, -1]].map(([u, v]) => ({ x: F.x(u, v), z: F.z(u, v), r: 8 }))],
  clearProps: [{ x: F.x(UC, -44), z: F.z(UC, -44), r: 9 }, { x: F.x(UC, 40), z: F.z(UC, 40), r: 7 }, { x: F.x(77, 0), z: F.z(77, 0), r: 4 }],
  build(ctx: LandmarkCtx) {
    const mats = hallMaterials(ctx, { bearing: (17.202 * Math.PI) / 180, slab: 2.4 });
    const lod = buildLevels('valley-life-sciences', F, 85, mats, (k) => {
      front(k, { p0: [U1, N], dir: DIR.N }, U1 - U0, lowN);
      front(k, { p0: [U0, S], dir: DIR.S }, U1 - U0, (c) => Math.min(3.2, 2.5 + Math.max(0, c - 18) * 0.03));
      pavilions(k); eastWest(k); auditorium(k); roofs(k); outside(k, ctx);
    }, 85, 210);

    const s = new Solids(ctx, new HallKit(F));
    s.box(U0, U1, N, -22, -2, TOP - 0.6); s.box(U0, U1, 21, S, -2, TOP - 0.6); s.box(U1, 49, -22, 21, -2, TOP - 0.6); s.box(-54.7, -34.5, -22, 21, -2, TOP - 0.6);
    for (const p of PAV) { const [u0, u1, v0, v1] = p.r; s.box(u0, u1, v0, v1, -2, 26.8); s.box(u0 + 0.95, u1 - 0.95, v0 + 0.95, v1 - 0.95, 26, 28.62); }
    s.box(-9.6, 3.5, -34.3, 32.7, -2, 29.3); s.box(-34.5, -9.5, -22, 21, -2, 14.45); s.box(3.5, U1, -22, 21, -2, 5.7);
    for (const [v0, v1] of [[-22, -9], [7.5, 21]]) { s.box(3.5, 18, v0, v1, 5, 19.1); s.box(-24, -9.5, v0, v1, 14, 19.1); s.box(-22, -10.6, v0 + 1.2, v1 - 1.2, 19, 23.2); }
    s.box(-54, -45.6, -8.8, 6.2, 25, 32.2); s.box(-54, -46.4, -21.5, -15.6, 25, 31.8); s.box(-43.8, -36, 7.6, 12.6, 25, 30.8);
    const aud: UV[] = [[49, -21.5], ...CURVE.slice().reverse().map(([u, v]) => [u, -v] as UV), ...CURVE, [49, 21.5]];
    s.prism(aud, -2, 14.8); s.box(PORT.u0, PORT.u1 - 1.7, PORT.v0, PORT.v1, 3, 17.2); s.box(PORT.u0, PORT.u1, PORT.v0, PORT.v1, 14.3, 17.2);
    for (const d of [-1, 1]) { const m = (PORT.v0 + PORT.v1) / 2; s.box(PORT.u1 - 1.8, PORT.u1, m + d * 3.6 - 1, m + d * 3.6 + 1, 3, 14.4); s.box(PORT.u1, 77.2, m + d * 3.65 - 0.95, m + d * 3.65 + 0.95, 3, 6.7); s.post(PORT.u1 - 0.55, m + d * 2.06, 0.5, 6, 14.3); }
    { const m = (PORT.v0 + PORT.v1) / 2; s.box(PORT.u1 - 1.8, 75.1, m - 2.65, m + 2.65, 3, 6.5); for (let i = 1; i < 12; i++) { const hw = i > 7 ? 2.7 + (i - 7) * 0.75 : 2.7; s.box(i > 7 ? 77.2 : 75.1, 75.1 + i * 0.31, m - hw, m + hw, 3, 6.5 - i * 0.165); s.box(75.1 + (i - 1) * 0.31, 75.1 + i * 0.31, m - 2.7, m + 2.7, 3, 6.5 - i * 0.165); } }
    s.box(-73.9, -54.7, -21.6, 20.9, -2, 14.8); s.box(-82.5, -54.7, 5.5, 9, 19, 22.75); s.box(-82.5, -73.9, -3.2, 5.2, 4.7, 5.3);
    for (const d of [-1, 1] as const) {
      const wall = d < 0 ? N : S, e = d < 0 ? 2.3 : 2.15, v = wall + d * 2.9, seg = (p: number, q: number) => [Math.min(wall + d * p, wall + d * q), Math.max(wall + d * p, wall + d * q)] as const;
      s.box(UC - 6.2, UC + 6.2, ...seg(0, 2.9), 1, 4.62); flightSolids(s, UC - 6.2, UC + 6.2, v, d, 4.62, e, 0.335, 14);
      for (const q of [-1, 1]) { const a = UC + q * 7.05; s.box(a - 0.85, a + 0.85, ...seg(0, 3.1), 0, 5.3); s.box(a - 0.85, a + 0.85, ...seg(3.1, 4.9), 0, 4.6); s.box(a - 0.85, a + 0.85, ...seg(4.9, 6.3), 0, 3.9); const b = UC + q * 10.9; s.box(b - 0.85, b + 0.85, ...seg(4.4, 6), 0, 3.9); }
    }
    for (const q of [-1, 1]) { s.box(UC + q * 8.6 - 2.3, UC + q * 8.6 + 2.3, -50.4, -49.5, 2, 2.95); s.box(UC + q * 14 - 2, UC + q * 14 + 2, -50.6, -49.8, 2, 3.0); }
    for (const p of PAV) {
      const [u0, u1, v0, v1] = p.r, c = (u0 + u1) / 2;
      if (p.n < 0) { const e = p.e > 0 ? 3.65 : 2.95; s.box(c - 5, c + 5, v0 - 3.2, v0, 1, 5.62); flightSolids(s, c - 5, c + 5, v0 - 3.2, -1, 5.62, e, 0.46, 16); for (const q of [-5.6, 5.6]) s.box(c + q - 0.6, c + q + 0.6, v0 - 9.2, v0, 1, 5.75); } else s.box(c - 1.8, c + 1.8, v1, v1 + 1.3, 0, 1.35);
    }
    return lod;
  },
};

export default vlsb;
