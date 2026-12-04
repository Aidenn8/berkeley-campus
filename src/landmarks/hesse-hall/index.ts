/**
 * Hesse Hall (engineering workshops): one tall floor of pale grey walls with quoined strips and flat arches of long
 * wedge stones over panelled timber doors, sawtooth skylights behind the parapet and two round stacks on the south side.
 *
 * Sources, all looked at:
 * - Campus access page (dac.berkeley.edu): the yard side with its doors, strips and lettering.
 * - Openverse (Flickr) pictures from Evans Hall: roof, stacks and the small-paned window of the south side.
 * - Parapet 10.15, roofs 8.15 and 9.35, three sawteeth up to 10.1, stacks 15.8: USGS lidar 2021.
 * The south side's bays follow the north's.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type V3, type WallRef } from '../halls/kit';
import { curtain, plant, roofDeck } from '../north/flat';
import { Face, rect, tint } from '../north/parts';

const BASE = 97.43;
const F = new Frame(-125, -251.5, (-17.169 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const WALL = 0xaab0b0, BLOCK = 0xb3b9b8, CAP = 0xbdc1be, DOOR = 0x5b3a2c, SASH = 0xcfd2ce, ROOF = 0xc4c0b2, STACK = 0xb39f8d;
const W = -31.1, E = 5.1, N = -17.1, S = 14.7, TOP = 10.15, DECK = 8.15, BAY = (E - W) / 3;

/** Two columns of raised blocks. */
function strip(k: HallKit, w: WallRef, s: number, y0: number, y1: number): void {
  if (k.detail === 2) return;
  if (k.detail === 1) { k.wbox('stone', w, s - 0.95, s + 0.95, y0, y1, 0, 0.05, BLOCK, 'kb'); return; }
  for (let y = y0, i = 0; y < y1 - 0.2; y += 0.62, i++) for (const q of [-1, 1]) { const a = i % 2 ? 0.95 : 0.72; k.wbox('stone', w, q < 0 ? s - a : s + 0.05, q < 0 ? s - 0.05 : s + a, y + 0.04, Math.min(y1, y + 0.58), 0, 0.07, BLOCK, 'k'); }
}

/** Door with quoined jambs, a flat arch of wedges, panels and a transom light. */
function door(k: HallKit, f: Face, s: number, width: number, h: number, light: number, g: number): void {
  const a = s - width / 2, b = s + width / 2, y1 = g + h + light;
  f.open({ s0: a, s1: b, y0: g + 0.02, y1: g + h, fill: 'door', doorColor: DOOR, depth: 0.3 }); if (light > 0) f.open({ s0: a, s1: b, y0: g + h + 0.12, y1, panes: [7, 2], depth: 0.25, lit: true });
  f.then((w) => {
    if (k.detail === 2) return;
    const P = (x: number, y: number, o: number): V3 => [w.p0[0] + w.dir[0] * x - w.dir[1] * o, y, w.p0[1] + w.dir[1] * x + w.dir[0] * o];
    for (const q of [-1, 1]) { const e = q < 0 ? a : b; if (k.detail) { k.wbox('stone', w, q < 0 ? e - 0.95 : e, q < 0 ? e : e + 0.95, g, y1, 0, 0.06, BLOCK, 'kb'); continue; } for (let y = g; y < y1 - 0.2; y += 0.62) k.wbox('stone', w, q < 0 ? e - 0.95 : e, q < 0 ? e : e + 0.95, y + 0.04, y + 0.58, 0, 0.07, BLOCK, 'k'); }
    const n = 7, t = width + 1.9; for (let i = 0; i < n; i++) { const x0 = a + (i * width) / n, x1 = a + ((i + 1) * width) / n, X0 = a - 0.95 + (i * t) / n, X1 = a - 0.95 + ((i + 1) * t) / n, H = i === 3 ? 2.1 : 1.55 + 0.12 * Math.min(i, 6 - i); k.quad('stone', P(x0 + 0.03, y1 + 0.02, 0.07), P(x1 - 0.03, y1 + 0.02, 0.07), P(X1 - 0.04, y1 + H, 0.07), P(X0 + 0.04, y1 + H, 0.07), i === 3 ? CAP : BLOCK); }
    if (k.detail) return;
    const c = Math.max(2, Math.round(width / 0.62)), r = Math.round(h / 0.62); for (let i = 0; i < c; i++) for (let j = 0; j < r; j++) k.panel('stone', w, a + ((i + 0.16) * width) / c, a + ((i + 0.84) * width) / c, g + ((j + 0.16) * h) / r, g + ((j + 0.84) * h) / r, -0.285, j === r - 1 || j === r - 2 ? 0x2b2f33 : tint(DOOR, 0.72)); k.panel('stone', w, s - 0.03, s + 0.03, g, g + h, -0.28, tint(DOOR, 0.5));
  });
}

function make(k: HallKit, g: (u: number, v: number) => number): void {
  const L = E - W, o = { frame: SASH, depth: 0.25 }, band = [{ y0: -1, y1: TOP, color: WALL }];
  const n: WallRef = { p0: [E, N], dir: DIR.N }, f = new Face(k, n, L, band, o), y = (s: number) => g(E - s, N - 0.5);
  door(k, f, BAY * 0.5, 2.7, 4.7, 1.6, y(BAY * 0.5)); door(k, f, BAY * 1.45, 3.7, 5.4, 1.8, y(BAY * 1.45)); door(k, f, BAY * 2.5, 2.1, 4.5, 0, y(BAY * 2.5));
  f.then(() => { lettering(k, n, BAY * 1.45 + 3.9, 3.9, 'HESSE HALL', 0.22, 0x23272a, 0.03, 0.18); }); f.done();
  const s: WallRef = { p0: [W, S], dir: DIR.S }, e = new Face(k, s, L, band, o); for (const b of [0.5, 1.5, 2.5]) for (const q of [-2.4, 2.4]) e.group(b * BAY + q, 1, 2.3, 0, 4.9, 8.1, { panes: [4, 4], t: 0, sill: CAP }); e.then(() => { if (k.detail === 0) for (const b of [0.5, 1.5, 2.5]) for (const q of [-2.4, 2.4]) k.wbox('stone', s, b * BAY + q - 1.3, b * BAY + q + 1.3, 4.74, 4.9, 0, 0.1, CAP, 'k'); }); e.done();
  k.wall({ p0: [W, N], dir: DIR.W }, S - N, -1, TOP, [], { color: WALL, depth: 0.1 }); k.wall({ p0: [E, S], dir: DIR.E }, S - N, -1, TOP, [], { color: WALL, depth: 0.1 });
  for (const w of [n, s]) { for (let i = 0; i <= 3; i++) strip(k, w, Math.min(L - 0.98, Math.max(0.98, i * BAY)), w === n ? 0 : 0.8, 8.9); k.wbox('stone', w, -0.05, L + 0.05, 9.0, 9.2, 0, 0.09, CAP, 'k'); k.wbox('stone', w, -0.3, L + 0.3, 9.5, 9.75, 0, 0.36, CAP, 'k'); if (k.detail === 0) for (let x = 0.1; x < L; x += 0.28) k.wbox('stone', w, x, x + 0.14, 9.32, 9.5, 0, 0.2, CAP, 'kt'); }
  // roof: flat west end, skylights, then three sawteeth with their glass to the north
  roofDeck(k, [[W, S], [E, S], [E, N], [W, N]], DECK, TOP, ROOF, CAP, 0.6); k.box('stone', W + 0.6, -19.3, DECK, 9.35, N + 0.6, S - 0.6, ROOF, 'b'); k.box('stone', -7.1, -6.6, DECK, TOP, N + 0.6, S - 0.6, CAP, 'b');
  for (const [a, b] of [[-18.9, -7.1], [-6.6, E - 0.7]]) {
    for (const [v0, v1] of [[-3.6, 1.2], [2.6, 7.3], [8.6, 13.4]]) { curtain(k, { p0: [b, v0], dir: DIR.N }, 0, b - a, DECK, TOP - 0.05, 1.5, 2.2, SASH, { lit: true }); k.upPoly('stone', [[a, TOP - 0.02, v0 - 0.12], [b, TOP - 0.02, v0 - 0.12], [b, DECK, v1], [a, DECK, v1]], ROOF, 1.02); for (const u of [a, b]) { const p: V3[] = [[u, DECK, v0], [u, DECK, v1], [u, TOP - 0.02, v0]]; k.poly('stone', u === b ? [p[1], p[0], p[2]] : p, CAP); } }
    if (k.detail < 2) for (const v of [-12.6, -7.4]) for (const u of a < -10 ? [-15.6, -10.8] : [-4, 0.6]) { k.box('stone', u - 0.9, u + 0.9, DECK, 8.9, v - 1.35, v + 1.35, CAP, 'bt'); k.hpoly('glassDark', rect(u - 0.9, u + 0.9, v - 1.35, v + 1.35), [], 8.9, 0x4c6470); }
  }
  if (k.detail < 2) { plant(k, -24.5, -21, -14, -11, 9.35, 11.6, 0xb4b1a8); plant(k, -29, -26.5, -3, 0, 9.35, 11.2, 0xa9694f); }
  for (const u of [-18.4, -15]) { k.column('stone', u, S + 1, 0.2, 15.8, 0.56, 0.5, STACK, k.detail ? 8 : 16); if (k.detail < 2) k.column('stone', u, S + 1, 15.45, 15.85, 0.58, 0.58, tint(STACK, 0.9), 12); }
}

const hall: Landmark = {
  id: 'hesse-hall',
  name: 'Hesse Hall',
  replaces: ['w24025438'],
  views: [{ name: 'Hesse Hall, the yard side', pos: at(-9, 3.8, -37), target: at(-13, 5, -17) }],
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number): number => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('hesse-hall', F, 32, hallMaterials(ctx), (k) => make(k, g), 50, 160);
    const s = new Solids(ctx, new HallKit(F)); s.box(W, E, N, S, -1, DECK); s.box(W, E, N, N + 0.6, 8, TOP); s.box(W, E, S - 0.6, S, 8, TOP); s.box(W, -19.3, N, S, 8, 9.35); for (const u of [-18.4, -15]) s.post(u, S + 1, 0.58, 0, 15.8);
    return lod as THREE.Object3D;
  },
};

export default hall;
