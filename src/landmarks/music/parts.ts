/**
 * Shared pieces of Hertz and Morrison Halls (Gardner Dailey, 1958): salmon stucco, low tiled gables with deep eaves whose
 * undersides are coffered and set with diamonds, blue-grey steel windows, square tan posts of the covered walks.
 * Folder without an index.ts, so the registry does not load it.
 */
import { HallKit, type HallOpening, type V3, type WallRef } from '../halls/kit';
import { on } from '../gothic/parts';

export const WALL = 0xc99a78, CREAM = 0xd9b18a, TILE = 0x9e6c55, STEEL = 0x707d83, GUTTER = 0x473d38, DOOR = 0x4a5d63, SOFFIT = 0xc6a585, BRICK = 0x8d6353;
export const THICK = 0.34;

export interface Gable { /** Axis of the ridge. */ ax: 'u' | 'v'; a: number; b: number; /** Eaves and their heights, ridge and its height (tops of the tiles). */ e0: number; y0: number; e1: number; y1: number; r: number; yr: number }
export const heightOf = (g: Gable, c: number): number => (c < g.r ? g.y0 + ((g.yr - g.y0) * (c - g.e0)) / (g.r - g.e0) : g.y1 + ((g.yr - g.y1) * (g.e1 - c)) / (g.e1 - g.r));
export const gp = (g: Gable, a: number, c: number, y: number): V3 => (g.ax === 'u' ? [a, y, c] : [c, y, a]);

/** Polygon turned so that it faces down. */
export function down(k: HallKit, pts: V3[], color: number, shade = 1): void {
  let ny = 0; for (let i = 0; i < pts.length; i++) { const [x0, , z0] = pts[i], [x1, , z1] = pts[(i + 1) % pts.length]; ny += z0 * x1 - x0 * z1; }
  k.poly('stone', ny > 0 ? [...pts].reverse() : pts, color, shade);
}
/** Polygon turned towards the horizontal direction (nx, nz). */
export function face(k: HallKit, mat: 'stone' | 'tile' | 'copper' | 'wood', pts: V3[], nx: number, nz: number, color: number, shade = 1): void {
  let x = 0, z = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; x += (a[1] - b[1]) * (a[2] + b[2]); z += (a[0] - b[0]) * (a[1] + b[1]); }
  k.poly(mat, x * nx + z * nz < 0 ? [...pts].reverse() : pts, color, shade);
}

/** Coffers under an overhang: from p0 to p1 along the wall, `d` from the wall to the edge; ribs and a pyramid in each field. */
export function coffers(k: HallKit, p0: V3, p1: V3, d: V3, pitch = 1.25, diamonds = true): void {
  if (k.detail) return;
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]), n = Math.max(1, Math.round(len / pitch)), P = (s: number, t: number, low: number): V3 => [p0[0] + (p1[0] - p0[0]) * s + d[0] * t, p0[1] + (p1[1] - p0[1]) * s + d[1] * t - low, p0[2] + (p1[2] - p0[2]) * s + d[2] * t], r = 0.075 / len;
  for (let i = 0; i <= n; i++) { const s = Math.min(1 - r, Math.max(r, i / n)); down(k, [P(s - r, 0, 0.05), P(s + r, 0, 0.05), P(s + r, 0.97, 0.05), P(s - r, 0.97, 0.05)], CREAM); }
  down(k, [P(0, 0.9, 0.055), P(1, 0.9, 0.055), P(1, 1, 0.055), P(0, 1, 0.055)], CREAM); down(k, [P(0, 0, 0.055), P(1, 0, 0.055), P(1, 0.08, 0.055), P(0, 0.08, 0.055)], CREAM);
  if (diamonds) for (let i = 0; i < n; i++) { const a = i / n + r * 2, b = (i + 1) / n - r * 2, m = (a + b) / 2, q: V3[] = [P(a, 0.5, 0.012), P(m, 0.14, 0.012), P(b, 0.5, 0.012), P(m, 0.84, 0.012)], c = P(m, 0.5, 0.05); q.forEach((x, j) => down(k, [x, q[(j + 1) % 4], c], SOFFIT, [0.82, 0.95, 1.08, 0.9][j])); }
}

/** Tiled gable roof with its soffits, gutters and verges. `w0`, `w1`: wall lines under the eaves; `o`: overhang of the ends. */
export function gableRoof(k: HallKit, g: Gable, w0: number, w1: number, ends: [number, number], o: { ribs?: boolean; coffer?: boolean; gutter?: boolean } = {}): void {
  const A = g.a - ends[0], B = g.b + ends[1], P = (a: number, c: number, dy = 0): V3 => gp(g, a, c, heightOf(g, c) + dy), t = -THICK, dir = g.ax === 'u' ? (s: number): [number, number] => [0, s] : (s: number): [number, number] => [s, 0], end = g.ax === 'u' ? (s: number): [number, number] => [s, 0] : (s: number): [number, number] => [0, s];
  for (const [e, w, s] of [[g.e0, w0, -1], [g.e1, w1, 1]]) {
    k.slope([P(A, e), P(B, e), gp(g, B, g.r, g.yr), gp(g, A, g.r, g.yr)], TILE, o.ribs === false ? 1e6 : 0.42);
    if (k.detail < 2) {
      if (Math.abs(e - w) > 0.3) { down(k, [P(A, e, t), P(B, e, t), P(B, w, t), P(A, w, t)], SOFFIT); if (o.coffer !== false) { const d = gp(g, 0, e - w, heightOf(g, e) - heightOf(g, w)); coffers(k, P(g.a, w, t), P(g.b, w, t), d); } }
      for (const [a, x, q] of [[A, g.a, -1], [B, g.b, 1]]) if (Math.abs(a - x) > 0.3) { down(k, [P(a, e, t), gp(g, a, g.r, g.yr + t), gp(g, x, g.r, g.yr + t), P(x, e, t)], SOFFIT); if (o.coffer !== false) coffers(k, P(x, e, t), gp(g, x, g.r, g.yr + t), gp(g, a - x, 0, 0)); void q; }
    }
    const [nx, nz] = dir(s); face(k, 'stone', [P(A, e, t), P(B, e, t), P(B, e, -0.04), P(A, e, -0.04)], nx, nz, CREAM);
    if (o.gutter !== false) { const h = heightOf(g, e), q = (a: number, c: number, y: number) => gp(g, a, c, y); face(k, 'copper', [q(A, e + s * 0.13, h - 0.17), q(B, e + s * 0.13, h - 0.17), q(B, e + s * 0.13, h + 0.02), q(A, e + s * 0.13, h + 0.02)], nx, nz, GUTTER); if (k.detail < 2) down(k, [q(A, e, h - 0.17), q(B, e, h - 0.17), q(B, e + s * 0.13, h - 0.17), q(A, e + s * 0.13, h - 0.17)], GUTTER); }
    for (const [a, q] of [[A, -1], [B, 1]]) if (ends[q < 0 ? 0 : 1] > 0) { const [x, z] = end(q), F = (c: number, y: number): V3 => gp(g, a, c, heightOf(g, c) + y); face(k, 'stone', [F(e, t), F(g.r, t), F(g.r, -0.1), F(e, -0.1)], x, z, CREAM); const G = (c: number, y: number): V3 => gp(g, a + q * 0.05, c, heightOf(g, c) + y); face(k, 'copper', [G(e, -0.13), G(g.r, -0.13), G(g.r, 0.05), G(e, 0.05)], x, z, GUTTER); }
  }
  k.cap(gp(g, A, g.r, g.yr), gp(g, B, g.r, g.yr), TILE);
}

/** Stucco wall with steel windows, `n` lights each. */
export function stucco(k: HallKit, w: WallRef, len: number, y0: number, y1: number, ops: (HallOpening & { n?: number })[], color = WALL): void {
  k.wall(w, len, y0, y1, ops, { color, depth: 0.16, blinds: 0.6, blindColor: 0xe9e6dc, litFraction: 0.5, groundShade: 0.93 });
  if (k.detail) return;
  for (const o of ops) { if ((o.fill ?? 'window') !== 'window') continue; const n = o.n ?? 2, b = 0.055, W = o.s1 - o.s0; for (let i = 0; i <= n; i++) { const s = o.s0 + (W * i) / n; k.panel('metal', w, Math.max(o.s0, s - b), Math.min(o.s1, s + b), o.y0, o.y1, -0.11, STEEL); } for (const y of [o.y0, o.y1 - b]) k.panel('metal', w, o.s0, o.s1, y, y + b, -0.105, STEEL); k.wbox('stone', w, o.s0 - 0.04, o.s1 + 0.04, o.y0 - 0.07, o.y0, 0, 0.05, 0xa87a60, 'k'); }
}

/** Triangle of wall under a gable, up to the underside of the roof. `s0`: coordinate of the wall's start on the gable's cross axis, `dir` its sense. */
export function pediment(k: HallKit, w: WallRef, len: number, g: Gable, s0: number, dir: 1 | -1, y: number): void {
  const q = on(w), c = (s: number) => s0 + dir * s, r = dir * (g.r - s0), pts: V3[] = [q(0, 0, y), q(len, 0, y), q(len, 0, heightOf(g, c(len)) - 0.1)]; if (r > 0 && r < len) pts.push(q(r, 0, g.yr - 0.1)); pts.push(q(0, 0, heightOf(g, c(0)) - 0.1)); k.poly('stone', pts, WALL);
}

/** Square post with its little base and cap. */
export function post(k: HallKit, u: number, v: number, y0: number, y1: number, a = 0.22): void {
  k.box('stone', u - a, u + a, y0 - 0.5, y1, v - a, v + a, CREAM, 'tb'); if (k.detail) return; k.box('stone', u - a - 0.06, u + a + 0.06, y0 - 0.1, y0 + 0.12, v - a - 0.06, v + a + 0.06, CREAM, 'b');
}

/** Blue-grey doors with cream mouldings, `n` leaves between s0 and s1, under a transom light. */
export function doors(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number, n: number): void {
  const b = 0.08, W = (s1 - s0) / n, yt = y0 + Math.min(2.2, y1 - y0); k.panel('wood', w, s0, s1, y0, y1, -0.02, DOOR);
  for (let i = 0; i < n; i++) { const a = s0 + i * W + b * 1.4, c = s0 + (i + 1) * W - b * 1.4; k.alwaysLit = 'mixed'; k.panel('glass', w, a, c, y0 + 0.95, yt - 0.12, 0, 0xffffff); if (yt < y1 - 0.3) k.panel('glass', w, a, c, yt + 0.08, y1 - 0.08, 0, 0xffffff); k.alwaysLit = false; if (k.detail) continue; k.panel('wood', w, a, c, y0 + 0.2, y0 + 0.8, 0, 0xa4b1ac); for (const [x0, x1, z0, z1] of [[a - 0.03, c + 0.03, y0 + 0.92, y0 + 0.95], [a - 0.03, c + 0.03, yt - 0.12, yt - 0.09], [a - 0.03, a, y0 + 0.95, yt - 0.12], [c, c + 0.03, y0 + 0.95, yt - 0.12], [a - 0.03, c + 0.03, y0 + 0.8, y0 + 0.83], [a - 0.03, c + 0.03, y0 + 0.17, y0 + 0.2]]) k.panel('stone', w, x0, x1, z0, z1, 0.006, 0xd8ccb4); }
}

/** Round opening with a lattice of four petals. */
export function rosette(k: HallKit, w: WallRef, s: number, y: number, r: number): void {
  const q = on(w), n = k.detail === 0 ? 20 : 8, p = (t: number, a: number, o: number): V3 => q(s + a * Math.cos(t), o, y + a * Math.sin(t)), z = (i: number) => (i * 2 * Math.PI) / n; k.poly('stone', Array.from({ length: n }, (_, i) => p(z(i), r, 0.008)), 0x8a6450); if (k.detail === 2) return;
  for (let i = 0; i < n; i++) k.quad('stone', p(z(i), r * 0.86, 0.04), p(z(i), r * 1.08, 0.04), p(z(i + 1), r * 1.08, 0.04), p(z(i + 1), r * 0.86, 0.04), CREAM);
  if (k.detail) return; for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, b = a + Math.PI / 4; k.quad('stone', p(a, r * 0.3, 0.03), p(a, r * 0.45, 0.03), p(b, r * 0.45, 0.03), p(b, r * 0.3, 0.03), CREAM); if (i % 2 === 0) { const t = 0.085 / r; k.quad('stone', p(a + t, r * 0.42, 0.03), p(a - t, r * 0.42, 0.03), p(a - t * 0.5, r * 0.9, 0.03), p(a + t * 0.5, r * 0.9, 0.03), CREAM); } }
}
