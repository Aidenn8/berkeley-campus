/**
 * Stanley Hall (ZGF, 2007), home of bioengineering and QB3: pale stone terraces stepping up from the Mining Circle to a tower
 * wrapped in copper shingles that are half brown, half green.
 *
 * Evidence
 * - Plan: OSM w24025051. Heights: lidar 2021 over 108.05 m: eaves over the west front 13.9 with their roof at 15.7, terraces
 *   20.4 and 25.1, glass hall 19.9, white walls of the tower 35.0, north block 39.1, copper 39.1, 42 and 44.1, south-east corner
 *   30.3, curved wall on Gayley Road 20.4, pergola 5.4.
 * - West front, eaves, portal and pergola: Flickr and Commons photos from the Mining Circle. Terraces and tower: photos from
 *   Evans Hall and the Campanile. South and east: photos from Gayley Road. North: photo along the brick path.
 * Approximate: the loading dock's inside, the sunken court at the foot of the south side (level here), number of windows on the
 * north side, where copper is green and where brown.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hash, lettering, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { curtain, edges, facade, plant, rail, roofDeck, sheet } from '../north/flat';
import { flight, type Band, type Face } from '../north/parts';
import { patterned } from '../north/pattern';

const BASE = 108.05, F = new Frame(149.9403, -218.4389, (-18.032 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
const WHITE = 0xc5c6c6, BASEC = 0xacadad, COPPER = 0x70837e, ZINC = 0x868b8d, STEEL = 0xa4a9ab, GRAVEL = 0xaaa59b, FRAME = 0x585b5c, REED = 0x8f744b, CONC = 0xb7b4ac, CAP = 0x6f8c86;
/** Copper shingles, some green and some still brown, in drifts. */
const SHINGLES = /* glsl */ `
  if (abs(vLmNormal.y) < 0.5) {
    float r = floor(py / 0.3), c = floor((ps + 0.34 * mod(r, 2.0) + 0.2 * wHash12(vec2(r, 5.0))) / 0.68);
    vec2 q = vec2(ps, py * 1.5) / 4.2, iq = floor(q), fq = fract(q); fq = fq * fq * (3.0 - 2.0 * fq);
    float n = mix(mix(wHash12(iq), wHash12(iq + vec2(1.0, 0.0)), fq.x), mix(wHash12(iq + vec2(0.0, 1.0)), wHash12(iq + 1.0), fq.x), fq.y);
    float fine = 1.0 - smoothstep(0.25, 0.8, px / 0.3), one = mix(0.5, wHash12(vec2(c, r)), fine);
    float g = smoothstep(0.46, 0.74, 0.5 * n + 0.64 * one);
    diffuseColor.rgb *= mix(vec3(0.86, 0.62, 0.6), vec3(0.86, 1.3, 1.26), g) * (1.0 + fine * (0.16 * wHash12(vec2(r, c)) - 0.08 - 0.2 * smoothstep(0.86, 0.97, fract(py / 0.3))));
  }
`;

// west front, its terraces, tower
const WF = -35.2, WN = -20.2, WS = 32.2, T2 = -22.7, T3 = -14.2, NF = -29.5, TW = 1.6, SF = 34.8, NB = 10.7, NE = 24.5;
/** Tops of the window rows of tower and terraces. */
const TOWER = [33.25, 28.7, 24.1, 19.5, 15, 10.4, 5.8], TIER = [18.8, 14.2, 9.6, 5];
const LOW: UV[] = [[28.6, 25.4], [34.9, 25.4], [36.3, 20.4], [37.3, 14], [36.6, 8.3], [35, 2.4], [33.3, -3], [31.4, -8.4], [29.9, -17.5], [29.3, -20.8], [24.5, -20.8]];
const ROOFS: { ring: UV[]; y: number; top: number; cap: number }[] = [
  { ring: [[T2, 8], [T3 + 0.4, 8], [T3 + 0.4, NF], [T2, NF]], y: 20.3, top: 20.85, cap: 0xdcdbd7 },
  { ring: [[-25.4, WN], [T2, WN], [T2, NF], [-25.4, NF]], y: 15.6, top: 16.1, cap: 0xdcdbd7 },
  { ring: [[T3, 8], [3, 8], [3, -16.9], [NB, -16.9], [NB, NF], [T3, NF]], y: 25.05, top: 25.45, cap: CAP },
  { ring: [[NB, -16.9], [NE, -16.9], [NE, NF], [NB, NF]], y: 38.1, top: 39.15, cap: 0xdcdbd7 },
  { ring: [[2.6, 20.4], [23.2, 20.4], [23.2, -16.9], [2.6, -16.9]], y: 38.1, top: 39.2, cap: CAP },
  { ring: [[2.3, 34.2], [23.2, 34.2], [23.2, 20.4], [2.3, 20.4]], y: 40.6, top: 42.1, cap: CAP },
  { ring: [[3.5, 20.5], [22.6, 20.5], [22.6, 6.7], [3.5, 6.7]], y: 42.1, top: 44.1, cap: CAP },
  { ring: [[22.8, 20], [27.6, 20], [27.6, -14.8], [22.8, -14.8]], y: 34.5, top: 35.05, cap: 0xdcdbd7 },
  { ring: [[22.8, 33.2], [28.6, 33.2], [28.6, 20], [22.8, 20]], y: 29.7, top: 30.3, cap: 0xdcdbd7 },
  { ring: [...LOW, [24.5, 25.4]], y: 20.35, top: 20.85, cap: 0xdcdbd7 },
];
const STACKS: [number, number][] = [[-12.4, -9.6], [-7.4, -5], [-3.2, -0.8], [1.8, 4.2]];
const J = { pitch: 1.14, dark: 0.86, w: 0.02 };
const stone = (y0: number, y1: number): Band => ({ y0, y1, color: WHITE, joints: J });
const FOOT: Band = { y0: -2, y1: 2.8, color: BASEC, joints: J };
const copper = (y0: number, y1: number): Band => ({ y0, y1, color: COPPER, mat: 'stucco' });

/** Window of two lights, often with a wooden blind down in the lower one. */
function win(f: Face, sc: number, y1: number, h = 2.75, w = 1.5): void {
  const y0 = y1 - h, d = 0.34;
  if (!f.open({ s0: sc - w / 2, s1: sc + w / 2, y0, y1, panes: h > 2.2 ? [1, 2] : [1, 1], depth: d })) return;
  if (f.k.detail < 2 && hash(sc, y1, f.w.p0[0] + f.w.p0[1]) < 0.62) f.then((q) => f.k.panel('stone', q, sc - w / 2 + 0.07, sc + w / 2 - 0.07, y0 + 0.07, y0 + h * (h > 2.2 ? 0.47 : 0.9), -d + 0.05, REED, 0.94));
}

function westFront(k: HallKit, g: (u: number, v: number) => number): void {
  const o = { frame: FRAME, blinds: 0.1, blindColor: 0xcfcabd }, sv = (v: number) => v - WN, bay = 3.175, SILL = 10.6, HEAD = 12.7;
  const W = wallAB([WF, WN], [WF, WS]), S = wallAB([WF, WS], [-12.7, WS]), N = wallAB([-25.4, WN], [WF, WN]);
  const ribbonOf = (f: Face, s0: number, n: number) => {
    for (let i = 0; i < n; i++) f.open({ s0: s0 + i * bay + 0.26, s1: s0 + (i + 1) * bay - 0.26, y0: SILL + 0.06, y1: HEAD, panes: [3, 1], depth: 0.4, lit: i % 5 === 2 ? true : undefined });
    f.then((q) => {
      const { k } = f;
      k.wbox('stone', q, -0.06, f.len + 0.06, SILL - 0.1, SILL + 0.05, 0, 0.1, ZINC, 'k');
      if (k.detail === 2) return;
      for (let i = 0; i <= n; i++) {
        const s = s0 + i * bay, [px, pz] = q.p0, [dx, dz] = q.dir, P = (a: number, y: number, t: number): V3 => [px + dx * a - dz * t, y, pz + dz * a + dx * t];
        k.wbox('stone', q, s - 0.22, s + 0.22, SILL, HEAD + 0.2, 0, 0.14, ZINC, 'bt');
        for (const d of [-0.05, 0.05]) { const t: V3[] = [P(s + d, 11.9, 0.14), P(s + d, 13.25, 2.0), P(s + d, 12.9, 0.14)]; k.poly('stone', d > 0 ? t : t.reverse(), STEEL); }
        if (k.detail === 0) k.quad('stone', P(s - 0.05, 11.9, 0.14), P(s + 0.05, 11.9, 0.14), P(s + 0.05, 13.25, 2.0), P(s - 0.05, 13.25, 2.0), STEEL, 0.8);
      }
    });
  };
  facade(k, W, [stone(-2, 13)], { ...o, ground: (s) => g(WF - 1, WN + s) }, (f) => {
    for (let i = 0; i < 12; i++) {
      const s = sv(i < 8 ? -18.16 + 3.3 * i : 18.2 + 3.3 * (i - 8));
      win(f, s, 7.8, 1.88, 1.35);
      win(f, s, 3.85, 2.7, 1.35);
      f.then((q) => { if (k.detail < 2) k.panel('stone', q, s - 0.68, s + 0.68, 3.87, 4.66, 0.012, 0xb7b5b1); });
    }
    ribbonOf(f, 0.8, 16);
    f.open({ s0: sv(9.8), s1: sv(14.9), y0: 1.12, y1: 8.1, fill: 'none', depth: 4.4 });
    f.then((q) => { if (k.detail === 0) for (const s of [sv(8.5), sv(16.2)]) k.panel('stone', q, s - 0.06, s + 0.06, 1.6, 8.1, 0.012, WHITE, 0.5); });
  });
  // portal: balcony with the name, a round column, glass behind
  const p: WallRef = { p0: [WF + 4.4, 9.8], dir: [0, 1] };
  curtain(k, p, 0, 5.1, 1.12, 8.1, 1.28, 2.3, FRAME, { lit: true });
  k.hpoly('stone', [[WF, 14.9], [WF + 4.4, 14.9], [WF + 4.4, 9.8], [WF, 9.8]], [], 8.08, 0x7a4f35, true);
  k.box('stone', WF + 2.0, WF + 4.4, 4.5, 5.75, 9.8, 14.9, 0xc9c8c4, '');
  if (k.detail < 2) { rail(k, { p0: [WF + 2, 9.8], dir: [0, 1] }, 0.05, 5.05, 5.75, 0.6, -0.1, STEEL, 3); k.column('stone', WF + 1.5, 11.2, 1.1, 8.08, 0.24, 0.24, CONC, 12); }
  if (k.detail === 0) lettering(k, { p0: [WF + 2, 9.8], dir: [0, 1] }, 2.55, 5.0, 'STANLEY HALL', 0.3, 0x5b5d5e, 0.03, 0.13);
  facade(k, S, [stone(-2, 13)], { ...o, ground: (s) => g(WF + s, WS + 1) }, (f) => { for (const s of [3, 9.5, 12.7, 15.9, 19.1]) win(f, s, 7.8, 1.88, 1.35); f.open({ s0: 2.35, s1: 3.65, y0: 0, y1: 3.85, fill: 'door', doorColor: 0x5c5f60 }); ribbonOf(f, 0.3, 7); });
  facade(k, N, [stone(-2, 13)], { ...o, ground: (s) => g(-25.4 - s, WN - 1) }, (f) => { for (const s of [4.5, 7.5]) { win(f, s, 7.8, 1.88, 1.35); win(f, s, 3.85, 2.6, 1.35); } ribbonOf(f, 0.2, 3); });
  facade(k, wallAB([-12.7, WS], [-12.7, 25]), [stone(-2, 13)], o);
  // deep eaves: a wooden ceiling below, a zinc edge, then the copper parapet
  const Q: [UV, UV, UV, UV, UV, UV][] = [
    [[-37.5, 34.3], [-12.5, 34.3], [-12.5, 31.2], [-34.4, 31.2], [-12.5, WS], [WF, WS]],
    [[-37.5, -21.9], [-37.5, 34.3], [-34.4, 31.2], [-34.4, -18.4], [WF, WS], [WF, WN]],
    [[-25.4, -21.9], [-37.5, -21.9], [-34.4, -18.4], [-25.4, -18.4], [WF, WN], [-25.4, WN]],
  ];
  for (const [a, b, c, d, e, f] of Q) {
    const V = (p: UV, y: number): V3 => [p[0], y, p[1]];
    k.upPoly('stone', [V(a, 13.8), V(b, 13.8), V(c, 14.1), V(d, 14.1)], 0x9ba09f);
    k.quad('stone', V(a, 13.4), V(b, 13.4), V(b, 13.8), V(a, 13.8), CAP);
    k.quad('stone', V(f, 12.85), V(e, 12.85), V(b, 13.4), V(a, 13.4), 0x7c4a30, 0.95);
  }
  k.poly('stone', [[-12.5, 12.85, WS], [-12.5, 14.1, 31.2], [-12.5, 13.8, 34.3], [-12.5, 13.4, 34.3]].reverse() as V3[], CAP);
  const R: UV[] = [[-34.4, 31.2], [-12.7, 31.2], [-12.7, -18.4], [-34.4, -18.4]];
  edges(R).forEach((e) => { if (e.i !== 1) facade(k, e, [copper(14, 16)], o); });
  facade(k, wallAB([-12.7, WS], [-12.7, 25]), [copper(13, 16)], o);
  roofDeck(k, R, 15.65, 16, GRAVEL, CAP, 0.3);
  // skylight beside the glass hall
  k.box('stone', -19, T3, 15.6, 16.3, 8.6, 24.8, CAP, 'bt');
  k.upPoly('stone', [[-19.2, 16.3, 8.4], [-19.2, 16.3, 25], [T3, 16.9, 25], [T3, 16.9, 8.4]], 0x9fb0b6);
}

function terraces(k: HallKit, g: (u: number, v: number) => number): void {
  const o = { frame: FRAME, blinds: 0.1, blindColor: 0xcfcabd }, gn = (s: number) => g(NB - s, NF - 1);
  // second storey back, white
  facade(k, wallAB([T2, NF], [T2, 8]), [stone(15.6, 20.85)], o, (f) => { for (let i = 0; i < 8; i++) win(f, 9.9 + 3.2 * i, TIER[0]); });
  facade(k, wallAB([T2, 8], [T3, 8]), [stone(15.6, 20.85)], o);
  // third, copper with bands of glass
  facade(k, wallAB([T3, NF], [T3, 8]), [copper(20.3, 25.45)], o, (f) => { for (let i = 0; i < 8; i++) f.open({ s0: 0.6 + i * 2.95, s1: 3.45 + i * 2.95, y0: 20.9, y1: 23.3, panes: [2, 2], depth: 0.25 }); });
  facade(k, wallAB([T3, 8], [TW, 8]), [copper(19.9, 25.45)], o, (f) => { for (let i = 0; i < 4; i++) f.open({ s0: 4.4 + i * 2.6, s1: 6.9 + i * 2.6, y0: 20.9, y1: 23.9, panes: [2, 2], depth: 0.25 }); });
  // side to the path on the north
  facade(k, { w: { p0: [NB, NF], dir: [-1, 0] }, len: NB - T3 }, [stone(-2, 20.5), copper(20.5, 25.45)], { ...o, ground: gn }, (f) => {
    for (const y of TIER) for (let i = 0; i < 7; i++) win(f, 2.4 + i * 3.35, y);
    for (let i = 0; i < 8; i++) f.open({ s0: 0.5 + i * 3.05, s1: 3.45 + i * 3.05, y0: 20.9, y1: 24.4, panes: [2, 2], depth: 0.25 });
  });
  facade(k, { w: { p0: [T3, NF], dir: [-1, 0] }, len: T3 - T2 }, [stone(-2, 20.85)], { ...o, ground: (s) => g(T3 - s, NF - 1) }, (f) => { for (const y of TIER) for (const s of [2.2, 5.6]) win(f, s, y); });
  facade(k, { w: { p0: [T2, NF], dir: [-1, 0] }, len: 2.7 }, [stone(-2, 16.1)], o);
  // beside the west front: loading dock
  facade(k, wallAB([-25.4, NF], [-25.4, WN]), [stone(-2, 16.1)], { ...o, ground: (s) => g(-26.4, NF + s) }, (f) => {
    f.open({ s0: 0.7, s1: 6.6, y0: 0, y1: 4.9, fill: 'none', depth: 5 });
    for (const y of [7.8, 11.6]) win(f, 8, y, 2.2, 1.2);
  });
  const d = g(-26.4, -26); k.quad('stone', [-20.4, d - 0.2, -28.8], [-20.4, d - 0.2, -22.9], [-20.4, 4.9, -22.9], [-20.4, 4.9, -28.8], 0x6d655c, 0.7); k.upPoly('stone', [[-25.5, d + 0.03, -28.8], [-20.4, d + 0.03, -28.8], [-20.4, d + 0.03, -22.9], [-25.5, d + 0.03, -22.9]], 0x8f8b84, 0.8);
  // glass hall between the terraces and the tower
  curtain(k, { p0: [T3, 8], dir: [0, 1] }, 0, 17, 16.6, 19.9, 1.9, 1.65, ZINC, { lit: true });
  curtain(k, { p0: [T3, 25], dir: [1, 0] }, 0, -3 - T3, Math.min(g(-12, 26), g(-4, 26)) - 1, 19.9, 1.6, 2.2, ZINC, { lit: true });
  roofDeck(k, [[T3, 25], [TW, 25], [TW, 8], [T3, 8]], 19.85, 20.1, GRAVEL, ZINC, 0.3);
  rail(k, { p0: [T3, 25], dir: [1, 0] }, 0.1, 11, 20.1, 0.9, -0.2, STEEL);
  const [a, b] = [g(-12.7, WS + 0.4), g(-3, SF)]; rail(k, { p0: [-12.7, WS + 0.6], dir: [1, 0] }, 0, 9.6, Math.max(a, b) - 0.1, 1.1, 0, 0x4c5052, 5);
}

function tower(k: HallKit, g: (u: number, v: number) => number): void {
  const o = { frame: FRAME, blinds: 0.1, blindColor: 0xcfcabd };
  // west: white screen of offices in front of the copper
  facade(k, wallAB([TW, -14.8], [TW, 16.9]), [stone(19.7, 35.05)], o, (f) => { for (const y of TOWER.slice(0, 3)) for (let i = 0; i < 10; i++) if (y > 28 || i > 6) win(f, 1.75 + 3.06 * i, y); });
  k.wbox('stone', wallAB([TW, -14.8], [TW, 16.9]).w, 0, 31.7, 34.9, 35.05, -1, 0, 0xdcdbd7, 'bk');
  facade(k, wallAB([TW, 16.9], [2.7, 16.9]), [stone(19.7, 35.05)], o); facade(k, wallAB([2.7, -14.8], [TW, -14.8]), [stone(25, 35.05)], o);
  facade(k, wallAB([2.6, -16.9], [2.6, 16.9]), [copper(34.9, 39.2)], o); facade(k, wallAB([2.6, -16.9], [2.6, -14.7]), [copper(25, 34.9)], o);
  facade(k, wallAB([2.6, 16.8], [2.6, 24.4]), [copper(19.7, 39.2)], o, (f) => { for (const y of TOWER.slice(1, 4)) f.open({ s0: 4.9, s1: 6.1, y0: y - 2.75, y1: y, panes: [1, 2], depth: 0.3 }); });
  // south-west corner: white, with a terrace room under a wide awning
  const CW = wallAB([-3, 24.3], [-3, SF]), CS = wallAB([-3, SF], [15.8, SF]), gs = (s: number) => g(-3 + s, SF + 1);
  facade(k, CW, [FOOT, stone(2.8, 35.05)], { ...o, ground: (s) => Math.max(g(-4, 24.3 + s), 0) }, (f) => { for (const y of TOWER) for (const s of [2.1, 4.95, 7.8]) win(f, s, y); });
  facade(k, wallAB([2.6, 24.3], [-3, 24.3]), [stone(19.7, 35.05)], o);
  facade(k, CS, [FOOT, stone(2.8, 35.05)], { ...o, ground: gs }, (f) => { for (const y of TOWER) { win(f, 3.8, y); win(f, 7.0, y); win(f, 16.2, y + 0.45, 3.2, 1.7); } });
  facade(k, { w: { p0: [-0.6, SF], dir: [1, 0] }, len: 16.4 }, [stone(35.05, 37.4)], o);
  k.box('stone', -0.6, 15.8, 35, 37.42, 34.2, SF - 0.01, 0xdcdbd7, 'bk'); k.upPoly('stone', [[-3, 35.05, 24.3], [2.4, 35.05, 24.3], [2.4, 35.05, SF], [-3, 35.05, SF]], GRAVEL);
  facade(k, wallAB([15.8, SF], [15.8, 34.2]), [stone(-2, 37.4)], o);
  curtain(k, { p0: [-0.6, 24.6], dir: [0, 1] }, 0, 9.6, 35.05, 38.2, 1.6, 1.6, FRAME, { lit: true });
  curtain(k, { p0: [2.4, 24.6], dir: [-1, 0] }, 0, 3, 35.05, 38.2, 1.5, 1.6, FRAME, {});
  k.quad('stone', [2.3, 38.11, 23.6], [2.3, 38.11, 35.7], [-5.1, 38.61, 35.7], [-5.1, 38.61, 23.6], 0x7c4a30, 0.95);
  sheet(k, [[-5.1, 38.85, 23.6], [-5.1, 38.85, 35.7], [2.3, 38.35, 35.7], [2.3, 38.35, 23.6]], 0x8b9092, 0.22, 0.62);
  if (k.detail < 2) {
    k.quad('stone', [-5.1, 38.63, 23.6], [-5.1, 38.63, 35.7], [-5.1, 38.85, 35.7], [-5.1, 38.85, 23.6], 0x6b7072); k.quad('stone', [-5.1, 38.63, 35.7], [2.3, 38.13, 35.7], [2.3, 38.35, 35.7], [-5.1, 38.85, 35.7], 0x6b7072);
    for (const v of [25.4, 28.5, 31.6, 34.4]) { const t: V3[] = [[-0.6, 37.1, v], [-0.6, 38.1, v], [-4.4, 38.6, v]]; k.poly('stone', t, STEEL); k.poly('stone', [...t].reverse(), STEEL); }
    rail(k, CW.w, 0.1, CW.len - 0.1, 35.05, 1.0, -0.15, STEEL);
  }
  // south: copper, and a stair in a strip of glass
  facade(k, { w: { p0: [15.8, 34.2], dir: [1, 0] }, len: 7.4 }, [copper(-2, 42.1)], o);
  facade(k, { w: { p0: [2.3, 34.2], dir: [1, 0] }, len: 13.5 }, [copper(35, 42.1)], o);
  const G = Math.min(g(19, 36), g(23, 36)) + 0.3;
  curtain(k, { p0: [19.3, 35.2], dir: [1, 0] }, 0, 3.3, G, 38.4, 1.65, 2.3, 0x8f9a9a, { lit: true, t: 0.12 });
  curtain(k, { p0: [19.3, 34.2], dir: [0, 1] }, 0, 1, G, 38.4, 1, 2.3, 0x8f9a9a, { t: 0.12 }); curtain(k, { p0: [22.6, 35.2], dir: [0, -1] }, 0, 1, G, 38.4, 1, 2.3, 0x8f9a9a, { t: 0.12 });
  k.box('stone', 19.2, 22.7, 38.4, 38.55, 34.2, 35.3, STEEL, ''); k.box('stone', 19.1, 22.8, G - 2.5, G, 34.2, 35.4, CONC, 'b');
  // east: white block with corner windows, long white wall, copper over them
  facade(k, wallAB([22.8, 33.2], [28.6, 33.2]), [stone(0, 30.3)], { ...o, ground: (s) => g(22.8 + s, 34) });
  facade(k, wallAB([28.6, 33.2], [28.6, 20]), [stone(0, 30.3)], { ...o, ground: (s) => g(29.6, 33.2 - s) }, (f) => { for (const y of TOWER.slice(1, 5)) win(f, 11.3, y, 2.75, 1.3); });
  for (const y of TOWER.slice(1, 5)) { // dark bays round the corner
    const w: WallRef = { p0: [26.9, 33.55], dir: [1, 0] }, e: WallRef = { p0: [28.95, 33.55], dir: [0, -1] };
    for (const [q, l] of [[w, 2.05], [e, 2.6]] as [WallRef, number][]) curtain(k, q, 0, l, y - 3.0, y + 0.25, 1.3, 1.65, 0x4a4e50, { t: 0.2 });
    if (k.detail < 2) { k.box('stone', 26.9, 28.95, y + 0.25, y + 0.33, 30.95, 33.55, 0x4a4e50, 'b'); k.box('stone', 26.9, 28.95, y - 3.1, y - 3.0, 30.95, 33.55, 0x4a4e50, ''); for (const [q, l] of [[{ p0: [26.9, 33.2], dir: [0, 1] }, 0.35], [{ p0: [28.95, 30.95], dir: [-1, 0] }, 0.35]] as [WallRef, number][]) k.panel('stone', q, 0, l, y - 3, y + 0.25, 0, 0x4a4e50); }
  }
  facade(k, wallAB([27.6, 20], [27.6, -14.8]), [stone(20.3, 35.05)], o, (f) => { for (const y of TOWER.slice(0, 3)) for (let i = 0; i < 10; i++) win(f, 3.6 + 3.06 * i, y); });
  facade(k, wallAB([28.6, 20], [27.6, 20]), [stone(20.3, 30.3)], o); facade(k, { w: { p0: [22.8, 20], dir: [1, 0] }, len: 4.8 }, [stone(29.7, 35.05)], o); facade(k, wallAB([27.6, -14.8], [23.2, -14.8]), [stone(20.3, 35.05)], o);
  facade(k, wallAB([23.2, 20.4], [23.2, -16.9]), [copper(34.4, 39.2)], o); facade(k, wallAB([23.2, 34.2], [23.2, 20.4]), [copper(29.6, 42.1)], o); facade(k, wallAB([23.2, 34.2], [23.2, 33.2]), [copper(-2, 29.6)], o);
  facade(k, wallAB([23.2, -14.7], [23.2, -16.9]), [copper(20.3, 34.4)], o);
  // north block: white and almost blank, with a second strip of glass
  facade(k, wallAB([NB, NF], [NB, -16.9]), [stone(25, 39.15)], o);
  facade(k, wallAB([NE, NF], [NB, NF]), [stone(0, 39.15)], { ...o, ground: (s) => g(NE - s, NF - 1) }, (f) => { for (const y of [37.8, ...TOWER]) win(f, 11.9, y, 2.75, 1.2); });
  facade(k, wallAB([NE, -16.9], [NE, NF]), [stone(0, 39.15)], o);
  const H = g(18, NF - 1) + 0.3;
  curtain(k, { p0: [20.6, NF - 0.95], dir: [-1, 0] }, 0, 3.2, H, 33.6, 1.6, 2.3, 0x8f9a9a, { lit: true, t: 0.12 });
  for (const [u, d] of [[17.4, 1], [20.6, -1]]) curtain(k, d > 0 ? { p0: [u, NF - 0.95], dir: [0, 1] } : { p0: [u, NF], dir: [0, -1] }, 0, 0.95, H, 33.6, 1, 2.3, 0x8f9a9a, { t: 0.12 });
  k.box('stone', 17.3, 20.7, 33.6, 33.75, NF - 1.05, NF, STEEL, ''); k.box('stone', 17.3, 20.7, H - 2, H, NF - 1.05, NF, CONC, 'b');
  facade(k, wallAB([23.2, -16.9], [2.6, -16.9]), [copper(25, 39.2)], o);
  // curved wall along Gayley Road
  for (let i = 0; i < LOW.length - 1; i++) {
    const e = wallAB(LOW[i], LOW[i + 1]), n = i === 0 ? 0 : i === 1 ? 1 : Math.round(e.len / 3.15), gl = (s: number) => g(LOW[i][0] + e.w.dir[0] * s - e.w.dir[1] * 1, LOW[i][1] + e.w.dir[1] * s + e.w.dir[0] * 1);
    facade(k, e, [stone(4, 20.85)], { ...o, ground: gl }, (f) => { for (let j = 0; j < n; j++) for (const y of [18.4, 13.8]) win(f, ((j + 0.5) * e.len) / n, y); });
  }
  // rooftop: penthouse, stacks
  edges(ROOFS[6].ring).forEach((e) => facade(k, e, [copper(38, 44.1)], o)); edges(ROOFS[5].ring).forEach((e) => { if (e.i === 3) facade(k, e, [copper(35, 42.1)], o); if (e.i === 2) facade(k, e, [copper(38, 42.1)], o); });
  for (const [a, b] of STACKS) { for (const e of edges([[8.6, b], [17.4, b], [17.4, a], [8.6, a]])) facade(k, e, [copper(38, 42)], o); k.upPoly('stone', [[8.6, 42, a], [17.4, 42, a], [17.4, 42, b], [8.6, 42, b]], 0x8d9997); if (k.detail === 0) for (const u of [10.2, 13, 15.8]) k.column('stone', u, (a + b) / 2, 42, 42.6, 0.75, 0.75, 0xbfc2c1, 10); }
  for (const [a, b, c, d] of [[5, 21, 26, 28], [5, 21, 29.4, 32.8]]) plant(k, a, b, c, d, 40.6, 41.9, 0xa9aba8, 0.4);
}

/** Terrace before the west front: steps, concrete walls, the steel pergola with its glass room. */
const PERG: UV[] = [[-45.6, -12], [-38.6, 5.4], [WF, 5.4], [WF, -12]], STEP: [UV, UV] = [[-41.6, 6], [-41.6, 15.6]], T = 1.12;
function terrace(k: HallKit, g: (u: number, v: number) => number): void {
  for (const ring of [PERG, [[-38.6, 16], [WF + 4.4, 16], [WF + 4.4, 5], [-38.6, 5]] as UV[]]) {
    k.hpoly('stone', ring, [], T, 0xc2bfb6);
    for (const e of edges(ring)) if (e.w.p0[0] < WF - 0.1 || e.b[0] < WF - 0.1) k.wbox('stone', e.w, 0, e.len, g(e.a[0], e.a[1]) - 1.6, T, -0.3, 0, CONC, 'bt');
  }
  flight(k, STEP, [[-38.6, 6], [-38.6, 15.6]], g(-42.2, 10.8) - 0.02, T, 8, 0xc0bdb4);
  if (k.detail < 2) for (const v of [6.2, 9.2, 12.4, 15.4]) for (const d of [0, 1]) { const q: V3[] = [[-41.8, g(-42, v) + 0.86, v], [-38.4, T + 0.88, v], [-38.4, T + 0.94, v], [-41.8, g(-42, v) + 0.92, v]]; k.poly('stone', d ? q : q.reverse(), STEEL); }
  // pergola
  const H = 5.2, E = edges(PERG), on = (u0: number, u1: number, v0: number, v1: number) => k.box('stone', u0, u1, H, H + 0.22, v0, v1, STEEL, '');
  for (const e of E.slice(0, 2)) k.wbox('stone', e.w, -0.1, e.len + 0.1, H - 0.05, H + 0.3, -0.12, 0.06, STEEL, '');
  on(-45.6, WF, -12.1, -11.9);
  for (let v = -11.2; v < 5; v += k.detail === 0 ? 0.62 : 1.6) { const u = -45.6 + ((v + 12) * 7) / 17.4; sheet(k, [[u, H + 0.2, v - 0.14], [WF, H + 0.2, v - 0.14], [WF, H + 0.08, v + 0.14], [u, H + 0.08, v + 0.14]], STEEL, 0.03); }
  if (k.detail < 2) for (const [u, v] of [[-44.6, -11.4], [-42.7, -6.4], [-40.8, -1.6], [-39, 3.6], [-40, -11.4], [-38.4, -6.4], [-36.4, -11.4], [-36.2, 4.9]]) k.column('stone', u, v, T, H, 0.13, 0.13, STEEL, 8);
  curtain(k, { p0: [-38.4, -3], dir: [0, 1] }, 0, 7.6, T, H - 0.05, 1.3, 2, ZINC, { lit: true }); curtain(k, { p0: [-38.4, 4.6], dir: [1, 0] }, 0, 3.2, T, H - 0.05, 1.6, 2, ZINC, { lit: true }); curtain(k, { p0: [WF, -3], dir: [-1, 0] }, 0, 3.2, T, H - 0.05, 1.6, 2, ZINC, {});
  for (const [a, b] of WALLS) { const e = wallAB(a, b), n = Math.max(1, Math.round(e.len / 5)); for (let i = 0; i < n; i++) { const s0 = (i * e.len) / n, s1 = ((i + 1) * e.len) / n, gg = [s0, s1].map((s) => g(a[0] + e.w.dir[0] * s, a[1] + e.w.dir[1] * s)); k.wbox('stone', e.w, s0, s1, Math.min(...gg) - 0.6, Math.max(...gg) + 0.5, -0.3, 0, CONC, 'b'); } }
  if (k.detail < 2) for (let i = 0; i < 12; i++) { const u = -24 + i * 2.8, v = i > 9 ? -31 : -32.2; k.bush(u, v, g(u, v) + 0.5, 1.0, i % 3 ? 0x55703f : 0x6a7a3c); }
}
/** Low concrete walls: planting along the north side, and beds either side of the steps. */
const WALLS: [UV, UV][] = [[[11, -30.6], [3, -33.1]], [[3, -33.1], [-7.2, -34.7]], [[-7.2, -34.7], [-14, -34.4]], [[-14, -34.4], [-25.4, -33.7]], [[-43.8, 16.4], [-43.8, 26]], [[-43.8, 26], [-37.5, 27]], [[-38.4, 16.4], [-43.8, 16.4]]].map(([a, b]) => [a, b]) as [UV, UV][];

function make(k: HallKit, g: (u: number, v: number) => number): void {
  westFront(k, g); terraces(k, g); tower(k, g); terrace(k, g);
  for (const r of ROOFS) roofDeck(k, r.ring, r.y, r.top, GRAVEL, r.cap, 0.35);
}

const stanley: Landmark = {
  id: 'stanley-hall',
  name: 'Stanley Hall',
  replaces: ['w24025051'],
  views: [
    { name: 'West front from the Mining Circle', pos: at3(-70, 2.2, 30), target: at3(-22, 12, 8) },
    { name: 'From Gayley Road', pos: at3(60, 12.5, 58), target: at3(20, 22, 18) },
  ],
  clearTrees: [[-41, -8], [-39, 0], [-40, 10]].map(([u, v]) => ({ x: F.x(u, v), z: F.z(u, v), r: 4.5 })),
  clearProps: [[-41, -8], [-38, -1], [-40, 8], [-40, 13], [-27, -26]].map(([u, v]) => ({ x: F.x(u, v), z: F.z(u, v), r: 5 })),
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('stanley-hall', F, 56, patterned(ctx, F, 'copper shingles', SHINGLES), (k) => make(k, g), 70, 190);
    const s = new Solids(ctx, new HallKit(F));
    s.prism([[WF, WS], [WF, 14.9], [WF + 4.4, 14.9], [WF + 4.4, 9.8], [WF, 9.8], [WF, WN], [-25.4, WN], [-12.7, WN], [-12.7, WS]], -3, 15.65);
    s.box(WF, WF + 4.4, 9.8, 14.9, 8.1, 15.65); s.box(WF + 2, WF + 4.4, 9.8, 14.9, 4.5, 5.75); s.post(WF + 1.5, 11.2, 0.26, 1, 8.1);
    s.prism([[-37.5, 34.3], [-12.5, 34.3], [-12.5, WS], [WF, WS], [WF, WN], [-25.4, WN], [-25.4, -21.9], [-37.5, -21.9]], 13.3, 14);
    s.box(-34.4, -34.1, -18.4, 31.2, 15.65, 16); s.box(-34.4, -12.7, 30.9, 31.2, 15.65, 16); s.box(-19, T3, 8.6, 24.8, 15.6, 16.6);
    s.box(-25.4, T2, -22.9, WN, -3, 15.6); s.box(-25.4, T2, NF, -22.9, 4.9, 15.6); s.box(T2 + 2, NB, NF, 8, -3, 20.3); s.box(T2, T2 + 2, NF, 8, 4.9, 20.3); s.box(T2, T2 + 2, -22.9, 8, -3, 5);
    s.box(T3, 3, NF, 8, 20, 25.05); s.box(3, NB, NF, -16.9, -3, 25.05); s.box(T3, 3, 8, 25, -3, 19.85);
    s.box(NB, NE, NF, -16.9, -3, 38.1); s.box(2.6, 23.2, -16.9, 20.4, -3, 38.1); s.box(TW, 2.6, -14.8, 16.9, 19, 35.05); s.box(2.3, 23.2, 20.4, 34.2, -3, 40.6); s.box(3.5, 22.6, 6.7, 20.5, 38, 42.1);
    s.box(-3, 2.4, 24.3, SF, -3, 35.05); s.box(2.4, 15.8, 34.2, SF, -3, 37.4); s.box(-0.6, 2.4, 24.6, 34.2, 35, 38.3); s.box(19.2, 22.7, 34.2, 35.3, -3, 38.5); s.box(17.3, 20.7, NF - 1, NF, 0, 33.7);
    s.box(22.8, 27.6, -14.8, 20, -3, 34.5); s.box(22.8, 28.6, 20, 33.2, -3, 29.7); s.prism([...LOW, [24.5, 25.4]], -3, 20.35);
    for (const [a, b] of STACKS) s.box(8.6, 17.4, a, b, 38, 42);
    // terrace
    s.prism(PERG, -3, T); s.box(-38.6, WF + 4.4, 5, 16, -3, T); flight(s.k, STEP, [[-38.6, 6], [-38.6, 15.6]], g(-42.2, 10.8) - 0.02, T, 8, 0, s);
    s.box(-38.4, WF, -3, 4.6, T, 5.1); for (const [u, v] of [[-44.6, -11.4], [-42.7, -6.4], [-40.8, -1.6], [-39, 3.6], [-40, -11.4], [-38.4, -6.4]]) s.post(u, v, 0.15, T, 5.2);
    for (const [a, b] of WALLS) { const e = wallAB(a, b), [nx, nz] = [e.w.dir[1] * 0.3, -e.w.dir[0] * 0.3], m = Math.max(1, Math.round(e.len / 5)); for (let i = 0; i < m; i++) { const P = (j: number): UV => [a[0] + ((b[0] - a[0]) * j) / m, a[1] + ((b[1] - a[1]) * j) / m], p = P(i), q = P(i + 1), top = Math.max(g(p[0], p[1]), g(q[0], q[1])) + 0.5; s.prism([p, q, [q[0] + nx, q[1] + nz], [p[0] + nx, p[1] + nz]], top - 2, top); } }
    return lod;
  },
};
export default stanley;
