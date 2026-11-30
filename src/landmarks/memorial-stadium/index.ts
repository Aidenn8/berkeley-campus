/**
 * California Memorial Stadium.
 *
 * Facts (https://en.wikipedia.org/wiki/California_Memorial_Stadium):
 * - Opened 24 November 1923. Architects John Galen Howard (chair of the architectural committee), Baker &
 *   Carpenter and George E. Cunningham. The west side is neoclassical, built to resemble the Roman Colosseum.
 * - The playing field "runs northwest to southeast"; elevation about 125 m.
 * - "The Hayward Fault passes directly under the playing field of Memorial Stadium (nearly from goal post to goal
 *   post)."
 * - $321 million seismic renovation, June 2010 to the 2012 season (reopened 1 September 2012), with a new press box
 *   atop the western stands. Listed on the National Register of Historic Places in 2006.
 * - Football field 120 yd x 53 1/3 yd (109.73 m x 48.77 m), NCAA rules.
 *
 * Placement and sizes from data, not guesses:
 * - Bowl outline: OSM relation 1734979 (building=stadium multipolygon): outer ring = exterior wall, inner ring = the
 *   field wall. It is the baked shell this landmark replaces.
 * - Press box: OSM way 621412774 "California Memorial Stadium Press Box" (building:part, not baked), projected to
 *   world metres below.
 * - Field centre (621.1, 112.8) and axis 48.1 deg (x toward z) measured from the gold end zones in Esri World Imagery.
 * - Heights from the USGS 3DEP 2021 lidar surface: field 123.9 m, first row ~126 m, rim walkway 145.5 m all round,
 *   exterior parapet ~146.6 m, press box roof ~155 m, outside ground ~125.5 m on the west.
 * - The east stands are cut into the hill, so the lidar ground there already follows the seats; the rows below are
 *   lifted to stay clear of it.
 * Reference photos (Wikimedia Commons, Category:California Memorial Stadium): the west facade with tall round arches
 * over a rusticated base and flagpoles on the parapet; gold-tan benches on grey concrete; press box with two glass
 * bands under a thin flat roof; aerial views.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import {
  Mesher, WalkBuilder, vcMaterial, pointAt, polyLength, rayHit, rayHitFar, smoothCircular, archOutline,
  type P2, type V3,
} from './kit';

const SHELL_ID = 'r1734979';
const FIELD_C: P2 = [621.1, 112.8];
const FIELD_ANGLE = (48.1 * Math.PI) / 180;
const ROW0_Y = 126.0; // top of the field wall / first row
const RIM_Y = 145.5; // rim walkway
const PARAPET_Y = 146.6;
const ROWS = 44;
const SECTIONS = 24; // aisles round the bowl
const SUB = 4; // seat sub-segments per section
const AISLE_W = 1.3;
const CLEAR = 0.12; // stay this far above the lidar ground

/** OSM way 621412774, the 2012 press box: field-side edge (north-west → south-east), then the back on the outer ring. */
const PRESS_FRONT: P2[] = [[537.81, 113.57], [548.24, 134.34], [564.0, 152.84], [577.07, 168.48], [591.97, 183.28], [614.05, 197.22]];
const PRESS_BACK: P2[] = [[605.7, 211.72], [595.84, 206.81], [580.33, 194.76], [562.68, 178.81], [541.02, 154.28], [529.52, 136.77], [522.41, 121.0]];

// Palette (sRGB): cream concrete of the 1923 shell, grey bowl concrete, gold-tan benches, turf, Cal gold, navy.
const C = {
  cream: 0xd9d1bc,
  creamDark: 0xbdb39c,
  creamLight: 0xe6dfcc,
  bowl: 0x9d988d,
  aisle: 0xb7b1a5,
  bench: 0xd0a955,
  footwell: 0x8f8a80,
  walk: 0xb9b4aa,
  wall: 0x2c3f5e,
  turf: 0x487f38,
  turf2: 0x528a40,
  line: 0xf1f1ea,
  endzone: 0xd6a72f,
  navy: 0x22375a,
  recess: 0x2a2c30,
  mullion: 0x5d625f,
  press: 0xe9e9e4,
  pressDark: 0x8e9398,
  pole: 0xeeeeea,
  post: 0xf0cf3a,
  board: 0x1c2026,
  boardBack: 0x6f7378,
};

export const STADIUM_CONST = { FIELD_C, FIELD_ANGLE, ROW0_Y, RIM_Y, PARAPET_Y, ROWS };

interface Ray { d: P2; tIn: number; tRim: number; tOut: number; aisle: boolean; ys: number[]; ts: number[]; walkY: number }

function buildStadium(ctx: LandmarkCtx): THREE.Object3D {
  const { THREE: T } = ctx;
  const shell = ctx.building(SHELL_ID);
  if (!shell || !shell.holes.length) throw new Error('memorial-stadium: OSM shell r1734979 not found');
  const outer = shell.footprint as P2[];
  const hole = shell.holes[0] as P2[];
  const h = (x: number, z: number) => ctx.heightAt(x, z);
  const fieldY = h(FIELD_C[0], FIELD_C[1]);
  const turfY = fieldY + 0.15;

  const m = new Mesher();
  const glass = new Mesher();
  const glow = new Mesher();
  const walk = new WalkBuilder();

  // ---------- rays: one per sample on the field wall, aisle-first per section ----------
  const Lh = polyLength(hole);
  const secLen = Lh / SECTIONS;
  const rays: Ray[] = [];
  const at = (d: P2, t: number): P2 => [FIELD_C[0] + d[0] * t, FIELD_C[1] + d[1] * t];
  for (let s = 0; s < SECTIONS; s++) {
    const s0 = s * secLen;
    const marks = [s0, s0 + AISLE_W];
    for (let j = 1; j < SUB; j++) marks.push(s0 + AISLE_W + ((secLen - AISLE_W) * j) / SUB);
    marks.forEach((sv, j) => {
      const p = pointAt(hole, sv);
      const dx = p[0] - FIELD_C[0], dz = p[1] - FIELD_C[1];
      const L = Math.hypot(dx, dz);
      const d: P2 = [dx / L, dz / L];
      // Field wall: the OSM ring, or earlier where the lidar ground already rises (east side, cut into the hill).
      let tIn = L;
      for (let t = L - 12; t < L; t += 0.25) {
        const q = at(d, t);
        if (h(q[0], q[1]) > fieldY + 0.1) { tIn = t; break; }
      }
      const tOut = rayHitFar(outer, FIELD_C, d);
      // Rim: 3.5 m inside the exterior wall, or where the hill reaches the rim height.
      let tRim = tOut - 3.5;
      for (let t = tIn + 20; t < tOut - 3.5; t += 0.5) {
        const q = at(d, t);
        if (h(q[0], q[1]) > RIM_Y - 0.6) { tRim = t; break; }
      }
      rays.push({ d, tIn, tRim, tOut, aisle: j === 0, ys: [], ts: [], walkY: RIM_Y });
    });
  }
  const N = rays.length;
  const tIns = smoothCircular(rays.map((r) => r.tIn), 1, 2);
  const tRims = smoothCircular(rays.map((r) => r.tRim), 2, 2);
  rays.forEach((r, i) => { r.tIn = Math.min(r.tIn, tIns[i] + 0.3); r.tRim = tRims[i]; });

  // Row heights per ray: design slope, lifted clear of the lidar ground, never descending.
  const rise = (RIM_Y - ROW0_Y) / ROWS;
  for (const r of rays) {
    const dt = (r.tRim - r.tIn) / ROWS;
    let prev = -Infinity;
    for (let k = 0; k <= ROWS; k++) r.ts.push(r.tIn + dt * k);
    for (let k = 0; k < ROWS; k++) {
      let g = -Infinity;
      for (const f of [0.05, 0.5, 0.95]) {
        const q = at(r.d, r.ts[k] + dt * f);
        g = Math.max(g, h(q[0], q[1]));
      }
      const y = Math.max(ROW0_Y + rise * k, g + CLEAR, prev + 0.08);
      r.ys.push(y);
      prev = y;
    }
    let g = -Infinity;
    for (let t = r.ts[ROWS]; t <= r.tOut; t += 1) { const q = at(r.d, t); g = Math.max(g, h(q[0], q[1])); }
    r.walkY = Math.max(RIM_Y, g + CLEAR, prev + 0.08);
  }

  // ---------- bowl: field wall, risers, treads, rim walkway ----------
  const P = (r: Ray, t: number, y: number): V3 => { const q = at(r.d, t); return [q[0], y, q[1]]; };
  for (let i = 0; i < N; i++) {
    const a = rays[i], b = rays[(i + 1) % N];
    const inward: V3 = [-(a.d[0] + b.d[0]), 0, -(a.d[1] + b.d[1])];
    const seat = a.aisle ? C.aisle : C.bench;
    // Field wall (riser 0).
    m.quad(P(a, a.tIn, turfY - 0.05), P(b, b.tIn, turfY - 0.05), P(b, b.tIn, b.ys[0]), P(a, a.tIn, a.ys[0]), inward, C.wall);
    for (let k = 0; k < ROWS; k++) {
      // Tread k.
      // Bench at the front of the tread fading to the concrete footwell behind it.
      const back = a.aisle ? C.aisle : C.footwell;
      m.quadC(P(a, a.ts[k], a.ys[k]), P(b, b.ts[k], b.ys[k]), P(b, b.ts[k + 1], b.ys[k]), P(a, a.ts[k + 1], a.ys[k]), [0, 1, 0], seat, seat, back, back);
      // Riser up to the next tread (or the walkway).
      const ya1 = k + 1 < ROWS ? a.ys[k + 1] : a.walkY;
      const yb1 = k + 1 < ROWS ? b.ys[k + 1] : b.walkY;
      m.quad(P(a, a.ts[k + 1], a.ys[k]), P(b, b.ts[k + 1], b.ys[k]), P(b, b.ts[k + 1], yb1), P(a, a.ts[k + 1], ya1), inward, C.bowl);
    }
    // Rim walkway out to the exterior wall.
    m.quad(P(a, a.ts[ROWS], a.walkY), P(b, b.ts[ROWS], b.walkY), P(b, b.tOut + 0.2, b.walkY), P(a, a.tOut + 0.2, a.walkY), [0, 1, 0], C.walk);
  }

  // Walkable bowl: through the middle of each tread, then the walkway.
  const wrows: V3[][] = [];
  wrows.push(rays.map((r) => P(r, r.tIn + 0.02, r.ys[0])));
  for (let k = 0; k < ROWS; k++) wrows.push(rays.map((r) => P(r, (r.ts[k] + r.ts[k + 1]) / 2, r.ys[k])));
  wrows.push(rays.map((r) => P(r, r.ts[ROWS] + 0.4, r.walkY)));
  wrows.push(rays.map((r) => P(r, r.tOut - 0.7, r.walkY)));
  walk.grid(wrows, true);

  // Field wall colliders (climbable): thin prisms along the inner edge.
  for (let i = 0; i < N; i++) {
    const a = rays[i], b = rays[(i + 1) % N];
    const p0 = at(a.d, a.tIn), p1 = at(b.d, b.tIn), p2 = at(b.d, b.tIn + 0.6), p3 = at(a.d, a.tIn + 0.6);
    ctx.addCollider({ kind: 'prism', polygon: [p0, p1, p2, p3], yMin: fieldY - 1, yMax: Math.min(a.ys[0], b.ys[0]), walkableTop: true });
  }

  // ---------- field ----------
  buildField(ctx, m, rays.map((r) => at(r.d, r.tIn)), turfY);
  ctx.addCollider({ kind: 'prism', polygon: rays.map((r) => at(r.d, r.tIn)), yMin: fieldY - 2, yMax: turfY, walkableTop: true });

  // ---------- exterior wall, facade arches, parapet, flagpoles ----------
  buildFacade(ctx, m, glass, outer);

  // ---------- video boards over both end rims (lidar: ~18 m wide, tops ~154.4 m, on the field axis) ----------
  {
    const ca = Math.cos(FIELD_ANGLE), sa = Math.sin(FIELD_ANGLE);
    const F = (u: number, w: number): P2 => [FIELD_C[0] + ca * u - sa * w, FIELD_C[1] + sa * u + ca * w];
    for (const [u, w0, w1] of [[-111.5, -10, 8], [112.5, -12, 6]] as [number, number, number][]) {
      const s = Math.sign(u);
      const a = F(u, w0), b = F(u, w1), a2 = F(u + s * 1.2, w0), b2 = F(u + s * 1.2, w1);
      const toField: V3 = [-ca * s, 0, -sa * s];
      const y0 = PARAPET_Y + 1.6, y1 = 154.4;
      m.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], toField, C.board);
      m.quad([a2[0], y0, a2[1]], [b2[0], y0, b2[1]], [b2[0], y1, b2[1]], [a2[0], y1, a2[1]], [-toField[0], 0, -toField[2]], C.boardBack);
      for (const [p, q] of [[a, a2], [b, b2]]) m.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], [p[0] - (a[0] + b[0]) / 2, 0, p[1] - (a[1] + b[1]) / 2], C.boardBack);
      m.quad([a[0], y1, a[1]], [b[0], y1, b[1]], [b2[0], y1, b2[1]], [a2[0], y1, a2[1]], [0, 1, 0], C.boardBack);
      m.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b2[0], y0, b2[1]], [a2[0], y0, a2[1]], [0, -1, 0], C.boardBack);
      for (const w of [w0 + 3, w1 - 3]) {
        const p = F(u + s * 0.6, w);
        m.box(p[0], p[1], RIM_Y - 0.2, y0, 0.35, 0.35, FIELD_ANGLE, C.boardBack);
      }
    }
  }

  // ---------- press box ----------
  buildPressBox(ctx, m, glass, glow);

  const group = new T.Group();
  group.name = 'memorial-stadium';
  const main = new T.Mesh(m.geometry(), vcMaterial(0.9));
  main.name = 'stadium';
  group.add(main);
  if (glass.triangles) {
    const g = new T.Mesh(glass.geometry(), ctx.mats.glass);
    g.name = 'stadium glass';
    group.add(g);
  }
  if (glow.triangles) {
    const g = new T.Mesh(glow.geometry(), ctx.mats.lampGlow);
    g.name = 'stadium lights';
    g.castShadow = false;
    group.add(g);
  }
  const wm = walk.mesh();
  group.add(wm);
  ctx.addWalkable(wm);
  return group;
}

/** Turf, yard lines, gold end zones, navy surround, green apron to the wall, goalposts. Coplanar but never overlapping. */
function buildField(ctx: LandmarkCtx, m: Mesher, wallRing: P2[], y: number): void {
  const ca = Math.cos(FIELD_ANGLE), sa = Math.sin(FIELD_ANGLE);
  const F = (u: number, w: number): P2 => [FIELD_C[0] + ca * u - sa * w, FIELD_C[1] + sa * u + ca * w];
  const V = (u: number, w: number): V3 => { const p = F(u, w); return [p[0], y, p[1]]; };
  const up: V3 = [0, 1, 0];
  const HL = 54.864, HW = 24.384; // half length incl. end zones, half width
  const GOAL = 45.72;
  const LW = 0.3; // stylised line width (real lines are 4 in)
  // Strips along the axis: end zone | goal line | 5-yd bands with lines | goal line | end zone.
  const cuts: { u0: number; u1: number; c: number }[] = [];
  cuts.push({ u0: -HL, u1: -GOAL - LW / 2, c: C.endzone });
  for (let k = 0; k <= 18; k++) {
    const u = -GOAL + k * 4.572;
    cuts.push({ u0: u - LW / 2, u1: u + LW / 2, c: C.line });
    if (k < 18) cuts.push({ u0: u + LW / 2, u1: u + 4.572 - LW / 2, c: k % 2 ? C.turf2 : C.turf });
  }
  cuts.push({ u0: GOAL + LW / 2, u1: HL, c: C.endzone });
  for (const s of cuts) m.quad(V(s.u0, -HW), V(s.u1, -HW), V(s.u1, HW), V(s.u0, HW), up, s.c);
  // Around the field of play: white border, navy surround, green apron to the wall — as radial strips from the
  // field centre (rays through every rectangle corner), clipped at the wall so nothing overlaps.
  const rects: [number, number][] = [[HL, HW], [HL + 1.0, HW + 1.0], [HL + 4.5, HW + 4.0]];
  const colors = [C.line, C.navy, C.turf];
  const angOf = (dx: number, dz: number) => Math.atan2(dz, dx);
  const dirs: number[] = wallRing.map(([x, z]) => angOf(x - FIELD_C[0], z - FIELD_C[1]));
  for (const [a, b] of rects) for (const su of [-1, 1]) for (const sw of [-1, 1]) {
    const p = F(su * a, sw * b);
    dirs.push(angOf(p[0] - FIELD_C[0], p[1] - FIELD_C[1]));
  }
  dirs.sort((p, q) => p - q);
  const rectT = (ang: number, a: number, b: number) => {
    const dx = Math.cos(ang), dz = Math.sin(ang);
    const du = ca * dx + sa * dz, dw = -sa * dx + ca * dz;
    return Math.min(Math.abs(du) > 1e-9 ? a / Math.abs(du) : Infinity, Math.abs(dw) > 1e-9 ? b / Math.abs(dw) : Infinity);
  };
  const samples = dirs.map((ang) => {
    const d: P2 = [Math.cos(ang), Math.sin(ang)];
    const tw = rayHit(wallRing, FIELD_C, d) - 0.02;
    const ts = [rectT(ang, HL, HW), ...rects.map(([a, b]) => rectT(ang, a, b)).slice(1), tw].map((t) => Math.min(t, tw));
    return { d, ts };
  });
  for (let i = 0; i < samples.length; i++) {
    const A = samples[i], B = samples[(i + 1) % samples.length];
    for (let k = 0; k < 3; k++) {
      const a0 = A.ts[k], a1 = A.ts[k + 1], b0 = B.ts[k], b1 = B.ts[k + 1];
      if (a1 - a0 < 1e-3 && b1 - b0 < 1e-3) continue;
      const P = (s: { d: P2 }, t: number): V3 => [FIELD_C[0] + s.d[0] * t, y, FIELD_C[1] + s.d[1] * t];
      m.quad(P(A, a0), P(B, b0), P(B, b1), P(A, a1), up, colors[k]);
    }
  }
  // Goalposts (single-post slingshot): base 1.8 m behind the end line, crossbar 3.05 m, uprights 5.64 m apart.
  for (const sgn of [-1, 1]) {
    const back = F(sgn * (HL + 1.8), 0), line = F(sgn * HL, 0);
    m.cylinder(back[0], back[1], y - 0.1, y + 3.05, 0.14, 6, C.post, false);
    m.beam(back, line, 0.22, y + 2.85, y + 3.12, C.post);
    m.beam(F(sgn * HL, -2.82), F(sgn * HL, 2.82), 0.18, y + 2.95, y + 3.13, C.post);
    for (const w of [-2.82, 2.82]) {
      const p = F(sgn * HL, w);
      m.cylinder(p[0], p[1], y + 3.0, y + 12.2, 0.07, 5, C.post);
    }
    ctx.addCollider({ kind: 'cylinder', center: back, radius: 0.2, yMin: y - 1, yMax: y + 3.1 });
  }
}

/** The 1923 exterior wall along the outer ring: rusticated base with doorways, tall round arches, cornice, parapet. */
function buildFacade(ctx: LandmarkCtx, m: Mesher, glass: Mesher, outer: P2[]): void {
  const L = polyLength(outer);
  const nb = Math.round(L / 7.6);
  const bw = L / nb;
  const THICK = 0.7;
  let flag = 0;
  for (let j = 0; j < nb; j++) {
    const A = pointAt(outer, j * bw), B = pointAt(outer, (j + 1) * bw);
    const dx = B[0] - A[0], dz = B[1] - A[1];
    const w = Math.hypot(dx, dz);
    const t: P2 = [dx / w, dz / w];
    let n: P2 = [-t[1], t[0]];
    const mid: P2 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    if (n[0] * (mid[0] - FIELD_C[0]) + n[1] * (mid[1] - FIELD_C[1]) < 0) n = [-n[0], -n[1]];
    const g = Math.min(
      ctx.heightAt(A[0] + n[0] * 1.5, A[1] + n[1] * 1.5),
      ctx.heightAt(B[0] + n[0] * 1.5, B[1] + n[1] * 1.5),
      ctx.heightAt(mid[0] + n[0] * 1.5, mid[1] + n[1] * 1.5),
    ) - 0.4;
    const H = PARAPET_Y - g;
    // Local frame: u along the wall from A, y up; outward n. Face at the ring line, inner face THICK inside.
    const W = (u: number, y: number, out = 0): V3 => [A[0] + t[0] * u + n[0] * out, y, A[1] + t[1] * u + n[1] * out];
    const nh: V3 = [n[0], 0, n[1]];
    const ih: V3 = [-n[0], 0, -n[1]];
    // Parapet top and inner face (down to the walkway; the bowl covers the rest).
    m.quad(W(0, PARAPET_Y, 0.05), W(w, PARAPET_Y, 0.05), W(w, PARAPET_Y, -THICK), W(0, PARAPET_Y, -THICK), [0, 1, 0], C.creamLight);
    m.quad(W(0, RIM_Y - 0.5, -THICK), W(w, RIM_Y - 0.5, -THICK), W(w, PARAPET_Y, -THICK), W(0, PARAPET_Y, -THICK), ih, C.cream);
    ctx.addCollider({
      kind: 'prism', polygon: [[W(0, 0)[0], W(0, 0)[2]], [W(w, 0)[0], W(w, 0)[2]], [W(w, 0, -THICK)[0], W(w, 0, -THICK)[2]], [W(0, 0, -THICK)[0], W(0, 0, -THICK)[2]]],
      yMin: g - 1, yMax: PARAPET_Y, walkableTop: true,
    });
    if (H < 8) {
      // Hill side: the rim meets the ground; a plain parapet wall.
      m.quad(W(0, g, 0), W(w, g, 0), W(w, PARAPET_Y, 0), W(0, PARAPET_Y, 0), nh, C.cream);
      continue;
    }
    const full = H > 15;
    // Openings in this bay (local u, y): a doorway in the base and, on the tall west and end walls, a round arch.
    const holes: P2[][] = [];
    const baseTop = g + Math.min(6.2, H * 0.32);
    const doorW = 2.0, doorH = Math.min(3.3, (baseTop - g) * 0.6);
    const door: P2[] = [[w / 2 - doorW / 2, g + 0.4], [w / 2 + doorW / 2, g + 0.4], [w / 2 + doorW / 2, g + 0.4 + doorH], [w / 2 - doorW / 2, g + 0.4 + doorH]];
    holes.push(door);
    const corniceY = PARAPET_Y - 2.4;
    let arch: P2[] | null = null;
    if (full) {
      const aw = Math.min(3.9, w * 0.52);
      const a0 = baseTop + 0.9, top = corniceY - 1.0;
      const vs = top - aw / 2;
      arch = archOutline(aw, a0, vs, 8).map(([u, y]) => [u + w / 2, y] as P2);
      holes.push(arch);
    }
    const face: P2[] = [[0, g], [w, g], [w, PARAPET_Y], [0, PARAPET_Y]];
    const tris = THREE.ShapeUtils.triangulateShape(face.map(([u, y]) => new THREE.Vector2(u, y)), holes.map((hh) => hh.map(([u, y]) => new THREE.Vector2(u, y))));
    const all = [...face, ...holes.flat()];
    for (const [a, b, c] of tris) {
      const pa = all[a], pb = all[b], pc = all[c];
      // Rusticated base slightly darker than the arcade above.
      const yc = (pa[1] + pb[1] + pc[1]) / 3;
      m.tri(W(pa[0], pa[1]), W(pb[0], pb[1]), W(pc[0], pc[1]), nh, yc < baseTop ? C.creamDark : C.cream);
    }
    // Reveals and recessed infill.
    const reveal = (ring: P2[], depth: number, infill: Mesher, infillColor: number) => {
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length];
        // Face the reveal toward the opening's centre.
        const cu = ring.reduce((s, v) => s + v[0], 0) / ring.length, cy = ring.reduce((s, v) => s + v[1], 0) / ring.length;
        const mu = (p[0] + q[0]) / 2 - cu, my = (p[1] + q[1]) / 2 - cy;
        const hint: V3 = [-(t[0] * mu), -my, -(t[1] * mu)];
        m.quad(W(p[0], p[1], 0), W(q[0], q[1], 0), W(q[0], q[1], -depth), W(p[0], p[1], -depth), hint, C.creamDark);
      }
      infill.face(ring.map(([u, y]) => W(u, y, -depth)), nh, infillColor);
    };
    reveal(door, 0.5, m, C.recess);
    if (arch) {
      reveal(arch, 0.8, glass, 0);
      // Archivolt: a raised band round the head and jambs.
      const aw = arch[1][0] - arch[0][0], r = aw / 2, cu = w / 2, a0 = arch[0][1], vs = arch[2][1];
      const BW = 0.5, OUT = 0.2;
      const inner = arch.slice(1).concat([arch[0]]); // (r,a0) up, over the head, down to (-r,a0)
      const outer = inner.map(([u, y]) => {
        if (y <= vs + 1e-6) return [u + Math.sign(u - cu) * BW, y] as P2;
        const du = u - cu, dy = y - vs, L = Math.hypot(du, dy);
        return [cu + (du / L) * (r + BW), vs + (dy / L) * (r + BW)] as P2;
      });
      for (let i = 0; i + 1 < inner.length; i++) {
        const p0 = inner[i], p1 = inner[i + 1], q0 = outer[i], q1 = outer[i + 1];
        m.quad(W(p0[0], p0[1], OUT), W(p1[0], p1[1], OUT), W(q1[0], q1[1], OUT), W(q0[0], q0[1], OUT), nh, C.creamLight);
        const mu = (q0[0] + q1[0]) / 2 - cu, my = (q0[1] + q1[1]) / 2 - vs;
        m.quad(W(q0[0], q0[1], 0), W(q1[0], q1[1], 0), W(q1[0], q1[1], OUT), W(q0[0], q0[1], OUT), [t[0] * mu, my, t[1] * mu], C.cream);
        m.quad(W(p0[0], p0[1], 0), W(p1[0], p1[1], 0), W(p1[0], p1[1], OUT), W(p0[0], p0[1], OUT), [-t[0] * (p0[0] - cu), -(p0[1] - vs), -t[1] * (p0[0] - cu)], C.creamDark);
      }
      // Keystone.
      const k = W(cu, vs + r + BW * 0.4, 0);
      m.box(k[0] + n[0] * 0.15, k[2] + n[1] * 0.15, vs + r - 0.1, vs + r + BW + 0.35, 0.38, 0.3, Math.atan2(t[1], t[0]), C.creamLight);
      // Glazing bars.
      const D = -0.74, MW = 0.07;
      for (const fu of [-1 / 3, 1 / 3]) {
        const u = cu + fu * r;
        const top = vs + Math.sqrt(Math.max(0, r * r - (fu * r) ** 2));
        m.quad(W(u - MW, a0, D), W(u + MW, a0, D), W(u + MW, top, D), W(u - MW, top, D), nh, C.mullion);
      }
      for (const fy of [0.34, 0.67, 1]) {
        const yy = a0 + (vs - a0) * fy;
        m.quad(W(cu - r, yy - MW, D), W(cu + r, yy - MW, D), W(cu + r, yy + MW, D), W(cu - r, yy + MW, D), nh, C.mullion);
      }
    }
    // Belt course over the base and the cornice under the parapet (projecting bands).
    const band = (y0: number, y1: number, out: number) => {
      m.quad(W(0, y0, out), W(w, y0, out), W(w, y1, out), W(0, y1, out), nh, C.creamLight);
      m.quad(W(0, y1, 0), W(w, y1, 0), W(w, y1, out), W(0, y1, out), [0, 1, 0], C.creamLight);
      m.quad(W(0, y0, 0), W(w, y0, 0), W(w, y0, out), W(0, y0, out), [0, -1, 0], C.creamDark);
    };
    band(baseTop, baseTop + 0.45, 0.25);
    band(corniceY, corniceY + 0.7, 0.55);
    // Flagpoles on the parapet over the west and end walls.
    if (full && flag++ % 4 === 0) {
      const p = W(w / 2, 0, -THICK / 2);
      m.cylinder(p[0], p[2], PARAPET_Y, PARAPET_Y + 9.5, 0.1, 6, C.pole);
      m.cylinder(p[0], p[2], PARAPET_Y + 9.5, PARAPET_Y + 9.75, 0.16, 6, C.pole);
    }
  }
}

/** 2012 press box over the upper west stands: white body, two glass bands toward the field, thin flat roof. */
function buildPressBox(ctx: LandmarkCtx, m: Mesher, glass: Mesher, glow: Mesher): void {
  const front = PRESS_FRONT;
  const back = PRESS_BACK.slice().reverse(); // north-west → south-east, like the front
  const toField = (p: P2): P2 => { const dx = FIELD_C[0] - p[0], dz = FIELD_C[1] - p[1]; const L = Math.hypot(dx, dz); return [dx / L, dz / L]; };
  const Y0 = 136.0, ROOF0 = 153.6, ROOF1 = 155.0;
  const bands: [number, number, 'g' | 'w'][] = [
    [Y0, 137.6, 'w'], [137.6, 141.3, 'g'], [141.3, 142.9, 'w'], [142.9, 147.6, 'g'], [147.6, 148.8, 'w'], [148.8, 152.4, 'g'], [152.4, ROOF0, 'w'],
  ];
  // Field face: glass bands set 0.4 m behind white spandrels, mullions every ~6 m.
  for (let i = 0; i + 1 < front.length; i++) {
    const a = front[i], b = front[i + 1];
    const f = toField([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    const hint: V3 = [f[0], 0, f[1]];
    for (const [y0, y1, kind] of bands) {
      const inset = kind === 'g' ? -0.5 : 0;
      const A: P2 = [a[0] + f[0] * inset, a[1] + f[1] * inset], B: P2 = [b[0] + f[0] * inset, b[1] + f[1] * inset];
      const target = kind === 'g' ? glass : m;
      target.quad([A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], hint, C.press);
      if (kind === 'w') {
        // Slab edge soffit/top so the inset glass reads.
        m.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0] - f[0] * 0.5, y0, b[1] - f[1] * 0.5], [a[0] - f[0] * 0.5, y0, a[1] - f[1] * 0.5], [0, -1, 0], C.pressDark);
        m.quad([a[0], y1, a[1]], [b[0], y1, b[1]], [b[0] - f[0] * 0.5, y1, b[1] - f[1] * 0.5], [a[0] - f[0] * 0.5, y1, a[1] - f[1] * 0.5], [0, 1, 0], C.press);
      }
    }
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nm = Math.max(1, Math.round(len / 6));
    for (let k = 0; k <= nm; k++) {
      const u = k / nm;
      const p: P2 = [a[0] + (b[0] - a[0]) * u - f[0] * 0.25, a[1] + (b[1] - a[1]) * u - f[1] * 0.25];
      m.box(p[0], p[1], 137.6, 152.4, 0.18, 0.3, Math.atan2(b[1] - a[1], b[0] - a[0]), C.pressDark);
    }
  }
  // Back face (above the old parapet) and ends.
  for (let i = 0; i + 1 < back.length; i++) {
    const a = back[i], b = back[i + 1];
    const f = toField([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    m.quad([a[0], PARAPET_Y - 0.2, a[1]], [b[0], PARAPET_Y - 0.2, b[1]], [b[0], ROOF0, b[1]], [a[0], ROOF0, a[1]], [-f[0], 0, -f[1]], C.press);
    glass.quad([a[0] - f[0] * 0.02, 148.6, a[1] - f[1] * 0.02], [b[0] - f[0] * 0.02, 148.6, b[1] - f[1] * 0.02], [b[0] - f[0] * 0.02, 152.2, b[1] - f[1] * 0.02], [a[0] - f[0] * 0.02, 152.2, a[1] - f[1] * 0.02], [-f[0], 0, -f[1]], 0);
  }
  for (const [p, q, sgn] of [[front[0], back[0], -1], [front[front.length - 1], back[back.length - 1], 1]] as [P2, P2, number][]) {
    const along: P2 = sgn < 0 ? [front[0][0] - front[1][0], front[0][1] - front[1][1]] : [q[0] - back[back.length - 2][0], q[1] - back[back.length - 2][1]];
    m.quad([p[0], Y0, p[1]], [q[0], Y0, q[1]], [q[0], ROOF0, q[1]], [p[0], ROOF0, p[1]], [along[0], 0, along[1]], C.press);
  }
  // Roof slab: overhangs 2 m toward the field and 5 m past the exterior wall.
  const roofFront = front.map((p) => { const f = toField(p); return [p[0] + f[0] * 2, p[1] + f[1] * 2] as P2; });
  const roofBack = back.map((p) => { const f = toField(p); return [p[0] - f[0] * 5, p[1] - f[1] * 5] as P2; });
  const roofRing: P2[] = [...roofFront, ...roofBack.slice().reverse()];
  m.flat(roofRing, ROOF1, C.press);
  m.flat(roofRing, ROOF0, C.pressDark, [], true);
  for (let i = 0; i < roofRing.length; i++) {
    const a = roofRing[i], b = roofRing[(i + 1) % roofRing.length];
    const cx = roofRing.reduce((s, p) => s + p[0], 0) / roofRing.length, cz = roofRing.reduce((s, p) => s + p[1], 0) / roofRing.length;
    const hint: V3 = [(a[0] + b[0]) / 2 - cx, 0, (a[1] + b[1]) / 2 - cz];
    m.quad([a[0], ROOF0, a[1]], [b[0], ROOF0, b[1]], [b[0], ROOF1, b[1]], [a[0], ROOF1, a[1]], hint, C.press);
  }
  // Downlights under the roof edge (lit at night), and their light.
  for (let i = 0; i < roofFront.length; i++) {
    const p = roofFront[i];
    const f = toField(p);
    const q: P2 = [p[0] - f[0] * 0.8, p[1] - f[1] * 0.8];
    glow.box(q[0], q[1], ROOF0 - 0.25, ROOF0 - 0.02, 0.9, 0.35, Math.atan2(f[1], f[0]) + Math.PI / 2, 0xffffff);
    if (i % 2 === 0) ctx.addLamp(q[0], ROOF0 - 0.4, q[1], { intensity: 1.5 });
  }
  const poly: P2[] = [...front, ...back.slice().reverse()];
  ctx.addCollider({ kind: 'prism', polygon: poly, yMin: Y0 - 0.5, yMax: ROOF1, walkableTop: true });
}

const stadium: Landmark = {
  id: 'memorial-stadium',
  name: 'California Memorial Stadium',
  replaces: [SHELL_ID],
  // False lidar trees detected on the south-east end stands.
  clearTrees: [{ x: 672, z: 159, r: 3 }, { x: 666, z: 164, r: 3 }],
  views: [
    { name: 'stadium from the hill above', pos: [700, 230, -60], target: [612, 135, 120] },
    { name: 'inside the stadium bowl', pos: [674.7, 140.8, 64.7], target: [585, 124, 145] },
    { name: 'west facade arches', pos: [494, 126.0, 46], target: [548, 140.0, 100] },
  ],
  build: buildStadium,
};

export default stadium;
