/**
 * César E. Chavez Student Center with the Golden Bear Cafe, between Upper Sproul and Strawberry Creek.
 *
 * Facts
 * - Opened 1960 as the dining commons, by Vernon DeMars and Donald Hardison; renamed for César Chavez in 1997. The
 *   Golden Bear Cafe has its east end. https://en.wikipedia.org/wiki/Sproul_Plaza , https://www.berkeley.edu/map/
 * - Photos on Wikimedia Commons (the roof from the Student Union's balcony, the cafe from Ludwig's Fountain, the center
 *   from the creek side in the plaza architects' set on https://www.archdaily.com/804376), looked at only.
 *
 * Shape and size (plan frame of sproul-hall/frame.ts; heights in metres above sea level)
 * - The roof (roof.ts) and the levels from the 2021 lidar surface: floor 83.85, walkway along the south side 83.83
 *   falling to 83.3 at Upper Sproul, its white wall 84.5, terrace 83.32 with a parapet at 84.4, flat roofs of the porch
 *   and the cafe kitchen 86.7; ground 80.0 on Lower Sproul, 77-79 by the creek.
 * - Colours and patterns from the photos: brown-red folded roof, white undersides and columns, dark timber window walls,
 *   cast blocks with staggered ribs round the kitchen, diamond lattice at the west end, blue awning and umbrellas.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import { wx, wz } from '../sproul-hall/frame';
import { Model, Solids, Wall, assemble, southMats, warmGlass, type P3, type UV } from '../south/model';
import { Ground } from '../south/ground';
import { bed, cafeTable, flight, handrail, picnic, railing, shrub, swords, text, umbrella } from '../south/parts';
import { PITCH, STRIPS, buildRoof, end, roofUnder } from './roof';

export const FLOOR = 83.83, TERRACE = { u0: -129.7, u1: -103.4, v0: -17, v1: -7.5, y: 83.32 }, WALK = { v0: -24, v1: -14.8 }, CAFE = { u0: -61.7, u1: -53.5, v0: -55.2, v1: -35.2 };

const TIMBER = 0x3a2a22, WOOD = 0x85603f, WHITE = 0xeceae4, CONC = 0xb7b2a7, CONC2 = 0xa8a397, PORCH = 0x5f4a44, BRICK = 0x9a6a50, BLUE = 0x24509a, RAIL = 0x3b3835, PAVE = 0xb1aea7, OCHRE = 0xa8742f;

const view = (name: string, u: number, v: number, y: number, tu: number, tv: number, ty: number): LandmarkView => ({ name, pos: [wx(u, v), y, wz(u, v)], target: [wx(tu, tv), ty, wz(tu, tv)] });
const views: LandmarkView[] = [
  view('Golden Bear Cafe from the fountain', -36, -12, 84.9, -62, -33, 86.2),
  view('Chavez Center from the Student Union balcony', -66, 7.9, 90.6, -98, -30, 86),
  view('Chavez Center from Lower Sproul', -90, 2.6, 81.5, -112, -20, 85),
];

function build(ctx: LandmarkCtx): THREE.Object3D {
  const k = new Model(), f = new Model(), sol = new Solids(), gr = new Ground(ctx);
  const lamps: P3[] = [];
  buildRoof(k, f, sol);

  // ---- window walls under the shells, concrete below the floor -------------------------------------------------------------
  // The walls stand on the column lines, half a shell in from the edge of the roof.
  const low = 75.6, LAST = STRIPS.length - 1;
  const ends = STRIPS.map((s, i) => { const IN = i ? (i === LAST ? 3.85 : 4.05) : PITCH / 2; return { u0: i ? s.a : s.c + 0.1, u1: i < LAST ? s.b : CAFE.u0, v0: s.v0 + IN, v1: end(s) - IN }; });
  const wallUp = (w: Wall, i: number, sill: number, glassKey = 'hall') => {
    // points where the underside bends: strip middle, shell edges and middles
    const cuts = new Set([0, w.len]), s = STRIPS[i];
    const add = (u: number, v: number) => { const t = (u - w.a[0]) * w.d[0] + (v - w.a[1]) * w.d[1]; if (t > 0.05 && t < w.len - 0.05) cuts.add(t); };
    if (Math.abs(w.d[0]) > 0.5) add(s.c, w.a[1]); else for (let j = 1; j < s.n * 2; j++) add(w.a[0], s.v0 + (j * 7.35) / 2);
    const c = [...cuts].sort((a, b) => a - b), top = (t: number) => { const p = w.uv(t); return roofUnder(s, p[0], p[1]) + 0.02; };
    for (let j = 0; j + 1 < c.length; j++) {
      const [a, b] = [c[j], c[j + 1]];
      k.quad(glassKey, w.P(a, sill), w.P(b, sill), w.P(b, top(b)), w.P(a, top(a)), 0xffffff);
    }
    const n = Math.max(1, Math.round(w.len / 1.45));
    for (let j = 0; j <= n; j++) { const t = (w.len * j) / n; w.box(f, 'paint', Math.max(0, t - 0.05), Math.min(w.len, t + 0.05), sill, top(t), 0, 0.12, TIMBER, 'flr'); }
    w.box(f, 'paint', 0, w.len, 86.45, 86.6, 0, 0.14, TIMBER, 'ftb');
    w.box(k, 'paint', 0, w.len, sill - 0.35, sill + 0.12, -0.02, 0.1, TIMBER, 'ftb');
  };
  ends.forEach((e, i) => {
    const A = ends[i - 1], B = ends[i + 1], lower = (w: Wall) => { w.rect(k, 'paint', 0, w.len, low, FLOOR - 0.3, 0, CONC2); if (w.len > 3) w.glazing(k, f, 0.8, w.len - 0.8, 80.7, 82.7, { o: 0.03, cols: Math.round(w.len / 1.6), tint: TIMBER, bar: 0.08 }); w.box(k, 'paint', 0, w.len, FLOOR - 0.42, FLOOR, 0, 0.35, WHITE, 'ftb'); };
    const north = new Wall([e.u1, e.v0], [e.u0, e.v0]), south = new Wall([e.u0, e.v1], [e.u1, e.v1]);
    wallUp(north, i, FLOOR); lower(north);
    const behindPorch = i >= 4 && i <= 8, overKitchen = i === 9 || i === 10;
    // columns under the ends of the strip
    if (i && i < LAST) for (const [v, y] of [[STRIPS[i].v0 + PITCH / 2, low], [end(STRIPS[i]) - PITCH / 2, behindPorch || overKitchen ? 86.7 : i < 4 ? 79.5 : FLOOR]]) { k.post('paint', STRIPS[i].c, v, y, roofUnder(STRIPS[i], STRIPS[i].c, v) + 0.05, 0.27, 14, WHITE); sol.round(STRIPS[i].c, v, 0.27, y, 87.5); }
    wallUp(south, i, behindPorch || overKitchen ? 86.7 : FLOOR); if (i < 3) lower(south);
    // returns where a strip runs past its neighbour
    const side = (u: number, va: number, vb: number, west: boolean) => { if (vb - va < 0.3) return; const w = west ? new Wall([u, va], [u, vb]) : new Wall([u, vb], [u, va]); wallUp(w, i, va > -30 && (behindPorch || overKitchen) ? 86.7 : FLOOR); if (va < -40 || i < 3) lower(w); };
    if (i) { side(e.u0, e.v0, Math.min(e.v1, A.v0), true); if (i === 2) { const w = new Wall([e.u0, A.v1], [e.u0, e.v1]); wallUp(w, i, 86.5); lower(w); w.rect(k, 'paint', 0, w.len, FLOOR - 0.3, 86.5, 0.02, OCHRE); } else side(e.u0, Math.max(e.v0, A.v1), e.v1, true); }
    if (B) { side(e.u1, e.v0, Math.min(e.v1, B.v0), false); side(e.u1, Math.max(e.v0, B.v1), e.v1, false); }
    sol.poly([[e.u0, e.v0], [e.u0, e.v1], [e.u1, e.v1], [e.u1, e.v0]], low, 87.6, false);
  });

  // ---- west end: diamond lattice between white columns over a balcony ---------------------------------------------------------------
  {
    const e = ends[0], w = new Wall([e.u0, e.v0], [e.u0, e.v1]), y0 = 80.08, n = 4, d = w.len / n, s = STRIPS[0], OUT = 3.7;
    w.rect(k, 'paint', 0, w.len, low, y0, 0, CONC2); w.box(k, 'paint', -0.4, w.len + 0.4, y0 - 0.4, y0, 0, OUT, WHITE, 'flrtb');
    railing(f, 'metal', [[e.u0 - OUT + 0.08, y0, e.v0 - 0.3], [e.u0 - OUT + 0.08, y0, e.v1 + 0.3]], 0xd6d4cd); sol.box(e.u0 - OUT, e.u0, y0 - 0.4, y0, e.v0 - 0.4, e.v1 + 0.4);
    const BACK = 0x4a4038, sillY = 82.35;
    w.rect(k, 'paint', 0, w.len, y0, sillY, 0, 0x8b8172); w.rect(k, 'paint', 0, w.len, sillY, 87.45, 0, BACK);
    for (let j = 0; j < 10; j++) { const p = w.uv((w.len * j) / 10), q = w.uv((w.len * (j + 1)) / 10); k.quad('paint', [p[0], 87.4, p[1]], [q[0], 87.4, q[1]], [q[0], roofUnder(s, q[0], q[1]), q[1]], [p[0], roofUnder(s, p[0], p[1]), p[1]], BACK); }
    for (let i = 0; i <= n; i++) { const p = w.uv(Math.min(w.len, i * d), 0.18), big = i === 0 || i === n; k.post('paint', p[0], p[1], big ? low : y0, roofUnder(s, e.u0, p[1]), big ? 0.3 : 0.2, 12, WHITE); sol.round(p[0], p[1], big ? 0.3 : 0.2, low, 87.4); }
    for (let i = 0; i < n; i++) for (const t of [1 / 3, 2 / 3]) w.box(k, 'paint', (i + t) * d - 0.05, (i + t) * d + 0.05, y0, 87.3, 0.02, 0.2, 0xd8d2c5, 'flr');
    const cols = n * 3, cw = w.len / cols / 2, ch = 0.62; // flat diamonds of crossing laths, two to a panel
    for (let a = 0; a < cols * 2; a++) for (let b = 0; b < 8; b++) {
      const s0 = a * cw, yy = sillY + 0.05 + b * ch, t = 0.045, up = (a + b) % 2;
      f.quad('paint', w.P(s0, yy + (up ? 0 : ch) - t, 0.09), w.P(s0 + cw, yy + (up ? ch : 0) - t, 0.09), w.P(s0 + cw, yy + (up ? ch : 0) + t, 0.09), w.P(s0, yy + (up ? 0 : ch) + t, 0.09), 0x93846f);
    }
    w.rect(k, 'paint', 0, w.len, low, y0 - 0.4, 0.03, 0x7d6753); for (let a = 0.4; a < w.len; a += 0.4) w.box(f, 'paint', a - 0.015, a + 0.015, low, y0 - 0.4, 0.03, 0.05, 0x665342, 'flr');
  }

  // ---- walkway along the south side and its white wall ---------------------------------------------------------------------------------------
  const W = WALK, dip = (u: number) => (u < -74 ? FLOOR : FLOOR - ((FLOOR - 83.29) * (u + 74)) / 16);
  k.quad('paving', [-131, FLOOR, TERRACE.v0], [-103.4, FLOOR, TERRACE.v0], [-103.4, FLOOR, -30], [-131, FLOOR, -30], PAVE); k.quad('paving', [-103.4, FLOOR, W.v1], [-74, FLOOR, W.v1], [-74, FLOOR, -30], [-103.4, FLOOR, -30], PAVE);
  k.quad('paving', [-74, FLOOR, W.v1], [-58, 83.29, W.v1], [-58, 83.29, -28], [-74, FLOOR, -28], PAVE);
  sol.poly([[-130.4, -26], [-130.4, TERRACE.v0], [-103.4, TERRACE.v0], [-103.4, W.v1], [-74, W.v1], [-74, -26]], 79, FLOOR, true);
  sol.poly([[-74, -24], [-74, W.v1], [-66, W.v1], [-66, -24]], 79, dip(-66) - 0.02, false); sol.ramp([-74, FLOOR, W.v1], [-57.6, 83.28, W.v1], [-57.6, 83.28, -24], [-74, FLOOR, -24], 'chavez-walkway');
  {
    const w = new Wall([-103.4, W.v1], [-57, W.v1]);
    const front = 25.4; // shops below as far as the stairs
    w.box(k, 'paint', 0, w.len, 82.95, 84.5, -0.3, 0.12, WHITE, 'ftbkr'); w.rect(k, 'paint', front, w.len, 79.3, 82.95, 0.1, WHITE);
    sol.box(-103.4, -57, 79.3, 84.5, W.v1 - 0.3, W.v1 + 0.12, false);
    w.glazing(k, f, 0.2, front - 0.2, 79.9, 82.95, { o: -0.5, glass: 'hall', cols: 16, ys: [82.2], tint: 0x2e3033, bar: 0.1 });
    for (let i = 0; i <= 4; i++) w.box(k, 'paint', Math.min(front - 0.35, i * 6.25), Math.min(front, i * 6.25 + 0.35), 79.5, 82.95, -0.5, 0, 0xd9d6cf, 'flr');
    text(f, 'paint', w, 'CESAR E. CHAVEZ', 5.2, 83.95, 0.26, 0.135, 0x1d1c1b); text(f, 'paint', w, 'STUDENT CENTER', 5.2, 83.5, 0.26, 0.135, 0x1d1c1b);
    const a = w.P(11, 82.85, 0.13), b = w.P(20.6, 82.85, 0.13); // blue awning
    k.quad('paint', [a[0], 82.5, a[2] + 1.15], [b[0], 82.5, b[2] + 1.15], b, a, BLUE); k.quad('paint', [a[0], 82.2, a[2] + 1.15], [b[0], 82.2, b[2] + 1.15], [b[0], 82.5, b[2] + 1.15], [a[0], 82.5, a[2] + 1.15], 0x1e4486);
    k.tri('paint', a, [a[0], 82.5, a[2]], [a[0], 82.5, a[2] + 1.15], BLUE); k.tri('paint', b, [b[0], 82.5, b[2] + 1.15], [b[0], 82.5, b[2]], BLUE);
    railing(f, 'metal', [[-103.2, FLOOR, W.v1 - 0.9], [-76, FLOOR, W.v1 - 0.9]], RAIL, { h: 1.0 });
    handrail(f, 'metal', [[-74.2, 80.1, W.v1 + 0.14], [-71.9, 81.1, W.v1 + 0.14], [-67.4, 81.1, W.v1 + 0.14], [-64.2, 82.9, W.v1 + 0.14], [-60, 82.9, W.v1 + 0.14]], 0xb9bbbb, { post: 20, mid: false });
    for (let i = 0; i < 5; i++) { const u = -100 + i * 4.8; k.block('paint', u - 1.6, FLOOR + 0.68, -17.3, u + 1.6, FLOOR + 0.75, -16.5, WOOD); for (const q of [-1.3, 1.3]) k.block('metal', u + q - 0.04, FLOOR, -17, u + q + 0.04, FLOOR + 0.68, -16.8, RAIL); sol.box(u - 1.6, u + 1.6, FLOOR, FLOOR + 0.75, -17.3, -16.5); }
  }

  // ---- porch: long flat roof over a timber window wall, then the brick end and the doors ---------------------------------------------------------
  {
    const y = 86.7, pv = -20.9, wall = new Wall([-115.9, pv], [-84.6, pv]);
    const porch = (u0: number, u1: number, v0: number, v1: number) => {
      k.block('paint', u0, y - 0.2, v0, u1, y, v1, PORCH, ''); sol.box(u0, u1, y - 0.25, y, v0, v1);
      for (let u = u0 + 0.4; u < u1; u += 0.62) f.block('paint', u - 0.05, y - 0.38, v1 - 1.9, u + 0.05, y - 0.2, v1 + 0.28, 0x6f5546, 't'); // rafter ends
      k.block('paint', u0, y - 0.42, v1 - 1.3, u1, y - 0.2, v1 - 1.15, TIMBER);
    };
    porch(-117, -81.8, -34, -18.8); porch(-123.2, -117, -31, -23.8); porch(-81.4, -76.6, -31, -21.6);
    wall.glazing(k, f, 0, wall.len, FLOOR + 0.1, y - 0.2, { glass: 'hall', cols: 30, ys: [FLOOR + 0.9, FLOOR + 2.15], tint: TIMBER, bar: 0.1, out: 0.1 }); wall.box(k, 'paint', 0, wall.len, FLOOR, FLOOR + 0.14, 0, 0.12, TIMBER, 'ft');
    new Wall([-115.9, -26.4], [-115.9, pv]).glazing(k, f, 0, 5.5, FLOOR, y - 0.2, { glass: 'hall', cols: 4, tint: TIMBER, bar: 0.1 });
    const b = new Wall([-84.6, pv], [-81.7, pv]); b.rect(k, 'brick', 0, b.len, FLOOR, y - 0.2, 0.02, BRICK); new Wall([-81.7, pv], [-81.7, -24]).rect(k, 'brick', 0, 3.1, FLOOR, y - 0.2, 0, BRICK);
    b.box(f, 'paint', 1.7, 2.3, FLOOR + 1.2, FLOOR + 1.8, 0.02, 0.06, 0x33424d, 'flrtb');
    const d = new Wall([-81.7, -24], [-78.8, -24]); d.glazing(k, f, 0, d.len, FLOOR, y - 0.2, { glass: 'hall', cols: 4, ys: [FLOOR + 2.2], tint: WOOD, bar: 0.12 });
    sol.box(-115.9, -81.7, FLOOR, y, -26, pv, false); sol.box(-81.7, -78.8, FLOOR, y, -26, -24, false);
    for (let i = 0; i <= 6; i++) { const u = -114.6 + i * 5; k.post('paint', u, -19.6, FLOOR, y - 0.4, 0.09, 8, WHITE); sol.round(u, -19.6, 0.1, FLOOR, y - 0.4); f.add('globe', new THREE.SphereGeometry(0.22, 12, 8), new THREE.Matrix4().makeTranslation(u, y - 0.55, -18.95)); if (i % 2 === 0) lamps.push([u, y - 0.6, -18.95]); }
  }

  // ---- cafe kitchen: cast blocks with staggered ribs under a flat ribbed roof --------------------------------------------------------------------------
  {
    const K = { u0: -78.8, u1: -62.2, v0: -30, v1: -23.6 }, y = 86.72, base = 82.6;
    const tile = (w: Wall) => {
      w.rect(k, 'paint', 0, w.len, base, y - 0.2, 0, 0x9f8674);
      const n = Math.round(w.len / 0.36), h = 0.58;
      for (let i = 0; i < n; i++) { const a = (w.len * i) / n, b = a + w.len / n; for (let r = 0; r < 7; r++) { const p = base + (r - ((i % 2) * 0.5)) * h, q0 = Math.max(base, p + 0.04), q1 = Math.min(y - 0.22, p + h - 0.06); if (q1 - q0 > 0.1) w.box(f, 'paint', a + 0.03, b - 0.07, q0, q1, 0, 0.09, i % 2 ? 0xc2b09e : 0xb9a594, 'flrt'); } }
    };
    tile(new Wall([K.u0, K.v1], [K.u1, K.v1])); tile(new Wall([K.u1, K.v1], [K.u1, K.v0])); tile(new Wall([K.u0, K.v0], [K.u0, K.v1]));
    k.block('paint', K.u0 - 0.35, y - 0.22, -34, K.u1 + 0.5, y, K.v1 + 0.5, 0x7d5d52, ''); for (let u = K.u0; u < K.u1; u += 0.5) f.block('paint', u - 0.04, y - 0.34, K.v1 + 0.1, u + 0.04, y - 0.2, K.v1 + 0.62, WOOD, 't');
    sol.box(K.u0, K.u1, base, y, K.v0, K.v1); for (const u of [-74, -66.5]) k.post('metal', u, -26.2, y, y + 0.5, 0.4, 10, 0xd9d9d5, 0.3);
    // bed along it
    const g = (u: number, v: number): P3 => [u, Math.max(dip(u), gr.at(u, v)) + 0.28, v];
    bed(k, sol, [g(-72, -23.3), g(-72, -20.7), g(-58.2, -20.7), g(-58.2, -23.3)], 0.7, CONC, 0x6b4a36); for (let i = 0; i < 12; i++) { const u = -71 + i * 1.08, p = g(u, -22); shrub(f, u, -22 + Math.sin(i * 5) * 0.5, p[1] - 0.1, 0.42 + 0.2 * Math.sin(i * 3), i > 8 ? 1.3 : 0.7, 40 + i, [0x57783c, 0x6a8a48, 0x4c6a38][i % 3]); }
  }

  // ---- Golden Bear Cafe: glass front behind three white columns, steps, terrace -----------------------------------------------------------------------------
  {
    const s = STRIPS[STRIPS.length - 1], y = 83.85, e = ends[ends.length - 1], w = new Wall([CAFE.u0, e.v1 + 0.2], [CAFE.u0, e.v0]);
    wallUp(w, LAST, y); sol.box(CAFE.u0 - 0.3, CAFE.u0, y, 87.6, e.v0, e.v1, false);
    for (const v of [-44.5, -37.15, -29.8]) {
      k.post('paint', s.c, v, 83, roofUnder(s, s.c, v) + 0.06, 0.34, 18, WHITE); sol.round(s.c, v, 0.34, 83, 87.5);
      for (const q of [-0.55, 0.55]) { const gy = 85.75; f.add('globe', new THREE.SphereGeometry(0.17, 12, 8), new THREE.Matrix4().makeTranslation(s.c + 0.12, gy, v + q)); f.beam('metal', [s.c, gy - 0.1, v], [s.c + 0.12, gy - 0.1, v + q], 0.04, 0.04, 0xd9d6cf); }
      lamps.push([s.c + 0.6, 86.4, v]);
    }
    for (const [a, b] of [[14.4, 16.2], [12.2, 14]]) w.box(f, 'paint', w.len - a, w.len - a + (b - a), y, y + 2.2, 0.02, 0.14, 0x6b706f, 'lrt');
    text(f, 'paint', w, 'THE GOLDEN BEAR', 3.6, 86.66, 0.24, 0.16, 0xd2a23c);
    f.add('gold', new THREE.CylinderGeometry(0.52, 0.52, 0.08, 28), new THREE.Matrix4().compose(new THREE.Vector3(s.b - 0.5, 87.2, -33.5), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), new THREE.Vector3(1, 1, 1)));
    f.add('paint', new THREE.TorusGeometry(0.58, 0.05, 6, 28), new THREE.Matrix4().compose(new THREE.Vector3(s.b - 0.5, 87.2, -33.5), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)), new THREE.Vector3(1, 1, 1)), 0x2b2b2b);
    // floor, steps and terrace
    const deck: UV[] = [[CAFE.u0, CAFE.v0], [CAFE.u0, -25.6], [-57, -25.6], [-57, CAFE.v1], [CAFE.u1, CAFE.v1], [CAFE.u1, CAFE.v0 - 0.2]];
    k.slab('paint', deck, 80.6, y, CONC, { top: 0xb7b4ad }); sol.poly([[CAFE.u0, CAFE.v0], [CAFE.u0, -25.6], [-57, -25.6], [-57, CAFE.v0]], 80.6, y, true); sol.box(-57, CAFE.u1, 80.6, y, CAFE.v0, CAFE.v1);
    flight(k, sol, 'paint', { u0: -57, u1: -55.8, v0: -32.2, v1: -27 }, '-u', 83.29, y, 4, 82.9, 0xbdbab2, 0x8f8d86);
    for (const v of [-32, -29.6, -27.2]) handrail(f, 'metal', [[-57.5, y, v], [-57, y, v], [-55.8, 83.3, v], [-55.4, 83.3, v]], 0xb9bbbb, { mid: false });
    k.block('paint', -57, 82.9, CAFE.v1, -55.8, y, -32.2, 0xb7b4ad); sol.box(-57, -55.8, 82.9, y, CAFE.v1, -32.2);
    // ramp along the front behind a low wall, with five round pots before it
    const r0: P3 = [-57, 83.3, -17.4], r1: P3 = [-57, y, -25.6];
    k.quad('paint', [-57, r0[1], r0[2]], [-55.3, r0[1], r0[2]], [-55.3, y, r1[2]], [-57, y, r1[2]], 0xb7b4ad); k.quad('paint', [-57, 82.9, r1[2]], [-57, 82.9, r0[2]], r0, r1, CONC); sol.ramp([-57, r0[1], r0[2]], [-55.3, r0[1], r0[2]], [-55.3, y, r1[2]], [-57, y, r1[2]], 'cafe-ramp');
    k.block('paint', -57, 82.9, -27, -55.3, y, r1[2], 0xb7b4ad); sol.box(-57, -55.3, 82.9, y, -27, r1[2]);
    k.block('paint', -55.3, 82.9, -27, -55.05, y + 0.12, r0[2], CONC); sol.box(-55.3, -55.05, 82.9, y + 0.12, -27, r0[2]);
    for (const u of [-57.06, -55.2]) handrail(f, 'metal', [[u, 83.3, r0[2] + 0.4], [u, 83.3, r0[2]], [u, y, r1[2]], [u, y, r1[2] - 1.2]], 0x55585a, { mid: false });
    for (let i = 0; i < 5; i++) { const u = -54.35, v = -26.4 + i * 1.32, r = 0.56, g = gr.at(u, v) + 0.05; k.post('paint', u, v, g, g + 0.62, r * 0.6, 18, 0xe0dacd, r); k.post('paint', u, v, g + 0.62, g + 0.66, r * 0.86, 14, 0x4d3b2c); swords(f, u, v, g + 0.62, 0.3, 0.6, 12, 90 + i, [0x7f9a4c, 0x97ab5a]); sol.round(u, v, r, g, g + 0.66); }
    k.block('paint', CAFE.u1, 82, CAFE.v0, CAFE.u1 + 1.5, 83.72, CAFE.v1, CONC); k.quad('paint', [CAFE.u1 + 0.1, 83.74, CAFE.v1 - 0.1], [CAFE.u1 + 1.38, 83.74, CAFE.v1 - 0.1], [CAFE.u1 + 1.38, 83.74, CAFE.v0 + 0.1], [CAFE.u1 + 0.1, 83.74, CAFE.v0 + 0.1], 0x5d4433); sol.box(CAFE.u1, CAFE.u1 + 1.5, 82, 83.74, CAFE.v0, CAFE.v1);
    for (let i = 0; i < 16; i++) swords(f, CAFE.u1 + 0.75 + Math.sin(i * 9) * 0.3, CAFE.v0 + 0.8 + i * 1.22, 83.72, 0.5, 0.85, 14, 60 + i, [0x7f9a4c, 0x97ab5a]);
    railing(f, 'metal', [[CAFE.u0 + 0.2, y, CAFE.v0 + 0.1], [CAFE.u1 - 0.08, y, CAFE.v0 + 0.1], [CAFE.u1 - 0.08, y, CAFE.v1 - 0.1], [-56.8, y, CAFE.v1 - 0.1]], RAIL, { h: 1.0 });
    sol.box(CAFE.u1 - 0.12, CAFE.u1, y, y + 1, CAFE.v0, CAFE.v1, false); sol.box(-56.8, CAFE.u1, y, y + 1, CAFE.v1 - 0.12, CAFE.v1, false);
    ([[-55.6, -51.2], [-55.6, -44], [-55.6, -38.4], [-59.4, -51.4], [-59.4, -46.6]] as UV[]).forEach(([u, v], i) => { umbrella(k, sol, u, v, y, 1.75, 0x5c7186); cafeTable(k, sol, u, v, y, 4, 0x45484b, 0x2d3033, i); });
  }

  // ---- terrace over the shops on Lower Sproul -----------------------------------------------------------------------------------------------------------------
  {
    const T = TERRACE, y = T.y, g = 79.5;
    k.quad('paving', [T.u0, y, T.v1], [T.u1, y, T.v1], [T.u1, y, T.v0], [T.u0, y, T.v0], 0xb7b4ac); k.block('paint', T.u0, 82.75, T.v0, T.u1, y - 0.01, T.v1, WHITE);
    sol.box(T.u0, T.u1, 82.75, y, T.v0, T.v1); sol.box(T.u0 + 0.3, T.u1 - 0.3, g, 82.8, T.v0, T.v1 - 1.5, false);
    const w = new Wall([T.u0 + 0.3, T.v1 - 1.5], [T.u1 - 0.3, T.v1 - 1.5]); w.glazing(k, f, 0, w.len, 79.9, 82.75, { glass: 'hall', cols: 18, ys: [82.0], tint: 0x2e3033, bar: 0.1 });
    for (const [a, b] of [[[T.u0 + 0.3, T.v0], [T.u0 + 0.3, T.v1 - 1.5]], [[T.u1 - 0.3, T.v1 - 1.5], [T.u1 - 0.3, T.v0]]] as [UV, UV][]) { const q = new Wall(a, b); q.rect(k, 'paint', 0, q.len, g, 82.75, 0, CONC); }
    for (let i = 0; i <= 4; i++) { const u = T.u0 + 0.5 + ((T.u1 - T.u0 - 1) * i) / 4; k.post('paint', u, T.v1 - 0.5, g, 82.8, 0.2, 12, WHITE); sol.round(u, T.v1 - 0.5, 0.2, g, 82.8); }
    // parapet with planting on three sides
    const P = (u0: number, u1: number, v0: number, v1: number) => { k.block('paint', u0, y, v0, u1, y + 0.95, v1, WHITE); sol.box(u0, u1, y, y + 0.95, v0, v1); };
    P(T.u0, T.u1, T.v1 - 0.22, T.v1); P(T.u1 - 1.4, T.u1, -14.6, T.v1 - 0.22);
    for (let i = 0; i < 6; i++) shrub(f, T.u1 - 0.7, -14 + i * 1.15, y + 0.85, 0.5, 0.7, 70 + i, 0x62823f);
    flight(k, sol, 'paint', { u0: -123, u1: T.u1, v0: T.v0 - 0.0, v1: T.v0 + 0.96 }, '-v', y, FLOOR, 3, y - 0.3, 0xbdbab2, 0x8f8d86); sol.box(T.u0, -123, y, FLOOR, T.v0, T.v0 + 0.5);
    // landing under the roof behind a white parapet, and stairs from it down to the plaza along the terrace's west side
    {
      const a = -131.9, v0 = -22.6, v1 = -14.4;
      k.block('paint', a, y - 0.55, v0, T.u0, y, v1, WHITE, ''); sol.box(a, T.u0, y - 0.55, y, v0, v1);
      k.block('paint', a - 0.1, 82.3, v0, a + 0.12, 84.55, v1, WHITE, ''); sol.box(a - 0.1, a + 0.12, 82.3, 84.55, v0, v1, false);
      for (let i = 1; i < 7; i++) f.block('paint', a - 0.11, 82.3, v0 + i * 1.17 - 0.01, a - 0.1, 84.55, v0 + i * 1.17 + 0.01, 0xc9c7c1);
      flight(k, sol, 'paint', { u0: a, u1: T.u0, v0: v1, v1: -7.4 }, '-v', gr.at(-130.8, -7.2) + 0.05, y, 20, 79.3, 0xc3c0b8, 0x8f8d86);
      for (const u of [a + 0.06, T.u0 + 0.06]) railing(f, 'metal', [[u, y, v1 - (u > -130 ? 0 : 0.2)], [u, 80.05, -7.4]], RAIL, { h: 0.98 });
      railing(f, 'metal', [[T.u0 + 0.06, y, v1], [T.u0 + 0.06, y, T.v1 - 0.25]], RAIL, { h: 1.0 }); sol.box(T.u0, T.u0 + 0.12, y, y + 1, v1, T.v1 - 0.2, false);
    }
    ([[-123.5, -13.2, 1], [-115.7, -13.4, 1], [-110.5, -13.3, 1], [-107.4, -13.4, 0]] as const).forEach(([u, v], i) => { picnic(k, sol, u, v, y, 2.4, false, 0xb06a3c); umbrella(f, null, u, v, y, 1.45, [0x3c8fc4, 0x3c8fc4, 0x3579b8, BLUE][i], 0xcfd0cf, 2.6, 8); });
    for (const u of [-119.6, -113]) picnic(k, sol, u, -10.2, y, 2.4, false, 0xb06a3c);
  }

  // ---- plant on the roof ---------------------------------------------------------------------------------------------------------------------------------------------
  k.block('paint', -101, 87.6, -44.2, -94.2, 89.7, -36.7, 0xb08478); k.block('metal', -99.6, 89.5, -42.8, -95.4, 90.9, -38.4, 0xc9ccc9); k.block('metal', -109.6, 88.6, -41.2, -101, 89.35, -40.1, 0xd2b3a9); k.post('metal', -98.4, -37.8, 89, 91.6, 0.16, 8, 0xd6d8d6);
  k.block('metal', -77.4, 88, -38.6, -74.6, 89.9, -35.4, 0xc0c4c4); k.beam('metal', [-74.6, 89.3, -37], [-72.4, 88.5, -37], 0.5, 0.5, 0xe0e2e0);
  sol.box(-101, -94.2, 87.6, 89.7, -44.2, -36.7);

  // ---- assembly ---------------------------------------------------------------------------------------------------------------------------------------------------------
  const hall = warmGlass(ctx, 0x2b3431, 0.6, 0xffc98a), src = ctx.mats.lampGlow as THREE.MeshStandardMaterial;
  const globe = src.clone(); globe.color.set(0xf4f1ea);
  const gold = (ctx.mats.gold as THREE.MeshStandardMaterial).clone(); gold.vertexColors = true;
  const group = assemble('chavez-center', k, f, { ...southMats(ctx), hall: hall.mat, globe, gold }, [-100, -32], 85, 130);
  hall.bind(group);
  group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.material === globe) m.onBeforeRender = () => { globe.emissiveIntensity = src.emissiveIntensity * 0.8; }; });
  sol.register(ctx);
  for (const [u, y, v] of [...lamps, [-118, 82.4, -8.2], [-108, 82.4, -8.2], [-97, 82.6, -14.2], [-86, 82.6, -13.4], [-55.8, 86.1, -44]] as P3[]) ctx.addLamp(wx(u, v), y, wz(u, v), { intensity: 0.45 });
  return group;
}

const circle = (u: number, v: number, r: number) => ({ x: wx(u, v), z: wz(u, v), r });

const chavez: Landmark = {
  id: 'chavez-center',
  name: 'César E. Chavez Student Center',
  replaces: ['César E. Chavez Student Center'],
  // Generic lamps standing on the walkway and the terraces.
  clearProps: [circle(-101.6, -21.6, 2), circle(-91.5, -18.4, 2), circle(-117.5, -15, 2), circle(-128.3, -18, 2), circle(-74.9, -17.9, 2), circle(-121.2, -5.1, 1.5), circle(-51.9, -47.8, 1.5), circle(-102.4, -8.8, 1.5), circle(-83.6, -5.2, 1.5)],
  // Lidar "trees" that are the porch roof, umbrellas and the white wall.
  clearTrees: [...[-85.9, -92, -97.1, -103.1, -108.2, -113.4].map((u) => circle(u, -17.9, 1.2)), circle(-119.6, -22.8, 1.2), circle(-116, -14, 1.2), circle(-111.1, -13.2, 1.2), circle(-76.2, -15.3, 1.2), circle(-83.3, -15.5, 1.2)],
  views,
  build,
};

export default chavez;
