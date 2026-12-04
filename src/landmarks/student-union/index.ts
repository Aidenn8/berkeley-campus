/**
 * Martin Luther King Jr. Student Union, between Upper and Lower Sproul, as it has stood since 2015.
 *
 * Facts
 * - Opened 1961, by Vernon DeMars and Donald Hardison with Lawrence Halprin as landscape architect; a colonnade of
 *   tall painted concrete columns round a ballroom floor, terracotta-red wall panels between them, a trellis over the
 *   roof edge. Renamed for Martin Luther King Jr. in 1985. https://en.wikipedia.org/wiki/Sproul_Plaza
 * - 2012-2015: new wings at the west and south, glass fronts on Lower Sproul, outside stairs and a bridge to Eshleman
 *   Hall, by Moore Ruble Yudell with Santos Prescott. https://www.archdaily.com/804376 (photos by Bruce Damonte and
 *   Colins Lozada, looked at only)
 *
 * Shape and size (plan frame of sproul-hall/frame.ts; heights in metres above sea level)
 * - Plan from the OSM footprint and the 2021 lidar surface (0.5 m): colonnade 36.8 x 55.5 m, balcony at 88.9, parapet
 *   99.1, trellis 101.05 reaching 2.4 m beyond the columns, ballroom roof 99.9-101.3 with solar panels, stage house
 *   107.2, white folded roof behind it 103.3-103.9, west terrace 88.9, bridge roof 88.4, south pavilion roof 87.8
 *   rising to 89.3 at its south-east corner. Ground 79.75 on Lower Sproul, 83.2 on Upper Sproul, 80.5-81.2 on Bancroft.
 * - Column bays 3.47 m along the plazas and 3.68 m at the ends, sills, screens and stairs read off photos against those
 *   heights. The lidar also shows a tent on the west terrace in 2021; it is not built here.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import { wx, wz } from '../sproul-hall/frame';
import { Model, Solids, Wall, assemble, southMats, warmGlass, type P3, type UV } from '../south/model';
import { Ground } from '../south/ground';
import { flight, handrail, railing, relief, text } from '../south/parts';

/** Outer faces of the colonnade, edge of the balcony slab, ballroom wall behind the columns. */
export const COL = { u0: -83.3, u1: -46.5, v0: 10.1, v1: 65.6 };
export const SLAB = { u0: -85.6, u1: -44.2, v0: 7.9, v1: 68.0 };
const WALL = { u0: -81.7, u1: -48.1, v0: 11.7, v1: 64.0 };
/** Floors: Lower Sproul, Upper Sproul, ballroom; parapet bottom and top; trellis. */
export const L1 = 79.75, L2 = 83.75, L3 = 88.9;
const PB = 96.6, PT = 99.1, TR = 101.05;

const COLUMN = 0xcbc5b6, PANEL = 0xd2cdbf, CONC = 0xb5b0a3, RELIEF = 0xa69f8f, RED = 0xa65a4c, RED2 = 0x9a5245, METAL = 0xb3b1ab, SCREEN = 0x8e9194;
const STEEL = 0xb9bbbb, RAIL = 0xb8b6b0, SOFFIT = 0x8d887c, ORANGE = 0xdb5b27, WHITE = 0xe3e3df, SOLAR = 0x2c3850, GREY = 0x9a9ca0;

const view = (name: string, u: number, v: number, y: number, tu: number, tv: number, ty: number): LandmarkView => ({ name, pos: [wx(u, v), y, wz(u, v)], target: [wx(tu, tv), ty, wz(tu, tv)] });
const views: LandmarkView[] = [
  view('Student Union from Lower Sproul', -128, 16, 81.5, -84, 26, 90),
  view('Student Union from Upper Sproul', -33, 70, 84.3, -47, 30, 92),
  view('Student Union from the cafe terrace', -100, -19, 86, -72, 20, 91),
  view('Student Union from Telegraph Avenue', -18, 98, 83, -62, 55, 92),
];

function build(ctx: LandmarkCtx): THREE.Object3D {
  const k = new Model(), f = new Model(), sol = new Solids(), gr = new Ground(ctx);
  const lamps: P3[] = [];
  const C = COL, B = SLAB, W = WALL;

  // ---- podium: everything below the Upper Sproul floor ----------------------------------------------------------
  const low = 78.9;
  k.block('paint', -84.9, low, 7.5, -44.4, L2, 67.8, CONC);
  k.quad('paving', [-84.9, L2 + 0.01, 67.8], [-44.4, L2 + 0.01, 67.8], [-44.4, L2 + 0.01, 7.5], [-84.9, L2 + 0.01, 7.5], 0xaaa69c);
  sol.poly([[-84.9, 7.5], [-44.4, 7.5], [-44.4, 67.8], [-84.9, 67.8]], low, L2, true);

  // ---- walls of the Upper Sproul floor, set back under the balcony -------------------------------------------------
  const E2 = -49.2, N2 = 13.2, S2 = 65.4;
  {
    const e = new Wall([E2, S2], [E2, N2]), n = new Wall([E2, N2], [C.u0, N2]), top = L3 - 0.45;
    // Upper Sproul side: dark brick and buff doors at the south, shop windows along the rest
    e.rect(k, 'brick', 0, 16.5, L2, top, 0, 0x74413a);
    for (const s of [3.2, 10.6]) { e.box(k, 'paint', s - 0.95, s + 0.95, L2, L2 + 2.35, 0, 0.08, 0xb39d7c, 'flrt'); e.box(f, 'paint', s - 0.02, s + 0.02, L2, L2 + 2.3, 0.08, 0.1, 0x6d5f4a, 'f'); }
    for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) if ((i * 7 + j * 3) % 4 < 2) e.box(f, 'brick', 0.5 + i * 1.78, 1.1 + i * 1.78, L2 + 2.6 + j * 0.62, L2 + 2.72 + j * 0.62, 0, 0.07, 0x5c322c); // raised courses of the brickwork
    e.glazing(k, f, 16.5, e.len, L2, top, { glass: 'warm', cols: 20, ys: [L2 + 2.4], tint: 0x6b6459, bar: 0.08 });
    e.box(k, 'paint', 16.5, e.len, L2, L2 + 0.18, 0, 0.08, 0x5c554c, 'ft');
    for (const s of [23, 37]) { e.box(f, 'paint', s - 1.0, s + 1.0, L2, L2 + 2.4, 0.02, 0.1, 0x4c4a46, 'lr'); e.box(f, 'paint', s - 0.03, s + 0.03, L2, L2 + 2.4, 0.02, 0.1, 0x4c4a46, 'f'); }
    n.glazing(k, f, 0, n.len, L2, top, { glass: 'warm', cols: 18, ys: [L2 + 2.6], tint: 0x8a8375, bar: 0.08 });
    new Wall([C.u0, S2], [E2, S2]).rect(k, 'brick', 0, E2 - C.u0, L2, top, 0, 0x7c483e);
    sol.box(C.u0, E2, L2, L3 - 0.1, N2, S2, false);
  }

  // ---- balcony slab: pale edge, beams underneath ----------------------------------------------------------------------
  k.block('paint', B.u0, L3 - 0.42, B.v0, B.u1, L3, B.v1, PANEL, 'b');
  k.quad('paint', [B.u0, L3 - 0.42, B.v0], [B.u1, L3 - 0.42, B.v0], [B.u1, L3 - 0.42, B.v1], [B.u0, L3 - 0.42, B.v1], SOFFIT);
  sol.box(B.u0, B.u1, L3 - 0.42, L3, B.v0, B.v1);

  // ---- colonnade -------------------------------------------------------------------------------------------------------
  const nv = 16, nu = 10, pv = (C.v1 - C.v0 - 0.55) / nv, pu = (C.u1 - C.u0 - 0.55) / nu, CW = 0.55, CD = 1.0;
  const column = (u0: number, u1: number, v0: number, v1: number, y0: number) => {
    k.block('paint', u0, y0, v0, u1, PT, v1, COLUMN, 'b');
    sol.box(u0, u1, y0, PT, v0, v1, false);
  };
  for (let i = 0; i <= nv; i++) {
    const v = C.v0 + i * pv;
    column(C.u1 - CD, C.u1, v, v + CW, L2); // Upper Sproul side
    column(C.u0, C.u0 + CD, v, v + CW, v < 13.2 ? L2 : L3 - 0.1);
    // outriggers under the balcony
    k.block('paint', C.u1, L3 - 0.72, v + 0.1, B.u1 + 0.15, L3 - 0.42, v + CW - 0.1, COLUMN, 't');
  }
  for (let i = 1; i < nu; i++) {
    const u = C.u0 + i * pu;
    column(u, u + CW, C.v0, C.v0 + CD, L2);
    column(u, u + CW, C.v1 - CD, C.v1, L2);
    k.block('paint', u + 0.1, L3 - 0.72, B.v0 + 0.15, u + CW - 0.1, L3 - 0.42, C.v0, COLUMN, 't');
  }

  // ---- ballroom floor: parapet of board-marked panels, wall behind the columns -------------------------------------------
  {
    const faces: [Wall, Wall, number, number, 'w' | 'e' | 'n' | 's'][] = [
      [new Wall([C.u0, C.v0], [C.u0, C.v1]), new Wall([W.u0, W.v0], [W.u0, W.v1]), nv, pv, 'w'],
      [new Wall([C.u1, C.v1], [C.u1, C.v0]), new Wall([W.u1, W.v1], [W.u1, W.v0]), nv, pv, 'e'],
      [new Wall([C.u1, C.v0], [C.u0, C.v0]), new Wall([W.u1, W.v0], [W.u0, W.v0]), nu, pu, 'n'],
      [new Wall([C.u0, C.v1], [C.u1, C.v1]), new Wall([W.u0, W.v1], [W.u1, W.v1]), nu, pu, 's'],
    ];
    for (const [o, w, n, p, side] of faces) {
      o.rect(k, 'paint', 0, o.len, PB, PT, -0.22, PANEL);
      for (let i = 0; i < n; i++) for (let j = 1; j < 6; j++) { const s = CW + i * p + ((p - CW) * j) / 6; o.box(f, 'paint', s - 0.02, s + 0.02, PB, PT, -0.22, -0.17, 0xbdb8aa, 'flr'); }
      const d = (o.len - w.len) / 2;
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, CW / 2 + i * p - d), b = Math.min(w.len, CW / 2 + (i + 1) * p - d);
        if (b - a < 0.3) continue;
        if (side === 'n' || (side === 'w' && i < 3)) {
          // ballroom: full-height glass, dark blue curtains drawn behind it
          w.glazing(k, f, a, b, L3, PB, { glass: 'hall', cols: 3, ys: [L3 + 2.5, L3 + 5.1], tint: 0xa9a395, bar: 0.09, out: 0.12 });
        } else if (side === 's') {
          const m = a + (b - a) * 0.52;
          w.rect(k, 'paint', a, m, L3, PB, 0, i % 2 ? RED : RED2);
          w.glazing(k, f, m, b, L3, PB, { cols: 2, ys: [L3 + 2.6, L3 + 4.0], tint: 0xd5d0c3, bar: 0.1 });
          w.rect(k, 'paint', m, b, L3 + 2.65, L3 + 3.95, 0.03, RED);
        } else {
          // terracotta panels with thin pale joints, a slit of glass beside each column
          const g0 = b - 0.62, lo = side === 'w' ? L3 + 2.15 : L3 + 0.9;
          w.rect(k, 'paint', a, g0, lo, PB, 0, i % 2 ? RED : RED2);
          if (side === 'w') w.glazing(k, f, a, b, L3, lo, { glass: 'blue', cols: 3, tint: 0xd0ccc0, bar: 0.07 }); else w.rect(k, 'paint', a, g0, L3, lo, 0.02, RED2);
          w.glazing(k, f, g0, b, side === 'w' ? lo : L3, PB, { tint: 0x7a4238, bar: 0.06 });
          for (const t of [0.34, 0.67]) w.box(f, 'paint', a + (g0 - a) * t - 0.02, a + (g0 - a) * t + 0.02, lo, PB, 0, 0.03, 0xc98f80, 'f');
        }
      }
    }
    // soffit of the recess and lamps in it
    k.slab('paint', [[C.u0 + 0.2, C.v0 + 0.2], [C.u1 - 0.2, C.v0 + 0.2], [C.u1 - 0.2, C.v1 - 0.2], [C.u0 + 0.2, C.v1 - 0.2]], PB, PT - 0.4, PANEL, { sides: false, bottom: 0xa09a8c, top: 0x8f9190 });
    sol.box(W.u0, W.u1, L3 - 0.1, PT, W.v0, W.v1, false);
  }

  // ---- roof: ballroom roof with solar panels, stage house, folded white roof, plant screens ----------------------------
  {
    const roof = (u0: number, u1: number, v0: number, v1: number, yE: number, yR: number) => {
      const m = (u0 + u1) / 2;
      k.quad('paint', [u0, yE, v1], [m, yR, v1], [m, yR, v0], [u0, yE, v0], WHITE); k.quad('paint', [m, yR, v1], [u1, yE, v1], [u1, yE, v0], [m, yR, v0], WHITE);
      k.tri('paint', [u0, yE, v1], [u1, yE, v1], [m, yR, v1], WHITE); k.tri('paint', [u1, yE, v0], [u0, yE, v0], [m, yR, v0], WHITE);
      k.block('paint', u0, PT - 0.5, v0, u1, yE, v1, 0xc9c8c3, 'bt');
      sol.box(u0, u1, PT - 0.5, yE + 0.4, v0, v1);
    };
    roof(-79.6, -50, 13.2, 37.5, 100.0, 101.0);
    const pvArray = (u0: number, u1: number, v0: number, v1: number, y0: number, y1: number) => {
      k.quad('metal', [u0, y0, v1], [u1, y1, v1], [u1, y1, v0], [u0, y0, v0], SOLAR);
      const nu2 = Math.round((u1 - u0) / 1.0), nv2 = Math.round((v1 - v0) / 1.7);
      for (let i = 0; i <= nu2; i++) { const u = u0 + ((u1 - u0) * i) / nu2, y = y0 + ((y1 - y0) * i) / nu2 + 0.02; f.quad('metal', [u - 0.02, y, v1], [u + 0.02, y, v1], [u + 0.02, y, v0], [u - 0.02, y, v0], 0x8290a6); }
      for (let i = 0; i <= nv2; i++) { const v = v0 + ((v1 - v0) * i) / nv2; f.quad('metal', [u0, y0 + 0.02, v + 0.02], [u1, y1 + 0.02, v + 0.02], [u1, y1 + 0.02, v - 0.02], [u0, y0 + 0.02, v - 0.02], 0x8290a6); }
    };
    pvArray(-78.2, -65.9, 15, 32, 100.2, 101.02); pvArray(-63.7, -51.4, 15, 32, 101.02, 100.2);
    for (const [u0, u1] of [[-82.6, -80.6], [-49.4, -47.4]]) { pvArray(u0, u1, 13, 37.5, 101.3, 101.3); pvArray(u0, u1, 50, 64.5, 101.3, 101.3); k.block('paint', u0, 101.1, 13, u1, 101.27, 64.5, GREY, 't'); }
    // stage house in red stucco
    k.block('paint', -76, PT - 0.5, 37.6, -52.6, 107.2, 49.2, 0x9c5a4e);
    k.block('paint', -76.2, 106.9, 37.4, -52.4, 107.25, 49.4, 0xa86a5d, '');
    k.quad('paint', [-75.6, 107.27, 48.8], [-53, 107.27, 48.8], [-53, 107.27, 38], [-75.6, 107.27, 38], 0xaeb0ae);
    pvArray(-66.5, -57.5, 42, 46, 107.45, 107.45);
    sol.box(-76, -52.6, PT, 107.25, 37.6, 49.2);
    // plant behind open screens either side of it
    for (const [u0, u1, y] of [[-81.6, -77.2, 102.7], [-52, -47.6, 103.4]]) {
      k.block('metal', u0, PT - 0.3, 39, u1, y, 48.6, 0xa6a9ab); k.block('metal', u0 + 0.7, y - 0.2, 40, u1 - 0.7, y + 0.5, 44, 0x8c9092);
      for (let v = 39; v <= 48.6; v += 0.8) f.block('metal', u0 - 0.05, PT, v - 0.04, u1 + 0.05, y + 0.02, v + 0.04, 0xbfc2c3, 'bt');
      sol.box(u0, u1, PT - 0.3, y, 39, 48.6);
    }
    // red roof decks and the white gull-winged roof between them
    k.block('paint', -79.6, PT - 0.6, 52.5, -50, 98.62, 62.6, 0xb98078);
    const g = [[-73.2, 103.9], [-69, 103.25], [-64.8, 103.65], [-60.6, 103.25], [-56.4, 103.9]];
    for (let i = 0; i + 1 < g.length; i++) {
      const [a, ya] = g[i], [b, yb] = g[i + 1], d = (v: number) => (v < 51 || v > 65 ? 0.18 : -0.1);
      for (const [v0, v1] of [[50.2, 58.2], [58.2, 66.2]]) {
        k.quad('paint', [a, ya + d(v1), v1], [b, yb + d(v1), v1], [b, yb + d(v0), v0], [a, ya + d(v0), v0], WHITE);
        k.quad('paint', [a, ya + d(v0) - 0.3, v0], [b, yb + d(v0) - 0.3, v0], [b, yb + d(v1) - 0.3, v1], [a, ya + d(v1) - 0.3, v1], 0xcfcfca);
      }
      k.quad('paint', [a, ya - 0.12, 66.2], [b, yb - 0.12, 66.2], [b, yb + 0.18, 66.2], [a, ya + 0.18, 66.2], 0xeeeeea); k.quad('paint', [b, yb - 0.12, 50.2], [a, ya - 0.12, 50.2], [a, ya + 0.18, 50.2], [b, yb + 0.18, 50.2], 0xeeeeea);
    }
    k.block('paint', -72.4, PT - 0.5, 51, -57.2, 103.0, 64.2, 0x8f9699, 'bt');
    sol.box(-73, -56.6, 98.6, 103.6, 50.4, 66);
  }

  // ---- trellis over the roof edge: posts on the parapet, long bars and cross bars -----------------------------------------
  {
    const T = { u0: -85.9, u1: -43.9, v0: 7.6, v1: 68.3 }, I = { u0: -80.2, u1: -49.9, v0: 13.2, v1: 63.4 }, t = 0xb7b4ad;
    for (const x of [0, 0.22, 0.44, 0.66, 0.86]) {
      const q = { u0: T.u0 + (C.u0 + 0.4 - T.u0) * x * 1.25, u1: T.u1 + (C.u1 - 0.4 - T.u1) * x * 1.25, v0: T.v0 + (C.v0 + 0.4 - T.v0) * x * 1.25, v1: T.v1 + (C.v1 - 0.4 - T.v1) * x * 1.25 }, w = x === 0 ? 0.12 : 0.07;
      for (const [a, b] of [[[q.u0, q.v0], [q.u1, q.v0]], [[q.u1, q.v0], [q.u1, q.v1]], [[q.u1, q.v1], [q.u0, q.v1]], [[q.u0, q.v1], [q.u0, q.v0]]] as [UV, UV][]) k.beam('metal', [a[0], TR, a[1]], [b[0], TR, b[1]], w, w * 1.3, t);
    }
    const cross = (a: UV, b: UV, h: number) => k.beam('metal', [a[0], TR - 0.08, a[1]], [b[0], TR - 0.08, b[1]], 0.08, h, t);
    for (let i = 0; i <= nv * 2; i++) { const v = C.v0 + CW / 2 + (i * pv) / 2, h = i % 2 ? 0.08 : 0.2; cross([T.u0, v], [C.u0 + 2.6, v], h); cross([C.u1 - 2.6, v], [T.u1, v], h); }
    for (let i = 0; i <= nu * 2; i++) { const u = C.u0 + CW / 2 + (i * pu) / 2, h = i % 2 ? 0.08 : 0.2; cross([u, T.v0], [u, C.v0 + 2.4], h); cross([u, C.v1 - 2.4], [u, T.v1], h); }
    for (let i = 0; i <= nv; i++) { const v = C.v0 + CW / 2 + i * pv; for (const [u, s] of [[C.u0 + 0.3, -1], [C.u1 - 0.3, 1]]) { k.beam('metal', [u, PT - 0.1, v], [u, TR, v], 0.1, 0.1, t); k.beam('metal', [u, PT + 0.3, v], [u + s * 1.6, TR - 0.1, v], 0.06, 0.06, t); } }
    for (let i = 1; i < nu; i++) { const u = C.u0 + CW / 2 + i * pu; for (const [v, s] of [[C.v0 + 0.3, -1], [C.v1 - 0.3, 1]]) { k.beam('metal', [u, PT - 0.1, v], [u, TR, v], 0.1, 0.1, t); k.beam('metal', [u, PT + 0.3, v], [u, TR - 0.1, v + s * 1.6], 0.06, 0.06, t); } }
    void I;
  }

  // ---- balcony railing, banners on the north side --------------------------------------------------------------------------
  const r = 0.1;
  railing(f, 'metal', [[B.u0 + r, L3, 43], [B.u0 + r, L3, 43.02]], RAIL);
  railing(f, 'metal', [[B.u0 + 0.3, L3, 13.3], [B.u0 + 0.3, L3, B.v0 + r], [B.u1 - r, L3, B.v0 + r], [B.u1 - r, L3, B.v1 - r], [-82.4, L3, B.v1 - r]], RAIL, { gap: 0.15, post: 1.74 });
  [0x2f7fb5, 0x2aa39b, 0xc94b7a, 0xe08a34].forEach((c, i) => f.sheet('paint', [-60 + i * 2.6, L3 + 0.1, B.v0 - 0.02], [-57.7 + i * 2.6, L3 + 0.1, B.v0 - 0.02], [-57.7 + i * 2.6, L3 + 0.85, B.v0 - 0.02], [-60 + i * 2.6, L3 + 0.85, B.v0 - 0.02], c));

  // ---- Upper Sproul porch: steps, ramp and rails --------------------------------------------------------------------------------
  {
    const u0 = -44.4, y = (v: number) => gr.at(-42.4, v) + 0.06;
    const flightE = (v0: number, v1: number) => { const g = y((v0 + v1) / 2), n = Math.max(2, Math.ceil((L2 - g) / 0.17)); flight(k, sol, 'paint', { u0, u1: u0 + n * 0.32, v0, v1 }, '-u', g, L2, n, g - 0.4, 0xaeaa9f, 0x8f8b81); return u0 + n * 0.32; };
    const eS = flightE(51, 63.5);
    for (const v of [51.2, 55.3, 59.4, 63.3]) handrail(f, 'metal', [[u0 - 0.3, L2, v], [eS, y(v), v], [eS + 0.35, y(v), v]], STEEL, { post: 1.2, mid: false });
    flightE(9, 22);
    // ramp up along the front from the north
    const a = y(27), ra: P3[] = [[u0 + 1.7, a, 27], [u0, a, 27], [u0, L2, 49], [u0 + 1.7, L2, 49]];
    k.quad('paint', ra[0], ra[1], ra[2], ra[3], 0xaeaa9f);
    k.quad('paint', [u0 + 1.7, a - 0.5, 49], [u0 + 1.7, a - 0.5, 27], [u0 + 1.7, a + 0.02, 27], [u0 + 1.7, L2 + 0.02, 49], CONC);
    k.block('paint', u0, a - 0.5, 49, u0 + 1.9, L2, 51, CONC);
    k.block('paint', u0 + 1.7, a - 0.5, 36, u0 + 1.88, L2 + 0.12, 51, CONC);
    sol.ramp(ra[0], ra[1], ra[2], ra[3], 'student-union-ramp');
    sol.box(u0, u0 + 1.9, a - 0.5, L2, 49, 51); sol.box(u0 + 1.7, u0 + 1.88, a - 0.5, L2 + 0.12, 36, 51);
    handrail(f, 'metal', [[u0 + 1.6, a, 26.6], [u0 + 1.6, L2, 49]], STEEL, { mid: true });
    railing(f, 'metal', [[u0 - 0.1, L2, 22.2], [u0 - 0.1, L2, 48.8]], 0x55534f, { gap: 0.14 });
    railing(f, 'metal', [[u0 - 0.1, L2, 63.7], [u0 - 0.1, L2, 67.6], [-51, L2, 67.6]], 0x55534f);
  }
  // north edge of the floor: steps near the plaza, a railing where the ground falls away to Lower Sproul
  {
    const g = gr.at(-50, 6.8) + 0.06, n = Math.max(2, Math.ceil((L2 - g) / 0.17));
    flight(k, sol, 'paint', { u0: -57, u1: -44.4, v0: 7.5 - n * 0.32, v1: 7.5 }, '+v', g, L2, n, g - 0.4, 0xaeaa9f, 0x8f8b81);
    for (const u of [-56.8, -50.7, -44.6]) handrail(f, 'metal', [[u, g, 7.5 - n * 0.32 - 0.3], [u, g, 7.5 - n * 0.32], [u, L2, 7.6]], STEEL, { mid: false });
    railing(f, 'metal', [[-57.2, L2, 7.6], [-84.9, L2, 7.6]], RAIL);
    // stair from this floor to the balcony, under the north colonnade
    flight(k, sol, 'paint', { u0: -76.5, u1: -67.4, v0: 11.4, v1: 13.1 }, '-u', L2, L3 - 0.1, 30, L2, CONC, 0x8f8b81, true);
    handrail(f, 'metal', [[-67.4, L2, 11.45], [-76.5, L3, 11.45]], STEEL);
  }

  // ---- west wing on Lower Sproul ------------------------------------------------------------------------------------------------------
  const WU = -96.5, WV0 = 5.6, WV1 = 43.3;
  {
    const w = new Wall([WU, WV0], [WU, WV1]), n = new Wall([-84.9, WV0], [WU, WV0]), S = (v: number) => v - WV0;
    k.block('paint', WU + 0.35, low, WV0 + 0.35, -84.9, L2 - 0.45, WV1, 0x3a3733, 'bt');
    sol.box(WU, -84.9, low, L2, WV0, WV1);
    // ground floor: glass on both sides of the corner, ribbed concrete further south
    w.glazing(k, f, 0, S(21), L1 - 0.1, L2 - 0.45, { glass: 'warm', cols: 12, ys: [L1 + 2.55], tint: 0x6f7173, bar: 0.1 });
    n.glazing(k, f, 0.2, n.len, L1 - 0.1, L2 - 0.45, { glass: 'warm', cols: 9, ys: [L1 + 2.55], tint: 0x6f7173, bar: 0.1 });
    for (const s of [S(9.5), S(16.8)]) w.box(f, 'paint', s - 1, s + 1, L1, L1 + 2.45, 0, 0.1, 0xc9cac9, 'lrt');
    const ribbed = (ww: Wall, s0: number, s1: number, y0: number, y1: number) => relief(k, f, ww, s0, s1, y0, y1, 0, RELIEF);
    ribbed(w, S(21), S(32.2), L1 - 0.2, L2 - 0.45);
    w.rect(k, 'paint', S(32.2), S(WV1), L1 - 0.2, L2 - 0.45, 0, 0x5d4c3c); // timber lining under the stair landing
    w.glazing(k, f, S(34.2), S(39.5), L1, L2 - 0.6, { o: 0.04, glass: 'warm', cols: 4, ys: [L1 + 2.5], tint: 0x3f4143 });
    // floor band with a thin canopy round the corner
    k.slab('paint', [[-84.9, 4.2], [-98.7, 4.2], [-98.7, 21], [WU, 21], [WU, WV1], [-84.9, WV1]], L2 - 0.4, L2, METAL, { bottom: 0xc6c3bb, top: 0xb7b4ab });
    sol.poly([[-84.9, 4.2], [-98.7, 4.2], [-98.7, 21], [WU, 21], [WU, WV1], [-84.9, WV1]], L2 - 0.4, L2, true);
    railing(f, 'metal', [[-84.9, L2, 4.35], [-98.55, L2, 4.35], [-98.55, L2, 21]], RAIL);
    // upper floor: glass, then ribbed concrete, the sunshade, and the perforated screen that rails the terrace above
    const V0 = 13.3, x = new Wall([WU, V0], [WU, WV1]), y = new Wall([-85.2, V0], [WU, V0]), s = (v: number) => v - V0;
    k.block('paint', WU + 0.3, L2, V0 + 0.3, -84.9, L3 - 0.4, WV1, 0x4a4844, 'bt');
    sol.box(WU, -84.9, L2, L3, V0, WV1);
    k.block('paint', WU - 0.05, L3 - 0.4, V0 - 0.05, -84.9, L3, WV1, METAL, 'b');
    x.glazing(k, f, 0, s(26.4), L2, L3 - 0.4, { glass: 'warm', cols: 7, tint: 0x9b9c9b, bar: 0.1 });
    y.glazing(k, f, 0, y.len, L2, L3 - 0.4, { glass: 'warm', cols: 6, ys: [L2 + 2.4], tint: 0x9b9c9b, bar: 0.1 });
    ribbed(x, s(26.4), s(31.8), L2, L3 - 0.4);
    x.glazing(k, f, s(31.8), x.len, L2, L3 - 0.4, { glass: 'warm', cols: 6, ys: [L2 + 2.4], tint: 0x9b9c9b, bar: 0.1 });
    x.box(k, 'metal', -1.2, s(26.4), 86.28, 86.4, 0.1, 1.3, 0xc6c5c0, 'flrtb');
    for (let i = 0; i <= 7; i++) x.box(f, 'metal', (s(26.4) * i) / 7 - 0.05, (s(26.4) * i) / 7 + 0.05, 86.1, 90.45, 0.28, 0.5, STEEL, 'flr');
    const screen = (ww: Wall, a: number, b: number) => {
      ww.box(k, 'metal', a, b, 86.75, L3 + 0.1, 0.26, 0.3, SCREEN, 'fk');
      for (let i = 0; i < 9; i++) ww.box(f, 'metal', a, b, 86.8 + i * 0.25, 86.87 + i * 0.25, 0.3, 0.36, 0xa9acae, 'ftb');
      for (let i = 0; i <= 5; i++) ww.box(f, 'metal', a, b, L3 + 0.12 + i * 0.26, L3 + 0.15 + i * 0.26, 0.26, 0.3, 0xa3a6a8, 'fktb');
      const c = Math.round((b - a) / 0.3);
      for (let i = 0; i <= c; i++) { const q = a + ((b - a) * i) / c; ww.box(f, 'metal', q - 0.012, q + 0.012, L3 + 0.1, 90.45, 0.26, 0.29, 0xa3a6a8, 'fk'); }
    };
    screen(x, 0, x.len - 0.2); screen(y, 0.3, y.len + 0.3);
    sol.box(WU - 0.3, WU - 0.1, L3 - 0.4, 90.4, V0, WV1 - 0.2, false); sol.box(WU, -85.2, L3 - 0.4, 90.4, V0 - 0.3, V0 - 0.1, false);
    // lift head
    k.block('metal', -93, L3, 37.5, -87, 93.2, 40.6, 0xbab8b2); k.block('metal', -93.1, 93.0, 37.4, -86.9, 93.25, 40.7, 0xcfcdc7, '');
    sol.box(-93, -87, L3, 93.2, 37.5, 40.6);
    k.quad('paving', [WU, L3 + 0.012, WV1], [-81.8, L3 + 0.012, WV1], [-81.8, L3 + 0.012, V0], [WU, L3 + 0.012, V0], 0xa9a69d);
  }

  // ---- south-west wing with the canopied entrance -------------------------------------------------------------------------------------
  {
    const poly: UV[] = [[-84.9, WV1], [-99.2, WV1], [-95.7, 58.7], [-84.9, 58.2]], top = 89.05;
    const inset: UV[] = [[-84.9, WV1], [-97.6, WV1 + 0.3], [-94.4, 57.6], [-84.9, 57.2]];
    k.slab('paint', inset, low, top - 0.5, 0x54504a, { top: null });
    sol.poly(poly, L2 - 0.45, top, true); sol.poly(inset, low, L2, false);
    k.slab('paint', poly, L2 - 0.45, L2, METAL, { bottom: ORANGE });
    k.slab('paint', poly, top - 0.5, top, 0xc0beb7, { bottom: 0xb7b4ac, top: 0xb4b2ab });
    const w = new Wall(poly[1], poly[2]), s = new Wall(poly[2], poly[3]), wi = new Wall(inset[1], inset[2]), si = new Wall(inset[2], inset[3]);
    wi.glazing(k, f, 0, wi.len, L1, L2 - 0.45, { o: 0.05, glass: 'warm', cols: 7, ys: [L1 + 2.55], tint: 0x4d4f50, bar: 0.1 });
    si.glazing(k, f, 0, si.len, L1, L2 - 0.45, { o: 0.05, glass: 'warm', cols: 5, ys: [L1 + 2.55], tint: 0x4d4f50, bar: 0.1 });
    w.glazing(k, f, 0.2, w.len, L2, top - 0.5, { o: -0.3, glass: 'warm', cols: 8, ys: [L2 + 1.1], tint: 0xb9b8b3, bar: 0.1 });
    s.glazing(k, f, 0, s.len - 0.2, L2, top - 0.5, { o: -0.3, glass: 'warm', cols: 6, ys: [L2 + 1.1], tint: 0xb9b8b3, bar: 0.1 });
    // canopy fascia with the building's name in plain letters
    w.box(k, 'paint', 1.5, w.len + 0.6, L2 - 0.75, L2 - 0.1, 0, 1.5, 0xc6c4bd, 'flrtb');
    w.rect(k, 'paint', 1.5, w.len + 0.6, L2 - 0.75, L2 - 0.74, 1.49, ORANGE);
    text(f, 'paint', w, 'MARTIN LUTHER KING JR. STUDENT UNION', w.len / 2 + 1, L2 - 0.57, 0.3, 1.515, 0x1f1f1f);
    for (const [u, v] of [[-97.9, 48.5], [-96.6, 54.4]]) { k.post('paint', u, v, L1 - 0.3, L2 - 0.45, 0.32, 14, CONC); sol.round(u, v, 0.32, L1 - 0.3, L2); }
    for (let i = 0; i < 4; i++) f.sheet('paint', s.P(1.2 + i * 2.4, L1 + 0.4, -0.2), s.P(2.0 + i * 2.4, L1 + 0.4, -0.2), s.P(2.0 + i * 2.4, L1 + 2.6, -0.2), s.P(1.2 + i * 2.4, L1 + 2.6, -0.2), ORANGE);
    railing(f, 'metal', [[-97.2, top, WV1 + 0.2], [-99.0, top, WV1 + 0.2], [-95.6, top, 58.5], [-85, top, 58.0]], RAIL);
  }

  // ---- outside stair: Lower Sproul to the landing, then up to the terrace -------------------------------------------------------------------
  {
    const u0 = -99.6, u1 = -97.3, g = gr.at(-98.4, 24) + 0.05;
    flight(k, sol, 'paint', { u0, u1, v0: 24.3, v1: 31.2 }, '+v', g, L2, 24, g, 0xb4b0a6, 0x8a867c, true);
    k.block('paint', u0, L2 - 0.4, 31.2, WU + 0.05, L2, 35.3, METAL, ''); k.quad('paint', [u0, L2 - 0.41, 31.2], [WU, L2 - 0.41, 31.2], [WU, L2 - 0.41, 43.2], [u0, L2 - 0.41, 43.2], ORANGE);
    k.block('paint', u1, L2 - 0.4, 35.3, WU + 0.05, L2, 43.2, METAL, '');
    sol.box(u0, WU, L2 - 0.4, L2, 31.2, 35.3); sol.box(u1, WU, L2 - 0.4, L2, 35.3, 43.2);
    flight(k, sol, 'paint', { u0, u1, v0: 35.3, v1: 43.9 }, '+v', L2, L3, 30, L2, 0xb4b0a6, 0x8a867c, true);
    k.block('paint', u0 - 0.1, L3 - 0.3, 43.9, -97.2, L3 + 0.14, 45.4, METAL, ''); sol.box(u0, -97, L3 - 0.3, L3 + 0.14, 43.9, 45.4);
    // stringers and orange undersides
    for (const u of [u0 - 0.06, u1]) { k.beam('paint', [u + 0.03, g + 0.02, 24.3], [u + 0.03, L2 - 0.05, 31.2], 0.07, 0.5, METAL); k.beam('paint', [u + 0.03, L2, 35.3], [u + 0.03, L3 - 0.1, 43.9], 0.07, 0.5, METAL); }
    k.quad('paint', [u0, g - 0.05, 24.6], [u1, g - 0.05, 24.6], [u1, L2 - 0.45, 31.4], [u0, L2 - 0.45, 31.4], 0xa8a59c);
    k.quad('paint', [u0, L2 - 0.3, 35.6], [u1, L2 - 0.3, 35.6], [u1, L3 - 0.35, 44.2], [u0, L3 - 0.35, 44.2], ORANGE);
    railing(f, 'metal', [[u0 + 0.05, g, 24.2], [u0 + 0.05, L2, 31.2], [u0 + 0.05, L2, 35.3], [u0 + 0.05, L3, 43.9], [u0 + 0.05, L3 + 0.1, 45.3]], RAIL, { gap: 0.14 });
    railing(f, 'metal', [[u1 - 0.05, g, 24.2], [u1 - 0.05, L2, 31.2]], RAIL, { gap: 0.14 }); railing(f, 'metal', [[u1 - 0.05, L2, 35.3], [u1 - 0.05, L3, 43.9]], RAIL, { gap: 0.14 });
    k.post('paint', -98.6, 35.2, L1 - 0.3, L2 - 0.4, 0.3, 14, CONC); sol.round(-98.6, 35.2, 0.3, L1 - 0.3, L2);
    k.block('paint', -99.2, L1 - 0.3, 26.6, -97.3, L1 + 0.55, 33.6, 0xb9b5aa); sol.box(-99.2, -97.3, L1 - 0.3, L1 + 0.55, 26.6, 33.6);
    // the stoop beside it
    flight(k, sol, 'paint', { u0: -98.5, u1: WU, v0: 19.6, v1: 23.6 }, '+u', gr.at(-98.6, 21) + 0.05, L1 + 0.75, 5, L1 - 0.3, 0xb4b0a6, 0x8a867c);
    for (const v of [19.8, 23.4]) handrail(f, 'metal', [[-98.6, L1 + 0.05, v], [WU + 0.2, L1 + 0.75, v]], STEEL, { mid: false });
  }

  // ---- bridge to Eshleman Hall -------------------------------------------------------------------------------------------------------------
  {
    const v0 = 58.5, v1 = 62.1, a = -104.6, b = -85.2;
    k.block('paint', a, L2 - 0.5, v0, b, L2, v1, METAL, ''); k.block('paint', a, 88.0, v0 - 0.1, b, 88.4, v1 + 0.1, 0xc3c1ba, '');
    k.quad('paint', [a, 87.99, v0], [b, 87.99, v0], [b, 87.99, v1], [a, 87.99, v1], 0xd3d0c8);
    sol.box(a, b, L2 - 0.5, L2, v0, v1); sol.box(a, b, 88.0, 88.4, v0, v1);
    for (const u of [-101.5, -93.5]) { k.post('paint', u, 60.3, L1 - 0.4, L2 - 0.5, 0.36, 14, CONC); sol.round(u, 60.3, 0.36, L1 - 0.4, L2); }
    for (let u = a + 1; u < b; u += 3.6) for (const v of [v0 + 0.12, v1 - 0.12]) k.beam('metal', [u, L2, v], [u, 88, v], 0.1, 0.1, 0x9b9c9b);
    for (const v of [v0 + 0.1, v1 - 0.1]) railing(f, 'metal', [[a, L2, v], [b, L2, v]], RAIL);
    sol.box(a, b, L2, L2 + 1.1, v0, v0 + 0.12, false); sol.box(a, b, L2, L2 + 1.1, v1 - 0.12, v1, false);
    k.block('paint', -86.9, low, 58.2, -84.9, 88.4, 67.2, 0x9aa0a2, 'b'); sol.box(-86.9, -84.9, low, 88.4, 58.2, 67.2, false);
    new Wall([-86.9, 62.3], [-86.9, 67.2]).glazing(k, f, 0.2, 4.7, L1 + 0.1, 87.6, { o: 0.03, glass: 'warm', cols: 3, ys: [L2 - 0.3, L2 + 0.1], tint: 0x6f7173 });
  }

  // ---- south pavilion on Bancroft Way: folded metal roof over glass and perforated screens ----------------------------------------------------------------
  {
    const roof: P3[] = [[-82.2, 87.75, 67.6], [-82.2, 87.85, 75.9], [-52.3, 89.5, 78.4], [-50.6, 88.2, 67.6]], t = 0.4;
    const dn = (p: P3): P3 => [p[0], p[1] - t, p[2]];
    k.quad('metal', roof[0], roof[1], roof[2], roof[3], 0xd7d7d3);
    k.quad('paint', dn(roof[3]), dn(roof[2]), dn(roof[1]), dn(roof[0]), 0xbdbab1);
    for (let i = 0; i < 3; i++) { const a = roof[i], b = roof[i + 1]; k.quad('metal', dn(a), dn(b), b, a, 0xc9c9c4); }
    const base: UV[] = [[-81.6, 67.8], [-81.5, 74.6], [-53.6, 77.0], [-52.3, 67.8]], g0 = gr.lowest(-81, -53, 74, 79) - 0.3;
    k.slab('paint', base, g0, 80.6, 0x8c8a84, { top: null });
    sol.poly(base, g0, 87.6, false);
    const s = new Wall(base[1], base[2]), e = new Wall(base[2], base[3]), wW = new Wall(base[0], base[1]);
    const glaze = (w: Wall, ya: number, yb: number, n: number) => {
      const top = (q: number) => ya + ((yb - ya) * q) / w.len;
      k.quad('warm', w.P(0, 80.6), w.P(w.len, 80.6), w.P(w.len, top(w.len)), w.P(0, top(0)), 0xffffff);
      for (let i = 0; i <= n; i++) { const q = (w.len * i) / n; w.box(k, 'metal', Math.max(0, q - 0.06), Math.min(w.len, q + 0.06), 80.6, top(q) - 0.02, 0, 0.16, 0x7d8081, 'flr'); }
      for (const y of [83.35, 85.4]) w.box(f, 'metal', 0, w.len, y, y + 0.1, 0, 0.12, 0x7d8081, 'ftb');
      // perforated screen over the upper part of the glass
      for (let i = 0; i < 14; i++) { const y = 85.5 + i * 0.16; if (y < Math.min(ya, yb) - 0.1) w.box(f, 'metal', 0.1, w.len - 0.1, y, y + 0.075, 0.14, 0.17, 0xa7aaab, 'f'); }
    };
    glaze(s, 87.5, 89.0, 13); glaze(e, 88.9, 87.8, 5); glaze(wW, 87.4, 87.45, 3);
    text(f, 'paint', s, 'STUDENT UNION', 19.5, 83.55, 0.42, 0.2, 0xe4e4e0);
    s.box(f, 'metal', 22.4, 25.4, 80.6, 83.2, 0.02, 0.2, 0x3b3d3f, 'lrt');
    // ribbed concrete pier at the west end
    const pier = [[-84.6, 67.2], [-83.4, 70.2], [-82.2, 74.5], [-82.2, 67.2]] as UV[];
    k.slab('paint', pier, low, 88.2, RELIEF); sol.poly(pier, low, 88.2, false);
    for (const [a, b] of [[pier[0], pier[1]], [pier[1], pier[2]]]) { const w = new Wall(a, b); for (let i = 0; i < 8; i++) for (let y = 80 + (i % 3) * 0.3; y < 87.8; y += 0.95) w.box(f, 'paint', (w.len * i) / 8 + 0.04, (w.len * i) / 8 + 0.24, y, y + 0.72, 0, 0.07, 0xb3ad9d, 'flrt'); }
  }

  // ---- orange globe lamps along the Upper Sproul front and under the north balcony ----------------------------------------------------------------------
  const globe = new THREE.SphereGeometry(0.27, 12, 8);
  for (let i = 1; i < nv; i += 1) {
    if (i % 2 === 0 && i > 5) continue;
    const v = C.v0 + i * pv + CW / 2, u = C.u1 - CD - 0.45, y = L2 + 2.75;
    f.add('globe', globe, new THREE.Matrix4().makeTranslation(u, y, v)); f.beam('metal', [u, y + 0.28, v], [C.u1 - CD, y + 0.28, v], 0.04, 0.04, 0x6b6459);
  }
  for (let i = 1; i < nu; i += 2) { const u = C.u0 + i * pu + CW / 2, v = C.v0 + CD + 0.45; f.add('globe', globe, new THREE.Matrix4().makeTranslation(u, L2 + 2.75, v)); }
  for (const [u, v, y] of [[-45.4, 57, L3 - 0.6], [-45.4, 40, L3 - 0.6], [-45.4, 22, L3 - 0.6], [-52, 9, L3 - 0.6], [-66, 9, L3 - 0.6], [-97.6, 9, L2 - 0.55], [-97.6, 16, L2 - 0.55], [-98.3, 41, L2 - 0.6], [-100.3, 51, L2 - 0.9], [-97, 60.3, 87.8]]) lamps.push([u, y, v]);

  // ---- assembly ------------------------------------------------------------------------------------------------------------------------------------------
  const warm = warmGlass(ctx, 0x27313b, 0.65, 0xffc987), hall = warmGlass(ctx, 0x23254a, 1.1, 0xffc987), blue = warmGlass(ctx, 0x2b5a8c, 0.35);
  const globes = (ctx.mats.lampGlow as THREE.MeshStandardMaterial).clone();
  globes.color.set(0xf0a556); globes.emissive.setRGB(1, 0.5, 0.16);
  const src = ctx.mats.lampGlow as THREE.MeshStandardMaterial;
  const group = assemble('student-union', k, f, { ...southMats(ctx), warm: warm.mat, hall: hall.mat, blue: blue.mat, globe: globes }, [-70, 38], 92, 160);
  for (const b of [warm, hall, blue]) b.bind(group);
  group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.material === globes) m.onBeforeRender = () => { globes.emissiveIntensity = 0.25 + src.emissiveIntensity * 0.7; }; });
  sol.register(ctx);
  for (const [u, y, v] of lamps) ctx.addLamp(wx(u, v), y, wz(u, v), { intensity: 0.5 });
  group.userData.walkables = sol.walkables;
  return group;
}

const studentUnion: Landmark = {
  id: 'student-union',
  name: 'Martin Luther King Jr. Student Union',
  replaces: ['Martin Luther King Jr. Student Union'],
  views,
  build,
};

export default studentUnion;
