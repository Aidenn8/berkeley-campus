/**
 * Minor Hall (1941, optometry): white painted brick, long and plain, with grooved corners, tall windows on the first two floors,
 * an attic over the cornice between two hipped end blocks, and stone doorways with a small balustrade near both ends.
 *
 * Sources, all looked at:
 * - Wikimedia Commons picture of the east front from the south-east in this review's folder (2023: doorway, windows, cornice, attic).
 * - Cornice edge 16.3, attic eaves 19.2, roof 20.7 to 22.4 round the plant, end blocks with their steeper hips: USGS lidar 2021;
 *   NAIP aerial (red tile, grey plant deck).
 * West, north and south fronts have no photograph: their windows repeat the east front.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';
import { plant } from '../north/flat';
import { Face, envelope, flat, layRoof, pE, pN, pS, pW, rect, roofSolids, tint, type Wing } from '../north/parts';
import { shrubs } from '../campus/parts';

const BASE = 103.12;
const F = new Frame(272.955, 62.76, (-4.763 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const WALL = 0xc4c3bc, PALE = 0xc9c8c1, STONE = 0xbcbab1, SASH = 0x9fa79f, TILE = 0x96604f, ATTIC = 0xb9b7ae, DECK = 0xb5b4b0, DARK = 0x9a9992;
const U0 = -8.9, U1 = 8.15, V0 = -30.9, V1 = 30.9, B = 22.5; // walls; the end blocks begin at +-B
const C = 16.3, N = 14, BAY = (V1 - V0) / N;
const MID: Wing[] = [{ poly: rect(U0 - 0.35, U1 + 0.35, -B, B), planes: [pW(U0 - 0.35, 19.15, 0.42), pE(U1 + 0.35, 19.15, 0.42), flat(20.75)] }];
const ENDS: Wing[] = [[V0 - 0.6, -B + 0.5], [B - 0.5, V1 + 0.6]].map(([a, b]) => ({ poly: rect(U0 - 0.6, U1 + 0.6, a, b), planes: [pW(U0 - 0.6, C - 0.3, 0.95), pE(U1 + 0.6, C - 0.3, 0.95), a < 0 ? pN(V0 - 0.6, C - 0.35, 1.0) : pS(V1 + 0.6, C - 0.35, 1.0), flat(19.95)] }));
type Ground = (u: number, v: number) => number;

function portal(k: HallKit, w: WallRef, s: number, g: number): void {
  const y = g + 0.25, top = y + 5.6, W = 1.95;
  for (const q of [-1, 1]) k.wbox('stone', w, q > 0 ? s + 0.95 : s - W, q > 0 ? s + W : s - 0.95, g - 0.6, top, 0, 0.45, STONE, 'kb');
  k.wbox('stone', w, s - 0.95, s + 0.95, y + 4.4, top, 0, 0.45, STONE, 'k');
  if (k.detail === 0) { for (let h = y + 0.5; h < top; h += 0.5) for (const q of [-1, 1]) k.panel('stone', w, q > 0 ? s + 0.95 : s - W, q > 0 ? s + W : s - 0.95, h, h + 0.035, 0.455, tint(STONE, 0.75)); k.wbox('stone', w, s - 0.18, s + 0.18, y + 4.35, top, 0.45, 0.56, STONE, 'k'); }
  k.wbox('stone', w, s - W - 0.2, s + W + 0.2, top, top + 0.25, 0, 0.72, PALE, 'k'); k.wbox('stone', w, s - W, s + W, top + 1.0, top + 1.15, 0.2, 0.55, PALE);
  for (const q of [-1, 1]) k.wbox('stone', w, q > 0 ? s + W - 0.6 : s - W, q > 0 ? s + W : s - W + 0.6, top + 0.25, top + 1.0, 0.2, 0.55, PALE, 'bt');
  if (k.detail === 0) for (let x = -1.2; x < 1.25; x += 0.27) k.lathe('stone', w.p0[0] + w.dir[0] * (s + x) - w.dir[1] * 0.38, top + 0.25, w.p0[1] + w.dir[1] * (s + x) + w.dir[0] * 0.38, [[0.06, 0], [0.1, 0.22], [0.05, 0.5], [0.07, 0.75]], PALE, 5); else if (k.detail === 1) k.wbox('stone', w, s - 1.3, s + 1.3, top + 0.25, top + 1.0, 0.33, 0.42, DARK, 'bt');
}

function front(k: HallKit, w: WallRef, len: number, pos: number[], g: Ground, doors: number[], attic: [number, number] | null): void {
  const gs = (s: number): number => g(w.p0[0] + w.dir[0] * s, w.p0[1] + w.dir[1] * s);
  const f = new Face(k, w, len, [{ y0: -1.2, y1: C - 0.5, color: WALL }], { frame: SASH, depth: 0.22, blinds: 0.3, blindColor: 0xd9d8d0, ground: gs });
  pos.forEach((s, i) => {
    if (doors.includes(i)) { const y = gs(s) + 0.25; f.open({ s0: s - 0.95, s1: s + 0.95, y0: y, y1: y + 4.4, panes: [2, 4], depth: 0.35, lit: true } as HallOpening); f.then(() => portal(k, w, s, gs(s))); } else f.group(s, 1, 1.85, 0, 3.3, 6.7, { panes: [4, 4], t: 0, sill: PALE });
    f.group(s, 1, 1.85, 0, 8.7, 11.6, { panes: [4, 4], t: 0, sill: PALE }); f.group(s, 1, 1.75, 0, 13.3, 14.9, { panes: [2, 2], t: 0, sill: PALE });
  });
  f.then(() => {
    k.wbox('stone', w, -0.04, len + 0.04, 12.55, 12.75, 0, 0.1, PALE, 'k'); if (k.detail < 2) { k.wbox('stone', w, -0.03, len + 0.03, 7.6, 7.75, 0, 0.06, PALE, 'k'); k.wbox('stone', w, -0.2, len + 0.2, C - 0.7, C - 0.5, 0, 0.2, PALE, 'k'); }
    k.wbox('stone', w, -0.58, len + 0.58, C - 0.5, C - 0.02, 0, 0.58, PALE, 'k');
    if (k.detail === 0) { for (const a of [0, len - 1.5]) for (let y = 2.0; y < 15.4; y += 0.46) k.panel('stone', w, a, a + 1.5, y, y + 0.05, 0.012, DARK); for (let i = 1; i < pos.length - 1; i++) if (i % 3 === 2) { const s = (pos[i] + pos[i + 1]) / 2; k.wbox('stone', w, s - 0.06, s + 0.06, 1, C - 0.6, 0.02, 0.14, tint(WALL, 0.92), 'kb'); } }
  });
  f.done();
  if (!attic) return;
  const a = new Face(k, { p0: [w.p0[0] + w.dir[0] * attic[0], w.p0[1] + w.dir[1] * attic[0]], dir: w.dir }, attic[1] - attic[0], [{ y0: C - 0.1, y1: 19.2, color: ATTIC }], { frame: 0x4e5a58, depth: 0.16, blinds: 0.2 });
  for (const s of pos) a.group(s - attic[0], 1, 1.7, 0, 17.0, 18.3, { panes: [2, 1], t: 0 });
  a.then(() => k.wbox('stone', a.w, 0, a.len, 18.95, 19.12, 0, 0.35, PALE, 'k')); a.done();
}

function make(k: HallKit, g: Ground): void {
  const L = V1 - V0, W = U1 - U0, rowE = Array.from({ length: N }, (_, i) => (i + 0.5) * BAY), rowN = [2.9, W / 2, W - 2.9], mid: [number, number] = [V1 - B, V1 + B];
  front(k, { p0: [U1, V1], dir: DIR.E }, L, rowE, g, [1, N - 2], mid); front(k, { p0: [U0, V0], dir: DIR.W }, L, rowE, g, [], mid);
  front(k, { p0: [U0, V1], dir: DIR.S }, W, rowN, g, [], null); front(k, { p0: [U1, V0], dir: DIR.N }, W, rowN, g, [], null);
  for (const [v, dir] of [[B, DIR.S], [-B, DIR.N]] as [number, UV][]) k.panel('stone', { p0: [dir === DIR.S ? U0 : U1, v], dir }, 0, W, C, 19.2, 0, ATTIC); // ends of the attic over the hips
  const red = (f: ReturnType<typeof envelope>[number]) => (f.plane.a === 0 && f.plane.b === 0 ? { ...f, color: DECK } : f), st = { color: TILE, lay: 'seam' as const, pitch: 0.42, fascia: 0.1, fasciaColor: 0x7f7f7a, mat: 'tile' as const };
  layRoof(k, ENDS, envelope(ENDS).map(red), st); layRoof(k, MID, envelope(MID).map(red), st);
  // tiled screen round the plant deck
  const s0 = -5.3, s1 = 4.6, a = -27.2, b = 27.2, t = 22.4, i = 1.45, o = (p: UV[], y: number[]): V3[] => p.map(([u, v], n) => [u, y[n], v]);
  k.upPoly('tile', o([[s0, b], [s0, a], [s0 + i, a + i], [s0 + i, b - i]], [20.5, 20.5, t, t]), TILE); k.upPoly('tile', o([[s1, a], [s1, b], [s1 - i, b - i], [s1 - i, a + i]], [20.5, 20.5, t, t]), TILE);
  k.upPoly('tile', o([[s0, a], [s1, a], [s1 - i, a + i], [s0 + i, a + i]], [19.9, 19.9, t, t]), TILE); k.upPoly('tile', o([[s1, b], [s0, b], [s0 + i, b - i], [s1 - i, b - i]], [19.9, 19.9, t, t]), TILE);
  for (const [w, l] of [[{ p0: [s0 + i, b - i], dir: DIR.E }, b - a - 2 * i], [{ p0: [s1 - i, a + i], dir: DIR.W }, b - a - 2 * i], [{ p0: [s0 + i, a + i], dir: DIR.S }, s1 - s0 - 2 * i], [{ p0: [s1 - i, b - i], dir: DIR.N }, s1 - s0 - 2 * i]] as [WallRef, number][]) k.panel('stone', w, 0, l, 20.7, t, 0, DARK);
  k.hpoly('stone', rect(s0 + i, s1 - i, a + i, b - i) as UV[], [], 20.78, DECK);
  if (k.detail < 2) for (const [p, q, h] of [[-21, -18.5, 22.2], [-13, -8, 22.6], [-6.5, -3.5, 22.8], [3.5, 8.5, 22.5], [12, 14.5, 22.4], [18, 20, 21.8]]) plant(k, -2.2, 1.6, p, q, 20.78, h, 0xa9a9a6);
  if (k.detail < 2) { const y = g(9.6, 0); shrubs(k, [9.3, -16], [9.3, 15], y - 0.05, y, 0.45, 0x5c6f4c, 0.9); }
}

const hall: Landmark = {
  id: 'minor-hall',
  name: 'Minor Hall',
  replaces: ['w24024672'],
  views: [{ name: 'Minor Hall, the east front', pos: at(27, 4.2, 36), target: at(8, 8.5, 8) }],
  clearTrees: [{ x: F.x(10, 24.3), z: F.z(10, 24.3), r: 2.5 }],
  clearProps: [{ x: F.x(10, 24.3), z: F.z(10, 24.3), r: 3 }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('minor-hall', F, 33, hallMaterials(ctx), (k) => make(k, g), 60, 180);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F, 1);
    roofSolids(s, walk, [...ENDS, ...MID], envelope([...ENDS, ...MID]), 15.8, 0.3);
    s.box(U0, U1, V0, V1, -1, C); s.box(U0, U1, -B, B, C, 19.2); s.box(-5.3, 4.6, -27, 27, 20, 22.3);
    for (const q of [-1, 1]) { const v = q * (V1 - 1.5 * BAY); for (const d of [-1, 1]) s.box(U1, U1 + 0.45, v + Math.min(d * 0.95, d * 1.95), v + Math.max(d * 0.95, d * 1.95), 0, 7.5); ctx.addLamp(F.x(U1 + 0.3, v), BASE + g(U1 + 1, v) + 4.0, F.z(U1 + 0.3, v), { intensity: 0.5 }); }
    s.walk(walk, 'minor-walkable');
    return lod as THREE.Object3D;
  },
};

export default hall;
