/**
 * Dwinelle Hall (1953, Weihe, Frick and Kruse; office block enlarged upwards in 1998): an office block round Ishi
 * Court, a classroom block facing Dwinelle Plaza, and the low auditorium between them, on three slightly different axes.
 *
 * Evidence
 * - Plan: OSM r18934 (courtyard w25215972 "Ishi Court", entrances, steps and plaza benches) against the aerial image.
 * - Heights and roof shapes: 0.5 m lidar surface (2021) in each part's own frame: office block eaves 22.3, ridge 25.0,
 *   flat east and south ranges 21.9, penthouses 27.7 and 28.1, stair tower 27.5; classroom wing eaves 22.9, ridge 27.0;
 *   auditorium 14.9 -> 16.7 -> 15.1; east arm and south block eaves 19.1 round flat wells at 21.8. The plaza steps up
 *   from 8.2 to a terrace at 8.7 and a landing at 9.5. All above 75.67 m.
 * - Windows: measured off "Dwinelle Hall from Sather Tower" (Commons, 2022) by solving the camera from roof corners:
 *   plaza front 11 bays at 3.69 m, sills and heads as in the rows below, three doors in the middle bays, a balcony at
 *   14.1; office block bays at 3.05 m, storeys of 3.0 m, cornice at 16.1 with two-storey gridded windows above it on the
 *   north and west fronts. Portal, steps and railings from ground photos (Flickr/Commons): the north "Ishi Court" door,
 *   the Campanile Way views, the plaza front, the terracotta courtyard walls, the Durham Studio Theater doors.
 * Approximate: the south (creek) front and the auditorium's west wall, seen in no clear photo, repeat the measured bays.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, centres, grid, hallMaterials, lettering, type HallOpening, type Row, type UV, type V3, type WallRef } from '../halls/kit';

const BASE = 75.67;
/** World-aligned frame at the middle of the building; the three parts are turned inside it. */
const F0 = new Frame(-244, 153, 0, BASE);
const PART = { N: [-16, -28, -17.4], M: [10, 17, -12.9], S: [20, 45, -9.8] } as const;
type Part = keyof typeof PART;
const inPart = (k: HallKit, p: Part, fn: () => void) => k.sub(PART[p][0], PART[p][1], PART[p][2], fn);
const atPart = (p: Part, u: number, h: number, v: number): [number, number, number] => {
  const [a, b, d] = PART[p], t = (d * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  return [F0.cx + a + u * c - v * s, BASE + h, F0.cz + b + u * s + v * c];
};

const WALL = 0xd9d2c4; // stucco of 1953
const UPPER = 0xcdc2b2; // the 1998 storeys
const MID = 0xb3a89c; // their court-side walls, taupe
const RED = 0xbd7359; // Ishi Court
const RED_DARK = 0x9c5642;
const TRIM = 0xe0dacd;
const SASH = 0xd4d6d2;
const FLAT = 0xa3a6a6;
const GRAVEL = 0xb9ab92;
const TILE = 0xbd7f66;
const CONC = 0xb4aea2;
const AGG = 0xb9ae9c;
const BRICK = 0xa66a56;
const PLAZA = 0x928e86; // washed aggregate of the plaza (Flickr 44901797154, "Dwinelle Hall (1954)--A Panorama")

// north (office) block
const N = { u0: -33.2, u1: 30.9, v0: -27.7, v1: 28.0, eave: 22.3, ridge: 25.0, cornice: 16.1, flat: 21.9, mu: 23.6, pv: -14.5, cu0: -20.4, cu1: 9.8, cv0: -15.0, cv1: 14.6 };
const P0 = 3.05; // bay
// classroom wing
const M = { u0: -1.1, u1: 15.9, v0: -23.3, v1: 22.1, eave: 22.9, ridge: 27.0 };
const BAY = 3.69;
const LAND = 9.5, TERR = 8.7, STEPS = 10;

const views: LandmarkView[] = [
  { name: 'Dwinelle from the plaza', pos: atPart('M', 58, 10.2, 2), target: atPart('M', 15, 16.5, -0.3) },
  { name: 'Dwinelle from Campanile Way', pos: atPart('N', -15, 3.4, -42), target: atPart('N', 16, 10.5, -24) },
  { name: 'Ishi Court', pos: atPart('N', 7, 4.5, 11), target: atPart('N', -18, 9, -12) },
];

// ---- rows of windows ------------------------------------------------------------------------------------------
const W = 1.5;
const OFFICE_LOW: Row[] = [
  { y0: 13.5, y1: 15.3, w: W, panes: [2, 2], sill: true },
  { y0: 10.55, y1: 12.45, w: W, panes: [2, 2], sill: true },
  { y0: 7.5, y1: 9.45, w: W, panes: [2, 2], sill: true },
  { y0: 4.45, y1: 6.4, w: W, panes: [2, 2], sill: true },
  { y0: 1.4, y1: 3.35, w: W, panes: [2, 2], sill: true },
];
const TALL: Row = { y0: 16.85, y1: 21.75, w: 2.0, panes: [2, 5], depth: 0.45 };
const ADD: Row[] = [{ y0: 19.4, y1: 21.15, w: W, panes: [2, 2], sill: true }, { y0: 16.75, y1: 18.1, w: W, panes: [2, 2] }];
const CLASS: Row[] = [
  { y0: 15.1, y1: 17.7, w: W, panes: [2, 4], sill: true },
  { y0: 10.6, y1: 13.3, w: W, panes: [2, 4], sill: true },
  { y0: 6.2, y1: 8.9, w: W, panes: [2, 4], sill: true },
  { y0: 1.8, y1: 4.5, w: W, panes: [2, 4], sill: true },
];

/** Keeps only the windows whose sill clears the ground along the wall. */
type Ground = (u: number, v: number) => number;
function above(k: HallKit, g: Ground, w: WallRef, ops: HallOpening[], clear = 0.45): HallOpening[] {
  return ops.filter((o) => {
    return [o.s0, o.s1].every((s) => [0.5, 2].every((d) => {
      const [x, z] = k.W(w.p0[0] + w.dir[0] * s - w.dir[1] * d, w.p0[1] + w.dir[1] * s + w.dir[0] * d);
      return o.y0 > g(x, z) + clear;
    }));
  });
}

function eave(k: HallKit, w: WallRef, len: number, y: number, out: number, color = TRIM, e0 = 1, e1 = 1): void {
  k.wbox('stone', w, -out * e0, len + out * e1, y - 0.42, y, 0, out, color, 'k');
  k.wbox('stone', w, -0.16 * e0, len + 0.16 * e1, y - 0.75, y - 0.42, 0, 0.16, color, 'k');
}

/** Office-block front: four plain storeys, cornice, two-storey gridded windows between piers. */
function officeFront(k: HallKit, g: Ground, w: WallRef, len: number, at: number[], extra: HallOpening[] = [], skip?: (o: HallOpening) => boolean): void {
  const low = above(k, g, w, grid(at, OFFICE_LOW)).filter((o) => !skip?.(o));
  k.wall(w, len, -1.2, N.cornice, [...low, ...extra], { color: WALL, depth: 0.3, frameColor: SASH, litFraction: 0.35, blinds: 0.45 });
  k.wall(w, len, N.cornice, N.eave - 0.3, grid(at, [TALL]), { color: UPPER, depth: 0.45, frameColor: SASH, blinds: 0.12, groundShade: 1 });
  k.ledge(w, -0.35, len + 0.35, 15.85, 16.3, 0.4, TRIM);
  k.ledge(w, -0.15, len + 0.15, 15.6, 15.85, 0.16, TRIM);
  k.ledge(w, -0.04, len + 0.04, 9.75, 9.95, 0.05, WALL);
  if (k.detail < 2) {
    // spandrel between the two storeys of each tall window, and slim piers between the bays
    for (const s of at) k.wbox('stone', w, s - 1.0, s + 1.0, 18.72, 18.95, -0.45, -0.34, SASH, 'k');
    for (let i = 0; i + 1 < at.length; i++) { const c = (at[i] + at[i + 1]) / 2; k.wbox('stone', w, c - 0.22, c + 0.22, 16.3, 21.9, 0, 0.1, UPPER, 'kb'); }
  }
  eave(k, w, len, N.eave, 0.65);
}

function northBlock(k: HallKit, g: Ground, ctx: LandmarkCtx): void {
  const base = (u: number, v: number) => { const [x, z] = k.W(u, v); return g(x, z); };
  // ---- fronts
  const wN: WallRef = { p0: [N.u1, N.v0], dir: DIR.N }, Ln = N.u1 - N.u0, door = N.u1 + 1.4;
  const atN = centres(20, door, P0);
  officeFront(k, g, wN, Ln, atN, [], (o) => Math.abs((o.s0 + o.s1) / 2 - door) < 2.2 && o.y1 < 9.6);
  const Lw = N.v1 - N.v0, wW: WallRef = { p0: [N.u0, N.v0], dir: DIR.W };
  officeFront(k, g, wW, Lw, centres(17, Lw / 2, P0));
  const wE: WallRef = { p0: [N.u1, N.pv], dir: DIR.E }, Le = N.pv - N.v0;
  officeFront(k, g, wE, Le, centres(3, Le / 2, P0));
  const wP: WallRef = { p0: [N.mu, N.pv], dir: DIR.S };
  officeFront(k, g, wP, N.u1 - N.mu, centres(2, 3.6, P0));
  const wS: WallRef = { p0: [N.u0, N.v1], dir: DIR.S };
  officeFront(k, g, wS, -20.6 - N.u0, centres(3, (-20.6 - N.u0) / 2, P0));

  // ---- portal of the north entrance: two piers, gridded glass over doors, balcony slab with its lattice railing
  {
    const s = door, floor = 3.5;
    k.wbox('stone', wN, s - 3.15, s - 1.55, 1.2, 9.3, 0, 0.5, WALL, 'kb');
    k.wbox('stone', wN, s + 1.55, s + 3.15, 1.2, 9.3, 0, 0.5, WALL, 'kb');
    k.wbox('stone', wN, s - 3.5, s + 3.5, 9.25, 9.95, 0, 0.55, WALL, 'k');
    for (const e of [-1, 1]) k.wbox('stone', wN, s + e * 2.35 - 0.88, s + e * 2.35 + 0.88, 8.9, 9.25, 0, 0.6, TRIM, 'k');
    k.panel('stone', wN, s - 1.55, s + 1.55, floor, 9.25, 0.02, 0x8f8a80);
    k.panel('glass', wN, s - 1.5, s + 1.5, floor + 0.05, 9.1, 0.06, 0xffffff);
    if (k.detail < 2) {
      for (let i = 0; i <= 4; i++) k.wbox('metal', wN, s - 1.5 + i * 0.75 - 0.035, s - 1.5 + i * 0.75 + 0.035, floor, 9.1, 0.06, 0.12, SASH, 'kb');
      for (const y of [floor, 6.05, 6.2, 7.15, 8.1, 9.05]) k.wbox('metal', wN, s - 1.5, s + 1.5, y, y + 0.08, 0.06, 0.12, SASH, 'k');
      k.wbox('metal', wN, s - 1.5, s + 1.5, floor, floor + 0.3, 0.06, 0.11, SASH, 'k');
    }
    const a = s - 13.7, b = s + 13.7;
    k.wbox('stone', wN, a, b, 9.95, 10.25, 0, 0.95, TRIM, 'k');
    k.wbox('stone', wN, s - 3.7, s + 3.7, 9.95, 10.32, 0, 1.45, TRIM, 'k');
    k.lattice(wN, a, s - 3.7, 10.25, 1.0, 0.85, SASH);
    k.lattice(wN, s + 3.7, b, 10.25, 1.0, 0.85, SASH);
    k.lattice(wN, s - 3.7, s + 3.7, 10.32, 1.0, 1.35, SASH);
    lettering(k, wN, s - 2.35, 5.45, 'DWINELLE', 0.2, 0x5d584f, 0.52);
    lettering(k, wN, s - 2.35, 5.15, 'HALL', 0.2, 0x5d584f, 0.52);
    lettering(k, wN, s + 2.35, 5.45, 'DWINELLE', 0.2, 0x5d584f, 0.52);
    lettering(k, wN, s + 2.35, 5.15, 'HALL', 0.2, 0x5d584f, 0.52);
    lettering(k, wN, s + 2.35, 4.95, 'ISHI COURT', 0.12, 0x5d584f, 0.52);
    // landing, steps, planter walls, rails
    const c = -1.4, z0 = N.v0 - 3.2;
    k.box('stone', c - 3.6, c + 3.6, 0.6, floor, z0, N.v0, CONC);
    const n = STEPS, low = 2.1, r = (floor - low) / n;
    for (let i = 1; i < n; i++) k.box('stone', c - 3.6 - i * 0.12, c + 3.6 + i * 0.12, 0.6, floor - i * r, z0 - i * 0.34, z0 - (i - 1) * 0.34 + 0.01, i % 2 ? 0xa9a398 : 0xb1aba0);
    for (const e of [-1, 1]) {
      k.box('stone', c + e * 3.6, c + e * 8.0, 0.3, 4.15, z0 + 0.4, N.v0, CONC);
      k.box('plant', c + e * 3.9, c + e * 7.7, 4.1, 4.5, z0 + 0.7, N.v0 - 0.1, 0x55733c);
      k.box('stone', c + e * 4.7, c + e * 6.2, 0.3, 2.9, z0 - 3.2, z0 + 0.4, CONC);
      if (k.detail < 2) rail(k, c + e * 2.4, z0 + 0.5, floor + 0.95, c + e * 2.4, z0 - 3.4, low + 0.95, 4);
    }
    // forecourt to Campanile Way: aggregate panels with brick bands, a stone bench, clipped juniper
    k.drape(base, c - 9, c + 8, N.v0 - 17, z0 - 2.8, 0.07, AGG, 1.5);
    k.drape(base, c - 9, c + 8, z0 - 2.8, z0 + 0.4, 0.07, AGG, 1.1);
    if (k.detail < 2) {
      for (let v = N.v0 - 16.8; v < z0 - 3; v += 2.6) k.drape(base, c - 9, c + 8, v, v + 0.3, 0.085, BRICK, 1.5);
      for (const u of [-9, -4.8, -0.6, 3.6, 7.7]) k.drape(base, c + u, c + u + 0.3, N.v0 - 17, z0 - 2.8, 0.09, BRICK, 1.5);
      const y = base(c - 7.6, z0 - 4.6);
      k.box('stone', c - 8.5, c - 6.7, y + 0.36, y + 0.5, z0 - 4.9, z0 - 4.35, 0xbdb8ad, '');
      for (const d of [-8.2, -7.2]) k.box('stone', c + d, c + d + 0.22, y - 0.2, y + 0.36, z0 - 4.8, z0 - 4.45, 0xb0aba0);
    }
  }

  // ---- court-side ranges (terracotta inside, white and taupe outside)
  const Lc = N.cv1 - N.cv0, Lu = N.cu1 - N.cu0;
  const court: [WallRef, number][] = [
    [{ p0: [N.cu0, N.cv1], dir: DIR.E }, Lc], [{ p0: [N.cu0, N.cv0], dir: DIR.S }, Lu],
    [{ p0: [N.cu1, N.cv0], dir: DIR.W }, Lc], [{ p0: [N.cu1, N.cv1], dir: DIR.N }, Lu],
  ];
  court.forEach(([w, len], i) => {
    const at = centres(9, len / 2, P0 * 1.02);
    const ops = grid(at, [...ADD, ...OFFICE_LOW.slice(0, 4)]);
    const mid = len / 2;
    const gate = i === 0 || i === 2;
    const use = gate ? ops.filter((o) => !(o.y1 < 7 && Math.abs((o.s0 + o.s1) / 2 - mid) < 1)) : ops;
    const extra: HallOpening[] = gate ? [{ s0: mid - 1.2, s1: mid + 1.2, y0: 2.85, y1: 5.6, panes: [4, 2], lit: true }] : [];
    k.wall(w, len, 1.2, N.flat, [...use, ...extra], { color: RED, depth: 0.28, frameColor: SASH, blinds: 0.3, groundShade: 0.94 });
    k.ledge(w, 0, len, 15.75, 16.25, 0.35, RED_DARK);
    k.ledge(w, 0, len, 3.3, 3.5, 0.06, RED_DARK);
    k.ledge(w, 0, len, 21.9, i < 2 ? 22.3 : 22.35, i < 2 ? 0.2 : 0.06, i < 2 ? TRIM : 0xc9c4b8);
  });

  // east range, street side: plain storeys, the taller stair window at its south end
  {
    const w: WallRef = { p0: [N.mu, 11.0], dir: DIR.E }, len = 11.0 - N.pv;
    const at = Array.from({ length: 7 }, (_, i) => 6.5 + i * 2.95);
    const stair: HallOpening = { s0: 1.05, s1: 3.0, y0: 6.6, y1: 21.3, panes: [2, 13], lit: true, depth: 0.2 };
    k.wall(w, len, -0.5, N.cornice, [...above(k, g, w, grid(at, OFFICE_LOW)), { ...stair, y1: N.cornice - 0.01 }], { color: WALL, depth: 0.3, frameColor: SASH, blinds: 0.4 });
    k.wall(w, len, N.cornice, 22.3, [...grid(at, ADD), { ...stair, y0: N.cornice + 0.01 }], { color: MID, depth: 0.3, frameColor: SASH, blinds: 0.2, groundShade: 1 });
    k.ledge(w, 4.2, len, 15.85, 16.25, 0.35, TRIM);
    k.ledge(w, 0, len, 22.1, 22.35, 0.12, 0xc9c4b8);
  }
  // south range over the parking court and the auditorium roof
  {
    const w: WallRef = { p0: [-20.6, 27.5], dir: DIR.S }, len = 12.8;
    k.wall(w, len, -0.5, 22.3, above(k, g, w, grid(centres(3, 6.4, P0), [...ADD, ...OFFICE_LOW])), { color: WALL, depth: 0.3, frameColor: SASH, blinds: 0.3 });
    k.ledge(w, 0, len, 15.85, 16.25, 0.3, TRIM);
    k.wall({ p0: [-7.8, 27.5], dir: DIR.E }, 4.9, 14, 22.3, [], { color: WALL, groundShade: 1 });
    const w2: WallRef = { p0: [-7.8, 22.6], dir: DIR.S };
    k.wall(w2, 17.6, 14, 22.3, grid(centres(5, 8.2, P0), ADD), { color: MID, depth: 0.3, frameColor: SASH, groundShade: 1 });
    k.wall({ p0: [N.mu, 27.5], dir: DIR.E }, 16.5, 18, 22.3, [], { color: MID, groundShade: 1 });
  }

  // ---- roofs
  const e = N.eave, r = N.ridge, o0 = N.u0 - 0.65, o1 = N.u1 + 0.65, n0 = N.v0 - 0.65, s1 = N.v1 + 0.65;
  const i0 = N.cu0 + 0.25, i1 = N.cv0 + 0.25, ru = (o0 + i0) / 2, rv = (n0 + i1) / 2, rr = rv - n0, rw = ru - o0;
  k.slope([[o0, e, n0], [o1, e, n0], [o1 - rr, r, rv], [ru, r, rv]], TILE);
  k.slope([[o1, e, n0], [o1, e, i1], [o1 - rr, r, rv]], TILE);
  k.slope([[o1, e, i1], [i0, e, i1], [ru, r, rv], [o1 - rr, r, rv]], TILE);
  k.slope([[i0, e, i1], [i0, e, s1], [ru, r, s1 - rw], [ru, r, rv]], TILE);
  k.slope([[o0, e, n0], [o0, e, s1], [ru, r, s1 - rw], [ru, r, rv]], TILE);
  k.slope([[o0, e, s1], [i0, e, s1], [ru, r, s1 - rw]], TILE);
  k.cap([ru, r, rv], [o1 - rr, r, rv], TILE); k.cap([ru, r, rv], [ru, r, s1 - rw], TILE);
  for (const [a, b] of [[[o1, e, n0], [o1 - rr, r, rv]], [[o1, e, i1], [o1 - rr, r, rv]], [[o0, e, n0], [ru, r, rv]], [[o0, e, s1], [ru, r, s1 - rw]], [[i0, e, s1], [ru, r, s1 - rw]]] as [V3, V3][]) k.cap(a, b, TILE);
  k.hpoly('roof', [[N.cu1, i1], [N.mu, i1], [N.mu, 27.5], [N.cu1, 27.5]], [], N.flat, FLAT);
  k.hpoly('roof', [[i0, N.cv1], [N.cu1, N.cv1], [N.cu1, 22.6], [i0, 22.6]], [], N.flat, FLAT);
  k.hpoly('roof', [[i0, 22.6], [-7.8, 22.6], [-7.8, 27.5], [i0, 27.5]], [], N.flat, FLAT);
  // roof plant: pipes along the east range, vents on the tile slopes
  if (k.detail < 2) {
    for (const u of [12.4, 13.0]) k.hcyl('metal', u, 22.5, -3, 22, 0.14, 0xc3c6c6, true, 6);
    for (const v of [-12, -5, 2]) k.box('metal', 17, 18, N.flat, 22.6, v, v + 1, 0xb9bcbc);
    for (const v of [-9, 0, 9, 18]) ventAt(k, i0 - 2.4, v, e + (2.4 / rw) * (r - e), true);
    for (const u of [5, 13, 21]) ventAt(k, u, i1 - 2.4, e + (2.4 / rr) * (r - e), false);
  }
  // penthouses, the vaulted plant room, the tiled stair tower
  k.box('stone', -10.6, -2.6, 21, 27.7, -21.6, -15.2, RED);
  k.box('stone', -10.8, -2.4, 27.7, 27.95, -21.8, -15.0, 0xc4c6c4);
  k.box('stone', -27.6, -20.6, 21, 28.0, 15.8, 22.9, RED);
  k.box('stone', -27.8, -20.4, 28.0, 28.25, 15.6, 23.1, 0xc4c6c4);
  {
    const v0 = 14.8, v1 = 27.3, u0 = -18.2, u1 = -10.4, seg = 8;
    k.box('stone', u0, u1, 21.9, 23.6, v0, v1, RED, 'bt');
    const arch: UV[] = Array.from({ length: seg + 1 }, (_, i) => [v0 + ((v1 - v0) * i) / seg, 23.6 + 1.15 * Math.sin((Math.PI * i) / seg)]);
    for (let i = 0; i < seg; i++) k.upPoly('roof', [[u0 - 0.2, arch[i][1], arch[i][0]], [u1 + 0.2, arch[i][1], arch[i][0]], [u1 + 0.2, arch[i + 1][1], arch[i + 1][0]], [u0 - 0.2, arch[i + 1][1], arch[i + 1][0]]], 0xa9afb1);
    for (const [u, f] of [[u0, false], [u1, true]] as [number, boolean][]) { const pts = arch.map(([v, y]) => [u, y, v] as V3); k.poly('stone', f ? pts.slice().reverse() : pts, RED); }
  }
  {
    const a = 10.0, b = 14.9, c = 21.4, d = 26.3, h = 25.9;
    k.box('stone', a, b, 15, h, c, d, WALL);
    k.panel('glass', { p0: [b, d], dir: DIR.E }, 1.9, 2.7, 23.6, 25.2, 0.03, 0xffffff);
    k.hipRoof(a - 0.45, b + 0.45, c - 0.45, d + 0.45, h, 0.58, TILE);
    k.box('stone', a - 0.3, b + 0.3, h - 0.25, h, c - 0.3, d + 0.3, TRIM);
  }

  // ---- east arm towards Sather Road
  {
    const A = { n: 11.6, e1: 50.1, s1: 25.5, e2: 45.1, s2: 30.0, w: 23.0 }, ev = 19.1, top = 21.75;
    const wn: WallRef = { p0: [A.e1, A.n], dir: DIR.N }, ln = A.e1 - N.mu;
    const opt = { color: WALL, depth: 0.32, frameColor: SASH, blinds: 0.35 };
    k.wall(wn, ln, 2, ev - 0.2, above(k, g, wn, grid(centres(7, ln / 2 + 0.2, BAY), CLASS)), opt);
    const we: WallRef = { p0: [A.e1, A.s1], dir: DIR.E }, le = A.s1 - A.n, mid = le / 2;
    k.wall(we, le, 2, ev - 0.2, [...grid([mid], CLASS.slice(0, 2)), { s0: mid - 0.95, s1: mid + 0.95, y0: 6.1, y1: 8.7, fill: 'door', doorColor: 0x4f4a42, depth: 0.4 }], opt);
    k.wall({ p0: [A.e2, A.s1], dir: DIR.S }, A.e1 - A.e2, 2, ev - 0.2, [{ s0: 1.8, s1: 3.6, y0: 6.6, y1: 9.1, panes: [2, 2], lit: true, depth: 0.4 }], opt);
    const w2: WallRef = { p0: [A.e2, A.s2], dir: DIR.E };
    k.wall(w2, A.s2 - A.s1, 2, ev - 0.2, above(k, g, w2, grid([2.2], CLASS.slice(0, 3))), opt);
    const ws: WallRef = { p0: [A.w, A.s2], dir: DIR.S }, ls = A.e2 - A.w;
    k.wall(ws, ls, 2, ev - 0.2, above(k, g, ws, grid(centres(5, ls / 2 + 0.6, BAY), CLASS)), opt);
    for (const [w, l, a, b] of [[wn, ln, 1, 0], [we, le, 1, 1], [w2, A.s2 - A.s1, 1, 0], [ws, ls, 0, 1]] as [WallRef, number, number, number][]) eave(k, w, l, ev, 0.6, TRIM, a, b);
    // balconet under the upper east window, corner strips
    k.wbox('stone', we, mid - 1.1, mid + 1.1, 14.4, 14.65, 0, 0.45, TRIM, 'k');
    k.lattice(we, mid - 1.05, mid + 1.05, 14.65, 0.8, 0.4, SASH, 0.5);
    for (const s of [1.1, le - 1.1]) k.panel('stone', we, s - 0.05, s + 0.05, 5, 18.2, 0.01, 0xb0a99b);
    const R = (top - ev) / 0.42, O = 0.6, n = A.n - O, e1 = A.e1 + O, s = A.s1 + O, e2 = A.e2 + O, q = A.s2 + O, x = A.w;
    k.slope([[x, ev, n], [e1, ev, n], [e1 - R, top, n + R], [x, top, n + R]], TILE);
    k.slope([[e1, ev, n], [e1, ev, s], [e1 - R, top, s - R], [e1 - R, top, n + R]], TILE);
    k.slope([[e2 - R, ev, s], [e1, ev, s], [e1 - R, top, s - R], [e2 - R, top, s - R]], TILE);
    k.slope([[e2, ev, s - 5], [e2, ev, q], [e2 - R, top, q - R], [e2 - R, top, s - R]], TILE);
    k.slope([[x, ev, q], [e2, ev, q], [e2 - R, top, q - R], [x, top, q - R]], TILE);
    k.hpoly('roof', [[x, n + R], [e2 - R, n + R], [e2 - R, q - R], [x, q - R]], [], top, FLAT);
    k.hpoly('roof', [[e2 - R, n + R], [e1 - R, n + R], [e1 - R, s - R], [e2 - R, s - R]], [], top, FLAT);
    k.cap([e1, ev, n], [e1 - R, top, n + R], TILE); k.cap([e1, ev, s], [e1 - R, top, s - R], TILE); k.cap([e2, ev, q], [e2 - R, top, q - R], TILE);
    if (k.detail < 2) for (const u of [32, 40]) ventAt(k, u, n + 3, ev + 3 * 0.42, false);
  }

  // ---- Ishi Court: brick paving, square planters round the trees that stand there
  {
    const a = N.cu0 + 0.1, b = N.cu1 - 0.1, c = N.cv0 + 0.1, d = N.cv1 - 0.1;
    k.drape(base, a, b, c, d, 0.09, 0x8f6a5b, 1.6);
    for (const [u, v] of courtTrees(ctx)) {
      const y = base(u, v), h = 1.7;
      k.box('stone', u - h, u + h, y - 0.3, y + 0.5, v - h, v + h, 0x80604f);
      k.box('plant', u - h + 0.15, u + h - 0.15, y + 0.45, y + 0.72, v - h + 0.15, v + h - 0.15, 0x5d8040);
    }
  }
}

/** Trees of the data that stand inside Ishi Court, in the north block's frame. */
function courtTrees(ctx: LandmarkCtx): UV[] {
  const out: UV[] = [], t = ctx.world.trees, [a, b, d] = PART.N, th = (d * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th);
  for (let i = 0; i < t.count; i++) {
    const dx = t.x[i] - F0.cx - a, dz = t.z[i] - F0.cz - b, u = dx * c + dz * s, v = -dx * s + dz * c;
    if (u < N.cu0 + 2.2 || u > N.cu1 - 2.2 || v < N.cv0 + 2.2 || v > N.cv1 - 2.2) continue;
    if (out.some(([p, q]) => Math.abs(p - u) < 3.5 && Math.abs(q - v) < 3.5)) continue;
    out.push([u, v]);
  }
  return out;
}

function ventAt(k: HallKit, u: number, v: number, y: number, alongV: boolean): void {
  k.hcyl('metal', u, y + 0.35, v, 1.1, 0.32, 0x8fa89a, alongV, 8);
  k.box('metal', u - 0.4, u + 0.4, y - 0.3, y + 0.2, v - 0.4, v + 0.4, 0x8fa89a);
}

/** Tubular hand rail with posts along a straight flight. */
function rail(k: HallKit, u0: number, v0: number, y0: number, u1: number, v1: number, y1: number, posts: number, color = 0xb9bdbd): void {
  const t = 0.035, dx = u1 - u0, dz = v1 - v0, L = Math.hypot(dx, dz) || 1, nx = (-dz / L) * t, nz = (dx / L) * t;
  for (const dy of [0, -0.4]) {
    const a: V3 = [u0, y0 + dy, v0], b: V3 = [u1, y1 + dy, v1];
    k.upPoly('metal', [[a[0] + nx, a[1] + t, a[2] + nz], [a[0] - nx, a[1] + t, a[2] - nz], [b[0] - nx, b[1] + t, b[2] - nz], [b[0] + nx, b[1] + t, b[2] + nz]], color);
    for (const e of [-1, 1]) k.poly('metal', e < 0 ? [[a[0] + nx, a[1] - t, a[2] + nz], [a[0] + nx, a[1] + t, a[2] + nz], [b[0] + nx, b[1] + t, b[2] + nz], [b[0] + nx, b[1] - t, b[2] + nz]] : [[b[0] - nx, b[1] - t, b[2] - nz], [b[0] - nx, b[1] + t, b[2] - nz], [a[0] - nx, a[1] + t, a[2] - nz], [a[0] - nx, a[1] - t, a[2] - nz]], color, 0.85);
  }
  for (let i = 0; i < posts; i++) { const f = posts > 1 ? i / (posts - 1) : 0; k.column('metal', u0 + dx * f, v0 + dz * f, y0 + (y1 - y0) * f - 1.05, y0 + (y1 - y0) * f, 0.03, 0.03, color, 6); }
}

function classroomWing(k: HallKit, g: Ground): void {
  const base = (u: number, v: number) => { const [x, z] = k.W(u, v); return g(x, z); };
  const L = M.v1 - M.v0, w: WallRef = { p0: [M.u1, M.v1], dir: DIR.E }, mid = M.v1 + 0.3, at = centres(11, mid, BAY);
  const doors: HallOpening[] = [4, 5, 6].map((i) => ({ s0: at[i] - 1.0, s1: at[i] + 1.0, y0: LAND, y1: 13.3, fill: 'none', depth: 1.1 }));
  k.wall(w, L, 5, M.eave - 0.3, [
    ...grid(at, [{ y0: 19.45, y1: 21.55, w: W, panes: [2, 3], sill: true }, { y0: 15.2, y1: 17.65, w: W, panes: [2, 4], sill: true }]),
    ...grid(at, [{ y0: 10.7, y1: 13.3, w: W, panes: [2, 4], sill: true, skip: (i) => i >= 4 && i <= 6 }]), ...doors,
  ], { color: WALL, depth: 0.34, frameColor: SASH, blinds: 0.6, litFraction: 0.6 });
  for (const i of [4, 5, 6]) {
    // glazed doors and transom at the back of each opening, bronze-dark frames
    k.panel('glass', w, at[i] - 0.95, at[i] + 0.95, LAND, 13.2, -1.05, 0xffffff);
    if (k.detail < 2) {
      for (const s of [-0.97, 0, 0.97]) k.wbox('metal', w, at[i] + s - 0.05, at[i] + s + 0.05, LAND, 13.2, -1.05, -0.95, SASH, 'kb');
      for (const y of [11.75, 13.1]) k.wbox('metal', w, at[i] - 0.97, at[i] + 0.97, y, y + 0.12, -1.05, -0.95, SASH, 'k');
    }
  }
  for (const s of [at[4] - 1.95, at[6] + 1.95]) lettering(k, w, s, 11.4, 'DWINELLE HALL', 0.15, 0x57524a, 0.02);
  // balcony over the doors with its crossed railing, string course under the eaves
  k.wbox('stone', w, mid - 16.3, mid + 16.3, 14.0, 14.35, 0, 1.15, TRIM, 'k');
  k.wbox('stone', w, mid - 16.3, mid + 16.3, 13.8, 14.0, 0, 0.6, TRIM, 'k');
  k.lattice(w, mid - 16.2, mid + 16.2, 14.35, 1.05, 1.05, 0xc6cac8, 1.2);
  k.ledge(w, 0, L, 21.95, 22.05, 0.05, WALL);
  const wn: WallRef = { p0: [M.u1, M.v0], dir: DIR.N }, ww: WallRef = { p0: [M.u0, M.v0], dir: DIR.W }, ws: WallRef = { p0: [M.u0, M.v1], dir: DIR.S }, D = M.u1 - M.u0;
  k.wall(wn, D, 17, M.eave - 0.3, [], { color: WALL, groundShade: 1 });
  k.wall(ws, D, 17, M.eave - 0.3, [], { color: WALL, groundShade: 1 });
  k.wall(ww, L, 14, M.eave - 0.3, grid(centres(11, L / 2, BAY), [{ y0: 19.45, y1: 21.55, w: W, panes: [2, 3], sill: true }]), { color: WALL, depth: 0.34, frameColor: SASH, blinds: 0.4, groundShade: 1 });
  for (const [x, l] of [[w, L], [wn, D], [ww, L], [ws, D]] as [WallRef, number][]) eave(k, x, l, M.eave, 0.65);
  const o = 0.65, sl = (M.ridge - M.eave) / (D / 2 + o);
  k.hipRoof(M.u0 - o, M.u1 + o, M.v0 - o, M.v1 + o, M.eave, sl, TILE);
  k.cap([(M.u0 + M.u1) / 2, M.ridge, M.v0 + D / 2], [(M.u0 + M.u1) / 2, M.ridge, M.v1 - D / 2], TILE);
  for (const v of [-11.3, 10.2]) k.box('copper', 2.3, 5.2, 24, 25.95, v - 2.2, v + 2.2, 0x8fae9c);

  // ---- auditorium: tiled strip along the west eave, gravel roof, theatre doors on the west side
  {
    const a = { u0: -20.3, v0: -21.6, v1: 18.6 }, w2: WallRef = { p0: [a.u0, a.v0], dir: DIR.W }, l2 = a.v1 - a.v0;
    const dm = 1.2 - a.v0, dc = [dm - 2.15, dm, dm + 2.15], fl = 2.4;
    const hi = centres(9, l2 / 2, 4.2).filter((s) => Math.abs(s - dm) > 4);
    k.wall(w2, l2, 0, 14.7, [
      ...dc.map((s) => ({ s0: s - 0.8, s1: s + 0.8, y0: fl, y1: 5.3, fill: 'none' as const, depth: 0.8 })),
      ...grid(dc, [{ y0: 7.0, y1: 9.1, w: 1.5, panes: [2, 2], sill: true }]),
      ...grid(hi, [{ y0: 7.0, y1: 9.1, w: 1.5, panes: [2, 2], sill: true }]),
      { s0: dm + 6.2, s1: dm + 9.0, y0: 2.2, y1: 4.2, fill: 'none', depth: 0.15 },
    ], { color: WALL, depth: 0.32, frameColor: SASH, blinds: 0.3 });
    for (const s of dc) {
      k.panel('glass', w2, s - 0.75, s + 0.75, fl, 5.2, -0.75, 0xffffff);
      if (k.detail < 2) for (const d of [-0.75, 0.75]) k.wbox('metal', w2, s + d - 0.06, s + d + 0.06, fl, 5.2, -0.75, -0.65, SASH, 'kb');
    }
    if (k.detail < 2) for (let i = 0; i < 4; i++) k.wbox('stone', w2, dm - 3.1, dm + 3.1, 5.5 + i * 0.11, 5.55 + i * 0.11, 0, 0.05, TRIM, 'k');
    lettering(k, w2, dm, 6.12, 'DURHAM STUDIO THEATER', 0.32, 0x3c3a36, 0.04);
    for (let i = 0; i < 4; i++) k.box('stone', a.u0 - 2.4 - i * 0.36, a.u0, 0.6, fl - i * 0.17, 1.2 - 4.2 - i * 0.36, 1.2 + 4.2 + i * 0.36, i % 2 ? 0xa9a398 : CONC);
    eave(k, w2, l2, 14.9, 0.6);
    const x0 = a.u0 - 0.6, x1 = -15.4, x2 = M.u0 + 0.1, v0 = -27.4;
    k.slope([[x0, 14.9, a.v0 - 5.5], [x0, 14.9, a.v1 + 0.2], [x1, 16.7, a.v1 + 0.2], [x1, 16.7, a.v0 - 5.5]], TILE);
    k.upPoly('roof', [[x1, 16.7, v0], [x2, 15.05, v0], [x2, 15.05, a.v1 + 0.8], [x1, 16.7, a.v1 + 0.2]], GRAVEL);
    k.wall({ p0: [a.u0, a.v1], dir: DIR.S }, 19, 0, 15, [], { color: WALL });
  }

  // ---- Dwinelle Plaza: landing and steps, terrace, steps, the brick-banded plaza with its benches
  {
    const c = -0.3;
    k.box('paving', M.u1 - 0.1, 21.2, 6, LAND, c - 7.4, c + 7.4, AGG);
    const r = (LAND - TERR) / 5;
    for (let i = 1; i < 5; i++) k.box('stone', 21.1 + (i - 1) * 0.36, 21.1 + i * 0.36, 6, LAND - i * r, c - 7.4 - i * 0.2, c + 7.4 + i * 0.2, i % 2 ? 0xa9a398 : 0xb4aea3);
    k.box('paving', M.u1 - 0.1, FLIGHT.u, 6, TERR, c - FLIGHT.v, c + FLIGHT.v, PLAZA);
    bands(k, () => TERR, 21.6, 32.4, c - 13, c + 13);
    for (const e of [-1, 1]) {
      // the white walls that sweep out to the ends of the flight, with a ledge to sit on and evergreens behind
      const n = k.detail === 2 ? 2 : 10, top = TERR + 0.9;
      const side = (m: UV, q: UV, y0: number, y1: number, color: number) => k.poly('stone', e < 0 ? [[m[0], y0, m[1]], [m[0], y1, m[1]], [q[0], y1, q[1]], [q[0], y0, q[1]]] : [[q[0], y0, q[1]], [q[0], y1, q[1]], [m[0], y1, m[1]], [m[0], y0, m[1]]], color);
      for (let i = 0; i < n; i++) {
        const at = (d: number) => [sweep(i / n, c, e, d), sweep((i + 1) / n, c, e, d)] as const;
        const [a, b] = at(0), [f, d] = at(0.45), [q, r2] = at(2.6);
        k.upPoly('stone', [a, b, d, f].map(([u, v]) => [u, top, v] as V3), 0xd6d1c6);
        side(a, b, TERR, top, 0xcfc9bd);
        k.upPoly('plant', [f, d, r2, q].map(([u, v]) => [u, TERR + 0.7, v] as V3), 0x5b5238);
        side(r2, q, 6, TERR + 0.7, 0xb9b3a7);
        if (k.detail < 2) { const [s0, s1] = at(-0.42); k.upPoly('stone', [s0, s1, b, a].map(([u, v]) => [u, TERR + 0.45, v] as V3), 0xc4beb2); side(s0, s1, TERR, TERR + 0.45, 0xa8a297); }
        if (i) { const [u, v] = sweep((i + 0.5) / n, c, e, 1.5); k.bush(u, v, TERR + 1.05, 0.85 + 0.2 * ((i * 7) % 3), i % 2 ? 0x4f6a3a : 0x5c7442, 0.75); }
      }
      const z0 = c + e * FLIGHT.v;
      k.box('stone', FLIGHT.u - 0.5, FLIGHT.u + 0.1, 6, top, Math.min(z0, z0 + e * 2.7), Math.max(z0, z0 + e * 2.7), 0xcfc9bd);
      if (k.detail < 2) rail(k, 18.4, c + e * 7.5, LAND + 0.95, 23.2, c + e * 7.9, TERR + 0.95, 3);
    }
    // the wide flight: pale worn nosings over dark risers, two pairs of white hand rails
    const low = base(35, c) + 0.05, q = (TERR - low) / FLIGHT.n;
    for (let i = 0; i < FLIGHT.n; i++) {
      const u = FLIGHT.u + i * FLIGHT.tread, y = TERR - i * q;
      if (i) k.box('stone', u - FLIGHT.tread, u, 6, y, c - FLIGHT.v, c + FLIGHT.v, 0xa8a297);
      if (k.detail === 2) continue;
      k.upPoly('stone', [[u - 0.1, y + 0.006, c - FLIGHT.v], [u, y + 0.006, c - FLIGHT.v], [u, y + 0.006, c + FLIGHT.v], [u - 0.1, y + 0.006, c + FLIGHT.v]], 0xcac4b8);
      k.quad('stone', [u + 0.006, y - q - 0.02, c + FLIGHT.v], [u + 0.006, y - q - 0.02, c - FLIGHT.v], [u + 0.006, y - 0.035, c - FLIGHT.v], [u + 0.006, y - 0.035, c + FLIGHT.v], 0x6f6a61);
    }
    if (k.detail < 2) for (const v of RAILS) for (const d of [-0.22, 0.22]) rail(k, FLIGHT.u - 0.4, v + d, TERR + 0.9, FLIGHT.u + 2.0, v + d, low + 0.9, 2, 0xe9e9e6);
    const foot = FLIGHT.u + (FLIGHT.n - 1) * FLIGHT.tread - 0.1;
    k.drape(base, foot, 69, c - 13.2, c + 13.2, 0.07, PLAZA, 2.2);
    bands(k, (u, v) => base(u, v) + 0.085, 37.1, 69, c - 13.2, c + 13.2);
    for (const [u, v, s] of BENCHES) {
      const y = base(u, v), h = 2.1;
      k.box('stone', u - h, u + h, y - 0.4, y + 0.42, v - h, v + h, 0xb0aa9e);
      k.box('plant', u - h + 0.2, u + h - 0.2, y + 0.3, y + 0.46, v - h + 0.2, v + h - 0.2, 0x8a6c47); // leaves and bark round the trunk
      if (k.detail === 2) continue;
      // long slatted benches along the plaza side and the far side
      for (const e of [s, -s]) {
        const z = v + e * (h + 0.32);
        for (let i = 0; i < 3; i++) k.box('wood', u - h, u + h, y + 0.42, y + 0.47, z - 0.22 + i * 0.16, z - 0.09 + i * 0.16, 0x9b9488, '');
        for (let i = 0; i < 2; i++) k.box('wood', u - h, u + h, y + 0.62 + i * 0.17, y + 0.75 + i * 0.17, v + e * (h - 0.02) - 0.03, v + e * (h - 0.02) + 0.03, 0x9b9488);
        for (const d of [-1.6, 0, 1.6]) k.box('stone', u + d - 0.12, u + d + 0.12, y - 0.2, y + 0.42, z - 0.2, z + 0.2, 0x8e887d);
      }
    }
  }
}

/** Wide flight from the terrace to the plaza: lidar, and steps counted on Flickr 44901797154 (half width, how far it runs, going, risers). */
const FLIGHT = { u: 32.6, v: 15.2, tread: 0.4, n: 5 };
/** Middle of the pairs of hand rails on it (lidar). */
const RAILS = [-7.3, 5.4];
/** Face of the curved wall at end `e` of the terrace, t = 0 by the building .. 1 at the flight, `d` behind it (lidar). */
const sweep = (t: number, c: number, e: number, d: number): UV => [18.6 + t * 13.9, c + e * (13.4 + 1.8 * (1 - (1 - t) ** 2) + d)];

/** Square planters with benches on the plaza (OSM w1037046411-18), in the M frame, and which way the walk lies. */
const BENCHES: [number, number, number][] = [
  [45.5, 5.5, -1], [56.1, 10.0, -1], [62.4, 10.4, -1], [68.0, 10.5, -1], [45.4, -7.1, 1], [55.8, -11.3, 1], [62.2, -11.7, 1], [68.0, -11.9, 1],
];

/** Brick bands in a 2.4 m grid over a paved rectangle. */
function bands(k: HallKit, y: (u: number, v: number) => number, u0: number, u1: number, v0: number, v1: number): void {
  if (k.detail === 2) return;
  const G = 2.4, h = 0.16, c = (v0 + v1) / 2;
  const strip = (a: UV, b: UV, p: UV, q: UV) => k.upPoly('paving', [[...yv(a)], [...yv(b)], [...yv(p)], [...yv(q)]] as V3[], BRICK);
  const yv = ([u, v]: UV): V3 => [u, y(u, v) + 0.012, v];
  for (let v = c - G * Math.floor((c - v0) / G); v <= v1; v += G) for (let u = u0; u < u1; u += G) { const e = Math.min(u1, u + G); strip([u, v - h], [e, v - h], [e, v + h], [u, v + h]); }
  for (let u = u0 + G / 2; u <= u1; u += G) for (let v = v0; v < v1 - 0.1; v += G) { const e = Math.min(v1, v + G); strip([u - h, v], [u + h, v], [u + h, e], [u - h, e]); }
}

function southBlock(k: HallKit, g: Ground): void {
  const S = { u0: -33.3, u1: 32.8, v0: -4.2, v1: 9.8, a0: -28.7, a1: 28.2, n: -9.0 }, ev = 19.1, top = 21.9;
  const opt = { color: WALL, depth: 0.32, frameColor: SASH, blinds: 0.4 };
  const wS: WallRef = { p0: [S.u0, S.v1], dir: DIR.S }, l = S.u1 - S.u0;
  k.wall(wS, l, -0.8, ev - 0.2, above(k, g, wS, grid(centres(17, l / 2, BAY), CLASS)), opt);
  const ends: [WallRef, number, boolean][] = [[{ p0: [S.u1, S.v1], dir: DIR.E }, S.v1 - S.v0, true], [{ p0: [S.u0, S.v0], dir: DIR.W }, S.v1 - S.v0, false]];
  for (const [w, len, east] of ends) {
    const mid = len / 2;
    const ops: HallOpening[] = above(k, g, w, grid([mid], CLASS.slice(0, east ? 2 : 4)));
    if (east) ops.push({ s0: mid - 0.95, s1: mid + 0.95, y0: 5.75, y1: 8.4, fill: 'door', doorColor: 0x4f4a42, depth: 0.4 });
    k.wall(w, len, -0.8, ev - 0.2, ops, opt);
    k.wbox('stone', w, mid - 1.1, mid + 1.1, 14.4, 14.65, 0, 0.45, TRIM, 'k');
    k.lattice(w, mid - 1.05, mid + 1.05, 14.65, 0.8, 0.4, SASH, 0.5);
    eave(k, w, len, ev, 0.6);
  }
  // returns and recessed corners
  const r1: WallRef = { p0: [S.a1, S.v0], dir: DIR.E }, r2: WallRef = { p0: [S.a0, S.n], dir: DIR.W }, rl = S.v0 - S.n;
  k.wall(r1, rl, -0.8, ev - 0.2, [...grid([rl / 2], CLASS.slice(0, 2)), { s0: rl / 2 - 0.9, s1: rl / 2 + 0.9, y0: 6.9, y1: 9.4, panes: [2, 2], lit: true, depth: 0.4 }], opt);
  k.wall(r2, rl, -0.8, ev - 0.2, above(k, g, r2, grid([rl / 2], CLASS)), opt);
  k.wall({ p0: [S.u1, S.v0], dir: DIR.N }, S.u1 - S.a1, -0.8, ev - 0.2, [], opt);
  k.wall({ p0: [S.a0, S.v0], dir: DIR.N }, S.a0 - S.u0, -0.8, ev - 0.2, [], opt);
  const wN: WallRef = { p0: [S.a1, S.n], dir: DIR.N }, ln = S.a1 - S.a0;
  // only the ends of the north side show beside the classroom wing
  k.wall(wN, ln, 4, ev - 0.2, grid([3.4, 7.1, 10.8, 14.5], CLASS.slice(0, 2)), opt);
  eave(k, r1, rl, ev, 0.6); eave(k, r2, rl, ev, 0.6); eave(k, wN, ln, ev, 0.6);
  const O = 0.6, R = (top - ev) / 0.42, a = { u0: S.u0 - O, u1: S.u1 + O, v0: S.v0 - O, v1: S.v1 + O }, b = { u0: S.a0 - O, u1: S.a1 + O, v0: S.n - O };
  k.slope([[a.u0, ev, a.v1], [a.u1, ev, a.v1], [a.u1 - R, top, a.v1 - R], [a.u0 + R, top, a.v1 - R]], TILE);
  const t0 = a.v0 + R;
  k.slope([[a.u1, ev, a.v0], [a.u1, ev, a.v1], [a.u1 - R, top, a.v1 - R], [a.u1 - R, top, t0]], TILE);
  k.slope([[a.u0, ev, a.v0], [a.u0, ev, a.v1], [a.u0 + R, top, a.v1 - R], [a.u0 + R, top, t0]], TILE);
  k.slope([[b.u1 - R, ev, a.v0], [a.u1, ev, a.v0], [a.u1 - R, top, t0], [b.u1 - R, top, t0]], TILE);
  k.slope([[a.u0, ev, a.v0], [b.u0 + R, ev, a.v0], [b.u0 + R, top, t0], [a.u0 + R, top, t0]], TILE);
  k.slope([[b.u0, ev, b.v0], [b.u1, ev, b.v0], [b.u1 - R, top, b.v0 + R], [b.u0 + R, top, b.v0 + R]], TILE);
  k.slope([[b.u1, ev, b.v0], [b.u1, ev, a.v0 + 2], [b.u1 - R, top, a.v0 + 2], [b.u1 - R, top, b.v0 + R]], TILE);
  k.slope([[b.u0, ev, b.v0], [b.u0, ev, a.v0 + 2], [b.u0 + R, top, a.v0 + 2], [b.u0 + R, top, b.v0 + R]], TILE);
  k.hpoly('roof', [[b.u0 + R, b.v0 + R], [b.u1 - R, b.v0 + R], [b.u1 - R, a.v1 - R], [b.u0 + R, a.v1 - R]], [], top, FLAT);
  for (const [p, q] of [[a.u0 + R, b.u0 + R], [b.u1 - R, a.u1 - R]]) k.hpoly('roof', [[p, t0], [q, t0], [q, a.v1 - R], [p, a.v1 - R]], [], top, FLAT);
  for (const e of [-1, 1]) {
    const u = e < 0 ? a.u0 : a.u1, ub = e < 0 ? b.u0 : b.u1;
    k.cap([u, ev, a.v1], [u - e * R, top, a.v1 - R], TILE); k.cap([u, ev, a.v0], [u - e * R, top, t0], TILE); k.cap([ub, ev, b.v0], [ub - e * R, top, b.v0 + R], TILE);
  }
  // air handlers in the well, dish aerials (tower photo)
  if (k.detail < 2) {
    for (const [u, w, h] of [[-18, 3, 1.5], [-12, 2.2, 1.1], [-6.5, 3.4, 1.7], [0, 2, 1], [12, 2.4, 1.2]]) k.box('metal', u - w / 2, u + w / 2, top, top + h, -1.1, 1.3, 0xaeb0ae);
    k.box('metal', -22.8, -20.6, top, top + 0.5, -1, 1, 0x9fa2a0);
    k.column('metal', -21.7, 0, top, top + 7.5, 0.35, 0.12, 0xb9bcbc, 4);
    for (const u of [6, 19]) { k.column('metal', u, 1.5, top, top + 1.6, 0.06, 0.06, 0x8c9092, 5); const d = new THREE.SphereGeometry(1.1, 10, 4, 0, Math.PI * 2, 0, 0.75); k.geom('metal', d, new THREE.Matrix4().makeRotationX(2.2).setPosition(u, top + 1.3, 0.8), 0xc9cbca); d.dispose(); }
  }
}

const dwinelle: Landmark = {
  id: 'dwinelle-hall',
  name: 'Dwinelle Hall',
  replaces: ['Dwinelle Hall'],
  views,
  build(ctx: LandmarkCtx) {
    const ground: Ground = (x, z) => ctx.heightAt(x, z) - BASE;
    const make = (k: HallKit) => {
      inPart(k, 'N', () => northBlock(k, ground, ctx));
      inPart(k, 'M', () => classroomWing(k, ground));
      inPart(k, 'S', () => southBlock(k, ground));
    };
    const lod = buildLevels('dwinelle-hall', F0, 75, hallMaterials(ctx, { bearing: (12.9 * Math.PI) / 180, slab: 400, pebbles: true }), make);

    // ---- collision
    const k = new HallKit(F0), s = new Solids(ctx, k), wk = new HallKit(F0, 1);
    inPart(k, 'N', () => {
      const t = N.eave - 0.1;
      s.prism([[N.u0, N.v0], [N.u0, N.v1], [N.cu0, N.v1], [N.cu0, N.cv0], [N.u1, N.cv0], [N.u1, N.v0]], -2, t);
      s.prism([[N.cu1, N.cv0], [N.cu1, 22.6], [N.mu, 22.6], [N.mu, N.cv0]], -2, N.flat);
      s.prism([[N.cu0, N.cv1], [N.cu0, 27.5], [-7.8, 27.5], [-7.8, 22.6], [N.cu1, 22.6], [N.cu1, N.cv1]], -2, N.flat);
      s.prism([[N.cu1, 22.6], [N.cu1, 27.5], [N.mu, 27.5], [N.mu, 22.6]], -2, N.flat);
      s.prism([[N.mu, 11.6], [N.mu, 30], [45.1, 30], [45.1, 25.5], [50.1, 25.5], [50.1, 11.6]], -2, 19.0);
      s.box(29.8 - 6, 44, 17.3, 24.2, 19, 21.75);
      s.box(-10.6, -2.6, -21.6, -15.2, 20, 27.95); s.box(-27.6, -20.6, 15.8, 22.9, 20, 28.25); s.box(-18.2, -10.4, 14.8, 27.3, 21, 24.6); s.box(10, 14.9, 21.4, 26.3, 20, 26.6);
      // north steps
      const c = -1.4, z0 = N.v0 - 3.2;
      s.box(c - 3.6, c + 3.6, z0, N.v0, 0, 3.5);
      for (let i = 1; i < STEPS; i++) s.box(c - 3.6 - i * 0.12, c + 3.6 + i * 0.12, z0 - i * 0.34, z0 - (i - 1) * 0.34, 0, 3.5 - i * 0.14);
      for (const e of [-1, 1]) { s.box(c + e * 3.6, c + e * 8, z0 + 0.4, N.v0, 0, 4.2); s.box(c + e * 4.7, c + e * 6.2, z0 - 3.2, z0 + 0.4, 0, 2.9); }
      for (const [u, v] of courtTrees(ctx)) { const [x, z] = k.W(u, v), y = ground(x, z); s.box(u - 1.7, u + 1.7, v - 1.7, v + 1.7, y - 0.3, y + 0.5); }
    });
    inPart(k, 'M', () => {
      s.prism([[M.u0, M.v0], [M.u0, M.v1], [M.u1, M.v1], [M.u1, M.v0]], 0, M.eave - 0.1);
      s.prism([[-20.3, -21.6], [-20.3, 18.6], [M.u0, 18.6], [M.u0, -27], [-15, -27]], -2, 14.9);
      const c = -0.3;
      s.box(M.u1, 21.2, c - 7.4, c + 7.4, 5, LAND);
      for (let i = 1; i < 5; i++) s.box(21.1 + (i - 1) * 0.36, 21.1 + i * 0.36, c - 7.8, c + 7.8, 5, LAND - i * 0.16);
      s.box(M.u1, FLIGHT.u, c - FLIGHT.v, c + FLIGHT.v, 5, TERR);
      const [x, z] = k.W(35, c), low = ground(x, z) + 0.05;
      for (let i = 1; i < FLIGHT.n; i++) s.box(FLIGHT.u + (i - 1) * FLIGHT.tread, FLIGHT.u + i * FLIGHT.tread, c - FLIGHT.v, c + FLIGHT.v, 5, TERR - (i * (TERR - low)) / FLIGHT.n);
      for (const e of [-1, 1]) for (let i = 0; i < 5; i++) s.prism([sweep(i / 5, c, e, 0), sweep((i + 1) / 5, c, e, 0), sweep((i + 1) / 5, c, e, 2.6), sweep(i / 5, c, e, 2.6)], 5, TERR + 0.9);
      for (const [u, v] of BENCHES) { const [bx, bz] = k.W(u, v), y = ground(bx, bz); s.box(u - 2.1, u + 2.1, v - 2.6, v + 2.6, y - 0.4, y + 0.45); }
      for (let i = 0; i < 4; i++) s.box(-22.7 - i * 0.36, -20.3, 1.2 - 4.2 - i * 0.36, 1.2 + 4.2 + i * 0.36, 0, 2.4 - i * 0.17);
    });
    inPart(k, 'S', () => {
      s.prism([[-33.3, -4.2], [-33.3, 9.8], [32.8, 9.8], [32.8, -4.2], [28.2, -4.2], [28.2, -9], [-28.7, -9], [-28.7, -4.2]], -2, 19.0);
      s.box(-22, 21.5, -2.5, 3.1, 19, 21.9);
    });
    // pitched roofs to stand on
    inPart(wk, 'N', () => {
      const e = N.eave, r = N.ridge, o0 = N.u0 - 0.65, o1 = N.u1 + 0.65, n0 = N.v0 - 0.65, s1 = N.v1 + 0.65, i0 = N.cu0 + 0.25, i1 = N.cv0 + 0.25, ru = (o0 + i0) / 2, rv = (n0 + i1) / 2, rr = rv - n0, rw = ru - o0;
      wk.slope([[o0, e, n0], [o1, e, n0], [o1 - rr, r, rv], [ru, r, rv]], 0); wk.slope([[o1, e, n0], [o1, e, i1], [o1 - rr, r, rv]], 0);
      wk.slope([[o1, e, i1], [i0, e, i1], [ru, r, rv], [o1 - rr, r, rv]], 0); wk.slope([[i0, e, i1], [i0, e, s1], [ru, r, s1 - rw], [ru, r, rv]], 0);
      wk.slope([[o0, e, n0], [o0, e, s1], [ru, r, s1 - rw], [ru, r, rv]], 0); wk.slope([[o0, e, s1], [i0, e, s1], [ru, r, s1 - rw]], 0);
      wk.hipRoof(23, 50.7, 11, 30.6, 19.1, 0.42, 0, { ridgeY: 21.75 });
    });
    inPart(wk, 'M', () => {
      wk.hipRoof(M.u0 - 0.65, M.u1 + 0.65, M.v0 - 0.65, M.v1 + 0.65, M.eave, (M.ridge - M.eave) / ((M.u1 - M.u0) / 2 + 0.65), 0);
      wk.upPoly('tile', [[-20.9, 14.9, -27], [-15.4, 16.7, -27], [-15.4, 16.7, 18.8], [-20.9, 14.9, 18.8]], 0);
      wk.upPoly('tile', [[-15.4, 16.7, -27.4], [-1, 15.05, -27.4], [-1, 15.05, 19.4], [-15.4, 16.7, 18.8]], 0);
    });
    inPart(wk, 'S', () => { wk.hipRoof(-33.9, 33.4, -4.8, 10.4, 19.1, 0.42, 0, { ridgeY: 21.9 }); wk.hipRoof(-29.3, 28.8, -9.6, 10.4, 19.1, 0.42, 0, { ridgeY: 21.9 }); });
    s.walk(wk, 'dwinelle-roofs');
    return lod;
  },
};

export default dwinelle;
