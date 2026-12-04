/** Elevations of the Haas School: tan scored plaster below, brown board-marked walls, a cream batten storey under the eaves. */
import * as THREE from 'three';
import { HallKit, centres, hash, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { Face, archBand, crown, crownWall, tint, type Band, type Joints, type Wing } from '../north/parts';

export const C = {
  base: 0xb5a891, mid: 0x7d746a, cream: 0xc3b799, trim: 0x4d545c, teal: 0x417f76, roof: 0xa09e9b, gutter: 0x594840, pale: 0xd8cbb0, conc: 0xb2a792,
  step: 0xcabdab, metal: 0xb4bcc1, rail: 0x3f4b50,
};
const BLOCK: Joints = { pitch: 0.82, block: 1.7, dark: 0.76 }, BOARD: Joints = { pitch: 0.5, dark: 0.74, w: 0.028 }, BATTEN: Joints = { pitch: 0.55, dir: 'v', dark: 0.82, w: 0.05 };

export interface Style {
  /** Top of the tan base; none = brown to the ground. */
  base?: number;
  /** Depth of the cream storey under the eaves; 0 = none. */
  cream?: number;
  pitch?: number;
  /** Window centres, instead of an even spacing. */
  at?: number[];
  /** Rows to leave out: attic, upper (brown), lower (brown), big (base), foot (base). */
  skip?: string;
  /** Windows per group. */
  n?: number;
  bare?: boolean;
}

export type Ground = (u: number, v: number) => number;

/** One elevation between two corners (outside on the right of travel seen from below, as `wallAB`). */
export function elevation(k: HallKit, wings: Wing[], a: UV, b: UV, g: Ground, st: Style = {}, extra?: (f: Face, top: number) => void): void {
  const { w, len } = wallAB(a, b), c = crown(wings, a, b), top = c.top, base = st.base ?? 9.75, cream = st.cream ?? 3.0, bands: Band[] = [];
  if (top < 1) return;
  const gAt = (s: number) => g(a[0] + w.dir[0] * s, a[1] + w.dir[1] * s), low = Math.min(gAt(0), gAt(len / 2), gAt(len)) - 0.6;
  const yc = cream ? top - cream : top;
  if (base > low + 0.5) bands.push({ y0: low, y1: Math.min(base, top), color: C.base, joints: BLOCK, depth: 0.35 });
  if (yc > base + 0.3) bands.push({ y0: Math.max(low, base), y1: yc, color: C.mid, joints: BOARD });
  if (cream) bands.push({ y0: Math.max(yc, base, low), y1: top, color: C.cream, joints: BATTEN });
  const f = new Face(k, w, len, bands.filter((q) => q.y1 > q.y0 + 0.05), { frame: C.teal, trim: C.trim, ground: gAt, blinds: 0.22, blindColor: 0xbfc4ba });
  const skip = st.skip ?? '', pitch = st.pitch ?? 5.0, n = Math.max(1, Math.floor((len - 1.2) / pitch)), mids = st.at ?? (len < 3 ? [] : centres(n, len / 2, Math.min(pitch * 1.15, (len - 0.6) / n)));
  const m = st.n ?? 2;
  if (!st.bare) for (const s of mids) {
    if (cream && !skip.includes('a')) f.group(s, m, 1.1, 0.2, top - 2.45, top - 0.55, { panes: [2, 2], t: 0.24 });
    // brown storeys: the two windows of a group joined by a panelled apron
    const hi = yc - base;
    if (hi > 5.2 && !skip.includes('u')) f.group(s, m, 1.2, 0.2, yc - 2.35, yc - 0.6, { panes: [2, 3], below: yc - 3.15 });
    if (hi > 2.4 && !skip.includes('l')) f.group(s, m, 1.2, 0.2, base + 0.45, base + 2.2, { panes: [2, 3] });
    if (base > 6 && !skip.includes('b')) f.group(s, 1, 3.1, 0, base - 3.9, base - 1.05, { panes: [5, 3], t: 0, sill: C.pale });
    if (base > 6 && !skip.includes('f')) f.group(s, 1, 3.1, 0, base - 8.1, base - 5.0, { panes: [5, 3], t: 0, sill: C.pale });
  }
  extra?.(f, top);
  f.done();
  crownWall(k, w, c, cream ? C.cream : C.mid, cream ? BATTEN : undefined);
  if (base > low + 0.5 && base < top - 0.4) k.wbox('stone', w, -0.05, len + 0.05, base - 0.02, base + 0.2, 0, 0.1, C.pale, 'k');
  if (cream && yc > base + 0.3) k.wbox('stone', w, -0.04, len + 0.04, yc - 0.06, yc + 0.08, 0, 0.07, C.trim, 'k');
  if (k.detail < 2) {
    if (cream) for (const s of mids) for (const e of [-1, 1]) bracket(k, w, s + e * (m * 0.65 + 0.35), top);
    if (k.detail === 0 && len > 6) for (const s of [0.35, len - 0.35]) k.wbox('stone', w, s - 0.06, s + 0.06, low + 0.4, top - 0.1, 0.02, 0.14, C.gutter, 'ktb');
  }
}

/** Cream scroll under the eaves. */
export function bracket(k: HallKit, w: WallRef, s: number, top: number, h = 0.8, out = 0.6): void {
  k.wbox('stone', w, s - 0.13, s + 0.13, top - h * 0.45, top, 0, out, C.pale, 'k');
  k.wbox('stone', w, s - 0.13, s + 0.13, top - h, top - h * 0.45, 0, out * 0.45, C.pale, 'k');
}

/** Tall glazed bay standing out of a wall on a dark box. */
export function oriel(k: HallKit, w: WallRef, s: number, y0: number, y1: number, half = 1.9, out = 1.0): void {
  const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx, q = (a: number, o: number): UV => [px + dx * (s + a) + nx * o, pz + dz * (s + a) + nz * o];
  const p = [q(-half, 0), q(-half * 0.55, out), q(half * 0.55, out), q(half, 0)], rows = Math.round((y1 - y0) / 0.95);
  k.panel('stone', w, s - half - 0.45, s + half + 0.45, y0 - 0.6, y1 + 0.5, 0.03, C.trim);
  for (let i = 0; i < 3; i++) {
    const { w: f, len } = wallAB(p[i], p[i + 1]);
    k.wall(f, len, y0 - 0.5, y1 + 0.15, [{ s0: 0.12, s1: len - 0.12, y0, y1, panes: [i === 1 ? 3 : 2, rows], depth: 0.08, lit: true }], { color: C.teal, depth: 0.08, frameColor: C.teal, groundShade: 1 });
  }
  const ring = p as UV[], up = (y: number, c: number, down = false) => { const v = ring.map((r) => [r[0], y, r[1]] as V3); if (down) k.poly('stone', v, c, 0.7); else k.upPoly('stone', v, c); };
  up(y1 + 0.15, C.trim); up(y0 - 0.5, C.trim, true);
}

/** The link over the Fisher Gate, in its own frame: a storey with three windows a side over a hall with an arch in each mouth. */
export const LINK_OPEN = 5.75, LINK_CEIL = 9.0, ARCH = { yc: 3.2, r: 3.6, R: 5.05 };
export function link(k: HallKit, wings: Wing[], half: number): void {
  const T = 3.45;
  for (const side of [1, -1]) {
    const a: UV = side > 0 ? [-half, T] : [half, -T], b: UV = side > 0 ? [half, T] : [-half, -T], { w, len } = wallAB(a, b), c = crown(wings, a, b), top = 12.9, m = len / 2;
    const f = new Face(k, w, len, [{ y0: LINK_CEIL, y1: 9.75, color: C.base }, { y0: 9.75, y1: top, color: C.base }], { frame: C.teal, depth: 0.15, blinds: 0.1 });
    for (const e of [-1, 1]) f.group(m + e * 4.15, 1, 3.5, 0, 10.0, 12.35, { panes: [6, 3], t: 0, lit: true });
    f.done(); void c;
    k.wbox('stone', w, 0, len, 9.65, 9.85, 0, 0.1, C.pale, 'k');
    // piers of the opening and the wall beside it
    for (const [s0, s1] of [[0, m - LINK_OPEN], [m + LINK_OPEN, len]]) k.wall({ p0: [w.p0[0] + w.dir[0] * s0, w.p0[1]], dir: w.dir }, s1 - s0, -0.6, LINK_CEIL, [], { color: C.base, groundShade: 1 });
    // projecting bay over the arch on a deep keystone
    const bay: WallRef = { p0: [w.p0[0] + w.dir[0] * (m - 1.95), w.p0[1] - w.dir[1] + w.dir[0] * 1.0], dir: w.dir };
    k.wall(bay, 3.9, 10.0, 12.9, [{ s0: 0.15, s1: 3.75, y0: 10.25, y1: 12.3, panes: [6, 3], depth: 0.08, lit: true }], { color: C.teal, depth: 0.08, frameColor: C.teal, groundShade: 1 });
    for (const s of [0, 3.78]) k.wbox('stone', bay, s, s + 0.12, 10.0, 12.9, -1.0, -0.001, C.teal, 'b');
    k.wbox('stone', bay, -0.15, 4.05, 8.75, 10.05, -1.1, 0.18, C.pale, '');
    for (const s of [0.75, 3.15]) { k.wbox('stone', bay, s - 0.3, s + 0.3, 8.1, 8.75, -1.0, -0.05, C.pale, ''); if (k.detail === 0) k.wbox('stone', bay, s - 0.3, s + 0.3, 7.75, 8.1, -1.0, -0.5, C.pale, ''); }
    archBand(k, { p0: [w.p0[0], w.p0[1] + w.dir[0] * 0.15], dir: w.dir }, m, -0.6, ARCH.yc, ARCH.r, ARCH.R, 1.4, C.base);
    // raised moulding on the ring
    if (k.detail < 2) archBand(k, { p0: [w.p0[0], w.p0[1] + w.dir[0] * 0.24], dir: w.dir }, m, 0.9, ARCH.yc, ARCH.r + 0.75, ARCH.R - 0.12, 0.1, tint(C.base, 1.06));
  }
  // sides and ceiling of the passage, with a bench-height plinth
  for (const e of [-1, 1]) {
    const w: WallRef = e > 0 ? { p0: [LINK_OPEN, -T], dir: [0, 1] } : { p0: [-LINK_OPEN, T], dir: [0, -1] };
    k.wall(w, 2 * T, -0.6, LINK_CEIL, [{ s0: 2.4, s1: 4.5, y0: 1.0, y1: 4.0, panes: [2, 3], depth: 0.2, lit: true }, { s0: 1.4, s1: 5.5, y0: 5.4, y1: 8.2, panes: [4, 3], depth: 0.2, lit: true }], { color: C.base, depth: 0.2, frameColor: C.teal, groundShade: 1 });
  }
  k.quad('stone', [-LINK_OPEN, LINK_CEIL, T], [-LINK_OPEN, LINK_CEIL, -T], [LINK_OPEN, LINK_CEIL, -T], [LINK_OPEN, LINK_CEIL, T], tint(C.base, 0.85));
}

/** Louvred cupola with a metal hip. */
export function cupola(k: HallKit, u: number, v: number, y0: number, eave: number, h = 2.3): void {
  k.box('stone', u - h, u + h, y0, eave, v - h, v + h, C.trim);
  if (k.detail < 2) for (const w of [{ p0: [u - h, v + h], dir: [1, 0] }, { p0: [u + h, v + h], dir: [0, -1] }, { p0: [u + h, v - h], dir: [-1, 0] }, { p0: [u - h, v - h], dir: [0, 1] }] as WallRef[]) for (const s of [0.3, h + 0.12]) {
    k.panel('stone', w, s, s + h - 0.42, eave - 2.0, eave - 0.25, 0.02, 0x4d6a66);
    if (k.detail === 0) for (let y = eave - 1.9; y < eave - 0.3; y += 0.2) k.panel('stone', w, s, s + h - 0.42, y, y + 0.07, 0.03, 0x2f4341);
  }
  const o = h + 0.35, t = eave + (o * 0.5), q: V3[] = [[u - o, eave, v - o], [u + o, eave, v - o], [u + o, eave, v + o], [u - o, eave, v + o]];
  k.box('stone', u - o, u + o, eave - 0.18, eave, v - o, v + o, C.trim, '');
  for (let i = 0; i < 4; i++) k.upPoly('stone', [q[i], q[(i + 1) % 4], [u, t, v]], C.metal, i % 2 ? 0.95 : 1.03);
  if (k.detail < 2) k.column('stone', u, v, t - 0.1, t + 0.5, 0.12, 0.08, C.metal, 6);
}

/** Pairs of skylights in a strip on a roof plane. */
export function skylights(k: HallKit, pts: UV[], w: number, y: (u: number, v: number) => number, n: number, along: 'u' | 'v'): void {
  const [[u0, v0], [u1, v1]] = pts as [UV, UV];
  if (k.detail === 2) { k.upPoly('stone', [[u0, y(u0, v0) + 0.06, v0], [u1, y(u1, v0) + 0.06, v0], [u1, y(u1, v1) + 0.06, v1], [u0, y(u0, v1) + 0.06, v1]], 0x6f7f82); return; }
  k.upPoly('stone', [[u0, y(u0, v0) + 0.06, v0], [u1, y(u1, v0) + 0.06, v0], [u1, y(u1, v1) + 0.06, v1], [u0, y(u0, v1) + 0.06, v1]], 0x8f9a9b);
  const L = along === 'v' ? v1 - v0 : u1 - u0, p = L / n;
  for (let i = 0; i < n; i++) for (const j of [0, 1]) {
    const a = i * p + 0.12, b = (i + 1) * p - 0.12, c = j * (w / 2) + 0.12, d = (j + 1) * (w / 2) - 0.12;
    const q = (s: number, t: number): V3 => { const U = along === 'v' ? u0 + t : u0 + s, V = along === 'v' ? v0 + s : v0 + t; return [U, y(U, V) + 0.09, V]; };
    k.upPoly('glass', [q(a, c), q(b, c), q(b, d), q(a, d)], 0xffffff);
  }
}

/** Ivy over a band of wall: leaf clumps scattered between two radii of an arch. */
export function ivy(k: HallKit, w: WallRef, sc: number, yc: number, r: number, R: number, out: number): void {
  const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx, n = k.detail === 0 ? 620 : k.detail === 1 ? 110 : 0;
  if (k.detail === 2) { archBand(k, w, sc, yc, yc, r + 0.2, R, 0.02, 0x3c552b); return; }
  for (let i = 0; i < n; i++) {
    const a = hash(i, 1) * Math.PI, q = r + 0.35 + (R + 0.35 - r) * Math.sqrt(hash(i, 2)) * (0.75 + 0.3 * Math.sin(a)), s = sc + Math.cos(a) * q, y = yc + Math.sin(a) * q, c = new THREE.Color(hash(i, 5) < 0.3 ? 0x4f6a2e : 0x37502a);
    k.sprig([px + dx * s + nx * out, y, pz + dz * s + nz * out], [nx, 0.1, nz], k.detail === 0 ? 0.42 : 0.95, c.getHex(), i);
  }
}
