/**
 * Creekside Center, the former Dwinelle Annex (John Galen Howard, 1920): two-storey redwood blocks of boards and battens with pale green sashes
 * under low grey gables, a one-storey wing between them; rebuilt by 2025 (Leddy Maytum Stacy Architects) with new boards, a pale panelled
 * entrance bay with large panes and a wall of coloured panels beside it.
 *
 * Sources, all looked at:
 * - news.berkeley.edu, 8 April 2025, "Introducing Creekside Center" (the finished building from the car park and from above, the glass by the
 *   door; 1920, two storeys, wood planks, small-paned windows kept) and its copy at capitalstrategies.berkeley.edu/node/839.
 * - Openverse (Flickr) "Restoration" (the road side with its new boards) and "Dwinelle Annex" (the road side and the creek side before).
 * - Roof planes (rising 0.2 to 9.3, 10.15, 9.95 and 6.2): USGS lidar 2021; outline and tags: OpenStreetMap.
 * - The sides to the inner garden are not photographed: their windows follow the others. The lidar tree on the new plaza is gone in the photographs.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hash, lettering, type UV, type WallRef } from '../halls/kit';
import { along, tuft } from '../newer/parts';
import { Face, crown, crownWall, envelope, layRoof, pE, pN, pS, pW, rect, roofSolids, type Wing } from '../north/parts';
import { patterned } from '../north/pattern';

const BASE = 73.46;
const F = new Frame(-300.725, 193.635, (-2.325 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const WOOD = 0x8d634b, BELT = 0x70503f, TRIM = 0xaec7c1, ROOF = 0x7f8286, FASCIA = 0x4b453f, PALE = 0xcfccc2, CONC = 0xa8a59b, BAR = 0x55504a;
const PANELS = [0x86a5b3, 0x93aeb6, 0xa3b59c, 0xb3b98f, 0x9aa9a4, 0x7d98aa, 0xb9bda6];
const S = 0.2, MAIN = [pW(-2.2, 9.0, S), pE(10.9, 8.7, S)];
const ROOFS: Wing[] = [
  { poly: rect(-21, -11.9, -10.2, 5.2), planes: [pW(-21, 8.4, S), pE(-11.9, 8.4, S)] },
  { poly: rect(-2.2, 8.9, -9.2, -5.5), planes: MAIN }, { poly: rect(-2.2, 10.9, -5.5, 10.2), planes: MAIN },
  { poly: rect(3.6, 18.7, 1.6, 10.2), planes: [pN(1.6, 9.1, S), pS(10.2, 9.1, S)] },
];
const LOW: Wing[] = [{ poly: rect(-12.5, -1.7, -10.2, -1.4), planes: [pN(-10.2, 5.55, S), pS(-1.4, 5.1, S)] }];
type Ground = (u: number, v: number) => number;
/** Windows of a wall: middle, number of lights side by side, width of a light, bottom, top. */
type Win = [s: number, n: number, w: number, y0: number, y1: number];

/** Boards about 0.3 m wide in mixed reds with a batten over each joint. */
const BOARDS = /* glsl */ `
  float bx = ps / 0.3, id = floor(bx), fx = fract(bx);
  float one = fract(sin(dot(vec2(id, floor((py - 6.5) / 40.0)), vec2(127.1, 311.7))) * 43758.5453), two = fract(one * 57.31);
  float near = 1.0 - smoothstep(0.02, 0.12, px);
  float grain = 0.5 + 0.5 * sin(fx * 23.0 + one * 40.0 + sin(py * 1.7 + one * 9.0) * 1.2);
  float lay = (0.7 + 0.58 * one) * (0.95 + 0.07 * grain);
  lay = fx < 0.17 ? 1.02 : fx < 0.215 ? 0.5 : lay;
  diffuseColor.rgb *= mix(0.97, lay, near);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.1, 0.97, 0.84), near * two);
`;

function wall(k: HallKit, g: Ground, a: UV, b: UV, wins: Win[], belt: number, o: { roof?: Wing[]; y0?: number; door?: number; base?: boolean; ends?: boolean } = {}): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), w: WallRef = { p0: a, dir: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] }, gs = (s: number): number => g(...along(w, s, 0.5));
  const c = crown(o.roof ?? ROOFS, a, b, 0.16), f = new Face(k, w, len, [{ y0: o.y0 ?? Math.min(gs(0), gs(len)) - 0.5, y1: c.top, color: WOOD, mat: 'stucco' }], { frame: TRIM, depth: 0.08, blinds: 0.3, blindColor: 0xcfccc2, ground: (s) => Math.max(o.y0 ?? -9, gs(s)) });
  for (const [s, n, x, y0, y1] of wins) f.group(s, n, x, 0.12, y0, y1, { panes: [n > 1 && x < 0.8 ? 2 : 3, y1 - y0 > 1.5 ? 6 : 4], t: 0.12, trim: TRIM, sill: TRIM, out: 0.05 });
  if (o.door !== undefined) { const s = o.door, y = gs(s); f.open({ s0: s - 0.52, s1: s + 0.52, y0: y + 0.05, y1: y + 2.2, fill: 'door', doorColor: TRIM }); f.then(() => { if (k.detail < 2) for (const [p, q, r, t] of [[-0.64, -0.52, 0, 2.2], [0.52, 0.64, 0, 2.2], [-0.64, 0.64, 2.2, 2.32]]) k.panel('stone', w, s + p, s + q, y + r, y + t, 0.05, TRIM); }); }
  f.then(() => {
    if (k.detail === 2) return;
    if (belt) k.wbox('stone', w, -0.03, len + 0.03, belt - 0.2, belt, 0, 0.04, BELT, 'k');
    if (o.ends !== false) for (const s of [0, len - 0.13]) k.wbox('stone', w, s, s + 0.13, Math.max(o.y0 ?? -9, gs(s) - 0.2), c.top - 0.05, 0, 0.035, BELT, 'kb');
    if (o.base !== false) { const n = Math.ceil(len / 2.6); for (let i = 0; i < n; i++) { const p = (i * len) / n, q = ((i + 1) * len) / n; if (o.door !== undefined && p < o.door + 0.6 && q > o.door - 0.6) continue; k.wbox('stone', w, p, q, gs((p + q) / 2) - 0.6, Math.max(gs(p), gs(q)) + 0.32, 0, 0.05, CONC, 'kb'); } }
  });
  f.done(); crownWall(k, w, c, WOOD, undefined, 'stucco');
}

function walls(k: HallKit, g: Ground): void {
  const W = 6.32, M = 6.72, up: [number, number] = [6.95, 8.5], lo: [number, number] = [3.85, 5.4], wu: [number, number] = [6.45, 8.0], wl: [number, number] = [3.1, 4.5];
  // west block
  wall(k, g, [-12.5, -9.6], [-20.4, -9.6], [[4.1, 4, 1.0, ...wu], [4.1, 4, 1.0, ...wl]], W);
  wall(k, g, [-20.4, -9.6], [-20.4, 4.6], [[1.9, 1, 0.95, ...wu], [1.9, 1, 0.95, ...wl], [6.4, 2, 0.95, ...wu], [7.4, 2, 0.95, ...wl], [11.4, 4, 0.75, ...wu], [11.4, 4, 0.75, ...wl]], W, { door: 4.4 });
  wall(k, g, [-20.4, 4.6], [-12.5, 4.6], [[2.3, 3, 0.62, ...wu], [5.9, 4, 0.62, ...wu], [2.3, 2, 0.75, ...wl], [5.8, 4, 0.75, ...wl]], W);
  wall(k, g, [-12.5, 4.6], [-12.5, -2], [[3.2, 2, 0.95, ...wu], [3.2, 2, 0.95, ...wl]], W);
  wall(k, g, [-12.5, -2], [-12.5, -9.6], [[1.6, 1, 0.95, 6.75, 8], [5.2, 2, 0.75, 6.75, 8]], 0, { y0: 5.2, base: false, ends: false });
  // one-storey wing
  wall(k, g, [-1.7, -9.6], [-12.5, -9.6], [[3.35, 5, 1.0, 2.95, 4.75], [9.3, 2, 1.0, 3.1, 4.45]], 0, { roof: LOW });
  wall(k, g, [-12.5, -2], [-1.7, -2], [[2.2, 3, 0.75, 2.9, 4.4], [5.4, 3, 0.75, 2.9, 4.4], [8.6, 3, 0.75, 2.9, 4.4]], 0, { roof: LOW });
  wall(k, g, [-1.7, -8.7], [-1.7, -9.6], [], 0, { roof: LOW });
  // east block
  wall(k, g, [8.4, -8.7], [-1.7, -8.7], [[1.9, 2, 0.6, ...up], [8.2, 2, 0.6, ...up], [2.6, 3, 0.75, ...lo], [7.1, 3, 0.75, ...lo]], M);
  wall(k, g, [8.4, -5], [8.4, -8.7], [[1.75, 4, 0.58, 7.05, 8.4]], M);
  wall(k, g, [10.4, -5], [8.4, -5], [], M);
  wall(k, g, [10.4, -2.2], [10.4, -5], [[1.45, 2, 0.6, 7.2, 8.25]], M);
  wall(k, g, [18.2, 9.7], [18.2, 2.1], [[2.2, 2, 0.62, ...up], [4.05, 2, 0.62, ...up], [5.9, 2, 0.62, ...up], [2.3, 1, 1.1, ...lo], [4.05, 1, 1.1, ...lo], [5.75, 1, 1.1, ...lo]], M);
  wall(k, g, [18.2, 2.1], [10.4, 2.1], [[1.6, 2, 0.6, ...up], [5.4, 2, 0.6, ...up]], M, { base: false });
  wall(k, g, [-1.7, 9.7], [18.2, 9.7], [0, 1, 2, 3, 4, 5].flatMap((i): Win[] => [[1.8 + i * 3.25, 2, 0.62, ...up], [1.8 + i * 3.25, 1, 1.1, ...lo]]), M);
  wall(k, g, [-1.7, -8.7], [-1.7, -2], [[2.2, 2, 0.62, ...up], [5, 2, 0.62, ...up]], M, { y0: 5, base: false, ends: false });
  wall(k, g, [-1.7, -2], [-1.7, 9.7], [2, 5.6, 9.4].flatMap((s): Win[] => [[s, 2, 0.62, ...up], [s, 3, 0.75, ...lo]]), M);
  entrance(k, g);
}

/** Pale bay with the door and its panes, the coloured panels round the corner, the thin canopy over them. */
function entrance(k: HallKit, g: Ground): void {
  const w: WallRef = { p0: [10.4, 2.1], dir: [0, -1] }, len = 4.3, y = g(11, 0), c = crown(ROOFS, [10.4, 2.1], [10.4, -2.2], 0.16), f = new Face(k, w, len, [{ y0: y - 0.5, y1: c.top, color: PALE }], { frame: BAR, depth: 0.14 });
  f.open({ s0: 0.5, s1: 3.4, y0: 6.95, y1: 8.25, panes: [3, 1], lit: true }); f.open({ s0: 0.55, s1: 1.75, y0: y + 0.08, y1: y + 2.4, panes: [1, 1], lit: true }); f.open({ s0: 2.3, s1: 3.4, y0: y + 0.04, y1: y + 2.4, panes: [1, 1], lit: true });
  f.then(() => { if (k.detail === 2) return; for (const h of [y + 2.5, 6.8]) k.panel('stone', w, 0, len, h, h + 0.025, 0.006, 0x8f8d85); if (k.detail) return; for (const [s, a, b] of [[1.45, y + 2.5, 6.8], [2.9, y + 2.5, 6.8], [2.02, y, y + 2.5], [3.85, y, y + 2.5], [3.85, 6.8, c.top]]) k.panel('stone', w, s, s + 0.025, a, b, 0.006, 0x8f8d85); lettering(k, w, 1.15, y + 1.55, 'DSP', 0.2, 0xf1f1ec, -0.1, 0.2); k.wbox('metal', w, 2.42, 2.46, y + 0.9, y + 1.5, -0.1, 0, 0xc8c8c4, 'k'); });
  k.alwaysLit = 'mixed'; f.done(); k.alwaysLit = false; crownWall(k, w, c, PALE);
  const n: WallRef = { p0: [18.2, 2.1], dir: [-1, 0] }, cols = k.detail === 2 ? 4 : 13, h = [5.35, 4.6, 3.95, 3.1], d = 7.8 / cols;
  for (let r = 0; r < 3; r++) for (let i = 0; i < cols; i++) { const s = i * d, m = s + d / 2, open = r === 0 && (Math.abs(m - 1.6) < 0.7 || Math.abs(m - 5.4) < 0.7); if (!open || k.detail === 2) k.wbox('stone', n, s + 0.012, s + d - 0.012, h[r + 1] + 0.012, h[r] - 0.012, 0.01, 0.07, PANELS[Math.floor(hash(i, r, 3.7) * PANELS.length)], 'kb'); }
  if (k.detail < 2) { for (const s of [1.6, 5.4]) { k.alwaysLit = 'mixed'; k.panel('glass', n, s - 0.9, s + 0.9, 4.62, 5.33, 0.02, 0xffffff); k.alwaysLit = false; k.panel('stone', n, s - 0.02, s + 0.02, 4.62, 5.33, 0.03, BAR); } k.wbox('metal', n, 0.8, 7.8, 5.72, 5.8, 0.45, 0.55, BAR, ''); for (const s of [1, 3.2, 5.4, 7.6]) k.wbox('metal', n, s, s + 0.05, 5.74, 5.79, 0, 0.45, BAR, 'k'); }
  if (k.detail < 2) { const e: WallRef = { p0: [8.4, -5], dir: [0, -1] }; k.wbox('metal', e, 0.15, 1.05, g(9, -5.6), g(9, -5.6) + 1.85, 0.05, 0.12, 0x4d3d33, 'kb'); k.box('metal', 11.25, 11.45, g(11.3, -2.5), g(11.3, -2.5) + 2.1, -2.75, -2.25, 0x33518a, 'b'); }
}

/** New paving in front of the door, the bed beside it, the bench. */
function plaza(k: HallKit, g: Ground): void {
  if (k.detail === 2) return; const p = k.detail ? 2.6 : 1.3;
  const slab = (u0: number, u1: number, v0: number, v1: number): void => { const n = Math.ceil((u1 - u0) / p), m = Math.ceil((v1 - v0) / p), q = (u: number, v: number): [number, number, number] => [u, g(u, v) + 0.045, v]; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = u0 + ((u1 - u0) * i) / n, b = u0 + ((u1 - u0) * (i + 1)) / n, c = v0 + ((v1 - v0) * j) / m, d = v0 + ((v1 - v0) * (j + 1)) / m; k.upPoly('stone', [q(a, c), q(b, c), q(b, d), q(a, d)], (i + j) % 2 ? 0xa09f99 : 0xa6a59e); } };
  slab(10.4, 18.2, -5, 2.05); slab(14.6, 18.2, -11.5, -5);
  const t = k.detail ? 2 : 1; for (let i = 0; i < 24; i += t) { const u = 9.3 + hash(i, 1, 2) * 4.7, v = -5.6 - hash(i, 4, 7) * 5.4; tuft(k, u, g(u, v), v, 0.32 + 0.14 * hash(i, 8, 1), i % 3 ? 0x7f937c : 0x8b9a6c, k.detail ? 2 : 4); } for (const v of [-5.9, -6.8, -7.7, -8.6]) k.bush(9.1, v, g(9.1, v) + 0.7, 0.42, 0x4f6b3c, 1.7, k.detail ? 2 : 1);
  const y = g(15.4, -8.4); k.box('metal', 15.1, 15.55, y + 0.4, y + 0.46, -9.5, -7.3, BAR, ''); k.box('metal', 15.0, 15.06, y + 0.46, y + 0.86, -9.5, -7.3, 0xc9a136, ''); for (const v of [-9.5, -7.36]) k.box('metal', 15, 15.55, y, y + 0.42, v, v + 0.06, 0xc9a136, 'b');
}

const hall: Landmark = {
  id: 'creekside-center',
  name: 'Creekside Center',
  replaces: ['w24025425'],
  clearTrees: [{ x: F.x(13.6, -7.4), z: F.z(13.6, -7.4), r: 5 }],
  views: [{ name: 'Creekside Center, the entrance', pos: at(33, 5.4, -8), target: at(11, 6, -0.5) }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE, roof = { color: ROOF, lay: 'shingle' as const, pitch: 0.55, fascia: 0.2, fasciaColor: FASCIA, soffitColor: FASCIA };
    const lod = buildLevels('creekside-center', F, 24, patterned(ctx, F, 'creekside boards', BOARDS), (k) => { walls(k, g); layRoof(k, ROOFS, envelope(ROOFS), roof); layRoof(k, LOW, envelope(LOW), roof); k.box('stucco', 3.5, 6.4, 9.6, 11.2, -6.3, -3.7, WOOD, 'b'); plaza(k, g); }, 45, 140);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F); roofSolids(s, walk, ROOFS, envelope(ROOFS), 8, 0.6); roofSolids(s, walk, LOW, envelope(LOW), 4.9, 0.4); s.walk(walk, 'creekside-roof');
    s.box(-20.4, -12.5, -9.6, 4.6, -0.6, 8.3); s.box(-12.5, -1.7, -9.6, -2, 0, 5); s.box(-1.7, 8.4, -8.7, 9.7, 0.6, 8.8); s.box(8.4, 10.4, -5, 9.7, 1, 8.6); s.box(10.4, 18.2, 2.1, 9.7, 1, 8.9); s.box(3.5, 6.4, -6.3, -3.7, 9.6, 11.2); s.box(15, 15.55, -9.5, -7.3, 2.5, g(15.4, -8.4) + 0.46);
    ctx.addLamp(F.x(10.7, -2.95), BASE + 6, F.z(10.7, -2.95), { intensity: 0.8 });
    return lod as THREE.Object3D;
  },
};

export default hall;
