/**
 * Davis Hall (civil engineering): a tall block of ribbed concrete between end walls that follow its two tiled roof slopes, five round
 * arches on the terrace, strips of windows under the eaves, and end walls cut by two slots of open landings.
 *
 * Sources, all looked at:
 * - Openverse (Flickr) pictures: the whole south side from Evans Hall, the terrace side at night, the north side from the bridge.
 * - Campus access page (dac.berkeley.edu): the west end with its slots, canopy, lettering and the rubble wall below.
 * - Terrace 5.55, eaves 26.6, ridges 30.6, middle 27.6 with two wells at 23.5, north plant rooms 30.4, canopy 9.35: USGS lidar 2021; NAIP aerial.
 * The east end has no photograph and repeats the west; the north side's windows follow the picture along it.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type UV, type V3, type WallRef } from '../halls/kit';
import { louvres, plant, rail } from '../north/flat';
import { Face, joints, rect, tint } from '../north/parts';

const BASE = 102.16;
const F = new Frame(-41.3292, -272.2552, (-16.244 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const CON = 0xb9b5ab, RIB = 0xb1ada3, CAP = 0x9fa5a4, TILE = 0x9c5a42, FRAME = 0x2e2a27, PALE = 0xd6d3ca, PAVE = 0xb5b2aa, RUBBLE = 0x5a4c40;
const W = -31.3, E = 27.9, H = 15.6, T = 5.55, EAVE = 26.6, RIDGE = 30.6, MID = 27.6, PIER = 3, FL = [9.6, 14.1, 18.6, 23.1], RN = -4.1, RS = 4.4;
const slope = (v: number): number => (v > 0 ? RIDGE - ((v - RS) * (RIDGE - EAVE)) / (H - RS) : RIDGE - ((RN - v) * (RIDGE - EAVE)) / (H + RN));
const BAYS = 7, L = E - W - 2 * PIER, BAY = L / BAYS, REC = 0.55;

function long(k: HallKit, south: boolean): void {
  const w: WallRef = south ? { p0: [W + PIER, H - REC], dir: DIR.S } : { p0: [E - PIER, -H + REC], dir: DIR.N }, y0 = south ? 0 : T - 1;
  const f = new Face(k, w, L, [{ y0, y1: EAVE, color: RIB, joints: { pitch: 0.26, dir: 'v', dark: 0.8, w: 0.07 } }], { frame: FRAME, depth: 0.45 }), c = (i: number) => (i + 0.5) * BAY;
  for (let i = 0; i < BAYS; i++) {
    if (south || i < 2 || i > 4) f.group(c(i), 1, 6.4, 0, 24.3, 26.2, { panes: [7, 1], t: 0 });
    if (i < 1 || i > 5) continue;
    if (south || i % 4 === 1) f.group(c(i), 1, 6.4, 0, 19.4, 21.6, { panes: [7, 1], t: 0 });
    if (!south) continue;
    f.open({ s0: c(i) - 2.75, s1: c(i) + 2.75, y0: 8.4, y1: 12.45, arch: true, panes: [7, 2], depth: 0.7, lit: true });
    if (i === 3) for (const q of [-2.2, 2.2]) f.open({ s0: c(i) + q - 0.5, s1: c(i) + q + 0.5, y0: T, y1: 7.9, fill: 'door', doorColor: 0x3b3531, depth: 0.5 });
  }
  f.then(() => {
    if (k.detail === 2) return;
    const g = k.detail === 0 ? 'k' : 'kb'; for (const y of FL) k.wbox('stone', w, 0, L, y - 0.3, y + 0.3, 0, 0.07, CON, g);
    for (let i = 1; i < BAYS; i++) k.wbox('stone', w, i * BAY - 0.14, i * BAY + 0.14, T, EAVE - 0.5, 0, 0.05, CON, 'kb');
    if (south) for (let i = 1; i < 6; i++) { const b = i === 3 ? 1.65 : 2.75; k.wbox('stone', w, c(i) - b, c(i) + b, i === 3 ? T + 0.4 : 7.0, 8.4, 0, i === 3 ? 0.5 : 0.1, PALE, 'k'); if (k.detail === 0) for (const q of [-1.8, 0, 1.8]) k.wbox('metal', w, c(i) + q - 0.03, c(i) + q + 0.03, 8.42, 8.48, 0, 0.8, 0x77736b, 'k'); }
  });
  f.done(); k.wbox('stone', w, 0, L, EAVE - 0.35, EAVE, 0, 0.2, CON, 'k');
}

/** End wall: two ribbed panels that rise with the roofs and a projecting middle one between two slots of landings. */
function end(k: HallKit, west: boolean): void {
  const u = west ? W : E, o = west ? -1 : 1, dir: UV = west ? DIR.W : DIR.E, y0 = 0;
  const panel = (a: number, b: number, out: number, y: (v: number) => number): void => { // a < b in v
    const x = u + o * out, w: WallRef = { p0: [x, west ? a : b], dir }, len = b - a, ya = y(a), yb = y(b), lo = Math.min(ya, yb);
    const q: V3[] = [[x, y0, a], [x, y0, b], [x, yb, b], [x, ya, a]]; k.quad('stone', ...((west ? q : [q[1], q[0], q[3], q[2]]) as [V3, V3, V3, V3]), RIB);
    joints(k, w, 0.35, len - 0.35, T, lo - 0.1, [], { pitch: 0.26, dir: 'v', dark: 0.8, w: 0.07 }, RIB);
    if (k.detail < 2) for (const h of FL) k.wbox('stone', w, 0, len, h - 0.07, h + 0.07, 0, 0.012, tint(RIB, 0.7), 'kbt');
  };
  panel(-H, -4.3, 0, (v) => slope(Math.min(v, RN)) + 0.45); panel(5.0, H, 0, (v) => slope(Math.max(v, RS)) + 0.45); panel(-2.6, 3.4, 1.6, () => MID + 0.2);
  const x = u + o * 1.6, back = u - o * 2.2, cw: WallRef = { p0: [x, west ? -2.6 : 3.4], dir };
  for (const [v, d] of [[-2.6, DIR.N], [3.4, DIR.S]] as [number, UV][]) k.wall({ p0: [d === DIR.S ? Math.min(x, back) : Math.max(x, back), v], dir: d }, 3.8, y0, MID + 0.2, [], { color: CON, depth: 0.1 });
  for (const [v, d] of [[-4.3, DIR.S], [5.0, DIR.N]] as [number, UV][]) k.wall({ p0: [d === DIR.S ? Math.min(u, back) : Math.max(u, back), v], dir: d }, 2.2, y0, MID, [], { color: tint(CON, 0.85), depth: 0.1 });
  k.hpoly('stone', rect(Math.min(x, back), Math.max(x, back), -2.6, 3.4), [], MID + 0.2, CAP);
  for (const [a, b] of [[-4.3, -2.6], [3.4, 5.0]]) {
    const w: WallRef = { p0: [back, west ? a : b], dir }; k.wall(w, b - a, y0, MID, [], { color: 0x6b675f, depth: 0.1 });
    for (const h of [T, ...FL]) { k.box('stone', Math.min(u, back), Math.max(u, back), h - 0.25, h, a, b, 0x9a968c); if (h > T && k.detail < 2) k.box('stone', u - o * 0.45 - 0.1, u - o * 0.45 + 0.1, h, h + 1.05, a, b, CON, 'b'); }
    k.hpoly('stone', rect(Math.min(u, back), Math.max(u, back), a, b), [], MID, CAP);
    if (k.detail < 2) k.wbox('glassDark', w, 0.15, b - a - 0.15, T + 0.02, T + 2.5, 0, 0.05, 0x24282b, 'k');
  }
  if (west) lettering(k, cw, 3.3, T + 2.0, 'DAVIS HALL', 0.36, 0x4a4742, 0.1, 0.2);
  if (west) { k.box('stone', -35, W + 0.1, 8.95, 9.35, 2.9, 8.6, 0x4b4744); if (k.detail === 0) for (let v = 3.6; v < 8.4; v += 0.8) k.box('stone', -34.8, W, 8.9, 8.95, v - 0.03, v + 0.03, 0x2f2c2a, 't'); }
  // coping with its seams over the end pier
  const p0 = west ? W - 0.05 : E - PIER, p1 = west ? W + PIER : E + 0.05, up = 0.45;
  for (const [a, b] of [[-H, RN], [RS, H]]) {
    const q = (x0: number, x1: number, d = 0): void => k.upPoly('metal', [[x0, slope(a) + up + d, a], [x1, slope(a) + up + d, a], [x1, slope(b) + up + d, b], [x0, slope(b) + up + d, b]], CAP); q(p0, p1);
    const i = west ? p1 : p0, s: V3[] = [[i, slope(a) - 0.1, a], [i, slope(b) - 0.1, b], [i, slope(b) + up, b], [i, slope(a) + up, a]]; k.quad('stone', ...((west ? [s[1], s[0], s[3], s[2]] : s) as [V3, V3, V3, V3]), CAP);
    if (k.detail === 0) for (let v = a + 0.6; v < b; v += 0.7) k.box('metal', p0, p1, slope(v) + up - 0.05, slope(v) + up + 0.05, v - 0.02, v + 0.02, tint(CAP, 0.85), 'b');
    const n: WallRef = a < 0 ? { p0: [p1, -H], dir: DIR.N } : { p0: [p0, H], dir: DIR.S }; k.wall(n, p1 - p0, y0, EAVE + up, [], { color: CON, depth: 0.1 }); const z = a < 0 ? RN : RS; k.quad('stone', ...((a < 0 ? [[p0, MID, z], [p1, MID, z], [p1, RIDGE + up, z], [p0, RIDGE + up, z]] : [[p1, MID, z], [p0, MID, z], [p0, RIDGE + up, z], [p1, RIDGE + up, z]]) as [V3, V3, V3, V3]), CON);
    const r = west ? p1 : p0; for (const v of [-H, H]) k.quad('stone', ...(((west ? v > 0 : v < 0) ? [[r, y0, v], [r, y0, v - Math.sign(v) * REC], [r, EAVE + up, v - Math.sign(v) * REC], [r, EAVE + up, v]] : [[r, y0, v - Math.sign(v) * REC], [r, y0, v], [r, EAVE + up, v], [r, EAVE + up, v - Math.sign(v) * REC]]) as [V3, V3, V3, V3]), CON, 0.9);
  }
}

function roof(k: HallKit): void {
  const a = W + PIER, b = E - PIER;
  for (const [v0, v1] of [[-H, RN], [RS, H]]) {
    k.upPoly('tile', [[a, slope(v0), v0], [b, slope(v0), v0], [b, slope(v1), v1], [a, slope(v1), v1]], TILE);
    if (k.detail === 0) for (let u = a + 0.4; u < b; u += 0.4) k.upPoly('tile', [[u - 0.06, slope(v0) + 0.05, v0], [u + 0.06, slope(v0) + 0.05, v0], [u + 0.06, slope(v1) + 0.05, v1], [u - 0.06, slope(v1) + 0.05, v1]], tint(TILE, 0.82));
  }
  for (const [p, d, z] of [[b, DIR.N, RS], [a, DIR.S, RN]] as [number, UV, number][]) k.wall({ p0: [p, z], dir: d }, b - a, MID, RIDGE, [], { color: CON, depth: 0.1 }); // faces of the two slopes towards the middle
  const wells = [[-19.5, -12], [5.5, 13]]; k.hpoly('stone', rect(W, E, RN, RS), wells.map(([x, y]) => rect(x, y, RN + 0.2, RS - 0.2).reverse()), MID, 0xb4b5b3);
  for (const [x, y] of wells) { k.hpoly('stone', rect(x, y, RN + 0.2, RS - 0.2), [], 23.5, 0xa9a192); const q = rect(x, y, RN + 0.2, RS - 0.2); q.forEach((p, i) => { const n = q[(i + 1) % 4]; k.quad('stone', [n[0], 23.5, n[1]], [p[0], 23.5, p[1]], [p[0], MID, p[1]], [n[0], MID, n[1]], 0x9d9a92); }); if (k.detail < 2) for (const t of [0.25, 0.7]) k.column('metal', x + (y - x) * t, 0.5 - t, 23.5, 25.1, 0.8, 0.8, 0xb9bab6, 12); }
  for (const [x, y] of [[-13.6, -2.9], [-1.1, 9.8]]) { plant(k, x, y, -H + 0.1, -7.9, 25, 30.4, CON, 0); if (k.detail < 2) louvres(k, { p0: [y, -H + 0.1], dir: DIR.N }, 1, y - x - 1, 27, 29.6, 9, 0.02, 0.08, 0x8c8980); }
}

/** Terraces at both ends on walls of dark rubble, with pipe rails. */
function terraces(k: HallKit): void {
  k.box('paving', -34.9, W + 0.1, -0.6, T + 0.06, -15.2, H + 0.3, PAVE, 'b'); k.box('paving', E - 0.1, 31.5, -0.6, T + 0.06, -18, H + 0.3, PAVE, 'b');
  const w: WallRef = { p0: [-36.15, -13.2], dir: DIR.W }, e: WallRef = { p0: [31.5, H + 0.3], dir: DIR.E }; // (a metre west of the real wall, where the ground's step is)
  k.wbox('stone', w, 0, 24.4, -0.6, 6.0, -1.5, 0, RUBBLE, 'b'); joints(k, w, 0, 24.4, 0, 5.95, [], { pitch: 0.42, block: 0.65, dark: 0.7, w: 0.05 }, RUBBLE); rail(k, w, 0, 24.4, 6.0, 0.5, -0.4, 0xa5a49c, 2);
  k.wbox('stone', e, 0, 33.9, -0.6, 6.55, -0.3, 0.02, CON, 'b'); joints(k, e, 0, 33.9, 0.6, 6.5, [], { pitch: 2.6, dir: 'v', w: 0.05 }, CON);
}

const hall: Landmark = {
  id: 'davis-hall',
  name: 'Davis Hall',
  replaces: ['w24024351'],
  views: [{ name: 'Davis Hall from the terrace', pos: at(26, 7.4, 19.4), target: at(2, 13, 15) }],
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('davis-hall', F, 46, hallMaterials(ctx), (k) => { long(k, true); long(k, false); end(k, true); end(k, false); roof(k); terraces(k); }, 60, 190);
    const s = new Solids(ctx, new HallKit(F)); s.box(W, E, -H, H, 0, EAVE); s.box(W, E, -10, 10, 26, RIDGE - 2.4); s.box(W, E, -7.5, RN, 27, RIDGE - 0.6); s.box(W, E, RS, 7.8, 27, RIDGE - 0.6);
    for (const x of [W - 1.6, E]) s.box(x, x + 1.6, -2.6, 3.4, 0, MID); s.box(-34.9, W, -15.2, H, -1, T + 0.06); s.box(E, 31.5, -18, H, -1, T + 0.06); s.box(-36.15, -34.65, -13.2, 11.2, 0, 6.5); s.box(31.2, 31.52, -18, H, 0, 6.55);
    const walk = new HallKit(F); walk.hpoly('tile', rect(-34.5, W, -15.2, H + 0.3), [], T + 0.06, 0); walk.hpoly('tile', rect(E, 31.2, -18, H + 0.3), [], T + 0.06, 0); s.walk(walk, 'davis-terraces');
    ctx.addLamp(F.x(-33.2, 6), BASE + 8.7, F.z(-33.2, 6), { intensity: 0.7 }); ctx.addLamp(F.x(-1.7, 16.2), BASE + 8.2, F.z(-1.7, 16.2), { intensity: 0.7 });
    return lod as THREE.Object3D;
  },
};

export default hall;
