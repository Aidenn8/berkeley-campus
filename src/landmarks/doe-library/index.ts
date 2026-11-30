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
 * - Elevation details from Wikimedia Commons photos (north facade panorama and oblique view by dllu,
 *   "Doe Library - detail West", "Memorial Glade, July 2018"): 16 giant columns (pairs at the ends and
 *   either side of the centre), 10 large windows + a three-light centre window, pedimented gable ends with a
 *   great arched window rising into the pediment, copper cresting, three skylights in the north roof slope.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import {
  Bucket, M, assemble, colliders, frameFromFootprint, groundFn, groundRange, lathe, painted, shade, toLocal, toWorld,
  type Frame, type V2,
} from './kit';
import { Face, balustrade, corinthianColumn, rakingBeam } from './face';

const DOE = 'Doe Memorial Library';
const STACKS = 'Main Stacks';

// ---- palette (sRGB) ----
const GR = 0xd9d3c5; // granite
const GR_LIGHT = 0xe3ded2;
const GR_DARK = 0xc2bbab;
const GR_RELIEF = 0xb2aa99;
const GR_WALL = 0xd6d0c1;
const GR_RECESS = 0xc6bfaf; // the window wall behind the colonnade
const PAVE = 0xc17d6c; // salmon-pink brick paving
const PAVE_BAND = 0xcbc2b2;
const CONCRETE = 0xc9c3b7;
const FLAT_ROOF = 0xb4afa5;
const TILE = 0xb0533a;
const COPPER = 0x6f9b88;
const BRONZE = 0x5e4b31;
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
const WALL_D = 0.4; // main-floor window wall, behind the columns
const GLASS_D = 0.72;

// north facade bays (s from the centre, metres along the facade, for a 69.2 m front)
const COLS = [4.65, 7.0, 11.7, 16.4, 21.1, 25.8, 30.5, 32.8];
const WINS = [9.35, 14.05, 18.75, 23.45, 28.15];
const PANELS = [5.825, 31.65];

function sym(a: number[]) {
  return [...a.map((x) => -x), ...a];
}

/** Opening in a wall run: [s0, s1, y0, y1]. Builds piers and spandrels around the openings. */
function wallRun(b: Bucket, f: Face, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number,
  openings: [number, number, number, number][], color: number) {
  const ops = openings.filter((o) => o[1] > s0 && o[0] < s1).sort((a, c) => a[0] - c[0]);
  let s = s0;
  for (const [a, c, oy0, oy1] of ops) {
    if (a > s) f.box(b, s, y0, d0, a, y1, d1, color, 'i');
    if (oy0 > y0) f.box(b, a, y0, d0, c, oy0, d1, color, 'i');
    if (oy1 < y1) f.box(b, a, oy1, d0, c, y1, d1, color, 'i');
    s = c;
  }
  if (s < s1) f.box(b, s, y0, d0, s1, y1, d1, color, 'i');
}

/** Flat polygon (s, y) in a facade plane at depth d, facing out of the building. */
function facePoly(b: Bucket, f: Face, pts: V2[], d: number, color: number) {
  const tris = THREE.ShapeUtils.triangulateShape(pts.map(([s, y]) => new THREE.Vector2(s, y)), []);
  const out = f.uv(0, -1), o = f.uv(0, 0);
  const ou = out[0] - o[0], ov = out[1] - o[1];
  for (const [i, j, k] of tris) {
    const A = f.p(pts[i][0], pts[i][1], d), B = f.p(pts[j][0], pts[j][1], d), C = f.p(pts[k][0], pts[k][1], d);
    const nx = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]);
    const nz = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    if (nx * ou + nz * ov >= 0) b.tri(A, B, C, color);
    else b.tri(A, C, B, color);
  }
}

/** Window: glass in an opening, with a bronze frame and glazing bars drawn as thin flat strips. */
function windowUnit(glass: Bucket, metal: Bucket, f: Face, s0: number, s1: number, y0: number, y1: number, d: number,
  cols: number, rows: number) {
  facePoly(glass, f, [[s0, y0], [s1, y0], [s1, y1], [s0, y1]], d, 0xffffff);
  const t = 0.1, bar = 0.07, dm = d - 0.015;
  const strip = (a: number, c: number, ya: number, yc: number) => facePoly(metal, f, [[a, ya], [c, ya], [c, yc], [a, yc]], dm, BRONZE);
  strip(s0, s1, y0, y0 + t);
  strip(s0, s1, y1 - t, y1);
  strip(s0, s0 + t, y0 + t, y1 - t);
  strip(s1 - t, s1, y0 + t, y1 - t);
  for (let i = 1; i < cols; i++) {
    const s = s0 + ((s1 - s0) * i) / cols;
    strip(s - bar / 2, s + bar / 2, y0 + t, y1 - t);
  }
  for (let j = 1; j < rows; j++) {
    const y = y0 + ((y1 - y0) * j) / rows;
    strip(s0 + t, s1 - t, y - bar / 2, y + bar / 2);
  }
}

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
  // retaining walls round the landing are set 1.2 m further out than the real ones to keep the ground under it.
  const TV = -19.5, RW = -11.37, RWL = RW - 1.2, SU = 11.0, lowR0 = 14.2, lowR1 = 16.3, lowC = -7.4;
  const landing: V2[] = [[-SU, RWL], [SU, RWL], [SU, TV], [10.85, TV]];
  for (let i = 0; i <= 20; i++) {
    const u = 10.85 - (21.7 * i) / 20;
    landing.push([u, lowC - Math.sqrt(lowR0 * lowR0 - u * u)]);
  }
  landing.push([-10.85, TV], [-SU, TV]);
  const edge = (u: number) => -27.0 - 1.0 * (1 - (u / 11) ** 2); // seat wall line, bulging to -28
  const apron: V2[] = [];
  for (let i = 0; i <= 22; i++) { const u = -11 + i; apron.push([u, edge(u)]); }
  for (let i = 22; i >= 0; i--) {
    const u = -11 + i;
    apron.push([u, Math.abs(u) > 10.8 ? TV : lowC - Math.sqrt(Math.max(0, lowR1 * lowR1 - u * u))]);
  }
  const upperFlight = (u: number, v: number) => Math.hypot(u, v + 8.45) < 10.9 && Math.abs(u) < 7.65;
  const LND = Math.min(T - 0.3, Math.max(T - 0.95, polyMax(landing, ground, (u, v) => !upperFlight(u, v)) + 0.04)); // stair landing
  const APR = Math.min(LND - 0.6, polyMax(apron, ground) + 0.04); // apron at the foot of the stair
  const P = T + 4.95; // stacks roof garden (lidar 95.1)

  const granite = new Bucket(), tile = new Bucket(), glass = new Bucket(), sky = new Bucket(), copper = new Bucket();
  const reading = new Bucket(); // reading-room glass: lit all evening
  const metal = new Bucket(), green = new Bucket(), walk = new Bucket();
  const gBottom = (u0: number, v0: number, u1: number, v1: number) => groundRange(ground, u0, v0, u1, v1, 2).lo - 0.8;

  // =====================================================================================================
  // North wing: north facade
  // =====================================================================================================
  const north = new Face(0, 0, 0);
  const nb = gBottom(-W1, -1, W1, 1);
  // plinth and ground storey
  north.box(granite, -W1, nb, -0.12, W1, T + Y.plinth, 0.6, GR_DARK, 'i');
  const gOps: [number, number, number, number][] = sym(WINS).map((c) => [c * k - 1.2, c * k + 1.2, T + Y.gSill, T + Y.gHead]);
  gOps.push([-2.6, 2.6, T + Y.plinth, T + Y.groundTop]); // door surround handled below
  wallRun(granite, north, -W1, W1, T + Y.plinth, T + Y.groundTop, 0, 0.8, gOps, GR_WALL);
  for (const c of sym(WINS)) {
    windowUnit(glass, metal, north, c * k - 1.2, c * k + 1.2, T + Y.gSill, T + Y.gHead, 0.3, 3, 2);
    north.box(granite, c * k - 1.45, T + Y.gSill - 0.18, -0.08, c * k + 1.45, T + Y.gSill, 0.3, GR_LIGHT, 'i'); // sill
  }
  // rusticated joints: thin shadow lines on the ground storey
  for (let y = T + Y.plinth + 0.75; y < T + Y.groundTop - 0.2; y += 0.75) {
    for (const [a, c] of [[-W1, -2.6], [2.6, W1]]) north.box(granite, a, y - 0.025, -0.01, c, y + 0.025, 0, GR_RELIEF, 'i');
  }
  // podium ledge carrying the columns
  north.box(granite, -W1 - 1.05, T + Y.groundTop, -1.05, W1 + 1.05, T + Y.podium, 0.6, GR_LIGHT, 'i');
  north.box(granite, -W1 - 1.15, T + Y.groundTop - 0.15, -1.15, W1 + 1.15, T + Y.groundTop, 0.6, GR_DARK, 'i');

  // central doorway: surround, bronze doors, copper hood, panel above
  north.box(granite, -2.6, T, -0.35, -1.6, T + 7.2, 0.3, GR_LIGHT, 'i');
  north.box(granite, 1.6, T, -0.35, 2.6, T + 7.2, 0.3, GR_LIGHT, 'i');
  north.box(granite, -1.6, T + 5.5, -0.35, 1.6, T + 7.2, 0.3, GR_LIGHT, 'i');
  north.box(granite, -1.25, T + 5.75, -0.4, 1.25, T + 6.95, -0.35, GR_RELIEF, 'i'); // relief panel over the door
  north.box(metal, -1.6, T, 0.15, 1.6, T + 5.5, 0.3, 0x4a3a26, 'i');
  for (const s of [-0.8, 0, 0.8]) north.box(metal, s - 0.04, T + 0.2, 0.1, s + 0.04, T + 5.3, 0.15, 0x6b5536, 'i');
  north.box(copper, -3.0, T + 7.2, -0.8, 3.0, T + 7.5, 0.3, COPPER, 'i');
  // side lights beside the door
  for (const sg of [-1, 1]) windowUnit(glass, metal, north, sg > 0 ? 2.85 : -3.75, sg > 0 ? 3.75 : -2.85, T + 0.9, T + 4.2, 0.3, 1, 3);

  // main floor wall behind the colonnade, with the reading-room windows
  const mOps: [number, number, number, number][] = sym(WINS).map((c) => [c * k - 1.4, c * k + 1.4, T + Y.winSill, T + Y.winHead]);
  mOps.push([-3.95, 3.95, T + Y.winSill, T + Y.winHead]);
  wallRun(granite, north, -W1, W1, T + Y.podium, T + Y.archi, WALL_D, 1.4, mOps, GR_RECESS);
  for (const c of sym(WINS)) {
    windowUnit(reading, metal, north, c * k - 1.4, c * k + 1.4, T + Y.winSill, T + Y.winHead, GLASS_D, 3, 4);
    north.box(granite, c * k - 1.55, T + 5.85, WALL_D - 0.07, c * k + 1.55, T + Y.winSill - 0.12, WALL_D, GR_LIGHT, 'i'); // apron
    north.box(granite, c * k - 1.3, T + 6.35, WALL_D - 0.1, c * k + 1.3, T + 6.55, WALL_D - 0.07, GR_RELIEF, 'i');
  }
  // three-light centre window with two small Ionic columns
  facePoly(reading, north, [[-3.95, T + Y.winSill], [3.95, T + Y.winSill], [3.95, T + Y.winHead], [-3.95, T + Y.winHead]], GLASS_D + 0.02, 0xffffff);
  windowUnit(reading, metal, north, -1.35, 1.35, T + Y.winSill, T + Y.winHead, GLASS_D, 2, 4);
  for (const sg of [-1, 1]) {
    windowUnit(reading, metal, north, sg > 0 ? 1.95 : -3.95, sg > 0 ? 3.95 : -1.95, T + Y.winSill, T + Y.winHead, GLASS_D, 1, 4);
    north.box(granite, sg * 1.65 - 0.3, T + Y.winSill, WALL_D + 0.15, sg * 1.65 + 0.3, T + Y.winHead, GLASS_D, GR_RECESS, 'i'); // mullion pier
    const m = north.matrix(sg * 1.65, T + Y.winSill, WALL_D + 0.05);
    granite.geom(new THREE.CylinderGeometry(0.2, 0.24, Y.winHead - Y.winSill - 0.5, 10), new THREE.Matrix4().multiplyMatrices(m, M.at(0, (Y.winHead - Y.winSill - 0.5) / 2 + 0.25, 0)), GR_LIGHT);
    granite.geom(new THREE.BoxGeometry(0.75, 0.25, 0.55), new THREE.Matrix4().multiplyMatrices(m, M.at(0, Y.winHead - Y.winSill - 0.12, 0)), GR_LIGHT, true);
  }
  north.box(granite, -4.1, T + 5.85, WALL_D - 0.07, 4.1, T + Y.winSill - 0.12, WALL_D, GR_LIGHT, 'i');
  // carved candelabra panels in the narrow bays
  for (const c of sym(PANELS)) {
    north.box(granite, c * k - 0.42, T + 6.0, WALL_D - 0.08, c * k + 0.42, T + 12.6, WALL_D, GR_RELIEF, 'i');
    north.box(granite, c * k - 0.3, T + 12.75, WALL_D - 0.12, c * k + 0.3, T + 13.15, WALL_D, GR_RELIEF, 'i');
  }
  // antae behind the columns and the Greek-key band at capital height
  for (const c of sym(COLS)) north.box(granite, c * k - 0.62, T + Y.podium, WALL_D - 0.16, c * k + 0.62, T + Y.archi, WALL_D, GR, 'i');
  for (let s = -W1 + 0.1; s < W1 - 0.3; s += 0.5) {
    facePoly(granite, north, [[s, T + 13.42], [s + 0.32, T + 13.42], [s + 0.32, T + 13.5], [s, T + 13.5]], WALL_D - 0.01, GR_RELIEF);
    facePoly(granite, north, [[s + 0.12, T + 13.62], [s + 0.44, T + 13.62], [s + 0.44, T + 13.7], [s + 0.12, T + 13.7]], WALL_D - 0.01, GR_RELIEF);
  }
  // giant Corinthian columns
  const colH = { base: Y.colBase, shaft: Y.colShaft, cap: Y.colCap };
  const colTone = { shaft: GR, cap: GR_LIGHT, base: GR_DARK };
  for (const c of sym(COLS)) {
    corinthianColumn(granite, north.matrix(c * k, T + Y.podium, COL_D), colH, COL_R, colTone);
    const [cu, cv] = north.uv(c * k, COL_D);
    C.cylinder(cu, cv, COL_R, T + Y.podium, T + Y.archi);
  }

  // entablature: architrave (two fasciae), frieze with the inscription, cornice with dentils and modillions
  const E0 = -W1 - 1.0, E1 = W1 + 1.0;
  north.box(granite, E0, T + Y.archi, -0.9, E1, T + Y.archi + 0.42, 1.0, GR_LIGHT, 'i');
  north.box(granite, E0, T + Y.archi + 0.42, -0.98, E1, T + Y.frieze, 1.0, GR_LIGHT, 'i');
  north.box(granite, E0, T + Y.frieze, -0.88, E1, T + Y.cornice, 1.0, GR, 'i');
  north.box(granite, -5.4, T + Y.frieze + 0.18, -0.91, 5.4, T + Y.cornice - 0.18, -0.88, GR_LIGHT, 'i');
  // "THE UNIVERSITY LIBRARY" suggested by incised marks
  const letters = 'THE UNIVERSITY LIBRARY';
  for (let i = 0; i < letters.length; i++) {
    if (letters[i] === ' ') continue;
    const s = -4.6 + (9.2 * (i + 0.5)) / letters.length;
    north.box(granite, s - 0.13, T + Y.frieze + 0.36, -0.93, s + 0.13, T + Y.cornice - 0.36, -0.91, GR_RELIEF, 'i');
  }
  for (const sg of [-1, 1]) north.box(granite, sg * 5.25 - 0.5, T + Y.frieze + 0.2, -0.94, sg * 5.25 + 0.5, T + Y.cornice - 0.2, -0.91, GR_RELIEF, 'i');
  const CE0 = -W1 - 2.2, CE1 = W1 + 2.2;
  north.box(granite, CE0 + 0.4, T + Y.cornice, -1.15, CE1 - 0.4, T + Y.cornice + 0.28, 1.0, GR_LIGHT, 'i');
  for (let s = CE0 + 0.6; s < CE1 - 0.6; s += 0.34) north.box(granite, s, T + Y.cornice + 0.28, -1.32, s + 0.18, T + Y.cornice + 0.48, -1.15, GR_LIGHT, 'bit');
  north.box(granite, CE0 + 0.3, T + Y.cornice + 0.48, -1.35, CE1 - 0.3, T + Y.cornice + 0.6, 1.0, GR_LIGHT, 'i');
  for (let s = CE0 + 0.7; s < CE1 - 0.6; s += 0.82) north.box(granite, s, T + Y.cornice + 0.6, -2.0, s + 0.26, T + Y.cornice + 0.84, -1.35, GR_LIGHT, 'i');
  north.box(granite, CE0, T + Y.cornice + 0.84, -2.15, CE1, T + Y.top - 0.18, 1.0, GR_LIGHT, 'i');
  north.box(granite, CE0 - 0.05, T + Y.top - 0.18, -2.22, CE1 + 0.05, T + Y.top, 1.0, GR, 'i');
  // copper cresting (cheneau) with palmettes
  north.box(copper, CE0, T + Y.top, -1.95, CE1, T + Y.top + 0.3, -1.55, COPPER, 'i');
  for (let s = CE0 + 0.35; s < CE1 - 0.2; s += 0.7) {
    const [u, v] = north.uv(s, -1.75);
    copper.geom(new THREE.ConeGeometry(0.2, 0.42, 4, 1), M.at(u, T + Y.top + 0.5, v, Math.PI / 4, 1, 1, 0.35), shade(COPPER, 0.9), true);
  }
  C.box(-W1 - 2.1, T + Y.archi, -2.15, W1 + 2.1, T + Y.top, 0, true);
  C.box(-W1 - 1.05, T + Y.groundTop - 0.15, -1.15, W1 + 1.05, T + Y.podium, 0, true);

  // =====================================================================================================
  // North wing: pedimented east and west ends with the great arched windows
  // =====================================================================================================
  const archC = DW / 2, archR = 4.0, archSpring = T + 13.4, arch2 = 0.9;
  for (const side of [1, -1]) {
    const f = side > 0 ? new Face(W1, 0, -Math.PI / 2) : new Face(-W1, DW, Math.PI / 2);
    // s runs 0..DW from the north corner (east end) / south corner (west end); the design is symmetric
    const eb = gBottom(side * W1 - 1, 0, side * W1 + 1, DW);
    f.box(granite, -0.12, eb, -0.12, DW, T + Y.plinth, 0.6, GR_DARK, 'i');
    wallRun(granite, f, 0, DW, T + Y.plinth, T + Y.groundTop, 0, 0.8, [[archC - 1.3, archC + 1.3, T + Y.gSill, T + Y.gHead]], GR_WALL);
    windowUnit(glass, metal, f, archC - 1.3, archC + 1.3, T + Y.gSill, T + Y.gHead, 0.3, 2, 2);
    for (let y = T + Y.plinth + 0.75; y < T + Y.groundTop - 0.2; y += 0.75) {
      for (const [a, c] of [[0, archC - 1.3], [archC + 1.3, DW]]) f.box(granite, a, y - 0.025, -0.01, c, y + 0.025, 0, GR_RELIEF, 'i');
    }
    f.box(granite, -1.05, T + Y.groundTop, -1.05, DW + 1.05, T + Y.podium, 0.6, GR_LIGHT, 'i');
    f.box(granite, -1.15, T + Y.groundTop - 0.15, -1.15, DW + 1.15, T + Y.groundTop, 0.6, GR_DARK, 'i');
    // wall with the arched opening, rising into the pediment
    const shape = new THREE.Shape();
    shape.moveTo(0, T + Y.podium);
    shape.lineTo(DW, T + Y.podium);
    shape.lineTo(DW, T + Y.top);
    shape.lineTo(archC, T + Y.ridge);
    shape.lineTo(0, T + Y.top);
    shape.closePath();
    const hole = new THREE.Path();
    hole.moveTo(archC - archR, T + 6.2);
    hole.lineTo(archC - archR, archSpring);
    hole.absarc(archC, archSpring, archR, Math.PI, 0, true);
    hole.lineTo(archC + archR, T + 6.2);
    hole.closePath();
    shape.holes.push(hole);
    granite.geom(new THREE.ExtrudeGeometry(shape, { depth: 0.7, bevelEnabled: false, curveSegments: 18 }), f.matrix(0, 0, WALL_D), GR_WALL, true);
    // archivolt with coffers
    const av = new THREE.Shape();
    av.moveTo(archC - archR - arch2, T + 6.2);
    av.lineTo(archC - archR - arch2, archSpring);
    av.absarc(archC, archSpring, archR + arch2, Math.PI, 0, true);
    av.lineTo(archC + archR + arch2, T + 6.2);
    av.lineTo(archC + archR, T + 6.2);
    av.lineTo(archC + archR, archSpring);
    av.absarc(archC, archSpring, archR, 0, Math.PI, false);
    av.lineTo(archC - archR, T + 6.2);
    av.closePath();
    granite.geom(new THREE.ExtrudeGeometry(av, { depth: 0.28, bevelEnabled: false, curveSegments: 18 }), f.matrix(0, 0, WALL_D - 0.28), GR_LIGHT, true);
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (i + 0.5) / 7;
      const s = archC - Math.cos(a) * (archR + arch2 / 2), y = archSpring + Math.sin(a) * (archR + arch2 / 2);
      f.box(granite, s - 0.22, y - 0.22, WALL_D - 0.36, s + 0.22, y + 0.22, WALL_D - 0.28, GR_RELIEF, 'i');
    }
    // arched window: glass, mullions, transoms
    const gl: V2[] = [[archC - archR, T + 6.2], [archC + archR, T + 6.2]];
    for (let i = 0; i <= 16; i++) {
      const a = (Math.PI * i) / 16;
      gl.push([archC + Math.cos(a) * archR, archSpring + Math.sin(a) * archR]);
    }
    facePoly(reading, f, gl, WALL_D + 0.55, 0xffffff);
    for (const ds of [-2.6, -1.3, 0, 1.3, 2.6]) {
      const top = archSpring + Math.sqrt(Math.max(0, archR * archR - ds * ds));
      f.box(metal, archC + ds - 0.05, T + 6.2, WALL_D + 0.47, archC + ds + 0.05, top, WALL_D + 0.55, BRONZE, 'i');
    }
    for (const y of [T + 7.9, T + 9.6, T + 11.3, archSpring]) f.box(metal, archC - archR, y - 0.05, WALL_D + 0.47, archC + archR, y + 0.05, WALL_D + 0.55, BRONZE, 'i');
    f.box(granite, archC - archR - 0.2, T + 5.85, WALL_D - 0.1, archC + archR + 0.2, T + 6.2, WALL_D + 0.55, GR_LIGHT, 'i');
    // column pairs, antae, carved panels
    for (const s of [1.3, 3.6, DW - 3.6, DW - 1.3]) {
      corinthianColumn(granite, f.matrix(s, T + Y.podium, COL_D), colH, COL_R, colTone);
      f.box(granite, s - 0.62, T + Y.podium, WALL_D - 0.16, s + 0.62, T + Y.archi, WALL_D, GR, 'i');
      const [cu, cv] = f.uv(s, COL_D);
      C.cylinder(cu, cv, COL_R, T + Y.podium, T + Y.archi);
    }
    for (const s of [2.45, DW - 2.45]) f.box(granite, s - 0.38, T + 6.0, WALL_D - 0.08, s + 0.38, T + 12.6, WALL_D, GR_RELIEF, 'i');
    // entablature over the column pairs only; the arch breaks through it
    for (const [a, c] of [[-1.0, 5.15], [DW - 5.15, DW + 1.0]]) {
      f.box(granite, a, T + Y.archi, -0.9, c, T + Y.frieze, 1.0, GR_LIGHT, 'i');
      f.box(granite, a, T + Y.frieze, -0.88, c, T + Y.cornice, 1.0, GR, 'i');
      f.box(granite, a - 0.4, T + Y.cornice, -1.35, c + 0.4, T + Y.cornice + 0.6, 1.0, GR_LIGHT, 'i');
      for (let s = a - 0.2; s < c + 0.3; s += 0.82) f.box(granite, s, T + Y.cornice + 0.6, -2.0, s + 0.26, T + Y.cornice + 0.84, -1.35, GR_LIGHT, 'i');
      f.box(granite, a - 1.2, T + Y.cornice + 0.84, -2.15, c + 1.2, T + Y.top, 1.0, GR_LIGHT, 'i');
    }
    // raking cornices and copper cresting up to the acroterion
    const apex = T + Y.ridge + 0.35;
    rakingBeam(granite, f, -2.2, T + Y.top + 0.05, archC, apex, 1.25, -1.9, WALL_D, GR_LIGHT);
    rakingBeam(granite, f, archC, apex, DW + 2.2, T + Y.top + 0.05, 1.25, -1.9, WALL_D, GR_LIGHT);
    rakingBeam(copper, f, -2.2, T + Y.top + 0.33, archC, apex + 0.28, 0.3, -1.7, -1.35, COPPER);
    rakingBeam(copper, f, archC, apex + 0.28, DW + 2.2, T + Y.top + 0.33, 0.3, -1.7, -1.35, COPPER);
    const slope = (apex - T - Y.top) / (archC + 2.2);
    for (let s = -1.7; s < DW + 1.9; s += 0.85) {
      const y = s < archC ? T + Y.top + 0.33 + (s + 2.2) * slope : T + Y.top + 0.33 + (DW + 2.2 - s) * slope;
      const [u, v] = f.uv(s, -1.52);
      copper.geom(new THREE.ConeGeometry(0.2, 0.42, 4, 1), M.at(u, y + 0.18, v, Math.PI / 4, 1, 1, 0.35), shade(COPPER, 0.9), true);
    }
    const [au, av2] = f.uv(archC, -1.5);
    copper.geom(new THREE.ConeGeometry(0.75, 1.6, 6, 1), M.at(au, apex + 1.05, av2, f.theta, 1, 1, 0.3), COPPER, true);
    for (const s of [-1.9, DW + 1.9]) {
      const [cu, cv] = f.uv(s, -1.6);
      copper.geom(new THREE.ConeGeometry(0.4, 0.9, 4, 1), M.at(cu, T + Y.top + 0.75, cv, f.theta + Math.PI / 4, 1, 1, 0.5), COPPER, true);
    }
  }
  // north wing south wall (shows above the lower main block) and its short returns
  const sw = new Face(W1, DW, Math.PI); // s from the east corner going west, d north (into the wing)
  sw.box(granite, 0, gBottom(-W1, DW, W1, DW + 1), 0, 2 * W1, T + Y.top, 0.6, GR_WALL, 'i');
  sw.box(granite, -1.0, T + Y.cornice + 0.84, -1.2, 2 * W1 + 1.0, T + Y.top, 0.6, GR_LIGHT, 'i');
  C.prism([[-W1, 0], [W1, 0], [W1, DW], [-W1, DW]], nb, T + Y.top, false);

  // north wing roof: red tile gable, ridge, skylights
  const slopeK = (Y.ridge - Y.top) / (DW / 2 + 1.4);
  const roofY = (v: number) => T + Y.top + (DW / 2 - Math.abs(v - DW / 2) + 1.4) * slopeK;
  const RU = W1 + 1.6;
  const tileRow = (v0: number, v1: number, i: number) => {
    const c = i % 2 ? TILE : shade(TILE, 0.93);
    tile.upQuad([RU, roofY(v0), v0], [-RU, roofY(v0), v0], [-RU, roofY(v1), v1], [RU, roofY(v1), v1], c);
  };
  const nRows = 12;
  for (let i = 0; i < nRows; i++) {
    const a = -1.4 + ((DW / 2 + 1.4) * i) / nRows, c = -1.4 + ((DW / 2 + 1.4) * (i + 1)) / nRows;
    tileRow(a, c, i);
    const a2 = DW + 1.4 - ((DW / 2 + 1.4) * i) / nRows, c2 = DW + 1.4 - ((DW / 2 + 1.4) * (i + 1)) / nRows;
    tileRow(a2, c2, i);
  }
  tile.boxMM(-RU, roofY(DW / 2) - 0.1, DW / 2 - 0.22, RU, roofY(DW / 2) + 0.16, DW / 2 + 0.22, shade(TILE, 0.82));
  // the roof walkable surface
  walk.quad([RU, roofY(-1.4), -1.4], [-RU, roofY(-1.4), -1.4], [-RU, roofY(DW / 2), DW / 2], [RU, roofY(DW / 2), DW / 2], 0);
  walk.quad([-RU, roofY(DW + 1.4), DW + 1.4], [RU, roofY(DW + 1.4), DW + 1.4], [RU, roofY(DW / 2), DW / 2], [-RU, roofY(DW / 2), DW / 2], 0);
  // three glazed skylights in the north slope (copper frames), a long ridge light on the south slope
  const skylight = (u0: number, u1: number, v0: number, v1: number) => {
    const lift = 0.22;
    sky.upQuad([u1, roofY(v0) + lift, v0], [u0, roofY(v0) + lift, v0], [u0, roofY(v1) + lift, v1], [u1, roofY(v1) + lift, v1], 0xffffff);
    copper.quad([u1, roofY(v0) - 0.05, v0], [u0, roofY(v0) - 0.05, v0], [u0, roofY(v0) + lift + 0.05, v0], [u1, roofY(v0) + lift + 0.05, v0], COPPER);
    for (let u = u0; u <= u1 + 1e-6; u += (u1 - u0) / Math.max(1, Math.round((u1 - u0) / 1.1))) {
      copper.upQuad([u + 0.06, roofY(v0) + lift + 0.06, v0], [u - 0.06, roofY(v0) + lift + 0.06, v0], [u - 0.06, roofY(v1) + lift + 0.06, v1], [u + 0.06, roofY(v1) + lift + 0.06, v1], shade(COPPER, 0.85));
    }
  };
  skylight(-25 * k, -12 * k, 3.0, 8.6);
  skylight(-4.6, 4.6, 3.0, 8.6);
  skylight(12 * k, 25 * k, 3.0, 8.6);
  skylight(-26 * k, 26 * k, DW / 2 + 1.2, DW / 2 + 3.0);

  // =====================================================================================================
  // Main block (1911 + 1917): perimeter wings, flat roof, central core with the glass pyramid
  // =====================================================================================================
  const mbFaces: [Face, number, boolean][] = [
    [new Face(-W2, L, Math.PI / 2), L - DW, true], // west, s from the south-west corner going north
    [new Face(W2, L, Math.PI), 2 * W2, true], // south, s from the south-east corner going west
    [new Face(W2, DW, -Math.PI / 2), L - DW, false], // east (against the Bancroft annex): plain
  ];
  for (const [f, len, windows] of mbFaces) {
    const [a0u, a0v] = f.uv(0, 0), [a1u, a1v] = f.uv(len, 0);
    const bb = gBottom(Math.min(a0u, a1u) - 1, Math.min(a0v, a1v) - 1, Math.max(a0u, a1u) + 1, Math.max(a0v, a1v) + 1);
    f.box(granite, -0.1, bb, -0.12, len, T + Y.plinth, 0.6, GR_DARK, 'i');
    const n = Math.max(1, Math.round(len / 4.7)), bay = len / n;
    const ops: [number, number, number, number][] = [];
    if (windows) {
      for (let i = 0; i < n; i++) {
        const c = bay * (i + 0.5);
        ops.push([c - 1.05, c + 1.05, T + 0.9, T + 3.6], [c - 1.15, c + 1.15, T + 6.0, T + 11.6], [c - 0.8, c + 0.8, T + 12.4, T + 13.7]);
      }
    }
    // the wall in three bands so ground, main and attic windows share piers
    wallRun(granite, f, 0, len, T + Y.plinth, T + Y.groundTop, 0, 0.8, ops.filter((o) => o[3] < T + 5), GR_WALL);
    f.box(granite, -0.3, T + Y.groundTop, -0.3, len + 0.3, T + Y.podium, 0.6, GR_LIGHT, 'i');
    wallRun(granite, f, 0, len, T + Y.podium, T + Y.mbTop - 1.05, 0, 0.8, ops.filter((o) => o[2] > T + 5), GR_WALL);
    for (const [a, c, y0, y1] of ops) {
      windowUnit(glass, metal, f, a, c, y0, y1, 0.32, 2, y1 - y0 > 4 ? 3 : 1);
      f.box(granite, a - 0.15, y0 - 0.16, -0.08, c + 0.15, y0, 0.32, GR_LIGHT, 'i');
    }
    if (windows) for (let i = 0; i <= n; i++) f.box(granite, bay * i - 0.45, T + Y.podium, -0.14, bay * i + 0.45, T + Y.mbTop - 1.05, 0, GR, 'i');
    // cornice with modillions and a copper gutter
    f.box(granite, -0.4, T + Y.mbTop - 1.05, -0.4, len + 0.4, T + Y.mbTop - 0.7, 0.6, GR_LIGHT, 'i');
    for (let s = 0.2; s < len; s += 0.9) f.box(granite, s, T + Y.mbTop - 0.7, -0.9, s + 0.22, T + Y.mbTop - 0.5, -0.4, GR_LIGHT, 'i');
    f.box(granite, -1.0, T + Y.mbTop - 0.5, -1.0, len + 1.0, T + Y.mbTop - 0.12, 0.6, GR_LIGHT, 'i');
    f.box(copper, -1.0, T + Y.mbTop - 0.12, -1.02, len + 1.0, T + Y.mbTop + 0.05, -0.7, COPPER, 'i');
  }
  C.prism([[-W2, DW], [W2, DW], [W2, L], [-W2, L]], gBottom(-W2, DW, W2, L), T + Y.mbTop, false);
  // hipped outer slopes (west, south, east) rising to the flat roof
  const IN = 6.0, ye = T + Y.mbTop - 0.1, yf = T + Y.mbFlat;
  const slopes: [number, number, number][][] = [
    [[-W2 - 0.8, ye, L + 0.8], [-W2 - 0.8, ye, DW], [-W2 + IN, yf, DW], [-W2 + IN, yf, L - IN]],
    [[W2 + 0.8, ye, L + 0.8], [-W2 - 0.8, ye, L + 0.8], [-W2 + IN, yf, L - IN], [W2 - IN, yf, L - IN]],
    [[W2 + 0.8, ye, DW], [W2 + 0.8, ye, L + 0.8], [W2 - IN, yf, L - IN], [W2 - IN, yf, DW]],
  ];
  for (const q of slopes) {
    // tile courses
    const rows = 7;
    for (let i = 0; i < rows; i++) {
      const t0 = i / rows, t1 = (i + 1) / rows;
      const lerp = (a: number[], b: number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      tile.upQuad(lerp(q[0], q[3], t0), lerp(q[1], q[2], t0), lerp(q[1], q[2], t1), lerp(q[0], q[3], t1), i % 2 ? TILE : shade(TILE, 0.93));
    }
    walk.quad(q[0], q[1], q[2], q[3], 0);
  }
  // flat roof inside, light wells beside the core
  const CU = 16.3 * k, CV0 = 33.8, CV1 = 66.8, CVc = (CV0 + CV1) / 2;
  granite.boxMM(-W2 + IN - 0.01, yf - 0.4, DW, W2 - IN + 0.01, yf, L - IN + 0.01, FLAT_ROOF, 'b');
  walk.quad([-W2 + IN, yf, L - IN], [W2 - IN, yf, L - IN], [W2 - IN, yf, DW], [-W2 + IN, yf, DW], 0);
  for (const sg of [-1, 1]) {
    sky.boxMM(sg * 19.6 - 1.1, yf, CV0 + 2, sg * 19.6 + 1.1, yf + 0.5, CV1 - 2, 0xffffff, 'b');
    for (let v = CV0 + 2; v <= CV1 - 2; v += 2.2) copper.boxMM(sg * 19.6 - 1.15, yf + 0.5, v - 0.06, sg * 19.6 + 1.15, yf + 0.56, v + 0.06, COPPER);
  }
  // dormers in the west and south slopes
  const dormer = (u: number, v: number, yaw: number) => {
    const [x, z] = [u, v];
    const m = M.at(x, ye + 1.0, z, yaw);
    granite.geom(new THREE.BoxGeometry(1.5, 1.4, 1.6), m, GR_LIGHT, true);
    glass.geom(new THREE.PlaneGeometry(0.9, 0.8), new THREE.Matrix4().multiplyMatrices(m, M.at(0, -0.05, -0.81, Math.PI)), 0xffffff, true);
    tile.geom(new THREE.ConeGeometry(1.25, 0.6, 4, 1), new THREE.Matrix4().multiplyMatrices(m, M.at(0, 1.0, 0, Math.PI / 4, 1, 1, 1.05)), shade(TILE, 0.95), true);
  };
  for (let i = 0; i < Math.round((L - DW) / 4.7); i++) {
    const v = L - (L - DW) / Math.round((L - DW) / 4.7) * (i + 0.5);
    if (v > L - 3 || v < DW + 2) continue;
    dormer(-W2 + 1.6, v, Math.PI / 2);
  }
  for (let i = 0; i < Math.round((2 * W2) / 4.7); i++) {
    const u = W2 - (2 * W2) / Math.round((2 * W2) / 4.7) * (i + 0.5);
    if (Math.abs(u) > W2 - 3) continue;
    dormer(u, L - 1.6, 0);
  }

  // the core: clerestory walls, hipped tile roof, glass pyramid
  const coreTop = T + 21.0, pyrBase = T + 23.25, pyrTop = T + 27.65, PH = 10.0 * k;
  for (const [f, len] of [[new Face(-CU, CV0, 0), 2 * CU], [new Face(CU, CV1, Math.PI), 2 * CU], [new Face(CU, CV0, -Math.PI / 2), CV1 - CV0], [new Face(-CU, CV1, Math.PI / 2), CV1 - CV0]] as [Face, number][]) {
    const n = Math.round(len / 2.6), bay = len / n;
    const ops: [number, number, number, number][] = [];
    for (let i = 0; i < n; i++) ops.push([bay * (i + 0.5) - 0.8, bay * (i + 0.5) + 0.8, yf + 0.7, coreTop - 0.6]);
    wallRun(granite, f, 0, len, yf - 0.2, coreTop, 0, 0.6, ops, GR_WALL);
    for (const [a, c, y0, y1] of ops) windowUnit(glass, metal, f, a, c, y0, y1, 0.25, 1, 2);
    f.box(granite, -0.45, coreTop - 0.35, -0.45, len + 0.45, coreTop, 0.6, GR_LIGHT, 'i');
  }
  C.prism([[-CU, CV0], [CU, CV0], [CU, CV1], [-CU, CV1]], yf - 0.5, coreTop, false);
  const hip: [number, number, number][] = [[-CU - 0.6, coreTop, CV0 - 0.6], [CU + 0.6, coreTop, CV0 - 0.6], [CU + 0.6, coreTop, CV1 + 0.6], [-CU - 0.6, coreTop, CV1 + 0.6]];
  const pb: [number, number, number][] = [[-PH, pyrBase, CVc - PH], [PH, pyrBase, CVc - PH], [PH, pyrBase, CVc + PH], [-PH, pyrBase, CVc + PH]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    tile.upQuad(hip[j], hip[i], pb[i], pb[j], i % 2 ? TILE : shade(TILE, 0.95));
    walk.quad(hip[j], hip[i], pb[i], pb[j], 0);
    const apex: [number, number, number] = [0, pyrTop, CVc];
    sky.upTri(pb[j], pb[i], apex, 0xffffff);
    walk.tri(pb[j], pb[i], apex, 0);
    // copper ribs: hips and a few rafters
    for (let t = 0; t <= 1.0001; t += 0.25) {
      const p0: [number, number, number] = [pb[i][0] + (pb[j][0] - pb[i][0]) * t, pyrBase, pb[i][2] + (pb[j][2] - pb[i][2]) * t];
      const dx = apex[0] - p0[0], dz = apex[2] - p0[2], len = Math.hypot(dx, dz);
      const nx = -dz / len * 0.09, nz = dx / len * 0.09;
      copper.upQuad([p0[0] - nx, pyrBase + 0.06, p0[2] - nz], [p0[0] + nx, pyrBase + 0.06, p0[2] + nz], [apex[0] + nx * 0.2, pyrTop + 0.06, apex[2] + nz * 0.2], [apex[0] - nx * 0.2, pyrTop + 0.06, apex[2] - nz * 0.2], t === 0 || t > 0.99 ? COPPER : shade(COPPER, 0.9));
    }
  }
  copper.geom(lathe([[0.35, 0], [0.35, 0.5], [0.12, 0.9], [0.02, 1.6]], 8), M.at(0, pyrTop - 0.1, CVc), COPPER, true);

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
    [[-SU, RWL], [-7.65, RWL], [-7.65, RW], [-SU, RW]],
    [[7.65, RWL], [SU, RWL], [SU, RW], [7.65, RW]],
  ];
  const bulge = arcBand(-8.45, 0, 8.4, 7.65, RW, 24);
  upperParts.push(bulge);
  for (const poly of upperParts) {
    const us = poly.map((p) => p[0]), vs = poly.map((p) => p[1]);
    const bot = tb(Math.min(...us), Math.min(...vs), Math.max(...us), Math.max(...vs));
    granite.prism(poly, bot, T, GR_WALL, { topColor: PAVE });
    C.prism(poly, bot, T, true);
  }
  // paving bands (granite stripes across the brick) on the upper level
  for (let u = -TU + 1.6; u < TU - 1; u += 3.2) {
    if (Math.abs(u) < 6.8) continue;
    granite.boxMM(u - 0.2, T, -11.2, u + 0.2, T + 0.012, -0.2, PAVE_BAND, 'b');
  }
  granite.boxMM(-6.6, T, -11.3, 6.6, T + 0.012, -0.1, CONCRETE, 'b');
  granite.boxMM(-TU + 0.2, T, -3.6, TU - 0.2, T + 0.012, -3.0, PAVE_BAND, 'b');
  // landing (brick with a pale meander band), cheek blocks
  const lb = tb(-SU, TV, SU, RW) ;
  granite.prism(landing, lb, LND, GR_WALL, { topColor: PAVE });
  C.prism(landing, lb, LND, true);
  const ring = arcBand(-8.45, 11.35, 11.85, 10.6, -12.0, 24);
  if (ring.length > 2) granite.prism(ring, LND - 0.05, LND + 0.012, PAVE_BAND, { sides: false });
  // upper flight: annular steps from the bulge down to the landing
  const N1 = Math.max(2, Math.round((T - LND) / 0.16));
  for (let i = 0; i < N1; i++) {
    const r0 = 8.4 + (2.5 * i) / N1, r1 = 8.4 + (2.5 * (i + 1)) / N1;
    const poly = arcBand(-8.45, r0, r1, 7.65, RWL, 24);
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
  granite.prism(apron, apb, APR, GR_LIGHT, { topColor: PAVE });
  C.prism(apron, apb, APR, true);
  // the seat wall leaves the apron's ends open, where the glade paths arrive (OSM w6326283)
  const seat: V2[] = [];
  for (let i = 0; i <= 19; i++) { const u = -9.5 + i; seat.push([u, edge(u)]); }
  for (let i = 19; i >= 0; i--) { const u = -9.5 + i; seat.push([u, edge(u) + 0.55]); }
  const sb = tb(-11, -28.6, 11, -26) - 0.3;
  granite.prism(seat, sb, APR + 0.48, GR, { topColor: GR_LIGHT });
  C.prism(seat, sb, APR + 0.48, true);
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
      const j = (i + 1) % 4;
      sky.upTri(c[j], c[i], tip, 0xffffff);
      copper.upQuad([c[i][0], g0 + 0.03, c[i][2]], [c[i][0], g0 + 0.09, c[i][2]], [tip[0], g1 + 0.09, tip[2]], [tip[0], g1 + 0.03, tip[2]], COPPER);
      for (const t of [0.25, 0.5, 0.75]) {
        const p: [number, number, number] = [c[i][0] + (c[j][0] - c[i][0]) * t, g0, c[i][2] + (c[j][2] - c[i][2]) * t];
        copper.upTri([p[0], g0 + 0.05, p[2]], [tip[0], g1 + 0.05, tip[2]], [p[0] + 0.001, g0 + 0.12, p[2] + 0.001], shade(COPPER, 0.9));
      }
    }
    copper.geom(lathe([[0.12, 0], [0.2, 0.15], [0.15, 0.4], [0.02, 0.55]], 6), M.at(tip[0], g1, tip[2]), COPPER, true);
    C.box(u0, bot, PV0, u1, T + 2.05, PV1, true);
    // planter (shrubs) and the L seat wall (OSM benches w1011972756-59): along the terrace side and the side
    // facing the gap between the two pavilions of each pair
    const gap = pc < 0 ? -22.7 * k : 22.7 * k;
    const leg = Math.sign(gap - pc); // +1: leg on the east side
    const ends = Math.abs(pc) > 20;
    const qu0 = leg > 0 ? (ends ? -TU : u0) : u0 - 1.4;
    const qu1 = leg > 0 ? u1 + 1.4 : (ends ? TU : u1);
    green.boxMM(qu0, T, PV0, qu1, T + 0.32, PV1 + 1.4, SHRUB, 'b');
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
    [[-SU + 0.2, RWL + 0.2], [-8.55, RWL + 0.2]],
    [[8.55, RWL + 0.2], [SU - 0.2, RWL + 0.2]],
    [[-TU + 0.2, RW], [-TU + 0.2, -6.0]],
    [[-TU + 0.2, -3.0], [-TU + 0.2, -0.3]],
  ];
  for (const [a, c] of bal) {
    balustrade(granite, a, c, T, GR, { h: 1.0, spacing: 0.34 });
    const minu = Math.min(a[0], c[0]) - 0.2, maxu = Math.max(a[0], c[0]) + 0.2, minv = Math.min(a[1], c[1]) - 0.2, maxv = Math.max(a[1], c[1]) + 0.2;
    C.box(minu, T, minv, maxu, T + 1.0, maxv, true);
  }
  // pedestals at the head of the stair (the lamp standards on them are the campus lamp props)
  for (const sg of [-1, 1]) {
    const pu = sg * 8.05, pv = RWL + 0.35;
    granite.boxMM(pu - 0.5, T, pv - 0.45, pu + 0.5, T + 1.25, pv + 0.55, GR_LIGHT, 'b');
    granite.boxMM(pu - 0.6, T + 1.25, pv - 0.55, pu + 0.6, T + 1.4, pv + 0.65, GR, 'b');
    C.box(pu - 0.6, T, pv - 0.55, pu + 0.6, T + 1.4, pv + 0.65, true);
    // planting strip in front of the inner pavilions
    green.boxMM(Math.min(sg * SU, sg * 12.25), T, TV, Math.max(sg * SU, sg * 12.25), T + 0.25, PV1 + 1.4, SHRUB, 'b');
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
    sky.upQuad(qc[1], qc[0], qt0, qt1, 0xffffff);
    sky.upQuad(qc[3], qc[2], qt1, qt0, 0xffffff);
    sky.upTri(qc[0], qc[3], qt0, 0xffffff);
    sky.upTri(qc[2], qc[1], qt1, 0xffffff);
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
  const graniteMat = painted(mats.granite);
  const tileMat = painted(mats.redTile);
  const copperMat = painted(mats.copper);
  const metalMat = painted(mats.bronze, { metalness: 0.5, roughness: 0.55 });
  const greenMat = painted(mats.grass);
  const readMat = new THREE.MeshStandardMaterial({
    color: 0x27313b, roughness: 0.12, metalness: 0.35, emissive: new THREE.Color(0xffad5c), emissiveIntensity: 0, name: 'doe reading room glass',
  });
  const skyMat = new THREE.MeshStandardMaterial({
    color: 0x93b2ab, roughness: 0.15, metalness: 0.45, name: 'doe skylight glass', emissive: new THREE.Color(0xffd9a0), emissiveIntensity: 0,
  });
  const group = assemble(frame, [
    [granite, graniteMat, 'doe granite'],
    [tile, tileMat, 'doe roof tile'],
    [glass, mats.glass, 'doe windows'],
    [reading, readMat, 'doe reading room windows'],
    [sky, skyMat, 'doe skylights'],
    [copper, copperMat, 'doe copper'],
    [metal, metalMat, 'doe bronze'],
    [green, greenMat, 'doe planting'],
  ]);
  // skylights over the stacks and the reading room glow softly at night
  const skyMesh = group.children.find((o) => o.name === 'doe skylights');
  if (skyMesh) skyMesh.onBeforeRender = () => { skyMat.emissiveIntensity = 0.4 * THREE.MathUtils.smoothstep(ctx.env.night, 0.2, 0.75); };
  const readMesh = group.children.find((o) => o.name === 'doe reading room windows');
  if (readMesh) readMesh.onBeforeRender = () => { readMat.emissiveIntensity = 0.75 * THREE.MathUtils.smoothstep(ctx.env.night, 0.15, 0.7); };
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
  build: buildDoe,
};

export default doe;
