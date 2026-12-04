/**
 * The library building itself (north wing, main block, core) with its lamps, stone benches and planting, at three levels
 * of detail; the terrace, stair and stacks garden are in index.ts. Local frame of index.ts: origin in the middle of the
 * north front, u east, v south; heights above the terrace.
 *
 * Evidence, besides the sources in index.ts
 * - North front and gable ends: Commons "UCB Doe Memorial Library dllu", "... oblique view dllu", "Doe Library - detail
 *   West / entrance / entrance 2 / entrance 3", and the door on the campus access office's page for the building.
 * - Roofs, core, dormers cut into the slopes, blank core walls, east front with three-light end windows: Commons
 *   "UC-Berkeley-025-wheeler-hall-and-library" (from Sather Tower); counts and places from the aerial image: 11 dormers on
 *   the south, 12 on the west and east, 4.57 m apart.
 * - Lidar: three skylights astride the ridge (u +-11.3..25.3 and +-4.9, 0.45 m proud), core eave 20.95, copper pyramid on a
 *   curb at 24.3 rising to 27.9, two small towers north of the core 22.9, flat roof 17.95, sunk roof behind the wing 15.6.
 * - Lamp standards and benches: lidar posts and OpenStreetMap agree (lamps 5 m above the terrace, two 4 m ones on the
 *   walls by the stair); the green standards with glass lanterns: Commons "Doe Memorial Library north entrance courtyard".
 * Approximate: the west and south fronts (hidden by trees in every photo found) repeat the bays seen on the east.
 */
import * as THREE from 'three';
import type { LandmarkCtx } from '../types';
import { Arch, DIR, Frame, archRing, buildLevels, hallMaterials, lettering, wallAB, type HallKit, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';
import { ashlar, console as bracket, corinthian, corinthianPilaster, dormerSlope, gaps, lampStandard, medallion, palmette, rake } from '../halls/classic';

export interface DoeDims { W1: number; W2: number; DW: number; L: number; /** Level of the paving at the foot of the stair. */ apron: number; landing: number; /** Paving fields (local outline, height above the terrace). */ pave: { poly: UV[]; y: number; color: number }[] }

const G = 0xd9d3c5, LIGHT = 0xe3ded2, DARK = 0xc2bbab, RELIEF = 0xa9a190, WALL = 0xd4cdbe, RECESS = 0xcbc4b4, JOINT = 0xb3ac9d;
const BRONZE = 0x8d7646, COPPER = 0x7fa692, COPPER_DARK = 0x5f8674, TILE = 0xb0533a, LEAD = 0xe2e0da, CREAM = 0xe6dfcf;
export const LAMP_GREEN = 0x4f7a6d;

/** Bays of the north front: columns, windows and carved panels, metres either side of the middle. */
const COLS = [4.65, 7.0, 11.7, 16.4, 21.1, 25.8, 30.5, 32.8];
const WINS = [9.35, 14.05, 18.75, 23.45, 28.15];
const PANELS = [5.825, 31.65];
const MID = 3.95; // half width of the recessed middle with the door
const SET = 0.4; // the window wall stands this far behind the line of the base
const COL_V = -0.35;
const POD = 5.05, ARCH = 14.35, FRIEZE = 15.25, CORN = 16.2, TOP = 17.6, RIDGE = 22.05;
const MB = 15.55, FLAT = 17.95, DEEP = 5.0;
const sym = (a: number[]): number[] => [...a.map((x) => -x), ...a];

/** Lamps (u, v, level they stand on relative to the terrace: 't', or the stair walls 'w'), from OSM and the lidar. */
export const LAMPS: [number, number, 't' | 'w'][] = [
  [-33.05, -1.7, 't'], [-33.0, -5.6, 't'], [33.2, -2.5, 't'], [33.2, -5.7, 't'],
  [-12.5, -2.1, 't'], [12.5, -2.1, 't'], [-5.75, -2.2, 't'], [5.75, -2.2, 't'], [-5.75, -11.1, 't'], [5.75, -11.1, 't'],
  [-5.75, -26.85, 'w'], [5.75, -26.85, 'w'],
];
/** Stone benches: middle (u, v), long side along u. */
export const BENCHES: UV[] = [[-27.6, -2.2], [-22.8, -2.2], [-18.6, -2.2], [-9.1, -2.2], [9.1, -2.2], [18.6, -2.2], [22.9, -2.2], [27.8, -2.2], [-9.2, -12.15], [9.5, -12.15]];
export const LAMP_PLINTH = 0.75;

const offset = (w: WallRef, out: number): WallRef => ({ p0: [w.p0[0] - w.dir[1] * out, w.p0[1] + w.dir[0] * out], dir: w.dir });

/** Giant order's entablature along a wall, standing `out` before the base line. */
function entablature(k: HallKit, A: Arch, w: WallRef, s0: number, s1: number, ends: boolean): void {
  const e = ends ? 1 : 0, sk = ends ? 'k' : 'ke';
  k.wbox('stone', w, s0, s1, ARCH, ARCH + 0.42, -SET, 0.9, LIGHT, sk);
  k.wbox('stone', w, s0 - 0.08 * e, s1 + 0.08 * e, ARCH + 0.42, FRIEZE, -SET, 0.98, LIGHT, sk);
  k.wbox('stone', w, s0, s1, FRIEZE, CORN, -SET, 0.88, G, sk);
  k.wbox('stone', w, s0 - 0.25 * e, s1 + 0.25 * e, CORN, CORN + 0.6, -SET, 1.15, LIGHT, sk);
  if (k.detail === 0) gaps(k, w, s0, s1, 0.34, 0.42, CORN + 0.2, CORN + 0.44, 1.157, 0x8f8878);
  if (k.detail < 2) { const n = Math.round((s1 - s0) / 0.95), d = (s1 - s0) / n; for (let i = 0; i < n; i++) k.wbox('stone', w, s0 + (i + 0.5) * d - 0.15, s0 + (i + 0.5) * d + 0.15, CORN + 0.6, CORN + 0.86, 1.15, 1.95, LIGHT, 'kt'); }
  k.wbox('stone', w, s0 - 1.15 * e, s1 + 1.15 * e, CORN + 0.84, TOP, -SET, 2.15, LIGHT, sk);
  void A;
}

/** Copper cheneau: a band of scrolls with a scalloped edge. */
function cresting(k: HallKit, w: WallRef, s0: number, s1: number, y: number, out: number): void {
  k.wbox('copper', w, s0, s1, y, y + 0.5, out - 0.22, out, COPPER_DARK, 'b');
  if (k.detail === 2) return;
  k.wbox('copper', w, s0, s1, y, y + 0.1, out - 0.22, out + 0.07, COPPER, 'b');
  if (k.detail) return;
  const n = Math.round((s1 - s0) / 0.62), d = (s1 - s0) / n, [px, pz] = offset(w, out + 0.012).p0, [dx, dz] = w.dir;
  const P = (s: number, yy: number, b = 0): V3 => [px + dx * s + dz * b, yy, pz + dz * s - dx * b];
  for (let i = 0; i < n; i++) {
    const a = s0 + i * d, c = a + d / 2;
    k.poly('copper', [P(c, y + 0.15), P(c + d * 0.36, y + 0.32), P(c, y + 0.5), P(c - d * 0.36, y + 0.32)], COPPER);
    const t: V3[] = [P(a + d * 0.1, y + 0.5), P(a + d * 0.9, y + 0.5), P(a + d * 0.72, y + 0.68), P(a + d * 0.28, y + 0.68)];
    k.poly('copper', t, COPPER);
    k.poly('copper', t.map(([x, yy, z]) => [x + dz * 0.12, yy, z - dx * 0.12] as V3).reverse(), COPPER_DARK);
  }
}

/** Window wall of the base storey: squat bronze windows, joints, plinth and the ledge that carries the order. */
function base(k: HallKit, A: Arch, w: WallRef, len: number, at: number[], yb: number, ends: boolean): void {
  const ops: HallOpening[] = at.map((s) => ({ s0: s - 1.15, s1: s + 1.15, y0: 0.95, y1: 3.75, panes: [3, 2] as [number, number], sill: true }));
  k.wall(w, len, yb, POD - 0.4, ops, { color: WALL, depth: 0.42, frameColor: BRONZE, litFraction: 0.5, groundShade: 0.94 });
  ashlar(k, w, 0, len, 0.6, 4.4, 0.95, 1.9, ops, JOINT);
  A.band(w, 0, len, yb, 0.55, 0.13, DARK, ends);
  k.wbox('stone', w, ends ? -1.15 : 0, ends ? len + 1.15 : len, POD - 0.65, POD - 0.45, 0, 0.85, DARK, ends ? 'k' : 'ke');
  k.wbox('stone', w, ends ? -1.05 : 0, ends ? len + 1.05 : len, POD - 0.45, POD, -SET - 0.1, 1.1, LIGHT, ends ? 'k' : 'ke');
}

/** Broad bronze glazing bars (the halls' own are thin sashes). */
function bars(k: HallKit, w: WallRef, o: HallOpening, nx: number, ny: number, depth: number): void {
  if (k.detail === 2) return;
  const b = -(o.depth ?? depth) + 0.03, t = 0.05, r = (o.s1 - o.s0) / 2, mid = (o.s0 + o.s1) / 2, spring = o.arch ? o.y1 - r : o.y1;
  const top = (s: number): number => (o.arch ? spring + Math.sqrt(Math.max(0, r * r - (s - mid) ** 2)) : o.y1);
  for (let i = 0; i <= nx; i++) { const s = o.s0 + ((o.s1 - o.s0) * i) / nx, c = Math.min(Math.max(s, o.s0 + t), o.s1 - t); k.panel('frame', w, c - t, c + t, o.y0, top(c), b, BRONZE); }
  for (let j = 0; j <= ny; j++) { const y = Math.min(Math.max(o.y0 + ((o.y1 - o.y0) * j) / (ny + (o.arch ? 0.6 : 0)), o.y0 + t), o.y1 - t), h = y > spring ? Math.sqrt(Math.max(0, r * r - (y - spring) ** 2)) : r; k.panel('frame', w, mid - h, mid + h, y - t, y + t, b + 0.005, BRONZE); }
}

function northFront(k: HallKit, A: Arch, d: DoeDims): void {
  const { W1 } = d, N: WallRef = { p0: [W1, 0], dir: DIR.N }, at = (u: number): number => W1 - u;
  // base storey either side of the middle
  for (const sg of [1, -1]) {
    const w: WallRef = { p0: [sg > 0 ? W1 : -MID, 0], dir: DIR.N }, len = W1 - MID;
    base(k, A, w, len, WINS.map((c) => (sg > 0 ? W1 - c : c - MID)), -1.4, false);
    const r = sg > 0 ? wallAB([MID, 0], [MID, SET]) : wallAB([-MID, SET], [-MID, 0]);
    k.wall(r.w, r.len, -0.5, POD, [], { color: WALL });
    // window wall of the reading room
    const m = offset(w, -SET), ops: HallOpening[] = WINS.map((c) => { const s = sg > 0 ? W1 - c : c - MID; return { s0: s - 1.42, s1: s + 1.42, y0: 7.3, y1: 12.7, lit: true }; });
    k.alwaysLit = true;
    k.wall(m, len, POD - 0.1, ARCH + 0.1, ops, { color: RECESS, depth: 0.4, frameColor: BRONZE, groundShade: 1 });
    k.alwaysLit = false;
    ashlar(k, m, 0, len, 5.1, 14.2, 0.95, 1.9, ops, JOINT);
    for (const o of ops) bars(k, m, o, 3, 4, 0.4);
    for (const o of ops) {
      k.wbox('stone', m, o.s0 - 0.12, o.s1 + 0.12, 7.1, 7.3, 0, 0.14, LIGHT, 'k');
      if (k.detail > 0) continue;
      k.panel('stone', m, o.s0, o.s1, 6.45, 7.0, 0.012, LIGHT);
      for (let i = 0; i < 4; i++) medallion(k, m, o.s0 + (i + 0.5) * 0.71, 6.72, 0.2, LIGHT, RELIEF, 0.02);
      gaps(k, m, o.s0, o.s1, 0.5, 0.45, 13.35, 13.85, 0.012, RELIEF);
    }
    for (const c of PANELS) carved(k, m, sg > 0 ? W1 - c : c - MID);
  }
  // recessed middle: door between two slits, hood on scrolls, three-light window with small Ionic columns
  {
    const w: WallRef = { p0: [MID, SET], dir: DIR.N }, c = MID;
    const ops: HallOpening[] = [
      { s0: c - 1.6, s1: c + 1.6, y0: 0, y1: 5.4, fill: 'none', depth: 0.9 },
      ...[-1, 1].map((e) => ({ s0: c + e * 3.1 - 0.45, s1: c + e * 3.1 + 0.45, y0: 0.2, y1: 4.0, depth: 0.35 })),
      { s0: c - 1.4, s1: c + 1.4, y0: 7.45, y1: 12.7, lit: true },
      ...[-1, 1].map((e) => ({ s0: c + e * 2.8 - 0.85, s1: c + e * 2.8 + 0.85, y0: 7.45, y1: 12.7, lit: true })),
    ];
    k.alwaysLit = true;
    k.wall(w, 2 * MID, -0.5, ARCH + 0.1, ops, { color: RECESS, depth: 0.4, frameColor: BRONZE, groundShade: 1 });
    k.alwaysLit = false;
    ashlar(k, w, 0, 2 * MID, 0.1, 7.0, 0.95, 1.9, ops, JOINT);
    for (const e of [-1, 1]) A.ionicColumn(e * 1.68, SET - 0.2, 7.4, 12.75, 0.46, LIGHT, 0);
    for (const [i, n] of [[3, 4], [4, 2], [5, 2]]) bars(k, w, ops[i], n, 4, 0.4);
    // door: open bronze leaves, dark carved transom
    const b = -0.88;
    k.panel('wood', w, c - 1.6, c + 1.6, 0, 4.0, b, 0x3d372c);
    if (k.detail < 2) {
      k.panel('glass', w, c - 1.05, c - 0.05, 0.2, 3.0, b + 0.012, 0xffffff); k.panel('glass', w, c + 0.05, c + 1.05, 0.2, 3.0, b + 0.012, 0xffffff);
      for (const e of [-1, 1]) { k.wbox('metal', w, c + e * 1.42 - 0.1, c + e * 1.42 + 0.1, 0, 4.0, b, b + 0.5, 0x4a4434, 'k'); if (k.detail === 0) for (const y of [1.0, 2.0]) k.panel('metal', w, c + e * 0.55 - 0.5, c + e * 0.55 + 0.5, y - 0.03, y + 0.03, b + 0.02, 0x5a5038); }
      k.wbox('metal', w, c - 1.6, c + 1.6, 4.0, 5.4, b, b + 0.55, 0x3f5750, 'k');
      medallion(k, w, c, 4.7, 0.36, 0x6a8a7c, 0x2f4640, b + 0.57);
      for (const e of [-1, 1]) for (const q of [0.62, 1.08]) medallion(k, w, c + e * q, 4.7, 0.2, 0x6a8a7c, 0x2f4640, b + 0.57);
    }
    for (const e of [-1, 1]) {
      k.wbox('stone', w, c + e * 1.95 - 0.35, c + e * 1.95 + 0.35, 0, 5.4, 0, 0.3, LIGHT, 'k');
      if (k.detail === 0) for (let i = 0; i < 6; i++) medallion(k, w, c + e * 1.95, 0.6 + i * 0.82, 0.15, LIGHT, RELIEF, 0.31);
      bracket(k, w, c + e * 2.0, 6.75, 2.1, 0.42, 0.75, LIGHT);
    }
    k.wbox('stone', w, c - 2.3, c + 2.3, 5.4, 6.1, 0, 0.3, LIGHT, 'k');
    k.wbox('stone', w, c - 2.45, c + 2.45, 6.1, 6.5, 0, 0.42, LIGHT, 'k');
    if (k.detail === 0) gaps(k, w, c - 1.7, c + 1.7, 0.2, 0.45, 6.14, 6.4, 0.43, RELIEF);
    k.wbox('stone', w, c - 2.6, c + 2.6, 6.75, 7.05, 0, 1.15, LIGHT, 'k');
    cresting(k, w, c - 2.6, c + 2.6, 7.05, 1.1);
  }
  // the order: sixteen columns, plain corner piers, entablature with the inscription
  for (const c of sym(COLS)) {
    corinthian(k, c, COL_V, POD, ARCH, 0.54, G, LIGHT);
    k.wbox('stone', offset(N, -SET), at(c) - 0.62, at(c) + 0.62, POD, ARCH, 0, 0.16, G, 'kb');
  }
  for (const e of [-1, 1]) k.box('stone', e * (W1 - 1.25), e * (W1 + 0.45), POD, ARCH, -0.45, 1.25, G, 'b');
  entablature(k, A, N, -1, 2 * W1 + 1, true);
  cresting(k, N, -2.0, 2 * W1 + 2.0, TOP, 1.95);
  const f = W1;
  if (k.detail < 2) {
    k.wbox('stone', N, f - 7.0, f + 7.0, FRIEZE + 0.02, CORN - 0.02, 0.88, 0.94, LIGHT, 'k');
    for (const e of [-1, 1]) {
      k.panel('stone', N, f + e * 5.95 - 0.95, f + e * 5.95 + 0.95, FRIEZE + 0.1, CORN - 0.1, 0.945, 0xc2baa9);
      if (k.detail === 0) for (const q of [-0.5, 0.5]) medallion(k, N, f + e * 5.95 + q, FRIEZE + 0.47, 0.34, LIGHT, 0x9a9282, 0.95);
    }
  }
  lettering(k, N, f, FRIEZE + 0.22, 'THE UNIVERSITY LIBRARY', 0.5, 0x7d7668, 0.95, 0.13);
}

/** Tall carved panel in a narrow bay. */
function carved(k: HallKit, w: WallRef, s: number): void {
  k.panel('stone', w, s - 0.42, s + 0.42, 6.2, 12.8, 0.012, LIGHT);
  k.panel('stone', w, s - 0.3, s + 0.3, 6.6, 12.0, 0.02, RELIEF);
  if (k.detail) return;
  for (let i = 0; i < 12; i++) medallion(k, w, s, 6.85 + i * 0.44, 0.19, LIGHT, 0x8f8776, 0.03);
  medallion(k, w, s, 12.4, 0.26, LIGHT, RELIEF, 0.03);
}

/** Pedimented end of the north wing: paired pilasters either side of a deep coffered niche with the great window. */
function gableEnd(k: HallKit, A: Arch, w: WallRef, DW: number): void {
  const c = DW / 2, R = 4.95, spring = 13.0, deep = 2.0, m = offset(w, -SET), bk = offset(w, -SET - deep);
  base(k, A, w, DW, [c], -2.2, true);
  const niche: HallOpening = { s0: c - R, s1: c + R, y0: POD, y1: spring + R, arch: true, fill: 'none', depth: deep + 0.7 };
  k.wall(m, DW, POD - 0.1, 18.4, [niche], { color: WALL, groundShade: 1, depth: deep });
  ashlar(k, m, 0, DW, 14.6, 18.2, 0.6, 1.6, [niche], JOINT);
  const apex = RIDGE + 0.35;
  { const [px, pz] = m.p0, [dx, dz] = m.dir, P = (s: number, y: number): V3 => [px + dx * s, y, pz + dz * s]; k.poly('stone', [P(-0.4, 18.35), P(DW + 0.4, 18.35), P(c, apex - 0.2)], WALL); }
  // back of the niche with the window
  const win: HallOpening = { s0: c - 3.55, s1: c + 3.55, y0: 7.2, y1: spring + 3.55, arch: true, lit: true, depth: 0.4 };
  k.alwaysLit = true;
  k.wall(bk, DW, POD, 18.4, [win], { color: RECESS, groundShade: 1, frameColor: BRONZE });
  k.alwaysLit = false;
  bars(k, bk, win, 6, 6, 0.4);
  if (k.detail < 2) {
    archRing(k, bk, c, spring, 3.55, 0.55, 0.16, LIGHT, k.detail ? 10 : 18);
    archRing(k, m, c, spring, R, 0.4, 0.1, LIGHT, k.detail ? 10 : 20);
    for (const e of [-1, 1]) { k.wbox('stone', bk, c + e * 3.825 - 0.275, c + e * 3.825 + 0.275, 7.2, spring, 0, 0.16, LIGHT, 'kb'); k.wbox('stone', m, c + e * (R + 0.2) - 0.2, c + e * (R + 0.2) + 0.2, POD, spring, 0, 0.1, LIGHT, 'kb'); }
    k.wbox('stone', bk, c - 4.2, c + 4.2, 6.9, 7.2, 0, 0.35, LIGHT, 'k');
    if (k.detail === 0) { k.panel('stone', bk, c - 3.6, c + 3.6, 6.1, 6.75, 0.012, RELIEF); for (let i = 0; i < 9; i++) medallion(k, bk, c - 3.2 + i * 0.8, 6.42, 0.22, LIGHT, RELIEF, 0.02); }
  }
  // coffers with rosettes in the vault
  if (k.detail === 0) {
    const [px, pz] = m.p0, [dx, dz] = m.dir, nx = -dz, nz = dx, n = 11;
    const Q = (a: number, o: number, r: number): V3 => [px + dx * (c + Math.cos(a) * r) + nx * o, spring + Math.sin(a) * r, pz + dz * (c + Math.cos(a) * r) + nz * o];
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI, h = (Math.PI / n) * 0.38;
      for (const [q, o0, o1, r, col] of [[h, -1.55, -0.45, R - 0.012, 0x9c9483], [h * 0.55, -1.25, -0.75, R - 0.05, LIGHT]] as const) k.poly('stone', [Q(a - q, o1, r), Q(a + q, o1, r), Q(a + q, o0, r), Q(a - q, o0, r)], col);
    }
  }
  // pilasters in pairs, carved panels between them
  for (const e of [-1, 1]) for (const s of [1.95, 4.25]) corinthianPilaster(k, m, e < 0 ? s : DW - s, 0.95, POD, ARCH, 0.34, G, LIGHT);
  for (const s of [3.1, DW - 3.1]) carved(k, m, s);
  for (const [a, b] of [[-1, 5.25], [DW - 5.25, DW + 1]]) entablature(k, A, w, a, b, true);
  // raking cornices with blocks, copper crest, palmettes
  const s0 = -2.15, y0 = TOP + 0.05, rise = (apex - y0) / (c - s0);
  for (const [a, b] of [[s0, c], [DW - s0, c]]) {
    const Y = (s: number): number => y0 + (a < b ? s - a : a - s) * rise;
    rake(k, w, a, y0, b, apex, 0.75, -SET, 2.0, 'stone', LIGHT);
    rake(k, w, a, y0 - 0.75, b, apex - 0.75, 0.6, -SET, 1.15, 'stone', LIGHT);
    rake(k, w, a, y0 - 1.35, b, apex - 1.35, 0.5, -SET, 0.5, 'stone', G);
    rake(k, w, a, y0 + 0.48, b, apex + 0.48, 0.5, 1.6, 1.95, 'copper', COPPER_DARK);
    if (k.detail < 2) for (let i = 1; i < 13; i++) { const s = a + ((b - a) * i) / 13; k.wbox('stone', w, s - 0.17, s + 0.17, Y(s) - 1.06, Y(s) - 0.74, 1.1, 1.85, LIGHT, 'k'); }
    if (k.detail === 0) for (let i = 0; i < 18; i++) { const s = a + ((b - a) * (i + 0.5)) / 18; k.wbox('copper', w, s - 0.2, s + 0.2, Y(s) + 0.42, Y(s) + 0.64, 1.7, 1.86, COPPER, 'b'); }
  }
  palmette(k, w, c, apex + 0.3, 1.75, 1.8, 'copper', COPPER);
  for (const s of [-1.95, -0.7, DW + 0.7, DW + 1.95]) palmette(k, w, s, TOP + 0.45 + (s < 0 ? s + 2.15 : DW + 2.15 - s) * rise * 0.6, 1.05, 1.85, 'copper', COPPER);
}

function wingRoof(k: HallKit, d: DoeDims): void {
  const { W1, DW } = d, R = W1 + 1.5, v0 = -1.5, v1 = DW + 1.4, vm = DW / 2, y0 = TOP, yr = RIDGE;
  k.slope([[-R, y0, v0], [R, y0, v0], [R, yr, vm], [-R, yr, vm]], TILE);
  k.slope([[R, y0, v1], [-R, y0, v1], [-R, yr, vm], [R, yr, vm]], TILE);
  k.cap([-R, yr, vm], [R, yr, vm], 0x9c4933, 0.5, 0.2);
  // three skylights astride the ridge, glazed on both slopes
  const sl = (yr - y0) / (vm - v0), H = 2.8, lift = 0.45;
  for (const [a, b] of [[-25.3, -11.3], [-4.9, 4.9], [11.3, 25.3]]) {
    const top = yr + lift, edge = yr - H * sl + lift;
    for (const s of [-1, 1]) {
      k.alwaysLit = true;
      const q: V3[] = [[a, edge, vm + s * H], [b, edge, vm + s * H], [b, top, vm], [a, top, vm]];
      k.upPoly('glass', q, 0xffffff);
      k.alwaysLit = false;
      const wl: WallRef = s > 0 ? { p0: [a - 0.1, vm + H + 0.06], dir: DIR.S } : { p0: [b + 0.1, vm - H - 0.06], dir: DIR.N };
      k.wbox('copper', wl, 0, b - a + 0.2, edge - lift - 0.2, edge + 0.06, -0.14, 0.06, COPPER, 'k');
      for (const u of [a, b]) {
        const o = u === a ? -1 : 1;
        k.upPoly('copper', [[u + o * 0.22, edge + 0.12, vm + s * (H + 0.1)], [u - o * 0.16, edge + 0.12, vm + s * (H + 0.1)], [u - o * 0.16, top + 0.12, vm], [u + o * 0.22, top + 0.12, vm]], COPPER);
        const t: V3[] = [[u + o * 0.22, edge - lift - 0.1, vm + s * (H + 0.1)], [u + o * 0.22, edge + 0.12, vm + s * (H + 0.1)], [u + o * 0.22, top + 0.12, vm], [u + o * 0.22, yr - 0.1, vm]];
        k.poly('copper', (o > 0) === (s > 0) ? t : t.reverse(), COPPER, 0.85);
      }
      const n = k.detail === 0 ? Math.round((b - a) / 0.8) : k.detail === 1 ? 4 : 0;
      for (let i = 1; i < n; i++) { const u = a + ((b - a) * i) / n; k.upPoly('copper', [[u - 0.05, edge + 0.04, vm + s * H], [u + 0.05, edge + 0.04, vm + s * H], [u + 0.05, top + 0.04, vm], [u - 0.05, top + 0.04, vm]], COPPER_DARK); }
    }
    k.box('copper', a, b, yr + lift - 0.02, yr + lift + 0.14, vm - 0.14, vm + 0.14, COPPER);
  }
  // back wall of the wing over the main block
  const S: WallRef = { p0: [-W1, DW], dir: DIR.S };
  k.wall(S, 2 * W1, -4.6, TOP - 0.3, [], { color: WALL });
  k.wbox('stone', S, -1, 2 * W1 + 1, TOP - 0.55, TOP - 0.1, 0, 1.2, LIGHT, 'k');
}

const PITCH = 4.57;
function mainBlock(k: HallKit, A: Arch, d: DoeDims): void {
  const { W2, DW, L } = d, side = L - DW;
  const faces: { w: WallRef; len: number; cuts: number[]; wins: number[]; threes: number[]; sA: number; sB: number }[] = [];
  const run = (n: number, first: number): number[] => Array.from({ length: n }, (_, i) => first + i * PITCH);
  const ss = run(11, W2 - 5 * PITCH), es = run(12, 8.0);
  faces.push({ w: { p0: [-W2, L], dir: DIR.S }, len: 2 * W2, cuts: ss, wins: ss.slice(1, -1), threes: [5.2, 2 * W2 - 5.2], sA: 1, sB: 1 });
  faces.push({ w: { p0: [W2, L], dir: DIR.E }, len: side, cuts: es, wins: es.slice(1), threes: [5.2], sA: 1, sB: 0 });
  faces.push({ w: { p0: [-W2, DW], dir: DIR.W }, len: side, cuts: es.map((s) => side - s).reverse(), wins: es.slice(1).map((s) => side - s), threes: [side - 5.2], sA: 0, sB: 1 });
  for (const { w, len, cuts, wins, threes, sA, sB } of faces) {
    const ops: HallOpening[] = [], yb = -4.7;
    for (const s of [...wins, ...threes]) ops.push({ s0: s - 1.1, s1: s + 1.1, y0: 1.0, y1: 3.75, panes: [3, 2], sill: true });
    for (const [y0, y1] of [[6.35, 9.15], [10.5, 13.4]]) {
      for (const s of wins) ops.push({ s0: s - 1.42, s1: s + 1.42, y0, y1, panes: [3, 2], sill: true });
      for (const s of threes) { ops.push({ s0: s - 0.95, s1: s + 0.95, y0, y1, panes: [2, 1], sill: true }); for (const e of [-1, 1]) ops.push({ s0: s + e * 1.7 - 0.42, s1: s + e * 1.7 + 0.42, y0, y1, panes: [1, 1], sill: true }); }
    }
    k.wall(w, len, yb, MB, ops, { color: WALL, depth: 0.45, frameColor: BRONZE, litFraction: 0.5, groundShade: 0.93 });
    ashlar(k, w, 0, len, 0.6, 4.4, 0.95, 1.9, ops, JOINT);
    A.band(w, 0, len, yb, 0.5, 0.14, DARK);
    A.band(w, 0, len, POD - 0.55, POD, 0.32, LIGHT);
    // broad piers between the bays, a band across them between the storeys
    const all = [...wins, ...threes].sort((a, b) => a - b), edge = (s: number): number => (threes.includes(s) ? 2.3 : 1.55);
    let a = 0;
    for (const s of [...all, Infinity]) {
      const b = s === Infinity ? len : s - edge(s);
      if (b - a > 0.3) { k.wbox('stone', w, a, b, POD, 14.05, 0, 0.18, G, 'kb'); if (k.detail === 0) for (let y = 6; y < 13.6; y += 0.95) k.panel('stone', w, a, b, y, y + 0.022, 0.187, JOINT); }
      if (s !== Infinity) a = s + edge(s);
    }
    A.band(w, 0, len, 14.05, 14.35, 0.24, LIGHT);
    A.cornice(w, 0, len, MB, G, 1.05, 0.9, k.detail < 2);
    A.gutter(w, 0, len, MB, 0.8);
    dormerSlope(k, w.p0, w.dir, len, MB, (FLAT - MB) / DEEP, DEEP, cuts, { sA, sB, run: 2.4, half: 0.82, floor: 1.0, tile: TILE, frame: BRONZE });
    if (sA) { const e: V3 = [w.p0[0], MB, w.p0[1]], i: V3 = [w.p0[0] + (w.p0[0] < 0 ? DEEP : -DEEP), FLAT, w.p0[1] - DEEP]; k.cap(e, i, 0xc07a60); }
  }
  // flat roof, sunk roof behind the wing with two glazed ridges and a white plant house
  const U = W2 - DEEP, V1 = L - DEEP, c0 = 33.8, c1 = 66.8, CU = 16.3, N1 = 28.2, NW = 19.8;
  const deck = (a: number, b: number, v0: number, v1: number, y = FLAT): void => k.upPoly('roof', [[a, y, v0], [b, y, v0], [b, y, v1], [a, y, v1]], LEAD);
  deck(-U, -NW, DW, V1); deck(NW, U, DW, V1); deck(-NW, NW, c1, V1); deck(-NW, NW, N1, c0); deck(-NW, -CU, c0, c1); deck(CU, NW, c0, c1); deck(-NW, NW, DW, N1, 15.6);
  k.box('roof', -5.6, 4.6, 15.6, 20.2, DW, 27.4, 0xeceae4);
  if (k.detail < 2) {
    for (const [a, b] of [[wallAB([-NW, DW], [-NW, N1]), 0], [wallAB([-NW, N1], [NW, N1]), 1], [wallAB([NW, N1], [NW, DW]), 2]] as const) { k.poly('stone', [[a.w.p0[0], 15.6, a.w.p0[1]], [a.w.p0[0], FLAT, a.w.p0[1]], [a.w.p0[0] + a.w.dir[0] * a.len, FLAT, a.w.p0[1] + a.w.dir[1] * a.len], [a.w.p0[0] + a.w.dir[0] * a.len, 15.6, a.w.p0[1] + a.w.dir[1] * a.len]], CREAM); void b; }
    for (const [a, b] of [[-18.8, -8.4], [8.0, 18.4]]) { const v0 = DW + 0.8, v1 = 27.2, m = (v0 + v1) / 2; k.upPoly('roof', [[a, 16, v0], [b, 16, v0], [b, 18, m], [a, 18, m]], 0x8d989b); k.upPoly('roof', [[a, 16, v1], [b, 16, v1], [b, 18, m], [a, 18, m]], 0x97a2a4); for (let u = a; u <= b + 0.01; u += (b - a) / 8) k.box('roof', u - 0.05, u + 0.05, 17.9, 18.1, v0 + 2.4, v1 - 2.4, 0xdad8d2); }
    // plant on the roof, seen from the tower: ducts along the east side, boxes and hoods on the south
    for (const [a, b, v0, v1, h, col] of [[20.4, 21.2, 38, 62, 0.9, 0xaeb1b1], [22.0, 22.8, 46, 58, 0.8, 0xa5a9aa], [19.0, 22.8, 36, 37, 0.9, 0xb5b8b8], [-11.5, -6.5, 67.4, 72.6, 2.2, 0xe6e4dd], [-4.5, -1.5, 68, 71, 1.4, 0xc8cac8], [1, 4, 69.5, 70.6, 1.0, 0xa9adae], [-24, -21.5, 63, 69, 1.5, 0xdfddd6], [-22.6, -21.4, 40, 56, 0.7, 0xb9bcbb]]) k.box('roof', a, b, FLAT, FLAT + h, v0, v1, col);
  }
  // core: blank pale walls, tiled hip, copper and glass pyramid
  const eave = 20.95, P0 = 8.2, yc = 23.6, vm = (c0 + c1) / 2, E = 0.55;
  const cw: [WallRef, number, boolean][] = [[{ p0: [-CU, c1], dir: DIR.S }, 2 * CU, false], [{ p0: [CU, c0], dir: DIR.N }, 2 * CU, false], [{ p0: [CU, c1], dir: DIR.E }, c1 - c0, true], [{ p0: [-CU, c0], dir: DIR.W }, c1 - c0, true]];
  for (const [w, len, slots] of cw) {
    const ops: HallOpening[] = slots ? [-2.9, -1.45, 0, 1.45, 2.9].map((x) => ({ s0: len / 2 + x - 0.5, s1: len / 2 + x + 0.5, y0: 18.3, y1: 19.7 })) : [{ s0: len / 2 - 8, s1: len / 2 - 6.6, y0: 19.2, y1: 20.1 }];
    k.wall(w, len, 15.6, eave, ops, { color: CREAM, depth: 0.2, groundShade: 1 });
    A.gutter(w, 0, len, eave - 0.1, E);
  }
  const ring = (h: number, vv: number, y: number): V3[] => [[-h, y, vm + vv], [h, y, vm + vv], [h, y, vm - vv], [-h, y, vm - vv]];
  const o = ring(CU + E, (c1 - c0) / 2 + E, eave), i = ring(P0, P0, yc);
  for (let q = 0; q < 4; q++) { const n = (q + 1) % 4; k.slope([o[q], o[n], i[n], i[q]], TILE); k.cap(o[q], i[q], 0xc07a60); }
  k.box('copper', -P0 - 0.3, P0 + 0.3, yc - 0.3, 24.35, vm - P0 - 0.3, vm + P0 + 0.3, COPPER, 'b');
  const b = ring(P0, P0, 24.4), top: V3 = [0, 27.9, vm];
  for (let q = 0; q < 4; q++) {
    const s = b[q], t = b[(q + 1) % 4];
    k.upPoly('roof', [s, t, top], 0xa9bdb0);
    if (k.detail === 2) continue;
    // bars run straight up each slope and stop at the hips
    const n = k.detail ? 6 : 16, dx = (t[0] - s[0]) / (2 * P0), dz = (t[2] - s[2]) / (2 * P0);
    for (let j = 1; j < n; j++) {
      const x = -P0 + (2 * P0 * j) / n, f = 1 - Math.abs(x) / P0, e = 0.13, px = s[0] + dx * (x + P0), pz = s[2] + dz * (x + P0), iu = dz * P0 * f, iv = -dx * P0 * f, y1 = 24.46 + 3.5 * f;
      k.upPoly('copper', [[px - dx * e, 24.46, pz - dz * e], [px + dx * e, 24.46, pz + dz * e], [px + dx * e + iu, y1, pz + dz * e + iv], [px - dx * e + iu, y1, pz - dz * e + iv]], COPPER);
    }
    k.cap([s[0], 24.4, s[2]], top, COPPER, 0.5, 0.18, 'copper');
  }
  k.lathe('copper', 0, 27.75, vm, [[0.5, 0], [0.35, 0.3], [0.2, 0.5], [0.42, 0.9], [0.4, 1.2], [0.12, 1.55], [0.1, 1.7], [0, 1.8]], COPPER, k.detail ? 6 : 10);
  for (const u of [-6.0, 5.4]) {
    k.box('stone', u - 1.2, u + 1.2, FLAT, 22.5, 31.6, 34.2, CREAM);
    k.hipRoof(u - 1.4, u + 1.4, 31.4, 34.4, 22.5, 0.4, TILE);
    if (k.detail === 0) { k.panel('metal', { p0: [u + 1.2, 34.2], dir: DIR.E }, 0.9, 1.7, 20.9, 22, 0.01, 0x3b3a36); k.panel('metal', { p0: [u - 1.2, 31.6], dir: DIR.W }, 0.9, 1.7, 20.9, 22, 0.01, 0x3b3a36); }
  }
}

/** Lamp standards, stone benches, hedge along the front, the clipped yews by the door. */
function furniture(k: HallKit, d: DoeDims): void {
  const H = 0x3c5230;
  for (const [u, v, on] of LAMPS) {
    if (on === 'w') { const y = d.apron + 1.12; k.box('stone', u - 0.75, u + 0.75, d.apron - 0.6, y, v - 0.6, v + 0.6, G, 'b'); k.box('stone', u - 0.85, u + 0.85, y - 0.16, y, v - 0.7, v + 0.7, LIGHT, ''); lampStandard(k, u, v, y, 4.1, LAMP_GREEN); continue; }
    if (Math.abs(v + 11.1) > 1) { k.box('stone', u - 0.5, u + 0.5, Math.abs(u) > 30 ? -1.6 : 0, LAMP_PLINTH - 0.12, v - 0.5, v + 0.5, G, 'b'); k.box('stone', u - 0.57, u + 0.57, LAMP_PLINTH - 0.12, LAMP_PLINTH, v - 0.57, v + 0.57, LIGHT, ''); lampStandard(k, u, v, LAMP_PLINTH, 4.15, LAMP_GREEN); } else lampStandard(k, u, v, 1.1, 3.9, LAMP_GREEN);
  }
  for (const [u, v] of BENCHES) {
    k.box('stone', u - 0.95, u + 0.95, 0.36, 0.48, v - 0.28, v + 0.28, LIGHT, '');
    if (k.detail < 2) for (const e of [-0.6, 0.6]) k.box('stone', u + e - 0.16, u + e + 0.16, 0, 0.36, v - 0.2, v + 0.2, G, 'bt');
  }
  for (const [a, b] of [[-31.5, -8.2], [8.2, 31.5]]) {
    k.box('plant', a, b, 0, 0.5, -1.45, -0.2, H, 'b');
    if (k.detail === 0) for (let u = a + 0.4; u < b; u += 0.85) k.bush(u, -0.9, 0.42, 0.62, H, 0.62, 1);
  }
  for (const [u, r, h] of [[-6.1, 0.55, 4.6], [-7.1, 0.6, 4.9], [6.3, 0.5, 2.9]]) {
    k.lathe('plant', u, 0, -1.0, [[r * 0.75, 0], [r, h * 0.3], [r * 0.95, h * 0.7], [r * 0.55, h * 0.93], [0, h]], 0x2f4527, k.detail ? 5 : 9);
    if (k.detail === 0) for (let i = 0; i < 9; i++) k.bush(u + Math.cos(i * 2.4) * r * 0.45, -1.0 + Math.sin(i * 2.4) * r * 0.45, h * (0.15 + i * 0.09), r * 0.62, 0x34492a, 1.5, 1);
  }
}

export function doeBuilding(ctx: LandmarkCtx, F: Frame, d: DoeDims): THREE.LOD {
  const mats = hallMaterials(ctx, { bearing: -F.theta, slab: 2.4 });
  // the distance to switch at is taken from the middle of the plan
  return buildLevels('doe-building', F, 60, mats, (k) => {
    const A = new Arch(k);
    northFront(k, A, d);
    gableEnd(k, A, { p0: [d.W1, d.DW], dir: DIR.E }, d.DW);
    gableEnd(k, A, { p0: [-d.W1, 0], dir: DIR.W }, d.DW);
    wingRoof(k, d);
    mainBlock(k, A, d);
    furniture(k, d);
    for (const f of d.pave) {
      const area = f.poly.reduce((a, [u, v], i) => { const [x, y] = f.poly[(i + 1) % f.poly.length]; return a + u * -y - x * -v; }, 0);
      k.hpoly('paving', area > 0 ? f.poly : f.poly.slice().reverse(), [], f.y, f.color);
    }
  }, 75, 200);
}
