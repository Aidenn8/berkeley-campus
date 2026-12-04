/**
 * Old Art Gallery (John Galen Howard, 1904, as the campus powerhouse): a tall red-brick shed with arched bays under friezes of
 * small brick arches, parapet gables, a tiled roof with a long skylight, and beside its round-arched door two mosaics of 1936-37.
 * The mosaics (Helen Bruton and Florence Alston Swift) are only suggested here by plain areas of their colours.
 *
 * Sources, all looked at:
 * - https://news.berkeley.edu/2023/04/04/love-those-mosaic-murals-repairs-begin-on-1904-uc-berkeley-building/ (door, canopy, both
 *   panels, west and south sides, skylight).
 * - Wikimedia Commons picture of the east side in this folder's review (2023: door bay and the bays next to it).
 * - Walls, eaves 9.3, ridge 13.1, skylight 13.95, gables to 14.0, flat annex 5.05: USGS lidar 2021; NAIP aerial.
 * The annex to the north was seen only from above and behind a tree; its doors are a guess.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, archRing, buildLevels, hash, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';
import { edges, plant, roofDeck } from '../north/flat';
import { patterned } from '../north/pattern';
import { envelope, layRoof, pE, pW, rect, roofSolids, tint, type Wing } from '../north/parts';
import { BRICKS, scallops, shrubs } from '../campus/parts';

const BASE = 83.68;
const F = new Frame(-73.089, 165.784, (-9.56 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const BRICK = 0x805a50, NICHE = 0x78544b, RING = 0x88635a, TILE = 0x8d5a4d, WOOD = 0x564a46, PIPE = 0x4d433d, GOLD = 0xa8935f, BLUE = 0x4f6a80, PALE = 0xc4bfb2, COPPER = 0x6b8577, GLASS = 0x55626b;
const U0 = -5.65, U1 = 8.85, V0 = -7.75, V1 = 16.95, UM = 1.6, VM = (V0 + V1) / 2;
const EV = 9.3, SL = 0.5, OV = 0.45, BAY = 5.7, NW = 4.5, D = 0.13; // eaves, slope, overhang, bays and niches
const ROOF: Wing[] = [{ poly: rect(U0 - OV, U1 + OV, V0 + 0.5, V1 - 0.5), planes: [pW(U0 - OV, EV, SL), pE(U1 + OV, EV, SL)] }];
const ANNEX: UV[] = [[-14, -16], [-12.4, -6.9], [5.2, -8.3], [3.7, -18], [2.8, -17.9], [2.6, -18.8]];
type Ground = (u: number, v: number) => number;

/** Plain areas of colour standing for the mosaics: sky, buildings, a low wall and draped figures. */
function mosaic(k: HallKit, w: WallRef, c: number, y0: number, y1: number, south: boolean): void {
  const P = (s: number, y: number, o: number): V3 => [w.p0[0] + w.dir[0] * s - w.dir[1] * o, y, w.p0[1] + w.dir[1] * s + w.dir[0] * o], s0 = c - NW / 2, H = y1 - y0, X = (t: number) => s0 + t * NW, Y = (t: number) => y0 + t * H;
  const box = (a: number, b: number, p: number, q: number, o: number, col: number): void => k.panel('stone', w, X(a), X(b), Y(p), Y(q), o, col), robe = (x: number, p: number, q: number, wd: number, col: number): void => { k.poly('stone', [P(X(x - wd), Y(p), 0.035), P(X(x + wd), Y(p), 0.035), P(X(x + wd * 0.55), Y(q), 0.035), P(X(x - wd * 0.55), Y(q), 0.035)], col); box(x - 0.028, x + 0.028, q, q + 0.085, 0.035, 0x8a6650); };
  box(0, 1, 0, 1, 0.01, 0xbdb391); box(0, 1, 0, 0.06, 0.02, 0x557b76); box(0, 1, 0.06, 0.3, 0.015, 0xb39a88);
  if (k.detail === 2) return;
  if (south) { box(0, 0.26, 0.36, 0.86, 0.02, 0xa48288); box(0.7, 0.95, 0.4, 0.95, 0.02, 0x74857a); box(0.46, 0.72, 0.3, 0.62, 0.02, 0x66726a); robe(0.13, 0.1, 0.72, 0.1, 0x4c7590); robe(0.33, 0.08, 0.7, 0.1, 0xa0664a); robe(0.82, 0.08, 0.6, 0.12, 0xcfcabb); }
  else { box(0.04, 0.34, 0.3, 0.92, 0.02, 0x83918a); box(0.66, 1, 0.26, 0.86, 0.02, 0xa4887e); box(0.34, 0.66, 0.2, 0.36, 0.02, 0x8b8e84); robe(0.2, 0.06, 0.52, 0.13, 0xc9c6bd); robe(0.58, 0.06, 0.64, 0.1, 0xa58b4e); robe(0.73, 0.06, 0.66, 0.1, 0xa1583d); robe(0.89, 0.06, 0.67, 0.1, 0x46698a); k.panel('stone', w, X(0.46), X(0.49), Y(0.3), Y(0.66), 0.025, 0x77624f); box(0.39, 0.56, 0.64, 0.86, 0.025, 0x8c7350); }
}

/** One long side: four bays between flat piers. East (n = 0): mosaic, door, arch, mosaic. */
function long(k: HallKit, west: boolean, g: Ground): void {
  const w: WallRef = west ? { p0: [U0 + D, V0], dir: DIR.W } : { p0: [U1 - D, V1], dir: DIR.E }, L = V1 - V0, gr = west ? 1.7 : 2.2, top = EV + 0.05;
  const c = [0, 1, 2, 3].map((i) => L / 2 + (i - 1.5) * BAY), y0 = gr + 1.0, yt = gr + 6.0, r = 1.5, ops: HallOpening[] = [];
  c.forEach((s, i) => {
    if (i === 0 || i === 3) return;
    const door = !west; // from the west the arches are tall windows
    ops.push({ s0: s - r, s1: s + r, y0: door ? gr - 0.3 : gr + 0.5, y1: gr + 3.25, panes: door ? undefined : [4, 3], fill: door ? 'door' : undefined, doorColor: WOOD, depth: 0.3 }, { s0: s - r, s1: s + r, y0: gr + 3.4, y1: gr + 4.9, arch: true, depth: 0.3, lit: west || i === 2 } as HallOpening);
  });
  k.wall(w, L, gr - 2.8, top, ops, { color: NICHE, frameColor: WOOD, blinds: 0, mat: 'stucco' });
  // brick standing out: piers, foot, band over the friezes
  const X = [0, ...c.flatMap((s) => [s - NW / 2, s + NW / 2]), L];
  for (let i = 0; i < X.length; i += 2) k.wbox('stucco', w, X[i], X[i + 1], gr - 2.8, top, 0, D, BRICK, 'kb');
  c.forEach((s, i) => {
    const a = s - NW / 2, b = s + NW / 2, plain = i === 0 || i === 3;
    if (plain) k.wbox('stucco', w, a, b, gr - 2.8, y0, 0, D, BRICK, 'kb'); else for (const [p, q] of [[a, s - r], [s + r, b]]) k.wbox('stucco', w, p, q, gr - 2.8, y0, 0, D, BRICK, 'kb');
    if (k.detail === 2) k.wbox('stucco', w, a, b, yt + 0.2, top, 0, D, BRICK, 'k'); else scallops(k, w, a, b, yt, () => top, 8, D, BRICK, 'stucco');
    if (!west && plain) mosaic(k, w, s, y0, yt + 0.15, i === 0);
    if (plain) return;
    archRing(k, w, s, gr + 3.4, r, 0.42, D * 0.9, RING, 14); for (const q of [-1, 1]) k.wbox('stucco', w, q > 0 ? s + r : s - r - 0.42, q > 0 ? s + r + 0.42 : s - r, y0, gr + 3.4, 0, D * 0.9, RING, 'kb');
    k.wbox('stone', w, s - r, s + r, gr + 3.22, gr + 3.42, -0.3, -0.12, WOOD, 'k');
    if (k.detail < 2) for (const t of [30, 60, 90, 120, 150]) { const q = (t * Math.PI) / 180, R = (rr: number, o: number): V3 => [w.p0[0] + w.dir[0] * (s + Math.cos(q) * rr + o * Math.sin(q)) + w.dir[1] * 0.22, gr + 3.4 + Math.sin(q) * rr - o * Math.cos(q), w.p0[1] + w.dir[1] * (s + Math.cos(q) * rr + o * Math.sin(q)) - w.dir[0] * 0.22]; k.poly('stone', [R(0.6, 0.045), R(1.5, 0.045), R(1.5, -0.045), R(0.6, -0.045)], WOOD); }
    if (west) return;
    // gold ground with small blue triangles beside the arch, teal band at its foot
    for (const [p, q] of [[a, s - r - 0.42], [s + r + 0.42, b]]) {
      k.panel('stone', w, p, q, y0, yt + 0.1, 0.012, GOLD); k.panel('stone', w, p, q, y0, y0 + 0.2, 0.02, 0x5c7f79);
      if (k.detail === 0) for (let y = y0 + 0.55, j = 0; y < yt - 0.2; y += 0.5, j++) { const m = (p + q) / 2, P = (x: number, h: number): V3 => [w.p0[0] + w.dir[0] * x - w.dir[1] * 0.02, h, w.p0[1] + w.dir[1] * x + w.dir[0] * 0.02]; k.poly('stone', [P(m, y - 0.1), P(m + 0.1, y + 0.07), P(m - 0.1, y + 0.07)], BLUE); k.panel('stone', w, p + 0.05, q - 0.1, y + 0.2, y + 0.235, 0.018, PALE); }
    }
    if (k.detail < 2) { const yb = gr - 0.1; for (const x of [s - 0.55, s + 0.62]) k.panel('stone', w, x - 0.02, x + 0.02, yb, gr + 3.1, -0.285, 0x342d2b); for (const [x, wd] of [[s - 1.02, 0.34], [s + 0.03, 0.42], [s + 1.06, 0.3]]) for (const [p, q] of [[0.25, 1.0], [1.25, 1.9], [2.1, 2.9]]) k.panel('stone', w, x - wd, x + wd, gr + p, gr + q, -0.285, tint(WOOD, 0.82)); }
  });
  if (k.detail < 2) { for (const s of [L / 2 - BAY, L / 2 + BAY, L / 2]) if (s !== L / 2 || west) k.wbox('stone', w, s - 0.06, s + 0.06, gr, top - 0.1, D, D + 0.12, PIPE, 'kb'); k.wbox('stone', w, 0.5, L - 0.5, top - 0.2, top - 0.02, D, D + OV + 0.05, COPPER, 'k'); }
  void g;
}

/** Gable wall with its raked parapet, three panels with arches climbing under the rake. */
function gableWall(k: HallKit, south: boolean): void {
  const w: WallRef = south ? { p0: [U0, V1], dir: DIR.S } : { p0: [U1, V0], dir: DIR.N }, L = U1 - U0, m = south ? UM - U0 : U1 - UM, cap = (s: number): number => Math.min(14.0, 10.95 + Math.max(0, Math.min(s, L - s) - 1.2) * 0.52), lo = south ? 1 : 0.5;
  const [dx, dz] = w.dir, P = (s: number, y: number, o: number): V3 => [w.p0[0] + dx * s - dz * o, y, w.p0[1] + dz * s + dx * o];
  const top = [0, 1.2, m, L - 1.2, L];
  for (let i = 0; i + 1 < top.length; i++) {
    const [a, b] = [top[i], top[i + 1]];
    k.poly('stucco', [P(a, lo, 0), P(b, lo, 0), P(b, cap(b), 0), P(a, cap(a), 0)], BRICK); k.poly('stucco', [P(b, 8.8, -0.5), P(a, 8.8, -0.5), P(a, cap(a), -0.5), P(b, cap(b), -0.5)], BRICK, 0.9);
    k.upPoly('stone', [P(a, cap(a) + 0.12, 0.08), P(b, cap(b) + 0.12, 0.08), P(b, cap(b) + 0.12, -0.58), P(a, cap(a) + 0.12, -0.58)], TILE);
    for (const [o, e] of [[0.08, 1], [-0.58, -1]]) { const q = [P(a, cap(a) - 0.06, o), P(b, cap(b) - 0.06, o), P(b, cap(b) + 0.12, o), P(a, cap(a) + 0.12, o)]; k.poly('stone', e > 0 ? q : q.reverse(), tint(TILE, 0.9)); }
  }
  for (const [s, e] of [[0, 1], [L, -1]]) { const q = [P(s, 8.8, -0.5), P(s, 8.8, 0), P(s, 11.07, 0), P(s, 11.07, -0.5)]; k.poly('stucco', e > 0 ? q : q.reverse(), BRICK, 0.95); }
  if (k.detail === 2) return;
  const panels: [number, number, number, number][] = [[1.0, 4.6, 8, 1], [5.3, L - 5.3, 8, 0], [L - 4.6, L - 1.0, 8, -1]];
  let x = 0; // proud brick round the sunk panels
  for (const [a, b, n, d] of panels) {
    k.wbox('stucco', w, x, a, lo, Math.min(cap(x), cap(a)) - 0.25, 0, 0.12, BRICK, 'b'); x = b;
    const y = d === 0 ? 11.6 : 9.5, rise = (d * 0.52 * (b - a)) / n, base = d < 0 ? y - rise * (n - 1) : y;
    scallops(k, w, a, b, base, (s) => base + rise * ((s - a) / ((b - a) / n)) + 0.5, n, 0.12, BRICK, 'stucco', rise);
  }
  k.wbox('stucco', w, x, L, lo, cap(L) - 0.25, 0, 0.12, BRICK, 'b');
  if (south) k.wbox('stucco', w, 0, L, lo, 2.6, 0, 0.12, BRICK, 'kb');
}

function make(k: HallKit, g: Ground): void {
  long(k, false, g); long(k, true, g); gableWall(k, true); gableWall(k, false);
  layRoof(k, ROOF, envelope(ROOF), { color: TILE, lay: 'seam', pitch: 0.42, fascia: 0.14, fasciaColor: COPPER, soffitColor: 0x5d4a41, mat: 'tile' });
  // the long skylight: raised glass on low sides with a band of panes
  const a = -1.45, b = 4.65, c = -2.2, d = 11.4, y = (u: number): number => EV + (Math.min(u - (U0 - OV), U1 + OV - u)) * SL, up = 0.8;
  for (const [p, q] of [[a, UM], [UM, b]]) { k.upPoly('stone', [[p, y(p) + up, c], [q, y(q) + up, c], [q, y(q) + up, d], [p, y(p) + up, d]], GLASS); if (k.detail === 0) for (let v = c; v <= d + 0.01; v += (d - c) / 12) k.upPoly('stone', [[p, y(p) + up + 0.03, v - 0.04], [q, y(q) + up + 0.03, v - 0.04], [q, y(q) + up + 0.03, v + 0.04], [p, y(p) + up + 0.03, v + 0.04]], 0x8b9496); }
  for (const [w, L] of [[{ p0: [a, c], dir: DIR.W }, d - c], [{ p0: [b, d], dir: DIR.E }, d - c]] as [WallRef, number][]) { k.panel('stone', w, 0, L, y(a) - 0.1, y(a) + up, 0, 0x6c5a50); for (let i = 0; i < 4; i++) k.panel('stone', w, 0.3 + (i * L) / 4, ((i + 1) * L) / 4 - 0.3, y(a) + 0.2, y(a) + 0.68, 0.02, 0x2e3438); }
  for (const [v, dir] of [[c, DIR.N], [d, DIR.S]] as [number, UV][]) { const u0 = dir === DIR.S ? a : b, s = dir === DIR.S ? 1 : -1; k.poly('stone', [[u0, y(u0) - 0.1, v], [UM, y(UM) - 0.1, v], [UM, y(UM) + up, v], [u0, y(u0) + up, v]], 0x6c5a50); k.poly('stone', [[UM, y(UM) - 0.1, v], [UM + (b - UM) * s, y(b) - 0.1, v], [UM + (b - UM) * s, y(b) + up, v], [UM, y(UM) + up, v]], 0x6c5a50); }
  // round canopy over the door
  const z = VM + BAY / 2, n = k.detail === 0 ? 14 : 6, gr = 2.2, R = (t: number, f = 1): UV => [U1 - D + Math.sin(t) * 1.35 * f, z - Math.cos(t) * 2.15 * f], rim = Array.from({ length: n + 1 }, (_, i) => R((i / n) * Math.PI));
  k.hpoly('stone', rim, [], gr + 3.34, 0x6f5f57); k.hpoly('stone', rim, [], gr + 3.02, 0x5a4b45, true);
  for (let i = 0; i < n; i++) k.quad('stone', [rim[i + 1][0], gr + 3.02, rim[i + 1][1]], [rim[i][0], gr + 3.02, rim[i][1]], [rim[i][0], gr + 3.34, rim[i][1]], [rim[i + 1][0], gr + 3.34, rim[i + 1][1]], 0x64544c);
  // annex: pale, flat roofed
  for (const e of edges(ANNEX)) { const ops: HallOpening[] = e.i === 1 ? [{ s0: 1.2, s1: 4.4, y0: 0.9, y1: 3.9, fill: 'door', doorColor: 0x4b4f4f, depth: 0.2 }] : e.i === 2 ? [{ s0: 2.0, s1: 4.6, y0: 1.5, y1: 4.1, fill: 'door', doorColor: 0x55585a, depth: 0.2 }] : []; k.wall(e.w, e.len, -1.2, 4.75, ops, { color: 0xb9b4a8 }); }
  roofDeck(k, ANNEX, 4.85, 5.05, 0xc3c2be, 0xb3aea3, 0.25); plant(k, -10.5, -8.5, -14, -12, 4.85, 5.6, 0x9ea1a0);
  // plank fence of the yard, planting at the foot
  if (k.detail < 2) { k.box('stone', U1, 13.2, 1.8, 4.6, V0 + 0.75, V0 + 0.9, 0x6e5a4b, 'b'); shrubs(k, [9.7, 11.2], [9.6, 14.6], g(9.7, 11) - 0.1, g(9.6, 14.6) - 0.1, 0.65, 0x56704a); shrubs(k, [9.7, -2.2], [9.7, -5.2], g(9.7, -2) - 0.1, g(9.7, -5) - 0.1, 0.5, 0x5d7850); }
  void hash;
}

const hall: Landmark = {
  id: 'old-art-gallery',
  name: 'Old Art Gallery',
  replaces: ['w24025029'],
  views: [
    { name: 'Old Art Gallery, door and mosaics', pos: at(19, 3.9, 13), target: at(8, 5.6, 5) },
    { name: 'Old Art Gallery from the south-west', pos: at(-16, 3.2, 30), target: at(0, 7, 8) },
  ],
  clearTrees: [{ x: F.x(11, 4.5), z: F.z(11, 4.5), r: 2.6 }],
  clearProps: [{ x: F.x(10.5, 4.5), z: F.z(10.5, 4.5), r: 5 }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('old-art-gallery', F, 20, patterned(ctx, F, 'old-art-gallery', BRICKS), (k) => make(k, g), 60, 160);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F, 1);
    roofSolids(s, walk, ROOF, envelope(ROOF), -1, 0.9);
    s.box(U0, U1, V0, V1, -1, 9.2); s.box(U0, U1, V0, V0 + 0.5, -1, 11); s.box(U0, U1, V1 - 0.5, V1, -1, 11); s.prism(ANNEX, -2, 4.95);
    s.box(U1, 13.2, V0 + 0.72, V0 + 0.92, 0, 4.6);
    ctx.addLamp(F.x(U1 + 0.7, VM + BAY / 2), BASE + 5.0, F.z(U1 + 0.7, VM + BAY / 2), { intensity: 0.6 });
    s.walk(walk, 'old-art-gallery-walkable');
    return lod as THREE.Object3D;
  },
};

export default hall;
