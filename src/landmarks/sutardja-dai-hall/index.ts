/**
 * Sutardja Dai Hall (SmithGroup, 2009), home of CITRIS: a long gabled block of panels cast like weathered boards, glazed at
 * the top, over a deck and a glass lobby to the west, with a windowless laboratory wing on Hearst Avenue and the footbridge
 * to Cory Hall at the fourth floor.
 *
 * Evidence
 * - Plan: OSM w24024350; the bridge is OSM w44075226, the A. Richard Newton Bridge. Heights: lidar 2021 over 103.05 m: deck 4.6, canopy 9.2, south deck 18.0, bridge 18.2, laboratory
 *   roof 20.1 and 27.5, eaves 28.0 (north) and 29.8 (south), ridge 32.4, plant up to 34. Outline of roofs: lidar, aerial 2022.
 * - West, east, north and Hearst sides, bridge and stairs: the architects' project photos, CITRIS's own pages, and Flickr
 *   photos from the deck and from Soda Hall's loggia.
 * Approximate: the south side above its deck is seen only end-on, and the curved batter of the Hearst wall is straight here.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, lettering, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { curtain, facade, louvres, plant, rail, roofDeck, sheet } from '../north/flat';
import { crown, crownWall, envelope, flight, layRoof, rect, roofSolids, tint, type Band, type Face, type Wing } from '../north/parts';
import { patterned } from '../north/pattern';

const BASE = 103.05, F = new Frame(-55.6088, -314.5123, (-16.861 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
const W0 = -29.8, E0 = 28.8, N0 = 4.6, S0 = 23.2, DECK = 4.6, CAN = 9.2, SD = 18.0, BELT = 22.3, LAB = 20.1;
const WOOD = 0x8a7160, LABW = 0x8f7f76, CONC = 0xb4b2ab, METAL = 0xb3aea6, LOUV = 0x9a9189, FRAME = 0x4a4d4f, SILVER = 0xc3c5c4;
/** Boards 11 cm wide with their own tones, fading into the panel's colour with distance. */
const BOARDS = /* glsl */ `
  float by = py / 0.115, bi = floor(by), run = floor((ps + 7.0 * wHash12(vec2(bi, 3.1))) / 3.4);
  float fade = 1.0 - smoothstep(0.18, 0.5, px / 0.115), wide = 1.0 - smoothstep(0.2, 0.7, px / 0.69);
  float tone = 0.8 + 0.36 * wHash12(vec2(bi, run)) - 0.22 * smoothstep(0.82, 0.95, fract(by));
  float course = 0.9 + 0.2 * wHash12(vec2(floor(py / 0.69), floor(ps / 5.2)));
  if (abs(vLmNormal.y) < 0.5) diffuseColor.rgb *= mix(0.94, tone, fade) * mix(1.0, course, wide);
`;

const MAIN: Wing[] = [{ poly: rect(-32.4, 30.3, 3.2, 25), planes: [{ a: 0, b: 0.345, c: 26.85 }, { a: 0, b: -0.31, c: 37.48 }] }];
const HIGH = [{ a: -0.0636, b: 0.53, c: 38.95 }, { a: 0.06, b: -0.5, c: 16.7 }];
const LABS: Wing[] = [
  { poly: [[0.6, -25.8], [21, -23.3], [21, -13.3], [0.6, -13]], planes: HIGH }, { poly: [[21, -23.3], [30.3, -22.1], [30.3, -9.7], [21, -9.7]], planes: HIGH },
  { poly: [[6.4, -27.8], [16, -28.6], [27.2, -30.2], [30.2, -22], [6.4, -24.9]], planes: [{ a: -0.06, b: 0.5, c: 36.6 }], color: 0xaba69f },
];
/** Laboratory wing: east side, splayed corner, the two planes on Hearst, then the glazed corner and the west side. */
const LAB_N: UV[] = [[28.8, N0], [28.8, -21.5], [26.4, -28.6], [16.2, -27.3], [16.2, -26.4], [6.5, -25.8], [6.5, -24.2], [1.5, -24.7], [1.5, -13.8], [1.5, N0]];
const COLS = [9.7, 12.6, 15.5, 18.3, 21.1], ROWS: [number, number][] = [[9.95, 12.45], [14.35, 16.9], [18.75, 21.3]];
const J = { pitch: 1.3, dark: 0.78, w: 0.02 };

function wood(y0: number, y1: number, color = WOOD): Band { return { y0, y1, color, mat: 'stucco', joints: J }; }

/** A column of offices: three windows, with louvred panels between them. */
function stack(f: Face, s: number, w: number, from = 0, to = 3): void {
  for (let i = from; i < to; i++) f.open({ s0: s - w / 2, s1: s + w / 2, y0: ROWS[i][0], y1: ROWS[i][1], panes: [2, 2], depth: 0.35 });
  f.then((q) => {
    for (let i = from; i + 1 < to; i++) louvres(f.k, q, s - w / 2, s + w / 2, ROWS[i][1] + 0.05, ROWS[i + 1][0] - 0.05, 9, -0.02, 0.06, LOUV, 0.1);
    if (f.k.detail === 0) for (let i = from; i < to; i++) f.k.wbox('stone', q, s - w / 2, s + w / 2, ROWS[i][1] - 0.78, ROWS[i][1] - 0.72, -0.1, 0.42, SILVER, 'k');
  });
}

function main(k: HallKit): void {
  const o = { frame: FRAME, blinds: 0.12, blindColor: 0xb8bcb6 };
  // ---- west front over the deck
  const w = wallAB([W0, N0], [W0, S0]), sv = (v: number) => v - N0;
  facade(k, w, [wood(3.4, BELT)], o, (f) => {
    for (const c of COLS) f.open({ s0: sv(c) - 0.98, s1: sv(c) + 0.98, y0: DECK + 0.02, y1: 8.5, depth: 1.5, panes: [1, 1], lit: true });
    COLS.forEach((c, i) => stack(f, sv(c), 1.95, 0, i ? 3 : 2));
    for (const [y0] of ROWS.slice(0, 2)) f.open({ s0: 1.0, s1: 2.0, y0: y0 + 0.5, y1: y0 + 1.6, depth: 0.4 });
    f.open({ s0: 1.7, s1: 6.2, y0: SD + 0.1, y1: 21.4, depth: 1.9, panes: [3, 1], lit: true });
    f.then((q) => { k.wbox('stone', q, 1.4, 6.5, 17.75, SD + 0.12, 0, 1.45, 0xb9b3aa, 'k'); rail(k, q, 1.45, 6.45, SD + 0.12, 1.05, 1.38, SILVER); for (const s of [1.45, 6.45]) k.wbox('stone', q, s - 0.03, s + 0.03, SD + 1.05, SD + 1.13, 0, 1.4, SILVER, 'k'); });
    if (k.detail === 0) lettering(k, f.w, 4.7, 9.1, 'SUTARDJA DAI HALL', 0.36, 0xe6e4de, 0.03, 0.14);
  });
  belt(k, w.w, 0, w.len);
  const top = { w: { p0: [W0, 9.8] as UV, dir: [0, 1] as UV }, len: S0 - 9.8 }, cw = crown(MAIN, [W0, 9.8], [W0, S0], 0.3);
  facade(k, top, [wood(BELT + 0.6, cw.top)], o, (f) => {
    f.open({ s0: 2.1, s1: 4.0, y0: 23.35, y1: 25.4, panes: [2, 1], depth: 0.35 });
    f.open({ s0: 5.1, s1: 12.3, y0: 23.35, y1: 26.2, panes: [6, 2], depth: 0.35, lit: true });
    f.then((q) => { louvres(k, q, 2.1, 4.0, 25.5, Math.min(cw.top + 1, 30), 16, -0.02, 0.06, 0xc2bfb9, 0.1); louvres(k, q, 5.1, 12.3, 25.3, 26.1, 4, 0.02, 0.4, LOUV, 0.05); });
  });
  crownWall(k, top.w, cw, tint(WOOD, 0.95));
  // ---- glazed corner of the top floor behind its terrace
  k.upPoly('stone', [[W0, BELT + 0.55, N0], [-26.6, BELT + 0.55, N0], [-26.6, BELT + 0.55, 9.8], [W0, BELT + 0.55, 9.8]], 0xa9a7a1);
  const gc = crown(MAIN, [-26.6, N0], [-26.6, 9.8], 0.3);
  curtain(k, { p0: [-26.6, N0], dir: [0, 1] }, 0, 5.2, BELT + 0.5, gc.top, 1.3, 1.25, SILVER, { lit: true });
  crownWall(k, { p0: [-26.6, N0], dir: [0, 1] }, gc, 0x5b676c);
  k.quad('stucco', [-26.6, BELT + 0.5, 9.8], [W0, BELT + 0.5, 9.8], [W0, 29.9, 9.8], [-26.6, 29.9, 9.8], WOOD, 0.9);
  rail(k, w.w, 0.1, 5.2, BELT + 0.6, 1.0, -0.1, SILVER); rail(k, { p0: [-26.6, N0], dir: [-1, 0] }, 0, 3.2, BELT + 0.6, 1.0, -0.1, SILVER);
  // ---- north side: offices, the glass stack beside the laboratories, glazed top floor
  const n: WallRef = { p0: [1.5, N0], dir: [-1, 0] }, nl = 1.5 - W0, su = (u: number) => 1.5 - u;
  facade(k, { w: { p0: [-7.2, N0], dir: [-1, 0] }, len: -7.2 - W0 }, [wood(CAN - 0.3, BELT)], o, (f) => {
    for (let i = 0; i < 6; i++) stack(f, 2.0 + i * 2.85, 1.95);
    for (const [y0] of ROWS) f.open({ s0: 19.9, s1: 20.9, y0: y0 + 0.5, y1: y0 + 1.6, depth: 0.4 });
  });
  curtain(k, n, 0, su(-7.2), CAN, 28.1, 1.45, 1.3, 0x7d8f93, { lit: true });
  k.wbox('stucco', n, su(-7.2) - 0.15, su(-7.2) + 0.15, CAN, 28.1, 0, 0.35, WOOD, 'b');
  for (let i = 0; i < 3; i++) { const a = su(-7.2) + (i * 19.4) / 3 + 0.15, b = su(-7.2) + ((i + 1) * 19.4) / 3 - 0.15; curtain(k, n, a, b, BELT + 0.55, 28.15, 1.25, 1.2, SILVER, { lit: i !== 1 }); k.wbox('stone', n, b, b + 0.3, BELT + 0.55, 28.15, -0.1, 0.12, 0xd6d6d2, 'bt'); }
  belt(k, n, su(-7.2), nl);
  facade(k, { w: { p0: [E0, N0], dir: [-1, 0] }, len: E0 - 1.5 }, [wood(LAB, 28.15)], o);
  // ---- south side over its deck
  const s = wallAB([W0, S0], [E0, S0]);
  facade(k, { w: s.w, len: 3 }, [wood(SD - 14, 29.95)], o); facade(k, { w: { p0: [E0 - 3, S0], dir: [1, 0] }, len: 3 }, [wood(0.3, 29.95)], o);
  for (const [y0, y1] of [[SD, BELT], [BELT + 0.6, 29.95]]) { curtain(k, s.w, 3, s.len - 3, y0, y1, 1.5, 1.8, SILVER, {}); if (k.detail < 2) for (let i = 0; i <= 11; i++) { const x = 3 + (i * (s.len - 6)) / 11; k.wbox('stone', s.w, x - 0.16, x + 0.16, y0, y1, 0, 0.16, 0xd6d6d2, 'bt'); } }
  belt(k, s.w, 0, s.len);
  // ---- east gable
  const e = wallAB([E0, S0], [E0, N0]), se = (v: number) => S0 - v, ce = crown(MAIN, [E0, S0], [E0, N0], 0.3), EC: [number, number][] = [[19, 2.7], [16.3, 2.2], [13.6, 1.9], [11.1, 1.7]];
  facade(k, e, [wood(0.3, BELT)], o, (f) => { // (the ground falls to 0.8 m at the corner by Davis Hall)
    for (const [v, wd] of EC) stack(f, se(v), wd);
    for (const y of [8.6, 13.4, 19.2]) f.open({ s0: se(6.4), s1: se(5.5), y0: y, y1: y + 1, depth: 0.35 });
    for (const [a, b] of [[20.3, 18.4], [16.8, 14.6], [12.2, 10.6]]) f.open({ s0: se(a), s1: se(b), y0: DECK + 0.4, y1: 8.4, panes: [2, 2], depth: 0.5, lit: true });
  });
  belt(k, e.w, 0, e.len);
  facade(k, e, [wood(BELT + 0.6, ce.top)], o, (f) => {
    f.open({ s0: 2.6, s1: 12.1, y0: 23.3, y1: 26.3, panes: [8, 2], depth: 0.35, lit: true });
    f.open({ s0: 13.1, s1: 14.7, y0: 23.3, y1: 25.2, panes: [2, 1], depth: 0.35 });
    f.then((q) => { louvres(k, q, 2.6, 12.1, 25.3, 26.2, 4, 0.02, 0.4, LOUV, 0.05); louvres(k, q, 13.1, 14.7, 25.3, ce.top, 14, -0.02, 0.06, LOUV, 0.1); });
  });
  crownWall(k, e.w, ce, tint(WOOD, 0.95));
  // ---- roof and its plant
  layRoof(k, MAIN, envelope(MAIN), { color: METAL, lay: 'seam', pitch: 0.95, fascia: 0.42, fasciaColor: 0xa19a91, soffitColor: 0x9d958b });
  for (const b of PLANT) plant(k, b[0], b[1], b[2], b[3], 28.4, b[4], 0x9f9b96, 0.45);
  if (k.detail < 2) { for (const [u, v] of [[9, 19.2], [20, 19.2], [17.6, 19.2], [11.2, 19.2]]) k.lathe('stone', u, 33, v, [[1.1, 0], [1.1, 0.5], [0.8, 0.9], [0.7, 0.9], [0, 0.6]], 0xbfc2c2, 12); for (const [u, v] of [[-3, 15], [4, 15], [11, 15]]) k.column('stone', u, v, 34, 35.4, 0.35, 0.3, 0xc4c6c6, 8); }
}
const PLANT: [number, number, number, number, number][] = [[-24.6, 0.4, 9.4, 19.4, 32.5], [2, 13.2, 5.6, 10.8, 33], [13.4, 29, 7.6, 11, 32.2], [5.6, 12.6, 17, 21.6, 33], [16.4, 23.6, 17, 21.2, 33.6], [-4, 13, 13.6, 16.2, 34.1]];
const belt = (k: HallKit, w: WallRef, s0: number, s1: number) => { k.wbox('stucco', w, s0 - 0.2, s1 + 0.2, BELT, BELT + 0.6, 0, 0.22, tint(WOOD, 0.9), 'k'); if (k.detail === 0) k.wbox('stone', w, s0 - 0.3, s1 + 0.3, BELT + 0.5, BELT + 0.62, 0.2, 0.32, 0xa99f95, 'k'); };

/** Laboratories: board-like walls without windows, a glass stair at the corner, two roofs one under the other. */
function lab(k: HallKit, g: (u: number, v: number) => number): void {
  const o = { frame: FRAME, blinds: 0.2, blindColor: 0xd9d8d2 }, parts = LAB_N.length - 1;
  for (let i = 0; i < parts; i++) {
    const a = LAB_N[i], b = LAB_N[i + 1], e = wallAB(a, b), gs = (s: number) => g(a[0] + e.w.dir[0] * s - e.w.dir[1] * 1.4, a[1] + e.w.dir[1] * s + e.w.dir[0] * 1.4), low = Math.min(gs(0), gs(e.len / 2), gs(e.len)) - 1.2;
    if (e.len < 0.2) continue;
    if (i === 0 || i === 8) { // beside the flat roof, then up to the high one
      const cut = i === 0 ? N0 + 9.7 : 18.4, L1 = i === 0 ? cut : e.len;
      facade(k, { w: e.w, len: L1 }, [wood(low, 20.95, LABW)], { ...o, ground: gs }, (f) => {
        if (i === 8) for (const y of [10.7, 15.4]) for (const s of [3.2, 6.4, 12.4, 15.4]) { f.open({ s0: s - 0.7, s1: s + 0.7, y0: y, y1: y + 1.7, depth: 0.35 }); f.then((q) => louvres(k, q, s - 0.7, s + 0.7, y + 1.75, y + 2.7, 5, -0.02, 0.06, 0xd3d1cb, 0.1)); }
      });
      if (i === 0) { const w: WallRef = { p0: [a[0], a[1] - L1], dir: e.w.dir }, c = crown(LABS, [28.8, N0 - L1], [28.8, -21.5], 0.3); facade(k, { w, len: e.len - L1 }, [wood(low, c.top, LABW)], o); crownWall(k, w, c, tint(LABW, 0.95)); }
      continue;
    }
    const c = crown(LABS, a, b, 0.3);
    if (i >= 5 && i <= 7) { // glass stair
      curtain(k, e.w, 0, e.len, low, c.top || 24.6, 1.35, 1.45, 0x7e9a98, { lit: true });
      if (c.line.length) crownWall(k, e.w, c, 0x6d8583);
      continue;
    }
    facade(k, e, [wood(low, c.top, LABW)], { ...o, ground: gs }, (f) => { if (i === 2) f.open({ s0: e.len - 3.6, s1: e.len - 0.25, y0: gs(e.len - 2), y1: gs(e.len - 2) + 5.2, depth: 0.7, fill: 'blind' }); });
    crownWall(k, e.w, c, tint(LABW, 0.95));
  }
  // wall between the two roofs and over the flat one
  const up = wallAB([29.6, -21.2], [6.4, -24.1]);
  facade(k, up, [wood(23.1, 25, LABW)], o);
  for (const [a, b] of [[[1.5, -13.9], [20.4, -14.1]], [[20.4, -14.1], [20.4, -10.6]], [[20.4, -10.6], [28.8, -10.6]]] as [UV, UV][]) { const e = wallAB(a, b), c = crown(LABS, a, b, 0.3); if (e.w.dir[1] < -0.9 || c.line.length > 1) { facade(k, e, [wood(LAB, c.top || 24, LABW)], o); crownWall(k, e.w, c, tint(LABW, 0.95)); } }
  layRoof(k, LABS, envelope(LABS), { color: METAL, lay: 'seam', pitch: 0.95, fascia: 0.42, fasciaColor: 0xa19a91, soffitColor: 0x8f877e });
  roofDeck(k, [[1.5, N0], [E0, N0], [E0, -10.5], [1.5, -13.9]], LAB, 20.95, 0xb0aea6, 0x9b8d84, 0.3);
  plant(k, 12.6, 21, -19.4, -15.2, 25, 29, 0x9f9b96, 0.45);
  if (k.detail < 2) for (const u of [14.4, 17, 19.4]) k.lathe('stone', u, 29, -17.4, [[0.9, 0], [0.9, 1.2], [0.6, 1.6], [0, 1.7]], 0xc4c6c6, 12);
  // low wall of blue tiles on Hearst
  const h = g(17, -31);
  k.box('stone', 8, 25, h - 0.8, h + 1.0, -30.9, -30.55, 0x64798a);
}

/**
 * The upper walk along the west front. Newer ground data knows its height and leaves the structure to this module (`own`,
 * pipeline/levels.json), some bakes drew the deck themselves (`drawn`, then only the glass rooms under its edge stand here),
 * older ones have nothing (`none`).
 */
type Walk = 'own' | 'drawn' | 'none';
const walkOf = (w: LandmarkCtx['world'], g: (u: number, v: number) => number): Walk =>
  w.groundDetail?.terraces?.decks.some((d) => d.built === 'sutardja-dai-hall') ? 'own' : g(-34.5, 12) > 3.5 ? 'drawn' : 'none';
/** Slabs (u, v): walk, footbridge to the terrace of North Gate, and that terrace where the ground lacks it. */
const slabs = (m: Walk): [number, number, number, number][] => m === 'own' ? [[-37.5, W0, 2.6, 30], [-37.4, -33.5, -9.5, 2.6]] : [[-37.6, W0, 2, 45.5], [-37.4, -33.6, -11.5, 2], [-50.5, -9, -16, -11.5]];

/** Deck round the west front, glass rooms under it, lobby and canopy to the north, steps, south deck, bridge. */
function decks(k: HallKit, g: (u: number, v: number) => number, m: Walk): void {
  if (m === 'drawn') curtain(k, { p0: [-37.55, 4.2], dir: [0, 1] }, 0, 25, 0.1, 3.3, 1.5, 2.6, FRAME, { lit: true });
  else {
    const own = m === 'own', end = own ? 30 : 45.5, north = own ? -9.5 : -11.5;
    slabs(m).forEach(([a, b, c, d], i) => { k.box('stone', a, b, i === 2 ? 0 : 3.7, DECK, c, d, CONC, i === 2 ? 'bt' : 't'); k.upPoly('stone', [[a, DECK, c], [b, DECK, c], [b, DECK, d], [a, DECK, d]], 0xbdbab1); });
    const rails: [WallRef, number][] = [[{ p0: [-37.5, north], dir: [0, 1] }, end - north], [{ p0: [-33.6, 2], dir: [0, -1] }, 2 - north]];
    if (own) rails.push([{ p0: [-33.6, 2.7], dir: [1, 0] }, 3.6], [{ p0: [-37.5, 29.9], dir: [1, 0] }, 4]); else rails.push([{ p0: [-50.5, -11.5], dir: [1, 0] }, 13], [{ p0: [-33.6, -11.5], dir: [1, 0] }, 24]);
    for (const [w, l] of rails) rail(k, w, 0.1, l - 0.1, DECK, 1.1, -0.1, 0x53585a, 6);
    curtain(k, { p0: [-34.4, 4.2], dir: [0, 1] }, 0, end - 4.4, -0.6, 3.7, 1.5, 2.6, FRAME, { lit: true }); curtain(k, { p0: [W0, 4.2], dir: [-1, 0] }, 0, 4.6, -0.6, 3.7, 1.5, 2.6, FRAME, { lit: true });
    if (own) k.box('stone', -37.5, -33.4, -1.5, 3.7, 29.7, 30, CONC, 'bt');
    if (k.detail < 2) for (let v = own ? 4.5 : -5; v < end - 1; v += 6.2) k.column('stone', -36.6, v, Math.min(0, own ? 0 : g(-36.6, v)) - 1.6, 3.7, 0.28, 0.28, CONC, 10);
  }
  // lobby: two storeys of glass under a deep canopy
  k.box('stone', -33.9, 1.5, 8.35, CAN, -1.6, N0, 0xb6b1a8, '');
  if (k.detail < 2) { k.upPoly('stone', [[-33.9, CAN + 0.01, -1.6], [1.5, CAN + 0.01, -1.6], [1.5, CAN + 0.01, N0], [-33.9, CAN + 0.01, N0]], 0xa9a59c); for (const u of [-33]) k.column('stone', u, -0.8, DECK, 8.35, 0.2, 0.2, 0xc5c6c3, 10); }
  curtain(k, { p0: [1.5, -0.8], dir: [-1, 0] }, 0, 26.5, -0.8, 8.35, 1.5, 1.9, 0x63696b, { lit: true });
  curtain(k, { p0: [-25, -0.8], dir: [0, 1] }, 0, N0 + 0.8, -0.8, 8.35, 1.5, 1.9, 0x63696b, { lit: true });
  k.quad('stone', [-25, DECK, N0], [W0, DECK, N0], [W0, 8.4, N0], [-25, 8.4, N0], WOOD, 0.8);
  k.box('stone', W0, -25, 3.9, DECK, -1.6, N0, CONC, '');
  // steps up beside the glass
  for (const [u0, u1, a, b] of STEPS) flight(k, [[u0, -6.6], [u0, -2.2]], [[u1, -6.6], [u1, -2.2]], a, b, Math.round((b - a) / 0.16), 0xbab7ae);
  for (const [u0, u1, y] of LANDS) k.box('stone', u0, u1, y - 2.5, y, -6.6, -2.2, 0xbab7ae);
  for (const v of [-2.3, -6.5]) for (const [u0, u1, a, b] of STEPS) if (k.detail < 2) for (const d of [0, 1] as const) { const q: V3[] = [[u0, a + 0.9, v], [u1, b + 0.9, v], [u1, b + 0.96, v], [u0, a + 0.96, v]]; k.poly('stone', d ? q : q.reverse(), SILVER); }
  // south deck over the link, glazed at its west end
  k.box('stone', -28.6, 28, 0.3, SD, S0, 29.4, CONC, 'b');
  k.upPoly('stone', [[-28.6, SD + 0.02, S0], [28, SD + 0.02, S0], [28, SD + 0.02, 29.4], [-28.6, SD + 0.02, 29.4]], 0xcfccc3);
  curtain(k, { p0: [-28.62, S0], dir: [0, 1] }, 0.2, 6, DECK, SD - 0.4, 1.2, 1.25, 0x8fa5aa, { lit: true });
  curtain(k, { p0: [28.02, 29.4], dir: [0, -1] }, 0.2, 6, DECK + 0.3, SD - 0.4, 1.2, 1.25, 0x8fa5aa, {});
  for (const [w, l] of [[{ p0: [-28.6, 29.4], dir: [1, 0] }, 56.6], [{ p0: [-28.6, S0], dir: [0, 1] }, 6.2]] as [WallRef, number][]) rail(k, w, 0.1, l - 0.1, SD, 1.1, -0.1, SILVER);
  bridge(k);
}
const STEPS: [number, number, number, number][] = [[-28.4, -24, 0.1, 1.6], [-20, -15.6, 1.6, 3.1], [-11.6, -7.2, 3.1, 4.6]], LANDS: [number, number, number][] = [[-24, -20, 1.6], [-15.6, -11.6, 3.1], [-7.2, 1.2, 4.62]];

/** Footbridge to Cory Hall: a slim curved truss with glass sides and lamps like dishes. */
function bridge(k: HallKit): void {
  const a = 28, b = 45.2, v0 = 22.9, v1 = 26.4, y = 18.2, n = k.detail === 0 ? 8 : 4, sag = (t: number) => 1.75 * 4 * t * (1 - t) * 0.5 + 0.5;
  k.box('stone', a, b, y - 0.28, y, v0, v1, 0xc6c3ba, '');
  for (const v of [v0 + 0.1, v1 - 0.1]) {
    k.box('stone', a, b, y - 0.42, y - 0.1, v - 0.12, v + 0.12, 0xaaa59b, '');
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, u0 = a + (b - a) * t0, u1 = a + (b - a) * t1, p = y - 0.28 - sag(t0), q = y - 0.28 - sag(t1);
      sheet(k, [[u0, p, v - 0.12], [u1, q, v - 0.12], [u1, q, v + 0.12], [u0, p, v + 0.12]], 0xaaa59b, 0.2);
      for (const d of [-0.12, 0.12]) { const f: V3[] = [[u0, p - 0.2, v + d], [u1, q - 0.2, v + d], [u1, q, v + d], [u0, p, v + d]]; k.poly('stone', d > 0 ? f : f.reverse(), 0xaaa59b); }
      if (k.detail === 0) k.box('stone', u0 - 0.04, u0 + 0.04, p, y - 0.3, v - 0.04, v + 0.04, 0xaaa59b, 'bt');
    }
    if (k.detail < 2) { rail(k, { p0: [a, v], dir: [1, 0] }, 0, 15, y, 1.15, 0, SILVER, 6); k.box('stone', a, b, y, y + 0.2, v - 0.06, v + 0.06, SILVER, 'b'); for (const u of [32, 41]) { k.column('stone', u, v, y, y + 3.2, 0.06, 0.05, 0xc9c7c0, 6); k.lathe('stone', u, y + 3.1, v, [[0.08, 0], [0.62, 0.3], [0.62, 0.36], [0, 0.3]], 0xdedbd2, 12); } }
  }
}

function make(k: HallKit, g: (u: number, v: number) => number, m: Walk): void { main(k); lab(k, g); decks(k, g, m); }

const sutardja: Landmark = {
  id: 'sutardja-dai-hall',
  name: 'Sutardja Dai Hall',
  replaces: ['w24024350', 'w44075226'],
  views: [
    { name: 'From the north-west', pos: at3(-58, 2.4, -18), target: at3(-18, 14, 6) },
    { name: 'On the bridge to Cory Hall', pos: at3(39, 19.9, 24.6), target: at3(10, 19, 21) },
  ],
  clearTrees: [[-34, 0], [-34, 20], [-34, -8], [-18, -4.4], [-8, -4.4], [36, 24.6]].map(([u, v]) => ({ x: F.x(u, v), z: F.z(u, v), r: 4 })),
  clearProps: [[-34, 0], [-34, 10], [-34, 20], [-34, 30], [-34, 40], [-34, -8], [-24, -4.4], [-16, -4.4], [-8, -4.4]].map(([u, v]) => ({ x: F.x(u, v), z: F.z(u, v), r: 4.5 })),
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE, m = walkOf(ctx.world, g);
    const lod = buildLevels('sutardja-dai-hall', F, 46, patterned(ctx, F, 'cast boards', BOARDS), (k) => make(k, g, m), 60, 170);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F);
    roofSolids(s, walk, MAIN, envelope(MAIN), BELT, 2.4); roofSolids(s, walk, LABS, envelope(LABS), LAB, 1.2);
    s.walk(walk, 'sutardja-dai roofs');
    s.prism([[W0, N0], [E0, N0], [E0, S0], [W0, S0]], -2, BELT + 0.5);
    s.prism(LAB_N, -2, LAB); s.prism([[6.5, -25.8], [26.4, -28.6], [28.8, -21.5], [1.5, -24.7]], 4, 20.8);
    if (m !== 'drawn') for (const [a, b, c, d] of slabs(m)) s.box(a, b, c, d, 3.7, DECK);
    if (m === 'none') { s.box(-50.5, -9, -16, -11.7, -1, 3.7); s.box(-34.3, W0, 4, 44, -2, 3.7); s.box(-37.6, -37.4, -11.5, 45.5, DECK, DECK + 1.1); }
    // the ground stands at the deck's level under the walk: its edge is a wall, down to the road
    if (m === 'own') { s.box(-37.6, -37.4, 2.6, 30, -2, DECK + 1.1); s.box(-37.6, -33.5, 29.85, 30.05, -2, DECK + 1.1); s.box(-33.5, W0, 2.6, 2.8, -2, DECK + 1.1); for (const u of [-37.4, -33.6]) s.box(u - 0.05, u + 0.05, -9.5, 2.6, DECK, DECK + 1.1); }
    s.box(W0, -25, -1.6, N0, 0.5, DECK);
    s.box(-25, 1.5, -0.8, N0, -2, CAN); s.box(-33.9, 1.5, -1.6, N0, 8.35, CAN);
    for (const [u0, u1, a, b] of STEPS) flight(s.k, [[u0, -6.6], [u0, -2.2]], [[u1, -6.6], [u1, -2.2]], a, b, Math.round((b - a) / 0.16), 0, s);
    for (const [u0, u1, y] of LANDS) s.box(u0, u1, -6.6, -2.2, y - 2.5, y);
    s.box(-28.6, 28, S0, 29.4, 0, SD); s.box(28, 45.2, 22.9, 26.4, 17.6, 18.2);
    for (const v of [23, 26.3]) s.box(28, 43, v - 0.06, v + 0.06, 18.2, 19.35);
    s.box(-28.6, 28, 29.2, 29.4, SD, SD + 1.1);
    for (const [a, b, c, d, y] of PLANT) s.box(a, b, c, d, 28.4, y);
    return lod;
  },
};
export default sutardja;
