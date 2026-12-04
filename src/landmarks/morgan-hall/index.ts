/**
 * Morgan Hall (nutritional sciences): a tan plaster block of three storeys over a basement on the low side, with wide steel windows
 * between flat piers, a low entrance wing with an open porch, and the folded screen of dark timber frames round its brick court.
 *
 * Sources, all looked at:
 * - Campus access page (dac.berkeley.edu): the porch with the name, the court with the timber screen and the windows behind it.
 * - Coping 18.7, roof 17.6, plant rooms 20.5 and 21.2, low wing 8.9, and the walls' places (the outline in the map lies 3 m further east): USGS
 *   lidar 2021; NAIP aerial.
 * The west, north and south sides have no photograph and repeat the court's windows.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { shrubs } from '../campus/parts';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type UV, type WallRef } from '../halls/kit';
import { edges, offset, plant, roofDeck } from '../north/flat';
import { Face } from '../north/parts';

const BASE = 75.88;
const F = new Frame(-557.445, -134.4454, (-5.271 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const WALL = 0xb3a28a, TRIM = 0xbcae98, SASH = 0x55524b, LOWW = 0xb5a982, FASCIA = 0x544d41, TIMBER = 0x3f3e38, ROOF = 0xb6bbbd, BRICK = 0x8d5f50;
const W = -19.5, E = -2.7, N = -32.7, S = 27.8, NE = 13, NS = -17.3, DECK = 17.6, TOP = 18.7, G0 = 4.15;
const RING: UV[] = [[W, S], [E, S], [E, NS], [NE, NS], [NE, N], [W, N]];
const ROWS: [number, number][] = [[G0 + 0.15, 7.5], [9.3, 11.7], [13.5, 15.9]];
const PORCH = { v0: 12.1, v1: 17, u1: 6.8, y: 8.45, top: 8.95 };
type Ground = (u: number, v: number) => number;

/** One frame of the court's screen, from a to b, with its rails and the small coloured panels hung in it. */
function frame(k: HallKit, a: UV, b: UV, y: number, i: number): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), w: WallRef = { p0: a, dir: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] }, m = i % 2 ? (s: number) => len - s : (s: number) => s;
  const bar = (s0: number, s1: number, y0: number, y1: number, d = 0.07, c = TIMBER): void => k.wbox('wood', w, Math.min(m(s0), m(s1)), Math.max(m(s0), m(s1)), y + y0, y + y1, -d, d, c, '');
  bar(0, 0.2, 0, 3.3, 0.1); bar(len - 0.2, len, 0, 3.3, 0.1); bar(0.2, len - 0.2, 3.1, 3.3, 0.1); bar(0.2, len - 0.2, 0.22, 0.4, 0.1);
  if (k.detail) return;
  bar(0.2, len - 0.2, 1.35, 1.45); bar(0.75, 0.85, 1.45, 3.1); bar(0.85, len - 0.2, 2.55, 2.65); bar(len - 0.75, len - 0.65, 0.4, 1.35);
  for (const q of [0.65, 0.95]) bar(len - 0.65, len - 0.2, q, q + 0.08); bar(0.22, 0.7, 0.8, 1.33, 0.03, [0xa59c8d, 0x9d7a68, 0x8d9478][i % 3]); if (i % 2) bar(len - 0.85, len - 0.22, 2.68, 3.08, 0.02, 0x8c9582);
}

function make(k: HallKit, g: Ground): void {
  edges(RING).forEach(({ w, len, i }) => {
    const gs = (s: number): number => g(w.p0[0] + w.dir[0] * s - w.dir[1] * 0.5, w.p0[1] + w.dir[1] * s + w.dir[0] * 0.5), n = Math.round(len / 4.25), p = len / n, court = i === 1;
    const f = new Face(k, w, len, [{ y0: -0.8, y1: TOP, color: WALL }], { frame: SASH, depth: 0.22, blinds: 0.5, blindColor: 0xc8c2b0, ground: gs });
    for (let j = 0; j < n; j++) {
      const s = (j + 0.5) * p, v = S - s, inWing = court && v > PORCH.v1 - 0.4, porch = court && v > PORCH.v0 - 1.5 && !inWing;
      ROWS.forEach(([a, b], r) => { if (r === 0 && (inWing || porch)) return; const y0 = Math.max(a, r === 0 ? gs(s) + 0.15 : a); if (b - y0 > 1) f.open({ s0: s - 1.3, s1: s + 1.3, y0, y1: b, panes: [3, 3] }); });
      if (gs(s) < 1.4) f.open({ s0: s - 1.3, s1: s + 1.3, y0: gs(s) + 1.1, y1: gs(s) + 2.5, panes: [3, 2] });
      f.then(() => { if (k.detail === 2) return; for (const [a, b] of ROWS) if (a > 5 || !(inWing || porch)) { if (a > 5) k.wbox('stone', w, s - 1.42, s + 1.42, a - 0.14, a, 0, 0.08, TRIM, 'k'); if (k.detail === 0) { k.wbox('stone', w, s - 1.42, s - 1.3, a, b, 0, 0.06, TRIM, 'k'); k.wbox('stone', w, s + 1.3, s + 1.42, a, b, 0, 0.06, TRIM, 'k'); } k.wbox('stone', w, s - 1.42, s + 1.42, b, b + 0.12, 0, 0.06, TRIM, 'k'); } });
    }
    if (court) { const sd = S - (PORCH.v0 + PORCH.v1) / 2; f.open({ s0: sd - 1.3, s1: sd + 1.3, y0: G0, y1: 7.6, panes: [3, 3], lit: true }); f.then(() => { for (const q of [-0.85, 0.05]) k.wbox('metal', w, sd + q, sd + q + 0.8, G0 + 1.0, G0 + 1.1, -0.18, -0.1, 0xb9bab5, 'k'); if (k.detail < 2) k.wbox('stone', w, sd - 1.3, sd + 1.3, G0 + 2.2, G0 + 2.32, -0.2, -0.1, 0xb9b5a8, 'k'); }); }
    f.then(() => { if (k.detail < 2) for (let j = 0; j <= n; j++) { const a = Math.max(0, j * p - 0.62), b = Math.min(len, j * p + 0.62); k.wbox('stone', w, a, b, 8.2, 16.6, 0, 0.07, 0xb8a891, 'kb'); } });
    f.done();
  });
  // roof: thin projecting slab, deck, plant rooms
  const out = offset(RING, -0.65), ins = offset(RING, 0.8); k.hpoly('stone', out, [[...RING].reverse()], TOP - 0.28, 0x9b8f7b, true); edges(out).forEach(({ w, len }) => k.panel('stone', w, 0, len, TOP - 0.28, TOP, 0, 0x8d8371)); k.hpoly('stone', out, [[...ins].reverse()], TOP, 0xb9bbb8); roofDeck(k, ins, DECK, TOP - 0.02, ROOF, 0xb9bbb8, 0.1);
  plant(k, -15.4, -4.4, N + 1.9, 0, DECK, 20.5, 0xb0a58f, 0.45); plant(k, -16.4, -13.2, 5.2, 18, DECK, 21.2, 0xb0a58f, 0.45); if (k.detail < 2) plant(k, -13.2, -9.4, 14.2, 18, DECK, 21.2, 0xb0a58f, 0);
  // low wing and its porch
  const lw: UV[] = [[-7.3, 32.6], [PORCH.u1, 32.6], [PORCH.u1, PORCH.v1], [E, PORCH.v1], [E, S], [-7.3, S]];
  edges(lw).forEach(({ w, len, i }) => { if (i === 3 || i === 4) return; const gs = (s: number): number => g(w.p0[0] + w.dir[0] * s - w.dir[1] * 0.5, w.p0[1] + w.dir[1] * s + w.dir[0] * 0.5), f = new Face(k, w, len, [{ y0: -0.6, y1: PORCH.y, color: LOWW }], { frame: SASH, depth: 0.2, ground: gs }); if (i === 0) for (const s of [3, 7, 11]) f.open({ s0: s - 1.3, s1: s + 1.3, y0: 5.6, y1: 7.6, panes: [3, 2] }); f.done(); if (i === 1) lettering(k, w, len - 5.4, 7.0, 'AGNES FAY MORGAN HALL', 0.3, 0x77705c, 0.03, 0.2); });
  const slab: UV[] = [[-7.8, 33.1], [7.4, 33.1], [7.4, 11.7], [E, 11.7], [E, S], [-7.8, S]]; k.hpoly('stone', slab, [], PORCH.y, 0x8d7a66, true); k.hpoly('stone', slab, [], PORCH.top, 0xd2cec2); edges(slab).forEach(({ w, len, i }) => { if (i !== 3 && i !== 4) k.panel('stone', w, 0, len, PORCH.y, PORCH.top, 0, FASCIA); });
  for (let i = 0; i < 4; i++) { const u = 6.75 - i * 2.35; k.box('stone', u - 0.7, u, g(u, 12) - 0.3, PORCH.y, 11.95, 12.3, 0xb7ae99, 'tb'); }
  if (k.detail < 2) for (let i = 0; i < 3; i++) { const u = 4.9 - i * 2.5, v = (PORCH.v0 + PORCH.v1) / 2; k.box('stone', u - 0.55, u + 0.55, PORCH.y - 0.06, PORCH.y, v - 0.55, v + 0.55, 0xd0cabb, 't'); k.alwaysLit = true; k.box('glass', u - 0.16, u + 0.16, PORCH.y - 0.5, PORCH.y - 0.2, v - 0.16, v + 0.16, 0xffffff, ''); k.alwaysLit = false; }
  // the folded screen, planters and benches of the court
  if (k.detail < 2) {
    let a: UV = [14.6, 9.3]; for (let i = 0; i < 9; i++) { const b: UV = [i % 2 ? 14.6 : 13.7, a[1] - 2.55]; frame(k, a, b, g(a[0], a[1]) - 0.05, i); a = b; }
    for (const [u, v, l] of [[2.5, -14.6, 3.4], [0.6, -3, 2.4], [6, 3.5, 2.4]]) { const y = g(u, v); k.box('stone', u - l / 2, u + l / 2, y - 0.2, y + 0.5, v - 0.9, v + 0.9, BRICK, 'b'); k.bush(u, v, y + 0.75, 0.75, 0x5b7a45, 0.7); }
    for (const [u, v] of [[9.5, 4], [9, -5], [5, -9.5]]) { const y = g(u, v); k.box('wood', u - 0.9, u + 0.9, y + 0.4, y + 0.48, v - 0.22, v + 0.22, 0x7c6a52, ''); for (const q of [-0.65, 0.45]) k.box('stone', u + q, u + q + 0.2, y - 0.1, y + 0.4, v - 0.18, v + 0.18, 0x9d968a, 'b'); }
    shrubs(k, [7.7, 31.5], [7.7, 19.5], g(8, 31.5), g(8, 19.5), 0.75, 0x44602f);
  }
}

const hall: Landmark = {
  id: 'morgan-hall',
  name: 'Morgan Hall',
  replaces: ['w24024680'],
  views: [{ name: 'Morgan Hall, the court', pos: at(27, 6, 14), target: at(0, 8, 4) }],
  clearTrees: [{ x: F.x(2, 14.5), z: F.z(2, 14.5), r: 3 }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('morgan-hall', F, 42, hallMaterials(ctx), (k) => make(k, g), 60, 170);
    const s = new Solids(ctx, new HallKit(F));
    s.box(W, E, N, S, -1, DECK); s.box(E - 0.1, NE, N, NS, -1, DECK); s.box(-15.4, -4.4, N + 1.9, 0, DECK, 20.5); s.box(-16.4, -13.2, 5.2, 18, DECK, 21.2); s.box(E - 0.1, PORCH.u1, PORCH.v1, 32.6, -1, PORCH.top); s.box(-7.3, E, S - 0.1, 32.6, -1, PORCH.top); s.box(E, 7.4, 11.7, PORCH.v1, PORCH.y, PORCH.top);
    for (let i = 0; i < 4; i++) s.box(6.05 - i * 2.35, 6.75 - i * 2.35, 11.95, 12.3, 2, PORCH.y);
    for (let i = 0; i < 10; i++) { const u = i % 2 ? 13.7 : 14.6, v = 9.3 - i * 2.55, y = g(u, v); s.box(u - 0.15, u + 0.15, v - 0.15, v + 0.15, y - 0.3, y + 3.2); } for (let i = 0; i < 9; i++) { const v = 9.3 - (i + 0.5) * 2.55, y = g(14.1, v); s.box(13.95, 14.35, v - 1.1, v + 1.1, y - 0.3, y + 1.3); }
    ctx.addLamp(F.x(2.4, 14.5), BASE + 7.9, F.z(2.4, 14.5), { intensity: 0.9 });
    return lod as THREE.Object3D;
  },
};

export default hall;
