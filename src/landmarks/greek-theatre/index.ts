/**
 * Hearst Greek Theatre.
 *
 * Facts:
 * - https://en.wikipedia.org/wiki/Hearst_Greek_Theatre : built 1903 (first used 16 May 1903, dedicated 24 September
 *   1903), designed by John Galen Howard with Julia Morgan assisting, paid for by William Randolph Hearst, based on
 *   the theatre at Epidaurus, 8,500 seats. "Doric columns and entablatures" line high walls on three sides of the
 *   stage, closed at both ends by square piers; a central doorway in an aedicule with secondary doors at the sides.
 *   Seating: a grassy area at the top, then 19 rows of concrete benches in a semicircle with 11 aisles.
 * - https://calperformances.org/visit/venues/greek-theatre/ : main stage 127 ft x 28 ft (38.7 m x 8.5 m).
 * - https://www.enr.com/articles/10582 : 40-ft unreinforced concrete columns (column + entablature height here).
 *
 * Placement and sizes from data (the open-air bowl is not a baked building, so nothing is replaced):
 * - OSM way 24025050 (building=theatre) and the USGS 3DEP 2021 lidar surface: orchestra centre (306.1, -179.3) from
 *   circle fits to the bowl contours, stage axis 52 deg from the long stage wall, orchestra floor 120.9 m, stage
 *   122.8 m, stage wall top 135.5 m (end piers 136.1 m), wall 4.9 m thick, wings 4 m thick, stage 39.5 m between
 *   the wings and 8.5 m deep. Bowl profile along the axis: orchestra to r 8.6 m, shallow terraces to r 22 m
 *   (122.9 m), a 1.4 m wall, 19 concrete rows to r 39 m (132.8 m), a 4 m walkway, grass terraces to r 56 m
 *   (139.0 m), a flat top beyond.
 * Reference photos (Wikimedia Commons, Category:Hearst Greek Theatre): the stage wall with fluted engaged Doric
 * columns on a tall dado, a frieze of roundels and a cornice; grey concrete benches; Esri World Imagery for the grass
 * terraces.
 */
import type { Landmark, LandmarkCtx } from '../types';
import { Mesher, WalkBuilder, vcMaterial, type P2, type V3 } from '../memorial-stadium/kit';

const O: P2 = [306.1, -179.3];
const U: P2 = [0.6145, 0.789]; // along the stage wall, toward the south-east wing
const V: P2 = [0.789, -0.6145]; // toward the audience (north-east)
const YAW = Math.atan2(U[1], U[0]);
const CLEAR = 0.12;

const C = {
  wall: 0xa9a191, // panels between the columns
  wallShade: 0x988f7e,
  column: 0xcfc8b8,
  trim: 0xc9c2b2,
  dark: 0x2b2b2d,
  stage: 0x8f887c,
  orchestra: 0x9f998d,
  tread: 0xaca495,
  benchBack: 0x8a8377,
  riser: 0x7f786d,
  aisle: 0xbab3a6,
  grass: 0x6c8f45,
  grassDry: 0x8a9a52,
  curb: 0xd5cfc2,
  chair: 0xbeb7a9,
};

/** World point from stage-frame (u along the wall, y up, v toward the seats). */
const W = (u: number, y: number, v: number): V3 => [O[0] + u * U[0] + v * V[0], y, O[1] + u * U[1] + v * V[1]];
const W2 = (u: number, v: number): P2 => [O[0] + u * U[0] + v * V[0], O[1] + u * U[1] + v * V[1]];
const dirUV = (du: number, dv: number): V3 => [du * U[0] + dv * V[0], 0, du * U[1] + dv * V[1]];

// Bowl profile (radius from the orchestra centre, tread height).
const ORCH_R = 8.6;
const LOWER = { r0: ORCH_R, r1: 22.2, n: 6, y1: 122.9 };
const MAIN = { r0: 23.0, r1: 39.0, n: 19, y0: 124.3, y1: 132.35 };
const WALK = { r0: 39.0, r1: 43.0, y: 132.8 };
const GRASS = { r0: 43.0, r1: 56.0, n: 10, y0: 133.4, y1: 139.0 };
const TOP = { r0: 56.0, r1: 60.0, y: 139.2 };
const A_MAX = (96 * Math.PI) / 180;
const AISLES = 11;

interface Row { r0: number; r1: number; y: number; kind: 'lower' | 'main' | 'walk' | 'grass' | 'top' }

function rows(yo: number): Row[] {
  const out: Row[] = [];
  for (let k = 0; k < LOWER.n; k++) {
    const r0 = LOWER.r0 + ((LOWER.r1 - LOWER.r0) * k) / LOWER.n, r1 = LOWER.r0 + ((LOWER.r1 - LOWER.r0) * (k + 1)) / LOWER.n;
    out.push({ r0, r1, y: yo + ((LOWER.y1 - yo) * (k + 1)) / LOWER.n, kind: 'lower' });
  }
  out.push({ r0: LOWER.r1, r1: MAIN.r0, y: LOWER.y1, kind: 'lower' });
  for (let k = 0; k < MAIN.n; k++) {
    const r0 = MAIN.r0 + ((MAIN.r1 - MAIN.r0) * k) / MAIN.n, r1 = MAIN.r0 + ((MAIN.r1 - MAIN.r0) * (k + 1)) / MAIN.n;
    out.push({ r0, r1, y: MAIN.y0 + ((MAIN.y1 - MAIN.y0) * k) / (MAIN.n - 1), kind: 'main' });
  }
  out.push({ r0: WALK.r0, r1: WALK.r1, y: WALK.y, kind: 'walk' });
  for (let k = 0; k < GRASS.n; k++) {
    const r0 = GRASS.r0 + ((GRASS.r1 - GRASS.r0) * k) / GRASS.n, r1 = GRASS.r0 + ((GRASS.r1 - GRASS.r0) * (k + 1)) / GRASS.n;
    out.push({ r0, r1, y: GRASS.y0 + ((GRASS.y1 - GRASS.y0) * k) / (GRASS.n - 1), kind: 'grass' });
  }
  out.push({ r0: TOP.r0, r1: TOP.r1, y: TOP.y, kind: 'top' });
  return out;
}

function buildGreek(ctx: LandmarkCtx) {
  const { THREE: T } = ctx;
  const h = (x: number, z: number) => ctx.heightAt(x, z);
  const hUV = (u: number, v: number) => { const p = W2(u, v); return h(p[0], p[1]); };
  const m = new Mesher();
  const walk = new WalkBuilder();
  const yo = hUV(0, 0) + 0.02; // orchestra floor (open ground, drawn by the terrain)

  // ---------- seating bowl ----------
  const R = rows(yo);
  // Sample angles (from the audience axis, + toward +u): uniform 3 deg plus both edges of each aisle.
  const aisleAt: number[] = [];
  for (let i = 0; i < AISLES; i++) aisleAt.push(((-80 + (160 * i) / (AISLES - 1)) * Math.PI) / 180);
  const halfAisle = 0.6 / 30;
  const angles = new Set<number>();
  for (let a = -A_MAX; a <= A_MAX + 1e-9; a += (3 * Math.PI) / 180) angles.add(+a.toFixed(6));
  for (const a of aisleAt) { angles.add(+(a - halfAisle).toFixed(6)); angles.add(+(a + halfAisle).toFixed(6)); }
  const A = [...angles].sort((p, q) => p - q);
  const isAisle = (a0: number, a1: number) => aisleAt.some((a) => Math.abs((a0 + a1) / 2 - a) < halfAisle * 0.9);
  const dirA = (a: number): P2 => [Math.cos(a), Math.sin(a)]; // (v, u) components
  const at = (a: number, r: number, y: number): V3 => { const [cv, su] = dirA(a); return W(su * r, y, cv * r); };
  const groundAt = (a: number, r: number) => { const [cv, su] = dirA(a); return hUV(su * r, cv * r); };

  // Tread heights per (angle, row): design profile lifted clear of the lidar ground, never descending.
  const Y: number[][] = A.map((a) => {
    let prev = -Infinity;
    return R.map((row) => {
      let g = -Infinity;
      for (const f of [0.08, 0.5, 0.92]) g = Math.max(g, groundAt(a, row.r0 + (row.r1 - row.r0) * f));
      const y = Math.max(row.y, g + CLEAR, prev + 0.05);
      prev = y;
      return y;
    });
  });
  const treadColor = (row: Row, aisle: boolean) => {
    if (row.kind === 'grass') return C.grass;
    if (row.kind === 'top') return C.grassDry;
    if (row.kind === 'walk') return C.aisle;
    return aisle ? C.aisle : C.tread;
  };
  for (let i = 0; i + 1 < A.length; i++) {
    const a0 = A[i], a1 = A[i + 1];
    const aisle = isAisle(a0, a1);
    const am = (a0 + a1) / 2;
    const [cv, su] = dirA(am);
    const inward = dirUV(-su, -cv);
    for (let k = 0; k < R.length; k++) {
      const row = R[k];
      const y0 = Y[i][k], y1 = Y[i + 1][k];
      const tc = treadColor(row, aisle && (row.kind === 'main' || row.kind === 'lower'));
      const bc = row.kind === 'main' && !aisle ? C.benchBack : tc;
      m.quadC(at(a0, row.r0, y0), at(a1, row.r0, y1), at(a1, row.r1, y1), at(a0, row.r1, y0), [0, 1, 0], tc, tc, bc, bc);
      // Riser in front of this tread, down to the previous tread (or the orchestra floor).
      const p0 = k > 0 ? Y[i][k - 1] : yo - 0.1, p1 = k > 0 ? Y[i + 1][k - 1] : yo - 0.1;
      const rc = row.kind === 'grass' || row.kind === 'top' || (row.kind === 'walk') ? C.curb : C.riser;
      m.quad(at(a0, row.r0, p0), at(a1, row.r0, p1), at(a1, row.r0, y1), at(a0, row.r0, y0), inward, rc);
    }
    // Outer edge down to the ground, if the ground falls away behind the top.
    const last = R[R.length - 1];
    const g0 = groundAt(a0, last.r1 + 0.5) - 0.3, g1 = groundAt(a1, last.r1 + 0.5) - 0.3;
    m.quad(at(a0, last.r1, g0), at(a1, last.r1, g1), at(a1, last.r1, Y[i + 1][R.length - 1]), at(a0, last.r1, Y[i][R.length - 1]), dirUV(su, cv), C.riser);
  }
  // End walls along the first and last ray.
  for (const [ai, sgn] of [[0, -1], [A.length - 1, 1]] as [number, number][]) {
    const a = A[ai];
    const [cv, su] = dirA(a);
    const side = dirUV(cv * sgn, -su * sgn);
    for (let k = 0; k < R.length; k++) {
      const row = R[k];
      const ga = groundAt(a, row.r0) - 0.3, gb = groundAt(a, row.r1) - 0.3;
      const y = Y[ai][k];
      if (y - Math.min(ga, gb) < 0.35) continue;
      m.quad(at(a, row.r0, Math.min(ga, y)), at(a, row.r1, Math.min(gb, y)), at(a, row.r1, y), at(a, row.r0, y), side, C.wallShade);
    }
  }
  // Stone chairs: the first main row holds carved chairs (Wikipedia: 28 in the lowest tiers); simple white blocks.
  {
    const r = MAIN.r0 + 0.45;
    const n = 28;
    for (let j = 0; j < n; j++) {
      const a = -1.2 + (2.4 * (j + 0.5)) / n;
      if (aisleAt.some((x) => Math.abs(x - a) < 0.03)) continue;
      const ai = A.findIndex((x) => x >= a);
      const y = Y[Math.max(0, ai)][LOWER.n + 1];
      const p = at(a, r, 0);
      const [cv, su] = dirA(a);
      const yaw = Math.atan2(su * U[1] + cv * V[1], su * U[0] + cv * V[0]);
      m.box(p[0], p[2], y, y + 0.42, 0.26, 0.3, yaw, C.chair);
      const q = at(a, r + 0.24, 0);
      m.box(q[0], q[2], y + 0.42, y + 0.85, 0.05, 0.3, yaw, C.chair);
    }
  }
  // Walkable bowl through the middle of each tread.
  const wr: V3[][] = R.map((row, k) => A.map((a, i) => at(a, (row.r0 + row.r1) / 2, Y[i][k])));
  wr.unshift(A.map((a, i) => at(a, ORCH_R + 0.05, Math.max(yo, Y[i][0] - 0.3))));
  walk.grid(wr, false);
  // The 1.4 m wall in front of the 19 rows (gaps at the aisles).
  for (let i = 0; i + 1 < A.length; i++) {
    if (isAisle(A[i], A[i + 1])) continue;
    const r0 = LOWER.r1, r1 = MAIN.r0 - 0.1;
    const [c0, s0] = dirA(A[i]), [c1, s1] = dirA(A[i + 1]);
    ctx.addCollider({
      kind: 'prism', polygon: [W2(s0 * r0, c0 * r0), W2(s1 * r0, c1 * r0), W2(s1 * r1, c1 * r1), W2(s0 * r1, c0 * r1)],
      yMin: yo - 1, yMax: Math.min(Y[i][LOWER.n + 1], Y[i + 1][LOWER.n + 1]), walkableTop: true,
    });
  }

  // Orchestra floor (paved today; grass in early photos): the circle plus the strip up to the stage front.
  {
    const ring: P2[] = [W2(-ORCH_R, -9.1), W2(ORCH_R, -9.1)];
    for (let k = 0; k <= 24; k++) {
      const a = Math.PI / 2 - (Math.PI * k) / 24; // +u side round to -u side, through the axis
      ring.push(W2(Math.sin(a) * ORCH_R, Math.cos(a) * ORCH_R));
    }
    m.flat(ring, (x, z) => Math.max(yo + 0.08, h(x, z) + 0.08), C.orchestra);
  }

  // ---------- stage building ----------
  buildStage(ctx, m, hUV);

  const group = new T.Group();
  group.name = 'greek-theatre';
  const mesh = new T.Mesh(m.geometry(), vcMaterial(0.9));
  mesh.name = 'greek theatre';
  group.add(mesh);
  const wm = walk.mesh();
  group.add(wm);
  ctx.addWalkable(wm);
  return group;
}

/** Stage, the high back wall with engaged Doric columns, the two side wings and the square end piers. */
function buildStage(ctx: LandmarkCtx, m: Mesher, hUV: (u: number, v: number) => number): void {
  const yo = hUV(0, 0);
  const ys = Math.max(122.82, hUV(0, -13) + CLEAR); // stage floor
  const TOPY = ys + 12.7; // entablature top (lidar 135.5 m)
  const PIERY = TOPY + 0.6;
  const VF = -17.6, VB = -22.5; // back wall front / back faces
  const UI = 19.75, UO = 23.75; // wing inner / outer faces
  const VSTAGE = -9.1; // stage front
  const VPIER0 = -10.4, VPIER1 = -7.8;
  const DADO = ys + 2.0, CAP = ys + 9.45, ARCH0 = ys + 9.75;
  const box = (u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, color: number, top = color) => {
    const c = W((u0 + u1) / 2, 0, (v0 + v1) / 2);
    m.box(c[0], c[2], y0, y1, Math.abs(u1 - u0) / 2, Math.abs(v1 - v0) / 2, YAW, color, true, top);
  };
  const back = (u: number) => hUV(u, VB - 1) - 0.3;
  const gMin = Math.min(back(-UO), back(0), back(UO), yo) - 0.3;

  // Stage platform and its front wall.
  box(-UI, UI, VF, VSTAGE, yo - 0.3, ys, C.wallShade, C.stage);
  ctx.addCollider({ kind: 'prism', polygon: [W2(-UI, VF), W2(UI, VF), W2(UI, VSTAGE), W2(-UI, VSTAGE)], yMin: yo - 1, yMax: ys, walkableTop: true });
  // Back wall (solid), wings, end piers with a low attic.
  box(-UO, UO, VB, VF, gMin, TOPY, C.wall, C.wallShade);
  for (const s of [-1, 1]) {
    box(s * UI, s * UO, VF, VPIER0, gMin, TOPY, C.wall, C.wallShade);
    box(s * (UI - 0.4), s * (UO + 0.3), VPIER0, VPIER1, gMin, PIERY, C.wall, C.wallShade);
    box(s * (UI - 0.6), s * (UO + 0.5), VPIER0 - 0.2, VPIER1 + 0.2, TOPY - 2.2, TOPY - 1.5, C.trim); // pier cap band
  }
  const prism = (u0: number, u1: number, v0: number, v1: number, y1: number) =>
    ctx.addCollider({ kind: 'prism', polygon: [W2(u0, v0), W2(u1, v0), W2(u1, v1), W2(u0, v1)], yMin: gMin - 1, yMax: y1, walkableTop: true });
  prism(-UO, UO, VB, VF, TOPY);
  for (const s of [-1, 1]) {
    prism(Math.min(s * UI, s * UO), Math.max(s * UI, s * UO), VF, VPIER0, TOPY);
    prism(Math.min(s * (UI - 0.4), s * (UO + 0.3)), Math.max(s * (UI - 0.4), s * (UO + 0.3)), VPIER0, VPIER1, PIERY);
  }

  // Dado (tall plinth) along the three stage walls.
  box(-UI, UI, VF, VF + 0.35, ys, DADO, C.wallShade, C.trim);
  for (const s of [-1, 1]) box(s * UI, s * (UI - 0.35), VF + 0.35, VPIER0, ys, DADO, C.wallShade, C.trim);

  // Engaged Doric columns: back wall 6 per side of the central door plus a corner column, two on each wing.
  const column = (u: number, v: number) => {
    const p = W(u, 0, v);
    m.cylinder(p[0], p[2], DADO, CAP, 0.56, 12, C.column, false, 0.48);
    m.cylinder(p[0], p[2], CAP, CAP + 0.28, 0.5, 12, C.trim, false, 0.68); // echinus
    m.box(p[0], p[2], CAP + 0.28, ARCH0, 0.72, 0.72, YAW, C.trim); // abacus
  };
  const us = [2.6, 5.64, 8.68, 11.72, 14.76, 17.8, 19.15];
  for (const s of [-1, 1]) for (const u of us) column(s * u, VF + 0.05);
  for (const s of [-1, 1]) for (const v of [-15.0, -12.6]) column(s * (UI - 0.05), v);

  // Entablature: architrave, frieze with roundels, projecting cornice — on the back wall and both wings.
  const ent = (u0: number, u1: number, v0: number, v1: number, outU: number, outV: number) => {
    // (outU, outV) is the direction the face looks (toward the stage).
    const grow = (d: number) => [u0 + Math.min(0, outU * d), u1 + Math.max(0, outU * d), v0 + Math.min(0, outV * d), v1 + Math.max(0, outV * d)] as const;
    const [a0, a1, b0, b1] = grow(0.6);
    box(a0, a1, b0, b1, ARCH0, ARCH0 + 1.1, C.trim);
    const [c0, c1, d0, d1] = grow(0.35);
    box(c0, c1, d0, d1, ARCH0 + 1.1, ARCH0 + 2.15, C.wall);
    const [e0, e1, f0, f1] = grow(1.1);
    box(e0, e1, f0, f1, ARCH0 + 2.15, TOPY, C.trim);
  };
  ent(-UI, UI, VF - 0.01, VF, 0, 1);
  for (const s of [-1, 1]) ent(Math.min(s * UI, s * (UI + 0.01)), Math.max(s * UI, s * (UI + 0.01)), VF, VPIER0, -s, 0);
  // Roundels in the frieze, one over each column bay.
  for (const s of [-1, 1]) {
    for (let k = 0; k < us.length - 1; k++) {
      const u = s * (us[k] + us[k + 1]) / 2;
      const p = W(u, 0, VF + 0.4);
      m.cylinder(p[0], p[2], ARCH0 + 1.25, ARCH0 + 2.0, 0.36, 8, C.wallShade, true);
    }
  }

  // Central doorway in an aedicule, side doors.
  box(-1.3, 1.3, VF - 0.3, VF + 0.06, ys, ys + 5.4, C.dark);
  box(-2.1, -1.3, VF, VF + 0.5, ys, ys + 6.2, C.trim);
  box(1.3, 2.1, VF, VF + 0.5, ys, ys + 6.2, C.trim);
  box(-2.5, 2.5, VF, VF + 0.85, ys + 6.2, ys + 6.9, C.trim);
  box(-2.8, 2.8, VF, VF + 1.0, ys + 6.9, ys + 7.25, C.trim);
  for (const s of [-1, 1]) {
    const u = s * 10.2;
    box(u - 0.75, u + 0.75, VF + 0.3, VF + 0.42, ys, DADO + 1.3, C.dark);
    box(u - 1.0, u + 1.0, VF + 0.3, VF + 0.55, DADO + 1.3, DADO + 1.6, C.trim);
  }
  // Steps from the orchestra up to the stage at the centre.
  const nSteps = Math.max(2, Math.round((ys - yo) / 0.32));
  for (let k = 0; k < nSteps; k++) {
    const y1 = yo + ((ys - yo) * (k + 1)) / nSteps;
    const v1 = VSTAGE + 0.35 * (nSteps - k);
    box(-3.5, 3.5, VSTAGE, v1, yo - 0.2, y1, C.stage);
    ctx.addCollider({ kind: 'prism', polygon: [W2(-3.5, VSTAGE), W2(3.5, VSTAGE), W2(3.5, v1), W2(-3.5, v1)], yMin: yo - 1, yMax: y1, walkableTop: true });
  }
}

const greek: Landmark = {
  id: 'greek-theatre',
  name: 'Hearst Greek Theatre',
  replaces: [],
  // False lidar trees detected on top of the stage wall.
  clearTrees: [{ x: 284, z: -190, r: 3 }, { x: 279, z: -184, r: 3 }, { x: 283, z: -177, r: 3 }, { x: 293, z: -163, r: 3 }, { x: 299, z: -157, r: 3 }, { x: 312, z: -156, r: 3 }, { x: 305, z: -152, r: 3 }],
  views: [
    { name: 'Greek Theatre stage from the seats', pos: [335.3, 133.4, -202.0], target: [294.3, 127.5, -170.1] },
    { name: 'Greek Theatre from above the grass', pos: [372, 165, -232], target: [300, 124, -176] },
  ],
  build: buildGreek,
};

export default greek;
