/** Physics South, John Galen Howard's hall of 1924: see index.ts for sources. Heights are over 98.25 m. */
import type { LandmarkCtx } from '../types';
import { bar, longFront, longRoof, shortFront, sideRoof, type IonicOrder } from '../halls/ionic';
import { DIR, HallKit, PAL, Solids, type V3, type WallRef } from '../halls/kit';
import { BASE, FS } from './common';

export const O: IonicOrder = {
  long: 28.05, pav: 10.1, inset: 0.95, ridge: 21.5,
  foot: -1, ledge: [7.0, 7.65], base: [3.4, 6.65], low: [8.7, 11.9], up: [13.8, 16.9], cap: 17.5, eave: 18.8, course: 0.65,
  stone: 0xbcb4a3, light: 0xc9c1b0, dark: 0xa59d8c, line: 0x787163, sash: 0x8f8a80,
};
export const HU = 14.45, HV = O.long;
const DECK = O.ridge, SLOPE = 0.5, DU = HU - (DECK - O.eave) / SLOPE, GV = HV - O.pav / 2;
const COP = 0x8fb8a4, COP2 = 0x7ba491, GLASS = 0x9db0ae;
const DOOR = { sill: 5.1, head: 11.9, half: 1.225, hood: 13.75, wood: 0xb98438, out: 1.1 }, DV = 15.96; // doors in the end bays
const FRONT = HU - O.inset + DOOR.out + 0.15, RISE = 0.16, TREAD = 0.32;

/** Copper hip lantern in two tiers over the old library: ribbed glass on the long sides, plain copper at the ends. */
function lantern(k: HallKit): void {
  const A = 9.05, A2 = 5.8, V0 = -10.3, V1 = 10.0;
  const tier = (u0: number, u1: number, v0: number, v1: number, y0: number, i: number, y1: number, hip: number, rib: number): void => {
    const L: V3[] = [[u0, y0, v0], [u1, y0, v0], [u1, y0, v1], [u0, y0, v1]], T: V3[] = [[u0 + i, y1, v0 + hip], [u1 - i, y1, v0 + hip], [u1 - i, y1, v1 - hip], [u0 + i, y1, v1 - hip]];
    for (let q = 0; q < 4; q++) k.upPoly('copper', [L[q], L[(q + 1) % 4], T[(q + 1) % 4], T[q]], q % 2 ? COP2 : COP);
    // glazing along the two long sides
    for (const e of [-1, 1]) {
      const X = (f: number): number => (e < 0 ? u0 + i * f : u1 - i * f), Y = (f: number): number => y0 + (y1 - y0) * f + (k.detail === 2 ? 0.3 : 0.05), a = v0 + hip + 0.2, b = v1 - hip - 0.2, f0 = 0.12, f1 = 0.93;
      k.upPoly('copper', [[X(f0), Y(f0), a], [X(f0), Y(f0), b], [X(f1), Y(f1), b], [X(f1), Y(f1), a]], GLASS);
      const n = Math.round((b - a) / (k.detail === 0 ? rib : 4));
      if (k.detail < 2) for (let j = 0; j <= n; j++) { const v = a + ((b - a) * j) / n, wide = j % 6 === 0 || k.detail === 1; k.cap([X(f0), Y(f0), v], [X(f1), Y(f1), v], wide ? 0xb5d3c0 : 0xcfe0d6, wide ? 0.3 : 0.07, 0.06, 'copper'); }
    }
    for (let q = 0; q < 4; q++) if (k.detail < 2) k.cap(L[q], T[q], 0xa9cbb8, 0.22, 0.1, 'copper');
  };
  k.box('copper', -A, A2, 20.6, 22.5, V0, V1, 0x5f7168, 'b'); k.box('copper', -A - 0.12, A2 + 0.12, 22.38, 22.52, V0 - 0.12, V1 + 0.12, COP, '');
  tier(-A, A2, V0, V1, 22.5, 2.6, 23.5, 2.6, 0.62);
  k.box('copper', -A + 2.6, A2 - 2.6, 23.4, 24.2, V0 + 2.6, V1 - 2.6, 0x66786e, 'b');
  tier(-A + 2.45, A2 - 2.45, V0 + 2.45, V1 - 2.45, 24.2, (A2 + A - 4.9) / 2 - 0.02, 25.4, 2.6, 0.62);
}

function roofs(k: HallKit): void {
  const east: WallRef = { p0: [HU, HV], dir: DIR.E }, west: WallRef = { p0: [-HU, -HV], dir: DIR.W }, nine = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((i) => i * 3.99);
  longRoof(k, east, O, { slope: SLOPE, deck: DECK, cuts: nine, frame: 0x8f8a80 });
  longRoof(k, west, O, { slope: SLOPE, deck: DECK, cuts: [-11.4, 13.65, 16.7], frame: 0x8f8a80 });
  for (const e of [-1, 1]) {
    sideRoof(k, e < 0 ? { p0: [HU, -HV], dir: DIR.N } : { p0: [-HU, HV], dir: DIR.S }, 2 * HU, O, { slope: 0, deck: 0, cuts: [-3, -2, -1, 0, 1, 2, 3].map((i) => i * 3.88), frame: 0x8f8a80, half: 0.7 });
    k.upPoly('roof', [[-DU, DECK, 0], [DU, DECK, 0], [DU, DECK, e * GV], [-DU, DECK, e * GV]], 0xa9adb0);
    k.cap([e * DU, DECK + 0.03, -GV], [e * DU, DECK + 0.03, GV], PAL.tile, 0.3, 0.14);
  }
  // copper-framed lights lying in the western tiles
  for (const v of [-7.35, -3.35, 0.65, 4.65, 8.65]) {
    const P = (r: number, w: number, h: number): V3 => [-HU + r, O.eave + 0.05 + r * SLOPE + h * (k.detail === 2 ? 2.5 : 1), v + w], q = (r0: number, r1: number, w: number, h: number): V3[] => [P(r0, -w, h), P(r0, w, h), P(r1, w, h), P(r1, -w, h)];
    k.upPoly('copper', q(2.2, 5.0, 0.98, 0.14), 0x86b39e); k.upPoly('copper', q(2.45, 4.8, 0.78, 0.17), GLASS);
    if (k.detail === 0) for (const w of [-0.39, 0, 0.39]) k.cap(P(2.45, w, 0.17), P(4.8, w, 0.17), 0xc3dccf, 0.07, 0.04, 'copper');
  }
  lantern(k);
  // machinery: penthouse, white and cream units, the tall one with rows of fans
  k.box('stone', -9, 5, DECK, 25.1, -18.3, -14.3, 0xc9c8c2); k.box('metal', -3, 3, DECK, 24.7, 10.4, 13.6, 0xb9bcbc); k.box('metal', 5, 9, DECK, 24.9, 18.2, 22.2, 0xc9b9a6); k.box('metal', -5, -3, DECK, 23.5, 16.6, 18.6, 0xdcdcd6);
  if (k.detail === 2) return;
  k.box('metal', -9.1, 5.1, 24.95, 25.15, -18.4, -14.2, 0xdad9d3);
  for (const u of [6.1, 7.9]) for (const v of [18.9, 20.2, 21.5]) k.column('metal', u, v, 24.9, 25.05, 0.55, 0.55, 0x6f6a60, 10);
  k.box('metal', -8, -5.4, DECK, 22.4, 11.2, 13.4, 0xa7abac); bar(k, [-4, 22.4, 15], [-4, 22.4, 11], 0.35, 0xaeb3b5, 'metal', 8);
  if (k.detail === 0) for (const [u, v, h] of [[3, 15.4, 1.1], [0.5, 17.5, 0.8], [2.4, 20.6, 1.5], [-6.4, 20.8, 0.9], [6.8, -12.5, 1.0], [7.2, -6, 0.7], [6.9, 3, 0.8]]) { k.box('stone', u - 0.45, u + 0.45, DECK, DECK + 0.35, v - 0.45, v + 0.45, 0xc5c5bf); k.box('metal', u - 0.18, u + 0.18, DECK + 0.35, DECK + 0.35 + h, v - 0.18, v + 0.18, 0x8f979b); }
}

/** Risers below a door down to the ground: the north one is nearly level with the lane, the south one falls two metres. */
const risers = (ctx: LandmarkCtx, v: number): number => {
  const g = (u: number): number => ctx.heightAt(FS.x(u, v), FS.z(u, v)) - BASE;
  let n = 0;
  while (n < 24 && DOOR.sill - (n + 1) * RISE > g(FRONT + (n + 1) * TREAD) + 0.02) n++;
  return n;
};

function steps(k: HallKit, ctx: LandmarkCtx): void {
  const granite = 0xb4b2aa, brick = 0x8c463a;
  for (const v of [-DV, DV]) {
    const n = risers(ctx, v), W0 = 2.25;
    k.box('stone', HU - O.inset - 0.6, FRONT, 0.5, DOOR.sill, v - DOOR.half, v + DOOR.half, granite, 'b'); k.box('stone', HU - O.inset, FRONT, 0.5, DOOR.sill, v - W0, v + W0, granite, 'b');
    k.upPoly('stone', [[FRONT - 0.6, DOOR.sill + 0.006, v - 1.4], [FRONT, DOOR.sill + 0.006, v - 1.4], [FRONT, DOOR.sill + 0.006, v + 1.4], [FRONT - 0.6, DOOR.sill + 0.006, v + 1.4]], brick);
    for (let i = 0; i < n; i++) {
      const u0 = FRONT + i * TREAD, u1 = u0 + TREAD, y = DOOR.sill - (i + 1) * RISE;
      k.box('stone', u0, u1, y - 2.4, y, v - W0, v + W0, i % 2 ? 0xadaba3 : granite, 'b');
      const c = i % 2 ? brick : 0x96503f;
      k.upPoly('stone', [[u0, y + 0.006, v - 1.4], [u1, y + 0.006, v - 1.4], [u1, y + 0.006, v + 1.4], [u0, y + 0.006, v + 1.4]], c);
      k.quad('stone', [u0 + 0.006, y, v + 1.4], [u0 + 0.006, y, v - 1.4], [u0 + 0.006, y + RISE, v - 1.4], [u0 + 0.006, y + RISE, v + 1.4], c, 0.75);
    }
    if (k.detail === 2 || n < 2) continue;
    const end = FRONT + n * TREAD, low = DOOR.sill - n * RISE, iron = 0x24282a, m = k.detail ? 4 : Math.round((end - FRONT) / 0.16);
    for (const e of [-1, 1]) {
      const w = v + e * (W0 - 0.1), y = (u: number): number => DOOR.sill + (low - DOOR.sill) * ((u - FRONT) / (end - FRONT));
      bar(k, [FRONT, DOOR.sill + 0.95, w], [end, low + 0.95, w], 0.035, iron); bar(k, [FRONT, DOOR.sill + 0.2, w], [end, low + 0.2, w], 0.02, iron);
      for (let i = 0; i <= m; i++) { const u = FRONT + ((end - FRONT) * i) / m, t = i === 0 || i === m ? 0.04 : 0.011; k.box('metal', u - t, u + t, y(u) - 0.1, y(u) + 0.95 + (t > 0.03 ? 0.08 : 0), w - t, w + t, iron, 'b'); }
    }
  }
}

/** Covered glass walk from the west side to Birge Hall. */
export function walkway(k: HallKit, u0: number, u1: number, v0: number, v1: number, roof: number, floor: number, alongU: boolean): void {
  k.box('stone', u0, u1, roof - 0.28, roof, v0, v1, 0x8f8c84); k.box('stone', u0 + 0.1, u1 - 0.1, roof - 0.42, roof - 0.28, v0 + 0.1, v1 - 0.1, 0xc9a891, 't');
  k.box('stone', u0 + 0.15, u1 - 0.15, floor - 0.35, floor, v0 + 0.15, v1 - 0.15, 0xb2aea5);
  for (const e of [0, 1]) {
    const w: WallRef = alongU ? (e ? { p0: [u0, v1 - 0.3], dir: DIR.S } : { p0: [u1, v0 + 0.3], dir: DIR.N }) : (e ? { p0: [u1 - 0.3, v1], dir: DIR.E } : { p0: [u0 + 0.3, v0], dir: DIR.W }), L = alongU ? u1 - u0 : v1 - v0;
    k.panel('glass', w, 0, L, floor, roof - 0.4, 0, 0xffffff);
    if (k.detail === 2) continue;
    const n = Math.round(L / 1.6);
    for (let i = 0; i <= n; i++) k.wbox('metal', w, (L * i) / n - 0.05, (L * i) / n + 0.05, i % 4 === 2 ? -1 : floor - 0.3, roof - 0.28, -0.08, 0.06, 0xd8d8d2, 'bt');
    k.wbox('metal', w, 0, L, floor + 1.0, floor + 1.08, 0, 0.05, 0xd8d8d2);
  }
}

export function south(k: HallKit, ctx: LandmarkCtx): void {
  const g = (u: number, v: number): number => ctx.heightAt(FS.x(u, v), FS.z(u, v)) - BASE;
  longFront(k, { p0: [HU, HV], dir: DIR.E }, O, { columns: true, doors: [0, 8], door: DOOR, ground: (s) => g(HU + 1, HV - s) });
  longFront(k, { p0: [-HU, -HV], dir: DIR.W }, O, { columns: false, ground: (s) => g(-HU - 1, s - HV) });
  shortFront(k, { p0: [HU, -HV], dir: DIR.N }, 2 * HU, 7, 3.88, O, { ground: (s) => g(HU - s, -HV - 1) });
  shortFront(k, { p0: [-HU, HV], dir: DIR.S }, 2 * HU, 7, 3.88, O, { ground: (s) => g(s - HU, HV + 1) });
  roofs(k); steps(k, ctx);
  walkway(k, -21, -HU, 13.6, 17.7, 17.6, 13.8, true);
  // open bridge from Campbell Hall with side walls that fall towards this hall
  const u0 = 1.2, u1 = 6.2, v0 = -38.2, v1 = -HV;
  k.box('stone', u0, u1, 12.6, 13.2, v0, v1, 0xb9b6ad);
  for (const u of [u0, u1 - 0.25]) for (const x of [u, u + 0.25]) { const p: V3[] = [[x, 12.6, v0], [x, 12.6, v1], [x, 14.1, v1], [x, 17.4, v0]]; k.poly('stone', x === u ? p : p.reverse() as V3[], 0xd6d5cf); }
  for (const u of [u0, u1 - 0.25]) k.upPoly('stone', [[u, 17.4, v0], [u + 0.25, 17.4, v0], [u + 0.25, 14.1, v1], [u, 14.1, v1]], 0xe2e1da);
}

export function solidSouth(ctx: LandmarkCtx): void {
  const s = new Solids(ctx, new HallKit(FS)), half = O.pav / 2 + O.inset, g = GV - half, E = HU + O.inset;
  for (const v of [-DV, DV]) ctx.addLamp(FS.x(HU - 1.2, v), BASE + DOOR.head - 0.4, FS.z(HU - 1.2, v), { intensity: 0.5 });
  s.box(-HU, HU, -HV, HV, -2, O.eave); s.box(-E, E, -HV - O.inset, HV + O.inset, O.eave - 0.5, O.eave);
  s.box(-DU, DU, -GV, GV, O.eave, DECK);
  s.box(-9.05, 5.8, -10.3, 10, DECK, 22.5); s.box(-6.6, 3.3, -7.8, 7.5, 22.5, 24.2);
  s.box(-9, 5, -18.3, -14.3, DECK, 25.1); s.box(-3, 3, 10.4, 13.6, DECK, 24.7); s.box(5, 9, 18.2, 22.2, DECK, 24.9);
  for (const v of [-DV, DV]) {
    s.box(HU, FRONT, v - 2.25, v + 2.25, 0, DOOR.sill);
    const n = risers(ctx, v), end = FRONT + n * TREAD;
    for (let i = 0; i < n; i++) { const y = DOOR.sill - (i + 1) * RISE; s.box(FRONT + i * TREAD, FRONT + (i + 1) * TREAD, v - 2.25, v + 2.25, y - 1.5, y); }
    if (n > 1) for (const e of [-1, 1]) for (let i = 0; i < 4; i++) { const u0 = FRONT + ((end - FRONT) * i) / 4, u1 = FRONT + ((end - FRONT) * (i + 1)) / 4, y = DOOR.sill - ((i + 1) / 4) * n * RISE; s.box(u0, u1, v + e * 2.15 - 0.05, v + e * 2.15 + 0.05, y, y + 1.1); }
  }
  s.box(-21, -HU, 13.6, 17.7, 13.4, 17.6); s.box(1.2, 6.2, -38.2, -HV, 12.6, 13.2);
  for (const u of [1.2, 5.95]) s.box(u, u + 0.25, -38.2, -HV, 13.2, 14.6);
  const wk = new HallKit(FS, 1);
  for (const e of [-1, 1]) {
    wk.upPoly('tile', [[e * HU, O.eave, -g], [e * HU, O.eave, g], [e * DU, DECK, GV], [e * DU, DECK, -GV]], 0xffffff);
    wk.upPoly('tile', [[-E, O.eave, e * (GV + half)], [E, O.eave, e * (GV + half)], [E, O.ridge, e * GV], [-E, O.ridge, e * GV]], 0xffffff);
    for (const t of [-1, 1]) wk.upPoly('tile', [[t * E, O.ridge, e * GV], [t * DU, O.ridge, e * GV], [t * HU, O.eave, e * g], [t * E, O.eave, e * g]], 0xffffff);
  }
  s.walk(wk, 'physics-south-walkable');
}
