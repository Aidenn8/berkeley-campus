/**
 * Alumni House: a low brick house of the fifties: a glazed lobby under a thin flat roof on round columns, between an office wing and a
 * large brick room whose roof dips in the middle.
 *
 * Sources, all looked at:
 * - Campus access page (dac.berkeley.edu): the south entrance with the name on the roof's edge, the lobby's glass; Openverse (Flickr): the door.
 * - Roofs 6.65 (lobby), 6.85 (office wing), 9.5 falling to 8.0 and rising to 8.7 (large room): USGS lidar 2021; NAIP aerial.
 * Only the lobby and the wall beside it have photographs: the windows of the office wing and the large room are plain guesses.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { BRICKS, shrubs } from '../campus/parts';
import { DIR, Frame, HallKit, Solids, buildLevels, lettering, type UV, type V3, type WallRef } from '../halls/kit';
import { curtain, edges, offset } from '../north/flat';
import { Face, gable } from '../north/parts';
import { patterned } from '../north/pattern';

const BASE = 73.35;
const F = new Frame(-302.0833, 257.7591, (-9.206 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const BRICK = 0x8a5046, FASCIA = 0xcbbca3, COL = 0xb59d89, FRAME = 0x4b3a32, WHITE = 0xcfc9bd, ROOF = 0xc9cacc, GRAVEL = 0xb3aaa6, SOFFIT = 0xb9a894, SIGN = 0x563a32;
const G = 3.35, LINK = { w: -16.2, e: -0.4, n: 4.1, s: 11.7, y0: 6.05, y1: 6.65 }, GS = 10.35, GN = 5.4, OFF = { w: -28.4, e: -16.2, n: -20, s: 18.7, y: 6.85 };
/** Large room: walls and roof outline, and the roof's height along v. */
const ROOM: UV[] = [[-0.5, 20.2], [28.2, 20.2], [26.6, 12], [28.7, -2.3], [-1.9, -2.3], [0.4, 12]], RIM: UV[] = [[-1.2, 20.8], [28.9, 20.8], [27.3, 12], [29.5, -2.9], [-2.7, -2.9], [-0.3, 12]];
const H = (v: number): number => (v < 12 ? 8 + (12 - v) * 0.1 : 8 + (v - 12) * 0.08);
type Ground = (u: number, v: number) => number;

function make(k: HallKit, g: Ground): void {
  // large room
  edges(ROOM).forEach(({ a, b, w, len }) => {
    const flat = a[1] === b[1], y = flat ? H(a[1]) - 0.3 : 7.5, f = new Face(k, w, len, [{ y0: 2.6, y1: y, color: BRICK, mat: 'stucco' }], { frame: FRAME, depth: 0.16, blinds: 0.4, blindColor: 0xb7ad9c });
    if (flat) for (const c of [0.2, 0.5, 0.8]) f.group(len * c, 4, 1.35, 0.1, G + 0.15, y - 0.6, { panes: [1, 2], below: 0 });
    f.done(); if (!flat) gable(k, w, [[0, y], [len, y], [len, H(b[1]) - 0.3], [0, H(a[1]) - 0.3]], BRICK, 0, 'stucco');
  });
  const V = (p: UV, d = 0): V3 => [p[0], H(p[1]) + d, p[1]], [sw, se, e, ne, nw, w0] = RIM;
  for (const q of [[sw, se, e, w0], [w0, e, ne, nw]]) { k.upPoly('stone', q.map((p) => V(p)), GRAVEL); if (k.detail < 2) k.poly('stone', q.map((p) => V(p, -0.32)).reverse(), SOFFIT); }
  RIM.forEach((p, i) => { const q = RIM[(i + 1) % 6]; k.quad('stone', V(p, -0.32), V(q, -0.32), V(q), V(p), FASCIA); });
  // office wing
  const ow: UV[] = [[OFF.w, OFF.s], [OFF.e, OFF.s], [OFF.e, OFF.n], [OFF.w, OFF.n]];
  edges(ow).forEach(({ w, len, i }) => {
    const gs = (s: number): number => g(w.p0[0] + w.dir[0] * s - w.dir[1] * 0.4, w.p0[1] + w.dir[1] * s + w.dir[0] * 0.4), f = new Face(k, w, len, [{ y0: 0, y1: 6.35, color: BRICK, mat: 'stucco' }], { frame: FRAME, depth: 0.14, blinds: 0.5, blindColor: 0xb7ad9c, ground: gs });
    const n = Math.round(len / 4.6); for (let j = 0; j < n; j++) { const s = ((j + 0.5) * len) / n, v = OFF.s - s; if (i === 1 && v > LINK.n - 1.8 && v < LINK.s + 1.8) continue; f.group(s, 3, 1.05, 0.08, Math.max(4.4, gs(s) + 1), 6.2, { panes: [1, 1], below: 0 }); } f.done();
  });
  for (const [r, y0, y1, c] of [[offset(ow, -0.65), 6.35, OFF.y, ROOF], [[[LINK.w + 0.05, LINK.s], [LINK.e, LINK.s], [LINK.e, LINK.n], [LINK.w + 0.05, LINK.n]], LINK.y0, LINK.y1, ROOF]] as [UV[], number, number, number][]) { k.hpoly('stone', r, [], y1, c); k.hpoly('stone', r, [], y0, SOFFIT, true); edges(r).forEach(({ w, len }) => k.panel('stone', w, 0, len, y0, y1, 0, FASCIA)); }
  // lobby: glass, white panel, columns
  const len = LINK.e - LINK.w + 1.2, S: WallRef = { p0: [LINK.w, GS], dir: DIR.S }, N: WallRef = { p0: [LINK.e + 1, GN], dir: DIR.N }, sx = (u: number): number => u - LINK.w, nx = (u: number): number => LINK.e + 1 - u;
  k.box('stone', LINK.w, LINK.e + 1, G - 0.6, G, GN - 1, GS + 1.1, 0x9b9a94, 'b');
  k.alwaysLit = true; curtain(k, S, 0, sx(-5.9), G, LINK.y0, 2.35, 2.05, FRAME, { lit: true, t: 0.06 }); curtain(k, S, sx(-1.7), len, G, LINK.y0, 1.2, 2.05, FRAME, { lit: true, t: 0.06 }); k.panel('stone', S, sx(-5.9), sx(-1.7), G, G + 2.1, 0, WHITE); curtain(k, S, sx(-5.9), sx(-1.7), G + 2.1, LINK.y0, 2.1, 1, FRAME, { lit: true, t: 0.04 });
  curtain(k, N, 0, len, G, LINK.y0, 2.35, 2.05, FRAME, { lit: true, t: 0.06 }); k.alwaysLit = false;
  if (k.detail < 2) {
    for (let s = sx(-5.9) + 0.22; s < sx(-1.75); s += 0.22) if (k.detail === 0) k.wbox('stone', S, s, s + 0.03, G, G + 2.05, 0, 0.02, 0xb8b0a3, 'kt'); k.wbox('wood', S, sx(-5.9), sx(-1.7), G + 2.05, G + 2.16, 0, 0.06, FRAME, 'k');
    for (const [w, x, u] of [[S, sx, -8.2], [N, nx, -8.2]] as [WallRef, (u: number) => number, number][]) { const c = x(u); k.wbox('glassDark', w, c - 0.95, c + 0.95, G + 0.05, G + 2.03, 0.02, 0.04, 0x3d4244, 'k'); for (const q of [-1, -0.04, 0.92]) k.wbox('wood', w, c + q, c + q + 0.08, G, G + 2.05, 0.02, 0.08, FRAME, 'k'); for (const q of [-0.18, 0.14]) k.wbox('metal', w, c + q, c + q + 0.03, G + 0.6, G + 1.5, 0.08, 0.14, 0xc0c0bc, 'k'); }
    for (const u of [-14.8, -10.6, -6, -1.75]) for (const v of [LINK.s - 0.65, LINK.n + 0.65]) k.column('stone', u, v, G - 0.4, LINK.y0, 0.17, 0.17, COL, k.detail ? 6 : 10);
    for (const u of [-12.6, -8.3, -3.9]) for (const v of [GS + 0.6, GN - 0.6]) { k.alwaysLit = true; k.box('glass', u - 0.22, u + 0.22, LINK.y0 - 0.05, LINK.y0, v - 0.22, v + 0.22, 0xffffff, 't'); k.alwaysLit = false; }
    lettering(k, { p0: [LINK.w, LINK.s], dir: DIR.S }, sx(-8.2), LINK.y0 + 0.17, 'ALUMNI HOUSE', 0.27, 0x3c352f, 0.04, 0.2);
    // garden in front: sign, bench, ivy along the brick wall
    const ys = g(-9, 18.2); k.box('wood', -10.6, -7.4, ys + 0.35, ys + 0.95, 18.15, 18.25, SIGN, ''); for (const u of [-10.75, -7.4]) k.box('wood', u, u + 0.15, ys - 0.2, ys + 1.05, 18.1, 18.3, SIGN, 'b'); lettering(k, { p0: [-10.6, 18.25], dir: DIR.S }, 1.6, ys + 0.54, 'ALUMNI HOUSE', 0.22, 0xd8d3c6, 0.02, 0.2);
    const yb = g(-6, 15.9); k.box('wood', -7.4, -4.6, yb + 0.4, yb + 0.5, 15.7, 16.2, 0x6f675b, ''); for (const u of [-7.2, -5]) k.box('wood', u, u + 0.2, yb - 0.1, yb + 0.4, 15.75, 16.15, 0x5f584e, 'b');
    shrubs(k, [-0.9, 12.6], [-1.9, 20], G - 0.15, G - 0.15, 0.55, 0x3f5c33, 0.6); shrubs(k, [-12.9, 17.6], [-11.3, 17.9], ys, ys, 0.8, 0x667a4a); k.column('stone', -13.4, 19, ys - 0.2, ys + 0.45, 0.75, 0.45, 0x8d8f86, 6);
  }
}

const hall: Landmark = {
  id: 'alumni-house',
  name: 'Alumni House',
  replaces: ['w24025427'],
  views: [{ name: 'Alumni House, the entrance', pos: at(-9, 5, 23), target: at(-6, 5, 8) }],
  clearProps: [{ x: F.x(-9, 18.2), z: F.z(-9, 18.2), r: 2 }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('alumni-house', F, 36, patterned(ctx, F, 'alumni bricks', BRICKS), (k) => make(k, g), 45, 120);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F), V = (p: UV): V3 => [p[0], H(p[1]), p[1]], [sw, se, e, ne, nw, w0] = RIM;
    s.prism([ROOM[5], ROOM[0], ROOM[1], ROOM[2]], 1, 7.9); s.prism([ROOM[2], ROOM[3], ROOM[4], ROOM[5]], 1, 7.9); for (const q of [[sw, se, e, w0], [w0, e, ne, nw]]) walk.upPoly('tile', q.map(V), 0xffffff); s.walk(walk, 'alumni-house-roof');
    s.box(OFF.w, OFF.e, OFF.n, OFF.s, 0, OFF.y); s.box(LINK.w, LINK.e + 0.8, GN, GS, 1, LINK.y1); s.box(LINK.w, LINK.e, LINK.n, LINK.s, LINK.y0, LINK.y1); for (const u of [-14.8, -10.6, -6, -1.75]) for (const v of [LINK.s - 0.65, LINK.n + 0.65]) s.post(u, v, 0.18, 2.5, LINK.y0);
    s.box(-10.75, -7.25, 18.1, 18.3, 2.5, g(-9, 18.2) + 1);
    for (const v of [LINK.s - 0.4, LINK.n + 0.4]) ctx.addLamp(F.x(-8.2, v), BASE + 5.6, F.z(-8.2, v), { intensity: 0.8 });
    return lod as THREE.Object3D;
  },
};

export default hall;
