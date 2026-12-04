/**
 * Morrison Hall (Gardner Dailey, 1958): the music department's salmon stucco house, low tiled gables stepping along its
 * length, deep eaves coffered with diamonds, five windows and a round lattice in the east gable over the covered walk.
 *
 * Evidence
 * - 0.5 m lidar surface (2021): ridges, eaves and their steps, the walk.
 * - Photographs: campus access guide (east gable from both sides, the door), "UC-Berkeley-014" (Commons, from the Campanile).
 * Approximate: the windows of the long sides and the west end, which stand behind trees, continue the pattern of the east.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type HallOpening } from '../halls/kit';
import { at, eastWall, northWall, southWall, westWall } from '../gothic/parts';
import { CREAM, doors, gableRoof, heightOf, pediment, rosette, stucco, THICK, WALL, type Gable } from '../music/parts';

const BASE = 93.69;
const F = new Frame(120.5845, 131.7874, (-8.787 * Math.PI) / 180, BASE);
const P3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

/** Roofs from west to east; walls below them. */
const A: Gable = { ax: 'u', a: -29.5, b: -25.3, e0: -10.9, y0: 11.75, e1: 13.4, y1: 11.9, r: 1.0, yr: 15.05 };
const B: Gable = { ax: 'u', a: -25.3, b: -1.0, e0: -13.9, y0: 13.0, e1: 13.4, y1: 11.9, r: -2.3, yr: 15.95 };
const C: Gable = { ax: 'u', a: -1.0, b: 10.3, e0: -13.9, y0: 11.5, e1: 13.4, y1: 11.9, r: -0.5, yr: 15.1 };
const D: Gable = { ax: 'u', a: 10.3, b: 29.2, e0: -13.9, y0: 11.5, e1: 9.4, y1: 11.7, r: -2.2, yr: 14.65 };
const N = -12.5, NA = -9.6, S = 12.1, SD = 8.0, DOOR = -1.4, GROUND = 4.72;
const PITCH = 3.25;

type Win = HallOpening & { n?: number };
const win = (s: number, y: number, w = 1.3, h = 1.65, n = 2): Win => ({ s0: s - w / 2, s1: s + w / 2, y0: y, y1: y + h, n });
const series = (len: number, pitch: number, f: (s: number, i: number) => Win[]): Win[] => { const n = Math.max(1, Math.floor((len - 1) / pitch)), o = (len - (n - 1) * pitch) / 2; return Array.from({ length: n }, (_, i) => f(o + i * pitch, i)).flat(); };

export function house(k: HallKit): void {
  // east gable
  const E = eastWall(D.b, SD), L = SD - N, sv = (v: number) => SD - v, ce = heightOf(D, SD) - THICK + 0.02, cn = heightOf(D, N) - THICK + 0.02, low = Math.min(ce, cn), sd = sv(DOOR);
  stucco(k, E, L, 3.4, low, [...[-2, -1, 0, 1, 2].map((i) => win(sv(-2 + i * PITCH), 9.35)), { ...win(sv(4.5), 5.65, 1.25, 1.95) }, win(sv(-6.9), 5.75, 3.5, 1.8, 4), { s0: sd - 1.7, s1: sd + 1.7, y0: GROUND, y1: 7.65, fill: 'none', depth: 1.5 }]);
  pediment(k, E, L, D, SD, -1, low); rosette(k, E, sv(-2.2), 12.5, 0.48); doors(k, { p0: at(E, 0, -1.45), dir: E.dir }, sd - 1.7, sd + 1.7, GROUND, 7.65, 4);
  if (k.detail < 2) for (const [a, b, c, d] of [[sd - 1.95, sd + 1.95, 7.65, 7.88], [sd - 1.95, sd - 1.7, GROUND, 7.65], [sd + 1.7, sd + 1.95, GROUND, 7.65]]) k.wbox('stone', E, a, b, c, d, 0, 0.1, CREAM, 'k');
  lettering(k, E, 1.5, 7.4, 'MAY T. MORRISON HALL', 0.15, 0x3b2f28, 0.03, 0.17);
  // long sides
  const north = (u0: number, u1: number, v: number, g: Gable, y0: number, tall: boolean) => { const len = u1 - u0; stucco(k, northWall(u1, v), len, y0, heightOf(g, v) - THICK + 0.02, series(len, PITCH, (s) => [win(s, tall ? 9.3 : 9.35, tall ? 1.5 : 1.3, tall ? 3.0 : 1.65), win(s, 5.5, 1.9, 1.5, 2)])); };
  north(D.a, D.b, N, D, 3.2, false); north(C.a, C.b, N, C, 2.8, false); north(B.a, B.b, N, B, 1.4, true); north(A.a, A.b, NA, A, 0.6, false);
  const south = (u0: number, u1: number, v: number, g: Gable, y0: number) => { const len = u1 - u0; stucco(k, southWall(u0, v), len, y0, heightOf(g, v) - THICK + 0.02, series(len, PITCH, (s, i) => [win(s, 9.35), win(s, 5.5, i % 2 ? 1.3 : 1.9, 1.7)])); };
  south(A.a, C.b, S, C, 1.2); south(D.a, D.b, SD, D, 3); stucco(k, eastWall(C.b, S), S - SD, 3, heightOf(C, S) - THICK, []); k.poly('stone', [[C.b, 11, SD], [C.b, 11, S], [C.b, heightOf(C, S) - 0.1, S], [C.b, heightOf(C, C.r) - 0.1, C.r], [C.b, 12, C.r]].map((p) => p as [number, number, number]).reverse(), WALL);
  // west end
  const W = westWall(A.a, NA), lw = S - NA, yw = heightOf(A, NA) - THICK; stucco(k, W, lw, 0.6, yw, [...[-2, -1, 0, 1, 2].map((i) => win(lw / 2 + i * PITCH, 9.35)), ...[-2, -1, 1, 2].map((i) => win(lw / 2 + i * PITCH, 5.6, 1.9, 1.7)), { s0: lw / 2 - 0.95, s1: lw / 2 + 0.95, y0: 2.35, y1: 4.9, fill: 'door', doorColor: 0x4a5d63 }]); pediment(k, W, lw, A, NA, 1, yw); rosette(k, W, 1.0 - NA, 12.7, 0.48);
  // steps in the roof: walls standing over the lower gable beside them
  const step = (hi: Gable, lo: Gable, u: number, east: boolean) => { const c = [hi.e0 + 1.2, hi.r, hi.e1 - 1.2].sort((x, y) => x - y), pts = c.map((v): [number, number, number] => [u, heightOf(hi, v) - 0.08, v]), base = [...c].reverse().map((v): [number, number, number] => [u, Math.min(heightOf(lo, Math.max(lo.e0, Math.min(lo.e1, v))), heightOf(hi, v)) - 0.6, v]), P = [...pts, ...base]; k.poly('stone', east ? P : [...P].reverse(), WALL, 0.97); };
  step(B, C, B.b, true); step(C, D, C.b, true); step(B, A, B.a, false);
  stucco(k, westWall(B.a, N), NA - N, 1.2, heightOf(B, N) - THICK, []);
  gableRoof(k, A, NA, S, [1.5, 0]); gableRoof(k, B, N, S, [0.25, 0.25]); gableRoof(k, C, N, S, [0, 0.25]); gableRoof(k, D, N, SD, [0, 1.6]);
  // skylight, flues
  const sk = (u: number, v: number, g: Gable) => { const y = heightOf(g, v); k.box('stone', u - 2, u + 2, y - 0.5, y + 0.55, v - 1, v + 1, 0xd8dbd6); k.upPoly('glass', [[u - 1.85, y + 0.57, v - 0.85], [u + 1.85, y + 0.57, v - 0.85], [u + 1.85, y + 0.57, v + 0.85], [u - 1.85, y + 0.57, v + 0.85]], 0xffffff); }; sk(-5, -6.5, B); if (k.detail < 2) for (const [u, v, g] of [[-16, 4, B], [4, 5, C], [20, 3, D]] as [number, number, Gable][]) k.box('metal', u - 0.25, u + 0.25, heightOf(g, v) - 0.4, heightOf(g, v) + 0.7, v - 0.25, v + 0.25, 0x8d8378);
}

const hall: Landmark = {
  id: 'morrison-hall',
  name: 'Morrison Hall',
  replaces: ['w24024670'],
  views: [
    { name: 'Morrison Hall, east gable', pos: P3(43, 1.7 + GROUND, 14), target: P3(28, 9, -1) },
    { name: 'Morrison Hall from the north-east', pos: P3(52, 1.7 + GROUND, -22), target: P3(24, 9, -4) },
    { name: 'Morrison Hall, roofs', pos: P3(42, 34, 42), target: P3(-2, 8, 0) },
  ],
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('morrison-hall', F, 36, hallMaterials(ctx, { bearing: (8.787 * Math.PI) / 180, slab: 1.2 }), house, 60, 180);
    const k = new HallKit(F), s = new Solids(ctx, k);
    for (const [g, n, so, e0, e1] of [[A, NA, S, 1.5, 0], [B, N, S, 0.2, 0.2], [C, N, S, 0, 0.2], [D, N, SD, 0, 1.6]] as [Gable, number, number, number, number][]) {
      if (g === D) { s.box(g.a, g.b, n, DOOR - 1.7, 0, 11.2); s.box(g.a, g.b, DOOR + 1.7, so, 0, 11.2); s.box(g.a, g.b - 1.5, DOOR - 1.7, DOOR + 1.7, 0, 11.2); s.box(g.a, g.b, DOOR - 1.7, DOOR + 1.7, 7.65, 11.2); s.box(g.b - 1.5, g.b, DOOR - 1.7, DOOR + 1.7, 3, GROUND + 0.02); } else s.box(g.a, g.b, n, so, 0, 11.2);
      const m = 5; for (const [e, sg] of [[g.e0, 1], [g.e1, -1]]) for (let i = 0; i < m; i++) { const w = Math.abs(g.r - e) / m, a = e + sg * i * w, b = e + sg * (i + 1) * w, y = heightOf(g, (a + b) / 2); s.box(g.a - e0, g.b + e1, Math.min(a, b), Math.max(a, b), y - 0.75, y); }
    }
    return lod;
  },
};

export default hall;
