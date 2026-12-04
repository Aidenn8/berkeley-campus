/**
 * McCone Hall (1961, earth sciences): cream concrete under a broad flat roof with a coffered underside, shallow piers between pairs of
 * windows, a dark glazed top floor, and a glass bay of three floors with balconies standing over the west porch.
 *
 * Sources, all looked at:
 * - Wikimedia Commons and Openverse (Flickr) pictures: south front and south-west corner (2013 and later), west bay from below, coffers.
 * - Openverse (Flickr) picture from Evans Hall: east side and roof.
 * - Campus access page (dac.berkeley.edu): south door with the long balcony, west porch with its round column.
 * - Roof 24.5 (edge to edge 30 by 77 m), roof house 28.25, west bay 20.3: USGS lidar 2021. The walls stand back from the roof's edge.
 * The north side has no photograph and repeats the south side's upper floors.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, type UV, type WallRef } from '../halls/kit';
import { curtain, edges, plant, rail } from '../north/flat';
import { Face, rect, tint } from '../north/parts';

const BASE = 93.21;
const F = new Frame(-166.8316, -227.416, (-17.22 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const WALL = 0xc1b8a6, PALE = 0xcdc6b6, SASH = 0x4d4a45, ROOF = 0xbdbdba, SOFFIT = 0xb9ae9a, COFFER = 0x7d6f5e, HOUSE = 0xc6c6c2, RAIL = 0x6c7069, GLASS = 0x3c3a38;
const W = -10.9, E = 15.5, N = -36.4, S = 36.4, H = 4, FL = [0.3, 4.3, 8.3, 12.3, 16.3, 20.3], R = { u0: -12.9, u1: 17.4, v0: -38.5, v1: 38.4, y0: 24.0, y1: 24.5 };
const B = { u0: -16.4, v0: -13.25, v1: 0.6 };
type Ground = (u: number, v: number) => number;

function side(k: HallKit, p0: UV, dir: UV, bays: number, g: Ground, o: { south?: boolean; skip?: [number, number] } = {}): void {
  const L = Math.abs(dir[0]) > 0.5 ? E - W : S - N, P = L / bays, w: WallRef = { p0, dir }, gs = (s: number): number => g(p0[0] + dir[0] * s, p0[1] + dir[1] * s);
  const f = new Face(k, w, L, [{ y0: -1.2, y1: 23.95, color: WALL }], { frame: SASH, depth: 0.2, blinds: 0.22, blindColor: 0xb7b3a8, ground: gs });
  for (let b = 0; b < bays; b++) {
    const c = (b + 0.5) * P; f.group(c, 1, P - 0.9, 0, 21.0, 23.5, { t: 0, panes: [5, 2], depth: 0.45 });
    for (let i = 0; i < 5; i++) for (const q of [-1, 1]) {
      const s = c + q * P * 0.235; if (o.skip && i > 0 && s > o.skip[0] && s < o.skip[1]) continue;
      if (o.south && i === 0 && (b === 1 || b === 2)) { if (q < 0) f.group(c, 1, 3.9, 0, 0.65, 3.4, { t: 0, panes: [b === 1 ? 4 : 3, 2], lit: true }); continue; }
      if (o.south && i === 1 && (b === 1 || b === 2)) { f.group(s, 1, 1.25, 0, FL[1] + 0.15, FL[1] + 2.8, { t: 0, panes: [1, 2] }); continue; }
      f.group(s, 1, 1.3, 0, FL[i] + 1.1, FL[i] + 2.85, { t: 0, panes: [2, 1] });
    }
  }
  f.then(() => {
    if (k.detail < 2) for (let b = 0; b <= bays; b++) k.wbox('stone', w, Math.max(-0.16, b * P - 0.28), Math.min(L + 0.16, b * P + 0.28), gs(Math.min(L, b * P)) - 0.4, 23.95, 0, 0.16, PALE, 'kb');
    k.wbox('stone', w, 0, L, 20.75, 20.95, 0, 0.1, PALE, 'k');
  });
  f.done();
  if (!o.south) return;
  const a = P - 0.5, b = 3 * P + 0.5; k.wbox('stone', w, a, b, FL[1] - 0.15, FL[1] + 0.08, 0, 1.5, PALE, 'k'); rail(k, w, a, b, FL[1] + 0.08, 1.0, 1.42, 0xa7a397, 2); // long balcony over the door
  if (k.detail === 0) for (let s = a; s <= b; s += 0.16) k.wbox('metal', w, s - 0.012, s + 0.012, FL[1] + 0.1, FL[1] + 1.03, 1.41, 1.43, 0xa7a397, 'kbt');
  k.wbox('stone', w, P - 0.2, 2 * P + 0.4, -0.6, 0.62, 0, 2.6, 0xaaa79f, 'k'); for (let i = 0; i < 4; i++) k.wbox('stone', w, P + 0.3, 2 * P - 0.6, -0.6, 0.62 - 0.15 * (i + 1), 2.6 + i * 0.35, 2.6 + (i + 1) * 0.35, 0xaaa79f, 'k'); // door landing and steps
  for (const [c, d] of [[2 * P + 0.5, 3 * P + 1.2], [0.5, P - 0.4]]) { k.wbox('stone', w, c, d, -0.6, 0.75, 1.0, 2.6, 0xaeaaa0, 'k'); if (k.detail < 2) k.wbox('plant', w, c + 0.15, d - 0.15, 0.7, 1.25, 1.1, 2.5, 0x5f7650, 'kb'); }
}

function roof(k: HallKit): void {
  const r = R, o: UV[] = [[r.u0, r.v1], [r.u1, r.v1], [r.u1, r.v0], [r.u0, r.v0]];
  k.hpoly('stone', o, [], r.y1, ROOF); for (const { w, len } of edges(o)) k.panel('stone', w, 0, len, r.y0, r.y1, 0, PALE);
  k.hpoly('stone', o, [rect(W + 0.2, E - 0.2, N + 0.2, S - 0.2)], r.y0, SOFFIT, true);
  if (k.detail === 0) { // coffers between the beams of the overhang
    const coffer = (u: number, v: number, a: number): void => { k.hpoly('stone', rect(u - a, u + a, v - a, v + a), [], r.y0 - 0.012, COFFER, true); k.hpoly('stone', rect(u - a * 0.6, u + a * 0.6, v - a * 0.6, v + a * 0.6), [], r.y0 - 0.05, tint(SOFFIT, 0.86), true); k.hpoly('stone', rect(u - a * 0.22, u + a * 0.22, v - a * 0.22, v + a * 0.22), [], r.y0 - 0.07, COFFER, true); };
    for (let i = 0; i < 33; i++) for (const u of [W - 1.05, E + 1.0]) { const v = N + ((i + 0.5) * (S - N)) / 33; coffer(u, v, 0.78); }
    for (let i = 0; i < 12; i++) for (const v of [N - 1.1, S + 1.05]) coffer(W + ((i + 0.5) * (E - W)) / 12, v, 0.78);
  }
  if (k.detail < 2) { for (let b = 0; b <= 11; b++) for (const [u0, u1] of [[r.u0 + 0.15, W], [E, r.u1 - 0.15]]) { const v = N + (b * (S - N)) / 11; k.box('stone', u0, u1, r.y0 - 0.28, r.y0, v - 0.2, v + 0.2, SOFFIT, 't'); } for (let b = 0; b <= 4; b++) for (const [v0, v1] of [[r.v0 + 0.15, N], [S, r.v1 - 0.15]]) { const u = W + (b * (E - W)) / 4; k.box('stone', u - 0.2, u + 0.2, r.y0 - 0.28, r.y0, v0, v1, SOFFIT, 't'); } }
  plant(k, -3.9, 8.9, -28.3, 25, r.y1, 28.25, HOUSE, 1.9);
  if (k.detail < 2) { for (const v of [-18, -14, -6, -1, 4, 9, 14, 19]) k.column('metal', 7, v, 28.2, 29.9, 0.22, 0.22, 0xa9adad, 8); plant(k, -8.8, -6.4, -5, 1, r.y1, 25.5, 0xb3b5b3); plant(k, -8.4, -6.2, 8, 13, r.y1, 26, 0xa7aaa9); plant(k, 11, 14.5, -20, -17, r.y1, 25.6, 0xb0b2b0); plant(k, 10.5, 14.5, -3, 0, r.y1, 25.5, 0xb0b2b0); plant(k, 6, 9, 26, 29, r.y1, 26.2, 0xb0b2b0); }
}

function westBay(k: HallKit, g: Ground): void {
  const { u0, v0, v1 } = B, open = 3.6, w: WallRef = { p0: [u0, v0], dir: DIR.W }, L = v1 - v0;
  for (const y of FL.slice(2)) k.box('stone', u0 - 0.35, W, y - 0.42, y + (y > 20 ? 0.15 : 0), v0, v1, PALE);
  for (const y of FL.slice(2, 5)) {
    const c = y + H - 0.42, f: WallRef = { p0: [u0 + 0.05, v0 + open], dir: DIR.W }; k.alwaysLit = 'mixed';
    curtain(k, f, 0, L - open - 0.3, y, c, 1.25, 1.2, GLASS, { lit: true, t: 0.1 }); curtain(k, { p0: [W, v0 + open], dir: DIR.N }, 0, W - u0 - 0.05, y, c, 1.3, 1.2, GLASS, { lit: true, t: 0.1 }); k.alwaysLit = false;
    k.box('stone', u0, u0 + 0.7, y, c, v0 + 0.5, v0 + 1.2, PALE, 'bt'); rail(k, w, 0, open, y, 1.1, 0.28, RAIL, 8); rail(k, { p0: [W, v0], dir: DIR.N }, 0, W - u0 + 0.28, y, 1.1, 0, RAIL, 8);
  }
  k.box('stone', u0, W, FL[2] - 0.42, FL[5], v1 - 0.3, v1, WALL, 'bt'); rail(k, w, 0, L, FL[5] + 0.15, 1.0, 0.28, RAIL, 5);
  const b = g(u0, v0 + 2) - 0.5; k.box('stone', u0, u0 + 0.9, b, FL[2] - 0.4, v0 + 0.4, v0 + 1.3, WALL, 'bt'); k.box('stone', u0, W, g(u0, v1) - 0.5, FL[2] - 0.4, v1 - 0.35, v1, WALL, 'bt'); k.column('stone', u0 + 0.6, v0 + L * 0.52, b, FL[2] - 0.42, 0.34, 0.34, PALE, 14);
  const d: WallRef = { p0: [W, v0], dir: DIR.W }, y = g(W, -8) + 0.02; k.wbox('stone', d, 1.0, 3.4, y, y + 2.5, 0, 0.05, 0x393733, 'k'); if (k.detail < 2) { k.wbox('stone', d, 5.6, 9.0, y + 1.0, y + 2.3, 0, 0.06, 0x2f2d2a, 'k'); k.wbox('stone', d, 5.75, 8.85, y + 1.12, y + 2.18, 0.06, 0.07, 0xbfc2bd, 'k'); }
}

const hall: Landmark = {
  id: 'mccone-hall',
  name: 'McCone Hall',
  replaces: ['w24025437'],
  views: [{ name: 'McCone Hall from the south-west', pos: at(-26, 2.6, 66), target: at(0, 11, 20) }],
  clearProps: [{ x: F.x(5, S + 2), z: F.z(5, S + 2), r: 2 }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE, m = B.v0 - N, n = B.v1 - N;
    const lod = buildLevels('mccone-hall', F, 40, hallMaterials(ctx), (k) => { side(k, [W, S], DIR.S, 4, g, { south: true }); side(k, [E, N], DIR.N, 4, g); side(k, [W, N], DIR.W, 11, g, { skip: [m, n] }); side(k, [E, S], DIR.E, 11, g); roof(k); westBay(k, g); }, 65, 210);
    const s = new Solids(ctx, new HallKit(F)), P = (E - W) / 4;
    s.box(W, E, N, S, -1.5, 24); s.box(R.u0, R.u1, R.v0, R.v1, R.y0, R.y1); s.box(-3.9, 8.9, -28.3, 25, R.y1, 28.25); s.box(B.u0 - 0.35, W, B.v0, B.v1, FL[2] - 0.42, FL[5] + 0.15);
    s.box(B.u0, W, B.v1 - 0.35, B.v1, 2, FL[2]); s.box(B.u0, B.u0 + 0.9, B.v0 + 0.4, B.v0 + 1.3, 2, FL[2]); s.post(B.u0 + 0.6, B.v0 + (B.v1 - B.v0) * 0.52, 0.36, 2, FL[2]);
    s.box(W + P - 0.2, W + 2 * P + 0.4, S, S + 2.62, -1, 0.62); for (let i = 0; i < 4; i++) s.box(W + P + 0.3, W + 2 * P - 0.6, S + 2.55 + i * 0.35, S + 2.6 + (i + 1) * 0.35, -1, 0.62 - 0.15 * (i + 1));
    for (const [a, b] of [[2 * P + 0.5, 3 * P + 1.2], [0.5, P - 0.4]]) s.box(W + a, W + b, S + 1, S + 2.6, -1, 0.8); s.box(W + P - 0.5, W + 3 * P + 0.5, S, S + 1.5, FL[1] - 0.15, FL[1] + 0.08);
    ctx.addLamp(F.x(B.u0 + 2.6, -6), BASE + 7.6, F.z(B.u0 + 2.6, -6), { intensity: 0.8 }); ctx.addLamp(F.x(W + 1.5 * P, S + 1), BASE + 3.9, F.z(W + 1.5 * P, S + 1), { intensity: 0.6 });
    return lod as THREE.Object3D;
  },
};

export default hall;
