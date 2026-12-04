/**
 * Sproul Hall itself: centre block with its attic storey and hipped tile roof, projecting north and south wings
 * whose tile roofs wrap round flat wells, the lower east range, the Ionic portico with its pediment, deep-set
 * windows, balconies and the Savio Steps.
 */
import * as THREE from 'three';
import type { LandmarkCtx } from '../types';
import type { Collider } from '../../engine/types';
import { soup, hash01, trs } from './kit';
import { Model, Wall, type P3, type UV } from '../south/model';
import { railing, text } from '../south/parts';
import {
  CB, NW, SW, EL, PORTICO, F, CB_EAVE, CB_RIDGE, W_EAVE, W_RIDGE, EL_TOP, COL_TOP, PED_APEX, STEPS, TH, ATTIC,
  frameMatrix, rectPoly, wx, wz,
} from './frame';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const g = (v: number) => new THREE.Color(v, v, v);

const WALL = g(0.93);
const TRIM = g(1.0);
const BASE = g(0.86);
const SHADE = g(0.8);
const STEP = new THREE.Color(0.9, 0.88, 0.83);
const STEP2 = new THREE.Color(0.84, 0.82, 0.77);
const SASH = 0x6f7577;

export const COLUMNS_V = [-5.1, -1.7, 1.7, 5.1];
export const COLUMN_U = 1.35;
const COL_R = 0.78;

/** Closed convex triangle set with every face turned away from the centroid. */
function solid(tris: THREE.Vector3[][]): THREE.BufferGeometry {
  const c = new THREE.Vector3();
  let n = 0;
  for (const t of tris) for (const p of t) { c.add(p); n++; }
  c.divideScalar(n);
  return soup(tris.map((t) => {
    const nn = new THREE.Vector3().subVectors(t[1], t[0]).cross(new THREE.Vector3().subVectors(t[2], t[0]));
    const m = new THREE.Vector3().add(t[0]).add(t[1]).add(t[2]).divideScalar(3).sub(c);
    return nn.dot(m) >= 0 ? t : [t[0], t[2], t[1]];
  }));
}

export interface HallParts {
  kit: Model;
  fine: Model;
  colliders: Collider[];
  walkables: THREE.Mesh[];
  lamps: [number, number, number][];
  /** Landing levels actually used (m), for the paving drawn on them. */
  levels: { L1: number; L2: number };
}

export function buildHall(ctx: LandmarkCtx): HallParts {
  const frame = frameMatrix();
  const k = new Model(), fine = new Model();
  const colliders: Collider[] = [];
  const walkables: THREE.Mesh[] = [];
  const lamps: [number, number, number][] = [];
  const ground = (u: number, v: number) => ctx.heightAt(wx(u, v), wz(u, v));
  const minGround = (r: { u0: number; u1: number; v0: number; v1: number }) => {
    let m = Infinity;
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
      m = Math.min(m, ground(r.u0 + ((r.u1 - r.u0) * i) / 6, r.v0 + ((r.v1 - r.v0) * j) / 6));
    }
    return m;
  };

  const band = (r: { u0: number; u1: number; v0: number; v1: number }, y0: number, y1: number, p: number, tint: THREE.Color, key = 'stone') =>
    k.boxMM(key, r.u0 - p, y0, r.v0 - p, r.u1 + p, y1, r.v1 + p, tint);
  const prism = (r: { u0: number; u1: number; v0: number; v1: number }, yMin: number, yMax: number, walkableTop = false) =>
    colliders.push({ kind: 'prism', polygon: rectPoly(r.u0, r.u1, r.v0, r.v1), yMin, yMax, walkableTop });
  const box = (u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, walkableTop = true) => {
    const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
    colliders.push({ kind: 'box', center: [wx(uc, vc), (y0 + y1) / 2, wz(uc, vc)], half: [(u1 - u0) / 2, (y1 - y0) / 2, (v1 - v0) / 2], yaw: TH, walkableTop });
  };
  const walkable = (geo: THREE.BufferGeometry, name: string) => {
    const m = new THREE.Mesh(geo.clone().applyMatrix4(frame));
    m.name = name;
    walkables.push(m);
  };

  const PORCH_TOP = 101.72;

  // ---- walls with deep-set windows ----------------------------------------------------------------------------
  const DEPTH = 0.34;
  let seed = 0;
  type Row = { y0: number; y1: number; at: [number, number][]; cols: number; bars: number[] };
  /** A window row: centres s, width w, sill and head; bars are the horizontal sash lines as fractions of the height. */
  const row = (centres: number[], w: number, y0: number, y1: number, cols = 2, bars = [0.36, 0.68]): Row => ({ y0, y1, at: centres.map((c) => [c - w / 2, c + w / 2] as [number, number]), cols, bars });
  const even = (len: number, n: number, m = 0) => Array.from({ length: n }, (_, i) => m + ((len - 2 * m) * (i + 0.5)) / n);
  const face = (a: UV, b: UV, y0: number, y1: number, rows: Row[], o = 0) => {
    const w = new Wall(a, b);
    w.punched(k, 'stone', 0, w.len, y0, y1, rows, DEPTH, WALL, SHADE, o);
    for (const r of rows) for (const [s0, s1] of r.at) {
      const lit = hash01(++seed * 7 + 3) < 0.55, h = r.y1 - r.y0;
      w.rect(k, lit ? 'glass' : 'glassUnlit', s0, s1, r.y0, r.y1, o - DEPTH, 0xffffff);
      const q = o - DEPTH;
      for (let c = 1; c < r.cols; c++) { const s = s0 + ((s1 - s0) * c) / r.cols; w.rect(fine, 'paint', s - 0.035, s + 0.035, r.y0, r.y1, q + 0.03, SASH); }
      for (const t of r.bars) w.rect(fine, 'paint', s0, s1, r.y0 + h * t - 0.035, r.y0 + h * t + 0.035, q + 0.032, SASH);
      w.rect(fine, 'paint', s0, s0 + 0.07, r.y0, r.y1, q + 0.034, SASH); w.rect(fine, 'paint', s1 - 0.07, s1, r.y0, r.y1, q + 0.034, SASH);
      w.rect(fine, 'paint', s0, s1, r.y1 - 0.07, r.y1, q + 0.034, SASH); w.rect(fine, 'paint', s0, s1, r.y0, r.y0 + 0.08, q + 0.034, SASH);
    }
    // joint lines of the coursed wall every 0.95 m, drawn near only
    return w;
  };
  /** Iron balcony on a moulded slab. */
  const balcony = (w: Wall, sc: number, y: number, half: number) => {
    w.box(k, 'stone', sc - half - 0.1, sc + half + 0.1, y - 0.2, y, 0, 0.72, TRIM);
    w.box(k, 'stone', sc - half + 0.1, sc + half - 0.1, y - 0.4, y - 0.2, 0, 0.5, WALL);
    const P = (s: number, o: number): P3 => w.P(s, y, o);
    railing(fine, 'paint', [P(sc - half, 0.04), P(sc - half, 0.64), P(sc + half, 0.64), P(sc + half, 0.04)], 0x4b5152, { h: 0.95, gap: 0.2, post: 1.3, top: 0.05 });
    const n = Math.max(2, Math.round((half * 2) / 0.75));
    for (let i = 0; i < n; i++) {
      const a = sc - half + ((2 * half) * i) / n, b = sc - half + ((2 * half) * (i + 1)) / n;
      fine.beam('paint', w.P(a, y + 0.14, 0.64), w.P(b, y + 0.88, 0.64), 0.028, 0.028, 0x4b5152);
      fine.beam('paint', w.P(a, y + 0.88, 0.64), w.P(b, y + 0.14, 0.64), 0.028, 0.028, 0x4b5152);
    }
  };

  // window heights read from the photos against the lidar heights of the capitals and cornices
  const R1: [number, number] = [87.6, 90.6], R2: [number, number] = [92.25, 95.1], R3: [number, number] = [96.65, 98.6];
  const cbBase = minGround(CB) - 0.5, nwBase = minGround(NW) - 0.5, swBase = minGround(SW) - 0.5, elBase = minGround(EL) - 0.5;
  // centre block, west front: four bays either side of the portico, three behind it
  {
    const w = new Wall([CB.u0, CB.v0], [CB.u0, CB.v1]), S = (v: number) => v - CB.v0;
    const side = [...[10.6, 14.6, 18.6, 22.6].map((v) => S(-v - 0.4)), ...[10.6, 14.6, 18.6, 22.6].map((v) => S(v - 0.1))].sort((a, b) => a - b);
    const mid = [-3.4, 0, 3.4].map(S);
    const all = [...side, ...mid];
    face(w.a, w.b, cbBase, COL_TOP + 0.9, [
      { ...row(side, 1.7, ...R1, 3, [0.33, 0.67]) }, { ...row(all, 1.7, ...R2, 3, [0.33, 0.67]) }, { ...row(all, 1.7, ...R3, 3, [0.5]) },
    ].map((r) => r));
    // glazed doors under tall many-paned transoms, the plain name over the middle one
    for (const s of mid) {
      w.box(k, 'stone', s - 1.2, s + 1.2, F, 90.95, 0, 0.1, TRIM, 'flrt');
      w.rect(k, 'glass', s - 0.95, s + 0.95, F + 0.04, 90.6, 0.11, 0xffffff);
      for (const t of [-0.95, -0.03, 0.89]) w.rect(fine, 'paint', s + t, s + t + 0.08, F, 88.85, 0.13, 0x8d9496);
      for (let i = 1; i < 4; i++) w.rect(fine, 'paint', s - 0.95 + i * 0.475 - 0.02, s - 0.95 + i * 0.475 + 0.02, 88.95, 90.6, 0.13, 0x8d9496);
      for (const [y, h] of [[F, 0.25], [88.8, 0.18], [89.5, 0.04], [90.05, 0.04], [90.54, 0.08], [F + 1.0, 0.08]]) w.rect(fine, 'paint', s - 0.95, s + 0.95, y, y + h, 0.132, 0x8d9496);
    }
    w.box(k, 'stone', mid[1] - 1.15, mid[1] + 1.15, 90.95, 91.32, 0, 0.1, TRIM, 'flrtb');
    text(fine, 'paint', w, 'SPROUL HALL', mid[1], 91.1, 0.15, 0.115, 0x4b4f50, { weight: 0.7 });
    text(fine, 'paint', w, 'ADMINISTRATION', mid[1], 90.99, 0.07, 0.115, 0x4b4f50, { weight: 0.7 });
    for (const s of mid) balcony(w, s, 91.75, 1.1);
    // flat pilaster strips beside the portico
    for (const s of [-1, 1]) w.box(k, 'stone', S(s * 8.3) - 0.8, S(s * 8.3) + 0.8, F - 0.3, COL_TOP, 0, 0.28, g(0.96), 'flr');
  }
  // centre block, ends (above the wings' roofs) and the tall east wall over the low range
  face([CB.u0, CB.v1], [CB.u1, CB.v1], swBase, COL_TOP + 0.9, []);
  face([CB.u1, CB.v0], [CB.u0, CB.v0], nwBase, COL_TOP + 0.9, []);
  {
    const L = CB.v1 - CB.v0, c = even(L, 12, 1.2);
    face([CB.u1, CB.v1], [CB.u1, CB.v0], EL_TOP - 0.3, ATTIC.eave - 0.45, [
      row(c, 1.5, R2[0] + 0.55, R2[1] + 0.1, 2, [0.5]), row(c, 1.5, ...R3, 2, [0.5]), row(c, 1.5, 100.6, 102.6, 2, [0.5]),
    ]);
  }
  prism(CB, cbBase, CB_EAVE);

  // wings: two windows and one wide balcony on the west ends, long outer sides, courts and east ends
  for (const [r, s, base] of [[NW, -1, nwBase], [SW, 1, swBase]] as const) {
    const top = W_EAVE - 2.0, D = r.v1 - r.v0, L = r.u1 - r.u0, W1: [number, number] = [87.8, 90.85], W2: [number, number] = [92.85, 95.2];
    const west = face([r.u0, r.v0], [r.u0, r.v1], base, top, [row([D / 2 - 2.35, D / 2 + 2.35], 1.45, ...W1), row([D / 2 - 2.35, D / 2 + 2.35], 1.45, 92.1, 95.2, 2, [0.4, 0.75])]);
    balcony(west, D / 2, 92.0, 3.75);
    const cols = even(L, 10, 1.2);
    const longRows = [row(cols, 1.45, ...W1), row(cols, 1.45, ...W2)];
    if (s < 0) face([r.u1, r.v0], [r.u0, r.v0], base, top, longRows); else face([r.u0, r.v1], [r.u1, r.v1], base, top, longRows);
    const court = s < 0 ? face([r.u0, r.v1], [r.u1, r.v1], base, top, [row([4.2, 7.6], 1.45, ...W1), row([4.2, 7.6], 1.45, ...W2)])
      : face([r.u1, r.v0], [r.u0, r.v0], base, top, [row([L - 7.6, L - 4.2], 1.45, ...W1), row([L - 7.6, L - 4.2], 1.45, ...W2)]);
    void court;
    face([r.u1, r.v1], [r.u1, r.v0], base, top, [row(even(D, 3, 1), 1.45, ...W1), row(even(D, 3, 1), 1.45, ...W2)]);
    prism(r, base, W_EAVE);
    // the neck joining the wing to the centre block, set back behind the court
    const v0 = s < 0 ? r.v1 : CB.v1, v1 = s < 0 ? CB.v0 : r.v0;
    k.block('stone', CB.u0 + 0.3, base, v0, 20.5, W_EAVE + 0.7, v1, WALL, 'btns');
    box(CB.u0 + 0.3, 20.5, base, W_EAVE + 0.7, v0, v1, false);
  }

  // low east range on Barrow Lane: a main floor of tall windows over a basement row, parapet on the lane side
  {
    const L = EL.v1 - EL.v0, c = even(L, 14, 1.0);
    face([EL.u1, EL.v1], [EL.u1, EL.v0], elBase, EL_TOP + 0.9, [row(c.filter((_, i) => i !== 6), 1.5, F + 0.15, F + 1.15, 2, []), row(c, 1.5, F + 1.95, F + 4.6)]);
    const e = new Wall([EL.u1, EL.v1], [EL.u1, EL.v0]);
    e.box(k, 'stone', 0, L, EL_TOP + 0.75, EL_TOP + 0.95, -0.5, 0.1, TRIM);
    e.box(k, 'stone', 0, L, F + 5.0, F + 5.25, 0, 0.14, TRIM, 'ftb');
    e.box(k, 'stone', 0, L, EL_TOP - 0.2, EL_TOP + 0.75, -0.5, -0.02, WALL, 'k');
    e.box(k, 'stone', c[6] - 1.1, c[6] + 1.1, elBase, F + 1.6, 0, 0.12, TRIM, 'flrt'); // service door
    e.rect(k, 'glassUnlit', c[6] - 0.85, c[6] + 0.85, F - 0.1, F + 1.45, 0.13, 0xffffff);
    k.quad('paint', [EL.u0, EL_TOP, EL.v1], [EL.u1 - 0.4, EL_TOP, EL.v1], [EL.u1 - 0.4, EL_TOP, EL.v0], [EL.u0, EL_TOP, EL.v0], 0xa9adae);
    for (const [u, v, h] of [[28.5, 19, 1.3], [28.6, -19, 0.9], [26, -6, 0.5], [30.2, 4, 0.4]]) k.block('paint', u - 0.9, EL_TOP, v - 0.9, u + 0.9, EL_TOP + h, v + 0.9, 0x9a9d9c);
    prism(EL, elBase, EL_TOP, true);
  }

  // base course, belt course, entablatures and cornices
  for (const [r, b] of [[CB, cbBase], [NW, nwBase], [SW, swBase], [EL, elBase]] as const) {
    const C = r === CB ? { ...r, v0: r.v0 + 0.02, v1: r.v1 - 0.02 } : r;
    k.boxMM('stone', C.u0 - 0.06, b, C.v0 - 0.06, C.u1 + (r === CB ? 0 : 0.06), F + (r === EL ? -0.05 : 0.35), C.v1 + 0.06, BASE);
  }
  band(CB, COL_TOP + 0.9, 100.5, 0.0, g(0.9));
  band(CB, COL_TOP + 0.75, COL_TOP + 0.92, 0.06, TRIM);
  const cb3 = { ...CB, u1: CB.u1 - 0.55 };
  band(cb3, 100.5, 100.75, 0.2, TRIM);
  band(cb3, 100.75, 101.45, 0.48, g(0.95));
  band(cb3, 101.45, 101.72, 0.6, TRIM);
  // parapet with a walk behind it, then the attic storey
  for (const [u0, u1, v0, v1] of [[CB.u0, CB.u0 + 0.75, CB.v0, CB.v1], [CB.u0, CB.u1 - 0.1, CB.v0, CB.v0 + 0.75], [CB.u0, CB.u1 - 0.1, CB.v1 - 0.75, CB.v1]]) k.boxMM('stone', u0, 101.7, v0, u1, CB_EAVE + 0.25, v1, g(0.95));
  {
    const A = ATTIC, c = [-22.3, -18.3, -14.3, -10.3, 9.8, 13.8, 17.8, 21.8];
    const w = face([A.u0, A.v0], [A.u0, A.v1], 100.4, A.eave - 0.4, [row(c.map((v) => v - A.v0), 1.6, 102.65, 103.45, 2, [])]);
    face([A.u0, A.v1], [A.u1, A.v1], 100.4, A.eave - 0.4, [row(even(A.u1 - A.u0, 4, 1), 1.6, 102.65, 103.45, 2, [])]);
    face([A.u1, A.v0], [A.u0, A.v0], 100.4, A.eave - 0.4, [row(even(A.u1 - A.u0, 4, 1), 1.6, 102.65, 103.45, 2, [])]);
    void w;
    k.boxMM('stone', A.u0 - 0.15, A.eave - 0.4, A.v0 - 0.15, A.u1 + 0.1, A.eave - 0.2, A.v1 + 0.15, TRIM);
    k.boxMM('stone', A.u0 - 0.4, A.eave - 0.2, A.v0 - 0.4, A.u1 + 0.3, A.eave, A.v1 + 0.4, g(0.95));
    box(A.u0 - 0.3, A.u1, CB_EAVE - 0.2, A.eave, A.v0 - 0.3, A.v1 + 0.3, false);
  }
  for (const r of [NW, SW]) {
    const t = W_EAVE - 2.0;
    band(r, t, t + 0.18, 0.07, TRIM);
    band(r, t + 0.18, W_EAVE - 0.95, 0.0, g(0.9));
    band(r, W_EAVE - 0.95, W_EAVE - 0.75, 0.18, TRIM);
    band(r, W_EAVE - 0.75, W_EAVE - 0.22, 0.42, g(0.95));
    band(r, W_EAVE - 0.22, W_EAVE, 0.52, TRIM);
    k.boxMM('stone', r.u0, W_EAVE, r.v0, r.u1, W_EAVE + 0.8, r.v0 + 0.55, g(0.95)); k.boxMM('stone', r.u0, W_EAVE, r.v1 - 0.55, r.u1, W_EAVE + 0.8, r.v1, g(0.95));
    k.boxMM('stone', r.u0, W_EAVE, r.v0, r.u0 + 0.55, W_EAVE + 0.8, r.v1, g(0.95)); k.boxMM('stone', r.u1 - 0.55, W_EAVE, r.v0, r.u1, W_EAVE + 0.8, r.v1, g(0.95));
  }

  // ---- roofs (red tile) ------------------------------------------------------------------------------------------
  const cap = (a: THREE.Vector3, b: THREE.Vector3) => k.bar('roof', a, b, 0.32, 0.16, g(0.8));
  {
    // centre block: hips rising to a long narrow flat strip of plant and skylight
    const A = ATTIC, e = 0.45, in_ = (CB_RIDGE - A.eave) / 0.54, o: P3[] = [[A.u0 - e, A.eave, A.v0 - e], [A.u0 - e, A.eave, A.v1 + e], [A.u1 + 0.3, A.eave, A.v1 + e], [A.u1 + 0.3, A.eave, A.v0 - e]];
    const t: P3[] = [[A.u0 - e + in_, CB_RIDGE, A.v0 - e + in_], [A.u0 - e + in_, CB_RIDGE, A.v1 + e - in_], [A.u1 + 0.3 - in_, CB_RIDGE, A.v1 + e - in_], [A.u1 + 0.3 - in_, CB_RIDGE, A.v0 - e + in_]];
    const tri: THREE.Vector3[][] = [];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, a = V(...o[i]), b = V(...o[j]), c = V(...t[j]), d = V(...t[i]); tri.push([a, b, c], [a, c, d]); cap(V(o[i][0], o[i][1] + 0.04, o[i][2]), V(t[i][0], t[i][1] + 0.04, t[i][2])); }
    const top = [[V(...t[0]), V(...t[1]), V(...t[2])], [V(...t[0]), V(...t[2]), V(...t[3])]];
    const geo = soup(tri);
    k.add('roof', geo);
    walkable(soup([...tri, ...top]), 'sproul-roof-0');
    k.block('paint', t[0][0] + 0.1, CB_RIDGE - 0.3, t[0][2], t[2][0] - 0.1, CB_RIDGE + 0.03, t[1][2], 0x8d9192);
    k.block('paint', t[0][0] + 0.45, CB_RIDGE, -8.8, t[2][0] - 0.45, CB_RIDGE + 0.12, 12.6, 0xd5d7d6);
    // radio masts
    for (const [u, v, h] of [[13.6, -12.2, 4.6], [14.2, -8.6, 3.4], [13.9, 9.2, 3.0]]) {
      fine.post('paint', u, v, CB_RIDGE, CB_RIDGE + h, 0.035, 5, 0x8b8f90);
      for (const t of [0.62, 0.78, 0.92]) { fine.beam('paint', [u - 0.5, CB_RIDGE + h * t, v], [u + 0.5, CB_RIDGE + h * t, v], 0.025, 0.025, 0x8b8f90); fine.beam('paint', [u, CB_RIDGE + h * t, v - 0.5], [u, CB_RIDGE + h * t, v + 0.5], 0.025, 0.025, 0x8b8f90); }
    }
    // floodlights on the cornice aimed at the steps
    for (const v of [-11.2, 10.8]) { fine.block('paint', CB.u0 - 0.35, 102.5, v - 0.45, CB.u0 + 0.05, 102.95, v + 0.45, 0xc9cccb, ''); fine.beam('paint', [CB.u0 + 0.3, 101.9, v], [CB.u0 - 0.1, 102.7, v], 0.06, 0.06, 0x9a9d9c); }
  }
  for (const [r, s] of [[NW, -1], [SW, 1]] as const) {
    const i0 = 0.75, yb = W_EAVE + 0.7, u0 = r.u0 + i0, u1 = r.u1 - i0, v0 = r.v0 + i0, v1 = r.v1 - i0, h = (v1 - v0) / 2, vm = (v0 + v1) / 2, yr = W_RIDGE;
    const ra = V(u0 + h, yr, vm), rb = V(u1 - h, yr, vm);
    const tri = [
      [V(u0, yb, v1), V(u1, yb, v1), rb], [V(u0, yb, v1), rb, ra], [V(u1, yb, v0), V(u0, yb, v0), ra], [V(u1, yb, v0), ra, rb],
      [V(u0, yb, v0), V(u0, yb, v1), ra], [V(u1, yb, v1), V(u1, yb, v0), rb],
    ];
    // the neck's own slope, facing west, running from the wing's ridge to the centre block
    const n0 = s < 0 ? vm + 0.3 : CB.v1, n1 = s < 0 ? CB.v0 : vm - 0.3, e0 = CB.u0 + 0.2, e1 = 10.4;
    tri.push([V(e0, yb, n0), V(e0, yb, n1), V(e1, yr, n1)], [V(e0, yb, n0), V(e1, yr, n1), V(e1, yr, n0)]);
    tri.push([V(e1, yr, n0), V(e1, yr, n1), V(15.2, yr, n1)], [V(e1, yr, n0), V(15.2, yr, n1), V(15.2, yr, n0)]);
    const geo = soup(tri);
    k.add('roof', geo);
    walkable(geo, `sproul-roof-${s < 0 ? 1 : 2}`);
    for (const [cu, cv, p] of [[u0, v0, ra], [u0, v1, ra], [u1, v0, rb], [u1, v1, rb]] as const) cap(V(cu, yb + 0.04, cv), V(p.x, p.y + 0.04, p.z));
    cap(V(ra.x, yr + 0.04, vm), V(rb.x, yr + 0.04, vm));
    // sunk light well with a pale curb, and the flat membrane deck of plant beside it
    const c0 = s < 0 ? -34.6 : 28.0, c1 = c0 + 5.2;
    k.block('paint', 10.7, yr - 0.4, c0 - 0.35, 14.7, yr + 0.22, c1 + 0.35, 0xcfd1cf); k.quad('paint', [11.2, yr + 0.23, c1], [14.2, yr + 0.23, c1], [14.2, yr + 0.23, c0], [11.2, yr + 0.23, c0], 0x3a3f42);
    const d0 = s < 0 ? -34.9 : 27.9, d1 = s < 0 ? -28.9 : 34.0;
    k.block('paint', 15.2, W_EAVE, d0, 25.6, 99.55, d1, 0xc9bfae);
    for (const [u, v] of [[17.5, 0.25], [20.8, 0.6], [23.6, 0.4]]) k.block('paint', u - 0.9, 99.5, d0 + (d1 - d0) * v - 0.8, u + 0.9, 100.5, d0 + (d1 - d0) * v + 0.8, 0x9fa3a3);
  }

  // ---- portico: antae, four Ionic columns, entablature, pediment ------------------------------------------------
  const P = PORTICO;
  for (const s of [-1, 1]) {
    const va = s * 5.95, vb = s * 7.5;
    k.boxMM('stone', P.u0, F - 0.1, Math.min(va, vb), P.u1, COL_TOP - 0.55, Math.max(va, vb), WALL);
    k.boxMM('stone', P.u0 - 0.08, F - 0.1, Math.min(va, vb) - 0.08, P.u1, F + 0.55, Math.max(va, vb) + 0.08, TRIM);
    k.boxMM('stone', P.u0 - 0.1, COL_TOP - 0.55, Math.min(va, vb) - 0.1, P.u1, COL_TOP, Math.max(va, vb) + 0.1, TRIM);
    box(P.u0, P.u1, F - 0.1, COL_TOP, Math.min(va, vb), Math.max(va, vb), false);
  }
  const colProfile = [
    [0, 0], [0.92, 0], [0.92, 0.14], [0.88, 0.2], [0.83, 0.3], [0.79, 0.36], [0.85, 0.42], [0.85, 0.5], [0.8, 0.56],
    [COL_R, 0.7], [COL_R - 0.01, 3.5], [0.74, 7.5], [0.67, 10.7], [0.72, 10.76], [0.72, 10.86], [0.67, 10.9], [0.67, 11.1], [0, 11.1],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const colGeo = new THREE.LatheGeometry(colProfile, 18);
  const bolster = new THREE.CylinderGeometry(0.25, 0.25, 1.36, 10);
  const voluteRing = new THREE.TorusGeometry(0.19, 0.065, 4, 12);
  const voluteEye = new THREE.CylinderGeometry(0.07, 0.07, 1.44, 8);
  for (const v of COLUMNS_V) {
    const u = COLUMN_U;
    k.boxMM('stone', u - 0.95, F - 0.1, v - 0.95, u + 0.95, F + 0.3, v + 0.95, TRIM);
    k.add('stone', colGeo, trs(u, F + 0.3, v), g(0.98));
    // capital: echinus, volute bolsters running front to back, spirals on the front and back, abacus
    k.cyl('stone', u, v, F + 11.4, F + 11.66, 0.69, 0.82, 16, TRIM);
    for (const s of [-1, 1]) {
      k.add('stone', bolster, trs(u, F + 11.74, v + s * 0.62, Math.PI / 2, 0, Math.PI / 2), TRIM);
      for (const f of [-1, 1]) k.add('stone', voluteRing, trs(u + f * 0.68, F + 11.72, v + s * 0.62, 0, Math.PI / 2, 0), g(0.88));
      k.add('stone', voluteEye, trs(u, F + 11.72, v + s * 0.62, Math.PI / 2, 0, Math.PI / 2), g(0.85));
    }
    k.boxMM('stone', u - 0.9, F + 11.96, v - 0.9, u + 0.9, COL_TOP, v + 0.9, TRIM);
    colliders.push({ kind: 'cylinder', center: [wx(u, v), wz(u, v)], radius: 0.82, yMin: F - 0.1, yMax: COL_TOP });
  }
  // entablature over the portico (architrave in three fasciae, frieze, cornice)
  {
    const u0 = P.u0, v0 = -7.7, v1 = 7.7;
    k.boxMM('stone', u0, COL_TOP, v0, P.u1, COL_TOP + 0.3, v1, g(0.93));
    k.boxMM('stone', u0 - 0.04, COL_TOP + 0.3, v0, P.u1, COL_TOP + 0.6, v1, g(0.96));
    k.boxMM('stone', u0 - 0.08, COL_TOP + 0.6, v0, P.u1, COL_TOP + 0.9, v1, TRIM);
    k.boxMM('stone', u0, COL_TOP + 0.9, v0, P.u1, 100.5, v1, g(0.88));
    k.boxMM('stone', u0 - 0.2, 100.5, v0 - 0.2, P.u1, 100.75, v1 + 0.2, TRIM);
    k.boxMM('stone', u0 - 0.55, 100.75, v0 - 0.55, P.u1, 101.45, v1 + 0.55, TRIM);
    k.boxMM('stone', u0 - 0.62, 101.45, v0 - 0.62, P.u1, PORCH_TOP, v1 + 0.62, g(0.94));
    box(u0 - 0.6, P.u1, COL_TOP, PORCH_TOP, v0 - 0.6, v1 + 0.6, true);
    // pediment: recessed tympanum, raking cornices, small gable roof running back into the main roof
    const half = v1 + 0.62, apex = PED_APEX;
    const tri = (uFront: number, uBack: number, yb: number, ya: number, hw: number) => {
      const a = V(uFront, yb, -hw), b = V(uFront, yb, hw), c = V(uFront, ya, 0);
      const a2 = V(uBack, yb, -hw), b2 = V(uBack, yb, hw), c2 = V(uBack, ya, 0);
      return solid([[a, c, b], [a2, b2, c2], [a, a2, c2], [a, c2, c], [b, c, c2], [b, c2, b2]]);
    };
    k.add('stone', tri(u0 + 0.15, P.u1 + 2.5, PORCH_TOP, apex - 0.5, half - 0.9), undefined, g(0.88));
    const slope = Math.atan2(apex - PORCH_TOP, half);
    for (const s of [-1, 1]) {
      const a = V(u0 - 0.1, PORCH_TOP + 0.2, s * (half + 0.05)), b = V(u0 - 0.1, apex - 0.05, 0);
      const len = a.distanceTo(b);
      k.add('stone', new THREE.BoxGeometry(len, 0.5, 1.4), trs(u0 + 0.6, (a.y + b.y) / 2, (a.z + b.z) / 2, s * slope, 0, 0, 1, 1, 1).multiply(trs(0, 0, 0, 0, Math.PI / 2, 0)), TRIM);
    }
    const ridgeEnd = P.u1 + 3.2;
    const ga = V(u0 - 0.6, apex + 0.05, 0), gb = V(ridgeEnd, apex + 0.05, 0);
    const roof = soup([
      [V(u0 - 0.6, PORCH_TOP + 0.3, -half - 0.1), ga, gb], [V(u0 - 0.6, PORCH_TOP + 0.3, -half - 0.1), gb, V(ridgeEnd, PORCH_TOP + 0.3, -half - 0.1)],
      [V(u0 - 0.6, PORCH_TOP + 0.3, half + 0.1), V(ridgeEnd, PORCH_TOP + 0.3, half + 0.1), gb], [V(u0 - 0.6, PORCH_TOP + 0.3, half + 0.1), gb, ga],
    ]);
    k.add('roof', roof);
    walkable(roof, 'sproul-portico-roof');
    cap(V(P.u1, apex + 0.05, 0), gb);
  }

  // ---- Savio Steps ------------------------------------------------------------------------------------------
  const [L0, L1d, L2d, L3] = STEPS.levels;
  // Landing levels: the design level, raised if the lidar ground in the middle of the landing is higher (the
  // lidar model rounds the step edges off, so the ends next to the risers and the lawn banks are left out).
  const p95 = (u0: number, u1: number, v0: number, v1: number) => {
    const hs: number[] = [];
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 12; j++) hs.push(ground(u0 + ((u1 - u0) * i) / 8, v0 + ((v1 - v0) * j) / 12));
    hs.sort((a, b) => a - b);
    return hs[Math.floor(hs.length * 0.95)];
  };
  const vA = STEPS.vMin, vB = STEPS.vMax;
  const L1 = Math.max(L1d, p95(STEPS.f1[1] + 0.5, STEPS.f2[0] - 0.8, -10, 10) + 0.03);
  const L2 = Math.max(L2d, p95(STEPS.f2[1] + 0.8, STEPS.main[0] - 0.6, -10, 10) + 0.03);
  const bottom = (u0: number, u1: number, v0: number, v1: number) => {
    let m = Infinity;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 6; j++) m = Math.min(m, ground(u0 + ((u1 - u0) * i) / 4, v0 + ((v1 - v0) * j) / 6));
    return m - 0.4;
  };
  const flight = (ua: number, ub: number, ya: number, yb: number, n: number, v0: number, v1: number) => {
    const bot = bottom(ua, ub, v0, v1);
    const td = (ub - ua) / n;
    for (let i = 0; i < n; i++) {
      const top = ya + ((i + 1) * (yb - ya)) / n;
      const u0 = ua + i * td;
      k.boxMM('stone', u0, bot, v0, ub, top, v1, i % 2 ? STEP : STEP2);
      k.boxMM('stone', u0 - 0.03, top - 0.05, v0, u0 + 0.05, top + 0.005, v1, SHADE);
      box(u0, ub, bot, top, v0, v1);
    }
  };
  const landing = (u0: number, u1: number, y: number, v0: number, v1: number) => {
    const bot = bottom(u0, u1, v0, v1);
    k.boxMM('stone', u0, bot, v0, u1, y, v1, STEP2);
    box(u0, u1, bot, y, v0, v1);
  };
  flight(STEPS.f1[0], STEPS.f1[1], L0, L1, 4, vA, vB);
  landing(STEPS.f1[1], STEPS.f2[0], L1, vA, vB);
  flight(STEPS.f2[0], STEPS.f2[1], L1, L2, 5, vA, vB);
  landing(STEPS.f2[1], STEPS.main[0], L2, vA, vB);
  for (const [v0, v1] of [[vA, -STEPS.mainV], [STEPS.mainV, vB]]) landing(STEPS.main[0], CB.u0, L2, v0, v1);
  flight(STEPS.main[0], STEPS.main[1], L2, L3, 12, -STEPS.mainV, STEPS.mainV);
  landing(STEPS.main[1], CB.u0, L3, -STEPS.mainV, STEPS.mainV);
  // low cheek walls along the main flight
  for (const s of [-1, 1]) {
    const v0 = s > 0 ? STEPS.mainV : -STEPS.mainV - 0.45, v1 = v0 + 0.45;
    k.boxMM('stone', STEPS.main[0], L2 - 0.2, v0, PORTICO.u0, L2 + 0.45, v1, TRIM);
    k.boxMM('stone', STEPS.main[1] - 1.2, L2 - 0.2, v0, PORTICO.u0, L3 + 0.45, v1, TRIM);
    box(STEPS.main[0], PORTICO.u0, L2 - 0.2, L2 + 0.45, v0, v1);
  }

  // ---- lamps on square plinths beside the foot of the main flight -----------------------------------------
  for (const s of [-1, 1]) {
    const v = s * 11.6;
    k.boxMM('stone', -6.4, L2 - 0.2, v - 0.55, -5.3, L2 + 0.95, v + 0.55, STEP2);
    k.boxMM('stone', -6.5, L2 + 0.95, v - 0.65, -5.2, L2 + 1.05, v + 0.65, TRIM);
    box(-6.5, -5.2, L2 - 0.2, L2 + 1.05, v - 0.65, v + 0.65);
    lamps.push([-5.85, v, L2 + 1.05]);
  }

  return { kit: k, fine, colliders, walkables, lamps, levels: { L1, L2 } };
}
