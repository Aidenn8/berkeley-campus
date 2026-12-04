/** The seats: rows between the aisles, the block letter on the east side, landings with their doors, the tunnel to the field, the rim. */
import type { LandmarkCtx } from '../types';
import { HallKit, hash, Solids, type UV, type V3, type WallRef } from '../halls/kit';
import { AISLES, along, rake, RIM, ROWS, WALK, WALK_W, WALL, type Aisle } from './plan';
import { rayHit } from './kit';

export const S = {
  bench: { E: 0xbfae8c, S: 0xc9ac69, W: 0xc0a670, N: 0xb39c78 }, riser: 0x857c6c, chair: 0xd48f38, chairRiser: 0x9c6f38, cover: 0xc3c8cc, letter: 0x7b848e, letterRiser: 0x626a75,
  concrete: 0xbcb7ac, concreteDark: 0x98948a, wall: 0x22365a, wallGrey: 0xaaa69b, dark: 0x1d2024,
};

interface Ray { i: UV; o: UV; /** Unit vector up the rows. */ d: UV; len: number; /** Distance from `i` to the outside wall. */ ring: number; /** Ground outside is level with the rim: no wall there. */ open: boolean; ys: number[]; rim: number }
interface Strip { a: Ray; b: Ray; kind: 'aisle' | 'seat'; /** Aisle before this strip. */ at: Aisle; /** Rows laid flat as a landing: from, to (not included). */ flat?: [number, number]; /** The tunnel: no rows below this one. */ from?: number }

const HALF = 0.6, TUNNEL = 3.4, MOUTH = 11;
/** The letter on the east side (aerial of 2022): its box, the box inside it and the opening, with cut corners. */
const C = { u: [-9.75, 10.4], v: [-81.5, -53.7], iu: [-6, 6.7], iv: [-76.8, -57.8], gap: [-73.6, -62] };
const cut = (x: number, y: number, u: number[], v: number[], c: number) =>
  x > u[0] && x < u[1] && y > v[0] && y < v[1] && Math.min(x - u[0], u[1] - x) + Math.min(y - v[0], v[1] - y) > c;
const inLetter = (u: number, v: number) => cut(u, v, C.u, C.v, 1.9) && !cut(u, v, C.iu, C.iv, 2.3) && !(u > C.iu[1] - 0.05 && v > C.gap[0] && v < C.gap[1]);
const LETTER_SPLITS = [-9.75, -7.8, -6, -4, 4.6, 6.7, 8.5, 10.4];

/** Landings inside the stands with a door behind them: the aisle they are on, first row, rows deep (lidar: level 8.15 and 4.35 above the field). */
const LANDINGS: { q: Aisle['q']; n: number; k: number; rows: number }[] = [
  { q: 'N', n: 12, k: 17, rows: 4 }, { q: 'W', n: 9, k: 17, rows: 4 }, { q: 'W', n: 6, k: 17, rows: 4 }, { q: 'W', n: 3, k: 17, rows: 4 }, { q: 'N', n: 9, k: 17, rows: 4 },
  { q: 'S', n: 9, k: 17, rows: 4 }, { q: 'S', n: 6, k: 17, rows: 4 }, { q: 'S', n: 3, k: 17, rows: 4 }, { q: 'S', n: 1, k: 6, rows: 3 }, { q: 'W', n: 1, k: 6, rows: 3 },
];

export interface Bowl { strips: Strip[]; /** Level of the ground at the north gate. */ gate: number }

/** Every ray and strip, clockwise from the middle of the east side. `ring`: outline of the stadium in this frame. */
export function layout(ctx: LandmarkCtx, k: HallKit, ring: UV[]): Bowl {
  const base = k.frame.base, ground = (p: UV) => ctx.heightAt(...k.frame.xz(...p)) - base;
  const ray = (i: UV, o: UV): Ray => {
    const L = Math.hypot(o[0] - i[0], o[1] - i[1]), d: UV = [(o[0] - i[0]) / L, (o[1] - i[1]) / L], hit = rayHit(ring, i, d), P = (t: number): UV => [i[0] + d[0] * t, i[1] + d[1] * t];
    const open = ground(P(hit + 2)) > RIM - 1.2 && ground(P(hit - 2)) > RIM - 1.2, len = open ? L : Math.min(L, hit - 2.6), ys: number[] = [];
    // Rows keep clear of the ground model where that still has the hill in them (bakes without the level floor of levels.json).
    for (let r = 0, prev = -9; r < ROWS; r++) ys.push((prev = Math.max(rake(r / (ROWS - 1)), prev + 0.05, ...[0.1, 0.6, 1].map((f) => ground(P(((r + f) / ROWS) * len)) + 0.1).filter((y) => y < RIM - 0.5))));
    const rim = Math.max(RIM, ...[0.3, 1, 1.8, 2.4].map((t) => Math.min(ground(P(len + t)), RIM + 0.6) + 0.07));
    return { i, o: P(len), d, len, ring: hit, open, ys, rim };
  };
  const n = AISLES.length, strips: Strip[] = [];
  // An aisle's two edges, then the seats to the next one.
  const edge = (a: Aisle, s: number): Ray => {
    const L = Math.hypot(a.o[0] - a.i[0], a.o[1] - a.i[1]), p: UV = [(-(a.o[1] - a.i[1]) / L) * HALF * s, ((a.o[0] - a.i[0]) / L) * HALF * s];
    return ray([a.i[0] + p[0], a.i[1] + p[1]], [a.o[0] + p[0], a.o[1] + p[1]]);
  };
  const first: Ray[] = AISLES.map((a) => edge(a, -1)), last = AISLES.map((a) => edge(a, 1));
  for (let j = 0; j < n; j++) {
    const a = AISLES[j], b = AISLES[(j + 1) % n];
    strips.push({ a: first[j], b: last[j], kind: 'aisle', at: a });
    const mids: Ray[] = [];
    if (j === n - 1) for (const u of LETTER_SPLITS) mids.push(ray([u, -41.4], [u, -86.2]));
    if (a.q === 'N' && a.n === 12) mids.push(ray([-72.5, -TUNNEL], [-113, -TUNNEL]));
    if (b.q === 'N' && b.n === 12) mids.push(ray([-72.5, TUNNEL], [-113, TUNNEL]));
    const rays = [last[j], ...mids, first[(j + 1) % n]];
    for (let m = 0; m + 1 < rays.length; m++) strips.push({ a: rays[m], b: rays[m + 1], kind: 'seat', at: a });
  }
  for (const l of LANDINGS) {
    const j = AISLES.findIndex((a) => a.q === l.q && a.n === l.n), near = [AISLES[(j + n - 1) % n], AISLES[j]];
    for (const s of strips) if ((s.kind === 'seat' && near.includes(s.at)) || (s.kind === 'aisle' && s.at === AISLES[j])) s.flat = [l.k, l.k + l.rows];
  }
  for (const s of strips) if (Math.abs(s.a.i[1]) < TUNNEL + 0.01 && Math.abs(s.b.i[1]) < TUNNEL + 0.01 && s.a.i[0] < 0) s.from = MOUTH;
  return { strips, gate: ground([-119.5, 0]) + 0.02 };
}

const pt = (r: Ray, t: number, y: number): V3 => [r.i[0] + r.d[0] * t, y, r.i[1] + r.d[1] * t];
const row = (r: Ray, k: number) => (r.len * k) / ROWS;
/** Height of row k of a strip on one of its rays. */
const high = (s: Strip, r: Ray, k: number) => (s.flat && k >= s.flat[0] && k < s.flat[1] ? r.ys[s.flat[0]] : r.ys[k]);

function colours(s: Strip, k0: number, k1: number): [number, number] {
  if (s.kind === 'aisle' || (s.flat && k0 >= s.flat[0] && k1 <= s.flat[1])) return [S.concrete, S.concreteDark];
  const { q, n } = s.at, f = (k0 + k1) / 2 / ROWS, m = along(along(s.a.i, s.a.o, f), along(s.b.i, s.b.o, f), 0.5);
  if (q !== 'N' && q !== 'E' && Math.abs(s.a.i[0]) < 25 && Math.abs(s.b.i[0]) < 25) return [S.chair, S.chairRiser]; // chairs with backs, in the middle of the west side
  if (Math.abs(m[1]) < 27 && Math.abs(s.a.i[1]) < 15.3 && Math.abs(s.b.i[1]) < 15.3 && m[0] > 0) return [S.cover, S.cover]; // sections under pale sheets at the south end (2024)
  if (m[1] < 0 && Math.abs(m[0]) < 14 && inLetter(m[0], m[1])) return [S.letter, S.letterRiser];
  const h = hash(n, q.charCodeAt(0)), c = S.bench[q], t = 0.95 + 0.09 * h;
  return [((((c >> 16) * t) | 0) << 16) | (((((c >> 8) & 255) * t) | 0) << 8) | (((c & 255) * t) | 0), S.riser];
}

/** A wall on the line a-b that faces the field when a comes before b clockwise, seen from above. */
const face = (k: HallKit, a: V3, b: V3, yb: number, ya: number, color: number, shade = 1) => k.quad('stone', a, b, [b[0], yb, b[2]], [a[0], ya, a[2]], color, shade);

export function drawBowl(k: HallKit, { strips, gate }: Bowl): void {
  const far = k.detail > 0, step = k.detail === 0 ? 1 : k.detail === 1 ? 2 : 4;
  for (const [x, s] of strips.entries()) {
    const { a, b } = s, K0 = s.from ?? 0;
    for (let r = K0; r < ROWS; r += step) {
      const e = Math.min(ROWS, r + step), [seat, riser] = colours(s, r, e), ta = row(a, r), tb = row(b, r), ta1 = row(a, e), tb1 = row(b, e);
      if (far) { // one slope over several rows, in the mean colour of seats and fronts
        const top = (q: Ray) => (e < ROWS ? high(s, q, e) : q.rim);
        k.upPoly('stone', [pt(a, ta, high(s, a, r)), pt(b, tb, high(s, b, r)), pt(b, tb1, top(b)), pt(a, ta1, top(a))], seat, riser === seat || s.kind === 'aisle' ? 0.96 : k.detail === 2 ? 0.86 : (r - K0) & 2 ? 0.92 : 0.8);
        continue;
      }
      const ya = high(s, a, r), yb = high(s, b, r), na = e < ROWS ? high(s, a, e) : a.rim, nb = e < ROWS ? high(s, b, e) : b.rim;
      k.upPoly('stone', [pt(a, ta, ya), pt(b, tb, yb), pt(b, tb1, yb), pt(a, ta1, ya)], seat);
      if (na - ya > 0.01) face(k, pt(a, ta1, ya), pt(b, tb1, yb), nb, na, riser);
    }
    // The rim, the walk in front of the first row and the field wall.
    const ea = a.open ? a.len + 2.4 : a.ring - 0.3, eb = b.open ? b.len + 2.4 : b.ring - 0.3;
    k.upPoly('stone', [pt(a, a.len, a.rim), pt(b, b.len, b.rim), pt(b, eb, b.rim), pt(a, ea, a.rim)], S.concrete, 0.97);
    if (a.open && b.open) face(k, pt(b, eb, b.rim - 0.5), pt(a, ea, a.rim - 0.5), a.rim, b.rim, S.concrete, 0.9);
    if (K0) continue;
    const W = -WALK_W, mid = Math.abs(a.i[0]) < 27 && a.i[1] > 0;
    k.upPoly('stone', [pt(a, W + 0.25, WALK), pt(b, W + 0.25, WALK), pt(b, 0, WALK), pt(a, 0, WALK)], S.concrete);
    face(k, pt(a, 0, WALK), pt(b, 0, WALK), b.ys[0], a.ys[0], S.concreteDark);
    face(k, pt(a, W, -0.3), pt(b, W, -0.3), WALL, WALL, mid ? S.wallGrey : S.wall);
    k.upPoly('stone', [pt(a, W, WALL), pt(b, W, WALL), pt(b, W + 0.25, WALL), pt(a, W + 0.25, WALL)], S.concrete);
    if (!far) face(k, pt(b, W + 0.25, WALK), pt(a, W + 0.25, WALK), WALL, WALL, S.concreteDark);
    if (far || !s.flat) continue;
    // Cheeks of a landing, where the next strip has its rows.
    const p = strips[(x + strips.length - 1) % strips.length], q = strips[(x + 1) % strips.length];
    for (let r = s.flat[0] + 1; r < s.flat[1]; r++) {
      const cheek = (g: Ray, flip: boolean) => { const y = high(s, g, r), A = pt(g, row(g, r), y), B = pt(g, row(g, r + 1), y), A1: V3 = [A[0], g.ys[r], A[2]], B1: V3 = [B[0], g.ys[r], B[2]]; if (flip) k.quad('stone', A, B, B1, A1, S.concreteDark); else k.quad('stone', B, A, A1, B1, S.concreteDark); };
      if (!p.flat) cheek(a, true);
      if (!q.flat) cheek(b, false);
    }
  }
  // The small concrete houses over the doors behind the landings.
  if (k.detail < 2) for (const s of strips) {
    if (!s.flat || s.kind !== 'aisle') continue;
    const r = s.a, y = r.ys[s.flat[0]], t = row(r, s.flat[1]), m = along(pt2(s.a, t), pt2(s.b, t), 0.5), w: WallRef = { p0: [m[0] + r.d[1] * 2, m[1] - r.d[0] * 2], dir: [-r.d[1], r.d[0]] };
    k.wbox('stone', w, 0, 4, y, y + 2.75, -2.9, 0.05, S.concrete);
    k.panel('stone', w, 0.7, 3.3, y, y + 2.15, 0.07, S.dark);
  }
  tunnel(k, strips, gate);
}
const pt2 = (r: Ray, t: number): UV => [r.i[0] + r.d[0] * t, r.i[1] + r.d[1] * t];

/** Floor of the way in from the north gate to the field. */
export const TUNNEL_IN = -114.2, TUNNEL_OUT = -82.4;
export const tunnelFloor = (u: number, gate: number): number => 0.03 + (gate - 0.03) * Math.min(1, Math.max(0, (TUNNEL_OUT - 4 - u) / (TUNNEL_OUT - 4 - (TUNNEL_IN + 2))));

function tunnel(k: HallKit, strips: Strip[], gate: number): void {
  const r = strips.find((s) => s.from && s.a.i[1] > 3)?.a ?? strips.find((s) => s.from)!.a, at = (kk: number) => -72.5 - (kk / ROWS) * r.len, T = TUNNEL, mouth = at(MOUTH);
  for (const v of [-T, T]) { // side walls of the trench, up to the rows beside it
    const q = (u0: number, u1: number, y0: number, y1: number, c: number) => v > 0 ? k.quad('stone', [u0, y0, v], [u1, y0, v], [u1, y1, v], [u0, y1, v], c, 0.9) : k.quad('stone', [u1, y0, v], [u0, y0, v], [u0, y1, v], [u1, y1, v], c, 0.9);
    q(-69.8, -72.5, 0, WALL, S.concrete);
    for (let i = 0; i < MOUTH; i++) q(at(i), at(i + 1), 0, r.ys[i], S.concrete);
    q(mouth, TUNNEL_IN, 0, 6.2, S.concreteDark);
  }
  const floor = [-69.8, TUNNEL_OUT - 4, TUNNEL_IN], y = (u: number) => tunnelFloor(u, gate);
  for (let i = 0; i < 2; i++) k.upPoly('stone', [[floor[i], y(floor[i]), -T], [floor[i], y(floor[i]), T], [floor[i + 1], y(floor[i + 1]), T], [floor[i + 1], y(floor[i + 1]), -T]], S.concreteDark);
  k.quad('stone', [mouth, 3.9, T], [mouth, 3.9, -T], [mouth, r.ys[MOUTH], -T], [mouth, r.ys[MOUTH], T], S.concrete);
  if (k.detail < 2) k.poly('stone', [[mouth, 3.9, -T], [mouth, 3.9, T], [TUNNEL_IN, 6.0, T], [TUNNEL_IN, 6.0, -T]], S.concreteDark, 0.7);
}

/** What one walks on and into. */
export function bowlColliders(k: HallKit, solids: Solids, { strips, gate }: Bowl): void {
  const s = new HallKit(k.frame, 0);
  const up = (...p: V3[]) => s.upPoly('tile', p, 0xffffff);
  for (const t of strips) {
    const K0 = t.from ?? 0, cuts = [...new Set([K0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, ROWS, ...(t.flat ?? [])])].filter((c) => c >= K0).sort((a, b) => a - b);
    const y = (r: Ray, c: number) => (c === 0 ? r.ys[0] : c === ROWS ? r.rim - 0.2 : (r.ys[c - 1] + r.ys[c]) / 2);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const c = cuts[i], e = cuts[i + 1], flat = t.flat && c >= t.flat[0] && e <= t.flat[1], Y = (r: Ray, q: number) => (flat ? r.ys[t.flat![0]] : y(r, q));
      up(pt(t.a, row(t.a, c), Y(t.a, c)), pt(t.b, row(t.b, c), Y(t.b, c)), pt(t.b, row(t.b, e), Y(t.b, e)), pt(t.a, row(t.a, e), Y(t.a, e)));
    }
    const ea = t.a.open ? t.a.len + 2.4 : t.a.ring - 0.3, eb = t.b.open ? t.b.len + 2.4 : t.b.ring - 0.3;
    up(pt(t.a, t.a.len, t.a.rim), pt(t.b, t.b.len, t.b.rim), pt(t.b, eb, t.b.rim), pt(t.a, ea, t.a.rim));
    up(pt(t.a, t.a.len - 0.4, t.a.rim - 0.2), pt(t.b, t.b.len - 0.4, t.b.rim - 0.2), pt(t.b, t.b.len, t.b.rim), pt(t.a, t.a.len, t.a.rim));
    if (K0) continue;
    const W = -WALK_W;
    up(pt(t.a, W, WALK), pt(t.b, W, WALK), pt(t.b, 0.3, WALK), pt(t.a, 0.3, WALK));
    solids.prism([pt2(t.a, W), pt2(t.b, W), pt2(t.b, W + 0.3), pt2(t.a, W + 0.3)], -1, WALL);
  }
  const T = TUNNEL, y = (u: number) => tunnelFloor(u, gate), f = [-69.7, TUNNEL_OUT - 4, TUNNEL_IN];
  for (let i = 0; i < 2; i++) up([f[i], y(f[i]), -T], [f[i], y(f[i]), T], [f[i + 1], y(f[i + 1]), T], [f[i + 1], y(f[i + 1]), -T]);
  for (const v of [-T - 0.3, T]) { solids.box(-72.6, -69.8, v, v + 0.3, -1, WALL); solids.box(-82.5, -72.6, v, v + 0.3, -1, 5); solids.box(TUNNEL_IN, -82.5, v, v + 0.3, -1, 6); }
  solids.walk(s, 'stadium stands');
}
