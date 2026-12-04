/**
 * Hotel Durant (Graduate Berkeley), Durant Avenue at Bowditch Street: white walls with navy trim, the block at the corner with the upright
 * HOTEL sign and the flag, a recessed middle with a navy top storey under a strip of tiles, the restaurant with striped awnings in front.
 *
 * Evidence
 * - Plan, roofs, parapets, roof houses, low front parts: lidar of 2021 in the frame of the outline (OpenStreetMap way 271979971), 0.5 m.
 * - Both street fronts: photograph "Hotel Durant in Berkeley" on Wikimedia Commons from across the junction. Its camera was fitted to five
 *   corners of the parapet in the lidar; windows, belts, sign, awnings, doors and fire escape were read off the walls.
 * Approximate: the south and east walls, the parts of the Bowditch Street ground floor that a tree hides, the terrace east of the entrance.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { buildLevels, Frame, hallMaterials, HallKit, lettering, Solids, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { Face, flight, parapet, pitched, plane, rect } from '../north/parts';
import { arc, bars, domeAwning, fireEscape, type Box } from '../town/parts';

const BASE = 84, F = new Frame(138, 461, (-9.95 * Math.PI) / 180, BASE);
const WHITE = 0xe4e5e4, NAVY = 0x2b3545, SASH = 0x47454a, TILE = 0xa36b52, FLAT = 0x75797d, YELLOW = 0xd2ad55, STRIPE = 0xeae6d8, CREAM = 0xd9d2bd, SIGN = 0xb4b8bd, IRON = 0xdfe1e2, DARK = 0x33353a;

/** Outline of the six storeys, clockwise from the corner of the streets. */
const RING: UV[] = [[-24.4, -16.6], [-15.6, -16.6], [-15.6, -12.4], [-2, -12.4], [-2, -13.3], [21.9, -13.3], [21.9, 0], [18.7, 0], [18.7, 10], [21.9, 10], [21.9, 18.5], [6, 18.5], [6, 3.5], [-15.3, 3.5], [-15.3, 4.6], [-24.4, 4.6]];
const SILLS = [7.2, 10.46, 13.72, 17, 20.28], WH = 1.72, ROOF = 23.4, TOP = 24.55;
/** Windows along each side: middle (u or v) and width. Sides are numbered by their first corner in RING. */
const twins = (from: number, n: number, pitch: number): [number, number][] => Array.from({ length: n }, (_, i): [number, number][] => [[from + i * pitch, 0.75], [from + i * pitch + 1.45, 0.75]]).flat();
const WINDOWS: Record<number, [number, number][]> = {
  0: [[-18.65, 0.8], [-19.97, 0.8], [-21.35, 0.8]], 2: [[-4.15, 1.2], [-7.45, 1.2], [-10.75, 1.2], [-14, 1.1]], 4: [[-0.45, 0.95], ...twins(3.7, 5, 3.9)], 5: [[-10.5, 0.9], [-7, 0.9], [-3.5, 0.9]], 7: [[2.4, 0.9], [5.6, 0.9], [8.4, 0.9]], 9: [[12.4, 0.9], [15.8, 0.9]], 10: twins(7.8, 4, 3.6), 11: [[16, 0.9], [12.6, 0.9], [9.2, 0.9], [5.8, 0.9]], 12: [[4, 0.9], [0.6, 0.9], [-2.8, 0.9], [-6.2, 0.9], [-9.6, 0.9], [-13, 0.9]], 14: twins(-22.8, 2, 3.8),
  15: [[-14.85, 0.78], [-11.1, 0.74], [-9.5, 0.74], [-7, 1], [-4.75, 0.7], [-2.65, 0.7], [0, 0.65], [1.4, 0.65]],
};
const LOW: Box = [-15.9, -2.1, -17.2, -12.4], BACKS: [Box, number][] = [[[-24.4, -11, 4.6, 7.2], 6.3], [[-17.6, -14.8, 7.2, 8], 9.2], [[-11, 1.8, 3.5, 7.6], 4.3], [[18.7, 21.4, 0.2, 9.8], 4.1]], HOUSES: [Box, number][] = [[[-0.2, 6.2, -6.6, 0.4], 27], [[6.2, 14.4, -5.3, 0.4], 28]];

/** Walls of a side of the ring with their windows; `more` adds to the ground floor. */
function side(k: HallKit, i: number, g: (u: number, v: number) => number, top: number, more?: (f: Face, s: (c: number) => number) => void): void {
  const b = RING[i], a = RING[(i + 1) % RING.length], { w, len } = wallAB(a, b), alongU = Math.abs(w.dir[0]) > 0.5, s = (c: number) => Math.abs(c - (alongU ? a[0] : a[1])), y0 = Math.min(g(...a), g(...b)) - 0.5, f = new Face(k, w, len, [{ y0, y1: top, color: WHITE }], { frame: SASH, depth: 0.18, blinds: 0.3, blindColor: 0xc9c4b6 });
  for (const [c, wd] of WINDOWS[i] ?? []) for (const y of SILLS) { if (y + WH > top) continue; f.open({ s0: s(c) - wd / 2, s1: s(c) + wd / 2, y0: y, y1: y + WH, panes: [1, 2] }); f.then((r) => { if (!k.detail) k.wbox('stone', r, s(c) - wd / 2 - 0.06, s(c) + wd / 2 + 0.06, y - 0.1, y, 0, 0.07, WHITE, 'k'); }); }
  more?.(f, s); f.done();
}
/** Navy mouldings along a front: at the foot of the parapet, on its top. */
function trims(k: HallKit, i: number, e0 = 0, e1 = 0): void {
  const { w, len } = wallAB(RING[(i + 1) % RING.length], RING[i]);
  k.wbox('stone', w, -e0, len + e1, 22.95, 23.08, 0, 0.12, NAVY, 'k'); k.wbox('stone', w, -e0, len + e1, 23.08, 23.28, 0, 0.22, NAVY, 'k'); k.wbox('stone', w, -e0, len + e1, TOP - 0.24, TOP + 0.03, -0.36, 0.14, NAVY, '');
}
const urn = (k: HallKit, u: number, v: number, y: number, h = 0.75) => { if (k.detail < 2) k.lathe('stone', u, y, v, [[0.16, 0], [0.16, h * 0.18], [0.07, h * 0.28], [0.17, h * 0.5], [0.1, h * 0.68], [0.12, h * 0.8], [0, h]], WHITE, k.detail ? 5 : 8); };
/** White relief in a square field: a ring and a frame. */
function relief(k: HallKit, w: WallRef, s: number, y: number, r: number, out: number): void {
  if (k.detail) return;
  bars(k, w, arc(s, y, r * 0.62, 0, 360, 12), 0.035, out, out + 0.04, 0xcfd1d1); bars(k, w, [[s - r, y - r], [s + r, y - r], [s + r, y + r], [s - r, y + r], [s - r, y - r]], 0.025, out, out + 0.03, 0xcfd1d1); k.panel('stone', w, s - 0.1, s + 0.1, y - 0.1, y + 0.1, out + 0.02, 0xc4c7c8);
}

function corner(k: HallKit, g: (u: number, v: number) => number): void {
  side(k, 0, g, ROOF, (f, s) => {
    for (const c of [-18.25, -19.75, -21.25]) f.open({ s0: s(c) - 0.6, s1: s(c) + 0.6, y0: 0.88, y1: 4.5, panes: [2, 4], depth: 0.35 });
    f.then((w) => {
      for (const c of [-17.45, -19, -20.5, -22.05]) k.wbox('stone', w, s(c) - 0.15, s(c) + 0.15, 0.6, 5.95, 0, 0.1, NAVY, 'b'); k.wbox('stone', w, s(-17.3), s(-22.2), 5.75, 6.05, 0, 0.12, NAVY, 'k'); k.wbox('stone', w, s(-17.3), s(-22.2), 4.5, 4.66, 0, 0.1, NAVY, 'k');
      for (const c of [-18.25, -19.75, -21.25]) relief(k, w, s(c), 5.2, 0.5, 0.01);
      if (k.detail < 2) for (const [c, h] of [[-17.95, 0.07], [-19.31, 0.14], [-20.66, 0.14], [-22.05, 0.07]]) k.wbox('stone', w, s(c) - h, s(c) + h, 6.75, 22.95, 0, 0.09, WHITE, 'tb');
      for (const c of [-17.9, -19.97, -22]) relief(k, w, s(c), 23.78, 0.38, 0.01);
    });
  });
  side(k, 15, g, ROOF, (f, s) => {
    for (const c of [-14.4, -10.15, -5.95, 1.2]) {
      f.open({ s0: s(c) - 0.78, s1: s(c) + 0.78, y0: 1.1, y1: 4.35, panes: [2, 3], depth: 0.25 });
      f.then((w) => { // navy surround with a wavy pelmet
        if (k.detail === 2) return;
        for (const e of [-1, 1]) k.wbox('stone', w, s(c) + e * 0.87 - 0.1, s(c) + e * 0.87 + 0.1, 1, 4.6, 0, 0.1, NAVY, 'k'); k.wbox('stone', w, s(c) - 1.05, s(c) + 1.05, 0.8, 1.1, 0, 0.22, NAVY, 'k'); k.wbox('stone', w, s(c) - 1, s(c) + 1, 4.32, 4.62, 0, 0.2, NAVY, 'k');
        if (!k.detail) for (let i = 0; i < 4; i++) k.wbox('stone', w, s(c) - 0.9 + i * 0.5, s(c) - 0.6 + i * 0.5, 4.62, 4.72, 0, 0.2, NAVY, 'kb');
      });
    }
    f.then((w) => {
      if (!k.detail) { [...'HENRY'].forEach((ch, i) => lettering(k, w, s(-16.1), 4.75 - i * 0.84, ch, 0.42, NAVY, 0.03, 0.17)); k.panel('stone', w, s(-16.16), s(-16.06), 0.92, 1.06, 0.03, NAVY); lettering(k, w, s(-16.1), 0.42, 'S', 0.42, NAVY, 0.03, 0.17); }
      if (!k.detail) { k.wbox('stone', w, s(-13.84) - 0.04, s(-13.84) + 0.04, 6.7, 24.2, 0, 0.1, 0xc9cbcc, 'tb'); for (const c of [-8.2, -3.2, 3.4]) k.panel('stone', w, s(c) - 0.4, s(c) + 0.4, -0.35, 0, 0.01, DARK); }
      for (const c of [-9, 0.2]) relief(k, w, s(c), 23.78, 0.3, 0.01);
      fireEscape(k, w, s(-7.9), s(-3.2), [6.05, 9.25, 12.5, 15.75, 19], 1.1, IRON, 25.4);
    });
  });
  side(k, 14, g, ROOF); side(k, 1, g, ROOF); side(k, 13, g, ROOF);
  // belt over the ground floor, round the corner and on over the low part to the south
  for (const { w, len } of [wallAB([-15.6, -16.6], [-24.4, -16.6]), wallAB([-24.4, -16.6], [-24.4, 7.2])]) { k.wbox('stone', w, w.dir[0] ? 0 : -0.3, len + (w.dir[0] ? 0.3 : 0), 6.1, 6.42, 0, 0.3, NAVY, 'kt'); const P = (s: number, y: number, o: number): V3 => [w.p0[0] + w.dir[0] * s - w.dir[1] * o, y, w.p0[1] + w.dir[1] * s + w.dir[0] * o], a = w.dir[0] ? 0 : -0.3, b = len + (w.dir[0] ? 0.3 : 0); k.quad('stone', P(a, 6.42, 0.3), P(b, 6.42, 0.3), P(b, 6.75, 0.02), P(a, 6.75, 0.02), NAVY, 1.35); }
  trims(k, 0, 0.14, 0.14); trims(k, 15, 0.14, 0.14); for (const u of [-17.8, -19.25, -20.9, -22.4]) urn(k, u, -16.45, TOP, 0.8);
  sign(k);
}

/** Upright sign that stands out over Durant Avenue, its letters one under the other on both faces. */
function sign(k: HallKit): void {
  const [u0, u1, v0, v1, y0, y1] = [-23.88, -23.62, -18.3, -16.75, 14.95, 22.75];
  k.box('stone', u0, u1, y0, y1, v0, v1, SIGN, ''); k.box('stone', u0, u1, y1, y1 + 0.3, v0 + 0.22, v1 - 0.22, SIGN, 'b'); k.box('stone', u0, u1, y0 - 0.28, y0, v0 + 0.3, v1 - 0.3, SIGN, 't');
  if (k.detail === 2) return;
  for (const { w, len } of [wallAB([u0, v0], [u0, v1]), wallAB([u1, v1], [u1, v0])]) {
    bars(k, w, [[0.05, y0], [0.05, y1], [0.27, y1 + 0.05], [0.27, y1 + 0.3], [len - 0.27, y1 + 0.3], [len - 0.27, y1 + 0.05], [len - 0.05, y1], [len - 0.05, y0], [len - 0.33, y0 - 0.05], [len - 0.33, y0 - 0.28], [0.33, y0 - 0.28], [0.33, y0 - 0.05], [0.05, y0]], 0.05, 0, 0.04, NAVY);
    [...'HOTEL'].forEach((ch, i) => { const y = y1 - 1.55 - i * 1.42; if (k.detail) { k.panel('stone', w, 0.45, len - 0.45, y, y + 1, 0.03, WHITE); return; } lettering(k, w, len / 2 + 0.05, y - 0.05, ch, 1.05, NAVY, 0.012, 0.2); lettering(k, w, len / 2, y, ch, 1.05, WHITE, 0.03, 0.15); });
  }
  for (const y of [16.5, 19, 21.5]) k.box('metal', u0 + 0.1, u1 - 0.1, y, y + 0.08, v1, -16.6, NAVY, '');
}

function middle(k: HallKit, g: (u: number, v: number) => number): void {
  side(k, 2, g, 19.6);
  // top storey: navy timber with white panels, on brackets, under a strip of tiles
  const { w, len } = wallAB([-2, -12.75], [-15.6, -12.75]), s = (u: number) => -2 - u, f = new Face(k, w, len, [{ y0: 19.6, y1: 22.75, color: NAVY }], { frame: SASH, depth: 0.16 });
  for (const [c, wd] of WINDOWS[2]) f.open({ s0: s(c) - wd / 2, s1: s(c) + wd / 2, y0: 20.2, y1: 22.05, panes: [1, 2] });
  f.then((r) => { if (k.detail < 2) for (const [a, b] of [[-2.15, -3.3], [-4.95, -6.65], [-8.25, -9.95], [-11.55, -13.25]]) { k.panel('stone', r, s(a), s(b), 20.1, 22.25, 0.03, WHITE); relief(k, r, (s(a) + s(b)) / 2, 21.2, 0.42, 0.04); } if (!k.detail) for (let u = -2.4; u > -15.5; u -= 1.65) k.wbox('stone', r, s(u) - 0.12, s(u) + 0.12, 19.1, 19.6, -0.35, 0.02, NAVY, 't'); });
  f.done(); k.box('stone', -15.6, -2, 19.55, 19.62, -12.8, -12.4, NAVY, 't');
  pitched(k, rect(-15.6, -2, -13.15, -10), plane(0, -13.15, 22.75, 0, 1, 0.45), { color: TILE, lay: 'seam', pitch: 0.3, mat: 'tile' }); k.quad('stone', [-15.6, 22.6, -13.15], [-2, 22.6, -13.15], [-2, 22.6, -12.75], [-15.6, 22.6, -12.75], NAVY, 0.8); k.quad('stone', [-2, 22.6, -13.15], [-15.6, 22.6, -13.15], [-15.6, 22.78, -13.15], [-2, 22.78, -13.15], NAVY); k.quad('stone', [-15.6, ROOF, -10], [-2, ROOF, -10], [-2, 24.16, -10], [-15.6, 24.16, -10], WHITE);
}

function east(k: HallKit, g: (u: number, v: number) => number): void {
  side(k, 4, g, ROOF, (f, s) => {
    for (const [c] of WINDOWS[4].slice(3)) f.open({ s0: s(c) - 0.3, s1: s(c) + 0.3, y0: 5.55, y1: 6.75 });
    f.open({ s0: s(1.1), s1: s(-1.3), y0: 1.1, y1: 3.4, fill: 'door', doorColor: 0x3a3d45, depth: 0.3 });
    f.then((w) => {
      k.wbox('stone', w, s(7.6), s(1.75), 5.95, 6.45, 0, 1.2, NAVY, 'k'); if (k.detail < 2) { for (const c of [1.75, 7.4]) k.wbox('stone', w, s(c) - 0.3, s(c) + 0.3, 6.75, 22.95, 0, 0.1, WHITE, 'tb'); k.wbox('stone', w, s(18.6), s(9.8), 7, 7.14, 0, 0.35, WHITE, 'k'); }
      if (k.detail) return; // relief over the entrance: shield, scrolls, small obelisks
      const c = s(-0.45); k.wbox('stone', w, c - 0.7, c + 0.7, 5, 6.1, 0, 0.12, WHITE, 'k'); bars(k, w, arc(c, 6.35, 0.36, 0, 360, 12), 0.1, 0, 0.16, WHITE); bars(k, w, [[c - 0.9, 5.2], [c - 0.75, 6.1], [c - 0.35, 6.75], [c, 7], [c + 0.35, 6.75], [c + 0.75, 6.1], [c + 0.9, 5.2]], 0.1, 0, 0.14, WHITE); for (const e of [-1, 1]) k.wbox('stone', w, c + e * 0.9 - 0.09, c + e * 0.9 + 0.09, 5, 6.9, 0, 0.16, WHITE, 'k');
      for (const q of [2.6, 5.2, 12, 17]) relief(k, w, s(q), 23.78, 0.34, 0.01);
    });
  });
  for (const i of [3, 5, 6, 7, 8, 9, 10, 11, 12]) side(k, i, g, ROOF);
  trims(k, 3); trims(k, 4, 0.14, 0.14); for (const u of [2.6, 4.2, 5.5]) urn(k, u, -13.15, TOP, 0.8);
}

/** Restaurant and terrace in front of the hotel. */
function front(k: HallKit, g: (u: number, v: number) => number): void {
  const [u0, u1, v0, v1] = LOW, { w, len } = wallAB([u1, v0], [u0, v0]), s = (u: number) => u1 - u, y0 = g(u0, v0) - 0.5, f = new Face(k, w, len, [{ y0, y1: 4.9, color: WHITE }], { frame: DARK, depth: 0.2 }), at = [-4.52, -7.42, -10.85, -13.95];
  for (const c of at) f.open({ s0: s(c) - 1.3, s1: s(c) + 1.3, y0: 1.75, y1: 4.45, panes: [6, 5] });
  f.then((r) => { for (const c of at) domeAwning(k, r, s(c), 1.42, 3.95, 0.82, 0.8, YELLOW, STRIPE, 0.16); if (k.detail < 2) { k.wbox('stone', r, 0, len, 1.5, 1.7, 0, 0.08, WHITE, 'k'); k.wbox('stone', r, 0, len, -0.4, 0.75, 0, 0.07, WHITE, 'kb'); } });
  k.alwaysLit = 'mixed'; f.done(); k.alwaysLit = false;
  for (const [a, b] of [[[u1, v1], [u1, v0]], [[u0, v0], [u0, -16.6]]] as [UV, UV][]) { const q = wallAB(a, b); k.panel('stone', q.w, 0, q.len, y0, 4.9, 0, WHITE); }
  k.box('stone', u0 - 0.1, u1 + 0.3, 4.75, 5.08, v0 - 0.35, v1, NAVY, 't'); k.upPoly('stone', rect(u0 - 0.1, u1 + 0.3, v0 - 0.35, v1).map(([u, v]): V3 => [u, 5.08, v]), FLAT);
  if (k.detail < 2) for (const [a, b, c, d, h] of [[-15.4, -13.4, -15.8, -13.6, 6.3], [-12.6, -10.8, -14.8, -13, 6], [-8.4, -6.8, -15, -13.4, 5.9]]) k.box('stone', a, b, 5.08, h, c, d, 0x9a928a, 'b');
  // terrace: glass between dark posts on a low wall, awning in front of a flat roof, striped by the entrance
  const T = wallAB([21.4, -17.2], [1.2, -17.2]), t = (u: number) => 21.4 - u, n = 5, d = T.len / n;
  k.alwaysLit = 'mixed'; for (let i = 0; i < n; i++) { const a: UV = [21.4 - i * d, -17.2], b: UV = [21.4 - (i + 1) * d, -17.2], q = wallAB(a, b), gr = Math.max(g(...a), g(...b)), p = new Face(k, q.w, q.len, [{ y0: gr - 1.2, y1: 3.75, color: WHITE }], { frame: DARK, depth: 0.1 }); p.open({ s0: 0.08, s1: q.len - 0.08, y0: gr + 0.45, y1: 3.65, panes: [8, 3] }); p.done(); } k.alwaysLit = false;
  for (const [a, b] of [[[1.2, -17.2], [1.2, -13.3]], [[21.4, -13.3], [21.4, -17.2]]] as [UV, UV][]) { const q = wallAB(a, b); k.panel('stone', q.w, 0, q.len, g(...a) - 0.6, 4.4, 0, WHITE); }
  k.upPoly('stone', rect(1.2, 21.4, -16.4, -13.3).map(([u, v]): V3 => [u, 4.42, v]), CREAM);
  const slope = (a: number, b: number, c: number) => { k.quad('stone', [b, 3.5, -17.95], [a, 3.5, -17.95], [a, 4.45, -16.4], [b, 4.45, -16.4], c); if (k.detail < 2) { k.quad('stone', [a, 3.49, -17.95], [b, 3.49, -17.95], [b, 4.44, -16.4], [a, 4.44, -16.4], c, 0.55); k.quad('stone', [b, 3.28, -17.95], [a, 3.28, -17.95], [a, 3.5, -17.95], [b, 3.5, -17.95], c, 0.95); } };
  slope(7, 21.8, CREAM); if (k.detail) slope(-2, 7, 0xdeca92); else for (let i = 0; i < 30; i++) slope(-2 + i * 0.3, -2 + (i + 1) * 0.3, i % 2 ? STRIPE : YELLOW);
  k.upPoly('stone', rect(-2, 1.2, -16.4, -13.3).map(([u, v]): V3 => [u, 4.44, v]), CREAM); k.poly('stone', rect(-2, 1.2, -16.4, -13.3).map(([u, v]): V3 => [u, 4.4, v]), CREAM, 0.6);
  for (const u of [-1.85, 1.05]) { const b = g(u, -17.8); k.box('stone', u - 0.2, u + 0.2, b - 0.3, b + 2, -18, -17.6, WHITE, 'b'); urn(k, u, -17.8, b + 2, 0.7); }
  void t;
}

/** Steps and landing before the doors at the corner. */
const STAIR = { foot: [[-17.3, -19], [-22.3, -19]] as [UV, UV], head: [[-17.3, -17.5], [-22.3, -17.5]] as [UV, UV], floor: 0.85 };
function steps(k: HallKit, g: (u: number, v: number) => number, solids?: Solids): void {
  const lo = g(-19.8, -19.2); flight(k, STAIR.foot, STAIR.head, lo, STAIR.floor, 5, 0x4a5160, solids);
  if (solids) { solids.box(-22.3, -17.3, -17.5, -16.6, lo - 1, STAIR.floor); return; }
  k.box('stone', -22.3, -17.3, lo - 0.5, STAIR.floor, -17.5, -16.6, 0x4a5160, 'b'); if (k.detail === 2) return;
  for (const u of [-22.2, -17.4]) { const { w } = wallAB([u, -19.1], [u, -16.6]); bars(k, w, [[0, lo + 0.9], [1.6, STAIR.floor + 0.92], [2.5, STAIR.floor + 0.92]], 0.025, -0.02, 0.02, DARK); bars(k, w, [[2.5, STAIR.floor + 0.92], [1.6, STAIR.floor + 0.92], [0, lo + 0.9]], 0.025, -0.02, 0.02, DARK); for (const [s, y] of [[0.05, lo], [0.8, lo + 0.45], [1.6, STAIR.floor]]) k.wbox('metal', w, s - 0.02, s + 0.02, y, y + 0.92, -0.02, 0.02, DARK, 'b'); }
}

function flag(k: HallKit): void {
  const [u, v] = [-19.4, -15.1], top = 33.2; k.column('metal', u, v, ROOF, top, 0.08, 0.04, 0xdcdedf, 6); if (k.detail === 2) return;
  const n = k.detail ? 2 : 4, L = 2, H = 1.1, P = (i: number, y: number): V3 => [u + 0.05 + (L * i) / n * 0.86, y - 0.16 * (i / n), v + 0.12 * Math.sin((i / n) * 5) + (L * i) / n * 0.5];
  for (let i = 0; i < n; i++) for (let j = 0; j < 7; j++) { const c = j < 4 && i < n / 2 ? 0x2b3f78 : j % 2 ? 0xefece4 : 0xb23542, a = top - 0.1 - (H * (j + 1)) / 7, b = top - 0.1 - (H * j) / 7; k.quad('stone', P(i, a), P(i + 1, a), P(i + 1, b), P(i, b), c); k.quad('stone', P(i + 1, a), P(i, a), P(i, b), P(i + 1, b), c); }
}

function hotel(k: HallKit, g: (u: number, v: number) => number): void {
  corner(k, g); middle(k, g); east(k, g); front(k, g); steps(k, g); flag(k);
  // flat roof behind the parapet
  for (const [a, b, c, d] of [[-24.4, -15.4, -16.6, 4.6], [-15.4, 6, -10, 3.5], [-2, 21.9, -13.3, -10], [6, 21.9, -10, 0], [6, 18.7, 0, 10], [6, 21.9, 10, 18.5]]) k.upPoly('stone', rect(a, b, c, d).map(([u, v]): V3 => [u, ROOF, v]), FLAT);
  const inset = (ring: UV[]): UV[] => ring.map(([u, v], i) => { const p = RING[(i + RING.length - 1) % RING.length], q = RING[(i + 1) % RING.length], e = 0.15, out = (a: UV, b: UV): UV => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; }, m = out(p, [u, v]), n = out([u, v], q); return [u + (m[0] + n[0]) * e, v + (m[1] + n[1]) * e]; }), r = inset(RING), line = (pts: UV[]) => parapet(k, pts, pts.map(() => ROOF - 0.05), pts.map(() => TOP), 0.3, WHITE);
  line([...r.slice(3), r[0], r[1], [r[1][0], -9.9]]);
  for (const [b, h] of HOUSES) { k.box('stone', b[0], b[1], ROOF, h, b[2], b[3], WHITE, 'tb'); k.upPoly('stone', rect(...b).map(([u, v]): V3 => [u, h, v]), 0xc9cacb); }
  for (const [b, h] of BACKS) { const y0 = g(b[0], b[3]) - 0.5; k.box('stone', b[0], b[1], y0, h, b[2], b[3], WHITE, 'tb'); k.upPoly('stone', rect(...b).map(([u, v]): V3 => [u, h, v]), 0xa9aaab); }
  if (!k.detail) { const { w } = wallAB([-24.4, 4.6], [-24.4, 7.2]); k.panel('stone', w, 0.5, 1.05, 2, 4.15, 0.012, NAVY); k.panel('stone', w, 0.57, 0.98, 2.07, 4.08, 0.016, 0x3b4450); }
}

const at = (u: number, h: number, v: number): V3 => { const [x, z] = F.xz(u, v); return [x, BASE + h, z]; };
function build(ctx: LandmarkCtx) {
  const g = (u: number, v: number) => ctx.heightAt(...F.xz(u, v)) - BASE, k0 = new HallKit(F, 0), s = new Solids(ctx, k0), box = (b: Box, y: number) => s.box(...b, -1.5, y);
  for (const b of [[-24.4, -15.6, -16.6, 4.6], [-15.6, 6, -12.4, 3.5], [-2, 21.9, -13.3, 0], [6, 18.7, 0, 18.5], [18.7, 21.9, 10, 18.5]] as Box[]) box(b, ROOF);
  for (const [b, h] of [...HOUSES, ...BACKS]) box(b, h); box(LOW, 5.08); box([1.2, 21.4, -17.2, -13.3], 4.42); s.box(-23.9, -23.6, -18.3, -16.6, 14.7, 23); for (const u of [-1.85, 1.05]) s.box(u - 0.2, u + 0.2, -18, -17.6, 0, 3.2);
  steps(k0, g, s);
  return buildLevels('hotel-durant', F, 34, hallMaterials(ctx), (k) => hotel(k, g), 70, 210);
}

const durant: Landmark = {
  id: 'hotel-durant',
  name: 'Hotel Durant',
  replaces: ['w271979971'],
  clearShops: true,
  views: [
    { name: 'From across Durant Avenue and Bowditch Street', pos: at(-43.6, 2.2, -40.3), target: at(-12, 12, -10) },
    { name: 'Restaurant and entrance on Durant Avenue', pos: at(-9, 2.6, -36), target: at(-5, 6, -14) },
    { name: 'Roofs from the north-west', pos: at(-60, 50, -55), target: at(0, 14, 0) },
  ],
  build,
};
export default durant;
