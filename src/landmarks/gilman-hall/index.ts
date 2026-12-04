/**
 * Gilman Hall (1917, John Galen Howard), the old chemistry building on the lane behind Physics: a colonnade of eight
 * Ionic half columns between two pedimented pavilions, red tiles with sunk green-framed dormers, laboratory machinery
 * on the flat middle of the roof; plain walls and a door from the Chemistry Plaza at the back, two floors higher.
 *
 * Sources, all looked at:
 * - West front and roof, 2022: "UC Berkeley, as seen from the Campanile" (dllu), Wikimedia Commons.
 * - West door and its stairs: "Gilman Hall, UC Berkeley", Wikimedia Commons.
 * - East side, door, letters and planters: three photographs at https://odac.berkeley.edu/wayfinding/campus-buildings/gilman-hall
 *   (also its year and architect).
 * - Dimensions: USGS lidar 2021 and the aerial image. Over the base 100.03 m: ground in front 2.5, plaza 6.6, eaves 17.0,
 *   gables 19.7, flat roof 19.45, bays 4.0 m, gables 46.7 m apart.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { bar, entablature, longFront, longRoof, pediment, shift, shortFront, sideRoof, type IonicOrder } from '../halls/ionic';
import { DIR, Frame, HallKit, PAL, Solids, buildLevels, hallMaterials, hash, lettering, type HallOpening, type V3, type WallRef } from '../halls/kit';

const BASE = 100.03;
const F = new Frame(132.545, -63.886, (-16.12 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const O: IonicOrder = {
  long: 28.75, pav: 10.8, inset: 0.95, ridge: 19.7,
  foot: -1, ledge: [6.55, 7.15], base: [4.4, 6.3], low: [8.0, 10.85], up: [12.6, 15.6], cap: 15.85, eave: 17.0,
  stone: 0xc3baa8, light: 0xcfc6b4, dark: 0xaea593, line: 0x8a8272, sash: 0x98938b,
};
const UW = -8.55, UE = 10.2, HV = O.long, DECK = 19.45, SLOPE = 0.45, PLAZA = 6.6;
const MID = UW + O.inset, D0 = UW + (DECK - O.eave) / SLOPE; // plane behind the columns, west edge of the flat roof
const PV = HV - O.pav, GV = HV - O.pav / 2; // inner corners of the pavilions, lines of the gables
const PLASTER = 0xc8c1b1, STEEL = 0x8d949a, CREAM = 0xd9cfa8, GRANITE = 0xaaa49c, IRON = 0x33424a;

const DOOR = { sill: 5.5, head: 10.45, half: 1.225, hood: 12.2, wood: 0x7b4a2a, out: 1.1 };
const LAND = 4.51, RISE = 0.165, TREAD = 0.32, UP = UW - 0.35, U1 = UP - 5 * TREAD, U2 = U1 - 2.2; // door steps, then the landing

/** Back wall on the plaza: single tall windows, a band, a row of attic windows over it, gables at the ends. */
function back(k: HallKit): void {
  const w: WallRef = { p0: [UE, HV], dir: DIR.E }, L = 2 * HV, s = (v: number): number => HV - v, win = (v: number, y0: number, y1: number, half = 0.62): HallOpening => ({ s0: s(v) - half, s1: s(v) + half, y0, y1, panes: [3, 4] });
  const low = [15.6, 11.6, 8.9, 6.2, 3.5, 0.8, -2.6, -8.6, -14.6], ops: HallOpening[] = [win(19.4, 9.3, 12.4, 0.78)];
  for (const v of low) ops.push(win(v, O.low[0], O.low[1]), win(v, O.up[0] - 0.2, O.up[1] - 0.3));
  for (const d of [-1.45, 0, 1.45]) ops.push(win(-GV + d, O.low[0], O.low[1], 0.55), win(-GV + d, O.up[0], O.up[1], 0.55), win(GV + d, O.up[0], O.up[1], 0.55));
  ops.push({ s0: s(GV - 0.9) - 1.08, s1: s(GV - 0.9) + 1.08, y0: PLAZA, y1: PLAZA + 3.45, fill: 'none', depth: 0.4 });
  k.wall(w, L, O.foot, O.eave, ops, { color: PLASTER, depth: 0.42, frameColor: 0x8d8a86, litFraction: 0.4, groundShade: 0.94, blinds: 0.5, blindColor: 0xdcdacb });
  entablature(k, w, 0, O.pav, { ...O, inset: 0.55 }, 1, 0); entablature(k, w, L - O.pav, L, { ...O, inset: 0.55 }, 0, 1);
  for (const [y0, y1, out] of [[16.05, 16.3, 0.1], [16.3, 16.55, 0.17], [16.55, 16.8, 0.24], [16.8, O.eave, 0.4]]) k.wbox('stone', w, O.pav, L - O.pav, y0, y1, 0, out, PLASTER, 'k');
  for (const e of [-1, 1]) pediment(k, w, HV + e * GV, O.pav / 2 + 0.6, O.ridge - O.eave - 0.15, { ...O, inset: 0.55 });
  const a: WallRef = { p0: [UE - 0.12, PV], dir: DIR.E }, n = 12, p = (2 * PV) / n;
  k.wall(a, 2 * PV, O.eave, 19.75, Array.from({ length: n }, (_, i) => ({ s0: (i + 0.5) * p - 0.95, s1: (i + 0.5) * p + 0.95, y0: 17.6, y1: 18.85, panes: [4, 2] as [number, number] })), { color: PLASTER, depth: 0.25, frameColor: 0x8d8a86, litFraction: 0.4, groundShade: 1 });
  k.wbox('stone', a, -0.1, 2 * PV + 0.1, 19.5, 19.8, -0.3, 0.16, O.light);
  // aluminium doors
  const m = s(GV - 0.9), Q = (mat: 'glass' | 'metal', s0: number, s1: number, y0: number, y1: number, out: number, c: number): void => k.panel(mat, w, m + s0, m + s1, PLAZA + y0, PLAZA + y1, -0.36 + out, c);
  k.alwaysLit = true; Q('glass', -1.08, 1.08, 0, 3.45, 0, 0xffffff); k.alwaysLit = false;
  if (k.detail < 2) {
    for (const x of [-1.04, 0, 1.04]) Q('metal', x - 0.07, x + 0.07, 0, 3.45, 0.03, 0xb6b8b7);
    for (const y of [0.1, 1.0, 2.2, 3.4]) Q('metal', -1.08, 1.08, y - 0.07, y + 0.07, 0.03, 0xb6b8b7);
    k.wbox('metal', w, m + 1.95, m + 2.4, PLAZA + 0.95, PLAZA + 1.75, 0, 0.03, 0x4f3a2a, 'k');
    lettering(k, w, m + 2.9, PLAZA + 2.35, 'GILMAN HALL', 0.22, 0x3b3835, 0.03, 0.15);
  }
}

/** Walls of the attic over the pavilions' inner slopes, flat roof, tiles and machinery. */
function roofs(k: HallKit): void {
  const r = { slope: SLOPE, deck: DECK, frame: 0xa8c25a, cuts: [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((i) => i * 4.03) }, w: WallRef = { p0: [UW, -HV], dir: DIR.W };
  longRoof(k, w, O, r);
  const E = UE + 0.55, A = UE - 2.9, half = O.pav / 2 + O.inset, g = (O.ridge - O.eave) / half;
  for (const e of [-1, 1]) {
    sideRoof(k, e < 0 ? { p0: [UE - 0.4, -HV], dir: DIR.N } : { p0: [UW, HV], dir: DIR.S }, UE - 0.4 - UW, O, { slope: g, deck: 0, cuts: [-4.5, 0, 4.5], frame: 0xb9b3a6 });
    const v0 = e * (GV - half), v1 = e * GV, Y = O.eave + 0.05, R = O.ridge + 0.05;
    k.slope([[E, Y, v0], [E, R, v1], [A, R, v1], [A, Y, v0]], PAL.tile);
    // ends of the attic and of the flat roof over these slopes
    k.poly('stone', e < 0 ? [[A, Y, v0], [A, R, v1], [A, DECK, v0]] : [[A, DECK, v0], [A, R, v1], [A, Y, v0]], PLASTER);
    const p: V3[] = [[A, O.eave, v0], [UE - 0.12, O.eave, v0], [UE - 0.12, 19.75, v0], [A, 19.75, v0]];
    k.poly('stone', e < 0 ? p.reverse() as V3[] : p, PLASTER);
    k.upPoly('roof', [[D0, DECK, v0], [A, DECK, v0], [A, DECK, v1], [D0 - 1, DECK, v1]], 0xb0aea9);
    k.upPoly('roof', [[A, DECK, v0], [UE - 0.2, DECK, v0], [UE - 0.2, DECK, 0], [A, DECK, 0]], 0xb0aea9);
  }
  k.upPoly('roof', [[D0, DECK, GV - half], [A, DECK, GV - half], [A, DECK, half - GV], [D0, DECK, half - GV]], 0xb0aea9);
  k.cap([D0, DECK + 0.03, half - GV - 5.5], [D0, DECK + 0.03, GV - half + 5.5], 0xc07060, 0.34, 0.16);
  // chimneys
  for (const [v, t] of [[-18.5, 21.0], [18.5, 20.4]]) { k.box('stone', -6.1, -4.9, O.eave, t, v - 0.55, v + 0.55, 0xd0bda6); if (k.detail < 2) k.box('stone', -6.18, -4.82, t - 0.2, t + 0.04, v - 0.63, v + 0.63, 0xdccab2); }
  // chiller, grey plant box, hut with a ribbed steel roof
  k.box('metal', 2.4, 5.0, DECK, 19.75, -11.0, -5.9, 0x5d6468); k.box('metal', 2.5, 4.9, 19.75, 22.0, -9.6, -6.0, CREAM); k.box('metal', 2.9, 4.6, 19.75, 21.3, -10.9, -9.6, 0xc4b98d);
  k.box('metal', 4.0, 6.6, DECK, 22.2, 10.6, 15.4, STEEL);
  k.box('stone', 4.4, 7.8, DECK, 21.1, -3.6, 0.4, 0xd8d4c3);
  const ap: V3 = [6.1, 22.5, -1.6], c4: V3[] = [[4.2, 21.1, -3.8], [8.0, 21.1, -3.8], [8.0, 21.1, 0.6], [4.2, 21.1, 0.6]];
  for (let i = 0; i < 4; i++) k.upPoly('copper', [c4[i], c4[(i + 1) % 4], ap], i % 2 ? 0x7f8d8a : 0x8e9c98);
  if (k.detail === 2) return;
  k.column('metal', 6.1, -1.6, 22.4, 23.0, 0.26, 0.26, 0xa9b0b2, 8);
  for (const [u, v] of [[3.1, -9.0], [4.3, -9.0], [3.1, -7.4], [4.3, -7.4]]) k.column('metal', u, v, 22.0, 22.12, 0.5, 0.5, 0x5a564a, 10);
  for (const v of [11.4, 13.0, 14.6]) { bar(k, [4.05, 20.6, v], [2.9, 20.6, v], 0.42, 0xb5bcc0, 'metal', 10); k.box('metal', 2.6, 3.4, DECK, 20.6, v - 0.4, v + 0.4, 0x9aa1a6); }
  // rows of small fans under square blue-grey stacks
  for (let i = 0; i < 24; i++) {
    const u = -1.6 + 9.6 * hash(i, 1), v = -19 + 38 * ((i + 0.5) / 24), big = u > 1.8 && u < 8.6 && ((v > -11.5 && v < 1.2) || (v > 10 && v < 16)); if (big) continue;
    k.box('stone', u - 0.4, u + 0.4, DECK, DECK + 0.5, v - 0.35, v + 0.35, 0xc9c4b3);
    k.box('metal', u - 0.12, u + 0.12, DECK + 0.5, DECK + 1.5 + hash(i, 2) * 0.9, v - 0.12, v + 0.12, 0x7f97ab);
    if (k.detail === 0) k.box('metal', u - 0.34, u + 0.1, DECK + 0.5, DECK + 0.85, v - 0.5, v + 0.15, [0x9a5f42, 0xb9b2a0, 0xa7a9a6][i % 3]);
  }
  for (const v of [-16.5, -13.8]) { k.box('metal', -0.2, 1.2, DECK, 20.9, v - 1.0, v + 1.0, 0x9c9d98); for (const d of [-0.5, 0.5]) k.column('metal', 0.5, v + d, 20.9, 21.05, 0.4, 0.4, 0x62655f, 10); }
  const duct = (p: V3[], r: number, c: number): void => { for (let i = 1; i < p.length; i++) bar(k, p[i - 1], p[i], r, c, 'metal', 9); };
  duct([[-5.5, 20.6, -18.0], [-4.6, 20.7, -16.9], [-3.2, 20.7, -16.3], [-0.2, 20.5, -15.6]], 0.36, 0xb9a77a);
  duct([[-2.4, DECK, 16.6], [-2.4, 20.6, 16.9], [-2.0, 20.9, 17.6], [2.4, 20.9, 17.8], [2.4, DECK, 17.8]], 0.36, 0xa2a7a8);
  for (const u of [1.4, 1.7]) bar(k, [u, DECK + 0.25, -10], [u, DECK + 0.25, 9], 0.07, 0xc8cacb);
}

const flightTread = (ctx: LandmarkCtx, e: number): number => { let n = 0; while (n < 18 && LAND - (n + 1) * 0.16 > ctx.heightAt(F.x((U1 + U2) / 2, e * (3.3 + (n + 1) * 0.31)), F.z((U1 + U2) / 2, e * (3.3 + (n + 1) * 0.31))) - BASE) n++; return n; };

/** West door: steps between granite cheeks, landing, two flights along the wall with iron rails. */
function stairs(k: HallKit, ctx: LandmarkCtx): void {
  const S = 2.2, V = 3.3;
  k.box('stone', U1, MID, 1.5, DOOR.sill, -S, S, GRANITE, 'bt'); k.box('stone', UP, MID + 0.1, DOOR.sill - 0.1, DOOR.sill, -S, S, 0xbdb7ad, 'b');
  for (let i = 1; i < 6; i++) k.box('stone', UP - i * TREAD, UP - (i - 1) * TREAD, DOOR.sill - i * RISE - 0.17, DOOR.sill - i * RISE, -S, S, i % 2 ? 0xb6afa5 : 0xaea79d, 'b');
  k.box('stone', U2, MID, 0.5, LAND - 0.22, -V, V, 0x9d978d, 'bt'); k.box('stone', U2 - 0.06, MID, LAND - 0.22, LAND, -V, V, 0xb2aca2, 'b');
  if (k.detail === 0) k.panel('metal', { p0: [U2, 0], dir: DIR.W }, -0.45, 0.45, 2.9, 3.35, 0.01, 0x55514a);
  for (const e of [-1, 1]) {
    const a = e * S, b = e * (S + 0.62), lo = Math.min(a, b), hi = Math.max(a, b);
    k.box('stone', U1 - 0.35, U1 + 0.35, LAND, 5.85, lo, hi, GRANITE);
    k.box('stone', U1 + 0.35, MID, LAND, 5.85, lo, hi, GRANITE, 'bt');
    k.upPoly('stone', [[U1 + 0.35, 5.85, a], [U1 + 0.35, 5.85, b], [UW - 0.1, 6.6, b], [UW - 0.1, 6.6, a]], 0xb7b1a8);
    for (const v of [a, b]) { const p: V3[] = [[U1 + 0.35, 5.85, v], [UW - 0.1, 5.85, v], [UW - 0.1, 6.6, v]]; k.poly('stone', v === hi ? p : p.reverse() as V3[], GRANITE); }
    const n = flightTread(ctx, e);
    for (let i = 0; i < n; i++) { const v0 = e * (V + i * 0.31), v1 = e * (V + (i + 1) * 0.31), y = LAND - (i + 1) * 0.16; k.box('stone', U2, U1, y - 2.2, y, Math.min(v0, v1), Math.max(v0, v1), 0x9d978d, 'b'); k.box('stone', U2 - 0.05, U1, y - 0.13, y + 0.004, Math.min(v0, v1), Math.max(v0, v1), i % 2 ? 0xaea89e : 0xb6b0a6, 'b'); }
    if (k.detail === 2) continue;
    const end = V + n * 0.31, low = LAND - n * 0.16, rails: [number, boolean][] = [[U2 + 0.12, true], [U1 - 0.1, false]];
    for (const [u, outer] of rails) {
      const y0 = outer ? LAND + 0.95 : LAND + 0.8, kink = V + 0.1;
      if (outer) bar(k, [u, y0, 0], [u, y0, e * kink], 0.026, IRON);
      bar(k, [u, y0, e * kink], [u, low + 0.85, e * end], 0.026, IRON); bar(k, [u, low + 0.85, e * end], [u, low, e * (end + 0.02)], 0.026, IRON);
      const m = k.detail ? 5 : Math.round(end / 0.2);
      for (let i = 0; i <= m; i++) {
        const v = (end * i) / m; if (!outer && v < kink) continue;
        const f = Math.max(0, (v - kink) / (end - kink)), top = y0 + (low + 0.85 - y0) * f, g = LAND - Math.max(0, Math.ceil((v - V) / 0.31)) * 0.16;
        k.box('metal', u - 0.011, u + 0.011, g, top, e * v - 0.011, e * v + 0.011, IRON, 'bt');
      }
      if (outer) for (const v of [1.0, 3.2]) { bar(k, [u - 0.2, LAND - 0.2, e * v], [u - 0.02, y0, e * v], 0.03, IRON); if (k.detail === 0) { const g = new THREE.TorusGeometry(0.09, 0.03, 5, 10); k.geom('metal', g, new THREE.Matrix4().makeTranslation(u - 0.22, LAND - 0.26, e * v), IRON); g.dispose(); } }
    }
  }
  // lamp in the soffit of the door case
  if (k.detail < 2) { k.column('frame', MID - 0.25, 0, DOOR.head - 0.2, DOOR.head - 0.02, 0.1, 0.13, 0xffe2a0, 8); }
}

/** Planters with clipped pittosporum along the plaza wall. */
function planters(k: HallKit): void {
  for (const [v0, v1] of [[-19.5, 20.2], [24.2, 28.6]]) {
    k.box('stone', UE, UE + 1.45, 2.8, PLAZA + 0.46, v0, v1, 0xc6b7a6, 'b'); k.upPoly('plant', [[UE, PLAZA + 0.47, v0 + 0.15], [UE + 1.28, PLAZA + 0.47, v0 + 0.15], [UE + 1.28, PLAZA + 0.47, v1 - 0.15], [UE, PLAZA + 0.47, v1 - 0.15]], 0x4a4a2c);
    const n = Math.max(2, Math.round((v1 - v0) / 1.75));
    for (let i = 0; i < n; i++) {
      const v = v0 + ((i + 0.5) / n) * (v1 - v0), r = 0.66 + 0.16 * hash(i, v0), y = PLAZA + 0.85 + 0.12 * hash(i, 7);
      k.bush(UE + 0.78, v, y, r, [0x4e5f3e, 0x58694a, 0x465838][i % 3], 0.8);
      if (k.detail === 0) for (let j = 0; j < 48; j++) { const a = j * 2.4, h = 1 - (j + 0.5) / 30, c = Math.sqrt(Math.max(0, 1 - h * h)); k.sprig([UE + 0.78 + Math.cos(a) * r * c, y + h * r * 0.8, v + Math.sin(a) * r * c], [Math.cos(a) * c, 0.5 + h * 0.5, Math.sin(a) * c], 0.32, [0x6f8258, 0x5c6f49, 0x7d8d66][j % 3], j + i * 40); }
    }
  }
}

const circle = (u: number, v: number, r: number) => ({ x: F.x(u, v), z: F.z(u, v), r });

const gilman: Landmark = {
  id: 'gilman-hall',
  name: 'Gilman Hall',
  replaces: ['w24025037'],
  views: [
    { name: 'Gilman Hall, the west door', pos: at(-19, 4.4, 2), target: at(-8, 9, 0) },
    { name: 'Gilman Hall from the Campanile', pos: [-3, 152, -8], target: at(-4, 10, 0) },
    { name: 'Gilman Hall from the Chemistry Plaza', pos: at(16, 8.3, 25), target: at(10, 10, 4) },
  ],
  clearTrees: [circle(-10.6, 0, 3.4)],
  clearProps: [circle(-11, 0, 5), circle(12, 22.5, 2.5)],
  build(ctx: LandmarkCtx) {
    const ground = (u: number, v: number): number => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('gilman-hall', F, 31, hallMaterials(ctx), (k) => {
      const w: WallRef = { p0: [UW, -HV], dir: DIR.W };
      longFront(k, w, O, { columns: true, doors: [4], door: DOOR, ground: (s) => ground(UW - 1, s - HV) });
      for (const e of [-1, 1]) shortFront(k, e < 0 ? { p0: [UE, -HV], dir: DIR.N } : { p0: [UW, HV], dir: DIR.S }, UE - UW, 3, 4.5, O, { ground: (s) => ground(e < 0 ? UE - s : UW + s, e * (HV + 1)) });
      back(k); roofs(k); stairs(k, ctx); planters(k);
      if (k.detail === 0) for (const [s, y, out] of [[HV + 16.8, O.up[0], 0], [HV + 11.2, O.low[0], 0], [HV + 16.8, O.low[0], 0], [HV + GV, O.up[0], O.inset]]) { const p = shift(w, 0, out - O.inset); k.wbox('metal', p, s - 0.32, s + 0.32, y + 0.04, y + 0.5, -0.2, 0.32, 0xb3b2ac); k.panel('metal', p, s - 0.22, s + 0.22, y + 0.1, y + 0.42, 0.33, 0x4a4b4a); }
    }, 70, 190);
    ctx.addLamp(...at(MID - 0.3, DOOR.head - 0.35, 0), { intensity: 0.5 });
    const s = new Solids(ctx, new HallKit(F));
    s.box(UW, UE, -HV, HV, -2, O.eave);
    s.box(UW - O.inset, UE + 0.5, -HV - O.inset, HV + O.inset, O.eave - 0.45, O.eave);
    s.box(D0, UE, -PV, PV, O.eave, DECK); s.box(UE - 0.42, UE, -PV, PV, DECK, 19.8);
    s.box(UE, UE + 1.45, -19.5, 20.2, 2.8, PLAZA + 0.46); s.box(UE, UE + 1.45, 24.2, 28.6, 2.8, PLAZA + 0.46);
    s.box(2.5, 4.9, -9.6, -6.0, DECK, 22); s.box(4, 6.6, 10.6, 15.4, DECK, 22.2); s.box(4.4, 7.8, -3.6, 0.4, DECK, 21.1);
    for (const [v, t] of [[-18.5, 21.0], [18.5, 20.4]]) s.box(-6.1, -4.9, v - 0.55, v + 0.55, O.eave, t);
    for (let i = 0; i < 6; i++) s.box(i ? UP - i * TREAD : UP, i ? UP - (i - 1) * TREAD : MID, -2.2, 2.2, LAND - 1, DOOR.sill - i * RISE);
    s.box(U2, UW, -3.3, 3.3, 0.5, LAND); s.box(U2 + 0.06, U2 + 0.18, -3.3, 3.3, LAND, LAND + 0.95);
    for (const e of [-1, 1]) {
      const a = e * 2.2, b = e * 2.82; s.box(U1 - 0.35, UW, Math.min(a, b), Math.max(a, b), LAND, 5.85);
      const n = flightTread(ctx, e);
      for (let i = 0; i < n; i++) { const v0 = e * (3.3 + i * 0.31), v1 = e * (3.3 + (i + 1) * 0.31), y = LAND - (i + 1) * 0.16; s.box(U2, U1, Math.min(v0, v1), Math.max(v0, v1), y - 2.2, y); }
    }
    const wk = new HallKit(F, 1), half = O.pav / 2 + O.inset, g = GV - half, uw = UW - O.inset;
    wk.upPoly('tile', [[UW, O.eave, -g], [UW, O.eave, g], [D0, DECK, g + 5.5], [D0, DECK, -g - 5.5]], 0xffffff);
    for (const e of [-1, 1]) {
      wk.upPoly('tile', [[uw, O.eave, e * (GV + half)], [UE + 0.5, O.eave, e * (GV + half)], [UE + 0.5, O.ridge, e * GV], [uw, O.ridge, e * GV]], 0xffffff);
      wk.upPoly('tile', [[uw, O.ridge, e * GV], [D0, O.ridge, e * GV], [UW, O.eave, e * g], [uw, O.eave, e * g]], 0xffffff);
      wk.upPoly('tile', [[D0, DECK, e * g], [UE - 2.9, DECK, e * g], [UE - 2.9, DECK, e * GV], [D0, DECK, e * GV]], 0xffffff);
      wk.upPoly('tile', [[UE - 2.9, O.eave, e * g], [UE + 0.5, O.eave, e * g], [UE + 0.5, O.ridge, e * GV], [UE - 2.9, O.ridge, e * GV]], 0xffffff);
    }
    s.walk(wk, 'gilman-walkable');
    return lod as THREE.Object3D;
  },
};

export default gilman;
