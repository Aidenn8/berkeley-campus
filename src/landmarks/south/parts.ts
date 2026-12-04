/**
 * Parts that recur around Sproul: plain capital letters, railings, stair flights, umbrellas, planters, tables, bins,
 * benches, flagpoles and the campus' black lantern posts.
 */
import * as THREE from 'three';
import { Wall, type Model, type P3, type Solids, type Tint, type UV } from './model';

// ---- letters -----------------------------------------------------------------------------------------------------
// Strokes on a 4 wide x 6 high grid.
const G: Record<string, number[][]> = {
  A: [[0, 0, 2, 6, 4, 0], [0.8, 2.2, 3.2, 2.2]], B: [[0, 0, 0, 6, 3, 6, 3.8, 5.2, 3.8, 4, 3, 3.2, 0, 3.2], [3, 3.2, 4, 2.4, 4, 0.8, 3, 0, 0, 0]],
  C: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 3, 0, 4, 1]], D: [[0, 0, 0, 6, 2.6, 6, 4, 4.6, 4, 1.4, 2.6, 0, 0, 0]],
  E: [[4, 0, 0, 0, 0, 6, 4, 6], [0, 3.2, 3, 3.2]], F: [[0, 0, 0, 6, 4, 6], [0, 3.1, 3, 3.1]],
  G: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2.8, 2.4, 2.8]], H: [[0, 0, 0, 6], [4, 0, 4, 6], [0, 3.1, 4, 3.1]],
  I: [[2, 0, 2, 6]], J: [[3.6, 6, 3.6, 1, 2.6, 0, 1, 0, 0.2, 1]], K: [[0, 0, 0, 6], [4, 6, 0, 2.4], [1.4, 3.7, 4, 0]],
  L: [[0, 6, 0, 0, 3.8, 0]], M: [[0, 0, 0, 6, 2, 2.4, 4, 6, 4, 0]], N: [[0, 0, 0, 6, 4, 0, 4, 6]],
  O: [[1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5, 4, 1, 3, 0, 1, 0]], P: [[0, 0, 0, 6, 3, 6, 4, 5.2, 4, 3.6, 3, 2.8, 0, 2.8]],
  Q: [[1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5, 4, 1, 3, 0, 1, 0], [2.6, 1.6, 4.2, -0.3]], R: [[0, 0, 0, 6, 3, 6, 4, 5.2, 4, 3.8, 3, 3, 0, 3], [2, 3, 4, 0]],
  S: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 4, 1, 3.2, 3, 2.8, 4, 2, 4, 1, 3, 0, 1, 0, 0, 1]], T: [[0, 6, 4, 6], [2, 6, 2, 0]],
  U: [[0, 6, 0, 1, 1, 0, 3, 0, 4, 1, 4, 6]], V: [[0, 6, 2, 0, 4, 6]], W: [[0, 6, 1, 0, 2, 4, 3, 0, 4, 6]],
  X: [[0, 0, 4, 6], [0, 6, 4, 0]], Y: [[0, 6, 2, 3, 4, 6], [2, 3, 2, 0]], Z: [[0, 6, 4, 6, 0, 0, 4, 0]],
  '.': [[0, 0, 0.5, 0]], ',': [[0.4, 0.4, 0, -0.8]], '-': [[0.6, 3, 3.4, 3]], '&': [[4, 0, 0.8, 4.6, 1.2, 6, 2.4, 6, 2.6, 4.8, 0.2, 1.8, 0.4, 0.4, 1.6, 0, 4, 2.6]],
  '0': [[1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5, 4, 1, 3, 0, 1, 0]], '1': [[0.8, 4.8, 2, 6, 2, 0]], '2': [[0, 5, 1, 6, 3, 6, 4, 5, 4, 4, 0, 0, 4, 0]],
  '4': [[3, 0, 3, 6, 0, 1.8, 4, 1.8]], '5': [[4, 6, 0.4, 6, 0, 3.4, 3, 3.6, 4, 2.6, 4, 1, 3, 0, 1, 0, 0, 1]], '6': [[3.8, 5.4, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2.6, 3, 3.5, 0.2, 3.2]],
  '8': [[1, 3.2, 0.2, 4.2, 0.2, 5.2, 1, 6, 3, 6, 3.8, 5.2, 3.8, 4.2, 3, 3.2, 1, 3.2, 0, 2.2, 0, 0.9, 1, 0, 3, 0, 4, 0.9, 4, 2.2, 3, 3.2]],
};
// The few small letters a name on a wall needs.
Object.assign(G, {
  a: [[0.4, 3.8, 1, 4.4, 3, 4.4, 3.8, 3.6, 3.8, 0], [3.8, 2.6, 1, 2.6, 0, 1.8, 0, 0.8, 0.8, 0, 2.8, 0, 3.8, 1]], e: [[0, 2.3, 4, 2.3, 4, 3.4, 3, 4.4, 1, 4.4, 0, 3.4, 0, 1, 1, 0, 3, 0, 3.9, 0.8]],
  h: [[0, 0, 0, 6], [0, 3.4, 1, 4.4, 3, 4.4, 4, 3.4, 4, 0]], l: [[2, 0, 2, 6]], o: [[1, 0, 0, 1, 0, 3.4, 1, 4.4, 3, 4.4, 4, 3.4, 4, 1, 3, 0, 1, 0]],
  s: [[3.8, 3.6, 3, 4.4, 1, 4.4, 0.2, 3.6, 0.6, 2.7, 3.4, 1.8, 3.9, 1, 3, 0, 1, 0, 0.1, 0.8]], u: [[0, 4.4, 0, 1, 1, 0, 3, 0, 4, 1], [4, 4.4, 4, 0]], y: [[0, 4.4, 2, 0], [4, 4.4, 1.4, -1.7, 0.4, -1.7]],
  b: [[0, 6, 0, 0], [0, 3.4, 1, 4.4, 3, 4.4, 4, 3.4, 4, 1, 3, 0, 1, 0, 0, 1]], i: [[2, 4.4, 2, 0], [2, 6, 2, 5.4]], k: [[0, 6, 0, 0], [3.6, 4.4, 0, 1.6], [1.4, 2.6, 3.8, 0]], n: [[0, 4.4, 0, 0], [0, 3.4, 1, 4.4, 3, 4.4, 4, 3.4, 4, 0]],
  p: [[0, 4.4, 0, -1.7], [0, 3.4, 1, 4.4, 3, 4.4, 4, 3.4, 4, 1, 3, 0, 1, 0, 0, 1]], r: [[0.6, 4.4, 0.6, 0], [0.6, 3.2, 1.6, 4.4, 3.2, 4.4]], t: [[1.6, 6, 1.6, 1, 2.4, 0, 3.4, 0], [0.4, 4.4, 3.2, 4.4]],
  '3': [[0, 5, 1, 6, 3, 6, 4, 5, 4, 4, 3, 3.2, 1.6, 3.2], [3, 3.2, 4, 2.4, 4, 1, 3, 0, 1, 0, 0, 1]],
});
/** Letter strokes (polylines on a 4 x 6 grid) for lettering that does not lie on a Wall. */
export const GLYPHS: Readonly<Record<string, number[][]>> = G;

/** Width of a text at cap height h. */
export const textWidth = (s: string, h: number, track = 1.45): number => { let w = 0; for (const c of s) w += c === ' ' ? 2.6 : c === 'I' || c === 'l' || c === '1' || c === '.' ? 1.4 + track : 4 + track; return ((w - track) * h) / 6; };

/** Flat capitals on a wall face, centred at sc (or from sc rightwards with align 'l'), o out from the face. */
export function text(m: Model, key: string, w: Wall, s: string, sc: number, y: number, h: number, o: number, tint: Tint, opt: { align?: 'c' | 'l'; weight?: number; track?: number } = {}): void {
  const e = h / 6, track = opt.track ?? 1.45, hw = (opt.weight ?? 0.85) / 2;
  let x = sc / e - (opt.align === 'l' ? 0 : textWidth(s, h, track) / e / 2);
  for (const ch of s) {
    if (ch === ' ') { x += 2.6; continue; }
    const narrow = ch === 'I' || ch === 'l' || ch === '1' || ch === '.';
    for (const st of G[ch] ?? []) for (let i = 0; i + 3 < st.length; i += 2) {
      const [x0, y0, x1, y1] = [st[i], st[i + 1], st[i + 2], st[i + 3]], dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy);
      const ex = (dx / l) * hw * 0.9, ey = (dy / l) * hw * 0.9, px = (-dy / l) * hw, py = (dx / l) * hw, off = x - (narrow ? 1.3 : 0);
      const P = (a: number, b: number) => w.P((a + off) * e, y + b * e, o);
      m.quad(key, P(x0 - ex - px, y0 - ey - py), P(x1 + ex - px, y1 + ey - py), P(x1 + ex + px, y1 + ey + py), P(x0 - ex + px, y0 - ey + py), tint);
    }
    x += narrow ? 1.4 + track : 4 + track;
  }
}

// ---- railings ------------------------------------------------------------------------------------------------------

/** Railing along a path of [u, y, v] points (y = the floor): top rail, bottom rail (none when rails is 0), posts and thin vertical bars. */
export function railing(m: Model, key: string, path: P3[], tint: Tint, o: { h?: number; gap?: number; bars?: boolean; post?: number; rails?: number; top?: number } = {}): void {
  const h = o.h ?? 1.07, gap = o.gap ?? 0.13, post = o.post ?? 1.6, up = (p: P3, y: number): P3 => [p[0], p[1] + y, p[2]];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (l < 0.02) continue;
    const at = (t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    m.beam(key, up(a, h), up(b, h), o.top ?? 0.06, 0.045, tint);
    const rails = o.rails ?? 0;
    if (rails) for (let r = 1; r <= rails; r++) m.beam(key, up(a, (h * r) / (rails + 1)), up(b, (h * r) / (rails + 1)), 0.025, 0.025, tint);
    else if (o.rails === undefined) m.beam(key, up(a, 0.1), up(b, 0.1), 0.035, 0.035, tint);
    const np = Math.max(1, Math.round(l / post));
    for (let k = 0; k <= np; k++) { if (k === 0 && i > 0) continue; const p = at(k / np); m.beam(key, p, up(p, h), 0.05, 0.05, tint); }
    if (o.bars === false || rails) continue;
    const n = Math.max(1, Math.round(l / gap)), du = ((b[0] - a[0]) / l) * 0.009, dv = ((b[2] - a[2]) / l) * 0.009;
    for (let k = 1; k < n; k++) {
      const p = at(k / n), y0 = p[1] + 0.1, y1 = p[1] + h;
      m.sheet(key, [p[0] - du, y0, p[2] - dv], [p[0] + du, y0, p[2] + dv], [p[0] + du, y1, p[2] + dv], [p[0] - du, y1, p[2] - dv], tint);
    }
  }
}

/** Tubular handrail: a rail at 0.9 m on posts, level or sloping with the path. */
export function handrail(m: Model, key: string, path: P3[], tint: Tint, o: { post?: number; mid?: boolean } = {}): void {
  railing(m, key, path, tint, { h: 0.92, bars: false, rails: o.mid === false ? 0 : 1, post: o.post ?? 1.8, top: 0.045 });
}

// ---- stairs --------------------------------------------------------------------------------------------------------

export type Dir = '+u' | '-u' | '+v' | '-v';

/** Straight flight over a plan rectangle, climbing toward dir from ya to yb in n risers; solid down to base. */
export function flight(m: Model, sol: Solids, key: string, r: { u0: number; u1: number; v0: number; v1: number }, dir: Dir, ya: number, yb: number, n: number, base: number, tint: Tint, nose: Tint, open = false): void {
  const along = dir[1] === 'u', L = along ? r.u1 - r.u0 : r.v1 - r.v0, sign = dir[0] === '+' ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const y1 = ya + ((yb - ya) * (i + 1)) / n, a = (L * i) / n, b = (L * (i + 1)) / n, y0 = open ? y1 - 0.2 : base;
    const lo = (t: number) => (sign > 0 ? t : L - t);
    const [p, q] = [lo(a), lo(b)].sort((x, y) => x - y);
    const [u0, u1, v0, v1] = along ? [r.u0 + p, r.u0 + q, r.v0, r.v1] : [r.u0, r.u1, r.v0 + p, r.v0 + q];
    const back = { '+u': 'e', '-u': 'w', '+v': 's', '-v': 'n' }[dir];
    m.block(key, u0, y0, v0, u1, y1, v1, tint, open ? '' : `b${back}`);
    // nosing: a slightly different strip at the front edge
    const w = 0.07, f = along ? (sign > 0 ? [u0, u0 + w, v0, v1] : [u1 - w, u1, v0, v1]) : (sign > 0 ? [u0, u1, v0, v0 + w] : [u0, u1, v1 - w, v1]);
    m.quad(key, [f[0], y1 + 0.004, f[3]], [f[1], y1 + 0.004, f[3]], [f[1], y1 + 0.004, f[2]], [f[0], y1 + 0.004, f[2]], nose);
    sol.box(u0, u1, y0, y1, v0, v1);
  }
}

// ---- furniture -------------------------------------------------------------------------------------------------------

/** Square cafe umbrella on a pole. */
export function umbrella(m: Model, sol: Solids | null, u: number, v: number, y: number, r: number, tint: Tint, pole: Tint = 0x9a9d9f, h = 2.55, sides = 4): void {
  m.post('metal', u, v, y, y + h + 0.1, 0.028, 5, pole);
  const a0 = sides === 4 ? Math.PI / 4 : 0, R = sides === 4 ? r * Math.SQRT2 : r;
  for (let i = 0; i < sides; i++) {
    const a = a0 + (i / sides) * Math.PI * 2, b = a0 + ((i + 1) / sides) * Math.PI * 2;
    const p: P3 = [u + Math.cos(a) * R, y + h - 0.45, v + Math.sin(a) * R], q: P3 = [u + Math.cos(b) * R, y + h - 0.45, v + Math.sin(b) * R], t: P3 = [u, y + h, v];
    m.tri('paint', t, q, p, tint); m.tri('paint', t, p, q, tint);
    const pd: P3 = [p[0], p[1] - 0.16, p[2]], qd: P3 = [q[0], q[1] - 0.16, q[2]];
    m.sheet('paint', pd, qd, q, p, tint);
  }
  sol?.round(u, v, 0.06, y, y + 2.2);
}

/** Round cafe table with chairs drawn as seats and backs. */
export function cafeTable(m: Model, sol: Solids, u: number, v: number, y: number, n: number, tint: Tint, seat: Tint, turn = 0): void {
  m.post('metal', u, v, y, y + 0.72, 0.04, 5, 0x55585a);
  m.post('paint', u, v, y + 0.72, y + 0.75, 0.45, 10, tint);
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * Math.PI * 2, cu = u + Math.cos(a) * 0.8, cv = v + Math.sin(a) * 0.8, bu = u + Math.cos(a) * 1.02, bv = v + Math.sin(a) * 1.02, du = -Math.sin(a) * 0.21, dv = Math.cos(a) * 0.21;
    const ru = Math.cos(a) * 0.21, rv = Math.sin(a) * 0.21;
    m.sheet('paint', [cu - du - ru, y + 0.45, cv - dv - rv], [cu + du - ru, y + 0.45, cv + dv - rv], [cu + du + ru, y + 0.45, cv + dv + rv], [cu - du + ru, y + 0.45, cv - dv + rv], seat);
    m.sheet('paint', [bu - du, y + 0.45, bv - dv], [bu + du, y + 0.45, bv + dv], [bu + du, y + 0.85, bv + dv], [bu - du, y + 0.85, bv - dv], seat);
    for (const s of [-1, 1]) for (const t of [-1, 1]) m.beam('metal', [cu + du * 0.9 * s + ru * 0.9 * t, y, cv + dv * 0.9 * s + rv * 0.9 * t], [cu + du * 0.9 * s + ru * 0.9 * t, y + 0.45, cv + dv * 0.9 * s + rv * 0.9 * t], 0.02, 0.02, 0x6b6e70);
  }
  sol.round(u, v, 0.45, y, y + 0.75);
}

/** Picnic table with two benches, long side along v (or u). */
export function picnic(m: Model, sol: Solids, u: number, v: number, y: number, len: number, alongV: boolean, wood: Tint, leg: Tint = 0x4a4d50): void {
  const b = (a0: number, a1: number, c0: number, c1: number, y0: number, y1: number, t: Tint, k = 'paint') => (alongV ? m.block(k, u + c0, y0, v + a0, u + c1, y1, v + a1, t, '') : m.block(k, u + a0, y0, v + c0, u + a1, y1, v + c1, t, ''));
  b(-len / 2, len / 2, -0.38, 0.38, y + 0.71, y + 0.77, wood);
  for (const s of [-1, 1]) {
    b(-len / 2, len / 2, s * 0.78 - 0.16, s * 0.78 + 0.16, y + 0.42, y + 0.47, wood);
    b(s * (len / 2 - 0.35) - 0.04, s * (len / 2 - 0.35) + 0.04, -0.75, 0.75, y + 0.34, y + 0.4, leg, 'metal');
    b(s * (len / 2 - 0.35) - 0.04, s * (len / 2 - 0.35) + 0.04, -0.3, 0.3, y, y + 0.71, leg, 'metal');
  }
  if (alongV) sol.box(u - 0.4, u + 0.4, y, y + 0.77, v - len / 2, v + len / 2); else sol.box(u - len / 2, u + len / 2, y, y + 0.77, v - 0.4, v + 0.4);
}

/** Wood-slat bench with a back, facing +u/-u/+v/-v. */
export function slatBench(m: Model, sol: Solids, u: number, v: number, y: number, len: number, face: Dir, wood: Tint, leg: Tint, back = true): void {
  const s = face[0] === '+' ? 1 : -1, alongV = face[1] === 'u';
  const b = (a0: number, a1: number, c0: number, c1: number, y0: number, y1: number, t: Tint, k = 'paint') => { const [p, q] = [c0 * s, c1 * s].sort((x, z) => x - z); if (alongV) m.block(k, u + p, y0, v + a0, u + q, y1, v + a1, t, ''); else m.block(k, u + a0, y0, v + p, u + a1, y1, v + q, t, ''); };
  for (let i = 0; i < 4; i++) b(-len / 2, len / 2, -0.2 + i * 0.12, -0.11 + i * 0.12, y + 0.42, y + 0.46, wood);
  if (back) for (let i = 0; i < 3; i++) b(-len / 2, len / 2, -0.27 - i * 0.025, -0.24 - i * 0.025, y + 0.54 + i * 0.12, y + 0.63 + i * 0.12, wood);
  for (const e of [-1, 0, 1]) b(e * (len / 2 - 0.25) - 0.03, e * (len / 2 - 0.25) + 0.03, -0.24, 0.22, y, y + 0.42, leg, 'metal');
  if (alongV) sol.box(u - 0.25, u + 0.25, y, y + 0.46, v - len / 2, v + len / 2); else sol.box(u - len / 2, u + len / 2, y, y + 0.46, v - 0.25, v + 0.25);
}

/** The campus' black two- or three-bay recycling station. */
export function bins(m: Model, sol: Solids, u: number, v: number, y: number, n: number, face: Dir): void {
  const alongV = face[1] === 'u', s = face[0] === '+' ? 1 : -1, w = 0.66 * n;
  // single cabinets with a gap between them and a paler lid, so that the row does not read as one black box from behind
  for (let i = 0; i < n; i++) {
    const c = -w / 2 + 0.66 * (i + 0.5);
    if (alongV) { m.block('metal', u - 0.34, y, v + c - 0.315, u + 0.34, y + 1.22, v + c + 0.315, 0x2b3034); m.block('metal', u - 0.36, y + 1.22, v + c - 0.325, u + 0.36, y + 1.3, v + c + 0.325, 0x4a5156); }
    else { m.block('metal', u + c - 0.315, y, v - 0.34, u + c + 0.315, y + 1.22, v + 0.34, 0x2b3034); m.block('metal', u + c - 0.325, y + 1.22, v - 0.36, u + c + 0.325, y + 1.3, v + 0.36, 0x4a5156); }
  }
  for (let i = 0; i < n; i++) {
    const c = -w / 2 + 0.66 * (i + 0.5), col = [0x2f5d9a, 0x3f7a46, 0x8a8d8f][i % 3];
    if (alongV) { m.block('paint', u + s * 0.34, y + 0.35, v + c - 0.25, u + s * 0.35, y + 0.85, v + c + 0.25, 0xdfe3e2); m.block('metal', u + s * 0.34, y + 0.95, v + c - 0.22, u + s * 0.352, y + 1.15, v + c + 0.22, col); } else { m.block('paint', u + c - 0.25, y + 0.35, v + s * 0.34, u + c + 0.25, y + 0.85, v + s * 0.35, 0xdfe3e2); m.block('metal', u + c - 0.22, y + 0.95, v + s * 0.34, u + c + 0.22, y + 1.15, v + s * 0.352, col); }
  }
  if (alongV) sol.box(u - 0.34, u + 0.34, y, y + 1.3, v - w / 2, v + w / 2); else sol.box(u - w / 2, u + w / 2, y, y + 1.3, v - 0.34, v + 0.34);
}

/** Clump of long sword leaves (flax) or grasses. */
export function swords(m: Model, u: number, v: number, y: number, r: number, h: number, n: number, seed: number, tints: number[]): void {
  for (let i = 0; i < n; i++) {
    const f = (k: number) => { const x = Math.sin(seed * 12.9 + i * 78.233 + k * 37.7) * 43758.5; return x - Math.floor(x); };
    const a = f(1) * Math.PI * 2, d = Math.sqrt(f(2)) * r, bu = u + Math.cos(a) * d * 0.5, bv = v + Math.sin(a) * d * 0.5, hh = h * (0.65 + 0.45 * f(3)), lean = 0.12 + 0.55 * (d / r);
    const tu = bu + Math.cos(a) * hh * lean, tv = bv + Math.sin(a) * hh * lean, w = 0.035 + 0.03 * f(4), px = -Math.sin(a) * w, pz = Math.cos(a) * w;
    const mu = bu + Math.cos(a) * hh * lean * 0.35, mv = bv + Math.sin(a) * hh * lean * 0.35, c = tints[i % tints.length], my = y + hh * 0.62, ty = y + hh * (1 - lean * 0.45);
    m.sheet('leaf', [bu - px, y, bv - pz], [bu + px, y, bv + pz], [mu + px, my, mv + pz], [mu - px, my, mv - pz], c);
    m.tri('leaf', [mu - px, my, mv - pz], [mu + px, my, mv + pz], [tu, ty, tv], c); m.tri('leaf', [mu + px, my, mv + pz], [mu - px, my, mv - pz], [tu, ty, tv], c);
  }
}

/** Leafy bed or hedge: a block with a rough top. */
export function hedge(m: Model, u0: number, u1: number, v0: number, v1: number, y: number, h: number, seed: number, tint: number): void {
  const nu = Math.max(1, Math.round((u1 - u0) / 0.55)), nv = Math.max(1, Math.round((v1 - v0) / 0.55)), c = new THREE.Color(tint);
  const H = (i: number, j: number) => { const x = Math.sin(seed * 3.1 + i * 12.9898 + j * 78.233) * 43758.5; return x - Math.floor(x); };
  const P = (i: number, j: number): P3 => { const e = i === 0 || j === 0 || i === nu || j === nv; const a = H(i, j), b = H(i + 31, j + 7); return [u0 + ((u1 - u0) * i) / nu + (e ? 0 : (a - 0.5) * 0.2), y + h * (e ? 0.8 + 0.12 * a : 0.92 + 0.2 * b), v0 + ((v1 - v0) * j) / nv + (e ? 0 : (b - 0.5) * 0.2)]; };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const t = c.clone().multiplyScalar(0.82 + 0.36 * H(i + 5, j + 11));
    m.quad('leaf', P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j), t);
  }
  const side = (i: number, j: number, i2: number, j2: number) => { const a = P(i, j), b = P(i2, j2); m.quad('leaf', [a[0], y, a[2]], [b[0], y, b[2]], b, a, c.clone().multiplyScalar(0.7 + 0.25 * H(i + j, i2 + 3))); };
  for (let i = 0; i < nu; i++) { side(i, nv, i + 1, nv); side(i + 1, 0, i, 0); }
  for (let j = 0; j < nv; j++) { side(nu, j + 1, nu, j); side(0, j, 0, j + 1); }
}

/** Concrete planter box with soil; returns the soil height. */
export function planter(m: Model, sol: Solids, u0: number, u1: number, v0: number, v1: number, base: number, top: number, tint: Tint, wall = 0.18): number {
  m.block('paint', u0, base, v0, u1, top, v0 + wall, tint); m.block('paint', u0, base, v1 - wall, u1, top, v1, tint);
  m.block('paint', u0, base, v0 + wall, u0 + wall, top, v1 - wall, tint, 'bns'); m.block('paint', u1 - wall, base, v0 + wall, u1, top, v1 - wall, tint, 'bns');
  m.quad('leaf', [u0 + wall, top - 0.1, v1 - wall], [u1 - wall, top - 0.1, v1 - wall], [u1 - wall, top - 0.1, v0 + wall], [u0 + wall, top - 0.1, v0 + wall], 0x5a4632);
  sol.box(u0, u1, base, top, v0, v1);
  return top - 0.1;
}

/** Flagpole with a ball top and a plain flag hanging to one side. */
export function flagpole(m: Model, sol: Solids, u: number, v: number, y: number, h: number, flag: Tint | null, dir: UV = [1, 0], size = 1.4): void {
  m.post('metal', u, v, y, y + 0.25, 0.14, 8, 0x8f9294); m.post('metal', u, v, y + 0.25, y + h, 0.07, 7, 0xc9cccd, 0.035);
  m.post('metal', u, v, y + h, y + h + 0.14, 0.07, 7, 0xc9b36a);
  if (flag !== null) {
    const n = 5, top = y + h - 0.25, hh = size * 0.62;
    for (let i = 0; i < n; i++) {
      const P = (k: number, yy: number): P3 => { const t = k / n, s = size * t * 0.82, w = Math.sin(t * 7) * 0.09 * t; return [u + dir[0] * (0.05 + s) - dir[1] * w, yy - t * 0.42 * size, v + dir[1] * (0.05 + s) + dir[0] * w]; };
      m.sheet('paint', P(i, top - hh), P(i + 1, top - hh), P(i + 1, top), P(i, top), flag);
    }
  }
  sol.round(u, v, 0.12, y, y + h);
}

/** Black lantern post of the plaza: fluted base, slim shaft, four-sided glass lantern with a cap. Returns the lamp height. */
export function lantern(m: Model, sol: Solids, u: number, v: number, y: number, h = 3.5, tint: Tint = 0x16191b): number {
  m.post('metal', u, v, y, y + 0.1, 0.2, 8, tint); m.post('metal', u, v, y + 0.1, y + 0.75, 0.13, 8, tint, 0.09);
  m.post('metal', u, v, y + 0.75, y + h, 0.06, 7, tint, 0.045);
  m.post('metal', u, v, y + h, y + h + 0.1, 0.06, 8, tint, 0.15);
  const t = y + h + 0.1;
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a); m.beam('metal', [u + c * 0.15, t, v + s * 0.15], [u + c * 0.21, t + 0.5, v + s * 0.21], 0.022, 0.022, tint); }
  m.post('metal', u, v, t + 0.5, t + 0.55, 0.26, 8, tint); m.post('metal', u, v, t + 0.55, t + 0.72, 0.2, 8, tint, 0.05); m.post('metal', u, v, t + 0.72, t + 0.85, 0.03, 6, tint, 0.01);
  sol.round(u, v, 0.15, y, y + h + 0.8);
  return t + 0.24;
}

/** Precast concrete with staggered upright ribs, as on the 2015 buildings round Lower Sproul. */
export function relief(core: Model, fine: Model, w: Wall, s0: number, s1: number, y0: number, y1: number, o = 0, tint: Tint = 0xa69f8f, rib = 0.42, h = 0.92): void {
  w.rect(core, 'paint', s0, s1, y0, y1, o, tint);
  const c = Math.max(1, Math.round((s1 - s0) / rib)), d = (s1 - s0) / c, light = new THREE.Color(tint as number).multiplyScalar(1.08);
  for (let i = 0; i < c; i++) for (let y = y0 - ((i % 4) * h) / 4; y < y1; y += h) {
    const p = Math.max(y0, y), q = Math.min(y1, y + h * 0.82);
    if (q - p > 0.1) w.box(fine, 'paint', s0 + d * (i + 0.04), s0 + d * (i + 0.56), p, q, o, o + 0.08, light, 'flrt');
  }
}

/** Horizontal slats on a face, open sky between them at the top edge hidden by a frame. */
export function louvre(m: Model, w: Wall, s0: number, s1: number, y0: number, y1: number, o: number, tint: Tint, pitch = 0.26): void {
  const n = Math.max(1, Math.round((y1 - y0) / pitch));
  for (let i = 0; i < n; i++) { const y = y0 + ((y1 - y0) * (i + 0.2)) / n; w.box(m, 'paint', s0, s1, y, y + ((y1 - y0) / n) * 0.5, o, o + 0.09, tint, 'ftb'); }
}

/** Glass box standing out from a face: frames, bands of panel at the given heights, a coloured underside. */
export function oriel(core: Model, fine: Model, w: Wall, s0: number, s1: number, y0: number, y1: number, out: number, g: { glass?: string; panels: [number, number][]; frame: Tint; panel: Tint; soffit: Tint; cols?: number; top?: Tint }): void {
  const p = [w.uv(s0, -0.05), w.uv(s0, out), w.uv(s1, out), w.uv(s1, -0.05)];
  const sides = [new Wall(p[0], p[1]), new Wall(p[1], p[2]), new Wall(p[2], p[3])];
  sides.forEach((q, i) => {
    let y = y0;
    const cols = i === 1 ? g.cols ?? Math.max(1, Math.round(q.len / 1.3)) : Math.max(1, Math.round(q.len / 1.3));
    for (const [a, b] of [...g.panels, [y1, y1] as [number, number]]) {
      if (a - y > 0.05) q.glazing(core, fine, 0, q.len, y, a, { glass: g.glass, cols, tint: g.frame, bar: 0.08, out: 0.04 });
      if (b > a) { q.rect(core, 'metal', 0, q.len, a, b, 0.012, g.panel); for (let c = 1; c < cols; c++) q.box(fine, 'paint', (q.len * c) / cols - 0.025, (q.len * c) / cols + 0.025, a, b, 0.012, 0.03, g.frame, 'f'); }
      y = b;
    }
  });
  const f = (y: number, up: boolean, t: Tint) => { const c = p.map(([u, v]): P3 => [u, y, v]); if (up) core.quad('paint', c[0], c[1], c[2], c[3], t); else core.quad('paint', c[3], c[2], c[1], c[0], t); };
  f(y1, true, g.top ?? g.frame); f(y0, false, g.soffit);
}

/** Leafy shrub: a dark core with leaves standing out of it all round. */
export function shrub(m: Model, u: number, v: number, y: number, r: number, h: number, seed: number, tint: number): void {
  const c = new THREE.Color(tint), hash = (i: number) => { const x = Math.sin(seed * 91.7 + i * 47.3) * 43758.5453; return x - Math.floor(x); };
  const core = new THREE.SphereGeometry(1, 8, 5), cp = core.getAttribute('position');
  for (let i = 0; i < cp.count; i++) { const q = 0.86 + 0.1 * Math.sin(cp.getX(i) * 5 + seed) * Math.cos(cp.getZ(i) * 4 + seed); cp.setXYZ(i, cp.getX(i) * q, cp.getY(i) * q, cp.getZ(i) * q); }
  m.add('leaf', core, new THREE.Matrix4().compose(new THREE.Vector3(u, y + h * 0.46, v), new THREE.Quaternion(), new THREE.Vector3(r, h * 0.52, r)), c.clone().multiplyScalar(0.62));
  const n = Math.min(230, Math.round(80 + 95 * r * Math.max(0.8, h))), size = 0.082 + 0.03 * Math.min(1, r);
  for (let i = 0; i < n; i++) { // a diamond-shaped leaf facing out of the bush, tilted at random
    const t = Math.acos(1 - 1.75 * ((i + 0.5) / n)), a = i * 2.39996 + seed, q = 0.86 + 0.2 * hash(i), w = size * (0.75 + 0.6 * hash(i + 9));
    const d = new THREE.Vector3(Math.sin(t) * Math.cos(a) + (hash(i + 2) - 0.5) * 0.9, Math.cos(t) + 0.25 + (hash(i + 4) - 0.5) * 0.7, Math.sin(t) * Math.sin(a) + (hash(i + 6) - 0.5) * 0.9).normalize();
    const o = new THREE.Vector3(u + Math.sin(t) * Math.cos(a) * r * q, y + h * (0.46 + 0.54 * Math.cos(t) * q), v + Math.sin(t) * Math.sin(a) * r * q);
    const x = new THREE.Vector3(Math.cos(i), 0.3 * Math.sin(i * 3), Math.sin(i)).cross(d).normalize(), z = new THREE.Vector3().crossVectors(x, d);
    const P = (k: number, j: number): P3 => [o.x + x.x * k + z.x * j, o.y + x.y * k + z.y * j, o.z + x.z * k + z.z * j];
    m.quad('leaf', P(0, w * 1.3), P(w * 0.62, 0), P(0, -w * 1.3), P(-w * 0.62, 0), c.clone().multiplyScalar(0.72 + 0.5 * hash(i + 1) + 0.12 * Math.cos(t)));
  }
}

/** Raised or flush planting bed with a kerb: corners in order with the height of the kerb top at each. */
export function bed(m: Model, sol: Solids | null, pts: P3[], down: number, kerb: Tint, soil: Tint, w = 0.12): void {
  const area = pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[2] - q[0] * p[2]; }, 0);
  const c = area < 0 ? pts : [...pts].reverse(), cu = c.reduce((s, p) => s + p[0], 0) / c.length, cv = c.reduce((s, p) => s + p[2], 0) / c.length, cy = c.reduce((s, p) => s + p[1], 0) / c.length;
  const inner = c.map((p): P3 => { const d = Math.hypot(cu - p[0], cv - p[2]), k = Math.min(0.5, (w * 1.6) / d); return [p[0] + (cu - p[0]) * k, p[1], p[2] + (cv - p[2]) * k]; });
  c.forEach((p, i) => {
    const q = c[(i + 1) % c.length], a = inner[i], b = inner[(i + 1) % c.length];
    m.quad('paint', [p[0], p[1] - down, p[2]], [q[0], q[1] - down, q[2]], q, p, kerb);
    m.quad('paint', p, q, b, a, kerb);
    m.tri('paint', [a[0], a[1] - 0.04, a[2]], [b[0], b[1] - 0.04, b[2]], [cu, cy + 0.02, cv], soil);
  });
  sol?.poly(c.map((p): UV => [p[0], p[2]]), Math.min(...c.map((p) => p[1])) - down, Math.max(...c.map((p) => p[1])), true);
}
