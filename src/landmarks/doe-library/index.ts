/**
 * Doe Memorial Library, its north terrace and stair onto Memorial Glade, and the roof garden over the
 * underground Gardner (Main) Stacks.
 *
 * Facts and dimensions used (all checked):
 * - Architect John Galen Howard; Beaux-Arts (Classic: Corinthian giant order, Ionic in the centre window,
 *   red tiled roof); California granite exterior; cornerstone 1908, opened June 1911. Footprint 226 ft
 *   east-west (68.9 m) by 263 ft north-south (80.2 m), 60 ft (18.3 m) high. Reading room 53 x 210 ft, 40 ft
 *   high, "lighted by skylights and great windows on the north, east, and west sides".
 *   Source: University of California, "The University Library" (1915), descriptive pamphlet,
 *   https://distantreader.org/stacks/trust/uc2/uc2_ark+=13960=t6k070x3x.txt
 * - Beaux-Arts centrepiece of Howard's plan; Gardner Stacks, a four-storey underground addition, opened 1995:
 *   https://www.berkeley.edu/map/doe-memorial-library ; four large skylights over the stacks (1994):
 *   https://en.wikipedia.org/wiki/Doe_Memorial_Library
 * - Measured from USGS 3DEP lidar (CA_AlamedaCo 2021, pipeline/cache) in the building frame: terrace 90.1 m,
 *   main cornice 107.75 m (17.6 m above the terrace), north-wing ridge 112.2 m at mid-depth, perimeter wings
 *   eave 105.7 m with a 108.1 m flat roof, central core hip 111.2 -> 113.4 m with a glass pyramid to 117.8 m,
 *   stacks roof garden 95.1 m, skylight pavilions 92.1-92.8 m.
 * - Layout from OpenStreetMap: footprints (Doe r21101411, Main Stacks r21101300), the four skylights
 *   (w1011972752-5), stair areas (w1110681850-56), retaining walls, benches, dome skylight (w1011972762).
 * - The building itself, its lamps and planting: see building.ts.
 * - Brick fields, pale bands and the squares on the landing from the aerial image (NAIP, May 2022).
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import {
  Bucket, M, assemble, colliders, frameFromFootprint, groundFn, groundRange, lathe, painted, shade, toLocal, toWorld,
  type Frame, type V2,
} from './kit';
import { balustrade } from './face';
import { Frame as HallFrame } from '../halls/kit';
import { BENCHES, LAMPS, LAMP_PLINTH, doeBuilding } from './building';

const DOE = 'Doe Memorial Library';
const STACKS = 'Main Stacks';

// ---- palette (sRGB) ----
const GR = 0xd9d3c5; // granite
const GR_LIGHT = 0xe3ded2;
const GR_DARK = 0xc2bbab;
const GR_WALL = 0xd6d0c1;
const PAVE = 0xbd998d; // salmon-pink brick paving
const CONCRETE = 0xc9c3b7;
const COPPER = 0x6f9b88;
const LAWN = 0x6c8f45;
const SHRUB = 0x4c6a33;

// ---- elevation (metres above the terrace level T) ----
const Y = {
  plinth: 0.55,
  groundTop: 4.55,
  podium: 5.05,
  colBase: 0.62,
  colShaft: 7.55,
  colCap: 1.13, // capital top = 14.35
  archi: 14.35,
  frieze: 15.25,
  cornice: 16.2,
  top: 17.6,
  ridge: 22.05,
  winSill: 7.35,
  winHead: 12.65,
  gSill: 0.9,
  gHead: 3.75,
  // main block (lower cornice)
  mbTop: 15.55,
  mbFlat: 17.95,
};
const COL_R = 0.54;
const COL_D = -0.35; // column centre in front of the wall line

// north facade bays (s from the centre, metres along the facade, for a 69.2 m front)
const COLS = [4.65, 7.0, 11.7, 16.4, 21.1, 25.8, 30.5, 32.8];
/** Clips a polygon to the half-plane a*u + b*v <= c (Sutherland-Hodgman). */
function clip(poly: V2[], a: number, b: number, c: number): V2[] {
  const out: V2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const P = poly[i], Q = poly[(i + 1) % poly.length];
    const fp = a * P[0] + b * P[1] - c, fq = a * Q[0] + b * Q[1] - c;
    if (fp <= 0) out.push(P);
    if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) {
      const t = fp / (fp - fq);
      out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]);
    }
  }
  return out;
}

/** Highest ground inside a local polygon (sampled on a 0.7 m grid), optionally filtered. */
function polyMax(poly: V2[], g: (u: number, v: number) => number, keep: (u: number, v: number) => boolean = () => true): number {
  const us = poly.map((p) => p[0]), vs = poly.map((p) => p[1]);
  let hi = -Infinity;
  for (let u = Math.min(...us); u <= Math.max(...us); u += 0.7) {
    for (let v = Math.min(...vs); v <= Math.max(...vs); v += 0.7) {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [ui, vi] = poly[i], [uj, vj] = poly[j];
        if ((vi > v) !== (vj > v) && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) inside = !inside;
      }
      if (inside && keep(u, v)) hi = Math.max(hi, g(u, v));
    }
  }
  return hi;
}

/** Annular sector north of a centre (0, cv): radii r0..r1, |u| <= umax, v <= vmax. */
function arcBand(cv: number, r0: number, r1: number, umax: number, vmax: number, seg = 20): V2[] {
  const A = 1.35; // half-angle (rad) before clipping
  let poly: V2[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = -A + (2 * A * i) / seg;
    poly.push([r1 * Math.sin(t), cv - r1 * Math.cos(t)]);
  }
  for (let i = seg; i >= 0; i--) {
    const t = -A + (2 * A * i) / seg;
    poly.push([r0 * Math.sin(t), cv - r0 * Math.cos(t)]);
  }
  poly = clip(poly, 1, 0, umax);
  poly = clip(poly, -1, 0, umax);
  poly = clip(poly, 0, 1, vmax);
  return poly;
}

function buildDoe(ctx: LandmarkCtx): THREE.Object3D {
  const bld = ctx.building(DOE);
  if (!bld) throw new Error(`${DOE} not found`);
  const fit = frameFromFootprint(bld.footprint, 'x');
  // origin at the middle of the north facade, v growing south into the building
  const [ox, oz] = toWorld(fit.frame, 0, -fit.hv);
  const frame: Frame = { ox, oz, yaw: fit.frame.yaw };
  const fp = bld.footprint.map(([x, z]) => toLocal(frame, x, z));
  const W1 = fit.hu; // half width of the north wing (34.6)
  const L = fit.hv * 2; // north-south length (80.2)
  const W2 = Math.max(...fp.filter(([, v]) => v > L * 0.6).map(([u]) => Math.abs(u))); // main block half width
  const steps = fp.filter(([u, v]) => v > 5 && v < L * 0.6 && Math.abs(u) < W1 - 1);
  const DW = steps.length ? Math.min(...steps.map(([, v]) => v)) : 20.5; // north wing depth
  const k = W1 / 34.6; // scale facade bays to the footprint

  const ground = groundFn(ctx, frame);
  const C = colliders(ctx, frame);

  // ---- levels from the terrain ----
  const up = groundRange(ground, -32, -10.5, 32, -1, 2);
  const T = Math.min(up.hi + 0.06, up.lo + 0.6); // terrace / ground-floor level (lidar 90.1)
  // stair plan (OSM w1110681850-53): upper flight on arcs about (0, -8.45), lower flight about (0, -7.4)
  // The real landing is 0.85 m below the terrace; the 1 m terrain model blends the two over ~1.2 m, so the
  // retaining walls round the landing are set 1.2 m further out than the real ones to keep the ground under it. The
  // lower flight ends 0.9 m further out than the real one for the same reason: its steps cover the blended ground, and
  // the apron lies level with the paths that arrive on both sides (lidar 88.3 at both ends).
  const TV = -19.5, RW = -11.37, RWL = RW - 1.2, SU = 11.0, lowR0 = 14.2, lowR1 = 17.35, lowC = -7.4;
  const landing: V2[] = [[-SU, RWL], [SU, RWL], [SU, TV], [10.85, TV]];
  for (let i = 0; i <= 20; i++) {
    const u = 10.85 - (21.7 * i) / 20;
    landing.push([u, lowC - Math.sqrt(lowR0 * lowR0 - u * u)]);
  }
  landing.push([-10.85, TV], [-SU, TV]);
  // edge of the lower paving: straight in front of the two walls, bulging round the low seat between them (aerial, lidar)
  const edge = (u: number) => (Math.abs(u) < 5 ? -26.7 - 1.2 * (1 - (u / 5) ** 2) : -26.7);
  const apron: V2[] = [];
  for (let i = 0; i <= 22; i++) { const u = -11 + i; apron.push([u, edge(u)]); }
  for (let i = 22; i >= 0; i--) {
    const u = -11 + i;
    apron.push([u, Math.abs(u) > 10.8 ? TV : lowC - Math.sqrt(Math.max(0, lowR1 * lowR1 - u * u))]);
  }
  const upperFlight = (u: number, v: number) => Math.hypot(u, v + 8.45) < 10.9 && Math.abs(u) < 6.5;
  const LND = Math.min(T - 0.3, Math.max(T - 0.95, polyMax(landing, ground, (u, v) => !upperFlight(u, v)) + 0.04)); // stair landing
  const APR = Math.min(LND - 0.6, polyMax(apron, ground, (u, v) => Math.hypot(u, v - lowC) > lowR1 && Math.abs(u) < 10.5) + 0.02); // apron at the foot of the stair
  const P = T + 4.95; // stacks roof garden (lidar 95.1)

  const granite = new Bucket(), sky = new Bucket(), copper = new Bucket(), green = new Bucket(), walk = new Bucket();
  const pave: { poly: V2[]; y: number; color: number }[] = []; // brick fields, laid by building.ts
  const gBottom = (u0: number, v0: number, u1: number, v1: number) => groundRange(ground, u0, v0, u1, v1, 2).lo - 0.8;

  // =====================================================================================================
  // The building: drawn by building.ts at three levels of detail, here only its solids and roof surfaces
  // =====================================================================================================
  const base0 = gBottom(-W1, -1, W1, L) - T;
  const H = (y: number) => T + y;
  C.box(-W1 - 2.1, H(Y.archi), -2.15, W1 + 2.1, H(Y.top), 0, true);
  C.box(-W1 - 1.05, H(Y.groundTop - 0.15), -1.15, W1 + 1.05, H(Y.podium), 0, true);
  for (const c of COLS) for (const sg of [-1, 1]) C.cylinder(sg * c, COL_D, COL_R, H(Y.podium), H(Y.archi));
  // the middle of the front is recessed 0.4 m between the column pairs
  C.prism([[-W1, 0], [-3.95, 0], [-3.95, 0.4], [3.95, 0.4], [3.95, 0], [W1, 0], [W1, DW], [-W1, DW]], H(base0), H(Y.top), false);
  C.prism([[-W2, DW], [W2, DW], [W2, L], [-W2, L]], H(base0), H(Y.mbTop), false);
  const RU = W1 + 1.6, rv = DW / 2;
  walk.quad([RU, H(Y.top), -1.4], [-RU, H(Y.top), -1.4], [-RU, H(Y.ridge), rv], [RU, H(Y.ridge), rv], 0);
  walk.quad([-RU, H(Y.top), DW + 1.4], [RU, H(Y.top), DW + 1.4], [RU, H(Y.ridge), rv], [-RU, H(Y.ridge), rv], 0);
  const IN = 5.0, ye = H(Y.mbTop), yf = H(Y.mbFlat);
  walk.quad([-W2, ye, L], [-W2, ye, DW], [-W2 + IN, yf, DW], [-W2 + IN, yf, L - IN], 0);
  walk.quad([W2, ye, L], [-W2, ye, L], [-W2 + IN, yf, L - IN], [W2 - IN, yf, L - IN], 0);
  walk.quad([W2, ye, DW], [W2, ye, L], [W2 - IN, yf, L - IN], [W2 - IN, yf, DW], 0);
  walk.quad([-W2 + IN, yf, L - IN], [W2 - IN, yf, L - IN], [W2 - IN, yf, 28.2], [-W2 + IN, yf, 28.2], 0);
  for (const sg of [-1, 1]) walk.quad([sg * 19.8, yf, 28.2], [sg * (W2 - IN), yf, 28.2], [sg * (W2 - IN), yf, DW], [sg * 19.8, yf, DW], 0);
  walk.quad([-19.8, H(15.6), 28.2], [19.8, H(15.6), 28.2], [19.8, H(15.6), DW], [-19.8, H(15.6), DW], 0);
  C.box(-5.6, H(15.5), DW, 4.6, H(20.2), 27.4, true);
  const CU = 16.3, CV0 = 33.8, CV1 = 66.8, CVc = (CV0 + CV1) / 2, PH = 8.2;
  C.prism([[-CU, CV0], [CU, CV0], [CU, CV1], [-CU, CV1]], H(15.5), H(20.95), false);
  const hip: [number, number, number][] = [[-CU - 0.6, H(20.95), CV0 - 0.6], [CU + 0.6, H(20.95), CV0 - 0.6], [CU + 0.6, H(20.95), CV1 + 0.6], [-CU - 0.6, H(20.95), CV1 + 0.6]];
  const pb: [number, number, number][] = [[-PH, H(24.0), CVc - PH], [PH, H(24.0), CVc - PH], [PH, H(24.0), CVc + PH], [-PH, H(24.0), CVc + PH]];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; walk.quad(hip[j], hip[i], pb[i], pb[j], 0); walk.tri(pb[j], pb[i], [0, H(27.9), CVc], 0); }
  for (const u of [-6.0, 5.4]) C.box(u - 1.2, H(Y.mbFlat), 31.6, u + 1.2, H(23), 34.2, false);

  // =====================================================================================================
  // North terrace: paving, skylight pavilions over the Gardner Stacks, seat walls, balustrades and the
  // semicircular stair down to the glade
  // =====================================================================================================
  const TU = 33.2 * k;
  const tb = (u0: number, v0: number, u1: number, v1: number) => gBottom(u0, v0, u1, v1);
  // upper level (doorway terrace and the two wings that hold the pavilions)
  const upperParts: V2[][] = [
    [[-TU, RW], [TU, RW], [TU, 0], [-TU, 0]],
    [[-TU, TV], [-SU, TV], [-SU, RW], [-TU, RW]],
    [[SU, TV], [TU, TV], [TU, RW], [SU, RW]],
    [[-SU, RWL], [-6.5, RWL], [-6.5, RW], [-SU, RW]],
    [[6.5, RWL], [SU, RWL], [SU, RW], [6.5, RW]],
  ];
  const bulge = arcBand(-8.45, 0, 8.4, 6.5, RW, 24);
  upperParts.push(bulge);
  for (const poly of upperParts) {
    const us = poly.map((p) => p[0]), vs = poly.map((p) => p[1]);
    const bot = tb(Math.min(...us), Math.min(...vs), Math.max(...us), Math.max(...vs));
    granite.prism(poly, bot, T, GR_WALL, { topColor: CONCRETE });
    C.prism(poly, bot, T, true);
  }
  // brick fields between pale bands, as in the aerial image
  const rect = (u0: number, v0: number, u1: number, v1: number): V2[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  for (const sg of [-1, 1]) {
    const f = (a: number, v0: number, b: number, v1: number) => pave.push({ poly: rect(Math.min(sg * a, sg * b), v0, Math.max(sg * a, sg * b), v1), y: T + 0.014, color: PAVE });
    f(13.3, -11.0, 31.8, -3.2); f(19.9, -18.7, 25.5, -11.0); f(7.5, -10.9, 12.0, -7.3); f(7.5, -6.3, 12.0, -3.2);
  }
  // landing: pale, with a row of brick squares along the curve of the stair
  const lb = tb(-SU, TV, SU, RW) ;
  granite.prism(landing, lb, LND, GR_WALL, { topColor: CONCRETE });
  C.prism(landing, lb, LND, true);
  for (const a of [-0.86, -0.56, -0.28, 0.28, 0.56, 0.86]) {
    const c: V2 = [Math.sin(a) * 12.5, -8.45 - Math.cos(a) * 12.5 + 0.9], q = (r: number): V2[] => [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, y]) => [c[0] + x * Math.cos(a) - y * Math.sin(a), c[1] + x * Math.sin(a) + y * Math.cos(a)] as V2);
    pave.push({ poly: q(0.75), y: LND + 0.014, color: PAVE }, { poly: q(0.36), y: LND + 0.022, color: CONCRETE });
  }
  // upper flight: annular steps from the bulge down to the landing
  const N1 = Math.max(2, Math.round((T - LND) / 0.16));
  for (let i = 0; i < N1; i++) {
    const r0 = 8.4 + (2.5 * i) / N1, r1 = 8.4 + (2.5 * (i + 1)) / N1;
    const poly = arcBand(-8.45, r0, r1, 6.5, RWL, 24);
    if (poly.length < 3) continue;
    const top = T - ((T - LND) * (i + 1)) / (N1 + 1) - 0.0;
    granite.prism(poly, LND - 0.3, top, GR_LIGHT, { topColor: GR });
    C.prism(poly, LND - 0.3, top, true);
  }
  // lower flight: from the landing to the apron
  const N2 = Math.max(3, Math.round((LND - APR) / 0.155));
  for (let i = 0; i < N2; i++) {
    const r0 = lowR0 + ((lowR1 - lowR0) * i) / N2, r1 = lowR0 + ((lowR1 - lowR0) * (i + 1)) / N2;
    const poly = arcBand(lowC, r0, r1, 10.85, TV + 0.85, 24);
    if (poly.length < 3) continue;
    const top = LND - ((LND - APR) * (i + 1)) / (N2 + 1);
    const bot = tb(-10.9, -25, 10.9, -17) - 0.2;
    granite.prism(poly, bot, top, GR_LIGHT, { topColor: GR });
    C.prism(poly, bot, top, true);
  }
  // apron and the curved seat wall facing the glade
  const apb = tb(-11, -28, 11, -20) - 0.3;
  granite.prism(apron, apb, APR, GR_LIGHT, { topColor: CONCRETE });
  C.prism(apron, apb, APR, true);
  {
    const field: V2[] = [];
    for (let i = 0; i <= 20; i++) { const u = -10 + i; field.push([u, edge(u) + 0.7]); }
    for (let i = 20; i >= 0; i--) { const u = -10 + i; field.push([u, Math.min(-20.4, lowC - Math.sqrt(lowR1 * lowR1 - u * u)) - 0.5]); }
    pave.push({ poly: field, y: APR + 0.014, color: PAVE });
  }
  // a low curved seat in the middle, then breast-high walls with balusters that carry the two lamps and turn back along
  // the ends; the glade paths arrive through the gaps between them and the pavilions (lidar, OSM w6326283)
  const sb = tb(-11, -28.6, 11, -26) - 0.3, wallTop = APR + 1.12;
  const seat: V2[] = [];
  for (let i = 0; i <= 10; i++) { const u = -5 + i; seat.push([u, edge(u)]); }
  for (let i = 10; i >= 0; i--) { const u = -5 + i; seat.push([u, edge(u) + 0.55]); }
  granite.prism(seat, sb, APR + 0.48, GR, { topColor: GR_LIGHT });
  C.prism(seat, sb, APR + 0.48, true);
  for (const sg of [-1, 1]) {
    const lo = (a: number, b: number) => Math.min(sg * a, sg * b), hi = (a: number, b: number) => Math.max(sg * a, sg * b);
    granite.boxMM(lo(6.5, 11), sb, -27.0, hi(6.5, 11), APR + 0.25, -26.55, GR, 'b');
    granite.boxMM(lo(10.4, 11), sb, -27.0, hi(10.4, 11), wallTop, -23.9, GR, 'b');
    granite.boxMM(lo(10.3, 11.08), wallTop - 0.16, -27.08, hi(10.3, 11.08), wallTop + 0.02, -23.8, GR_LIGHT);
    balustrade(granite, [lo(6.6, 10.4), -26.78], [hi(6.6, 10.4), -26.78], APR + 0.22, GR, { h: 0.92, spacing: 0.34 });
    C.box(lo(5, 11), sb, -27.1, hi(5, 11), wallTop, -26.4, true);
    C.box(lo(10.4, 11), sb, -27.0, hi(10.4, 11), wallTop, -23.9, true);
  }
  // stair cheeks: short sloped granite parapets either side of the lower flight
  for (const sg of [-1, 1]) {
    const ua = sg * 10.85, ub = sg * 12.3, va = TV, vb = -21.2;
    const ya = LND + 0.35, yb = LND + 0.05;
    const bot = tb(Math.min(ua, ub), vb, Math.max(ua, ub), va) - 0.3;
    const [u0, u1] = ua < ub ? [ua, ub] : [ub, ua];
    granite.upQuad([u0, ya, va], [u1, ya, va], [u1, yb, vb], [u0, yb, vb], GR_LIGHT);
    granite.quad([u0, bot, vb], [u1, bot, vb], [u1, yb, vb], [u0, yb, vb], GR); // north end (faces -v)
    granite.quad([u1, bot, vb], [u1, bot, va], [u1, ya, va], [u1, yb, vb], GR);
    granite.quad([u0, bot, va], [u0, bot, vb], [u0, yb, vb], [u0, ya, va], GR);
    for (let i = 0; i < 6; i++) {
      const v0 = va + ((vb - va) * i) / 6, v1 = va + ((vb - va) * (i + 1)) / 6;
      C.box(u0, bot, Math.min(v0, v1), u1, ya + ((yb - ya) * (i + 0.5)) / 6, Math.max(v0, v1), true);
    }
  }
  // skylight pavilions (granite boxes with glazed hipped roofs), planters, L-shaped seat walls
  const PS = 6.2, PV0 = TV, PV1 = TV + PS;
  const pav = [-30.1 * k, -15.3 * k, 15.3 * k, 30.1 * k];
  for (const pc of pav) {
    const u0 = pc - PS / 2, u1 = pc + PS / 2;
    const bot = tb(u0, PV0, u1, PV1);
    granite.boxMM(u0, bot, PV0, u1, T + 2.05, PV1, GR, 'b');
    granite.boxMM(u0 - 0.12, T + 1.75, PV0 - 0.12, u1 + 0.12, T + 2.05, PV1 + 0.12, GR_LIGHT, 'b');
    granite.boxMM(u0 - 0.06, bot, PV0 - 0.06, u1 + 0.06, Math.max(bot + 0.2, T - 1.2), PV1 + 0.06, GR_DARK, 'b');
    // inscribed donor panel on the stair-facing side
    const inner = pc > 0 ? u0 : u1;
    if (Math.abs(pc) < 20) {
      const sgn = pc > 0 ? -1 : 1;
      granite.boxMM(inner + sgn * 0.0, T + 1.05, PV0 + 1.4, inner + sgn * 0.02, T + 1.45, PV1 - 1.4, GR_DARK);
    }
    // hipped glass roof with copper ribs and a finial
    const g0 = T + 2.05, g1 = T + 2.9, e = 0.05;
    const c: [number, number, number][] = [[u0 + e, g0, PV0 + e], [u1 - e, g0, PV0 + e], [u1 - e, g0, PV1 - e], [u0 + e, g0, PV1 - e]];
    const tip: [number, number, number] = [pc, g1, (PV0 + PV1) / 2];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, [p, r] = [c[i], c[j]], half = PS / 2 - e;
      granite.upTri(r, p, tip, i % 2 ? 0x9aa4a6 : 0xa6b0b1);
      const dx = (r[0] - p[0]) / (2 * half), dz = (r[2] - p[2]) / (2 * half);
      for (let q = 1; q < 8; q++) {
        const x = -half + (2 * half * q) / 8, f = 1 - Math.abs(x) / half, px = p[0] + dx * (x + half), pz = p[2] + dz * (x + half), iu = (pc - (p[0] + r[0]) / 2) * f, iv = ((PV0 + PV1) / 2 - (p[2] + r[2]) / 2) * f, w = 0.045, y1 = g0 + 0.05 + (g1 - g0) * f;
        granite.upQuad([px - dx * w, g0 + 0.05, pz - dz * w], [px + dx * w, g0 + 0.05, pz + dz * w], [px + dx * w + iu, y1, pz + dz * w + iv], [px - dx * w + iu, y1, pz - dz * w + iv], 0xd6d6cf);
      }
      const hx = -(tip[2] - p[2]) / Math.hypot(tip[0] - p[0], tip[2] - p[2]) * 0.09, hz = (tip[0] - p[0]) / Math.hypot(tip[0] - p[0], tip[2] - p[2]) * 0.09;
      granite.upQuad([p[0] - hx, g0 + 0.07, p[2] - hz], [p[0] + hx, g0 + 0.07, p[2] + hz], [tip[0] + hx, g1 + 0.07, tip[2] + hz], [tip[0] - hx, g1 + 0.07, tip[2] - hz], 0xdddcd4);
    }
    granite.geom(lathe([[0.2, 0], [0.26, 0.1], [0.16, 0.22], [0.24, 0.42], [0.2, 0.6], [0.02, 0.72]], 8), M.at(tip[0], g1 - 0.03, tip[2]), GR, true);
    C.box(u0, bot, PV0, u1, T + 2.05, PV1, true);
    // planter (shrubs) and the L seat wall (OSM benches w1011972756-59): along the terrace side and the side
    // facing the gap between the two pavilions of each pair
    const gap = pc < 0 ? -22.7 * k : 22.7 * k;
    const leg = Math.sign(gap - pc); // +1: leg on the east side
    const ends = Math.abs(pc) > 20;
    const qu0 = leg > 0 ? (ends ? -TU : u0) : u0 - 1.4;
    const qu1 = leg > 0 ? u1 + 1.4 : (ends ? TU : u1);
    // (2 cm inside the faces of the pavilion that stands in it: in one plane with them the two flicker)
    green.boxMM(qu0 + 0.02, T, PV0 + 0.02, qu1 - 0.02, T + 0.32, PV1 + 1.4, SHRUB, 'b');
    for (let i = 0; i < 8; i++) {
      const su = qu0 + 0.6 + (qu1 - qu0 - 1.2) * ((i * 0.37) % 1), sv = PV1 + 0.75 - (i % 2) * 0.3;
      green.geom(new THREE.IcosahedronGeometry(0.55, 0), M.at(su, T + 0.45, sv, i, 1.2, 0.7, 1.0), shade(SHRUB, 0.9 + (i % 3) * 0.08), true);
    }
    const lu = leg > 0 ? u1 + 0.9 : u0 - 0.9;
    for (let i = 0; i < 3; i++) green.geom(new THREE.IcosahedronGeometry(0.5, 0), M.at(lu, T + 0.42, PV0 + 1.2 + i * 2.0, i, 0.9, 0.7, 1.3), shade(SHRUB, 0.95), true);
    const seatV = PV1 + 1.4, seatU = leg > 0 ? u1 + 1.4 : u0 - 1.9;
    granite.boxMM(qu0, T, seatV, qu1, T + 0.46, seatV + 0.5, GR_LIGHT, 'b');
    granite.boxMM(seatU, T, PV0, seatU + 0.5, T + 0.46, seatV, GR_LIGHT, 'b');
    C.box(qu0, T, seatV, qu1, T + 0.46, seatV + 0.5, true);
    C.box(seatU, T, PV0, seatU + 0.5, T + 0.46, seatV, true);
  }
  // balustrades: north edge between the pavilions, over the landing, at the west end
  const bal: [V2, V2][] = [
    [[-27.2 * k + 0.1, TV + 0.2], [-18.63 * k - 0.1, TV + 0.2]],
    [[18.37 * k + 0.1, TV + 0.2], [26.84 * k - 0.1, TV + 0.2]],
    [[-SU + 0.2, RWL + 0.2], [-6.5, RWL + 0.2]],
    [[6.5, RWL + 0.2], [SU - 0.2, RWL + 0.2]],
    [[-TU + 0.2, RW], [-TU + 0.2, -6.0]],
    [[-TU + 0.2, -3.0], [-TU + 0.2, -0.3]],
  ];
  for (const [a, c] of bal) {
    balustrade(granite, a, c, T, GR, { h: 1.0, spacing: 0.34 });
    const minu = Math.min(a[0], c[0]) - 0.2, maxu = Math.max(a[0], c[0]) + 0.2, minv = Math.min(a[1], c[1]) - 0.2, maxv = Math.max(a[1], c[1]) + 0.2;
    C.box(minu, T, minv, maxu, T + 1.0, maxv, true);
  }
  // pedestals at the head of the stair (they carry two of the lamp standards)
  for (const sg of [-1, 1]) {
    const pu = sg * 5.75, pv = -11.1;
    granite.boxMM(pu - 0.6, T, pv - 0.55, pu + 0.6, T + 0.96, pv + 0.55, GR_LIGHT, 'b');
    granite.boxMM(pu - 0.7, T + 0.96, pv - 0.65, pu + 0.7, T + 1.1, pv + 0.65, GR, 'b');
    C.box(pu - 0.7, T, pv - 0.65, pu + 0.7, T + 1.1, pv + 0.65, true);
    // planting strip in front of the inner pavilions
    green.boxMM(Math.min(sg * SU, sg * 12.25), T, TV + 0.02, Math.max(sg * SU, sg * 12.25), T + 0.25, PV1 + 1.4, SHRUB, 'b');
  }

  // =====================================================================================================
  // Roof garden over the Gardner Stacks (OSM "Main Stacks"): granite walls, paving, lawn, the glass dome,
  // a glazed pavilion, balustrade on the glade side and a switchback stair down to the terrace
  // =====================================================================================================
  const stacks = ctx.building(STACKS);
  if (stacks) {
    const sp = stacks.footprint.map(([x, z]) => toLocal(frame, x, z));
    const su0 = Math.min(...sp.map((p) => p[0])), su1 = Math.max(...sp.map((p) => p[0]));
    const sv0 = Math.min(...sp.map((p) => p[1])), sv1 = Math.max(...sp.map((p) => p[1]));
    // slot for the stair, cut from the platform (OSM steps w1011972747 / w1011972749)
    const slot = { u0: 47.1, u1: 51.8, v0: -6.2, v1: 3.4 };
    // platform = footprint minus the stair slot, as four prisms round it
    const plat = sp;
    const pb2 = gBottom(su0, sv0, su1, sv1);
    const pA = clip(plat, 0, 1, slot.v0); // north of the slot
    const pB = clip(clip(plat, 0, -1, -slot.v1), 1, 0, 1e9); // south of the slot
    const pC = clip(clip(clip(plat, 0, -1, -slot.v0), 0, 1, slot.v1), -1, 0, -slot.u1); // east of the slot
    const pD = clip(clip(clip(plat, 0, -1, -slot.v0), 0, 1, slot.v1), 1, 0, slot.u0); // west of the slot
    for (const poly of [pA, pB, pC, pD]) {
      if (poly.length < 3) continue;
      granite.prism(poly, pb2, P, GR_WALL, { topColor: PAVE });
      C.prism(poly, pb2, P, true);
    }
    // coping band and the lawn (OSM w1011972763)
    const lawn: V2[] = [[76.9, -16.1], [63.5, -16.1], [63.5, -6.5], [56.7, -6.5], [56.7, 4.4], [63.2, 4.4], [63.2, 11.0], [76.9, 11.0]];
    green.prism(lawn, P - 0.1, P + 0.04, LAWN, { sides: false });
    // parapet + balustrade on the glade side (north) and the west face
    const nv = sp.filter(([u, v]) => v < -10 && u < 74).map(([, v]) => v);
    const nEdge = nv.length ? Math.max(...nv) : -19.5;
    balustrade(granite, [48.6, nEdge + 0.25], [72.8, nEdge + 0.25], P, GR, { h: 1.0, spacing: 0.4, simple: true });
    balustrade(granite, [48.7, nEdge + 0.3], [48.7, slot.v0 - 0.1], P, GR, { h: 1.0, spacing: 0.4, simple: true });
    C.box(48.4, P, nEdge, 73, P + 1.0, nEdge + 0.5, true);
    C.box(48.4, P, nEdge, 48.95, P + 1.0, slot.v0, true);
    // hedge on the east edge (OSM w263159514)
    green.boxMM(79.3, P, -14.9, 80.3, P + 1.25, 13.2, SHRUB, 'b');
    C.box(79.3, P, -14.9, 80.3, P + 1.25, 13.2, true);
    // glass dome (OSM w1011972762) on a low drum in a paved square
    const dc: V2 = [56.1, -12.7], dr = 4.0;
    granite.geom(new THREE.CylinderGeometry(dr + 0.25, dr + 0.35, 0.6, 24, 1, false), M.at(dc[0], P + 0.3, dc[1]), GR_LIGHT, true);
    sky.geom(new THREE.SphereGeometry(dr, 20, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.at(dc[0], P + 0.6, dc[1], 0, 1, 0.62, 1), 0xffffff, true);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      copper.geom(new THREE.TorusGeometry(dr + 0.02, 0.06, 3, 10, Math.PI / 2), M.at(dc[0], P + 0.6, dc[1], a, 1, 0.62, 1).multiply(new THREE.Matrix4().makeRotationY(0)), COPPER, true);
    }
    copper.geom(new THREE.CylinderGeometry(0.35, 0.45, 0.35, 10), M.at(dc[0], P + 0.6 + dr * 0.62, dc[1]), COPPER, true);
    C.cylinder(dc[0], dc[1], dr + 0.3, P, P + 0.6 + dr * 0.62, true);
    // glazed pavilion (OSM w263159512)
    const q = { u0: 52.4, u1: 59.9, v0: 6.8, v1: 13.8 };
    granite.boxMM(q.u0, P, q.v0, q.u1, P + 1.5, q.v1, GR, 'b');
    granite.boxMM(q.u0 - 0.1, P + 1.3, q.v0 - 0.1, q.u1 + 0.1, P + 1.5, q.v1 + 0.1, GR_LIGHT, 'b');
    const qc: [number, number, number][] = [[q.u0, P + 1.5, q.v0], [q.u1, P + 1.5, q.v0], [q.u1, P + 1.5, q.v1], [q.u0, P + 1.5, q.v1]];
    const qt0: [number, number, number] = [(q.u0 + q.u1) / 2 - 1.0, P + 2.6, (q.v0 + q.v1) / 2], qt1: [number, number, number] = [(q.u0 + q.u1) / 2 + 1.0, P + 2.6, (q.v0 + q.v1) / 2];
    granite.upQuad(qc[1], qc[0], qt0, qt1, 0xa3adae);
    granite.upQuad(qc[3], qc[2], qt1, qt0, 0xa3adae);
    granite.upTri(qc[0], qc[3], qt0, 0xa3adae);
    granite.upTri(qc[2], qc[1], qt1, 0xa3adae);
    C.box(q.u0, P, q.v0, q.u1, P + 1.5, q.v1, true);
    // switchback stair in the slot: lower flight north->south, landing, upper flight south->north
    const g0 = ground(48, -3);
    const mid = g0 + (P - g0) * 0.42;
    const n1 = Math.max(3, Math.round((mid - g0) / 0.18)), n2 = Math.max(3, Math.round((P - mid) / 0.18));
    for (let i = 0; i < n1; i++) {
      const v0 = -2.2 + (3.8 * i) / n1, v1 = -2.2 + (3.8 * (i + 1)) / n1, top = g0 + ((mid - g0) * (i + 1)) / n1;
      granite.boxMM(47.2, g0 - 0.6, v0, 49.0, top, v1, GR_LIGHT, 'b');
      C.box(47.2, g0 - 0.6, v0, 49.0, top, v1, true);
    }
    granite.boxMM(47.2, g0 - 0.6, 1.6, 51.7, mid, 3.4, GR_LIGHT, 'b');
    C.box(47.2, g0 - 0.6, 1.6, 51.7, mid, 3.4, true);
    for (let i = 0; i < n2; i++) {
      const v1 = 1.6 - (7.7 * i) / n2, v0 = 1.6 - (7.7 * (i + 1)) / n2, top = mid + ((P - mid) * (i + 1)) / n2;
      granite.boxMM(49.9, g0 - 0.6, v0, 51.7, top, v1, GR_LIGHT, 'b');
      C.box(49.9, g0 - 0.6, v0, 51.7, top, v1, true);
    }
    granite.boxMM(49.0, g0 - 0.6, -2.2, 49.9, mid + 1.0, 1.6, GR, 'b'); // wall between the flights
    C.box(49.0, g0 - 0.6, -2.2, 49.9, mid + 1.0, 1.6);
  }

  // ---- assemble ----
  const mats = ctx.mats;
  const skyMat = new THREE.MeshStandardMaterial({
    color: 0x9aa8a6, roughness: 0.2, metalness: 0.35, name: 'doe skylight glass', emissive: new THREE.Color(0xffd9a0), emissiveIntensity: 0,
  });
  const terrace = assemble(frame, [
    [granite, painted(mats.granite), 'doe granite'],
    [sky, skyMat, 'doe skylights'],
    [copper, painted(mats.copper), 'doe copper'],
    [green, painted(mats.grass), 'doe planting'],
  ]);
  // the dome over the stacks glows softly at night
  const skyMesh = terrace.children.find((o) => o.name === 'doe skylights');
  if (skyMesh) skyMesh.onBeforeRender = () => { skyMat.emissiveIntensity = 0.25 * THREE.MathUtils.smoothstep(ctx.env.night, 0.2, 0.75); };
  const group = new THREE.Group();
  group.add(terrace, doeBuilding(ctx, new HallFrame(frame.ox, frame.oz, -frame.yaw, T), { W1, W2, DW, L, apron: APR - T, landing: LND - T, pave: pave.map((f) => ({ ...f, y: f.y - T })) }));
  for (const [u, v, on] of LAMPS) {
    const foot = on === 'w' ? APR + 1.12 : Math.abs(v + 11.1) < 1 ? T + 1.1 : T + LAMP_PLINTH;
    const [x, z] = toWorld(frame, u, v);
    ctx.addLamp(x, foot + 3.6, z, { intensity: 1 });
    if (on === 't' && Math.abs(v + 11.1) >= 1) C.box(u - 0.57, T, v - 0.57, u + 0.57, T + LAMP_PLINTH, v + 0.57, true);
    else if (on === 'w') C.box(u - 0.8, APR - 0.5, v - 0.65, u + 0.8, APR + 1.12, v + 0.65, true);
    C.cylinder(u, v, 0.15, foot, foot + 4.3);
  }
  for (const [u, v] of BENCHES) C.box(u - 0.95, T, v - 0.28, u + 0.95, T + 0.48, v + 0.28, true);
  for (const sg of [-1, 1]) C.box(Math.min(sg * 8.2, sg * 31.5), T, -1.5, Math.max(sg * 8.2, sg * 31.5), T + 0.6, 0, true);
  C.walkable(walk);
  group.name = 'doe-library';
  group.userData.levels = { T, LND, APR, P };
  return group;
}

/** Campus frame of Doe (computed once from the OSM footprint): used for the views below. */
const VIEW_FRAME: Frame = { ox: -157.96, oz: -50.93, yaw: 0.2950 };
const vw = (u: number, y: number, v: number): [number, number, number] => {
  const [x, z] = toWorld(VIEW_FRAME, u, v);
  return [Math.round(x * 10) / 10, y, Math.round(z * 10) / 10];
};

const doe: Landmark = {
  id: 'doe-library',
  name: 'Doe Memorial Library',
  replaces: [DOE, STACKS],
  views: [
    { name: 'Memorial Glade looking south at Doe with the Campanile', pos: vw(-14, 93.2, -98), target: vw(16, 101, 8) },
    { name: 'Doe north steps', pos: vw(-5, 89.9, -37), target: vw(1, 97.0, 0) },
    { name: 'Doe east end from the stacks roof garden', pos: vw(72, 96.9, -10), target: vw(30, 104.0, 9) },
  ],
  // the terrace's own lamp standards and stone benches are modelled here (building.ts)
  clearProps: [...LAMPS.map(([u, v]) => [u, v]), ...BENCHES].map(([u, v]) => { const [x, z] = toWorld(VIEW_FRAME, u, v); return { x, z, r: 1.4 }; }),
  build: buildDoe,
};

export default doe;
