/**
 * Wellman Hall (Agriculture Hall, John Galen Howard, 1912): granite block under a red tiled hip with a long copper skylight, and
 * on the south a round hall of two storeys behind the arched door, with its own conical roof and lantern.
 *
 * Sources, all looked at:
 * - Wikimedia Commons, "Berkeley Wellman Hall 01" to "04" (2014, round hall from the front, from the east and close up),
 *   "Wellman Hall.JPG" and "Wellman Hall (Berkeley, CA).JPG" (from the south-east and south-west, with the roofs).
 * - https://noehill.com/alameda/nat1982004653.asp and https://pcad.lib.washington.edu/building/614/ (architect, year, names).
 * - Eaves 13.5, skylight ridge 19.9, slopes and the circle of the round hall: USGS lidar 2021; roof colours: NAIP aerial.
 * No photograph of the north, west and east sides was found: their windows repeat the rhythm of the south front.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type UV, type V3 } from '../halls/kit';
import { archBand, envelope, gable, layRoof, pE, pN, pS, pW, plane, rect, roofSolids, tint, type Face, type Plane, type Wing } from '../north/parts';
import type { Box } from '../town/parts';
import { block, facet, ring, roundLettering } from '../campus/parts';

const BASE = 80.05;
const F = new Frame(-434.9816, -111.7041, (-16.316 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const GRANITE = 0xcbc4b8, PLINTH = 0xbeb7aa, BRONZE = 0x3d4b43, SASH = 0x5c665b, TILE = 0xb2664f, COPPER = 0x86aa9c, GLASS = 0xa3c2ba, JOINT = 0x9b958a;
const B: Box = [-25.3, 25.3, -14.3, 6.4], CU = -0.1, CV = 4.4, R = 10.0, EAVE = 13.45;

const fan = (r: number, n: number, a0 = -100, a1 = 100): UV[] => Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [CU + Math.sin(a) * r, CV + Math.cos(a) * r] as UV; });
const cone = (r: number, n: number, y: number, s: number, a0 = -100, a1 = 100): Plane[] => Array.from({ length: n }, (_, i) => { const a = ((a0 + ((a1 - a0) * (i + 0.5)) / n) * Math.PI) / 180, q = Math.cos(((a1 - a0) / n / 2) * (Math.PI / 180)); return plane(CU + Math.sin(a) * r * q, CV + Math.cos(a) * r * q, y, -Math.sin(a), -Math.cos(a), s); });
const ROOF: Wing[] = [
  { poly: rect(-26.25, 26.25, -15.25, 7.35), planes: [pW(-26.25, EAVE, 0.49), pE(26.25, EAVE, 0.49), pN(-15.25, EAVE, 0.49), pS(7.35, EAVE, 0.49)] },
  { poly: fan(11.0, 16), planes: cone(11.0, 16, EAVE + 0.05, 0.505) },
];
const LIGHT: Wing[] = [
  { poly: rect(-17.3, 17.3, -6.65, -1.35), planes: [pN(-6.65, 18.2, 0.64), pS(-1.35, 18.2, 0.64), pW(-17.3, 18.2, 0.64), pE(17.3, 18.2, 0.64)] },
  { poly: [[-2.75, -4], ...fan(2.65, 6, -90, 90).map(([u, v]): UV => [u, v - 0.4]), [2.55, -4]], planes: [pW(-2.75, 18.2, 0.64), pE(2.55, 18.2, 0.64), ...cone(2.65, 6, 18.2, 0.64, -90, 90).map((p) => ({ ...p, c: p.c + p.b * 0.4 }))] },
];

function body(k: HallKit, g: (u: number, v: number) => number): void {
  const sash = (f: Face, s: number, w = 1.7): void => {
    f.group(s, 1, w, 0, 4.85, 7.6, { panes: [2, 2], t: 0, sill: GRANITE }); f.group(s, 1, w, 0, 9.1, 11.7, { panes: [2, 2], t: 0, sill: GRANITE }); f.group(s, 1, w, 0, 1.75, 2.45, { panes: [2, 1], t: 0 });
  };
  const row = (f: Face, a: number, b: number, n: number): void => { for (let i = 0; i < n; i++) sash(f, a + ((b - a) * i) / (n - 1)); };
  const door = (f: Face, s: number): void => {
    f.open({ s0: s - 0.6, s1: s + 0.6, y0: 1.45, y1: 3.95, fill: 'door', doorColor: 0x5b3a28, depth: 0.3 });
    for (const e of [-0.5, 0.5]) f.open({ s0: s + e - 0.34, s1: s + e + 0.34, y0: 4.7, y1: 5.45 });
    for (const e of [-0.52, 0.52]) f.open({ s0: s + e - 0.42, s1: s + e + 0.42, y0: 6.75, y1: 9.3, arch: true });
    f.then((w) => {
      lettering(k, w, s, 5.95, 'WELLMAN HALL', 0.2, 0x8d867a, 0.02, 0.1, 45);
      if (k.detail < 2) archBand(k, { p0: [w.p0[0], w.p0[1] + 0.09], dir: w.dir }, s, 8.2, 8.75, 1.14, 1.4, 0.12, tint(GRANITE, 0.95));
      k.wbox('stone', w, s - 1.3, s + 1.3, 6.35, 6.6, 0, 0.22, GRANITE, 'k');
    });
  };
  block(k, B, [], {
    y0: -1.6, y1: 13.0, color: GRANITE, ground: g, face: { frame: SASH, depth: 0.3, blinds: 0.35, blindColor: 0xb9b7a6, shade: 1 },
    bands: (t) => [{ y0: -1.6, y1: 2.6, color: PLINTH, joints: { pitch: 0.84, block: 1.9, dark: 0.8, w: 0.02 } }, { y0: 2.6, y1: t, color: GRANITE, joints: { pitch: 0.62, block: 1.75, dark: 0.82, w: 0.02 } }],
    on: { S: (f) => { row(f, 1.7, 10.4, 4); row(f, 40.2, 48.9, 4); door(f, 13.8); door(f, 36.8); }, N: (f, l) => row(f, 2.2, l - 2.2, 15), E: (f, l) => row(f, 2.2, l - 2.2, 6), W: (f, l) => row(f, 2.2, l - 2.2, 6) },
  });
  ring(k, B, 2.55, 2.72, 0.1, GRANITE); ring(k, B, 8.2, 8.42, 0.1, GRANITE); ring(k, B, 11.95, 12.1, 0.06, GRANITE);
  ring(k, B, 13.0, 13.3, 0.82, BRONZE, { pitch: 0.95, block: [0.3, 0.16, 0.62] }); ring(k, B, 13.3, 13.5, 0.98, tint(BRONZE, 0.85));
}

function round(k: HallKit): void {
  const w9 = 2 * R * Math.tan((4.5 * Math.PI) / 180) + 0.004, step = k.detail === 2 ? 2 : 1;
  for (let i = -9; i <= 9; i += step) {
    const deg = i * 9 + (step === 2 ? 4.5 : 0), W = step === 2 ? 2 * R * Math.tan((9 * Math.PI) / 180) : w9, w = facet(CU, CV, R, deg, W), win = i % 2 === 0 || step === 2, m = W / 2, low = Math.abs(deg) > 30 && i % 4 === 0;
    if (Math.abs(i) > 8 && step === 1) { k.wall(w, W, 0, 13, [], { color: GRANITE }); continue; }
    if (step === 2) { k.wall(w, W, 0, 13, [{ s0: m - 1.45, s1: m - 0.1, y0: 8.8, y1: 10.95 }], { color: GRANITE }); continue; }
    const lower = low ? [{ s0: m - 0.6, s1: m + 0.6, y0: 3.75, y1: 5.15, panes: [1, 2] as [number, number], depth: 0.3 }] : [], door = Math.abs(i) < 1;
    k.wall(w, W, 0, 8.2, door ? [{ s0: m - 0.72, s1: m + 0.72, y0: 1.5, y1: 5.6, fill: 'none', depth: 0.02 }] : lower, { color: GRANITE, frameColor: SASH, blinds: 0.4, blindColor: 0xb9b7a6 });
    if (win) {
      k.wall(w, W, 8.2, 13, [{ s0: 0.1, s1: W - 0.1, y0: 8.8, y1: 10.95, panes: [1, 2], depth: 0.34 }], { color: GRANITE, frameColor: SASH, blinds: 0.5, blindColor: 0xb9b7a6 });
    } else {
      k.wall(w, W, 8.2, 13, [], { color: GRANITE });
      k.wbox('stone', w, 0.16, W - 0.16, 8.8, 10.72, 0, 0.07, tint(GRANITE, 1.03), 'k'); // pier with a moulded head
      k.wbox('stone', w, 0.06, W - 0.06, 10.72, 10.95, 0, 0.13, GRANITE, 'k');
      if (k.detail === 0) for (let j = 0; j < 5; j++) k.panel('stone', w, 0.32 + j * 0.22, 0.37 + j * 0.22, 9.0, 10.5, 0.08, JOINT);
    }
    if (k.detail > 0) continue;
    for (let j = 0, y = 3.35; y < 8.1; j++, y += 0.6) { // courses, every second one broken by a joint here
      if (!door && !(low && y > 3.7 && y < 5.2)) k.panel('stone', w, 0, W, y, y + 0.02, 0.008, JOINT);
      if (!door && !low && (i + j) % 2 === 0) k.panel('stone', w, m, m + 0.02, y - 0.6, y, 0.008, JOINT);
    }
    k.panel('stone', w, 0, W, 11.28, 11.31, 0.01, JOINT); k.panel('stone', w, 0, W, 12.15, 12.18, 0.01, JOINT);
  }
  const seg = k.detail === 0 ? 60 : k.detail === 1 ? 36 : 20, l = (p: [number, number][], c: number): void => k.lathe('stone', CU, 0, CV, p, c, seg);
  // battered foot of the wall, left open at the door
  const foot: [number, number][] = [[R + 0.5, 0.3], [R + 0.28, 2.4], [R + 0.34, 2.5], [R + 0.3, 2.68], [R + 0.02, 2.78]], fs = k.detail === 0 ? 4.5 : 9;
  const V = (a: number, [r, y]: [number, number]): V3 => [CU + Math.sin((a * Math.PI) / 180) * r, y, CV + Math.cos((a * Math.PI) / 180) * r];
  for (const e of [-1, 1]) for (let a = 12; a < 88; a += fs) for (let j = 0; j < 4; j++) { const [p, q] = e > 0 ? [a, a + fs] : [-a - fs, -a]; k.quad('stone', V(p, foot[j]), V(q, foot[j]), V(q, foot[j + 1]), V(p, foot[j + 1]), PLINTH); }
  l([[R + 0.02, 8.14], [R + 0.16, 8.22], [R + 0.18, 8.42], [R + 0.02, 8.5]], GRANITE);
  l([[R + 0.02, 12.4], [R + 0.14, 12.6], [R + 0.16, 12.78], [R + 0.02, 12.8]], GRANITE);
  l([[R, 12.95], [R + 0.85, 13.0], [R + 0.88, 13.2], [R + 1.02, 13.26], [R + 1.04, 13.52], [R + 0.9, 13.56]], BRONZE);
  if (k.detail === 0) for (let a = -76; a <= 76; a += 5.4) { const w = facet(CU, CV, R, a, 0.5); k.wbox('stone', w, 0.1, 0.4, 12.82, 12.97, 0, 0.72, tint(BRONZE, 1.15), 'k'); }
  roundLettering(k, CU, CV, R + 0.01, 0, 11.75, 'HARRY R. WELLMAN HALL', 0.42, 0x8b8478, 0.02);
  // the door: arch of long stones, half round light, wooden leaves
  const w = facet(CU, CV, R + 0.42, 0, 8), m = 4, y0 = 1.45, yc = 4.55;
  archBand(k, w, m, y0, yc, 1.2, 2.4, 1.2, GRANITE);
  if (k.detail < 2) {
    for (const e of [-1, 1]) k.wbox('stone', w, m + (e > 0 ? 1.16 : -2.75), m + (e > 0 ? 2.75 : -1.16), 0.6, 2.7, -1.2, 0.2, PLINTH, 'kb');
    const P = (s: number, y: number, o: number): [number, number, number] => [w.p0[0] + w.dir[0] * s - w.dir[1] * o, y, w.p0[1] + w.dir[1] * s + w.dir[0] * o];
    for (let i = 0; i <= 12; i++) { const a = (i * Math.PI) / 12, c = Math.cos(a), n = Math.sin(a), q = 0.028; k.poly('stone', [P(m + c * 1.35 + n * q, yc + n * 1.35 - c * q, 0.012), P(m + c * 2.38 + n * q, yc + n * 2.38 - c * q, 0.012), P(m + c * 2.38 - n * q, yc + n * 2.38 + c * q, 0.012), P(m + c * 1.35 - n * q, yc + n * 1.35 + c * q, 0.012)], JOINT); }
    if (k.detail === 0) for (const e of [-1, 1]) for (const y of [3.3, 3.95]) k.panel('stone', w, m + Math.min(e * 1.25, e * 2.38), m + Math.max(e * 1.25, e * 2.38), y, y + 0.05, 0.012, JOINT);
  }
  const d = facet(CU, CV, R + 0.03, 0, 4), half: [number, number][] = Array.from({ length: 11 }, (_, i) => [2 + Math.cos((i * Math.PI) / 10) * 1.2, 4.2 + Math.sin((i * Math.PI) / 10) * 1.2]);
  k.alwaysLit = true;
  gable(k, d, half, 0xffffff, 0.1, 'glass');
  k.panel('metal', d, 0.78, 3.22, 4.1, 4.28, 0.13, 0x7b8475);
  k.panel('wood', d, 0.78, 3.22, 1.5, 4.12, 0.1, 0x7a4426);
  for (const s of [1.0, 2.14]) k.panel('glass', d, s, s + 0.86, 1.95, 3.85, 0.12, 0xffffff, 1, { s0: 2, y0: 1 });
  k.alwaysLit = false;
  if (k.detail === 0) k.panel('metal', d, 1.985, 2.015, 1.55, 4.1, 0.125, 0x3a2416);
  k.box('stone', CU - 1.9, CU + 1.9, 1.0, 1.58, CV + R - 0.2, CV + R + 1.1, PLINTH);
}

function roof(k: HallKit): void {
  layRoof(k, ROOF, envelope(ROOF), { color: TILE, lay: 'seam', pitch: 0.42, fascia: 0, mat: 'tile' });
  layRoof(k, LIGHT, envelope(LIGHT), { color: GLASS, lay: 'seam', pitch: 0.9, fascia: 0.26, fasciaColor: COPPER, mat: 'metal' });
  // copper sides of the skylight, with louvres
  const side = (b: Box, skip: string): void => block(k, b, [], { y0: 15.5, y1: 18.0, color: tint(COPPER, 0.86), skip, on: {} });
  side([-17.0, 17.0, -6.35, -1.65], ''); side([-2.45, 2.25, -2, 4.0], 'NS');
  k.lathe('stone', CU, 15.5, CV - 0.4, [[2.35, 0], [2.35, 2.5]], tint(COPPER, 0.86), k.detail === 2 ? 12 : 24);
  if (k.detail === 0) { for (let a = -84; a <= 84; a += 12) { const w = facet(CU, CV - 0.4, 2.36, a, 0.36); k.panel('stone', w, 0, 0.36, 17.25, 17.85, 0.02, 0x49665c); } for (let u = -16.3; u < 16.5; u += 1.05) { k.panel('stone', { p0: [u, -1.65], dir: [1, 0] }, 0, 0.8, 17.2, 17.85, 0.02, 0x49665c); k.panel('stone', { p0: [u + 0.8, -6.35], dir: [-1, 0] }, 0, 0.8, 17.2, 17.85, 0.02, 0x49665c); } }
  for (const u of [-21.3, 23.1]) k.box('metal', u - 0.9, u + 0.9, 14, 16.1, -5, -3.2, 0xb9b8b2);
}

const circle = (u: number, v: number, r: number) => ({ x: F.x(u, v), z: F.z(u, v), r });

const hall: Landmark = {
  id: 'wellman-hall',
  name: 'Wellman Hall',
  replaces: ['w24025041'],
  views: [
    { name: 'Wellman Hall, the round hall', pos: at(-8, 1.8, 42), target: at(0, 7, 8) },
    { name: 'Wellman Hall from the south-east', pos: at(34, 1.6, 40), target: at(4, 8, 4) },
  ],
  clearTrees: [circle(0, 16, 3)],
  clearProps: [circle(0, 17, 4)],
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number): number => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('wellman-hall', F, 32, hallMaterials(ctx), (k) => { body(k, g); round(k); roof(k); });
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F, 1);
    roofSolids(s, walk, [ROOF[0]], envelope(ROOF), -1.6, 0.95);
    roofSolids(s, walk, LIGHT, envelope(LIGHT), 14, 0.2);
    s.prism([...fan(R + 0.3, 10)], 0, EAVE); s.prism(fan(11.0, 10), 13.0, EAVE);
    for (const e of [-1, 1]) s.box(CU + e * 2 - 0.75, CU + e * 2 + 0.75, CV + R - 0.4, CV + R + 0.55, 0, 6.8);
    s.box(CU - 1.9, CU + 1.9, CV + R - 0.2, CV + R + 1.1, 0.5, 1.58);
    s.walk(walk, 'wellman-walkable');
    return lod as THREE.Object3D;
  },
};

export default hall;
