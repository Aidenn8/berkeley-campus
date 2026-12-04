/**
 * Lewis Hall (chemistry): a plain concrete block with grooved corners, big metal windows and a tiled roof round a sunken yard of
 * ducts, and a lower lecture wing turned to the side; between them the arched doorway on five round steps.
 *
 * Sources, all looked at:
 * - Openverse (Flickr) pictures: the doorway with its lettering, steps, grooves and the wing's cornice; the whole east side.
 * - Main eaves 18.1, ridge 22.3, well 20.7, link 13.7, wing eaves 10.6 and ridge 12.7: USGS lidar 2021; NAIP aerial for the roofs.
 * The west and south sides have no photograph: they repeat the east side's windows over a lower storey.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type UV, type WallRef } from '../halls/kit';
import { edges, plant } from '../north/flat';
import { Face, archBand, envelope, flat, joints, layRoof, pE, pN, pS, pW, plane, rect, roofSolids, tint, type Wing } from '../north/parts';
import { tube } from '../newer/parts';

const BASE = 104.69;
const F = new Frame(233.56, -103.7321, (-39.07 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const CON = 0xb5aa97, GROOVE = 0xafa490, TILE = 0xa8674d, SASH = 0x8d8f8a, PALE = 0xd3d0c6, STEP = 0x9a958a;
const W = -10.5, E = 14.5, N = -35, S = 10.4, EAVE = 18.1, RIDGE = 22.3, ROWS: [number, number][] = [[7.5, 10.4], [11.8, 15.1]], LOW: [number, number] = [3.2, 6.1], TOP: [number, number] = [16.0, 17.3];
const LEC: UV[] = [[-15.1, 27.6], [4.4, 35.5], [10.6, 20.5], [-7.6, 13.0]], LINK: UV[] = [[-7.6, 13.0], [10.6, 20.5], [12.9, 14.6], [14.2, S], [-8.6, S]], LE = 10.6, DOOR = { y: 5.85, s: 3.1 };
const D: UV = [-0.382, 0.924], R: UV = [0.924, 0.382]; // along the wing and across it
const MAIN: Wing = { poly: rect(W - 0.5, E + 0.5, N - 0.5, S + 0.5), planes: [pN(N - 0.5, EAVE, 0.5), pS(S + 0.5, EAVE, 0.5), pW(W - 0.5, EAVE, 0.5), pE(E + 0.5, EAVE, 0.5), flat(RIDGE)] };
const o = (p: UV, a: number, b: number): UV => [p[0] + D[0] * a + R[0] * b, p[1] + D[1] * a + R[1] * b];
const SIDE: Wing = { poly: [o(LEC[0], 0.4, -0.4), o(LEC[1], 0.4, 0.4), o(LEC[2], 0, 0.4), o(LEC[3], 0, -0.4)], planes: [plane(...o(LEC[0], 0.4, 0), LE, -D[0], -D[1], 0.55), plane(...o(LEC[1], 0, 0.4), LE, -R[0], -R[1], 0.55), plane(...o(LEC[0], 0, -0.4), LE, R[0], R[1], 0.55), flat(12.7)] };
type Ground = (u: number, v: number) => number;

/** Grooved corner, as on both ends of the long sides. */
const grooved = (k: HallKit, w: WallRef, a: number, b: number, y0: number, y1: number): void => { k.wbox('stone', w, a, b, y0, y1, 0, 0.12, GROOVE, 'kb'); joints(k, { p0: [w.p0[0] + w.dir[0] * a - w.dir[1] * 0.12, w.p0[1] + w.dir[1] * a + w.dir[0] * 0.12], dir: w.dir }, 0, b - a, y0, y1, [], { pitch: 0.62, w: 0.06, dark: 0.62 }, GROOVE); };

function cornice(k: HallKit, w: WallRef, len: number, y: number): void {
  if (k.detail === 2) return;
  k.wbox('stone', w, -0.3, len + 0.3, y - 0.42, y - 0.05, 0, 0.34, CON, 'k'); k.wbox('stone', w, 0, len, y - 0.95, y - 0.85, 0, 0.1, CON, 'k');
  if (k.detail === 0) for (let s = 0.1; s < len - 0.1; s += 0.42) k.wbox('stone', w, s, s + 0.2, y - 0.6, y - 0.42, 0, 0.2, CON, 'kt');
}

function main(k: HallKit, g: Ground): void {
  for (const { w, len, i } of edges([[W, S], [E, S], [E, N], [W, N]])) {
    const gs = (s: number): number => g(w.p0[0] + w.dir[0] * s - w.dir[1] * 0.5, w.p0[1] + w.dir[1] * s + w.dir[0] * 0.5), long = i % 2 === 1, m = long ? 4.6 : 4, n = long ? 10 : 4, p = (len - 2 * m) / n;
    const f = new Face(k, w, len, [{ y0: -0.6, y1: EAVE - 0.05, color: CON }], { frame: SASH, depth: 0.3, blinds: 0.35, blindColor: 0xb8b5a6, ground: gs });
    for (let j = 0; j < n; j++) { const s = m + (j + 0.5) * p; if (i === 0 && s < 23) { f.open({ s0: s - 1.15, s1: s + 1.15, y0: TOP[0], y1: TOP[1], panes: [3, 1] }); continue; } for (const [y0, y1] of [LOW, ...ROWS]) f.open({ s0: s - 1.15, s1: s + 1.15, y0, y1, panes: [3, 4] }); f.open({ s0: s - 1.15, s1: s + 1.15, y0: TOP[0], y1: TOP[1], panes: [3, 1] }); }
    f.then(() => {
      if (k.detail === 2) return;
      for (const q of [0, len - m + 0.9]) grooved(k, w, q, q + m - 0.9, -0.6, EAVE - 1);
      k.wbox('stone', w, 0, len, 6.35, 6.6, 0, 0.14, CON, 'k'); cornice(k, w, len, EAVE);
      for (let j = 0; j < n; j++) { const s = m + (j + 0.5) * p; if (i === 0) continue; for (const [y0, y1] of ROWS) { k.wbox('stone', w, s - 1.2, s + 1.2, y0 - 0.14, y0, 0, 0.1, CON, 'k'); if (k.detail === 0) k.panel('stone', w, s - 0.3, s + 0.3, y1 + 0.35, y1 + 0.55, 0.01, 0x4c463d); } }
    });
    f.done();
  }
  layRoof(k, [MAIN], envelope([MAIN]).map((f) => (f.plane.a === 0 && f.plane.b === 0 ? { ...f, color: PALE } : f)), { color: TILE, lay: 'seam', pitch: 0.45, fascia: 0.16, fasciaColor: 0x8b8578, soffitColor: CON, mat: 'tile' });
  if (k.detail < 2) { plant(k, 2.2, 5.2, -4, -0.5, RIDGE, 23.1, 0xb9bab4); plant(k, -1.6, 2.4, -14.5, -10.5, RIDGE, 23.2, 0xc9c8c0); for (const u of [-0.6, 3.6]) { tube(k, [u, 22.8, -26], [u, 22.8, -16], 0.35, 8, 0xc5c7c4); tube(k, [u, 22.8, -8], [u, 22.8, 2], 0.35, 8, 0xc5c7c4); } }
}

function wing(k: HallKit, g: Ground): void {
  for (const { w, len, i } of edges(LEC)) {
    if (i === 2) continue;
    const gs = (s: number): number => g(w.p0[0] + w.dir[0] * s - w.dir[1] * 0.5, w.p0[1] + w.dir[1] * s + w.dir[0] * 0.5), f = new Face(k, w, len, [{ y0: -1, y1: LE - 0.05, color: CON }], { frame: SASH, depth: 0.3, ground: gs });
    if (i === 0) for (let j = 0; j < 4; j++) { const s = 4.2 + j * 4.2; f.open({ s0: s - 1.1, s1: s + 1.1, y0: 5.4, y1: 8.4, panes: [3, 4] }); }
    f.then(() => { if (k.detail === 2) return; for (const q of [0, len - 2.2]) grooved(k, w, q, q + 2.2, -1, LE - 1); cornice(k, w, len, LE); }); f.done();
  }
  layRoof(k, [SIDE], envelope([SIDE]).map((f) => (f.plane.a === 0 && f.plane.b === 0 ? { ...f, color: PALE } : f)), { color: TILE, lay: 'seam', pitch: 0.45, fascia: 0.16, fasciaColor: 0x8b8578, soffitColor: CON, mat: 'tile' });
}

function doorway(k: HallKit): void {
  k.hpoly('stone', LINK, [], 13.5, PALE);
  for (const { w, len, i } of edges(LINK)) {
    if (i === 3) continue;
    if (i !== 1) { k.wall(w, len, i === 0 ? LE - 0.6 : 0, 13.7, [], { color: CON, depth: 0.1 }); k.wbox('stone', w, 0, len, 13.5, 13.85, 0, 0.12, CON, 'k'); continue; }
    const s = DOOR.s, y = DOOR.y, f = new Face(k, w, len, [{ y0: 3, y1: 14.1, color: GROOVE, joints: { pitch: 0.62, w: 0.06, dark: 0.62 } }], { depth: 0.8 });
    f.open({ s0: s - 1.3, s1: s + 1.3, y0: y, y1: y + 5.9, arch: true, fill: 'door', doorColor: CON, depth: 0.8 });
    f.then(() => {
      k.alwaysLit = true; k.wbox('glass', w, s - 0.86, s + 0.86, y + 0.02, y + 2.75, -0.79, -0.7, 0xffffff, 'k'); k.alwaysLit = false;
      if (k.detail === 2) return;
      archBand(k, w, s, y, y + 4.6, 1.3, 1.72, 0.16, CON);
      for (const q of [-0.94, -0.06, 0.78]) k.wbox('stone', w, s + q, s + q + 0.14, y, y + 2.75, -0.7, -0.66, 0x3c3731, 'k'); for (const h of [0, 2.08, 2.66]) k.wbox('stone', w, s - 0.94, s + 0.92, y + h, y + h + 0.14, -0.7, -0.66, 0x3c3731, 'k');
      k.wbox('stone', w, s - 1.3, s + 1.3, y + 3.85, y + 4.0, -0.8, -0.66, CON, 'k'); lettering(k, w, s, y + 3.3, 'LEWIS HALL', 0.24, 0x5c5449, -0.78, 0.2);
      k.wbox('stone', w, 0, len, 13.7, 14.1, 0, 0.18, CON, 'k');
    }); f.done();
    const c: UV = [w.p0[0] + w.dir[0] * s, w.p0[1] + w.dir[1] * s]; for (let j = 0; j < 5; j++) k.column('stone', c[0], c[1], 4.3, y - j * 0.17, 2.3 + j * 0.38, 2.3 + j * 0.38, j % 2 ? STEP : tint(STEP, 1.05), k.detail ? 12 : 28);
  }
}

const hall: Landmark = {
  id: 'lewis-hall',
  name: 'Lewis Hall',
  replaces: ['w24025034'],
  views: [{ name: 'Lewis Hall, the doorway', pos: at(21.5, 7.2, 23), target: at(11.5, 8.6, 17.4) }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('lewis-hall', F, 42, hallMaterials(ctx), (k) => { main(k, g); wing(k, g); doorway(k); }, 60, 190);
    const s = new Solids(ctx, new HallKit(F)); s.box(W, E, N, S, -1, EAVE - 0.2); s.prism(LEC, -2, LE - 0.1); s.prism(LINK, -1, 13.6);
    const walk = new HallKit(F); roofSolids(s, walk, [MAIN, SIDE], envelope([MAIN, SIDE]), LE - 0.5, 0.6); s.walk(walk, 'lewis-roof');
    const e = edges(LINK)[1].w, c: UV = [e.p0[0] + e.dir[0] * DOOR.s, e.p0[1] + e.dir[1] * DOOR.s];
    for (let j = 0; j < 5; j++) s.prism(Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2, r = 2.3 + j * 0.38; return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r] as UV; }), 3, DOOR.y - j * 0.17);
    ctx.addLamp(F.x(c[0] + 0.5, c[1] + 0.2), BASE + DOOR.y + 4.9, F.z(c[0] + 0.5, c[1] + 0.2), { intensity: 0.8 });
    return lod as THREE.Object3D;
  },
};

export default hall;
