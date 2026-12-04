/**
 * What stands on Chemistry Plaza between Latimer, Hildebrand and Lewis Halls: the tiled kiosk, the oblong fountain basin and two
 * round planters with concrete walls. The plaza itself is part of the ground (pipeline/levels.json).
 *
 * Evidence
 * - Places and heights: lidar 2021 over the paving at 106.6 m: kiosk 4.45 m high on 4 by 4.3 m, basin 5.4 by 8.4 m with a rim of
 *   0.45 m, planters of 6.7 and 4.6 m radius with walls of 1.35 and 1 m. Aerial: water, the three dark patches in it, bare soil.
 * - Kiosk and basin from the south-east: the campus map's photo of Latimer Hall.
 * Approximate: the kiosk's north and west sides, which no photo shows; the plants.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hash, type UV } from '../halls/kit';
import { edges, louvres } from '../north/flat';
import { rect } from '../north/parts';
import { patterned } from '../north/pattern';
import { TERRACOTTA, crossTiles } from '../north/terracotta';

const BASE = 106.6, F = new Frame(211.176, -88.399, (-17.296 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
const CONC = 0xb3ada0, K = { u0: -5.1, u1: -1.1, v0: 3.8, v1: 8.1, h: 4.45 }, B = { u0: 3.6, u1: 9, v0: -8.1, v1: 0.3, h: 0.45, t: 0.5 };
/** Round planters: centre, radius, height of the wall and of the soil. */
const PLANTERS: [number, number, number, number, number][] = [[0, 18.8, 6.7, 1.35, 0.95], [-8.4, -19.4, 4.6, 1, 0.8]];
const ring = (u: number, v: number, r: number, n: number): UV[] => Array.from({ length: n }, (_, i): UV => { const a = (-2 * Math.PI * i) / n; return [u + r * Math.cos(a), v + r * Math.sin(a)]; });

function kiosk(k: HallKit): void {
  const { u0, u1, v0, v1, h } = K;
  k.box('stucco', u0, u1, -0.5, h - 0.1, v0, v1, TERRACOTTA, 'bt'); k.box('stone', u0 - 0.05, u1 + 0.05, h - 0.1, h, v0 - 0.05, v1 + 0.05, 0x8c4c3e, ''); k.hpoly('stone', rect(u0 + 0.2, u1 - 0.2, v0 + 0.2, v1 - 0.2), [], h + 0.01, 0x84817c);
  if (k.detail === 2) return;
  const [s, e] = edges([[u0, v1], [u1, v1], [u1, v0], [u0, v0]]).map((q) => q.w);
  // south: steel door; east: louvres under the roof; a lamp box beside each
  k.wbox('stone', s, 0.75, 2.2, 0, 2.5, 0, 0.05, 0x5f564c, 'b'); k.wbox('stone', s, 0.83, 2.12, 0, 2.42, 0.05, 0.07, 0xa39a88, 'bk'); k.panel('stone', s, 1.46, 1.49, 0, 2.42, 0.075, 0x5f564c);
  k.panel('stone', e, 0.95, 3.05, 2.85, 3.8, 0.02, 0x6b3a31); if (k.detail === 0) louvres(k, e, 1, 3, 2.9, 3.75, 7, 0.02, 0.07, 0x9c564a);
  k.wbox('stone', s, 0.2, 0.5, 2.75, 4.1, 0, 0.16, 0xd3d2cc, 'k'); k.wbox('stone', e, 3.2, 3.5, 2.75, 4.1, 0, 0.16, 0xd3d2cc, 'k');
}

function basin(k: HallKit): void {
  const { u0, u1, v0, v1, h, t } = B, I = rect(u0 + t, u1 - t, v0 + t, v1 - t), O = rect(u0, u1, v0, v1);
  k.hpoly('stone', O, [I], h, CONC); k.hpoly('stone', I, [], 0.22, 0x7dbcbd);
  for (const { w, len } of edges([[u0, v1], [u1, v1], [u1, v0], [u0, v0]])) { k.panel('stone', w, 0, len, -0.4, h, 0, CONC); if (k.detail < 2) k.quad('stone', [w.p0[0] + w.dir[0] * (len - t) + w.dir[1] * t, 0.22, w.p0[1] + w.dir[1] * (len - t) - w.dir[0] * t], [w.p0[0] + w.dir[0] * t + w.dir[1] * t, 0.22, w.p0[1] + w.dir[1] * t - w.dir[0] * t], [w.p0[0] + w.dir[0] * t + w.dir[1] * t, h, w.p0[1] + w.dir[1] * t - w.dir[0] * t], [w.p0[0] + w.dir[0] * (len - t) + w.dir[1] * t, h, w.p0[1] + w.dir[1] * (len - t) - w.dir[0] * t], 0x8fb0ac); }
  if (k.detail < 2) for (const v of [-6.5, -4.5, -2.4]) k.hpoly('stone', rect(5.5, 6.3, v - 0.4, v + 0.4), [], 0.235, 0x4f6f72);
}

function planters(k: HallKit): void {
  for (const [p, [u, v, r, wall, soil]] of PLANTERS.entries()) {
    const n = [36, 20, 12][k.detail], o = ring(u, v, r, n), i = ring(u, v, r - 0.35, n);
    for (let j = 0; j < n; j++) { const m = (j + 1) % n, a = o[m], b = o[j], c = i[j], d = i[m]; k.quad('stone', [b[0], -0.5, b[1]], [a[0], -0.5, a[1]], [a[0], wall, a[1]], [b[0], wall, b[1]], CONC); k.quad('stone', [b[0], wall, b[1]], [a[0], wall, a[1]], [d[0], wall, d[1]], [c[0], wall, c[1]], CONC); if (k.detail < 2) k.quad('stone', [d[0], soil, d[1]], [c[0], soil, c[1]], [c[0], wall, c[1]], [d[0], wall, d[1]], CONC, 0.8); }
    k.hpoly('stone', i, [], soil, 0x9a7f62);
    if (k.detail < 2) for (let j = 0; j < (k.detail ? 7 : 16) - 5 * p; j++) { const a = j * 2.4 + p, q = (r - 1.3) * Math.sqrt((j + 0.5) / (16 - 5 * p)) * (k.detail ? 1.4 : 1), s = 0.32 + 0.3 * hash(j, p); k.bush(u + q * Math.cos(a), v + q * Math.sin(a), soil + s * 0.35, s, [0x6f8048, 0x5c7040, 0x857f4d][j % 3], 0.7, k.detail + 1 as 1 | 2); }
  }
}

const plaza: Landmark = {
  id: 'chemistry-plaza',
  name: 'Chemistry Plaza',
  replaces: [],
  views: [{ name: 'Kiosk and fountain from the south-east', pos: at3(13, 2.6, 17), target: at3(-4, 3.2, 0) }],
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('chemistry-plaza', F, 24, patterned(ctx, F, 'kiosk terracotta', crossTiles(0.33, 99)), (k) => { kiosk(k); basin(k); planters(k); }, 35, 110);
    const s = new Solids(ctx, new HallKit(F));
    s.box(K.u0, K.u1, K.v0, K.v1, -1, K.h);
    const { u0, u1, v0, v1, h, t } = B;
    s.box(u0, u0 + t, v0, v1, -1, h); s.box(u1 - t, u1, v0, v1, -1, h); s.box(u0, u1, v0, v0 + t, -1, h); s.box(u0, u1, v1 - t, v1, -1, h);
    for (const [u, v, r, wall] of PLANTERS) s.prism(ring(u, v, r, 20), -1, wall);
    return lod;
  },
};
export default plaza;
