/**
 * Bancroft Parking Structure (2026, built by Clark Pacific with UC Berkeley): an open frame of pale precast concrete with
 * rounded openings. The decks on the east side are level; the whole west side is the ramp, so its spandrels climb one
 * storey from Bancroft Way to the north end and the north end stands one storey higher. Curved posts with a net stand on
 * the top, steel stairs in two corners, a lift tower in the north-west, gates of white bars on the ground floor, ways in from Bancroft Way and at the back of the east side.
 *
 * Evidence
 * - Plan: outline in pipeline/changes.json (124 by 232 ft) and addendum 6 to the campus environmental report (2024): eight
 *   levels, top deck about 83 ft and lift tower up to 114 ft above the ground.
 * - Bays, storeys (3.34 m), spandrels (1.3 m), openings, columns: Berkeleyside's photo of the south-east corner (September
 *   2026), camera solved from the plan (2.7 px of 1707 on 80 points).
 * - Sloping west side, raised north end, tower, stairs, top deck with its light poles, night look: ten photos by Jason O'Rear
 *   on Clark Pacific's project page; the west side solved on 45 points (1.9 px, rise of one storey between 7 and 64 m).
 *   The same page shows the way in at the back: the lifts straight ahead and the closed bay to the right put it on the east
 *   side, in the last bay but one.
 * Approximate: the rest of the ground floor on the east and north sides, the inside away from the openings, cars, sign text.
 */
import type * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, hash, lampPost, lettering, wallAB, type HallMats, type UV, type V3, type WallRef } from '../halls/kit';
import { flight } from '../north/parts';
import { along, guard, tube } from '../newer/parts';

const BASE = 91.6, F = new Frame(183.1, 272.13, (-9.71 * Math.PI) / 180, BASE), W = 37.96, L = 70.79, U = W / 2, P = 3.341;
const D = (n: number): number => n * P, T = D(7) + 1.1, LOW = -2.2, DEEP = 0.75, LIP = 0.2;
/** Distance from the south front to the frame's v. */
const V = (e: number): number => L / 2 - e;
/** Height the west side has gained at a distance from the south front. */
const rise = (e: number): number => P * Math.min(1, Math.max(0, (e - 7) / 57));
const SHORT = 4.68, COL = 1.5, STEP = (L - 1.02 - 2 * SHORT - COL) / 8;
const LONG: [number, number][] = [[0.51, 0.51 + SHORT], ...Array.from({ length: 8 }, (_, i): [number, number] => [0.51 + SHORT + COL + i * STEP, 0.51 + SHORT + (i + 1) * STEP]), [L - 0.51 - SHORT, L - 0.51]];
const FRONT: [number, number][] = Array.from({ length: 6 }, (_, i): [number, number] => [1.08 + i * 6.125, 1.08 + i * 6.125 + 4.913]);
/** South edge of the part that is one storey higher. */
const BEAM = LONG[6][1] + COL / 2;
const WALL = 0xd2ccc5, INNER = 0xc9c5bc, FLOOR = 0xa8a397, STEEL = 0x33373b, BAR = 0xdadbd8, POST = 0xb9bec0, BED = 0x57492f;

interface Side { w: WallRef; len: number; bays: [number, number][]; top: (bay: number) => number; lift: (s: number) => number; solid?: number; doors?: number[]; gate?: number }
const flip = (b: [number, number][], len: number): [number, number][] => b.map(([a, c]): [number, number] => [len - c, len - a]).reverse();
const SIDES: Side[] = [
  { w: wallAB([-U, L / 2], [U, L / 2]).w, len: W, bays: FRONT, top: () => 7, lift: () => 0, doors: [1, 2] },
  { w: wallAB([U, L / 2], [U, -L / 2]).w, len: L, bays: LONG, top: (b) => (b > 6 ? 8 : 7), lift: () => 0, solid: 9, gate: 8 },
  { w: wallAB([U, -L / 2], [-U, -L / 2]).w, len: W, bays: flip(FRONT, W), top: () => 8, lift: () => 0 },
  { w: wallAB([-U, -L / 2], [-U, L / 2]).w, len: L, bays: flip(LONG, L), top: () => 7, lift: (s) => rise(L - s), solid: 1 },
];

/** Beam between two points of a wall whose underside and top may slope. */
function span(k: HallKit, m: 'stone' | 'copper', w: WallRef, s0: number, s1: number, y0: [number, number], y1: [number, number], in_: number, out: number, color: number, inner: 'stone' | 'copper' = 'copper'): void {
  const at = (s: number, o: number, y: number): V3 => { const [u, v] = along(w, s, o); return [u, y, v]; };
  k.quad(m, at(s0, out, y0[0]), at(s1, out, y0[1]), at(s1, out, y1[1]), at(s0, out, y1[0]), color);
  k.quad(m, at(s0, out, y1[0]), at(s1, out, y1[1]), at(s1, in_, y1[1]), at(s0, in_, y1[0]), color, 1.03);
  k.quad(m, at(s0, in_, y0[0]), at(s1, in_, y0[1]), at(s1, out, y0[1]), at(s0, out, y0[0]), color, 0.8);
  k.quad(inner, at(s1, in_, y0[1]), at(s0, in_, y0[0]), at(s0, in_, y1[0]), at(s1, in_, y1[1]), color, 0.92);
}

function frame(k: HallKit, side: Side): void {
  const { w, bays, len, lift } = side, near = k.detail === 0, far = k.detail === 2;
  if (far) { // openings as dark fields on a closed wall
    bays.forEach(([a, b], i) => {
      const s0 = i ? (bays[i - 1][1] + a) / 2 : 0, s1 = i < bays.length - 1 ? (b + bays[i + 1][0]) / 2 : len, t = D(side.top(i)) + 1.1;
      { const y = D(side.top(i)), e = (p: number, h: number): V3 => { const [u, v] = along(w, p, -0.3); return [u, y + h + lift(p), v]; }; k.quad('stone', e(s1, 0), e(s0, 0), e(s0, 1.1), e(s1, 1.1), WALL, 0.9); }
      const q = (m: 'stone' | 'copper', p: number, r: number, lo: number, hi: number, o: number, c: number): void => { const at = (s: number, y: number): V3 => { const [u, v] = along(w, s, o); return [u, y + lift(s), v]; }; k.quad(m, at(p, lo), at(r, lo), at(r, hi), at(p, hi), c); };
      q('stone', s0, s1, LOW - P, t, 0, WALL);
      if (i !== side.solid) for (let n = 0; n < side.top(i); n++) q('copper', a, b, D(n) + (n ? 1.1 : 0.2), D(n + 1) - LIP, 0.16, n ? 0x55534e : 0x8f8f8b);
    });
    return;
  }
  for (let i = 0; i <= bays.length; i++) {
    const a = i ? bays[i - 1][1] : 0, b = i < bays.length ? bays[i][0] : len, t = D(Math.max(i ? side.top(i - 1) : 0, i < bays.length ? side.top(i) : 0)) + 1.1 + lift((a + b) / 2);
    k.wbox('stone', w, a, b, LOW, t, -DEEP, 0, WALL, 'b');
    if (near) for (const s of [a, b]) if (s > 0.1 && s < len - 0.1) k.panel('stone', w, s - 0.012, s + 0.012, D(1) - LIP, t - 0.02, 0.008, WALL, 0.5);
  }
  bays.forEach(([a, b], i) => {
    const la = lift(a), lb = lift(b), top = side.top(i);
    for (let n = 1; n <= top; n++) span(k, 'stone', w, a, b, [D(n) - LIP + la, D(n) - LIP + lb], [D(n) + 1.1 + la, D(n) + 1.1 + lb], -0.42, -0.015, WALL, n === top ? 'stone' : 'copper');
    if (i === side.solid) {
      for (let n = 0; n < top; n++) { const at = (s: number, y: number): V3 => { const [u, v] = along(w, s, -0.3); return [u, y + lift(s), v]; }; k.quad('stone', at(a, n ? D(n) + 1 : LOW - P), at(b, n ? D(n) + 1 : LOW - P), at(b, D(n + 1)), at(a, D(n + 1)), WALL, 0.97); if (near && n) for (const t of [0.33, 0.66]) { const s = a + (b - a) * t, [u0, v0] = along(w, s - 0.012, -0.29), [u1, v1] = along(w, s + 0.012, -0.29); k.quad('stone', [u0, D(n) + 1.1 + la, v0], [u1, D(n) + 1.1 + la, v1], [u1, D(n + 1) - LIP + la, v1], [u0, D(n + 1) - LIP + la, v0], WALL, 0.6); } }
      return;
    }
    if (near) for (let n = 0; n < top; n++) for (const hi of [0, 1]) for (const r of [0, 1]) { // rounded corners
      if (!n && !hi) continue;
      const s = r ? b : a, d = r ? -0.2 : 0.2, y = (hi ? D(n + 1) - LIP : D(n) + 1.1) + lift(s), e = hi ? -0.2 : 0.2, pt = (p: number, q: number, o: number): V3 => { const [u, v] = along(w, p, o); return [u, q, v]; };
      const tri: V3[] = [pt(s, y, -0.012), pt(s + d, y, -0.012), pt(s, y + e, -0.012)]; k.poly('stone', (r === 1) === (hi === 1) ? tri : tri.reverse(), WALL);
      const A = pt(s + d, y, -0.012), B = pt(s, y + e, -0.012), A2 = pt(s + d, y, -0.42), B2 = pt(s, y + e, -0.42); if ((r === 1) === (hi === 1)) k.quad('stone', A, A2, B2, B, WALL, 0.9); else k.quad('stone', B, B2, A2, A, WALL, 0.9);
    }
    if (near) for (let n = 1; n < top; n++) for (const h of [1.3, 1.5]) { const [u0, v0] = along(w, a, -0.5), [u1, v1] = along(w, b, -0.5); tube(k, [u0, D(n) + h + la, v0], [u1, D(n) + h + lb, v1], 0.012, 3, 0x8d9193); }
    if (i === side.gate) { // way in and out at the back, under a deep beam
      for (const [p, q] of [[a, a + 0.3], [b - 0.3, b]]) k.wbox('stone', w, p, q, LOW, 2.65, -1.0, -0.12, WALL, 'b');
      k.wbox('stone', w, a - 0.06, b + 0.06, 2.62, D(1) - 0.16, -0.5, 0.01, WALL);
      if (near) { lettering(k, w, a + (b - a) * 0.24, 2.82, 'EXIT', 0.2, 0x3b3e42, 0.03, 0.17); lettering(k, w, a + (b - a) * 0.75, 2.82, 'ENTRANCE', 0.2, 0x3b3e42, 0.03, 0.17); for (const [p, q] of [[0.05, 0.47], [0.53, 0.97]]) k.wbox('stone', w, a + (b - a) * p, a + (b - a) * q, 2.38, 2.5, -0.62, -0.58, 0x767b80); }
      return;
    }
    // ground floor: gates of white bars over a low wall, two ways for cars on Bancroft Way
    if (side.doors?.includes(i)) {
      for (const [p, q] of [[a, a + 0.45], [b - 0.45, b]]) k.wbox('stone', w, p, q, LOW, D(1) - LIP, -1.1, -0.3, WALL, 'b');
      k.wbox('stone', w, a + 0.45, b - 0.45, 2.72, 2.95, -0.75, -0.62, STEEL);
      if (near) k.upPoly('stone', [[along(w, a)[0], 0.02, along(w, a)[1]], [along(w, b)[0], 0.02, along(w, b)[1]], [along(w, b, -1.2)[0], 0.02, along(w, b, -1.2)[1]], [along(w, a, -1.2)[0], 0.02, along(w, a, -1.2)[1]]], FLOOR);
      if (i === 2 && near) for (let y = 0.1; y < 2.7; y += 0.13) k.panel('stone', w, a + 0.5, b - 0.5, y, y + 0.03, -0.8, 0xb4b8b8);
      return;
    }
    const base = 0.12, hi = D(1) - LIP, at = (s: number, y: number, o: number): V3 => { const [u, v] = along(w, s, o); return [u, y + lift(s), v]; };
    span(k, 'stone', w, a, b, [LOW - P, LOW - P], [base + la, base + lb], -0.42, -0.1, WALL);
    if (!near) { k.quad('stone', at(a, base, -0.35), at(b, base, -0.35), at(b, hi, -0.35), at(a, hi, -0.35), 0x8a8b88); return; }
    for (const y of [base + 0.04, hi - 0.12]) { const p = at(a, y, -0.33), q = at(b, y, -0.33); tube(k, p, q, 0.035, 4, BAR); }
    for (let s = a + 0.1; s < b; s += 0.19) k.quad('stone', at(s, base, -0.32), at(s + 0.07, base, -0.32), at(s + 0.07, hi, -0.32), at(s, hi, -0.32), BAR);
    for (const s of [a + 0.06, (a + b) / 2, b - 0.06]) tube(k, at(s, base, -0.33), at(s, hi, -0.33), 0.06, 4, BAR);
  });
}

/** Curved posts with wires on top of the outer walls. */
function net(k: HallKit, a: UV, b: UV, ya: number, yb: number, n: number): void {
  const { w, len } = wallAB(a, b), shape = [[0.2, 0], [0.22, 0.7], [0.34, 1.15], [0.56, 1.55], [0.88, 1.85]], P3 = (s: number, j: number): V3 => { const [u, v] = along(w, s, -shape[j][0]); return [u, ya + ((yb - ya) * s) / len + shape[j][1], v]; };
  for (let i = 0; i <= n; i++) for (let j = 0; j < 4; j++) tube(k, P3(0.2 + ((len - 0.4) * i) / n, j), P3(0.2 + ((len - 0.4) * i) / n, j + 1), 0.062, 3, POST);
  if (!k.detail) for (let j = 1; j < 5; j++) tube(k, P3(0.2, j), P3(len - 0.2, j), 0.012, 3, 0x9da2a4);
}

const BODY = [[-2.2, 0.32], [2.2, 0.32], [2.26, 0.64], [1.15, 0.92], [-2.18, 0.97]], CABIN = [[-1.95, 0.95], [1.2, 0.9], [0.42, 1.42], [-1.4, 1.46]];
/** A parked car, as simple as the ones in the streets seen from a distance: body, dark glass, roof, wheels. */
function car(k: HallKit, u: number, v: number, y: number, id: number): void {
  const c = [0xe4e5e6, 0x9ea3a8, 0x2e3338, 0xc9ccce, 0x5a6672, 0x7b2a2a, 0x2f4668, 0x6f7a6c][Math.floor(hash(id, 3) * 8)], f = hash(id, 5) > 0.5 ? 1 : -1;
  const shape = (pts: number[][], z0: number, z1: number, col: number, roof?: number): void => {
    const p = pts.map(([a, h]) => [u + f * a, y + h]); if (f < 0) p.reverse();
    const n = p.length, hi = Math.max(...p.map((q) => q[1])) - 0.06, z = (q: number[]): number => (q[1] >= hi && roof !== undefined ? z1 : z0);
    k.poly('stone', p.map((q): V3 => [q[0], q[1], v + z(q)]), col); k.poly('stone', p.map((q): V3 => [q[0], q[1], v - z(q)]).reverse(), col);
    for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; if (a[1] < y + 0.4 && b[1] < y + 0.4) continue; k.quad('stone', [a[0], a[1], v - z(a)], [b[0], b[1], v - z(b)], [b[0], b[1], v + z(b)], [a[0], a[1], v + z(a)], roof !== undefined && a[1] >= hi && b[1] >= hi ? roof : col); }
  };
  shape(BODY, 0.88, 0.88, c); shape(CABIN, 0.8, 0.62, 0x1d2226, c);
  if (!k.detail) for (const p of [-1.35, 1.35]) for (const z of [-0.895, 0.895]) { const w: V3[] = Array.from({ length: 8 }, (_, i): V3 => [u + f * p + 0.33 * Math.cos((i * Math.PI) / 4), y + 0.33 + 0.33 * Math.sin((i * Math.PI) / 4), v + z]); k.poly('stone', z > 0 ? w : w.reverse(), 0x17191b); }
}

/** Decks, the ramp on the west side, ribs under the floors, columns in the middle, lamps. */
function decks(k: HallKit): void {
  const near = k.detail === 0, far = k.detail === 2, I = U - 0.4, e0 = 0.4, e1 = L - 0.4, hp = (m: 'stone' | 'copper', p: UV[], y: number, c: number, down = false): void => k.hpoly(m, p, [], y, c, down);
  const box = (u0: number, u1: number, a: number, b: number): UV[] => [[u0, V(a)], [u1, V(a)], [u1, V(b)], [u0, V(b)]];
  for (let n = 0; n <= 8; n++) {
    if (far && n < 7) continue;
    const m = n > 6 ? 'stone' : 'copper', c = n > 6 ? 0xb8b4ab : FLOOR;
    const parts = [n === 8 ? box(0, I, BEAM, e1) : box(0, I, e0, e1), ...(n < 8 ? [box(-I, 0, e0, 7)] : []), ...(n ? [box(-I, 0, 64, e1)] : [box(-I, 0, 40, e1)])];
    for (const p of parts) { hp(n === 7 && p === parts[0] ? 'stone' : m, p, D(n), c); if (n && !far) hp('copper', p, D(n) - 0.14, INNER, true); }
    if (n < 8) {
      const r = (y: number): V3[] => [[-I, D(n) + y, V(7)], [0, D(n) + y, V(7)], [0, D(n + 1) + y, V(64)], [-I, D(n + 1) + y, V(64)]];
      k.upPoly(n === 7 ? 'stone' : 'copper', r(0), c);
      if (!far) k.poly('copper', r(-0.14).reverse(), INNER, 0.95);
    }
    if (n < 8 && !far) { // edge of the ramp along the middle
      const w = wallAB([0, V(64)], [0, V(7)]).w; span(k, n > 6 ? 'stone' : 'copper', w, 0, 57, [D(n + 1) - 0.65, D(n) - 0.65], [D(n + 1) + 0.12, D(n) + 0.12], -0.3, 0.05, WALL, n > 6 ? 'stone' : 'copper');
      if (n) k.box('copper', 0.05, 0.4, D(n) - 0.65, D(n) + 0.06, V(BEAM), V(7), WALL, 't');
      if (near && n > 6) { guard(k, [[-0.1, D(8), V(64)], [-0.1, D(7), V(7)]], 0xa9adae, 1.0, 5, 2.4); guard(k, [[0.3, D(7), V(BEAM)], [0.3, D(7), V(7)]], 0xa9adae, 1.0, 5, 2.4); }
    }
    if (near && n) { // ribs of the precast floors and lamps between them
      for (let e = 1.3, i = 0; e < e1; e += STEP / 5, i++) for (const east of [1, 0]) {
        if (n === 8 && (east ? e < BEAM : e < 7)) continue;
        const slope = !east && e > 7 && e < 64, y = slope ? D(n) + rise(e) : !east && e >= 64 ? D(n) : D(n); if (!east && e >= 64 && n === 0) continue; if (slope && n === 8) continue;
        const u0 = east ? 0.4 : -I, u1 = east ? I : -0.3; k.box('copper', u0, u1, y - 0.66, y - 0.13, V(e) - 0.07, V(e) + 0.07, INNER, 'tew');
        if (i % 5 === 2) for (const t of [0.3, 0.75]) { const u = u0 + (u1 - u0) * t; k.alwaysLit = true; k.hpoly('glass', [[u - 0.22, V(e + 1)], [u + 0.22, V(e + 1)], [u + 0.22, V(e + 1.44)], [u - 0.22, V(e + 1.44)]], [], y - 0.2, 0xffffff, true); k.alwaysLit = false; }
      }
    }
  }
  if (far) { k.box('stone', 0, U, D(7), D(8) + 1.1, V(BEAM) - 0.3, V(BEAM) + 0.3, WALL, 'b'); return; }
  for (let i = 0; i < 9; i++) { const e = LONG[i][1] + COL / 2; k.box('copper', -0.3, 0.3, LOW, D(7), V(e) - 0.3, V(e) + 0.3, WALL, 'bt'); if (e > BEAM - 1 || i % 2) k.box('stone', -0.3, 0.3, D(7), e > BEAM - 1 ? D(8) : D(7) + 1.1, V(e) - 0.3, V(e) + 0.3, WALL, 'b'); }
  // beam where the top deck stops over the drive, and its wall
  k.box('stone', 0.3, U - 0.75, D(8) - 0.9, D(8) + 1.1, V(BEAM) - 0.22, V(BEAM) + 0.22, WALL); k.box('stone', -0.4, 0.4, D(7), D(8) + 1.1, V(BEAM) - 0.4, V(BEAM) + 0.4, WALL);
  for (let n = 0; n < 8; n++) for (let j = 0; j < (n > 6 ? 9 : near ? 5 : 0); j++) { const b = Math.floor(hash(n, j, 1) * 14), e = 9 + b * 2.7 + (n > 6 ? 0 : 1), side = hash(n, j, 2); car(k, side < 0.6 ? U - 3.4 : 3.1, V(e), D(n), n * 20 + j); }
  // bays painted on the top decks
  const line = (u0: number, u1: number, e: number): void => { const y = (u: number) => (u < 0 ? D(7) + rise(e) : e > BEAM ? D(8) : D(7)) + 0.012; k.upPoly('stone', [[u0, y(u0), V(e)], [u1, y(u0), V(e)], [u1, y(u0), V(e + 0.12)], [u0, y(u0), V(e + 0.12)]], 0xe9e8e3); };
  for (let e = 8; e < 62; e += 2.7) { line(U - 5.9, U - 0.9, e); if (e < BEAM - 2) line(0.7, 5.6, e); line(-U + 0.9, -U + 5.9, e); line(-5.6, -0.5, e); }
}

function towers(k: HallKit): void {
  const near = k.detail === 0, far = k.detail === 2, a = LONG[8][0] - 0.4, b = LONG[8][1] + 0.5;
  k.box('stone', -U + 0.35, -U + 5.0, D(1), T + 9.0, V(b), V(a), WALL, 'b'); k.box('stone', -U + 0.7, -U + 4.65, T + 8.98, T + 9.0, V(b - 0.35), V(a + 0.35), 0xa7a6a1, 'b');
  if (near) for (const y of [T + 5.4, T + 7.4]) k.panel('stone', wallAB([-U + 0.35, V(b)], [-U + 0.35, V(a)]).w, 0, b - a, y, y + 0.03, 0.01, WALL, 0.6);
  // lobby of the lifts on the top deck
  k.box('stone', -U + 5.0, -U + 8.2, D(8) + 2.85, D(8) + 3.2, V(b + 0.3), V(a + 0.6), 0x3b3f43); k.box('stone', -U + 5.0, -U + 7.7, D(8), D(8) + 2.85, V(b - 0.3), V(a + 1.2), 0x2b2e31, 'b');
  const lw = wallAB([-U + 7.7, V(a + 1.2)], [-U + 7.7, V(b - 0.3)]); k.alwaysLit = true; k.panel('glass', lw.w, 0.3, 1.9, D(8) + 0.1, D(8) + 2.6, 0.03, 0xffffff); k.panel('glass', lw.w, 2.4, lw.len - 0.3, D(8) + 0.1, D(8) + 2.6, 0.03, 0xffffff); k.alwaysLit = false;
  if (near) for (let n = 1; n < 8; n++) { const w = wallAB([-U + 5.03, V(a)], [-U + 5.03, V(b)]).w; k.panel('copper', w, 0, b - a, D(n + 1) - P + 0.02, D(n + 1) - 0.7, 0, 0xb5391f); for (const s of [1.1, 3.4]) k.panel('copper', w, s, s + 1.3, D(n + 1) - P + 0.02, D(n + 1) - P + 2.2, 0.02, 0xa9adb0); }
  // poles on the top deck
  if (!far) for (const i of [2, 4, 6]) { const e = LONG[i - 1][1] + COL / 2, y = D(7) + 1.1; k.column('stone', 0, V(e), y, y + 5.2, 0.09, 0.06, 0x8f9497, 6); k.box('stone', -0.75, 0.75, y + 5.1, y + 5.2, V(e) - 0.16, V(e) + 0.16, 0x7d8285); }
  if (far) return;
  // steel stairs in the south-west and north-west corners
  for (const [ea, eb, n0, n1] of [[1.1, 4.3, 0, 7], [L - 4.3, L - 1.1, 1, 8]] as const) for (let n = n0; n < n1; n++) {
    const u0 = -U + 2.1, u1 = -U + 6.6, mid = (ea + eb) / 2, half = D(n) + P / 2, f = (p: number, q: number, e: number, g: number, y0: number, y1: number): void => {
      if (near) flight(k, [[p, V(e)], [p, V(g)]], [[q, V(e)], [q, V(g)]], y0, y1, 9, 0x4c5155);
      for (const s of [e, g]) { const c: V3[] = [[p, y0 - 0.28, V(s)], [q, y1 - 0.28, V(s)], [q, y1 + 0.06, V(s)], [p, y0 + 0.06, V(s)]]; k.poly('stone', c, STEEL); k.poly('stone', c.slice().reverse(), STEEL); }
      const un: V3[] = [[p, y0 - 0.2, V(e)], [q, y1 - 0.2, V(e)], [q, y1 - 0.2, V(g)], [p, y0 - 0.2, V(g)]]; k.poly('stone', un, STEEL); k.poly('stone', un.slice().reverse(), STEEL);
      if (near) guard(k, [[p, y0, V(e)], [q, y1, V(e)]], STEEL, 1.0, 2, 1.6);
    };
    f(u1, u0, ea, mid - 0.1, D(n), half); f(u0, u1, mid + 0.1, eb, half, D(n + 1)); k.box('stone', -U + 0.8, u0, half - 0.28, half, V(eb), V(ea), STEEL, '');
  }
}

function outside(k: HallKit, ctx: LandmarkCtx, g: (u: number, v: number) => number): void {
  const near = k.detail === 0, s = SIDES[0].w, w = SIDES[3].w;
  // nets: south, east in two steps, north, west up the ramp
  if (k.detail < 2) { net(k, [-U, L / 2], [U, L / 2], T, T, 12); net(k, [U, L / 2], [U, V(BEAM - 0.7)], T, T, 14); net(k, [U, V(BEAM + 0.6)], [U, -L / 2], T + P, T + P, 6); net(k, [U, -L / 2], [-U, -L / 2], T + P, T + P, 12); net(k, [-U, V(LONG[8][0] - 0.6)], [-U, V(7)], T + rise(LONG[8][0] - 0.6), T, 15); net(k, [-U, V(7)], [-U, L / 2], T, T, 2); }
  if (!near) return;
  lettering(k, s, (FRONT[1][0] + FRONT[1][1]) / 2, D(1) - LIP + 0.28, 'EXIT', 0.3, 0x3b3e42, 0.02, 0.15); lettering(k, s, (FRONT[2][0] + FRONT[2][1]) / 2, D(1) - LIP + 0.28, 'ENTRANCE', 0.3, 0x3b3e42, 0.02, 0.15);
  // planter round the south-west corner with the name of the garage, shrubs along the walls
  const ring: UV[] = [along(s, 6.6, 0.1), along(s, 6.6, 2.5), along(s, -1.6, 2.5), along(w, L - 4, 2.3), along(w, L - 4, 0.1)], y = Math.max(...ring.map(([a, b]) => g(a, b))) + 0.32;
  for (let i = 0; i + 1 < ring.length; i++) { const e = wallAB(ring[i + 1], ring[i]); k.wbox('stone', e.w, 0, e.len, LOW, y, -0.2, 0, 0x8f8d88, 'b'); } k.hpoly('stone', [...ring, [-U, L / 2] as UV], [], y - 0.06, BED);
  k.wbox('stone', s, 3.72, 4.08, y - 0.1, y + 0.55, 0.45, 1.55, 0x9b9a96, 'b'); k.wbox('stone', s, 3.78, 4.02, y + 0.55, y + 2.5, 0.5, 1.5, 0x1f3a66);
  for (const [p, o0, o1] of [[3.78, 0.5, 1.5], [4.02, 1.5, 0.5]]) { const q = wallAB(along(s, p, o0), along(s, p, o1)); for (const [t, h] of [['BANCROFT', 2.1], ['PARKING', 1.86]] as const) lettering(k, q.w, 0.5, y + h, t, 0.13, 0xe9eaea, 0.015, 0.15); }
  lampPost(k, ctx, ...along(s, -0.7, 1.1), y - 0.1, true);
  for (let i = 0; i < 9; i++) { const [a, b] = along(s, -1.2 + i * 0.9, 0.7 + 1.3 * hash(i, 4)); if (i === 5) continue; k.bush(a, b, y + 0.12, 0.28 + 0.15 * hash(i, 9), i % 2 ? 0x5f7d3f : 0x78924a, 0.85, 1); }
  for (let i = 0; i < 16; i++) { const p = FRONT[3][0] + i * 1.15 + 0.4 * hash(i, 1); if (p > W - 0.5) break; const [a, b] = along(s, p, 1.0 + 1.4 * hash(i, 2)); k.bush(a, b, g(a, b) + 0.12, 0.34 + 0.2 * hash(i, 3), i % 3 ? 0x5f7d3f : 0x86994f, 0.85, 1); }
  for (let i = 0; i < 26; i++) { const p = 11 + i * 2.1 + hash(i, 6), [a, b] = along(w, p, 0.9 + 0.9 * hash(i, 7)); if (p > L - 6) break; k.bush(a, b, g(a, b) + 0.12, 0.36 + 0.22 * hash(i, 8), i % 3 ? 0x5a7a3d : 0x7f9549, 0.85, 1); }
}

/** The kit's materials with the inside of the garage in a copy: in the shade by day, warm at night when its lamps are on. */
function lit(ctx: LandmarkCtx, glow: { value: number }): HallMats {
  const base = hallMaterials(ctx), src = base.stone as THREE.MeshStandardMaterial, m = src.clone(), before = src.onBeforeCompile;
  m.vertexColors = true; m.name = 'landmark lit decks';
  m.onBeforeCompile = function (this: THREE.Material, s, r) {
    before.call(this, s, r); s.uniforms.uGlow = glow;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlow;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.5;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += (0.2 + 1.9 * diffuseColor.rgb) * vec3(1.0, 0.7, 0.36) * uGlow * (0.62 - 0.38 * normalize(vLmNormal).y);');
  };
  m.customProgramCacheKey = () => `${src.customProgramCacheKey()}-lit-decks`;
  return { ...base, copper: m };
}

const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
const garage: Landmark = {
  id: 'bancroft-parking',
  name: 'Bancroft Parking Structure',
  replaces: ['w24025044'],
  views: [
    { name: 'Corner on Bancroft Way', pos: at3(38, 5.6, 58), target: at3(8, 10, 20) },
    { name: 'Entrance', pos: at3(-9, 2.6, 60), target: at3(-7, 4, 35) },
    { name: 'From Hearst Gymnasium', pos: at3(-46, 3.6, 46), target: at3(-18, 11, 4) },
    { name: 'Top deck', pos: at3(12, D(7) + 2, 28), target: at3(-4, D(8) + 1, -20) },
  ],
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE, glow = { value: 0 };
    const lod = buildLevels('bancroft-parking', F, 41, lit(ctx, glow), (k) => { for (const s of SIDES) frame(k, s); decks(k); towers(k); outside(k, ctx, g); }, 50, 240), s = new Solids(ctx, new HallKit(F));
    lod.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).name === 'landmark lit decks') m.onBeforeRender = () => { const n = ctx.env.night; glow.value = 0.7 * Math.min(1, Math.max(0, (n - 0.15) / 0.5)); }; });
    // outer walls: closed for people except at the two drives
    const lo = LOW - 1, t = 0.5, d0 = FRONT[1][0] - U + 0.45, d1 = FRONT[1][1] - U - 0.45, d2 = FRONT[2][0] - U + 0.45, d3 = FRONT[2][1] - U - 0.45, H = L / 2;
    s.box(-U, d0, H - t, H, lo, T); s.box(d1, d2, H - t, H, lo, T); s.box(d3, U, H - t, H, lo, T); s.box(d0, d1, H - t, H, D(1) - LIP, T); s.box(d2, d3, H - t, H, D(1) - LIP, T);
    s.box(U - t, U, V(BEAM), H, lo, T); const [g0, g1] = [LONG[8][0] + 0.3, LONG[8][1] - 0.3]; s.box(U - t, U, V(g0), V(BEAM), lo, T + P); s.box(U - t, U, -H, V(g1), lo, T + P); s.box(U - t, U, V(g1), V(g0), 2.62, T + P); s.box(-U, U, -H, -H + t, lo, T + P);
    for (const [a, b] of [[0, 7], [7, 21], [21, 35], [35, 50], [50, 64], [64, L]]) s.box(-U, -U + t, V(b), V(a), lo, T + rise((a + b) / 2));
    s.box(-U + 0.35, -U + 5, V(LONG[8][1] + 0.5), V(LONG[8][0] - 0.4), 0, T + 9); s.box(0, U - t, V(BEAM) - 0.2, V(BEAM) + 0.2, D(8) - 0.9, D(8) + 1.1); s.box(-U + 5, -U + 7.7, V(LONG[8][1] + 0.2), V(LONG[8][0] + 0.8), D(8), D(8) + 3.2);
    for (let i = 0; i < 9; i++) { const e = LONG[i][1] + COL / 2; s.box(-0.3, 0.3, V(e) - 0.3, V(e) + 0.3, LOW, i > 5 ? D(8) : D(7) + 1); }
    // decks, ramp and stairs to walk on
    const walk = new HallKit(F), up = (p: V3[]) => walk.upPoly('tile', p, 0xffffff), flat = (u0: number, u1: number, a: number, b: number, y: number) => up([[u0, y, V(a)], [u1, y, V(a)], [u1, y, V(b)], [u0, y, V(b)]]), I = U - 0.4;
    for (let n = 0; n <= 8; n++) {
      flat(0, I, n === 8 ? BEAM : 0.4, L - 0.4, D(n)); if (n < 8) { flat(-I, 0, 4.4, 7, D(n)); flat(-U + 6.6, 0, 0.4, 4.4, D(n)); up([[-I, D(n), V(7)], [0, D(n), V(7)], [0, D(n + 1), V(64)], [-I, D(n + 1), V(64)]]); } if (n) { flat(-I, 0, 64, L - 4.4, D(n)); flat(-U + 6.6, 0, L - 4.4, L - 0.4, D(n)); }
    }
    for (const [ea, eb, n0, n1] of [[1.1, 4.3, 0, 7], [L - 4.3, L - 1.1, 1, 8]] as const) for (let n = n0; n < n1; n++) { const a = -U + 2.1, b = -U + 6.6, m = (ea + eb) / 2, h = D(n) + P / 2; up([[b, D(n), V(ea)], [b, D(n), V(m)], [a, h, V(m)], [a, h, V(ea)]]); up([[a, h, V(m)], [a, h, V(eb)], [b, D(n + 1), V(eb)], [b, D(n + 1), V(m)]]); flat(-U + 0.6, a, ea, eb, h); }
    s.walk(walk, 'bancroft-parking-decks');
    for (const [u, e] of [[-9.5, 2.2], [-3.4, 2.2], [9, 2.2]] as const) ctx.addLamp(F.x(u, V(e)), BASE + D(1) - 0.05, F.z(u, V(e)), { intensity: 0.9 });
    return lod;
  },
};
export default garage;
