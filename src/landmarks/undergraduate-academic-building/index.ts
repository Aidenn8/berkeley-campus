/**
 * The Undergraduate Academic Building (LMN Architects, opened August 2026) on the old car park beside Dwinelle Hall: a long
 * bar along Campanile Way whose top two floors stand on steel legs over the west plaza, a lower wing on the side of Dwinelle,
 * both with open timber galleries on the court, and a lecture hall with curved walls whose roof is the planted court.
 *
 * Evidence
 * - Plan: the architects' floor plans of levels 1, 2 and 4 (2023), one unit 0.0598 m by their scale bar, laid on OSM
 *   w1460053154 (see `M`). Bays of 2.44 m, 27 along the bar.
 * - Heights over the ground floor (72.7 m): edge of level 2 and 3, underside of the raised floors and roof edge from two
 *   photos of the west front with the plan laid over them (roof 72 ft in the campus report); level 2 lies 14 ft over level 1 (campus environmental report, addendum 3).
 * - Looks: photos by Berkeleyside (west front and north side from the lawn, September 2026) and UC Berkeley News (west front,
 *   south end of the wing with its steps and ramp, August 2026); the court and its planting by the architects' views.
 * Approximate: the north and east fronts below the fourth floor (views, not photos), the plant on the roof (satellite picture
 * during the works), doors in the galleries, furniture. Nothing is modelled inside.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, hash, lettering, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { edges, plant, rail, sheet } from '../north/flat';
import { flight, rect, tint } from '../north/parts';
import { along, bays, guard, lites, oval, smooth, tube, tuft } from '../newer/parts';

const BASE = 72.7, F = new Frame(-343.87, 119.74, (-16.63 * Math.PI) / 180, BASE), S = 0.05976;
const X = (x: number): number => (x - 865.5) * S, Y = (y: number): number => (y - 165) * S;
/** Units of the floor plans (1800 wide) to metres in the frame: u east along the bar, v south. */
const M = (x: number, y: number): UV => [X(x), Y(y)];
const Q = (...p: [number, number][]): UV[] => p.map(([x, y]) => M(x, y));
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const L2 = 4.3, L3 = 8.8, SOFFIT = 12.9, L4 = 14.25, L5 = 18.2, TOP = 22.6, WING = 13.4, PARAPET = L2 + 1.1;
const CREAM = 0xd9cfbc, STEEL = 0x989a8f, TIMBER = 0xb58d63, DARK = 0x232527, WALL = 0xcfc8ba, ROOFING = 0xc3c1bb, PAVE = 0x8f8f8d, CLAD = 0x968b7c, GALV = 0xa9adae;
const UW = X(318), UE = X(1413), V1 = Y(440), LEG = X(583), CORE = X(613), BACK = Y(372), BAY = 40.8 * S;
const WW = X(1112), WB = X(1170), WE = X(1380), WN = Y(495), WS = Y(1135);
const FINS = Array.from({ length: 13 }, (_, i) => X(583 + 40.8 * i)), WFINS = Array.from({ length: 16 }, (_, i) => Y(500 + 40.85 * i));

/** The lecture hall: top edge of its curved wall, and the glass set back under it at the doors. */
const CURVE = smooth(Q([715, 493], [690, 497], [660, 512], [632, 535], [612, 565], [600, 598], [593, 640], [594, 680], [602, 715], [614, 747], [634, 785], [658, 830], [675, 875], [690, 925], [704, 975], [716, 1000], [732, 1012]), 1.02);
const DOOR = [4, 17] as const;
const GLASS = smooth([CURVE[DOOR[0]], ...Q([668, 548], [648, 582], [634, 620], [627, 660], [626, 700]), CURVE[DOOR[1]]], 1.3);
const HALL: UV[] = [M(1112, 1012), [WW, Y(493)], ...CURVE];

/** The side of a recess at s, seen from both sides. */
function reveal(k: HallKit, w: WallRef, s: number, y0: number, y1: number, o0: number, o1: number, color: number): void {
  const a = along(w, s, o0), b = along(w, s, o1), q: V3[] = [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]];
  k.poly('stone', q, color, 0.88); k.poly('stone', q.slice().reverse(), color, 0.88);
}

/** Cream front in bays: upright ribs, a band at each floor, in every bay a window beside a plain panel. */
function cream(k: HallKit, w: WallRef, s0: number, n: number, rows: [number, number][], o: { share?: number; lit?: number; shade?: boolean; solid?: (i: number) => boolean; low?: number } = {}): void {
  const s1 = s0 + n * BAY, lo = o.low ?? rows[0][0], hi = rows[rows.length - 1][1];
  rows.forEach(([y0, y1], r) => {
    bays(k, w, s0, s1, n, y0 + 0.16, y1 - 0.16, (i) => (o.solid?.(i) ? 0 : (o.share ?? 0.46)), { panel: tint(CREAM, 0.97), frame: DARK, out: 0.03, rows: y1 - y0 > 4.2 ? [0.3, 0.84] : [0.2], lit: o.lit ?? 0.35, deep: 0.24 });
    k.wbox('stone', w, s0, s1, y0 - (r ? 0.16 : 0), y0 + 0.16, -0.26, 0.16, CREAM, 'ek');
    if (o.shade && k.detail < 2) for (let i = 0; i < n; i++) { // two dark blades over each window
      const a = s0 + i * BAY + 0.12, b = a + (o.share ?? 0.46) * BAY - 0.1;
      for (const y of k.detail ? [y1 - 0.4] : [y1 - 0.36, y1 - 0.92]) k.wbox('stone', w, a, b, y, y + 0.09, -0.05, 0.62, DARK, 'k');
    }
  });
  k.wbox('stone', w, s0, s1, hi - 0.16, hi, -0.26, 0.16, CREAM, 'ek');
  if (lo < rows[0][0]) k.panel('stone', w, s0, s1, lo, rows[0][0], 0, CREAM, 0.94);
  for (let i = 0; i <= n; i += k.detail === 2 ? 3 : 1) k.wbox('stone', w, s0 + i * BAY - 0.21, s0 + i * BAY + 0.21, lo, hi, 0, 0.3, CREAM, 'btk');
}

/** Top floors of the bar: cream box open to the west. */
function top(k: HallKit): void {
  const near = k.detail === 0, rows: [number, number][] = [[L4, L5], [L5, TOP]];
  const N = wallAB([UE, 0], [UW, 0]), So = wallAB([UW, V1], [UE, V1]), W = wallAB([UW, 0], [UW, V1]), E = wallAB([UE, V1], [UE, 0]), n = 27, e = (N.len - n * BAY) / 2;
  cream(k, N.w, e, n, rows); cream(k, So.w, e, n, rows, { shade: true });
  for (const [w, len] of [[N.w, N.len], [So.w, So.len]] as const) for (const [a, b] of [[0, e - 0.2], [len - e + 0.2, len]]) if (b > a) k.panel('stone', w, a, b, L4, TOP, 0.02, CREAM);
  // west: a deep frame, glass over two floors with dark blades, a plain panel at the south end
  const g0 = 0.42, g1 = 11.95, w = W.w;
  k.wbox('stone', w, -0.3, g0, L4 - 0.02, TOP, -0.5, 0.3, CREAM, 'kb'); k.wbox('stone', w, W.len - 0.5, W.len + 0.3, L4 - 0.02, TOP, -0.5, 0.3, CREAM, 'kb');
  k.wbox('stone', w, g0, W.len - 0.5, L4 - 0.02, L4 + 0.38, -0.5, 0.34, CREAM, 'ek'); k.wbox('stone', w, g0, W.len - 0.5, TOP - 0.38, TOP, -0.5, 0.3, CREAM, 'ek');
  k.panel('stone', w, g0, g1 + 0.1, TOP - 1.1, TOP - 0.38, -0.3, CREAM, 0.9); k.panel('stone', w, g1 + 0.06, W.len - 0.5, L4 + 0.38, TOP - 0.38, -0.12, CREAM, 0.98);
  reveal(k, w, g1 + 0.06, L4 + 0.38, TOP - 0.38, -0.5, -0.12, CREAM);
  if (near) { const m = (g1 + W.len - 0.5) / 2; k.panel('stone', w, m - 0.015, m + 0.015, L4 + 0.4, TOP - 0.4, -0.11, CREAM, 0.72); k.panel('stone', w, g1 + 0.1, W.len - 0.5, L5 + 0.1, L5 + 0.13, -0.11, CREAM, 0.72); }
  const path = Array.from({ length: 10 }, (_, i) => along(w, g0 + ((g1 - g0) * i) / 9, -0.4));
  for (const [y0, y1] of [[L4 + 0.38, L5 - 0.12], [L5 - 0.12, TOP - 1.1]] as const) {
    lites(k, path, y0, y1, { frame: DARK, lit: 'mixed', rows: [0.62, 0.86] });
    for (const y of [y1 - 0.14, y1 - 1.02]) if (k.detail < 2) { k.wbox('stone', w, g0 - 0.05, g1 + 0.2, y - 0.05, y + 0.1, 0.05, 0.75, DARK, 'k'); if (near) for (const p of path.slice(1, -1)) { const s = (p[1] - W.w.p0[1]) / W.w.dir[1]; k.wbox('stone', w, s - 0.04, s + 0.04, y - 0.04, y + 0.08, -0.38, 0.05, DARK, 'ke'); } }
  }
  // east: plain but for two windows to a floor
  k.panel('stone', E.w, 0, E.len, -1, TOP, 0, CREAM);
  for (const [y0, y1] of [[L2 + 0.6, L3 - 0.5], [L3 + 0.6, SOFFIT], [L4 + 0.6, L5 - 0.5], [L5 + 0.5, TOP - 0.8]] as const) for (const s of [7.1, 10.4]) { if (near) k.panel('stone', E.w, s - 0.08, s + 1.68, y0 - 0.08, y1 + 0.08, 0.03, DARK); k.panel('glass', E.w, s, s + 1.6, y0, y1, 0.05, 0xffffff); }
  if (near) for (const y of [L2, L3, L4, L5]) k.panel('stone', E.w, 0, E.len, y - 0.015, y + 0.015, 0.01, CREAM, 0.72);
  k.wbox('stone', E.w, -0.2, 0.5, -1, TOP, 0, 0.2, CREAM, 'kbt'); k.wbox('stone', E.w, E.len - 0.5, E.len + 0.2, -1, TOP, 0, 0.2, CREAM, 'kbt');
  // roof
  const deck = rect(UW + 0.35, UE - 0.35, 0.35, V1 - 0.35).reverse(), rim = rect(UW - 0.3, UE + 0.2, -0.3, V1 + 0.3).reverse();
  k.hpoly('stone', deck, [], TOP - 0.5, ROOFING);
  rim.forEach((p, i) => { const j = (i + 1) % 4, q = rim[j], a = deck[i], b = deck[j]; k.upPoly('stone', [[p[0], TOP, p[1]], [q[0], TOP, q[1]], [b[0], TOP, b[1]], [a[0], TOP, a[1]]], CREAM, 1.04); k.quad('stone', [b[0], TOP - 0.5, b[1]], [a[0], TOP - 0.5, a[1]], [a[0], TOP, a[1]], [b[0], TOP, b[1]], CREAM, 0.92); });
  if (near) for (const f of [N, So, W]) rail(k, f.w, 0.2, f.len - 0.2, TOP, 0.6, -0.15, GALV, 2);
  plant(k, X(596), X(690), Y(228), Y(345), TOP - 0.5, TOP + 2.7, 0xcbc6ba, 0); plant(k, X(730), X(1060), Y(235), Y(335), TOP - 0.5, TOP + 1.1, 0xa8a9a6, 0.4); plant(k, X(1085), X(1180), Y(240), Y(330), TOP - 0.5, TOP + 1.5, 0xc9c6bd, 0);
  if (k.detail < 2) for (const [a, b, c, d] of [[345, 250, 385, 300], [400, 320, 470, 350], [1230, 220, 1290, 270], [1320, 330, 1350, 360]] as const) k.box('stone', X(a), X(c), TOP - 0.5, TOP + 0.5, Y(b), Y(d), 0xb4b5b2, 'b');
}

/** Steel legs, braces and edge beam under the west end. */
function legs(k: HallKit, g: (u: number, v: number) => number): void {
  const x0 = UW + 0.1, x1 = LEG, y0 = 0.12, y1 = V1 - 0.12;
  k.hpoly('stone', rect(UW - 0.2, X(568), -0.2, V1 + 0.2).reverse(), [], L4 - 0.02, tint(CREAM, 0.8), true);
  k.hpoly('stone', rect(x0, x1, y0, y1).reverse(), [], SOFFIT, 0xc9c0ad, true);
  for (const { w, len } of [wallAB([x1, y0], [x0, y0]), wallAB([x0, y0], [x0, y1]), wallAB([x0, y1], [x1, y1])]) {
    k.panel('stone', w, 0, len, SOFFIT, L4, 0, STEEL);
    if (k.detail === 0) for (let s = 2.7; s < len - 1; s += 2.7) k.panel('stone', w, s - 0.012, s + 0.012, SOFFIT, L4, 0.012, STEEL, 0.6);
  }
  if (k.detail === 0) for (let s = 1; s < 6; s++) { const v = (V1 * s) / 6; k.hpoly('stone', rect(x0 + 0.3, x1 - 0.2, v - 0.012, v + 0.012).reverse(), [], SOFFIT - 0.005, tint(0xc9c0ad, 0.7), true); for (const u of [X(390), X(450), X(510)]) k.hpoly('stone', oval([u, v - 1.3], 0.11, 0.11, 0, 8), [], SOFFIT - 0.01, 0xfff0d0, true); }
  for (const x of [338, 562]) {
    const u = X(x), mid = Y(302);
    for (const y of [177, 430]) {
      const v = Y(y), n = y < 300 ? 1 : -1, lo = Math.min(0, g(u, v)) - 0.6;
      k.box('stone', u - 0.37, u + 0.37, lo, SOFFIT, v - 0.37, v + 0.37, STEEL, 'bt');
      if (k.detail === 0) for (const h of [2.6, 5.9, 9.2, 12.0]) k.box('stone', u - 0.38, u + 0.38, h, h + 0.02, v - 0.38, v + 0.38, tint(STEEL, 0.6), 'bt');
      // round brace from a concrete block beside the leg up to the middle of the beam
      const foot: V3 = [u, 1.15, v + n * 1.35], head: V3 = [u, SOFFIT - 0.35, mid - n * 0.55];
      tube(k, foot, head, 0.3, k.detail === 0 ? 14 : k.detail === 1 ? 8 : 4, 0xb1ad9c);
      if (k.detail < 2) { k.box('stone', u - 0.45, u + 0.45, lo, 0.6, v + n * 0.38, v + n * 1.75, 0xb2ada0, 'b'); k.box('stone', u - 0.12, u + 0.12, 0.55, 1.2, v + n * 1.0, v + n * 1.5, 0xb1ad9c, 'b'); k.box('stone', u - 0.16, u + 0.16, SOFFIT - 0.55, SOFFIT, mid - 0.75, mid + 0.75, 0xb1ad9c, 't'); }
    }
  }
}

/** The bar below: cream to the north, galleries with timber to the south and west. */
function bar(k: HallKit, g: (u: number, v: number) => number): void {
  const near = k.detail === 0, N = wallAB([UE, 0], [LEG, 0]), n = 25, e = N.len - n * BAY;
  const low = Math.min(...[0, 0.25, 0.5, 0.75, 1].map((t) => g(UE + (LEG - UE) * t, -0.5))) - 0.6;
  cream(k, N.w, e, n, [[0.1, L2], [L2, L3], [L3, L4]], { share: 0.5, low, solid: (i) => i > 19 });
  k.panel('stone', N.w, 0, e, low, L4, 0.02, CREAM);
  // core wall on the west, behind two open decks
  const W = wallAB([CORE, 0], [CORE, BACK]);
  k.panel('stone', W.w, 0, W.len, -0.4, SOFFIT, 0, WALL);
  if (k.detail < 2) for (const [y, s] of [[0, 3.4], [0, 5.2], [L2, 4.2], [L2, 6.1], [L3, 4.6]] as const) { k.panel('stone', W.w, s - 0.08, s + 1.18, y, y + 2.45, 0.02, 0x9d978b); k.panel('stone', W.w, s, s + 1.1, y, y + 2.35, 0.035, y ? 0x55595b : 0xb1ab92); }
  // decks: dark edge, deep timber beam under it
  const UE2 = X(1385), T = [WW, X(1378)];
  for (const y of [L2, L3]) {
    k.hpoly('stone', rect(X(566), UE2, BACK - 0.02, V1 - 0.1).reverse(), [], y, 0xa7a39b); k.hpoly('stone', rect(X(566), CORE + 0.02, 0.3, BACK).reverse(), [], y, 0xa7a39b);
    k.hpoly('stone', rect(T[0], T[1], V1 - 0.1, WN).reverse(), [], y, 0xa7a39b);
    k.hpoly('stone', rect(X(566), UE2, BACK - 0.02, V1 - 0.1).reverse(), [], y - 0.45, TIMBER, true); k.hpoly('stone', rect(X(566), CORE + 0.02, 0.3, BACK).reverse(), [], y - 0.45, TIMBER, true);
    k.hpoly('stone', rect(T[0], T[1], V1 - 0.1, WN).reverse(), [], y - 0.45, TIMBER, true);
    const west = wallAB([X(566), 0.3], [X(566), V1 - 0.1]), south = wallAB([X(566), V1 - 0.1], [WW, V1 - 0.1]);
    k.wbox('stone', west.w, 0, west.len, y - 1.25, y - 0.14, -0.22, -0.02, TIMBER, ''); k.panel('stone', west.w, 0, west.len, y - 0.14, y + 0.06, 0.03, DARK);
    k.panel('stone', south.w, 0, south.len, y - 0.5, y - 0.14, -0.02, TIMBER, 0.95); k.panel('stone', south.w, 0, south.len, y - 0.14, y + 0.06, 0.02, DARK);
    if (near) { rail(k, west.w, 0.1, west.len, y, 1.07, -0.08, GALV, 4); rail(k, south.w, 0.1, y === L2 ? X(705) - X(566) : X(905) - X(566), y, 1.07, -0.08, GALV, 4); if (y === L2) rail(k, south.w, X(748) - X(566), X(912) - X(566), y, 1.07, -0.08, GALV, 4); else rail(k, south.w, X(992) - X(566), south.len, y, 1.07, -0.08, GALV, 4); }
  }
  k.hpoly('stone', rect(LEG, UE2, BACK - 0.02, V1).reverse(), [], SOFFIT, TIMBER, true); k.hpoly('stone', rect(X(566), CORE + 0.05, 0.1, BACK + 0.02).reverse(), [], SOFFIT - 0.02, 0xc9c0ad, true);
  const So = wallAB([LEG, V1], [UE, V1]);
  k.wbox('stone', So.w, 0, WW - LEG + 3.6, SOFFIT, L4 + 0.1, -0.2, 0.18, CREAM, 'ekt');
  // back wall of the galleries with the doors of the rooms
  const B = wallAB([CORE, BACK], [UE2, BACK]);
  for (const [y0, y1] of [[0, L2 - 0.45], [L2, L3 - 0.45], [L3, SOFFIT]] as const) {
    bays(k, B.w, 0, B.len, 13, y0, y1 - 0.75, (i) => (i < 2 ? 0 : 0.34), { panel: WALL, frame: DARK, out: 0.02, lit: 0.55 });
    k.panel('stone', B.w, 0, B.len, y1 - 0.75, y1, 0.02, WALL, 0.92);
  }
  // cream ribs with a timber post behind each, beams across
  for (const u of FINS) {
    k.box('stone', u - 0.17, u + 0.17, -0.6, SOFFIT, V1 - 0.62, V1 + 0.1, CREAM, 'bt');
    if (k.detail < 2) k.box('stone', u - 0.15, u + 0.15, -0.4, SOFFIT, V1 - 1.1, V1 - 0.62, TIMBER, 'bt');
    if (near) for (const y of [L2, L3, SOFFIT + 0.45]) k.box('stone', u - 0.13, u + 0.13, y - 0.95, y - 0.45, BACK, V1 - 0.62, tint(TIMBER, 0.97), 'te');
  }
  // end wall and the glazed east door hall
  const E = wallAB([X(1378), WN], [X(1378), V1]);
  for (const [y0, y1] of [[L2, L3 - 0.45], [L3, WING]] as const) lites(k, [0, 1, 2].map((i) => along(E.w, (E.len * i) / 2)), y0, y1, { frame: DARK, lit: 'mixed', rows: [0.55] });
  k.panel('stone', E.w, 0, E.len, -1, L2, 0, CREAM); k.panel('stone', E.w, 0, E.len, L3 - 0.45, L3, 0.02, DARK);
  k.box('stone', X(1383), X(1400), -0.4, SOFFIT, BACK, V1, WALL, 'bt');
}

/** Between the bar and the lecture hall: bridges on level 2, the stair down to level 1, a steel stair up to level 3. */
function gap(k: HallKit): void {
  const v0 = V1 - 0.1, v1 = Y(495), low = wallAB([X(1110), Y(493)], [X(715), Y(493)]);
  k.panel('stone', low.w, 0, low.len, -0.6, PARAPET - 0.9, 0, CLAD, 0.9);
  for (const [a, b] of [[705, 747], [912, 992], [1082, 1113]] as const) { const r = rect(X(a), X(b), v0, v1); sheet(k, r.map(([u, v]) => [u, L2, v] as V3), 0xa7a39b, 0.4, 0.8); if (k.detail === 0) for (const x of [a, b]) if (x !== 992 && x < 1100) guard(k, [[X(x), L2, v0], [X(x), L2, v1]], GALV); }
  if (k.detail < 2) {
    flight(k, [M(752, 489), M(752, 446)], [M(908, 489), M(908, 446)], 0, L2, 26, 0xb9b5ac);
    flight(k, [M(1084, 449), M(1084, 487)], [M(992, 449), M(992, 487)], L2, L3, 26, 0x9ea2a2);
    sheet(k, rect(X(905), X(992), v0, Y(489)).map(([u, v]) => [u, L3, v] as V3), 0x9ea2a2, 0.3, 0.7);
    for (const y of [447, 489]) tube(k, [X(1084), L2 - 0.1, Y(y)], [X(992), L3 - 0.1, Y(y)], 0.16, 4, GALV);
    if (k.detail === 0) { for (const y of [447, 489]) { guard(k, [[X(1084), L2 + 0.15, Y(y)], [X(992), L3 + 0.15, Y(y)]], GALV); guard(k, [[X(752), 0.15, Y(y)], [X(908), L2 + 0.15, Y(y)]], GALV, 1.0, 3); } guard(k, [[X(992), L3, Y(489)], [X(905), L3, Y(489)], [X(905), L3, v0]], GALV); }
  }
}

/** The wing on the side of Dwinelle Hall: two floors over the court, open gallery to the west. */
function wing(k: HallKit, g: (u: number, v: number) => number): void {
  const near = k.detail === 0, GS = Y(1122);
  // gallery floors, ceilings, ribs
  k.hpoly('stone', rect(WW, WB, V1, GS).reverse(), [], L2 + 0.01, 0xa7a39b);
  k.hpoly('stone', rect(WW, WB + 0.02, WN, GS).reverse(), [], L3, 0xa7a39b); k.hpoly('stone', rect(WW, WB + 0.02, WN, GS).reverse(), [], L3 - 0.45, TIMBER, true); k.hpoly('stone', rect(WW, WE, V1, GS).reverse(), [], WING - 0.6, TIMBER, true);
  const west = wallAB([WW, V1], [WW, GS]), end = wallAB([WW, GS], [WB, GS]);
  k.panel('stone', west.w, 0, west.len, L3 - 0.45, L3 - 0.14, 0, TIMBER, 0.95); k.panel('stone', west.w, 0, west.len, L3 - 0.14, L3 + 0.06, 0.03, DARK);
  k.panel('stone', end.w, 0, end.len, L3 - 0.45, L3 - 0.14, 0, CREAM, 0.95); k.panel('stone', end.w, 0, end.len, L3 - 0.14, L3 + 0.06, 0.03, DARK);
  if (near) { rail(k, west.w, 0.3, Y(812) - V1, L3, 1.07, -0.1, GALV, 4); rail(k, west.w, Y(870) - V1, west.len, L3, 1.07, -0.1, GALV, 4); rail(k, end.w, 0, end.len, L3, 1.07, -0.1, GALV, 5); }
  for (const v of WFINS) {
    k.box('stone', WW - 0.12, WW + 0.6, Math.min(0, g(WW, v)) - 0.6, WING - 0.5, v - 0.17, v + 0.17, CREAM, 'bt');
    if (k.detail < 2) k.box('stone', WW + 0.6, WW + 1.05, L2, WING - 0.6, v - 0.15, v + 0.15, TIMBER, 'bt');
    if (near) for (const y of [L3 - 0.45, WING - 0.6]) k.box('stone', WW + 0.6, WB, y - 0.5, y, v - 0.13, v + 0.13, tint(TIMBER, 0.97), 'te');
  }
  const under = wallAB([WW, Y(1012)], [WW, GS]); k.panel('stone', under.w, 0, under.len, -0.5, L2, 0, CREAM, 0.9); k.panel('stone', end.w, 0, end.len, -0.5, L2, 0, CREAM, 0.95);
  // rooms behind
  const B = wallAB([WB, WN], [WB, GS]);
  for (const [y0, y1] of [[L2, L3 - 0.45], [L3, WING - 0.6]] as const) { bays(k, B.w, 0, B.len, 10, y0, y1 - 0.75, (i) => (i % 5 === 4 ? 0 : 0.36), { panel: WALL, frame: DARK, out: 0.02, lit: 0.55 }); k.panel('stone', B.w, 0, B.len, y1 - 0.75, y1, 0.02, WALL, 0.92); }
  const nw = wallAB([WE, WN], [WB, WN]); k.panel('stone', nw.w, 0, nw.len, L2, WING, 0, WALL);
  // south end: plain wall, then tall glass with dark blades in a deep frame
  const So = wallAB([WB - 0.1, WS], [WE + 0.15, WS]), lo = Math.min(g(WB, WS + 0.6), g(WE, WS + 0.6)) - 0.6, g0 = X(1232) - WB, g1 = So.len - 0.45, w = So.w;
  k.wbox('stone', w, 0, 1.0, lo, WING, -0.9, 0.0, CREAM, 'kb'); k.panel('stone', w, 1.0, g0, lo, WING - 0.35, -0.2, CREAM, 0.98); reveal(k, w, g0, L2 + 0.1, WING - 0.35, -0.6, -0.2, CREAM);
  k.wbox('stone', w, 0, So.len, WING - 0.35, WING, -0.9, 0.06, CREAM, 'k'); k.wbox('stone', w, g1, So.len, lo, WING - 0.35, -0.9, 0, CREAM, 'kbt'); k.panel('stone', w, g0, g1, lo, L2 + 0.1, -0.22, CREAM, 0.95);
  if (k.detail < 2) k.hpoly('stone', [along(w, g0, -0.22), along(w, g1, -0.22), along(w, g1, -0.6), along(w, g0, -0.6)], [], L2 + 0.1, CREAM);
  const path = Array.from({ length: 7 }, (_, i) => along(w, g0 + ((g1 - g0) * i) / 6, -0.55));
  for (const [y0, y1] of [[L2 + 0.1, L3 - 0.1], [L3 - 0.1, WING - 1.0]] as const) {
    lites(k, path, y0, y1, { frame: DARK, lit: 'mixed', rows: [0.36, 0.84] });
    for (const y of [y1 - 0.1, y1 - 0.95]) if (k.detail < 2) k.wbox('stone', w, g0 + 0.02, g1 - 0.02, y - 0.08, y + 0.1, -0.1, 0.5, DARK, 'k');
  }
  k.panel('stone', w, g0, g1, WING - 1.0, WING - 0.35, -0.5, CREAM, 0.9);
  // east front: a window beside a panel in every bay, as on the bar
  const E = wallAB([WE, WS - 0.5], [WE, WN]), n = 15, e = (E.len - n * BAY) / 2, low = Math.min(...[0, 0.3, 0.6, 1].map((t) => g(WE + 0.5, WS + (WN - WS) * t))) - 0.6;
  cream(k, E.w, e, n, [[L2, L3], [L3, WING - 0.1]], { share: 0.5, low });
  for (const [a, b] of [[0, e - 0.2], [E.len - e + 0.2, E.len]]) k.panel('stone', E.w, a, b, low, WING, 0.02, CREAM);
  // roofs: the gallery's is a little lower
  const R = rect(WB - 0.1, WE + 0.15, V1 + 0.05, WS).reverse(), D = rect(WB + 0.3, WE - 0.25, V1 + 0.05, WS - 0.4).reverse(), low2 = WING - 0.12;
  k.hpoly('stone', D, [], WING - 0.35, ROOFING); k.hpoly('stone', R, [D.slice().reverse()], WING, CREAM);
  D.forEach((a, i) => { const b = D[(i + 1) % 4]; k.quad('stone', [b[0], WING - 0.35, b[1]], [a[0], WING - 0.35, a[1]], [a[0], WING, a[1]], [b[0], WING, b[1]], CREAM, 0.9); });
  const wr = wallAB([WB - 0.1, V1], [WB - 0.1, WS]); k.panel('stone', wr.w, 0, wr.len, low2, WING, 0, CREAM);
  k.hpoly('stone', rect(WW - 0.25, WB - 0.1, V1, GS + 0.2).reverse(), [], low2, tint(CREAM, 0.98));
  const fw = wallAB([WW - 0.25, V1], [WW - 0.25, GS + 0.2]), fs = wallAB([WW - 0.25, GS + 0.2], [WB, GS + 0.2]);
  for (const f of [fw, fs]) { k.panel('stone', f.w, 0, f.len, WING - 0.62, low2, 0, CREAM); k.panel('stone', f.w, 0, f.len, WING - 0.62, low2, -0.3, CREAM, 0.7); }
  k.hpoly('stone', rect(WW - 0.25, WW + 0.05, V1, GS + 0.2).reverse(), [], WING - 0.62, tint(CREAM, 0.8), true);
  if (k.detail < 2) for (const [a, b] of [[1210, 660], [1210, 960]] as const) k.box('stone', X(a), X(a + 18), WING - 0.35, WING + 0.45, Y(b), Y(b + 32), 0xb4b5b2, 'b');
  if (near) { lettering(k, B.w, B.len - 1.6, L2 + 2.3, 'UNDERGRADUATE', 0.2, DARK, 0.05, 0.16); lettering(k, B.w, B.len - 1.6, L2 + 1.98, 'ACADEMIC BUILDING', 0.2, DARK, 0.05, 0.16); }
}

/** The lecture hall and the court on its roof. */
function hall(k: HallKit, g: (u: number, v: number) => number): void {
  const near = k.detail === 0, s = [1, 1, 2][k.detail], H = 3.25;
  const p = CURVE, clad = (a: UV, b: UV, y0: number, y1: number, i: number) => { const { w, len } = wallAB(a, b); if (!near) { k.panel('stone', w, 0, len, y0, y1, 0, CLAD, 0.95 + 0.06 * hash(i, 3)); return; } const c = 0.35 + 0.3 * hash(i, 5), m = y0 < 1 ? 1.2 + 2.6 * hash(i, 8) : 9; for (const [x, y, t] of [[0, c * len, 1], [c * len, len, 2]] as const) { const f = 0.92 + 0.1 * hash(i, t); k.panel('stone', w, x, y, y0, Math.min(y1, m), 0, CLAD, f); if (m < y1) k.panel('stone', w, x, y, m, y1, 0, CLAD, f + 0.05 * (hash(i, t, 4) - 0.5)); k.panel('stone', w, x, x + 0.02, y0, y1, 0.008, CLAD, 0.62); } };
  const line = [...p, M(1112, 1012)];
  for (let i = 0; i + 1 < line.length; i += i < p.length - 1 ? s : 1) {
    const j = i < p.length - 1 ? Math.min(p.length - 1, i + s) : i + 1, a = line[i], b = line[j], over = i >= DOOR[0] && i < DOOR[1];
    if (j < p.length) clad(a, b, over ? H : Math.min(0, g(...a), g(...b)) - 0.5, PARAPET, i);
    else { const { w, len } = wallAB(a, b), m = near ? 24 : 1; for (let q = 0; q < m; q++) k.panel('stone', w, (q * len) / m, ((q + 1) * len) / m - (near ? 0.02 : 0), -0.4, L2 + 0.1, 0, CLAD, 0.92 + 0.1 * hash(q)); if (near) k.panel('stone', w, 0, len, -0.4, L2 + 0.1, -0.01, CLAD, 0.6); if (k.detail < 2) k.upPoly('stone', [[a[0], L2 + 0.1, a[1]], [b[0], L2 + 0.1, b[1]], [b[0], L2 + 0.1, b[1] - 0.3], [a[0], L2 + 0.1, a[1] - 0.3]], CLAD); }
    if (j < p.length) { // inner side and cap of the parapet
      const n = (q: UV, i0: number): UV => { const { w } = wallAB(p[Math.max(0, i0 - 1)], p[Math.min(p.length - 1, i0 + 1)]); return [q[0] + w.dir[1] * 0.3, q[1] - w.dir[0] * 0.3]; }, c = n(a, i), d = n(b, j);
      k.quad('stone', [d[0], L2, d[1]], [c[0], L2, c[1]], [c[0], PARAPET, c[1]], [d[0], PARAPET, d[1]], CLAD, 0.95); k.upPoly('stone', [[a[0], PARAPET, a[1]], [b[0], PARAPET, b[1]], [d[0], PARAPET, d[1]], [c[0], PARAPET, c[1]]], 0x6f6a61);
    }
  }
  // doors: dark glass set back in a black frame
  const rec = p.slice(DOOR[0], DOOR[1] + 1);
  k.hpoly('stone', [...GLASS, ...rec.slice().reverse()].reverse(), [], H, 0x5a554d, true); k.hpoly('stone', [...GLASS, ...rec.slice().reverse()].reverse(), [], H, 0x5a554d, false);
  lites(k, GLASS, 0, H, { frame: 0x17191a, lit: 'mixed', rows: [0.7] });
  if (near) for (let i = 3; i < 7; i++) { const { w, len } = wallAB(GLASS[i], GLASS[i + 1]); for (const [a, b] of [[0.06, len / 2 - 0.02], [len / 2 + 0.02, len - 0.06]]) { k.wbox('stone', w, a, b, 0.05, 0.2, -0.05, 0.02, 0x17191a, 'k'); k.wbox('stone', w, (a + b) / 2 + (a < 0.1 ? 0.2 : -0.2) - 0.02, (a + b) / 2 + (a < 0.1 ? 0.2 : -0.2) + 0.02, 0.8, 1.3, 0.02, 0.08, GALV, 'k'); } }
  // court
  k.hpoly('stone', HALL, [], L2, PAVE);
  const bed = (r: UV[], h: number, c: number, kerb: number, grass: number): void => {
    for (const e of edges(r)) k.panel('stone', e.w, 0, e.len, L2, L2 + h, 0, kerb, 0.95);
    k.hpoly('stone', r, [], L2 + h, c);
    if (!near) return;
    const us = r.map((q) => q[0]), vs = r.map((q) => q[1]), [a, b, d, f] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    for (let i = 0; i < grass; i++) { const u = a + (b - a) * hash(i, a), v = d + (f - d) * hash(i, d, 2); let on = false; for (let x = 0, y = r.length - 1; x < r.length; y = x++) if (r[x][1] > v !== r[y][1] > v && u < ((r[y][0] - r[x][0]) * (v - r[x][1])) / (r[y][1] - r[x][1]) + r[x][0]) on = !on; if (on) { const t = hash(i, 11); tuft(k, u, L2 + h - 0.06, v, 0.42 + 0.22 * t, t < 0.45 ? 0x7f8646 : t < 0.8 ? 0x6b7c40 : 0x968c50, 4); } }
  };
  const inner = (q: [number, number][], step = 1.1) => smooth(Q(...q), step), GRASS = 0x7d8048, KERB = 0x6d665b;
  bed([...inner([[762, 612], [748, 590], [745, 575], [765, 558], [800, 547], [850, 541], [912, 550]]), M(820, 665)].reverse(), 0.4, GRASS, KERB, 70);
  bed([...inner([[940, 564], [985, 605], [1015, 665], [1022, 710], [1018, 755], [1004, 785], [988, 788], [972, 782]]), M(845, 680)].reverse(), 0.4, GRASS, KERB, 130);
  bed(oval(M(801, 858), 4.9, 3.3, 28, near ? 28 : 14), 0.42, GRASS, 0x3f3a34, 110);
  bed([...inner([[797, 1006], [840, 970], [890, 935], [965, 902], [1030, 895], [1098, 898]], 1.5), M(1106, 1006)].reverse(), 0.35, GRASS, KERB, 130);
  for (const [x, y, h] of [[800, 850, 3.4], [880, 590, 3], [985, 720, 3.2], [930, 965, 3.4], [1010, 945, 3.2], [1070, 950, 4.2]] as const) k.littleTree(X(x), Y(y), L2 + 0.35, h, h * 0.42, x % 3 ? 0x5c7a3c : 0x6d8a45, 0x7d9450);
  // steel stair from the court to the gallery of the wing
  const [a0, a1, b0, b1] = [X(1062), X(1084), X(1086), X(1108)];
  if (k.detail < 2) {
    sheet(k, rect(a0, WW, Y(782), Y(814)).map(([u, v]) => [u, L3, v] as V3), 0x9ea2a2, 0.3, 0.7); sheet(k, rect(a0, b1, Y(868), Y(894)).map(([u, v]) => [u, (L2 + L3) / 2, v] as V3), 0x9ea2a2, 0.25, 0.7);
    flight(k, [[b1, Y(868)], [b0, Y(868)]], [[b1, Y(814)], [b0, Y(814)]], (L2 + L3) / 2, L3, 13, 0x9ea2a2); flight(k, [[a0, Y(814)], [a1, Y(814)]], [[a0, Y(868)], [a1, Y(868)]], L2, (L2 + L3) / 2, 13, 0x9ea2a2);
    if (near) { const m = (L2 + L3) / 2; guard(k, [[a0, L3, Y(782)], [WW, L3, Y(782)]], GALV); guard(k, [[a0, L3, Y(814)], [a0, L3, Y(782)]], GALV); guard(k, [[a0, L2 + 0.1, Y(814)], [a0, m + 0.1, Y(868)], [a0, m, Y(894)], [b1, m, Y(894)]], GALV); guard(k, [[b0, m + 0.1, Y(868)], [b0, L3 + 0.1, Y(814)]], GALV); for (const [u, v] of [[a0 + 0.1, Y(784)], [a0 + 0.1, Y(812)], [a0 + 0.1, Y(892)], [b1 - 0.1, Y(892)]]) k.column('stone', u, v, L2, v > Y(850) ? m : L3, 0.07, 0.07, GALV, 6); }
  }
  if (!near) return;
  guard(k, [[X(735), L2 + 0.1, Y(1010)], [X(1105), L2 + 0.1, Y(1010)]], 0x7c8082, 1.1, 6, 2.4);
  for (const [x, y] of [[712, 622], [672, 640], [745, 658], [669, 686], [714, 684], [775, 690], [695, 726], [744, 724], [712, 767], [828, 735], [792, 762], [867, 762], [833, 781], [870, 805], [908, 792], [904, 834], [945, 818], [769, 950], [812, 956], [767, 986]] as const) {
    const [u, v] = M(x, y); k.column('stone', u, v, L2, L2 + 0.7, 0.05, 0.05, DARK, 4); k.hpoly('stone', oval([u, v], 0.45, 0.45, 0, 8), [], L2 + 0.73, 0x9a9d9e);
    if (hash(x) < 0.6) for (const t of [0.5, 2.6]) { const c = u + Math.cos(t + x) * 0.75, d = v + Math.sin(t + x) * 0.75; k.box('stone', c - 0.2, c + 0.2, L2 + 0.4, L2 + 0.46, d - 0.2, d + 0.2, 0x2f3335, 'b'); k.column('stone', c, d, L2, L2 + 0.4, 0.14, 0.04, 0x2f3335, 4); }
  }
}

const RAMP: [V3, V3, V3, V3][] = [
  [[WW, L2, Y(1120)], [WW, L2, Y(1084)], [X(955), L2 - 0.78, Y(1084)], [X(955), L2 - 0.78, Y(1120)]],
  [[X(955), L2 - 0.78, Y(1166)], [X(955), L2 - 0.78, Y(1084)], [X(928), L2 - 0.78, Y(1084)], [X(928), L2 - 0.78, Y(1166)]],
  [[X(955), L2 - 0.78, Y(1130)], [WW, L2 - 1.56, Y(1130)], [WW, L2 - 1.56, Y(1166)], [X(955), L2 - 0.78, Y(1166)]],
];
const STAIR = { foot: [M(1118, 1176), M(1168, 1176)] as [UV, UV], head: [M(1118, 1122), M(1168, 1122)] as [UV, UV], y0: L2 - 1.6 };

/** South end: steps and ramp from the bank up to the gallery. */
function south(k: HallKit, g: (u: number, v: number) => number): void {
  if (k.detail === 2) return;
  for (const r of RAMP) sheet(k, r.slice().reverse(), 0xa3a6a5, 0.28, 0.75);
  flight(k, STAIR.foot, STAIR.head, STAIR.y0, L2, 10, 0xb4b1aa);
  for (const x of [1117, 1169]) { const v = Y(1122), w = Y(1176); const q: V3[] = [[X(x), STAIR.y0 - 1, w], [X(x), STAIR.y0 - 1, v], [X(x), L2, v], [X(x), STAIR.y0, w]]; k.poly('stone', q, 0xa9a69e); k.poly('stone', q.slice().reverse(), 0xa9a69e); }
  if (k.detail) return;
  guard(k, [[WW, L2, Y(1084)], [X(928), L2 - 0.78, Y(1084)], [X(928), L2 - 0.78, Y(1166)], [X(955), L2 - 0.78, Y(1166)], [WW, L2 - 1.56, Y(1166)]], GALV, 1.07, 6); guard(k, [[WW - 0.1, L2, Y(1121)], [X(957), L2 - 0.78, Y(1121)]], GALV, 1.07, 6); guard(k, [[X(957), L2 - 0.78, Y(1129)], [WW, L2 - 1.56, Y(1129)]], GALV, 1.07, 6);
  for (const x of [1118, 1143, 1168]) guard(k, [[X(x), L2, Y(1120)], [X(x), STAIR.y0 + 0.1, Y(1178)]], GALV, 0.95, x === 1143 ? 0 : 4);
  for (const [x, y, t] of [[940, 1125, 0.78], [1010, 1150, 1.05], [1070, 1150, 1.36], [1010, 1102, 0.5], [1080, 1102, 0.15]] as const) { const [u, v] = M(x, y), b = g(u, v) - 0.5; if (L2 - t - 0.3 > b) k.box('stone', u - 0.3, u + 0.3, b, L2 - t - 0.26, v - 0.7, v + 0.7, 0xaaa79d, 'bt'); }
}

/** Low bright shrubs on the bank below the ramp, as in the photo of the south end; the bed is the one in pipeline/surfaces.json. */
const BANK: UV[] = [[-339, 177], [-338.5, 175.5], [-329.5, 173], [-329, 169.8], [-316, 166], [-314, 172], [-298.5, 167.6], [-296.6, 169.4], [-299.8, 172.6], [-308.7, 173.6], [-324.2, 175.4]];
function bank(k: HallKit, g: (u: number, v: number) => number): void {
  if (k.detail) return;
  const inside = (x: number, z: number): boolean => { let on = false; for (let i = 0, j = BANK.length - 1; i < BANK.length; j = i++) if (BANK[i][1] > z !== BANK[j][1] > z && x < ((BANK[j][0] - BANK[i][0]) * (z - BANK[i][1])) / (BANK[j][1] - BANK[i][1]) + BANK[i][0]) on = !on; return on; };
  for (let u = X(900), i = 0; u < X(1290); u += 1.05, i++) for (let v = Y(1090), j = 0; v < Y(1290); v += 0.95, j++) {
    const p = u + 0.6 * (hash(i, j) - 0.5), q = v + 0.6 * (hash(j, i, 3) - 0.5); if (!inside(F.x(p, q), F.z(p, q)) || (p > X(1108) && p < X(1180) && q < Y(1188))) continue;
    k.bush(p, q, g(p, q) + 0.12, 0.45 + 0.22 * hash(i, j, 5), hash(i, j, 8) < 0.7 ? 0x758d45 : 0x617e42, 0.85, 1);
  }
}

function make(k: HallKit, g: (u: number, v: number) => number): void {
  top(k); legs(k, g); bar(k, g); gap(k); wing(k, g); hall(k, g); south(k, g); bank(k, g);
  if (k.detail < 2) { // paving of the plaza under the raised floors and of the open ground floor
    k.drape(g, UW - 1.2, CORE, -0.6, V1 + 1.2, 0.04, 0xa39f98, 2.6, 'stone'); k.drape(g, CORE, X(1385), BACK - 0.2, Y(493), 0.04, 0xa8a49c, 3.4, 'stone');
  }
  if (k.detail === 0) {
    lettering(k, wallAB([X(566), 0.3], [X(566), V1 - 0.1]).w, 7.75, L2 - 0.88, 'UNDERGRADUATE ACADEMIC BUILDING', 0.32, 0x2b2a28, 0.0, 0.15);
  }
}

const uab: Landmark = {
  id: 'undergraduate-academic-building',
  name: 'Undergraduate Academic Building',
  replaces: ['w1460053154'],
  views: [
    { name: 'West front from the lawn', pos: at3(UW - 34, 1.6, 13), target: at3(UW, 11, 9) },
    { name: 'Court on the roof of the lecture hall', pos: at3(X(720), L2 + 1.8, Y(930)), target: at3(X(1000), L2 + 3, Y(600)) },
    { name: 'South end of the wing', pos: at3(X(1060), 4.4, Y(1300)), target: at3(X(1200), 7, Y(1120)) },
    { name: 'From Campanile Way', pos: at3(UW - 14, 2.2, -14), target: at3(X(900), 11, 0) },
  ],
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('undergraduate-academic-building', F, 75, hallMaterials(ctx), (k) => make(k, g), 45, 160), s = new Solids(ctx, new HallKit(F));
    s.box(CORE, UE, 0, BACK, -4, TOP - 0.5); s.box(UW, UE, 0, V1, SOFFIT, TOP); s.box(X(1385), UE, BACK, V1, -4, SOFFIT);
    s.prism(HALL, -5, L2); s.box(WW, WE, WN, Y(1122), -5, L2); s.box(WB, WE, WN, WS, -5, WING); s.box(WW, WB, V1, Y(1122), WING - 0.6, WING - 0.1); s.box(WB, WE, V1, WN, WING - 0.6, WING - 0.1);
    for (const y of [L2, L3]) { s.box(X(566), X(1385), BACK, V1 - 0.1, y - 0.45, y); s.box(X(566), CORE, 0.3, BACK, y - 0.45, y); s.box(WW, X(1378), V1 - 0.1, WN, y - 0.45, y); }
    s.box(WW, WB, WN, Y(1122), L3 - 0.45, L3); s.box(X(1376), WE, V1, WN, L2, WING);
    for (const x of [338, 562]) for (const y of [177, 430]) { const n = y < 300 ? 1 : -1; s.box(X(x) - 0.4, X(x) + 0.4, Y(y) - 0.4, Y(y) + 0.4, -1, SOFFIT); s.box(X(x) - 0.45, X(x) + 0.45, Y(y), Y(y) + n * 1.75, -1, 0.6); for (let i = 1; i < 7; i++) s.box(X(x) - 0.3, X(x) + 0.3, Y(y) + n * (1 + i * 0.86), Y(y) + n * (1.9 + i * 0.86), 0.5 + (i - 1) * 1.7, 1.2 + i * 1.7); }
    for (const u of FINS) s.box(u - 0.17, u + 0.17, V1 - 1.1, V1 + 0.1, -1, SOFFIT);
    for (const v of WFINS) s.box(WW - 0.12, WW + 1.05, v - 0.17, v + 0.17, -1, WING);
    // edges of the decks
    const fence = (a: UV, b: UV, y: number, h = 1.07) => { const { w, len } = wallAB(a, b), m = along(w, len / 2), [x, z] = s.k.W(...m); ctx.addCollider({ kind: 'box', center: [x, BASE + y + h / 2, z], half: [len / 2, h / 2, 0.06], yaw: s.k.yawHere - Math.atan2(w.dir[1], w.dir[0]) }); };
    for (const y of [L2, L3]) fence([X(566), 0.3], [X(566), V1], y);
    fence([X(566), V1 - 0.15], [X(705), V1 - 0.15], L2); fence([X(748), V1 - 0.15], [X(912), V1 - 0.15], L2); fence([X(566), V1 - 0.15], [X(905), V1 - 0.15], L3); fence([X(993), V1 - 0.15], [WW, V1 - 0.15], L3);
    fence([WW + 0.1, V1], [WW + 0.1, Y(782)], L3); fence([WW + 0.1, Y(814)], [WW + 0.1, Y(1122)], L3); fence([WW, Y(1121)], [WB, Y(1121)], L3);
    for (let i = 0; i + 2 < CURVE.length; i += 2) fence(CURVE[i], CURVE[i + 2], L2, 1.1);
    fence(CURVE[CURVE.length - 1], M(1112, 1012), L2, 1.2);
    // bridges and stairs of the gap, stair of the court, steps and ramp at the south end
    for (const [a, b] of [[705, 747], [912, 992], [1082, 1113]]) s.box(X(a), X(b), V1 - 0.1, Y(495), L2 - 0.4, L2);
    s.box(X(905), X(992), V1 - 0.1, Y(489), L3 - 0.3, L3);
    const walk = new HallKit(F), up = (p: V3[]) => walk.upPoly('tile', p, 0xffffff), m = (L2 + L3) / 2;
    up([[X(750), 0, Y(446)], [X(750), 0, Y(489)], [X(912), L2, Y(489)], [X(912), L2, Y(446)]]); up([[X(992), L3, Y(449)], [X(992), L3, Y(487)], [X(1086), L2, Y(487)], [X(1086), L2, Y(449)]]);
    up([[X(1086), m, Y(868)], [X(1108), m, Y(868)], [X(1108), L3, Y(814)], [X(1086), L3, Y(814)]]); up([[X(1062), L2, Y(812)], [X(1084), L2, Y(812)], [X(1084), m, Y(868)], [X(1062), m, Y(868)]]);
    up([[X(1062), m, Y(867)], [X(1108), m, Y(867)], [X(1108), m, Y(894)], [X(1062), m, Y(894)]]); up([[X(1062), L3, Y(782)], [WW + 0.2, L3, Y(782)], [WW + 0.2, L3, Y(815)], [X(1062), L3, Y(815)]]);
    for (const r of RAMP) up(r);
    up([[...[X(1118), STAIR.y0] as [number, number], Y(1178)], [X(1168), STAIR.y0, Y(1178)], [X(1168), L2, Y(1121)], [X(1118), L2, Y(1121)]]);
    s.walk(walk, 'uab-steps');
    // lights inside the ceilings: their glow shows, not the bulb
    for (const [x, y, h] of [[450, 300, SOFFIT + 0.25], [760, 405, L2 - 0.2], [960, 405, L2 - 0.2], [640, 610, 3.8], [840, 420, L3 - 0.2], [1140, 800, L3 - 0.2], [1140, 600, L3 - 0.2]] as const) ctx.addLamp(F.x(X(x), Y(y)), BASE + h, F.z(X(x), Y(y)), { intensity: 0.8 });
    return lod;
  },
};
export default uab;
