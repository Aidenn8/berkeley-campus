/**
 * North Gate Hall, the old architecture school ("the Ark", John Galen Howard, 1906 to 1912): shingled wings with low hipped and
 * gabled roofs stepping up Hearst Avenue round a brick court, closed on the south by Walter Steilberg's library wing of concrete
 * panels (1936). With the round forecourt of the North Gate: curved wall, bollards and the two stone pylons.
 *
 * Sources, all looked at:
 * - Daniella Thompson, Berkeley Architectural Heritage Association, with photographs of every side (2004), the Ark in 1908 and
 *   the roof plan of 1912: https://old.berkeleyheritage.com/berkeley_landmarks/northgate_hall.html
 * - Wikimedia Commons, "North Gate Hall UC Berkeley" (west front, 2022), "North Gate Hall, Berkeley, CA" (from Hearst) and
 *   two more of the forecourt; "North Gate Hall courtyard, UC Berkeley"; "2009:11:18 Berkeley students protest fee hikes" 1 and 2
 *   (the pylons' foot and the western wall); Flickr, a pylon from the south-west (its head).
 * - Entrances in the court and on the south-east: https://dac.berkeley.edu/north-gate-hall
 * - Roof planes, ridges and eaves, the pylons (7.5 m) and the ground: USGS lidar 2021; colours and skylights: NAIP aerial.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, lettering, type UV, type V3 } from '../halls/kit';
import { envelope, flat, flight, layRoof, pE, pN, pS, pW, parapet, rect, roofSolids, tint, type Face, type Wing } from '../north/parts';
import { patterned } from '../north/pattern';
import { guard } from '../newer/parts';
import { pergola, sideOf, vine, type Box } from '../town/parts';
import { SHINGLES, block } from '../campus/parts';

const BASE = 97.71;
const F = new Frame(-157.7113, -311.6118, (-9.552 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const DARK = 0x36322f, BROWN = 0x4d443d, GOLD = 0x84674d, WOOD = 0x604a42, ROOF = 0x6b6058, EAVE = 0x40342f, PANEL = 0xc9c4b9, COURT = 3.45;

// Roofs: eave lines, heights and slopes read off the lidar. Order: first building, its four dormers, link to the drafting rooms,
// drafting rooms with three raised bays to the north, lecture hall with the skirt under its gable, exhibition hall, gallery, library.
const A: Box = [-28.5, -19.5, -19.7, 0.2], C: Box = [-19.5, -15.7, -19.7, -9.5], D: Box = [-15.7, 17.2, -19.8, -9.4], E: Box = [5.7, 18.7, -9.4, 7.7], G: Box = [17.2, 28.5, -19.9, 2.3], L: Box = [-25.7, -16.0, 0.2, 11.0];
const LA: Box = [-28.0, -19.8, 11.0, 19.8], LM: Box = [-19.8, -16.7, 11.2, 19.6], LB: Box = [-16.7, 1.0, 11.0, 19.8];
const BAYS: [number, number][] = [[-11.8, -5.1], [-3.3, 4.0], [5.9, 13.3]];
const WOODEN: Wing[] = [
  { poly: rect(-29.25, -18.85, -20.35, 0.6), planes: [pW(-29.25, 6.6, 0.465), pE(-18.85, 6.6, 0.465), pN(-20.35, 6.45, 0.5), pS(0.6, 6.4, 0.5)] },
  { poly: rect(-25.5, -22.6, -18.8, -14), planes: [pW(-25.5, 8.05, 0.4), pE(-22.6, 8.05, 0.4)] },
  { poly: rect(-25.5, -22.6, -6, -1.2), planes: [pW(-25.5, 8.05, 0.4), pE(-22.6, 8.05, 0.4)] },
  { poly: rect(-23.5, -19.9, -15.1, -12.3), planes: [pN(-15.1, 8.1, 0.4), pS(-12.3, 8.1, 0.4)] },
  { poly: rect(-23.5, -19.9, -8.9, -6.1), planes: [pN(-8.9, 8.1, 0.4), pS(-6.1, 8.1, 0.4)] },
  { poly: rect(-19.6, -15.2, -20.35, -8.9), planes: [pN(-20.35, 6.9, 0.35), pS(-8.9, 6.6, 0.35), flat(7.85)] },
  { poly: rect(-16.4, 17.4, -20.5, -8.85), planes: [pN(-20.5, 9.75, 0.5), pS(-8.85, 9.45, 0.5)] },
  ...BAYS.map(([a, b]): Wing => ({ poly: rect(a - 0.25, b + 0.25, -20.45, -15.6), planes: [pN(-20.45, 10.8, 0.22)] })),
  { poly: rect(4.75, 19.5, -10, 7.0), planes: [pW(4.75, 8.55, 0.5), pE(19.5, 8.55, 0.5)] },
  { poly: rect(4.85, 19.4, 5.6, 9.2), planes: [pS(9.2, 9.15, 0.52), pW(4.85, 8.6, 0.5), pE(19.4, 8.6, 0.5)] },
  { poly: rect(16.75, 29.15, -20.6, 3.0), planes: [pW(16.75, 11.35, 0.5), pE(29.15, 11.35, 0.5), pN(-20.6, 11.8, 0.5), pS(3.0, 11.5, 0.48)] },
  { poly: rect(-26.35, -15.7, 0.3, 11.1), planes: [flat(6.75)] },
];
const PALE: Wing[] = [
  { poly: rect(-28.35, -19.45, 10.65, 20.2), planes: [pN(10.65, 8.35, 0.17), pS(20.2, 8.35, 0.17)], color: 0x6f6861 },
  { poly: rect(-19.8, -16.7, 10.9, 20.0), planes: [pN(10.9, 6.65, 0.1), pS(20.0, 6.65, 0.1)], color: 0x716b66 },
  { poly: rect(-17.05, 1.35, 10.65, 20.2), planes: [pN(10.65, 7.4, 0.16), pS(20.2, 7.4, 0.16)], color: 0x6b6468 },
];

/** Balcony box of sawn boards on three beams, with its window. */
function balcony(k: HallKit, f: Face, s: number, y: number): void {
  f.group(s, 1, 0.75, 0, y + 0.55, y + 2.1, { panes: [2, 3], t: 0.12 });
  f.then((w) => {
    if (k.detail === 2) return;
    k.wbox('stone', w, s - 0.95, s + 0.95, y + 0.02, y + 0.12, 0, 0.8, WOOD);
    k.wbox('stone', w, s - 1.0, s + 1.0, y + 0.82, y + 0.94, 0.7, 0.86, WOOD);
    for (const e of [-1, 1]) { k.wbox('stone', w, s + e * 0.95 - 0.05, s + e * 0.95 + 0.05, y, y + 0.94, 0, 0.8, WOOD, 'k'); if (k.detail === 0) k.wbox('stone', w, s + e * 0.7 - 0.09, s + e * 0.7 + 0.09, y - 0.2, y + 0.02, 0, 0.62, WOOD, 'k'); }
    if (k.detail === 0) for (let i = 0; i < 6; i++) k.wbox('stone', w, s - 0.85 + i * 0.31, s - 0.7 + i * 0.31, y + 0.1, y + 0.84, 0.74, 0.8, WOOD, 'bt');
    else k.wbox('stone', w, s - 0.95, s + 0.95, y + 0.1, y + 0.84, 0.74, 0.8, WOOD, 'bt');
  });
}

function wooden(k: HallKit, g: (u: number, v: number) => number): void {
  const face = { frame: 0x7c5d50, trim: WOOD, blinds: 0.5, blindColor: 0xd8d5cb, depth: 0.1, shade: 0.92 }, mat = 'stucco' as const;
  const rows = (f: Face, s: number, n: number, y0: number, y1: number, w = 0.82, p: [number, number] = [2, 3]): void => f.group(s, n, w, 0.1, y0, y1, { panes: p, t: 0.12 });
  layRoof(k, WOODEN, envelope(WOODEN), { color: ROOF, lay: 'shingle', pitch: 0.4, fascia: 0.22, fasciaColor: EAVE, soffitColor: 0x4a352c });
  block(k, A, WOODEN, { y0: -1.4, color: DARK, mat, face, ground: g, skip: 'E', on: {
    W: (f) => { // towards the forecourt; s = v + 19.7
      balcony(k, f, 2.8, 3.7); balcony(k, f, 16.9, 3.7);
      rows(f, 9.9, 9, 4.55, 6.15);
      rows(f, 5.4, 3, 1.75, 3.4); rows(f, 14.1, 1, 2.1, 3.0, 0.6); rows(f, 16.6, 1, 2.1, 3.0, 0.6);
      f.open({ s0: 9.3, s1: 10.5, y0: 1.2, y1: 3.4, fill: 'door', doorColor: 0x5c4036, depth: 0.25 });
      rows(f, 8.55, 1, 1.75, 3.35, 0.6); rows(f, 11.25, 1, 1.75, 3.35, 0.6);
      f.then((w) => { // hood of rafters over the door
        k.wbox('stone', w, 8.0, 11.8, 3.62, 3.82, 0.9, 1.08, WOOD); k.wbox('stone', w, 8.0, 11.8, 3.6, 3.82, 0, 0.1, WOOD, 'k');
        for (let i = 0; i < (k.detail === 0 ? 8 : 4); i++) k.wbox('stone', w, 8.1 + i * (k.detail === 0 ? 0.5 : 1.17), 8.2 + i * (k.detail === 0 ? 0.5 : 1.17), 3.82, 3.95, 0, 1.45, WOOD, 'k');
        for (const s of [8.15, 11.65]) k.wbox('stone', w, s - 0.07, s + 0.07, 1.1, 3.62, 0.92, 1.06, WOOD, 'tb');
      });
    },
    S: (f) => { rows(f, 1.35, 3, 4.65, 6.1, 0.6); },
    N: (f) => { rows(f, 4.6, 9, 4.6, 6.1, 0.8); rows(f, 1.4, 1, 1.6, 2.2, 0.6, [2, 2]); rows(f, 7.3, 2, 1.5, 2.1, 0.6, [2, 2]); },
  } });
  // windows in the fronts of the dormers
  for (const [b, s] of [[[-25.2, -22.9, -18.5, -15], 'N'], [[-25.2, -22.9, -5, -1.5], 'S'], [[-23, -20.2, -14.8, -12.6], 'E'], [[-23, -20.2, -8.6, -6.4], 'E']] as [Box, 'N' | 'S' | 'E'][]) {
    const { w, len } = sideOf(b, s), y = s === 'E' ? 7.3 : 7.3;
    k.wbox('stone', w, 0.1, len - 0.1, y, 8.2, -0.5, 0, WOOD, 'k');
    if (k.detail < 2) { k.alwaysLit = 'never'; k.panel('glass', w, 0.3, len - 0.3, 7.6, 8.05, 0.02, 0xffffff); k.alwaysLit = false; if (k.detail === 0) for (let s1 = 0.3; s1 < len - 0.25; s1 += (len - 0.6) / 6) k.panel('stone', w, s1 - 0.025, s1 + 0.025, 7.6, 8.05, 0.035, WOOD); }
  }
  block(k, C, WOODEN, { y0: -1, color: DARK, mat, face, ground: g, skip: 'WE', on: { N: (f) => rows(f, 1.9, 4, 4.7, 5.9, 0.75) } });
  block(k, D, WOODEN, { y0: -0.5, color: BROWN, mat, face, ground: g, skip: 'E', drop: 0.1, on: {
    N: (f) => { // towards Hearst Avenue; s = 17.2 - u
      for (const [a, b] of BAYS) { const s = 17.2 - (a + b) / 2; rows(f, s, 7, b > 5 ? 5.6 : 4.5, b > 5 ? 6.9 : 5.95, 0.78); }
    },
    S: (f) => { // over the pergola; s = u + 15.7
      rows(f, 3.9, 3, 7.4, 8.85, 0.7); rows(f, 8.0, 2, 7.5, 8.85, 0.7); rows(f, 13.2, 3, 7.5, 8.85, 0.7); rows(f, 18.2, 2, 7.5, 8.85, 0.7);
      for (const [a, b] of [[0.4, 3.2], [3.6, 6.4], [6.8, 9.2], [11.0, 13.4], [13.8, 16.6], [17.0, 20.6]]) glaze(f, a, b, a > 16 ? 4.75 : 4.15);
      f.open({ s0: 9.75, s1: 10.65, y0: COURT, y1: 5.75, fill: 'door', doorColor: 0x7d5f52, depth: 0.12 });
      rows(f, 9.45, 1, 4.2, 6.4, 0.22, [1, 5]); rows(f, 10.95, 1, 4.2, 6.4, 0.22, [1, 5]);
    },
  } });
  for (const [a, b] of BAYS) { // drafting room windows up to the raised roofs, glass in the roofs
    const bx: Box = [a, b, -20.02, -15.5];
    block(k, bx, [], { y0: 7.3, y1: 10.7, color: BROWN, mat, face, skip: 'S', on: { N: (f, len) => rows(f, len / 2, 8, 7.75, 10.35, (len - 1.2) / 8 - 0.1, [2, 5]) } });
    k.upPoly('metal', [[a + 0.2, 10.93, -19.9], [b - 0.2, 10.93, -19.9], [b - 0.2, 11.45, -17.4], [a + 0.2, 11.45, -17.4]], a < -10 ? 0x9db4bf : 0x7d898c);
  }
  block(k, E, WOODEN, { y0: 2.5, color: GOLD, mat, face, ground: g, skip: 'N', on: {
    W: (f) => { rows(f, 8.2, 11, 6.75, 8.0, 0.76); f.open({ s0: 14.9, s1: 15.9, y0: 4.2, y1: 6.5, fill: 'door', doorColor: 0x6a4d43, depth: 0.1 }); },
    S: (f) => { rows(f, 9.8, 1, 5.5, 7.0, 0.8); },
    E: (f) => { f.open({ s0: 2.0, s1: 3.8, y0: 5.0, y1: 7.2, fill: 'door', doorColor: 0x5a4138, depth: 0.2 }); },
  } });
  block(k, G, WOODEN, { y0: 2.5, color: GOLD, mat, face, ground: g, on: {
    E: (f) => { balcony(k, f, 3.2, 8.4); rows(f, 3.2, 3, 6.6, 7.95); rows(f, 11, 4, 7.0, 8.2); rows(f, 18.6, 3, 7.4, 8.6); balcony(k, f, 18.6, 8.9); },
    S: (f) => { rows(f, 3.4, 3, 6.5, 7.9); rows(f, 8.4, 2, 6.5, 7.9); balcony(k, f, 9.6, 8.3); },
    N: (f) => { rows(f, 3.4, 4, 8.0, 10.3, 0.75, [2, 4]); rows(f, 8, 4, 8.0, 10.3, 0.75, [2, 4]); },
    W: (f) => { rows(f, 10.8, 2, 9.9, 11.0, 0.7); },
  } });
  // the gallery between the first building and the library: two bands of windows to the west, glass to the court
  block(k, L, WOODEN, { y0: 0, y1: 6.5, color: BROWN, mat, face, ground: g, skip: 'NS', on: {
    W: (f) => { rows(f, 5.4, 11, 4.75, 6.2, 0.84); rows(f, 2.9, 4, 2.2, 3.55, 0.84); rows(f, 7.8, 4, 2.2, 3.55, 0.84); },
    E: (f) => { for (let i = 0; i < 4; i++) glaze(f, 0.35 + i * 2.65, 2.75 + i * 2.65, 4.1); },
  } });
  // flues along the ridge: a brick chimney and three capped ventilators
  k.box('stone', -26.45, -25.5, 7.2, 10.9, -12.45, -11.5, 0x70584d); k.box('stone', -26.55, -25.4, 10.9, 11.12, -12.55, -11.4, 0x6c5247);
  if (k.detail === 0) { for (let y = 8.2; y < 10.8; y += 0.22) k.box('stone', -26.46, -25.49, y, y + 0.02, -12.46, -11.49, 0xa98a7a, 'tb'); for (const [u, v] of [[-26.2, -12.2], [-25.75, -12.2], [-26.2, -11.75], [-25.75, -11.75]]) k.column('stone', u, v, 11.12, 11.4, 0.14, 0.13, 0xa5694f, 6); }
  for (const [u, v, y] of [[-24, -10.3, 10.5], [-24, -5.2, 10.4], [-24.2, -17.2, 9.9], [-16.2, -15.4, 9.6]]) {
    k.box('stone', u - 0.35, u + 0.35, 7.4, y - 0.45, v - 0.35, v + 0.35, 0x8a6558);
    if (k.detail === 2) { k.box('stone', u - 0.5, u + 0.5, y - 0.45, y, v - 0.5, v + 0.5, 0x8a5b4c); continue; }
    for (let i = 0; i < 3; i++) k.box('stone', u - 0.55, u + 0.55, y - 0.45 + i * 0.17, y - 0.36 + i * 0.17, v - 0.55, v + 0.55, 0x836054, '');
    k.box('stone', u - 0.42, u + 0.42, y - 0.45, y - 0.02, v - 0.42, v + 0.42, 0x4a322b);
  }
}
/** Glass wall of small square panes between posts, a low shingled sill under it. */
function glaze(f: Face, s0: number, s1: number, y0: number): void {
  const n = Math.max(2, Math.round((s1 - s0) / 0.36));
  f.open({ s0, s1, y0, y1: 6.35, panes: [n, 6], lit: true, blind: 0 });
  f.then((w) => { for (const s of [s0 - 0.2, s1 + 0.2]) f.k.wbox('stone', w, s - 0.11, s + 0.11, COURT - 0.2, 6.75, 0, 0.16, WOOD, 'kb'); f.k.wbox('stone', w, s0 - 0.1, s1 + 0.1, y0 - 0.12, y0, 0, 0.1, WOOD, 'k'); f.k.wbox('stone', w, s0 - 0.2, s1 + 0.2, 6.38, 6.62, 0, 0.1, WOOD, 'k'); });
}

function library(k: HallKit, g: (u: number, v: number) => number): void {
  const joints = { pitch: 0.61, block: 1.22, dark: 0.84, w: 0.015 }, o = { y0: -0.8, color: PANEL, joints, ground: g, face: { frame: 0x4a3a33, trim: 0x57453c, blinds: 0.3, depth: 0.16, shade: 0.94 } };
  layRoof(k, PALE, envelope(PALE), { color: 0x6d6661, lay: 'flat', fascia: 0.2, fasciaColor: 0x8d877d, soffitColor: 0xa39d92 });
  block(k, LA, PALE, { ...o, skip: 'E', on: { W: (f) => f.then((w) => {
    k.wbox('stone', w, 3.55, 5.25, 1.2, 7.5, -0.02, 0.06, 0x57453c, 'kb');
    for (let i = 0; i < 3; i++) for (const s of [3.7, 4.45]) k.panel('glass', w, s, s + 0.65, 1.4 + i * 2.1, 2.85 + i * 2.1, 0.075, 0xffffff, 1, { s0: 3.7, y0: 1.4 + i * 2.1 });
    if (k.detail === 0) for (let i = 0; i < 3; i++) k.panel('stone', w, 3.7, 5.1, 2.1 + i * 2.1, 2.15 + i * 2.1, 0.085, 0x57453c);
  }), S: (f) => f.then((w) => k.panel('metal', w, 0.8, 1.6, 7.0, 7.9, 0.02, 0x35302c)) } });
  block(k, LM, PALE, { ...o, skip: 'EW', on: { S: (f) => { f.group(1.55, 3, 0.62, 0.14, 4.6, 6.0, { panes: [1, 2], t: 0, sill: PANEL }); f.group(0.75, 1, 0.75, 0, 1.75, 2.9, { panes: [1, 2], t: 0, sill: PANEL }); f.group(2.35, 1, 0.75, 0, 1.75, 2.9, { panes: [1, 2], t: 0, sill: PANEL }); } } });
  block(k, LB, PALE, { ...o, on: {
    S: (f) => {
      f.group(1.0, 1, 0.75, 0, 1.85, 2.95, { panes: [1, 2], t: 0, sill: PANEL }); f.open({ s0: 2.5, s1: 3.45, y0: 0.95, y1: 3.1, fill: 'door', doorColor: 0x93312d, depth: 0.12 });
      for (const s of [3.6, 7.6, 11.6, 15.4]) f.group(s, s > 5 ? 2 : 1, 0.75, 0.12, 4.7, 6.1, { panes: [1, 2], t: 0, sill: PANEL });
      for (const s of [7.6, 11.6]) f.group(s, 1, 0.8, 0, 2.4, 3.5, { panes: [1, 2], t: 0, sill: PANEL });
    },
    E: (f) => { f.open({ s0: 3.9, s1: 4.8, y0: 3.1, y1: 5.2, fill: 'door', doorColor: 0x3f3833, depth: 0.16 }); f.group(1.6, 1, 0.8, 0, 4.2, 5.0, { t: 0.08, trim: 0x57453c }); },
    N: (f) => { for (const s of [2.4, 5.6, 8.8, 12.0, 15.2]) f.group(s, 1, 2.1, 0, 4.2, 6.5, { panes: [6, 6], t: 0.12, lit: true }); },
  } });
}

// The forecourt: middle of the circle, radius of the inner face of its wall.
const P: UV = [-44.6, 7.85], R = 10.75, arc = (a: number, r: number): UV => [P[0] + Math.cos((a * Math.PI) / 180) * r, P[1] + Math.sin((a * Math.PI) / 180) * r];
/** Western wall of the forecourt: a wider arc, then straight down the walk to a pier at the pavement (lidar and the photos of 2009). */
const WEST: UV[] = [[131, 11.8], [138, 11.9], [145, 12.05], [152, 12.2], [159, 12.4], [166, 12.6], [174, 12.8], [183, 13.0], [192, 13.1], [201, 13.2], [210, 13.25], [219, 13.25], [226, 13.2], [232.5, 13.2]].map(([a, r]) => arc(a, r));
const WALK: UV[] = [arc(232.5, 13.2), [-51.3, -5.5]];
const PYLONS: UV[] = [[-41.4, 7.7], [-50.0, 7.65]];
const WALL_TOP = 0.06, CONCRETE = 0xa9a599; // level all the way, 0.6 m over the court (lidar)
const BOLLARDS = [...[-97, -107, -117, -127, -137, -147], ...[72, 82, 92, 102, 112, 122]].map((a) => arc(a, 10.3));

function forecourt(k: HallKit, g: (u: number, v: number) => number, s?: Solids): void {
  const line: UV[] = [[-40.2, -8.2], [-40.1, -2.2], ...Array.from({ length: 30 }, (_, i) => arc(-62 + i * 4, R + 0.15))], low = (q: UV[], du: number) => q.map(([u, v]) => g(u + du, v) - 0.6), flatTop = (q: UV[], y: number) => q.map(() => y);
  parapet(k, line, low(line, -0.5), flatTop(line, WALL_TOP), 0.3, CONCRETE, undefined, s);
  parapet(k, WEST, low(WEST, -0.6), flatTop(WEST, WALL_TOP), 0.3, CONCRETE, undefined, s);
  parapet(k, WALK, low(WALK, -0.6), flatTop(WALK, WALL_TOP - 0.35), 0.3, CONCRETE, undefined, s);
  for (const [u, v, d] of [[-40.2, -8.35, 0.1], [WALK[1][0], WALK[1][1] - 0.2, -0.1]]) { // piers at the ends
    const y = g(u, v) - 0.4;
    if (s) s.box(u - 0.3, u + 0.3, v - 0.25, v + 0.25, y, WALL_TOP + d); else k.box('stone', u - 0.3, u + 0.3, y, WALL_TOP + d, v - 0.25, v + 0.25, CONCRETE);
  }
  if (!s && k.detail === 0) { // joints cut in the wall, and the round lights set in it
    const face = (a: number, w: number, y0: number, y1: number, out: number, color: number): void => { const t = (a * Math.PI) / 180, p = arc(a, R - out); k.panel('stone', { p0: [p[0] + (Math.sin(t) * w) / 2, p[1] - (Math.cos(t) * w) / 2], dir: [-Math.sin(t), Math.cos(t)] }, 0, w, y0, y1, 0, color); };
    for (const a of [-36, -10, 16, 42]) face(a, 0.03, -0.75, WALL_TOP - 0.01, 0.012, 0x6f6d64);
    for (const a of [-49, -3]) { face(a, 0.12, -0.36, -0.14, 0.02, 0x35373a); face(a, 0.2, -0.32, -0.18, 0.018, 0x35373a); }
  }
  // steps up to the west door, with their rails
  const st: [UV, UV] = [[-37.2, -11.0], [-37.2, -8.6]], hd: [UV, UV] = [[-32.4, -11.0], [-32.4, -8.6]], y0 = g(-37.4, -9.8), y1 = 1.25;
  flight(k, st, hd, y0, y1, 13, 0xaaa497, s);
  if (s) s.box(-32.4, -28.5, -11.0, -8.6, 0, y1); else k.box('stone', -32.4, -28.5, 0.4, y1, -11.0, -8.6, 0xaaa497);
  if (!s) for (const v of [-11.1, -8.5]) guard(k, [[-37.4, y0, v], [-32.4, y1, v], [-30.2, y1, v]], 0x2d2b2a, 0.92, 2, 1.6);
  for (const [u, v] of BOLLARDS) {
    const y = g(u, v);
    if (s) { s.post(u, v, 0.19, y - 0.2, y + 1.0); continue; }
    k.column('stone', u, v, y - 0.1, y + 0.86, 0.185, 0.185, 0xbfbdb4, k.detail === 0 ? 10 : 6);
    k.lathe('stone', u, y + 0.86, v, [[0.185, 0], [0.15, 0.11], [0.08, 0.17], [0.001, 0.19]], 0xbfbdb4, k.detail === 0 ? 10 : 6);
  }
  // the sign in the planting
  if (!s && k.detail < 2) {
    const y = g(-37.6, -6.6), w = { p0: [-37.65, -7.5] as UV, dir: DIR.W };
    k.wbox('stone', w, 0, 1.8, y + 0.35, y + 0.85, -0.06, 0, 0x4f3d34); for (const t of [0.3, 1.5]) k.wbox('stone', w, t - 0.05, t + 0.05, y - 0.2, y + 0.35, -0.05, -0.01, 0x4f3d34, 'tb');
    lettering(k, w, 0.9, y + 0.65, 'NORTH GATE HALL', 0.1, 0xe2ddd0, 0.012, 0.16, 45); lettering(k, w, 0.9, y + 0.46, 'GRADUATE SCHOOL OF JOURNALISM', 0.075, 0xe2ddd0, 0.012, 0.16, 45);
  }
  for (const [u, v] of PYLONS) pylon(k, u, v, g(u, v), s);
}

/**
 * One of the two pylons of the North Gate, 1.4 by 2.7 m with the long sides along the passage (lidar: caps of 2.4 by 3.7 m, rim 7.1 m
 * up, the block on them 7.45 m): six courses of grey granite on a low moulded foot, stone cornice, a frieze of dark metal with cream
 * panels between triple bars (two on the short sides, four on the long), and the wide flat cap.
 */
function pylon(k: HallKit, u: number, v: number, y: number, s?: Solids): void {
  const A = 0.7, C = 1.35, b = (r: number, a: number, c: number, color: number, skip = 'b', m: 'stone' | 'metal' = 'stone'): void => k.box(m, u - A - r, u + A + r, y + a, y + c, v - C - r, v + C + r, color, skip);
  if (s) { s.box(u - A - 0.1, u + A + 0.1, v - C - 0.1, v + C + 0.1, y - 0.5, y + 0.3); s.box(u - A, u + A, v - C, v + C, y, y + 6.5); s.box(u - A - 0.5, u + A + 0.5, v - C - 0.5, v + C + 0.5, y + 6.5, y + 7.1); return; }
  const W = 0xaeadaa, BZ = 0x4b504d, CAP = 0x414643, COURSE = 0.735, fine = k.detail === 0;
  b(0.13, -0.4, 0.14, tint(W, 0.9)); if (fine) b(0.08, 0.14, 0.2, tint(W, 0.96)); b(0.03, 0.14, 0.6, tint(W, 0.94));
  for (let i = 0; i < 6; i++) { // weathered: darker at the foot and under the cornice
    const r = 0.005 - i * 0.008, a = 0.6 + i * COURSE, c = a + COURSE;
    if (fine) b(r - 0.02, a, a + 0.03, 0x6e6d6b, 'bt');
    b(r, a + (fine ? 0.03 : 0), c, tint(W, [0.88, 0.97, 1.03, 1, 1.02, 0.95][i]), '');
  }
  b(0.07, 5.0, 5.13, tint(W, 1.05), ''); b(0, 5.13, 5.32, tint(W, 0.95), ''); if (fine) b(0.08, 5.32, 5.43, W, ''); b(0.15, fine ? 5.43 : 5.32, 5.59, tint(W, 1.04), ''); b(0.2, 5.59, 5.65, tint(W, 1.08), '');
  b(0.01, 5.65, 5.98, BZ, 'b', 'metal'); b(0.07, 5.98, 6.05, BZ, '', 'metal'); b(-0.05, 6.05, 6.52, 0xb9ad98, 'bt');
  if (k.detail < 2) for (const [p0, dir, n] of [[[u - A, v + C], DIR.S, 2], [[u + A, v + C], DIR.E, 4], [[u + A, v - C], DIR.N, 2], [[u - A, v - C], DIR.W, 4]] as [UV, UV, number][]) {
    const len = n === 2 ? 2 * A : 2 * C, w = { p0, dir };
    for (let i = 0; i < n; i++) {
      const c = len / 2 + (i - (n - 1) / 2) * 0.645;
      if (!fine) { k.panel('stone', w, c - 0.14, c + 0.14, y + 6.05, y + 6.52, 0, BZ); continue; }
      for (const e of [-0.11, 0, 0.11]) k.wbox('metal', w, c + e - 0.035, c + e + 0.035, y + 6.05, y + 6.52, -0.05, 0.02, BZ, 'kbt');
      k.wbox('metal', w, c - 0.16, c + 0.16, y + 5.9, y + 5.98, 0, 0.05, BZ, 'k');
    }
  }
  b(0.08, 6.5, 6.6, CAP, '', 'metal'); b(0.38, 6.6, 6.74, CAP, '', 'metal'); b(0.3, 6.74, 6.92, 0x242726, 'bt', 'metal'); b(0.5, 6.92, 7.08, CAP, '', 'metal');
  const roof = (a: number, c: number, h: number): V3[] => [[u - a, y + h, v - c], [u + a, y + h, v - c], [u + a, y + h, v + c], [u - a, y + h, v + c]], q = roof(A + 0.5, C + 0.5, 7.08), t = roof(0.6, 1.25, 7.2);
  for (let i = 0; i < 4; i++) k.upPoly('metal', [q[i], q[(i + 1) % 4], t[(i + 1) % 4], t[i]], 0xa9b2b4);
  k.box('metal', u - 0.6, u + 0.6, y + 7.15, y + 7.45, v - 1.25, v + 1.25, 0xa9b2b4, 'b');
}

function court(k: HallKit, ctx: LandmarkCtx, s?: Solids): void {
  const g = (u: number, v: number): number => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
  pergola(k, [-15.9, 5.4, -9.3, -7.7], COURT - 0.3, 6.75, { post: WOOD, wood: WOOD, leaf: 0, pitch: 3.5, width: 0.2, solids: s });
  // low walls of the planting in the north-east corner
  parapet(k, [[1.4, -7.4], [1.4, -3.2], [3.0, -2.4], [3.0, 6.5]], [3, 3, 3, 3], [4.05, 4.05, 4.1, 4.1], 0.3, 0xb9b3a6, undefined, s);
  for (const [u, v] of [[-11, -2], [-6.5, 1.8], [-9, 4.2]]) { // picnic tables
    const y = g(u, v);
    if (s) { s.box(u - 0.9, u + 0.9, v - 0.75, v + 0.75, y, y + 0.74); continue; }
    if (k.detail === 2) continue;
    k.box('stone', u - 0.95, u + 0.95, y + 0.68, y + 0.75, v - 0.38, v + 0.38, 0xa3744b, '');
    for (const e of [-1, 1]) { k.box('stone', u - 0.95, u + 0.95, y + 0.4, y + 0.46, v + e * 0.72 - 0.14, v + e * 0.72 + 0.14, 0xa3744b, ''); for (const q of [-0.32, 0.32]) k.box('stone', u + e * 0.7 - 0.05, u + e * 0.7 + 0.05, y, y + 0.68, v + q - 0.05, v + q + 0.05, 0x5d4534, 'tb'); k.box('stone', u + e * 0.7 - 0.04, u + e * 0.7 + 0.04, y + 0.3, y + 0.4, v - 0.8, v + 0.8, 0x5d4534); }
  }
  if (s) return;
  if (k.detail < 2) k.drape(g, -13.6, -1.2, -7.2, 2.4, 0.035, (u, v) => ((Math.round(u * 0.8) + Math.round(v * 0.8)) % 2 ? 0xa4624f : 0x98594a), 1.24, 'paving');
  vine(k, [-13.6, -8], [-9.8, -8], 6.95, 0.5, 0x64803f, 0.6); vine(k, [0.5, -7.9], [4.4, -7.9], 7.1, 0.75, 0x57743a, 0.7);
}

const circle = (u: number, v: number, r: number) => ({ x: F.x(u, v), z: F.z(u, v), r });

const hall: Landmark = {
  id: 'north-gate-hall',
  name: 'North Gate Hall',
  replaces: ['w24025048'],
  views: [
    { name: 'North Gate Hall from the forecourt', pos: at(-55, 1.6, 12), target: at(-28, 5, -5) },
    { name: 'North Gate Hall, the court', pos: at(0, 5.4, 8), target: at(-13, 5.5, -8) },
    { name: 'North Gate Hall from Hearst Avenue', pos: at(-42, 2, -36), target: at(-14, 6, -16) },
  ],
  clearTrees: [circle(-41.4, 7.7, 2), circle(-50, 7.65, 2), circle(-35, -9.8, 1.6)],
  clearProps: [circle(-41.4, 7.7, 1.6), circle(-50, 7.65, 1.6), circle(-35, -9.8, 2.5), ...BOLLARDS.map(([u, v]) => circle(u, v, 0.5))],
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number): number => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('north-gate-hall', F, 36, patterned(ctx, F, 'shingled wall', SHINGLES), (k) => { wooden(k, g); library(k, g); forecourt(k, g); court(k, ctx); }, 70, 180);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F, 1);
    roofSolids(s, walk, WOODEN, envelope(WOODEN), -1.4); roofSolids(s, walk, PALE, envelope(PALE), -1.4, 0.35);
    s.box(-26.45, -25.5, -12.45, -11.5, 6, 11.1);
    forecourt(s.k, g, s); court(s.k, ctx, s);
    s.walk(walk, 'north-gate-walkable');
    return lod as THREE.Object3D;
  },
};

export default hall;
