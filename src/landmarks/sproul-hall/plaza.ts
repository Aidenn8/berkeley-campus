/**
 * Upper Sproul Plaza around the hall: small dark pavers laid on the diagonal between Sather Gate and Bancroft Way
 * with the round paving south of the gate, the brick field with its 7.4 m grid of pale bands and thin dark
 * diagonals round Ludwig's Fountain, the panelled landings of the Savio Steps, the lawn walls with their slatted
 * benches, the bulletin kiosks, the Circle of Freedom and the lantern posts.
 */
import * as THREE from 'three';
import type { LandmarkCtx } from '../types';
import { trs } from './kit';
import { FOUNTAIN, STEPS, CB, toU, toV } from './frame';
import { Solids, type Model, type P3, type UV } from '../south/model';
import { Ground } from '../south/ground';
import { bins, flight, handrail, hedge, lantern, planter, slatBench, swords } from '../south/parts';

const g = (v: number) => new THREE.Color(v, v, v);
const PAVER = 0x8b8a88;
const BRICK = new THREE.Color(0xc98a76);
const BAND = 0xb3afa5;
const LINE = 0x5f6262;
const LIGHT = 0xb9b6ae;
const PANEL = 0xc2b2a4;
const PANEL_LINE = new THREE.Color(0xb3705f);
const CONC = 0xa8a59b, CONC2 = 0xb7b4aa;
const SLAT = 0x8d8577;

/** Grid of the brick field: bands every 7.4 m (2021 aerial image), 0.65 m wide. */
export const GRID_U = [-54.2, -47.0, -39.7, -32.3, -24.9];
export const GRID_V = [-15.1, -7.4, -0.3, 7.1, 14.3];
/** Circle of Freedom: a granite disc 1.8 m across on a crossing of the grid. */
export const CIRCLE: UV = [-32.3, 7.1];
/** Round paving south of Sather Gate (plan centre, radius). */
export const ROSETTE = { u: -34.2, v: -69.4, r: 11.7 };
const MLK_U = -44.0;
/** The paths along the ends of the hall (v from, to): steps at the plaza, a landing at 83.45 and a second flight to 84.4 (lidar). */
const SIDE: UV[] = [[-52.8, -48.2], [46.9, 51.6]];

export function buildPlaza(ctx: LandmarkCtx, k: Model, fine: Model, levels: { L1: number; L2: number }, extraLamps: [number, number, number][] = []): { solids: Solids; lamps: [number, number, number][] } {
  const gr = new Ground(ctx), sol = new Solids();
  const lamps: [number, number, number][] = [];

  // ---- dark pavers north and south of the brick field ---------------------------------------------------------
  gr.rect(k, 'pavers', -49.4, -22.6, -74.2, -15.4, 0.06, PAVER);
  gr.rect(k, 'pavers', MLK_U, -22.6, 14.6, 70.4, 0.06, PAVER);
  // pale concrete along the lawn walls, and the concrete forecourt of the cafe terrace
  gr.rect(k, 'paving', -22.6, -21.0, -74.2, STEPS.vMin, 0.062, LIGHT);
  gr.rect(k, 'paving', -22.6, -21.0, STEPS.vMax, 68.2, 0.062, LIGHT);
  gr.rect(k, 'paving', -53.4, -45.0, -57.4, -15.4, 0.07, LIGHT);
  gr.rect(k, 'paving', -57.2, -53.4, -24.4, -15.4, 0.07, LIGHT);
  for (let i = 0; i < 6; i++) gr.strip(k, 'paving', [-45.2, -51 + i * 7], [-53.2, -54.5 + i * 7], 0.5, 0.085, 0xc9c6be);
  // thin brick-red lines in the pavers
  for (const v of [-58, -44, -30, 22, 36, 50, 64]) gr.strip(k, 'paving', [v < 0 ? -45 : MLK_U, v], [-22.6, v], 0.07, 0.075, PANEL_LINE, 2);
  // round paving: a pale rim, a pale field and spokes, running under the brick apron of Sather Gate
  const clear = (u: number, v: number) => v > -80.4 && (Math.abs(u + 34.84) < 9 || v > -76);
  gr.ring(k, 'paving', ROSETTE.u, ROSETTE.v, ROSETTE.r - 0.35, ROSETTE.r, 0.082, 0xa9a59f, 96, 1, clear);
  gr.ring(k, 'pavers', ROSETTE.u, ROSETTE.v, 0.6, ROSETTE.r - 0.35, 0.074, (i) => [0x9d9b97, 0x949390][(i >> 3) & 1], 96, 12, clear);
  gr.ring(k, 'paving', ROSETTE.u, ROSETTE.v, 0, 0.6, 0.084, 0xc7c4bc, 20);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2; if (!clear(ROSETTE.u + Math.cos(a) * 11.3, ROSETTE.v + Math.sin(a) * 11.3)) continue; gr.strip(k, 'paving', [ROSETTE.u + Math.cos(a) * 0.6, ROSETTE.v + Math.sin(a) * 0.6], [ROSETTE.u + Math.cos(a) * (ROSETTE.r - 0.35), ROSETTE.v + Math.sin(a) * (ROSETTE.r - 0.35)], 0.14, 0.083, 0xb2aea7); }

  // ---- brick field -----------------------------------------------------------------------------------------------
  const U0 = -56.8, U1 = STEPS.f1[0], V0 = GRID_V[0], V1 = GRID_V[4], Vw = GRID_V[3];
  gr.rect(k, 'paving', U0, U1, V0, Vw, 0.065, BRICK);
  gr.rect(k, 'paving', MLK_U, U1, Vw, V1, 0.065, BRICK);
  gr.rect(k, 'paving', U1, -22.0, V0, V1, 0.066, LIGHT);
  const BW = 0.65;
  for (const v of GRID_V) gr.strip(k, 'paving', [v > Vw ? MLK_U : U0, v], [U1, v], BW, 0.09, BAND);
  for (const u of GRID_U) gr.strip(k, 'paving', [u, V0], [u, u > MLK_U ? V1 : Vw + 0.3], BW, 0.092, BAND);
  const us = [U0, ...GRID_U.slice(1), U1], fu = toU(FOUNTAIN.x, FOUNTAIN.z), fv = toV(FOUNTAIN.x, FOUNTAIN.z);
  for (let i = 1; i < us.length - 1; i++) for (let j = 0; j < 4; j++) {
    const a = us[i], b = us[i + 1], c = GRID_V[j], d = GRID_V[j + 1];
    if (j === 3 && b <= MLK_U) continue;
    for (const [p, q] of [[[a, c], [b, d]], [[a, d], [b, c]]] as [UV, UV][]) {
      // lines stop at the fountain's apron and the Circle of Freedom
      let P = p, Q = q;
      for (const [cu, cv, r] of [[fu, fv, 5.3], [CIRCLE[0], CIRCLE[1], 0.95]]) {
        const clip = (A: UV, B: UV): UV => { for (let t = 0; t <= 1; t += 0.02) { const x: UV = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]; if (Math.hypot(x[0] - cu, x[1] - cv) > r) return x; } return B; };
        P = clip(P, Q); Q = clip(Q, P);
      }
      if (Math.hypot(P[0] - Q[0], P[1] - Q[1]) > 0.5) gr.strip(k, 'paving', P, Q, 0.13, 0.086, LINE, 1.6);
    }
  }

  // ---- Ludwig's Fountain --------------------------------------------------------------------------------------------
  {
    const gy = gr.at(fu, fv), n = 48, R = FOUNTAIN.r;
    gr.ring(k, 'paving', fu, fv, R - 0.05, 5.2, 0.1, 0x8f8d86, n, 2);
    // rim with sharp edges standing on a recessed dark base
    const hoop = (r0: number, y0: number, r1: number, y1: number, c: THREE.Color): void => k.add('stone', new THREE.LatheGeometry([new THREE.Vector2(r0, y0), new THREE.Vector2(r1, y1)], n), trs(fu, gy, fv), c);
    const cast = new THREE.Color(0.68, 0.63, 0.54), top = new THREE.Color(0.75, 0.71, 0.63);
    hoop(R - 0.09, -0.3, R - 0.09, 0.17, g(0.16)); hoop(R - 0.09, 0.17, R, 0.17, cast); hoop(R, 0.17, R, 0.44, cast); hoop(R, 0.44, R - 0.03, 0.46, top); hoop(R - 0.03, 0.46, 2.95, 0.46, top); hoop(2.95, 0.46, 2.95, -0.3, cast);
    k.add('stone', new THREE.CylinderGeometry(2.96, 2.96, 0.1, n), trs(fu, gy + 0.02, fv), new THREE.Color(0.42, 0.5, 0.52));
    const wl = gy + 0.26;
    k.add('water', new THREE.CircleGeometry(2.96, n), trs(fu, wl, fv, -Math.PI / 2, 0, 0));
    // low bubbling jets
    for (const [x, h] of [[0, 0.75], [-1.35, 0.42], [1.35, 0.42]]) {
      k.add('water', new THREE.ConeGeometry(h * 0.2, h, 8, 1, true), trs(fu + x, wl + h / 2 - 0.02, fv), g(1.6));
      k.add('water', new THREE.SphereGeometry(h * 0.55, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), trs(fu + x, wl, fv, 0, 0, 0, 1, 0.35, 1), g(1.5));
    }
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.5) / 16) * Math.PI * 2, r = (2.95 + R) / 2, c = fu + Math.cos(a) * r, d = fv + Math.sin(a) * r;
      const t = [[-0.72, -0.33], [0.72, -0.33], [0.72, 0.33], [-0.72, 0.33]].map(([x, y]) => [c + Math.cos(a) * y - Math.sin(a) * x, d + Math.sin(a) * y + Math.cos(a) * x] as UV);
      sol.poly(t, gy - 0.3, gy + 0.43, true);
    }
  }

  // ---- Circle of Freedom: pale granite disc with a lettered ring and a palm of bare soil in the middle -------------
  gr.ring(k, 'paving', CIRCLE[0], CIRCLE[1], 0.09, 0.91, 0.11, 0xd9d8d2, 36);
  gr.ring(k, 'paving', CIRCLE[0], CIRCLE[1], 0.62, 0.72, 0.115, (i) => (i % 5 === 4 ? 0xd9d8d2 : 0xa9a8a2), 40);
  gr.ring(k, 'paving', CIRCLE[0], CIRCLE[1], 0, 0.09, 0.112, 0x6b5440, 12);

  // ---- landings of the Savio Steps: exposed-aggregate panels between single courses of brick ------------------------
  const tiles = (u0: number, u1: number, v0: number, v1: number, y: number) => {
    k.block('paving', u0 + 0.05, y, v0 + 0.05, u1 - 0.05, y + 0.012, v1 - 0.05, PANEL);
    const nu = Math.max(1, Math.round((u1 - u0 - 0.8) / 2.45)), nv = Math.round((v1 - v0 - 0.8) / 2.45);
    const L = (a: number, b: number, c: number, d: number) => k.quad('paving', [a, y + 0.018, d], [b, y + 0.018, d], [b, y + 0.018, c], [a, y + 0.018, c], PANEL_LINE);
    for (let i = 0; i <= nu; i++) { const u = u0 + 0.4 + ((u1 - u0 - 0.8) * i) / nu; L(u - 0.1, u + 0.1, v0 + 0.3, v1 - 0.3); }
    for (let i = 0; i <= nv; i++) { const v = v0 + 0.4 + ((v1 - v0 - 0.8) * i) / nv; L(u0 + 0.3, u1 - 0.3, v - 0.1, v + 0.1); }
  };
  tiles(STEPS.f1[1], STEPS.f2[0], STEPS.vMin, STEPS.vMax, levels.L1);
  tiles(STEPS.f2[1], STEPS.main[0], STEPS.vMin, STEPS.vMax, levels.L2);

  // ---- planters of flax at the ends of the second flight, box hedges, lawn walls ------------------------------------
  for (const s of [-1, 1]) {
    const v = s < 0 ? STEPS.vMin + 0.1 : STEPS.vMax - 0.1, va = s < 0 ? v - 2.7 : v, y = levels.L1;
    const soil = planter(k, sol, -15.6, -12.6, va, va + 2.7, Math.min(y, gr.lowest(-15.6, -12.6, va, va + 2.7)) - 0.3, levels.L2 + 0.55, 0xa9a297);
    swords(fine, -14.1, va + 1.35, soil, 1.35, 1.75, 90, 3 + s, [0x7f9a4a, 0x8fa552, 0x6c8740, 0xa3ab5c]);
    hedge(k, -19.9, -16.6, s < 0 ? -20.2 : 15.2, s < 0 ? -16.9 : 18.6, gr.at(-18, s * 17.5) - 0.1, 1.05, 5 + s, 0x6f9038);
    const h0 = s > 0 ? STEPS.vMax + 0.6 : CB.v0 + 0.6, h1 = s > 0 ? CB.v1 - 0.6 : STEPS.vMin - 0.6;
    hedge(k, CB.u0 - 1.5, CB.u0 - 0.15, h0, h1, gr.lowest(CB.u0 - 1.5, CB.u0 - 0.2, h0, h1) - 0.1, 1.15, 9 + s, 0x58783a);
  }
  for (const [va, vb] of [[-71.8, SIDE[0][0]], [SIDE[0][1], STEPS.vMin - 0.1], [STEPS.vMax + 0.1, SIDE[1][0]], [SIDE[1][1], 67.6]]) gr.wall(k, sol, 'paint', [-20.8, va], [-20.8, vb], 0.42, 0.62, CONC, CONC2, [0.9, 0]);
  for (const v of [-66.5, -62.3, -43.6, -36.2, -28.8, -22.6, 21.5, 27, 33.5, 40.5, 56.5, 62.5]) slatBench(fine, sol, -21.45, v, gr.at(-21.45, v) + 0.06, 2.6, '-u', SLAT, 0x24282a);
  bins(fine, sol, -21.7, -17.6, gr.at(-21.7, -17.6) + 0.06, 3, '-u');
  bins(fine, sol, -21.7, 45, gr.at(-21.7, 45) + 0.06, 2, '-u');
  bins(fine, sol, -45.8, -14.2, gr.at(-45.8, -14.2) + 0.06, 3, '+u');

  // ---- paths along the ends of the hall: three steps, a landing framed in brick, six steps, low walls against the lawns ----
  for (const [v0, v1] of SIDE) {
    const a = v0 + 0.02, b = v1 - 0.02, y0 = gr.highest(-23.4, -22.5, a, b) + 0.07, y1 = 83.47, y2 = 84.42, AGG = 0x9c988d, STRIP = 0x93614f;
    flight(k, sol, 'paint', { u0: -22.5, u1: -21.36, v0: a, v1: b }, '+u', y0, y1, 3, y0 - 0.6, 0xaba79d, 0x55534f);
    k.block('paint', -21.36, y0 - 0.6, a, -18.2, y1, b, AGG, 'b'); sol.box(-21.36, -18.2, y0 - 0.6, y1, a, b);
    flight(k, sol, 'paint', { u0: -18.2, u1: -15.92, v0: a, v1: b }, '+u', y1, y2, 6, y0 - 0.3, 0xaba79d, 0x55534f);
    k.block('paint', -15.92, y2 - 0.7, a, -13.4, y2, b, AGG, 'b'); sol.box(-15.92, -13.4, y2 - 0.7, y2, a, b);
    const band = (u0: number, u1: number, c: number, d: number, y: number) => k.quad('paint', [u0, y + 0.006, d], [u1, y + 0.006, d], [u1, y + 0.006, c], [u0, y + 0.006, c], STRIP);
    for (const [p, q, y] of [[-20.6, -18.7, y1], [-15.2, -13.4, y2]]) { band(p, q, a + 0.45, a + 0.68, y); band(p, q, b - 0.68, b - 0.45, y); band(p, p + 0.23, a + 0.68, b - 0.68, y); }
    for (const [v, s] of [[v0 - 0.2, -1], [v1 + 0.2, 1]]) gr.wall(k, sol, 'paint', [-20.6, v], [-13.4, v], 0.4, 0.3, CONC, CONC2, [0, s * 0.9], 1.2);
    for (const v of [a + 0.25, b - 0.25]) {
      handrail(fine, 'metal', [[-22.8, y0 - 0.02, v], [-22.5, y0, v], [-21.36, y1, v], [-18.2, y1, v], [-15.92, y2, v], [-15.5, y2, v]], 0x2c2e31, { mid: false });
      for (const [p, q, y] of [[-22.8, -21.2, y0], [-18.4, -15.5, y1]]) sol.box(p, q, y, y + 0.9, v - 0.04, v + 0.04, false);
    }
  }

  // ---- bulletin kiosks: long blue-roofed boxes layered with posters, and the small wooden one near Bancroft --------
  const papers = [0xd9d5cb, 0xc9b24e, 0xb5533f, 0x4f79a8, 0xe3e0d8, 0x7a9c58, 0xd0cdc4, 0xc98a4a, 0x8d6a9a, 0xe8e6df, 0x3d4f6b, 0xd8c9a8];
  for (const v of [-38.6, -31.4, 29.2, 37.4]) {
    const u = -29.5, y = gr.at(u, v) + 0.05, L = 1.5;
    k.block('paint', u - 0.42, y, v - L, u + 0.42, y + 2.2, v + L, 0x27354d);
    k.block('paint', u - 0.72, y + 2.2, v - L - 0.35, u + 0.72, y + 2.3, v + L + 0.35, 0x2f4f80, '');
    k.quad('paint', [u - 0.72, y + 2.3, v - L - 0.35], [u - 0.72, y + 2.3, v + L + 0.35], [u, y + 2.62, v + L], [u, y + 2.62, v - L], 0x3a64a0);
    k.quad('paint', [u + 0.72, y + 2.3, v + L + 0.35], [u + 0.72, y + 2.3, v - L - 0.35], [u, y + 2.62, v - L], [u, y + 2.62, v + L], 0x3a64a0);
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) {
      const h = Math.abs(Math.sin(i * 12.9 + j * 78.2 + v * 3.7 + s) * 43758.5) % 1, h2 = Math.abs(Math.sin(i * 39.3 + j * 11.1 + v * 1.7 - s) * 24634.6) % 1;
      if (h < 0.12) continue;
      const c = v - L + 0.2 + i * 0.325 + (h2 - 0.5) * 0.06, w = 0.11 + 0.05 * h, b = y + 0.35 + j * 0.46 + h2 * 0.05, o = u + s * (0.43 + 0.004 * ((i + j) % 3)), t = papers[Math.floor(h * 997) % papers.length];
      const A: P3 = [o, b, c - w], B: P3 = [o, b, c + w], C: P3 = [o, b + 0.4, c + w], D: P3 = [o, b + 0.4, c - w];
      if (s < 0) fine.quad('paint', A, B, C, D, t); else fine.quad('paint', B, A, D, C, t);
    }
    sol.box(u - 0.45, u + 0.45, y - 0.2, y + 2.4, v - L, v + L, false);
  }
  {
    const u = -30, v = 53.7, y = gr.at(u, v) + 0.05, wood = 0xb59a66;
    for (const a of [-0.42, 0.42]) for (const b of [-0.75, 0.75]) k.block('paint', u + a - 0.05, y, v + b - 0.05, u + a + 0.05, y + 2.45, v + b + 0.05, wood);
    k.block('paint', u - 0.05, y + 0.9, v - 0.75, u + 0.05, y + 2.3, v + 0.75, 0x4f86ad, '');
    k.sheet('paint', [u - 0.95, y + 2.35, v + 1.15], [u, y + 2.95, v + 1.15], [u, y + 2.95, v - 1.15], [u - 0.95, y + 2.35, v - 1.15], 0x2f80c4);
    k.sheet('paint', [u, y + 2.95, v + 1.15], [u + 0.95, y + 2.35, v + 1.15], [u + 0.95, y + 2.35, v - 1.15], [u, y + 2.95, v - 1.15], 0x2f80c4);
    sol.box(u - 0.5, u + 0.5, y, y + 2.4, v - 0.8, v + 0.8, false);
  }

  // ---- lantern posts --------------------------------------------------------------------------------------------------
  const lampAt = (u: number, v: number, y: number, h: number, tint?: number) => lamps.push([u, v, lantern(fine, sol, u, v, y, h, tint)]);
  for (const [u, v] of [[-19.9, -60.5], [-19.9, -33], [-19.9, -16.8], [-19.9, 15], [-19.9, 43.5], [-19.9, 64], [-49.2, -60.5], [-46.2, -35.5], [-53.8, -13.2]]) lampAt(u, v, gr.at(u, v), 3.6);
  for (const [u, v, y] of extraLamps) lampAt(u, v, y, 2.5, 0x4f6657);

  return { solids: sol, lamps };
}
