/**
 * Haviland Hall (1924, John Galen Howard): a long concrete block across the Glade from California Hall, its raised
 * middle lit by a copper-ribbed skylight over a band of garlands, with brick steps up the western slope to a deep
 * columned porch.
 *
 * Sources, all looked at:
 * - "Haviland Hall (Berkeley, CA).JPG" and "Haviland Hall main entrance.JPG", Wikimedia Commons (west front, porch, steps).
 * - The 1920s photograph of the whole west front, Howard's 1921 sketch (south end) and the size, 176 x 72 ft:
 *   https://socialwelfare.berkeley.edu/about/haviland-hall/haviland-hall-history/howard%E2%80%99s-haviland
 * - East front and roofs: view from Evans Hall ("DSCN0337", Flickr, found through Openverse).
 * - Name, year and architect: https://odac.berkeley.edu/wayfinding/campus-buildings/haviland-hall
 * - Dimensions: USGS lidar 2021 and the aerial image (the map's outline lies about 1 m too far west). Over the base
 *   85.19 m: ground 0.3-0.5, main cornice 13.2, flat tops of the wings 15.9, middle eave 16.2, skylight 18.9 to 22.1;
 *   the steps fall 3.9 m over 10 m.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { gaps } from '../halls/classic';
import { DIR, Frame, HallKit, PAL, Solids, buildLevels, hallMaterials, hash, lettering, type HallOpening, type V3, type WallRef } from '../halls/kit';

const BASE = 85.19;
const F = new Frame(-286.209, -183.159, (-17.686 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const HU = 10.7, HV = 26.85; // main walls
const AU = 10.55, AV = 14.9; // walls of the raised middle
const TOP = 13.2, OUT = 0.75, SL = 0.48, FLAT = 15.9; // main cornice and the wings' tile skirts
const EAVE = 16.2, EU = 11.03, EV = 15.38, CU = 5.55, CV = 10.15, CURB = 18.8; // middle roof up to the skylight
const DOOR = 0.52;

const W = 0xd9d2c1, WL = 0xe4ddcc, WD = 0xc4bcaa, GREY = 0x98948a, DARK = 0x6f6b62, SASH = 0xc9c7bd, BRICK = 0xa8553f, OAK = 0x55301d, BRONZE = 0x47645a, COPPER = 0x86ab9a;

const COLS = [0, 3.7, 7.4, 12.0, 16.6, 20.3, 24.0];
const both = (a: number[]): number[] => a.flatMap((x) => (x ? [-x, x] : [0]));
const win = (s: number, y0: number, y1: number, w: number, panes: [number, number], sill = true): HallOpening => ({ s0: s - w / 2, s1: s + w / 2, y0, y1, panes, sill });

/** Open the kit's wall coordinates: a matrix with x along the wall, y up, z out of it, at (s, y, out). */
function onWall(w: WallRef, s: number, y: number, out: number): THREE.Matrix4 {
  const [dx, dz] = w.dir, nx = -dz, nz = dx;
  return new THREE.Matrix4().makeBasis(new THREE.Vector3(dx, 0, dz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, 0, nz)).setPosition(w.p0[0] + dx * s + nx * out, y, w.p0[1] + dz * s + nz * out);
}

/** String courses over the basement, strips of patterned blocks, entablature; `strips` are their middles. */
function dress(k: HallKit, w: WallRef, L: number, strips: number[], skip?: [number, number]): void {
  const runs: [number, number][] = skip ? [[0, skip[0]], [skip[1], L]] : [[0, L]];
  for (const [a, b] of runs) {
    const ea = a === 0 ? 1 : 0, eb = b === L ? 1 : 0;
    for (const [y0, y1, out, col] of [[2.42, 2.62, 0.07, W], [2.74, 2.98, 0.14, WD], [3.06, 3.4, 0.1, WL]] as const) k.wbox('stone', w, a - ea * out, b + eb * out, y0, y1, 0, out, col, 'k');
    if (k.detail === 0) gaps(k, w, a, b, 0.22, 0.4, 2.79, 2.93, 0.145, 0x8f897c); // the rope moulding
  }
  for (const s of strips) {
    const e = s < 0.6 || s > L - 0.6 ? 0.03 : 0, s0 = s - 0.5, s1 = s + 0.5;
    if (k.detail === 2) { k.panel('stone', w, s0, s1, 3.45, 11.5, 0.03, GREY); continue; }
    k.wbox('stone', w, s0, s1, 3.45, 11.5, 0, 0.03, 0xa8a499, 'k');
    for (let i = 0; i < 12; i++) {
      const y = 3.55 + i * 0.665;
      k.wbox('stone', w, s0 + 0.03 - e, s1 - 0.03 + e, y, y + 0.5, 0, 0.07, i % 2 ? GREY : 0x918d83, 'k');
      if (k.detail === 0) { k.panel('stone', w, s0 + 0.1, s1 - 0.1, y + 0.08, y + 0.42, 0.075, 0x8c887d); gaps(k, w, s0 + 0.12, s1 - 0.12, 0.15, 0.5, y + 0.14, y + 0.24, 0.08, 0x9d998e); gaps(k, w, s0 + 0.2, s1 - 0.2, 0.15, 0.5, y + 0.27, y + 0.37, 0.08, 0x9d998e); }
    }
  }
  const o = OUT;
  k.wbox('stone', w, -0.05, L + 0.05, 11.55, 12.2, 0, 0.05, GREY, 'k');
  if (k.detail === 0) gaps(k, w, 0, L, 0.3, 0.45, 11.66, 12.1, 0.055, DARK);
  k.wbox('stone', w, -0.14, L + 0.14, 12.2, 12.32, 0, 0.14, WD, 'k');
  k.wbox('stone', w, -0.22, L + 0.22, 12.32, 12.62, 0, 0.22, k.detail === 2 ? 0x8f8b80 : 0xb9b3a5, 'k');
  if (k.detail < 2) gaps(k, w, -0.2, L + 0.2, k.detail ? 0.6 : 0.3, 0.5, 12.36, 12.6, 0.225, 0x5f5b53);
  k.wbox('stone', w, -o + 0.1, L + o - 0.1, 12.62, 12.95, 0, o - 0.1, 0xb5b0a3, 'k');
  k.wbox('stone', w, -o, L + o, 12.95, TOP - 0.06, 0, o, 0xa9a497, 'k');
  k.wbox('copper', w, -o - 0.03, L + o + 0.03, TOP - 0.06, TOP + 0.03, 0, o + 0.03, 0x7c9486, 'k');
}

/** Garland hung between two torches under an open book, in plaster-pale relief. */
function garland(k: HallKit, w: WallRef, s: number, y: number, half: number): void {
  if (k.detail > 0) { k.panel('stone', w, s - half * 0.6, s + half * 0.6, y + 0.35, y + 0.95, 0.07, WD); return; }
  const g = new THREE.TorusGeometry(0.52, 0.12, 5, 10, Math.PI);
  k.geom('stone', g, onWall(w, s, y + 0.86, 0.06).multiply(new THREE.Matrix4().makeScale(1, 1.1, 0.7)).multiply(new THREE.Matrix4().makeRotationZ(Math.PI)), WL);
  g.dispose();
  k.wbox('stone', w, s - 0.27, s + 0.27, y + 0.62, y + 1.16, 0.04, 0.12, 0xece6d6, 'k');
  for (const q of [-0.14, 0, 0.14]) k.panel('stone', w, s + q - 0.02, s + q + 0.02, y + 0.66, y + 1.12, 0.124, 0x8d877a);
  for (let i = 0; i < 5; i++) { const a = Math.PI * (0.14 + 0.18 * i); k.panel('stone', w, s - Math.cos(a) * 0.52 - 0.05, s - Math.cos(a) * 0.52 + 0.05, y + 0.82 - Math.sin(a) * 0.57, y + 0.9 - Math.sin(a) * 0.57, 0.15, 0xa8a090); }
  for (const e of [-1, 1]) { const c = s + e * (half - 0.2); k.wbox('stone', w, c - 0.08, c + 0.08, y + 0.08, y + 0.7, 0.04, 0.12, 0xece6d6, 'k'); k.wbox('stone', w, c - 0.14, c + 0.14, y + 0.7, y + 1.14, 0.04, 0.16, 0xece6d6, 'k'); k.panel('stone', w, c - 0.14, c + 0.14, y + 0.86, y + 0.92, 0.165, 0x9a9485); }
}

/** One long side of the raised middle: small windows between panels of garlands, cornice with a copper gutter. */
function attic(k: HallKit, w: WallRef, L: number, garlands: boolean): void {
  const c = L / 2, mid = garlands ? both(COLS.slice(0, 4)) : [];
  k.wall(w, L, TOP - 0.1, EAVE, mid.map((s) => win(c + s, 13.42, 14.9, 1.15, [4, 3], false)), { color: W, depth: 0.28, frameColor: SASH, litFraction: 0.4, groundShade: 1 });
  if (garlands) for (const [a, b, n] of [[0, 3.7, 1], [3.7, 7.4, 1], [7.4, 12, 2], [12, AV + 0.62, 1]]) for (const e of [-1, 1]) {
    const s0 = c + e * (a + 0.72), s1 = c + e * (b - (b > 13 ? 0.7 : 0.72)), lo = Math.min(s0, s1), hi = Math.max(s0, s1), w1 = (hi - lo) / n;
    if (k.detail < 2) k.wbox('stone', w, lo, hi, 13.5, 14.95, 0, 0.04, WL, 'k');
    for (let i = 0; i < n; i++) garland(k, w, lo + w1 * (i + 0.5), 13.6, w1 / 2);
  }
  k.wbox('stone', w, -0.04, L + 0.04, 15.12, 15.6, 0, 0.04, 0xa6a297, 'k');
  if (k.detail === 0) { gaps(k, w, 0, L, 0.5, 0.35, 15.2, 15.52, 0.045, DARK); gaps(k, w, 0.2, L, 0.5, 0.55, 15.32, 15.38, 0.05, DARK); }
  k.wbox('stone', w, -0.2, L + 0.2, 15.6, 15.85, 0, 0.2, WL, 'k');
  k.wbox('stone', w, -0.4, L + 0.4, 15.85, 16.05, 0, 0.4, W, 'k');
  k.wbox('copper', w, -0.5, L + 0.5, 16.02, EAVE + 0.04, 0, 0.5, COPPER, 'k');
}

/** Shelf on two plain pilasters round a first-floor window. */
function hood(k: HallKit, w: WallRef, s: number): void {
  for (const e of [-1, 1]) k.wbox('stone', w, s + e * 0.95 - 0.16, s + e * 0.95 + 0.16, 3.4, 6.95, 0, 0.1, WL, 'k');
  k.wbox('stone', w, s - 1.11, s + 1.11, 6.78, 7.2, 0, 0.12, W, 'k');
  if (k.detail === 0) gaps(k, w, s - 1.05, s + 1.05, 0.16, 0.45, 6.98, 7.1, 0.125, DARK);
  k.wbox('stone', w, s - 1.3, s + 1.3, 7.2, 7.42, 0, 0.36, WL, 'k');
}

function longFront(k: HallKit, west: boolean): void {
  const w: WallRef = west ? { p0: [-HU, -HV], dir: DIR.W } : { p0: [HU, HV], dir: DIR.E }, L = 2 * HV, c = HV, cols = both(COLS);
  const ops: HallOpening[] = [];
  for (const s of cols) {
    ops.push(win(c + s, 8.6, 11.1, 1.45, [3, 4]));
    if (west && s === 0) continue;
    ops.push(win(c + s, 4.1, 6.62, 1.45, [3, 4]), win(c + s, 0.72, 2.08, 1.5, west && Math.abs(s) < 4 ? [1, 1] : [3, 2], false));
  }
  if (west) ops.push({ s0: c - 1.2, s1: c + 1.2, y0: DOOR, y1: 6.35, fill: 'none', depth: 0.5 });
  k.wall(w, L, -2.2, TOP - 0.1, ops, { color: W, depth: 0.3, frameColor: SASH, litFraction: 0.4, groundShade: 0.92, blinds: 0.4, blindColor: 0xd3cfc2 });
  dress(k, w, L, both([9.7, 14.3, HV - 0.5]).map((s) => c + s), west ? [c - 2.5, c + 2.5] : undefined);
  for (const e of [-1, 1]) hood(k, w, c + e * 20.3);
  attic(k, west ? { p0: [-AU, -AV], dir: DIR.W } : { p0: [AU, AV], dir: DIR.E }, 2 * AV, true);
}

function shortFront(k: HallKit, south: boolean): void {
  const w: WallRef = south ? { p0: [-HU, HV], dir: DIR.S } : { p0: [HU, -HV], dir: DIR.N }, L = 2 * HU, c = HU, cols = both([0, 3.6, 7.2]), ops: HallOpening[] = [];
  for (const s of cols) {
    ops.push(win(c + s, 8.6, 11.1, 1.45, [3, 4]), win(c + s, 4.1, 6.62, 1.45, [3, 4]));
    if (south || s !== 0) ops.push(win(c + s, 0.72, 2.08, 1.5, [3, 2], false));
  }
  if (!south) ops.push({ s0: c - 0.95, s1: c + 0.95, y0: 0.02, y1: 2.3, fill: 'none', depth: 0.5 });
  k.wall(w, L, -2.2, TOP - 0.1, ops, { color: W, depth: 0.3, frameColor: SASH, litFraction: 0.4, groundShade: 0.92, blinds: 0.4, blindColor: 0xd3cfc2 });
  if (!south) { // level entrance to the basement
    k.panel('glass', w, c - 0.95, c + 0.95, 0.3, 2.3, -0.46, 0xffffff);
    if (k.detail < 2) for (const s of [-0.9, 0, 0.9]) k.panel('metal', w, c + s - 0.05, c + s + 0.05, 0.3, 2.3, -0.44, 0x3a3c3c);
  }
  dress(k, w, L, [0.5, L - 0.5]);
  hood(k, w, c);
  attic(k, south ? { p0: [-AU, AV], dir: DIR.S } : { p0: [AU, -AV], dir: DIR.N }, 2 * AU, false);
}

/** Tiled skirt of a wing with roof windows sunk in wells; `from`/`to` = mitre of the ends (1 hip, 0 square). */
function skirt(k: HallKit, p0: [number, number], dir: [number, number], len: number, cuts: number[], half: number, from: number, to: number): void {
  const R = (FLAT - TOP) / SL, r0 = 1.15, r1 = 2.9, y = TOP + 0.04, face = (p: [number, number][]) => k.tileFace(p0, dir, y, SL, p, PAL.tile);
  const A = (r: number): number => from * r, B = (r: number): number => len - to * r;
  if (k.detail === 2) { face([[0, 0], [len, 0], [B(R), R], [A(R), R]]); return; }
  face([[0, 0], [len, 0], [B(r0), r0], [A(r0), r0]]); face([[A(r1), r1], [B(r1), r1], [B(R), R], [A(R), R]]);
  const [px, pz] = p0, [dx, dz] = dir, P = (t: number, r: number, h: number): V3 => [px + dx * t + dz * r, h, pz + dz * t - dx * r], Y = (r: number): number => y + r * SL, fl = Y(r0) - 0.35;
  const back: WallRef = { p0: [px + dz * r1, pz - dx * r1], dir };
  let a = -1;
  cuts.forEach((s, i) => {
    face([[i ? a : A(r0), r0], [s - half, r0], [s - half, r1], [i ? a : A(r1), r1]]); a = s + half;
    k.upPoly('copper', [P(s - half, r0, fl), P(s + half, r0, fl), P(s + half, r1, fl), P(s - half, r1, fl)], 0x8d8f88);
    for (const e of [-1, 1]) { const t = s + e * half, q: V3[] = [P(t, r0, fl), P(t, r1, fl), P(t, r1, Y(r1)), P(t, r0, Y(r0))]; k.poly('stone', e < 0 ? q : q.reverse(), WL); }
    k.poly('stone', [P(s + half, r0, fl), P(s - half, r0, fl), P(s - half, r0, Y(r0)), P(s + half, r0, Y(r0))], WD);
    k.panel('stone', back, s - half, s + half, fl, Y(r1), 0, WL); k.panel('glass', back, s - half + 0.1, s + half - 0.1, fl + 0.1, Y(r1) - 0.1, 0.02, 0xffffff);
    if (k.detail === 0) { k.panel('frame', back, s - 0.03, s + 0.03, fl + 0.1, Y(r1) - 0.1, 0.03, SASH); k.panel('frame', back, s - half + 0.1, s + half - 0.1, (fl + Y(r1)) / 2 - 0.02, (fl + Y(r1)) / 2 + 0.02, 0.03, SASH); }
  });
  face([[a, r0], [B(r0), r0], [B(r1), r1], [a, r1]]);
}

function roofs(k: HallKit): void {
  const u = HU + OUT, v = HV + OUT, R = (FLAT - TOP) / SL, lu = u - R, lv = v - R, len = v - AV;
  k.box('stone', -u, u, TOP - 0.1, TOP, -v, v, WD, 'b');
  for (const e of [-1, 1]) {
    // the wells of the short sides are narrow slots, those of the long sides square
    skirt(k, [-e * u, e * v], e > 0 ? DIR.S : DIR.N, 2 * u, [u - 3.6, u, u + 3.6], 0.45, 1, 1);
    const w = [len - (20.3 - AV) , len - (16.6 - AV)].map((t) => t), q = w.map((t) => len - t).reverse();
    if (e < 0) { skirt(k, [-u, -v], DIR.W, len, w, 0.8, 1, 0); skirt(k, [u, -AV], DIR.E, len, q, 0.8, 0, 1); }
    else { skirt(k, [-u, AV], DIR.W, len, q, 0.8, 0, 1); skirt(k, [u, v], DIR.E, len, w, 0.8, 1, 0); }
    k.upPoly('roof', [[-lu, FLAT + 0.05, e * AV], [lu, FLAT + 0.05, e * AV], [lu, FLAT + 0.05, e * lv], [-lu, FLAT + 0.05, e * lv]], 0xa58f74);
    k.cap([-lu, FLAT + 0.05, e * lv], [lu, FLAT + 0.05, e * lv], PAL.tile);
    for (const s of [-1, 1]) { k.cap([s * u, TOP + 0.08, e * v], [s * lu, FLAT + 0.08, e * lv], PAL.tile); k.cap([s * lu, FLAT + 0.05, e * AV], [s * lu, FLAT + 0.05, e * lv], PAL.tile); }
  }
  // middle: four tiled slopes up to the curb of the skylight
  const E = EAVE + 0.06;
  for (const s of [-1, 1]) {
    k.slope([[s * EU, E, -EV], [s * EU, E, EV], [s * CU, CURB, CV], [s * CU, CURB, -CV]], PAL.tile); k.slope([[-EU, E, s * EV], [EU, E, s * EV], [CU, CURB, s * CV], [-CU, CURB, s * CV]], PAL.tile);
    for (const t of [-1, 1]) k.cap([s * EU, E + 0.04, t * EV], [s * CU, CURB + 0.04, t * CV], PAL.tile);
  }
  k.box('stone', -EU, EU, EAVE - 0.12, EAVE, -EV, EV, WD, 'b');
  k.box('copper', -CU - 0.06, CU + 0.06, CURB - 0.2, 19.12, -CV - 0.06, CV + 0.06, 0x9aa79c, 'b'); k.box('copper', -CU - 0.22, CU + 0.22, 19.1, 19.2, -CV - 0.22, CV + 0.22, COPPER, 'b');
  const gu = CU + 0.1, gv = CV + 0.1, rv = 4.95, y0 = 19.2, y1 = 22.05, A = 0xbdd3c9, B = 0xaec8bd;
  for (const s of [-1, 1]) {
    k.upPoly('roof', [[s * gu, y0, -gv], [s * gu, y0, gv], [0, y1, rv], [0, y1, -rv]], s > 0 ? A : B); k.upPoly('roof', [[-gu, y0, s * gv], [gu, y0, s * gv], [0, y1, s * rv]], B);
    for (const t of [-1, 1]) k.cap([s * gu, y0, t * gv], [0, y1, t * rv], COPPER, 0.22, 0.12, 'copper');
    if (k.detail === 0) {
      for (let v1 = -gv + 0.75; v1 < gv; v1 += 0.75) { const f = Math.min(1, (gv - Math.abs(v1)) / (gv - rv)); k.cap([s * gu, y0, v1], [s * gu * (1 - f), y0 + (y1 - y0) * f, v1], 0xd2e0d8, 0.09, 0.07, 'copper'); }
      for (let u1 = -gu + 0.75; u1 < gu - 0.3; u1 += 0.75) { const f = 1 - Math.abs(u1) / gu; k.cap([u1, y0, s * gv], [u1, y0 + (y1 - y0) * f, s * (gv - (gv - rv) * f)], 0xd2e0d8, 0.09, 0.07, 'copper'); }
    }
  }
  k.cap([0, y1, -rv], [0, y1, rv], COPPER, 0.3, 0.14, 'copper');
}

/** Round bar between two points. */
function bar(k: HallKit, a: V3, b: V3, r: number, color: number): void {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), 6, 1, true);
  k.geom('metal', g, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), new THREE.Vector3(1, 1, 1)), color);
  g.dispose();
}

/** Deep porch over the west door: two fluted columns, coffered shelf, bronze balcony rail with its roundel. */
function porch(k: HallKit): void {
  const w: WallRef = { p0: [-HU, 0], dir: DIR.W }, o = 1.5;
  for (const e of [-1, 1]) {
    const s = e * 2.1, u = -HU - o;
    k.wbox('stone', w, s - 0.5, s + 0.5, 0, 1.3, 0, o + 0.5, WL, 'k');
    k.box('stone', u - 0.44, u + 0.44, 1.3, 1.42, s - 0.44, s + 0.44, WL);
    k.column('stone', u, s, 1.42, 5.95, 0.36, 0.31, WL, [40, 12, 6][k.detail], k.detail === 0 ? 0.08 : 0);
    if (k.detail < 2) { k.lathe('stone', u, 1.42, s, [[0.43, 0], [0.45, 0.07], [0.38, 0.14], [0.36, 0.2]], WL, 12); k.lathe('stone', u, 5.9, s, [[0.31, 0], [0.34, 0.05], [0.33, 0.1], [0.44, 0.38], [0, 0.39]], W, 12); }
    k.box('stone', u - 0.46, u + 0.46, 6.27, 6.4, s - 0.46, s + 0.46, WL);
    k.wbox('stone', w, s - 0.34, s + 0.34, 1.3, 6.4, 0, 0.16, W, 'k');
    k.wbox('stone', w, s - 0.36, s + 0.36, 6.4, 7.5, 0, o + 0.38, W, 'k');
    if (k.detail === 0) { gaps(k, w, s - 0.3, s + 0.3, 0.13, 0.45, 6.5, 6.95, o + 0.385, GREY); gaps(k, w, s - 0.33, s + 0.33, 0.16, 0.5, 7.3, 7.42, o + 0.385, DARK); }
    // carved leaf frame and the moulding round it
    k.wbox('stone', w, e * 1.36 - 0.16, e * 1.36 + 0.16, 0.3, 6.65, 0, 0.1, WD, 'k'); k.wbox('stone', w, e * 1.6 - 0.08, e * 1.6 + 0.08, 0.3, 6.85, 0, 0.14, WL, 'k');
    if (k.detail === 0) for (let y = 0.5; y < 6.5; y += 0.2) k.panel('stone', w, e * 1.36 - 0.1, e * 1.36 + 0.1, y, y + 0.1, 0.105, 0xa69e8c);
  }
  k.wbox('stone', w, -1.52, 1.52, 6.35, 6.65, 0, 0.1, WD, 'k'); k.wbox('stone', w, -1.68, 1.68, 6.65, 6.85, 0, 0.14, WL, 'k');
  if (k.detail === 0) gaps(k, w, -1.5, 1.5, 0.2, 0.5, 6.42, 6.58, 0.105, 0xa69e8c);
  lettering(k, w, 0, 7.0, 'HAVILAND HALL', 0.26, 0x8b8474, 0.012, 0.12);
  // shelf and its coffers
  k.wbox('stone', w, -2.6, 2.6, 7.5, 7.68, 0, o + 0.55, W, 'k'); k.wbox('stone', w, -2.95, 2.95, 7.68, 8.08, 0, o + 0.95, WL, 'k');
  if (k.detail === 0) {
    gaps(k, w, -2.9, 2.9, 0.2, 0.5, 7.76, 7.88, o + 0.955, GREY);
    for (let i = 0; i < 5; i++) for (const q of [0.5, 1.25]) { const s = -1.36 + i * 0.68; k.poly('stone', [[-HU - q - 0.28, 7.494, s - 0.26], [-HU - q + 0.28, 7.494, s - 0.26], [-HU - q + 0.28, 7.494, s + 0.26], [-HU - q - 0.28, 7.494, s + 0.26]], 0xb0a895); }
  }
  // balcony rail
  const f: WallRef = { p0: [-HU - o - 0.7, 0], dir: DIR.W };
  k.lattice(f, -2.7, 2.7, 8.08, 0.92, 0, BRONZE, 0.36);
  for (const e of [-1, 1]) {
    k.lattice({ p0: [-HU, e * 2.7], dir: e > 0 ? DIR.S : DIR.N }, e > 0 ? -o - 0.7 : 0, e > 0 ? 0 : o + 0.7, 8.08, 0.92, 0, BRONZE, 0.36);
    if (k.detail < 2) for (const s of [0.95, 1.95, 2.7]) k.wbox('metal', f, e * s - 0.03, e * s + 0.03, 8.08, 9.04, -0.04, 0.04, BRONZE);
    if (k.detail === 0) for (const r of [0.14, 0.27]) { const g = new THREE.TorusGeometry(r, 0.028, 4, 12); k.geom('metal', g, onWall(f, e * 1.45, 8.52, 0.03), BRONZE); g.dispose(); }
  }
  if (k.detail < 2) {
    const g = new THREE.CylinderGeometry(0.52, 0.52, 0.08, 20); g.rotateX(Math.PI / 2); k.geom('metal', g, onWall(f, 0, 8.62, 0.02), 0x3d574e); g.dispose();
    const r = new THREE.TorusGeometry(0.52, 0.06, 5, 22); k.geom('metal', r, onWall(f, 0, 8.62, 0.05), 0x5b7a6e); r.dispose();
  }
  // oak doors under an arch, glass lights over them
  const D = -0.48, P = (m: 'wood' | 'glass', a: number, b: number, y0: number, y1: number, out: number, c: number): void => k.panel(m, w, a, b, y0, y1, D + out, c);
  k.alwaysLit = true; P('glass', -1.2, 1.2, DOOR, 6.35, 0, 0xffffff); k.alwaysLit = false;
  if (k.detail === 2) { P('wood', -1.2, 1.2, DOOR, 2.9, 0.02, OAK); return; }
  for (const e of [-1, 1]) { P('wood', e * 1.12 - 0.08, e * 1.12 + 0.08, DOOR, 6.35, 0.06, OAK); P('wood', e * 0.5 - 0.5, e * 0.5 + 0.5, DOOR, DOOR + 0.45, 0.05, OAK); }
  P('wood', -1.2, 1.2, 6.2, 6.35, 0.06, OAK); P('wood', -1.2, 1.2, 3.02, 3.14, 0.05, OAK);
  for (const s of [-0.62, -0.21, 0.21, 0.62]) P('wood', s - 0.025, s + 0.025, 3.1, 6.25, 0.04, OAK);
  for (const y of [3.7, 4.32, 4.94, 5.56]) P('wood', -1.1, 1.1, y - 0.025, y + 0.025, 0.04, OAK);
  const n = k.detail ? 5 : 10;
  for (let i = 0; i < n; i++) { // the arch and the dark corners beside it
    const a = (Math.PI * i) / n, b = (Math.PI * (i + 1)) / n, q = (t: number, r: number): V3 => [-HU - D - 0.07, 1.95 + Math.sin(t) * r * 1.05, Math.cos(t) * r];
    k.poly('wood', [q(b, 0.82), q(a, 0.82), q(a, 1.06), q(b, 1.06)], 0x6b3d24);
  }
  k.panel('wood', w, -1.2, 1.2, DOOR, 2.0, D + 0.03, OAK);
  for (let i = 0; i < n; i++) { const a = (Math.PI * i) / n, b = (Math.PI * (i + 1)) / n, q = (t: number, r: number): V3 => [-HU - D - 0.035, 2 + Math.sin(t) * r * 1.02, Math.cos(t) * r]; k.poly('wood', [[-HU - D - 0.035, 2, 0], q(a, 0.98), q(b, 0.98)], OAK); }
  for (const e of [-1, 1]) for (const [i, y] of [0.95, 1.42, 1.89, 2.36].entries()) for (const q of [0.27, 0.6]) if (i < 3 || q < 0.5) P('glass', e * q - 0.12, e * q + 0.12, y, y + 0.38, 0.05, 0xffffff);
  P('wood', -0.02, 0.02, DOOR, 2.95, 0.055, 0x2e1a10);
  if (k.detail === 0) { k.column('metal', -HU - 0.2, 0, 6.1, 6.35, 0.04, 0.04, 0x2b2926, 6); k.lathe('frame', -HU - 0.2, 5.92, 0, [[0.05, 0], [0.14, 0.08], [0.13, 0.18], [0, 0.22]], 0xf2e6c4, 8); }
}

const N = 26, RISE = 0.152, TREAD = 0.385, S0 = -15.6, SW = 3.1; // the brick flight
const nose = (u: number): number => DOOR - Math.max(0, S0 - u) * (RISE / TREAD);

function outside(k: HallKit, ctx: LandmarkCtx): void {
  const g = (u: number, v: number): number => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE, end = S0 - N * TREAD;
  k.box('paving', S0, -HU + 0.4, DOOR - 1.2, DOOR, -SW, SW, BRICK, 'b');
  if (k.detail < 2) for (let i = 0; i < N; i++) {
    const u1 = S0 - i * TREAD, y = DOOR - (i + 1) * RISE;
    k.quad('stone', [u1, y, -SW], [u1, y, SW], [u1, y + RISE, SW], [u1, y + RISE, -SW], BRICK, 0.72);
    k.upPoly('stone', [[u1, y, -SW], [u1, y, SW], [u1 - TREAD, y, SW], [u1 - TREAD, y, -SW]], BRICK, i % 2 ? 1 : 1.06);
  } else k.upPoly('stone', [[S0, DOOR, -SW], [S0, DOOR, SW], [end, nose(end), SW], [end, nose(end), -SW]], BRICK, 0.9);
  for (const e of [-1, 1]) {
    // sloping concrete cheek with a pipe rail on it
    const a = e * SW, b = e * (SW + 0.48), top = (u: number): number => nose(u) + 0.1, q0 = S0 + 0.5, q1 = end - 0.2;
    k.upPoly('stone', [[q0, top(q0), a], [q1, top(q1), a], [q1, top(q1), b], [q0, top(q0), b]], 0xc9c2b2);
    for (const v of [a, b]) { const p: V3[] = [[q1, top(q1) - 1.4, v], [q0, top(q0) - 1.4, v], [q0, top(q0), v], [q1, top(q1), v]]; k.poly('stone', v > 0 === (v === a) ? p.reverse() : p, 0xb9b2a2); }
    k.poly('stone', e > 0 ? [[q1, -5.5, a], [q1, -5.5, b], [q1, top(q1), b], [q1, top(q1), a]].reverse() as V3[] : [[q1, -5.5, a], [q1, -5.5, b], [q1, top(q1), b], [q1, top(q1), a]] as V3[], 0xb9b2a2);
    if (k.detail < 2) {
      const v = e * (SW + 0.24), c = 0x2c302f;
      bar(k, [q0, top(q0) + 0.9, v], [q1, top(q1) + 0.9, v], 0.03, c); bar(k, [q0, top(q0) + 0.9, v], [q0 + 0.9, DOOR + 0.95, v], 0.03, c); bar(k, [q0 + 0.9, DOOR + 0.95, v], [q0 + 0.9, DOOR, v], 0.03, c);
      for (let i = 0; i <= 6; i++) { const u = q0 + ((q1 - q0) * i) / 6; bar(k, [u, top(u) - 0.05, v], [u, top(u) + 0.9, v], 0.03, c); }
    }
    // ivy down the bank, junipers spilling over its top
    const v0 = e * (SW + 0.5), v1 = e * (SW + 10);
    const ivy = (u: number, v: number): boolean => Math.abs(v) < SW + 7.6 + 1.6 * Math.sin(u * 0.9 + e) + 0.9 * Math.sin(u * 2.3) && u > -21.9 - 1.1 * Math.sin(v * 0.8) - 0.5 * Math.sin(v * 2.1);
    k.drape(g, -23.6, -15.2, Math.min(v0, v1), Math.max(v0, v1), 0.08, (u, v) => [0x35502a, 0x3f5c30, 0x2f4826][Math.floor(hash(Math.round(u), Math.round(v)) * 3)], k.detail === 2 ? 2 : 0.8, 'plant', ivy);
    if (k.detail === 0) for (let i = 0; i < 420; i++) { const u = -15.2 - 8.4 * hash(i, 1, e), v = v0 + (v1 - v0) * hash(i, 2, e), a1 = hash(i, 3) * 6.28; if (ivy(u, v)) k.sprig([u, g(u, v) + 0.12, v], [Math.cos(a1), 0.4, Math.sin(a1)], 0.2 + 0.14 * hash(i, 4), [0x3f6a2c, 0x568236, 0x315223][i % 3], i); }
    const m: [number, number, number][] = e > 0 ? [[-15.2, 4.9, 1.2], [-14.6, 6.6, 1.35], [-16.2, 6.0, 1.3], [-17.6, 7.2, 1.3], [-15.8, 8.2, 1.4], [-17.2, 9.2, 1.25], [-14.4, 9.6, 1.2]] : [[-15.0, 4.7, 1.1], [-14.7, 6.3, 1.25], [-16.2, 5.9, 1.0], [-15.4, 7.8, 1.0]];
    m.forEach(([u, v, r], i) => {
      const y = g(u, e * v) + r * 0.35;
      k.bush(u, e * v, y, r, [0x4c7338, 0x5a8343, 0x426630][i % 3], 0.62);
      if (k.detail === 0) for (let j = 0; j < 46; j++) { const a1 = j * 2.4, h = hash(j, i), c = Math.sqrt(1 - h * h); k.sprig([u + Math.cos(a1) * r * c, y + h * r * 0.6, e * v + Math.sin(a1) * r * c], [Math.cos(a1) * c, h, Math.sin(a1) * c], 0.3, [0x5f8f48, 0x4c7a3a][j % 2], j + i * 50); }
    });
  }
  // the leaning juniper that has grown up beside the porch
  if (k.detail < 2) bar(k, [-13.2, 0.2, 4.1], [-13.1, 3.6, 4.5], 0.09, 0x5e4b3c);
  for (const [i, [u, v, y, r, q]] of [[-13.2, 4.3, 2.2, 0.75, 1.5], [-13.0, 3.6, 4.2, 0.55, 2.2], [-13.1, 3.1, 6.0, 0.36, 2.6], [-12.9, 5.1, 3.6, 0.6, 1.8], [-13.3, 5.9, 4.7, 0.42, 2.2], [-12.8, 4.5, 5.2, 0.4, 2.3], [-13.4, 5.2, 1.6, 0.7, 1.2]].entries()) {
    k.bush(u, v, y, r, i % 2 ? 0x4b7134 : 0x3f632e, q, Math.max(1, k.detail));
    if (k.detail === 0) for (let j = 0; j < 40; j++) { const a = j * 2.4, h = 1 - (2 * (j + 0.5)) / 40, c = Math.sqrt(1 - h * h); k.sprig([u + Math.cos(a) * r * c, y + h * r * q, v + Math.sin(a) * r * c], [Math.cos(a) * c, 0.8, Math.sin(a) * c], 0.34, [0x57853a, 0x476f30][j % 2], j + i * 60); }
  }
}

const circle = (u: number, v: number, r: number) => ({ x: F.x(u, v), z: F.z(u, v), r });

const haviland: Landmark = {
  id: 'haviland-hall',
  name: 'Haviland Hall',
  replaces: ['w24025038'],
  views: [
    { name: 'Haviland Hall from the foot of the steps', pos: at(-34, -2.4, 1), target: at(-10, 7, 0) },
    { name: 'Haviland Hall, the porch', pos: at(-21, 0.6, 2.5), target: at(-10, 5, 0) },
    { name: 'Haviland Hall from above the Glade', pos: at(46, 34, 40), target: at(0, 10, 0) },
  ],
  clearTrees: [circle(-20, 0, 3.6), circle(-13, 0, 4)],
  clearProps: [circle(-20, 0, 5), circle(-13, 0, 4), circle(-13.5, 7, 2.5)],
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('haviland-hall', F, 29, hallMaterials(ctx), (k) => {
      longFront(k, true); longFront(k, false); shortFront(k, true); shortFront(k, false);
      roofs(k); porch(k);
      outside(k, ctx);
    }, 65, 170);
    const s = new Solids(ctx, new HallKit(F));
    s.box(-HU, HU, -HV, HV, -3, TOP);
    s.box(-HU - OUT, HU + OUT, -HV - OUT, HV + OUT, 12.6, TOP);
    s.box(-AU, AU, -AV, AV, TOP, EAVE);
    s.box(-CU, CU, -CV, CV, EAVE, 19.2);
    s.box(S0, -HU, -SW, SW, DOOR - 1.2, DOOR);
    for (let i = 0; i < N; i++) { const u1 = S0 - i * TREAD, y = DOOR - (i + 1) * RISE; s.box(u1 - TREAD, u1, -SW - 0.48, SW + 0.48, y - 1, y); }
    for (const e of [-1, 1]) { s.box(-HU - 2, -HU, e * 2.1 - 0.5, e * 2.1 + 0.5, 0, 1.3); s.post(-HU - 1.5, e * 2.1, 0.36, 1.3, 7.5); }
    s.box(-HU - 2.45, -HU, -2.95, 2.95, 7.5, 8.08);
    s.box(-HU - 2.26, -HU - 2.14, -2.7, 2.7, 8.08, 9.0);
    const wk = new HallKit(F, 1), u = HU + OUT, v = HV + OUT, R = (FLAT - TOP) / SL;
    for (const e of [-1, 1]) {
      wk.upPoly('tile', [[-u + R, FLAT, e * AV], [u - R, FLAT, e * AV], [u - R, FLAT, e * (v - R)], [-u + R, FLAT, e * (v - R)]], 0xffffff);
      wk.upPoly('tile', [[-u, TOP, e * v], [u, TOP, e * v], [u - R, FLAT, e * (v - R)], [-u + R, FLAT, e * (v - R)]], 0xffffff);
      for (const t of [-1, 1]) wk.upPoly('tile', [[t * u, TOP, e * v], [t * u, TOP, e * AV], [t * (u - R), FLAT, e * AV], [t * (u - R), FLAT, e * (v - R)]], 0xffffff);
      wk.upPoly('tile', [[e * EU, EAVE, -EV], [e * EU, EAVE, EV], [e * CU, CURB, CV], [e * CU, CURB, -CV]], 0xffffff); wk.upPoly('tile', [[-EU, EAVE, e * EV], [EU, EAVE, e * EV], [CU, CURB, e * CV], [-CU, CURB, e * CV]], 0xffffff);
      wk.upPoly('tile', [[e * CU, 19.2, -CV], [e * CU, 19.2, CV], [0, 22.05, 4.95], [0, 22.05, -4.95]], 0xffffff); wk.upPoly('tile', [[-CU, 19.2, e * CV], [CU, 19.2, e * CV], [0, 22.05, e * 4.95]], 0xffffff);
    }
    s.walk(wk, 'haviland-walkable');
    return lod as THREE.Object3D;
  },
};

export default haviland;
