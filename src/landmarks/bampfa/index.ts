/**
 * Berkeley Art Museum and Pacific Film Archive (Diller Scofidio + Renfro with EHDD, 2016): the university's old printing plant
 * (1939) with its three storeys on Oxford Street and its saw-tooth roofs, and a long folded body of steel laid over and between.
 *
 * Evidence
 * - Plan: OSM w396383943. Heights: lidar 2021 over 59.6 m: plant 13.2 (parapet 14.1), teeth 10.7 falling to 7.2, theatre block
 *   10.3; the steel was read off the lidar surface station by station: west edge 11.3 to 13, peak 18.2, north end 13.4, south 12.1.
 * - Crease, undercut and the glass behind it, screen, letters and visor: campus photos from Oxford and Addison Streets (Flickr,
 *   Commons) and the architects' page. Entrance, box over it, shaded windows, plant's window rows: campus access guide, Flickr.
 * Approximate: the west side and the yard behind the theatre are in no photo; the screen shows plain colours; banners left out.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, lettering, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { curtain, edges, facade, louvres, plant } from '../north/flat';
import { type Band, type FaceOpts } from '../north/parts';
import { patterned } from '../north/pattern';

const BASE = 59.6, F = new Frame(-756.5681, 130.0136, (-7.311 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
const STEEL = 0x9a9da0, WHITE = 0xd3d4d3, DARK = 0x44484b, DECK = 0xc4c4c0, GLASSBAR = 0x5d6467;

/** Steel sheets with staggered joints that mirror the sky above and the street below, and the big screen on the north end. */
const SKIN = /* glsl */ `
  bool ends = abs(nl.y) > 0.75 * length(vLmNormal) && abs(vLmNormal.y) < 0.6;
  bool tan = ends && nl.y < 0.0 && pl.x > 26.3;
  if (ends && nl.y < 0.0 && pl.x > 14.9 && pl.x < 26.1 && py > 5.25 && py < 10.85) {
    vec2 s = vec2((26.1 - pl.x) / 11.2, (py - 5.25) / 5.6);
    float a = 0.5 + 0.5 * sin(6.0 * s.x + 3.0 * s.y), b = 0.5 + 0.5 * sin(9.0 * s.y - 4.0 * s.x + 1.0);
    vec3 pic = mix(mix(vec3(0.95, 0.42, 0.12), vec3(0.75, 0.12, 0.32), a), vec3(0.98, 0.78, 0.35), b * b);
    diffuseColor.rgb = (s.x < 0.3 ? mix(vec3(0.03, 0.2, 0.7), vec3(0.05, 0.5, 0.85), s.y) : pic) * (0.9 + 0.1 * step(0.3, fract(py * 12.0)));
    patGlow = 0.5;
  } else {
    float q = tan ? ps / 1.35 : ends ? py / 0.62 : pl.y / 0.5, row = floor(q), l = (tan ? py : ends ? ps : pl.x * 0.6 + py) / 3.2 + wHash12(vec2(row, 3.0));
    float w = tan ? 1.35 : ends ? 0.62 : 0.5, fine = 1.0 - smoothstep(0.08, 0.35, px / w), f = fract(q), e = fract(l);
    float tone = wHash12(vec2(row, floor(l))), up = pr.y + 0.16 * (tone - 0.5) * fine;
    vec3 sky = mix(vec3(0.34, 0.33, 0.32), vec3(1.2, 1.28, 1.4), smoothstep(-0.25, 0.8, up)) * (0.86 + 0.28 * smoothstep(0.2, 0.8, 0.5 + 0.5 * sin(pr.x * 5.0 + pr.z * 7.0 + pr.y * 4.0)));
    if (tan) sky *= vec3(1.02, 0.96, 0.86);
    diffuseColor.rgb *= sky * (1.0 + fine * (0.1 * tone - 0.05 - 0.26 * step(f, 0.06) - 0.2 * step(e, 0.012)));
  }
`;

/** The steel body, north to south. Each station: foot and edge of the west wall, the two folds of the top, the crease on the east
 * side (the eave over the old plant further south) and the inner edge below it. */
const ST: V3[][] = [
  [[13.3, 2.4, -36.5], [13.4, 12.8, -35.9], [14.2, 13.35, -35.7], [30.1, 13.4, -36.9], [31, 3.2, -37.4], [31, 1, -37.4]],
  [[13, 2.4, -34], [13, 13, -34], [13.9, 13.5, -34], [29.7, 13.55, -34], [30.97, 3.2, -34], [30.97, 1, -34]],
  [[12.7, 2.4, -30.6], [12.7, 12.8, -30.6], [14.6, 13.95, -30.6], [29.2, 14, -30.6], [30.85, 3.5, -30.6], [30.85, 1, -30.6]],
  [[12.5, 2.4, -27], [12.5, 12.6, -27], [15.6, 14.5, -27], [28.7, 14.5, -27], [30.8, 5.4, -27], [30.42, 2.6, -27]],
  [[12.35, 2.4, -23], [12.35, 12.3, -23], [17, 15.1, -23], [28.2, 15.1, -23], [30.7, 7.1, -23], [29.94, 2.6, -23]],
  [[12.3, 6.5, -18], [12.3, 11.95, -18], [18.6, 15.75, -18], [27.5, 15.75, -18], [30.55, 9, -18], [29.35, 2.6, -18]],
  [[12.2, 6.5, -14], [12.2, 11.75, -14], [19.9, 16.3, -14], [26.9, 16.3, -14], [30.45, 10.6, -14], [29.3, 4.1, -14]],
  [[12.1, 6.5, -11], [12.1, 11.6, -11], [20.8, 16.7, -11], [26.5, 16.7, -11], [30.35, 11.8, -11], [29.35, 6.2, -11]],
  [[12.1, 6.5, -9], [12.1, 11.5, -9], [21.4, 17, -9], [26.1, 17, -9], [30.3, 12.8, -9], [29.4, 8.4, -9]],
  [[12.05, 6.5, -6.8], [12.05, 11.4, -6.8], [22.1, 17.3, -6.8], [25.7, 17.3, -6.8], [30.25, 13.9, -6.8], [29.55, 11.7, -6.8]],
  [[12, 6.5, -4.5], [12, 11.35, -4.5], [22.9, 17.6, -4.5], [25.2, 17.6, -4.5], [30.1, 15, -4.5], [29.85, 14.2, -4.5]],
  [[11.9, 6.5, -1], [11.9, 11.3, -1], [23.7, 18.05, -1], [24.5, 18.05, -1], [28.6, 15.3, -1], [28.2, 13.1, -1]],
  [[11.85, 6.5, 1], [11.85, 11.3, 1], [23.95, 18.2, 1], [24.1, 18.2, 1], [28.1, 15.3, 1], [27.6, 13.1, 1]],
  [[11.8, 6.5, 5], [11.8, 11.3, 5], [23.3, 17.95, 5], [23.5, 17.95, 5], [27.2, 15.25, 5], [26.7, 13.1, 5]],
  [[11.6, 6.5, 13], [11.6, 11.4, 13], [21.8, 17.1, 13], [22, 17.1, 13], [24.5, 15.45, 13], [24, 13.1, 13]],
  [[11.4, 6.5, 21], [11.4, 11.4, 21], [20.3, 16.35, 21], [20.5, 16.35, 21], [22.4, 15.3, 21], [21.9, 13.1, 21]],
  [[11.35, 6.9, 29], [11.35, 11.2, 29], [18.5, 15.5, 29], [18.7, 15.5, 29], [19.5, 15, 29], [19.2, 13.1, 29]],
  [[11.3, 7.3, 37.4], [11.35, 12.1, 37.3], [17.5, 14.95, 33.1], [17.7, 14.95, 33], [18, 14.5, 32.9], [17.9, 13.1, 32.8]],
];
const BOX: V3[] = [[11.35, 7.3, 37.5], [17.1, 7.3, 37.45], [18, 14.5, 32.9], [17.6, 14.95, 33.05], [11.35, 12.1, 37.4]];
const PLANT: UV[] = [[18.1, 32.6], [29.3, 32.4], [30.05, -4.5], [18.1, -4.5]], TOP = 14.1, NB: UV[] = [[-14, -3.4], [12.6, -4.1], [12.6, -29.1], [-14, -27.8]];
/** The saw-tooth hall: high northern edges of its three roofs, then the wall on Center Street. */
const TEETH: [UV, UV][] = [[[-30.8, -2.8], [12, -4.1]], [[-30.8, 9.1], [12, 7.7]], [[-30.9, 21.7], [12, 20.3]], [[-31, 34.65], [11.6, 33.2]]], HI = 10.7, LO = 7.1;
const ROWS = [[10.55, 12.25], [7.3, 8.95], [3.1, 5.85]];
const BAYS = [-15.5, -11.85, -8.15, -4.45, 0, 4.45, 8.15, 11.85, 15.5];

const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Surface through a grid of points; smooth where `soft`, its outside on the left of rows crossed by columns. */
function skin(k: HallKit, m: 'stucco' | 'tile', rows: V3[][], soft: boolean, color: number): void {
  const n = rows[0].length, pos: number[] = [], idx: number[] = [];
  for (const r of rows) for (const p of r) pos.push(...p);
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < n; j++) {
    const a = i * n + j, b = a + 1, c = a + n, d = c + 1, f = (x: number, y: number) => dist(pos.slice(x * 3, x * 3 + 3) as V3, pos.slice(y * 3, y * 3 + 3) as V3) > 1e-3;
    if (f(a, b) || f(c, d)) { if (f(a, b) && f(a, c)) idx.push(a, c, b); if (f(c, d) && f(b, d)) idx.push(b, c, d); }
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  if (!soft) g = g.toNonIndexed();
  g.computeVertexNormals();
  if (!g.index) g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
  k.geom(m, g, new THREE.Matrix4(), color);
  g.dispose();
}

/** A station with its corners rounded off by `r`. */
function round(row: V3[], r: number, mid: boolean): V3[] {
  return row.flatMap((p, i) => {
    if (i === 0 || i === row.length - 1 || r === 0) return [p];
    const q = (o: V3) => lerp(p, o, Math.min(0.42, r / (dist(p, o) + 1e-6))), a = q(row[i - 1]), b = q(row[i + 1]);
    return mid ? [a, lerp(lerp(a, b, 0.5), p, 0.42), b] : [a, b];
  });
}

/** Rounded steel edge along a line. */
function edge(k: HallKit, a: V3, b: V3, r: number): void {
  if (k.detail === 2) return;
  const L = dist(a, b), g = new THREE.CylinderGeometry(r, r, L, k.detail === 0 ? 10 : 5, 1, true), d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
  const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d));
  m.setPosition(...lerp(a, b, 0.5)); k.geom('stucco', g, m, STEEL); g.dispose();
}

/** Any flat polygon of steel, anticlockwise from outside. */
const plate = (k: HallKit, p: V3[], color = STEEL, shade = 1, m: 'stucco' | 'stone' | 'glass' = 'stucco') => { for (let i = 1; i + 1 < p.length; i++) k.poly(m, [p[0], p[i], p[i + 1]], color, shade); };

function steel(k: HallKit, g: (u: number, v: number) => number): void {
  const rows = k.detail === 2 ? ST.filter((_, i) => [0, 2, 5, 8, 10, 12, 14, 17].includes(i)) : ST;
  skin(k, 'stucco', rows.map((r) => round(r, k.detail === 2 ? 0 : 0.85, k.detail === 0)), k.detail < 2, STEEL);
  // north end: tall sheets beside the corner, visor, screen, dark foot
  const C: V3 = [30.15, 13.35, -36.95], [a, b, t0, t1] = [26.3, 14.6, 5.05, 11.05], z = (u: number) => -37.42 + (31 - u) * 0.05;
  plate(k, [[31, 2.6, z(31)], [a, 2.6, z(a)], [a, t1, z(a)], C]);
  plate(k, [C, [a, t1, z(a)], [b, t1, z(b)], [14.2, 13.35, -35.7]]);
  plate(k, [[b, 2.6, z(b)], [13.3, 2.6, -36.5], [13.4, 12.8, -35.9], [14.2, 13.35, -35.7], [b, t1, z(b)]]);
  plate(k, [[a, t0, z(a) + 0.1], [b, t0, z(b) + 0.1], [b, t1, z(b) + 0.1], [a, t1, z(a) + 0.1]]);
  plate(k, [[a, 2.6, z(a) + 0.35], [b, 2.6, z(b) + 0.35], [b, t0, z(b) + 0.1], [a, t0, z(a) + 0.1]], STEEL, 0.72);
  const S = wallAB([a, z(a)], [b, z(b)]);
  for (const [s0, s1, y0, y1] of [[0, S.len, t0, t0 + 0.2], [0, S.len, t1 - 0.2, t1 + 0.04], [0, 0.2, t0, t1], [S.len - 0.2, S.len, t0, t1]]) k.wbox('stone', S.w, s0, s1, y0, y1, -0.2, 0.1, 0x202224, 'k');
  edge(k, [30.75, 2.6, -37.15], [30, 13.1, -36.7], 0.36); edge(k, [30, 13.1, -36.7], [14.2, 13.05, -35.5], 0.36); edge(k, [13.55, 2.6, -36.25], [13.65, 12.6, -35.7], 0.4);
  if (k.detail === 0) edge(k, [29.95, 13.0, -36.7], [a, t1 - 0.02, z(a) + 0.12], 0.2);
  // south end: the box over the entrance, its glass on the east side
  const N = k.detail === 2 ? 2 : 6, [b0, b1, b2, , b4] = BOX;
  skin(k, 'stucco', Array.from({ length: N }, (_, i) => { const t = i / (N - 1); return Array.from({ length: N }, (_, j) => lerp(lerp(b4, b2, j / (N - 1)), lerp(b0, b1, j / (N - 1)), t)); }), k.detail < 2, STEEL);
  plate(k, [b4, b2, BOX[3]]);
  k.hpoly('stone', [[11.3, 33.1], [18, 32.9], [17.1, 37.45], [11.3, 37.5]], [], 7.28, 0x9b9fa1, true);
  edge(k, BOX[0], BOX[4], 0.2); edge(k, BOX[4], BOX[3], 0.25); edge(k, BOX[1], BOX[2], 0.25); edge(k, BOX[0], BOX[1], 0.18);
  const G = wallAB([17.08, 37.3], [17.95, 33]); // triangle of glass
  const q = (s: number, y: number, o = 0): V3 => [G.w.p0[0] + G.w.dir[0] * s - G.w.dir[1] * o, y, G.w.p0[1] + G.w.dir[1] * s + G.w.dir[0] * o];
  k.poly('glass', [q(0.1, 7.35), q(G.len, 7.35), q(G.len, 14.4)], 0xffffff);
  if (k.detail < 2) {
    for (const s of [1.55, 3.0, G.len - 0.08]) k.wbox('stone', G.w, s - 0.04, s + 0.04, 7.3, 7.35 + (7 * s) / G.len, -0.04, 0.06, DARK, 'k');
    k.wbox('stone', G.w, 1.7, G.len, 10.3, 10.4, -0.04, 0.06, DARK, 'k'); k.wbox('stone', G.w, 0, G.len, 7.2, 7.5, -0.1, 0.12, STEEL, 'k');
  }
  // glass behind the undercut on Oxford Street, with slanting bars
  const W: WallRef = { p0: [28.95, -4.5], dir: [0, -1] }, y0 = Math.min(g(30, -5), g(30, -16)) - 0.3;
  k.alwaysLit = 'mixed';
  [14.1, 12.2, 9.8, 7.4, 5.7, 4.5, 3.8].forEach((top, i) => curtain(k, W, i * 1.8, (i + 1) * 1.8, y0, top, 1.8, 3.9, GLASSBAR, { lit: true, t: 0.09 }));
  k.alwaysLit = false;
  if (k.detail === 0) for (const [s0, a0, s1, a1] of [[0.2, 9.4, 6.2, 3], [0.2, 3.4, 3.6, 9.6], [4, 3, 9.5, 6.2]]) { const P = (s: number, y: number, o = 0.06): V3 => [28.95 + o, y, -4.5 - s]; k.quad('stone', P(s0, a0), P(s1, a1), P(s1, a1 + 0.14), P(s0, a0 + 0.14), STEEL); }
}

function oldPlant(k: HallKit, g: (u: number, v: number) => number): void {
  const band: Band[] = [{ y0: -1, y1: TOP, color: WHITE }], o: FaceOpts = { frame: DARK, depth: 0.2, blinds: 0.25, blindColor: 0xd9d6cc };
  const E = wallAB(PLANT[1], PLANT[2]), mid = E.len / 2, ge = (s: number) => g(30.6, 32.4 - s);
  facade(k, E, band, { ...o, ground: ge }, (f) => {
    BAYS.forEach((b, i) => {
      const s = mid + b, c = i === 4, w = c ? 1.15 : 0.68;
      for (const [y0, y1] of ROWS.slice(0, 2)) f.open({ s0: s - w, s1: s + w, y0, y1, panes: [c ? 4 : 3, 2] });
      if (c || i === 8) f.open({ s0: s - (c ? 1.1 : 0.6), s1: s + (c ? 1.1 : 0.6), y0: ge(s), y1: c ? 5.1 : 5.6, fill: 'door', doorColor: c ? 0x43484b : 0x7a4632, depth: 0.5 });
      else f.open({ s0: s - 0.72, s1: s + 0.72, y0: ROWS[2][0], y1: ROWS[2][1], panes: [2, 1], blind: 0.95 * ((i * 7) % 3 ? 1 : 0.2) });
    });
    f.then((w) => {
      if (k.detail === 2) return;
      // raised piers between the window strips, ribs under the middle windows
      const P = [0.35, ...BAYS.flatMap((b, i) => [mid + b - (i === 4 ? 1.35 : 1), mid + b + (i === 4 ? 1.35 : 1)]), E.len - 0.35];
      for (let i = 0; i < P.length; i += 2) if (P[i + 1] - P[i] > 0.4) { k.wbox('stone', w, P[i], P[i + 1], 2, 13.15, 0, 0.15, WHITE, 'bk'); if (k.detail === 0) k.wbox('stone', w, P[i] + 0.16, P[i + 1] - 0.16, 13.15, 13.4, 0, 0.1, WHITE, 'bk'); }
      if (k.detail > 0) return;
      for (const b of BAYS) if (b) for (let j = 0; j < 6; j++) k.panel('stone', w, mid + b - 0.66 + j * 0.23, mid + b - 0.55 + j * 0.23, 5.98, 7.12, 0.012, WHITE, 0.78);
      const d = ge(mid);
      k.wbox('stone', w, mid - 1.5, mid + 1.5, 5.15, 5.4, 0, 0.75, WHITE, 'k');
      for (const s of [mid - 1.85, mid + 1.85]) k.wbox('stone', w, s - 0.13, s + 0.13, d + 2.3, d + 3.3, 0.02, 0.28, DARK, 'k');
      lettering(k, w, mid, 12.75, 'UNIVERSITY OF CALIFORNIA', 0.24, 0x5a5d5f, 0.03, 0.14);
    });
  });
  const S = wallAB(PLANT[0], PLANT[1]), gs = (s: number) => g(18.1 + s, 33.2);
  facade(k, S, band, { ...o, ground: gs }, (f) => {
    for (const s of [3.15, 7.95]) { for (const [y0, y1] of ROWS.slice(0, 2)) f.open({ s0: s - 0.72, s1: s + 0.72, y0, y1, panes: [3, 2] }); f.open({ s0: s - 0.95, s1: s + 0.95, y0: 2.5, y1: 5.85, panes: [2, 1], blind: 0.9 }); }
    f.then((w) => { if (k.detail < 2) for (const [a, b] of [[0.35, 1.9], [4.4, 6.7], [9.2, S.len - 0.35]]) k.wbox('stone', w, a, b, 1.4, 13.15, 0, 0.15, WHITE, 'bk'); });
  });
  facade(k, wallAB(PLANT[2], PLANT[3]), band, o);
  // roof up to the eave of the steel
  const eave = ST.slice(10).map((r): UV => [r[5][0] - 0.3, r[5][2]]), ring: UV[] = [PLANT[0], PLANT[1], PLANT[2], ...eave];
  k.hpoly('stone', ring, [], 13.2, DECK);
  for (const e of [S, E]) k.wbox('stone', e.w, 0, e.len, 13.2, TOP, -0.35, 0, WHITE, 'b');
  plant(k, 20.9, 23.2, 22.8, 27.8, 13.2, 15.05, 0xb5b7b6, 0.4); plant(k, 25.2, 27.2, 12, 14.4, 13.2, 14.3, 0xb5b7b6, 0);
}

function wings(k: HallKit, g: (u: number, v: number) => number): void {
  const V = (p: UV, y: number): V3 => [p[0], y, p[1]], o: FaceOpts = { frame: DARK, depth: 0.3 };
  for (let i = 0; i < 3; i++) {
    const [a, b] = TEETH[i], [c, d] = TEETH[i + 1], w = wallAB(b, a);
    k.upPoly('stone', [V(a, HI), V(b, HI), V(d, LO), V(c, LO)], DECK);
    if (i) { // north light
      curtain(k, w.w, 0, w.len, LO, HI - 0.25, 2.1, 1.7, 0x8d9294, { lit: i === 1 });
      k.wbox('stone', w.w, 0, w.len, HI - 0.25, HI + 0.06, -0.3, 0.2, WHITE, 'k');
    } else facade(k, w, [{ y0: -1, y1: HI, color: WHITE }], o);
    if (k.detail < 2) { const r: UV[] = [[a[0] + 30.6, a[1]], [b[0] - 10.8, b[1]]]; k.upPoly('stone', [V(r[0], HI + 0.03), V([r[0][0] + 0.2, r[0][1]], HI + 0.03), V([r[0][0] + 0.2, c[1] - 1], LO + 0.3), V([r[0][0], c[1] - 1], LO + 0.3)], 0x9a9b98); }
  }
  // west gable wall, in steps of the teeth
  for (let i = 0; i < 3; i++) { const a = TEETH[i][0], c = TEETH[i + 1][0]; k.quad('stone', V(a, -1), V(c, -1), V(c, LO), V(a, HI + 0.05), WHITE); }
  // Center Street: six shaded windows, the entrance under the box, the name along the top
  const [A, B] = [TEETH[3][0], [18.1, 33] as UV], S = wallAB(A, B), gs = (s: number) => g(A[0] + s, A[1] - 0.041 * s + 0.8), D = S.len - 3.3, W = [8.05, 1.6, -4.8, -11.2, -17.7, -24.1].map((u) => u - A[0]), doorY = gs(D);
  k.alwaysLit = 'mixed';
  facade(k, S, [{ y0: -1, y1: 7.25, color: WHITE }], { ...o, ground: gs }, (f) => {
    for (const s of W) f.open({ s0: s - 1.6, s1: s + 1.6, y0: 1.95, y1: 5.7, panes: [4, 2], depth: 0.2, lit: true });
    f.open({ s0: D - 1.75, s1: D + 1.75, y0: doorY, y1: 5.4, fill: 'none', depth: 1.1 });
    f.then((w) => {
      for (const s of W) {
        if (k.detail === 2) { k.panel('stone', w, s - 1.6, s + 1.6, 4.3, 5.7, 0.05, DARK); continue; }
        for (const [a, b, c, d] of [[-1.72, 1.72, 5.7, 5.85], [-1.72, 1.72, 1.8, 1.95], [-1.72, -1.58, 1.95, 5.7], [1.58, 1.72, 1.95, 5.7]]) k.wbox('stone', w, s + a, s + b, c, d, 0, 0.22, DARK, 'k');
        louvres(k, w, s - 1.58, s + 1.58, 4.25, 5.7, 9, 0.04, 0.12, DARK, 0.04);
      }
      for (const [a, b, c, d] of [[-1.95, 1.95, 5.4, 5.6], [-1.95, -1.75, doorY - 0.2, 5.4], [1.75, 1.95, doorY - 0.2, 5.4]]) k.wbox('stone', w, D + a, D + b, c, d, -0.2, 0.14, DARK, 'k');
      curtain(k, { p0: [w.p0[0] + w.dir[1] * 0.95, w.p0[1] - w.dir[0] * 0.95], dir: w.dir }, D - 1.75, D + 1.75, doorY - 0.1, 5.4, 0.9, 2.6, DARK, { lit: true, t: 0.1 });
      k.wbox('stone', w, 0, S.len - 6.2, 7.25, 7.33, -0.35, 0.03, WHITE, 'bk');
      if (k.detail < 2) {
        lettering(k, w, 18.1, 7.42, 'BERKELEY ART MUSEUM', 0.78, 0x4b4f52, -0.06, 0.16); k.panel('stone', w, 25.4, 25.6, 7.7, 7.9, -0.06, 0x4b4f52); lettering(k, w, 32.9, 7.42, 'PACIFIC FILM ARCHIVE', 0.78, 0x4b4f52, -0.06, 0.16);
        if (k.detail === 0) for (let s = 11.5; s < 40; s += 1.4) k.wbox('stone', w, s, s + 0.05, 7.3, 7.9, -0.16, -0.1, 0x77797a, 'bt');
      }
    });
  });
  k.alwaysLit = false;
  // theatre block behind, white and blank
  for (const e of edges(NB)) if (e.i > 1) facade(k, e, [{ y0: -1, y1: 10.3, color: WHITE }], { ...o, ground: (s) => g(e.a[0] + e.w.dir[0] * s - e.w.dir[1], e.a[1] + e.w.dir[1] * s + e.w.dir[0]) }, (f) => {
    if (e.i !== 2) return;
    f.open({ s0: 2.1, s1: 5.2, y0: 3, y1: 7.6, fill: 'door', doorColor: 0xc3c4c3, depth: 0.12 }); f.open({ s0: 7.6, s1: 8.7, y0: 3, y1: 5.5, fill: 'door', doorColor: 0xc3c4c3, depth: 0.1 });
  });
  k.wbox('stone', wallAB(NB[0], NB[1]).w, 0, 26.6, 6.5, 10.3, -0.3, 0, WHITE, 'b'); for (const e of edges(NB).slice(2)) k.wbox('stone', e.w, 0, e.len, 6, 10.31, -0.3, -0.01, WHITE, 'b');
  k.hpoly('stone', [[-4.6, -3.9], [12.5, -4.2], [12.5, -28.9], [-4.6, -28]], [], 9.15, DECK); k.hpoly('stone', [[-13.8, -3.6], [-4.6, -3.9], [-4.6, -28], [-13.8, -27.8]], [], 7.1, 0xa8a8a4); k.quad('stone', [-4.6, 7, -28], [-4.6, 7, -3.9], [-4.6, 9.15, -3.9], [-4.6, 9.15, -28], WHITE);
  for (const [a, b, c, d, y, h] of [[-1, 2.2, -19, -11.2, 9.15, 10.75], [5.4, 10.4, -16.8, -12.8, 9.15, 11], [2.6, 5, -26.6, -23.2, 9.15, 10.2], [-12.8, -10, -16.6, -6.6, 7.1, 8.9], [-8.2, -5.4, -14, -5, 7.1, 8.5], [-12.6, -6.4, -26, -20.4, 7.1, 8.2]]) plant(k, a, b, c, d, y, h, 0xb3b7b8, 0.35);
}

/** Letters of sheet steel as tall as a person, standing in the bed before the screen. */
const TYPE: Record<string, number[][]> = {
  B: [[0, 0, 0.22, 1], [0.22, 0, 0.62, 0.2], [0.22, 0.4, 0.6, 0.58], [0.22, 0.8, 0.6, 1], [0.46, 0.14, 0.68, 0.46], [0.46, 0.54, 0.66, 0.88]],
  A: [[0, 0, 0.2, 1, 0.24], [0.5, 0, 0.7, 1, -0.24], [0.2, 0.22, 0.5, 0.38]], M: [[0, 0, 0.2, 1], [0.72, 0, 0.92, 1], [0.36, 0.2, 0.54, 1, -0.18], [0.38, 0.2, 0.56, 1, 0.18]],
  P: [[0, 0, 0.22, 1], [0.22, 0.38, 0.6, 0.58], [0.22, 0.8, 0.6, 1], [0.46, 0.5, 0.68, 0.9]], F: [[0, 0, 0.22, 1], [0.22, 0.8, 0.62, 1], [0.22, 0.4, 0.54, 0.58]],
};
function sign(k: HallKit, g: (u: number, v: number) => number): void {
  const H = 1.95, e = wallAB([30.6, -39.3], [24, -38.95]), y = Math.min(g(30, -39), g(25, -39)), P = (s: number, h: number, o: number): V3 => [e.w.p0[0] + e.w.dir[0] * s - e.w.dir[1] * o, y + h * H, e.w.p0[1] + e.w.dir[1] * s + e.w.dir[0] * o];
  if (k.detail === 2) { k.wbox('stone', e.w, 0.2, 5.6, y, y + H, -0.5, 0, 0x9b9d9c, 'b'); return; }
  let s = 0.2;
  for (const c of 'BAMPFA') {
    let w = 0;
    for (const [a, b, p, t, lean = 0] of TYPE[c]) {
      const q = [[a, b], [p, b], [p + lean, t], [a + lean, t]].map(([x, h]): [number, number] => [s + x * H * 0.62, h]); w = Math.max(w, p, p + lean);
      k.poly('stone', q.map(([x, h]) => P(x, h, 0)), 0xa8aaa9); k.poly('stone', q.map(([x, h]) => P(x, h, -0.55)).reverse(), 0x9b9d9c);
      q.forEach(([x, h], i) => { const [X, K] = q[(i + 1) % 4]; if (i > 0 || k.detail === 0) k.poly('stone', [P(x, h, 0), P(x, h, -0.55), P(X, K, -0.55), P(X, K, 0)], 0x8f9190, i === 2 ? 1.2 : 0.95); });
    }
    s += (w + 0.16) * H * 0.62;
  }
}

function make(k: HallKit, g: (u: number, v: number) => number): void { steel(k, g); oldPlant(k, g); wings(k, g); sign(k, g); }

const bampfa: Landmark = {
  id: 'bampfa',
  name: 'Berkeley Art Museum and Pacific Film Archive',
  replaces: ['w396383943'],
  clearShops: true,
  views: [
    { name: 'From Oxford and Addison', pos: at3(46, 6.2, -64), target: at3(19, 8, -26) },
    { name: 'Entrance on Center Street', pos: at3(30, 3.8, 56), target: at3(8, 8, 32) },
  ],
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('bampfa', F, 50, patterned(ctx, F, 'steel skin', SKIN, 0.42), (k) => make(k, g), 70, 190);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F, 2);
    s.prism([[13.3, -36.5], [31, -37.4], [30.85, -30.6], [29.2, -16.8], [29.2, -4.5], [12, -4.5], [12.4, -29]], -1, 11.2);
    s.prism(PLANT, -1, 13.2); s.prism([[11.3, 33.1], [18, 32.9], [17.1, 37.4], [11.3, 37.5]], 7.28, 12); s.prism([[11.9, -4.5], [18.1, -4.5], [18.1, 33], [11.4, 33.2]], 5.5, 11.2);
    s.prism([TEETH[3][0], [13, 33.17], [13, 32], [18.1, 31.9], [18.1, -4.3], TEETH[0][0]], -1, LO); s.prism([[16.6, 33.05], [18.1, 33], [18.1, 31.9], [16.6, 31.9]], -1, LO); s.prism([[13, 33.17], [16.6, 33.05], [16.6, 31.9], [13, 31.9]], 5.4, LO);
    s.prism([[-4.6, -3.9], [12.5, -4.2], [12.5, -29.1], [-4.6, -28.3]], -1, 9.15); s.prism([[-14, -3.4], [-4.6, -3.9], [-4.6, -28.3], [-14, -27.8]], -1, 7.1);
    s.box(-14, -13.7, -27.8, -3.4, 7, 10.3);
    for (const [a, b] of [[NB[2], NB[3]], [NB[0], NB[1]]]) { const e = wallAB(a, b), n: UV = [e.w.dir[1] * 0.3, -e.w.dir[0] * 0.3]; s.prism([a, b, [b[0] + n[0], b[1] + n[1]], [a[0] + n[0], a[1] + n[1]]], 7, 10.3); }
    for (let i = 0; i < 3; i++) { const [a, b] = TEETH[i], [c, d] = TEETH[i + 1]; walk.upPoly('tile', [[a[0], HI, a[1]], [b[0], HI, b[1]], [d[0], LO, d[1]], [c[0], LO, c[1]]], 0xffffff); }
    skin(walk, 'tile', ST.map((r) => r.slice(1, 5)), false, 0xffffff);
    s.walk(walk, 'bampfa roofs');
    const y = g(27, -39); s.box(24.6, 30.4, -39.3, -38.6, y - 0.5, y + 1.95);
    return lod;
  },
};
export default bampfa;
