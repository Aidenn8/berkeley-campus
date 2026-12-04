/**
 * Parts for the flat-roofed modern buildings on the north and west edges: outlines moved in and out, parapet roofs,
 * ribbon windows, louvres, fins, rooftop plant. Outlines ("rings") run so that the outside is on the right of travel seen
 * from below, as `wallAB` wants: south side west to east, east side south to north.
 */
import { HallKit, Solids, hash, wallAB, type HallOpening, type MatKey, type UV, type V3, type WallRef } from '../halls/kit';
import { Face, tint, type Band, type FaceOpts } from './parts';

export interface Edge { a: UV; b: UV; w: WallRef; len: number; i: number }
export const edges = (ring: UV[]): Edge[] => ring.map((a, i) => { const b = ring[(i + 1) % ring.length]; return { a, b, i, ...wallAB(a, b) }; });

/** Outline moved inwards by `d` (one distance, or one for each edge); negative moves it out. */
export function offset(ring: UV[], d: number | number[]): UV[] {
  const E = edges(ring), n = ring.length, dd = (i: number) => (typeof d === 'number' ? d : d[i]);
  const line = (i: number): [UV, UV] => { const { a, w } = E[(i + n) % n], q = dd((i + n) % n); return [[a[0] + w.dir[1] * q, a[1] - w.dir[0] * q], w.dir as UV]; };
  return ring.map((p, i) => {
    const [a, u] = line(i - 1), [b, v] = line(i), c = u[0] * v[1] - u[1] * v[0];
    if (Math.abs(c) < 0.02) return [p[0] + v[1] * dd(i), p[1] - v[0] * dd(i)];
    const t = ((b[0] - a[0]) * v[1] - (b[1] - a[1]) * v[0]) / c;
    return [a[0] + u[0] * t, a[1] + u[1] * t];
  });
}

/** Flat roof behind a parapet: the surface at `y`, the inner faces and the coping at `top`. */
export function roofDeck(k: HallKit, ring: UV[], y: number, top: number, color: number, cap: number, th = 0.35, mat: MatKey = 'stone'): void {
  const inner = offset(ring, th);
  k.hpoly(mat, inner, [], y, color);
  if (top <= y + 0.02) return;
  const o = offset(ring, -0.04);
  edges(ring).forEach(({ i }) => {
    const j = (i + 1) % ring.length, V = (p: UV, h: number): V3 => [p[0], h, p[1]];
    k.upPoly('stone', [V(o[i], top), V(o[j], top), V(inner[j], top), V(inner[i], top)], cap, 1.04);
    if (k.detail < 2) { k.quad('stone', V(inner[j], y), V(inner[i], y), V(inner[i], top), V(inner[j], top), tint(cap, 0.9)); k.quad('stone', V(o[i], top - 0.12), V(o[j], top - 0.12), V(o[j], top), V(o[i], top), cap); }
  });
}

/** Horizontal slats standing in front of a wall: `n` of them between y0 and y1, `d` deep, starting `out` from the wall. */
export function louvres(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number, n: number, out: number, d: number, color: number, th = 0.05): void {
  if (k.detail === 2) { k.panel('stone', w, s0, s1, y0 + (y1 - y0) * 0.25, y1 - (y1 - y0) * 0.1, out + d * 0.5, color, 0.86); return; }
  const m = k.detail === 1 ? Math.max(2, Math.round(n / 2.5)) : n, p = (y1 - y0) / m, t = k.detail === 1 ? Math.min(p * 0.5, th * 2.5) : th;
  const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx, P = (s: number, y: number, o: number): V3 => [px + dx * s + nx * o, y, pz + dz * s + nz * o];
  for (let i = 0; i < m; i++) {
    const y = y0 + (i + 0.5) * p;
    k.quad('stone', P(s0, y, out + d), P(s1, y, out + d), P(s1, y + t, out + d), P(s0, y + t, out + d), color);
    k.upPoly('stone', [P(s0, y + t, out), P(s1, y + t, out), P(s1, y + t, out + d), P(s0, y + t, out + d)], color, 1.05);
    if (k.detail === 0) k.quad('stone', P(s0, y, out), P(s1, y, out), P(s1, y, out + d), P(s0, y, out + d), color, 0.7);
  }
}

/** Thin flat piece seen from above and below (slat, canopy, bar). */
export function sheet(k: HallKit, pts: V3[], color: number, th = 0.05, under = 0.72): void {
  k.upPoly('stone', pts, color);
  const [a, b, c] = pts, up = (b[2] - a[2]) * (c[0] - a[0]) - (c[2] - a[2]) * (b[0] - a[0]) >= 0, low = pts.map((p) => [p[0], p[1] - th, p[2]] as V3);
  k.poly('stone', up ? low.reverse() : low, color, under);
}

/** Upright blade standing out of a wall. */
export const fin = (k: HallKit, w: WallRef, s: number, y0: number, y1: number, out: number, color: number, t = 0.06): void => { if (k.detail < 2) k.wbox('stone', w, s - t, s + t, y0, y1, 0, out, color, 'k'); };

/** A band of windows between two floors, cut into lights of about `p` with mullions between them. */
export function ribbon(f: Face, s0: number, s1: number, y0: number, y1: number, p: number, o: Partial<HallOpening> & { mullion?: number } = {}): void {
  const n = Math.max(1, Math.round((s1 - s0) / p)), q = (s1 - s0) / n, m = o.mullion ?? 0.12;
  for (let i = 0; i < n; i++) f.open({ s0: s0 + i * q + m / 2, s1: s0 + (i + 1) * q - m / 2, y0, y1, ...o });
}

/** Glass wall: a frame of `color` filled with lights of about `p` by `h`. */
export function curtain(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number, p: number, h: number, color: number, o: { lit?: boolean; depth?: number; t?: number } = {}): void {
  const n = Math.max(1, Math.round((s1 - s0) / p)), m = Math.max(1, Math.round((y1 - y0) / h)), r = (y1 - y0) / m, t = (o.t ?? 0.08) / 2, d = o.depth ?? 0.06;
  // one pane a bay, the bars over it: cheap, and the bay lights as one window
  const ref: WallRef = { p0: [w.p0[0] + w.dir[0] * s0, w.p0[1] + w.dir[1] * s0], dir: w.dir };
  const B = k.detail === 2 ? Math.max(1, Math.round(n / 3)) : n, b = (s1 - s0) / B;
  k.wall(ref, s1 - s0, y0, y1, Array.from({ length: B }, (_, i) => ({ s0: i * b + t, s1: (i + 1) * b - t, y0: y0 + t, y1: y1 - t, depth: d, lit: o.lit ?? hash(i, y0, s0 + w.p0[0]) < 0.5 })), { color, depth: d, groundShade: 1 });
  if (k.detail === 2) return;
  for (let j = 1; j < m; j++) k.wbox('stone', w, s0, s1, y0 + j * r - t, y0 + j * r + t, -d, 0.01, color, 'kb');
}

/** Plant room or screen on a roof, with louvre lines on its sides. */
export function plant(k: HallKit, u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, color: number, lines = 0.5): void {
  k.box('stone', u0, u1, y0, y1, v0, v1, color, 'b');
  if (k.detail > 0 || lines <= 0) return;
  for (const { w, len } of edges([[u0, v1], [u1, v1], [u1, v0], [u0, v0]])) for (let y = y0 + lines; y < y1 - 0.1; y += lines) k.panel('stone', w, 0.06, len - 0.06, y, y + 0.06, 0.012, color, 0.66);
}

/** Railing of posts and a few rails (or pickets, pitch < 0.3) along a wall line. */
export function rail(k: HallKit, w: WallRef, s0: number, s1: number, y: number, h: number, out: number, color: number, bars = 4): void {
  if (k.detail === 2 || s1 - s0 < 0.2) return;
  k.wbox('stone', w, s0, s1, y + h - 0.05, y + h, out - 0.03, out + 0.03, color, 'k');
  if (k.detail === 1) return;
  const n = Math.max(1, Math.round((s1 - s0) / 1.8)), d = (s1 - s0) / n;
  for (let i = 0; i <= n; i++) k.wbox('stone', w, s0 + i * d - 0.025, s0 + i * d + 0.025, y, y + h - 0.05, out - 0.025, out + 0.025, color, 'bt');
  for (let j = 1; j < bars; j++) { const b = y + (j * (h - 0.05)) / bars; k.wbox('stone', w, s0, s1, b, b + 0.02, out - 0.01, out + 0.01, color, 'k'); }
}

/** One elevation in a single call: bands from bottom to top, then whatever `fn` opens in it. */
export function facade(k: HallKit, e: { w: WallRef; len: number }, bands: Band[], o: FaceOpts, fn?: (f: Face) => void): void {
  const f = new Face(k, e.w, e.len, bands, o);
  fn?.(f);
  f.done();
}

/** Collider of a whole outline. */
export const solid = (s: Solids, ring: UV[], y0: number, y1: number): void => s.prism(ring, y0, y1);
