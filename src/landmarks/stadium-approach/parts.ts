/** Stairs, handrails and smooth paving laid from lines in plan (used by both approaches of the stadium). */
import { HallKit, Solids, type UV, type V3 } from '../halls/kit';
import { clip, flight } from '../north/parts';
import { tube } from '../newer/parts';

export type Ground = (u: number, v: number) => number;

/** One straight flight: from `s0` to `s1` along the direction `deg` (in plan, 0 = +u, clockwise seen from above) through `p`. */
export interface Run { p: UV; deg: number; s0: number; s1: number; h0: number; h1: number; n: number }

/** Where the line across the stairs at `s` meets an edge given as a line in plan. */
export function across(r: Run, s: number, edge: UV[]): UV {
  const a = (r.deg * Math.PI) / 180, d: UV = [Math.cos(a), Math.sin(a)], q: UV = [r.p[0] + d[0] * s, r.p[1] + d[1] * s], f = (e: UV): number => (e[0] - q[0]) * d[0] + (e[1] - q[1]) * d[1];
  for (let i = 0; i + 1 < edge.length; i++) { const x = f(edge[i]), y = f(edge[i + 1]); if (x <= 0 === y <= 0 || x === y) continue; const t = x / (x - y); return [edge[i][0] + (edge[i + 1][0] - edge[i][0]) * t, edge[i][1] + (edge[i + 1][1] - edge[i][1]) * t]; }
  return f(edge[0]) > 0 ? edge[0] : edge[edge.length - 1];
}
const mix = (a: UV, b: UV, t: number): UV => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/**
 * A climb of flights between a left and a right edge with paved landings in between. `lift` keeps the treads over the
 * terrain, which follows the measured slope only to a hand's breadth. Walked on as ramps through the middle of the risers.
 */
export function climb(k: HallKit, runs: Run[], left: UV[], right: UV[], lift: number, stair: number, landing: number, rails: number[], rail: number, walk?: HallKit): void {
  const ends = runs.map((r) => ({ a0: across(r, r.s0, left), a1: across(r, r.s1, left), b0: across(r, r.s0, right), b1: across(r, r.s1, right) }));
  const P = (p: UV, h: number): V3 => [p[0], h + lift, p[1]];
  runs.forEach((r, i) => {
    const e = ends[i], nx = ends[i + 1], mid = (r.h1 - r.h0) / r.n / 2;
    if (walk) walk.upPoly('tile', [P(e.a0, r.h0 + mid), P(e.b0, r.h0 + mid), P(e.b1, r.h1), P(e.a1, r.h1)], 0xffffff); else flight(k, [e.a0, e.b0], [e.a1, e.b1], r.h0 + lift, r.h1 + lift, r.n, stair);
    if (nx) (walk ?? k).upPoly(walk ? 'tile' : 'paving', [P(e.a1, r.h1), P(e.b1, r.h1), P(nx.b0, runs[i + 1].h0), P(nx.a0, runs[i + 1].h0)], landing);
    if (walk || k.detail === 2) return;
    for (const t of rails) {
      const a = mix(e.a0, e.b0, t), b = mix(e.a1, e.b1, t), L = Math.hypot(b[0] - a[0], b[1] - a[1]), x = 0.3 / L, H = 0.9 + lift, at = (f: number, h: number): V3 => { const q = mix(a, b, f), g = Math.max(0, Math.min(1, f)); return [q[0], r.h0 + (r.h1 - r.h0) * g + h, q[1]]; };
      tube(k, at(0, H), at(1, H), 0.024, 4, rail); if (k.detail) continue;
      for (const [f, g] of [[-x, 0], [1, 1 + x]]) tube(k, at(f, H), at(g, H), 0.024, 4, rail);
      const n = Math.max(1, Math.round(L / 1.6)); for (let j = 0; j <= n; j++) { const f = j === 0 ? -x : j === n ? 1 + x : j / n; tube(k, at(f, lift), at(f, H), 0.02, 4, rail); }
    }
  });
}

/** Ground evened out over a metre or two, never below what it covers: how a paved place lies on a slope. */
export const even = (g: Ground): Ground => (u, v) => {
  let s = 0, m = -1e9; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { s += g(u + i * 1.3, v + j * 1.3); m = Math.max(m, g(u + i * 0.55, v + j * 0.55)); }
  return Math.max(s / 9, m - 0.015);
};

/** Surface over the ground inside an outline of any shape, in cells of `cell` metres. */
export function lay(k: HallKit, m: 'paving' | 'stone' | 'tile', ring: UV[], h: Ground, cell: number, color: number | ((u: number, v: number) => number)): void {
  const U = ring.map((p) => p[0]), memo = new Map<string, number>();
  const H = ([u, v]: UV): V3 => { const id = `${u.toFixed(3)},${v.toFixed(3)}`; let y = memo.get(id); if (y === undefined) memo.set(id, (y = h(u, v))); return [u, y, v]; };
  for (let u = Math.floor(Math.min(...U) / cell) * cell; u < Math.max(...U); u += cell) {
    const strip = clip(clip(ring, [1, 0, -u]), [-1, 0, u + cell]); if (strip.length < 3) continue;
    for (let v = Math.floor(Math.min(...strip.map((p) => p[1])) / cell) * cell; v < Math.max(...strip.map((p) => p[1])); v += cell) {
      const q = clip(clip(strip, [0, 1, -v]), [0, -1, v + cell]); if (q.length < 3) continue;
      const p = q.map(H), c = typeof color === 'number' ? color : color(u + cell / 2, v + cell / 2); for (let i = 1; i + 1 < p.length; i++) k.upPoly(m, [p[0], p[i], p[i + 1]], c);
    }
  }
}

/** The line moved sideways: to the right of its direction if `out` is positive. */
export function offset(p: UV[], out: number): UV[] {
  return p.map((q, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [q[0] - ((b[1] - a[1]) / L) * out, q[1] + ((b[0] - a[0]) / L) * out]; });
}

/** Invisible rail: a thin wall that stops people, along a line at any slope. */
export function stop(s: Solids, line: V3[], h = 1.1): void {
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, n: UV = [(-(b[2] - a[2]) / L) * 0.05, ((b[0] - a[0]) / L) * 0.05];
    s.prism([[a[0] + n[0], a[2] + n[1]], [b[0] + n[0], b[2] + n[1]], [b[0] - n[0], b[2] - n[1]], [a[0] - n[0], a[2] - n[1]]], Math.min(a[1], b[1]) - 0.3, Math.max(a[1], b[1]) + h, { walkableTop: false });
  }
}
