/**
 * Berkeley Haas Entrepreneurship Hub, 2232 Piedmont Avenue: a stuccoed house of 1909 by Julia Morgan and Ira Hoover, with a half-timbered bay under a gable
 * cut off flat between two raised ridges, reopened in 2025 with a terrace and a brick ramp before it and a deck with a pergola behind.
 *
 * Sources, all looked at:
 * - Three photographs at californiapreservation.org/awards/berkeley-entrepreneurship: the front square on, measured against the eaves of the lidar (61.5 pixels
 *   to a metre); the front from the south-east with path, steps and ramp; the back from the south-west. History there and at newsroom.haas.berkeley.edu (28 Feb 2025).
 * - Eaves 7.8, ridges 12.3, flat roof 11.85 over the ground behind at 110.8, cross gables 11.25, south wing 12, chimneys 12.9 and 13.1, block behind 6.45 with
 *   parapets 7.35, stair tower 9.4 and 10.3, pergola 5.7: USGS lidar 2021 (older than the terrace); NAIP aerial. Path, ramp and steps: OpenStreetMap ways 1375144045 to 1375144053.
 * No photograph shows the north side: it repeats the south one without the door. The planting is free; the signs beside the path are left out.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { along, guard, tube } from '../newer/parts';
import { facade, roofDeck } from '../north/flat';
import { crown, crownWall, envelope, flat, flight, layRoof, pE, pN, pS, pW, parapet, rect, roofSolids, type Face, type Wing } from '../north/parts';
import { GLYPHS } from '../south/parts';
import { leaves } from '../town/parts';
import { stop } from '../stadium-approach/parts';

const BASE = 110.8;
export const F = new Frame(422.858, 139.999, (-3.925 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
type Ground = (u: number, v: number) => number;

const STUCCO = 0xc9b8a2, REAR = 0xcabdad, BROWN = 0x7f5b48, ROOF = 0x766862, DECK = 0xaaa9a4, PALE = 0xd8d0c3, BRICK = 0x9b6f66, RAIL = 0x2c2f31, SEAT = 0x938976, WINE = 0x5c2c38;
/** Walls of the house, of its south wing, and the face of the cross gables either side. */
const H = { w: -9.6, e: 9.2, n: -6.5, s: 3, mid: -1.75 }, WING = { w: -5.5, e: -0.9, s: 5.9 }, X = { w: 3.3, e: 7.7, s: 3.4, n: -7 };
const WINGS: Wing[] = [
  { poly: rect(-10.1, 9.75, -7.35, -2.75), planes: [pN(-7.35, 7.8, 1.07), pS(-2.75, 11.85, 1)] },
  { poly: rect(-10.1, 9.75, -0.75, 3.85), planes: [pS(3.85, 7.8, 1.07), pN(-0.75, 11.85, 1)] },
  { poly: rect(-10.1, 9.75, -2.75, -0.75), planes: [flat(11.85)], color: DECK },
  { poly: rect(2.9, 8.1, -7.6, -3), planes: [pW(2.9, 8.5, 1.06), pE(8.1, 8.5, 1.06)] }, { poly: rect(2.9, 8.1, -0.5, 4), planes: [pW(2.9, 8.5, 1.06), pE(8.1, 8.5, 1.06)] },
  { poly: rect(-6.1, -0.4, -0.3, 6.4), planes: [pW(-6.1, 8.95, 1.07), pE(-0.4, 8.95, 1.07)] },
];
/** Block behind (its upper floor stands out), stair tower, deck. */
const B = { w: -13.4, out: -13.9, n: -3.6, t: -0.2, s: 3.3, deck: 6.45, top: 7.35 }, D = { w: -13.4, e: -5.5, s: 6, land: -12.2, st: 7.2, foot: -8.1, y: 2.85 };
/** Terrace, path (from the pavement up two flights of three) and ramp to the door in the south wall. */
export const T = { y: 2.42, floor: 2.9, p0: 3, p1: 5.1, a: 18.74, b: 17.74, mid: 2.1, c: 11.6, d: 10.7, ramp: 9.2, door: 1.9, foot: 1.78 };
const TERRACE: UV[] = [[9.2, 3], [17.6, 3], [16.4, -7.6], [9.2, -7.6]];

const P = (w: WallRef, s: number, y: number, o: number): V3 => { const [u, v] = along(w, s, o); return [u, y, v]; };
const strip = (k: HallKit, w: WallRef, a: [number, number], b: [number, number], t: number, out: number, color: number): void => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), p = (-dy / l) * (t / 2), q = (dx / l) * (t / 2); k.quad('stone', P(w, a[0] - p, a[1] - q, out), P(w, b[0] - p, b[1] - q, out), P(w, b[0] + p, b[1] + q, out), P(w, a[0] + p, a[1] + q, out), color);
};
/** Name in capitals and small letters from s rightwards, `h` the height of a capital. */
function name(k: HallKit, w: WallRef, s: number, y: number, text: string, h: number, color: number, out: number): void {
  const e = h / 6; let x = s; for (const c of text) { const thin = 'il'.includes(c), o = thin ? -1.4 : 0, adv = c === ' ' ? 2.8 : thin ? 2.4 : 'rt'.includes(c) ? 4.6 : 5.3; for (const g of GLYPHS[c] ?? []) for (let i = 0; i + 3 < g.length; i += 2) strip(k, w, [x + (g[i] + o) * e, y + g[i + 1] * e], [x + (g[i + 2] + o) * e, y + g[i + 3] * e], 0.19 * h, out, color); x += adv * e; }
}

/** Sashes side by side in brown frames; `lead`: small panes over them. */
function sashes(f: Face, s: number, n: number, w: number, y0: number, y1: number, lead = false): void {
  const o = { t: 0.13, trim: BROWN, depth: 0.16, out: 0.04 }; if (!lead || f.k.detail === 2) { f.group(s, n, w, 0.1, y0, y1, { ...o, panes: [1, 2], sill: BROWN }); return; }
  f.group(s, n, w, 0.1, y0, y1 - 0.74, { ...o, panes: [1, 1], sill: BROWN }); f.group(s, n, w, 0.1, y1 - 0.62, y1, { ...o, panes: [4, 3] });
}
/** Small window or louvre in a gable, over the level part of the wall. */
function attic(k: HallKit, w: WallRef, s: number, y0: number, y1: number, b: number, m: 'glass' | 'stone', arch = true): void {
  if (k.detail === 2) return; const h = b / 2, t = 0.08, seg = k.detail ? 4 : 8, ring = (r: number, o: number, y: number): V3[] => [P(w, s - r, y, o), P(w, s + r, y, o), ...(arch ? Array.from({ length: seg + 1 }, (_, i) => P(w, s + r * Math.cos((i * Math.PI) / seg), y1 - h + r * Math.sin((i * Math.PI) / seg), o)) : [P(w, s + r, y1, o), P(w, s - r, y1, o)])];
  k.poly('stone', ring(h + t, 0.02, y0 - t), BROWN); k.poly(m, ring(h, 0.035, y0), m === 'glass' ? 0xffffff : 0x3d2b22); k.wbox('stone', w, s - h - 0.12, s + h + 0.12, y0 - t - 0.05, y0 - t + 0.02, 0, 0.1, BROWN, 'k');
  if (m === 'stone' && !k.detail) for (let y = y0 + 0.08; y < y1 - h; y += 0.12) k.panel('stone', w, s - h, s + h, y, y + 0.05, 0.045, BROWN);
}
/** Stuccoed wall up to whatever roof stands over it. */
function wall(k: HallKit, a: UV, b: UV, y0: number, color: number, fn?: (f: Face, w: WallRef) => void, top?: number): void {
  const { w, len } = wallAB(a, b), c = top === undefined ? crown(WINGS, a, b, 0.05) : null; facade(k, { w, len }, [{ y0, y1: c ? c.top : top!, color }], { frame: BROWN, blinds: 0.1, depth: 0.16 }, fn && ((f) => fn(f, w))); if (c) crownWall(k, w, c, color);
}

/** Front on the avenue: the half-timbered bay on brackets, windows with leaded lights, trellis, louvres and the number. */
function front(k: HallKit, w: WallRef, c: number): void {
  k.wbox('stone', w, c - 4.1, c + 4.1, 6.6, 8.9, 0, 0.35, BROWN, 'k'); for (const d of [-2.96, -1.98, 2.04, 3.02]) { k.panel('glass', w, c + d - 0.44, c + d + 0.44, 7.12, 8.45, 0.362, 0xffffff, 1, { s0: d, y0: 7 }); if (k.detail < 2) k.panel('stone', w, c + d - 0.44, c + d + 0.44, 7.75, 7.81, 0.37, BROWN); }
  for (const [a, b] of [[-3.95, -3.6], [-1.1, 1.1], [3.64, 3.97]]) k.panel('stone', w, c + a, c + b, 7.12, 8.45, 0.362, 0xd3c3ad); if (k.detail === 2) return;
  for (const d of [-1.1, -0.37, 0.37]) { const [a, b] = [c + d + 0.04, c + d + 0.69]; strip(k, w, [a, 7.12], [b, 8.45], 0.1, 0.372, BROWN); strip(k, w, [b, 7.12], [a, 8.45], 0.1, 0.376, BROWN); if (d > -1) k.panel('stone', w, c + d - 0.06, c + d + 0.06, 7.12, 8.45, 0.38, BROWN); }
  k.wbox('stone', w, c - 4.25, c + 4.25, 8.72, 8.95, 0, 0.52, BROWN, 'k'); k.wbox('stone', w, c - 4.17, c + 4.17, 6.6, 6.98, 0, 0.43, 0x8b6651, 'k'); for (const d of [-3.64, -1.22, 1.33, 3.76]) { k.wbox('stone', w, c + d - 0.15, c + d + 0.15, 6.36, 6.6, 0, 0.38, BROWN, 'kt'); k.wbox('stone', w, c + d - 0.11, c + d + 0.11, 6.14, 6.36, 0, 0.2, BROWN, 'kt'); }
  for (const d of [-1.37, 1.37]) attic(k, w, c + d, 9.96, 10.9, 0.37, 'stone'); tube(k, P(w, c, 8.95, 0.08), P(w, c, 11.5, 0.08), 0.05, k.detail ? 4 : 6, 0xe3dccf); k.wbox('stone', w, c - 0.14, c + 0.14, 11.35, 11.7, 0, 0.2, 0xe3dccf, 'k');
  for (let i = 0; i < 5; i++) k.wbox('wood', w, c - 0.95 + i * 0.5, c - 0.89 + i * 0.5, T.y, 6.15, 0.08, 0.12, BROWN, 'kb'); for (let i = 0; i < 8; i++) k.wbox('wood', w, c - 1.05, c + 1.2, 2.95 + i * 0.42, 3.01 + i * 0.42, 0.12, 0.15, BROWN, 'k'); for (let i = 0; i < 4; i++) k.bush(H.e + 0.35, H.mid - 0.9 + i * 0.6, T.y + 0.3, 0.42, 0x4f6b38);
  if (!k.detail) name(k, w, c - 4.72, 4.85, '2232', 0.26, 0x3a322c, 0.015);
}

function house(k: HallKit): void {
  const near = k.detail < 2; layRoof(k, WINGS, envelope(WINGS), { color: ROOF, lay: 'shingle', pitch: 0.3, fascia: 0.24, fasciaColor: BROWN, soffitColor: BROWN });
  const plinth = (w: WallRef, s0: number, s1: number): void => { if (near) k.wbox('stone', w, s0, s1, -0.6, 3.57, 0, 0.07, STUCCO, 'kb'); };
  wall(k, [H.e, H.s], [H.e, H.n], 1, STUCCO, (f, w) => { const c = f.len / 2; sashes(f, c - 2.4, 2, 0.92, 3.66, 5.69, true); sashes(f, c + 2.47, 2, 0.92, 3.66, 5.69, true); f.then(() => { front(k, w, c); plinth(w, -0.07, f.len + 0.07); }); });
  // south: door at the head of the ramp, cross gable, wing
  wall(k, [WING.e, H.s], [H.e, H.s], -1, STUCCO, (f, w) => { const s = 1.2 - WING.e; f.open({ s0: s - 0.6, s1: s + 0.6, y0: T.floor, y1: 5.5, arch: true, fill: 'door', doorColor: 0x6d4329, depth: 0.45 }); sashes(f, s, 2, 0.6, 6.9, 8.3); f.then(() => { plinth(w, s + 0.75, f.len + 0.07); plinth(w, 0, s - 0.75); }); });
  for (const [a, b, r] of [[[X.w, X.s], [X.e, X.s], H.s], [[X.e, X.n], [X.w, X.n], H.n]] as [UV, UV, number][]) {
    wall(k, a, b, -1, STUCCO, (f, w) => { sashes(f, f.len / 2, 3, 0.82, 7, 8.35); sashes(f, f.len / 2, 3, 0.94, 3.66, 5.69, true); f.then(() => { plinth(w, -0.07, f.len + 0.07); attic(k, w, f.len / 2, 9.5, 10.2, 0.34, 'stone'); }); });
    for (const [p, q] of [[[a[0], r], a], [b, [b[0], r]]] as [UV, UV][]) wall(k, p, q, -1, STUCCO, undefined, 9);
  }
  wall(k, [WING.e, WING.s], [WING.e, H.s], -1, STUCCO, (f) => { sashes(f, f.len / 2, 2, 0.62, 3.8, 5.2); sashes(f, f.len / 2, 1, 0.8, 7, 8.4); });
  wall(k, [WING.w, WING.s], [WING.e, WING.s], -1, REAR, (f, w) => { const c = f.len / 2; sashes(f, c, 3, 0.8, 3.66, 5.69, true); sashes(f, c, 3, 0.8, 6.95, 8.5); sashes(f, c - 0.5, 1, 0.7, 0.55, 1.75); f.then(() => attic(k, w, c, 9.6, 10.6, 0.3, 'glass')); });
  wall(k, [WING.w, H.s], [WING.w, WING.s], -1, REAR, (f) => sashes(f, f.len / 2, 1, 0.9, 6.9, 8.4)); wall(k, [H.w, H.s], [WING.w, H.s], -1, REAR, (f) => { f.group(2.1, 2, 0.8, 0.06, D.y, 5, { panes: [1, 2], t: 0.12, trim: BROWN, fill: 'window' }); sashes(f, 2.1, 1, 0.7, 6.9, 8.3); });
  wall(k, [H.w, H.n], [H.w, H.s], -1, REAR, (f, w) => { sashes(f, 0.9 + 0.5, 1, 0.8, 3.8, 5.5); f.then(() => { for (const [v, m, a] of [[-2.95, 'glass', true], [-2.15, 'stone', false], [-1.35, 'glass', false], [-0.55, 'glass', true]] as [number, 'glass' | 'stone', boolean][]) attic(k, w, v - H.n, 9.95, a ? 11 : 10.85, 0.52, m, a); }); });
  wall(k, [H.e, H.n], [H.w, H.n], -1, STUCCO, (f, w) => { for (const u of [1, -3, -7]) { const s = H.e - u; sashes(f, s, 2, 0.7, 3.8, 5.5); sashes(f, s, 2, 0.7, 6.9, 8.3); } f.then(() => plinth(w, -0.07, f.len)); });
  for (const [u0, u1, v0, v1, y] of [[7.8, 8.9, -2.35, -1.15, 12.75], [-4.3, -2.4, -1.95, -1, 13]]) { k.box('stone', u0, u1, 11.7, y, v0, v1, 0xb5a791, 'b'); if (near) { k.box('stone', u0 - 0.08, u1 + 0.08, y - 0.62, y - 0.5, v0 - 0.08, v1 + 0.08, 0xb5a791, ''); k.box('stone', u0 - 0.08, u1 + 0.08, y - 0.15, y + 0.06, v0 - 0.08, v1 + 0.08, 0xa89b87, ''); } }
}

/** Block and stair tower behind, deck on its basement, pergola and outside stairs. */
function rear(k: HallKit, g: Ground): void {
  const near = k.detail < 2, cap = (ring: UV[], y: number, t: number): void => roofDeck(k, ring, y, t, 0x9c968c, 0xd9d0c3, 0.28), b = B;
  wall(k, [b.w, b.t], [b.w, b.s], -1, REAR, (f) => sashes(f, 2.1, 2, 0.66, 0.5, 1.75), 2.6); wall(k, [b.out, b.t], [b.out, b.s], 2.6, REAR, (f) => sashes(f, 1.7, 3, 0.64, 3.72, 5.8, true), b.top); wall(k, [b.out, b.s], [H.w, b.s], 2.6, REAR, undefined, b.top); wall(k, [H.w, b.t], [b.out, b.t], 2.6, REAR, undefined, b.top);
  k.quad('stone', [b.out, 2.6, b.t], [b.w, 2.6, b.t], [b.w, 2.6, b.s], [b.out, 2.6, b.s], REAR, 0.7); if (near) k.box('stone', b.out + 0.05, b.w, 2.2, 2.6, b.s - 0.6, b.s - 0.2, REAR, 't'); cap([[b.out, b.s], [H.w, b.s], [H.w, b.t], [b.out, b.t]], b.deck, b.top);
  for (const [n, s, y] of [[b.n, -1.9, 10.3], [-1.9, b.t, 9.4]]) { wall(k, [b.w, n], [b.w, s], -1, REAR, (f) => { if (y < 10) for (const [p, q] of [[3.9, 5.5], [7, 8.55]]) sashes(f, 0.85, 1, 0.62, p, q); else f.open({ s0: 0.5, s1: 1.35, y0: g(b.w - 0.5, n + 0.9) + 0.03, y1: 1.85, fill: 'door', doorColor: BROWN, depth: 0.12 }); }, y); wall(k, [b.w, s], [H.w, s], 2.6, REAR, undefined, y); wall(k, [H.w, n], [b.w, n], -1, REAR, undefined, y); cap([[b.w, s], [H.w, s], [H.w, n], [b.w, n]], y - 0.95, y); }
  // deck
  const d = D, f0 = g(d.foot, 6.6), n = Math.max(6, Math.round((d.y - f0) / 0.18)); wall(k, [d.w, b.s], [d.w, d.st], -1, REAR, (f) => { sashes(f, 1.15, 1, 0.75, 0.75, 2.05); f.open({ s0: 2.6, s1: 3.45, y0: Math.max(-0.15, g(d.w - 0.3, 6.3) + 0.02), y1: 1.95, fill: 'door', doorColor: BROWN, depth: 0.12 }); }, 3);
  k.poly('stone', [[d.w, -1, d.st], [d.foot, -1, d.st], [d.foot, f0 + 0.15, d.st], [d.land, 3, d.st], [d.w, 3, d.st]], REAR); k.quad('stone', [d.land, -1, d.s], [d.e, -1, d.s], [d.e, d.y, d.s], [d.land, d.y, d.s], REAR, 0.9); k.upPoly('stone', [[d.w, d.y, H.s], [d.e, d.y, H.s], [d.e, d.y, d.s], [d.w, d.y, d.s]], 0xb3a998); k.upPoly('stone', [[d.w, d.y, d.s], [d.land, d.y, d.s], [d.land, d.y, d.st], [d.w, d.y, d.st]], 0xb3a998);
  flight(k, [[d.foot, d.s], [d.foot, d.st - 0.02]], [[d.land, d.s], [d.land, d.st - 0.02]], f0, d.y, n, 0xb3a998);
  for (const u of [-12.95, -10.8, -8.6, -6.4]) { k.box('stone', u - 0.22, u + 0.22, d.y, 5.2, 5.42, 5.86, REAR, 'b'); if (near) k.box('stone', u - 0.3, u + 0.3, 5.05, 5.22, 5.34, 5.94, 0xd4c9b9, ''); } k.box('wood', -13.7, -5.6, 5.22, 5.44, 5.56, 5.72, BROWN, ''); k.box('wood', -13.7, -5.6, 5.22, 5.44, 3.36, 3.48, BROWN, ''); for (let u = -13.5; u < -5.7; u += k.detail === 2 ? 1.3 : 0.62) k.box('wood', u - 0.05, u + 0.05, 5.44, 5.64, 3.05, 6.75, BROWN, '');
  if (near) for (const l of deckRails(g)) guard(k, l, RAIL, 1, k.detail ? 2 : 6);
  if (!k.detail) for (let i = 0; i < 7; i++) k.bush(-14.4 - (i % 2) * 0.5, -0.4 + i * 1.2, g(-14.6, -0.4 + i * 1.2) + 0.15, 0.36 + 0.1 * (i % 3), [0x5d7a4a, 0x7b8a3f, 0x47653a][i % 3], 0.8, 1);
}
const deckRails = (g: Ground): V3[][] => [[[D.w + 0.1, 3, B.s + 0.1], [D.w + 0.1, 3, D.st - 0.1], [D.land, 3, D.st - 0.1], [D.foot, g(D.foot, 6.6) + 0.15, D.st - 0.1]], [[D.land + 0.3, D.y, D.s - 0.05], [D.e - 0.1, D.y, D.s - 0.05]]];

/** Terrace behind its seat wall, path, steps and ramp, tables. */
function garden(k: HallKit, g: Ground, solids?: Solids, walk?: HallKit): void {
  const t = T, steps: [number, number, number, number][] = [[t.a, t.b, t.foot, t.mid], [t.c, t.d, t.mid, t.y]]; for (const [a, b, y0, y1] of steps) flight(k, [[a, t.p0], [a, t.p1]], [[b, t.p0], [b, t.p1]], y0, y1, 3, BRICK, solids);
  const line: [UV[], number[]][] = [[[[17.55, 2.86], [11.75, 2.86]], [t.y + 0.35]], [[[17.6, 2.86], [16.4, -7.7]], [t.y + 0.35]], [[[16.5, -7.7], [13.8, -7.7]], [t.y + 0.35]], [[[10.2, -7.7], [9.2, -7.7]], [t.y + 0.35]], ...([[18.9, 15.4, 2.55], [15.4, 11.4, 2.9], [11.4, 7.4, 3.2], [7.4, 3.4, 3.45], [3.4, -0.9, 3.75]].map(([a, b, y]) => [[[a, t.p1 + 0.15], [b, t.p1 + 0.15]], [y]]) as [UV[], number[]][])];
  for (const [p, y] of line) parapet(k, p, p.map(() => 0.4), p.map(() => y[0]), 0.3, PALE, undefined, solids);
  const floors: V3[][] = [TERRACE.map(([u, v]): V3 => [u, t.y, v]), [[t.b, t.mid, t.p0], [t.c, t.mid, t.p0], [t.c, t.mid, t.p1], [t.b, t.mid, t.p1]], [[t.d, t.y, t.p0], [t.ramp, t.y, t.p0], [t.ramp, t.y, t.p1], [t.d, t.y, t.p1]], [[t.ramp, t.y, t.p0], [t.door, t.floor, t.p0], [t.door, t.floor, t.p1], [t.ramp, t.y, t.p1]], [[t.door, t.floor, t.p0], [WING.e, t.floor, t.p0], [WING.e, t.floor, t.p1], [t.door, t.floor, t.p1]]];
  flight(k, [[13.6, -8.3], [10.4, -8.3]], [[13.6, -7.6], [10.4, -7.6]], Math.min(t.y - 0.1, g(12, -8.3)), t.y, 2, PALE, solids);
  if (walk) { for (const f of floors) walk.upPoly('tile', f, 0); return; } floors.forEach((f, i) => k.upPoly('stone', f, i ? BRICK : 0xd9d4ca));
  for (let u = 20.4; u > t.a; u -= 0.85) { const b = Math.max(t.a, u - 0.85), q = (x: number, v: number): V3 => [x, Math.max(t.foot - 0.06, g(x, v)) + 0.03, v]; k.upPoly('stone', [q(u, t.p0), q(b, t.p0), q(b, t.p1), q(u, t.p1)], BRICK); }
  if (k.detail === 2) return;
  for (const l of pathRails()) guard(k, l, RAIL, 0.95, 0, 1.5);
  const w = wallAB([17.75, 2.86], [16.55, -7.7]).w; if (!k.detail) name(k, w, 0.5, t.y - 0.13, 'Berkeley Haas Entrepreneurship Hub', 0.24, 0x3b332d, 0.012);
  for (const [u0, u1, v0, v1] of [[11.8, 17.2, 1.5, 2.7], [13.9, 16.2, -7.55, -6.1]]) k.box('stone', u0, u1, t.y, t.y + 0.18, v0, v1, 0x5d4737, 'b');
  for (const [u, v, h] of [[13, 2, 3.4], [15.2, -6.8, 3.1], [9.9, -7.2, 2.6]]) { k.column('wood', u, v, t.y, t.y + h * 0.7, 0.06, 0.03, 0x5b4a3f, 5); for (let i = 0; i < (k.detail ? 3 : 8); i++) { const a = i * 2.4 + u, d = i ? 0.42 + 0.25 * (i % 3) : 0; leaves(k, u + Math.cos(a) * d, v + Math.sin(a) * d, t.y + h * (0.48 + 0.065 * i), k.detail ? 0.85 : 0.6, i % 2 ? WINE : 0x74424a, 0.8); } }
  for (let i = 0; i < 9; i++) { const n = i < 6, u = n ? 11.9 + i * 0.95 : 14.2 + (i - 6) * 0.75; leaves(k, u, n ? 2.1 + 0.3 * Math.sin(i * 2) : -7, t.y + 0.35, 0.42, [0x5f7d3f, 0x8f9440, 0x4c6a3d][i % 3], 0.8); }
  for (const [u, v] of TABLES) { k.column('metal', u, v, t.y, t.y + 0.7, 0.05, 0.05, SEAT, 5); k.box('metal', u - 0.4, u + 0.4, t.y + 0.7, t.y + 0.74, v - 0.4, v + 0.4, SEAT, ''); if (!k.detail) for (let i = 0; i < 4; i++) k.sub(u, v, i * 90 + 17, () => { const y = t.y; k.box('metal', -0.23, 0.23, y + 0.4, y + 0.44, 0.5, 0.95, SEAT, ''); k.box('metal', -0.23, 0.23, y + 0.55, y + 0.88, 0.95, 0.98, SEAT, 'b'); for (const s of [-0.22, 0.22]) { k.box('metal', s - 0.02, s + 0.02, y, y + 0.62, 0.5, 0.53, SEAT, 'b'); k.box('metal', s - 0.02, s + 0.02, y, y + 0.88, 0.94, 0.97, SEAT, 'b'); } }); }
}
const TABLES: UV[] = [[11.7, 0.2], [14.6, 0], [12, -2.7], [14.9, -3], [12.1, -5.4]];
const pathRails = (): V3[][] => { const t = T, z = t.p1 - 0.08; return [[[t.a + 0.1, t.foot, z], [t.b, t.mid, z], [t.b - 0.5, t.mid, z]], [[t.c + 0.2, t.mid, z], [t.d, t.y, z], [t.ramp, t.y, z], [t.door, t.floor, z], [-0.4, t.floor, z]], [[t.a + 0.1, t.foot, t.p0 + 0.1], [t.b, t.mid, t.p0 + 0.1], [t.b - 0.5, t.mid, t.p0 + 0.1]], [[t.c + 0.2, t.mid, t.p0 + 0.1], [t.d, t.y, t.p0 + 0.1]], [[t.ramp - 0.1, t.y, 3.62], [2.2, t.floor - 0.02, 3.62]]]; };

const lm: Landmark = {
  id: 'entrepreneurship-hub',
  name: 'Berkeley Haas Entrepreneurship Hub',
  replaces: ['w118112324'],
  views: [{ name: 'Entrepreneurship Hub from Piedmont', pos: at(23, 4.4, 9), target: at(9, 6, -1) }],
  clearTrees: [[13, -2.5, 6], [16, 4, 2], [11, 4, 2], [6, 4.2, 2], [2, 4.2, 2], [-10, 5, 3.4]].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  clearProps: [[13, -2.5, 7.4], [18.5, 4, 1.8], [15, 4, 2], [11, 4, 2], [6, 4.2, 2], [2, 4.2, 2], [-10, 5.4, 4.2]].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE, lod = buildLevels('entrepreneurship-hub', F, 18, hallMaterials(ctx), (k) => { house(k); rear(k, g); garden(k, g); }, 45, 150);
    const kit = new HallKit(F), s = new Solids(ctx, kit), walk = new HallKit(F); roofSolids(s, walk, WINGS, envelope(WINGS), 7.8, 0.6);
    s.box(H.w, H.e, H.n, H.s, -1, 8); s.box(WING.w, WING.e, H.s, WING.s, -1, 8.6); s.box(X.w, X.e, H.s, X.s, -1, 8.4); s.box(X.w, X.e, X.n, H.n, -1, 8.4); s.box(B.w, H.w, B.t, B.s, -1, 2.6); s.box(B.out, H.w, B.t, B.s, 2.6, B.deck); s.box(B.w, H.w, B.n, -1.9, -1, 9.35); s.box(B.w, H.w, -1.9, B.t, -1, 8.45);
    s.box(D.w, D.e, H.s, D.s, -1, D.y); s.box(D.w, D.land, D.s, D.st, -1, D.y); const f0 = g(D.foot, 6.6); flight(kit, [[D.foot, D.s], [D.foot, D.st]], [[D.land, D.s], [D.land, D.st]], f0, D.y, Math.max(6, Math.round((D.y - f0) / 0.18)), 0, s); for (const u of [-12.95, -10.8, -8.6, -6.4]) s.box(u - 0.22, u + 0.22, 5.42, 5.86, D.y, 5.2); for (const l of deckRails(g)) stop(s, l, 1);
    s.prism(TERRACE, 0.4, T.y); s.box(T.c, T.b, T.p0, T.p1, 0.4, T.mid); s.box(WING.e, T.door, T.p0, T.p1, 0.4, T.floor); s.box(T.ramp, T.d, T.p0, T.p1, 0.4, T.y); garden(kit, g, s, walk); for (const [u, v] of TABLES) s.box(u - 0.4, u + 0.4, v - 0.4, v + 0.4, T.y, T.y + 0.74); for (const l of pathRails()) stop(s, l, 0.95); s.walk(walk, 'entrepreneurship-hub floors');
    ctx.addLamp(...at(1.2, 5.75, 3.4), { intensity: 0.5 });
    return lod as THREE.Object3D;
  },
};

export default lm;
