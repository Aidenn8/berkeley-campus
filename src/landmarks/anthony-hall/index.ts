/**
 * Anthony Hall (the Pelican Building): a low red-plastered house with dark timbers, tall many-paned windows and broad tiled roofs,
 * a gabled porch on round concrete columns and a vine-grown pergola along the south side.
 *
 * Sources, all looked at:
 * - Campus access page (dac.berkeley.edu): porch, door, pergola from both ends, west gable.
 * - Openverse (Flickr) pictures: the whole south side with its path, the porch from the front and from the east, the west window.
 * - Ridges 6.4, 6.1 and 5.8, eaves about 5.2, pergola 5.2: USGS lidar 2021 (OSM traces the roof edges).
 * The north wing has no photograph: it repeats the windows. The relief over the door is left as a plain stone with a ring.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type UV, type WallRef } from '../halls/kit';
import { Face, envelope, flight, gable, layRoof, pE, pN, pS, pW, rect, roofSolids, tint, type Wing } from '../north/parts';
import { along, tube } from '../newer/parts';

const BASE = 86.64;
const F = new Frame(-33.191, 152.3011, (-19.579 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const RED = 0xa04f3f, WOOD = 0x3f3029, SOFFIT = 0x7a5a44, TILE = 0xa9644a, CONC = 0xbdb8a9, SASH = 0x2d2a27, STONE = 0xc4b48f, SLAB = 0xaaa79d;
const A = { u0: -8, u1: 8.1, v0: -1.7, v1: 6.2 }, B = { u0: -0.9, u1: 4.6, v0: -9.2 }, T = 1.1, COL = 4.15, TOP = 5.35;
const WINGS: Wing[] = [
  { poly: rect(-9.2, 9.2, -2.8, 7.3), planes: [pN(-2.8, 5.25, 0.23), pS(7.3, 5.25, 0.23)] },
  { poly: rect(-2, 5.7, -10.3, 2.2), planes: [pW(-2, 5.2, 0.23), pE(5.7, 5.2, 0.23)] },
  { poly: rect(-2.7, 3.1, 6.2, 11.2), planes: [pW(-2.7, 5.15, 0.23), pE(3.1, 5.15, 0.23)] },
];
const OUT: UV[] = [[-11.2, 9.9], [-8.3, 9.9], [-5.4, 9.9], [-1.35, 10.2], [1.75, 10.2], [5.2, 9.9], [8.2, 9.9]], IN: UV[] = [[-11.2, 7.4], [-8.3, 7.4], [-5.4, 7.4], [-1.0, 8], [1.4, 8], [5.2, 7.4], [8.2, 7.4]];

/** Tall window of small panes between two dark posts with cast caps. */
function tall(k: HallKit, f: Face, s: number, y0: number, w2 = 1.05): void {
  f.open({ s0: s - w2, s1: s + w2, y0, y1: 4.45, panes: [5, 6], depth: 0.16, lit: true });
  f.then(() => { if (k.detail === 2) return; for (const q of [-w2 - 0.28, w2]) { k.wbox('stone', f.w, s + q, s + q + 0.28, y0 - 0.5, 4.0, 0, 0.12, WOOD, 'k'); k.wbox('stone', f.w, s + q - 0.06, s + q + 0.34, 4.0, 4.5, 0, 0.2, STONE, 'k'); } k.wbox('stone', f.w, s - w2, s + w2, y0 - 0.14, y0, 0, 0.12, CONC, 'k'); });
}

function walls(k: HallKit): void {
  const o = { frame: SASH, depth: 0.16 }, plaster = (y0: number) => [{ y0, y1: TOP, color: RED }], beam = (w: WallRef, len: number): void => { if (k.detail < 2) k.wbox('stone', w, -0.1, len + 0.1, 4.5, 4.8, 0, 0.16, WOOD, 'k'); };
  const s: WallRef = { p0: [A.u0, A.v1], dir: DIR.S }, L = A.u1 - A.u0, fs = new Face(k, s, L, plaster(0.2), o), D = 0.2 - A.u0;
  tall(k, fs, D - 3.05, 1.7); tall(k, fs, D + 5.6, 1.7); fs.open({ s0: D - 0.9, s1: D + 0.9, y0: T, y1: T + 2.25, fill: 'door', doorColor: 0x584a42, depth: 0.12 }); fs.then((w) => {
    if (k.detail === 2) return;
    beam(w, L); for (const q of [-1.2, 0.9]) k.wbox('stone', w, D + q, D + q + 0.3, T, 4.5, 0, 0.14, WOOD, 'k'); k.wbox('stone', w, D - 0.9, D + 0.9, T + 2.25, T + 2.55, 0, 0.12, WOOD, 'k'); k.wbox('stone', w, D - 0.9, D + 0.9, T + 2.55, 4.5, 0, 0.06, STONE, 'k');
    if (k.detail) return;
    for (const q of [-0.45, 0.45]) k.wbox('glassDark', w, D + q - 0.24, D + q + 0.24, T + 1.2, T + 1.95, -0.11, -0.08, 0x23282a, 'k'); for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, c = D + Math.cos(a) * 0.3, y = T + 3.02 + Math.sin(a) * 0.3; k.wbox('stone', w, c - 0.06, c + 0.06, y - 0.04, y + 0.04, 0.06, 0.1, tint(STONE, 0.85), 'k'); }
  }); fs.done();
  for (const west of [true, false]) {
    const w: WallRef = west ? { p0: [A.u0, A.v0], dir: DIR.W } : { p0: [A.u1, A.v1], dir: DIR.E }, len = A.v1 - A.v0, m = len / 2, f = new Face(k, w, len, plaster(-0.4), o); tall(k, f, m, 1.9, 1.15); f.then(() => { beam(w, len); if (k.detail < 2) for (const q of [0, len - 0.3]) { k.wbox('stone', w, q, q + 0.3, 0.4, 4.0, 0, 0.12, WOOD, 'k'); k.wbox('stone', w, q - 0.05, q + 0.35, 4.0, 4.5, 0, 0.2, STONE, 'k'); } }); f.done();
    gable(k, w, [[0, TOP], [len, TOP], [m, TOP + 0.92]], RED); if (k.detail < 2) k.wbox('glassDark', w, m - 1.1, m + 1.1, 4.95, 5.55, 0, 0.02, 0x29333a, 'k');
    if (k.detail < 2) for (const q of [0.15, m, len - 0.15]) { const p = along(w, q), y = q === m ? 6.0 : 5.2; k.box('stone', west ? -9.1 : p[0], west ? p[0] : 9.1, y - 0.2, y + 0.05, p[1] - 0.1, p[1] + 0.1, WOOD); }
  }
  const n: [WallRef, number, number[]][] = [[{ p0: [B.u0, A.v0], dir: DIR.N }, B.u0 - A.u0, [3.6]], [{ p0: [A.u1, A.v0], dir: DIR.N }, A.u1 - B.u1, [1.75]], [{ p0: [B.u0, B.v0], dir: DIR.W }, A.v0 - B.v0, [3.7]], [{ p0: [B.u1, A.v0], dir: DIR.E }, A.v0 - B.v0, [3.7]], [{ p0: [B.u1, B.v0], dir: DIR.N }, B.u1 - B.u0, [2.75]]];
  for (const [w, len, c] of n) { const f = new Face(k, w, len, plaster(-1.8), o); for (const q of c) tall(k, f, q, 1.7); f.then(() => beam(w, len)); f.done(); }
  gable(k, n[4][0], [[0, TOP], [B.u1 - B.u0, TOP], [2.75, TOP + 0.62]], RED);
}

function roofs(k: HallKit): void {
  layRoof(k, WINGS, envelope(WINGS), { color: TILE, lay: 'seam', pitch: 0.3, fascia: 0.14, fasciaColor: WOOD, soffitColor: SOFFIT, mat: 'tile' });
  if (k.detail) return;
  for (const [x0, x1] of [[-9, -2.9], [3.3, 9]]) for (let u = x0; u <= x1; u += 0.75) k.box('stone', u - 0.05, u + 0.05, 5.0, 5.16, 6.2, 7.25, WOOD); for (let u = -9; u <= 9; u += 0.75) if (u < -2.2 || u > 5.9) k.box('stone', u - 0.05, u + 0.05, 5.0, 5.16, -2.75, -1.7, WOOD);
  // porch: rafters, purlins and collar of the open gable
  for (const v of [11.0, 8.6]) { tube(k, [-2.6, 5.02, v], [0.2, 5.66, v], 0.09, 4, WOOD); tube(k, [3.0, 5.02, v], [0.2, 5.66, v], 0.09, 4, WOOD); } for (const [u, y] of [[-1.35, 5.2], [0.2, 5.52], [1.75, 5.2]]) k.box('stone', u - 0.1, u + 0.1, y - 0.24, y - 0.02, 6.3, 11.15, WOOD); k.box('stone', 0.08, 0.32, 4.85, 5.4, 10.1, 10.3, WOOD);
}

function pergola(k: HallKit): void {
  const n = k.detail === 2 ? 5 : k.detail ? 7 : 14;
  for (const [u, v] of [...OUT, ...IN]) k.column('stone', u, v, 0.2, COL, 0.19, 0.17, CONC, n);
  for (const [x0, x1] of [[-12, -1.2], [1.6, 9]]) for (const v of [9.9, 7.4]) k.box('stone', x0, x1, COL, COL + 0.26, v - 0.1, v + 0.1, WOOD);
  for (const v of [10.2, 8]) k.box('stone', -2.0, 2.4, COL, COL + 0.55, v - 0.12, v + 0.12, WOOD);
  if (k.detail < 2) for (const [x0, x1] of [[-11.9, -2.9], [3.5, 8.9]]) for (let u = x0; u <= x1; u += k.detail ? 1.2 : 0.6) k.box('stone', u - 0.05, u + 0.05, COL + 0.26, COL + 0.44, 6.3, 10.7, WOOD);
  const w: WallRef = { p0: [-2, 10.32], dir: DIR.S }; lettering(k, w, 2.2, COL + 0.13, 'ANTHONY HALL', 0.28, 0xc9ab68, 0.02, 0.16);
  if (k.detail < 2) { k.wbox('stone', w, 1.15, 3.35, 3.12, 4.1, -0.04, 0, 0x2b3a66, ''); if (k.detail === 0) ['NATIVE', 'COMMUNITY', 'CENTER'].forEach((t, i) => lettering(k, w, 2.2, 3.82 - i * 0.28, t, 0.16, 0xe4dfcf, 0.015, 0.16)); }
  // vines on the western half and round its last column
  if (k.detail < 2) { for (let i = 0; i < (k.detail ? 8 : 18); i++) { const u = -11.6 + (i * 8.9) / (k.detail ? 7 : 17), v = 7.6 + 2.6 * Math.abs(Math.sin(i * 2.3)); k.bush(u, v, COL + 0.6, 0.75 + 0.25 * Math.sin(i * 1.7), i % 3 ? 0x73863f : 0x8a9448); } for (let i = 0; i < 6; i++) k.bush(-2.75 + 0.2 * Math.sin(i * 2), 9.9 + 0.2 * Math.cos(i), 1.6 + i * 0.5, 0.42 + 0.05 * i, i % 2 ? 0x6b7f3a : 0x7f8d45); }
  // raised floor with its edge, steps at the west end, two steel tubs
  k.box('paving', -12.3, 3.3, -0.4, T, 6.2, 10.7, SLAB, 'b'); flight(k, [[-13.9, 6.6], [-13.9, 10.7]], [[-12.3, 6.6], [-12.3, 10.7]], 0.25, T, 5, CONC); k.box('stone', -12.3, A.u0, -0.4, 0.95, 1.5, 6.3, CONC, 'b');
  for (const u of [-7.2, -4.5]) { k.box('metal', u - 0.95, u + 0.95, T, T + 0.6, 9.2, 9.7, 0xb4b9b8, 'bt'); k.hpoly('stone', rect(u - 0.95, u + 0.95, 9.2, 9.7), [], T + 0.54, 0x4d4033); if (k.detail < 2) for (const q of [-0.6, 0, 0.6]) k.bush(u + q, 9.45, T + 0.72, 0.28, 0x6d8d45); }
}

const hall: Landmark = {
  id: 'anthony-hall',
  name: 'Anthony Hall',
  replaces: ['w24025030'],
  views: [{ name: 'Anthony Hall, the porch', pos: at(-3, 3.2, 24), target: at(-1, 3.4, 8) }],
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('anthony-hall', F, 16, hallMaterials(ctx), (k) => { walls(k); roofs(k); pergola(k); }, 40, 120);
    const s = new Solids(ctx, new HallKit(F)); s.box(A.u0, A.u1, A.v0, A.v1, -1, 5.2); s.box(B.u0, B.u1, B.v0, A.v0 + 0.1, -2, 5.2); s.box(-12.3, 3.3, A.v1, 10.7, -1, T);
    for (let i = 0; i < 5; i++) s.box(-13.9 + i * 0.32, -12.2, 6.6, 10.7, -0.5, 0.25 + ((i + 1) * (T - 0.25)) / 5); s.box(-12.3, A.u0, 1.5, 6.3, -1, 0.95); for (const [u, v] of [...OUT, ...IN]) s.post(u, v, 0.19, 0, COL); for (const u of [-7.2, -4.5]) s.box(u - 0.95, u + 0.95, 9.2, 9.7, T, T + 0.6);
    const walk = new HallKit(F); roofSolids({ prism: () => undefined } as unknown as Solids, walk, WINGS, envelope(WINGS), 5, 1); s.walk(walk, 'anthony-roof');
    ctx.addLamp(F.x(0.2, 8.6), BASE + 4.3, F.z(0.2, 8.6), { intensity: 0.6 });
    return lod as THREE.Object3D;
  },
};

export default hall;
