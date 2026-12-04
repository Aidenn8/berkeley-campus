/**
 * Parts for the buildings finished since 2021 (the Gateway, the Undergraduate Academic Building, Anchor House, Grimes):
 * glass fronts along any line, with blades at the mullions, and fronts where every bay is a window beside a solid panel.
 * No index.ts here: the registry must not take this folder for a landmark.
 */
import { HallKit, hash, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { tint } from '../north/parts';

export const along = (w: WallRef, s: number, out = 0): UV => [w.p0[0] + w.dir[0] * s - w.dir[1] * out, w.p0[1] + w.dir[1] * s + w.dir[0] * out];
/** The same wall line starting `s` further on, moved out by `out`. */
export const shift = (w: WallRef, s: number, out = 0): WallRef => ({ p0: along(w, s, out), dir: w.dir });

export const length = (p: UV[]): number => p.slice(1).reduce((l, q, i) => l + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);

/** Smooth line through the points, cut into equal steps of about `step`. */
export function smooth(pts: UV[], step: number): UV[] {
  const fine: UV[] = [], at = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < 12; j++) {
    const t = j / 12, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    fine.push([0, 1].map((x) => 0.5 * (2 * b[x] + (c[x] - a[x]) * t + (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * t * t + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * t * t * t)) as UV);
  }
  fine.push(pts[pts.length - 1]);
  const L = length(fine), n = Math.max(1, Math.round(L / step)), out: UV[] = [fine[0]];
  let i = 1, gone = 0;
  for (let j = 1; j < n; j++) {
    const want = (j * L) / n;
    for (;; i++) { const d = Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]); if (gone + d >= want) { const t = (want - gone) / d; out.push([fine[i - 1][0] + (fine[i][0] - fine[i - 1][0]) * t, fine[i - 1][1] + (fine[i][1] - fine[i - 1][1]) * t]); break; } gone += d; }
  }
  out.push(fine[fine.length - 1]);
  return out;
}

/** Every `n`th point of a line, always with its ends (the coarser levels of detail). */
export const thin = (p: UV[], n: number): UV[] => p.filter((_, i) => i % n === 0 || i === p.length - 1);
export const stepOf = (k: HallKit): number => [1, 2, 4][k.detail];

/** Night: as chance has it, always ('mixed' in brightness), or never. */
export type Glow = boolean | 'mixed' | 'never';
export interface Lites { frame?: number; fin?: number; out?: number; lit?: Glow | ((i: number) => Glow); w?: number; rows?: number[]; deep?: number }

/** Glass along a line: one tall pane to a step, a blade at every mullion, transoms at the given shares of the height. */
export function lites(k: HallKit, path: UV[], y0: number, y1: number, o: Lites = {}): void {
  const p = thin(path, stepOf(k)), frame = o.frame ?? 0x2b2e30, d = -(o.deep ?? 0.06), t = o.w ?? 0.07, keep = k.alwaysLit;
  for (let i = 0; i < p.length - 1; i++) {
    const { w, len } = wallAB(p[i], p[i + 1]), on = typeof o.lit === 'function' ? o.lit(i * stepOf(k)) : (o.lit ?? false);
    k.alwaysLit = on || keep;
    const bars = k.detail === 0 && (o.fin === undefined || !!o.rows);
    if (bars) k.panel('stone', w, 0, len, y0 - 0.1, y1 + 0.1, d - 0.02, frame); // runs on behind the slab edges: no light through the seam
    const cuts = bars ? [0, ...(o.rows ?? []), 1] : [0, 1], e = bars ? 0.035 : 0, lap = bars ? 0 : 0.08;
    for (let j = 0; j + 1 < cuts.length; j++) k.panel('glass', w, e, len - e, y0 + (y1 - y0) * cuts[j] + e - lap, y0 + (y1 - y0) * cuts[j + 1] - e + lap, d, 0xffffff, 1, { s0: 0, y0 });
    k.alwaysLit = keep;
    if (o.fin === undefined || k.detail === 2) continue;
    k.wbox('stone', w, -t / 2, t / 2, y0, y1, d, o.out ?? 0.28, o.fin, 'btk');
  }
}

/** Band along a line: a slab edge, a coping, a fascia. */
export function band(k: HallKit, path: UV[], y0: number, y1: number, out0: number, out1: number, color: number, skip = 'k'): void {
  const p = thin(path, stepOf(k));
  for (let i = 0; i < p.length - 1; i++) { const { w, len } = wallAB(p[i], p[i + 1]); k.wbox('stone', w, 0, len, y0, y1, out0, out1, color, skip); }
}

export interface Bays { panel: number; frame?: number; out?: number; rows?: number[]; /** Share of the groups of bays that are lit, or no light at all. */ lit?: number | 'never'; /** Scalloped panel: hollow, rising to one sharp edge. Else a flat one. */ hollow?: boolean; flip?: boolean; /** How far the glass stands back (0.12). */ deep?: number }

/** One storey of bays from s0 to s1: in each a window taking `share(i)` of it, then a solid panel. */
export function bays(k: HallKit, w: WallRef, s0: number, s1: number, n: number, y0: number, y1: number, share: (i: number) => number, o: Bays): void {
  const p = (s1 - s0) / n, frame = o.frame ?? 0x2b2e30, top = o.out ?? 0.28, d = -(o.deep ?? 0.12), B = k.detail === 2 ? 2 : 1;
  const P = (s: number, y: number, out: number): V3 => { const [u, v] = along(w, s, out); return [u, y, v]; };
  if (k.detail === 0) k.panel('stone', w, s0, s1, y0 - 0.1, y1 + 0.1, d - 0.02, frame);
  const glow = (i: number): Glow => (o.lit === 'never' ? 'never' : hash(Math.floor(i / 3), y0, w.p0[0]) < (o.lit ?? 0) ? 'mixed' : false);
  for (let i = 0; i < n; i += B) {
    const g = Math.max(0, Math.min(1, share(i))) * p * B, a = s0 + i * p, e = Math.min(s1, a + p * B);
    const at = (x: number) => (o.flip ? a + e - x : x); // mirrored bay: panel first
    const span = (x: number, y: number): [number, number] => (o.flip ? [at(y), at(x)] : [x, y]);
    const b = a + g;
    if (k.detail === 2) { const [x, y] = span(b, e), was = k.alwaysLit; if (o.lit !== undefined) k.alwaysLit = glow(i); k.panel('glass', w, a, e, y0, y1, 0, 0xffffff, 1, { s0: a, y0 }); k.alwaysLit = was; if (y - x > 0.1) k.panel('stone', w, x, y, y0, y1, 0.08, o.panel, 0.95); continue; }
    if (g > 0.15) {
      const cuts = k.detail === 0 ? [0, ...(o.rows ?? []), 1] : [0, 1], m = k.detail === 0 ? 0.04 : -0.06, [x, y] = span(a, b), was = k.alwaysLit;
      if (o.lit !== undefined) k.alwaysLit = glow(i);
      for (let j = 0; j + 1 < cuts.length; j++) k.panel('glass', w, x + Math.max(0, m), y - Math.max(0, m), y0 + (y1 - y0) * cuts[j] + m, y0 + (y1 - y0) * cuts[j + 1] - m, d, 0xffffff, 1, { s0: x, y0 });
      k.alwaysLit = was;
    }
    if (e - b < 0.05) continue;
    const sec: UV[] = !o.hollow ? [[b, top], [e, top]] : k.detail === 1 ? [[b, 0.02], [e, top]] : y1 - y0 < 3 ? [[b, 0.03], [b + (e - b) * 0.6, 0.07], [e, top]] : [[b, 0.03], [b + (e - b) * 0.45, 0.05], [b + (e - b) * 0.8, top * 0.45], [e, top]];
    const q = o.flip ? sec.map(([s, h]) => [at(s), h] as UV).reverse() : sec;
    for (let j = 0; j + 1 < q.length; j++) k.quad('stone', P(q[j][0], y0, q[j][1]), P(q[j + 1][0], y0, q[j + 1][1]), P(q[j + 1][0], y1, q[j + 1][1]), P(q[j][0], y1, q[j][1]), o.panel, 1 - 0.05 * Math.abs(q[j + 1][1] - q[j][1]) / 0.1);
    const [l, r] = [q[0], q[q.length - 1]];
    k.quad('stone', P(r[0], y0, r[1]), P(r[0], y0, d), P(r[0], y1, d), P(r[0], y1, r[1]), o.panel, 0.86);
    if (!o.hollow || o.flip) k.quad('stone', P(l[0], y0, d), P(l[0], y0, l[1]), P(l[0], y1, l[1]), P(l[0], y1, d), o.panel, 0.86);
    if (k.detail === 0) k.poly('stone', [P(r[0], y0, d), ...q.slice().reverse().map(([s, h]) => P(s, y0, h)), P(l[0], y0, d)], tint(o.panel, 0.7));
  }
}

/** Flat ring cut by a hole given the same way round. */
export const ringWithHole = (k: HallKit, outer: UV[], hole: UV[], y: number, color: number): void => k.hpoly('stone', outer, [hole.slice().reverse()], y, color);

export const oval = (c: UV, a: number, b: number, deg: number, n: number): UV[] => Array.from({ length: n }, (_, i) => {
  const t = (-i / n) * 2 * Math.PI, q = (deg * Math.PI) / 180, x = Math.cos(t) * a, y = Math.sin(t) * b; // the outside on the right of travel
  return [c[0] + x * Math.cos(q) - y * Math.sin(q), c[1] + x * Math.sin(q) + y * Math.cos(q)] as UV;
});

/** A tuft of strap leaves (agave, sedge, lily): `n` blades round a point. */
export function tuft(k: HallKit, u: number, y: number, v: number, size: number, color: number, n = 3): void {
  if (k.detail > 0) return;
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.28 + u * 3; k.sprig([u + Math.cos(a) * size * 0.2, y + size * 0.35, v + Math.sin(a) * size * 0.2], [Math.cos(a), 0.35, Math.sin(a)], size, color, u * 7 + v * 3 + i); }
}

/** Round (or, with 4 sides, square) bar between any two points, without ends. */
export function tube(k: HallKit, a: V3, b: V3, r: number, n: number, color: number): void {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0], d[1], d[2]) || 1, e = d.map((x) => x / L);
  const up = Math.abs(e[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], cross = (p: number[], q: number[]) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const u0 = cross(up, e), m = Math.hypot(u0[0], u0[1], u0[2]), u = u0.map((x) => x / m), w = cross(e, u);
  const P = (c: V3, i: number): V3 => { const t = ((i + 0.5) / n) * 2 * Math.PI, x = Math.cos(t) * r, y = Math.sin(t) * r; return [c[0] + u[0] * x + w[0] * y, c[1] + u[1] * x + w[1] * y, c[2] + u[2] * x + w[2] * y]; };
  for (let i = 0; i < n; i++) k.quad('stone', P(a, i), P(a, i + 1), P(b, i + 1), P(b, i), color, 0.94 + 0.06 * Math.sin((i / n) * 6.28));
}

/** Guard rail along a line at any slope: top bar, posts, thin rails between. */
export function guard(k: HallKit, line: V3[], color: number, h = 1.07, bars = 4, post = 1.8): void {
  if (k.detail === 2) return;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]], L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(L / post)), at = (t: number, y: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + y, a[2] + (b[2] - a[2]) * t];
    tube(k, at(0, h), at(1, h), 0.035, 4, color);
    if (k.detail) continue;
    for (let j = i ? 1 : 0; j <= n; j++) tube(k, at(j / n, 0), at(j / n, h), 0.03, 4, color);
    for (let j = 1; j <= bars; j++) tube(k, at(0, (h * j) / (bars + 1)), at(1, (h * j) / (bars + 1)), 0.009, 3, color);
  }
}
