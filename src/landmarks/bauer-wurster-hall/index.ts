/**
 * Bauer Wurster Hall (1964; Joseph Esherick, Vernon DeMars and Donald Olsen): raw board-marked concrete. A four-storey
 * block on the north-west, a low link and a taller south block step round a courtyard open to the east; over them stand
 * the studio tower and its windowless service tower with the cantilevered balcony at the top. Precast sunshades in pairs
 * per storey on every south and west front, tall fins on the north fronts.
 *
 * Evidence
 * - 0.5 m lidar surface (2021): every roof, parapet and sunshade edge below; the fins and corbels show in it, giving
 *   the bays (2.85 m on the north block and tower, 3.03 m on the link and the south block). Storeys are 4.065 m.
 * - Photographs: Rondal Partridge's 1964 west front (College of Environmental Design), "Wurster Hall SW", "9416 Wurster",
 *   "UC Berkeley Wurster Hall" and "2025 Bauer Wurster Hall Facade" (Commons), several Flickr views of the south-west
 *   corner and the towers, the access guide's entrance photographs; aerial image for roofs, domes and the courtyard.
 * Approximate: the east ends, the south block's lower storey and the courtyard fronts below the first floor (no photographs
 * found) repeat the pattern of the fronts that are known; which upper panels are blind is known only on the west.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, hash, type UV, type V3, type WallRef } from '../halls/kit';

const BASE = 97.25;
const F = new Frame(272.4417, 163.3645, (-9.412 * Math.PI) / 180, BASE);
const P3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const CONC = 0xa6a399;
const PALE = 0xb0ada6;
const WORN = 0x8f8474;
const PANEL = 0x989182;
const SLAB = 0xcdcbc3;
const JOINT = 0x7b766b;
const STEEL = 0x34373a;
const ROOF_W = 0xc9c7c1;
const ROOF_G = 0xb1b5b6;
const BRICK = 0xcda78c;

const FL = 4.065; // storey
const A = { u0: -38.6, u1: 30.6, v0: -47.9, v1: -13.2, roof: 14.8, top: 16.1 };
const L = { u0: -22.0, u1: -4.6, v0: -13.2, v1: 21.1, roof: 13.95, top: 15.3 };
const C = { u0: -21.5, u1: 30.6, v0: 21.0, v1: 47.2, roof: 18.2, top: 19.45 };
const T = { u0: -4.2, u1: 30.6, v0: -35.2, v1: -13.2, roof: 39.3, top: 40.6 };
const CAP = { u0: 30.6, u1: 39.7, v0: -33.5, v1: -14.9 };
const SH = { u0: -12.9, u1: -0.5, v0: -33.0, v1: -18.6, top: 49.0, mid: -26.2, uu: -8.7, box: -16.2, boxTop: 44.6 };
const WELL = { u0: -20.2, u1: -13.2, v0: -30.0, v1: -17.3, y: 6.6 };
const REC = 0.7; // depth of the piers in front of the glass

const P = (w: WallRef) => (s: number, o: number, y: number): V3 => [w.p0[0] + w.dir[0] * s - w.dir[1] * o, y, w.p0[1] + w.dir[1] * s + w.dir[0] * o];
const south = (u0: number, v: number): WallRef => ({ p0: [u0, v], dir: DIR.S });
const north = (u1: number, v: number): WallRef => ({ p0: [u1, v], dir: DIR.N });
const west = (u: number, v0: number): WallRef => ({ p0: [u, v0], dir: DIR.W });
const east = (u: number, v1: number): WallRef => ({ p0: [u, v1], dir: DIR.E });

/** One precast sunshade: a thin slab, narrow between the piers and wide at its sharp front edge, tapering forwards. */
function shade(k: HallKit, w: WallRef, s0: number, s1: number, y: number, proj: number): void {
  const p = P(w), b = 0.26, f = 0.07, t = y + 0.02, yb = y - 0.24, yf = y - 0.1;
  k.upPoly('stone', [p(s0 + b, -0.05, t), p(s1 - b, -0.05, t), p(s1 - f, proj, t), p(s0 + f, proj, t)], SLAB);
  k.poly('stone', [p(s0 + b, -0.05, yb), p(s1 - b, -0.05, yb), p(s1 - f, proj, yf), p(s0 + f, proj, yf)], SLAB, 0.86);
  k.quad('stone', p(s0 + f, proj, yf), p(s1 - f, proj, yf), p(s1 - f, proj, t), p(s0 + f, proj, t), SLAB, 1.04);
  if (k.detail) return;
  k.quad('stone', p(s1 - f, proj, yf), p(s1 - b, -0.05, yb), p(s1 - b, -0.05, t), p(s1 - f, proj, t), SLAB, 0.9);
  k.quad('stone', p(s0 + b, -0.05, yb), p(s0 + f, proj, yf), p(s0 + f, proj, t), p(s0 + b, -0.05, t), SLAB, 0.9);
}

/** A window at depth `o` behind the piers: pane, dark steel frame, one mullion. */
function glass(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number, o = -REC + 0.02, mull = 1): void {
  k.panel('glass', w, s0, s1, y0, y1, o, 0xffffff);
  if (k.detail) return;
  const b = (a: number, c: number, p: number, q: number) => k.panel('metal', w, a, c, p, q, o + 0.02, STEEL);
  b(s0, s1, y0, y0 + 0.07); b(s0, s1, y1 - 0.07, y1); b(s0, s0 + 0.06, y0, y1); b(s1 - 0.06, s1, y0, y1);
  for (let i = 1; i <= mull; i++) { const c = s0 + ((s1 - s0) * i) / (mull + 1); b(c - 0.035, c + 0.035, y0, y1); }
}

interface Row { /** Upper and lower sunshade. */ t1?: number; t2: number; /** Bays with a concrete panel instead of the window. */ blank?: number[] }

/** Front with sunshades: recessed glass between piers, per storey a clerestory strip over a window. The wall is the pier front. */
function shadeFront(k: HallKit, w: WallRef, s0: number, n: number, p: number, y0: number, y1: number, top: number, rows: Row[], o: { proj?: number; ends?: boolean; corbel?: number } = {}): void {
  const len = n * p, proj = o.proj ?? 1.8;
  k.panel('stone', w, s0, s0 + len, y0, y1, -REC, PANEL);
  k.wbox('stone', w, s0, s0 + len, y1, top, -REC, 0, WORN, k.detail === 2 ? 'ek' : 'e');
  if (k.detail < 2) k.wash(w, s0, s0 + len, y1 + 0.02, top, 0.004, WORN, 0.82, 1.08);
  for (let i = 0; i <= n; i++) {
    if (!(o.ends ?? true) && (i === 0 || i === n)) continue;
    const s = s0 + i * p;
    k.wbox('stone', w, s - 0.2, s + 0.2, y0, y1, -REC, 0, CONC, 'tbk');
    if (k.detail < 2 && o.corbel) k.wbox('stone', w, s - 0.17, s + 0.17, o.corbel - 0.55, o.corbel, 0, 0.34, WORN, 'k');
  }
  for (const r of rows) {
    if (k.detail === 2) {
      for (const y of r.t1 ? [r.t1, r.t2] : [r.t2]) k.wbox('stone', w, s0, s0 + len, y - 0.16, y, 0, proj, SLAB, 'k');
      for (let i = 0; i < n; i += 2) { const a = s0 + i * p + 0.3, b = s0 + Math.min(n, i + 2) * p - 0.3; k.panel('glass', w, a, b, r.t2 - 1.8, r.t2 - 0.25, -REC + 0.05, 0xffffff); if (r.t1) k.panel('glass', w, a, b, r.t2 + 0.2, r.t1 - 0.3, -REC + 0.05, 0xffffff); }
      continue;
    }
    for (let i = 0; i < n; i++) {
      const a = s0 + i * p, b = a + p;
      if (r.t1) { shade(k, w, a, b, r.t1, proj); if (!r.blank?.includes(i) || i % 3) glass(k, w, a + 0.24, b - 0.24, r.t2 + 0.22, r.t1 - 0.32); }
      shade(k, w, a, b, r.t2, proj);
      if (!r.blank?.includes(i)) glass(k, w, a + 0.24, b - 0.24, r.t2 - 1.82, r.t2 - 0.26);
      else k.wbox('stone', w, a + 0.24, b - 0.24, r.t2 - 2.4, r.t2 - 0.26, -REC, -REC + 0.06, CONC, 'kb');
      if (k.detail === 0) k.panel('stone', w, a + 0.24, b - 0.24, r.t2 - 1.9, r.t2 - 1.83, -REC + 0.03, CONC, 1.05);
    }
  }
}

/** North front: tall windows between fins that rise to the parapet and end in a beak. */
function finFront(k: HallKit, w: WallRef, s0: number, n: number, p: number, y0: number, y1: number, top: number, floors: number[], glassOver = 0.75): void {
  const len = n * p, q = P(w);
  k.panel('stone', w, s0, s0 + len, y0, y1, -REC, PANEL, 0.96);
  k.wbox('stone', w, s0, s0 + len, y1, top, -REC, -0.3, WORN, k.detail === 2 ? 'ek' : 'e');
  for (let i = 0; i <= n; i++) {
    const s = s0 + i * p, t = top - 0.55;
    k.wbox('stone', w, s - 0.17, s + 0.17, y0, t - 0.4, -REC, 0.15, CONC, 'tbk');
    if (k.detail < 2) { k.upPoly('stone', [q(s - 0.17, 0.55, t), q(s + 0.17, 0.55, t), q(s + 0.17, -0.3, t + 0.12), q(s - 0.17, -0.3, t + 0.12)], WORN); k.wbox('stone', w, s - 0.17, s + 0.17, t - 0.5, t, -REC, 0.55, CONC, 'tk'); }
  }
  for (const f of floors) {
    if (k.detail === 2) { for (let i = 0; i < n; i += 2) k.panel('glass', w, s0 + i * p + 0.3, s0 + Math.min(n, i + 2) * p - 0.3, f + glassOver, f + 3.35, -REC + 0.05, 0xffffff); continue; }
    for (let i = 0; i < n; i++) {
      const a = s0 + i * p + 0.2, b = a + p - 0.4;
      glass(k, w, a, b, f + glassOver, f + 3.35);
      if (k.detail === 0) { k.panel('metal', w, a, b, f + 1.75, f + 1.82, -REC + 0.04, STEEL); k.wbox('stone', w, a, a + 0.3, f + 3.45, f + 3.75, -REC, 0.05, CONC, 'k'); }
    }
  }
}

/** Plain concrete: face with the pour joints of each storey, drawn as fine dark lines, and a stained head. */
function blind(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number, o = 0, joints: number[] = [], color = CONC): void {
  if (k.detail === 2) { k.panel('stone', w, s0, s1, y0, y1, o, color); return; }
  const cuts = [y0, ...joints.filter((j) => j > y0 + 0.2 && j < y1 - 0.2), y1], n = k.detail ? 1 : Math.max(1, Math.round((s1 - s0) / 4));
  for (let i = 1; i < cuts.length; i++) for (let a = 0; a < n; a++) {
    const x0 = s0 + ((s1 - s0) * a) / n, x1 = s0 + ((s1 - s0) * (a + 1)) / n, m = cuts[i] - Math.min(1.1, (cuts[i] - cuts[i - 1]) / 2), t = 0.93 + 0.1 * hash(x0 + w.p0[0], cuts[i], w.p0[1]);
    k.panel('stone', w, x0, x1, cuts[i - 1], m, o, color, t); k.wash(w, x0, x1, m, cuts[i], o, color, t * (i === cuts.length - 1 ? 0.84 : 0.93), t);
  }
  for (const j of joints) if (j > y0 + 0.2 && j < y1 - 0.2) for (const d of [0, -0.42]) k.panel('stone', w, s0, s1, j + d - 0.025, j + d + 0.025, o + 0.006, JOINT);
  if (k.detail === 0) for (let s = s0 + 2.4; s < s1 - 0.6; s += 2.4) k.panel('stone', w, s - 0.012, s + 0.012, y0, y1, o + 0.005, JOINT, 1.12);
}

/** Lower storey: heavy walls standing in front of the bays, window bays with their own pair of shades, hanging fins. */
type Part = [from: number, to: number, kind: 'wall' | 'bay' | 'slot' | 'fin'];
function lower(k: HallKit, w: WallRef, s0: number, p: number, y0: number, top: number, sill: number, parts: Part[], shades: [number, number]): void {
  for (const [f, t, kind] of parts) {
    const a = s0 + f * p, b = s0 + t * p;
    if (kind === 'wall') { k.wbox('stone', w, a, b, y0, top, -REC, 0.1, CONC, 'kb'); if (k.detail < 2) { k.wash(w, a, b, sill, top, 0.106, CONC, 0.72, 1.0); k.wash(w, a, b, y0, sill, 0.106, CONC, 1.0, 0.86); } if (k.detail === 0) for (let s = a + 1.22; s < b - 0.4; s += 1.22) k.panel('stone', w, s - 0.012, s + 0.012, y0, top, 0.112, JOINT, 1.1); }
    else if (kind === 'fin') k.wbox('stone', w, a, b, sill + 0.5, top + 0.2, -REC, 1.0, PALE, 'k');
    else if (kind === 'slot') { k.panel('stone', w, a, b, y0, top, -REC - 1.2, 0x4a4844); for (const [x, s] of [[a, 1], [b, -1]]) { const q = P(w); const r = [q(x, -REC, y0), q(x, -REC - 1.2, y0), q(x, -REC - 1.2, top), q(x, -REC, top)]; k.poly('stone', s > 0 ? r : r.reverse(), CONC, 0.7); } }
    else {
      k.panel('stone', w, a, b, y0, top, -REC, PANEL);
      for (const y of shades) shade(k, w, a - 0.2, b + 0.2, y, 1.7);
      glass(k, w, a + 0.15, b - 0.15, shades[1] + 0.2, shades[0] - 0.3); glass(k, w, a + 0.15, b - 0.15, sill + 0.25, shades[1] - 0.3);
      if (k.detail < 2) { const m = (a + b) / 2; k.wbox('stone', w, m - 0.12, m + 0.12, y0, shades[0] - 0.2, -REC, -0.35, CONC, 'tbk'); }
    }
  }
}

/** Two flush piers with a groove that turn every sunshaded corner. */
function corner(k: HallKit, u: number, v: number, du: number, dv: number, y0: number, y1: number): void {
  const U = (a: number, b: number): [number, number] => [Math.min(u + du * a, u + du * b), Math.max(u + du * a, u + du * b)], V = (a: number, b: number): [number, number] => [Math.min(v + dv * a, v + dv * b), Math.max(v + dv * a, v + dv * b)];
  const [a0, a1] = U(0, 1.1), [b0, b1] = V(0, 1.1);
  k.box('stone', a0, a1, y0, y1, b0, b1, PALE, 'b');
  if (k.detail < 2) { const [c0, c1] = U(-0.14, 0.34), [d0, d1] = V(0.5, 1.1), [e0, e1] = U(0.5, 1.1), [f0, f1] = V(-0.14, 0.34); k.box('stone', c0, c1, y0, y1 - 0.4, d0, d1, CONC, 'b'); k.box('stone', e0, e1, y0, y1 - 0.4, f0, f1, CONC, 'b'); }
}

const storeys = (top: number, n: number): number[] => Array.from({ length: n }, (_, i) => top - (i + 1) * FL);
const JT = Array.from({ length: 9 }, (_, i) => 14.85 + i * FL);

export function northBlock(k: HallKit): void {
  const rows: Row[] = [{ t1: 14.4, t2: 12.9 }, { t1: 10.35, t2: 8.85 }];
  // west front: twelve bays between two corner piers
  const w = west(A.u0, A.v0), n = 12, p = (A.v1 - A.v0 - 0.9) / n;
  shadeFront(k, w, 0.45, n, p, 6.5, 14.85, A.top, rows, { corbel: 15.35 });
  // bays counted from the south corner in the photographs
  const R = (a: number, b: number, kind: Part[2]): Part => [n - b, n - a, kind];
  lower(k, w, 0.45, p, 1, 6.95, 2.2, [R(0, 2.1, 'wall'), R(2.1, 2.45, 'fin'), R(2.45, 3.45, 'bay'), R(3.45, 3.95, 'slot'), R(3.95, 4.3, 'fin'), R(4.3, 5.3, 'bay'), R(5.3, 6.6, 'wall'), R(6.6, 6.95, 'fin'), R(6.95, 7.95, 'bay'), R(7.95, 12.3, 'wall')], [6.3, 4.85]);
  corner(k, A.u0, A.v1, 1, -1, 1, A.top - 0.3); corner(k, A.u0, A.v0, 1, 1, 1, A.top - 0.3);
  // south return: three bays, then blank wall to the link
  const s = south(A.u0, A.v1);
  shadeFront(k, s, 1.1, 3, 2.9, 1, 14.85, A.top, [...rows, { t1: 6.3, t2: 4.85 }], { corbel: 15.35, ends: true });
  for (let i = 0; i < 3; i++) glass(k, s, 1.1 + i * 2.9 + 0.24, 1.1 + (i + 1) * 2.9 - 0.24, 2.05, 2.95);
  blind(k, s, 9.8, L.u0 - A.u0 + 0.1, 1, A.top, 0, [6.6, 10.7, 14.75]);
  // north front
  const nw = north(A.u1, A.v0), nb = 24, np = (A.u1 - A.u0 - 0.9) / nb;
  finFront(k, nw, 0.45, nb, np, 1, 14.85, A.top, [10.74, 6.67, 2.6]);
  for (const e of [0, A.u1 - A.u0 - 0.45]) blind(k, nw, e, e + 0.45, 1, A.top, 0);
  if (k.detail < 2) { const q = [[4.1, 19], [2.2, 8]] as const; for (const [y, sMax] of q) k.wbox('stone', nw, 0, sMax, 1, y + 2.3, -0.3, 0.12, CONC, 'kb'); }
  // east end
  const e = east(A.u1, CAP.v0), el = CAP.v0 - A.v0;
  blind(k, e, 0, el, 5, A.top, 0, [6.6, 10.7, 14.75]);
  for (const f of [10.74, 6.67]) glass(k, e, 4.0, 6.4, f + 0.9, f + 2.6, 0.02);
  k.panel('metal', e, 8.4, 10.2, 6.3, 8.6, 0.03, STEEL);
  // roof with the light well beside the service tower
  k.hpoly('roof', [[A.u0 + REC, A.v0 + REC], [A.u1, A.v0 + REC], [A.u1, A.v1 - REC], [A.u0 + REC, A.v1 - REC]], [[[WELL.u0, WELL.v0], [WELL.u0, WELL.v1], [WELL.u1 + 0.4, WELL.v1], [WELL.u1 + 0.4, WELL.v0]]], A.roof, ROOF_G);
  k.hpoly('roof', [[A.u0 + REC, A.v0 + REC], [5, A.v0 + REC], [5, -30.6], [A.u0 + REC, -30.6]], [], A.roof + 0.012, ROOF_W);
  k.hpoly('stone', [[WELL.u0, WELL.v0], [WELL.u1 + 0.4, WELL.v0], [WELL.u1 + 0.4, WELL.v1], [WELL.u0, WELL.v1]], [], WELL.y, 0x77806a);
  for (const [x, len] of [[{ p0: [WELL.u0, WELL.v1], dir: DIR.E }, WELL.v1 - WELL.v0], [{ p0: [WELL.u0, WELL.v0], dir: DIR.S }, WELL.u1 - WELL.u0 + 0.4], [{ p0: [WELL.u1 + 0.4, WELL.v1], dir: DIR.N }, WELL.u1 - WELL.u0 + 0.4]] as [WallRef, number][]) {
    k.panel('stone', x, 0, len, WELL.y, A.roof, 0, PANEL); for (const f of [6.67, 10.74]) glass(k, x, 0.5, len - 0.5, f + 0.8, f + 3.3, 0.02, 3);
    if (k.detail < 2) for (const y of [15.25, 15.75]) k.wbox('metal', x, 0, len, y, y + 0.05, -0.1, -0.05, 0x8b9092, '');
  }
  for (const [u, v] of [[-26.4, -40], [-23.3, -40], [-18.8, -40], [-14.8, -40], [-10.3, -41], [-6.5, -40], [-2, -40], [2.3, -40], [6.5, -40], [11.3, -40], [15.3, -40], [19.5, -40], [23.6, -40], [-27.5, -37.4], [-26, -34.2], [-32, -24], [-33.4, -20], [-30.4, -17]]) dome(k, u, v, A.roof);
}

/** Plastic dome on a white box, as they stand all over the low roofs. */
function dome(k: HallKit, u: number, v: number, y: number): void {
  const r = 1.0;
  k.box('metal', u - r, u + r, y, y + 0.95, v - r, v + r, 0xd2d1cc);
  if (k.detail === 2) return;
  const t = y + 0.95, m = y + 1.28, q = 0.55, c = 0xb9c0c0;
  for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]] as [UV, UV][]) k.upPoly('metal', [[u + a[0] * r, t, v + a[1] * r], [u + b[0] * r, t, v + b[1] * r], [u + b[0] * q, m, v + b[1] * q], [u + a[0] * q, m, v + a[1] * q]], c);
  k.hpoly('metal', [[u - q, v - q], [u + q, v - q], [u + q, v + q], [u - q, v + q]], [], m, 0xcdd3d3);
}

export function link(k: HallKit): void {
  const w = west(L.u0, L.v0), n = 11, p = (L.v1 - L.v0 - 0.2) / n, len = L.v1 - L.v0, q = P(w), porch = 2.42 * p;
  shadeFront(k, w, 0.1, n, p, 5.55, 13.15, L.top, [{ t2: 12.9 }, { t1: 10.35, t2: 8.6 }], { corbel: 14.5 });
  if (k.detail < 2) for (let i = 0; i <= n; i++) { const s = 0.1 + i * p; k.wbox('stone', w, s - 0.17, s + 0.17, 13.2, 14.65, 0, 0.22, WORN, 'kb'); }
  // porch with the main doors, heavy wall, café bays, heavy wall
  lower(k, w, 0.1, p, 1, 5.75, 2.35, [[2.42, 5.95, 'wall'], [8.05, 11.05, 'wall']], [6.2, 4.9]);
  k.upPoly('stone', [q(porch, 0, 2.3), q(0, 0, 2.3), q(0, -5, 2.3), q(porch, -5, 2.3)], 0xa7a297);
  k.poly('stone', [q(0, -5, 5.55), q(porch, -5, 5.55), q(porch, 0, 5.55), q(0, 0, 5.55)], PANEL, 0.7);
  k.quad('stone', q(porch, 0, 1), q(porch, -5, 1), q(porch, -5, 5.55), q(porch, 0, 5.55), CONC, 0.8);
  blind(k, south(L.u0, A.v1 + 0.02), 0, 5, 1, 5.56);
  glass(k, w, 0.2, porch - 0.1, 2.35, 5.5, -4.95, 5);
  if (k.detail === 0) { k.panel('metal', w, 0.2, porch - 0.1, 4.6, 4.75, -4.92, STEEL); k.panel('frame', w, 1.2, porch - 1, 5.35, 5.45, -3.2, 0xffe6ba); }
  for (const s of [0.35, 1.22 * p, 2.36 * p]) { const a = s - 0.3, b = s + 0.3; k.wbox('stone', w, a, b, 1, 5.56, -0.9, 0.05, PALE, 'tb'); k.poly('stone', [q(a, 0.5, 1.6), q(b, 0.5, 1.6), q(b, 0.05, 5.5), q(a, 0.05, 5.5)], PALE); k.poly('stone', [q(b, 0.5, 1.6), q(b, 0, 1.6), q(b, 0, 5.5), q(b, 0.05, 5.5)], PALE, 0.85); k.poly('stone', [q(a, 0, 1.6), q(a, 0.5, 1.6), q(a, 0.05, 5.5), q(a, 0, 5.5)], PALE, 0.85); }
  for (const i of [6, 7]) {
    const a = 0.1 + i * p, b = a + p;
    for (const y of [6.2, 4.9]) shade(k, w, a, b, y, 1.75);
    k.panel('stone', w, a, b, 1, 5.6, -REC, 0x9b7a52);
    glass(k, w, a + 0.2, b - 0.2, 5.1, 5.55); glass(k, w, a + 0.2, b - 0.2, 2.4, 4.6, undefined, 2);
    if (k.detail < 2) k.wbox('stone', w, a - 0.2, a + 0.2, 1, 5.6, -REC, 0, CONC, 'tbk');
  }
  // east front over the court, doors to the terrace under one row of shades
  const e = east(L.u1, L.v1), m = 12, ep = len / m;
  shadeFront(k, e, 0, m, ep, 2, 13.95, L.top, [{ t2: 8.9 }], { proj: 1.5 });
  for (let i = 0; i < m; i++) { const a = i * ep + 0.24, b = a + ep - 0.48; glass(k, e, a, b, 10.2, 13.4); if (i >= 3) glass(k, e, a, b, 6.35, 7.0); }
  k.hpoly('roof', [[L.u0 + REC, L.v0], [L.u1 - REC, L.v0], [L.u1 - REC, L.v1], [L.u0 + REC, L.v1]], [], L.roof, ROOF_W);
  for (const v of [-5.5, -3, 1.5, 4, 6.5, 9, 11.5, 14, 16.5]) dome(k, -14.4, v, L.roof);
  k.box('metal', -7.9, -5.4, L.roof, 15.2, 8, 20.5, ROOF_G);
}

export function southBlock(k: HallKit): void {
  const w = west(C.u0, C.v0), n = 8, p = (C.v1 - C.v0 - 1.5) / n, low: [number, number] = [5.95, 4.6];
  const rows: Row[] = [{ t1: 17.8, t2: 16.3, blank: [0, 2, 6] }, { t2: 12.9, blank: [1, 3, 5] }, { t1: 10.3, t2: 8.9, blank: [2, 7] }];
  shadeFront(k, w, 0.75, n, p, 5.9, 18.25, C.top, rows, { corbel: 18.75 });
  lower(k, w, 0.75, p, -1, 6.3, 1.9, [[-0.2, 1.9, 'wall'], [1.9, 2.25, 'slot'], [2.25, 3.3, 'wall'], [3.3, 4.4, 'bay'], [4.4, 5.4, 'wall'], [5.4, 6.4, 'bay'], [6.4, 8.2, 'wall']], low);
  corner(k, C.u0, C.v0, 1, 1, 5.9, C.top - 0.3); corner(k, C.u0, C.v1, 1, -1, -1, C.top - 0.3);
  // south front: sixteen bays
  const s = south(C.u0, C.v1), m = 16, sp = (C.u1 - C.u0 - 2.3) / m;
  shadeFront(k, s, 1.4, m, sp, 2, 18.25, C.top, [{ t1: 17.8, t2: 16.3, blank: [3, 8, 12] }, { t1: 13.75, t2: 12.25, blank: [5, 11] }, { t1: 9.7, t2: 8.2, blank: [2, 9] }], { corbel: 18.75, proj: 1.7 });
  lower(k, s, 1.4, sp, -1, 5.6, 2.4, [[-0.2, 3, 'wall'], [3, 4, 'bay'], [4, 5.5, 'wall'], [5.5, 6.5, 'bay'], [6.5, 9, 'wall'], [9, 10, 'bay'], [10, 11, 'bay'], [11, 13, 'wall'], [13, 14, 'bay'], [14, 16.2, 'wall']], [5.6, 4.3]);
  // north front: fins, over the link's roof and down into the sunk yard
  const u1 = C.u1, nw = north(u1, C.v0), nb = 18, np = (C.u1 - C.u0 - 0.9) / nb;
  finFront(k, nw, 0.4, nb, np, 14, 18.25, C.top, [14.14]);
  const below = Math.floor((C.u1 - L.u1) / np);
  finFront(k, nw, 0.4, below, np, 2, 14.2, 14.6, [10.07, 6.0, 2.1], 0.5);
  const cl = C.u1 - C.u0;
  k.wbox('stone', s, cl - 0.9, cl, 1, C.top - 0.3, -REC, 0.04, PALE, 'b'); k.wbox('stone', nw, 0, 0.4, 1, C.top - 0.3, -REC, 0.04, PALE, 'b');
  // east end with its stair and lift shafts
  const e = east(C.u1, C.v1);
  blind(k, e, 0, C.v1 - C.v0, 1, C.top, 0, [6.0, 10.07, 14.14, 18.2]);
  for (const f of [14.14, 10.07, 6.0]) { glass(k, e, 2.2, 4.0, f + 0.9, f + 2.6, 0.02); glass(k, e, 20.5, 22.3, f + 0.9, f + 2.6, 0.02); }
  for (const [a, b, c, d, t] of [[27.8, 34.0, 25.0, 29.7, 23.7], [30.6, 34.5, 33.3, 38.8, 21.1], [30.6, 34.4, 40, 42.2, 15.2]]) { k.box('stone', a, b, 1, t, c, d, CONC, 'b'); if (k.detail < 2) { const x = east(b, d); for (const f of [6.4, 10.5, 14.5]) if (f + 2.4 < t) k.panel('glass', x, 0.8, 1.4, f + 0.3, f + 2.4, 0.02, 0xffffff); } }
  k.box('stone', 32.4, 33.6, 23.7, 25.2, 25.5, 29.0, CONC, 'b');
  k.hpoly('roof', [[C.u0 + REC, C.v0 + 0.3], [C.u1, C.v0 + 0.3], [C.u1, C.v1 - REC], [C.u0 + REC, C.v1 - REC]], [], C.roof, ROOF_G);
  k.box('stone', -10, -3.6, C.roof, 24.3, 25.5, 29.6, CONC); k.box('stone', -10, -3.6, C.roof, 21.9, 29.6, 37.4, PALE);
  for (const [u, v] of [[-1.5, 30.4], [2.6, 30.4], [7, 30.4], [11.5, 30.4], [16, 30.4], [20, 30.4], [24.4, 30.4], [4, 35], [11.5, 36.3], [22.5, 35], [-13, 36.6], [-14.2, 39.6], [-6, 41.6], [-11.6, 42.4], [0, 38]]) dome(k, u, v, C.roof);
  if (k.detail < 2) { k.box('metal', 9.6, 12.6, C.roof, 19.4, 32.6, 34.2, 0x9fa4a6); for (const [a, b] of [[10, 33], [11.4, 33.6]]) k.column('metal', a, b, 19.4, 20.6, 0.3, 0.3, 0xb0b5b7, 7); }
}

export function tower(k: HallKit): void {
  const n = 12, p = (T.u1 - T.u0 - 0.8) / n, fl = storeys(T.roof, 9);
  shadeFront(k, south(T.u0, T.v1), 0.4, n, p, 2.4, 39.35, T.top, fl.slice(0, 8).map((f) => ({ t1: f + FL - 0.4, t2: f + FL - 1.9 })), { corbel: 39.9 });
  for (let i = 0; i < n; i++) glass(k, south(T.u0, T.v1), 0.4 + i * p + 0.24, 0.4 + (i + 1) * p - 0.24, i < 4 ? 2.9 + i * 0.7 : 6.45, i < 4 ? 6.2 : 6.6);
  finFront(k, north(T.u1, T.v0), 0.4, n, p, A.roof, 39.35, T.top, fl.slice(0, 6), 0.75);
  for (const [w, e] of [[south(T.u0, T.v1), 0], [south(T.u0, T.v1), T.u1 - T.u0 - 0.4], [north(T.u1, T.v0), 0], [north(T.u1, T.v0), T.u1 - T.u0 - 0.4]] as [WallRef, number][]) k.wbox('stone', w, e, e + 0.4, w.dir[0] > 0 ? 2.4 : A.roof, T.top - 0.3, -REC, 0.06, PALE, 'b');
  // west walls either side of the service tower
  const w = west(T.u0, T.v0);
  blind(k, w, 0, 2.6, A.roof, T.top, 0, JT); blind(k, w, 16, T.v1 - T.v0, 2.4, T.top, 0, JT, PALE);
  for (const j of JT.slice(0, 6)) glass(k, w, 18.4, 19.4, j + 1.75, j + 2.6, 0.02, 0);
  blind(k, w, 2.6, 16, A.roof, 18, 0);
  blind(k, east(T.u1, CAP.v0), 0, CAP.v0 - T.v0, A.roof, 40.6); blind(k, east(T.u1, T.v1), 0, T.v1 - CAP.v1, 2.4, 40.6);
  // east cap with the stairs
  const c = CAP;
  blind(k, east(c.u1, c.v1), 0, c.v1 - c.v0, 5, 40.6, 0, JT); blind(k, north(c.u1, c.v0), 0, c.u1 - c.u0, 5, 42.35, 0, JT); blind(k, south(c.u0, c.v1), 0, c.u1 - c.u0, 5, 40.6, 0, JT);
  for (const j of [6.7, 10.8, ...JT.slice(0, 6)]) { glass(k, east(c.u1, c.v1), 2.2, 4.4, j + 0.9, j + 2.7, 0.02); glass(k, east(c.u1, c.v1), 13.4, 14.0, j + 0.4, j + 3.0, 0.02, 0); glass(k, south(c.u0, c.v1), 3.6, 5.6, j + 0.9, j + 2.7, 0.02); }
  k.box('stone', c.u0, c.u1, 40.5, 42.35, c.v0, -25.2, CONC, 'b'); k.box('stone', 30.0, 33.6, 39.3, 43.5, -32.2, -26.4, PALE, 'b');
  // roof and plant
  k.hpoly('roof', [[T.u0 + 0.3, T.v0 + 0.4], [c.u1 - 0.3, T.v0 + 2.1], [c.u1 - 0.3, c.v1 - 0.3], [T.u1, c.v1 - 0.3], [T.u1, T.v1 - REC], [T.u0 + 0.3, T.v1 - REC]], [], T.roof, ROOF_G);
  if (k.detail < 2) {
    for (const [x, len] of [[north(c.u1, c.v1), c.u1 - c.u0], [west(c.u1, -25.2), c.v1 + 25.2], [east(T.u0, T.v1), T.v1 + 18.6]] as [WallRef, number][]) k.panel('stone', x, 0, len, T.roof, 40.6, 0, WORN);
    k.box('metal', 9, 13, T.roof, 41.8, -27, -22, 0xd9dcdb); k.box('metal', 5.4, 7.4, T.roof, 42.5, -26.4, -21.4, 0xa6abad); k.box('metal', 17.8, 22, T.roof, 40.8, -27.5, -24.5, 0xc9cdcd);
    k.box('metal', 20, 31, T.roof, 41.5, -22.6, -20.6, 0xb7bcbe); k.hcyl('metal', 15.4, 40.4, -20.5, 8, 0.5, 0xc6cacb, false, 8);
  }
}

export function serviceTower(k: HallKit): void {
  const { u0, u1, v0, v1, top, mid, uu, box, boxTop } = SH, R = A.roof - 0.1;
  const W = west(u0, v0), nw = north(u1, v0), sw = south(u0, v1), wl = v1 - v0;
  // shaft: an L above, a full rectangle below the balcony; the lower part stands a little proud
  blind(k, W, 0, mid - v0, 39.2, top, 0, [43.3, 47.4], PALE); blind(k, nw, 0, u1 - u0, 39.2, top, 0, [43.3, 47.4]);
  blind(k, west(u0 - 0.3, v0 - 0.3), 0, mid - v0 + 0.3, R, 39.2, 0, JT, PALE); blind(k, north(u1, v0 - 0.3), 0, u1 - u0 + 0.3, R, 39.2, 0, JT);
  k.upPoly('stone', [[u0 - 0.3, 39.2, v0 - 0.3], [u1, 39.2, v0 - 0.3], [u1, 39.2, v0], [u0 - 0.3, 39.2, v0]], WORN); k.upPoly('stone', [[u0 - 0.3, 39.2, v0], [u0, 39.2, v0], [u0, 39.2, mid], [u0 - 0.3, 39.2, mid]], WORN);
  blind(k, west(uu, mid), 0, v1 - mid, boxTop, top, 0, [47.4], PALE); blind(k, south(u0, mid), 0, uu - u0, boxTop, top, 0, [47.4]); blind(k, south(uu, v1), 0, u1 - uu, boxTop - 1, top, 0, [47.4], PALE);
  blind(k, east(u1, v1), 0, wl, T.roof, top, 0, [43.3, 47.4]);
  blind(k, sw, 0, u1 - u0, R - 8, boxTop - 1, 0, [6.6, 10.7, ...JT], PALE);
  // slots of the west side: stair landings open to the air over a glazed strip
  const a = mid - v0 + 0.1, b = a + 3.9, e = wl;
  k.wbox('stone', W, b, e, R, 38.9, -0.5, 0, PALE, 'kbt'); if (k.detail < 2) for (const j of JT.slice(1)) for (const d of [0, -0.42]) if (j < 38.5) k.panel('stone', W, b, e, j + d - 0.025, j + d + 0.025, 0.006, JOINT);
  k.panel('stone', W, a - 0.1, b, R, 38.9, -0.9, 0x5c5952);
  for (let i = 0; i < 6; i++) {
    const J = 39.25 - i * FL; // storey head
    k.wbox('stone', W, a - 0.1, b, J - 1.1, J - 0.0 + (i ? 0 : -0.35), -0.9, 0, PALE, 'k');
    k.wbox('stone', W, a - 0.1, b, J - 2.36, J - 2.03, -0.9, 0, PALE, 'k'); k.wbox('stone', W, (a + b) / 2 - 0.25, (a + b) / 2 + 0.25, J - 2.1, J - 1.05, -0.9, 0, PALE, 'kt');
    k.wbox('stone', W, a - 0.1, b, J - FL, J - 3.45, -0.9, 0, PALE, 'k'); glass(k, W, a, b, J - 3.45, J - 2.36, -0.12, 3);
  }
  for (let i = 0; i < 8; i++) { const J = 47.35 - i * FL; if (J - 1 < R) break; const o = J < 39.6 ? 0.32 : 0.02; k.panel('glass', W, 0.75, 1.25, J - 1.0, J - 0.1, o, 0xffffff); if (J < 39) { k.panel('glass', W, e - 2.2, e - 1.7, J - FL + 0.15, J - FL + 1.1, 0.02, 0xffffff); } }
  // tall windows on the south side, slots and small windows on the north
  for (let i = 0; i < 7; i++) { const J = 39.25 - i * FL; if (J - 3.9 > 7) glass(k, sw, 1.2, 1.75, J - 3.9, J - 1.4, 0.02, 0); if (J - 2 > R) { k.panel('glass', nw, 8.4, 9.1, J - 1.2 - FL, J + 1.7 - FL, 0.32, 0xffffff); k.panel('glass', nw, 3.3, 3.8, J - 0.9 - FL, J + 0.2 - FL, 0.32, 0xffffff); } }
  if (k.detail < 2) { k.panel('glass', nw, 7.2, 7.9, 39.4, 41.4, 0.02, 0xffffff); k.panel('glass', nw, 7.2, 7.9, 42.6, 45.6, 0.02, 0xffffff); }
  // balcony room: deep band, dark opening that turns the corners, solid parapet, coffered soffit
  const bw = west(box, mid), bl = v1 - mid, d = u0 - box;
  k.box('stone', box, uu, 42.2, boxTop, mid, v1, WORN, ''); k.hpoly('roof', [[box + 0.3, mid + 0.3], [uu, mid + 0.3], [uu, v1 - 0.3], [box + 0.3, v1 - 0.3]], [], boxTop - 0.02, ROOF_G);
  k.wbox('stone', bw, 0, bl, 38.95, 40.4, -0.25, 0, PALE, ''); k.box('stone', box, u0 + 0.4, 38.95, 40.4, v1 - 0.25, v1, PALE, ''); k.box('stone', box, u0 + 0.4, 38.95, 40.4, mid, mid + 0.25, PALE, '');
  k.box('stone', box, u0 + 0.5, 38.95, 39.3, mid, v1, PALE, '');
  k.panel('glass', west(u0 + 0.2, mid), 0, bl, 39.3, 42.2, 0, 0xffffff); k.box('stone', u0 + 0.2, uu, 38.9, 42.2, mid + 0.1, v1 - 0.05, CONC, 'bt');
  k.box('stone', box + 0.02, box + 0.5, 40.4, 42.2, v1 - 0.5, v1 - 0.02, CONC, 'bt'); k.box('stone', box + 0.02, box + 0.5, 40.4, 42.2, mid + 0.02, mid + 0.5, CONC, 'bt');
  if (k.detail < 2) {
    for (const y of [40.75]) k.wbox('metal', bw, 0.1, bl - 0.1, y, y + 0.06, -0.15, -0.09, 0x9aa0a2, '');
    for (let i = 0; i <= 4; i++) { const v = mid + (i * (bl - 0.3)) / 4; k.box('stone', box + 0.1, u0, 38.5, 38.96, v, v + 0.3, CONC, 't'); }
    for (const u of [box + 0.1, box + d / 2]) k.box('stone', u, u + 0.3, 38.5, 38.96, mid, v1, CONC, 't');
    // slab over the opening round the south corner
    const q = P(sw); k.upPoly('stone', [q(0.2, 0, 41.75), q(3.9, 0, 41.75), q(3.9, 1.3, 41.5), q(0.2, 1.3, 41.5)], WORN); k.poly('stone', [q(0.2, 0, 41.0), q(3.9, 0, 41.0), q(3.9, 1.3, 41.3), q(0.2, 1.3, 41.3)], CONC, 0.8); k.quad('stone', q(0.2, 1.3, 41.3), q(3.9, 1.3, 41.3), q(3.9, 1.3, 41.5), q(0.2, 1.3, 41.5), CONC);
    for (const s of [0.2, 3.9]) { const r = [q(s, 0, 41.0), q(s, 1.3, 41.3), q(s, 1.3, 41.5), q(s, 0, 41.75)]; k.poly('stone', s > 1 ? r.reverse() : r, CONC, 0.9); }
    k.panel('glass', sw, 0.5, 3.6, 39.5, 41.0, 0.03, 0xffffff);
  }
  // roofs, the lift motor room to the east, the flue
  k.hpoly('roof', [[u0 + 0.3, v0 + 0.3], [u1 - 0.3, v0 + 0.3], [u1 - 0.3, v1 - 0.3], [uu + 0.3, v1 - 0.3], [uu + 0.3, mid - 0.3], [u0 + 0.3, mid - 0.3]], [], top - 0.8, ROOF_G);
  for (const [x, len] of [[east(u0 + 0.3, mid), mid - v0], [{ p0: [u1 - 0.3, v0], dir: DIR.W } as WallRef, wl], [south(u0, v0 + 0.3), u1 - u0], [north(u1, v1 - 0.3), u1 - uu]] as [WallRef, number][]) if (k.detail < 2) k.panel('stone', x, 0, len, top - 0.8, top, 0, WORN);
  for (const [x, len] of [[W, mid - v0], [nw, u1 - u0], [south(uu, v1), u1 - uu], [west(uu, mid), v1 - mid], [east(u1, v1), wl], [south(u0, mid), uu - u0]] as [WallRef, number][]) if (k.detail < 2) k.wbox('stone', x, 0, len, top - 0.02, top, -0.3, 0, WORN, 'bk');
  k.box('stone', u1, 5.3, T.roof, boxTop, -29.6, -18.8, CONC, 'b');
  if (k.detail < 2) { k.column('metal', -5.5, -20.6, top - 0.8, 51.0, 0.16, 0.16, 0x8f979a, 6); k.column('metal', -5.5, -20.6, 51.0, 52.1, 0.42, 0.42, 0x3d4143, 8); for (let i = 0; i < 4; i++) k.column('metal', -11.5 + i * 2.6, -31.2, top - 0.8, 50.8 + (i % 2) * 0.8, 0.05, 0.04, 0xc3c7c8, 4); }
}

/** Raised half of the courtyard, the stepped way down beside the tower, the sunk yard and the open shed. */
export function court(k: HallKit): void {
  const D = 6.42, pave = k.detail === 2 ? 'stone' : 'paving';
  k.hpoly(pave, [[L.u1, -7.6], [14.7, -7.6], [14.7, 6.9], [16, 6.9], [16, 13.2], [L.u1, 13.2]], [], D, BRICK);
  k.hpoly(pave, [[16, 6.9], [39.6, 6.9], [39.6, 13.2], [16, 13.2]], [], D, BRICK); k.hpoly(pave, [[30.6, -10.8], [39.6, -10.8], [39.6, 6.9], [30.6, 6.9]], [], D, BRICK);
  // one step and a strip of paving on the level of the lawn
  k.box('stone', 14.7, 30.6, 5.4, D - 0.17, 6.1, 6.3, PALE); k.hpoly(pave, [[14.7, 6.3], [30.6, 6.3], [30.6, 6.9], [14.7, 6.9]], [], D - 0.17, BRICK); k.hpoly(pave, [[14.7, 4.5], [30.6, 4.5], [30.6, 6.1], [14.7, 6.1]], [], D - 0.34, BRICK);
  for (const [a, b, c, d] of [[14.5, 14.7, -7.6, 6.9], [14.7, 30.6, 6.8, 7.0], [30.5, 30.7, -10.8, 6.9], [39.4, 39.7, -10.8, 13.2], [30.5, 39.7, -11, -10.8]]) k.box('stone', a, b, 5.4, D + 0.02, c, d, PALE);
  // wall to the sunk yard and the parapet on it
  const s = south(L.u1, 13.3);
  k.wbox('stone', s, 0, 16 - L.u1, 1.5, 7.5, -0.35, 0, CONC, ''); if (k.detail < 2) k.wbox('stone', s, 0, 16 - L.u1, 7.3, 7.5, -0.42, 0.07, PALE, '');
  k.wbox('stone', north(9, -7.6), 0, 9 - L.u1 - 2.4, 2, 7.45, -0.3, 0, CONC, ''); k.box('stone', L.u1, L.u1 + 2.4, 2, D + 0.01, -7.65, -7.5, CONC);
  k.hpoly('stone', [[L.u1, 13.2], [15.9, 13.2], [15.9, C.v0], [L.u1, C.v0]], [], 2.36, 0xa09b91);
  k.box('stone', 15.4, 15.9, 1.5, 6.4, 13.2, C.v0, CONC, '');
  // broad steps from the passage under the link up to the terrace
  const n = 20, u0 = -2, run = 15.4 / n, h0 = 2.78;
  k.hpoly('stone', [[L.u1, T.v1], [u0, T.v1], [u0, -7.6], [L.u1, -7.6]], [], h0, 0xa7a297);
  if (k.detail === 2) k.upPoly('stone', [[u0, h0, T.v1], [u0 + 15.4, D, T.v1], [u0 + 15.4, D, -7.6], [u0, h0, -7.6]], 0xa7a297);
  else for (let i = 0; i < n; i++) k.box('stone', u0 + i * run, u0 + 15.4 + 0.3, h0 - 0.3, h0 + ((i + 1) * (D - h0)) / n, T.v1 - 0.2, -7.6, i % 2 ? 0xa39e93 : 0xaca79c, 'b');
  // shed: light steel roof on concrete posts, glazed to the court
  k.box('metal', 15.9, 35.8, 10.0, 10.4, 13.2, 20.8, 0xb9c4ca, ''); k.box('stone', 16.6, 35.2, 5.5, 10.0, 14.6, 20.6, PANEL, 'bt');
  for (let i = 0; i < 6; i++) { k.wbox('stone', north(35.4, 13.5), i * 3.75, i * 3.75 + 0.4, 5.5, 10, -0.4, 0, CONC, 'b'); if (i < 5) glass(k, north(35.2, 14.6), i * 3.72 + 0.2, (i + 1) * 3.72 - 0.2, 6.5, 9.6, 0.03, 2); }
  // seats round the two oaks of the west plaza
  for (const [u, v] of [[-31, -0.6], [-32, 13]]) { for (const [a, b, c, d] of [[-2.4, 2.4, -2.4, -1.95], [-2.4, 2.4, 1.95, 2.4], [-2.4, -1.95, -1.95, 1.95], [1.95, 2.4, -1.95, 1.95]]) k.box('stone', u + a, u + b, 1.5, 2.75, v + c, v + d, CONC); }
}

const hall: Landmark = {
  id: 'bauer-wurster-hall',
  name: 'Bauer Wurster Hall',
  replaces: ['r6415953'],
  views: [
    { name: 'Bauer Wurster Hall from the west', pos: P3(-100, 3.6, 24), target: P3(-12, 19, -6) },
    { name: 'Bauer Wurster Hall south-west corner', pos: P3(-55, 3.6, 12), target: P3(-24, 17, -20) },
    { name: 'Bauer Wurster Hall courtyard', pos: P3(34, 8.1, 4), target: P3(6, 17, -10) },
    { name: 'Bauer Wurster Hall from the north-west', pos: P3(-110, 48, -110), target: P3(-4, 18, -12) },
  ],
  clearTrees: [[16, 17, 5], [4, 17, 8], [-12, -24, 8], [10, -24, 12]].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('bauer-wurster-hall', F, 62, hallMaterials(ctx, { bearing: (9.412 * Math.PI) / 180, slab: 1.2 }), (k) => { northBlock(k); link(k); southBlock(k); tower(k); serviceTower(k); court(k); }, 50, 280);
    const k = new HallKit(F), s = new Solids(ctx, k);
    // blocks (the porch of the link stays open, the light well too)
    s.box(A.u0, WELL.u0, A.v0, A.v1, -1, A.roof); s.box(WELL.u0, WELL.u1, A.v0, WELL.v0, -1, A.roof); s.box(WELL.u0, WELL.u1, WELL.v1, A.v1, -1, A.roof); s.box(WELL.u0, WELL.u1, WELL.v0, WELL.v1, -1, WELL.y); s.box(WELL.u1, A.u1, A.v0, A.v1, -1, A.roof);
    const p = (L.v1 - L.v0 - 0.2) / 11, pv = L.v0 + 2.42 * p;
    s.box(L.u0, L.u1, pv, L.v1, -1, L.roof); s.box(L.u0 + 5, L.u1, L.v0, pv, -1, L.roof); s.box(L.u0, L.u0 + 5, L.v0, pv, 5.55, L.roof); s.box(L.u0, L.u0 + 5, L.v0, pv, -1, 2.3);
    for (const q of [0.35, 1.22 * p, 2.36 * p]) s.box(L.u0 - 0.4, L.u0 + 0.9, L.v0 + q - 0.3, L.v0 + q + 0.3, 2, 5.55);
    s.box(C.u0, C.u1, C.v0, C.v1, -2, C.roof); s.box(27.8, 34, 25, 29.7, 0, 23.7); s.box(30.6, 34.5, 33.3, 38.8, 0, 21.1); s.box(30.6, 34.4, 40, 42.2, 0, 15.2); s.box(-10, -3.6, 25.5, 29.6, C.roof, 24.3); s.box(-10, -3.6, 29.6, 37.4, C.roof, 21.9);
    s.box(T.u0, T.u1, T.v0, T.v1, 2, T.roof); s.box(CAP.u0, CAP.u1, CAP.v0, CAP.v1, 2, T.roof); s.box(CAP.u0, CAP.u1, CAP.v0, -25.2, T.roof, 42.35);
    s.box(SH.u0 - 0.3, SH.u1, SH.v0 - 0.3, SH.mid, 6, SH.top - 0.8); s.box(SH.uu, SH.u1, SH.mid, SH.v1, 6, SH.top - 0.8); s.box(SH.u0, SH.uu, SH.mid, SH.v1, 6, 38.95); s.box(SH.box, SH.uu, SH.mid, SH.v1, 38.95, SH.boxTop); s.box(SH.u1, 5.3, -29.6, -18.8, T.roof, SH.boxTop);
    // parapets of the roofs one can walk
    for (const [a, b, c, d, y, t] of [[A.u0, A.u0 + REC, A.v0, A.v1, A.roof, A.top], [A.u0, A.u1, A.v0, A.v0 + REC, A.roof, A.top], [A.u0, L.u0, A.v1 - REC, A.v1, A.roof, A.top], [L.u0, L.u0 + REC, L.v0, L.v1, L.roof, L.top], [L.u1 - REC, L.u1, T.v1, L.v1, L.roof, L.top], [C.u0, C.u0 + REC, C.v0, C.v1, C.roof, C.top], [C.u0, C.u1, C.v1 - REC, C.v1, C.roof, C.top], [T.u0, T.u1, T.v1 - REC, T.v1, T.roof, T.top], [T.u0, T.u1, T.v0, T.v0 + 0.5, T.roof, T.top]]) s.box(a, b, c, d, y, t);
    // courtyard
    s.box(L.u1, 14.7, -7.6, 13.3, 1, 6.42); s.box(14.7, 39.6, 6.9, 13.2, 1, 6.42); s.box(30.6, 39.6, -10.9, 6.9, 1, 6.42); s.box(14.7, 30.6, 6.1, 6.9, 1, 6.25); s.box(L.u1, 16, 12.95, 13.3, 6.4, 7.5); s.box(L.u1 + 2.4, 9, -7.6, -7.3, 6.3, 7.45);
    s.box(L.u1, 15.9, 13.3, C.v0, 1, 2.36); s.box(15.9, 35.8, 13.2, 20.8, 10, 10.4); s.box(16.6, 35.2, 14.6, 20.6, 4, 10);
    for (let i = 0; i < 20; i++) s.box(-2 + i * 0.77, 13.7, T.v1, -7.6, 2, 2.78 + ((i + 1) * 3.64) / 20);
    s.box(L.u1, -2, T.v1, -7.6, 2, 2.78);
    for (const [u, v] of [[-31, -0.6], [-32, 13]]) for (const [a, b, c, d] of [[-2.4, 2.4, -2.4, -1.95], [-2.4, 2.4, 1.95, 2.4], [-2.4, -1.95, -1.95, 1.95], [1.95, 2.4, -1.95, 1.95]]) s.box(u + a, u + b, v + c, v + d, 1.5, 2.75);
    { const [x, z] = F.xz(L.u0 + 2.2, L.v0 + 3.6); ctx.addLamp(x, BASE + 5.3, z, { intensity: 0.8 }); }
    return lod;
  },
};


export default hall;
