/**
 * Hertz Hall (Gardner Dailey, 1958): the concert hall's big low gable over salmon stucco, the foyer's three tall windows of
 * coloured glass above a balcony and a deep porch, the low tiled ring on the court, and the covered walk of square posts
 * that leads to Morrison Hall.
 *
 * Evidence
 * - 0.5 m lidar surface (2021): roofs, eaves, the walk and the low wing.
 * - Photographs: campus access guide (south front, terrace, porch doors; the walk from Morrison's door), "UC-Berkeley-014"
 *   (Commons, from the Campanile; west side, roofs, court), "Jazz for All Saints Day" (Flickr; court and walk), "Hertz
 *   Concert Hall" and "Colored Panes for Wednesday" (Flickr; the windows from inside).
 * Approximate: the east and north sides, which stand against the bank and the trees, and the panes' colours.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, hash, lettering, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';
import { at, eastWall, northWall, on, southWall, westWall } from '../gothic/parts';
import { BRICK, CREAM, coffers, doors, down, gableRoof, gp, heightOf, pediment, post, stucco, THICK, TILE, WALL, type Gable } from '../music/parts';

const BASE = 98.53;
const F = new Frame(183.1186, 106.912, (-9.024 * Math.PI) / 180, BASE);
const P3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

/** Concert hall (its southern part a little narrower), north-west wing, covered walk. */
const M: Gable = { ax: 'v', a: -24.4, b: 14.9, e0: -8.4, y0: 11.0, e1: 22.9, y1: 10.95, r: 7.2, yr: 14.85 };
const FO: Gable = { ...M, a: 14.9, b: 24.6, e0: -7.0, y0: 11.35, e1: 22.0, y1: 11.2 };
const NW: Gable = { ax: 'u', a: -21.8, b: -7, e0: -23.4, y0: 4.1, e1: -7.9, y1: 4.15, r: -15.8, yr: 6.1 };
const WK: Gable = { ax: 'u', a: -36.3, b: -7, e0: 9.5, y0: 3.45, e1: 18.7, y1: 3.45, r: 14.1, yr: 4.75 };
const LEAN = { u0: -16.5, y0: 4.0, u1: -7.05, y1: 6.15 };
const WW = -7.05, EW = 21.6, FW = -5.8, FE = 20.8, SO = 24.0, NO = -24.4, G = 0.28, C0 = 7.0;
const BAL = { half: 5.6, y: 3.55, out: 2.1, rail: 1.1 };
const PORCH = { half: 5.25, deep: 2.6, pier: 1.35, piers: [-2.62, 2.62] };
const TRIM = 0xe6dcc4;
const PANES = [0xffffff, 0xffffff, 0xe9e2c8, 0xd9c9e0, 0xc9d8cf, 0xe8b9a0, 0xb7c6e2, 0xffffff];

/** Window of many uneven panes in cream frames. `cols` lights wide. */
function leaded(k: HallKit, w: WallRef, s0: number, y0: number, y1: number, cols: number, seed: number): void {
  const cw = 1.02, W = cols * cw, b = 0.07; k.alwaysLit = cols > 2 || 'mixed'; k.panel('glass', w, s0, s0 + W, y0, y1, -0.185, 0xffffff); k.alwaysLit = false; if (k.detail === 2) return;
  for (let i = 0; i <= cols; i++) k.wbox('stone', w, s0 + i * cw - b, s0 + i * cw + b, y0, y1, -0.2, -0.04, TRIM, 'tbk');
  for (let i = 0; i < cols; i++) { const a = s0 + i * cw + b, c = a + cw - 2 * b; let y = y0; for (let j = 0; y < y1 - 0.25; j++) { const h = [0.95, 0.38, 0.8, 0.38, 0.95][(j + i * 2 + seed) % 5], t = Math.min(y1, y + h); k.wbox('stone', w, a, c, t - 0.07, t, -0.2, -0.06, TRIM, 'ek'); if (!k.detail) { const tone = PANES[Math.floor(hash(i, j, seed) * PANES.length)]; if (tone !== 0xffffff) k.panel('stone', w, a + 0.04, a + 0.04 + (c - a) * (0.3 + 0.4 * hash(j, i, seed)), y + 0.05, y + (t - y) * 0.6, -0.178, tone, 0.55); for (const f of [0.35, 0.7]) k.panel('metal', w, a + (c - a) * f, a + (c - a) * f + 0.018, y, t, -0.172, 0x4a4a48); k.panel('metal', w, a, c, y + (t - y) * 0.55, y + (t - y) * 0.55 + 0.018, -0.171, 0x4a4a48); } y = t; } }
  for (const [a, b2, c, d] of [[s0 - 0.12, s0 + W + 0.12, y1, y1 + 0.12], [s0 - 0.12, s0 + W + 0.12, y0 - 0.1, y0]]) k.wbox('stone', w, a, b2, c, d, -0.1, 0.05, TRIM, 'k');
}

export function concert(k: HallKit): void {
  const top = (g: Gable, c: number) => heightOf(g, c) - THICK + 0.02;
  // south front: middle standing forward with porch and windows
  const a = C0 - 7.6, b = C0 + 7.6, sf = southWall(a, SO + 0.55), c = C0 - a, y = top(FO, FE), wins: [number, number][] = [[c - 5.25, 2], [c - 2.04, 4], [c + 3.2, 2]], open: HallOpening[] = wins.flatMap(([s, n]): HallOpening[] => [{ s0: s, s1: s + n * 1.02, y0: BAL.y + 0.1, y1: 10.1, fill: 'none', depth: 0.2 }]).concat({ s0: c - PORCH.half, s1: c + PORCH.half, y0: G, y1: 2.85, fill: 'none', depth: PORCH.deep });
  stucco(k, sf, b - a, -0.6, y, open); pediment(k, sf, b - a, FO, a, 1, y); for (const [s, n] of wins) { leaded(k, sf, s, BAL.y + 0.1, 10.1, n, n + Math.round(s)); if (k.detail < 2) for (const [x0, x1, z0, z1] of [[s - 0.16, s, G, 2.98], [s + n * 1.02, s + n * 1.02 + 0.16, G, 2.98], [s, s + n * 1.02, 2.85, 2.98]]) k.wbox('stone', sf, x0, x1, z0, z1, 0, 0.06, CREAM, 'k'); }
  k.hpoly('paving', [at(sf, c - PORCH.half, 0.02), at(sf, c + PORCH.half, 0.02), at(sf, c + PORCH.half, -PORCH.deep), at(sf, c - PORCH.half, -PORCH.deep)], [], G + 0.01, BRICK); const back: WallRef = { p0: at(sf, 0, 0.02 - PORCH.deep), dir: sf.dir }; k.panel('stone', back, c - PORCH.half, c + PORCH.half, G, 2.85, 0, WALL, 0.92); for (const [x, w, n] of [[-4.75, 1.8, 2], [-1.35, 2.7, 3], [2.95, 1.8, 2]]) doors(k, { p0: at(back, 0, 0.04), dir: sf.dir }, c + x, c + x + w, G, 2.45, n);
  for (const e of PORCH.piers) { k.wbox('stone', sf, c + e - 0.58, c + e + 0.58, G - 0.3, 2.85, -PORCH.pier, 0, WALL, 'tb'); }
  for (const [x0, x1] of [[FW, a], [b, FE]]) { const w = southWall(x0, SO); stucco(k, w, x1 - x0, -0.6, y, []); pediment(k, w, x1 - x0, FO, x0, 1, y); }
  for (const [w, s] of [[westWall(a, SO), 1], [eastWall(b, SO + 0.55), -1]] as [WallRef, number][]) { const q = on(w), h = heightOf(FO, s > 0 ? a : b) - THICK; k.quad('stone', q(0, 0, -0.6), q(0.55, 0, -0.6), q(0.55, 0, h), q(0, 0, h), WALL); }
  // balcony
  const s0 = c - BAL.half, s1 = c + BAL.half, q = on(sf); k.wbox('stone', sf, s0, s1, BAL.y - 0.3, BAL.y, 0, BAL.out, CREAM, 'k'); if (k.detail < 2) { for (let i = 0; i <= 4; i++) k.wbox('stone', sf, s0 + 0.15 + (i * (2 * BAL.half - 0.5)) / 4, s0 + 0.35 + (i * (2 * BAL.half - 0.5)) / 4, BAL.y - 0.42, BAL.y - 0.3, 0, BAL.out - 0.2, CREAM, 'tk'); k.wbox('stone', sf, s0, s1, BAL.y - 0.42, BAL.y - 0.3, BAL.out - 0.2, BAL.out - 0.02, CREAM, 't'); }
  const rail = (w: WallRef, l: number) => { if (k.detail === 2) { k.panel('metal', w, 0, l, BAL.y, BAL.y + BAL.rail, 0, 0x6e8279); return; } for (const z of [0.08, 0.28, BAL.rail - 0.06]) k.wbox('metal', w, 0, l, BAL.y + z, BAL.y + z + 0.05, -0.03, 0.03, 0x6b837a, ''); const n = Math.round(l / (k.detail ? 1.4 : 0.15)); for (let i = 0; i <= n; i++) { const x = (l * i) / n; k.wbox('metal', w, x - 0.018, x + 0.018, BAL.y, BAL.y + BAL.rail, -0.018, 0.018, 0x6b837a, 'tb'); } };
  rail({ p0: at(sf, s0 + 0.06, BAL.out - 0.08), dir: sf.dir }, s1 - s0 - 0.12); rail({ p0: at(sf, s0 + 0.08, 0), dir: [-sf.dir[1], sf.dir[0]] }, BAL.out - 0.08); rail({ p0: at(sf, s1 - 0.08, 0), dir: [-sf.dir[1], sf.dir[0]] }, BAL.out - 0.08); void q;
  // long sides, north end
  const wF = westWall(FW, 14.9); stucco(k, wF, SO - 14.9, -0.6, top(FO, FW), []); const wM = westWall(WW, NO); const tw = 12.1 - NO; stucco(k, wM, 14.9 - NO, -0.6, top(M, WW), [{ s0: tw, s1: tw + 2.04, y0: 6.35, y1: 10.2, fill: 'none', depth: 0.2 }]); leaded(k, wM, tw, 6.35, 10.2, 2, 5); k.quad('stone', [WW, -0.6, 14.9], [FW, -0.6, 14.9], [FW, 11.2, 14.9], [WW, 11.2, 14.9], WALL);
  const eF = eastWall(FE, SO); stucco(k, eF, SO - 14.9, -0.6, top(FO, FE), [{ s0: 3.2, s1: 5.2, y0: 0.55, y1: 3.0, fill: 'door', doorColor: 0x4a5d63 }]); const eM = eastWall(EW, 14.9); stucco(k, eM, 14.9 - NO, -0.6, top(M, EW), [{ s0: 5, s1: 7, y0: 1.1, y1: 3.4, fill: 'door', doorColor: 0x4a5d63 }, { s0: 28.5, s1: 31.5, y0: 1.6, y1: 4.6, fill: 'door', doorColor: 0x5b6a6c }]); k.quad('stone', [FE, -0.6, 14.9], [EW, -0.6, 14.9], [EW, 11.1, 14.9], [FE, 11.1, 14.9], WALL);
  if (k.detail < 2) for (let i = 1; i < 6; i++) k.wbox('stone', eM, i * 6.55 - 0.12, i * 6.55 + 0.12, 0, top(M, EW) - 0.1, 0, 0.06, WALL, 'tbk');
  const nW = northWall(EW, NO); stucco(k, nW, EW - WW, -0.2, top(M, EW), []); pediment(k, nW, EW - WW, M, EW, -1, top(M, EW));
  gableRoof(k, M, WW, EW, [1.2, 0.1], { coffer: true }); gableRoof(k, FO, FW, FE, [0, 1.95], { coffer: false }); if (k.detail === 0) for (const [e, r] of [[FO.e0, FO.r], [FO.e1, FO.r]]) { const p = (x: number, z: number, d: number): V3 => gp(FO, z, x, heightOf(FO, x) - THICK - d); for (let i = 0; i < 6; i++) { const x = e + ((r - e) * (i + 0.5)) / 6, h = 0.14; down(k, [p(x - h, SO, 0.14), p(x + h, SO, 0.14), p(x + h, SO + 1.7, 0.02), p(x - h, SO + 1.7, 0.02)], CREAM); for (const f of [-h, h]) { const t: V3[] = [p(x + f, SO, 0), p(x + f, SO + 1.8, 0), p(x + f, SO + 1.7, 0.02), p(x + f, SO, 0.14)]; k.poly('stone', f > 0 ? [...t].reverse() : t, CREAM, 0.9); k.poly('stone', f > 0 ? t : [...t].reverse(), CREAM, 0.9); } } }
  if (k.detail < 2) for (const [u, v] of [[2, -8], [13, -14]] as UV[]) k.box('metal', u - 0.3, u + 0.3, heightOf(M, u) - 0.4, heightOf(M, u) + 0.7, v - 0.3, v + 0.3, 0x8d8378);
}

/** Low ring west of the hall: the lean-to gallery on the court, the north-west wing. */
export function ring(k: HallKit): void {
  const L = LEAN, wu = -15.1, y = (u: number) => L.y0 + ((L.y1 - L.y0) * (u - L.u0)) / (L.u1 - L.u0), v0 = -8.6, v1 = 10.6;
  const n = 4, pit = (v1 - 1.2 - -7.0) / n, w = westWall(wu, -7.0); stucco(k, w, v1 - -7.0, -0.6, y(wu) - THICK, Array.from({ length: n }, (_, i) => ({ s0: 0.45 + i * pit, s1: 0.45 + i * pit + pit - 0.9, y0: 0.75, y1: 3.2, n: 4, lit: i < 2 })), 0xcfa785);
  if (k.detail < 2) for (let i = 0; i <= n; i++) k.wbox('stone', w, i * pit - 0.2, i * pit + 0.2, 0, y(wu) - THICK, 0, 0.14, CREAM, 'tbk');
  // roof from the wing's ridge to the walk's: valleys where the gables meet it
  const P = (u: number, v: number, d = 0): V3 => [u, y(u) + d, v], vN = (u: number) => -7.9 - ((y(u) - 4.15) / (6.1 - 4.15)) * 7.9, vS = (u: number) => 9.5 + ((y(u) - 3.45) / (4.75 - 3.45)) * 4.6;
  k.slope([P(L.u0, vN(L.u0)), P(L.u0, vS(L.u0)), P(-13.2, vS(-13.2)), P(L.u1, 14.9), P(L.u1, vN(L.u1))], TILE, 0.42); k.upPoly('tile', [P(-13.2, vS(-13.2)), [-13.2, 4.75, 14.1], [L.u1, 4.75, 14.1], P(L.u1, 14.9)], TILE);
  if (k.detail < 2) { down(k, [P(L.u0, v0, -THICK), P(L.u0, v1, -THICK), P(wu, v1, -THICK), P(wu, v0, -THICK)], 0xd3b291); coffers(k, P(wu, v0, -THICK), P(wu, v1, -THICK), [L.u0 - wu, y(L.u0) - y(wu), 0], 1.4, false); }
  const ew = westWall(L.u0, vN(L.u0)), el = vS(L.u0) - vN(L.u0); k.wbox('copper', ew, 0.3, el - 0.3, L.y0 - 0.17, L.y0 + 0.02, 0, 0.13, 0x473d38, 'k'); k.panel('stone', ew, 0.2, el - 0.2, L.y0 - THICK, L.y0, 0, CREAM);
  // north-west wing
  const x0 = NW.a, e = heightOf(NW, -8.9) - THICK, Wg = westWall(x0, -22.3), l = 13.4; stucco(k, Wg, l, -0.6, e, [{ s0: 1.6, s1: 4.2, y0: 1.0, y1: 2.9, n: 3 }, { s0: 5.6, s1: 7.8, y0: 0.35, y1: 2.75, fill: 'door', doorColor: 0x4a5d63 }, { s0: 9.2, s1: 11.8, y0: 1.0, y1: 2.9, n: 3 }]); pediment(k, Wg, l, NW, -22.3, 1, e);
  stucco(k, southWall(x0, -8.9), wu - x0, -0.6, e, [{ s0: 1.6, s1: 4.6, y0: 0.9, y1: 2.9, n: 3 }]); stucco(k, northWall(-7, -22.3), -7 - x0, -0.4, e, [2, 6, 10].map((s) => ({ s0: s, s1: s + 2.2, y0: 1.3, y1: 2.9, n: 2 }))); gableRoof(k, NW, -22.3, -8.9, [1.1, 0]);
  // behind the walk: foyer doors under its roof
  const D = westWall(-10.5, 10.6), S = southWall(-10.5, 17.6); stucco(k, D, 7, -0.6, 4.4, [{ s0: 1.1, s1: 5.9, y0: 0.15, y1: 2.9, fill: 'none', depth: 0.25 }]); doors(k, { p0: at(D, 0, -0.2), dir: D.dir }, 1.1, 5.9, 0.15, 2.9, 4); stucco(k, S, -5.8 + 10.5, -0.6, 3.6, [{ s0: 1.0, s1: 3.6, y0: 0.8, y1: 2.8, n: 3 }]); k.quad('stone', [wu, -0.6, 10.6], [-10.5, -0.6, 10.6], [-10.5, 4.5, 10.6], [wu, 4.5, 10.6], WALL);
}

/** Covered walk between the two halls. */
export const WALK_POSTS: UV[] = Array.from({ length: 6 }, (_, i) => [-35.2 + i * 4.75, 0]).flatMap(([u]): UV[] => [[u, 11.35], [u, 16.85]]);
export function walk(k: HallKit): void {
  gableRoof(k, WK, 9.5, 18.7, [0, 0]); const P = (u: number, v: number, d: number): V3 => gp(WK, u, v, heightOf(WK, v) + d);
  if (k.detail < 2) for (const [a, b] of [[WK.e0, WK.r], [WK.r, WK.e1]]) down(k, [P(WK.a, a, -THICK), P(-10.5, a, -THICK), P(-10.5, b, -THICK), P(WK.a, b, -THICK)], 0xbd9671, 1);
  for (const [u, v] of WALK_POSTS) post(k, u, v, 0, heightOf(WK, v) - THICK - 0.3, 0.22);
  if (k.detail < 2) for (const v of [11.35, 16.85]) { const h = heightOf(WK, v) - THICK; k.box('stone', WK.a, -10.5, h - 0.34, h + 0.02, v - 0.14, v + 0.14, CREAM, 't'); }
  if (k.detail === 0) { for (let i = 0; i < 6; i++) { const u = -35.2 + i * 4.75; for (const [a, b] of [[WK.e0 + 0.1, WK.r], [WK.r, WK.e1 - 0.1]]) { const t = 0.13, q = (x: number, v: number, d: number) => P(x, v, -THICK - d); down(k, [q(u - t, a, 0.26), q(u + t, a, 0.26), q(u + t, b, 0.26), q(u - t, b, 0.26)], CREAM); k.poly('stone', [q(u - t, b, 0), q(u - t, a, 0), q(u - t, a, 0.26), q(u - t, b, 0.26)], CREAM, 0.95); k.poly('stone', [q(u - t, a, 0), q(u - t, b, 0), q(u - t, b, 0.26), q(u - t, a, 0.26)], CREAM, 0.95); k.poly('stone', [q(u + t, a, 0), q(u + t, b, 0), q(u + t, b, 0.26), q(u + t, a, 0.26)], CREAM, 0.95); k.poly('stone', [q(u + t, b, 0), q(u + t, a, 0), q(u + t, a, 0.26), q(u + t, b, 0.26)], CREAM, 0.95); } }
    for (let i = 0; i < 5; i++) for (const [a, b] of [[WK.e0 + 0.25, 11.15], [11.55, WK.r - 0.2], [WK.r + 0.2, 16.65], [17.05, WK.e1 - 0.25]]) { const u0 = -35.2 + i * 4.75 + 0.45, u1 = u0 + 3.85, q = (u: number, v: number) => P(u, v, -THICK - 0.035), strip = (x0: number, x1: number, c: number, d: number) => down(k, [q(x0, c), q(x1, c), q(x1, d), q(x0, d)], 0xe0bb95); strip(u0, u1, a, a + 0.12); strip(u0, u1, b - 0.12, b); strip(u0, u0 + 0.12, a, b); strip(u1 - 0.12, u1, a, b); }
    for (const u of LANTERNS) { k.box('metal', u - 0.012, u + 0.012, 3.75, 4.35, 14.088, 14.112, 0x3a332c, 'tb'); k.column('frame', u, 14.1, 3.0, 3.7, 0.16, 0.16, 0xf4e8c8, 8); for (const y of [2.96, 3.68]) k.column('metal', u, 14.1, y, y + 0.07, 0.2, 0.2, 0x3a332c, 8); for (let i = 0; i < 6; i++) { const t = (i * Math.PI) / 3; k.box('metal', u + 0.18 * Math.cos(t) - 0.015, u + 0.18 * Math.cos(t) + 0.015, 2.98, 3.74, 14.1 + 0.18 * Math.sin(t) - 0.015, 14.1 + 0.18 * Math.sin(t) + 0.015, 0x3a332c, 'tb'); } } }
}
const LANTERNS = [-32.8, -23.3, -13.8];

/** Low seat wall round the terrace before the porch. */
const SEAT: UV[] = Array.from({ length: 13 }, (_, i): UV => { const t = -1 + (2 * i) / 12; return [3.2 + t * 12.2, 36.2 - 2.6 * t * t]; });
export function terrace(k: HallKit): void {
  const w = 0.42; for (let i = 0; i + 1 < SEAT.length; i++) { const [a, b] = [SEAT[i], SEAT[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n: UV = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], o = (p: UV, t: number, y: number): V3 => [p[0] + n[0] * t, y, p[1] + n[1] * t]; k.quad('stone', o(a, w, -1), o(b, w, -1), o(b, w, 0.62), o(a, w, 0.62), 0xd5bf9d); k.quad('stone', o(b, 0, -1), o(a, 0, -1), o(a, 0, 0.62), o(b, 0, 0.62), 0xd5bf9d); k.upPoly('stone', [o(a, 0, 0.62), o(b, 0, 0.62), o(b, w, 0.62), o(a, w, 0.62)], 0xdecaa9); }
  for (const i of [0, SEAT.length - 1]) { const [u, v] = SEAT[i]; k.box('stone', u - 0.2, u + 0.2, -1, 0.62, v - 0.1, v + 0.5, 0xd5bf9d, 'b'); }
  lettering(k, southWall(C0 + 7.6, SO), 2.6, 2.3, 'HERTZ HALL', 0.2, 0x3b2f28, 0.03, 0.17);
}

const hall: Landmark = {
  id: 'hertz-hall',
  name: 'Hertz Hall',
  replaces: ['w24024671', 'w312354278'],
  views: [
    { name: 'Hertz Hall, south front', pos: P3(26, 2.2, 52), target: P3(7, 5.5, 24) },
    { name: 'Hertz Hall, porch and balcony', pos: P3(19, 1.9, 34), target: P3(6, 3.5, 24) },
    { name: 'Hertz Hall, the court and the covered walk', pos: P3(-34, 1.8, -8), target: P3(-12, 4, 12) },
    { name: 'Hertz Hall, roofs', pos: P3(-52, 34, 44), target: P3(-2, 5, 4) },
  ],
  clearTrees: WALK_POSTS.filter((_, i) => i % 2 === 0).map(([u]) => ({ x: F.x(u, 14.1), z: F.z(u, 14.1), r: 3.4 })),
  clearProps: [...WALK_POSTS.filter((_, i) => i % 2 === 0).map(([u]): [number, number, number] => [u, 14.1, 4]), [C0, 26, 4] as [number, number, number], ...SEAT.filter((_, i) => i % 3 === 0).map(([u, v]): [number, number, number] => [u, v + 0.2, 1.4])].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('hertz-hall', F, 42, hallMaterials(ctx, { bearing: (9.024 * Math.PI) / 180, slab: 1.2 }), (k) => { concert(k); ring(k); walk(k); terrace(k); }, 60, 180);
    const k = new HallKit(F), s = new Solids(ctx, k), a = C0 - 7.6, b = C0 + 7.6, z1 = SO + 0.55, zi = z1 - PORCH.deep;
    s.box(WW, EW, NO, 14.9, -1, 10.8); s.box(FW, FE, 14.9, zi, -1, 11); s.box(FW, a, zi, SO, -1, 11); s.box(b, FE, zi, SO, -1, 11); s.box(a, b, zi, z1, 2.85, 11);
    s.box(a, C0 - PORCH.half, zi, z1, -1, 3); s.box(C0 + PORCH.half, b, zi, z1, -1, 3); for (const e of PORCH.piers) s.box(C0 + e - 0.58, C0 + e + 0.58, z1 - PORCH.pier, z1, -1, 3); s.box(a, b, zi, z1, -1, G + 0.01);
    const steps = (g: Gable, m: number, e0: number, e1: number, under = 0.75) => { for (const [e, sg] of [[g.e0, 1], [g.e1, -1]]) for (let i = 0; i < m; i++) { const w = Math.abs(g.r - e) / m, p = e + sg * i * w, q = e + sg * (i + 1) * w, y = heightOf(g, (p + q) / 2), [c, d] = [Math.min(p, q), Math.max(p, q)]; if (g.ax === 'v') s.box(c, d, g.a - e0, g.b + e1, y - under, y); else s.box(g.a - e0, g.b + e1, c, d, y - under, y); } };
    steps(M, 6, 1.2, 0); steps(FO, 6, 0, 1.95); steps(NW, 3, 1.1, 0, 0.6); steps(WK, 3, 0, 0, 0.5);
    s.box(C0 - BAL.half, C0 + BAL.half, z1, z1 + BAL.out, BAL.y - 0.4, BAL.y); s.box(C0 - BAL.half, C0 + BAL.half, z1 + BAL.out - 0.12, z1 + BAL.out, BAL.y, BAL.y + BAL.rail); for (const e of [-1, 1]) s.box(C0 + e * (BAL.half - 0.06) - 0.06, C0 + e * (BAL.half - 0.06) + 0.06, z1, z1 + BAL.out, BAL.y, BAL.y + BAL.rail);
    s.box(-15.1, WW, -8.9, 10.6, -1, 3.8); for (let i = 0; i < 4; i++) { const p = LEAN.u0 + (i * (LEAN.u1 - LEAN.u0)) / 4, q = p + (LEAN.u1 - LEAN.u0) / 4; s.box(p, q, -8, 11, 3.6, LEAN.y0 + ((LEAN.y1 - LEAN.y0) * (i + 0.5)) / 4); } s.box(NW.a, WW, -22.3, -8.9, -1, 3.8); s.box(-10.5, FW, 10.6, 17.6, -1, 3.6);
    for (const [pu, pv] of WALK_POSTS) s.post(pu, pv, 0.24, -1, 3.4);
    for (let i = 0; i + 1 < SEAT.length; i++) { const [p, q] = [SEAT[i], SEAT[i + 1]]; s.prism([[p[0], p[1]], [q[0], q[1]], [q[0], q[1] + 0.42], [p[0], p[1] + 0.42]], -1, 0.62); }
    for (const l of LANTERNS) { const [x, z] = F.xz(l, 14.1); ctx.addLamp(x, BASE + 3.35, z, { intensity: 0.8 }); } for (const e of [-4.2, 0, 4.2]) { const [x, z] = F.xz(C0 + e, z1 - 0.9); ctx.addLamp(x, BASE + 2.96, z, { intensity: 0.45 }); }
    return lod;
  },
};

export default hall;
