/**
 * Evans Hall (1971, Gardner Dailey): ten storeys of concrete on an open ground floor, with a podium terrace towards
 * Memorial Glade. It still stands in December 2026: the university plans to replace it, but the last programmes are
 * still to move out (California magazine, summer 2026), so the building is shown whole.
 *
 * Evidence
 * - Plan: OSM r6411209 (the bays that step in and out by 1.6 m, the roof well) and the aerial image.
 * - Heights above 95.97 m: 0.5 m lidar surface (2021): roof 50.0, penthouses 55.4, well floor 41.8, corner terraces 45.8,
 *   podium terrace 7.2, ground 6.1 to 7.2 on the north and east, 1 to 2.8 on the west.
 * - Fronts: camera solved from the penthouse corners and piers in "Evans hall 3" (Commons, 2022): storeys of 4.15 m,
 *   windows 1.42 m high in pairs between piers at 6.25 m, top parapets at 47.2, lowest spandrels from 11.9. Orange pier
 *   caps, pale green top storey and penthouses, scored spandrels, glass balustrades on the west: "Evans hall 1-3",
 *   "Evans Hall, UC Berkeley" (from the north), a 2008 photo of the podium wall with its slits (Flickr).
 * Approximate: the recessed lobby walls under the tower and the walls of the roof well, not seen in any clear photo.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, type UV, type WallRef } from '../halls/kit';

const BASE = 95.97;
const F = new Frame(-2.4155, -173.3584, (-17.227 * Math.PI) / 180, BASE);

const WALL = 0xa4a296;
const PIER = 0xb0aea2;
const DARK = 0x6f6a5f;
const GREEN = 0xa3ab97;
const CAP = 0xcd8163;
const FRAME = 0x3c3b38;
const ROOF = 0xc9cac6;
const BRICK = 0xb0806c;
const CONC = 0xb0aa9d;

const IN_U = 19.2, IN_V = 27.0, OUT = 1.2, PIER_OUT = 1.75;
const BOT = 11.9, SILL0 = 13.68, ROW = 4.15, WIN = 1.42, FLOOR = 7.2, TOP = 50.05;
const PIERS_LONG = [-21.85, -15.6, -9.4, -3.1, 3.1, 9.4, 15.6, 21.85];
const PIERS_SHORT = [-15.6, -9.4, -3.1, 3.1, 9.4, 15.6];
const HW = 0.45;

const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

type Side = 'S' | 'N' | 'E' | 'W';
const SIDES: Record<Side, { c: UV; half: number; piers: number[]; n: UV }> = {
  S: { c: [0, IN_V], half: IN_U, piers: PIERS_SHORT, n: [0, 1] },
  N: { c: [0, -IN_V], half: IN_U, piers: PIERS_SHORT, n: [0, -1] },
  E: { c: [IN_U, 0], half: IN_V, piers: PIERS_LONG, n: [1, 0] },
  W: { c: [-IN_U, 0], half: IN_V, piers: PIERS_LONG, n: [-1, 0] },
};
/** Wall line of a side starting at s (measured from its middle), `out` in front of the recessed plane. */
function line(side: Side, s: number, out: number): WallRef {
  const { c, n } = SIDES[side], d = DIR[side];
  return { p0: [c[0] + d[0] * s + n[0] * out, c[1] + d[1] * s + n[1] * out], dir: d };
}

/** One bay of a floor-to-floor stack: spandrels, and per storey a recessed strip of two windows with a panel between. */
function bay(k: HallKit, side: Side, a: number, b: number, out: number, rows: number[], y0: number, y1: number): void {
  const w = line(side, a, out), len = b - a, mid = len / 2, p = 0.48, d = 0.42;
  if (k.detail === 2) {
    k.wall(w, len, y0, y1, rows.flatMap((y) => [{ s0: 0.12, s1: mid - p, y0: y, y1: y + WIN }, { s0: mid + p, s1: len - 0.12, y0: y, y1: y + WIN }]), { color: WALL, blinds: 0.4, groundShade: 1 });
    return;
  }
  k.wall(w, len, y0, y1, rows.map((y) => ({ s0: 0.06, s1: len - 0.06, y0: y, y1: y + WIN, fill: 'blind' as const, depth: d })), { color: WALL, depth: d, groundShade: 1 });
  for (const y of rows) {
    k.wbox('stone', w, mid - p, mid + p, y, y + WIN, -d, -0.2, WALL, 'btk');
    for (const [s0, s1] of [[0.06, mid - p], [mid + p, len - 0.06]]) {
      k.panel('glass', w, s0, s1, y, y + WIN, -d + 0.01, 0xffffff);
      const r = Math.abs(Math.sin(s0 * 12.9 + y * 7.7 + a * 3.1 + (side === 'S' ? 1 : side === 'E' ? 2 : 3)) * 43758.5) % 1;
      if (r < 0.5) k.panel('stone', w, r < 0.3 ? s0 : (s0 + s1) / 2, s1, r < 0.12 ? y : y + WIN * (0.2 + r), y + WIN, -d + 0.02, r < 0.25 ? 0xb9b6aa : 0x9c9a90);
      if (k.detail > 0) continue;
      for (const s of [s0, (s0 + s1) / 2 - 0.03, s1 - 0.07]) k.panel('stone', w, s, s + 0.07, y, y + WIN, -d + 0.04, FRAME);
      for (const h of [y, y + WIN - 0.06]) k.panel('stone', w, s0, s1, h, h + 0.06, -d + 0.045, FRAME);
    }
  }
  if (k.detail === 0) for (const y of [...rows, rows[rows.length - 1] + ROW]) for (const g of [0.42, 0.62, 1.95]) if (y - g > y0 && y - g < y1) k.panel('stone', w, 0, len, y - g - 0.02, y - g + 0.02, 0.006, DARK);
}

function tower(k: HallKit): void {
  const rows = Array.from({ length: 8 }, (_, i) => SILL0 + i * ROW), topSill = 46.95;
  for (const side of ['S', 'N', 'E', 'W'] as Side[]) {
    const { piers, half } = SIDES[side];
    for (let i = 0; i + 1 < piers.length; i++) {
      const a = piers[i] + HW, b = piers[i + 1] - HW, out = i % 2 === 0;
      if (out) {
        bay(k, side, a, b, OUT, rows, BOT, 47.15);
        // terrace behind the top parapet, with its back wall on the recessed plane
        const w = line(side, a, 0), len = b - a, f = line(side, a, OUT);
        k.wbox('stone', f, 0, len, 47.15, 47.25, -0.25, 0.04, PIER);
        k.wbox('stone', f, 0, len, 46.0, 47.15, -0.25, -0.24, WALL, 'btke');
        k.wbox('roof', f, 0, len, 45.9, 46.05, -OUT, -0.2, CONC, 'ke');
        k.wall(w, len, 46, 48.6, [{ s0: 0.3, s1: len - 0.3, y0: topSill, y1: 48.4, panes: [4, 1], depth: 0.2 }], { color: GREEN, depth: 0.2, frameColor: FRAME, groundShade: 1 });
        for (const s of [len * 0.28, len * 0.72]) k.panel('stone', f, s - 0.05, s + 0.05, 46.35, 46.95, 0.01, 0x3a3833);
        if (side === 'W') { // glass balustrade towards the bay
          k.panel('glass', f, 0, len, 47.25, 48.35, -0.1, 0xffffff);
          if (k.detail === 0) { for (let j = 0; j <= 4; j++) k.wbox('metal', f, (len * j) / 4 - 0.03, (len * j) / 4 + 0.03, 47.25, 48.35, -0.14, -0.06, FRAME, 'b'); k.wbox('metal', f, 0, len, 48.33, 48.4, -0.15, -0.05, FRAME); }
        }
        // underside, and the planter balcony of the lowest storey
        k.hpoly('stone', cornerQuad(side, a, b, -0.2, OUT), [], BOT, WALL, true);
        const p = line(side, a - 0.2, OUT + 0.55), L = len + 0.4;
        k.wbox('stone', p, 0, L, 12.3, 14.1, -0.6, 0, WALL, '');
        k.wbox('plant', p, 0.3, L - 0.3, 14.0, 14.35, -0.5, -0.12, 0x6c7a4a);
        for (const s of [L * 0.25, L * 0.75]) k.panel('stone', p, s - 0.06, s + 0.06, 13.35, 14.0, 0.01, 0x3a3833);
        for (const e of [[0, a], [1, b]] as const) { // flanks of the projecting bay, where no pier hides them
          const s = e[1], q = line(side, s, 0), dir = DIR[side], n = SIDES[side].n;
          const W2: WallRef = e[0] ? { p0: [q.p0[0] + n[0] * OUT, q.p0[1] + n[1] * OUT], dir: [-n[0], -n[1]] } : { p0: q.p0, dir: n };
          void dir; k.wall(W2, OUT, BOT, 47.15, [], { color: WALL, groundShade: 1 });
        }
      } else {
        bay(k, side, a, b, 0, [...rows, topSill], BOT, 48.6);
        k.hpoly('stone', cornerQuad(side, a, b, -0.2, 0), [], BOT, WALL, true);
      }
      k.wall(line(side, a - HW, 0.06), b - a + 2 * HW, 48.55, TOP, [], { color: GREEN, groundShade: 1 });
    }
    // piers to the ground, orange caps with a drain slot
    for (const s of piers) {
      const w = line(side, s - HW, 0);
      k.wbox('stone', w, 0, 2 * HW, 1, 49.75, -0.6, PIER_OUT, PIER, 'bk');
      k.wbox('stone', w, -0.02, 2 * HW + 0.02, 49.6, 50.25, -0.6, PIER_OUT + 0.02, CAP, 'k');
      if (k.detail === 2) continue;
      k.panel('stone', w, HW - 0.07, HW + 0.07, 48.7, 49.6, PIER_OUT + 0.01, 0x3a3833);
      if (k.detail === 0) for (let y = SILL0 - 0.42; y < 48; y += ROW) for (const g of [0, -0.2]) k.wbox('stone', w, -0.006, 2 * HW + 0.006, y + g - 0.02, y + g + 0.02, 0, PIER_OUT + 0.006, DARK, 'btk');
    }
    // corner bays: one window close to the corner
    const e = piers[piers.length - 1] + HW, L = half - e, long = side === 'E' || side === 'W';
    for (const s of [-half, e]) {
      const w = line(side, s, 0), lo = s < 0;
      const span: UV = long ? [L - 2.15, L - 0.55] : [0.35, L - 0.45];
      const [s0, s1] = lo ? [L - span[1], L - span[0]] : span;
      k.wall(w, L, BOT, 46.05, rows.map((y) => ({ s0, s1, y0: y, y1: y + WIN, panes: [2, 1] as [number, number], depth: 0.42 })), { color: WALL, depth: 0.42, frameColor: FRAME, blinds: 0.35, groundShade: 1 });
      if (k.detail === 0) for (const y of [...rows, rows[7] + ROW]) for (const g of [0.42, 0.62, 1.95]) k.panel('stone', w, 0, L, y - g - 0.02, y - g + 0.02, 0.006, DARK);
      if (k.detail < 2) { // railing of the corner terrace
        k.wbox('metal', w, 0, L, 47.0, 47.07, -0.15, -0.09, FRAME);
        for (let j = 0; j <= 2; j++) k.wbox('metal', w, (L * j) / 2 - 0.03 * (j === 2 ? 2 : j), (L * j) / 2 + 0.03 * (j === 0 ? 2 : 1), 46.05, 47.0, -0.15, -0.09, FRAME);
      }
      // set-back green walls round the corner terrace
      const back = line(side, s, long ? -2.4 : -3.6);
      k.wall(back, L, 45.9, TOP, [], { color: GREEN, groundShade: 1 });
    }
  }
  // corner terraces and soffits
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    const r = (u0: number, u1: number, v0: number, v1: number): UV[] => [[su * u0, sv * v0], [su * u1, sv * v0], [su * u1, sv * v1], [su * u0, sv * v1]];
    k.hpoly('roof', orient(r(15.9, IN_U, 22, IN_V)), [], 46.0, CONC);
    k.hpoly('stone', orient(r(12, IN_U, 20, IN_V)), [], BOT, WALL, true);
  }
  // roof with the well, parapet rim
  const roof: UV[] = [[-16.8, -27], [16.8, -27], [16.8, -23.4], [19.26, -23.4], [19.26, 23.4], [16.8, 23.4], [16.8, 27], [-16.8, 27], [-16.8, 23.4], [-19.26, 23.4], [-19.26, -23.4], [-16.8, -23.4]];
  const well: UV[] = [[-7.8, -10], [6.2, -10], [6.2, 5.2], [-7.8, 5.2]];
  k.hpoly('roof', roof, [well.slice().reverse()], 49.95, ROOF);
  k.box('stone', -8.2, 6.6, 49.9, 50.4, -10.4, -10, GREEN); k.box('stone', -8.2, 6.6, 49.9, 50.4, 5.2, 5.6, GREEN);
  k.box('stone', -8.2, -7.8, 49.9, 50.4, -10, 5.2, GREEN); k.box('stone', 6.2, 6.6, 49.9, 50.4, -10, 5.2, GREEN);
  const inner: [WallRef, number][] = [[{ p0: [-7.8, 5.2], dir: DIR.E }, 15.2], [{ p0: [6.2, -10], dir: DIR.W }, 15.2], [{ p0: [-7.8, -10], dir: DIR.S }, 14], [{ p0: [6.2, 5.2], dir: DIR.N }, 14]];
  for (const [w, L] of inner) k.wall(w, L, 41.8, 49.95, [0, 1].flatMap((r) => [0, 1, 2, 3].map((i) => ({ s0: 0.7 + (i * (L - 0.8)) / 4, s1: 0.7 + (i * (L - 0.8)) / 4 + 2.2, y0: 42.75 + r * ROW, y1: 44.15 + r * ROW, panes: [2, 1] as [number, number] }))), { color: WALL, depth: 0.25, frameColor: FRAME, blinds: 0.3, groundShade: 1 });
  k.hpoly('roof', well, [], 41.8, 0xb08a78);
  k.glassHip(-5.8, 3.6, -8.2, -2.2, 42.2, 1.0, 1.5);
  // penthouses, cooling towers, duct, masts
  const pent = (v0: number, v1: number, low: boolean) => {
    const m = (v0 + v1) / 2, s = Math.sign(m);
    k.box('stone', -14.2, -6, 49.9, 55.4, v0, v1, GREEN);
    k.box('stone', 4, 12.2, 49.9, 55.4, v0, v1, GREEN);
    k.box('stone', -6, 4, 49.9, low ? 52.6 : 55.3, s > 0 ? v0 : v0 + 1, s > 0 ? v1 - 1.2 : v1, GREEN);
    for (const [a, b] of [[-14.2, -6], [4, 12.2]]) k.box('roof', a - 0.08, b + 0.08, 55.4, 55.6, v0 - 0.08, v1 + 0.08, ROOF);
    if (low) k.box('stone', -6, -1, 52, 55.4, v0 + 1, v1, GREEN);
  };
  pent(-21.4, -11.9, true); pent(10.6, 20.4, false);
  if (k.detail < 2) {
    for (const v of [-6.5, 0.3]) { k.box('metal', -14.6, -11.8, 50.3, 53.1, v - 1.9, v + 1.9, 0x55585a); k.box('metal', -14.8, -11.6, 53.1, 53.35, v - 2.1, v + 2.1, 0x8d9190); }
    k.box('metal', 9.6, 11.2, 49.9, 51.9, 0.5, 9, 0xb4b7b4);
    for (const [u, v, h] of [[-13, 11.5, 2.2], [-9, 19, 2.6], [8, -20.5, 3], [-13.4, -20.6, 2.4]]) k.column('metal', u, v, 55.4, 55.4 + h, 0.05, 0.04, 0x777b7d, 5);
  }
}

/** Plan rectangle behind (or in front of) a side between s = a and b. */
function cornerQuad(side: Side, a: number, b: number, o0: number, o1: number): UV[] {
  const p = line(side, a, o0).p0, q = line(side, b, o0).p0, r = line(side, b, o1).p0, s = line(side, a, o1).p0;
  return orient([p, q, r, s]);
}
/** Ring in the winding Kit.hpoly expects (positive area in (u, -v)). */
function orient(r: UV[]): UV[] {
  let A = 0;
  for (let i = 0; i < r.length; i++) { const [a, b] = r[i], [c, d] = r[(i + 1) % r.length]; A += a * -d - c * -b; }
  return A >= 0 ? r : r.slice().reverse();
}

const POD = { u0: -27.3, u1: -19.3, v0: -14.7, v1: 13.1, top: 8.35 };

function base(k: HallKit): void {
  // open ground floor on brick, the lobby walls set back under the tower, dark soffit
  const LU = 14.6, LV = 22.0;
  k.box('stone', -20.2, 20.2, 0.5, FLOOR, -28, 28, WALL, 'b');
  k.hpoly('paving', orient([[-20.2, -28], [20.2, -28], [20.2, 28], [-20.2, 28]]), [], FLOOR + 0.03, BRICK);
  k.hpoly('stone', orient([[-19.2, -27], [19.2, -27], [19.2, 27], [-19.2, 27]]), [], BOT, 0x9a9486, true);
  for (const [w, L] of [[{ p0: [-LU, LV], dir: DIR.S }, 2 * LU], [{ p0: [LU, -LV], dir: DIR.N }, 2 * LU], [{ p0: [LU, LV], dir: DIR.E }, 2 * LV], [{ p0: [-LU, -LV], dir: DIR.W }, 2 * LV]] as [WallRef, number][]) {
    const n = Math.round(L / 6.2), p = L / n;
    k.wall(w, L, FLOOR, BOT, Array.from({ length: n }, (_, i) => i % 3 === 1
      ? { s0: i * p + 0.8, s1: (i + 1) * p - 0.8, y0: FLOOR + 0.05, y1: 10.2, panes: [4, 2] as [number, number], lit: true }
      : { s0: i * p + 0.5, s1: (i + 1) * p - 0.5, y0: 8.3, y1: 11.3, panes: [3, 1] as [number, number], lit: i % 2 === 0 }), { color: 0x9d9788, depth: 0.2, frameColor: FRAME, groundShade: 1 });
  }
  // parapets of the platform where the ground falls away (west notches, south and the north planting)
  const par = (w: WallRef, s0: number, s1: number, y0 = 6.4) => {
    k.wbox('stone', w, s0, s1, y0, 8.3, -0.25, 0.02, WALL, 'b');
    if (k.detail < 2) for (let s = s0 + 0.7; s < s1; s += 1.4) k.panel('stone', w, s - 0.05, s + 0.05, 7.6, 8.15, 0.03, 0x4b4840);
  };
  const S: WallRef = { p0: [-20.2, 28], dir: DIR.S }, Nn: WallRef = { p0: [20.2, -28], dir: DIR.N }, Ww: WallRef = { p0: [-20.2, -28], dir: DIR.W };
  par(S, 0, 40.4);
  par(Nn, 0, 4.9); par(Nn, 10.2, 29.5); par(Nn, 34.8, 40.4);
  par(Ww, 0, 13.3); par(Ww, 41.1, 56);
  // lower level: doors in the two west notches, louvred openings to the south
  const door = (s: number) => {
    k.panel('glass', Ww, s - 1.7, s + 1.7, 2.75, 5.3, 0.03, 0xffffff);
    for (const d of [-1.7, -0.85, 0, 0.85, 1.65]) k.wbox('metal', Ww, s + d - 0.04, s + d + 0.05, 2.75, 5.35, 0.02, 0.1, FRAME, 'k');
    k.wbox('stone', Ww, s - 2.2, s + 2.2, 5.35, 5.8, 0, 1.2, WALL, 'k');
  };
  door(10.0); door(45.5);
  for (const a of [4.5, 10.8, 17.0, 23.2, 29.4]) {
    k.panel('stone', S, a, a + 4.6, 2.9, 6.2, 0.02, 0x4a4842);
    if (k.detail === 0) for (let y = 3.2; y < 6.1; y += 0.3) k.wbox('metal', S, a, a + 4.6, y, y + 0.06, 0.02, 0.08, 0x6c6a62, 'ke');
  }
  // north steps up to the platform
  for (const u of [12.6, -12.0]) for (let i = 0; i < 8; i++) k.box('stone', u - 2.5, u + 2.5, 5.2, FLOOR - i * 0.15, -28.2 - (i + 1) * 0.34, -28.2 - i * 0.34 + 0.01, i % 2 ? 0xaaa498 : CONC);

  // ---- podium terrace towards the glade
  const { u0, u1, v0, v1, top } = POD, L = v1 - v0, wW: WallRef = { p0: [u0, v0], dir: DIR.W };
  const slits = Array.from({ length: 9 }, (_, i) => ({ s0: 1.6 + i * 3.0, s1: 2.15 + i * 3.0, y0: 2.0, y1: 5.5, lit: i % 3 !== 0, depth: 0.5 }));
  k.wall(wW, L, 0.5, top, [...slits, ...Array.from({ length: 4 }, (_, i) => ({ s0: 0.9 + i * 6.75, s1: 6.6 + i * 6.75, y0: 5.95, y1: 6.65, fill: 'blind' as const, depth: 0.3 }))], { color: WALL, depth: 0.5, groundShade: 0.95 });
  k.wbox('stone', wW, 0, L, 1, top, -0.3, -0.29, WALL, 'btke');
  k.wbox('stone', wW, -0.05, L + 0.05, 7.0, 7.12, 0, 0.1, PIER, 'k');
  k.wbox('stone', wW, 0, L, top, top + 0.01, -0.3, 0, PIER, 'bek');
  if (k.detail < 2) for (let s = 0.8; s < L; s += 1.4) k.panel('stone', wW, s - 0.055, s + 0.055, 7.35, 8.2, 0.01, 0x3f3d37);
  for (const [w, len] of [[{ p0: [u0, v1], dir: DIR.S }, u1 - u0], [{ p0: [u1, v0], dir: DIR.N }, u1 - u0]] as [WallRef, number][]) {
    k.wall(w, len, 0.5, top, [], { color: WALL });
    k.wbox('stone', w, 0, len, 7.0, top + 0.01, -0.3, -0.29, WALL, 'btke');
    k.wbox('stone', w, -0.05, len, 7.0, 7.12, 0, 0.1, PIER, 'k');
  }
  // inner faces of the parapets, floor
  k.quad('stone', [u0 + 0.3, FLOOR, v0], [u0 + 0.3, FLOOR, v1], [u0 + 0.3, top, v1], [u0 + 0.3, top, v0], WALL, 0.9);
  k.quad('stone', [u0, FLOOR, v1 - 0.3], [u1, FLOOR, v1 - 0.3], [u1, top, v1 - 0.3], [u0, top, v1 - 0.3], WALL, 0.9);
  k.quad('stone', [u1, FLOOR, v0 + 0.3], [u0, FLOOR, v0 + 0.3], [u0, top, v0 + 0.3], [u1, top, v0 + 0.3], WALL, 0.9);
  for (const [a, b, c, d] of [[u0, u1, v1 - 0.3, v1], [u0, u1, v0, v0 + 0.3]]) k.hpoly('stone', orient([[a, c], [b, c], [b, d], [a, d]]), [], top, PIER);
  k.hpoly('paving', orient([[u0 + 0.3, v0 + 0.3], [u1 - 0.8, v0 + 0.3], [u1 - 0.8, v1 - 0.3], [u0 + 0.3, v1 - 0.3]]), [], FLOOR, BRICK);
  // round tables on the terrace (aerial)
  for (const v of [-9.8, -5.2, 0.6, 5.4, 10]) { k.column('stone', -23.8, v, FLOOR, FLOOR + 0.72, 0.2, 0.2, CONC, 8); k.lathe('stone', -23.8, FLOOR + 0.72, v, [[0, 0], [0.62, 0], [0.62, 0.08], [0, 0.08]], CONC, 12); for (const a of [0, 1.57, 3.14, 4.71]) k.column('stone', -23.8 + Math.cos(a) * 1.05, v + Math.sin(a) * 1.05, FLOOR, FLOOR + 0.45, 0.2, 0.2, CONC, 8); }
  // raised walk over the vent shafts at the foot of the podium
  k.box('stone', -31.2, u0, -4, 1.7, -16.5, 13.4, 0xa39e93);
  if (k.detail === 0) for (let v = -16; v < 13; v += 1.2) k.hpoly('metal', orient([[-30.9, v], [-28.2, v], [-28.2, v + 0.5], [-30.9, v + 0.5]]), [], 1.712, 0x77756d);
}

const evans: Landmark = {
  id: 'evans-hall',
  name: 'Evans Hall',
  replaces: ['Evans Hall'],
  views: [
    { name: 'Evans from Memorial Glade', pos: [-128, 93.6, -96], target: at(0, 25, 0) },
    { name: 'Evans from the south', pos: [-18.4, 100.8, -92.2], target: at(2, 26, 10) },
    { name: 'Evans from the north', pos: at(34, 42, -84), target: at(0, 22, 0) },
  ],
  // the podium terrace is paved: no trees grow through it
  clearTrees: [-10, -4, 2, 8].map((v) => ({ x: F.x(-24, v), z: F.z(-24, v), r: 4.4 })),
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('evans-hall', F, 35, hallMaterials(ctx), (k) => { tower(k); base(k); }, 90, 230);
    const k = new HallKit(F), s = new Solids(ctx, k);
    s.prism([[-19.2, -27], [-19.2, 27], [19.2, 27], [19.2, -27]], BOT, 49.95);
    for (const side of ['S', 'N', 'E', 'W'] as Side[]) {
      const { piers } = SIDES[side];
      for (let i = 0; i + 1 < piers.length; i += 2) s.prism(cornerQuad(side, piers[i], piers[i + 1], 0, OUT), BOT, 47.15);
      for (const p of piers) s.prism(cornerQuad(side, p - HW, p + HW, -0.6, PIER_OUT), 1, 50.25);
    }
    s.box(-14.6, 14.6, -22, 22, FLOOR, BOT);
    s.box(-20.2, 20.2, -28, 28, 0, FLOOR);
    s.box(-14.2, 12.2, -21.4, -11.9, 49, 55.5); s.box(-14.2, 12.2, 10.6, 20.4, 49, 55.5); s.box(-14.8, -11.6, -8.5, 2.3, 49, 53.3);
    // platform and terrace parapets, steps
    s.box(-20.2, 20.2, 27.75, 28, 6, 8.3);
    for (const [a, b] of [[15.3, 20.2], [-9.3, 10], [-20.2, -14.6]]) s.box(a, b, -28, -27.75, 6, 8.3);
    s.box(-20.2, -19.95, -28, -14.7, 6, 8.3); s.box(-20.2, -19.95, 13.1, 28, 6, 8.3);
    for (const u of [12.6, -12.0]) for (let i = 0; i < 8; i++) s.box(u - 2.5, u + 2.5, -28.2 - (i + 1) * 0.34, -28.2 - i * 0.34, 5, FLOOR - i * 0.15);
    const { u0, u1, v0, v1, top } = POD;
    s.box(u0, u1, v0, v1, 0, FLOOR);
    s.box(u0, u0 + 0.3, v0, v1, 0, top); s.box(u0, -20.2, v0, v0 + 0.3, 0, top); s.box(u0, -20.2, v1 - 0.3, v1, 0, top);
    s.box(-31.2, u0, -16.5, 13.4, -4, 1.7);
    return lod;
  },
};

export default evans;
