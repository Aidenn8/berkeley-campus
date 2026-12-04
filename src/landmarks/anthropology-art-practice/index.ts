/**
 * Anthropology & Art Practice Building, until 2021 Kroeber Hall (Gardner Dailey, 1959): buff stucco walls under thin
 * white roofs with coffered eaves, the long front of white fins and its balcony on the plaza, the tall pierced screen
 * beside the entrance, studios behind large north windows, the sawtooth skylights, and the museum's white arcade and
 * walled court on Bancroft Way.
 *
 * Evidence
 * - 0.5 m lidar surface (2021): roof edges, skylights, arcade, terraces, yard.
 * - Photographs: campus access guide (plaza front, entrance, screen), the museum's own photograph from Bancroft Way and
 *   College Avenue (c. 1960; south and east sides, arcade), "UC-Berkeley-014" (Commons, from the Campanile; north and
 *   west sides, skylights), "Phoebe A. Hearst Museum" (Flickr; court and gates).
 * Approximate: the fronts to the yard (the west and the south side of the north block) and the doors under the arcade.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, hash, lettering, wallAB, type HallOpening, type UV, type V3, type WallRef } from '../halls/kit';
import { at, eastWall, northWall, on, southWall, westWall } from '../gothic/parts';
import { hedge } from '../hearst-gymnasium/parts';

const BASE = 91.95;
const F = new Frame(213.4255, 248.9537, (-9.596 * Math.PI) / 180, BASE);
const P3 = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const WALL = 0xbfb08f, WHITE = 0xe6dfca, SOFFIT = 0xcdbb96, SASH = 0x4c443b, RUST = 0x725550, GRAVEL = 0xb3b4b2, GREEN = 0x2f4a3f, BRICK = 0x8d6353, IRON = 0x39433f, CONC = 0xc2b79f;

type Rect = [number, number, number, number];
/** Roof edges (u0, u1, v0, v1), tops, and the walls below them. */
const NORTH = { roof: [-34.6, 31.4, -42.5, -24.6] as Rect, top: 20.8, wall: [-33.9, 30.0, -41.2, -25.6] as Rect };
const MAIN = { roof: [3.6, 34.6, -21.5, 18.9] as Rect, top: 19.55, wall: [4.6, 33.2, -20.2, 17.5] as Rect };
const MUSEUM = { roof: [-5.7, 23.8, 21.0, 42.5] as Rect, top: 12.85, wall: [-4.8, 22.9, 17.5, 41.5] as Rect };
const LINK = { u0: 4.6, u1: 28.9 };
const PLAZA = 5.1, BAY = 3.2, BAYS = 11, NBAY = 4.535;
const BALCONY = 10.05;
const ARCADE = { u0: 24.5, u1: 28.95, v0: 19.4, v1: 54.3, bays: 9, top: 8.7, spring: 7.75, crown: 8.15 };
const COURT = { u0: -3.6, v1: 54.2, top: 7.0 };
const GLASS = { blinds: 0.35, blindColor: 0xd8cfb8 };

interface Look { color?: number; depth?: number; lit?: number; blinds?: number }
function wall(k: HallKit, w: WallRef, len: number, y0: number, y1: number, ops: HallOpening[], o: Look = {}): void {
  k.wall(w, len, y0, y1, ops, { color: o.color ?? WALL, depth: o.depth ?? 0.12, ...GLASS, ...(o.blinds === undefined ? {} : { blinds: o.blinds }), litFraction: o.lit ?? 0.5, groundShade: 0.92 });
}
/** Window bars: frame, uprights at the given shares, transom heights. */
function bars(k: HallKit, w: WallRef, o: HallOpening, ups: number[], ys: number[], color = SASH, back = 0.09): void {
  if (k.detail) return;
  const b = 0.05, W = o.s1 - o.s0;
  for (const s of [0, 1]) k.panel('metal', w, s ? o.s1 - b : o.s0, s ? o.s1 : o.s0 + b, o.y0, o.y1, -back, color);
  for (const f of ups) k.panel('metal', w, o.s0 + W * f - b / 2, o.s0 + W * f + b / 2, o.y0, o.y1, -back, color);
  for (const y of [o.y0, ...ys, o.y1 - b]) k.panel('metal', w, o.s0, o.s1, y, y + b, -back + 0.005, color);
}

/** Thin flat roof: gravel, white edge, coffered soffit out to the walls. */
function flatRoof(k: HallKit, [a, b, c, d]: Rect, top: number, inner: Rect, pitch: number, skip = ''): void {
  const h = 0.36, y = top - h, [a1, b1, c1, d1] = inner;
  k.hpoly('roof', [[a, c], [b, c], [b, d], [a, d]], [], top - 0.06, GRAVEL);
  const edges: [WallRef, number, string][] = [[westWall(a, c), d - c, 'w'], [southWall(a, d), b - a, 's'], [eastWall(b, d), d - c, 'e'], [northWall(b, c), b - a, 'n']];
  for (const [w, len, n] of edges) if (!skip.includes(n)) { k.wbox('stone', w, 0, len, y, top, -0.22, 0, WHITE, 'b'); if (k.detail < 2) k.wbox('stone', w, 0, len, top - 0.12, top + 0.03, 0, 0.05, WHITE, 'k'); }
  if (k.detail === 2) return;
  k.hpoly('stone', [[a, c], [b, c], [b, d], [a, d]], [[[a1, c1], [b1, c1], [b1, d1], [a1, d1]]], y + 0.14, SOFFIT, true);
  // beam along the wall head and the ribs of the coffers
  const inW: [WallRef, number, number, string][] = [[westWall(a1, c1), d1 - c1, a1 - a, 'w'], [southWall(a1, d1), b1 - a1, d - d1, 's'], [eastWall(b1, d1), d1 - c1, b - b1, 'e'], [northWall(b1, c1), b1 - a1, c1 - c, 'n']];
  for (const [w, len, out, n] of inW) { if (out < 0.7 || skip.includes(n)) continue; k.wbox('stone', w, -out * 0.2, len + out * 0.2, y - 0.1, y + 0.14, 0, 0.1, WHITE, 'k'); if (k.detail) continue; const m = Math.round(len / pitch); for (let i = 0; i <= m; i++) k.wbox('stone', w, (len * i) / m - 0.05, (len * i) / m + 0.05, y - 0.01, y + 0.14, 0.1, out - 0.2, WHITE, 'tek'); }
}

/** Upright white fin standing before the wall. */
const fin = (k: HallKit, w: WallRef, s: number, y0: number, y1: number, half: number, out: number): void => k.wbox('stone', w, s - half, s + half, y0, y1, 0, out, WHITE, 'tbk');

/** Front of fins: windows in every bay on top, in every second one below. `ground` is the lowest storey's sill. */
function finFront(k: HallKit, w: WallRef, s0: number, y0: number, balcony: boolean, first: number): void {
  const L = BAYS * BAY, tops: HallOpening[] = [], all: HallOpening[] = [], g = 0.22;
  for (let i = 0; i < BAYS; i++) {
    const a = s0 + i * BAY + g, b = a + BAY - 2 * g, big = i % 2 === first; tops.push({ s0: a, s1: b, y0: 16.2, y1: 18.9 });
    if (big) { all.push({ s0: a, s1: b, y0: balcony ? 10.15 : 11.1, y1: 13.75 }, { s0: a, s1: b, y0: balcony ? 5.95 : 6.3, y1: 9.75 }); } else all.push({ s0: a, s1: b, y0: balcony ? 5.95 : 6.3, y1: 7.95 });
  }
  const W: WallRef = { p0: at(w, 0, -0.5), dir: w.dir }; wall(k, W, s0 + L + 0.3, y0, 19.2, [...tops, ...all], { color: 0xdcd1b4 });
  for (const o of tops) { bars(k, W, o, [0.5], [18.0]); if (k.detail < 2) k.panel('metal', W, o.s0 + 0.05, o.s1 - 0.05, 18.05, 18.85, -0.085, 0x7c776c); }
  for (const o of all) bars(k, W, o, o.y1 - o.y0 > 3 ? [0.33, 0.66] : [0.5], o.y1 - o.y0 > 3 ? [o.y1 - 1.0] : []);
  if (k.detail < 2) for (let i = 0; i < BAYS; i++) { const a = s0 + i * BAY + g; for (const y of [9.75, 15.95]) k.wbox('stone', W, a, a + BAY - 2 * g, y, y + 0.2, 0, 0.06, WHITE, 'ke'); if (i % 2 !== first) k.wbox('stone', W, a, a + BAY - 2 * g, 7.95, 8.1, 0, 0.06, WHITE, 'ke'); }
  for (let i = 0; i <= BAYS; i++) fin(k, W, s0 + i * BAY, y0, 19.2, 0.19, 0.5);
  if (!balcony) return;
  const out = 1.35; k.wbox('stone', w, s0 - 0.3, s0 + L + 0.2, BALCONY - 0.17, BALCONY, -0.5, out, WHITE, ''); railing(k, { p0: at(w, s0 - 0.25, out - 0.07), dir: w.dir }, L + 0.4, BALCONY, 1.05); if (k.detail === 2) return;
  for (const s of [s0 - 0.25, s0 + L + 0.15]) { const r = wallAB(at(w, s, 0), at(w, s, out - 0.07)); railing(k, r.w, r.len, BALCONY, 1.05); } for (let i = 0; i <= BAYS; i += 1) k.wbox('stone', w, s0 + i * BAY - 0.1, s0 + i * BAY + 0.1, BALCONY - 0.34, BALCONY - 0.17, 0, out * 0.75, WHITE, 'tk');
}

function railing(k: HallKit, w: WallRef, L: number, y: number, h: number, color = IRON, pitch = 0.13): void {
  if (k.detail === 2) return;
  for (const q of [0.1, h - 0.05]) k.wbox('metal', w, 0, L, y + q, y + q + 0.045, -0.025, 0.025, color, 'e');
  const n = Math.max(1, Math.round(L / (k.detail ? 1.7 : pitch))), post = Math.max(1, Math.round(1.7 / pitch)); for (let i = 0; i <= n; i++) { const s = (L * i) / n, big = k.detail || i % post === 0 || i === n; if (big) k.wbox('metal', w, s - 0.025, s + 0.025, y, y + h, -0.025, 0.025, color, 'tb'); else { k.panel('metal', w, s - 0.009, s + 0.009, y + 0.1, y + h - 0.05, 0, color); k.panel('metal', { p0: at(w, s + 0.009, 0), dir: [-w.dir[0], -w.dir[1]] }, 0, 0.018, y + 0.1, y + h - 0.05, 0, color); } }
}

/** Pierced screen: three rows of cells of uneven height in white frames, one panel to a storey. */
function screen(k: HallKit, w: WallRef, s0: number, W: number, panels: [number, number][]): void {
  const cells: HallOpening[] = [], f = 0.1, cw = (W - f * 4) / 3;
  panels.forEach(([a, b], p) => { for (let c = 0; c < 3; c++) { const H = b - a - 2 * f, seq = [[2, 1.1, 2.2, 0.8, 1.9], [1.3, 2.2, 0.8, 2, 1.1], [0.9, 2, 1.2, 0.8, 2.1]][(c + p) % 3], sum = seq.reduce((x, y) => x + y, 0); let y = a + f; for (const q of seq) { const h = (q / sum) * H; cells.push({ s0: f + c * (cw + f), s1: f + c * (cw + f) + cw, y0: y + f * 0.45, y1: y + h - f * 0.45 }); y += h; } } });
  const y0 = panels[0][0], y1 = panels[panels.length - 1][1], q: WallRef = { p0: at(w, s0, 0.03), dir: w.dir };
  k.wall(q, W, y0, y1, k.detail === 2 ? panels.map(([a, b]) => ({ s0: 0.3, s1: W - 0.3, y0: a + 0.2, y1: b - 0.2 })) : cells, { color: WHITE, depth: 0.2, blinds: 0, litFraction: 0.8 });
}

export function studios(k: HallKit): void {
  const [u0, u1, v0, v1] = NORTH.wall, L = u1 - u0, e = NORTH.top - 0.3, nb = Math.round(L / NBAY), b = L / nb, g = 0.16;
  flatRoof(k, NORTH.roof, NORTH.top, NORTH.wall, 1.4);
  // north: posts, tall studio glass, rust panels, white string, windows below
  const n = northWall(u1, v0), hi: HallOpening[] = [], lo: HallOpening[] = [], W: WallRef = { p0: at(n, 0, -0.25), dir: n.dir };
  for (let i = 0; i < nb; i++) { hi.push({ s0: i * b + g, s1: (i + 1) * b - g, y0: 14.9, y1: 20.0 }); lo.push({ s0: i * b + g, s1: (i + 1) * b - g, y0: 6.1, y1: 8.9 }); if (i % 4 === 2) lo.push({ s0: i * b + g, s1: (i + 1) * b - g, y0: 9.6, y1: 12.3 }); }
  wall(k, W, L, 3.2, e, [...hi, ...lo], { lit: 0.55, color: 0xcfc3a5, blinds: 0 }); for (const o of hi) { bars(k, W, o, [0.25, 0.5, 0.75], [16.6, 18.4]); k.panel('stone', W, o.s0, o.s1, 12.7, 14.85, 0.01, RUST); } for (const o of lo) bars(k, W, o, [0.25, 0.5, 0.75], [o.y1 - 0.9]);
  for (let i = 0; i <= nb; i++) fin(k, W, Math.min(L - 0.12, Math.max(0.12, i * b)), 3.2, e, 0.12, 0.28); if (k.detail < 2) k.wbox('stone', W, 0, L, 12.5, 12.68, 0, 0.08, WHITE, 'k');
  // east end: wall with the name, the screen, blank stucco, a planted trough
  const E = eastWall(u1, v1), Le = v1 - v0, sc = 3.0, sw = 2.1; wall(k, E, Le, 4.5, e, [{ s0: sc + 0.06, s1: sc + sw - 0.06, y0: 5.55, y1: 19.9, fill: 'none', depth: 0.3 }]); screen(k, E, sc, sw, [[5.5, 9.85], [10.35, 14.9], [15.45, 19.95]]);
  lettering(k, E, 1.5, 7.55, 'ANTHROPOLOGY AND', 0.13, 0x2e2a26, 0.02, 0.2); lettering(k, E, 1.5, 7.33, 'ART PRACTICE BUILDING', 0.13, 0x2e2a26, 0.02, 0.2);
  const tv1 = v1 - sc + 0.35, tu1 = u1 + 2.7; k.box('stone', u1, tu1, 4.6, PLAZA + 0.55, tv1 - 0.25, tv1, CONC); k.box('stone', tu1 - 0.25, tu1, 4.6, PLAZA + 0.55, v0, tv1 - 0.25, CONC); hedge(k, u1 + 0.1, tu1 - 0.3, PLAZA + 0.1, PLAZA + 0.75, v0 + 0.2, tv1 - 0.3, 0x47602f);
  // west end with its strip of landing windows
  const w = westWall(u0, v0), Lw = v1 - v0, s = Lw - 2.6, strip = [2.2, 6.9, 11.6, 16.3].map((y): HallOpening => ({ s0: s - 0.55, s1: s + 0.55, y0: y + 0.9, y1: y + 2.3 })); wall(k, w, Lw, -0.6, e, strip); if (k.detail < 2) for (const o of strip) { k.panel('stone', w, o.s0, o.s1, o.y0 - 0.9, o.y0, 0.012, WHITE); bars(k, w, o, [0.5], []); }
  // south side to the yard, west of the main wing
  const S = southWall(u0, v1), Ls = LINK.u0 - u0, m = Math.round((Ls - 4) / NBAY), so: HallOpening[] = []; for (const y of [1.2, 6.2, 11.2, 16.2]) for (let i = 0; i < m; i++) so.push({ s0: 3.4 + i * NBAY + g, s1: 3.4 + (i + 1) * NBAY - g, y0: y + (y < 2 ? 1 : 0), y1: y + 2.6 });
  wall(k, S, Ls, -0.6, e, so); for (const o of so) bars(k, S, o, [0.25, 0.5, 0.75], [o.y1 - 0.85]); for (let i = 0; i <= m; i++) fin(k, S, 3.4 + i * NBAY, -0.6, e, 0.12, 0.22);
}

export function mainWing(k: HallKit): void {
  const [u0, u1, v0, v1] = MAIN.wall, e = MAIN.top - 0.3;
  flatRoof(k, MAIN.roof, MAIN.top, [MAIN.wall[0], 33.2, MAIN.wall[2], MAIN.wall[3]], BAY / 2); k.hpoly('roof', [[LINK.u0, NORTH.roof[3]], [29.0, NORTH.roof[3]], [29.0, MAIN.roof[2]], [LINK.u0, MAIN.roof[2]]], [], MAIN.top, GRAVEL); k.wbox('stone', eastWall(29.0, MAIN.roof[2]), 0, 3.1, MAIN.top - 0.4, MAIN.top + 0.04, -0.2, 0, WHITE, 'b');
  k.quad('stone', [LINK.u0, e - 0.1, NORTH.wall[3]], [29.2, e - 0.1, NORTH.wall[3]], [29.2, NORTH.top - 0.2, NORTH.wall[3]], [LINK.u0, NORTH.top - 0.2, NORTH.wall[3]], WALL);
  // plaza front: blank strip, eleven bays of fins
  const E = eastWall(u1, v1), fs = 0.2, strip = fs + BAYS * BAY; finFront(k, E, fs, 4.4, true, 0); wall(k, { p0: at(E, strip + 0.1, 0), dir: E.dir }, v1 - v0 - strip - 0.1, 4.4, e, []); k.quad('stone', on(E)(strip + 0.1, -0.5, 4.4), on(E)(strip + 0.1, 0, 4.4), on(E)(strip + 0.1, 0, e), on(E)(strip + 0.1, -0.5, e), WALL);
  // south end with five windows
  const S = southWall(u0, v1), five = [0, 1, 2, 3, 4].map((i): HallOpening => ({ s0: 27.2 - i * 3.1 - u0 - 0.62, s1: 27.2 - i * 3.1 - u0 + 0.62, y0: 16.15, y1: 17.95 })); wall(k, S, u1 - u0, 4.0, e, five); for (const o of five) { bars(k, S, o, [], [o.y1 - 0.6]); if (!k.detail) { const c = (o.s0 + o.s1) / 2; k.panel('metal', S, c - 0.025, c + 0.025, o.y0, o.y1 - 0.6, -0.08, SASH); } }
  // west front over the yard: the same bays on a tall basement
  const w = westWall(u0, v0); finFront(k, w, 1.3, 4.6, false, 1); const doors: HallOpening[] = [1, 3, 5, 7, 9].map((i) => ({ s0: 1.6 + i * BAY, s1: 4.1 + i * BAY, y0: 1.3, y1: 3.4 })); wall(k, w, v1 - v0, -0.8, 4.7, doors); for (const o of doors) bars(k, w, o, [0.25, 0.5, 0.75], []);
  for (const [a, b] of [[0, 1.3], [1.3 + BAYS * BAY, v1 - v0]]) wall(k, { p0: at(w, a, 0), dir: w.dir }, b - a, 4.6, e, []); k.upPoly('stone', [on(w)(0, 0, 4.7), on(w)(0, -0.6, 4.7), on(w)(v1 - v0, -0.6, 4.7), on(w)(v1 - v0, 0, 4.7)], WHITE);
  wall(k, westWall(LINK.u0, NORTH.wall[3]), v0 - NORTH.wall[3], -0.6, e, [{ s0: 1.6, s1: 3.6, y0: 0.1, y1: 2.6, fill: 'door', doorColor: 0x5b6660 }, ...[6.2, 11.2, 16.2].map((y): HallOpening => ({ s0: 1.4, s1: 3.9, y0: y, y1: y + 2.4 }))]);
  // recessed entrance: glass under a white slab, windows over it
  const r0 = NORTH.wall[3], R = eastWall(LINK.u1, v0), Lr = v0 - r0, up = [[11.3, 13.5], [16.0, 18.2]].map(([a, b]): HallOpening => ({ s0: 1.1, s1: 4.3, y0: a, y1: b, depth: 0.08 })); wall(k, R, Lr, 8.35, e, up); for (const o of up) { bars(k, R, o, [0.25, 0.5, 0.75], [o.y1 - 0.6]); if (k.detail < 2) for (const [a, b, c, d] of [[o.s0 - 0.1, o.s1 + 0.1, o.y0 - 0.12, o.y0], [o.s0 - 0.1, o.s1 + 0.1, o.y1, o.y1 + 0.1], [o.s0 - 0.1, o.s0, o.y0, o.y1], [o.s1, o.s1 + 0.1, o.y0, o.y1]]) k.wbox('stone', R, a, b, c, d, 0, 0.07, WHITE, 'k'); }
  k.wbox('stone', R, 0, Lr, 8.2, 8.42, -0.7, 0.45, WHITE, '');
  const N = northWall(u1, v0); wall(k, N, u1 - LINK.u1 + 0.7, 4.4, e, []); wall(k, southWall(LINK.u1 - 0.7, r0), NORTH.wall[1] - LINK.u1 + 0.7, 4.4, e, []);
  const G: WallRef = { p0: at(R, 0, -0.65), dir: R.dir }, d0 = 2.05, ups = [0, 1.0, d0, d0 + 0.93, d0 + 1.86, 4.9, Lr - 0.07]; k.alwaysLit = true; k.panel('glass', G, 0, Lr, PLAZA, 8.25, 0, 0xffffff); k.alwaysLit = false;
  if (k.detail < 2) { for (const s of ups) k.wbox('metal', G, s, s + 0.07, PLAZA, 8.25, 0, 0.08, 0x8a7568, 'tbk'); for (const [a, b, y] of [[0, d0, 6.2], [d0 + 1.9, Lr, 6.2], [d0, d0 + 1.93, 7.35], [d0, d0 + 1.93, 5.12], [0, Lr, 8.1]]) k.wbox('metal', G, a, b, y, y + 0.08, 0, 0.07, 0x8a7568, 'kb'); lettering(k, G, d0 + 0.96, 7.6, 'ART PRACTICE', 0.16, 0xe7e4da, 0.03, 0.2); }
  k.box('paving', LINK.u1 - 0.7, u1 + 0.1, PLAZA - 0.6, PLAZA + 0.05, r0, v0, BRICK, 'b'); k.box('paving', u1 + 0.1, u1 + 0.7, PLAZA - 0.6, PLAZA + 0.05, r0 + 1, v0, BRICK, 'b');
  // sawtooth skylights, glass to the north
  for (let i = 0; i < 5; i++) { const a = -15.2 + i * 5.2, b = a + 5.0, x0 = 12.4, x1 = 25.2, lo = MAIN.top, hi = 21.45, w2 = northWall(x1, a + 0.35); k.alwaysLit = 'mixed'; k.panel('glass', w2, 0.1, x1 - x0 - 0.1, lo + 0.25, hi - 0.12, -0.02, 0xffffff); k.alwaysLit = false; k.quad('stone', on(w2)(0, -0.03, lo - 0.1), on(w2)(x1 - x0, -0.03, lo - 0.1), on(w2)(x1 - x0, -0.03, hi), on(w2)(0, -0.03, hi), 0x9fa8a0); if (k.detail === 0) { for (let j = 0; j <= 10; j++) k.panel('metal', w2, (j * (x1 - x0 - 0.1)) / 10, (j * (x1 - x0 - 0.1)) / 10 + 0.1, lo, hi, 0.01, 0x8f978f); k.panel('metal', w2, 0, x1 - x0, lo + 0.95, lo + 1.02, 0.012, 0x8f978f); }
    k.upPoly('roof', [[x0, hi, a + 0.3], [x1, hi, a + 0.3], [x1, lo + 0.1, b], [x0, lo + 0.1, b]], 0xa2bfad); for (const x of [x0, x1]) { const t: V3[] = [[x, lo - 0.1, a + 0.35], [x, lo - 0.1, b], [x, lo + 0.1, b], [x, hi, a + 0.35]]; k.poly('stone', x === x1 ? [...t].reverse() : t, 0xd5d3c6); } }
  for (const [a, b, c, d, h] of [[20, 22, -23.5, -20.8, 1.5], [26.2, 28.2, -18.6, -17.2, 0.7], [8, 9, 13, 14.2, 0.9]]) k.box('metal', a, b, MAIN.top - 0.1, MAIN.top + h, c, d, 0xaeb0ab); for (const [a, c] of [[-30, -33], [-10, -31.5], [14, -33.5], [24, -30.5]]) k.box('metal', a, a + 1.2, NORTH.top - 0.1, NORTH.top + 0.6, c, c + 1.4, 0xaeb0ab);
}

export function museum(k: HallKit): void {
  const [u0, u1, v0, v1] = MUSEUM.wall, e = MUSEUM.top - 0.3, [ru0, ru1, , rv1] = MUSEUM.roof;
  flatRoof(k, [ru0, ru1, 17.4, rv1], MUSEUM.top, MUSEUM.wall, 1.6, 'n');
  wall(k, eastWall(u1, v1), v1 - v0, 4.2, e, [{ s0: 10.2, s1: 12.6, y0: PLAZA + 0.05, y1: 7.6, fill: 'door', doorColor: GREEN }, { s0: 13.0, s1: 16.6, y0: 5.9, y1: 7.6, lit: true }, { s0: 6.2, s1: 9.8, y0: 5.9, y1: 7.6, lit: true }]);
  if (k.detail < 2) { const w = eastWall(u1, v1); for (const [a, b] of [[13.0, 16.6], [6.2, 9.8]]) bars(k, w, { s0: a, s1: b, y0: 5.9, y1: 7.6 }, [0.33, 0.66], [], GREEN); }
  const S = southWall(u0, v1), dk: HallOpening[] = [1.6, 10.4, 19.2].map((s) => ({ s0: s, s1: s + 1.5, y0: PLAZA + 0.05, y1: 8.1 })); wall(k, S, u1 - u0, -0.2, e, dk); for (const o of dk) bars(k, S, o, [0.5], [7.3], 0x5c6158); k.wbox('stone', S, 17.4, 17.55, 5, e, 0, 0.05, WALL, 'k');
  wall(k, westWall(u0, v0 + 3.7), v1 - v0 - 3.7, -0.6, e, [{ s0: 4, s1: 6.8, y0: 2.0, y1: 5.0, fill: 'door', doorColor: 0x6b6f69 }]); wall(k, northWall(MAIN.wall[0] + 0.1, v0 + 3.7), MAIN.wall[0] + 0.1 - u0, -0.6, e, []); wall(k, westWall(MAIN.wall[0] + 0.1, v0), 3.7, -0.6, e, []);
  k.box('stone', 13.2, 20.4, MUSEUM.top - 0.1, 14.65, v0, 21.6, 0xd9d4c4); k.box('metal', 10.6, 14.4, MUSEUM.top - 0.1, 14.3, 23.2, 26, 0xb6b8b2); k.box('metal', 16, 19, MUSEUM.top - 0.1, 13.9, 22.6, 25.2, 0xb6b8b2);
}

/** White concrete arcade from Bancroft Way to the plaza, the walled court beside it. */
export function arcade(k: HallKit): void {
  const { u0, u1, v0, v1, bays, top, spring, crown } = ARCADE, b = (v1 - v0) / bays, p = 0.24, floor = PLAZA + 0.07;
  k.hpoly('roof', [[u0 - 0.15, v0], [u1 + 0.15, v0], [u1 + 0.15, v1 + 0.15], [u0 - 0.15, v1 + 0.15]], [], top - 0.04, 0xd2c3ac); k.hpoly('stone', [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [], crown + 0.02, WHITE, true);
  const seg = k.detail === 0 ? 8 : k.detail === 1 ? 4 : 2;
  const arch = (w: WallRef, s0: number, s1: number, th: number) => {
    const q = on(w), a = s0 + p, c = s1 - p, f = (i: number): [number, number] => [a + ((c - a) * i) / seg, spring + (crown - spring) * Math.sqrt(Math.max(0, 1 - ((2 * i) / seg - 1) ** 2 * 0.96)) * 1.0];
    for (const o of k.detail === 2 ? [0] : [0, -th]) for (let i = 0; i < seg; i++) { const [x0, y0] = f(i), [x1, y1] = f(i + 1), r: V3[] = [q(x0, o, y0), q(x1, o, y1), q(x1, o, top), q(x0, o, top)]; k.poly('stone', o ? [...r].reverse() : r, WHITE); }
    if (k.detail < 2) for (let i = 0; i < seg; i++) { const [x0, y0] = f(i), [x1, y1] = f(i + 1); k.quad('stone', q(x0, 0, y0), q(x0, -th, y0), q(x1, -th, y1), q(x1, 0, y1), WHITE, 0.9); }
  };
  const E = eastWall(u1 + 0.1, v1 + 0.1), W = westWall(u0 - 0.1, v0);
  for (let i = 0; i < bays; i++) { arch(E, i * b + 0.1, (i + 1) * b + 0.1, 0.3); arch(W, i * b, (i + 1) * b, 0.3); } arch(southWall(u0 - 0.1, v1 + 0.1), 0.1, u1 - u0 + 0.1, 0.3); arch(northWall(u1 + 0.1, v0), 0.1, u1 - u0 + 0.1, 0.3);
  if (k.detail < 2) for (const [w, l] of [[E, v1 - v0 + 0.1], [W, v1 - v0 + 0.1], [southWall(u0 - 0.1, v1 + 0.1), u1 - u0 + 0.2]] as [WallRef, number][]) k.wbox('stone', w, -0.05, l + 0.05, top - 0.1, top + 0.03, 0, 0.06, WHITE, 'k');
  for (let i = 0; i <= bays; i++) for (const x of [u0, u1]) { const z = v0 + i * b; k.box('stone', x - p, x + p, floor - 0.8, top - 0.1, z - p, z + p, WHITE, 'tb'); if (k.detail === 0) k.box('stone', x - p - 0.06, x + p + 0.06, floor - 0.3, top - 0.12, z - 0.1, z + 0.1, WHITE, 'tb'); }
  k.box('paving', u1 + 0.3, 22.9, floor - 0.9, floor, v0, v1 + 0.3, BRICK, 'b'); k.box('paving', 22.9, u1 + 0.3, floor - 0.9, floor, v0, v1 + 0.3, BRICK, 'b'); if (k.detail < 2) for (let i = 0; i <= bays; i++) k.hpoly('paving', [[22.9, v0 + i * b - 0.2], [u1 + 0.3, v0 + i * b - 0.2], [u1 + 0.3, v0 + i * b + 0.2], [22.9, v0 + i * b + 0.2]], [], floor + 0.012, 0xa39b8c);
  if (k.detail < 2) for (let i = 1; i < bays; i += 2) k.box('frame', (u0 + u1) / 2 - 0.2, (u0 + u1) / 2 + 0.2, crown - 0.1, crown + 0.02, v0 + (i + 0.5) * b - 0.2, v0 + (i + 0.5) * b + 0.2, 0xf6efd8, '');
  // court: brick floor, walls (the one to the street pierced in its western part), gates
  const { u0: c0, v1: c1, top: ct } = COURT, y0 = MUSEUM.wall[3]; k.box('paving', c0, 22.9, 1.0, floor - 0.02, y0, c1, BRICK, 'b'); if (k.detail < 2) for (const z of [43.4, 47, 50.6]) k.hpoly('paving', [[c0, z], [22.9, z], [22.9, z + 0.4], [c0, z + 0.4]], [], floor, 0x8c8577);
  const str = southWall(c0, c1 + 0.2), l = u0 - 0.2 - c0, px = 13.5; k.wbox('stone', str, px, l, 2.2, ct, -0.25, 0, WALL, ''); k.wbox('stone', str, 0, px, 2.2, 5.45, -0.25, 0, WALL, '');
  if (k.detail === 2) k.wbox('stone', str, 0, px, 5.4, ct, -0.25, 0, 0xa4957a, ''); else { const m = Math.round(px / 0.62); for (let i = 0; i <= m; i++) k.wbox('stone', str, (px * i) / m - 0.05, (px * i) / m + 0.05, 5.4, ct, -0.22, -0.02, WALL, 'tb'); for (const y of [5.85, 6.3, ct - 0.14]) k.wbox('stone', str, 0, px, y, y + 0.12, -0.23, -0.01, WALL, 'e'); if (!k.detail) for (let i = 0; i < m; i++) for (let j = 0; j < 3; j++) if (hash(i, j, 7) < 0.4) k.wbox('stone', str, (px * i) / m + 0.05, (px * (i + 0.55)) / m, 5.45 + j * 0.45, 5.85 + j * 0.45, -0.2, -0.04, WALL, 'tbe'); }
  k.box('stone', c0 - 0.25, c0, 1.0, ct, y0 - 0.2, c1 + 0.2, WALL, 'b');
  const gw = eastWall(u0 - 0.05, c1 - 0.1), gl = c1 - 0.1 - y0; railing(k, gw, 4.4, floor, 1.95, GREEN, 0.14); railing(k, { p0: at(gw, 6.9, 0), dir: gw.dir }, gl - 6.9, floor, 1.95, GREEN, 0.14); for (const [s, t] of [[4.4, 1], [6.9, -1]]) { const r = t > 0 ? wallAB(at(gw, s, 0), at(gw, s + 0.35, -1.2)) : wallAB(at(gw, s - 0.35, -1.2), at(gw, s, 0)); railing(k, r.w, r.len, floor, 1.95, GREEN, 0.14); }
}

const LIGHTS: UV[] = [1, 3, 5, 7].map((i): UV => [(ARCADE.u0 + ARCADE.u1) / 2, ARCADE.v0 + (i + 0.5) * ((ARCADE.v1 - ARCADE.v0) / ARCADE.bays)]);

const hall: Landmark = {
  id: 'anthropology-art-practice',
  name: 'Anthropology & Art Practice Building',
  replaces: ['w24025043', 'w1080852429'],
  views: [
    { name: 'Anthropology & Art Practice Building, plaza front', pos: P3(49, 3.1 + PLAZA, -42), target: P3(32, 12, -18) },
    { name: 'Anthropology & Art Practice Building from College Avenue', pos: P3(66, 2.4 + PLAZA, 66), target: P3(22, 10, 22) },
    { name: 'Anthropology & Art Practice Building, entrance', pos: P3(42, 1.7 + PLAZA, -23), target: P3(29, 8, -24) },
    { name: 'Hearst Museum court', pos: P3(26.6, 1.7 + PLAZA, 50.3), target: P3(4, 7, 48) },
  ],
  clearTrees: [[31.4, -34, 1.6], [31, -23, 2.5], [26.7, 22, 2.6], [26.7, 28, 2.6], [26.7, 34, 2.6], [26.7, 40, 2.6], [26.7, 46, 2.6], [26.7, 52, 2.6]].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  clearProps: [[26.7, 22, 3], [26.7, 28, 3], [26.7, 34, 3], [26.7, 40, 3], [26.7, 46, 3], [26.7, 52, 3], [31, -23, 3]].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('anthropology-art-practice', F, 58, hallMaterials(ctx, { bearing: (9.596 * Math.PI) / 180, slab: 1.2 }), (k) => { studios(k); mainWing(k); museum(k); arcade(k); }, 60, 190);
    const k = new HallKit(F), s = new Solids(ctx, k), A = ARCADE, b = (A.v1 - A.v0) / A.bays, y = PLAZA + 0.07;
    const rect = ([u0, u1, v0, v1]: Rect, y0: number, y1: number) => s.box(u0, u1, v0, v1, y0, y1);
    rect(NORTH.wall, -1, NORTH.top - 0.4); rect(NORTH.roof, NORTH.top - 0.4, NORTH.top - 0.06); rect(MAIN.wall, -1, MAIN.top - 0.4); rect(MAIN.roof, MAIN.top - 0.4, MAIN.top - 0.06); s.box(LINK.u0, LINK.u1 - 0.65, NORTH.wall[3], MAIN.wall[2], -1, MAIN.top); s.box(LINK.u0, LINK.u1 + 0.1, NORTH.wall[3], MAIN.wall[2], 8.2, MAIN.top);
    s.box(MAIN.wall[0], MUSEUM.wall[1], 17.4, 21.3, -1, MUSEUM.top - 0.06); s.box(MUSEUM.wall[0], MUSEUM.wall[1], 21.2, MUSEUM.wall[3], -1, MUSEUM.top - 0.4); rect(MUSEUM.roof, MUSEUM.top - 0.4, MUSEUM.top - 0.06);
    for (let i = 0; i < 5; i++) { const a = -14.9 + i * 5.2; for (let j = 0; j < 3; j++) s.box(12.4, 25.2, a + j * 1.5, a + (j + 1) * 1.5, MAIN.top - 0.2, 21.2 - j * 0.6); } s.box(13.2, 20.4, 17.5, 21.6, 12, 14.65);
    s.box(33.2, 34.55, -17.9, 17.5, BALCONY - 0.17, BALCONY); s.box(34.44, 34.52, -17.9, 17.5, BALCONY, BALCONY + 1.05);
    s.box(LINK.u1 - 0.7, 33.9, NORTH.wall[3], MAIN.wall[2], 4, PLAZA + 0.05); s.box(30, 32.7, NORTH.wall[2], -28.25, 4, PLAZA + 0.55);
    s.box(A.u0 - 0.15, A.u1 + 0.15, A.v0, A.v1 + 0.15, A.crown, A.top - 0.04); for (let i = 0; i <= A.bays; i++) for (const u of [A.u0, A.u1]) s.box(u - 0.24, u + 0.24, A.v0 + i * b - 0.24, A.v0 + i * b + 0.24, 4, A.top - 0.1);
    s.box(22.9, A.u1 + 0.3, A.v0, A.v1 + 0.3, 3.5, y); s.box(COURT.u0, 22.9, MUSEUM.wall[3], COURT.v1, 0, y - 0.02); s.box(COURT.u0, A.u0 - 0.2, COURT.v1 - 0.05, COURT.v1 + 0.2, 1, COURT.top); s.box(COURT.u0 - 0.25, COURT.u0, MUSEUM.wall[3] - 0.2, COURT.v1 + 0.2, 0, COURT.top);
    const g1 = COURT.v1 - 0.1; s.box(A.u0 - 0.1, A.u0, g1 - 4.4, g1, y, y + 1.95); s.box(A.u0 - 0.1, A.u0, MUSEUM.wall[3], g1 - 6.9, y, y + 1.95);
    for (const [u, v] of LIGHTS) { const [x, z] = F.xz(u, v); ctx.addLamp(x, BASE + A.crown - 0.02, z, { intensity: 0.7 }); } const [x, z] = F.xz(LINK.u1 - 0.1, (NORTH.wall[3] + MAIN.wall[2]) / 2); ctx.addLamp(x, BASE + 8.2, z, { intensity: 0.7 });
    return lod;
  },
};

export default hall;
