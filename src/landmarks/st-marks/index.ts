/**
 * St Mark's Episcopal Church, 2300 Bancroft Way.
 *
 * Facts (Commons category "St. Mark's Episcopal Church (Berkeley, California)"): William Curlett, 1902, Mission Revival; bell tower with
 * a dome at the corner of Bancroft Way and Ellsworth Street, a lower one beside the west gable.
 *
 * Evidence
 * - Nave, aisles, transept, parish hall, both towers and all roof heights: lidar of 2021 in the frame of the outline (OpenStreetMap way
 *   233937592), 0.3 m; aerial of 2022 for roofs and their colour.
 * - North side and the bell tower: photograph of 2011 from Bancroft Way on Commons; heights on the tower scaled to its lidar top.
 * - West gable with its curved parapet and the low tower: postcard of about 1910 on Commons.
 * Approximate: the west gable's openings as they are now, the parish hall's windows, the south side.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { buildLevels, Frame, hallMaterials, HallKit, Solids, type UV, type V3, type WallRef } from '../halls/kit';
import { envelope, flight, gable, layRoof, pE, plane, pN, pS, pW, rect, roofSolids, type Face, type Wing } from '../north/parts';
import { arc, arcadeWall, bars, belfry, corbelTable, cross, facets, grow, sideOf, walls, type Box } from '../town/parts';

const BASE = 68, F = new Frame(-469, 459.5, (-9.5 * Math.PI) / 180, BASE);
const WALL = 0xc9b6a8, SHADE = 0xa6968b, RED = 0x57363a, TILE = 0x6f504b, DOME = 0x74464a, GLASS = 0x25282d, STEP = 0x8d8b88, WHITE = 0xe2ded6, IRON = 0x232425;

const NAVE: Box = [-27.9, 5.6, -6.6, 6.6], AISLE: Box = [-22.8, -3.3, -12, -6.6], SOUTH: Box = [-22.8, 8.6, 6.6, 10.8], ARM: Box = [-3.3, 5.7, -13.7, -6], LINK: Box = [5.7, 12.2, -12.9, -6], HALL: Box = [12.2, 26.8, -11.2, 13.7], HN: Box = [20.6, 26.6, -13.8, -11], HS: Box = [20.6, 26.8, 13.6, 16.8], HW: Box = [10, 15.2, 5, 15];
const BELL: Box = [-29.7, -22.7, -12.3, -4.9], LOW: Box = [-29.5, -22.9, 5.4, 11.1];
const WINGS: Wing[] = [
  { poly: rect(-27.8, 6.2, -7.3, 7.3), planes: [pN(-7.3, 10.7, 0.44), pS(7.3, 10.7, 0.44)] },
  { poly: rect(-22.7, -3.3, -12.8, -6.6), planes: [pN(-12.8, 5.5, 0.36)] }, { poly: rect(-22.8, 9, 6.6, 11.4), planes: [pS(11.4, 6.2, 0.4)] },
  { poly: rect(-3.9, 6.3, -14.2, 0), planes: [pW(-3.9, 11.1, 0.33), pE(6.3, 11.1, 0.33)] }, { poly: rect(5.7, 12.4, -13.4, -6), planes: [pN(-13.4, 6.6, 0.2)] },
  { poly: [[6, -4.8], [8.8, -4.2], [10.8, -1.9], [10.8, 1.9], [8.8, 4.2], [6, 4.8]], planes: [pE(10.8, 6.2, 1.05), plane(9.8, -3.05, 6.2, -1, 0.9, 1.05), plane(9.8, 3.05, 6.2, -1, -0.9, 1.05)] }, // choir
  { poly: rect(11.6, 27.4, -11.8, 14.3), planes: [pW(11.6, 11.2, 0.43), pE(27.4, 11.7, 0.42), pN(-11.8, 11.5, 0.45), pS(14.3, 11.1, 0.45)] },
  { poly: rect(20.1, 27.2, -14.3, -8), planes: [pN(-14.3, 10.2, 0.2)] }, { poly: rect(20.1, 27.4, 10, 17.3), planes: [pS(17.3, 10, 0.2)] }, { poly: rect(9.4, 15.8, 4.4, 15.6), planes: [pW(9.4, 10.1, 0.38)] },
];

/** Tall narrow round-headed windows in groups of three. */
function triplets(f: Face, a: number, b: number, n: number, y0: number, y1: number): void {
  const d = (b - a) / n; for (let i = 0; i < n; i++) for (const e of [-1, 0, 1]) { const c = a + (i + 0.5) * d + e * 1.05; f.open({ s0: c - 0.28, s1: c + 0.28, y0, y1, arch: f.k.detail < 2, depth: 0.25 }); }
}
const eaveBeams = (k: HallKit, w: WallRef, len: number, y: number, out: number): void => { if (!k.detail) for (let s = 0.5; s < len; s += 1) k.wbox('stone', w, s - 0.06, s + 0.06, y - 0.16, y, 0, out, RED, 'kt'); };
const band = (k: HallKit, b: Box, y0: number, y1: number, out: number, c: number): void => { const q = grow(b, out); k.box('stone', q[0], q[1], y0, y1, q[2], q[3], c, ''); };

function bellTower(k: HallKit): void {
  const far = k.detail === 2, [u0, u1, v0, v1] = BELL, up = grow(BELL, -0.4), mu = (u0 + u1) / 2, mv = (v0 + v1) / 2, n = far ? 6 : 8;
  const side = (f: Face, l: number) => { for (const e of [-1, 1]) f.open({ s0: l / 2 + e * 1.6 - 0.22, s1: l / 2 + e * 1.6 + 0.22, y0: 8.4, y1: 9.2, depth: 0.3 }); f.then((w) => corbelTable(k, w, 1.1, l - 1.1, 9.9, 1, 0.12, WALL)); };
  walls(k, BELL, [], {
    y0: -0.6, y1: 11.1, color: WALL, on: {
      W: side, S: side, E: far ? undefined : (f, l) => f.then((w) => corbelTable(k, w, 1.1, l - 1.1, 9.9, 1, 0.12, WALL)),
      N: (f, l) => {
        side(f, l); const c = l / 2; f.open({ s0: c - 1.15, s1: c + 1.15, y0: 2.2, y1: 6.2, arch: true, depth: 0.6, fill: 'door', doorColor: 0x653d42 });
        f.then((w) => { if (far) return; bars(k, w, [[c - 1.35, 2.2], ...arc(c, 5.05, 1.35, 180, 0, k.detail ? 8 : 14), [c + 1.35, 2.2]], 0.2, 0, 0.16, RED); bars(k, w, arc(c, 5.05, 2.1, 180, 0, k.detail ? 8 : 14), 0.1, 0, 0.1, WALL); k.wbox('stone', w, c - 1.15, c + 1.15, 4.6, 5, -0.5, 0.02, RED, ''); for (const e of [-1, 1]) { k.wbox('metal', w, c + e * 2.3 - 0.12, c + e * 2.3 + 0.12, 4.6, 5.2, 0.14, 0.4, IRON, ''); k.wbox('metal', w, c + e * 2.3 - 0.03, c + e * 2.3 + 0.03, 4, 4.6, 0, 0.26, IRON, ''); } });
      },
    },
  });
  band(k, BELL, 10.8, 11.1, 0.28, RED);
  for (const [a, b] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]] as UV[]) { // corner posts under little domes
    const du = a === u0 ? 0.55 : -0.55, dv = b === v0 ? 0.55 : -0.55; k.box('stone', a + du - 0.55, a + du + 0.55, 11.1, 12.3, b + dv - 0.55, b + dv + 0.55, WALL, 'tb'); k.box('stone', a + du - 0.75, a + du + 0.75, 12.3, 12.6, b + dv - 0.75, b + dv + 0.75, RED, '');
    if (!far) facets(k, a + du, b + dv, [[12.6, 0.62], [13, 0.5], [13.25, 0]], 6, WALL);
    const q = 1.05, x = a + (du > 0 ? q : -q), z = b + (dv > 0 ? q : -q); // turrets on the cornice
    k.box('stone', x - 0.5, x + 0.5, 18.1, 19.5, z - 0.5, z + 0.5, WALL, 'b'); if (!far) { k.box('stone', x - 0.62, x + 0.62, 19.5, 19.65, z - 0.62, z + 0.62, WALL, ''); facets(k, x, z, [[19.65, 0.6], [20, 0.48], [20.25, 0]], 6, SHADE); }
  }
  belfry(k, up, 11.1, 17.4, { n: 2, half: 0.95, sill: 12.5, top: 16.5, t: 0.55, color: WALL, inside: SHADE });
  if (!far) for (const s of ['N', 'S', 'E', 'W'] as const) { const { w, len } = sideOf(up, s), d = len / 2.5; for (const [a, b] of [[0, len / 2 - d / 2 - 0.95], [len / 2 - d / 2 + 0.95, len / 2 + d / 2 - 0.95], [len / 2 + d / 2 + 0.95, len]]) k.wbox('stone', w, a, b, 15.3, 15.55, -0.3, 0.12, RED, ''); if (!k.detail) for (const c of [-d / 2, d / 2]) bars(k, w, arc(len / 2 + c, 15.55, 1.12, 180, 0, 10), 0.13, 0, 0.08, WALL); }
  band(k, up, 17.4, 17.75, 0.3, RED); band(k, up, 17.75, 18.1, 0.6, RED);
  facets(k, mu, mv, [[18.1, 2.75], [20.6, 2.75]], n, WALL);
  if (!far) for (let i = 0; i < 8; i++) { const a = ((i + 0.5) * Math.PI) / 4 + Math.PI / 8, r = 2.75 * Math.cos(Math.PI / 8) + 0.02, c: UV = [mu + Math.cos(a) * r, mv + Math.sin(a) * r]; k.quad('stone', [c[0] - Math.sin(a) * 0.26, 18.9, c[1] + Math.cos(a) * 0.26], [c[0] + Math.sin(a) * 0.26, 18.9, c[1] - Math.cos(a) * 0.26], [c[0] + Math.sin(a) * 0.26, 20.1, c[1] - Math.cos(a) * 0.26], [c[0] - Math.sin(a) * 0.26, 20.1, c[1] + Math.cos(a) * 0.26], SHADE, 0.8); }
  facets(k, mu, mv, [[20.5, 2.75], [20.7, 3.2], [21, 3.2], [21, 2.95], [21.9, 2.7], [22.6, 2.2], [23.15, 1.35], [23.4, 0.2]], n, DOME); cross(k, mu, mv, 23.3, 2.9, DOME);
}

function church(k: HallKit): void {
  const far = k.detail === 2, face = { frame: 0x2e2a2a, depth: 0.25 };
  layRoof(k, WINGS, envelope(WINGS), { color: TILE, lay: 'shingle', pitch: 0.36, fascia: 0.2, fasciaColor: RED, soffitColor: 0x6d5552 });
  const clere = (f: Face, l: number) => { triplets(f, 9.2, l - 5.6, 4, 8.35, 10.1); f.then((w) => { if (!far) k.panel('stone', w, 9, l - 5.4, 8.2, 8.32, 0.04, RED); }); };
  walls(k, NAVE, WINGS, { y0: 5, color: WALL, face, skip: 'W', on: { N: (f, l) => { clere(f, l); f.then((w) => eaveBeams(k, w, l, 10.75, 0.55)); }, S: (f, l) => { triplets(f, 8.6, l - 5.4, 4, 8.35, 10.1); f.then((w) => eaveBeams(k, w, l, 10.75, 0.55)); } } });
  { // open arches of the north aisle, its windows behind them
    const { w, len } = sideOf(AISLE, 'N'), n = 5, d = len / n, c = Array.from({ length: n }, (_, i) => (i + 0.5) * d), inner: WallRef = { p0: [w.p0[0], AISLE[2] + 1.3], dir: w.dir };
    arcadeWall(k, w, len, -0.4, 5.75, { at: c, half: 1.4, sill: 1.75, top: 5, t: 0.5, color: WALL });
    k.panel('stone', inner, 0, len, 1.2, 5.9, -0.3, SHADE, 0.8); if (!far) { k.wall(inner, len, 1.2, 5.9, c.map((s) => ({ s0: s - 0.85, s1: s + 0.85, y0: 2.5, y1: 4.8, panes: [3, 3] as [number, number], depth: 0.15 })), { color: SHADE, depth: 0.15, frameColor: GLASS }); k.upPoly('stone', [[AISLE[0], 1.3, -12], [AISLE[1], 1.3, -12], [AISLE[1], 1.3, -10.7], [AISLE[0], 1.3, -10.7]], STEP); for (const s of c) { k.wbox('stone', w, s - 1.4, s + 1.4, 1.6, 1.8, -0.5, 0.06, WALL, 'b'); for (const e of [-1, 1]) k.wbox('stone', w, s + e * (d / 2) - d / 2 + 1.35 + (e > 0 ? 0.02 : 0), s + e * (d / 2) + d / 2 - 1.35, 3.5, 3.66, -0.05, 0.07, WALL, 'k'); } eaveBeams(k, w, len, 5.7, 0.7); }
  }
  walls(k, SOUTH, WINGS, { y0: -0.4, color: WALL, face, skip: 'N', on: { S: (f, l) => { for (let i = 0; i < 6; i++) f.open({ s0: (i + 0.5) * (l / 6) - 0.8, s1: (i + 0.5) * (l / 6) + 0.8, y0: 2.6, y1: 5, arch: true }); } } });
  walls(k, ARM, WINGS, { y0: 0, color: WALL, face, skip: 'S', on: { N: (f, l) => { triplets(f, l / 2 - 2, l / 2 + 2, 1, 7.6, 9.8); f.then((w) => { if (!far) bars(k, w, arc(l / 2, 8.9, 2.2, 180, 0, 10), 0.09, 0, 0.08, WALL); }); }, W: (f) => triplets(f, 1, 5, 1, 8.3, 10) } });
  facets(k, 1.5, -13.6, [[-0.2, 3.9], [6.5, 3.9], [6.5, 4.1], [6.8, 4.1], [6.8, 0]], 8, WALL); // baptistery bay
  if (!far) for (const a of [-1, 0, 1]) { const t = (-90 + a * 45) * (Math.PI / 180), r = 3.9 * Math.cos(Math.PI / 8) + 0.03, c: UV = [1.5 + Math.cos(t) * r, -13.6 + Math.sin(t) * r], d: UV = [-Math.sin(t), Math.cos(t)]; k.quad('glassDark', [c[0] + d[0] * 0.5, 2.6, c[1] + d[1] * 0.5], [c[0] - d[0] * 0.5, 2.6, c[1] - d[1] * 0.5], [c[0] - d[0] * 0.5, 5.2, c[1] - d[1] * 0.5], [c[0] + d[0] * 0.5, 5.2, c[1] + d[1] * 0.5], 0xffffff); }
  walls(k, LINK, WINGS, { y0: 0, color: WALL, face, skip: 'SW', on: { N: (f, l) => { f.open({ s0: l / 2 - 0.9, s1: l / 2 + 0.9, y0: 2.1, y1: 4.9, arch: true, fill: 'door', doorColor: 0x653d42, depth: 0.5 }); } } });
  facets(k, 6, 0, [[0, 4.7], [6.6, 4.7]], 8, WALL);
  const two = (f: Face, l: number) => { const n = Math.max(1, Math.round(l / 3)); for (let i = 0; i < n; i++) for (const [a, b] of [[2.8, 4.9], [7, 9.2]]) f.open({ s0: (i + 0.5) * (l / n) - 0.65, s1: (i + 0.5) * (l / n) + 0.65, y0: a, y1: b, panes: [2, 2] }); }, hf = { frame: WHITE, blinds: 0.2 };
  for (const b of [HALL, HN, HS, HW]) walls(k, b, WINGS, { y0: 0, color: WALL, face: hf, skip: b === HN ? 'S' : b === HS ? 'N' : b === HW ? 'E' : '', on: far && b !== HALL ? {} : { N: two, E: two, S: two, W: b === HW ? two : undefined } });
  // west gable with its curved parapet, rose window and door
  const w: WallRef = { p0: [-28.1, -5.2], dir: [0, 1] }, L = 10.8, c = 5.2, out: [number, number][] = [[L, 10.6], [c + 5, 11.5], [c + 4.1, 11.9], [c + 3.4, 12.9], [c + 2.5, 13.4], [c + 2.3, 14.3], ...arc(c, 14.3, 1.7, 0, 180, far ? 4 : 8), [c - 2.3, 14.3], [c - 2.5, 13.4], [c - 3.4, 12.9], [c - 4.1, 11.9], [c - 5, 11.5], [0, 10.6]];
  k.wall(w, L, -0.6, 10.6, [{ s0: c - 1.3, s1: c + 1.3, y0: 1.2, y1: 4.8, arch: true, fill: 'door', doorColor: 0x653d42, depth: 0.6 }, { s0: c - 1.75, s1: c + 1.75, y0: 6.3, y1: 10, arch: true, depth: 0.5, panes: [4, 4] }], { color: WALL, depth: 0.5, frameColor: WHITE });
  const mid = [...out].reverse();
  for (let i = 0; i + 1 < mid.length; i++) { const [p, q] = [mid[i], mid[i + 1]]; if (q[0] > p[0] + 0.01) gable(k, w, [[p[0], 10.6], [q[0], 10.6], q, p], WALL); const P = (m: [number, number], o: number): V3 => [-28.1 + o, m[1], -5.2 + m[0]]; k.quad('stone', P(p, -0.1), P(q, -0.1), P(q, 0.5), P(p, 0.5), RED); if (!far && q[0] > p[0] + 0.01) k.quad('stone', P([q[0], 10.6], 0.45), P([p[0], 10.6], 0.45), P(p, 0.45), P(q, 0.45), SHADE); }
  if (!far) { bars(k, w, [[c - 1.95, 6.3], ...arc(c, 8.25, 1.95, 180, 0, 12), [c + 1.95, 6.3], [c - 1.95, 6.3]], 0.16, 0, 0.12, WALL); bars(k, w, [[c - 1.5, 1.2], ...arc(c, 3.5, 1.5, 180, 0, 10), [c + 1.5, 1.2]], 0.18, 0, 0.14, RED); }
  // low south-west tower
  walls(k, LOW, [], { y0: -0.6, y1: 13, color: WALL, face, on: { W: (f, l) => { f.open({ s0: l / 2 - 0.4, s1: l / 2 + 0.4, y0: 10.2, y1: 12, arch: true, depth: 0.3 }); f.open({ s0: l / 2 - 0.5, s1: l / 2 + 0.5, y0: 2.6, y1: 5, arch: true, depth: 0.3 }); }, S: (f, l) => { f.open({ s0: l / 2 - 0.4, s1: l / 2 + 0.4, y0: 10.2, y1: 12, arch: true, depth: 0.3 }); } } });
  band(k, LOW, 9.2, 9.45, 0.2, RED); band(k, LOW, 13, 13.4, 0.4, RED);
  { const u = -26.2, v = 8.25; facets(k, u, v, [[13.4, 2.95], [14.2, 2.95], [14.25, 3.2], [14.45, 3.2], [15.3, 2.8], [16.1, 2.1], [16.7, 1.1], [16.9, 0.15]], far ? 6 : 8, DOME); cross(k, u, v, 16.8, 2, DOME, false); }
  bellTower(k);
  steps(k);
}
/** Landing and steps before the door of the bell tower. */
function steps(k: HallKit, s?: Solids): void {
  const b: Box = [-28.6, -23.8, -15.2, -12.3];
  if (s) s.box(...b, -0.5, 2.2); else k.box('stone', b[0], b[1], -0.5, 2.2, b[2], b[3], WALL, 'b');
  flight(k, [[-27.5, -17.9], [-24.9, -17.9]], [[-27.5, -15.2], [-24.9, -15.2]], 0.55, 2.2, 9, STEP, s);
  for (const [u0, u1] of [[-27.9, -27.5], [-24.9, -24.5]]) { if (s) s.box(u0, u1, -18.1, -15.2, -0.3, 1.9); else if (k.detail < 2) { k.box('stone', u0, u1, -0.3, 1.5, -18.1, -16.7, WALL, 'b'); k.box('stone', u0, u1, -0.3, 2.3, -16.7, -15.2, WALL, 'b'); } }
  for (const [a, c] of [[b[0], -27.5], [-24.9, b[1]]]) if (s) s.box(a, c, -15.3, -15, 2.2, 3.2); else if (k.detail < 2) k.box('stone', a, c, 2.2, 3.1, -15.3, -15, WALL, 'b');
}

const at = (u: number, h: number, v: number): V3 => { const [x, z] = F.xz(u, v); return [x, BASE + h, z]; };
function build(ctx: LandmarkCtx) {
  const k0 = new HallKit(F, 0), s = new Solids(ctx, k0), walk = new HallKit(F, 0);
  for (const [b, y] of [[NAVE, 10.7], [AISLE, 5.6], [SOUTH, 6.2], [ARM, 11], [LINK, 6.6], [HALL, 11.2], [HN, 10.2], [HS, 10], [HW, 10.1], [BELL, 18], [LOW, 13.2], [[1.5 - 3.6, 5.1, -17.2, -13.6], 6.8], [[5.6, 10.3, -4, 4], 6.2], [[-28, -27.5, -5.2, 5.6], 13]] as [Box, number][]) s.box(...b, -0.6, y);
  steps(k0, s); roofSolids({ prism: () => undefined } as unknown as Solids, walk, WINGS, envelope(WINGS), 0); s.walk(walk, 'st marks roofs');
  const [x, , z] = at(-26.2, 0, -13); ctx.addLamp(x, BASE + 5, z, { intensity: 0.7 });
  return buildLevels('st-marks', F, 32, hallMaterials(ctx), church, 75, 210);
}

const stMarks: Landmark = {
  id: 'st-marks',
  name: "St Mark's Episcopal Church",
  replaces: ['w233937592'],
  views: [
    { name: 'Bell tower from Bancroft Way', pos: at(-15, 2.4, -35), target: at(-19, 9.5, -8) },
    { name: 'West gable from Ellsworth Street', pos: at(-58, 2, -4), target: at(-27, 9, 0) },
    { name: 'Roofs from the north-west', pos: at(-58, 34, -46), target: at(-6, 5, 0) },
  ],
  build,
};
export default stMarks;
