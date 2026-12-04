/**
 * Hearst Memorial Gymnasium (1927, Bernard Maybeck and Julia Morgan): three tall gymnasium halls towards Bancroft Way,
 * low ranges and two wings round the raised North Pool, two sunk courts, and a balustraded terrace set with giant urns.
 *
 * Evidence
 * - Plans, 1925-26 elevations and sections, photographs of every side: Hearst Memorial Gymnasium, Historic Structure
 *   Report (SMWM, September 2005). Positions below are read off its plans (12.9 px = 1 m; the North Pool is 100 ft long)
 *   and agree with OSM r1734951 within half a metre. Floors: basement 286'-0", ground floor 298'-6", main floor 310'-0".
 * - Heights: 0.5 m lidar surface (2021) above 88.98 m: main floor and pool deck 7.15, ranges 13.0, halls 15.7, skylights
 *   16.2; the drawings' other heights are set between these.
 * - Colours and details: "Cal, Hearst Gym" (Commons, 2023), Flickr photographs of the west entrance, an urn, a pedimented
 *   window and the view from Sather Tower; aerial image for the pools, skylights and roof plant.
 * Approximate: carved figures (tree boxes, pool statues) are simplified; rooms behind the arcades are not modelled.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, hash, lettering, type HallMats, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';
import { BRONZE_D, CAP, DARK, FLOOR, LOW, MAIN, TRIM, WALL, at, balustrade, bay, hedge, columnPair, lowWall, lump, pediment, pedimentOpening, urn } from './parts';

const BASE = 88.98;
const F = new Frame(84.8328, 275.6948, (-17.163 * Math.PI) / 180, BASE);
const P3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const ROOF = 0xb3b4b3;
const PALE = 0xbdbebb;
const DECK = 0xc9cac4;
const CONC = 0xa9a192;
const BED = 0x8d7662;
const HEDGE = 0x4f6a36;
const SKY = 0xb9bab4;
const EARTH = 0x6e5a48;

// ---- plan
const GY = { n: 4.25, s: 30.4, half: 8.0, u: [-40.25, 0, 40.25], top: 15.7, roof: 15.2 };
const WING = { out: 45.1, in: 38.2, n: -24.7, loggia: 35.4, edge: 34.5 };
const BLK = { a: 29.8, b: 53.6, n: -36.7, s: -24.7 };
const RNG = { a: 8.0, b: 32.25, n: 11.5, s: 23.3 };
const COURT = { a: 24.5, b: 32.5, n: -20.9, s: 0.4 };
const POOL = { a: 15.25, n: -19.0, s: -3.75 };
const TER = { s: 37.35, w: 53.0, w2: 52.4, w3: 51.5, w4: 54.7 };
const DOOR_V: UV = [-11.95, -7.85];
const PORTAL = 0.62, STAIR = { u0: -48.35, u1: -45.1, n: 18, run: 6.7 };

type Side = -1 | 1;
/** A wall along v on the west (-1) or east (+1) side at distance U from the axis, facing outwards; s of a v on it. */
function flank(e: Side, U: number, n: number, s: number): { w: WallRef; len: number; s: (v: number) => number } {
  return e < 0 ? { w: { p0: [-U, n], dir: DIR.W }, len: s - n, s: (v) => v - n } : { w: { p0: [U, s], dir: DIR.E }, len: s - n, s: (v) => s - v };
}
const south = (u0: number, v: number): WallRef => ({ p0: [u0, v], dir: DIR.S });
const north = (u1: number, v: number): WallRef => ({ p0: [u1, v], dir: DIR.N });

/** One front of a hall: plain field framed by a roll moulding, column pairs at the corners, pedimented window, openings below. */
function hallFront(k: HallKit, w: WallRef, len: number, pairs: number[], y0: number, door: boolean): void {
  const c = (pairs[0] + pairs[1]) / 2, ground: HallOpening[] = [];
  for (const e of [-1, 1]) for (let i = 0; i < 3; i++) { const s = c + e * (3.4 + i * 2.0); if (Math.abs(s - c) + 0.9 < Math.abs(pairs[1] - c) - 1.1) ground.push({ s0: s - 0.82, s1: s + 0.82, y0: FLOOR + 0.5, y1: 6.2, panes: [4, 5], depth: 0.4 }); }
  ground.push(door ? { s0: c - 0.7, s1: c + 0.7, y0: FLOOR, y1: 5.9, fill: 'door', doorColor: 0x4a443c, depth: 0.35 } : { s0: c - 0.75, s1: c + 0.75, y0: FLOOR + 0.7, y1: 5.8, panes: [6, 5], depth: 0.3 });
  k.wall(w, len, y0, 6.6, ground, { color: WALL, frameColor: BRONZE_D, groundShade: 0.86 });
  k.wbox('stone', w, c - 2.2, c - 1.0, y0, 6.5, 0, 0.62, WALL, 'kb'); k.wbox('stone', w, c + 1.0, c + 2.2, y0, 6.5, 0, 0.62, WALL, 'kb');
  k.wall(w, len, 6.6, GY.top - 0.1, [pedimentOpening(c, 6.98)], { color: WALL, groundShade: 1, depth: 0.42 });
  k.wbox('stone', w, 0, len, 6.5, 6.98, 0, 0.4, TRIM, 'k');
  if (k.detail < 2) k.wbox('stone', w, 0, len, 6.3, 6.5, 0, 0.16, TRIM, 'k');
  k.wbox('stone', w, c - 2.35, c + 2.35, 6.5, 6.99, 0, 1.2, TRIM, 'k');
  for (const e of [-1, 1]) if (k.detail < 2) k.wbox('stone', w, c + e * 1.6 - 0.5, c + e * 1.6 + 0.5, y0, 6.5, 0.6, 0.95, WALL, 'kb');
  pediment(k, w, c, 6.98, { rail: true });
  for (const p of pairs) columnPair(k, w, p, FLOOR);
  const a = pairs[0] + 1.5, b = pairs[1] - 1.5;
  if (k.detail < 2) { k.wbox('stone', w, a, b, 14.2, 14.45, 0, 0.14, TRIM, 'k'); for (const s of [a, b]) k.wbox('stone', w, s - 0.12, s + 0.12, 13.2, 14.45, 0, 0.14, TRIM, 'k'); }
  corners(k, w, 0, pairs[0] - 0.9); corners(k, w, pairs[1] + 0.9, len);
  cap(k, w, len);
}
/** Entablature block returned round a corner. */
function corners(k: HallKit, w: WallRef, a: number, b: number): void {
  k.wbox('stone', w, a - 0.25, b + 0.25, 12.95, 13.2, 0, 0.35, DARK, 'k');
  if (k.detail < 2) k.wbox('stone', w, a - 0.1, b + 0.1, 12.0, 12.95, 0, 0.1, TRIM, 'k');
}
function cap(k: HallKit, w: WallRef, len: number): void {
  k.wbox('stone', w, -0.45, len + 0.45, 15.35, GY.top, -0.35, 0.45, DARK, k.detail === 2 ? 'k' : '');
  if (k.detail < 2) k.wbox('stone', w, -0.2, len + 0.2, 15.1, 15.35, 0, 0.2, TRIM, 'k');
}

export function halls(k: HallKit): void {
  const H = GY.half, L = GY.s - GY.n, W = 2 * H;
  GY.u.forEach((uc, i) => {
    const e = (i - 1) as -1 | 0 | 1;
    hallFront(k, south(uc - H, GY.s), W, [H - 7.1, H + 7.1], 2.6, i === 0 || i === 2);
    // outer flank with its own pair of columns at each corner
    if (e) {
      const f = flank(e, 40.25 + H, GY.n, GY.s);
      const p = [f.s(28.0), f.s(6.7)].sort((a, b) => a - b);
      hallFront(k, f.w, f.len, p, e < 0 ? -0.2 : 2.6, true);
    }
    // flanks towards the pools and over the ranges
    const inner: [WallRef, boolean][] = [];
    if (e >= 0) inner.push([{ p0: [uc - H, GY.n], dir: DIR.W }, true]);
    if (e <= 0) inner.push([{ p0: [uc + H, GY.s], dir: DIR.E }, false]);
    for (const [w, west] of inner) {
      const s = (v: number) => (west ? v - GY.n : GY.s - v), a = Math.min(s(RNG.s), s(GY.s)), b = Math.max(s(RNG.s), s(GY.s));
      k.wall(w, L, 3, GY.top - 0.1, [{ s0: s(26.2) - 1.22, s1: s(26.2) + 1.22, y0: 4.1, y1: LOW.cap - 0.02, depth: 0.42 }, { s0: s(9.9) - 0.7, s1: s(9.9) + 0.7, y0: MAIN, y1: 9.5, fill: 'door', doorColor: BRONZE_D, depth: 0.2 }], { color: WALL, groundShade: 0.92, frameColor: BRONZE_D });
      bay(k, w, s(26.2), 4.1, 3.9);
      for (const [y, q, o, c] of [[LOW.cap, 11.1, 0.16, TRIM], [11.1, 11.32, 0.28, TRIM], [11.32, LOW.cornice, 0.42, DARK]] as const) if (k.detail < 2 || o > 0.4) k.wbox('stone', w, a, b, y, q, 0, o, c, 'k');
      corners(k, w, s(GY.s) < s(GY.n) ? 0 : L - 1.6, s(GY.s) < s(GY.n) ? 1.6 : L);
      corners(k, w, s(GY.s) < s(GY.n) ? L - 1.6 : 0, s(GY.s) < s(GY.n) ? L : 1.6);
      if (k.detail < 2) k.wbox('stone', w, 2, L - 2, 14.2, 14.45, 0, 0.14, TRIM, 'k');
      cap(k, w, L);
    }
    // north end: over the pool for the middle hall, over the wings' roofs for the others
    const nw = north(uc + H, GY.n);
    k.wall(nw, W, 3, GY.top - 0.1, e ? [] : [pedimentOpening(H, MAIN)], { color: WALL, groundShade: 1, depth: 0.42 });
    for (const s of [0, W - 1.8]) { corners(k, nw, s, s + 1.8); if (k.detail < 2) k.wbox('stone', nw, s, s + 1.8, MAIN, 12.1, 0, 0.07, WALL, 'k'); }
    if (!e) pediment(k, nw, H, MAIN + 0.02);
    if (k.detail < 2) k.wbox('stone', nw, 1.9, W - 1.9, 14.2, 14.45, 0, 0.12, TRIM, 'k');
    cap(k, nw, W);
    // roof: flat, two barrel skylights, plant between them
    k.hpoly('roof', [[uc - H, GY.n], [uc + H, GY.n], [uc + H, GY.s], [uc - H, GY.s]], [], GY.roof, ROOF);
    for (const d of [-4.6, 4.6]) barrel(k, uc + d, 1.25, GY.n + 3.2, GY.s - 3.2, GY.roof, 0.75);
    if (k.detail < 2) {
      k.box('metal', uc - 2.7, uc - 1.9, GY.roof, 15.9, GY.n + 4, GY.s - 5, PALE); k.box('metal', uc + 2.0, uc + 2.8, GY.roof, 15.9, GY.n + 5, GY.s - 4, PALE);
      k.box('metal', uc - 1.4, uc + 1.5, GY.roof, 16.2, 13, 17.5, 0xc4c6c6); k.box('metal', uc - 0.6, uc + 0.6, GY.roof, 16.5, 17.5, 20.5, 0xa2a6a8);
      k.box('metal', uc - 1.9, uc + 2.0, GY.roof, 15.75, 14.4, 15.1, PALE);
    }
  });
}

/** Barrel-vaulted skylight running along v (or along u with `across`). */
function barrel(k: HallKit, c: number, r: number, a: number, b: number, y: number, h: number, across = false): void {
  const n = k.detail === 0 ? 6 : 3, p = (i: number): [number, number] => { const t = Math.PI * (1 - i / n); return [c + Math.cos(t) * r, y + Math.sin(t) * h]; };
  const Q = (q: [number, number], z: number): V3 => (across ? [z, q[1], q[0]] : [q[0], q[1], z]);
  for (let i = 0; i < n; i++) { const m = p(i), q = p(i + 1); k.upPoly('stone', [Q(m, a), Q(q, a), Q(q, b), Q(m, b)], SKY, 0.92 + 0.16 * (i / n)); }
  for (const z of [a, b]) { const pts = Array.from({ length: n + 1 }, (_, i) => Q(p(i), z)); k.poly('stone', (z === a) !== across ? pts : pts.reverse(), SKY, 0.8); }
  if (k.detail === 0) for (let z = a + 1.5; z < b; z += 1.5) for (let i = 0; i < n; i++) { const m = p(i), q = p(i + 1), up = (x: [number, number]): [number, number] => [x[0], x[1] + 0.02]; k.upPoly('stone', [Q(up(m), z - 0.04), Q(up(q), z - 0.04), Q(up(q), z + 0.04), Q(up(m), z + 0.04)], 0x8d8f8a); }
}

export function ranges(k: HallKit): void {
  for (const e of [-1, 1] as Side[]) {
    const u0 = e < 0 ? -RNG.b : RNG.a, len = RNG.b - RNG.a, uc = (c: number) => (e < 0 ? -c : c) - u0;
    lowWall(k, south(u0, RNG.s), len, 3, [uc(12.2), uc(20.1), uc(28.0)], [], { floor: 3.9 });
    const n = north(u0 + len, RNG.n);
    k.wall(n, len, MAIN, LOW.top - 0.05, [0.14, 0.32, 0.5, 0.68, 0.86].map((f) => ({ s0: f * len - 1.3, s1: f * len + 1.3, y0: 11.4, y1: 12.0, depth: 0.15 })), { color: WALL, groundShade: 1, frameColor: BRONZE_D });
    k.wbox('stone', n, 0, len, LOW.top - 0.25, LOW.top, -0.3, 0.15, DARK, 'k');
    k.hpoly('roof', [[u0, RNG.n], [u0 + len, RNG.n], [u0 + len, RNG.s], [u0, RNG.s]], [], 12.6, ROOF);
    if (k.detail < 2) { // ducts and air handlers (tower view)
      const m = u0 + len / 2;
      k.box('metal', m - 9, m + 3, 12.6, 13.2, 14.4, 15.1, PALE); k.box('metal', m - 3, m + 2.5, 12.6, 14.0, 15.8, 17.6, 0xc4c6c6); k.box('metal', m + 2.5, m + 6, 12.6, 13.5, 16.1, 17.2, PALE); k.box('metal', m + 5, m + 9, 12.6, 13.1, 20.5, 21.0, PALE);
    }
    // stair halls between the range and the pool: lower roof with one long skylight, its walls towards the pool
    const a = e < 0 ? -31.6 : 8.6, b = a + 23;
    k.hpoly('roof', [[u0, GY.n], [u0 + len, GY.n], [u0 + len, RNG.n], [u0, RNG.n]], [], 9.8, 0xa29f97);
    k.box('stone', a + 2.2, b - 2.2, 9.7, 10.9, 6.7, 10.0, WALL, 'bt');
    k.hpoly('roof', [[a + 2.2, 6.7], [b - 2.2, 6.7], [b - 2.2, 10.0], [a + 2.2, 10.0]], [], 10.9, 0xa29f97);
    barrel(k, 8.45, 1.2, a + 2.4, b - 2.4, 10.9, 0.75, true);
    const pw = north(u0 + len, GY.n + 0.02);
    k.wall(pw, len, 3, 9.8, [2.0, len - 2.0].map((s) => ({ s0: s - 0.95, s1: s + 0.95, y0: MAIN + 0.02, y1: 9.35, fill: 'door' as const, doorColor: BRONZE_D, depth: 0.25 })), { color: WALL, groundShade: 1 });
    for (const [s0, s1] of [[0.1, 4.2], [len - 4.2, len - 0.1]]) balustrade(k, { p0: [pw.p0[0], pw.p0[1] - 0.15], dir: pw.dir }, s0, s1, 9.75, 0.95);
  }
}

/** A multi-paned ground-floor window strip of the courts and the wall under the pool. */
function strip(s0: number, s1: number, y0: number, y1: number): HallOpening { return { s0, s1, y0, y1, panes: [Math.max(2, Math.round((s1 - s0) / 0.5)), Math.round((y1 - y0) / 0.5)], depth: 0.22 }; }

export function wings(k: HallKit): void {
  for (const e of [-1, 1] as Side[]) {
    // outer front of the wing
    const f = flank(e, WING.out, WING.n, GY.n), bays = [-17.35, -9.87, -2.4].map(f.s);
    const extra: HallOpening[] = [{ s0: f.s(-22.4) - 1.0, s1: f.s(-22.4) + 1.0, y0: FLOOR, y1: 6.4, fill: 'door', doorColor: 0x3b413b, depth: 0.3 }];
    lowWall(k, f.w, f.len, e < 0 ? -0.2 : 3, bays, [f.s(2.35)], { extra });
    if (k.detail < 2) { const [u, v] = at(f.w, f.s(-22.4), 0.25); k.box('metal', u - 0.13, u + 0.13, 6.75, 7.2, v - 0.13, v + 0.13, BRONZE_D); k.box('frame', u - 0.09, u + 0.09, 6.82, 7.1, v - 0.14, v + 0.14, 0xf0dfae); }
    // end block: north front of three bays, outer side, the bit of south front beside the wing, pool side
    const uL = e < 0 ? -BLK.b : BLK.a, uR = e < 0 ? -BLK.a : BLK.b, Ln = uR - uL, n = north(uR, BLK.n), q = (u: number) => uR - e * u;
    const low = e < 0 ? -0.3 : 3;
    lowWall(k, n, Ln, low, [50.4, 42.1, 33.85].map(q), [46.25, 38.0].map(q), { e0: 1, e1: 1 });
    const o = flank(e, BLK.b, BLK.n, BLK.s);
    lowWall(k, o.w, o.len, low, e > 0 ? [o.s(-30.7)] : [], [], { e0: 1, e1: 1 });
    if (e > 0) { lettering(k, o.w, o.s(-25.9) - 0.75, 7.0, 'HEARST GYMNASIUM', 0.2, 0x6b6355); lettering(k, o.w, o.s(-25.9) - 0.75, 6.65, 'FOR', 0.2, 0x6b6355); lettering(k, o.w, o.s(-25.9) - 0.75, 6.3, 'WOMEN', 0.2, 0x6b6355); }
    const ss = south(e < 0 ? -BLK.b : WING.out, BLK.s), Ls = BLK.b - WING.out, sb = (u: number) => (e < 0 ? BLK.b - u : u - WING.out);
    lowWall(k, ss, Ls, low, [sb(47.4)], [sb(51.2)], { e0: e < 0 ? 1 : 0, e1: e > 0 ? 1 : 0 });
    const inn: WallRef = e < 0 ? { p0: [-BLK.a, BLK.s], dir: DIR.E } : { p0: [BLK.a, BLK.n], dir: DIR.W }, iL = BLK.s - BLK.n, mid = iL / 2;
    k.wall(inn, iL, 3, LOW.top - 0.05, [{ s0: mid - 0.9, s1: mid + 0.9, y0: MAIN + 0.3, y1: 10.2, panes: [4, 6], depth: 0.3 }], { color: WALL, frameColor: BRONZE_D });
    k.wbox('stone', inn, mid - 2.2, mid + 2.2, 3.4, 11.0, 0, 0.9, WALL, 'b'); k.wbox('stone', inn, mid - 2.4, mid + 2.4, 11.0, 11.5, 0, 1.1, DARK, 'k');
    if (k.detail < 2) for (let j = 0; j < 2; j++) k.panel('glass', inn, mid - 0.8 + j * 0.85, mid + j * 0.85, MAIN + 0.3, 10.2, 0.92, 0xffffff);
    k.wbox('stone', inn, -0.14, iL + 0.14, 11.05, LOW.cornice, 0, 0.35, DARK, 'k'); k.wbox('stone', inn, 0, iL, LOW.top - 0.25, LOW.top, -0.35, 0.15, DARK, 'k');
    // loggia over the court: back wall with glazed doors, round columns, roof
    const back: WallRef = e < 0 ? { p0: [-WING.in, GY.n], dir: DIR.E } : { p0: [WING.in, WING.n], dir: DIR.W }, Lb = GY.n - WING.n, bs = (v: number) => (e < 0 ? GY.n - v : v - WING.n);
    k.wall(back, Lb, MAIN, 12.0, [-21.5, -15.2, -9.2, -3.2, 2.2].map((v) => ({ s0: bs(v) - 1.5, s1: bs(v) + 1.5, y0: MAIN + 0.05, y1: 10.5, panes: [6, 7] as [number, number], depth: 0.2 })), { color: WALL, groundShade: 0.95, frameColor: BRONZE_D });
    for (const v of [2.8, -1.2, -7.3, -13.4, -19.5, -23.5]) { k.column('stone', e * WING.loggia, v, MAIN, 11.4, 0.3, 0.26, TRIM, k.detail === 0 ? 12 : 6); if (k.detail < 2) { k.box('stone', e * WING.loggia - 0.36, e * WING.loggia + 0.36, 11.4, 11.6, v - 0.36, v + 0.36, TRIM); k.box('stone', e * WING.loggia - 0.38, e * WING.loggia + 0.38, MAIN, MAIN + 0.2, v - 0.38, v + 0.38, TRIM); } }
    const beam: WallRef = { p0: e < 0 ? [-WING.loggia + 0.35, GY.n] : [WING.loggia - 0.35, WING.n], dir: back.dir };
    k.wbox('stone', beam, 0, Lb, 11.6, 12.7, -0.7, 0, WALL, '');
    k.wbox('stone', beam, 0, Lb, 12.4, 12.75, 0, 0.45, DARK, 'k');
    k.hpoly('roof', rect(e, WING.loggia - 0.4, WING.out, WING.n, GY.n), [], 12.3, ROOF);
    k.hpoly('stone', rect(e, WING.loggia - 0.4, WING.in, WING.n, GY.n), [], 12.0, 0xb9ae9a, true);
    k.hpoly('roof', rect(e, BLK.a, BLK.b, BLK.n, BLK.s), [], 12.35, ROOF);
    if (k.detail < 2) { const c = e * 41; k.box('metal', c - 2, c + 2, 12.35, 13.1, -31.5, -30.6, PALE); k.box('metal', e * 43 - 1.2, e * 43 + 1.2, 12.3, 13.4, 0.2, 2.2, 0xc4c6c6); k.box('metal', c - 3.4, c + 3, 12.35, 12.8, -33.5, -33.1, PALE); }
  }
}
const rect = (e: Side, a: number, b: number, n: number, s: number): UV[] => (e < 0 ? [[-b, n], [-a, n], [-a, s], [-b, s]] : [[a, n], [b, n], [b, s], [a, s]]);

export function northPool(k: HallKit): void {
  const deck = k.detail === 2 ? 'stone' : 'paving', D = MAIN, IN = 24.4, N = -24.9;
  // deck round the pool, promenades over the courts' corridors
  const hole: UV[] = [[-POOL.a, POOL.n], [-POOL.a, POOL.s], [POOL.a, POOL.s], [POOL.a, POOL.n]];
  k.hpoly(deck, [[-IN, N], [IN, N], [IN, GY.n], [-IN, GY.n]], [hole], D, DECK);
  for (const e of [-1, 1] as Side[]) {
    const c = rect(e, COURT.a, COURT.b, COURT.n, COURT.s).slice().reverse();
    k.hpoly('stone', rect(e, IN, WING.in, WING.n, GY.n), [c], D, 0xb9b0a0);
    k.hpoly('stone', rect(e, 17.6, BLK.a, -27.2, WING.n), [], D, 0xb9b0a0);
    // sunk court: windows under the promenade on three sides, blank wall with two grilles towards the pool
    const g = 3.75, sides: [WallRef, number, boolean][] = [
      [{ p0: [e < 0 ? -COURT.b : COURT.a, COURT.n], dir: DIR.S }, 8, false], [{ p0: [e < 0 ? -COURT.a : COURT.b, COURT.s], dir: DIR.N }, 8, false],
      [e < 0 ? { p0: [-COURT.b, COURT.s], dir: DIR.E } : { p0: [COURT.b, COURT.n], dir: DIR.W }, COURT.s - COURT.n, false],
      [e < 0 ? { p0: [-COURT.a, COURT.n], dir: DIR.W } : { p0: [COURT.a, COURT.s], dir: DIR.E }, COURT.s - COURT.n, true],
    ];
    for (const [w, L, pool] of sides) {
      const m = L > 10 ? 4 : 1, p = L / m;
      const ops = Array.from({ length: m }, (_, i) => strip(i * p + 0.6, (i + 1) * p - 0.6, g + 0.35, pool ? 5.6 : 6.4));
      if (pool) for (const s of [L * 0.22, L * 0.5, L * 0.78]) ops.push({ s0: s - 0.5, s1: s + 0.5, y0: 8.3, y1: 9.7, fill: 'blind', depth: 0.2 });
      k.wall(w, L, 3.4, pool ? 10.75 : D, ops, { color: WALL, frameColor: BRONZE_D });
      if (pool) k.wbox('stone', w, 0, L, 10.75, 10.9, -0.2, 0.1, DARK, 'k');
      else { balustrade(k, { p0: at(w, 0, -0.18), dir: w.dir }, 0.2, L - 0.2, D, 0.95, TRIM, 4); if (L < 10) for (const c of [-0.18, L + 0.18]) { const [a, b] = at(w, c, -0.18); k.box('stone', a - 0.24, a + 0.24, D, D + 1.02, b - 0.24, b + 0.24, TRIM); } }
    }
    k.hpoly('stone', rect(e, COURT.a, COURT.b, COURT.n, COURT.s), [], g, e < 0 ? 0xb0a798 : EARTH);
    if (e < 0) { // shallow basin between gravel strips
      k.box('stone', -30.2, -26.8, g, g + 0.14, -17, -3.5, 0xc2b8a6); k.hpoly(k.detail === 2 ? 'stone' : 'copper', [[-29.9, -16.7], [-27.1, -16.7], [-27.1, -3.8], [-29.9, -3.8]], [], g + 0.15, 0x8fb5a6);
      k.column('stone', -28.5, -1.8, g, g + 0.85, 0.42, 0.36, 0x7d9484, 8);
    }
    else for (const [tu, tv, h, r] of [[27.6, -14.6, 9.2, 3.0], [28.6, -5.2, 8.6, 3.1]]) courtTree(k, tu, tv, g, h, r);
    // stands: wall at the back, three steps, the corner boxes
    const u = (a: number, b: number): UV => (e < 0 ? [-b, -a] : [a, b]), end = e < 0 ? -8.6 : -20.6;
    const bx = (a: number, b: number, y1: number, v0: number, v1: number, c: number) => { const [p, q] = u(a, b); k.box('stone', p, q, D - 0.1, y1, v0, v1, c); };
    bx(22.9, IN + 0.05, 10.85, -20.9, GY.n, WALL);
    bx(10.6, 22.9, 10.85, 2.5, GY.n, WALL);
    for (const [a, v, y] of [[21.9, 1.7, 9.35], [20.9, 0.9, 9.0], [19.9, 0.1, 8.65]]) { bx(a, a + 1.05, y, end, v, 0xc0b7a6); bx(14, a + 1.05, y, v, v + 0.85, 0xc0b7a6); }
    if (e < 0) { bx(19.9, 20.2, 8.1, -20.6, end, TRIM); k.box('metal', -22.4, -20.8, D, D + 0.5, -19, -10, 0x8b4b3a); }
    // carved tree box: marble figures round the sides
    const [x0, x1] = u(10.8, 13.8), [b0, b1] = [-0.5, 2.5];
    k.box('stone', x0 - 0.35, x1 + 0.35, D, D + 0.35, b0 - 0.35, b1 + 0.35, TRIM); k.box('stone', x0, x1, D + 0.35, 10.4, b0, b1, 0xcfcabb, 'bt'); k.box('stone', x0 - 0.2, x1 + 0.2, 10.4, 10.9, b0 - 0.2, b1 + 0.2, 0xd6d0c0); k.hpoly('stone', [[x0 + 0.1, b0 + 0.1], [x1 - 0.1, b0 + 0.1], [x1 - 0.1, b1 - 0.1], [x0 + 0.1, b1 - 0.1]], [], 10.91, EARTH);
    if (k.detail === 0) for (const [w, L] of [[{ p0: [x1, b0], dir: DIR.N }, 3], [{ p0: [x0, b0], dir: DIR.W }, 3], [{ p0: [x1, b1], dir: DIR.E }, 3]] as [WallRef, number][]) for (let i = 0; i < 6; i++) { const [a, b] = at(w, 0.28 + (i * (L - 0.56)) / 5, 0.04); k.column('stone', a, b, D + 0.4, 9.5, 0.17, 0.12, 0xdcd8ca, 4); lump(k, a, 9.75, b, 0.17, 0xdcd8ca, 1.2); }
    // statues on plinths at the ends of the low curved balustrades in front of the hall
    const pu = e * 7.7; k.box('stone', pu - 0.95, pu + 0.95, D, D + 1.05, 1.3, 2.6, TRIM); urn(k, pu + e * 0.3, 1.95, D + 1.05, Math.PI / 2, 1.7, 0xcfc8b6);
    if (k.detail < 2) { k.box('stone', pu - e * 0.75, pu - e * 0.2, D + 1.05, D + 1.5, 1.6, 2.3, 0xcfc8b6); lump(k, pu - e * 0.45, D + 1.75, 1.95, 0.28, 0xcfc8b6, 1.5); }
    balustrade(k, north(e < 0 ? -4.6 : 6.75, 1.75), 0, 2.15, D, 0.85); balustrade(k, north(e < 0 ? -3.2 : 4.4, 2.6), 0, 1.2, D, 0.85);
    // tall lamps over the pool
    if (k.detail < 2) { const lu = e * 8.6; k.column('metal', lu, 0.9, D, 14.2, 0.09, 0.07, 0xbfc5c9, 6); for (const d of [-1, 1]) { k.hcyl('metal', lu + d * 1.1, 14.35, 0.9, 2.3, 0.05, 0xbfc5c9, false, 5); k.box('metal', lu + d * 2.4 - 0.35, lu + d * 2.4 + 0.35, 14.25, 14.4, 0.72, 1.08, 0xd5dadd, ''); } }
  }
  // water and its dark-tiled rim
  k.hpoly(k.detail === 2 ? 'stone' : 'copper', [[-POOL.a, POOL.n], [POOL.a, POOL.n], [POOL.a, POOL.s], [-POOL.a, POOL.s]], [], D - 0.14, 0x38b6cf);
  for (const [w, L] of [[north(POOL.a, POOL.s), 2 * POOL.a], [south(-POOL.a, POOL.n), 2 * POOL.a], [{ p0: [POOL.a, POOL.n], dir: DIR.W }, 15.25], [{ p0: [-POOL.a, POOL.s], dir: DIR.E }, 15.25]] as [WallRef, number][]) k.panel('stone', w, 0, L, D - 0.2, D, 0, 0x3d5a66);
  if (k.detail < 2) for (let i = 1; i < 7; i++) { const v = POOL.n + (i * 15.25) / 7; k.hpoly('frame', [[-15.1, v - 0.06], [15.1, v - 0.06], [15.1, v + 0.06], [-15.1, v + 0.06]], [], D - 0.11, i % 2 ? 0xd9c24a : 0x4b79b0); }
  // north face under the deck: piers and dark paned windows; fence along its edge
  const nw = north(IN, N), L = 2 * IN, m = 9, p = L / m;
  k.wall(nw, L, 3, D + 0.02, Array.from({ length: m }, (_, i) => strip(i * p + 0.35, (i + 1) * p - 0.35, 4.15, 6.35)), { color: 0xbab3a4, frameColor: BRONZE_D });
  for (let i = 0; i <= m; i++) k.wbox('stone', nw, Math.max(0, i * p - 0.22), Math.min(L, i * p + 0.22), 3, 6.5, 0, 0.18, 0xb0a998, 'kb');
  k.wbox('stone', nw, 0, L, 6.5, D + 0.05, 0, 0.25, 0xb5ae9f, 'k');
  for (const e of [-1, 1] as Side[]) { const a = e < 0 ? -BLK.a : 17.6; k.wall(north(a + BLK.a - 17.6, -27.2), BLK.a - 17.6, 3, D, [{ s0: 2, s1: 4, y0: 3.8, y1: 6.2, fill: 'door', doorColor: 0x6f6a5e }], { color: 0xbab3a4 }); k.wall(e < 0 ? { p0: [-17.6, N], dir: DIR.E } : { p0: [17.6, -27.2], dir: DIR.W }, 27.2 + N, 3, D, [], { color: 0xbab3a4 }); }
  k.box('stone', -23.7, -21.0, 3, 10.9, -31.0, -27.2, 0xbdb5a5); k.hpoly('roof', [[-23.7, -31], [-21, -31], [-21, -27.2], [-23.7, -27.2]], [], 10.92, ROOF);
  picket(k, nw, 0, L, D, 2.3);
}
/** One of the evergreens that fill the east court up to the roofs. */
function courtTree(k: HallKit, u: number, v: number, y: number, h: number, r: number): void {
  if (k.detail < 2) { k.column('wood', u, v, y, y + h * 0.6, 0.22, 0.14, 0x5d4c3e, 6); for (let i = 0; i < 3; i++) k.column('wood', u + Math.cos(i * 2.1) * 0.4, v + Math.sin(i * 2.1) * 0.4, y + h * 0.35, y + h * 0.8, 0.12, 0.06, 0x5d4c3e, 4); }
  const n = k.detail === 0 ? 9 : k.detail === 1 ? 5 : 3;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + u, d = i ? r * (0.45 + 0.35 * hash(i, u, 1)) : 0, q = r * (0.42 + 0.14 * hash(i, 2, v)) * (k.detail === 2 ? 1.3 : 1), bu = u + Math.cos(a) * d, bv = v + Math.sin(a) * d * 1.35, by = y + h * (0.58 + 0.26 * hash(i, 5, u));
    k.bush(bu, bv, by, q * (k.detail ? 1 : 0.86), i % 2 ? 0x3f5a30 : 0x466233, 0.85, 2);
    if (k.detail === 0) for (let j = 0; j < 28; j++) { const t = j * 2.4, z = 1 - (2 * (j + 0.5)) / 28, w = Math.sqrt(Math.max(0.05, 1 - z * z)), N: V3 = [Math.cos(t) * w, z, Math.sin(t) * w]; k.sprig([bu + N[0] * q * 0.9, by + z * q * 0.78, bv + N[2] * q * 0.9], N, 0.52, j % 3 ? 0x55743c : 0x668548, j + i * 31); }
  }
}

/** Tall metal picket fence, the tops leaning inwards. */
function picket(k: HallKit, w: WallRef, s0: number, s1: number, y: number, h: number): void {
  if (k.detail === 2) return;
  const c = 0x565c5c;
  for (const q of [0.25, h - 0.55]) k.wbox('metal', w, s0, s1, y + q, y + q + 0.05, -0.06, -0.02, c, 'k');
  const n = Math.round((s1 - s0) / (k.detail ? 2.4 : 0.3));
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n, t = i % 8 === 0 || k.detail ? 0.035 : 0.014; k.wbox('metal', w, s - t, s + t, y, y + h, -0.05, -0.03, c, 'btek'); k.wbox('metal', { p0: at(w, 0, -0.04), dir: [-w.dir[0], -w.dir[1]] }, -s - t, -s + t, y, y + h, 0, 0.001, c, 'btek'); }
}

const PIERS_S: [number, boolean][] = [[-44.3, true], [-36.2, true], [-3.4, true], [3.4, true], [36.3, true], [44.4, true]];

export function terrace(k: HallKit): void {
  const floor = FLOOR, deck = k.detail === 2 ? 'stone' : 'paving';
  const { s: S, w: W, w2, w3, w4 } = TER;
  // ground of the south terrace: planting beds in front of the halls, decks with a pool in front of the ranges
  k.hpoly('stone', [[-W, GY.s], [W, GY.s], [W, S], [-W, S]], [], floor, BED);
  for (const e of [-1, 1] as Side[]) {
    const uc = e * 20.1, [a, b] = [uc - 12.1, uc + 12.1], x = 9.4;
    const pool: UV[] = [[uc - x, 26.0], [uc - x, 32.8], [uc + x, 32.8], [uc + x, 26.0]];
    k.hpoly(deck, [[a, RNG.s], [b, RNG.s], [b, 34.0], [b - 1.2, 35.1], [a + 1.2, 35.1], [a, 34.0]], [pool], 3.9, DECK);
    k.hpoly(k.detail === 2 ? 'stone' : 'copper', [[uc - x, 26.0], [uc + x, 26.0], [uc + x, 32.8], [uc - x, 32.8]], [], 3.78, 0x45bccb);
    if (k.detail < 2) { // white stone kerb round the deck, dark rim of the water, wire fence
      for (const [p, q] of [[[a, 34.0], [a + 1.2, 35.1]], [[a + 1.2, 35.1], [b - 1.2, 35.1]], [[b - 1.2, 35.1], [b, 34.0]]] as [UV, UV][]) { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); k.wbox('stone', { p0: p, dir: [(q[0] - p[0]) / l, (q[1] - p[1]) / l] }, 0, l, 3.6, 4.15, -0.2, 0.2, TRIM); }
      for (const [w, L] of [[north(uc + x, 32.8), 2 * x], [south(uc - x, 26.0), 2 * x], [{ p0: [uc + x, 26.0], dir: DIR.W }, 6.8], [{ p0: [uc - x, 32.8], dir: DIR.E }, 6.8]] as [WallRef, number][]) k.panel('stone', w, 0, L, 3.75, 3.9, 0, 0x2f4d5c);
      const f = south(a, 36.15); for (let i = 0; i <= 10; i++) { const s = (i * (b - a)) / 10; k.wbox('metal', f, s - 0.03, s + 0.03, floor, 5.9, -0.03, 0.03, 0x7c8280, 'b'); }
      for (const y of [3.95, 4.9, 5.85]) k.wbox('metal', f, 0, b - a, y, y + 0.025, -0.012, 0.012, 0x7c8280, '');
    }
    // statues on plinths at the hall corners
    for (const d of [-1, 1]) { const u = uc + d * 12.5; k.box('stone', u - 0.95, u + 0.95, 3.4, 5.75, 31.8, 33.1, TRIM); k.box('stone', u - 1.05, u + 1.05, 5.75, 5.95, 31.7, 33.2, CAP); urn(k, u + d * 0.35, 32.45, 5.95, 0, 1.6, 0xc6bda9); if (k.detail < 2) { lump(k, u - d * 0.45, 6.3, 32.45, 0.36, 0xc6bda9, 1.2); lump(k, u - d * 0.4, 6.85, 32.45, 0.2, 0xc6bda9, 1.1); } }
    // clipped hedge inside the wall
    hedge(k, e < 0 ? -35.2 : 4.6, e < 0 ? -4.6 : 35.2, floor, 5.1, 36.35, 36.95, HEDGE);
  }
  // perimeter wall: parapet above the floor, piers with urns, balustrade between the paired piers
  const wall = (w: WallRef, len: number, y0: number, top = 4.45) => {
    k.wbox('stone', w, 0, len, y0, top - 0.18, -0.32, 0, WALL, 'b'); k.wbox('stone', w, 0, len, top - 0.18, top, -0.38, 0.08, TRIM, '');
    k.wbox('stone', w, 0, len, 3.15, 3.4, 0, 0.1, TRIM, 'k');
  };
  for (const [a, b] of [[-W, -44.9], [-35.6, -4.0], [4.0, 35.7], [45.0, W]]) wall(south(a, S), b - a, -1.5);
  for (const [a, b] of [[-43.7, -36.8], [36.9, 43.8]]) { k.wbox('stone', south(a, S + 0.45), 0, b - a, -1.5, 3.4, -0.4, 0, WALL, 'b'); balustrade(k, south(a, S + 0.25), 0, b - a, 3.4, 1.05); }
  { // round bay in the middle
    const n = k.detail === 2 ? 4 : 8, r = 3.35, c = (i: number): UV => { const t = Math.PI * (1 - i / n); return [Math.cos(t) * r, S - 0.1 + Math.sin(t) * 2.0]; };
    for (let i = 0; i < n; i++) { const [p, q] = [c(i), c(i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]), w: WallRef = { p0: p, dir: [(q[0] - p[0]) / l, (q[1] - p[1]) / l] }; k.wbox('stone', w, 0, l, 0.5, 3.4, -0.3, 0, WALL, 'b'); balustrade(k, w, 0, l, 3.4, 1.05, TRIM, 0, 0.07); }
    k.hpoly('stone', Array.from({ length: n + 1 }, (_, i) => c(n - i)), [], floor, BED);
  }
  for (const [u] of PIERS_S) pier(k, u, S - 0.1, -1.5, 0);
  // ---- west: walk behind a wall that rises from the lower ground, entrance portal in the middle
  const wl = (v0: number, U: number): WallRef => ({ p0: [-U, v0], dir: DIR.W });
  const tall = (v0: number, v1: number, U: number, ops: HallOpening[] = []) => {
    const w = wl(v0, U), L = v1 - v0;
    k.wall(w, L, -0.6, 3.35, ops, { color: WALL, depth: 0.3, groundShade: 0.85 });
    k.wbox('stone', w, 0, L, -0.6, 0.3, 0, 0.14, DARK, 'kb'); k.wbox('stone', w, -0.08, L + 0.08, 3.0, 3.3, 0, 0.12, TRIM, 'k');
  };
  const grille = (w0: number, v: number): HallOpening => ({ s0: v - w0 - 0.72, s1: v - w0 + 0.72, y0: 0.97, y1: 2.45, fill: 'none', depth: 0.25 });
  const lattice = (U: number, v: number) => { if (k.detail === 2) return; const w = wl(v - 0.72, U); for (let i = 0; i <= 5; i++) { k.wbox('stone', w, (i * 1.44) / 5 - 0.05, (i * 1.44) / 5 + 0.05, 0.97, 2.45, -0.15, -0.02, WALL, 'kbt'); k.wbox('stone', w, 0, 1.44, 0.97 + (i * 1.48) / 5 - 0.05, 0.97 + (i * 1.48) / 5 + 0.05, -0.15, -0.02, WALL, 'k'); } };
  tall(30.4, S, W); tall(4.0, 30.4, w2, [7.45, 17.8, 27.9].map((v) => grille(4.0, v))); tall(-0.6, 4.0, W);
  tall(-20.4, DOOR_V[0], w3, [grille(-20.4, -15.8)]); tall(DOOR_V[1], -0.6, w3, [grille(DOOR_V[1], -3.2)]);
  k.wbox('stone', wl(DOOR_V[0], w3), 0, DOOR_V[1] - DOOR_V[0], 2.85, 3.35, -0.3, 0, WALL, '');
  tall(-26.7, -20.4, w4);
  for (const v of [7.45, 17.8, 27.9]) lattice(w2, v);
  for (const v of [-15.8, -3.2]) lattice(w3, v);
  // returns of the wall where its line steps, and its ends
  for (const [v, a, b, nth] of [[30.4, w2, W, true], [4.0, w2, W, false], [-0.6, w3, W, true], [-20.4, w3, w4, false], [-26.7, BLK.b - 0.1, w4, true]] as [number, number, number, boolean][]) k.wbox('stone', nth ? north(-a, v) : south(-b, v), 0, b - a, -0.6, 3.4, 0, 0.001, WALL, 'btek');
  // walk floor (open over the stairs), balustrades outside and along the stairs
  const gap = 0.06;
  k.hpoly('stone', [[-W, 4.0], [-GY.half - 40.25, 4.0], [-GY.half - 40.25, S], [-W, S]].map(([a, b]) => [a + gap, b] as UV), [], floor - 0.005, 0xb4ab9b);
  k.hpoly('stone', [[-W + gap, STAIR_TOP_S()], [-WING.out, STAIR_TOP_S()], [-WING.out, 4.0], [-W + gap, 4.0]], [], floor, 0xb4ab9b);
  k.hpoly('stone', [[-w3 + gap, -20.4], [STAIR.u0, -20.4], [STAIR.u0, STAIR_TOP_S()], [-w3 + gap, STAIR_TOP_S()]], [], floor, 0xb4ab9b);
  k.hpoly('stone', [[-w4 + gap, -26.7], [-WING.out, -26.7], [-WING.out, STAIR_TOP_N()], [-w4 + gap, STAIR_TOP_N()]], [], floor, 0xb4ab9b);
  for (const [a, b, U] of [[30.4, S, W], [4.0, 30.4, w2], [-0.6, 4.0, W], [-20.4, -0.6, w3], [-26.7, -20.4, w4]] as [number, number, number][]) balustrade(k, { p0: [-U + 0.2, a], dir: DIR.W }, 0.1, b - a - 0.1, 3.35, 1.1, TRIM, 3.4);
  balustrade(k, { p0: [STAIR.u0 - 0.2, STAIR_TOP_S()], dir: DIR.E }, 0, STAIR_TOP_S() - STAIR_TOP_N(), floor, 0.95, TRIM, 3.4);
  for (const v of [12.2, 25.9]) pier(k, -w2 - 0.1, v, -0.4, Math.PI / 2);
  // stairs up from the portal, landing, the passage under the walk
  const rise = (FLOOR - PORTAL) / STAIR.n, tr = STAIR.run / STAIR.n;
  for (let i = 1; i <= STAIR.n; i++) for (const e of [-1, 1]) { const v0 = e < 0 ? -13.1 - i * tr : -7.0 + (i - 1) * tr; if (k.detail < 2) k.box('stone', STAIR.u0, STAIR.u1, 0.2, PORTAL + i * rise - 0.001, v0, v0 + tr, i % 2 ? 0xa9a192 : 0xb3ab9c, 'b'); }
  if (k.detail === 2) for (const e of [-1, 1]) { const a = e < 0 ? -13.1 : -7.0, b = a + e * STAIR.run; k.upPoly('stone', [[STAIR.u0, PORTAL, a], [STAIR.u1, PORTAL, a], [STAIR.u1, FLOOR, b], [STAIR.u0, FLOOR, b]], CONC); }
  k.hpoly('stone', [[-w3 - 0.2, -13.1], [STAIR.u1, -13.1], [STAIR.u1, -7.0], [-w3 - 0.2, -7.0]], [], PORTAL, CONC);
  k.hpoly('stone', [[-w3 + 0.3, DOOR_V[0]], [STAIR.u0, DOOR_V[0]], [STAIR.u0, DOOR_V[1]], [-w3 + 0.3, DOOR_V[1]]], [], 3.0, 0xa79d8b, true);
  k.wall({ p0: [-w3, DOOR_V[0]], dir: [1, 0] }, w3 + STAIR.u0, 0, 3.0, [], { color: WALL }); k.wall({ p0: [STAIR.u0, DOOR_V[1]], dir: [-1, 0] }, w3 + STAIR.u0, 0, 3.0, [], { color: WALL });
  for (const [a, b] of [[-20.4, DOOR_V[0]], [DOOR_V[1], -0.6]]) k.wall({ p0: [STAIR.u0, b], dir: DIR.E }, b - a, 0, FLOOR, [], { color: WALL });
  k.wall({ p0: [STAIR.u0, DOOR_V[1]], dir: DIR.E }, DOOR_V[1] - DOOR_V[0], 3.0, FLOOR, [], { color: WALL });
  const ww = wl(-20.4, w3);
  for (const v of DOOR_V) k.wbox('stone', ww, v + 20.4 - 0.25, v + 20.4 + 0.25, 0, 2.95, 0, 0.16, TRIM, 'kb');
  k.wbox('stone', ww, DOOR_V[0] + 20.1, DOOR_V[1] + 20.7, 2.85, 3.0, 0, 0.2, TRIM, 'k');
  lettering(k, ww, -9.9 + 20.4, 3.06, 'HEARST GYMNASIUM FOR WOMEN', 0.17, 0x5d5547, 0.135);
  // bronze doors at the back of the landing
  { const b: WallRef = { p0: [-WING.out - 0.05, -13.1], dir: DIR.W }; k.panel('metal', b, 1.4, 4.7, PORTAL, 3.3, 0, BRONZE_D); for (let i = 0; i < 4; i++) k.panel('glass', b, 1.5 + i * 0.8, 2.2 + i * 0.8, PORTAL + 0.3, 3.1, 0.02, 0xffffff); }
  // outer steps and the two great urns
  for (let i = 0; i < 4; i++) k.box('stone', -w3 - 0.9 - (4 - i) * 0.4, -w3, -0.5, PORTAL - (3 - i) * 0.17, -13.6 - (3 - i) * 0.25, -6.2 + (3 - i) * 0.25, i % 2 ? 0xa9a192 : CONC);
  for (const v of [-13.9, -5.95]) { k.box('stone', -w3 - 1.75, -w3 - 0.35, -0.5, 1.0, v - 0.7, v + 0.7, DARK); urn(k, -w3 - 1.05, v, 1.0, Math.PI / 2, 2.7); }
  // ---- east: low balustrade and three urns along the drive
  wall({ p0: [W, S], dir: DIR.E }, S - 24.4, 2.4);
  for (const v of [24.1, 10.4, -16.85]) pier(k, W - 0.3, v, 2.8, Math.PI / 2, 4.5);
  const cv = (t: number): UV => [W - 5.6 + Math.cos(t) * 5.3, -22.2 + Math.sin(t) * 5.3 * 0.98], m = k.detail ? 3 : 5;
  for (let i = 0; i < m; i++) { const [p, q] = [cv(Math.PI * 0.46 - (i * Math.PI * 0.46) / m), cv(Math.PI * 0.46 - ((i + 1) * Math.PI * 0.46) / m)].reverse(), l = Math.hypot(q[0] - p[0], q[1] - p[1]); balustrade(k, { p0: p, dir: [(q[0] - p[0]) / l, (q[1] - p[1]) / l] }, 0, l, 3.55, 0.8, TRIM, 0, 0.07); }
  // clipped hedges against the north walls and below the pool (photographs of 2023, aerial)
  hedge(k, -51, -30.6, 1, 3.5, BLK.n - 2.4, BLK.n - 1.2, HEDGE); hedge(k, 31, 48.8, 3.3, 4.5, BLK.n - 1.6, BLK.n - 0.7, HEDGE);
  hedge(k, 54.3, 55.3, 3.3, 4.35, -36, -27, HEDGE); hedge(k, -16.5, 17, 3.2, 4.7, -27.1, -25.9, 0x5d7a3f);
  if (k.detail < 2) for (const [u, v] of [[-47, 33.4], [-33.5, 35.0], [-6.2, 34.6], [6.4, 34.4], [33.6, 35.0], [40, 35.2], [-40, 35.4], [0, 35.9], [47, 34.2]]) shrub(k, u, v, 4.2, 0.85, 0x56753c, 0.95);
}
const shrub = (k: HallKit, u: number, v: number, y: number, r: number, color: number, squash = 0.8) => k.bush(u, v, y, r, color, squash, Math.min(2, k.detail + 1));
const STAIR_TOP_S = () => -7.0 + STAIR.run;
const STAIR_TOP_N = () => -13.1 - STAIR.run;

function pier(k: HallKit, u: number, v: number, y0: number, turn: number, top = 4.55): void {
  k.box('stone', u - 0.62, u + 0.62, y0, top - 0.2, v - 0.62, v + 0.62, WALL); k.box('stone', u - 0.72, u + 0.72, top - 0.2, top, v - 0.72, v + 0.72, TRIM);
  if (k.detail < 2) k.box('stone', u - 0.72, u + 0.72, 3.1, 3.35, v - 0.72, v + 0.72, TRIM);
  urn(k, u, v, top, turn);
}

let water: THREE.MeshStandardMaterial | null = null;
function materials(ctx: LandmarkCtx): HallMats {
  water ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, metalness: 0, name: 'pool water' });
  return { ...hallMaterials(ctx, { bearing: (17.163 * Math.PI) / 180, slab: 0.6 }), copper: water };
}

const gym: Landmark = {
  id: 'hearst-gymnasium',
  name: 'Hearst Memorial Gymnasium',
  replaces: ['r1734951'],
  views: [
    { name: 'Hearst Gymnasium from Bancroft Way', pos: P3(-13, 3.4, 60), target: P3(8, 9, 30) },
    { name: 'Hearst Gymnasium west entrance', pos: P3(-66, 1.8, -19), target: P3(-50, 4.2, -8) },
    { name: 'Hearst Gymnasium north pool', pos: P3(17, 10.6, -24), target: P3(-2, 9.5, 4) },
    { name: 'Hearst Gymnasium from the east', pos: P3(70, 5.6, -33), target: P3(49, 8, -10) },
  ],
  // trees the survey places on the pool decks, terraces and walls (the court and terrace trees that exist stay)
  clearTrees: [[0, -12, 20], [-28, -10, 5], [-20, 30, 10], [20, 30, 10], [0, 33, 5], [-47, -10, 4.5], [-47, 0, 4], [20, -20, 5], [-20, -20, 5]].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('hearst-gymnasium', F, 62, materials(ctx), (k) => { halls(k); ranges(k); wings(k); northPool(k); terrace(k); }, 30, 130);
    const k = new HallKit(F), s = new Solids(ctx, k);
    for (const uc of GY.u) {
      s.box(uc - GY.half, uc + GY.half, GY.n, GY.s, -0.5, GY.roof);
      for (const d of [-7.1, 7.1]) s.box(uc + d - 1.1, uc + d + 1.1, GY.s, GY.s + 1.2, 0, 15.6);
      s.box(uc - 2.2, uc + 2.2, GY.s, GY.s + 1.1, 0, 6.98); s.box(uc - 2.2, uc + 2.2, GY.s, GY.s + 1.1, 12.9, 13.5);
    }
    for (const e of [-1, 1] as Side[]) {
      const b = (a: number, c: number, v0: number, v1: number, y0: number, y1: number) => s.box(e < 0 ? -c : a, e < 0 ? -a : c, v0, v1, y0, y1);
      for (const v of [28, 6.7]) b(48.25, 49.4, v - 1.1, v + 1.1, -0.2, 15.6);
      b(48.25, 49.3, 15.2, 19.5, -0.2, 6.98);
      b(RNG.a, RNG.b, RNG.n, RNG.s, 0, 12.65); b(RNG.a, RNG.b, GY.n, RNG.n, 0, 9.8); b(10.8, 29.4, 6.7, 10, 0, 11.3);
      b(WING.in, WING.out, WING.n, GY.n, -0.5, 12.3); b(WING.edge, WING.in, WING.n, GY.n, 11.6, 12.3);
      for (const v of [2.8, -1.2, -7.3, -13.4, -19.5, -23.5]) s.post(e * WING.loggia, v, 0.32, MAIN, 11.6);
      b(BLK.a, BLK.b, BLK.n, BLK.s, -0.5, 12.4);
      // promenade round the court, the stands, boxes and plinths on the deck
      b(COURT.b, WING.in, WING.n, GY.n, 0, MAIN); b(COURT.a, COURT.b, WING.n, COURT.n, 0, MAIN); b(COURT.a, COURT.b, COURT.s, GY.n, 0, MAIN); b(17.6, BLK.a, -27.2, WING.n, 0, MAIN);
      b(COURT.a, COURT.b, COURT.n, COURT.s, 0, 3.75);
      b(COURT.b - 0.02, COURT.b + 0.3, COURT.n, COURT.s, MAIN, 8.1); b(COURT.a, COURT.b, COURT.s, COURT.s + 0.3, MAIN, 8.1); b(COURT.a, COURT.b, COURT.n - 0.3, COURT.n, MAIN, 8.1);
      b(22.9, 24.5, -20.9, GY.n, 0, 10.85); b(10.6, 22.9, 2.5, GY.n, MAIN, 10.85);
      const end = e < 0 ? -8.6 : -20.6;
      for (const [a, v, y] of [[21.9, 1.7, 9.35], [20.9, 0.9, 9.0], [19.9, 0.1, 8.65]]) { b(a, a + 1.05, end, v, MAIN, y); b(14, a + 1.05, v, v + 0.85, MAIN, y); }
      b(10.8, 13.8, -0.5, 2.5, MAIN, 10.9); b(6.75, 8.65, 1.3, 2.6, MAIN, 8.2);
      // pools of the south terrace
      b(8, RNG.b, RNG.s, 26, 0, 3.9); b(8, RNG.b, 32.8, 35.1, 0, 3.9); b(8, 10.7, 26, 32.8, 0, 3.9); b(29.5, RNG.b, 26, 32.8, 0, 3.9); b(10.7, 29.5, 26, 32.8, 0, 2.7);
      for (const d of [7.6, 32.6]) b(d - 0.95, d + 0.95, 31.8, 33.1, 0, 5.95);
    }
    // pool deck with the water below it
    s.box(-24.5, 24.5, -24.9, POOL.n, 0, MAIN); s.box(-24.5, 24.5, POOL.s, GY.n, 0, MAIN); s.box(-24.5, -POOL.a, POOL.n, POOL.s, 0, MAIN); s.box(POOL.a, 24.5, POOL.n, POOL.s, 0, MAIN); s.box(-POOL.a, POOL.a, POOL.n, POOL.s, 0, 5.9);
    s.box(-23.7, -21, -31, -27.2, 2, 10.9); s.box(-24.4, 24.4, -24.95, -24.85, MAIN, 9.4);
    // terrace: floor, parapets, piers
    s.box(-TER.w, TER.w, GY.s, TER.s, -1, FLOOR);
    for (const [a, b] of [[-TER.w, -44.9], [-35.6, -4], [4, 35.7], [45, TER.w]]) s.box(a, b, TER.s - 0.32, TER.s, -1.5, 4.45);
    for (const [a, b] of [[-43.7, -36.8], [36.9, 43.8]]) s.box(a, b, TER.s, TER.s + 0.45, -1.5, 4.45);
    s.box(-3.4, 3.4, TER.s - 0.1, TER.s + 1.6, 0, FLOOR); s.box(-2.6, 2.6, TER.s + 1.5, TER.s + 1.85, 0, 4.45);
    for (const [u] of PIERS_S) { s.box(u - 0.65, u + 0.65, TER.s - 0.75, TER.s + 0.55, -1.5, 4.55); s.post(u, TER.s - 0.1, 0.6, 4.5, 7.0); }
    s.box(-TER.w2, -48.25, 4, GY.s, -1, FLOOR); s.box(-TER.w, -WING.out, STAIR_TOP_S(), 4, -1, FLOOR); s.box(-TER.w4, -WING.out, -26.7, STAIR_TOP_N(), -1, FLOOR);
    s.box(-TER.w3, STAIR.u0, STAIR_TOP_N(), DOOR_V[0], -1, FLOOR); s.box(-TER.w3, STAIR.u0, DOOR_V[1], STAIR_TOP_S(), -1, FLOOR); s.box(-TER.w3, STAIR.u0, DOOR_V[0], DOOR_V[1], 2.95, FLOOR);
    s.box(-TER.w3 - 0.2, STAIR.u1, -13.1, -7.0, -1, PORTAL);
    for (const [a, b, U] of [[30.4, TER.s, TER.w], [4, 30.4, TER.w2], [-0.6, 4, TER.w], [-20.4, -0.6, TER.w3], [-26.7, -20.4, TER.w4]]) s.box(-U, -U + 0.4, a, b, 3.3, 4.45);
    s.box(STAIR.u0 - 0.35, STAIR.u0 - 0.05, STAIR_TOP_N(), STAIR_TOP_S(), FLOOR, 4.65);
    const rise = (FLOOR - PORTAL) / STAIR.n, tr = STAIR.run / STAIR.n;
    for (let i = 1; i <= STAIR.n; i++) for (const e of [-1, 1]) { const v0 = e < 0 ? -13.1 - i * tr : -7.0 + (i - 1) * tr; s.box(STAIR.u0, STAIR.u1, v0, v0 + tr, 0, PORTAL + i * rise); }
    for (let i = 0; i < 4; i++) s.box(-TER.w3 - 0.9 - (4 - i) * 0.4, -TER.w3, -13.6 - (3 - i) * 0.25, -6.2 + (3 - i) * 0.25, -0.5, PORTAL - (3 - i) * 0.17);
    for (const v of [-13.9, -5.95]) s.box(-TER.w3 - 1.75, -TER.w3 - 0.35, v - 0.7, v + 0.7, -0.5, 3.6);
    for (const v of [12.2, 25.9]) s.box(-TER.w2 - 0.75, -TER.w2 + 0.5, v - 0.65, v + 0.65, -0.5, 4.55);
    for (const v of [24.1, 10.4, -16.85]) s.box(TER.w - 0.95, TER.w + 0.35, v - 0.65, v + 0.65, 2, 6.9);
    s.box(TER.w - 0.35, TER.w, 24.4, TER.s, 2, 4.45);
    // light over the portal, the north pool and the pools of the south terrace
    for (const [u, h, v] of [[-WING.out - 0.3, 6.9, -22.4], [WING.out + 0.3, 6.9, -22.4]]) { const [x, z] = F.xz(u, v); ctx.addLamp(x, BASE + h, z, { intensity: 0.6 }); }
    for (const u of [-11, 11]) { const [x, z] = F.xz(u, 0.9); ctx.addLamp(x, BASE + 14.15, z, { intensity: 1 }); }
    return lod;
  },
};
export default gym;
