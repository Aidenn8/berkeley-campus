/**
 * Parts shared by the light models of buildings in the streets round campus, on top of the halls kit and the roofs and
 * elevations of north/parts. No index.ts here: the registry must not take this folder for a landmark.
 */
import { eastWall, northWall, southWall, westWall } from '../gothic/parts';
import { hash, type HallKit, type Solids, type UV, type V3, type WallRef } from '../halls/kit';
import { crown, crownWall, Face, type Band, type FaceOpts, type Wing } from '../north/parts';

export type Box = [u0: number, u1: number, v0: number, v1: number];
export type Side = 'S' | 'E' | 'N' | 'W';

/** Wall line of one side of a box, its start at the left as seen from outside, and its length. */
export function sideOf([u0, u1, v0, v1]: Box, s: Side): { w: WallRef; len: number } {
  if (s === 'S') return { w: southWall(u0, v1), len: u1 - u0 };
  if (s === 'N') return { w: northWall(u1, v0), len: u1 - u0 };
  if (s === 'W') return { w: westWall(u0, v0), len: v1 - v0 };
  return { w: eastWall(u1, v1), len: v1 - v0 };
}

export interface Walls { y0: number; color: number; /** Level top; without it the walls go up to the roofs over them. */ y1?: number; face?: FaceOpts; bands?: (top: number) => Band[]; on?: Partial<Record<Side, (f: Face, len: number) => void>>; skip?: string; drop?: number }

/** The walls of a box up to the roofs over it (or to y1), with what `on` puts on each side. */
export function walls(k: HallKit, b: Box, wings: Wing[], o: Walls): void {
  for (const s of ['S', 'E', 'N', 'W'] as Side[]) {
    if (o.skip?.includes(s)) continue;
    const { w, len } = sideOf(b, s), e: UV = [w.p0[0] + w.dir[0] * len, w.p0[1] + w.dir[1] * len], c = o.y1 === undefined ? crown(wings, w.p0, e, o.drop ?? 0.2) : null, top = c ? c.top : o.y1!;
    const f = new Face(k, w, len, o.bands?.(top) ?? [{ y0: o.y0, y1: top, color: o.color }], o.face);
    o.on?.[s]?.(f, len);
    f.done();
    if (c) crownWall(k, w, c, o.color);
  }
}

/** Flat roof slab with an edge board that stands out over the walls. */
export function slab(k: HallKit, b: Box, y: number, over: number, t: number, color: number, edge: number): void {
  const [u0, u1, v0, v1] = [b[0] - over, b[1] + over, b[2] - over, b[3] + over];
  k.box('stone', u0, u1, y - t, y, v0, v1, edge, k.detail === 2 || over < 0.05 ? 'tb' : 't');
  k.upPoly('stone', [[u0, y, v0], [u1, y, v0], [u1, y, v1], [u0, y, v1]], color);
}

/** Timber pergola on square posts: beams along the box's long side, rafters across, and the vine over it as `leaf` masses (0 = bare). */
export function pergola(k: HallKit, [u0, u1, v0, v1]: Box, y0: number, y: number, o: { post: number; wood: number; leaf: number; pitch?: number; width?: number; solids?: Solids; /** Posts on both long sides, not only on the one to the south or west. */ both?: boolean }): void {
  const alongU = u1 - u0 > v1 - v0, L = alongU ? u1 - u0 : v1 - v0, n = Math.max(1, Math.round(L / (o.pitch ?? 3.2))), r = (o.width ?? 0.44) / 2, at = (t: number, e: number): UV => (alongU ? [u0 + t * L, e ? v1 - r : v0 + r] : [e ? u1 - r : u0 + r, v0 + t * L]);
  for (let i = 0; i <= n; i++) for (const e of o.both ? [0, 1] : [alongU ? 1 : 0]) {
    const t = (r + ((L - 2 * r) * i) / n) / L, [u, v] = at(t, e);
    if (o.solids) o.solids.box(u - r, u + r, v - r, v + r, y0, y); else k.box('stone', u - r, u + r, y0, y - 0.2, v - r, v + r, o.post, 'tb');
  }
  if (o.solids) return;
  const beam = (c: number) => (alongU ? k.box('stone', u0 - 0.3, u1 + 0.3, y - 0.24, y - 0.02, c - 0.07, c + 0.07, o.wood, '') : k.box('stone', c - 0.07, c + 0.07, y - 0.24, y - 0.02, v0 - 0.3, v1 + 0.3, o.wood, ''));
  if (k.detail < 2) for (const c of alongU ? [v0 + r, v1 - r] : [u0 + r, u1 - r]) beam(c);
  if (!k.detail) for (let s = 0.3; s < L; s += 0.75) if (alongU) k.box('stone', u0 + s - 0.04, u0 + s + 0.04, y - 0.02, y + 0.1, v0 - 0.35, v1 + 0.35, o.wood, 'b'); else k.box('stone', u0 - 0.35, u1 + 0.35, y - 0.02, y + 0.1, v0 + s - 0.04, v0 + s + 0.04, o.wood, 'b');
  if (o.leaf) vine(k, alongU ? [u0, (v0 + v1) / 2] : [(u0 + u1) / 2, v0], alongU ? [u1, (v0 + v1) / 2] : [(u0 + u1) / 2, v1], y + 0.1, (alongU ? v1 - v0 : u1 - u0) * 0.42, o.leaf);
}

/** A leaf mass: from near a dark core with sprigs standing out all round it, else a plain lump. */
export function leaves(k: HallKit, u: number, v: number, y: number, r: number, color: number, squash = 0.6): void {
  k.bush(u, v, y, r * (k.detail ? 1 : 0.86), color, squash, 2);
  if (k.detail) return;
  const n = Math.round(9 + r * 14);
  for (let i = 0; i < n; i++) {
    const h = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996 + u, q = Math.sqrt(1 - h * h), d: V3 = [Math.cos(a) * q, h, Math.sin(a) * q], e = r * (0.82 + 0.3 * hash(i, u, v));
    k.sprig([u + d[0] * e, y + d[1] * e * squash, v + d[2] * e], d, 0.2 + 0.14 * hash(v, i, u) + r * 0.12, color, i + u * 7 + v * 3);
  }
}
/** A row of leaf masses along a line. */
export function vine(k: HallKit, a: UV, b: UV, y: number, r: number, color: number, squash = 0.5): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / (r * (k.detail === 0 ? 1.15 : k.detail === 1 ? 1.6 : 2.6))));
  for (let i = 0; i <= n; i++) { const t = i / n, q = hash(i, a[0], b[1]); leaves(k, a[0] + (b[0] - a[0]) * t + (q - 0.5) * 0.3, a[1] + (b[1] - a[1]) * t + (hash(b[0], i) - 0.5) * 0.3, y + (q - 0.5) * 0.25, r * (0.85 + 0.3 * q) * (k.detail === 2 ? 1.3 : 1), color, squash); }
}

/** Frame of bars (u, y on a wall, joined in order) standing out of a wall: tracery, rails, grilles. */
export function bars(k: HallKit, w: WallRef, line: [number, number][], half: number, out0: number, out1: number, color: number): void {
  const [dx, dz] = w.dir, nx = -dz, nz = dx, P = (s: number, y: number, o: number): V3 => [w.p0[0] + dx * s + nx * o, y, w.p0[1] + dz * s + nz * o];
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ox = (-(b[1] - a[1]) / l) * half, oy = ((b[0] - a[0]) / l) * half, e = (p: [number, number], s: number, o: number) => P(p[0] + ox * s, p[1] + oy * s, o);
    k.quad('stone', e(a, -1, out1), e(b, -1, out1), e(b, 1, out1), e(a, 1, out1), color);
    if (k.detail) continue;
    k.quad('stone', e(a, 1, out1), e(b, 1, out1), e(b, 1, out0), e(a, 1, out0), color, 0.9);
    k.quad('stone', e(a, -1, out0), e(b, -1, out0), e(b, -1, out1), e(a, -1, out1), color, 0.8);
  }
}

/** Points of an arc about (s, y), degrees counter-clockwise from the right. */
export const arc = (s: number, y: number, r: number, a0: number, a1: number, n: number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [s + Math.cos(a) * r, y + Math.sin(a) * r]; });
/** The same plan outline moved outwards (or inwards) by d, for a box. */
export const grow = ([u0, u1, v0, v1]: Box, d: number): Box => [u0 - d, u1 + d, v0 - d, v1 + d];

/** A strip of wall that stands out by a profile of [height, out] points from the foot up: battered buttresses, flared corners. */
export function buttress(k: HallKit, w: WallRef, s0: number, s1: number, profile: [number, number][], color: number): void {
  const [dx, dz] = w.dir, P = (s: number, y: number, o: number): V3 => [w.p0[0] + dx * s - dz * o, y, w.p0[1] + dz * s + dx * o];
  for (let i = 0; i + 1 < profile.length; i++) {
    const [[y0, a], [y1, b]] = [profile[i], profile[i + 1]];
    k.quad('stone', P(s0, y0, a), P(s1, y0, a), P(s1, y1, b), P(s0, y1, b), color, b < a - 0.05 ? 1.04 : 1);
    if (k.detail === 2) continue;
    k.quad('stone', P(s0, y0, 0), P(s0, y0, a), P(s0, y1, b), P(s0, y1, 0), color, 0.94); k.quad('stone', P(s1, y0, a), P(s1, y0, 0), P(s1, y1, 0), P(s1, y1, b), color, 0.94);
  }
}

/** A row of small round arches on corbels hanging from a band: the foot of an attic or parapet that stands out. */
export function corbelTable(k: HallKit, w: WallRef, s0: number, s1: number, y: number, pitch: number, out: number, color: number): void {
  if (k.detail === 2) return;
  k.wbox('stone', w, s0, s1, y, y + 0.22, 0, out, color, 'k');
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), d = (s1 - s0) / n;
  if (k.detail) { k.panel('stone', w, s0, s1, y - d * 0.5, y, 0.03, color, 0.72); return; }
  for (let i = 0; i < n; i++) bars(k, w, arc(s0 + (i + 0.5) * d, y - d * 0.46, d * 0.46, 180, 0, 6), 0.07, 0, out, color);
  for (let i = 0; i <= n; i++) k.wbox('stone', w, s0 + i * d - 0.07, s0 + i * d + 0.07, y - d * 0.78, y - d * 0.4, 0, out * 0.8, color, 'k');
}

/** Half-round awning of cloth over a window. */
export function awning(k: HallKit, w: WallRef, s0: number, s1: number, y: number, h: number, out: number, color: number): void {
  const [dx, dz] = w.dir, P = (s: number, yy: number, o: number): V3 => [w.p0[0] + dx * s - dz * o, yy, w.p0[1] + dz * s + dx * o], n = k.detail ? 2 : 5, A = Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * (Math.PI / 2); return [y - h + Math.cos(a) * h, Math.sin(a) * out] as const; });
  for (let i = 0; i < n; i++) { k.quad('stone', P(s0, A[i + 1][0], A[i + 1][1]), P(s1, A[i + 1][0], A[i + 1][1]), P(s1, A[i][0], A[i][1]), P(s0, A[i][0], A[i][1]), color); if (!k.detail) k.quad('stone', P(s1, A[i + 1][0], A[i + 1][1] - 0.01), P(s0, A[i + 1][0], A[i + 1][1] - 0.01), P(s0, A[i][0], A[i][1] - 0.01), P(s1, A[i][0], A[i][1] - 0.01), color, 0.6); }
  for (const [s, e] of [[s0, 1], [s1, -1]]) { const t: V3[] = [P(s, y - h, 0), ...A.map(([a, b]) => P(s, a, b)).reverse()]; k.poly('stone', e > 0 ? t.reverse() : t, color, 0.85); }
  k.wbox('stone', w, s0, s1, y - h - 0.18, y - h, out - 0.02, out, color, 'k');
}

/** Awning of cloth like a quarter of a flattened ball: middle s and half width r on the wall, foot at y, rise h, reach `out`, a hanging edge of `drop`; `color2` for stripes. */
export function domeAwning(k: HallKit, w: WallRef, s: number, r: number, y: number, h: number, out: number, color: number, color2 = color, drop = 0.25): void {
  const P = (t: number, p: number, dy = 0): V3 => { const o = out * Math.min(1, Math.sin(t) * 1.55) * Math.sin(p), a = s - Math.cos(t) * r; return [w.p0[0] + w.dir[0] * a - w.dir[1] * o, y + dy + h * Math.sin(t) * Math.cos(p), w.p0[1] + w.dir[1] * a + w.dir[0] * o]; };
  const n = k.detail === 0 ? 16 : 6, m = k.detail === 0 ? 5 : 2, hp = Math.PI / 2;
  for (let i = 0; i < n; i++) {
    const t0 = (Math.PI * i) / n, t1 = (Math.PI * (i + 1)) / n, c = i % 2 ? color2 : color;
    for (let j = 0; j < m; j++) { const a = (hp * j) / m, b = (hp * (j + 1)) / m; k.quad('stone', P(t0, b), P(t1, b), P(t1, a), P(t0, a), c, 0.96 + 0.07 * (i % 2)); if (!k.detail) k.quad('stone', P(t1, b, -0.01), P(t0, b, -0.01), P(t0, a, -0.01), P(t1, a, -0.01), c, 0.5); }
    k.quad('stone', P(t0, hp, -drop), P(t1, hp, -drop), P(t1, hp), P(t0, hp), c); if (k.detail < 2) k.quad('stone', P(t1, hp, -drop), P(t0, hp, -drop), P(t0, hp), P(t1, hp), c, 0.6);
  }
}

/** Iron fire escape on a wall: platforms with railings at the given floors, stairs between them, a ladder up to `top`. */
export function fireEscape(k: HallKit, w: WallRef, a: number, b: number, floors: number[], out: number, color: number, top: number): void {
  if (k.detail === 2) return;
  for (const y of floors) {
    k.wbox('stone', w, a, b, y, y + 0.07, 0.02, out, color, '');
    for (const z of k.detail ? [0.95] : [0.12, 0.95]) { k.wbox('stone', w, a, b, y + z, y + z + 0.04, out - 0.04, out, color, ''); for (const s of [a, b - 0.04]) k.wbox('stone', w, s, s + 0.04, y + z, y + z + 0.04, 0, out, color, 'k'); }
    if (!k.detail) for (let s = a; s <= b; s += 0.185) k.wbox('stone', w, s - 0.01, s + 0.01, y + 0.1, y + 0.95, out - 0.03, out - 0.01, color, 'tbk');
  }
  floors.slice(1).forEach((y1, i) => { const y0 = floors[i] + 0.05, e = i % 2 ? [[b - 0.6, y0], [a + 0.5, y1]] : [[a + 0.5, y0], [b - 0.6, y1]]; for (const o of [0.35, 0.8]) bars(k, w, e as [number, number][], 0.05, o, o + 0.03, color); });
  const y0 = floors[floors.length - 1] + 0.05; for (const s of [a + 0.4, a + 0.8]) k.wbox('metal', w, s - 0.02, s + 0.02, y0, top, out + 0.02, out + 0.06, color, 'b'); if (!k.detail) for (let y = y0 + 0.3; y < top - 0.6; y += 0.33) k.wbox('metal', w, a + 0.4, a + 0.8, y, y + 0.03, out + 0.03, out + 0.05, color, '');
}

/** Flat-sided turned shape (drums, domes, spires): radius to the corners at each height, n sides, first corner at `turn` degrees. */
export function facets(k: HallKit, u: number, v: number, profile: [y: number, r: number][], n: number, color: number, turn = 180 / n, m: 'stone' | 'metal' = 'stone'): void {
  const P = (i: number, [y, r]: [number, number]): V3 => { const a = (i / n) * Math.PI * 2 + (turn * Math.PI) / 180; return [u + Math.cos(a) * r, y, v + Math.sin(a) * r]; };
  for (let j = 0; j + 1 < profile.length; j++) for (let i = 0; i < n; i++) {
    const [a, b] = [profile[j], profile[j + 1]], s = 0.96 + 0.06 * (i % 2);
    if (b[1] < 0.02) k.poly(m, [P(i + 1, a), P(i, a), P(i, b)], color, s); else if (a[1] < 0.02) k.poly(m, [P(i, a), P(i, b), P(i + 1, b)], color, s); else k.quad(m, P(i + 1, a), P(i, a), P(i, b), P(i + 1, b), color, s);
  }
}
/** The side of such a shape between corners i and i + 1 as a wall, start at the left as seen from outside. */
export function facet(u: number, v: number, r: number, n: number, i: number, turn = 180 / n): { w: WallRef; len: number } {
  const c = (j: number): UV => { const a = (j / n) * Math.PI * 2 + (turn * Math.PI) / 180; return [u + Math.cos(a) * r, v + Math.sin(a) * r]; }, a = c(i + 1), b = c(i), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { w: { p0: a, dir: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] }, len };
}

/** Wall with a row of round arches cut right through it: `at` centres along the wall, `t` its thickness (0 = face only). */
export function arcadeWall(k: HallKit, w: WallRef, len: number, y0: number, y1: number, o: { at: number[]; half: number; sill: number; top: number; t: number; color: number }): void {
  const { half: r, sill, top, t, color } = o, spring = top - r, n = k.detail === 0 ? 10 : k.detail === 1 ? 6 : 4, edges = [0, ...o.at.flatMap((c) => [c - r, c + r]), len], P = (s: number, y: number, d: number): V3 => [w.p0[0] + w.dir[0] * s + w.dir[1] * d, y, w.p0[1] + w.dir[1] * s - w.dir[0] * d];
  k.panel('stone', w, 0, len, y0, sill, 0, color); for (let i = 0; i < edges.length; i += 2) k.panel('stone', w, edges[i], edges[i + 1], sill, y1, 0, color);
  for (const c of o.at) {
    const A = arc(c, spring, r, 180, 0, n);
    for (let i = 0; i < n; i++) { const [a, b] = [A[i], A[i + 1]]; k.quad('stone', P(a[0], a[1], 0), P(b[0], b[1], 0), P(b[0], y1, 0), P(a[0], y1, 0), color); if (t) k.quad('stone', P(a[0], a[1], t), P(b[0], b[1], t), P(b[0], b[1], 0), P(a[0], a[1], 0), color, 0.75); }
    if (!t) continue;
    k.quad('stone', P(c - r, sill, t), P(c - r, sill, 0), P(c - r, spring, 0), P(c - r, spring, t), color, 0.85); k.quad('stone', P(c + r, sill, 0), P(c + r, sill, t), P(c + r, spring, t), P(c + r, spring, 0), color, 0.85); k.quad('stone', P(c - r, sill, 0), P(c + r, sill, 0), P(c + r, sill, t), P(c - r, sill, t), color, 0.95);
  }
}

/** Open storey of a bell tower: each side with n round arches one can see through. */
export function belfry(k: HallKit, b: Box, y0: number, y1: number, o: { n: number; half: number; sill: number; top: number; t: number; color: number; inside: number }): void {
  for (const s of ['S', 'E', 'N', 'W'] as Side[]) {
    const { w, len } = sideOf(b, s), d = len / (o.n + 0.5), at = Array.from({ length: o.n }, (_, i) => len / 2 + (i - (o.n - 1) / 2) * d);
    arcadeWall(k, w, len, y0, y1, { at, half: o.half, sill: o.sill, top: o.top, t: o.t, color: o.color });
    if (k.detail === 2) continue;
    // the same wall seen from inside
    arcadeWall(k, { p0: [w.p0[0] + w.dir[0] * len + w.dir[1] * o.t, w.p0[1] + w.dir[1] * len - w.dir[0] * o.t], dir: [-w.dir[0], -w.dir[1]] }, len, y0, y1, { at: at.map((c) => len - c).reverse(), half: o.half, sill: o.sill, top: o.top, t: 0, color: o.inside });
  }
  const [u0, u1, v0, v1] = b; k.upPoly('stone', [[u0, o.sill, v0], [u1, o.sill, v0], [u1, o.sill, v1], [u0, o.sill, v1]], o.inside); k.poly('stone', [[u0, y1 - 0.02, v0], [u1, y1 - 0.02, v0], [u1, y1 - 0.02, v1], [u0, y1 - 0.02, v1]], o.inside, 0.7);
}

/** Latin cross of square bars on a ball, facing north and south (`alongU`) or east and west. */
export function cross(k: HallKit, u: number, v: number, y: number, h: number, color: number, alongU = true): void {
  if (k.detail < 2) facets(k, u, v, [[y, 0.12], [y + 0.18, 0.3], [y + 0.42, 0.3], [y + 0.6, 0.1]], 6, color);
  const t = h * 0.045, a = h * 0.2, c = y + h * 0.74; k.box('stone', u - t, u + t, y + 0.5, y + h, v - t, v + t, color, 'b');
  if (alongU) k.box('stone', u - a, u + a, c - t, c + t, v - t, v + t, color, ''); else k.box('stone', u - t, u + t, c - t, c + t, v - a, v + a, color, '');
}
