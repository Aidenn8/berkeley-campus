/**
 * Giauque Hall (1954), the low temperature laboratory under Chemistry Plaza: its roof is the western part of the plaza, with a low
 * walled light well among planters and benches and, on that, the cupola of the Old Chemistry Building of the 1890s. Only its
 * southern front stands free: brick, with stairs that turn once on their way down from the plaza.
 *
 * Evidence
 * - Plan and heights: OSM w24025036, the cupola w1248812994; lidar 2021 over 100.74 m: plaza 5.9, walls of the light well 7.9,
 *   parapets 7.0, landing of the stairs 3.8, their foot 1.2; plants 8.2 to 9.8 (here in eight planters); the cupola's eaves 10.7.
 * - Cupola, planters, benches and paving: two Openverse photos of the plaza; north end: campus map's photo of Hildebrand Hall;
 *   brick front and its door: campus map's photo of Giauque Hall. The cupola is measured off the first, its eaves 3 m wide.
 * Approximate: the glass roof inside the light well; the front west of the door, which trees hide; the cupola's smallest carving.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hash, lettering, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { edges, roofDeck } from '../north/flat';
import { flight, parapet, rect } from '../north/parts';
import { patterned } from '../north/pattern';

const BASE = 100.74, F = new Frame(153.5953, -62.5935, (-16.661 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
const P = 5.93, RIM = 7.87, WALL = 7, BRICK = 0x8f5c48, TAN = 0xc9b79d, CREAM = 0xd0b48e, BAND = 0x8a4636, COPING = 0x9b958a, STEP = 0x9d978c, POT = 0xb3836a, WOOD = 0x9c9080, BODY = 0xdcc0a0, TRIM = 0xe3d7b4, SLATE = 0x4a5057;
/** Light well, with the cupola in its northern half. */
const WELL: UV[] = [[-3.2, 7.4], [3.7, 7.4], [3.7, -17.6], [-3.2, -17.6]], CU = 0.35, CV = -11;
/** Brick courses, slates on the dome, the pattern of the terrace. */
const PATTERN = /* glsl */ `
  float ny = normalize(vLmNormal).y;
  if (ny > 0.97 && py < 6.2) {
    vec2 q = pl - vec2(0.25, -5.1), a = abs(q), g = abs(fract(vec2(pl.x + 10.8, pl.y - 1.2) / 4.4) - 0.5) * 4.4, f = abs(fract(pl / 1.1) - 0.5) * 1.1;
    float fine = 1.0 - smoothstep(0.04, 0.2, px), red = max(step(max(a.x - 5.4, a.y - 14.3), 0.0), step(2.02, max(g.x, g.y)));
    vec2 b = pl / vec2(0.21, 0.105), id = vec2(floor(b.x + 0.5 * mod(floor(b.y), 2.0)), floor(b.y));
    float tone = 0.9 + 0.2 * wHash12(id), mort = max(step(0.93, fract(b.x + 0.5 * mod(floor(b.y), 2.0))), step(0.86, fract(b.y)));
    vec3 clay = vec3(0.30, 0.115, 0.075) * mix(1.0, tone * (1.0 - 0.3 * mort), 1.0 - smoothstep(0.02, 0.1, px));
    diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 + 0.16 * fine * step(0.515, max(f.x, f.y))), clay, red);
  } else if (diffuseColor.r > diffuseColor.b * 2.0) {
    vec2 b = vec2(ps / 0.21, py / 0.07); float r = floor(b.y), x = b.x + 0.5 * mod(r, 2.0), fine = 1.0 - smoothstep(0.015, 0.08, px);
    diffuseColor.rgb *= mix(0.97, (0.88 + 0.24 * wHash12(vec2(floor(x), r))) * (1.0 + 0.25 * max(step(0.94, fract(x)), step(0.84, fract(b.y)))), fine);
  } else {
    float r = floor(py / 0.125), x = ps / 0.2 + 0.5 * mod(r, 2.0), fine = 1.0 - smoothstep(0.02, 0.1, px);
    diffuseColor.rgb *= mix(1.0, (0.7 + 0.6 * wHash12(vec2(floor(x), r))) * (1.0 - 0.45 * max(step(fract(py / 0.125), 0.12), step(fract(x), 0.07))), fine);
  }
`;

function cupola(k: HallKit): void {
  const S = (h: number): UV[] => [[CU - h, CV + h], [CU + h, CV + h], [CU + h, CV - h], [CU - h, CV - h]], y0 = 8.48, y1 = 9.08, y2 = 10.5, y3 = 10.76, B = 1.34;
  const cube = (h: number, a: number, b: number, color: number, skip = 'b') => k.box('stone', CU - h, CU + h, a, b, CV - h, CV + h, color, skip);
  // frame it was set up on, with slanting legs
  cube(1.42, y0, y1, 0x3a444a, ''); cube(1.5, y1 - 0.06, y1 + 0.02, TRIM);
  for (const a of [-1, 1]) for (const b of [-1, 1]) { const V = (x: number, z: number, y: number): V3 => [CU + a * x, y, CV + b * z], leg = (p: V3, q: V3, r: V3, s: V3) => { k.quad('stone', p, q, r, s, 0x2e3438); k.quad('stone', s, r, q, p, 0x2e3438); }; leg(V(1.85, 1.3, 7.6), V(1.6, 1.3, 7.6), V(1.15, 1.3, y0), V(1.42, 1.3, y0)); leg(V(1.3, 1.85, 7.6), V(1.3, 1.6, 7.6), V(1.3, 1.15, y0), V(1.3, 1.42, y0)); }
  cube(B, y1, y2, BODY, 'bt');
  for (const e of edges(S(B))) {
    const L = 2 * B;
    if (k.detail < 2) for (let i = 0; i < 3; i++) {
      // pointed arches: glass in blue frames at the sides, louvres in the middle
      const c = L * (0.2 + 0.3 * i), arch = (h: number, o: number, lift: number): V3[] => { const w = 0.2 + h, q = (s: number, y: number): V3 => [e.w.p0[0] + e.w.dir[0] * s - e.w.dir[1] * o, y, e.w.p0[1] + e.w.dir[1] * s + e.w.dir[0] * o]; return [q(c - w, y1 + 0.1 - h), q(c + w, y1 + 0.1 - h), q(c + w, y1 + 0.78), q(c + w * 0.75, y1 + 1.02 + h * 0.5), q(c, y1 + 1.24 + lift), q(c - w * 0.75, y1 + 1.02 + h * 0.5), q(c - w, y1 + 0.78)]; };
      k.poly('stone', arch(0.07, 0.015, 0.09), i === 1 ? TRIM : 0x3d4f66); k.poly('stone', arch(0, 0.025, 0), i === 1 ? 0x8a735f : 0x5b5c58, 0.9);
      if (k.detail === 0) { if (i === 1) for (let j = 0; j < 6; j++) k.wbox('stone', e.w, c - 0.19, c + 0.19, y1 + 0.16 + j * 0.15, y1 + 0.23 + j * 0.15, 0.02, 0.07, BODY, 'k'); else k.wbox('stone', e.w, c - 0.2, c + 0.2, y1 + 0.68, y1 + 0.73, 0.02, 0.05, 0x3d4f66, 'k'); }
    }
    if (k.detail < 2) for (const s of [0.06, L * 0.35, L * 0.65, L - 0.06]) { const x = e.w.p0[0] + e.w.dir[0] * s - e.w.dir[1] * 0.07, z = e.w.p0[1] + e.w.dir[1] * s + e.w.dir[0] * 0.07; k.column('stone', x, z, y1 + 0.1, y2 - 0.22, 0.055, 0.05, TRIM, k.detail ? 5 : 8); k.box('stone', x - 0.09, x + 0.09, y2 - 0.22, y2, z - 0.09, z + 0.09, TRIM, 'b'); k.box('stone', x - 0.08, x + 0.08, y1, y1 + 0.1, z - 0.08, z + 0.08, TRIM, 'b'); }
  }
  cube(1.42, y2, y2 + 0.1, TRIM, ''); cube(1.53, y2 + 0.1, y3, BAND, '');
  // bell-shaped roof of slates on a square plan
  const pf: [number, number][] = [[1.38, y3], [1.36, 10.95], [1.3, 11.12], [1.17, 11.34], [1, 11.54], [0.82, 11.72], [0.63, 11.9], [0.47, 12.06], [0.34, 12.24], [0.24, 12.42], [0.17, 12.6]], q = k.detail === 2 ? pf.filter((_, i) => i % 2 === 0) : pf;
  for (let i = 0; i + 1 < q.length; i++) { const a = S(q[i][0]), b = S(q[i + 1][0]); for (let j = 0; j < 4; j++) { const m = (j + 1) % 4; k.quad('stucco', [a[j][0], q[i][1], a[j][1]], [a[m][0], q[i][1], a[m][1]], [b[m][0], q[i + 1][1], b[m][1]], [b[j][0], q[i + 1][1], b[j][1]], SLATE); } }
  cube(0.24, 12.6, 12.82, BAND, ''); k.column('stone', CU, CV, 12.82, 13.3, 0.15, 0.08, TRIM, 8); cube(0.11, 13.3, 13.4, BAND, ''); k.column('stone', CU, CV, 13.4, 13.95, 0.05, 0.02, TRIM, 6);
  if (k.detail === 0) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const [r, y, t] of [[0.13, 13.5, 0.035], [0.2, 13.6, 0.035], [0.16, 13.7, 0.03]]) k.box('stone', CU + a * r - t, CU + a * r + t, y - t, y + t, CV + b * r - t, CV + b * r + t, TRIM, '');
}

const PLANTERS: [number, number, number][] = [[-4.9, -13.6, 9.6], [-5, -7, 8.8], [-4.9, -2.4, 8.5], [-4.9, 2.6, 8.5], [5.2, -14, 9.1], [5.3, -8, 8.9], [5.2, -2.8, 8.9], [5.1, 2.9, 8.8]];
/** Walls of the stairs: two points with their bottoms and tops. */
const STAIRWALLS: { a: UV; b: UV; y: [number, number] }[] = [
  { a: [-0.2, 14.2], b: [8.2, 14.2], y: [WALL, WALL] }, { a: [1.2, 14.2], b: [1.2, 20.2], y: [WALL, WALL] },
  { a: [2.2, 17.2], b: [8, 17.2], y: [4.75, WALL] }, { a: [8, 17.2], b: [10.8, 17.2], y: [WALL, WALL] }, { a: [10.8, 17.2], b: [10.8, 18.4], y: [WALL, WALL] },
];
const UP: [UV, UV, UV, UV] = [[2.9, 14.4], [2.9, 17], [8, 14.4], [8, 17]], DOWN: [UV, UV, UV, UV] = [[8.8, 20], [8.8, 17.4], [4, 20], [4, 17.4]], LAND = 3.8, FOOT = 1.2, OUT: [UV, UV, UV, UV] = [[8.7, 21.2], [10.9, 21.2], [8.7, 20.2], [10.9, 20.2]];

function terrace(k: HallKit): void {
  const R: UV[] = [[-10.7, 20.2], [1.2, 20.2], [1.2, 14.4], [10.8, 14.4], [10.8, -18.7], [-10.7, -18.7]];
  k.hpoly('stucco', R, [], P, TAN); k.hpoly('stucco', rect(8, 10.8, 14.4, 17.2), [], P, TAN);
  for (const e of edges(R)) if (e.i > 2) k.wall(e.w, e.len, -2, P, [], { color: COPING, depth: 0.1 });
  // light well: cream walls with a band of red tiles
  for (const e of edges(WELL)) {
    k.wbox('stone', e.w, 0, e.len, P - 0.2, RIM, -0.32, 0, CREAM, 'bt'); k.panel('stone', e.w, 0, e.len, RIM - 0.42, RIM - 0.28, 0.012, BAND);
    if (k.detail < 2) { k.panel('stone', e.w, 0, e.len, P, P + 0.12, 0.012, 0x4e4238); for (let s = 2.2; s < e.len - 1; s += 4.15) k.wbox('stone', e.w, s - 0.16, s + 0.16, RIM - 0.72, RIM - 0.55, 0, 0.12, 0x5d554a, 'k'); }
    if (e.i % 2 === 0) for (const s of [0.7, e.len - 1.7]) k.panel('stone', e.w, s, s + 1, P, RIM - 0.45, 0.02, BAND);
  }
  roofDeck(k, WELL, RIM - 0.22, RIM, 0x8b9088, CREAM, 0.32);
  k.hpoly('stone', rect(-2, 2.5, -16.4, 6.2), [], RIM - 0.1, 0x6f7a76); if (k.detail === 0) for (let v = -15.2; v < 6; v += 1.2) if (Math.abs(v - CV) > 1.7) k.box('stone', -2, 2.5, RIM - 0.1, RIM, v - 0.04, v + 0.04, 0xa7aaa4, 'b');
  // planters with loose shrubs, benches between them, round pots at the ends
  for (const [i, [u, v, h]] of PLANTERS.entries()) {
    k.box('stone', u - 0.78, u + 0.78, P, P + 0.85, v - 0.78, v + 0.78, POT, 'bt'); k.hpoly('stone', rect(u - 0.78, u + 0.78, v - 0.78, v + 0.78), [], P + 0.84, 0x4d4234);
    const H = h - P - 0.85, leaf = (n: number) => [0x7c8c45, 0x6f8140, 0x8e9a56][n % 3];
    if (k.detail) k.bush(u, v, P + 0.85 + H * 0.62, 0.95, leaf(i), 0.75);
    else for (let m = 0; m < 4; m++) {
      // bare stems that lean outwards, each with loose foliage at its head
      const a = m * 1.57 + i, r = 0.4 + 0.4 * hash(i, m), y = P + 0.85 + H * (0.58 + 0.3 * hash(i, m, 2)), x = u + r * Math.cos(a), z = v + r * Math.sin(a), d = 0.03;
      k.quad('stone', [u - d, P + 0.8, v], [u + d, P + 0.8, v], [x + d, y, z], [x - d, y, z], 0x5d4f3f); k.quad('stone', [u + d, P + 0.8, v], [u - d, P + 0.8, v], [x - d, y, z], [x + d, y, z], 0x5d4f3f);
      k.bush(x, z, y, 0.3 + 0.12 * hash(i, m, 3), leaf(i + m), 0.8, 1);
      for (let j = 0; j < 14; j++) { const b = hash(i * 7 + m, j) * 6.28, q = 0.25 + 0.3 * hash(m, j, i); k.sprig([x + q * Math.cos(b), y - 0.3 + 0.75 * hash(j, m, i + 2), z + q * Math.sin(b)], [Math.cos(b), 0.5, Math.sin(b)], 0.27, leaf(j), i * 90 + m * 14 + j); }
    }
  }
  if (k.detail === 0) for (const u of [-4.5, 4.95]) for (const v of [-11, -4.7, 0.1, 5.6]) {
    const n = u > 0 ? 1 : -1; for (const d of [0, 0.14, 0.28, 0.42]) k.box('stone', u + n * d - 0.05, u + n * d + 0.05, P + 0.42, P + 0.46, v - 0.75, v + 0.75, WOOD, 'b');
    for (let s = -0.7; s <= 0.71; s += 0.2) k.box('stone', u - n * 0.1 - 0.02, u - n * 0.1 + 0.02, P + 0.46, P + 0.88, v + s - 0.035, v + s + 0.035, WOOD, 'b'); k.box('stone', u - n * 0.1 - 0.03, u - n * 0.1 + 0.03, P + 0.86, P + 0.95, v - 0.78, v + 0.78, WOOD, '');
    for (const s of [-0.72, 0.72]) { k.box('stone', u - 0.12, u + 0.5 * n + 0.04, P + 0.62, P + 0.67, v + s - 0.04, v + s + 0.04, WOOD, ''); for (const d of [-0.1, 0.42]) k.box('stone', u + n * d - 0.035, u + n * d + 0.035, P, P + 0.62, v + s - 0.035, v + s + 0.035, WOOD, 'bt'); }
  }
  if (k.detail < 2) for (const [u, v] of [[-2.4, -18.6], [-1.1, -18.9], [4.9, 8.2], [3.2, 8.7], [5.3, 6.6]]) { k.lathe('stone', u, P, v, [[0.3, 0], [0.45, 0.15], [0.52, 0.45], [0.58, 0.5], [0.5, 0.52]], BAND, k.detail ? 7 : 12); if (k.detail) k.bush(u, v, P + 1, 0.4, 0x7d7a3c, 1.3); else for (let j = 0; j < 26; j++) { const a = hash(u, j) * 6.28, y = hash(v, j, 2), r = 0.12 + 0.42 * Math.sqrt(y) * hash(j, u, 3); k.sprig([u + r * Math.cos(a), P + 0.6 + 1.3 * y, v + r * Math.sin(a)], [Math.cos(a), 0.4, Math.sin(a)], 0.3, [0x75803a, 0x9a6a35][j % 3 ? 0 : 1], j + Math.round(u * 9)); } }
  for (let v = -17.4; v < 16; v += k.detail === 2 ? 4 : 2) k.bush(-9.9, v, P + 0.55, k.detail === 2 ? 1 : 0.78 + 0.15 * hash(v, 1), 0x54693a, 0.75, Math.max(1, k.detail));
  // parapets of the western part
  k.wbox('stucco', { p0: [-10.7, 20.2], dir: [1, 0] }, 0, 11.9, -3, WALL - 0.1, -0.3, 0, BRICK, 'bt'); k.wbox('stone', { p0: [-10.7, 20.2], dir: [1, 0] }, 0, 11.9, WALL - 0.1, WALL, -0.34, 0.05, COPING, '');
}

/** Southern front with the stairs. */
function front(k: HallKit): void {
  for (const { a, b, y } of STAIRWALLS) { const d = Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]) ? [0, 0.14] : [0.14, 0]; for (const m of [0, 1]) { const p: V3[] = [a, b].map((q, i): V3 => [q[0] + (m ? d[0] : -d[0]), y[i], q[1] + (m ? d[1] : -d[1])]), lo = p.map(([u, , v]): V3 => [u, 0, v]); k.quad('stucco', lo[0], lo[1], p[1], p[0], BRICK); k.quad('stucco', lo[1], lo[0], p[0], p[1], BRICK); } }
  for (const { a, b, y } of STAIRWALLS) parapet(k, [a, b], [y[0] - 0.02, y[1] - 0.02], [y[0] + 0.08, y[1] + 0.08], 0.38, COPING);
  const S: WallRef = { p0: [1.2, 20.2], dir: [1, 0] }, top: [number, number][] = [[0, 4.75], [3, 4.75], [7.4, 2.3]];
  // front wall: level over the door, then down with the stairs
  k.wall(S, 3, -3, 4.75, [{ s0: 0.45, s1: 1.55, y0: 0.35, y1: 2.75, depth: 0.9, fill: 'door', doorColor: 0x4a3027 }], { color: BRICK, depth: 0.9, mat: 'stucco' });
  for (const o of [0, -0.3]) for (let i = 1; i < 2; i++) { const [s0, h0] = top[i], [s1, h1] = top[i + 1], q = (s: number, y: number): V3 => [1.2 + s, y, 20.2 + o], f: [V3, V3, V3, V3] = [q(s0, -3), q(s1, -3), q(s1, h1), q(s0, h0)]; k.quad('stucco', ...(o ? ([f[1], f[0], f[3], f[2]] as [V3, V3, V3, V3]) : f), BRICK); }
  parapet(k, top.map(([s]): UV => [1.2 + s, 20.05]), top.map(([, y]) => y - 0.02), top.map(([, y]) => y + 0.08), 0.4, COPING);
  k.wbox('stone', S, 0.35, 0.45, 0.3, 2.85, 0, 0.06, COPING, 'b'); k.wbox('stone', S, 1.55, 1.65, 0.3, 2.85, 0, 0.06, COPING, 'b'); k.wbox('stone', S, 0.35, 1.65, 2.75, 2.85, 0, 0.06, COPING, '');
  if (k.detail === 0) { lettering(k, S, 2.75, 2.3, 'GIAUQUE', 0.2, 0x2b2724, 0.02, 0.16); lettering(k, S, 2.75, 2.06, 'LOW TEMPERATURE', 0.12, 0x2b2724, 0.02, 0.16); lettering(k, S, 2.75, 1.89, 'LABORATORY', 0.12, 0x2b2724, 0.02, 0.16); }
  flight(k, [UP[0], UP[1]], [UP[2], UP[3]], LAND, P, 13, STEP); flight(k, [DOWN[0], DOWN[1]], [DOWN[2], DOWN[3]], FOOT, LAND, 16, STEP);
  k.hpoly('stone', rect(1.3, 2.9, 14.4, 17.1), [], LAND, STEP); k.hpoly('stone', rect(1.3, 4, 17.1, 20), [], LAND, STEP); k.hpoly('stone', rect(8.7, 10.9, 17.4, 20.2), [], FOOT, STEP); flight(k, [OUT[0], OUT[1]], [OUT[2], OUT[3]], FOOT - 0.64, FOOT, 4, STEP);
}

const giauque: Landmark = {
  id: 'giauque-hall',
  name: 'Giauque Hall',
  replaces: ['w1248812994'], // (the plaza itself is no building in the data)
  views: [
    { name: 'Cupola of the Old Chemistry Building', pos: at3(10, 7.6, -20), target: at3(0.4, 9.6, -11) },
    { name: 'From the south', pos: at3(5, 2.4, 33), target: at3(3, 4, 19) },
  ],
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('giauque-hall', F, 26, patterned(ctx, F, 'giauque brick and slate', PATTERN), (k) => { terrace(k); front(k); cupola(k); }, 45, 130);
    const s = new Solids(ctx, new HallKit(F));
    s.box(-10.7, 10.8, -18.7, 14.2, -4, P); s.box(-10.7, 1.2, 14.2, 20.2, -4, P); s.box(8, 10.8, 14.2, 17.2, -4, P); s.prism(WELL, P, RIM - 0.2);
    for (const e of edges(WELL)) { const i: UV = [e.w.dir[1] * 0.32, -e.w.dir[0] * 0.32]; s.prism([e.a, e.b, [e.b[0] + i[0], e.b[1] + i[1]], [e.a[0] + i[0], e.a[1] + i[1]]], RIM - 0.3, RIM); }
    s.box(CU - 1.42, CU + 1.42, CV - 1.42, CV + 1.42, 8.48, 10.5); s.box(CU - 1.53, CU + 1.53, CV - 1.53, CV + 1.53, 10.5, 10.76); s.box(CU - 1.1, CU + 1.1, CV - 1.1, CV + 1.1, 10.7, 11.4); s.box(CU - 0.5, CU + 0.5, CV - 0.5, CV + 0.5, 11.4, 12.1); s.box(CU - 0.2, CU + 0.2, CV - 0.2, CV + 0.2, 12.1, 13.3);
    for (const [u, v] of PLANTERS) s.box(u - 0.78, u + 0.78, v - 0.78, v + 0.78, P, P + 0.85);
    for (const u of [-4.5, 4.95]) for (const v of [-11, -4.7, 0.1, 5.6]) s.box(u - (u > 0 ? 0.1 : 0.45), u + (u > 0 ? 0.45 : 0.1), v - 0.75, v + 0.75, P, P + 0.46);
    s.box(-10.7, 1.2, 19.9, 20.2, P, WALL); s.box(1.2, 4.2, 19.9, 20.2, -2, 4.8); s.box(4.2, 8.6, 19.9, 20.2, -2, 2.3);
    for (const { a, b, y } of STAIRWALLS) { const e = wallAB(a, b), i: UV = [e.w.dir[1] * 0.19, -e.w.dir[0] * 0.19]; s.prism([[a[0] - i[0], a[1] - i[1]], [b[0] - i[0], b[1] - i[1]], [b[0] + i[0], b[1] + i[1]], [a[0] + i[0], a[1] + i[1]]], 0, Math.min(...y)); }
    const k = new HallKit(F); flight(k, [UP[0], UP[1]], [UP[2], UP[3]], LAND, P, 13, STEP, s); flight(k, [DOWN[0], DOWN[1]], [DOWN[2], DOWN[3]], FOOT, LAND, 16, STEP, s);
    s.box(1.3, 2.9, 14.4, 17.1, -2, LAND); s.box(1.3, 4, 17.1, 20, -2, LAND); s.box(8.7, 10.9, 17.4, 20.2, -2, FOOT); flight(k, [OUT[0], OUT[1]], [OUT[2], OUT[3]], FOOT - 0.64, FOOT, 4, STEP, s);
    return lod;
  },
};
export default giauque;
