/**
 * First Congregational Church, Dana Street between Durant Avenue and Channing Way.
 *
 * Facts (Commons category "First Congregational Church (Berkeley, California)"): Horace Simpson, 1925, Georgian Revival in brick with
 * white trim; tower with a clock, balustrade, lantern and slate spire.
 *
 * Evidence
 * - Church, parish hall, wing on Dana Street and all roof heights: lidar of 2021 in the frame of the outline (OpenStreetMap relation
 *   4083050), 0.3 m; aerial of 2022.
 * - Tower, spire and the wing at the corner: photograph of 2011 from Dana Street and Durant Avenue on Commons; heights above the
 *   tower's cornice from that photograph, scaled to the lantern's lidar top.
 * Approximate: the windows of the church and the parish hall, the south end.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { buildLevels, Frame, hallMaterials, HallKit, Solids, type UV, type V3, type WallRef } from '../halls/kit';
import { envelope, gable, layRoof, pE, pN, pS, pW, rect, roofSolids, type Face, type Wing } from '../north/parts';
import { arc, bars, facet, facets, grow, sideOf, slab, walls, type Box, type Side } from '../town/parts';

const BASE = 70.7, F = new Frame(-329.5, 551.3, (-9.5 * Math.PI) / 180, BASE);
const BRICK = 0x7a5b4f, DARK = 0x6a4d42, WHITE = 0xdedacd, SLATE = 0x6a6d70, FLAT = 0xa5a5a0, IRON = 0x2b2724, LEAD = 0x5b7a70;

const CHURCH: Box = [-14.8, 8, -8.7, 30], NORTH: Box = [-11, 4.6, -11.9, -8.7], TOWER: Box = [3.9, 12.2, -8.9, -0.7], WING: Box = [16.1, 25.1, -26, -9];
const WINGS: Wing[] = [
  { poly: [[-11.5, -12.8], [5, -12.8], [8.8, -9], [8.8, 30.8], [-15.6, 30.8], [-15.6, -9]], planes: [pW(-15.6, 15.2, 0.68), pE(8.8, 15.2, 0.68), pN(-12.8, 15.2, 0.55), pS(30.8, 15.4, 0.69)] },
  { poly: rect(-16.9, 11.5, -26.7, -14.6), planes: [pN(-26.7, 9.5, 0.55), pS(-14.6, 9.5, 0.55), pW(-16.9, 9.4, 0.55), pE(11.5, 9.4, 0.55)] },
  { poly: rect(-16.9, -7.6, -26, -8.4), planes: [pW(-16.9, 9.4, 0.55), pE(-7.6, 9.7, 0.55)] }, { poly: rect(2, 11.5, -26, -8.9), planes: [pE(11.5, 9.4, 0.55), pW(2, 9.8, 0.55)] },
  { poly: rect(15.6, 25.6, -26.6, -8.5), planes: [pW(15.6, 9.3, 0.5), pE(25.6, 9.3, 0.5)] },
];
const HALLS: Box[] = [[-16.2, 10.9, -26, -9], [-14, 8, -12, -8.5]];
/** Flat roofs: passages and aisles. */
const FLATS: [Box, number][] = [[[10.9, 16.2, -26, -20], 6.8], [[8, 16.2, -12.6, -8.8], 7.2], [[8, 11.3, -0.7, 24], 6.9], [[8, 15, 24, 30], 6.9]];

/** White entablature under an eave: plain band, dentils and a moulding. */
function entablature(k: HallKit, w: WallRef, len: number, y: number, h = 0.95, out = 0.42): void {
  k.wbox('stone', w, 0, len, y - 0.2, y, 0, out, WHITE, k.detail === 2 ? 'b' : ''); if (k.detail === 2) return;
  k.wbox('stone', w, 0, len, y - h, y - 0.2, 0, 0.08, WHITE, 'kt'); if (k.detail) return;
  for (let s = 0.2; s < len - 0.1; s += 0.46) k.wbox('stone', w, s, s + 0.22, y - 0.4, y - 0.2, 0.08, 0.26, WHITE, 'kt');
}
/** Round-headed windows with white sashes, frames and a sill, evenly along the wall. */
function tall(f: Face, a: number, b: number, n: number, y0: number, y1: number, half = 0.75): void {
  const d = (b - a) / n, at = Array.from({ length: n }, (_, i) => a + (i + 0.5) * d);
  for (const c of at) f.open({ s0: c - half, s1: c + half, y0, y1, arch: true, panes: [4, 5], depth: 0.2 });
  f.then((w) => { const { k } = f; if (k.detail === 2) return; for (const c of at) { bars(k, w, [[c - half - 0.09, y0], ...arc(c, y1 - half, half + 0.09, 180, 0, k.detail ? 6 : 10), [c + half + 0.09, y0]], 0.09, 0, 0.05, WHITE); k.wbox('stone', w, c - half - 0.25, c + half + 0.25, y0 - 0.18, y0, 0, 0.14, WHITE, 'k'); } });
}
/** Square-headed sashes in rows. */
function sashes(f: Face, len: number, rows: [number, number][], pitch = 2.9): void {
  const n = Math.max(1, Math.round(len / pitch)), d = len / n;
  for (let i = 0; i < n; i++) for (const [a, b] of rows) f.open({ s0: (i + 0.5) * d - 0.6, s1: (i + 0.5) * d + 0.6, y0: a, y1: b, panes: [2, 3], depth: 0.16 });
}

function tower(k: HallKit): void {
  const far = k.detail === 2, near = k.detail === 0, [u0, u1, v0, v1] = TOWER, mu = (u0 + u1) / 2, mv = (v0 + v1) / 2, turn = 22.5;
  walls(k, TOWER, [], { y0: 0, y1: 20.7, color: BRICK, on: {} });
  if (!far) for (const s of ['N', 'E', 'S', 'W'] as Side[]) {
    const { w, len } = sideOf(TOWER, s), c = len / 2, cy = 18.15;
    k.wbox('stone', w, 0, len, 15.35, 15.75, 0, 0.08, WHITE, 'k'); k.panel('stone', w, 0, 1.9, 14.1, 14.35, 0.03, WHITE); k.panel('stone', w, len - 1.9, len, 14.1, 14.35, 0.03, WHITE);
    for (const e of [0.45, len - 0.45]) k.panel('stone', w, e - 0.22, e + 0.22, 19.6, 20.5, 0.06, WHITE);
    if (s === 'E' || s === 'S') { // clock: an iron ring with bars for the hours
      bars(k, w, arc(c, cy, 1.4, 0, 360, near ? 24 : 12), 0.2, 0.02, 0.1, IRON); bars(k, w, arc(c, cy, 0.72, 0, 360, near ? 16 : 8), 0.07, 0.02, 0.1, IRON);
      if (near) { for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; bars(k, w, [[c + Math.cos(a) * 0.75, cy + Math.sin(a) * 0.75], [c + Math.cos(a) * 1.25, cy + Math.sin(a) * 1.25]], 0.07, 0.03, 0.09, IRON); } bars(k, w, [[c - 0.25, cy + 0.2], [c + 0.6, cy - 0.5]], 0.06, 0.1, 0.13, WHITE); bars(k, w, [[c, cy - 0.2], [c, cy + 1.1]], 0.04, 0.1, 0.13, WHITE); }
    } else bars(k, w, arc(c, cy, 1.45, 0, 360, near ? 24 : 12), 0.09, 0, 0.05, DARK);
  }
  // cornice, balustrade and obelisks
  const c1 = grow(TOWER, 0.3), c2 = grow(TOWER, 0.65), r = grow(TOWER, 0.25);
  k.box('stone', c1[0], c1[1], 20.7, 21.1, c1[2], c1[3], WHITE, ''); k.box('stone', c2[0], c2[1], 21.1, 21.45, c2[2], c2[3], WHITE, '');
  for (const s of ['N', 'E', 'S', 'W'] as Side[]) {
    const { w, len } = sideOf(r, s); if (far) { k.panel('stone', w, 0, len, 21.45, 22.55, 0, WHITE); continue; }
    k.wbox('stone', w, 0, len, 22.4, 22.58, -0.25, 0, WHITE, ''); k.wbox('stone', w, 0, len, 21.45, 21.62, -0.25, 0, WHITE, '');
    if (near) for (let x = 1.75; x < len - 1.6; x += 0.3) k.box('stone', ...((): [number, number, number, number, number, number] => { const u = w.p0[0] + w.dir[0] * x + w.dir[1] * 0.12, v = w.p0[1] + w.dir[1] * x - w.dir[0] * 0.12; return [u - 0.055, u + 0.055, 21.62, 22.4, v - 0.055, v + 0.055]; })(), WHITE, 'tb'); else k.panel('stone', w, 0, len, 21.62, 22.4, -0.12, WHITE, 0.8);
    for (const x of [0.22, 1.5, len - 1.5, len - 0.22]) { const u = w.p0[0] + w.dir[0] * x + w.dir[1] * 0.12, v = w.p0[1] + w.dir[1] * x - w.dir[0] * 0.12; k.box('stone', u - 0.24, u + 0.24, 21.45, 22.75, v - 0.24, v + 0.24, WHITE, 'b'); facets(k, u, v, [[22.75, 0.14], [23, 0.26], [23.9, 0.2], [24.2, 0]], 4, WHITE, 45); }
  }
  // lantern with arched windows, drum with ovals, spire
  const R = 2.3; k.box('stone', mu - 2.5, mu + 2.5, 21.45, 23, mv - 2.5, mv + 2.5, WHITE, 'b');
  facets(k, mu, mv, [[23, R], [27.3, R]], 8, WHITE, turn);
  if (!far) for (let i = 0; i < 8; i++) {
    const { w, len } = facet(mu, mv, R, 8, i, turn), c = len / 2; k.wbox('stone', w, 0, 0.14, 23, 27.3, -0.02, 0.08, WHITE, 'kt'); k.wbox('stone', w, len - 0.14, len, 23, 27.3, -0.02, 0.08, WHITE, 'kt');
    if (i % 2) { const A = arc(c, 26, 0.56, 180, 0, near ? 10 : 6), P = (s: number, y: number): V3 => [w.p0[0] + w.dir[0] * s - w.dir[1] * 0.03, y, w.p0[1] + w.dir[1] * s + w.dir[0] * 0.03]; k.poly('glassDark', [P(c - 0.56, 23.6), P(c + 0.56, 23.6), ...A.slice().reverse().map(([s, y]) => P(s, y))], 0xffffff); bars(k, w, [[c - 0.6, 23.6], ...arc(c, 26, 0.6, 180, 0, near ? 10 : 6), [c + 0.6, 23.6]], 0.07, 0, 0.07, WHITE); if (near) { for (const x of [-0.2, 0.2]) bars(k, w, [[c + x, 23.6], [c + x, 26.4]], 0.015, 0.03, 0.05, WHITE); for (let y = 24.1; y < 26.2; y += 0.5) bars(k, w, [[c - 0.55, y], [c + 0.55, y]], 0.015, 0.03, 0.05, WHITE); } }
  }
  facets(k, mu, mv, [[27.3, R + 0.15], [27.6, R + 0.2], [27.6, R + 0.42], [27.85, R + 0.45], [27.9, 1.7]], 8, WHITE, turn);
  if (!far) for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2; facets(k, mu + Math.cos(a) * 2.4, mv + Math.sin(a) * 2.4, [[27.85, 0.1], [28.15, 0.16], [28.7, 0.02]], 4, WHITE); }
  facets(k, mu, mv, [[27.9, 1.6], [29.7, 1.6], [29.75, 1.85], [30, 1.85], [30, 1.2]], 8, WHITE, turn);
  if (!far) for (let i = 1; i < 8; i += 2) { const { w, len } = facet(mu, mv, 1.6, 8, i, turn), A = arc(0, 0, 1, 0, 360, near ? 12 : 8).slice(0, -1).map(([a, b]): V3 => { const s = len / 2 + a * 0.3, y = 28.8 + b * 0.48; return [w.p0[0] + w.dir[0] * s - w.dir[1] * 0.03, y, w.p0[1] + w.dir[1] * s + w.dir[0] * 0.03]; }); k.poly('glassDark', A, 0xffffff); }
  facets(k, mu, mv, [[30, 1.3], [38.6, 0.2], [38.7, 0.3], [39, 0.3]], 8, SLATE, turn); facets(k, mu, mv, [[39, 0.28], [39.3, 0.3], [39.7, 0.06], [41.2, 0.03]], far ? 4 : 6, LEAD);
  if (near) { k.box('metal', mu - 0.5, mu + 0.6, 40.3, 40.36, mv - 0.02, mv + 0.02, IRON, ''); k.box('metal', mu + 0.35, mu + 0.6, 40.2, 40.46, mv - 0.02, mv + 0.02, IRON, ''); }
}

function church(k: HallKit): void {
  const far = k.detail === 2, face = { frame: WHITE, blinds: 0, depth: 0.2 };
  layRoof(k, WINGS, envelope(WINGS), { color: SLATE, lay: 'shingle', pitch: 0.36, fascia: 0.2, fasciaColor: WHITE, soffitColor: 0xb9b5a8 });
  walls(k, NORTH, WINGS, { y0: 6, color: BRICK, face, skip: 'S', on: { N: (f, l) => f.then((w) => entablature(k, w, l, 15.2)) } });
  walls(k, CHURCH, WINGS, { y0: 0, color: BRICK, face, on: { W: (f, l) => { tall(f, 2, l - 1, 6, 4, 11.5, 1.1); f.then((w) => entablature(k, w, l, 15.2)); }, E: (f, l) => { tall(f, 1, l - 9, 5, 8.4, 13, 1.1); f.then((w) => entablature(k, w, l, 15.2)); }, S: (f, l) => { tall(f, l / 2 - 6, l / 2 + 6, 3, 5, 12, 1.3); f.then((w) => entablature(k, w, l, 15.4)); } } });
  // parish hall round its flat roof
  const rows: [number, number][] = [[2.4, 4.6], [5.8, 7.9]];
  walls(k, HALLS[0], WINGS, { y0: 0, color: BRICK, face: { ...face, blinds: 0.25 }, on: { N: (f, l) => { sashes(f, l, rows); f.then((w) => entablature(k, w, l, 9.5)); }, W: (f, l) => { sashes(f, l, rows); f.then((w) => entablature(k, w, l, 9.5)); }, E: (f, l) => { if (!far) sashes(f, l, rows); f.then((w) => entablature(k, w, l, 9.5)); } } });
  slab(k, [-9, 3.4, -19, -11.8], 10.1, 0, 0.1, FLAT, FLAT);
  // wing on Dana Street: gable to the north with a white pediment, tall windows
  walls(k, WING, WINGS, { y0: 1.8, color: BRICK, face, on: { E: (f, l) => { tall(f, 0.8, l - 1.6, 5, 4.2, 7.7); f.then((w) => entablature(k, w, l, 9.4)); }, W: (f, l) => { if (!far) sashes(f, l, [[4.4, 6.8]], 3.4); }, N: (f, l) => { tall(f, 1.4, l - 1.4, 1, 4.2, 7.7, 0.9); }, S: (f, l) => { f.open({ s0: l / 2 - 0.9, s1: l / 2 + 0.9, y0: 2.6, y1: 5.4, fill: 'door', doorColor: 0xcfcabd, depth: 0.4 }); } } });
  for (const s of ['N', 'S'] as Side[]) { const { w, len } = sideOf(WING, s), c = len / 2; entablature(k, w, len, 9.4); if (far) continue; gable(k, w, [[0.2, 9.4], [len - 0.2, 9.4], [c, 11.5]], DARK, 0.03); for (const e of [0, len]) bars(k, w, [[e, 9.45], [c, 11.65]], 0.2, 0.02, 0.4, WHITE); }
  for (const [b, y] of FLATS) { walls(k, b, [], { y0: 0, y1: y, color: BRICK, face, on: { E: (f, l) => { if (b[3] - b[2] > 9) tall(f, 1, l - 1, 6, 3.4, 6, 0.6); else f.open({ s0: l / 2 - 0.9, s1: l / 2 + 0.9, y0: 2.6, y1: 5.2, fill: 'door', doorColor: 0xcfcabd, depth: 0.4 }); }, N: (f, l) => { if (!far) sashes(f, l, [[3.4, 5.6]]); } } }); slab(k, b, y, 0.15, 0.3, FLAT, WHITE); }
  k.box('stone', -14.4, -12.8, 14, 20.2, -8, -5.6, BRICK, 'b'); // chimney
  tower(k);
}

const at = (u: number, h: number, v: number): V3 => { const [x, z] = F.xz(u, v); return [x, BASE + h, z]; };
function build(ctx: LandmarkCtx) {
  const k0 = new HallKit(F, 0), s = new Solids(ctx, k0), walk = new HallKit(F, 0), mid: UV = [8.05, -4.8];
  for (const [b, y] of [[CHURCH, 15.2], [NORTH, 15.2], [HALLS[0], 9.5], [WING, 9.3], [TOWER, 21.45], [[mid[0] - 2.1, mid[0] + 2.1, mid[1] - 2.1, mid[1] + 2.1], 30], [[-9, 3.4, -19, -11.8], 10.1], ...FLATS] as [Box, number][]) s.box(...b, 0, y);
  roofSolids({ prism: () => undefined } as unknown as Solids, walk, WINGS, envelope(WINGS), 0); s.walk(walk, 'first congregational roofs');
  return buildLevels('first-congregational', F, 36, hallMaterials(ctx), church, 75, 220);
}

const firstCong: Landmark = {
  id: 'first-congregational',
  name: 'First Congregational Church',
  replaces: ['r4083050'],
  views: [
    { name: 'Corner of Dana Street and Durant Avenue', pos: at(46, 5.6, -50), target: at(13, 14, -10) },
    { name: 'Dana Street', pos: at(44, 5, 22), target: at(6, 14, 0) },
    { name: 'Roofs from the north-west', pos: at(-60, 46, -60), target: at(0, 12, 0) },
  ],
  build,
};
export default firstCong;
