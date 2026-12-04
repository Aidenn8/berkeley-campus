/**
 * Tan Hall (Tan Kah Kee Hall, chemistry): seven storeys of pale precast panels under deep tiled eaves carried by pairs of curved
 * brackets, smooth blocks in the notched corners, and a porch of three bays with grooved walls on the north side.
 *
 * Sources, all looked at:
 * - Openverse (Flickr) pictures: the whole north side with the north-west corner, the south-west corner, an inner corner from below.
 * - Campus access page (dac.berkeley.edu): the porch with its letters, doors and grooves.
 * - Eaves 26.2, roof slope 0.75, shoulders 32.2, ridge 34.6, roof boxes 36.0, east deck 29.6: USGS lidar 2021; NAIP aerial.
 * The floors below the belt on the west, south and east sides have no photograph: one row of windows is drawn there.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type UV, type V3, type WallRef } from '../halls/kit';
import { shrubs } from '../campus/parts';
import { edges, plant } from '../north/flat';
import { Face, envelope, flat, layRoof, pE, pN, pS, pW, rect, roofSolids, tint, type Wing } from '../north/parts';
import { guard } from '../newer/parts';

const BASE = 104.34;
const F = new Frame(120.0879, -117.775, (-16.241 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const WALL = 0xc6bfb1, BLOCK = 0xbeb5a6, LOW = 0xb7b0a2, SASH = 0x5f6f6c, GREEN = 0x3e4f48, TILE = 0xa5674f, PALE = 0xd2d1ca, SOFFIT = 0xb6b0a2;
const EAVE = 26.2, SOF = 25.75, BELT = 7.8, SL = 0.75, ROWS: [number, number][] = [9.55, 13.05, 16.55, 20.05, 23.55].map((y) => [y - 1.0, y + 1.0]), P0 = 2.3, PORCH = 3.4;
// roof edges (OSM traces them) and walls 1.7 m inside
const A0 = -14.6, A1 = 14.7, B0 = -11.3, B1 = 11.3, AN = -16.9, AS = 17.9, BN = -21.3, BS = 22.4, O = 1.7;
const roofRing: UV[] = [[A0, AS], [B0, AS], [B0, BS], [B1, BS], [B1, AS], [A1, AS], [A1, AN], [B1, AN], [B1, BN], [B0, BN], [B0, AN], [A0, AN]];
const WR: UV[] = [[A0 + O, AS - O], [B0 + O, AS - O], [B0 + O, BS - O], [B1 - O, BS - O], [B1 - O, AS - O], [A1 - O, AS - O], [A1 - O, AN + O], [B1 - O, AN + O], [B1 - O, BN + O], [B0 + O, BN + O], [B0 + O, AN + O], [A0 + O, AN + O]];
const WINGS: Wing[] = [
  { poly: rect(B0, B1, BN, BS), planes: [pN(BN, EAVE, SL), pS(BS, EAVE, SL), pW(B0, EAVE, SL), pE(B1, EAVE, SL), flat(34.6)] },
  { poly: rect(A0, 5, AN, AS), planes: [pN(AN, EAVE, SL), pS(AS, EAVE, SL), pW(A0, EAVE, SL), flat(32.2)] },
  { poly: rect(5, A1, AN, 1), planes: [pN(AN, EAVE, SL), pE(A1, EAVE, SL), flat(32.2)] },
];

/** A pair of curved boards under the eaves at s. */
function bracket(k: HallKit, w: WallRef, s: number): void {
  if (k.detail === 2) return;
  const curve: [number, number][] = [[0, 24.05], [0.28, 24.2], [0.42, 24.75], [0.72, 25.2], [1.3, 25.42]], p = (x: number, y: number, o: number): V3 => [w.p0[0] + w.dir[0] * x - w.dir[1] * o, y, w.p0[1] + w.dir[1] * x + w.dir[0] * o];
  if (k.detail === 1) { k.wbox('stone', w, s - 0.45, s + 0.45, 24.8, SOF, 0, 0.9, WALL, 'kt'); return; }
  for (const q of [-0.32, 0.32]) {
    const a = s + q - 0.14, b = s + q + 0.14;
    for (let i = 0; i + 1 < curve.length; i++) {
      const [o0, y0] = curve[i], [o1, y1] = curve[i + 1];
      k.quad('stone', p(a, y0, o0), p(b, y0, o0), p(b, y1, o1), p(a, y1, o1), WALL, 0.86);
      k.quad('stone', p(b, y0, o0), p(b, SOF, o0), p(b, SOF, o1), p(b, y1, o1), WALL, 0.95); k.quad('stone', p(a, y0, o0), p(a, y1, o1), p(a, SOF, o1), p(a, SOF, o0), WALL, 0.95);
    }
    k.quad('stone', p(a, 25.42, 1.3), p(b, 25.42, 1.3), p(b, SOF, 1.3), p(a, SOF, 1.3), WALL);
  }
  for (let i = 0; i < 3; i++) k.wbox('stone', w, s - 0.62, s + 0.62, 23.72 - i * 0.22, 23.86 - i * 0.22, 0, 0.16, WALL, 'k');
}

function side(k: HallKit, w: WallRef, len: number, n: number, every: number, g: (s: number) => number, north: boolean): void {
  const f = new Face(k, w, len, [{ y0: north ? 6.2 : -0.6, y1: BELT, color: north ? WALL : LOW, joints: north ? undefined : { pitch: 0.62, w: 0.06 } }, { y0: BELT, y1: SOF, color: WALL }], { frame: SASH, depth: 0.42, blinds: 0.3, ground: g });
  const m = len > 24 ? 0.5 : 1.0, p = (len - 2 * m) / n, c = Array.from({ length: n }, (_, i) => m + (i + 0.5) * p);
  for (const [y0, y1] of north ? ROWS : [...ROWS, [4.4, 6.2] as [number, number]]) for (const s of c) f.open({ s0: s - 1.06, s1: s + 1.06, y0, y1, panes: [2, 2], depth: y0 < BELT ? 0.3 : 0.42 });
  f.then(() => {
    if (k.detail === 2) return;
    for (const [y0, y1] of ROWS) { // sills, and slatted shades away from the north
      if (y0 > 11) { k.wbox('stone', w, m, len - m, y0 - 0.62, y0 - 0.5, 0, 0.12, WALL, 'k'); if (k.detail === 0) k.panel('stone', w, 0, len, y0 - 0.74, y0 - 0.7, 0.01, tint(WALL, 0.6)); }
      for (const s of c) { k.wbox('stone', w, s - 1.12, s + 1.12, y0 - 0.09, y0, -0.3, 0.06, WALL, 'k'); if (!north) for (let i = 0; i < (k.detail ? 1 : 4); i++) k.wbox('stone', w, s - 1.0, s + 1.0, y1 - 0.2 - i * 0.16, y1 - 0.15 - i * 0.16, -0.35 + i * 0.1, -0.22 + i * 0.1, 0x3b403e, 'k'); }
      if (k.detail === 0) for (let i = 1; i < n; i++) k.panel('stone', w, m + i * p - 0.016, m + i * p + 0.016, y0 - 0.5, y1 + 0.1, 0.01, tint(WALL, 0.72));
    }
    k.wbox('stone', w, 0, len, BELT, BELT + 0.28, 0, 0.17, WALL, 'k');
  });
  f.done();
  for (let i = 0; i <= n; i += every) bracket(k, w, Math.min(len - 0.6, Math.max(0.6, m + i * p)));
}

function porch(k: HallKit): void {
  const v0 = BN + O, v1 = v0 + PORCH, x0 = B0 + O, x1 = B1 - O, len = x1 - x0, w: WallRef = { p0: [x1, v0], dir: DIR.N }, bay = len / 3, top = 6.2, b: WallRef = { p0: [x1, v1], dir: DIR.N };
  for (let i = 0; i <= 3; i++) { const s = Math.min(len - 1.5, Math.max(0, i * bay - 0.75)); k.wbox('stone', w, s, s + 1.5, 1.6, top, -1.2, 0, WALL, 'bt'); }
  k.hpoly('stone', rect(x0, x1, v0, v1), [], top, tint(SOFFIT, 0.9), true); k.hpoly('paving', rect(x0, x1, v0 - 0.4, v1), [], P0 + 0.03, 0x84564a);
  const f = new Face(k, b, len, [{ y0: 1.8, y1: top, color: LOW, joints: { pitch: 0.62, w: 0.07, dark: 0.6 } }], { depth: 0.6 });
  f.open({ s0: bay * 1.5 - 0.95, s1: bay * 1.5 + 0.95, y0: P0 + 0.03, y1: P0 + 2.5, fill: 'door', doorColor: 0xa49a91, depth: 0.7 }); f.open({ s0: bay * 2.5 - 0.6, s1: bay * 2.5 + 0.6, y0: P0 + 0.03, y1: P0 + 2.35, fill: 'door', doorColor: 0x958b82, depth: 0.7 });
  f.then(() => {
    if (k.detail) return;
    for (const q of [-0.48, 0.48]) for (let i = 0; i < 4; i++) k.wbox('glassDark', b, bay * 1.5 + q - 0.26, bay * 1.5 + q + 0.26, P0 + 0.3 + i * 0.52, P0 + 0.72 + i * 0.52, -0.69, -0.66, 0x30383b, 'k');
    for (const [s, h] of [[bay * 1.5, 1.25], [bay * 2.5, 0.95]]) { k.wbox('stone', b, s - h, s + h, P0 + 2.55, P0 + 2.95, 0, 0.1, WALL, 'k'); k.wbox('stone', b, s - h * 0.7, s + h * 0.7, P0 + 2.95, P0 + 3.12, 0, 0.1, WALL, 'k'); }
  }); f.done();
  for (const [u, d] of [[x0, DIR.E], [x1, DIR.W]] as [number, UV][]) k.wall({ p0: [u, d === DIR.E ? v1 : v0], dir: d }, PORCH, 1.8, top, [], { color: LOW, depth: 0.1 });
  lettering(k, w, bay * 1.5, 6.55, 'TAN KAH KEE HALL', 0.5, 0x7f9299, 0.1, 0.2);
  if (k.detail < 2) { // planter and the hand rails of the steps from the road
    k.box('stone', -9.4, -1.2, 1.9, 3.0, -26.6, -24.8, LOW, 'b'); shrubs(k, [-8.9, -25.7], [-1.7, -25.7], 2.9, 3.6, 0.65, 0x5f7f3c);
    for (const u of [1.6, 5, 8.6]) guard(k, [[u, 3.2, -28], [u, 2.35, -24.6], [u, 2.35, -23.9]], 0x8d9a98, 0.95, 1, 1.8);
  }
}

function make(k: HallKit, g: (u: number, v: number) => number): void {
  const E = edges(WR), count: Record<number, [number, number]> = { 2: [6, 2], 5: [10, 2], 8: [6, 2], 11: [10, 2] };
  for (const e of E) {
    const gs = (s: number): number => g(e.w.p0[0] + e.w.dir[0] * s, e.w.p0[1] + e.w.dir[1] * s), c = count[e.i];
    if (c) { side(k, e.w, e.len, c[0], c[1], gs, e.i === 8); continue; }
    k.wall(e.w, e.len, -0.6, SOF, [], { color: WALL, depth: 0.1 }); if (k.detail === 0) for (const [y0] of ROWS) k.panel('stone', e.w, 0, e.len, y0 - 0.74, y0 - 0.68, 0.01, tint(WALL, 0.62));
  }
  porch(k);
  for (const [a, b] of [[A0 + O + 0.55, B0 + O + 0.1], [B1 - O - 0.1, A1 - O - 0.55]]) for (const [c, d] of [[BN + O + 1.1, AN + O + 0.1], [AS - O - 0.1, BS - O - 1.1]]) { // smooth blocks in the notches
    k.box('stone', a, b, -0.6, 20.9, c, d, BLOCK, 'b'); if (k.detail === 0) for (const { w, len } of edges([[a, d], [b, d], [b, c], [a, c]])) for (const y of [5, BELT, 10.8, 14.4, 18]) k.panel('stone', w, 0, len, y, y + 0.05, 0.01, tint(BLOCK, 0.62));
  }
  if (k.detail < 2) k.hpoly('stone', roofRing, [[...WR].reverse()], SOF, SOFFIT, true);
  layRoof(k, WINGS, envelope(WINGS).map((f) => (f.plane.a === 0 && f.plane.b === 0 ? { ...f, color: f.plane.c > 33 ? TILE : PALE } : f)), { color: TILE, lay: 'seam', pitch: 0.42, fascia: 0.5, fasciaColor: GREEN, soffitColor: SOFFIT, mat: 'tile' });
  k.box('stone', 5, A1 - O, SOF, 29.6, 1, AS - 0.3, PALE, 'b'); plant(k, 4.6, 11.2, 9.6, 18, 29.6, 33.4, PALE, 0.6); for (const [a, b] of [[-3.5, -0.7], [1.9, 4.5]]) plant(k, -3.7, 4.4, a, b, 31, 36, PALE, 0);
  if (k.detail < 2) k.upPoly('stone', [[-12.2, EAVE + 1.86, -6], [-12.2, EAVE + 1.86, 6.3], [-10.9, EAVE + 2.84, 6.3], [-10.9, EAVE + 2.84, -6]], 0x4b4a48);
}

const hall: Landmark = {
  id: 'tan-hall',
  name: 'Tan Hall',
  replaces: ['w24024503'],
  views: [{ name: 'Tan Hall from the north', pos: at(-4, 5, -44), target: at(0, 12, -20) }],
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number): number => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('tan-hall', F, 36, hallMaterials(ctx), (k) => make(k, g), 60, 190);
    const s = new Solids(ctx, new HallKit(F)), v0 = BN + O, x0 = B0 + O, x1 = B1 - O, bay = (x1 - x0) / 3;
    s.prism(rect(A0 + O, A1 - O, AN + O, AS - O), -1, SOF); s.prism(rect(x0, x1, v0 + PORCH, BS - O), -1, SOF); s.prism(rect(x0, x1, v0, v0 + PORCH + 0.1), 6.2, SOF);
    for (let i = 0; i <= 3; i++) { const a = Math.min(x1 - x0 - 1.5, Math.max(0, i * bay - 0.75)); s.box(x1 - a - 1.5, x1 - a, v0, v0 + 1.2, 1, 6.2); }
    for (const [a, b] of [[A0 + O + 0.55, x0], [x1, A1 - O - 0.55]]) for (const [c, d] of [[v0 + 1.1, AN + O], [AS - O, BS - O - 1.1]]) s.box(a, b, c, d, -1, 20.9);
    const walk = new HallKit(F); roofSolids(s, walk, WINGS, envelope(WINGS), 25, 1.5); s.box(5, A1 - O, 1, AS - O, 25, 29.6); s.box(-3.7, 4.4, -3.5, 4.5, 30, 36); s.box(4.6, 11.2, 9.6, 18, 29, 33.4); s.walk(walk, 'tan-roof'); s.box(-9.4, -1.2, -26.6, -24.8, 1.5, 3.1);
    ctx.addLamp(F.x(0, v0 + 1.8), BASE + 5.9, F.z(0, v0 + 1.8), { intensity: 0.8 });
    return lod as THREE.Object3D;
  },
};

export default hall;
