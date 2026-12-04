/**
 * Mulford Hall (natural resources): a cream board-marked concrete block on a U plan with tall white windows, a string course under the
 * low top floor and a broad tiled roof; on the east front a doorway with lanterns and a long iron-railed balcony over it.
 *
 * Sources, all looked at:
 * - Campus access page (dac.berkeley.edu): the east front, a side door with its windows.
 * - Openverse (Flickr) picture from the Campanile: the roof with its hips and copper dormers, the south side, the east door.
 * - Eaves 16.7, ridges 21.7, slope 0.6, dormers 20.0: USGS lidar 2021; NAIP aerial for the dormers' places.
 * The court, north and west sides have no photograph and repeat the east front's windows.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { shrubs } from '../campus/parts';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, type UV } from '../halls/kit';
import { edges, rail } from '../north/flat';
import { Face, envelope, flat, layRoof, pE, pN, pS, pW, rect, roofSolids, tint, type Wing } from '../north/parts';

const BASE = 73.78;
const F = new Frame(-586.2871, -63.6936, (-5.029 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const WALL = 0xc9bfa4, TRIM = 0xcfc6ad, SASH = 0xd6d6cf, TILE = 0xa8684f, COPPER = 0x7fa393, IRON = 0xa9a69b;
const Y = 16.7, SL = 0.6, O = 0.85, X0 = -37, X1 = 36.2, XI = 32.9, ROWS: [number, number][] = [[4.9, 7.9], [8.9, 12.2], [13.8, 15.1]];
const WINGS: Wing[] = [
  { poly: rect(X0, 24, -1.3, 16.6), planes: [pN(-1.3, Y, SL), pS(16.6, Y, SL), pW(X0, Y, SL), flat(21.75)] },
  { poly: rect(X0, -19.5, -15.9, 8), planes: [pW(X0, Y, SL), pE(-19.5, Y, SL), pN(-15.9, Y, SL), flat(21.75)] },
  { poly: rect(15.2, XI, -16.6, 16.6), planes: [pW(15.2, Y, SL), pE(XI, Y, SL), pN(-16.6, Y, SL), pS(16.6, Y, SL), flat(21.75)] },
  { poly: rect(20, X1, -12, 12), planes: [pE(X1, Y, SL), pN(-12, Y, SL), pS(12, Y, SL), flat(21.75)] },
];
const RING: UV[] = [[X0 + O, 16.6 - O], [XI - O, 16.6 - O], [XI - O, 12 - O], [X1 - O, 12 - O], [X1 - O, -12 + O], [XI - O, -12 + O], [XI - O, -16.6 + O], [15.2 + O, -16.6 + O], [15.2 + O, -1.3 + O], [-19.5 - O, -1.3 + O], [-19.5 - O, -15.9 + O], [X0 + O, -15.9 + O]];
const DORMERS: UV[] = [[-27, -11.3], [-22.6, -4.6], [-17.5, 3.4], [-6.2, 3.4], [5, 3.4], [16.2, 3.4], [25.2, -11.7], [20.9, -5.7]];
const EAST = 3, DOOR = 2.5;
type Ground = (u: number, v: number) => number;

function walls(k: HallKit, g: Ground): void {
  edges(RING).forEach(({ w, len, i }) => {
    const gs = (s: number): number => g(w.p0[0] + w.dir[0] * s - w.dir[1] * 0.4, w.p0[1] + w.dir[1] * s + w.dir[0] * 0.4), n = Math.max(1, Math.round((len - 0.6) / 3.75)), p = len / n, east = i === EAST;
    const f = new Face(k, w, len, [{ y0: -0.8, y1: Y - 0.25, color: WALL, joints: { pitch: 1.5, dark: 0.9, w: 0.025 } }], { frame: SASH, depth: 0.28, blinds: 0.4, blindColor: 0xbfc0b4, ground: gs });
    for (let j = 0; j < n && len > 2.6; j++) {
      const s = (j + 0.5) * p; ROWS.forEach(([a, b], r) => { if (east && r === 0 && j === 0) return; f.open({ s0: s - 0.93, s1: s + 0.93, y0: a, y1: b, panes: [4, r === 2 ? 2 : 4] }); }); if (gs(s) < 1.6) f.open({ s0: s - 0.93, s1: s + 0.93, y0: 1.9, y1: 3.7, panes: [4, 2] });
      f.then(() => { if (k.detail < 2) for (const [a, b] of ROWS) { if (east && j === 0 && a < 5) continue; k.wbox('stone', w, s - 1.05, s + 1.05, a - 0.14, a, 0, 0.09, TRIM, 'k'); if (k.detail === 0) k.wbox('stone', w, s - 0.07, s + 0.07, a, b, -0.27, -0.16, SASH, 'k'); } });
    }
    if (east) f.open({ s0: DOOR - 1.1, s1: DOOR + 1.1, y0: gs(DOOR) + 0.05, y1: 7.3, panes: [8, 8], lit: true, depth: 0.5 });
    f.then(() => {
      if (k.detail === 2) return;
      k.wbox('stone', w, -0.05, len + 0.05, 13.35, 13.62, 0, 0.14, TRIM, 'k'); k.wbox('stone', w, -0.05, len + 0.05, 4.35, 4.55, 0, 0.12, TRIM, 'k');
      if (k.detail === 0) k.wbox('stone', w, -0.05, len + 0.05, 15.75, 15.9, 0, 0.1, TRIM, 'k');
      if (!east) return;
      const y = gs(DOOR); for (const q of [-1.65, 1.1]) k.wbox('stone', w, DOOR + q, DOOR + q + 0.55, y, 7.3, 0, 0.32, TRIM, 'k'); k.wbox('stone', w, DOOR - 1.75, DOOR + 1.75, 7.3, 7.75, 0, 0.36, TRIM, 'k');
      k.wbox('stone', w, DOOR - 0.96, DOOR + 0.96, y + 0.04, y + 2.3, -0.49, -0.42, 0xc9c8c0, 'k'); for (const q of [-0.5, 0.5]) k.wbox('glassDark', w, DOOR + q - 0.32, DOOR + q + 0.32, y + 1.0, y + 2.1, -0.42, -0.4, 0x2b3438, 'k'); k.wbox('stone', w, DOOR - 0.02, DOOR + 0.02, y, y + 2.3, -0.42, -0.38, 0x77766f, 'k');
      k.wbox('stone', w, 0.7, len - 0.7, 8.35, 8.65, 0, 0.95, TRIM, 'k'); rail(k, w, 0.7, len - 0.7, 8.65, 1.0, 0.86, IRON, 3);
      if (k.detail === 0) { for (let s = 0.9; s < len - 0.8; s += 0.16) k.wbox('metal', w, s - 0.01, s + 0.01, 8.65, 9.6, 0.85, 0.87, IRON, 'kbt'); for (let s = 1.2; s < len - 0.8; s += 0.95) k.wbox('stone', w, s, s + 0.22, 8.1, 8.35, 0, 0.7, TRIM, 'kt'); }
      for (const q of [-1.95, 1.95]) { k.wbox('metal', w, DOOR + q - 0.17, DOOR + q + 0.17, 5.5, 6.25, 0.12, 0.46, 0x9c9a90, 'k'); k.alwaysLit = true; k.wbox('glass', w, DOOR + q - 0.12, DOOR + q + 0.12, 5.6, 6.12, 0.46, 0.48, 0xffffff, 'k'); k.alwaysLit = false; }
    });
    f.done();
  });
}

function make(k: HallKit, g: Ground): void {
  walls(k, g); if (k.detail < 2) { const roofRing: UV[] = [[X0, 16.6], [XI, 16.6], [XI, 12], [X1, 12], [X1, -12], [XI, -12], [XI, -16.6], [15.2, -16.6], [15.2, -1.3], [-19.5, -1.3], [-19.5, -15.9], [X0, -15.9]]; k.hpoly('stone', roofRing, [[...RING].reverse()], Y - 0.3, tint(TRIM, 0.9), true); }
  layRoof(k, WINGS, envelope(WINGS).map((f) => (f.plane.a === 0 && f.plane.b === 0 ? { ...f, color: 0xc7c7c0 } : f)), { color: TILE, lay: 'seam', pitch: 0.42, fascia: 0.34, fasciaColor: TRIM, soffitColor: TRIM, mat: 'tile' });
  for (const [u, v] of DORMERS) { const alongV = u === -22.6 || u === 20.9, a = alongV ? 1.4 : 1.9, b = alongV ? 1.9 : 1.4; k.box('stone', u - a, u + a, 18, 20, v - b, v + b, COPPER, 'b'); if (k.detail === 0) k.box('stone', u - a + 0.2, u + a - 0.2, 18.7, 19.7, v - b - 0.02, v + b + 0.02, 0x39433f, 'bt'); }
  k.box('stone', 25.1, 28.9, 21, 22.3, -3.3, 3.5, 0xd6d7d2, 'b');
  if (k.detail < 2) { const h = (u: number, v: number) => g(u, v); shrubs(k, [36.1, -10.5], [36.1, 4.5], h(36.4, -3), h(36.4, 4), 0.7, 0x56743b); shrubs(k, [-30, 16.6], [28, 16.6], h(-30, 17), h(28, 17), 0.8, 0x4f6d3a); }
}

const hall: Landmark = {
  id: 'mulford-hall',
  name: 'Mulford Hall',
  replaces: ['w24024684'],
  views: [{ name: 'Mulford Hall, the east door', pos: at(52, 5, 14), target: at(35, 8, 2) }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('mulford-hall', F, 46, hallMaterials(ctx), (k) => make(k, g), 60, 190);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F);
    s.box(X0 + O, XI - O, -1.3 + O, 16.6 - O, -1, Y - 0.2); s.box(X0 + O, -19.5 - O, -15.9 + O, 0, -1, Y - 0.2); s.box(15.2 + O, XI - O, -16.6 + O, 16.6 - O, -1, Y - 0.2); s.box(XI - 2, X1 - O, -12 + O, 12 - O, -1, Y - 0.2); s.box(X1 - O, X1 + 0.1, -12 + O + 0.7, 12 - O - 0.7, 8.35, 8.65);
    roofSolids(s, walk, WINGS, envelope(WINGS), Y - 0.5, 0.8); s.walk(walk, 'mulford-roof'); for (const [u, v] of DORMERS) s.box(u - 1.4, u + 1.4, v - 1.4, v + 1.4, 18, 20);
    ctx.addLamp(F.x(X1 + 0.6, 12 - O - DOOR), BASE + 7.6, F.z(X1 + 0.6, 12 - O - DOOR), { intensity: 0.7 });
    return lod as THREE.Object3D;
  },
};

export default hall;
