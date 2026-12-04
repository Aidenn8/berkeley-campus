/**
 * Recreational Sports Facility: the tall grey field house in two shades with its concrete stair on the outside, and the lower cream wings with
 * small square windows; the entrance on Bancroft Way lies back in the corner between them, under the building's name.
 *
 * Sources, all looked at:
 * - Campus access page (dac.berkeley.edu): the corner with the stair, the windows and the name; the doors under it.
 * - Field house 21.6, wings 14.8 and 10.2, machines on the roofs: USGS lidar 2021; NAIP aerial for the solar panels.
 * Only that corner has photographs: the long south, west and north walls repeat its two kinds of wall.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type UV, type WallRef } from '../halls/kit';
import { curtain, edges, plant, roofDeck } from '../north/flat';
import { Face, rect } from '../north/parts';

const BASE = 70.31;
const F = new Frame(-430.2921, 379.9716, (-8.949 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const CREAM = 0xd2c6ad, LIGHT = 0xb3b6b0, GREY = 0x848c87, SEAM = 0x747b77, FRAME = 0x55645f, NAVY = 0x343e58, CONC = 0x9b9e98, ROOF = 0xc6c7c5, SOLAR = 0x3d4658;
/** Field house; then the cream wings as rings, all from the south-west corner round by east. */
const FH = { w: -38.8, e: 29.8, n: -6.7, s: 30.4, y: 21.5, top: 22.1, mid: 15.4 };
const EAST: UV[] = [[FH.e, 9.4], [43.2, 9.4], [43.2, -6.4], [38.8, -6.4], [38.8, -12.7], [FH.e, -12.7], [FH.e, -19.3], [-43, -19.3], [-43, -1.7], [FH.w, -1.7], [FH.w, FH.n], [FH.e, FH.n]];
const NORTH: UV[] = [[-36.9, -19.2], [20.5, -19.2], [20.5, -31.3], [-36.9, -31.3]], DOOR = { s0: 1.5, s1: 10.4, y: 6.1, deep: 2.6 };
const ST = { u: FH.e, w: 1.7, top: 9.5, mid: 5.7, v0: 26.5, v1: 17.4, v2: 14.6, v3: 10.2 };
type Ground = (u: number, v: number) => number;

/** Steps of the outside stair: from v, to v, top. */
function steps(foot: number): [number, number, number][] {
  const out: [number, number, number][] = [[ST.v0, ST.v0 + 3, ST.top]], run = (a: number, b: number, y0: number, y1: number, n: number): void => { for (let i = 0; i < n; i++) out.push([a + ((b - a) * (i + 1)) / n, a + ((b - a) * i) / n, y0 + ((y1 - y0) * (i + 1)) / n]); };
  run(ST.v0, ST.v1, ST.top, ST.mid, 22); out.push([ST.v2, ST.v1, ST.mid]); run(ST.v2, ST.v3, ST.mid, foot + 0.17, 16); return out;
}

function make(k: HallKit, g: Ground): void {
  const near = k.detail < 2;
  // field house: two shades, upright seams, grooves near the ground
  edges([[FH.w, FH.s], [FH.e, FH.s], [FH.e, FH.n], [FH.w, FH.n]]).forEach(({ w, len, i }) => {
    const lo = i === 0 ? 1.2 : i === 2 ? 14 : 0.4; k.wall(w, len, lo, FH.mid, i === 1 ? [{ s0: 12.4, s1: 13.6, y0: 7.4, y1: 9.2, panes: [1, 1], depth: 0.2 }, { s0: 1.4, s1: 2.5, y0: ST.top, y1: ST.top + 2.2, fill: 'door', doorColor: 0x4b5553, depth: 0.15 }] : [], { color: GREY, depth: 0.2 }); k.panel('stone', w, 0, len, FH.mid, FH.top, 0, LIGHT);
    if (!near) return; const p = 2.45; if (k.detail === 0) for (let s = p; s < len - 0.5; s += p) { k.panel('stone', w, s - 0.015, s + 0.015, lo + 3.4, FH.mid, 0.012, SEAM); k.panel('stone', w, s - 0.015, s + 0.015, FH.mid, FH.top, 0.012, 0x9ca09a); }
    for (let y = lo + 0.8; y < lo + 3.6; y += 0.65) if (i !== 2) k.panel('stone', w, 0, len, y, y + 0.05, 0.012, 0x646b67); k.wbox('stone', w, -0.02, len + 0.02, FH.top - 0.25, FH.top, 0, 0.05, 0xa4a8a2, 'k');
  });
  roofDeck(k, [[FH.w, FH.s], [FH.e, FH.s], [FH.e, FH.n], [FH.w, FH.n]], FH.y, FH.top, ROOF, 0xa9ada8, 0.35);
  for (const [a, b, c, d, y] of [[-30, -22, 4.5, 8.5, 23.8], [-30, -22, 12.5, 16.5, 23.5], [13, 21, 4, 8.5, 23.7], [13, 21, 12.5, 16.7, 23.4], [-11, 1.5, 0.3, 3.6, 23.6], [-11, 1.5, 18.6, 21.6, 23.2]]) plant(k, a, b, c, d, FH.y, y, 0xbfc2c0, 0.6);
  if (near) for (const [a, b, c, d] of [[-17, 12, 5, 17], [-30, 22, 24.2, 28], [4, 20, 20, 24.2]]) for (let v = c; v < d - 1; v += 2) k.upPoly('stone', [[a, FH.y + 0.3, v], [a, FH.y + 0.5, v + 1.7], [b, FH.y + 0.5, v + 1.7], [b, FH.y + 0.3, v]], SOLAR);
  // cream wings
  const J = { pitch: 1.62, dark: 0.84, w: 0.035 };
  for (const [ring, top, deck, rows] of [[EAST, 15.2, 14.7, [8.3, 11.6]], [NORTH, 10.6, 10.2, [3.6, 7.2]]] as [UV[], number, number, number[]][]) {
    edges(ring).forEach(({ w, len, i }) => {
      if ((ring === EAST && i > 8) || (ring === NORTH && i === 0)) return;
      const gs = (s: number): number => g(w.p0[0] + w.dir[0] * s - w.dir[1] * 0.5, w.p0[1] + w.dir[1] * s + w.dir[0] * 0.5), front = ring === EAST && i === 0, back = ring === EAST && i === 6;
      const f = new Face(k, w, len, [{ y0: front ? DOOR.y : back ? 10 : -0.6, y1: top, color: CREAM, joints: J }], { frame: FRAME, depth: 0.16, blinds: 0.6, blindColor: 0xc9cdc9, ground: front || back ? undefined : gs }), n = Math.floor((len - 0.6) / 2.45), o = (len - n * 2.45) / 2;
      for (let j = 0; j < n; j++) for (const y of rows) { if (back || (n > 8 && j % 4 === 3)) continue; const s = o + (j + 0.5) * 2.45; f.open({ s0: s - 0.68, s1: s + 0.68, y0: y, y1: y + 1.35, panes: [1, 1] }); f.then(() => { if (near) k.wbox('stone', w, s - 0.78, s + 0.78, y - 0.1, y, 0, 0.07, FRAME, 'k'); }); }
      f.done(); if (!front) return;
      for (const [a, b] of [[0, DOOR.s0], [DOOR.s1, len]]) { const l: WallRef = { p0: [w.p0[0] + a, w.p0[1]], dir: w.dir }; k.wall(l, b - a, 1.8, DOOR.y, [], { color: CREAM, depth: 0.1 }); if (near) k.wbox('stone', l, 0, b - a, 1.8, g(40, 10) + 0.55, 0, 0.05, 0x9a9a92, 'k'); }
    });
    roofDeck(k, ring, deck, top, ROOF, 0xd5cdb9, 0.3);
  }
  plant(k, 31, 39, -2, 5, 14.7, 16.2, 0xbfc2c0, 0.6); for (const u of [-24.5, -11.5, 7]) k.box('stone', u, u + (u < -20 ? 7 : u < 0 ? 13 : 7), 14.7, 16.8, -9.8, FH.n, 0xc7c8c4, 'b'); for (const u of [-32.5, -13.5, 5]) k.box('stone', u, u + 11, 10.2, 11.1, -25.5, -20.8, 0xc7c8c4, 'b');
  // entrance under the name
  const S: WallRef = { p0: [FH.e, 9.4], dir: DIR.S }, y = g(36, 10.5), v = 9.4 - DOOR.deep, a = FH.e + DOOR.s0, b = FH.e + DOOR.s1, B: WallRef = { p0: [a, v], dir: DIR.S };
  k.hpoly('stone', rect(a, b, v, 9.4), [], DOOR.y, 0xc1b6a1, true); k.hpoly('stone', [[a, 13.5], [b, 13.5], [b, v], [a, v]], [], y + 0.03, 0x98614f); k.wall({ p0: [a, 9.4], dir: DIR.E }, DOOR.deep, y - 0.4, DOOR.y, [], { color: CREAM, depth: 0.1 }); k.wall({ p0: [b, v], dir: DIR.W }, DOOR.deep, y - 0.4, DOOR.y, [], { color: CREAM, depth: 0.1 });
  k.alwaysLit = true; curtain(k, B, 1.2, b - a, y - 0.1, DOOR.y - 0.7, 1.05, 2.4, NAVY, { lit: true, t: 0.16 }); k.alwaysLit = false; k.panel('stone', B, 0, 1.2, y - 0.4, DOOR.y, 0, 0x6c7577); k.panel('stone', B, 1.2, b - a, DOOR.y - 0.7, DOOR.y, 0.02, CREAM);
  if (near) { k.wbox('stone', B, 1.2, b - a, y + 0.85, y + 1.0, 0, 0.05, NAVY, 'k'); lettering(k, S, 6, DOOR.y + 0.95, 'RECREATIONAL SPORTS FACILITY', 0.42, 0x4a5552, 0.05, 0.2); lettering(k, S, 6, DOOR.y + 0.4, 'BANCROFT WAY', 0.22, 0x4a5552, 0.04, 0.2); for (const u of [33.5, 37]) { k.alwaysLit = true; k.box('glass', u - 0.22, u + 0.22, DOOR.y - 0.22, DOOR.y, 7.9, 8.35, 0xffffff, 't'); k.alwaysLit = false; } }
  // concrete stair on the field house's east wall
  const E: WallRef = { p0: [ST.u, FH.s], dir: DIR.E }, sv = (q: number): number => FH.s - q;
  for (const [p, q, h] of steps(g(31, 10))) k.box('stone', ST.u, ST.u + ST.w, h - 0.42, h, p, q + 0.02, CONC, '');
  if (near) { const rail = (p: number, yp: number, q: number, yq: number): void => { for (const h of k.detail ? [1.0] : [0.55, 1.0]) k.quad('metal', [ST.u + ST.w - 0.03, yp + h, p], [ST.u + ST.w - 0.03, yq + h, q], [ST.u + ST.w - 0.03, yq + h + 0.07, q], [ST.u + ST.w - 0.03, yp + h + 0.07, p], 0x555c5a); }; for (const t of [[ST.v0 + 3, ST.top, ST.v0, ST.top], [ST.v0, ST.top, ST.v1, ST.mid], [ST.v1, ST.mid, ST.v2, ST.mid], [ST.v2, ST.mid, ST.v3, g(31, 10)]]) rail(t[0], t[1], t[2], t[3]); for (const q of [ST.v0 + 2.9, ST.v0, ST.v1, ST.v2]) k.wbox('metal', E, sv(q) - 0.03, sv(q) + 0.03, (q > ST.v1 ? ST.top : ST.mid), (q > ST.v1 ? ST.top : ST.mid) + 1.07, ST.w - 0.06, ST.w, 0x555c5a, ''); k.box('stone', ST.u, ST.u + ST.w, g(31, 28) - 0.5, ST.top - 0.42, ST.v0 + 2.2, ST.v0 + 3, CONC, 'tb'); }
}

const hall: Landmark = {
  id: 'recreational-sports',
  name: 'Recreational Sports Facility',
  replaces: ['w24025442'],
  views: [{ name: 'Recreational Sports Facility, the entrance', pos: at(39, 4.6, 27), target: at(35, 8, 9) }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('recreational-sports', F, 60, hallMaterials(ctx), (k) => make(k, g), 60, 200);
    const s = new Solids(ctx, new HallKit(F)), v = 9.4 - DOOR.deep;
    s.box(FH.w, FH.e, FH.n, FH.s, -1, FH.y); s.box(-43, FH.e, -19.3, FH.n + 0.1, -1, 14.7); s.box(-43, FH.w + 0.1, FH.n, -1.7, -1, 14.7); s.box(FH.e, 38.8, -12.7, -6.3, -1, 14.7); s.box(FH.e, 43.2, -6.4, v, -1, 14.7); s.box(FH.e, FH.e + DOOR.s0, v, 9.4, -1, 14.7); s.box(FH.e + DOOR.s1, 43.2, v, 9.4, -1, 14.7); s.box(FH.e + DOOR.s0, FH.e + DOOR.s1, v, 9.4, DOOR.y, 14.7); s.box(-36.9, 20.5, -31.3, -19.2, -1, 10.2);
    for (const [p, q, h] of steps(g(31, 10))) s.box(ST.u, ST.u + ST.w, p, q, h - 0.42, h);
    ctx.addLamp(F.x(35.5, 8.2), BASE + 5.6, F.z(35.5, 8.2), { intensity: 1 });
    return lod as THREE.Object3D;
  },
};

export default hall;
