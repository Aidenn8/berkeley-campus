/**
 * Genetics and Plant Biology Building: white concrete panels, a strip of square teal windows with louvred shutters, a ground floor open on
 * two round columns, and a red tiled roof whose middle rises between two white chimneys.
 *
 * Sources, all looked at:
 * - Campus access page (dac.berkeley.edu): the whole south side from the lawn.
 * - Eaves 10.1, ridges 14.0 and 18.5, slope 0.6, chimneys 20.3: USGS lidar 2021; NAIP aerial for the roof, the awning and the tables.
 * The north, west and east sides have no photograph and repeat the south side's windows.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { shrubs } from '../campus/parts';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type UV, type V3, type WallRef } from '../halls/kit';
import { curtain, edges } from '../north/flat';
import { Face, envelope, gable, layRoof, pE, pN, pS, pW, rect, roofSolids, type Wing } from '../north/parts';

const BASE = 73.86;
const F = new Frame(-610.1045, -148.1732, (-4.45 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const WALL = 0xc9c6ba, TEAL = 0x48727a, TEAL2 = 0x5b858b, TILE = 0x9d5a49, EAVE = 0x54443f, BLUE = 0x2f4c70;
const Y = 10.1, SL = 0.6, W = -25.1, E = 24.8, S = 13.9, N = -15.2, M = 0.8, NW = -16.1, NE = 15.8, CW = -8.8, CE = 8.3, RC = { u0: -9, u1: 8.1, v: 11, y: 4.65 };
const WINGS: Wing[] = [
  { poly: rect(W, E, M, S), planes: [pS(S, Y, SL), pN(M, Y, SL)] },
  { poly: rect(NW, NE, N, -2.2), planes: [pN(N, Y, SL), pS(-2.2, Y, SL)] },
  { poly: rect(NW, NE, -8.8, 7.3), planes: [pW(NW, Y - 0.1, SL), pE(NE, Y - 0.1, SL), { a: 0, b: 0, c: 13.8 }] },
  { poly: rect(CW, CE, N, S), planes: [pS(S, Y, SL), pN(N, Y, SL)] },
];
/** Walls, a little behind the eaves; the south front is cut up for its open ground floor. */
const RING: UV[] = [[W + 0.3, S - 0.4], [E - 0.3, S - 0.4], [E - 0.3, M + 0.4], [NE - 0.3, M + 0.4], [NE - 0.3, N + 0.4], [NW + 0.3, N + 0.4], [NW + 0.3, M + 0.4], [W + 0.3, M + 0.4]];
type Ground = (u: number, v: number) => number;

function win(k: HallKit, f: Face, w: WallRef, s: number, y0: number, y1: number, shut: number): void {
  if (!f.open({ s0: s - 0.85, s1: s + 0.85, y0, y1, panes: [4, 2] })) return;
  f.then(() => { if (k.detail === 2) return; k.wbox('stone', w, s - 0.95, s + 0.95, y0 - 0.13, y0, 0, 0.1, TEAL2, 'k'); const a = shut === 2 ? s - 0.85 : s, n = k.detail ? 1 : 2; if (shut) for (let i = 0; i < n * (shut === 2 ? 2 : 1); i++) { const d = 0.85 / n, q = a + i * d; k.wbox('stone', w, q + 0.02, q + d - 0.02, y0, y1, -0.14, -0.06, i % 2 ? TEAL : TEAL2, 'k'); if (k.detail === 0) for (let y = y0 + 0.2; y < y1; y += 0.28) k.panel('stone', w, q + 0.05, q + d - 0.05, y, y + 0.06, -0.05, 0x35585f); } });
}

function make(k: HallKit, g: Ground): void {
  const J = { pitch: 0.77, dark: 0.9, w: 0.025 };
  edges(RING).forEach(({ w, len, i }) => {
    const gs = (s: number): number => g(w.p0[0] + w.dir[0] * s - w.dir[1] * 0.5, w.p0[1] + w.dir[1] * s + w.dir[0] * 0.5), o = { frame: TEAL, depth: 0.3, blinds: 0.3, blindColor: 0xaeb5ad, ground: gs };
    if (i === 0) {
      const sx = (u: number): number => u - w.p0[0], f = new Face(k, w, len, [{ y0: RC.y, y1: Y - 0.1, color: WALL, joints: J }], { ...o, ground: undefined }), sh = [1, 0, 1, 0, 2, 0, 0, 0, 0, 0, 2, 2];
      for (let j = 0; j < 12; j++) win(k, f, w, sx(-17 + j * 3), 6.1, 8.35, sh[j]); f.done();
      for (const [a, b] of [[0, sx(RC.u0)], [sx(RC.u1), len]]) { const l = new Face(k, { p0: [w.p0[0] + a, w.p0[1]], dir: w.dir }, b - a, [{ y0: -0.6, y1: RC.y, color: WALL, joints: J }], o); if (a === 0) l.open({ s0: 5.9, s1: 13.4, y0: 1.2, y1: 3.9, panes: [8, 2], lit: true }); l.done(); if (k.detail < 2) k.wbox('stone', w, a, b, 2.65, 2.85, 0, 0.1, 0xbdbaae, 'k'); }
      ['GENETICS AND', 'PLANT BIOLOGY', 'BUILDING'].forEach((t, q) => lettering(k, w, sx(11.2), 4.0 - q * 0.42, t, 0.26, 0x6b6a62, 0.02, 0.18));
      return;
    }
    const f = new Face(k, w, len, [{ y0: -0.6, y1: Y - 0.1, color: WALL, joints: J }], o), n = Math.round(len / 3.1), p = len / n;
    for (let j = 0; j < n; j++) { const s = (j + 0.5) * p; win(k, f, w, s, 6.1, 8.35, (i * 3 + j * 2) % 5 === 0 ? 1 : 0); if (i === 4 && Math.abs(j - (n - 1) / 2) < 1) continue; if ((i + j) % 2) win(k, f, w, s, 2.6, 4.3, 0); }
    if (i === 4) f.open({ s0: len / 2 - 2.4, s1: len / 2 + 2.4, y0: gs(len / 2), y1: 4.5, panes: [6, 3], lit: true, depth: 0.8 });
    f.done();
  });
  // open ground floor: teal glass behind two round columns
  const back: WallRef = { p0: [RC.u0, RC.v], dir: DIR.S }, L = RC.u1 - RC.u0, gr = g(0, 12.4);
  curtain(k, back, 0, L, gr - 0.1, RC.y, 1.2, 0.9, TEAL, { lit: true, t: 0.05 }); k.hpoly('stone', rect(RC.u0, RC.u1, RC.v, S - 0.4), [], RC.y, 0xa9a79d, true);
  k.wall({ p0: [RC.u0, S - 0.4], dir: DIR.E }, S - 0.4 - RC.v, gr - 0.6, RC.y, [], { color: WALL, depth: 0.1 }); k.wall({ p0: [RC.u1, RC.v], dir: DIR.W }, S - 0.4 - RC.v, gr - 0.6, RC.y, [], { color: WALL, depth: 0.1 });
  for (const u of [-3.4, 2.6]) k.column('stone', u, S - 0.95, gr - 0.5, RC.y, 0.42, 0.42, 0xc3c0b3, k.detail ? 8 : 14);
  if (k.detail < 2) { for (const q of [-1, 0.02]) { k.wbox('wood', back, -3 - RC.u0 + 1.6 + q * 1.0, -3 - RC.u0 + 1.6 + q * 1.0 + 0.95, gr, gr + 2.4, 0.05, 0.1, 0x9a6b43, 'k'); k.wbox('glassDark', back, -3 - RC.u0 + 1.72 + q * 1.0, -3 - RC.u0 + 1.6 + q * 1.0 + 0.83, gr + 0.25, gr + 2.28, 0.1, 0.11, 0x3b4546, 'k'); } for (const u of [-6.4, -0.4, 5.4]) { k.alwaysLit = true; k.box('glass', u - 0.25, u + 0.25, RC.y - 0.04, RC.y, 12, 12.5, 0xffffff, 't'); k.alwaysLit = false; } }
  // roof
  layRoof(k, WINGS, envelope(WINGS), { color: TILE, lay: 'seam', pitch: 0.42, fascia: 0.42, fasciaColor: EAVE, soffitColor: EAVE, mat: 'tile' });
  for (const [x, a, b, dir] of [[W + 0.3, M + 0.4, S - 0.4, DIR.W], [E - 0.3, M + 0.4, S - 0.4, DIR.E], [NW + 0.3, N + 0.4, -2.6, DIR.W], [NE - 0.3, N + 0.4, -2.6, DIR.E]] as [number, number, number, UV][]) { const w: WallRef = { p0: [x, dir === DIR.W ? a : b], dir }, l = b - a; gable(k, w, [[0, Y - 0.12], [l, Y - 0.12], [l / 2, Y - 0.25 + (l / 2 + 0.4) * SL]], WALL); }
  const top = (v: number): number => Math.min(Y + (S - v) * SL, Y + (v - N) * SL) - 0.12, mid = (S + N) / 2;
  for (const [x, dir] of [[CW + 0.12, DIR.W], [CE - 0.12, DIR.E]] as [number, UV][]) { const P = (v: number, y: number): V3 => [x, y, v], q = [P(7.6, 12.5), P(7.6, top(7.6)), P(mid, top(mid)), P(-9, top(-9)), P(-9, 12.5)]; k.poly('stone', dir === DIR.W ? q : q.reverse(), 0xbfbcb0); }
  for (const u of [-7.1, 6.9]) { k.box('stone', u - 1.55, u + 1.55, 15.8, 20.0, -2.9, 1.1, WALL, 'b'); k.box('stone', u - 1.68, u + 1.68, 20.0, 20.35, -3.05, 1.25, 0x4e4541, ''); }
  // awning over the café window and its tables
  const aw: V3[] = [[-18.8, 4.35, S - 0.4], [-9.8, 4.35, S - 0.4], [-9.8, 3.35, S + 1.4], [-18.8, 3.35, S + 1.4]]; k.upPoly('stone', aw, BLUE); if (k.detail < 2) { k.poly('stone', aw.map(([a, b, c]) => [a, b - 0.02, c] as V3).reverse(), 0x2a4263, 0.8); k.box('stone', -18.8, -9.8, 3.1, 3.35, S + 1.38, S + 1.42, BLUE, ''); }
  if (k.detail < 2) { for (const [u, v] of [[-10.5, 18.2], [-7, 18.2], [-10.5, 21.6], [-7, 21.6], [-14.2, 21.8]]) { const y = g(u, v); k.column('stone', u, v, y, y + 2.45, 0.03, 0.03, 0x8b8c88, 5); k.column('stone', u, v, y + 2.0, y + 2.55, 1.35, 0.05, BLUE, 6); k.column('stone', u, v, y + 0.7, y + 0.75, 0.55, 0.55, 0xb7b7b0, 8); for (const q of [-0.95, 0.65]) k.box('stone', u + q, u + q + 0.4, y + 0.1, y + 0.45, v - 0.2, v + 0.2, 0x6d7276, 'b'); } shrubs(k, [13, S], [23, S], g(13, 14), g(23, 14), 0.4, 0x5d7846); }
}

const hall: Landmark = {
  id: 'genetics-building',
  name: 'Genetics and Plant Biology Building',
  replaces: ['w24024685'],
  views: [{ name: 'Genetics and Plant Biology from the lawn', pos: at(14, 5, 46), target: at(-2, 7, 10) }],
  clearProps: [{ x: F.x(-10, 20), z: F.z(-10, 20), r: 4 }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('genetics-building', F, 32, hallMaterials(ctx), (k) => make(k, g), 50, 150);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F);
    s.box(W + 0.3, RC.u0, M, S - 0.4, -1, Y); s.box(RC.u1, E - 0.3, M, S - 0.4, -1, Y); s.box(RC.u0, RC.u1, M, RC.v, -1, Y); s.box(RC.u0, RC.u1, RC.v, S - 0.4, RC.y, Y); s.box(NW + 0.3, NE - 0.3, N + 0.4, M, -1, Y);
    for (const u of [-3.4, 2.6]) s.post(u, S - 0.95, 0.42, 0, RC.y); for (const u of [-7.1, 6.9]) s.box(u - 1.55, u + 1.55, -2.9, 1.1, 15, 20.35); for (const [u, v] of [[-10.5, 18.2], [-7, 18.2], [-10.5, 21.6], [-7, 21.6], [-14.2, 21.8]]) s.post(u, v, 0.55, 0, g(u, v) + 0.75);
    roofSolids(s, walk, WINGS, envelope(WINGS), Y - 0.4, 0.5); s.walk(walk, 'genetics-roof');
    ctx.addLamp(F.x(-0.4, 12.4), BASE + 4.3, F.z(-0.4, 12.4), { intensity: 1 });
    return lod as THREE.Object3D;
  },
};

export default hall;
