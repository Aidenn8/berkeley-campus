/**
 * Hotel Shattuck Plaza, 2086 Allston Way, with its long front on Shattuck Avenue.
 *
 * Facts (https://en.wikipedia.org/wiki/Hotel_Shattuck_Plaza, Commons category): Benjamin G. McDougall, opened 1910 in the Mission
 * Revival manner, lengthened along Shattuck Avenue in 1912 to 1914; shops on the ground floor.
 *
 * Evidence
 * - Ranges, pavilions, courts and all roof heights: lidar of 2021 read in the frame of the Shattuck front (OpenStreetMap way
 *   937360593), 0.3 m; aerial of 2022. The Allston side is 4 degrees off the square.
 * - Entrance block and the colours of today (cream with tan mouldings): "Hotel Shattuck Plaza" on Commons, frontal, windows counted.
 * - Shattuck front, its four pavilions and the bays between them (6, 12, 6): "Shattuck Hotel" on Commons, from the crossing with Allston Way.
 * Approximate: the side to Kittredge Street and the courts, the one-storey part to the west, the bays of the shops.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { buildLevels, Frame, hallMaterials, HallKit, lettering, Solids, type UV, type V3, type WallRef } from '../halls/kit';
import { envelope, Face, layRoof, plane, pE, pN, pS, pW, crown, crownWall, rect, roofSolids, type Band, type Wing } from '../north/parts';
import { arc, bars, corbelTable } from '../town/parts';

const BASE = 55, F = new Frame(-941, 358, (-5.5 * Math.PI) / 180, BASE);
const WALL = 0xd9d0bf, STONE = 0xd3c8ab, TRIM = 0xaa9983, DARK = 0x7f6a56, TILE = 0x97685a, FLAT = 0xd3d2cc, WHITE = 0xe9e7e0, IRON = 0x2d2c2b, AZUL = 0x5b6c97;

/** Front line on Shattuck Avenue, and the lines on Allston Way and Kittredge Street at u. */
const E = 30.7, nv = (u: number) => -37.4 + (30.8 - u) * 0.068, sv = (u: number) => 43.7 + (30.8 - u) * 0.055;
/** Shelf over the shops, sills of the four floors over it, and their windows. */
const SHELF = 6.5, SILL = [7.7, 11.05, 14.4, 17.7, 21], WH = 2.2, OVER = 1.45;
/** Pavilions along Shattuck Avenue; the bays between them. */
const PAV: UV[] = [[-37.4, -31], [-17, -10.7], [17.8, 24.3], [38, 43.8]], BAYS = [6, 12, 6];

const skew = (u0: number, u1: number, d: number, v1: number): UV[] => [[u0, nv(u0) - d], [u1, nv(u1) - d], [u1, v1], [u0, v1]];
const north = (u: number, y: number, s: number) => plane(u, nv(u) - OVER, y, 0.068, 1, s);
const hip = (u0: number, u1: number, v0: number, v1: number, y: number, s: number): Wing => ({ poly: rect(u0 - OVER, u1 + OVER, v0 - OVER, v1 + OVER), planes: [pW(u0 - OVER, y, s), pE(u1 + OVER, y, s), pN(v0 - OVER, y, s), pS(v1 + OVER, y, s)] });
const nhip = (u0: number, u1: number, v1: number, y: number, s: number): Wing => ({ poly: skew(u0 - OVER, u1 + OVER, OVER, v1 + OVER), planes: [pW(u0 - OVER, y, s), pE(u1 + OVER, y, s), north(u0, y, s), pS(v1 + OVER, y, s)] });
const WINGS: Wing[] = [
  nhip(3.6, 15.5, -20.4, 23.9, 0.36), // entrance block
  nhip(22.6, E + 0.2, -31, 21.5, 0.33), nhip(-11.9, -4, -29.8, 21.4, 0.33),
  ...PAV.slice(1).map(([a, b]) => hip(24.6, E + 0.2, a, b, 21.5, 0.33)), hip(10.4, 16.6, 38.2, 43.9, 21.5, 0.33),
  { poly: rect(25.6, E + OVER, -33, 43), planes: [pE(E + OVER, 19.6, 0.4)] }, // the long tiled slope
  { poly: skew(15, 23, OVER, -30.8), planes: [north(15, 19.6, 0.4)] }, { poly: skew(-4.5, 4, OVER, -29.8), planes: [north(-4, 19.6, 0.4)] },
  { poly: [[16, 38.6], [25.6, 38.6], [25.6, sv(25.6) + 1.2], [16, sv(16) + 1.2]], planes: [pS(45.2, 20.6, 0.28)] },
];
/** Flat parts: outline (clockwise from the north-west), roof height. */
const FLATS: [UV[], number][] = [
  [rect(-11.6, 3.8, -30.5, -8.8), 20.1], [rect(15.2, 25.8, -31.2, -17), 20], [rect(17.3, 25.8, -17, 5.6), 22.3], [rect(8, 25.8, 5.6, 19), 20.4], [rect(17.3, 25.8, 19, 31.5), 20.5], [rect(9.4, 25.8, 31.5, 39.5), 20.3],
  [rect(-11.6, 17.4, -21, 6.4), 7], [rect(8.6, 17.4, 19, 31.5), 7.3], [[[-27.3, nv(-27.3)], [-11.8, nv(-11.8)], [-11.8, -2.8], [-25, -2.8]], 7.6],
];

const line = (a: UV, b: UV): { w: WallRef; len: number } => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]); return { w: { p0: [...a] as UV, dir: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] }, len }; };
const FACE = { frame: WHITE, blinds: 0.35, blindColor: 0xdcd7cc, depth: 0.16 };
/** Fills the wall `f`; `b` is its ground floor when that is a band of its own. */
type Fill = (f: Face, len: number, b: Face) => void;

/** One wall from `a` to `b` (left to right as seen from outside), up to the roofs over it or to `top`. */
function wall(k: HallKit, a: UV, b: UV, y0: number, top: number | null, fill: Fill, color = WALL, base?: Band): void {
  const { w, len } = line(a, b), c = top === null ? crown(WINGS, a, b, 0.18) : null, y1 = c ? c.top : top!;
  const f = new Face(k, w, len, [{ y0: base ? base.y1 : y0, y1, color }], FACE), b2 = base ? new Face(k, w, len, [base], { ...FACE, frame: 0x6d5846 }) : f;
  fill(f, len, b2); f.done(); if (base) b2.done(); if (c) crownWall(k, w, c, color);
}

const win = (f: Face, s: number, y: number, w = 1.45) => f.open({ s0: s - w / 2, s1: s + w / 2, y0: y, y1: y + WH, panes: [2, 2] });
/** Window with an ornamental white surround, as on the pavilions. */
function framed(f: Face, s: number, y: number): void {
  win(f, s, y); f.then((w) => { const { k } = f; if (k.detail) return; k.panel('stone', w, s - 0.98, s - 0.73, y - 0.1, y + WH + 0.2, 0.05, TRIM, 1.1); k.panel('stone', w, s + 0.73, s + 0.98, y - 0.1, y + WH + 0.2, 0.05, TRIM, 1.1); k.wbox('stone', w, s - 1.05, s + 1.05, y + WH, y + WH + 0.26, 0, 0.12, TRIM, 'k'); k.wbox('stone', w, s - 1.05, s + 1.05, y - 0.18, y, 0, 0.16, TRIM, 'k'); });
}
/** Two floors gathered under round arches: n bays from a to b, the lower window's sill at y, the upper one's at y2. */
function arcade(f: Face, a: number, b: number, n: number, y: number, y2: number): void {
  const d = (b - a) / n, r = Math.min(0.78, d / 2 - 0.28);
  for (let i = 0; i < n; i++) { const c = a + (i + 0.5) * d; win(f, c, y, r * 2); f.open({ s0: c - r, s1: c + r, y0: y2 - 0.15, y1: y2 + 1.75, arch: f.k.detail < 2, depth: 0.16, panes: [2, 1] }); }
  f.then((w) => {
    const { k } = f; if (k.detail === 2) return;
    k.wbox('stone', w, a - 0.05, b + 0.05, y - 0.42, y - 0.2, 0, 0.14, TRIM, 'k');
    if (k.detail) return;
    const spring = y2 + 1.75 - r; // mouldings: strips between the bays, joined by arches
    for (let i = 0; i <= n; i++) k.panel('stone', w, a + i * d - 0.13, a + i * d + 0.13, y - 0.2, spring, 0.05, TRIM, 1.08);
    for (let i = 0; i < n; i++) { const c = a + (i + 0.5) * d; bars(k, w, arc(c, spring, d / 2 - 0.06, 180, 0, 6), 0.16, 0, 0.07, TRIM); }
  });
}
/** Brackets under an eave that hangs over by OVER. */
function brackets(f: Face, len: number, y: number): void { f.then((w) => { const { k } = f; if (k.detail) return; const n = Math.round(len / 0.75); for (let i = 0; i <= n; i++) { const s = (i * len) / n; { const P = (o: number, yy: number, e: number): V3 => [w.p0[0] + w.dir[0] * (s + e) - w.dir[1] * o, yy, w.p0[1] + w.dir[1] * (s + e) + w.dir[0] * o], q = OVER - 0.25; for (const e of [-0.07, 0.07]) { const A = [P(0, y - 0.25, e), P(q, y - 0.12, e), P(q, y + 0.06, e), P(0, y + 0.06, e)]; k.quad('stone', ...((e > 0 ? A : A.reverse()) as [V3, V3, V3, V3]), DARK); } k.quad('stone', P(0, y - 0.25, -0.07), P(0, y - 0.25, 0.07), P(q, y - 0.12, 0.07), P(q, y - 0.12, -0.07), DARK, 0.8); }; } k.panel('stone', w, 0, len, y - 0.72, y - 0.22, 0.04, TRIM, 1.12); }); }

/** The shops under the shelf: piers, glass over a low base, a band of lights above. */
function shops(f: Face, len: number, n: number, g: number): void {
  const d = len / n;
  for (let i = 0; i < n; i++) {
    const a = i * d + 0.32, b = (i + 1) * d - 0.32, door = i % 2 === 1;
    if (door) { const c = (a + b) / 2; f.open({ s0: a, s1: c - 0.6, y0: g + 0.5, y1: g + 3.1, depth: 0.12 }); f.open({ s0: c - 0.5, s1: c + 0.5, y0: g + 0.02, y1: g + 3.1, depth: 0.5, fill: 'door', doorColor: 0x3b4440 }); f.open({ s0: c + 0.6, s1: b, y0: g + 0.5, y1: g + 3.1, depth: 0.12 }); } else f.open({ s0: a, s1: b, y0: g + 0.5, y1: g + 3.1, panes: [2, 1], depth: 0.12 });
    f.open({ s0: a, s1: b, y0: g + 3.3, y1: g + 4.3, panes: [2, 1], depth: 0.12 });
  }
  f.then((w) => { if (f.k.detail === 2) return; for (let i = 0; i <= n; i++) f.k.wbox('stone', w, Math.max(0, i * d - 0.25), Math.min(len, i * d + 0.25), g - 0.3, SHELF - 0.95, 0, 0.1, TRIM, 'k'); });
}
/** Shelf moulding over the ground floor. */
function shelf(k: HallKit, w: WallRef, len: number, out = 0.5): void {
  k.wbox('stone', w, -0.02, len + 0.02, SHELF - 0.3, SHELF, 0, out, TRIM, ''); if (k.detail === 2) return;
  k.wbox('stone', w, -0.02, len + 0.02, SHELF - 0.55, SHELF - 0.3, 0, out * 0.5, TRIM, 'k'); k.panel('stone', w, 0, len, SHELF - 0.95, SHELF - 0.55, 0.06, STONE, 1.05);
}
/** Rusticated ground floor with round-arched windows 2.9 m wide. */
function arches(f: Face, at: number[], g: number, w = 2.9): void {
  for (const c of at) f.open({ s0: c - w / 2, s1: c + w / 2, y0: g + 0.95, y1: g + 4.35, arch: true, panes: [3, 2], depth: 0.35 });
  f.then((q) => { const { k } = f; if (k.detail) return; for (const c of at) { for (let i = 1; i < 6; i++) { const t = Math.PI * (i / 6), y = g + 4.35 - w / 2; bars(k, q, [[c + Math.cos(t) * (w / 2 + 0.08), y + Math.sin(t) * (w / 2 + 0.08)], [c + Math.cos(t) * (w / 2 + 0.42), y + Math.sin(t) * (w / 2 + 0.42)]], 0.04, 0, 0.012, 0xa99d80); } k.wbox('stone', q, c - w / 2 - 0.15, c + w / 2 + 0.15, g + 0.8, g + 0.95, 0, 0.14, STONE, 'k'); } });
}

function shattuck(k: HallKit): void {
  const g = 1.2, far = k.detail === 2;
  PAV.forEach(([a, b], i) => {
    const top = i ? a : nv(E + 0.2) - 0.15;
    wall(k, [E + 0.2, b], [E + 0.2, top], -0.6, null, (f, l) => { for (const y of SILL.slice(0, 4)) framed(f, l / 2, y); shops(f, l, 1, g); brackets(f, l, 21.15); });
    shelf(k, line([E + 0.2, b], [E + 0.2, top]).w, b - top);
    if (!far) { k.quad('stone', [E, SHELF, b], [E + 0.2, SHELF, b], [E + 0.2, 21.4, b], [E, 21.4, b], WALL, 0.9); k.quad('stone', [E + 0.2, SHELF, top], [E, SHELF, top], [E, 21.4, top], [E + 0.2, 21.4, top], WALL, 0.9); }
  });
  BAYS.forEach((n, i) => {
    const a = PAV[i][1], b = PAV[i + 1][0], L = b - a, d = L / n, x: UV = [E, b], y: UV = [E, a];
    wall(k, x, y, -0.6, null, (f, l) => { for (let j = 0; j < n; j++) { win(f, (j + 0.5) * d, SILL[0]); win(f, (j + 0.5) * d, SILL[1]); } arcade(f, 0.1, l - 0.1, n, SILL[2], 17); shops(f, l, n / 2, g); brackets(f, l, 19.25); });
    shelf(k, line(x, y).w, L);
    if (!far) { const { w } = line(x, y); for (let j = 0; j < n; j++) for (const s of SILL.slice(0, 2)) k.wbox('stone', w, (j + 0.5) * d - 0.85, (j + 0.5) * d + 0.85, s - 0.14, s, 0, 0.12, TRIM, 'k'); }
  });
  // back of the long tiled slope, over the flat roofs behind it
  k.quad('stone', [25.6, 19.9, -31], [25.6, 19.9, 39], [25.6, 22.2, 39], [25.6, 22.2, -31], WALL, 0.85);
}

function allston(k: HallKit): void {
  const far = k.detail === 2, base = (): Band => ({ y0: -0.6, y1: SHELF - 0.3, color: STONE, joints: { pitch: 0.5, dark: 0.8, w: 0.05 }, depth: 0.35 }), N = (u: number, d = 0): UV => [u, nv(u) - d];
  const side = (u1: number, u0: number, fill: Fill, d = 0) => { wall(k, N(u1, d), N(u0, d), -0.6, null, fill, WALL, base()); shelf(k, line(N(u1, d), N(u0, d)).w, u1 - u0); };
  // corner pavilion (two windows to a floor) and the one at the west end
  side(E + 0.2, 22.6, (f, l, b) => { for (const y of SILL.slice(0, 4)) for (const s of [l * 0.3, l * 0.7]) framed(f, s, y); arches(b, [l * 0.27, l * 0.73], 1.1); brackets(f, l, 21.15); }, 0.15);
  side(-4, -11.9, (f, l, b) => { for (const y of SILL.slice(0, 4)) for (const s of [l * 0.3, l * 0.7]) framed(f, s, y); arches(b, [l * 0.27, l * 0.73], 0.5); brackets(f, l, 21.05); }, 0.15);
  if (!far) for (const [u, e] of [[22.6, -1], [-4, 1], [-11.9, -1]]) { const p = N(u), q = N(u, 0.15), y = SHELF - 0.3; for (const [y0, y1, c] of [[-0.6, y, STONE], [y, 21.3, WALL]]) { const A: V3[] = [[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]; if (e > 0) k.quad('stone', A[0], A[1], A[2], A[3], c, 0.9); else k.quad('stone', A[1], A[0], A[3], A[2], c, 0.9); } }
  // three bays on each side of the entrance block
  for (const [a, b, g] of [[22.6, 15.5, 1], [3.6, -4, 0.7]]) side(a, b, (f, l, q) => { const d = l / 3; for (let i = 0; i < 3; i++) for (const y of SILL.slice(0, 2)) win(f, (i + 0.5) * d, y); arcade(f, 0.1, l - 0.1, 3, SILL[2], 17); arches(q, [l * 0.27, l * 0.73], g); brackets(f, l, 19.25); });
  // entrance block
  const a: UV = N(15.5, 0.35), b: UV = N(3.6, 0.35), g = 0.85, { w, len: L } = line(a, b), c = L / 2;
  wall(k, a, b, -0.6, null, (f, _, q) => {
    for (const e of [-1.5, -0.5, 0.5, 1.5]) { win(f, c + e * 2.1, SILL[1]); win(f, c + e * 2.1, SILL[2]); }
    arcade(f, c - 4.2, c + 4.2, 4, SILL[3], 20.6);
    for (const e of [-1, 0, 1]) for (const h of [-0.5, 0.5]) f.open({ s0: c + e * 3.9 + h * 1.15 - 0.42, s1: c + e * 3.9 + h * 1.15 + 0.42, y0: 7.2, y1: 9.35, arch: true, panes: [1, 2], depth: 0.14 });
    arches(q, [c - 3.95, c + 3.95], g, 3);
    q.open({ s0: c - 1.5, s1: c + 1.5, y0: g + 0.02, y1: g + 4.3, arch: true, depth: 0.9, fill: 'window', panes: [4, 3], lit: true });
    brackets(f, L, 23.55);
  }, WALL, base());
  for (const [p, q] of [[N(15.5), a], [b, N(3.6)]] as [UV, UV][]) if (!far) wall(k, p, q, -0.6, 23.6, () => undefined);
  shelf(k, w, L, 1.1);
  if (far) return;
  // band of blue and white tiles between the pairs of windows, under a row of small arches
  for (const e of [-1.5, -0.5, 0.5, 1.5]) { const m = c + e * 3.9; k.panel('stone', w, e === -1.5 ? 0.1 : m - 0.8, e === 1.5 ? L - 0.1 : m + 0.8, 8.85, 9.8, 0.04, AZUL); }
  for (const e of [-1, 0, 1]) { const m = c + e * 3.9; k.panel('stone', w, m - 1.15, m + 1.15, 9.45, 9.8, 0.04, AZUL); if (!k.detail) for (const h of [-0.5, 0.5]) bars(k, w, arc(m + h * 1.15, 8.93, 0.5, 180, 0, 8), 0.13, 0, 0.08, TRIM); }
  if (!k.detail) for (let i = 0, n = 34; i < n; i++) k.panel('stone', w, 0.1 + ((i + 0.3) * (L - 0.2)) / n, 0.1 + ((i + 0.7) * (L - 0.2)) / n, 9.5, 9.72, 0.05, WHITE, 0.95);
  corbelTable(k, w, 0, L, 10.25, 0.5, 0.2, TRIM);
  // arched glass canopy on the door, its name board, lanterns, and box trees in tubs
  for (const o of [0.1, 1.7]) bars(k, w, arc(c, g + 2.7, 2.55, 152, 28, k.detail ? 4 : 9), 0.22, o, o + 0.14, DARK);
  { const A = arc(c, g + 2.75, 2.6, 152, 28, k.detail ? 3 : 8), P = (s: number, y: number, o: number): V3 => [w.p0[0] + w.dir[0] * s - w.dir[1] * o, y, w.p0[1] + w.dir[1] * s + w.dir[0] * o]; for (let i = 0; i + 1 < A.length; i++) { const [p, q] = [A[i], A[i + 1]]; k.quad('metal', P(p[0], p[1], 1.8), P(q[0], q[1], 1.8), P(q[0], q[1], 0.1), P(p[0], p[1], 0.1), 0x9fa9a6); k.quad('metal', P(p[0], p[1] - 0.04, 0.1), P(q[0], q[1] - 0.04, 0.1), P(q[0], q[1] - 0.04, 1.8), P(p[0], p[1] - 0.04, 1.8), 0x8b9492); } }
  k.wbox('stone', w, c - 1.35, c + 1.35, g + 5, g + 5.42, 1.72, 1.9, IRON, ''); if (!k.detail) lettering(k, w, c, g + 5.1, 'HOTEL SHATTUCK PLAZA', 0.18, 0xd9c79a, 1.92);
  for (const e of [-1, 1]) {
    const s = c + e * 1.95, u = w.p0[0] + w.dir[0] * s - w.dir[1] * 0.75, v = w.p0[1] + w.dir[1] * s + w.dir[0] * 0.75;
    k.box('stone', u - 0.38, u + 0.38, g - 0.2, g + 0.8, v - 0.38, v + 0.38, IRON, 'b'); for (const [y, r] of [[1.15, 0.36], [1.75, 0.31], [2.28, 0.26]]) k.bush(u, v, g + y, r, 0x3f5a2f, 1, k.detail ? 1 : 2);
    k.wbox('stone', w, s - 0.13, s + 0.13, g + 2.75, g + 3.2, 0.12, 0.4, 0xf1e3bd, ''); k.wbox('stone', w, s - 0.17, s + 0.17, g + 3.2, g + 3.3, 0.08, 0.44, IRON, '');
    k.wbox('stone', w, c + e * 4 - 1.75, c + e * 4 + 1.75, g - 0.3, g + 0.55, 0, 0.5, STONE, 'k');
  }
}

/** Kittredge Street, the backs and the courts. */
function rest(k: HallKit): void {
  const far = k.detail === 2, S = (u: number): UV => [u, sv(u)], grid = (f: Face, l: number, floors: number[], p = 3.4) => { if (far) return; const n = Math.max(1, Math.round(l / p)); for (let i = 0; i < n; i++) for (const y of floors) { const c = ((i + 0.5) * l) / n; f.open({ s0: c - 0.6, s1: c + 0.6, y0: y, y1: y + 1.9, panes: [1, 2] }); } };
  for (const [a, b, n] of [[10.4, 16.6, 0], [16.6, 24.6, 3], [24.6, E + 0.2, 0]]) {
    const p = S(a), q = S(b); wall(k, p, q, -0.6, null, (f, l) => { if (n) { for (let i = 0; i < n; i++) for (const y of SILL.slice(0, 2)) win(f, ((i + 0.5) * l) / n, y); arcade(f, 0.1, l - 0.1, n, SILL[2], 17); brackets(f, l, 20.25); } else { for (const y of SILL.slice(0, 4)) framed(f, l / 2, y); brackets(f, l, 21.15); } shops(f, l, n ? 2 : 1, 0.7); });
    const t = line(p, q); shelf(k, t.w, t.len);
  }
  const up = SILL.slice(0, 4), E1 = (u: number, v0: number, v1: number, y0: number, y1: number, e = 1) => wall(k, e > 0 ? [u, v1] : [u, v0], e > 0 ? [u, v0] : [u, v1], y0, y1, (f, l) => grid(f, l, up.filter((y) => y > y0 && y + 2 < y1))), S1 = (u0: number, u1: number, v: number, y0: number, y1: number, e = 1) => wall(k, e > 0 ? [u0, v] : [u1, v], e > 0 ? [u1, v] : [u0, v], y0, y1, (f, l) => grid(f, l, up.filter((y) => y > y0 && y + 2 < y1)));
  E1(-11.9, nv(-11.9), -8.8, 7, 20.3, -1); S1(-11.9, 3.8, -8.8, 6.8, 20.3); E1(3.8, -20.4, -8.8, 6.8, 20.3); // west wing
  wall(k, [3.6, -20.4], [15.5, -20.4], 6.8, null, (f, l) => grid(f, l, SILL)); wall(k, N0(3.6), [3.6, -20.4], 19.8, null, (f, l) => grid(f, l, [21])); wall(k, [15.5, -20.4], N0(15.5), 19.8, null, (f, l) => grid(f, l, [21])); // entrance block above its neighbours
  E1(15.5, -20.4, -17, 6.8, 20, -1); S1(15.5, 17.3, -17, 6.8, 20); E1(17.3, -17, 5.6, 6.8, 22.5, -1); S1(8, 17.3, 5.6, 6.8, 20.6, -1); E1(8, 5.6, 19, -0.5, 20.6, -1); S1(8, 17.3, 19, 7, 20.6); E1(17.3, 19, 31.5, 7, 20.7, -1); S1(9.4, 17.3, 31.5, 7, 20.5, -1); E1(9.4, 31.5, 38.2, -0.5, 20.5, -1); E1(8.6, 19, 31.5, -0.5, 7.5, -1);
  wall(k, [10.4, 38.2], S(10.4), -0.5, null, (f, l) => grid(f, l, up)); wall(k, [16.6, 38.2], [10.4, 38.2], 20, null, () => undefined);
  S1(17.3, 25.6, -17, 19.9, 22.5, -1); S1(17.3, 25.6, 5.6, 20.2, 22.5);
  k.box('stone', 15.4, 18.6, 7, 25.8, -10.6, -7, STONE, 'b'); // lift tower
  // one-storey part to the west
  const a: UV = [-11.9, nv(-11.9)], b: UV = [-27.3, nv(-27.3)], { w, len } = line(a, b);
  wall(k, a, b, -0.8, 7.9, (_, l, q) => arches(q, [l * 0.2, l * 0.5, l * 0.8], 0.4, 3.2), STONE, { y0: -0.8, y1: 6.2, color: STONE, joints: { pitch: 0.5, dark: 0.8, w: 0.05 }, depth: 0.35 }); if (!far) k.wbox('stone', w, 0, len, 7.6, 7.95, 0, 0.3, TRIM, 'k');
  wall(k, b, [-25, -2.8], -0.8, 7.9, () => undefined); wall(k, [-25, -2.8], [-11.8, -2.8], -0.8, 7.9, (f, l) => grid(f, l, [2.4])); wall(k, [-11.6, -2.8], [-11.6, 6.4], -0.5, 7.2, () => undefined); wall(k, [-11.6, 6.4], [8, 6.4], -0.5, 7.2, () => undefined);
  for (const [p, y] of FLATS) k.upPoly('stone', p.map(([u, v]): V3 => [u, y, v]), FLAT, y < 10 ? 0.9 : 1);
}
const N0 = (u: number): UV => [u, nv(u) - 0.35];

function hotel(k: HallKit): void {
  layRoof(k, WINGS, envelope(WINGS), { color: TILE, lay: 'shingle', pitch: 0.75, fascia: 0.22, fasciaColor: DARK, soffitColor: 0x9b8672 });
  shattuck(k); allston(k); rest(k);
}

const at = (u: number, h: number, v: number): V3 => { const [x, z] = F.xz(u, v); return [x, BASE + h, z]; };
function build(ctx: LandmarkCtx) {
  const k0 = new HallKit(F, 0), s = new Solids(ctx, k0), walk = new HallKit(F, 0);
  for (const [p, y] of FLATS) s.prism(p, -0.8, y);
  for (const [p, y] of [[[[3.6, nv(3.6) - 0.35], [15.5, nv(15.5) - 0.35], [15.5, -20.4], [3.6, -20.4]], 23.9], [[[-11.9, nv(-11.9)], [3.6, nv(3.6)], [3.6, -29], [-11.9, -29]], 19.9], [[[15.5, nv(15.5)], [E, nv(E)], [E, -30], [15.5, -30]], 19.9], [[[25.4, -31], [E, -31], [E, sv(E)], [25.4, sv(25.4)]], 19.8], [[[10.4, 38.5], [25.6, 38.5], [25.6, sv(25.6)], [10.4, sv(10.4)]], 20.3]] as [UV[], number][]) s.prism(p, -0.8, y);
  for (const e of [-1, 1]) { const u = 9.55 - e * 1.95; s.post(u, nv(u) - 1.1, 0.45, 0, 3.2); }
  roofSolids({ prism: () => undefined } as unknown as Solids, walk, WINGS, envelope(WINGS), 0); s.walk(walk, 'hotel shattuck roofs');
  const [x, y, z] = at(9.5, 5.6, nv(9.5) - 1.3); ctx.addLamp(x, y, z, { intensity: 1 });
  return buildLevels('hotel-shattuck', F, 52, hallMaterials(ctx), hotel, 80, 240);
}

const shattuckPlaza: Landmark = {
  id: 'hotel-shattuck',
  name: 'Hotel Shattuck Plaza',
  replaces: ['w937360593'],
  clearShops: true,
  views: [
    { name: 'Corner of Shattuck Avenue and Allston Way', pos: at(62, 3.2, -62), target: at(24, 11, -14) },
    { name: 'Entrance on Allston Way', pos: at(9, 2.6, -60), target: at(9.4, 11, -37) },
    { name: 'Roofs from the south-east', pos: at(90, 60, 80), target: at(12, 10, 0) },
  ],
  build,
};
export default shattuckPlaza;
