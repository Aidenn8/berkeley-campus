/**
 * Studio Building, 2045 Shattuck Avenue at Addison Street: grey walls with rounded white bays, one of them round the corner over the
 * arched entrance, arched shop windows, a deep eave, and a red tiled mansard with flat-topped dormers.
 *
 * Evidence
 * - Everything on the two streets: photograph of May 2009 on Wikimedia Commons from across the junction. Its camera was fitted to the
 *   corners of the eave in the lidar (2021), and the places and heights of bays, windows, arches and dormers read off the two walls.
 * - Walls, eave, mansard, roof house: the same lidar, 0.5 m. The outline on OpenStreetMap (way 35089969) lies 1.8 m short of Addison Street.
 * - The name on the corner awning: the photograph, and the city's restaurant inspections of 2025-26.
 * Approximate: the north and east walls, the shops inside the arches, the fire escape.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { buildLevels, Frame, hallMaterials, HallKit, lettering, Solids, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { crown, crownWall, envelope, Face, flat, layRoof, plane, pS, rect, roofSolids, type Wing } from '../north/parts';
import { arc, bars, domeAwning, fireEscape } from '../town/parts';

const BASE = 58.7, F = new Frame(-846, 75, (-9.2 * Math.PI) / 180, BASE);
const GREY = 0x9f998c, WHITE = 0xe6e3dc, DARK = 0x584c46, RED = 0x7f4038, TILE = 0x7a4640, SOFFIT = 0xa79f92, BROWN = 0x66554c, SASH = 0x6e6259, FLAT = 0xbfbab0, MAROON = 0x7c2a34, IRON = 0x8f897f;

/** The front on Shattuck Avenue is 4 degrees off the square; s runs from the corner along both streets. */
const uw = (v: number): number => -12.1 - 0.074 * (v - 9.2);
const NW: UV = [uw(-8.2), -8.2], SW: UV = [-12.1, 9.2], SE: UV = [13.2, 9.2], NE: UV = [12.4, -8.2], CW: UV = [uw(6.7), 6.7], CS: UV = [-9.7, 9.2];
const { w: WEST, len: LW } = wallAB(NW, SW), { w: SOUTH, len: LS } = wallAB(SW, SE);
/** Sills and heads of the three upper storeys. */
const SILL = [6, 9.6, 13.25], HEAD = [8, 11.65, 15.3], BELT = 4.8, EAVE = 16.1, ROOF = 19.5;
/** Bays: middle of the round, its radius, the direction it faces, half its arc, its windows and half the width of one (degrees). */
interface Bow { c: UV; r: number; mid: number; half: number; wins: number[]; step: number; hw: number }
const front = (w: WallRef, s: number, mid: number): Bow => ({ c: [w.p0[0] + w.dir[0] * s + w.dir[1] * 0.9, w.p0[1] + w.dir[1] * s - w.dir[0] * 0.9], r: 1.8, mid, half: 60, wins: [40, 0, -40], step: 20, hw: 15.5 });
const BOWS: Bow[] = [{ c: [-11.17, 8.27], r: 1.86, mid: 135, half: 106, wins: [70, 35, 0, -35, -70], step: 17.5, hw: 11.5 }, front(WEST, LW - 7.85, 184.2), front(WEST, LW - 14.7, 184.2), front(SOUTH, 10.8, 90), front(SOUTH, 18.85, 90)];

const N = Math.hypot(1, 0.074), WINGS: Wing[] = [{ poly: [[uw(-8.1) + 0.15, -8.1], [uw(6.5) + 0.15, 6.5], [-9.35, 9.1], [13.1, 9.1], [12.3, -8.1]], planes: [plane(uw(0) + 0.15, 0, 16.6, 1 / N, 0.074 / N, 2.6), plane(-9.35, 9.1, 16.6, 1, -1, 2.6), pS(9.1, 16.6, 2.6), flat(ROOF)] }];
const FACES = envelope(WINGS).map((f) => ({ ...f, color: Math.abs(f.plane.a) + Math.abs(f.plane.b) < 0.01 ? FLAT : TILE }));

/** One storey-high round bay after another on a moulded foot, up to the eave. */
function bow(k: HallKit, b: Bow): void {
  const at = (a: number, r: number): UV => { const t = ((b.mid + a) * Math.PI) / 180; return [b.c[0] + Math.cos(t) * r, b.c[1] + Math.sin(t) * r]; }, pitch = [11, 20, 40][k.detail];
  const strip = (a0: number, a1: number, y0: number, y1: number, d0: number, d1: number, color: number, shade = 1) => {
    const n = Math.max(1, Math.round((a0 - a1) / pitch));
    for (let i = 0; i < n; i++) { const p = a0 + ((a1 - a0) * i) / n, q = a0 + ((a1 - a0) * (i + 1)) / n, [A, B, C, D] = [at(p, b.r + d0), at(q, b.r + d0), at(q, b.r + d1), at(p, b.r + d1)]; k.quad('stone', [A[0], y0, A[1]], [B[0], y0, B[1]], [C[0], y1, C[1]], [D[0], y1, D[1]], color, shade); }
  };
  const round = (pts: [y: number, d: number][], color: number) => { for (let i = 0; i + 1 < pts.length; i++) strip(b.half, -b.half, pts[i][0], pts[i + 1][0], pts[i][1], pts[i + 1][1], color); };
  if (k.detail < 2) { round([[BELT, -0.35], [5.15, 0.28], [5.4, 0.28], [5.4, 0]], DARK); round([[5.4, 0.03], [5.56, 0.03]], RED); } else round([[BELT, -0.2], [5.5, 0.15]], DARK);
  round([[5.5, 0], [SILL[0] - 0.25, 0]], GREY);
  for (let i = 0; i < 3; i++) {
    const y = SILL[i], h = HEAD[i], top = i === 2;
    round(k.detail === 0 ? [[y - 0.25, 0], [y - 0.25, 0.07], [y - 0.08, 0.13], [y, 0.13], [y, -0.12]] : [[y - 0.25, 0.08], [y, 0.08]], WHITE);
    for (const a of b.wins) { const { w, len } = wallAB(at(a + b.step, b.r + 0.03), at(a - b.step, b.r + 0.03)), e = b.r * Math.sin((b.hw * Math.PI) / 180); k.wall(w, len, y, h, [{ s0: len / 2 - e, s1: len / 2 + e, y0: y + 0.02, y1: h - 0.02, panes: [1, 2], depth: 0.12 }], { color: WHITE, depth: 0.12, frameColor: SASH, blinds: 0.6, blindColor: 0xd8d4c8 }); if (!k.detail) for (const s of [0.02, len - 0.2]) k.wbox('stone', w, s, s + 0.18, h - 0.16, h - 0.04, 0, 0.05, WHITE, 'k'); }
    const e = b.wins[0] + b.step; strip(b.half, e, y, h, 0.03, 0.03, WHITE); strip(-e, -b.half, y, h, 0.03, 0.03, WHITE);
    if (top) { round([[h, -0.12], [h, 0.08], [15.95, 0.08]], WHITE); round([[15.95, 0.12], [EAVE, 0.12]], RED); continue; }
    const z = SILL[i + 1] - 0.25;
    round(k.detail === 0 ? [[h, -0.12], [h, 0.07], [h + 0.26, 0.07], [h + 0.32, 0.16], [h + 0.44, 0.16], [h + 0.44, 0]] : [[h, 0.08], [h + 0.44, 0.08]], WHITE); round([[h + 0.44, 0], [z, 0]], GREY);
    if (k.detail) continue;
    for (const a of b.wins) { // white frame on the panel between two storeys, with a drop at each lower corner
      const p = a + b.step * 0.82, q = a - b.step * 0.82, y0 = h + 0.62, y1 = z - 0.14, d = 2.2;
      strip(p, q, y1 - 0.06, y1, 0.02, 0.02, WHITE); strip(p - 2 * d, q + 2 * d, y0 + 0.1, y0 + 0.16, 0.02, 0.02, WHITE); strip(p, p - d, y0 + 0.2, y1, 0.02, 0.02, WHITE); strip(q + d, q, y0 + 0.2, y1, 0.02, 0.02, WHITE);
      strip(p, p - 2.6 * d, y0 - 0.02, y0 + 0.2, 0.03, 0.03, WHITE); strip(q + 2.6 * d, q, y0 - 0.02, y0 + 0.2, 0.03, 0.03, WHITE);
    }
  }
}

/** Flat-topped dormer facing +v of the current part, its front on v = 0. */
function dormer(k: HallKit, u: number, v: number, deg: number): void {
  k.sub(u, v, deg, () => {
    const w: WallRef = { p0: [-1.2, 0], dir: [1, 0] };
    k.wall(w, 2.4, 16.55, 19.15, [-0.5, 0.5].map((s) => ({ s0: 1.2 + s - 0.39, s1: 1.2 + s + 0.39, y0: 17, y1: 18.75, panes: [1, 2] as [number, number], depth: 0.1 })), { color: WHITE, depth: 0.1, frameColor: SASH, blinds: 0.4 });
    k.panel('stone', { p0: [-1.2, -1.5], dir: [0, 1] }, 0, 1.5, 16.6, 19.15, 0, GREY); k.panel('stone', { p0: [1.2, 0], dir: [0, -1] }, 0, 1.5, 16.6, 19.15, 0, GREY);
    k.box('stone', -1.65, 1.65, 19.15, 19.45, -1.7, 0.45, DARK, ''); if (k.detail === 2) return;
    k.box('stone', -1.5, 1.5, 19.08, 19.15, -1.5, 0.32, WHITE, 't'); if (k.detail) return;
    for (let i = 0; i < 7; i++) k.box('stone', -1.44 + i * 0.46, -1.32 + i * 0.46, 18.94, 19.08, 0, 0.26, WHITE, 't');
    for (const e of [-1, 1]) for (let i = 0; i < 3; i++) k.box('stone', e > 0 ? 1.2 : -1.45, e > 0 ? 1.45 : -1.2, 18.94, 19.08, -0.3 - i * 0.42, -0.18 - i * 0.42, WHITE, 't');
  });
}

/** White moulding round an arch of radius r and along the corners of its field. */
function archTrim(k: HallKit, w: WallRef, s: number, y: number, r: number, half: number): void {
  if (k.detail === 2) return;
  bars(k, w, arc(s, y, r + 0.07, 180, 0, k.detail ? 8 : 16), 0.07, 0, 0.07, WHITE); if (k.detail) return;
  for (const e of [-1, 1]) { const c = arc(s, y, r + 0.3, e > 0 ? 8 : 172, e > 0 ? 72 : 108, 8); bars(k, w, [...c, [s + e * half, c[8][1]], [s + e * half, c[0][1]], c[0]], 0.025, 0, 0.04, WHITE); }
}

/** Arched shop window: the half-round light over a pale transom, and the shop front under it. */
function shop(f: Face, s: number, door: boolean, r = 1.22): void {
  f.open({ s0: s - r, s1: s + r, y0: 2.95, y1: 2.95 + r, arch: true, depth: 0.3, panes: [1, 1] });
  if (door) { f.open({ s0: s - 0.55, s1: s + 0.55, y0: 0.05, y1: 2.45, fill: 'door', doorColor: 0x3d3430, depth: 0.5 }); for (const e of [-1, 1]) f.open({ s0: s + e * 0.93 - 0.27, s1: s + e * 0.93 + 0.27, y0: 0.7, y1: 2.45, depth: 0.15 }); }
  else f.open({ s0: s - r, s1: s + r, y0: 0.75, y1: 2.45, depth: 0.15, panes: [2, 1] });
  f.then((w) => {
    if (f.k.detail === 2) return;
    archTrim(f.k, w, s, 2.95, r, r + 0.2); f.k.wbox('stone', w, s - r - 0.2, s + r + 0.2, 2.5, 2.9, 0, 0.06, SOFFIT, 'k');
    if (!f.k.detail) { for (const e of [-1, 1]) bars(f.k, w, [[s, 2.97], [s + e * 0.62, 3.9]], 0.045, -0.26, -0.2, BROWN); for (const e of [-1, 1]) f.k.wbox('stone', w, s + e * (r + 0.09) - 0.09, s + e * (r + 0.09) + 0.09, -0.3, 2.5, 0, 0.05, BROWN, 'b'); }
  });
}

function building(k: HallKit): void {
  const face = { frame: WHITE, depth: 0.32, blinds: 0.35, blindColor: 0xd8d4c8 };
  const upper = (a: UV, b: UV, at: [number, number][]) => { const { w, len } = wallAB(a, b), f = new Face(k, w, len, [{ y0: 5.35, y1: EAVE, color: GREY }], face); for (const [s, t] of at) for (let i = 0; i < 3; i++) { f.open({ s0: s, s1: t, y0: SILL[i] + 0.05, y1: HEAD[i] - 0.05, panes: [1, 2] }); f.then((r) => { if (!k.detail) k.wbox('stone', r, s - 0.06, t + 0.06, SILL[i] - 0.1, SILL[i] + 0.05, 0, 0.08, GREY, 'k'); }); } f.done(); };
  upper(NW, SW, [[LW - 5.2, LW - 4.15], [LW - 11.85, LW - 10.75]]);
  upper(SW, SE, [[4.95, 6], [6.2, 7.2], [13.5, 14.55], [14.8, 15.85], [21.4, 22.4], [22.85, 24]]);
  // ground storey: Shattuck Avenue, the cut corner, Addison Street
  const low = (a: UV, b: UV, fill: (f: Face, len: number) => void) => { const { w, len } = wallAB(a, b), f = new Face(k, w, len, [{ y0: -0.6, y1: BELT + 0.4, color: GREY }], { ...face, frame: BROWN, blinds: 0 }); fill(f, len); k.alwaysLit = 'mixed'; f.done(); k.alwaysLit = false; }; // shops, lit in the evening
  low(NW, CW, (f) => { for (const [s, d] of [[4.55, 0], [7.65, 0], [10.85, 1], [14.1, 0]] as const) shop(f, LW - s, d === 1); });
  low(CS, SE, (f) => {
    const s = (u: number) => u + 9.7; shop(f, s(-6.75), false);
    f.then((w) => { // blind arch with louvres, rain pipes, the awning of the last shop
      if (k.detail < 2) { const c = s(-1.6), A = arc(c, 3.05, 0.95, 180, 0, k.detail ? 6 : 12); k.poly('stone', [...A].reverse().map(([p, y]): V3 => [w.p0[0] + p, y, w.p0[1] + 0.012]), 0x4c443e); }
      if (!k.detail) for (const u of [-4.2, 1.25]) k.wbox('stone', w, s(u) - 0.05, s(u) + 0.05, 0, u > 0 ? EAVE : 4.6, 0, 0.12, GREY, 'tb');
      const a = s(8.5), b = s(12.9), P = (p: number, y: number, o: number): V3 => [w.p0[0] + p, y, w.p0[1] + o];
      k.quad('stone', P(a, 3.15, 1.3), P(b, 3.15, 1.3), P(b, 4.35, 0.02), P(a, 4.35, 0.02), MAROON); k.quad('stone', P(b, 3.14, 1.3), P(a, 3.14, 1.3), P(a, 4.34, 0.02), P(b, 4.34, 0.02), MAROON, 0.55); k.poly('stone', [P(a, 3.15, 0), P(a, 3.15, 1.3), P(a, 4.35, 0)], MAROON, 0.9); k.poly('stone', [P(b, 3.15, 1.3), P(b, 3.15, 0), P(b, 4.35, 0)], MAROON, 0.9); k.wbox('stone', w, a, b, 2.9, 3.15, 1.28, 1.3, MAROON, '');
    });
    f.open({ s0: s(4.1), s1: s(7.9), y0: 1.5, y1: 4.2, panes: [3, 2], depth: 0.2 }); f.open({ s0: s(8.8), s1: s(10.4), y0: 1.75, y1: 3.9, depth: 0.2, panes: [2, 1] }); f.open({ s0: s(10.6), s1: s(11.7), y0: 1.05, y1: 3.5, fill: 'door', doorColor: 0x3d3430, depth: 0.4 }); f.open({ s0: s(11.9), s1: s(12.9), y0: 1.75, y1: 3.9, depth: 0.2 });
  });
  low(CW, CS, (f, l) => {
    const c = l / 2;
    f.open({ s0: c - 1.45, s1: c - 0.6, y0: 0.35, y1: 2.5, depth: 0.5, lit: true }); f.open({ s0: c - 0.55, s1: c + 0.55, y0: 0.05, y1: 2.5, fill: 'door', doorColor: 0x2f2926, depth: 0.5 }); f.open({ s0: c + 0.6, s1: c + 1.45, y0: 0.35, y1: 2.5, depth: 0.5, lit: true });
    f.then((w) => { archTrim(k, w, c, 2.75, 1.58, 1.72); domeAwning(k, w, c, 1.52, 2.75, 1.5, 1.05, MAROON, undefined, 0.42); lettering(k, w, c, 2.42, 'SAIGON EXPRESS', 0.25, 0xf0ece4, 1.07, 0.13); if (k.detail < 2) for (const s of [0.16, l - 0.16]) { k.wbox('stone', w, s - 0.16, s + 0.16, -0.3, 2.75, 0, 0.1, BROWN, 'b'); } });
  });
  for (const [w, a, b] of [[WEST, 0, LW + 0.1], [SOUTH, -0.1, LS]] as const) {
    k.wbox('stone', w, a, b, BELT, 5.15, 0, 0.14, DARK, 'k'); k.wbox('stone', w, a, b, 5.15, 5.4, 0, 0.3, DARK, 'k'); k.panel('stone', w, a, b, 5.4, 5.56, 0.02, RED);
    if (k.detail < 2) { k.wbox('stone', w, a, b, 15.4, 15.95, 0, 0.08, WHITE, 'k'); k.wbox('stone', w, a, b, 15.95, EAVE, 0, 0.14, RED, 'k'); }
    if (!k.detail) for (let s = 0.3; s < b - 0.2; s += 0.4) { k.panel('stone', w, s, s + 0.16, 15.5, 15.82, 0.085, WHITE, 0.8); k.panel('stone', w, s + 0.04, s + 0.12, 15.56, 15.76, 0.09, WHITE, 1.04); }
    const e = w === WEST ? [0, LW + 0.98] : [-0.98, LS + 0.5]; k.wbox('stone', w, e[0], e[1] - (w === WEST ? 0.12 : 0), EAVE, 16.34, -0.2, 0.88, SOFFIT, 't'); k.wbox('stone', w, e[0], e[1], 16.34, 16.62, -0.4, 1, DARK, '');
  }
  k.poly('stone', ([CW, CS, SW] as UV[]).map(([u, v]): V3 => [u, BELT, v]), SOFFIT, 0.8); k.upPoly('stone', [SW, CS, CW].map(([u, v]): V3 => [u * 1.002, 16.62, v]), DARK);
  for (const b of BOWS) bow(k, b);
  // sides that do not face a street
  for (const [a, b, n] of [[SE, NE, 4], [NE, NW, 0]] as [UV, UV, number][]) { const { w, len } = wallAB(a, b), c = crown(WINGS, a, b, 0.05), f = new Face(k, w, len, [{ y0: -0.6, y1: c.top, color: GREY }], face); for (let j = 0; j < n; j++) for (let i = 0; i < 3; i++) f.open({ s0: 2 + j * 4, s1: 3.1 + j * 4, y0: SILL[i], y1: HEAD[i], panes: [1, 2] }); f.done(); crownWall(k, w, c, GREY); }
  layRoof(k, WINGS, FACES, { color: TILE, lay: 'shingle', mat: 'tile', pitch: 0.34, fascia: 0.1, fasciaColor: TILE });
  if (k.detail === 0) for (const [a, b, u, v] of [[CW, CS, 0.08, 0.1]] as [UV, UV, number, number][]) for (const p of [a, b]) bars(k, { p0: [p[0] + u, p[1] - v], dir: [1, 0] }, [[0, 16.6], [0.02, 16.8]], 0.09, 0, 0.1, TILE);
  for (const u of [-5.95, -2, 2.05, 6.05, 10.1]) dormer(k, u, 8.98, 0);
  dormer(k, WEST.p0[0] + WEST.dir[0] * (LW - 8.55) + 0.22, WEST.p0[1] + WEST.dir[1] * (LW - 8.55), 94.2); dormer(k, -10.68, 7.78, 45);
  // roof house round the light well
  k.box('stone', -1.2, 3.2, ROOF, 20.85, -4.3, 3.4, GREY, 'tb'); k.upPoly('stone', rect(-1.2, 3.2, -4.3, 3.4).map(([u, v]): V3 => [u, 20.85, v]), FLAT); k.upPoly('stone', rect(0, 2.6, -3.6, -1.2).map(([u, v]): V3 => [u, 20.88, v]), 0x2f2d2b); k.box('stone', -1.4, 1.9, ROOF, 22.6, -0.7, 1.6, GREY, 'b');
  fireEscape(k, WEST, LW - 13.1, LW - 9.4, [5.75, 9.3, 12.95], 1, IRON, 17.6);
}

const at = (u: number, h: number, v: number): V3 => { const [x, z] = F.xz(u, v); return [x, BASE + h, z]; };
function build(ctx: LandmarkCtx) {
  const s = new Solids(ctx, new HallKit(F, 0)), walk = new HallKit(F, 0);
  s.prism([NW, CW, CS, SE, NE], -0.8, BELT); s.prism([NW, SW, SE, NE], BELT, EAVE + 0.4); s.box(-1.2, 3.2, -4.3, 3.4, ROOF, 20.85); s.box(-1.4, 1.9, -0.7, 1.6, ROOF, 22.6);
  roofSolids({ prism: () => undefined } as unknown as Solids, walk, WINGS, FACES, 0); s.walk(walk, 'studio building roof');
  return buildLevels('studio-building', F, 20, hallMaterials(ctx), building, 60, 190);
}

const studio: Landmark = {
  id: 'studio-building',
  name: 'Studio Building',
  replaces: ['w35089969'],
  clearShops: true,
  views: [
    { name: 'From across Shattuck Avenue and Addison Street', pos: at(-36, 2.2, 28), target: at(-6, 8, 4) },
    { name: 'Front on Shattuck Avenue', pos: at(-36, 2, 0), target: at(-11, 8, 1) },
    { name: 'Roofs from the south-west', pos: at(-34, 34, 36), target: at(0, 12, 0) },
  ],
  build,
};
export default studio;
