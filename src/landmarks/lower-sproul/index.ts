/**
 * Lower Sproul Plaza and the stairs up to Upper Sproul, as laid out in 2012-2015.
 *
 * Facts
 * - Plan by CMG Landscape Architecture with Moore Ruble Yudell: site plan and photos on
 *   https://www.archdaily.com/804376 (looked at only, scaled on the OSM footprints of the buildings round it).
 * - The plaza lies twelve feet (3.6 m) below Upper Sproul. https://en.wikipedia.org/wiki/Sproul_Plaza
 * - The golden bear on its column: photos on Wikimedia Commons, Category:Lower Sproul Plaza; place from the 2021 lidar.
 *
 * Shape and size (plan frame of sproul-hall/frame.ts; heights in metres above sea level)
 * - Ground 79.7-80.0; stage of tan concrete 14.1 x 43.5 m with ochre bands every 2.4 m; pale bands running north to
 *   south, blue-grey ones every 7.3 m across them (2022-24 aerial image).
 * - Stairs from 80.0 at u -73.6 to 83.3 at u -57: steps in the middle, a zigzag ramp between wedge-shaped beds north of
 *   them, a narrow flight along the white wall of the student center; levels from the lidar ground.
 * - The four tree planters, the planting strip with its benches and the picnic tables stand where the plan, the aerial
 *   and the OSM benches put them. The tent on the stage in some aerial images is not part of the plaza.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import { TH, wx, wz } from '../sproul-hall/frame';
import { Model, Solids, assemble, southMats, type P3, type UV } from '../south/model';
import { Ground } from '../south/ground';
import { bed, flight, handrail, picnic, shrub, swords } from '../south/parts';
import { bear, bearColumn } from './bear';

export const STAGE = { u0: -130.85, u1: -116.75, v0: 3.3, v1: 46.8 };
export const STAIR = { u0: -73.6, u1: -57, v0: -2.6, v1: 1.0 };
/** Tree planters (tree positions from the lidar crowns). */
export const PLANTERS: UV[] = [[-129.6, 41.5], [-110.2, 40.7], [-129.5, 52.6], [-110.3, 52.9]];
export const BEAR: UV = [-126.8, 6.7];

const BASE = 0x9d9a94, LIGHT = 0xc9c7c1, DARK = 0x85847f, BAND = 0x7a7e85, PALE = 0xd9dbda, STEP = 0xbdbab2, NOSE = 0x8f8d86, KERB = 0xb8b4aa, STEEL = 0xb9bbbb;
const TAN = 0xc2b09b, OCHRE = 0xa38a6e, WOOD = 0xb5793f, REDWOOD = 0x9c5230, CORTEN = 0x7a4a33, MULCH = 0x5a4030;

const view = (name: string, u: number, v: number, y: number, tu: number, tv: number, ty: number): LandmarkView => ({ name, pos: [wx(u, v), y, wz(u, v)], target: [wx(tu, tv), ty, wz(tu, tv)] });
const views: LandmarkView[] = [
  view('Lower Sproul from the top of the stairs', -55.4, 0.4, 85.1, -100, 6, 81.5),
  view('Stairs to Upper Sproul', -84, -2, 81.6, -60, -3, 83.6),
  view('Golden bear on Lower Sproul', -119, 14, 81.4, -126.8, 6.7, 84.6),
];

function build(ctx: LandmarkCtx): THREE.Object3D {
  const k = new Model(), f = new Model(), sol = new Solids(), gr = new Ground(ctx), G = (u: number, v: number) => gr.at(u, v);
  const lamps: P3[] = [];
  const rnd = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

  // ---- paving --------------------------------------------------------------------------------------------------------
  const W0 = -138.4;
  gr.rect(k, 'plaza', W0, -74, -15, 5.5, 0.05, BASE, 2);
  gr.rect(k, 'plaza', W0, -96.6, 5.5, 58.6, 0.05, BASE, 2);
  gr.rect(k, 'plaza', -104.6, -84.8, 58.6, 80, 0.05, BASE, 2);
  const inStage = (u: number, v: number) => u > STAGE.u0 - 0.1 && u < STAGE.u1 + 0.1 && v > STAGE.v0 && v < STAGE.v1;
  const inStrip = (u: number, v: number) => v > -7.4 && v < -0.7 && u > -133.5 && u < -78.5;
  const bandV = [-14.6, -7.9, -0.4, 3, 10.3, 17.5, 24.8, 32, 39.3, 46.9, 54.2, 61.5, 68.8];
  // north-south stripes, some of them changing from bay to bay
  const stripes: [number, number, number, number][] = [[-135.2, 1.2, DARK, 1], [-132.1, 1.5, LIGHT, 1], [-114.7, 0.8, LIGHT, 1], [-112.2, 2.3, LIGHT, 1], [-109, 1.8, DARK, 0.6], [-106.4, 1.6, DARK, 0.7], [-103.7, 1.4, LIGHT, 1], [-101.5, 0.9, LIGHT, 0.6], [-128, 1.6, LIGHT, 0.6], [-124.5, 1.4, DARK, 0.7], [-120, 1.7, LIGHT, 0.6], [-98.2, 1.2, LIGHT, 1], [-95.6, 1.8, DARK, 0.8], [-93, 1.5, LIGHT, 1], [-90.8, 1.6, DARK, 0.7], [-88.6, 1.5, LIGHT, 1], [-84.8, 1.9, DARK, 0.8], [-81.3, 1.6, LIGHT, 1], [-78.4, 1.8, DARK, 0.8], [-75.5, 1.4, LIGHT, 1]];
  for (let i = 0; i + 1 < bandV.length; i++) for (const [u, w, t, p] of stripes) {
    const a = bandV[i] + 0.35, b = bandV[i + 1] - 0.35, m = (a + b) / 2;
    if (inStage(u, m) || inStrip(u, m) || (u > -97.5 && m > 5.5 && m < 58.6) || (m > 58.6 && (u < -104 || u > -86)) || rnd(u, i) > p) continue;
    gr.strip(k, 'plaza', [u, a], [u, Math.min(b, 79.8)], w, 0.062, t, 2);
  }
  for (const v of bandV) {
    const [a, b] = v > 58 ? [-104.5, -86.8] : [W0, v > 5 ? -96.7 : -74.2];
    if (v > STAGE.v0 - 1 && v < STAGE.v1) { gr.strip(k, 'plaza', [a, v], [STAGE.u0, v], 0.7, 0.066, BAND, 2); gr.strip(k, 'plaza', [STAGE.u1, v], [b, v], 0.7, 0.066, BAND, 2); } else gr.strip(k, 'plaza', [a, v], [b, v], 0.7, 0.066, BAND, 2);
  }
  for (const u of [STAGE.u1 + 0.45, STAGE.u0 - 0.45]) gr.strip(k, 'plaza', [u, -0.4], [u, 58.2], 0.6, 0.067, BAND, 2);
  // the stage: tan concrete with ochre bands
  gr.rect(k, 'stage', STAGE.u0, STAGE.u1, STAGE.v0, STAGE.v1, 0.095, TAN, 1.8);
  for (let v = STAGE.v0 + 1.1, i = 0; v < STAGE.v1 - 0.4; v += 1.21, i++) { const r = rnd(i, 3); if (r < 0.62) gr.strip(k, 'stage', [STAGE.u0, v], [STAGE.u1, v], 0.26 + 0.5 * r, 0.11, r < 0.3 ? OCHRE : 0xb29f86, 2); }
  // pale aggregate at both ends of the planting strip
  for (const [a, b] of [[-133.4, -120.6], [-92.6, -78.6]]) gr.rect(k, 'plaza', a, b, -7.0, -0.8, 0.07, PALE, 2);
  gr.rect(k, 'plaza', -120.6, -92.6, -7.4, -0.8, 0.068, 0xc2c0ba, 2);

  // ---- planting strip with benches ---------------------------------------------------------------------------------------
  const up = (u: number, v: number, h: number): P3 => [u, G(u, v) + h, v];
  const greens = [0x5a783f, 0x4f6d3c, 0x688349, 0x788b54];
  const beds: [UV[], number][] = [
    [[[-127.2, -6.3], [-127.2, -3.2], [-124.2, -3.2], [-124.2, -6.3]], 0.5],
    [[[-120.4, -7.3], [-120.0, -1.5], [-112.9, -1.5], [-111.4, -7.3]], 0.24], [[[-109.6, -7.3], [-108.5, -1.5], [-104.7, -1.5], [-103.0, -7.3]], 0.24], [[[-101.2, -7.3], [-99.5, -1.5], [-94.9, -1.5], [-92.5, -7.3]], 0.24],
  ];
  beds.forEach(([p, h], i) => {
    bed(k, sol, p.map(([u, v]) => up(u, v, h)), 0.55, KERB, MULCH);
    const u0 = Math.min(...p.map((q) => q[0])) + 1, u1 = Math.max(...p.map((q) => q[0])) - 1, n = i === 0 ? 2 : 11;
    for (let j = 0; j < n; j++) {
      const u = u0 + (u1 - u0) * ((j + 0.5) / n), v = -6.5 + 4.3 * rnd(i * 13 + 1, j), tall = rnd(i + 5, j) > 0.6;
      if (Math.abs(u - (p[0][0] + p[3][0]) / 2) > (u1 - u0) / 2 - 0.6) continue;
      if (j % 3 === 2) swords(f, u, v, G(u, v) + h - 0.06, 0.5, 0.75, 16, i * 31 + j, [0x7f8f55, 0x98a268]); else shrub(f, u, v, G(u, v) + h - 0.1, 0.45 + 0.35 * rnd(j, i), tall ? 1.35 : 0.75, i * 7 + j, greens[(i + j) % 4]);
    }
  });
  // concrete and timber benches along its south edge
  [[-125.6, 3.4], [-121.6, 2.6], [-118.1, 3.2], [-113.6, 3.6], [-109, 2.8], [-105.3, 3.2], [-101, 2.6], [-97.2, 3.2]].forEach(([u, l], i) => {
    const g = G(u, -0.95), y = g + 0.46;
    k.block('paint', u - l / 2, g - 0.2, -1.3, u + l / 2, y, -0.68, KERB); if (i % 2 === 0) { k.block('paint', u - l / 2 + 0.05, y, -1.27, u + l / 2 - 0.05, y + 0.05, -0.71, 0xa08c6e); for (const q of [-1.07, -0.88]) f.quad('paint', [u - l / 2 + 0.05, y + 0.052, q + 0.015], [u + l / 2 - 0.05, y + 0.052, q + 0.015], [u + l / 2 - 0.05, y + 0.052, q - 0.015], [u - l / 2 + 0.05, y + 0.052, q - 0.015], 0x6a5a44); }
    sol.box(u - l / 2, u + l / 2, g - 0.2, y + 0.04, -1.3, -0.68);
  });
  // squared redwood logs to sit on
  for (const [u, v, l, along] of [[-89.2, -2.3, 2.9, 0], [-91.6, -3.6, 2.4, 1], [-87.4, -5.2, 2.7, 0]] as const) {
    const g = G(u, v), [a, b] = along ? [0.3, l / 2] : [l / 2, 0.3];
    k.block('paint', u - a + 0.1, g, v - b + 0.1, u + a - 0.1, g + 0.1, v + b - 0.1, 0x4a4a48); k.block('paint', u - a, g + 0.1, v - b, u + a, g + 0.52, v + b, REDWOOD); sol.box(u - a, u + a, g - 0.1, g + 0.52, v - b, v + b);
    for (const t of [-0.33, 0.33]) f.block('paint', u + (along ? -a - 0.004 : t * l - 0.02), g + 0.1, v + (along ? t * l - 0.02 : -b - 0.004), u + (along ? a + 0.004 : t * l + 0.02), g + 0.524, v + (along ? t * l + 0.02 : b + 0.004), 0x5e2f1c);
  }

  // ---- tree planters with yellow backs -------------------------------------------------------------------------------------------
  for (const [pu, pv] of PLANTERS) {
    const g = G(pu, pv), oct = (r: number, c: number): UV[] => [[-r, -c], [-r, c], [-c, r], [c, r], [r, c], [r, -c], [c, -r], [-c, -r]].map(([a, b]) => [pu + a, pv + b] as UV);
    const lift = (p: UV[], y: number) => p.map(([u, v]): P3 => [u, y, v]);
    const ring = (key: string, a: P3[], b: P3[], t: (i: number) => number) => a.forEach((p, i) => { const j = (i + 1) % a.length; k.quad(key, p, a[j], b[j], b[i], t(i)); });
    const A = oct(2.15, 1.35), B = oct(2.05, 1.28), C = oct(1.55, 0.95), D = oct(1.3, 0.8);
    ring('paint', lift(A, g - 0.2), lift(A, g + 0.22), () => KERB); k.slab('paint', A, g + 0.2, g + 0.22, KERB, { sides: false });
    ring('paint', lift(B, g + 0.36), lift(B, g + 0.46), () => 0x9c6a3c); k.slab('paint', B, g + 0.36, g + 0.46, WOOD, { sides: false, bottom: 0x6b4a2a });
    ring('paint', lift(oct(1.8, 1.1), g + 0.2), lift(oct(1.8, 1.1), g + 0.37), () => 0x77746c);
    ring('paint', lift(C, g + 0.44), lift(D, g + 1.2), (i) => [0xb99a35, 0xa68a38, 0x8f8b81, 0xa68a38][i % 4]);
    k.slab('paint', D, g + 1.1, g + 1.16, MULCH, { sides: false });
    sol.poly(A, g - 0.2, g + 0.46, true); sol.round(pu, pv, 1.5, g, g + 1.2);
    for (let i = 0; i < 9; i++) { const a = i * 0.7, r = 0.35 + 0.6 * rnd(i, pu); swords(f, pu + Math.cos(a) * r, pv + Math.sin(a) * r, g + 1.12, 0.32, 0.5, 9, i + pu, [0x7d9a48, 0x94a95a]); }
  }

  // ---- tables, poles, call pillar, bear ----------------------------------------------------------------------------------------------
  for (const v of [8.2, 11.4, 15.8, 19]) picnic(k, sol, -100.1, v, G(-100.1, v) + 0.06, 2.9, true, 0xc07a35);
  for (const v of [47.5, 50.9]) picnic(k, sol, -101.9, v, G(-101.9, v) + 0.06, 2.9, true, 0xc07a35);
  const pole = (u: number, v: number, du: number, dv: number) => {
    const g = G(u, v), h = 5.1, t = 0xa9abab;
    k.block('metal', u - 0.09, g, v - 0.09, u + 0.09, g + h, v + 0.09, t, 'b'); k.beam('metal', [u, g + h - 0.08, v], [u + du * 1.9, g + h - 0.08, v + dv * 1.9], 0.16, 0.16, t);
    k.beam('lampGlow', [u + du * 0.5, g + h - 0.17, v + dv * 0.5], [u + du * 1.85, g + h - 0.17, v + dv * 1.85], 0.1, 0.02, 0xffffff);
    sol.round(u, v, 0.13, g, g + h); lamps.push([u + du * 1.2, g + h - 0.35, v + dv * 1.2]);
  };
  for (const u of [-133.6, -126.6, -119.4, -112.2, -103.2, -93.6, -84]) pole(u, -0.35, 1, 0);
  for (const v of [13.6, 31.5, 44.4]) pole(-102.3, v, 1, 0);
  pole(-133.9, 25, -1, 0); pole(-96.8, 70.5, 0, -1);
  { const u = -102.4, v = 3.4, g = G(u, v); k.block('metal', u - 0.15, g, v - 0.15, u + 0.15, g + 2.75, v + 0.15, 0x24282c); k.block('lampGlow', u - 0.1, g + 2.75, v - 0.1, u + 0.1, g + 2.98, v + 0.1, 0x4d8dff); k.block('paint', u - 0.16, g + 1.1, v - 0.11, u + 0.16, g + 1.75, v + 0.11, 0x2f63b8); sol.box(u - 0.15, u + 0.15, g, g + 2.9, v - 0.15, v + 0.15, false); }
  const foot = G(BEAR[0], BEAR[1]) + 0.07;
  bearColumn(k, sol, BEAR[0], BEAR[1], foot); bear(f, BEAR[0], BEAR[1], foot, 0.045);

  // ---- stairs up to Upper Sproul ---------------------------------------------------------------------------------------------------------
  const S = STAIR, base = 79.4;
  const run = (v0: number, v1: number, parts: [number, number, number, number, number][]) => { for (const [a, b, ya, yb, n] of parts) if (n) flight(k, sol, 'paint', { u0: a, u1: b, v0, v1 }, '+u', ya, yb, n, base, STEP, NOSE); else { k.block('paint', a, base, v0, b, yb, v1, STEP, 'bwe'); sol.box(a, b, base, yb, v0, v1); } };
  run(S.v0, S.v1, [[-73.6, -71.9, 80.02, 80.46, 3], [-71.9, -70.4, 80.46, 80.46, 0], [-70.4, -67.9, 80.46, 81.72, 8], [-67.9, -65.9, 81.72, 81.72, 0], [-65.9, -64.9, 81.72, 82.26, 3], [-64.9, -62.8, 82.26, 82.3, 0], [-62.8, -60.8, 82.3, 83.34, 6], [-60.8, -57, 83.34, 83.34, 0]]);
  const prof: [number, number][] = [[-74, 80.05], [-73.6, 80.1], [-71.9, 80.5], [-70.4, 80.5], [-67.9, 81.75], [-65.9, 81.75], [-64.9, 82.3], [-62.8, 82.3], [-60.8, 83.36], [-57, 83.36]];
  for (const v of [S.v0 + 0.08, -0.8, S.v1 - 0.08]) { handrail(f, 'metal', prof.slice(0, 5).map(([u, y]): P3 => [u, y, v]), STEEL, { mid: false }); handrail(f, 'metal', prof.slice(5).map(([u, y]): P3 => [u, y, v]), STEEL, { mid: false }); }
  // narrow flight along the white wall
  run(-15.0, -12.7, [[-74, -71.9, 80.02, 81.06, 6], [-71.9, -67.4, 81.06, 81.06, 0], [-67.4, -64.2, 81.06, 82.88, 11], [-64.2, -60, 82.88, 82.92, 0], [-60, -58.9, 82.92, 83.34, 3], [-58.9, -57, 83.34, 83.34, 0]]);
  handrail(f, 'metal', [[-74.3, 80.05, -12.8], [-71.9, 81.06, -12.8], [-67.4, 81.06, -12.8], [-64.2, 82.88, -12.8], [-60, 82.92, -12.8], [-58.9, 83.34, -12.8]], STEEL, { mid: false });
  // zigzag ramp
  const legs = (u: number, v: number): number => { const t = Math.min(1, Math.max(0, (v + 2.9) / -8.6)), l = u < -70.1 ? 80.14 + 0.84 * t : u < -66 ? 81.84 - 0.8 * t : u < -61.7 ? 82.06 + 0.78 * t : 83.34 - 0.42 * t; return Math.max(l, G(u, v) + 0.05); };
  {
    const u0 = -73.6, u1 = -57, v0 = -12.7, v1 = S.v0, nu = 36, nv = 12;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = u0 + ((u1 - u0) * i) / nu, b = u0 + ((u1 - u0) * (i + 1)) / nu, c = v0 + ((v1 - v0) * j) / nv, d = v0 + ((v1 - v0) * (j + 1)) / nv; k.quad('paint', [a, legs(a, d), d], [b, legs(b, d), d], [b, legs(b, c), c], [a, legs(a, c), c], 0xc6c4bd); }
    sol.field(legs, u0, u1, v0, v1, nu, nv, 'lower-sproul-ramp');
    k.quad('paint', [u0, base, v0], [u0, base, v1], [u0, legs(u0, v1), v1], [u0, legs(u0, v0), v0], KERB);
  }
  const wedge = (p: UV[], rise: number, n: number, seed: number) => {
    const q = p.map(([u, v]): P3 => [u, Math.max(...[[-0.5, 0], [0.5, 0], [0, 0]].map(([a]) => (v < S.v0 ? legs(u + a, v) : G(u + a, v)))) + rise, v]);
    bed(k, sol, q, 1.3, CORTEN, 0x6b4c33);
    const cu = p.reduce((s, x) => s + x[0], 0) / p.length, cv = p.reduce((s, x) => s + x[1], 0) / p.length, cy = q.reduce((s, x) => s + x[1], 0) / q.length;
    for (let i = 0; i < n; i++) { const c = p[i % p.length], t = 0.25 + 0.4 * rnd(i, seed), u = cu + (c[0] - cu) * t, v = cv + (c[1] - cv) * t; shrub(f, u, v, cy - 0.12, 0.45 + 0.4 * rnd(seed, i), i % 3 === 0 ? 1.45 : 0.8, seed * 5 + i, [0x4c6b38, 0x587a40, 0x668846][i % 3]); }
  };
  wedge([[-71.7, -3.0], [-68.5, -3.0], [-69.7, -11.2], [-70.4, -11.2]], 0.32, 7, 1); wedge([[-68.0, -12.5], [-66.3, -3.4], [-65.7, -3.4], [-63.5, -12.5]], 0.32, 9, 2);
  wedge([[-63.8, -3.0], [-59.8, -3.0], [-61.3, -11.2], [-62.1, -11.2]], 0.32, 8, 3); wedge([[-59.7, -12.5], [-58.4, -3.2], [-57.1, -3.2], [-57.1, -12.5]], 0.3, 6, 4);
  for (const [a, b] of [[[-71.95, -2.9], [-70.6, -11.3]], [[-69.45, -11.3], [-68.2, -3.1]], [[-64.05, -3.1], [-62.3, -11.3]], [[-61.05, -11.3], [-59.55, -3.1]]] as [UV, UV][]) handrail(f, 'metal', [[a[0], legs(a[0], a[1]), a[1]], [b[0], legs(b[0], b[1]), b[1]]], STEEL, { mid: false });
  // south side, down to the Student Union
  gr.rect(k, 'plaza', -74, -57, 1.0, 7.5, 0.05, 0xb9b6ae, 1);
  wedge([[-72.9, 1.7], [-70.2, 6.3], [-67.6, 5.6], [-67.6, 1.3]], 0.45, 8, 5); wedge([[-66.5, 1.3], [-66.1, 5.9], [-65.4, 5.9], [-65.1, 1.3]], 0.4, 3, 6); wedge([[-64, 1.3], [-62.6, 6], [-60.9, 6], [-60.2, 1.3]], 0.42, 7, 7); wedge([[-59.2, 1.3], [-58.4, 6.4], [-57.2, 6.4], [-57.2, 1.3]], 0.36, 4, 8);
  // broad seat steps at the foot
  for (const [a, b, c, d, h] of [[-76.5, -75.2, -11.8, -5, 0.44], [-75.2, -73.6, -12.2, -3.6, 0.88], [-76.5, -75.2, -4.4, -2.9, 0.44]]) { const g = G(a, (c + d) / 2); k.block('paint', a, g - 0.3, c, b, g + h, d, 0xc3c0b7); sol.box(a, b, g - 0.3, g + h, c, d); if (d - c > 4) { k.block('paint', a + 0.12, g + h, c + 1.4, b - 0.35, g + h + 0.04, c + 4.6, 0xa08c6e); } }

  // ---- beds between the Student Union and Eshleman Hall ----------------------------------------------------------------------------------------
  wedge([[-99.8, 63.6], [-98.8, 73.8], [-96.6, 75.4], [-95.9, 69], [-97.2, 63.4]], 0.5, 8, 9); wedge([[-92.8, 65.4], [-92, 71.4], [-87.4, 75.6], [-87, 73.6], [-90.4, 69.6]], 0.45, 6, 10);

  // ---- assembly ----------------------------------------------------------------------------------------------------------------------------------------
  const south = southMats(ctx);
  const plaza = (south.paving as THREE.MeshStandardMaterial).clone(); plaza.userData.pave = { bearing: TH, slab: 1.81 };
  const stage = (south.paint as THREE.MeshStandardMaterial).clone(); stage.polygonOffset = true; stage.polygonOffsetFactor = -2; stage.polygonOffsetUnits = -2;
  const gold = (ctx.mats.gold as THREE.MeshStandardMaterial).clone(); gold.vertexColors = true; gold.color.set(0xffffff); gold.metalness = 0.25; gold.roughness = 0.58; // old gilt bronze, its colours in the vertices
  const group = assemble('lower-sproul', k, f, { ...south, plaza, stage, gold, lampGlow: ctx.mats.lampGlow }, [-100, 10], 81, 130);
  const rough = new Model(); bear(rough, BEAR[0], BEAR[1], foot, 0.13); // a coarser bear from afar
  for (const m of rough.meshes({ gold })) group.getObjectByName('lower-sproul-core')!.add(m);
  sol.register(ctx);
  for (const [u, y, v] of lamps) ctx.addLamp(wx(u, v), y, wz(u, v), { intensity: 0.6 });
  return group;
}

const circle = (u: number, v: number, r: number) => ({ x: wx(u, v), z: wz(u, v), r });

const lowerSproul: Landmark = {
  id: 'lower-sproul',
  name: 'Lower Sproul Plaza',
  replaces: [],
  // Generic lamps and benches on the plaza and the stairs: the real poles, benches and tables are built here.
  clearProps: [circle(-117, 27, 32), circle(-128, -4, 10), circle(-112, -5, 9), circle(-98, -3, 7.5), circle(-88, -2, 8), circle(-66, -3, 9), circle(-82, 12.5, 3), circle(-91.8, 62, 3)],
  // Lidar "trees" that are the outside stair of the Student Union and the bridge to Eshleman Hall.
  clearTrees: [circle(-98.8, 39.6, 1.2), circle(-99.3, 59.9, 1.2), circle(-91.4, 61.2, 1.2)],
  views,
  build,
};

export default lowerSproul;
