/**
 * South entrance of the campus where Telegraph Avenue meets Bancroft Way: the brick corner, the folded concrete canopy on
 * one column, flagpoles, bollards, poster kiosk, planters and the two bus shelters.
 *
 * Facts
 * - Telegraph Avenue ran on to Sather Gate until the 1960s, when the block north of Bancroft became Sproul Plaza; the canopy
 *   belongs to the student center of Vernon DeMars and Donald Hardison. https://en.wikipedia.org/wiki/Sproul_Plaza
 * - Street photos of the corner in the 2015 plaza rebuild's sets, https://www.archdaily.com/804376 , looked at only.
 *
 * Shape and size (plan frame of sproul-hall/frame.ts; heights in metres above sea level)
 * - 2021 lidar surface: canopy 7.9 m square, 87.05 along its north and south edges, 86.45 at the middle of the others, 85.95
 *   over the column; three poles at v 70.2 reaching 95; kiosk 2 m across, 3 m high; bollards 2 m apart on v 71;
 *   walls 83.4-83.7 on ground of 82.4.
 * - 2022 aerial: extent of the red brick, the pale strip along the kerb, a white pop-up stand at u -21.5, v 73.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import { wx, wz } from '../sproul-hall/frame';
import { Model, Solids, assemble, southMats, type P3, type UV } from '../south/model';
import { Ground } from '../south/ground';
import { bins, flagpole, shrub, slatBench, swords } from '../south/parts';

export const CANOPY = { u: -8.65, v: 73.6, h: 3.95, edge: 87.05, mid: 86.45, low: 85.95 }, KIOSK: UV = [-16.8, 77.8], POLES = [-22.6, -20.3, -18.1], BOLLARDS = [-41.2, -39.1, -37, -35, -33, -31.1, -29.3, -27.3, -25.3];

const BRICK = 0xc08268, WALKWAY = 0xcfccc3, ROUGH = 0xa9a294, CAP = 0xbab3a5, CONC = 0xc2bcae, BOARD = 0xc4a88a, STEEL = 0x8e9294, FRAME = 0x1f4f86;

const view = (name: string, u: number, v: number, y: number, tu: number, tv: number, ty: number): LandmarkView => ({ name, pos: [wx(u, v), y, wz(u, v)], target: [wx(tu, tv), ty, wz(tu, tv)] });
const views: LandmarkView[] = [
  view('Sproul Plaza entrance from Bancroft Way', -22, 97, 84, -27, 40, 87),
  view('Canopy at Bancroft and Telegraph', 8, 88, 84.4, -22, 70, 86),
];

/** Kerb line of Bancroft Way as the streets are drawn: it steps out west of Telegraph. */
const kerb = (u: number): number => (u > -25.7 ? 85.05 : u < -44 ? 87.2 : 85.05 + ((-25.7 - u) / 18.3) * 2.15);

function build(ctx: LandmarkCtx): THREE.Object3D {
  const k = new Model(), f = new Model(), sol = new Solids(), gr = new Ground(ctx);
  const lamps: P3[] = [];

  // ---- paving: pale concrete along the street, brick on the corner --------------------------------------------------------------
  // Columns of whole metres share their points, so that no slits open between them.
  const arc = (u: number): number => 80 + 4.4 * Math.sqrt(Math.max(0, 1 - ((u + 12) / 6) ** 2));
  for (let a = -47; a < 0; a++) {
    const b = a + 1, col = (p: (u: number) => number, q: (u: number) => number, t: number, n: number) => gr.patch(k, 'paving', [[a, p(a)], [a, q(a)], [b, q(b)], [b, p(b)]], 0.08, t, 1, n), at = (v: number) => () => v;
    col(at(a < -6 ? 70.4 : 75.2), at(80), BRICK, a < -6 ? 10 : 5);
    if (a < -12) { const c = a < -24 ? WALKWAY : BRICK; col(at(80), at(82), BRICK, 2); col(at(82), at(83), c, 1); col(at(83), at(84.4), c, 1); col(at(84.4), kerb, WALKWAY, 2); }
    else if (a < -6) { col(at(80), arc, BRICK, 4); col(arc, kerb, WALKWAY, 2); } else col(at(80), kerb, WALKWAY, 5);
  }
  for (let a = -86; a < 30; a = a === -47 ? 0 : a + 1) { // the student union's south pavilion stands on the west part
    if (a === -47) continue;
    const inner = (u: number) => (a < -82 ? 75 : a < -52 ? 74.8 + ((u + 82) / 30) * 2.4 : a < 0 ? 70.2 : 75.2);
    gr.patch(k, 'paving', [[a, inner(a)], [a, kerb(a)], [a + 1, kerb(a + 1)], [a + 1, inner(a + 1)]], 0.08, WALKWAY, 1, Math.round((kerb(a) - inner(a)) / 1.5));
  }
  gr.rect(k, 'paving', -52.4, -44, 66.4, 70.3, 0.055, WALKWAY);
  // sidewalk along the student union and Eshleman Hall, and its kerb, which the streets leave out here
  gr.rect(k, 'paving', -178, -104.6, 75, 87.1, 0.08, WALKWAY, 2); gr.rect(k, 'paving', -104.6, -86, 79.9, 87.1, 0.08, WALKWAY, 2);
  for (let u = -178; u < -44; u += 4) {
    const b = Math.min(-44, u + 4), y = (q: number, d: number): P3 => [q, gr.at(q, 87.2) + d, 87.28], z = (q: number, d: number): P3 => [q, gr.at(q, 87.2) + d, 87.08], t = u < -100 || u > -56 ? 0xc4c1b8 : 0xb04338;
    k.quad('paint', y(u, -0.1), y(b, -0.1), y(b, 0.12), y(u, 0.12), t); k.quad('paint', y(u, 0.12), y(b, 0.12), z(b, 0.12), z(u, 0.12), t); k.quad('paint', z(b, 0), z(u, 0), z(u, 0.12), z(b, 0.12), t);
  }

  // ---- canopy: one square shell folded down to a round column, rising from a planter -----------------------------------------------
  {
    const C = CANOPY, t = 0.16, P = (a: number, b: number, d = 0): P3 => [C.u + a * C.h, (b === 0 ? (a === 0 ? C.low : C.mid) : C.edge) + d, C.v + b * C.h];
    for (const [a0, a1] of [[-1, 0], [0, 1]]) {
      // two triangles towards the level edge and one to the side in each quarter
      for (const b of [-1, 1]) {
        const up: P3[][] = [[P(a0, 0), P(a1, 0), P(a1, b)], [P(a0, 0), P(a1, b), P(a0, b)]];
        for (const q of up) { const [x, y, z] = b < 0 ? q : [q[0], q[2], q[1]]; k.tri('paint', x, y, z, 0xb3aea2); const D = (p: P3): P3 => [p[0], p[1] - t, p[2]]; k.tri('paint', D(x), D(z), D(y), BOARD); }
        const A = P(a0, b), B = P(a1, b), d = (p: P3): P3 => [p[0], p[1] - t, p[2]]; if (b > 0) k.quad('paint', d(A), d(B), B, A, CONC); else k.quad('paint', d(B), d(A), A, B, CONC);
      }
      const a = a0 < 0 ? -1 : 1; for (const [b0, b1] of [[-1, 0], [0, 1]]) { const A = P(a, b0), B = P(a, b1), d = (p: P3): P3 => [p[0], p[1] - t, p[2]]; if (a < 0) k.quad('paint', d(A), d(B), B, A, CONC); else k.quad('paint', d(B), d(A), A, B, CONC); }
    }
    for (let i = -11; i <= 11; i++) for (const b of [-1, 1]) f.beam('paint', [C.u + (i / 12) * C.h, C.low + ((C.mid - C.low) * Math.abs(i)) / 12 - t - 0.012, C.v], [C.u + (i / 12) * C.h, C.edge - t - 0.012, C.v + b * C.h], 0.02, 0.012, 0xa98d70); // board joints
    k.post('paint', C.u, C.v, 82, C.low - t + 0.06, 0.36, 18, 0xa39a8b); sol.round(C.u, C.v, 0.36, 82, C.low);
    sol.field((u, v) => C.low + (C.mid - C.low) * (1 - Math.abs(v - C.v) / C.h) * (Math.abs(u - C.u) / C.h) + (C.edge - C.low) * (Math.abs(v - C.v) / C.h), C.u - C.h, C.u + C.h, C.v - C.h, C.v + C.h, 2, 2, 'bancroft-canopy');
    // planter of rough concrete with a ledge to sit on
    const q = { u0: -12.2, u1: -4.5, v0: 70.2, v1: 77 }, g = 81.9, top = 83.5, w = 0.32;
    for (const [a, b, c, d] of [[q.u0, q.u1, q.v1 - w, q.v1], [q.u0, q.u1, q.v0, q.v0 + w], [q.u0, q.u0 + w, q.v0 + w, q.v1 - w], [q.u1 - w, q.u1, q.v0 + w, q.v1 - w]]) { k.block('paint', a, g, c, b, top, d, ROUGH); k.block('paint', a, top, c, b, top + 0.012, d, CAP); sol.box(a, b, g, top, c, d); }
    k.block('paint', -10.6, 83.2, 75, -5.6, 83.72, 75.6, ROUGH); sol.box(-10.6, -5.6, 83.2, 83.72, 75, 75.6);
    k.quad('leaf', [q.u0 + w, 83.22, q.v1 - w], [q.u1 - w, 83.22, q.v1 - w], [q.u1 - w, 83.22, q.v0 + w], [q.u0 + w, 83.22, q.v0 + w], 0x5d4a38); sol.box(q.u0 + w, q.u1 - w, g, 83.22, q.v0 + w, q.v1 - w);
    for (let i = 0; i < 9; i++) shrub(f, -11.2 + (i % 5) * 1.35, 71.2 + Math.floor(i / 5) * 1.1, 83.15, 0.62, 0.8 + 0.25 * Math.sin(i * 4), 10 + i, [0x4f7238, 0x5e8044, 0x46683a][i % 3]);
    slatBench(f, sol, -2.2, 76, gr.at(-2.2, 76) + 0.07, 1.8, '+v', 0x6d5844, 0x3a3b3c, false);
    bins(k, sol, -3.3, 73.2, gr.at(-3.3, 73.2), 1, '+v'); bins(k, sol, 4.4, 76.6, gr.at(4.4, 76.6) + 0.06, 1, '+v');
    for (let i = 0; i < 6; i++) swords(f, -4 + i * 0.9, 75.75, gr.at(-4 + i * 0.9, 75.75) + 0.02, 0.2, 0.42, 8, 30 + i, [0x7f9a4c, 0x93a75a]);
  }
  // wall that holds the lawn, and the planter behind the flagpoles
  gr.wall(k, sol, 'paint', [-4.5, 74.9], [13.5, 74.9], 0.3, 0.75, ROUGH, CAP, [0, -0.9]);
  {
    const a = { u0: -23.7, u1: -12.2, v0: 70.75, v1: 71.15 };
    k.block('paint', a.u0, 81.9, a.v0, a.u1, 83.62, a.v1, ROUGH); k.block('paint', a.u0 - 0.02, 83.62, a.v0 - 0.02, a.u1, 83.64, a.v1 + 0.02, CAP); sol.box(a.u0, a.u1, 81.9, 83.63, a.v0, a.v1);
    k.block('paint', a.u0, 81.9, 69.4, a.u0 + 0.35, 83.3, a.v0, ROUGH); sol.box(a.u0, a.u0 + 0.35, 81.9, 83.3, 69.4, a.v0);
    for (let i = 0; i < 8; i++) shrub(f, -21.2 + (i % 4) * 1.15, 66.4 + Math.floor(i / 4) * 1.5 + Math.sin(i) * 0.3, gr.at(-21 + (i % 4), 67) - 0.05, 0.75, 1.15 + 0.2 * Math.sin(i * 3), 50 + i, [0x55773c, 0x64864a, 0x4a6b3b][i % 3]);
    // flags drawn as plain bands: stripes with a blue corner, white over a red band, blue and gold
    const RED = 0xb23542, WHITE = 0xefece4, BLUE = 0x2b3f78, flags: [number[], boolean][] = [[[RED, WHITE, RED, WHITE, RED, WHITE, RED], true], [[WHITE, WHITE, WHITE, WHITE, WHITE, RED], false], [[0x2d62ab, 0x2d62ab, 0xe3b53e, 0x2d62ab, 0x2d62ab], false]];
    POLES.forEach((u, i) => {
      const y = gr.at(u, 70.2), [rows, corner] = flags[i], n = 7, L = 2.2, H = 1.35, top = y + 12.35, d: UV = [0.82, -0.57];
      flagpole(k, sol, u, 70.2, y, 12.6, null); f.add('metal', new THREE.SphereGeometry(0.15, 12, 8), new THREE.Matrix4().makeTranslation(u, y + 12.75, 70.2), 0xf0eee8);
      const P = (c: number, r: number): P3 => { const t = c / n, w = Math.sin(t * 8 + i) * 0.14 * t; return [u + d[0] * (0.06 + L * 0.8 * t) - d[1] * w, top - (r / rows.length) * H - t * t * 0.95, 70.2 + d[1] * (0.06 + L * 0.8 * t) + d[0] * w]; };
      rows.forEach((t, r) => { for (let c = 0; c < n; c++) k.sheet('paint', P(c, r + 1), P(c + 1, r + 1), P(c + 1, r), P(c, r), corner && c < 3 && r < 4 ? BLUE : t); });
    });
  }

  // ---- bollards, kiosk, stand, hydrant ------------------------------------------------------------------------------------------------
  for (const u of BOLLARDS) { const y = gr.at(u, 71); k.post('paint', u, 71, y - 0.1, y + 0.92, 0.17, 12, 0xb5ab9b, 0.16); f.post('paint', u, 71, y + 0.92, y + 1.02, 0.16, 12, 0xc3baab, 0.08); f.post('paint', u, 71, y + 0.74, y + 0.8, 0.172, 12, 0x7d7569); sol.round(u, 71, 0.17, y, y + 1); }
  {
    const [u, v] = KIOSK, y = gr.at(u, v) + 0.06, r = 0.95, n = 20;
    k.post('paint', u, v, y - 0.1, y + 0.18, r + 0.03, n, 0x55534f); k.post('paint', u, v, y + 0.18, y + 2.62, r, n, 0x8d8378); k.post('metal', u, v, y + 2.62, y + 2.72, r + 0.22, n, 0x73716d); k.post('metal', u, v, y + 2.72, y + 3.02, r + 0.22, n, 0x8a8884, 0.06);
    const paper = [0xf2efe6, 0xe8d9b0, 0xd8e4ee, 0xf0c9c2, 0xcfe3c8, 0xf4e37a, 0x9fc4e2, 0xe58b7a, 0xffffff, 0x3f5f93, 0xd9d4c8];
    for (let i = 0; i < 170; i++) { // sheets of paper, one over the other
      const h = (j: number) => { const x = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; return x - Math.floor(x); };
      const a = h(1) * Math.PI * 2, w = 0.11 + 0.14 * h(2), hh = 0.14 + 0.22 * h(3), c = y + 0.45 + h(4) * 1.95, R = r + 0.008 + (i % 40) * 0.0012;
      const P = (s: number, yy: number): P3 => [u + Math.sin(a + s) * R, yy, v + Math.cos(a + s) * R];
      for (const [p, q] of [[-w, 0], [0, w]]) f.quad('paint', P(p, c - hh), P(q, c - hh), P(q, c + hh), P(p, c + hh), paper[Math.floor(h(5) * paper.length)]);
    }
    sol.round(u, v, r, y, y + 2.9);
  }
  { // pop-up stand with a folding table
    const u0 = -23, u1 = -20.1, v0 = 72.1, v1 = 75, y = gr.at(-21.5, 73.5) + 0.07, c: P3 = [(u0 + u1) / 2, y + 3.05, (v0 + v1) / 2], e = y + 2.15;
    const q: P3[] = [[u0, e, v0], [u0, e, v1], [u1, e, v1], [u1, e, v0]];
    q.forEach((p, i) => { const n = q[(i + 1) % 4]; k.tri('paint', p, n, c, 0xe9edf0); k.tri('paint', n, p, c, 0xcfd5d9); k.sheet('paint', [p[0], e - 0.25, p[2]], [n[0], e - 0.25, n[2]], n, p, 0xdfe5e9); k.beam('metal', [p[0], y, p[2]], [p[0], e, p[2]], 0.04, 0.04, 0xb9bcbe); sol.round(p[0], p[2], 0.05, y, e); });
    k.block('paint', -22.5, y + 0.72, 74.1, -20.6, y + 0.76, 74.8, 0xf0efec); k.block('paint', -22.5, y + 0.2, 74.78, -20.6, y + 0.72, 74.8, 0x2f5e9e); sol.box(-22.5, -20.6, y, y + 0.76, 74.1, 74.8);
    for (let i = 0; i < 5; i++) f.block('paint', -22.3 + i * 0.36, y + 0.76, 74.3, -22.1 + i * 0.36, y + 0.8 + 0.05 * (i % 3), 74.55, [0xd95f4c, 0xf2c84b, 0x5aa36b, 0xf5f4f0, 0x4c7fc0][i]);
    for (const u of [-22, -21]) { f.block('metal', u - 0.22, y + 0.42, 73.2, u + 0.22, y + 0.45, 73.6, 0x3c3e40); f.block('metal', u - 0.22, y + 0.45, 73.16, u + 0.22, y + 0.85, 73.19, 0x3c3e40); for (const s of [-0.2, 0.2]) { f.beam('metal', [u + s, y, 73.2], [u + s, y + 0.43, 73.58], 0.02, 0.02, STEEL); f.beam('metal', [u + s, y, 73.6], [u + s, y + 0.43, 73.2], 0.02, 0.02, STEEL); } }
  }
  { const u = -14, v = 84, y = gr.at(u, v) + 0.06; k.post('metal', u, v, y, y + 0.6, 0.12, 10, 0xe9e9e6); k.post('metal', u, v, y + 0.6, y + 0.78, 0.13, 10, 0x3f74b5, 0.04); f.beam('metal', [u - 0.22, y + 0.45, v], [u + 0.22, y + 0.45, v], 0.12, 0.12, 0xe9e9e6); sol.round(u, v, 0.15, y, y + 0.75); }

  // ---- planter by the student union's south-east corner ----------------------------------------------------------------------------------------------
  {
    const q = { u0: -47.4, u1: -43.2, v0: 71.2, v1: 75.4 }, top = 82.98, w = 0.28;
    for (const [a, b, c, d] of [[q.u0, q.u1, q.v1 - w, q.v1], [q.u0, q.u1, q.v0, q.v0 + w], [q.u0, q.u0 + w, q.v0 + w, q.v1 - w], [q.u1 - w, q.u1, q.v0 + w, q.v1 - w]]) { k.block('paint', a, 81.2, c, b, top, d, ROUGH); sol.box(a, b, 81.2, top, c, d); }
    k.quad('leaf', [q.u0 + w, 82.85, q.v1 - w], [q.u1 - w, 82.85, q.v1 - w], [q.u1 - w, 82.85, q.v0 + w], [q.u0 + w, 82.85, q.v0 + w], 0x5d4a38); sol.box(q.u0 + w, q.u1 - w, 81.2, 82.85, q.v0 + w, q.v1 - w);
    for (let i = 0; i < 5; i++) f.beam('paint', [-45.3 + Math.sin(i * 2) * 0.1, 82.8, 73.3], [-45.3 + Math.sin(i * 2.4) * 0.8, 84.5 + 0.3 * Math.sin(i), 73.3 + Math.cos(i * 2.4) * 0.8], 0.05, 0.05, 0x6e5a46);
    for (let i = 0; i < 7; i++) shrub(f, -45.3 + Math.sin(i * 2.1) * 0.85, 73.3 + Math.cos(i * 2.1) * 0.85, 83.9 + 0.5 * Math.sin(i * 1.7), 0.72, 1.15, 80 + i, [0x8aa05a, 0x7d9650, 0x96aa66][i % 3]);
    for (let i = 0; i < 5; i++) shrub(f, -46.5 + i * 0.75, 72 + (i % 2) * 2.4, 82.8, 0.4, 0.5, 95 + i, 0x66854a);
  }

  // ---- bus shelters -----------------------------------------------------------------------------------------------------------------------------------------
  for (const u of [-1.8, 14.2]) {
    const y = gr.at(u, 83) + 0.06, a = u - 1.95, b = u + 1.95, v0 = 82.1, v1 = 83.6, e = y + 2.3;
    for (const p of [a, u, b]) k.beam('metal', [p, y, v0], [p, e, v0], 0.08, 0.08, FRAME); for (const p of [a, b]) k.beam('metal', [p, y, v1], [p, e, v1], 0.08, 0.08, FRAME);
    const n = 6; for (let i = 0; i < n; i++) { const h = (j: number): P3 => [0, e + Math.sin((Math.PI * j) / n) * 0.36, v0 - 0.1 + ((v1 - v0 + 0.35) * j) / n], p = h(i), q = h(i + 1); k.sheet('paint', [a - 0.1, p[1], p[2]], [a - 0.1, q[1], q[2]], [b + 0.1, q[1], q[2]], [b + 0.1, p[1], p[2]], 0xcfd6d8); }
    k.block('metal', a - 0.1, e - 0.14, v1 + 0.15, b + 0.1, e + 0.02, v1 + 0.25, FRAME); k.block('metal', a - 0.1, e - 0.14, v0 - 0.12, b + 0.1, e + 0.02, v0 - 0.02, FRAME);
    k.sheet('glass', [a + 0.06, y + 0.25, v0], [u - 0.05, y + 0.25, v0], [u - 0.05, e - 0.15, v0], [a + 0.06, e - 0.15, v0], 0xffffff); k.sheet('glass', [u + 0.05, y + 0.25, v0], [b - 0.06, y + 0.25, v0], [b - 0.06, e - 0.15, v0], [u + 0.05, e - 0.15, v0], 0xffffff);
    k.block('metal', b - 0.06, y + 0.3, v0 + 0.15, b + 0.08, y + 2.1, v1 - 0.1, FRAME); // case for posters, left plain
    for (const s of [-0.07, 0.09]) k.sheet('paint', [b + s, y + 0.42, v0 + 0.25], [b + s, y + 0.42, v1 - 0.2], [b + s, y + 1.98, v1 - 0.2], [b + s, y + 1.98, v0 + 0.25], 0xdfe6e4);
    k.block('metal', a + 0.4, y + 0.42, v0 + 0.15, b - 0.6, y + 0.47, v0 + 0.5, 0x6d7173); for (const p of [a + 0.6, b - 0.8]) k.block('metal', p - 0.03, y, v0 + 0.25, p + 0.03, y + 0.42, v0 + 0.4, 0x55595b);
    sol.box(a, b, y, e, v0 - 0.05, v0 + 0.05, false); sol.box(b - 0.06, b + 0.08, y, y + 2.1, v0 + 0.15, v1 - 0.1, false); sol.box(a + 0.4, b - 0.6, y, y + 0.47, v0 + 0.15, v0 + 0.5); sol.box(a - 0.1, b + 0.1, e, e + 0.36, v0, v1 + 0.2);
    lamps.push([u, e - 0.15, (v0 + v1) / 2]);
  }
  lamps.push([CANOPY.u, 85.6, CANOPY.v + 1.6], [-36, 85.6, 71]);

  // ---- assembly ---------------------------------------------------------------------------------------------------------------------------------------------------
  const group = assemble('bancroft-entrance', k, f, southMats(ctx), [-20, 77], 84, 110);
  sol.register(ctx);
  for (const [u, y, v] of lamps) ctx.addLamp(wx(u, v), y, wz(u, v), { intensity: 0.45 });
  return group;
}

const circle = (u: number, v: number, r: number) => ({ x: wx(u, v), z: wz(u, v), r });

const entrance: Landmark = {
  id: 'bancroft-entrance',
  name: 'Bancroft Way entrance',
  replaces: [],
  // Lidar "trees" that are the flagpoles and the traffic signal's arm.
  clearTrees: [circle(-21.9, 70.1, 1.5), circle(-43, 80.7, 1.5)],
  views,
  build,
};

export default entrance;
