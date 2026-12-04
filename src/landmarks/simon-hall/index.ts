/**
 * Simon Hall of the law school: a slim tower of pebble-dashed panels in a grid of smooth concrete, with tall windows behind black railings,
 * pointed balconies up its south end and a flat visor of roof on short posts; low wings with a roof terrace round a court to the west.
 *
 * Sources, all looked at:
 * - Campus access page (dac.berkeley.edu): the tower from the south-east (windows, panels, balconies, visor); the glass doors by Bancroft Way.
 * - Tower turned 3 degrees against the low wings, visor 29.8 with the open deck inside it at 27.1, wings 8.3 and 8.6, tiled lantern 10.4 over
 *   the south range: USGS lidar 2021; NAIP aerial.
 * The tower's west and north sides and all the low wings' windows have no photograph; they carry the windows of the east side, spaced wider.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';
import { curtain, edges, plant, roofDeck } from '../north/flat';
import { Face, envelope, layRoof, pE, pN, pS, pW, rect, type Wing } from '../north/parts';
import { patterned } from '../north/pattern';

const BASE = 104.65, TURN = -3.094;
const F = new Frame(445.3784, 238.6107, (-10.006 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const SMOOTH = 0xc4c0b1, PEBBLE = 0x96928a, VISOR = 0x6b706c, WOOD = 0xbb9a5f, STEEL = 0x3f4446, CREAM = 0xcfc6b3, PAVE = 0xa5786b, TILE = 0xb27a62, ROOF = 0xb9b9b6;
/** Tower in its own turned frame: walls, floors, top of the walls and of the visor, the deck behind it. */
const T = { w: 3.5, e: 16.1, n: -12.5, s: 24, y0: 2.5, first: 8.3, h: 3.3, top: 28.15, vis: 29.8, out: 1.25, deck: 27.1 }, FLOORS = Array.from({ length: 6 }, (_, i) => T.first + i * T.h);
/** Low wings round the court, from the south-west corner; the block to the north; the lantern on the south range. */
const LOW: UV[] = [[-20.3, 25.6], [4.6, 25.6], [3.2, -2.9], [0.4, -2.9], [0.4, 15.4], [-13.1, 15.4], [-13.1, -2.9], [-20.3, -2.9]], LY = 8.3, NB: UV[] = [[3.2, -12], [18.4, -12], [18, -24.5], [3.1, -24.4]], NY = 8.6, LAN = [-14.6, 1.6, 17.3, 25.5];
type Ground = (u: number, v: number) => number;

const PEBBLES = /* glsl */ `
  float one = fract(sin(dot(vec2(floor(ps / 0.05), floor(py / 0.05)), vec2(127.1, 311.7))) * 43758.5453);
  float near = 1.0 - smoothstep(0.02, 0.12, px);
  float drift = 0.5 + 0.25 * sin(ps * 1.7 + sin(py * 2.1) * 1.3) + 0.25 * sin(ps * 4.1 - py * 3.3);
  diffuseColor.rgb *= 0.96 + 0.08 * drift + near * (one - 0.5) * 0.42;
`;

/** Sides of the tower: spans of the panels and centres of the windows; `slot` is the narrow light by the stair. */
const SIDE = { panels: [[0.5, 2.2], [5, 8.3], [10.2, 14.3], [17.6, 21.4], [24.5, 27.6], [30.8, 35.9]], wins: [3.5, 16.1, 23, 29.2], slot: 9.25 };

function tower(k: HallKit): void {
  const near = k.detail < 2, ring: UV[] = [[T.w, T.s], [T.e, T.s], [T.e, T.n], [T.w, T.n]];
  for (const { w, len, i } of edges(ring)) {
    const ops: HallOpening[] = [], long = i % 2 === 1, flip = (a: number, b: number): [number, number] => (i === 3 ? [len - b, len - a] : [a, b]), spans = long ? SIDE.panels.map(([a, b]) => flip(a, b)) : i === 0 ? [[0.45, 3.3], [8.3, 12.1]] : [[0.5, 5.9], [6.7, 12.1]];
    for (const y of FLOORS) {
      if (long) { for (const c of SIDE.wins) { const [a, b] = flip(c - 0.72, c + 0.72); ops.push({ s0: a, s1: b, y0: y + 0.12, y1: y + 2.65, panes: [2, 1], depth: 0.2 }); } const [a, b] = flip(SIDE.slot - 0.22, SIDE.slot + 0.22); ops.push({ s0: a, s1: b, y0: y + 0.7, y1: y + 2.5, panes: [1, 1], depth: 0.2 }); }
      else if (i === 0) ops.push({ s0: 4.6, s1: 6.9, y0: y + 0.1, y1: y + 2.5, panes: [2, 1], depth: 0.9 });
    }
    k.wall(w, len, T.y0, T.top, ops, { color: SMOOTH, depth: 0.2, blinds: 0.3, blindColor: 0xd9d8d0, frameColor: 0xc9cac5 });
    for (const y of [T.first - T.h, ...FLOORS]) for (const [a, b] of spans) {
      k.panel('stucco', w, a, b, y + 0.35, y + T.h - 0.4, 0.012, PEBBLE); if (k.detail) continue; k.panel('stone', w, a, b, y + T.h - 0.44, y + T.h - 0.38, 0.02, 0x7d796f); k.panel('stone', w, a - 0.03, a + 0.02, y + 0.35, y + T.h - 0.4, 0.02, 0x827e74);
    }
    if (long && near) for (const y of FLOORS) for (const c of SIDE.wins) { const [a, b] = flip(c - 0.72, c + 0.72); for (const h of [0.1, 0.96]) k.wbox('stone', w, a - 0.05, b + 0.05, y + h, y + h + 0.05, 0.02, 0.12, STEEL, k.detail ? 'tbk' : ''); if (k.detail === 0) for (let n = 0; n <= 9; n++) k.panel('stone', w, a + (n * (b - a)) / 9 - 0.012, a + (n * (b - a)) / 9 + 0.012, y + 0.12, y + 0.98, 0.1, STEEL); else k.panel('stone', w, a, b, y + 0.3, y + 0.34, 0.1, STEEL); }
    // short posts with light between them, under the visor
    if (near) { const n = Math.round(len / 1.15); for (let j = 0; j <= n; j++) { const s = (j * len) / n; k.wbox('stone', w, Math.max(0, s - 0.24), Math.min(len, s + 0.24), T.top, 29.1, -0.4, 0, j % 2 ? SMOOTH : 0xcabf9f, 'tb'); } k.wbox('wood', w, 0.1, len - 0.1, 28.98, 29.12, -0.3, 0.04, WOOD, 'k'); } else k.panel('stone', w, 0, len, T.top, 29.1, -0.3, 0x7d7a6c);
    if (i !== 0) continue;
    // pointed balconies
    for (const y of FLOORS) { const p = (s: number, o: number): UV => [w.p0[0] + s, w.p0[1] + o], A = p(3.5, 0), B = p(6.3, 1.75), C = p(8.1, 0), lo = y - 0.22, hi = y + 1.05, v = (q: UV, h: number): V3 => [q[0], h, q[1]]; for (const [a, b] of [[A, B], [B, C]]) k.quad('stone', v(a, lo), v(b, lo), v(b, hi), v(a, hi), 0xcdc9bc); k.poly('stone', [v(A, lo), v(C, lo), v(B, lo)], 0xa5a196); k.upPoly('stone', [v(A, y), v(B, y), v(C, y)], 0xaaa69b); if (near) for (const [a, b] of [[B, A], [C, B]]) k.quad('stone', v(a, y), v(b, y), v(b, hi), v(a, hi), 0xc1bdb0); }
  }
  // visor: flat ring of roof, open deck with the machines inside it
  const o = T.out, R: UV[] = [[T.w - o, T.s + o], [T.e + o, T.s + o], [T.e + o, T.n + o - 0.2], [9.6, T.n + o - 0.2], [9.6, T.n - o], [T.w - o, T.n - o]], I: UV[] = [[4.6, 22.7], [14.6, 22.7], [14.6, -8.4], [4.6, -8.4]];
  k.hpoly('stone', R, [I], T.vis, 0xa9aba7); if (near) k.hpoly('stone', R, [I], 29.1, 0x62665f, true); for (const { w, len } of edges(R)) { k.panel('stone', w, 0, len, 29.35, T.vis, 0, VISOR); if (near) { const q = (s: number, y: number, d: number): V3 => [w.p0[0] + w.dir[0] * s - w.dir[1] * d, y, w.p0[1] + w.dir[1] * s + w.dir[0] * d]; k.quad('stone', q(0, 29.1, -0.3), q(len, 29.1, -0.3), q(len, 29.35, 0), q(0, 29.35, 0), 0x565a55); } }
  for (const { w, len } of edges([...I].reverse())) k.panel('stone', w, 0, len, T.deck, T.vis, 0, 0x9ea09a); k.hpoly('stone', I, [], T.deck, ROOF); k.box('stone', 9.6, 16, T.deck, 31.7, 12.4, 15.4, 0xc5c2b6, 'b'); k.box('stone', 9.8, 15, T.deck, 29.9, 15.4, 18, 0xbdbab0, 'b'); if (near) { plant(k, 5.4, 8.6, -7.4, -2.5, T.deck, 28.5, 0xb4b7b5, 0.5); plant(k, 6, 9, 4, 8.5, T.deck, 28.5, 0xbcbfbd, 0.5); plant(k, 5.8, 8.8, 11.5, 17.5, T.deck, 28.4, 0xb0b3b1, 0.5); }
}

function low(k: HallKit, g: Ground): void {
  const J = { pitch: 1.4, dark: 0.88, w: 0.03 };
  const walls = (ring: UV[], top: number, skip: number[], door: number): void => edges(ring).forEach(({ w, len, i }) => {
    if (skip.includes(i)) return; const gs = (s: number): number => g(w.p0[0] + w.dir[0] * s - w.dir[1] * 0.6, w.p0[1] + w.dir[1] * s + w.dir[0] * 0.6), f = new Face(k, w, len, [{ y0: -1.2, y1: top, color: CREAM, joints: J }], { frame: 0xd5d4cc, depth: 0.2, blinds: 0.35, blindColor: 0xdad7cd, ground: gs }), n = Math.max(1, Math.round(len / 4.4));
    for (let j = 0; j < n; j++) { const s = ((j + 0.5) * len) / n; if (i === door && j === n - 2) { const y = gs(s); f.open({ s0: s - 1, s1: s + 1, y0: y + 0.05, y1: y + 2.6, panes: [2, 1], lit: true, depth: 0.3 }); continue; } for (const y of [0.9, 5.2]) f.open({ s0: s - 0.75, s1: s + 0.75, y0: y, y1: y + 2.1, panes: [2, 1] }); }
    f.done(); for (let j = 0; j < n && k.detail < 2; j++) if (len > 8) k.panel('stucco', w, (j * len) / n - 0.45 + (j ? 0 : 0.6), (j * len) / n + 0.45 + (j ? 0 : 0.6), Math.max(0.6, gs((j * len) / n) + 0.5), top - 0.7, 0.012, PEBBLE);
  });
  walls(LOW, LY + 0.35, [1], 0); walls(NB, NY + 0.3, [0], 1); roofDeck(k, NB, NY, NY + 0.3, 0xd9d8d4, 0xcac4b4, 0.3); roofDeck(k, LOW, LY, LY + 0.35, PAVE, 0xcfc8b8, 0.4);
  if (k.detail < 2) for (let v = -1.2; v < 24; v += 2.45) k.upPoly('stone', [[-19, LY + 0.02, v], [-17.4, LY + 0.02, v], [-17.4, LY + 0.02, v + 1.3], [-19, LY + 0.02, v + 1.3]], 0x4f4843);
  const [a, b, c, d] = LAN, P: Wing[] = [{ poly: rect(a, b, c, d), planes: [pS(d, 8.95, 0.4), pN(c, 8.95, 0.4), pE(b, 8.95, 0.4), pW(a, 8.95, 0.4)] }]; for (const { w, len } of edges([[a + 0.5, d - 0.5], [b - 0.5, d - 0.5], [b - 0.5, c + 0.5], [a + 0.5, c + 0.5]])) k.panel('stone', w, 0, len, LY, 8.95, 0, CREAM); layRoof(k, P, envelope(P), { color: TILE, lay: 'seam', pitch: 0.42, fascia: 0.2, fasciaColor: 0xcfc8b8, soffitColor: CREAM, mat: 'tile' });
  // link to the law building's east range
  k.box('stone', -2.2, 3.6, 3.8, 13.3, -14.8, -2.9, CREAM, 'bt'); k.upPoly('tile', [[-2.2, 16, -9], [-2.2, 13.3, -2.6], [3.4, 13.3, -2.6], [1, 16, -9]], TILE); k.upPoly('tile', [[-2.2, 13.3, -15.2], [-2.2, 16, -9], [1, 16, -9], [3, 13.3, -15.2]], TILE); k.upPoly('tile', [[1, 16, -9], [3.4, 13.3, -2.6], [3, 13.3, -15.2]], TILE);
  // doors by Bancroft Way: glass front at the foot of the tower
  const S: WallRef = { p0: [4.9, 25.9], dir: DIR.S }, y = g(9, 26.6); k.alwaysLit = true; curtain(k, S, 1, 5.2, y, y + 2.9, 1.05, 2.9, 0xd8d8d2, { lit: true, t: 0.12 }); k.alwaysLit = false; k.panel('stone', S, 1, 5.2, y + 2.9, y + 3.3, 0.02, SMOOTH); k.box('stone', 5.4, 10.6, y + 3.3, y + 3.55, 24, 27.6, SMOOTH, '');
}

const hall: Landmark = {
  id: 'simon-hall',
  name: 'Simon Hall',
  replaces: ['w27293997'],
  views: [{ name: 'Simon Hall, the pointed balconies', pos: at(22, 9.5, 42), target: at(11, 19, 14) }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('simon-hall', F, 34, patterned(ctx, F, 'pebble dash', PEBBLES), (k) => { k.sub(0, 0, TURN, () => tower(k)); low(k, g); }, 70, 220);
    const kit = new HallKit(F), s = new Solids(ctx, kit);
    kit.sub(0, 0, TURN, () => { s.box(T.w, T.e, T.n, T.s, 2.5, T.deck); s.box(T.w - 1, 4.6, T.n - 1, T.s + 1, 28.2, T.vis); s.box(14.6, T.e + 1, T.n + 1, T.s + 1, 28.2, T.vis); s.box(4.6, 14.6, 22.7, T.s + 1, 28.2, T.vis); s.box(4.6, 14.6, T.n - 0.2, -8.4, 28.2, T.vis); s.box(9.6, 16, 12.4, 15.4, 27, 31.7); for (const y of FLOORS) s.prism([[T.w + 3.5, T.s], [T.w + 6.3, T.s + 1.75], [T.w + 8.1, T.s]], y - 0.22, y + 1.05); });
    s.prism([[-20.3, 25.6], [4.6, 25.6], [4.1, 15.4], [-20.3, 15.4]], -1.2, LY); s.prism([[-20.3, 15.5], [-13.1, 15.5], [-13.1, -2.9], [-20.3, -2.9]], -1.2, LY); s.prism([[0.4, 15.5], [4.4, 15.5], [3.2, -2.9], [0.4, -2.9]], 2, LY); s.prism(NB, 3, NY); s.box(-2.2, 3.6, -14.8, -2.9, 3, 13.4); s.box(LAN[0] + 0.5, LAN[1] - 0.5, LAN[2] + 0.5, LAN[3] - 0.5, LY, 9.4); s.box(LAN[0] + 2.5, LAN[1] - 2.5, 20, 23, 9.4, 10.2);
    ctx.addLamp(F.x(8, 26.8), BASE + g(9, 26.6) + 2.9, F.z(8, 26.8), { intensity: 0.9 });
    return lod as THREE.Object3D;
  },
};

export default hall;
