/**
 * Blum Hall: the brown-shingled Naval Architecture Building, stepping down the hill under two gabled roofs, and its new wing of cedar slats on a
 * concrete foot with a glazed gable and a strip of glass under the whole roof; a footbridge joins the two over the terrace.
 *
 * Sources, all looked at:
 * - Wikimedia Commons (2015): the old building from the north-east, its gable, door, names and the three rows of tall windows.
 * - Openverse (Flickr): the new wing by night from the south-east, with bridge, terrace and the old building's west end; the cedar, glass and eaves
 *   close up. Campus access page (dac.berkeley.edu): the court below the terrace, its stair and the long window.
 * - Roofs (old 14.3 and 19.5, new 13.6, eaves 10.3 to 17.3), bridge 8.0, terrace 3.4, court -1.3: USGS lidar 2021; NAIP aerial.
 * The old building's south windows east of the step and the new wing's west and north sides have no photograph and repeat the others.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { SHINGLES, block, shrubs } from '../campus/parts';
import { DIR, Frame, HallKit, Solids, buildLevels, lettering, type V3, type WallRef } from '../halls/kit';
import { curtain } from '../north/flat';
import { Face, envelope, flight, layRoof, pE, pN, pS, pW, rect, roofSolids, type Wing } from '../north/parts';
import { patterned } from '../north/pattern';

const BASE = 104.4;
const F = new Frame(-90.5951, -327.8008, (-9.68 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const SHINGLE = 0x7d5f4e, BROWN = 0x4a3a31, SASH = 0x5c493d, ROOF = 0x716c6b, CEDAR = 0x8a6551, CEDAR2 = 0x775645, CONC = 0xb3b1a9, STEEL = 0x3d4347, METAL = 0x8e8c8f, PALE = 0xcfcdc7;
/** Old building: west and east part; new wing from south to north. Walls as boxes [u0, u1, v0, v1]. */
const W: [number, number, number, number] = [-18.7, 2.7, -6.3, 5.7], E: [number, number, number, number] = [2.7, 18.7, -6.3, 5.7], SL = 0.468;
const OLD: Wing[] = [{ poly: rect(-19.6, 2.6, -7.3, 6.6), planes: [pS(6.6, 10.2, SL), pN(-7.3, 11.85, SL)] }, { poly: rect(2.1, 19.6, -7.3, 6.6), planes: [pS(6.6, 15.45, SL), pN(-7.3, 17.1, SL)] }];
const N = { w: -34.3, e: -22.9, n: -3.3, s: 22.3, foot: 1, top: 8.9, eave: 10.65, sl: 0.44 }, MID = (N.w + N.e) / 2;
const NEW: Wing[] = [{ poly: rect(MID - 6.75, MID + 6.75, N.n - 1.05, N.s + 1.1), planes: [pW(MID - 6.75, N.eave, N.sl), pE(MID + 6.75, N.eave, N.sl)] }];
/** Underside of the new roof at u. */
const under = (u: number): number => N.eave + (6.75 - Math.abs(u - MID)) * N.sl - 0.3;
const COURT = -1.3, TER = 3.6, LEDGE = { v0: 14.3, v1: 15.1, y: 2, w: -16.3, e: -6.6 };
type Ground = (u: number, v: number) => number;

function old(k: HallKit, g: Ground): void {
  const mat = 'stucco' as const, win = (f: Face, s: number, w: number, y0: number, y1: number, panes: [number, number]): void => {
    if (!f.open({ s0: s - w / 2, s1: s + w / 2, y0, y1, panes, depth: 0.1 }) || k.detail === 2) return;
    f.then((r) => { for (const [a, b, c, d] of [[s - w / 2 - 0.11, s - w / 2, y0, y1], [s + w / 2, s + w / 2 + 0.11, y0, y1], [s - w / 2 - 0.11, s + w / 2 + 0.11, y1, y1 + 0.12]]) k.panel('stone', r, a, b, c, d, 0.03, SASH); k.wbox('stone', r, s - w / 2 - 0.16, s + w / 2 + 0.16, y0 - 0.1, y0, 0, 0.08, SASH, 'k'); });
  };
  const line = (f: Face, a: number, b: number, n: number, w: number, y0: number, y1: number, panes: [number, number]): void => { for (let i = 0; i < n; i++) win(f, a + ((i + 0.5) * (b - a)) / n, w, y0, y1, panes); };
  const face = { frame: 0x766457, depth: 0.1, blinds: 0.45, blindColor: 0xcfcabf };
  block(k, E, OLD.slice(1), { y0: 3, color: SHINGLE, mat, face, ground: g, skip: 'W', on: {
    N: (f, l) => { line(f, 0.6, l - 1, 9, 1.12, 13.5, 16.4, [2, 6]); line(f, 0.6, l - 1, 9, 1.12, 8.85, 12, [2, 6]); line(f, 0.6, l - 1, 9, 1.12, 5.6, 7.5, [2, 4]); },
    S: (f, l) => { line(f, 0.8, l - 0.8, 9, 1.12, 12.2, 14.9, [2, 6]); line(f, 0.8, l - 0.8, 9, 1.12, 8.6, 11, [2, 4]); line(f, 0.8, l - 4, 7, 1.12, 5.4, 7.4, [2, 4]); },
    E: (f) => {
      win(f, 5.7, 1.35, 8.9, 10.9, [3, 4]); f.open({ s0: 5.15, s1: 6.25, y0: g(19.2, 0), y1: g(19.2, 0) + 2.35, fill: 'door', doorColor: 0x54433a, depth: 0.14 });
      f.then((w) => { // the tall pair stands in the gable itself
        const P = (s0: number, y: number): V3 => [w.p0[0] + 0.05, y, w.p0[1] - s0]; k.panel('stone', w, 6.62, 9.43, 13.08, 16.62, 0.03, SASH);
        for (const a of [6.74, 8.09]) { k.poly('glass', [P(a, 13.2), P(a + 1.22, 13.2), P(a + 1.22, 16.5), P(a, 16.5)], 0xffffff); if (k.detail) continue; for (const i of [1, 2]) k.panel('stone', w, a + i * 0.407 - 0.015, a + i * 0.407 + 0.015, 13.2, 16.5, 0.06, 0x766457); for (let i = 1; i < 6; i++) k.panel('stone', w, a, a + 1.22, 13.2 + i * 0.55 - (i === 3 ? 0.04 : 0.015), 13.2 + i * 0.55 + (i === 3 ? 0.04 : 0.015), 0.06, 0x766457); }
      });
      f.then((w) => { if (k.detail === 2) return; k.wbox('stone', w, 5, 6.4, 7.35, 7.75, 0, 0.05, 0xd9d7ce, 'k'); lettering(k, w, 5.7, 7.58, 'COLEMAN FUNG INSTITUTE FOR', 0.07, BROWN, 0.06, 0.2); lettering(k, w, 5.7, 7.43, 'ENGINEERING LEADERSHIP', 0.07, BROWN, 0.06, 0.2); k.wbox('stone', w, 9.2, 11, 6.5, 6.76, 0, 0.05, 0xd9d7ce, 'k'); lettering(k, w, 10.1, 6.56, 'RICHARD C. BLUM HALL', 0.12, BROWN, 0.06, 0.2); k.wbox('stone', w, 9.7, 10.2, 11.5, 12.1, 0, 0.06, SASH, 'k'); });
    },
  } });
  k.panel(mat, { p0: [E[0], E[2]], dir: DIR.S }, 0, 12, 9, 15.6, 0, SHINGLE); { const p = (v: number, h: number): V3 => [E[0], h, v]; k.poly(mat, [p(E[2], 15.6), p(E[3], 15.6), p(E[3], 15.75), p(-2.2, 19.45), p(E[2], 17.4)], SHINGLE); }
  block(k, W, OLD.slice(0, 1), { y0: 0, color: SHINGLE, mat, face, ground: g, skip: 'E', on: {
    N: (f, l) => { line(f, 0.4, l - 0.8, 11, 1.12, 8.9, 11.2, [2, 4]); line(f, 0.4, l - 0.8, 11, 1.12, 4.7, 7.6, [2, 6]); },
    S: (f, l) => { for (let i = 0; i < 5; i++) for (const d of [-0.66, 0.66]) { win(f, 2.2 + i * ((l - 4) / 4) + d, 1.14, 7.75, 9.95, [2, 4]); win(f, 2.2 + i * ((l - 4) / 4) + d, 1.14, 4.75, 6.5, [2, 4]); } },
    W: (f) => { f.open({ s0: 6.9, s1: 8, y0: 8, y1: 10.3, fill: 'door', doorColor: 0x54433a, depth: 0.14 }); win(f, 3.2, 1.2, 8.3, 10.3, [2, 4]); win(f, 4.6, 1.2, 8.3, 10.3, [2, 4]); win(f, 3.9, 1.3, 4.2, 6.2, [2, 4]); },
  } });
  layRoof(k, OLD, envelope(OLD), { color: ROOF, lay: 'seam', pitch: 1e6, fascia: 0.24, fasciaColor: BROWN, soffitColor: 0x6a5546, mat: 'stone' });
  // braces under the gables, downpipes, porch at the south-east corner
  if (k.detail < 2) for (const [u, o, ys] of [[E[1], 1, 15.45], [W[0], -1, 10.2]]) for (const v of [5.4, 1.6, -2.2, -6]) { const y = ys + (v > -2.2 ? 6.6 - v : (v + 7.3) + 3.5) * SL - 0.35; k.box('stone', Math.min(u, u + o * 0.85), Math.max(u, u + o * 0.85), y - 0.16, y, v - 0.07, v + 0.07, BROWN, ''); const q = (d: number, h: number): V3 => [u + o * d, h, v]; for (const s of [-0.07, 0.07]) k.poly('stone', (s * o > 0 ? [q(0, y - 1), q(0.8, y - 0.2), q(0.8, y - 0.05), q(0, y - 0.8)] : [q(0, y - 0.8), q(0.8, y - 0.05), q(0.8, y - 0.2), q(0, y - 1)]).map(([a, b, c]) => [a, b, c + s] as V3), BROWN); k.poly('stone', [q(0, y - 1), q(0.8, y - 0.2), q(0.8, y - 0.2), q(0, y - 1)].map(([a, b, c], i) => [a, b, c + (i < 2 ? -0.07 : 0.07)] as V3), BROWN); }
  if (k.detail === 0) for (const [u, v, y] of [[18.72, -6.36, 16.9], [18.72, 5.76, 15.5], [2.6, -6.36, 11.6]]) k.column('stone', u, v, 3, y, 0.05, 0.05, BROWN, 6);
  const gy = g(17.5, 7.5), P: Wing[] = [{ poly: rect(15.6, 19, 5.5, 8.2), planes: [pS(8.2, 7.55, 0.36)] }]; block(k, [15.9, 18.6, 5.6, 7.8], P, { y0: gy - 0.5, color: SHINGLE, mat, face, skip: 'N', on: { S: (f) => f.group(1.35, 3, 0.62, 0.1, gy + 0.9, 7.2, { panes: [1, 3], trim: 0xb9b4a7, t: 0.08 }), E: (f) => f.group(1.1, 2, 0.7, 0.1, gy + 0.1, 7.4, { panes: [2, 4], trim: 0xb9b4a7, t: 0.08 }) } }); layRoof(k, P, envelope(P), { color: ROOF, lay: 'seam', pitch: 1e6, fascia: 0.18, fasciaColor: BROWN, soffitColor: 0x6a5546, mat: 'stone' });
}

/** Cedar slats in panels between s0 and s1. */
function cedar(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number, ops: { s0: number; s1: number; y0: number; y1: number }[] = []): void {
  const r: WallRef = { p0: [w.p0[0] + w.dir[0] * s0, w.p0[1] + w.dir[1] * s0], dir: w.dir }, n = Math.max(1, Math.round((s1 - s0) / 1.35)), p = (s1 - s0) / n, rows = k.detail ? 1 : 6, h = (y1 - y0) / rows;
  k.wall(r, s1 - s0, y0, y1, ops.map((o) => ({ ...o, s0: o.s0 - s0, s1: o.s1 - s0, panes: [2, 2] as [number, number], depth: 0.15 })), { color: CEDAR, depth: 0.15, mat: 'wood', frameColor: STEEL });
  const clear = (a: number, b: number, c: number, d: number): boolean => !ops.some((o) => a < o.s1 - s0 && b > o.s0 - s0 && c < o.y1 && d > o.y0);
  if (k.detail) return;
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
    const a = i * p + 0.02, b = (i + 1) * p - 0.02, c = y0 + j * h + 0.02, d = c + h - 0.04, t = ((i * 7 + j * 5) % 4) / 4; if (!clear(a, b, c, d)) continue;
    if (t > 0.3) k.panel('wood', r, a, b, c, d, 0.012, t > 0.6 ? CEDAR2 : 0x95705a);
    for (let y = c + 0.22; y < d - 0.1; y += 0.22) k.panel('stone', r, a, b, y, y + 0.03, 0.02, 0x5a3a2b);
  }
}

function wing(k: HallKit): void {
  const S: WallRef = { p0: [N.w, N.s], dir: DIR.S }, Ea: WallRef = { p0: [N.e, N.s], dir: DIR.E }, No: WallRef = { p0: [N.e, N.n], dir: DIR.N }, We: WallRef = { p0: [N.w, N.n], dir: DIR.W }, len = N.s - N.n, wid = N.e - N.w, J = { pitch: 1.25, dark: 0.82, w: 0.03 };
  const foot = (w: WallRef, s0: number, s1: number, ops: { s0: number; s1: number; y0: number; y1: number; fill?: 'door'; doorColor?: number }[] = []): void => { const f = new Face(k, { p0: [w.p0[0] + w.dir[0] * s0, w.p0[1] + w.dir[1] * s0], dir: w.dir }, s1 - s0, [{ y0: -2.6, y1: N.foot, color: CONC, joints: J }], { frame: STEEL, depth: 0.2 }); for (const o of ops) f.open({ ...o, s0: o.s0 - s0, s1: o.s1 - s0, lit: true, panes: [1, 2] }); f.done(); if (k.detail === 0) for (let s = s0 + 1.45; s < s1 - 0.4; s += 1.45) k.panel('stone', w, s, s + 0.03, -2.6, N.foot, 0.012, 0x908e87); };
  foot(S, 0, 2.9); foot(S, 8.5, wid); foot(Ea, 0, len, [{ s0: 3.5, s1: 4.8, y0: COURT + 0.05, y1: 0.95 }, { s0: 4.9, s1: 5.95, y0: COURT + 0.05, y1: 0.95 }]); foot(No, 0, wid); foot(We, 0, len);
  // south: tall window set back between the cedar, glazed gable above
  cedar(k, S, 0, 2.9, N.foot, N.top); cedar(k, S, 8.5, wid, N.foot, N.top); const B: WallRef = { p0: [N.w, N.s - 0.55], dir: DIR.S };
  k.alwaysLit = 'mixed'; curtain(k, B, 2.9, 8.5, -1.95, 8, 1.4, 1.1, STEEL, { lit: true }); k.alwaysLit = false; k.panel('stone', B, 2.9, 8.5, 8, N.top, 0, 0x575a5b);
  for (const [s, o] of [[2.9, 1], [8.5, -1]]) { const a: V3 = [N.w + s, -2.6, N.s], b: V3 = [N.w + s, -2.6, N.s - 0.55]; const [p, q] = o > 0 ? [b, a] : [a, b]; k.quad('stone', p, q, [q[0], N.top, q[2]], [p[0], N.top, p[2]], 0x9a9b98); k.wbox('stone', S, s - 0.08, s + 0.08, -2.2, N.top, -0.5, 0.06, 0xa5a6a3, 'b'); }
  if (k.detail < 2) for (const y of [3.3, 4.5]) k.wbox('stone', B, 2.95, 8.45, y - 0.22, y, 0, 0.25, 0x777b7c, ''); lettering(k, S, 9.95, 1.5, 'BLUM HALL', 0.2, 0xb9bbb9, 0.05, 0.2);
  for (const [w, o] of [[S, 0.12], [No, 0.12]] as [WallRef, number][]) {
    const n = k.detail === 2 ? 4 : 10, P = (s: number, y: number, d: number): V3 => [w.p0[0] + w.dir[0] * s - w.dir[1] * d, y, w.p0[1] + w.dir[1] * s + w.dir[0] * d], top = (s: number): number => under(w.p0[0] + w.dir[0] * s);
    k.alwaysLit = 'mixed'; for (let i = 0; i < n; i++) { const a = (i * wid) / n, b = ((i + 1) * wid) / n; k.poly('glass', [P(a, N.top, -o), P(b, N.top, -o), P(b, top(b), -o), P(a, top(a), -o)], 0xffffff); } k.alwaysLit = false;
    if (k.detail === 2) continue;
    for (let i = 0; i <= n; i += 1) { const s = (i * wid) / n; k.wbox('stone', w, Math.max(0, s - 0.04), Math.min(wid, s + 0.04), N.top, top(s), -o - 0.02, 0, STEEL, 'bt'); }
    for (const y of [N.top, 10.3, 11.7]) { const r = Math.max(0, (y - under(N.w)) / N.sl); if (wid - 2 * r > 0.5) k.wbox('stone', w, r, wid - r, y - 0.04, y + 0.05, -o - 0.02, 0.01, STEEL, 'k'); }
  }
  // east: cedar, then glass from the terrace up to the eaves
  const D = { s0: 8.4, s1: 18.3 }; cedar(k, Ea, 0, D.s0, N.foot, N.top, [{ s0: 2, s1: 4, y0: 4.2, y1: 7.6 }]); cedar(k, Ea, D.s1, len, N.foot, N.top); cedar(k, We, 0, len, N.foot, N.top, [{ s0: 4, s1: 6, y0: 4.2, y1: 7.6 }, { s0: 12, s1: 14, y0: 4.2, y1: 7.6 }, { s0: 20, s1: 22, y0: 4.2, y1: 7.6 }]); cedar(k, No, 0, wid, N.foot, N.top, [{ s0: 4.7, s1: 6.7, y0: 4.2, y1: 7.6 }]);
  k.alwaysLit = 'mixed'; curtain(k, Ea, D.s0, D.s1, TER - 0.4, N.top, 1.1, 1.3, STEEL, { lit: true, depth: 0.1 }); for (const w of [Ea, We]) curtain(k, w, 0, len, N.top, N.eave + 0.1, 1.1, 0.95, STEEL, { lit: true, depth: 0.1 }); k.alwaysLit = false; k.panel('stone', Ea, D.s0, D.s1, N.foot, TER - 0.4, 0, CONC);
  layRoof(k, NEW, envelope(NEW), { color: METAL, lay: 'seam', pitch: 0.45, fascia: 0.34, fasciaColor: PALE, soffitColor: 0xd9d7d1, mat: 'stone' });
  // footbridge to the old building
  k.box('wood', N.e, W[0], 7.45, 7.85, 0.5, 4.5, CEDAR, 't'); k.upPoly('stone', [[N.e, 8, 0.4], [W[0], 8, 0.4], [W[0], 8, 4.6], [N.e, 8, 4.6]], 0xa9a7a1); k.box('stone', N.e, W[0], 7.85, 8, 0.4, 4.6, 0xb9b9b4, 't');
  if (k.detail < 2) for (const v of [0.48, 4.52]) { for (let h = 0.2; h < 1.1; h += k.detail ? 0.45 : 0.15) k.box('stone', N.e, W[0], 8 + h, 8.02 + h, v - 0.015, v + 0.015, 0x8f9393, ''); k.box('stone', N.e, W[0], 9.06, 9.12, v - 0.03, v + 0.03, 0xa5a8a8, ''); for (let i = 0; i <= 3; i++) { const u = N.e + 0.1 + (i * (W[0] - N.e - 0.2)) / 3; k.box('stone', u - 0.02, u + 0.02, 8, 9.1, v - 0.02, v + 0.02, 0x8f9393, 'b'); } }

}

/** Court under the terrace: window of the room below it, planted ledge, stair up to the terrace. */
function court(k: HallKit, solids?: Solids): void {
  flight(k, [[-16.3, 16.9], [-16.3, 15.12]], [[-21.4, 16.9], [-21.4, 15.12]], COURT, TER, 28, 0xb9b6ae, solids); if (solids) { solids.box(-21.4, -16.3, 16.9, 17.15, COURT - 0.5, 1.4); solids.box(LEDGE.w - 5.1, LEDGE.e, LEDGE.v0, LEDGE.v1, COURT - 0.5, LEDGE.y); solids.box(-22.8, -21.4, 14, 17.15, COURT - 0.5, TER + 0.1); return; }
  const w: WallRef = { p0: [LEDGE.w, LEDGE.v1], dir: DIR.S }, len = LEDGE.e - LEDGE.w; k.box('stone', -22.8, -21.4, COURT - 0.4, TER + 0.1, 14, 17.15, 0xb9b6ae, 'b'); k.box('stone', LEDGE.w - 5.1, LEDGE.w, COURT - 0.4, LEDGE.y + 2.1, LEDGE.v0, LEDGE.v1, CONC, 'b');
  k.panel('stone', w, 0, 2.6, COURT - 0.3, LEDGE.y, 0, CONC); k.panel('stone', w, 2.6, len, 1.45, LEDGE.y, 0, CONC); k.alwaysLit = 'mixed'; curtain(k, w, 2.6, len, COURT, 1.45, 1.75, 0.92, STEEL, { lit: true, depth: 0.12 }); k.alwaysLit = false;
  k.upPoly('stone', [[LEDGE.w, LEDGE.y, LEDGE.v0], [LEDGE.e, LEDGE.y, LEDGE.v0], [LEDGE.e, LEDGE.y, LEDGE.v1], [LEDGE.w, LEDGE.y, LEDGE.v1]], 0x6d6353); k.panel('stone', { p0: [LEDGE.w, LEDGE.v0], dir: DIR.S }, 0, len, LEDGE.y, TER + 0.35, 0, CONC); k.box('stone', LEDGE.w, LEDGE.e, TER + 0.2, TER + 0.35, LEDGE.v0 - 0.25, LEDGE.v0, CONC, ''); k.panel('stone', { p0: [LEDGE.e, LEDGE.v1], dir: DIR.E }, 0, LEDGE.v1 - LEDGE.v0, COURT - 0.3, LEDGE.y, 0, CONC);
  if (k.detail < 2) { for (let s = 2.6; s < len; s += 2.45) k.panel('stone', w, s, s + 0.03, 1.45, LEDGE.y, 0.012, 0x908e87); shrubs(k, [LEDGE.w + 0.6, 14.7], [LEDGE.e - 0.5, 14.7], LEDGE.y + 0.1, LEDGE.y + 0.1, 0.34, 0x7d8d62); lettering(k, w, 1.5, 0.85, 'THE BLUM CENTER FOR', 0.08, 0x55585a, 0.02, 0.2); lettering(k, w, 1.5, 0.68, 'DEVELOPING ECONOMIES', 0.08, 0x55585a, 0.02, 0.2); k.box('stone', -21.4, -16.3, COURT - 0.4, 0, 16.9, 17.15, CONC, 'b'); k.quad('stone', [-21.4, 0, 17.15], [-16.3, 0, 17.15], [-16.3, 0.02, 17.15], [-21.4, TER + 0.3, 17.15], CONC); k.quad('stone', [-16.3, 0, 16.9], [-21.4, 0, 16.9], [-21.4, TER + 0.3, 16.9], [-16.3, 0.02, 16.9], CONC); k.upPoly('stone', [[-21.4, TER + 0.3, 16.9], [-16.3, 0.02, 16.9], [-16.3, 0.02, 17.15], [-21.4, TER + 0.3, 17.15]], CONC); }
}

const hall: Landmark = {
  id: 'blum-hall',
  name: 'Blum Hall',
  replaces: ['w24025049', 'w220721651'],
  views: [{ name: 'Blum Hall, the new wing', pos: at(-12, 0.5, 34), target: at(-26, 5, 14) }, { name: 'Blum Hall, the shingled gable', pos: at(32, 8.6, -14), target: at(14, 9.5, -2) }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE, low = g(-12, 18) < 1;
    const lod = buildLevels('blum-hall', F, 38, patterned(ctx, F, 'shingled wall', SHINGLES), (k) => { old(k, g); wing(k); if (low) court(k); }, 60, 180);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F); roofSolids(s, walk, OLD, envelope(OLD), -0.5); roofSolids(s, walk, NEW, envelope(NEW), -2.4, 0.9); s.walk(walk, 'blum-roof');
    s.box(N.e, W[0], 0.4, 4.6, 7.45, 8); for (const v of [0.48, 4.52]) s.box(N.e, W[0], v - 0.05, v + 0.05, 8, 9.1); s.box(15.9, 18.6, 5.6, 7.8, 3, 7.6); if (low) court(new HallKit(F), s);
    for (const [u, y, v] of [[20, 7.9, 0.3], [-19.8, 7, 2.4], [-21.9, 1.9, 17.8]]) ctx.addLamp(F.x(u, v), BASE + y, F.z(u, v), { intensity: 0.8 });
    return lod as THREE.Object3D;
  },
};

export default hall;
