/**
 * Campbell Hall (2015, STUDIOS Architecture; astronomy): pale precast with small shaded windows, a gabled tile-roofed block to the
 * north over a loggia, a glazed stair shaft, a box of bronze slats hanging over the west terrace, and the observatory dome on the roof.
 *
 * Sources, all looked at:
 * - Wikimedia Commons picture from the north-west in this review's folder (2015): gable, loggia, shaft, slats, concrete wall and stairs.
 * - Openverse (Flickr) pictures from the Campanile: west and south sides, roof terrace, dome, screens.
 * - Ground-floor plan and drawings in the 2008 design presentation (ucop.edu, ucb_campbellhall.pdf): loggia of nine bays, terrace, stairs.
 * - Ridge 29.7, terraces 21.5, roofs 25.3 and 28.5, dome 24.8, and walls up to 1.4 m off OSM's outline: USGS lidar 2021.
 * The east side is drawn after the presentation only. The bridge to Physics South belongs to that hall's module.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, centres, hallMaterials, type UV, type V3, type WallRef } from '../halls/kit';
import { curtain, louvres, plant, rail, roofDeck } from '../north/flat';
import { Face, envelope, flight, gable, layRoof, pN, pS, parapet, rect, roofSolids, tint, type Wing } from '../north/parts';
import { guard } from '../newer/parts';
import { rows } from '../campus/parts';

const BASE = 102.12;
const F = new Frame(63.22, -102.0166, (-17.403 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const PRE = 0xccc7b9, PALE = 0xd2cec1, STONE = 0xa69d8e, BRONZE = 0x6d655e, SLAT = 0x8a8179, SASH = 0x4a5050, SHADE = 0x8f908c, TILE = 0x93604f, DECK = 0xb0a997, ATTIC = 0x8d8780, CONC = 0xa3a39f, STEEL = 0x8b9093, BLUE = 0x3d5f94;
const W = -12.6, E = 16.6, N = -19.6, M = -9.4, S = 18.6, G = 1.1, FL = [5.4, 9.4, 13.45, 17.5], TERR = 21.5, TOP = 22.5;
const ROWS: [number, number][] = FL.map((y) => [y + 0.95, y + 3.0]);
const ROOF: Wing[] = [{ poly: rect(W - 0.35, E + 0.35, N - 0.75, M + 0.65), planes: [pN(N - 0.75, 26.0, 0.64), pS(M + 0.65, 26.0, 0.64)] }];
const BOX = { u0: -16.3, v0: -6.9, v1: 9.3, y0: 4.9, y1: TOP };
type Ground = (u: number, v: number) => number;
const win = { panes: [1, 2] as [number, number], sill: PALE, shade: SHADE };

const wall = (a: UV, dir: UV): WallRef => ({ p0: a, dir });
const bands = (y0: number, y1: number) => [{ y0, y1: 5.25, color: STONE, joints: { pitch: 2.1 } }, { y0: 5.25, y1, color: PRE, joints: { pitch: 2.02, dark: 0.86 } }];
const string = (k: HallKit, w: WallRef, len: number): void => { k.wbox('stone', w, -0.08, len + 0.08, 5.15, 5.4, 0, 0.09, PALE, 'k'); };

function north(k: HallKit, g: Ground): void {
  const L = E - W, D = M - N, o = { frame: SASH, depth: 0.22, blinds: 0.2 }, cols = centres(9, L / 2, 3.1), y0 = (u: number, v: number) => g(u, v) - 0.4;
  // street front over the loggia, then the dark attic under the eaves
  const n = new Face(k, wall([E, N], DIR.N), L, [{ y0: 5.25, y1: TERR, color: PRE, joints: { pitch: 2.02, dark: 0.86 } }], o);
  rows(n, cols, ROWS, 1.3, win); n.then((w) => { string(k, w, L); k.wbox('stone', w, -0.06, L + 0.06, TERR - 0.05, TERR + 0.2, 0, 0.1, PALE, 'k'); }); n.done();
  const a = new Face(k, wall([E, N + 0.12], DIR.N), L, [{ y0: TERR, y1: 26.0, color: ATTIC }], { ...o, depth: 0.15 });
  for (const s of cols) a.group(s, 1, 2.3, 0, 22.5, 24.9, { panes: [2, 1], t: 0 }); a.done();
  k.hpoly('stone', rect(W - 0.3, E + 0.3, N - 0.7, N + 0.15), [], 25.95, 0x9b958c, true);
  for (let i = 0; i < 10; i++) { const u = W + 0.45 + (i * (L - 0.9)) / 9, b = y0(u, N); k.box('stone', u - 0.38, u + 0.38, b, 4.45, N, N + 0.75, STONE, 'bt'); }
  k.box('stone', W, E, 4.45, 5.25, N, N + 0.75, STONE, 't'); k.hpoly('stone', rect(W, E, N + 0.75, N + 3.1), [], 4.6, 0xb3ac9f, true);
  // glazed back wall of the loggia with its doors
  const b = wall([E, N + 3.1], DIR.N); k.alwaysLit = 'mixed'; curtain(k, b, 0.3, L - 0.2, G - 0.05, 4.6, 1.55, 1.75, 0x5b5f60, { lit: true, depth: 0.08 }); k.alwaysLit = false;
  if (k.detail < 2) for (const s of [8.6, 10.2]) k.wbox('stone', b, s - 0.7, s + 0.7, G, G + 2.25, 0, 0.05, 0x555b5d, 'k');
  // gables
  for (const west of [true, false]) {
    const w = west ? wall([W, N], DIR.W) : wall([E, M], DIR.E), c = [2.1, 5.2, 8.3];
    const f = new Face(k, w, D, [{ y0: 5.25, y1: 26.4, color: PRE, joints: { pitch: 2.02, dark: 0.86 } }], o);
    rows(f, c, [...ROWS, [22.35, 24.0]], 1.3, win);
    f.then(() => { string(k, w, D); k.wbox('stone', w, -0.06, D + 0.06, TERR - 0.05, TERR + 0.2, 0, 0.1, PALE, 'k'); gable(k, w, [[0, 26.4], [D, 26.4], [D / 2, 29.45]], PRE); });
    f.done();
    const lo = west ? [3.1, D] : [0, D - 3.1], s = wall([w.p0[0] + w.dir[0] * lo[0], w.p0[1] + w.dir[1] * lo[0]], w.dir), q = new Face(k, s, lo[1] - lo[0], [{ y0: -0.5, y1: 5.25, color: STONE, joints: { pitch: 2.1 } }], { ...o, ground: () => g(w.p0[0], w.p0[1]) });
    q.group(west ? 3.4 : 3.6, 1, 2.2, 0, 1.6, 4.4, { panes: [2, 2], t: 0 }); q.done();
    k.wbox('stone', w, west ? 0.7 : D - 3.1, west ? 3.1 : D - 0.7, 4.45, 5.25, -0.7, 0, STONE, 't'); // lintel over the loggia's end
  }
  layRoof(k, ROOF, envelope(ROOF), { color: TILE, lay: 'seam', pitch: 0.42, fascia: 0.28, fasciaColor: 0x7c5a4e, mat: 'tile' });
}

function slats(k: HallKit): void {
  const { u0, v0, v1, y0, y1 } = BOX, L = v1 - v0, inner = u0 + 0.55, c = { a: 10.9, b: 15.7, y0: 17.6, y1: 20.9 }; // balcony cut into the slats
  for (const [w, len] of [[wall([W, v0], DIR.N), W - inner], [wall([inner, v1], DIR.S), W - inner]] as [WallRef, number][]) { k.wall(w, len, y0, y1, [], { color: PRE, depth: 0.1 }); for (const y of FL.slice(1)) k.wbox('stone', w, -0.02, len + 0.05, y - 0.35, y - 0.18, 0, 0.05, PALE, 'k'); }
  const f = new Face(k, wall([inner, v0], DIR.W), L, [{ y0, y1, color: BRONZE }], { frame: SASH, depth: 0.12, blinds: 0.15 });
  for (const y of FL) for (let i = 0; i < 6; i++) f.group(1.45 + i * 2.65, 1, 2.45, 0, y + 1.0, y + 2.6, { panes: [2, 1], t: 0 });
  f.done();
  k.hpoly('stone', rect(u0 + 0.1, W, v0, v1), [], y0, 0x77706a, true); k.box('stone', inner, W, y1 - 0.15, y1, v0, v1, PALE, 'b');
  const w = wall([u0, v0], DIR.W), n = (a: number, b: number) => Math.round((b - a) / 0.33);
  louvres(k, w, 0, L, y0 - 0.3, c.y0, n(y0 - 0.3, c.y0), -0.16, 0.16, SLAT, 0.07); louvres(k, w, 0, L, c.y1, y1, n(c.y1, y1), -0.16, 0.16, SLAT, 0.07);
  louvres(k, w, 0, c.a, c.y0, c.y1, n(c.y0, c.y1), -0.16, 0.16, SLAT, 0.07); louvres(k, w, c.b, L, c.y0, c.y1, n(c.y0, c.y1), -0.16, 0.16, SLAT, 0.07);
  if (k.detail < 2) { for (let i = 0; i <= 8; i++) { const s = Math.min(L - 0.06, 0.06 + (i * L) / 8), cut = s > c.a && s < c.b; for (const [a, b] of cut ? [[y0 - 0.3, c.y0], [c.y1, y1 + 0.3]] : [[y0 - 0.3, y1 + 0.3]]) k.wbox('stone', w, s - 0.04, s + 0.04, a, b, -0.02, 0.08, STEEL, 'k'); } k.wbox('stone', w, c.a, c.b, c.y0 - 0.1, c.y0, -0.5, 0.45, STEEL); rail(k, w, c.a, c.b, c.y0, 1.05, 0.4, STEEL); }
  rail(k, wall([u0 + 0.6, v0], DIR.W), 0, L, y1, 0.9, 0, STEEL);
  // glazed stair shaft with its shelves, and the pier behind it
  const t = { u: -14.7, v0: -10.5, v1: -8.2 };
  curtain(k, wall([t.u, t.v0], DIR.W), 0, t.v1 - t.v0, 4.6, 24.3, 2.3, 2.02, STEEL, { lit: true }); curtain(k, wall([W, t.v0], DIR.N), 0, W - t.u, 4.6, 24.3, 2.1, 2.02, STEEL, { lit: true });
  k.box('stone', t.u, W, 24.3, 25.5, t.v0, t.v1, BRONZE, ''); k.box('stone', t.u + 0.3, W + 0.6, G - 0.4, 25.5, t.v1, v0, ATTIC, 'b'); k.hpoly('stone', rect(t.u, W, t.v0, t.v1), [], 4.6, 0x77706a, true);
  if (k.detail < 2) for (let y = 5.4, i = 0; y < 24.5; y += k.detail ? 2.02 : 1.01, i++) { k.box('stone', t.u - 0.55, t.u, y, y + 0.06, t.v0 - 0.1, t.v1 + 0.1, i % 2 ? STEEL : SHADE, ''); k.box('stone', t.u - 0.1, W, y, y + 0.06, t.v0 - 0.5, t.v0, SHADE, ''); }
}

function body(k: HallKit, g: Ground): void {
  const o = { frame: SASH, depth: 0.22, blinds: 0.2 }, gr = (w: WallRef) => (s: number): number => g(w.p0[0] + w.dir[0] * s, w.p0[1] + w.dir[1] * s);
  // west side: glazed ground floor under the box, corner block to the south
  const w0 = wall([W, BOX.v0], DIR.W); k.wall(w0, BOX.v1 - BOX.v0, 4.3, 5.3, [], { color: STONE, depth: 0.1 }); k.alwaysLit = 'mixed'; curtain(k, w0, 0, BOX.v1 - BOX.v0, G - 0.1, 4.3, 1.62, 1.6, 0x5b5f60, { lit: true }); k.alwaysLit = false;
  const w1 = wall([W, BOX.v1], DIR.W), f1 = new Face(k, w1, S - BOX.v1, bands(-0.9, TOP), { ...o, ground: gr(w1) });
  rows(f1, [3.2], ROWS, 1.35, win); f1.group(3.0, 1, 1.5, 0, 0.9, 3.5, { t: 0, fill: 'door', doorColor: 0x64605a, depth: 0.5 }); f1.then(() => string(k, w1, S - BOX.v1)); f1.done();
  // south: two pale blocks with a dark glazed recess between them
  const R0 = 0.6, R1 = 9.2, w2 = wall([W, S], DIR.S), f2 = new Face(k, w2, R0 - W, bands(-0.9, TOP), { ...o, ground: gr(w2) });
  rows(f2, [2.3], [[1.5, 3.4], ...ROWS], 1.3, win); rows(f2, [8.6], FL.map((y): [number, number] => [y + 0.15, y + 3.0]), 1.5, { ...win, panes: [1, 3] }); f2.then(() => string(k, w2, R0 - W)); f2.done();
  const w3 = wall([R1, S], DIR.S), f3 = new Face(k, w3, E - R1, bands(-0.9, TOP), { ...o, ground: gr(w3) });
  rows(f3, [1.7, 5.4], ROWS, 1.3, win); f3.then(() => string(k, w3, E - R1)); f3.done();
  const r = new Face(k, wall([R0, S - 0.8], DIR.S), R1 - R0, [{ y0: -0.9, y1: TOP, color: BRONZE, joints: { pitch: 2.02 } }], o);
  for (const y of [0.9, ...FL]) for (const s of [1.5, 4.3, 7.1]) r.group(s, 1, 2.2, 0, y + 0.6, y + 2.9, { panes: [2, 1], t: 0 });
  r.done(); k.panel('stone', wall([R0, S], DIR.E), 0, 0.8, -0.9, TOP, 0, PRE, 0.85); k.panel('stone', wall([R1, S - 0.8], DIR.W), 0, 0.8, -0.9, TOP, 0, PRE, 0.8);
  // east side
  const w4 = wall([E, S], DIR.E), L4 = S - M - 1.8, f4 = new Face(k, w4, L4, bands(0, TOP), { ...o, ground: gr(w4) });
  rows(f4, centres(8, L4 / 2, 3.15), [[2.6, 4.5], ...ROWS], 1.3, win); f4.then(() => string(k, w4, L4)); f4.done();
  curtain(k, wall([E - 0.5, M + 1.8], DIR.E), 0, 1.8, 1.5, TOP, 1.8, 2.02, STEEL, { lit: true }); k.panel('stone', wall([E, M + 1.8], DIR.N), 0, 0.5, 1, TOP, 0, PRE, 0.85);
  // roofs, penthouse under its wide slab, screens, dome
  roofDeck(k, [[W, S], [E, S], [E, M], [W, M]], TERR, TOP, DECK, PALE, 0.3);
  const c = 24.75; k.alwaysLit = 'mixed'; curtain(k, wall([-11.2, -6.9], DIR.W), 0, 13.5, TERR, c, 1.5, 1.65, 0x55595a, { lit: true }); curtain(k, wall([-11.2, 6.6], DIR.S), 0, 6, TERR, c, 1.5, 1.65, 0x55595a, { lit: true }); k.alwaysLit = false;
  k.box('stone', -12.3, 10.2, c, 25.35, -8.9, 7.6, PALE); k.box('stone', -5.2, 9.4, TERR, 26.5, 6.8, 12.2, PRE, 'b'); k.box('stone', 0.4, 10.1, 25.35, 28.5, -7.2, -0.1, PRE, 'b'); if (k.detail < 2) k.box('stone', 0.2, 10.3, 28.3, 28.5, -7.4, 0.1, PALE, 'b');
  rail(k, wall([-11.6, -8.5], DIR.W), 0, 15.5, 25.35, 1, 0, STEEL, 3); rail(k, wall([-11.6, 7], DIR.S), 0, 6, 25.35, 1, 0, STEEL, 3);
  const q: UV[] = [[9.6, 18.2], [16.3, 18.2], [16.3, -8.6], [9.6, -8.6]];
  q.forEach((a, i) => { const b = q[(i + 1) % 4], l = Math.hypot(b[0] - a[0], b[1] - a[1]), w = wall(a, [(b[0] - a[0]) / l, (b[1] - a[1]) / l]); k.panel('stone', w, 0, l, TERR, 25.4, 0, BRONZE); if (k.detail === 0) for (let s = 1.2; s < l; s += 1.2) k.panel('stone', w, s, s + 0.05, TOP, 25.4, 0.01, tint(BRONZE, 0.7)); });
  k.hpoly('stone', rect(9.6, 16.3, -8.6, 18.2), [], 24.8, 0x8d8b86);
  if (k.detail < 2) { plant(k, 11, 15, -3, 3, 24.8, 25.3, 0xa9acac); plant(k, 11, 15, 8, 16, 24.8, 25.2, 0xa9acac); plant(k, -7.5, -3, -7.6, -5, 25.35, 27.2, 0xb1b4b4); plant(k, -5, -1.5, -3.5, -2, 25.35, 26.6, 0xb1b4b4); }
  const [du, dv] = [-8.35, 14.2], seg = k.detail === 0 ? 24 : 12, m = k.detail ? 4 : 8, arc = Array.from({ length: m + 1 }, (_, i) => { const t = (i / m) * (Math.PI / 2); return [2.5 * Math.cos(t), 0.85 + 2.45 * Math.sin(t)] as [number, number]; });
  k.lathe('stone', du, TERR, dv, [[2.4, 0], [2.4, 0.8], [2.6, 0.8], ...arc.map(([a, b]) => [Math.max(0.001, a), b] as [number, number])], 0xaeb3b8, seg);
  if (k.detail < 2) for (const s of [-1, 1]) for (let i = 0; i < 8; i++) { const a = (i / 8) * 1.9 - 0.1, b = ((i + 1) / 8) * 1.9 - 0.1, P = (t: number, e: number, r: number): V3 => [du - Math.cos(t) * r * 0.7 + e * 0.7, TERR + 0.9 + Math.sin(t) * r, dv + Math.cos(t) * r * 0.7 + e * 0.7]; const l = s * 0.55; k.upPoly('stone', [P(a, l - 0.09, 2.62), P(a, l + 0.09, 2.62), P(b, l + 0.09, 2.62), P(b, l - 0.09, 2.62)], 0x8e959b); }
}

function grounds(k: HallKit, g: Ground): void {
  flight(k, [[-23.2, -17], [-23.2, -21.5]], [[-16.6, -17], [-16.6, -21.5]], g(-23.2, -19) - 0.05, G + 0.02, 12, CONC);
  parapet(k, [[1, -21.9], [-16.6, -21.9]], [-0.8, -1.2], [2.0, 2.0], 0.3, CONC); parapet(k, [[-16.6, -21.8], [-23.4, -21.8]], [-1.6, -1.6], [1.15, 0.0], 0.3, CONC); parapet(k, [[-16.6, -16.8], [-20, -16.8]], [-1, -1], [1.3, 1.3], 0.3, CONC); parapet(k, [[-20, -16.8], [-20, 8.6]], [-4, -4], [1.25, 1.25], 0.3, CONC);
  guard(k, [[-20, 1.25, -16.8], [-20, 1.25, 8.6]], STEEL, 0.95, 6); guard(k, [[-23.2, g(-23.2, -17), -17], [-16.6, G, -17]], STEEL, 0.95, 4); guard(k, [[-23.2, g(-23.2, -19) , -19.2], [-16.6, G, -19.2]], STEEL, 0.9, 0);
  k.hpoly('paving', rect(-19.9, W, -16.9, 8.5), [], G + 0.03, 0xb5afa2);
  if (k.detail < 2) for (const v of [-14, -8.6, -4.2]) { k.box('stone', -18.1, -16.1, G + 0.72, G + 0.8, v - 0.4, v + 0.4, BLUE); for (const d of [-0.78, 0.78]) k.box('stone', -18.1, -16.1, G + 0.42, G + 0.48, v + d - 0.14, v + d + 0.14, BLUE); if (k.detail === 0) for (const u of [-17.8, -16.5]) k.box('stone', u, u + 0.08, G, G + 0.74, v - 0.7, v + 0.7, STEEL, 'bt'); }
}

const hall: Landmark = {
  id: 'campbell-hall',
  name: 'Campbell Hall',
  replaces: ['w24024499'],
  views: [{ name: 'Campbell Hall from the north-west', pos: at(-33, 2.0, -34), target: at(-8, 12, -4) }],
  clearTrees: [{ x: F.x(-19.5, -19.3), z: F.z(-19.5, -19.3), r: 3.4 }, { x: F.x(-16.5, -8), z: F.z(-16.5, -8), r: 4 }, { x: F.x(-16.5, 2), z: F.z(-16.5, 2), r: 4 }],
  clearProps: [{ x: F.x(-19.5, -19.3), z: F.z(-19.5, -19.3), r: 3.4 }, { x: F.x(-16.5, -8), z: F.z(-16.5, -8), r: 4 }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('campbell-hall', F, 26, hallMaterials(ctx), (k) => { north(k, g); slats(k); body(k, g); grounds(k, g); }, 60, 190);
    const k = new HallKit(F), s = new Solids(ctx, k), walk = new HallKit(F, 1);
    roofSolids(s, walk, ROOF, envelope(ROOF), 25.6, 0.3);
    s.box(W, E, N, M, 4.5, 26); s.box(W, E, N + 3.1, M, -0.5, 4.5); s.box(W, E, M, S, -1, TERR); s.box(BOX.u0, W, BOX.v0, BOX.v1, BOX.y0 - 0.3, TERR); s.box(-14.7, W, -10.5, -6.9, 4.6, 25.5);
    for (let i = 0; i < 10; i++) { const u = W + 0.45 + (i * (E - W - 0.9)) / 9; s.box(u - 0.38, u + 0.38, N, N + 0.75, 0, 4.5); }
    s.box(-11.2, 9.4, -8.9, 12.2, TERR, 25.35); s.box(9.6, 16.3, -8.6, 18.2, TERR, 24.8); s.box(0.4, 10.1, -7.2, -0.1, 25, 28.5); s.post(-8.35, 14.2, 2.4, TERR, 24);
    flight(k, [[-23.2, -17], [-23.2, -21.5]], [[-16.55, -17], [-16.55, -21.5]], g(-23.2, -19) - 0.05, G + 0.02, 12, CONC, s);
    s.box(-20, W, -16.9, 8.5, -3.5, G + 0.03); s.box(-16.6, W + 3, -21.7, -16.5, -1, G + 0.02);
    parapet(k, [[1, -21.9], [-16.6, -21.9]], [-0.8, -1.2], [2.0, 2.0], 0.3, CONC, undefined, s); parapet(k, [[-20, -16.8], [-20, 8.6]], [-4, -4], [2.2, 2.2], 0.2, CONC, undefined, s);
    for (const v of [-14, -8.6, -4.2]) s.box(-18.1, -16.1, v - 0.9, v + 0.9, G, G + 0.8);
    ctx.addLamp(F.x(-2, N + 1.8), BASE + 4.2, F.z(-2, N + 1.8), { intensity: 0.6 }); ctx.addLamp(F.x(-14.5, 1), BASE + 4.4, F.z(-14.5, 1), { intensity: 0.6 });
    s.walk(walk, 'campbell-walkable');
    return lod as THREE.Object3D;
  },
};

export default hall;
