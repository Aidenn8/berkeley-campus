/** North-west corner: the stairs to the north gates, the little plaza at their foot, and the planted bed with the standing bear. */
import * as THREE from 'three';
import { figure, type Limb } from '../halls/figure';
import { Frame, HallKit, Solids, hash, type UV, type V3 } from '../halls/kit';
import { tube } from '../newer/parts';
import { climb, even, lay, offset, stop, type Ground, type Run } from './parts';
import { parapet } from '../north/parts';

/** u runs up the stairs. */
export const NW = new Frame(483, 36, (-10.8 * Math.PI) / 180, 117.9);
const W = (x: number, z: number): UV => NW.uv(x, z);

const CONC = 0xc6c2b8, STEP = 0xbfbbb1, PAVE = 0xb5b6b4, RAIL = 0x34383a, MULCH = 0x86705b, ROCK = 0xb59e86, BRONZE = 0x62646a;
const SHRUB = [0x3f5c33, 0x4a6b38, 0x55713f];

/** Lidar: three flights of 12, 11 and 11 risers with landings of five metres. */
export const STAIRS: Run[] = [{ p: [0, 0], deg: 0, s0: -10.6, s1: -5.54, h0: 2.05, h1: 3.81, n: 12 }, { p: [0, 0], deg: 0, s0: -0.31, s1: 4.37, h0: 3.91, h1: 5.53, n: 11 }, { p: [0, 0], deg: 0, s0: 10, s1: 14.4, h0: 5.64, h1: 7.26, n: 11 }];
const NORTH: UV[] = [[-11.57, -8.21], [16.5, -12.4]], SOUTH: UV[] = [[-10.6, 2.2], [-5.5, 3.4], [-0.3, 4.3], [4.4, 4.5], [10, 4.3], [14.4, 4]];
const KERB: UV[] = [[463, 64], [463, 58], [462.5, 53], [462.8, 48], [463.5, 45], [466, 41.5], [469.5, 39.2], [473, 38.3]].map(([x, z]) => W(x, z));
const RAMP: UV[] = [[472.6, 42.2], [472.6, 43.6], [472.1, 53], [470.3, 60.4]].map(([x, z]) => W(x, z));
/** In from the kerb, along the ramp. */
const BED: UV[] = [...KERB, W(472.7, 43.6), W(471.9, 53), W(470.1, 60.4), W(466.5, 64)];
const PLAZA: UV[] = [[451.6, 38], [456.9, 49], [460, 56.5], [462.3, 53], [462.6, 48], [463.3, 44.9], [465.9, 41.3], [469.4, 39], [473, 38.1]].map(([x, z]) => W(x, z)).concat([[-10.6, 2.2], [-10.6, -8.36], W(470.1, 30.1), W(462, 37), W(455, 35.5)]);
export const BEAR: UV = W(464, 48.7);
/** How far its body is turned from +u, the way it stands: it faces north along the plaza's edge and looks over to the street. */
const TURN = ((350 - 90 + 10.8) * Math.PI) / 180;

/** Standing up with both fore paws out, the head turned to its left and lifted; x ahead, y up, z to its right (m). */
const LIMBS: Limb[] = [
  { a: [-0.3, 1.08, -0.17], b: [0.06, 1.7, -0.17], ra: 0.42, rb: 0.36 }, { a: [-0.3, 1.08, 0.17], b: [0.06, 1.7, 0.17], ra: 0.42, rb: 0.36, soft: 0.2 },
  { a: [0.02, 1.84, 0], b: [0.26, 2.16, -0.03], ra: 0.4, rb: 0.31, soft: 0.2 }, { a: [0.26, 2.16, -0.03], b: [0.36, 2.44, -0.1], ra: 0.29, rb: 0.245, soft: 0.1 },
  { a: [0.38, 2.42, -0.22], b: [0.47, 2.53, -0.52], ra: 0.17, rb: 0.115, soft: 0.09 }, { a: [0.4, 2.33, -0.24], b: [0.46, 2.41, -0.45], ra: 0.11, rb: 0.07, soft: 0.05 },
  { a: [0.17, 2.62, -0.03], b: [0.13, 2.7, -0.01], ra: 0.075, rb: 0.055, soft: 0.04 }, { a: [0.54, 2.6, 0.03], b: [0.57, 2.68, 0.05], ra: 0.075, rb: 0.055, soft: 0.04 },
  { a: [0.12, 1.86, 0.36], b: [0.58, 1.68, 0.42], ra: 0.25, rb: 0.18, soft: 0.14 }, { a: [0.58, 1.68, 0.42], b: [1.0, 1.74, 0.34], ra: 0.18, rb: 0.13, soft: 0.06 }, { a: [1.0, 1.74, 0.34], b: [1.16, 1.76, 0.31], ra: 0.145, rb: 0.115, soft: 0.04 },
  { a: [0.12, 1.8, -0.38], b: [0.46, 1.44, -0.46], ra: 0.25, rb: 0.19, soft: 0.14 }, { a: [0.46, 1.44, -0.46], b: [0.94, 1.3, -0.4], ra: 0.19, rb: 0.13, soft: 0.06 }, { a: [0.94, 1.3, -0.4], b: [1.12, 1.24, -0.38], ra: 0.15, rb: 0.12, soft: 0.04 },
  { a: [-0.12, 0.98, -0.2], b: [0.14, 0.74, -0.23], ra: 0.33, rb: 0.22, soft: 0.14 }, { a: [0.14, 0.74, -0.23], b: [0.1, 0.46, -0.23], ra: 0.22, rb: 0.16, soft: 0.06 }, { a: [0.1, 0.42, -0.23], b: [0.34, 0.39, -0.23], ra: 0.15, rb: 0.11, soft: 0.05 },
  { a: [-0.36, 0.95, 0.2], b: [-0.24, 0.55, 0.22], ra: 0.36, rb: 0.24, soft: 0.14 }, { a: [-0.24, 0.55, 0.22], b: [-0.33, 0.17, 0.22], ra: 0.24, rb: 0.17, soft: 0.06 }, { a: [-0.33, 0.13, 0.22], b: [-0.05, 0.1, 0.22], ra: 0.16, rb: 0.115, soft: 0.05 },
  { a: [-0.68, 1.02, 0], b: [-0.75, 0.95, 0], ra: 0.09, rb: 0.07, soft: 0.06 },
];
/** The bronze rock its left foot stands on. */
const CRAG: Limb[] = [{ a: [0, 0.02, -0.25], b: [0.45, 0.04, -0.2], ra: 0.3, rb: 0.27 }, { a: [0.2, 0.05, -0.55], b: [0.7, 0, -0.3], ra: 0.22, rb: 0.2 }, { a: [-0.4, -0.05, 0.2], b: [0.15, -0.06, 0.3], ra: 0.14, rb: 0.16 }];
const PAWS: V3[] = [[1.26, 1.73, 0.29], [1.22, 1.18, -0.37], [0.45, 0.36, -0.23], [0.06, 0.06, 0.22]];

export function bear(k: HallKit, y: number): void {
  const cell = [0.052, 0.095, 0.19][k.detail], m = new THREE.Matrix4().makeRotationY(-TURN).setPosition(BEAR[0], y, BEAR[1]);
  for (const [l, c] of [[LIMBS, BRONZE], [CRAG, 0x767f78]] as const) { const g = figure(l, l === CRAG ? cell * 1.5 : cell, [0.045, 0.035, 0][k.detail] * (l === CRAG ? 2 : 1)); k.geom('copper', g, m, c, (h) => 0.78 + 0.16 * h); g.dispose(); }
  if (k.detail) return;
  const at = (p: V3): V3 => { const q = new THREE.Vector3(...p).applyMatrix4(m); return [q.x, q.y, q.z]; };
  for (const [x, h, z] of PAWS) for (let i = -2; i <= 2; i++) { const s = i * 0.042; tube(k, at([x - 0.05, h + 0.02, z + s]), at([x + 0.06, h - 0.05, z + s * 1.15]), 0.012, 3, 0x3c3a38); }
  // eyes and nose, a shade darker
  for (const p of [[0.5, 2.55, -0.29], [0.3, 2.56, -0.32], [0.485, 2.59, -0.62]] as V3[]) { const q = at(p); k.box('copper', q[0] - 0.02, q[0] + 0.02, q[1] - 0.018, q[1] + 0.018, q[2] - 0.02, q[2] + 0.02, 0x2b2a29, ''); }
}

export function northWest(k: HallKit, g: Ground): void {
  const e = even(g), near = k.detail === 0, cell = [1.25, 1.25, 2.5][k.detail];
  lay(k, 'paving', PLAZA, (u, v) => e(u, v) + 0.04, cell, PAVE);
  climb(k, STAIRS, NORTH, SOUTH, 0.07, STEP, CONC, [0.16, 0.36, 0.56, 0.76, 0.95], RAIL);
  walls((p, b, t, th) => parapet(k, p, b, t, th, CONC), g);
  // the bed: bark, a low kerb round it, stones across it, shrubs behind the bear
  lay(k, 'stone', BED, (u, v) => e(u, v) + 0.05, cell, (u, v) => new THREE.Color(MULCH).multiplyScalar(0.95 + 0.1 * hash(Math.round(u * 2), Math.round(v * 2))).getHex());
  parapet(k, KERB, KERB.map((p) => g(...p) - 0.3), KERB.map((p) => e(...p) + 0.24), 0.32, CONC);
  bear(k, e(...BEAR) + 0.06);
  boulder(k, W(463.9, 46.4), e);
  if (k.detail < 2) STONES.forEach((p) => slab(k, p, e(...p) + 0.12));
  for (const [x, z, r] of BUSHES) { const p = W(x, z); const c = SHRUB[Math.floor(hash(x, z) * 3)]; k.bush(p[0], p[1], e(...p) + r * 0.32, r, c, 0.62); if (near) for (let i = 0; i < 46; i++) { const a = i * 2.4, q = Math.sqrt(hash(i, x)) * 1.05, y = Math.sqrt(Math.max(0, 1.1 - q * q)); k.sprig([p[0] + Math.cos(a) * q * r, e(...p) + r * (0.3 + 0.58 * y), p[1] + Math.sin(a) * q * r], [Math.cos(a) * q, y, Math.sin(a) * q], 0.17, c, i + x); } }
  // the dark slab with the stadium's plan, the low sign of the stairs (neither with its print), the rail of the ramp
  const s = W(468.6, 40.7), n = W(469.2, 44.2), gs = e(...s), gn = e(...n);
  k.sub(s[0], s[1], 62, () => k.box('metal', -0.28, 0.28, gs - 0.2, gs + 2.95, -0.08, 0.08, 0x1f2224, 'b'));
  k.sub(n[0], n[1], 98, () => { k.box('metal', -0.55, 0.55, gn + 0.1, gn + 0.95, -0.05, 0.05, 0x3a3b3b, ''); if (near) k.box('metal', -0.06, 0.06, gn - 0.2, gn + 0.1, -0.04, 0.04, 0x2b2c2c, 'b'); });
  if (k.detail < 2) rail(k, RAMP.map((p) => [p[0], g(...p), p[1]]));
}
const slab = (k: HallKit, p: UV, y: number): void => k.sub(p[0], p[1], 28, () => k.box('stone', -0.18, 0.18, y - 0.16, y, -0.58, 0.58, 0xbdb8ac, 'b'));
const STONES: UV[] = Array.from({ length: 8 }, (_, i): UV => W(463.5 + (6.4 * i) / 7, 51.7 + (2.3 * i) / 7));
const BUSHES: [number, number, number][] = [[467.2, 44.4, 0.5], [468.3, 46, 0.6], [469.8, 47.4, 0.75], [470.6, 45.3, 0.7], [467.6, 47.9, 0.45], [470.9, 49.6, 0.6], [470.6, 56, 0.75], [469.3, 57.4, 0.7], [469.6, 59.2, 0.6], [467.5, 60.5, 0.65], [470.6, 42.4, 0.5], [465.3, 61.8, 0.6], [467, 62.4, 0.6]];
function rail(k: HallKit, l: V3[]): void {
  for (let i = 0; i + 1 < l.length; i++) {
    const [a, b] = [l[i], l[i + 1]], L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.round(L / 1.6), at = (t: number, h: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + h, a[2] + (b[2] - a[2]) * t];
    for (const h of k.detail ? [0.95] : [0.95, 0.5]) tube(k, at(0, h), at(1, h), 0.026, 4, RAIL);
    if (!k.detail) for (let j = i ? 1 : 0; j <= n; j++) tube(k, at(j / n, -0.1), at(j / n, 0.95), 0.024, 4, RAIL);
  }
}
function boulder(k: HallKit, p: UV, e: Ground): void {
  const y = e(...p), g = figure([{ a: [-0.42, 0.12, 0], b: [0.38, 0.1, 0.05], ra: 0.3, rb: 0.26 }], [0.11, 0.18, 0.3][k.detail]);
  k.geom('stone', g, new THREE.Matrix4().makeRotationY(1.2).setPosition(p[0], y, p[1]), ROCK, (h) => 0.85 + 0.3 * h); g.dispose();
  if (k.detail === 0) k.sub(p[0], p[1], -60, () => k.box('metal', -0.24, 0.24, y + 0.36, y + 0.42, -0.16, 0.16, 0x7b756b, 'b'));
}
/** Parapet on the north side, low cheek on the south side. */
function walls(put: (p: UV[], bottom: number[], top: number[], th: number) => void, g: Ground): void {
  const at = (u: number): number => { let h = STAIRS[0].h0; for (const r of STAIRS) { if (u >= r.s1) h = r.h1; else if (u > r.s0) h = r.h0 + ((r.h1 - r.h0) * (u - r.s0)) / (r.s1 - r.s0); } return h; };
  const us = [-11.57, -10.6, -5.54, -0.31, 4.37, 10, 14.4, 16.5], n: UV[] = us.map((u) => [u, -8.21 - (u + 11.57) * 0.1493 - 0.15]);
  put(n, us.map((u, i) => Math.min(at(u), g(...n[i])) - 0.5), us.map((u) => at(u) + 1.02), 0.3);
  const s = offset(SOUTH, 0.18); put(s, s.map((p) => Math.min(at(p[0]), g(...p)) - 0.5), s.map((p) => at(p[0]) + 0.28), 0.32);
}

export function northWestSolids(s: Solids, walk: HallKit, g: Ground): void {
  const e = even(g); climb(walk, STAIRS, NORTH, SOUTH, 0.07, 0, 0, [], 0, walk); lay(walk, 'tile', PLAZA, (u, v) => e(u, v) + 0.04, 2.5, 0xffffff);
  walls((p, b, t, th) => parapet(walk, p, b, t, th, 0, undefined, s), g);
  parapet(walk, KERB, KERB.map((p) => g(...p) - 0.3), KERB.map((p) => e(...p) + 0.24), 0.32, 0, undefined, s);
  const y = e(...BEAR); s.post(BEAR[0], BEAR[1], 0.62, y - 0.3, y + 2.6);
  const b = W(463.9, 46.4), n = W(469.2, 44.2), q = W(468.6, 40.7); s.post(b[0], b[1], 0.5, e(...b) - 0.2, e(...b) + 0.4); s.post(n[0], n[1], 0.4, e(...n) - 0.2, e(...n) + 0.95); s.post(q[0], q[1], 0.3, e(...q) - 0.2, e(...q) + 2.95);
  stop(s, RAMP.map((p) => [p[0], g(...p), p[1]]), 0.95);
}
