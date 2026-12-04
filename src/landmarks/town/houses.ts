/** Parts of the big old houses on the avenues: half-timber, ivy, bays. */
import { hash, type HallKit, type UV, type V3, type WallRef } from '../halls/kit';
import { hedge } from '../hearst-gymnasium/parts';
import { crown, tint, type Face, type Wing } from '../north/parts';

/** Upright timbers with rails on a piece of wall whose top is `top(s)`, left out where windows are. */
export function timbers(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, top: (s: number) => number, holes: [s0: number, s1: number, y0: number, y1: number][], color: number, pitch = 0.5, rails: number[] = [], width = 0.15): void {
  if (k.detail === 2) return;
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), step = k.detail ? 2 : 1;
  for (let i = 0; i <= n; i += step) {
    const s = Math.min(s1 - width / 2, Math.max(s0 + width / 2, s0 + ((s1 - s0) * i) / n)), end = top(s) - 0.05;
    let y = y0;
    for (const [a, b, c, d] of holes.filter(([a, b]) => s > a - width && s < b + width).sort((p, q) => p[2] - q[2])) { if (c > y + 0.1 && a < b) k.panel('stone', w, s - width / 2, s + width / 2, y, Math.min(c, end), 0.03, color); y = Math.max(y, d); }
    if (end > y + 0.1) k.panel('stone', w, s - width / 2, s + width / 2, y, end, 0.03, color);
  }
  for (const y of rails) k.wbox('stone', w, s0, s1, y - 0.1, y + 0.1, 0, 0.06, color, 'k');
}

/** Creeper on a wall: patches of leaves with ragged edges, denser where `cover(s, y)` is nearer to 1. */
export function ivy(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number, cover: (s: number, y: number) => number, color: number): void {
  const c = k.detail === 0 ? 0.36 : k.detail === 1 ? 0.8 : 1.6, n = Math.max(1, Math.round((s1 - s0) / c)), m = Math.max(1, Math.round((y1 - y0) / c)), [dx, dz] = w.dir, jag = k.detail ? 0.3 : 0.75;
  const P = (s: number, y: number, o: number): V3 => [w.p0[0] + dx * s - dz * o, y, w.p0[1] + dz * s + dx * o];
  const Q = (i: number, j: number): V3 => P(s0 + ((s1 - s0) * (i + jag * (hash(i, j, s0) - 0.5))) / n, y0 + ((y1 - y0) * (j + jag * (hash(j, i, y0) - 0.5))) / m, 0.045 + 0.05 * hash(i, j, 5));
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, p = y0 + ((y1 - y0) * j) / m, q = y0 + ((y1 - y0) * (j + 1)) / m;
    if (cover((a + b) / 2, (p + q) / 2) < 0.15 + 0.8 * hash(i, j, s0)) continue;
    k.quad('plant', Q(i, j), Q(i + 1, j), Q(i + 1, j + 1), Q(i, j + 1), color, 0.8 + 0.24 * hash(j, i, 3));
    if (!k.detail) for (let t = 0; t < 2; t++) k.sprig(P(a + (b - a) * hash(i, j, t), p + (q - p) * hash(j, i, t), 0.07), [-dz, 0.1, dx], 0.24, color, i * 17 + j * 5 + t);
  }
}

/** Clipped hedge that follows the ground along a straight line parallel to one axis of the frame. */
export function hedgeRow(k: HallKit, a: UV, b: UV, width: number, height: number, ground: (u: number, v: number) => number, color: number): void {
  const alongU = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]), L = alongU ? b[0] - a[0] : b[1] - a[1], n = Math.max(1, Math.round(Math.abs(L) / (k.detail === 2 ? 8 : 4)));
  for (let i = 0; i < n; i++) {
    const p = (alongU ? a[0] : a[1]) + (L * i) / n, q = (alongU ? a[0] : a[1]) + (L * (i + 1)) / n, c = alongU ? a[1] : a[0], g = alongU ? [ground(p, c), ground(q, c)] : [ground(c, p), ground(c, q)], y0 = Math.min(...g) - 0.1, y1 = (g[0] + g[1]) / 2 + height;
    if (alongU) hedge(k, Math.min(p, q), Math.max(p, q), y0, y1, c - width / 2, c + width / 2, color); else hedge(k, c - width / 2, c + width / 2, y0, y1, Math.min(p, q), Math.max(p, q), color);
  }
}

/** Near only: the courses on the piece of a shingled wall that stands under a gable, and single weathered shingles all over the wall (`loose` per square metre). */
export function shingles(f: Face, wings: Wing[], y0: number, color: number, course: { pitch: number; dark: number }, loose = 2): void {
  const { k, w, len } = f; if (k.detail) return;
  const c = crown(wings, w.p0, [w.p0[0] + w.dir[0] * len, w.p0[1] + w.dir[1] * len], 0.2), dark = tint(color, course.dark), peak = Math.max(...c.line.map((p) => p[1]));
  const under = (y: number): [number, number][] => { const out: [number, number][] = []; let a = -1; for (let s = 0; s <= len; s += 0.1) { const i = c.line.findIndex((p) => p[0] >= s), p = c.line[Math.max(0, i - 1)], q = c.line[Math.max(0, i)], h = p === q ? p[1] : p[1] + ((q[1] - p[1]) * (s - p[0])) / (q[0] - p[0]), on = h > y + 0.04; if (on && a < 0) a = s; if ((!on || s + 0.1 > len) && a >= 0) { if (s - a > 0.2) out.push([a, s]); a = -1; } } return out; };
  f.then(() => {
    for (let y = c.top + 0.1; y < peak; y += course.pitch) for (const [a, b] of under(y)) k.panel('stone', w, a, b, y - 0.015, y + 0.015, 0.008, dark);
    const n = Math.round(len * (c.top - y0) * loose);
    for (let i = 0; i < n; i++) { const s = 0.1 + hash(i, len, y0) * (len - 0.5), y = y0 + course.pitch * Math.floor((hash(len, i) * (c.top - y0 - 0.3)) / course.pitch) + 0.03, d = 0.1 + 0.22 * hash(i, 7); if (f.ops.some((o) => s + d > o.s0 - 0.15 && s < o.s1 + 0.15 && y + 0.2 > o.y0 - 0.15 && y < o.y1 + 0.15)) continue; k.panel('stone', w, s, s + d, y, y + 0.18, 0.006, color, 0.72 + 0.62 * hash(i, 3)); }
  });
}
