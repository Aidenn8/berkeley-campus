/** The plan of Orchard Lane and its parts; see index.ts for the sources. World metres (x, z), heights above the datum of the survey. */
import { Frame, HallKit, Solids, type UV, type V3 } from '../halls/kit';
import { clip, flight, parapet, tint } from '../north/parts';

export const F = new Frame(755, 326, 0, 139);
const P = (x: number, z: number): UV => F.uv(x, z);
const H = (y: number): number => y - F.base;

/** One straight piece from its foot `a` to its head `b` (middle line), widths there, height at both, number of risers (0: a paved slope). */
export interface Piece { a: UV; b: UV; w: [number, number]; y: [number, number]; n: number; side: 'cheek' | 'rail' | 'kerb'; north?: 'kerb' }

/**
 * From Panoramic Way up to the bend below its next loop. Heights and lines: the ground points of the lidar of 2021, in sections across every
 * metre (treads and landings show as level bands); numbers of steps from their rise at 16 to 17 cm each, as counted in the photographs.
 */
export const PIECES: Piece[] = [
  { a: [723.7, 333.7], b: [727.5, 332.8], w: [3.4, 3.4], y: [139.85, 141.72], n: 12, side: 'kerb' },
  { a: [727.5, 332.8], b: [742.9, 329.6], w: [4.4, 4.4], y: [141.75, 143.66], n: 0, side: 'kerb' },
  { a: [742.9, 329.6], b: [749.3, 328.0], w: [3.3, 3.3], y: [143.66, 147.14], n: 21, side: 'cheek' },
  // round the corner of the landing; the stair everyone photographs starts broad and narrows
  { a: [753.9, 322.9], b: [758.9, 324.1], w: [4.3, 3.1], y: [147.25, 149.6], n: 14, side: 'cheek' },
  { a: [759.3, 324.2], b: [764.4, 324.75], w: [3.1, 3.1], y: [149.64, 152.26], n: 16, side: 'rail' },
  { a: [768.0, 324.15], b: [772.2, 323.2], w: [3, 2.9], y: [152.46, 154.72], n: 14, side: 'cheek' },
  { a: [775.9, 322.15], b: [782.3, 320.55], w: [2.9, 2.9], y: [154.87, 158.56], n: 22, side: 'cheek' },
];
/** From the landing to Mosswood Lane, whose sleeper steps go on from there. */
export const MOSSWOOD: Piece = { a: [752.9, 320.55], b: [753.1, 316.9], w: [2.6, 2.1], y: [147.25, 149.22], n: 12, side: 'cheek' };
const ALL = [...PIECES, MOSSWOOD];
/** The landing at the foot of both; it reaches a little under their lowest steps. */
export const LANDING: UV[] = [[749.75, 329.8], [748.88, 326.3], [748.6, 321.6], [751.6, 320.3], [754.3, 320.2], [754.8, 321], [753.8, 325.1], [754.6, 329.6]];
export const WALL = 0.34;
/** How high the kerbs of the lane and the walls of the stairs may stand to hold the ground beside them. */
const KERB = 0.5, RAIL = 0.8;
export const BANK = 1.05;
const CONC = 0x9a9184, STEP = 0x8f877b, COPE = 0x85796a, BRICK = 0x865647, GUTTER = 0x7d766c, WOOD = 0x54463c;

const unit = (p: Piece): UV => { const l = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]); return [(p.b[0] - p.a[0]) / l, (p.b[1] - p.a[1]) / l]; };
/** Corner of a piece: foot (0) or head (1), side -1 = left (north, going up) or 1 = right, `out` metres outside its edge. */
export function corner(p: Piece, end: 0 | 1, side: -1 | 1, out = 0): UV {
  const [dx, dz] = unit(p), q = end ? p.b : p.a, w = (p.w[end] / 2 + out) * side;
  return P(q[0] - dz * w, q[1] + dx * w);
}

/** Every surface one walks on: outline in plan and the height over it. `pieces` are slopes through the middle of the risers. */
export function floors(): { ring: UV[]; at: (u: number, v: number) => number; brick: boolean; flight: boolean; /** How far the survey may stand above it inside the walls, */ bank: number; /** and nearly not at all at this open end. */ open?: UV }[] {
  const out: ReturnType<typeof floors> = [];
  const slope = (p: Piece) => {
    const [dx, dz] = unit(p), [au, av] = P(...p.a), l = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
    out.push({ ring: [corner(p, 0, -1), corner(p, 0, 1), corner(p, 1, 1), corner(p, 1, -1)], brick: p.n === 0, flight: p.n > 0, bank: p.side === 'kerb' ? KERB : p.side === 'rail' ? RAIL : BANK,
      at: (u, v) => H(p.y[0]) + (H(p.y[1]) - H(p.y[0])) * Math.max(0, Math.min(1, ((u - au) * dx + (v - av) * dz) / l)) });
  };
  ALL.forEach(slope);
  out[out.length - 1].open = P(...MOSSWOOD.b);
  for (const i of [3, 4, 5]) { // between two flights
    const [p, q] = [PIECES[i], PIECES[i + 1]], [dx, dz] = unit(p), [au, av] = P(...p.b), l = Math.hypot(q.a[0] - p.b[0], q.a[1] - p.b[1]);
    const under = (c: UV): UV => [c[0] + unit(q)[0] * 0.2, c[1] + unit(q)[1] * 0.2]; // a little under the lowest step
    out.push({ ring: [corner(p, 1, -1), corner(p, 1, 1), under(corner(q, 0, 1)), under(corner(q, 0, -1))], brick: i > 3, flight: false, bank: RAIL,
      at: (u, v) => H(p.y[1]) + (H(q.y[0]) - H(p.y[1])) * Math.max(0, Math.min(1, ((u - au) * dx + (v - av) * dz) / l)) });
  }
  out.push({ ring: LANDING.map((q) => P(...q)), at: () => H(147.2), brick: true, flight: false, bank: BANK });
  return out;
}

type Ground = (u: number, v: number) => number;
interface Side { p: UV; q: UV; hp: number; hq: number; kind: 'cheek' | 'rail' }
/** The walls along the stairs: solid cheeks with a coping along the flights, balustrades at the landings and beside the second half of the stair. */
export function sides(): Side[] {
  const out: Side[] = [], o = WALL / 2;
  for (const s of [-1, 1] as const) {
    PIECES.forEach((p, i) => {
      if (p.side !== 'kerb') out.push({ p: corner(p, 0, s, o), q: corner(p, 1, s, o), hp: H(p.y[0]), hq: H(p.y[1]), kind: p.side });
      if (i >= 3 && i < PIECES.length - 1) out.push({ p: corner(p, 1, s, o), q: corner(PIECES[i + 1], 0, s, o), hp: H(p.y[1]), hq: H(PIECES[i + 1].y[0]), kind: 'rail' });
    });
  }
  for (const s of [-1, 1] as const) out.push({ p: corner(MOSSWOOD, 0, s, o), q: corner(MOSSWOOD, 1, s, o), hp: H(MOSSWOOD.y[0]), hq: H(MOSSWOOD.y[1]), kind: 'cheek' });
  const low = H(147.2), w = (x: number, z: number, X: number, Z: number, h: number, kind: Side['kind']) => out.push({ p: P(x, z), q: P(X, Z), hp: h, hq: h, kind });
  // round the landing: the wall with the niche across the head of the lower flight, the low one beside the steps to Mosswood Lane
  w(748.5, 321.45, 751.3, 320.25, low, 'cheek'); w(753.3, 325.5, 754.7, 329.8, low, 'cheek'); w(754.7, 329.8, 749.4, 330.1, low, 'cheek'); w(748.3, 326.3, 748.4, 321.5, low, 'cheek');
  return out;
}
/** Pillars with caps at the ends of the walls: [x, z, height of the ground one stands on, metres above it]. The tall one carries the plaque. */
export const PIERS: [UV, number, number][] = [
  ...([-1, 1] as const).flatMap((s): [UV, number, number][] => [
    [corner(PIECES[2], 0, s, 0.2), H(143.66), 1.05], [corner(PIECES[2], 1, s, 0.2), H(147.14), 1.25], [corner(PIECES[3], 0, s, 0.2), H(147.25), s < 0 ? 2.5 : 1.15],
    [corner(PIECES[3], 1, s, 0.2), H(149.62), 1.25], [corner(PIECES[4], 1, s, 0.2), H(152.26), 1.2], [corner(PIECES[5], 0, s, 0.2), H(152.46), 1.2], [corner(PIECES[5], 1, s, 0.2), H(154.72), 1.2],
    [corner(PIECES[6], 0, s, 0.2), H(154.87), 1.2], [corner(PIECES[6], 1, s, 0.2), H(158.56), 1.2],
  ]),
  [corner(MOSSWOOD, 0, -1, 0.2), H(147.2), 1.15], [corner(MOSSWOOD, 1, -1, 0.2), H(MOSSWOOD.y[1]), 0.95], [corner(MOSSWOOD, 1, 1, 0.2), H(MOSSWOOD.y[1]), 0.95],
];
/** Fence of dark upright boards along the garden to the north. */
const FENCE: UV[] = [[757.6, 320.7], [764.6, 321.6], [768.2, 321.0], [772.4, 320.1], [777.6, 318.8]];

/** Height of a wall's top over the line of the stair: as built, or as the bank behind it needs. */
const rise = (kind: Side['kind']) => (kind === 'cheek' ? 0.58 : 0.2);
function tops(w: Side, g: Ground): { pts: UV[]; bottom: number[]; top: number[] } {
  const l = Math.hypot(w.q[0] - w.p[0], w.q[1] - w.p[1]), n = Math.max(1, Math.round(l / 1.6)), nu = (-(w.q[1] - w.p[1]) / l) * 0.35, nv = ((w.q[0] - w.p[0]) / l) * 0.35;
  const pts = Array.from({ length: n + 1 }, (_, i): UV => [w.p[0] + ((w.q[0] - w.p[0]) * i) / n, w.p[1] + ((w.q[1] - w.p[1]) * i) / n]);
  const line = pts.map((_, i) => w.hp + ((w.hq - w.hp) * i) / n), bank = Math.max(...pts.map(([u, v], i) => Math.max(g(u + nu, v + nv), g(u - nu, v - nv)) - line[i]));
  const h = Math.min(w.kind === 'cheek' ? BANK : RAIL + 0.05, Math.max(rise(w.kind), bank + 0.05)); // a straight coping over the whole length
  return { pts, bottom: pts.map((p, i) => Math.min(line[i], g(...p)) - 0.6), top: line.map((y) => y + h) };
}

/** Surface over a convex or bent outline, in cells. */
export function sheet(k: HallKit, m: 'paving' | 'stone' | 'tile', ring: UV[], h: Ground, cell: number, color: number): void {
  const U = ring.map((p) => p[0]);
  for (let u = Math.floor(Math.min(...U) / cell) * cell; u < Math.max(...U); u += cell) {
    const strip = clip(clip(ring, [1, 0, -u]), [-1, 0, u + cell]);
    if (strip.length < 3) continue;
    for (let v = Math.floor(Math.min(...strip.map((p) => p[1])) / cell) * cell; v < Math.max(...strip.map((p) => p[1])); v += cell) {
      const q = clip(clip(strip, [0, 1, -v]), [0, -1, v + cell]).map(([a, b]): V3 => [a, h(a, b), b]);
      for (let i = 1; i + 1 < q.length; i++) k.upPoly(m, [q[0], q[i], q[i + 1]], color);
    }
  }
}

function baluster(k: HallKit, u: number, v: number, y: number, h: number): void {
  k.column('stone', u, v, y, y + h * 0.36, 0.05, 0.115, CONC, 5); k.column('stone', u, v, y + h * 0.36, y + h, 0.115, 0.05, CONC, 5);
}

export function lane(k: HallKit, g: Ground): void {
  const near = k.detail === 0;
  if (k.detail < 2) for (const p of ALL) if (p.n) flight(k, [corner(p, 0, -1), corner(p, 0, 1)], [corner(p, 1, -1), corner(p, 1, 1)], H(p.y[0]), H(p.y[1]), p.n, STEP);
  for (const f of floors()) if (!f.flight || k.detail === 2) sheet(k, 'paving', f.ring, f.at, k.detail === 2 ? 4 : 2, f.brick ? BRICK : STEP);
  // gutters of concrete along the brick of the lane, and its low kerbs
  const l = PIECES[1];
  for (const s of [-1, 1] as const) {
    const a = corner(l, 0, s), b = corner(l, 1, s), c = corner(l, 1, s, -0.38), d = corner(l, 0, s, -0.38), y0 = H(l.y[0]) + 0.012, y1 = H(l.y[1]) + 0.012;
    k.upPoly('stone', [[a[0], y0, a[1]], [b[0], y1, b[1]], [c[0], y1, c[1]], [d[0], y0, d[1]]], GUTTER);
    for (const p of PIECES.slice(0, 2)) {
      const [c0, c1, i0] = [corner(p, 0, s, 0.1), corner(p, 1, s, 0.1), corner(p, 0, s, -0.35)], n = k.detail === 2 ? 1 : 8, d: UV = [i0[0] - c0[0], i0[1] - c0[1]];
      const q = Array.from({ length: n + 1 }, (_, i): UV => [c0[0] + ((c1[0] - c0[0]) * i) / n, c0[1] + ((c1[1] - c0[1]) * i) / n]), y = q.map((_, i) => H(p.y[0]) + ((H(p.y[1]) - H(p.y[0])) * i) / n);
      // as high as it must be to hold the bank beside it
      const top = q.map(([u, v], i) => y[i] + Math.max(0.12, Math.min(KERB + 0.04, Math.max(g(u, v), g(u + d[0], v + d[1]), g(u - d[0], v - d[1])) - y[i] + 0.06)));
      parapet(k, q, q.map((e, i) => Math.min(y[i], g(...e)) - 0.4), top, 0.2, CONC);
    }
  }
  for (const w of sides()) {
    const t = tops(w, g);
    parapet(k, t.pts, t.bottom, t.top, WALL, CONC, w.kind === 'cheek' ? COPE : undefined);
    if (w.kind === 'cheek') continue;
    const rail = t.top.map((y) => y + 0.66);
    if (k.detail === 2) continue;
    parapet(k, t.pts, rail, rail.map((y) => y + 0.14), WALL + 0.06, COPE);
    if (!near) { parapet(k, t.pts, t.top, rail, 0.08, tint(CONC, 0.7)); continue; }
    const L = Math.hypot(w.q[0] - w.p[0], w.q[1] - w.p[1]), n = Math.max(1, Math.round((L - 0.7) / 0.34));
    if (L < 0.9) continue;
    for (let i = 0; i <= n; i++) {
      const f = (0.35 + ((L - 0.7) * i) / n) / L, m = t.top.length - 1;
      baluster(k, w.p[0] + (w.q[0] - w.p[0]) * f, w.p[1] + (w.q[1] - w.p[1]) * f, t.top[0] + (t.top[m] - t.top[0]) * f, 0.66);
    }
  }
  for (const [[u, v], y, h] of PIERS) {
    const r = h > 2 ? 0.36 : 0.31, b = Math.min(y, g(u, v)) - 0.6;
    k.sub(u, v, -14, () => {
      k.box('stone', -r - 0.05, r + 0.05, b, y + 0.24, -r - 0.05, r + 0.05, CONC, 'b');
      k.box('stone', -r, r, y + 0.24, y + h - 0.16, -r, r, CONC, 'tb');
      if (k.detail < 2) k.box('stone', -r - 0.06, r + 0.06, y + h - 0.2, y + h - 0.12, -r - 0.06, r + 0.06, COPE, '');
      k.box('stone', -r - 0.12, r + 0.12, y + h - 0.12, y + h, -r - 0.12, r + 0.12, COPE, '');
    });
  }
  // the plaque of the historic district, without its words, on the side of the landing
  const [pl] = PIERS.find((q) => q[2] > 2)!;
  if (k.detail < 2) k.sub(pl[0], pl[1], -14, () => k.box('metal', -0.4, -0.36, H(148.35), H(149.0), -0.2, 0.2, 0x2f5d4c, ''));
  for (let i = 0; i + 1 < FENCE.length; i++) {
    const [a, b] = [P(...FENCE[i]), P(...FENCE[i + 1])], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = near ? Math.round(L / 0.15) : k.detail === 1 ? Math.round(L / 1.2) : 1;
    for (let j = 0; j < n; j++) {
      const m = (t: number): UV => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], p = m((j + (near ? 0.04 : 0)) / n), q = m((j + (near ? 0.96 : 1)) / n), e = near ? (((j * 7919 + i * 31) % 13) - 6) * 0.004 : 0;
      parapet(k, [p, q], [g(...p) - 0.2, g(...q) - 0.2], [g(...p) + 1.75 + e, g(...q) + 1.75 + e], 0.03, tint(WOOD, 0.9 + (((j * 37 + i) % 11) / 11) * 0.22));
    }
  }
}

export function solids(s: Solids, walk: HallKit, g: Ground): void {
  for (const f of floors()) sheet(walk, 'tile', f.ring, f.at, 4, 0xffffff);
  for (const w of sides()) { const t = tops(w, g); parapet(walk, t.pts, t.bottom, t.top.map((y) => y + (w.kind === 'rail' ? 0.8 : 0)), WALL, 0, undefined, s); }
  for (const [[u, v], y, h] of PIERS) s.post(u, v, 0.36, Math.min(y, g(u, v)) - 0.6, y + h);
  for (let i = 0; i + 1 < FENCE.length; i++) { const q = [P(...FENCE[i]), P(...FENCE[i + 1])]; parapet(walk, q, q.map((p) => g(...p) - 0.2), q.map((p) => g(...p) + 1.75), 0.06, 0, undefined, s); }
}
