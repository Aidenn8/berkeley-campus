/**
 * Hearst Field Annex: four sheds of pale ribbed metal round a lawn, with yellow window frames, low gables, and corrugated verandahs hung from tall
 * steel posts; doors B and C on the lane to the east, the former film theatre (A) at the south end with its wide yellow front and concrete ramp.
 *
 * Sources, all looked at:
 * - Campus access page (dac.berkeley.edu, "Hearst Field Annex"): built 1999, a complex of metal-frame buildings; its five photographs: the lane with
 *   the gable of C, the concrete posts with lamps and the long wall with its sunshades; the entrances A, B, C and the verandah on the lawn (D).
 * - Every roof and verandah (eaves 5.0, 3.9 and 6.4, ridges 7.15, 6.3 and 8.6, verandahs 3.6 falling to 3.1), the tall posts every 5.1 m, the gaps
 *   and the slightly turned axes: USGS lidar 2021; NAIP aerial; outlines: OpenStreetMap.
 * - Windows on the verandah come in threes between purple doors, measured on the photograph; on the sides not photographed they go on evenly.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, lettering, type UV, type V3, type WallRef } from '../halls/kit';
import { along, tube } from '../newer/parts';
import { Face, crown, crownWall, envelope, layRoof, pE, pN, pS, pW, rect, roofSolids, type Wing } from '../north/parts';
import { patterned } from '../north/pattern';

const BASE = 88.59;
const F = new Frame(-28.1204, 291.8441, (-10.809 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const METAL = 0xb4b8b8, ROOF = 0xb9bec3, EDGE = 0xa2a8ac, YELLOW = 0xc0a040, PURPLE = 0x4a4767, POST = 0x858d93, DARK = 0x596068, CONC = 0xa9a69c, SIGN = 0x3d4249;

/** Ribs of the wall sheets, about 0.3 m apart, with a seam every third. */
const RIBS = /* glsl */ `
  float rx = ps / 0.305, fx = fract(rx);
  float near = 1.0 - smoothstep(0.015, 0.09, px);
  float rib = smoothstep(0.0, 0.1, fx) * (1.0 - smoothstep(0.22, 0.32, fx));
  float lay = 0.95 + 0.13 * rib - 0.3 * smoothstep(0.28, 0.33, fx) * (1.0 - smoothstep(0.36, 0.44, fx)) - 0.14 * (1.0 - smoothstep(0.0, 0.05, abs(fract(rx / 3.0) - 0.5)));
  diffuseColor.rgb *= mix(0.97, lay, near) * (0.97 + 0.05 * sin(ps * 0.6 + sin(py * 0.9)));
`;

interface Shed { u: number; v: number; deg: number; axis: 'u' | 'v'; l0: number; l1: number; w: number; eave: number; sl: number; wall?: number }
/** In the order of their letters: the theatre, the east shed, the north shed, the long west shed. `wall`: the end wall stands back under the roof. */
const A: Shed = { u: 31.45, v: 40.45, deg: -6.04, axis: 'u', l0: -19.3, l1: 20.1, w: 8.9, eave: 6.42, sl: 0.245, wall: 17.9 };
const B: Shed = { u: 37.95, v: 6.4, deg: -5.8, axis: 'v', l0: -22.6, l1: 22.6, w: 8.75, eave: 3.95, sl: 0.265 };
const C: Shed = { u: 26.1, v: -27.9, deg: -0.6, axis: 'u', l0: -15.6, l1: 15.4, w: 8.95, eave: 3.95, sl: 0.26 };
const D: Shed = { u: -0.1, v: -0.75, deg: -0.79, axis: 'v', l0: -38.6, l1: 38.3, w: 9.0, eave: 5.02, sl: 0.24 };
type Ground = (u: number, v: number) => number;
type Item = [s: number, kind: 'w' | 'W' | 'd' | 's'];

const wingOf = (b: Shed): Wing[] => [b.axis === 'v'
  ? { poly: rect(-b.w, b.w, b.l0, b.l1), planes: [pW(-b.w, b.eave, b.sl), pE(b.w, b.eave, b.sl)] }
  : { poly: rect(b.l0, b.l1, -b.w, b.w), planes: [pN(-b.w, b.eave, b.sl), pS(b.w, b.eave, b.sl)] }];
/** Corners of the walls: south-west, south-east, north-east, north-west. */
const cornersOf = (b: Shed): UV[] => { const w = b.w - 0.12, l0 = b.l0 + 0.06, l1 = b.wall ?? b.l1 - 0.06; return b.axis === 'v' ? [[-w, l1], [w, l1], [w, l0], [-w, l0]] : [[l0, w], [l1, w], [l1, -w], [l0, -w]]; };
/** Windows every `p` metres. */
const run = (from: number, to: number, p = 3.1, kind: 'w' | 's' = 'w'): Item[] => Array.from({ length: Math.floor((to - from) / p) + 1 }, (_, i): Item => [from + i * p, kind]);

function shed(k: HallKit, g: Ground, b: Shed, sides: Item[][], extra?: (f: Face, i: number, y: number) => void): void {
  const roof = wingOf(b), q = cornersOf(b), near = k.detail < 2;
  q.forEach((a, i) => {
    const e = q[(i + 1) % 4], len = Math.hypot(e[0] - a[0], e[1] - a[1]), w: WallRef = { p0: a, dir: [(e[0] - a[0]) / len, (e[1] - a[1]) / len] }, gs = (s: number): number => g(...k.up2(...along(w, s, 0.4))), y = gs(len / 2);
    const c = crown(roof, a, e, 0.1), f = new Face(k, w, len, [{ y0: Math.min(gs(0.5), gs(len - 0.5)) - 0.6, y1: c.top, color: METAL, mat: 'stucco' }], { frame: YELLOW, depth: 0.07, blinds: 0.35, blindColor: 0xb9b4a8, ground: (s) => gs(s) });
    for (const [s, kind] of sides[i] ?? []) {
      const h = gs(s);
      if (kind === 'd') { f.open({ s0: s - 0.5, s1: s + 0.5, y0: h + 0.04, y1: h + 2.12, fill: 'door', doorColor: PURPLE }); f.then(() => { if (k.detail === 0) k.panel('glassDark', w, s - 0.24, s + 0.24, h + 1.15, h + 1.8, -0.03, 0x2c3033); }); continue; }
      f.group(s, 1, kind === 'W' ? 1.3 : 0.86, 0, h + 1, h + 2.35, { panes: [1, 2], t: 0.07, trim: YELLOW, out: 0.03 });
      if (kind === 's') f.then(() => { if (near) k.wbox('metal', w, s - 0.75, s + 0.75, h + 2.78, h + 2.83, 0.05, 0.7, EDGE, ''); });
    }
    extra?.(f, i, y); f.done(); crownWall(k, w, c, METAL, undefined, 'stucco');
    if (near) k.wbox('stone', w, 0, len, Math.min(gs(0.5), gs(len - 0.5)) - 0.6, Math.min(gs(0.5), gs(len - 0.5)) + 0.08, 0, 0.04, CONC, 'kb');
  });
  layRoof(k, roof, envelope(roof), { color: ROOF, lay: 'seam', pitch: 0.75, fascia: 0.16, fasciaColor: EDGE, soffitColor: 0x8f959a });
}

/** Verandah along a wall (in the coordinates of its shed): sheet falling outwards from y0 to y1, tall posts with stays, concrete floor. */
function verandah(k: HallKit, g: Ground, w: WallRef, s0: number, s1: number, d: number, p = 5.15, y0 = 3.62, y1 = 3.1): void {
  const P = (s: number, o: number, y: number): V3 => { const [a, b] = along(w, s, o); return [a, y, b]; }, n = k.detail === 2 ? 1 : Math.ceil((s1 - s0) / 12);
  k.upPoly('stone', [P(s0, 0, y0), P(s1, 0, y0), P(s1, d, y1), P(s0, d, y1)], ROOF); k.quad('stone', P(s0, 0, y0 - 0.07), P(s0, d, y1 - 0.07), P(s1, d, y1 - 0.07), P(s1, 0, y0 - 0.07), 0x777d81);
  k.wbox('stone', w, s0, s1, y1 - 0.2, y1 - 0.02, d - 0.06, d + 0.02, DARK, ''); for (const s of [s0, s1 - 0.06]) k.quad('stone', P(s, 0, y0 - 0.2), P(s, d, y1 - 0.2), P(s, d, y1), P(s, 0, y0), DARK), k.quad('stone', P(s, d, y1 - 0.2), P(s, 0, y0 - 0.2), P(s, 0, y0), P(s, d, y1), DARK);
  if (k.detail < 2) for (let i = 0; i < n; i++) { const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, G = (s: number, o: number): V3 => { const [x, z] = along(w, s, o); return [x, g(...k.up2(x, z)) + 0.05, z]; }; k.upPoly('stone', [G(a, 0), G(b, 0), G(b, d), G(a, d)], 0xaaa79e); }
  for (const s of posts(s0, s1, p)) { const [x, z] = along(w, s, d + 0.1), y = g(...k.up2(x, z)); if (k.detail === 2) continue; k.box('metal', x - 0.1, x + 0.1, y - 0.3, 5, z - 0.1, z + 0.1, POST, 'b'); const [x1, z1] = along(w, s, 0.5); tube(k, [x, 4.9, z], [x1, y0 - 0.1, z1], 0.045, k.detail ? 3 : 4, EDGE); }
}
const posts = (s0: number, s1: number, p: number): number[] => { const n = Math.max(1, Math.round((s1 - s0 - 0.6) / p)); return Array.from({ length: n + 1 }, (_, i) => s0 + 0.3 + ((s1 - s0 - 0.6) * i) / n); };

/** Yellow glazed front: a row of lights over doors and side lights. */
function front(k: HallKit, w: WallRef, sc: number, y: number, cols: number[], doors: number[], h0: number, h1: number): void {
  const L = cols.reduce((a, b) => a + b, 0), o = 0.05; let s = sc - L / 2; k.wbox('stone', w, s - 0.09, s + L + 0.09, y, y + h1 + 0.09, 0, o, YELLOW, 'k');
  cols.forEach((c, i) => { const a = s + 0.04, b = s + c - 0.04, d = doors.includes(i); k.alwaysLit = 'mixed'; k.panel('glass', w, a, b, y + h0 + 0.05, y + h1 - 0.02, o + 0.01, 0xffffff); if (k.detail === 2 || d) k.panel('glass', w, a + (d ? 0.07 : 0), b - (d ? 0.07 : 0), y + (d ? 0.3 : 0.08), y + h0 - (d ? 0.12 : 0.05), o + 0.01, 0xffffff); else for (let j = 0; j < 3; j++) k.panel('glass', w, a, b, y + 0.08 + (j * (h0 - 0.08)) / 3, y + 0.03 + ((j + 1) * (h0 - 0.08)) / 3, o + 0.01, 0xffffff); k.alwaysLit = false; s += c; });
}

const barnLamp = (k: HallKit, w: WallRef, s: number, y: number): void => { if (k.detail === 2) return; k.wbox('metal', w, s - 0.03, s + 0.03, y + 0.22, y + 0.28, 0, 0.5, 0xb9bcb8, 'k'); const [u, v] = along(w, s, 0.5); k.column('metal', u, v, y, y + 0.14, 0.24, 0.08, 0xb9bcb8, k.detail ? 6 : 12); k.column('metal', u, v, y + 0.14, y + 0.3, 0.08, 0.06, 0xb9bcb8, 6); };
const plate = (k: HallKit, w: WallRef, s: number, y: number, t: string): void => { if (k.detail === 2) return; k.wbox('metal', w, s - 0.22, s + 0.22, y, y + 0.46, 0, 0.04, SIGN, 'k'); lettering(k, w, s, y + 0.1, t, 0.26, 0xd9dad5, 0.045, 0.2); };

const DOOR_B = 24.3, RAMP: [number, number, number, number, number, number][] = [[20.6, 20.85, -5.2, 6.4, 1.95, 1.95], [22.7, 22.95, -6.8, 6.4, 1.2, 1.9], [17.9, 22.95, 6.4, 6.65, 1.95, 1.95]];
/** Concrete posts with a lamp on them along the lane. */
const BOLLARDS: UV[] = Array.from({ length: 11 }, (_, i): UV => [48.6 + i * 0.42, -30 + i * 5.5]).filter(([, v]) => Math.abs(v - 3.5) > 2.4);

function make(k: HallKit, g: Ground): void {
  k.sub(A.u, A.v, A.deg, () => {
    const e: WallRef = { p0: [A.wall!, A.w - 0.12], dir: [0, -1] }, y = g(...k.up2(19.5, 0));
    shed(k, g, A, [run(3, 36, 5.2), [[2.2, 'w']], run(4, 20, 5.2), []]); front(k, e, 8.6, y + 0.02, [0.75, 0.85, 0.85, 0.9, 0.9, 0.95, 0.95, 0.75], [1, 2, 5, 6], 2.15, 2.95); for (const s of [3.2, 13.6]) barnLamp(k, e, s, y + 3.35); plate(k, e, 16.1, y + 1.3, 'A'); if (k.detail < 2) { k.wbox('metal', e, 13.1, 14.3, y + 0.9, y + 2.2, 0, 0.06, 0x9b9d98, 'k'); lettering(k, e, 16.1, y + 2.0, 'ANNEX', 0.13, 0x55595c, 0.03, 0.2); }
    for (const v of [-8.4, 8.4]) k.box('metal', A.l1 - 0.35, A.l1 - 0.13, g(...k.up2(20, v)) - 0.3, A.eave + 0.05, v - 0.11, v + 0.11, DARK, 'b');
    for (const [a, b, c, d, t0, t1] of RAMP) { const q = (u: number, h: number, v: number): V3 => [u, h, v]; if (t0 === t1) { k.box('stone', a, b, -0.2, t0, c, d, CONC, 'b'); continue; } k.quad('stone', q(b, -0.2, d), q(b, -0.2, c), q(b, t0, c), q(b, t1, d), CONC); k.quad('stone', q(a, -0.2, c), q(a, -0.2, d), q(a, t1, d), q(a, t0, c), CONC); k.quad('stone', q(b, -0.2, c), q(a, -0.2, c), q(a, t0, c), q(b, t0, c), CONC); k.upPoly('stone', [q(a, t0, c), q(b, t0, c), q(b, t1, d), q(a, t1, d)], 0xb9b6ab); }
    verandah(k, g, { p0: [1.6, -A.w + 0.12], dir: [-1, 0] }, 0, 20, 2.5);
  });
  k.sub(B.u, B.v, B.deg, () => {
    const e: WallRef = { p0: [B.w - 0.12, B.l1 - 0.06], dir: [0, -1] }, L = B.l1 - B.l0 - 0.12;
    const v = B.l1 - 0.06 - DOOR_B, yb = g(...k.up2(B.w + 0.2, v)) + 0.03;
    shed(k, g, B, [[], [...run(2.6, 17, 3.1, 's'), ...run(L - 16.3, L - 2, 3.1, 's')], [], run(3, L - 2, 3.4)], (f, i) => { if (i === 1) f.open({ s0: DOOR_B - 1.9, s1: DOOR_B + 1.9, y0: yb, y1: 3.2, fill: 'none', depth: 3.2 }); });
    const y = yb, back: WallRef = { p0: [B.w - 3.25, v + 1.9], dir: [0, -1] }; front(k, back, 1.9, y + 0.03, [0.75, 0.95, 0.95, 0.95], [1, 2], 2.15, 2.75); plate(k, e, DOOR_B + 2.5, y + 1.45, 'B'); for (const s of [-2.35, 2.5]) jar(k, e, DOOR_B + s, y + 2.5);
    // concrete walk from the recess to the path along the lane
    for (let u = B.w - 3.3; u < B.w + 7 && k.detail < 2; u += 2.06) { const P = (a: number, c: number): V3 => [a, Math.max(g(...k.up2(a, c)), a < B.w ? y - 0.05 : -9) + 0.05, c]; k.upPoly('stone', [P(u, v + 1.85), P(u + 2.06, v + 1.85), P(u + 2.06, v - 1.85), P(u, v - 1.85)], 0xb3b0a6); }
  });
  k.sub(C.u, C.v, C.deg, () => {
    const e: WallRef = { p0: [C.l1 - 0.06, C.w - 0.12], dir: [0, -1] }, y = g(...k.up2(16, 0)); shed(k, g, C, [run(3, 12, 3.4), [[5.5, 'W'], [12.2, 'W']], run(3, 29, 3.4), []]); front(k, e, 8.85, y + 0.02, [0.52, 0.85, 0.85, 0.52], [1, 2], 2.1, 2.66); for (const s of [6.6, 11.1]) jar(k, e, s, y + 2.25); plate(k, e, 1.2, y + 1.45, 'C');
    verandah(k, g, e, 5.1, 12.6, 2.3, 7, y + 3.3, y + 2.95); verandah(k, g, { p0: [-15.8, C.w - 0.12], dir: [1, 0] }, 0, 31, 2.45, 5.15);
  });
  k.sub(D.u, D.v, D.deg, () => {
    const L = D.l1 - D.l0 - 0.12, e: Item[] = []; for (let s = 2.4; s < L - 1; s += 10) { e.push([s, 'd']); for (const q of [2.1, 4.9, 7.6]) if (s + q < L - 0.8) e.push([s + q, 'w']); } shed(k, g, D, [[[5, 'W'], [12.6, 'W']], e, [[5, 'W'], [12.6, 'W']], run(3, L - 2, 3.4)]);
    const w: WallRef = { p0: [D.w - 0.12, D.l1 - 0.06], dir: [0, -1] }; verandah(k, g, w, 0, L, 2.7); for (let s = 4.6; s < L; s += 10) jar(k, w, s - 3.1 < 0 ? 0.8 : s - 3.1, 2.75);
  });
  for (const [u, v] of BOLLARDS) { const y = g(u, v); k.box('stone', u - 0.21, u + 0.21, y - 0.2, y + 0.86, v - 0.21, v + 0.21, 0xb0ab9d, 'b'); if (k.detail === 2) continue; k.box('stone', u - 0.24, u + 0.24, y + 0.86, y + 0.98, v - 0.24, v + 0.24, 0xbab5a7, 'b'); k.alwaysLit = true; k.column('glass', u, v, y + 0.98, y + 1.2, 0.07, 0.06, 0xffffff, 6); k.alwaysLit = false; k.column('metal', u, v, y + 1.2, y + 1.25, 0.08, 0.03, EDGE, 6); }
}
function jar(k: HallKit, w: WallRef, s: number, y: number): void { if (k.detail === 2) return; const [u, v] = along(w, s, 0.12); k.wbox('metal', w, s - 0.06, s + 0.06, y + 0.16, y + 0.26, 0, 0.2, 0xb9bcb8, 'k'); k.alwaysLit = true; k.column('glass', u, v, y - 0.08, y + 0.16, 0.05, 0.065, 0xffffff, 6); k.alwaysLit = false; }

const hall: Landmark = {
  id: 'hearst-field-annex',
  name: 'Hearst Field Annex',
  replaces: ['w24025031', 'w24025032', 'w314522129', 'w314522130'],
  views: [{ name: 'Hearst Field Annex, the lawn', pos: at(17, 2.2, 28), target: at(9.5, 2.4, 0) }, { name: 'Hearst Field Annex, the lane', pos: at(54, 2.3, -37), target: at(47, 2.6, -8) }],
  // the walk to door B
  clearProps: [47.5, 50, 52.5].map((u) => ({ x: F.x(u, 3.5), z: F.z(u, 3.5), r: 2 })),
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE, lod = buildLevels('hearst-field-annex', F, 60, patterned(ctx, F, 'annex ribs', RIBS), (k) => make(k, g), 70, 200);
    const kit = new HallKit(F), s = new Solids(ctx, kit), walk = new HallKit(F);
    const inside = (b: Shed, fn: () => void): void => kit.sub(b.u, b.v, b.deg, () => walk.sub(b.u, b.v, b.deg, fn)), awning = (w: WallRef, s0: number, s1: number, d: number, p = 5.15): void => { const [a, b] = [along(w, s0, 0), along(w, s1, d)]; s.box(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1]), 3.1, 3.35); for (const q of posts(s0, s1, p)) { const [x, z] = along(w, q, d + 0.1); s.box(x - 0.1, x + 0.1, z - 0.1, z + 0.1, -0.2, 5); } };
    for (const b of [A, B, C, D]) inside(b, () => {
      const q = cornersOf(b), r = wingOf(b); roofSolids(s, walk, r, envelope(r), b.eave - 0.3, 0.3);
      if (b === B) { const v = B.l1 - 0.06 - DOOR_B, w = B.w - 0.12; s.box(-w, w - 3.2, q[3][1], q[1][1], -0.6, b.eave); s.box(w - 3.2, w, q[3][1], v - 1.9, -0.6, b.eave); s.box(w - 3.2, w, v + 1.9, q[1][1], -0.6, b.eave); s.box(w - 3.2, w, v - 1.9, v + 1.9, 3.2, b.eave); } else s.box(q[0][0], q[1][0], q[2][1], q[1][1], -0.6, b.eave);
      if (b === A) { for (const v of [-8.4, 8.4]) s.box(A.l1 - 0.35, A.l1 - 0.13, v - 0.11, v + 0.11, -0.2, A.eave); for (const [a, c, d, e, t0, t1] of RAMP) s.box(a, c, d, e, -0.2, (t0 + t1) / 2); awning({ p0: [1.6, -A.w + 0.12], dir: [-1, 0] }, 0, 20, 2.5); }
      if (b === C) { awning({ p0: [C.l1 - 0.06, C.w - 0.12], dir: [0, -1] }, 5.1, 12.6, 2.3, 7); awning({ p0: [-15.8, C.w - 0.12], dir: [1, 0] }, 0, 31, 2.45); }
      if (b === D) awning({ p0: [D.w - 0.12, D.l1 - 0.06], dir: [0, -1] }, 0, D.l1 - D.l0 - 0.12, 2.7);
    });
    s.walk(walk, 'annex-roofs'); for (const [u, v] of BOLLARDS) { const y = g(u, v); s.box(u - 0.22, u + 0.22, v - 0.22, v + 0.22, y - 0.2, y + 1); }
    const lamp = (b: Shed, u: number, v: number, y: number): void => kit.sub(b.u, b.v, b.deg, () => { const [a, c] = kit.up2(u, v); ctx.addLamp(F.x(a, c), BASE + y, F.z(a, c), { intensity: 0.6 }); });
    lamp(A, A.wall! + 0.5, -4.8, 4.1); lamp(A, A.wall! + 0.5, 5.6, 4.1); lamp(B, B.w - 1.6, B.l1 - DOOR_B, 2.95); lamp(C, C.l1 + 1.1, 0, 3.1); for (const v of [-24, 0, 24]) lamp(D, D.w + 1.4, v, 2.95);
    return lod as THREE.Object3D;
  },
};

export default hall;
