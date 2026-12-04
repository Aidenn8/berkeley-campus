/**
 * First Church of Christ, Scientist: Dwight Way at Bowditch Street.
 *
 * Facts (https://en.wikipedia.org/wiki/First_Church_of_Christ,_Scientist_(Berkeley,_California)): Bernard Maybeck, 1910; the Sunday
 * school beside it 1927 (Henry Gutterson with Maybeck); National Historic Landmark. Industrial steel sash, asbestos panels, exposed
 * timber and Gothic tracery of concrete under low tiled gables.
 *
 * Evidence
 * - Plan and every roof height: lidar of 2021 read in the frame of the outline (OpenStreetMap relation 4115471), 0.3 m; colours from the aerial.
 * - Fronts: Wikimedia Commons, "First Church of Christ Scientist" (entrance on Dwight Way) and "First Church of Christ, Scientist
 *   (Berkeley, CA)" (gable with the great window to Bowditch Street, brackets, wistaria).
 * Approximate: the Sunday school's sides, the court, the number of bays of steel windows.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { diamonds } from '../halls/classic';
import { buildLevels, Frame, hallMaterials, HallKit, hash, Solids, type UV, type V3, type WallRef } from '../halls/kit';
import { envelope, layRoof, pE, pN, pS, pW, rect, roofSolids, type Face, type Wing } from '../north/parts';
import { bars, pergola, slab, walls, type Box, type Side } from '../town/parts';
import { hedgeRow } from '../town/houses';

const BASE = 83, F = new Frame(176, 698, (-9.7 * Math.PI) / 180, BASE);
const WALL = 0xaca18c, PANEL = 0xcbc3b1, WOOD = 0x4d3728, FASCIA = 0x5d4236, TILE = 0x97685a, FLAT = 0x96604f, TRIM = 0xc4b9a3, SASH = 0x4a4b48, LEAF = 0x77813f, DOOR = 0x8f6b3e, GREY = 0x6f6759, BOARD = 0x5c5247, POST = 0x6d5243, HEDGE = 0x4e6436, LEAD = 0x9ea19d;

const gU = (b: Box, eave: number, s: number, color?: number): Wing => ({ poly: rect(...b), planes: [pW(b[0], eave, s), pE(b[1], eave, s)], color }); // ridge along v
const gV = (b: Box, eave: number, s: number, color?: number): Wing => ({ poly: rect(...b), planes: [pN(b[2], eave, s), pS(b[3], eave, s)], color });
/** Nave and transept, the taller north arm, the lower gable before each arm, the entrance, the range on Dwight Way, the Sunday school. */
const WINGS: Wing[] = [
  gU([-12.8, -2.1, -12.6, 7.7], 8.95, 0.2), gV([-19, 4.1, -8.95, 1.75], 8.95, 0.2), gU([-12.6, -2.5, -21.5, -12.4], 10, 0.2),
  gV([-23.1, -18.6, -8.6, 0.6], 7.15, 0.25), gU([-12.6, -3.4, 7.4, 11.7], 7.1, 0.25), gV([3, 8.2, -8.4, 0.4], 7.1, 0.25),
  gU([-11.5, -3.9, 13.4, 24.2], 5.9, 0.25),
  { poly: rect(-4.4, 20.4, 14.4, 21.7), planes: [pN(14.4, 4.4, 0.35), pS(21.7, 4.05, 0.45)], color: 0xae7a66 },
  gU([16.9, 31.8, -14.2, 12.6], 9.48, 0.285, 0xb07f6b), gU([18.8, 29.6, -21.6, -14], 8.5, 0.16, 0xb07f6b),
];
/** The lower step of the gables: lean-to roofs along both sides of each arm, and the walls under them. */
const TIERS: Wing[] = [
  { poly: rect(-19, -12, 0.9, 4.5), planes: [pS(4.5, 6.4, 0.24)] }, { poly: rect(-18.9, -12, -11.8, -8), planes: [pN(-11.8, 6.35, 0.28)] },
  { poly: rect(-15.3, -11.8, 3.6, 7.8), planes: [pW(-15.3, 6.4, 0.26)] }, { poly: rect(-15.3, -11.8, -15.2, -10.6), planes: [pW(-15.3, 6.4, 0.2)] }, { poly: rect(-3.2, 0.9, 3.4, 7.8), planes: [pE(0.9, 6.35, 0.22)] },
  { poly: rect(-3, 4, 0.9, 4.5), planes: [pS(4.5, 6.35, 0.22)] }, { poly: rect(-3, 4, -11.8, -8), planes: [pN(-11.8, 6.35, 0.25)] }, { poly: rect(-3.4, 0.9, -19.5, -9), planes: [pE(0.9, 6.35, 0.22)] },
];
const UNDER: [Box, Side[]][] = [
  [[-18.4, -12.4, 0.2, 3.9], ['W', 'S']], [[-18.3, -12.4, -11.2, -7.6], ['W', 'N']], [[-14.7, -11.8, 3.6, 7.2], ['W', 'S']], [[-14.7, -11.8, -14.6, -10.8], ['W', 'N']], [[-3.2, 0.3, 4, 7.2], ['E', 'S']],
  [[-2.8, 3.4, 0.2, 3.9], ['E', 'S']], [[-2.8, 3.4, -11.2, -7.6], ['E', 'N']], [[-3.2, 0.3, -18.9, -9.4], ['E', 'N']],
];
/** Flat roofs: beside the Sunday school, and the rooms at the street. */
const MID: Box[] = [[14.5, 17.8, -12, 12]], YM = 6.6;
const LOW: Box[] = [[-21, 8.6, -0.6, 14.4], [-20.8, -12.4, -22.2, -7.4], [-3.4, 18.8, -22.2, -12.6], [-0.5, 4.6, -12.7, -8.2]], YL = 4.15;
/** Hollow piers at the corners of the crossing, up through the roofs. */
const PIERS: Box[] = [[-15.2, -13, 2.2, 5.6], [-3, -1, 2.2, 5.2], [-15.2, -13, -11.8, -9.8], [-3, 0.8, -11.8, -9.8]];

/** Window of steel sash between concrete posts. */
const steel = (f: Face, s0: number, s1: number, n: number, y0: number, y1: number): void => {
  const d = (s1 - s0) / n;
  for (let i = 0; i < n; i++) { const a = s0 + i * d + 0.22, b = s0 + (i + 1) * d - 0.22; f.open({ s0: a, s1: b, y0, y1, panes: [Math.round((b - a) / 0.42), Math.round((y1 - y0) / 0.46)], depth: 0.2 }); }
};

/** Bars of concrete in a window with its top at T: a heart between two small lights, lancets under it; `q` scales it. */
function tracery(k: HallKit, w: WallRef, c: number, T: number, sill: number, half: number, q: number): void {
  for (const e of [-1, 1]) {
    const bar = (l: UV[], h = 0.065) => bars(k, w, l.map(([s, y]): UV => [c + e * s * q, y < 0 ? T + y * q : y]), h * q, -0.22, -0.03, TRIM);
    bar(k.detail ? [[0, -0.15], [0.45, -0.02], [0.79, -0.42], [0.42, -1.04], [0, -1.75]] : [[0, -0.16], [0.2, -0.03], [0.46, -0.01], [0.68, -0.14], [0.79, -0.42], [0.73, -0.7], [0.42, -1.04], [0.22, -1.38], [0, -1.75]]);
    bar([[0.22, sill], [0.24, -1.62], [0.48, -1.33], [0.68, -1.62], [0.7, sill]]);
    if (!k.detail) { bar([[0.94, -0.18], [0.96, -0.42], [0.82, -0.8], [0.6, -1.12], [0.48, -1.33]], 0.05); bar([[0.96, -0.42], [1.13, -0.76], [1.08, -1.02], [0.84, -1.36], [0.69, -1.62]], 0.05); bar([[1.13, -0.76], [1.34, -0.98], [half / q, -1.02]], 0.05); }
  }
}
/**
 * The great window: leaded diamonds under a wide low arch in a panel of concrete with a pointed hood; posts
 * with a panel beside it, a plain wall below. Measured on the photograph against the width of the gable.
 */
function great(f: Face, len: number, sill: number, spring: number, half: number): void {
  const { k } = f, c = len / 2, T = spring + 1, far = k.detail === 2, n = k.detail ? 6 : 16;
  f.open({ s0: c - half, s1: c + half, y0: sill, y1: T, depth: 0.32 });
  f.then((w) => {
    const [dx, dz] = w.dir, P = (s: number, y: number, o: number): V3 => [w.p0[0] + dx * (c + s) - dz * o, y, w.p0[1] + dz * (c + s) + dx * o], edge = half + 0.4, hood = (s: number) => T + 0.6 - Math.abs(s) * 0.29;
    const A = Array.from({ length: n + 1 }, (_, i): UV => { const t = Math.PI * (1 - i / n); return [half * Math.cos(t), spring + Math.sin(t)]; });
    for (let i = 0; i < n; i++) { const [p, q] = [A[i], A[i + 1]]; k.quad('stone', P(p[0], p[1], 0.06), P(q[0], q[1], 0.06), P(q[0], hood(q[0]), 0.06), P(p[0], hood(p[0]), 0.06), TRIM); if (!far) k.quad('stone', P(p[0], p[1], 0.06), P(p[0], p[1], -0.3), P(q[0], q[1], -0.3), P(q[0], q[1], 0.06), TRIM, 0.7); }
    for (const e of [-1, 1]) k.quad('stone', P(e > 0 ? half : -edge, sill, 0.06), P(e > 0 ? edge : -half, sill, 0.06), P(e > 0 ? edge : -half, hood(e > 0 ? edge : half), 0.06), P(e > 0 ? half : -edge, hood(e > 0 ? half : edge), 0.06), TRIM);
    k.wbox('stone', w, 0, len, -1, sill - 0.02, 0, 0.16, WALL, 'b');
    if (far) return;
    bars(k, w, [[c - edge, hood(edge)], [c, hood(0)], [c + edge, hood(edge)]], 0.08, 0.04, 0.24, TRIM);
    tracery(k, w, c, T, sill, half, 1);
    for (const e of [-1, 1]) {
      const a = c + e * (edge + 0.34); k.wbox('stone', w, a - 0.3, a + 0.3, sill - 0.3, spring + 0.85, 0, 0.3, POST, 'b'); if (!k.detail) k.wbox('stone', w, a - 0.17, a + 0.17, spring - 0.6, spring + 0.6, 0.3, 0.33, GREY, 'k');
    }
    if (!k.detail) diamonds(k, w, c - half, c + half, sill, T, -0.26, 0.27, 0.011, LEAD);
  });
}
/** Big brackets of timber under a verge: a beam out of the wall, across its end a block cut back in curves to both sides, and the verge board on them. */
function brackets(k: HallKit, w: WallRef, c: number, n: number, pitch: number, apex: number, slope: number, out: number): void {
  if (k.detail === 2) return;
  const [dx, dz] = w.dir, P = (s: number, y: number, o: number): V3 => [w.p0[0] + dx * s - dz * o, y, w.p0[1] + dz * s + dx * o];
  const row: UV[] = k.detail ? [[0.5, 0], [0.4, 0.3], [0.17, 0.5]] : [[0.5, 0], [0.5, 0.12], [0.36, 0.25], [0.33, 0.35], [0.19, 0.44], [0.17, 0.56]];
  bars(k, w, [[c - 4.3, apex - 4.3 * slope - 0.06], [c, apex - 0.06], [c + 4.3, apex - 4.3 * slope - 0.06]], 0.13, out - 0.12, out + 0.02, GREY);
  for (let i = 0; i < n; i++) {
    const d = (i - (n - 1) / 2) * pitch, y = apex - Math.abs(d) * slope - 0.19, tilt = d ? -Math.sign(d) * slope : 0, o0 = out - 0.34, X = (r: UV, e: number, o: number) => P(c + d + e * r[0], y - r[1] + e * r[0] * tilt, o);
    for (let j = 0; j + 1 < row.length; j++) {
      const [a, b] = [row[j], row[j + 1]];
      k.quad('stone', X(b, -1, out), X(b, 1, out), X(a, 1, out), X(a, -1, out), GREY, 1.05); k.quad('stone', X(b, 1, out), X(b, 1, o0), X(a, 1, o0), X(a, 1, out), GREY, 0.8); k.quad('stone', X(b, -1, o0), X(b, -1, out), X(a, -1, out), X(a, -1, o0), GREY, 0.8);
    }
    k.wbox('stone', w, c + d - 0.17, c + d + 0.17, y - 0.62, y - 0.3, 0, out - 0.04, GREY, 'k'); if (!k.detail) k.wbox('stone', w, c + d - 0.17, c + d + 0.17, y - 0.95, y - 0.62, 0, out * 0.5, GREY, 'k');
  }
}

/**
 * Wistaria over an edge: a thick mass along the line from a to b, `out` metres deep to the right of it, that hangs down in front to a ragged hem, with leaves
 * drooping from it. `top` and `hem` are heights along the line.
 */
function wistaria(k: HallKit, a: UV, b: UV, out: number, top: (s: number) => number, hem: (s: number) => number, color = LEAF): void {
  const near = k.detail === 0, L = Math.hypot(b[0] - a[0], b[1] - a[1]), d: UV = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = Math.max(1, Math.round(L / (near ? 0.46 : k.detail === 1 ? 0.9 : 2.4)));
  const fall = top(L / 2) - hem(L / 2), m = near ? Math.max(2, Math.round(fall / 0.42)) : k.detail === 1 ? Math.max(1, Math.round(fall / 1.1)) : 1;
  const S: UV[] = [[0, 0.12], ...(near ? [[0.4, 0] as UV] : []), [near ? 0.8 : 0.7, 0.02]]; for (let j = 0; j <= m; j++) S.push([1 - (0.2 * j) / m, 0.1 + (0.9 * j) / m]);
  const P = (i: number, j: number): V3 => {
    const s = (L * i) / n, t = top(s), q = hem(s), last = j === S.length - 1, h = k.detail === 2 ? 0.5 : hash(i, j, a[0]), e = k.detail === 2 ? 0.5 : hash(j, i, b[1]);
    const o = out * S[j][0] + (j ? (h - 0.5) * 0.46 : 0), y = t - (t - q) * S[j][1] + (e - 0.5) * (last ? 0.7 : 0.24), x = s + (near ? (hash(i, j, 3) - 0.5) * 0.24 : 0);
    return [a[0] + d[0] * x - d[1] * o, y, a[1] + d[1] * x + d[0] * o];
  };
  for (let i = 0; i < n; i++) for (let j = 0; j + 1 < S.length; j++) {
    if (near && j + 2 === S.length && hash(i, 4, j) < 0.25) continue;
    const q: V3[] = [P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j)];
    k.quad('plant', q[0], q[1], q[2], q[3], color, (near ? 0.5 + 0.34 * hash(i, j, 7) : 0.78 + 0.16 * hash(i, j, 7)) - (j / S.length) * 0.08);
    if (near) for (let t = 0; t < (j > 1 ? 3 : 1); t++) {
      const x = hash(i, j, t), y = hash(j, t, i), g = 0.16 + 0.1 * hash(t, i, j), z = (hash(t, j, i) - 0.5) * 0.3, M = (u: 0 | 1 | 2) => (q[0][u] * (1 - x) + q[1][u] * x) * (1 - y) + (q[3][u] * (1 - x) + q[2][u] * x) * y, o = [M(0), M(1), M(2)];
      const V = (s: number, h: number, e: number): V3 => [o[0] + d[0] * s - d[1] * e, o[1] + h, o[2] + d[1] * s + d[0] * e];
      k.quad('plant', V(z, -g * 2, 0.16), V(g * 0.75 + z * 0.4, -g * 0.8, 0.12), V(0, g * 0.5, 0.06), V(-g * 0.75 + z * 0.4, -g * 0.8, 0.12), color, 0.85 + 0.45 * hash(i * 3 + t, j, 11));
    }
  }
}

function church(k: HallKit): void {
  const near = k.detail === 0, far = k.detail === 2, face = { frame: SASH, blinds: 0, depth: 0.2 };
  layRoof(k, WINGS, envelope(WINGS), { color: TILE, lay: 'shingle', pitch: 0.4, fascia: 0.26, fasciaColor: FASCIA, soffitColor: WOOD });
  // nave, transept, north arm
  walls(k, [-12.1, -2.9, -12, 6.6], WINGS, { y0: 3, color: PANEL, face, skip: 'N' });
  walls(k, [-17.8, 3, -8.2, 1], WINGS, { y0: 3, color: PANEL, face });
  walls(k, [-11.9, -3.2, -20.9, -12], WINGS, { y0: -1, color: PANEL, face, skip: 'S', on: { N: (f, l) => { if (!far) steel(f, 1, l - 1, 3, 5, 8.6); } } });
  // lower gables with the great windows, to Bowditch Street, Dwight Way and the court
  for (const [b, s, skip] of [[[-21.6, -18.4, -7.5, -0.5], 'W', 'E'], [[-11.5, -4.5, 7, 10.4], 'S', 'N'], [[2.4, 7, -7.4, -0.6], 'E', 'W']] as [Box, 'W' | 'S' | 'E', string][])
    walls(k, b, WINGS, { y0: -1, color: BOARD, face, skip, on: { [s]: (f: Face, l: number) => { great(f, l, 3.3, 5.6, 1.55); f.then((w) => brackets(k, w, l / 2, 5, 1.3, 8.1, 0.25, 1.35)); } } });
  // steps of flat roofs round them
  TIERS.forEach((t, i) => { const side = (f: Face, l: number) => steel(f, 0.3, l - 0.3, Math.max(1, Math.round(l / 2.6)), 4.75, 5.95); layRoof(k, [t], envelope([t]), { color: TILE, lay: 'shingle', pitch: 0.4, fascia: 0.24, fasciaColor: FASCIA, soffitColor: WOOD }); const [b, on] = UNDER[i]; walls(k, b, [t], { y0: 3, color: PANEL, face, skip: (['S', 'E', 'N', 'W'] as Side[]).filter((q) => !on.includes(q)).join(''), on: far ? {} : Object.fromEntries(on.map((q) => [q, side])) }); });
  for (const b of MID) { walls(k, b, [], { y0: 3, y1: YM - 0.22, color: PANEL, face, on: far ? {} : { W: (f, l) => steel(f, 0.4, l - 0.4, Math.max(1, Math.round(l / 2.6)), 4.75, 6.1), S: (f, l) => steel(f, 0.4, l - 0.4, Math.max(1, Math.round(l / 2.6)), 4.75, 6.1) } }); slab(k, b, YM, 0.7, 0.22, FLAT, FASCIA); }
  for (const b of LOW) {
    const open = (f: Face, l: number) => steel(f, 0.3, l - 0.3, Math.max(1, Math.round(l / 3)), 0.75, 3.45);
    walls(k, b, [], { y0: -1.4, y1: YL - 0.22, color: WALL, face: { ...face, shade: 0.86 }, on: { W: open, N: open, S: open, E: open } }); slab(k, b, YL, 0.6, 0.22, FLAT, FASCIA);
    if (near) for (const s of ['W', 'S'] as const) { const L = s === 'W' ? b[3] - b[2] : b[1] - b[0], n = Math.max(1, Math.round(L / 3)), w: WallRef = s === 'W' ? { p0: [b[0], b[2]], dir: [0, 1] } : { p0: [b[0], b[3]], dir: [1, 0] }; for (let i = 0; i <= n; i++) { const c = Math.min(L - 0.2, Math.max(0.2, (i * L) / n)); k.wbox('stone', w, c - 0.2, c + 0.2, -1, YL - 0.25, 0, 0.14, TRIM, 'b'); } }
  }
  for (const b of PIERS) { k.box('stone', b[0], b[1], 4, 9.45, b[2], b[3], WALL, 'tb'); slab(k, b, 9.6, 0.25, 0.16, FLAT, WOOD); }
  entrance(k);
  // range on Dwight Way
  walls(k, [-3.6, 19.6, 15.2, 20.8], WINGS, { y0: -1, color: WALL, face: { ...face, ground: (s) => 0.5 + s * 0.03 }, skip: 'W', on: { S: (f, l) => steel(f, 0.6, l - 0.4, 7, 1.15, 3.55), N: (f, l) => steel(f, 0.6, l - 0.6, 6, 1.6, 3.6) } });
  // Sunday school
  walls(k, [18, 30.7, -13, 11.4], WINGS, { y0: -1, color: PANEL, face, on: { W: (f, l) => steel(f, 1, l - 1, 7, 7, 9), E: (f, l) => { steel(f, 1, l - 1, 7, 2.4, 4.6); steel(f, 1, l - 1, 7, 6, 8.6); }, S: (f, l) => great(f, l, 5, 7.4, 1.6) } });
  walls(k, [19.8, 28.6, -20.6, -13.6], WINGS, { y0: -1, color: PANEL, face, skip: 'S', on: { N: (f, l) => steel(f, 1, l - 1, 3, 3, 6.5) } });
  // pergolas on Dwight Way, wistaria on them, over the eaves on Bowditch Street and, on two tall frames, up both sides of the great window
  pergola(k, [-21.6, -11.6, 15, 21.4], -0.5, 3.9, { post: TRIM, wood: GREY, leaf: 0, pitch: 3 }); pergola(k, [-3.2, 13, 21.7, 24.4], 0, 5.1, { post: TRIM, wood: GREY, leaf: 0, pitch: 4 });
  const wave = (y: number, d: number, q: number) => (s: number) => y + d * Math.sin(s * 1.7 + q);
  wistaria(k, [-21, -22], [-21, -8.4], 1, wave(4.35, 0.12, 0), wave(2.6, 0.35, 1)); wistaria(k, [-21, 0.4], [-21, 13.4], 1, wave(4.35, 0.12, 2), wave(2.5, 0.35, 0));
  for (const [v0, v1, e] of [[-8.9, -4.7, 1], [-3.2, 1, -1]]) {
    const L = v1 - v0, t = (s: number) => (e > 0 ? s : L - s) / L; // 1 at the window
    wistaria(k, [-22.2, v0], [-22.2, v1], 1.7, (s) => 5.15 - 1.5 * Math.max(0, t(s) - 0.62) / 0.38 + 0.12 * Math.sin(s * 3), (s) => (e > 0 ? 1.7 : 0.5) + 0.5 * Math.sin(s * 2.3));
    if (!far) for (const v of [v0 + 0.8, v1 - 0.9]) { k.column('stone', -23.2, v, -0.7, 4.6, 0.13, 0.09, GREY, near ? 6 : 4); if (near) k.box('stone', -23.9, -22.2, 4.5, 4.64, v - 0.06, v + 0.06, GREY, ''); }
  }
  wistaria(k, [-11, 18.4], [-22, 18.4], 1.4, wave(4.5, 0.15, 0), wave(4.1, 0.1, 1)); wistaria(k, [-22, 18.4], [-11, 18.4], 3.6, wave(4.55, 0.15, 0), wave(3.1, 0.3, 1));
  wistaria(k, [-3.4, 22.6], [13.2, 22.6], 2.2, wave(5.5, 0.14, 0), wave(4.2, 0.35, 2)); wistaria(k, [13.2, 22.6], [-3.4, 22.6], 1, wave(5.45, 0.14, 1), wave(5, 0.1, 2));
  // hedge and shrubs along Bowditch Street
  const dirt = (_: number, v: number) => (v > 0 ? -0.4 : -0.5); hedgeRow(k, [-22.6, -20], [-22.6, -9.4], 0.9, 1.4, dirt, HEDGE); hedgeRow(k, [-22.5, 1.6], [-22.5, 12], 0.9, 1.2, dirt, HEDGE);
}

/** The porch on Dwight Way: posts under the gable, doors of pale wood deep inside, a window with tracery over them. */
function entrance(k: HallKit): void {
  const near = k.detail === 0, far = k.detail === 2, back: WallRef = { p0: [-10, 17.4], dir: [1, 0] }, c = 2.3;
  walls(k, [-10.6, -4.8, 14, 17.4], WINGS, { y0: -0.4, color: WALL, skip: 'NS', face: { depth: 0.2 } });
  k.wall(back, 5.2, -0.4, 5.6, [{ s0: c - 1.25, s1: c + 1.25, y0: 0.45, y1: 3.2, fill: 'door', doorColor: DOOR, depth: 0.3 }, { s0: c - 1.3, s1: c + 1.3, y0: 3.75, y1: 5.3, depth: 0.25, lit: true }], { color: 0x8f8268, depth: 0.3 });
  if (!far) {
    bars(k, back, [[c, 0.5], [c, 3.2]], 0.02, -0.28, -0.26, WOOD); bars(k, back, [[c - 1.5, 3.45], [c, 3.75], [c + 1.5, 3.45]], 0.14, 0, 0.4, WOOD);
    tracery(k, back, c, 5.3, 3.75, 1.3, 0.82); bars(k, back, [[c - 1.5, 5.3], [c, 5.68], [c + 1.5, 5.3]], 0.16, 0, 0.2, TRIM);
    if (near) diamonds(k, back, c - 1.3, c + 1.3, 3.75, 5.3, -0.26, 0.25, 0.01, LEAD);
    k.alwaysLit = true; k.box('glass', -7.95, -7.45, 3.35, 3.95, 20.9, 21.4, 0xffffff, 'tb'); k.alwaysLit = false; k.box('stone', -7.72, -7.68, 3.95, 6.6, 21.13, 21.17, WOOD, 'tb');
  }
  for (const u of [-10.4, -5]) { k.box('stone', u - 0.42, u + 0.42, -0.4, 4, 17.4, 23, WALL, 'tb'); for (const v of [18.4, 20.4, 22.4]) if (!far) { k.box('stone', u - 0.16, u + 0.16, 4, 5.9, v - 0.16, v + 0.16, WOOD, 'tb'); k.box('stone', u - 0.5, u + 0.5, 5.55, 5.8, v - 0.12, v + 0.12, WOOD, ''); } }
  if (near) for (const v of [19, 21, 23]) for (const e of [-1, 1]) k.upPoly('stone', [[-7.7, 6.42, v - 0.12], [-7.7, 6.42, v + 0.12], [-7.7 + e * 3.6, 5.5, v + 0.12], [-7.7 + e * 3.6, 5.5, v - 0.12]], WOOD);
  if (!far) for (const u of [-3.1, -1.3]) { k.column('stone', u, 23.2, 0.2, 4.2, 0.3, 0.27, TRIM, near ? 10 : 6); k.box('stone', u - 0.42, u + 0.42, 4.2, 4.75, 22.78, 23.62, TRIM, ''); }
  wistaria(k, [-5.3, 23.1], [-3.6, 23.1], 0.45, (q) => 4.4 - 0.35 * q, () => -0.1, 0x5f7a3c); wistaria(k, [-4.5, 23.4], [-4.5, 21], 0.6, () => 4.2, () => 0, 0x5f7a3c); // ivy on the pier beside the way in
}

const at = (u: number, h: number, v: number): V3 => { const [x, z] = F.xz(u, v); return [x, BASE + h, z]; };
function build(ctx: LandmarkCtx) {
  const k0 = new HallKit(F, 0), s = new Solids(ctx, k0), walk = new HallKit(F, 0);
  roofSolids(s, walk, WINGS.slice(0, 6), envelope(WINGS.slice(0, 6)), -1.4, 1);
  roofSolids(s, walk, WINGS.slice(7), envelope(WINGS.slice(7)), -1.4, 0.8);
  roofSolids(s, walk, TIERS, envelope(TIERS), 3, 0.6);
  for (const b of MID) s.box(...b, 3, YM); for (const b of LOW) s.box(...b, -1.4, YL); for (const b of PIERS) s.box(...b, 4, 9.6);
  s.box(-10.6, -4.8, 14, 17.4, -0.4, 6); for (const u of [-10.4, -5]) s.box(u - 0.42, u + 0.42, 17.4, 23, -0.4, 5.6);
  s.walk(walk, 'first church roofs');
  for (const [b, y0, y, pitch] of [[[-21.6, -11.6, 15, 21.4], -0.5, 3.9, 3], [[-3.2, 13, 21.7, 24.4], 0, 5.1, 4]] as [Box, number, number, number][]) pergola(k0, b, y0, y, { post: 0, wood: 0, leaf: 0, pitch, solids: s });
  for (const [v0, v1] of [[-20, -9.4], [1.6, 12]]) s.box(-23.05, -22.1, v0, v1, -0.8, 0.8);
  const [x, , z] = at(-7.7, 0, 21); ctx.addLamp(x, BASE + 3.6, z, { intensity: 0.9 });
  return buildLevels('first-church-scientist', F, 36, hallMaterials(ctx), church, 70, 200);
}

const church1910: Landmark = {
  id: 'first-church-scientist',
  name: 'First Church of Christ, Scientist',
  replaces: ['r4115471'],
  // The lidar took the pergolas, the porch and corners of the roofs for trees.
  clearTrees: [...[-11.7, -8.4, -5, -1.1, 1.6, 4.3, 6.9, 9, 11.5].map((u) => [u, 23.6]), [-16.8, 15.4], [-10.5, -22.4], [-15.7, -22.1], [15.4, -11.2]].map(([u, v]) => { const [x, z] = F.xz(u, v); return { x, z, r: 1.9 }; }),
  views: [
    { name: 'Entrance on Dwight Way', pos: at(-7, 1.8, 41), target: at(-6, 3.6, 18) },
    { name: 'Gable on Bowditch Street', pos: at(-43, 1, 1), target: at(-20, 4.6, -2.4) },
    { name: 'Roofs from the south-west', pos: at(-42, 30, 46), target: at(-2, 3, -2) },
  ],
  build,
};
export default church1910;
