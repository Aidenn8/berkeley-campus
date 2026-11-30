/**
 * Upper Sproul Plaza around the hall: grey pavers between Sather Gate and the hall, the brick plaza with its
 * concrete grid around Ludwig's Fountain, tiled landings of the Savio Steps, the low wall along the lawns,
 * the Circle of Freedom and the plaza lamps.
 */
import * as THREE from 'three';
import type { LandmarkCtx } from '../types';
import type { Collider } from '../../engine/types';
import { Kit, trs, hash01 } from './kit';
import { FOUNTAIN, STEPS, CB, TH, frameMatrix, toU, toV, wx, wz } from './frame';

const g = (v: number) => new THREE.Color(v, v, v);
const PAVER = new THREE.Color(0x8d8b86);
const PAVER2 = new THREE.Color(0x888681);
const BRICK = new THREE.Color(0xa86a52);
const BRICK2 = new THREE.Color(0x9e624b);
const BAND = new THREE.Color(0x9d988f);
const TILE = new THREE.Color(0xb48772);
const TILE_LINE = new THREE.Color(0xb7b2a8);
const SOIL = new THREE.Color(0x7a5e44);

export interface PlazaParts {
  kit: Kit;
  colliders: Collider[];
  lamps: [number, number, number][];
}

export function buildPlaza(ctx: LandmarkCtx, levels: { L1: number; L2: number }, extraLamps: [number, number, number][] = []): PlazaParts {
  const frame = frameMatrix();
  const k = new Kit(frame);
  const colliders: Collider[] = [];
  const lamps: [number, number, number][] = [];
  const ground = (u: number, v: number) => ctx.heightAt(wx(u, v), wz(u, v));
  const box = (uc: number, vc: number, y0: number, y1: number, hu: number, hv: number, yawLocal = 0, walkableTop = true) =>
    colliders.push({ kind: 'box', center: [wx(uc, vc), (y0 + y1) / 2, wz(uc, vc)], half: [hu, (y1 - y0) / 2, hv], yaw: TH + yawLocal, walkableTop });

  /** Terrain-following grid (cells (i, j) mapped through at()), flat-up normals, one colour per cell. */
  const drape = (cols: number, rows: number, at: (i: number, j: number) => [number, number], off: number, tint: (u: number, v: number, i: number, j: number) => THREE.Color) => {
    const pos: number[] = [], nor: number[] = [], col: number[] = [];
    const cache = new Map<number, number[]>();
    const P3 = (i: number, j: number) => {
      const key = i * 100003 + j;
      let p = cache.get(key);
      if (!p) { const [u, v] = at(i, j); p = [u, ground(u, v) + off, v]; cache.set(key, p); }
      return p;
    };
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const a = P3(i, j), b = P3(i + 1, j), c = P3(i + 1, j + 1), d = P3(i, j + 1);
      const t = tint((a[0] + c[0]) / 2, (a[2] + c[2]) / 2, i, j);
      const up = (c[2] - a[2]) * (b[0] - a[0]) - (c[0] - a[0]) * (b[2] - a[2]) > 0;
      for (const p of up ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) { pos.push(p[0], p[1], p[2]); nor.push(0, 1, 0); col.push(t.r, t.g, t.b); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return geo;
  };
  const rect = (u0: number, u1: number, v0: number, v1: number, cell: number, off: number, tint: (u: number, v: number, i: number, j: number) => THREE.Color) => {
    const cols = Math.max(1, Math.round((u1 - u0) / cell)), rows = Math.max(1, Math.round((v1 - v0) / cell));
    k.add('paving', drape(cols, rows, (i, j) => [u0 + ((u1 - u0) * i) / cols, v0 + ((v1 - v0) * j) / rows], off, tint));
  };
  /** A draped straight band of width w from (ua, va) to (ub, vb). */
  const strip = (ua: number, va: number, ub: number, vb: number, w: number, off: number, tint: THREE.Color) => {
    const len = Math.hypot(ub - ua, vb - va);
    const n = Math.max(1, Math.ceil(len / 1.0));
    const du = (ub - ua) / len, dv = (vb - va) / len, pu = -dv * (w / 2), pv = du * (w / 2);
    k.add('paving', drape(n, 1, (i, j) => {
      const t = (len * i) / n, s = j === 0 ? -1 : 1;
      return [ua + du * t + pu * s, va + dv * t + pv * s];
    }, off, () => tint));
  };

  // ---- Upper Sproul: grey pavers from Sather Gate to the brick plaza ----------------------------------------
  rect(-53, -19.8, -74, -16, 1, 0.06, (_u, _v, i, j) => (hash01(i * 131 + j * 7) < 0.35 ? PAVER2 : PAVER));

  // ---- brick plaza around Ludwig's Fountain: 7.2 m grid of concrete bands with diagonals -----------------
  const fu = toU(FOUNTAIN.x, FOUNTAIN.z), fv = toV(FOUNTAIN.x, FOUNTAIN.z);
  const plazaU0 = -56, plazaU1 = STEPS.f1[0], plazaV0 = -16, plazaV1 = 7.5, mlkEast = -44.2, southV = 12.5;
  const brick = (_u: number, _v: number, i: number, j: number) => (hash01(i * 977 + j * 131) < 0.3 ? BRICK2 : BRICK);
  rect(plazaU0, plazaU1, plazaV0, plazaV1, 1, 0.065, brick);
  rect(mlkEast, plazaU1, plazaV1, southV, 1, 0.065, brick);
  const G = 7.2;
  const inPlaza = (u: number, v: number) => u >= plazaU0 - 1e-6 && u <= plazaU1 + 1e-6 && v >= plazaV0 - 1e-6 && (v <= plazaV1 + 1e-6 || (u >= mlkEast - 1e-6 && v <= southV + 1e-6));
  const gridU: number[] = [], gridV: number[] = [];
  for (let u = fu - 2 * G; u <= plazaU1; u += G) if (u >= plazaU0) gridU.push(u);
  for (let v = fv - G; v <= southV; v += G) if (v >= plazaV0) gridV.push(v);
  const BW = 0.55;
  for (const v of gridV) {
    const u0 = v > plazaV1 ? mlkEast : plazaU0;
    strip(u0, v, plazaU1, v, BW, 0.085, BAND);
  }
  for (const u of gridU) strip(u, plazaV0, u, u >= mlkEast ? southV : plazaV1, BW, 0.086, BAND);
  // diagonals in each whole cell (skipping the fountain's own cells)
  for (let a = fu - 3 * G; a < plazaU1; a += G) for (let b = fv - 2 * G; b < southV; b += G) {
    const cu0 = Math.max(a, plazaU0), cu1 = Math.min(a + G, plazaU1), cv0 = Math.max(b, plazaV0), cv1 = Math.min(b + G, southV);
    if (cu1 - cu0 < 2 || cv1 - cv0 < 2) continue;
    if (!inPlaza(cu0 + 0.1, cv0 + 0.1) || !inPlaza(cu1 - 0.1, cv1 - 0.1) || !inPlaza(cu0 + 0.1, cv1 - 0.1)) continue;
    const near = Math.hypot((cu0 + cu1) / 2 - fu, (cv0 + cv1) / 2 - fv) < G * 0.8;
    if (near) continue;
    strip(cu0, cv0, cu1, cv1, 0.32, 0.084, BAND);
    strip(cu0, cv1, cu1, cv0, 0.32, 0.084, BAND);
  }

  // ---- Ludwig's Fountain --------------------------------------------------------------------------------------
  {
    const gy = ground(fu, fv);
    const sectors = 48;
    // concrete apron ring around the basin
    k.add('paving', drape(sectors, 2, (i, j) => {
      const r = FOUNTAIN.r + 0.05 + (1.55 * j) / 2, a = (i / sectors) * Math.PI * 2;
      return [fu + Math.cos(a) * r, fv + Math.sin(a) * r];
    }, 0.095, () => BAND));
    const rim = new THREE.LatheGeometry(
      [[3.0, -0.3], [3.0, FOUNTAIN.rim - 0.05], [3.06, FOUNTAIN.rim], [FOUNTAIN.r - 0.06, FOUNTAIN.rim], [FOUNTAIN.r, FOUNTAIN.rim - 0.05], [FOUNTAIN.r, -0.3]]
        .map(([r, y]) => new THREE.Vector2(r, y)), sectors,
    );
    k.add('stone', rim, trs(fu, gy, fv), g(0.86));
    k.add('stone', new THREE.CylinderGeometry(3.01, 3.01, 0.1, sectors), trs(fu, gy + 0.02, fv), g(0.42));
    k.add('water', new THREE.CircleGeometry(3.01, sectors), trs(fu, gy + FOUNTAIN.rim - 0.2, fv, -Math.PI / 2, 0, 0));
    // low bubbling jets: a mound in the middle and a ring of eight small ones
    const wl = gy + FOUNTAIN.rim - 0.2;
    k.add('water', new THREE.ConeGeometry(0.22, 0.75, 10, 1, true), trs(fu, wl + 0.37, fv), g(1.6));
    k.add('water', new THREE.SphereGeometry(0.42, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), trs(fu, wl, fv, 0, 0, 0, 1, 0.45, 1), g(1.5));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, r = 2.25;
      k.add('water', new THREE.SphereGeometry(0.2, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), trs(fu + Math.cos(a) * r, wl, fv + Math.sin(a) * r, 0, 0, 0, 1, 1.3, 1), g(1.5));
    }
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.5) / 16) * Math.PI * 2, r = (3.0 + FOUNTAIN.r) / 2;
      box(fu + Math.cos(a) * r, fv + Math.sin(a) * r, gy - 0.3, gy + FOUNTAIN.rim, 0.7, (FOUNTAIN.r - 3.0) / 2, -a + Math.PI / 2);
    }
  }

  // ---- Circle of Freedom (Free Speech Monument, OSM w24026033) ----------------------------------------------
  {
    const cu = toU(-127.4, 289.2), cv = toV(-127.4, 289.2);
    k.add('paving', drape(24, 1, (i, j) => {
      const r = 0.38 + 0.28 * j, a = (i / 24) * Math.PI * 2;
      return [cu + Math.cos(a) * r, cv + Math.sin(a) * r];
    }, 0.1, () => g(0.62)));
    k.add('paving', drape(24, 1, (i, j) => {
      const r = 0.38 * j, a = (i / 24) * Math.PI * 2;
      return [cu + Math.cos(a) * r, cv + Math.sin(a) * r];
    }, 0.095, () => SOIL));
  }

  // ---- tiled landings of the Savio Steps ----------------------------------------------------------------------
  const tiles = (u0: number, u1: number, v0: number, v1: number, y: number) => {
    k.boxMM('paving', u0 + 0.05, y, v0 + 0.05, u1 - 0.05, y + 0.012, v1 - 0.05, TILE);
    for (let u = u0 + 1.5; u < u1 - 0.5; u += 1.5) k.boxMM('paving', u - 0.05, y + 0.012, v0 + 0.3, u + 0.05, y + 0.02, v1 - 0.3, TILE_LINE);
    for (let v = v0 + 1.5; v < v1 - 0.5; v += 1.5) k.boxMM('paving', u0 + 0.3, y + 0.012, v - 0.05, u1 - 0.3, y + 0.02, v + 0.05, TILE_LINE);
    k.boxMM('paving', u0 + 0.25, y + 0.012, v0 + 0.25, u1 - 0.25, y + 0.016, v0 + 0.4, TILE_LINE);
    k.boxMM('paving', u0 + 0.25, y + 0.012, v1 - 0.4, u1 - 0.25, y + 0.016, v1 - 0.25, TILE_LINE);
  };
  tiles(STEPS.f1[1], STEPS.f2[0], STEPS.vMin, STEPS.vMax, levels.L1);
  tiles(STEPS.f2[1], STEPS.main[0], STEPS.vMin, STEPS.vMax, levels.L2);

  // ---- planters with agaves at the top of the main flight, hedges, low lawn walls --------------------------
  const agave = new THREE.ConeGeometry(0.06, 1, 4);
  for (const s of [-1, 1]) {
    const pu = STEPS.main[1] - 0.4, pv = s * (STEPS.mainV + 2.3), y = levels.L2;
    k.boxMM('stone', pu - 1.1, y - 0.1, pv - 1.1, pu + 1.1, y + 0.85, pv + 1.1, g(0.83));
    k.boxMM('plant', pu - 1.0, y + 0.85, pv - 1.0, pu + 1.0, y + 0.9, pv + 1.0, g(0.55));
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, tilt = 0.5 + (i % 3) * 0.12, len = 0.9 + hash01(i + s * 31) * 0.5;
      k.add('plant', agave, trs(pu + Math.cos(a) * 0.25 + (i % 2) * 0.3 * Math.cos(a), y + 0.9 + len * 0.45, pv + Math.sin(a) * 0.25, Math.sin(a) * tilt, 0, -Math.cos(a) * tilt, 1, len, 1), g(0.9));
    }
    box(pu, pv, y - 0.1, y + 0.85, 1.1, 1.1);
    // hedges along the centre block's west front beyond the landings
    const hv0 = s > 0 ? STEPS.vMax + 0.6 : CB.v0 + 0.6, hv1 = s > 0 ? CB.v1 - 0.6 : STEPS.vMin - 0.6;
    const hu0 = CB.u0 - 1.4, hy = ground(hu0, (hv0 + hv1) / 2);
    k.boxMM('plant', hu0, hy - 0.2, hv0, CB.u0 - 0.1, hy + 0.95, hv1, g(0.62));
  }
  // low concrete wall along the lawns east of the walkway (gap for the path to the hall's north side)
  for (const [va, vb] of [[-67, -53.2], [-47.8, -17.8]] as const) {
    const n = Math.ceil((vb - va) / 4);
    for (let i = 0; i < n; i++) {
      const v0 = va + ((vb - va) * i) / n, v1 = va + ((vb - va) * (i + 1)) / n;
      const u0 = -19.85, u1 = -19.4;
      const y = Math.min(ground(u0 - 0.3, v0), ground(u0 - 0.3, v1), ground(u0 - 0.3, (v0 + v1) / 2));
      k.boxMM('stone', u0, y - 0.3, v0, u1, y + 0.5, v1, g(0.8));
      k.boxMM('stone', u0 - 0.04, y + 0.5, v0, u1 + 0.04, y + 0.56, v1, g(0.9));
      box((u0 + u1) / 2, (v0 + v1) / 2, y - 0.3, y + 0.56, (u1 - u0) / 2 + 0.04, (v1 - v0) / 2);
    }
  }

  // ---- plaza lamps (black posts with a glass globe) ------------------------------------------------------------
  const lampAt = (u: number, v: number, y = ground(u, v)) => {
    k.cyl('dark', u, v, y - 0.1, y + 0.55, 0.17, 0.13, 10);
    k.cyl('dark', u, v, y + 0.55, y + 3.85, 0.075, 0.06, 8);
    k.cyl('dark', u, v, y + 3.8, y + 3.98, 0.11, 0.13, 8);
    k.cyl('dark', u, v, y + 4.32, y + 4.42, 0.2, 0.08, 8);
    k.cyl('dark', u, v, y + 4.42, y + 4.62, 0.025, 0.0, 6);
    colliders.push({ kind: 'cylinder', center: [wx(u, v), wz(u, v)], radius: 0.18, yMin: y - 0.1, yMax: y + 4.4 });
    lamps.push([u, v, y + 4.15]);
  };
  for (const [u, v] of [[-23.0, -56], [-23.0, -33], [-49.5, -62], [-49.5, -38], [-29.5, 4.0], [-53.5, -12.5]]) lampAt(u, v);
  for (const [u, v, y] of extraLamps) lampAt(u, v, y);

  return { kit: k, colliders, lamps };
}

