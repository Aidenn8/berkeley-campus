/**
 * Bancroft Library (the Doe Annex): a long pale front of two rows of tall windows between rusticated corners, a deep cornice, an attic of small
 * square windows set back over it and a low tiled hip with the grey plant house on top; the link to Doe with its terrace and three glazed doors.
 *
 * Sources, all looked at:
 * - Openverse (Flickr): the east front from the Campanile's lawn; campus access page (dac.berkeley.edu): the main door with its lanterns and steps,
 *   the ramp along the plinth, the south doors under the balustrade. 1949, by Arthur Brown Jr. (OpenStreetMap).
 * - Cornice 16.1, parapet 16.8, attic 19.2, roof rising 0.54 to 23.0, plant house 26.4, link 11.0 and 12.0, terrace 5.6: USGS lidar 2021; NAIP aerial.
 * - 18 windows above and 8 + door + 8 below on the front: counted on the photograph. The north side and the wall over the link repeat them.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { shrubs } from '../campus/parts';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type UV, type V3, type WallRef } from '../halls/kit';
import { along } from '../newer/parts';
import { edges, offset, plant } from '../north/flat';
import { Face, envelope, flight, layRoof, pE, pN, pS, pW, rect, roofSolids, type Wing } from '../north/parts';

const BASE = 89.6;
const F = new Frame(-92.8082, -19.807, (-17.048 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const STONE = 0xc3c1b9, TRIM = 0xcac8c0, GROOVE = 0x97958d, SASH = 0x9aa0a1, TILE = 0xb3664c, DECK = 0xb9bab7, METAL = 0x8b959d, BRONZE = 0x4a4038, LAMP = 0x8d9793, CONC = 0xbdb8ab;
/** Main block: walls from the south-west corner. */
const RING: UV[] = [[-12.1, 25.6], [20.6, 25.6], [20.6, -28.9], [-12.1, -28.9], [-12.1, -20.8], [-16, -20.8], [-16, 17.7], [-12.1, 17.7]], Y = { plinth: 5.9, arch: 14.7, corn: 16.1, par: 16.75, eave: 19.15, cap: 22.85 }, SL = 0.54, IN = 1.35;
const CAP = { a: 0, b: 0, c: Y.cap }, EV = IN - 0.35, ROOF: Wing[] = [
  { poly: rect(-12.1 + EV, 20.6 - EV, -28.9 + EV, 25.6 - EV), planes: [pS(25.6 - EV, Y.eave, SL), pE(20.6 - EV, Y.eave, SL), pN(-28.9 + EV, Y.eave, SL), pW(-12.1 + EV, Y.eave, SL), CAP] },
  { poly: rect(-16 + EV, 2, -20.8 + EV, 17.7 - EV), planes: [pS(17.7 - EV, Y.eave, SL), pN(-20.8 + EV, Y.eave, SL), pW(-16 + EV, Y.eave, SL), CAP] },
];
const P = 2.76, ROWS = [[6.15, 9.7], [11.55, 14.25]] as const, DOOR = { v: -1.65, y: 5.75 };
/** Link to Doe: long part, its two ends, the middle; terrace over the south doors. */
const LINK: [number, number, number, number, number][] = [[-19.9, -16, -20.5, 17.6, 11], [-20.6, -12.1, -26.9, -20.5, 11.9], [-20.6, -12.1, 17.6, 23.6, 11.9], [-22.2, -19.9, -5.8, 3.6, 10.2]], TER = { u0: -22.2, u1: -12.1, v0: 23.6, v1: 28.3, y: 5.6, g: 1 };
type Ground = (u: number, v: number) => number;

/** Bays of a wall: centres every 2.76 m about its middle. */
const bays = (len: number): number[] => { const n = Math.max(1, Math.round((len - 7) / P) + 1); return Array.from({ length: n }, (_, i) => len / 2 + (i - (n - 1) / 2) * P); };

function block(k: HallKit, g: Ground): void {
  const near = k.detail < 2;
  edges(RING).forEach(({ w, len, i }) => {
    const short = len < 10, high = i >= 3, base = high && i !== 7 ? 9.5 : i === 7 ? 4 : -0.6, gs = (s: number): number => g(...along(w, s, 0.8)), at = short ? (len > 7 ? [len / 2 - P / 2, len / 2 + P / 2] : []) : bays(len), f = new Face(k, w, len, [{ y0: base, y1: Y.corn - 0.3, color: STONE }], { frame: SASH, depth: 0.34, blinds: 0.2, blindColor: 0xc9c9c2, ground: i === 2 ? undefined : gs });
    at.forEach((s, j) => { if (i === 1 && (j === 8 || j === 9)) { f.open({ s0: s - 0.76, s1: s + 0.76, y0: ROWS[1][0], y1: ROWS[1][1], panes: [4, 4] }); return; } ROWS.forEach(([a, b], r) => { if (r === 0 && high) return; f.open({ s0: s - 0.76, s1: s + 0.76, y0: a, y1: b, panes: r ? [4, 4] : [4, 6] }); }); });
    if (i === 1) f.open({ s0: len / 2 - 1.15, s1: len / 2 + 1.15, y0: DOOR.y, y1: DOOR.y + 3.95, fill: 'none', depth: 0.62 });
    f.then(() => {
      if (!near) return;
      for (const s of at) { k.wbox('stone', w, s - 0.98, s + 0.98, ROWS[1][0] - 0.24, ROWS[1][0], 0, 0.14, TRIM, 'k'); if (!high && !(i === 1 && Math.abs(s - len / 2) < 2)) k.wbox('stone', w, s - 0.84, s + 0.84, ROWS[0][0] - 0.14, ROWS[0][0], 0, 0.08, TRIM, 'k'); }
      if (!high) { const cuts: [number, number][] = i === 1 ? [[-0.12, len / 2 - 1.9], [len / 2 + 1.9, len + 0.12]] : [[-0.12, len + 0.12]]; for (const [a, b] of cuts) { k.wbox('stone', w, a, b, base, 5.2, 0, 0.16, TRIM, 'kb'); k.wbox('stone', w, a, b, 5.2, Y.plinth, 0, 0.08, TRIM, 'kb'); } for (const [a, b] of [[0, 1.75], [len - 1.75, len]]) { k.wbox('stone', w, a, b, Y.plinth, Y.arch, 0, 0.05, STONE, 'kb'); if (k.detail === 0) for (let y = Y.plinth + 0.8; y < Y.arch - 0.3; y += 0.8) k.panel('stone', w, a, b, y, y + 0.055, 0.056, GROOVE); } }
    });
    f.done();
    // cornice, parapet, attic
    for (const [a, b, o] of near ? [[Y.arch, Y.arch + 0.16, 0.07], [Y.arch + 0.3, Y.arch + 0.42, 0.1], [15.5, 15.72, 0.34], [15.72, 15.92, 0.6], [15.92, Y.corn, 0.7]] : [[15.6, Y.corn, 0.6]]) k.wbox('stone', w, -o, len + o, a, b, 0, o, TRIM, 'k');
    if (near && k.detail === 0) k.panel('stone', w, 0, len, 15.36, 15.5, 0.02, 0xa19f97);
  });
  const par = offset(RING, 0.12), pin = offset(RING, 0.6); k.hpoly('stone', offset(RING, -0.66), [pin], Y.corn + 0.005, TRIM); edges(par).forEach(({ w, len }) => k.panel('stone', w, 0, len, Y.corn, Y.par, 0, TRIM)); k.hpoly('stone', par, [pin], Y.par, TRIM); if (near) edges(pin).forEach(({ w, len }) => k.panel('stone', { p0: along(w, len), dir: [-w.dir[0], -w.dir[1]] }, 0, len, Y.corn, Y.par, 0, 0xb5b3ab)); k.hpoly('stone', pin, [offset(RING, IN)], Y.corn + 0.02, 0xb2b1ab);
  edges(offset(RING, IN)).forEach(({ w, len }) => {
    const n = Math.max(1, Math.round((len - 1.6) / 1.82)), f = new Face(k, w, len, [{ y0: Y.corn, y1: Y.eave - 0.1, color: STONE }], { frame: SASH, depth: 0.25, blinds: 0.1 }); for (let i = 0; i < n && len > 5; i++) { const s = len / 2 + (i - (n - 1) / 2) * 1.82; f.open({ s0: s - 0.5, s1: s + 0.5, y0: 17.2, y1: 18.45, panes: [2, 2] }); } f.done(); if (near) k.wbox('stone', w, -0.2, len + 0.2, Y.eave - 0.32, Y.eave - 0.08, 0, 0.22, TRIM, 'k');
  });
  layRoof(k, ROOF, envelope(ROOF).map((f) => (f.plane === CAP ? { ...f, color: DECK } : f)), { color: TILE, lay: 'seam', pitch: 0.4, fascia: 0.16, fasciaColor: TRIM, soffitColor: TRIM, mat: 'tile' });
  plant(k, 1.1, 7.7, -16.2, 12.8, Y.cap - 0.3, 26.4, METAL, 0.75); plant(k, -7.7, 1.1, -10.2, -5, Y.cap - 0.3, 26.1, 0x98a1a8, 0.75); if (near) { plant(k, -7.4, -2.6, -2.4, 4.6, Y.cap - 0.3, 25.6, 0xaab0b3, 0.5); for (const v of [-4.9, 6]) k.box('stone', -7.7, 1.1, Y.cap - 0.3, 25.8, v, v + 0.15, METAL, 'b'); k.box('stone', 11.8, 13.4, Y.cap, 23.7, -1.6, 0.6, 0xa9c0c0, 'b'); }
  // main door
  const E: WallRef = { p0: [RING[1][0], DOOR.v + 2.25], dir: DIR.E }, m = 2.25, y = DOOR.y; if (near) {
    for (const s of [-1, 1]) { const b = (a: number, c: number, y0: number, y1: number, o: number): void => k.wbox('stone', E, Math.min(m + s * a, m + s * c), Math.max(m + s * a, m + s * c), y0, y1, 0, o, TRIM, 'kb'); b(1.15, 1.5, y, y + 4.3, 0.22); b(1.5, 1.9, y, y + 4.45, 0.12); b(1.45, 1.95, y, y + 0.45, 0.3); b(1.5, 1.95, y + 4.2, y + 4.45, 0.26); }
    k.wbox('stone', E, m - 1.5, m + 1.5, y + 3.95, y + 4.3, 0, 0.22, TRIM, 'k'); k.wbox('stone', E, m - 1.9, m + 1.9, y + 4.45, y + 5, 0, 0.14, TRIM, 'k'); k.wbox('stone', E, m - 2.1, m + 2.1, y + 5, y + 5.16, 0, 0.3, TRIM, 'k'); k.wbox('stone', E, m - 2.25, m + 2.25, y + 5.16, y + 5.42, 0, 0.5, TRIM, 'k'); lettering(k, E, m, y + 4.62, 'THE BANCROFT LIBRARY', 0.2, 0x5a5751, 0.15, 0.2);
  }
  const B: WallRef = { p0: [RING[1][0] - 0.55, DOOR.v + 1.15], dir: DIR.E }; k.alwaysLit = true; k.wall(B, 2.3, y, y + 3.95, [{ s0: 0.14, s1: 1.08, y0: y + 0.5, y1: y + 2.35, panes: [1, 1], depth: 0.06 }, { s0: 1.22, s1: 2.16, y0: y + 0.5, y1: y + 2.35, panes: [1, 1], depth: 0.06 }, { s0: 0.14, s1: 2.16, y0: y + 2.68, y1: y + 3.75, panes: [1, 1], depth: 0.06 }], { color: BRONZE, depth: 0.06, frameColor: BRONZE }); k.alwaysLit = false;
}

/** Post with a six-sided lantern; returns the height of its light. */
function lantern(k: HallKit | null, u: number, v: number, y: number): number {
  if (!k) return y + 4.18; // the lamp's own globe shows between the bars
  const c = LAMP, n = k.detail ? 6 : 8; k.column('stone', u, v, y - 0.2, y + 0.6, 0.2, 0.13, c, n); k.column('stone', u, v, y + 0.6, y + 3.4, 0.1, 0.075, c, n); if (k.detail === 2) return 0;
  k.column('stone', u, v, y + 3.4, y + 3.62, 0.16, 0.16, c, n); k.column('stone', u, v, y + 3.62, y + 3.86, 0.1, 0.2, c, 6); for (let i = 0; i < 6; i++) { const t = ((i + 0.5) * Math.PI) / 3; k.column('stone', u + 0.24 * Math.cos(t), v + 0.24 * Math.sin(t), y + 3.84, y + 4.52, 0.018, 0.018, c, 3); } k.column('stone', u, v, y + 4.5, y + 4.58, 0.33, 0.33, c, 6); k.column('stone', u, v, y + 4.58, y + 4.86, 0.3, 0.07, c, 6); k.column('stone', u, v, y + 4.86, y + 5.05, 0.05, 0.02, c, 6); return 0;
}
const LAMPS: UV[] = [[28.3, DOOR.v - 3.9], [28.3, DOOR.v + 3.9], [-14, 30.3], [-21.5, 30.3]];
const STEP = { u0: 24.6, u1: 28.7, y0: 4.5, w: 2.7 };

function front(k: HallKit, g: Ground): void {
  flight(k, [[STEP.u1, DOOR.v + STEP.w], [STEP.u1, DOOR.v - STEP.w]], [[STEP.u0, DOOR.v + STEP.w], [STEP.u0, DOOR.v - STEP.w]], STEP.y0, DOOR.y, 8, 0x8d8a83); k.box('stone', RING[1][0] - 0.1, STEP.u0, 4.6, DOOR.y, DOOR.v - STEP.w - 0.65, DOOR.v + STEP.w + 0.65, 0xb7a79c, 'b');
  for (const s of [-1, 1]) {
    const a = DOOR.v + s * STEP.w, b = a + s * 0.65, v0 = Math.min(a, b), v1 = Math.max(a, b), q = (u: number, h: number, v: number): V3 => [u, h, v], T = [q(STEP.u0 - 1.2, 6.5, v0), q(STEP.u1 - 0.4, 5.05, v0), q(STEP.u1 - 0.4, 5.05, v1), q(STEP.u0 - 1.2, 6.5, v1)];
    k.upPoly('stone', T, 0xd2cfc6); k.quad('stone', q(STEP.u0 - 1.2, 4, v1), q(STEP.u1 - 0.4, 4, v1), T[2], T[3], 0xc6c3ba); k.quad('stone', q(STEP.u1 - 0.4, 4, v0), q(STEP.u0 - 1.2, 4, v0), T[0], T[1], 0xc6c3ba); k.quad('stone', q(STEP.u1 - 0.4, 4, v1), q(STEP.u1 - 0.4, 4, v0), T[1], T[2], 0xc6c3ba); k.quad('stone', q(STEP.u0 - 1.2, 4, v0), q(STEP.u0 - 1.2, 4, v1), T[3], T[0], 0xc6c3ba);
    // planted bed behind a low concrete wall
    const e = s > 0 ? 23.8 : -27, c = DOOR.v + s * 3.5, lo = Math.min(c, e), hi = Math.max(c, e), top = (v: number): number => Math.max(4.95, g(25.8, v) + 0.45), n = 6; for (let i = 0; i < n; i++) { const x = lo + ((hi - lo) * i) / n, z = lo + ((hi - lo) * (i + 1)) / n; k.box('stone', 25.6, 25.95, 3.8, top((x + z) / 2), x, z, CONC, 'b'); }
    if (k.detail < 2) shrubs(k, [25, lo + 0.8], [25, hi - 0.8], g(25, lo + 1) + 0.25, g(25, hi - 1) + 0.25, 0.42, s > 0 ? 0x7a7a55 : 0x7d6a56);
  }
  if (k.detail < 2) for (const s of [-STEP.w + 0.25, -0.35, 0.35, STEP.w - 0.25]) { const r = (u: number, h: number): V3 => [u, h, DOOR.v + s]; for (const d of [-0.025, 0.025]) k.quad('stone', [STEP.u1, 5.4, DOOR.v + s + d * (d > 0 ? 1 : 1)], [STEP.u0, 6.66, DOOR.v + s + d], [STEP.u0, 6.72, DOOR.v + s + d], [STEP.u1, 5.46, DOOR.v + s + d], 0x6e6255), k.quad('stone', [STEP.u0, 6.66, DOOR.v + s + d], [STEP.u1, 5.4, DOOR.v + s + d], [STEP.u1, 5.46, DOOR.v + s + d], [STEP.u0, 6.72, DOOR.v + s + d], 0x6e6255); for (const [u, h, t] of [[STEP.u1 - 0.1, 4.5, 5.43], [STEP.u0 + 0.1, 5.7, 6.68]]) k.column('stone', u, r(u, h)[2], h, t, 0.028, 0.028, 0x6e6255, 5); }
}

function link(k: HallKit, g: Ground): void {
  for (const [a, b, c, d, y] of LINK) { edges([[a, d], [b, d], [b, c], [a, c]]).forEach(({ w, len, i }) => { if (i === 1) return; const f = new Face(k, w, len, [{ y0: i === 0 && d > 20 ? TER.y : -0.5, y1: y, color: STONE }], { frame: SASH, depth: 0.3, ground: (s) => Math.max(g(...along(w, s, 0.6)), i === 0 && d > 20 ? TER.y : -9) }); if (len > 6 && i !== 3) for (const s of [len / 2 - 2, len / 2 + 2]) f.open({ s0: s - 0.7, s1: s + 0.7, y0: 6.5, y1: 9.8, panes: [4, 6] }); f.done(); if (k.detail < 2) k.wbox('stone', w, -0.1, len + 0.1, y - 0.5, y - 0.2, 0, 0.2, TRIM, 'k'); }); k.upPoly('stone', [[a, y, c], [b, y, c], [b, y, d], [a, y, d]], DECK); }
  // terrace over the three south doors
  const { u0, u1, v0, v1, y, g: lo } = TER, S: WallRef = { p0: [u0, v1], dir: DIR.S }, len = u1 - u0, D = [2.9, 5.15, 7.4]; k.wall(S, len, -0.8, y, D.map((s) => ({ s0: s - 0.62, s1: s + 0.62, y0: lo, y1: lo + 3.05, fill: 'none' as const, depth: 0.52 })), { color: 0xc9c7b4, depth: 0.52 }); k.upPoly('stone', [[u0, y, v0], [u1, y, v0], [u1, y, v1], [u0, y, v1]], 0xa67b6c);
  const B: WallRef = { p0: [u0, v1 - 0.45], dir: DIR.S }; k.alwaysLit = true; for (const s of D) k.wall({ p0: along(B, s - 0.62), dir: B.dir }, 1.24, lo, lo + 3.05, [{ s0: 0.1, s1: 0.6, y0: lo + 0.3, y1: lo + 2.15, panes: [2, 5], depth: 0.04 }, { s0: 0.64, s1: 1.14, y0: lo + 0.3, y1: lo + 2.15, panes: [2, 5], depth: 0.04 }, { s0: 0.06, s1: 1.18, y0: lo + 2.3, y1: lo + 3, panes: [4, 2], depth: 0.04 }], { color: 0xdfe0da, depth: 0.04, frameColor: 0xdfe0da }); k.alwaysLit = false;
  lettering(k, S, 5.15, 4.55, 'LIBRARY', 0.16, 0x77756a, 0.03, 0.2); if (k.detail < 2) { k.wbox('stone', S, -0.1, len + 0.1, y - 0.5, y - 0.25, 0, 0.16, TRIM, 'k'); }
  k.box('stone', u0, u1, y, y + 0.2, v1 - 0.36, v1, TRIM, 'b'); k.box('stone', u0, u1, y + 0.82, y + 1.02, v1 - 0.4, v1 + 0.04, TRIM, ''); for (let i = 0; i <= 3; i++) { const s = u0 + 0.35 + (i * (len - 0.7)) / 3; k.box('stone', s - 0.35, s + 0.35, y, y + 0.84, v1 - 0.37, v1 + 0.01, TRIM, 'b'); if (i < 3 && k.detail === 0) for (let j = 0; j < 8; j++) { const x = s + 0.62 + (j * ((len - 0.7) / 3 - 1.24)) / 7; k.column('stone', x, v1 - 0.18, y + 0.2, y + 0.5, 0.06, 0.1, TRIM, 6); k.column('stone', x, v1 - 0.18, y + 0.5, y + 0.82, 0.1, 0.05, TRIM, 6); } else if (i < 3) k.box('stone', s + 0.4, s + (len - 0.7) / 3 - 0.4, y + 0.2, y + 0.82, v1 - 0.22, v1 - 0.14, 0xa3a198, 'tb'); }
}

const hall: Landmark = {
  id: 'bancroft-library',
  name: 'Bancroft Library',
  replaces: ['w24024508'],
  views: [{ name: 'Bancroft Library, the east front', pos: at(46, 6.4, 33), target: at(18, 11, 2) }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('bancroft-library', F, 40, hallMaterials(ctx), (k) => { block(k, g); link(k, g); front(k, g); for (const [u, v] of LAMPS) lantern(k, u, v, g(u, v)); }, 60, 200);
    const kit = new HallKit(F), s = new Solids(ctx, kit), walk = new HallKit(F), T = TER;
    s.box(-12.1, 20.05, -28.9, 25.6, -0.6, Y.corn); s.box(20, 20.6, -28.9, DOOR.v - 1.15, 3, Y.corn); s.box(20, 20.6, DOOR.v + 1.15, 25.6, 3, Y.corn); s.box(20, 20.6, DOOR.v - 1.15, DOOR.v + 1.15, DOOR.y + 3.95, Y.corn); s.box(-16, -12.1, -20.8, 17.7, -0.6, Y.corn);
    roofSolids(s, walk, ROOF, envelope(ROOF), Y.corn, 0.3); s.walk(walk, 'bancroft-roof'); s.box(1.1, 7.7, -16.2, 12.8, 22, 26.4); s.box(-7.7, 1.1, -10.2, -5, 22, 26.1);
    for (const [a, b, c, d, y] of LINK) s.box(a, b, c, d, -0.6, y); s.box(T.u0, T.u1, T.v0, T.v1 - 0.4, -0.6, T.y); s.box(T.u0, T.u1, T.v1 - 0.4, T.v1, T.y, T.y + 1); s.box(T.u0, T.u1, T.v1 - 0.4, T.v1, 4.05, T.y); for (const [a, b] of [[0, 2.28], [3.52, 4.53], [5.77, 6.78], [8.02, 10.1]]) s.box(T.u0 + a, T.u0 + b, T.v1 - 0.4, T.v1, -0.6, 4.1);
    flight(kit, [[STEP.u1, DOOR.v + STEP.w], [STEP.u1, DOOR.v - STEP.w]], [[STEP.u0, DOOR.v + STEP.w], [STEP.u0, DOOR.v - STEP.w]], STEP.y0, DOOR.y, 8, 0, s); s.box(20, STEP.u0, DOOR.v - 3.35, DOOR.v + 3.35, 4, DOOR.y); for (const x of [-1, 1]) { const v = DOOR.v + x * (STEP.w + 0.32); s.box(23.4, 26.2, v - 0.33, v + 0.33, 4, 6); s.box(26.2, 28.3, v - 0.33, v + 0.33, 4, 5.3); const e = x > 0 ? [DOOR.v + 3.5, 23.8] : [-27, DOOR.v - 3.5]; s.box(25.6, 25.95, e[0], e[1], 3.8, 5); }
    for (const [u, v] of LAMPS) { const y = g(u, v); s.post(u, v, 0.15, y, y + 4); ctx.addLamp(F.x(u, v), BASE + lantern(null, u, v, y), F.z(u, v), { intensity: 0.9 }); }
    return lod as THREE.Object3D;
  },
};

export default hall;
