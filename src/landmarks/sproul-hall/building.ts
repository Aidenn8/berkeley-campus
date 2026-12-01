/**
 * Sproul Hall itself: centre block with hipped tile roof, projecting north and south wings, the lower east
 * range, the Ionic portico with its pediment, windows, balconies and the Savio Steps.
 */
import * as THREE from 'three';
import type { LandmarkCtx } from '../types';
import type { Collider } from '../../engine/types';
import { Kit, soup, hipRoof, hash01, trs } from './kit';
import {
  CB, NW, SW, EL, PORTICO, F, CB_EAVE, CB_RIDGE, W_EAVE, W_RIDGE, EL_TOP, COL_TOP, PED_APEX, STEPS, TH,
  frameMatrix, rectPoly, wx, wz,
} from './frame';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const g = (v: number) => new THREE.Color(v, v, v);

type Face = { nu: number; nv: number };
const FW: Face = { nu: -1, nv: 0 };
const FE: Face = { nu: 1, nv: 0 };
const FN: Face = { nu: 0, nv: -1 };
const FS: Face = { nu: 0, nv: 1 };

const WALL = g(0.9);
const TRIM = g(1.0);
const BASE = g(0.8);
const STEP = g(0.98);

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
  kit: Kit;
  colliders: Collider[];
  walkables: THREE.Mesh[];
  lamps: [number, number, number][];
  /** Landing levels actually used (m), for the paving drawn on them. */
  levels: { L1: number; L2: number };
}

export function buildHall(ctx: LandmarkCtx): HallParts {
  const frame = frameMatrix();
  const k = new Kit(frame);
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

  // ---- small helpers in the local frame --------------------------------------------------------------------
  const slab = (key: string, f: Face, uc: number, vc: number, y0: number, y1: number, halfW: number, o0: number, o1: number, tint: THREE.Color) => {
    if (f.nu !== 0) {
      const a = uc + f.nu * o0, b = uc + f.nu * o1;
      k.boxMM(key, Math.min(a, b), y0, vc - halfW, Math.max(a, b), y1, vc + halfW, tint);
    } else {
      const a = vc + f.nv * o0, b = vc + f.nv * o1;
      k.boxMM(key, uc - halfW, y0, Math.min(a, b), uc + halfW, y1, Math.max(a, b), tint);
    }
  };
  const pane = (key: string, f: Face, uc: number, vc: number, ya: number, yb: number, ta: number, tb: number, out: number) => {
    const P = (t: number, y: number) => (f.nu !== 0 ? V(uc + f.nu * out, y, vc + t) : V(uc + t, y, vc + f.nv * out));
    const a = P(ta, ya), b = P(tb, ya), c = P(tb, yb), d = P(ta, yb);
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    k.add(key, n.x * f.nu + n.z * f.nv > 0 ? soup([[a, b, c], [a, c, d]]) : soup([[a, c, b], [a, d, c]]));
  };
  let winSeed = 0;
  const win = (f: Face, uc: number, vc: number, y0: number, w: number, h: number, cols: number, rows: number, sill = true) => {
    const lit = hash01(++winSeed * 7 + 3) < 0.55;
    slab('stone', f, uc, vc, y0 - 0.17, y0 + h + 0.17, w / 2 + 0.17, -0.05, 0.05, TRIM);
    if (sill) slab('stone', f, uc, vc, y0 - 0.3, y0 - 0.15, w / 2 + 0.28, -0.05, 0.16, g(0.96));
    const gap = 0.07;
    const pw = (w - gap * (cols + 1)) / cols, ph = (h - gap * (rows + 1)) / rows;
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const ta = -w / 2 + gap + c * (pw + gap), ya = y0 + gap + r * (ph + gap);
      pane(lit ? 'glass' : 'glassUnlit', f, uc, vc, ya, ya + ph, ta, ta + pw, 0.056);
    }
  };
  /** n evenly spaced window bays along a face between t0 and t1 (t = v for W/E faces, u for N/S faces). */
  const bays = (f: Face, fixed: number, t0: number, t1: number, n: number, fn: (uc: number, vc: number, i: number) => void) => {
    for (let i = 0; i < n; i++) {
      const t = t0 + ((t1 - t0) * (i + 0.5)) / n;
      if (f.nu !== 0) fn(fixed, t, i); else fn(t, fixed, i);
    }
  };
  const balcony = (f: Face, uc: number, vc: number, y: number, halfW: number) => {
    slab('stone', f, uc, vc, y - 0.18, y, halfW + 0.1, 0, 0.62, TRIM);
    slab('stone', f, uc, vc, y - 0.38, y - 0.18, halfW - 0.1, 0, 0.45, g(0.9));
    slab('dark', f, uc, vc, y + 0.98, y + 1.04, halfW, 0.54, 0.6, g(1));
    slab('dark', f, uc, vc, y + 0.06, y + 0.11, halfW, 0.54, 0.6, g(1));
    const n = Math.round((halfW * 2) / 0.16);
    for (let i = 0; i <= n; i++) {
      const t = -halfW + (i * 2 * halfW) / n;
      if (f.nu !== 0) slab('dark', f, uc, vc + t, y, y + 1.0, 0.012, 0.555, 0.585, g(1));
      else slab('dark', f, uc + t, vc, y, y + 1.0, 0.012, 0.555, 0.585, g(1));
    }
    // side returns
    for (const s of [-1, 1]) {
      if (f.nu !== 0) k.boxMM('dark', Math.min(uc, uc + f.nu * 0.6), y + 0.98, vc + s * halfW - 0.02, Math.max(uc, uc + f.nu * 0.6), y + 1.04, vc + s * halfW + 0.02);
      else k.boxMM('dark', uc + s * halfW - 0.02, y + 0.98, Math.min(vc, vc + f.nv * 0.6), uc + s * halfW + 0.02, y + 1.04, Math.max(vc, vc + f.nv * 0.6));
    }
  };
  /** Horizontal band around a block, projecting p beyond its faces. */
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

  // ---- masses -----------------------------------------------------------------------------------------------
  const cbBase = minGround(CB) - 0.5, nwBase = minGround(NW) - 0.5, swBase = minGround(SW) - 0.5, elBase = minGround(EL) - 0.5;
  k.boxMM('stone', CB.u0, cbBase, CB.v0, CB.u1, CB_EAVE, CB.v1, WALL);
  k.boxMM('stone', NW.u0, nwBase, NW.v0, NW.u1, W_EAVE, NW.v1, WALL);
  k.boxMM('stone', SW.u0, swBase, SW.v0, SW.u1, W_EAVE, SW.v1, WALL);
  k.boxMM('stone', EL.u0, elBase, EL.v0, EL.u1, EL_TOP - 0.4, EL.v1, WALL);
  prism(CB, cbBase, CB_EAVE);
  prism(NW, nwBase, W_EAVE);
  prism(SW, swBase, W_EAVE);
  prism(EL, elBase, EL_TOP, true);

  // base course and belt course
  for (const [r, b] of [[CB, cbBase], [NW, nwBase], [SW, swBase], [EL, elBase]] as const) {
    band(r, b, F - 1.55, 0.06, BASE);
    for (const y of [F - 1.15, F - 0.75]) band(r, y, y + 0.03, 0.065, g(0.6));
    band(r, F - 0.15, F + 0.12, 0.09, TRIM);
  }
  // centre block entablature (continues the portico's) and cornice
  band(CB, COL_TOP, COL_TOP + 0.9, 0.04, g(0.95));
  band(CB, COL_TOP + 0.9, 100.8, 0.0, g(0.86));
  band(CB, 100.8, 101.1, 0.2, TRIM);
  band(CB, 101.1, 101.9, 0.55, TRIM);
  band(CB, 101.9, CB_EAVE, 0.62, g(0.94));
  // wings
  for (const r of [NW, SW]) {
    band(r, 95.5, 96.3, 0.03, g(0.86));
    band(r, 96.3, 96.55, 0.2, TRIM);
    band(r, 96.55, 97.1, 0.45, TRIM);
    band(r, 97.1, W_EAVE, 0.5, g(0.94));
  }
  // east range coping
  band(EL, EL_TOP - 0.4, EL_TOP, 0.12, TRIM);

  // ---- roofs (red tile, hipped) ---------------------------------------------------------------------------
  const roofs: THREE.BufferGeometry[] = [
    hipRoof(CB.u0 - 0.62, CB.u1 + 0.62, CB.v0 - 0.62, CB.v1 + 0.62, CB_EAVE, CB_RIDGE),
    hipRoof(NW.u0 - 0.5, NW.u1 + 0.5, NW.v0 - 0.5, NW.v1 + 0.5, W_EAVE, W_RIDGE),
    hipRoof(SW.u0 - 0.5, SW.u1 + 0.5, SW.v0 - 0.5, SW.v1 + 0.5, W_EAVE, W_RIDGE),
  ];
  roofs.forEach((r, i) => { k.add('roof', r); walkable(r, `sproul-roof-${i}`); });
  // ridge and hip caps
  const cap = (a: THREE.Vector3, b: THREE.Vector3) => k.bar('roof', a, b, 0.32, 0.16, g(0.78));
  {
    const hw = (CB.u1 - CB.u0) / 2 + 0.62, um = (CB.u0 + CB.u1) / 2;
    const ra = V(um, CB_RIDGE + 0.04, CB.v0 - 0.62 + hw), rb = V(um, CB_RIDGE + 0.04, CB.v1 + 0.62 - hw);
    cap(ra, rb);
    for (const [cu, cv, r] of [[CB.u0 - 0.62, CB.v0 - 0.62, ra], [CB.u1 + 0.62, CB.v0 - 0.62, ra], [CB.u0 - 0.62, CB.v1 + 0.62, rb], [CB.u1 + 0.62, CB.v1 + 0.62, rb]] as const) cap(V(cu, CB_EAVE + 0.04, cv), r);
    for (const w of [NW, SW]) {
      const hd = (w.v1 - w.v0) / 2 + 0.5, vm = (w.v0 + w.v1) / 2;
      const wa = V(w.u0 - 0.5 + hd, W_RIDGE + 0.04, vm), wb = V(w.u1 + 0.5 - hd, W_RIDGE + 0.04, vm);
      cap(wa, wb);
      for (const [cu, cv, r] of [[w.u0 - 0.5, w.v0 - 0.5, wa], [w.u0 - 0.5, w.v1 + 0.5, wa], [w.u1 + 0.5, w.v0 - 0.5, wb], [w.u1 + 0.5, w.v1 + 0.5, wb]] as const) cap(V(cu, W_EAVE + 0.04, cv), r);
    }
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
    k.add('stone', colGeo, trs(u, F + 0.3, v), g(0.97));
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
    k.boxMM('stone', u0, COL_TOP + 0.9, v0, P.u1, 100.8, v1, g(0.88));
    k.boxMM('stone', u0 - 0.2, 100.8, v0 - 0.2, P.u1, 101.1, v1 + 0.2, TRIM);
    k.boxMM('stone', u0 - 0.55, 101.1, v0 - 0.55, P.u1, 101.9, v1 + 0.55, TRIM);
    k.boxMM('stone', u0 - 0.62, 101.9, v0 - 0.62, P.u1, CB_EAVE, v1 + 0.62, g(0.94));
    box(u0 - 0.6, P.u1, COL_TOP, CB_EAVE, v0 - 0.6, v1 + 0.6, true);
    // pediment: recessed tympanum, raking cornices, small gable roof running back into the main roof
    const half = v1 + 0.62, apex = PED_APEX;
    const tri = (uFront: number, uBack: number, yb: number, ya: number, hw: number) => {
      const a = V(uFront, yb, -hw), b = V(uFront, yb, hw), c = V(uFront, ya, 0);
      const a2 = V(uBack, yb, -hw), b2 = V(uBack, yb, hw), c2 = V(uBack, ya, 0);
      return solid([[a, c, b], [a2, b2, c2], [a, a2, c2], [a, c2, c], [b, c, c2], [b, c2, b2]]);
    };
    k.add('stone', tri(u0 + 0.15, P.u1 + 2.5, CB_EAVE, apex - 0.5, half - 0.9), undefined, g(0.88));
    const slope = Math.atan2(apex - CB_EAVE, half);
    for (const s of [-1, 1]) {
      const a = V(u0 - 0.1, CB_EAVE + 0.2, s * (half + 0.05)), b = V(u0 - 0.1, apex - 0.05, 0);
      const len = a.distanceTo(b);
      k.add('stone', new THREE.BoxGeometry(len, 0.5, 1.4), trs(u0 + 0.6, (a.y + b.y) / 2, (a.z + b.z) / 2, s * slope, 0, 0, 1, 1, 1).multiply(trs(0, 0, 0, 0, Math.PI / 2, 0)), TRIM);
    }
    const ridgeEnd = P.u1 + 3.2;
    const ga = V(u0 - 0.6, apex + 0.05, 0), gb = V(ridgeEnd, apex + 0.05, 0);
    const roof = soup([
      [V(u0 - 0.6, CB_EAVE + 0.3, -half - 0.1), ga, gb], [V(u0 - 0.6, CB_EAVE + 0.3, -half - 0.1), gb, V(ridgeEnd, CB_EAVE + 0.3, -half - 0.1)],
      [V(u0 - 0.6, CB_EAVE + 0.3, half + 0.1), V(ridgeEnd, CB_EAVE + 0.3, half + 0.1), gb], [V(u0 - 0.6, CB_EAVE + 0.3, half + 0.1), gb, ga],
    ]);
    k.add('roof', roof);
    walkable(roof, 'sproul-portico-roof');
    cap(V(P.u1, apex + 0.05, 0), gb);
  }

  // ---- windows, doors, balconies ------------------------------------------------------------------------------
  const ROW1 = F + 0.45, ROW2 = F + 5.0, ROW3 = F + 9.7, BASEW = F - 1.35;
  // centre block, west front (six bays either side of the portico)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const v = s * (9.4 + 2.9 * i);
      win(FW, CB.u0, v, ROW1, 1.25, 3.1, 2, 3);
      win(FW, CB.u0, v, ROW2, 1.25, 2.9, 2, 3);
      win(FW, CB.u0, v, ROW3, 1.25, 1.9, 2, 2);
      if (i > 0) win(FW, CB.u0, v, BASEW, 1.0, 0.75, 2, 1, false);
    }
  }
  // portico bays: bronze doors with transoms, balconied windows, top windows
  for (const v of [-3.4, 0, 3.4]) {
    slab('stone', FW, CB.u0, v, F, F + 4.05, 1.05, -0.05, 0.06, TRIM);
    slab('dark', FW, CB.u0, v, F, F + 3.0, 0.82, -0.05, 0.08, g(0.85));
    slab('dark', FW, CB.u0, v, F + 1.35, F + 1.45, 0.82, -0.05, 0.095, g(1.3));
    for (const t of [-0.55, 0, 0.55]) pane('glass', FW, CB.u0, v, F + 3.15, F + 3.9, t - 0.23, t + 0.23, 0.09);
    if (v === 0) {
      // name plaque over the middle door: "SPROUL HALL / ADMINISTRATION"
      slab('stone', FW, CB.u0, v, F + 4.08, F + 4.52, 1.0, -0.05, 0.08, g(1.05));
      slab('stone', FW, CB.u0, v, F + 4.33, F + 4.43, 0.62, -0.05, 0.09, g(0.5));
      slab('stone', FW, CB.u0, v, F + 4.17, F + 4.22, 0.5, -0.05, 0.09, g(0.55));
    }
    win(FW, CB.u0, v, ROW2, 1.3, 2.9, 2, 3, false);
    balcony(FW, CB.u0, v, ROW2 - 0.05, 0.95);
    win(FW, CB.u0, v, ROW3, 1.3, 1.9, 2, 2);
  }
  // wings: west ends (three bays, balcony in the middle), court faces, long outer faces, east ends
  for (const [w, s] of [[NW, -1], [SW, 1]] as const) {
    const vm = (w.v0 + w.v1) / 2;
    for (const dv of [-4.2, 0, 4.2]) {
      win(FW, w.u0, vm + dv, ROW1, 1.25, 3.1, 2, 3);
      win(FW, w.u0, vm + dv, ROW2, 1.25, 2.9, 2, 3, dv !== 0);
      win(FW, w.u0, vm + dv, BASEW, 1.0, 0.75, 2, 1, false);
    }
    balcony(FW, w.u0, vm, ROW2 - 0.05, 1.0);
    const court = s < 0 ? FS : FN, vCourt = s < 0 ? w.v1 : w.v0, vOut = s < 0 ? w.v0 : w.v1, out = s < 0 ? FN : FS;
    bays(court, vCourt, w.u0, CB.u0, 2, (u, v) => { win(court, u, v, ROW1, 1.2, 3.1, 2, 3); win(court, u, v, ROW2, 1.2, 2.9, 2, 3); });
    bays(out, vOut, w.u0, w.u1, 11, (u, v) => {
      win(out, u, v, ROW1, 1.2, 3.1, 2, 3);
      win(out, u, v, ROW2, 1.2, 2.9, 2, 3);
      win(out, u, v, BASEW, 1.0, 0.75, 2, 1, false);
    });
    bays(FE, w.u1, w.v0, w.v1, 3, (u, v) => { win(FE, u, v, ROW1, 1.2, 3.1, 2, 3); win(FE, u, v, ROW2, 1.2, 2.9, 2, 3); });
  }
  // east range (two storeys) and the centre block's upper east face
  bays(FE, EL.u1, EL.v0, EL.v1, 15, (u, v) => { win(FE, u, v, F - 0.6, 1.15, 2.3, 2, 2); win(FE, u, v, F + 2.3, 1.15, 2.0, 2, 2); });
  bays(FE, CB.u1, CB.v0, CB.v1, 15, (u, v) => { win(FE, u, v, F + 5.9, 1.2, 2.2, 2, 2); win(FE, u, v, ROW3, 1.2, 1.9, 2, 2); });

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
      k.boxMM('stone', u0, bot, v0, ub, top, v1, i % 2 ? STEP : g(0.94));
      k.boxMM('stone', u0 - 0.03, top - 0.05, v0, u0 + 0.05, top + 0.005, v1, g(0.8));
      box(u0, ub, bot, top, v0, v1);
    }
  };
  const landing = (u0: number, u1: number, y: number, v0: number, v1: number) => {
    const bot = bottom(u0, u1, v0, v1);
    k.boxMM('stone', u0, bot, v0, u1, y, v1, g(0.9));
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

  // ---- lamps on the landing beside the top of the steps -----------------------------------------------------
  for (const s of [-1, 1]) lamps.push([-1.7, s * 12.2, L2]);

  return { kit: k, colliders, walkables, lamps, levels: { L1, L2 } };
}
