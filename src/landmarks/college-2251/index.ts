/**
 * 2251 College Building, the brick fraternity house of 1910 that is now the Archaeological Research Facility: a tiled hip roof on wooden brackets,
 * five windows over a white string course, a loggia of three white arches and brick steps down to College Avenue.
 *
 * Sources, all looked at:
 * - Campus access page (dac.berkeley.edu, "Archaeological Research Facility"): its three photographs. The front from the steps is measured against the
 *   heights of the lidar (arches 2.5 wide every 3.1 m, side windows 8.4 m from the middle); the corner from the south-west; the north side with its ramp.
 * - House built for Zeta Psi in 1910: campus news release of 6 June 1996. Steps and entrance: OpenStreetMap ways 1309152872 and 1309152856.
 * - Eaves 9.15 and ridge 12.6 over the ground at 102.3, chimneys 12.6, flat wings 8.6 with a pale hip between them, the flight: USGS lidar 2021; NAIP aerial.
 * The south side repeats the north one. No photograph shows the east wing: its walls carry plain windows at the floors' heights.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, archRing, buildLevels, type UV, type V3, type WallRef } from '../halls/kit';
import { BRICKS } from '../campus/parts';
import { medallion } from '../halls/classic';
import { along, tube } from '../newer/parts';
import { edges, facade, roofDeck } from '../north/flat';
import { at as on, envelope, flight, layRoof, pE, pN, pS, pW, rect, roofSolids, type Face, type Wing } from '../north/parts';
import { patterned } from '../north/pattern';

const BASE = 102.34;
export const F = new Frame(352.22, 203.377, (-4.866 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
type Ground = (u: number, v: number) => number;

const BRICK = 0x97604e, WHITE = 0xdfdbd0, DARK = 0x372d29, TILE = 0xa87159, STEP = 0x8a5f52, RAIL = 0x2e3234, PLASTER = 0xcfc8b8;
/** Walls of the house (west, east, north, south), the wings behind it, the middle of the front. */
const W = { w: -12.3, e: 1.3, n: -11.5, s: 12.4 }, WING = { e: 11.6, n: -10.6, s: 11, top: 8.8, deck: 8.55 }, MID = 0.45;
/** Loggia: its floor, the springing and radius of the arches, their spacing, the back wall, the ceiling. */
export const L = { floor: 1.8, ys: 4.44, r: 1.24, p: 3.12, back: -9.8, top: 5.98, half: 4.99 };
const STRING = 6.58, EAVE = 9.0, SOFFIT = 9.2;
/** Steps from the pavement, the terrace, the two last steps. */
export const STEPS = { foot: -21.2, head: -17, half: 1.9, n: 9, y0: -0.26, y1: 1.36, terrace: 1.42 };
const ROOF: Wing[] = [{ poly: rect(-13.2, 2.2, -12.4, 13.3), planes: [pW(-13.2, 9.12, 0.46), pE(2.2, 9.12, 0.46), pN(-12.4, 9.12, 0.46), pS(13.3, 9.12, 0.46)] }];
const HIP: Wing[] = [{ poly: rect(1.9, 11.9, -4.6, 5.5), planes: [pW(1.9, 8.95, 0.34), pE(11.9, 8.9, 0.34), pN(-4.6, 8.9, 0.34), pS(5.5, 8.9, 0.34)] }];

const round = (f: Face, s: number, y0 = 1.95): void => { f.open({ s0: s - 0.95, s1: s + 0.95, y0, y1: 5.05, arch: true, panes: [4, 4], depth: 0.28 }); f.then(() => { const { k, w } = f; if (k.detail === 2) return; archRing(k, w, s, 4.1, 0.95, 0.28, 0.06, WHITE, k.detail ? 8 : 16); for (const a of [s - 1.23, s + 0.95]) k.wbox('stone', w, a, a + 0.28, y0, 4.1, 0, 0.06, WHITE, 'kb'); }); };
const upper = (f: Face, s: number, balcony = false): void => {
  f.group(s, 1, 0.92, 0, 6.82, 8.25, { panes: [2, 3], t: 0.24, trim: WHITE, depth: 0.2 }); if (balcony) f.then(() => { const { k, w } = f; if (k.detail) return; for (const h of [6.95, 7.35]) k.wbox('stone', w, s - 0.66, s + 0.66, h, h + 0.04, 0.02, 0.3, RAIL, ''); for (let j = 0; j <= 10; j++) k.wbox('stone', w, s - 0.65 + j * 0.13, s - 0.63 + j * 0.13, 6.95, 7.35, 0.27, 0.29, RAIL, 'tbk'); });
};

/** White arches with brick over them, half a metre thick, open to the loggia behind. */
function arcade(k: HallKit, w: WallRef, c: number): void {
  const seg = [12, 7, 4][k.detail], T = 0.5, s0 = c - L.half, s1 = c + L.half, bays = [-1, 0, 1].map((i) => c + i * L.p), P = (s: number, y: number, o: number): V3 => { const [u, v] = along(w, s, o); return [u, y, v]; };
  // brick between the springing and the string course, front and back
  const curve = (x: number): [number, number][] => Array.from({ length: seg + 1 }, (_, i) => { const a = Math.PI * (1 - i / seg); return [x + L.r * Math.cos(a), L.ys + L.r * Math.sin(a)]; }), line: [number, number][] = [[s0, L.ys], ...bays.flatMap(curve), [s1, L.ys]];
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]]; if (b[0] - a[0] < 1e-4) continue;
    k.quad('stucco', P(a[0], a[1], 0), P(b[0], b[1], 0), P(b[0], STRING, 0), P(a[0], STRING, 0), BRICK); k.quad('stone', P(b[0], b[1], -T), P(a[0], a[1], -T), P(a[0], L.top, -T), P(b[0], L.top, -T), PLASTER, 0.9);
    k.quad('stone', P(a[0], a[1], -T), P(b[0], b[1], -T), P(b[0], b[1], 0), P(a[0], a[1], 0), WHITE, 0.82);
  }
  for (const x of bays) { archRing(k, w, x, L.ys, L.r, 0.3, 0.07, WHITE, k.detail ? 8 : 18); if (k.detail < 2) k.wbox('stone', w, x - 0.12, x + 0.12, L.ys + L.r + 0.02, L.ys + L.r + 0.4, 0, 0.14, WHITE, 'k'); }
  for (const x of [c - 1.5 * L.p, c - L.p / 2, c + L.p / 2, c + 1.5 * L.p]) {
    const h = (L.p - 2 * L.r) / 2; k.wbox('stone', w, x - h, x + h, L.floor, L.ys, -T, 0.05, WHITE, 'tb'); if (k.detail === 2) continue;
    k.wbox('stone', w, x - h - 0.07, x + h + 0.07, L.ys - 0.16, L.ys, -T - 0.05, 0.14, WHITE, ''); k.wbox('stone', w, x - h - 0.04, x + h + 0.04, L.ys - 0.34, L.ys - 0.28, -T - 0.03, 0.1, WHITE, ''); k.wbox('stone', w, x - h - 0.06, x + h + 0.06, L.floor, L.floor + 0.22, -T - 0.04, 0.12, WHITE, 'b');
  }
  if (!k.detail) for (const x of [c - L.p / 2, c + L.p / 2]) medallion(k, w, x, 6.05, 0.26, WHITE, WHITE, 0.02);
  // inside: floor, ceiling, plastered walls, the dark doors, lanterns
  const D = L.back - W.w; k.quad('stone', P(s0, L.top, -D), P(s1, L.top, -D), P(s1, L.top, -T), P(s0, L.top, -T), PLASTER, 0.75); k.upPoly('stone', [P(s0, L.floor, -D), P(s1, L.floor, -D), P(s1, L.floor, 0.25), P(s0, L.floor, 0.25)], STEP);
  k.quad('stone', P(s0, L.floor, 0), P(s0, L.floor, -D), P(s0, L.top, -D), P(s0, L.top, 0), PLASTER, 0.85); k.quad('stone', P(s1, L.floor, -D), P(s1, L.floor, 0), P(s1, L.top, 0), P(s1, L.top, -D), PLASTER, 0.85);
  const b: WallRef = { p0: along(w, s0, -D), dir: w.dir }, m = L.half;
  facade(k, { w: b, len: 2 * m }, [{ y0: L.floor, y1: L.top, color: PLASTER }], { frame: DARK, depth: 0.12 }, (f) => { f.open({ s0: m - 0.7, s1: m + 0.7, y0: L.floor + 0.02, y1: 4.3, fill: 'door', doorColor: DARK, depth: 0.12 }); for (const d of [-L.p, L.p]) f.open({ s0: m + d - 0.62, s1: m + d + 0.62, y0: L.floor + 0.05, y1: 4.1, panes: [2, 4], depth: 0.12 }); });
  if (k.detail === 2) return;
  for (const d of [-0.85, 0.7]) k.wbox('stone', b, m + d, m + d + 0.15, L.floor, 4.3, 0, 0.08, DARK, 'kb'); k.wbox('stone', b, m - 1, m + 1, 4.3, 4.52, 0, 0.2, DARK, 'k'); k.quad('stone', P(s0 + m - 1, 4.52, 0.16 - D), P(s0 + m + 1, 4.52, 0.16 - D), P(s0 + m, 4.95, 0.16 - D), P(s0 + m, 4.95, 0.16 - D), DARK);
  for (const x of bays) { const [u, v] = along(w, x, -1.3); k.alwaysLit = true; k.column('glass', u, v, 4.75, 5.15, 0.09, 0.13, 0xffffff, 6); k.alwaysLit = false; k.column('metal', u, v, 5.15, 5.3, 0.16, 0.03, RAIL, 6); tube(k, [u, 5.3, v], [u, L.top, v], 0.012, 3, RAIL); }
}

function house(k: HallKit, g: Ground): void {
  const near = k.detail < 2, ring: UV[] = [[W.w, W.s], [W.e, W.s], [W.e, W.n], [W.w, W.n]], o = { frame: DARK, blinds: 0.25, blindColor: 0xd6d1c4, depth: 0.24 };
  for (const e of edges(ring)) {
    const { w, len, i } = e, c = len / 2 + (i === 3 ? MID - (W.n + W.s) / 2 : 0), shift = (s: number): WallRef => ({ p0: along(w, s, 0), dir: w.dir });
    facade(k, e, [{ y0: STRING, y1: SOFFIT, color: BRICK, mat: 'stucco' }], o, (f) => { if (i === 3) for (const d of [-8.1, -L.p, 0, L.p, 8.1]) upper(f, c + d, Math.abs(d) > 5); if (i === 0 || i === 2) for (const d of [-4.8, 4.5]) upper(f, c + d); });
    if (i === 1) { k.wall(w, len, -0.6, STRING, [], { color: BRICK, mat: 'stucco' }); continue; }
    if (i === 3) {
      const a = c - L.half; for (const [s0, l] of [[0, a], [c + L.half, len - c - L.half]]) facade(k, { w: shift(s0), len: l }, [{ y0: -0.5, y1: STRING, color: BRICK, mat: 'stucco' }], o, (f) => round(f, s0 ? c + 8.4 - s0 : c - 8.4));
      arcade(k, w, c); if (near) for (const s of [c - 5.7, c + 5.25]) { const [u, v] = along(w, s, 0.09); tube(k, [u, 1.4, v], [u, 9, v], 0.055, k.detail ? 4 : 6, DARK); }
    } else {
      facade(k, e, [{ y0: -0.5, y1: STRING, color: BRICK, mat: 'stucco' }], o, (f) => { for (const u of [-10.1, -1.2]) round(f, i === 0 ? u - W.w : W.e - u); });
      // chimney breast
      const s = i === 0 ? -5.5 - W.w : W.e + 5.5; k.wbox('stucco', w, s - 1.35, s + 1.35, -0.5, SOFFIT, 0, 0.38, BRICK, 'kb');
    }
    if (!near) continue;
    const base: [number, number][] = i === 3 ? [[0, c - L.half], [c + L.half, len]] : [[0, len]];
    for (const [a, b] of base) k.wbox('stone', w, a - 0.06, b + (b === len ? 0.06 : 0), 1.72, 1.94, 0, 0.07, WHITE, 'k');
    if (i !== 3) { const s = i === 0 ? -5.5 - W.w : W.e + 5.5; k.wbox('stone', w, s - 1.42, s + 1.42, 1.72, 1.94, 0, 0.45, WHITE, 'k'); }
    k.wbox('stone', w, -0.08, len + 0.08, STRING, 6.8, 0, 0.09, WHITE, 'k');
  }
  // roof: tiles on a boarded eave with brackets, two chimneys
  const faces = envelope(ROOF); for (const f of faces) k.slope(f.poly.map(([u, v]): V3 => [u, on(f.plane, u, v), v]), TILE, 0.3);
  const R = ROOF[0].poly, y = on(ROOF[0].planes[0], -13.2, 0), q: UV[] = [[-13.2, 13.3], [2.2, 13.3], [2.2, -12.4], [-13.2, -12.4]], peak = 9.12 + 7.7 * 0.46;
  q.forEach((p, i) => { const r = q[(i + 1) % 4], m = ring[i], n = ring[(i + 1) % 4], V = (a: UV, h: number): V3 => [a[0], h, a[1]]; k.quad('stone', V(p, y - 0.14), V(r, y - 0.14), V(r, y), V(p, y), DARK); k.quad('stone', V(m, SOFFIT + 0.02), V(n, SOFFIT + 0.02), V(r, y - 0.14), V(p, y - 0.14), 0x4b3c33); });
  if (near) { const r0: V3 = [-5.5, peak, -4.7], r1: V3 = [-5.5, peak, 5.6]; k.cap(r0, r1, TILE); for (const [p, r] of [[R[0], r0], [R[1], r0], [R[2], r1], [R[3], r1]] as [UV, V3][]) k.cap([p[0], y, p[1]], r, TILE); }
  if (!k.detail) for (const { w, len } of edges(ring)) for (let s = 0.4; s < len; s += 0.92) k.wbox('stone', w, s - 0.07, s + 0.07, EAVE - 0.06, SOFFIT, 0, 0.78, 0x56463b, 'kt');
  for (const v of [-10.75, 11.85]) { k.box('stucco', -6.7, -4.3, 9.4, 12.35, v - 0.75, v + 0.75, BRICK, 'b'); if (near) k.box('stone', -6.82, -4.18, 12.35, 12.6, v - 0.87, v + 0.87, WHITE, ''); }
  // wings behind, flat on either side of a pale hip
  const N: UV[] = [[W.e, WING.s], [WING.e, WING.s], [WING.e, WING.n], [W.e, WING.n]], gy = (e: { w: WallRef }, s: number): number => g(...along(e.w, s, 0.6));
  for (const e of edges(N)) { if (e.i === 3) continue; const n = Math.round(e.len / 3.4); facade(k, e, [{ y0: -0.3, y1: WING.top, color: BRICK, mat: 'stucco' }], { ...o, ground: (s) => gy(e, s) }, (f) => { for (let j = 0; j < n; j++) for (const [a, b] of [[2.9, 4.9], [6.5, 8]]) f.group(((j + 0.5) * e.len) / n, 1, 1.05, 0, a, b, { panes: [2, 3], t: 0.2, trim: WHITE }); }); if (near) k.ledge(e.w, 0, e.len, WING.top - 0.2, WING.top, 0.08, WHITE); }
  roofDeck(k, N, WING.deck, WING.top, 0xa07769, WHITE, 0.25); layRoof(k, HIP, envelope(HIP), { color: 0xc6c9c8, lay: 'flat', fascia: 0.18, fasciaColor: 0xb5b8b7, soffitColor: 0x8d8f8e });
}

/** Rail on the outer edge of the ramp along the north wall. */
function ramp(k: HallKit, g: Ground): void {
  if (k.detail) return; const v = -13.5, us = [-13, -10.6, -8.2, -5.8, -3.4, -1], top = (u: number): V3 => [u, g(u, v) + 0.95, v];
  us.forEach((u, i) => { tube(k, [u, g(u, v) - 0.1, v], top(u), 0.02, 4, RAIL); if (i) for (const d of [0, 0.5]) { const a = top(us[i - 1]), b = top(u); tube(k, [a[0], a[1] - d, a[2]], [b[0], b[1] - d, b[2]], d ? 0.014 : 0.022, 4, RAIL); } });
}

/** Terrace, the brick flight with its rails and the two steps to the loggia. */
function approach(k: HallKit, solids?: Solids): void {
  const S = STEPS, a = MID - S.half, b = MID + S.half, t0 = MID - 4.9, t1 = MID + 4.9, x = W.w - 0.25;
  flight(k, [[S.foot, a], [S.foot, b]], [[S.head, a], [S.head, b]], S.y0, S.y1, S.n, STEP, solids); flight(k, [[x - 0.7, t0], [x - 0.7, t1]], [[x, t0], [x, t1]], S.terrace, L.floor, 2, STEP, solids);
  if (solids) { solids.box(S.head, x - 0.7, t0, t1, 0, S.terrace); return; }
  k.box('stone', S.head, x - 0.7, 0.3, S.terrace, t0, t1, STEP, 'b'); if (k.detail === 2) return;
  const run = (S.y1 - S.y0) / (S.head - S.foot);
  for (const v of [a - 0.17, b + 0.17]) {
    const P = (u: number, h: number, d: number): V3 => [u, h, v + d], h0 = S.y0 + 0.16, h1 = S.y1 + 0.22; k.upPoly('stone', [P(S.foot, h0, -0.17), P(S.head, h1, -0.17), P(S.head, h1, 0.17), P(S.foot, h0, 0.17)], 0x9a6d5f); for (const d of [-0.17, 0.17]) { const q: V3[] = [P(S.foot, h0 - 0.9, d), P(S.head, h1 - 1.4, d), P(S.head, h1, d), P(S.foot, h0, d)]; if (d < 0) q.reverse(); k.quad('stone', q[0], q[1], q[2], q[3], BRICK); } k.quad('stone', P(S.foot, h0 - 0.9, -0.17), P(S.foot, h0 - 0.9, 0.17), P(S.foot, h0, 0.17), P(S.foot, h0, -0.17), BRICK);
    const r = (u: number, up: number): V3 => [u, S.y0 + run * (u - S.foot) + up, v]; tube(k, r(S.foot - 0.1, 1), r(S.head + 0.1, 1), 0.024, 4, RAIL); tube(k, r(S.head + 0.1, 1), [S.head + 1.1, S.terrace + 0.95, v], 0.024, 4, RAIL); for (const u of [S.foot, (S.foot + S.head) / 2, S.head, S.head + 1.1]) tube(k, u > S.head ? [u, S.terrace, v] : r(u, 0.1), u > S.head ? [u, S.terrace + 0.95, v] : r(u, 1), 0.02, 4, RAIL);
  }
  k.box('stone', -16.8, -14.7, S.terrace, S.terrace + 0.48, t0 + 0.1, t0 + 0.55, 0xc9b79f, 'b'); k.box('stone', -16.8, -14.7, S.terrace, S.terrace + 0.48, b + 0.6, b + 1.05, 0xc9b79f, 'b');
}

const lm: Landmark = {
  id: 'college-2251',
  name: '2251 College Building',
  replaces: ['w109191426'],
  views: [{ name: '2251 College, the loggia', pos: at(-24, 1.1, 1.5), target: at(-12.3, 5.2, 0.4) }],
  clearTrees: [{ x: F.x(-19, MID), z: F.z(-19, MID), r: 2.2 }], clearProps: [{ x: F.x(-18.5, MID), z: F.z(-18.5, MID), r: 3.4 }, { x: F.x(-14.8, MID), z: F.z(-14.8, MID), r: 4.5 }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE, lod = buildLevels('college-2251', F, 20, patterned(ctx, F, 'college bricks', BRICKS), (k) => { house(k, g); approach(k); ramp(k, g); }, 60, 170);
    const kit = new HallKit(F), s = new Solids(ctx, kit), walk = new HallKit(F); approach(kit, s); roofSolids(s, walk, ROOF, envelope(ROOF), EAVE, 0.9); roofSolids(s, walk, HIP, envelope(HIP), WING.deck, 0.3); s.walk(walk, 'college-2251 roof');
    const n = MID - L.half, e = MID + L.half; s.box(L.back, W.e, W.n, W.s, -0.6, EAVE); s.box(W.w, L.back, W.n, n, -0.6, EAVE); s.box(W.w, L.back, e, W.s, -0.6, EAVE); s.box(W.w, L.back, n, e, L.top, EAVE); s.box(W.w - 0.25, L.back, n, e, 0, L.floor); for (const d of [-1.5, -0.5, 0.5, 1.5]) s.box(W.w - 0.05, W.w + 0.5, MID + d * L.p - 0.32, MID + d * L.p + 0.32, L.floor, L.top);
    s.box(W.e, WING.e, WING.n, WING.s, -0.3, WING.deck);
    for (const d of [-L.p, L.p]) ctx.addLamp(...at(-11, 4.9, MID + d), { intensity: 0.55 });
    return lod as THREE.Object3D;
  },
};

export default lm;
