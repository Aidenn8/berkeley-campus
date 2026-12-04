/**
 * The seats and the upper bowl, round the middle of the orchestra: angle `a` in degrees from the axis (positive towards the south-east),
 * `r` in metres. Heights over the sea.
 *
 * - Concrete seats, walk and terraces below: lidar of 2021 (see index.ts).
 * - Upper bowl as rebuilt by April 2024 (UC Berkeley Capital Strategies; its two aerials and the site photographs of 21 May 2024): nine
 *   white kerbs with turf between them in place of the open slope, a concrete wall with a black rail round the top, behind it a concrete
 *   walk, beds and a plaza; walks down both ends; a flight of steps with a mast at the foot of the lawn and one down through the wall, both
 *   on the second aisle of each side; metal stands beyond both ends. Radii and angles were read from the aerials with a camera fitted to
 *   the aisles and the ends of the seats (errors about 1 m). Heights are the old slope's, its foot and its top.
 */
import type { LandmarkCtx } from '../types';
import { bar } from '../halls/ionic';
import { HallKit, hash, Solids, type UV, type V3 } from '../halls/kit';
import { W2 } from './stage';

const C = { tread: 0xaca495, bench: 0x8d8679, riser: 0x7f786d, aisle: 0xbab3a6, orchestra: 0x9f998d, shade: 0x988f7e, chair: 0xbeb7a9, back: 0x6b6154, turf: 0x3e6829, turf2: 0x46722e, kerb: 0xdedbd2, walk: 0xcfc9bb, rail: 0x24272a, soil: 0x5c4b38, metal: 0xa7afb6, deck: 0x8496a8 };

const ORCH_R = 8.6;
const LOWER = { r0: ORCH_R, r1: 22.2, n: 6, y1: 122.9 }, MAIN = { r0: 23, r1: 39, n: 19, y0: 124.3, y1: 132.35 }, WALK = { r0: 39, r1: 43.8, y: 132.8 };
const A_MAX = 96, AISLES = Array.from({ length: 11 }, (_, i) => -80 + 16 * i), HALF = 1.15;
/** Lawn: first kerb, its height, spacing, rise to the next one, width of a kerb; the wall at its top. */
export const LAWN = { r: 43.8, y: 133.15, n: 9, dr: 1.81, dy: 0.66, kerb: 0.36, wall: 60.1 };
export const PLAZA_Y = 139.42;
/** Where each kerb ends, and where the lawn does (the last one: the ends of the wall), in degrees to both sides. */
const KERB = [48.5, 47.8, 46.2, 43, 37.3, 33, 29.7, 26.6, 23.9], EDGE = [60, 58, 53.5, 49, 43.5, 38, 33.5, 30, 27, 24.5];
const WALL_T = 0.32, BAND = 65, PATH = 3, FLIGHTS = [-16, 16], STEP_W = 0.9, FOOT = 4.4;
const rad = Math.PI / 180, ringR = (i: number) => (i === LAWN.n ? LAWN.wall : LAWN.r + i * LAWN.dr), kerbEnd = (i: number) => (i === LAWN.n ? EDGE[i] : KERB[i]);

export const polar = (a: number, r: number): UV => [Math.sin(a * rad) * r, -Math.cos(a * rad) * r];

interface Row { r0: number; r1: number; y: number; kind: 'lower' | 'main' | 'walk' }
const rows = (yo: number): Row[] => [
  ...Array.from({ length: LOWER.n }, (_, k): Row => ({ r0: LOWER.r0 + ((LOWER.r1 - LOWER.r0) * k) / LOWER.n, r1: LOWER.r0 + ((LOWER.r1 - LOWER.r0) * (k + 1)) / LOWER.n, y: yo + ((LOWER.y1 - yo) * (k + 1)) / LOWER.n, kind: 'lower' })),
  { r0: LOWER.r1, r1: MAIN.r0, y: LOWER.y1, kind: 'lower' },
  ...Array.from({ length: MAIN.n }, (_, k): Row => ({ r0: MAIN.r0 + ((MAIN.r1 - MAIN.r0) * k) / MAIN.n, r1: MAIN.r0 + ((MAIN.r1 - MAIN.r0) * (k + 1)) / MAIN.n, y: MAIN.y0 + ((MAIN.y1 - MAIN.y0) * k) / (MAIN.n - 1), kind: 'main' })),
  { r0: WALK.r0, r1: WALK.r1, y: WALK.y, kind: 'walk' },
];

export class Bowl {
  readonly ground: (a: number, r: number) => number;
  readonly R: Row[];
  readonly A: number[];
  readonly Y: number[][];
  readonly yo: number;
  constructor(ctx: Pick<LandmarkCtx, 'heightAt'>) {
    this.ground = (a, r) => ctx.heightAt(...W2(Math.sin(a * rad) * r, Math.cos(a * rad) * r));
    this.yo = ctx.heightAt(...W2(0, 0)) + 0.02;
    this.R = rows(this.yo);
    const gap = 16 - 2 * HALF;
    this.A = [-A_MAX, -A_MAX + 6, ...AISLES.flatMap((a) => [a - HALF, a + HALF, a + HALF + gap / 3, a + HALF + (2 * gap) / 3]).filter((a) => a < 90), 90, A_MAX];
    // Rows keep clear of the ground model, and never go down.
    this.Y = this.A.map((a) => { let prev = -9; return this.R.map((w) => (prev = Math.max(w.y, prev + 0.05, ...(w.kind === 'walk' ? [0.05, 0.4, 0.65] : [0.08, 0.5, 0.92]).map((f) => this.ground(a, w.r0 + (w.r1 - w.r0) * f) + 0.12)))); });
  }
  /** Height of kerb i of the lawn at an angle: the design, or just over the ground in a bake that still has the old slope there. */
  kerb(i: number, a: number): number {
    const r = LAWN.r + i * LAWN.dr, y = LAWN.y + i * LAWN.dy;
    return Math.max(y, Math.min(PLAZA_Y - 0.3, Math.max(this.ground(a, r), this.ground(a, r + 0.9) - 0.35) + 0.12, y + 1.8));
  }
  /** Height of the lawn's edge at ring i on side s: the ground outside it. */
  edge(i: number, s: number): number { const r = ringR(i); return this.ground(s * (EDGE[i] + 0.9 / (r * rad)), r) + 0.08; }
  /** Height of the turf just under ring i. */
  under(i: number, a: number): number { return i === LAWN.n ? this.kerb(LAWN.n - 1, a) + 0.4 : this.kerb(i, a) - 0.13; }
}

const isAisle = (a0: number, a1: number) => AISLES.some((a) => Math.abs((a0 + a1) / 2 - a) < HALF * 0.9);
/** Half-angles of the steps at the foot of the lawn and of those through the wall. */
const F0 = 2.1, F1 = STEP_W / (LAWN.wall * rad);
const lawnAngles = [...new Set([...Array.from({ length: 25 }, (_, i) => -49.2 + 4.1 * i), ...FLIGHTS.flatMap((a) => [a - F0, a + F0, a - F1, a + F1]), -EDGE[9], EDGE[9]].map((a) => Math.round(a * 1000) / 1000))].sort((p, q) => p - q);
const inFoot = (a0: number, a1: number) => FLIGHTS.some((p) => Math.abs((a0 + a1) / 2 - p) < F0 * 0.98);
const inSteps = (a0: number, a1: number) => FLIGHTS.some((p) => Math.abs((a0 + a1) / 2 - p) < F1 * 0.9);
const clamp = (a: number, e: number) => Math.max(-e, Math.min(e, a));

export function drawBowl(k: HallKit, b: Bowl): void {
  const B = k.frame.base, P = (a: number, r: number, y: number): V3 => { const [u, v] = polar(a, r); return [u, y - B, v]; }, near = k.detail === 0, T = b.ground;
  const up = (a0: number, a1: number, r0: number, r1: number, y00: number, y10: number, y01: number, y11: number, c: number, shade = 1) => k.upPoly('stone', [P(a0, r0, y00), P(a1, r0, y10), P(a1, r1, y11), P(a0, r1, y01)], c, shade);
  /** An upright face on a circle that looks towards the middle (or away from it), a0 < a1. */
  const face = (a0: number, a1: number, r: number, lo0: number, lo1: number, hi0: number, hi1: number, c: number, out = false) => out
    ? k.quad('stone', P(a1, r, lo1), P(a0, r, lo0), P(a0, r, hi0), P(a1, r, hi1), c) : k.quad('stone', P(a0, r, lo0), P(a1, r, lo1), P(a1, r, hi1), P(a0, r, hi0), c);
  const rail = (a0: number, a1: number, r: number, y0: number, y1: number, h: number, bars: number[]) => {
    bar(k, P(a0, r, y0 + h), P(a1, r, y1 + h), 0.028, C.rail, 'metal', 3);
    if (!near) return;
    for (const d of bars) bar(k, P(a0, r, y0 + d), P(a1, r, y1 + d), 0.013, C.rail, 'metal', 3);
    bar(k, P(a0, r, y0), P(a0, r, y0 + h), 0.026, C.rail, 'metal', 4);
  };

  // ---------- concrete rows ----------
  const A = near ? b.A : b.A.filter((a, i) => i === 0 || i === b.A.length - 1 || AISLES.some((x) => Math.abs(Math.abs(a - x) - HALF) < 0.01)), Yi = A.map((a) => b.Y[b.A.indexOf(a)]);
  const step = near ? 1 : k.detail === 1 ? 3 : 7, n = b.R.length;
  for (let i = 0; i + 1 < A.length; i++) {
    const a0 = A[i], a1 = A[i + 1], aisle = isAisle(a0, a1), Y0 = Yi[i], Y1 = Yi[i + 1];
    for (let q = 0; q < n; q++) {
      const w = b.R[q];
      if (w.kind === 'main' && step > 1) { // several rows as one slope
        const first = n - 1 - MAIN.n, e = Math.min(q + step, n - 1), last = b.R[e - 1];
        if (q === first) face(a0, a1, w.r0, Y0[q - 1], Y1[q - 1], Y0[q], Y1[q], C.riser);
        up(a0, a1, w.r0, last.r1, Y0[q], Y1[q], Y0[e], Y1[e], aisle ? C.aisle : C.tread, aisle ? 1 : 0.88);
        q = e - 1;
        continue;
      }
      const c = w.kind === 'walk' || aisle ? C.aisle : C.tread, half = w.r0 + (w.r1 - w.r0) * 0.5;
      if (w.kind === 'main' && !aisle && near) { up(a0, a1, w.r0, half, Y0[q], Y1[q], Y0[q], Y1[q], c); up(a0, a1, half, w.r1, Y0[q], Y1[q], Y0[q], Y1[q], C.bench); } else up(a0, a1, w.r0, w.r1, Y0[q], Y1[q], Y0[q], Y1[q], c);
      if (step > 1 && w.kind === 'walk') continue;
      face(a0, a1, w.r0, q ? Y0[q - 1] : b.yo - 0.1, q ? Y1[q - 1] : b.yo - 0.1, Y0[q], Y1[q], C.riser);
    }
    // The walk's outer edge, where the ground beyond is lower.
    const g0 = T(a0, WALK.r1 + 0.6) - 0.3, g1 = T(a1, WALK.r1 + 0.6) - 0.3;
    if (Math.abs(a0 + a1) / 2 > 56 && Math.min(g0, g1) < WALK.y - 0.5) face(a0, a1, WALK.r1, g0, g1, Y0[n - 1], Y1[n - 1], C.shade, true);
    // A low wall behind the last row, open at the aisles.
    if (!aisle && k.detail < 2 && Math.abs(a0 + a1) / 2 < 90) {
      const t0 = Y0[n - 1] + 0.85, t1 = Y1[n - 1] + 0.85;
      face(a0, a1, WALK.r0 - 0.1, Y0[n - 2], Y1[n - 2], t0, t1, C.back); face(a0, a1, WALK.r0 + 0.1, Y0[n - 1], Y1[n - 1], t0, t1, C.back, true); up(a0, a1, WALK.r0 - 0.1, WALK.r0 + 0.1, t0, t1, t0, t1, C.riser);
    }
  }
  for (const [i, s] of [[0, -1], [A.length - 1, 1]]) for (let q = 0; q < n; q++) { // end walls
    const w = b.R[q], a = A[i], y = Yi[i][q], g = Math.min(T(a + s * 0.5, w.r0), T(a + s * 0.5, w.r1)) - 0.3;
    if (y - g < 0.35) continue;
    if (s < 0) k.quad('stone', P(a, w.r0, g), P(a, w.r1, g), P(a, w.r1, y), P(a, w.r0, y), C.shade); else k.quad('stone', P(a, w.r1, g), P(a, w.r0, g), P(a, w.r0, y), P(a, w.r1, y), C.shade);
  }
  if (near) for (let j = 0; j < 28; j++) { // the carved chairs of the first row
    const a = -68.8 + (137.6 * (j + 0.5)) / 28, i = b.A.findIndex((x) => x >= a), y = b.Y[i][LOWER.n + 1] - B;
    if (AISLES.some((x) => Math.abs(x - a) < 1.7)) continue;
    const [u, v] = polar(a, MAIN.r0 + 0.45);
    k.sub(u, v, a, () => { k.box('stone', -0.3, 0.3, y, y + 0.42, -0.26, 0.26, C.chair); k.box('stone', -0.3, 0.3, y + 0.42, y + 0.85, -0.29, -0.19, C.chair); });
  }
  // Orchestra floor: the circle and the strip up to the stage.
  const floor: UV[] = [[ORCH_R, 9.1], [-ORCH_R, 9.1], ...Array.from({ length: 19 }, (_, i) => polar(-90 + 10 * i, ORCH_R))];
  k.hpoly('stone', floor, [], Math.max(b.yo, ...floor.map(([u, v]) => T(Math.atan2(u, -v) / rad, Math.hypot(u, v)))) + 0.06 - B, C.orchestra);

  lawn(k, b, P, up, face, rail);
  plaza(k, b);
  stands(k, b);
}

type Pt = (a: number, r: number, y: number) => V3;
type Up = (a0: number, a1: number, r0: number, r1: number, y00: number, y10: number, y01: number, y11: number, c: number, shade?: number) => void;
type Face = (a0: number, a1: number, r: number, lo0: number, lo1: number, hi0: number, hi1: number, c: number, out?: boolean) => void;
type Rail = (a0: number, a1: number, r: number, y0: number, y1: number, h: number, bars: number[]) => void;

/** Kerbs with turf between them, the wall at the top with the walk behind it, the walks down both ends, the steps. */
function lawn(k: HallKit, b: Bowl, P: Pt, up: Up, face: Face, rail: Rail): void {
  const B = k.frame.base, near = k.detail === 0, n = LAWN.n;
  const L = near ? lawnAngles : lawnAngles.filter((a, i) => Math.abs(a) > 49 || Math.abs(Math.abs(a) - EDGE[9]) < 0.01 || (k.detail === 1 ? i % 2 === 0 || FLIGHTS.some((f) => Math.abs(Math.abs(a - f) - F0) < 0.01) : i % 5 === 0));
  for (let i = 0; i < n; i++) {
    const r = ringR(i), next = ringR(i + 1), e = KERB[i], f = kerbEnd(i + 1), c = i % 2 ? C.turf : C.turf2, foot = k.detail < 2 && r < LAWN.r + FOOT - 0.9; // the far level has turf where the steps are
    for (let j = 0; j + 1 < L.length; j++) {
      const a0 = clamp(L[j], e), a1 = clamp(L[j + 1], e), b0 = clamp(L[j], f), b1 = clamp(L[j + 1], f), y0 = b.kerb(i, a0), y1 = b.kerb(i, a1);
      if ((foot && inFoot(L[j], L[j + 1])) || (a1 - a0 < 0.01 && b1 - b0 < 0.01)) continue;
      if (a1 - a0 > 0.01) { face(a0, a1, r, (i ? y0 : WALK.y) - 0.3, (i ? y1 : WALK.y) - 0.3, y0, y1, C.kerb); up(a0, a1, r, r + LAWN.kerb, y0, y1, y0, y1, C.kerb); }
      k.upPoly('stone', [P(a0, r + LAWN.kerb, y0 - 0.02), P(a1, r + LAWN.kerb, y1 - 0.02), P(b1, next, b.under(i + 1, b1)), P(b0, next, b.under(i + 1, b0))], c);
    }
    // Beyond the ends of the kerbs the turf runs out to the ground outside.
    for (const s of [-1, 1]) k.upPoly('stone', [P(s * e, r, b.kerb(i, s * e) - 0.04), P(s * EDGE[i], r, b.edge(i, s)), P(s * EDGE[i + 1], next, b.edge(i + 1, s)), P(s * f, next, b.under(i + 1, s * f))], c);
  }
  for (const s of [-1, 1]) { // the kerb of the walk below goes on to the corner of the lawn
    const a0 = KERB[0], a1 = EDGE[0], y = LAWN.y, [p, q] = s < 0 ? [-a1, -a0] : [a0, a1]; face(p, q, LAWN.r, WALK.y - 0.3, WALK.y - 0.3, y, y, C.kerb); up(p, q, LAWN.r, LAWN.r + LAWN.kerb, y, y, y, y, C.kerb);
  }
  if (k.detail < 2) for (let a = -56; a < 56; a += 4) if (!FLIGHTS.some((f) => a + 4 > f - F0 && a < f + F0)) rail(a, a + 4, WALK.r1 - 0.12, WALK.y, WALK.y, 1.07, [0.2, 0.42, 0.64, 0.86]);

  // Wall with a rail round the top, and the walk behind it.
  const top = PLAZA_Y + 0.42, E = EDGE[n], Q = L.filter((a) => Math.abs(a) <= E + 0.01), o = LAWN.wall + WALL_T;
  for (let j = 0; j + 1 < Q.length; j++) {
    const a0 = Q[j], a1 = Q[j + 1];
    up(a0, a1, o, BAND, PLAZA_Y, PLAZA_Y, PLAZA_Y, PLAZA_Y, C.walk);
    face(a0, a1, BAND, PLAZA_Y - 0.9, PLAZA_Y - 0.9, PLAZA_Y, PLAZA_Y, C.walk, true);
    if (inSteps(a0, a1)) continue;
    face(a0, a1, LAWN.wall, b.kerb(n - 1, a0), b.kerb(n - 1, a1), top, top, C.kerb); face(a0, a1, o, PLAZA_Y - 0.2, PLAZA_Y - 0.2, top, top, C.kerb, true);
    up(a0, a1, LAWN.wall, o, top, top, top, top, C.kerb);
    if (k.detail < 2) rail(a0, a1, LAWN.wall + WALL_T / 2, top, top, 0.68, [0.14, 0.32, 0.5]);
    if (near) for (const t of [0.33, 0.67]) bar(k, P(a0 + (a1 - a0) * t, LAWN.wall + WALL_T / 2, top), P(a0 + (a1 - a0) * t, LAWN.wall + WALL_T / 2, top + 0.68), 0.02, C.rail, 'metal', 3);
  }
  // The walks down both ends, on the ground.
  for (const s of [-1, 1]) {
    const edge = EDGE.map((a, i) => polar(s * a, ringR(i))), g = ([u, v]: UV) => b.ground(Math.atan2(u, -v) / rad, Math.hypot(u, v)) + 0.09 - B;
    const out = edge.map((p, i): UV => { const q = edge[Math.min(i + 1, n)], m = edge[Math.max(i - 1, 0)], d: UV = [q[0] - m[0], q[1] - m[1]], l = Math.hypot(...d); return [p[0] - (s * d[1] * PATH) / l, p[1] + (s * d[0] * PATH) / l]; });
    out[n] = polar(s * (E + PATH / (62 * rad)), BAND);
    const mid = edge.map((p, i): UV => [(p[0] + out[i][0]) / 2, (p[1] + out[i][1]) / 2]);
    for (let i = k.detail === 2 ? 1 : 0; i < n; i += 1) for (const [p, q] of [[edge, mid], [mid, out]]) k.upPoly('stone', [p[i], p[i + 1], q[i + 1], q[i]].map((x, j): V3 => [x[0], i + (j === 1 || j === 2 ? 1 : 0) === n ? PLAZA_Y - B : g(x), x[1]]), C.walk);
    k.upPoly('stone', [polar(s * E, o), polar(s * E, BAND), out[n]].map(([u, v]): V3 => [u, PLAZA_Y - 0.01 - B, v]), C.walk);
  }
  if (k.detail === 2) return;
  for (const a of FLIGHTS) {
    { // down through the wall
      const [u, v] = polar(a, o), low = b.kerb(n - 1, a) + 0.2, drop = PLAZA_Y - low, m = Math.max(1, Math.round(drop / 0.16));
      k.sub(u, v, a, () => {
        for (let i = 0; i < m; i++) k.box('stone', -STEP_W, STEP_W, low - 0.4 - B, PLAZA_Y - (i * drop) / m - B, i * 0.32, (i + 1) * 0.32 + 0.02, C.kerb);
        for (const s of [-1, 1]) { const x = s * (STEP_W + 0.1), e = m * 0.32 + 0.5; k.box('stone', x - 0.1, x + 0.1, low - 0.4 - B, PLAZA_Y - B + 0.06, 0, e, C.kerb); bar(k, [x, PLAZA_Y + 0.98 - B, -0.6], [x, PLAZA_Y + 0.98 - B, e], 0.025, C.rail, 'metal', 3); for (const z of [-0.6, e]) bar(k, [x, PLAZA_Y - B, z], [x, PLAZA_Y + 0.98 - B, z], 0.025, C.rail, 'metal', 3); }
      });
    }
    // up from the walk at the foot, and the mast beside it
    const [u, v] = polar(a, LAWN.r), y = WALK.y - B, hi = b.kerb(2, a) + 0.25 - B, m = Math.round((hi - y) / 0.17), t = Math.min(0.3, 3.5 / m), w = F0 * LAWN.r * rad - 0.1;
    k.sub(u, v, a, () => {
      for (let i = 0; i < m; i++) k.box('stone', -w, w, y - 0.3, y + ((i + 1) * (hi - y)) / m, i === m - 1 ? -FOOT : -(i + 1) * t - 0.02, -i * t, C.kerb);
      for (const s of [-1, 1]) { const x = s * (w + 0.12); k.box('stone', x - 0.13, x + 0.13, y - 0.3, hi + 0.12, -FOOT + 0.8, 0, C.kerb); bar(k, [x, y + 1, 0], [x, hi + 1, -m * t], 0.025, C.rail, 'metal', 3); bar(k, [x, y, 0], [x, y + 1, 0], 0.025, C.rail, 'metal', 3); bar(k, [x, hi, -m * t], [x, hi + 1, -m * t], 0.025, C.rail, 'metal', 3); }
    });
    const [mu, mv] = polar(a + Math.sign(a) * MAST, WALK.r1 - 0.55);
    k.sub(mu, mv, a, () => {
      k.column('metal', 0, 0, y, y + 15.5, 0.17, 0.12, C.rail, near ? 8 : 4);
      for (const q of [12.6, 14.6]) { k.box('metal', -1.2, 1.2, y + q, y + q + 0.12, -0.07, 0.07, C.rail, ''); if (near) for (const x of [-1.05, -0.4, 0.4, 1.05]) k.box('metal', x - 0.2, x + 0.2, y + q + 0.12, y + q + 0.5, -0.2, 0.2, 0x3a3e42, ''); }
    });
  }
}
const MAST = 3.1;

/** Beds on the plaza behind the walk, with kerbs and what stood in them in 2024: shrubs or young trees. Corners as angle and radius. */
const BEDS: { ring: [number, number][]; trees: [number, number][]; shrubs: [number, number][] }[] = [
  { ring: [[22.6, 65.2], [22.3, 68], [10.6, 69.5], [10, 65.2]], trees: [], shrubs: [[20, 66.6], [16.4, 67], [12.6, 67.2]] },
  { ring: [[-3.6, 65.2], [-4.6, 70.3], [-5.9, 70.2], [-5.3, 65.2]], trees: [[-4.9, 67.5]], shrubs: [[-4.4, 66], [-5.2, 69.3]] },
  { ring: [[-8.6, 65.2], [-8.8, 70.1], [-10.3, 70], [-10.3, 66.6], [-14.1, 66.4], [-14, 65.2]], trees: [[-9.5, 68.8], [-10.4, 65.9]], shrubs: [[-9.4, 67], [-12.6, 65.8]] },
  { ring: [[-15, 65.2], [-15.3, 69.6], [-22.4, 69.4], [-21.6, 65.2]], trees: [], shrubs: [[-17, 67.8], [-19.6, 66.8]] },
];
const LAMPS: [number, number][] = [[-1.6, 66], [-7.4, 70.4], [-14.6, 70.4]];

function plaza(k: HallKit, b: Bowl): void {
  if (k.detail === 2) return;
  const B = k.frame.base;
  for (const bed of BEDS) {
    const ring = bed.ring.map(([a, r]) => polar(a, r)), cx = ring[0][0], y = Math.max(...bed.ring.map(([a, r]) => b.ground(a, r))) + 0.15 - B;
    k.hpoly('stone', ring, [], y - 0.05, C.soil);
    ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], m: UV = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], l = Math.hypot(q[0] - p[0], q[1] - p[1]); k.sub(m[0], m[1], Math.atan2(q[1] - p[1], q[0] - p[0]) / rad, () => k.box('stone', -l / 2 - 0.08, l / 2 + 0.08, y - 0.5, y, -0.08, 0.08, C.kerb)); });
    if (!k.detail) for (let i = 0; i < 9; i++) { const t = hash(i, cx), q = hash(cx, i), [p0, p1, p2, p3] = [ring[0], ring[1], ring[2], ring[ring.length - 1]], w = (j: 0 | 1) => (p0[j] * (1 - t) + p3[j] * t) * (1 - q) + (p1[j] * (1 - t) + (ring.length === 4 ? p2[j] : p1[j] * 0.5 + p2[j] * 0.5) * t) * q; k.bush(w(0), w(1), y + 0.1, 0.24 + 0.1 * t, 0x8c8a55, 0.9, 1); }
    for (const [a, r] of bed.trees) k.littleTree(...polar(a, r), y, 2.7 + 0.6 * hash(a, r), 0.55, 0x5f7d3a, 0x6c8a44);
    for (const [a, r] of bed.shrubs) k.bush(...polar(a, r), y + 0.15, 0.38 + 0.14 * hash(r, a), 0x5d7a3c, 0.85, 1);
  }
  if (!k.detail) for (let a = -21; a <= 24; a += 3) { const [u, v] = polar(a, BAND - 0.35); k.column('metal', u, v, PLAZA_Y - B, PLAZA_Y - B + 1, 0.1, 0.1, C.rail, 6); }
  for (const [a, r] of LAMPS) { const [u, v] = polar(a, r), y = b.ground(a, r) - B; k.column('stone', u, v, y - 0.1, y + 0.55, 0.3, 0.3, C.kerb, 8); k.column('metal', u, v, y, y + 6.4, 0.08, 0.06, C.rail, k.detail ? 4 : 6); k.box('metal', u - 0.3, u + 0.3, y + 6.35, y + 6.45, v - 0.3, v + 0.3, C.rail, ''); }
}

/** Metal stands: one of eight rows beyond the north end, five stepped decks with benches beyond the south end. */
const DECKS: [number, number][] = [[42.6, 36.6], [40.6, 41.2], [38.2, 45.8], [35.6, 50.2], [32.8, 54.4]];
const NORTH: [number, number] = [-43.4, 27.2];
function stands(k: HallKit, b: Bowl): void {
  const B = k.frame.base, near = k.detail === 0, at = (u: number, v: number) => b.ground(Math.atan2(u, v) / rad, Math.hypot(u, v)) - B;
  const post = (u: number, v: number, y: number) => bar(k, [u, at(u, -v), v], [u, y, v], 0.05, C.metal, 'metal', 3);
  { const [u, v] = NORTH, y = Math.max(at(u - 5, v), at(u + 5, v), at(u, v + 3.5)) + 0.2;
    for (let i = 0; i < 8; i++) k.box('metal', u - 5.2, u + 5.2, y + i * 0.3, y + i * 0.3 + 0.07, -v + 3.2 - i * 0.8 - 0.8, -v + 3.2 - i * 0.8, i % 2 ? C.metal : 0xb9c0c6, '');
    if (near) for (let i = 0; i < 8; i++) k.box('metal', u - 5.2, u + 5.2, y + i * 0.3 + 0.36, y + i * 0.3 + 0.42, -v + 3.2 - i * 0.8 - 0.65, -v + 3.2 - i * 0.8 - 0.35, 0xc6ccd1, '');
    if (k.detail < 2) for (const x of [u - 5.2, u, u + 5.2]) for (const z of [3.2, 0, -3.2]) post(x, -v + z, y + (3.2 - z) * 0.37); }
  DECKS.forEach(([u, v], j) => {
    const turn = -30 - j * 2, y = Math.max(at(u, v), at(u + 2, v + 1), at(u - 2, v - 1), at(u - 1, v + 2)) + 0.25;
    k.sub(u, -v, turn, () => { k.box('metal', -3.2, 3.2, y, y + 0.1, -2, 2, C.deck, ''); if (near) for (const z of [-1.1, 0.5]) k.box('metal', -3, 3, y + 0.42, y + 0.48, z - 0.18, z + 0.18, 0xb4c0cc, ''); if (k.detail < 2) for (const x of [-3.2, 3.2]) for (const z of [-2, 2]) { bar(k, [x, y - 3, z], [x, y + 1.05, z], 0.035, C.metal, 'metal', 3); } if (near) for (const x of [-3.2, 3.2]) bar(k, [x, y + 1.05, -2], [x, y + 1.05, 2], 0.03, C.metal, 'metal', 3); });
  });
}

export function bowlColliders(ctx: LandmarkCtx, k: HallKit, solids: Solids, b: Bowl): void {
  const B = k.frame.base, w = new HallKit(k.frame, 0), P = (a: number, r: number, y: number): V3 => { const [u, v] = polar(a, r); return [u, y - B, v]; }, up = (...p: V3[]) => w.upPoly('tile', p, 0xffffff), n = b.R.length;
  for (let i = 0; i + 1 < b.A.length; i++) {
    const a0 = b.A[i], a1 = b.A[i + 1], Y0 = b.Y[i], Y1 = b.Y[i + 1];
    let r = ORCH_R, y0 = Math.max(b.yo, Y0[0] - 0.3), y1 = Math.max(b.yo, Y1[0] - 0.3);
    for (let q = 0; q < n; q++) { const R = b.R[q], m = (R.r0 + R.r1) / 2; up(P(a0, r, y0), P(a1, r, y1), P(a1, m, Y1[q]), P(a0, m, Y0[q])); r = m; y0 = Y0[q]; y1 = Y1[q]; }
    up(P(a0, r, y0), P(a1, r, y1), P(a1, WALK.r1 + 0.2, y1), P(a0, WALK.r1 + 0.2, y0));
    if (isAisle(a0, a1)) continue;
    solids.prism([polar(a0, LOWER.r1), polar(a1, LOWER.r1), polar(a1, MAIN.r0 - 0.1), polar(a0, MAIN.r0 - 0.1)], b.yo - 1 - B, Math.min(Y0[LOWER.n + 1], Y1[LOWER.n + 1]) - B); // the 1.4 m wall before the rows
    if (Math.abs(a0 + a1) / 2 < 90) solids.prism([polar(a0, WALK.r0 - 0.1), polar(a1, WALK.r0 - 0.1), polar(a1, WALK.r0 + 0.1), polar(a0, WALK.r0 + 0.1)], WALK.y - 1 - B, Math.max(Y0[n - 1], Y1[n - 1]) + 0.85 - B);
  }
  const L = lawnAngles, top = LAWN.n, o = LAWN.wall + WALL_T;
  for (let i = 0; i < top; i++) {
    const r = ringR(i), q = ringR(i + 1) + (i === top - 1 ? 0.1 : 0), e = KERB[i], f = kerbEnd(i + 1), y = (a: number) => b.kerb(i, a), z = (a: number) => b.under(i + 1, a) + (i === top - 1 ? 0 : 0.13);
    for (let j = 0; j + 1 < L.length; j++) {
      const a0 = clamp(L[j], e), a1 = clamp(L[j + 1], e), b0 = clamp(L[j], f), b1 = clamp(L[j + 1], f);
      if (r < LAWN.r + FOOT - 0.9 && inFoot(L[j], L[j + 1])) continue;
      if (a1 - a0 > 0.01 || b1 - b0 > 0.01) up(P(a0, r, y(a0)), P(a1, r, y(a1)), P(b1, q, z(b1)), P(b0, q, z(b0)));
    }
    for (const s of [-1, 1]) up(P(s * e, r, y(s * e)), P(s * (EDGE[i] + 0.8), r, b.edge(i, s)), P(s * (EDGE[i + 1] + 0.8), q, b.edge(i + 1, s)), P(s * f, q, z(s * f)));
  }
  for (const a of FLIGHTS) { const y = b.kerb(LAWN.n - 1, a) + 0.2, m = Math.max(1, Math.round((PLAZA_Y - y) / 0.16)) * 0.32; up(P(a - F1, o, PLAZA_Y), P(a + F1, o, PLAZA_Y), P(a + F1, o - m - 0.1, y), P(a - F1, o - m - 0.1, y)); }
  for (const a of FLIGHTS) { const hi = b.kerb(2, a) + 0.25, m = Math.min(3.5, Math.round((hi - WALK.y) / 0.17) * 0.3); up(P(a - F0, LAWN.r - 0.1, WALK.y), P(a + F0, LAWN.r - 0.1, WALK.y), P(a + F0, LAWN.r + m, hi), P(a - F0, LAWN.r + m, hi)); up(P(a - F0, LAWN.r + m, hi), P(a + F0, LAWN.r + m, hi), P(a + F0, LAWN.r + FOOT, hi), P(a - F0, LAWN.r + FOOT, hi)); }
  const Q = L.filter((a) => Math.abs(a) <= EDGE[top] + 0.01);
  for (let j = 0; j + 1 < Q.length; j++) {
    const a0 = Q[j], a1 = Q[j + 1];
    up(P(a0, o - 0.1, PLAZA_Y), P(a1, o - 0.1, PLAZA_Y), P(a1, BAND, PLAZA_Y), P(a0, BAND, PLAZA_Y));
    if (!inSteps(a0, a1)) solids.prism([polar(a0, LAWN.wall), polar(a1, LAWN.wall), polar(a1, o), polar(a0, o)], LAWN.y - B, PLAZA_Y + 1.1 - B);
  }
  // The rail on the walk at the foot of the lawn.
  for (let a = -56; a < 56; a += 4) if (!FLIGHTS.some((f) => a + 4 > f - F0 && a < f + F0)) solids.prism([polar(a, WALK.r1 - 0.17), polar(a + 4, WALK.r1 - 0.17), polar(a + 4, WALK.r1 - 0.07), polar(a, WALK.r1 - 0.07)], WALK.y - B, WALK.y + 1.07 - B);
  for (const a of FLIGHTS) solids.post(...polar(a + Math.sign(a) * MAST, WALK.r1 - 0.55), 0.2, WALK.y - B, WALK.y + 15 - B);
  for (const bed of BEDS) for (const [a, r] of bed.trees) { const y = b.ground(a, r) - B; solids.post(...polar(a, r), 0.15, y, y + 2.5); }
  for (const [a, r] of LAMPS) { const [u, v] = polar(a, r), y = b.ground(a, r), [x, z] = k.frame.xz(u, v); solids.post(u, v, 0.3, y - B, y - B + 6); ctx.addLamp(x, y + 6.2, z, { intensity: 1.2 }); }
  { const [u, v] = NORTH, g = b.ground(Math.atan2(u, v) / rad, Math.hypot(u, v)) - B; solids.box(u - 5.2, u + 5.2, -v - 3.2, -v + 3.2, g - 1, g + 2.4); }
  for (const [u, v] of DECKS) { const g = b.ground(Math.atan2(u, v) / rad, Math.hypot(u, v)) - B; solids.post(u, -v, 2.2, g - 1, g + 1.4); }
  solids.walk(w, 'greek theatre bowl');
}
