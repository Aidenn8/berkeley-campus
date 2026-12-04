/**
 * Minor Hall Addition (University Eye Center): three floors of white concrete and ochre boards on a paved plaza that covers the ground floor, with the glazed
 * entrance and wing below it on the south, an ivy wall, a light court reached under a bridge, and stairs up to the plaza at both ends of Minor Hall.
 *
 * Sources, all looked at:
 * - Campus access page (dac.berkeley.edu, "Minor Hall Addition"): its two photographs, the south side from the road and the entrance. The columns were found by
 *   solving the first for the plan (bays of 8 m and one of 3 m), the bands of the floors from the same picture.
 * - Plaza 5.3 over the entrance at 99.8, its parapets 6.3, roof 17.75 with parapet 18.9, plant to 21.3, link to Minor Hall 13.4, the road: USGS lidar 2021; NAIP aerial.
 * - Outline with the court, bridge, stairs and walks at level 2: OpenStreetMap relation 14526854 and ways 1090888145 to 1090888164.
 * No photograph shows the north, the ends or the court: the north repeats the south, the rest is plain concrete.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { along, tube } from '../newer/parts';
import { curtain, edges, facade, plant, ribbon, roofDeck } from '../north/flat';
import { flight, parapet, type Face } from '../north/parts';
import { ivy } from '../town/houses';

const BASE = 99.81;
export const F = new Frame(237.661, 68.913, (-4.38 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
type Ground = (u: number, v: number) => number;

const CONC = 0xd3d0c8, WORN = 0xb9b0a2, OCHRE = 0xb08c62, DARK = 0x36383a, IVY = 0x2f4a2c, STONE = 0xb1aaa1, STEEL = 0x8d908f, GRAVEL = 0xbdbab2;
export const DECK = 5.3; const RIM = 6.3, ROOF = 17.75, TOP = 18.9;
/** Outline of the plaza, from its north-west corner down the west side, along the south and back. */
const RING: UV[] = [[-24.2, -19], [-24.1, -6.1], [-27, -6.1], [-26.9, 23.9], [-22.9, 24], [-22.7, 28.1], [-16, 28.2], [-10.3, 22], [-2.4, 22], [-2.4, 27.7], [22.2, 27.7], [22.2, 21.5], [27, 21.5], [26.7, -21.8], [21.5, -21.8], [21.5, -28.3], [0.2, -28.3], [0.3, -12.1], [-9.9, -12.1], [-9.9, -19]];
const COURT: UV[] = [[-13.8, 2.15], [-13.8, -6.1], [-9.9, -6.1], [-9.9, -8.65], [0.3, -8.65], [0.3, 2.15]];
const S = { w: -21.9, e: 19.4, n: 2.15, s: 21.7 }, LINK = { e: 26.8, s: 18.7, top: 13.4 }, SLAB: UV[] = [[S.w, S.s], [S.e, S.s], [S.e, S.n], [S.w, S.n]];
/** Columns of the long sides, floors as window from, to, boards over it to, boards under it from. */
const COLS = [-18.3, -10.3, -2.4, 0.6, 8.7, 16.7], FLOORS = [[5.75, 7.7, 8.55, 5.45], [10.75, 12, 12.75, 10.1], [14.8, 16.1, 16.95, 14.2]];
/** Stairs: u0, u1, v of the foot, v of the head. */
export const STAIRS: [number, number, number, number][] = [[22.45, 24.95, 26.9, 21.5], [22, 24.4, -25.6, -21.8]];
const RIMS: UV[][] = [[[21.35, -21.8], [21.35, -28.15], [0.35, -28.15], [0.45, -11.95], [-10.05, -11.95], [-10.05, -18.85], [-24.05, -18.85], [-23.95, -5.95], [-26.85, -5.95], [-26.75, 23.75], [-22.75, 23.85], [-22.55, 27.95], [-16.07, 28.05], [-10.55, 22.05]], [[-2.25, 22.1], [-2.25, 27.55], [22.05, 27.55], [22.05, 21.5]], [[-13.95, 2.1], [-13.95, -6.25], [-10.05, -6.25], [-10.05, -8.8], [0.45, -8.8], [0.45, 2.1]], [[25.1, 21.35], [26.9, 21.35]], [[24.55, -21.65], [26.65, -21.65]]];
const PLANT: [number, number, number, number, number][] = [[6.7, 15.8, 4.8, 8, 21.3], [8.7, 15.6, 13.8, 18.2, 21.3], [1.7, 7.2, 13.8, 18.2, 21.2], [0.7, 2.2, 4.8, 13.8, 20.6], [2.2, 15.8, 8, 13.8, 19.6], [-16.2, -13.2, 12.7, 18.7, 20.9], [-9.2, -6.7, 12.7, 16.2, 20.3], [-4.3, -1.7, 12.7, 16.2, 20.3]];

/** Long side: ribbons of windows between boards and white beams, behind columns. */
function side(k: HallKit, w: WallRef, len: number, s: (u: number) => number, y0: number): void {
  const C = COLS.map(s).sort((a, b) => a - b), near = k.detail < 2, o = { frame: DARK, blinds: 0.2, blindColor: 0xc9c6bd, depth: 0.3 };
  facade(k, { w, len }, [{ y0, y1: TOP, color: CONC }], o, (f: Face) => {
    for (let i = 0; i + 1 < C.length; i++) for (const [a, b, top, low] of FLOORS) {
      const p = C[i] + 0.3, q = C[i + 1] - 0.3; if (near) ribbon(f, p, q, a, b, 1.25, { panes: a < 6 ? [1, 2] : undefined, depth: 0.3, mullion: 0.09 }); else f.open({ s0: p, s1: q, y0: a, y1: b, depth: 0.3 });
      f.then(() => { k.wbox('stone', w, p, q, b, top, 0, 0.1, OCHRE, 'k'); k.wbox('stone', w, p, q, low, a, 0, 0.1, OCHRE, 'k'); if (!k.detail) for (const y of [(b + top) / 2, (low + a) / 2]) k.panel('stone', w, p, q, y - 0.012, y + 0.012, 0.106, 0x7d5d38); });
    }
  });
  for (const c of C) k.wbox('stone', w, c - 0.3, c + 0.3, y0, 17.3, 0, 0.5, CONC, 'kb'); if (!near) return;
  for (const y of [8.55, 12.75, 16.95]) k.wbox('stone', w, C[0] - 0.3, C[C.length - 1] + 0.3, y, y + (y > 16 ? 0.35 : y > 12 ? 1.45 : 1.55), 0, 0.22, CONC, 'k'); if (!k.detail) for (const y of [9.4, 13.5, 17.3]) k.panel('stone', w, 0, len, y, y + 0.03, 0.226, 0xa9a69e);
}

/** Barn lamps on goosenecks along the south side. */
const LAMPS: UV[] = [[-14.4, 9.35], [-6.3, 9.35], [4.7, 9.35], [12.7, 9.35]];
function lamps(k: HallKit): void { if (k.detail > 1) return; for (const [u, y] of LAMPS) { const v = S.s + 0.22; tube(k, [u, y, v], [u, y + 0.35, v + 0.35], 0.025, 4, DARK); tube(k, [u, y + 0.35, v + 0.35], [u, y, v + 0.7], 0.025, 4, DARK); k.column('metal', u, v + 0.7, y - 0.3, y, 0.3, 0.07, DARK, k.detail ? 6 : 10); } }

function plinth(k: HallKit, g: Ground): void {
  const near = k.detail < 2, gy = (w: WallRef, s: number): number => g(...along(w, s, 0.5));
  for (const { w, len, i } of edges(RING)) {
    if (i === 17) { k.quad('stone', [0.3, 4.4, -12.1], [-9.9, 4.4, -12.1], [-9.9, DECK, -12.1], [0.3, DECK, -12.1], CONC); continue; }
    if (i === 7) { entrance(k, w, len, gy(w, len / 2)); continue; }
    const wing = i === 5 || i === 6, worn = i > 2 && i < 7; facade(k, { w, len }, [{ y0: -1, y1: DECK, color: worn ? WORN : CONC }], { frame: DARK, depth: 0.3 }, (f) => { if (!wing) return; const a = 0.35, b = len - (i === 6 ? 0.5 : 0.1), y0 = i === 5 ? 1.75 : 1.55; f.open({ s0: a, s1: b, y0, y1: 4.2, fill: 'none', depth: 0.32 }); f.then(() => { const r: WallRef = { p0: along(w, 0, -0.24), dir: w.dir }; curtain(k, r, a, b, y0, 4.2, 0.98, 0.66, DARK, { t: 0.07 }); }); });
    if (i === 8 || i === 9) ivy(k, w, i === 8 ? 0.4 : 0, len, 0.6, DECK + 0.12, (s, y) => (y < gy(w, s) - 0.2 ? 0 : y > 5 ? 0.9 : 1.2), IVY);
    if ((i > 2 && i < 7) || (i > 7 && i < 11)) { k.wbox('stone', w, 0, len, 5.5, 6.22, 0, 0.09, OCHRE, 'k'); if (near) { if (!k.detail) k.panel('stone', w, 0, len, 5.85, 5.875, 0.096, 0x7d5d38); const [a, b] = [P(w, 0, 6.62, -0.15), P(w, len, 6.62, -0.15)]; tube(k, a, b, 0.05, k.detail ? 4 : 6, STEEL); for (let s = 0.3; s < len; s += 2.4) tube(k, P(w, s, RIM, -0.15), P(w, s, 6.62, -0.15), 0.03, 4, STEEL); } }
    if (i === 8 && near) { k.wbox('wood', w, 0.5, 5.3, 3.35, 3.72, 0.12, 0.2, 0x7a5a36, ''); if (!k.detail) lettering(k, w, 2.9, 3.44, 'UNIVERSITY OF CALIFORNIA', 0.2, 0xd8b25a, 0.21); }
  }
  // court: its walls look inwards; the bridge leaves the way in open
  const C = COURT; for (let i = 0; i < C.length; i++) { const a = C[i], b = C[(i + 1) % C.length], { w, len } = wallAB(a, b); if (a[1] > 2 && b[1] > 2) continue; if (a[1] === -8.65 && b[1] === -8.65) { k.quad('stone', [a[0], 4.4, a[1]], [b[0], 4.4, b[1]], [b[0], DECK, b[1]], [a[0], DECK, a[1]], CONC); continue; } facade(k, { w, len }, [{ y0: -0.5, y1: DECK, color: CONC }], { frame: DARK, depth: 0.2 }, (f) => { if (len > 7) ribbon(f, 0.6, len - 0.6, 2, 3.9, 1.5, { depth: 0.2 }); }); }
  for (const [a, b] of [[[-9.9, -8.65], [-9.9, -12.1]], [[0.3, -12.1], [0.3, -8.65]]] as [UV, UV][]) facade(k, wallAB(a, b), [{ y0: -0.5, y1: DECK, color: CONC }], {}); k.quad('stone', [-9.9, 4.4, -12.1], [0.3, 4.4, -12.1], [0.3, 4.4, -8.65], [-9.9, 4.4, -8.65], CONC, 0.7);
  k.hpoly('paving', RING, [COURT], DECK, STONE); for (const l of RIMS) parapet(k, l, l.map(() => DECK - 0.02), l.map(() => RIM), 0.3, CONC);
  for (const [u0, u1, f, h] of STAIRS) { const y0 = g((u0 + u1) / 2, f), n = Math.round((DECK - y0) / 0.165), q = Math.sign(f); flight(k, [[u0, f], [u1, f]], [[u0, h], [u1, h]], y0, DECK, n, CONC); for (const u of q > 0 ? [u1 + 0.13] : [u1 + 0.13, u0 - 0.13]) parapet(k, [[u, f], [u, h]], [y0 - 0.8, y0 - 0.8], [y0 + 0.25, DECK + 0.25], 0.26, CONC); if (near) for (const u of [u0 + 0.1, u1 - 0.1]) { tube(k, [u, y0 + 0.95, f], [u, DECK + 0.95, h], 0.025, 4, STEEL); for (const t of [0, 0.5, 1]) tube(k, [u, y0 + (DECK - y0) * t, f + (h - f) * t], [u, y0 + (DECK - y0) * t + 0.95, f + (h - f) * t], 0.02, 4, STEEL); } }
}
const P = (w: WallRef, s: number, y: number, o: number): V3 => { const [u, v] = along(w, s, o); return [u, y, v]; };

/** Glass doors set back under the beam with the name. */
function entrance(k: HallKit, w: WallRef, len: number, g: number): void {
  const y1 = 3.95; for (const [a, b] of [[0, 0.45], [len - 0.45, len]]) k.wbox('stone', w, a, b, -1, y1, -0.9, 0, CONC, 'b'); k.wbox('stone', w, 0, len, y1, DECK, -0.9, 0.06, CONC, 't'); const r: WallRef = { p0: along(w, 0, -0.75), dir: w.dir };
  curtain(k, r, 0.45, len - 0.45, g + 0.02, y1, 1.15, 0.72, DARK, { lit: true, t: 0.07 }); k.quad('stone', P(w, 0.45, g + 0.03, -0.8), P(w, 0.45, g + 0.03, 0.1), P(w, len - 0.45, g + 0.03, 0.1), P(w, len - 0.45, g + 0.03, -0.8), STONE); if (k.detail === 2) return;
  for (const s of [4.75, 6.05]) k.wbox('metal', r, s, s + 0.1, g, g + 2.3, 0, 0.05, DARK, 'kb'); k.wbox('metal', r, 4.75, 6.15, g + 2.25, g + 2.37, 0, 0.05, DARK, 'k'); k.wbox('metal', r, 5.38, 5.5, g, g + 2.25, 0, 0.05, DARK, 'kb'); for (const s of [5.27, 5.58]) k.wbox('metal', r, s, s + 0.03, g + 0.9, g + 1.3, 0.05, 0.11, STEEL, '');
  lettering(k, w, len / 2, 4.3, 'UNIVERSITY EYE CENTER', 0.42, 0x6f6d68, 0.075, 0.13);
}

function slab(k: HallKit, g: Ground): void {
  const near = k.detail < 2;
  for (const { w, len, i } of edges(SLAB)) {
    if (i === 0) side(k, w, len, (u) => u - S.w, DECK - 0.02); else if (i === 2) side(k, w, len, (u) => S.e - u, DECK - 0.02);
    else { facade(k, { w, len }, [{ y0: DECK - 0.02, y1: TOP, color: CONC }], { frame: DARK }); if (near) for (const y of [9.4, 13.5, 17.3]) k.wbox('stone', w, 0, len, y, y + 0.05, 0, 0.03, 0xaeaba3, 'k'); }
  }
  // foot of the north side in the court
  facade(k, wallAB([0.3, S.n], [-13.8, S.n]), [{ y0: -0.5, y1: DECK, color: CONC }], { frame: DARK, depth: 0.2, ground: () => g(-6, 0) }, (f) => ribbon(f, 0.6, 13.5, 1.9, 4.1, 1.6, { panes: [1, 2], depth: 0.2 }));
  roofDeck(k, SLAB, ROOF, TOP, GRAVEL, 0xdad7cf, 0.4); for (const [u0, u1, v0, v1, y] of PLANT) if (near || y > 20.8) plant(k, u0, u1, v0, v1, ROOF, y, 0xcbccca, y > 21 ? 0.7 : 0);
  const R: UV[] = [[S.e, LINK.s], [LINK.e, LINK.s], [LINK.e, S.n], [S.e, S.n]]; for (const { w, len, i } of edges(R)) if (i % 2 === 0) facade(k, { w, len }, [{ y0: DECK - 0.02, y1: 13.9, color: CONC }], { frame: DARK, depth: 0.9 }, (f) => { for (const [a, b] of [[5.4, 8.2], [9.9, 12.2]]) ribbon(f, 0.5, len - 0.4, a, b, 2.1, { panes: [2, 2], depth: 0.9 }); }); roofDeck(k, R, LINK.top, 13.9, GRAVEL, 0xdad7cf, 0.3);
}

const lm: Landmark = {
  id: 'minor-hall-addition',
  name: 'Minor Hall Addition',
  replaces: ['r14526854'],
  views: [{ name: 'University Eye Center', pos: at(-13, 2.6, 44), target: at(-3, 6.5, 22) }],
  clearProps: [[-6.3, 23.5, 2.4], [23.7, 24, 2.6], [23.2, -24, 2.6], [-5, -10.4, 2.5]].map(([u, v, r]) => ({ x: F.x(u, v), z: F.z(u, v), r })),
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE, lod = buildLevels('minor-hall-addition', F, 38, hallMaterials(ctx), (k) => { plinth(k, g); slab(k, g); lamps(k); }, 60, 190);
    const kit = new HallKit(F), s = new Solids(ctx, kit), box = (u0: number, u1: number, v0: number, v1: number, y = DECK, y0 = -1): void => s.box(u0, u1, v0, v1, y0, y);
    box(-24.15, -9.9, -19, -6.1); box(-26.95, -13.8, -6.1, S.n); box(-26.95, S.w, S.n, 22); s.prism([[-26.9, 22], [-26.9, 23.9], [-22.9, 24], [-22.9, 22]], -1, DECK); s.prism([[-22.9, 22], [-22.7, 28.1], [-16, 28.2], [-10.3, 22]], -1, DECK); box(-2.4, 22.2, S.s, 27.7); box(S.e, 27, S.n, 21.5); box(0.3, 26.75, -21.8, S.n); box(0.25, 21.5, -28.3, -21.8); box(-9.9, 0.3, -12.1, -8.65, DECK, 4.4);
    box(S.w, S.e, S.n, S.s, ROOF); box(S.e, LINK.e, S.n, LINK.s, LINK.top, DECK); for (const [u0, u1, v0, v1, y] of PLANT) box(u0, u1, v0, v1, y, ROOF); box(-10.3, -2.4, 21.2, 21.8, DECK); for (const l of RIMS) parapet(kit, l, l.map(() => DECK - 0.1), l.map(() => RIM), 0.3, 0, undefined, s);
    for (const [u0, u1, f, h] of STAIRS) { const y0 = g((u0 + u1) / 2, f); flight(kit, [[u0, f], [u1, f]], [[u0, h], [u1, h]], y0, DECK, Math.round((DECK - y0) / 0.165), 0, s); for (const u of f > 0 ? [u1 + 0.13] : [u1 + 0.13, u0 - 0.13]) parapet(kit, [[u, f], [u, h]], [y0 - 0.8, y0 - 0.8], [y0 + 0.25, DECK + 0.25], 0.26, 0, undefined, s); }
    for (const [u, y] of LAMPS) ctx.addLamp(...at(u, y - 0.35, S.s + 0.95), { intensity: 0.5 });
    return lod as THREE.Object3D;
  },
};

export default lm;
