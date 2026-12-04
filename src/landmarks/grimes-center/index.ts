/**
 * Grimes Engineering Center (Skidmore, Owings & Merrill, 2025) on the old Bechtel Engineering Center between Davis and Evans:
 * a two-storey glass pavilion on a terrace, under a wide thin roof of white louvres that hangs on slim columns and pairs of
 * steel rods; under the terrace pale panels with wide windows, and to the south-west the tan concrete front of 1980 with
 * the name on it, the doors to the lower level and the stairs up to the plaza.
 *
 * Evidence
 * - Plan: site plan and level 3 in addendum 2 to the campus environmental report (2022), 0.0626 m to a unit by its dimension
 *   of 202 ft 6 in, laid on Davis, Evans and the Hearst Mining Building as the lidar has them. Plaza 335.0 ft, terrace 14 ft up.
 * - Heights, bays, panels, windows, rods, the concrete front and its letters: measured on Berkeleyside's photo of the south-west
 *   corner (September 2026), whose camera was solved from the plan (errors up to 6 cm on the front).
 * - Roof over the glass, its plant and the louvres on all four sides: satellite picture of March 2026.
 * - Sunken yard beside Evans: lidar (floor at 93.4 m, straight sides) and aerial picture.
 * Approximate: the yard's rail, the north side on Davis's terrace and the east front (plan only), the planting, tables. Nothing is modelled inside.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, hash, lettering, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { edges, plant } from '../north/flat';
import { flight, rect as box4, tint } from '../north/parts';
import { along, guard, lites, tube, tuft } from '../newer/parts';

const BASE = 102.1, F = new Frame(-29.87, -225.6, (-16.25 * Math.PI) / 180, BASE), S = 0.0626;
/** Units of the site plan (cut to 2532 wide) to metres in the frame: u east, v south. */
const X = (x: number): number => (x - 1202) * S, Y = (y: number): number => (y - 748) * S;
const M = (x: number, y: number): UV => [X(x), Y(y)];
/** Rectangle going round as walls need it: south side first, from west to east. */
const rect = (x0: number, x1: number, y0: number, y1: number): UV[] => box4(x0, x1, y0, y1).reverse();
const back = (a: UV, b: UV): { w: WallRef; len: number } => wallAB(b, a);
const at3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const T = 4.28, HEAD = 2.78, G1 = 8.15, G2 = 9.03, GT = 12.85, C0 = 13.22, C1 = 13.6, UP = 4.98, COURT = -4.4, SILL = -1.64, WALK = -0.76;
const PANEL = 0xafa8a2, BAND = 0xaca59f, WHITE = 0xd0cfcb, STEEL = 0x8d9391, TAN = 0x968d80, PAVE = 0x9b9893, WOOD = 0x9a6b45, DARK = 0x2c3230, GREEN = 0xb4cabf, DEEP = 0x8fa79b;
/** Edge of the terrace and the walls under it, clockwise from the south-west, seen from above. */
const DECK: UV[] = [M(760, 1016), M(1642, 1016), M(1642, 877), M(1682, 877), M(1682, 738), M(1727, 738), M(1727, 370), M(676, 370), M(676, 870), M(760, 870)];
const ROOF = [X(712), X(1692), Y(430), Y(1050)] as const, PAV = [X(812), X(1592), Y(485), Y(921)] as const;
const COLS = [0, 1, 2, 3, 4, 5, 6].map((i) => X(807 + 131 * i)), ROWS = [Y(485), Y(658), Y(833), Y(1010)];

/** Wall under the terrace: pale panels over wide dark windows with a steel hood. */
function lower(k: HallKit): void {
  const near = k.detail === 0, far = k.detail === 2;
  edges(DECK).forEach((e, n) => {
    const { w, len } = e, south = n === 0, blind = n === 6 || n === 3;
    k.panel('stone', w, 0, len, -1.8, T, 0, PANEL);
    if (near) { k.panel('stone', w, 0, len, 3.98, 4.0, 0.012, PANEL, 0.35); if (!blind) k.panel('stone', w, 0, len, HEAD - 0.02, HEAD, 0.012, PANEL, 0.35); }
    const j = 43.7 * S, c0 = south ? X(807) - X(760) : len / 2 - Math.floor(len / 2 / 8.2) * 8.2;
    if (near) for (let s = c0 % j; s < len; s += j) k.panel('stone', w, s - 0.012, s + 0.012, HEAD, T, 0.014, PANEL, 0.35);
    if (blind) return;
    // windows between the piers at the columns
    const cuts = [0.12, ...Array.from({ length: 8 }, (_, i) => c0 + i * 8.2).filter((s) => s > 1.5 && s < len - 1.5), len - 0.12], solid = n === 7 || n === 5;
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i] + (i ? 0.42 : 0), b = cuts[i + 1] - (i + 2 < cuts.length ? 0.42 : 0), door = south && (i === 3 || i === 6);
      if (b - a < 1 || (solid && i % 2)) continue;
      k.panel('stone', w, a, b, -0.4, HEAD - 0.04, 0.02, STEEL); k.alwaysLit = 'mixed';
      k.panel('glass', w, a + 0.28, b - 0.28, 0.12, HEAD - 0.1, 0.035, GREEN); k.alwaysLit = false;
      if (near) for (let q = 1, m = Math.round((b - a) / 1.5); q < m; q++) k.panel('stone', w, a + ((b - a) * q) / m - 0.03, a + ((b - a) * q) / m + 0.03, 0, HEAD - 0.05, 0.05, DARK);
      if (!far && i) k.wbox('stone', w, a - 0.1, b + 0.1, HEAD - 0.02, HEAD + 0.05, 0, 0.5, STEEL);
      if (door && near) { const m = (a + b) / 2; k.panel('stone', w, m - 1.0, m + 1.0, 0, 2.35, 0.055, STEEL); for (const s of [m - 0.5, m + 0.5]) k.panel('glass', w, s - 0.4, s + 0.4, 0.1, 2.2, 0.07, 0xffffff); }
      if (near && i) { k.wbox('stone', w, a - 0.56, a - 0.3, 1.95, 2.06, 0, 0.14, 0x9d9b98); k.alwaysLit = true; k.panel('glass', w, a - 0.54, a - 0.32, 1.92, 1.95, 0.1, 0xffffff); k.alwaysLit = false; }
    }
  });
}

/** Rail of upright bars. */
function bars(k: HallKit, a: UV, b: UV, y: number): void {
  const { w, len } = wallAB(a, b);
  if (k.detail === 2) return;
  k.wbox('stone', w, 0, len, y + 1.0, y + 1.05, -0.12, -0.07, WHITE, 'be');
  if (k.detail === 1) { for (let s = 0.3; s < len; s += 0.6) { k.panel('stone', w, s, s + 0.06, y, y + 1.0, -0.09, WHITE); } return; }
  for (let s = 0.1; s < len; s += 0.2) { k.panel('stone', w, s, s + 0.03, y + 0.06, y + 1.0, -0.08, WHITE); const q = along(w, s + 0.03, -0.1), r = along(w, s, -0.1); k.quad('stone', [q[0], y + 0.06, q[1]], [r[0], y + 0.06, r[1]], [r[0], y + 1, r[1]], [q[0], y + 1, q[1]], WHITE, 0.8); }
  k.wbox('stone', w, 0, len, y + 0.04, y + 0.08, -0.12, -0.07, WHITE, 'be');
}

function pavilion(k: HallKit): void {
  const [u0, u1, v0, v1] = PAV, near = k.detail === 0, ring = rect(u0, u1, v0, v1), list = edges(ring);
  for (const e of list) {
    const n = Math.round(e.len / 1.37), path = Array.from({ length: n + 1 }, (_, i) => along(e.w, (e.len * i) / n));
    k.panel('stone', e.w, 0, e.len, T, GT + 0.4, -0.12, DARK);
    if (k.detail === 2) { k.alwaysLit = 'mixed'; for (const [a, b] of [[T, G1], [G2, GT]]) k.panel('glass', e.w, 0, e.len, a, b, 0, DEEP); k.alwaysLit = false; }
    else { lites(k, path, T, G1, { frame: DARK, lit: 'mixed', rows: [], w: 0.05 }); lites(k, path, G2, GT, { frame: DARK, lit: 'mixed', rows: [], w: 0.05 }); }
    k.wbox('stone', e.w, -0.05, e.len + 0.05, G1, G2, -0.1, 0.07, BAND, 'k');
    if (near) for (let i = 0; i <= n; i += 2) { const s = (e.len * i) / n; k.panel('stone', e.w, s - 0.012, s + 0.012, G1, G2, 0.078, BAND, 0.4); }
  }
}

/** The roof: solid over the glass, open louvres round it, a pale edge, columns and rods. */
function canopy(k: HallKit): void {
  const [a0, a1, b0, b1] = ROOF, [u0, u1, v0, v1] = PAV, near = k.detail === 0, far = k.detail === 2, e = 0.62;
  const out = rect(a0, a1, b0, b1), inn = rect(a0 + e, a1 - e, b0 + e, b1 - e), sol = rect(u0 - 0.3, u1 + 0.3, v0 - 0.3, v1 + 0.4);
  const pale = 0xbdb5ad;
  for (const q of edges(out)) { k.panel('stone', q.w, 0, q.len, C0, C1, 0, pale); if (near) for (let s = 2.7; s < q.len - 1; s += 2.7) k.panel('stone', q.w, s - 0.012, s + 0.012, C0, C1, 0.01, pale, 0.5); }
  k.hpoly('stone', out, [inn.slice().reverse()], C1, WHITE); k.hpoly('stone', out, [inn.slice().reverse()], C0, pale, true);
  for (const q of edges(inn)) k.panel('stone', back(q.a, q.b).w, 0, q.len, C0, C1, 0, pale);
  k.hpoly('stone', sol, [], C1 - 0.02, 0xd6d6d3); k.hpoly('stone', sol, [], C0 - 0.04, 0x8d8a86, true); for (const q of edges(sol)) k.panel('stone', q.w, 0, q.len, C0 - 0.04, C1, 0, WHITE, 0.92);
  // louvres: blades from west to east, a little apart
  const zones: [number, number, number, number][] = [[a0 + e, a1 - e, v1 + 0.4, b1 - e], [a0 + e, a1 - e, b0 + e, v0 - 0.3], [a0 + e, u0 - 0.3, v0 - 0.3, v1 + 0.4], [u1 + 0.3, a1 - e, v0 - 0.3, v1 + 0.4]];
  for (const [x0, x1, y0, y1] of zones) {
    if (!near) { const r = rect(x0, x1, y0, y1); k.hpoly('stone', r, [], C0 + 0.16, 0xc4c5c4); k.hpoly('stone', r, [], C0 + 0.12, 0xa9adb0, true); continue; }
    const n = Math.round((y1 - y0) / 0.26), p = (y1 - y0) / n;
    for (let i = 0; i < n; i++) {
      const v = y0 + (i + 0.2) * p, q: V3[] = [[x0, C0 + 0.14, v + 0.135], [x1, C0 + 0.14, v + 0.135], [x1, C0 + 0.11, v], [x0, C0 + 0.11, v]];
      k.poly('stone', q, WHITE); k.poly('stone', q.slice().reverse(), 0xa9aaa9);
    }
  }
  if (!far) {
    const beam = (x0: number, x1: number, y0: number, y1: number, h = 0.34): void => k.box('stone', x0, x1, C0 - 0.04 - h, C0 - 0.02, y0, y1, WHITE, 't');
    for (const u of COLS) { beam(u - 0.15, u + 0.15, v1, b1 - 0.1); beam(u - 0.15, u + 0.15, b0 + 0.1, v0); }
    for (const v of [...ROWS.slice(0, 3), v1]) { beam(a0 + 0.1, u0, v - 0.13, v + 0.13, 0.24); beam(u1, a1 - 0.1, v - 0.13, v + 0.13, 0.24); }
    beam(a0 + 0.1, a1 - 0.1, ROWS[3] - 0.15, ROWS[3] + 0.15);
    if (near) for (let i = -1; i < 20; i++) if (i % 3) { const u = COLS[0] + (i * 8.2) / 3; k.box('stone', u - 0.04, u + 0.04, C0 - 0.06, C0 + 0.06, v1 + 0.4, b1 - e, 0x8e9294, 't'); }
    if (near) for (const u of [X(770), X(1634)]) k.box('stone', u - 0.04, u + 0.04, C0 - 0.06, C0 + 0.06, v0, v1, 0x8e9294, 't');
  }
  COLS.forEach((u, i) => {
    k.box('stone', u - 0.2, u + 0.2, T - 0.1, C0 - 0.3, ROWS[3] - 0.15, ROWS[3] + 0.15, WHITE, 'bt');
    if (far) return;
    for (const d of [-1, 1]) if (i + d >= 0 && i + d < COLS.length) tube(k, [u + d * 0.24, T + 0.1, ROWS[3]], [u + d * 2.15, C0 - 0.36, ROWS[3]], near ? 0.045 : 0.07, near ? 6 : 3, WHITE);
  });
  plant(k, X(1090), X(1362), Y(470), Y(610), C1 - 0.05, C1 + 1.5, 0xb9bab8, 0); if (near) k.hpoly('stone', rect(X(1098), X(1354), Y(478), Y(602)), [], C1 + 1.46, 0x6d7173);
  k.box('stone', X(1100), X(1380), C1 - 0.05, C1 + 0.7, Y(650), Y(790), 0xd0d0cd, 'b');
}

/** Concrete of 1980: joints, the groove and the holes of the formwork. */
function concrete(k: HallKit, w: WallRef, s0: number, s1: number, y0: number, y1: number, j0: number, pitch: number, grooves: number[]): void {
  k.panel('stone', w, s0, s1, y0, y1, 0, TAN);
  if (k.detail > 0) return;
  for (const y of grooves) if (y > y0 && y < y1) k.panel('stone', w, s0, s1, y - 0.05, y, 0.01, TAN, 0.45);
  for (let s = j0; s < s1; s += pitch) if (s > s0 + 0.1) k.panel('stone', w, s - 0.015, s + 0.015, y0, y1, 0.01, TAN, 0.62);
  for (let s = j0 - pitch; s < s1; s += pitch) for (let i = 0; i < 3; i++) for (const y of grooves.flatMap((g) => [g + 0.38, g - 0.42, g - 1.5, g - 2.6])) {
    const c = s + pitch * (0.2 + 0.3 * i); if (c > s0 + 0.1 && c < s1 - 0.1 && y > y0 + 0.1 && y < y1 - 0.1) k.panel('stone', w, c - 0.02, c + 0.02, y - 0.02, y + 0.02, 0.012, 0x3f382f);
  }
}

/** Low shrubs along the edge of a trough. */
function hedge(k: HallKit, a: UV, b: UV, y: number, size: number, step: number, squash = 0.4): void {
  if (k.detail > 0) return;
  const { w, len } = wallAB(a, b);
  for (let s = 0.4, i = 0; s < len - 0.3; s += step * (0.6 + 0.8 * hash(i, len)), i++) { const [u, v] = along(w, s, (hash(i, 5) - 0.5) * 0.3); k.bush(u, v, y, size * (0.75 + 0.6 * hash(i, 7)), i % 3 ? 0x506b35 : 0x667f3e, squash, 1); }
}

/** The old front to the lower court and the plaza behind it. */
function south(k: HallKit): void {
  const near = k.detail === 0, far = k.detail === 2, W0 = X(676), B0 = X(939), E0 = X(1160), P1 = Y(1096), P2 = Y(1115), B2 = Y(1160), N = Y(1016), REC = Y(1090), LOW = -5.2;
  // walk over the lower level: flat to the west, then up to the plaza
  const a = X(765), b = X(1027), m = (u: number) => (u <= a ? WALK : u >= b ? 0.03 : WALK + ((0.03 - WALK) * (u - a)) / (b - a));
  k.upPoly('stone', [[W0, WALK, Y(870)], [W0, WALK, P1], [a, WALK, P1], [a, WALK, Y(870)]], PAVE); k.upPoly('stone', [[a, WALK, N], [a, WALK, P1], [B0, m(B0), P1], [B0, m(B0), N]], PAVE); k.upPoly('stone', [[B0, m(B0), N], [B0, m(B0), P1], [b, 0.03, P1], [b, 0.03, N]], PAVE);
  if (near) for (let x = 700; x < 1027; x += 44) { const u = X(x), y = m(u) + 0.006; k.upPoly('stone', [[u, y, N], [u, y, P1], [u + 0.03, y, P1], [u + 0.03, y, N]], PAVE, 0.72); }
  k.hpoly('stone', rect(X(1027), X(1168), N, Y(1140)), [], 0.03, PAVE);
  const west = wallAB([W0, Y(870)], [W0, P2]); concrete(k, west.w, 0, west.len, LOW, WALK, 2, 2.8, [-0.9]); guard(k, [[W0 + 0.1, WALK, P1], [W0 + 0.1, WALK, Y(880)]], 0xa4a9aa, 1.07, 3, 2);
  // long trough with the name
  const s = wallAB([W0, P2], [B0, P2]), L = (x: number) => X(x) - W0;
  concrete(k, s.w, 0, s.len, SILL, 0.2, L(715.6), 45.2 * S, [-0.49]);
  k.upPoly('stone', [[W0, 0.2, P2], [B0, 0.2, P2], [B0, 0.2, P2 - 0.3], [W0, 0.2, P2 - 0.3]], TAN); k.upPoly('stone', [[W0, 0.08, P2 - 0.3], [B0, 0.08, P2 - 0.3], [B0, 0.08, P1], [W0, 0.08, P1]], 0x5a4c38);
  k.quad('stone', [B0, 0.2, P1], [W0, 0.2, P1], [W0, WALK - 0.2, P1], [B0, WALK - 0.2, P1], TAN, 0.8); k.quad('stone', [W0, WALK - 0.2, P1], [B0, WALK - 0.2, P1], [B0, 0.2, P1], [W0, 0.2, P1], TAN, 0.8);
  hedge(k, [W0, P2 - 0.3], [B0, P2 - 0.3], 0.16, 0.36, 2.0); guard(k, [[X(800), 0.1, P1 + 0.1], [B0 - 0.2, 0.1, P1 + 0.1]], 0xa4a9aa, 0.75, 0, 2);
  if (!far) lettering(k, s.w, L(896), -0.77, 'GRIMES ENGINEERING CENTER', 0.205, 0x4a453e, 0.02, 0.15);
  // under it, set back: windows between piers, then the doors
  k.hpoly('stone', rect(W0, B0, REC, P2), [], SILL, TAN, true);
  const r = wallAB([W0, REC], [B0, REC]); k.panel('stone', r.w, 0, r.len, LOW, SILL, 0, TAN, 0.9);
  k.alwaysLit = 'mixed';
  for (let x = 676 + 2; x < 850; x += 45.2) { const p = L(x) + 0.16, q = L(Math.min(x + 45.2, 853)) - 0.16; k.panel('stone', r.w, p, q, COURT + 0.35, SILL - 0.03, 0.02, STEEL); k.panel('glass', r.w, p + 0.07, q - 0.07, COURT + 0.42, SILL - 0.1, 0.035, GREEN); if (near) k.panel('stone', r.w, (p + q) / 2 - 0.02, (p + q) / 2 + 0.02, COURT + 0.4, SILL - 0.1, 0.05, DARK); }
  const d0 = L(862), d1 = L(936);
  k.panel('stone', r.w, d0, d1, COURT - 0.3, SILL - 0.03, 0.02, DARK); k.panel('glass', r.w, d0 + 0.05, d1 - 0.05, COURT + 0.02, SILL - 0.08, 0.035, 0xffffff); k.alwaysLit = false;
  if (near) for (const c of [d0 + 1.05, d0 + 3.3]) { for (const t of [c - 0.95, c - 0.03, c + 0.87]) k.panel('stone', r.w, t, t + 0.1, COURT, SILL - 0.35, 0.06, STEEL); k.panel('stone', r.w, c - 0.95, c + 0.97, SILL - 0.65, SILL - 0.33, 0.06, STEEL); k.panel('stone', r.w, c - 0.95, c + 0.97, COURT, COURT + 0.18, 0.06, STEEL); }
  // higher block beside the stairs, with a bench of wood on the plaza behind it
  const bw = wallAB([B0, REC], [B0, B2]), bs = wallAB([B0, B2], [E0, B2]), be = wallAB([E0, B2], [E0, Y(1140)]), Z = (x: number) => X(x) - B0;
  concrete(k, bw.w, 0, bw.len, LOW, 1.03, 1.5, 1.45, [-0.48]); concrete(k, bs.w, 0, bs.len, -1.58, 1.03, 1.4, 1.42, [-0.48]); concrete(k, be.w, 0, be.len, -1, 1.03, 9, 9, [-0.48]);
  concrete(k, bs.w, 0, Z(966), LOW, -1.58, 9, 9, [-0.48]); concrete(k, bs.w, Z(1085), bs.len, LOW, -1.58, Z(1100), 1.42, [-0.48]);
  const top = [M(939, 1160), M(1160, 1160), M(1160, 1140), M(1027, 1140), M(1027, 1096), M(939, 1096)];
  k.hpoly('stone', top, [], 1.0, 0x5a4c38); for (const e of edges(top).slice(2)) k.panel('stone', e.w, 0, e.len, -0.9, 1.03, 0, TAN, 0.95);
  for (const [p, q] of [[top[0], top[1]], [top[5], top[0]]]) { const e = wallAB(p, q); k.wbox('stone', e.w, 0, e.len, 0.9, 1.03, -0.28, 0, TAN, 'bk'); }
  hedge(k, M(945, 1155), M(1156, 1155), 1.02, 0.36, 1.9); hedge(k, M(950, 1105), M(1020, 1150), 1.02, 0.6, 1.4, 0.7); hedge(k, M(943, 1100), M(943, 1155), 1.02, 0.34, 1.6);
  if (!far) { k.box('stone', X(1027), X(1160), 0.02, 0.48, Y(1132), Y(1140), WOOD); k.box('stone', X(1027), X(1035), 0.02, 0.48, Y(1096), Y(1132), WOOD); }
  const rb = wallAB(M(966, 1141), M(1085, 1141)); k.hpoly('stone', rect(X(966), X(1085), Y(1141), B2), [], -1.58, TAN, true); k.panel('stone', rb.w, 0, rb.len, LOW, -1.58, 0, TAN, 0.9);
  for (const x of [966, 1085]) { const p = x === 966 ? wallAB(M(x, 1141), M(x, 1160)) : wallAB(M(x, 1160), M(x, 1141)); k.panel('stone', p.w, 0, p.len, LOW, -1.58, 0, TAN, 0.85); }
  k.alwaysLit = 'mixed'; for (const [p, q] of [[968, 990], [995, 1035], [1042, 1083]]) { k.panel('glass', rb.w, X(p) - X(966), X(q) - X(966), -3.44, -1.66, 0.03, GREEN); if (near && q - p > 30) k.panel('stone', rb.w, X((p + q) / 2) - X(966) - 0.03, X((p + q) / 2) - X(966) + 0.03, -3.44, -1.66, 0.045, DARK); } k.alwaysLit = false;
  const tr = wallAB(M(966, 1162), M(1075, 1162)); k.wbox('stone', tr.w, 0, tr.len, LOW, -3.44, -0.25, 0, TAN); k.hpoly('stone', rect(X(966), X(1085), Y(1141), Y(1160)), [], -3.55, 0x5a4c38); hedge(k, M(970, 1150), M(1080, 1150), -3.45, 0.5, 0.9, 0.9); if (near) for (let x = 970; x < 1082; x += 7) tuft(k, X(x), -3.5, Y(1156), 0.55, x % 2 ? 0x6b8448 : 0x8b9a5a, 4);
  // stairs to the plaza
  const st = 0xa79d8c;
  flight(k, [M(975, 1163), M(975, 1226)], [M(1003, 1163), M(1003, 1226)], COURT, -3.65, 5, st); k.hpoly('stone', rect(X(1003), X(1030), Y(1163), Y(1226)), [], -3.65, st); flight(k, [M(1030, 1163), M(1030, 1205)], [M(1155, 1163), M(1155, 1205)], -3.65, 0.03, 24, st);
  if (!far) {
    const sw = (x0: number, x1: number, y0: number, y1: number): void => { for (const v of [Y(1205), Y(1209)]) { const q: V3[] = [[X(x0), y0 - 2.2, v], [X(x1), y1 - 2.2, v], [X(x1), y1, v], [X(x0), y0, v]]; k.poly('stone', q, st, 0.92); k.poly('stone', q.slice().reverse(), st, 0.92); } k.upPoly('stone', [[X(x0), y0, Y(1205)], [X(x0), y0, Y(1209)], [X(x1), y1, Y(1209)], [X(x1), y1, Y(1205)]], st); };
    sw(1030, 1155, -3.1, 0.55);
    guard(k, [[X(975), COURT, Y(1168)], [X(1003), -3.65, Y(1168)], [X(1030), -3.65, Y(1168)], [X(1155), 0.03, Y(1168)]], 0xb4b8b8, 0.95, 0, 1.3); guard(k, [[X(1003), -3.65, Y(1224)], [X(975), COURT, Y(1224)]], 0xb4b8b8, 0.95, 0, 1.3);
  }
}

/** Terrace: paving, rails, steps at both ends, planting towards Davis, tables. */
function terrace(k: HallKit): void {
  const near = k.detail === 0, far = k.detail === 2;
  k.hpoly('stone', DECK, [rect(PAV[0] + 0.3, PAV[1] - 0.3, PAV[2] + 0.3, PAV[3] - 0.3).reverse()], T, PAVE);
  if (near) { for (let y = 940; y < 1016; y += 20) k.hpoly('stone', rect(X(762), X(1640), Y(y), Y(y) + 0.02), [], T + 0.006, tint(PAVE, 0.75)); for (let x = 780; x < 1640; x += 40) k.hpoly('stone', rect(X(x), X(x) + 0.02, Y(922), Y(1015)), [], T + 0.006, tint(PAVE, 0.75)); }
  const rim = (a: UV, b: UV): void => bars(k, a, b, T);
  rim(DECK[0], DECK[1]); rim(DECK[1], DECK[2]); rim(DECK[2], DECK[3]); rim(DECK[3], DECK[4]); rim(DECK[8], DECK[9]); rim(DECK[9], DECK[0]); bars(k, M(676, 706), M(676, 870), T); bars(k, M(1727, 720), M(1727, 372), T);
  // higher part next to Davis's terrace, steps between
  k.hpoly('stone', rect(X(676), X(812), Y(370), Y(690)), [], UP, PAVE); flight(k, [M(812, 706), M(716, 706)], [M(812, 690), M(716, 690)], T, UP, 5, PAVE); k.box('stone', X(676), X(716), T, UP + 0.45, Y(690), Y(706), PANEL);
  const ew = wallAB(M(812, 690), M(812, 372)); k.panel('stone', ew.w, 0, ew.len, T, UP, 0, PANEL); bars(k, M(676, 372), M(676, 574), UP); bars(k, M(676, 606), M(676, 690), UP);
  k.upPoly('stone', [[X(748), UP + 0.01, Y(445)], [X(806), UP + 0.01, Y(445)], [X(806), 5.55, Y(366)], [X(748), 5.55, Y(366)]], tint(PAVE, 0.95));
  for (const [x0, x1, y] of [[680, 745, UP], [812, 1112, T], [1204, 1236, T], [1468, 1682, T]] as const) {
    k.box('stone', X(x0), X(x1), y, 5.55, Y(371), Y(x0 < 800 ? 440 : 446), PANEL, 'b'); k.hpoly('stone', rect(X(x0) + 0.2, X(x1) - 0.2, Y(374), Y(440)), [], 5.57, 0x556a34);
    if (!far) for (let x = x0 + 25; x < x1 - 10; x += 46) k.bush(X(x), Y(400 + 20 * hash(x, 1)), 5.9, 1.1 + 0.5 * hash(x, 2), x % 4 < 2 ? 0x56793a : 0x6c8c47);
    if (!far && x0 > 800) k.box('stone', X(x0) + 0.4, X(x1) - 0.4, T, T + 0.46, Y(446), Y(454), WOOD);
  }
  for (const [x0, x1] of [[1112, 1204], [1236, 1468]] as const) { const d = wallAB(M(x0, 373), M(x1, 373)); k.panel('stone', d.w, 0, d.len, T, 5.6, 0, PANEL); if (!far) k.box('stone', X(x0), X(x1), T, 4.9, Y(373), Y(388), 0xa39e97, 'b'); }
  // stairs down both sides
  const st = 0xa39f98;
  flight(k, [M(643, 790), M(673, 790)], [M(643, 606), M(673, 606)], -0.6, UP, 33, st); k.box('stone', X(643), X(676), UP - 0.4, UP, Y(574), Y(606), st, ''); k.box('stone', X(643), X(676), -1, UP - 0.4, Y(574), Y(580), PANEL, 'b');
  flight(k, [M(1727, 895), M(1684, 895)], [M(1727, 738), M(1684, 738)], 0, T, 28, st);
  if (!far) {
    const side = (x: number, y0: number, h0: number, y1: number, h1: number): void => { const q: V3[] = [[X(x), h0 - 1.2, Y(y0)], [X(x), h1 - 1.2, Y(y1)], [X(x), h1 + 0.1, Y(y1)], [X(x), h0 + 0.1, Y(y0)]]; k.poly('stone', q, PANEL); k.poly('stone', q.slice().reverse(), PANEL); };
    side(643, 790, -0.6, 606, UP); side(1727, 895, 0, 738, T);
    guard(k, [[X(644), -0.6, Y(790)], [X(644), UP, Y(606)], [X(644), UP, Y(576)], [X(674), UP, Y(576)]], WHITE, 1.0, near ? 4 : 1, 1.6); guard(k, [[X(1726), 0, Y(895)], [X(1726), T, Y(738)]], WHITE, 1.0, near ? 4 : 1, 1.6); guard(k, [[X(1685), 0, Y(895)], [X(1685), T, Y(738)]], WHITE, 1.0, 0, 1.6);
  }
  if (near) {
    for (const x of [1268, 1530]) { k.column('stone', X(x), Y(985), T, T + 0.5, 1.35, 1.35, 0xb5b1aa, 16); k.hpoly('stone', Array.from({ length: 16 }, (_, i): UV => [X(x) + 1.34 * Math.cos(i * 0.3927), Y(985) - 1.34 * Math.sin(i * 0.3927)]), [], T + 0.47, 0x57492f); for (let i = 0; i < 9; i++) k.bush(X(x) + (i % 3 - 1) * 0.62, Y(985) + (Math.floor(i / 3) - 1) * 0.62, T + 0.62, 0.34 + 0.14 * hash(i, x), i % 2 ? 0x5f7d3f : 0x75904b, 0.9, 1); }
    for (const [x, y] of [[850, 940], [797, 985], [940, 940], [1035, 940], [1080, 985], [1180, 985], [1330, 985], [1420, 940], [1580, 985], [707, 800], [738, 832], [1668, 630], [1655, 845], [1608, 600]] as const) { k.column('stone', X(x), Y(y), T, T + 0.7, 0.05, 0.05, 0x3d4143, 4); k.column('stone', X(x), Y(y), T + 0.7, T + 0.73, 0.42, 0.42, WHITE, 8); for (const q of [0.4, 2.5]) k.box('stone', X(x) + Math.cos(q) * 0.75 - 0.2, X(x) + Math.cos(q) * 0.75 + 0.2, T + 0.4, T + 0.46, Y(y) + Math.sin(q) * 0.75 - 0.2, Y(y) + Math.sin(q) * 0.75 + 0.2, 0x46594c, ''); }
  }
}

/** Sunken yard between the stairs and Evans Hall: rim (frame's u, v, height of the paving) clockwise from the north-west, seen from above. */
const YARD = { u0: -16.6, u1: -11.5, v0: 30.5, v1: 37.5, floor: -8.2 };
const RIM: UV[] = [[-18.6, 29.1], [-14.3, 29.1], [-14.3, 29.85], [-12.3, 29.85], [-9.7, 29.85], [-9.7, 34.2], [-9.7, 39.4], [-12, 39.4], [-13.4, 39.4], [-15, 39.4], [-18.6, 39.4], [-18.6, 34.2]], RIMH = [97.66, 97.68, 97.72, 98.44, 98.5, 98.42, 98.38, 98.3, 98.02, 97.58, 97.22, 97.36].map((h) => h - BASE);
const inner = ([u, v]: UV): UV => [Math.min(YARD.u1, Math.max(YARD.u0, u)), Math.min(YARD.v1, Math.max(YARD.v0, v))];
/** Strips of paving between the rim and the edge of the yard. */
const strips = (): V3[][] => RIM.map((p, i) => { const j = (i + 1) % RIM.length, q = RIM[j], a = inner(p), b = inner(q); return [[p[0], RIMH[i], p[1]], [q[0], RIMH[j], q[1]], [b[0], RIMH[j], b[1]], [a[0], RIMH[i], a[1]]]; });
function yard(k: HallKit): void {
  for (const s of strips()) {
    k.upPoly('stone', s, PAVE); const [, , b, a] = s;
    if (Math.hypot(a[0] - b[0], a[2] - b[2]) < 0.05) continue;
    k.quad('stone', [a[0], YARD.floor - 0.6, a[2]], [b[0], YARD.floor - 0.6, b[2]], b, a, TAN, 0.9);
    if (k.detail < 2) guard(k, [[a[0], a[1], a[2]], [b[0], b[1], b[2]]], 0x8f9496, 1.07, 4, 1.8);
  }
  k.hpoly('stone', [[YARD.u0, YARD.v1], [YARD.u1, YARD.v1], [YARD.u1, YARD.v0], [YARD.u0, YARD.v0]], [], YARD.floor, 0x8b8883);
}

/** Planters with benches and the long seats on the plaza. */
function plaza(k: HallKit, g: (u: number, v: number) => number): void {
  if (k.detail === 2) return;
  for (const x of [1268, 1399, 1529, 1660]) {
    const u = X(x), v = Y(1083), y = g(u, v);
    k.box('stone', u - 1.35, u + 1.35, y - 0.2, y + 0.5, v - 1.0, v + 1.0, 0xaba59c, 'b'); k.hpoly('stone', rect(u - 1.2, u + 1.2, v - 0.85, v + 0.85), [], y + 0.51, 0x586b38);
    for (const s of [-1, 1]) k.box('stone', u + s * 1.6 - 0.25, u + s * 1.6 + 0.25, y + 0.38, y + 0.46, v - 1.0, v + 1.0, WOOD, '');
  }
  if (k.detail === 0) for (const x of [1266, 1332, 1397, 1463, 1528]) { const u = X(x), v = Y(1172), y = g(u, v); k.box('stone', u - 0.95, u + 0.95, y - 0.1, y + 0.45, v - 0.22, v + 0.22, 0x8f8b85, 'b'); }
}

const grimes: Landmark = {
  id: 'grimes-center',
  name: 'Grimes Engineering Center',
  replaces: ['w25079275'],
  views: [
    { name: 'From the lower court', pos: at3(-31, -2.6, 41), target: at3(-6, 6, 16) },
    { name: 'From the plaza beside Evans', pos: at3(26, 2.2, 28), target: at3(2, 6.5, 14) },
    { name: 'On the terrace', pos: at3(-24, T + 1.8, 14.5), target: at3(20, T + 3.4, 14) },
    { name: 'From the Mining Circle', pos: at3(62, 14, 40), target: at3(6, 6, 2) },
  ],
  build(ctx: LandmarkCtx) {
    const g = (u: number, v: number) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('grimes-center', F, 38, hallMaterials(ctx), (k) => { lower(k); pavilion(k); canopy(k); terrace(k); south(k); yard(k); plaza(k, g); }, 40, 150), s = new Solids(ctx, new HallKit(F));
    s.prism(DECK, -4, T); s.box(X(676), X(812), Y(370), Y(690), T, UP); s.box(...PAV, T, C1); s.box(...ROOF, C0 - 0.1, C1);
    for (const u of COLS) s.box(u - 0.2, u + 0.2, ROWS[3] - 0.15, ROWS[3] + 0.15, T, C0);
    for (const [a, b, c, d, y] of [[760, 1642, 1012, 1016, T], [760, 764, 870, 1016, T], [676, 760, 866, 870, T], [676, 680, 706, 870, T], [1638, 1642, 877, 1016, T], [1723, 1727, 372, 720, T], [676, 680, 372, 574, UP], [676, 680, 606, 690, UP], [643, 646, 574, 606, UP], [643, 676, 574, 577, UP]] as const) s.box(X(a), X(b), Y(c), Y(d), y, y + 1.07);
    for (const [a, b, y] of [[680, 745, UP], [812, 1112, T], [1204, 1236, T], [1468, 1682, T]] as const) s.box(X(a), X(b), Y(371), Y(446), y, 5.55);
    s.box(X(643), X(676), Y(574), Y(606), UP - 0.4, UP); s.box(X(676), X(716), Y(690), Y(706), T, UP + 0.45);
    s.box(X(676), X(939), Y(1096), Y(1115), SILL, 0.2); s.box(X(676), X(939), Y(1016), Y(1090), -6, SILL); s.box(X(939), X(1027), Y(1090), Y(1160), -6, 1.03); s.box(X(1027), X(1160), Y(1140), Y(1160), -6, 1.03); s.box(X(966), X(1075), Y(1160), Y(1162), -6, -3.44); s.box(X(1030), X(1155), Y(1205), Y(1209), -5, -1.5);
    for (const x of [1268, 1399, 1529, 1660]) { const y = g(X(x), Y(1083)); s.box(X(x) - 1.35, X(x) + 1.35, Y(1083) - 1, Y(1083) + 1, y - 0.3, y + 0.5); }
    const walk = new HallKit(F), up = (p: V3[]) => walk.upPoly('tile', p, 0xffffff), r = (x0: number, x1: number, y0: number, y1: number, h: (x: number, y: number) => number) => up([[X(x0), h(x0, y0), Y(y0)], [X(x0), h(x0, y1), Y(y1)], [X(x1), h(x1, y1), Y(y1)], [X(x1), h(x1, y0), Y(y0)]]);
    r(676, 765, 870, 1096, () => WALK); r(765, 1027, 1016, 1096, (x) => WALK + (0.79 * (x - 765)) / 262); r(1027, 1168, 1016, 1140, () => 0.03);
    r(643, 673, 606, 790, (_, y) => UP - ((UP + 0.6) * (y - 606)) / 184); r(1684, 1727, 738, 895, (_, y) => T - (T * (y - 738)) / 157); r(716, 812, 690, 706, (_, y) => UP - (0.7 * (y - 690)) / 16); r(748, 806, 366, 445, (_, y) => UP + (0.57 * (445 - y)) / 79);
    r(975, 1003, 1163, 1226, (x) => COURT + (0.75 * (x - 975)) / 28); r(1003, 1030, 1163, 1226, () => -3.65); r(1030, 1155, 1163, 1205, (x) => -3.65 + (3.68 * (x - 1030)) / 125);
    for (const q of strips()) { up(q); const [, , d, c] = q, t = Math.max(c[1], d[1]); s.box(Math.min(c[0], d[0]) - 0.06, Math.max(c[0], d[0]) + 0.06, Math.min(c[2], d[2]) - 0.06, Math.max(c[2], d[2]) + 0.06, YARD.floor, t + 1.07, { walkableTop: false }); }
    s.walk(walk, 'grimes-steps');
    // lights in the edge of the roof, the soffit over the doors and the panels: their glow shows, not the bulb
    for (const [x, y, h] of [[900, 918, C0 + 0.2], [1200, 918, C0 + 0.2], [1500, 918, C0 + 0.2], [814, 600, C0 + 0.2], [1590, 650, C0 + 0.2], [900, 1100, SILL + 0.3], [938, 1013, 2.95], [1330, 1013, 2.95], [1594, 1013, 2.95]] as const) ctx.addLamp(F.x(X(x), Y(y)), BASE + h, F.z(X(x), Y(y)), { intensity: 0.8 });
    return lod;
  },
};
export default grimes;
