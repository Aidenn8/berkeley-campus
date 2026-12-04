/**
 * Weill Hall (the Life Sciences Addition): a long concrete block with grooved walls, a small square grid over every window, round and square
 * openings under the tiled roof, and at its cut north-east corner an open lattice of beams and columns five floors high before folded glass.
 *
 * Sources, all looked at:
 * - Openverse (Flickr): the corner with its lattice by day (four pictures) and at night (four); campus access page (dac.berkeley.edu): the
 *   corner from the north-east, the east side with the bridge, the doors with their round windows.
 * - Eaves 28.7, slope 0.6, ridge 34.6, the open trench of machines along the ridge (28.7): USGS lidar 2021; NAIP aerial.
 * The west and south sides and the south-west cut corner have no photograph and carry the windows of the others.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { eave } from '../campus/parts';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, lettering, type UV, type V3, type WallRef } from '../halls/kit';
import { along } from '../newer/parts';
import { curtain, edges, offset, plant } from '../north/flat';
import { Face, envelope, layRoof, pE, pN, pS, pW, rect, roofSolids, type Wing } from '../north/parts';

const BASE = 68.23;
const F = new Frame(-477.4545, 76.1365, (-16.875 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const CONC = 0xb5b0a4, PALE = 0xbdb9ae, TEAL = 0x557f7a, TILE = 0x9d5a49, EAVE = 0x7a4a40, STEEL = 0xa3a5a2;
const Y = 28.7, SL = 0.6, G = 3.5, L = [7.6, 11.8, 16, 20.2, 24.4], CAP = { a: 0, b: 0, c: 34.6 }, T = { u: 5.2, v: 37 }, VOID = 3.6, DEEP = 3.5;
/** Walls: south, east, the cut corner with the lattice, north, west, the other cut corner. */
const RING: UV[] = [[-5.7, 46.7], [16, 46.7], [16, -36.3], [5.6, -46.7], [-16, -46.7], [-16, 36.4]], NE = 2;
const RIM = offset(RING, -0.3), P6 = [pS(47, Y, SL), pE(16.3, Y, SL), eave(RIM[2], RIM[3], Y, SL), pN(-47, Y, SL), pW(-16.3, Y, SL), eave(RIM[5], RIM[0], Y, SL), CAP];
const WINGS: Wing[] = [
  { poly: [[T.u, 47], [16.3, 47], RIM[2], RIM[3], [T.u, -47]], planes: P6 }, { poly: [[-16.3, RIM[5][1]], RIM[0], [-T.u, 47], [-T.u, -47], [-16.3, -47]], planes: P6 },
  { poly: rect(-T.u, T.u, T.v, 47), planes: P6 }, { poly: rect(-T.u, T.u, -47, -T.v), planes: P6 },
];
type Ground = (u: number, v: number) => number;

/** Beam between two points, `h` either side of its line. */
const bar = (k: HallKit, a: UV, b: UV, y0: number, y1: number, h: number, c = PALE): void => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); k.wbox('stone', { p0: a, dir: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }, 0, l, y0, y1, -h, h, c, ''); };
const post = (k: HallKit, p: UV, d: UV, y0: number, y1: number, h = 0.36): void => k.wbox('stone', { p0: [p[0] - d[0] * h, p[1] - d[1] * h], dir: d }, 0, 2 * h, y0, y1, -h, h, PALE, 'tb');

/** Round or square opening under the eaves. */
function eye(k: HallKit, w: WallRef, s: number, round: boolean): void {
  if (k.detail === 2) return; const y = 26.5;
  if (!round) { k.wbox('stone', w, s - 0.72, s + 0.72, y - 0.72, y + 0.72, 0, 0.04, PALE, 'k'); k.wbox('glass', w, s - 0.58, s + 0.58, y - 0.58, y + 0.58, 0.04, 0.05, 0xffffff, 'k'); return; }
  const n = k.detail ? 10 : 18, disc = (m: 'stone' | 'glass', r: number, o: number, c: number): void => k.poly(m, Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, q = s + Math.cos(a) * r; return [w.p0[0] + w.dir[0] * q - w.dir[1] * o, y + Math.sin(a) * r, w.p0[1] + w.dir[1] * q + w.dir[0] * o] as V3; }), c);
  disc('stone', 0.86, 0.04, PALE); disc('glass', 0.7, 0.05, 0xffffff);
}

function lattice(k: HallKit, g: Ground): void {
  const E = edges(RING), a = E[NE - 1], c = E[NE], b = E[NE + 1], I = edges(offset(RING, 0.42)), n = (w: WallRef): UV => [-w.dir[1], w.dir[0]];
  const p = along(a.w, a.len - VOID), q = along(b.w, VOID), r1 = along(a.w, a.len - VOID, -DEEP), r3 = along(b.w, VOID, -DEEP), J = { pitch: 0.7, dark: 0.82, w: 0.035 };
  const fl = g(along(c.w, c.len / 2, -2)[0], along(c.w, c.len / 2, -2)[1]), na = n(a.w), nb = n(b.w);
  new Face(k, { p0: p, dir: [-na[0], -na[1]] }, DEEP, [{ y0: G - 1, y1: L[4], color: CONC, joints: J }]).done(); new Face(k, { p0: r3, dir: nb }, DEEP, [{ y0: G - 1, y1: L[4], color: CONC, joints: J }]).done();
  // folded glass at the back, with a folded beam before it on every floor
  const z = (out: number): UV[] => { const l = Math.hypot(r3[0] - r1[0], r3[1] - r1[1]), w: WallRef = { p0: r1, dir: [(r3[0] - r1[0]) / l, (r3[1] - r1[1]) / l] }; return [0, 0.25, 0.5, 0.75, 1].map((t, i) => along(w, l * t, out + (i % 2 ? 1.5 : 0))); };
  const back = z(0), front = z(0.75); k.hpoly('stone', [p, along(c.w, 0), along(c.w, c.len), q, r3, ...back.slice(1, 4).reverse(), r1], [], L[4] - 0.6, 0xa19d92, true);
  for (let i = 0; i < 4; i++) {
    const l = Math.hypot(back[i + 1][0] - back[i][0], back[i + 1][1] - back[i][1]), w: WallRef = { p0: back[i], dir: [(back[i + 1][0] - back[i][0]) / l, (back[i + 1][1] - back[i][1]) / l] };
    [fl - 0.1, ...L.slice(0, 4)].forEach((y, j) => { k.alwaysLit = j === 0 ? true : 'mixed'; curtain(k, w, 0, l, y, L[j] - (j === 4 ? 0.6 : 0), j ? 1.3 : 1.9, j ? 1.6 : 2.9, TEAL, { lit: true, t: 0.07 }); k.alwaysLit = false; });
    if (k.detail < 2) for (const y of L.slice(0, 4)) bar(k, front[i], front[i + 1], y - 0.65, y, 0.2, 0xa9a599);
    if (k.detail === 0) for (const y of L.slice(0, 4)) { bar(k, along(w, 0.1, 0.12), along(w, l - 0.1, 0.12), y + 1.0, y + 1.12, 0.03, TEAL); }
  }
  // doors with round windows
  const m = back[2], cd = c.w.dir, dw: WallRef = { p0: [m[0] + n(c.w)[0] * 1.35 - cd[0] * 2, m[1] + n(c.w)[1] * 1.35 - cd[1] * 2], dir: cd };
  if (k.detail < 2) { k.wbox('stone', dw, 0, 4, fl, fl + 3, -0.2, 0, TEAL, 'k'); for (let i = 0; i < 4; i++) { const s = 0.14 + i * 0.94; k.wbox('metal', dw, s, s + 0.88, fl + 0.04, fl + 2.3, 0, 0.05, STEEL, 'k'); k.alwaysLit = true; for (const h of [0.72, 1.62]) k.poly('glass', Array.from({ length: 12 }, (_, t) => { const x = s + 0.44 + Math.cos((t / 12) * 6.2832) * 0.28; return [dw.p0[0] + dw.dir[0] * x - dw.dir[1] * 0.06, fl + h + Math.sin((t / 12) * 6.2832) * 0.28, dw.p0[1] + dw.dir[1] * x + dw.dir[0] * 0.06] as V3; }), 0xffffff); k.alwaysLit = false; } k.wbox('stone', dw, 0.5, 3.5, fl + 2.42, fl + 2.92, 0, 0.06, 0x35564d, 'k'); lettering(k, dw, 2, fl + 2.6, 'LIFE SCIENCES ADDITION', 0.16, 0xd7dbd2, 0.07, 0.2); }
  // lattice: posts and beams in the plane of the walls
  const ia = I[NE - 1], ic = I[NE], ib = I[NE + 1], A = along(ic.w, 0), B = along(ic.w, ic.len), sa = along(ia.w, ia.len - 2.3), sb = along(ib.w, 2.3), wa = along(ia.w, ia.len - VOID - 0.3), wb = along(ib.w, VOID + 0.3), X = (s: number): UV => along(ic.w, s), M = ic.len / 2;
  for (const [s, d] of [[sa, ia.w.dir], [sb, ib.w.dir]] as [UV, UV][]) post(k, s, d, fl - 0.5, L[4] - 0.6); for (const s of [2, ic.len - 2]) post(k, X(s), cd, fl - 0.5, L[4] - 0.6); post(k, X(M), cd, L[2], L[4] - 0.6);
  for (const s of [4.7, ic.len - 4.7]) { const o = along(ic.w, s, 0.15); k.column('stone', o[0], o[1], fl - 0.5, L[2] - 1.1, 0.52, 0.52, PALE, k.detail ? 8 : 18); }
  L.slice(0, 4).forEach((y, i) => { const h = 0.72; bar(k, wa, A, y - h, y, 0.3); bar(k, B, wb, y - h, y, 0.3); if (i < 2) { bar(k, A, X(2), y - h, y, 0.3); bar(k, X(ic.len - 2), B, y - h, y, 0.3); if (k.detail < 2) { bar(k, X(2), front[1], y - 0.65, y, 0.2, 0xa9a599); bar(k, front[3], X(ic.len - 2), y - 0.65, y, 0.2, 0xa9a599); } } else bar(k, A, B, y - h, y, 0.3); });
  k.wbox('stone', ic.w, 1.5, ic.len - 1.5, L[2] - 1.15, L[2] + 0.05, -0.35, 0.5, PALE, '');
  for (const [s0, s1] of [[0.2, 2], [ic.len - 2, ic.len - 0.2]]) bar(k, X(s0), X(s1), fl - 0.6, fl + 0.75, 0.25); bar(k, wa, A, fl - 1, fl + 0.75, 0.25); bar(k, B, wb, fl - 1, fl + 0.75, 0.25);
  if (k.detail < 2) for (const s of [2.6, ic.len - 3.1]) k.wbox('stone', c.w, s, s + 0.5, fl - 0.5, fl + 0.6, 0.4, 5.4, 0xaaa69b, 'b');
}

function make(k: HallKit, g: Ground): void {
  const J = { pitch: 0.7, dark: 0.88, w: 0.03 };
  edges(RING).forEach(({ w, len, i }) => {
    const gs = (s: number): number => g(w.p0[0] + w.dir[0] * s - w.dir[1] * 0.6, w.p0[1] + w.dir[1] * s + w.dir[0] * 0.6), short = len < 16, n = short ? 3 : Math.round((len - VOID) / 3.95), from = i === NE + 1 ? VOID : 0, span = len - (i === NE + 1 || i === NE - 1 ? VOID : 0), p = span / n;
    const top = new Face(k, w, len, [{ y0: L[4] - (i === NE ? 0.6 : 0), y1: Y - 0.1, color: CONC, joints: { ...J, pitch: 0.45 } }], { depth: 0.2 }); top.done(); const m = short ? 3 : Math.round(len / 3.95); for (let j = 0; j < m; j++) eye(k, w, short ? len / 2 + (j - 1) * 4.1 : ((j + 0.5) * len) / m, short ? j === 1 : j % 2 === 0); if (k.detail < 2) k.wbox('stone', w, 0, len, L[4] - 0.45, L[4] + 0.1, 0, 0.1, PALE, 'k');
    if (i === NE) return;
    const lw: WallRef = { p0: along(w, from), dir: w.dir }, f = new Face(k, lw, span, [{ y0: -2.5, y1: L[4], color: CONC, joints: J }], { frame: 0x6f7a76, depth: 0.45, blinds: 0.3, blindColor: 0xb4bab2, ground: (s) => gs(s + from) });
    for (let j = 0; j < n; j++) { const s = (j + 0.5) * p; [-0.6, G, ...L.slice(0, 4)].forEach((y) => { if (y < gs(s + from) - 1.2 || !f.open({ s0: s - 0.58, s1: s + 0.58, y0: y + 0.75, y1: y + 2.45, panes: [1, 2] })) return; f.then(() => { if (k.detail === 0) for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) k.panel('stone', lw, s - 0.56 + a * 0.4, s - 0.25 + a * 0.4, y + 2.62 + b * 0.42, y + 2.93 + b * 0.42, 0.012, 0x6b6860); else if (k.detail === 1) k.panel('stone', lw, s - 0.56, s + 0.56, y + 2.62, y + 3.35, 0.012, 0x8f8b81); }); }); }
    f.done();
  });
  lattice(k, g);
  layRoof(k, WINGS, envelope(WINGS), { color: TILE, lay: 'seam', pitch: 0.42, fascia: 0.28, fasciaColor: EAVE, soffitColor: PALE, mat: 'tile' });
  // trench of machines along the ridge, open between beams
  k.hpoly('stone', rect(-T.u, T.u, -T.v, T.v), [], Y + 0.1, 0x8f9290);
  for (const [p0, dir, m] of [[[T.u, T.v], DIR.N, 2 * T.u], [[-T.u, -T.v], DIR.S, 2 * T.u], [[-T.u, T.v], DIR.E, 2 * T.v], [[T.u, -T.v], DIR.W, 2 * T.v]] as [UV, UV, number][]) k.panel('stone', { p0, dir }, 0, m, Y, 34.6, 0, 0x9c9d98);
  for (const u of [-3.3, 3.3]) k.box('stone', u - 0.35, u + 0.35, 33.9, 34.55, -T.v, T.v, 0xc9cac5, ''); const st = k.detail === 2 ? 14.8 : 7.4; for (let v = -T.v; v <= T.v + 0.1; v += st) k.box('stone', -T.u, T.u, 33.9, 34.6, v - 0.35, v + 0.35, 0xc9cac5, '');
  if (k.detail < 2) for (let i = 0; i < 9; i++) plant(k, -2.7, 2.7, -35.8 + i * 7.9, -31.8 + i * 7.9, Y, 31.6 + (i % 3) * 0.5, 0xaeb1ae, i % 2 ? 0 : 0.6);
}

const hall: Landmark = {
  id: 'weill-hall',
  name: 'Weill Hall',
  replaces: ['w24024679'],
  views: [{ name: 'Weill Hall, the lattice at the corner', pos: at(30, 6.2, -62), target: at(9, 15, -40) }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('weill-hall', F, 54, hallMaterials(ctx), (k) => make(k, g), 70, 220);
    const s = new Solids(ctx, new HallKit(F)), walk = new HallKit(F), E = edges(RING), a = E[NE - 1], b = E[NE + 1], c = E[NE], p = along(a.w, a.len - VOID), q = along(b.w, VOID), r1 = along(a.w, a.len - VOID, -DEEP), r3 = along(b.w, VOID, -DEEP), z = c.len / 2;
    s.prism([RING[0], RING[1], p, r1, r3, q, RING[4], RING[5]], -2, 24.4); s.prism(RING, 24, Y); s.prism([r1, along(c.w, z, -3.4), r3], 2, 24);
    const I = edges(offset(RING, 0.42)), ic = I[NE]; for (const x of [2, ic.len - 2, 4.7, ic.len - 4.7]) { const o = along(ic.w, x); s.post(o[0], o[1], 0.45, 2, 16); } for (const o of [along(I[NE - 1].w, I[NE - 1].len - 2.3), along(I[NE + 1].w, 2.3)]) s.post(o[0], o[1], 0.42, 2, 24);
    roofSolids(s, walk, WINGS, envelope(WINGS), Y - 0.4, 0.3); s.walk(walk, 'weill-roof');
    const o = along(c.w, z, -1.8), l = along(c.w, z, -1); ctx.addLamp(F.x(o[0], o[1]), BASE + 6.9, F.z(o[0], o[1]), { intensity: 1.2 }); ctx.addLamp(F.x(l[0], l[1]), BASE + 15.2, F.z(l[0], l[1]), { intensity: 1.2 });
    return lod as THREE.Object3D;
  },
};

export default hall;
