/**
 * Li Ka Shing Center for Biomedical and Health Sciences (ZGF, 2011): an L of cream terracotta blocks and bands of glass round a
 * lawn, a grey metal crown for the machines, louvred glass at the corners and a wide steel trellis over the southern one.
 *
 * Evidence
 * - Plan: OSM w109187413. Heights: lidar 2021 over 68.04 m: roofs and trellis 27.3 to 27.6, west end 28.6, shelf along the east
 *   side 22.5, crown 34 and 36.7, auditorium 12.6, entrance canopy 11.6, plaza 6.1, lawn 0.5; storeys 5.3 m, read off the photos.
 * - East: builder's and architects' photos from the plaza (McCarthy, ZGF), campus access guide. North and west: news photo from a
 *   roof on Oxford Street. South and the court: news photos from the Crescent road, ZGF's own. Crown: photo from the Campanile.
 * Approximate: windows of the west end's outer face and of the north end beside the glass corner, which no photo shows square on;
 * the wall of the auditorium on the plaza; the loading dock's inside.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hash, lettering, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { curtain, edges, facade, fin, louvres, plant, rail, ribbon, roofDeck, sheet } from '../north/flat';
import { tint, type Band, type Face, type FaceOpts } from '../north/parts';
import { patterned } from '../north/pattern';

const BASE = 68.04, F = new Frame(-669.5069, -96.4055, (-4.351 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
const CREAM = 0xd2c3a8, ZINC = 0x9a9fa5, CONC = 0x97948d, FRAME = 0x45494b, SPANDREL = 0x8fb0a8, SLAT = 0x6a6f70, STEEL = 0x77797a, GRAVEL = 0x8c8681, SEDUM = 0x7d6f5c;
/** Terracotta tiles on everything cream, shingles in mixed greys on the metal. */
const TILES = /* glsl */ `
  if (abs(vLmNormal.y) < 0.5) {
    bool clay = diffuseColor.r > diffuseColor.b * 1.25;
    vec2 c = clay ? vec2(1.6, 0.53) : vec2(0.42, 0.9);
    float r = floor(py / c.y), q = ps / c.x + (clay ? 0.0 : 0.5 * mod(r, 2.0)), id = floor(q), fine = 1.0 - smoothstep(0.06, 0.3, px / c.y);
    float tone = wHash12(vec2(id, r + 7.0)) - 0.5, j = max(step(fract(py / c.y), 0.03 / c.y), step(fract(q), 0.02 / c.x));
    diffuseColor.rgb *= 1.0 + (clay ? 0.05 : 0.16) * tone * (1.0 - smoothstep(0.3, 1.0, px / c.y)) - fine * (clay ? 0.24 : 0.2) * j;
  }
`;

/** Window heads of the four upper storeys, highest first; storeys 5.3 m. */
const HEAD = [26, 20.7, 15.4, 10.1], WH = 3.6, LOW = 4.6, TOP = 27.55, DECK = 22.5, o: FaceOpts = { frame: FRAME, blinds: 0.12, blindColor: 0xc9c9c2, depth: 0.28 };
const clay = (y0: number, y1: number): Band => ({ y0, y1, color: CREAM, mat: 'stucco' }), zinc = (y0: number, y1: number): Band => ({ y0, y1, color: ZINC, mat: 'stucco' }), conc = (y1: number): Band => ({ y0: -5, y1, color: CONC, joints: { pitch: 1.2, dark: 0.9, w: 0.02 } });
const FACE = (a: UV, b: UV) => wallAB(a, b);
const AUD: UV[] = [[6.6, 18.9], [6.6, 28.9], [8.9, 28.9], [9.2, 45.9], [21.7, 48.65], [22, 46.9], [26.6, 47.4], [31.4, 40.4], [31.4, 18.9]];
const TRELLIS: UV[] = [[-6, 21.5], [32.4, 25.1], [32.4, 1.6], [27.4, 1.6], [27.4, 17], [-6, 17]], TH = 27.15;

/** Tall window with slats over its upper third. */
function win(f: Face, sc: number, y1: number, w = 1.65, h = WH, blade = 0): void {
  if (!f.open({ s0: sc - w / 2, s1: sc + w / 2, y0: y1 - h, y1, panes: [2, 1] })) return;
  f.then((q) => { if (f.k.detail) f.k.panel('stone', q, sc - w / 2, sc + w / 2, y1 - h * 0.3, y1, -0.05, SLAT, 0.75); else louvres(f.k, q, sc - w / 2, sc + w / 2, y1 - h * 0.34, y1, 4, -0.2, 0.18, SLAT, 0.05); if (blade) fin(f.k, q, sc + blade * (w / 2 + 0.05), y1 - h * 0.85, y1 - h * 0.25, 0.55, SLAT, 0.05); });
}

/** Long band of glass set into a wall, panes of about `p`, a pale column behind every fifth. */
function strip(f: Face, s0: number, s1: number, y0: number, y1: number, p: number): void {
  if (!f.open({ s0, s1, y0, y1, fill: 'none', depth: 0.26 })) return;
  f.then((q) => {
    const w: WallRef = { p0: [q.p0[0] + q.dir[1] * 0.2, q.p0[1] - q.dir[0] * 0.2], dir: q.dir }, n = Math.round((s1 - s0) / p), d = (s1 - s0) / n;
    curtain(f.k, w, s0, s1, y0, y1, p, 9, FRAME, { depth: 0.04 });
    if (f.k.detail === 0) for (let i = 2; i < n; i += 5) f.k.panel('stone', w, s0 + i * d + 0.3, s0 + i * d + 0.72, y0 + 0.05, y1 - 0.05, -0.02, 0x94a49d);
  });
}

/** Glass skin: `bands` from the top down of [bottom, top, slats], slats standing before the glass. */
function skin(k: HallKit, w: WallRef, s0: number, s1: number, bands: [number, number, number][], p = 1.35, lit = true): void {
  for (const [y0, y1, n] of bands) {
    curtain(k, w, s0, s1, y0, y1, p, y1 - y0 > 4 ? (y1 - y0) / 2 : 9, n ? SPANDREL : FRAME, { lit: lit && hash(y0, s0, w.p0[1]) < 0.75, t: n ? 0.1 : 0.08 });
    if (n) louvres(k, w, s0 - 0.12, s1 + 0.12, y0, y1, n, 0.12, 0.2, SLAT, 0.05);
  }
}

function eastSide(k: HallKit, g: (u: number, v: number) => number): void {
  const X = 30.4, E: WallRef = { p0: [X, 19], dir: [0, -1] }, sv = (v: number) => 19 - v, gr = (s: number) => g(X + 1, 19 - s), P = gr(sv(0));
  const H = [20.95, 15.7, 10.45];
  // glass corner, cream box with four windows a storey, slot, bands of glass
  skin(k, E, 0, sv(11.2), [[20, 23, 7], [17.3, 20, 0], [14.7, 17.3, 7], [11.6, 14.7, 0]]);
  facade(k, { w: { p0: [X + 0.25, 11.2], dir: [0, -1] }, len: 14.4 }, [clay(11.4, 23)], o, (f) => { for (const y of H.slice(0, 2)) for (let i = 0; i < 4; i++) win(f, 2.27 + i * 3.2, y, 1.6, 3.8); });
  for (const [v, d] of [[11.2, 1], [-3.2, -1]]) k.wbox('stucco', d > 0 ? { p0: [X, v], dir: [1, 0] } : { p0: [X + 0.25, v], dir: [-1, 0] }, 0, 0.25, 11.4, 23, -0.1, 0, CREAM, 'bt');
  skin(k, { p0: [X - 0.5, 19], dir: [0, -1] }, sv(-3.2), sv(-4.5), [[6.2, 23, 18]]);
  const R = { w: { p0: [X, -4.5] as UV, dir: [0, -1] as UV }, len: 38.5 };
  facade(k, R, [clay(5, 23)], { ...o, ground: (s) => g(X + 1, -4.5 - s), depth: 0.22 }, (f) => {
    for (const y of H) strip(f, 0.5, 37.7, y - 3.75, y, 1.37);
  });
  // plaza level under the canopy
  k.wbox('stone', E, 0, sv(-4.5), P - 2, P + 0.75, -0.2, 0.15, CONC, 'b');
  curtain(k, E, 0, 8.4, P + 0.05, 10.4, 1.4, 3.2, FRAME, { lit: true, t: 0.1 }); curtain(k, E, 8.4, sv(-4.5), P + 0.75, 10.4, 1.4, 2.6, FRAME, { lit: true, t: 0.1 });
  k.panel('stone', E, 0, sv(-4.5), 10.4, 11.7, 0.02, FRAME);
  if (k.detail < 2) { k.wbox('stone', E, 3.2, 7.4, P - 1, P + 2.75, 0, 0.22, 0xa9adad, 'b'); for (let i = 0; i < 4; i++) k.panel('glass', E, 3.4 + i * 0.98, 4.22 + i * 0.98, P + 0.2, P + 2.5, 0.24, 0xffffff, 1, { s0: 3.4, y0: 1 }); }
  // canopy: steel with glass over it, the name hanging from its edge
  const C0 = X, C1 = 36, Y = 11.45;
  sheet(k, [[C0, Y, 22], [C1, Y, 22], [C1, Y, -5], [C0, Y, -5]], 0x9aa3a4, 0.1, 0.8);
  const edge: WallRef = { p0: [C1, 22], dir: [0, -1] };
  k.wbox('stone', edge, 0, 27, Y - 0.42, Y + 0.06, -0.16, 0.02, STEEL, ''); for (const v of [22, -5]) k.box('stone', C0, C1, Y - 0.42, Y + 0.06, v - 0.08, v + 0.08, STEEL, '');
  if (k.detail < 2) {
    for (let v = 21; v > -5; v -= k.detail ? 5 : 1.5) k.box('stone', C0, C1 - 0.1, Y - 0.32, Y - 0.1, v - 0.05, v + 0.05, STEEL, '');
    for (const v of [20.5, 12.5, 4.5, -3.5]) k.box('stone', C1 - 0.75, C1 - 0.35, g(C1, v) - 0.3, Y - 0.3, v - 0.2, v + 0.2, STEEL, 'bt');
    lettering(k, { p0: [C1 - 0.1, 22], dir: [0, -1] }, 18.8, Y - 0.95, 'LI KA SHING CENTER', 0.42, 0xd4d6d4, 0.02, 0.16);
    if (k.detail === 0) k.wbox('stone', edge, 14.6, 23, Y - 1.0, Y - 0.95, -0.14, -0.08, STEEL, 'k');
  }
  facade(k, FACE([X, -43], [20.3, -43]), [clay(5, 23)], { ...o, ground: (s) => g(X - s, -44) }, (f) => { for (const y of H) f.open({ s0: 0.6, s1: 2, y0: y - 3.75, y1: y, panes: [1, 1] }); });
  // set back over the shelf: glass at the corner, cream with a row of windows
  const Z: WallRef = { p0: [27.4, 17], dir: [0, -1] };
  curtain(k, Z, 0, 15.5, 22.6, 26.9, 1.55, 2.1, FRAME, { lit: true, t: 0.09 });
  facade(k, FACE([20.3, 1.5], [20.3, -50]), [clay(22, TOP)], o, (f) => { for (let i = 0; i < 12; i++) win(f, 5 + i * 3.55, 26.1, 1.6, 3.2); });
  facade(k, FACE([27.4, 1.5], [20.3, 1.5]), [clay(22, TOP)], o);
}

function southSide(k: HallKit, g: (u: number, v: number) => number): void {
  const V = 18.5, S = FACE([-24.5, V], [-6, V]), gr = (u: number) => g(u, V + 1);
  facade(k, S, [conc(LOW), clay(LOW, TOP)], { ...o, ground: (s) => gr(-24.5 + s) }, (f) => {
    for (const y of HEAD) for (const s of [7.6, 13.4]) win(f, s, y);
    for (const s of [2, 5.6, 9.2, 12.8, 16.4]) f.open({ s0: s - 0.35, s1: s + 0.35, y0: 1.7, y1: 3.8 });
  });
  // louvred bay, the recess with the stairs and the entrance, the corner box behind it
  const B: WallRef = { p0: [-6, V + 0.5], dir: [1, 0] };
  skin(k, B, 0, 9, [[20.4, 27.1, 20], [17.7, 20.4, 0], [9.2, 17.7, 20], [6.3, 9.2, 0], [LOW, 6.3, 5]]);
  facade(k, { w: { p0: [-6, V], dir: [1, 0] }, len: 9 }, [conc(LOW)], { ...o, ground: (s) => gr(-6 + s) }, (f) => { for (const s of [2, 5.6]) f.open({ s0: s - 0.5, s1: s + 0.5, y0: 1.7, y1: 3.8 }); });
  k.hpoly('stone', [[-6, V], [3, V], [3, V + 0.5], [-6, V + 0.5]], [], LOW, CONC, true);
  const D = g(4.5, 17), N: WallRef = { p0: [3, 15.4], dir: [1, 0] };
  skin(k, N, 0, 3.6, [[21, 26.9, 0], [15.7, 21, 0], [10.4, 15.7, 0], [D + 3, 10.4, 0], [D, D + 3, 0]], 1.2);
  if (k.detail < 2) for (const y of [21, 15.7, 10.4]) k.panel('stone', N, 0, 3.6, y - 0.75, y + 0.35, 0.03, 0xb4c8c2);
  for (const [w, l] of [[FACE([3, V + 0.5], [3, 15.4]).w, 3.6], [{ p0: [6.6, 15.4], dir: [0, 1] } as WallRef, 3.6]] as [WallRef, number][]) curtain(k, w, 0, l, w.p0[0] < 4 ? LOW : D, w.p0[0] < 4 ? 26.9 : 22.6, 1.2, 2.65, SPANDREL, { lit: true });
  facade(k, FACE([3, V], [3, 15.4]), [conc(LOW)], o);
  k.hpoly('stone', [[-6, 15.4], [6.6, 15.4], [6.6, 19], [3, 19], [3, V], [-6, V]], [], 26.95, 0x8b9091, true);
  sheet(k, [[2.6, D + 3.35, 15.4], [6.4, D + 3.35, 15.4], [6.4, D + 3.35, 19.6], [2.6, D + 3.35, 19.6]], 0x9aa3a4, 0.1);
  const C: WallRef = { p0: [6.6, 19], dir: [1, 0] };
  skin(k, C, 0, 23.8, [[20, 22.9, 7], [17.3, 20, 0], [14.7, 17.3, 7], [12.4, 14.7, 0]]); // upper corner box
  curtain(k, { p0: [6.6, 17], dir: [1, 0] }, 0, 20.8, 22.6, 26.9, 1.55, 2.1, FRAME, { lit: true, t: 0.09 });
  k.hpoly('stone', [[6.6, 1.5], [6.6, 19], [30.4, 19], [30.4, 1.5]], [], DECK + 0.1, GRAVEL);
  rail(k, C, 0.1, 23.7, 22.9, 0.95, -0.25, STEEL, 3); rail(k, { p0: [30.4, 19], dir: [0, -1] }, 0.1, 17.4, 23, 0.9, -0.25, STEEL, 3);
}

function auditorium(k: HallKit, g: (u: number, v: number) => number): void {
  const T = 12.75, E = edges(AUD);
  E.forEach((e) => {
    const gr = (s: number) => g(e.a[0] + e.w.dir[0] * s - e.w.dir[1], e.a[1] + e.w.dir[1] * s + e.w.dir[0]), f0 = { ...o, ground: gr };
    if (e.i === 0) { const D = Math.max(gr(2), gr(8)); skin(k, e.w, 0, e.len, [[11.2, 12.3, 3], [4.8, 11.2, 17], [D - 0.1, 4.8, 0]], 1.25); k.wbox('stone', e.w, 0, e.len, 12.3, T, -0.4, 0.1, ZINC, ''); k.wbox('stone', e.w, 0, e.len, D - 2, D, -0.2, 0.05, CONC, 'b'); }
    else if (e.i === 1) facade(k, e, [conc(LOW), clay(LOW, T)], f0);
    else if (e.i === 2) { facade(k, e, [conc(LOW), clay(LOW, T)], f0); if (k.detail === 0) lettering(k, e.w, 12.8, LOW + 0.5, 'LI KA SHING CENTER', 0.28, 0x55585a, 0.03, 0.14); }
    else if (e.i === 3) {
      // glass corner, then a clerestory over plain cream
      facade(k, { w: e.w, len: e.len }, [conc(LOW), clay(LOW, T)], f0, (f) => ribbon(f, 4.9, 12.5, 10.4, 11.9, 1.3, { depth: 0.12 }));
      skin(k, { p0: [e.a[0] + 0.02, e.a[1] + 0.14], dir: e.w.dir }, 0.3, 4.2, [[11, 12.1, 4], [6.1, 11, 14], [LOW, 6.1, 4]], 1.3);
      if (k.detail < 2) louvres(k, e.w, 4.9, 12.5, 10.4, 11.9, 4, 0.05, 0.2, SLAT, 0.05);
    } else if (e.i < 7) facade(k, e, [conc(e.i === 6 ? 7.4 : 6.2), zinc(e.i === 6 ? 7.4 : 6.2, T)], f0);
    else if (e.i === 7) facade(k, e, [conc(g(32, 30) + 0.7), clay(g(32, 30) + 0.7, T)], f0, (f) => { for (const s of [3.5, 9.5, 15.5]) f.open({ s0: s - 0.35, s1: s + 0.35, y0: 7.2, y1: 10.8, panes: [1, 3] }); });
  });
  roofDeck(k, AUD, 12.45, T, SEDUM, 0xb3b6b7, 0.4); // planted roof
  if (k.detail < 2) E.forEach((e) => { if (e.i > 0 && e.i < 7 && e.len > 2) rail(k, e.w, 0.2, e.len - 0.2, T, 0.9, -0.9, STEEL, 3); });
}

function northWest(k: HallKit, g: (u: number, v: number) => number): void {
  // cream box over the dock, in front of the wall of the north wing; glass at its corner and over it
  const w: WallRef = { p0: [1, -45.5], dir: [0, 1] }, L = 24;
  facade(k, { w, len: L }, [clay(LOW, 22.9)], o, (f) => { for (const y of HEAD.slice(1)) for (let i = 0; i < 6; i++) win(f, 4.1 + i * 3.2, y, 1.5, 3.7, 1); });
  facade(k, FACE([5, -45.5], [1, -45.5]), [clay(LOW, 22.9)], o); facade(k, FACE([1, -21.5], [5, -21.5]), [clay(LOW, 22.9)], o);
  k.hpoly('stucco', [[1, -45.5], [1, -21.5], [5, -21.5], [5, -45.5]], [], LOW, CREAM, true); k.hpoly('stone', [[1, -45.5], [1, -21.5], [5, -21.5], [5, -45.5]], [], 22.6, GRAVEL);
  for (const [a, b, c, d] of [[1, 1.3, -45.5, -21.5], [1, 5, -21.8, -21.5], [1, 3, -45.5, -45.2]]) k.box('stone', a, b, 22.5, 22.98, c, d, ZINC, 'b');
  const G: WallRef = { p0: [2.8, -50], dir: [0, 1] }, N: WallRef = { p0: [6.6, -50], dir: [-1, 0] };
  for (const [q, l, p] of [[G, 4.6, 1.15], [N, 3.8, 1.27]] as [WallRef, number, number][]) skin(k, q, 0, l, [[20.9, 26.8, 0], [15.6, 20.9, 0], [10.3, 15.6, 0], [6.6, 10.3, 0]], p);
  if (k.detail < 2) for (const y of [20.9, 15.6, 10.3]) for (const [q, l] of [[G, 4.6], [N, 3.8]] as [WallRef, number][]) k.panel('stone', q, 0, l, y - 0.6, y + 0.9, 0.03, SPANDREL);
  curtain(k, G, 4.6, 24, 22.6, 26.8, 1.3, 2.1, FRAME, { lit: true, t: 0.09 });
  facade(k, FACE([2.8, -26], [5, -26]), [clay(22.6, TOP)], o);
  facade(k, FACE([5, -26], [5, -14]), [conc(LOW), clay(LOW, TOP)], { ...o, ground: (s) => g(4, -26 + s) }, (f) => { for (const s of [2.4, 6.6]) f.open({ s0: s - 0.35, s1: s + 0.35, y0: 1.6, y1: 3.6 }); });
  facade(k, FACE([2.8, -46], [2.8, -21.5]), [conc(LOW)], { ...o, ground: (s) => g(0, -46 + s) }, (f) => { for (const s of [10, 13, 16, 19]) f.open({ s0: s - 0.35, s1: s + 0.35, y0: 1.6, y1: 3.6 }); f.open({ s0: 3.6, s1: 5.6, y0: 0, y1: 2.8, fill: 'door', doorColor: 0x8d908f }); });
  facade(k, FACE([20.3, -50], [6.6, -50]), [clay(6, TOP)], o, (f) => { for (const y of HEAD) { f.open({ s0: 12.4, s1: 13.3, y0: y - WH, y1: y, panes: [1, 2] }); win(f, 4.5, y); } });
  facade(k, FACE([20.3, -43], [20.3, -50]), [clay(6, 22.5)], o);
  // canopy of slats over the top storey
  sheet(k, [[0.8, 27.3, -50.6], [0.8, 27.3, -26], [6.5, 27.3, -26], [6.5, 27.3, -50.6]], ZINC, 0.14, 0.7);
  if (k.detail === 0) for (let v = -50.2; v < -26; v += 0.8) k.box('stone', 0.5, 2.8, 27.02, 27.14, v, v + 0.1, SLAT, '');
  // concrete terrace round the north end, the dock below it
  const PL: UV[] = [[0.6, -45.5], [2.8, -45.5], [2.8, -43], [30.2, -43], [30.2, -52.2], [0.6, -52.2]], TY = 6.65;
  for (const e of edges(PL)) if (e.i !== 1 && e.i !== 2) facade(k, e, [conc(TY)], { ...o, ground: (s) => g(e.a[0] + e.w.dir[0] * s - e.w.dir[1], e.a[1] + e.w.dir[1] * s + e.w.dir[0]) }, (f) => { if (e.i === 5) { f.open({ s0: 0.6, s1: 3.2, y0: 0, y1: 3.6, fill: 'door', doorColor: 0x6d6f70, depth: 0.5 }); f.open({ s0: 3.7, s1: 6.3, y0: 0, y1: 3.6, fill: 'door', doorColor: 0x6d6f70, depth: 0.5 }); } });
  k.hpoly('stone', PL, [], TY, 0xa6a49d); for (const e of edges(PL)) if (e.i === 4 || e.i === 5) k.wbox('stone', e.w, 0, e.len, TY, TY + 0.5, -0.3, 0, CONC, 'b');
  const q = g(-1, -48); sheet(k, [[-2, q + 4.1, -52.4], [-2, q + 4.1, -44], [0.7, q + 4.3, -44], [0.7, q + 4.3, -52.4]], STEEL, 0.15);

  // north side of the west wing: four bands of glass over concrete, a grey slot, the block at the end
  const R = FACE([5, -14], [-25.3, -14]);
  facade(k, R, [conc(LOW), clay(LOW, TOP)], { ...o, ground: (s) => g(5 - s, -15) }, (f) => {
    for (const y of HEAD) strip(f, 0.6, 26, y - 3.8, y, 1.17);
    for (let i = 0; i < 9; i++) f.open({ s0: 2.4 + i * 3, s1: 3 + i * 3, y0: 1.6, y1: 3.6 });
  });
  facade(k, FACE([-25.3, -13], [-27.1, -13]), [conc(LOW), zinc(LOW, TOP)], o, (f) => { for (const y of HEAD) f.open({ s0: 0.2, s1: 0.75, y0: y - 3, y1: y - 0.6 }); });
  facade(k, FACE([-25.3, -14], [-25.3, -13]), [conc(LOW), clay(LOW, TOP)], o);
  const W0 = -33.4, W1 = -27.1, WN = -14.3, WS = 11.3, WT = 28.6;
  facade(k, FACE([W1, WN], [W0, WN]), [clay(LOW, WT)], o, (f) => { for (const y of HEAD) for (let i = 0; i < 4; i++) win(f, 1.2 + i * 1.4, y, 0.85, WH, 1); });
  facade(k, FACE([W0, WN], [W0, WS]), [clay(LOW, WT)], o, (f) => { for (const y of HEAD) for (const s of [4, 9.8, 15.6, 21.4]) win(f, s, y); });
  facade(k, FACE([W0, WS], [-24.5, WS]), [clay(LOW, WT)], o, (f) => { for (const y of HEAD) win(f, 7.2, y, 1.4); });
  facade(k, FACE([W1, -13], [W1, WN]), [clay(LOW, WT)], o);
  k.hpoly('stucco', [[W0, WN], [W0, WS], [-24.5, WS], [W1, WN]], [], LOW, CREAM, true);
  const b: UV[] = [[-31.6, 10], [-24.5, 10], [-24.5, -13], [-31.6, -13]]; for (const e of edges(b)) if (e.i !== 1) facade(k, e, [conc(LOW)], { ...o, ground: (s) => g(e.a[0] + e.w.dir[0] * s - e.w.dir[1], e.a[1] + e.w.dir[1] * s + e.w.dir[0]) }, (f) => { for (let s = 3; s < e.len - 1; s += 5) f.open({ s0: s - 0.4, s1: s + 0.4, y0: 1.6, y1: 3.6 }); });
  skin(k, { p0: [-24.5, WS], dir: [0, 1] }, 0.1, 7.2, [[23.6, 27.1, 10], [20.4, 23.6, 0], [17.4, 20.4, 8], [15, 17.4, 0], [12, 15, 8], [9.6, 12, 0], [LOW, 9.6, 12]]);
  facade(k, FACE([-24.5, WS], [-24.5, 18.5]), [conc(LOW)], o);
  roofDeck(k, [[W0, WS], [-26, WS], [-26, WN], [W0, WN]], 27.4, WT, 0xc9c9c5, ZINC, 0.4); k.quad('stone', [-26, 27, WN], [-26, 27, WS], [-26, WT, WS], [-26, WT, WN], ZINC); k.box('stone', -26, -24.5, 27.4, WT, WS - 0.4, WS, ZINC, 'b'); k.upPoly('stone', [[W1, WT, WN], [W0, WT, WN], [W0, WT, WN + 0.4], [W1, WT, WN + 0.4]], ZINC);
}

/** Roofs, the metal crown with its stacks, the trellis. */
const CROWN: { ring: UV[]; y: number; top: number }[] = [
  { ring: [[-26, 10.4], [5.2, 10.4], [5.2, -10.6], [-26, -10.6]], y: 33.2, top: 34 },
  { ring: [[5.2, 10.4], [15.6, 10.4], [15.6, 5.4], [5.2, 5.4]], y: 33.2, top: 34 },
  { ring: [[5, 5.6], [19.8, 5.6], [19.8, -13.8], [5, -13.8]], y: 36, top: 36.75 },
  { ring: [[11.4, -13.8], [19.8, -13.8], [19.8, -49], [11.4, -49]], y: 33.2, top: 34 },
  { ring: [[8, -13.8], [11.4, -13.8], [11.4, -49], [8, -49]], y: 30.2, top: 30.95 },
];
function roofs(k: HallKit): void {
  k.hpoly('stone', [[-27.1, 18.5], [-6, 18.5], [-6, 17], [27.4, 17], [27.4, 1.5], [20.3, 1.5], [20.3, -50], [6.5, -50], [6.5, -26], [5, -26], [5, -14], [-27.1, -14]], [], 27.3, GRAVEL);
  for (const [a, b] of [[[-24.5, 18.5], [-6, 18.5]], [[6.6, 17], [27.4, 17]], [[27.4, 17], [27.4, 1.5]], [[27.4, 1.5], [20.3, 1.5]], [[20.3, 1.5], [20.3, -50]], [[20.3, -50], [6.5, -50]], [[5, -26], [5, -14]], [[5, -14], [-27.1, -14]], [[-24.5, 11.3], [-24.5, 18.5]]] as [UV, UV][]) { const e = wallAB(a, b); k.wbox('stone', e.w, 0, e.len, 27.1, 27.75, -0.35, 0.06, ZINC, 'k'); }
  k.hpoly('stone', [[20.3, 1.5], [30.4, 1.5], [30.4, -43], [20.3, -43]], [], DECK, SEDUM);
  for (const [w, l] of [[{ p0: [30.4, -3.4], dir: [0, -1] }, 39.6], [{ p0: [30.4, 11.2], dir: [0, -1] }, 14.6], [{ p0: [30.4, -43], dir: [-1, 0] }, 10.1]] as [WallRef, number][]) k.wbox('stone', w, 0, l, 22.4, 23.1, -0.4, 0.3 - (w.p0[1] > 0 ? 0 : 0.24), ZINC, 'k');
  for (const { ring, y, top } of CROWN) {
    for (const e of edges(ring)) facade(k, e, [zinc(27.2, top)], o);
    roofDeck(k, ring, y, top, 0xb9bab8, 0xb3b7bb, 0.3);
  }
  // louvred openings of the crown
  for (const [a, s0, s1, y0, y1] of [[[19.8, -13.8], 4, 22, 29.8, 31.9], [[-14, 10.4], 0, 17, 29.6, 32.2]] as [UV, number, number, number, number][]) {
    const w: WallRef = { p0: a, dir: a[0] > 0 ? [0, -1] : [1, 0] }; k.panel('stone', w, s0, s1, y0, y1, 0.03, 0x4c5053); louvres(k, w, s0, s1, y0, y1, 7, 0.04, 0.12, 0x84898c, 0.04); if (k.detail === 0) for (let s = s0; s <= s1; s += 1.5) fin(k, w, s, y0 - 0.1, y1 + 0.1, 0.4, 0x9fa4a7, 0.06);
  }
  { const w: WallRef = { p0: [-8, -10.6], dir: [-1, 0] }; k.panel('stone', w, 0, 11, 30, 32.3, 0.03, 0x4c5053); louvres(k, w, 0, 11, 30, 32.3, 8, 0.04, 0.12, 0x84898c, 0.04); }
  plant(k, 8.4, 16.4, -47, -41, 33, 36.2, ZINC, 0); plant(k, 8.2, 11.2, -17.6, -14, 30, 34.4, 0x6f7375, 0.3);
  for (const [a, b, c, d, y, h] of [[-23, -17, -8, -2, 33.2, 33.9], [-14, -3, -8, -4, 33.2, 33.8], [-14, -3, 2, 6, 33.2, 33.8], [12.6, 18.6, -27, -15, 33.2, 33.8]]) plant(k, a, b, c, d, y, h, 0xc3c5c4, 0);
  const st: [number, number, number, number, number][] = [[8, -8.4, 36, 40.2, 0.95], [8, -5.4, 36, 40.2, 0.95], [8, -2.4, 36, 40.2, 0.95], [16, -8.4, 36, 39.1, 0.75], [16, -6.4, 36, 39.1, 0.75], [16, -4.4, 36, 39.1, 0.75], [12, 1, 36, 38.6, 0.65], [12, 3, 36, 38.6, 0.65], [14.2, -36, 33.2, 36.6, 0.85], [14.2, -33.4, 33.2, 36.6, 0.85], [14.2, -30.8, 33.2, 36.6, 0.85]];
  for (const [u, v, y0, y1, r] of st) { k.column('stone', u, v, y0, y1 - r * 1.2, r * 0.82, r * 0.82, 0x9a9e9d, k.detail ? 6 : 12); k.column('stone', u, v, y1 - r * 1.2, y1, r, r, 0xa6aaa9, k.detail ? 6 : 12); k.hpoly('stone', Array.from({ length: 8 }, (_, i): UV => [u + r * Math.cos(-i * Math.PI / 4), v + r * Math.sin(-i * Math.PI / 4)]), [], y1 - 0.05, 0x505456); }
  // trellis: steel beams, slats across them, one tall column on the auditorium
  const e = wallAB(TRELLIS[0], TRELLIS[1]), zs = (u: number) => 21.5 + ((u + 6) * 3.6) / 38.4;
  k.wbox('stone', e.w, 0, e.len, TH - 0.38, TH + 0.02, -0.12, 0.1, STEEL, ''); k.box('stone', 32.25, 32.5, TH - 0.38, TH + 0.02, 1.6, 25.1, STEEL, ''); k.box('stone', 27.4, 32.4, TH - 0.38, TH + 0.02, 1.5, 1.75, STEEL, ''); k.box('stone', -6.1, -5.9, TH - 0.38, TH + 0.02, 17, 21.5, STEEL, '');
  if (k.detail === 2) { sheet(k, TRELLIS.slice(0, 2).concat([[32.4, 17], [-6, 17]]).map(([u, v]): V3 => [u, TH, v]), 0x888c8d, 0.1, 0.7); sheet(k, [[27.4, TH, 17], [32.4, TH, 17], [32.4, TH, 1.6], [27.4, TH, 1.6]], 0x888c8d, 0.1, 0.7); return; }
  const n = k.detail === 0 ? 96 : 30, p = 38.2 / n;
  for (let i = 0; i < n; i++) { const a = -5.9 + i * p, b = a + p * 0.52; sheet(k, [[a, TH + 0.12, 17.1], [a, TH + 0.12, zs(a)], [b, TH + 0.12, zs(b)], [b, TH + 0.12, 17.1]], 0x8f9394, 0.03, 0.75); }
  const m = k.detail === 0 ? 38 : 12, q = 15.3 / m;
  for (let i = 0; i < m; i++) sheet(k, [[27.5, TH + 0.12, 1.8 + i * q], [32.3, TH + 0.12, 1.8 + i * q], [32.3, TH + 0.12, 1.8 + (i + 0.52) * q], [27.5, TH + 0.12, 1.8 + (i + 0.52) * q]].reverse() as V3[], 0x8f9394, 0.03, 0.75);
  for (const v of [18.8, 20.6]) k.box('stone', -6, 32.3, TH - 0.26, TH, v - 0.07, v + 0.07, tint(STEEL, 0.9), '');
  for (let u = -3.4; u < 32; u += 5.1) k.box('stone', u - 0.1, u + 0.1, TH - 0.5, TH, 17, zs(u), STEEL, '');
  for (let v = 4.6; v < 17; v += 4.1) k.box('stone', 27.4, 32.3, TH - 0.5, TH, v - 0.1, v + 0.1, STEEL, '');
  k.column('stone', 17.2, 22.4, 12.45, TH - 0.4, 0.22, 0.22, 0xb9bbba, 10);
}

function make(k: HallKit, g: (u: number, v: number) => number): void { eastSide(k, g); southSide(k, g); auditorium(k, g); northWest(k, g); roofs(k); }

const lks: Landmark = {
  id: 'li-ka-shing',
  name: 'Li Ka Shing Center',
  replaces: ['w109187413'],
  views: [
    { name: 'From the plaza', pos: at3(72, 9.6, 2), target: at3(28, 17, -4) },
    { name: 'From the Crescent road', pos: at3(-22, 1.5, 64), target: at3(4, 14, 14) },
  ],
  clearProps: [[8, 18], [20, 22], [31, 10]].map(([u, v]) => ({ x: F.x(u, v), z: F.z(u, v), r: 4 })),
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('li-ka-shing', F, 60, patterned(ctx, F, 'terracotta and zinc', TILES), (k) => make(k, g), 70, 190);
    const s = new Solids(ctx, new HallKit(F)), T = 27.3;
    s.box(-24.5, 3, -14, 18.5, -5, T); s.box(3, 6.6, -14, 15.4, -5, T); s.box(6.6, 27.4, 1.5, 17, 12, T); s.box(6.6, 30.4, 1.5, 19, -5, DECK + 0.1); s.box(5, 20.3, -50, 1.5, -5, T); s.box(2.8, 5, -50, -26, -5, T);
    s.box(1, 5, -45.5, -21.5, LOW, 22.6); s.box(20.3, 30.4, -43, 1.5, -5, DECK); s.box(0.6, 30.2, -52.2, -43, -5, 6.65); s.box(-33.4, -24.5, -14.3, 11.3, LOW, 27.4); s.box(-31.6, -24.5, -13, 10, -5, LOW); s.box(0.8, 2.8, -50.6, -26, 27.1, T);
    s.prism(AUD, -5, 12.45); for (const { ring, y, top } of CROWN) { s.prism(ring, T - 0.2, y); for (const e of edges(ring)) { const [x, z] = [e.w.dir[1] * 0.3, -e.w.dir[0] * 0.3]; s.prism([e.a, e.b, [e.b[0] + x, e.b[1] + z], [e.a[0] + x, e.a[1] + z]], y, top); } }
    s.box(8.4, 16.4, -47, -41, 30, 36.2); s.box(8.2, 11.2, -17.6, -14, 30, 34.4);
    s.prism([TRELLIS[0], TRELLIS[1], [32.4, 17], [-6, 17]], TH - 0.3, TH + 0.12); s.box(27.4, 32.4, 1.6, 17, TH - 0.3, TH + 0.12); s.post(17.2, 22.4, 0.24, 12, TH - 0.4);
    s.box(30.4, 36, -5, 22, 11.1, 11.45); for (const v of [20.5, 12.5, 4.5, -3.5]) s.box(35.25, 35.65, v - 0.2, v + 0.2, 3, 11.2);
    return lod;
  },
};
export default lks;
