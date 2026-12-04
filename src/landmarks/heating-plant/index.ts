/**
 * Central Heating Plant: the boiler hall of 1930 in board-marked concrete on a base of blocks, with three tall steel windows between fluted
 * corners, and the plain cogeneration hall of 1989 against its south side, whose roof is an open pit full of machines.
 *
 * Sources, all looked at:
 * - The east front, its north corner, the roof monitor, the creeper on the newer wall and the corner in the yard: photographs of 8 November 2018 in the
 *   campus's seismic evaluations 1374 and 1374.1 (capitalstrategies.berkeley.edu), measured against the height of the parapet.
 * - Walls, parapets (14.05 and 11.1 over the ground at 70.2), monitor 15.85, stack 16.3, the annex 6.1 and the machines: USGS lidar 2021; NAIP aerial; the
 *   newer hall's outline and the cooling tower: OpenStreetMap. The boiler hall's west wall stands 2.4 m further out than drawn there.
 * The west front repeats the east one (one window of it is on a photograph); the north side is behind trees; the machines are plain boxes.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, type UV, type V3, type WallRef } from '../halls/kit';
import { gaps } from '../halls/classic';
import { edges, facade, plant, roofDeck, type Edge } from '../north/flat';
import { tint, type Face } from '../north/parts';
import { ivy } from '../town/houses';

const BASE = 70.24;
export const F = new Frame(-496.197, 199.029, (-17.377 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
type Ground = (u: number, v: number) => number;

const CONC = 0xb9b09d, BLOCKS = 0xb0a793, NEW = 0xc3bcac, SHADE = 0x6f685b, STEEL = 0x4b5352, GRAVEL = 0x8c7d66, PALE = 0xcfcdc5, DOOR = 0xb3a588;
const HALL: UV[] = [[-7.8, 7.3], [16.6, 7.3], [16.6, -23.1], [-7.8, -23.1]], TOP = 14.05, DECK = 13.35, BELT = 3.9;
const COGEN: UV[] = [[-22, 18], [21.6, 23.1], [22, 8.3], [16.6, 8.3], [16.6, 6.9], [-22, 6.9]], CT = 11.1, CD = 8.2, ANNEX = { u0: -22, u1: -10.2, v0: 1.9, v1: 6.9, h: 6.1 };
/** Machines on the roofs: u0, u1, v0, v1, top, colour. */
const PITS: [number, number, number, number, number, number][] = [[-10, 0.2, 11.2, 19.3, 11.15, PALE], [10.5, 16.4, 8.6, 11.8, 10.7, 0xb7b9b5], [9.4, 18.4, 12, 20.2, 10.95, 0xc6c9c8], [-20, -16.5, 13.5, 16.8, 9.9, 0x9aa09f], [-15.2, -11.6, 14.6, 17.6, 9.4, 0xb3b0a6], [-19.5, -13, 8.4, 10.2, 9, 0x8b918f], [1.4, 3.6, 14, 18.5, 9.2, 0xa6a9a4], [5.4, 8.2, 14.8, 19.4, 10.9, 0xa8aca9]];

/** Window with a frame round it and a toothed shelf over it; `door`: the middle bay, open to the ground. */
function bay(f: Face, sc: number, g: number, door: boolean): void {
  const { k, w } = f, half = 1.62, y0 = door ? 3.95 : 4.3, y1 = 9.05, near = k.detail < 2;
  f.open({ s0: sc - half, s1: sc + half, y0, y1, panes: [5, 7], depth: 0.42 });
  if (door) f.open({ s0: sc - 1.05, s1: sc + 1.05, y0: g + 0.03, y1: 3.1, fill: 'door', doorColor: DOOR, depth: 0.42 });
  else if (near) for (const d of [-1.15, 0, 1.15]) f.open({ s0: sc + d - 0.3, s1: sc + d + 0.3, y0: 1.95, y1: 3.4, panes: [1, 2], depth: 0.3 });
  f.then(() => {
    if (!near) return;
    const a = sc - half, b = sc + half, yb = door ? g : 4, out = door ? 0.12 : 0.08, t = door ? 0.85 : 0.5;
    for (const [p, q] of [[a - t, a], [b, b + t]]) { k.wbox('stone', w, p, q, yb, 9.5, 0, out, CONC, 'k'); if (!k.detail && door) gaps(k, w, p + 0.08, q - 0.08, 0.2, 0.4, BELT + 0.3, 9.3, out + 0.006, tint(CONC, 0.72)); }
    k.wbox('stone', w, a, b, y1, 9.5, 0, out, CONC, 'k'); if (!door) k.wbox('stone', w, a - 0.6, b + 0.6, 4, 4.3, 0, 0.16, CONC, 'k');
    k.wbox('stone', w, a - t - 0.1, b + t + 0.1, 9.82, 10.05, 0, 0.3, CONC, 'k'); if (!k.detail) gaps(k, w, a - t, b + t, 0.26, 0.45, 9.58, 9.8, 0.02, SHADE);
    if (door) { k.wbox('stone', w, sc - 1.3, sc + 1.3, 3.1, 3.5, 0, 0.16, CONC, 'k'); k.panel('stone', w, a, b, 3.5, 3.95, 0.02, DOOR); }
  });
}

function hall(k: HallKit, g: Ground): void {
  for (const e of edges(HALL)) {
    const { w, len, i } = e, c = len / 2, y = g(...out(e, c, 0.8)), bays = i === 1 || i === 3 ? [c - 8.2, c, c + 8.2] : i === 2 ? [c - 7.4, c, c + 7.4] : [];
    facade(k, e, [{ y0: i ? -1.2 : CD, y1: i ? BELT : CD + 0.1, color: BLOCKS, joints: { pitch: 0.72, block: 1.6, dark: 0.66 } }, { y0: i ? BELT : CD + 0.1, y1: TOP, color: CONC, joints: { pitch: 0.46, dark: 0.93, w: 0.02 } }], { frame: STEEL, blinds: 0.1, depth: 0.42 }, (f) => {
      bays.forEach((s, j) => bay(f, s, y, j === 1 && i !== 2));
    });
    if (k.detail === 2) { k.ledge(w, -0.1, len + 0.1, 13.15, TOP, 0.16, CONC); continue; }
    if (i) k.ledge(w, -0.08, len + 0.08, BELT, BELT + 0.22, 0.08, CONC);
    k.ledge(w, -0.06, len + 0.06, 11.95, 12.1, 0.06, CONC); k.ledge(w, -0.18, len + 0.18, 13.15, 13.4, 0.2, CONC); k.ledge(w, -0.12, len + 0.12, 13.4, TOP, 0.12, CONC);
    for (const s of [0.3, len - 2]) { k.wbox('stone', w, s, s + 1.7, i ? BELT + 0.22 : 8.3, 11.95, 0, 0.07, CONC, 'kb'); if (!k.detail) gaps(k, w, s + 0.1, s + 1.6, 0.25, 0.4, i ? BELT + 0.5 : 8.4, 11.8, 0.077, tint(CONC, 0.74)); }
  }
  roofDeck(k, HALL, DECK, TOP, GRAVEL, 0xbab29f, 0.45);
  // monitor with glass down its long sides, the old smoke box on it, a hatch, four flues
  const M = { u0: -3.4, u1: 12.6, v0: -12, v1: -4, y: 15.75 }; k.box('stone', M.u0, M.u1, DECK, M.y, M.v0, M.v1, 0x8a8270, 'b');
  for (const { w, len, i } of edges([[M.u0, M.v1], [M.u1, M.v1], [M.u1, M.v0], [M.u0, M.v0]])) { if (i % 2 || k.detail === 2) continue; for (let j = 0; j < 8; j++) k.panel('glass', w, 0.3 + (j * (len - 0.6)) / 8, 0.3 + ((j + 1) * (len - 0.6)) / 8 - 0.12, DECK + 0.35, M.y - 0.4, 0.02, 0xffffff, 1, { s0: j, y0: 0 }); k.wbox('stone', w, -0.2, len + 0.2, M.y - 0.22, M.y - 0.08, 0, 0.75, 0xc9d0d1, ''); }
  k.box('stone', 2.7, 6.9, M.y, 16.6, -7.9, -5.8, 0x8d5f3d, 'b'); k.box('stone', -0.6, 7.7, DECK, 15.2, 1.9, 3.8, 0xa7a08f, 'b'); if (k.detail === 2) return;
  k.box('stone', 3, 9.4, DECK, 13.95, -18.4, -15.6, 0xd6d5cf, 'b'); for (const [u, v] of FLUES) { k.column('metal', u, v, DECK, 14.35, 0.8, 0.8, 0x6d6a63, k.detail ? 8 : 14); disc(k, u, v, 14.36, 0.66, 0x25221f); }
}
const FLUES: UV[] = [[-2.6, -21.2], [4.7, -21], [-2.8, 4.6], [9.2, 5]];
const out = (e: Edge, s: number, o: number): UV => [e.w.p0[0] + e.w.dir[0] * s - e.w.dir[1] * o, e.w.p0[1] + e.w.dir[1] * s + e.w.dir[0] * o];
const disc = (k: HallKit, u: number, v: number, y: number, r: number, c: number): void => { const n = k.detail ? 6 : 12; k.upPoly('stone', Array.from({ length: n }, (_, i): V3 => [u + r * Math.cos((i / n) * 2 * Math.PI), y, v + r * Math.sin((i / n) * 2 * Math.PI)]), c); };

function cogen(k: HallKit): void {
  const near = k.detail < 2;
  const wall = (w: WallRef, len: number): void => {
    facade(k, { w, len }, [{ y0: -1.5, y1: CT, color: NEW }], {}); if (!near) return;
    k.ledge(w, 0, len, BELT, BELT + 0.16, 0.05, NEW); k.ledge(w, 0, len, 9.9, 10, 0.04, NEW); if (!k.detail) gaps(k, w, 0.2, len - 0.2, 0.95, 0.12, 10, 10.3, 0.012, tint(NEW, 0.6));
  };
  for (const { w, len, i } of edges(COGEN)) { if (i === 3) continue; if (i === 4) { const d = 16.6 + 7.8; wall({ p0: [w.p0[0] - d, w.p0[1]], dir: w.dir }, len - d); continue; } wall(w, len); if (i === 1) ivy(k, w, 2.4, 13.6, 1.6, 7.4, (s, y) => 0.62 - 0.07 * Math.abs(s - 7.5) - 0.05 * y, 0x6d4b36); }
  roofDeck(k, COGEN, CD, CT, 0xa8a79f, 0xc9c3b5, 0.35);
  for (const [u0, u1, v0, v1, y, c] of PITS) if (near || y > 10) plant(k, u0, u1, v0, v1, CD, y, c, y > 10 ? 0.6 : 0);
  for (const u of [11.7, 16.1]) for (const v of [14.1, 18.1]) { k.column('metal', u, v, 10.95, 11.35, 1.55, 1.45, 0xd5d8d6, k.detail ? 8 : 18); disc(k, u, v, 11.36, 1.3, 0x4a5256); }
  k.column('metal', 4.9, 10.8, CD, 16.2, 1.75, 1.75, 0xa9a79e, k.detail ? 8 : 20); disc(k, 4.9, 10.8, 16.21, 1.45, 0x2b2a28); if (near) for (const y of [10.5, 13, 15.7]) k.column('metal', 4.9, 10.8, y, y + 0.14, 1.83, 1.83, 0x8f8d85, k.detail ? 8 : 20);
  // annex in the yard with its roller doors
  const A = ANNEX, R: UV[] = [[A.u0, A.v1], [A.u1, A.v1], [A.u1, A.v0], [A.u0, A.v0]];
  for (const e of edges(R)) { if (!e.i) continue; facade(k, e, [{ y0: -1, y1: A.h, color: NEW }], { depth: 0.5 }, (f) => { if (e.i === 2) for (const s of [3.3, 8.5]) f.open({ s0: s - 1.9, s1: s + 1.9, y0: 0.35, y1: 4.3, fill: 'door', doorColor: 0x9b9d9a, depth: 0.5 }); }); if (near) { k.ledge(e.w, -0.1, e.len + 0.1, 4.75, 5, 0.14, NEW); k.ledge(e.w, -0.1, e.len + 0.1, A.h - 0.2, A.h, 0.08, NEW); } }
  roofDeck(k, R, A.h - 0.1, A.h, 0xa6a59d, 0xc3bdb0, 0.3);
}

const lm: Landmark = {
  id: 'heating-plant',
  name: 'Central Heating Plant',
  replaces: ['w28134905', 'w1228693172'],
  views: [{ name: 'Central Heating Plant', pos: at(48, 2.6, 8), target: at(16, 6.5, -5) }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE, lod = buildLevels('heating-plant', F, 32, hallMaterials(ctx), (k) => { hall(k, g); cogen(k); }, 70, 200);
    const s = new Solids(ctx, new HallKit(F)), A = ANNEX;
    s.prism(HALL, -1.2, DECK); s.box(-3.4, 12.6, -12, -4, DECK, 15.75); s.prism(COGEN, -1.5, CD); s.box(A.u0, A.u1, A.v0, A.v1, -1, A.h); for (const [u0, u1, v0, v1, y] of PITS) s.box(u0, u1, v0, v1, CD, y); s.post(4.9, 10.8, 1.75, CD, 16.2);
    ctx.addLamp(...at(-12.5, 5.4, 1.2), { intensity: 0.6 });
    return lod as THREE.Object3D;
  },
};

export default lm;
