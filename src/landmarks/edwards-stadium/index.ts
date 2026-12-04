/**
 * Edwards Stadium (Warren C. Perry and Stafford Jory, 1932): two concrete grandstands facing each other over the track, the
 * western one open behind battered piers towards Oxford Street, and the wall along Bancroft Way with its four pylons.
 *
 * Evidence
 * - Plan: OSM w109189912 and w109189909, aerial 2022, one frame turned 9.7 degrees with the track (65.90 m) as zero.
 * - Section of the seats, outer walls, press box, pylons (11.1, shoulders 6.5), Bancroft wall (3.6): lidar 2021.
 * - Outside: Flickr photos of the north-west corner and of the Bancroft gate; Commons "EdwardsStadiumBancroft" (pylon foot),
 *   "EdwardsStadiumFulton" (a bay of the west front), "Edwards Stadium", "George C. Edwards Stadium" (inside); seats close up
 *   on Flickr. Architects, date, battered columns: National Register nomination 93000263.
 * Approximate: 22 bays counted from the corner photo; the zigzag screens, frieze and reliefs are reduced to simple shapes;
 * the painted word on the eastern seats is left out; the back of the eastern stand (above the fields) is in no photo.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { parapet, tint } from '../north/parts';
import { plant, rail, sheet } from '../north/flat';

const BASE = 65.9, F = new Frame(-612, 352, (-9.7 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
const C = { conc: 0xa39b8b, dark: 0x877f71, seat: 0xb3bec6, white: 0xc9cac5, green: 0x3f6b4a, rail: 0x4b5258, inside: 0x6d5a49 };

/** One stand in its own terms: `d` metres from the front rail outwards. `s` = side (+1 east), `front` = u of the rail. */
interface Stand { s: 1 | -1; front: number; high: [number, number]; low: [number, number]; dLow: number; dHigh: number; y: [number, number][]; wallLow: number; wallHigh: number }
const WEST: Stand = { s: -1, front: -47.7, high: [-58.4, 64.2], low: [-75.9, 81.4], dLow: 17.6, dHigh: 25.2, y: [[1.2, 0.35], [5, 2.0], [12, 5.5], [18, 8.9], [25, 13.2]], wallLow: 9.4, wallHigh: 14.4 };
const EAST: Stand = { s: 1, front: 47.2, high: [-58.3, 64.5], low: [-76, 84], dLow: 17.6, dHigh: 25.4, y: [[1.2, 0.3], [2.6, 0.7], [12.6, 5.5], [18, 8.6], [25, 12.0]], wallLow: 9.4, wallHigh: 13.4 };
const seatY = (t: Stand, d: number): number => { const p = t.y; let i = 0; while (i < p.length - 2 && d > p[i + 1][0]) i++; return p[i][1] + ((p[i + 1][1] - p[i][1]) * (d - p[i][0])) / (p[i + 1][0] - p[i][0]); };
const AISLES = [-57.6, -45.4, -33.2, -21, -8.8, 3.4, 15.6, 27.8, 40, 52.2, 64.2];

function seats(k: HallKit, t: Stand): void {
  const U = (d: number) => t.front + t.s * d, row = k.detail === 0 ? 0.76 : k.detail === 1 ? 2.3 : 6, n = Math.round((t.dHigh - 1.2) / row);
  const strip = (d0: number, d1: number, v0: number, v1: number, y: number, yl: number, c: number) => {
    const [a, b] = [U(d0), U(d1)];
    k.upPoly('stone', [[a, y, v0], [a, y, v1], [b, y, v1], [b, y, v0]], c);
    k.quad('stone', t.s > 0 ? [a, yl, v0] : [a, yl, v1], t.s > 0 ? [a, yl, v1] : [a, yl, v0], t.s > 0 ? [a, y, v1] : [a, y, v0], t.s > 0 ? [a, y, v0] : [a, y, v1], c, 0.7);
  };
  strip(0.25, 1.2, t.low[0], t.low[1], seatY(t, 1.2), -0.3, C.conc);
  const press = t.s < 0 ? 21.2 : 99;
  for (let i = 0; i < n; i++) {
    const d0 = 1.2 + i * row, d1 = d0 + row, y = seatY(t, d1), yl = i ? seatY(t, d0) : seatY(t, 1.2);
    const inLow = d0 < t.dLow - 0.3, [v0, v1] = inLow ? t.low : t.high, e = inLow ? Math.min(d1, t.dLow) : d1;
    if (t.s > 0) strip(d0, e, v0, v1, y, yl, C.seat);
    else { // the middle of the western stand is painted white and ends at the press box
      strip(d0, e, v0, -33.2, y, yl, C.seat); strip(d0, e, 27.8, v1, y, yl, C.seat);
      if (d0 < press) strip(d0, e, -33.2, 27.8, y, yl, C.white);
    }
    if (k.detail === 0) for (const a of AISLES) { // half steps up the aisles
      if (inLow || (a > t.high[0] + 1 && a < t.high[1] - 1)) { if (t.s < 0 && d0 >= press && a > -33 && a < 27) continue; const x = U(d0 - 0.36); k.box('stone', Math.min(x, U(d0)), Math.max(x, U(d0)), yl, (y + yl) / 2, a - 0.55, a + 0.55, tint(C.seat, 0.86), 'b'); }
    }
  }
  // mouths of the passages under the seats
  if (k.detail < 2) for (const v of AISLES.slice(0, 10)) {
    const a = U(9.6), b = U(12.4), y = seatY(t, 9.6), yb = seatY(t, 12.4) + 0.1, [l, r] = [v + 4.6, v + 6.2];
    k.upPoly('stone', [[a, y + 0.1, l], [a, y + 0.1, r], [b, yb, r], [b, yb, l]], 0x35322e);
    for (const z of [l, r]) k.box('stone', Math.min(a, b), Math.max(a, b), y - 0.6, y + 1.05, z - 0.1, z + 0.1, C.seat, 'b');
    k.box('stone', Math.min(b, b + t.s * 0.2), Math.max(b, b + t.s * 0.2), y, yb + 0.95, l, r, C.seat, 'b');
  }
  // front wall, rail on it
  const f: WallRef = t.s > 0 ? { p0: [t.front, t.low[0]], dir: [0, 1] } : { p0: [t.front, t.low[1]], dir: [0, -1] }, L = t.low[1] - t.low[0];
  k.wbox('stone', f, 0, L, -0.5, 0.95, -0.3, 0, C.conc, 'b');
  rail(k, f, 0, L, 0.95, 0.35, -0.15, C.rail, 1);
}

/** Sloping side wall between d0 and d1 at v, with its coping a metre over the seats; `out` = which way it faces (+1 south). */
function cheek(k: HallKit, t: Stand, v: number, d0: number, d1: number, top: number, low: number, out: 1 | -1, g: (u: number, v: number) => number): void {
  const U = (d: number) => t.front + t.s * d, flat = 1.5, n = 4, pts: [number, number][] = [[d0, seatY(t, Math.max(1.2, d0)) + 0.9]];
  for (let i = 1; i <= n; i++) { const d = d0 + ((d1 - flat - d0) * i) / n; pts.push([d, seatY(t, Math.max(1.2, d)) + 0.95]); }
  pts.push([d1 - flat, top], [d1, top]);
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, ya] = pts[i], [b, yb] = pts[i + 1];
    if (b - a < 0.01) { k.box('stone', Math.min(U(a), U(a) + t.s * 0.3), Math.max(U(a), U(a) + t.s * 0.3), ya, yb, v - 0.3, v + 0.3, C.conc, 'b'); continue; }
    for (const s of [1, -1]) { // both faces
      const z = v + s * 0.3, lo = s === out ? Math.min(low, g(U(a), v + out * 1.5) - 0.5) : Math.min(ya, yb) - 1.6, q: V3[] = [[U(a), lo, z], [U(b), lo, z], [U(b), yb, z], [U(a), ya, z]];
      k.poly('stone', s > 0 === t.s > 0 ? q : q.reverse(), C.conc);
    }
    k.upPoly('stone', [[U(a), ya, v - 0.36], [U(a), ya, v + 0.36], [U(b), yb, v + 0.36], [U(b), yb, v - 0.36]], C.conc, 1.06);
  }
  // its end, which closes the corner with the outer wall (that one starts at the middle of this)
  const u = U(d1), z = v + out * 0.3, lo = Math.min(low, g(u, v + out * 1.5) - 0.5), q: V3[] = [[u, lo, v], [u, lo, z], [u, top, z], [u, top, v]];
  k.poly('stone', out > 0 === t.s > 0 ? q.reverse() : q, C.conc);
}

/** Outer wall of an end bay: fluted pilasters and sunk panels below, scored concrete above. */
function endWall(k: HallKit, a: UV, b: UV, top: number, g: (u: number, v: number) => number, deco: boolean): void {
  const { w, len } = wallAB(a, b), low = Math.min(g(a[0], a[1]), g(b[0], b[1])) - 0.7, gr = low + 0.7, band = gr + 4.6;
  k.wall(w, len, low, top, [], { color: C.conc, groundShade: 0.93 });
  k.wbox('stone', w, -0.02, len + 0.02, top - 0.12, top + 0.02, -0.6, 0.05, C.conc, 'b');
  if (k.detail === 2) return;
  for (let y = band + 1.5; y < top - 0.8; y += 1.6) k.panel('stone', w, 0, len, y, y + 0.06, 0.01, C.conc, 0.7);
  if (!deco) return;
  k.wbox('stone', w, 0, len, gr, gr + 0.75, 0, 0.22, C.conc, 'b');
  k.wbox('stone', w, 0, len, band, band + 0.12, 0, 0.08, C.conc, 'k');
  const n = Math.max(2, Math.round(len / 4.3)), p = len / n;
  for (let i = 0; i <= n; i++) { const s = Math.min(len - 0.85, Math.max(0.05, i * p - 0.4)); for (let j = 0; j < (k.detail === 0 ? 4 : 1); j++) { const q = k.detail === 0 ? 0.2 : 0.8; k.wbox('stone', w, s + j * 0.2, s + j * 0.2 + q * 0.7, gr + 0.75, band - 0.25, 0, 0.1, C.conc, 'b'); } }
  for (let i = 0; i < n; i++) { k.panel('stone', w, i * p + 0.85, (i + 1) * p - 0.85, gr + 1.3, band - 0.75, 0.01, C.dark); k.panel('stone', w, i * p + 1.0, (i + 1) * p - 1.0, gr + 1.45, band - 0.9, 0.02, C.conc, 0.94); }
}

/** West front: battered piers with the bare underside of the stand behind them, pierced screens below, a carved band above. */
function westFront(k: HallKit, g: (u: number, v: number) => number): void {
  const u = WEST.front - WEST.dHigh, [v0, v1] = WEST.high, w: WallRef = { p0: [u, v0], dir: [0, 1] }, L = v1 - v0, top = WEST.wallHigh, gr = Math.min(g(u - 1.5, v0), g(u - 1.5, v1), g(u - 1.5, 0)), low = gr - 0.7;
  const N = 22, end = 4.1, p = (L - 2 * end) / N, sill = gr + 4.4, head = top - 2.9;
  for (const [a, b] of [[0, end], [L - end, L]]) k.wall({ p0: [u, v0 + a], dir: [0, 1] }, b - a, low, top, [], { color: C.conc, groundShade: 0.93 });
  const mid: WallRef = { p0: [u, v0 + end], dir: [0, 1] }, M = L - 2 * end;
  k.wall(mid, M, head, top, [], { color: C.conc, groundShade: 1 });
  k.wbox('stone', w, -0.02, L + 0.02, top - 0.12, top + 0.02, -0.5, 0.06, C.conc, 'b');
  // carved band between the piers
  k.panel('stone', mid, 0, M, head, head + 1.05, 0.01, C.dark);
  if (k.detail === 0) for (let i = 0; i < N; i++) for (let j = 0; j < 5; j++) { const s = i * p + 0.75 + j * ((p - 1.0) / 5); k.poly('stone', [[u - 0.04, head + 0.14, v0 + end + s], [u - 0.04, head + 0.14, v0 + end + s + 0.62], [u - 0.04, head + 0.92, v0 + end + s + 0.31]], C.conc, 1.06); }
  // lower storey: screens between fluted posts, every fifth bay a green door in a frame
  k.wall(mid, M, low, sill, Array.from({ length: N }, (_, i) => (i % 5 === 1 ? [{ s0: i * p + p / 2 - 0.85, s1: i * p + p / 2 + 0.85, y0: gr + 0.05, y1: gr + 3.0, fill: 'door' as const, doorColor: C.green, depth: 0.3 }] : [0.31, 0.69].map((f) => ({ s0: (i + f) * p - 0.55, s1: (i + f) * p + 0.55, y0: gr + 1.3, y1: gr + 3.9, fill: 'none' as const, depth: 0.18 })))).flat(), { color: C.conc, depth: 0.2, groundShade: 0.93 });
  k.wbox('stone', mid, 0, M, sill - 0.2, sill, -0.6, 0.1, C.conc, 'b');
  if (k.detail === 0) for (let i = 0; i < N; i++) if (i % 5 !== 1) for (const f of [0.31, 0.69]) for (let r = 0; r < 3; r++) { // zigzags of the pierced screens
    const s = v0 + end + (i + f) * p, y = gr + 1.36 + r * 0.86, x = u + 0.06, d = 0.09;
    for (const [a, b] of [[-0.5, -0.25], [-0.25, 0], [0, 0.25], [0.25, 0.5]]) { const up = a === -0.5 || a === 0, ya = up ? y : y + 0.74, yb = up ? y + 0.74 : y; k.poly('stone', [[x, ya, s + a], [x, ya, s + a + d * 1.4], [x, yb, s + b + d * 1.4], [x, yb, s + b]].map((q) => q as V3), C.conc, 1.02); }
    k.panel('stone', { p0: [x, s - 0.55], dir: [0, 1] }, 0, 1.1, y + 0.74, y + 0.84, 0, C.conc);
  }
  // underside of the seats, seen through the bays: ribbed, rising outwards; dark wall at the foot
  const y0 = seatY(WEST, 12) - 1.0, x0 = WEST.front - 12;
  k.poly('stone', [[u + 0.3, head - 0.1, v0], [x0, y0, v0], [x0, y0, v1], [u + 0.3, head - 0.1, v1]], C.inside, 0.75);
  k.wall({ p0: [x0, v0], dir: [0, 1] }, L, low, y0, [], { color: C.inside, groundShade: 0.8 });
  k.upPoly('stone', [[u, sill - 0.1, v0], [x0, sill - 0.1, v0], [x0, sill - 0.1, v1], [u, sill - 0.1, v1]], C.dark);
  for (let i = 0; i <= N; i++) {
    const s = v0 + end + i * p;
    if (k.detail === 0) for (let r = 1; r < 7 && i < N; r++) { const f = r / 7, x = u + 0.3 + (x0 - u - 0.3) * f, y = head - 0.1 + (y0 - head + 0.1) * f; k.box('stone', x - 0.07, x + 0.07, y - 0.3, y, s + 0.3, s + p - 0.3, C.inside, 't'); }
    if (k.detail < 2) { const q: V3[] = [[u, sill, s - 0.15], [x0, sill, s - 0.15], [x0, y0, s - 0.15], [u, head, s - 0.15]]; k.poly('stone', q, C.inside, 0.95); k.poly('stone', q.map(([a, b]) => [a, b, s + 0.15] as V3).reverse(), C.inside, 0.95); }
    // battered pier
    const b0 = 1.7, b1 = 0.35, a = 0.42, t = top - 1.1;
    const [B, T] = [(z: number, o: number): V3 => [u - o, low, s + z], (z: number, o: number): V3 => [u - o, t, s + z]];
    k.quad('stone', B(-a, b0), B(a, b0), T(a * 0.9, b1), T(-a * 0.9, b1), C.conc, 1.03);
    k.quad('stone', B(-a, -0.3), B(-a, b0), T(-a * 0.9, b1), T(-a * 0.9, -0.3), C.conc, 0.95);
    k.quad('stone', B(a, b0), B(a, -0.3), T(a * 0.9, -0.3), T(a * 0.9, b1), C.conc, 0.95);
    k.upPoly('stone', [T(-a * 0.9, b1), T(a * 0.9, b1), [u - 0.05, t + 0.5, s + a * 0.6], [u - 0.05, t + 0.5, s - a * 0.6]], C.conc);
  }
}

function pressBox(k: HallKit): void {
  const a = WEST.front - 21.2, b = WEST.front - 24.9, y0 = seatY(WEST, 21.2) - 0.5, y1 = 14.6, w: WallRef = { p0: [a, 27.2], dir: [0, -1] }, L = 59.8;
  k.wall(w, L, y0, y1, Array.from({ length: 14 }, (_, i) => ({ s0: i * 4.27 + 0.5, s1: i * 4.27 + 3.8, y0: y0 + 1.1, y1: y0 + 2.5, panes: [3, 1] as [number, number], lit: i % 4 === 1 })), { color: C.conc, depth: 0.2, frameColor: C.rail, groundShade: 1 });
  k.box('stone', b, a, y0, y1, -32.6, 27.2, C.conc, 'b');
  k.wbox('stone', w, -0.3, L + 0.3, y1 - 0.9, y1 + 0.15, 0, 0.45, 0xc4b99f, '');
  if (k.detail === 0) { for (let s = 0; s < L; s += 0.8) k.wbox('stone', w, s, s + 0.4, y1 + 0.15, y1 + 0.4, 0.1, 0.4, 0xc4b99f, 'b'); lettering(k, w, 20, y1 - 0.62, 'EDWARDS STADIUM', 0.36, 0x5a5346, 0.47); lettering(k, w, 40, y1 - 0.62, 'GOLDMAN FIELD', 0.36, 0x5a5346, 0.47); }
  rail(k, w, 0, L, y1 + 0.1, 1.0, -0.2, C.rail, 3);
  plant(k, b + 0.4, a - 0.4, 2, 7, y1, y1 + 2.1, C.conc, 0);
}

/** A pylon of the Bancroft wall: tapering shaft between lower shafts on a reeded foot. */
function pylon(k: HallKit, u: number, v: number, g: number): void {
  const shaft = (x: number, z: number, h0: number, h1: number, a: number, b: number) => {
    const [L, T] = [(sx: number, sz: number): V3 => [x + sx * a, h0, z + sz * a], (sx: number, sz: number): V3 => [x + sx * b, h1 - 0.35, z + sz * b]], R = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
    R.forEach(([p, q], i) => { const [r, s] = R[(i + 1) % 4]; k.quad('stone', L(p, q), L(r, s), T(r, s), T(p, q), C.conc, i % 2 ? 0.98 : 1.02); k.poly('stone', [T(p, q), T(r, s), [x, h1, z]], C.conc, 1.05); });
  };
  k.box('stone', u - 2.3, u + 2.3, g - 0.6, g + 3.6, v - 1.0, v + 1.0, C.conc, 'b');
  shaft(u, v, g + 3.5, 11.1, 0.92, 0.68);
  for (const [x, z] of [[u - 1.65, v], [u + 1.65, v], [u, v + 1.35], [u, v - 1.35]]) shaft(x, z, g + 3.2, 6.5, 0.6, 0.5);
  if (k.detail === 2) return;
  for (const s of [1, -1]) {
    const w: WallRef = s > 0 ? { p0: [u - 2.3, v + 1.0], dir: [1, 0] } : { p0: [u + 2.3, v - 1.0], dir: [-1, 0] };
    k.wbox('stone', w, 1.55, 3.05, g - 0.6, g + 4.4, 0, 0.75, C.conc, 'b');
    if (k.detail > 0) continue;
    k.wbox('stone', w, -0.1, 4.7, g - 0.5, g + 0.25, 0, 0.5, C.conc, 'b');
    for (let i = 0; i < 12; i++) { const x = i < 6 ? 0.06 + i * 0.25 : 3.1 + (i - 6) * 0.25, [pu, pv] = [w.p0[0] + w.dir[0] * (x + 0.1), w.p0[1] + s * 0.05]; k.column('stone', pu, pv, g + 0.25, g + 2.3, 0.115, 0.105, C.conc, 8); }
    for (const x of [0.8, 2.3, 3.8]) k.bush(w.p0[0] + w.dir[0] * x, v + s * (x === 2.3 ? 1.8 : 1.05), g + 2.85, 0.2, C.conc, 1, 1);
    for (let i = 0; i < 13; i++) k.wbox('stone', w, 0.05 + i * 0.35, 0.3 + i * 0.35, g + 3.2, g + 3.65, 0, i > 3 && i < 9 ? 0.9 : 0.16, C.conc, 'k');
  }
}
const PYLONS = [-43.8, -30.2, 29.5, 42.8], WV = 86.7;

/** Round ticket booth under a flat disc of a roof. */
function booth(k: HallKit, u: number, v: number, g: number): void {
  const n = 8, P = (r: number, i: number): UV => [u + r * Math.cos((-i * 2 * Math.PI) / n + 0.39), v + r * Math.sin((-i * 2 * Math.PI) / n + 0.39)];
  for (let i = 0; i < n; i++) { const { w, len } = wallAB(P(1.95, i), P(1.95, i + 1)); k.wall(w, len, g - 0.6, g + 2.7, [{ s0: 0.25, s1: len - 0.25, y0: g + 1.1, y1: g + 2.35, fill: i % 2 ? 'window' : 'blind', panes: [2, 1], depth: 0.1 }], { color: C.conc, depth: 0.1, frameColor: C.rail, groundShade: 1 }); }
  k.column('stone', u, v, g + 2.7, g + 2.95, 3.1, 3.15, C.conc, 20);
  const top: V3[] = Array.from({ length: 16 }, (_, i) => [u + 3.15 * Math.cos((i * Math.PI) / 8), g + 2.95, v + 3.15 * Math.sin((i * Math.PI) / 8)]);
  k.upPoly('stone', top, C.conc); sheet(k, top.map(([x, y, z]) => [x, y - 0.2, z] as V3), C.conc, 0.06, 0.7);
}

const stadium: Landmark = {
  id: 'edwards-stadium',
  name: 'Edwards Stadium',
  replaces: ['w109189912', 'w109189909'],
  views: [
    { name: 'West stand from Oxford Street', pos: at3(-108, -1.6, -104), target: at3(-66, 5, -40) },
    { name: 'From the eastern seats', pos: at3(70, 14.5, 46), target: at3(-40, 3, -8) },
    { name: 'Bancroft Way', pos: at3(62, 3.6, 112), target: at3(30, 5, 80) },
  ],
  clearProps: PYLONS.map((u) => ({ x: F.x(u, WV), z: F.z(u, WV), r: 3 })),
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('edwards-stadium', F, 112, hallMaterials(ctx), (k) => {
      for (const t of [WEST, EAST]) {
        const uL = t.front + t.s * t.dLow, uH = t.front + t.s * t.dHigh;
        seats(k, t);
        for (const e of [0, 1] as const) {
          const out = e ? 1 : -1;
          cheek(k, t, t.low[e], 0.2, t.dLow, t.wallLow, -3, out, g); cheek(k, t, t.high[e], t.dLow - 1.2, t.dHigh, t.wallHigh, -4, out, g);
          const [a, b]: UV[] = [[uL, Math.max(t.low[e], t.high[e])], [uL, Math.min(t.low[e], t.high[e])]];
          endWall(k, t.s > 0 ? a : b, t.s > 0 ? b : a, t.wallLow, g, t.s < 0);
        }
        if (t.s > 0) {
          endWall(k, [uH, t.high[1]], [uH, t.high[0]], t.wallHigh, g, false);
          const w: WallRef = { p0: [uH, t.high[1]], dir: [0, -1] };
          if (k.detail < 2) for (let i = 0; i <= 20; i++) { const s = Math.min(122.1, 0.4 + i * 6.12); k.wbox('stone', w, s - 0.35, s + 0.35, 0.2, t.wallHigh - 1.2, 0, 0.35, C.conc, 'b'); }
        }
        // back of the parapet over the top row
        const pk: WallRef = t.s > 0 ? { p0: [uH - 0.45, t.high[0]], dir: [0, 1] } : { p0: [uH + 0.45, t.high[1]], dir: [0, -1] };
        k.wall(pk, t.high[1] - t.high[0], seatY(t, t.dHigh) - 0.4, t.wallHigh, [], { color: C.conc, groundShade: 1 });
        for (const e of [0, 1] as const) { const [a, b] = [Math.min(t.low[e], t.high[e]), Math.max(t.low[e], t.high[e])], q: WallRef = t.s > 0 ? { p0: [uL - 0.45, a], dir: [0, 1] } : { p0: [uL + 0.45, b], dir: [0, -1] }; k.wall(q, b - a, seatY(t, t.dLow) - 0.4, t.wallLow, [], { color: C.conc, groundShade: 1 }); }
      }
      if (k.detail === 0) { const w: WallRef = { p0: [WEST.front - WEST.dLow, WEST.low[0]], dir: [0, 1] }; lettering(k, w, 8.7, 5.6, 'EDWARDS STADIUM', 0.5, 0x9a7a5c, 0.04); lettering(k, w, 8.7, 4.8, 'GOLDMAN FIELD', 0.5, 0x9a7a5c, 0.04); }
      westFront(k, g); pressBox(k);
      wall(k, g);
      for (const u of PYLONS) pylon(k, u, WV, Math.min(g(u, WV + 1.6), 0));
      booth(k, 55.5, 87, g(55.5, 87)); booth(k, -80, 85, g(-80, 85));
    }, 60, 180);

    const k = new HallKit(F), s = new Solids(ctx, k), walk = new HallKit(F, 1);
    for (const t of [WEST, EAST]) {
      const U = (d: number) => t.front + t.s * d, box = (d0: number, d1: number, v0: number, v1: number, y0: number, y1: number) => s.box(Math.min(U(d0), U(d1)), Math.max(U(d0), U(d1)), v0, v1, y0, y1);
      for (let d = 1.2; d < t.dHigh - 0.5; d += 1.52) { const low = d < t.dLow - 0.8, [v0, v1] = low ? t.low : t.high; box(d, Math.min(d + 1.52, low ? t.dLow : t.dHigh), v0, v1, -4.5, seatY(t, d) - 0.05); }
      const ys = [0.25, ...t.y.map((p) => p[0]), t.dHigh];
      for (let i = 0; i + 1 < ys.length; i++) for (const [v0, v1, m] of [[...t.low, t.dLow], [...t.high, t.dHigh]] as const) { const a = ys[i], b = Math.min(ys[i + 1], m), q = (d: number) => seatY(t, Math.max(1.2, d)) + 0.03; if (b > a + 0.05) walk.upPoly('tile', [[U(a), q(a), v0], [U(a), q(a), v1], [U(b), q(b), v1], [U(b), q(b), v0]], 0); }
      box(0, 0.3, t.low[0], t.low[1], -1, 1.2); box(t.dHigh - 0.45, t.dHigh, t.high[0], t.high[1], -4, t.wallHigh);
      for (const e of [0, 1] as const) { box(t.dLow - 0.45, t.dLow, Math.min(t.low[e], t.high[e]), Math.max(t.low[e], t.high[e]), -4, t.wallLow); for (let d = 0.2; d < t.dLow; d += 2.9) box(d, d + 2.9, t.low[e] - 0.3, t.low[e] + 0.3, -4, seatY(t, Math.max(1.2, d + 1.4)) + 0.95); }
    }
    s.box(WEST.front - 24.9, WEST.front - 21.2, -32.6, 27.2, 8, 14.6);
    for (let i = 0; i <= 22; i++) { const v = -58.4 + 4.1 + i * ((122.6 - 8.2) / 22); s.box(WEST.front - WEST.dHigh - 1.4, WEST.front - WEST.dHigh, v - 0.42, v + 0.42, -5, 12); }
    wall(k, g, s);
    for (const u of PYLONS) { s.box(u - 2.3, u + 2.3, WV - 1.8, WV + 1.8, -4, 3.6); s.box(u - 2.2, u + 2.2, WV - 0.6, WV + 0.6, 3.6, 6.4); s.box(u - 0.8, u + 0.8, WV - 0.8, WV + 0.8, 6.4, 11); }
    s.post(55.5, 87, 2, -1, 5); s.post(-80, 85, 2, -6, 0);
    s.walk(walk, 'edwards-seats');
    return lod;
  },
};

/** The wall along Bancroft Way between the pylons, lower towards the stands. */
function wall(k: HallKit, g: (u: number, v: number) => number, solids?: Solids): void {
  const run = (u0: number, u1: number, top: number) => {
    const n = Math.max(1, Math.round((u1 - u0) / 6)), us = Array.from({ length: n + 1 }, (_, i) => u0 + ((u1 - u0) * i) / n);
    parapet(k, us.map((u) => [u, WV] as UV), us.map((u) => Math.min(g(u, WV + 1), g(u, WV - 1)) - 0.6), us.map(() => top), 0.5, C.conc, C.conc, solids);
    if (!solids && k.detail < 2) for (const s of [1, -1]) { const w: WallRef = s > 0 ? { p0: [u0, WV + 0.25], dir: [1, 0] } : { p0: [u1, WV - 0.25], dir: [-1, 0] }; for (const y of [1.2, 2.4]) if (y < top - 0.4) k.panel('stone', w, 0, u1 - u0, y, y + 0.05, 0.01, C.conc, 0.72); }
  };
  run(-41.5, -32.5, 3.65); run(-27.9, 27.2, 3.65); run(31.8, 40.5, 3.65); run(45.1, 50.6, 4.6); run(-49.5, -46.1, 4.6);
}
export default stadium;
