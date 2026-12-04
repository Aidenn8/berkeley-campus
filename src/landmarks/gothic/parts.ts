/**
 * Pieces of the campus's collegiate Gothic halls (Stephens, Philosophy, Bowles): mullioned windows with leaded lights,
 * moulded strings, canted bays and oriels, octagonal turrets, stacks of round chimney pots, battlements, open arches.
 * Folder without an index.ts, so the registry does not load it.
 */
import * as THREE from 'three';
import { HallKit, hash, wallAB, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';

export interface Style { wall: number; trim: number; sash: number; /** Depth of the glass behind the wall face. */ depth?: number; groundShade?: number; /** Share of windows with a curtain, and its colour. */ blinds?: number; blindColor?: number }

/** A window: `n` lights wide and `t` tiers high about the centre `s`, standing on `y`. */
export interface Lights { s: number; y: number; n?: number; t?: number; /** Size of one light. */ lw?: number; lh?: number; /** Four-centred heads on the lights. */ arch?: boolean; /** Leading of one light. */ lead?: [number, number]; /** Moulded label over the head. */ label?: boolean; /** Not drawn far away (small ones). */ near?: boolean }

const MW = 0.15;
export const southWall = (u0: number, v: number): WallRef => ({ p0: [u0, v], dir: [1, 0] });
export const northWall = (u1: number, v: number): WallRef => ({ p0: [u1, v], dir: [-1, 0] });
export const westWall = (u: number, v0: number): WallRef => ({ p0: [u, v0], dir: [0, 1] });
export const eastWall = (u: number, v1: number): WallRef => ({ p0: [u, v1], dir: [0, -1] });
/** Point at `s` along a wall, `o` in front of it, height y. */
export const on = (w: WallRef) => (s: number, o: number, y: number): V3 => [w.p0[0] + w.dir[0] * s - w.dir[1] * o, y, w.p0[1] + w.dir[1] * s + w.dir[0] * o];
export const at = (w: WallRef, s: number, o: number): UV => { const [u, , v] = on(w)(s, o, 0); return [u, v]; };

export const winBox = (o: Lights): HallOpening => {
  const n = o.n ?? 2, t = o.t ?? 1, lw = o.lw ?? 0.68, lh = o.lh ?? 1.2, W = n * lw + (n - 1) * MW, H = t * lh + (t - 1) * MW;
  return { s0: o.s - W / 2, s1: o.s + W / 2, y0: o.y, y1: o.y + H };
};

/** Wall with mullioned windows: stone mullions and transoms, steel leading, a plain surround and a sill. */
export function gothicWall(k: HallKit, w: WallRef, len: number, y0: number, y1: number, wins: Lights[], st: Style, extra: HallOpening[] = []): void {
  const d = st.depth ?? 0.24, use = k.detail === 2 ? wins.filter((o) => !o.near) : wins;
  k.wall(w, len, y0, y1, [...use.map(winBox), ...extra], { color: st.wall, depth: d, blinds: st.blinds ?? 0.22, blindColor: st.blindColor, litFraction: 0.5, groundShade: st.groundShade ?? 0.93 });
  for (const o of use) glazing(k, w, o, st, -d);
  if (k.detail === 0) stains(k, w, len, y0, y1, wins.map(winBox).concat(extra), st);
}

/** Rain streaks under the parapet and the sills. */
function stains(k: HallKit, w: WallRef, len: number, y0: number, y1: number, box: HallOpening[], st: Style): void {
  const h = (i: number, j: number) => hash(w.p0[0], w.p0[1], i, j);
  const run = (s: number, b: number, top: number, l: number, dark: number) => {
    const y = Math.max(y0, top - l);
    if (top - y < 0.4 || s - b < 0.05 || s + b > len - 0.05 || box.some((o) => s + b > o.s0 - 0.16 && s - b < o.s1 + 0.16 && top > o.y0 - 0.2 && y < o.y1 + 0.2)) return;
    k.wash(w, s - b, s + b, y, top, 0.008 + b * 0.02, st.wall, 1 - dark, 1);
  };
  for (let i = 0; i < len / 0.8; i++) run((i + h(i, 1)) * 0.8, 0.05 + 0.16 * h(i, 2), y1 - 0.15, 0.7 + 2.6 * h(i, 3) ** 2, 0.08 + 0.16 * h(i, 4));
  box.forEach((o, i) => { for (const e of [0, 1]) run(e ? o.s1 + 0.02 : o.s0 - 0.02, 0.06 + 0.05 * h(i, 5 + e), o.y0 - 0.14, 0.6 + 1.3 * h(i, 7 + e), 0.16); });
}

export function glazing(k: HallKit, w: WallRef, o: Lights, st: Style, back: number): void {
  if (k.detail === 2) return;
  const { s0, s1, y0, y1 } = winBox(o), n = o.n ?? 2, t = o.t ?? 1, lw = o.lw ?? 0.68, lh = o.lh ?? 1.2, q = on(w), f = back + 0.16;
  for (let i = 1; i < n; i++) { const a = s0 + i * lw + (i - 1) * MW; if (k.detail) k.panel('stone', w, a, a + MW, y0, y1, back + 0.05, st.trim); else k.wbox('stone', w, a, a + MW, y0, y1, back, f, st.trim, 'tbk'); }
  for (let j = 1; j < t; j++) { const a = y0 + j * lh + (j - 1) * MW; if (k.detail) k.panel('stone', w, s0, s1, a, a + MW, back + 0.05, st.trim); else k.wbox('stone', w, s0, s1, a, a + MW, back, f - 0.01, st.trim, 'ek'); }
  if (k.detail) return;
  // steel frame and leading
  const [c, r] = o.lead ?? [3, Math.max(3, Math.round(lh / 0.36))], g = back + 0.02, bar = 0.016;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * (lw + MW);
    for (let e = 0; e <= c; e++) { const x = a + (lw * e) / c, b = e === 0 || e === c ? 0.035 : bar; k.panel('metal', w, Math.max(a, x - b), Math.min(a + lw, x + b), y0, y1, g, st.sash); }
  }
  for (let j = 0; j < t; j++) {
    const a = y0 + j * (lh + MW);
    for (let e = 0; e <= r; e++) { const y = a + (lh * e) / r, b = e === 0 || e === r ? 0.035 : bar; k.panel('metal', w, s0, s1, Math.max(a, y - b), Math.min(a + lh, y + b), g + 0.002, st.sash); }
    if (o.arch) for (let i = 0; i < n; i++) {
      const l = s0 + i * (lw + MW), h = a + lh, v = lh * 0.16, m = f - 0.02;
      k.poly('stone', [q(l, m, h - v), q(l + lw * 0.14, m, h - v * 0.4), q(l + lw * 0.5, m, h), q(l, m, h)], st.trim);
      k.poly('stone', [q(l + lw, m, h), q(l + lw * 0.5, m, h), q(l + lw * 0.86, m, h - v * 0.4), q(l + lw, m, h - v)], st.trim);
    }
  }
  // surround
  const b = 0.13, z = 0.018;
  k.panel('stone', w, s0 - b, s0, y0, y1, z, st.trim); k.panel('stone', w, s1, s1 + b, y0, y1, z, st.trim); k.panel('stone', w, s0 - b, s1 + b, y1, y1 + b, z, st.trim);
  k.wbox('stone', w, s0 - b - 0.05, s1 + b + 0.05, y0 - 0.13, y0, 0, 0.09, st.trim, 'k');
  if (o.label) { k.wbox('stone', w, s0 - b - 0.1, s1 + b + 0.1, y1 + b, y1 + b + 0.12, 0, 0.12, st.trim, 'k'); for (const s of [s0 - b - 0.1, s1 + b - 0.02]) k.wbox('stone', w, s, s + 0.12, y1 - 0.35, y1 + b, 0, 0.12, st.trim, 'k'); }
}

/** Moulded string course: a round over a fillet. */
export function string(k: HallKit, w: WallRef, s0: number, s1: number, y: number, st: Style, out = 0.14, h = 0.34): void {
  if (k.detail === 2) return;
  k.wbox('stone', w, s0, s1, y - h * 0.45, y, 0, out, st.trim, 'k');
  if (k.detail === 0) k.wbox('stone', w, s0, s1, y - h, y - h * 0.5, 0, out * 0.55, st.trim, 'tk');
}

/** Top of a parapet: coping, the face towards the roof. `inset` trims the inner face at the corners. */
export function coping(k: HallKit, w: WallRef, s0: number, s1: number, yRoof: number, yTop: number, st: Style, color = st.trim, t = 0.34): void {
  const q = on(w);
  if (k.detail < 2) { k.wbox('stone', w, s0 - 0.06, s1 + 0.06, yTop - 0.02, yTop + 0.12, -t - 0.05, 0.07, color, ''); }
  else k.upPoly('stone', [q(s0, 0, yTop), q(s1, 0, yTop), q(s1, -t, yTop), q(s0, -t, yTop)], color);
  k.quad('stone', q(s1, -t, yRoof - 0.05), q(s0, -t, yRoof - 0.05), q(s0, -t, yTop), q(s1, -t, yTop), st.wall, 0.9);
}

/** Battlements on a wall top. */
export function merlons(k: HallKit, w: WallRef, len: number, y: number, h: number, pitch: number, st: Style, t = 0.4): void {
  const n = Math.max(1, Math.round(len / pitch)), d = len / n;
  for (let i = 0; i < n; i++) { k.wbox('stone', w, i * d + d * 0.2, i * d + d * 0.8, y, y + h, -t, 0, st.wall, 'b'); if (k.detail === 0) k.wbox('stone', w, i * d + d * 0.17, i * d + d * 0.83, y + h, y + h + 0.09, -t - 0.04, 0.05, st.trim, ''); }
}

export interface Facet { w: WallRef; len: number }
/** Faces of a canted bay about `sc`: half the front, width of the cants, projection, straight part of the sides. */
export function facets(w: WallRef, sc: number, half: number, cant: number, proj: number, side = 0): Facet[] {
  const P: UV[] = [at(w, sc - half - cant, 0)];
  if (side > 0) P.push(at(w, sc - half - cant, side));
  P.push(at(w, sc - half, proj), at(w, sc + half, proj));
  if (side > 0) P.push(at(w, sc + half + cant, side));
  P.push(at(w, sc + half + cant, 0));
  return P.slice(1).map((b, i) => wallAB(P[i], b));
}

/** Splayed underside of an oriel. */
export function corbel(k: HallKit, w: WallRef, sc: number, half: number, cant: number, proj: number, y0: number, y1: number, st: Style): void {
  const q = on(w), steps = k.detail ? 1 : 3;
  const ring = (f: number, y: number): V3[] => [q(sc - half - cant * (0.35 + 0.65 * f), 0, y), q(sc - half * (0.8 + 0.2 * f), proj * f, y), q(sc + half * (0.8 + 0.2 * f), proj * f, y), q(sc + half + cant * (0.35 + 0.65 * f), 0, y)];
  for (let i = 0; i < steps; i++) {
    const f0 = i / steps, f1 = (i + 1) / steps, ya = y0 + (y1 - y0) * f0, yb = y0 + (y1 - y0) * (f1 - (k.detail ? 0 : 0.35 / steps));
    const a = ring(f0 * f0 * 0.9 + 0.05, ya), b = ring(f1 * f1 * 0.9 + 0.1, yb), c = ring(f1 * f1 * 0.9 + 0.1, y0 + (y1 - y0) * f1);
    for (let j = 0; j < 3; j++) { k.quad('stone', a[j], a[j + 1], b[j + 1], b[j], st.trim, 0.85); if (!k.detail) k.quad('stone', b[j], b[j + 1], c[j + 1], c[j], st.trim); }
  }
}

/** Octagonal shaft with flat sides; `cap` closes the top. */
export function octagon(k: HallKit, u: number, v: number, r0: number, r1: number, y0: number, y1: number, color: number, cap = true, sides = 8): void {
  const p = (i: number, r: number, y: number): V3 => { const t = ((i + 0.5) / sides) * Math.PI * 2, e = r / Math.cos(Math.PI / sides); return [u + e * Math.cos(t), y, v - e * Math.sin(t)]; };
  for (let i = 0; i < sides; i++) k.quad('stone', p(i, r0, y0), p(i + 1, r0, y0), p(i + 1, r1, y1), p(i, r1, y1), color);
  if (cap) k.upPoly('stone', Array.from({ length: sides }, (_, i) => p(i, r1, y1)), color, 0.95);
}

/** Corner turret with moulded bands. */
export function turret(k: HallKit, u: number, v: number, r: number, y0: number, y1: number, st: Style, bands: number[] = []): void {
  octagon(k, u, v, r, r, y0, y1, st.wall, true);
  if (k.detail === 2) return;
  for (const b of bands) { octagon(k, u, v, r + 0.03, r + 0.12, b - 0.28, b - 0.1, st.trim, false); octagon(k, u, v, r + 0.12, r + 0.12, b - 0.1, b, st.trim); }
  octagon(k, u, v, r + 0.08, r + 0.08, y1 - 0.06, y1 + 0.1, st.trim);
}

/** Chimney breast on a wall with a row of octagonal shafts. `from`: foot of the breast. */
export function stack(k: HallKit, w: WallRef, sc: number, half: number, out: number, from: number, shoulder: number, top: number, st: Style, inner = 0.6): void {
  k.wbox('stone', w, sc - half, sc + half, from, shoulder, -inner, out, st.wall, 'b');
  if (k.detail < 2) { for (const y of [shoulder, shoulder - 1.25]) k.wbox('stone', w, sc - half - 0.07, sc + half + 0.07, y - 0.1, y + 0.08, -inner - 0.06, out + 0.08, st.trim, ''); }
  const r = (half * 2) / 3 / 2 - 0.05, m = (out - inner) / 2;
  for (let i = -1; i <= 1; i++) {
    const [u, v] = at(w, sc + i * (half * 2) / 3, m);
    if (k.detail === 2) { octagon(k, u, v, r * 0.85, r * 0.85, shoulder, top, st.wall, true, 4); continue; }
    octagon(k, u, v, r * 1.2, r * 0.82, shoulder + 0.05, shoulder + 0.75, st.trim, false); octagon(k, u, v, r * 0.82, r * 0.82, shoulder + 0.75, top - 0.35, st.wall, false);
    octagon(k, u, v, r * 0.82, r * 1.02, top - 0.35, top - 0.2, st.trim, false); octagon(k, u, v, r * 1.02, r * 1.02, top - 0.2, top, st.trim);
  }
}

/** Arch about `s`; `tudor`: four-centred, with a slight point. */
export interface ArchSpec { s: number; half: number; foot: number; spring: number; rise: number; tudor?: boolean }

/** Wall with an arch one can walk through: the face round it, the inside of the arch to `depth`, an archivolt. */
export function archedWall(k: HallKit, w: WallRef, len: number, y0: number, y1: number, a: ArchSpec, depth: number, st: Style, molding = 0.3): void {
  const q = on(w), seg = k.detail === 0 ? 14 : 6, n: V3 = [-w.dir[1], 0, w.dir[0]];
  const pts = archLine(a, seg), sh = new THREE.Shape();
  sh.moveTo(0, y0); sh.lineTo(a.s - a.half, y0); for (const [s, y] of pts) sh.lineTo(s, y); sh.lineTo(a.s + a.half, y0); sh.lineTo(len, y0); sh.lineTo(len, y1); sh.lineTo(0, y1);
  const g = new THREE.ShapeGeometry(sh); k.flat('stone', g, (s, y) => q(s, 0, y), n, st.wall); g.dispose();
  for (let i = 1; i < pts.length; i++) { const [s0, p0] = pts[i - 1], [s1, p1] = pts[i]; k.quad('stone', q(s0, 0, p0), q(s0, -depth, p0), q(s1, -depth, p1), q(s1, 0, p1), st.wall, 0.8); }
  if (k.detail === 2 || molding <= 0) return;
  const out = archLine({ ...a, half: a.half + molding, rise: a.rise + molding }, seg);
  for (let i = 1; i < pts.length; i++) {
    const [s0, p0] = pts[i - 1], [s1, p1] = pts[i], [t0, r0] = out[i - 1], [t1, r1] = out[i];
    k.quad('stone', q(s0, 0.08, p0), q(s1, 0.08, p1), q(t1, 0.12, r1), q(t0, 0.12, r0), st.trim, 1.03);
    k.quad('stone', q(t0, 0.12, r0), q(t1, 0.12, r1), q(t1, 0, r1), q(t0, 0, r0), st.trim);
  }
}

/** Points of an arch from left foot to right foot: upright to the spring, then a (flattened) round. */
export function archLine(a: ArchSpec, seg: number): [number, number][] {
  const p: [number, number][] = [[a.s - a.half, a.foot]];
  for (let i = 0; i <= seg; i++) { const t = Math.PI - (Math.PI * i) / seg; const x = Math.cos(t); p.push([a.s + a.half * x, a.spring + a.rise * (a.tudor ? 0.84 * Math.sin(t) ** 0.9 + 0.16 * (1 - Math.abs(x)) : Math.sin(t))]); }
  p.push([a.s + a.half, a.foot]);
  return p;
}

/** Iron downpipe with its cast head. */
export function leader(k: HallKit, w: WallRef, s: number, y0: number, y1: number, color: number): void {
  if (k.detail) return;
  k.wbox('metal', w, s - 0.06, s + 0.06, y0, y1 - 0.4, 0.02, 0.14, color, 'bk');
  k.wbox('metal', w, s - 0.16, s + 0.16, y1 - 0.4, y1, 0, 0.26, color, 'k');
}

/** Solid block on a plan polygon (clockwise seen from above with v down, i.e. u then v). */
export function block(k: HallKit, mat: 'stone' | 'paving', pts: UV[], y0: number, y1: number, color: number, side = color): void {
  let a = 0; pts.forEach(([u, v], i) => { const [p, q] = pts[(i + 1) % pts.length]; a += u * q - p * v; });
  const r = a > 0 ? pts : [...pts].reverse();
  k.hpoly(mat, r, [], y1, color);
  r.forEach(([u, v], i) => { const [p, q] = r[(i + 1) % r.length]; k.quad(mat, [p, y0, q], [u, y0, v], [u, y1, v], [p, y1, q], side); });
}

/** Stone balustrade between two points, level or raking with a stair; `foot`: how far the plinth goes down. */
export function rail(k: HallKit, a: V3, b: V3, st: Style, foot: number, h = 0.95): void {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]), nu = -(b[2] - a[2]) / L, nv = (b[0] - a[0]) / L, { trim: c } = st;
  const bar = (y0: number, y1: number, t: number, down = 0) => {
    const p = (q: V3, y: number, e: number): V3 => [q[0] + nu * e, q[1] + y, q[2] + nv * e], lo = (q: V3, e: number): V3 => { const r = p(q, y0, e); return down ? [r[0], down, r[2]] : r; };
    k.quad('stone', lo(a, t), lo(b, t), p(b, y1, t), p(a, y1, t), c); k.quad('stone', lo(b, -t), lo(a, -t), p(a, y1, -t), p(b, y1, -t), c);
    k.upPoly('stone', [p(a, y1, t), p(b, y1, t), p(b, y1, -t), p(a, y1, -t)], c); if (!down) k.quad('stone', lo(a, -t), lo(b, -t), lo(b, t), lo(a, t), c, 0.7);
  };
  bar(0, 0.16, 0.15, foot); bar(h - 0.15, h, 0.17);
  const n = Math.max(1, Math.round(L / 0.3));
  if (k.detail) { const d = 0.02, p = (q: V3, y: number, e: number): V3 => [q[0] + nu * e, q[1] + y, q[2] + nv * e]; for (const e of [d, -d]) k.quad('stone', ...((e > 0 ? [p(a, 0.16, e), p(b, 0.16, e), p(b, h - 0.15, e), p(a, h - 0.15, e)] : [p(b, 0.16, e), p(a, 0.16, e), p(a, h - 0.15, e), p(b, h - 0.15, e)]) as [V3, V3, V3, V3]), c, 0.66); return; }
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, u = a[0] + (b[0] - a[0]) * t, v = a[2] + (b[2] - a[2]) * t, y = a[1] + (b[1] - a[1]) * t + 0.14, m = y + (h - 0.3) * 0.38; k.column('stone', u, v, y, m, 0.05, 0.105, c, 5); k.column('stone', u, v, m, y + h - 0.28, 0.105, 0.04, c, 5); }
}

/** Newel with a ball. */
export function newel(k: HallKit, u: number, v: number, y0: number, y1: number, st: Style, r = 0.24, ball = 0.2): void {
  k.box('stone', u - r, u + r, y0, y1, v - r, v + r, st.trim); k.box('stone', u - r - 0.06, u + r + 0.06, y1, y1 + 0.12, v - r - 0.06, v + r + 0.06, st.trim, '');
  if (k.detail < 2) k.lathe('stone', u, y1 + 0.1, v, [[0.1, 0], [0.07, 0.07], [ball * 0.8, 0.14], [ball, 0.1 + ball], [ball * 0.75, 0.12 + ball * 1.75], [0, 0.1 + ball * 2]], st.trim, k.detail ? 6 : 10);
}

/** Wall lantern: a milky glass cylinder in a black bracket. Returns its place for a light. */
export function wallLamp(k: HallKit, w: WallRef, s: number, y: number): V3 {
  const [u, , v] = on(w)(s, 0.26, y);
  if (k.detail < 2) { k.wbox('metal', w, s - 0.03, s + 0.03, y - 0.32, y - 0.26, 0, 0.28, 0x22262a, ''); k.column('frame', u, v, y - 0.24, y + 0.24, 0.13, 0.13, 0xf3ead2, k.detail ? 6 : 10); k.lathe('metal', u, y + 0.24, v, [[0.16, 0], [0.15, 0.05], [0, 0.07]], 0x22262a, 8); k.lathe('metal', u, y - 0.3, v, [[0.06, 0], [0.16, 0.06], [0.14, 0.1]], 0x22262a, 8); }
  return [u, y, v];
}

/** Tiled roof plane. */
export const tiles = (k: HallKit, color: number, ...pts: V3[]): void => k.slope(pts, color, 1e6);

/**
 * Stone gable rising from a wall: face above `y0`, raking copings on kneelers, cheeks, and the tiled saddle behind it.
 * `back`: how far the saddle runs into the main roof, `slope`: pitch of the main roof (for the cheeks).
 */
export function gable(k: HallKit, w: WallRef, sc: number, half: number, y0: number, shoulder: number, apex: number, back: number, st: Style, o: { wins?: Lights[]; slit?: number; tile: number; cheek?: number; depth?: number }): void {
  const q = on(w), a = sc - half, b = sc + half, t = 0.4, i = half + 0.12, y = shoulder, r = (apex - shoulder) / half, sub: WallRef = { p0: at(w, a, 0), dir: w.dir };
  if (shoulder > y0) gothicWall(k, sub, half * 2, y0, shoulder, (o.wins ?? []).map((l) => ({ ...l, s: l.s - a })), st);
  k.poly('stone', [q(a, 0, y), q(b, 0, y), q(sc, 0, apex)], st.wall);
  k.poly('stone', [q(b, -t, y0), q(a, -t, y0), q(a, -t, y), q(sc, -t, apex), q(b, -t, y)], st.wall, 0.9);
  const cheek = o.cheek ?? (shoulder - y0) / 1.1 + 0.4;
  if (shoulder > y0) { k.quad('stone', q(a, -cheek, y0), q(a, 0, y0), q(a, 0, y), q(a, -cheek, y), st.wall, 0.95); k.quad('stone', q(b, 0, y0), q(b, -cheek, y0), q(b, -cheek, y), q(b, 0, y), st.wall, 0.95); }
  // coping: a sloping slab over each rake with its edge, kneeler at the foot
  for (const e of [-1, 1]) {
    const p = (f: number, out: number, up: number): V3 => q(sc + e * i * (1 - f), out, shoulder - 0.12 * r + r * i * f + up), g = k.detail === 2 ? 0 : 0.1;
    const face: V3[] = [p(0, g, 0), p(1, g, 0), p(1, g, 0.2), p(0, g, 0.2)]; k.poly('stone', e > 0 ? [...face].reverse() : face, st.trim);
    k.upPoly('stone', [p(0, g, 0.2), p(1, g, 0.2), p(1, -t - g, 0.2), p(0, -t - g, 0.2)], st.trim, 1.02);
    if (k.detail === 2) continue;
    const s0 = sc + e * (half + 0.16); k.wbox('stone', w, Math.min(s0, s0 - e * 0.5), Math.max(s0, s0 - e * 0.5), shoulder - 0.18, shoulder + 0.14, -t, 0.13, st.trim, 'k');
  }
  if (o.slit && k.detail < 2) { k.panel('glassDark', w, sc - 0.16, sc + 0.16, o.slit, o.slit + 0.85, 0.012, 0xffffff); if (!k.detail) { k.panel('stone', w, sc - 0.27, sc - 0.16, o.slit, o.slit + 0.85, 0.02, st.trim); k.panel('stone', w, sc + 0.16, sc + 0.27, o.slit, o.slit + 0.85, 0.02, st.trim); k.wbox('stone', w, sc - 0.3, sc + 0.3, o.slit - 0.1, o.slit, 0, 0.07, st.trim, 'k'); } }
  if (back > 0) { const d = -0.2; tiles(k, o.tile, q(a, -t, y + d), q(sc, -t, apex + d), q(sc, -back, apex + d), q(a, -back, y + d)); tiles(k, o.tile, q(b, -t, y + d), q(sc, -t, apex + d), q(sc, -back, apex + d), q(b, -back, y + d)); k.cap(q(sc, -t, apex + d), q(sc, -back, apex + d), o.tile); }
}

/** Dormer with a window in front, cheeks and a nearly flat lid, on a roof rising from `eave` at `slope`. */
export function dormer(k: HallKit, w: WallRef, win: Lights, eave: number, slope: number, st: Style, tile: number, set = 0.25): void {
  const b = winBox(win), s0 = b.s0 - 0.24, s1 = b.s1 + 0.24, top = b.y1 + 0.28, q = on(w), yb = eave + slope * set - 0.1, run = (top - eave) / (slope - 0.25) + 0.3, f: WallRef = { p0: at(w, s0, -set), dir: w.dir };
  gothicWall(k, f, s1 - s0, yb, top, [{ ...win, s: win.s - s0 }], { ...st, depth: 0.12 });
  k.quad('stone', q(s0, -run, eave), q(s0, -set, yb), q(s0, -set, top), q(s0, -run, top + 0.25 * run), st.wall, 0.95); k.quad('stone', q(s1, -set, yb), q(s1, -run, eave), q(s1, -run, top + 0.25 * run), q(s1, -set, top), st.wall, 0.95);
  tiles(k, tile, q(s0 - 0.08, -set + 0.14, top + 0.05), q(s1 + 0.08, -set + 0.14, top + 0.05), q(s1 + 0.08, -run, top + 0.25 * run), q(s0 - 0.08, -run, top + 0.25 * run));
  if (k.detail < 2) k.wbox('stone', w, s0 - 0.08, s1 + 0.08, top - 0.1, top + 0.05, -set - 0.05, -set + 0.14, st.trim, 'k');
}
