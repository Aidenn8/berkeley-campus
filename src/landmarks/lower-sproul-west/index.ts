/**
 * West way up to Lower Sproul Plaza: the paved walk between Alumni House and Zellerbach Hall, the broad slanting stairs
 * between two concrete walls, and the ramp that folds back on itself through planting beds beside the Chavez Center.
 *
 * Facts
 * - Built with the Lower Sproul rebuild of 2015 (Moore Ruble Yudell; landscape by CMG). The plaza's plan and a photo from
 *   the walk looking east are in the architects' set, https://www.archdaily.com/804376 , looked at only.
 *
 * Shape and size (plan frame of sproul-hall/frame.ts; heights in metres above sea level)
 * - 2021 lidar ground: walk 77.0, stairs 77.0 to a landing at 77.72 and on to 79.85 over 17 m; their walls run from
 *   (-158, -19) to (-145.4, 2.2) and from (-153, -21.2) to (-144.2, -4.5), about 1.05 above the steps; ramps 77.2 to 78.4,
 *   back to 79.15 and on to 79.85; deck along the Chavez Center 80.05.
 * - 2022 aerial: edges of the walk, the ramps and the beds. Grey-brown pavers from the photo.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import { TH, wx, wz } from '../sproul-hall/frame';
import { Model, Solids, assemble, southMats, type P3, type UV } from '../south/model';
import { Ground } from '../south/ground';
import { bed, handrail, shrub, swords } from '../south/parts';

const A0: UV = [-158, -19], A1: UV = [-145.4, 2.2], B0: UV = [-153, -21.2], B1: UV = [-144.2, -4.5];
/** Middle of the foot of the stairs, and their direction. */
export const FOOT: UV = [-155.5, -20.1], UP: UV = [0.4895, 0.872];
export const TOP = 79.86, RAMP: P3[] = [[-152, 77.12, -21.6], [-143.3, 78.42, -5.2], [-140.6, 79.18, -16.9], [-136.4, 79.9, -7.6]];
const CONC = 0xbab5aa, STEP = 0xc4c0b6, NOSE = 0x8f8c85, CAP = 0xc6c1b6, STEEL = 0xb4b7b8, WALKWAY = 0xc2beb5, SOIL = 0x5b4433, PAVER = 0xa8a29a;

const view = (name: string, u: number, v: number, y: number, tu: number, tv: number, ty: number): LandmarkView => ({ name, pos: [wx(u, v), y, wz(u, v)], target: [wx(tu, tv), ty, wz(tu, tv)] });
const views: LandmarkView[] = [
  view('West stairs to Lower Sproul', -172, -27, 78.7, -146, -12, 80.5),
  view('Down the west stairs', -141, -1, 81.6, -156, -20, 78.5),
];

/** Crossing of the line square to the stairs at distance s with the wall from a to b. */
function across(s: number, a: UV, b: UV): UV {
  const c: UV = [FOOT[0] + UP[0] * s, FOOT[1] + UP[1] * s], d: UV = [b[0] - a[0], b[1] - a[1]], t = ((c[0] - a[0]) * UP[0] + (c[1] - a[1]) * UP[1]) / (d[0] * UP[0] + d[1] * UP[1]);
  return [a[0] + d[0] * t, a[1] + d[1] * t];
}
const FLIGHTS: [number, number, number, number, number][] = [[1, 3.75, 77.02, 77.72, 5], [6.5, 16.2, 77.72, TOP, 14]];
const floorAt = (s: number): number => { let y = FLIGHTS[0][2]; for (const [a, b, p, q] of FLIGHTS) if (s > a) y = p + (q - p) * Math.min(1, (s - a) / (b - a)); return y; };

function build(ctx: LandmarkCtx): THREE.Object3D {
  const k = new Model(), f = new Model(), sol = new Solids(), gr = new Ground(ctx);
  const lamps: P3[] = [], base = 75.6;

  // ---- paved walk -----------------------------------------------------------------------------------------------------------------
  gr.rect(k, 'walk', -223, -176, -29.8, -21.6, 0.06, PAVER, 2); gr.rect(k, 'walk', -176, -158, -30.2, -20, 0.06, PAVER, 1.5);
  gr.patch(k, 'walk', [[-158, -30.2], [-158, -20], [-151.2, -22], [-151.6, -29]], 0.06, PAVER, 5, 6);
  gr.patch(k, 'walk', [[-158, -20], [-157.6, -18.9], [-152.4, -21.3], [-151.2, -22]], 0.06, PAVER, 5, 2);

  // ---- stairs ----------------------------------------------------------------------------------------------------------------------
  const tread = (s0: number, s1: number, y: number) => {
    const p: UV[] = [across(s0, B0, B1), across(s0, A0, A1), across(s1, A0, A1), across(s1, B0, B1)];
    k.slab('paint', p, y - 0.5, y, STEP); sol.poly([p[0], p[1], across(s1 + 0.02, A0, A1), across(s1 + 0.02, B0, B1)], y - 0.5, y, true);
    const n: UV[] = [p[0], p[1], across(s0 + 0.05, A0, A1), across(s0 + 0.05, B0, B1)]; f.slab('paint', n, y, y + 0.004, NOSE, { sides: false });
  };
  for (const [a, b, y0, y1, n] of FLIGHTS) for (let i = 0; i < n; i++) tread(a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n, y0 + ((y1 - y0) * (i + 1)) / n);
  { const s0 = FLIGHTS[0][1], s1 = FLIGHTS[1][0], p: UV[] = [across(s0, B0, B1), across(s0, A0, A1), across(s1, A0, A1), across(s1, B0, B1)]; k.slab('paint', p, 77.2, 77.72, STEP); sol.poly([p[0], p[1], across(s1 + 0.02, A0, A1), across(s1 + 0.02, B0, B1)], 77.2, 77.72, true); }
  // paving at the head of the stairs, to the plaza
  { const s = FLIGHTS[1][1], p: UV[] = [across(s, B0, B1), across(s, A0, A1), A1, [-138.2, 2.4], [-138.2, -5.8], [-141.8, -3.7], B1]; k.slab('paint', p, TOP - 0.6, TOP, WALKWAY, { topKey: 'paving' }); sol.poly(p, TOP - 0.6, TOP, true); }

  /** Concrete wall with a sloping top; ys are the heights of its top at equal steps along it. */
  const wall = (a: UV, b: UV, w: number, ys: number[]) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = ys.length - 1, o: UV = [(-(b[1] - a[1]) / L) * (w / 2), ((b[0] - a[0]) / L) * (w / 2)];
    for (let i = 0; i < n; i++) {
      const p: UV = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n], q: UV = [a[0] + ((b[0] - a[0]) * (i + 1)) / n, a[1] + ((b[1] - a[1]) * (i + 1)) / n], y = ys[i], z = ys[i + 1];
      const P = (c: UV, s: number, h: number): P3 => [c[0] + o[0] * s, h, c[1] + o[1] * s];
      k.quad('paint', P(p, 1, base), P(q, 1, base), P(q, 1, z), P(p, 1, y), CONC); k.quad('paint', P(q, -1, base), P(p, -1, base), P(p, -1, y), P(q, -1, z), CONC);
      k.quad('paint', P(p, 1, y), P(q, 1, z), P(q, -1, z), P(p, -1, y), CAP);
      f.quad('paint', P(p, 1.04, base), P(p, 1.04, y), [P(p, 1.04, y)[0] + (b[0] - a[0]) / L * 0.02, y, P(p, 1.04, y)[2] + (b[1] - a[1]) / L * 0.02], [P(p, 1.04, y)[0] + (b[0] - a[0]) / L * 0.02, base, P(p, 1.04, y)[2] + (b[1] - a[1]) / L * 0.02], 0x8f8b82);
      sol.poly([P(p, 1, 0), P(q, 1, 0), P(q, -1, 0), P(p, -1, 0)].map((c): UV => [c[0], c[2]]), base, Math.max(y, z), false);
    }
    for (const [c, y, d] of [[a, ys[0], 1], [b, ys[n], -1]] as [UV, number, number][]) k.quad('paint', [c[0] - o[0] * d, base, c[1] - o[1] * d], [c[0] + o[0] * d, base, c[1] + o[1] * d], [c[0] + o[0] * d, y, c[1] + o[1] * d], [c[0] - o[0] * d, y, c[1] - o[1] * d], CONC);
  };
  const tops = (a: UV, b: UV, n: number) => Array.from({ length: n + 1 }, (_, i) => { const u = a[0] + ((b[0] - a[0]) * i) / n, v = a[1] + ((b[1] - a[1]) * i) / n; return floorAt((u - FOOT[0]) * UP[0] + (v - FOOT[1]) * UP[1]) + 1.02; });
  wall(A0, A1, 0.3, tops(A0, A1, 12)); wall(B0, B1, 0.3, tops(B0, B1, 10));
  wall(B1, [-141.9, -3.75], 0.25, [TOP + 1, TOP + 1]);

  // rails down the middle of the stairs
  for (const t of [0.34, 0.68]) {
    const p = (s: number, y: number): P3 => { const a = across(s, A0, A1), b = across(s, B0, B1); return [a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t]; };
    handrail(f, 'metal', [p(0.6, 77), p(1, 77.02), p(3.75, 77.72), p(4.1, 77.72)], STEEL, { mid: true }); handrail(f, 'metal', [p(6.1, 77.72), p(6.5, 77.75), p(16.2, TOP), p(16.6, TOP)], STEEL, { mid: true });
  }

  // ---- folded ramp ------------------------------------------------------------------------------------------------------------------
  const W = 0.85, side = (a: P3, b: P3, s: number): UV => { const L = Math.hypot(b[0] - a[0], b[2] - a[2]); return [(-(b[2] - a[2]) / L) * s, ((b[0] - a[0]) / L) * s]; };
  for (let i = 0; i < 3; i++) {
    const a = RAMP[i], b = RAMP[i + 1], o = side(a, b, W), n = 12, C = (t: number, s: number, d = 0): P3 => [a[0] + (b[0] - a[0]) * t + o[0] * s, a[1] + (b[1] - a[1]) * t + d, a[2] + (b[2] - a[2]) * t + o[1] * s];
    const T = (t: number, s: number): P3 => { const p = C(t, s); return [p[0], Math.max(p[1], gr.at(p[0], p[2]) + 0.05), p[2]]; };
    for (let j = 0; j < n; j++) { const t = j / n, u = (j + 1) / n; k.quad('paving', T(t, 1), T(u, 1), T(u, 0), T(t, 0), WALKWAY); k.quad('paving', T(t, 0), T(u, 0), T(u, -1), T(t, -1), WALKWAY); }
    k.quad('paint', C(0, 1, -0.9), C(1, 1, -0.9), C(1, 1), C(0, 1), CONC); k.quad('paint', C(1, -1, -0.9), C(0, -1, -0.9), C(0, -1), C(1, -1), CONC);
    sol.ramp(C(0, 1), C(1, 1), C(1, -1), C(0, -1), `west-ramp-${i}`);
    for (const s of [-1, 1]) {
      f.beam('paint', C(0, s * 1.06, 0.05), C(1, s * 1.06, 0.05), 0.12, 0.14, CAP);
      handrail(f, 'metal', [C(0.02, s * 1.02, 0.04), C(0.98, s * 1.02, 0.04)], STEEL, { mid: true });
    }
  }
  const landing = (p: UV[], y: number) => { k.slab('paint', p, y - 0.9, y, CONC, { top: WALKWAY, topKey: 'paving' }); sol.poly(p, y - 0.6, y, true); };
  landing([[-144.3, -5.6], [-144.2, -4.4], [-142, -3.85], [-142.1, -5.2]], RAMP[1][1]);
  landing([[-141.6, -18.5], [-141.5, -16.7], [-138.6, -16.7], [-138.5, -18.5]], RAMP[2][1]);

  // ---- beds between the ramps and by the Chavez Center ---------------------------------------------------------------------------------
  const soil = (u: number, v: number, d = 0.16): P3 => [u, gr.at(u, v) + d, v];
  bed(k, null, [soil(-149.2, -18.6), soil(-144.2, -7.6), soil(-142.6, -16.6, 0.1), soil(-143.6, -18.2, 0.1)], 0.6, CONC, SOIL);
  bed(k, null, [soil(-139.8, -15.6), soil(-141.9, -5.8), soil(-139.2, -6), soil(-137.6, -7.8)], 0.6, CONC, SOIL);
  bed(k, null, [soil(-138, -16.4), soil(-135.6, -8.6), soil(-134.8, -12), soil(-134.7, -17.6)], 0.6, CONC, SOIL);
  bed(k, null, [soil(-150.6, -29.4), soil(-149.9, -21.8), soil(-147.2, -20.5), soil(-147.2, -29.4)], 0.5, CONC, SOIL);
  bed(k, null, [soil(-171.4, -19.8), soil(-171, -16.2), soil(-160.4, -15.6), soil(-159.2, -19.4)], 0.5, CONC, SOIL);
  const green = [0x6d8a3f, 0x7c9a48, 0x5d7c3a, 0x86a04f], at = (u: number, v: number, r: number, h: number, i: number) => shrub(f, u, v, gr.at(u, v) + 0.1, r, h, 130 + i, green[i % 4]);
  ([[-147.4, -17], [-146, -15.2], [-144.6, -14], [-145.2, -11.8], [-144.4, -10], [-144, -16.8], [-143.3, -12.2], [-139.6, -13], [-140.2, -10.6], [-140.8, -8], [-139.4, -8.8], [-138.6, -7.2], [-136.6, -13.6], [-135.8, -16], [-135.8, -11.4], [-149, -28], [-148.6, -25.8], [-149, -23.4]] as UV[]).forEach(([u, v], i) => at(u, v, 0.95 + 0.3 * Math.sin(i * 2.3), 2.0 + 0.7 * Math.sin(i * 1.7), i));
  for (let i = 0; i < 26; i++) swords(f, -170.6 + i * 0.42, -18.9 + 1.1 * Math.sin(i * 2.7) + 0.5, gr.at(-170.6 + i * 0.42, -18.4) + 0.1, 0.34, 0.5, 8, 200 + i, [0xa3a94e, 0x8f9d48]);

  // ---- concrete seats, pole lights ----------------------------------------------------------------------------------------------------------
  for (const [u0, v0, u1, v1] of [[-152.2, -27.6, -151.6, -24.8], [-164, -20.5, -161.2, -19.9]]) { const g = gr.lowest(u0, u1, v0, v1), long = v1 - v0 > u1 - u0; k.block('paint', u0, g - 0.2, v0, u1, g + 0.5, v1, CONC); sol.box(u0, u1, g - 0.2, g + 0.5, v0, v1); const b: [number, number, number, number] = long ? [u1, v0, u1 + 0.25, v1] : [u0, v1, u1, v1 + 0.25]; k.block('paint', b[0], g - 0.2, b[1], b[2], g + 0.9, b[3], CONC); sol.box(b[0], b[2], g - 0.2, g + 0.9, b[1], b[3]); }
  for (const [u, v] of [[-150.8, -22.9], [-160.2, -18.4], [-172.4, -30.8], [-188, -30.6], [-205, -30.6], [-146.9, -15.9]] as UV[]) {
    const y = gr.at(u, v), h = 5.3; k.post('metal', u, v, y, y + h, 0.075, 8, 0x8d9293); k.post('metal', u, v, y, y + 0.35, 0.13, 8, 0x7d8283);
    k.post('metal', u, v, y + h, y + h + 0.12, 0.1, 10, 0x8d9293); k.post('metal', u, v, y + h + 0.12, y + h + 0.17, 0.37, 18, 0xa8acac, 0.34); f.add('glow', new THREE.CylinderGeometry(0.13, 0.13, 0.1, 12), new THREE.Matrix4().makeTranslation(u, y + h + 0.06, v)); sol.round(u, v, 0.09, y, y + h); lamps.push([u, y + h - 0.1, v]);
  }

  // ---- deck along the Chavez Center to its lower floor ------------------------------------------------------------------------------------------
  {
    const p: UV[] = [[-145.1, -25.7], [-145.1, -18.65], [-131.8, -18.65], [-131.8, -25.7]], y = 80.06;
    k.slab('paint', p, y - 0.35, y, 0xe2dfd8, { top: WALKWAY, bottom: 0xbab6ad, topKey: 'paving' }); sol.poly(p, y - 0.35, y, true);
    handrail(f, 'metal', [[-145.02, y, -25.7], [-145.02, y, -18.75], [-135, y, -18.75]], 0xd6d4cd, { mid: true });
    for (const u of [-144.8, -139.6]) { k.post('paint', u, -18.95, 76.5, y - 0.3, 0.17, 10, 0xe2dfd8); sol.round(u, -18.95, 0.17, 76.5, y); }
    gr.rect(k, 'paving', -134.9, -131.2, -18.65, -14, 0.07, WALKWAY);
  }

  const mats = southMats(ctx), walk = (mats.paving as THREE.MeshStandardMaterial).clone();
  walk.userData.pave = { bearing: TH, slab: 0.42 };
  const group = assemble('lower-sproul-west', k, f, { ...mats, walk, glow: ctx.mats.lampGlow }, [-155, -18], 78, 110);
  sol.register(ctx);
  for (const [u, y, v] of lamps) ctx.addLamp(wx(u, v), y, wz(u, v), { intensity: 0.6 });
  return group;
}

const circle = (u: number, v: number, r: number) => ({ x: wx(u, v), z: wz(u, v), r });

const west: Landmark = {
  id: 'lower-sproul-west',
  name: 'Lower Sproul west stairs',
  replaces: [],
  clearProps: [circle(-149.1, -4.6, 2), circle(-160.2, -15.7, 2), circle(-139.8, -17.7, 2), circle(-161.2, -24.9, 2), circle(-183, -22.2, 2), circle(-204.5, -26.9, 2), circle(-143.7, -29.2, 2)],
  views,
  build,
};

export default west;
