/**
 * Anna Head School, Channing Way at Bowditch Street (1892, owned by the university since the 1960s): the first big house of brown shingles in
 * Berkeley. Green roofs, two gables whose shingled faces curve over eyebrow windows, a tall chimney of rough stone, ivy, wings round a yard.
 *
 * Evidence
 * - Date, school, owner: https://en.wikipedia.org/wiki/Anna_Head_School_for_Girls and the sign on the photograph.
 * - Plan, roof planes, chimney, covered walk and landing: lidar of 2021 in the frame of the outline (OpenStreetMap way 410615369), 0.5 m.
 * - North front: photograph "Anna Head School for Girls (Berkeley, CA)" on Wikimedia Commons (April 2009). Its camera was fitted to the roofs in
 *   the lidar; windows, bay, belts, overhang, landing, hoods and chimney were read off the walls.
 * Approximate: all other sides (their windows are plain rows), the outside stair at the west end, the planting.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { buildLevels, Frame, hallMaterials, HallKit, hash, Solids, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { crown, crownWall, envelope, Face, flight, layRoof, pE, pitched, plane, pN, pS, pW, rect, roofSolids, tint, type Band, type Wing } from '../north/parts';
import { bars, buttress, walls, type Box, type Side } from '../town/parts';
import { ivy, shingles } from '../town/houses';

const BASE = 81, F = new Frame(90, 586, (-9.35 * Math.PI) / 180, BASE);
const BROWN = 0x5f4e44, PALE = 0x94816f, GREEN = 0x6a7f56, SASH = 0x6d7474, BOARD = 0x4c4743, STONE = 0xb5a280, LEAF = 0x84a04c, DARK = 0x2b2b2c, PLANK = 0xa9a49a, RUST = 0x6a3630;
const COURSE = { pitch: 0.24, dark: 0.74, w: 0.03 };

// Gables to the north: middle, half width at the foot, foot, peak, front of the shingled face
interface Gable { u: number; r: number; y0: number; y1: number; v: number; knee: number }
const WG: Gable = { u: -13.05, r: 3.4, y0: 9.1, y1: 13.2, v: -11.85, knee: 2.45 }, EG: Gable = { u: 4.88, r: 3.65, y0: 8.95, y1: 13.6, v: -11.5, knee: 2.55 };
const gambrel = (u: number, r: number, y0: number, y1: number): Wing['planes'] => [pW(u - r, y0, 2.4), pE(u + r, y0, 2.4), pW(u, y1, 0.7), pE(u, y1, 0.7)];
const north = (g: Gable): Wing => ({ poly: rect(g.u - g.r, g.u + g.r, g.v - 0.04, -4.5), planes: gambrel(g.u, g.r, g.y0, g.y1) });
const RIDGE = [pN(-3, 14.95, 0.54), pS(-3, 14.95, 0.55), pS(4.3, 9.3, 1.4)];
const WINGS: Wing[] = [
  { poly: rect(-16.75, 4.9, -7.9, 4.3), planes: RIDGE }, { poly: rect(-16.75, 4.9, -10.7, -7.78), planes: [pN(-10.7, 11.4, 0.33)] }, { poly: rect(4.9, 15, -10.3, 4.3), planes: [pN(-10.3, 9, 1.27), ...RIDGE] }, north(WG), north(EG),
  { poly: rect(-10.4, -3.6, -1, 4.9), planes: gambrel(-7, 3.4, 9.2, 13.2) }, { poly: rect(6.6, 13.4, -1, 4.9), planes: gambrel(10, 3.4, 9.2, 13.5) },
  { poly: rect(-20.6, -16.4, -11.4, -3.3), planes: [pN(-11.4, 5.05, 0.65), pS(-3.3, 5, 0.62)] },
  { poly: rect(-25, -17.3, 9.2, 33.6), planes: [pW(-25, 6.7, 1), pE(-17.3, 7, 1)] }, { poly: rect(-28.6, -21, 25.2, 33.2), planes: [pN(25.2, 6.6, 1.05), pS(33.2, 6.5, 1.05)] },
  { poly: rect(10.2, 17.1, 4.6, 14), planes: [pW(10.2, 8.35, 0.52), pE(17.1, 6.7, 1)] },
  { poly: rect(10.2, 16.6, 13.4, 30), planes: [pW(10.2, 6.8, 1), pE(15.25, 11.8, 0.95)] }, { poly: rect(16.56, 21.3, 13.4, 30), planes: [pE(21.3, 8.8, 0.37)] },
  { poly: rect(7.9, 21.8, 28.6, 37.2), planes: [pN(28.6, 7, 0.98), pS(37.2, 7, 0.9)] },
];
const FACES = envelope(WINGS);
/** Dormers: flat roofs laid over the slopes. */
const DORMERS: Wing[] = [{ poly: rect(9.6, 13.4, -10.1, -6.4), planes: [pN(-10.1, 11.4, 0.33)] }, ...[17, 22.5, 26.5].map((v): Wing => ({ poly: rect(10.5, 14, v - 1.3, v + 1.3), planes: [pW(10.5, 8.95, 0.22)] }))];
const MAIN: Box = [-16.4, 14.6, -10.1, 3.4], LOW: Box = [-17, -9.6, -12.1, -9], ANNEX: Box = [-20, -17, -8.9, -3.6], WESTW: Box = [-24.2, -17.8, 9.7, 33], SOUTHW: Box = [-27.9, -24.2, 26, 32.5], EASTN: Box = [10.8, 16.5, 3.4, 13.7], EASTW: Box = [10.8, 20.8, 13.7, 36.6], EASTC: Box = [8.4, 10.8, 29.2, 36.6], END: Box = [8.2, 21.5, 36.6, 42.9], ROOM: Box = [-16.4, -11.3, 3.4, 8.6], WALK: Box = [-14, 10, 6.6, 10.3], PASSAGE: Box = [-17.8, -14.2, 8.6, 33.8];
/** Floor of the main storey, that of the landing. */
const FLOOR = 2.65;

type Win = [s: number, w: number, y0: number, y1: number, n?: number];
const windows = (f: Face, list: Win[], plain = false) => { for (const [s, w, y0, y1, n = 1] of list) f.group(s, n, (w - 0.12 * (n - 1)) / n, 0.12, y0, y1, { panes: plain ? [1, 2] : [w / n > 1 ? 4 : 2, 2], t: plain ? 0.07 : 0.09, trim: SASH, depth: 0.12 }); };
const bands = (y0: number, y1: number, pitch = COURSE.pitch): Band[] => [{ y0, y1, color: BROWN, joints: { ...COURSE, pitch } }];
const FACE = { frame: SASH, blinds: 0.3, blindColor: 0xc9b79c, depth: 0.12 };
/** Piece of a north front from u = a (left as seen from the street) to b. */
function piece(k: HallKit, a: number, b: number, v: number, y0: number, y1: number | null, wins: [u: number, w: number, y0: number, y1: number, n?: number][], more?: (f: Face, s: (u: number) => number) => void): void {
  const { w, len } = wallAB([a, v], [b, v]), c = y1 === null ? crown(WINGS, [a, v], [b, v], 0.12) : null, top = c ? c.top : y1!, f = new Face(k, w, len, bands(y0, top), FACE), s = (u: number) => a - u;
  windows(f, wins.map(([u, ...r]): Win => [s(u), ...r])); more?.(f, s);
  if (c) shingles(f, WINGS, y0, BROWN, COURSE); else if (!k.detail) f.then(() => { for (let i = 0; i < len * (top - y0) * 1.8; i++) { const q = 0.1 + hash(i, len, y0) * (len - 0.5), y = y0 + COURSE.pitch * Math.floor((hash(len, i) * (top - y0 - 0.3)) / COURSE.pitch) + 0.03, d = 0.1 + 0.22 * hash(i, 7); if (!f.ops.some((o) => q + d > o.s0 - 0.15 && q < o.s1 + 0.15 && y + 0.2 > o.y0 - 0.15 && y < o.y1 + 0.15)) k.panel('stone', w, q, q + d, y, y + 0.18, 0.006, BROWN, 0.72 + 0.62 * hash(i, 3)); } });
  f.done(); if (c) crownWall(k, w, c, BROWN);
}
/** Short return wall between two fronts. */
const ret = (k: HallKit, a: UV, b: UV, y0: number, y1: number) => { const { w, len } = wallAB(a, b); k.panel('stone', w, 0, len, y0, y1, 0, BROWN, 0.95); if (!k.detail) for (let y = y0 + 0.2; y < y1; y += COURSE.pitch) k.panel('stone', w, 0, len, y, y + 0.03, 0.008, BROWN, 0.72); };

/** Shingled skin standing out from a wall in a curve: out `o` in its middle; on the wall at yw(t), at its lip at yl(t), t from -1 to 1. */
function bulge(k: HallKit, w: WallRef, s: number, r: number, o: number, yw: (t: number) => number, yl: (t: number) => number, color: number): void {
  const n = k.detail ? 4 : 12, P = (t: number, e: number, y: number): V3 => [w.p0[0] + w.dir[0] * (s + t * r) - w.dir[1] * e, y, w.p0[1] + w.dir[1] * (s + t * r) + w.dir[0] * e], out = (t: number) => o * Math.sqrt(Math.max(0, 1 - t * t * 0.96));
  for (let i = 0; i < n; i++) {
    const a = -1 + (2 * i) / n, b = -1 + (2 * (i + 1)) / n, up = yw(0) > yl(0), m = k.detail ? 1 : 3;
    for (let j = 0; j < m; j++) { // a curve from the wall out to the lip
      const q = (t: number, x: number): V3 => { const c = Math.sin((x * Math.PI) / 2); return P(t, 0.02 + out(t) * c, yw(t) + (yl(t) - yw(t)) * (up ? 1 - Math.cos((x * Math.PI) / 2) * (1 - 0.35 * x) : x)); }, x0 = j / m, x1 = (j + 1) / m, sh = 0.86 + 0.16 * hash(i, j);
      if (up) k.quad('stone', q(a, x1), q(b, x1), q(b, x0), q(a, x0), color, sh); else k.quad('stone', q(a, x0), q(b, x0), q(b, x1), q(a, x1), color, sh * 0.9);
    }
    if (up) k.quad('stone', P(a, 0.02, yl(a)), P(b, 0.02, yl(b)), P(b, 0.02 + out(b), yl(b)), P(a, 0.02 + out(a), yl(a)), DARK); else k.quad('stone', P(a, 0.02 + out(a), yl(a)), P(b, 0.02 + out(b), yl(b)), P(b, 0.02, yl(b)), P(a, 0.02, yl(a)), color, 0.8);
  }
}

/** Shingled face of a gable: curved at its foot, weathered, with a recessed window under an eyebrow hood. */
function gableFace(k: HallKit, g: Gable, win: { r: number; y0: number; y1: number; lights: number; color: number; cut: number }): void {
  const { w, len } = wallAB([g.u + g.r, g.v], [g.u - g.r, g.v]), m = g.r, q = g.knee, pale = (s: number, y: number) => tint(PALE, 0.8 + 0.4 * hash(Math.round(s * 4), Math.round(y * 4)));
  const part = (s0: number, s1: number, open: boolean) => {
    const a: UV = [g.u + m - s0, g.v], b: UV = [g.u + m - s1, g.v], r = wallAB(a, b), c = crown(WINGS, a, b, 0.03), f = new Face(k, r.w, r.len, [{ y0: g.y0, y1: c.top, color: PALE, joints: { pitch: 0.2, dark: 0.66, w: 0.035 } }], { frame: win.color, depth: 0.5, blinds: 0 });
    if (open) f.open({ s0: m - s0 - win.r, s1: m - s0 + win.r, y0: win.y0, y1: win.y1, depth: win.cut, panes: [win.lights, 1] });
    shingles(f, WINGS, g.y0, PALE, { pitch: 0.2, dark: 0.66 }, 5); f.done(); crownWall(k, r.w, c, PALE);
  };
  part(m - q, m + q, true); part(0, m - q, false); part(m + q, len, false);
  // flare over the storey below
  const P = (s: number, y: number, o: number): V3 => [g.u + m - s, y, g.v - o];
  k.quad('stone', P(-0.06, g.y0 - 0.22, 0.14), P(len + 0.06, g.y0 - 0.22, 0.14), P(len, g.y0 + 0.5, 0.012), P(0, g.y0 + 0.5, 0.012), PALE, 0.94); k.quad('stone', P(len + 0.06, g.y0 - 0.22, 0.14), P(-0.06, g.y0 - 0.22, 0.14), P(-0.06, g.y0 - 0.22, -0.6), P(len + 0.06, g.y0 - 0.22, -0.6), BOARD, 0.7);
  if (!k.detail) for (let i = 1; i < 4; i++) { const y = g.y0 - 0.22 + 0.19 * i, o = 0.15 - i * 0.033; k.quad('stone', P(0, y, o + 0.006), P(len, y, o + 0.006), P(len, y + 0.035, o), P(0, y + 0.035, o), PALE, 0.66); }
  if (!k.detail) for (let i = 0; i < 24; i++) { const s = 0.1 + (len - 0.4) * hash(i, g.u), y = g.y0 - 0.15 + 0.18 * (i % 3), o = 0.15 - ((y - g.y0 + 0.22) / 0.72) * 0.13; k.quad('stone', P(s, y, o + 0.01), P(s + 0.2, y, o + 0.01), P(s + 0.2, y + 0.16, o - 0.02), P(s, y + 0.16, o - 0.02), pale(s, y)); }
  if (k.detail === 2) return;
  const R = win.r + 0.4;
  bulge(k, w, m, R + 0.15, 0.55, (t) => win.y1 + 0.02 + 0.66 * (1 - t * t), () => win.y1 - 0.02, 0xa08f80);
  bulge(k, w, m, R, 0.42, (t) => win.y0 - 0.1 - 0.75 * (1 - t * t), () => win.y0 + 0.02, BROWN);
}

function chimney(k: HallKit): void {
  const [a, b, v0, v1] = [2.05, 0.3, -11.15, -9.7], shaft: Box = [b, a, v0, v1], { w, len } = wallAB([a, v0], [b, v0]);
  k.box('stone', shaft[0], shaft[1], 0.4, 13.55, v0, v1, STONE, 'tb'); k.upPoly('stone', rect(...shaft).map(([u, v]): V3 => [u, 13.55, v]), 0x6b6254);
  // battered foot with two deep grooves
  for (const [s0, s1, o] of [[-0.5, 0.2, 0.62], [0.42, 0.98, 0.72], [1.2, len, 0.62]]) buttress(k, w, s0, s1, [[0.2, o], [3.4, o * 0.6], [6.1, 0.06]], STONE);
  buttress(k, wallAB([a, v1], [a, v0]).w, 0, 1.45, [[0.2, 0.85], [3.4, 0.45], [6.1, 0]], STONE);
  if (k.detail) return;
  for (const [r, l] of [[w, len], [wallAB([a, v1], [a, v0]).w, v1 - v0], [wallAB([b, v0], [b, v1]).w, v1 - v0]] as [WallRef, number][]) for (let y = 6, j = 0; y < 13.6; y += 0.31, j++) for (let s = -0.03 - 0.2 * hash(j, l); s < l - 0.05; ) { const d = 0.28 + 0.34 * hash(j, s), p = Math.max(-0.04, s), e = Math.min(l + 0.04, s + d), o = 0.03 + 0.07 * hash(s, j), c = tint(STONE, 0.82 + 0.3 * hash(j, s, 2)); if (r === w) k.wbox('stone', r, p, e - 0.03, y, y + 0.28, 0, o, c, 'kb'); else k.panel('stone', r, p, e - 0.03, y, y + 0.28, o, c); s += d; }
  for (const [s0, s1, o] of [[-0.5, 0.2, 0.62], [0.42, 0.98, 0.72], [1.2, len, 0.62]]) for (let y = 0.5, j = 0; y < 6; y += 0.28, j++) { const e = y < 3.4 ? o * (1 - 0.4 * ((y - 0.2) / 3.2)) : 0.6 * o + (0.06 - 0.6 * o) * ((y - 3.4) / 2.7), c = s0 + (s1 - s0) * (0.35 + 0.3 * hash(j, s0)); for (const [p, q] of [[s0 - 0.03, c - 0.03], [c, s1]]) k.wbox('stone', w, p, q, y, y + 0.25, e - 0.12, e + 0.02 + 0.05 * hash(j, p), STONE, 'kb'); }
  for (let i = 0; i < 5; i++) k.box('stone', b - 0.04 + i * 0.37, b + 0.22 + i * 0.37, 13.5, 13.62 + 0.14 * hash(i, 3), v0 - 0.03, v0 + 0.4, STONE, 'b');
}

/** The bay of the upper storey, under the skirt of roof. */
function bay(k: HallKit): void {
  const v = MAIN[2], p: UV[] = [[-1.45, v], [-1.95, v - 0.85], [-3.95, v - 0.85], [-5, v]], y0 = 6.95;
  for (let i = 0; i < 3; i++) { const { w, len } = wallAB(p[i], p[i + 1]), f = new Face(k, w, len, bands(y0, 9.35), FACE); windows(f, [[len / 2, len - (i === 1 ? 0.3 : 0.5), 7.2, 9.05]]); f.done(); }
  if (k.detail === 2) return;
  const foot: UV[] = [[-1.7, v], [-2.2, v - 0.1], [-3.8, v - 0.1], [-4.7, v]]; for (let i = 0; i < 3; i++) k.quad('stone', [foot[i][0], 6.1, foot[i][1]], [foot[i + 1][0], 6.1, foot[i + 1][1]], [p[i + 1][0], y0, p[i + 1][1]], [p[i][0], y0, p[i][1]], 0x7a4a36, 0.85);
}

function front(k: HallKit, g: (u: number, v: number) => number): void {
  const v = MAIN[2], gl = (u: number, w: number) => g(u, w) - 0.4;
  // west gable: main storey standing forward under its own strip of roof, with the basement windows
  piece(k, LOW[1], LOW[0], LOW[2], gl(-16, -12.3), 6.2, [[-12.65, 1.6, 3.7, 5.6], [-14.5, 1.6, 3.7, 5.6], ...[-11.3, -12.3, -13.2, -14.15, -15.05, -16.05].map((u): [number, number, number, number] => [u, 0.76, 0.75, 2.1])], (f, s) => f.then((w) => {
    if (k.detail < 2) { k.wbox('stone', w, 0, f.len, 2.38, 2.52, 0, 0.12, BOARD, 'k'); k.wbox('stone', w, 0, f.len, 3.38, 3.5, 0, 0.07, BOARD, 'k'); }
    if (!k.detail) for (const u of [-12, -14.8, -16.2]) for (let i = -1; i < 2; i++) bars(k, w, [[s(u) - 0.25 + i * 0.16, 3.1 - Math.abs(i) * 0.02], [s(u) + i * 0.16, 2.95], [s(u) + 0.25 + i * 0.16, 2.78 + Math.abs(i) * 0.02]], 0.03, 0.01, 0.04, 0x35291f);
  }));
  for (const [a, b] of [[[LOW[1], v], [LOW[1], LOW[2]]], [[LOW[0], LOW[2]], [LOW[0], LOW[3]]]] as [UV, UV][]) ret(k, a, b, gl(...a), 6.3);
  const o: UV[] = [[-9.1, v], [-9.1, -12.6], [-17.55, -12.6], [-17.55, v]], i: UV[] = [[-9.75, v], [-9.75, -11.55], [-16.4, -11.55], [-16.4, v]], Y = (p: UV, y: number): V3 => [p[0], y, p[1]];
  for (let n = 0; n < 3; n++) { if (n !== 1) k.quad('stone', Y(o[n], 6.08), Y(o[n + 1], 6.08), Y(i[n + 1], 6.98), Y(i[n], 6.98), GREEN, 0.95); k.quad('stone', Y(o[n], 5.94), Y(o[n + 1], 5.94), Y(o[n + 1], 6.1), Y(o[n], 6.1), BOARD); k.quad('stone', Y(o[n + 1], 5.94), Y(o[n], 5.94), Y(i[n], 5.94), Y(i[n + 1], 5.94), BOARD, 0.6); }
  pitched(k, [o[2], o[1], i[1], i[2]], plane(0, -12.6, 6.08, 0, 1, 0.9 / 1.05), { color: GREEN, lay: 'shingle', pitch: 0.32 });
  piece(k, -9.75, -16.4, -11.55, 6.5, WG.y0, [[-12.65, 1.4, 7.05, 8.85], [-14.3, 1.45, 7.05, 8.85]]); ret(k, [-9.75, v], [-9.75, -11.55], 6.2, 9.4); ret(k, [-16.4, -11.55], [-16.4, v], 6.2, 9.4);
  gableFace(k, WG, { r: 0.75, y0: 10.05, y1: 11, lights: 2, color: SASH, cut: 0.25 });
  // middle: entrance in a recess, bay, third storey set over the skirt of roof
  piece(k, 1.4, -9.75, v, gl(-9, v), null, [[-0.25, 1.75, 3.55, 5.65], [-0.65, 1.15, 7.25, 9], [-5.95, 0.85, 7.35, 9], [-7.65, 0.75, 7.85, 8.9], [-9.35, 0.6, 7.8, 8.9], [-1.2, 2.3, 10.25, 11.1, 3], [-4.15, 0.85, 10.25, 11.1], [-7.05, 2.3, 10.25, 11.1, 3]], (f, s) => {
    f.open({ s0: s(-4.5), s1: s(-9.25), y0: FLOOR, y1: 5.7, fill: 'door', doorColor: 0x77726a, depth: 1.3 });
    f.then((w) => {
      if (k.detail === 2) return;
      k.panel('stone', w, s(-5.95), s(-8.1), FLOOR, 5.1, -1.25, DARK); for (const u of [-6.5, -7.55]) k.panel('glass', w, s(u) - 0.36, s(u) + 0.36, FLOOR + 1, 4.85, -1.23, 0xffffff); k.panel('glass', w, s(-4.75), s(-5.4), 3.4, 5, -1.23, 0xffffff);
      k.wbox('stone', w, 0, s(-1.3), 6, 6.12, 0, 0.1, BOARD, 'k'); k.wbox('stone', w, s(-5), f.len, 6, 6.12, 0, 0.1, BOARD, 'k'); if (!k.detail) { k.wbox('metal', w, 0.42, 0.52, 1.2, 9.2, 0, 0.1, 0x8b8f90, 'tb'); k.wbox('metal', w, s(-8.85), s(-8.95), 5.7, 9.2, 0, 0.1, 0x6f7372, 'tb'); }
      ivy(k, w, s(-1.2), s(-9.7), 6, 9.3, (q, y) => { const u = -q + 1.4; return u > -5.1 ? (y < 7.3 || Math.abs(u + 1.8) < 0.35 ? 0.75 : 0) : u > -6.6 ? (y < 7.5 ? 0.9 : y > 9 ? 0.6 : 0.1) : u > -8.9 && !(Math.abs(u + 7.65) < 0.45 && y > 7.8 && y < 8.9) ? 0.97 : 0.3; }, LEAF); ivy(k, w, s(-1.8), s(-4.2), 4.2, 5.9, (q, y) => 0.5 - 0.12 * Math.abs(q - 4.5) - 0.1 * (5.9 - y), LEAF);
    });
  });
  piece(k, -14.9, -16.4, v, 9, null, []);
  bay(k);
  const E = -0.95, skirt = (a: number, b: number, e: number) => { pitched(k, [[a, v + e], [b, v + e], [b, v], [a, v]], plane(0, v + e, 9.35, 0, 1, 0.88 / -e), { color: GREEN, lay: 'shingle', pitch: 0.3 }); k.quad('stone', [b, 9.22, v + e], [a, 9.22, v + e], [a, 9.37, v + e], [b, 9.37, v + e], BOARD); if (k.detail < 2) k.quad('stone', [a, 9.22, v + e], [b, 9.22, v + e], [b, 9.22, v], [a, 9.22, v], BOARD, 0.6); };
  skirt(-9.75, -5.5, E); skirt(-0.9, 0.5, E); skirt(-4.6, -1.5, E * 1.6);
  for (const [a, b] of [[-5.5, -4.6], [-0.9, -1.5]]) { const q: V3[] = [[a, 9.35, v + E], [b, 9.35, v + E * 1.6], [b, 10.23, v], [a, 10.23, v]]; k.quad('stone', ...((a < b ? [q[1], q[0], q[3], q[2]] : q) as [V3, V3, V3, V3]), GREEN, 0.95); const p: V3[] = [[a, 9.22, v + E], [b, 9.22, v + E * 1.6], [b, 9.37, v + E * 1.6], [a, 9.37, v + E]]; k.quad('stone', ...((a < b ? [p[1], p[0], p[3], p[2]] : p) as [V3, V3, V3, V3]), BOARD); }
  chimney(k);
  // east gable over the main storey, which runs out only half way under it
  piece(k, 5, 1.3, -11.05, gl(3, -11.3), 5.95, [[3.75, 1.75, 3.55, 5.6]]); ret(k, [5, -9.1], [5, -11.05], gl(5, -10), 5.95);
  piece(k, 8.45, 1.3, -11.05, 5.95, EG.y0, [[4.6, 1.6, 6.7, 8.7]], (f) => f.then((w) => { if (!k.detail) { k.wbox('metal', w, 1.2, 1.29, 5.9, 11.3, 0.02, 0.1, 0x8b8f90, 'tb'); k.wbox('stone', w, 0.45, 0.85, 7.1, 7.4, 0, 0.25, 0xd3a154, 'k'); } })); ret(k, [8.45, v + 0.3], [8.45, -11.05], 5.95, 9.6);
  gableFace(k, EG, { r: 2.1, y0: 9.95, y1: 10.8, lights: 5, color: 0x8a4a40, cut: 0.5 });
  // east end: upper storey on brackets over the ground floor
  const e = v + 0.3; piece(k, 14.6, 8.45, e, 5.95, 9.45, [[13.05, 1.35, 6.7, 8.65], [10.85, 1.35, 6.7, 8.65]]);
  piece(k, 14.6, 5, -9.1, gl(5, -9.3), 5.75, [[13.05, 1.6, 4.15, 5.45, 2], [10.95, 1.5, 4.15, 5.45, 2], [9.05, 1.65, 4.15, 5.45, 2], [7.25, 1.3, 3.7, 5.5]]);
  k.poly('stone', [[5, 5.75, -11.05], [8.45, 5.75, -11.05], [8.45, 5.75, -9.1], [5, 5.75, -9.1]], BOARD, 0.7); k.poly('stone', [[8.45, 5.75, e], [14.6, 5.75, e], [14.6, 5.75, -9.1], [8.45, 5.75, -9.1]], BOARD, 0.7); k.box('stone', 5, 8.5, 5.75, 5.97, -11.12, -11, BOARD, 't'); k.box('stone', 8.45, 14.7, 5.75, 5.97, e - 0.07, e + 0.05, BOARD, 't');
  if (k.detail < 2) for (const [u, o] of [[14.3, e], [12.1, e], [10, e], [8, -11], [6.3, -11]]) { const q = (d: number): V3[] => [[u + d, 5.1, -9.1], [u + d, 5.75, -9.1], [u + d, 5.75, o + 0.15]]; k.poly('stone', q(-0.1), BOARD); k.poly('stone', q(0.1).reverse(), BOARD); k.quad('stone', [u + 0.1, 5.1, -9.1], [u - 0.1, 5.1, -9.1], [u - 0.1, 5.75, o + 0.15], [u + 0.1, 5.75, o + 0.15], BOARD, 0.8); }
  piece(k, 13, 10, -9.6, 9.7, 11.3, [[11.6, 0.95, 10.2, 10.95]]); for (const [p, q] of [[[13, -7.6], [13, -9.6]], [[10, -9.6], [10, -7.6]]] as [UV, UV][]) ret(k, p, q, 9.8, 11.35);
  // ivy on the west gable
  const IV = (a: number, b: number, at: number, y0: number, y1: number, f: (u: number, y: number) => number) => ivy(k, wallAB([a, at], [b, at]).w, 0, a - b, y0, y1, (s, y) => f(a - s, y), LEAF);
  IV(-9.7, -16.4, WG.v, 9, 12.6, (u, y) => ((Math.abs(u + 13.05) < 0.8 && y > 10 && y < 11.1) || y > Math.min(13 - 0.7 * Math.abs(u + 13.05), 9 + 2.4 * (3.25 - Math.abs(u + 13.05))) ? 0 : 0.95 - 0.13 * Math.abs(u + 10.6) - 0.16 * Math.max(0, y - 10.5) + (y < 10 && u > -14 ? 0.25 : 0))); IV(-9.8, -15.8, -11.55, 6.9, 9, (u, y) => ((u < -11.9 && u > -13.4 && y > 7.05) || (u < -13.6 && u > -15.1 && y > 7.05) ? 0 : u > -13.8 ? 0.55 - 0.1 * Math.abs(u + 11.4) : 0.1)); IV(-9.6, -12.4, LOW[2], 4.4, 6, (u, y) => 0.85 - 0.28 * Math.abs(u + 10.2) - 0.2 * (6 - y)); IV(-12.4, -14.4, LOW[2], 2.2, 3.7, (u) => 0.6 - 0.35 * Math.abs(u + 13.4));
  if (!k.detail) for (let n = 0; n < 34; n++) { const t = hash(n, 5), u = -9.2 - 4.6 * t * hash(n, 8), q = hash(n, 11); k.sprig([u, 6.15 + 0.85 * q, -12.55 + 1.0 * q], [0, 0.8, -0.6], 0.34, LEAF, n); }
}

/** Landing before the entrance behind a wall grown over with ivy, its steps; the porch steps at the west end. */
function landing(k: HallKit, g: (u: number, v: number) => number, solids?: Solids): void {
  const [a, b, c, v0, v1] = [-0.5, -3.3, -9.55, -13, MAIN[2]], lo = g(a, -12.2);
  flight(k, [[a, v0], [a, -11.8]], [[b, v0], [b, -11.8]], lo, FLOOR, 10, PLANK, solids); flight(k, [[-19.9, -12], [-17.5, -12]], [[-19.9, -9.9], [-17.5, -9.9]], g(-18.5, -12.2), 2.1, 9, PLANK, solids);
  if (solids) { solids.box(c, b, v0, v1, -0.5, FLOOR); solids.box(c, b, -13.4, v0, -0.5, 3.45); solids.box(-20, -17, -9.9, -8.9, -0.5, 2.1); solids.box(b, a, -13.4, v0, 0, 2.2); return; }
  k.box('stone', c, b, 0, FLOOR, v0, v1, BROWN, 'b'); k.box('stone', -20, -17, -0.3, 2.1, -9.9, -8.9, PLANK, 'b');
  // wall along it: level, then down with the steps
  const P = (u: number, y: number, v: number): V3 => [u, y, v], W = 0x66803c, pts: [number, number][] = [[c, 3.45], [b - 0.1, 3.45], [a + 0.3, lo + 0.75]], f = -13.42, r = -13.02;
  for (let i = 0; i < 2; i++) { const [p, q] = [pts[i], pts[i + 1]]; k.quad('plant', P(q[0], 0, f), P(p[0], 0, f), P(p[0], p[1], f), P(q[0], q[1], f), W, 0.8); k.quad('plant', P(p[0], 0, r), P(q[0], 0, r), P(q[0], q[1], r), P(p[0], p[1], r), W, 0.75); k.quad('plant', P(p[0], p[1], r), P(q[0], q[1], r), P(q[0], q[1], f), P(p[0], p[1], f), W); }
  k.quad('plant', P(c, 0, f), P(c, 0, r), P(c, 3.45, r), P(c, 3.45, f), W, 0.8); k.box('stone', c - 0.02, c + 0.1, 0, FLOOR + 0.9, r, v1, BROWN, 'b');
  const { w, len } = wallAB([a + 0.3, f], [c, f]); ivy(k, w, 0, len, 0.3, 3.5, (s, y) => { const u = a + 0.3 - s, t = u < b ? 3.5 : 3.5 + ((lo + 0.85 - 3.5) * (u - b)) / (a + 0.3 - b); return y < t ? 1.2 : 0; }, LEAF);
  if (!k.detail) for (let n = 0; n < 50; n++) { const u = c + (b - c) * hash(n, 2); k.sprig([u, 3.45, f + 0.4 * hash(n, 4)], [0, 1, -0.3], 0.26, LEAF, n); }
}

function annex(k: HallKit, g: (u: number, v: number) => number): void {
  const y0 = Math.min(g(-20, -9), g(-20, -3.6)) - 0.4;
  walls(k, ANNEX, WINGS, { y0, color: BROWN, bands: (t) => bands(y0, t), face: FACE, skip: 'E', on: { N: (f) => { f.open({ s0: 1.5, s1: 2.5, y0: 2.1, y1: 4.4, fill: 'door', doorColor: 0x3a3430, depth: 0.15 }); windows(f, [[0.75, 0.65, 3.15, 4.35]]); f.then((w) => { if (!k.detail) { k.panel('glass', w, 1.62, 2.38, 3.1, 4.25, -0.1, 0xffffff); for (const s of [1.72, 1.91, 2.09, 2.28]) bars(k, w, Array.from({ length: 11 }, (_, i): [number, number] => [s + 0.12 * Math.cos((i * Math.PI) / 5), 3.68 + 0.5 * Math.sin((i * Math.PI) / 5)]), 0.014, -0.1, -0.08, PLANK); } }); }, W: (f, l) => windows(f, [[l / 2, 1.4, 3, 4.3, 2]]), S: (f, l) => windows(f, [[l / 2, 1.2, 3, 4.3]]) } });
  for (const u of [-19.9, -17.25]) k.box('stone', u - 0.09, u + 0.09, u < -19 ? 2.1 : 2.1, 5.6, -10, -9.82, BOARD, 'tb');
  // enclosed stair on the west side, sheathed in red sheet metal
  k.box('stone', -18.6, -16.4, 1.2, 8.9, -2.8, 1.4, RUST, 'b'); if (!k.detail) { const { w, len } = wallAB([-18.6, -2.8], [-18.6, 1.4]); for (let s = 0.1; s < len; s += 0.22) k.panel('stone', w, s, s + 0.08, 1.2, 8.9, 0.01, RUST, 0.75); const n = wallAB([-16.4, -2.8], [-18.6, -2.8]); for (let s = 0.1; s < n.len; s += 0.22) k.panel('stone', n.w, s, s + 0.08, 5, 8.9, 0.01, RUST, 0.75); }
}

/** The other sides and the wings: plain rows of windows. */
function wings(k: HallKit, g: (u: number, v: number) => number): void {
  const put = (b: Box, skip: string, on: Partial<Record<Side, (f: Face, l: number) => void>>, y1?: number) => { const y0 = Math.min(g(b[0], b[2]), g(b[1], b[2]), g(b[0], b[3]), g(b[1], b[3])) - 0.4; walls(k, b, WINGS, { y0, y1, color: BROWN, bands: (t) => bands(y0, t, 0.48), face: FACE, skip, on }); };
  const rows = (f: Face, l: number, n: number, ys: [number, number][], w = 1.1, lo = 0.9) => windows(f, ys.flatMap(([a, b]) => Array.from({ length: n }, (_, i): Win => [lo + ((l - 2 * lo) * (i + 0.5)) / n, w, a, b])), true);
  const gable = (f: Face) => shingles(f, WINGS, 1.2, BROWN, { pitch: 0.48, dark: COURSE.dark }, 0.8);
  put(MAIN, 'N', { W: (f) => { windows(f, [[3.2, 1.2, 6.9, 8.5]]); gable(f); }, E: (f, l) => { rows(f, l, 3, [[3.6, 5.3], [6.8, 8.5]], 1.3); gable(f); }, S: (f, l) => rows(f, l, 8, [[6.8, 8.4]], 1.2) });
  put(WESTW, '', { W: (f, l) => rows(f, l, 6, [[2, 3.6], [4.9, 6.3]]), E: (f, l) => rows(f, l, 7, [[4.9, 6.3]]), N: (f, l) => windows(f, [[l / 2, 1.8, 5.4, 6.9, 2]]), S: (f, l) => windows(f, [[l / 2, 1.8, 5.4, 6.9, 2], [l / 2, 1.8, 2, 3.6, 2]]) }); put(SOUTHW, 'E', { W: (f, l) => windows(f, [[l / 2, 1.9, 5.4, 7, 2], [l / 2, 2.4, 2, 3.6, 2]]), N: (f, l) => rows(f, l, 1, [[2, 3.6], [4.9, 6.2]]), S: (f, l) => rows(f, l, 1, [[2, 3.6], [4.9, 6.2]]) });
  ret(k, [EASTN[1], EASTN[2]], [MAIN[1], EASTN[2]], 1.2, 7); { const c = crown(WINGS, [EASTN[1], 4.7], [MAIN[1] - 0.2, 4.7], 0.12); crownWall(k, wallAB([EASTN[1], EASTN[2]], [MAIN[1] - 0.2, EASTN[2]]).w, { top: 6.9, line: c.line }, BROWN); }
  put(EASTN, 'NS', { W: (f, l) => rows(f, l, 3, [[5.2, 6.9]]), E: (f, l) => rows(f, l, 3, [[2.8, 4.2], [5, 6.2]]) });
  put(EASTW, 'N', { W: (f, l) => rows(f, l, 6, [[2.7, 4.3]]), E: (f, l) => rows(f, l, 8, [[3, 4.6], [6.2, 7.8]], 1.2), S: (f, l) => rows(f, l, 3, [[6.2, 7.8]], 1.2) }); { const { w, len } = wallAB([20.8, 13.7], [16.5, 13.7]), c = crown(WINGS, [20.8, 13.7], [16.5, 13.7], 0.2), f = new Face(k, w, len, bands(1.2, c.top), FACE); windows(f, [[len / 2, 1.2, 6.2, 7.6], [len / 2, 1.2, 3, 4.6]]); f.done(); crownWall(k, w, c, BROWN); }
  for (const v of [17, 22.5, 26.5]) { const { w, len } = wallAB([10.9, v - 1.2], [10.9, v + 1.2]), f = new Face(k, w, len, bands(7.2, 8.85), FACE); windows(f, [[len / 2, 1.5, 7.6, 8.6, 2]]); f.done(); for (const [a, b] of [[[13, v - 1.2], [10.9, v - 1.2]], [[10.9, v + 1.2], [13, v + 1.2]]] as [UV, UV][]) k.poly('stone', [[a[0], a[0] > 11 ? 9.3 : 7.2, a[1]], [b[0], b[0] > 11 ? 9.3 : 7.2, b[1]], [b[0], b[0] > 11 ? 9.35 : 8.95, b[1]], [a[0], a[0] > 11 ? 9.35 : 8.95, a[1]]], BROWN, 0.9); }
  put(EASTC, 'E', { W: (f, l) => windows(f, [[l / 2, 2.2, 7.6, 9, 3], [l / 2, 2.2, 3, 4.6, 2]]) });
  put(END, 'N', { E: (f, l) => rows(f, l, 2, [[2.4, 3.6]]), S: (f, l) => rows(f, l, 4, [[2.4, 3.6]]), W: (f, l) => rows(f, l, 2, [[2.4, 3.6]]) }, 4); k.upPoly('stone', rect(...END).map(([u, v]): V3 => [u, 4, v]), 0x737a70);
  put(ROOM, 'NE', { S: (f, l) => rows(f, l, 2, [[4.6, 5.8]]), W: (f, l) => rows(f, l, 2, [[4.6, 5.8]]) }, 6.4); k.upPoly('stone', rect(ROOM[0] - 0.2, ROOM[1] + 0.2, ROOM[2], ROOM[3] + 0.2).map(([u, v]): V3 => [u, 6.42, v]), 0xb4b6b3); ret(k, [ROOM[1], ROOM[3]], [ROOM[1], ROOM[2]], 0.4, 6.4);
  // covered walk round the yard
  pitched(k, [[WALK[0], WALK[2]], [WALK[1] + 0.8, WALK[2]], [WALK[1] + 0.8, WALK[3]], [WALK[0], WALK[3]]], plane(0, WALK[3], 3.3, 0, -1, 0.15), { color: GREEN, lay: 'shingle', pitch: 0.4 }); k.upPoly('stone', rect(-11.3, 10.8, 3.4, 6.6).map(([u, v]): V3 => [u, 2.95, v]), 0x8d8d88); k.poly('stone', rect(WALK[0], WALK[1] + 0.8, 6.6, 10.3).map(([u, v]): V3 => [u, v > 8 ? 3.14 : 3.6, v]), BOARD, 0.7); k.quad('stone', [WALK[0], 3.12, 10.3], [10.8, 3.12, 10.3], [10.8, 3.32, 10.3], [WALK[0], 3.32, 10.3], BOARD);
  { const w = wallAB([-11.3, 6.6], [10.8, 6.6]), f = new Face(k, w.w, w.len, bands(0.3, 3.6), FACE); for (let i = 0; i < 5; i++) f.open(i % 2 ? { s0: 2.4 + i * 4.2, s1: 3.5 + i * 4.2, y0: 1, y1: 3, fill: 'door', doorColor: 0x4a4640 } : { s0: 1.9 + i * 4.2, s1: 3.9 + i * 4.2, y0: 1.6, y1: 3, panes: [4, 2] }); f.done(); }
  if (k.detail < 2) for (let u = -13.6; u < 10; u += 3.35) k.box('stone', u - 0.08, u + 0.08, 0.4, 3.2, 10.05, 10.21, BOARD, 'tb');
  pitched(k, [[PASSAGE[0], PASSAGE[2]], [PASSAGE[1], PASSAGE[2]], [PASSAGE[1], PASSAGE[3]], [PASSAGE[0], PASSAGE[3]]], plane(PASSAGE[1], 0, 3.2, -1, 0, 0.3), { color: GREEN, lay: 'shingle', pitch: 0.4 }); put([PASSAGE[0], PASSAGE[1] - 0.4, 10.3, 33], 'NW', { E: (f, l) => rows(f, l, 7, [[1.5, 2.8]], 1.6), S: () => undefined }, 3.2);
}

function beds(k: HallKit, g: (u: number, v: number) => number): void {
  const row = (a: UV, b: UV, n: number, r: number, colors: number[]) => { const m = Math.max(1, Math.round(n * [1, 0.6, 0.3][k.detail])); for (let i = 0; i < m; i++) { const t = (i + 0.5) / m, u = a[0] + (b[0] - a[0]) * t, v = a[1] + (b[1] - a[1]) * t + 0.4 * (hash(i, a[0]) - 0.5), q = r * (0.7 + 0.6 * hash(i, r, a[0])) * (k.detail === 2 ? 1.3 : 1), c = colors[i % colors.length]; k.bush(u, v, g(u, v) + q * 0.35, q, c, 0.8, k.detail === 0 && i % 2 ? 1 : 2); if (!k.detail) for (let j = 0; j < 8; j++) { const h = 0.95 - j * 0.1, e = j * 2.4 + i, s = Math.sqrt(1 - h * h), d: V3 = [Math.cos(e) * s, h, Math.sin(e) * s]; k.sprig([u + d[0] * q * 0.95, g(u, v) + q * (0.35 + 0.76 * d[1]), v + d[2] * q * 0.95], d, 0.15 + 0.1 * hash(j, i), c, j + i * 9); } } };
  row([14.2, -10.9], [5.4, -11.9], 8, 0.6, [0x5f7c3c, 0x55703a, 0x6c8a4c]); row([4.8, -12.3], [2.6, -12.4], 3, 0.6, [0x5f7c3c, 0x7b9450]); row([-0.2, -14.2], [-9.4, -14.3], 11, 0.55, [0x5f7c3c, 0x6c8a4c, 0x55703a]); row([-9.9, -13], [-16.9, -13], 8, 0.5, [0x6c8a4c, 0x5f7c3c, 0x7f9a58]);
}

function school(k: HallKit, g: (u: number, v: number) => number): void {
  for (const [w, f] of [[WINGS, FACES], [DORMERS, envelope(DORMERS)]] as [Wing[], typeof FACES][]) layRoof(k, w, f, { color: GREEN, lay: 'shingle', pitch: 0.6, fascia: 0.13, fasciaColor: BOARD, soffitColor: 0x4b4038 });
  front(k, g); landing(k, g); annex(k, g); wings(k, g); beds(k, g);
  if (!k.detail) { const y = 14.95 - 0.54 * 4.2; k.quad('metal', [-8.9, y + 0.08, -7.2], [-10.4, y + 0.08, -7.2], [-10.4, y + 0.5, -6.4], [-8.9, y + 0.5, -6.4], 0xc5ced2); }
}

const at = (u: number, h: number, v: number): V3 => { const [x, z] = F.xz(u, v); return [x, BASE + h, z]; };
function build(ctx: LandmarkCtx) {
  const g = (u: number, v: number) => ctx.heightAt(...F.xz(u, v)) - BASE, k0 = new HallKit(F, 0), s = new Solids(ctx, k0), walk = new HallKit(F, 0);
  for (const [b, y] of [[MAIN, 9], [LOW, 6], [[-16.4, -9.75, -11.55, -10], 9], [[1.3, 5, -11.05, -9], 9], [ANNEX, 5], [WESTW, 6.6], [SOUTHW, 6.6], [EASTN, 6.6], [EASTW, 6.6], [EASTC, 6.6], [END, 4], [ROOM, 6.42], [[-11.3, 10.8, 3.4, 6.6], 2.95], [[0.3, 2.05, -11.6, -9.7], 13.55], [[-18.6, -16.4, -2.8, 1.4], 8.9], [[PASSAGE[0], PASSAGE[1] - 0.4, 10.3, 33], 3.2]] as [Box, number][]) s.box(...b, -0.8, y);
  s.box(5, 8.45, -11.05, -9.1, 5.75, 9); for (let u = -13.6; u < 10; u += 3.35) s.box(u - 0.1, u + 0.1, 10.03, 10.23, 0, 3.2);
  roofSolids({ prism: () => undefined } as unknown as Solids, walk, WINGS, FACES, 0); walk.upPoly('tile', [[WALK[0], 3.86, WALK[2]], [10.8, 3.86, WALK[2]], [10.8, 3.3, WALK[3]], [WALK[0], 3.3, WALK[3]]], 0); s.walk(walk, 'anna head school');
  landing(k0, g, s);
  for (const [u, v, y] of [[-7, -11, 5.4], [-18.5, -9.6, 4.6]]) { const [x, z] = F.xz(u, v); ctx.addLamp(x, BASE + y, z, { intensity: 0.5, color: 0xffc98a }); }
  return buildLevels('anna-head', F, 34, hallMaterials(ctx), (k) => school(k, g), 60, 190);
}

const annaHead: Landmark = {
  id: 'anna-head',
  name: 'Anna Head School',
  replaces: ['w410615369'],
  views: [
    { name: 'North front from the garden', pos: at(-12, 1.9, -36), target: at(-1, 6.5, -10) },
    { name: 'From Bowditch Street', pos: at(37, 3.4, -16), target: at(12, 6.5, 8) },
    { name: 'Roofs from the north-west', pos: at(-48, 38, -48), target: at(0, 6, 8) },
  ],
  build,
};
export default annaHead;
