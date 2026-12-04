/**
 * Zellerbach Hall and Zellerbach Playhouse, on the west side of Lower Sproul.
 *
 * Facts
 * - Opened 1968, by Vernon DeMars: a 2,000-seat auditorium and a 500-seat playhouse sharing one stage block, faced in
 *   board-marked concrete with a two-storey glass lobby toward the plaza. https://en.wikipedia.org/wiki/Zellerbach_Hall
 * - Photos on Wikimedia Commons, Category:Zellerbach Hall (front by day from the south-east, front at dusk), and the
 *   plaza photos on https://www.archdaily.com/804376, all looked at only.
 *
 * Shape and size (plan frame of sproul-hall/frame.ts; heights in metres above sea level)
 * - Plan from the OSM footprints and the 2021 lidar surface (0.5 m): lobby ring 62 x 44 m with its roof at 90.75 and
 *   parapet 92.0; auditorium, an octagon 31 x 38 m, roof 98.5 rising to 99.7 and parapet 100.3; stage tower 16 x 30 m to
 *   106.1 with a rim and plant at 107.4; balcony over the doors at 83.6-83.9, v 14-29.
 * - Playhouse 26 x 49 m: roofs 88.1, its own stage tower 97.5; at the north end a sloping metal roof from 82 to 88.1 between two low
 *   terraces (82.5), over a concrete canopy 4 m above the forecourt (78.36).
 * - That canopy, the name on it, the show window and the doors under it: "Zellerbach Playhouse" by rocor, Flickr 8134139305, measured on the photo.
 * - Front: six bays of 7.3 m, two windows each (photos). Plaza 79.8 at the front, ground 76 round the other three sides.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import { wx, wz } from '../sproul-hall/frame';
import { Model, Solids, Wall, assemble, southMats, walls, warmGlass, type P3, type UV } from '../south/model';
import { flagpole, flight, handrail, railing, shrub, text } from '../south/parts';

export const FRONT = -136.55, LOBBY_ROOF = 90.75, PARAPET = 92, TOWER = { u0: -197, u1: -181, v0: 10, v1: 40.3, top: 107.2 };
/** Auditorium walls, counter-clockwise from above. */
export const HOUSE: UV[] = [[-152.5, 5.9], [-173.6, 6.1], [-180.6, 11.6], [-180.6, 38.3], [-174, 44.1], [-152.2, 44.3], [-150.2, 37], [-149.2, 29], [-149.2, 21.5], [-150.1, 14]];

const CONC = 0xb7b0a2, CONC2 = 0xa8a193, PALE = 0xc4beb1, HOUSE_RED = 0x80483f, RIB = 0x8f5348, FRAME = 0x2f2e2d, ROOF = 0x8e8f8c, TAR = 0x6f6768;

const view = (name: string, u: number, v: number, y: number, tu: number, tv: number, ty: number): LandmarkView => ({ name, pos: [wx(u, v), y, wz(u, v)], target: [wx(tu, tv), ty, wz(tu, tv)] });
const views: LandmarkView[] = [
  view('Zellerbach Hall', -112, 46, 81.4, -142, 22, 88),
  view('Zellerbach Hall, the front', -101, 26, 81.5, -137, 25.5, 87),
  view('Zellerbach Playhouse', -238, 62, 78.6, -210, 30, 88),
  view('Zellerbach Playhouse, the entrance', -216.2, -21.6, 80.1, -209.5, -8, 81),
];

/** Entrance of the Playhouse: plan lines v of the canopy's face, the show window, the doors, and the foot and head of the roof; its floor. */
export const HALL = { face: -10.8, window: -8.4, doors: -6.3, foot: -9.2, head: 0.4, end: 3.1, floor: 78.36, soffit: 80.8, top: 82.4, door0: -213.4, door1: -203.4 };

/** North end of the Playhouse: a deep concrete canopy with the name, the doors and the show window under it, the metal roof above. */
function northEnd(k: Model, f: Model, sol: Solids, U0: number, U1: number, g: number): void {
  const H = HALL, A = -220.8, B = -203.3, sl = 0x8fa3a1, dark = 0x24211f, y1 = 88.15;
  const N = new Wall([U1, H.face], [U0, H.face]), at = (u: number): number => U1 - u; // s runs from the east end
  // canopy and the terraces either side of the roof
  const slab = (u0: number, u1: number, v0: number, v1: number, b: number, t: number, skip: string): void => k.block('paint', u0, b, v0, u1, t, v1, CONC2, skip);
  slab(U0, U1, H.face, H.foot, H.soffit, H.top - 0.02, ''); slab(U0, A, H.foot, H.end, H.soffit, H.top, ''); slab(B, U1, H.foot, H.end, H.soffit, H.top, '');
  for (let i = 1; i < 4; i++) N.box(f, 'paint', 0, N.len, H.soffit + i * 0.4, H.soffit + i * 0.4 + 0.012, 0, 0.004, 0x938c7e, 'f'); // marks of the boards
  text(f, 'paint', N, 'The Playhouse', at(-210.6), 81.18, 0.74, 0.03, dark, { weight: 1.25, track: 1 });
  // walls behind: the show window in the west, the doors set further back, the box office in the east
  const back = new Wall([U1, H.window], [U0, H.window]), w0 = at(H.door0), bo = at(H.door1);
  back.punched(k, 'paint', w0, back.len, g, H.soffit, [{ y0: H.floor + 0.42, y1: H.floor + 2.02, at: [[w0 + 0.35, back.len - 1.2]] }], 0.3, CONC, CONC2);
  back.glazing(k, f, w0 + 0.35, back.len - 1.2, H.floor + 0.42, H.floor + 2.02, { o: -0.28, glass: 'foyer', cols: 4, tint: FRAME, bar: 0.08 });
  back.rect(k, 'paint', 0, bo, g, H.soffit, 0, CONC); back.glazing(k, f, 1.9, 3.5, H.floor + 0.95, H.floor + 2, { o: 0.02, glass: 'foyer', cols: 2, tint: FRAME, bar: 0.07 }); text(f, 'paint', back, 'BOX OFFICE', 2.7, H.floor + 2.14, 0.17, 0.03, 0xcfc6ae);
  for (const u of [H.door0, H.door1]) k.sheet('paint', [u, g, H.window], [u, g, H.doors], [u, H.soffit, H.doors], [u, H.soffit, H.window], CONC2);
  const d = new Wall([H.door1, H.doors], [H.door0, H.doors]); d.rect(k, 'paint', 0, d.len, H.floor + 2.22, H.soffit, 0.01, 0x4b4036);
  d.glazing(k, f, 0.2, d.len - 0.1, H.floor, H.floor + 2.22, { o: 0, glass: 'foyer', cols: 9, tint: dark, bar: 0.11, out: 0.07 });
  for (let i = 0; i < 4; i++) { const s = 1.22 + i * 2.2; d.box(f, 'metal', s - 0.16, s - 0.1, H.floor + 0.75, H.floor + 1.45, 0.06, 0.12, 0xb9b3a4, 'flrtb'); d.box(f, 'metal', s + 0.1, s + 0.16, H.floor + 0.75, H.floor + 1.45, 0.06, 0.12, 0xb9b3a4, 'flrtb'); }
  for (let i = 0; i < 16; i++) { const s = 0.5 + (i * (d.len - 1)) / 15; d.box(f, 'foyer', s - 0.04, s + 0.04, H.floor + 2.27, H.floor + 2.35, 0.02, 0.09, 0xffffff, 'flrb'); } // row of bulbs over the doors
  k.quad('paving', [U0, H.floor, H.doors], [U1, H.floor, H.doors], [U1, H.floor, H.face - 0.4], [U0, H.floor, H.face - 0.4], 0xa8a59e);
  // ends of the building beside the recess, and the long sides under the terraces
  for (const [u, s] of [[U0, 1], [U1, -1]] as const) { const p: P3[] = [[u, g, H.window], [u, g, H.end], [u, H.soffit, H.end], [u, H.soffit, H.window]]; if (s > 0) k.quad('paint', p[0], p[1], p[2], p[3], CONC2); else k.quad('paint', p[1], p[0], p[3], p[2], CONC2); }
  // the roof: standing seams of blue-grey metal, its concrete sides, the beam along its head
  k.quad('metal', [A, y1 - 0.25, H.head], [B, y1 - 0.25, H.head], [B, 82, H.foot], [A, 82, H.foot], sl);
  for (let i = 0; i <= 28; i++) { const u = A + 0.05 + ((B - A - 0.1) * i) / 28; f.quad('metal', [u - 0.035, y1 - 0.2, H.head], [u + 0.035, y1 - 0.2, H.head], [u + 0.035, 82.05, H.foot], [u - 0.035, 82.05, H.foot], 0x7a8d8b); }
  for (const u of [A, B]) { k.tri('paint', [u, 81.9, H.foot], [u, 81.9, H.head], [u, y1 - 0.25, H.head], CONC2); k.tri('paint', [u, 81.9, H.head], [u, 81.9, H.foot], [u, y1 - 0.25, H.head], CONC2); }
  k.block('paint', A, 82, H.head, B, y1, H.end + 0.1, CONC2); k.block('paint', -218.3, 87, H.head - 0.55, -205.7, 88.75, H.head + 0.5, 0xcbc6ba, '');
  railing(f, 'metal', [[B + 0.2, H.top, H.face + 0.25], [U1 - 0.2, H.top, H.face + 0.25], [U1 - 0.2, H.top, H.end - 0.2]], 0x8d5a3a, { bars: false, rails: 2 });
  // colliders: the walls round the recess, the canopy overhead, the roof
  sol.poly([[U0, H.window], [U0, H.end], [H.door0, H.end], [H.door0, H.window]], g, H.soffit, true); sol.poly([[H.door1, H.window], [H.door1, H.end], [U1, H.end], [U1, H.window]], g, H.soffit, true); sol.poly([[H.door0, H.doors], [H.door0, H.end], [H.door1, H.end], [H.door1, H.doors]], g, H.soffit, true);
  sol.poly([[U0, H.face], [U0, H.end], [U1, H.end], [U1, H.face]], H.soffit, H.top, true); sol.ramp([A, y1 - 0.25, H.head], [B, y1 - 0.25, H.head], [B, 82, H.foot], [A, 82, H.foot], 'playhouse-roof'); sol.poly([[A, -4], [A, H.end], [B, H.end], [B, -4]], H.top, 84.8, false); sol.poly([[A, H.head], [A, H.end], [B, H.end], [B, H.head]], H.top, y1, true);
  sol.poly([[U0, H.face - 0.4], [U0, H.doors], [U1, H.doors], [U1, H.face - 0.4]], g, H.floor, true);
}

/**
 * Forecourt of the Playhouse, two metres over the walk (the survey's bare ground runs under it): steps and a low climb from the north, broad stairs
 * from the west, a ramp down to the east, planted banks in between. Levels and edges from the lidar; the banks' planting is made up.
 */
function forecourt(k: Model, f: Model, sol: Solids): void {
  const y = HALL.floor, W0 = -224.6, E = -195, N = -16, low = 75.6, mid = 76.86, pave = 0xa8a59e, step = 0xa3a096, nose = 0x8d897f, kerb = 0xb3ada0, IVY = 0x46592f, rail = 0x4a4c4d;
  const floor = (u0: number, u1: number, v0: number, v1: number, h: number): void => { k.quad('paving', [u0, h, v1], [u1, h, v1], [u1, h, v0], [u0, h, v0], pave); k.block('paint', u0, low, v0, u1, h - 0.01, v1, step, 'bt'); sol.box(u0, u1, low, h, v0, v1); };
  floor(W0, E, N, HALL.face - 0.4, y); floor(-198.7, E, HALL.face - 0.4, -8, y); floor(-213.4, -211.2, -20.1, N, y - 0.06); floor(-211.4, -202.6, -21.9, -20.1, mid); floor(-205, -202.6, -20.1, N - 0.9, mid);
  flight(k, sol, 'paint', { u0: -211.4, u1: -202.6, v0: -23.5, v1: -21.9 }, '+v', 76.28, mid, 4, low, step, nose);
  flight(k, sol, 'paint', { u0: -211.2, u1: -205, v0: -20.1, v1: N - 0.9 }, '-u', mid, y - 0.06, 10, low, step, nose);
  flight(k, sol, 'paint', { u0: -230, u1: W0, v0: N, v1: -8.5 }, '+u', 76.21, y, 14, low, step, nose);
  for (const v of [N + 0.25, -12.2, -8.75]) handrail(f, 'metal', [[-230.2, 76.22, v], [W0 + 0.1, y, v]], rail, { mid: false });
  handrail(f, 'metal', [[-204.9, mid, -20], [-211.3, y - 0.06, -20]], rail, { mid: false });
  // low walls along the edges, a long planter beside the climb
  const wall = (u0: number, u1: number, v0: number, v1: number): void => { k.block('paint', u0, low, v0, u1, y + 0.36, v1, kerb); sol.box(u0, u1, low, y + 0.36, v0, v1); };
  wall(W0, -213.4, N - 0.3, N); wall(-213.7, -213.4, -20.1, N - 0.3); wall(-213.7, -211.2, -20.4, -20.1); wall(-211.2, -202.6, N - 0.9, N); wall(-202.6, E, N - 0.3, N); wall(E, E + 0.3, -12.8, -8); wall(-198.7, E + 0.3, -8, -7.7);
  k.quad('leaf', [-211, y + 0.38, N - 0.15], [-202.8, y + 0.38, N - 0.15], [-202.8, y + 0.38, N - 0.75], [-211, y + 0.38, N - 0.75], IVY);
  // ramp to the east, between kerbs
  const r0 = -15.4, r1 = -12.9, e1 = -184.4, b = 76.8; k.quad('paving', [E, y, r1], [e1, b, r1], [e1, b, r0], [E, y, r0], pave); sol.ramp([E, y, r1], [e1, b, r1], [e1, b, r0], [E, y, r0], 'playhouse-ramp');
  for (const v of [r0 - 0.25, r1]) { k.quad('paint', [E, low, v + 0.25], [e1, low, v + 0.25], [e1, b + 0.2, v + 0.25], [E, y + 0.36, v + 0.25], kerb); k.quad('paint', [e1, low, v], [E, low, v], [E, y + 0.36, v], [e1, b + 0.2, v], kerb); k.quad('paint', [E, y + 0.36, v + 0.25], [e1, b + 0.2, v + 0.25], [e1, b + 0.2, v], [E, y + 0.36, v], kerb); handrail(f, 'metal', [[E, y + 0.1, v + 0.12], [e1, b + 0.05, v + 0.12]], rail, { mid: false }); }
  wall(E, E + 0.3, N - 0.3, r0 - 0.25);
  // planted banks
  const bank = (a: UV, b0: UV, c: UV, d: UV): void => { const t = y + 0.2, q: P3[] = [[a[0], t, a[1]], [b0[0], t, b0[1]], [c[0], 76.1, c[1]], [d[0], 76.1, d[1]]]; k.quad('leaf', q[0], q[1], q[2], q[3], IVY); sol.ramp(q[0], q[1], q[2], q[3], 'playhouse-bank'); };
  bank([W0, N - 0.3], [-213.7, N - 0.3], [-213.7, -20.6], [W0, -20.6]); k.tri('paint', [W0, 76, N - 0.3], [W0, y + 0.2, N - 0.3], [W0, 76, -20.6], kerb); k.tri('leaf', [-213.7, y + 0.2, N - 0.3], [-213.7, 76, N - 0.3], [-213.7, 76, -20.6], IVY);
  bank([-202.6, N - 0.3], [E + 0.3, N - 0.3], [E + 2.5, -20.4], [-202.6, -20.4]); k.tri('leaf', [-202.6, 76, N - 0.3], [-202.6, y + 0.2, N - 0.3], [-202.6, 76, -20.4], IVY); k.tri('leaf', [E + 0.3, y + 0.2, N - 0.3], [E + 0.3, 76, N - 0.3], [E + 2.5, 76, -20.4], IVY);
  bank([E + 0.3, -8], [E + 0.3, r1 + 0.25], [E + 4.2, r1 + 0.25], [E + 4.2, -8]); k.tri('leaf', [E + 0.3, 76, -8], [E + 0.3, y + 0.2, -8], [E + 4.2, 76, -8], IVY); k.tri('leaf', [E + 0.3, y + 0.2, -8], [E + 0.3, 76, -8], [E + 4.2, 76, -8], IVY);
  [[-222.6, -17.4, 0.6], [-220, -17.9, 0.75], [-217.2, -17.3, 0.6], [-215.2, -18.2, 0.8], [-200.6, -17.5, 0.7], [-198.2, -18, 0.6], [-196, -17.2, 0.7], [-193.6, -10.8, 0.6], [-193.2, -9, 0.7]].forEach(([u, v, r], i) => shrub(f, u, v, u > -195 ? 77.4 : 77.9 - (Math.abs(v) - 17) * 0.4, r, r * 1.5, i + 3, i % 2 ? 0x55683a : 0x4c6236));
}

function build(ctx: LandmarkCtx): THREE.Object3D {
  const k = new Model(), f = new Model(), sol = new Solids();
  const low = 74.6, G = 79.85, SOF = 82.95, SILL = 84.25, HEAD = 89.45, RED = 91.0;
  const BAY = 7.24;

  /** One storey-high window wall between concrete piers, as on the lobby's three open sides. */
  const lobby = (w: Wall, s0: number, n: number, firstPole: boolean) => {
    const s1 = s0 + n * BAY + 0.95;
    w.box(k, 'paint', s0 - (firstPole ? 0.45 : 0), s1, HEAD, RED, -1.3, 0.12, CONC, 'ftlb'); w.box(k, 'paint', s0, s1, RED, PARAPET, -1.2, -0.14, PALE, 'ft');
    w.rect(k, 'paint', s0, s1, SOF, SILL, -0.12, CONC); w.box(k, 'paint', s0, s1, SILL, SILL + 0.05, -1.1, -0.06, PALE, 'ft');
    for (let i = 0; i <= n; i++) {
      const a = s0 + i * BAY;
      w.box(k, 'paint', a, a + 0.95, SOF, HEAD, -1.05, 0.02, CONC, 'flr');
      w.box(f, 'paint', a + 0.43, a + 0.52, HEAD, RED, 0.12, 0.13, CONC2, 'f');
      if (i === n) break;
      w.box(k, 'paint', a + 3.86, a + 4.33, SILL, HEAD, -1.05, -0.2, CONC2, 'flr');
      for (const [p, q] of [[a + 0.95, a + 3.86], [a + 4.33, a + BAY]]) {
        w.glazing(k, f, p, q, SILL + 0.05, HEAD, { o: -0.95, glass: 'foyer', cols: 1, tint: FRAME, bar: 0.1, out: 0.08 });
        w.box(k, 'paint', p, q, SILL + 1.5, SILL + 1.78, -0.95, -0.72, 0x3d4b57, 'ftb');
      }
    }
  };

  // ---- front toward the plaza -------------------------------------------------------------------------------------------
  const e = new Wall([FRONT, 47.9], [FRONT, 3.5]), s0 = 0;
  lobby(e, s0, 6, true);
  // ground floor set back behind the piers: glass doors between relief walls
  for (let i = 0; i <= 6; i++) { const a = s0 + i * BAY; e.box(k, 'paint', a, a + 0.95, G - 0.5, SOF, -1.05, 0.02, CONC, 'flrk'); const p = e.uv(a + 0.475, -0.52); sol.box(p[0] - 0.53, p[0] + 0.53, G - 0.5, SOF, p[1] - 0.475, p[1] + 0.475, false); }
  {
    const D = -5.6, w = new Wall(e.uv(0, D), e.uv(e.len, D));
    k.quad('paint', e.P(0, SOF, D), e.P(e.len, SOF, D), e.P(e.len, SOF, 0), e.P(0, SOF, 0), 0xa49c8d);
    k.quad('paving', e.P(0, G, 0.4), e.P(e.len, G, 0.4), e.P(e.len, G, D), e.P(0, G, D), 0x9a9891); e.rect(k, 'paint', 0, e.len, G - 0.4, G, 0.4, CONC2);
    sol.box(FRONT + D, FRONT + 0.4, G - 0.6, G, 3.5, 47.9);
    for (let i = 0; i < 6; i++) {
      const a = s0 + i * BAY + 0.2, b = a + BAY;
      if (i === 1 || i === 4) {
        w.rect(k, 'paint', a, b, G, SOF, 0.3, 0xbdb29b);
        for (let j = 0; j < 9; j++) { const q = a + 0.7 + j * 0.68; w.box(f, 'paint', q, q + 0.34, G + 0.5 + (j % 3) * 0.32, G + 1.5 + (j % 3) * 0.4, 0.3, 0.42, 0xcfc5ad, 'flrtb'); } // cast relief
      } else if (i === 2 || i === 3) {
        w.glazing(k, f, a, b, G, SOF, { glass: 'foyer', cols: 6, ys: [G + 2.2], tint: 0x4d3a2a, bar: 0.1 });
      } else { w.rect(k, 'paint', a, b, G, SOF, 0.02, 0x5f4036); w.glazing(k, f, a + 0.8, b - 0.8, G + 0.5, SOF - 0.4, { o: 0.05, cols: 3, tint: FRAME }); }
    }
  }
  // balcony over the doors
  const BV0 = 14.2, BV1 = 29.2, bs0 = 47.9 - BV1, bs1 = 47.9 - BV0;
  e.box(k, 'paint', bs0, bs1, 83.0, 83.85, 0, 1.45, CONC); sol.box(FRONT, FRONT + 1.45, 83.0, 83.85, BV0, BV1);
  railing(f, 'metal', [[FRONT + 0.1, 83.85, BV1 - 0.06], [FRONT + 1.38, 83.85, BV1 - 0.06], [FRONT + 1.38, 83.85, BV0 + 0.06], [FRONT + 0.1, 83.85, BV0 + 0.06]], 0x3c4f73, { gap: 1.2, post: 2.4, top: 0.1, rails: 2 });
  text(f, 'paint', e, 'ZELLERBACH HALL', 47.9 - 24.6, 90.0, 0.52, 0.145, 0x2a2724);
  for (let i = 0; i <= 6; i++) { const p = e.uv(s0 + i * BAY + 0.475, -0.05); flagpole(i % 2 ? f : k, sol, p[0], p[1], PARAPET - 0.4, 5.6, [0xc9463d, 0xd9b23c, 0x3f9a57, 0x8a6bb0, 0x4f9fc9, 0xd98f3a, 0xc9463d][i], [0.3, 0.95], 2.1); }

  // ---- north and south sides: the window wall goes on for four bays, then closed panels -----------------------------------------
  const nth = new Wall([FRONT, 3.4], [-198.7, 3.2]), sth = new Wall([-198.7, 47.7], [FRONT, 47.9]);
  const back = (w: Wall, a: number, b: number, n: number, base: number, yt: number) => {
    w.rect(k, 'paint', a, b, base, yt - 1, 0, CONC2); w.box(k, 'paint', a, b, yt - 1, yt, -0.3, 0.12, PALE, 'ftb');
    for (let i = 0; i <= n; i++) { const s = a + ((b - a - 0.7) * i) / n; w.box(k, 'paint', s, s + 0.7, base, yt - 1, 0, 0.32, CONC, 'flr'); if (i < n) for (let j = 1; j < 4; j++) { const q = s + 0.7 + (((b - a - 0.7) / n - 0.7) * j) / 4; w.box(f, 'paint', q - 0.02, q + 0.02, base, yt - 1, 0, 0.004, 0x8f887a, 'f'); } }
  };
  lobby(nth, 0, 4, false); back(nth, 4 * BAY + 0.95, nth.len, 4, low, PARAPET);
  lobby(sth, sth.len - 4 * BAY - 0.95, 4, false); back(sth, 0, sth.len - 4 * BAY - 0.95, 4, low, PARAPET);
  for (const [w, a] of [[nth, 5.2], [sth, sth.len - 4 * BAY - 0.95]] as const) { w.rect(k, 'paint', a, a + 4 * BAY + 0.95 - 5.2, low, SOF, -0.16, CONC2); for (let i = 1; i < 4; i++) w.box(k, 'paint', (w === nth ? 0 : a) + i * BAY, (w === nth ? 0 : a) + i * BAY + 0.95, low, SOF, -0.16, 0.02, CONC, 'flr'); }
  // closed ends of the entrance recess
  for (const v of [3.55, 47.75]) k.block('paint', -142.3, G - 0.6, v - 0.12, -137.7, SOF, v + 0.12, CONC2);
  sol.box(-142.3, -137.7, G - 0.6, SOF, 3.4, 3.7, false); sol.box(-142.3, -137.7, G - 0.6, SOF, 47.6, 47.9, false);
  back(new Wall([-198.7, 3.2], [-198.7, 47.7]), 0, 44.5, 6, low, PARAPET);
  sol.poly([[-198.7, 3.2], [-198.7, 47.7], [-142.15, 47.9], [-142.15, 3.4]], low, SOF, false);
  sol.poly([[-198.7, 3.2], [-198.7, 47.7], [FRONT, 47.9], [FRONT, 3.4]], SOF, PARAPET - 0.9, true);
  k.quad('paint', [-198.6, LOBBY_ROOF, 47.6], [-137.4, LOBBY_ROOF, 47.6], [-137.4, LOBBY_ROOF, 3.6], [-198.6, LOBBY_ROOF, 3.6], TAR);

  // ---- low ranges on the north and south --------------------------------------------------------------------------------------------
  const lowBlock = (p: UV[], y: number, glassFrom: number) => {
    k.slab('paint', p, low, y, CONC2, { top: 0x9b9c98 }); sol.poly(p, low, y, true);
    for (const w of walls(p)) if (w.len > 12 && glassFrom > 0) { w.glazing(k, f, 0.8, w.len - 0.8, glassFrom, glassFrom + 2.1, { o: 0.03, cols: Math.round(w.len / 2), tint: 0x55504a, bar: 0.09 }); w.box(k, 'paint', -0.2, w.len + 0.2, y - 0.5, y + 0.15, 0, 0.35, PALE, 'flrtb'); }
  };
  lowBlock([[-188.4, -0.3], [-188.4, 3.2], [-152.3, 3.3], [-152.3, -0.1]], 84.1, 80.6);
  lowBlock([[-206, 47.6], [-206, 50.7], [-174, 50.9], [-174, 47.6]], 83.7, 80.3);

  // ---- auditorium: dark red ribbed walls ----------------------------------------------------------------------------------------------------
  {
    const top = (u: number) => 99.5 + (0.8 * (u + 180.6)) / 31.4, roof = (u: number) => 98.5 + (1.2 * (u + 180.6)) / 31.4;
    const ws = walls(HOUSE);
    for (const w of ws) {
      const q = (s: number) => top(w.uv(s)[0]);
      k.quad('paint', w.P(0, LOBBY_ROOF - 0.1), w.P(w.len, LOBBY_ROOF - 0.1), w.P(w.len, q(w.len)), w.P(0, q(0)), HOUSE_RED);
      k.quad('paint', w.P(w.len, q(w.len) - 1.6, -0.4), w.P(0, q(0) - 1.6, -0.4), w.P(0, q(0), -0.4), w.P(w.len, q(w.len), -0.4), 0x99958c);
      k.quad('paint', w.P(0, q(0)), w.P(w.len, q(w.len)), w.P(w.len, q(w.len), -0.4), w.P(0, q(0), -0.4), PALE);
      const n = Math.round(w.len / 0.4);
      for (let i = 0; i < n; i++) { const s = (w.len * (i + 0.22)) / n, e2 = s + 0.17; f.quad('paint', w.P(s, LOBBY_ROOF, 0.1), w.P(e2, LOBBY_ROOF, 0.1), w.P(e2, q(e2) - 0.05, 0.1), w.P(s, q(s) - 0.05, 0.1), i % 5 === 0 ? 0x8a4f45 : RIB); f.quad('paint', w.P(s, LOBBY_ROOF, 0), w.P(s, LOBBY_ROOF, 0.1), w.P(s, q(s) - 0.05, 0.1), w.P(s, q(s) - 0.05, 0), 0x6d3c34); f.quad('paint', w.P(e2, LOBBY_ROOF, 0.1), w.P(e2, LOBBY_ROOF, 0), w.P(e2, q(e2) - 0.05, 0), w.P(e2, q(e2) - 0.05, 0.1), 0x6d3c34); }
    }
    const c: UV = [-165, 25]; HOUSE.forEach((a, i) => { const b = HOUSE[(i + 1) % HOUSE.length]; const P = (p: UV): P3 => [p[0], roof(p[0]), p[1]]; const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0; if (up) k.tri('paint', P(a), P(b), P(c), ROOF); else k.tri('paint', P(a), P(c), P(b), ROOF); });
    sol.poly(HOUSE, LOBBY_ROOF - 0.1, 99.0, true);
    for (const [u, v, r] of [[-164.5, 8, 1.1], [-160, 23.2, 1.2], [-160, 27.8, 1.3], [-176, 11.5, 1.0], [-157.5, 16, 0.9], [-157.5, 33.8, 0.9], [-174, 21, 0.7], [-174, 29, 0.7], [-167, 42, 0.8], [-162.5, 42.3, 0.8]]) k.block('metal', u - r, 98, v - r, u + r, roof(u) + 0.75, v + r, 0xc9ccc9);
  }

  // ---- stage tower ------------------------------------------------------------------------------------------------------------------------------
  {
    const T = TOWER, r: UV[] = [[T.u0, T.v0], [T.u0, T.v1], [T.u1, T.v1], [T.u1, T.v0]];
    k.slab('paint', r, LOBBY_ROOF - 0.2, T.top, CONC, { top: null }); k.quad('paint', [T.u0, 106.1, T.v1], [T.u1, 106.1, T.v1], [T.u1, 106.1, T.v0], [T.u0, 106.1, T.v0], ROOF);
    for (const w of walls(r)) { w.box(k, 'paint', -0.06, w.len + 0.06, T.top - 0.5, T.top, -0.3, 0.06, PALE, 'ftk'); const n = Math.round(w.len / 1.25); for (let i = 1; i < n; i++) { const s = (w.len * i) / n; w.box(f, 'paint', s - 0.09, s + 0.09, LOBBY_ROOF, T.top - 0.5, 0, 0.1, i % 4 ? 0xaea799 : PALE, 'flr'); } }
    sol.poly(r, low, T.top, true);
    for (const [a, b, c, d] of [[-193.6, -191, 15.5, 22.4], [-185.8, -183.4, 15.5, 22.4], [-190, -186.6, 18.6, 22], [-190, -186.6, 29.6, 33.4], [-194.3, -182.4, 34, 38.8]]) k.block('metal', a, 106, c, b, 107.6, d, 0xcfd2d0);
    for (const [u, v] of [[-196.5, 12], [-196.5, 24], [-181.5, 39.8]]) { k.post('metal', u, v, T.top, T.top + 2.6, 0.06, 6, 0x9b9da0); k.block('metal', u - 0.2, T.top + 1, v - 0.15, u + 0.2, T.top + 2.7, v + 0.15, 0xd6d8d6); }
    k.block('metal', -181, 91, 23.5, -179.2, 101.5, 24.6, 0xb5b7b5); // duct between tower and auditorium
  }

  // ---- playhouse ------------------------------------------------------------------------------------------------------------------------------------
  {
    const U0 = -224.8, U1 = -198.7, y = 88.15, g = 75.4;
    const parts: [UV[], number][] = [[[[U0, 3.1], [U0, 22.3], [U1, 22.3], [U1, 3.1]], y], [[[U0, 34.8], [U0, 47.4], [U1, 47.4], [U1, 34.8]], y], [[[U0, 22.3], [U0, 34.8], [U1, 34.8], [U1, 22.3]], 97.5]];
    for (const [p, t] of parts) {
      k.slab('paint', p, g, t, CONC2, { top: t > 90 ? ROOF : 0xc4c5c1 }); sol.poly(p, g, t, true);
      for (const w of walls(p)) {
        w.box(k, 'paint', -0.05, w.len + 0.05, t - 0.9, t + 0.45, -0.25, 0.1, PALE, 'ftk');
        const n = Math.max(1, Math.round(w.len / 4.2)); for (let i = 0; i <= n; i++) { const s = ((w.len - 0.6) * i) / n; w.box(k, 'paint', s, s + 0.6, g, t - 0.9, 0, 0.28, CONC, 'flr'); }
      }
    }
    for (let i = 0; i < 4; i++) for (const v of [38.6, 43.8]) { const u = -220.8 + i * 6.05; k.block('metal', u - 1.4, y, v - 1.3, u + 1.4, y + 0.7, v + 1.3, 0xa9c0c2); }
    k.block('metal', -214, 97.5, 26.6, -206, 98.6, 31, 0xd3d5d2);
    // west side: windows between the piers on the two floors
    const w = new Wall([U0, 3.1], [U0, 22.3]), w2 = new Wall([U0, 34.8], [U0, 47.4]);
    for (const [q, n] of [[w, 5], [w2, 3]] as const) for (let i = 0; i < n; i++) { const a = ((q.len - 0.6) * i) / n + 0.75, b = ((q.len - 0.6) * (i + 1)) / n - 0.15; q.glazing(k, f, a, b, 77.1, 79.6, { o: 0.03, cols: 2, tint: FRAME }); if (i % 2 === 0) q.glazing(k, f, a, b, 82.6, 85.4, { o: 0.03, cols: 2, tint: FRAME }); }
    const s = new Wall([U0, 47.4], [U1, 47.4]); for (let i = 0; i < 6; i++) { const a = ((s.len - 0.6) * i) / 6 + 0.75, b = ((s.len - 0.6) * (i + 1)) / 6 - 0.15; s.glazing(k, f, a, b, 78.6, 81.4, { o: 0.03, glass: i > 1 && i < 4 ? 'foyer' : 'glass', cols: 3, tint: FRAME }); }
    text(f, 'paint', s, 'ZELLERBACH PLAYHOUSE', s.len / 2, 82.1, 0.42, 0.3, 0x2a2724);
    northEnd(k, f, sol, U0, U1, g); forecourt(k, f, sol);
  }

  // ---- assembly ------------------------------------------------------------------------------------------------------------------------------------------
  const foyer = warmGlass(ctx, 0x2a3138, 0.75, 0xffb877);
  const group = assemble('zellerbach-hall', k, f, { ...southMats(ctx), foyer: foyer.mat }, [-168, 24], 92, 140);
  foyer.bind(group);
  sol.register(ctx);
  for (const v of [8, 17, 26, 34, 43]) ctx.addLamp(wx(-139.4, v), SOF - 0.35, wz(-139.4, v), { intensity: 0.55 });
  ctx.addLamp(wx(-211.7, 48.6), 81.6, wz(-211.7, 48.6), { intensity: 0.5 });
  for (const u of [-211, -206]) ctx.addLamp(wx(u, -8), HALL.soffit - 0.3, wz(u, -8), { intensity: 0.5 });
  return group;
}

const zellerbach: Landmark = { id: 'zellerbach-hall', name: 'Zellerbach Hall', replaces: ['Zellerbach Hall', 'Zellerbach Playhouse'], views, build };

export default zellerbach;
