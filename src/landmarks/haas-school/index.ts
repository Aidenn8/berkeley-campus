/**
 * Haas School of Business (Charles Moore with Moore Ruble Yudell, 1995): Cheit Hall, the Student Services Building and
 * the Gerson Bakar Faculty Building round a courtyard that climbs from 109.6 m to a terrace at 118 m, the Fisher Gate
 * arch under the link on the west and the ivy-covered Cronk Gate arch on the east. Chou Hall is its own module.
 *
 * Evidence
 * - Plan: OSM w32224838, w32224854, w1371942534, w1037015080 and the 2022 aerial; frame turned 4.9 degrees.
 * - Roofs, eaves, terraces: 0.5 m lidar surface of 2021, see roofs.ts.
 * - Elevations, colours, arches: Commons "Haas School of Business west entrance", "... central courtyard", "William &
 *   Janet Cronk Eastern Gate", "Barbara & Gerson Bakar Faculty Building", photos by others on Flickr (the dormer to the
 *   east, the stair to the gate), the school's own campus page and the campus access guide's entrance photos. Arch sizes
 *   are scaled from the west entrance photo against the eaves (outer ring 10.1 m, opening 7.2 m).
 * - Architect and date: Berkeleyan, 10 May 1995.
 * Approximate: the south and north-east backs, seen only from above, carry the windows of the sides that are photographed;
 * the stairs on the garden's south side; the sculpture by the stair is left out.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, lampPost, lettering, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { archBand, at, flight, layRoof, parapet, roofAt, roofSolids, type RoofStyle } from '../north/parts';
import { sheet } from '../north/flat';
import { CHEIT, CUPOLAS, FACULTY, GALLERY, LINK, LINK_HALF, PAVILION, SERVICES, faces } from './roofs';
import { ARCH, C, LINK_CEIL, LINK_OPEN, cupola, elevation, ivy, link, oriel, skylights, type Ground, type Style } from './walls';

const BASE = 108.71;
const F = new Frame(364, 32, (-4.9 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
/** The link's own frame. */
const LK = { u: -34.2, v: 11.7, deg: 47.8 };
const COURT = 0.9, TERRACE = 9.25, MID = 5.2;

type Run = [a: UV, b: UV, st?: Style];

function services(k: HallKit, g: Ground): void {
  const W: Run[] = [
    // courtyard side, west to east in reverse (north walls run east to west)
    [[36.2, 24.6], [18.3, 24.6], { base: 9.75, skip: 'bf', pitch: 4.2 }],
    [[18.3, 24.6], [16.2, 22], { bare: true, cream: 0 }],
    [[16.2, 22], [-8, 22], { cream: 0, at: [], bare: true }],
    [[-8, 22], [-11.6, 17.7], { cream: 0, bare: true }],
    [[-11.6, 17.7], [-19.9, 17.6], { base: 9.75, cream: 2.6, skip: 'ulf', pitch: 4 }],
    [[-19.9, 17.6], [-22, 15.9], { base: 9.75, cream: 2.6, bare: true }],
    [[-22, 15.9], [-27, 15.9], { base: 9.75, cream: 2.6, skip: 'ulf' }],
    // west front towards the steps
    [[-32.6, 20.2], [-32.6, 38.8], { base: 1.3, cream: 3.2, pitch: 5.6 }],
    // south
    [[-32.6, 38.8], [-12.6, 38.8], { base: 4.2, cream: 3.0, pitch: 5.2 }],
    [[-12.6, 38.8], [-12.6, 47], { base: 4.2, cream: 3.0 }],
    [[-12.6, 47], [0.1, 47], { base: 4.2, cream: 3.0, pitch: 4.6 }],
    [[0.1, 47], [0.1, 44.1], { base: 4.2, bare: true }],
    [[0.1, 44.1], [16.4, 44.1], { base: 4.2, cream: 3.0, pitch: 5 }],
    [[16.4, 44.1], [16.4, 48], { base: 4.2, bare: true }],
    [[16.4, 48], [58.8, 48], { base: 7.4, cream: 2.9, pitch: 4.6 }],
    [[58.8, 48], [58.8, 39], { base: 9.3, cream: 0, pitch: 4.4 }],
    [[58.8, 39], [54.6, 39], { base: 9.3, cream: 0, bare: true }],
    [[54.6, 39], [54.6, 33.1], { base: 9.3, cream: 0, pitch: 4.6 }],
    [[54.6, 33.1], [36.2, 33.1], { base: 9.0, cream: 0, pitch: 4.5 }],
    [[36.2, 33.1], [36.2, 24.6], { base: 9.0, cream: 0, at: [] }],
  ];
  for (const [a, b, st] of W) {
    const plain = a[0] === 16.2 && b[0] === -8, east = a[0] === 36.2 && b[0] === 36.2, gateSide = a[0] === 36.2 && b[0] === 18.3;
    elevation(k, SERVICES, a, b, g, st, (f) => {
      if (plain) {
        // three tall bays over the garden, big windows in the base below them (photo from the garden, looking east)
        for (const s of [3.6, 12.2, 20.4]) { f.then((w) => oriel(k, w, s, 10.4, 15.9)); f.group(s, 1, 3.0, 0, 5.6, 8.9, { panes: [4, 4], t: 0.2 }); f.group(s, 1, 3.0, 0, 2.0, 4.6, { panes: [4, 3], t: 0.2 }); }
        for (const s of [7.9, 16.4]) f.group(s, 1, 1.2, 0, 11, 13, { panes: [2, 3] });
      }
      if (east) { // beside the gable over the bicycle path
        f.group(5.0, 2, 1.45, 0.24, 11.6, 14.9, { panes: [2, 4], t: 0.3, below: 10.4 });
        f.group(1.2, 1, 1.3, 0, 12, 14.3, { panes: [2, 3], t: 0.3, below: 10.6 });
        f.then((w) => { // pair of windows following the gable
        const P = (s: number, y: number, o: number): V3 => [w.p0[0] + o, y, w.p0[1] - s];
        for (const e of [-1, 1]) for (const [m, q, o, c] of [['stone', 0.12, 0.04, C.trim], ['glass', 0, 0.07, 0xffffff]] as const) {
          const a = 5 + e * 0.16, b = 5 + e * 1.62, r = [P(a - e * q, 15.3 - q, o), P(b + e * q, 15.3 - q, o), P(b + e * q, 16.75 + q, o), P(a - e * q, 17.75 + q, o)];
          k.poly(m, e > 0 ? r : r.reverse(), c);
        }
      });
      }
      if (gateSide) f.then((w) => lettering(k, w, 12, 12.35, 'STUDENT SERVICES', 0.24, C.trim, 0.03));
    });
  }
  // gable windows of the dormers
  for (const u of [26.2, 35.2, 44.3]) {
    const w: WallRef = { p0: [u - 2.8, 48.06], dir: [1, 0] };
    k.panel('stone', w, 0.7, 4.9, 12.6, 16.4, 0.02, C.trim);
    for (const s of [1.5, 2.95]) k.panel('glass', w, s - 0.45, s + 0.95, 12.9, 16.1, 0.05, 0xffffff);
  }
  layRoof(k, SERVICES, faces.services, ROOF);
  for (const [u, v] of CUPOLAS) cupola(k, u, v, 22, 26.6);
  skylights(k, [[-31.9, 20.6], [-29.3, 37.8]], 2.6, (u, v) => roofAt(SERVICES, u, v) ?? 14, 8, 'v');
}

function faculty(k: HallKit, g: Ground): void {
  const W: Run[] = [
    [[-17.4, -5.5], [18.9, -5.5], { at: [17.6, 22.6, 27.6, 32.8] }],
    [[18.9, -5.5], [18.9, 10.1], { pitch: 4.8 }],
    [[18.9, 10.1], [54.3, 10.1], { pitch: 4.8 }],
    [[54.3, 10.1], [54.3, 0.3], { pitch: 4.4 }],
    [[54.3, 0.3], [48.8, 0.3], {}],
    [[48.8, 0.3], [48.8, -4.2], { bare: true }],
    [[48.8, -4.2], [35.5, -4.2], { pitch: 4.4 }],
    [[35.5, -4.2], [35.5, -23.5], { pitch: 4.6 }],
    [[35.5, -23.5], [29.9, -23.5], {}],
    [[29.9, -23.5], [29.9, -25.1], { bare: true }],
    [[29.9, -25.1], [17.1, -25.1], { pitch: 4.4 }],
    [[17.1, -25.1], [17.1, -23.5], { bare: true }],
    [[17.1, -23.5], [7.9, -23.5], { pitch: 4.6 }],
    [[7.9, -23.5], [1.1, -30.3], { pitch: 4.4 }],
    [[1.1, -30.3], [1.1, -55.1], { pitch: 4.8 }],
    [[1.1, -55.1], [-6.1, -55.1], {}],
    [[-6.1, -55.1], [-6.1, -52.4], { bare: true }],
    [[-6.1, -52.4], [-17.4, -52.4], { pitch: 4.8 }],
    [[-17.4, -52.4], [-17.4, -50], { bare: true }],
    [[-17.4, -49.8], [-20.1, -49.8], { bare: true }],
    [[-20.1, -49.8], [-20.1, -41.6], {}],
    [[-20.1, -41.6], [-17.4, -41.6], { bare: true }],
    [[-17.4, -41.6], [-17.4, -5.5], { pitch: 5.0 }],
  ];
  // the range east of the arch is cut by the terrace: rows below the ground drop out by themselves
  for (const [a, b, st] of W) elevation(k, FACULTY, a, b, g, { ...st, cream: 3.0 });
  layRoof(k, FACULTY, faces.faculty, ROOF);
  // louvred box across the corner of the ridges
  k.sub(-5.2, -17.2, 47, () => {
    k.box('stone', -4, 4, 24, 28.2, -1.9, 1.9, C.trim);
    if (k.detail < 2) for (const s of [1, -1]) { const w: WallRef = s > 0 ? { p0: [-4, 1.9], dir: [1, 0] } : { p0: [4, -1.9], dir: [-1, 0] }; for (let i = 0; i < 4; i++) k.panel('stone', w, 0.25 + i * 1.95, 1.9 + i * 1.95, 26, 27.9, 0.02, 0x4d6a66); }
    for (const s of [1, -1]) k.upPoly('stone', [[-4.4, 28.2, s * 2.3], [4.4, 28.2, s * 2.3], [4.4, 29.0, 0], [-4.4, 29.0, 0]], C.metal, s > 0 ? 1.02 : 0.94);
    for (const e of [-1, 1]) k.poly('stone', e > 0 ? [[4.4, 28.2, 2.3], [4.4, 28.2, -2.3], [4.4, 29, 0]] : [[-4.4, 28.2, -2.3], [-4.4, 28.2, 2.3], [-4.4, 29, 0]], C.metal, 0.85);
  });
  skylights(k, [[-13.6, -32], [-11.8, -7.5]], 1.8, (u, v) => roofAt(FACULTY, u, v) ?? 20, 10, 'v');
  skylights(k, [[20.6, -4.6], [22.2, 1.8]], 1.6, (u, v) => roofAt(FACULTY, u, v) ?? 20, 3, 'v');

  // ---- glazed range along the quad: piers with teal doors and windows between them under a low roof
  layRoof(k, GALLERY, faces.gallery, ROOF);
  const G: [UV, UV][] = [[[-29.6, -50.2], [-29.6, -39.8]], [[-29.6, -39.8], [-26.2, -36.2]], [[-26.2, -36.2], [-24.1, -36.2]], [[-24.1, -36.2], [-24.1, -29.6]], [[-24.1, -29.6], [-21.9, -29.6]], [[-21.9, -29.6], [-21.9, -16]], [[-17.4, -54], [-27, -54]], [[-27, -54], [-29.6, -50.2]]];
  for (const [a, b] of G) {
    const { w, len } = wallAB(a, b), top = (roofAt(GALLERY, a[0] + 0.1, (a[1] + b[1]) / 2) ?? 4.4) - 0.25, gr = g((a[0] + b[0]) / 2 - 1.5, (a[1] + b[1]) / 2), n = Math.max(1, Math.round(len / 3.4)), p = len / n;
    const north = a[1] < -53 && b[1] < -53;
    k.wall(w, len, gr - 0.6, north ? top + 2.2 : top, len < 3 ? [] : Array.from({ length: n }, (_, i) => ({ s0: i * p + 0.4, s1: (i + 1) * p - 0.4, y0: gr + 0.05, y1: Math.min(top - 0.5, gr + 5.2), panes: [4, 4] as [number, number], depth: 0.35, lit: i % 2 === 0 })), { color: C.base, depth: 0.35, frameColor: C.teal, groundShade: 1 });
    if (top > 6) k.wbox('stone', w, 0, len, gr + 3.1, gr + 3.35, -0.3, -0.05, C.base, '');
  }
  pavilion(k);
}

/** Portal pavilion between the two courtyards: giant piers, small square windows under the eaves, doors two storeys high. */
function pavilion(k: HallKit): void {
  layRoof(k, PAVILION, faces.pavilion, ROOF);
  const gr = COURT, runs: [UV, UV, number][] = [[[-21.5, -16], [-21.5, -6.3], 4], [[-21.5, -6.3], [-16.2, -0.5], 3], [[-16.2, -0.5], [-8.2, -0.5], 0], [[-8.2, -0.5], [-2.4, -4.8], 1]];
  runs.forEach(([a, b, bays], i) => {
    const { w, len } = wallAB(a, b), top = 11.55;
    if (bays >= 3) {
      const p = (len - 0.5) / bays, ops = Array.from({ length: bays }, (_, j) => j).flatMap((j) => {
        const s0 = 0.25 + j * p + 0.36, s1 = 0.25 + (j + 1) * p - 0.36, door = i === 1 ? j === 1 : j % 2 === 1;
        return [{ s0, s1, y0: gr + 0.04, y1: 5.6, panes: [door ? 4 : 2, 4] as [number, number], lit: true, depth: 0.9 }, { s0, s1, y0: 6.1, y1: 8.7, panes: [3, 2] as [number, number], depth: 0.9, lit: j % 2 === 0 }, { s0: s0 + 0.1, s1: s1 - 0.1, y0: 9.5, y1: 10.9, panes: [2, 2] as [number, number], depth: 0.5 }];
      });
      k.wall(w, len, gr - 0.8, top, ops, { color: C.base, depth: 0.9, frameColor: C.teal, groundShade: 1 });
      for (let j = 0; j <= bays; j++) k.wbox('stone', w, 0.25 + j * p - 0.36, 0.25 + j * p + 0.36, gr - 0.8, 9.1, 0, 0.35, C.base, 'kb');
      k.wbox('stone', w, 0, len, 9.05, 9.3, 0, 0.4, C.pale, 'k');
      if (i === 1) lettering(k, { p0: w.p0, dir: w.dir }, len / 2, 5.75, 'FACULTY BUILDING', 0.11, C.trim, 0.02);
    } else {
      const ops = i === 2 ? [{ s0: 5.2, s1: 7.4, y0: gr + 0.3, y1: 5.2, panes: [3, 5] as [number, number], lit: true }, { s0: 5.2, s1: 7.2, y0: 6.4, y1: 8.6, panes: [3, 3] as [number, number] }, { s0: 2.2, s1: 3.6, y0: 9.4, y1: 10.8, panes: [2, 2] as [number, number] }] : [{ s0: 1.6, s1: 5.2, y0: 2.8, y1: 8.2, panes: [4, 6] as [number, number], lit: true }];
      k.wall(w, len, gr - 0.8, 9.2, ops.filter((o) => o.y1 < 9), { color: C.base, depth: 0.3, frameColor: C.teal, groundShade: 1 });
      k.wall(w, len, 9.2, top, ops.filter((o) => o.y0 > 9.2), { color: C.mid, depth: 0.3, frameColor: C.teal, groundShade: 1 });
      k.wbox('stone', w, 0, len, 9.1, 9.3, 0, 0.1, C.pale, 'k');
    }
  });
}

function cheit(k: HallKit, g: Ground): void {
  const upper: Style = { base: -9, cream: 3.0, skip: 'ulbf', pitch: 4.4 };
  const W: Run[] = [
    [[-58.2, 9.5], [-43.1, 9.5], { base: 1.3, cream: 3.2, pitch: 3.9, skip: 'ul' }],
    [[-43.1, 9.5], [-37.5, 3.9], { base: 9.75, cream: 2.9, skip: 'ulf', pitch: 4 }],
    [[-37.5, 3.9], [-37.5, 0.4], { base: 9.75, cream: 2.9, bare: true }],
    [[-37.5, 0.4], [-41.2, -3.3], { base: 9.75, cream: 2.9, bare: true }],
    [[-41.2, -3.3], [-45, -3.3], { base: 9.75, cream: 2.9, bare: true }],
    [[-45, -3.3], [-45, -15.4], upper],
    [[-41.7, -15.4], [-41.7, -28.1], { base: 3.9, cream: 0, pitch: 4.4 }],
    [[-41.7, -28.1], [-61.3, -28.1], { base: 3.9, cream: 0, pitch: 4.6, skip: 'u' }],
    [[-62.3, -28.1], [-62.3, -15.6], { base: 0.4, cream: 0, pitch: 4.4 }],
    [[-58.2, -15.6], [-58.2, 9.5], upper],
  ];
  for (const [a, b, st] of W) {
    const tower = st && st.bare && a[0] > -42;
    elevation(k, CHEIT, a, b, g, st, (f, top) => {
      if (!tower) return;
      const n = f.len > 4.5 ? 3 : 2; // slit windows the height of the stair
      f.group(f.len / 2, n, 0.85, 0.35, 1.7, 8.9, { panes: [1, 6], t: 0, lit: true, depth: 0.4 });
      f.group(f.len / 2, 2, 1.2, 0.3, top - 2.5, top - 0.5, { panes: [2, 3], t: 0.35, lit: true });
    });
  }
  layRoof(k, CHEIT, faces.cheit, ROOF);
  // gable over the lean-to
  k.wall({ p0: [-44.6, -26.6], dir: [-1, 0] }, 14, 10.5, 12.6, [], { color: C.cream, groundShade: 1 });
  k.poly('stone', [[-44.6, 12.5, -26.6], [-58.4, 12.5, -26.6], [-51.5, 17.5, -26.6]], C.cream);
  // lower storeys in front of the gallery floors (east: balcony over the doors, west: ledge)
  const body = (u: number, v0: number, v1: number, east: boolean) => {
    const a: UV = east ? [u, v1] : [u, v0], b: UV = east ? [u, v0] : [u, v1], { w, len } = wallAB(a, b), n = 3, p = len / n, gr = g(u + (east ? 1 : -1), (v0 + v1) / 2);
    const lo = gr - 0.6;
    k.wall(w, len, lo, 4.0, Array.from({ length: n }, (_, i) => ({ s0: i * p + 0.45, s1: (i + 1) * p - 0.45, y0: gr + 0.04, y1: 3.7, panes: [6, 3] as [number, number], depth: 0.7, lit: true })), { color: C.base, depth: 0.7, frameColor: C.teal, groundShade: 1 });
    const f = { s: (i: number) => (i + 0.5) * p };
    k.wall(w, len, 4.0, 9.6, Array.from({ length: n }, (_, i) => [-1, 0, 1].map((j) => ({ s0: f.s(i) + j * 1.15 - 0.5, s1: f.s(i) + j * 1.15 + 0.5, y0: 6.0, y1: 8.3, panes: [2, 3] as [number, number] }))).flat(), { color: C.mid, depth: 0.15, frameColor: C.teal, blinds: 0.2, groundShade: 1 });
    for (let i = 0; i < n; i++) { const s = f.s(i); for (const [y0, y1] of [[8.3, 8.6], [4.7, 6.0]]) k.panel('stone', w, s - 1.95, s + 1.95, y0, y1, 0.03, C.trim); for (const d of [-1.95, -0.65, 0.5, 1.65]) k.panel('stone', w, s + d, s + d + (Math.abs(d) > 1.5 ? 0.3 : 0.15), 6.0, 8.3, 0.03, C.trim); k.wbox('stone', w, s - 1.9, s + 1.9, 5.88, 6.02, 0, 0.16, C.pale, 'k'); }
    for (let i = 0; i <= n; i++) { const s = Math.min(len - 0.3, Math.max(0.3, i * p)); k.wbox('stone', w, s - 0.3, s + 0.3, 3.6, 4.5, 0, 0.5, C.pale, 'k'); }
    k.wbox('stone', w, 0, len, 9.5, 9.75, 0, 0.1, C.pale, 'k');
    k.lattice(w, 0, len, 9.75, 0.85, -0.1, C.teal, 1.2);
    const inner = east ? -45 : -58.2;
    k.hpoly('stone', east ? [[inner, v1], [u, v1], [u, v0], [inner, v0]] : [[u, v1], [inner, v1], [inner, v0], [u, v0]], [], 9.1, C.conc);
    for (const v of [v0, v1]) k.wall(v === v1 ? { p0: [Math.min(u, inner), v], dir: [1, 0] } : { p0: [Math.max(u, inner), v], dir: [-1, 0] }, Math.abs(u - inner), lo, 9.6, [], { color: C.mid, groundShade: 1 });
  };
  body(-41.7, -15.2, -3.4, true);
  body(-61.4, -15.4, 3.2, false);
  k.box('stone', -61.4, -58.2, -1.5, 5.6, 3.2, 9.6, C.base);
  // lecture room
  const P: UV[] = [[-42.9, -28.6], [-42.9, -35.8], [-45.4, -38.5], [-49.2, -38.5], [-51.7, -35.7], [-51.7, -31.8], [-49.2, -29.2], [-49.2, -28.2]];
  for (let i = 0; i + 1 < P.length; i++) elevation(k, CHEIT, P[i], P[i + 1], g, { base: -1.5, cream: 0, bare: true });
  // rows of skylights
  skylights(k, [[-57.4, -14], [-55.6, 3]], 1.8, (u, v) => roofAt(CHEIT, u, v) ?? 14, 7, 'v');
}

const ROOF: RoofStyle = { color: C.roof, lay: 'shingle', pitch: 0.66, fascia: 0.26, fasciaColor: C.gutter, soffitColor: 0x8f8573 };

// ---- gate, stairs, terrace
const CRONK = { u0: 24.4, u1: 30.2, v0: 10.6, v1: 24.2, sc: 17.3, yc: TERRACE + 2.5, r: 3.75, R: 5.5 };

function cronk(k: HallKit): void {
  const { u0, u1, v0, v1, sc, yc, r, R } = CRONK, g = TERRACE;
  const faces2: WallRef[] = [{ p0: [u1 - 0.7, v1], dir: [0, -1] }, { p0: [u0 + 0.7, v0], dir: [0, 1] }], len = v1 - v0;
  faces2.forEach((w, i) => {
    const s = i === 0 ? v1 - sc : sc - v0;
    archBand(k, w, s, g - 1, yc, r, R, 1.5, C.base);
    k.wbox('stone', w, 0, len, 16.7, 17.6, -0.6, 0, C.base, '');
    for (const a of [0, len - 1.0]) k.wbox('stone', w, a, a + 1.0, g - 1, 16.7, -0.6, 0, C.base, 'b');
    // screen in the opening: two posts, lintel with the school's name, balustrade over it
    const q: WallRef = { p0: [w.p0[0] + (i === 0 ? -0.5 : 0.5), w.p0[1]], dir: w.dir };
    if (i === 0) {
      for (const d of [-1.55, 1.55]) { k.wbox('stone', q, s + d - 0.28, s + d + 0.28, g - 0.2, g + 4.6, -0.6, 0, C.base, 'b'); k.lathe('stone', q.p0[0] - 0.3, g + 4.75, q.p0[1] + q.dir[1] * (s + d), [[0.06, 0], [0.12, 0.15], [0.36, 0.42], [0.36, 0.48], [0, 0.48]], C.rail, 10); k.wbox('stone', q, s + d - 0.16, s + d + 0.16, g + 2.1, g + 2.75, 0, 0.3, C.pale, 'k'); }
      k.wbox('stone', q, s - r + 0.05, s + r - 0.05, g + 2.55, g + 2.95, -0.5, -0.05, C.base, '');
      lettering(k, q, s, g + 2.66, 'WALTER A. HAAS SCHOOL OF BUSINESS', 0.145, C.trim, -0.03);
      if (k.detail < 2) {
        k.lattice(q, s - 1.27, s + 1.27, g + 2.95, 1.0, -0.2, C.rail, 0.16);
        for (const e of [-1, 1]) for (let j = 0; j < 6; j++) { const c = s + e * (2.05 + j * 0.27); k.wbox('stone', q, c - 0.07, c + 0.07, g + 2.95, g + 3.8, -0.3, -0.15, C.base, 'bt'); }
        for (const e of [-1, 1]) k.wbox('stone', q, s + Math.min(e * 1.83, e * (r - 0.2)), s + Math.max(e * 1.83, e * (r - 0.2)), g + 3.8, g + 3.92, -0.35, -0.1, C.base, '');
      }
      ivy(k, w, s, yc, r, R, 0.03);
    }
  });
  // beams and the metal roof
  for (const v of [v0 + 0.5, v1 - 0.5]) k.box('stone', u0 + 0.8, u1 - 0.8, 16.7, 17.6, v - 0.4, v + 0.4, C.base, '');
  const top = 18.75, m = (u0 + u1) / 2;
  for (const s of [-1, 1]) {
    const e = s < 0 ? u0 - 0.1 : u1 + 0.1;
    k.upPoly('stone', [[e, 17.75, v0 + 0.3], [e, 17.75, v1 - 0.3], [m, top, v1 - 0.3], [m, top, v0 + 0.3]], C.metal, s < 0 ? 1.04 : 0.97);
    if (k.detail === 0) for (let v = v0 + 0.6; v < v1 - 0.4; v += 0.55) k.upPoly('stone', [[e, 17.8, v], [e, 17.8, v + 0.05], [m, top + 0.05, v + 0.05], [m, top + 0.05, v]], C.metal, 0.82);
    k.quad('stone', s > 0 ? [e, 17.5, v1 - 0.3] : [e, 17.5, v0 + 0.3], s > 0 ? [e, 17.5, v0 + 0.3] : [e, 17.5, v1 - 0.3], s > 0 ? [e, 17.77, v0 + 0.3] : [e, 17.77, v1 - 0.3], s > 0 ? [e, 17.77, v1 - 0.3] : [e, 17.77, v0 + 0.3], C.gutter);
  }
  k.quad('stone', [u0, 17.5, v1 - 0.3], [u0, 17.5, v0 + 0.3], [u1, 17.5, v0 + 0.3], [u1, 17.5, v1 - 0.3], C.base, 0.75);
}

/** Curved rail wall round the upper terrace, from the photo and the aerial. */
const CURVE: UV[] = [[13.2, -0.2], [14.6, 0.9], [15.9, 2.8], [16.7, 5.4], [17.2, 8.4], [17.4, 11.2], [17.3, 13.4], [18.0, 15.2]];
const DECK: UV[][] = [
  [[18.9, 10.1], [24.5, 10.1], [40, 10.1], [40, 24.6], [18.9, 24.6]],
  [[13.2, -5.4], [18.9, -5.4], [18.9, 10.1], [17.4, 10.1], [16.7, 5.4], [14.6, 0.9], [13.2, -0.2]],
  [[17.4, 10.1], [18.9, 10.1], [18.9, 16.2], [18.2, 16.2], [17.3, 13.4]],
];

function grounds(k: HallKit, ctx: LandmarkCtx, g: Ground, solids?: Solids): void {
  const col = 0xb3a493;
  // ---- upper terrace on its retaining walls
  for (const p of DECK) {
    if (solids) { solids.prism(p, 3, TERRACE); continue; }
    k.hpoly('paving', orient(p), [], TERRACE, col);
  }
  const down = (u: number, v: number) => Math.min(g(u, v), MID) - 0.6;
  parapet(k, CURVE, CURVE.map(([u, v]) => down(u, v)), CURVE.map(() => TERRACE + 1.0), 0.3, C.pale, C.pale, solids);
  if (!solids) for (const [a, b] of [[[18.0, 15.2], [18.9, 20.2]], [[12.2, -5.4], [13.2, -0.2]]] as [UV, UV][]) { const { w, len } = wallAB(a, b); k.wall(w, len, 2, TERRACE, [], { color: C.pale, groundShade: 1 }); }
  // ---- stair from the gate terrace down to the garden level, along the south building
  flight(k, [[7.6, 21.8], [7.6, 18.6]], [[18.9, 21.8], [18.9, 18.6]], MID - 1.2, TERRACE, 32, C.step, solids);
  for (const v of [18.4]) parapet(k, [[18.9, v], [7.4, v]], [3, 2.5], [TERRACE + 1.0, MID - 0.2], 0.3, C.pale, C.pale, solids);
  // ---- broad stair along the Faculty Building, courtyard to the mid level
  flight(k, [[-2.6, -0.9], [-2.6, -5.0]], [[1.4, -0.9], [1.4, -5.0]], COURT, 2.65, 11, C.step, solids);
  flight(k, [[4.0, -0.9], [4.0, -5.0]], [[8.0, -0.9], [8.0, -5.0]], 2.65, 4.4, 11, C.step, solids);
  flight(k, [[9.6, -0.9], [9.6, -5.0]], [[13.2, -0.9], [13.2, -5.0]], 4.4, TERRACE - 0.0, 27, C.step, solids);
  for (const [a, b, y] of [[1.4, 4.0, 2.65], [8.0, 9.6, 4.4]]) if (solids) solids.box(a, b, -5.2, -0.9, 0, y); else k.box('stone', a, b, 0, y, -5.2, -0.9, C.step, 'b');
  parapet(k, [[-5.6, 4.6], [-2.6, -0.4], [1.4, -0.6], [4.0, -0.6], [8.0, -0.6], [9.6, -0.6], [13.2, -0.4]], [0.2, 0.2, 0.4, 1, 1.5, 2, 2.5], [COURT + 0.9, COURT + 1.0, 3.65, 3.65, 5.4, 5.4, TERRACE + 1.0], 0.3, C.pale, C.pale, solids);
  // ---- Fisher Gate: platform and three flights to the street, landings between them (heights, edges and walls from the lidar; no wall down the top one)
  const sub = (fn: () => void) => k.sub(LK.u, LK.v, LK.deg, fn);
  sub(() => {
    const top = COURT + 0.02, up = -0.49, lo = -1.86, street = -3.0;
    const floor = (ring: UV[], y: number) => { if (solids) solids.prism(ring, -4, y); else k.hpoly('paving', orient(ring), [], y + 0.02, 0xb9ae9d); };
    floor([[-5.7, -6], [5.7, -6], [5.2, 4.4], [4.2, 8.4], [-3, 8.4], [-5.2, 4.4]], top); floor([[-3.2, 12.4], [4.5, 12.4], [5.1, 17], [-3.5, 16.1]], up); floor([[-4.7, 20.4], [5.5, 21.5], [6.2, 25.9], [-6.8, 23]], lo);
    if (!solids) k.box('stone', -3, 4.2, -2, top, 4.4, 8.4, C.conc, 'bt');
    flight(k, [[-3.1, 12.4], [4.4, 12.4]], [[-3, 8.4], [4.2, 8.4]], up, top, 10, C.step, solids);
    flight(k, [[-4.7, 20.4], [5.5, 21.5]], [[-3.5, 16.1], [5.1, 17]], lo, up, 10, C.step, solids);
    flight(k, [[-9.2, 25.8], [6.5, 28.9]], [[-6.8, 23], [6.2, 25.9]], street, lo, 8, C.step, solids);
    // pale walls a metre over the treads: one each side, one down the middle of the lower two
    const W = (pts: UV[], tops: number[], down: number) => parapet(k, pts, pts.map(() => down), tops, 0.45, C.pale, C.pale, solids);
    W([[-3.1, 7.3], [-3.1, 8.5], [-3.3, 12.9]], [1.95, 1.9, 0.56], -2); W([[4.2, 7.3], [4.3, 8.5], [4.7, 13.2]], [1.95, 1.9, 0.56], -2);
    W([[-3.5, 14.7], [-3.6, 16], [-4.9, 20.7]], [0.56, 0.56, -0.74], -3); W([[0.5, 15.3], [0.45, 16.5], [0.25, 21.5]], [0.56, 0.56, -0.72], -3); W([[5.1, 16], [5.2, 17], [5.6, 22]], [0.56, 0.56, -0.72], -3);
    W([[-6, 21.8], [-6.9, 22.8], [-9.6, 25.9]], [-0.65, -0.75, -1.8], -4.5); W([[-0.1, 23.4], [-0.15, 24.7], [-1.1, 28]], [-0.84, -0.84, -1.74], -4.5); W([[6.2, 24.9], [6.35, 26], [6.6, 29.4]], [-0.84, -0.84, -1.76], -4.5);
    if (!solids && k.detail < 2) for (const [a, t] of [[-6.2, 14], [6.0, 14], [-9.6, 22.4], [7.6, 22]]) { const [u, v] = [LK.u + a * Math.cos((LK.deg * Math.PI) / 180) - t * Math.sin((LK.deg * Math.PI) / 180), LK.v + a * Math.sin((LK.deg * Math.PI) / 180) + t * Math.cos((LK.deg * Math.PI) / 180)]; lampPost(k, ctx, a, t, g(u, v), true); }
  });
  // ---- trellis pavilion in the garden
  if (!solids) {
    const u = -4.5, v = 14.4, y = g(u, v) + 0.05, h = 2.1, c = 0x55737b, e = h + 0.7;
    for (const a of [-1, 1]) for (const b of [-1, 1]) { k.box('stone', u + a * h - 0.3, u + a * h + 0.3, y - 0.5, y + 0.9, v + b * h - 0.3, v + b * h + 0.3, C.conc); k.box('stone', u + a * h - 0.08, u + a * h + 0.08, y + 0.9, y + 2.7, v + b * h - 0.08, v + b * h + 0.08, c); }
    for (const a of [-1, 1]) { k.box('stone', u - e, u + e, y + 2.65, y + 2.8, v + a * e - 0.06, v + a * e + 0.06, c, ''); k.box('stone', u + a * e - 0.06, u + a * e + 0.06, y + 2.65, y + 2.8, v - e, v + e, c, ''); }
    const n = k.detail === 0 ? 7 : 3, apex = y + 3.9;
    for (let i = -n; i <= n; i++) { const d = (i / n) * e, q = Math.abs(i / n), t = 0.05; for (const s of [-1, 1]) {
      sheet(k, [[u + d - t, y + 2.8, v + s * e], [u + d + t, y + 2.8, v + s * e], [u + d + t, y + 2.8 + (apex - y - 2.8) * (1 - q), v + s * e * q], [u + d - t, y + 2.8 + (apex - y - 2.8) * (1 - q), v + s * e * q]], c);
      sheet(k, [[u + s * e, y + 2.8, v + d - t], [u + s * e, y + 2.8, v + d + t], [u + s * e * q, y + 2.8 + (apex - y - 2.8) * (1 - q), v + d + t], [u + s * e * q, y + 2.8 + (apex - y - 2.8) * (1 - q), v + d - t]], c);
    } }
    if (k.detail < 2) for (const [lu, lv] of [[19.6, 14], [21.5, 22.8], [8.4, 1.6], [-7, 6.8]]) lampPost(k, ctx, lu, lv, Math.max(g(lu, lv), lu > 18.5 ? TERRACE : 0), true);
  }
}

/** Ring in the winding Kit.hpoly expects (positive area in (u, -v)). */
function orient(r: UV[]): UV[] {
  let A = 0;
  for (let i = 0; i < r.length; i++) { const [a, b] = r[i], [c, d] = r[(i + 1) % r.length]; A += a * -d - c * -b; }
  return A >= 0 ? r : r.slice().reverse();
}

const haas: Landmark = {
  id: 'haas-school',
  name: 'Haas School of Business',
  replaces: ['w32224838', 'w32224854', 'w1371942534', 'w1037015080', 'haas-link'],
  views: [
    { name: 'Fisher Gate from the street', pos: at3(-74, -1.2, 47), target: at3(-33, 5.5, 10) },
    { name: 'Courtyard from the terrace', pos: at3(17, 12.6, 15), target: at3(-28, 5, -2) },
    { name: 'Cronk Gate', pos: at3(49, 11.2, 17.3), target: at3(28, 13.5, 17.3) },
  ],
  clearTrees: [{ x: F.x(-44, 22), z: F.z(-44, 22), r: 7 }, { x: F.x(-52, 28.5), z: F.z(-52, 28.5), r: 8 }, { x: F.x(-36.5, 13.5), z: F.z(-36.5, 13.5), r: 6 }, { x: F.x(3, -3), z: F.z(3, -3), r: 3 }, { x: F.x(13, 19), z: F.z(13, 19), r: 4 }, { x: F.x(27.5, 17), z: F.z(27.5, 17), r: 8.5 }, { x: F.x(21, 5), z: F.z(21, 5), r: 5 }],
  clearProps: [{ x: F.x(-46, 23), z: F.z(-46, 23), r: 11 }, { x: F.x(27, 17), z: F.z(27, 17), r: 9 }, { x: F.x(14, 6), z: F.z(14, 6), r: 12 }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const make = (k: HallKit) => {
      services(k, g); faculty(k, g); cheit(k, g);
      k.sub(LK.u, LK.v, LK.deg, () => { link(k, LINK, LINK_HALF); layRoof(k, LINK, faces.link, ROOF); });
      cronk(k);
      grounds(k, ctx, g);
    };
    const lod = buildLevels('haas-school', F, 62, hallMaterials(ctx, { bearing: (4.9 * Math.PI) / 180, slab: 2.4 }), make, 60, 170);

    const k = new HallKit(F), s = new Solids(ctx, k), walk = new HallKit(F, 1);
    for (const [w, f, y0, inset] of [[SERVICES, faces.services, -5, 0.8], [FACULTY, faces.faculty, -1, 0.8], [GALLERY, faces.gallery, -1, 0.7], [PAVILION, faces.pavilion, -1, 0.8], [CHEIT, faces.cheit, -5, 0.8]] as const) roofSolids(s, walk, w, f, y0, inset);
    s.box(-45, -41.7, -15.2, -3.4, -2, 9.1); s.box(-61.4, -58.2, -15.4, 3.2, -4, 9.1);
    k.sub(LK.u, LK.v, LK.deg, () => walk.sub(LK.u, LK.v, LK.deg, () => {
      for (const f of faces.link) walk.upPoly('tile', f.poly.map(([u, v]) => [u, at(f.plane, u, v), v] as V3), 0);
      s.box(-LINK_HALF, LINK_HALF, -3.45, 3.45, LINK_CEIL, 13.2);
      for (const e of [-1, 1]) s.box(e * LINK_OPEN, e * LINK_HALF, -3.45, 3.45, -1, LINK_CEIL);
      for (const t of [3.6, -3.6]) archBand(k, t > 0 ? { p0: [-LINK_HALF, t], dir: [1, 0] } : { p0: [LINK_HALF, t], dir: [-1, 0] }, LINK_HALF, -0.6, ARCH.yc, ARCH.r, ARCH.R, 1.4, 0, s);
    }));
    const { u0, u1, v0, v1, sc, yc, r, R } = CRONK;
    archBand(k, { p0: [u1 - 0.7, v1], dir: [0, -1] }, v1 - sc, TERRACE - 1, yc, r, R, 1.5, 0, s);
    archBand(k, { p0: [u0 + 0.7, v0], dir: [0, 1] }, sc - v0, TERRACE - 1, yc, r, R, 1.5, 0, s);
    for (const d of [-1.55, 1.55]) s.box(u1 - 1.8, u1 - 1.2, sc + d - 0.28, sc + d + 0.28, TERRACE - 0.2, TERRACE + 4.6);
    s.box(u0, u1, v0, v1, 17.4, 18.6);
    grounds(k, ctx, g, s);
    s.walk(walk, 'haas-roofs');
       return lod;
  },
};

export default haas;
