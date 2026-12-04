/**
 * Hearst Memorial Mining Building (1902-1907, dedicated 23 August 1907; John Galen Howard with Julia Morgan,
 * then in Howard's office, and Dean Samuel B. Christy; Beaux-Arts with Mission-tile roofs).
 *
 * Sources and the numbers used:
 * - Wikipedia "Hearst Memorial Mining Building": Phoebe Apperson Hearst's memorial to George Hearst; tiled
 *   roofs on timber brackets resting on granite corbels carved by Robert Ingersoll Aitken; the entrance
 *   vestibule (Memorial Hall) under domes ~50 ft up lined with buff Guastavino tile, two balconies on steel
 *   columns; 1998-2003 renovation and base-isolation retrofit. SAH Archipedia: the building is organised
 *   round the south entrance vestibule; each of its three arches holds a pair of Tuscan columns; wreathed
 *   medallions. NRHP: E-shaped plan, the long bar facing the Circle, three two-storey arches with deep
 *   reveals. berkeley.edu: Hearst Mining Circle lies directly south, with a circular reflecting pool (the
 *   world data already has it as "Hearst Mining Fountain", drawn by the world renderer).
 * - The three domes over the lobby are interior Guastavino saucer domes with glazed oculi; outside they sit
 *   under the three-part glazed skylight on the pavilion roof (Commons interior and aerial photos).
 * - Photos (Wikimedia Commons: "Hearst Memorial Mining Building (Berkeley, CA).JPG" straight on, the Daily
 *   Californian aerial): pavilion of three 5.2 m arches between two-storey wings of three windows each,
 *   medallions beside the outer arches, inscription band, deep tile eaves on timber brackets, stepped
 *   parapets at the pavilion sides, chimneys and small copper domes on the side ranges.
 * - Placement from OSM footprint w24024353 (eave outline, 55 x 71 m, axis -16.7 deg); heights from the
 *   USGS 3DEP 2021 lidar surface over the footprint base: plaza +1.7, entrance floor ~+4.0, wing eaves
 *   +13.45, side-range ridges +17.5 at u = +/-20, pavilion eave +16.2 rising at ~0.6 to the skylight at
 *   +21.5, pavilion parapets to +23.2, spine ridge +19.2, north block +19.0 with a pyramid to ~+25, domes
 *   ~+20.5.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import type { XZ } from '../../data/types';
import { Arch, DIR, Frame, Kit, PAL, archRing, fitFrame, inscription, kitMaterials, type Opening, type WallRef } from '../wheeler-hall/kit';

const G = 0xdcd8cd;
const GD = 0xbdb7a9;
const SASH = 0x3f3a33;

// plan (local metres; +v faces Mining Circle)
const PAV = 14.0; // pavilion half-width
const V_PAV = 34.0; // pavilion front wall
const V_WING = 33.3; // wing front walls
const U_END = 26.8; // outer side walls
const V_BACK_RANGE = -24.0; // north end of the side ranges
const RANGE_IN = 12.4; // inner walls of the side ranges
const SPINE = 5.6;

// heights above the footprint base
const FLOOR = 4.0;
const WING_TOP = 13.0;
const WING_EAVE = 13.45;
const PAV_TOP = 15.9;
const PAV_EAVE = 16.2;
const ARCH_C = [-7.4, 0, 7.4];
const ARCH_R = 2.6;
const ARCH_CROWN = 13.1;

const F0 = new Frame(46.5786, -266.4375, (-16.733 * Math.PI) / 180, 103.99);
const at = (u: number, h: number, v: number): [number, number, number] => [F0.x(u, v), F0.base + h, F0.z(u, v)];

const views: LandmarkView[] = [
  { name: 'Hearst Mining from Mining Circle', pos: at(-7, 3.4, 63), target: at(0, 10.5, 30) },
  { name: 'the three arches', pos: at(-9, 3.6, 52), target: at(1, 9.5, 33) },
  { name: 'golden hour from the southwest', pos: at(-26, 1.95, 74), target: at(2, 11, 26) },
];

const hearst: Landmark = {
  id: 'hearst-mining',
  name: 'Hearst Memorial Mining Building',
  replaces: ['Hearst Memorial Mining Building'],
  views,
  build(ctx: LandmarkCtx) {
    const b = ctx.building('Hearst Memorial Mining Building');
    if (!b) throw new Error('Hearst Mining footprint missing');
    const { frame } = fitFrame(b);
    const k = new Kit(frame);
    const A = new Arch(k);
    const gAt = (u: number, v: number) => ctx.heightAt(frame.x(u, v), frame.z(u, v)) - frame.base;

    // ---------------- pavilion front: three great arches ----------------------------------------------------
    {
      const w: WallRef = { p0: [-PAV, V_PAV], dir: DIR.S };
      const L = 2 * PAV;
      const ops: Opening[] = ARCH_C.map((c) => ({ s0: PAV + c - ARCH_R, s1: PAV + c + ARCH_R, y0: FLOOR, y1: ARCH_CROWN, arch: true, fill: 'none', depth: 1.5 }));
      // small attic windows over the arches and beside the corner corbels
      for (const s of [PAV - 12.1, PAV - 7.4, PAV, PAV + 7.4, PAV + 12.1]) ops.push({ s0: s - 0.4, s1: s + 0.4, y0: 14.75, y1: 15.5, panes: [2, 1], depth: 0.2 });
      // basement windows in the podium beside the steps
      for (const s of [PAV - 7.4, PAV + 7.4]) ops.push({ s0: s - 0.8, s1: s + 0.8, y0: 2.3, y1: 3.1, panes: [3, 1], depth: 0.3 });
      k.wall(w, L, -0.6, PAV_TOP, ops, { color: G, depth: 0.3, frameColor: SASH, groundShade: 0.9 });
      A.band(w, 0, L, -0.6, 1.9, 0.08, GD);
      A.band(w, 0, L, FLOOR - 0.25, FLOOR, 0.18, GD);
      for (const c of ARCH_C) {
        const sc = PAV + c, ys = ARCH_CROWN - ARCH_R;
        archRing(k, w, sc, ys, ARCH_R, 0.42, 0.12, G);
        k.wbox('stone', w, sc - 0.3, sc + 0.3, ARCH_CROWN - 0.1, ARCH_CROWN + 0.62, 0, 0.2, GD, 'k');
        // impost blocks at the springing
        for (const e of [-1, 1]) k.wbox('stone', w, sc + e * (ARCH_R + 0.21) - 0.32, sc + e * (ARCH_R + 0.21) + 0.32, ys - 0.25, ys, 0, 0.14, G, 'k');
        arcade(k, w, sc, 1.5);
      }
      // medallions beside the outer arches
      for (const sc of [PAV - 12.6, PAV + 12.6]) medallion(k, w, sc, 12.6, 1.05);
      // inscription frieze, cornice band, granite corbels under timber brackets
      A.band(w, 0, L, 13.55, 13.6, 0.05, G);
      inscription(k, w, PAV, 13.75, 'HEARST MEMORIAL MINING BUILDING', 0.34, 0x8f877a);
      A.band(w, 0, L, 14.3, 14.6, 0.16, G);
      for (const s of [PAV - 13.3, PAV - 10.9, PAV - 3.7, PAV + 3.7, PAV + 10.9, PAV + 13.3]) {
        k.wbox('stone', w, s - 0.3, s + 0.3, 14.6, 15.85, 0, 0.45, GD, 'k');
        k.wbox('stone', w, s - 0.22, s + 0.22, 14.0, 14.6, 0, 0.3, GD, 'k');
      }
      eave(k, w, -1.0, L + 1.0, PAV_TOP, 1.6, PAV_EAVE);
      // the pavilion's short side returns beside the wings
      for (const side of [-1, 1]) {
        const r = side < 0 ? { p0: [-PAV, V_WING] as [number, number], dir: DIR.W } : { p0: [PAV, V_PAV] as [number, number], dir: DIR.E };
        k.wall(r, V_PAV - V_WING, -0.6, PAV_TOP, [], { color: G });
      }
    }

    // ---------------- wings and side ranges -----------------------------------------------------------------
    for (const side of [-1, 1] as const) {
      // front of the wing (faces the Circle)
      const u0 = side < 0 ? -U_END : PAV, u1 = side < 0 ? -PAV : U_END;
      const w: WallRef = { p0: [u0, V_WING], dir: DIR.S };
      const L = u1 - u0;
      const ops: Opening[] = [];
      for (const f of [0.2, 0.505, 0.81]) {
        const s = side < 0 ? L * f : L * (1 - f);
        ops.push({ s0: s - 0.9, s1: s + 0.9, y0: 4.7, y1: 7.6, panes: [2, 3], sill: true, depth: 0.35 });
        ops.push({ s0: s - 0.9, s1: s + 0.9, y0: 10.3, y1: 12.5, panes: [2, 2], sill: true, depth: 0.35 });
        ops.push({ s0: s - 0.7, s1: s + 0.7, y0: 2.2, y1: 2.9, panes: [2, 1], depth: 0.3 });
      }
      k.wall(w, L, -0.6, WING_TOP, ops, { color: G, depth: 0.35, frameColor: SASH });
      A.band(w, 0, L, -0.6, 1.9, 0.08, GD);
      A.band(w, 0, L, 8.6, 8.85, 0.08, G);
      for (const op of ops) if (op.y0 === 4.7) k.wbox('stone', w, op.s0 + 0.15, op.s1 - 0.15, 7.95, 8.4, 0, 0.05, 0xc9c3b5, 'k');
      eave(k, w, side < 0 ? -1.2 : 0, L + (side < 0 ? 0 : 1.2), WING_TOP, 1.3, WING_EAVE);

      // outer side wall of wing + range (faces away from the spine), and the range's inner wall above the courts
      const sw: WallRef = side < 0 ? { p0: [-U_END, V_BACK_RANGE], dir: DIR.W } : { p0: [U_END, V_WING], dir: DIR.E };
      const SL = V_WING - V_BACK_RANGE;
      const sops: Opening[] = [];
      const nb = 15;
      for (let j = 0; j < nb; j++) {
        const s = ((j + 0.5) * SL) / nb;
        sops.push({ s0: s - 0.85, s1: s + 0.85, y0: 4.7, y1: 7.6, panes: [2, 3], sill: true });
        sops.push({ s0: s - 0.85, s1: s + 0.85, y0: 10.3, y1: 12.5, panes: [2, 2], sill: true });
        sops.push({ s0: s - 0.6, s1: s + 0.6, y0: 2.2, y1: 2.9, panes: [2, 1] });
      }
      k.wall(sw, SL, -0.6, WING_TOP, sops, { color: G, depth: 0.32, frameColor: SASH, litFraction: 0.35 });
      A.band(sw, 0, SL, -0.6, 1.9, 0.08, GD);
      A.band(sw, 0, SL, 8.6, 8.85, 0.08, G);
      eave(k, sw, -1.2, SL + 1.2, WING_TOP, 1.3, WING_EAVE);
      // roofs: wing hip (front) and the long side-range hip with its ridge at u = +/-20
      wingRoof(k, side, PAL.tile);
      const rx0 = side < 0 ? -U_END - 1.2 : RANGE_IN - 0.6, rx1 = side < 0 ? -RANGE_IN + 0.6 : U_END + 1.2;
      const { ridgeY } = k.hipRoof(rx0, rx1, V_BACK_RANGE - 1.2, 21.0, WING_EAVE, 0.52, PAL.tile);
      const ru = (rx0 + rx1) / 2;
      // furnace chimneys in pairs either side of the ridge, and the small copper dome
      for (const v of [-17, -11, -5, 7, 13]) {
        for (const du of [-4.3, 4.3]) {
          const cu = ru + du, base = WING_EAVE + (7.8 - Math.abs(du) - 1.2) * 0.52;
          k.box('stone', cu - 1.2, cu + 1.2, base - 0.5, 21.0, v - 0.45, v + 0.45, GD);
          k.box('stone', cu - 1.35, cu + 1.35, 21.0, 21.25, v - 0.6, v + 0.6, G);
        }
      }
      const dv = side < 0 ? 0.5 : 2.2;
      k.column('stone', ru, dv, ridgeY - 0.8, ridgeY + 0.9, 2.1, 2.1, G, 20);
      k.box('stone', ru - 2.3, ru + 2.3, ridgeY + 0.9, ridgeY + 1.1, dv - 2.3, dv + 2.3, G);
      domeCap(k, ru, ridgeY + 1.1, dv, 2.05);
    }

    // ---------------- pavilion roof: front slope, three-part skylight, stepped side parapets --------------------
    {
      const slope = 0.6, vEave = V_PAV + 1.6, vTop = 28.6;
      const yTop = PAV_EAVE + (vEave - vTop) * slope;
      k.tileFace([-PAV - 1.0, vEave], [1, 0], PAV_EAVE, slope, [[0, 0], [2 * PAV + 2.0, 0], [2 * PAV + 1.0, vEave - vTop], [1.0, vEave - vTop]], PAL.tile);
      // skylight over the three lobby domes: a steep glazed front and a nearly flat glass top, in three bays
      const vF = 27.8, yF = 21.6, vS = 21.4, ySk = 21.8;
      const GU = 11.6;
      k.poly('glass', [[-GU, yTop, vTop], [GU, yTop, vTop], [GU, yF, vF], [-GU, yF, vF]], 0xffffff);
      k.upPoly('glass', [[-GU, yF, vF], [GU, yF, vF], [GU, ySk, vS], [-GU, ySk, vS]], 0xffffff);
      for (const e of [-1, 1]) {
        const a0 = e * GU, a1 = e * PAV;
        k.poly('tile', e < 0 ? [[a1, yTop, vTop], [a0, yTop, vTop], [a0, yF, vF], [a1, yF, vF]] : [[a0, yTop, vTop], [a1, yTop, vTop], [a1, yF, vF], [a0, yF, vF]], PAL.tile, 0.95);
        k.upPoly('tile', [[a0, yF, vF], [a1, yF, vF], [a1, ySk, vS], [a0, ySk, vS]], PAL.tile, 0.9);
      }
      for (let u = -GU; u <= GU + 0.01; u += (2 * GU) / 21) {
        const major = Math.abs(Math.abs(u) - GU / 3) < 0.3 || Math.abs(Math.abs(u) - GU) < 0.05;
        const hw = major ? 0.17 : 0.05, up = major ? 0.14 : 0.05;
        k.poly('copper', [[u - hw, yTop, vTop + up], [u + hw, yTop, vTop + up], [u + hw, yF + up, vF + up * 0.6], [u - hw, yF + up, vF + up * 0.6]], PAL.copper);
        k.upPoly('copper', [[u - hw, yF + up, vF + 0.05], [u + hw, yF + up, vF + 0.05], [u + hw, ySk + up, vS], [u - hw, ySk + up, vS]], PAL.copper);
      }
      k.box('copper', -GU - 0.2, GU + 0.2, yTop - 0.15, yTop + 0.3, vTop - 0.1, vTop + 0.35, PAL.copper);
      k.box('copper', -GU - 0.2, GU + 0.2, yF - 0.05, yF + 0.22, vF - 0.25, vF + 0.15, PAL.copper);
      k.box('copper', -GU - 0.2, GU + 0.2, ySk - 0.1, ySk + 0.25, vS - 0.3, vS + 0.1, PAL.copper);
      // back slope down to the spine
      k.tileFace([PAV, vS - 5.6], [-1, 0], 19.3, (ySk - 19.3) / 5.6, [[0, 0], [2 * PAV, 0], [2 * PAV, 5.6], [0, 5.6]], PAL.tile);
      // stepped parapets on the pavilion sides
      for (const side of [-1, 1]) {
        const u0 = side * PAV - 0.35, u1 = side * PAV + 0.35;
        k.box('stone', u0, u1, PAV_TOP - 0.5, 20.3, 29.2, V_PAV + 0.05, G);
        k.box('stone', u0 - 0.08, u1 + 0.08, 20.3, 20.55, 29.0, V_PAV + 0.2, GD);
        k.box('stone', u0, u1, PAV_TOP - 0.5, 23.0, 24.0, 29.2, G);
        k.box('stone', u0 - 0.08, u1 + 0.08, 23.0, 23.25, 23.8, 29.4, GD);
        k.box('stone', u0, u1, 15.5, 21.0, 19.0, 24.0, G);
        k.box('stone', u0 - 0.08, u1 + 0.08, 21.0, 21.25, 18.8, 24.2, GD);
      }
    }

    // ---------------- spine (long hall), court roofs and the north block with its pyramid ----------------------
    {
      const sw: [WallRef, number][] = [
        [{ p0: [-SPINE, 19.0], dir: DIR.E }, 19.0 - V_BACK_RANGE],
        [{ p0: [SPINE, V_BACK_RANGE], dir: DIR.W }, 19.0 - V_BACK_RANGE],
      ];
      for (const [w, len] of sw) {
        const ops: Opening[] = [];
        for (let j = 0; j < 14; j++) { const s = ((j + 0.5) * len) / 14; ops.push({ s0: s - 0.55, s1: s + 0.55, y0: 14.15, y1: 15.0, panes: [2, 1] }); }
        k.wall(w, len, 13.7, 15.45, ops, { color: GD, depth: 0.2, frameColor: SASH, groundShade: 1 });
      }
      k.tileFace([-SPINE - 0.5, V_BACK_RANGE], [0, 1], 15.3, 0.62, [[0, 0], [43.0, 0], [43.0, SPINE + 0.5], [0, SPINE + 0.5]], PAL.tile);
      k.tileFace([SPINE + 0.5, 19.0], [0, -1], 15.3, 0.62, [[0, 0], [43.0, 0], [43.0, SPINE + 0.5], [0, SPINE + 0.5]], PAL.tile);
      for (const side of [-1, 1]) {
        const a = side * SPINE, c = side * RANGE_IN;
        k.hpoly('roof', [[Math.min(a, c), V_BACK_RANGE], [Math.max(a, c), V_BACK_RANGE], [Math.max(a, c), 16], [Math.min(a, c), 16]], [], 13.8, 0xa7a299);
      }
      // north block
      const nb: [number, number][] = [[-18.8, -35.3], [21.1, -35.3], [21.1, V_BACK_RANGE], [-18.8, V_BACK_RANGE]];
      const walls: [WallRef, number][] = [
        [{ p0: [21.1, -35.3], dir: DIR.N }, 39.9],
        [{ p0: [-18.8, -35.3], dir: DIR.W }, 11.3],
        [{ p0: [21.1, V_BACK_RANGE], dir: DIR.E }, 11.3],
      ];
      for (const [w, len] of walls) {
        const ops: Opening[] = [];
        const n = Math.max(2, Math.round(len / 3.4));
        for (let j = 0; j < n; j++) {
          const s = ((j + 0.5) * len) / n;
          for (const [y0, y1] of [[4.6, 7.4], [10.0, 12.6], [14.6, 16.6]]) ops.push({ s0: s - 0.75, s1: s + 0.75, y0, y1, panes: [2, 3], sill: true });
        }
        k.wall(w, len, -0.6, 19.0, ops, { color: G, depth: 0.3, frameColor: SASH, litFraction: 0.3 });
        A.band(w, 0, len, -0.6, 1.9, 0.08, GD);
        A.band(w, 0, len, 18.3, 19.0, 0.35, G);
      }
      k.hpoly('roof', nb, [], 19.0, 0xa29d94);
      // the north block's south face above the courts and ranges, and the ranges' exposed north ends
      {
        const w: WallRef = { p0: [-18.8, V_BACK_RANGE], dir: DIR.S };
        const ops: Opening[] = [];
        for (let j = 0; j < 11; j++) { const s = ((j + 0.5) * 39.9) / 11; ops.push({ s0: s - 0.7, s1: s + 0.7, y0: 15.2, y1: 17.2, panes: [2, 2] }); }
        k.wall(w, 39.9, 12.8, 19.0, ops, { color: G, depth: 0.3, frameColor: SASH, groundShade: 1 });
        A.band(w, 0, 39.9, 18.3, 19.0, 0.35, G);
        for (const [u0, len] of [[-18.8, U_END - 18.8], [U_END, U_END - 21.1]] as const) {
          const e: WallRef = { p0: [u0, V_BACK_RANGE], dir: DIR.N };
          const ops2: Opening[] = [];
          const n2 = Math.max(1, Math.round(len / 3.4));
          for (let j = 0; j < n2; j++) {
            const s = ((j + 0.5) * len) / n2;
            ops2.push({ s0: s - 0.8, s1: s + 0.8, y0: 4.7, y1: 7.6, panes: [2, 3], sill: true });
            ops2.push({ s0: s - 0.8, s1: s + 0.8, y0: 10.3, y1: 12.5, panes: [2, 2], sill: true });
          }
          k.wall(e, len, -0.6, WING_TOP, ops2, { color: G, depth: 0.32, frameColor: SASH });
          A.band(e, 0, len, -0.6, 1.9, 0.08, GD);
          eave(k, e, 0, len, WING_TOP, 1.2, WING_EAVE);
        }
      }
      k.box('stone', -6.5, 6.5, 18.9, 21.3, -32.0, -24.5, G);
      // pyramid roof and a round ventilator on top
      const py = 21.3, apex = 24.6, cu = 0, cv = -28.25;
      const c4: [number, number][] = [[-7.1, -32.6], [7.1, -32.6], [7.1, -23.9], [-7.1, -23.9]];
      for (let i = 0; i < 4; i++) {
        const [u0, v0] = c4[i], [u1, v1] = c4[(i + 1) % 4];
        const ridgeHalf = 2.5;
        const a: [number, number, number] = [cu - ridgeHalf, apex, cv], bb: [number, number, number] = [cu + ridgeHalf, apex, cv];
        const top = i === 0 || i === 2 ? (i === 0 ? [bb, a] : [a, bb]) : [i === 1 ? bb : a];
        k.upPoly('tile', [[u0, py, v0], [u1, py, v1], ...(top as [number, number, number][])], PAL.tile, i % 2 ? 0.85 : 1);
      }
      k.column('copper', cu, cv, apex - 0.1, apex + 1.0, 0.9, 0.9, PAL.copper, 14);
      domeCap(k, cu, apex + 1.0, cv, 0.95);
    }

    // ---------------- podium, entrance steps, cheek blocks, lamp posts -----------------------------------------
    {
      const top = FLOOR;
      k.box('stone', -PAV, PAV, -0.6, top, V_PAV - 0.1, V_PAV + 1.9, GD, 'b');
      ctx.addCollider({ kind: 'box', center: [frame.x(0, V_PAV + 0.9), frame.base + (top - 0.6) / 2, frame.z(0, V_PAV + 0.9)], half: [PAV, (top + 0.6) / 2, 1.0], yaw: frame.yaw, walkableTop: true });
      const v0 = V_PAV + 1.9, v1 = V_PAV + 6.4;
      let low = Infinity;
      for (const u of [-4.5, 0, 4.5]) low = Math.min(low, gAt(u, v1 + 0.3));
      const n = Math.max(1, Math.round((top - low) / 0.175));
      const r = (top - low) / n, d = (v1 - v0) / n;
      for (let i = 1; i <= n; i++) {
        const yt = top - i * r + r * 0.5;
        const a = v0 + (i - 1) * d, c = v0 + i * d;
        const y = Math.min(top, Math.max(yt, Math.max(gAt(-4.5, c), gAt(0, c), gAt(4.5, c)) + 0.02));
        k.box('stone', -4.6, 4.6, low - 0.5, y, a - 0.02, c, i % 2 ? 0xd2ccbf : 0xcac4b6, 'b');
        ctx.addCollider({ kind: 'box', center: [frame.x(0, (a + c) / 2), frame.base + (low - 0.5 + y) / 2, frame.z(0, (a + c) / 2)], half: [4.6, (y - low + 0.5) / 2, (c - a) / 2], yaw: frame.yaw, walkableTop: true });
      }
      for (const side of [-1, 1]) {
        k.box('stone', side * 4.6, side * 6.0, low - 0.5, top + 0.55, v0 - 0.05, v1, G, 'b');
        ctx.addCollider({ kind: 'box', center: [frame.x(side * 5.3, (v0 + v1) / 2), frame.base + (low - 0.5 + top + 0.55) / 2, frame.z(side * 5.3, (v0 + v1) / 2)], half: [0.7, (top + 0.55 - low + 0.5) / 2, (v1 - v0) / 2], yaw: frame.yaw, walkableTop: true });
      }
      // lamp posts either side of the steps (photos)
      for (const u of [-10.2, 10.2]) {
        const v = V_PAV + 3.5, g = gAt(u, v);
        k.column('metal', u, v, g, g + 0.5, 0.2, 0.14, 0x2b2e31, 10);
        k.column('metal', u, v, g + 0.5, g + 3.6, 0.07, 0.06, 0x2b2e31, 8);
        k.lathe('metal', u, g + 3.6, v, [[0.12, 0], [0.16, 0.15], [0.05, 0.3], [0.0, 0.32]], 0x2b2e31, 8);
        k.lathe('glass', u, g + 3.85, v, [[0.0, 0], [0.18, 0.05], [0.22, 0.25], [0.18, 0.45], [0.0, 0.52]], 0xffffff, 10);
        ctx.addLamp(frame.x(u, v), frame.base + g + 4.1, frame.z(u, v), { intensity: 1 });
        ctx.addCollider({ kind: 'cylinder', center: frame.xz(u, v), radius: 0.15, yMin: frame.base + g - 0.2, yMax: frame.base + g + 4.4 });
      }
    }

    const tris = k.triangles();
    const group = k.build(kitMaterials(ctx), 'hearst-mining');
    group.userData.triangles = tris;

    // ---------------- colliders ----------------------------------------------------------------------------------
    const W = (pts: [number, number][]): XZ[] => pts.map(([u, v]) => frame.xz(u, v));
    const y0 = frame.base - 1;
    ctx.addCollider({ kind: 'prism', polygon: W([[-PAV, V_WING], [-PAV, V_PAV], [PAV, V_PAV], [PAV, V_WING], [PAV, 19], [-PAV, 19]]), yMin: y0, yMax: frame.base + PAV_TOP, walkableTop: true });
    for (const side of [-1, 1]) {
      const a = side * U_END, c = side * RANGE_IN, p = side * PAV;
      ctx.addCollider({ kind: 'prism', polygon: W([[a, V_BACK_RANGE], [c, V_BACK_RANGE], [c, 19], [p, 19], [p, V_WING], [a, V_WING]]), yMin: y0, yMax: frame.base + WING_TOP, walkableTop: true });
      ctx.addCollider({ kind: 'prism', polygon: W([[side * SPINE, V_BACK_RANGE], [c, V_BACK_RANGE], [c, 19], [side * SPINE, 19]]), yMin: y0, yMax: frame.base + 13.8, walkableTop: true });
    }
    ctx.addCollider({ kind: 'prism', polygon: W([[-SPINE, V_BACK_RANGE], [SPINE, V_BACK_RANGE], [SPINE, 19], [-SPINE, 19]]), yMin: y0, yMax: frame.base + 15.4, walkableTop: true });
    ctx.addCollider({ kind: 'prism', polygon: W([[-18.8, -35.3], [21.1, -35.3], [21.1, V_BACK_RANGE], [-18.8, V_BACK_RANGE]]), yMin: y0, yMax: frame.base + 19.0, walkableTop: true });
    ctx.addCollider({ kind: 'box', center: [frame.x(0, -28.25), frame.base + 20.15, frame.z(0, -28.25)], half: [6.5, 1.2, 3.75], yaw: frame.yaw, walkableTop: true });
    for (const side of [-1, 1]) {
      ctx.addCollider({ kind: 'box', center: [frame.x(side * PAV, 26), frame.base + 19.5, frame.z(side * PAV, 26)], half: [0.35, 3.6, 8], yaw: frame.yaw, walkableTop: true });
    }
    // walkable roof surfaces (simplified): wing and range hips, pavilion slope and skylight, spine
    const wk = new Kit(frame);
    for (const side of [-1, 1]) {
      wingRoof(wk, side, 0xffffff, 1e6);
      const rx0 = side < 0 ? -U_END - 1.2 : RANGE_IN - 0.6, rx1 = side < 0 ? -RANGE_IN + 0.6 : U_END + 1.2;
      wk.hipRoof(rx0, rx1, V_BACK_RANGE - 1.2, 21.0, WING_EAVE, 0.52, 0xffffff, { pitch: 1e6 });
    }
    wk.upPoly('tile', [[-PAV, PAV_EAVE, V_PAV + 1.6], [PAV, PAV_EAVE, V_PAV + 1.6], [PAV, 20.4, 28.6], [-PAV, 20.4, 28.6]], 0xffffff);
    wk.upPoly('tile', [[-PAV, 20.4, 28.6], [PAV, 20.4, 28.6], [PAV, 21.6, 27.8], [-PAV, 21.6, 27.8]], 0xffffff);
    wk.upPoly('tile', [[-PAV, 21.6, 27.8], [PAV, 21.6, 27.8], [PAV, 21.8, 21.4], [-PAV, 21.8, 21.4]], 0xffffff);
    const sr = 15.3 + (SPINE + 0.5) * 0.62;
    wk.upPoly('tile', [[-SPINE - 0.5, 15.3, V_BACK_RANGE], [0, sr, V_BACK_RANGE], [0, sr, 19], [-SPINE - 0.5, 15.3, 19]], 0xffffff);
    wk.upPoly('tile', [[0, sr, V_BACK_RANGE], [SPINE + 0.5, 15.3, V_BACK_RANGE], [SPINE + 0.5, 15.3, 19], [0, sr, 19]], 0xffffff);
    wk.hpoly('tile', [[-18.8, -35.3], [21.1, -35.3], [21.1, V_BACK_RANGE], [-18.8, V_BACK_RANGE]], [], 19.0, 0xffffff);
    for (const side of [-1, 1]) wk.hpoly('tile', [[Math.min(side * SPINE, side * RANGE_IN), V_BACK_RANGE], [Math.max(side * SPINE, side * RANGE_IN), V_BACK_RANGE], [Math.max(side * SPINE, side * RANGE_IN), 16], [Math.min(side * SPINE, side * RANGE_IN), 16]], [], 13.8, 0xffffff);
    const wg = wk.build({ tile: new THREE.MeshBasicMaterial({ visible: false }) } as never, 'hearst-walkable');
    const wm = wg.children[0] as THREE.Mesh;
    wm.removeFromParent();
    wm.visible = false;
    ctx.addWalkable(wm);
    return group;
  },
};

/** Front wing roof: ridge parallel to the front at v = 26 (lidar), hipped at the outer end, open against the pavilion. */
function wingRoof(k: Kit, side: number, color: number, pitch?: number): void {
  const ex0 = side < 0 ? -U_END - 1.2 : PAV - 0.4, ex1 = side < 0 ? -PAV + 0.4 : U_END + 1.2;
  const vF = V_WING + 1.3, vB = 17.4, R = (vF - vB) / 2, L = ex1 - ex0, sl = 0.52;
  if (side < 0) {
    k.tileFace([ex0, vF], [1, 0], WING_EAVE, sl, [[0, 0], [L, 0], [L, R], [R, R]], color, pitch);
    k.tileFace([ex1, vB], [-1, 0], WING_EAVE, sl, [[0, 0], [L, 0], [L - R, R], [0, R]], color, pitch);
    k.tileFace([ex0, vB], [0, 1], WING_EAVE, sl, [[0, 0], [2 * R, 0], [R, R]], color, pitch);
  } else {
    k.tileFace([ex0, vF], [1, 0], WING_EAVE, sl, [[0, 0], [L, 0], [L - R, R], [0, R]], color, pitch);
    k.tileFace([ex1, vB], [-1, 0], WING_EAVE, sl, [[0, 0], [L, 0], [L, R], [R, R]], color, pitch);
    k.tileFace([ex1, vF], [0, -1], WING_EAVE, sl, [[0, 0], [2 * R, 0], [R, R]], color, pitch);
  }
}

/** Deep eave: wooden soffit from the wall out to `out`, rafter-tail brackets, fascia at the tile edge. */
function eave(k: Kit, w: WallRef, s0: number, s1: number, y: number, out: number, yEdge: number): void {
  const wood = 0x6d5136;
  k.wbox('wood', w, s0, s1, y - 0.08, y, -0.05, out, wood, 'k');
  k.wbox('wood', w, s0, s1, y, yEdge - 0.02, out - 0.12, out, 0x5e4630, 'kb');
  const n = Math.max(1, Math.floor((s1 - s0) / 0.85));
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    k.wbox('wood', w, s - 0.07, s + 0.07, y - 0.42, y - 0.08, 0, out - 0.15, 0x5a432d, 'k');
  }
}

/** The screen inside one of the great arches: two Tuscan columns, entablature, doors, glazed fanlight. */
function arcade(k: Kit, w: WallRef, sc: number, depth: number): void {
  const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx;
  const P = (s: number, y: number, o: number): [number, number, number] => [px + dx * s + nx * o, y, pz + dz * s + nz * o];
  const back = -depth + 0.05;
  const ys = ARCH_CROWN - ARCH_R;
  // dark interior behind the opening
  k.quad('stone', P(sc - ARCH_R, FLOOR, back - 0.02), P(sc + ARCH_R, FLOOR, back - 0.02), P(sc + ARCH_R, ARCH_CROWN, back - 0.02), P(sc - ARCH_R, ARCH_CROWN, back - 0.02), 0x3b352d);
  // entablature carried by the columns
  k.wbox('stone', w, sc - ARCH_R, sc + ARCH_R, 8.5, 9.95, back, back + 0.75, 0xd6d1c5, 'k');
  k.wbox('stone', w, sc - ARCH_R, sc + ARCH_R, 9.75, 9.95, back + 0.75, back + 0.9, 0xd6d1c5, 'k');
  // fanlight
  const fan = new THREE.Shape();
  fan.moveTo(sc + ARCH_R, ys);
  fan.absarc(sc, ys, ARCH_R, 0, Math.PI, false);
  fan.lineTo(sc - ARCH_R, 9.95);
  fan.lineTo(sc + ARCH_R, 9.95);
  fan.lineTo(sc + ARCH_R, ys);
  const g = new THREE.ShapeGeometry(fan, 12);
  k.flat('glass', g, (s, y) => P(s, y, back), [nx, 0, nz], 0xffffff);
  g.dispose();
  for (let i = 1; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    const ex = sc + Math.cos(a) * ARCH_R, ey = ys + Math.sin(a) * ARCH_R;
    const ox = -Math.sin(a) * 0.05, oy = Math.cos(a) * 0.05;
    k.quad('metal', P(sc - ox, ys - 0.3 - oy, back + 0.03), P(sc + ox, ys - 0.3 + oy, back + 0.03), P(ex + ox, ey + oy, back + 0.03), P(ex - ox, ey - oy, back + 0.03), 0x3a3630);
  }
  k.quad('metal', P(sc - ARCH_R, ys - 0.04, back + 0.03), P(sc + ARCH_R, ys - 0.04, back + 0.03), P(sc + ARCH_R, ys + 0.04, back + 0.03), P(sc - ARCH_R, ys + 0.04, back + 0.03), 0x3a3630);
  // doors between the columns, glazed side lights
  k.quad('wood', P(sc - 0.95, FLOOR, back), P(sc + 0.95, FLOOR, back), P(sc + 0.95, 8.5, back), P(sc - 0.95, 8.5, back), 0x6b4a2c);
  k.quad('metal', P(sc - 0.03, FLOOR, back + 0.02), P(sc + 0.03, FLOOR, back + 0.02), P(sc + 0.03, 7.0, back + 0.02), P(sc - 0.03, 7.0, back + 0.02), 0x2a1d12);
  k.quad('glass', P(sc - 0.85, 7.1, back + 0.01), P(sc + 0.85, 7.1, back + 0.01), P(sc + 0.85, 8.35, back + 0.01), P(sc - 0.85, 8.35, back + 0.01), 0xffffff);
  for (const e of [-1, 1]) k.quad('glassDark', P(e < 0 ? sc - ARCH_R : sc + 1.95, FLOOR + 0.6, back), P(e < 0 ? sc - 1.95 : sc + ARCH_R, FLOOR + 0.6, back), P(e < 0 ? sc - 1.95 : sc + ARCH_R, 8.5, back), P(e < 0 ? sc - ARCH_R : sc + 1.95, 8.5, back), 0xffffff);
  // Tuscan columns standing in the arch
  for (const e of [-1, 1]) {
    const s = sc + e * 1.45;
    const [cx, , cz] = P(s, 0, back + 0.45);
    k.box('stone', cx - 0.4, cx + 0.4, FLOOR, FLOOR + 0.25, cz - 0.4, cz + 0.4, 0xd6d1c5);
    k.column('stone', cx, cz, FLOOR + 0.25, 8.1, 0.29, 0.25, 0xe2ddd2, 16);
    k.column('stone', cx, cz, 8.1, 8.3, 0.27, 0.33, 0xd6d1c5, 12);
    k.box('stone', cx - 0.4, cx + 0.4, 8.3, 8.5, cz - 0.4, cz + 0.4, 0xd6d1c5);
  }
}

/** Wreathed medallion: a ring and a raised disc on the wall. */
function medallion(k: Kit, w: WallRef, sc: number, y: number, r: number): void {
  const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx;
  const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(dx, 0, dz), new THREE.Vector3(nx, 0, nz), new THREE.Vector3(0, -1, 0));
  const place = (g: THREE.BufferGeometry, out: number, color: number) => {
    const m = basis.clone().setPosition(px + dx * sc + nx * out, y, pz + dz * sc + nz * out);
    k.geom('stone', g, m, color);
    g.dispose();
  };
  const tor = new THREE.TorusGeometry(r * 0.82, r * 0.18, 6, 20);
  tor.rotateX(Math.PI / 2);
  place(tor, 0.12, 0xcfc9bc);
  place(new THREE.CylinderGeometry(r * 0.6, r * 0.62, 0.2, 18), 0.1, 0xd8d2c6);
  place(new THREE.CylinderGeometry(r * 0.3, r * 0.3, 0.12, 12), 0.22, 0xc7c1b4);
}

/** Copper dome (hemisphere) on a ring at (x, y, z). */
function domeCap(k: Kit, x: number, y: number, z: number, r: number): void {
  const g = new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  k.geom('copper', g, new THREE.Matrix4().makeTranslation(x, y, z), PAL.copper, (ly) => 0.85 + 0.25 * (ly / r));
  g.dispose();
  k.lathe('copper', x, y + r - 0.05, z, [[0.12, 0], [0.12, 0.25], [0.2, 0.32], [0.0, 0.6]], PAL.copper, 8);
}

export default hearst;
