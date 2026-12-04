/**
 * Philosophy Hall (George Kelham, 1931; called Eshleman Hall, then Moses Hall until 2023): Tudor Gothic in coursed grey-cream stucco on South Drive.
 * Battlemented porch tower with an octagonal turret, tall block of blind panels to the east, two storeys with an oriel to
 * the west, a long low wing, and a gabled block down the slope to the creek.
 *
 * Evidence
 * - 0.5 m lidar surface (2021): all roofs, parapets, the tower, the gable and its chimney.
 * - Photographs: "Moses Hall HDR" and "Moses Hall, UC Berkeley" (Flickr; north front, from the north-east), "Moses Hall
 *   from Sather Tower" (Flickr), the access guide's picture of the porch.
 * Approximate: the south side and the south block's windows (no photographs found) repeat the known patterns.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type WallRef } from '../halls/kit';
import { ashlar, rake } from '../halls/classic';
import { archLine, archedWall, block, coping, corbel, eastWall, facets, glazing, gothicWall, merlons, northWall, octagon, on, southWall, string, westWall, winBox, type ArchSpec, type Lights, type Style } from '../gothic/parts';

const BASE = 85.38;
const F = new Frame(-25.6563, 127.3393, (-17.094 * Math.PI) / 180, BASE);
const P3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const ST: Style = { wall: 0xd5c8a8, trim: 0xcdbf9e, sash: 0x4d4a44, depth: 0.26 };
/** Window stonework is darker than the walls. */
const WIN: Style = { ...ST, trim: 0x9a8f77 };
const JOINT = 0xbdb193;
/** Strings are dark with rain. */
const WET: Style = { ...ST, trim: 0xa0967d };
const ROOF = 0xd2cfc6;
const BRICK = 0x8a5347;
const Y0 = -1.2;

const NE = { u0: 15.2, u1: 26.3, v0: -17.4, v1: -2.1, roof: 19.2, top: 19.75, band: 13.7, set: 0.28 };
const PT = { u0: 9.5, u1: 15.2, v: -16.0, back: -9, roof: 20.9, top: 20.9, sill: 8.7, c: 12.0 };
const NW = { u0: -4.4, v0: -14.3, v1: -2.2, roof: 17.1, top: 17.9 };
const LW = { u0: -26.3, v0: -13.6, v1: 1.3, deck: 10.0, par: 11.2, a: -11.2, b: -2.0, roof: 12.9, top: 13.6 };
const LK = { u0: 6.0, u1: 19.7, v1: 3.5, roof: 17.0, top: 18.2 };
const SB = { u0: 3.9, u1: 20.8, v1: 17.4, wall: 19.4, flat: 18.4, r0: 7.5, r1: 16.8, ridge: 21.2, mid: 12.1 };

const w2 = (s: number, y: number, t = 2, lh = 1.28, lw = 0.74): Lights => ({ s, y, n: 2, t, lw, lh, lead: [2, 3] });
const w3 = (s: number, y: number, t = 2, lh = 1.04): Lights => ({ s, y, n: 3, t, lw: 0.64, lh, lead: [2, 3] });

/** Coursed wall: windows, fine joints, strings, coping. */
function face(k: HallKit, w: WallRef, len: number, y0: number, y1: number, wins: Lights[], strings: number[] = [], roof = 0): void {
  gothicWall(k, w, len, y0, y1, wins, WIN);
  if (k.detail === 0) ashlar(k, w, 0, len, Math.max(y0, 0), y1, 0.37, 99, wins.map(winBox).map((o) => ({ ...o, s0: o.s0 - 0.14, s1: o.s1 + 0.14 })), JOINT, 0.005);
  for (const y of strings) string(k, w, 0, len, y, WET, 0.12, 0.3);
  if (roof) coping(k, w, 0, len, roof, y1, ST);
}
const diamond = (k: HallKit, w: WallRef, s: number, y: number, out = 0.03) => {
  if (k.detail) return;
  const q = on(w), r = 0.32;
  for (const [a, c] of [[r, 0x8f866f], [r * 0.72, ST.wall]] as const) k.poly('stone', [q(s - a, out + (a < r ? 0.01 : 0), y), q(s, out + (a < r ? 0.01 : 0), y - a), q(s + a, out + (a < r ? 0.01 : 0), y), q(s, out + (a < r ? 0.01 : 0), y + a)], c);
};

/** Tall block: windows below, then blind panels between piers with weathered heads. */
export function eastBlock(k: HallKit): void {
  const { u0, u1, v0, v1, band, set, roof, top } = NE, nl = u1 - u0, el = v1 - v0;
  const panels = (w: WallRef, len: number, bays: [number, number][]) => {
    const q = on(w); let s = 0;
    for (const [a, b] of [...bays, [len, len] as [number, number]]) {
      k.wbox('stone', w, s, a, band, 18.1, -set, 0, ST.wall, 'bkt');
      k.quad('stone', q(s, 0, 18.1), q(a, 0, 18.1), q(a, -set, 18.5), q(s, -set, 18.5), 0x8d8571); s = b;
    }
    for (const [a, b] of bays) k.quad('stone', q(a, 0, band), q(b, 0, band), q(b, -set, band + 0.3), q(a, -set, band + 0.3), 0x8d8571);
  };
  const nw = northWall(u1, v0), nu = northWall(u1 - set, v0 + set), S = [8.3, 5.1, 1.9];
  const nb: [number, number][] = [[0.55, 3.0], [4.05, 6.3], [7.2, 9.5]];
  face(k, nw, nl, 3, band, S.map((s) => w2(s, 9.5)), [8.9]); string(k, nw, 0, nl, band, WET, 0.1, 0.24);
  face(k, nu, nl - set, band, top, [], [19.75], roof); panels(nw, nl, nb);
  for (const [a, b] of nb) { const m = (a + b) / 2 - set; if (k.detail < 2) k.panel('stone', nu, m - 0.14, m + 0.14, 16.8, 17.75, 0.01, 0x7a725f); diamond(k, nu, m, 19.05); }
  // towards Stephens Hall: four tall recesses with windows in two storeys, the small bay at the corner
  const ew = eastWall(u1, v1), eu = eastWall(u1 - set, v1), eb: [number, number][] = [0, 1, 2, 3].map((i) => [0.9 + i * 3.65, 3.35 + i * 3.65]);
  const mids = eb.map(([a, b]) => (a + b) / 2);
  face(k, ew, el, 2, band, [...mids.map((s) => w2(s, 9.5)), ...mids.slice(0, 3).map((s) => w2(s, 5.6, 1, 1.7))], [8.9]); string(k, ew, 0, el, band, WET, 0.1, 0.24);
  face(k, eu, el - set, band, top, mids.map((s) => w2(s, 14.5, 2, 1.1)), [19.75], roof); panels(ew, el, eb);
  facets(ew, el - 2.0, 1.0, 0.6, 0.95).forEach(({ w, len }, i) => { face(k, w, len, 2, 8.2, i === 1 ? [w2(len / 2, 5.6, 1, 1.6)] : [{ s: len / 2, y: 5.6, n: 1, lw: 0.55, lh: 1.6, lead: [2, 3], near: true }], [8.2]); });
  block(k, 'stone', [[u1, -16.95], [u1 + 0.95, -16.4], [u1 + 0.95, -14.4], [u1, -13.8]], 8.2, 8.35, ST.trim);
  // back to the link, west side over the lower roof
  face(k, southWall(LK.u1, v1), u1 - LK.u1, 2, top, [w2(2.0, 9.5), w2(4.8, 9.5), w2(2.0, 14.3), w2(4.8, 14.3), w2(3.4, 5.4, 1, 1.7)], [8.9, 13.7], roof);
  face(k, southWall(u0, v1), LK.u1 - u0, LK.roof, top, []);
  face(k, westWall(u0, PT.back), v1 - PT.back, LK.roof, top, []);
  k.hpoly('roof', [[u0, v0 + set], [u1 - set, v0 + set], [u1 - set, v1], [u0, v1]], [], roof, ROOF);
}

/** Carved hood over the door: a rim of small blocks. */
function archRim(k: HallKit, w: WallRef, a: ArchSpec, t: number): void {
  const q = on(w), seg = k.detail ? 8 : 22, p = archLine({ ...a, half: a.half + 0.24, rise: a.rise + 0.22 }, seg), r = archLine({ ...a, half: a.half + 0.24 + t, rise: a.rise + 0.2 + t }, seg);
  for (let i = 2; i < p.length - 1; i++) { const o = !k.detail && i % 2 ? 0.1 : 0.17, [a0, b0] = p[i - 1], [a1, b1] = p[i], [c0, d0] = r[i - 1], [c1, d1] = r[i]; k.quad('stone', q(a0, o, b0), q(a1, o, b1), q(c1, 0.2, d1), q(c0, 0.2, d0), o > 0.15 ? ST.trim : 0xb9ac8e); k.quad('stone', q(c0, 0.2, d0), q(c1, 0.2, d1), q(c1, 0, d1), q(c0, 0, d0), ST.trim); k.quad('stone', q(a1, o, b1), q(a0, o, b0), q(a0, 0, b0), q(a1, 0, b1), ST.trim, 0.7); }
}

/** Porch: Tudor arch over the steps, window with blind tracery, battlements, octagonal turret. */
export function porch(k: HallKit): void {
  const { u0, u1, v, roof, sill, c } = PT, w = northWall(u1 - 1.2, v), len = u1 - 1.2 - u0 - 0.9, s0 = u1 - 1.2 - c, half = 1.15, dep = 2.0;
  const a = { s: s0, half, foot: 3, spring: 10.8, rise: 1.0, tudor: true }, q = on(w);
  archedWall(k, w, len, 3, 13.2, a, 0.5, ST, 0.2); archedWall(k, { p0: [w.p0[0], w.p0[1] + 0.5], dir: w.dir }, len, 3, 13.2, { ...a, half: half - 0.2, rise: 0.85 }, dep - 0.5, ST, 0);
  if (k.detail < 2) archRim(k, w, a, 0.28);
  if (k.detail < 2) { k.wbox('stone', w, s0 - half - 0.62, s0 - half - 0.3, 10.55, 10.8, 0, 0.22, ST.trim, 'k'); k.wbox('stone', w, s0 + half + 0.3, s0 + half + 0.62, 10.55, 10.8, 0, 0.22, ST.trim, 'k'); }
  // recess: floor, side walls, oak doors with lights over them, lantern
  for (const e of [-1, 1]) { const x = s0 + e * (half - 0.2); if (e < 0) k.quad('stone', q(x, 0, sill), q(x, -dep, sill), q(x, -dep, 10.8), q(x, 0, 10.8), ST.wall, 0.7); else k.quad('stone', q(x, -dep, sill), q(x, 0, sill), q(x, 0, 10.8), q(x, -dep, 10.8), ST.wall, 0.7); }
  const back: WallRef = { p0: [w.p0[0], w.p0[1] + dep], dir: w.dir };
  k.panel('wood', back, s0 - half, s0 + half, sill, 12.0, 0, 0x33271d);
  if (k.detail < 2) {
    for (const e of [-1, 1]) { k.panel('glass', back, s0 + e * 0.52 - 0.34, s0 + e * 0.52 + 0.34, sill + 0.75, sill + 2.0, 0.03, 0xffffff); }
    k.panel('glass', back, s0 - 0.85, s0 + 0.85, sill + 2.25, sill + 2.75, 0.03, 0xffffff);
    k.wbox('wood', back, s0 - half, s0 + half, sill + 2.05, sill + 2.2, 0, 0.09, 0x2f241b, 'k'); k.wbox('wood', back, s0 - 0.05, s0 + 0.05, sill, sill + 2.05, 0, 0.06, 0x2f241b, 'k');
    if (!k.detail) for (const x of [-0.85, -0.18, 0.18, 0.85, -0.52, 0.52]) k.wbox('wood', back, s0 + x - 0.02, s0 + x + 0.02, sill + 0.75, sill + 2.75, 0.02, 0.06, 0x2f241b, 'k');
    octagon(k, c, v + 1.1, 0.13, 0.17, 10.6, 11.0, 0xf3d79a, true, 6);
  }
  // wall over the arch
  const win: Lights = { s: s0, y: 13.45, n: 3, t: 2, lw: 0.68, lh: 1.15, lead: [2, 3] }, small: Lights = { s: s0, y: 17.75, n: 2, lw: 0.46, lh: 1.3, lead: [1, 3], near: true };
  face(k, w, len, 13.2, roof, [win, small], []); string(k, w, 0, len, 13.34, ST, 0.12, 0.3);
  if (k.detail < 2) for (const e of [-1, 0, 1]) { const m = s0 + e * 0.85, g = e ? 0.17 : 0.3; k.wbox('stone', w, m - g, m + g, 12.58, 12.86, 0, 0.06, ST.trim, 'k'); k.poly('stone', [q(m - g, 0.06, 12.58), q(m, 0.06, 12.42), q(m + g, 0.06, 12.58)], ST.trim); }
  if (!k.detail) {
    // blind panels under a label
    k.wbox('stone', w, s0 - 1.5, s0 + 1.5, 17.25, 17.42, 0, 0.14, WIN.trim, 'k');
    for (const e of [-1, 1]) k.wbox('stone', w, s0 + e * 1.42 - 0.08, s0 + e * 1.42 + 0.08, 13.35, 17.25, 0, 0.1, WIN.trim, 'k');
    for (const e of [-1, 0, 1]) { const m = s0 + e * 0.83, A = { s: m, half: 0.32, foot: 16.0, spring: 16.65, rise: 0.36 }, pts = [[A.s - A.half, A.foot], ...Array.from({ length: 9 }, (_, i) => [m - 0.32 * Math.cos((Math.PI * i) / 8), 16.65 + 0.36 * Math.sin((Math.PI * i) / 8)]), [A.s + A.half, A.foot]]; k.poly('stone', [q(pts[0][0], 0.02, 16.0), q(pts[10][0], 0.02, 16.0), ...pts.slice(1, 10).reverse().map(([s, y]) => q(s, 0.02, y))], 0x857b65); }
  }
  // canted corner with its stepped base, return to the west part
  const P: [number, number][] = [[u0 + 0.9, v], [u0, v + 1.2]], cw: WallRef = { p0: P[0], dir: [-0.6, 0.8] };
  face(k, cw, 1.5, 3, roof, [], [13.2]);
  for (const [h0, h1, o] of [[3, 8.6, 0.5], [8.6, 9.4, 0.3], [9.4, 16.9, 0.16]] as const) k.wbox('stone', cw, 0.1, 1.4, h0, h1, 0, o, ST.wall, 'bk');
  face(k, westWall(u0, v + 1.2), NW.v0 - v - 1.2 + 0.6, 3, roof, []); face(k, westWall(u0, NW.v0), PT.back - NW.v0, NW.roof, roof, []);
  face(k, southWall(u0, PT.back), u1 - u0, LK.roof, roof, []); face(k, eastWall(u1, PT.back), 6.2, NE.roof, roof, []);
  k.hpoly('roof', [[u0 + 0.9, v], [u1, v], [u1, PT.back], [u0, PT.back], [u0, v + 1.2]], [], roof - 0.7, ROOF);
  merlons(k, w, len, roof, 0.75, 1.15, ST); merlons(k, cw, 1.5, roof, 0.75, 1.5, ST); merlons(k, westWall(u0, v + 1.2), 5.8, roof, 0.75, 1.15, ST); merlons(k, southWall(u0, PT.back), u1 - u0, roof, 0.75, 1.15, ST); merlons(k, eastWall(u1, PT.back), 4.6, roof, 0.75, 1.15, ST);
  // end of the tall block beside the turret
  face(k, westWall(u1, NE.v0), 1.8, 3, NE.top, [], [8.9]);
  // turret
  const tu = u1 - 0.55, tv = v + 0.75, r = 0.98;
  octagon(k, tu, tv, r, r, 3, 21.9, ST.wall);
  if (k.detail < 2) {
    for (const y of [8.9, 13.3, 20.6]) { octagon(k, tu, tv, r + 0.02, r + 0.12, y - 0.26, y - 0.1, ST.trim, false); octagon(k, tu, tv, r + 0.12, r + 0.12, y - 0.1, y, ST.trim); }
    octagon(k, tu, tv, r + 0.16, r + 0.16, 3, 8.1, ST.wall); octagon(k, tu, tv, r + 0.1, r + 0.14, 21.0, 21.5, ST.wall);
    for (let i = 0; i < 8; i++) { const t = ((i + 0.5) / 8) * Math.PI * 2, d = (r + 0.02) / Math.cos(Math.PI / 8) * 0.93; k.sub(tu + d * Math.cos(t), tv - d * Math.sin(t), (-t * 180) / Math.PI, () => k.box('stone', -0.16, 0.16, 21.5, 22.35, -0.24, 0.24, ST.wall)); }
  }
  // steps
  const n = 8, rise = (sill - 7.34) / n;
  k.box('paving', c - half, c + half, 5, sill, v, v + dep, BRICK); k.box('paving', c - 1.5, c + 1.5, 5, sill, v - 0.5, v, BRICK);
  for (let i = 0; i < n; i++) { const b = 1.6 + i * 0.16; k.box('paving', c - b, c + b, 5, sill - (i + 1) * rise, v - 0.5 - (i + 1) * 0.36, v - 0.5 - i * 0.36, BRICK); }
  if (k.detail < 2) { for (const [h, z] of [[sill + 0.9, v - 0.6], [7.34 + 0.9, v - 3.4]]) k.box('metal', c - 0.03, c + 0.03, 6, h, z - 0.03, z + 0.03, 0x2a2c2c); for (const e of [-0.03, 0.03]) { const p: [number, number, number][] = [[c + e, sill + 0.86, v - 0.6], [c + e, 7.34 + 0.86, v - 3.4], [c + e, 7.34 + 0.92, v - 3.4], [c + e, sill + 0.92, v - 0.6]]; k.quad('metal', ...((e > 0 ? p : [p[1], p[0], p[3], p[2]]) as [typeof p[0], typeof p[0], typeof p[0], typeof p[0]]), 0x2a2c2c); } }
  if (k.detail < 2) { const e = northWall(NE.u1, NE.v0); lettering(k, e, 9.84, 10.1, 'PHILOSOPHY', 0.13, 0x3a352c, 0.02, 0.035); lettering(k, e, 9.84, 9.88, 'HALL', 0.13, 0x3a352c, 0.02, 0.035); }
}

/** Two storeys west of the porch, with the oriel. */
export function westPart(k: HallKit): void {
  const { u0, v0, v1, roof, top } = NW, w = northWall(PT.u0, v0), len = PT.u0 - u0, s = (u: number) => PT.u0 - u, oc = s(-1.95);
  face(k, w, len, 3, top, [w3(s(6.9), 9.35), w3(s(2.7), 9.35), w3(oc, 9.35), w2(s(6.9), 12.95, 2, 1.06, 0.68), w2(s(2.7), 12.95, 2, 1.06, 0.68), { s: s(2.7), y: 6.9, n: 2, lw: 0.68, lh: 0.95, lead: [2, 2], near: true }, { s: oc, y: 6.9, n: 2, lw: 0.68, lh: 0.95, lead: [2, 2], near: true }], [8.7, 12.75, 16.35], roof);
  for (const u of [7.0, 2.7, 0.6]) diamond(k, w, s(u), 17.2);
  corbel(k, w, oc, 0.95, 0.85, 0.95, 11.75, 12.6, ST);
  facets(w, oc, 0.95, 0.85, 0.95).forEach(({ w: f, len: l }, i) => { face(k, f, l, 12.6, top, i === 1 ? [w2(l / 2, 12.95, 2, 1.06, 0.68)] : [{ s: l / 2, y: 12.95, n: 1, t: 2, lw: 0.74, lh: 1.06, lead: [2, 3] }], [16.35], roof); diamond(k, f, l / 2, 17.2); });
  const a = PT.u0 - oc; k.hpoly('roof', [[a - 1.8, v0], [a - 0.95, v0 - 0.95], [a + 0.95, v0 - 0.95], [a + 1.8, v0]], [], roof, ROOF);
  face(k, westWall(u0, v0), v1 - v0, LW.deck, top, [w2(5.0, 14.2, 1, 1.5), w2(9.0, 14.2, 1, 1.5)], [16.35], roof);
  face(k, southWall(u0, v1), LK.u0 - u0, Y0, top, [2.2, 5.2, 8.2].flatMap((x) => [w2(x, 2.6, 1, 1.8), w2(x, 5.8, 1, 1.8), w2(x, 9.35), w2(x, 12.95, 2, 1.06)]), [8.7, 12.75, 16.35], roof);
  k.hpoly('roof', [[u0, v0], [PT.u0, v0], [PT.u0, PT.back], [NE.u0, PT.back], [NE.u0, v1], [u0, v1]], [], roof, ROOF);
  // link to the south block
  const { u0: a0, u1: a1, v1: b1, roof: r, top: t } = LK;
  face(k, westWall(a0, v1), b1 - v1, Y0, t, [w2(2.8, 2.6, 1, 1.8), w2(2.8, 5.8, 1, 1.8), w2(2.8, 9.35), w2(2.8, 13.3)], [8.7, 12.75, 16.6], r);
  face(k, eastWall(a1, b1), b1 - NE.v1, 1, t, [w2(2.8, 5.4, 1, 1.7), w2(2.8, 9.35), w2(2.8, 13.3)], [8.7, 12.75, 16.6], r);
  k.hpoly('roof', [[a0, v1], [a1, v1], [a1, b1], [a0, b1]], [], r, ROOF);
}

/** Long low wing: window bays between piers, the upper storey set back behind the parapet. */
export function lowWing(k: HallKit): void {
  const { u0, v0, v1, deck, par, a, b, roof, top } = LW, u1 = NW.u0, L = u1 - u0, n = 5, d = (L - 1.2) / n, bay = (i: number) => 0.6 + (i + 0.5) * d;
  const nw = northWall(u1, v0), band = (w: WallRef, l: number) => { string(k, w, 0, l, 10.15, WET, 0.14, 0.34); };
  face(k, nw, L, 2, par, [0, 1, 2, 3, 4].map((i) => ({ s: bay(i), y: 7.3, n: 4, t: 2, lw: 0.6, lh: 1.04, lead: [2, 3] })), [6.9], deck); band(nw, L);
  for (let i = 0; i <= n; i++) k.wbox('stone', nw, 0.6 + i * d - 0.42, 0.6 + i * d + 0.42, 2, 9.8, 0, 0.2, ST.wall, 'bk');
  const sw = southWall(u0, v1), rows = [1.6, 4.5, 7.3];
  face(k, sw, L, Y0 - 1, par, rows.flatMap((y, j) => [1, 2, 3, 4].map((i) => (j ? w3(bay(i), y, 2, 1.0) : w2(bay(i), y, 1, 1.7)))), [3.9, 6.9], deck); band(sw, L);
  const ww = westWall(u0, v0), wl = v1 - v0; face(k, ww, wl, Y0, par, [2.6, 6.6, 10.6].flatMap((s) => [w2(s, 7.3, 2, 1.04), w2(s, 4.2, 1, 1.7)]), [6.9], deck); band(ww, wl);
  k.hpoly('roof', [[u0, v0], [u1, v0], [u1, a], [u0 + 1.5, a], [u0 + 1.5, b], [u1, b], [u1, v1], [u0, v1]], [], deck, ROOF);
  face(k, northWall(u1, a), L - 1.5, deck, top, [0, 1, 2, 3, 4].flatMap((i) => [-0.95, 0.95].map((e) => w2(bay(i) + e - (i === 4 ? 0.9 : 0), 11.3, 1, 1.15, 0.6))), [13.2], roof);
  face(k, southWall(u0 + 1.5, b), L - 1.5, deck, top, [0, 1, 2, 3, 4].map((i) => w3(L - 1.5 - bay(i) + (i === 4 ? 0.9 : 0), 11.1, 1, 1.35)), [13.2], roof);
  face(k, westWall(u0 + 1.5, a), b - a, deck, top, [w2(2.6, 11.2, 1, 1.25), w2(6.6, 11.2, 1, 1.25)], [13.2], roof);
  face(k, eastWall(u1, v1), v1 - NW.v1, Y0, par, [], [], deck);
  k.hpoly('roof', [[u0 + 1.5, a], [u1, a], [u1, b], [u0 + 1.5, b]], [], roof, ROOF); k.box('stone', u0, u0 + 3.2, deck, 12.6, -1.2, v1 - 0.02, ST.wall);
}

/** Gabled block on the creek slope. */
export function southBlock(k: HallKit): void {
  const { u0, u1, v1, wall, flat, r0, ridge, mid } = SB, v0 = LK.v1, L = u1 - u0, D = v1 - v0, S = [4.6, 8.9, 13.2, 17.2];
  const rows = (xs: number[], ys = [1.4, 5.4, 9.4, 13.6]) => ys.flatMap((y) => xs.map((x) => (y < 8 ? w2(x, y, 1, 1.9) : w3(x, y))));
  face(k, southWall(u0, v1), L, Y0 - 1, 18.3, rows([2.4, 6.4, 10.5, 14.5]), S);
  for (const [w, b] of [[westWall(u0, v0), 0], [eastWall(u1, v1), 1]] as const) {
    const s = (v: number) => (b ? v1 - v : v - v0), q = on(w);
    face(k, w, D, b ? 1 : Y0 - 1, 18.3, b ? rows([2.6, 6.9, 11.2], [5.4, 9.4, 13.6]) : rows([2.4], [5.4, 9.4, 13.6]).concat(rows([12.6], [5.4, 9.4])), S);
    // gable with its coping, small window in it
    const g = [s(r0 - 0.9), s(mid), s(v1)].sort((x, y) => x - y), top = ridge + 0.45;
    k.poly('stone', [q(0, 0, 18.3), q(D, 0, 18.3), q(b ? D : g[2], 0, b ? wall : 18.45), q(b ? g[2] : g[2], 0, b ? wall : 18.45), q(s(mid), 0, top), q(g[0], 0, b ? 18.45 : wall), q(0, 0, b ? 18.45 : wall)], ST.wall);
    k.poly('stone', [q(D, -0.35, 18.0), q(0, -0.35, 18.0), q(0, -0.35, b ? 18.45 : wall), q(g[0], -0.35, b ? 18.45 : wall), q(s(mid), -0.35, top), q(g[2], -0.35, b ? wall : 18.45), q(D, -0.35, b ? wall : 18.45)], ST.wall, 0.9);
    rake(k, w, g[0], b ? 18.45 : wall, s(mid), top, 0.16, -0.42, 0.1, 'stone', ST.trim); rake(k, w, s(mid), top, g[2], b ? wall : 18.45, 0.16, -0.42, 0.1, 'stone', ST.trim);
    if (k.detail < 2) glazing(k, w, { s: s(mid), y: 17.2, n: 2, lw: 0.6, lh: 1.5, lead: [2, 3] }, WIN, 0.01), k.panel('glass', w, s(mid) - 0.68, s(mid) + 0.68, 17.2, 18.7, 0.012, 0xffffff);
  }
  facets(westWall(u0, v0), 8.65, 1.5, 0.75, 0.95).forEach(({ w, len }, i) => { const m = len / 2, n = i === 1 ? 3 : 1; face(k, w, len, Y0, 16.6, [5.4, 9.4, 13.4].map((y) => ({ s: m, y, n, t: 2, lw: 0.68, lh: 1.04, lead: [2, 3] })), S.slice(0, 3)); });
  block(k, 'stone', [[u0, v0 + 6.4], [u0, v0 + 10.9], [u0 - 0.95, v0 + 10.15], [u0 - 0.95, v0 + 7.15]], 16.6, 16.8, ST.trim);
  face(k, northWall(u1, v0), L, LK.roof, wall, [], [], flat);
  for (const [w, l] of [[northWall(LK.u0, v0), LK.u0 - u0], [northWall(u1, v0), u1 - LK.u1]] as [WallRef, number][]) face(k, w, l, Y0, LK.roof, []);
  const a = u0 + 0.35, b = u1 - 0.35, SL = 0x8b8e8c;
  k.hpoly('roof', [[a, v0 + 0.3], [b, v0 + 0.3], [b, r0], [a, r0]], [], flat, ROOF);
  k.quad('roof', [b, flat + 0.02, r0], [a, flat + 0.02, r0], [a, ridge, mid], [b, ridge, mid], SL); k.quad('roof', [a, 18.2, v1 + 0.25], [b, 18.2, v1 + 0.25], [b, ridge, mid], [a, ridge, mid], SL);
  if (k.detail < 2) { k.wbox('stone', southWall(u0, v1), -0.1, L + 0.1, 17.95, 18.2, 0, 0.3, ST.trim, 'k'); }
  k.box('stone', 12.5, 14.1, 17, 22.6, 15.3, 16.7, ST.wall); k.box('stone', 12.4, 14.2, 22.6, 22.8, 15.2, 16.8, ST.trim, '');
}

const hall: Landmark = {
  id: 'philosophy-hall',
  name: 'Philosophy Hall',
  replaces: ['w24025422'],
  views: [
    { name: 'Philosophy Hall from South Drive', pos: P3(10.5, 9.2, -40), target: P3(10.5, 13, -14) },
    { name: 'Philosophy Hall from the north-east', pos: P3(33, 11.5, -47), target: P3(8, 11.5, -12) },
    { name: 'Philosophy Hall, porch', pos: P3(13, 9.2, -27), target: P3(12, 12, -16) },
    { name: 'Philosophy Hall, south block', pos: P3(-16, 6.5, 26), target: P3(8, 10, 10) },
  ],
  clearTrees: [[12, -18, 3.4], [27.6, -15.4, 1.6]].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  clearProps: [[12, -18.4, 4]].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('philosophy-hall', F, 36, hallMaterials(ctx, { bearing: (17.094 * Math.PI) / 180, slab: 1.2 }), (k) => { eastBlock(k); porch(k); westPart(k); lowWing(k); southBlock(k); }, 45, 170);
    const k = new HallKit(F), s = new Solids(ctx, k), { c, v, sill } = PT;
    s.box(NE.u0, NE.u1, NE.v0, NE.v1, Y0, NE.roof); s.prism([[26.3, -16.95], [27.25, -16.4], [27.25, -14.4], [26.3, -13.8]], 2, 8.35);
    s.box(PT.u0, c - 1.12, v + 0.6, PT.back, Y0, 20.2); s.box(PT.u0 + 0.9, c - 1.12, v, v + 0.6, Y0, 20.2); s.box(c + 1.12, PT.u1, v, PT.back, Y0, 20.2); s.box(c - 1.12, c + 1.12, v + 2, PT.back, Y0, 20.2); s.box(c - 1.12, c + 1.12, v, v + 2, 11.6, 20.2); s.post(PT.u1 - 0.55, v + 0.75, 1.0, 3, 22);
    s.box(c - 1.12, c + 1.12, v, v + 2, 5, sill); s.box(c - 1.5, c + 1.5, v - 0.5, v, 5, sill); for (let i = 0; i < 8; i++) s.box(c - 1.6 - i * 0.16, c + 1.6 + i * 0.16, v - 0.5 - (i + 1) * 0.36, v - 0.5 - i * 0.36, 5, sill - (i + 1) * ((sill - 7.34) / 8));
    s.box(NW.u0, PT.u0, NW.v0, NW.v1, Y0, NW.roof); s.box(PT.u0, NE.u0, PT.back, NW.v1, Y0, NW.roof); s.prism([[-3.75, -14.3], [-2.9, -15.25], [-1, -15.25], [-0.15, -14.3]], 11.75, NW.roof);
    s.box(LW.u0, NW.u0, LW.v0, LW.v1, -2, LW.deck); s.box(LW.u0 + 1.5, NW.u0, LW.a, LW.b, LW.deck, LW.roof); s.box(LW.u0, LW.u0 + 3.2, -1.2, LW.v1, LW.deck, 12.6); for (const z of [LW.v0, LW.v1 - 0.34]) s.box(LW.u0, NW.u0, z, z + 0.34, LW.deck, LW.par + 0.1);
    s.box(LK.u0, LK.u1, NW.v1, LK.v1, -2, LK.roof);
    s.box(SB.u0, SB.u1, LK.v1, SB.r0, -2, SB.flat); s.box(SB.u0, SB.u1, SB.r0, SB.v1, -2, 18.2); for (let i = 0; i < 4; i++) s.box(SB.u0, SB.u1, SB.r0 + 0.5 + i * 1.02, SB.v1 + 0.1 - i * 1.18, 18, 18.75 + i * 0.75); s.box(12.5, 14.1, 15.3, 16.7, 18, 22.6); s.prism([[3.9, 9.9], [3.9, 14.4], [2.95, 13.65], [2.95, 10.65]], -2, 16.8);
    const [x, z] = F.xz(c, v + 1.1); ctx.addLamp(x, BASE + 10.8, z, { intensity: 0.8 });
    return lod;
  },
};

export default hall;
