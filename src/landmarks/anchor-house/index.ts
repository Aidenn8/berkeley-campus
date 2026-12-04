/**
 * Helen Diller Anchor House (Morris Adjmi Architects, 2024), housing for transfer students at Oxford and University: shops in
 * dark brick, two floors of dark brick with an open porch on the corner, nine floors in a grid of light brick filled with
 * grey metal, two floors of dark metal with open corner terraces, all round a court on level 2.
 *
 * Evidence
 * - Outline and court: OSM w1024370045 and the floor plans for the Regents (July 2021, item F5, attachment 3).
 * - Heights: the roof edge is 170 ft 6 in over the corner of Oxford and University, 161 ft 11 in over Berkeley Way (east
 *   elevation, same paper); floors, brick bands and windows scaled on the campus photo square to Oxford Street, which also
 *   gives the bays: five, the terraces, five. Seven bays on University Avenue by the photo in Berkeleyside (September 2026).
 * - Colours: those two photos by day and by night and the sheet of materials in the same paper.
 * Approximate: the fronts on Walnut Street and Berkeley Way (plans only, same bays), the shops, the court's planting, the
 * screens on the roof (outline from the elevations). Nothing is modelled inside.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, hash, lettering, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { edges, offset, plant } from '../north/flat';
import { tint } from '../north/parts';
import { along, guard, lites, tuft } from '../newer/parts';

const BASE = 64.5, F = new Frame(-772.36, -83.4, (-9.8 * Math.PI) / 180, BASE);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const NE: UV = [26.36, -37.52], NW: UV = [-24.24, -38.2], SW: UV = [-24.06, 38.07], SE: UV = [21.9, 37.75];
const CN: UV[] = [[-8.89, -22.63], [10.08, -22.54], [7.29, 22.54], [-8.64, 22.39]]; // the court: nw, ne, se, sw
const RING: UV[] = [SW, SE, NE, NW];
const ROOF = 50.7, CROWN = 43.3, LIGHT = 13.3, FLOOR2 = 6.35, HEAD = 5.2, DECK = 6.5;
/** Openings of three floors in the light brick, bottom and top. */
const OPEN: [number, number][] = [[14.05, 22.65], [23.6, 32.25], [33.25, 42.1]];
const BRICK = 0xaba297, DARKBRICK = 0x3f3a3d, METAL = 0x757e86, DARKMETAL = 0x4d555c, SASH = 0x596168, BAR = 0x83898c, BRONZE = 0x8a7660, WOOD = 0xb07f52, PALE = 0x777c7f, ROOFING = 0xb9b8b3;
const PIER = 1.0;

type Range = [number, number];
interface Side { w: WallRef; len: number; b: number[]; terrace: number; crown: Range[]; porch: Range | null; entry?: boolean }
const side = (a: UV, c: UV, n: number, o: Partial<Side> = {}): Side => {
  const { w, len } = wallAB(a, c), T = o.terrace ?? -1, u = len / (n + (T >= 0 ? 1.84 : 0)), b = [0];
  for (let i = 0; i < n + (T >= 0 ? 1 : 0); i++) b.push(b[i] + (i === T ? 1.84 * u : u));
  return { w, len, b, terrace: T, crown: [], porch: null, ...o };
};
const SOUTH = side(SW, SE, 7), UE = SOUTH.len / 7;
SOUTH.crown = [[SOUTH.len - 2 * UE, SOUTH.len]]; SOUTH.porch = [SOUTH.len - 3 * UE, SOUTH.len];
const EAST = side(SE, NE, 10, { terrace: 5, entry: true }); EAST.crown = [[0, EAST.b[2]]]; EAST.porch = [0, EAST.b[3] - 1.0];
const NORTH = side(NE, NW, 8); NORTH.crown = [[NORTH.len - 9.5, NORTH.len]];
const WEST = side(NW, SW, 10, { terrace: 5 }); WEST.crown = [[0, 9.6]];
const SIDES = [SOUTH, EAST, NORTH, WEST];
/** Shops by OpenStreetMap (December 2026), plain letters on the grey band. */
const SIGNS: [Side, number, string][] = [[SOUTH, 0, 'SHAKE SHACK'], [SOUTH, 1, 'PALMETTO'], [SOUTH, 6, 'SIGHTGLASS'], [EAST, 0, 'SIGHTGLASS'], [EAST, 1, 'CAL STUDENT STORE']];
const within = (r: Range | null | undefined, a: number, b: number): boolean => !!r && (a + b) / 2 > r[0] && (a + b) / 2 < r[1];

/** A window with a grey frame and its bars (`cols` by `rows` panes), a thin hood over it or none. */
function pane(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number, out: number, hood = true, cols = 2, rows = 2): void {
  const c = cols > 2 ? BAR : SASH, t = cols > 2 ? 0.06 : 0.1, b = cols > 2 ? 0.022 : 0.035;
  if (k.detail === 2) { k.panel('glass', w, s0 + 0.06, s1 - 0.06, y0 + 0.06, y1 - 0.06, out + 0.04, 0xffffff, 1, { s0, y0 }); return; }
  k.panel('stone', w, s0, s1, y0, y1, out + 0.02, c); k.panel('glass', w, s0 + t, s1 - t, y0 + t, y1 - t, out + 0.04, 0xffffff, 1, { s0, y0 });
  if (k.detail === 1) { // one cross, a little wider
    const m = (s0 + s1) / 2, h = y0 + (y1 - y0) * 0.52;
    k.panel('stone', w, m - 0.05, m + 0.05, y0 + t, y1 - t, out + 0.06, c); k.panel('stone', w, s0 + t, s1 - t, h - 0.05, h + 0.05, out + 0.06, c);
    return;
  }
  for (let i = 1; i < cols; i++) { const m = s0 + ((s1 - s0) * i) / cols; k.panel('stone', w, m - b, m + b, y0 + t, y1 - t, out + 0.055, c); }
  for (let i = 1; i < rows; i++) { const h = y0 + (y1 - y0) * (rows === 2 ? 0.52 : i / rows); k.panel('stone', w, s0 + t, s1 - t, h - b, h + b, out + 0.055, c); }
  if (hood) k.wbox('stone', w, s0 - 0.06, s1 + 0.06, y1 - 0.02, y1 + 0.1, out, out + 0.36, tint(METAL, 0.8), 'tek');
}

/** Open box in a wall: floor, ceiling, sides and back. */
function niche(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number, d: number, c: { side: number; back: number; floor: number; ceil: number }): void {
  const P = (s: number, o: number, y: number): V3 => { const [u, v] = along(w, s, o); return [u, y, v]; };
  k.quad('stone', P(s0, -d, y0), P(s1, -d, y0), P(s1, -d, y1), P(s0, -d, y1), c.back);
  k.quad('stone', P(s0, 0, y0), P(s0, -d, y0), P(s0, -d, y1), P(s0, 0, y1), c.side, 0.95); k.quad('stone', P(s1, -d, y0), P(s1, 0, y0), P(s1, 0, y1), P(s1, -d, y1), c.side, 0.95);
  k.upPoly('stone', [P(s0, 0, y0), P(s1, 0, y0), P(s1, -d, y0), P(s0, -d, y0)], c.floor); k.quad('stone', P(s0, -d, y1), P(s1, -d, y1), P(s1, 0, y1), P(s0, 0, y1), c.ceil);
}

/** Terrace over the entrance: tall fins, warm glass behind, planters at the ends, glass rail. */
function loggia(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number): void {
  if (k.detail === 2) { k.panel('stone', w, s0, s1, y0, y1, -0.4, 0x77695a); k.alwaysLit = 'mixed'; k.panel('glass', w, s0 + 3, s1 - 3, y0, y1 - 1.5, -0.35, 0xffffff); k.alwaysLit = false; return; }
  const d = 2.4, m = (s0 + s1) / 2;
  niche(k, w, s0, s1, y0, y1, d, { side: BRICK, back: BRICK, floor: 0x8d8a86, ceil: WOOD });
  lites(k, [0, 1, 2, 3, 4].map((i) => along(w, m - 2.3 + i * 1.15, -d + 0.08)), y0, y1 - 1.2, { frame: 0x8d9092, lit: 'mixed', rows: [0.36, 0.72], deep: 0 });
  for (const s of [m - 2.6, m, m + 2.6]) k.wbox('stone', w, s - 0.22, s + 0.22, y0, y1, -0.7, -0.05, METAL, 'bt');
  k.panel('stone', w, s0, s1, y0 + 0.98, y0 + 1.04, -0.06, 0xb9bdbf);
  if (k.detail === 0) { k.panel('stone', w, s0, s1, y0, y0 + 0.14, -0.05, DARKMETAL); for (const s of [s0 + 0.8, s1 - 0.8]) { const [u, v] = along(w, s, -0.8); k.box('stone', u - 0.5, u + 0.5, y0, y0 + 0.55, v - 0.5, v + 0.5, 0x6b6460, 'b'); for (let i = 0; i < 3; i++) tuft(k, u + 0.25 * Math.cos(i * 2), y0 + 0.55, v + 0.25 * Math.sin(i * 2), 0.8, i % 2 ? 0x5f8040 : 0x7a9350, 4); } }
}

function front(k: HallKit, e: Side, g: (u: number, v: number) => number): void {
  const { w, b, len } = e, n = b.length - 1, near = k.detail === 0, far = k.detail === 2;
  const ground = (s: number) => { const [u, v] = along(w, s, 0.6); return g(u, v); };
  // ---- light brick: piers and bands before the metal
  for (let i = 0; i <= n; i++) { const a = i === 0 ? 0 : b[i] - PIER / 2, c = i === n ? len : b[i] + PIER / 2; k.wbox('stone', w, a, i === 0 ? 1.1 : i === n ? len : c, LIGHT, CROWN, -0.42, 0, BRICK, 'kbt'); if (i === n) k.wbox('stone', w, len - 1.1, len, LIGHT, CROWN, -0.42, 0, BRICK, 'kbt'); }
  for (const [y0, y1] of [[LIGHT, OPEN[0][0]], [OPEN[0][1], OPEN[1][0]], [OPEN[1][1], OPEN[2][0]], [OPEN[2][1], CROWN]]) k.wbox('stone', w, 0, len, y0, y1, -0.42, 0.0, BRICK, 'ek');
  if (near) for (const y of [23.1, 32.75, 42.7]) k.panel('stone', w, 0, len, y - 0.02, y + 0.02, 0.01, BRICK, 0.72);
  for (let i = 0; i < n; i++) {
    const a = b[i] + (i === 0 ? 1.1 : PIER / 2), c = b[i + 1] - (i === n - 1 ? 1.1 : PIER / 2), m = (a + c) / 2, q = (c - a - 0.5) / 2 - 0.16;
    for (const [y0, y1] of OPEN) {
      if (i === e.terrace) { loggia(k, w, a, c, y0, y1); continue; }
      k.panel('stone', w, a, c, y0, y1, -0.4, METAL);
      const h = (y1 - y0 - 2.0) / 3; // three windows, strips of metal 1 m high between
      for (let r = 0; r < 3; r++) {
        const p = y0 + 0.05 + r * (h + 0.95);
        if (far) k.panel('glass', w, a + 0.2, c - 0.2, p, p + h, -0.36, 0xffffff, 1, { s0: a, y0: p });
        else for (const x of [m - 0.25 - q, m + 0.25]) pane(k, w, x, x + q, p, p + h, -0.38);
      }
      if (near) { k.wbox('stone', w, m - 0.16, m + 0.16, y0, y1, -0.4, -0.28, METAL, 'kbt'); }
    }
  }
  // ---- dark metal crown: posts at every window
  const half: Range[] = [];
  for (let i = 0; i < n; i++) if (i === e.terrace) half.push([b[i], b[i + 1]]); else half.push([b[i], (b[i] + b[i + 1]) / 2], [(b[i] + b[i + 1]) / 2, b[i + 1]]);
  const T: Range | null = e.terrace >= 0 ? [b[e.terrace], b[e.terrace + 1]] : null;
  for (const [a, c] of half) {
    if (e.crown.some((r) => within(r, a, c))) continue;
    if (within(T, a, c)) { loggia(k, w, a + 0.4, c - 0.4, CROWN + 0.45, ROOF - 1.4); continue; }
    k.panel('stone', w, a, c, CROWN, ROOF - 1.35, -0.3, DARKMETAL);
    for (const y of [43.75, 46.75]) pane(k, w, a + 0.48, c - 0.48, y, y + 2.3, -0.28, near);
    if (!far) k.wbox('stone', w, a - 0.17, a + 0.17, CROWN, ROOF - 1.35, -0.3, 0.05, DARKMETAL, 'kbt');
  }
  if (!far && !e.crown.some((r) => r[1] >= len)) k.wbox('stone', w, len - 0.3, len, CROWN, ROOF - 1.35, -0.3, 0.05, DARKMETAL, 'kbt');
  k.wbox('stone', w, 0, len, CROWN - 0.05, CROWN + 0.42, -0.35, 0.12, DARKMETAL, 'ek');
  // ---- dark brick: two floors over the shops
  const open = e.porch, B0 = LIGHT - 1.2;
  k.wbox('stone', w, -0.1, len + 0.1, B0, LIGHT, 0, 0.12, DARKBRICK, 'k'); if (near) for (const y of [12.45, 12.75, 13.05]) k.panel('stone', w, 0, len, y, y + 0.04, 0.13, DARKBRICK, 0.6);
  const door: Range | null = e.entry ? [b[e.terrace] + 0.36, b[e.terrace + 1] - 0.36] : null, lo = open && open[0] <= 0 ? open[1] : 0, hi = open && open[0] > 0 ? open[0] : len;
  for (const [a, c, h] of door ? [[lo, door[0], HEAD], [door[0], door[1], 8.74], [door[1], hi, HEAD]] : [[lo, hi, HEAD]]) { k.panel('stone', w, a, c, h, B0, 0, DARKBRICK); if (near) for (let y = HEAD + 0.6; y < B0; y += 0.6) if (y > h) k.panel('stone', w, a, c, y, y + 0.03, 0.006, DARKBRICK, 0.82); }
  if (open) k.panel('stone', w, open[0], open[1], HEAD, FLOOR2, 0, DARKBRICK);
  for (const [a, c] of half.flatMap(([a, c]) => (within(T, a, c) ? ([0, 1, 2, 3].map((i) => [a + ((c - a) * i) / 4, a + ((c - a) * (i + 1)) / 4]) as Range[]) : [[a, c] as Range]))) {
    if (within(open, a, c)) continue;
    const m = (a + c) / 2, q = Math.min(1.08, (c - a) / 2 - 0.35);
    for (const y of [6.6, 9.7]) if (!(e.entry && within(T, a, c) && y < 9)) pane(k, w, m - q, m + q, y, y + 2.2, 0, false, 3, 4);
  }
  // ---- shops between dark piers
  for (let i = 0; i < n; i++) {
    const a = b[i] + 0.68, c = b[i + 1] - 0.68, lo = Math.min(ground(a), ground(c)) - 0.5;
    if (i === e.terrace && e.entry) { entrance(k, w, b[i] + 0.35, b[i + 1] - 0.35, lo); continue; }
    const hi = Math.max(ground(a), ground(c)), plain = (e === NORTH && i > 1 && i < 5) || (e === WEST && i > 1 && i < 5);
    k.panel('stone', w, a, c, lo, HEAD, -0.3, plain ? tint(PALE, 0.7) : PALE);
    if (near) { k.wbox('stone', w, a, c, HEAD - 0.1, HEAD, -0.3, 0, DARKBRICK, 'ekt'); for (let y = 4.45; y < HEAD - 0.12; y += 0.14) k.panel('stone', w, a + 0.1, c - 0.1, y, y + 0.06, -0.285, PALE, 0.72); }
    if (plain) { if (near) for (let y = hi + 0.5; y < 4.3; y += 0.35) k.panel('stone', w, a + 0.1, c - 0.1, y, y + 0.05, -0.28, DARKMETAL); continue; }
    // louvres, two rows of small panes, the sign band, then the shop window with its door in the middle
    const y0 = Math.max(2.75, hi + 0.5), m = Math.round((c - a) / 0.62);
    if (y0 < 4) { k.panel('glass', w, a + 0.1, c - 0.1, y0, 4.35, -0.27, 0xffffff); if (near) { for (let j = 1; j < m; j++) { const s = a + ((c - a) * j) / m; k.panel('stone', w, s - 0.025, s + 0.025, y0, 4.35, -0.26, PALE, 1.08); } if (y0 < 3.2) k.panel('stone', w, a + 0.1, c - 0.1, 3.52, 3.57, -0.26, PALE, 1.08); } }
    const sill = hi + 0.4, sc = (a + c) / 2;
    if (sill > 1.2) continue;
    k.alwaysLit = 'mixed'; k.panel('glass', w, a + 0.1, c - 0.1, sill, 1.85, -0.27, 0xffffff); k.alwaysLit = false;
    if (!near) continue;
    const g = ground(sc) + 0.02;
    k.alwaysLit = 'mixed'; k.panel('glass', w, sc - 0.95, sc + 0.95, g, 1.85, -0.265, 0xffffff); k.alwaysLit = false;
    for (const s of [sc - 0.98, sc, sc + 0.98]) k.panel('stone', w, s - 0.05, s + 0.05, g, 1.85, -0.255, SASH);
    k.panel('stone', w, sc - 0.98, sc + 0.98, g + 2.25, g + 2.33, -0.255, SASH);
    for (const s of [(a + sc - 0.98) / 2, (c + sc + 0.98) / 2]) k.panel('stone', w, s - 0.03, s + 0.03, sill, 1.85, -0.255, SASH);
    const t = SIGNS.find(([q, z]) => q === e && z === i); if (t) lettering(k, w, sc, 2.14, t[2], Math.min(0.34, (c - a - 0.7) / (0.84 * t[2].length)), 0xe8e8e4, -0.28, 0.13);
  }
  for (let i = 0; i <= n; i++) {
    const a = i === 0 ? 0 : b[i] - 0.68, c = i === n ? len : b[i] + 0.68, lo = Math.min(ground(Math.max(0.1, a)), ground(Math.min(len - 0.1, c))) - 0.6;
    k.wbox('stone', w, i === 0 ? 0 : a, i === n ? len : c, lo, HEAD, -0.3, 0, DARKBRICK, 'kbt');
    if (near) { const s = (a + c) / 2, y = ground(Math.min(len - 0.1, Math.max(0.1, s))) + 2.6; k.wbox('stone', w, s - 0.12, s + 0.12, y - 0.3, y + 0.3, 0, 0.16, DARKMETAL, 'k'); k.alwaysLit = true; k.panel('glass', w, s - 0.1, s + 0.1, y - 0.34, y - 0.3, 0.17, 0xffffff); k.panel('glass', w, s - 0.07, s + 0.07, y - 0.9, y - 0.3, 0.015, 0xffffff); k.alwaysLit = false; }
  }
}

/** Entrance on Oxford Street: bronze frame over two floors, lit screen of slats, doors under it. */
function entrance(k: HallKit, w: WallRef, s0: number, s1: number, lo: number): void {
  const top = 8.75, d = 1.6, t = 0.5;
  for (const [a, c] of [[s0, s0 + t], [s1 - t, s1]]) k.wbox('stone', w, a, c, lo, top, -d, 0.3, BRONZE, 'kb');
  k.wbox('stone', w, s0, s1, top - t, top, -d, 0.3, BRONZE, 'k');
  niche(k, w, s0 + t, s1 - t, lo, top - t, d, { side: BRONZE, back: 0x6d5b48, floor: 0x8d8a86, ceil: WOOD });
  k.alwaysLit = true; k.panel('glass', w, s0 + 0.9, s1 - 0.9, 3.7, top - t - 0.25, -d + 0.04, 0xffffff); k.panel('glass', w, s0 + 2.2, s1 - 2.2, 0.1, 2.7, -d + 0.04, 0xffffff); k.alwaysLit = false;
  k.wbox('stone', w, s0 + t, s1 - t, 2.85, 3.5, -d, -0.2, 0x4d4338, 'k');
  if (k.detail > 0) return;
  for (let s = s0 + 0.95; s < s1 - 0.9; s += 0.3) k.wbox('stone', w, s, s + 0.07, 3.6, top - t - 0.1, -d + 0.05, -d + 0.22, 0x8a6b4a, 'kbt');
  for (let j = 0; j <= 6; j++) { const s = s0 + 2.2 + ((s1 - s0 - 4.4) * j) / 6; k.panel('stone', w, s - 0.05, s + 0.05, 0, 2.75, -d + 0.07, SASH); }
  lettering(k, w, (s0 + s1) / 2, 3.04, 'HELEN DILLER ANCHOR HOUSE', 0.26, 0xe6d9c2, -0.18, 0.14);
}

const at = (s: Side, t: number, d: number): UV => along(s.w, t, -d);

/** The open corners: porch on levels 2 and 3, terraces under the roof. */
function corners(k: HallKit): void {
  const near = k.detail === 0, far = k.detail === 2;
  const wall = (a: UV, b: UV, y0: number, y1: number, c: number, glass: boolean): void => {
    const { w, len } = wallAB(b, a); k.panel('stone', w, 0, len, y0, y1, 0, c);
    if (!glass) { if (!far) for (let s = 1.2; s + 2.2 < len; s += 3.3) pane(k, w, s, s + 2.1, y0 + 0.6, y0 + 3.4, 0, false); return; }
    const n = Math.max(1, Math.round(len / 1.9)); lites(k, far ? [a, b] : Array.from({ length: n + 1 }, (_, i) => along(w, (len * i) / n, 0.12)), y0 + 0.1, y1 - 0.6, { frame: SASH, lit: 'mixed', rows: [0.2, 0.4, 0.6, 0.8] });
  };
  // porch
  const P = [SE, at(EAST, EAST.porch![1], 0), at(EAST, EAST.porch![1], 12.0), [9.4, 23.2] as UV, at(SOUTH, SOUTH.porch![0], 12.0), at(SOUTH, SOUTH.porch![0], 0)];
  k.hpoly('stone', P, [], FLOOR2 + 0.02, 0x8b8580); k.hpoly('stone', P, [], LIGHT - 1.2, WOOD, true);
  for (let i = 1; i < 5; i++) wall(P[i], P[i + 1], FLOOR2, LIGHT - 1.2, i === 1 || i === 4 ? DARKBRICK : 0x5b4a3c, i !== 1 && i !== 4);
  const posts: UV[] = [at(SOUTH, SOUTH.len - 0.75, 0.75), ...[1, 2].map((i) => at(SOUTH, SOUTH.len - i * UE, 0.75)), ...[1, 2].map((i) => at(EAST, EAST.b[i], 0.75))];
  for (const [u, v] of posts) k.column('stone', u, v, FLOOR2, LIGHT - 1.15, 0.62, 0.62, DARKBRICK, near ? 16 : 8);
  if (!far) for (const [x, y] of [[10.5, 30], [16, 24.5]] as const) k.column('stone', x, y, FLOOR2, LIGHT - 1.15, 0.42, 0.42, 0x958f84, 10);
  const rail = (s: Side, r: Range, y: number): void => { if (far) return; k.panel('stone', s.w, r[0], r[1], y + 1.04, y + 1.09, -0.1, 0x9ca2a5); k.panel('stone', s.w, r[0], r[1], y + 1.04, y + 1.09, -0.16, 0x9ca2a5); if (near) for (let t = r[0] + 0.3; t < r[1]; t += 1.5) k.wbox('stone', s.w, t, t + 0.04, y, y + 1.05, -0.16, -0.1, 0x9ca2a5, 'bt'); };
  rail(SOUTH, SOUTH.porch!, FLOOR2); rail(EAST, EAST.porch!, FLOOR2);
  if (near) for (let i = 0; i < 7; i++) { const [u, v] = at(i < 4 ? SOUTH : EAST, i < 4 ? SOUTH.len - 3 - i * 4 : 4 + (i - 4) * 4.5, 1.6); k.box('stone', u - 0.9, u + 0.9, FLOOR2, FLOOR2 + 0.5, v - 0.35, v + 0.35, 0x57504b, 'b'); for (let j = 0; j < 3; j++) tuft(k, u - 0.6 + j * 0.6, FLOOR2 + 0.5, v, 0.75, j % 2 ? 0x5f8040 : 0x78914f, 4); }
  // terraces on level 13
  for (const [a, ra, b, rb, post] of [[SOUTH, SOUTH.crown[0], EAST, EAST.crown[0], UE], [NORTH, NORTH.crown[0], WEST, WEST.crown[0], 4.75]] as const) {
    const da = ra[1] - ra[0], db = rb[1] - rb[0], c: UV = at(a, a.len, 0), q: UV[] = [c, at(b, db, 0), at(b, db, da - 0.3), at(a, ra[0], 0)], Y = CROWN + 0.4, y1 = ROOF - 1.35;
    k.hpoly('stone', q, [], Y, 0x99938a); k.hpoly('stone', q, [], y1, 0x5d5046, true);
    wall(q[1], q[2], Y, y1, BRICK, false); wall(q[2], q[3], Y, y1, BRICK, false);
    for (const p of [at(a, a.len - 0.7, 0.7), at(a, a.len - post, 0.7), at(b, post, 0.7)]) k.column('stone', p[0], p[1], Y, y1, 0.36, 0.36, DARKMETAL, near ? 14 : 6);
    rail(a, ra, Y); rail(b, rb, Y);
    if (near) for (let i = 0; i < 12; i++) { const s = ra[0] + 2 + i * ((da - 4) / 12), m = wallAB(at(a, s, 2.5), at(a, s, db - 3.5)); k.wbox('stone', m.w, 0, m.len, y1 - 0.35, y1 - 0.1, -0.06, 0.06, WOOD, 'ke'); }
  }
}

/** The court on level 2: windows in grey metal at the ends, brick with planted strips along the sides, an old-looking arcade to the south. */
function court(k: HallKit): void {
  const far = k.detail === 2, near = k.detail === 0, top = ROOF - 0.5, hole = CN.slice().reverse(), GREEN = 0x55743a;
  for (const e of edges(CN)) { // walls seen from inside
    const long = e.len > 30, n = Math.round(e.len / 2.95), p = e.len / n, strips: Range[] = long ? [[3 * p, 4.4 * p], [(n - 4.4) * p, (n - 3) * p]] : [];
    k.panel('stone', e.w, 0, e.len, DECK, LIGHT, 0, DARKBRICK, 1.15); k.panel('stone', e.w, 0, e.len, LIGHT, top, 0, METAL);
    if (long) k.panel('stone', e.w, 2 * p, e.len - 2 * p, LIGHT, top, 0.03, BRICK);
    if (!far) for (const [a, b] of strips) k.panel('stone', e.w, a, b, DECK + 0.6, 36, 0.06, GREEN);
    for (let y = 10.2, r = 0; y < top - 2; y += 3.28, r++) {
      if (far) { k.panel('glass', e.w, 0.8, e.len - 0.8, y, y + 1.9, 0.07, 0xffffff); continue; }
      for (let i = 0; i < n; i++) {
        const a = i * p + 0.55, b = (i + 1) * p - 0.55;
        if (near) pane(k, e.w, a, b, y, y + 1.95, 0.06, !long); else k.panel('glass', e.w, a, b, y, y + 1.95, 0.08, 0xffffff);
      }
      if (near && !long) k.panel('stone', e.w, 0, e.len, y - 0.72, y - 0.64, 0.02, METAL, 0.75);
    }
    if (near) for (const [a, b] of strips) for (let i = 0; i < 34; i++) { // leaves stand out from the wall
      const t = a + hash(i, e.i) * (b - a), y = DECK + 1 + hash(e.i, i) * 27, [u, v] = along(e.w, t, 0.1); k.sprig([u, y, v], [-e.w.dir[1], 0, e.w.dir[0]], 0.55 + 0.35 * hash(i, 3), i % 2 ? 0x6d8f45 : 0x4c6a35, i);
    }
  }
  k.hpoly('stone', hole, [], DECK, 0xa9988a);
  if (far) return;
  k.hpoly('stone', [[-6.6, -6], [0.5, 4], [2.5, 14], [-6.8, 14]], [], DECK + 0.05, 0x5f8c34);
  const { w, len } = wallAB([CN[2][0] + 0.2, CN[2][1] - 2.2], [CN[3][0] - 0.2, CN[3][1] - 2.2]), H = DECK + 5.6, RED = 0x8a5c4d;
  k.wbox('stone', w, 0, len, DECK, H, -0.5, 0, RED, 'kb'); k.panel('stone', w, 0, len, H - 0.14, H, 0.04, tint(RED, 0.7));
  for (const c of [0.17, 0.5, 0.83]) {
    const sc = len * c, r = 1.85, y = DECK + 2.6, ring = (q: number): V3[] => { const a: [number, number][] = [[sc + q, DECK], ...Array.from({ length: 11 }, (_, i): [number, number] => [sc + q * Math.cos((Math.PI * i) / 10), y + q * Math.sin((Math.PI * i) / 10)]), [sc - q, DECK]]; return a.map(([t, h]) => { const [u, v] = along(w, t, q > r ? 0.02 : 0.04); return [u, h, v]; }); };
    k.poly('stone', ring(r + 0.4), tint(RED, 0.84)); k.poly('stone', ring(r), 0x2d2a29);
  }
  for (const [u0, u1, v0, v1] of [[-7.4, -1.2, 15.2, 17.2], [1.2, 6.8, 14.6, 17.0], [-8.2, -6.4, -20, -6], [7.4, 9.2, -20, -4]]) {
    k.box('stone', u0, u1, DECK, DECK + 0.6, v0, v1, 0x7c5a42, 'b'); k.hpoly('stone', [[u0 + 0.1, v0 + 0.1], [u0 + 0.1, v1 - 0.1], [u1 - 0.1, v1 - 0.1], [u1 - 0.1, v0 + 0.1]].reverse() as UV[], [], DECK + 0.62, 0x55452f);
    if (near) for (let i = 0; i < 5; i++) k.bush(u0 + 0.6 + (u1 - u0 - 1.2) * hash(i, u0), v0 + 0.5 + (v1 - v0 - 1) * ((i + 0.5) / 5), DECK + 0.95, 0.75, i % 2 ? 0x4f7434 : 0x668a42);
  }
  for (const [u, v] of [[-5.2, 16.2], [4.4, 15.8], [-7.2, -12], [8.2, -10]] as const) k.littleTree(u, v, DECK + 0.6, 4.2, 1.3, 0x5d7c38, 0x75924a);
}

function roof(k: HallKit): void {
  const near = k.detail === 0, over = offset(RING, -0.7), inner = offset(RING, 0.5), hole = CN.slice();
  k.hpoly('stone', over, [offset(RING, 0.35).slice().reverse()], ROOF - 1.35, 0x3a3e42, true);
  for (const e of edges(over)) { k.panel('stone', e.w, 0, e.len, ROOF - 1.35, ROOF - 0.05, 0, DARKMETAL); if (near) { k.wbox('stone', e.w, 0, e.len, ROOF - 0.3, ROOF, 0, 0.12, DARKMETAL, 'k'); for (let s = 3.2; s < e.len; s += 3.2) k.panel('stone', e.w, s, s + 0.03, ROOF - 1.35, ROOF - 0.3, 0.01, DARKMETAL, 0.6); } }
  k.hpoly('stone', over, [inner.slice().reverse()], ROOF, 0x575c60); k.hpoly('stone', inner, [hole], ROOF - 0.3, ROOFING);
  for (const e of edges(CN)) k.wbox('stone', e.w, 0, e.len, ROOF - 0.6, ROOF + 0.4, -0.3, 0.02, 0x8a8d8e, 'e');
  for (const e of edges(inner)) k.panel('stone', { p0: along(e.w, e.len), dir: [-e.w.dir[0], -e.w.dir[1]] }, 0, e.len, ROOF - 0.3, ROOF, 0, 0x575c60);
  if (k.detail < 2) for (const e of edges(offset(RING, 1.6))) { const [a, b] = [e.a, e.b]; guard(k, [[a[0], ROOF - 0.3, a[1]], [b[0], ROOF - 0.3, b[1]]], 0xa9adaf, 1.1, near ? 1 : 0, 3); }
  // screens of ribbed metal round the plant, higher over the lifts
  for (const [u0, u1, v0, v1, h] of [[-20, -12.5, 1, 12, 3.3], [-16, -10.5, 3, 8, 6.7], [11, 18.5, -12, 3, 3.3], [11, 16.5, -2, 4, 6.7], [-19, -9, -33, -26, 3.3], [8, 18, -33, -25, 3.3], [-16, -8, 26, 33, 3.0], [3, 12, 26, 32, 2.4]] as const) plant(k, u0, u1, v0, v1, ROOF - 0.3, ROOF + h, 0xa8abab, 0);
  if (near) for (const [a, b] of [[[11, -12], [18.5, -12]], [[18.5, 3], [18.5, -12]]] as [UV, UV][]) { const { w, len } = wallAB(a, b); for (let s = 0.6; s < len; s += 0.6) k.panel('stone', w, s, s + 0.04, ROOF, ROOF + 3.3, 0.02, 0x8a8d8d); }
}

function make(k: HallKit, g: (u: number, v: number) => number): void {
  for (const s of SIDES) front(k, s, g);
  corners(k); court(k); roof(k);
}

const anchor: Landmark = {
  id: 'anchor-house',
  name: 'Anchor House',
  replaces: ['w1024370045'],
  clearShops: true,
  views: [
    { name: 'From Oxford and University', pos: at3(58, 2.2, 78), target: at3(8, 20, 20) },
    { name: 'Entrance on Oxford Street', pos: at3(60, 6, -2), target: at3(22, 19, 0) },
    { name: 'Over Crescent Lawn', pos: at3(110, 45, 95), target: at3(5, 22, 0) },
  ],
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('anchor-house', F, 46, hallMaterials(ctx), (k) => make(k, g), 55, 220), s = new Solids(ctx, new HallKit(F));
    s.prism(RING, -8, FLOOR2);
    const [a, b, c, d] = CN, S0 = at(SOUTH, SOUTH.porch![0], 0), S1 = at(SOUTH, SOUTH.porch![0], 12), E0 = at(EAST, EAST.porch![1], 0), E1 = at(EAST, EAST.porch![1], 12);
    s.prism([NW, SW, d, a], FLOOR2, ROOF); s.prism([NE, NW, a, b], FLOOR2, CROWN + 0.4); s.prism([SW, S0, S1, [S1[0], d[1]], d], FLOOR2, LIGHT); s.prism([E0, NE, b, [b[0], E1[1]], E1], FLOOR2, LIGHT);
    s.prism([SW, SE, c, d], LIGHT - 1.2, CROWN + 0.4); s.prism([SE, NE, b, c], LIGHT - 1.2, CROWN + 0.4);
    s.prism([SW, at(SOUTH, SOUTH.crown[0][0], 0), [at(SOUTH, SOUTH.crown[0][0], 0)[0], c[1]], d], CROWN, ROOF); s.prism([at(EAST, EAST.crown[0][1], 0), NE, b, [c[0] + 0.6, at(EAST, EAST.crown[0][1], 0)[1]]], CROWN, ROOF); s.prism([NE, at(NORTH, NORTH.crown[0][0], 0), a, b], CROWN, ROOF);
    s.prism([at(SOUTH, SOUTH.crown[0][0], 0), SE, at(EAST, EAST.crown[0][1], 0), c], ROOF - 1.35, ROOF);
    for (const [u, v] of [at(SOUTH, SOUTH.len - 0.75, 0.75), at(SOUTH, SOUTH.len - UE, 0.75), at(SOUTH, SOUTH.len - 2 * UE, 0.75), at(EAST, EAST.b[1], 0.75), at(EAST, EAST.b[2], 0.75)]) s.post(u, v, 0.62, FLOOR2, LIGHT);
    const lamp = (p: UV, h: number, i = 0.9) => ctx.addLamp(F.x(...p), BASE + h, F.z(...p), { intensity: i });
    // inside ceilings and piers: their glow shows, not the bulb
    lamp([13, 29], LIGHT - 1.05, 1.1); lamp([18, 24], LIGHT - 1.05); lamp(at(SOUTH, SOUTH.len - UE, 5), ROOF - 1.2);
    for (const t of [EAST.b[5] + 0.6, EAST.b[6] - 0.6]) lamp(at(EAST, t, 0.7), 3.2, 1.1);
    for (const t of [EAST.b[2], EAST.b[8]]) lamp(at(EAST, t, 0.15), 2.6); for (const t of [3 * UE, 6 * UE]) lamp(at(SOUTH, t, 0.15), 1.6);
    return lod;
  },
};
export default anchor;
