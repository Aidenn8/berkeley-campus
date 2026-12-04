/**
 * Lawrence Hall of Science: the sand-coloured concrete museum on the hill above campus. Two long faceted wings and a round
 * lobby lean together round a flat middle building with a lantern on it; north of them the octagonal plaza is the roof of
 * the offices below.
 *
 * Evidence
 * - Opened in 1968: https://en.wikipedia.org/wiki/Lawrence_Hall_of_Science
 * - Plan and every height: lidar 2021 (points up to 40 m past the edge of the game's map), OSM w24026035, aerial 2022.
 *   Over 344.8 m, the level of the plaza and of the south terrace: middle roof 5.4, ridges of the wings 8.3 to 10.4, lobby
 *   6.9 to 9, lantern 12.6, yard and slope below -11 to -4. The whole building is symmetrical about a north-south line.
 * - Leaning walls, undercut foot of the wings, canopy, slanted window bands of the offices: "2018 Lawrence hall of science
 *   Berkeley.jpg" and "LawrenceHallofScience2007.jpg" (Wikimedia Commons), Flickr photos from the plaza and the terrace.
 * Approximate: the glass front on the terrace (one close photo), the rooms under the wings, doors.
 *
 * The map ends at z -782, so the lobby's north half and the plaza stand beyond it: they are scenery without colliders.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, hash, wallAB, type HallOpening, type UV, type V3 } from '../halls/kit';

const BASE = 344.8, F = new Frame(976.5, -761.5, 0, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
const C = 0xb3a488, C_ROOF = 0xc2b69d, C_DARK = 0x94866c, GRAVEL = 0x9c9c98, PAVE = 0x8d8882, PAVE_L = 0xa59f95, FRAME = 0x5d5140, GROUND = -14;

type P3 = [u: number, v: number, y: number];
/** Eastern wing: foot of the leaning walls, and the edge of its roof with the two ends of the ridge (2nd and 6th). */
const FOOT: UV[] = [[35.6, -8.1], [29.3, -13.9], [18.6, -13.9], [8.3, 11.9], [13.3, 22.3], [14.7, 22.3], [27.3, 22.1]];
const EDGE: P3[] = [[32.2, -7.1, 6.8], [27, -11.1, 8.3], [19.9, -11.1, 6.4], [8.7, 11.5, 7.5], [13.9, 20.2, 10], [15.2, 20.2, 10.4], [24.7, 19.9, 7.8]];
const CHIN = -0.4, UNDER = -1.4;
/** Edge of the middle building's roof and canopy, and of its rooms. */
const ROOF: UV[] = [[-22.2, 25.9], [-18.7, 26.9], [-6.5, 21.5], [6.5, 21.5], [18.7, 26.9], [22.2, 25.9], [20.5, 19], [16.2, -6], [16, -16.5], [13, -20.5], [-13, -20.5], [-16, -16.5], [-16.2, -6], [-20.5, 19]];
const ROOMS: UV[] = [[-11.2, 18], [11.2, 18], [14, -2.4], [14, -17], [-14, -17], [-14, -2.4]];
const LOBBY = [0, -30.5] as const, PLAZA = -60.5, R = 40;

const ring = (a: number, b: number, c: number, d: number, v = 0): UV[] => ([[a, b], [c, d], [-c, d], [-a, b], [-a, -b], [-c, -d], [c, -d], [a, -b]] as UV[]).map(([x, z]) => [x, z + v]).reverse() as UV[];
const octagon = (r: number): UV[] => Array.from({ length: 8 }, (_, i) => [r * Math.cos((i * Math.PI) / 4), PLAZA - r * Math.sin((i * Math.PI) / 4)]);
/** The ring moved inwards by d (convex, outside on the right of its direction). */
export function inset(p: UV[], d: number): UV[] {
  const n = p.length, off = p.map((a, i): [UV, UV] => { const b = p[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), m: UV = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; return [[a[0] + m[0] * d, a[1] + m[1] * d], [b[0] - a[0], b[1] - a[1]]]; });
  return p.map((_, i) => {
    const [a, e] = off[(i + n - 1) % n], [b, f] = off[i], q = e[0] * f[1] - e[1] * f[0];
    if (Math.abs(q) < 1e-6) return b;
    const t = ((b[0] - a[0]) * f[1] - (b[1] - a[1]) * f[0]) / q;
    return [a[0] + e[0] * t, a[1] + e[1] * t];
  });
}
/** Both wings, the western one mirrored. */
const wings = (): { foot: UV[]; edge: P3[]; m: number }[] => [1, -1].map((m) => {
  const foot = FOOT.map(([u, v]): UV => [u * m, v]), edge = EDGE.map(([u, v, y]): P3 => [u * m, v, y]);
  return m > 0 ? { foot, edge, m } : { foot: foot.reverse(), edge: edge.reverse(), m };
});

/** Walls between two rings of the same corners. */
function skirt(k: HallKit, low: V3[], high: V3[], color: number): void {
  low.forEach((a, i) => { const j = (i + 1) % low.length, q: V3[] = [a, low[j], high[j], high[i]]; k.poly('stone', [q[0], q[1], q[2]], color); k.poly('stone', [q[0], q[2], q[3]], color); });
}
const up = (p: UV[], y: number): V3[] => p.map(([u, v]) => [u, y, v]);

function wing(k: HallKit, foot: UV[], edge: P3[], m: number): void {
  const E = edge.map(([u, v, y]): V3 => [u, y, v]), at = (i: number): V3 => E[m > 0 ? i : 6 - i];
  skirt(k, up(foot, CHIN), E, C);
  k.upPoly('stone', [at(0), at(1), at(5)], C_ROOF); k.upPoly('stone', [at(0), at(5), at(6)], C_ROOF);
  k.upPoly('stone', [at(1), at(2), at(3)], C_ROOF); k.upPoly('stone', [at(1), at(3), at(5)], C_ROOF); k.upPoly('stone', [at(3), at(4), at(5)], C_ROOF);
  const chin = inset(foot, 0.9), base = inset(foot, 3.1);
  skirt(k, up(chin, UNDER), up(foot, CHIN), C_DARK);
  k.hpoly('stone', chin, [], UNDER, C_DARK, true);
  skirt(k, up(base, GROUND), up(base, UNDER), C_DARK);
  // ribs across the roof
  if (k.detail < 2) for (let i = 1; i < 7; i++) {
    const t = i / 7, L = (a: V3, b: V3): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + 0.02, a[2] + (b[2] - a[2]) * t], r = L(at(1), at(5));
    k.cap(L(at(0), at(6)), r, C, 0.3, 0.1, 'stone'); k.cap(r, L(at(2), at(3)), C, 0.3, 0.1, 'stone');
  }
}

/** Glass between slim frames from post to post. */
function glazing(k: HallKit, a: UV, b: UV, y0: number, y1: number, n: number, doors: number[] = []): void {
  const { w, len } = wallAB(a, b), p = len / n;
  k.wall(w, len, y0, y1, Array.from({ length: n }, (_, i): HallOpening => ({ s0: i * p + 0.07, s1: (i + 1) * p - 0.07, y0: y0 + 0.1, y1: y1 - 0.1, depth: 0.08, panes: doors.includes(i) ? [2, 1] : [1, 1], lit: true })), { color: FRAME, frameColor: FRAME, depth: 0.08, groundShade: 1 });
  if (k.detail === 0) for (let i = 0; i < n; i++) k.wbox('metal', w, i * p + 0.07, (i + 1) * p - 0.07, doors.includes(i) ? y0 + 2.25 : y0 + 0.75, doors.includes(i) ? y0 + 2.33 : y0 + 0.83, -0.06, 0.02, FRAME, '');
}

function middle(k: HallKit): void {
  // flat roof with its rim and the undercut canopy
  k.hpoly('stone', ROOF, [], 5.4, GRAVEL);
  const lip = inset(ROOF, 0.35), back = inset(ROOF, 1.0);
  k.hpoly('stone', ROOF, [lip], 5.65, C_ROOF);
  if (k.detail < 2) skirt(k, up([...lip].reverse(), 5.4), up([...lip].reverse(), 5.65), C);
  skirt(k, up(ROOF, 4.5), up(ROOF, 5.65), C); skirt(k, up(back, 3.9), up(ROOF, 4.5), C_DARK);
  k.hpoly('stone', back, [], 3.9, C, true);
  // terrace front, sides towards the plaza
  glazing(k, ROOMS[0], ROOMS[1], 0, 3.9, 9, [4]);
  for (const [a, b] of [[ROOMS[2], ROOMS[3]], [ROOMS[4], ROOMS[5]]]) {
    const { w, len } = wallAB(a, b);
    k.wbox('stone', w, 0, len, GROUND, 1, -0.4, 0.15, C, 'b'); glazing(k, a, b, 1, 3.9, 6);
  }
  const n = wallAB(ROOMS[3], ROOMS[4]); k.wbox('stone', n.w, 0, n.len, GROUND, 3.9, -0.4, 0, C, 'bt');
  k.hpoly('paving', [[-11.3, 17.8], [11.3, 17.8], [8, 23], [-8, 23]], [], 0.03, PAVE_L);
  // lantern over the middle, and the plant room beside it
  const top = up(ring(5.3, 2.6, 2.4, 5.8), 11.7);
  skirt(k, up(ring(6.6, 3.4, 3.1, 8.2), 5.4), top, C);
  top.forEach((a, i) => k.upPoly('stone', [a, top[(i + 1) % 8], [0, 12.6, 0]], C_ROOF));
  k.box('metal', -3, 1.5, 5.4, 7, 10.5, 13.4, 0xc9c7bf);
}

function lobby(k: HallKit): void {
  const v = LOBBY[1], top = up(ring(13.8, 5, 5.7, 12.2, v), 6.9), foot = ring(15.4, 6, 6.4, 13.8, v);
  skirt(k, up(foot, 0), top, C); skirt(k, up(foot, GROUND), up(foot, 0), C);
  top.forEach((a, i) => k.upPoly('stone', [a, top[(i + 1) % 8], [0, 9, v + 1]], C_ROOF));
  // doors to the plaza in frames that widen downwards
  if (k.detail < 2) for (const [a, b] of [[[6.4, v - 13.8], [-6.4, v - 13.8]], [[15.4, v - 6], [6.4, v - 13.8]]] as [UV, UV][]) {
    const { w, len } = wallAB(a, b), c = len / 2;
    k.wbox('stone', w, c - 1.9, c + 1.9, 0, 4.1, -1.6, 0.05, C_DARK, 'b'); k.wbox('glassDark', w, c - 1.3, c + 1.3, 0, 3.4, -1, 0.09, 0x2c3436, 'b');
  }
}

/** The plaza is the roof of the offices: rows of windows between slanted bands look west over the yard. */
function plaza(k: HallKit): void {
  const O = octagon(R), n = k.detail;
  k.hpoly('paving', O, [octagon(R - 5)], 0, PAVE_L); k.hpoly('paving', octagon(R - 5), [], 0, PAVE);
  // O runs anticlockwise from the east: 3 is the north-west corner, 4 the west, 5 the south-west
  O.forEach((a, i) => {
    const b = O[(i + 1) % 8], { w, len } = wallAB(a, b), west = i === 3 || i === 4;
    if (i !== 5 && i !== 6) k.wbox('stone', w, 0, len, 0, 0.95, -0.5, 0, C, 'b');
    const rows = !west ? [] : i === 4 ? [-3.4, -6.9, -10.3] : [-3.4, -6.9], bays = 8, p = (len - 5) / bays;
    k.wall(w, len, GROUND, 0, rows.flatMap((y) => Array.from({ length: bays }, (_, j): HallOpening => ({ s0: 2.5 + j * p + 0.2, s1: 2.5 + (j + 1) * p - 0.2, y0: y, y1: y + 1.5, depth: 0.2, panes: [3, 1] }))), { color: C, frameColor: FRAME, depth: 0.2, groundShade: 0.9 });
    for (const y of west ? [0.1, ...rows] : []) {
      // slanted band: proud at its foot
      const V = (s: number, o: number, h: number): V3 => [w.p0[0] + w.dir[0] * s - w.dir[1] * o, h, w.p0[1] + w.dir[1] * s + w.dir[0] * o], h0 = y === 0.1 ? -1.8 : y - 1.9, s0 = 2.2, s1 = len - 2.2, hi = y === 0.1 ? 0.95 : y - 0.05;
      if (y !== 0.1 && h0 < -11.5) continue;
      k.quad('stone', V(s0, 0.95, h0), V(s1, 0.95, h0), V(s1, 0.05, hi), V(s0, 0.05, hi), C); k.quad('stone', V(s1, 0.95, h0), V(s0, 0.95, h0), V(s0, 0, h0), V(s1, 0, h0), C_DARK);
      if (n < 2) { k.poly('stone', [V(s1, 0, h0), V(s1, 0.05, hi), V(s1, 0.95, h0)], C); k.poly('stone', [V(s0, 0, h0), V(s0, 0.95, h0), V(s0, 0.05, hi)], C); }
    }
  });
  // raised planters on the corners with a small olive each
  O.forEach(([u, v], i) => {
    if (i === 6) return;
    const d = [u / R, (v - PLAZA) / R], c: UV = [u - d[0] * 1.2, v - d[1] * 1.2], q: UV[] = ring(2.9, 1.3, 1.3, 2.9).map(([a, b]) => [a + c[0], b + c[1]]);
    skirt(k, up(inset(q, -0.4), i === 3 || i === 4 || i === 5 ? GROUND : -1), up(q, 1.7), C); k.hpoly('stone', q, [], 1.7, 0x6b5a45);
    k.bush(c[0], c[1], 3.3, 2 + hash(i, 5) * 0.6, [0x6f7d52, 0x5f7048][i % 2], 0.8);
  });
  // fountain
  const f = (r: number): UV[] => octagon(r); k.hpoly('stone', f(6.4), [f(5.7)], 0.45, C_ROOF); skirt(k, up(f(6.4), 0), up(f(6.4), 0.45), C); k.hpoly('stone', f(5.7), [], 0.3, 0x5fb0b4);
  k.hpoly('stone', f(2.2), [], 0.8, C); skirt(k, up(f(2.2), 0.3), up(f(2.2), 0.8), C);
}

const lawrence: Landmark = {
  id: 'lawrence-hall',
  name: 'Lawrence Hall of Science',
  replaces: ['w24026035'],
  views: [
    { name: 'Lawrence Hall from the terrace', pos: at3(-6, 2.2, 62), target: at3(0, 4.5, 0) },
    { name: 'Lawrence Hall from the slope', pos: at3(-66, 1.5, 24), target: at3(-14, 1, -10) },
    { name: 'Lawrence Hall from above', pos: at3(-62, 34, 66), target: at3(0, 0, -22) },
  ],
  build(ctx: LandmarkCtx) {
    const W = wings();
    const lod = buildLevels('lawrence-hall', F, 45, hallMaterials(ctx), (k) => { for (const w of W) wing(k, w.foot, w.edge, w.m); middle(k); lobby(k); plaza(k); }, 60, 160);
    const s = new Solids(ctx, new HallKit(F));
    for (const w of W) { s.prism(w.foot, UNDER, 7.2); s.prism(inset(w.foot, 3.1), GROUND, UNDER); s.prism(w.edge.map(([u, v]): UV => [u, v]), 7.2, 8); }
    s.prism(ROOMS, GROUND, 4); s.prism(ROOF, 3.9, 5.5); s.prism(ring(6, 3, 2.8, 7), 5.4, 11.8);
    s.prism(ring(15, 5.7, 6.2, 13.4, LOBBY[1]), GROUND, 7.5); s.prism(octagon(R), GROUND, 0);
    return lod;
  },
};
export default lawrence;
