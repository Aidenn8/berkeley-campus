/**
 * Donner Laboratory: the older south wing along the hill, pale with grooved bands, rows of steel windows and a red tiled hip, and the taller block
 * turned to Gayley Road, its west side an open grid of concrete posts and beams in front of wide windows, machines and silver flues on its roof.
 *
 * Sources, all looked at:
 * - Openverse (Flickr) "Donner Laboratory West", seen from the Campanile: the nine bays of the grid, three storeys over an open one, the pink
 *   parapets, the roof; the west and south fronts of the wing, its windows (every 3.2 m), the door with its lantern under the ledge.
 * - Tiled roof 13.2 rising 0.5 to 16.7, flat roofs 17.4 (block), 17.2 (over the grid), 12.7 (link), 5.7 (low part), dormers 15.6: USGS lidar 2021;
 *   outlines and the green dormers: NAIP aerial. The block's beams stand at 13.4, 9.5 and 5.6, measured on the photograph.
 * - No photograph of the east and north sides: they carry the windows of the others. Their doors are those of OpenStreetMap.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, hallMaterials, type UV, type WallRef } from '../halls/kit';
import { along } from '../newer/parts';
import { curtain, edges, offset, plant } from '../north/flat';
import { Face, envelope, layRoof, pE, pN, pS, pW, rect, roofSolids, type Wing } from '../north/parts';

const BASE = 109.8;
const F = new Frame(120.8979, -284.5357, (-16.914 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const WALL = 0xc3b9ab, TRIM = 0xcdc5b8, GROOVE = 0xa1978a, SASH = 0x8b999e, TILE = 0xb5654a, CONC = 0x9a9c99, PINK = 0xbfb3a8, FRAME = 0x6b5d52, DECK = 0xb3b4b2, RUST = 0xa86f55, DUCT = 0xc19a8b, STEEL = 0xa9b1b6;
/** South wing; link and low part between the two. */
const S = { u0: -24.7, u1: 24.7, v0: 14.8, v1: 28.8, eave: 13.15, sl: 0.5 }, WING: UV[] = [[S.u0, S.v1], [S.u1, S.v1], [S.u1, S.v0], [S.u0, S.v0]], E = 0.55;
const ROOF: Wing[] = [{ poly: rect(S.u0 - E, S.u1 + E, S.v0 - E, S.v1 + E), planes: [pS(S.v1 + E, S.eave, S.sl), pN(S.v0 - E, S.eave, S.sl), pW(S.u0 - E, S.eave, S.sl), pE(S.u1 + E, S.eave, S.sl)] }];
const LINK: UV[] = [[-11, 14.8], [-0.9, 14.8], [-0.9, 3.5], [-11, 3.5]], LOW: UV[] = [[-21.7, 14.8], [-11, 14.8], [-11, 4], [-21.7, 9.8]];
/** The block, turned about its middle: east, west (window wall), north and south faces; grid in front of the west one. */
const N = { u: -7, v: -12, deg: -28.7, e: 7.5, w: -9.7, n: -14.5, s: 16.4, g: -12.55, gs: 14, top: 17.3 }, BLOCK: UV[] = [[N.w, N.s], [N.e, N.s], [N.e, N.n], [N.w, N.n]], LEVEL = [5.6, 9.5, 13.4], BAYS = 9, PB = (N.gs - N.n) / BAYS;
const DORMERS: [number, number, number][] = [[-15, -12.3, 0x9cb5a8], [-0.2, 4.3, 0x9cb5a8], [15.7, 17.9, 0x8a7068]];
type Ground = (u: number, v: number) => number;

function wing(k: HallKit, g: Ground): void {
  const near = k.detail < 2;
  edges(WING).forEach(({ w, len, i }) => {
    const gs = (s: number): number => g(...along(w, s, 0.8)), n = i % 2 ? 4 : 15, p = 3.18, f = new Face(k, w, len, [{ y0: -0.8, y1: S.eave - 0.05, color: WALL }], { frame: SASH, depth: 0.28, blinds: 0.28, blindColor: 0xcfcfc8, ground: gs });
    for (let j = 0; j < n; j++) {
      const s = len / 2 + (j - (n - 1) / 2) * p, hid = i === 2 && s > 25 && s < 46.6; // behind the link and the low part
      f.open({ s0: s - 0.66, s1: s + 0.66, y0: 10.2, y1: 12.2, panes: [3, 4] });
      if (!hid || s < 25 || s > 36) f.open({ s0: s - 0.66, s1: s + 0.66, y0: i === 0 && j === 1 ? 5.65 : 6.4, y1: 8.95, panes: [3, i === 0 && j === 1 ? 7 : 5] });
      if (!hid && !(i === 0 && j === 1)) f.open({ s0: s - 0.66, s1: s + 0.66, y0: 2.4, y1: 4.65, panes: [3, 4] });
    }
    f.then(() => {
      if (!near) return;
      for (const [y0, y1, o] of [[5.0, 5.2, 0.16], [5.2, 5.45, 0.36], [12.5, 12.64, 0.08], [12.86, S.eave, 0.2]]) { if (y1 < Math.min(gs(2), gs(len - 2))) continue; k.wbox('stone', w, -o, len + o, y0, y1, 0, o, TRIM, 'k'); }
      for (let j = 0; j < n; j++) { const s = len / 2 + (j - (n - 1) / 2) * p; if (gs(s) < 10) k.wbox('stone', w, s - 0.78, s + 0.78, 10.06, 10.2, 0, 0.09, TRIM, 'k'); if (gs(s) < 6 && !(i === 2 && s > 25 && s < 46.6) && !(i === 0 && j === 1)) k.wbox('stone', w, s - 0.78, s + 0.78, 6.26, 6.4, 0, 0.09, TRIM, 'k'); }
      if (k.detail) return;
      // grooves: round the middle windows, and on the corners above
      for (let y = 5.85; y < 9.4; y += 0.42) { let a = 0; for (let j = 0; j <= n; j++) { const s = len / 2 + (j - (n - 1) / 2) * p, b = j === n ? len : s - 0.72; if (gs((a + b) / 2) < y - 0.2 && !(i === 2 && a > 24 && b < 47)) k.panel('stone', w, a, b, y, y + 0.045, 0.006, GROOVE); a = s + 0.72; } }
      for (let y = 9.75; y < 12.4; y += 0.42) for (const [a, b] of [[0, 1.4], [len - 1.4, len]]) if (gs((a + b) / 2) < y) k.panel('stone', w, a, b, y, y + 0.045, 0.006, GROOVE);
    });
    f.done();
  });
  layRoof(k, ROOF, envelope(ROOF), { color: TILE, lay: 'seam', pitch: 0.42, fascia: 0.2, fasciaColor: TRIM, soffitColor: TRIM, mat: 'tile' });
  for (const [a, b, c] of DORMERS) { k.box('stone', a, b, 13.9, 15.65, 16.2, 19.4, c, 'b'); if (near) k.panel('glassDark', { p0: [b, 16.2], dir: DIR.N }, 0.25, b - a - 0.25, 14.5, 15.4, 0.02, 0x3d4a48); }
  // door under the ledge on the south front, with its lantern; doors on the hill side
  const w: WallRef = { p0: [S.u0, S.v1], dir: DIR.S }, s = (S.u1 - S.u0) / 2 - 6 * 3.18, y = g(S.u0 + s, S.v1 + 1); door(k, w, s, y, 2.6); if (near) { for (const q of [-1.25, 1.05]) k.wbox('stone', w, s + q, s + q + 0.2, y - 0.2, 5, 0, 0.16, TRIM, 'kb'); k.box('metal', S.u0 + s - 1.62, S.u0 + s - 1.38, y + 2.35, y + 2.85, S.v1 + 0.2, S.v1 + 0.44, 0x3a3833, 'b'); }
  const e: WallRef = { p0: [S.u1, S.v1], dir: DIR.E }; door(k, e, S.v1 - 20.2, g(S.u1 + 0.6, 20.2), 2.5);
}

function door(k: HallKit, w: WallRef, s: number, y: number, h: number): void {
  k.wbox('wood', w, s - 0.98, s + 0.98, y - 0.1, y + h, 0.005, 0.07, 0x4d453d, 'k'); if (k.detail > 1) return; k.alwaysLit = true; for (const q of [-0.8, 0.12]) k.panel('glass', w, s + q, s + q + 0.68, y + 0.9, y + h - 0.3, 0.085, 0xffffff); k.alwaysLit = false;
}

function block(k: HallKit, ground: Ground): void {
  const near = k.detail < 2, g: Ground = (u, v) => ground(...k.up2(u, v));
  edges(BLOCK).forEach(({ w, len, i }) => {
    const gs = (s: number): number => g(...along(w, s, 0.8));
    if (i === 3) { // west: window wall behind the grid
      k.wall(w, len, -0.6, N.top, [], { color: PINK }); const o: WallRef = { p0: along(w, 0, 0.14), dir: w.dir };
      for (let b = 0; b < BAYS; b++) {
        const s = b * PB, a = s + 0.12, c = s + PB - 0.12; if (LEVEL[0] - gs(s + PB / 2) > 2.6) curtain(k, o, a, c, 2.2, LEVEL[0] - 0.6, 1, 1.1, FRAME, { t: 0.05, lit: b % 4 === 1 });
        for (const [j, y] of LEVEL.entries()) { const y0 = y + 1.3, y1 = (LEVEL[j + 1] ?? N.top) - 0.35; curtain(k, o, a, c, y0, y1, (PB - 0.24) / 3, (y1 - y0) / 3, j === 2 ? FRAME : 0x3d3a36, { t: 0.07, depth: 0.08, lit: (b * 3 + j * 5) % 7 < 3 }); if (near && (b * 5 + j * 3) % 7 === 2) k.wbox('stone', w, a + 1.1, a + 1.8, y0 + 0.2, y0 + 0.7, 0.1, 0.65, 0xbdbbb2); if (k.detail === 0) for (const q of [0.28, 0.5, 0.72]) k.panel('stone', w, s + PB * q - 0.03, s + PB * q + 0.03, y + 0.15, y0, 0.012, 0x97877a); }
      }
      return;
    }
    const f = new Face(k, w, len, [{ y0: -0.6, y1: N.top, color: PINK }], { frame: SASH, depth: 0.2, blinds: 0.3, blindColor: 0xcfcdc4, ground: gs }), c = i === 0 ? [len - 6.2, len - 2.4] : i === 2 ? [3, 7, 11, 15] : Array.from({ length: 9 }, (_, j) => 2.3 + j * 3.28);
    for (const s of c) for (const y of [1.8, ...LEVEL]) { if (i === 0 && y < 13) continue; f.open({ s0: s - 0.6, s1: s + 0.6, y0: y + 1.2, y1: y + 3, panes: [2, 3] }); }
    f.done();
  });
  // grid of posts and beams with its thin floors, open at the foot
  const G: WallRef = { p0: [N.g, N.n], dir: DIR.W }, L = N.gs - N.n;
  for (let b = 0; b <= BAYS; b++) { const v = N.n + b * PB, v0 = Math.max(N.n, v - 0.17), v1 = Math.min(N.gs, v + 0.17); k.box('stone', N.g, N.g + 0.5, g(N.g, v) - 0.6, N.top - 0.1, v0, v1, CONC, 'tb'); if (near) for (const y of LEVEL) k.box('stone', N.g + 0.5, N.w, y - 0.45, y - 0.1, v - 0.1, v + 0.1, 0x8d8f8c, 't'); }
  for (const y of LEVEL) { k.box('stone', N.g - 0.04, N.g + 0.34, y - 0.42, y + 0.1, N.n, N.gs, CONC, ''); k.box('stone', N.g + 0.34, N.w, y - 0.1, y + 0.02, N.n, N.gs, 0xa6a7a3, ''); if (k.detail === 0) { for (const q of [0.5, 0.95]) k.wbox('metal', G, 0, L, y + q, y + q + 0.04, -0.12, -0.08, FRAME, ''); } }
  // roof slabs
  k.box('stone', N.w - 0.4, N.e + 0.4, N.top, N.top + 0.14, N.n - 0.4, N.s + 0.45, 0xc6c6c1, ''); k.upPoly('stone', [[N.w - 0.38, N.top + 0.145, N.n - 0.38], [N.e + 0.38, N.top + 0.145, N.n - 0.38], [N.e + 0.38, N.top + 0.145, N.s + 0.43], [N.w - 0.38, N.top + 0.145, N.s + 0.43]], DECK); k.box('stone', N.g - 0.4, N.w - 0.38, N.top - 0.2, N.top, N.n - 0.4, N.gs + 0.3, 0xb7c0c4, '');
  // machines and flues
  const y = N.top + 0.14; plant(k, -2.6, 1.3, -9, -4.6, y, y + 1.5, DUCT, 0); plant(k, -1.4, 1.2, -1.6, 2.4, y, y + 1.4, DUCT, 0.4); plant(k, -0.6, 1.4, 3.6, 5.6, y, y + 2.4, STEEL, 0); plant(k, 0.2, 4.6, 11.4, 13.6, y, y + 0.7, 0x8f9a8c, 0);
  if (!near) return; const R: [number, number][] = [[-3.9, -10.4], [-3.5, -9.6], [-3.6, -8.6], [-2.9, -7.8], [-3.7, -5.9], [-3.4, -5], [-3.8, -3.2], [-3.2, -2.5], [-3.6, -1.6], [-3.7, 0], [-3.1, 0.9], [-3.8, 2.6], [-3.4, 3.4], [-3.6, 4.6], [3.4, 13.9]]; R.forEach(([u, v], i) => k.column('stone', u, v, y, y + 1.9 + (i % 3) * 0.35, 0.2, 0.2, i % 4 ? STEEL : 0x97a0a5, k.detail ? 5 : 9));
  for (let v = -10.5; v < 5.2; v += 1.45) { k.box('stone', -4.5, -3, y, y + 0.35, v, v + 0.6, v % 2 > 1 ? 0xd8d4ca : DUCT, 'b'); k.box('metal', -4.95, -4.9, y, y + 1.05, v, v + 0.05, RUST, 'b'); } if (k.detail === 0) for (const h of [0.55, 1.05]) { k.box('metal', -4.95, -4.9, y + h, y + h + 0.05, -10.5, 5.4, RUST, ''); k.box('metal', -4.95, 0.5, y + h, y + h + 0.05, -10.55, -10.5, RUST, ''); }
}

function between(k: HallKit, g: Ground): void {
  for (const [ring, y, lo] of [[LINK, 12.6, 5], [LOW, 5.6, 0]] as [UV[], number, number][]) {
    edges(ring).forEach(({ w, len, i }) => { if (i === 0 || (ring === LOW && i === 1)) return; const f = new Face(k, w, len, [{ y0: ring === LINK && i === 3 ? 5.4 : -0.6, y1: y, color: PINK }], { frame: SASH, depth: 0.2, ground: (s) => Math.max(lo, g(...along(w, s, 0.7))) }); const n = Math.floor(len / 3.2); for (let j = 0; j < n; j++) { const s = ((j + 0.5) * len) / n; for (const q of ring === LOW ? [2.2] : [6.2, 9.9]) f.open({ s0: s - 0.65, s1: s + 0.65, y0: q + 0.4, y1: q + 2.1, panes: [3, 3] }); } f.done(); });
    const b = offset(ring, -0.02); k.hpoly('stone', b, [], y + 0.02, DECK); if (k.detail < 2) edges(ring).forEach(({ w, len, i }) => { if (i) k.wbox('stone', w, 0, len, y - 0.12, y + 0.22, -0.2, 0.04, TRIM, 'b'); });
  }
  door(k, { p0: [-0.9, 14.8], dir: DIR.E }, 7, g(0, 7.8), 2.4);
}

const hall: Landmark = {
  id: 'donner-laboratory',
  name: 'Donner Laboratory',
  replaces: ['w24026114'],
  views: [{ name: 'Donner Laboratory from the yard behind South Drive', pos: at(-36, 7, 6), target: at(-12, 9, 0) }],
  build(ctx: LandmarkCtx) {
    const g: Ground = (u, v) => ctx.heightAt(F.x(u, v), F.z(u, v)) - BASE;
    const lod = buildLevels('donner-laboratory', F, 42, hallMaterials(ctx), (k) => { wing(k, g); between(k, g); k.sub(N.u, N.v, N.deg, () => block(k, g)); }, 60, 200);
    const kit = new HallKit(F), s = new Solids(ctx, kit), walk = new HallKit(F);
    s.box(S.u0, S.u1, S.v0, S.v1, -0.8, S.eave); roofSolids(s, walk, ROOF, envelope(ROOF), S.eave - 0.3, 0.3); s.walk(walk, 'donner-roof'); for (const [a, b] of DORMERS) s.box(a, b, 16.2, 19.4, 13.9, 15.65);
    s.prism(LINK, -0.6, 12.62); s.prism(LOW, -0.6, 5.62);
    kit.sub(N.u, N.v, N.deg, () => {
      s.box(N.w, N.e, N.n, N.s, -0.6, N.top + 0.14); s.box(N.g - 0.4, N.w, N.n - 0.4, N.gs + 0.3, N.top - 0.2, N.top); for (const y of LEVEL) s.box(N.g, N.w, N.n, N.gs, y - 0.42, y + 0.02);
      for (let b = 0; b <= BAYS; b++) s.box(N.g, N.g + 0.5, N.n + b * PB - 0.17, N.n + b * PB + 0.17, -0.6, N.top - 0.2); s.box(-2.6, 1.4, -9, 5.6, N.top, N.top + 1.6);
    });
    const a = (S.u1 - S.u0) / 2 - 6 * 3.18 + S.u0; ctx.addLamp(F.x(a - 1.5, S.v1 + 0.5), BASE + g(a, S.v1 + 1) + 2.6, F.z(a - 1.5, S.v1 + 0.5), { intensity: 0.7 }); ctx.addLamp(F.x(S.u1 + 0.4, 18.8), BASE + g(S.u1 + 0.6, 20.2) + 2.7, F.z(S.u1 + 0.4, 18.8), { intensity: 0.6 });
    return lod as THREE.Object3D;
  },
};

export default hall;
