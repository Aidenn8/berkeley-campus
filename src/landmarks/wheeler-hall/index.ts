/**
 * Wheeler Hall (1917, John Galen Howard; Classical Revival / Beaux-Arts, steel frame faced in granite).
 *
 * Sources and the numbers used:
 * - Wikipedia "Wheeler Hall" and its NRHP description: opened 1917, four storeys, square plan with projecting
 *   end bays on the east and west sides, main facade facing SOUTH: a central section of seven uniform bays
 *   with a two-storey colonnaded gallery in a giant Ionic order over a rusticated base with nine deeply
 *   recessed arched entrances; flanking pavilions with paired pilasters and tall round-headed windows; an
 *   attic set back from the entablature with six monumental urns over the columns; secondary blocks with
 *   tiled hip roofs and quoins. berkeley.edu map: "Ionic columns across the middle floors".
 * - Photos on Wikimedia Commons (Category:Wheeler Hall): south facade from the SW and SE (9 arched oak doors
 *   with fanlights, 6 free columns, urns, pavilion attics with one window), the view west from the Campanile
 *   (red tile slopes round the edges, flat roof and a light court holding the auditorium), Campanile Way
 *   (plain north front with a regular window grid).
 * - Placement and every height from data: OSM footprint w1410826203 (64 x 56 m, axis -16.6 deg) and the
 *   USGS 3DEP 2021 lidar surface (0.5 m DSM from the pipeline cache), measured in the building frame:
 *   south terrace +2.7 m over the footprint base, main cornice +18.6, attic and pavilion parapets +22.2,
 *   flat roof +21.2 behind tile slopes 5 m deep, light court 30 x 30 m with the auditorium roof at +11.3 to
 *   +13.9 (ridge east-west), end blocks projecting ~3 m on east and west, colonnade bays 4.15 m (urns
 *   measured at 4.1-4.25 m spacing), pavilions 8.6 m wide.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import type { XZ } from '../../data/types';
import { Arch, DIR, Frame, Kit, PAL, fitFrame, kitMaterials, wallAB, type Opening, type WallRef } from './kit';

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
const V_ATT = 26.5; // attic face over the colonnade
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
  { name: 'Wheeler from the south plaza', pos: at(-26, 1.5, 60), target: at(2, 11, 27) },
  { name: 'Wheeler from Campanile Way', pos: at(88, 8.2, -41), target: at(0, 8, -33) },
  { name: 'colonnade close-up', pos: at(9, 4.0, 41), target: at(-2, 12.5, 27) },
  { name: 'golden hour on the south front', pos: at(-12, 1.7, 68), target: at(-2, 11, 27) },
];

const wheeler: Landmark = {
  id: 'wheeler-hall',
  name: 'Wheeler Hall',
  replaces: ['Wheeler Hall'],
  views,
  build(ctx: LandmarkCtx) {
    const b = ctx.building('Wheeler Hall');
    if (!b) throw new Error('Wheeler Hall footprint missing');
    const { frame } = fitFrame(b);
    const k = new Kit(frame);
    const A = new Arch(k);
    const out = outline();
    const n = out.length;
    const convex = (i: number) => {
      const a = out[(i - 1 + n) % n], p = out[i], c = out[(i + 1) % n];
      const d1 = [p[0] - a[0], p[1] - a[1]], d2 = [c[0] - p[0], c[1] - p[1]];
      return d1[0] * d2[1] - d1[1] * d2[0] < 0;
    };
    // edges 7 (pavilion return), 8 (south middle) and 9 are built by hand
    const special = new Set([7, 8, 9]);

    // ---------------- plain facades: north, east, west and the corner blocks --------------------------------
    for (let i = 0; i < n; i++) {
      if (special.has(i)) continue;
      const a = out[i], c = out[(i + 1) % n];
      const { w, len } = wallAB(a, c);
      const nb = len < 3.5 ? 0 : len < 10 ? 2 : Math.max(1, Math.round(len / 3.72));
      const ops: Opening[] = [];
      const step = len / Math.max(nb, 1);
      for (let j = 0; j < nb; j++) {
        const s = (j + 0.5) * step;
        ops.push({ s0: s - 0.76, s1: s + 0.76, y0: 3.7, y1: 6.4, panes: [3, 4], sill: true });
        ops.push({ s0: s - 0.76, s1: s + 0.76, y0: 9.1, y1: 11.9, panes: [3, 4], sill: true });
        ops.push({ s0: s - 0.76, s1: s + 0.76, y0: 12.9, y1: 15.3, panes: [3, 3], sill: true });
      }
      k.wall(w, len, -0.6, CORNICE, ops, { color: G, depth: 0.32, litFraction: 0.4 });
      A.band(w, 0, len, 0.4, 1.2, 0.12, PAL.graniteDark, convex(i) || convex((i + 1) % n));
      A.band(w, 0, len, RUST_TOP - 0.2, RUST_TOP + 0.2, 0.1, GW);
      A.band(w, 0, len, COL_TOP, COL_TOP + 0.6, 0.05, G);
      A.cornice(w, 0, len, CORNICE, G, 1, 0.68, len > 4);
      if (convex(i)) A.quoins(w, 0, 1, 1.2, COL_TOP, 0.62, GW);
      if (convex((i + 1) % n)) A.quoins(w, len, -1, 1.2, COL_TOP, 0.62, GW);
      // the 3 m returns get no band roof of their own beyond the mitre
      A.gutter(w, 0, len, CORNICE, 0.12);
    }

    // ---------------- south front -----------------------------------------------------------------------
    const U = (x: number) => C0 + x;
    // pavilions
    for (const side of [-1, 1] as const) {
      const u0 = side < 0 ? U(-PAV_OUT) : U(PAV_IN);
      const w: WallRef = { p0: [u0, VS_PAV], dir: DIR.S };
      const L = PAV_OUT - PAV_IN, mid = L / 2;
      const ops: Opening[] = [
        { s0: mid - 1.15, s1: mid + 1.15, y0: TERR, y1: TERR + 4.0, arch: true, fill: 'door', fanlight: true, doorColor: PAL.oak, depth: 0.9, panes: [2, 1] },
        { s0: mid - 1.4, s1: mid + 1.4, y0: 9.0, y1: 15.4, arch: true, panes: [3, 6], depth: 0.45, lit: true },
        { s0: mid - 0.6, s1: mid + 0.6, y0: 19.2, y1: 20.8, panes: [2, 2] },
      ];
      k.wall(w, L, -0.6, ATTIC, ops, { color: G, depth: 0.4 });
      A.rustication(w, 0, L, TERR, RUST_TOP, 0.51, ops, GW);
      A.band(w, 0, L, RUST_TOP, PLINTH, 0.2, GW);
      for (const s of [0.5, 1.38, L - 1.38, L - 0.5]) A.pilaster(w, s, 0.78, PLINTH, COL_TOP, 0.24, G);
      A.band(w, 0, L, COL_TOP, COL_TOP + 0.65, 0.12, G);
      A.cornice(w, 0, L, CORNICE, G, 1.05);
      A.band(w, 0, L, ATTIC - 0.5, ATTIC, 0.32, G);
      A.band(w, 0, L, CORNICE + 0.05, CORNICE + 0.35, 0.08, GW);
      // balcony with iron railing under the big window, carried on two consoles
      k.wbox('stone', w, mid - 1.75, mid + 1.75, PLINTH - 0.22, PLINTH + 0.02, 0, 0.9, G);
      for (const s of [mid - 1.3, mid + 1.3]) k.wbox('stone', w, s - 0.16, s + 0.16, PLINTH - 0.9, PLINTH - 0.22, 0, 0.75, GW, 'k');
      A.railing(w, mid - 1.7, mid + 1.7, PLINTH + 0.02, 0.95, 0.8);
      // garland over the arch and keystones
      k.wbox('stone', w, mid - 1.0, mid + 1.0, 15.45, 15.95, 0, 0.16, 0xcfc8b8, 'k');
      k.wbox('stone', w, mid - 0.28, mid + 0.28, TERR + 3.85, TERR + 4.6, 0, 0.16, GW, 'k');
      // the pavilion's attic block behind the front wall and its side returns
      k.box('stone', u0, u0 + L, CORNICE - 0.05, ATTIC, 25.0, VS_PAV - 0.02, G);
      k.box('stone', u0 - 0.32, u0 + L + 0.32, ATTIC - 0.06, ATTIC + 0.06, 24.7, VS_PAV + 0.3, GW);
      // outer return (pavilion steps forward of the corner block)
      const ret = side < 0 ? wallAB([U(-PAV_OUT), VS_BLOCK], [U(-PAV_OUT), VS_PAV]) : wallAB([U(PAV_OUT), VS_PAV], [U(PAV_OUT), VS_BLOCK]);
      k.wall(ret.w, ret.len, -0.6, ATTIC, [], { color: G });
      A.cornice(ret.w, 0, ret.len, CORNICE, G, 1.05, 0.68, false);
    }

    // arcade (ground storey of the colonnade) with seven arched doors
    {
      const w: WallRef = { p0: [U(-PAV_IN), VS_ARC], dir: DIR.S };
      const L = 2 * PAV_IN;
      const ops: Opening[] = [];
      for (let j = -3; j <= 3; j++) {
        const s = PAV_IN + j * BAY;
        ops.push({ s0: s - 1.15, s1: s + 1.15, y0: TERR, y1: TERR + 4.0, arch: true, fill: 'door', fanlight: true, doorColor: PAL.oak, depth: 0.9, panes: [2, 1] });
      }
      k.wall(w, L, -0.6, PLINTH, ops, { color: G, depth: 0.9 });
      A.rustication(w, 0, L, TERR, RUST_TOP, 0.51, ops, GW);
      A.band(w, 0, L, RUST_TOP, PLINTH, 0.2, GW, false);
      for (const op of ops) k.wbox('stone', w, (op.s0 + op.s1) / 2 - 0.26, (op.s0 + op.s1) / 2 + 0.26, TERR + 3.85, TERR + 4.6, 0, 0.16, GW, 'k');
      // the pavilion inner returns (0.25 m)
      for (const side of [-1, 1]) {
        const r = side < 0 ? wallAB([U(-PAV_IN), VS_PAV], [U(-PAV_IN), VS_ARC]) : wallAB([U(PAV_IN), VS_ARC], [U(PAV_IN), VS_PAV]);
        k.wall(r.w, r.len, -0.6, CORNICE, [], { color: G });
      }
    }

    // gallery: back wall with two storeys of windows, floor, ceiling, side walls, railing
    {
      const w: WallRef = { p0: [U(-PAV_IN), V_GAL], dir: DIR.S };
      const L = 2 * PAV_IN;
      const ops: Opening[] = [];
      for (let j = -3; j <= 3; j++) {
        const s = PAV_IN + j * BAY;
        ops.push({ s0: s - 0.78, s1: s + 0.78, y0: PLINTH + 0.6, y1: 12.0, panes: [3, 4], fill: 'window', sill: true });
        ops.push({ s0: s - 0.78, s1: s + 0.78, y0: 13.0, y1: 15.3, panes: [3, 3] });
      }
      k.wall(w, L, PLINTH - 0.05, COL_TOP + 0.05, ops, { color: 0xcdc6b6, depth: 0.28, groundShade: 1 });
      for (let j = -3; j <= 3; j++) {
        const s = PAV_IN + j * BAY;
        k.wbox('stone', w, s - 0.85, s + 0.85, 12.2, 12.85, 0, 0.06, 0xd6cfbf, 'k');
        k.wbox('stone', w, s - 0.5, s + 0.5, 12.35, 12.7, 0.06, 0.14, 0xb9b1a1, 'k');
      }
      const uL = U(-PAV_IN), uR = U(PAV_IN);
      k.quad('stone', [uL, PLINTH, VS_ARC], [uR, PLINTH, VS_ARC], [uR, PLINTH, V_GAL], [uL, PLINTH, V_GAL], 0xc4bdad);
      k.quad('stone', [uL, COL_TOP, V_GAL], [uR, COL_TOP, V_GAL], [uR, COL_TOP, VS_ARC + 0.1], [uL, COL_TOP, VS_ARC + 0.1], 0xa9a293);
      // side walls of the gallery, facing into it
      k.wall({ p0: [uL, VS_ARC], dir: DIR.E }, VS_ARC - V_GAL, PLINTH, COL_TOP, [], { color: 0xcdc6b6, groundShade: 1 });
      k.wall({ p0: [uR, V_GAL], dir: DIR.W }, VS_ARC - V_GAL, PLINTH, COL_TOP, [], { color: 0xcdc6b6, groundShade: 1 });
      A.railing({ p0: [uL, V_COL], dir: DIR.S }, 0, L, PLINTH, 1.0, 0);
      // columns
      for (let j = -3; j < 3; j++) A.ionicColumn(U((j + 0.5) * BAY), V_COL, PLINTH, COL_TOP, 0.84, G, 0);
      // entablature over the colonnade
      const e: WallRef = { p0: [uL, VS_ARC], dir: DIR.S };
      k.wall(e, L, COL_TOP, CORNICE, [], { color: G, groundShade: 1 });
      A.band(e, 0, L, COL_TOP, COL_TOP + 0.3, 0.04, G, false);
      A.band(e, 0, L, COL_TOP + 0.3, COL_TOP + 0.65, 0.08, G, false);
      A.cornice(e, 0, L, CORNICE, G, 1.0);
      // ledge between cornice and attic
      k.quad('stone', [uL, CORNICE, VS_ARC], [uR, CORNICE, VS_ARC], [uR, CORNICE, V_ATT], [uL, CORNICE, V_ATT], 0xcfc9bb);
      // attic: small windows over each bay, cornice, urns over the columns
      const at2: WallRef = { p0: [uL, V_ATT], dir: DIR.S };
      const aops: Opening[] = [];
      for (let j = -3; j <= 3; j++) aops.push({ s0: PAV_IN + j * BAY - 0.48, s1: PAV_IN + j * BAY + 0.48, y0: 19.3, y1: 20.45, panes: [2, 1] });
      k.wall(at2, L, CORNICE - 0.05, ATTIC, aops, { color: G, depth: 0.25, groundShade: 1 });
      A.band(at2, 0, L, ATTIC - 0.45, ATTIC, 0.28, G, false);
      A.band(at2, 0, L, CORNICE, CORNICE + 0.45, 0.1, GW, false);
      k.box('stone', uL, uR, DECK - 0.05, ATTIC, V_ATT - 0.6, V_ATT - 0.01, GW, 'b');
      for (let j = -3; j < 3; j++) A.urn(U((j + 0.5) * BAY), 27.55, CORNICE, 2.9, 0xd2cbbb);
    }

    // ---------------- roofs ---------------------------------------------------------------------------------
    const banded = (i: number) => !special.has(i);
    for (let i = 0; i < n; i++) {
      if (!banded(i)) continue;
      const a = out[i], c = out[(i + 1) % n];
      const { w, len } = wallAB(a, c);
      const sA = banded((i - 1 + n) % n) ? (convex(i) ? 1 : -1) : 0;
      const sB = banded((i + 1) % n) ? (convex((i + 1) % n) ? 1 : -1) : 0;
      const poly: [number, number][] = [[0, 0], [len, 0], [len - sB * BAND_D, BAND_D], [sA * BAND_D, BAND_D]];
      if (len - sB * BAND_D - sA * BAND_D < 0) continue;
      k.tileFace(w.p0, w.dir, CORNICE, SLOPE, poly, PAL.tile);
    }
    // close the ends of the corner-block slopes under the pavilion attics
    for (const side of [-1, 1]) {
      const u = U(side * PAV_OUT), yA = CORNICE + (VS_BLOCK - 25.0) * SLOPE;
      const tri: [number, number, number][] = [[u, DECK, VS_BLOCK - BAND_D], [u, yA, 25.0], [u, DECK, 25.0]];
      k.poly('stone', side < 0 ? tri : tri.slice().reverse(), G, 0.85);
    }
    // flat roof between the tile slopes and the court
    const D = BAND_D;
    const deck: [number, number][] = [
      [U(HALF - D), VN + D], [U(-HALF + D), VN + D], [U(-HALF + D), REC_N - D], [U(-REC + D), REC_N - D], [U(-REC + D), REC_S + D],
      [U(-HALF + D), REC_S + D], [U(-HALF + D), VS_BLOCK - D], [U(-PAV_OUT), VS_BLOCK - D], [U(-PAV_OUT), 25.0], [U(-PAV_IN), 25.0],
      [U(-PAV_IN), V_ATT - 0.6], [U(PAV_IN), V_ATT - 0.6], [U(PAV_IN), 25.0], [U(PAV_OUT), 25.0], [U(PAV_OUT), VS_BLOCK - D],
      [U(HALF - D), VS_BLOCK - D], [U(HALF - D), REC_S + D], [U(REC - D), REC_S + D], [U(REC - D), REC_N - D], [U(HALF - D), REC_N - D],
    ];
    const court: [number, number][] = [[COURT.u0, COURT.v0], [COURT.u1, COURT.v0], [COURT.u1, COURT.v1], [COURT.u0, COURT.v1]];
    k.hpoly('roof', deck, [court], DECK, 0xa8a39a);
    // light court: stucco walls with windows, north service strip, auditorium roof (ridge east-west)
    const cw: [WallRef, number][] = [
      [{ p0: [COURT.u0, COURT.v0], dir: DIR.S }, COURT.u1 - COURT.u0],
      [{ p0: [COURT.u1, COURT.v1], dir: DIR.N }, COURT.u1 - COURT.u0],
      [{ p0: [COURT.u0, COURT.v1], dir: DIR.E }, COURT.v1 - COURT.v0],
      [{ p0: [COURT.u1, COURT.v0], dir: DIR.W }, COURT.v1 - COURT.v0],
    ];
    for (const [w, len] of cw) {
      const ops: Opening[] = [];
      const nb = Math.round(len / 3.4);
      for (let j = 0; j < nb; j++) {
        const s = ((j + 0.5) * len) / nb;
        for (const [y0, y1] of [[14.4, 16.2], [17.6, 19.6]]) ops.push({ s0: s - 0.6, s1: s + 0.6, y0, y1, panes: [2, 2], frame: 'frame' });
      }
      k.wall(w, len, 11.0, DECK, ops, { color: PAL.stuccoYellow, mat: 'stucco', depth: 0.2, groundShade: 0.85, litFraction: 0.3 });
      k.wbox('stucco', w, 0, len, DECK - 0.3, DECK + 0.25, -0.05, 0.12, 0xd8c690, 'k');
    }
    const cu0 = COURT.u0, cu1 = COURT.u1;
    k.hpoly('roof', [[cu0, COURT.v0], [cu1, COURT.v0], [cu1, -11.0], [cu0, -11.0]], [], 17.5, 0xa29d93);
    k.wall({ p0: [cu0, -11.0], dir: DIR.S }, cu1 - cu0, 11.2, 17.5, [], { color: PAL.stuccoYellow, mat: 'stucco', groundShade: 0.9 });
    k.upPoly('roof', [[cu0, 11.4, -11.0], [cu1, 11.4, -11.0], [cu1, 13.9, 2.0], [cu0, 13.9, 2.0]], 0x8f8a82);
    k.upPoly('roof', [[cu0, 13.9, 2.0], [cu1, 13.9, 2.0], [cu1, 11.3, COURT.v1], [cu0, 11.3, COURT.v1]], 0x9a958c);
    // dormers in the tile slopes over the plain fronts (one per window bay clear of the hips)
    for (let i = 0; i < n; i++) {
      if (!banded(i) || i === 6 || i === 10) continue;
      const { w, len } = wallAB(out[i], out[(i + 1) % n]);
      const nb = len < 3.5 ? 0 : Math.max(1, Math.round(len / 3.72));
      const [px, pz] = w.p0, [dx, dz] = w.dir, ix = dz, iz = -dx;
      const P = (t: number, r: number, y: number): [number, number, number] => [px + dx * t + ix * r, y, pz + dz * t + iz * r];
      for (let j = 0; j < nb; j++) {
        const t = ((j + 0.5) * len) / nb;
        const margin = 0.9 + 3.4;
        if ((convex(i) && t < margin) || (convex((i + 1) % n) && t > len - margin)) continue;
        if (j % 2 === 1 && len > 20) continue;
        const r0 = 0.9, r1 = 3.4, yT = 20.45;
        const hw = 0.6;
        // front with window
        k.quad('stone', P(t - hw, r0, CORNICE), P(t + hw, r0, CORNICE), P(t + hw, r0, yT), P(t - hw, r0, yT), GW);
        k.quad(hash01(i, j) < 0.4 ? 'glass' : 'glassDark', P(t - 0.36, r0 - 0.02, CORNICE + 0.35), P(t + 0.36, r0 - 0.02, CORNICE + 0.35), P(t + 0.36, r0 - 0.02, yT - 0.3), P(t - 0.36, r0 - 0.02, yT - 0.3), 0xffffff);
        k.quad('frame', P(t - 0.03, r0 - 0.04, CORNICE + 0.35), P(t + 0.03, r0 - 0.04, CORNICE + 0.35), P(t + 0.03, r0 - 0.04, yT - 0.3), P(t - 0.03, r0 - 0.04, yT - 0.3), 0xffffff);
        // cheeks
        k.poly('stone', [P(t + hw, r0, CORNICE), P(t + hw, r1, CORNICE + (r1) * SLOPE), P(t + hw, r1, yT), P(t + hw, r0, yT)], G, 0.9);
        k.poly('stone', [P(t - hw, r1, CORNICE + r1 * SLOPE), P(t - hw, r0, CORNICE), P(t - hw, r0, yT), P(t - hw, r1, yT)], G, 0.9);
        // little hipped copper-edged tile cap
        const e = 0.18;
        const a0 = P(t - hw - e, r0 - e, yT), a1 = P(t + hw + e, r0 - e, yT), a2 = P(t + hw + e, r1, yT), a3 = P(t - hw - e, r1, yT);
        const ap = P(t, r0 + 0.5, yT + 0.45), bp = P(t, r1 - 0.3, yT + 0.45);
        k.upPoly('tile', [a0, a1, ap], PAL.tile, 0.95);
        k.upPoly('tile', [a1, a2, bp, ap], PAL.tile, 0.85);
        k.upPoly('tile', [a3, a0, ap, bp], PAL.tile, 0.85);
        k.upPoly('tile', [a2, a3, bp], PAL.tile, 0.8);
      }
    }

    // south terrace (brick) and the long flight of steps down to the plaza, fitted to the ground
    {
      const tu0 = U(-21.5), tu1 = U(21.5), tv0 = VS_ARC - 0.05, tv1 = 33.6, sv1 = 37.2;
      let top = TERR + 0.02;
      for (let u = tu0; u <= tu1; u += 1.5) for (let v = tv0; v <= tv1; v += 1) top = Math.max(top, ctx.heightAt(frame.x(u, v), frame.z(u, v)) - frame.base + 0.03);
      k.box('tile', tu0, tu1, -0.6, top, tv0, tv1, 0x9b5443, 'b');
      // the flight in six runs, each fitted to the plaza below it (the plaza falls ~1 m to the west)
      const runs = 6, rw = (tu1 - tu0) / runs;
      for (let q = 0; q < runs; q++) {
        const a0 = tu0 + q * rw, a1 = a0 + rw;
        const gAt = (u: number, v: number) => ctx.heightAt(frame.x(u, v), frame.z(u, v)) - frame.base;
        let low = Infinity;
        for (let u = a0; u <= a1 + 1e-6; u += rw / 4) low = Math.min(low, gAt(u, sv1));
        const nSteps = Math.max(1, Math.round((top - low) / 0.17));
        const r = (top - low) / nSteps, d = (sv1 - tv1) / nSteps;
        let prev = top;
        for (let i = 1; i <= nSteps; i++) {
          const v0 = tv1 + (i - 1) * d, v1 = tv1 + i * d;
          let yTop = top - i * r + r * 0.5;
          for (let u = a0; u <= a1 + 1e-6; u += rw / 4) for (const v of [v0, (v0 + v1) / 2, v1]) yTop = Math.max(yTop, gAt(u, v) + 0.02);
          yTop = Math.min(yTop, prev);
          if (prev - yTop < 0.03 && i > 1) continue;
          prev = yTop;
          const e0 = q === 0 ? a0 - 0.4 : a0, e1 = q === runs - 1 ? a1 + 0.4 : a1;
          k.box('stone', e0, e1, low - 0.6, yTop, v0 - 0.02, v1, i % 2 ? 0xcfc8b9 : 0xc8c1b2, 'b');
          ctx.addCollider({ kind: 'box', center: [frame.x((e0 + e1) / 2, (v0 + v1) / 2), frame.base + (low - 0.6 + yTop) / 2, frame.z((e0 + e1) / 2, (v0 + v1) / 2)], half: [(e1 - e0) / 2, (yTop - low + 0.6) / 2, (v1 - v0) / 2], yaw: frame.yaw, walkableTop: true });
        }
      }
      ctx.addCollider({ kind: 'box', center: [frame.x(C0, (tv0 + tv1) / 2), frame.base + (top - 0.6) / 2, frame.z(C0, (tv0 + tv1) / 2)], half: [(tu1 - tu0) / 2, (top + 0.6) / 2, (tv1 - tv0) / 2], yaw: frame.yaw, walkableTop: true });
    }

    // rooftop plant houses (lidar boxes)
    for (const [u0, u1, v0, v1, top] of [[8.5, 13, -19.6, -16.4, 23.7], [18.5, 21.5, -12.6, -8.4, 23.0], [18.5, 21.5, 2.4, 6.4, 23.2], [-12.3, -9.8, -11.5, -7.5, 23.9]]) {
      k.box('roof', u0, u1, DECK - 0.05, top, v0, v1, 0xb4afa5);
    }

    const tris = k.triangles();
    const group = k.build(kitMaterials(ctx), 'wheeler-hall');
    group.userData.triangles = tris;

    // ---------------- colliders ------------------------------------------------------------------------------
    const W = (pts: [number, number][]): XZ[] => pts.map(([u, v]) => frame.xz(u, v));
    const y0 = frame.base - 1, yC = frame.base + CORNICE;
    const north: [number, number][] = [[U(HALF), VN], [U(-HALF), VN], [U(-HALF), REC_N], [U(-REC), REC_N], [U(-REC), COURT.v0], [U(REC), COURT.v0], [U(REC), REC_N], [U(HALF), REC_N]];
    const south: [number, number][] = [[U(-REC), COURT.v1], [U(-REC), REC_S], [U(-HALF), REC_S], [U(-HALF), VS_BLOCK], [U(-PAV_OUT), VS_BLOCK], [U(-PAV_OUT), VS_PAV], [U(PAV_OUT), VS_PAV], [U(PAV_OUT), VS_BLOCK], [U(HALF), VS_BLOCK], [U(HALF), REC_S], [U(REC), REC_S], [U(REC), COURT.v1]];
    const west: [number, number][] = [[U(-REC), COURT.v0], [COURT.u0, COURT.v0], [COURT.u0, COURT.v1], [U(-REC), COURT.v1]];
    const east: [number, number][] = [[COURT.u1, COURT.v0], [U(REC), COURT.v0], [U(REC), COURT.v1], [COURT.u1, COURT.v1]];
    for (const p of [north, south, west, east]) ctx.addCollider({ kind: 'prism', polygon: W(p), yMin: y0, yMax: yC, walkableTop: true });
    ctx.addCollider({ kind: 'prism', polygon: W(court), yMin: y0, yMax: frame.base + 11.4, walkableTop: true });
    // attic parapet and pavilion attics stand above the roof
    ctx.addCollider({ kind: 'box', center: [frame.x(C0, V_ATT - 0.3), frame.base + (CORNICE + ATTIC) / 2, frame.z(C0, V_ATT - 0.3)], half: [PAV_IN, (ATTIC - CORNICE) / 2, 0.3], yaw: frame.yaw, walkableTop: true });
    for (const side of [-1, 1]) {
      const uc = U(side * (PAV_IN + PAV_OUT) / 2), vc = (25.0 + VS_PAV) / 2;
      ctx.addCollider({ kind: 'box', center: [frame.x(uc, vc), frame.base + (CORNICE + ATTIC) / 2, frame.z(uc, vc)], half: [(PAV_OUT - PAV_IN) / 2, (ATTIC - CORNICE) / 2, (VS_PAV - 25.0) / 2], yaw: frame.yaw, walkableTop: true });
    }
    // standable roof surfaces: tile slopes, flat roof, court roofs (invisible, simplified)
    ctx.addWalkable(walkableRoof(frame, out, banded, convex, deck, court));
    return group;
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

function hash01(a: number, b: number): number {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export default wheeler;
