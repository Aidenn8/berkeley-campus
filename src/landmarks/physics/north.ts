/** Physics North, the western block of 1950, and the link to Physics South: see index.ts for sources. Heights are over 98.25 m. */
import * as THREE from 'three';
import type { LandmarkCtx } from '../types';
import { ashlar, gaps } from '../halls/classic';
import { bar } from '../halls/ionic';
import { DIR, HallKit, PAL, Solids, hash, lampPost, type HallOpening, type V3, type WallRef } from '../halls/kit';
import { BASE, FN } from './common';
import { walkway } from './south';

const W = 0xc8c1b1, WL = 0xd3ccbd, WD = 0xb4ad9d, LINE = 0x968f80, ALU = 0xb4b6b4, GUTTER = 0x9ca698, WHITE = 0xd9d8d2;
const U0 = -11.5, U1 = 11.9, HV = 29.1, UC = 4; // outer walls, wall on the light court
const EAVE = 18.8, OUT = 0.8, REC = 0.32, BAY = 3.8;
const RU = -6, RV = 22, RIDGE = 22.05, SN = (RIDGE - EAVE) / (HV + OUT - RV), SE = 0.433;
const LV0 = 7, LV1 = 24.8, LU = 27.7; // the link
const PLAT = 1.1, PU = U0 - 2.65, PV = 6.5, RISE = 0.18, TREAD = 0.38; // brick platform, its edge and half width, steps
const CYP = 7.7;

const shifted = (w: WallRef, out: number): WallRef => ({ p0: [w.p0[0] - w.dir[1] * out, w.p0[1] + w.dir[0] * out], dir: w.dir });
const look = { color: W, frameColor: 0xc9c8c1, litFraction: 0.45, blinds: 0.35, blindColor: 0xd8d7cd };

/** Pierced concrete screen: rows of round-cornered holes. */
function screen(k: HallKit, w: WallRef, s: number, half: number, y0: number, y1: number, out: number): void {
  k.panel('stone', w, s - half, s + half, y0, y1, out, 0x979285);
  if (k.detail === 2) return;
  const p = (2 * half) / 4, q = (y1 - y0) / 4;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const c = s - half + (i + 0.5) * p, y = y0 + (j + 0.5) * q;
    if (k.detail === 0) k.panel('stone', w, c - p * 0.4, c + p * 0.4, y - q * 0.4, y + q * 0.4, out + 0.012, 0xa7a294);
    k.panel('glass', w, c - p * 0.26, c + p * 0.26, y - q * 0.26, y + q * 0.26, out + 0.022, 0x9aa0a0);
  }
}

/** A front: smooth block base under a heavy band, two rows of large windows sunk between flat piers, deep copper gutter. */
function front(k: HallKit, w: WallRef, L: number, n: number, base: HallOpening[], o: { e0?: number; e1?: number; gutter?: boolean; foot?: number } = {}): void {
  const m = L / 2, foot = o.foot ?? -1, up = shifted(w, -REC), ops: HallOpening[] = [], e0 = o.e0 ?? 1, e1 = o.e1 ?? 1;
  for (let i = 0; i < n; i++) { const s = m + (i - (n - 1) / 2) * BAY; for (const [y0, y1] of [[9.75, 12.85], [14.4, 17.45]]) ops.push({ s0: s - 0.97, s1: s + 0.97, y0, y1, panes: [2, 3] }); }
  k.wall(w, L, foot, 8.4, base, { ...look, depth: 0.5, groundShade: 0.93 });
  k.wall(up, L, 8.3, EAVE - 0.4, ops, { ...look, depth: 0.22, groundShade: 1 });
  for (let i = 0; i <= n; i++) {
    const a = i ? m + (i - n / 2) * BAY - 0.72 : 0, b = i < n ? m + (i - n / 2) * BAY + 0.72 : L;
    k.wbox('stone', up, a, b, 9, 17.75, 0, REC, WL, 'kbt');
    if (k.detail < 2) { const x0 = i ? a - 0.1 : a, x1 = i < n ? b + 0.1 : b; k.wbox('stone', up, x0, x1, 9, 9.3, 0, REC + 0.1, W, 'kb'); k.wbox('stone', up, i ? a - 0.05 : a, i < n ? b + 0.05 : b, 9.3, 9.5, 0, REC + 0.05, W, 'kb'); }
  }
  for (const [y0, y1, out, c] of [[8.15, 8.35, 0.1, W], [8.35, 8.62, 0.22, WD], [8.62, 9.02, 0.36, WL]] as const) k.wbox('stone', w, -e0 * out, L + e1 * out, y0, y1, -REC, out, c, 'k');
  ashlar(k, w, 0, L, 3.15, 8.15, 0.83, 2.3, base, LINE);
  k.wbox('stone', up, 0, L, 17.75, 18.2, 0, REC + 0.02, W, 'kt'); k.wbox('stone', w, -e0 * 0.12, L + e1 * 0.12, 18.2, 18.35, 0, 0.12, WL, 'k');
  if (o.gutter === false) { k.wbox('stone', w, 0, L, 18.35, EAVE, -0.3, 0.1, WL); return; }
  k.wbox('stone', w, -e0 * 0.4, L + e1 * 0.4, 18.35, 18.5, 0, 0.4, W, 'k'); k.wbox('copper', w, -e0 * OUT, L + e1 * OUT, 18.5, EAVE, 0, OUT, GUTTER, 'k');
}

/** Copper hood over a roof vent, its open end down the slope. */
function eyebrow(k: HallKit, u: number, y: number, v: number, du: number, dv: number): void {
  const g = new THREE.CylinderGeometry(0.62, 0.62, 1.7, k.detail ? 6 : 12, 1, false, -Math.PI / 2, Math.PI), X = new THREE.Vector3(du, 0, dv), side = new THREE.Vector3(-dv, 0, du);
  k.geom('copper', g, new THREE.Matrix4().makeBasis(side, X, new THREE.Vector3(0, 1, 0)).setPosition(u, y, v), 0x93a597); g.dispose();
}

function roofs(k: HallKit): void {
  const Wx = U0 - OUT + 0.15, Nv = HV + OUT - 0.15, E = U1 + 0.5, Y = EAVE + 0.04, R = RIDGE, T = PAL.tile, dk = 16.3;
  k.slope([[Wx, Y, -Nv], [Wx, Y, Nv], [RU, R, RV], [RU, R, -RV]], T);
  for (const e of [-1, 1]) k.slope([[Wx, Y, e * Nv], [E, Y, e * Nv], [E, R, e * RV], [RU, R, e * RV]], T);
  // inner slopes
  const a = 6 * SE;
  k.slope([[RU, R, -RV], [RU, R, dk], [0, R - a, dk - 6], [0, R - a, -RV + 6]], T);
  k.slope([[RU, R, -RV], [E, R, -RV], [E, R - 7.5 * SE, -14.5], [0.9, R - 7.5 * SE, -14.5], [0, R - a, -RV + 6]], T);
  k.slope([[RU, R, dk], [7.6, R, dk], [7.6, R - 3 * SE, dk - 3], [RU + 3, R - 3 * SE, dk - 3]], T);
  for (const p of [[[Wx, Y, -Nv], [RU, R, -RV]], [[Wx, Y, Nv], [RU, R, RV]], [[RU, R, -RV], [RU, R, dk]], [[RU, R, -RV], [E, R, -RV]], [[RU, R, RV], [E, R, RV]], [[RU, R, dk], [7.6, R, dk]], [[7.6, R, dk], [7.6, R, RV]], [[E, R, RV], [E, Y, Nv]], [[E, R, -RV], [E, Y, -Nv]]] as [V3, V3][]) k.cap(p[0], p[1], T);
  // sunk deck of the south wing with its vents, seen from the Campanile
  const d0 = RU + 0.2, d1 = 7.4, D = 21.2;
  k.upPoly('roof', [[d0, D, dk], [d1, D, dk], [d1, D, RV], [d0, D, RV]], 0xb5bcc2);
  k.box('stone', d0 - 0.1, d1 + 0.1, D, R - 0.06, RV - 0.12, RV, 0x8d7c70, 'bt'); k.box('stone', d0 - 0.1, d1 + 0.1, D, R - 0.06, dk, dk + 0.12, 0x8d7c70, 'bt'); k.box('stone', d1, d1 + 0.12, D, R - 0.06, dk, RV, 0x8d7c70, 'bt'); k.box('stone', d0 - 0.1, d0, D, R - 0.06, dk, RV, 0x8d7c70, 'bt');
  const hood = (u: number, v: number, r: number, y: number): void => { k.box('metal', u - r * 0.8, u + r * 0.8, D, y - 0.1, v - r * 0.8, v + r * 0.8, 0x777a78); const c: V3[] = [[u - r, y, v - r], [u + r, y, v - r], [u + r, y, v + r], [u - r, y, v + r]]; for (let i = 0; i < 4; i++) k.upPoly('metal', [c[i], c[(i + 1) % 4], [u, y + r * 0.45, v]], i % 2 ? 0xd2d3cd : 0xc3c5c0); };
  hood(-2.6, 19.2, 1.5, 21.9);
  if (k.detail < 2) {
    hood(2.4, 18.9, 0.8, 21.7);
    bar(k, [0.2, 21.4, 20.2], [0.2, 22.3, 20.0], 0.25, 0x9fb0b8, 'metal', 8); bar(k, [0.2, 22.2, 20.1], [4.1, 22.2, 18.0], 0.22, 0x9fb0b8, 'metal', 8); bar(k, [4.1, 21.3, 18.0], [4.1, 24.1, 18.0], 0.24, 0x9aa5ab, 'metal', 8);
    for (const [u, v, du, dv] of [[-5.2, 26.1, 0, 1], [4.6, 26.1, 0, 1], [0.6, -26.3, 0, -1], [8.4, -26.3, 0, -1], [-2.9, -9.5, 1, 0], [-2.9, 1.8, 1, 0], [8.4, -18.3, 0, 1]]) eyebrow(k, u, (Math.abs(dv) ? R - Math.abs(Math.abs(v) - RV) * (Math.abs(v) > RV ? SN : SE) : R - (u - RU) * SE) - 0.12, v, du, dv);
  }
  // end walls of the wings, walls and flats round the light court
  k.poly('stone', [[U1, EAVE - 0.1, HV], [U1, EAVE - 0.1, LV1], [U1, 21.1, LV1], [U1, R - 0.1, RV]], W);
  k.poly('stone', [[U1, EAVE - 0.4, -14.6], [U1, EAVE - 0.4, -HV], [U1, R - 0.1, -RV]], W);
  k.upPoly('tile', [[7.5, R - 0.02, dk], [E, 21.05, dk], [E, 21.05, RV - 2.2], [7.5, R - 0.02, RV]], T); k.upPoly('tile', [[7.5, R - 0.02, RV], [E, 21.05, RV - 2.2], [E, R, RV]], T);
  k.upPoly('roof', [[-0.3, 17.8, -14.5], [UC, 17.8, -14.5], [UC, 17.8, 13.4], [-0.3, 17.8, 13.4]], 0xd4d6d6);
  k.quad('stone', [0, 17.8, dk - 3], [0, 17.8, -15.8], [0, R - a + 0.02, -15.8], [0, R - a + 0.02, dk - 3], WHITE);
  k.upPoly('roof', [[UC, 17.8, LV0], [LU + 0.4, 17.8, LV0], [LU + 0.4, 17.8, 13.5], [UC, 17.8, 13.5]], 0xd4d6d6);
  k.upPoly('roof', [[0, 21.0, 13.4], [LU + 1.2, 21.0, 13.4], [LU + 1.2, 21.0, 19], [0, 21.0, 19]], 0xa2a6a6);
  k.panel('stone', { p0: [LU + 1.2, 13.4], dir: DIR.N }, 0, LU + 1.2, 17.8, 21.0, 0, WHITE);
  // the link's southern tiles
  const Lv = LV1 + OUT, lr = 19, ly = 21.5;
  k.slope([[U1 - 0.2, Y, Lv], [LU + 0.2, Y, Lv], [LU + 4.4, ly, lr], [U1 - 0.2, ly, lr]], T); k.cap([U1, ly, lr], [LU + 4.2, ly, lr], T);
}

/** Low laboratory in the light court, its parapet pierced by slots. */
function court(k: HallKit): void {
  const v0 = -14.5, v1 = LV0, x = 12.2, win = (s: number): HallOpening => ({ s0: s - 0.9, s1: s + 0.9, y0: 9.6, y1: 12, panes: [2, 2] });
  k.wall({ p0: [x, v1], dir: DIR.E }, v1 - v0, -1, 14.3, [2.6, 6.2, 9.8, 13.4, 17].flatMap((s) => [win(s), { ...win(s), y0: 5.2, y1: 7.4 }]), { ...look, depth: 0.2 });
  k.panel('stone', { p0: [x - 0.3, v0], dir: DIR.W }, 0, v1 - v0, 13.3, 14.3, 0, WHITE); k.upPoly('stone', [[x - 0.3, 14.3, v0], [x, 14.3, v0], [x, 14.3, v1], [x - 0.3, 14.3, v1]], WHITE);
  if (k.detail === 0) for (let i = 0; i < 5; i++) for (const w of [{ p0: [x, v1], dir: DIR.E } as WallRef]) gaps(k, w, 1.4 + i * 4.1, 3.2 + i * 4.1, 0.36, 0.45, 13.5, 14.0, 0.01, 0x5d5a54);
  k.upPoly('roof', [[UC, 13.3, v0], [x, 13.3, v0], [x, 13.3, v1], [UC, 13.3, v1]], 0xc9a192);
  const inner: WallRef = { p0: [UC, v1], dir: DIR.E }, up = (s: number): HallOpening => ({ s0: s - 0.95, s1: s + 0.95, y0: 14.4, y1: 17, panes: [2, 3] });
  k.wall(inner, v1 - v0, 13, 18.9, [2.4, 6.2, 10, 13.8, 17.6].map(up), { ...look, depth: 0.2 }); k.box('stone', UC - 0.25, UC, 17.8, 18.9, v0, v1, WHITE, 'b');
  front(k, { p0: [UC, v0], dir: DIR.S }, U1 - UC, 2, [], { e0: 0, e1: 1, foot: 8.2 });
  // the link over the alley
  const north: WallRef = { p0: [LU + 1, LV0], dir: DIR.N }, L = LU + 1 - x, ops: HallOpening[] = [];
  for (const s of [2.3, 6.1, 9.9, 13.7]) for (const [y0, y1] of [[5.4, 7.6], [9.75, 12.4], [14.2, 16.9]]) ops.push({ s0: s - 0.95, s1: s + 0.95, y0, y1, panes: [2, 3] });
  k.wall(north, L, -1, 18.9, ops, { ...look, depth: 0.2 }); k.box('stone', UC, LU + 1, 17.8, 18.9, LV0, LV0 + 0.25, WHITE, 'b');
}

/** West door: three tall openings of glass and pierced concrete over a brick platform. */
function entrance(k: HallKit, ctx: LandmarkCtx): void {
  const w: WallRef = { p0: [U0, 0], dir: DIR.W }, D = -0.46, g = ctx.heightAt(FN.x(PU - 2.5, 0), FN.z(PU - 2.5, 0)) - BASE, n = Math.max(2, Math.ceil((PLAT - g) / RISE) - 1);
  for (const s of [-BAY, 0, BAY]) {
    k.alwaysLit = true; k.panel('glass', w, s - 1.25, s + 1.25, PLAT, 6.8, D, 0xffffff); k.alwaysLit = false;
    screen(k, w, s, 0.86, 4.86, 6.8, D + 0.05);
    if (k.detail === 2) continue;
    for (const x of [-1.21, -0.86, 0.86, 1.21]) k.panel('metal', w, s + x - 0.045, s + x + 0.045, PLAT, 6.8, D + 0.04, ALU);
    for (const y of [3.42, 4.86]) k.panel('metal', w, s - 1.25, s + 1.25, y - 0.05, y + 0.05, D + 0.05, ALU);
    for (const x of [-0.04, 0.04, -0.8, 0.8]) k.panel('metal', w, s + x - 0.05, s + x + 0.05, PLAT, 3.4, D + 0.05, ALU);
    k.panel('metal', w, s - 0.86, s + 0.86, PLAT, PLAT + 0.22, D + 0.05, ALU); k.panel('metal', w, s - 0.8, s + 0.8, 1.95, 2.05, D + 0.05, ALU);
    if (k.detail === 0) k.box('metal', U0 + 0.3, U0 + 0.36, 1.6, 2.2, s - 0.12, s + 0.12, 0x8a8c8a);
  }
  for (const s of [-5, -3, 3, 5]) screen(k, w, s * BAY, 0.98, 4.82, 6.8, -0.3);
  // brick platform and steps between the planters
  const B = [0x9c4a3a, 0x8d4234];
  k.box('paving', PU, U0 + 0.5, g - 1, PLAT, -PV, PV, B[0], 'b');
  for (let i = 0; i < n; i++) { const y = PLAT - (i + 1) * RISE, u = PU - i * TREAD, v = PV + (i + 1) * 0.5; k.box('stone', u - TREAD, PU + 0.2, y - 0.6, y, -v, v, B[i % 2], 'b'); if (k.detail === 0) k.box('stone', u - TREAD - 0.015, u - TREAD + 0.06, y - 0.05, y + 0.004, -v, v, 0xb06a57, 'b'); }
  for (const e of [-1, 1]) {
    const a = e * PV, b = e * (HV - 1.2), lo = Math.min(a, b), hi = Math.max(a, b), top = g + 1.12, u0 = U0 - 2.62;
    k.box('stone', u0, U0, g - 1, top, lo, hi, 0xb9b2a4, 'b'); k.upPoly('plant', [[u0 + 0.22, top + 0.01, lo + 0.22], [U0, top + 0.01, lo + 0.22], [U0, top + 0.01, hi - 0.22], [u0 + 0.22, top + 0.01, hi - 0.22]], 0x4b432f);
    const m = 11;
    for (let i = 0; i < m; i++) {
      const v = a + e * 2.6 + ((b - a - e * 2.6) * (i + 0.5)) / m, r = 0.85 + 0.35 * hash(i, e), y = top + r * 0.3, u = u0 + 1.0 + 0.5 * hash(i, 5), c = e < 0 ? [0x575a30, 0x4f552f, 0x62613a] : [0x3c5229, 0x476031, 0x334a26];
      k.bush(u, v, y, r, c[i % 3], e < 0 ? 0.72 : 0.95);
      if (k.detail === 0) for (let j = 0; j < 44; j++) { const t = j * 2.4, h = 1 - (j + 0.5) / 28, q = Math.sqrt(Math.max(0, 1 - h * h)); k.sprig([u + Math.cos(t) * r * q, y + h * r * (e < 0 ? 0.72 : 0.95), v + Math.sin(t) * r * q], [Math.cos(t) * q, 0.5 + h * 0.5, Math.sin(t) * q], 0.3, e < 0 ? [0x6f7040, 0x7b7a4a][j % 2] : [0x55743a, 0x64853f][j % 2], j + i * 50); }
    }
    if (k.detail === 0) for (let i = 0; i < 26; i++) { const v = a + e * (0.3 + 2.4 * hash(i, 1, e)), u = u0 + 0.4 + 1.2 * hash(i, 2, e), t = hash(i, 3) * 6.28, l = 0.55 + 0.35 * hash(i, 4); k.poly('plant', [[u - 0.04, top, v], [u + 0.04, top, v], [u + Math.cos(t) * 0.3, top + l, v + Math.sin(t) * 0.3]], [0x8d9c45, 0xa3a857, 0x74893a][i % 3]); k.poly('plant', [[u + 0.04, top, v], [u - 0.04, top, v], [u + Math.cos(t) * 0.3, top + l, v + Math.sin(t) * 0.3]], 0x7f8f40); }
    // columnar evergreen beside the doors: a slim one to the north, a broad one to the south
    const cv = e * CYP, R = e < 0 ? 0.62 : 1.15, H = e < 0 ? 5.6 : 5.2, cu = U0 - 1.35, seg = [10, 7, 5][k.detail], prof: [number, number][] = e < 0 ? [[R * 0.7, 0], [R, H * 0.2], [R, H * 0.65], [R * 0.6, H * 0.92], [0.05, H]] : [[R * 0.75, 0], [R, H * 0.3], [R * 1.05, H * 0.6], [R * 0.75, H * 0.85], [0.1, H]];
    k.lathe('plant', cu, top - 0.1, cv, prof, 0x2c4423, seg);
    if (k.detail < 2) { const N = k.detail ? 60 : 420; for (let i = 0; i < N; i++) { const f = (i + 0.5) / N, t = i * 2.4, y = f * H, j = prof.findIndex((p) => p[1] > y), [r0, y0] = prof[Math.max(0, j - 1)], [r1, y1] = prof[Math.max(1, j)], r = r0 + ((r1 - r0) * (y - y0)) / (y1 - y0); k.sprig([cu + Math.cos(t) * r, top + y, cv + Math.sin(t) * r], [Math.cos(t) * 0.6, 1, Math.sin(t) * 0.6], k.detail ? 0.7 : 0.36, [0x3c5a2d, 0x2f4b26, 0x486735][i % 3], i); } }
    const lu = U0 - 5.1, lv = e * 9.4; lampPost(k, ctx, lu, lv, ctx.heightAt(FN.x(lu, lv), FN.z(lu, lv)) - BASE, true, 4.6);
  }
  // brick panels between concrete bands in front of the steps
  const ground = (u: number, v: number): number => ctx.heightAt(FN.x(u, v), FN.z(u, v)) - BASE, cell = 0.52, p = 5;
  const x0 = U0 - 3.4, x1 = x0 - cell * 20;
  if (k.detail === 2) k.drape(ground, x1, x0, -cell * 21, cell * 38, 0.08, 0xab7464, 3, 'paving');
  else k.drape(ground, x1, x0, -cell * 21, cell * 38, 0.03, (u, v) => (((Math.floor((u - x1) / cell) % p) + p) % p === 0 || ((Math.floor((v + cell * 21) / cell) % p) + p) % p === 0 ? 0xbdb3a1 : 0xa65543), cell, 'paving');
}

export function north(k: HallKit, ctx: LandmarkCtx): void {
  const s = (i: number): number => HV + i * BAY, base: HallOpening[] = [-1, 0, 1].map((i) => ({ s0: s(i) - 1.25, s1: s(i) + 1.25, y0: PLAT, y1: 6.8, fill: 'none' }));
  for (const i of [-5, -3, 3, 5]) base.push({ s0: s(i) - 1, s1: s(i) + 1, y0: 4.8, y1: 6.82, fill: 'none', depth: 0.32 });
  front(k, { p0: [U0, -HV], dir: DIR.W }, 2 * HV, 15, base);
  front(k, { p0: [U0, HV], dir: DIR.S }, U1 - U0, 6, [{ s0: 13.2, s1: 14.4, y0: 0.6, y1: 2.8, fill: 'door', doorColor: 0x6b6a62 }]);
  front(k, { p0: [U1, -HV], dir: DIR.N }, U1 - U0, 6, []);
  front(k, { p0: [U1, -14.5], dir: DIR.E }, HV - 14.5, 3, []);
  front(k, { p0: [U1, HV], dir: DIR.E }, HV - LV1, 1, [], { e0: 1, e1: 0 });
  front(k, { p0: [U1, LV1], dir: DIR.S }, LU - U1, 4, [], { e0: 0, e1: 0 });
  court(k); roofs(k); entrance(k, ctx);
  walkway(k, 3, 7, HV, 40.6, 17.6, 13.8, false);
}

export function solidNorth(ctx: LandmarkCtx): void {
  const s = new Solids(ctx, new HallKit(FN)), g = ctx.heightAt(FN.x(PU - 2.5, 0), FN.z(PU - 2.5, 0)) - BASE, n = Math.max(2, Math.ceil((PLAT - g) / RISE) - 1), top = g + 1.12;
  s.box(U0, 0, -HV, HV, -2, EAVE); s.box(0, UC, -15.5, 13.4, -2, 17.8); s.box(0, U1, 13.4, HV, -2, EAVE); s.box(0, U1, -HV, -14.5, -2, EAVE);
  s.box(U0 - OUT, U0, -HV - OUT, HV + OUT, 18.35, EAVE); for (const e of [-1, 1]) s.box(U0, U1, Math.min(e * HV, e * (HV + OUT)), Math.max(e * HV, e * (HV + OUT)), 18.35, EAVE);
  s.box(UC, 12.2, -14.5, LV0, -2, 13.3); s.box(11.9, 12.2, -14.5, LV0, 13.3, 14.3); s.box(UC - 0.25, UC, -14.5, LV0, 17.8, 18.9);
  s.box(UC, LU + 1, LV0, 13.4, -2, 17.8); s.box(U1, LU + 1, 13.4, 19, -2, 21.0); s.box(U1, LU + 1, 19, LV1, -2, EAVE);
  s.box(3, 7, HV, 40.6, 13.4, 17.6);
  s.box(PU, U0, -PV, PV, -1, PLAT);
  for (let i = 0; i < n; i++) { const y = PLAT - (i + 1) * RISE; s.box(PU - (i + 1) * TREAD, PU, -PV - (i + 1) * 0.5, PV + (i + 1) * 0.5, y - 0.6, y); }
  for (const e of [-1, 1]) { const a = e * PV, b = e * (HV - 1.2); s.box(U0 - 2.62, U0, Math.min(a, b), Math.max(a, b), -1, top); s.post(U0 - 1.35, e * CYP, e < 0 ? 0.6 : 1.1, top, top + 5); }
  const wk = new HallKit(FN, 1), x = U0 - OUT, v = HV + OUT, E = U1 + 0.5, dk = 16.3;
  wk.upPoly('tile', [[x, EAVE, -v], [x, EAVE, v], [RU, RIDGE, RV], [RU, RIDGE, -RV]], 0xffffff);
  for (const e of [-1, 1]) wk.upPoly('tile', [[x, EAVE, e * v], [E, EAVE, e * v], [E, RIDGE, e * RV], [RU, RIDGE, e * RV]], 0xffffff);
  wk.upPoly('tile', [[RU, RIDGE, -RV], [RU, RIDGE, dk], [0, RIDGE - 6 * SE, dk - 6], [0, RIDGE - 6 * SE, -RV + 6]], 0xffffff);
  wk.upPoly('tile', [[RU, RIDGE, -RV], [E, RIDGE, -RV], [E, RIDGE - 7.5 * SE, -14.5], [0, RIDGE - 7.5 * SE, -14.5]], 0xffffff);
  wk.upPoly('tile', [[RU, 21.2, dk], [7.4, 21.2, dk], [7.4, 21.2, RV], [RU, 21.2, RV]], 0xffffff);
  wk.upPoly('tile', [[7.4, RIDGE, dk], [E, 21.05, dk], [E, RIDGE, RV], [7.4, RIDGE, RV]], 0xffffff);
  wk.upPoly('tile', [[U1, EAVE, LV1 + OUT], [LU, EAVE, LV1 + OUT], [LU, 21.5, 19], [U1, 21.5, 19]], 0xffffff);
  s.walk(wk, 'physics-north-walkable');
}
