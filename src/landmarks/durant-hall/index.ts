/**
 * Durant Hall (1911, John Galen Howard; built as Boalt Hall, the law school): a white granite cube between Campanile
 * Way and Dwinelle, with a low tile roof round a copper-rimmed skylight. The north and south fronts are blank but for
 * the door and three pairs of windows high up; the east and west fronts have three bays with arched hoods.
 *
 * Sources, all looked at:
 * - "Durant Hall - 2015-07-25.JPG" (south and west fronts), "Durant Hall lion statues - 2015-07-25.JPG" (south door,
 *   steps and the two marble lions), "Durant Hall (Berkeley, CA).JPG" (east front and roof, 2009) and "Campanile Way at
 *   night.jpg" (north front), Wikimedia Commons.
 * - West entrance and its terrace since the 2010 renovation: https://odac.berkeley.edu/wayfinding/campus-buildings/durant-hall
 * - Name, year and architect: https://en.wikipedia.org/wiki/Durant_Hall
 * - Dimensions: USGS lidar 2021 and the aerial image (the map's outline is about 1.5 m short on every side). Over the
 *   base 80.70 m: ground 1.6 on three sides, terrace 0.0 in the west, cornice 14.4, tiles up to a curb 12.5 x 14 m at
 *   17.4, its coping 18.0, glass ridge 17.8.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { ashlar, console as bracket, gaps } from '../halls/classic';
import { DIR, Frame, HallKit, PAL, Solids, buildLevels, hallMaterials, hash, lettering, type HallOpening, type V3, type WallRef } from '../halls/kit';

const BASE = 80.7;
const F = new Frame(-201.885, 90.605, (-16.03 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const HU = 11.8, HV = 12.5;
const TOP = 14.4, SLOPE = 0.49, EU = 12.35, EV = 13.1, CU = 6.25, CV = 7.0; // tile eave and curb half sizes
const CURB = TOP + (EU - CU) * SLOPE;
const SILL = 2.55; // floor of the north and south doors

const G = 0xdedbd2, GL = 0xe6e3db, GD = 0xc3beb2, JOINT = 0xbab5a9, SHADE = 0x8e897e, SASH = 0x7d7a6c, OAK = 0x38261b, COPPER = 0x6f8f80, MARBLE = 0xe9e7e1, CONC = 0xb9b7b0;

/** Mouldings every front shares: base, water table, caps of the piers, fret, cornice. */
function courses(k: HallKit, w: WallRef, L: number, skip: [number, number] | null, west = false): void {
  const runs: [number, number][] = skip ? [[0, skip[0]], [skip[1], L]] : [[0, L]];
  for (const [a, b] of runs) {
    const ea = a === 0 ? 1 : 0, eb = b === L ? 1 : 0;
    const foot = west ? [[-2.4, 1.5, 0.22, GD], [2.62, 2.78, 0.12, G]] : [[-2.4, 1.95, 0.22, GD], [1.95, 2.2, 0.16, G], [2.3, 2.42, 0.12, G]];
    for (const [y0, y1, out, col] of [...foot, [3.2, 3.5, 0.24, GL], [3.5, 3.62, 0.14, G]]) k.wbox('stone', w, a - ea * out, b + eb * out, y0, y1, 0, out, col, 'k');
  }
  k.wbox('stone', w, -0.06, L + 0.06, 11.85, 12.0, 0, 0.06, G, 'k');
  if (k.detail === 0) { // Greek fret as two broken lines
    gaps(k, w, 0, L, 0.42, 0.5, 12.12, 12.2, 0.01, 0xb0ab9f); gaps(k, w, 0.1, L, 0.42, 0.16, 12.12, 12.38, 0.012, 0xb0ab9f); gaps(k, w, 0.21, L, 0.42, 0.5, 12.3, 12.38, 0.01, 0xb0ab9f);
  } else if (k.detail === 1) k.panel('stone', w, 0, L, 12.1, 12.4, 0.01, 0xcac6bb);
  k.wbox('stone', w, -0.12, L + 0.12, 12.5, 12.62, 0, 0.12, G, 'k');
  k.wbox('stone', w, -0.28, L + 0.28, 12.62, 12.95, 0, 0.28, 0xb3aea2, 'k');
  k.wbox('stone', w, -0.36, L + 0.36, 12.95, 13.4, 0, 0.36, 0x9e998d, 'k');
  if (k.detail < 2) { const n = Math.round(L / 0.8); for (let i = 0; i <= n; i++) { const s = -0.2 + ((L + 0.4) * i) / n; k.wbox('stone', w, s - 0.16, s + 0.16, 13.05, 13.36, 0.3, 0.86, G, 'k'); } }
  k.wbox('stone', w, -0.98, L + 0.98, 13.4, 13.85, 0, 0.98, G, 'k');
  k.wbox('stone', w, -1.1, L + 1.1, 13.85, TOP, 0, 1.1, GL, 'k');
}

/** Cap and foot of a pier that stands a little in front of the bays. */
function pier(k: HallKit, w: WallRef, s0: number, s1: number, y0: number): void {
  if (k.detail === 2) return;
  k.wbox('stone', w, s0 - 0.06, s1 + 0.06, 11.5, 11.85, -0.1, 0.07, GL, 'k');
  if (y0 < 4) k.wbox('stone', w, s0 - 0.05, s1 + 0.05, 3.6, 3.84, -0.1, 0.06, GL, 'k');
}

/** Pair of sashes parted by a small round column, centred on s. */
const pair = (s: number): HallOpening[] => [-1, 1].map((e) => ({ s0: s + e * 0.82 - 0.68, s1: s + e * 0.82 + 0.68, y0: 8.35, y1: 11.3, panes: [1, 2] as [number, number], depth: 0.42 }));
function colonnette(k: HallKit, w: WallRef, s: number, inset: number): void {
  const [px, pz] = w.p0, [dx, dz] = w.dir, o = -inset - 0.02;
  const x = px + dx * s - dz * o, z = pz + dz * s + dx * o;
  if (k.detail < 2) { k.column('stone', x, z, 8.35, 11.1, 0.17, 0.145, GL, 10); k.box('stone', x - 0.22, x + 0.22, 11.1, 11.3, z - 0.22, z + 0.22, GL); }
}

/** East and west fronts: corner blocks with a window on each floor, three set-back bays with arched hoods between them. */
function sideFront(k: HallKit, west: boolean): void {
  const w: WallRef = west ? { p0: [-HU, -HV], dir: DIR.W } : { p0: [HU, HV], dir: DIR.E };
  const L = 2 * HV, c = HV, [dx, dz] = w.dir, along = (s: number, o = 0): WallRef => ({ p0: [w.p0[0] + dx * s - dz * o, w.p0[1] + dz * s + dx * o], dir: w.dir });
  const set = 0.16, bay = [c - 4.8, c, c + 4.8], half = 1.62, o = { color: G, depth: 0.4, frameColor: SASH, litFraction: 0.35, groundShade: 0.95, blinds: 0.55, blindColor: 0xd9d6cb };
  // basement: below the water table, with its own small windows (and the door onto the western terrace)
  const low: HallOpening[] = [];
  if (west) for (const s of [c - 9.3, c - 4.8, c + 4.8, c + 9.3]) low.push({ s0: s - 0.85, s1: s + 0.85, y0: 1.72, y1: 2.5, panes: [1, 1], depth: 0.45 });
  if (west) low.push({ s0: c - 0.85, s1: c + 0.85, y0: 0.02, y1: 2.4, fill: 'none', depth: 0.5 });
  k.wall(w, L, -2.4, 3.2, low, { ...o, groundShade: 0.9 });
  const edge = bay[0] - half;
  for (const e of [0, 1]) {
    const s0 = e ? L - edge : 0, m = e ? c + 9.35 - s0 : c - 9.35, ops: HallOpening[] = [{ s0: m - 0.82, s1: m + 0.82, y0: 8.35, y1: 11.1, panes: [1, 2], sill: true }, { s0: m - 0.86, s1: m + 0.86, y0: 3.62, y1: 6.4, panes: [1, 2] }];
    k.wall(along(s0), edge, 3.2, 12.6, ops, o);
    ashlar(k, along(s0), 0, edge, 3.75, 11.5, 0.62, 1.7, ops, JOINT);
    if (k.detail < 2) for (const [a, b] of [[8.35, 11.1], [3.62, 6.4]]) for (const q of [-1, 1]) k.wbox('stone', along(s0), m + q * 0.93 - 0.08, m + q * 0.93 + 0.08, a, b + 0.16, 0, 0.04, GL, 'k');
    k.wbox('stone', w, e ? s0 : s0 + edge - 0.3, e ? s0 + 0.3 : s0 + edge, 3.2, 12.6, -set - 0.02, 0.004, G, 'bt');
    pier(k, w, s0, s0 + edge, 3.6);
  }
  for (const s of bay) {
    const ops = [...pair(half), { s0: half - 0.88, s1: half + 0.88, y0: 3.7, y1: 6.5, panes: [1, 2] as [number, number], depth: 0.42 }], b = along(s - half, -set);
    k.wall(b, 2 * half, 3.2, 12.6, ops, { ...o, litFraction: 0.5 });
    colonnette(k, w, s, set + 0.12);
    k.wbox('stone', b, 0, 2 * half, 8.14, 8.35, 0, 0.2, GL, 'k');
    // the lower window's frame, carved strip and arched hood
    for (const e of [-1, 1]) {
      k.wbox('stone', b, half + e * 1.1 - 0.2, half + e * 1.1 + 0.2, 3.62, 7.2, 0, 0.1, GL, 'k');
      if (k.detail < 2) k.wbox('stone', b, half + e * 1.4 - 0.1, half + e * 1.4 + 0.1, 3.62, 7.2, 0, 0.05, G, 'k');
    }
    k.wbox('stone', b, half - 1.3, half + 1.3, 6.5, 7.2, 0, 0.1, GL, 'k');
    if (k.detail === 0) { gaps(k, b, half - 0.7, half + 0.7, 0.2, 0.5, 6.72, 6.98, 0.11, 0xa9a397); for (const e of [-1, 1]) k.panel('stone', b, half + e * 0.98 - 0.1, half + e * 0.98 + 0.1, 6.74, 6.96, 0.11, 0xa9a397); }
    k.wbox('stone', b, half - 1.56, half + 1.56, 7.2, 7.4, 0, 0.36, GL, 'k');
    const n = [10, 5, 3][k.detail], R = 2.25, arc = (t: number): [number, number] => [half + 1.5 * t, 7.4 + Math.sqrt(R * R - (1.5 * t) ** 2) - Math.sqrt(R * R - 1.5 * 1.5)];
    for (let i = 0; i < n; i++) { // segmental hood: a curved shelf over a shaded tympanum
      const [a, ya] = arc(-1 + (2 * i) / n), [z, yz] = arc(-1 + (2 * (i + 1)) / n), P = (q: number, y: number, out: number): V3 => [b.p0[0] + dx * q - dz * out, y, b.p0[1] + dz * q + dx * out];
      k.poly('stone', [P(a, ya - 0.02, 0.34), P(z, yz - 0.02, 0.34), P(z, yz + 0.14, 0.34), P(a, ya + 0.14, 0.34)], GL);
      k.upPoly('stone', [P(a, ya + 0.14, 0), P(z, yz + 0.14, 0), P(z, yz + 0.14, 0.34), P(a, ya + 0.14, 0.34)], GL);
      if (k.detail < 2) k.poly('stone', [P(a, ya - 0.02, 0.04), P(z, yz - 0.02, 0.04), P(z, yz - 0.02, 0.34), P(a, ya - 0.02, 0.34)], SHADE);
      k.poly('stone', [P(a, 7.4, 0.05), P(z, 7.4, 0.05), P(z, yz, 0.05), P(a, ya, 0.05)], GD);
    }
  }
  for (const e of [-1, 1]) { const s0 = c + e * 2.4 - 0.78, s1 = c + e * 2.4 + 0.78; k.wbox('stone', w, s0, s1, 3.2, 12.6, -set - 0.02, 0, G, 'kbt'); pier(k, w, s0, s1, 3.6); ashlar(k, w, s0, s1, 3.85, 11.5, 0.62, 2, [], JOINT); }
  courses(k, w, L, west ? [c - 0.95, c + 0.95] : null, west);
  if (west) {
    // the base is cut for the door; over it the string runs on
    k.wbox('stone', w, c - 0.95, c + 0.95, 3.2, 3.5, 0, 0.24, GL, 'k'); k.wbox('stone', w, c - 1.25, c + 1.25, 2.42, 2.75, 0, 0.1, G, 'k');
    k.panel('glass', w, c - 0.85, c + 0.85, 0.02, 2.4, -0.46, 0xffffff);
    if (k.detail < 2) for (const s of [-0.81, 0.02, 0.81]) k.panel('metal', w, c + s - 0.04, c + s + 0.04, 0.02, 2.4, -0.44, 0x1d1e1f);
  } else if (k.detail < 2) for (const s of [c - 9.3, c - 4.8, c, c + 4.8, c + 9.3]) k.panel('glassDark', w, s - 0.8, s + 0.8, 1.75, 2.28, 0.225, 0xffffff);
}

/** North and south fronts: blank walls, a deep panel with three pairs of windows over the door. */
function doorFront(k: HallKit, south: boolean): void {
  const w: WallRef = south ? { p0: [-HU, HV], dir: DIR.S } : { p0: [HU, -HV], dir: DIR.N }, L = 2 * HU, c = HU, d = 0.14;
  const set: WallRef = { p0: [w.p0[0], w.p0[1] + (south ? -d : d)], dir: w.dir }, dw = 1.0, head = SILL + 3.75;
  const ops = [...pair(c - 5), ...pair(c), ...pair(c + 5), { s0: c - dw, s1: c + dw, y0: SILL, y1: head, fill: 'none', depth: 1.3 } as HallOpening];
  k.wall(set, L, -2.4, 12.6, ops, { color: G, depth: 0.42, frameColor: SASH, litFraction: 0.5, groundShade: 0.95, blinds: 0.5, blindColor: 0xd9d6cb });
  ashlar(k, set, c - 6.6, c + 6.6, 3.75, 8.1, 0.62, 1.7, ops, JOINT);
  for (const [s0, s1, y0] of [[0, c - 6.65, 3.2], [c + 6.65, L, 3.2], [c - 3.36, c - 1.64, 8.1], [c + 1.64, c + 3.36, 8.1]]) {
    k.wbox('stone', w, s0, s1, y0, 12.6, -d - 0.02, 0, G, 'kbt');
    ashlar(k, w, s0, s1, Math.max(3.85, y0 + 0.2), 11.5, 0.62, 1.7, [], JOINT);
    pier(k, w, s0, s1, y0 < 4 ? 3.6 : y0);
  }
  for (const s of [c - 5, c, c + 5]) colonnette(k, w, s, d + 0.12);
  k.wbox('stone', w, c - 6.65, c + 6.65, 8.1, 8.35, -d, 0.1, GL, 'k');
  courses(k, w, L, [c - 1.72, c + 1.72]);
  // frame, scroll brackets and shelf
  for (const e of [-1, 1]) {
    k.wbox('stone', w, c + e * (dw + 0.2) - 0.2, c + e * (dw + 0.2) + 0.2, 1.2, head + 0.4, -d, 0.12, GL, 'k');
    k.wbox('stone', w, c + e * (dw + 0.57) - 0.18, c + e * (dw + 0.57) + 0.18, 1.2, 7.5, -d, 0.2, G, 'k');
    bracket(k, w, c + e * 1.72, 7.6, 1.85, 0.3, 0.62, GL);
  }
  k.wbox('stone', w, c - dw - 0.4, c + dw + 0.4, head, head + 0.4, -d, 0.12, GL, 'k');
  k.wbox('stone', w, c - 1.75, c + 1.75, head + 0.4, 7.55, -d, 0.16, G, 'k');
  if (k.detail === 0) for (const e of [-1, 1]) k.panel('stone', w, c + e * 1.3 - 0.16, c + e * 1.3 + 0.16, 6.95, 7.27, 0.17, 0xa9a397);
  k.wbox('stone', w, c - 1.95, c + 1.95, 7.55, 7.72, -d, 0.75, GL, 'k'); k.wbox('stone', w, c - 2.1, c + 2.1, 7.72, 8.02, -d, 0.92, GL, 'k');
  // oak leaves with a glass light each, tall transom
  k.panel('wood', w, c - dw, c + dw, SILL, SILL + 2.15, -1.28, OAK); k.alwaysLit = true; k.panel('glass', w, c - dw, c + dw, SILL + 2.15, head, -1.27, 0xffffff); k.alwaysLit = false;
  if (k.detail < 2) {
    k.wbox('wood', w, c - dw, c + dw, SILL + 2.1, SILL + 2.28, -1.28, -1.16, OAK, 'k'); k.panel('wood', w, c - 0.03, c + 0.03, SILL, SILL + 2.15, -1.265, 0x24170f);
    for (const e of [-0.5, 0.5]) k.panel('glass', w, c + e - 0.22, c + e + 0.22, SILL + 0.95, SILL + 1.65, -1.265, 0xffffff);
    for (const e of [-0.62, -0.31, 0, 0.31, 0.62]) k.panel('wood', w, c + e - 0.025, c + e + 0.025, SILL + 2.28, head, -1.255, OAK);
  }
}

/** Marble guardian lion sitting on its stepped plinth, the head turned a little towards the steps. */
function lion(k: HallKit, u: number, v: number, y: number, side: number): void {
  for (const [h0, h1, r] of [[-0.6, 0.34, 0.8], [0.34, 0.42, 0.7], [0.42, 0.5, 0.6], [0.5, 0.72, 0.66], [0.72, 0.86, 0.56]]) k.box('stone', u - r, u + r, y + h0, y + h1, v - r * 0.8, v + r * 0.8, MARBLE, h0 < 0 ? 'b' : '');
  const ball = (du: number, h: number, dv: number, r: number, sx = 1, sy = 1, sz = 1, shade = 1): void => { const g = new THREE.IcosahedronGeometry(r, k.detail === 0 && r > 0.12 ? 2 : 1); k.geom('stone', g, new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(u + du, y + h, v + dv), new THREE.Color(MARBLE).multiplyScalar(shade)); g.dispose(); };
  if (k.detail === 2) { k.box('stone', u - 0.34, u + 0.34, y + 0.86, y + 2.3, v - 0.4, v + 0.3, MARBLE); return; }
  const q = side * 0.06; // turn of the head
  ball(0, 1.16, -0.2, 0.4, 1.05, 0.95, 1); ball(0, 1.45, 0.02, 0.33, 1.05, 1.35, 0.95); ball(q * 0.5, 1.98, 0.08, 0.36, 1.08, 1, 0.95, 0.97);
  for (const e of [-1, 1]) { ball(e * 0.34, 1.06, 0.06, 0.24, 0.7, 0.9, 1.6); k.column('stone', u + e * 0.22, v + 0.3, y + 0.86, y + 1.6, 0.115, 0.13, MARBLE, 7); ball(e * 0.22, 0.92, 0.38, 0.13, 1, 0.6, 1.2); }
  if (k.detail > 0) return;
  ball(q, 1.93, 0.36, 0.2, 1.15, 0.8, 0.9); ball(q, 2.0, 0.5, 0.085, 1.3, 0.8, 0.8); k.box('stone', u + q - 0.14, u + q + 0.14, y + 1.83, y + 1.875, v + 0.46, v + 0.545, 0x8d8a83); // muzzle, nose, open mouth
  for (const e of [-1, 1]) ball(q + e * 0.14, 2.1, 0.36, 0.06, 1, 1, 0.8, 0.8);
  for (let i = 0; i < 72; i++) { const a = i * 2.39996, y = 1 - (2 * (i + 0.5)) / 72, r = Math.sqrt(1 - y * y), z = Math.sin(a) * r; if (z < 0.5 - Math.max(0, y - 0.5)) ball(q * 0.5 + Math.cos(a) * r * 0.38, 1.98 + y * 0.36, 0.06 + z * 0.34, 0.075, 1, 1, 1, 0.88 + 0.06 * (i % 3)); } // curls of the mane
  ball(0, 1.5, -0.56, 0.15, 0.8, 2.3, 0.8);
}

function roof(k: HallKit): void {
  k.box('stone', -EU - 0.4, EU + 0.4, TOP - 0.1, TOP + 0.01, -EV - 0.4, EV + 0.4, GD, 'b');
  k.hipRoof(-EU, EU, -EV, EV, TOP + 0.03, SLOPE, PAL.tile, { ridgeY: CURB + 0.03, openTop: true });
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.cap([a * EU, TOP + 0.08, b * EV], [a * CU, CURB + 0.08, b * CV], PAL.tile);
  // copper curb with a rolled coping, the glass between its walls
  const t = 0.5, y1 = 18.0;
  for (const [u0, u1, v0, v1] of [[-CU, CU, CV - t, CV], [-CU, CU, -CV, -CV + t], [-CU, -CU + t, -CV, CV], [CU - t, CU, -CV, CV]]) {
    k.box('copper', u0, u1, CURB - 0.3, y1 - 0.2, v0, v1, COPPER); k.box('copper', u0 - 0.12, u1 + 0.12, y1 - 0.2, y1, v0 - 0.12, v1 + 0.12, 0x7d9d8c);
  }
  k.box('stone', -CU + t, CU - t, 16.6, y1 - 0.05, 5.0, CV - t, 0xb9bab6, 'b');
  const gu = CU - t, gv0 = -CV + t, gv1 = 5.0;
  k.upPoly('roof', [[-gu, 16.95, gv0], [0, 17.8, gv0], [0, 17.8, gv1], [-gu, 16.95, gv1]], 0xaeb8b8); k.upPoly('roof', [[0, 17.8, gv0], [gu, 16.95, gv0], [gu, 16.95, gv1], [0, 17.8, gv1]], 0xa2adad);
  if (k.detail < 2) {
    k.box('copper', -0.12, 0.12, 17.72, 17.9, gv0, gv1, 0x8f9b96);
    if (k.detail === 0) for (let v = gv0 + 0.62; v < gv1 - 0.2; v += 0.62) for (const e of [-1, 1]) k.upPoly('roof', [[0, 17.84, v - 0.03], [e * gu, 16.99, v - 0.03], [e * gu, 16.99, v + 0.03], [0, 17.84, v + 0.03]], 0xd5d8d4);
  }
}

interface Step { u0: number; u1: number; v0: number; v1: number; top: number }
/** Granite steps up to the north and south doors, each wider than the one above. */
const STEPS: Step[] = [-1, 1].flatMap((e) => Array.from({ length: 6 }, (_, i) => {
  const a = HV + 0.1, b = HV + 0.75 + i * 0.34;
  return { u0: -2.15 - i * 0.24, u1: 2.15 + i * 0.24, v0: e > 0 ? a : -b, v1: e > 0 ? b : -a, top: SILL - 0.02 - i * 0.16 };
}));
/** Western terrace: planters and seats [u0, u1, v0, v1, top, 1 = planted]. */
const BLOCKS: [number, number, number, number, number, number][] = [
  [-14.3, -12.0, -11.8, -4.6, 1.32, 1], [-14.3, -12.0, 4.6, 12.6, 1.32, 1], [-22.0, -16.3, -8.6, -5.6, 1.15, 1], [-21.2, -15.8, 5.6, 8.4, 1.15, 1],
  [-22.3, -19.6, -5.2, -3.4, 0.82, 0], [-21.2, -19.3, 2.4, 5.2, 0.84, 0], [-22.0, -14.4, -13.4, -12.3, 1.55, 1],
];

function outside(k: HallKit, ctx: LandmarkCtx): void {
  for (const s of STEPS) k.box('stone', s.u0, s.u1, s.top - 0.9, s.top, s.v0, s.v1, GD, 'b');
  for (const e of [-1, 1]) lion(k, e * 4.4 - 0.3, HV + 1.5, 1.62, -e);
  const g = (u: number, v: number): number => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
  for (const [u0, u1, v0, v1, top, planted] of BLOCKS) {
    if (!planted) { k.box('stone', u0, u1, -1, top, v0, v1, CONC, 'b'); if (k.detail < 2) k.box('wood', u0 + 0.1, u1 - 0.1, top, top + 0.07, v0 + 0.1, v0 + 0.7, 0x6d6a64); continue; }
    const q = 0.28;
    for (const [a, b, c, d] of [[u0, u1, v0, v0 + q], [u0, u1, v1 - q, v1], [u0, u0 + q, v0 + q, v1 - q], [u1 - q, u1, v0 + q, v1 - q]]) k.box('stone', a, b, -1, top, c, d, CONC, 'b');
    k.box('plant', u0 + q, u1 - q, top - 0.4, top - 0.12, v0 + q, v1 - q, 0x4a4632, 'b');
    const len = Math.max(u1 - u0, v1 - v0), n = Math.round(len / [1.1, 1.5, 3][k.detail]);
    for (let i = 0; i < n; i++) { const f = (i + 0.5) / n, r = 0.5 + 0.4 * hash(i, u0, v0), u = u1 - u0 > v1 - v0 ? u0 + f * (u1 - u0) : (u0 + u1) / 2, v = u1 - u0 > v1 - v0 ? (v0 + v1) / 2 : v0 + f * (v1 - v0); k.bush(u, v, top + r * 0.45, r, [0x4d6a33, 0x5d7a3c, 0x3d5730][i % 3], 0.95); }
  }
  // beds of strap-leaved plants along the north wall and either side of the south steps
  for (const [u0, u1, v0, v1] of [[3.9, 12.2, -15.4, -12.6], [-11.8, -3.9, -15.4, -12.6], [5.6, 12.0, 12.6, 14.6], [-12.0, -6.0, 12.6, 14.6]]) {
    k.box('plant', u0, u1, 0.2, 1.72, v0, v1, 0x55603a, 'b');
    const n = k.detail === 2 ? 0 : Math.round((u1 - u0) * (k.detail ? 2 : 9));
    for (let i = 0; i < n; i++) { const a = hash(i, u0, v0) * 6.28, p: V3 = [u0 + 0.3 + (u1 - u0 - 0.6) * hash(i, u0, 1), 1.85, v0 + 0.3 + (v1 - v0 - 0.6) * hash(i, u0, 2)]; for (let j = 0; j < (k.detail ? 1 : 3); j++) k.sprig(p, [Math.cos(a + j * 2.1), 0, Math.sin(a + j * 2.1)], k.detail ? 0.75 : 0.5 + 0.25 * hash(i, j), [0x5f7a3c, 0x6f8a48, 0x4c6833][i % 3], i * 5 + j); }
  }
  // "Durant Hall" cut in the wall beside the door, and the two flat-topped lights of the terrace
  if (k.detail === 0) lettering(k, { p0: [-HU - 0.22, -HV], dir: DIR.W }, HV + 2.3, 1.15, 'DURANT HALL', 0.17, 0x6f6b62, 0.012, 0.13);
  for (const v of [-1.9, 2.6]) {
    const y = g(-16.8, v);
    k.column('metal', -16.8, v, y - 0.2, y + 4.2, 0.09, 0.07, 0x8d9092, 6);
    k.box('metal', -17.5, -16.5, y + 4.6, y + 4.7, v - 0.24, v + 0.24, 0x2f3234);
    k.box('metal', -16.83, -16.75, y + 4.2, y + 4.62, v - 0.04, v + 0.04, 0x5b5e60);
  }
}

const circle = (u: number, v: number, r: number) => ({ x: F.x(u, v), z: F.z(u, v), r });

const durant: Landmark = {
  id: 'durant-hall',
  name: 'Durant Hall',
  replaces: ['w24025026'],
  views: [
    { name: 'Durant Hall from the southwest', pos: at(-24, 3.1, 24), target: at(-3, 7, 2) },
    { name: 'Durant Hall, the lions at the south door', pos: at(6, 3.2, 24), target: at(0, 5, HV) },
    { name: 'Durant Hall from Sather Road', pos: at(36, 6.8, 8), target: at(6, 8, 0) },
  ],
  // the 2021 lidar has nothing taller than shrubs on the terrace and at the doors
  clearTrees: [circle(-17, -4, 7.5), circle(-17, 5, 7.5), circle(0, HV + 3, 5), circle(0, -HV - 3, 4)],
  clearProps: [circle(-17, 0, 6), circle(0, HV + 2, 5), circle(0, -HV - 2, 4)],
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('durant-hall', F, 18, hallMaterials(ctx), (k) => {
      sideFront(k, true); sideFront(k, false); doorFront(k, true); doorFront(k, false);
      roof(k);
      outside(k, ctx);
    }, 80, 190);
    const s = new Solids(ctx, new HallKit(F));
    // the door niches stay open
    for (const e of [-1, 1]) for (const [u0, u1] of [[-HU, -1], [1, HU]]) s.box(u0, u1, e > 0 ? HV - 1.25 : -HV, e > 0 ? HV : -HV + 1.25, -2, TOP);
    s.box(-HU, HU, -HV + 1.25, HV - 1.25, -2, TOP);
    s.box(-HU - 1.1, HU + 1.1, -HV - 1.1, HV + 1.1, 13.4, TOP);
    s.box(-CU, CU, -CV, CV, 16.5, 18.0);
    for (const t of STEPS) s.box(t.u0, t.u1, t.v0, t.v1, t.top - 0.9, t.top);
    for (const e of [-1, 1]) { s.box(-1, 1, e > 0 ? HV - 1.25 : -HV - 0.1, e > 0 ? HV + 0.1 : -HV + 1.25, 0, SILL); s.box(e * 4.4 - 0.96, e * 4.4 + 0.36, HV + 0.95, HV + 2.05, 1, 2.6); s.box(e * 4.4 - 0.65, e * 4.4 + 0.05, HV + 1.1, HV + 1.95, 2.6, 3.9, { walkableTop: false }); }
    for (const [u0, u1, v0, v1, top] of BLOCKS) s.box(u0, u1, v0, v1, -1, top);
    for (const v of [-1.9, 2.6]) { const y = ctx.heightAt(F.x(-16.8, v), F.z(-16.8, v)) - BASE; s.post(-16.8, v, 0.12, y, y + 4.7); ctx.addLamp(F.x(-17.1, v), BASE + y + 4.5, F.z(-17.1, v), { intensity: 1 }); }
    const wk = new HallKit(F, 1);
    wk.hipRoof(-EU, EU, -EV, EV, TOP, SLOPE, 0xffffff, { ridgeY: CURB, pitch: 1e6 });
    s.walk(wk, 'durant-walkable');
    return lod as THREE.Object3D;
  },
};

export default durant;
