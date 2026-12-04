/**
 * Flats on the corner of Piedmont Avenue and Haste Street: a white house in the manner of a French château, with a steep gable and its
 * chimney on the street, and a round tower with a tall pointed roof over the entrance.
 *
 * Evidence
 * - Plan, eaves, the rims of steep roof round two flat roofs, the gables and the point of the tower: lidar of 2021 in the frame of the
 *   outline (OpenStreetMap way 473598499), 0.5 m.
 * - Windows, gable, stone panel and tower of the Piedmont side: photograph of July 2007 from the crossing (Historic American Landscapes
 *   Survey CA-2-6, on Wikimedia Commons), measured with a camera fitted to the corner, the gable and the tower.
 * Approximate: colours (the photograph is black and white; the roof is grey in the aerial), the north end of the Piedmont side behind
 * its trees, and the other sides: the lidar has gables on the Haste side too, which are plain here.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { buildLevels, Frame, hallMaterials, HallKit, Solids, type V3, type WallRef } from '../halls/kit';
import { envelope, Face, flat, layRoof, pE, pN, pS, pW, rect, roofSolids, type Wing } from '../north/parts';
import { arc, bars, facet, facets, sideOf, walls, type Box } from '../town/parts';
import { hedgeRow } from '../town/houses';

const BASE = 99, F = new Frame(505, 562, (-9.5 * Math.PI) / 180, BASE);
const WHITE = 0xddd8cc, TRIM = 0x3d3833, ROOF = 0x66686c, STONE = 0xa1957f, HEDGE = 0x43562f;

const EAST: Box = [1, 14.6, -11, 11.6], WESTB: Box = [-15.2, -1, -10.9, 11.5], LINK: Box = [-1, 1, -2.9, 4.1];
/** Gables: the side they stand on, their middle along it, the height of their shoulders and the top of their chimney. */
interface Gable { box: Box; side: 'E' | 'S'; at: number; y: number; peak: number }
const GABLES: Gable[] = [{ box: EAST, side: 'E', at: 8.6, y: 14.75, peak: 17.9 }, { box: EAST, side: 'S', at: 5, y: 14.75, peak: 17.6 }, { box: WESTB, side: 'S', at: -8.5, y: 12.6, peak: 15.6 }];
const HALF = 2.45, FORE = 0.42, STEEP = 1.25;
const gableWing = ({ box, side, at: c, y }: Gable): Wing => side === 'E'
  ? { poly: rect(box[1] - 3.4, box[1] + 0.2, c - HALF, c + HALF), planes: [pN(c - HALF, y - 0.35, STEEP), pS(c + HALF, y - 0.35, STEEP), pW(box[1] - 3.4, y - 0.35, STEEP)] }
  : { poly: rect(c - HALF, c + HALF, box[3] - 3.4, box[3] + 0.2), planes: [pW(c - HALF, y - 0.35, STEEP), pE(c + HALF, y - 0.35, STEEP), pN(box[3] - 3.4, y - 0.35, STEEP)] };
const WINGS: Wing[] = [
  { poly: rect(0.7, 14.92, -11.3, 11.92), planes: [pE(14.92, 13.6, 1.15), pW(0.7, 13.6, 1.1), pN(-11.3, 13.6, 1.2), pS(11.92, 13.6, 1.2), flat(15.45)] },
  { poly: rect(-13.6, -0.6, -8.8, 9.6), planes: [flat(11.65)] },
  { poly: rect(-15.5, -13, -11.2, 11.82), planes: [pW(-15.5, 11.65, 1.25), pN(-11.2, 11.65, 1.25), pS(11.82, 11.65, 1.25), pE(-13, 11.65, 2.4)] },
  { poly: rect(-15.5, -0.7, -11.2, -8.4), planes: [pN(-11.2, 11.65, 1.25), pW(-15.5, 11.65, 1.25), pS(-8.4, 11.65, 2.4)] },
  { poly: rect(-15.5, -0.7, 9, 11.82), planes: [pS(11.82, 11.65, 1.25), pW(-15.5, 11.65, 1.25), pN(9, 11.65, 2.4)] },
  ...GABLES.map(gableWing),
];
const FACES = envelope(WINGS);
const TOWER = { u: 14.55, v: -0.5, r: 1.08, foot: 6.2, eave: 13.9, tip: 18.8 };

/** Double-hung windows with dark frames: middle, width, sill, head. */
type Win = [s: number, w: number, y0: number, y1: number];
function windows(f: Face, list: Win[]): void {
  for (const [s, w, y0, y1] of list) {
    f.open({ s0: s - w / 2, s1: s + w / 2, y0, y1, panes: [2, 4], depth: 0.15 });
    f.then((r) => { if (f.k.detail === 2) return; f.k.wbox('stone', r, s - w / 2 - 0.14, s + w / 2 + 0.14, y0 - 0.12, y0, 0, 0.1, TRIM, 'k'); });
  }
}
const floors = (at: number[], tops: [number, number][], w = 0.82): Win[] => at.flatMap((s) => tops.map(([a, b]): Win => [s, w, a, b]));

/** Gable that stands a little forward and above the roof, with a chimney on its point, arched windows and a panel of rough stone. */
function gableFront(k: HallKit, g: Gable, ground: number): void {
  const { w } = sideOf(g.box, g.side), [dx, dz] = w.dir, sc = g.side === 'E' ? g.box[3] - g.at : g.at - g.box[0], r: WallRef = { p0: [w.p0[0] + dx * (sc - HALF) - dz * FORE, w.p0[1] + dz * (sc - HALF) + dx * FORE], dir: w.dir }, len = 2 * HALF, m = HALF, d = g.y - 14.75, top = g.peak - 0.7;
  const f = new Face(k, r, len, [{ y0: ground - 0.4, y1: g.y, color: WHITE }], { depth: 0.15, frame: TRIM, blinds: 0.35 });
  windows(f, [[1.08, 0.8, 12 + d, 14.15 + d], [4.1, 0.72, 12 + d, 14.1 + d], [1.08, 0.8, 8.7 + d, 10.8 + d], [4.1, 0.72, 8.7 + d, 10.75 + d]]);
  const street = g.side === 'E'; if (!street) windows(f, [[1.08, 0.8, 5.5 + d, 7.4 + d], [4.1, 0.72, 5.5 + d, 7.4 + d]]); else for (const s of [0.55, 3.9]) f.open({ s0: s - 0.3, s1: s + 0.3, y0: 5.5 + d, y1: 7.4 + d, arch: true, panes: [2, 4], depth: 0.2 });
  f.done();
  const P = (s: number, y: number, o = 0): V3 => [r.p0[0] + dx * s - dz * o, y, r.p0[1] + dz * s + dx * o], shape: [number, number][] = [[0, g.y], [len, g.y], [m + 0.55, top], [m - 0.55, top]];
  k.poly('stone', shape.map(([s, y]) => P(s, y)), WHITE); k.poly('stone', [...shape].reverse().map(([s, y]) => P(s, y, -0.4)), WHITE, 0.9);
  for (const [a, b] of [[0, m - 0.55], [len, m + 0.55]]) { const q: V3[] = [P(a, g.y, 0.06), P(a, g.y, -0.42), P(b, top, -0.42), P(b, top, 0.06)]; k.upPoly('stone', q, TRIM); }
  for (const [s, e] of [[0, 1], [len, -1]]) { const q: V3[] = [P(s, ground - 0.4, -FORE - 0.1), P(s, ground - 0.4), P(s, g.y), P(s, g.y, -FORE - 0.1)]; k.poly('stone', e > 0 ? q : q.reverse(), WHITE, 0.92); }
  k.wbox('stone', r, m - 0.6, m + 0.6, top - 0.35, g.peak, -0.75, 0.04, WHITE, 'b');
  if (k.detail === 2) return;
  bars(k, r, [[-0.04, g.y - 0.02], [m - 0.56, top]], 0.07, 0, 0.09, TRIM); bars(k, r, [[m + 0.56, top], [len + 0.04, g.y - 0.02]], 0.07, 0, 0.09, TRIM);
  { const [x, , z] = P(m, 0, -0.35); k.column('stone', x, z, g.peak, g.peak + 0.3, 0.16, 0.14, 0x8d7a66, 8); k.box('stone', x - 0.32, x + 0.32, g.peak + 0.3, g.peak + 0.4, z - 0.32, z + 0.32, TRIM, ''); }
  // raised band in plaster over the arches, the stone panel with its cap, and a plain oval in a frame
  if (!street) return;
  const y = 7.1; {
    for (const s of [0.55, 3.9]) bars(k, r, arc(s, y, 0.62, s < m ? 178 : 180, 2, k.detail ? 5 : 10).filter(([q]) => q > 0 && q < len), 0.07, 0, 0.16, WHITE);
    k.wbox('stone', r, 1.2, 3.3, y - 0.03, y + 0.12, 0, 0.16, WHITE, 'k');
    k.wbox('stone', r, m - 0.8, m + 0.75, ground - 0.4, y - 0.1, 0, 0.12, STONE, 'bk'); k.wbox('stone', r, m - 0.9, m + 0.85, y - 0.12, y + 0.04, 0, 0.2, TRIM, 'k');
    if (!k.detail) for (let i = 0; i < 34; i++) { const a = ((i * 0.618) % 1) * 1.25, b = ground + ((i + 0.5) / 34) * (y - 0.5 - ground), n = 0.17 + 0.09 * ((i * 0.37) % 1); k.poly('stone', [0, 1, 2, 3, 4].map((j) => { const t = ((j + 0.4 * ((i * 0.71) % 1)) / 5) * Math.PI * 2; return P(m - 0.65 + a + Math.cos(t) * n, b + Math.sin(t) * n * 0.75, 0.128); }), i % 3 ? 0xaca18b : 0x968b76); }
  }
  bars(k, r, arc(m, 0, 0.24, 0, 360, k.detail ? 8 : 16).map(([s, q]) => [s, 11.5 + q * 2.1]), 0.06, 0, 0.08, 0x8b8577);
}

function tower(k: HallKit): void {
  const { u, v, r, foot, eave, tip } = TOWER, n = k.detail === 0 ? 14 : k.detail === 1 ? 10 : 7;
  facets(k, u, v, [[foot - 1.3, 0.15], [foot, r], [eave, r]], n, WHITE, 0);
  facets(k, u, v, [[eave - 0.12, r + 0.06], [eave - 0.1, r + 0.4], [eave + 0.55, r + 0.12], [tip - 0.5, 0.1], [tip, 0.02]], n, ROOF, 0);
  if (k.detail === 2) return;
  if (!k.detail) for (let i = 0; i < 28; i++) { const t = (i / 28) * Math.PI * 2, x = u + Math.cos(t) * (r + 0.12), z = v + Math.sin(t) * (r + 0.12); if (x > 14.5) k.box('stone', x - 0.07, x + 0.07, eave - 0.3, eave - 0.1, z - 0.07, z + 0.07, TRIM, ''); }
  if (!k.detail) for (let y = eave + 0.85; y < tip - 0.7; y += 0.33) { const q = r + 0.13 - ((r + 0.02) * (y - eave - 0.55)) / (tip - 0.5 - eave - 0.55); facets(k, u, v, [[y - 0.02, q + 0.015], [y + 0.02, q + 0.01]], n, 0x4e5054, 0); }
  // two narrow windows on the side towards the crossing
  for (const [y0, y1] of [[7.2, 8.65], [10.5, 12]]) { const t = facet(u, v, r + 0.02, 24, 2, 0), m = t.len / 2, b = Math.min(0.2, m + 0.06); k.panel('glassDark', t.w, m - b, m + b, y0, y1 - b, 0.06, 0xffffff); bars(k, t.w, [[m - b, y0], [m - b, y1 - b], ...arc(m, y1 - b, b, 180, 0, 6), [m + b, y0], [m - b, y0]], 0.05, 0.02, 0.1, TRIM); k.wbox('stone', t.w, m - b - 0.12, m + b + 0.12, y0 - 0.1, y0, 0, 0.14, TRIM, 'k'); }
}

/** Window through the eaves under a little hipped roof. */
function dormer(k: HallKit, s: number): void {
  const { w } = sideOf(EAST, 'E'), v = w.p0[1] - s, u = w.p0[0] + 0.26, y = 14.1, a = 0.62;
  k.box('stone', u - 1, u + 0.04, 13, y, v - a, v + a, WHITE, 'b'); k.panel('glassDark', { p0: [u + 0.04, v + a], dir: [0, -1] }, 0.2, 2 * a - 0.2, 11.75, 13.6, 0.02, 0xffffff);
  if (k.detail < 2) { const r: WallRef = { p0: [u + 0.04, v + a], dir: [0, -1] }; bars(k, r, [[0.2, 11.75], [0.2, 13.6], [2 * a - 0.2, 13.6], [2 * a - 0.2, 11.75], [0.2, 11.75]], 0.05, 0.01, 0.07, TRIM); for (const q of [12.65, 13.15]) k.panel('stone', r, 0.2, 2 * a - 0.2, q - 0.03, q + 0.03, 0.05, TRIM); k.wbox('stone', r, 0.05, 2 * a - 0.05, 11.6, 11.75, 0, 0.1, TRIM, 'k'); }
  const e: [number, number][] = [[u + 0.3, v + a + 0.2], [u + 0.3, v - a - 0.2]], t: V3 = [u - 0.7, y + 0.95, v], b = y - 0.12;
  k.box('stone', u - 0.9, u + 0.3, b - 0.1, b, v - a - 0.2, v + a + 0.2, TRIM, 't'); // eaves from below
  k.upPoly('stone', [[e[0][0], b, e[0][1]], [e[1][0], b, e[1][1]], t], ROOF); for (const i of [0, 1]) k.upPoly('stone', [[e[i][0], b, e[i][1]], [u - 1.6, b + 1, e[i][1]], t], ROOF, 0.9);
}

function house(k: HallKit, g: (u: number, v: number) => number): void {
  const face = { frame: TRIM, blinds: 0.35, depth: 0.15 }, up: [number, number][] = [[5.4, 7.3], [8.55, 10.45]], low: [number, number][] = [[2.9, 4.8], [5.9, 7.8], [8.9, 10.7]];
  layRoof(k, WINGS, FACES, { color: ROOF, lay: 'shingle', pitch: 0.36, fascia: 0.2, fasciaColor: TRIM, soffitColor: 0x8f8a80 });
  const S = (u: number) => u - 1, off = (list: number[], c: number) => list.filter((u) => Math.abs(u - c) > HALF + 0.5);
  walls(k, EAST, WINGS, { y0: 1, y1: 13.6, color: WHITE, face, on: {
    E: (f) => { // from the corner of Haste Street: 11.6 - v
      windows(f, [...floors([8.8, 16.5, 20], up), ...[[7.3, 6], [10.5, 9.25], [13.1, 12.4]].map(([b, a]): Win => [6.5, 0.6, a, b])]);
      f.open({ s0: 11.55, s1: 12.65, y0: g(15, -0.5) + 0.05, y1: 5.75, arch: true, fill: 'door', doorColor: 0x3a2b22, depth: 0.5 });
      f.then((w) => { if (k.detail < 2) { k.wbox('stone', w, 10.9, 11.5, g(15, 0.6) - 0.3, 5.1, 0, 0.1, STONE, 'bk'); k.wbox('stone', w, 12.7, 13.3, g(15, -1.2) - 0.3, 5.1, 0, 0.1, STONE, 'bk'); } if (!k.detail) k.wbox('stone', w, 14.2, 14.3, 3.6, 13, 0, 0.09, 0xcfcabf, 'tb'); });
    },
    S: (f) => windows(f, floors(off([2.1, 8.6, 11, 13.2], 5).map(S), [...up, [11.4, 13]])),
    N: (f) => windows(f, floors([2, 5.2, 8.4, 11.6], [...up, [11.4, 13]])),
    W: (f, l) => windows(f, floors([3, 19.5].filter((s) => s < l), [...up, [11.4, 13]])),
  } });
  walls(k, WESTB, WINGS, { y0: 0.3, y1: 11.7, color: WHITE, face, on: {
    W: (f) => windows(f, floors([2, 5.2, 8.4, 11.6, 14.8, 18, 20.8], low)), N: (f) => windows(f, floors([2, 5.2, 8.6, 12], low)),
    S: (f) => windows(f, floors(off([-13.6, -4.6, -2.2], -8.5).map((u) => u + 15.2), low)), E: (f) => windows(f, floors([2.2, 20], low)),
  } });
  walls(k, LINK, [], { y0: 1, y1: 11.7, color: WHITE, face, skip: 'EW' }); k.upPoly('stone', rect(...LINK).map(([u, v]): V3 => [u, 11.72, v]), ROOF);
  for (const q of GABLES) gableFront(k, q, q.side === 'E' ? g(15.4, q.at) : g(q.at, q.box[3] + 0.8));
  tower(k); dormer(k, 8.8); dormer(k, 16.5); dormer(k, 20);
  hedgeRow(k, [15.9, 11.4], [15.9, 1.6], 0.8, 1, g, HEDGE);
}

const at = (u: number, h: number, v: number): V3 => { const [x, z] = F.xz(u, v); return [x, BASE + h, z]; };
function build(ctx: LandmarkCtx) {
  const g = (u: number, v: number) => ctx.heightAt(...F.xz(u, v)) - BASE, k0 = new HallKit(F, 0), s = new Solids(ctx, k0), walk = new HallKit(F, 0);
  for (const [b, y] of [[EAST, 13.6], [WESTB, 11.7], [LINK, 11.7], [[14.6, 15.02, 6.15, 11.05], 14.7], [[2.55, 7.45, 11.6, 12.02], 14.7], [[-10.95, -6.05, 11.5, 11.92], 12.5]] as [Box, number][]) s.box(...b, 0, y);
  s.post(TOWER.u, TOWER.v, TOWER.r, TOWER.foot, TOWER.tip); s.box(15.5, 16.3, 1.6, 11.4, 1, g(15.9, 6.5) + 0.95);
  roofSolids({ prism: () => undefined } as unknown as Solids, walk, WINGS, FACES, 0); s.walk(walk, 'piedmont and haste roofs');
  const [x, z] = F.xz(16, -0.5); ctx.addLamp(x, BASE + 5.9, z, { intensity: 0.4 });
  return buildLevels('piedmont-haste', F, 22, hallMaterials(ctx), (k) => house(k, g), 60, 180);
}

const flats: Landmark = {
  id: 'piedmont-haste',
  name: 'Flats at Piedmont Avenue and Haste Street',
  replaces: ['w473598499'],
  views: [
    { name: 'From the crossing', pos: at(33.2, 5.8, 38), target: at(13, 9.5, 4) },
    { name: 'Haste Street', pos: at(-14, 4, 30), target: at(-2, 8, 8) },
    { name: 'Roofs from the north-west', pos: at(-34, 34, -34), target: at(0, 9, 0) },
  ],
  build,
};
export default flats;
