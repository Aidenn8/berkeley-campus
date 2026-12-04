/**
 * Jean Gray Hargrove Music Library: a box hung with green slates whose upper walls lean inwards on two sides, with corner windows,
 * screens of dark wooden slats, a concrete wall carrying its name and an open concrete ground floor on the low side.
 *
 * Sources, all looked at:
 * - Campus access page (dac.berkeley.edu): the corner with the name, the east side from the south, the south side with its ground floor.
 * - Roof 14.4, parapets 14.8 to 15.9, plant room 16.3, the lean of the east and south walls: USGS lidar 2021; NAIP aerial.
 * The north side and the far half of the west side have no photograph and are kept plain.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, lettering, type UV, type V3, type WallRef } from '../halls/kit';
import { plant, roofDeck } from '../north/flat';
import { Face, rect } from '../north/parts';
import { patterned } from '../north/pattern';

const BASE = 93.1;
const F = new Frame(150.285, 176.95, (-13.437 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

/** Slates about 60 by 33 cm with cut corners, each of its own grey-green, and a dark joint every few metres. */
const SLATES = /* glsl */ `
  float row = floor(py / 0.33), fy = fract(py / 0.33), sx = ps / 0.6 + 0.5 * mod(row, 2.0), fx = fract(sx);
  float one = fract(sin(dot(vec2(floor(sx), row), vec2(127.1, 311.7))) * 43758.5453), near = 1.0 - smoothstep(0.03, 0.16, px);
  float cut = step(fy, 0.3 - 0.9 * min(fx, 1.0 - fx)), edge = max(max(step(fy, 0.07), step(fx, 0.035)), cut);
  float seam = (1.0 - smoothstep(0.03, 0.03 + px, abs(fract(ps / 3.3) * 3.3 - 1.65))) * 0.45;
  diffuseColor.rgb *= mix(0.94, (0.86 + 0.28 * one) * (1.0 - 0.38 * edge), near) * (1.0 - seam);
`;
const SLATE = 0x7b8a82, CONC = 0xaaa59b, SLAT = 0x42302b, FRAME = 0x4a3a35, STEEL = 0x8f9494, ROOF = 0x747880;
const W = -14.3, E = 14.9, N = -16.2, S = 17, BR = 9.6, TOP = 15.4, LEAN = 0.26, LOW = 3.1, IN = (TOP - BR) * LEAN;
const lean = (y: number): number => Math.max(0, y - BR) * LEAN;
type Ground = (u: number, v: number) => number;

/** One side: `off(y)` is how far it leans back at that height. */
class Side {
  constructor(readonly k: HallKit, readonly w: WallRef, readonly leans: boolean) {}
  p(s: number, y: number, o: number): V3 { const { p0, dir } = this.w, q = o - (this.leans ? lean(y) : 0); return [p0[0] + dir[0] * s - dir[1] * q, y, p0[1] + dir[1] * s + dir[0] * q]; }
  quad(m: 'glass' | 'stone' | 'stucco' | 'glassDark', a: number, b: number, y0: number, y1: number, o: number, c: number): void { this.k.quad(m, this.p(a, y0, o), this.p(b, y0, o), this.p(b, y1, o), this.p(a, y1, o), c); }
  /** Window over the slates in n lights. */
  pane(a: number, b: number, y0: number, y1: number, n: number, lit = true): void {
    const k = this.k; for (const [c, d] of y0 < BR && y1 > BR ? [[y0, BR], [BR, y1]] : [[y0, y1]]) { k.alwaysLit = lit ? 'mixed' : false; for (let i = 0; i < n; i++) this.quad('glass', a + (i * (b - a)) / n, a + ((i + 1) * (b - a)) / n, c, d, 0.03, 0xffffff); k.alwaysLit = false; if (k.detail < 2) for (let i = 0; i <= n; i++) { const s = a + (i * (b - a)) / n, t = i % n ? 0.035 : 0.07; this.quad('stone', s - t, s + t, c, d, 0.06, i % n ? STEEL : FRAME); } }
    if (k.detail < 2) { this.quad('stone', a, b, y0 - 0.07, y0 + 0.06, 0.08, FRAME); this.quad('stone', a, b, y1 - 0.06, y1 + 0.07, 0.08, FRAME); }
  }
  /** Screen of wooden slats standing off the wall. */
  slats(a: number, b: number, y0: number, y1: number, pitch = 0.3): void {
    const k = this.k; this.quad('stone', a, b, y0, Math.min(y1, Math.max(y0, BR)), 0.04, 0x2a2322); if (y1 > BR) this.quad('stone', a, b, Math.max(y0, BR), y1, 0.04, 0x2a2322); if (k.detail === 2) return;
    const n = Math.round((y1 - y0) / (k.detail ? pitch * 2.5 : pitch)); for (let i = 0; i <= n; i++) { const y = y0 + (i * (y1 - y0 - 0.08)) / n, q = this.leans ? lean(y) : 0; k.wbox('stone', this.w, a, b, y, y + (k.detail ? 0.2 : 0.09), 0.08 - q, 0.36 - q, SLAT, 'k'); }
  }
}

function make(k: HallKit, g: Ground): void {
  const we: WallRef = { p0: [E, S], dir: DIR.E }, ws: WallRef = { p0: [W, S], dir: DIR.S }, ww: WallRef = { p0: [W, N], dir: DIR.W }, wn: WallRef = { p0: [E, N], dir: DIR.N }, le = S - N, ls = E - W, o = { frame: FRAME, depth: 0.12 }, sl = (y0: number) => [{ y0, y1: BR, color: SLATE, mat: 'stucco' as const }];
  const e = new Side(k, we, true), s = new Side(k, ws, true), w = new Side(k, ww, false), n = new Side(k, wn, false);
  // east: name wall, long window, deep doorway, slit at the break
  const fe = new Face(k, we, le, sl(LOW - 0.6), o), G = g(E + 1, S - 21);
  fe.open({ s0: 0.15, s1: 5.2, y0: 5, y1: 8.85, panes: [3, 1], lit: true }); fe.open({ s0: 7.8, s1: 8.9, y0: 4.7, y1: 8.85, panes: [1, 2] }); fe.open({ s0: 15, s1: 17.8, y0: 5.8, y1: 6.5, panes: [2, 1] }); fe.open({ s0: 19.7, s1: 22.2, y0: G, y1: 8.85, fill: 'door', doorColor: 0x4d5350, depth: 1.8 });
  fe.open({ s0: 22.45, s1: le - 0.1, y0: 6, y1: 8.85, panes: [10, 1], lit: true }); fe.open({ s0: 10.9, s1: 27, y0: 9.0, y1: 9.45, panes: [9, 1] });
  fe.then(() => { e.slats(16.6, 17.8, 6.6, 8.3, 0.14); k.alwaysLit = true; k.wbox('glass', we, 20.1, 21.8, G + 0.02, G + 2.5, -1.78, -1.7, 0xffffff, 'k'); k.alwaysLit = false; if (k.detail < 2) for (const q of [20.02, 20.92, 21.8]) k.wbox('stone', we, q, q + 0.09, G, G + 2.55, -1.7, -1.64, 0x2b2c2c, 'k'); }); fe.done();
  k.wbox('stone', we, 22.5, le + 2.9, G - 1.4, 5.9, 0.12, 0.5, CONC, ''); lettering(k, we, 28.4, 5.25, 'JEAN GRAY HARGROVE MUSIC LIBRARY', 0.27, 0xd9d4c9, 0.52, 0.16); lettering(k, we, le + 2.1, 4.75, 'MMIII', 0.24, 0xd9d4c9, 0.52, 0.16);
  const q = (a: V3, b: V3, c: V3, d: V3): void => k.quad('stucco', a, b, c, d, SLATE); q(e.p(0, BR, 0), e.p(le, BR, 0), e.p(le, TOP, 0), e.p(IN, TOP, 0));
  e.slats(0, 10.2, 9.0, 12.4); e.pane(7.4, 10.2, 12.55, 14.5, 2); e.pane(29.2, le - 0.05, 9.95, 12.2, 4); e.slats(29.0, le, 12.35, 14.6); e.slats(25.6, 26.9, 9.7, 11.4, 0.14);
  // south: slates over an open concrete floor
  const fs = new Face(k, ws, ls, sl(LOW), o); fs.open({ s0: 0.15, s1: 4.8, y0: 4.7, y1: 6.3, panes: [4, 1], lit: true }); fs.open({ s0: 12.5, s1: 18.6, y0: 5, y1: 6.2, panes: [4, 1] }); fs.open({ s0: 25.3, s1: ls - 0.1, y0: 5, y1: 8.85, panes: [2, 1], lit: true }); fs.done();
  q(s.p(0, BR, 0), s.p(ls, BR, 0), s.p(ls - IN, TOP, 0), s.p(0, TOP, 0));
  s.slats(0, 6.6, 6.4, 8.7); s.slats(4.9, 6.4, 4.7, 6.3, 0.14); s.pane(0.05, 6.4, 8.85, 11.8, 5); s.slats(4.1, 6.4, 11.95, 14); s.slats(12.3, 19, 6.35, 8.2); s.pane(18, 20.9, 8.6, 11, 2); s.slats(18, 20.9, 11.1, 13.2); s.slats(25.3, ls, 9.0, 12.4);
  k.hpoly('stone', rect(W, E, S - 1.6, S), [], LOW, 0x8f8b82, true);
  const fl = new Face(k, { p0: [W, S - 1.6], dir: DIR.S }, ls, [{ y0: -0.6, y1: LOW, color: CONC, joints: { pitch: 2.4, dir: 'v' } }], { frame: STEEL, depth: 0.15, ground: (x) => g(W + x, S - 1) }); fl.open({ s0: 2, s1: 9.3, y0: 0.35, y1: 2.95, panes: [6, 2], lit: true }); fl.open({ s0: 13.8, s1: 17.4, y0: 0.6, y1: 2.95, panes: [3, 2], lit: true }); fl.done();
  for (const [p, d] of [[W, DIR.W], [E, DIR.E]] as [number, UV][]) k.wall({ p0: [p, d === DIR.W ? S - 1.6 : S], dir: d }, 1.6, LOW - 0.02, LOW, [], { color: SLATE, depth: 0.05 });
  // west and north
  const fw = new Face(k, ww, le, [{ y0: -0.6, y1: LOW, color: CONC, joints: { pitch: 2.4, dir: 'v' } }, ...sl(LOW)], o); fw.open({ s0: le - 5, s1: le - 0.1, y0: 4.7, y1: 6.3, panes: [4, 1], lit: true }); fw.open({ s0: le - 9, s1: le - 6.6, y0: 5, y1: 8.2, panes: [2, 1] }); fw.open({ s0: le - 24.6, s1: le - 17.4, y0: 5, y1: 8.85, panes: [4, 1] }); fw.done();
  q(w.p(0, BR, 0), w.p(le, BR, 0), w.p(le - IN, TOP, 0), w.p(0, TOP, 0)); w.slats(le - 5.2, le, 6.4, 8.7); w.pane(le - 3.2, le - 0.6, 8.85, 11.6, 2); w.pane(le - 8.4, le - 6.2, 8.6, 12.8, 2); w.slats(le - 25, le - 17, 9.0, 12);
  const fn = new Face(k, wn, ls, sl(1), o); fn.open({ s0: 0.1, s1: 5.2, y0: 6, y1: 8.85, panes: [4, 1], lit: true }); fn.open({ s0: 11, s1: 12.4, y0: 5.2, y1: 9.2, panes: [1, 3] }); fn.done(); q(n.p(0, BR, 0), n.p(ls, BR, 0), n.p(ls, TOP, 0), n.p(IN, TOP, 0)); n.pane(0.75, 2.6, 9.95, 12.2, 2);
  roofDeck(k, [[W, S - IN], [E - IN, S - IN], [E - IN, N], [W, N]], 14.4, TOP, ROOF, 0xb4b9b8, 0.3); plant(k, -0.7, 3.9, -5.8, 7.7, 14.4, 16.35, 0xc3c8c8, 0.4); if (k.detail < 2) plant(k, -6.1, -5, -4.5, -2, 14.4, 15.4, 0xa9968c, 0);
}

const hall: Landmark = {
  id: 'hargrove-library',
  name: 'Hargrove Music Library',
  replaces: ['w24025047'],
  views: [{ name: 'Hargrove Music Library from the plaza', pos: at(25, 6.4, -24), target: at(14, 8, -6) }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('hargrove-library', F, 28, patterned(ctx, F, 'hargrove slates', SLATES), (k) => make(k, g), 50, 150);
    const s = new Solids(ctx, new HallKit(F)); s.box(W, E, N, S - 1.6, -1, 14.4); s.box(W, E, S - 1.7, S, LOW, BR); s.box(W, E - 1, S - 1.7, S - 0.9, BR, 13.2); s.box(-0.7, 3.9, -5.8, 7.7, 14.4, 16.35); s.box(E + 0.12, E + 0.5, N - 2.9, S - 22.5, 2, 5.9);
    ctx.addLamp(F.x(E - 0.7, S - 21), BASE + 8.3, F.z(E - 0.7, S - 21), { intensity: 0.7 });
    return lod as THREE.Object3D;
  },
};

export default hall;
