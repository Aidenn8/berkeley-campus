/**
 * Soda Hall (Edward Larrabee Barnes with Anshen & Allen, 1994), computer science: a green tiled block with a loggia of five
 * two-storey arches over Hearst Avenue, stepping down in terraces to the north, and the long trellis beside it.
 *
 * Evidence
 * - Plan: OSM w280300979. Heights: lidar 2021 over 108.93 m: terraces 4.2, 8.2, 12.3, 16.4, roof 20.6, parapet 21.9,
 *   penthouse 24.4, round roof lights over the loggia, trellis 4.2. Terraces and roof lights also on the 2022 aerial.
 * - South and west: photos on a faculty page and Flickr from both corners of Hearst Avenue (window places solved from them:
 *   five bays of 7.2 m, the arches' knees, the glazed bays on the sides). Names of storeys and doors: campus access guide.
 * Approximate: the east side repeats the west one (its glazed bay is in the lidar), the windows on the terraces are in no
 * photo, and the tiles' order is random.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hash, lettering, type MatKey, type UV, type V3, type WallRef } from '../halls/kit';
import { patterned } from '../north/pattern';
import { facade, louvres, rail, roofDeck, sheet } from '../north/flat';
import { tint, type Face } from '../north/parts';

const BASE = 108.93, F = new Frame(-81.6568, -400.3647, (-9.849 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
const U = 18.15, V = 27.8, LOG = 22.8, TH = 1.4;
/** Floors, and how far north the storey below each of them reaches (the terraces). */
const L = [0, 4.2, 8.25, 12.3, 16.4, 20.6], NORTH = [-27.8, -27.8, -21.4, -14.4, -9.5, -4.5];
const PARAPET = 21.9, PENT = 24.4, SPRING = 17.4, R = 2.92, KNEE = 1.55;
const BAYS = [-14.4, -7.2, 0, 7.2, 14.4];
const TILE = 0x7c8c86, BAND = 0x8da094, SLATE = 0x5f6a68, RED = 0x5a2f31, FRAME = 0x2f3a3a, ROOF = 0xc9c9c6, STEEL = 0x2c3a3b, TIMBER = 0x9a8b80, BLIND = 0xa9c9b4;

/** Glazed tiles of 0.33 m in three greens, dark ones the fewest. */
const CHECKER = /* glsl */ `
  vec2 tq = vec2(ps / 0.36, py / 0.335), tc = floor(tq), tf = fract(tq);
  float th = wHash12(tc + 3.7), fade = 1.0 - smoothstep(0.35, 1.1, px / 0.34);
  float tone = th < 0.24 ? 0.3 : th < 0.6 ? 0.56 : 1.0;
  tone *= 0.9 + 0.2 * wHash12(tc + 19.1);
  float joint = 1.0 - 0.3 * max(step(0.96, tf.x), step(0.95, tf.y)) * (1.0 - smoothstep(0.02, 0.06, px));
  diffuseColor.rgb *= mix(0.68, tone * joint, fade);
`;

/** Keyhole openings of the loggia: a round arch over a narrower slot with a ledge on each side. */
function loggia(k: HallKit): void {
  const y0 = L[3] + 0.75, top = L[5], seg = k.detail === 0 ? 16 : k.detail === 1 ? 10 : 6;
  const outline = (c: number): UV[] => {
    const p: UV[] = [[c - KNEE, y0 + 0.02], [c + KNEE, y0 + 0.02], [c + KNEE, SPRING]];
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI; p.push([c + Math.cos(a) * R, SPRING + Math.sin(a) * R]); }
    p.push([c - KNEE, SPRING]);
    return p;
  };
  const shape = new THREE.Shape([[-U, y0], [U, y0], [U, top], [-U, top]].map(([s, y]) => new THREE.Vector2(s, y)));
  for (const c of BAYS) shape.holes.push(new THREE.Path(outline(c).reverse().map(([s, y]) => new THREE.Vector2(s, y))));
  const g = new THREE.ShapeGeometry(shape, 1);
  k.flat('stucco', g, (s, y) => [s, y, V], [0, 0, 1], TILE);
  g.dispose();
  if (k.detail < 2) {
    const back = new THREE.ShapeGeometry(shape, 1), idx = back.index!;
    for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i); idx.setX(i, idx.getX(i + 1)); idx.setX(i + 1, a); }
    k.flat('stucco', back, (s, y) => [s, y, V - TH], [0, 0, -1], TILE, 0.8);
    back.dispose();
  }
  for (const c of BAYS) {
    const p = outline(c);
    for (let i = 1; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], ledge = Math.abs(a[1] - b[1]) < 1e-6;
      k.quad(ledge ? 'stone' : 'stucco', [b[0], b[1], V], [a[0], a[1], V], [a[0], a[1], V - TH], [b[0], b[1], V - TH], ledge ? BAND : TILE, ledge ? 1 : 0.4);
    }
    if (k.detail === 2) continue;
    // ring of cut tiles round the arch
    const n = k.detail === 0 ? 30 : 12, rows = k.detail === 0 ? 2 : 1, w = 0.86 / rows;
    for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
      const a = (i / n) * Math.PI, b = ((i + 1) / n) * Math.PI, r = R + j * w, h = hash(i, j, c);
      const P = (q: number, t: number): V3 => [c + Math.cos(t) * q, Math.min(L[5] - 0.05, SPRING + Math.sin(t) * q), V + 0.015];
      k.quad('stone', P(r, a), P(r + w, a), P(r + w, b), P(r, b), tint(TILE, k.detail ? 0.6 : h < 0.25 ? 0.34 : h < 0.6 ? 0.55 : 0.85));
    }
    // sloped sill in the slot, light coping and red line at the knees
    k.quad('stone', [c - KNEE, y0 - 0.05, V + 0.06], [c + KNEE, y0 - 0.05, V + 0.06], [c + KNEE, y0 + 0.42, V - 0.75], [c - KNEE, y0 + 0.42, V - 0.75], 0xb7b8b0);
  }
  if (k.detail === 2) return;
  const S: WallRef = { p0: [-U, V], dir: [1, 0] }, e = [-U, ...BAYS.flatMap((c) => [c - KNEE, c + KNEE]), U];
  for (let i = 0; i < e.length; i += 2) { k.panel('stone', S, e[i] + U, e[i + 1] + U, SPRING - 0.62, SPRING - 0.5, 0.012, RED); k.panel('stone', S, e[i] + U, e[i + 1] + U, SPRING - 0.5, SPRING, 0.012, BAND); }
  // back wall, side walls, ceiling with its round lights
  const bk: WallRef = { p0: [-U + 0.5, LOG], dir: [1, 0] };
  facade(k, { w: bk, len: 2 * U - 1 }, [{ y0: L[3], y1: L[5], color: tint(TILE, 0.45), mat: 'stucco' }], { frame: FRAME, blinds: 0.5, blindColor: BLIND, depth: 0.18, shade: 0.8 }, (f) => {
    for (const c of BAYS) for (const y of [L[3], L[4]]) f.open({ s0: c + U - 2.3, s1: c + U + 1.5, y0: y + (y > 15 ? 0.95 : 0.1), y1: y + 2.9, panes: [3, 1], lit: hash(c, y) < 0.5 });
    f.then((w) => { k.panel('stone', w, 0, f.len, L[4] + 0.1, L[4] + 0.8, 0.012, BAND); k.panel('stone', w, 0, f.len, L[4] - 0.02, L[4] + 0.1, 0.014, RED); });
  });
  const r = 0.85, m = 12, rings = k.detail === 0 ? BAYS.map((c) => Array.from({ length: m }, (_, i) => [c + Math.cos((i / m) * 2 * Math.PI) * r, 25.3 + Math.sin((i / m) * 2 * Math.PI) * r] as UV)) : [];
  k.hpoly('stone', [[-U, V], [U, V], [U, LOG], [-U, LOG]], rings, L[5] - 0.1, 0x8f8d86, true);
  for (const q of rings) for (let i = 0; i < m; i++) { const a = q[i], b = q[(i + 1) % m]; k.quad('frame', [a[0], L[5] - 0.1, a[1]], [b[0], L[5] - 0.1, b[1]], [b[0], 21.5, b[1]], [a[0], 21.5, a[1]], 0xf4f3ee, 1.1); }
  k.upPoly('stone', [[-U, L[3], LOG], [U, L[3], LOG], [U, L[3], V], [-U, L[3], V]], 0xa8a9a3);
}

function windows(f: Face, at: [number, number][], y: number, h = 1.85, k?: HallKit): void {
  for (const [a, b] of at) {
    f.open({ s0: a, s1: b, y0: y + 0.92, y1: y + 0.92 + h, panes: [b - a > 4 ? 3 : b - a > 2 ? 2 : 1, 1], depth: 0.28 });
    if (k?.detail === 0) f.then((w) => { k.panel('stone', w, a - 0.08, a, y + 0.84, y + 1 + h, 0.012, FRAME); k.panel('stone', w, b, b + 0.08, y + 0.84, y + 1 + h, 0.012, FRAME); k.panel('stone', w, a, b, y + 0.92 + h, y + 1 + h, 0.012, FRAME); });
  }
}

/** One long side; `dir` runs so that the wall faces out; `S(v)` gives s from v. */
function side(k: HallKit, east: boolean, g: (u: number, v: number) => number): void {
  const u = east ? U : -U, o = { frame: FRAME, blinds: 0.45, blindColor: BLIND, depth: 0.28 };
  const span = (i: number): { w: WallRef; len: number; S: (v: number) => number } => {
    const n = NORTH[Math.min(5, i + 1)], s = i >= 3 ? LOG : V; // storey i
    return east ? { w: { p0: [u, s], dir: [0, -1] }, len: s - n, S: (v) => s - v } : { w: { p0: [u, n], dir: [0, 1] }, len: s - n, S: (v) => v - n };
  };
  const COL: [number, number][] = [[17.7, 20.8], [13.2, 15.8], [9.8, 11], [-0.2, 2.4], [-3.6, -2.2], [-8.3, -5.9], [-12.9, -11.3], [-19.6, -16.4]];
  for (let i = 0; i < 5; i++) {
    const { w, len, S } = span(i), y0 = L[i], y1 = L[i + 1], low = y0 + (i ? 0.9 : -3.4);
    const gs = (s: number) => { const v = east ? -(s - (i >= 3 ? LOG : V)) : s + NORTH[Math.min(5, i + 1)]; return g(u + (east ? 1.2 : -1.2), v); };
    facade(k, { w, len }, [{ y0: low, y1: y1 + 0.02, color: i ? TILE : SLATE, mat: i ? 'stucco' : 'stone', joints: i ? undefined : { pitch: 0.62, block: 0.9, dark: 0.86, w: 0.02 } }], { ...o, ground: i < 2 ? gs : undefined }, (f) => {
      const cols = COL.filter(([a, b]) => S(a) > 0.2 && S(a) < len - 0.2 && S(b) > 0.2 && S(b) < len - 0.2).concat(i === 1 || i === 2 ? [[22.7, 24.1]] : []);
      const mine = cols.map(([a, b]) => [Math.min(S(a), S(b)), Math.max(S(a), S(b))] as [number, number]);
      if (i) windows(f, mine.filter(([a]) => !(east && i === 1 && Math.abs(a - S(15.8)) < 0.1)), y0, 1.85, k);
      const doors = (!east && i === 0) || (east && i === 1);
      if (doors) for (const c of [13.3, 15]) f.open({ s0: S(c) - 0.8, s1: S(c) + 0.8, y0: y0 + 0.05, y1: y0 + 2.6, fill: 'window', panes: [2, 1], lit: true, depth: 0.6 });
      if (!east && i === 0) for (const c of [-24, -17, -10, 0, 19.5]) f.open({ s0: S(c) - 1.3, s1: S(c) + 1.3, y0: 0.95, y1: 2.5, panes: [2, 1] });
    });
  }
  // light band with the red line under it at every floor, over the full length of the storey below
  for (let i = 1; i <= 5; i++) {
    const n = NORTH[i], s = i === 4 ? LOG : V, top = i === 5 ? PARAPET : L[i] + 0.92, w: WallRef = east ? { p0: [u, s], dir: [0, -1] } : { p0: [u, n], dir: [0, 1] };
    k.wbox('stone', w, 0, s - n, L[i] + 0.16, top, -0.3, 0.012, BAND, i === 5 ? 'kb' : 'b');
    if (k.detail < 2) k.panel('stone', w, 0, s - n, L[i] + 0.02, L[i] + 0.16, 0.016, RED);
  }
  // open end of the loggia: the corner pier
  const e: WallRef = east ? { p0: [u, V], dir: [0, -1] } : { p0: [u, V - TH], dir: [0, 1] };
  k.panel('stucco', e, 0, TH, L[3] + 0.9, L[5], 0, TILE);
  if (k.detail < 2) { k.panel('stone', e, 0, TH, SPRING - 0.5, SPRING, 0.012, BAND); k.panel('stone', e, 0, TH, SPRING - 0.62, SPRING - 0.5, 0.012, RED); }
  k.quad('stucco', [east ? u : u + 0.5, L[3], LOG], [east ? u - 0.5 : u, L[3], LOG], [east ? u - 0.5 : u, L[5], LOG], [east ? u : u + 0.5, L[5], LOG], TILE, 0.8);
  // glazed bay with corner windows, stacked up the side
  const a = 4.6, b = 9.2, out = 2.05, B = (i: number) => ({ y0: L[i] + 0.9, y1: L[i + 1] + 0.02 }), lo = east ? 1 : 0;
  const ring: UV[] = east ? [[u, b], [u + out, b], [u + out, a], [u, a]] : [[u, a], [u - out, a], [u - out, b], [u, b]];
  for (let j = 0; j < 3; j++) {
    const p = ring[j], q = ring[j + 1], len = Math.hypot(q[0] - p[0], q[1] - p[1]), w: WallRef = { p0: p, dir: [(q[0] - p[0]) / len, (q[1] - p[1]) / len] };
    for (let i = lo; i < 5; i++) {
      const { y0, y1 } = B(i), front = j === 1;
      facade(k, { w, len }, [{ y0: i === lo ? y0 - 3 : y0, y1, color: TILE, mat: 'stucco' }], { ...o, depth: 0.12 }, (f) => {
        if (front) for (const [s0, s1] of [[0.06, 1.35], [1.45, 3.15], [3.25, len - 0.06]]) f.open({ s0, s1, y0: y0 + 0.02, y1: y1 - 0.35, lit: hash(i, j, u) < 0.5 });
        else f.open(j === (east ? 2 : 0) ? { s0: 1.1, s1: len - 0.06, y0: y0 + 0.02, y1: y1 - 0.35 } : { s0: 0.06, s1: 0.95, y0: y0 + 0.02, y1: y1 - 0.35 });
        if (front) f.then((ww) => louvres(k, ww, 0.1, len - 0.1, y0 + 0.1, y1 - 0.4, 12, -0.05, 0.07, 0x9b8478, 0.03));
      });
      k.wbox('stone', w, 0, len, L[i + 1] + 0.16, i === 4 ? PARAPET + 0.25 : L[i + 1] + 0.92, 0, 0.012, BAND, 'kb');
      if (k.detail < 2) k.panel('stone', w, 0, len, L[i + 1] + 0.02, L[i + 1] + 0.16, 0.016, RED);
    }
  }
  k.upPoly('stone', ring.map(([p, q]) => [p, PARAPET, q] as V3), ROOF);
}

function make(k: HallKit, g: (u: number, v: number) => number): void {
  const o = { frame: FRAME, blinds: 0.5, blindColor: BLIND, depth: 0.28 }, S: WallRef = { p0: [-U, V], dir: [1, 0] };
  // ---- Hearst Avenue
  for (const i of [0, 1, 2]) facade(k, { w: S, len: 2 * U }, [{ y0: i ? L[i] + 0.9 : -3, y1: L[i + 1] + 0.02, color: i ? TILE : SLATE, mat: (i ? 'stucco' : 'stone') as MatKey, joints: i ? undefined : { pitch: 0.62, block: 0.9, dark: 0.86, w: 0.02 } }], { ...o, ground: i ? undefined : (s) => g(s - U, V + 1.2) }, (f) => {
    if (i) windows(f, BAYS.map((c) => [c + U - 2.25, c + U + 2.25]), L[i], 1.92, k);
    else for (const c of BAYS) f.open({ s0: c + U - 2.25, s1: c + U + 2.25, y0: 0.75, y1: 2.45, panes: [3, 1] });
  });
  for (const i of [1, 2, 3]) { k.wbox('stone', S, 0, 2 * U, L[i] + 0.16, L[i] + 0.92, -0.3, 0.012, BAND, 'b'); if (k.detail < 2) k.panel('stone', S, 0, 2 * U, L[i] + 0.02, L[i] + 0.16, 0.016, RED); }
  k.panel('stone', S, 0, 2 * U, L[5] + 0.14, PARAPET, 0.012, BAND);
  k.panel('stone', S, 0, 2 * U, L[5], L[5] + 0.14, 0.016, RED);
  loggia(k);
  if (k.detail === 2) for (const [c, y] of BAYS.flatMap((c) => [[c, 0]] as [number, number][])) k.panel('glass', { p0: [-U, V - TH], dir: [1, 0] }, c + U - R, c + U + R, L[3] + y, L[5], 0, 0xffffff);
  if (k.detail === 0) lettering(k, S, 4.2, 3.05, 'SODA HALL', 0.46, 0x4a3a30, 0.04, 0.16);
  side(k, false, g); side(k, true, g);
  // ---- terraces to the north
  for (let i = 0; i < 5; i++) {
    const n = NORTH[i + 1], w: WallRef = { p0: [U, n], dir: [-1, 0] }, y0 = L[i], next = NORTH[Math.min(5, i + 2)];
    const gs = (s: number) => g(U - s, n - 1.2);
    facade(k, { w, len: 2 * U }, [{ y0: i ? y0 : -3, y1: L[i + 1] + 0.02, color: i ? TILE : SLATE, mat: (i ? 'stucco' : 'stone') as MatKey }], { ...o, ground: i ? undefined : gs }, (f) => {
      for (const c of BAYS) f.open({ s0: c + U - 2.25, s1: c + U + 2.25, y0: i ? y0 + 0.1 : 1.0, y1: y0 + 2.9, panes: [3, 1], depth: 0.2 });
    });
    const top = i === 4 ? PARAPET : L[i + 1] + 0.92;
    k.wbox('stone', w, 0, 2 * U, L[i + 1] + 0.16, top, -0.3, 0.012, BAND, 'b');
    if (k.detail < 2) k.panel('stone', w, 0, 2 * U, L[i + 1] + 0.02, L[i + 1] + 0.16, 0.016, RED);
    if (i < 4) {
      k.upPoly('stone', [[-U, L[i + 1] + 0.02, n], [U, L[i + 1] + 0.02, n], [U, L[i + 1] + 0.02, next], [-U, L[i + 1] + 0.02, next]], 0xa7aaa4);
      if (k.detail === 0) for (const t of i === 0 ? [-9, -2, 5, 12] : i === 1 ? [-6, 8] : [3]) { // a table and its benches
        const c = (n + next) / 2;
        k.box('stone', t - 0.9, t + 0.9, L[i + 1] + 0.7, L[i + 1] + 0.76, c - 0.4, c + 0.4, 0x8d8f8c); k.box('stone', t - 0.08, t + 0.08, L[i + 1], L[i + 1] + 0.7, c - 0.2, c + 0.2, 0x6d6f6d, 'bt');
        for (const q of [-0.75, 0.75]) k.box('stone', t - 0.9, t + 0.9, L[i + 1] + 0.36, L[i + 1] + 0.44, c + q - 0.15, c + q + 0.15, 0x8d8f8c);
      }
    }
  }
  // foot-bridge from the upper garden to the building behind
  k.box('stone', -13.6, -11.2, 3.9, 4.22, -31, -27.8, 0xb9b9b4, '');
  // ---- roof: deck behind the parapet, raised over the loggia, sloping lights before the penthouse
  roofDeck(k, [[-U, V], [U, V], [U, -4.5], [-U, -4.5]], L[5] + 0.02, PARAPET, ROOF, BAND, 0.3);
  k.box('stone', -U + 0.3, U - 0.3, L[5], 21.45, LOG, V - 0.3, ROOF, 'b');
  if (k.detail < 2) for (const c of BAYS) k.lathe('stone', c, 21.45, 25.3, [[1.05, 0], [1.05, 0.2], [0.85, 0.25], [0, 0.4]], 0xdfe6e6, 12);
  k.box('stone', -14.2, 13.6, L[5], PENT, 8.5, 18.5, 0xb5bcb2, 'b');
  if (k.detail === 0) for (let i = 0; i < 9; i++) k.panel('stone', { p0: [-14.2, 18.5], dir: [1, 0] }, 0.2, 27.6, L[5] + 0.6 + i * 0.36, L[5] + 0.66 + i * 0.36, 0.012, 0x8e968d);
  for (const c of [-7, 7.5]) k.quad('glass', [c - 4, L[5] + 0.3, 4.4], [c - 4, 22.7, 8.5], [c + 4, 22.7, 8.5], [c + 4, L[5] + 0.3, 4.4], 0xffffff);
  for (const w of [{ p0: [-U, V], dir: [1, 0] }, { p0: [U, V], dir: [0, -1] }, { p0: [-U, -4.5], dir: [0, 1] }] as WallRef[]) rail(k, w, 0.2, (w.dir[0] ? 2 * U : V + 4.5) - 0.2, PARAPET, 0.75, -0.2, 0xb9bcbb, 2);
  trellis(k, g);
}

/** Dark steel posts with a timber grid, along the walk to Etcheverry Hall; slate piers carry its raised end on Hearst. */
const POSTS = Array.from({ length: 17 }, (_, i) => -45 + i * 4.5), PU: UV = [-29.3, -22.6];
function trellis(k: HallKit, g: (u: number, v: number) => number): void {
  const y = 3.75, v0 = -47, v1 = 28.2;
  if (k.detail === 2) { for (const u of PU) sheet(k, [[u - 0.2, y, v0], [u + 0.2, y, v0], [u + 0.2, y, v1], [u - 0.2, y, v1]], TIMBER, 0.3); for (let v = v0; v < v1; v += 4.5) sheet(k, [[-30, y, v], [-21.6, y, v], [-21.6, y, v + 0.9], [-30, y, v + 0.9]], TIMBER, 0.3); return; }
  for (const v of POSTS) for (const u of PU) k.box('stone', u - 0.17, u + 0.17, g(u, v) - 0.3, y - 0.3, v - 0.17, v + 0.17, STEEL, 'bt');
  for (const u of PU) k.box('stone', u - 0.11, u + 0.11, y - 0.35, y, v0, v1, STEEL, '');
  const n = k.detail === 0 ? 1.5 : 3;
  for (let v = v0 + 0.4; v < v1; v += n) sheet(k, [[-30.2, y + 0.22, v - 0.06], [-21.5, y + 0.22, v - 0.06], [-21.5, y + 0.22, v + 0.06], [-30.2, y + 0.22, v + 0.06]], TIMBER, 0.2);
  if (k.detail === 0) for (let v = v0 + 0.4; v < v1; v += n) for (const [q, d] of [[v - 0.06, -1], [v + 0.06, 1]] as const) { const a: V3[] = [[-30.2, y + 0.02, q], [-21.5, y + 0.02, q], [-21.5, y + 0.22, q], [-30.2, y + 0.22, q]]; k.poly('stone', d > 0 ? a : a.reverse(), TIMBER, 0.85); }
  for (const u of k.detail === 0 ? [-30, -28, -26, -24, -22] : [-30, -26, -22]) k.box('stone', u - 0.05, u + 0.05, y + 0.22, y + 0.42, v0, v1, TIMBER, '');
  // raised end over the corner of Hearst
  const h = 4.35;
  for (const [u, v] of [[-30.4, 33.4], [-21, 33.4], [-21, 28.8], [-30.4, 28.8]]) { const b = g(u, v) - 0.4, t = h - 0.5, r = 0.62, s = 0.42, P = (x: number, z: number, e: number, yy: number): V3 => [u + x * e, yy, v + z * e]; for (const [a, c] of [[[-1, 1], [1, 1]], [[1, 1], [1, -1]], [[1, -1], [-1, -1]], [[-1, -1], [-1, 1]]] as const) k.quad('stone', P(a[0], a[1], r, b), P(c[0], c[1], r, b), P(c[0], c[1], s, t), P(a[0], a[1], s, t), SLATE, 1); k.upPoly('stone', [P(-1, -1, s, t), P(1, -1, s, t), P(1, 1, s, t), P(-1, 1, s, t)], SLATE); k.box('stone', u - 0.12, u + 0.12, t, h, v - 0.12, v + 0.12, STEEL, 'b'); }
  for (const v of [28.8, 33.4]) k.box('stone', -32.2, -19.4, h, h + 0.32, v - 0.12, v + 0.12, 0x4d6a66, '');
  for (let u = -32; u <= -19.4; u += 1.55) k.box('stone', u - 0.06, u + 0.06, h + 0.32, h + 0.52, 27.4, 35, TIMBER, '');
  for (let v = 27.6; v < 35.1; v += k.detail === 0 ? 1.45 : 2.9) k.box('stone', -32.4, -19.2, h + 0.52, h + 0.72, v - 0.06, v + 0.06, TIMBER, '');
}

const soda: Landmark = {
  id: 'soda-hall',
  name: 'Soda Hall',
  replaces: ['w280300979'],
  views: [
    { name: 'From Hearst Avenue', pos: at3(-34, 0.6, 54), target: at3(0, 10, 12) },
    { name: 'Under the trellis', pos: at3(-26, 1.9, 24), target: at3(-26, 2.4, -20) },
  ],
  clearTrees: [-42, -36, -30, -24, -18, -12, -6, 0, 6, 12, 18, 24, 31].map((v) => ({ x: F.x(-26, v), z: F.z(-26, v), r: 5 })),
  clearProps: [-42, -33, -24, -15, -6, 3, 12, 21, 30].map((v) => ({ x: F.x(-26, v), z: F.z(-26, v), r: 5 })),
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('soda-hall', F, 34, patterned(ctx, F, 'soda tile', CHECKER, 0.55), (k) => make(k, g), 65, 170);
    const s = new Solids(ctx, new HallKit(F));
    for (let i = 1; i <= 5; i++) s.prism([[-U, NORTH[i]], [U, NORTH[i]], [U, i >= 4 ? LOG : V], [-U, i >= 4 ? LOG : V]], L[i - 1] - (i === 1 ? 3 : 0), L[i]);
    // loggia: sill, piers with their knees, roof
    s.box(-U, U, V - TH, V, L[3], L[3] + 0.8);
    const e = [-U, ...BAYS.flatMap((c) => [c - KNEE, c + KNEE]), U], t = [-U, ...BAYS.flatMap((c) => [c - R, c + R]), U];
    for (let i = 0; i < e.length; i += 2) { s.box(e[i], e[i + 1], V - TH, V, L[3], SPRING); s.box(t[i], t[i + 1], V - TH, V, SPRING, L[5]); }
    for (const c of BAYS) for (const x of [-1, 1]) { s.box(c + x * R, c + x * R * 0.75, V - TH, V, SPRING + R * 0.66, L[5]); s.box(c + x * R * 0.75, c + x * R * 0.35, V - TH, V, SPRING + R * 0.93, L[5]); }
    s.box(-U, U, LOG, V, L[5] - 0.1, 21.45);
    for (const x of [-U + 0.15, U - 0.15]) s.box(x - 0.15, x + 0.15, LOG, V - TH, L[3], L[3] + 0.92);
    s.prism([[-14.2, 8.5], [13.6, 8.5], [13.6, 18.5], [-14.2, 18.5]], L[5], PENT);
    for (const x of [-1, 1]) s.box(x * U, x * (U + 2.05), 4.6, 9.2, -3, PARAPET);
    for (let i = 1; i < 5; i++) s.box(-U, U, NORTH[i], NORTH[i] + 0.3, L[i], L[i] + 0.92);
    for (const [a, b, c, d] of [[-U, U, V - 0.3, V], [-U, U, -4.5, -4.2], [-U, -U + 0.3, -4.5, V], [U - 0.3, U, -4.5, V]]) s.box(a, b, c, d, L[5], PARAPET);
    s.box(-13.6, -11.2, -31, -27.8, 3.9, 4.22);
    for (const v of POSTS) for (const u of PU) s.box(u - 0.17, u + 0.17, v - 0.17, v + 0.17, g(u, v) - 0.3, 3.4);
    for (const [u, v] of [[-30.4, 33.4], [-21, 33.4], [-21, 28.8], [-30.4, 28.8]]) s.box(u - 0.6, u + 0.6, v - 0.6, v + 0.6, g(u, v) - 0.4, 3.85);
    return lod;
  },
};
export default soda;
