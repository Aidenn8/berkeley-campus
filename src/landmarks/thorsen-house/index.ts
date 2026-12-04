/**
 * Thorsen House (Charles and Henry Greene, 1909; the Sigma Phi house since 1942), on the corner of Piedmont Avenue and Bancroft Way:
 * two storeys of dark shingles under one long low roof with deep eaves on rafter tails, copper gutters, clinker-brick chimneys,
 * terrace and garden wall, a low gable over the entrance and a one-storey bay with a balcony at the street corner.
 *
 * Evidence
 * - Date, architects, owners: https://en.wikipedia.org/wiki/Thorsen_House
 * - Plan, roof planes, chimneys, terrace and garden levels: lidar of 2021 in the frame of the outline (OpenStreetMap way 473598479), 0.5 m.
 * - Street front: two photographs on Wikimedia Commons (from the gate, and from the crossing in March 2013).
 * Approximate: the north, east and south sides (few windows show), the runs of the garden steps, the planting.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { buildLevels, Frame, hallMaterials, HallKit, hash, Solids, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { envelope, Face, flight, layRoof, pE, pN, pS, pW, parapet, rect, roofSolids, type Band, type Wing } from '../north/parts';
import { walls, type Box } from '../town/parts';
import { ivy, shingles } from '../town/houses';

const BASE = 111.5, F = new Frame(531, 332, (-7.7 * Math.PI) / 180, BASE);
const SHINGLE = 0x54443a, WOOD = 0x5d4835, TRIM = 0x594530, ROOF = 0x77706a, COPPER = 0x78a88f, CLINKER = 0x77604f, CLINKER2 = 0x57463b, COPING = 0x9c7f64, CAPSTONE = 0x989083, DOOR = 0x9a5a2c, PATH = 0x867063;
const JUNIPER = 0x4c6038, RED = 0x93503a, VINE = 0x8e9c3c;
/** Floor of the ground storey and of the terrace. */
const FLOOR = 1.85;

const MAIN: Box = [-10.6, 11.6, -8.7, -0.4], WEST: Box = [-10.6, -4.5, -0.4, 12.2], CORNER: Box = [-12.2, -8, -9.2, -4], PORCH: Box = [-9.7, -4.5, 12.2, 13.8], BATHS: Box = [-7.4, 4, -10.4, -8.7], BACK: Box = [5, 11.2, -11.4, -8.7], BAY: Box = [-15, -10.6, -9, -3.4];
const S = 0.42;
const WINGS: Wing[] = [
  { poly: rect(-11.6, 12.6, -9.8, 0.5), planes: [pW(-11.6, 8, S), pE(12.6, 8.4, S)] },
  { poly: rect(-11.6, -3.5, -3, 13.1), planes: [pW(-11.6, 8, S), pE(-3.5, 9, S)] },
  { poly: rect(-13.5, -6, -10.3, -3), planes: [pN(-10.3, 8.35, 0.4), pS(-3, 8.25, 0.4)] },
  { poly: rect(4, 12.2, -12.3, -9), planes: [pW(4, 8.1, S), pE(12.2, 8.1, S)] },
];
const FACES = envelope(WINGS);
/** Low gable over the entrance. */
const HOOD: Wing[] = [{ poly: rect(-13.2, -10.6, -1.2, 5.6), planes: [pN(-1.2, 5.2, 0.27), pS(5.6, 5.2, 0.27)] }], HOODS = envelope(HOOD);

const COURSE = { pitch: 0.24, dark: 0.74, w: 0.03 };
const bands = (y0: number) => (top: number): Band[] => [{ y0, y1: top, color: SHINGLE, joints: COURSE }];

type Win = [s: number, w: number, y0: number, y1: number, n?: number];
/** Windows in broad wooden surrounds whose lintel runs on past them; n lights side by side. */
function windows(f: Face, list: Win[]): void {
  for (const [s, w, y0, y1, n = 1] of list) {
    f.group(s, n, (w - 0.14 * (n - 1)) / n, 0.14, y0, y1, { panes: [1, w / n > 0.9 ? 1 : 2], t: 0.14, trim: TRIM, depth: 0.14 });
    if (f.k.detail < 2) f.then((r) => f.k.wbox('stone', r, s - w / 2 - 0.28, s + w / 2 + 0.28, y1 + 0.1, y1 + 0.26, 0, 0.09, TRIM, 'k'));
  }
}

/** Rafter tails under an eave: along a line, standing out by `out`. */
function tails(k: HallKit, w: WallRef, s0: number, s1: number, y: number, out: number, pitch: number, slope = S): void {
  if (k.detail) return;
  const n = Math.round((s1 - s0) / pitch), [dx, dz] = w.dir, P = (s: number, h: number, o: number): V3 => [w.p0[0] + dx * s - dz * o, h, w.p0[1] + dz * s + dx * o];
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n, e = 0.055, a = y - slope * out, t = 0.19;
    k.quad('stone', P(s - e, y - t, 0), P(s - e, a - t * 0.7, out), P(s - e, a, out), P(s - e, y, 0), WOOD, 0.9); k.quad('stone', P(s + e, a - t * 0.7, out), P(s + e, y - t, 0), P(s + e, y, 0), P(s + e, a, out), WOOD, 0.9);
    k.quad('stone', P(s - e, a - t * 0.7, out), P(s + e, a - t * 0.7, out), P(s + e, a, out), P(s - e, a, out), WOOD, 1.1); k.quad('stone', P(s + e, a - t * 0.7, out), P(s - e, a - t * 0.7, out), P(s - e, y - t, 0), P(s + e, y - t, 0), WOOD, 0.7);
  }
}

/** Ends of the beams that carry a gable roof, under its edge. */
function beams(k: HallKit, w: WallRef, at: [s: number, y: number][], out: number): void {
  if (k.detail === 2) return;
  for (const [s, y] of at) { k.wbox('stone', w, s - 0.1, s + 0.1, y - 0.34, y - 0.06, -0.05, out, WOOD, 'k'); if (!k.detail) k.wbox('stone', w, s - 0.1, s + 0.1, y - 0.56, y - 0.34, -0.05, out * 0.6, WOOD, 'k'); }
}

/** Chimney of clinker bricks: ribbed sides, a broad stone on top. */
function chimney(k: HallKit, [u0, u1, v0, v1]: Box, y0: number, y1: number): void {
  k.box('stone', u0, u1, y0, y1 - 0.35, v0, v1, CLINKER2, 'b');
  k.box('stone', u0 - 0.16, u1 + 0.16, y1 - 0.35, y1 - 0.12, v0 - 0.16, v1 + 0.16, CAPSTONE, ''); if (k.detail < 2) k.box('stone', u0, u1, y1 - 0.12, y1 + 0.1, v0, v1, CAPSTONE, 'b');
  if (k.detail) return;
  for (let y = y1 - 0.5; y > Math.max(y0, y1 - 3.2); y -= 0.14) for (const w of [wallAB([u0, v1], [u1, v1]), wallAB([u1, v1], [u1, v0]), wallAB([u1, v0], [u0, v0]), wallAB([u0, v0], [u0, v1])]) k.panel('stone', w.w, 0, w.len, y, y + 0.03, 0.006, CLINKER2, 0.68);
  for (const [a, b] of [[[u0, v1], [u1, v1]], [[u1, v0], [u0, v0]], [[u0, v0], [u0, v1]], [[u1, v1], [u1, v0]]] as [UV, UV][]) { const { w, len } = wallAB(a, b), n = Math.round(len / 0.32); for (let i = 0; i <= n; i++) { const s = 0.08 + ((len - 0.16) * i) / n; k.wbox('stone', w, s - 0.07, s + 0.07, y1 - 1.35, y1 - 0.35, 0, 0.1, CLINKER, 'k'); } }
}

/** Brick courses on a clinker wall line from height y0 up to its top, which may slope from t0 to t1. */
function bricks(k: HallKit, a: UV, b: UV, y0: number, t0: number, t1 = t0): void {
  if (k.detail) return;
  const { w, len } = wallAB(a, b);
  for (let j = 0, y = y0; y < Math.max(t0, t1) - 0.05; y += 0.115, j++) {
    const at = (h: number) => (t1 === t0 ? (h < t0 ? len : 0) : Math.min(len, Math.max(0, ((h - t0) / (t1 - t0)) * len))), c = at(y + 0.03), [s0, s1] = t1 > t0 ? [c, len] : [0, c];
    if (s1 - s0 < 0.1) continue;
    k.panel('stone', w, s0, s1, y, y + 0.02, 0.006, CLINKER, 0.66);
    for (let s = s0 + 0.2 * hash(j, len); s < s1 - 0.5; s += 0.8 + 0.9 * hash(j, s)) if (hash(s, j) > 0.35 && y + 0.2 < Math.max(t0, t1)) k.panel('stone', w, s, s + 0.2 + 0.15 * hash(s, j, 2), y + 0.02, y + 0.115, 0.004, hash(j, s, 5) > 0.5 ? COPING : CLINKER2, 0.95);
  }
}

/** Low shrub: a rounded lump, a smaller one leaning on it, small twigs standing out. */
function shrub(k: HallKit, u: number, v: number, y: number, r: number, color: number, squash: number): void {
  k.bush(u, v, y, r, color, squash, k.detail === 0 ? 1 : 2); if (k.detail) return;
  const a = hash(u, v) * 6.3; k.bush(u + Math.cos(a) * r * 0.75, v + Math.sin(a) * r * 0.75, y - r * 0.12, r * 0.62, color, squash, 2);
  for (let i = 0; i < 12; i++) { const h = 0.95 - i * 0.1, b = i * 2.4 + a, q = Math.sqrt(1 - h * h), d: V3 = [Math.cos(b) * q, h, Math.sin(b) * q]; k.sprig([u + d[0] * r * 0.95, y + d[1] * r * squash, v + d[2] * r * 0.95], d, 0.13 + 0.07 * hash(i, u), color, i + u * 7 + v); }
}

function entrance(k: HallKit, f: Face): void {
  // s runs from the north end of the long wall: v = s - 0.4
  const s = (v: number) => v + 0.4;
  f.open({ s0: s(2.35), s1: s(3.5), y0: FLOOR, y1: 4.35, fill: 'door', doorColor: DOOR, depth: 0.16 });
  f.group(s(1.45), 1, 0.7, 0, FLOOR + 0.8, 4.1, { panes: [1, 2], t: 0.1, trim: DOOR, depth: 0.14, lit: true });
  f.then((w) => {
    if (k.detail === 2) return;
    for (const [a, b, c, d] of [[2.2, 3.65, 4.35, 4.6], [2.2, 2.35, FLOOR, 4.35], [3.5, 3.65, FLOOR, 4.35]]) k.wbox('stone', w, s(a), s(b), c, d, 0, 0.07, DOOR, 'k');
    if (!k.detail) { k.panel('stone', w, s(2.5), s(3.35), 3.35, 4.2, -0.12, 0x2d3534); for (let i = 0; i < 12; i++) k.panel('stone', w, s(2.53 + 0.2 * (i % 4)), s(2.69 + 0.2 * (i % 4)), 3.4 + 0.26 * Math.floor(i / 4), 3.6 + 0.26 * Math.floor(i / 4), -0.115, [0x7fb3ac, 0xc9a75a, 0x8c7c9c, 0x54626a][(i * 7) % 4]); }
  });
}

function hood(k: HallKit): void {
  layRoof(k, HOOD, HOODS, { color: ROOF, lay: 'shingle', pitch: 0.3, fascia: 0.16, fasciaColor: COPPER, soffitColor: 0x4a3a2c });
  if (k.detail === 2) return;
  const west = wallAB([-10.6, -1.2], [-10.6, 5.6]).w;
  beams(k, { p0: west.p0, dir: west.dir }, [[0.55, 5.35], [3.4, 6.1], [6.25, 5.35]], 2.45);
  k.box('stone', -13, -12.8, 5.0, 5.18, -0.9, 5.3, WOOD, '');
  for (const v of [-0.65, 5.05]) { // braces back to the wall
    k.quad('stone', [-10.6, 3.9, v - 0.08], [-12.7, 5.1, v - 0.08], [-12.5, 5.2, v - 0.08], [-10.6, 4.15, v - 0.08], WOOD); k.quad('stone', [-12.7, 5.1, v + 0.08], [-10.6, 3.9, v + 0.08], [-10.6, 4.15, v + 0.08], [-12.5, 5.2, v + 0.08], WOOD); k.quad('stone', [-12.7, 5.1, v - 0.08], [-10.6, 3.9, v - 0.08], [-10.6, 3.9, v + 0.08], [-12.7, 5.1, v + 0.08], WOOD, 0.7);
  }
  if (!k.detail) { k.box('metal', -12.02, -11.98, 5.05, 5.75, 2.18, 2.22, 0x2c2a27, ''); k.box('metal', -12.25, -11.75, 4.98, 5.05, 1.95, 2.45, COPPER, ''); k.box('stone', -12.13, -11.87, 4.68, 4.98, 2.07, 2.33, 0xd9b878, ''); }
}

/** One-storey bay of the living room with cut corners, its flat roof and the balcony on it. */
function bay(k: HallKit, g: (u: number, v: number) => number): UV[] {
  const [u0, u1, v0, v1] = BAY, c = 1.1, p: UV[] = [[u1, v0 - 0.02], [u0 + c, v0], [u0, v0 + c], [u0, v1 - c], [u0 + c, v1], [u1, v1]], top = 5.2;
  for (let i = 0; i + 1 < p.length; i++) {
    const { w, len } = wallAB(p[i], p[i + 1]), y0 = Math.min(g(...p[i]), g(...p[i + 1])) - 0.4;
    if (len < 0.1) continue;
    const f = new Face(k, w, len, [{ y0, y1: FLOOR - 0.15, color: CLINKER2 }, { y0: FLOOR - 0.15, y1: top, color: SHINGLE, joints: COURSE }], { depth: 0.12, frame: TRIM, blinds: 0.15 });
    if (len > 3) windows(f, [[0.6, 0.6, 2.75, 4.5], [len / 2, len - 2.6, 2.75, 4.5], [len - 0.6, 0.6, 2.75, 4.5]]); else windows(f, [[len / 2, len - 0.75, 2.75, 4.5, len > 2 ? 3 : 1]]);
    f.done(); bricks(k, p[i], p[i + 1], y0 + 0.2, FLOOR - 0.2);
    if (k.detail < 2) for (const s of [0.02, len - 0.16]) k.wbox('stone', w, s, s + 0.14, FLOOR - 0.15, top, 0, 0.06, TRIM, 'tb');
    tails(k, w, 0.3, len - 0.3, top + 0.12, 0.95, 0.6, 0.05);
  }
  const e = 1.15, r: UV[] = [[u1, v0 - e], [u0 + c - 0.4, v0 - e], [u0 - e, v0 + c - 0.4], [u0 - e, v1 - c + 0.4], [u0 + c - 0.4, v1 + e], [u1, v1 + e]], up = (y: number): V3[] => r.map(([u, v]) => [u, y, v]);
  k.upPoly('stone', up(top + 0.35), ROOF); k.poly('stone', up(top + 0.13), 0x4a3a2c, 0.8);
  for (let i = 0; i + 1 < r.length; i++) { const [a, b] = [r[i], r[i + 1]]; k.quad('stone', [a[0], top + 0.13, a[1]], [b[0], top + 0.13, b[1]], [b[0], top + 0.25, b[1]], [a[0], top + 0.25, a[1]], WOOD); k.quad('stone', [a[0], top + 0.25, a[1]], [b[0], top + 0.25, b[1]], [b[0], top + 0.37, b[1]], [a[0], top + 0.37, a[1]], COPPER); }
  if (k.detail === 2) return p;
  const q = 0.25, rail: UV[] = [[u1 - 1.5, v0 + q], [u0 + c, v0 + q], [u0 + q, v0 + c], [u0 + q, v1 - c], [u0 + c, v1 - q], [u1, v1 - q]];
  for (let i = 0; i + 1 < rail.length; i++) { const { w, len } = wallAB(rail[i], rail[i + 1]); for (const [a, b] of k.detail ? [[0.3, 0.75]] : [[0.12, 0.2], [0.32, 0.4], [0.52, 0.6], [0.74, 0.84]]) k.wbox('stone', w, 0, len, top + 0.3 + a, top + 0.3 + b, -0.05, 0.05, WOOD, ''); k.wbox('stone', w, -0.08, 0.08, top + 0.3, top + 1.2, -0.08, 0.08, WOOD, 'b'); }
  return p;
}

function house(k: HallKit, g: (u: number, v: number) => number): void {
  const face = { frame: TRIM, blinds: 0.25, depth: 0.13 }, low = (b: Box) => Math.min(g(b[0], b[2]), g(b[1], b[2]), g(b[0], b[3]), g(b[1], b[3])) - 0.4;
  layRoof(k, WINGS, FACES, { color: ROOF, lay: 'shingle', pitch: 0.34, fascia: 0.17, fasciaColor: WOOD, soffitColor: 0x46372a });
  const put = (b: Box, wings: Wing[], skip: string, on: Partial<Record<'N' | 'E' | 'S' | 'W', (f: Face, len: number) => void>>) => { const y0 = low(b), all = { ...on }; for (const s of ['N', 'E', 'S', 'W'] as const) if (!skip.includes(s)) all[s] = (f, l) => { on[s]?.(f, l); shingles(f, wings, y0, SHINGLE, COURSE); }; walls(k, b, wings, { y0, color: SHINGLE, bands: bands(y0), face, skip, on: all }); };
  put(WEST, WINGS, 'N', {
    W: (f, l) => {
      windows(f, [[0.45, 0.9, 3.2, 4.5, 2], [8.7, 0.5, 2.85, 4.75], [10.3, 2.2, 2.85, 4.75], [11.9, 0.5, 2.85, 4.75], [0.5, 0.9, 5.95, 7.35, 2], [1.95, 0.5, 5.85, 7.45], [3.6, 2.2, 5.85, 7.45, 2], [9.3, 2.2, 5.95, 7.5, 3]]);
      entrance(k, f);
      f.then((w) => {
        tails(k, w, 0.2, l + 0.7, 8.3, 0.95, 0.78);
        if (k.detail < 2) k.wbox('stone', w, -2.6, l + 0.9, 7.94, 8.06, 0.98, 1.1, COPPER, 'k');
        if (!k.detail) { k.wbox('metal', w, 6.5, 6.6, 1.2, 7.6, 0, 0.12, COPPER, 'tb'); for (let y = 2.2; y < 4.8; y += 0.36) k.wbox('stone', w, 6.9, 7.5, y, y + 0.09, 0, 0.05, WOOD, ''); }
        ivy(k, w, -0.35, 0.5, 1.6, 7.2, (s, y) => (s < 0.3 - 0.04 * y ? 0.75 : 0), VINE);
      });
    },
    S: (f) => windows(f, [[0.7, 0.5, 3, 4.6], [5.4, 0.5, 3, 4.6]]),
    E: (f) => windows(f, [[3, 1.6, 6, 7.4, 3], [8.5, 1.6, 6, 7.4, 3], [3, 2.4, 2.9, 4.7, 4], [9, 1.2, 2.9, 4.7, 2]]),
  });
  put(MAIN, WINGS, '', {
    E: (f) => windows(f, [[2.2, 1.2, 6, 7.4, 2], [5.8, 1.8, 6, 7.4, 3], [2.4, 1.2, 3.4, 4.8, 2], [6, 1.2, 3.4, 4.8, 2]]),
    S: (f) => windows(f, [[16.4, 2.2, 6, 7.4, 4], [20, 1.2, 6, 7.4, 2], [16.4, 2.6, 2.9, 4.8, 4], [20, 1.2, 2.9, 4.8, 2], [12.4, 1.6, 9.2, 10.4, 3]]),
    N: (f) => { windows(f, [[9.2, 2.4, 9.3, 10.6, 4], [1.4, 0.6, 6, 7.4]]); f.then((w) => beams(k, w, [[0.2, 8.3], [5.6, 10.6], [10.2, 12.9], [15.6, 11], [22, 8.5]], 0.95)); },
  });
  put(CORNER, WINGS, 'E', {
    W: (f, l) => { windows(f, [[l / 2 - 0.2, 1.5, 6.4, 7.6, 3]]); f.then((w) => { beams(k, w, [[0.1, 8.6], [l / 2, 9.75], [l - 0.1, 8.55]], 1.25); if (!k.detail) k.panel('stone', w, l / 2 - 0.35, l / 2 + 0.35, 8.5, 8.95, 0.03, 0x2e2620); }); },
    N: (f) => windows(f, [[1.2, 0.7, 6.2, 7.5]]), S: (f) => f.then((w) => tails(k, w, 0.2, 1.6, 8.55, 0.95, 0.7, 0.4)),
  });
  put(BACK, WINGS, 'S', { N: (f, l) => { windows(f, [[l / 2, 2.4, 6.1, 7.5, 4], [1.6, 1, 4, 5.2], [4.6, 1, 4, 5.2]]); f.then((w) => beams(k, w, [[0.1, 8.55], [l / 2, 9.8], [l - 0.1, 8.5]], 0.85)); }, E: (f) => windows(f, [[1.35, 0.9, 6.1, 7.4]]), W: () => undefined });
  for (const [b, y, skip] of [[BATHS, 8.35, 'S'], [PORCH, 8.25, 'N']] as [Box, number, string][]) { // flat roofs: the bathrooms over the side street, the sleeping porch at the south end
    const y0 = low(b), north = b === BATHS;
    walls(k, b, [], { y0, y1: y - 0.2, color: SHINGLE, bands: bands(y0), face, skip, on: {
      N: (f) => windows(f, [[1.4, 1.1, 6.2, 7.5, 2], [4, 0.7, 6.4, 7.5], [6.6, 1.1, 6.2, 7.5, 2], [9.8, 1.6, 6.2, 7.5, 3], [2, 1.7, 3.3, 4.8, 3], [6, 1.7, 3.3, 4.8, 3], [9.6, 1, 3.3, 4.8, 2]]),
      S: (f, l) => windows(f, [[l / 2, l - 0.7, 5.75, 7.75, 6], [l / 2, 2.4, 2.9, 4.7, 3]]), W: (f, l) => windows(f, north ? [] : [[l / 2, l - 0.45, 5.75, 7.75, 3]]), E: (f, l) => windows(f, north ? [] : [[l / 2, l - 0.45, 5.75, 7.75, 3]]),
    } });
    const [u0, u1, v0, v1] = b, e = 0.55, q: Box = [u0 - e, u1 + e, north ? v0 - e : v0, north ? v1 : v1 + e];
    k.box('stone', q[0], q[1], y - 0.2, y - 0.06, q[2], q[3], WOOD, 't'); k.box('stone', q[0] - 0.03, q[1] + 0.03, y - 0.06, y + 0.04, q[2] - (north ? 0.03 : 0), q[3] + (north ? 0 : 0.03), COPPER, 'tb'); k.upPoly('stone', rect(...q).map(([u, v]): V3 => [u, y + 0.04, v]), ROOF);
  }
  bay(k, g); hood(k);
  chimney(k, [-10.4, -8.7, -10.5, -9.2], g(-9.5, -10) - 0.4, 12.5); chimney(k, [0.2, 2.1, -9.9, -8.2], 8, 15.4); chimney(k, [-7, -5.4, 5.2, 6.1], 9, 11.6);
}

/** Terrace before the door and the two flights down to the path; heights over BASE. */
const TERRACE: Box = [-16.9, -10.6, -2.2, 6.4], LANDING: Box = [-16.4, -14.2, 8.2, 9.8], LAND = 0.9, PATHY = -0.88;
/** Edge of the garden on Piedmont Avenue, the gate in it. */
const EDGE: UV[][] = [[[-20.6, -3.4], [-21.1, 0], [-21.1, 13.1]], [[-21, 16.2], [-20.7, 19]]];
function garden(k: HallKit, g: (u: number, v: number) => number, solids?: Solids): void {
  const [u0, u1, v0, v1] = TERRACE, y = FLOOR, th = 0.32;
  const wall = (pts: UV[], top: number[], bottom: number[]) => { parapet(k, pts, bottom, top, th, CLINKER, COPING, solids); if (!solids) for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n: UV = [(-(b[1] - a[1]) / l) * (th / 2), ((b[0] - a[0]) / l) * (th / 2)]; for (const s of [1, -1]) bricks(k, s > 0 ? [a[0] + n[0], a[1] + n[1]] : [b[0] - n[0], b[1] - n[1]], s > 0 ? [b[0] + n[0], b[1] + n[1]] : [a[0] - n[0], a[1] - n[1]], Math.max(bottom[i], Math.min(top[i], top[i + 1]) - 1.9), (s > 0 ? top[i] : top[i + 1]) - 0.05, (s > 0 ? top[i + 1] : top[i]) - 0.05); } };
  if (solids) solids.box(u0, u1, v0, v1, -1, y); else { k.upPoly('stone', rect(...TERRACE).map(([u, v]): V3 => [u, y, v]), PATH); k.box('stone', u0, u1, -0.8, y - 0.01, v0, v1, CLINKER, 'tb'); }
  wall([[u1 + 0.2, v0], [u0, v0], [u0, v1]], [y + 0.85, y + 0.85, y + 0.85], [-0.6, -0.6, -0.6]); wall([[-13.9, v1], [u1 + 0.2, v1]], [y + 0.5, y + 0.5], [0, 0]);
  // flights, with low walls beside them
  flight(k, [[-16.4, 8.2], [-14.2, 8.2]], [[-16.4, v1], [-14.2, v1]], LAND, y, 6, PATH, solids);
  if (solids) solids.box(...LANDING, -1, LAND); else k.box('stone', LANDING[0], LANDING[1], -0.8, LAND, LANDING[2], LANDING[3], PATH, 'b');
  flight(k, [[-16.4, 12.6], [-14.2, 12.6]], [[-16.4, 9.8], [-14.2, 9.8]], PATHY, LAND, 11, PATH, solids);
  for (const u of [-16.6, -14]) wall([[u, v1 + 0.2], [u, 8.2], [u, 9.8], [u, 12.7]], [y + 0.5, LAND + 0.5, LAND + 0.5, 0.05], [-0.8, -0.8, -0.9, -1.3]);
  for (const line of EDGE) wall(line, line.map(() => 0.3), line.map(([u, v]) => Math.min(g(u - 0.6, v), g(u, v)) - 0.4));
  for (const v of [13.1, 16.2]) { // gate piers with their iron hoops
    const b = g(-21.4, v) - 0.4; if (solids) { solids.box(-21.5, -20.6, v - 0.45, v + 0.45, b, 0.85); continue; }
    k.box('stone', -21.5, -20.6, b, 0.72, v - 0.45, v + 0.45, CLINKER, 'tb'); k.box('stone', -21.58, -20.52, 0.72, 0.86, v - 0.53, v + 0.53, COPING, '');
    if (k.detail) continue;
    for (const [a, c] of [[[-21.5, v + 0.45], [-20.6, v + 0.45]], [[-20.6, v - 0.45], [-21.5, v - 0.45]], [[-21.5, v - 0.45], [-21.5, v + 0.45]], [[-20.6, v + 0.45], [-20.6, v - 0.45]]] as [UV, UV][]) bricks(k, a, c, b + 0.2, 0.7);
    const t = 0.03; for (const [a, h] of [[0.1, 0.5], [0.22, 0.75], [0.34, 1]]) { for (const d of [-a, a]) k.box('metal', -21.05 - t, -21.05 + t, 0.86, 0.86 + h, v + d - t, v + d + t, 0x6f4a35, 'b'); k.box('metal', -21.05 - t, -21.05 + t, 0.86 + h - 0.06, 0.86 + h, v - a, v + a, 0x6f4a35, ''); }
  }
  if (solids) return;
  // path from the gate to the steps
  const path: [UV, UV][] = [[[-21.6, 13.6], [-21.6, 15.7]], [[-19, 13.5], [-19, 15.5]], [[-16.4, 12.6], [-16.8, 14.7]], [[-14.2, 12.6], [-13.8, 14.2]]];
  for (let i = 0; i + 1 < path.length; i++) { const [a, b] = path[i], [c, d] = path[i + 1], V = ([u, v]: UV): V3 => [u, Math.max(g(u, v) + 0.05, i + 2 > 3 ? PATHY - 0.02 : -9), v]; k.upPoly('stone', [V(a), V(c), V(d), V(b)], PATH); }
  // planting: junipers along the house and the terrace, red shrubs on the slope, ivy
  const n = k.detail === 0 ? 1 : k.detail === 1 ? 0.6 : 0.3, row = (a: UV, b: UV, m: number, r: number, color: number, sq = 0.6) => { const c = Math.max(1, Math.round(m * n)); for (let i = 0; i < c; i++) { const t = (i + 0.5) / c, u = a[0] + (b[0] - a[0]) * t + 0.5 * (hash(i, a[0]) - 0.5), v = a[1] + (b[1] - a[1]) * t + 0.5 * (hash(b[1], i) - 0.5), e = r * (0.75 + 0.5 * hash(i, r)); shrub(k, u, v, g(u, v) + e * 0.4, e * (k.detail === 2 ? 1.4 : 1), color, sq); } };
  row([-12, 7.2], [-11.8, 13.4], 6, 0.75, JUNIPER); row([-13.2, 7.6], [-13, 11.6], 4, 0.6, JUNIPER); row([-18, -1.6], [-18, 4.6], 6, 0.65, RED, 0.75); row([-18.2, 5.6], [-17.8, 11], 4, 0.6, JUNIPER); row([-16.6, -10.6], [-16.8, -3.8], 5, 0.7, JUNIPER); row([-22, -0.6], [-22, 12.6], 9, 0.36, 0x7c5a3e, 0.8); row([-9, 15.2], [-4, 15], 4, 0.8, JUNIPER, 0.9);
}

const at = (u: number, h: number, v: number): V3 => { const [x, z] = F.xz(u, v); return [x, BASE + h, z]; };
function build(ctx: LandmarkCtx) {
  const g = (u: number, v: number) => ctx.heightAt(...F.xz(u, v)) - BASE, k0 = new HallKit(F, 0), s = new Solids(ctx, k0), walk = new HallKit(F, 0);
  for (const [b, y] of [[MAIN, 8.2], [WEST, 8.2], [CORNER, 8.2], [BACK, 8.2], [BATHS, 8.35], [PORCH, 8.25], [BAY, 5.5], [[-10.4, -8.7, -10.5, -9.2], 12.5], [[0.2, 2.1, -9.9, -8.2], 15.4]] as [Box, number][]) s.box(...b, -0.8, y);
  roofSolids({ prism: () => undefined } as unknown as Solids, walk, WINGS, FACES, 0); roofSolids({ prism: () => undefined } as unknown as Solids, walk, HOOD, HOODS, 0); s.walk(walk, 'thorsen house');
  garden(k0, g, s);
  const [x, z] = F.xz(-12, 2.2); ctx.addLamp(x, BASE + 4.85, z, { intensity: 0.5, color: 0xffc98a });
  return buildLevels('thorsen-house', F, 20, hallMaterials(ctx), (k) => { house(k, g); garden(k, g); }, 55, 170);
}

const thorsen: Landmark = {
  id: 'thorsen-house',
  name: 'Thorsen House',
  replaces: ['w473598479'],
  views: [
    { name: 'From the gate', pos: at(-22.5, 1.2, 15.5), target: at(-11, 3.6, 0) },
    { name: 'From Piedmont and Bancroft', pos: at(-36, 1.7, -20), target: at(-6, 5, -2) },
    { name: 'Roofs from the north-west', pos: at(-32, 28, -32), target: at(0, 7, 0) },
  ],
  build,
};
export default thorsen;
