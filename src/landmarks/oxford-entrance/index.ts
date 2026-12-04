/**
 * The campus corner at Oxford and Center Streets: the university's name on a curved iron fence between two stone piers.
 *
 * - Look: two photographs of March 2023 on Wikimedia Commons, from the south-west corner and from the crossing: pale stone piers
 *   with a dark plaque and a pine cone, iron fence painted dark green, name board over three bays with raised metal letters,
 *   scrollwork above and below it, two flower-shaped plates on each side, low stone wall, clipped hedges with stepping stones
 *   through them, a floodlight on the lawn. Looked at only; the letters here are plain strokes.
 * - Plan: both cameras, the arc and the piers solved together from those photographs (posts within about 2 pixels), put in
 *   place by the signal post, the crossing and the hedges of the 2021 lidar surface and the 2022 aerial. The size may be off by 15 %.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { buildLevels, Frame, hallMaterials, HallKit, hash, lettering, letteringWidth, Solids, type UV, type V3, type WallRef } from '../halls/kit';
import { arc, facets } from '../town/parts';

/** Middle of the arc; the sign faces south-west (+v), its right end (+u) is towards the entrance road. */
export const O: UV = [-682.1, 140.4];
const DEG = 48, R = 10, Y = 62.4;
/** Angles along the arc (radians from its middle): end of the middle bay, of the board, of the high fence, of the low fence, the piers. */
const BAY = 0.112, BOARD = 0.345, HIGH = 0.395, LOW = 0.5, END = 0.565, PIER = 0.622;
/** Heights over Y: foot of the rails, top of the high and of the low part. */
const FOOT = 0.13, TOP = 1.18, SIDE = 0.95;
const STONE = 0xcfc9bc, WALL = 0xc6c0b2, IRON = 0x35504a, PANEL = 0x47635a, LETTER = 0xd8b77c, PLATE = 0x8fa79c, BRONZE = 0x4d4742, LEAF = 0x56703a, LEAF2 = 0x6b7c3c, SHRUB = 0x2f4a2b, CONCRETE = 0xa6a39c, LAWN = 0x5c7138;

const at = (a: number, r = R): UV => [Math.sin(a) * r, Math.cos(a) * r];
/** Tangent wall at angle a, its start at the angle itself. */
const tangent = (a: number, r = R): WallRef => ({ p0: at(a, r), dir: [Math.cos(a), -Math.sin(a)] });

/** Outlines of the two hedges (world metres), from the lidar surface and the aerial. */
const HEDGES: UV[][] = [
  [[-694.2, 143.2], [-694.5, 146], [-694.2, 149], [-693.6, 151.4], [-692.6, 153.2], [-691.2, 154.2], [-689.6, 154.1], [-688.4, 153.2], [-687.8, 151.8], [-688.1, 150.5], [-689.6, 149.2], [-691.2, 147.2], [-692.3, 144.9], [-692.9, 143]],
  [[-686.7, 150.9], [-686.5, 151.9], [-685.3, 152.2], [-683.4, 151.9], [-681.3, 151.2], [-680.2, 150.3], [-681.2, 149.5], [-683, 150.5], [-685, 150.7]],
];
/** Bed without other planting (World plants): everything from the sidewalks to behind the fence. */
export const BED: UV[] = [[-695, 139], [-695, 150], [-693.5, 154.5], [-688, 155], [-683, 153], [-678.5, 150.5], [-678.5, 145], [-688, 139.5]];

/** The corner is paved up to the hedges; a strip of lawn lies along the entrance road (kerb side, house side), both from the aerial. */
const PAVED: UV[] = [[-694.3, 151.5], [-693.6, 156], [-690.5, 157.4], [-686, 156.4], [-680, 153.4], [-676, 151.2], [-676.5, 149], [-680, 150], [-684, 151.4], [-687.3, 151.6], [-689.5, 153.4], [-692, 152.6], [-694, 149]];
const VERGE: [kerb: UV, walk: UV][] = [[[-688.2, 158.6], [-688.6, 158]], [[-684, 157.1], [-684.4, 155.3]], [[-679, 154.8], [-679.6, 152.8]], [[-674, 151.7], [-674.9, 149.7]], [[-671, 149.4], [-671.4, 148.9]]];

/** A strip of iron (s, y on a wall), seen from both sides. */
function strip(k: HallKit, w: WallRef, line: [number, number][], half: number, out: number, color: number): void {
  const P = (s: number, y: number, o: number): V3 => [w.p0[0] + w.dir[0] * s - w.dir[1] * o, y, w.p0[1] + w.dir[1] * s + w.dir[0] * o];
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (-(b[1] - a[1]) / l) * half, y = ((b[0] - a[0]) / l) * half;
    const q = [P(a[0] - x, a[1] - y, out), P(b[0] - x, b[1] - y, out), P(b[0] + x, b[1] + y, out), P(a[0] + x, a[1] + y, out)] as const;
    k.quad('metal', ...q, color); k.quad('metal', q[1], q[0], q[3], q[2], color, 0.85);
  }
}

/** A band of scrollwork from angle a to b: pairs of rings with a leaf between them. */
function scrolls(k: HallKit, a: number, b: number, y0: number, y1: number): void {
  const r = (y1 - y0) / 2, n = Math.max(1, Math.round(((b - a) * R) / (r * 4.6)));
  for (let i = 0; i < n; i++) {
    const m = a + ((b - a) * (i + 0.5)) / n, w = tangent(m), d = ((b - a) * R) / n / 4, c = (y0 + y1) / 2;
    if (k.detail) { strip(k, w, [[-d * 1.6, c], [d * 1.6, c]], r * 0.45, 0, IRON); continue; }
    for (const e of [-1, 1]) { strip(k, w, arc(e * d, c, r * 0.68, e > 0 ? 150 : 30, e > 0 ? 430 : -250, 7), 0.016, 0, IRON); strip(k, w, arc(e * d, c, r * 0.3, 0, 360, 4), 0.014, 0, IRON); }
    strip(k, w, [[0, y0], [0, y1 - 0.02]], 0.028, 0, IRON);
  }
}

/** Rail along the arc. */
function rail(k: HallKit, a: number, b: number, y: number, h: number, t = 0.022): void {
  const n = Math.max(1, Math.round((b - a) / (k.detail ? 0.23 : 0.115)));
  for (let i = 0; i < n; i++) {
    const p = a + ((b - a) * i) / n, q = a + ((b - a) * (i + 1)) / n, [A, B, C, D] = [at(p, R + t), at(q, R + t), at(q, R - t), at(p, R - t)];
    k.quad('metal', [A[0], y, A[1]], [B[0], y, B[1]], [B[0], y + h, B[1]], [A[0], y + h, A[1]], IRON);
    k.quad('metal', [C[0], y, C[1]], [D[0], y, D[1]], [D[0], y + h, D[1]], [C[0], y + h, C[1]], IRON, 0.85);
    if (!k.detail) k.upPoly('metal', [[A[0], y + h, A[1]], [B[0], y + h, B[1]], [C[0], y + h, C[1]], [D[0], y + h, D[1]]], IRON);
  }
}

function fence(k: HallKit): void {
  const post = (a: number, top: number, ball: boolean) => { const [u, v] = at(a, R + 0.02), t = 0.032; k.box('metal', u - t, u + t, 0.05, top, v - t, v + t, IRON, 'b'); if (ball && !k.detail) facets(k, u, v, [[top, 0.02], [top + 0.04, 0.045], [top + 0.09, 0.03], [top + 0.13, 0.001]], 6, IRON); };
  for (const s of [-1, 1]) { post(s * BOARD, TOP + 0.05, true); post(s * HIGH, TOP + 0.05, true); post(s * BAY, TOP + 0.05, false); post(s * LOW, SIDE + 0.05, false); post(s * END, SIDE + 0.05, false); }
  const lo = FOOT + 0.2, hi = TOP - 0.21;
  rail(k, -HIGH, HIGH, TOP - 0.03, 0.04); rail(k, -END, END, FOOT, 0.035);
  for (const s of [-1, 1]) { const [a, b] = s < 0 ? [-END, -HIGH] : [HIGH, END]; rail(k, a, b, SIDE - 0.03, 0.04); rail(k, a, b, lo, 0.03); }
  // the board, a little curved like the fence
  const n = k.detail === 2 ? 3 : 12;
  for (let i = 0; i < n; i++) {
    const p = -BOARD + (2 * BOARD * i) / n, q = -BOARD + (2 * BOARD * (i + 1)) / n, [A, B] = [at(p, R + 0.02), at(q, R + 0.02)], [C, D] = [at(p, R - 0.02), at(q, R - 0.02)];
    k.quad('metal', [A[0], lo, A[1]], [B[0], lo, B[1]], [B[0], hi, B[1]], [A[0], hi, A[1]], PANEL); k.quad('metal', [D[0], lo, D[1]], [C[0], lo, C[1]], [C[0], hi, C[1]], [D[0], hi, D[1]], PANEL, 0.8);
  }
  if (k.detail < 2) {
    for (const y of [lo - 0.015, hi - 0.015]) rail(k, -HIGH, HIGH, y, 0.03, 0.03);
    scrolls(k, -HIGH, HIGH, hi + 0.02, TOP - 0.03); scrolls(k, -END, END, FOOT + 0.035, lo - 0.015);
    for (const s of [-1, 1]) { const [a, b] = s < 0 ? [-LOW, -HIGH] : [HIGH, LOW], c = (lo + SIDE) / 2; scrolls(k, a, b, lo + 0.04, c); scrolls(k, a, b, c, SIDE - 0.04); }
    for (const [a, b] of [[-END, -LOW], [-HIGH, -BOARD], [BOARD, HIGH], [LOW, END]]) {
      const m = (a + b) / 2, w = tangent(m), c = (lo + (Math.abs(m) > HIGH ? SIDE : hi)) / 2, h = ((b - a) * R) / 2;
      for (const x of [-h * 0.45, h * 0.45]) strip(k, w, [[x, lo], [x, Math.abs(m) > HIGH ? SIDE - 0.03 : hi]], 0.011, 0, IRON);
      for (const y of [c - 0.2, c + 0.2]) strip(k, w, [[-h, y], [h, y]], 0.011, 0, IRON);
      const P = (x: number, y: number): V3 => [w.p0[0] + w.dir[0] * x - w.dir[1] * 0.03, y, w.p0[1] + w.dir[1] * x + w.dir[0] * 0.03], N = 20, ring = Array.from({ length: N }, (_, i) => { const t = (i / N) * Math.PI * 2, r = Math.min(h * 0.8, 0.19) * (0.92 + 0.08 * Math.cos(5 * t)); return P(Math.sin(t) * r, c + Math.cos(t) * r); });
      for (let i = 0; i < N; i++) { const p = ring[i], q = ring[(i + 1) % N], o = P(0, c); k.poly('metal', [o, q, p], PLATE, 0.82 + 0.24 * Math.abs(((i + 2) % 4) - 2) / 2); k.poly('metal', [o, p, q], PLATE, 0.8); }
    }
  }
  // the step down from the high to the low part, and the ties into the piers
  if (!k.detail) for (const s of [-1, 1]) {
    const w = tangent(s * HIGH), p = (x: number, y: number): [number, number] => [s * x, y];
    strip(k, w, [p(0.02, TOP), p(0.12, TOP + 0.03), p(0.24, TOP - 0.02), p(0.34, TOP - 0.13), p(0.46, TOP - 0.18), p(0.55, TOP - 0.15), p(0.55, TOP - 0.1), p(0.49, TOP - 0.1)], 0.016, 0, IRON);
    for (const y of [SIDE - 0.02, lo]) { const a = at(s * END), b = at(s * (PIER - 0.04)); k.box('metal', Math.min(a[0], b[0]), Math.max(a[0], b[0]), y, y + 0.035, Math.min(a[1], b[1]) - 0.015, Math.max(a[1], b[1]) + 0.015, IRON, ''); }
  }
}

/** The name in capitals, the first letter of the two long words higher, each letter turned with the board. */
function name(k: HallKit): void {
  const words: [string, number, number][] = [['UNIVERSITY', 0.32, 0.245], ['OF', 0.22, 0.22], ['CALIFORNIA', 0.32, 0.245]], gap = 0.075, space = 0.33, y = (FOOT + 0.2 + TOP - 0.21) / 2 - 0.15;
  const adv = words.map(([t, big, h]) => [...t].map((c, i) => letteringWidth(c) * (i ? h : big)));
  const total = adv.reduce((s, a) => s + a.reduce((p, q) => p + q, 0) + gap * (a.length - 1), space * (words.length - 1));
  if (k.detail) { if (k.detail === 1) for (let i = 0; i < 8; i++) k.panel('stone', tangent(((i - 3.5) / 8) * (total / R)), -total / 17, total / 17, y + 0.04, y + 0.2, 0.03, LETTER, 0.8); return; }
  let s = -total / 2;
  words.forEach(([t, big, h], i) => {
    [...t].forEach((c, j) => { const a = adv[i][j]; lettering(k, tangent((s + a / 2) / R), 0, y, c, j ? h : big, 0x2c3a34, 0.028, 0.2); lettering(k, tangent((s + a / 2) / R), -0.008, y + 0.008, c, j ? h : big, LETTER, 0.045, 0.15); s += a + gap; });
    s += space - gap;
  });
}

function pier(k: HallKit, side: number, ground: number): void {
  const [u, v] = at(side * PIER, R - 0.06), w = 0.435, top = 1.6;
  k.sub(u, v, (-side * PIER * 180) / Math.PI, () => {
    k.box('stone', -w, w, ground - 0.3, top - 0.17, -w, w, STONE, 'tb');
    if (k.detail < 2) {
      k.box('stone', -w - 0.07, w + 0.07, top - 0.19, top - 0.1, -w - 0.07, w + 0.07, STONE, '');
      k.box('stone', -w - 0.145, w + 0.145, top - 0.1, top - 0.02, -w - 0.145, w + 0.145, STONE, '');
    } else k.box('stone', -w - 0.12, w + 0.12, top - 0.18, top - 0.02, -w - 0.12, w + 0.12, STONE, '');
    const q = w + 0.1, p = 0.2, c: [number, number][] = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
    for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; k.quad('stone', [a[0] * q, top - 0.02, a[1] * q], [b[0] * q, top - 0.02, b[1] * q], [b[0] * p, top + 0.07, b[1] * p], [a[0] * p, top + 0.07, a[1] * p], STONE, 1.03); }
    // joints and the plaque on the side away from the fence's middle
    const front: WallRef = { p0: [-w, w], dir: [1, 0] };
    if (!k.detail) {
      for (const [p0, dir] of [[[-w, w], [1, 0]], [[w, w], [0, -1]], [[w, -w], [-1, 0]], [[-w, -w], [0, 1]]] as [UV, UV][]) for (let y = top - 0.5; y > ground; y -= 0.31) k.panel('stone', { p0, dir }, 0, 2 * w, y, y + 0.012, 0.004, STONE, 0.72);
      k.wbox('stone', front, w - 0.235, w + 0.235, 0.48, 1.15, 0, 0.035, STONE, 'k');
    }
    if (k.detail < 2) k.panel('stone', front, w - 0.19, w + 0.19, 0.525, 1.105, 0.04, BRONZE);
    // pine cone on its stem: scales in rows, each row turned half a scale
    k.lathe('stone', 0, top + 0.05, 0, [[0.21, 0], [0.2, 0.05], [0.1, 0.09], [0.09, 0.15], [0.14, 0.2]], STONE, k.detail ? 6 : 12);
    const rows: [number, number][] = [[top + 0.24, 0.14], [top + 0.31, 0.195], [top + 0.4, 0.205], [top + 0.49, 0.18], [top + 0.58, 0.13], [top + 0.66, 0.06]];
    if (k.detail) facets(k, 0, 0, [...rows, [top + 0.7, 0.005]], 6, STONE);
    else { facets(k, 0, 0, [...rows.map(([y, r]): [number, number] => [y, r * 0.86]), [top + 0.69, 0.005]], 10, STONE); rows.forEach(([y, r], j) => { for (let i = 0; i < 8; i++) { const a = ((i + (j % 2) / 2) / 8) * Math.PI * 2, d = 0.39, P = (t: number, h: number, e: number): V3 => [Math.sin(a + t) * e, y + h, Math.cos(a + t) * e]; const tip = P(0, 0.075, r * 0.92); k.poly('stone', [P(-d, 0, r * 0.86), P(0, -0.045, r * 0.97), P(0, 0.01, r * 1.03)], STONE, 0.86); k.poly('stone', [P(0, -0.045, r * 0.97), P(d, 0, r * 0.86), P(0, 0.01, r * 1.03)], STONE, 0.92); k.poly('stone', [P(-d, 0, r * 0.86), P(0, 0.01, r * 1.03), tip], STONE, 1.04); k.poly('stone', [P(0, 0.01, r * 1.03), P(d, 0, r * 0.86), tip], STONE, 1.08); } }); }
  });
}

/** The outline with a corner every `step` metres and its corners rounded off. */
function smooth(ring: UV[], step: number): UV[] {
  const n = ring.length, out: UV[] = [];
  for (let i = 0; i < n; i++) {
    const [p, a, b, c] = [ring[(i + n - 1) % n], ring[i], ring[(i + 1) % n], ring[(i + 2) % n]], m = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 0; j < m; j++) { const t = j / m, q = (e: 0 | 1) => 0.5 * (2 * a[e] + (b[e] - p[e]) * t + (2 * p[e] - 5 * a[e] + 4 * b[e] - c[e]) * t * t + (3 * a[e] - p[e] - 3 * b[e] + c[e]) * t * t * t); out.push([q(0), q(1)]); }
  }
  return out;
}

/** Clipped low hedge of any outline: rounded shoulders, a level lumpy top, and leaves standing out all over. */
function clipped(k: HallKit, outline: UV[], top: number, ground: (u: number, v: number) => number, seed: number): void {
  const ring = k.detail === 2 ? outline : smooth(outline, k.detail ? 1.1 : 0.45), n = ring.length, turn = Math.sign(ring.reduce((s, a, i) => { const b = ring[(i + 1) % n]; return s + a[0] * b[1] - b[0] * a[1]; }, 0));
  const out = ring.map((_, i): UV => { const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [((b[1] - a[1]) / l) * turn, (-(b[0] - a[0]) / l) * turn]; });
  const ys = ring.map((p, i) => top + 0.07 * (hash(i, seed) - 0.5) + 0.03 * Math.sin(p[0] * 2)), col = ring.map((_, i) => (hash(seed, i >> 2) > 0.5 ? LEAF : LEAF2));
  const layer = (i: number, e: number, y: number): V3 => [ring[i][0] - out[i][0] * e, y, ring[i][1] - out[i][1] * e];
  const prof: ((i: number) => V3)[] = [(i) => layer(i, 0.04, ground(...ring[i]) - 0.1), (i) => layer(i, 0, ys[i] - 0.16), ...(k.detail < 2 ? [(i: number) => layer(i, 0.09, ys[i] - 0.04)] : []), (i) => layer(i, 0.26, ys[i])];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; for (let p = 0; p + 1 < prof.length; p++) { const q = [prof[p](i), prof[p](j), prof[p + 1](j), prof[p + 1](i)] as const; if (turn < 0) k.quad('plant', ...q, col[i], [0.62, 0.86, 1][p] ?? 1); else k.quad('plant', q[1], q[0], q[3], q[2], col[i], [0.62, 0.86, 1][p] ?? 1); } }
  const inner = ring.map((_, i): UV => { const q = layer(i, 0.26, 0); return [q[0], q[2]]; });
  for (const t of triangulate(inner)) k.upPoly('plant', t.map((i): V3 => [inner[i][0], ys[i], inner[i][1]]), LEAF, 0.98);
  if (k.detail) return;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, [a, b] = [ring[i], ring[j]], m = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) * 34);
    for (let t = 0; t < m; t++) { const f = hash(t, i, seed), h = hash(i, t, seed + 1), u = a[0] + (b[0] - a[0]) * f, v = a[1] + (b[1] - a[1]) * f, g = ground(u, v), e = h > 0.8 ? (h - 0.8) * 1 : 0.01; k.sprig([u - out[i][0] * e, g + (ys[i] - g) * Math.min(1, h * 1.12), v - out[i][1] * e], [out[i][0], 0.2 + 0.6 * h, out[i][1]], 0.085 + 0.04 * hash(t, seed), h > 0.55 ? LEAF2 : LEAF, t * 7 + i * 3); }
  }
  const [u0, u1, v0, v1] = [Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[1]))];
  for (let i = 0, u = u0; u < u1; u += 0.19) for (let v = v0; v < v1; v += 0.19, i++) { const p: UV = [u + 0.2 * hash(i, 1), v + 0.2 * hash(i, 2)]; if (within(p, inner)) k.sprig([p[0], top + 0.02, p[1]], [0.3 * (hash(i, 5) - 0.5), 1, 0.3 * (hash(i, 6) - 0.5)], 0.1, hash(i, 3) > 0.4 ? LEAF2 : LEAF, i); }
}
const within = ([x, y]: UV, r: UV[]): boolean => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
/** Ear clipping for outlines that bend round the fence. */
function triangulate(p: UV[]): [number, number, number][] {
  const area = p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0), left = p.map((_, i) => i), out: [number, number, number][] = [], X = (a: UV, b: UV, c: UV) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * Math.sign(area);
  for (let guard = 0; left.length > 3 && guard < 200; guard++) {
    const i = left.findIndex((_, i) => { const [a, b, c] = [left[(i + left.length - 1) % left.length], left[i], left[(i + 1) % left.length]]; return X(p[a], p[b], p[c]) > 0 && !left.some((q) => q !== a && q !== b && q !== c && X(p[a], p[b], p[q]) >= 0 && X(p[b], p[c], p[q]) >= 0 && X(p[c], p[a], p[q]) >= 0); });
    if (i < 0) break;
    out.push([left[(i + left.length - 1) % left.length], left[i], left[(i + 1) % left.length]]); left.splice(i, 1);
  }
  if (left.length === 3) out.push([left[0], left[1], left[2]]);
  return out;
}

function build(ctx: LandmarkCtx) {
  const frame = new Frame(...O, (DEG * Math.PI) / 180, Y), k0 = new HallKit(frame, 0), solids = new Solids(ctx, k0), ground = (u: number, v: number) => ctx.heightAt(...frame.xz(u, v)) - Y;
  const local = (r: UV[]) => r.map(([x, z]) => frame.uv(x, z) as UV), hedges = HEDGES.map(local), tops = hedges.map((r) => Math.max(0.28, ...r.map(([u, v]) => ground(u, v) + 0.22)));
  const draw = (k: HallKit) => {
    fence(k); name(k);
    for (const s of [-1, 1]) pier(k, s, ground(...at(s * PIER)));
    // the low wall under the fence
    const n = k.detail === 2 ? 3 : k.detail ? 6 : 14, e = END + 0.01;
    for (let i = 0; i < n; i++) {
      const p = -e + (2 * e * i) / n, q = -e + (2 * e * (i + 1)) / n, [A, B, C, D] = [at(p, R + 0.28), at(q, R + 0.28), at(q, R - 0.2), at(p, R - 0.2)], f = Math.min(ground(...A), ground(...B), ground(...C)) - 0.3;
      k.quad('stone', [A[0], f, A[1]], [B[0], f, B[1]], [B[0], 0.06, B[1]], [A[0], 0.06, A[1]], WALL, 0.95); k.quad('stone', [C[0], f, C[1]], [D[0], f, D[1]], [D[0], 0.06, D[1]], [C[0], 0.06, C[1]], WALL, 0.9);
      k.upPoly('stone', [[A[0], 0.06, A[1]], [B[0], 0.06, B[1]], [C[0], 0.06, C[1]], [D[0], 0.06, D[1]]], WALL, 1.04);
    }
    hedges.forEach((r, i) => clipped(k, r, tops[i], ground, i + 3));
    // paving round the hedges and the strip of lawn
    const paved = local(PAVED), us = paved.map((p) => p[0]), vs = paved.map((p) => p[1]);
    k.drape(ground, Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs), 0.05, CONCRETE, k.detail ? 1.6 : 0.7, 'paving', (u, v) => within([u, v], paved));
    const verge = VERGE.map((e) => e.map(([x, z]): V3 => { const [u, v] = frame.uv(x, z); return [u, ground(u, v) + 0.17, v]; }));
    for (let i = 0; i + 1 < verge.length; i++) {
      const [[a, b], [c, d]] = [verge[i], verge[i + 1]], low = ([u, y, v]: V3): V3 => [u, y - 0.2, v];
      k.upPoly('plant', [a, b, d, c], LAWN); if (k.detail === 2) continue;
      k.quad('plant', a, c, low(c), low(a), LAWN, 0.8); k.quad('plant', d, b, low(b), low(d), LAWN, 0.8); k.quad('plant', low(a), low(c), c, a, LAWN, 0.8); k.quad('plant', low(d), low(b), b, d, LAWN, 0.8);
      if (!k.detail) for (let j = 0; j < 70; j++) { const p = hash(j, i), q = hash(i, j, 2), L = (n: 0 | 1 | 2) => (a[n] * (1 - q) + b[n] * q) * (1 - p) + (c[n] * (1 - q) + d[n] * q) * p; k.sprig([L(0), L(1) + 0.02, L(2)], [0, 1, 0], 0.07, LAWN, j); }
    }
    // stepping stones through the gap, dark shrubs beside the right pier
    if (k.detail < 2) for (const [x, z, a] of [[-687.1, 152.5, 10], [-687.3, 151.8, -14], [-687.2, 151.1, 4], [-687.4, 150.4, -6]]) { const [u, v] = frame.uv(x, z), g = ground(u, v); k.sub(u, v, a - DEG, () => k.box('stone', -0.4, 0.4, g - 0.06, g + 0.05, -0.27, 0.27, WALL, 'b')); }
    for (const [x, z, r] of [[-680.9, 148.4, 0.95], [-679.7, 148.1, 0.8], [-680.4, 147.2, 0.85]]) { const [u, v] = frame.uv(x, z); k.bush(u, v, ground(u, v) + r * 0.55, r, SHRUB, 0.85); }
    // floodlight on the strip of lawn
    if (k.detail < 2) { const [u, v] = frame.uv(-686.2, 156.6), g = ground(u, v); k.sub(u, v, 10 - DEG, () => { k.box('metal', -0.03, 0.03, g - 0.05, g + 0.15, -0.03, 0.03, 0x22262a, 'b'); k.box('metal', -0.2, 0.2, g + 0.12, g + 0.36, -0.09, 0.05, 0x22262a, ''); }); }
  };
  ctx.addLamp(-686.2, ctx.heightAt(-686.2, 156.6) + 0.24, 156.52, { intensity: 0.5 });
  for (const s of [-1, 1]) { const [u, v] = at(s * PIER, R - 0.06); k0.sub(u, v, (-s * PIER * 180) / Math.PI, () => solids.box(-0.5, 0.5, -0.5, 0.5, -0.5, 1.65)); }
  for (let i = 0; i < 6; i++) { const p = -END + (END * i) / 3, q = p + END / 3; solids.prism([at(p, R + 0.26), at(q, R + 0.26), at(q, R - 0.16), at(p, R - 0.16)], -0.6, 1.1); }
  hedges.forEach((r, i) => { for (const t of triangulate(r)) solids.prism(t.map((j) => r[j]), -0.8, tops[i] - 0.1, { walkableTop: false }); });
  return buildLevels('oxford-entrance', frame, 9, hallMaterials(ctx), draw, 40, 120);
}

const entrance: Landmark = {
  id: 'oxford-entrance',
  name: 'Campus entrance at Oxford and Center Streets',
  replaces: [],
  clearProps: [{ x: -688, z: 147, r: 6, art: true }],
  views: [
    { name: 'From the crossing at Center Street', pos: [-693.5, 63.4, 160], target: [-688.2, 63.4, 147.5] },
    { name: 'Campus corner of Oxford and Center', pos: [-696.4, 63.3, 165.4], target: [-688.8, 63.8, 147.6] },
  ],
  build,
};
export default entrance;
