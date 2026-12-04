/**
 * Calvin Laboratory: the round white building of three storeys, ribs up both sides of every window that curve out under the eaves, a flat
 * canopy on piers all the way round, and a ring of tiled roof about a well full of machines.
 *
 * Sources, all looked at:
 * - Campus access page (dac.berkeley.edu): the north entrance from the road; its door, the names beside it. Built 1964, round so that all the
 *   offices opened on one room in the middle (same page).
 * - Canopy 5.2 out to 21.8 m, eaves 14.1 at 18.7 m, roof up to 18.4 round a well 9.6 m wide, deck 13.9: USGS lidar 2021, bearing by bearing; NAIP aerial.
 * - The two doors, opposite each other: OpenStreetMap. The number of bays (24) and piers (20) is fitted to the first photograph.
 * Every side but the north repeats the same bay.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { facet } from '../campus/parts';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';
import { along } from '../newer/parts';
import { plant } from '../north/flat';

const BASE = 107.79;
const F = new Frame(342.9797, 113.4797, (17.401 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const WHITE = 0xe3e0d8, TRIM = 0xebe9e2, TILE = 0xa9705c, DARK = 0x55504b, MAPLE = 0xc79f66, GREEN = 0x6b7f4e;
/** Middle, wall, eaves and their height, inner edge of the roof and its height, floor of the well, canopy. */
const C: UV = [0, 0.4], R = 17.4, EV = { r: 18.75, y: 14.1 }, IN = { r: 9.7, y: 18.4 }, DECK = 13.9, CAN = { r: 21.8, y: 5.2, pier: 20.4 };
const BAYS = 24, NORTH = 223, SOUTH = 43, ROWS = [[2.1, 4.5], [5.95, 8.35], [9.75, 12.15]] as const, FLOOR = 0.95;
type Ground = (u: number, v: number) => number;

/** Point at a bearing (degrees from +v towards +u) and a distance from the middle. */
const pol = (deg: number, r: number): UV => [C[0] + Math.sin((deg * Math.PI) / 180) * r, C[1] + Math.cos((deg * Math.PI) / 180) * r];
const P3 = (deg: number, r: number, y: number): V3 => { const p = pol(deg, r); return [p[0], y, p[1]]; };

/** Flat ring between two radii, seen from above or below. */
function annulus(k: HallKit, r0: number, r1: number, y: number, n: number, color: number, down = false): void {
  for (let i = 0; i < n; i++) { const a = (i * 360) / n, b = ((i + 1) * 360) / n, q = [P3(a, r0, y), P3(a, r1, y), P3(b, r1, y), P3(b, r0, y)]; if (down) k.poly('stone', q.reverse(), color); else k.upPoly('stone', q, color); }
}
/** Upright ring, facing out (or in). */
function drum(k: HallKit, r: number, y0: number, y1: number, n: number, color: number, inward = false, r1 = r): void {
  for (let i = 0; i < n; i++) { const a = (i * 360) / n, b = ((i + 1) * 360) / n, [p, q] = inward ? [b, a] : [a, b]; k.quad('stone', P3(p, r, y0), P3(q, r, y0), P3(q, r1, y1), P3(p, r1, y1), color); }
}

function bay(k: HallKit, i: number, g: Ground): void {
  const d = NORTH + (i * 360) / BAYS, door = i % 12 === 0, far = k.detail === 2, step = 5, chord = 2 * R * Math.tan((step * Math.PI) / 360), w = facet(C[0], C[1], R, d, chord), m = chord / 2, gr = g(...pol(d, R + 0.5));
  const ops: HallOpening[] = ROWS.filter((_, j) => !(door && j === 0)).map(([y0, y1]) => ({ s0: m - 0.6, s1: m + 0.6, y0, y1, panes: [1, 3], depth: 0.22 }));
  if (door) ops.push({ s0: m - 0.56, s1: m + 0.56, y0: FLOOR, y1: 4.5, panes: [1, 1], depth: 0.3 });
  k.wall(w, chord, -0.6, EV.y - 0.3, ops, { color: WHITE, depth: 0.22, blinds: 0.35, blindColor: 0xd5d6d2 });
  if (!far) for (const a of [5, 10]) k.panel('stone', facet(C[0], C[1], R, d + a, chord), 0, chord, -0.6, EV.y - 0.3, 0, WHITE);
  else { const p = pol(d + 2.5, R), q = pol(d + 12.5, R), l = Math.hypot(q[0] - p[0], q[1] - p[1]); k.panel('stone', { p0: p, dir: [(q[0] - p[0]) / l, (q[1] - p[1]) / l] }, 0, l, -0.6, EV.y - 0.3, 0, WHITE); }
  // ribs that curve out to the eaves
  if (!far) for (const s of [m - 0.86, m + 0.86]) {
    k.wbox('stone', w, s - 0.15, s + 0.15, gr - 0.4, 12.5, 0, 0.26, TRIM, 'tb');
    const n = k.detail ? 2 : 5, prof: [number, number][] = Array.from({ length: n + 1 }, (_, j) => { const t = (j / n) * Math.PI * 0.5; return [0.26 + 0.78 * (1 - Math.cos(t)), 12.5 + 1.28 * Math.sin(t)]; });
    const Q = (x: number, o: number, y: number): V3 => { const p = along(w, x, o); return [p[0], y, p[1]]; };
    for (let j = 0; j < n; j++) {
      const [o0, y0] = prof[j], [o1, y1] = prof[j + 1]; k.quad('stone', Q(s - 0.15, o0, y0), Q(s + 0.15, o0, y0), Q(s + 0.15, o1, y1), Q(s - 0.15, o1, y1), TRIM);
      k.quad('stone', Q(s + 0.15, o0, y0), Q(s + 0.15, 0, y0), Q(s + 0.15, 0, y1), Q(s + 0.15, o1, y1), TRIM); k.quad('stone', Q(s - 0.15, 0, y0), Q(s - 0.15, o0, y0), Q(s - 0.15, o1, y1), Q(s - 0.15, 0, y1), TRIM);
    }
  }
  if (k.detail === 0) for (const [y0] of ROWS) if (!(door && y0 === ROWS[0][0])) k.wbox('stone', w, m - 0.71, m + 0.71, y0 - 0.14, y0, 0, 0.14, TRIM, 'k');
  if (!door || far) return;
  k.wbox('wood', w, m - 0.54, m + 0.54, FLOOR, FLOOR + 0.28, -0.22, -0.14, MAPLE, 'k'); k.wbox('wood', w, m - 0.54, m + 0.54, FLOOR + 1.0, FLOOR + 1.14, -0.22, -0.14, MAPLE, 'k'); k.wbox('wood', w, m - 0.54, m + 0.54, FLOOR + 2.32, FLOOR + 2.48, -0.22, -0.14, MAPLE, 'k');
  for (const s of [m - 0.54, m + 0.4]) k.wbox('wood', w, s, s + 0.14, FLOOR, FLOOR + 2.48, -0.22, -0.14, MAPLE, 'k'); k.wbox('stone', w, m - 0.56, m + 0.56, FLOOR + 2.48, FLOOR + 2.66, -0.22, -0.1, TRIM, 'k');
  if (i || k.detail) return;
  const sg: WallRef = { p0: along(w, chord + 0.9, 0.0), dir: facet(C[0], C[1], R, d + 5.5, 1).dir }; lettering(k, sg, 0.75, 3.02, 'MELVIN CALVIN', 0.13, DARK, 0.06, 0.2); lettering(k, sg, 0.75, 2.8, 'LABORATORY', 0.13, DARK, 0.06, 0.2);
  const b = facet(C[0], C[1], R + 0.15, d + 8.4, 1.7); for (const y of [FLOOR + 0.42]) k.wbox('wood', b, 0, 1.7, y, y + 0.05, 0.05, 0.55, 0x6b5645, ''); for (let y = FLOOR + 0.55; y < FLOOR + 0.95; y += 0.14) k.wbox('wood', b, 0, 1.7, y, y + 0.08, 0.02, 0.06, 0x6b5645, ''); for (const s of [0, 1.62]) k.wbox('wood', b, s, s + 0.08, FLOOR - 0.1, FLOOR + 0.65, 0.05, 0.52, 0x5f4c3d, 'b');
}

function make(k: HallKit, g: Ground): void {
  const n = [72, 48, 24][k.detail], far = k.detail === 2;
  for (let i = 0; i < BAYS; i++) bay(k, i, g);
  // roof: ring of tiles, boarded below, low wall round the well
  const N = [48, 24, 24][k.detail]; for (let i = 0; i < N; i++) { const a = (i * 360) / N, b = ((i + 1) * 360) / N; k.slope([P3(a, EV.r, EV.y), P3(b, EV.r, EV.y), P3(b, IN.r, IN.y), P3(a, IN.r, IN.y)], TILE, 0.36); }
  if (!far) annulus(k, R - 0.1, EV.r - 0.02, EV.y - 0.3, n, 0xdfddd5, true); drum(k, EV.r - 0.02, EV.y - 0.32, EV.y - 0.05, N, TRIM); if (!far) drum(k, EV.r + 0.04, EV.y - 0.06, EV.y + 0.06, N, 0x75503f);
  annulus(k, IN.r - 0.3, IN.r + 0.02, IN.y + 0.03, N, 0xd7d6d0); drum(k, IN.r - 0.3, DECK, IN.y + 0.03, N, 0xc9c8c3, true); annulus(k, 0, IN.r - 0.3, DECK, 24, 0xd2d3d2);
  if (!far) { plant(k, 0.5, 5.6, -8, -5.2, DECK, 17.1, 0xb4b7b5, 0.6); plant(k, 4.6, 8.2, -2.6, 1.6, DECK, 16.7, 0xbfc1bf, 0.6); plant(k, -5.6, -1.2, 1.2, 3.4, DECK, 16.9, 0xaeb2b0, 0.5); plant(k, -3.4, 3.4, 5.2, 7.2, DECK, 16.6, 0xc2c4c2, 0.6); }
  // canopy on piers
  annulus(k, R - 0.05, CAN.r, CAN.y, n, 0xcfcec8); annulus(k, R - 0.05, CAN.r, CAN.y - 0.34, n, 0xe6e4dd, true); drum(k, CAN.r, CAN.y - 0.34, CAN.y - 0.06, n, TRIM); drum(k, CAN.r + 0.03, CAN.y - 0.06, CAN.y + 0.04, n, 0x68645e);
  for (let i = 0; i < 20; i++) {
    const d = NORTH + 9 + i * 18, p = pol(d, CAN.pier), w = facet(C[0], C[1], CAN.pier, d, 0.56), y = g(...p) - 0.4; k.wbox('stone', w, 0.03, 0.53, y, CAN.y - 0.34, -0.32, 0.32, TRIM, 'tb');
    if (k.detail === 0 && i % 2 === 0) { k.alwaysLit = true; const l = pol(d + 9, 19.4); k.box('glass', l[0] - 0.12, l[0] + 0.12, CAN.y - 0.37, CAN.y - 0.34, l[1] - 0.12, l[1] + 0.12, 0xffffff, 't'); k.alwaysLit = false; }
  }
  // strap-leaved plants in the beds by the north walk
  if (!far) for (const [a, b] of [[NORTH - 52, NORTH - 11], [NORTH + 11, NORTH + 40]]) for (let d = a; d <= b; d += 5) { const p = pol(d, 22.9 + (d % 3) * 0.2); k.bush(p[0], p[1], g(...p) + 0.25, 0.75, GREEN, 0.75, k.detail ? 2 : 1); }
}

const hall: Landmark = {
  id: 'calvin-laboratory',
  name: 'Calvin Laboratory',
  replaces: ['w24025046'],
  clearProps: [{ x: F.xz(...pol(NORTH + 2, 18.8))[0], z: F.xz(...pol(NORTH + 2, 18.8))[1], r: 2.4 }],
  views: [{ name: 'Calvin Laboratory, the round canopy', pos: at(-27.5, 2.8, -26), target: at(-6, 6.5, -8) }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('calvin-laboratory', F, 26, hallMaterials(ctx), (k) => make(k, g), 60, 190);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F), N = 24, c = (i: number, r: number): UV => pol((i * 360) / N, r);
    s.prism(Array.from({ length: N }, (_, i) => c(i, R)), -1, DECK);
    for (let i = 0; i < N; i++) {
      s.prism([c(i, R - 0.1), c(i, CAN.r), c(i + 1, CAN.r), c(i + 1, R - 0.1)], CAN.y - 0.34, CAN.y); s.prism([c(i, IN.r - 0.3), c(i, IN.r + 2.5), c(i + 1, IN.r + 2.5), c(i + 1, IN.r - 0.3)], DECK, 17.1);
      walk.upPoly('tile', [P3((i * 360) / N, EV.r, EV.y), P3(((i + 1) * 360) / N, EV.r, EV.y), P3(((i + 1) * 360) / N, IN.r, IN.y), P3((i * 360) / N, IN.r, IN.y)], 0);
    }
    for (let i = 0; i < 20; i++) { const p = pol(NORTH + 9 + i * 18, CAN.pier); s.post(p[0], p[1], 0.32, -1, CAN.y - 0.3); }
    s.walk(walk, 'calvin-roof');
    for (const d of [NORTH, SOUTH]) { const p = pol(d, 19.4); ctx.addLamp(F.x(...p), BASE + 4.6, F.z(...p), { intensity: 1 }); }
    return lod as THREE.Object3D;
  },
};

export default hall;
