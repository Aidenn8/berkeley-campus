/**
 * Barker Hall: a tall concrete box of the sixties under a broad tiled roof: smooth bays with one slit a floor, and between them set-back
 * bays of windows and pebble panels behind thin ribs; open balconies at the south-west corner, a canopy on round columns on the south and a
 * glazed box two floors high on Hearst Avenue.
 *
 * Sources, all looked at:
 * - Campus access page (dac.berkeley.edu): the south side with its canopy and corner balconies, the door with the plaque.
 * - Openverse (Flickr): the Hearst Avenue side at dusk, the upper south side from the stairs.
 * - Eaves 29.0, slope 0.58, roof well 29.0, plant room 34.0, canopy 8.0: USGS lidar 2021; NAIP aerial.
 * The west side has no photograph and repeats the bays of the others.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type UV, type WallRef } from '../halls/kit';
import { curtain, edges, plant } from '../north/flat';
import { Face, envelope, layRoof, pE, pN, pS, pW, rect, roofSolids, type Wing } from '../north/parts';

const BASE = 68.72;
const F = new Frame(-674.3786, -205.8801, (-5.094 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const CONC = 0xb2afa3, BAND = 0xbebaae, PEBBLE = 0x81786a, RIB = 0xb8b2a5, DARK = 0x43403b, TILE = 0x9d5a49, EAVE = 0x575049, CANOPY = 0x50392f, BRONZE = 0x6b5140;
const U = 19.6, V = 14.8, D = 0.4, Y = 29, SL = 0.58, TOP = 28.8, FLOORS = [4.2, 8.3, 12.4, 16.5, 20.6, 24.7], W2 = { u0: -15.2, u1: 15, v: 11 };
const P4 = [pW(-21.3, Y, SL), pE(21.3, Y, SL), pN(-16.6, Y, SL), pS(17.1, Y, SL)];
const WINGS: Wing[] = [rect(-21.3, 21.3, W2.v, 17.1), rect(-21.3, 21.3, -16.6, -W2.v), rect(-21.3, W2.u0, -W2.v, W2.v), rect(W2.u1, 21.3, -W2.v, W2.v)].map((poly) => ({ poly, planes: P4 }));
const RING: UV[] = [[-U, V], [U, V], [U, -V], [-U, -V]];
/** Each side: ends of its corner bays and of its smooth bays, and the fill of every unit by floor from the bottom (W window, P pebbles, B balcony). */
interface Side { corner: number; plain: number; mid: string[]; left: string[]; right: string[] }
const S5 = (s: string): string[] => FLOORS.map(() => s);
const SIDES: Side[] = [
  { corner: 5.8, plain: 12.6, mid: ['PPPPPPP', 'WPWWWWW', 'PPWPWPP', 'WPWPWPW', 'WPWWPWP', 'WPPWPWP'], left: S5('PB'), right: S5('WP') },
  { corner: 4.3, plain: 9.8, mid: S5('WPWWP'), left: S5('PW'), right: S5('WP') },
  { corner: 5.8, plain: 12.6, mid: S5('WWPPWWP'), left: ['WW', 'WW', 'PW', 'PW', 'PW', 'PW'], right: S5('WP') },
  { corner: 4.3, plain: 9.8, mid: S5('WPWWP'), left: S5('PW'), right: ['WP', 'BP', 'BP', 'BP', 'BP', 'BP'] },
];
const COLS = Array.from({ length: 8 }, (_, i) => -16.9 + i * 5), CAN = { u0: -18.3, u1: 19.6, v0: V, v1: 22.7, y0: 7.65, y1: 8.05 };
type Ground = (u: number, v: number) => number;

function side(k: HallKit, g: Ground, i: number, w: WallRef, len: number): void {
  const c = SIDES[i], gs = (s: number): number => g(w.p0[0] + w.dir[0] * s - w.dir[1] * 1, w.p0[1] + w.dir[1] * s + w.dir[0] * 1), south = i === 0;
  const f = new Face(k, w, len, [{ y0: -1.2, y1: TOP, color: CONC }], { frame: DARK, depth: 0.2, blinds: 0.35, blindColor: 0xc2bfb3, ground: gs }), near = k.detail < 2;
  const zone = (a: number, b: number, rows: string[], lo: number): void => rows.forEach((row, fl) => {
    if (fl < lo) return; const y0 = FLOORS[fl], y1 = y0 + 4.1, p = (b - a) / row.length;
    [...row].forEach((t, j) => {
      const s0 = a + j * p + 0.24, s1 = a + (j + 1) * p - 0.24, gr = gs((s0 + s1) / 2);
      if (gr > y0 + 0.6) return;
      if (t === 'B') { f.open({ s0, s1, y0: y0 + 0.3, y1: y1 - 0.4, fill: 'none', depth: 1.5 }); f.then(() => { if (k.detail > 1) return; k.wbox('metal', w, s0, s1, y0 + 1.35, y0 + 1.43, 0.02, 0.08, DARK, 'k'); if (k.detail === 0) for (let s = s0 + 0.08; s < s1; s += 0.17) k.panel('metal', w, s, s + 0.03, y0 + 0.5, y0 + 1.35, 0.05, DARK); }); return; }
      if (t === 'W') f.open({ s0, s1, y0: y0 + 1.25, y1: y1 - 0.25, panes: [3, 3] });
      f.then(() => { if (near) k.panel('stone', w, s0, s1, y0 + 0.25, t === 'W' ? y0 + 1.12 : y1 - 0.25, 0.03, PEBBLE); });
    });
    f.then(() => { if (near) for (let j = 0; j <= row.length; j++) { const s = a + j * p; for (const q of k.detail ? [-0.17] : [-0.2, 0.06]) k.wbox('stone', w, Math.max(a, s + q), Math.min(b, s + q + (k.detail ? 0.34 : 0.14)), y0 + 0.2, y1 - 0.3, 0, 0.24, RIB, 'kbt'); } });
  });
  const low = south ? 1 : 0; zone(0.1, c.corner, c.left, low); zone(len - c.corner, len - 0.1, c.right, low); zone(c.plain, len - c.plain, c.mid, i === 2 ? 2 : low); f.done();
  // smooth bays, flush with the floor bands, one slit a floor
  for (const [a, b] of [[c.corner, c.plain], [len - c.plain, len - c.corner]]) {
    k.wbox('stone', w, a, b, -1.2, TOP, 0, D, CONC, 'kb'); if (!near) continue; const o: WallRef = { p0: [w.p0[0] - w.dir[1] * D, w.p0[1] + w.dir[0] * D], dir: w.dir }, m = (a + b) / 2 + 0.25;
    for (const y of FLOORS) { if (y + 1 < gs(m) || (south && y < 5)) continue; k.alwaysLit = 'mixed'; k.panel('glassDark', o, m - 0.24, m + 0.24, y + 1.5, y + 2.9, 0.012, 0x2e2f2d); k.alwaysLit = false; k.wbox('stone', o, m - 0.34, m - 0.24, y + 1.45, y + 2.95, 0, 0.04, BAND, 'kb'); if (k.detail === 0) { k.panel('stone', o, a, b, y - 0.28, y - 0.25, 0.01, 0x8b887e); k.panel('stone', o, a, b, y + 0.25, y + 0.28, 0.01, 0x8b887e); } }
    if (k.detail === 0) for (const t of [0.34, 0.67]) k.panel('stone', o, a + (b - a) * t - 0.015, a + (b - a) * t + 0.015, 0, TOP, 0.01, 0x8f8c82);
  }
  // bands across the set-back bays and round the corners
  for (const y of [...FLOORS, TOP]) for (const [a, b, o] of [[-D - 0.1, c.corner, D + 0.1], [len - c.corner, len + D + 0.1, D + 0.1], [c.plain, len - c.plain, D]]) if (gs((a + b) / 2) < y && !(south && y < 5) && !(i === 2 && y < 9 && a === c.plain)) k.wbox('stone', w, a, b, y - 0.28, Math.min(TOP, y + 0.25), 0, o, BAND, near ? 'k' : 'kb');
}

function make(k: HallKit, g: Ground): void {
  edges(RING).forEach(({ w, len, i }) => side(k, g, i, w, len));
  // glazed box on Hearst Avenue
  const a = 12.4, b = 27.4, w: WallRef = { p0: [U - a, -V - 1.7], dir: DIR.N }, l = b - a, y0 = g(0, -V - 2) - 0.2;
  k.box('stone', -U + (2 * U - b), U - a, y0 - 1, 12.5, -V - 1.7, -V + 0.1, BAND, 'b');
  for (const [p, q] of [[y0 + 0.9, 7.9], [8.6, 12]]) for (let j = 0; j < 6; j++) { const s = 0.4 + j * ((l - 0.8) / 6), r = s + (l - 0.8) / 6 - 0.35; curtain(k, { p0: [w.p0[0], w.p0[1] - 0.1], dir: w.dir }, s + 0.17, r + 0.17, p, q, 0.95, 1.2, DARK, { lit: j % 3 !== 1, t: 0.05, depth: 0.05 }); }
  // canopy, its columns, the door and the plaque
  k.box('wood', CAN.u0, CAN.u1, CAN.y0, CAN.y1, CAN.v0, CAN.v1, CANOPY, 'b'); k.hpoly('wood', rect(CAN.u0, CAN.u1, CAN.v0, CAN.v1), [], CAN.y0, 0x46342c, true);
  for (const v of [17.2, 21.2]) { if (k.detail < 2) k.box('wood', CAN.u0 + 0.4, CAN.u1 - 0.4, CAN.y0 - 0.4, CAN.y0, v - 0.12, v + 0.12, 0x5b4034, 't'); for (const u of COLS) { k.column('stone', u, v, g(u, v) - 0.4, CAN.y0 - (k.detail < 2 ? 0.4 : 0), 0.33, 0.33, 0xbdb7a6, k.detail ? 7 : 14); if (k.detail === 0) for (const q of [-0.3, 0.16]) k.box('wood', u + q, u + q + 0.14, CAN.y0 - 0.34, CAN.y0, v - 1.3, v + 1.3, 0x5b4034, 't'); } }
  if (k.detail < 2) {
    const d: WallRef = { p0: [-U, V + D], dir: DIR.S }, y = g(-10, 16), s = 7.6;
    k.wbox('metal', d, s - 1.15, s + 1.15, y, y + 2.75, 0.01, 0.06, 0x50332e, 'k'); for (const q of [-1, 0.03]) { k.wbox('metal', d, s + q, s + q + 0.97, y + 0.02, y + 2.6, 0.06, 0.09, BRONZE, 'k'); k.alwaysLit = true; k.wbox('glass', d, s + q + 0.14, s + q + 0.83, y + 0.28, y + 2.48, 0.09, 0.1, 0xffffff, 'k'); k.alwaysLit = false; }
    k.wbox('stone', d, s + 1.6, s + 3.5, y + 0.95, y + 2.75, 0, 0.03, 0x99937f, 'k'); lettering(k, d, s + 2.55, y + 2.05, 'H.A. BARKER', 0.2, 0x3a3832, 0.05, 0.2); lettering(k, d, s + 2.55, y + 1.65, 'HALL', 0.2, 0x3a3832, 0.05, 0.2);
    for (const u of [-9, 1, 11]) { k.alwaysLit = true; k.box('glass', u - 0.09, u + 0.09, CAN.y0 - 0.55, CAN.y0 - 0.15, 19.1, 19.3, 0xffffff, ''); k.alwaysLit = false; }
  }
  // roof round its well
  layRoof(k, WINGS, envelope(WINGS), { color: TILE, lay: 'seam', pitch: 0.42, fascia: 0.3, fasciaColor: EAVE, soffitColor: EAVE, mat: 'tile' });
  k.hpoly('stone', rect(-21.2, 21.2, -16.5, 17), [], Y - 0.22, EAVE, true); k.hpoly('stone', rect(W2.u0, W2.u1, -W2.v, W2.v), [], Y + 0.02, 0xb7b8b5);
  if (k.detail === 0) for (const [q, v, n] of [[1, V, 17], [-1, V, 17]] as [number, number, number][]) for (let j = 0; j < n; j++) k.box('wood', -19.2 + j * 2.4, -19.02 + j * 2.4, Y - 0.5, Y - 0.22, q > 0 ? v : -16.4, q > 0 ? 16.9 : -v, 0x4c463f, 't');
  for (const [p0, dir, m] of [[[W2.u1, W2.v], DIR.N, 30.2], [[W2.u0, -W2.v], DIR.S, 30.2], [[W2.u0, W2.v], DIR.E, 22], [[W2.u1, -W2.v], DIR.W, 22]] as [UV, UV, number][]) k.panel('stone', { p0, dir }, 0, m, Y, 32.5, 0, 0xa29f95);
  plant(k, -7, 5.3, -10.3, 4.9, Y, 34, 0xb5b6b1, 0.5); plant(k, -14.8, -9, -3, 4, Y, 32.8, 0xaaaba6, 0.5); if (k.detail < 2) { plant(k, 6, 13, -8, 4.5, Y, 31.8, 0xb0b1ac, 0.5); plant(k, -12, -8, 6.8, 10.2, Y, 33.9, 0xbcbcb6, 0); plant(k, 4, 9, 7.5, 10.3, Y, 33.6, 0xbcbcb6, 0); }
}

const hall: Landmark = {
  id: 'barker-hall',
  name: 'Barker Hall',
  replaces: ['w24024683'],
  views: [{ name: 'Barker Hall from the lawn', pos: at(-22, 7, 40), target: at(0, 16, 14) }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('barker-hall', F, 40, hallMaterials(ctx), (k) => make(k, g), 60, 200);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F);
    s.box(-U - D, U + D, -V - D, V + D, -1, Y - 0.1); s.box(U - 27.4, U - 12.4, -V - 1.7, -V, -1, 12.5); s.box(CAN.u0, CAN.u1, CAN.v0, CAN.v1, CAN.y0, CAN.y1); for (const v of [17.2, 21.2]) for (const u of COLS) s.post(u, v, 0.33, 3, CAN.y0); s.box(-7, 5.3, -10.3, 4.9, Y, 34);
    roofSolids(s, walk, WINGS, envelope(WINGS), Y - 0.3, 0); s.walk(walk, 'barker-roof');
    ctx.addLamp(F.x(-12, 16.6), BASE + 7.2, F.z(-12, 16.6), { intensity: 0.8 }); ctx.addLamp(F.x(6, 19.2), BASE + 7.1, F.z(6, 19.2), { intensity: 0.8 });
    return lod as THREE.Object3D;
  },
};

export default hall;
