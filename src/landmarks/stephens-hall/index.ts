/**
 * Stephens Hall (John Galen Howard, 1923; built as the student union): Tudor Gothic in cream stucco. A tall block with
 * octagonal corner turrets and two-storey oriels, the vaulted passage from South Drive down to Faculty Glade beside it,
 * a three-storey wing to the north-east, and the long wing to the south with its round-ended bay, balustraded terrace,
 * chimney stacks and roof pergolas.
 *
 * Evidence
 * - 0.5 m lidar surface (2021): all roofs, parapets, turret tops, chimneys, terraces, pergolas and the annex.
 * - Photographs: "Stephens Hall HDR" (Flickr, west front), "Stephens Hall, University of California, Berkeley DSC04890"
 *   (Commons, north court and passage), the access guide's two pictures, "Afternoon Shadows" and "UC Berkeley" (Flickr,
 *   the west bay from below), the 1940 lawn forum negative (Commons, tall block from the north-west), "Passage" (Flickr).
 * Approximate: the east and south fronts (hidden by trees, no photographs found) repeat the window pattern of the west.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type UV, type WallRef } from '../halls/kit';
import { archLine, archedWall, block, coping, corbel, eastWall, facets, glazing, gothicWall, leader, newel, northWall, octagon, on, rail, southWall, stack, string, turret, wallLamp, westWall, type Lights, type Style } from '../gothic/parts';
import { balustrade } from '../hearst-gymnasium/parts';

const BASE = 89.05;
const F = new Frame(25.9792, 82.5384, (-17.103 * Math.PI) / 180, BASE);
const P3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const ST: Style = { wall: 0xd7caa6, trim: 0xcbbe98, sash: 0x75817f, depth: 0.22 };
const ROOF = 0xc3c1ba;
const BRICK = 0x93574a;

// plan (u east, v south) and heights above the base
const T = { u0: -4.6, u1: 4.4, v0: -21.0, v1: -4.2, roof: 25.5, top: 26.9, horn: 28.1 };
const E1 = { u0: 4.4, u1: 14.0, v0: -13.2, v1: -4.2, roof: 22.7, top: 24.1, nu: 10.9, nv: -18.0 };
const N = { u0: 10.1, u1: 22.0, v0: -32.8, v1: -12.4, roof: 18.8, top: 20.2 };
const W = { u0: -18.0, u1: -4.1, v0: -12.9, v1: 26.0, roof: 16.3, top: 17.8, up: -16.4, ter: 7.9 };
const SB = { v0: 18.2, u1: 4.3, ev: 17.9 };
const PASS = { u: 7.55, half: 1.85, v0: -21.6, v1: -4.2, floor: 7.3, low: 4.9, spring: 8.95, deck: 11.35, hall: 2.35, hv0: -21.0, hv1: -7.7, hs: 9.05, hr: 2.0 };
const Y0 = -0.8;
/** Steps along the tall block's north wall: u from, u to, height. */
const COURT: [number, number, number][] = [0, 1, 2, 3, 4].map((i) => [0.6 + i * 0.6, 1.2 + i * 0.6, 6.72 + i * 0.16]);

/** Milky wall lanterns: wall, place, height. */
const LAMPS: [WallRef, number, number][] = [[westWall(N.u0, N.v0), 7.15, 10.0], [northWall(E1.u0, T.v0 + 0.35), 0.9, 10.0], [westWall(W.up, 0), -0.25, 10.7], [westWall(W.up, 0), 4.35, 14.5], [westWall(W.up, 0), 12.95, 10.7]];

const three = (s: number, y: number, t = 2, lh = 1.24): Lights => ({ s, y: y - 0.06, n: 3, t, lw: 0.72, lh });
const two = (s: number, y: number, t = 1, lh = 1.95, lw = 0.86): Lights => ({ s, y, n: 2, t, lw, lh });
const one = (s: number, y: number, t = 1, lh = 1.9, lw = 0.8): Lights => ({ s, y, n: 1, t, lw, lh, near: true });

function face(k: HallKit, w: WallRef, len: number, y0: number, y1: number, wins: Lights[], strings: number[] = [], roof = 0): void {
  gothicWall(k, w, len, y0, y1, wins, ST);
  for (const y of strings) string(k, w, 0, len, y, ST);
  if (roof) coping(k, w, 0, len, roof, y1, ST);
}

export function northWing(k: HallKit): void {
  const S = [8.0, 15.1, 19.05];
  const ww = westWall(N.u0, N.v0);
  face(k, ww, E1.nv - N.v0, 5, N.top, [two(2.0, 8.4), two(5.3, 8.4), two(8.8, 8.4), two(2.0, 11.9), two(5.3, 11.9), two(8.8, 11.9), two(2.5, 15.45, 2, 1.2), two(4.7, 15.45, 2, 1.2), two(8.4, 15.9, 1, 1.5, 0.6), two(12.4, 15.45, 2, 1.2)], S, N.roof);
  leader(k, ww, 0.8, 7.2, 18.7, ST.trim);
  // north end with the oriel over the side door
  const nw = northWall(N.u1, N.v0), nl = N.u1 - N.u0, sc = 5.2, half = 1.55, cant = 1.0, pr = 1.25;
  const door = { s0: sc + 0.75, s1: sc + 1.75, y0: 7.9, y1: 10.1, arch: false, fill: 'door' as const, doorColor: 0x8e9b9c };
  gothicWall(k, nw, nl, 3, N.top, [one(1.2, 8.4), two(sc - 0.5, 8.4), one(10.7, 8.4), one(1.2, 11.9), one(10.7, 11.9)], ST, [door]);
  for (const y of S) string(k, nw, 0, nl, y, ST);
  coping(k, nw, 0, nl, N.roof, N.top, ST);
  corbel(k, nw, sc, half, cant, pr, 10.75, 11.3, ST);
  facets(nw, sc, half, cant, pr).forEach(({ w, len }, i) => {
    const m = len / 2;
    face(k, w, len, 11.3, N.top, i === 1 ? [three(m, 11.9, 1, 1.9), three(m, 15.45, 2, 1.2)] : [one(m, 11.9), one(m, 15.45, 2, 1.2)], S.slice(1));
  });
  k.hpoly('stone', [[N.u1 - sc + half + cant, N.v0], [N.u1 - sc - half - cant, N.v0], [N.u1 - sc - half, N.v0 - pr], [N.u1 - sc + half, N.v0 - pr]], [], N.top + 0.02, ST.trim);
  k.box('paving', N.u1 - sc - 2.4, N.u1 - sc - 0.4, 6, 7.9, N.v0 - 1.4, N.v0, BRICK); k.box('paving', N.u1 - sc - 3.3, N.u1 - sc - 2.4, 6, 7.65, N.v0 - 1.4, N.v0, BRICK);
  // creek side and the short south wall
  const rows = [4.9, 8.4, 11.9].flatMap((y) => [2.6, 6.4, 10.2, 14.0, 17.8].map((s) => two(s, y)));
  face(k, eastWall(N.u1, N.v1), N.v1 - N.v0, -1.5, N.top, [...rows, ...[2.6, 6.4, 10.2, 14.0, 17.8].map((s) => two(s, 15.45, 2, 1.2))], S, N.roof);
  face(k, southWall(E1.u1, N.v1), N.u1 - E1.u1, -1.5, N.top, [4.9, 8.4, 11.9].flatMap((y) => [two(2.1, y), two(5.8, y)]).concat([two(2.1, 15.45, 2, 1.2), two(5.8, 15.45, 2, 1.2)]), S, N.roof);
  k.hpoly('roof', [[N.u0, N.v0], [N.u1, N.v0], [N.u1, N.v1], [E1.u1, N.v1], [E1.u1, E1.v0], [E1.nu, E1.v0], [E1.nu, E1.nv], [N.u0, E1.nv]], [], N.roof, ROOF);
  k.box('stone', 13.6, 20.2, N.roof, 20.0, -18.2, -13.0, ST.wall);
}

export function passageBlock(k: HallKit): void {
  const S = [8.0, 15.1, 19.05, 22.9];
  const na = northWall(E1.nu, E1.nv), nl = E1.nu - E1.u0;
  face(k, na, nl, 11, E1.top, [two(1.9, 20.6, 1, 1.4), one(4.4, 20.6, 1, 1.4), two(1.9, 17.1, 1, 1.4), one(4.4, 17.1, 1, 1.4), two(1.9, 13.0, 1, 1.7), one(4.4, 13.0, 1, 1.7)], S.slice(1), E1.roof);
  face(k, eastWall(E1.nu, E1.v0), E1.v0 - E1.nv, N.roof, E1.top, [two(2.4, 20.6, 1, 1.4)], [22.9], E1.roof);
  face(k, northWall(E1.u1, E1.v0), E1.u1 - E1.nu, N.roof, E1.top, [one(1.5, 20.6, 1, 1.4)], [22.9], E1.roof);
  face(k, eastWall(E1.u1, E1.v1), E1.v1 - E1.v0, Y0, E1.top, [4.9, 8.4, 11.9, 16.2, 20.2].flatMap((y) => [two(2.6, y, 1, 1.7), two(6.4, y, 1, 1.7)]), S, E1.roof);
  // south front with the lower mouth of the passage
  const sw = southWall(E1.u0, E1.v1), sl = E1.u1 - E1.u0, a = { s: PASS.u - E1.u0, half: PASS.half, foot: 0, spring: PASS.spring, rise: PASS.half };
  archedWall(k, sw, sl, Y0, 11.3, a, 0.5, ST);
  face(k, sw, sl, 11.3, E1.top, [11.9, 16.2, 20.2].flatMap((y) => [two(1.7, y, 1, 1.7), two(4.8, y, 1, 1.7), two(7.9, y, 1, 1.7)]), S.slice(1), E1.roof);
  glazing(k, sw, two(7.9, 8.2), ST, 0.02); k.panel('glass', sw, 7.1, 8.7, 8.2, 10.1, 0.01, 0xffffff);
  k.hpoly('roof', [[E1.u0, E1.nv], [E1.nu, E1.nv], [E1.nu, E1.v0], [E1.u1, E1.v0], [E1.u1, E1.v1], [E1.u0, E1.v1]], [], E1.roof, ROOF);
  // gate in front: arch, buttressed piers, name, balustrade
  const gl = N.u0 - E1.u0, gw = northWall(N.u0, PASS.v0), ga = { ...a, s: N.u0 - PASS.u, foot: PASS.floor - 1 };
  archedWall(k, gw, gl, 5, PASS.deck, ga, 0.6, ST, 0.26);
  k.hpoly('roof', [[E1.u0, PASS.v0], [N.u0, PASS.v0], [N.u0, E1.nv], [E1.u0, E1.nv]], [], PASS.deck, ROOF);
  for (const s of [0.36, gl - 0.62]) for (const [b, y0, y1, o, c] of [[0.42, 5, 9.0, 0.62, ST.wall], [0.46, 9.0, 9.12, 0.68, ST.trim], [0.36, 9.12, 10.0, 0.4, ST.wall], [0.4, 10.0, 10.12, 0.46, ST.trim], [0.3, 10.12, 10.7, 0.2, ST.wall]] as const) k.wbox('stone', gw, s - b, s + b, y0, y1, 0, o, c, 'bk');
  string(k, gw, 0, gl, PASS.deck + 0.05, ST, 0.14); balustrade(k, gw, 0, gl, PASS.deck, 0.95, ST.trim, gl, 0.22);
  if (k.detail < 2) lettering(k, gw, ga.s, 11.03, 'STEPHENS HALL', 0.2, 0x5d5a4c, 0.02, 0.035);
  for (const [w, a, y] of LAMPS) wallLamp(k, w, a, y);
  vault(k);
}

/** The passage: a chamber in three groined bays with ribs and lanterns, then brick steps under a plain barrel. */
function vault(k: HallKit): void {
  const { u, half, v0, v1, floor, low, spring, hall: R, hv0, hv1, hs, hr } = PASS, seg = k.detail === 0 ? 14 : 6, wall = 0xcfc09a, rib = 0xbfb193;
  // barrel over the steps
  const line = archLine({ s: 0, half, foot: low - 0.4, spring, rise: half }, seg);
  for (let i = 1; i < line.length; i++) { const [a, p] = line[i - 1], [b, q] = line[i]; k.quad('stone', [u + a, p, v1 - 0.5], [u + a, p, hv1], [u + b, q, hv1], [u + b, q, v1 - 0.5], wall, 0.78); }
  if (k.detail === 2) { k.hpoly('stone', [[u - half, v0], [u + half, v0], [u + half, hv1], [u - half, hv1]], [], floor, BRICK); k.box('stone', u - R, u + R, floor, hs + hr, hv0 - 0.02, hv0, 0x4a463c); return; }
  // chamber: end walls round the arches, side walls up to the wall ribs, the groined ceiling
  const ring = (w: WallRef, s: number) => archedWall(k, w, 2 * R, floor, hs + hr + 0.05, { s, half, foot: floor, spring, rise: half }, 0.01, { ...ST, wall }, 0.22);
  ring(southWall(u - R, hv0), R); ring(northWall(u + R, hv1), R);
  const bays = 3, bl = (hv1 - hv0) / bays, n = k.detail ? 4 : 10, H = (x: number, z: number) => hs + hr * Math.sqrt(Math.max(0, 1 - Math.min(Math.abs(x) / R, Math.abs(z) / (bl / 2)) ** 2)) ** 0.9;
  const pt = (b: number, i: number, j: number, d = 0): [number, number, number] => { const x = -R * Math.cos((Math.PI * i) / n), z = -(bl / 2) * Math.cos((Math.PI * j) / n); return [u + x, H(x, z) - d, hv0 + (b + 0.5) * bl + z]; };
  for (let b = 0; b < bays; b++) {
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) k.quad('stone', pt(b, i, j + 1), pt(b, i, j), pt(b, i + 1, j), pt(b, i + 1, j + 1), wall, 0.84);
    for (const e of [0, n]) for (let j = 0; j < n; j++) { const p = pt(b, e, j), q = pt(b, e, j + 1), lo = (r: number[]): [number, number, number] => [r[0], floor, r[2]]; if (e) k.quad('stone', lo(p), lo(q), q, p, wall, 0.82); else k.quad('stone', lo(q), lo(p), p, q, wall, 0.82); }
    // ribs: groins, transverse arches, ridges
    const bar = (p: [number, number, number], q: [number, number, number], t = 0.07) => { const dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz) || 1, a = (-dz / l) * t, c = (dx / l) * t, o = (r: number[], s: number, y: number): [number, number, number] => [r[0] + a * s, r[1] - y, r[2] + c * s]; k.quad('stone', o(p, 1, 0.13), o(q, 1, 0.13), o(q, -1, 0.13), o(p, -1, 0.13), rib, 1); k.quad('stone', o(p, -1, 0.13), o(q, -1, 0.13), o(q, -1.2, -0.03), o(p, -1.2, -0.03), rib, 0.86); k.quad('stone', o(q, 1, 0.13), o(p, 1, 0.13), o(p, 1.2, -0.03), o(q, 1.2, -0.03), rib, 0.86); };
    for (let i = 0; i < n; i++) {
      bar(pt(b, i, i), pt(b, i + 1, i + 1)); bar(pt(b, i, n - i), pt(b, i + 1, n - i - 1));
      if (b) bar(pt(b, i, 0), pt(b, i + 1, 0), 0.1);
      if (!k.detail) { bar(pt(b, i, n / 2), pt(b, i + 1, n / 2), 0.05); bar(pt(b, n / 2, i), pt(b, n / 2, i + 1), 0.05); }
    }
    for (const e of [-1, 1]) for (const f of b === bays - 1 ? [0, 1] : [0]) k.lathe('stone', u + e * (R - 0.04), hs - 0.42, hv0 + (b + f) * bl, [[0.03, 0], [0.13, 0.12], [0.2, 0.34], [0.24, 0.5]], rib, 8);
    const c = hv0 + (b + 0.5) * bl, top = hs + hr;
    k.lathe('stone', u, top - 0.42, c, [[0.05, 0], [0.2, 0.1], [0.3, 0.34]], rib, 8); k.column('metal', u, c, top - 0.75, top - 0.4, 0.015, 0.015, 0x2c2d2b, 4);
    octagon(k, u, c, 0.15, 0.15, top - 1.45, top - 0.8, 0xf6dfa8, false, 6); for (const y of [top - 1.5, top - 0.82]) octagon(k, u, c, 0.18, 0.18, y, y + 0.07, 0x2c2d2b, true, 6);
  }
  // floor and steps
  const sv = v1 - 3.2, N2 = 14;
  k.hpoly('paving', [[u - half, v0 - 0.3], [u + half, v0 - 0.3], [u + half, hv0], [u + R, hv0], [u + R, hv1], [u + half, hv1], [u + half, sv], [u - half, sv], [u - half, hv1], [u - R, hv1], [u - R, hv0], [u - half, hv0]], [], floor, BRICK);
  for (let i = 0; i < N2; i++) { const a = sv + (i * 3.2) / N2, y = floor - ((i + 1) * (floor - low)) / N2; k.quad('paving', [u - half, y, a], [u + half, y, a], [u + half, y + (floor - low) / N2, a], [u - half, y + (floor - low) / N2, a], BRICK, 0.8); k.hpoly('paving', [[u - half, a], [u + half, a], [u + half, a + 3.2 / N2], [u - half, a + 3.2 / N2]], [], y, BRICK); }
  for (const e of [-1, 1]) k.quad('metal', [u + e * (half - 0.08), floor + 0.9, sv], [u + e * (half - 0.08), low + 0.9, v1], [u + e * (half - 0.08), low + 0.84, v1], [u + e * (half - 0.08), floor + 0.84, sv], 0x8a7f66);
}

// Horseshoe stair from South Drive down to the west court: landing, upper flight, two flights sweeping forward.
const HS = { u: -29.4, v: -3.05, c: Math.cos((-31.4 * Math.PI) / 180), s: Math.sin((-31.4 * Math.PI) / 180), top: 4.15, land: 3.52, foot: 1.62 };
const hs = (a: number, b: number): UV => [HS.u + a * HS.c - b * HS.s, HS.v + a * HS.s + b * HS.c];
const FLIGHT = { a0: 1.6, b0: 0.35, a1: 5.5, b1: 2.5, w: 0.85, n: 11 };
/** Treads as plan polygons with their heights (drawn and solid). */
function treads(): { pts: UV[]; y: number }[] {
  const out: { pts: UV[]; y: number }[] = [{ pts: [hs(-1.75, -1.35), hs(1.75, -1.35), hs(1.75, 1.4), hs(-1.75, 1.4)], y: HS.land }];
  for (let i = 0; i < 4; i++) out.push({ pts: [hs(-0.9, -1.35 - i * 0.55), hs(0.9, -1.35 - i * 0.55), hs(0.9, -1.9 - i * 0.55), hs(-0.9, -1.9 - i * 0.55)], y: HS.land + ((i + 1) * (HS.top - HS.land)) / 4 });
  const { a0, b0, a1, b1, w, n } = FLIGHT, L = Math.hypot(a1 - a0, b1 - b0), da = (a1 - a0) / n, db = (b1 - b0) / n, na = (-(b1 - b0) / L) * w, nb = ((a1 - a0) / L) * w;
  for (const e of [-1, 1]) for (let i = 0; i < n; i++) { const a = a0 + i * da, b = b0 + i * db; out.push({ pts: [hs(e * (a + na), b + nb), hs(e * (a - na), b - nb), hs(e * (a + da - na), b + db - nb), hs(e * (a + da + na), b + db + nb)], y: HS.land - ((i + 0.6) * (HS.land - HS.foot)) / n }); }
  return out;
}
const newels: [number, number, number, number][] = [[1.75, 1.45, 1, HS.land], [-1.75, 1.45, 1, HS.land], [0.95, -1.35, 1, HS.land], [-0.95, -1.35, 1, HS.land], [0.95, -3.6, 2, HS.top], [-0.95, -3.6, 2, HS.top], [5.15, 3.35, 0, HS.foot], [-5.15, 3.35, 0, HS.foot], [5.95, 1.8, 0, HS.foot], [-5.95, 1.8, 0, HS.foot]];

export function horseshoe(k: HallKit): void {
  for (const t of treads()) block(k, k.detail === 2 ? 'stone' : 'paving', t.pts, 0.8, t.y, 0x8f4f42, 0x7d453a);
  const P = (a: number, b: number, y: number): [number, number, number] => { const [u, v] = hs(a, b); return [u, y, v]; }, { land, foot, top } = HS, g = 0.02;
  if (k.detail < 2) for (const [a, b, , y] of newels) { const [u, v] = hs(a, b); k.sub(u, v, -31.4, () => newel(k, 0, 0, 0.8, y + 1.15, ST)); }
  rail(k, P(-1.6, 1.45, land + g), P(1.6, 1.45, land + g), ST, 0.8);
  for (const e of [-1, 1]) {
    const r = (a: [number, number, number], b: [number, number, number]) => (e > 0 ? rail(k, a, b, ST, 0.8) : rail(k, b, a, ST, 0.8));
    r(P(e * 1.85, 1.5, land + 0.05), P(e * 5.0, 3.28, foot + 0.1)); r(P(e * 2.2, -0.35, land + 0.02), P(e * 5.8, 1.7, foot + 0.1));
    r(P(e * 0.95, -1.4, land + 0.05), P(e * 2.2, -0.35, land + 0.02)); r(P(e * 0.95, -3.45, top + 0.05), P(e * 0.95, -1.5, land + 0.1));
  }
  // ivy over the banks on both sides, a clipped shrub behind the east flight
  if (k.detail < 2) for (const [a, b, y, r] of [[-3.4, -1.2, 3.1, 1.1], [-4.9, 0.1, 2.5, 1.1], [-6.5, 1.0, 1.9, 1.0], [-5.6, -1.7, 2.9, 1.3], [-2.4, -2.9, 3.6, 1.0], [-7.6, -0.6, 2.3, 1.2], [3.2, -1.4, 3.0, 1.0], [2.2, -3.2, 3.5, 1.0], [4.8, -2.8, 2.9, 1.2]]) { const [u, v] = hs(a, b); k.bush(u, v, y, r, r > 1.05 ? 0x3c5630 : 0x47633a, 0.6); }
  if (k.detail < 2) for (const [a, b] of [[6.4, 0.2], [7.4, 1.2]]) { const [u, v] = hs(a, b); k.bush(u, v, 1.5, 1.1, 0x3f5b36, 0.95); }
  // bench and plaque under the landing
  const b = [hs(-1.9, 2.15), hs(0, 2.35), hs(1.9, 2.15), hs(1.7, 1.55), hs(-1.7, 1.55)]; block(k, 'stone', b, 1.0, 2.05, ST.trim);
  if (k.detail < 2) { const w = { p0: hs(-1.75, 1.6), dir: [HS.c, HS.s] as UV }; k.panel('metal', w, 1.4, 2.1, 2.5, 3.1, 0.015, 0x4b4335); }
}

export function tallBlock(k: HallKit): void {
  const S = [8.0, 12.3, 18.4, 25.3], R = 1.25, h = { half: 1.7, cant: 1.1, pr: 1.2 };
  const tall = (s: number, n = 2): Lights => ({ s, y: 20.0, n, t: 2, lw: 0.72, lh: 2.0, arch: true });
  const oriel = (w: WallRef, sc: number) => {
    corbel(k, w, sc, h.half, h.cant, h.pr, 16.7, 18.1, ST);
    facets(w, sc, h.half, h.cant, h.pr).forEach(({ w: fw, len }, i) => face(k, fw, len, 18.1, 24.9, [{ s: len / 2, y: 18.9, n: i === 1 ? 3 : 1, t: 3, lw: i === 1 ? 0.86 : 0.8, lh: 1.52, arch: true }], [18.4, 24.4]));
    const q = on(w); k.upPoly('stone', [q(sc - h.half - h.cant, 0, 25.25), q(sc + h.half + h.cant, 0, 25.25), q(sc + h.half, h.pr, 24.9), q(sc - h.half, h.pr, 24.9)], ST.trim);
  };
  const nw = northWall(T.u1, T.v0), l = T.u1 - T.u0, d = T.v1 - T.v0;
  face(k, nw, l, 4, T.top, [two(2.6, 9.2), two(6.4, 9.2), two(2.6, 13.3, 1, 1.8), two(6.4, 13.3, 1, 1.8)], S, T.roof); oriel(nw, l / 2);
  const sw = southWall(T.u0, T.v1);
  face(k, sw, l, 4, T.top, [two(6.4, 8.8), two(6.4, 13.3, 1, 1.8)], S, T.roof); oriel(sw, l / 2);
  const ww = westWall(T.u0, T.v0);
  face(k, ww, d, 3.5, T.top, [tall(3.1), tall(5.6), tall(11.5), tall(14.0)], S, T.roof);
  stack(k, ww, 8.55, 1.55, 1.1, 3.5, 27.2, 31.3, ST);
  face(k, eastWall(T.u1, T.v1), d, E1.roof, T.top, [], [25.3], T.roof);
  for (const [u, v] of [[T.u0 + 0.35, T.v0 + 0.35], [T.u1 - 0.35, T.v0 + 0.35], [T.u0 + 0.35, T.v1 - 0.35], [T.u1 - 0.35, T.v1 - 0.35]]) turret(k, u, v, R, v < -10 ? 4 : 3, T.horn, ST, S);
  k.hpoly('roof', [[T.u0, T.v0], [T.u1, T.v0], [T.u1, T.v1], [T.u0, T.v1]], [], T.roof, ROOF);
  // foot of the north wall: planting box, brick steps with two rails, the court's planter
  string(k, nw, 1.3, l, 7.9, ST, 0.4);
  const tub = (u0: number, u1: number, v0: number, v1: number, y: number) => { for (const [a, b, c, e] of [[u0, u1, v1 - 0.3, v1], [u0, u1, v0, v0 + 0.3], [u0, u0 + 0.3, v0 + 0.3, v1 - 0.3], [u1 - 0.3, u1, v0 + 0.3, v1 - 0.3]]) { k.box('stone', a, b, 5, y - 0.12, c, e, ST.wall); k.box('paving', a, b, y - 0.12, y, c, e, 0x8f4f42); } k.hpoly('plant', [[u0 + 0.3, v0 + 0.3], [u1 - 0.3, v0 + 0.3], [u1 - 0.3, v1 - 0.3], [u0 + 0.3, v1 - 0.3]], [], y - 0.2, 0x4b3a2b); };
  tub(2.6, 6.6, -28.3, -25.0, 7.75); tub(-0.6, 4.0, -22.6, -21.0, 7.75);
  if (k.detail < 2) for (let i = 0; i < 5; i++) k.bush(0.1 + i * 0.8, -21.8, 7.75, 0.42, 0x4d6a3a, 0.8);
  for (let i = 0; i < COURT.length; i++) k.box('paving', COURT[i][0], COURT[i][1], 5.5, COURT[i][2], -24.2, -22.6, BRICK);
  for (const v of [-24.2, -22.75]) { const p: [number, number][] = [[4.0, 7.45], [3.4, 7.45], [0.4, 6.55], [-0.2, 6.55]]; for (let i = 1; i < 4; i++) k.quad('metal', [p[i][0], p[i][1] + 0.86, v], [p[i - 1][0], p[i - 1][1] + 0.86, v], [p[i - 1][0], p[i - 1][1] + 0.93, v], [p[i][0], p[i][1] + 0.93, v], 0x24282b), k.quad('metal', [p[i - 1][0], p[i - 1][1] + 0.86, v - 0.03], [p[i][0], p[i][1] + 0.86, v - 0.03], [p[i][0], p[i][1] + 0.93, v - 0.03], [p[i - 1][0], p[i - 1][1] + 0.93, v - 0.03], 0x24282b); if (k.detail < 2) for (const [u, y] of [[4, 7.4], [3.4, 7.4], [1.9, 7.0], [0.4, 6.5], [-0.2, 6.5]]) k.box('metal', u - 0.03, u + 0.03, y - 0.2, y + 0.92, v - 0.03, v + 0.03, 0x24282b); }
  for (const [u, v] of [[8.6, -27.4], [8.6, -29.2]]) { octagon(k, u, v, 0.16, 0.1, 6.9, 8.0, 0x5b6876, false); octagon(k, u, v, 0.14, 0.05, 8.0, 8.2, 0x5b6876); }
}

export function southWing(k: HallKit): void {
  const S = [12.75, 16.65], roof = W.roof, top = W.top;
  // north end, with the two long windows
  const five = (s: number, y: number): Lights => ({ s, y, n: 5, t: 2, lw: 0.64, lh: 1.14 });
  const nw = northWall(T.u0, W.v0), nl = T.u0 - W.u0;
  face(k, nw, nl, 3, top, [five(5.3, 8.7), five(5.3, 13.0)], [7.5, ...S], roof); leader(k, nw, 1.5, 5, 16.4, ST.trim); leader(k, nw, nl - 0.7, 5, 16.4, ST.trim);
  // round-ended bay
  const bw = westWall(W.u0, W.v0);
  face(k, bw, 1.1, 0, top, [], [7.5, ...S]);
  facets(bw, 4.25, 1.6, 1.55, 4.2, 2.7).forEach(({ w, len }, i) => {
    const m = len / 2, mid = i === 2, end = i === 0 || i === 4;
    const ws: Lights[] = [mid ? two(m, 5.1, 1, 1.7) : one(m, 5.1, 1, 1.7, 0.84), mid ? three(m, 8.66, 2, 1.36) : two(m, 8.6, 2, 1.36, 0.76), mid ? three(m, 13.0, 2, 1.36) : two(m, 12.94, 2, 1.36, 0.76)];
    if (i > 2) ws.push(end ? one(m, 2.2, 1, 1.4, 0.72) : two(m, 2.2, 1, 1.4, 0.66));
    face(k, w, len, 0, top, ws, [7.5, ...S]); coping(k, w, 0, len, roof, top, ST);
  });
  const C = W.v0 + 4.25;
  k.hpoly('roof', [[W.u0 + 0.4, C - 3.1], [W.u0 - 2.7, C - 3.1], [W.u0 - 4.1, C - 1.6], [W.u0 - 4.1, C + 1.6], [W.u0 - 2.7, C + 3.1], [W.u0 + 0.4, C + 3.1]], [], roof + 0.01, ROOF);
  // terrace storey: five bays of windows, a cellar row below, the balustrade on top
  const v0 = C + 3.15, tw = westWall(W.u0 - 0.2, v0), tl = SB.v0 - v0, mids = [0, 1, 2, 3].map((i) => -3.3 + 5.15 * i - v0);
  const cellar = { s0: mids[1] - 1.1, s1: mids[1] + 1.1, y0: 1.55, y1: 4.0, fill: 'door' as const, doorColor: 0x5b5a50 };
  gothicWall(k, tw, tl, Y0, W.ter, [...mids.map((s): Lights => ({ s, y: 5.0, n: 3, lw: 0.76, lh: 2.05 })), ...mids.filter((_, i) => i !== 1).map((s): Lights => ({ s, y: 2.2, n: 3, lw: 0.76, lh: 1.75 }))], ST, [cellar]);
  string(k, tw, 0, tl, W.ter - 0.2, ST);
  const box = [3.9 - v0, 9.3 - v0] as const;
  balustrade(k, tw, 0, box[0], W.ter, 0.85, ST.trim, 4.5, 0.6); balustrade(k, tw, box[1], tl, W.ter, 0.85, ST.trim, 4.5, 0.6);
  k.hpoly('paving', [[W.u0 - 0.2, v0], [W.up, v0], [W.up, SB.v0], [W.u0 - 0.2, SB.v0]], [], W.ter, 0xb59b82);
  // the two storeys behind it, the chamber that steps forward, the chimneys
  const uw = westWall(W.up, v0);
  face(k, uw, tl, W.ter, top, [three(-2.6 - v0, 8.75), three(15.4 - v0, 8.75), three(-2.6 - v0, 12.95), three(6.6 - v0, 13.1), three(15.4 - v0, 12.95)], S, roof);
  face(k, westWall(W.u0 - 0.2, 3.9), 5.4, W.ter, 13.0, [three(2.7, 8.9)], [12.85]);
  face(k, northWall(W.up, 3.9), 1.8, W.ter, 13.0, [], [12.85]); face(k, southWall(W.u0 - 0.2, 9.3), 1.8, W.ter, 13.0, [], [12.85]); k.hpoly('stone', [[W.u0 - 0.2, 3.9], [W.up, 3.9], [W.up, 9.3], [W.u0 - 0.2, 9.3]], [], 13.0, ST.trim);
  for (const v of [2.2, 10.9]) stack(k, uw, v - v0, 1.4, 0.95, W.ter, 18.9, 21.35, ST);
  face(k, southWall(W.u0, C + 3.1), W.up - W.u0, W.ter, top, [], S);
  // south-west corner block, south front
  const cl = W.v1 - SB.v0, cw = westWall(W.u0 - 0.3, SB.v0);
  face(k, cw, cl, Y0, top, [one(1.3, 8.9), one(6.6, 8.9), one(1.3, 13.1), one(6.6, 13.1), two(1.6, 5.0), two(6.2, 5.0)], [7.7, ...S], roof); stack(k, cw, 4.0, 1.4, 1.0, Y0, 18.9, 21.2, ST);
  face(k, northWall(W.up, SB.v0), W.up - W.u0 + 0.3, W.ter, top, [{ s: 1.0, y: 9.0, n: 1, lw: 0.7, lh: 1.1 }], S);
  const sw = southWall(W.u0 - 0.3, W.v1), sl = SB.u1 - W.u0 + 0.3;
  face(k, sw, sl, Y0, top, [2.6, 7.4, 20.2].flatMap((s) => [three(s, 8.75), three(s, 12.95)]).concat([three(20.2, 5.0, 1, 2.0)]), [7.7, ...S], roof);
  // stair tower and the garage with a deck on it
  for (const [w, l] of [[westWall(-7.7, W.v1), 6.4], [southWall(-7.7, 32.4), 6.5], [eastWall(-1.2, 32.4), 6.4]] as [WallRef, number][]) face(k, w, l, Y0, 19.8, [one(l / 2, 8.9), one(l / 2, 13.1)], [7.7, 16.65, 19.0]);
  k.hpoly('roof', [[-7.7, W.v1], [-1.2, W.v1], [-1.2, 32.4], [-7.7, 32.4]], [], 19.75, ROOF); k.box('stone', -5.4, -2.0, 19.7, 21.4, 25.6, 31.0, ST.wall);
  const gl: Lights[] = [2.2, 6.0, 9.2].map((s) => ({ s, y: 2.6, n: 2, lw: 0.7, lh: 1.5 }));
  face(k, westWall(-17.5, W.v1), 10.8, -2, 5.75, gl, [5.6]); face(k, southWall(-17.5, 36.8), 16.3, -2, 5.75, [3, 8, 13].map((s) => ({ s, y: 2.6, n: 2, lw: 0.7, lh: 1.5 })), [5.6]); face(k, eastWall(-1.2, 36.8), 10.8, -2, 5.75, [], [5.6]);
  k.hpoly('roof', [[-17.5, W.v1], [-1.2, W.v1], [-1.2, 36.8], [-17.5, 36.8]], [], 5.72, ROOF);
  // glade side: corner block, upper storeys set back over a chamber and a deck
  face(k, eastWall(SB.u1, W.v1), W.v1 - SB.ev, Y0, top, [two(2.3, 8.75, 2, 1.14), two(5.8, 8.75, 2, 1.14), two(2.3, 12.95, 2, 1.14), two(5.8, 12.95, 2, 1.14), two(2.3, 4.9), two(5.8, 4.9)], [7.7, ...S], roof);
  face(k, northWall(SB.u1, SB.ev), SB.u1 + 1.4, Y0, top, [three(2.8, 8.75), three(2.8, 12.95)], S, roof);
  face(k, eastWall(-1.4, SB.ev), 5.1, W.ter, top, [three(2.5, 8.75), three(2.5, 12.95)], S, roof);
  face(k, northWall(-1.4, 12.8), W.u1 * -1 - 1.4, 12.1, top, [], S.slice(1));
  face(k, eastWall(W.u1, 12.8), 12.8, 12.1, top, [three(2.3, 13.4, 2, 1.05), three(6.4, 13.4, 2, 1.05), three(10.5, 13.4, 2, 1.05)], S.slice(1), roof);
  face(k, eastWall(-1.4, 12.8), 12.8, W.ter, 13.0, [three(2.3, 8.75), three(6.4, 8.75), three(10.5, 8.75)], [12.85], 12.1);
  face(k, eastWall(-1.8, 0), 4.2, W.ter, top, [two(2.1, 8.75, 2, 1.14), two(2.1, 12.95, 2, 1.14)], S, roof); face(k, southWall(W.u1, 0), 2.3, 12.1, top, [], S.slice(1));
  k.hpoly('roof', [[W.u1, 0], [-1.4, 0], [-1.4, 12.8], [W.u1, 12.8]], [], 12.1, ROOF);
  const ew = eastWall(3.3, SB.ev), el = SB.ev - T.v1;
  gothicWall(k, ew, el, Y0, W.ter, [3, 7.4, 11.8, 16.2].map((s): Lights => ({ s, y: 4.6, n: 3, lw: 0.64, lh: 2.0 })), ST); string(k, ew, 0, el, W.ter - 0.2, ST); balustrade(k, ew, 0, el, W.ter, 0.9, ST.trim, 4.6, 0.5);
  k.hpoly('paving', [[-1.8, T.v1], [3.3, T.v1], [3.3, SB.ev], [-1.8, SB.ev]], [], W.ter, 0xb0a48c);
  // roofs and their pergolas
  k.hpoly('roof', [[W.u0, W.v0], [T.u0, W.v0], [T.u0, T.v1], [-1.8, T.v1], [-1.8, 0], [W.u1, 0], [W.u1, 12.8], [-1.4, 12.8], [-1.4, SB.ev], [SB.u1, SB.ev], [SB.u1, W.v1], [W.u0 - 0.3, W.v1], [W.u0 - 0.3, SB.v0], [W.up, SB.v0], [W.up, v0], [W.u0, v0]], [], roof, ROOF);
  for (const [a, b] of [[-9.2, 1.1], [12.3, 21.9]]) pergola(k, -15.7, -5.0, a, b, roof);
}

/** Roof garden frame: grey-green rafters on posts, just over the parapet. */
function pergola(k: HallKit, u0: number, u1: number, v0: number, v1: number, y: number): void {
  const c = 0x9fb0a8, n = k.detail === 2 ? 5 : k.detail ? 9 : 17;
  for (let i = 0; i <= n; i++) { const v = v0 + ((v1 - v0) * i) / n, t = k.detail === 2 ? 0.4 : k.detail ? 0.16 : 0.07; k.box('metal', u0 - 0.5, u1 + 0.5, y + 2.2, y + 2.42, v - t, v + t, c, ''); }
  if (k.detail === 2) return;
  for (const u of [u0, (u0 + u1) / 2, u1]) { k.box('metal', u - 0.08, u + 0.08, y + 2.0, y + 2.2, v0, v1, c, ''); for (const v of [v0 + 0.3, (v0 + v1) / 2, v1 - 0.3]) k.box('metal', u - 0.07, u + 0.07, y, y + 2.0, v - 0.07, v + 0.07, c); }
}

/** Landing of the passage on the glade side and its two flights. */
export function glade(k: HallKit): void {
  const { low } = PASS, pave = k.detail === 2 ? 'stone' : 'paving', mid = 3.4, end = 1.5;
  k.hpoly(pave, [[3.3, E1.v1], [11.4, E1.v1], [11.4, 0.2], [3.3, 0.2]], [], low, BRICK);
  const wall = (w: WallRef, l: number, y0: number, y1: number) => { k.wbox('stone', w, 0, l, y0, y1, -0.3, 0, ST.wall, ''); if (k.detail < 2) k.wbox('stone', w, -0.04, l + 0.04, y1, y1 + 0.1, -0.36, 0.06, ST.trim, ''); };
  wall(southWall(3.3, 0.2), 8.4, Y0, low + 0.9); wall(eastWall(11.4, -2.2), 2.0, Y0, low + 0.9);
  const flight = (n: number, fn: (i: number, t0: number, t1: number) => void) => { for (let i = 0; i < n; i++) fn(i, i / n, (i + 1) / n); };
  flight(9, (i, a, b) => k.box(pave, 11.4 + a * 2.5, 11.4 + b * 2.5, Y0, low - ((i + 1) * (low - mid)) / 9, -2.2, 0, BRICK));
  k.box(pave, 13.9, 18.0, Y0, mid, -2.2, 0, BRICK);
  flight(11, (i, a, b) => k.box(pave, 15.5, 17.8, Y0 - 1, mid - ((i + 1) * (mid - end)) / 11, a * 4.2, b * 4.2, BRICK));
  wall(northWall(18.0, -2.2), 6.6, Y0, mid + 0.9); wall(eastWall(18.1, 0), 2.2, Y0, mid + 0.9); wall(southWall(11.4, 0.2), 4.0, Y0, mid + 0.9);
}

const hall: Landmark = {
  id: 'stephens-hall',
  name: 'Stephens Hall',
  replaces: ['w24025424'],
  views: [
    { name: 'Stephens Hall from South Drive', pos: P3(-48, 5.4, 2), target: P3(-12, 12, 0) },
    { name: 'Stephens Hall, north court', pos: P3(-5, 8.1, -42), target: P3(9, 11.5, -20) },
    { name: 'Stephens Hall passage', pos: P3(7.6, 9.1, -24), target: P3(7.5, 8.4, 0) },
    { name: 'Stephens Hall, west bay', pos: P3(-30, 3.2, 9), target: P3(-18, 11, -8) },
  ],
  clearTrees: [[7.6, -19, 3.2], [7.6, -2, 4], [14.5, 0.5, 3.4], [-9, 31, 7], [1, 8, 5], [-29.4, -3, 4.5], [-25, -4.5, 2], [-32.5, 1.2, 2]].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  clearProps: [[7.6, -19, 4], [7.6, -4, 5], [14, 0, 5], [4.7, -26.5, 3], [2, -23, 3],
    // the horseshoe stair, but for the lantern at its head
    ...[[0, 0.8, 4.2], [-4.4, 2.2, 3], [4.4, 2.2, 3], [0, -2.4, 1.4]].map(([a, b, r]) => [...hs(a, b), r])].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('stephens-hall', F, 40, hallMaterials(ctx, { bearing: (17.103 * Math.PI) / 180, slab: 1.2 }), (k) => { northWing(k); passageBlock(k); tallBlock(k); southWing(k); glade(k); horseshoe(k); }, 45, 170);
    const k = new HallKit(F), s = new Solids(ctx, k), { u, half, floor, low } = PASS, C = W.v0 + 4.25;
    s.box(N.u0, N.u1, N.v0, E1.nv, -1, N.roof); s.box(E1.nu, N.u1, E1.nv, N.v1, -1, N.roof); s.box(N.u1 - 7.8, N.u1 - 2.6, N.v0 - 1.2, N.v0, 11, N.top);
    s.box(T.u0, T.u1, T.v0, T.v1, -1, T.roof); s.box(T.u0 - 1.1, T.u0, -14, -10.9, 3, 27.2);
    for (const a of [T.u0 + 0.35, T.u1 - 0.35]) for (const b of [T.v0 + 0.35, T.v1 - 0.35]) s.post(a, b, 1.25, 3, T.horn);
    // passage: piers either side, the rooms over it, the floor and steps
    const { hall: R, hv0, hv1 } = PASS;
    for (const [a, b, w] of [[PASS.v0, hv0, half], [hv0, hv1, R], [hv1, E1.v1, half]]) { const e = a >= hv1 ? E1.u1 : N.u0; s.box(E1.u0, u - w, a, b, -1, PASS.deck); s.box(u + w, e, a, b, -1, PASS.deck - 0.4); }
    s.box(N.u0, E1.u1, E1.v0, E1.v1, -1, 11); s.box(u - R, u + R, hv0, hv1, 2, floor);
    s.box(u - half, u + half, PASS.v0, E1.nv, 10.6, PASS.deck); s.box(E1.u0, E1.nu, E1.nv, E1.v0, 10.6, E1.roof); s.box(E1.u0, E1.u1, E1.v0, E1.v1, 10.6, E1.roof);
    s.box(u - half, u + half, PASS.v0 - 0.4, E1.v1 - 3.2, 3, floor); for (let i = 0; i < 14; i++) s.box(u - half, u + half, E1.v1 - 3.2 + (i * 3.2) / 14, E1.v1 - 3.2 + ((i + 1) * 3.2) / 14, 2, floor - ((i + 1) * (floor - low)) / 14);
    s.box(3.3, 11.4, E1.v1, 0.2, -1, low); s.box(3.3, 11.7, -0.1, 0.2, low, low + 0.95); for (let i = 0; i < 9; i++) s.box(11.4 + (i * 2.5) / 9, 11.4 + ((i + 1) * 2.5) / 9, -2.2, 0, -1, low - ((i + 1) * 1.5) / 9);
    s.box(13.9, 18, -2.2, 0, -1, 3.4); for (let i = 0; i < 11; i++) s.box(15.5, 17.8, (i * 4.2) / 11, ((i + 1) * 4.2) / 11, -1.5, 3.4 - ((i + 1) * 1.9) / 11);
    // south wing with its terraces
    s.box(W.u0, T.u0, W.v0, C + 3.1, -1, W.roof); s.prism([[W.u0, C - 3.1], [W.u0 - 2.7, C - 3.1], [W.u0 - 4.2, C - 1.6], [W.u0 - 4.2, C + 1.6], [W.u0 - 2.7, C + 3.1], [W.u0, C + 3.1]], -1, W.roof);
    s.box(W.u0 - 0.2, W.up, C + 3.1, SB.v0, -1, W.ter); s.box(W.up, W.u1, C + 3.1, SB.v0, -1, W.roof); s.box(W.u1, -1.8, T.v1, 0, -1, W.roof); s.box(W.u1, -1.4, 12.8, SB.ev, -1, W.roof); s.box(W.u1, -1.4, 0, 12.8, -1, 12.1);
    s.box(W.u0 - 0.3, SB.u1, SB.v0, W.v1, -1, W.roof); s.box(-1.8, 3.3, T.v1, SB.ev, -1, W.ter); s.box(W.u0 - 0.2, W.up, 3.9, 9.3, W.ter, 13); for (const v of [2.2, 10.9]) s.box(W.up - 0.95, W.up, v - 1.4, v + 1.4, W.ter, 18.9); s.box(W.u0 - 1.3, W.u0, 20.8, 23.6, -1, 18.9);
    s.box(W.u0 - 0.36, W.u0 - 0.05, C + 3.1, SB.v0, W.ter, W.ter + 0.85); s.box(3.1, 3.45, T.v1, SB.ev, W.ter, W.ter + 0.9);
    s.box(-7.7, -1.2, W.v1, 32.4, -1, 19.75); s.box(-17.5, -1.2, W.v1, 36.8, -2, 5.72);
    s.box(2.6, 6.6, -28.3, -25, 5, 7.75); s.box(-0.6, 4, -22.6, -21, 5, 7.75); for (const [a, b, y] of COURT) s.box(a, b, -24.2, -22.6, 5, y);
    for (const t of treads()) s.prism(t.pts, 0.8, t.y); for (const [a, b, , y] of newels) s.post(...hs(a, b), 0.28, 0.8, y + 1.3);
    const fence = (a: UV, b: UV, y: number) => { const [p, q] = [hs(...a), hs(...b)], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n: UV = [(-(q[1] - p[1]) / l) * 0.14, ((q[0] - p[0]) / l) * 0.14]; s.prism([[p[0] + n[0], p[1] + n[1]], [q[0] + n[0], q[1] + n[1]], [q[0] - n[0], q[1] - n[1]], [p[0] - n[0], p[1] - n[1]]], 0.8, y); };
    fence([-1.6, 1.45], [1.6, 1.45], HS.land + 0.95); for (const e of [-1, 1]) { fence([e * 1.85, 1.5], [e * 5.0, 3.28], HS.land + 0.6); fence([e * 2.2, -0.35], [e * 5.8, 1.7], HS.land + 0.6); fence([e * 0.95, -1.4], [e * 2.2, -0.35], HS.land + 0.95); fence([e * 0.95, -3.45], [e * 0.95, -1.5], HS.top + 0.9); }
    for (const i of [0, 2]) { const [x, z] = F.xz(u, PASS.hv0 + ((i + 0.5) * (PASS.hv1 - PASS.hv0)) / 3); ctx.addLamp(x, BASE + PASS.hs + PASS.hr - 1.12, z, { intensity: 0.8 }); }
    for (const [w, a, y] of LAMPS) { const [p, , q] = on(w)(a, 0.26, 0), [x, z] = F.xz(p, q); ctx.addLamp(x, BASE + y, z, { intensity: 0.6 }); }
    return lod;
  },
};

export default hall;
