/**
 * Koshland Hall: white concrete panels in a cross of gabled, tiled ranges with round vents in the gables, square teal windows in rows, a
 * glazed bay between the two middle gables of the east front, and an entrance behind round columns on the south.
 *
 * Sources, all looked at:
 * - Openverse (Flickr): the whole east front from the lawn; the corner on Hearst Avenue at dusk (north front and its return).
 * - Campus access page (dac.berkeley.edu): the south entrance with its name, lamps and inlaid tiles; the doors.
 * - Eaves 19.3, ridges 23.1 and 27.2, slope 0.6, roof well 19.3, chimneys 29.5: USGS lidar 2021; NAIP aerial.
 * The west side has no photograph and repeats the east front without its glazed bay.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type UV, type V3, type WallRef } from '../halls/kit';
import { curtain, edges, plant } from '../north/flat';
import { Face, envelope, gable, layRoof, pE, pN, pS, pW, rect, roofSolids, type Wing } from '../north/parts';

const BASE = 72.62;
const F = new Frame(-622.548, -202.8169, (-3.972 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const WALL = 0xcac6ba, SILL = 0xbab6aa, TEAL = 0x4b7077, TEAL2 = 0x5f868c, TILE = 0x9d5a49, EAVE = 0x6a4b43;
const Y = 19.3, SL = 0.59, CAP = { a: 0, b: 0, c: 23.1 }, WELL = { u0: -16, u1: 17.7, v0: -7, v1: 7.9 }, CU0 = -5.9, CU1 = 7.6, RC = { u0: -7.6, u1: 9.3, v: 24.9, y: 6.3 };
const WINGS: Wing[] = [
  { poly: rect(-24.8, 25.8, WELL.v1, 14.5), planes: [pS(14.5, Y, SL)] }, { poly: rect(-24.8, 25.8, -13.7, WELL.v0), planes: [pN(-13.7, Y, SL)] },
  { poly: rect(WELL.u1, 25.8, 1.3, WELL.v1), planes: [pN(1.3, Y, SL)] }, { poly: rect(-24.8, WELL.u0, 1.3, WELL.v1), planes: [pN(1.3, Y, SL)] },
  { poly: rect(WELL.u1, 25.8, WELL.v0, -0.4), planes: [pS(-0.4, Y, SL)] }, { poly: rect(-24.8, WELL.u0, WELL.v0, -0.4), planes: [pS(-0.4, Y, SL)] },
  { poly: rect(WELL.u1, 25.6, WELL.v0, WELL.v1), planes: [pE(25.6, Y, 0.55), CAP] }, { poly: rect(-24.6, WELL.u0, WELL.v0, WELL.v1), planes: [pW(-24.6, Y, 0.55), CAP] },
  { poly: rect(-15.3, 17.2, 15, 28.2), planes: [pS(28.2, Y, SL), pN(15, Y, SL)] }, { poly: rect(-15.2, 17.1, WELL.v1, 21.6), planes: [pW(-15.2, Y, SL), pE(17.1, Y, SL), CAP] },
  { poly: rect(-16.4, 17.2, -27.9, -14.6), planes: [pN(-27.9, Y, SL), pS(-14.6, Y, SL)] }, { poly: rect(-16.3, 17.1, -21.3, WELL.v0), planes: [pW(-16.3, Y, SL), pE(17.1, Y, SL), CAP] },
  { poly: rect(CU0, CU1, 9, 28.2), planes: [pS(28.2, Y, SL), pN(1, Y, SL)] }, { poly: rect(CU0, CU1, -27.9, -9.3), planes: [pN(-27.9, Y, SL), pS(-0.4, Y, SL)] },
];
const RING: UV[] = [[-14.9, 27.8], [16.8, 27.8], [16.8, 14.1], [25.4, 14.1], [25.4, -13.3], [16.8, -13.3], [16.8, -27.5], [-16, -27.5], [-16, -13.3], [-24.4, -13.3], [-24.4, 14.1], [-14.9, 14.1]];
/** Windows of each side: middle (metres from the left end) and width. */
const n17 = (from: number, step: number, n: number): [number, number][] => Array.from({ length: n }, (_, i) => [from + i * step, 1.75]);
const MID: [number, number][] = [[2.6, 1.25], [7.75, 1.25], [11.55, 2.5], [15.9, 2.5], [19.7, 1.25], [24.8, 1.25]], LOWS: [number, number][] = [[2.5, 1.2], [7.5, 1.2], [11.4, 2.2]], HIGHS: [number, number][] = [[2.4, 2.2], [6.4, 1.2], [11.5, 1.2]], RET: [number, number][] = [[2.3, 1.9], [5.9, 1.9]];
const SIDES: [number, number][][] = [n17(2.7, 2.92, 10), LOWS, RET, MID, RET, HIGHS, n17(3.2, 2.94, 10), LOWS, RET, MID, RET, HIGHS];
const ROWS: [number, number][] = [[3.85, 6.1], [7.75, 10.05], [11.7, 14], [15.65, 18]];
type Ground = (u: number, v: number) => number;

/** Round vent in a gable. */
function vent(k: HallKit, w: WallRef, s: number, y: number): void {
  if (k.detail === 2) return;
  const disc = (r: number, o: number, c: number): void => { const n = k.detail ? 10 : 18; k.poly('stone', Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, q = s + Math.cos(a) * r; return [w.p0[0] + w.dir[0] * q - w.dir[1] * o, y + Math.sin(a) * r, w.p0[1] + w.dir[1] * q + w.dir[0] * o] as V3; }), c); };
  disc(1, 0.02, 0xa5a297); disc(0.88, 0.03, 0x7f8880); if (k.detail === 0) for (let i = -3; i < 4; i++) { const h = i * 0.22, b = Math.sqrt(0.77 - h * h); k.panel('stone', w, s - b, s + b, y + h - 0.03, y + h + 0.03, 0.045, 0xa3aaa0); }
}

function make(k: HallKit, g: Ground): void {
  const J = { pitch: 0.98, dark: 0.88, w: 0.03 };
  edges(RING).forEach(({ w, len, i }) => {
    const gs = (s: number): number => g(w.p0[0] + w.dir[0] * s - w.dir[1] * 0.6, w.p0[1] + w.dir[1] * s + w.dir[0] * 0.6), o = { frame: TEAL, depth: 0.35, blinds: 0.45, blindColor: 0xaebab0, ground: gs }, sx = (u: number): number => u - w.p0[0];
    const put = (f: Face, rows: [number, number][]): void => SIDES[i].forEach(([s, wd]) => rows.forEach(([a, b]) => {
      if (!f.open({ s0: s - wd / 2, s1: s + wd / 2, y0: a, y1: b, panes: [wd > 1.5 ? 4 : 2, 4] })) return;
      f.then(() => { if (k.detail < 2) k.wbox('stone', w, s - wd / 2 - 0.12, s + wd / 2 + 0.12, a - 0.16, a, 0, 0.14, SILL, 'k'); if (k.detail === 0) { for (const [p, q, c, d] of [[-0.34, 0.34, a + 0.72, a + 0.82], [-0.34, 0.34, b - 0.7, b - 0.6], [-0.34, -0.25, a + 0.82, b - 0.7], [0.25, 0.34, a + 0.82, b - 0.7]]) k.panel('stone', w, s + p, s + q, c, d, -0.29, TEAL2); } });
    }));
    if (i === 0) {
      const f = new Face(k, w, len, [{ y0: RC.y, y1: Y - 0.1, color: WALL, joints: J }], { ...o, ground: undefined }); put(f, ROWS.slice(1)); f.done();
      for (const [a, b] of [[0, sx(RC.u0)], [sx(RC.u1), len]]) { new Face(k, { p0: [w.p0[0] + a, w.p0[1]], dir: w.dir }, b - a, [{ y0: -0.6, y1: RC.y, color: WALL, joints: J }], o).done(); if (k.detail < 2) k.wbox('stone', w, a, b, 4.05, 4.25, 0, 0.12, SILL, 'k'); }
      lettering(k, w, sx(12.6), 5.35, 'KOSHLAND', 0.32, 0x565a57, 0.02, 0.22); lettering(k, w, sx(12.6), 4.85, 'HALL', 0.32, 0x565a57, 0.02, 0.22);
      for (const [s] of SIDES[0]) { if (k.detail < 2) { k.column('stone', w.p0[0] + s, w.p0[1] + 0.2, 6.68, 6.95, 0.2, 0.2, 0xe4e3dc, 8); k.alwaysLit = true; k.column('glass', w.p0[0] + s, w.p0[1] + 0.2, 6.5, 6.68, 0.08, 0.2, 0xffffff, 8); k.alwaysLit = false; } if (k.detail === 0) for (const q of [-0.95, 0.75]) { k.panel('stone', w, s + q, s + q + 0.55, 7.0, 7.32, 0.02, 0xb9b5a8); for (const d of [0.05, 0.19]) k.panel('stone', w, s + q + 0.06, s + q + 0.49, 7 + d, 7.08 + d, 0.03, 0xb99a6e); } }
      return;
    }
    const f = new Face(k, w, len, [{ y0: -0.8, y1: Y - 0.1, color: WALL, joints: J }], o); put(f, ROWS); for (const [s, wd] of SIDES[i]) if (gs(s) < 1) f.open({ s0: s - wd / 2, s1: s + wd / 2, y0: 1.5, y1: 2.8, panes: [2, 2] });
    f.then(() => { if (k.detail < 2) for (const [a, b] of i === 3 ? [[0, 12.85], [15.15, len]] : [[0, len]]) if (gs((a + b) / 2) < 3.2) k.wbox('stone', w, a, b, 3.35, 3.55, 0, 0.1, SILL, 'k'); });
    f.done();
    if (i === 3) { const c = len / 2 + 0.05, y = gs(c); curtain(k, { p0: [w.p0[0] + 0.08, w.p0[1]], dir: w.dir }, 12.82, 15.18, y - 0.1, 18.6, 0.6, 1.3, TEAL2, { lit: true, t: 0.06 }); if (k.detail < 2) { for (const q of [-0.98, 0.04]) k.wbox('stone', w, c + q, c + q + 0.94, y, y + 2.2, 0.1, 0.14, TEAL, 'k'); for (const q of [-0.82, 0.2]) k.wbox('glassDark', w, c + q, c + q + 0.62, y + 0.25, y + 2.05, 0.14, 0.15, 0x3a474a, 'k'); k.wbox('stone', w, 12.75, 15.25, 18.6, 18.85, 0, 0.25, EAVE, 'k'); } }
  });
  // open ground floor on the south
  const back: WallRef = { p0: [RC.u0, RC.v], dir: DIR.S }, L = RC.u1 - RC.u0, gr = g(1, 26.5), S = RING[0][1];
  curtain(k, back, 0, L, gr - 0.1, RC.y, 0.95, 0.85, TEAL, { lit: true, t: 0.06 }); k.hpoly('stone', rect(RC.u0, RC.u1, RC.v, S), [], RC.y, 0xa4a299, true);
  k.wall({ p0: [RC.u0, S], dir: DIR.E }, S - RC.v, gr - 0.6, RC.y, [], { color: WALL, depth: 0.1 }); k.wall({ p0: [RC.u1, RC.v], dir: DIR.W }, S - RC.v, gr - 0.6, RC.y, [], { color: WALL, depth: 0.1 });
  for (const u of [-2.25, 3.95]) k.column('stone', u, S - 0.5, gr - 0.5, RC.y, 0.42, 0.42, 0xc4c1b5, k.detail ? 8 : 16);
  if (k.detail < 2) { for (const q of [8.0, 9.0]) { k.wbox('wood', back, q, q + 0.96, gr, gr + 2.4, 0.05, 0.11, 0x9a6b43, 'k'); for (const h of [0.2, 0.95, 1.7]) k.wbox('glassDark', back, q + 0.13, q + 0.83, gr + h, gr + h + 0.62, 0.11, 0.12, 0x39443f, 'k'); } for (const u of [-5, 0.9, 6.5]) { k.alwaysLit = true; k.box('glass', u - 0.25, u + 0.25, RC.y - 0.04, RC.y, 26, 26.5, 0xffffff, 't'); k.alwaysLit = false; } }
  // roofs, gables with their vents, chimneys, well
  layRoof(k, WINGS, envelope(WINGS), { color: TILE, lay: 'seam', pitch: 0.42, fascia: 0.36, fasciaColor: EAVE, soffitColor: EAVE, mat: 'tile' });
  for (const [u, a, b, dir] of [[16.8, 15, 27.8, DIR.E], [16.8, -27.5, -14.6, DIR.E], [25.4, 1.3, 14.1, DIR.E], [25.4, -13.3, -0.4, DIR.E], [-14.9, 15, 27.8, DIR.W], [-16, -27.5, -14.6, DIR.W], [-24.4, 1.3, 14.1, DIR.W], [-24.4, -13.3, -0.4, DIR.W]] as [number, number, number, UV][]) {
    const w: WallRef = { p0: [u, dir === DIR.W ? a : b], dir }, l = b - a; gable(k, w, [[0, Y - 0.12], [l, Y - 0.12], [l, Y + 0.02], [l / 2, Y - 0.1 + (l / 2) * SL], [0, Y + 0.02]], WALL); vent(k, w, l / 2, 20.5);
  }
  for (const [u, dir] of [[CU0 + 0.1, DIR.W], [CU1 - 0.1, DIR.E]] as [number, UV][]) for (const [a, r, b, e] of [[21.6, 14.6, 9, 1], [-21.2, -14.1, -9.3, -1]]) { const P = (v: number, y: number): V3 => [u, y, v], q = [P(a, 22.2), P(a, 23), P(r, 27.1), P(b, 24.1), P(b, 22.2)]; k.poly('stone', (dir === DIR.W) === (e > 0) ? q : q.reverse(), 0xc1beb2); }
  for (const u of [-4.2, 6.1]) for (const v of [14.6, -14.2]) { k.box('stone', u - 1.55, u + 1.55, 24, 29, v - 2, v + 2, WALL, 'b'); k.box('stone', u - 1.66, u + 1.66, 29, 29.35, v - 2.12, v + 2.12, EAVE, ''); }
  k.hpoly('stone', rect(WELL.u0, WELL.u1, WELL.v0 - 2.3, WELL.v1 + 1.1), [], Y, 0xbfc0be);
  for (const [p0, dir, l] of [[[WELL.u1, WELL.v1], DIR.N, WELL.u1 - WELL.u0], [[WELL.u0, WELL.v0], DIR.S, WELL.u1 - WELL.u0], [[WELL.u0, WELL.v1], DIR.E, WELL.v1 - WELL.v0], [[WELL.u1, WELL.v0], DIR.W, WELL.v1 - WELL.v0]] as [UV, UV, number][]) k.panel('stone', { p0, dir }, 0, l, Y, 22.95, 0, 0xb8b5ab);
  for (const [v, dir] of [[9, DIR.N], [-9.3, DIR.S]] as [number, UV][]) k.panel('stone', { p0: [dir === DIR.N ? CU1 : CU0, v], dir }, 0, CU1 - CU0, 22.2, 24.1, 0, 0xb8b5ab);
  plant(k, 7, 12.8, -3.6, 2.2, Y, 23.9, 0xb9bcbb, 0.5);
}

const hall: Landmark = {
  id: 'koshland-hall',
  name: 'Koshland Hall',
  replaces: ['w24024682'],
  views: [{ name: 'Koshland Hall, the entrance', pos: at(10, 6, 46), target: at(1, 11, 27) }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('koshland-hall', F, 42, hallMaterials(ctx), (k) => make(k, g), 60, 190);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F);
    s.box(-24.4, 25.4, -13.3, 14.1, -1, Y); s.box(-16, 16.8, -27.5, -13.2, -1, Y); s.box(-14.9, 16.8, 14, RC.v, -1, Y); s.box(-14.9, RC.u0, RC.v, 27.8, -1, Y); s.box(RC.u1, 16.8, RC.v, 27.8, -1, Y); s.box(RC.u0, RC.u1, RC.v, 27.8, RC.y, Y);
    for (const u of [-2.25, 3.95]) s.post(u, 27.3, 0.42, 1, RC.y); for (const u of [-4.2, 6.1]) for (const v of [14.6, -14.2]) s.box(u - 1.55, u + 1.55, v - 2, v + 2, 23, 29.35); s.box(7, 12.8, -3.6, 2.2, Y, 23.9);
    roofSolids(s, walk, WINGS, envelope(WINGS), Y - 0.5, 0.5); s.walk(walk, 'koshland-roof');
    ctx.addLamp(F.x(0.9, 26.3), BASE + 5.9, F.z(0.9, 26.3), { intensity: 1 });
    return lod as THREE.Object3D;
  },
};

export default hall;
