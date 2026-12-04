/**
 * Hildebrand Hall (Anshen and Allen with T. Y. Lin, 1966; braced 2001): two storeys of laboratories on a white slab that stands
 * out all round over the glass of the chemistry library, with slanting steel braces between its fins of concrete.
 *
 * Evidence
 * - Plan and heights: OSM w24025035 and lidar 2021 over 101.13 m: plaza 5.6, roof 18.6, panels 19.9, machine rooms 22.2 and
 *   25.8, four chimneys 22.7, walk 6.6 high with its wall along the east side; twelve slots along the west side in the aerial.
 * - North and west sides, library and braces: "Bracing Berkeley" (PEER 2006/01), Hildebrand Hall, and the campus map's photo.
 *   Storeys and bays read off these with the lidar heights as the scale. Doors: campus access guide.
 * - The north door opens on the sunken court (pipeline/levels.json, "Court at the north door of Hildebrand Hall").
 * Approximate: the south side and the east side, which no photo shows, repeat the north and the west; windows and door of the two
 * lower storeys where the ground falls away to the south.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hash, lettering, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { curtain, edges, facade, plant } from '../north/flat';
import { tint } from '../north/parts';
import { patterned } from '../north/pattern';
import { TERRACOTTA, crossTiles } from '../north/terracotta';

const BASE = 101.13, F = new Frame(185.3172, -60.4457, (-17.296 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
const CONC = 0xa49f95, PANEL = 0xb3aea3, WHITE = 0xcfcabf, FRAME = 0x5a5650, SPANDREL = 0x4a3d36, STEEL = 0x9d9b94, SALMON = 0xb4745c, ROOF = 0xb6b3ad, PAVE = 0xa7a298;
/** Half the plan at the edge of the slab, plaza, underside of the slab, floors, roof. */
const U = 17.35, V = 24.4, P = 5.57, SOFFIT = 9.5, FLOORS: [number, number][] = [[9.5, 10.55], [13.85, 14.5], [17.75, 18.45]], ROOFY = 18.5, TOP = 19.9;
/** Fins and corner piers under the slab. */
const COLU: [number, number][] = [[-14.8, -12.1], [-5.6, -3.3], [3.3, 5.6], [12.1, 14.8]], FRONT = 22, GLASS = 19.4, SIDEU = 14.85;
const SLOTS = Array.from({ length: 12 }, (_, i) => 2.85 + i * ((2 * V - 5.7) / 11)), SW = 0.58;

/** Square bar between two points. */
function brace(k: HallKit, a: V3, b: V3, t: number, color: number): void {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), h = Math.hypot(d[0], d[2]) || 1, x = [d[2] / h, 0, -d[0] / h], y = [(-d[0] * d[1]) / (h * l), h / l, (-d[2] * d[1]) / (h * l)];
  const c = (p: V3, i: number, j: number): V3 => [p[0] + (x[0] * i + y[0] * j) * t, p[1] + y[1] * j * t, p[2] + (x[2] * i + y[2] * j) * t];
  for (const [i0, j0, i1, j1] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) k.quad('stone', c(a, i0, j0), c(a, i1, j1), c(b, i1, j1), c(b, i0, j0), color, j0 + j1 < 0 ? 0.75 : 1);
}

/** North (n = -1) and south: bands of glass between white slabs, the library under them. */
function long(k: HallKit, n: number): void {
  const w = (v: number): WallRef => ({ p0: [-n * U, n * v], dir: [n, 0] }), L = 2 * U;
  for (const [y0, y1] of FLOORS) k.wbox('stone', w(V), 0.5, L - 0.5, y0, y1, -0.75, 0, WHITE, 't');
  for (const [, y1] of FLOORS) k.panel('stone', w(V), 0.5, L - 0.5, y1 - 0.14, y1 - 0.11, 0.012, WHITE, 0.7);
  for (const [a, b] of [[FLOORS[0][1], FLOORS[1][0]], [FLOORS[1][1], FLOORS[2][0]]]) {
    curtain(k, w(V - 0.45), 0.3, L - 0.3, a + 0.95, b, 1.18, 9, FRAME, { depth: 0.07, t: 0.08 }); k.panel('stone', w(V - 0.45), 0.3, L - 0.3, a, a + 0.97, 0, SPANDREL);
    if (k.detail === 0) { const m = 29, d = (L - 0.6) / m; for (let i = 1; i < m; i++) k.wbox('stone', w(V - 0.45), 0.3 + i * d - 0.03, 0.3 + i * d + 0.03, a, b, 0, 0.1, FRAME, 'bt'); k.wbox('stone', w(V - 0.45), 0.3, L - 0.3, a + 0.93, a + 1, 0, 0.06, FRAME, 'kb'); k.wbox('stone', w(V - 0.45), 0.3, L - 0.3, b - 0.75, b - 0.7, -0.05, 0.05, FRAME, 'kb'); }
  }
  k.box('stucco', -U + 0.4, U - 0.4, 18.45, 19.7, n * (V - 0.25) - 0.06, n * (V - 0.25) + 0.06, TERRACOTTA, 'b');
  // library: fins, braces, glass that bows out between them
  for (const [a, b] of COLU) k.box('stone', a, b, P - 0.4, SOFFIT, n > 0 ? GLASS - 0.6 : -FRONT, n > 0 ? FRONT : -GLASS + 0.6, CONC, 'bt');
  if (k.detail === 0) for (const [a, b] of COLU) k.panel('stone', { p0: [n > 0 ? a : b, n * FRONT], dir: [n, 0] }, 0, b - a, 7.7, 7.74, 0.012, CONC, 0.6);
  for (let i = 0; i < 3; i++) {
    const a = COLU[i][1], b = COLU[i + 1][0], bow: UV[] = k.detail === 2 ? [[a, GLASS], [b, GLASS]] : [[a, GLASS - 0.2], [a + 1.5, GLASS], [a + 2.3, GLASS + 0.75], [b - 2.3, GLASS + 0.75], [b - 1.5, GLASS], [b, GLASS - 0.2]];
    const pts = bow.map(([u, v]): UV => [u, n * v]); if (n < 0) pts.reverse();
    for (let j = 0; j + 1 < pts.length; j++) { const e = wallAB(pts[j], pts[j + 1]); curtain(k, e.w, 0, e.len, P + 0.15, SOFFIT, 1.3, 9, 0x35312d, { lit: hash(i, j, n) < 0.7, depth: 0.05, t: 0.09 }); if (k.detail === 0) k.wbox('stone', e.w, 0, e.len, P + 1.35, P + 1.43, -0.05, 0.04, 0x35312d, 'kb'); k.wbox('stone', e.w, 0, e.len, P - 0.1, P + 0.17, -0.1, 0.12, WHITE, 'kb'); }
    if (k.detail === 2) continue;
    const c = (a + b) / 2, z = n * (FRONT - 0.55);
    k.box('stone', c - 1, c + 1, SOFFIT - 0.75, SOFFIT, z - 0.2, z + 0.2, STEEL, 't');
    for (const s of [-1, 1]) {
      const foot: V3 = [c + s * 2.9, P + 0.45, z], head: V3 = [c + s * 0.7, SOFFIT - 0.5, z], on = (t: number): V3 => [foot[0] + (head[0] - foot[0]) * t, foot[1] + (head[1] - foot[1]) * t, z];
      brace(k, foot, head, 0.09, tint(STEEL, 0.85)); if (k.detail === 0) brace(k, on(0.27), on(0.76), 0.16, STEEL);
      k.box('stone', c + s * 2.95 - 0.5, c + s * 2.95 + 0.5, P - 0.1, P + 0.5, z - 0.4, z + 0.4, WHITE, 'b');
    }
  }
}

/** West (n = -1) and east: tall concrete panels with slots of glass between them; tiled blocks and glass under the slab. */
function short(k: HallKit, n: number): void {
  const w = (u: number): WallRef => ({ p0: [n * u, n * V], dir: [0, -n] }), L = 2 * V, cuts = [0, ...SLOTS, L];
  k.wbox('stone', w(U - 0.35), 0.3, L - 0.3, 9.5, ROOFY, -0.3, 0, SPANDREL, 'bt');
  for (const z of [-1, 1]) k.box('stone', Math.min(n * (U + 0.1), n * (U - 0.55)), Math.max(n * (U + 0.1), n * (U - 0.55)), SOFFIT - 0.25, TOP - 0.02, z > 0 ? V - 0.5 : -V - 0.12, z > 0 ? V + 0.12 : -V + 0.5, PANEL, '');
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = i ? cuts[i] + SW : 0, b = i + 2 < cuts.length ? cuts[i + 1] - SW : L, c = k.detail === 0 && i && i < 12 ? 0.16 : 0;
    // panels are wedges: their sides slant back to the slots
    k.panel('stone', w(U + 0.12), a + c, b - c, SOFFIT - 0.25, TOP, 0, PANEL);
    for (const [s, t] of [[a, a + c], [b, b - c]]) { const W = w(U + 0.12), q = (x: number, o: number, y: number): V3 => [n * (U + 0.12 - o), y, W.p0[1] - n * x], f = [q(s, 0.5, SOFFIT - 0.25), q(t, 0, SOFFIT - 0.25), q(t, 0, TOP), q(s, 0.5, TOP)]; k.quad('stone', ...((s === a ? f : [f[1], f[0], f[3], f[2]]) as [V3, V3, V3, V3]), PANEL, 0.85); }
    k.upPoly('stone', [[n * (U + 0.12), TOP, n * (V - a)], [n * (U + 0.12), TOP, n * (V - b)], [n * (U - 0.3), TOP, n * (V - b)], [n * (U - 0.3), TOP, n * (V - a)]], PANEL, 1.05);
    k.quad('stone', [n * (U - 0.3), ROOFY, n * (V - b)], [n * (U - 0.3), ROOFY, n * (V - a)], [n * (U - 0.3), TOP, n * (V - a)], [n * (U - 0.3), TOP, n * (V - b)], PANEL, 0.85);
    if (k.detail < 2) k.hpoly('stone', n > 0 ? [[U - 0.4, V - b], [U + 0.12, V - b], [U + 0.12, V - a], [U - 0.4, V - a]] : [[-U - 0.12, a - V], [-U + 0.4, a - V], [-U + 0.4, b - V], [-U - 0.12, b - V]], [], SOFFIT - 0.25, PANEL, true);
  }
  for (const s of SLOTS) {
    k.wbox('stucco', w(U - 0.35), s - SW, s + SW, 18.45, 19.6, -0.1, 0, TERRACOTTA, 'bk');
    for (const [y0, y1] of [[11.2, 13.6], [15.2, 17.7]]) curtain(k, w(U - 0.27), s - SW, s + SW, y0, y1, 1.3, k.detail ? 9 : 1.25, FRAME, { depth: 0.05, t: 0.08 });
  }
  // under the slab
  const W = w(SIDEU), gl = (a: number, b: number) => curtain(k, w(SIDEU - 0.35), a, b, P, SOFFIT, 1.2, 9, 0x35312d, { lit: hash(a, n) < 0.7, depth: 0.05 });
  for (const [a, b] of [[V - FRONT, 7.1], [8.7, 10.6], [L - 10.6, L - 8.7], [L - 7.1, L - V + FRONT]]) k.wbox('stone', W, a, b, P - 0.4, SOFFIT, -1.5, 0, CONC, 'bt');
  for (const [a, b] of [[12.2, 18.2], [20, 28.8], [30.6, 36.6]]) k.wbox('stucco', W, a, b, P - 0.4, SOFFIT, -0.9, 0.25, TERRACOTTA, 'bt');
  for (const [a, b] of [[7.1, 8.7], [10.6, 12.2], [18.2, 20], [28.8, 30.6], [36.6, 38.2], [L - 8.7, L - 7.1]]) gl(a, b);
  if (k.detail === 0) { const [a, b] = [n > 0 ? 18.2 : 28.8, n > 0 ? 20 : 30.6]; k.wbox('stone', w(SIDEU - 0.35), (a + b) / 2 - 0.03, (a + b) / 2 + 0.03, P, P + 2.25, 0, 0.08, STEEL, 'b'); k.wbox('stone', w(SIDEU - 0.35), a, b, P + 2.2, P + 2.32, 0, 0.08, STEEL, 'kb'); for (const o of [-0.12, 0.12]) k.wbox('stone', w(SIDEU - 0.35), (a + b) / 2 + o - 0.02, (a + b) / 2 + o + 0.02, P + 0.8, P + 1.5, 0.05, 0.1, STEEL, ''); }
}

/** Lower storeys, the walk at plaza level round the library and its wall, the door on the court. */
const DOOR: [number, number] = [-2.2, 2.1];
const PARAPET: [UV, UV][] = [[[-U, V], [U, V]], [[U, V], [U, 10.4]], [[-U, 4.3], [-U, V]], [[7.6, -V], [-7.2, -V]]];
function low(k: HallKit, g: (u: number, v: number) => number): void {
  const R: UV[] = [[-U, V], [U, V], [U, -V], [-U, -V]];
  edges(R).forEach((e) => facade(k, e, [{ y0: -4, y1: P, color: CONC, joints: { pitch: 2.75, dark: 0.75, w: 0.04 } }], { frame: FRAME, blinds: 0, blindColor: 0, depth: 0.25, ground: (s) => g(e.a[0] + e.w.dir[0] * s - e.w.dir[1], e.a[1] + e.w.dir[1] * s + e.w.dir[0]) }, (f) => {
    if (e.i === 2) { if (f.open({ s0: U - DOOR[1], s1: U - DOOR[0], y0: 0.42, y1: 3.4, fill: 'none', depth: 0.45 })) f.then((w) => { const b: WallRef = { p0: [w.p0[0], w.p0[1] + 0.32], dir: w.dir }; curtain(k, b, U - DOOR[1], U - DOOR[0], 0.44, 3.4, 1.07, 2.3, FRAME, { lit: true, depth: 0.04, t: 0.1 }); if (k.detail === 0) lettering(k, b, U + 1.1, 2.05, 'HILDEBRAND HALL', 0.12, 0xb59a55, 0.05, 0.16); }); return; }
    if (e.i === 0) { for (let i = 0; i < 12; i++) { const s = 2.05 + i * 2.75; if (i === 5) f.open({ s0: s + 0.4, s1: s + 2.3, y0: g(0, V + 1), y1: g(0, V + 1) + 2.4, fill: 'door', doorColor: 0x5d574f }); else f.open({ s0: s + 0.25, s1: s + 2.5, y0: 2.1, y1: 4.4, panes: [2, 2] }); } return; }
    const at = (s: number) => (e.i === 1 ? V - s : s - V); for (let s = 1.4; s < e.len - 2; s += 2.75) if (at(s) > 12) f.open({ s0: s + 0.25, s1: s + 2.4, y0: 2.1, y1: 4.4, panes: [2, 2] });
  }));
  k.hpoly('stone', R, [], P, PAVE);
  k.hpoly('stone', R, [], SOFFIT, 0xc6c1b6, true);
  for (const [a, b] of PARAPET) { const e = wallAB(a, b); k.wbox('stone', e.w, 0, e.len, P, P + 1, -0.22, 0, CONC, 'b'); k.wbox('stone', e.w, 0, e.len, P + 1, P + 1.07, -0.26, 0.04, WHITE, 'k'); if (k.detail === 0) for (let s = 0.8; s < e.len - 0.6; s += 1.25) for (const o of [0.008, -0.228]) k.panel('stone', o > 0 ? e.w : { p0: b, dir: [-e.w.dir[0], -e.w.dir[1]] }, s - 0.13, s + 0.13, P + 0.2, P + 0.82, o > 0 ? o : -o - 0.0, 0x4d4a45); }
}

const CHIMNEYS: [number, number][] = [[-12.8, -19.1], [13, -19.1], [-12.8, 17.7], [13, 17.7]];
function roof(k: HallKit): void {
  k.hpoly('stone', [[-U + 0.3, -V + 0.3], [U - 0.3, -V + 0.3], [U - 0.3, V - 0.3], [-U + 0.3, V - 0.3]], [], ROOFY, ROOF);
  const R: UV[] = [[-14.4, 5.6], [-8.8, 5.6], [-8.8, 12.4], [8, 12.4], [8, 5], [14.2, 5], [14.2, -5.8], [8, -5.8], [8, -13.1], [-8.6, -13.1], [-8.6, -6], [-14.4, -6]];
  for (const e of edges(R)) k.wall(e.w, e.len, ROOFY, 22.25, [], { color: SALMON, depth: 0.1, groundShade: 0.95 });
  k.hpoly('stone', R, [], 22.2, 0xc3c1bc);
  plant(k, -13.6, -9.4, -5.9, -1.4, 22, 25.8, SALMON, 0); plant(k, -14.4, -8.6, -10.5, -6, ROOFY, 20.4, SALMON, 0);
  for (const [u, v] of CHIMNEYS) { plant(k, u - 1.7, u + 1.7, v - 2, v + 2, ROOFY, 22.65, 0xa19c92, 0); if (k.detail < 2) { k.hpoly('stone', [[u - 0.5, v - 0.5], [u + 0.5, v - 0.5], [u + 0.5, v + 0.5], [u - 0.5, v + 0.5]], [], 22.67, 0x4a4844); } }
  plant(k, -5, 8, 3.5, 11.6, 22.1, 23.6, 0xaab0b2, 0.5); plant(k, -4.8, -1.2, 3.4, 7, 23.5, 24.5, 0xc2c6c6, 0.4); plant(k, 0.3, 2.6, -3.6, 1.4, 22.1, 24.2, 0xb1b7b8, 0.5);
  if (k.detail < 2) { plant(k, -5, 1.5, -20, -16.4, ROOFY, 20, 0xb4babb, 0.5); plant(k, -10.4, -3, -15.4, -14, ROOFY, 20, 0xc3c7c7, 0); plant(k, 0.8, 2.6, -18.5, -14, ROOFY, 19.8, 0xc3c7c7, 0); }
}

function make(k: HallKit, g: (u: number, v: number) => number): void { for (const n of [-1, 1]) { long(k, n); short(k, n); } low(k, g); roof(k); }

const hildebrand: Landmark = {
  id: 'hildebrand-hall',
  name: 'Hildebrand Hall',
  replaces: ['w24025035'],
  views: [
    { name: 'From the plaza', pos: at3(-32, 7.6, -42), target: at3(-2, 12, -14) },
    { name: 'From the east', pos: at3(44, 7.6, -20), target: at3(8, 11.5, -4) },
  ],
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('hildebrand-hall', F, 36, patterned(ctx, F, 'library terracotta', crossTiles(0.33, 18.4)), (k) => make(k, g), 65, 180);
    const s = new Solids(ctx, new HallKit(F));
    s.box(-U, U, -V + 0.45, V, -5, P); s.box(-U, DOOR[0], -V, -V + 0.45, -5, P); s.box(DOOR[1], U, -V, -V + 0.45, -5, P); s.box(DOOR[0], DOOR[1], -V, -V + 0.45, 3.4, P); s.box(DOOR[0], DOOR[1], -V, -V + 0.45, -5, 0.42);
    s.box(-SIDEU, SIDEU, -GLASS, GLASS, P, SOFFIT); s.box(-U, U, -V, V, SOFFIT, ROOFY);
    for (const n of [-1, 1]) { const z = (a: number, b: number): [number, number] => [Math.min(n * a, n * b), Math.max(n * a, n * b)]; for (const [a, b] of COLU) s.box(a, b, ...z(GLASS, FRONT), P, SOFFIT); s.box(-U, U, ...z(V - 0.3, V), ROOFY, 19.7); s.box(...z(U - 0.35, U + 0.12), -V, V, ROOFY, TOP); }
    for (const [a, b] of PARAPET) { const e = wallAB(a, b), i: UV = [e.w.dir[1] * 0.22, -e.w.dir[0] * 0.22]; s.prism([a, b, [b[0] + i[0], b[1] + i[1]], [a[0] + i[0], a[1] + i[1]]], P, P + 1.07); }
    s.box(-14.4, 14.2, -6, 5, ROOFY, 22.2); s.box(-8.7, 8, -13.1, 12.4, ROOFY, 22.2); s.box(-13.6, -9.4, -5.9, -1.4, 22, 25.8); s.box(-14.4, -8.6, -10.5, -6, ROOFY, 20.4); s.box(-5, 8, 3.5, 11.6, 22, 23.6);
    for (const [u, v] of CHIMNEYS) s.box(u - 1.7, u + 1.7, v - 2, v + 2, ROOFY, 22.65);
    return lod;
  },
};
export default hildebrand;
