/**
 * Moffitt Library (1970, John Carl Warnecke): concrete floors reaching far out over recessed glass, with open rail
 * parapets, four pinkish stair towers, a broad west terrace, and an upper plaza round a sunken court on the east.
 * The 2016 renovation of floors 4 and 5 moved the east glass out to the slab edge on both floors and took that side's
 * balcony away; the other sides are as built, and the 2025-26 work on floors 1 to 3 is inside.
 *
 * Evidence
 * - Plan: OSM w24025027 (entrances, railings, court fence and stair) and the aerial image.
 * - Heights above 73.72 m: 0.5 m lidar surface (2021): roof 21.2, towers 22.6, rooftop screen 25.1, plaza 12.5 with the
 *   court at 8.2, west terrace 8.2 with its rail at 9.3 and the canopy at 11.7 to 12.2, the low north wing 8.65.
 * - Fronts: the west view in a 2022 campus photo and "Library" (Flickr), scaled by the 4.15 m storeys: fascias 1.1 m,
 *   rails 0.38 m on posts, brackets every 10.3 m, balconies 1.1 m inside the roof edge. The main entrance with its
 *   lettering, the cafe front and its sign pylon and the redwood newspaper posts: Commons photos of 2008-2016.
 * - East side today (glass at the edge, railings, box benches), south-west corner (tower windows, white tower heads):
 *   the photos on the campus access office's page for the building.
 * Approximate: tower windows on the sides away from the paths, the level below the terrace and the north service front.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, hash, lettering, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';

const BASE = 73.72;
const F = new Frame(-266.3174, -52.3095, (-16.43 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const CONC = 0xa09c93;
const PALE = 0xb4b1a8;
const SOFFIT = 0x67635b;
const WALL = 0x5f5b54;
const PINK = 0xab9d96;
const HEAD = 0xd8d4cb;
const FRAME = 0x35342f;
const DARK = 0x4b4841;
const ROOF = 0xc6c8c8;
const REDWOOD = 0x8f5338;
const PAVE = 0xb7b0a3;

/** Roof edge, balcony edge and glass line (plan rectangles u0, u1, v0, v1). */
const R = { u0: -22.4, u1: 30.6, v0: -22.0, v1: 20.2 };
const B = { u0: -21.3, u1: 29.5, v0: -20.9, v1: 19.1 };
const G = { u0: -17.2, u1: 25.4, v0: -16.4, v1: 14.8 };
const TOWERS: [number, number, number, number][] = [[-18, -6, -23.6, -13.9], [14.5, 26.3, -23.6, -13.9], [-18, -6, 12.9, 21.6], [15, 27, 12.9, 21.6]];
const FLOOR3 = 8.25, FLOOR4 = 12.5, FLOOR5 = 16.65, LOW4 = 11.8, LOW5 = 15.95;
const T = { u0: -31.3, v0: -25.9, v1: 23.6 };
const DECK = { u0: 31, u1: 50.5, v0: -12.2, v1: 11.2 };
const COURT = { u0: 32.8, u1: 46.4, v0: -5.4, v1: 4.3 };

/** East glass line since the 2016 renovation. */
const GLASS_E = 29.1;
type Side = 'N' | 'S' | 'E' | 'W';
type Rect = { u0: number; u1: number; v0: number; v1: number };
/** A side of a rectangle as a wall line whose s is the plain u or v coordinate (shifted to start at `from`). */
function edge(r: Rect, side: Side, a: number, b: number): [WallRef, number] {
  const L = Math.abs(b - a), lo = Math.min(a, b), hi = Math.max(a, b);
  if (side === 'S') return [{ p0: [lo, r.v1], dir: DIR.S }, L];
  if (side === 'N') return [{ p0: [hi, r.v0], dir: DIR.N }, L];
  if (side === 'E') return [{ p0: [r.u1, hi], dir: DIR.E }, L];
  return [{ p0: [r.u0, lo], dir: DIR.W }, L];
}
const ring = (r: Rect): UV[] => [[r.u0, r.v1], [r.u1, r.v1], [r.u1, r.v0], [r.u0, r.v0]];
/** The stretches of a rectangle's outline that show between the towers. */
const stretches = (r: Rect): [Side, number, number][] => [
  ['W', r.v0, r.v1], ['E', r.v0, r.v1], ['S', r.u0, -18], ['S', -6, 15], ['S', 27, r.u1], ['N', r.u0, -18], ['N', -6, 14.5], ['N', 26.3, r.u1],
];

/** Solid fascia with the rail beam on short posts over it. */
function parapet(k: HallKit, w: WallRef, L: number, y: number, color = PALE): void {
  k.wbox('stone', w, 0, L, y, y + 1.14, -0.28, 0, color, '');
  const n = k.detail === 2 ? 1 : Math.max(1, Math.round(L / 5.15)), p = L / n;
  for (let i = 0; i < n; i++) {
    const a = i * p + (i ? 0.03 : 0), b = (i + 1) * p - (i < n - 1 ? 0.03 : 0);
    k.wbox('stone', w, a, b, y + 1.5, y + 1.88, -0.34, 0.02, color, '');
    if (k.detail < 2) for (const s of [a + 0.5, (a + b) / 2, b - 0.5]) k.wbox('stone', w, s - 0.16, s + 0.16, y + 1.14, y + 1.5, -0.26, -0.04, color, 'bt');
    else if (i === 0) k.wbox('stone', w, 0, L, y + 1.14, y + 1.5, -0.25, -0.2, DARK, 'bt');
    if (k.detail < 2) for (let j = 0; j < 3; j++) { const e = i * p + (j * p) / 3, d = p / 3; k.wash(w, e, e + d, y, y + 1.14, 0.004, color, 0.93 - 0.16 * hash(i, j, y), 0.96 - 0.08 * hash(j, i, L)); }
    if (k.detail === 0 && i) k.panel('stone', w, i * p - 0.015, i * p + 0.015, y, y + 1.14, 0.008, DARK);
  }
}

/** Tapered cantilever bracket under a slab, running out from a wall line. */
function bracket(k: HallKit, w: WallRef, s: number, y: number, len: number): void {
  if (k.detail === 2) return;
  const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx, h = 0.26;
  const P = (e: number, o: number, yy: number): V3 => [px + dx * (s + e * h) + nx * o, yy, pz + dz * (s + e * h) + nz * o];
  k.quad('stone', P(-1, 0, y - 1.25), P(-1, len, y - 0.62), P(-1, len, y), P(-1, 0, y), SOFFIT);
  k.quad('stone', P(1, len, y - 0.62), P(1, 0, y - 1.25), P(1, 0, y), P(1, len, y), SOFFIT);
  k.quad('stone', P(-1, len, y - 0.62), P(1, len, y - 0.62), P(1, len, y), P(-1, len, y), PALE);
  k.quad('stone', P(-1, 0, y - 1.25), P(1, 0, y - 1.25), P(1, len, y - 0.62), P(-1, len, y - 0.62), SOFFIT, 0.8);
}

const COLS: Record<Side, number[]> = { W: [-14.6, -4.3, 6.0, 13.8], E: [-14.6, -4.3, 6.0, 13.8], N: [-4.2, 4.1, 12.4], S: [-4.2, 4.1, 12.4] };

/** Recessed wall of one storey: strip windows between columns, or the sparser punched ones of the west front. */
function storey(k: HallKit, side: Side, y: number, y1: number, style: 'strip' | 'punched' | 'tall', skip?: [number, number]): void {
  const along = side === 'E' || side === 'W', a0 = along ? G.v0 : side === 'N' ? -6 : -6, a1 = along ? G.v1 : side === 'N' ? 14.5 : 15;
  const [w, L] = edge(G, side, a0, a1), flip = side === 'N' || side === 'E';
  const S = (c: number) => (flip ? a1 - c : c - a0);
  const cols = COLS[side], cuts = [a0, ...cols.filter((c) => c > a0 + 0.8 && c < a1 - 0.8), a1];
  const ops: HallOpening[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const p = Math.min(S(cuts[i]), S(cuts[i + 1])) + 0.6, q = Math.max(S(cuts[i]), S(cuts[i + 1])) - 0.6, len = q - p;
    if (len < 1) continue;
    if (style === 'punched') {
      const wd = Math.min(1.95, len * 0.3);
      ops.push({ s0: p + 0.25, s1: p + 0.25 + wd, y0: y + 1.0, y1: y + 2.55, panes: [1, 1], lit: true }, { s0: q - 0.25 - wd, s1: q - 0.25, y0: y + 1.0, y1: y + 2.55, panes: [1, 1], lit: true });
      if (len > 7) ops.push({ s0: (p + q) / 2 + 0.6, s1: (p + q) / 2 + 1.5, y0: y + 0.05, y1: y + 2.55, panes: [1, 1], lit: hash(y, i) < 0.5 });
      continue;
    }
    const n = Math.max(1, Math.round(len / 2.35)), m = len / n, lo = style === 'tall' ? 0.08 : 0.85;
    for (let j = 0; j < n; j++) ops.push({ s0: p + j * m + 0.06, s1: p + (j + 1) * m - 0.06, y0: y + lo, y1: y + 2.95, panes: style === 'tall' ? [2, 2] : [1, 1], lit: hash(y, j, i) < 0.7 });
  }
  const use = skip ? ops.filter((o) => o.s1 < skip[0] || o.s0 > skip[1]) : ops;
  k.wall(w, L, y, y1, use, { color: WALL, depth: 0.12, frameColor: FRAME, groundShade: 1, blinds: 0.08 });
  for (const c of cols) if (c > a0 - 0.5 && c < a1 + 0.5) k.wbox('stone', w, S(c) - 0.5, S(c) + 0.5, y, y1, 0, 0.55, CONC, 'btk');
}

function body(k: HallKit, ctx: LandmarkCtx): void {
  // ---- floor slabs, parapets, soffits and brackets
  for (const [low, top] of [[LOW4, FLOOR4], [LOW5, FLOOR5]]) {
    for (const [side, a, b] of stretches(B)) {
      if (side === 'E' && low === LOW4) continue; // the plaza runs in at this level
      const [w, L] = edge(B, side, a, b);
      if (side === 'E') k.wbox('stone', w, 0, L, low, low + 1.14, -0.6, 0, PALE, ''); else parapet(k, w, L, low);
    }
    k.hpoly('stone', ring(B), [], low + 0.2, SOFFIT, true);
    k.hpoly('roof', ring({ ...B, u0: B.u0 + 0.2, u1: B.u1 - 0.2 }), [], top, CONC);
  }
  for (const [side, a, b] of stretches(R)) {
    const [w, L] = edge(R, side, a, b);
    k.wbox('stone', w, 0, L, 20.1, 21.22, -0.4, 0, CONC, 'k');
    k.wbox('metal', w, -0.02, L + 0.02, 21.2, 21.28, -0.35, 0.03, 0x8e8f8c, 'bk');
    if (k.detail < 2) for (let i = 0, n = Math.ceil(L / 1.3); i < n; i++) k.wash(w, (i * L) / n, ((i + 1) * L) / n, 20.1, 21.2, 0.004, CONC, 0.62 + 0.2 * hash(i, L), 0.92 - 0.1 * hash(i, 4));
    if (k.detail === 0) for (let s = 5.15; s < L - 1; s += 5.15) k.panel('stone', w, s - 0.015, s + 0.015, 20.1, 21.2, 0.008, DARK);
  }
  k.hpoly('stone', ring(R), [], 20.28, SOFFIT, true);
  k.hpoly('roof', ring(R), [], 21.2, ROOF);
  for (const side of ['W', 'E', 'N', 'S'] as Side[]) {
    const along = side === 'E' || side === 'W', a0 = along ? G.v0 : -6, a1 = along ? G.v1 : side === 'N' ? 14.5 : 15;
    const [w] = edge(G, side, a0, a1), flip = side === 'N' || side === 'E', reach = side === 'N' || side === 'S' ? 4.4 : 4.2;
    for (const c of COLS[side]) {
      const s = flip ? a1 - c : c - a0;
      if (side === 'E') { const [e] = edge({ ...B, u1: GLASS_E }, 'E', G.v0, G.v1); k.wbox('stone', e, s - 0.26, s + 0.26, 19.55, 20.28, 0, 1.2, PALE, 'k'); continue; }
      bracket(k, w, s, 20.28, reach); bracket(k, w, s, LOW5 + 0.2, reach - 1.0);
      bracket(k, w, s, LOW4 + 0.2, reach - 1.0);
    }
    // globe lamps under the slabs
    if (k.detail === 0 && side !== 'N' && side !== 'E') for (const y of [19.6, LOW5 - 0.5]) for (let s = 2.2; s < a1 - a0; s += 5.15) {
      const [px, pz] = w.p0, [dx, dz] = w.dir, g = new THREE.IcosahedronGeometry(0.2, 1);
      k.geom('copper', g, new THREE.Matrix4().makeTranslation(px + dx * s - dz * 2.4, y, pz + dz * s + dx * 2.4), 0xffffff);
      k.column('metal', px + dx * s - dz * 2.4, pz + dz * s + dx * 2.4, y + 0.18, y + 0.75, 0.02, 0.02, FRAME, 4);
      g.dispose();
    }
  }

  // ---- recessed storeys
  storey(k, 'W', FLOOR5, 20.3, 'punched'); storey(k, 'W', FLOOR4, LOW5 + 0.2, 'punched'); storey(k, 'W', FLOOR3, LOW4 + 0.2, 'tall');
  storey(k, 'E', FLOOR3, LOW4 + 0.2, 'tall');
  {
    // east glass at the slab edge, two floors, with its doors to the plaza; short returns to the recessed ends
    const [w, L] = edge({ ...B, u1: GLASS_E }, 'E', B.v0, B.v1), n = 17, p = L / n, door = Math.round((B.v1 - 8) / p);
    for (const [y0, y1] of [[17.05, 20.3], [FLOOR4, LOW5]]) {
      k.wall(w, L, y0, y1, Array.from({ length: n }, (_, i) => ({ s0: i * p + 0.04, s1: (i + 1) * p - 0.04, y0: y0 + (y0 > 14 ? 0.06 : 0.02), y1: y1 - 0.05, depth: 0.08, lit: hash(i, y0) < 0.75 })), { color: FRAME, depth: 0.08, frameColor: FRAME, groundShade: 1 });
      if (k.detail < 2) k.wbox('metal', w, 0, L, y1 - 0.95, y1 - 0.83, -0.05, 0.05, FRAME, '');
    }
    if (k.detail < 2) for (const d of [0, 1, 2]) k.wbox('metal', w, (door + d * 0.5) * p - 0.06, (door + d * 0.5) * p + 0.06, FLOOR4, 15.0, -0.05, 0.1, 0x5b5348, 'b');
    for (const side of ['N', 'S'] as Side[]) for (const [y0, y1] of [[FLOOR5, 20.3], [FLOOR4, LOW5 + 0.2]]) { const [q, M] = edge({ ...B, v0: B.v0 + 0.3, v1: B.v1 - 0.3 }, side, 26.8, GLASS_E); k.wall(q, M, y0, y1, [], { color: FRAME, groundShade: 1 }); }
  }
  storey(k, 'N', FLOOR5, 20.3, 'strip'); storey(k, 'N', FLOOR4, LOW5 + 0.2, 'strip'); storey(k, 'N', FLOOR3, LOW4 + 0.2, 'strip');
  storey(k, 'S', FLOOR5, 20.3, 'strip'); storey(k, 'S', FLOOR4, LOW5 + 0.2, 'strip');
  for (const [a, b, side] of [[G.u0, -18, 'N'], [26.3, G.u1, 'N']] as [number, number, Side][]) { const [w, L] = edge(G, side, a, b); k.wall(w, L, FLOOR3, 20.3, [], { color: WALL, groundShade: 1 }); }

  // ---- main entrance and cafe under the south balcony
  {
    const v = 15.9, w: WallRef = { p0: [-6, v], dir: DIR.S }, S = (u: number) => u + 6;
    const doors: HallOpening[] = [5.6, 9.2, 12.8].map((u) => ({ s0: S(u) - 1.12, s1: S(u) + 1.12, y0: FLOOR3, y1: 10.6, panes: [2, 1], lit: true, depth: 0.35 }));
    k.wall(w, 21, FLOOR3 - 0.5, LOW4 + 0.2, [{ s0: 0.4, s1: 9.0, y0: FLOOR3, y1: 10.95, panes: [1, 1], lit: true, depth: 0.5 }, ...doors], { color: 0xa39d8e, depth: 0.35, frameColor: FRAME, groundShade: 1 });
    if (k.detail < 2) {
      // cafe: redwood doors and transoms
      for (let i = 0; i <= 8; i++) k.wbox('wood', w, 0.4 + i * 1.06, 0.56 + i * 1.06, FLOOR3, 10.95, -0.46, -0.3, REDWOOD, 'b');
      for (const y of [FLOOR3 + 0.02, 10.2, 10.75]) k.wbox('wood', w, 0.4, 9.0, y, y + 0.17, -0.46, -0.32, REDWOOD, '');
      for (const i of [0, 3, 6]) k.panel('wood', w, 0.5 + i * 1.06, 1.6 + i * 1.06, FLOOR3, 10.2, -0.44, 0x7b4630);
      for (const u of [5.6, 9.2, 12.8]) {
        for (const d of [-1.12, -0.05, 1.02]) k.wbox('metal', w, S(u) + d, S(u) + d + 0.1, FLOOR3, 10.6, -0.32, -0.22, FRAME, 'b');
        for (const y of [FLOOR3, 9.2, 10.45]) k.wbox('metal', w, S(u) - 1.1, S(u) + 1.1, y, y + 0.16, -0.32, -0.23, FRAME, '');
        for (const d of [-1.45, 1.22]) k.wbox('stone', w, S(u) + d, S(u) + d + 0.22, FLOOR3, 10.7, 0, 0.08, PALE, 'b');
      }
      k.wbox('stone', w, S(3.4), S(14.9), 10.7, 10.8, 0, 0.1, PALE, 'b');
    }
    lettering(k, w, S(9.2), 11.02, 'JAMES K. MOFFITT UNDERGRADUATE LIBRARY', 0.27, 0x5b4a38, 0.05, 0.15);
    for (const [u, r] of [[2.9, 1.1], [-1.2, 0.9]]) k.column('stone', u, v + 1.9, FLOOR3 - 0.4, FLOOR3 + 0.5, r, r, PALE, 18), k.hpoly('stone', Array.from({ length: 18 }, (_, i) => [u + r * Math.cos((i / 18) * 6.2832), v + 1.9 - r * Math.sin((i / 18) * 6.2832)] as UV), [], FLOOR3 + 0.5, PALE);
  }

  if (k.detail === 0) for (const u of [0.5, 9.2]) ctx.addLamp(F.x(u, 18), BASE + 11.4, F.z(u, 18), { intensity: 0.8 });

  // ---- stair towers
  for (const [u0, u1, v0, v1] of TOWERS) {
    const north = v0 < 0, low = -1, top = 22.6;
    const r: Rect = { u0, u1, v0, v1 }, out: Side = north ? 'N' : 'S';
    const joint = (w: WallRef, L: number) => { if (k.detail < 2) for (const y of [FLOOR3 - 0.1, LOW4 + 0.4, LOW5 + 0.4, 20.2]) k.panel('stone', w, 0, L, y - 0.02, y + 0.02, 0.006, 0x8f8078); };
    const [wo, Lo] = edge(r, out, u0, u1);
    const col = u0 < 0 ? [Lo - 2.6, Lo - 5.4] : [2.6, 5.4];
    const ops: HallOpening[] = [];
    for (const s of north ? [Lo / 2] : col) {
      for (const y of [13.3, 17.45]) ops.push({ s0: s - 0.8, s1: s + 0.8, y0: y, y1: y + 2.7, panes: [2, 2], depth: 0.3 });
      ops.push({ s0: s - 0.6, s1: s + 0.6, y0: 9.2, y1: 10.9, panes: [1, 2], depth: 0.3 });
    }
    k.wall(wo, Lo, low, top, ops, { color: PINK, depth: 0.3, frameColor: FRAME, groundShade: 0.94 });
    joint(wo, Lo); k.panel('stone', wo, 0, Lo, 20.75, top, 0.012, HEAD);
    for (const side of ['E', 'W'] as Side[]) {
      const [w, L] = edge(r, side, v0, v1), far = (side === 'E') !== north ? 1.2 : L - 2.1;
      k.wall(w, L, low, top, [{ s0: far, s1: far + 0.9, y0: FLOOR5 + 1.2, y1: FLOOR5 + 2.6, panes: [1, 1] }], { color: PINK, depth: 0.25, frameColor: FRAME, groundShade: 0.94 });
      joint(w, L); k.panel('stone', w, 0, L, 20.75, top, 0.012, HEAD);
      const [wi, Li] = edge({ u0: u0 + 0.3, u1: u1 - 0.3, v0, v1 }, side, v0, v1);
      k.quad('stone', [wi.p0[0] + wi.dir[0] * Li, 21.2, wi.p0[1] + wi.dir[1] * Li], [wi.p0[0], 21.2, wi.p0[1]], [wi.p0[0], top, wi.p0[1]], [wi.p0[0] + wi.dir[0] * Li, top, wi.p0[1] + wi.dir[1] * Li], HEAD, 0.95);
    }
    for (const [a, b, c, d] of [[u0, u0 + 0.3, v0, v1], [u1 - 0.3, u1, v0, v1], [u0, u1, north ? v0 : v1 - 0.3, north ? v0 + 0.3 : v1]]) k.box('stone', a, b, top - 0.4, top + 0.03, c, d, HEAD);
    k.hpoly('roof', ring(r), [], 21.25, ROOF);
  }
  // rooftop screen, open to the sky
  for (const [a, b, c, d] of [[3.9, 16.2, -7, -6.7], [3.9, 16.2, 5.6, 5.9], [3.9, 4.2, -6.7, 5.6], [15.9, 16.2, -6.7, 5.6]]) k.box('stone', a, b, 21.2, 25.1, c, d, 0x9ea19f);
  k.box('stone', 4.2, 15.9, 21.2, 22.2, -6.7, 5.6, 0xa7a9a6);
  if (k.detail < 2) { k.box('metal', 5.4, 9.4, 22.2, 24.9, -3.6, 1.6, 0xbcbfbe); k.box('metal', 17, 22, 21.2, 22.2, -6.5, -5, 0xb0b3b2); k.box('metal', 20, 24, 21.2, 21.9, -1, 0.2, 0xb0b3b2); }
}

function globe(k: HallKit, ctx: LandmarkCtx, u: number, v: number, y: number, light: boolean): void {
  k.column('metal', u, v, y, y + 2.7, 0.06, 0.05, 0x6b6e6c, 6);
  const g = new THREE.IcosahedronGeometry(0.28, 2);
  k.geom('copper', g, new THREE.Matrix4().makeTranslation(u, y + 2.95, v), 0xffffff);
  g.dispose();
  if (light && k.detail === 0) ctx.addLamp(F.x(u, v), BASE + y + 2.95, F.z(u, v), { intensity: 0.7 });
}

function terrace(k: HallKit, ctx: LandmarkCtx): void {
  // ---- floor 3: the slab that wraps the west, north and south-west
  const low = 7.55, t: Rect = { u0: T.u0, u1: 16.2, v0: T.v0, v1: T.v1 };
  for (const [side, a, b] of [['W', T.v0, T.v1], ['N', T.u0, 16.2], ['S', T.u0, -9.5]] as [Side, number, number][]) { const [w, L] = edge(t, side, a, b); parapet(k, w, L, low, CONC); }
  k.hpoly('paving', ring({ u0: T.u0 + 0.2, u1: 30.5, v0: T.v0 + 0.2, v1: T.v1 }), [], FLOOR3, PAVE);
  k.hpoly('stone', ring({ u0: T.u0, u1: 16.2, v0: T.v0, v1: T.v1 }), [], low + 0.2, SOFFIT, true);
  // level below: dark glass and doors behind columns
  const lo: Rect = { u0: -25.8, u1: 16, v0: -23.2, v1: 19 };
  for (const [side, a, b] of [['W', lo.v0, lo.v1], ['N', lo.u0, 16], ['S', lo.u0, 2]] as [Side, number, number][]) {
    const [w, L] = edge(lo, side, a, b), n = Math.round(L / 5.15), p = L / n;
    k.wall(w, L, -2, low + 0.2, Array.from({ length: n }, (_, i) => ({ s0: i * p + 0.6, s1: (i + 1) * p - 0.6, y0: 4.6, y1: 7.1, panes: [2, 1] as [number, number], lit: i % 3 === 0 })), { color: WALL, depth: 0.2, frameColor: FRAME, groundShade: 1 });
    for (let i = 0; i <= n; i += 2) {
      k.wbox('stone', w, i * p - 0.45, i * p + 0.45, -2, low + 0.2, 0, 1.3, CONC, 'btk');
      bracket(k, w, i * p, low + 0.2, side === 'W' ? 4.4 : side === 'S' ? 3.4 : 1.6);
    }
  }
  // lower terrace over the service court
  k.box('stone', -32.2, -25, -2, 4.1, -10.5, 8.5, CONC);
  k.box('stone', -32.2, -31.95, 4.1, 5.0, -10.5, 8.5, PALE);
  if (k.detail < 2) for (let v = -9; v < 7; v += 5) k.box('metal', -32.24, -32.19, 0.2, 3.2, v, v + 3.4, DARK);
  // low north wing with its service doors
  k.box('stone', -11.2, 13.8, 0, 8.65, -31.2, -26.4, CONC);
  k.box('roof', -11.0, 13.6, 8.65, 8.7, -31.0, -26.5, 0xb4bcc2);
  if (k.detail < 2) for (const u of [-9.5, -4.5, 0.5, 5.5, 10]) k.box('metal', u, u + 3, 3.8, 6.9, -31.26, -31.19, u === 0.5 ? DARK : 0x7d7f7b);

  // ---- terrace furniture: canopy of wavy panels on red beams, globe lamps, planters, tables
  {
    const y = (v: number) => 11.85 + 0.3 * Math.cos((v * 2 * Math.PI) / 5.2), v0 = -8.2, v1 = 7.4, n = k.detail === 2 ? 9 : 24, u0 = -31, u1 = -22.6;
    for (let i = 0; i < n; i++) {
      const a = v0 + ((v1 - v0) * i) / n, b = v0 + ((v1 - v0) * (i + 1)) / n;
      const q = (d: number): V3[] => [[u0, y(a) + d, a], [u1, y(a) + d, a], [u1, y(b) + d, b], [u0, y(b) + d, b]];
      k.upPoly('stone', q(0.04), 0xc8cbc0);
      k.poly('stone', q(0).slice(), 0x9fa39a, 0.9);
      if (k.detail === 0) for (const u of [-30.6, -26.8, -23]) { k.quad('metal', [u, y(a) - 0.24, a], [u, y(b) - 0.24, b], [u, y(b), b], [u, y(a), a], 0x7d3528); k.quad('metal', [u + 0.1, y(b) - 0.24, b], [u + 0.1, y(a) - 0.24, a], [u + 0.1, y(a), a], [u + 0.1, y(b), b], 0x7d3528); k.poly('metal', [[u, y(a) - 0.24, a], [u + 0.1, y(a) - 0.24, a], [u + 0.1, y(b) - 0.24, b], [u, y(b) - 0.24, b]], 0x6e2e24); }
    }
    for (const v of [-5.2, 0, 5.2]) for (const u of [-30.2, -23.3]) k.column('metal', u, v, FLOOR3, y(v) - 0.1, 0.09, 0.09, 0x6d706e, 8);
  }
  [-22, -13.5, 10.5, 20].forEach((v, i) => globe(k, ctx, -29.6, v, FLOOR3, i % 2 === 1));
  [[-16, 22.4], [-24.5, 22.4], [-5, -24.4], [8, -24.4]].forEach(([u, v], i) => globe(k, ctx, u, v, FLOOR3, i % 2 === 0));
  for (const [u, v] of [[-28.6, -18.5], [-25, -18.5], [-28.6, 16.8], [-25.2, 17.2], [-27, -11.6], [-27, 11.4]]) {
    k.column('stone', u, v, FLOOR3, FLOOR3 + 0.6, 1.0, 1.1, PALE, 14);
    k.littleTree(u, v, FLOOR3 + 0.5, 2.6, 1.15, 0x67853f, 0x7d9148);
  }
  if (k.detail === 0) for (const [u, v] of [[-28, -6], [-28, -1.5], [-28, 3], [-25.2, -4], [-25.2, 1], [-25.2, 5.2]]) {
    k.column('metal', u, v, FLOOR3, FLOOR3 + 0.7, 0.04, 0.04, 0x55585a, 5);
    k.lathe('metal', u, FLOOR3 + 0.7, v, [[0, 0], [0.45, 0], [0.45, 0.04], [0, 0.04]], 0xb9bcba, 10);
    for (const a of [0.6, 2.7, 4.8]) { const cu = u + Math.cos(a) * 0.8, cv = v + Math.sin(a) * 0.8; k.box('metal', cu - 0.2, cu + 0.2, FLOOR3 + 0.42, FLOOR3 + 0.46, cv - 0.2, cv + 0.2, 0x5d6163, ''); k.column('metal', cu, cv, FLOOR3, FLOOR3 + 0.42, 0.14, 0.04, 0x5d6163, 4); }
  }

  // ---- south forecourt: paving, the cafe's sign pylon, the newspaper posts
  const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
  k.drape(g, -9.2, 14.5, 21.7, 31.4, 0.1, PAVE, 1.1, 'paving', (u, v) => u > -6 || v > 23.8);
  k.drape(g, -5.8, 14.9, 15.9, 21.7, 0.07, PAVE, 1.6);
  {
    const u = -7.2, v = 26.2, y = g(u, v);
    k.box('stone', u - 0.2, u + 1.7, y - 0.3, y + 3.0, v - 0.4, v, PALE);
    const w: WallRef = { p0: [u - 0.2, v], dir: DIR.S };
    k.wbox('wood', w, 0.15, 2.15, y + 0.45, y + 2.0, 0, 0.12, 0x6b5242);
    k.wbox('metal', w, 0.05, 2.3, y + 2.0, y + 2.1, 0, 0.35, DARK);
    ['FREE', 'SPEECH', 'MOVEMENT', 'CAFE'].forEach((s, i) => lettering(k, w, 0.85, y + 2.78 - i * 0.2, s, 0.14, 0x3f3a33, 0.02, 0.18));
    if (k.detail === 0) for (let i = 0; i < 9; i++) { const s = 0.25 + 1.65 * hash(i, 3), h = y + 0.6 + 1.15 * hash(i, 8); k.panel('stone', w, s, s + 0.2, h, h + 0.26, 0.125 + i * 0.001, [0xdcd8cc, 0xd8c98a, 0xb9c7cf, 0xc99b8a][i % 4]); }
  }
  for (let i = 0; i < 6; i++) {
    const a = i / 5, u = 14.9 + 2.6 * a * a, v = 22.6 + 7.4 * a, y = g(u, v);
    k.box('wood', u - 0.09, u + 0.09, y - 0.2, y + 3.3, v - 0.09, v + 0.09, REDWOOD);
    k.box('wood', u - 1.0, u + 0.75, y + 2.75, y + 2.92, v - 0.16, v - 0.06, 0x9c6142, ''); k.box('wood', u - 0.85, u + 0.6, y + 2.55, y + 2.72, v + 0.06, v + 0.16, 0x9c6142, '');
    if (i < 5) { k.box('metal', u - 0.02, u + 0.16, y + 0.95, y + 2.05, v + 0.25, v + 1.3, 0x3a3b3b, ''); if (k.detail < 2) k.box('stone', u - 0.04, u - 0.015, y + 1.1, y + 1.9, v + 0.4, v + 1.15, 0xd3d1c8, 'b'); }
  }
}

/** Railing of the upper plaza: a broad top rail on posts with pickets between. */
function pickets(k: HallKit, w: WallRef, L: number, y: number): void {
  if (k.detail === 2) return;
  const c = 0x6d6357;
  k.wbox('metal', w, 0, L, y + 0.9, y + 1.06, -0.1, 0.04, c, '');
  k.wbox('metal', w, 0, L, y + 0.1, y + 0.15, -0.05, 0.0, c, '');
  if (k.detail === 0) for (let s = 0.12; s < L; s += 0.24) { const post = Math.round((s - 0.12) / 0.24) % 10 === 0; k.wbox('metal', w, s - (post ? 0.06 : 0.015), s + (post ? 0.06 : 0.015), y - (post ? 0.1 : -0.1), y + (post ? 1.1 : 0.9), post ? -0.09 : -0.035, post ? 0.03 : -0.005, c, post ? '' : 'b'); }
}

const apronY = (ctx: LandmarkCtx, u: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (u - DECK.u1) / 6)), k = t * t * (3 - 2 * t), g = ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
  return Math.max(FLOOR4 * (1 - k) + (g + 0.04) * k, g + 0.04);
};
const STEPS = 26;

function plaza(k: HallKit, ctx: LandmarkCtx): void {
  const { u0, u1, v0, v1 } = DECK, c = COURT, y = FLOOR4;
  // paving at the level of floor 4, round the sunken court
  for (const r of [{ u0: 25, u1: c.u0, v0: B.v0, v1: B.v1 }, { u0: c.u0, u1, v0, v1: c.v0 }, { u0: c.u0, u1, v0: c.v1, v1 }, { u0: c.u1, u1, v0: c.v0, v1: c.v1 }]) k.hpoly('paving', ring(r), [], y, PAVE);
  k.hpoly('stone', ring({ u0: 25.4, u1: c.u0, v0: c.v0, v1: c.v1 }), [], LOW4 + 0.2, SOFFIT, true);
  // the strip between plaza and building keeps the balcony parapet beyond the plaza's ends
  const out: Rect = { u0, u1: B.u1, v0, v1 };
  for (const [a, b] of [[B.v0, v0], [v1, B.v1]]) { const [w, L] = edge(out, 'E', a, b); parapet(k, w, L, LOW4); }
  for (const [side, a, b] of [['N', u0 - 1.5, u1], ['S', u0 - 1.5, u1]] as [Side, number, number][]) {
    const [w, L] = edge(DECK, side, a, b);
    k.wall(w, L, 6, y, [], { color: CONC, groundShade: 0.95 });
    k.wbox('stone', w, 0, L - (side === 'S' ? 6 : 0), y, y + 0.3, -0.3, 0.03, CONC);
    pickets(k, w, L, y + 0.15);
  }
  // court walls, floor, stair, maple
  const inner: [WallRef, number, number][] = [[{ p0: [c.u0, c.v0], dir: DIR.S }, c.u1 - c.u0, 0], [{ p0: [c.u1, c.v1], dir: DIR.N }, c.u1 - c.u0, 0], [{ p0: [c.u1, c.v0], dir: DIR.W }, c.v1 - c.v0, 1]];
  for (const [w, L, e] of inner) { k.wall(w, L, 8, y, [], { color: CONC, groundShade: 0.85 }); if (!e) { k.wbox('stone', w, 0, L, y, y + 0.28, -0.28, 0.02, CONC); pickets(k, w, L, y + 0.12); } }
  { const w: WallRef = { p0: [c.u0, c.v1], dir: DIR.E }, L = c.v1 - c.v0; k.wbox('stone', w, 0, L, LOW4, y + 0.28, -0.28, 0, PALE, ''); pickets(k, w, L, y + 0.12); }
  { const w: WallRef = { p0: [c.u1, c.v0], dir: DIR.W }; for (const [a, b] of [[0, 4.4], [6.9, 9.7]]) { k.wbox('stone', w, a, b, y, y + 0.28, -0.28, 0.02, CONC); pickets(k, { p0: [c.u1, c.v0 + a], dir: DIR.W }, b - a, y + 0.12); } }
  for (const v of [c.v0 - 0.28, c.v1]) k.box('stone', c.u1, c.u1 + 0.28, y, y + 0.28, v, v + 0.28, CONC);
  k.hpoly('paving', ring({ u0: 25.2, u1: c.u1, v0: c.v0, v1: c.v1 }), [], 8.5, 0xa39c90);
  const rise = (y - 8.5) / STEPS, run = 7.4 / STEPS;
  for (let i = 1; i <= STEPS; i++) k.box('stone', c.u1 - 7.4 + (i - 1) * run, i === STEPS ? c.u1 : c.u1 - 7.4 + i * run + 0.01, 8.2, 8.5 + i * rise, -1.0, 1.5, i % 2 ? 0xa8a296 : CONC);
  for (const v of [-1.0, 1.5]) k.upPoly('metal', [[c.u1 - 7.4, 9.5, v - 0.03], [c.u1, y + 0.95, v - 0.03], [c.u1, y + 0.95, v + 0.03], [c.u1 - 7.4, 9.5, v + 0.03]], 0x7a7d7b);
  k.box('stone', 37, 40.6, 8.3, 8.95, -4.9, -2.2, CONC);
  k.littleTree(38.4, -3.7, 8.9, 3.6, 1.7, 0xa9a044, 0xb98a4c);
  for (const [u, v] of [[35, 3], [44.6, 3.1]]) k.bush(u, v, 9.0, 0.8, 0x5f7c3d);
  // box benches and lamps
  for (const [a, b, c0, c1] of [[34.2, 37.0, 6.4, 7.4], [38.4, 39.4, 6.8, 9.2], [33.4, 35.6, 9.2, 10.2], [42.2, 45.6, 8.6, 9.6], [41.5, 44.5, -10.6, -9.6], [47.6, 48.6, 6, 9.4]]) { k.box('wood', a, b, y + 0.08, y + 0.48, c0, c1, 0x8c6a50); k.box('metal', a + 0.1, b - 0.1, y, y + 0.08, c0 + 0.1, c1 - 0.1, 0x2f2f2d, ''); }
  [[33.4, -7.2], [40, -7.2], [33.4, 5.6], [40, 5.6], [48.6, -3], [48.6, 4]].forEach(([u, v], i) => globe(k, ctx, u, v, y, i % 2 === 0));
  // the plaza meets the walk to the east
  k.drape((u, v) => apronY(ctx, u, v), u1, u1 + 6, v0, v1, 0, PAVE, 1.5);
  for (const [v, d] of [[v0, -1], [v1, 1]]) for (let i = 0; i < 4; i++) {
    const a = u1 + i * 1.5, b = a + 1.5, p: V3[] = [[a, 6, v], [b, 6, v], [b, apronY(ctx, b, v), v], [a, apronY(ctx, a, v), v]];
    k.poly('stone', d > 0 ? p : p.slice().reverse(), CONC);
  }
}

const circle = (u: number, v: number, r: number) => ({ x: F.x(u, v), z: F.z(u, v), r });

const moffitt: Landmark = {
  id: 'moffitt-library',
  name: 'Moffitt Library',
  replaces: ['w24025027'], // by OSM id: the map data calls it "Moffitt Undergraduate Library", newer bakes "Moffitt Library"
  views: [
    { name: 'Moffitt from the west lawn', pos: at(-92, 5.8, 14), target: at(-20, 13.5, 0) },
    { name: 'Moffitt entrance', pos: at(2, 10.1, 40), target: at(7, 13, 18) },
    { name: 'Moffitt upper plaza', pos: at(49.5, 14.2, 9), target: at(28, 15.5, -5) },
  ],
  // crowns of the planter trees on the plaza and the terrace: the plaza is modelled here, 4 m over the court's ground
  clearTrees: [circle(36, 6, 4), circle(43, 4.5, 4.5), circle(43.5, -7, 4), circle(34, 11, 2), circle(40, -1, 5), circle(-27, 0, 5)],
  clearProps: [circle(36, -8, 6), circle(44, -8, 6), circle(38, 5, 7), circle(46, 5, 6), circle(39, 0, 5)],
  build(ctx: LandmarkCtx) {
    const mats = { ...hallMaterials(ctx, { bearing: (16.43 * Math.PI) / 180, slab: 2.6 }), copper: ctx.mats.lampGlow };
    const lod = buildLevels('moffitt-library', F, 42, mats, (k) => { body(k, ctx); terrace(k, ctx); plaza(k, ctx); }, 80, 190);

    const k = new HallKit(F), s = new Solids(ctx, k);
    const rect = (r: Rect, y0: number, y1: number) => s.box(r.u0, r.u1, r.v0, r.v1, y0, y1);
    rect(G, -2, 21.2); rect(R, 20.1, 21.2); s.box(G.u1, GLASS_E, B.v0, B.v1, FLOOR4, 20.1);
    for (const [u0, u1, v0, v1] of TOWERS) s.box(u0, u1, v0, v1, -2, 21.25);
    for (const [low, top] of [[LOW4, FLOOR4], [LOW5, FLOOR5]]) {
      rect(B, low, top);
      for (const [side, a, b] of stretches(B)) {
        if (side === 'E') continue;
        const r = side === 'S' ? [a, b, B.v1 - 0.3, B.v1] : side === 'N' ? [a, b, B.v0, B.v0 + 0.3] : [B.u0, B.u0 + 0.3, a, b];
        s.box(r[0], r[1], r[2], r[3], low, low + 1.88);
      }
    }
    s.box(-6, 15, 14.8, 15.9, 7, LOW4);
    s.box(3.9, 16.2, -7, 5.9, 21, 25.1);
    // floor 3 slab, its rails, the level below, lower terrace, north wing
    s.box(T.u0, 16.2, T.v0, T.v1, 7.55, FLOOR3);
    s.box(16.2, 30.5, T.v0, T.v1, 6, FLOOR3);
    s.box(T.u0, T.u0 + 0.3, T.v0, T.v1, 7.55, 9.43); s.box(T.u0, 16.2, T.v0, T.v0 + 0.3, 7.55, 9.43); s.box(T.u0, -9.5, T.v1 - 0.3, T.v1, 7.55, 9.43);
    s.box(-25.8, 16, -23.2, 19, -2, 7.55);
    s.box(-32.2, -25, -10.5, 8.5, -2, 4.1); s.box(-32.2, -31.95, -10.5, 8.5, 4, 5.0);
    s.box(-11.2, 13.8, -31.2, -26.4, 0, 8.7);
    s.box(-31, -22.6, -8.2, 7.4, 11.5, 11.95);
    // plaza, court stair, apron
    const c = COURT, d = DECK;
    s.box(25, c.u0, B.v0, B.v1, LOW4, FLOOR4); s.box(c.u0, d.u1, d.v0, c.v0, 5, FLOOR4); s.box(c.u0, d.u1, c.v1, d.v1, 5, FLOOR4); s.box(c.u1, d.u1, c.v0, c.v1, 5, FLOOR4);
    s.box(25.2, c.u1, c.v0, c.v1, 7, 8.5);
    const rise = (FLOOR4 - 8.5) / STEPS, run = 7.4 / STEPS;
    for (let i = 1; i <= STEPS; i++) s.box(c.u1 - 7.4 + (i - 1) * run, c.u1, -1, 1.5, 8, 8.5 + i * rise);
    const bar = (a: number, b: number, e: number, f: number) => s.box(a, b, e, f, FLOOR4 - 0.5, FLOOR4 + 1.1);
    bar(c.u0, c.u1, c.v0 - 0.1, c.v0); bar(c.u0, c.u1, c.v1, c.v1 + 0.1); bar(c.u0 - 0.1, c.u0, c.v0, c.v1); bar(c.u1, c.u1 + 0.1, c.v0, -1); bar(c.u1, c.u1 + 0.1, 1.5, c.v1);
    bar(d.u0 - 1.5, d.u1, d.v0, d.v0 + 0.1); bar(d.u0 - 1.5, d.u1 - 6, d.v1 - 0.1, d.v1);
    const wk = new HallKit(F, 1), ap = (u: number, v: number): V3 => [u, apronY(ctx, u, v), v];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 8; j++) {
      const a = d.u1 + i * 1.5, b = a + 1.5, e = d.v0 + ((d.v1 - d.v0) * j) / 8, f = d.v0 + ((d.v1 - d.v0) * (j + 1)) / 8;
      wk.upPoly('tile', [ap(a, e), ap(b, e), ap(b, f)], 0); wk.upPoly('tile', [ap(a, e), ap(b, f), ap(a, f)], 0);
    }
    s.walk(wk, 'moffitt-apron');
    return lod;
  },
};

export default moffitt;
