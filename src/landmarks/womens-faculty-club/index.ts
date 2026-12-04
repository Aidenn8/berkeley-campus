/**
 * Women's Faculty Club: three shingled storeys over a white basement, cream windows, a low hipped roof and, in the middle of the
 * garden front, a white porch on paired columns with a balustrade, red brick steps and a green door.
 *
 * Sources, all looked at:
 * - Wikimedia Commons and Openverse (Flickr) pictures: the garden front (three), its west corner, the roof with its chimney from the south-west.
 * - Eaves 11.7, ridges 14.5 and 14.7, porch 6.2 and 7.0: USGS lidar 2021 (the roof lies about two metres west of the OSM outline).
 * The other sides have no photograph: they repeat the front's windows.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { SHINGLES, shrubs } from '../campus/parts';
import { Frame, HallKit, Solids, buildLevels, type UV } from '../halls/kit';
import { edges } from '../north/flat';
import { Face, envelope, flat, flight, layRoof, pE, pN, pS, pW, rect, roofSolids, type Wing } from '../north/parts';
import { patterned } from '../north/pattern';

const BASE = 99.78;
const F = new Frame(256.6801, -3.365, (-0.542 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const SHINGLE = 0x6b4536, WHITE = 0xd9d6cb, CREAM = 0xd8cdae, ROOF = 0x8b7a6d, BRICK = 0x8f5a4a, GREEN = 0x2d4a3d;
const EAVE = 11.65, PC = -1.5, PF = 1.75, BW = 2.75, O = 0.7;
const WINGS: Wing[] = [
  { poly: rect(-19.3, 14, 0.2, 11.2), planes: [pN(0.2, EAVE, 0.52), pS(11.2, EAVE, 0.52), pW(-19.3, EAVE, 0.52), pE(14, EAVE, 0.52)] },
  { poly: rect(-4.4, 7.7, -9.7, 5), planes: [pN(-9.7, EAVE, 0.52), pW(-4.4, EAVE, 0.52), pE(7.7, EAVE, 0.52), flat(14.7)] },
];
const RING: UV[] = [[-19.3 + O, 11.2 - O], [14 - O, 11.2 - O], [14 - O, 0.2 + O], [7.7 - O, 0.2 + O], [7.7 - O, -9.7 + O], [-4.4 + O, -9.7 + O], [-4.4 + O, 0.2 + O], [-19.3 + O, 0.2 + O]];
type Ground = (u: number, v: number) => number;

function walls(k: HallKit, g: Ground): void {
  edges(RING).forEach(({ w, len, i }) => {
    const gs = (s: number): number => g(w.p0[0] + w.dir[0] * s - w.dir[1] * 0.4, w.p0[1] + w.dir[1] * s + w.dir[0] * 0.4), front = i === 0, mid = front ? PC + 19.3 - O : len / 2;
    const f = new Face(k, w, len, [{ y0: -0.6, y1: BW, color: WHITE }, { y0: BW, y1: EAVE, color: SHINGLE, mat: 'stucco' }], { frame: CREAM, depth: 0.1, blinds: 0.35, blindColor: 0xc9c3ad, ground: gs });
    const n = Math.max(1, Math.floor(len / 3.9)), c = front ? [-14.7, -11, -7.3, -3.6, 3.6, 7.3, 11].map((d) => mid + d) : Array.from({ length: n }, (_, j) => ((j + 0.5) * len) / n);
    const frame = (s: number, a: number, y0: number, y1: number): void => f.then(() => { if (k.detail === 2) return; for (const [p, q, b, t] of [[-a - 0.12, a + 0.12, y1, y1 + 0.14], [-a - 0.16, a + 0.16, y0 - 0.12, y0], [-a - 0.12, -a, y0, y1], [a, a + 0.12, y0, y1], [-0.06, 0.06, y0, y1]]) if (t - b > 1 || k.detail === 0) k.wbox('stone', w, s + p, s + q, b, t, -0.04, 0.05, CREAM, 'k'); });
    for (const s of c) { if (s < 1.2 || s > len - 1.2) continue; for (const [y0, y1] of [[9.75, 11.0], [7.1, 8.5], [3.8, 6.0]]) if (f.open({ s0: s - 0.9, s1: s + 0.9, y0, y1, panes: [4, y1 - y0 > 2 ? 4 : 2] })) frame(s, 0.9, y0, y1); f.open({ s0: s - 0.8, s1: s + 0.8, y0: 1.65, y1: 2.4, panes: [4, 1] }); }
    if (front) { f.open({ s0: mid - 0.6, s1: mid + 0.6, y0: 8.2, y1: 10.3, panes: [3, 4], lit: true }); frame(mid, 0.6, 8.2, 10.3); f.open({ s0: mid - 0.5, s1: mid + 0.5, y0: PF, y1: PF + 2.15, fill: 'door', doorColor: GREEN }); }
    f.then(() => { if (k.detail < 2) for (const [a, b] of front ? [[-0.04, mid - 1.95], [mid + 1.95, len + 0.04]] : [[-0.04, len + 0.04]]) k.wbox('stone', w, a, b, BW - 0.1, BW + 0.12, 0, 0.07, 0x7a4a3c, 'k'); if (front) { k.wbox('stone', w, mid - 1.9, mid - 0.5, PF, 6.0, 0, 0.05, WHITE, 'k'); k.wbox('stone', w, mid + 0.5, mid + 1.9, PF, 6.0, 0, 0.05, WHITE, 'k'); k.wbox('stone', w, mid - 0.5, mid + 0.5, PF + 2.15, 6.0, 0, 0.05, WHITE, 'k'); if (k.detail === 0) k.wbox('glassDark', w, mid - 0.34, mid + 0.34, PF + 0.75, PF + 2.0, -0.09, -0.06, 0x243431, 'k'); } });
    f.done();
  });
}

function porch(k: HallKit): void {
  const v0 = 11.2 - O, v1 = 12.5, x0 = PC - 1.95, x1 = PC + 1.95, n = k.detail === 2 ? 6 : k.detail ? 8 : 16;
  k.box('stone', x0, x1, 0.4, PF, v0, v1, BRICK, 'b'); flight(k, [[PC - 1.0, v1 + 1.2], [PC + 1.0, v1 + 1.2]], [[PC - 1.0, v1], [PC + 1.0, v1]], 1.0, PF, 4, BRICK);
  for (const q of [-1.65, -1.2, 1.2, 1.65]) { k.column('stone', PC + q, v1 - 0.25, PF, 5.45, 0.17, 0.14, WHITE, n); if (k.detail === 0) { k.box('stone', PC + q - 0.2, PC + q + 0.2, PF, PF + 0.14, v1 - 0.45, v1 - 0.05, WHITE); k.box('stone', PC + q - 0.19, PC + q + 0.19, 5.33, 5.45, v1 - 0.44, v1 - 0.06, WHITE); } }
  k.box('stone', x0, x1, 5.45, 6.0, v0, v1, WHITE); k.box('stone', x0 - 0.18, x1 + 0.18, 6.0, 6.2, v0, v1 + 0.18, WHITE);
  if (k.detail === 2) { k.box('stone', x0, x1, 6.2, 7.0, v1 - 0.16, v1, WHITE); return; }
  const rail = (a: number, b: number, c: number, d: number): void => { k.box('stone', a, b, 6.2, 6.34, c, d, WHITE); k.box('stone', a, b, 6.88, 7.0, c, d, WHITE); }; rail(x0, x1, v1 - 0.16, v1); rail(x0, x0 + 0.16, v0, v1 - 0.16); rail(x1 - 0.16, x1, v0, v1 - 0.16);
  for (const u of [x0, x1 - 0.2]) k.box('stone', u, u + 0.2, 6.2, 7.05, v1 - 0.2, v1, WHITE);
  if (k.detail === 0) { for (let i = 1; i < 18; i++) k.column('stone', x0 + (i * (x1 - x0)) / 18, v1 - 0.08, 6.34, 6.88, 0.05, 0.05, WHITE, 6); for (const u of [x0 + 0.08, x1 - 0.08]) for (let i = 0; i < 6; i++) k.column('stone', u, v0 + 0.2 + i * 0.25, 6.34, 6.88, 0.05, 0.05, WHITE, 6); for (const q of [-1.25, 1.25]) { k.box('stone', PC + q - 0.28, PC + q + 0.28, 0.9, 1.45, v1 + 0.15, v1 + 0.7, WHITE); k.bush(PC + q, v1 + 0.42, 1.7, 0.32, 0x55753b); } }
}

function make(k: HallKit, g: Ground): void {
  walls(k, g); porch(k);
  layRoof(k, WINGS, envelope(WINGS), { color: ROOF, lay: 'shingle', pitch: 0.5, fascia: 0.18, fasciaColor: 0x9a8c79, soffitColor: 0xa59a86 });
  k.box('stone', -14.6, -13.7, EAVE, 15.4, 0.7, 1.5, 0xa5705c); if (k.detail < 2) { k.box('stone', -14.68, -13.62, 15.2, 15.5, 0.62, 1.58, 0xb58a72); k.box('stone', 2.2, 4, 14.6, 14.95, 0.4, 2.2, 0xa9b4b8, 'b'); k.box('stone', 5.4, 6.6, 14.3, 14.9, 0.4, 2, 0xa9b4b8, 'b'); }
  if (k.detail < 2) { shrubs(k, [-17.5, 11.5], [-4.3, 11.5], 0.7, 1.7, 0.75, 0x4f6b38); shrubs(k, [1.4, 11.5], [12.5, 11.5], 0.9, 1.7, 0.7, 0x58773c); for (const u of [-5.0, 2.2]) for (let i = 0; i < 5; i++) k.bush(u + 0.45 * Math.sin(i * 2.4), 10.8, 1.5 + i * 0.5, 0.62 - i * 0.04, i % 2 ? 0x4f6b38 : 0x5f7d42, 1.2); }
}

const hall: Landmark = {
  id: 'womens-faculty-club',
  name: "Women's Faculty Club",
  replaces: ['w24025450'],
  views: [{ name: "Women's Faculty Club, garden front", pos: at(-4, 4.2, 30), target: at(-1.5, 6, 11) }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE, mats = patterned(ctx, F, 'wfc shingles', SHINGLES);
    const lod = buildLevels('womens-faculty-club', F, 24, mats, (k) => make(k, g), 45, 140);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F), v1 = 12.5; roofSolids(s, walk, WINGS, envelope(WINGS), 11, 0.8); s.walk(walk, 'wfc-roof'); s.box(-19.3 + O, 14 - O, 0.2 + O, 11.2 - O, -1, EAVE); s.box(-4.4 + O, 7.7 - O, -9.7 + O, 1, -1, EAVE);
    s.box(PC - 1.95, PC + 1.95, 10.4, v1, 0, PF); s.box(PC - 1.95, PC + 1.95, 10.4, v1, 5.45, 6.2); for (const q of [-1.42, 1.42]) s.box(PC + q - 0.42, PC + q + 0.42, v1 - 0.45, v1 - 0.05, PF, 5.45);
    for (let i = 0; i < 4; i++) s.box(PC - 1, PC + 1, v1 - 0.05, v1 + 1.2 - i * 0.3, 0.3, 1 + ((i + 1) * (PF - 1)) / 4);
    ctx.addLamp(F.x(PC, v1 - 0.9), BASE + 4.5, F.z(PC, v1 - 0.9), { intensity: 0.7 });
    return lod as THREE.Object3D;
  },
};

export default hall;
