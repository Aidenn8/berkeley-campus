/**
 * Theta Delta Chi house, north-west corner of Durant Avenue and College Avenue: rough grey walls with ivy under steep grey roofs,
 * half-timbered gables in dark red, two dormers and an oriel over the garden terrace.
 *
 * Evidence
 * - Plan and roofs: lidar of 2021 in the frame of the outline (OpenStreetMap way 410353255), 0.5 m; aerial of 2022.
 * - The garden front, the gables, the colours and the hedges: photograph of March 2013 from the corner, on Wikimedia Commons.
 * Approximate: the windows of the north and west sides.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { buildLevels, Frame, hallMaterials, HallKit, Solids, type UV, type V3, type WallRef } from '../halls/kit';
import { envelope, flat, layRoof, pE, pN, pS, pW, plane, rect, roofAt, roofSolids, type Face, type Wing } from '../north/parts';
import { arc, bars, facets, leaves, sideOf, walls, type Box } from '../town/parts';
import { hedgeRow, ivy, timbers } from '../town/houses';

const BASE = 90, F = new Frame(268, 383, (-9.5 * Math.PI) / 180, BASE);
const WALL = 0x99948a, INFILL = 0xb9ada0, RED = 0x5d3134, ROOF = 0x605f64, TEAL = 0x2c8480, BRICK = 0x7d4c40, BUFF = 0xb5a88f, IVY = 0x46592a, HEDGE = 0x64722a, SHUT = 0x4a2c2d;

const MAIN: Box = [-4, 11.3, -12.5, 0.2], WEST: Box = [-8, -1.1, -12.5, 9.5], COURT: Box = [-8, 0.4, -12.5, -5], OUT: Box = [-8.8, -8, -6.2, 0.4];
const WINGS: Wing[] = [
  { poly: rect(-4.6, 11.9, -13.1, 0.8), planes: [pN(-13.1, 10.45, 0.98), pS(0.8, 10.5, 1), pE(11.9, 10.9, 1)] },
  { poly: rect(-8.7, -0.5, -7, 10.1), planes: [pW(-8.7, 11.6, 1.03), pE(-0.5, 11.5, 1.03)] },
  { poly: rect(-9.5, -4.6, -7, 1.2), planes: [pS(1.2, 11.3, 1), pN(-7, 11.3, 1)] },
  { poly: rect(5, 12, -7.7, 0.8), planes: [pS(0.8, 10.8, 1), pN(-7.7, 10.8, 1)] },
  { poly: rect(0.8, 7.8, -13.2, -6), planes: [pW(0.8, 12.4, 1), pE(7.8, 12.4, 1)] },
  { poly: rect(-8.3, 0.2, -12.7, -5), planes: [flat(14)] },
  { poly: rect(-0.7, 1.9, -4, -0.1), planes: [plane(0, -0.1, 13.25, 0, -1, 0.12)] },
  { poly: rect(2.3, 4.9, -4, -0.1), planes: [plane(0, -0.1, 13.35, 0, -1, 0.12)] },
];
const FACES = envelope(WINGS);
/** Oriel over the terrace: half width of its front and of the whole, and how far it stands out. */
const ORIEL = { u: 6.5, half: 0.62, side: 1.22, out: 0.85 };
const PORCH: Box = [-1.1, 1.5, 0.2, 2.3];

const top = (w: WallRef) => (s: number): number => (roofAt(WINGS, w.p0[0] + w.dir[0] * s, w.p0[1] + w.dir[1] * s) ?? 0) - 0.3;
/** Windows with dark red frames: centres, width, sill, head, panes. */
function row(f: Face, at: number[], w: number, y0: number, y1: number, panes: [number, number] = [2, 3]): void {
  for (const s of at) {
    f.open({ s0: s - w / 2, s1: s + w / 2, y0, y1, panes, depth: 0.14 });
    f.then((r) => { const { k } = f; if (k.detail === 2) return; bars(k, r, [[s - w / 2 - 0.07, y0], [s - w / 2 - 0.07, y1 + 0.07], [s + w / 2 + 0.07, y1 + 0.07], [s + w / 2 + 0.07, y0]], 0.08, 0, 0.05, RED); k.wbox('stone', r, s - w / 2 - 0.18, s + w / 2 + 0.18, y0 - 0.12, y0, 0, 0.12, RED, 'k'); });
  }
}
/** Finial on the point of a gable. */
const finial = (k: HallKit, u: number, v: number, y: number) => { if (k.detail < 2) facets(k, u, v, [[y - 0.6, 0.12], [y + 0.25, 0.12], [y + 0.3, 0.2], [y + 0.45, 0.2], [y + 0.5, 0.12], [y + 1.1, 0.02]], 4, RED, 45); };

function oriel(k: HallKit): void {
  const { u, half, side, out } = ORIEL, v = 0.2, p: UV[] = [[u - side, v], [u - half, v + out], [u + half, v + out], [u + side, v]], far = k.detail === 2;
  const ring = (y0: number, y1: number, e: number, c: number) => { for (let i = 0; i < 3; i++) { const g = (q: UV): UV => [u + (q[0] - u) * (1 + e), v + (q[1] - v) * (1 + e)], [a, b] = [g(p[i]), g(p[i + 1])]; k.quad('stone', [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], c); } k.upPoly('stone', p.map((q): V3 => [u + (q[0] - u) * (1 + e), y1, v + (q[1] - v) * (1 + e)]), c); k.poly('stone', p.map((q): V3 => [u + (q[0] - u) * (1 + e), y0, v + (q[1] - v) * (1 + e)]), c, 0.6); };
  for (let i = 0; i < 3; i++) { // moulded foot, drawn in towards the wall
    const a = p[i], b = p[i + 1], g = (q: UV, t: number): UV => [u + (q[0] - u) * t, v + (q[1] - v) * t], c = g(a, 0.55), d = g(b, 0.55);
    k.quad('stone', [c[0], 6.95, c[1]], [d[0], 6.95, d[1]], [b[0], 7.5, b[1]], [a[0], 7.5, a[1]], RED, 0.9);
  }
  ring(7.5, 8.3, 0, WALL); if (!far) { ring(7.42, 7.58, 0.06, RED); ring(8.24, 8.38, 0.05, RED); }
  for (let i = 0; i < 3; i++) {
    const a = p[i], b = p[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), w: WallRef = { p0: a, dir: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] }, m = 0.13;
    k.wall(w, len, 8.3, 10.05, [{ s0: m, s1: len - m, y0: 8.45, y1: 9.95, panes: [3, 4], depth: 0.07 }], { color: RED, depth: 0.07, frameColor: TEAL });
    k.wall(w, len, 10.05, 11.4, [], { color: RED, depth: 0.07 });
    k.wall(w, len, 11.4, 13.1, [{ s0: m, s1: len - m, y0: 11.5, y1: 12.95, panes: [3, 4], depth: 0.07 }], { color: RED, depth: 0.07, frameColor: TEAL });
    if (!k.detail) { const c = len / 2, h = Math.min(0.5, len / 2 - 0.16); bars(k, w, [[c - h, 10.72], [c, 10.72 + h * 0.9], [c + h, 10.72], [c, 10.72 - h * 0.9], [c - h, 10.72]], 0.05, 0, 0.05, SHUT); bars(k, w, [[0.06, 10.15], [len - 0.06, 10.15], [len - 0.06, 11.3], [0.06, 11.3], [0.06, 10.15]], 0.05, 0, 0.04, SHUT); }
  }
  // back to the roof, and the flat top with its cornice
  for (const e of [-1, 1]) { const a: V3 = [u + e * side, 10, v], b: V3 = [u + e * side, 10, -3.2]; const q: V3[] = [a, b, [b[0], 13.1, b[2]], [a[0], 13.1, a[2]]]; k.poly('stone', e > 0 ? q : q.reverse(), RED); }
  ring(13.1, 13.4, 0.12, RED); k.upPoly('stone', [[u - side - 0.12, 13.42, v], [u + side + 0.12, 13.42, v], [u + side + 0.12, 13.9, -3.4], [u - side - 0.12, 13.9, -3.4]], ROOF);
}

function dormer(k: HallKit, u: number, y: number): void {
  const w: WallRef = { p0: [u - 0.95, -0.35], dir: [1, 0] };
  k.wall(w, 1.9, 11, y - 0.1, [{ s0: 0.2, s1: 1.7, y0: 11.75, y1: y - 0.3, panes: [4, 4], depth: 0.1 }], { color: RED, depth: 0.1, frameColor: TEAL });
  for (const e of [-1, 1]) { const q: V3[] = [[u + e * 0.95, 11, -0.35], [u + e * 0.95, 11, -3.4], [u + e * 0.95, y + 0.2, -3.4], [u + e * 0.95, y - 0.1, -0.35]]; k.poly('stone', e > 0 ? q : q.reverse(), RED); }
}

/** Brick porch in the corner of the two wings, with a timber balcony over its arch. */
function porch(k: HallKit, g: number): void {
  const [u0, u1, v0, v1] = PORCH, far = k.detail === 2, { w, len } = sideOf(PORCH, 'S');
  k.wall(w, len, g - 0.3, 7.5, [{ s0: 0.45, s1: len - 0.45, y0: g + 0.15, y1: 6.75, arch: true, fill: 'door', doorColor: 0x43302a, depth: 1.2 }], { color: BRICK, depth: 1.2 });
  k.wall(sideOf(PORCH, 'E').w, v1 - v0, g - 0.3, 7.5, [], { color: BRICK, depth: 0.2 });
  k.box('stone', u0 - 0.08, u1 + 0.1, 7.5, 7.72, v0, v1 + 0.12, RED, 'k'); k.box('stone', u0, u1, 7.72, 8.75, v1 - 0.2, v1, RED, 'b'); k.box('stone', u1 - 0.2, u1, 7.72, 8.75, v0, v1 - 0.2, RED, 'b');
  if (far) return;
  bars(k, w, arc(len / 2, 6.0, len / 2 - 0.33, 170, 10, 10), 0.12, 0, 0.07, RED);
  for (const s of [0.12, len - 0.12]) k.wbox('stone', w, s - 0.14, s + 0.14, 7.72, 9, -0.22, 0.05, RED, 'b');
  k.panel('stone', w, len / 2 - 0.36, len / 2 + 0.36, 7.9, 8.7, 0.06, 0xb9b3a4); // plain panel where the shield hangs
  for (const s of [0.55, len - 0.55]) bars(k, w, [[s - 0.28, 8.2], [s, 8.5], [s + 0.28, 8.2]], 0.04, 0, 0.04, SHUT);
  k.box('stone', u0 + 0.2, u1 - 0.2, 4, g + 0.12, v1, v1 + 0.7, BRICK, 'b');
}

function house(k: HallKit, ground: (u: number, v: number) => number): void {
  const far = k.detail === 2, face = { frame: SHUT, blinds: 0.35, depth: 0.14 };
  layRoof(k, WINGS, FACES, { color: ROOF, lay: 'shingle', pitch: 0.3, fascia: 0.26, fasciaColor: RED, soffitColor: 0x8f867b });
  walls(k, MAIN, WINGS, { y0: 3, color: WALL, face, skip: 'W', on: {
    S: (f) => {
      const x = (u: number) => u - MAIN[0];
      for (const u of [3.6, 6.6, 9.7]) { f.open({ s0: x(u) - 0.78, s1: x(u) + 0.78, y0: ground(u, 0.8) + 0.12, y1: 6.75, panes: [4, 5], depth: 0.16 }); f.then((w) => { if (!far) bars(k, w, [[x(u) - 0.82, 4.3], [x(u) - 0.82, 6.8], [x(u) + 0.82, 6.8], [x(u) + 0.82, 4.3]], 0.1, 0, 0.05, TEAL); if (!k.detail) { k.panel('stone', w, x(u) - 0.05, x(u) + 0.05, 4.4, 6.7, -0.08, TEAL); k.panel('stone', w, x(u) - 0.75, x(u) + 0.75, 6.0, 6.1, -0.08, TEAL); } }); }
      row(f, [x(0.2)], 1.5, 8.1, 9.6, [4, 3]); row(f, [x(3.5), x(9.6)], 1.95, 7.9, 9.65, [6, 4]);
      f.then((w) => { ivy(k, w, x(1.7), x(5.2), 4.5, 10.3, (s, y) => { const u = s + MAIN[0]; return u > 2.45 && u < 4.6 && (y < 7 || (y > 7.75 && y < 9.8)) ? 0 : 0.95; }, IVY); ivy(k, w, x(7.8), x(11.2), 4.4, 10.2, (s, y) => { const u = s + MAIN[0]; return u > 8.45 && u < 10.75 && (y < 7 || (y > 7.6 && y < 9.8)) ? 0 : u > 10.7 || u < 8.4 ? 0.8 : 0.2; }, IVY); });
    },
    E: (f) => {
      row(f, [2.4, 5], 1.25, 7.9, 9.65, [3, 4]); row(f, [9.2], 1.2, 7.9, 9.6, [2, 4]); row(f, [9.2], 1.2, 4.9, 6.9, [2, 4]); row(f, [3.5], 2.4, 5.1, 6.9, [5, 4]);
      f.then((w) => {
        const t = top(w), lo = 10.75; if (far) return;
        k.wbox('stone', w, 1.9, 5.1, 7.05, 7.25, 0, 0.5, RED, 'k'); // hood over the ground-floor window
        gableFace(k, w, 0.15, 7.6, lo, t, [[3.25, 4.45, 11.45, 13]], 3.85);
        ivy(k, w, 0.1, 6.9, 4.2, 9.9, (s, y) => ((s > 1.7 && s < 5.7 && y > 7.7) || (s > 2 && s < 5 && y < 7.3) ? 0 : s < 1.6 ? 0.85 : 0.3), IVY);
      });
    },
    N: (f, l) => { for (const y of [4.9, 7.9]) row(f, [1.6, 4.2, 7.1, 9.6, 12.2].filter((s) => s < l - 1), 1.2, y, y + 1.75, [2, 3]); f.then((w) => { if (!far) gableFace(k, w, 4.2, 9.8, 12.2, top(w), [], 7); }); },
  } });
  walls(k, WEST, WINGS, { y0: 2.8, color: WALL, face, skip: 'N', on: {
    E: (f) => { // from its south end to the porch
      row(f, [2.1, 6.9], 1.5, 7.85, 9.6, [4, 4]); row(f, [2.1, 4.85, 7.2], 1.55, 4.55, 6.6, [4, 4]);
      f.then((w) => ivy(k, w, 0.1, 9.2, 3.7, 11, (s, y) => { const win = (y > 7.6 && y < 9.8 && (Math.abs(s - 2.1) < 1 || Math.abs(s - 6.9) < 1)) || (y > 4.3 && y < 6.8 && (Math.abs(s - 2.1) < 1 || Math.abs(s - 4.85) < 1 || Math.abs(s - 7.2) < 1)); return win ? 0 : s < 1.1 ? 1 : y > 9 ? 0.75 - s * 0.03 : s > 3 && s < 6.4 ? 0.85 : 0.4; }, IVY));
    },
    S: (f, l) => { row(f, [1.5, l / 2, l - 1.5], 1.1, 4.5, 6.6, [2, 4]); f.then((w) => jetty(k, w, l)); },
    W: (f) => { for (const y of [4.6, 7.9]) row(f, [15, 17.6, 20], 1.2, y, y + 1.75, [2, 3]); },
  } });
  walls(k, OUT, WINGS, { y0: 2.8, color: WALL, face, skip: 'E', on: { W: (f) => { row(f, [1.7, 4.9], 1.3, 4.6, 6.5, [3, 3]); row(f, [1.7, 4.9], 1.3, 7.9, 9.65, [3, 3]); f.then((w) => { if (!far) gableFace(k, w, 0.1, 6.5, 11, top(w), [[2.5, 4.1, 11.6, 13]], 3.3); }); } } });
  walls(k, COURT, [], { y0: 3, y1: 14, color: WALL, face, skip: 'SE', on: { N: (f) => { for (const y of [4.9, 7.9, 10.9]) row(f, [2, 4.6, 7], 1.15, y, y + 1.7, [2, 3]); }, W: (f) => { for (const y of [4.9, 7.9, 10.9]) row(f, [1.6, 4.4], 1.15, y, y + 1.7, [2, 3]); } } });
  k.wbox('stone', { p0: [0.4, -5], dir: [0, -1] }, 0, 7.5, 12, 14, -0.1, 0, WALL, 'k');
  oriel(k); dormer(k, 0.6, 13.2); dormer(k, 3.6, 13.3); porch(k, ground(0.2, 2.6));
  finial(k, -4.65, 10.1, 15.75); finial(k, 12, -3.45, 15.05); finial(k, -9.5, -2.9, 15.4);
  for (const [b, y] of [[[5.5, 7.4, -7.6, -6.4], 18.6], [[-5.6, -4.4, -9, -7.8], 18.1]] as [Box, number][]) { k.box('stone', b[0], b[1], 12, y, b[2], b[3], BUFF, 'b'); if (!far) { k.box('stone', b[0] - 0.1, b[1] + 0.1, y - 0.75, y - 0.6, b[2] - 0.1, b[3] + 0.1, BRICK, ''); k.box('stone', b[0] - 0.12, b[1] + 0.12, y - 0.1, y + 0.06, b[2] - 0.12, b[3] + 0.12, BRICK, ''); } }
  garden(k, ground);
}

/** Timber and plaster on the gable over a moulded rail, with a window in the middle. */
function gableFace(k: HallKit, w: WallRef, s0: number, s1: number, lo: number, t: (s: number) => number, holes: [number, number, number, number][], c: number): void {
  const pts: [number, number][] = [], n = 14; for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; pts.push([s, Math.max(lo, t(s))]); }
  pts.push([c, t(c)]); pts.sort((a, b) => a[0] - b[0]);
  const P = (s: number, y: number): V3 => [w.p0[0] + w.dir[0] * s - w.dir[1] * 0.04, y, w.p0[1] + w.dir[1] * s + w.dir[0] * 0.04];
  for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]]; if (a[1] > lo + 0.02 || b[1] > lo + 0.02) k.quad('stone', P(a[0], lo), P(b[0], lo), P(b[0], b[1]), P(a[0], a[1]), INFILL); }
  const out: WallRef = { p0: [w.p0[0] - w.dir[1] * 0.04, w.p0[1] + w.dir[0] * 0.04], dir: w.dir };
  timbers(k, out, s0, s1, lo, t, holes, RED, 0.52, [lo]);
  for (const [a, b, y0, y1] of holes) window(k, out, a, b, y0, y1);
}
/** Window set on a plaster panel: glass, frame and bars. */
function window(k: HallKit, w: WallRef, a: number, b: number, y0: number, y1: number): void {
  k.panel('glassDark', w, a, b, y0, y1, 0.02, 0xffffff); if (k.detail === 2) return;
  bars(k, w, [[a, y0], [b, y0], [b, y1], [a, y1], [a, y0]], 0.08, 0, 0.08, RED);
  const n = Math.max(2, Math.round((b - a) / 0.6)); for (let i = 1; i < n; i++) k.panel('stone', w, a + ((b - a) * i) / n - 0.04, a + ((b - a) * i) / n + 0.04, y0, y1, 0.05, RED);
  if (!k.detail) for (let y = y0 + 0.4; y < y1 - 0.2; y += 0.4) k.panel('stone', w, a, b, y - 0.015, y + 0.015, 0.03, TEAL);
}
/** South gable: the two upper floors stand forward on brackets, timbered from the rail to the roof. */
function jetty(k: HallKit, w: WallRef, l: number): void {
  const o = 0.45, t = (s: number) => top(w)(Math.min(l - 0.02, Math.max(0.02, s))), out: WallRef = { p0: [w.p0[0], w.p0[1] + o], dir: [1, 0] }, lo = 7.1, c = -4.65 - w.p0[0], P = (s: number, y: number, e = 0): V3 => [w.p0[0] + s, y, w.p0[1] + o - e];
  k.poly('stone', [P(0, lo), P(l, lo), P(l, t(l)), P(c, t(c)), P(0, t(0))], INFILL);
  for (const s of [0, l]) { const q: V3[] = [P(s, lo), P(s, lo, o), P(s, t(s), o), P(s, t(s))]; k.poly('stone', s ? q : q.reverse(), INFILL, 0.9); }
  k.quad('stone', P(0, lo, o), P(l, lo, o), P(l, lo), P(0, lo), RED, 0.6);
  if (k.detail === 2) { for (const s of [1.8, l - 1.8]) k.panel('glassDark', out, s - 0.6, s + 0.6, 7.95, 9.6, 0.02, 0xffffff); return; }
  const holes: [number, number, number, number][] = [[1.15, 2.35, 7.95, 9.6], [l - 2.35, l - 1.15, 7.95, 9.6], [c - 0.95, c + 0.95, 11.1, 12.6]];
  timbers(k, out, 0, l, lo, t, holes, RED, 0.42, [lo + 0.05, 10.3]); for (const [a, b, y0, y1] of holes) window(k, out, a, b, y0, y1);
  if (!k.detail) for (let i = 0; i <= 4; i++) { const s = 0.1 + ((l - 0.2) * i) / 4; k.wbox('stone', w, s - 0.09, s + 0.09, 6.75, 7.1, 0, 0.35, RED, 'k'); }
}

/** Brick wall of the terrace with clipped shrubs. The hedges round the lawn are mapped (OpenStreetMap), and the world plants them. */
function garden(k: HallKit, g: (u: number, v: number) => number): void {
  k.box('stone', 1.9, 10.4, 3.4, 5.1, 3.5, 3.85, BRICK, 'b'); k.box('stone', 10.05, 10.4, 3.4, 5.1, 0.9, 3.5, BRICK, 'b');
  for (const [u, w, h] of [[3.3, 1.5, 1.75], [5.2, 1, 1.3], [7.6, 1.5, 1.85]]) hedgeRow(k, [u - w / 2, 5], [u + w / 2, 5], 1.3, h, g, HEDGE);
  hedgeRow(k, [11.7, 0.2], [11.7, 1.7], 1, 2.9, g, 0x41502c); // tall clipped yew at the corner
  if (k.detail < 2) { leaves(k, 1.6, 5.2, g(1.6, 5.2) + 0.7, 0.85, 0x6d7d58, 0.8); leaves(k, -0.3, 8.6, g(-0.3, 8.6) + 0.6, 0.55, 0x8d9478, 0.8); }
}

const at = (u: number, h: number, v: number): V3 => { const [x, z] = F.xz(u, v); return [x, BASE + h, z]; };
function build(ctx: LandmarkCtx) {
  const ground = (u: number, v: number) => ctx.heightAt(...F.xz(u, v)) - BASE, k0 = new HallKit(F, 0), s = new Solids(ctx, k0), walk = new HallKit(F, 0);
  for (const [b, y] of [[MAIN, 10.5], [WEST, 11.4], [OUT, 11.2], [COURT, 14], [PORCH, 8.7], [[-8, -1.1, 9.5, 9.95], 11.5]] as [Box, number][]) s.box(...b, 2.5, y);
  s.box(ORIEL.u - 1, ORIEL.u + 1, 0.2, 1, 7, 13.4); s.box(1.9, 10.4, 3.5, 3.85, 3.2, 5.1); s.box(10.05, 10.4, 0.9, 3.5, 3.2, 5.1);
  roofSolids({ prism: () => undefined } as unknown as Solids, walk, WINGS, FACES, 0); s.walk(walk, 'theta delta chi roofs');
  return buildLevels('theta-delta-chi', F, 20, hallMaterials(ctx), (k) => house(k, ground), 60, 180);
}

const house1: Landmark = {
  id: 'theta-delta-chi',
  name: 'Theta Delta Chi',
  replaces: ['w410353255'],
  views: [
    { name: 'Corner of Durant Avenue and College Avenue', pos: at(26, 5.2, 24), target: at(4, 8, 1) },
    { name: 'Durant Avenue', pos: at(-14, 4.4, 28), target: at(-3, 8, 4) },
    { name: 'Roofs from the north-west', pos: at(-30, 30, -32), target: at(0, 9, -2) },
  ],
  build,
};
export default house1;
