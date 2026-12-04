/**
 * California Hall (opened August 1905, John Galen Howard): two storeys of granite over a low base, eleven bays long, a
 * modillioned cornice, and a red tile hip roof carrying a long copper and glass lantern with a crest of finials.
 *
 * Evidence
 * - Wikipedia "California Hall (UC Berkeley)": 1903-1905, steel frame and granite, tiles, skylights with copper finials,
 *   main entrance on the west.
 * - Plan: OSM w24024512 (63.1 x 22.7 m, axis -17.3 deg) and its steps on the west bank; lantern and the louvred box on
 *   its east side from the aerial image.
 * - Heights above 82.06 m from the 2021 lidar surface: cornice 13.0, hip at 27.5 deg, lantern curb 16.6, ridge 19.6,
 *   louvred box 17.4.
 * - West front (door, inscription, three narrow windows, hoods, roundels): Commons "California Hall.JPG",
 *   "California Hall (Berkeley, CA).JPG". East front (a plain door at street level under one wide window, no steps) and
 *   the timber door in the middle of the south front: the south-east view on the campus access office's page for the
 *   building. Bays: windows 4.9 m apart, the two beside the middle 7.0 m from it, read from that view and both west ones.
 *   Upper windows of the ends (one, four narrow, one): the 1910 postcard on Commons.
 * Approximate: the north front repeats the south one with a window in place of the door.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, PAL, Solids, buildLevels, hallMaterials, hash, lettering, type HallOpening, type V3, type WallRef } from '../halls/kit';
import { ashlar, console as bracket, diamonds, gaps, medallion } from '../halls/classic';

const BASE = 82.06;
const F = new Frame(-222.85, 21.315, (-17.262 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const HU = 11.3, HV = 31.4;
const CORNICE = 13.0, EAVE = 0.75, SLOPE = 0.52;
const LU = 4.45, LV = 24.55; // lantern curb
const CURB = CORNICE + (HU + EAVE - LU) * SLOPE;
const LIFT = 0.35, RIDGE = CURB + LIFT + LU * SLOPE;
const DOOR_W = -0.95; // the bank steps' middle line

const G = 0xd9d5ca;
const GD = 0xbcb6a9;
const JOINT = 0xb3ada0;
const RELIEF = 0x8f897c;
const SASH = 0x978a6c;
const OAK = 0x9a6434;
const COPPER = 0x84b59b;
const COPPER_D = 0x5d8a76;
const SKY = 0x5f7d74;
const JUNIPER = 0x3f5a2c;

type Front = 'west' | 'east' | 'south' | 'north';
const bays = (c: number): number[] => Array.from({ length: 5 }, (_, i) => [c - 7.0 - i * 4.9, c + 7.0 + i * 4.9]).flat();

function front(k: HallKit, which: Front): void {
  const long = which === 'west' || which === 'east';
  const w: WallRef = which === 'west' ? { p0: [-HU, -HV], dir: DIR.W } : which === 'east' ? { p0: [HU, HV], dir: DIR.E } : which === 'south' ? { p0: [-HU, HV], dir: DIR.S } : { p0: [HU, -HV], dir: DIR.N };
  const L = long ? 2 * HV : 2 * HU, c = L / 2;
  const cols = long ? bays(c) : [c - 6.3, c + 6.3];
  const ops: HallOpening[] = [], d = 0.42;
  const low = (s: number, half = 0.85) => ops.push({ s0: s - half, s1: s + half, y0: 2.4, y1: 5.7, panes: [2, 4], sill: true, depth: d });
  for (const s of cols) {
    low(s);
    ops.push({ s0: s - 0.78, s1: s + 0.78, y0: 8.05, y1: 10.15, panes: [2, 3], sill: true, depth: d });
    if (which === 'west') ops.push({ s0: s - 0.45, s1: s + 0.45, y0: 0.45, y1: 1.05, panes: [2, 1], depth: d });
  }
  if (which === 'west') for (const e of [-1.4, 0, 1.4]) ops.push({ s0: c + e - 0.37, s1: c + e + 0.37, y0: 8.05, y1: 10.15, panes: [1, 3], depth: d });
  else if (which === 'east') ops.push({ s0: c - 1.3, s1: c + 1.3, y0: 6.95, y1: 9.35, panes: [3, 4], sill: true, depth: d });
  else for (const e of [-3.1, -1.05, 1.05, 3.1]) ops.push({ s0: c + e - 0.37, s1: c + e + 0.37, y0: 8.05, y1: 10.15, panes: [1, 3], sill: true, depth: d });
  if (which === 'north') low(c, 1.0);
  // doors at the level of the ground outside
  const sill = which === 'west' ? 0.5 : 0.3, head = which === 'west' ? 5.9 : 5.1, hw = which === 'west' ? 1.25 : 1.15;
  if (which !== 'north') {
    ops.push({ s0: c - hw, s1: c + hw, y0: sill, y1: head, fill: 'none', depth: 0.9 });
  }
  k.wall(w, L, -2.2, CORNICE, ops, { color: G, depth: d, frameColor: SASH, litFraction: 0.35, groundShade: 0.94, blinds: 0.2, blindColor: 0xb7b09d });
  ashlar(k, w, 0, L, 2.35, 10.9, 0.57, 1.55, ops, JOINT);
  // base: a projecting course with two mouldings, cut by the door
  const gap = which === 'north' ? null : which === 'west' ? 2.5 : 1.95;
  const runs: [number, number][] = gap ? [[0, c - gap], [c + gap, L]] : [[0, L]];
  for (const [a, b] of runs) {
    const ea = a === 0 ? 1 : 0, eb = b === L ? 1 : 0;
    for (const [y0, y1, out, col] of [[-2.2, 0.35, 0.16, GD], [1.5, 1.66, 0.12, G], [2.1, 2.32, 0.09, G]] as const) k.wbox('stone', w, a - ea * out, b + eb * out, y0, y1, 0, out, col, 'k');
  }
  // frieze with roundels, bed mould with dentils, modillions, corona
  k.wbox('stone', w, -0.05, L + 0.05, 10.75, 10.9, 0, 0.05, G, 'k');
  if (k.detail === 0) { const n = Math.round(L / 1.5); for (let i = 0; i < n; i++) medallion(k, w, ((i + 0.5) * L) / n, 11.25, 0.19, 0xc9c4b6, RELIEF, 0.012); }
  k.wbox('stone', w, -0.12, L + 0.12, 11.62, 11.75, 0, 0.12, G, 'k');
  k.wbox('stone', w, -0.2, L + 0.2, 11.75, 12.05, 0, 0.2, G, 'k');
  if (k.detail < 2) gaps(k, w, -0.2, L + 0.2, 0.3, 0.42, 11.78, 12.04, 0.21, 0x77726a);
  k.wbox('stone', w, -0.3, L + 0.3, 12.05, 12.4, 0, 0.3, 0x9b958a, 'k');
  if (k.detail < 2) { const n = Math.round(L / 1.22); for (let i = 0; i <= n; i++) k.wbox('stone', w, (i * L) / n - 0.2, (i * L) / n + 0.2, 12.1, 12.4, 0.25, 0.82, G, 'k'); }
  k.wbox('stone', w, -0.95, L + 0.95, 12.4, 12.78, 0, 0.95, G, 'k');
  k.wbox('stone', w, -1.02, L + 1.02, 12.78, 13.0, 0, 1.02, 0xe2ded3, 'k');
  // hoods of the lower windows: carved strip, two brackets, shelf
  const hoods: [number, number][] = cols.map((s) => [s, 0.85]);
  if (which === 'north') hoods.push([c, 1.0]);
  for (const [s, h] of hoods) {
    if (k.detail < 2) { for (const e of [-1, 1]) k.wbox('stone', w, s + e * (h + 0.1) - 0.1, s + e * (h + 0.1) + 0.1, 2.4, 5.85, 0, 0.06, G, 'k'); k.wbox('stone', w, s - h - 0.2, s + h + 0.2, 5.7, 5.9, 0, 0.08, G, 'k'); }
    if (k.detail === 0) gaps(k, w, s - 0.62, s + 0.62, 0.2, 0.55, 6.1, 6.38, 0.01, 0xa59f92);
    for (const e of [-1, 1]) bracket(k, w, s + e * (h - 0.02), 6.58, 0.62, 0.28, 0.36, GD);
    k.wbox('stone', w, s - h - 0.3, s + h + 0.3, 6.58, 6.72, 0, 0.42, G, 'k');
    k.wbox('stone', w, s - h - 0.42, s + h + 0.42, 6.72, 6.94, 0, 0.54, G, 'k');
  }
  if (which !== 'north') doorway(k, w, c, which, sill, head, hw);
  if (which === 'east' && k.detail < 2) {
    // surround of the wide window over the door
    for (const e of [-1, 1]) k.wbox('stone', w, c + e * 1.62 - 0.16, c + e * 1.62 + 0.16, 6.5, 9.9, 0, 0.08, G, 'k');
    k.wbox('stone', w, c - 1.78, c + 1.78, 9.55, 9.95, 0, 0.1, G, 'k');
    k.wbox('stone', w, c - 2.0, c + 2.0, 9.95, 10.12, 0, 0.22, G, 'k');
  }
}

/** A tall doorway: two timber leaves, a latticed light over them, a moulded frame and a shelf on brackets. */
function doorway(k: HallKit, w: WallRef, c: number, which: Front, sill: number, head: number, hw: number): void {
  const back = -0.88, leaf = which === 'west' ? 3.5 : 3.0;
  const plain = which === 'east';
  k.panel(plain ? 'glass' : 'wood', w, c - hw, c + hw, sill, leaf, back + 0.02, plain ? 0xffffff : OAK);
  if (k.detail < 2) {
    if (!plain) {
      for (const e of [-1, 1]) for (const [a, b] of [[sill + 0.3, leaf - 0.3]]) k.wbox('wood', w, c + e * hw * 0.5 - hw * 0.3, c + e * hw * 0.5 + hw * 0.3, a, b, back, back + 0.06, 0xa8713e, 'k');
      k.panel('wood', w, c - 0.02, c + 0.02, sill, leaf, back + 0.03, 0x4c3320);
    } else for (const s of [-hw + 0.06, -0.06, 0.06, hw - 0.06]) k.wbox('wood', w, c + s - 0.06, c + s + 0.06, sill, leaf, back, back + 0.08, OAK, 'k');
    k.wbox('wood', w, c - hw, c + hw, leaf, leaf + 0.28, back, back + 0.14, SASH, 'k');
  }
  k.panel('glass', w, c - hw, c + hw, leaf + 0.25, head, back + 0.02, 0xffffff);
  if (k.detail === 0) diamonds(k, w, c - hw + 0.1, c + hw - 0.1, leaf + 0.35, head - 0.1, back + 0.06, 0.42, 0.045, which === 'west' ? 0xb9b6a6 : SASH);
  // frame: moulded jambs and lintel
  for (const e of [-1, 1]) {
    k.wbox('stone', w, c + e * (hw + 0.22) - 0.22, c + e * (hw + 0.22) + 0.22, sill - 0.5, head + 0.44, 0, 0.1, 0xe0dcd1, 'k');
    if (k.detail < 2) k.wbox('stone', w, c + e * (hw + 0.52) - 0.1, c + e * (hw + 0.52) + 0.1, sill - 0.5, head + 0.6, 0, 0.18, G, 'k');
  }
  k.wbox('stone', w, c - hw - 0.4, c + hw + 0.4, head, head + 0.42, 0, 0.1, 0xe0dcd1, 'k');
  if (which === 'west') {
    for (const e of [-1, 1]) k.wbox('stone', w, c + e * 2.15 - 0.3, c + e * 2.15 + 0.3, sill - 0.5, 7.5, 0, 0.14, G, 'k');
    k.wbox('stone', w, c - 2.4, c + 2.4, 6.5, 7.5, 0, 0.16, G, 'k');
    lettering(k, w, c, 6.82, 'CALIFORNIA HALL', 0.34, 0x7b7569, 0.172, 0.16);
    for (const e of [-1, 1]) bracket(k, w, c + e * 2.1, 7.5, 1.3, 0.42, 0.6, GD);
    k.wbox('stone', w, c - 2.95, c + 2.95, 7.5, 7.72, 0, 0.75, G, 'k');
    k.wbox('stone', w, c - 3.15, c + 3.15, 7.72, 7.98, 0, 0.92, G, 'k');
  } else {
    const y = head + 0.95;
    if (k.detail === 0) gaps(k, w, c - 1.2, c + 1.2, 0.22, 0.55, head + 0.55, head + 0.82, 0.01, 0xa59f92);
    for (const e of [-1, 1]) bracket(k, w, c + e * (hw + 0.45), y, 0.75, 0.32, 0.45, GD);
    k.wbox('stone', w, c - 2.2, c + 2.2, y, y + 0.16, 0, 0.55, G, 'k');
    k.wbox('stone', w, c - 2.4, c + 2.4, y + 0.16, y + 0.4, 0, 0.7, G, 'k');
  }
}

/** Copper crest: stem, three leaves and a point; the large ones stand on an urn. */
function finial(k: HallKit, x: number, y: number, z: number, h: number): void {
  const n = k.detail === 0 ? 5 : 3;
  if (h < 1.2) {
    if (k.detail === 2) return;
    k.lathe('copper', x, y, z, k.detail ? [[0.12, 0], [0.22, h * 0.45], [0, h]] : [[0.09, 0], [0.07, h * 0.26], [0.23, h * 0.34], [0.23, h * 0.5], [0.08, h * 0.58], [0.18, h * 0.74], [0, h]], COPPER, n);
    return;
  }
  k.lathe('copper', x, y, z, [[0.32, 0], [0.2, h * 0.12], [0.2, h * 0.3], [0.36, h * 0.4], [0.36, h * 0.55], [0.12, h * 0.62], [0.24, h * 0.76], [0, h]], COPPER, n + 3);
}

function roof(k: HallKit): void {
  const ex = HU + EAVE, ez = HV + EAVE;
  k.hipRoof(-ex, ex, -ez, ez, CORNICE, SLOPE, PAL.tile, { ridgeY: CURB, openTop: true });
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.cap([a * ex, CORNICE + 0.05, b * ez], [a * LU, CURB + 0.05, b * LV], PAL.tile);
  // lantern: curb with a rope moulding, dull glass between copper ribs
  const y0 = CURB + LIFT, run = LU, rl = LV - LU;
  const faces: [WallRef, number][] = [[{ p0: [-LU, LV], dir: DIR.S }, 2 * LU], [{ p0: [LU, -LV], dir: DIR.N }, 2 * LU], [{ p0: [LU, LV], dir: DIR.E }, 2 * LV], [{ p0: [-LU, -LV], dir: DIR.W }, 2 * LV]];
  for (const [w, L] of faces) {
    const [px, pz] = w.p0, [dx, dz] = w.dir;
    const P = (t: number, r: number, up = 0): V3 => [px + dx * t + dz * r, y0 + r * SLOPE + up, pz + dz * t - dx * r];
    k.wbox('copper', w, -0.14, L + 0.14, CURB - 0.1, y0 + 0.1, 0, 0.14, COPPER, 'k');
    if (k.detail === 0) gaps(k, w, -0.14, L + 0.14, 0.3, 0.35, CURB + 0.06, y0 + 0.06, 0.15, COPPER_D);
    k.upPoly('copper', L > 2 * run + 0.1 ? [P(0, 0), P(L, 0), P(L - run, run), P(run, run)] : [P(0, 0), P(L, 0), P(run, run)], SKY, 0.95);
    if (k.detail < 2) {
      const strip = (t: number, hw: number, up: number, col: number) => { const r1 = Math.min(run, t, L - t); if (r1 > 0.3) k.upPoly('copper', [P(t - hw, 0.1, up), P(t + hw, 0.1, up), P(t + hw, r1, up), P(t - hw, r1, up)], col); };
      const n = L > 20 ? 11 : 2, p = L / n;
      for (let i = 1; i < n; i++) strip(i * p, 0.22, 0.12, COPPER);
      if (k.detail === 0) for (let t = 0.62; t < L - 0.3; t += 0.62) strip(t, 0.035, 0.04, COPPER);
      for (const r of [0.12, run * 0.52, run - 0.45]) k.upPoly('copper', [P(r, r - 0.1, 0.08), P(L - r, r - 0.1, 0.08), P(L - r, r + 0.12, 0.08), P(r, r + 0.12, 0.08)], COPPER);
    }
  }
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) k.cap([a * LU, y0 + 0.02, b * LV], [0, RIDGE + 0.02, b * rl], COPPER, 0.42, 0.16, 'copper');
    finial(k, 0, RIDGE + 0.12, a * rl, 2.0);
  }
  k.box('copper', -0.4, 0.4, RIDGE - 0.25, RIDGE + 0.16, -rl, rl, COPPER);
  const n = 33;
  for (let i = 1; i < n; i++) if (i !== (n - 1) / 2) finial(k, 0, RIDGE + 0.16, -rl + (2 * rl * i) / n, 1.05);
  k.lathe('copper', 0, RIDGE + 0.16, 0, [[0.3, 0], [0.12, 0.5], [0.16, 0.6], [0, 2.0]], COPPER, 5);
  // louvred plant box on the east slope
  const b: WallRef = { p0: [6.35, 5.2], dir: DIR.E };
  k.box('copper', LU - 1.9, 6.35, 15.6, 17.35, -5.1, 5.2, COPPER_D);
  k.box('copper', LU - 1.9, 6.6, 17.35, 17.5, -5.35, 5.45, COPPER);
  k.panel('copper', b, 0.5, 9.8, 16.1, 17.2, 0.02, 0x2f3a36);
  if (k.detail === 0) { for (let y = 16.2; y < 17.2; y += 0.17) k.wbox('copper', b, 0.5, 9.8, y, y + 0.05, 0.02, 0.1, COPPER_D, 'k'); for (let s = 0.5; s < 10; s += 2.32) k.wbox('copper', b, s - 0.07, s + 0.07, 16.0, 17.3, 0, 0.13, COPPER_D, 'k'); }
  for (const v of [-1.5, 1.4]) k.box('copper', 4.9, 5.9, 17.5, 18.0, v - 0.6, v + 0.6, COPPER);
}

/** West steps down the bank, the junipers on it, clipped hedges and the pair of cypresses at the east door. */
function outside(k: HallKit, ctx: LandmarkCtx): { u: number; top: number; run: number }[] {
  const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
  const top = g(-22.9, DOOR_W) + 0.06, foot = g(-28.6, DOOR_W), n = Math.max(8, Math.round((top - foot) / 0.16)), run = 5.3 / n;
  const steps = Array.from({ length: n }, (_, i) => ({ u: -23.0 - i * run, top: top - (i * (top - foot)) / n, run }));
  for (const [i, s] of steps.entries()) k.box('stone', s.u - run, s.u, s.top - 0.6, s.top, DOOR_W - 1.75, DOOR_W + 1.75, i % 2 ? 0xc4beb0 : 0xbab4a6, 'b');
  for (const e of [-1, 1]) {
    const v = DOOR_W + e * 1.9;
    if (k.detail < 2) {
      for (let i = 0; i < 3; i++) { const a = steps[Math.round((i * (n - 1)) / 3)], b = steps[Math.round(((i + 1) * (n - 1)) / 3)]; k.poly('metal', [[a.u, a.top + 0.9, v], [b.u, b.top + 0.9, v], [b.u, b.top + 0.96, v], [a.u, a.top + 0.96, v]], 0x26292b); k.poly('metal', [[a.u, a.top + 0.96, v], [b.u, b.top + 0.96, v], [b.u, b.top + 0.9, v], [a.u, a.top + 0.9, v]], 0x26292b); }
      for (const i of [0, Math.floor(n / 2), n - 1]) k.box('metal', steps[i].u - 0.2, steps[i].u - 0.15, steps[i].top - 0.2, steps[i].top + 0.93, v - 0.025, v + 0.025, 0x26292b);
    }
  }
  // west door step
  k.box('stone', -HU - 1.5, -HU + 0.1, -0.4, 0.32, DOOR_W - 2.4 + 0.95, DOOR_W + 2.4 + 0.95, GD, 'b');
  k.box('stone', -HU - 1.1, -HU + 0.1, 0.3, 0.5, -1.9, 1.9, G, 'b');
  k.box('stone', HU - 0.1, HU + 0.75, -0.3, 0.3, -1.6, 1.6, GD, 'b');
  k.box('stone', -1.6, 1.6, -0.6, 0.3, HV - 0.1, HV + 0.9, GD, 'b');
  // junipers
  const step = k.detail === 2 ? 5 : 2.5;
  for (let v = -27; v <= 26; v += step) {
    if (Math.abs(v - DOOR_W) < 3.4) continue;
    for (const [u, r] of [[-25.6, 1.75], [-23.4, 1.45]] as const) {
      const a = u + (hash(v, u) - 0.5) * 1.2, rr = r * (0.85 + 0.35 * hash(u, v, 3)) * (k.detail === 2 ? 1.5 : 1);
      k.bush(a, v + hash(v, 2) * 0.8, g(a, v) + rr * 0.22, rr, hash(v, u, 7) < 0.5 ? JUNIPER : 0x4a6632, 0.62);
    }
  }
  // clipped hedges
  const hedge = (u0: number, u1: number, v0: number, v1: number, h: number, seg = 4) => {
    const m = Math.max(1, Math.round(Math.max(v1 - v0, u1 - u0) / seg)), along = v1 - v0 > u1 - u0;
    for (let i = 0; i < m; i++) {
      const [a0, a1] = along ? [u0, u1] : [u0 + ((u1 - u0) * i) / m, u0 + ((u1 - u0) * (i + 1)) / m];
      const [b0, b1] = along ? [v0 + ((v1 - v0) * i) / m, v0 + ((v1 - v0) * (i + 1)) / m] : [v0, v1];
      const y = g((a0 + a1) / 2, (b0 + b1) / 2);
      k.box('plant', a0, a1, y - 0.6, y + h, b0, b1, i % 2 ? 0x48602f : 0x4d6633);
    }
  };
  hedge(12.0, 12.75, -30.5, -2.9, 0.75); hedge(12.0, 12.75, 2.9, 30.5, 0.75);
  hedge(-10.5, -1.9, 32.1, 32.8, 0.7); hedge(1.9, 10.5, 32.1, 32.8, 0.7);
  for (const v of [-2.35, 2.35]) {
    const y = g(12.5, v), c = 0x33502c, q: [number, number][] = [[0.55, 0], [0.95, 0.7], [1.0, 2.0], [0.85, 3.1], [0.5, 3.9], [0, 4.2]];
    k.lathe('plant', 12.6, y - 0.1, v, k.detail === 2 ? [q[0], q[2], q[5]] : q, c, k.detail === 2 ? 5 : 9);
  }
  return steps;
}

const circle = (u: number, v: number, r: number) => ({ x: F.x(u, v), z: F.z(u, v), r });

const california: Landmark = {
  id: 'california-hall',
  name: 'California Hall',
  replaces: ['California Hall'],
  views: [
    { name: 'California Hall from the west', pos: at(-60, 0.2, -3), target: at(-8, 8.5, 0) },
    { name: 'California Hall from Sather Road', pos: at(36, 4.4, 50), target: at(6, 8.5, 2) },
    { name: 'golden hour on the west front', pos: at(-56, 0.2, 10), target: at(-6, 9, -4) },
  ],
  clearTrees: [circle(-25.5, DOOR_W, 2.2), circle(-29.5, DOOR_W, 2), circle(12.6, 0, 2.5)],
  build(ctx: LandmarkCtx) {
    const mats = hallMaterials(ctx);
    let steps: ReturnType<typeof outside> = [];
    const lod = buildLevels('california-hall', F, 33, mats, (k) => {
      for (const f of ['west', 'east', 'south', 'north'] as Front[]) front(k, f);
      roof(k);
      const s = outside(k, ctx);
      if (k.detail === 0) steps = s;
    }, 80, 190);

    const k = new HallKit(F), s = new Solids(ctx, k);
    s.box(-HU, HU, -HV, HV, -2, CORNICE);
    s.box(LU, 6.4, -5.1, 5.2, 15, 17.4);
    for (const t of steps) s.box(t.u - t.run, t.u, DOOR_W - 1.75, DOOR_W + 1.75, t.top - 0.6, t.top);
    s.box(-HU - 1.5, -HU, -2.4, 2.4, -0.4, 0.32); s.box(-HU - 1.1, -HU, -1.9, 1.9, 0, 0.5);
    for (const v of [-2.35, 2.35]) s.post(12.6, v, 0.9, -0.5, 4.2);
    const wk = new HallKit(F, 1), ex = HU + EAVE, ez = HV + EAVE;
    wk.hipRoof(-ex, ex, -ez, ez, CORNICE, SLOPE, 0xffffff, { pitch: 1e6 });
    s.walk(wk, 'california-walkable');
    return lod as THREE.Object3D;
  },
};

export default california;
