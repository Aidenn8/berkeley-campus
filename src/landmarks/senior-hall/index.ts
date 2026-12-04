/**
 * Senior Hall (John Galen Howard, 1906): a long cabin of whole redwood logs with the bark on, crossing at the corners, a row of
 * casements under the eaves, a steep shake roof and one brick chimney. It stands by the creek next to the Faculty Club.
 *
 * Sources, all looked at:
 * - Wikimedia Commons, "Senior Hall (Berkeley, CA).JPG" (2009: west end with door, deck and south side).
 * - https://www.intres.com/a-summer-stroll-to-senior-hall/ (2018: the new roof, east end, casements and rafter ends, north side).
 * - https://en.wikipedia.org/wiki/Senior_Hall_(Berkeley,_California) (99 by 32 feet, logs about twenty inches thick, casements on
 *   the two long sides, copper gutters, chimney in the cross wall).
 * - Ridge 8.25, eaves 5.0, chimney 9.5 and its place, length of the roof: USGS lidar 2021 and NAIP aerial.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, hash, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';
import { envelope, flight, gable, layRoof, pN, pS, rect, roofSolids, tint, type Wing } from '../north/parts';
import { guard, tube } from '../newer/parts';

const BASE = 98.1;
const F = new Frame(213.26, 19.4, (-27.354 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const LOG = 0x5d4f45, BACK = 0x2f2823, CUT = 0x9c8268, TRIM = 0x3b332e, ROOF = 0x7b6c60, COPPER = 0x7a5442, BRICK = 0x6c4b44, DECK = 0x6d6054;
const U0 = -12.4, U1 = 16.9, V0 = -4.25, V1 = 4.75, VM = 0.25; // axes of the log walls, ridge
const EV = 5.02, SL = 0.585, FLOOR = 1.55, R = 0.25, STEP = 0.47; // eave height, slope, floor, log radius and course
const ROOFS: Wing[] = [{ poly: rect(U0 - 0.75, U1 + 0.6, VM - 5.6, VM + 5.6), planes: [pN(VM - 5.6, EV, SL), pS(VM + 5.6, EV, SL)] }];
const SILL = 3.35, HEAD = 4.5;

interface Side { w: WallRef; len: number; odd: number; gaps: [number, number, number, number][] }
const DOOR: [number, number, number, number] = [3.65, 5.45, FLOOR, 3.75], WEST: [number, number, number, number] = [3.55, 5.55, 4.15, 5.65], EAST: [number, number, number, number] = [3.2, 5.8, 3.9, 5.5];
const L = U1 - U0, B = V1 - V0;
const SIDES: Side[] = [
  { w: { p0: [U0, V1], dir: DIR.S }, len: L, odd: 0, gaps: [[0.35, L - 0.35, SILL - 0.15, HEAD + 0.1]] },
  { w: { p0: [U1, V0], dir: DIR.N }, len: L, odd: 0, gaps: [[0.35, L - 0.35, SILL - 0.15, HEAD + 0.1]] },
  { w: { p0: [U0, V0], dir: DIR.W }, len: B, odd: 1, gaps: [DOOR, WEST] },
  { w: { p0: [U1, V1], dir: DIR.E }, len: B, odd: 1, gaps: [EAST] },
];

/** A log on a wall from s0 to s1 with its sawn ends. */
function log(k: HallKit, w: WallRef, s0: number, s1: number, y: number, seed: number, ends: boolean): void {
  const P = (s: number): V3 => [w.p0[0] + w.dir[0] * s, y, w.p0[1] + w.dir[1] * s], c = tint(LOG, 0.86 + 0.3 * hash(seed)), r = R + 0.03 * hash(seed + 7), n = k.detail === 0 ? 7 : 5;
  tube(k, P(s0), P(s1), r, n, c);
  if (k.detail === 0 && ends) for (const [s, d] of [[s0, -1], [s1, 1]]) {
    const p = P(s), ring = Array.from({ length: 8 }, (_, i): V3 => { const a = (i / 8) * 2 * Math.PI * d; return [p[0] + w.dir[0] * (d * 0.005 + 0) + w.dir[0] * 0 + w.dir[0] * Math.cos(a) * 0 - w.dir[1] * Math.cos(a) * r * 0.97, y + Math.sin(a) * r * 0.97, p[2] + w.dir[1] * (d * 0.005) + w.dir[0] * Math.cos(a) * r * 0.97]; });
    k.poly('stone', ring, tint(CUT, 0.75 + 0.35 * hash(seed + 3))); k.poly('stone', [...ring].reverse(), tint(CUT, 0.75 + 0.35 * hash(seed + 3)));
  }
}

function walls(k: HallKit, g: (u: number, v: number) => number): void {
  SIDES.forEach((S, n) => {
    const { w, len } = S, long = n < 2, top = long ? 4.9 : 7.9, half = (y: number): number => Math.max(0, (EV + 5.6 * SL - 0.45 - y) / SL), low = Math.min(...[0, 0.33, 0.67, 1].map((t) => g(w.p0[0] + w.dir[0] * len * t, w.p0[1] + w.dir[1] * len * t)));
    // dark wall between the logs, with the windows
    const ops: HallOpening[] = [];
    if (long) for (let i = 0; i < 22; i++) { const s = 0.72 + i * 1.28; if (s + 1.0 < len - 0.4) ops.push({ s0: s, s1: s + 1.02, y0: SILL, y1: HEAD, panes: [3, 2], depth: 0.12 }); }
    else if (n === 2) { ops.push({ s0: DOOR[0] + 0.1, s1: DOOR[1] - 0.1, y0: DOOR[2], y1: DOOR[3] - 0.1, fill: 'door', doorColor: 0x6d4a35, depth: 0.15 }); for (let i = 0; i < 3; i++) ops.push({ s0: WEST[0] + 0.12 + i * 0.62, s1: WEST[0] + 0.64 + i * 0.62, y0: 4.3, y1: 5.5, panes: [2, 3], depth: 0.12 }); }
    else for (let i = 0; i < 3; i++) ops.push({ s0: EAST[0] + 0.15 + i * 0.8, s1: EAST[0] + 0.85 + i * 0.8, y0: 4.05, y1: 5.35, panes: [2, 3], depth: 0.12 });
    const wc = k.detail === 2 ? tint(LOG, 0.85) : BACK;
    k.wall(w, len, -1, long ? 5.1 : 5.6, ops, { color: wc, frameColor: TRIM, blinds: 0, litFraction: 0.6 });
    if (!long) gable(k, w, [[0, 5.3], [len, 5.3], [len, 5.55], [len / 2, 8.1], [0, 5.55]].map(([s, y]) => [s, y] as [number, number]), wc, -0.01);
    if (k.detail === 2) return;
    for (let i = 0; ; i++) {
      const y = FLOOR - 0.55 + (S.odd ? STEP / 2 : 0) + STEP * (i - 2); if (y > top) break; if (y < low - 0.3) continue;
      const m = len / 2, h = long || y < 5.3 ? m + (y < 5.0 ? 0.42 : -0.1) : Math.min(m, half(y)), seed = n * 41 + i;
      let runs: [number, number][] = [[m - h, m + h]];
      for (const [a, b, y0, y1] of S.gaps) if (y + R * 0.7 > y0 && y - R * 0.7 < y1) runs = runs.flatMap(([p, q]) => [[p, Math.min(q, a)], [Math.max(p, b), q]].filter(([x, z]) => z - x > 0.1) as [number, number][]);
      for (const [a, b] of runs) log(k, w, a, b, y, seed, true);
    }
    if (long) { // posts, sill and head beams, rafter ends
      k.wbox('stone', w, 0.3, len - 0.3, SILL - 0.17, SILL - 0.02, 0, 0.26, TRIM, 'k'); k.wbox('stone', w, 0.3, len - 0.3, HEAD + 0.02, HEAD + 0.2, 0, 0.16, TRIM, 'k');
      if (k.detail === 0) for (let i = 0; i < 23; i++) { const s = 0.72 + i * 1.28 - 0.13; if (s < len - 0.4) k.wbox('stone', w, s - 0.11, s + 0.11, SILL, HEAD, 0, i % 2 ? 0.05 : 0.14, TRIM, 'kbt'); }
      for (let i = 0; i < 12; i++) { const s = 0.6 + i * 2.56, nx = -w.dir[1], nz = w.dir[0], u = w.p0[0] + w.dir[0] * s, v = w.p0[1] + w.dir[1] * s; tube(k, [u, 4.9, v], [u + nx * 0.72, 4.68, v + nz * 0.72], 0.15, k.detail ? 4 : 6, LOG); if (k.detail === 0) { const c = Array.from({ length: 6 }, (_, j): V3 => { const a = (j / 6) * 2 * Math.PI; return [u + nx * 0.73 + w.dir[0] * Math.cos(a) * 0.145, 4.68 - Math.sin(a) * 0.145, v + nz * 0.73 + w.dir[1] * Math.cos(a) * 0.145]; }); k.poly('stone', c, CUT); } }
    } else for (const [a, b, y0, y1] of S.gaps) for (const [p, q, r, t] of [[a, b, y1 - 0.12, y1], [a, b, y0 - 0.04, y0 + 0.1], [a, a + 0.12, y0, y1], [b - 0.12, b, y0, y1]]) k.wbox('stone', w, p, q, r, t, 0, 0.27, TRIM, 'k');
  });
}

const PORCH = { u0: U0 - 2.1, u1: U0 - 0.2, v0: VM - 1.5, v1: VM + 1.6 };
function porch(k: HallKit, s?: Solids): void {
  const { u0, u1, v0, v1 } = PORCH, foot: [UV, UV] = [[u1 - 0.2, v1 + 1.75], [u0, v1 + 1.75]], head: [UV, UV] = [[u1 - 0.2, v1], [u0, v1]];
  flight(k, foot, head, 0.35, FLOOR, 7, DECK, s);
  if (s) { s.box(u0, U0, v0, v1 + 0.02, -0.5, FLOOR); s.box(u0 - 0.05, u0 + 0.05, v0, v1, FLOOR, FLOOR + 1, { walkableTop: false }); s.box(u0, u1, v0 - 0.05, v0 + 0.05, FLOOR, FLOOR + 1, { walkableTop: false }); return; }
  k.box('stone', u0, u1 + 0.1, FLOOR - 0.2, FLOOR, v0, v1, DECK, ''); for (const [u, v] of [[u0 + 0.15, v0 + 0.15], [u0 + 0.15, v1 - 0.15], [u1 - 0.2, v0 + 0.15], [u1 - 0.2, v1 - 0.15]]) k.box('stone', u - 0.1, u + 0.1, -0.3, FLOOR - 0.2, v - 0.1, v + 0.1, TRIM, 'bt');
  if (k.detail < 2) for (let i = 0; i < 3; i++) { const y = 0.35 + i * 0.4; tube(k, [u0 + 0.1, y, v0], [u0 + 0.1, y, v1], 0.17, 5, LOG); }
  guard(k, [[u1, FLOOR, v0 + 0.08], [u0 + 0.08, FLOOR, v0 + 0.08], [u0 + 0.08, FLOOR, v1]], TRIM, 0.95, 2, 0.5); guard(k, [[u0 + 0.08, FLOOR, v1], [u0 + 0.08, 0.35, v1 + 1.75]], TRIM, 0.95, 1, 0.9);
}

function make(k: HallKit, g: (u: number, v: number) => number): void {
  walls(k, g); porch(k);
  layRoof(k, ROOFS, envelope(ROOFS), { color: ROOF, lay: 'shingle', pitch: 0.28, fascia: 0.1, fasciaColor: TRIM, soffitColor: 0x3f352f });
  if (k.detail < 2) for (const q of [-1, 1]) { const v = VM + q * 5.66; k.box('stone', U0 - 0.7, U1 + 0.55, EV - 0.12, EV - 0.01, v - 0.06, v + 0.06, COPPER, ''); }
  // ridge boards, verge logs, chimney of red brick
  k.box('stone', U0 - 0.75, U1 + 0.6, EV + 5.6 * SL - 0.04, EV + 5.6 * SL + 0.05, VM - 0.14, VM + 0.14, tint(ROOF, 0.85), 'b');
  if (k.detail < 2) for (const u of [U0 - 0.55, U1 + 0.4]) for (const q of [-1, 1]) tube(k, [u, EV - 0.12, VM + q * 5.4], [u, EV + 5.6 * SL - 0.28, VM], 0.12, 5, LOG);
  k.box('stone', 7.1, 9.1, 7.2, 9.35, VM + 0.0, VM + 1.45, BRICK, 'b'); if (k.detail < 2) { k.box('stone', 7.0, 9.2, 9.1, 9.3, VM - 0.1, VM + 1.55, tint(BRICK, 0.85), ''); k.box('stone', 7.3, 8.9, 9.35, 9.5, VM + 0.2, VM + 1.25, 0x6b6660, 'b'); }
}

const hall: Landmark = {
  id: 'senior-hall',
  name: 'Senior Hall',
  replaces: ['w25887540'],
  views: [
    { name: 'Senior Hall, the log cabin by the creek', pos: at(-7, 4.7, 15), target: at(-8, 3.6, 2) },
    { name: 'Senior Hall from the north', pos: at(-13, 2.2, -13), target: at(0, 3.4, -2) },
  ],
  clearTrees: [{ x: F.x(-13.5, 2.5), z: F.z(-13.5, 2.5), r: 2 }],
  clearProps: [{ x: F.x(-13.5, 2.5), z: F.z(-13.5, 2.5), r: 2.5 }],
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number): number => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('senior-hall', F, 20, hallMaterials(ctx), (k) => make(k, g), 55, 150);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F, 1);
    roofSolids(s, walk, ROOFS, envelope(ROOFS), -1, 1.0);
    s.box(U0 - 0.2, U1 + 0.2, V0 - 0.2, V1 + 0.2, -1, 5.0);
    porch(s.k, s);
    ctx.addLamp(F.x(U0 - 0.55, VM + 1.7), BASE + 4.1, F.z(U0 - 0.55, VM + 1.7), { intensity: 0.7 });
    s.walk(walk, 'senior-walkable');
    return lod as THREE.Object3D;
  },
};

export default hall;
