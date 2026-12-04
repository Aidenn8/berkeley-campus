/**
 * Theta Chi house, on the corner above Piedmont Avenue: white stucco under low red tile roofs, two wings with a gabled entrance across
 * their inner corner, bays at the ends of both, a lawn behind a white wall with brick steps.
 *
 * Evidence
 * - Plan, roofs, the flat rear part and the edge of the lawn: lidar of 2021 in the frame of the outline (OpenStreetMap way 473223262), 0.5 m.
 * - Entrance, windows, bays, pergola, letters, steps and wall: photograph from the crossing on Wikimedia Commons (May 2014). The two
 *   Greek letters are drawn as plain strokes.
 * Approximate: the north and east sides, the rear part (its windows are a guess from the few that show), the end of the west wing.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { buildLevels, Frame, hallMaterials, HallKit, Solids, type UV, type V3, type WallRef } from '../halls/kit';
import { crown, crownWall, envelope, Face, flight, layRoof, pE, pN, pS, pW, plane, rect, roofSolids, type Wing } from '../north/parts';
import { arc, bars, leaves, walls, type Box } from '../town/parts';
import { ivy } from '../town/houses';

const BASE = 103, F = new Frame(596, 652, (-9.5 * Math.PI) / 180, BASE);
const WHITE = 0xe9e6dd, TRIM = 0xf1eee6, BROWN = 0x46322a, FRAME = 0x4b3a33, TILE = 0x8f4d3b, BRICK = 0x7f4b3c, CRIMSON = 0xb0203a, POT = 0xb98a63, FLAT = 0x8f8d88;
const R = Math.SQRT1_2, FLOOR = 2.55;
/** The entrance stands at 45 degrees: p along its front (to the south-east), q out towards the crossing. */
const D = (p: number, q: number): UV => [(p - q) * R - 4.75, (p + q) * R - 4.75];
const HALF = 2.71, OUT = 0.45;

const WEST: Box = [-10, -6.94, -12.1, -6.3], NORTH: Box = [-10, 3.1, -12.1, -6.3], SOUTH: Box = [-3.1, 3.1, -2.46, 6.5];
const REAR: Box = [3.1, 13.6, -12.4, 1.8], REAR2: Box = [8, 13.6, 1.8, 14.4], TERRACE: Box = [3.1, 8, 1.8, 6.9], RISE: Box = [4.4, 10.4, -9.3, 1.3], EAVE = 9.3, PAR = 10;
const WINGS: Wing[] = [
  { poly: rect(-10.7, 0.1, -12.7, -5.7), planes: [pN(-12.7, 9.05, 0.5), pS(-5.7, 8.9, 0.47)] },
  { poly: rect(-3.7, 3.7, -12.7, 7.2), planes: [pW(-3.7, 8.78, 0.48), pE(3.7, 8.87, 0.48), pN(-12.7, 9.05, 0.5)] },
  { poly: [D(-3.1, 1.06), D(3.1, 1.06), D(3.1, -4.6), D(-3.1, -4.6)], planes: [plane(-4.75, -4.75, 10.7, -R, -R, -0.5), plane(-4.75, -4.75, 10.7, R, R, -0.5)] },
  { poly: rect(4, 10.8, -9.7, 1.7), planes: [pW(4, 10.05, 0.56), pE(10.8, 10.75, 0.55)], color: 0x7c7a78 },
];
const FACES = envelope(WINGS);

type Win = [s: number, w: number, y0: number, y1: number, n?: number];
/** Brown windows with a thin white sill; n lights side by side. */
function windows(f: Face, list: Win[]): void { for (const [s, w, y0, y1, n = 1] of list) f.group(s, n, (w - 0.14 * (n - 1)) / n, 0.14, y0, y1, { panes: [w / n > 0.9 ? 2 : 1, 1], t: 0.09, trim: FRAME, sill: TRIM, depth: 0.16 }); }

/** Canted bay of one storey before a gable: windows between white posts, cornice, and a parapet up to the sills over it. */
function bay(k: HallKit, w: WallRef, sc: number, g: number): UV[] {
  const at = (s: number, o: number): UV => [w.p0[0] + w.dir[0] * s - w.dir[1] * o, w.p0[1] + w.dir[1] * s + w.dir[0] * o], plan = (e: number): UV[] => [at(sc - 2.05 - e, 0), at(sc - 1.4 - e * 0.6, 0.95 + e), at(sc + 1.4 + e * 0.6, 0.95 + e), at(sc + 2.05 + e, 0)];
  const ring = (e: number, y0: number, y1: number, c: number) => { const p = plan(e); for (let i = 0; i < 3; i++) k.quad('stone', [p[i][0], y0, p[i][1]], [p[i + 1][0], y0, p[i + 1][1]], [p[i + 1][0], y1, p[i + 1][1]], [p[i][0], y1, p[i][1]], c); k.upPoly('stone', p.map(([u, v]): V3 => [u, y1, v]), c); };
  const p = plan(0);
  for (let i = 0; i < 3; i++) {
    const len = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]), r: WallRef = { p0: p[i], dir: [(p[i + 1][0] - p[i][0]) / len, (p[i + 1][1] - p[i][1]) / len] }, f = new Face(k, r, len, [{ y0: g - 0.3, y1: 5.8, color: WHITE }], { depth: 0.16, frame: FRAME, blinds: 0.3 });
    windows(f, i === 1 ? [[0.76, 1.12, 3.3, 5.45], [len - 0.76, 1.12, 3.3, 5.45]] : [[len / 2, 0.7, 3.3, 5.45]]); f.done();
    if (!k.detail) for (const s of i === 1 ? [0.06, len / 2, len - 0.06] : []) { const q = [r.p0[0] + r.dir[0] * s - r.dir[1] * 0.06, r.p0[1] + r.dir[1] * s + r.dir[0] * 0.06]; k.column('stone', q[0], q[1], 3.15, 5.7, 0.1, 0.09, TRIM, 8); }
  }
  ring(0.1, 5.72, 5.95, TRIM); ring(-0.04, 5.95, 6.95, WHITE); ring(0.05, 6.95, 7.06, TRIM);
  return p;
}

/** Ends of the roof beams under the overhang of a gable: heights over s along the wall. */
function beams(k: HallKit, w: WallRef, at: number[], y: (s: number) => number, out: number): void {
  if (k.detail === 2) return;
  for (const s of at) { const t = y(s); k.wbox('stone', w, s - 0.11, s + 0.11, t - 0.34, t - 0.04, -0.05, out, BROWN, 'k'); if (!k.detail) k.wbox('stone', w, s - 0.11, s + 0.11, t - 0.6, t - 0.34, -0.05, out * 0.55, BROWN, 'k'); }
}

function entrance(k: HallKit): void {
  const a = D(-HALF, OUT), b = D(HALF, OUT), w: WallRef = { p0: a, dir: [R, R] }, len = 2 * HALF, c = crown(WINGS, a, b, 0.2), m = HALF, f = new Face(k, w, len, [{ y0: 1.6, y1: c.top, color: WHITE }], { depth: 0.16, frame: FRAME, blinds: 0 });
  f.open({ s0: m - 1.75, s1: m + 1.75, y0: FLOOR, y1: 5.45, fill: 'door', doorColor: 0x33241d, depth: 1.25 });
  windows(f, [-0.92, 0, 0.92].map((d): Win => [m + d, 0.62, 6.75, 8.4])); f.done(); crownWall(k, w, c, WHITE);
  for (const s of [-1, 1]) { const [u, v] = D(s * 1.22, OUT - 0.32); k.column('stone', u, v, FLOOR, 5.45, 0.28, 0.25, TRIM, k.detail ? 6 : 12); }
  k.wbox('stone', w, 0, len, 5.42, 5.56, 0, 0.08, TRIM, 'k');
  beams(k, w, [0.1, m, len - 0.1], (s) => 10.6 - 0.5 * Math.abs(s - m), 0.55);
  if (k.detail < 2) { // the letters
    const y = 5.98, h = 0.42, oval = (s: number, r: number): [number, number][] => arc(s, 0, r, 0, 360, k.detail ? 8 : 20).map(([q, z]) => [q, y + (z * h) / r]);
    bars(k, w, oval(m - 0.45, 0.36), 0.055, 0, 0.07, CRIMSON); bars(k, w, [[m - 0.62, y], [m - 0.28, y]], 0.045, 0, 0.07, CRIMSON);
    for (const s of [-1, 1]) bars(k, w, [[m + 0.5 - s * 0.33, y - h], [m + 0.5 + s * 0.33, y + h]], s > 0 ? 0.04 : 0.065, 0, 0.07, CRIMSON);
  }
  k.sub(-4.75, -4.75, 45, () => { // brick landing and steps
    for (let i = 0; i < 4; i++) { const e = 0.45 * i, y = FLOOR - 0.14 * i; k.box('stone', -3.1 - e, 3.1 + e, 1.5, y - 0.01, -0.8, OUT + 1 + e, BRICK, 'b'); if (!k.detail) k.box('stone', -3.1 - e - 0.02, 3.1 + e + 0.02, y - 0.05, y, OUT + 0.7 + e, OUT + 1.03 + e, 0x8d5a48, 'b'); }
    if (k.detail < 2) for (const s of [-2.35, 2.35]) { k.column('stone', s, OUT + 0.45, FLOOR, FLOOR + 0.45, 0.17, 0.25, POT, 8); leaves(k, s, OUT + 0.45, FLOOR + 0.8, 0.3, 0x5d7445, 1.2); }
  });
}

function house(k: HallKit, g: (u: number, v: number) => number): void {
  const face = { frame: FRAME, blinds: 0.3, depth: 0.16, ground: undefined as ((s: number) => number) | undefined };
  layRoof(k, WINGS, FACES, { color: TILE, lay: 'shingle', mat: 'tile', pitch: 0.36, fascia: 0.22, fasciaColor: BROWN, soffitColor: 0x6b5647 });
  walls(k, WEST, WINGS, { y0: 1.2, color: WHITE, face, skip: 'NE', on: {
    S: (f) => { windows(f, [[1.95, 1.2, 6.85, 8.4], [1.95, 1.2, 3.5, 5.2]]); f.then((w) => { if (!k.detail) k.wbox('stone', w, 0.5, 0.6, 1.8, 8.5, 0, 0.09, TRIM, 'tb'); }); },
    W: (f, l) => { windows(f, [[l / 2, 2.4, 7.15, 8.5, 3]]); f.then((w) => { bay(k, w, l / 2, 1.3); beams(k, w, [0.1, l / 2, l - 0.1], (s) => 10.5 - 0.48 * Math.abs(s - l / 2), 0.6); }); },
  } });
  walls(k, NORTH, WINGS, { y0: 1.2, color: WHITE, face, skip: 'ESW', on: { N: (f) => windows(f, [2, 5, 8, 11].flatMap((s): Win[] => [[s, 1.1, 6.85, 8.3], [s, 1.1, 3.6, 5.2]])) } });
  walls(k, SOUTH, WINGS, { y0: 1.4, color: WHITE, face, skip: 'N', on: {
    W: (f) => {
      windows(f, [[3.7, 2.1, 6.75, 8.35, 3], [3.4, 2.9, 3.3, 5.7, 3]]);
      f.then((w) => {
        if (k.detail === 2) return;
        // timber shade over the window, on three arms, and the climber beside it
        for (const s of [0.5, 6.5]) bars(k, w, [[s, 6.1], [s, 6.2]], 0.07, 0, 0.85, BROWN);
        k.wbox('stone', w, 0.15, 6.85, 6.14, 6.28, 0.72, 0.88, BROWN, ''); for (let s = 0.3; s < 6.8; s += k.detail ? 1.1 : 0.42) k.wbox('stone', w, s - 0.05, s + 0.05, 6.28, 6.42, 0, 1.1, 0x5d4438, 'k');
        ivy(k, w, 5.9, 6.7, 2.1, 5.9, (s, y) => (Math.abs(s - 6.3) < 0.2 + 0.12 * (y - 2.5) ? 0.8 : 0), 0x566c38);
        if (!k.detail) { k.wbox('stone', w, 8.4, 8.5, 1.8, 8.5, 0, 0.09, TRIM, 'tb'); k.panel('stone', w, 0.4, 0.8, 2, 2.3, 0.01, 0x5d4f45); }
      });
    },
    S: (f, l) => { windows(f, [[l / 2, 2.9, 7.15, 8.55, 4]]); f.then((w) => { bay(k, w, l / 2, 1.6); beams(k, w, [0.1, l / 2, l - 0.1], (s) => 10.45 - 0.48 * Math.abs(s - l / 2), 0.6); }); },
  } });
  entrance(k);
  // flat rear part with its parapet and the low gabled roof on it
  const two = (at: number[], up = 6.8, lo = 3.6): Win[] => at.flatMap((s): Win[] => [[s, 1.2, up, up + 1.35], [s, 1.2, lo, lo + 1.3]]);
  walls(k, REAR, [], { y0: 1.5, y1: PAR, color: WHITE, face: { ...face }, skip: 'W', on: { N: (f) => windows(f, two([2, 5, 8])), E: (f) => windows(f, two([2, 5, 8, 11]).filter((w) => w[2] > 5)), S: (f) => windows(f, [[2.6, 1.6, 6.9, 8.3, 2]]) } });
  walls(k, REAR2, [], { y0: 0.4, y1: PAR, color: WHITE, face, skip: 'N', on: { W: (f) => windows(f, two([7, 10])), S: (f) => windows(f, two([1.4, 4.1])), E: (f) => windows(f, two([3, 6.5, 10]).filter((w) => w[2] > 5)) } });
  walls(k, TERRACE, [], { y0: 1, y1: 6.2, color: WHITE, face, skip: 'NEW', on: { S: (f) => windows(f, [[2.4, 1.2, 3.6, 4.9]]) } });
  k.upPoly('stone', rect(...TERRACE).map(([u, v]): V3 => [u, 6.2, v]), FLAT);
  for (const b of [REAR, REAR2]) k.upPoly('stone', rect(...b).map(([u, v]): V3 => [u, EAVE, v]), FLAT);
  const edge: UV[] = [[3.1, 1.8], [3.1, -12.4], [13.6, -12.4], [13.6, 14.4], [8, 14.4], [8, 1.8]];
  if (k.detail < 2) edge.forEach((p, i) => { const q = edge[(i + 1) % edge.length]; k.box('stone', Math.min(p[0], q[0]) - 0.05, Math.max(p[0], q[0]) + 0.05, EAVE, PAR + 0.06, Math.min(p[1], q[1]) - 0.05, Math.max(p[1], q[1]) + 0.05, TRIM, 'b'); });
  walls(k, RISE, WINGS, { y0: EAVE - 0.1, color: WHITE, face });
  k.box('stone', 5.1, 5.9, EAVE, 11.5, -11.6, -10.8, WHITE, 'b'); // chimney
  garden(k, g);
}

/** Edge of the lawn: the white wall on both sides of the brick steps, and the path up to the door. */
const WALLS: UV[][] = [[[-17.4, -12.6], [-17.4, -9.2], [-15.6, -4.8], [-14.4, -1.2], [-13.3, 0.6]], [[-13.1, 2.45], [-11.9, 4.6], [-10.1, 7.2], [-8.3, 9.6], [-5.6, 11.9], [-2.4, 14.4], [0.6, 16.3]],
  [[-13.3, 0.6], [-10.7, 0.75]], [[-13.1, 2.45], [-10.7, 2.6]]];
const STEPS: { foot: [UV, UV]; head: [UV, UV] } = { foot: [[-14, 0.75], [-14, 2.3]], head: [[-10.5, 0.9], [-10.5, 2.45]] };
function garden(k: HallKit, g: (u: number, v: number) => number, solids?: Solids): void {
  for (const line of WALLS) for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n: UV = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], s = n[0] * 4 + n[1] * -4 > 0 ? 1 : -1, t: UV = [n[0] * s * 0.3, n[1] * s * 0.3], in1 = (p: UV) => g(p[0] + t[0] * 4.2, p[1] + t[1] * 4.2);
    const y0 = Math.min(g(...a), g(...b)) - 0.9, top = Math.round((Math.max(in1(a), in1(b)) + 0.14) * 10) / 10, q: UV[] = [a, b, [b[0] + t[0], b[1] + t[1]], [a[0] + t[0], a[1] + t[1]]];
    if (solids) { solids.prism(q, y0, top); continue; }
    for (let j = 0; j < 4; j++) { const p = q[j], r = q[(j + 1) % 4], [x, y] = s < 0 ? [p, r] : [r, p]; k.quad('stone', [x[0], y0, x[1]], [y[0], y0, y[1]], [y[0], top, y[1]], [x[0], top, x[1]], WHITE); }
    k.upPoly('stone', q.map(([u, v]): V3 => [u, top, v]), TRIM);
  }
  const lo = g(-14.2, 1.5) + 0.02, hi = g(-10.2, 1.7) + 0.08;
  flight(k, STEPS.foot, STEPS.head, lo, hi, 9, BRICK, solids);
  if (solids || k.detail === 2) return;
  const path: UV[] = [[-10.5, 1.68], [-8.6, 0.6], [-7.2, -0.9], [-6.6, -2.2]], half = 0.85;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1], e = (p: UV, j: number): [UV, UV] => { const x = path[Math.max(0, j - 1)], y = path[Math.min(path.length - 1, j + 1)], l = Math.hypot(y[0] - x[0], y[1] - x[1]), w = half * (1 + 0.35 * j), m: UV = [(-(y[1] - x[1]) / l) * w, ((y[0] - x[0]) / l) * w]; return [[p[0] + m[0], p[1] + m[1]], [p[0] - m[0], p[1] - m[1]]]; };
    const [a0, a1] = e(a, i), [b0, b1] = e(b, i + 1); k.upPoly('stone', [a0, a1, b1, b0].map(([u, v]): V3 => [u, g(u, v) + 0.05, v]), BRICK);
  }
  k.column('metal', -3, 8.7, g(-3, 8.7), g(-3, 8.7) + 5.6, 0.05, 0.04, TRIM, 6); // flagpole
}

const at = (u: number, h: number, v: number): V3 => { const [x, z] = F.xz(u, v); return [x, BASE + h, z]; };
function build(ctx: LandmarkCtx) {
  const g = (u: number, v: number) => ctx.heightAt(...F.xz(u, v)) - BASE, k0 = new HallKit(F, 0), s = new Solids(ctx, k0), walk = new HallKit(F, 0);
  for (const [b, y] of [[NORTH, 9], [[-3.1, 3.1, -6.3, 6.5], 9], [REAR, PAR], [REAR2, PAR], [TERRACE, 6.2], [[-10.95, -10, -10.6, -7.8], 7], [[-1.4, 1.4, 6.5, 7.45], 7]] as [Box, number][]) s.box(...b, 0.5, y);
  s.prism([[-5.24, -6.3], [-3.1, -6.3], [-3.1, -4.16]], 0.5, 9); // the entrance wall behind the open porch
  for (const e of [-1, 1]) { s.prism([D(e * 1.75, OUT), D(e * HALF, OUT), D(e * HALF, -0.8), D(e * 1.75, -0.8)], 0.5, 9); s.post(...D(e * 1.22, OUT - 0.32), 0.28, 1, 5.45); }
  const up = (p: [number, number, number][]) => walk.upPoly('tile', p.map(([a, q, y]): V3 => { const [u, v] = D(a, q); return [u, y, v]; }), 0xffffff), e = OUT + 1;
  up([[-3.1, -0.8, FLOOR], [3.1, -0.8, FLOOR], [3.1, e, FLOOR], [-3.1, e, FLOOR]]); up([[-3.1, e, FLOOR], [3.1, e, FLOOR], [4.6, e + 1.5, FLOOR - 0.6], [-4.6, e + 1.5, FLOOR - 0.6]]);
  roofSolids({ prism: () => undefined } as unknown as Solids, walk, WINGS, FACES, 0); s.walk(walk, 'theta chi house');
  garden(k0, g, s);
  const [x, z] = F.xz(...D(0, 0.2)); ctx.addLamp(x, BASE + 5.2, z, { intensity: 0.5 });
  return buildLevels('theta-chi', F, 18, hallMaterials(ctx), (k) => house(k, g), 60, 180);
}

const house2: Landmark = {
  id: 'theta-chi',
  name: 'Theta Chi',
  replaces: ['w473223262'],
  views: [
    { name: 'From the crossing', pos: at(-32, 3.2, 20), target: at(-3, 5.5, -3) },
    { name: 'Entrance', pos: at(-13.5, 4.2, 5), target: at(-5, 5.5, -4.5) },
    { name: 'Roofs from the north-west', pos: at(-32, 30, -30), target: at(0, 8, -1) },
  ],
  build,
};
export default house2;
