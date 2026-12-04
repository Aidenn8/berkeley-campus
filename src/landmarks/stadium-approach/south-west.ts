/** Piedmont side: the stairs up from the street, the little plaza, and the long stone front of the Simpson Center under the stadium's terrace. */
import { ashlar } from '../halls/classic';
import { Frame, HallKit, Solids, hash, lettering, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { along, smooth, thin, tube } from '../newer/parts';
import { parapet, tint } from '../north/parts';
import { climb, even, lay, offset, stop, type Ground, type Run } from './parts';

const BASE = 119;
/** World axes: u east, v south. */
export const SW = new Frame(520, 190, 0, BASE);
const W = (x: number, z: number): UV => [x - 520, z - 190], line = (p: [number, number][]): UV[] => p.map(([x, z]) => W(x, z));

const CONC = 0xc6c2b8, STEP = 0xbfbbb1, PAVE = 0xc3c0b8, RAIL = 0x3a3e40, STONE = 0xd9ccb4, JOINT = 0xb0a188, DARK = 0x3b3e40, LOUVRE = 0x4a4e51, ROOF = 0xb4b0a6, MARBLE = 0xe3dfd5, BRONZE = 0x5b4a35;

/** Lidar: the four flights up from Piedmont, each turned a little more to the east. */
export const UP: Run[] = [
  { p: W(499.2, 206), deg: -30.3, s0: 0, s1: 3.72, h0: 113.95, h1: 115.32, n: 9 }, { p: W(505.8, 200.8), deg: -28.6, s0: -1.22, s1: 3.13, h0: 115.42, h1: 116.88, n: 10 },
  { p: W(511.6, 198), deg: -23.6, s0: -0.2, s1: 4.13, h0: 116.95, h1: 118.42, n: 10 }, { p: W(518.3, 195.3), deg: -20.6, s0: 0.03, s1: 4.2, h0: 118.47, h1: 119.95, n: 10 },
].map((r) => ({ ...r, h0: r.h0 - BASE, h1: r.h1 - BASE }));
/** Lidar: seven short flights of four risers along the entrance wall, up to the stadium's south gates. */
export const ALONG: Run[] = [[6.3, 7.9, 120.32, 120.89], [10.4, 11.8, 120.94, 121.45], [14.3, 15.9, 121.47, 122.03], [18.9, 20.3, 122.08, 122.62], [22.9, 24.4, 122.67, 123.2], [27.4, 28.8, 123.26, 123.79], [31.2, 32.7, 123.81, 124.35]]
  .map(([s0, s1, h0, h1]) => ({ p: W(536, 194), deg: 29.25, s0, s1, h0: h0 - BASE, h1: h1 - BASE, n: 4 }));
const T = new Frame(511, 198, (-25 * Math.PI) / 180, 0), turned = (p: UV[]): UV[] => p.map(([u, v]) => W(T.x(u, v), T.z(u, v)));
const LEFT = turned([[-16, -5.5], [-10, -5], [-5.5, -3.6], [-3, -2.2], [1, -1.9], [4.5, -2.6], [9, -3.6], [12.5, -5]]), RIGHT = turned([[-14, 7.5], [-9, 5], [-6, 2.8], [-2, 2.1], [2, 2.6], [6, 4.2], [10, 5], [14, 5.6], [18, 6.5]]);

/** Walls from OpenStreetMap; the curved one's face a little further out than its line, where the ground in front is level. */
const FRONT = offset(smooth(line([[481, 112], [482.2, 119.3], [486.3, 130.2], [491.4, 140.8], [497, 150.1], [507.1, 165.3], [515.8, 174.6], [526, 184.8]]), 3), 0.9);
const ENTRY = offset(line([[532.8, 184.6], [543.7, 193.7], [560.6, 204.7], [569, 209.9]]), 0.8), E0 = ENTRY[0];
const END = FRONT[FRONT.length - 1];
/** South side of the stairs along the wall. */
const OUTER = line([[538.1, 198], [562.5, 211.7], [565, 213.1]]);
/** The last twenty metres of the walk along the curved wall belong to the plaza. */
const LAST = FRONT.slice(-8);
const PLAZA: UV[] = [...offset(LAST, 3.4).slice(0, -2), ...line([[518.9, 184.8], [519.7, 188.6], [521.2, 190.6]]), LEFT[7], ...turned([[14, 0.3], [14.6, 5.7]]), ...line([[529.4, 199.4], [536, 199.4], [540.35, 199.4], [542.6, 195.2]]), ENTRY[1], E0, ...LAST.slice().reverse()];
const ROOF0 = 123.85 - BASE, ROOF1 = 124.42 - BASE, TOP = 125.32 - BASE, DOOR = 6.5, DOORW = 2.1;
const STEPS = new Frame(...ALONG[0].p, (ALONG[0].deg * Math.PI) / 180, 0);
/** Level of the walk along the curved wall (lidar), of the plaza and of the stairs along the entrance wall. */
const WALK: [number, number][] = [[-30, 119.45], [-25, 119.65], [-18, 119.85], [-12, 119.92], [-9, 120], [-5, 120.22], [0, 120.28]];
const floorAt = (u: number, v: number): number => {
  if (u < 12.8 && v < 0) { let i = 1; while (i + 1 < WALK.length && v > WALK[i][0]) i++; const [[a, h], [b, e]] = [WALK[i - 1], WALK[i]]; return h + (e - h) * Math.max(0, Math.min(1, (v - a) / (b - a))) - BASE; }
  const s = STEPS.uv(u, v)[0]; let h = 120.29 - BASE; for (const f of ALONG) if (s > f.s0) h = f.h0 + (f.h1 - f.h0) * Math.min(1, (s - f.s0) / (f.s1 - f.s0)); return h;
};
/** Strip along the foot of the walls where the survey's metre cells slur the wall into the ground: the model has it level, as it is. */
const PART = (a: UV, b: UV, t: number): UV => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const WALLS: UV[] = [...LAST, E0, ENTRY[1], PART(ENTRY[1], ENTRY[2], 0.2)], ring = (a: number, b: number): UV[] => [...offset(WALLS, -a), ...offset(WALLS, b).reverse()];
export const FOOT: UV[] = ring(0, 1.7);
const WIDE = ring(2.6, 1.7);
/** Where the drawn terrain is left out: narrower beside the stairs. */
export const CUT: UV[] = (() => { const w = [...LAST, E0, PART(E0, ENTRY[1], 0.74), ENTRY[1], PART(ENTRY[1], ENTRY[2], 0.34)], o = [2.5, 1.3, 0.9].map((d) => offset(w, d)), n = w.length; return [...offset(w, -1.1), ...w.map((_, i) => o[Math.max(0, i - n + 3)][i]).reverse()]; })();
export const footHeight = (x: number, z: number): number => BASE + floorAt(...W(x, z));
export const inside = (r: UV[], u: number, v: number): boolean => { let on = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > v !== r[j][1] > v && u < ((r[j][0] - r[i][0]) * (v - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on; return on; };
const SEAT: UV = W(523.4, 187.7);


/** Curved wall of coursed stone; behind it the flat roof with dark louvres, then the kerb and the glass rail of the terrace. */
function front(k: HallKit, g: Ground): void {
  const p = thin(FRONT, [1, 2, 4][k.detail]), back = offset(p, -5.1), far = k.detail === 2;
  const P = (q: UV, h: number): V3 => [q[0], h, q[1]];
  for (let i = 0; i + 1 < p.length; i++) {
    const { w, len } = wallAB(p[i], p[i + 1]), y = Math.min(g(...along(w, 0, 0.1)), g(...along(w, len, 0.1))) - 0.4;
    k.panel('stone', w, 0, len, y, ROOF0, 0, STONE, 0.94 + 0.1 * hash(i, 7)); masonry(k, w, 0, len, y + 0.3, ROOF0, []);
    k.wbox('stone', w, 0, len, ROOF0, ROOF0 + 0.06, -0.45, 0.03, tint(STONE, 1.04), 'k');
    const on = (t: number, s: number): V3 => { const a = along(w, len * s, -0.3), b: UV = [back[i][0] + (back[i + 1][0] - back[i][0]) * s, back[i][1] + (back[i + 1][1] - back[i][1]) * s]; return [a[0] + (b[0] - a[0]) * t, ROOF0 + (ROOF1 - ROOF0) * t + 0.03, a[1] + (b[1] - a[1]) * t]; };
    k.upPoly('stone', [on(0, 0), on(1, 0), on(1, 1), on(0, 1)], ROOF);
    if (i % 4 < 3 || far) { // louvres over the rooms below
      const up = (v: V3, h: number): V3 => [v[0], v[1] + h, v[2]]; k.upPoly('stone', [up(on(0.2, 0.03), 0.05), up(on(0.9, 0.03), 0.05), up(on(0.9, 0.97), 0.05), up(on(0.2, 0.97), 0.05)], LOUVRE);
      if (k.detail === 0) for (let j = 1; j < 9; j++) { const s = j / 9; k.upPoly('stone', [up(on(0.21, s - 0.02), 0.09), up(on(0.89, s - 0.02), 0.09), up(on(0.89, s + 0.02), 0.09), up(on(0.21, s + 0.02), 0.09)], 0x7c8183); }
    }
    const b = wallAB(back[i], back[i + 1]); k.wbox('stone', b.w, 0, b.len, ROOF1 - 0.4, TOP, -0.35, 0, CONC, ''); glassRail(k, b.w, b.len);
    if (i === 0) k.quad('stone', P(p[0], y), P(back[0], y), P(back[0], ROOF1), P(p[0], ROOF0), STONE, 0.9), k.quad('stone', P(back[0], y), P(p[0], y), P(p[0], ROOF0), P(back[0], ROOF1), STONE, 0.9);
  }
}
/** Courses of split stone of different heights. */
function masonry(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number, holes: { s0: number; s1: number; y0: number; y1: number }[]): void {
  ashlar(k, w, s0, s1, y0, y1, 0.31, 0.95, holes, JOINT);
  if (k.detail > 0) return;
  for (let y = y0, j = 0; y < y1 - 0.31; y += 0.31, j++) for (let s = s0 + hash(j, w.p0[0]) * 2; s < s1 - 0.9; s += 1.3 + 2 * hash(j, s)) if (!holes.some((h) => s + 0.9 > h.s0 && s < h.s1 && y + 0.31 > h.y0 && y < h.y1)) k.panel('stone', w, s, s + 0.9, y, y + 0.31, 0.003, STONE, hash(s, j) > 0.5 ? 1.07 : 0.88);
}
/** The panes themselves are clear: shoe, clamps and top rail. */
function glassRail(k: HallKit, w: WallRef, len: number): void {
  if (k.detail === 2) return;
  const at = (s: number, h: number): V3 => { const [u, v] = along(w, s, -0.12); return [u, TOP + h, v]; };
  tube(k, at(0, 1.02), at(len, 1.02), 0.022, 4, 0x9aa0a1); if (k.detail) return;
  const n = Math.max(1, Math.round(len / 1.5)); for (let i = 0; i < n; i++) tube(k, at((len * i) / n, 0), at((len * i) / n, 1.02), 0.011, 3, 0xaeb9b8);
}

function entrance(k: HallKit, g: Ground): void {
  const floor = 120.26 - BASE;
  // the end of the low roof: a block of stone, then a glazed front under a dark beam
  { const { w, len } = wallAB(END, E0), a = 1.5, b = len - 0.05;
    k.panel('stone', w, 0, a, floor - 0.6, ROOF0, 0, STONE); masonry(k, w, 0, a, floor - 0.1, ROOF0, []); k.wbox('stone', w, 0, len, ROOF0 - 0.02, ROOF0 + 0.08, -4, 0.02, ROOF, 'b');
    k.panel('stone', w, a, b, floor - 0.6, ROOF0, -0.16, DARK); k.wbox('stone', w, a, len, ROOF0 - 0.75, ROOF0 - 0.04, -0.16, 0.06, 0x54585a, 'k'); k.alwaysLit = 'mixed'; const n = 4; for (let i = 0; i < n; i++) k.panel('glass', w, a + ((b - a) * i) / n + 0.04, a + ((b - a) * (i + 1)) / n - 0.04, floor + 0.12, ROOF0 - 0.8, -0.13, 0xffffff); k.alwaysLit = false;
    if (k.detail < 2) for (const h of [0.9, 1.75]) k.wbox('stone', w, a, b, floor + h, floor + h + 0.05, -0.14, -0.1, DARK, 'k'); }
  for (let i = 0; i + 1 < ENTRY.length; i++) {
    const { w, len } = wallAB(ENTRY[i], ENTRY[i + 1]), y = Math.min(g(...along(w, 0, 0.1)), g(...along(w, len, 0.1)), floor + 2) - 0.6, hole = i === 0 ? [{ s0: DOOR - DOORW, s1: DOOR + DOORW, y0: floor, y1: floor + 3.3 }] : [];
    k.wall(w, len, y, TOP, hole.map((h) => ({ ...h, fill: 'none' as const, depth: 0.5 })), { color: STONE, depth: 0.5 }); masonry(k, w, 0, len, Math.max(y, floor - 0.1), TOP, hole);
    k.wbox('stone', w, 0, len, TOP, TOP + 0.07, -0.5, 0.04, CONC, ''); glassRail(k, { p0: along(w, 0, -0.2), dir: w.dir }, len);
    if (i) { if (k.detail < 2) for (let s = 2; s < len; s += 4.5) { const [a, b] = along(w, s, 0); k.wbox('metal', w, s - 0.22, s + 0.22, g(a, b) + 2.4, g(a, b) + 2.5, 0, 0.12, DARK, 'k'); } continue; }
    doors(k, w, floor);
  }
}
function doors(k: HallKit, w: WallRef, y: number): void {
  const a = DOOR - DOORW, b = DOOR + DOORW, far = k.detail === 2;
  k.alwaysLit = true; k.panel('glass', w, a + 0.1, b - 0.1, y + 0.05, y + 3.2, -0.42, 0xffffff); k.alwaysLit = false;
  k.wbox('metal', w, a, b, y + 3.16, y + 3.3, -0.45, 0.05, DARK, 'k');
  if (far) return;
  for (const s of [a + 0.06, a + 1.1, b - 1.1, b - 0.06]) k.wbox('metal', w, s - 0.06, s + 0.06, y, y + 3.2, -0.4, -0.02, DARK, 'bk');
  if (k.detail === 0) for (const [p, q] of [[a + 0.12, a + 1.04], [b - 1.04, b - 0.12]]) { for (let s = p; s <= q; s += 0.115) k.wbox('metal', w, s - 0.02, s + 0.02, y + 0.1, y + 2.6, -0.14, -0.1, 0x55595b, 'bkt'); for (const h of [0.1, 1.2, 2.55]) k.wbox('metal', w, p, q, y + h, y + h + 0.06, -0.15, -0.09, 0x55595b, 'k'); }
  if (k.detail === 0) { lettering(k, w, DOOR, y + 3.98, 'SIMPSON CENTER', 0.34, 0x53483a, 0.06, 0.14); lettering(k, w, DOOR, y + 3.56, 'FOR STUDENT-ATHLETE HIGH PERFORMANCE', 0.17, 0x53483a, 0.06, 0.13); }
  for (const s of [a - 0.75, b + 0.75]) k.wbox('metal', w, s - 0.2, s + 0.2, y + 2.3, y + 2.42, 0, 0.14, DARK, 'k');
}

/** Round seat of two marble arcs round the bronze of the coach, with the dedication stone beside it. */
const ARCS: [number, number][] = [[100, 198], [272, 378]];
function seat(k: HallKit, e: Ground): void {
  const y = e(...SEAT) + 0.04, n = [10, 5, 3][k.detail];
  for (const [a, b] of ARCS) for (let i = 0; i < n; i++) {
    const P = (j: number, r: number): UV => { const t = ((a + ((b - a) * j) / n) * Math.PI) / 180; return [SEAT[0] + Math.cos(t) * r, SEAT[1] + Math.sin(t) * r]; }, q = (p: UV, h: number): V3 => [p[0], h, p[1]], [a0, a1, b0, b1] = [P(i, 2), P(i, 2.45), P(i + 1, 2), P(i + 1, 2.45)];
    k.upPoly('stone', [q(a0, y + 0.46), q(a1, y + 0.46), q(b1, y + 0.46), q(b0, y + 0.46)], MARBLE); k.quad('stone', q(a0, y - 0.3), q(b0, y - 0.3), q(b0, y + 0.46), q(a0, y + 0.46), MARBLE, 0.9); k.quad('stone', q(b1, y - 0.3), q(a1, y - 0.3), q(a1, y + 0.46), q(b1, y + 0.46), MARBLE, 0.9);
    if (i === 0) k.quad('stone', q(a1, y - 0.3), q(a0, y - 0.3), q(a0, y + 0.46), q(a1, y + 0.46), MARBLE, 0.85); if (i === n - 1) k.quad('stone', q(b0, y - 0.3), q(b1, y - 0.3), q(b1, y + 0.46), q(b0, y + 0.46), MARBLE, 0.85);
  }
  const r = W(521.1, 184.9), h = e(...r); k.bush(r[0], r[1], h + 0.12, 0.42, 0xa39a8a, 0.75); if (k.detail === 0) k.sub(r[0], r[1], -25, () => k.box('stone', -0.2, 0.2, h + 0.36, h + 0.45, -0.14, 0.14, BRONZE, 'b'));
}

/** Low cheeks beside the stairs. */
function cheeks(put: (p: UV[], bottom: number[], top: number[], th: number) => void, g: Ground): void {
  const top = (p: UV): number => Math.max(...UP.map((r) => { const a = (r.deg * Math.PI) / 180, s = (p[0] - r.p[0]) * Math.cos(a) + (p[1] - r.p[1]) * Math.sin(a), t = Math.max(0, Math.min(1, (s - r.s0) / (r.s1 - r.s0))); return s < r.s0 - 0.01 ? -9 : r.h0 + (r.h1 - r.h0) * t; }), UP[0].h0);
  for (const [e, o] of [[LEFT, -0.16], [RIGHT, 0.16]] as const) { const p = offset(smooth(e.slice(1, o < 0 ? 8 : 8), 1.6), o); put(p, p.map((q) => Math.min(top(q), g(...q)) - 0.5), p.map((q) => Math.max(top(q), g(...q)) + 0.2), 0.3); }
  const o = smooth(OUTER, 1.6), r = (q: UV): number => floorAt(...q);
  put(o, o.map((q) => Math.min(r(q), g(...q)) - 0.5), o.map((q) => Math.max(r(q), g(...q)) + 0.18), 0.28);
  // plinth at the foot of the wall, up the stairs
  const w = smooth([PART(ENTRY[1], ENTRY[2], 0.16), ENTRY[2], ENTRY[3]], 1.6), m = offset(w, 0.2); put(m, m.map((q) => r(q) - 0.5), m.map((q) => r(q) + 0.36), 0.4);
}

export function southWest(k: HallKit, raw: Ground): void {
  const g: Ground = (u, v) => (inside(WIDE, u, v) ? floorAt(u, v) : raw(u, v));
  const e = even(g), cell = [1.25, 1.25, 2.5][k.detail];
  lay(k, 'paving', PLAZA, (u, v) => e(u, v) + 0.04, cell, PAVE);
  climb(k, UP, LEFT, RIGHT, 0.07, STEP, CONC, [0.1, 0.5, 0.9], RAIL); climb(k, ALONG, ENTRY, OUTER, 0.05, STEP, CONC, [0.06, 0.94], RAIL);
  cheeks((p, b, t, th) => parapet(k, p, b, t, th, CONC), g);
  front(k, g); entrance(k, g); seat(k, e);
}

export function southWestSolids(s: Solids, walk: HallKit, raw: Ground): void {
  const g: Ground = (u, v) => (inside(WIDE, u, v) ? floorAt(u, v) : raw(u, v));
  const e = even(g); lay(walk, 'tile', PLAZA, (u, v) => e(u, v) + 0.04, 2.5, 0xffffff);
  climb(walk, UP, LEFT, RIGHT, 0.07, 0, 0, [], 0, walk); climb(walk, ALONG, ENTRY, OUTER, 0.05, 0, 0, [], 0, walk);
  cheeks((p, b, t, th) => parapet(walk, p, b, t, th, 0, undefined, s), g);
  const f = thin(FRONT, 2), b = offset(f, -5.1), m = offset(f, -0.3);
  for (let i = 0; i + 1 < f.length; i++) { s.prism([f[i], f[i + 1], m[i + 1], m[i]], Math.min(g(...f[i]), g(...f[i + 1])) - 0.5, ROOF0 + 0.05); walk.upPoly('tile', [[m[i][0], ROOF0, m[i][1]], [m[i + 1][0], ROOF0, m[i + 1][1]], [b[i + 1][0], ROOF1, b[i + 1][1]], [b[i][0], ROOF1, b[i][1]]], 0xffffff); }
  const inner = offset(ENTRY, -0.5); for (let i = 0; i + 1 < ENTRY.length; i++) s.prism([ENTRY[i], ENTRY[i + 1], inner[i + 1], inner[i]], 119.6 - BASE, TOP + 1.05, { walkableTop: false });
  s.prism([END, E0, [E0[0], E0[1] - 0.5], [END[0], END[1] - 0.5]], 119.6 - BASE, ROOF0 + 0.05);
  stop(s, b.map((q) => [q[0], TOP, q[1]] as V3), 1.05);
  const y = e(...SEAT); for (const [a, c] of ARCS) for (let i = 0; i < 4; i++) { const P = (j: number, r: number): UV => { const t = ((a + ((c - a) * j) / 4) * Math.PI) / 180; return [SEAT[0] + Math.cos(t) * r, SEAT[1] + Math.sin(t) * r]; }; s.prism([P(i, 2), P(i, 2.45), P(i + 1, 2.45), P(i + 1, 2)], y - 0.3, y + 0.5); }
}
