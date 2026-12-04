/**
 * Berkeley City Club, 2315 Durant Avenue: the Berkeley Women's City Club.
 *
 * Facts (https://en.wikipedia.org/wiki/Berkeley_City_Club, Commons category): Julia Morgan, 1930; reinforced concrete in a mix of
 * Italian Romanesque and Gothic, courts, vaulted halls, a swimming pool in the low wing.
 *
 * Evidence
 * - Masses and all roof heights: lidar of 2021 read in the frame of the outline (OpenStreetMap relation 4183940), 0.3 m; aerial of 2022.
 * - Fronts to Durant Avenue and to the west: "Berkeley Women's City Club (Berkeley, CA)" on Commons, window rows measured against the
 *   lidar heights of the eaves; the entrance's tracery from "Berkeley City Club (6342624681)";
 *   shrubs and slim windows of the east wing from the first.
 * Approximate: the sides to the north and east and the courts (windows in the rhythm of the front).
 */
import type { Landmark, LandmarkCtx } from '../types';
import { buildLevels, Frame, hallMaterials, HallKit, Solids, type V3 } from '../halls/kit';
import { envelope, layRoof, pE, pN, pS, pW, rect, roofSolids, type Face, type Wing } from '../north/parts';
import { arc, awning, bars, buttress, corbelTable, leaves, sideOf, slab, walls, type Box } from '../town/parts';
import { ivy } from '../town/houses';

const BASE = 70, F = new Frame(-426.4, 495.65, (-9.5 * Math.PI) / 180, BASE);
const WALL = 0xa49987, TRIM = 0xb0a592, TILE = 0xa5735d, FLAT = 0xc4c3bd, SASH = 0x7d5147, IRON = 0x2c2d2c, RED = 0x8e413a;

const TOWER: Box = [-12.1, 1.2, -17.6, 18.9], WEST: Box = [-24, -12, 7.4, 16.8], PORCH: Box = [-24, -12, 16.6, 18.2], LIFT: Box = [-1.4, 4.4, 3.6, 10.7], STUB: Box = [-4.5, 0.7, -26.7, -21.2], COURT: Box = [9.6, 20.3, -7.2, 7.2];
const WINGS: Wing[] = [
  { poly: rect(-12.7, 1.8, -18.2, 19.5), planes: [pW(-12.7, 23, 0.37), pE(1.8, 23, 0.37), pN(-18.2, 23, 0.37), pS(19.5, 23, 0.37)] },
  { poly: rect(-1.9, 4.9, 3.1, 11.2), planes: [pW(-1.9, 26.9, 0.28), pE(4.9, 26.9, 0.28), pN(3.1, 26.9, 0.28), pS(11.2, 26.9, 0.28)] },
  { poly: rect(-5, 1.2, -27.2, -20.7), planes: [pW(-5, 24.4, 0.25), pE(1.2, 24.4, 0.25), pN(-27.2, 24.4, 0.25), pS(-20.7, 24.4, 0.25)] },
  { poly: rect(-24.2, -11.8, 6.8, 17.5), planes: [pN(6.8, 10.8, 0.22), pS(17.5, 10.8, 0.22)] },
  { poly: rect(9, 20.9, -7.2, 7.2), planes: [pW(9, 8.95, 0.28), pE(20.9, 8.95, 0.25)], color: 0xa6747a },
  { poly: rect(1.9, 23.2, 14.5, 16.8), planes: [pS(16.8, 10.9, 0.45)] }, // strip of tiles along the front of the east wing
];
/** Blocks with flat roofs: box, roof, top of the parapet. */
const FLATS: [Box, number, number][] = [[[1.2, 21, -20, -7.2], 13.7, 14.2], [[1.2, 23, 7.2, 16.2], 10.6, 11], [[-24, -13.8, -8.8, -2.4], 10.2, 10.6], [[-22.6, -14.4, -2.4, 7.4], 9.5, 9.9], [[-11.4, -4.5, -21.6, -17.6], 11.3, 11.6], [[-4.5, 0.9, -21.2, -17.6], 20.4, 20.7]];
/** Sills of the plain floors, the head of their windows 1.45 m above, and the attic with its round heads over a corbel table. */
const SILLS = [9.2, 12.1, 15.05, 18], WH = 1.45, TABLE = 20.45, AT0 = 21, AT1 = 22.25;

/** Rooms: one window a floor at each place along the wall; `wide` ones are double. */
function rooms(f: Face, at: number[], sills: number[], wide = 1.15): void { for (const s of at) for (const y of sills) f.open({ s0: s - wide / 2, s1: s + wide / 2, y0: y, y1: y + WH, panes: [2, 2], depth: 0.22 }); }
function attic(f: Face, a: number, b: number, n: number): void {
  const d = (b - a) / n; for (let i = 0; i < n; i++) { const c = a + (i + 0.5) * d; f.open({ s0: c - 0.48, s1: c + 0.48, y0: AT0, y1: AT1, arch: true, depth: 0.3 }); }
  f.then((w) => corbelTable(f.k, w, a, b, TABLE, 0.82, 0.16, TRIM));
}
/** Two tall round-headed lights with iron grilles and a column between them. */
function pair(f: Face, c: number, y0: number, y1: number): void {
  for (const e of [-1, 1]) f.open({ s0: c + e * 0.62 - 0.44, s1: c + e * 0.62 + 0.44, y0, y1, arch: true, depth: 0.45 });
  f.then((w) => {
    const { k } = f; if (k.detail === 2) return;
    const u = w.p0[0] + w.dir[0] * c - w.dir[1] * 0.06, v = w.p0[1] + w.dir[1] * c + w.dir[0] * 0.06; k.column('stone', u, v, y0, y1 - 0.75, 0.1, 0.09, TRIM, k.detail ? 5 : 8); k.wbox('stone', w, c - 0.2, c + 0.2, y1 - 0.75, y1 - 0.45, 0, 0.24, TRIM, 'k');
    k.wbox('stone', w, c - 1.2, c + 1.2, y0 - 0.14, y0, 0, 0.12, TRIM, 'k');
    if (!k.detail) for (const e of [-1, 1]) for (let y = y0 + 0.5; y < y1 - 0.5; y += 0.5) bars(k, w, [[c + e * 0.62 - 0.44, y - 0.25], [c + e * 0.62, y], [c + e * 0.62 + 0.44, y - 0.25]], 0.02, -0.32, -0.3, IRON);
  });
}

function tower(k: HallKit): void {
  const far = k.detail === 2, face = { frame: SASH, blinds: 0.35, blindColor: 0xcfc8b8 }, corner: [number, number][] = [[-2.2, 1.15], [8.4, 0.95], [10.4, 0.6], [18.2, 0.5], [20.9, 0.04], [22.8, 0.02]];
  walls(k, TOWER, WINGS, {
    y0: -2.2, color: WALL, face, on: {
      S: (f, l) => {
        rooms(f, [l / 2 - 3.5, l / 2, l / 2 + 3.5], SILLS, 1.25); attic(f, 1.5, l - 1.5, 5);
        const c = l / 2 + 0.5, g = -1; // the entrance: a deep round arch, smaller ones beside it
        f.open({ s0: c - 1.15, s1: c + 1.15, y0: g + 0.1, y1: 4.1, arch: true, depth: 1.4, fill: 'door', doorColor: 0x4a3626 }); pair(f, c - 3.6, 0, 3.4); pair(f, c + 3.4, 0.1, 3.4);
        f.then((w) => {
          if (far) return;
          for (const [r, o, t] of [[1.35, 0.3, 0.2], [1.75, 0.2, 0.16]]) bars(k, w, [[c - r, g], ...arc(c, 2.95, r, 180, 0, k.detail ? 8 : 16), [c + r, g]], t, 0, o, TRIM);
          for (const e of [-1, 1]) { k.wbox('stone', w, c + e * 1.6 - 0.42, c + e * 1.6 + 0.42, 2.5, 2.95, 0, 0.42, TRIM, ''); k.wbox('stone', w, c + e * 1.6 - 0.3, c + e * 1.6 + 0.3, 4.5, 5.6, 0, 0.16, TRIM, ''); }
          corbelTable(k, w, 1.6, l - 1.6, 7.2, 0.95, 0.18, TRIM);
        });
      },
      W: (f, l) => { const at = [2.4, 5.6, 8.8, 12, 15.2, 18.4, 21.6, 24.8, 28, 31, 33.8]; rooms(f, at.filter((_, i) => i % 2 === 0), SILLS.slice(1)); rooms(f, at.filter((_, i) => i % 2 === 1), SILLS.slice(1), 0.8); attic(f, l - 13, l - 1.4, 5); rooms(f, [2.4, 5.6, 8.8, 12, 15.2, 18.4], [20.95], 0.95); },
      E: (f, l) => { rooms(f, [2.6, 11.2, 14.6, 18, 21.4, 24.8, 28.2, 31.6, 34.4], SILLS.slice(2)); attic(f, 16, l - 1.4, 8); },
      N: (f, l) => { rooms(f, [2, 4.6, l - 1.6], SILLS.slice(1)); attic(f, 0.8, 6.8, 3); },
    },
  });
  for (const [s, a, b] of [['S', 0, 1.25], ['S', -1.25, 0], ['W', -1.25, 0], ['E', 0, 1.25]] as const) { const q = sideOf(TOWER, s); buttress(k, q.w, a < 0 ? q.len + a : a, b || q.len, corner, WALL); }
  for (const s of [12.6, 23.6]) buttress(k, sideOf(TOWER, 'W').w, s, s + 1, [[9, 0.5], [18.2, 0.45], [20.9, 0.03]], WALL);
  // chimney on the west side
  k.box('stone', -13.4, -11.8, 9, 26.4, -13.2, -11, 0x9c8465, 'b'); if (!far) { k.box('stone', -13.55, -11.65, 25.2, 25.5, -13.35, -10.85, TRIM, ''); k.box('stone', -13.5, -11.7, 26.4, 26.55, -13.3, -10.9, IRON, ''); }
}

function club(k: HallKit): void {
  const far = k.detail === 2, face = { frame: SASH, blinds: 0.3, blindColor: 0xcfc8b8 };
  layRoof(k, WINGS, envelope(WINGS), { color: TILE, lay: 'shingle', pitch: 0.38, fascia: 0.2, fasciaColor: 0x7c5444, soffitColor: 0x6a5140 });
  tower(k);
  walls(k, LIFT, WINGS, { y0: 10, color: WALL, face, skip: 'W', on: far ? {} : { E: (f, l) => rooms(f, [l / 2], [15, 18, 24.3]), S: (f, l) => rooms(f, [l - 1.4], [24.3], 0.8) } });
  walls(k, STUB, WINGS, { y0: -0.5, color: WALL, face, on: far ? {} : { N: (f, l) => rooms(f, [l / 2], [5, ...SILLS, 21]), E: (f, l) => rooms(f, [l / 2], [5, ...SILLS, 21]), W: (f, l) => rooms(f, [l / 2], [5, ...SILLS, 21]) } });
  for (const [b, y, p] of FLATS) {
    const front = b[3] > 16;
    walls(k, b, [], {
      y0: -2.2, y1: p, color: WALL, face, on: {
        S: (f, l) => { // the east wing on Durant Avenue: a blind arch beside the tower, small windows, round heads above
          if (!front) { if (!far && l > 5) rooms(f, [l * 0.25, l * 0.75], [2, 5.6]); return; }
          f.open({ s0: 1.4, s1: 4.2, y0: -0.4, y1: 3.9, arch: true, fill: 'blind', depth: 0.3 });
          for (const s of [7.8, 11.7, 15.6, 19.5]) { f.open({ s0: s - 0.32, s1: s + 0.32, y0: 0.7, y1: 2.9, depth: 0.35 }); f.open({ s0: s - 0.28, s1: s + 0.28, y0: 3.3, y1: 3.95, arch: true, depth: 0.35 }); }
          for (const s of [2.8, 6.2, 9, 11.8, 14.6, 17.4, 20.2]) f.open({ s0: s - 0.5, s1: s + 0.5, y0: 7.3, y1: 8.8, panes: [2, 2], depth: 0.25 });
          f.then((w) => { corbelTable(k, w, 0.6, l - 0.6, 6, 0.95, 0.16, TRIM); if (!far) ivy(k, w, 1.5, 4.1, -0.6, 3.6, (s, h) => 1.25 - Math.abs(s - 2.8) * 0.4 - Math.max(0, h - 2) * 0.3, 0x55703a); });
        },
        E: (f, l) => { const n = Math.max(1, Math.round(l / 3.2)), at = Array.from({ length: n }, (_, i) => ((i + 0.5) * l) / n); for (const s of at) for (const h of y > 13 ? [2.2, 5.6, 9.4] : [2.2, 6.4]) f.open({ s0: s - 0.6, s1: s + 0.6, y0: h, y1: h + 1.7, panes: [2, 2], depth: 0.22 }); },
        N: (f, l) => { if (far) return; const n = Math.max(1, Math.round(l / 3.4)); rooms(f, Array.from({ length: n }, (_, i) => ((i + 0.5) * l) / n), y > 13 ? [2.2, 5.6, 9.4] : [2.2, 6.4]); },
        W: (f, l) => { if (b[0] < -20 && !far) rooms(f, [l * 0.25, l * 0.75], [1, 4.4, 7.2]); },
      },
    });
    slab(k, [b[0] + 0.3, b[1] - 0.3, b[2] + 0.3, b[3] - 0.3], y, 0, 0.1, FLAT, FLAT);
    if (!far) for (const s of ['S', 'E', 'N', 'W'] as const) { const q = sideOf(b, s); k.wbox('stone', q.w, 0, q.len, p - 0.16, p + 0.04, -0.32, 0.06, TRIM, 'b'); }
  }
  walls(k, COURT, WINGS, { y0: -0.5, color: WALL, face, skip: 'NS', on: { E: (f, l) => { for (let i = 0; i < 4; i++) pair(f, ((i + 0.5) * l) / 4, 2, 5.6); }, W: (f, l) => { if (!far) for (let i = 0; i < 4; i++) pair(f, ((i + 0.5) * l) / 4, 1.4, 5); } } });
  // west wing: gable, upper rooms set back behind a terrace with red awnings, tall pairs of lights below
  walls(k, WEST, WINGS, {
    y0: -2.2, color: WALL, face, skip: 'E', on: {
      S: (f) => { for (const s of [4.9, 8.4, 11]) f.open({ s0: s - 0.65, s1: s + 0.65, y0: 6.75, y1: 9, panes: [2, 3], depth: 0.2, fill: 'window' }); f.open({ s0: 1.9, s1: 2.4, y0: 7.2, y1: 8.6, depth: 0.2 }); f.then((w) => { if (!far) for (const s of [4.9, 8.4, 11]) awning(k, w, s - 0.85, s + 0.85, 9.3, 0.95, 0.95, RED); }); },
      W: (f, l) => { if (!far) { rooms(f, [l - 2], [2.4, 6.9], 0.8); } },
    },
  });
  walls(k, PORCH, [], { y0: -2.4, y1: 6.9, color: WALL, face, skip: 'NE', on: { S: (f) => { for (const c of [4.3, 7.4, 10.5]) pair(f, c, 0, 3.6); f.open({ s0: 0.8, s1: 1.9, y0: -1.9, y1: 0.5, fill: 'door', doorColor: 0x2b2b2b }); f.then((w) => { corbelTable(k, w, 3, 12, 5.9, 0.85, 0.16, TRIM); if (!far) bars(k, w, arc(1.4, 3.3, 0.36, 0, 360, 10), 0.08, 0, 0.06, TRIM); }); } } });
  slab(k, [PORCH[0] + 0.25, PORCH[1], PORCH[2], PORCH[3] - 0.25], 6.2, 0, 0.1, FLAT, FLAT);
  // bell-cote of the chimney over the west gable
  k.box('stone', -24, -22.7, 10.5, 13.3, 11.4, 12.9, WALL, 'b'); if (!far) { const q: Box = [-24.25, -22.45, 11.15, 13.15]; const r: Wing[] = [{ poly: rect(...q), planes: [pN(q[2], 13.2, 0.45), pS(q[3], 13.2, 0.45)] }]; layRoof(k, r, envelope(r), { color: TILE, lay: 'flat', fascia: 0.12 }); k.box('stone', -24.04, -23.9, 12.2, 12.9, 11.8, 12.5, IRON, 'b'); }
}

/** The front garden of the photograph: sidewalk, brick at the door, shrubs at the foot of the walls; trees hide this ground from above. */
const SHRUBS: [u: number, v: number, r: number, squash: number, color: number][] = [
  [-21, 19.6, 0.95, 1.1, 0x66803f], [-19.8, 19.4, 1.2, 1, 0x4c6a38], [-18.4, 19.5, 1.05, 1, 0x587540], [-17.2, 19.5, 0.8, 1, 0x4c6a38], [-13, 19.5, 0.75, 1.8, 0x7d8f45], [-9.9, 20, 0.7, 0.95, 0x8a9a4c], [-8.8, 20, 0.72, 0.95, 0x8a9a4c],
  [-7.2, 20, 0.8, 1.05, 0x9ba57a], [-2.1, 20, 0.6, 2.2, 0x62784f], [-1, 20.2, 0.5, 2.3, 0x97a268], [0.3, 20, 0.7, 0.8, 0x4c6a38], [6.6, 17.6, 0.95, 0.9, 0x4a6336], [5.4, 18.4, 0.7, 0.8, 0x587540], [10.6, 17.5, 0.9, 1, 0x43592f], [14.2, 17.6, 0.85, 0.9, 0x4a6336], [18, 17.5, 0.9, 1, 0x43592f], [21.6, 17.8, 1, 1, 0x4a6336],
];
const WALK: Box = [-17.6, 23, 20.9, 23.2], STEP: Box = [-6.7, -2.9, 18.9, 20.9];
function garden(k: HallKit, ground: (u: number, v: number) => number): void {
  const step = k.detail ? 2.6 : 1.3, off = k.detail ? 0.06 : 0.035;
  k.drape(ground, ...WALK, off, 0xa8a59d, step); k.drape(ground, ...STEP, off, 0x9a6350, step);
  if (k.detail) { if (k.detail === 1) for (const [u, v, r, q, c] of SHRUBS) if (r > 0.75) k.bush(u, v, ground(u, v) + r * q * 0.8, r * 1.1, c, q, 2); return; }
  for (let u = WALK[0] + 1.5; u < WALK[1]; u += 1.5) k.drape(ground, u - 0.012, u + 0.012, WALK[2], WALK[3], off + 0.004, 0x85827a, 1.2);
  for (const [u, v, r, q, c] of SHRUBS) leaves(k, u, v, ground(u, v) + r * q * 0.8, r, c, q);
  for (let u = -16.6; u < -10.4; u += 0.42) k.box('stone', u, u + 0.2, ground(u, 20.7) - 0.1, ground(u, 20.7) + 0.42, 20.62, 20.78, TRIM, 'b'); // low balustrade
  for (let u = -16.6; u < -10.5; u += 1.26) k.box('stone', u, u + 1.26, ground(u + 0.6, 20.7) + 0.4, ground(u + 0.6, 20.7) + 0.54, 20.58, 20.82, TRIM, '');
}

const at = (u: number, h: number, v: number): V3 => { const [x, z] = F.xz(u, v); return [x, BASE + h, z]; };
function build(ctx: LandmarkCtx) {
  const k0 = new HallKit(F, 0), s = new Solids(ctx, k0), walk = new HallKit(F, 0);
  for (const b of [TOWER, WEST, LIFT, STUB, COURT]) s.box(...b, -2.4, b === TOWER ? 23 : b === LIFT ? 26.9 : b === STUB ? 24.4 : b === WEST ? 10.8 : 9);
  for (const [b, y] of FLATS) s.box(...b, -2.4, y);
  s.box(...PORCH, -2.4, 6.2); s.box(-13.4, -11.8, -13.2, -11, 9, 26.4);
  roofSolids({ prism: () => undefined } as unknown as Solids, walk, WINGS, envelope(WINGS), 0); s.walk(walk, 'city club roofs');
  const [x, , z] = at(-5, 0, 20.2); ctx.addLamp(x, BASE + 4.4, z, { intensity: 0.9 });
  const ground = (u: number, v: number) => ctx.heightAt(...F.xz(u, v)) - BASE;
  for (const [u, v, r, q] of SHRUBS) if (r > 0.7) { const g = ground(u, v); s.box(u - r * 0.6, u + r * 0.6, v - r * 0.6, v + r * 0.6, g - 0.2, g + r * q * 1.5); }
  return buildLevels('berkeley-city-club', F, 36, hallMaterials(ctx), (k) => { club(k); if (k.detail < 2) garden(k, ground); }, 80, 240);
}

const cityClub: Landmark = {
  id: 'berkeley-city-club',
  name: 'Berkeley City Club',
  replaces: ['r4183940'],
  clearShops: true,
  views: [
    { name: 'Durant Avenue from the south-west', pos: at(-41, 0.5, 45), target: at(-9, 10.5, 12) },
    { name: 'Entrance', pos: at(-4.5, 1, 37), target: at(-5, 7, 18) },
    { name: 'Roofs from the south-east', pos: at(48, 46, 52), target: at(0, 10, 0) },
  ],
  build,
};
export default cityClub;
