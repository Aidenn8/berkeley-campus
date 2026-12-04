/**
 * Wheeler Hall (1917, John Galen Howard): a square granite block round a light court, with an Ionic gallery over nine
 * arched doors on the south, four projecting corner blocks and dormers cut into tile slopes on the other sides.
 *
 * Evidence
 * - Wikipedia "Wheeler Hall" and its National Register text: opened 1917, steel frame, seven bay colonnade over a
 *   rusticated base with nine arched entrances, pavilions with paired pilasters and tall arched windows, six urns.
 * - Plan: OSM w1410826203 (axis -16.6 deg, entrances, south steps) and the aerial image (dormers, terrace, court).
 * - Heights above 87.08 m from the 2021 lidar surface: south terrace 2.7, main cornice 18.6, attic 22.2 (its side walls
 *   run back 9 m), flat roof 21.2 behind 5.2 m deep slopes, court roofs 17.5 and 11.4 to 13.9, stair towers 23.9, the
 *   north flight from 0.0 up to 2.8.
 * - South front (doors set deep in plain arches with a small fanlight, pedimented three-light frame in the big arched
 *   windows, shelves with garlands between the gallery windows, balconies, iron rails): Commons "Wheeler Hall -
 *   panoramio", four Flickr views and the photos on the campus access office's page for the building.
 * - East front and north-east block (seven bays, paired pilasters either side of one column of windows, dormers cut
 *   into the slope behind a copper gutter), court and roof: Commons "UC-Berkeley-025-wheeler-hall-and-library" and
 *   "UC-Berkeley-010-campanile-way-from-sather-tower". North front (banded ground floor, eleven wide windows, the
 *   outside stair): Commons "Period car at UC Berkeley campus ..." (2022) and the same tower views; the bays follow
 *   the eleven dormers of the aerial.
 * Approximate: the west front and its corner blocks repeat the east ones (trees hide them in every photo found).
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import type { XZ } from '../../data/types';
import { Arch, DIR, Frame, HallKit, PAL, buildLevels, hallMaterials, wallAB, type HallOpening, type V3, type WallRef } from '../halls/kit';
import { ashlar, console as bracket } from '../halls/classic';
import { Kit } from './kit';

// ---- plan (local metres; +u ~ east, +v ~ south) -------------------------------------------------------
const C0 = -0.3; // symmetry axis of the south front (measured from the urns and pavilions)
const HALF = 31.8; // end blocks, east and west faces
const REC = 28.9; // recessed middle of the east and west faces
const REC_N = -16.3, REC_S = 15.3; // v extent of the recess
const VN = -28.0; // north wall
const VS_BLOCK = 27.0; // south face of the corner blocks
const VS_PAV = 28.55; // pavilion fronts
const VS_ARC = 28.3; // arcade and entablature front
const V_GAL = 25.9; // gallery wall behind the columns
const V_COL = 27.75; // column centre line
const V_ATT = 27.35; // attic face over the colonnade
const ATT_BACK = 18.6; // the pavilions' attic walls run back to here
const PAV_IN = 14.1, PAV_OUT = 22.7;
const BAY = 4.15;
const COURT = { u0: -15.0, u1: 14.75, v0: -14.75, v1: 15.75 };

// ---- heights above the footprint base -----------------------------------------------------------------
const TERR = 2.7; // south terrace and door sills
const RUST_TOP = 7.8;
const PLINTH = 8.5;
const COL_TOP = 16.0;
const CORNICE = 18.6;
const ATTIC = 22.2;
const DECK = 21.2;
const BAND_D = 5.2;
const SLOPE = (DECK - CORNICE) / BAND_D;

const G = PAL.granite;
const GW = 0xdcd6c9;
const JOINT = 0xb2ab9d;
const SASH = 0xd9d6cb;
const LEAF = 0xa4693c;
const LITE = 0xc9c8c4;
const NORTH_STAIR = { u0: -20.7, u1: -17.4, v0: -34.9, v1: -30.0, top: 2.82 };

/** The outline walked with the outside on the left (north front east -> west, then down the west side...). */
function outline(): [number, number][] {
  const U = (x: number) => C0 + x;
  return [
    [U(HALF), VN], [U(-HALF), VN], [U(-HALF), REC_N], [U(-REC), REC_N], [U(-REC), REC_S], [U(-HALF), REC_S],
    [U(-HALF), VS_BLOCK], [U(-PAV_OUT), VS_BLOCK], [U(-PAV_OUT), VS_PAV], [U(PAV_OUT), VS_PAV],
    [U(PAV_OUT), VS_BLOCK], [U(HALF), VS_BLOCK], [U(HALF), REC_S], [U(REC), REC_S], [U(REC), REC_N], [U(HALF), REC_N],
  ];
}

// Frame of the shipped data (checked against the footprint in the test) for static views.
const F0 = new Frame(-116.86, 84.345, (-16.571 * Math.PI) / 180, 87.08);
const at = (u: number, h: number, v: number): [number, number, number] => [F0.x(u, v), F0.base + h, F0.z(u, v)];

const views: LandmarkView[] = [
  { name: 'Wheeler from the south plaza', pos: at(-14.8, 3, 46.8), target: at(2, 11, 27) },
  { name: 'Wheeler from Campanile Way', pos: at(88, 8.2, -41), target: at(0, 8, -33) },
  { name: 'colonnade close-up', pos: at(9, 4.0, 41), target: at(-2, 12.5, 27) },
  { name: 'golden hour on the south front', pos: at(-12, 1.7, 68), target: at(-2, 11, 27) },
];

const U = (x: number) => C0 + x;
const OUT = outline();
const N = OUT.length;
const convex = (i: number): boolean => {
  const a = OUT[(i - 1 + N) % N], p = OUT[i % N], c = OUT[(i + 1) % N];
  const d1 = [p[0] - a[0], p[1] - a[1]], d2 = [c[0] - p[0], c[1] - p[1]];
  return d1[0] * d2[1] - d1[1] * d2[0] < 0;
};
// edges 7 (pavilion return), 8 (south middle) and 9 are built by hand
const banded = (i: number): boolean => i !== 7 && i !== 8 && i !== 9;
const BLOCKS = new Set([1, 5, 11, 15]); // outer faces of the corner blocks
/** Window axes of a plain front (s along the edge). */
function axes(i: number, len: number): number[] {
  if (i === 0) return [-23.7, -18.2, -12.45, -8.3, -4.15, 0, 4.15, 8.3, 12.45, 18.2, 23.7].map((u) => len / 2 + u);
  if (i === 3 || i === 13) return [-3, -2, -1, 0, 1, 2, 3].map((j) => len / 2 + (i === 3 ? 0.5 : -0.5) + j * 4.55);
  if (BLOCKS.has(i)) return [len / 2];
  return len > 5 ? [len / 2 - 2.2, len / 2 + 2.2] : [];
}

/** Shelf on brackets with a garland under it, over a first-floor window. */
function shelf(k: HallKit, w: WallRef, s: number, y: number, half: number, color = GW): void {
  k.wbox('stone', w, s - half - 0.3, s + half + 0.3, y + 0.12, y + 0.34, 0, 0.36, color, 'k');
  if (k.detail === 2) return;
  k.wbox('stone', w, s - half - 0.2, s + half + 0.2, y, y + 0.12, 0, 0.24, color, 'k');
  if (k.detail === 0) for (const e of [-1, 1]) bracket(k, w, s + e * (half + 0.05), y, 0.4, 0.2, 0.2, color);
  if (k.detail === 0) swag(k, w, s, y - 0.2, half * 0.8, 0.28, 0.03);
}

/** Garland: a sagging strip between two knots. */
function swag(k: HallKit, w: WallRef, s: number, y: number, half: number, sag: number, out: number): void {
  const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz * out, nz = dx * out, c = 0xa69f90, n = 6;
  const P = (t: number, yy: number): V3 => [px + dx * t + nx, yy, pz + dz * t + nz];
  const f = (i: number) => { const x = (i / n) * 2 - 1; return [s + x * half, y - sag * (1 - x * x)] as const; };
  for (let i = 0; i < n; i++) { const [a, ya] = f(i), [b, yb] = f(i + 1), t = 0.05 + 0.05 * (1 - Math.abs((i + 0.5) / n - 0.5) * 2); k.quad('stone', P(a, ya - t), P(b, yb - t), P(b, yb + t), P(a, ya + t), c); }
  for (const e of [-1, 1]) k.wbox('stone', w, s + e * half - 0.08, s + e * half + 0.08, y - 0.22, y + 0.1, 0, out + 0.02, c, 'k');
}

/** North, east and west fronts and the corner blocks. */
function plainFronts(k: HallKit, A: Arch): void {
  for (let i = 0; i < N; i++) {
    if (!banded(i)) continue;
    const { w, len } = wallAB(OUT[i], OUT[(i + 1) % N]);
    const ax = axes(i, len), ops: HallOpening[] = [], block = BLOCKS.has(i);
    const north = i === 0, half = north ? 1.1 : 0.95;
    for (const [j, s] of ax.entries()) {
      const door = north && j === 1, side = north && j === 9; // seen from outside, s runs east to west
      if (door) ops.push({ s0: s - 0.95, s1: s + 0.95, y0: 2.7, y1: 5.6, fill: 'none', depth: 0.5 });
      else if (side) ops.push({ s0: s - 0.95, s1: s + 0.95, y0: NORTH_STAIR.top, y1: 5.9, fill: 'none', depth: 0.5 });
      else ops.push({ s0: s - half, s1: s + half, y0: 4.25, y1: 7.15, panes: [4, 4], sill: true });
      ops.push({ s0: s - half, s1: s + half, y0: 8.75, y1: 11.45, panes: [4, 4], sill: true });
      ops.push({ s0: s - half, s1: s + half, y0: 12.65, y1: 15.35, panes: [4, 4], sill: true });
    }
    if (north) ops.push({ s0: len / 2 + 15.9 - 0.9, s1: len / 2 + 15.9 + 0.9, y0: 0.05, y1: 2.5, fill: 'none', depth: 0.6 });
    k.wall(w, len, -2.2, CORNICE, ops, { color: G, depth: 0.4, litFraction: 0.4, frameColor: SASH, blinds: 0.35, blindColor: 0xd8d2bf, groundShade: 0.93 });
    for (const op of ops) if (op.fill === 'none') {
      const s = (op.s0 + op.s1) / 2, y1 = Math.min(op.y1 - 0.55, op.y0 + 2.4), b = -(op.depth ?? 0.4) + 0.02;
      k.panel('wood', w, op.s0 + 0.05, op.s1 - 0.05, op.y0, y1, b, LEAF);
      if (k.detail < 2) { for (const e of [-1, 1]) k.panel('glass', w, s + e * 0.45 - 0.28, s + e * 0.45 + 0.28, op.y0 + 1.0, y1 - 0.2, b + 0.01, 0xffffff); k.panel('wood', w, s - 0.02, s + 0.02, op.y0, y1, b + 0.015, 0x4a3018); }
      if (op.y1 - y1 > 0.3) k.panel('glass', w, op.s0 + 0.05, op.s1 - 0.05, y1 + 0.14, op.y1, b, 0xffffff);
    }
    const long = len > 5, cut = (a: number, b: number) => ops.some((o) => o.fill === 'none' && o.s0 < b && o.s1 > a);
    if (long && k.detail === 0) { A.rustication(w, 0.02, len - 0.02, 1.9, RUST_TOP - 0.15, 0.58, ops, GW, 0.05); ashlar(k, w, 0, len, PLINTH, COL_TOP, 0.62, 1.7, ops, JOINT); }
    else if (long && k.detail === 1) for (let y = 2.5; y < 7.5; y += 1.16) k.panel('stone', w, 0, len, y, y + 0.05, 0.01, 0x8f887b);
    if (!north) A.band(w, 0, len, 0.2, 1.9, 0.1, 0xc9c2b4, convex(i) || convex(i + 1));
    else for (const [a, b] of [[0, 12.3], [14.9, 46.5], [51.2, len]]) if (!cut(a, b)) k.wbox('stone', w, a, b, -2.2, 1.9, 0, 0.1, 0xc9c2b4, 'k');
    A.band(w, 0, len, RUST_TOP - 0.1, RUST_TOP + 0.25, 0.16, GW);
    if (k.detail < 2) A.band(w, 0, len, RUST_TOP + 0.25, PLINTH, 0.08, G);
    A.band(w, 0, len, COL_TOP, COL_TOP + 0.55, 0.06, G);
    A.cornice(w, 0, len, CORNICE, G, 1, 0.68, len > 4 && k.detail < 2);
    A.gutter(w, 0, len, CORNICE, 0.5);
    if (block) {
      for (const e of [-1, 1]) for (const d of [1.95, 3.15]) A.pilaster(w, len / 2 + e * d, 0.86, PLINTH, COL_TOP, 0.2, G, k.detail === 0);
      shelf(k, w, len / 2, 11.65, 0.95);
    } else if (i === 3 || i === 13) for (const j of [1, 3, 5]) shelf(k, w, ax[j], 11.65, 0.95);
  }
}

/** A deep plain arch with two oak leaves under a small fanlight, its wedge stones and key. */
function arcade(k: HallKit, A: Arch, w: WallRef, L: number, y1: number, centresS: number[], wallOps: HallOpening[] = [], top = y1): void {
  const ops: HallOpening[] = centresS.map((s) => ({ s0: s - 1.12, s1: s + 1.12, y0: TERR, y1: TERR + 4.15, arch: true, fill: 'blind', depth: 1.15 }));
  const all = [...ops, ...wallOps];
  k.wall(w, L, -1.6, top, all, { color: G, depth: 0.5, frameColor: SASH, litFraction: 1, groundShade: 0.94 });
  if (k.detail === 0) A.rustication(w, 0, L, TERR + 1.2, RUST_TOP, 0.56, ops, GW, 0.06);
  const b = -1.12;
  for (const s of centresS) {
    k.panel('wood', w, s - 0.95, s + 0.95, TERR, TERR + 2.5, b, LEAF);
    if (k.detail < 2) {
      for (const e of [-1, 1]) {
        k.panel('glass', w, s + e * 0.46 - 0.3, s + e * 0.46 + 0.3, TERR + 1.0, TERR + 2.3, b + 0.012, 0xffffff);
        if (k.detail === 0) { k.panel('wood', w, s + e * 0.46 - 0.02, s + e * 0.46 + 0.02, TERR + 1.0, TERR + 2.3, b + 0.02, LEAF); for (const y of [1.43, 1.87]) k.panel('wood', w, s + e * 0.46 - 0.3, s + e * 0.46 + 0.3, TERR + y - 0.02, TERR + y + 0.02, b + 0.02, LEAF); k.panel('wood', w, s + e * 0.46 - 0.3, s + e * 0.46 + 0.3, TERR + 0.2, TERR + 0.75, b + 0.012, 0x8f5a32); }
      }
      k.panel('wood', w, s - 0.015, s + 0.015, TERR, TERR + 2.5, b + 0.02, 0x3f2a18);
      k.wbox('stone', w, s - 1.12, s + 1.12, TERR + 2.5, TERR + 2.78, b - 0.02, b + 0.1, GW, 'k');
      fan(k, w, s, TERR + 2.8, 0.72, b + 0.02);
      if (k.detail === 0) wedges(k, w, s, TERR + 4.15 - 1.12, 1.12);
    }
  }
}

function fan(k: HallKit, w: WallRef, s: number, y: number, r: number, out: number): void {
  const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx;
  const P = (t: number, yy: number, o = out): V3 => [px + dx * t + nx * o, yy, pz + dz * t + nz * o];
  const n = 8;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI, b = ((i + 1) / n) * Math.PI; k.poly('glass', [P(s, y), P(s + Math.cos(a) * r, y + Math.sin(a) * r), P(s + Math.cos(b) * r, y + Math.sin(b) * r)], 0xffffff); }
  if (k.detail > 0) return;
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI, c = Math.cos(a), q = Math.sin(a), t = 0.02; k.quad('frame', P(s - q * -t, y - c * t, out + 0.012), P(s + c * r + q * t, y + q * r - c * t, out + 0.012), P(s + c * r - q * t, y + q * r + c * t, out + 0.012), P(s - q * t, y + c * t, out + 0.012), SASH); }
}

/** Radiating joints of an arch's wedge stones and a plain key. */
function wedges(k: HallKit, w: WallRef, s: number, ys: number, r: number): void {
  const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz * 0.075, nz = dx * 0.075;
  const P = (t: number, yy: number): V3 => [px + dx * t + nx, yy, pz + dz * t + nz];
  for (let i = 1; i < 10; i++) {
    const a = (i / 10) * Math.PI, c = Math.cos(a), q = Math.sin(a), R = r + 0.72, t = 0.016;
    k.quad('stone', P(s + c * r + q * t, ys + q * r - c * t), P(s + c * R + q * t, ys + q * R - c * t), P(s + c * R - q * t, ys + q * R + c * t), P(s + c * r - q * t, ys + q * r + c * t), 0x8b8477);
  }
}

function southFront(k: HallKit, A: Arch): void {
  const full = k.detail === 0;
  // pavilions
  for (const side of [-1, 1] as const) {
    const u0 = side < 0 ? U(-PAV_OUT) : U(PAV_IN);
    const w: WallRef = { p0: [u0, VS_PAV], dir: DIR.S };
    const L = PAV_OUT - PAV_IN, mid = L / 2;
    const ops: HallOpening[] = [
      { s0: mid - 1.35, s1: mid + 1.35, y0: 8.15, y1: 15.25, arch: true, panes: [4, 8], depth: 0.75, lit: true },
      { s0: mid - 0.75, s1: mid + 0.75, y0: 19.35, y1: 20.95, panes: [4, 3], frame: 'frame' },
    ];
    arcade(k, A, w, L, RUST_TOP, [mid], ops, ATTIC);
    A.band(w, 0, L, RUST_TOP, RUST_TOP + 0.3, 0.26, GW);
    A.band(w, 0, L, RUST_TOP + 0.3, PLINTH, 0.18, G);
    ashlar(k, w, 0, L, PLINTH, COL_TOP, 0.62, 1.7, ops, JOINT);
    ashlar(k, w, 0, L, CORNICE + 0.4, ATTIC - 0.5, 0.6, 1.7, ops, JOINT);
    for (const s of [0.62, 1.82, L - 1.82, L - 0.62]) A.pilaster(w, s, 0.92, PLINTH, COL_TOP, 0.24, G, full);
    A.band(w, 0, L, COL_TOP, COL_TOP + 0.65, 0.12, G);
    A.cornice(w, 0, L, CORNICE, G, 1.05, 0.68, k.detail < 2);
    A.band(w, 0, L, ATTIC - 0.5, ATTIC, 0.32, G);
    A.band(w, 0, L, CORNICE + 0.05, CORNICE + 0.35, 0.08, GW);
    // pedimented three-light frame filling the foot of the big window
    if (k.detail < 2) {
      const b = -0.72;
      k.wbox('stone', w, mid - 1.3, mid + 1.3, 10.35, 10.75, b, b + 0.22, GW, 'k');
      for (const e of [-1.25, -0.5, 0.5, 1.25]) k.wbox('stone', w, mid + e - 0.1, mid + e + 0.1, 8.15, 10.35, b, b + 0.16, GW, 'k');
      const q: WallRef = { p0: [w.p0[0], w.p0[1] + b + 0.2], dir: w.dir };
      k.poly('stone', [[q.p0[0] + mid - 0.85, 10.75, q.p0[1]], [q.p0[0] + mid + 0.85, 10.75, q.p0[1]], [q.p0[0] + mid, 11.25, q.p0[1]]], GW);
      for (const e of [-1, 1]) k.upPoly('stone', e < 0 ? [[q.p0[0] + mid - 0.95, 10.75, q.p0[1]], [q.p0[0] + mid, 11.3, q.p0[1]], [q.p0[0] + mid, 11.3, q.p0[1] - 0.2], [q.p0[0] + mid - 0.95, 10.75, q.p0[1] - 0.2]] : [[q.p0[0] + mid, 11.3, q.p0[1]], [q.p0[0] + mid + 0.95, 10.75, q.p0[1]], [q.p0[0] + mid + 0.95, 10.75, q.p0[1] - 0.2], [q.p0[0] + mid, 11.3, q.p0[1] - 0.2]], GW);
    }
    // balcony with an iron rail on two scrolls
    k.wbox('stone', w, mid - 2.15, mid + 2.15, RUST_TOP - 0.05, RUST_TOP + 0.3, 0, 1.0, G);
    for (const s of [mid - 1.85, mid + 1.85]) bracket(k, w, s, RUST_TOP - 0.05, 1.15, 0.42, 0.75, GW);
    if (k.detail < 2) { if (full) A.railing(w, mid - 2.1, mid + 2.1, RUST_TOP + 0.3, 0.95, 0.92); else k.wbox('metal', w, mid - 2.1, mid + 2.1, RUST_TOP + 1.2, RUST_TOP + 1.25, 0.9, 0.95, 0x2e3236, 'k'); }
    // shield and garlands over the arch
    if (full) { k.wbox('stone', w, mid - 0.35, mid + 0.35, 15.1, 16.0, 0, 0.26, 0xc4bdae, 'k'); for (const e of [-1, 1]) swag(k, w, mid + e * 0.95, 15.75, 0.6, 0.35, 0.06); }
    // attic walls running back over the roof
    const o = side < 0 ? U(-PAV_OUT) : U(PAV_OUT), i0 = side < 0 ? o : o - 0.5, i1 = side < 0 ? o + 0.5 : o;
    k.box('stone', i0, i1, CORNICE - 0.05, ATTIC, ATT_BACK, VS_PAV - 0.02, G);
    k.box('stone', u0, u0 + L, DECK - 0.1, ATTIC, VS_PAV - 0.55, VS_PAV - 0.02, G);
    k.box('stone', Math.min(i0, i1) - 0.3, Math.max(i0, i1) + 0.3, ATTIC - 0.4, ATTIC + 0.04, ATT_BACK - 0.3, VS_PAV + 0.28, GW);
    const inner = side < 0 ? U(-PAV_IN) : U(PAV_IN);
    k.box('stone', inner - 0.25, inner + 0.25, CORNICE - 0.05, ATTIC, V_ATT - 0.9, VS_PAV - 0.02, G);
    // outer return (the pavilion steps forward of the corner block)
    const ret = side < 0 ? wallAB([U(-PAV_OUT), VS_BLOCK], [U(-PAV_OUT), VS_PAV]) : wallAB([U(PAV_OUT), VS_PAV], [U(PAV_OUT), VS_BLOCK]);
    k.wall(ret.w, ret.len, -1.6, ATTIC, [], { color: G });
    A.band(ret.w, 0, ret.len, RUST_TOP, RUST_TOP + 0.3, 0.26, GW);
    A.cornice(ret.w, 0, ret.len, CORNICE, G, 1.05, 0.68, false);
  }

  // arcade under the colonnade: seven arched doors
  {
    const w: WallRef = { p0: [U(-PAV_IN), VS_ARC], dir: DIR.S }, L = 2 * PAV_IN;
    arcade(k, A, w, L, PLINTH, [-3, -2, -1, 0, 1, 2, 3].map((j) => PAV_IN + j * BAY));
    A.band(w, 0, L, RUST_TOP, RUST_TOP + 0.3, 0.26, GW, false);
    A.band(w, 0, L, RUST_TOP + 0.3, PLINTH, 0.18, G, false);
    for (const side of [-1, 1]) {
      const r = side < 0 ? wallAB([U(-PAV_IN), VS_PAV], [U(-PAV_IN), VS_ARC]) : wallAB([U(PAV_IN), VS_ARC], [U(PAV_IN), VS_PAV]);
      k.wall(r.w, r.len, -1.6, CORNICE, [], { color: G });
    }
  }

  // gallery: back wall with two storeys of windows, floor, ceiling, side walls, rails between the column plinths
  const w: WallRef = { p0: [U(-PAV_IN), V_GAL], dir: DIR.S }, L = 2 * PAV_IN;
  const ops: HallOpening[] = [], ax = [-3, -2, -1, 0, 1, 2, 3].map((j) => PAV_IN + j * BAY);
  for (const s of ax) {
    ops.push({ s0: s - 0.85, s1: s + 0.85, y0: 8.75, y1: 11.3, panes: [4, 4], sill: true });
    ops.push({ s0: s - 0.85, s1: s + 0.85, y0: 12.7, y1: 15.1, panes: [4, 4] });
  }
  k.wall(w, L, RUST_TOP + 0.3, COL_TOP + 0.05, ops, { color: 0xcdc6b6, depth: 0.28, groundShade: 1, frameColor: SASH, blinds: 0.4, blindColor: 0xd8d2bf });
  ashlar(k, w, 0, L, PLINTH, COL_TOP, 0.62, 1.7, ops, 0xa8a194);
  for (const s of ax) shelf(k, w, s, 12.1, 0.85, 0xd6cfbf);
  const uL = U(-PAV_IN), uR = U(PAV_IN);
  k.quad('stone', [uL, RUST_TOP + 0.31, VS_ARC], [uR, RUST_TOP + 0.31, VS_ARC], [uR, RUST_TOP + 0.31, V_GAL], [uL, RUST_TOP + 0.31, V_GAL], 0xc4bdad);
  k.quad('stone', [uL, COL_TOP, V_GAL], [uR, COL_TOP, V_GAL], [uR, COL_TOP, VS_ARC + 0.1], [uL, COL_TOP, VS_ARC + 0.1], 0xa9a293);
  k.wall({ p0: [uL, VS_ARC], dir: DIR.E }, VS_ARC - V_GAL, RUST_TOP + 0.3, COL_TOP, [], { color: 0xcdc6b6, groundShade: 1 });
  k.wall({ p0: [uR, V_GAL], dir: DIR.W }, VS_ARC - V_GAL, RUST_TOP + 0.3, COL_TOP, [], { color: 0xcdc6b6, groundShade: 1 });
  for (let j = -3; j < 3; j++) {
    const u = U((j + 0.5) * BAY);
    k.box('stone', u - 0.6, u + 0.6, RUST_TOP + 0.3, PLINTH + 0.35, V_COL - 0.6, V_COL + 0.55, G);
    if (full) A.ionicColumn(u, V_COL, PLINTH + 0.35, COL_TOP, 0.86, G, 0);
    else { k.column('stone', u, V_COL, PLINTH + 0.35, COL_TOP - 0.4, 0.43, 0.37, G, k.detail === 1 ? 10 : 6); k.box('stone', u - 0.5, u + 0.5, COL_TOP - 0.4, COL_TOP, V_COL - 0.5, V_COL + 0.5, G); }
  }
  if (k.detail < 2) for (const s of ax) {
    if (full) A.railing({ p0: [uL, V_COL + 0.2], dir: DIR.S }, s - BAY / 2 + 0.62, s + BAY / 2 - 0.62, RUST_TOP + 0.3, 0.95, 0);
    else k.wbox('metal', { p0: [uL, V_COL + 0.2], dir: DIR.S }, s - 1.5, s + 1.5, RUST_TOP + 1.2, RUST_TOP + 1.25, 0, 0.05, 0x2e3236, 'k');
  }
  // entablature, ledge, attic with a window over each bay, urns over the columns
  const e: WallRef = { p0: [uL, VS_ARC], dir: DIR.S };
  k.wall(e, L, COL_TOP, CORNICE, [], { color: G, groundShade: 1 });
  A.band(e, 0, L, COL_TOP, COL_TOP + 0.3, 0.04, G, false);
  A.band(e, 0, L, COL_TOP + 0.3, COL_TOP + 0.65, 0.08, G, false);
  A.cornice(e, 0, L, CORNICE, G, 1.0, 0.68, k.detail < 2);
  k.quad('stone', [uL, CORNICE, VS_ARC], [uR, CORNICE, VS_ARC], [uR, CORNICE, V_ATT], [uL, CORNICE, V_ATT], 0xcfc9bb);
  const at2: WallRef = { p0: [uL, V_ATT], dir: DIR.S };
  const aops: HallOpening[] = ax.map((s) => ({ s0: s - 0.68, s1: s + 0.68, y0: 19.35, y1: 20.75, panes: [4, 3] as [number, number] }));
  k.wall(at2, L, CORNICE - 0.05, 21.7, aops, { color: G, depth: 0.25, groundShade: 1, frameColor: SASH });
  ashlar(k, at2, 0, L, CORNICE + 0.45, 21.3, 0.6, 1.7, aops, JOINT);
  A.band(at2, 0, L, 21.25, 21.7, 0.28, G, false);
  A.band(at2, 0, L, CORNICE, CORNICE + 0.45, 0.1, GW, false);
  k.box('stone', uL, uR, DECK - 0.1, ATTIC, V_ATT - 1.2, V_ATT - 0.6, GW, 'b');
  k.quad('stone', [uL, 21.7, V_ATT], [uR, 21.7, V_ATT], [uR, 21.7, V_ATT - 0.7], [uL, 21.7, V_ATT - 0.7], GW);
  for (let j = -3; j < 3; j++) {
    const u = U((j + 0.5) * BAY);
    if (full) A.urn(u, 28.0, CORNICE, 2.9, 0xd2cbbb);
    else k.lathe('stone', u, CORNICE, 28.0, [[0.45, 0], [0.4, 0.9], [0.5, 1.5], [0.25, 2.2], [0, 2.9]], 0xd2cbbb, 6);
  }
}

const DECK_POLY: [number, number][] = (() => {
  const D = BAND_D;
  return [
    [U(HALF - D), VN + D], [U(-HALF + D), VN + D], [U(-HALF + D), REC_N - D], [U(-REC + D), REC_N - D], [U(-REC + D), REC_S + D],
    [U(-HALF + D), REC_S + D], [U(-HALF + D), VS_BLOCK - D], [U(-PAV_OUT), VS_BLOCK - D], [U(-PAV_OUT), VS_PAV - 0.5], [U(-PAV_IN), VS_PAV - 0.5],
    [U(-PAV_IN), V_ATT - 1.2], [U(PAV_IN), V_ATT - 1.2], [U(PAV_IN), VS_PAV - 0.5], [U(PAV_OUT), VS_PAV - 0.5], [U(PAV_OUT), VS_BLOCK - D],
    [U(HALF - D), VS_BLOCK - D], [U(HALF - D), REC_S + D], [U(REC - D), REC_S + D], [U(REC - D), REC_N - D], [U(HALF - D), REC_N - D],
  ] as [number, number][];
})();
const COURT_POLY: [number, number][] = [[COURT.u0, COURT.v0], [COURT.u1, COURT.v0], [COURT.u1, COURT.v1], [COURT.u0, COURT.v1]];

function roofs(k: HallKit, A: Arch): void {
  const RD = 2.95, HW = 0.95, R0 = 0.35; // dormer notch: how far it cuts back, half its width, where it starts
  for (let i = 0; i < N; i++) {
    if (!banded(i)) continue;
    const { w, len } = wallAB(OUT[i], OUT[(i + 1) % N]);
    const sA = banded((i - 1 + N) % N) ? (convex(i) ? 1 : -1) : 0;
    const sB = banded((i + 1) % N) ? (convex(i + 1) ? 1 : -1) : 0;
    if (len - sB * BAND_D - sA * BAND_D < 0) continue;
    const t0 = (r: number) => sA * r, t1 = (r: number) => len - sB * r;
    const cuts = i === 6 || i === 10 || k.detail === 2 ? [] : axes(i, len);
    const face = (poly: [number, number][]) => k.tileFace(w.p0, w.dir, CORNICE, SLOPE, poly, PAL.tile);
    if (!cuts.length) face([[0, 0], [len, 0], [t1(BAND_D), BAND_D], [t0(BAND_D), BAND_D]]);
    else {
      // the slope in two belts, the lower one cut by the dormers; they overlap nowhere and share the tile rhythm
      face([[t0(RD), RD], [t1(RD), RD], [t1(BAND_D), BAND_D], [t0(BAND_D), BAND_D]]);
      let a = 0;
      for (const [j, s] of [...cuts, Infinity].entries()) {
        const b = s === Infinity ? len : s - HW;
        face([[a, 0], [b, 0], [s === Infinity ? t1(RD) : b, RD], [j === 0 ? t0(RD) : a, RD]]);
        a = s + HW;
      }
    }
    const [px, pz] = w.p0, [dx, dz] = w.dir, ix = dz, iz = -dx;
    const P = (t: number, r: number, y: number): V3 => [px + dx * t + ix * r, y, pz + dz * t + iz * r];
    for (const s of cuts) {
      const yT = CORNICE + RD * SLOPE, y0 = CORNICE + 0.06;
      k.upPoly('copper', [P(s - HW, 0, CORNICE + 0.02), P(s + HW, 0, CORNICE + 0.02), P(s + HW, RD, y0), P(s - HW, RD, y0)], 0xc9cfc4);
      k.poly('stone', [P(s - HW, R0, y0), P(s - HW, RD, y0), P(s - HW, RD, yT)], 0xe3dcc4);
      k.poly('stone', [P(s + HW, RD, y0), P(s + HW, R0, y0), P(s + HW, RD, yT)], 0xe3dcc4);
      const back: WallRef = { p0: [px + ix * RD, pz + iz * RD], dir: w.dir };
      k.panel('stone', back, s - HW, s + HW, y0, yT, 0, 0xe3dcc4);
      k.panel('glass', back, s - 0.68, s + 0.68, y0 + 0.1, yT - 0.08, 0.02, 0xffffff);
      if (k.detail === 0) { for (let q = 0; q <= 4; q++) k.panel('frame', back, s - 0.7 + q * 0.34, s - 0.66 + q * 0.34, y0 + 0.1, yT - 0.08, 0.035, SASH); for (let q = 0; q <= 3; q++) k.panel('frame', back, s - 0.68, s + 0.68, y0 + 0.09 + q * 0.41, y0 + 0.13 + q * 0.41, 0.035, SASH); }
    }
    // hips and the coping along the flat roof
    if (sA > 0 && convex(i)) k.cap(P(0, 0, CORNICE + 0.02), P(BAND_D, BAND_D, DECK + 0.02), 0xc98a72);
    k.cap(P(t0(BAND_D), BAND_D, DECK), P(t1(BAND_D), BAND_D, DECK), 0xc98a72, 0.34, 0.16);
  }
  // walls closing the corner slopes against the pavilion attics are the attic walls themselves
  k.hpoly('roof', DECK_POLY, [COURT_POLY], DECK, LITE);
  const CREAM = 0xe6d592;
  const cw: [WallRef, number][] = [
    [{ p0: [COURT.u0, COURT.v0], dir: DIR.S }, COURT.u1 - COURT.u0],
    [{ p0: [COURT.u1, COURT.v1], dir: DIR.N }, COURT.u1 - COURT.u0],
    [{ p0: [COURT.u0, COURT.v1], dir: DIR.E }, COURT.v1 - COURT.v0],
    [{ p0: [COURT.u1, COURT.v0], dir: DIR.W }, COURT.v1 - COURT.v0],
  ];
  for (const [q, [w, len]] of cw.entries()) {
    const ops: HallOpening[] = [], nb = Math.round(len / 4.4);
    for (let j = 0; j < nb; j++) { const s = ((j + 0.5) * len) / nb; for (const [y0, y1] of [[14.5, 16.2], [18.2, 19.95]]) if (q > 0 || y0 > 17) ops.push({ s0: s - 0.55, s1: s + 0.55, y0, y1, panes: [3, 4], frame: 'frame' }); }
    k.wall(w, len, 11.0, DECK, ops, { color: CREAM, depth: 0.2, groundShade: 0.85, litFraction: 0.3, frameColor: SASH });
    if (k.detail === 0) for (const op of ops) { for (const e of [op.s0 - 0.09, op.s1 + 0.09]) k.panel('stone', w, e - 0.09, e + 0.09, op.y0 - 0.15, op.y1 + 0.15, 0.015, 0xf1ece0); for (const y of [op.y0 - 0.09, op.y1 + 0.09]) k.panel('stone', w, op.s0 - 0.18, op.s1 + 0.18, y - 0.08, y + 0.08, 0.016, 0xf1ece0); }
    k.wbox('stone', w, 0, len, DECK - 0.1, DECK + 0.25, -0.3, 0.1, 0xd9d2bd, 'k');
  }
  const { u0: cu0, u1: cu1, v0: cv0, v1: cv1 } = COURT;
  k.hpoly('roof', [[cu0, cv0], [cu1, cv0], [cu1, -11.0], [cu0, -11.0]], [], 17.5, 0xddd6c4);
  k.wall({ p0: [cu0, -11.0], dir: DIR.S }, cu1 - cu0, 11.2, 17.5, [], { color: CREAM, groundShade: 0.9 });
  k.upPoly('roof', [[cu0, 11.4, -11.0], [cu1, 11.4, -11.0], [cu1, 13.9, 2.0], [cu0, 13.9, 2.0]], 0xb3b8bb);
  k.upPoly('roof', [[cu0, 13.9, 2.0], [cu1, 13.9, 2.0], [cu1, 11.3, cv1], [cu0, 11.3, cv1]], 0xb8bdc0);
  // two stair towers with tile hats at the court's north corners, ducts beside them
  for (const [a, b, c, d, y] of [[-16.6, -12.9, -14.4, -7.4, 22.9], [12.9, 16.5, -14.4, -7.4, 23.3]] as const) {
    k.box('stone', a, b, 17, y, c, d, CREAM, 'b');
    k.hipRoof(a - 0.4, b + 0.4, c - 0.4, d + 0.4, y, 0.42, PAL.tile);
    if (k.detail < 2) { const w: WallRef = { p0: [a, d], dir: DIR.S }; k.panel('glass', w, (b - a) / 2 - 0.5, (b - a) / 2 + 0.5, y - 1.7, y - 0.4, 0.02, 0xffffff); }
  }
  for (const [a, b, c, d, y] of [[8.5, 14.4, -19.4, -16.4, 23.4], [16.8, 19, -12.8, -7.6, 23.0], [17.6, 19, 2.6, 6.6, 23.2]] as const) k.box('stone', a, b, DECK - 0.05, y, c, d, 0xe0d9c5);
  void A;
}

/** South terrace and steps, the stair and door on the north, rails. Returns the solids they need. */
function outside(k: HallKit, ctx: LandmarkCtx): [number, number, number, number, number, number][] {
  const g = (u: number, v: number) => ctx.heightAt(F0.x(u, v), F0.z(u, v)) - F0.base;
  const solids: [number, number, number, number, number, number][] = [];
  const box = (u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, c: number) => { k.box('stone', u0, u1, y0, y1, v0, v1, c, 'b'); solids.push([u0, u1, v0, v1, y0, y1]); };
  const tu0 = U(-21.5), tu1 = U(21.5), tv0 = VS_ARC - 0.05, tv1 = 33.4, sv1 = 39.2;
  let top = TERR + 0.02;
  for (let u = tu0; u <= tu1; u += 1.5) for (let v = tv0; v <= tv1; v += 1) top = Math.max(top, g(u, v) + 0.03);
  k.box('stone', tu0, tu1, -0.6, top, tv0, tv1, 0xc6bfb0, 'b');
  solids.push([tu0, tu1, tv0, tv1, -0.6, top]);
  // brick fields between pale bands
  for (const [a, b] of [[-19.9, -16.3], [-14.3, 14.3], [16.3, 19.9]]) k.upPoly('paving', [[U(a), top + 0.015, tv0 + 0.9], [U(b), top + 0.015, tv0 + 0.9], [U(b), top + 0.015, tv1 - 0.5], [U(a), top + 0.015, tv1 - 0.5]], 0xa2655a);
  // the flight in runs, each fitted to the plaza below it (the plaza falls 1.6 m to the west)
  const runs = k.detail === 2 ? 3 : 8, rw = (tu1 - tu0) / runs;
  for (let q = 0; q < runs; q++) {
    const a0 = tu0 + q * rw, a1 = a0 + rw;
    const at3 = (f: (u: number) => number, m: (a: number, b: number) => number, s0: number) => { let r = s0; for (let u = a0; u <= a1 + 1e-6; u += rw / 4) r = m(r, f(u)); return r; };
    const low = at3((u) => g(u, sv1), Math.min, Infinity), n = Math.max(1, Math.round((top - low) / 0.15)), r = (top - low) / n, d = (sv1 - tv1) / n;
    let prev = top;
    for (let i = 1; i <= n; i++) {
      const v0 = tv1 + (i - 1) * d, v1 = tv1 + i * d;
      let y = top - i * r + r * 0.5;
      for (const v of [v0, (v0 + v1) / 2, v1]) y = at3((u) => g(u, v) + 0.02, Math.max, y);
      y = Math.min(y, prev);
      if (prev - y < 0.03 && i > 1) continue;
      prev = y;
      box(a0, a1, low - 0.6, y, v0 - 0.02, v1, i % 2 ? 0xcfc8b9 : 0xbfb8a9);
    }
  }
  // granite end walls of the flight and its handrails
  box(tu0 - 1.5, tu0, -0.6, top + 0.5, 30.6, 38.9, 0xb9b5ab); box(tu1, tu1 + 1.2, 1.5, top + 0.35, 30.6, 38.6, 0xb9b5ab);
  if (k.detail < 2) for (const u of [tu0 + 1.6, tu0 + 4.8, -1.5]) {
    const n = 4, P = (i: number): V3 => { const v = tv1 - 0.3 + ((sv1 - tv1) * i) / n, y = Math.max(g(u, v), top - ((v - tv1) / (sv1 - tv1)) * (top - g(u, sv1))); return [u, y, v]; };
    for (let i = 0; i <= n; i++) { const p = P(i); k.box('metal', u - 0.025, u + 0.025, p[1] - 0.1, p[1] + 0.92, p[2] - 0.025, p[2] + 0.025, 0x26292b); if (i < n) { const b = P(i + 1); for (const e of [-0.025, 0.025]) k.quad('metal', ...(e < 0 ? [[u + e, p[1] + 0.86, p[2]], [u + e, b[1] + 0.86, b[2]], [u + e, b[1] + 0.93, b[2]], [u + e, p[1] + 0.93, p[2]]] : [[u + e, b[1] + 0.86, b[2]], [u + e, p[1] + 0.86, p[2]], [u + e, p[1] + 0.93, p[2]], [u + e, b[1] + 0.93, b[2]]]) as [V3, V3, V3, V3], 0x26292b); } }
  }
  // north: the outside stair up to the main floor beside the sunk way to the basement door
  const S = NORTH_STAIR, n = 16, d = (S.v1 - S.v0) / n, low = -0.02;
  for (let i = 0; i < n; i++) box(S.u0, S.u1, -0.6, low + ((i + 1) * (S.top - low)) / n, S.v0 + i * d, S.v0 + (i + 1) * d + 0.01, i % 2 ? 0xbdb7aa : 0xb0aa9d);
  box(S.u0, S.u1, -0.6, S.top, S.v1, VN + 0.05, 0xbdb7aa);
  box(S.u0 - 0.35, S.u0, -0.6, 1.0, S.v0 + 0.4, VN, 0xa9a397); box(-14.6, -14.2, -0.6, 2.55, -34.2, VN, 0xa9a397); box(-14.2, -9.6, 0.4, 2.5, -31.4, VN, 0xb5afa2);
  box(S.u0 - 4.2, S.u0 - 0.35, -0.6, 0.5, S.v0 + 0.2, S.v0 + 0.75, 0xb9b3a6);
  if (k.detail < 2) for (const u of [S.u0 + 0.06, S.u1 - 0.06]) {
    const c = 0x2c2f33, Y = (v: number) => low + Math.min(1, (v - S.v0) / (S.v1 - S.v0)) * (S.top - low), pts = [S.v0, S.v1, VN - 0.1];
    for (let i = 0; i < 2; i++) {
      const a: [number, number] = [Y(pts[i]), pts[i]], b: [number, number] = [Y(pts[i + 1]), pts[i + 1]];
      for (const e of [1, -1]) { const q: V3[] = [[u, a[0] + 0.92, a[1]], [u, b[0] + 0.92, b[1]], [u, b[0] + 1.0, b[1]], [u, a[0] + 1.0, a[1]]]; k.poly('metal', e > 0 ? q : q.reverse(), c); }
      if (k.detail === 0) for (let v = a[1]; v < b[1]; v += 0.28) k.box('metal', u - 0.015, u + 0.015, Y(v) - 0.05, Y(v) + 0.95, v - 0.015, v + 0.015, c, 'tb');
    }
  }
  return solids;
}

const circle = (u: number, v: number, r: number) => ({ x: F0.x(u, v), z: F0.z(u, v), r });

const wheeler: Landmark = {
  id: 'wheeler-hall',
  name: 'Wheeler Hall',
  replaces: ['Wheeler Hall'],
  views,
  clearTrees: [circle(-19, -32.5, 3), circle(-12, -30, 2.2)],
  build(ctx: LandmarkCtx) {
    const mats = hallMaterials(ctx, { bearing: -F0.theta, slab: 2.4 });
    let solids: ReturnType<typeof outside> = [];
    const lod = buildLevels('wheeler-hall', F0, 44, mats, (k) => {
      const A = new Arch(k);
      plainFronts(k, A); southFront(k, A); roofs(k, A);
      const s = outside(k, ctx);
      if (k.detail === 0) solids = s;
    }, 80, 200);

    // ---------------- colliders ------------------------------------------------------------------------------
    const frame = F0;
    const W = (pts: [number, number][]): XZ[] => pts.map(([u, v]) => frame.xz(u, v));
    const y0 = frame.base - 1, yC = frame.base + CORNICE;
    const box = (u0: number, u1: number, v0: number, v1: number, a: number, b: number) => ctx.addCollider({ kind: 'box', center: [frame.x((u0 + u1) / 2, (v0 + v1) / 2), frame.base + (a + b) / 2, frame.z((u0 + u1) / 2, (v0 + v1) / 2)], half: [(u1 - u0) / 2, (b - a) / 2, (v1 - v0) / 2], yaw: frame.yaw, walkableTop: true });
    for (const [u0, u1, v0, v1, a, b] of solids) box(u0, u1, v0, v1, a, b);
    const north: [number, number][] = [[U(HALF), VN], [U(-HALF), VN], [U(-HALF), REC_N], [U(-REC), REC_N], [U(-REC), COURT.v0], [U(REC), COURT.v0], [U(REC), REC_N], [U(HALF), REC_N]];
    const south: [number, number][] = [[U(-REC), COURT.v1], [U(-REC), REC_S], [U(-HALF), REC_S], [U(-HALF), VS_BLOCK], [U(-PAV_OUT), VS_BLOCK], [U(-PAV_OUT), VS_PAV], [U(PAV_OUT), VS_PAV], [U(PAV_OUT), VS_BLOCK], [U(HALF), VS_BLOCK], [U(HALF), REC_S], [U(REC), REC_S], [U(REC), COURT.v1]];
    const west: [number, number][] = [[U(-REC), COURT.v0], [COURT.u0, COURT.v0], [COURT.u0, COURT.v1], [U(-REC), COURT.v1]];
    const east: [number, number][] = [[COURT.u1, COURT.v0], [U(REC), COURT.v0], [U(REC), COURT.v1], [COURT.u1, COURT.v1]];
    for (const p of [north, south, west, east]) ctx.addCollider({ kind: 'prism', polygon: W(p), yMin: y0, yMax: yC, walkableTop: true });
    ctx.addCollider({ kind: 'prism', polygon: W(COURT_POLY), yMin: y0, yMax: frame.base + 11.4, walkableTop: true });
    // attic walls and stair towers stand above the roof
    box(U(-PAV_IN), U(PAV_IN), V_ATT - 1.2, V_ATT, CORNICE, 21.7);
    for (const side of [-1, 1]) {
      const o = U(side * PAV_OUT), i = U(side * PAV_IN);
      box(Math.min(o, i), Math.max(o, i), VS_PAV - 0.55, VS_PAV, CORNICE, ATTIC);
      box(side < 0 ? o : o - 0.5, side < 0 ? o + 0.5 : o, ATT_BACK, VS_PAV, CORNICE, ATTIC);
    }
    box(-16.6, -12.9, -14.4, -7.4, 17, 22.9); box(12.9, 16.5, -14.4, -7.4, 17, 23.3);
    // standable roof surfaces: tile slopes, flat roof, court roofs (invisible, simplified)
    ctx.addWalkable(walkableRoof(frame, OUT, banded, convex, DECK_POLY, COURT_POLY));
    return lod as THREE.Object3D;
  },
};

/** Invisible mesh of the standable roof: tile slopes as planes, the flat roof and the court roofs. */
function walkableRoof(frame: Frame, out: [number, number][], banded: (i: number) => boolean, convex: (i: number) => boolean, deck: [number, number][], court: [number, number][]): THREE.Mesh {
  const k = new Kit(frame);
  const n = out.length;
  for (let i = 0; i < n; i++) {
    if (!banded(i)) continue;
    const { w, len } = wallAB(out[i], out[(i + 1) % n]);
    const sA = banded((i - 1 + n) % n) ? (convex(i) ? 1 : -1) : 0;
    const sB = banded((i + 1) % n) ? (convex((i + 1) % n) ? 1 : -1) : 0;
    const [ex, ez] = w.p0, [dx, dz] = w.dir, ix = dz, iz = -dx;
    const P = (t: number, r: number): [number, number, number] => [ex + dx * t + ix * r, CORNICE + r * SLOPE, ez + dz * t + iz * r];
    if (len - sB * BAND_D - sA * BAND_D < 0) continue;
    k.upPoly('roof', [P(0, 0), P(len, 0), P(len - sB * BAND_D, BAND_D), P(sA * BAND_D, BAND_D)], 0xffffff);
  }
  k.hpoly('roof', deck, [court], DECK, 0xffffff);
  k.upPoly('roof', [[COURT.u0, 11.4, -11.0], [COURT.u1, 11.4, -11.0], [COURT.u1, 13.9, 2.0], [COURT.u0, 13.9, 2.0]], 0xffffff);
  k.upPoly('roof', [[COURT.u0, 13.9, 2.0], [COURT.u1, 13.9, 2.0], [COURT.u1, 11.3, COURT.v1], [COURT.u0, 11.3, COURT.v1]], 0xffffff);
  k.hpoly('roof', [[COURT.u0, COURT.v0], [COURT.u1, COURT.v0], [COURT.u1, -11.0], [COURT.u0, -11.0]], [], 17.5, 0xffffff);
  const g = k.build({ roof: new THREE.MeshBasicMaterial({ visible: false }) } as never, 'wheeler-walkable');
  const mesh = g.children[0] as THREE.Mesh;
  mesh.removeFromParent();
  mesh.visible = false;
  return mesh;
}

export default wheeler;
