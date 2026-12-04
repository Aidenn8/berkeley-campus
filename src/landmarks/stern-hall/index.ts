/**
 * Stern Hall: long yellow wings of four floors below Foothill, the older ones under flat roofs that stand out, the east one behind a teal coping with a
 * red end wall, joined by a glazed stair.
 *
 * Sources, all looked at:
 * - Two photographs on Flickr by Prayitno ("Stern Hall Dorm (UC Berkeley)", "UC Berkeley Dormitory", February 2010): the car court with the south side of the
 *   middle wing, the stair and the west side of the east wing, from near by and from the road below; a third by the same hand of one window with its mesh guard.
 *   The windows of the east wing were solved from both: pairs, wide and narrow by turns, every 4.66 m; those of the middle wing every 4.37 m.
 * - Roofs over the ground at 126.8: middle 14.25, hall behind 13, south wings 11.6, east wing 14.85 and 11.6, plant 17.7: USGS lidar 2021; NAIP aerial (grey-green
 *   roofs). Trees at the south-east end had been taken for a tower there. Outline: OpenStreetMap way 473599694.
 * Only those two sides are on photographs: the other walls repeat the windows of the middle wing.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Frame, HallKit, Solids, buildLevels, hallMaterials, wallAB, type UV, type V3, type WallRef } from '../halls/kit';
import { along } from '../newer/parts';
import { curtain, edges, facade, offset, plant, roofDeck } from '../north/flat';
import type { Face } from '../north/parts';

const BASE = 126.77;
export const F = new Frame(227.316, -307.532, (10.467 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];
type Ground = (u: number, v: number) => number;

const YELLOW = 0xc8a96e, RED = 0xb9604b, TEAL = 0x5c827e, SOFFIT = 0x35504c, FRAME = 0x3f4850, TRIM = 0xe6e0d0, ROOF = 0x878d82, BLUE = 0x6d8794, JOINT = 0xb1945f;
/** Outlines from the south-west corner round, the height of the roof, and for each side the height its wall begins at (none: the ground; -1: no wall). */
interface Part { ring: UV[]; top: number; from: Record<number, number>; eave: boolean }
const MIDDLE: UV[] = [[-62.1, -25.4], [-32.1, -8.8], [-29.9, -12.8], [-25.4, -10.3], [-13.1, -5.7], [3.2, -2.7], [8.8, -2.7], [8.8, 2.1], [16, 2.1], [16, -2.9], [46.6, -3.2], [47, -13.3], [25, -12.9], [25, -10.8], [15.4, -10.7], [8.4, -11.8], [7.9, -9.7], [-21.8, -15.2], [-27, -18.1], [-57, -34.7]];
const PARTS: Part[] = [
  { ring: MIDDLE, top: 14.25, from: { 3: 11.6, 5: 11.6, 6: 11.6, 7: 11.6, 18: 13 }, eave: true },
  { ring: [[3, 22], [15.9, 22.1], [16, 2.1], [8.8, 2.1], [8.8, -2.7], [3.2, -2.7]], top: 11.6, from: { 2: -1, 3: -1, 4: -1 }, eave: true },
  { ring: [[-33.9, 12.4], [-21.6, 17], [-13.1, -5.7], [-25.4, -10.3]], top: 11.6, from: { 2: -1 }, eave: true },
  { ring: [[-57, -34.7], [-27, -18.1], [-23.1, -25], [-32.7, -30.3], [-30.7, -34], [-34.4, -36], [-38, -29.6], [-57.5, -40.3], [-61.4, -33.4], [-58.5, -31.8]], top: 13, from: { 0: -1 }, eave: true },
  { ring: [[49.2, 40.3], [61.6, 40.3], [61.7, 30.9], [49.3, 30.9]], top: 11.6, from: {}, eave: false },
];
const EAST: UV[] = [[50.4, 29.3], [61.7, 29.3], [62, -19.4], [50.6, -19.6]], EAST_TOP = 14.85, STAIR = { w: 46.8, e: 50.6, s: -7.1, n: -10.2, top: 14.1 }, PORCH = { v: -0.6, back: 52.3, top: 7.35 };
const ROWS = [2.75, 5.7, 8.65, 11.6, 14.5];

/** One window: two dark sashes in a white trim, with the mesh guard over the lower third where there is one. */
function window(f: Face, s: number, yc: number, w: number, h: number, guard: boolean): void {
  const { k } = f, a = s - w / 2, b = s + w / 2, y0 = yc - h / 2, y1 = yc + h / 2, e = f.o.ground?.(s) ?? -99; if (y1 - e < 0.8 * h || !f.open({ s0: a, s1: b, y0, y1, panes: k.detail ? undefined : [w > 1.2 ? 2 : 1, 2], depth: 0.1 }) || k.detail === 2) return;
  f.then(() => { if (k.detail) return; const t = 0.08; for (const [p, q, r, u] of [[a - t, b + t, y1, y1 + t], [a - t, b + t, y0 - t, y0], [a - t, a, y0, y1], [b, b + t, y0, y1]]) k.panel('stone', f.w, p, q, r, u, 0.02, TRIM); if (!guard) return; k.wbox('stone', f.w, a - 0.06, b + 0.06, y0 + 0.64, y0 + 0.7, 0, 0.08, FRAME, 'k'); for (const q of [0.02, 0.23, 0.44]) k.panel('stone', f.w, a - 0.04, b + 0.04, y0 + q, y0 + q + 0.025, 0.05, FRAME); for (let i = 0; i <= 6; i++) k.panel('stone', f.w, a - 0.04 + (i * (w + 0.05)) / 6, a - 0.015 + (i * (w + 0.05)) / 6, y0 + 0.02, y0 + 0.64, 0.052, FRAME); });
}
const lines = (k: HallKit, w: WallRef, len: number, top: number, gy: (s: number) => number): void => { if (!k.detail) for (const r of ROWS.slice(0, 4)) if (top - r + 1.45 > gy(len / 2) + 0.5) k.panel('stone', w, 0, len, top - r + 1.45, top - r + 1.475, 0.008, JOINT); };

function wing(k: HallKit, g: Ground, p: Part): void {
  for (const { w, len, i } of edges(p.ring)) {
    const y = p.from[i] ?? -8; if (y === -1) continue; const gy = (s: number): number => Math.max(y, g(...along(w, s, 0.6))), n = Math.floor((len - 0.6) / 4.37), low = y > 0 ? y : Math.min(gy(0), gy(len / 2), gy(len)) - 1.2;
    facade(k, { w, len }, [{ y0: low, y1: p.top - 0.02, color: YELLOW }], { frame: FRAME, blinds: 0.6, blindColor: 0xe4e0d6, depth: 0.1, ground: gy }, (f) => { for (let j = 0; j < n; j++) for (const r of ROWS) if (p.top - r - 1 > low) window(f, len / 2 + (j - (n - 1) / 2) * 4.37, p.top - r, 1.8, 2.05, true); }); if (y < 0) lines(k, w, len, p.top, gy);
  }
  if (!p.eave) { roofDeck(k, p.ring, p.top - 0.5, p.top, ROOF, TEAL, 0.3); return; }
  // roof slab standing out on every free side
  const o = offset(p.ring, edges(p.ring).map(({ i }) => ((p.from[i] ?? -8) === -1 ? 0 : -1.1))), V = (q: UV, h: number): V3 => [q[0], h, q[1]]; k.hpoly('stone', o, [], p.top + 0.28, ROOF);
  edges(o).forEach(({ i }) => { const j = (i + 1) % o.length; if (p.from[i] === -1) return; k.quad('stone', V(o[i], p.top + 0.04), V(o[j], p.top + 0.04), V(o[j], p.top + 0.28), V(o[i], p.top + 0.28), TEAL); if (k.detail < 2) k.quad('stone', V(p.ring[i], p.top - 0.06), V(p.ring[j], p.top - 0.06), V(o[j], p.top + 0.04), V(o[i], p.top + 0.04), SOFFIT); });
}

const porchFloor = (g: Ground): number => Math.max(...[-6.8, -4, -1].flatMap((v) => [g(50.5, v), g(PORCH.back, v)])) + 0.04;

/** East wing: pairs of windows, wide and narrow by turns, a porch beside the stair, the red end. */
function east(k: HallKit, g: Ground): void {
  const o = { frame: FRAME, blinds: 0.6, blindColor: 0xe4e0d6, depth: 0.1 }, T = EAST_TOP, D = 4.66, pairs = (f: Face, s0: number, n0: number, n1: number, dir: number): void => { for (let n = n0; n <= n1; n++) for (const r of ROWS) { const c = s0 + dir * n * D, wide = n % 2 === 0; for (const d of wide ? [-1, 1] : [-0.68, 0.68]) window(f, c + d, T - r - 0.1, wide ? 1.65 : 0.9, 1.8, false); } };
  for (const { w, len, i } of edges(EAST)) {
    const gy = (s: number): number => g(...along(w, s, 0.6)), low = Math.min(gy(0), gy(len / 2), gy(len)) - 1.2;
    if (i === 0) { facade(k, { w, len }, [{ y0: low, y1: T - 0.02, color: RED }], o); continue; }
    if (i === 3) { // west side, from the north: behind the stair, over the porch, the long wall
      const s = (v: number): number => v + 19.6, a = s(STAIR.s), b = s(PORCH.v), cut = (x: number): WallRef => ({ p0: along(w, x, 0), dir: w.dir }); facade(k, { w, len: a }, [{ y0: low, y1: T - 0.02, color: YELLOW }], { ...o, ground: gy }, (f) => pairs(f, 4.4, 0, 0, 1));
      facade(k, { w: cut(a), len: b - a }, [{ y0: PORCH.top, y1: T - 0.02, color: YELLOW }], o, (f) => { for (const r of ROWS.slice(0, 2)) { window(f, 1.3, T - r - 0.1, 0.9, 1.8, false); window(f, b - a - 1.45, T - r - 0.1, 1.65, 1.8, false); } });
      facade(k, { w: cut(b), len: len - b }, [{ y0: low, y1: T - 0.02, color: YELLOW }], { ...o, ground: (x) => gy(x + b) }, (f) => { const c = s(-1.1) - b; for (const r of ROWS) { if (r < 12) window(f, c + 1.45, T - r - 0.1, 1.65, 1.8, false); window(f, c + 5.8 * D, T - r - 0.1, 1.65, 1.8, false); } pairs(f, c, 1, 5, 1); }); lines(k, cut(b), len - b, T - 0.1, (x) => gy(x + b));
      continue;
    }
    facade(k, { w, len }, [{ y0: low, y1: T - 0.02, color: YELLOW }], { ...o, ground: gy }, (f) => pairs(f, len / 2, i === 1 ? -4 : -1, i === 1 ? 4 : 1, 1)); lines(k, w, len, T - 0.1, gy);
  }
  roofDeck(k, EAST, T - 0.5, T, ROOF, TEAL, 0.3);
  // porch
  const P = PORCH, x = 50.5, y = porchFloor(g), back = wallAB([P.back, STAIR.s], [P.back, P.v]); k.quad('stone', [x, P.top, STAIR.s], [P.back, P.top, STAIR.s], [P.back, P.top, P.v], [x, P.top, P.v], 0x8f7a4e); facade(k, wallAB([P.back, P.v], [x, P.v]), [{ y0: y - 1, y1: P.top, color: YELLOW }], {}); facade(k, wallAB([x, STAIR.s], [P.back, STAIR.s]), [{ y0: y - 1, y1: P.top, color: YELLOW }], {}); k.box('stone', x, P.back, y - 1, y, STAIR.s, P.v, 0xa9a294, 'b'); curtain(k, back.w, 0, back.len, y, P.top, 1.3, 1.25, BLUE, { lit: true }); k.column('metal', x + 0.15, -3.6, y, P.top, 0.1, 0.1, BLUE, 8);
  // glazed joint before the lower end
  const j = wallAB([51.4, 29.3], [51.4, 30.9]); curtain(k, j.w, 0, j.len, g(51, 30) - 0.5, 11.4, 1.5, 1.45, BLUE); k.box('stone', 51.4, 61.7, 11.3, 11.6, 29.3, 30.9, ROOF, 'b'); facade(k, wallAB([61.7, 30.9], [61.7, 29.3]), [{ y0: g(62, 30) - 1, y1: 11.4, color: YELLOW }], {});
}

/** Stair between the wings: glass in blue-grey frames between yellow bands. */
function stair(k: HallKit, g: Ground): void {
  const S = STAIR, y = g(48.7, S.s + 0.5), bands = [4.5, 7.45, 10.4, 13.4];
  for (const [a, b, north] of [[[S.w, S.s], [S.e, S.s], false], [[S.e, S.n], [S.w, S.n], true]] as [UV, UV, boolean][]) {
    const { w, len } = wallAB(a, b); let y0 = north ? Math.max(y, g(48.7, S.n - 0.5)) : y; k.wbox('stone', w, 0, len, y0 - 1.5, y0 + 0.05, -0.2, 0, YELLOW, 'kb');
    for (const t of bands) { if (t - y0 > 1) curtain(k, w, 0, len, y0 + 0.05, t, 1.2, 1.25, BLUE, { lit: !north || undefined }); k.wbox('stone', w, 0, len, t, t === 13.4 ? S.top : t + 0.45, -0.2, 0.03, YELLOW, ''); y0 = t + 0.4; }
  }
  k.box('stone', S.w, S.e, S.top, S.top + 0.12, S.n - 0.1, S.s + 0.1, TEAL, 'b'); if (k.detail < 2) { const w = wallAB([S.w, S.s], [S.e, S.s]).w; k.wbox('metal', w, 1.35, 2.45, y, y + 2.15, 0, 0.05, 0x4c6470, 'kb'); }
}

const PLANT: [number, number, number, number, number] = [-24.2, -17.2, -13.6, -10, 17.6];
const lm: Landmark = {
  id: 'stern-hall',
  name: 'Stern Hall',
  replaces: ['w473599694'],
  views: [{ name: 'Stern Hall, the car court', pos: at(24, 2.4, 19), target: at(47, 7.5, 0) }],
  clearProps: [{ x: F.x(50.2, -4), z: F.z(50.2, -4), r: 2.4 }, { x: F.x(48.6, -5.6), z: F.z(48.6, -5.6), r: 1.6 }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE, lod = buildLevels('stern-hall', F, 66, hallMaterials(ctx), (k) => { for (const p of PARTS) wing(k, g, p); east(k, g); stair(k, g); plant(k, ...PLANT.slice(0, 4) as [number, number, number, number], 14.4, PLANT[4], 0x9aa69d, 0.6); }, 20, 130);
    const s = new Solids(ctx, new HallKit(F)), S = STAIR, P = PORCH, floor = (r: UV[]): number => Math.min(...r.map(([u, v]) => g(u, v))) - 1.5;
    for (const p of PARTS) s.prism(p.eave ? offset(p.ring, edges(p.ring).map(({ i }) => (p.from[i] === -1 ? 0 : -1.1))) : p.ring, p.top, p.top + 0.27); for (const p of PARTS) s.prism(p.ring, floor(p.ring), p.eave ? p.top : p.top - 0.5);
    s.box(50.5, 61.8, P.v, 29.3, -1, EAST_TOP - 0.5); s.box(50.5, 61.9, -19.5, S.s, 1, EAST_TOP - 0.5); s.box(P.back, 61.8, S.s, P.v, 0, EAST_TOP - 0.5); s.box(50.5, P.back, S.s, P.v, P.top, EAST_TOP - 0.5); s.box(50.5, P.back, S.s, P.v, 0, porchFloor(g)); s.box(51.4, 61.7, 29.3, 30.9, -1, 11.6); s.box(S.w, S.e, S.n, S.s, 1, S.top); s.box(PLANT[0], PLANT[1], PLANT[2], PLANT[3], 14, PLANT[4]);
    ctx.addLamp(...at(51, 6.9, -3.6), { intensity: 0.55 });
    return lod as THREE.Object3D;
  },
};

export default lm;
