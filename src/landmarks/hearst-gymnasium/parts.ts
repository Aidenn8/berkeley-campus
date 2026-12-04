/** Ornament of the Hearst Gymnasium: bronze window bays between pilasters, pedimented openings, balustrades, urns. */
import * as THREE from 'three';
import { corinthianPilaster, gaps } from '../halls/classic';
import { freeSpans } from '../wheeler-hall/kit';
import { HallKit, hash, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';

export const WALL = 0xd2c7b2;
export const TRIM = 0xd8cebb;
export const DARK = 0xb7ac97;
export const CAP = 0xddd5c4;
export const BRONZE = 0x56655a;
export const BRONZE_D = 0x3f4b44;
export const FLOOR = 3.72, MAIN = 7.15;
/** Heights of the low ranges: dado, order, cornice, parapet. */
export const LOW = { dado: 5.05, cap: 10.78, cornice: 11.5, top: 13.0 };

export const pt = (w: WallRef, out: number) => {
  const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz * out, nz = dx * out;
  return (s: number, y: number): V3 => [px + dx * s + nx, y, pz + dz * s + nz];
};
/** (u, v) of a point of a wall, `out` in front of it. */
export const at = (w: WallRef, s: number, out: number): UV => [w.p0[0] + w.dir[0] * s - w.dir[1] * out, w.p0[1] + w.dir[1] * s + w.dir[0] * out];

export const bayOpening = (s: number, y0: number): HallOpening => ({ s0: s - 1.22, s1: s + 1.22, y0, y1: LOW.cap - 0.02, depth: 0.42, lit: undefined });

/** Tall window between two pilasters: glazed below and above a bronze balcony panel, bronze balusters in front. */
export function bay(k: HallKit, w: WallRef, s: number, y0: number, floor: number): void {
  const a = s - 1.22, b = s + 1.22, D = -0.42;
  for (const e of [-1, 1]) {
    k.wbox('stone', w, s + e * 1.62 - 0.46, s + e * 1.62 + 0.46, floor - 0.3, LOW.dado, 0, 0.26, WALL, 'kb');
    if (k.detail === 1) { k.wbox('stone', w, s + e * 1.62 - 0.35, s + e * 1.62 + 0.35, LOW.dado, 10.0, 0, 0.18, TRIM, 'kbt'); k.wbox('stone', w, s + e * 1.62 - 0.45, s + e * 1.62 + 0.45, 10.0, LOW.cap, 0, 0.32, CAP, 'kt'); } else corinthianPilaster(k, w, s + e * 1.62, 0.7, LOW.dado, LOW.cap, 0.18, TRIM, CAP);
  }
  k.wbox('metal', w, a, b, 10.3, LOW.cap, D, -0.1, BRONZE, 'kt');
  k.wbox('metal', w, a - 0.06, b + 0.06, 6.55, 7.3, D, 0.1, BRONZE, 'k');
  if (k.detail === 2) return;
  for (const e of [-1, 1]) for (const [p, q] of [[7.3, 10.3], [y0, 6.55]]) {
    const [u, v] = at(w, s + e * 0.62, -0.24);
    k.box('metal', u - 0.13, u + 0.13, q - 0.75, q - 0.5, v - 0.13, v + 0.13, BRONZE);
    if (k.detail === 1) { k.column('metal', u, v, p, q, 0.07, 0.07, BRONZE, 4); continue; }
    k.column('metal', u, v, p, q - 0.95, 0.06, 0.12, BRONZE, 5);
    k.column('metal', u, v, q - 0.95, q, 0.1, 0.05, BRONZE, 4);
  }
  // casements: five panes wide, heavier posts beside the middle three
  const bar = (s0: number, s1: number, p: number, q: number, c = BRONZE_D) => k.panel('metal', w, s0, s1, p, q, D + 0.03, c);
  for (const [p, q] of [[7.3, 10.3], [y0, 6.55]]) {
    for (const d of [-0.62, 0.62]) bar(s + d - 0.05, s + d + 0.05, p, q, 0x7d8378);
    bar(a, b, p, p + 0.1); bar(a, b, q - 0.08, q);
    if (k.detail === 1) continue;
    for (const d of [-0.21, 0.21, -0.92, 0.92]) bar(s + d - 0.02, s + d + 0.02, p, q);
    const n = Math.round((q - p) / 0.45);
    for (let i = 1; i < n; i++) bar(a, b, p + ((q - p) * i) / n - 0.02, p + ((q - p) * i) / n + 0.02);
  }
  if (k.detail === 1) return;
  // fret on the head, swags on the panel
  gaps(k, w, a + 0.05, b - 0.05, 0.3, 0.55, 10.42, 10.5, -0.09, BRONZE_D);
  gaps(k, w, a + 0.2, b + 0.1, 0.3, 0.55, 10.58, 10.66, -0.09, BRONZE_D);
  k.wbox('metal', w, a - 0.12, b + 0.12, 7.22, 7.32, 0, 0.17, BRONZE, 'k');
  gaps(k, w, a, b, 0.24, 0.5, 7.08, 7.14, 0.11, BRONZE_D);
  const P = pt(w, 0.115);
  for (let i = 0; i < 4; i++) {
    const c = a + 0.3 + (i * (b - a - 0.6)) / 3;
    const g = new THREE.CircleGeometry(0.1, 7), o = P(c, 6.9);
    k.geom('metal', g, new THREE.Matrix4().makeBasis(new THREE.Vector3(w.dir[0], 0, w.dir[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-w.dir[1], 0, w.dir[0])).setPosition(...o), 0x8ba091); g.dispose();
    if (i < 3) { const d = (b - a - 0.6) / 3; for (const [x0, y, x1, z] of [[0.1, 6.98, d / 2, 6.72], [d / 2, 6.72, d - 0.1, 6.98]]) k.poly('metal', [P(c + x0, y - 0.09), P(c + x1, z - 0.09), P(c + x1, z + 0.02), P(c + x0, y + 0.02)], 0x8ba091); }
  }
}

/** Wall of the low ranges with its window bays, small windows, dado, cornice breaking forward over the pilasters, parapet. */
export function lowWall(k: HallKit, w: WallRef, len: number, y0: number, bays: number[], small: number[], o: { e0?: number; e1?: number; floor?: number; extra?: HallOpening[]; top?: boolean } = {}): void {
  const floor = o.floor ?? FLOOR, e0 = o.e0 ?? 0, e1 = o.e1 ?? 0, yb = floor + 0.1;
  const ops: HallOpening[] = [
    ...bays.map((s) => bayOpening(s, yb)),
    ...small.flatMap((s): HallOpening[] => [{ s0: s - 0.62, s1: s + 0.62, y0: 8.1, y1: 9.85, panes: [3, 4], sill: true, depth: 0.25 }, { s0: s - 0.62, s1: s + 0.62, y0: Math.max(4.6, floor + 0.9), y1: 6.2, panes: [3, 3], depth: 0.25 }]),
    ...(o.extra ?? []),
  ];
  k.wall(w, len, y0, LOW.top - 0.05, ops, { color: WALL, depth: 0.42, frameColor: BRONZE_D, litFraction: 0.5, groundShade: 0.86 });
  for (const s of bays) bay(k, w, s, yb, floor);
  if (k.detail < 2) {
    for (const [a, b] of freeSpans(0, len, LOW.dado - 0.12, LOW.dado, ops, 0.9)) k.wbox('stone', w, a, b, LOW.dado - 0.12, LOW.dado, 0, 0.1, TRIM, 'k');
    for (const [a, b] of freeSpans(0, len, floor, floor + 0.3, ops, 0.9)) k.wbox('stone', w, a, b, floor - 0.2, floor + 0.35, 0, 0.1, WALL, 'kb');
    k.wbox('stone', w, 0, len, 10.5, 10.58, 0, 0.06, TRIM, 'k');
    k.wbox('stone', w, -0.14 * e0, len + 0.14 * e1, LOW.cap, 11.05, 0, 0.14, TRIM, 'k');
    k.wbox('stone', w, -0.42 * e0, len + 0.42 * e1, 11.3, LOW.cornice, 0, 0.42, DARK, 'k');
    for (const s of bays) {
      k.wbox('stone', w, s - 2.1, s + 2.1, LOW.cap, 11.05, 0, 0.32, TRIM, 'k');
      k.wbox('stone', w, s - 2.2, s + 2.2, 11.05, 11.3, 0, 0.42, TRIM, 'k');
      k.wbox('stone', w, s - 2.35, s + 2.35, 11.3, LOW.cornice + 0.01, 0, 0.58, DARK, 'k');
    }
  }
  k.wbox('stone', w, -0.28 * e0, len + 0.28 * e1, 11.05, k.detail === 2 ? LOW.cornice : 11.3, 0, 0.28, TRIM, 'k');
  k.wbox('stone', w, -0.15 * e0, len + 0.15 * e1, LOW.top - 0.25, LOW.top, -0.35, 0.15, DARK, k.detail === 2 ? 'k' : '');
}

/** Classical balustrade along a wall line: base, balusters, rail, solid pedestals at the ends and every `pitch` metres. */
export function balustrade(k: HallKit, w: WallRef, s0: number, s1: number, y: number, h = 0.95, color = TRIM, pitch = 0, post = 0.2): void {
  const t = 0.16;
  k.wbox('stone', w, s0, s1, y, y + 0.16, -t, t, color, '');
  k.wbox('stone', w, s0, s1, y + h - 0.16, y + h, -t - 0.04, t + 0.04, color, '');
  const n = pitch ? Math.max(1, Math.round((s1 - s0) / pitch)) : 1, d = (s1 - s0) / n;
  for (let i = 0; i <= n; i++) { const c = Math.min(s1 - post, Math.max(s0 + post, s0 + i * d)); k.wbox('stone', w, c - post, c + post, y + 0.16, y + h - 0.16, -t, t, color, 'tb'); }
  if (k.detail > 0) { k.wbox('stone', w, s0, s1, y + 0.16, y + h - 0.16, -0.03, 0.03, new THREE.Color(color).multiplyScalar(0.62), 'tbe'); return; }
  for (let i = 0; i < n; i++) {
    const a = s0 + i * d + post + 0.24, b = s0 + (i + 1) * d - post - 0.24, m = Math.max(1, Math.round((b - a) / 0.4));
    for (let j = 0; j <= m; j++) {
      const [u, v] = at(w, a + ((b - a) * j) / m, 0), p = y + 0.16, q = y + h - 0.16, c = p + (q - p) * 0.36;
      k.column('stone', u, v, p, c, 0.055, 0.115, color, 4); k.column('stone', u, v, c, q, 0.115, 0.045, color, 4);
    }
  }
}

function handles(k: HallKit, u: number, v: number, y: number, turn: number, s: number, c: THREE.Color): void {
  const du = Math.cos(turn), dv = Math.sin(turn);
  for (const e of [-1, 1]) {
    const g = new THREE.TorusGeometry(0.24 * s, 0.085 * s, k.detail ? 3 : 4, k.detail ? 3 : 7, Math.PI * 1.35);
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(du * e, 0, dv * e), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-dv * e, 0, du * e));
    m.multiply(new THREE.Matrix4().makeRotationZ(-0.55)).setPosition(u + du * e * 0.72 * s, y + 2.0 * s, v + dv * e * 0.72 * s);
    k.geom('stone', g, m, c); g.dispose();
  }
}
/** Giant cast-concrete urn: foot, bulging gadrooned bowl, neck, lid with a bud, two ram's horn handles, a mask. */
export function urn(k: HallKit, u: number, v: number, y: number, turn: number, h = 2.5, color = 0xb6ab98): void {
  const s = h / 2.5, n = k.detail === 0 ? 9 : 5, c = new THREE.Color(color), lo = c.clone().multiplyScalar(0.82);
  if (k.detail) { k.lathe('stone', u, y, v, [[0.36 * s, 0], [0.22 * s, 0.4 * s], [0.78 * s, 1.35 * s], [0.74 * s, 1.75 * s], [0.6 * s, 2.0 * s], [0, 2.4 * s]], c, n); if (k.detail === 1) handles(k, u, v, y, turn, s, c); return; }
  k.box('stone', u - 0.46 * s, u + 0.46 * s, y, y + 0.14 * s, v - 0.46 * s, v + 0.46 * s, c);
  k.lathe('stone', u, y + 0.14 * s, v, [[0.42 * s, 0], [0.42 * s, 0.08 * s], [0.2 * s, 0.32 * s], [0.5 * s, 0.68 * s], [0.74 * s, 1.06 * s], [0.78 * s, 1.2 * s]], lo, n);
  k.lathe('stone', u, y + 1.34 * s, v, [[0.82 * s, 0], [0.74 * s, 0.1 * s], [0.78 * s, 0.4 * s], [0.6 * s, 0.63 * s], [0.66 * s, 0.72 * s], [0.2 * s, 0.86 * s], [0, 0.87 * s]], c, n);
  k.lathe('stone', u, y + 2.18 * s, v, [[0.06 * s, 0], [0.12 * s, 0.1 * s], [0, 0.3 * s]], c, 5);
  handles(k, u, v, y, turn, s, c);
  // masks and swags on the shoulder
  for (let i = 0; i < 2; i++) { const a = i * Math.PI + turn + Math.PI / 2; lump(k, u + Math.cos(a) * 0.69 * s, y + 1.56 * s, v + Math.sin(a) * 0.69 * s, 0.2 * s, c, 1.15); }
}

/** A rounded knob of carving. */
export function lump(k: HallKit, u: number, y: number, v: number, r: number, color: number | THREE.Color, sy = 1): void {
  const g = new THREE.SphereGeometry(r, 6, 3);
  k.geom('stone', g, new THREE.Matrix4().makeScale(1, sy, 1).setPosition(u, y, v), color); g.dispose();
}

/** Clipped hedge: short lengths of slightly different height, depth and green, with loose leaves along the top edges. */
export function hedge(k: HallKit, u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, color: number): void {
  const along = u1 - u0 > v1 - v0, L = along ? u1 - u0 : v1 - v0, n = k.detail === 2 ? 1 : Math.max(1, Math.round(L / (k.detail ? 4 : 1.1)));
  for (let i = 0; i < n; i++) {
    const h = hash(i, u0, v0), a = (L * i) / n, b = (L * (i + 1)) / n, t = (h - 0.5) * 0.12, c = new THREE.Color(color).multiplyScalar(0.84 + 0.3 * hash(i, 4, v1)), y = y1 + (hash(i, 8, u1) - 0.5) * 0.14;
    if (along) k.box('plant', u0 + a, u0 + b, y0, y, v0 + t, v1 + t, c); else k.box('plant', u0 + t, u1 + t, y0, y, v0 + a, v0 + b, c);
    if (k.detail) continue;
    for (let j = 0; j < 4; j++) {
      const q = a + ((b - a) * (j + hash(i, j))) / 4, e = j % 2, s: V3 = along ? [u0 + q, y - 0.12 + 0.12 * hash(j, i), (e ? v1 : v0) + t] : [(e ? u1 : u0) + t, y - 0.12 + 0.12 * hash(j, i), v0 + q];
      k.sprig(s, along ? [0, 0.4, e ? 1 : -1] : [e ? 1 : -1, 0.4, 0], 0.26, color, i * 9 + j);
    }
  }
}

/** Free-standing Corinthian column: moulded base, fluted shaft, two rows of leaves under the abacus. */
function order(k: HallKit, u: number, v: number, y0: number, y1: number, r: number, color: number, light: number): void {
  if (k.detail === 2) { k.column('stone', u, v, y0, y1, r, r * 0.88, color, 5); return; }
  const cap = r * 2.1, yc = y1 - cap, e = r * 1.28, a = r * 1.35;
  k.box('stone', u - e, u + e, y0, y0 + r * 0.45, v - e, v + e, color);
  if (!k.detail) k.lathe('stone', u, y0 + r * 0.45, v, [[r * 1.24, 0], [r * 1.24, r * 0.22], [r * 1.02, r * 0.5]], color, 10);
  k.column('stone', u, v, y0 + r * 0.9, yc, r, r * 0.86, color, k.detail ? 8 : 24, k.detail ? 0 : 0.07);
  k.lathe('stone', u, yc, v, [[r * 0.86, 0], [r * 0.95, cap * 0.35], [r * 1.12, cap * 0.7], [r * 1.3, cap * 0.85]], light, k.detail ? 5 : 8);
  k.box('stone', u - a, u + a, y1 - cap * 0.15, y1, v - a, v + a, light, '');
  if (k.detail) return;
  for (let i = 0; i < 12; i++) {
    const t = (i / 12) * Math.PI * 2, row = i % 2, h = yc + cap * (row ? 0.62 : 0.36), b = yc + (row ? cap * 0.3 : 0), q = r * 1.02, c = Math.cos(t), s = Math.sin(t), w = r * 0.23, o = r * 0.3;
    const P = (d: number, side: number, y: number): V3 => [u + c * (q + d) - s * side * w, y, v + s * (q + d) + c * side * w];
    k.poly('stone', [P(0.01, 1, b), P(0.01, -1, b), P(o, -0.8, h), P(o, 0.8, h)], light, 0.94);
  }
}

/** Opening with columns and a segmental pediment in the middle of each gymnasium front. Floor line of the order at `y`. */
export function pediment(k: HallKit, w: WallRef, s: number, y: number, o: { door?: boolean; rail?: boolean } = {}): void {
  const R = 1.6, top = 11.97, out = 0.95;
  for (const e of [-1, 1]) {
    const [u, v] = at(w, s + e * R, out - 0.42);
    order(k, u, v, y, top, 0.34, TRIM, CAP);
    k.wbox('stone', w, s + e * R - 0.36, s + e * R + 0.36, top, 12.95, 0, out - 0.05, TRIM, 'k');
    if (k.detail < 2) k.wbox('stone', w, s + e * 1.06 - 0.16, s + e * 1.06 + 0.16, y, top, 0, 0.3, TRIM, 'kb');
    k.wbox('stone', w, s + e * 2.52 - 0.1, s + e * 2.52 + 0.1, y, 13.2, 0, 0.12, TRIM, 'kb');
  }
  k.wbox('stone', w, s - 1.3, s + 1.3, top, 12.9, 0, 0.42, WALL, 'k');
  if (k.detail < 2) { k.wbox('stone', w, s - 1.3, s + 1.3, 12.2, 12.3, 0, 0.5, TRIM, 'k'); }
  // cornice, broken back between the columns, and the arched hood
  for (const e of [-1, 1]) k.wbox('stone', w, s + e * 1.75 - 0.6, s + e * 1.75 + 0.6, 12.95, 13.2, 0, out + 0.22, DARK, 'k');
  k.wbox('stone', w, s - 1.2, s + 1.2, 12.95, 13.1, 0, 0.6, DARK, 'k');
  const n = k.detail === 0 ? 12 : k.detail === 1 ? 8 : 4, half = 2.35, rise = 1.0, r = (half * half + rise * rise) / (2 * rise), t = Math.asin(half / r), th = 0.3;
  const A = pt(w, 0), B = pt(w, out + 0.22), T = pt(w, 0.04);
  const arc = (i: number, rr: number): UV => { const a = -t + (2 * t * i) / n; return [s + Math.sin(a) * rr, 13.2 + rise - r + Math.cos(a) * rr]; };
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [arc(i, r), arc(i + 1, r), arc(i + 1, r - th), arc(i, r - th)];
    k.quad('stone', B(...d), B(...c), B(...b), B(...a), CAP);
    k.upPoly('stone', [A(...a), A(...b), B(...b), B(...a)], DARK);
    k.poly('stone', [A(...d), A(...c), B(...c), B(...d)], DARK, 0.75);
    if (k.detail < 2 && Math.min(c[1], d[1]) > 13.1) k.quad('stone', T(d[0], 13.1), T(c[0], 13.1), T(...c), T(...d), WALL, 0.9);
  }
  // bronze screen: doors below, small panes above, two balusters
  const D = -0.42, g = y + 0.05;
  if (k.detail < 2) {
    k.wbox('metal', w, s - 1.2, s + 1.2, g + 2.25, g + 2.4, D, D + 0.14, BRONZE_D, 'k');
    k.wbox('metal', w, s - 1.2, s + 1.2, 11.45, top, D, D + 0.2, BRONZE, 'k');
    for (const d of [-0.62, 0.62]) { k.wbox('metal', w, s + d - 0.07, s + d + 0.07, g, 11.45, D, D + 0.1, BRONZE_D, 'kb'); const [u, v] = at(w, s + d, D + 0.25); if (k.detail === 0) { k.column('metal', u, v, g + 2.4, 10.6, 0.05, 0.11, BRONZE, 6); k.box('metal', u - 0.16, u + 0.16, 10.6, 10.85, v - 0.16, v + 0.16, BRONZE); k.column('metal', u, v, 10.85, 11.45, 0.1, 0.05, BRONZE, 5); } }
    for (const d of [-0.31, 0.31]) k.panel('wood', w, s + d - 0.29, s + d + 0.29, g, g + 2.25, D + 0.02, 0x54493d);
    for (const d of [-0.42, -0.2, 0.2, 0.42]) k.panel('glass', w, s + d - 0.08, s + d + 0.08, g + 0.8, g + 2.05, D + 0.04, 0xffffff);
    if (k.detail === 0) {
      for (const d of [-0.9, -0.31, 0, 0.31, 0.9]) k.panel('metal', w, s + d - 0.018, s + d + 0.018, g + 2.4, 11.45, D + 0.03, BRONZE_D);
      for (let i = 1; i < 5; i++) k.panel('metal', w, s - 1.2, s + 1.2, g + 2.4 + i * 0.43 - 0.02, g + 2.4 + i * 0.43 + 0.02, D + 0.03, BRONZE_D);
    }
  }
  if (o.rail) balustrade(k, { p0: at(w, 0, 0.55), dir: w.dir }, s - 1.2, s + 1.2, y, 0.88);
}

export const pedimentOpening = (s: number, y: number): HallOpening => ({ s0: s - 1.2, s1: s + 1.2, y0: y + 0.02, y1: 11.96, depth: 0.42, lit: true });

/** Two columns on a tall pedestal carrying a block of entablature and a carved attic block. */
export function columnPair(k: HallKit, w: WallRef, s: number, y0: number): void {
  const out = 1.15;
  k.wbox('stone', w, s - 1.0, s + 1.0, y0 - 0.4, 6.5, 0, out, WALL, 'kb');
  if (k.detail < 2) { k.wbox('stone', w, s - 1.08, s + 1.08, y0 - 0.2, y0 + 0.45, 0, out + 0.08, TRIM, 'kb'); k.wbox('stone', w, s - 1.06, s + 1.06, 6.15, 6.28, 0, out + 0.06, TRIM, 'k'); }
  k.wbox('stone', w, s - 1.2, s + 1.2, 6.5, 6.98, 0, out + 0.2, TRIM, 'k');
  for (const e of [-1, 1]) { const [u, v] = at(w, s + e * 0.46, out - 0.5); order(k, u, v, 6.98, 11.97, 0.34, TRIM, CAP); }
  k.wbox('stone', w, s - 0.95, s + 0.95, 11.97, 12.7, 0, out - 0.05, TRIM, 'k');
  k.wbox('stone', w, s - 1.2, s + 1.2, 12.95, 13.2, 0, out + 0.25, DARK, 'k');
  if (k.detail < 2) k.wbox('stone', w, s - 1.06, s + 1.06, 12.7, 12.95, 0, out + 0.1, TRIM, 'k');
  k.wbox('stone', w, s - 0.95, s + 0.95, 13.2, 15.2, 0, out - 0.1, CAP, 'k');
  k.wbox('stone', w, s - 1.12, s + 1.12, 15.2, 15.7, 0, out + 0.08, DARK, 'k');
  if (k.detail === 0) {
    gaps(k, w, s - 0.95, s + 0.95, 0.2, 0.4, 15.02, 15.16, out - 0.09, DARK);
    for (let i = 0; i < 9; i++) k.panel('stone', w, s - 0.85 + i * 0.21 - 0.04, s - 0.85 + i * 0.21 + 0.04, 13.35 + 0.25 * hash(i, s), 14.9, out - 0.09, DARK);
  }
}
