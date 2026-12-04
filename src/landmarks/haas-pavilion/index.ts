/**
 * Walter A. Haas Jr. Pavilion: Harmon Gymnasium of 1933 (George W. Kelham) with the roof raised on steel trusses in 1999
 * (Ellerbe Becket). Cream concrete walls, a giant three-bay porch over curved entrance walls to the east, the same three
 * bays glazed to the west over the stadium, open zigzag stairs at the corners, a barrel roof of grey metal.
 *
 * Evidence
 * - Plan: OSM w24025440, turned 9.6 degrees. Heights: lidar 2021 over 71.78 m: roof 32.5 at the crown and 25.4 at the
 *   edges (|u| 38.6, 40.2 in the middle), ends 25.9-26.7, plant 29.7, low wings 12.0, corner stairs 11.2 to 14.0.
 * - East front: Commons "Haas Pavilion Exterior", "... exterior east side 1 / 2", Flickr front view; flank from the
 *   campus access guide. West front: Commons panorama of Edwards Stadium, bays scaled against the 66 m wall.
 *   South end: Flickr view over the Spieker pool. Dates and architects: pcad.lib.washington.edu 24127.
 * Approximate: the north end is taken to mirror the south end; the figure reliefs over the doors are plain panels.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, lampPost, lettering, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { flight, type Band, type Joints } from '../north/parts';
import { curtain, edges, facade, plant, rail, roofDeck, sheet } from '../north/flat';

const BASE = 71.78, F = new Frame(-382.0383, 298.584, (-9.576 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
const C = { wall: 0xd8d1c2, base: 0xc9b999, panel: 0xc3bcae, roof: 0xb4b9bd, steel: 0x2c333d, blue: 0x41627c, navy: 0x25395e, wood: 0x96602f, conc: 0xb0aa9c, stairs: 0x8f9290 };
const J: Joints = { pitch: 2.3, dark: 0.92, w: 0.03 };
const WT = 22.8;

/** Roof over the hall: lidar heights every 5 m from the crown. */
const ARC = [32.5, 32.35, 32.1, 31.6, 30.9, 29.9, 28.7, 27.15, 25.5];
const roofY = (u: number): number => { const t = Math.min(7.999, Math.abs(u) / 5), i = Math.floor(t); return ARC[i] + (ARC[i + 1] - ARC[i]) * (t - i); };

function roof(k: HallKit): void {
  for (const [v0, v1, e] of [[-36.6, -14, 38.7], [-14, 14, 40.2], [14, 36.6, 38.7]]) {
    const us = [-e, ...Array.from({ length: 15 }, (_, i) => -35 + i * 5), e];
    for (let i = 0; i + 1 < us.length; i++) {
      const a = us[i], b = us[i + 1], ya = roofY(a), yb = roofY(b);
      if (k.detail < 2 || i % 2 === 0 || i > us.length - 3) {
        const c = k.detail < 2 ? b : us[Math.min(us.length - 1, i + (i < us.length - 2 ? 2 : 1))];
        if (k.detail === 2 && i % 2) continue;
        k.upPoly('stone', [[a, ya, v0], [a, ya, v1], [c, roofY(c), v1], [c, roofY(c), v0]], C.roof);
      }
      if (k.detail === 0) for (let v = Math.ceil(v0 / 1.5) * 1.5; v < v1 - 0.05; v += 1.5) k.upPoly('stone', [[a, ya + 0.04, v], [a, ya + 0.04, v + 0.07], [b, yb + 0.04, v + 0.07], [b, yb + 0.04, v]], C.roof, 0.82);
      for (const v of [v0, v1]) if (Math.abs(v) > 30) k.quad('stone', v > 0 ? [a, Math.min(ya, 26) - 0.4, v] : [b, Math.min(yb, 26) - 0.4, v], v > 0 ? [b, Math.min(yb, 26) - 0.4, v] : [a, Math.min(ya, 26) - 0.4, v], v > 0 ? [b, yb, v] : [a, ya, v], v > 0 ? [a, ya, v] : [b, yb, v], 0xa4a8aa);
    }
    // edge board, underside and the truss that carries it
    for (const s of [1, -1]) {
      const w: WallRef = s > 0 ? { p0: [e, v1], dir: [0, -1] } : { p0: [-e, v0], dir: [0, 1] }, L = v1 - v0, y = roofY(e), n = Math.round(L / 3.3), p = L / n;
      k.wbox('stone', w, 0, L, y - 0.35, y + 0.04, -0.2, 0, 0x8b9196, 'k');
      k.poly('stone', s > 0 ? [[e, y - 0.35, v0], [e - 4, y + 0.4, v0], [e - 4, y + 0.4, v1], [e, y - 0.35, v1]] : [[-e, y - 0.35, v1], [-e + 4, y + 0.4, v1], [-e + 4, y + 0.4, v0], [-e, y - 0.35, v0]], C.steel, 0.9);
      k.wbox('stone', w, 0, L, WT + 0.15, WT + 0.4, -0.85, -0.6, C.steel, 'k');
      k.wbox('stone', w, 0, L, y - 0.6, y - 0.35, -0.85, -0.6, C.steel, 'k');
      if (k.detail < 2) for (let i = 0; i < n; i++) for (const [a, b] of [[i * p, (i + 0.5) * p], [(i + 1) * p, (i + 0.5) * p]]) {
        const [x0, x1] = [e - 0.6, e - 0.75].map((x) => x * s), V = (q: number) => w.p0[1] + w.dir[1] * q, d = 0.09;
        const q = [[x0, y - 0.5, V(a - d)], [x0, y - 0.5, V(a + d)], [x0, WT + 0.3, V(b + d)], [x0, WT + 0.3, V(b - d)]] as V3[];
        k.poly('stone', q.slice().reverse(), C.steel); k.poly('stone', q.map((r) => [x1, r[1], r[2]] as V3), C.steel);
      }
    }
  }
}

/** One zigzag stair beside a corner, from the ground up to 14.0: three flights over each other with landings at both ends. */
function cornerStair(k: HallKit, sx: number, sv: number, g: number, solids?: Solids): void {
  const u0 = sx > 0 ? 34.1 : -38.8, u1 = sx > 0 ? 37.7 : -35.3, near = 37.4 * sv, far = 42.2 * sv, end = 45 * sv, wall = 33.2 * sv;
  const lv = [g, g + (14 - g) * 0.36, g + (14 - g) * 0.7, 14];
  for (let i = 0; i < 3; i++) {
    const [a, b] = i % 2 === 0 ? [far, near] : [near, far], y0 = lv[i], y1 = lv[i + 1], n = Math.round((y1 - y0) / 0.175);
    flight(k, [[u0, a], [u1, a]], [[u0, b], [u1, b]], y0, y1, n, C.conc, solids);
    const [l0, l1] = i % 2 === 0 ? [near, wall] : [far, end];
    if (solids) { solids.box(u0, u1, Math.min(l0, l1), Math.max(l0, l1), y1 - 0.35, y1); continue; }
    k.box('stone', u0, u1, y1 - 0.35, y1, Math.min(l0, l1), Math.max(l0, l1), C.conc, '');
    sheet(k, [[u0, y0 - 0.1, a], [u1, y0 - 0.1, a], [u1, y1 - 0.1, b], [u0, y1 - 0.1, b]], C.conc, 0.25, 0.7);
    const face = sx > 0 ? u1 : u0, w: WallRef = sx > 0 ? { p0: [face, Math.max(l0, l1)], dir: [0, -1] } : { p0: [face, Math.min(l0, l1)], dir: [0, 1] };
    rail(k, w, 0, Math.abs(l1 - l0), y1, 1.05, -0.06, C.blue, 5);
    const lo = Math.min(a, b), hi = Math.max(a, b), yl = a < b ? y0 : y1, yh = a < b ? y1 : y0;
    if (k.detail < 2) for (const d of k.detail === 0 ? [0.35, 0.7, 1.05] : [1.05]) for (const s of [1, -1]) { const f = face - sx * 0.06 + s * 0.01, q: V3[] = [[f, yl + d - 0.05, lo], [f, yh + d - 0.05, hi], [f, yh + d, hi], [f, yl + d, lo]]; k.poly('stone', s * 1 > 0 ? q.reverse() : q, C.blue); }
    // string of the stair
    const q: V3[] = [[face, yl - 0.35, lo], [face, yh - 0.35, hi], [face, yh + 0.12, hi], [face, yl + 0.12, lo]];
    k.poly('stone', sx > 0 ? q.reverse() : q, C.conc);
  }
}

const OPEN = 12.3, OT = 18.6, WALL = 38.3, BACK = 32.6, FLOOR = 5.65, EAST = 4.2, PIER = 4.35;

/** East porch: three giant bays before scalloped entrance walls, the seats' underside as its ceiling. */
function porch(k: HallKit): void {
  const w: WallRef = { p0: [WALL, 14], dir: [0, -1] }, s = (v: number) => 14 - v;
  for (const [a, b] of [[0, s(OPEN)], [s(-OPEN), 28]]) facade(k, { w: { p0: [WALL, 14 - a], dir: [0, -1] }, len: b - a }, [{ y0: EAST - 0.8, y1: WT, color: C.wall, joints: J }], {});
  facade(k, { w: { p0: [WALL, OPEN], dir: [0, -1] }, len: OPEN * 2 }, [{ y0: OT, y1: WT, color: C.wall }], {});
  k.wbox('stone', w, s(OPEN) - 0.3, s(-OPEN) + 0.3, OT, OT + 0.3, 0, 0.12, C.wall, 'k');
  lettering(k, w, 14, OT + 1.35, 'H A A S   P A V I L I O N', 0.95, 0x33363a, 0.1, 0.1);
  for (const v of [PIER, -PIER]) k.box('stone', WALL - 1.9, WALL + 0.1, EAST, OT, v - 0.85, v + 0.85, C.wall, 'bt');
  // sides, ceiling, floor
  for (const e of [1, -1]) k.quad('stone', e > 0 ? [WALL, FLOOR, OPEN] : [BACK, FLOOR, -OPEN], e > 0 ? [BACK, FLOOR, OPEN] : [WALL, FLOOR, -OPEN], e > 0 ? [BACK, OT, OPEN] : [WALL, OT, -OPEN], e > 0 ? [WALL, OT, OPEN] : [BACK, OT, -OPEN], C.wall, 0.8);
  k.poly('stone', [[WALL, OT, OPEN], [WALL, OT, -OPEN], [BACK, 15.6, -OPEN], [BACK, 15.6, OPEN]].reverse() as V3[], C.panel, 0.86);
  k.hpoly('stone', [[BACK - 1, OPEN], [WALL, OPEN], [WALL, -OPEN], [BACK - 1, -OPEN]], [], FLOOR, C.conc);
  curtain(k, { p0: [BACK, OPEN], dir: [0, -1] }, 0, OPEN * 2, 14.1, 15.7, 0.8, 0.5, C.navy, { lit: true });
  // entrance walls: fluted splays, then three shallow hollows with the doors
  const P: UV[] = [[36.6, OPEN], [33.6, 8.6], [32.9, 4.75], [33.5, 3.9], [32.6, 0], [33.5, -3.9], [32.9, -4.75], [33.6, -8.6], [36.6, -OPEN]];
  for (let i = 0; i + 1 < P.length; i++) {
    const { w: q, len } = wallAB(P[i], P[i + 1]), door = i === 1 || i === 3 || i === 4 || i === 6, c = len / 2;
    k.wall(q, len, FLOOR, 14.1, door ? [{ s0: c - 1.05, s1: c + 1.05, y0: 9.1, y1: 11.3, panes: [4, 3], lit: true, depth: 0.5 }, { s0: c - 1.05, s1: c + 1.05, y0: FLOOR + 0.02, y1: 8.2, fill: 'door', doorColor: C.wood, depth: 0.5 }] : [], { color: C.wall, depth: 0.5, frameColor: C.blue, groundShade: 1 });
    k.wbox('stone', q, 0, len, 13.75, 14.15, -0.4, 0.16, C.wall, 'k');
    if (door) {
      k.panel('stone', q, c - 1.05, c + 1.05, 8.2, 9.1, 0.01, C.navy, 1.4);
      for (const d of [-0.5, 0.5]) k.panel('glass', q, c + d - 0.3, c + d + 0.3, 6.5, 7.9, -0.46, 0xffffff);
      k.panel('stone', q, c - 0.75, c + 0.75, 11.75, 13.3, 0.02, C.panel);
      if (k.detail < 2) for (const e of [-1, 1]) k.wbox('stone', q, c + e * 1.35 - 0.22, c + e * 1.35 + 0.22, FLOOR, 13.75, 0, 0.16, C.wall, 'tb');
    } else if (k.detail < 2 && (i === 0 || i === 7)) for (let s1 = 0.7; s1 < len - 0.5; s1 += 0.36) k.wbox('stone', q, s1, s1 + 0.2, FLOOR, 11.6, 0, 0.1, C.wall, 'b');
  }
  lettering(k, wallAB(P[3], P[5]).w, 3.9, 13.82, 'WALTER A. HAAS JR. PAVILION', 0.24, 0x33363a, 0.95 + 0.16, 0.12);
  // steps in three runs between pedestals
  for (const [a, b] of [[OPEN - 0.4, PIER + 1.1], [PIER - 1.1, -PIER + 1.1], [-PIER - 1.1, -OPEN + 0.4]]) flight(k, [[WALL + 2.9, a], [WALL + 2.9, b]], [[WALL, a], [WALL, b]], EAST, FLOOR, 8, C.conc);
  for (const v of [PIER, -PIER]) k.box('stone', WALL + 0.1, WALL + 2.7, EAST - 0.3, FLOOR - 0.1, v - 1.1, v + 1.1, C.wall, 'b');
  for (const e of [1, -1]) for (const [u, t] of [[WALL + 3.1, OPEN + 0.5]]) k.box('stone', WALL, u, EAST - 0.3, FLOOR + 0.85, Math.min(e * (OPEN - 0.4), e * t), Math.max(e * (OPEN - 0.4), e * t), C.base, 'b');
}

function walls(k: HallKit, g: (u: number, v: number) => number): void {
  const cream = (y0: number, y1: number): Band[] => [{ y0, y1, color: C.wall, joints: J }], o = { frame: C.blue, blinds: 0, depth: 0.35 };
  // ---- long sides beside the middle bays
  for (const e of [1, -1]) for (const sx of [1, -1]) {
    const u = sx > 0 ? 37 : -37.3, a: UV = sx > 0 ? [u, e > 0 ? 33.2 : -14] : [u, e > 0 ? 14 : -33.2], b: UV = sx > 0 ? [u, e > 0 ? 14 : -33.2] : [u, e > 0 ? 33.2 : -14], d = wallAB(a, b), low = Math.min(g(u + sx * 1.5, 20 * e), g(u + sx * 1.5, 32 * e)) - 0.6;
    facade(k, d, cream(low, WT), o, (f) => {
      for (const v of [20, 28]) {
        const s = Math.abs(v * e - a[1]);
        f.group(s, 1, 1.8, 0, 14.9, 18.4, { panes: [3, 6], t: 0.3, trim: C.panel, out: 0.04 });
        if (sx > 0) { f.group(s, 1, 2.8, 0, 8.4, 11.6, { panes: [6, 5], t: 0 }); f.group(s, 1, 2.0, 0, 5.8, 7.3, { panes: [3, 2], t: 0 }); }
        else f.group(s, 1, 1.8, 0, 6.4, 8.6, { panes: [3, 4], t: 0 });
      }
    });
    // end of this wall over the corner stair
    const t = sx > 0 ? 34 : -35.2, z: UV[] = [[Math.min(u, t), e * 33.2], [Math.max(u, t), e * 33.2]];
    if (e < 0) z.reverse();
    { const q = wallAB(z[0], z[1]); k.wall(q.w, q.len, low, WT, [], { color: C.wall, groundShade: 1 }); }
    // return between this wall and the middle
    const m = sx > 0 ? WALL : -WALL - 0.4, r: UV[] = [[u, e * 14], [m, e * 14]];
    if (sx > 0 !== e > 0) r.reverse();
    const q = wallAB(r[0], r[1]); k.wall(q.w, q.len, low, WT, [], { color: C.wall, groundShade: 1 });
    k.hpoly('stone', [[Math.min(u, u - sx * 4), Math.max(a[1], b[1])], [Math.max(u, u - sx * 4), Math.max(a[1], b[1])], [Math.max(u, u - sx * 4), Math.min(a[1], b[1])], [Math.min(u, u - sx * 4), Math.min(a[1], b[1])]], [], WT, C.conc);
  }
  // dark gap under the roof
  for (const sx of [1, -1]) { const x = 35.2 * sx, w: WallRef = sx > 0 ? { p0: [x, 33.4], dir: [0, -1] } : { p0: [x, -33.4], dir: [0, 1] }; k.wall(w, 66.8, WT, roofY(35.2) - 0.2, [], { color: 0x5c6064, groundShade: 1 }); }
  // ---- west: the same three bays, glazed over the stadium
  {
    const u = -WALL - 0.4, w: WallRef = { p0: [u, -14], dir: [0, 1] }, low = g(u - 1.5, 0) - 0.6;
    const bay = [[-OPEN, -PIER - 0.95], [-PIER + 0.95, PIER - 0.95], [PIER + 0.95, OPEN]];
    facade(k, { w, len: 28 }, cream(low, WT), { ...o, depth: 1.6 }, (f) => { for (const [a, b] of bay) f.open({ s0: a + 14, s1: b + 14, y0: 10.6, y1: OT, panes: [7, 6], lit: true }); for (const v of [-8.4, 0, 8.4]) f.open({ s0: v + 13, s1: v + 15, y0: low + 0.65, y1: low + 3.1, fill: 'door', doorColor: C.blue, depth: 0.4 }); });
  }
  // ---- ends: the block, the fringe beyond it, tall glazed strips
  for (const e of [1, -1]) {
    const M = (r: UV[]): UV[] => (e > 0 ? r : r.map(([u, v]) => [u, -v] as UV).reverse());
    const big = M([[-35.3, 33], [-35.3, 41.2], [-32.4, 41.2], [-32.4, 45.4], [31.6, 45.4], [31.6, 41.2], [34.1, 41.2], [34.1, 33]]);
    edges(big).slice(0, 7).forEach(({ w, len, a, b }) => {
      const low = Math.min(g(a[0], a[1] + e * 2), g(b[0], b[1] + e * 2)) - 0.8, end = len > 40, side = Math.abs(a[0] - b[0]) < 0.1;
      facade(k, { w, len }, cream(low, 25.9), o, (f) => {
        if (end) for (const u of [-14.2, 14.2]) { const s = Math.abs(u - a[0]); f.open({ s0: s - 2.1, s1: s + 2.1, y0: 3.2, y1: 21.8, panes: [2, 13], lit: true, depth: 0.5 }); }
        else if (side && len > 5) f.group(len / 2, 1, 2.2, 0, 14.6, 18.6, { panes: [4, 6], t: 0 });
        else if (side) f.group(len / 2, 1, 1.4, 0, 14.6, 18.6, { panes: [3, 6], t: 0 });
      });
      if (end && k.detail < 2) for (const u of [-9, -3, 3, 9]) k.wbox('stone', w, Math.abs(u - a[0]) - 0.45, Math.abs(u - a[0]) + 0.45, low, 24.6, 0, 0.35, C.wall, 'b');
    });
    roofDeck(k, M([[-35.3, 36], [-35.3, 41.2], [-32.4, 41.2], [-32.4, 45.4], [31.6, 45.4], [31.6, 41.2], [34.1, 41.2], [34.1, 36]]), 25.5, 25.95, 0xb5b3ad, C.wall, 0.4);
    const V = (a: number, b: number) => (e > 0 ? [a, b] : [-b, -a]) as [number, number];
    for (const [u0, u1] of [[-31, -16], [15, 23.5]]) plant(k, u0, u1, ...V(37.2, 41.5), 25.5, 29.6, 0xcac7bf, 0.6);
    plant(k, -15.5, 14.5, ...V(43.6, 44.4), 25.5, 28.2, 0xc4c1b9, 0);
    for (const [u0, u1] of [[-5, -3.2], [1.6, 4.6]]) plant(k, u0, u1, ...V(38, 41), 25.5, 28.4, 0xb9bbbb, 0.5);
    // ---- low wings
    for (const [u0, u1, v1] of [[-31.2, -18, e > 0 ? 59.8 : 59.9], [17.5, 30.2, 51.1]] as const) {
      const ring = M([[u0, 45.4], [u0, v1], [u1, v1], [u1, 45.4]]);
      edges(ring).slice(0, 3).forEach(({ w, len, a, b }) => {
        const low = Math.min(g(a[0], a[1]), g(b[0], b[1])) - 0.8;
        facade(k, { w, len }, cream(low, 12.3), { ...o, ground: () => low + 0.7 }, (f) => { const n = Math.floor(len / 3.9); for (let i = 0; i < n; i++) { const s = ((i + 0.5) * len) / n; f.group(s, 1, 1.5, 0, 7.7, 10.7, { panes: [3, 5], t: 0.22, trim: C.panel, out: 0.04 }); f.group(s, 1, 1.5, 0, 3.0, 5.2, { panes: [3, 3], t: 0 }); } });
        if (e > 0) k.wbox('stone', w, 0, len, 6.4, 7.0, 0, 0.04, C.navy, 'kbt');
      });
      roofDeck(k, ring, 11.95, 12.4, 0xb5b3ad, C.wall);
      k.box('stone', u0 + 0.2, u1 - 0.2, 12, 19.2, ...V(45.3, 46.3), C.wall, 'b');
      if (v1 > 55) plant(k, u0 + 5, u0 + 8.4, ...V(48.6, 56.2), 12, 14.2, 0xb9bbbb);
    }
  }
}

/** Panelled terrace wall along the east flanks, with benches' hedge in front left to the plants. */
function flanks(k: HallKit, solids?: Solids): void {
  for (const e of [1, -1]) {
    const v0 = e > 0 ? OPEN + 0.5 : -32.6, v1 = e > 0 ? 32.6 : -OPEN - 0.5;
    if (solids) { solids.box(36, 40.7, v0, v1, 0, 5.65); solids.box(40.4, 40.8, v0, v1, 0, 6.6); continue; }
    const w: WallRef = { p0: [40.7, v1], dir: [0, -1] }, L = v1 - v0, n = Math.round(L / 2.6), p = L / n;
    k.wall(w, L, 2.8, 6.55, [], { color: C.base, groundShade: 0.95 });
    k.hpoly('stone', [[36.5, v1], [40.4, v1], [40.4, v0], [36.5, v0]], [], 5.65, C.conc);
    k.wall({ p0: [40.4, v0], dir: [0, 1] }, L, 5.65, 6.55, [], { color: C.base, groundShade: 1 });
    k.wbox('stone', w, -0.1, L, 6.5, 6.66, -0.36, 0.08, C.base, 'b');
    for (const s of [0, L]) k.wall(s ? { p0: [40.7, v0], dir: [-1, 0] } : { p0: [36.5, v1], dir: [1, 0] }, 4.2, 2.8, 5.65, [], { color: C.base, groundShade: 1 });
    if (k.detail < 2) for (let i = 0; i < n; i++) k.panel('stone', w, i * p + 0.4, (i + 1) * p - 0.4, 5.85, 6.35, 0.01, C.base, 0.8);
    if (k.detail === 0) for (const y of [4.75, 5.6]) k.panel('stone', w, 0, L, y, y + 0.05, 0.012, C.base, 0.7);
  }
}

const pavilion: Landmark = {
  id: 'haas-pavilion',
  name: 'Haas Pavilion',
  replaces: ['w24025440'],
  views: [
    { name: 'East porch', pos: at3(66, 6.1, -6), target: at3(36, 13, 0) },
    { name: 'From the north-east', pos: at3(62, 7, -58), target: at3(28, 13, -14) },
  ],
  clearProps: [{ x: F.x(41, 0), z: F.z(41, 0), r: 8 }, { x: F.x(39.5, 22), z: F.z(39.5, 22), r: 6 }, { x: F.x(39.5, -22), z: F.z(39.5, -22), r: 6 }],
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const, foot = (sx: number, sv: number) => g(36.4 * sx, 43.5 * sv);
    const lod = buildLevels('haas-pavilion', F, 72, hallMaterials(ctx), (k) => {
      walls(k, g); porch(k); roof(k); flanks(k);
      for (const [a, b] of corners) cornerStair(k, a, b, foot(a, b));
      if (k.detail < 2) for (const v of [PIER, -PIER]) lampPost(k, ctx, WALL + 1.6, v, FLOOR - 0.1, true, 3.4);
    }, 60, 170);
    const k = new HallKit(F), s = new Solids(ctx, k);
    s.box(-37.3, BACK, -33.2, 33.2, -2, WT);
    for (const e of [1, -1]) {
      const V = (a: number, b: number) => (e > 0 ? [a, b] : [-b, -a]) as [number, number];
      s.box(BACK, 37, ...V(14, 33.2), 0, WT); s.box(BACK, WALL, ...V(OPEN, 14), 0, WT);
      s.box(-35.3, 34.1, ...V(33.2, 41.2), -2, 25.5); s.box(-32.4, 31.6, ...V(41.2, 45.4), -2, 25.5);
      s.box(-31.2, -18, ...V(45.4, 59.8), -2, 11.95); s.box(17.5, 30.2, ...V(45.4, 51.1), -2, 11.95);
      s.box(WALL - 1.9, WALL + 0.1, ...V(PIER - 0.85, PIER + 0.85), 0, OT);
      s.box(WALL, WALL + 3.1, ...V(OPEN - 0.4, OPEN + 0.5), 0, FLOOR + 0.85);
      s.box(WALL, WALL + 2.7, ...V(PIER - 1.1, PIER + 1.1), 0, FLOOR - 0.1);
    }
    s.box(-WALL - 0.4, -37.3, -14, 14, -3, WT); s.box(BACK - 0.2, WALL, -OPEN, OPEN, 0, FLOOR); s.box(BACK, WALL, -14, 14, OT, WT);
    for (const e of [1, -1]) s.prism([[36.6, e * OPEN], [33.6, e * 8.6], [BACK, e * 8], [BACK, e * OPEN]], FLOOR, 14.1);
    flight(k, [[WALL + 2.9, OPEN - 0.4], [WALL + 2.9, -OPEN + 0.4]], [[WALL, OPEN - 0.4], [WALL, -OPEN + 0.4]], EAST, FLOOR, 8, 0, s);
    flanks(k, s);
    for (const [a, b] of corners) cornerStair(k, a, b, foot(a, b), s);
    const walk = new HallKit(F, 1);
    for (let i = 0; i < 16; i++) { const a = -40 + i * 5, b = a + 5; walk.upPoly('tile', [[a, roofY(a), -36.6], [a, roofY(a), 36.6], [b, roofY(b), 36.6], [b, roofY(b), -36.6]], 0); }
    s.walk(walk, 'haas-pavilion-roof');
    return lod;
  },
};
export default pavilion;
