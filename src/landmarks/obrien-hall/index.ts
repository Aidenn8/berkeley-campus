/**
 * O'Brien Hall and the glazed breezeway that joins it to McLaughlin Hall: plain taupe walls over a pale base with wide white-framed
 * windows, a duct on the roof, and a dark steel and glass hall of three floors with an arched canopy over its doors.
 *
 * Sources, all looked at:
 * - Campus access page (dac.berkeley.edu): the breezeway's east side with its doors, the hall's south-east corner and windows.
 * - Openverse (Flickr) pictures from Evans Hall: roofs, south and east sides.
 * - Parapet 19.9, roof 18.3, raised south part 19.75, breezeway 13.0 with its ribs at 14.1: USGS lidar 2021; NAIP aerial (duct).
 * The west and north sides have no photograph: they repeat the east side's windows.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, type UV, type V3, type WallRef } from '../halls/kit';
import { curtain, plant, roofDeck } from '../north/flat';
import { Face, rect } from '../north/parts';
import { tube } from '../newer/parts';

const BASE = 97.43;
const F = new Frame(-125, -251.5, (-17.169 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const TAUPE = 0x857d75, LOW = 0xb5a997, CAP = 0xc9c6bd, SASH = 0xb9bcb8, ROOF = 0x9c9a97, PINK = 0xa99590, STEEL = 0x3b3733, DUCT = 0xc3c5c3;
const W = 5.2, E = 21.8, N = -25, S = 22.1, TOP = 19.9, ROWS: [number, number][] = [[4.9, 7.3], [9.4, 11.6], [13.9, 16.1]], B = { u0: 12, u1: 17.3, v1: 47.7, y: 13.0 };
type Ground = (u: number, v: number) => number;

function side(k: HallKit, p0: UV, dir: UV, len: number, at: number[], small: number[], g: Ground, low = -1e9): void {
  const w: WallRef = { p0, dir }, gs = (s: number): number => g(p0[0] + dir[0] * s, p0[1] + dir[1] * s);
  const f = new Face(k, w, len, [{ y0: -1, y1: 6.6, color: LOW }, { y0: 6.6, y1: TOP, color: TAUPE }], { frame: SASH, depth: 0.12, blinds: 0.5, blindColor: 0xb9beb2, ground: gs });
  for (const [y0, y1] of ROWS) if (y0 > low) for (const s of at) f.group(s, 1, 3.4, 0, y0, y1, { t: 0, panes: [3, 1], depth: 0.12 });
  for (const [y0, y1] of ROWS.slice(1)) if (y0 > low) for (const s of small) f.group(s, 1, 1.0, 0, y0, y1, { t: 0, panes: [1, 1] });
  f.done(); if (k.detail < 2) k.wbox('stone', w, -0.05, len + 0.05, TOP - 0.55, TOP, 0, 0.05, CAP, 'k');
}

function make(k: HallKit, g: Ground): void {
  const L = S - N, D = E - W;
  side(k, [E, S], DIR.E, L, [8, 14.4, 20.8, 27.2, 33.6, 40], [1.7], g); side(k, [W, N], DIR.W, L, [5, 11.4, 17.8, 24.2, 30.6, 37, 43], [], g, 8.5); side(k, [W, S], DIR.S, D, [3], [], g, 8.5); side(k, [E, N], DIR.N, D, [4.6, 12], [], g);
  roofDeck(k, [[W, S], [E, S], [E, N], [W, N]], 18.3, TOP, ROOF, CAP, 0.35); k.box('stone', 5.6, 14.4, 18.3, 19.75, 9, S - 0.4, PINK, 'b'); k.box('stone', 14.4, 18.9, 18.3, 19.5, 15.5, S - 0.4, PINK, 'b');
  if (k.detail < 2) {
    const r = (p: V3[]): void => { for (let i = 0; i + 1 < p.length; i++) tube(k, p[i], p[i + 1], 0.42, k.detail ? 6 : 10, DUCT); };
    r([[8.6, 19, 9], [8.6, 19, -2], [9.6, 19, -4], [9.6, 19, -13], [8.2, 19, -15.6], [5.8, 18.9, -16.6]]); r([[9.4, 19, -3.2], [17, 19, -3.2], [17, 18.4, -3.2]]); plant(k, 16, 19.2, -20, -17.4, 18.3, 19.4, 0xb9bab6); k.column('metal', 18.8, -3.6, 18.3, 20.6, 0.35, 0.35, 0x8d5b52, 10); k.box('stone', 18.2, 19.6, 18.3, 19.3, 17, 18.2, 0x93534a, 'b');
  }
  // breezeway: steel posts, three rows of lights to a floor, notched beam at the bridge inside, ribs over the roof
  const { u0, u1, v1, y } = B, l = v1 - S, y0 = 3.0; k.alwaysLit = 'mixed';
  for (const w of [{ p0: [u1, v1], dir: DIR.E }, { p0: [u0, S], dir: DIR.W }] as WallRef[]) {
    const b = w.dir === DIR.E ? y0 : y0 - 0.4; curtain(k, w, 0, l, b, y, 1.6, 1.25, STEEL, { lit: true, t: 0.07 });
    if (k.detail < 2) { for (let i = 0; i <= 5; i++) k.wbox('stone', w, (i * l) / 5 - 0.12, (i * l) / 5 + 0.12, b, y, 0, 0.12, STEEL, 'kb'); k.wbox('stone', w, 0, l, 8.0, 8.5, 0, 0.06, 0x57514b, 'k'); k.wbox('stone', w, 0, l, y - 0.15, y + 0.1, 0, 0.3, STEEL, 'k'); }
    if (k.detail === 0) for (let s = 0.2; s < l; s += 0.5) k.panel('stone', w, s, s + 0.25, 7.82, 8.0, 0.05, 0x57514b);
  }
  k.alwaysLit = false; k.hpoly('stone', rect(u0, u1, S, v1), [], y, 0x6f7f88);
  if (k.detail < 2) for (let i = 0; i <= 8; i++) { const v = S + 0.3 + (i * (l - 0.6)) / 8; k.box('stone', u0 - 0.2, u1 + 0.2, y + 0.85, y + 1.1, v - 0.07, v + 0.07, STEEL); for (const u of [u0, u1]) k.box('stone', u - 0.06, u + 0.06, y, y + 0.85, v - 0.06, v + 0.06, STEEL, 'bt'); }
  const e: WallRef = { p0: [u1, 33.6], dir: DIR.E }, G = g(u1 + 0.6, 30); // doors and their arched canopy
  if (k.detail < 2) for (let i = 0; i < 4; i++) { k.wbox('stone', e, 1.1 + i * 1.45, 2.4 + i * 1.45, G, G + 2.4, 0, 0.05, 0x5a4a42, 'k'); k.wbox('glassDark', e, 1.28 + i * 1.45, 2.22 + i * 1.45, G + 0.25, G + 2.25, 0.05, 0.06, 0x2c3236, 'k'); }
  const n = k.detail ? 5 : 10; for (let i = 0; i < n; i++) { const a = (t: number): [number, number] => [0.2 + t * 8, G + 2.75 + 0.75 * Math.sin(t * Math.PI)], [s0, h0] = a(i / n), [s1, h1] = a((i + 1) / n), q = (s: number, h: number, o: number): V3 => [u1 + o, h, 33.6 - s]; k.upPoly('stone', [q(s0, h0, 0), q(s1, h1, 0), q(s1, h1, 2.3), q(s0, h0, 2.3)], 0x9aa0a0); k.quad('stone', q(s0, h0 - 0.16, 2.3), q(s1, h1 - 0.16, 2.3), q(s1, h1, 2.3), q(s0, h0, 2.3), 0x7c8384); k.poly('stone', [q(s0, h0 - 0.16, 0), q(s1, h1 - 0.16, 0), q(s1, h1 - 0.16, 2.3), q(s0, h0 - 0.16, 2.3)], 0x6b7172); }
}

const hall: Landmark = {
  id: 'obrien-hall',
  name: "O'Brien Hall",
  replaces: ['w24025434', 'w109190447'],
  views: [{ name: "O'Brien Hall and the breezeway", pos: at(38, 6.2, 34), target: at(19, 9, 18) }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('obrien-hall', F, 38, hallMaterials(ctx), (k) => make(k, g), 55, 170);
    const s = new Solids(ctx, new HallKit(F));
    s.box(W, E, N, S, -1, 18.3); s.box(5.6, 14.4, 9, S, 18.3, 19.75); s.box(B.u0, B.u1, S, B.v1, 0, B.y); s.box(W, E, N, N + 0.35, 18, TOP); s.box(E - 0.35, E, N, S, 18, TOP); s.box(W, W + 0.35, N, S, 18, TOP);
    ctx.addLamp(F.x(B.u1 + 1.4, 29.6), BASE + 6.2, F.z(B.u1 + 1.4, 29.6), { intensity: 0.7 });
    return lod as THREE.Object3D;
  },
};

export default hall;
