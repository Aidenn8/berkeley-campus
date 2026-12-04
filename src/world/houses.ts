/**
 * Residential houses: a procedural house kit for the small unnamed buildings of Southside, Northside and the
 * hills (Berkeley brown shingles, painted Craftsman bungalows, Victorians, Colonial Revival boxes, plastered
 * Mediterranean and half-timbered houses). The blocks of flats between them are flats.ts.
 *
 * Which house gets which style: by the year it was built where that is known (north of campus: most of it burned in
 * 1923 and was rebuilt in plaster and tile), else by its roof (form, covering and colour in the aerial photo), the
 * wall where the photo shows it, and the part of town. The types and their years are those of the Berkeley
 * Architectural Heritage Association's handbook (berkeleyheritage.com, 2026).
 *
 * - classify: which buildings are houses (small, low, unnamed, stucco / wood / generic, off campus and off the
 *   commercial streets), outbuildings, or apartment blocks;
 * - plan: a style per house (cladding, paint, trim, roof colour), a roof fitted to the footprint (the largest
 *   rectangle in it, plus a cross wing), pitched to the lidar ridge height where the data has one, and a porch
 *   on the wall that faces the street (door, deck height, steps) placed exactly where building detail will
 *   put the door;
 * - roof geometry: gabled or hipped roofs with deep eaves (soffits, fascias) and gable walls, as one extra
 *   shell chunk drawn with the facade material in the existing building draws (no extra draw calls);
 * - pieces: porches (deck, steps, piers and posts, rails or balusters, porch roof and ceiling lamp), bay
 *   windows, chimneys, rafter tails and gable outriggers, picket fences, apartment balconies, emitted into
 *   building detail's instanced boxes near the camera (lazily, by distance band).
 *
 * The plan mutates the planned buildings (mat, roof, top, wall and roof colour) so the shells, the facade
 * shader, building detail and the colliders all agree. Call planHouses() before createBuildings().
 */
import * as THREE from 'three';
import { MAT, PART, ROOF, ROOF_KIND, type Building, type HouseStyleId, type MeshChunk, type PathLine, type World } from '../data/types';
import type { Collider } from '../engine/types';
import { hash1, linearRGB } from './glsl';
import { buildingSeed } from './shellFilter';
import { WALK_RES } from './streetsPlan';
import { flatsPieces, streetSides, type FlatsPlan, type PieceApi } from './flats';
import {
  BAND, SURF, extractWalls, facadeParams, placeDoor, runPoint, runWindows, RISER, SegmentGrid,
  type BuildingStyle, type DoorSpec, type FacadeParams, type RGB, type ShellWalls, type WallRun, type WindowCell,
} from './buildingDetail';

export type HouseKind = 'house' | 'shed' | 'apartment';
export type HouseStyle = HouseStyleId | 'apartment';

/** A roof volume over a rectangle of the footprint. */
export interface RoofRect {
  /** Centre, unit ridge direction (a) and across direction (b = (-a.z, a.x)). */
  cx: number; cz: number; ax: number; az: number;
  /** Half length along the ridge, half width across it (m, wall to wall). */
  hl: number; hw: number;
  hip: boolean;
  /** Rise of the ridge above the eave (m). */
  rise: number;
  /** Ridge ends that run into the main roof (-a end, +a end): extended by this much, no gable wall there. */
  extA: number; extB: number;
}

export interface PorchPlan {
  /** Door point on the wall (world xz) and the run it is on (for building detail to find the run again). */
  x: number; z: number;
  /** Outward normal and along-wall direction of the run, its yaw. */
  nx: number; nz: number; dx: number; dz: number; yaw: number;
  /** Porch centre along the run relative to the door, width along the wall, depth out of it (m). */
  off: number; w: number; d: number;
  /** Deck top above the wall base (m), ground in front of the steps above the wall base, step count. */
  deck: number; ground: number; steps: number; stepW: number;
  /** Porch roof underside above the wall base (0 = no roof: a stoop). */
  roofV: number;
  /** Picket fence this far out from the wall (0 = none). */
  fence: number;
}

export interface HousePlan {
  bid: number;
  kind: HouseKind;
  style: HouseStyle;
  /** sRGB hex colours. */
  wall: number; trim: number; roof: number;
  /** Clay tile roof (else composition shingle). */
  tiled?: boolean;
  mat: number;
  roofs: RoofRect[];
  slope: number;
  overhang: number;
  porch: PorchPlan | null;
  bay: boolean;
  chimney: boolean;
  balconies: boolean;
  /** Rafter tails under the eaves and outriggers under gable rakes (Craftsman). */
  tails: boolean;
  /** A dormer on the main roof: width, and whether it has a hipped roof of its own. */
  dormer?: { w: number; hip: boolean };
  /** Blocks of flats: their type and street sides. */
  flats?: FlatsPlan;
}

// ------------------------------------------------------------------------------------------------
// Geometry helpers.

export function ringArea(ring: readonly (readonly [number, number])[]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return Math.abs(a) / 2;
}

function pointInRing(x: number, z: number, ring: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Orientation (unit axis) of the minimum-area bounding rectangle of a ring, taken from its edges. */
export function obbAxis(ring: readonly (readonly [number, number])[]): [number, number] {
  let best = Infinity, bx = 1, bz = 0, bestLen = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const dx = ring[i][0] - ring[j][0], dz = ring[i][1] - ring[j][1];
    const l = Math.hypot(dx, dz);
    if (l < 0.3) continue;
    const ax = dx / l, az = dz / l;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of ring) {
      const u = x * ax + z * az, v = -x * az + z * ax;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    // Prefer the longer edge when two orientations are about as tight.
    if (area < best * 0.985 || (area < best * 1.015 && l > bestLen)) { best = Math.min(best, area); bx = ax; bz = az; bestLen = l; }
  }
  return [bx, bz];
}

/** Largest all-true rectangle in a row-major grid (nu columns x nv rows): [i0, i1, j0, j1] inclusive, or null. */
export function maxRect(grid: Uint8Array, nu: number, nv: number): [number, number, number, number] | null {
  const h = new Int32Array(nu);
  let best = 0, out: [number, number, number, number] | null = null;
  const stack: number[] = [];
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) h[i] = grid[j * nu + i] ? h[i] + 1 : 0;
    stack.length = 0;
    for (let i = 0; i <= nu; i++) {
      const hi = i < nu ? h[i] : 0;
      while (stack.length && h[stack[stack.length - 1]] >= hi) {
        const top = stack.pop()!;
        const height = h[top];
        const left = stack.length ? stack[stack.length - 1] + 1 : 0;
        const area = height * (i - left);
        if (height > 0 && area > best) { best = area; out = [left, i - 1, j - height + 1, j]; }
      }
      stack.push(i);
    }
  }
  return out;
}

interface LocalRect { u0: number; u1: number; v0: number; v1: number }

/**
 * Up to two roof rectangles for a footprint, in the frame of its bounding rectangle: the largest rectangle
 * inside it (sides snapped onto the walls), and a cross wing from what is left when that is big enough.
 */
export function footprintRects(ring: readonly (readonly [number, number])[], cell = 0.5): { ax: number; az: number; rects: LocalRect[] } {
  const [ax, az] = obbAxis(ring);
  const loc = ring.map(([x, z]) => [x * ax + z * az, -x * az + z * ax] as [number, number]);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [u, v] of loc) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const c = Math.max(cell, (u1 - u0) / 160, (v1 - v0) / 160);
  const nu = Math.max(1, Math.ceil((u1 - u0) / c)), nv = Math.max(1, Math.ceil((v1 - v0) / c));
  const grid = new Uint8Array(nu * nv);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    grid[j * nu + i] = pointInRing(u0 + (i + 0.5) * c, v0 + (j + 0.5) * c, loc) ? 1 : 0;
  }
  // Snap a rectangle side onto the nearest wall parallel to it (within 0.45 m, overlapping the side).
  const snap = (val: number, axis: 0 | 1, lo: number, hi: number) => {
    let best = val, bd = 0.45;
    for (let i = 0, j = loc.length - 1; i < loc.length; j = i++) {
      const a = loc[j], b = loc[i];
      if (Math.abs(a[axis] - b[axis]) > 0.08) continue;
      const o = axis === 0 ? 1 : 0;
      const s0 = Math.min(a[o], b[o]), s1 = Math.max(a[o], b[o]);
      if (Math.min(s1, hi) - Math.max(s0, lo) < (hi - lo) * 0.3) continue;
      const w = (a[axis] + b[axis]) / 2, d = Math.abs(w - val);
      if (d < bd) { bd = d; best = w; }
    }
    return best;
  };
  const toRect = (r: [number, number, number, number]): LocalRect => {
    const ru0 = u0 + r[0] * c, ru1 = u0 + (r[1] + 1) * c, rv0 = v0 + r[2] * c, rv1 = v0 + (r[3] + 1) * c;
    return { u0: snap(ru0, 0, rv0, rv1), u1: snap(ru1, 0, rv0, rv1), v0: snap(rv0, 1, ru0, ru1), v1: snap(rv1, 1, ru0, ru1) };
  };
  const rects: LocalRect[] = [];
  const r1 = maxRect(grid, nu, nv);
  if (!r1) return { ax, az, rects };
  rects.push(toRect(r1));
  for (let j = r1[2]; j <= r1[3]; j++) for (let i = r1[0]; i <= r1[1]; i++) grid[j * nu + i] = 0;
  const r2 = maxRect(grid, nu, nv);
  if (r2) {
    const R = toRect(r2);
    const area = ringArea(ring);
    const w = R.u1 - R.u0, h = R.v1 - R.v0;
    if (w * h >= Math.max(14, area * 0.14) && Math.min(w, h) >= 2.8) rects.push(R);
  }
  return { ax, az, rects };
}

/** Roof rectangles in world terms: the main one with its ridge along its long side, a cross wing ridge into it. */
export function roofRects(ring: readonly (readonly [number, number])[], slope: number, hip: boolean, maxRise = 4.6): RoofRect[] {
  const { ax, az, rects } = footprintRects(ring);
  if (!rects.length) return [];
  const area = ringArea(ring);
  const m = rects[0];
  if ((m.u1 - m.u0) * (m.v1 - m.v0) < area * 0.4) return [];
  const world = (u: number, v: number): [number, number] => [u * ax - v * az, u * az + v * ax];
  const out: RoofRect[] = [];
  const mk = (r: LocalRect, alongU: boolean, hipR: boolean, extA: number, extB: number, sl: number): RoofRect => {
    const [cx, cz] = world((r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2);
    const hl = alongU ? (r.u1 - r.u0) / 2 : (r.v1 - r.v0) / 2;
    const hw = alongU ? (r.v1 - r.v0) / 2 : (r.u1 - r.u0) / 2;
    const [rax, raz] = alongU ? [ax, az] : [-az, ax];
    return { cx, cz, ax: rax, az: raz, hl, hw, hip: hipR, rise: Math.min(maxRise, sl * hw), extA, extB };
  };
  const mAlongU = m.u1 - m.u0 >= m.v1 - m.v0;
  const main = mk(m, mAlongU, hip, 0, 0, slope);
  out.push(main);
  const s = rects[1];
  if (s) {
    const near = (a: number, b: number) => Math.abs(a - b) < 0.75;
    // Which side of the main rectangle the wing touches: its ridge then points into the main roof.
    const overlapV = Math.min(s.v1, m.v1) - Math.max(s.v0, m.v0) > 1, overlapU = Math.min(s.u1, m.u1) - Math.max(s.u0, m.u0) > 1;
    let alongU: boolean | null = null, extA = 0, extB = 0;
    if (overlapV && near(s.u0, m.u1)) { alongU = true; extA = 1; }
    else if (overlapV && near(s.u1, m.u0)) { alongU = true; extB = 1; }
    else if (overlapU && near(s.v0, m.v1)) { alongU = false; extA = 1; }
    else if (overlapU && near(s.v1, m.v0)) { alongU = false; extB = 1; }
    if (alongU === null) alongU = s.u1 - s.u0 >= s.v1 - s.v0;
    const wHalf = alongU ? (s.v1 - s.v0) / 2 : (s.u1 - s.u0) / 2;
    const mainDepth = alongU ? m.u1 - m.u0 : m.v1 - m.v0;
    // A wing wider than the main roof is deep would poke through it: those get no roof of their own.
    if (Math.min(maxRise, wHalf * slope) <= main.rise + 1e-6 || (!extA && !extB)) {
      // Run in to the main ridge at most (a T of equal ridges when the wing is as wide as the main roof is deep).
      const ext = Math.min(mainDepth * 0.5, wHalf);
      out.push(mk(s, alongU, false, extA ? ext : 0, extB ? ext : 0, slope));
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------
// Classification.

/** Hearst Avenue and Bancroft Way (world z by x, piecewise): the campus and downtown lie between them. */
const HEARST: [number, number][] = [[-1200, -200], [-993, -190], [-750, -212], [-600, -235], [-220, -310], [88, -385], [222, -420], [600, -450]];
const BANCROFT: [number, number][] = [[-1200, 505], [-880, 500], [-660, 468], [-352, 430], [-108, 392], [94, 362], [490, 288], [700, 260]];
function lineZ(line: readonly [number, number][], x: number): number {
  if (x <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) {
    if (x <= line[i][0]) {
      const [x0, z0] = line[i - 1], [x1, z1] = line[i];
      return z0 + ((z1 - z0) * (x - x0)) / (x1 - x0);
    }
  }
  return line[line.length - 1][1];
}

/** Campus, downtown and Strawberry Canyon (labs): no houses there. */
export function institutional(x: number, z: number): boolean {
  if (x < 500 && z > lineZ(HEARST, x) - 6 && z < lineZ(BANCROFT, x) + 6) return true;
  if (x >= 500 && x < 1500 && z > -480 && z < 260) return true;
  return false;
}

const COMMERCIAL = /^(Telegraph Avenue|Shattuck Avenue|University Avenue|Center Street|Bancroft Way|Durant Avenue|San Pablo Avenue)$/;

export interface ClassifyContext {
  /** Buildings with shop fronts. */
  shops?: ReadonlySet<number>;
  /** Near a commercial street. */
  commercial?(x: number, z: number): boolean;
}

export function classify(b: Building, ctx: ClassifyContext = {}): HouseKind | null {
  if (b.flats && !b.landmark && b.footprint.length >= 3) return 'apartment';
  if (b.house && !b.landmark && b.footprint.length >= 3) return 'house';
  if (b.landmark || b.name || b.look || b.footprint.length < 3) return null;
  if (b.mat !== MAT.stucco && b.mat !== MAT.wood && b.mat !== MAT.generic) return null;
  if (ctx.shops?.has(b.index)) return null;
  const [x, z] = b.center;
  if (institutional(x, z)) return null;
  const area = ringArea(b.footprint);
  const wh = b.eave - b.base;
  const pitched = b.roof === ROOF.hipped || b.roof === ROOF.gabled || b.roof === ROOF.pyramid;
  const commercial = ctx.commercial?.(x, z) ?? false;
  if (!b.holes.length && !commercial) {
    if (area >= 10 && area < 42 && wh < 5) return 'shed';
    if (area >= 42 && area <= (pitched ? 430 : 250) && b.levels <= (pitched ? 3 : 2) && wh <= (pitched ? 10.8 : 8.8)) return 'house';
  }
  if (!pitched && b.roof === ROOF.flat && b.mat !== MAT.wood && b.levels >= 2 && area >= 140) return 'apartment';
  return null;
}

// ------------------------------------------------------------------------------------------------
// Styles.

export const SHINGLE_WALLS = [0x6b4a2f, 0x7a5636, 0x5e4029, 0x86603d, 0x54402e, 0x74533a, 0x8a6b4a];
export const CRAFTSMAN_WALLS = [0x8f9c7c, 0x6f7d5c, 0x5c6b55, 0xd9cfae, 0xc9b98a, 0x7d8f99, 0x9a8468, 0xb7a77a, 0x6e7f8a, 0xa3a98c, 0xb89066];
export const VICTORIAN_WALLS = [0x93a6b4, 0xe6dcc0, 0xdfcd9c, 0xefece4, 0xa7b6a2, 0xc4aba2, 0x9aa3a8, 0x8296a2, 0xd7c49b, 0xb6c4c9];
export const REVIVAL_WALLS = [0xefe8d4, 0xe6d9b0, 0xd9d4c4, 0xb9c2c4, 0xd8cdb0, 0xf1eee4, 0xc8cbb8, 0xd3bf94, 0xa9b1a6];
export const TUDOR_WALLS = [0xeee6d4, 0xe6dac0, 0xf2ede0, 0xdccfb4];
export const STUCCO_WALLS = [0xe8dcc3, 0xefe2c8, 0xe3c9a8, 0xd9b99a, 0xf2ece0, 0xe7d3b3];
export const TRIMS: Record<HouseStyle, number[]> = {
  shingle: [0xf0ebdc, 0xe8dcc0, 0x3d4a38, 0x6e2f28, 0xf0ebdc, 0x2f2a24],
  craftsman: [0xf0ebdc, 0xf0ebdc, 0xe8dcc0, 0x4a3a2a, 0x3d4a38, 0x7b3a2c],
  victorian: [0xf4f1ea, 0xf4f1ea, 0xece3cc, 0x5a3b3b, 0x34465a],
  revival: [0xf4f1ea, 0xf4f1ea, 0xf0ebdc],
  stucco: [0xf2ece0, 0x6b4a33, 0x4a5a48],
  tudor: [0x4a3626, 0x3b2c20, 0x55402c],
  apartment: [0xf2ece0],
};
export const COMP_ROOFS = [0x4a4744, 0x55504b, 0x625a52, 0x3e3c3b, 0x6f675f, 0x5a4a40, 0x4d5350];
export const TILE_ROOFS = [0xa8533a, 0xb0603f, 0x9a4b36];

const pick = <T,>(a: readonly T[], r: number): T => a[Math.min(a.length - 1, Math.floor(r * a.length))];

const luma = (c: number) => 0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255);
const warmth = (c: number) => ((c >> 16) & 255) - (c & 255);
const mix = (a: number, b: number, t: number) => {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return ch(16) | ch(8) | ch(0);
};

/**
 * What kind of house the aerial photo suggests: a tile roof goes with plastered Mediterranean walls, a brown roof with
 * brown shingles, a pale one with painted boards; a wall seen from the side settles it. `q` in 0..1 picks among what fits.
 */
export function styleFromPhoto(b: Pick<Building, 'roofKind' | 'roofColor' | 'wallSeen' | 'wallColor' | 'mat'>, north: boolean, q: number): HouseStyle | null {
  const tile = b.roofKind === ROOF_KIND.tile;
  if (b.wallSeen) {
    const L = luma(b.wallColor);
    if (L < 125 && warmth(b.wallColor) > 14) return q < 0.8 ? 'shingle' : 'craftsman';
    if (tile) return 'stucco';
    return L > 170 ? (q < 0.5 ? 'victorian' : q < 0.8 ? 'craftsman' : 'stucco') : q < 0.75 ? 'craftsman' : 'victorian';
  }
  if (b.roofKind === undefined) return null;
  if (tile) return q < 0.86 ? 'stucco' : 'craftsman';
  if (b.mat === MAT.wood) return q < 0.8 ? 'shingle' : 'craftsman';
  const L = luma(b.roofColor), shingle = north ? 0.16 : 0;
  if (warmth(b.roofColor) > 20 && L < 130) return q < 0.5 + shingle ? 'shingle' : q < 0.86 ? 'craftsman' : 'victorian';
  if (L < 120) return q < 0.3 + shingle ? 'shingle' : q < 0.64 + shingle / 2 ? 'craftsman' : q < 0.95 ? 'victorian' : 'stucco';
  return q < 0.12 + shingle ? 'shingle' : q < 0.42 ? 'craftsman' : q < 0.82 ? 'victorian' : 'stucco';
}

/** House styles by year built, in the shares of the types' heydays. */
export function styleFromYear(year: number, tile: boolean, q: number): HouseStyle {
  if (tile && year >= 1905) return 'stucco';
  if (year < 1893) return q < 0.8 ? 'victorian' : 'shingle';
  if (year < 1905) return q < 0.3 ? 'victorian' : q < 0.62 ? 'revival' : q < 0.95 ? 'shingle' : 'craftsman';
  if (year < 1915) return q < 0.38 ? 'shingle' : q < 0.7 ? 'craftsman' : q < 0.95 ? 'revival' : 'tudor';
  if (year < 1924) return q < 0.48 ? 'craftsman' : q < 0.64 ? 'shingle' : q < 0.76 ? 'revival' : q < 0.95 ? 'stucco' : 'tudor';
  if (year < 1941) return q < 0.6 ? 'stucco' : q < 0.8 ? 'tudor' : q < 0.92 ? 'revival' : 'craftsman';
  return q < 0.75 ? 'stucco' : 'craftsman';
}

/** Painted houses under a hipped roof are mostly Colonial Revival boxes, plastered ones under a steep gable mostly half-timbered. */
function byRoofForm(style: HouseStyle, b: Building, tile: boolean, q: number): HouseStyle {
  const hip = b.roof === ROOF.hipped || b.roof === ROOF.pyramid;
  if (hip && (style === 'victorian' ? q < 0.65 : style === 'craftsman' && q < 0.4)) return 'revival';
  if (b.roof === ROOF.gabled && style === 'victorian' && q < 0.15) return 'revival';
  if (b.roof === ROOF.gabled && style === 'stucco' && !tile && q < 0.5) return 'tudor';
  return style;
}

/** Style choices for one house (deterministic per building). */
export function houseStyle(b: Building, kind: HouseKind): Omit<HousePlan, 'bid' | 'kind' | 'roofs' | 'porch'> {
  const s = Math.floor(buildingSeed(b) * 1e7);
  const r = (k: number) => hash1(s * 31 + k * 977);
  if (kind === 'apartment') {
    return { style: 'apartment', wall: b.wallColor, trim: 0xf2ece0, roof: b.roofColor, tiled: false, mat: b.mat, slope: 0, overhang: 0, bay: false, chimney: false, balconies: r(1) < 0.5, tails: false };
  }
  const north = b.center[1] < lineZ(HEARST, b.center[0]);
  const tileHint = ((b.roofColor >> 16) & 255) > ((b.roofColor >> 8) & 255) * 1.35;
  let style: HouseStyle;
  const q = r(2);
  const seen = styleFromPhoto(b, north, q);
  if (seen) style = seen;
  else if (b.mat === MAT.wood) style = q < 0.8 ? 'shingle' : 'craftsman';
  else if (tileHint && q < 0.6) style = 'stucco';
  else if (north) style = q < 0.45 ? 'shingle' : q < 0.75 ? 'craftsman' : q < 0.92 ? 'victorian' : 'stucco';
  else style = q < 0.3 ? 'shingle' : q < 0.62 ? 'craftsman' : q < 0.9 ? 'victorian' : 'stucco';
  const tile = b.roofKind === ROOF_KIND.tile;
  if (b.year && !(b.wallSeen && style === 'shingle')) {
    style = styleFromYear(b.year, tile, r(12));
    if (style === 'shingle' && b.wallSeen) style = 'craftsman'; // (painted, the photo says)
  } else style = byRoofForm(style, b, tile, r(13));
  if (b.house) style = b.house;
  if (kind === 'shed') style = q < 0.5 ? 'shingle' : 'craftsman';
  const WALLS: Record<HouseStyle, number[]> = {
    shingle: SHINGLE_WALLS, craftsman: CRAFTSMAN_WALLS, victorian: VICTORIAN_WALLS, revival: REVIVAL_WALLS, stucco: STUCCO_WALLS, tudor: TUDOR_WALLS, apartment: STUCCO_WALLS,
  };
  const wall = b.wallSeen ? b.wallColor : pick(WALLS[style], r(3));
  const trim = pick(TRIMS[style], r(4));
  const tiled = b.roofKind === undefined ? style === 'stucco' : b.roofKind === ROOF_KIND.tile;
  const comp = pick(COMP_ROOFS, r(5));
  // The roof in the photo; a pale flat one becomes the greyer shingles of the pitched roof drawn here.
  const roof = tiled ? (b.roofKind === undefined ? pick(TILE_ROOFS, r(5)) : b.roofColor)
    : b.roofKind === undefined ? comp : mix(b.roofColor, comp, luma(b.roofColor) < 130 ? 0.1 : b.roof === ROOF.flat ? 0.7 : 0.45);
  const baseSlope = { shingle: 0.95, craftsman: 0.62, victorian: 1.05, revival: 0.7, stucco: 0.42, tudor: 1.2, apartment: 0 }[style];
  const plaster = style === 'stucco' || style === 'tudor';
  const dormers: Partial<Record<HouseStyle, number>> = { shingle: 0.5, craftsman: 0.45, victorian: 0.2, revival: 0.7, tudor: 0.45 };
  return {
    style, wall, trim, roof, tiled,
    mat: plaster ? MAT.stucco : MAT.wood,
    slope: baseSlope * (0.88 + 0.24 * r(6)),
    overhang: style === 'victorian' ? 0.42 : plaster ? 0.32 : style === 'revival' ? 0.5 : 0.68,
    bay: kind === 'house' && (style === 'victorian' ? r(7) < 0.75 : plaster ? false : r(7) < 0.3),
    chimney: kind === 'house' && r(8) < 0.6,
    balconies: false,
    tails: style === 'shingle' || style === 'craftsman',
    ...(kind === 'house' && r(14) < (dormers[style] ?? 0) ? { dormer: { w: style === 'craftsman' ? 3.1 : 2 + 0.6 * r(15), hip: style === 'revival' } } : {}),
  };
}

const SLOPE_RANGE: Record<HouseStyle, [number, number]> = {
  shingle: [0.6, 1.25], craftsman: [0.45, 0.95], victorian: [0.75, 1.35], revival: [0.5, 0.95], stucco: [0.32, 0.62], tudor: [0.85, 1.4], apartment: [0, 0],
};

// ------------------------------------------------------------------------------------------------
// Plan.

export interface HousePlans {
  plans: Map<number, HousePlan>;
  /** 1 for buildings whose baked roof and parapet are replaced by the house roof. */
  roofless: Uint8Array;
  /** The house roofs, gable walls, soffits and fascias (one chunk per ~600 m cell), with per-vertex colour
   * (-1 = the building's colour). */
  chunks: HouseChunk[];
  /** Porch decks and steps. */
  colliders: Collider[];
  counts: { houses: number; sheds: number; apartments: number; porches: number };
}

export interface PlanOptions {
  shops?: ReadonlySet<number>;
  heightAt(x: number, z: number): number;
}

const planned = new WeakMap<World, HousePlans>();

/**
 * Classifies, styles and fits every residential building; mutates the planned buildings to match. Planned
 * once per world (a second call returns the first plan, as the buildings are already re-clad).
 */
export function planHouses(world: World, opts: PlanOptions): HousePlans {
  const done = planned.get(world);
  if (done) return done;
  const out = planHousesOnce(world, opts);
  planned.set(world, out);
  return out;
}

function planHousesOnce(world: World, opts: PlanOptions): HousePlans {
  const nb = world.buildings.length;
  const roofless = new Uint8Array(nb);
  const plans = new Map<number, HousePlan>();
  const counts = { houses: 0, sheds: 0, apartments: 0, porches: 0 };
  const commercialRoads = world.paths.filter((p) => p.name && COMMERCIAL.test(p.name));
  const comm = new SegmentGrid(commercialRoads, 60);
  const streets = new SegmentGrid(world.paths.filter((p) => p.name && (p.kind === 'road' || p.kind === 'major')), 60);
  const ctx: ClassifyContext = { shops: opts.shops, commercial: (x, z) => comm.nearest(x, z, 30) < 18 };

  for (const b of world.buildings) {
    const kind = classify(b, ctx);
    if (!kind) continue;
    const st = houseStyle(b, kind);
    const plan: HousePlan = { bid: b.index, kind, roofs: [], porch: null, ...st };
    if (kind !== 'apartment') {
      const pitched = b.roof !== ROOF.flat;
      const dataRise = b.top - b.eave;
      const wantHip = b.roof === ROOF.hipped || b.roof === ROOF.pyramid
        ? !(st.style === 'craftsman' || st.style === 'shingle' || st.style === 'tudor') || hash1(b.index * 7 + 3) < 0.45
        : !pitched && (st.style === 'stucco' || st.style === 'revival' ? hash1(b.index * 7 + 5) < 0.7 : st.style === 'victorian' && hash1(b.index * 7 + 5) < 0.5);
      // Fit the slope to the lidar ridge when the data has a pitched roof.
      let slope = st.slope;
      const probe = roofRects(b.footprint, 1, wantHip);
      if (!probe.length) continue;
      if (pitched && dataRise > 1) {
        const [lo, hi] = SLOPE_RANGE[st.style];
        slope = Math.min(hi, Math.max(lo, dataRise / Math.max(1, probe[0].hw)));
      }
      if (kind === 'shed') slope = Math.min(slope, 0.6);
      plan.slope = slope;
      b.mat = st.mat as Building['mat'];
      b.wallColor = st.wall;
      b.roofColor = st.roof;
      b.roofKind = st.tiled ? ROOF_KIND.tile : ROOF_KIND.shingle;
      if (kind === 'house') counts.houses++; else counts.sheds++;
      plans.set(b.index, plan);
      // A house of several masses (a lower wing, a sun room) keeps the roofs of the survey.
      if (b.zones) continue;
      plan.roofs = probe.map((r) => ({ ...r, rise: Math.min(4.6, slope * r.hw) }));
      roofless[b.index] = 1;
      b.roof = (wantHip ? ROOF.hipped : ROOF.gabled) as Building['roof'];
      b.top = b.eave + Math.max(...plan.roofs.map((r) => r.rise));
      continue;
    }
    counts.apartments++;
    if (b.flats) plan.flats = { type: b.flats, parts: b.flatsParts, sides: streetSides(b.footprint, streets) };
    plans.set(b.index, plan);
  }

  const colliders = planPorches(world, plans, opts.heightAt);
  counts.porches = colliders.length / 2;
  return { plans, roofless, chunks: roofChunks(world, plans), colliders, counts };
}

// ------------------------------------------------------------------------------------------------
// Porches (planned up front: colliders, and building detail places its door from the plan).

/** The deck a door stands on: its run, door and porch, or null when no porch fits. */
export function porchFor(b: Building, p: FacadeParams, runs: readonly WallRun[], roads: SegmentGrid, blocked: (x: number, z: number) => boolean,
  heightAt: (x: number, z: number) => number, plan: Pick<HousePlan, 'style' | 'bid'>): { run: WallRun; door: DoorSpec; porch: PorchPlan } | null {
  const rr = (k: number) => hash1(plan.bid * 131 + k * 7919);
  // The front: the run whose outside is nearest a road.
  let front: WallRun | null = null, fd = Infinity;
  for (const r of runs) {
    if (r.u1 - r.u0 < 3.2 || !r.level) continue;
    const [qx, qz] = runPoint(r, (r.u0 + r.u1) / 2, 4);
    if (blocked(qx, qz)) continue;
    const d = roads.nearest(qx, qz, 45) - 0.02 * (r.u1 - r.u0);
    if (d < fd) { fd = d; front = r; }
  }
  if (!front || !Number.isFinite(fd)) return null;
  const r = front, len = r.u1 - r.u0;
  const gAt = (u: number, out: number) => { const [x, z] = runPoint(r, u, out); return heightAt(x, z) - b.base; };
  // Room in front: walk out until the back of the sidewalk (streets.ts: WALK_RES from the kerb) or a building.
  let room = 0;
  for (let o = 0.5; o <= 9; o += 0.5) {
    const [x, z] = runPoint(r, (r.u0 + r.u1) / 2, o);
    if (blocked(x, z) || roads.nearest(x, z, 4) < WALK_RES + 0.3) break;
    room = o;
  }
  if (room < 2.2) return null;
  const style = plan.style, plaster = style === 'stucco' || style === 'tudor';
  const baseDeck = style === 'victorian' || style === 'revival' ? 0.75 + 0.3 * rr(1) : plaster ? 0.35 + 0.2 * rr(1) : 0.5 + 0.35 * rr(1);
  // Where the door goes: off to one side for most houses, centred on narrow fronts.
  const side = rr(2) < 0.5 ? -1 : 1;
  const uWant = len < 7 ? (r.u0 + r.u1) / 2 : (r.u0 + r.u1) / 2 + side * (len / 2 - 1.9);
  for (const deck0 of [baseDeck, baseDeck * 0.7, 0.3]) {
    const g = Math.max(0, gAt(uWant, 0.8));
    const deck = g + deck0;
    const door = placeDoor(r, uWant, p, false, () => deck - RISER);
    if (!door) continue;
    const full = style === 'craftsman' && rr(3) < 0.4 && len < 12;
    const stoop = plaster;
    let w = stoop ? 2.2 : full ? len - 0.4 : Math.min(len - 0.4, 3.4 + 1.6 * rr(4));
    let d = stoop ? 1.3 : Math.min(room - 1.2, 2.0 + 0.6 * rr(5));
    if (d < 1.1) continue;
    // Keep the door inside the porch and the porch on the wall.
    let off = full ? (r.u0 + r.u1) / 2 - door.u : side * Math.max(0, Math.min(w / 2 - door.w / 2 - 0.55, 0.6));
    let c = door.u + off;
    if (c - w / 2 < r.u0 + 0.15) c = r.u0 + 0.15 + w / 2;
    if (c + w / 2 > r.u1 - 0.15) c = r.u1 - 0.15 - w / 2;
    if (Math.abs(door.u - c) > w / 2 - door.w / 2 - 0.2) { w = Math.min(len - 0.3, 2 * Math.abs(door.u - c) + door.w + 0.6); c = Math.min(r.u1 - 0.15 - w / 2, Math.max(r.u0 + 0.15 + w / 2, c)); }
    off = c - door.u;
    const ground = Math.min(gAt(door.u, d + 0.8), deck - 0.1);
    const steps = Math.max(1, Math.round((deck - ground) / RISER));
    if (d + steps * 0.3 > room + 0.3) d = Math.max(1.1, room + 0.3 - steps * 0.3);
    // Porch roof below the upper floor's windows, above the door.
    const doorTop = door.sill + door.h + door.frame;
    const up = p.floors.find((f) => f.v0 > doorTop + 0.2);
    const roofCap = Math.min(up ? up.v0 - 0.35 : p.wh - 0.25, p.wh - 0.25);
    const roofV = stoop ? (doorTop + 0.25 < roofCap ? doorTop + 0.25 : 0) : roofCap >= doorTop + 0.15 ? Math.min(roofCap, doorTop + 0.55) : 0;
    const [x, z] = runPoint(r, door.u, 0);
    const fenceRoom = room - (d + steps * 0.3);
    return {
      run: r, door,
      porch: {
        x, z, nx: r.nx, nz: r.nz, dx: r.dx, dz: r.dz, yaw: r.yaw, off, w, d, deck, ground, steps,
        stepW: Math.min(w, 1.5 + 0.4 * rr(6)), roofV,
        fence: fenceRoom > 1.6 && rr(7) < 0.45 ? room - 0.1 : 0,
      },
    };
  }
  return null;
}

function planPorches(world: World, plans: Map<number, HousePlan>, heightAt: (x: number, z: number) => number): Collider[] {
  const colliders: Collider[] = [];
  const want = new Set<number>();
  for (const p of plans.values()) if (p.kind === 'house') want.add(p.bid);
  if (!want.size) return colliders;
  const roads = new SegmentGrid(world.paths.filter((p: PathLine) => p.kind === 'road' || p.kind === 'major' || p.kind === 'service'));
  const walls: ShellWalls = { runs: new Map(), parapetTop: new Map() };
  for (const c of world.shells) {
    let has = false;
    for (let v = 0; v < c.bid.length; v += 16) if (want.has(c.bid[v])) { has = true; break; }
    if (!has) for (let v = 0; v < c.bid.length; v++) if (want.has(c.bid[v])) { has = true; break; }
    if (has) extractWalls(world.buildings, c, walls);
  }
  // Other buildings (for "is that spot inside a building?").
  const cell = 32;
  const grid = new Map<number, number[]>();
  const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);
  for (const b of world.buildings) {
    if (b.footprint.length < 3) continue;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of b.footprint) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) for (let j = Math.floor(z0 / cell); j <= Math.floor(z1 / cell); j++) {
      const k = key(i, j);
      const l = grid.get(k);
      if (l) l.push(b.index); else grid.set(k, [b.index]);
    }
  }
  const inAny = (x: number, z: number) => {
    for (const i of grid.get(key(Math.floor(x / cell), Math.floor(z / cell))) ?? []) if (pointInRing(x, z, world.buildings[i].footprint)) return true;
    return false;
  };
  for (const bid of want) {
    const plan = plans.get(bid)!;
    const b = world.buildings[bid];
    const runs = walls.runs.get(bid);
    if (!runs?.length) continue;
    const p = facadeParams(b, buildingSeed(b));
    const got = porchFor(b, p, runs, roads, inAny, heightAt, plan);
    if (!got) continue;
    const pp = got.porch;
    plan.porch = pp;
    // Deck and steps: boxes the player can step up (the steps are one box at half the deck's height).
    const at = (u: number, o: number): [number, number] => [pp.x + pp.dx * u + pp.nx * o, pp.z + pp.dz * u + pp.nz * o];
    const [dx, dz] = at(pp.off, pp.d / 2);
    const y0 = b.base + pp.ground - 0.4, y1 = b.base + pp.deck;
    colliders.push({ kind: 'box', center: [dx, (y0 + y1) / 2, dz], half: [pp.w / 2, (y1 - y0) / 2, pp.d / 2], yaw: pp.yaw, climbable: true, walkableTop: true });
    const sd = pp.steps * 0.3, sy1 = b.base + (pp.ground + pp.deck) / 2;
    const [sx, sz] = at(0, pp.d + sd / 2);
    colliders.push({ kind: 'box', center: [sx, (y0 + sy1) / 2, sz], half: [pp.stepW / 2, Math.max(0.05, (sy1 - y0) / 2), sd / 2], yaw: pp.yaw, climbable: true, walkableTop: true });
  }
  return colliders;
}

// ------------------------------------------------------------------------------------------------
// Roof geometry.

type V3 = [number, number, number];

class ChunkBuilder {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; mat: number[] = []; part: number[] = []; bid: number[] = []; col: number[] = [];
  tri(a: V3, b: V3, c: V3, hint: V3, ua: [number, number], ub: [number, number], uc: [number, number], m: number, part: number, bid: number, color: RGB | null): void {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-6) return;
    n = [n[0] / l, n[1] / l, n[2] / l];
    if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) { [b, c] = [c, b]; [ub, uc] = [uc, ub]; n = [-n[0], -n[1], -n[2]]; }
    for (const [p, u] of [[a, ua], [b, ub], [c, uc]] as [V3, [number, number]][]) {
      this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(u[0], u[1]);
      this.mat.push(m); this.part.push(part); this.bid.push(bid);
      if (color) this.col.push(color[0], color[1], color[2]); else this.col.push(-1, -1, -1);
    }
  }
  quad(a: V3, b: V3, c: V3, d: V3, hint: V3, m: number, part: number, bid: number, color: RGB | null): void {
    const z: [number, number] = [0, 100];
    this.tri(a, b, c, hint, z, z, z, m, part, bid, color);
    this.tri(a, c, d, hint, z, z, z, m, part, bid, color);
  }
  build(): HouseChunk | null {
    const n = this.pos.length / 3;
    if (!n) return null;
    const position = new Float32Array(this.pos);
    const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], position[i * 3 + k]); max[k] = Math.max(max[k], position[i * 3 + k]); }
    const index = new Uint32Array(n);
    for (let i = 0; i < n; i++) index[i] = i;
    return {
      min, max, position, normal: new Float32Array(this.nor), uv: new Float32Array(this.uv), mat: Uint8Array.from(this.mat),
      part: Uint8Array.from(this.part), bid: Uint16Array.from(this.bid), index, color: new Float32Array(this.col),
    };
  }
}

const SOFFIT_WOOD = linearRGB(0x3a2a1c);

/** One roof volume: slopes, soffits under the overhang, fascia boards, gable walls (facade-painted). */
function addRoof(cb: ChunkBuilder, b: Building, plan: HousePlan, r: RoofRect): void {
  const ye = b.eave, h = r.rise, s = h / Math.max(0.5, r.hw), oh = plan.overhang;
  const bx = -r.az, bz = r.ax;
  const P = (along: number, across: number, y: number): V3 => [r.cx + r.ax * along + bx * across, y, r.cz + r.az * along + bz * across];
  const yl = ye - oh * s, yr = ye + h, W = r.hw + oh;
  const trim = linearRGB(plan.trim);
  const soffit: RGB = plan.style === 'shingle' || plan.style === 'craftsman' ? SOFFIT_WOOD : [trim[0] * 0.8, trim[1] * 0.8, trim[2] * 0.8];
  const fasciaC: RGB = plan.style === 'shingle' ? SOFFIT_WOOD : trim;
  const m = plan.mat, id = b.index, T = 0.14, F = 0.2;
  const down: V3 = [0, -1, 0];
  const nA: V3 = [r.ax, 0, r.az];
  const neg = (v: V3): V3 => [-v[0], -v[1], -v[2]];
  const lowA = r.extA > 0 ? -r.hl - r.extA : -r.hl - (r.hip ? oh : oh * 0.85);
  const highA = r.extB > 0 ? r.hl + r.extB : r.hl + (r.hip ? oh : oh * 0.85);
  const slab = (pts: V3[], hint: V3, fasciaEdges: [number, number][]) => {
    // Top surface, underside (soffit) T lower, and fascia boards on the given edges (indices into pts).
    const top = pts, bot = pts.map((p) => [p[0], p[1] - T, p[2]] as V3);
    if (top.length === 4) {
      cb.quad(top[0], top[1], top[2], top[3], hint, m, PART.roof, id, null);
      cb.quad(bot[0], bot[1], bot[2], bot[3], down, m, PART.trim, id, soffit);
    } else {
      const z: [number, number] = [0, 100];
      cb.tri(top[0], top[1], top[2], hint, z, z, z, m, PART.roof, id, null);
      cb.tri(bot[0], bot[1], bot[2], down, z, z, z, m, PART.trim, id, soffit);
    }
    for (const [i, j] of fasciaEdges) {
      const a = top[i], c = top[j];
      const mid: V3 = [(a[0] + c[0]) / 2 - r.cx, 0, (a[2] + c[2]) / 2 - r.cz];
      cb.quad(a, c, [c[0], c[1] - F, c[2]], [a[0], a[1] - F, a[2]], mid, m, PART.trim, id, fasciaC);
    }
  };
  if (!r.hip) {
    for (const sg of [1, -1]) {
      const hint: V3 = [bx * sg * 0.5, 1, bz * sg * 0.5];
      const pts: V3[] = [P(lowA, sg * W, yl), P(highA, sg * W, yl), P(highA, 0, yr), P(lowA, 0, yr)];
      const edges: [number, number][] = [[0, 1]];
      if (r.extB <= 0) edges.push([1, 2]);
      if (r.extA <= 0) edges.push([3, 0]);
      slab(pts, hint, edges);
    }
    // Gable walls (painted by the facade shader: shingle or siding courses, no windows above the eave).
    const wh = ye - b.base;
    for (const [end, ext, n] of [[-r.hl, r.extA, neg(nA)], [r.hl, r.extB, nA]] as [number, number, V3][]) {
      if (ext > 0) continue;
      cb.tri(P(end, -r.hw, ye), P(end, r.hw, ye), P(end, 0, yr), n, [0, wh], [2 * r.hw, wh], [r.hw, wh + h], m, PART.wall, id, null);
    }
  } else {
    const rl = Math.max(0, r.hl - r.hw);
    const L = r.hl + oh;
    for (const sg of [1, -1]) {
      const hint: V3 = [bx * sg * 0.5, 1, bz * sg * 0.5];
      slab([P(-L, sg * W, yl), P(L, sg * W, yl), P(rl, 0, yr), P(-rl, 0, yr)], hint, [[0, 1]]);
      const hintA: V3 = [r.ax * sg * 0.5, 1, r.az * sg * 0.5];
      slab([P(sg * L, -W, yl), P(sg * L, W, yl), P(sg * rl, 0, yr)], hintA, [[0, 1]]);
    }
  }
}

/**
 * A dormer on a main roof, on the slope that faces (fx, fz): a small window wall on the slope, its cheeks, and a gabled or
 * hipped roof of its own running back into the main one.
 */
function addDormer(cb: ChunkBuilder, b: Building, plan: HousePlan, r: RoofRect, fx: number, fz: number): void {
  const d = plan.dormer;
  if (!d || r.hw < 3.3 || r.rise < 2.2 || r.hl < d.w * 0.9 || (r.hip && r.hl - r.hw * 0.5 < d.w * 0.6)) return;
  const bx = -r.az, bz = r.ax, sg = bx * fx + bz * fz >= 0 ? 1 : -1;
  const ye = b.eave, at = (a: number) => ye + r.rise * (1 - a / r.hw); // height of the slope `a` metres from the ridge
  const face = r.hw * 0.66, y0 = at(face), hf = Math.min(1.25, (ye + r.rise - y0) * 0.62), hw = d.w / 2;
  const pitch = d.hip ? 0.5 : 0.62, y1 = y0 + hf, yr = Math.min(y1 + hw * pitch, ye + r.rise - 0.08);
  if (hf < 0.75) return;
  const back1 = r.hw * (1 - (y1 - ye) / r.rise), backR = r.hw * (1 - (yr - ye) / r.rise), oh = 0.3;
  const P = (along: number, across: number, y: number): V3 => [r.cx + r.ax * along + bx * sg * across, y, r.cz + r.az * along + bz * sg * across];
  const out: V3 = [bx * sg, 0, bz * sg], m = plan.mat, id = b.index, trim = linearRGB(plan.trim), wall = linearRGB(plan.wall);
  const z: [number, number] = [0, 100];
  // Front wall, window and casing.
  cb.quad(P(-hw, face, y0), P(hw, face, y0), P(hw, face, y1), P(-hw, face, y1), out, m, PART.trim, id, wall);
  const rect = (w: number, v0: number, v1: number, o: number, c: RGB) => cb.quad(P(-w, face + o, v0), P(w, face + o, v0), P(w, face + o, v1), P(-w, face + o, v1), out, m, PART.trim, id, c);
  rect(hw - 0.2, y0 + 0.16, y1 - 0.06, 0.02, trim);
  const gw = hw - 0.3, mul = d.w > 2.6 ? 3 : 2;
  for (let k = 0; k < mul; k++) {
    const a = -gw + (2 * gw * k) / mul + 0.05, c = -gw + (2 * gw * (k + 1)) / mul - 0.05;
    cb.quad(P(a, face + 0.035, y0 + 0.26), P(c, face + 0.035, y0 + 0.26), P(c, face + 0.035, y1 - 0.15), P(a, face + 0.035, y1 - 0.15), out, m, PART.trim, id, [0.06, 0.08, 0.1]);
  }
  for (const e of [-1, 1]) {
    const side: V3 = [r.ax * e, 0, r.az * e];
    cb.tri(P(e * hw, face, y0), P(e * hw, face, y1), P(e * hw, back1, y1), side, z, z, z, m, PART.trim, id, wall);
    // Roof slope: eave (with a little overhang) up to the ridge.
    const ev = hw + oh * 0.7, ey = y1 - (yr - y1) * ((oh * 0.7) / hw), front = face + oh, ridge = d.hip ? face - hw * 0.8 : front;
    const hint: V3 = [r.ax * e * 0.5, 1, r.az * e * 0.5];
    const p0 = P(e * ev, front, ey), p1 = P(e * ev, r.hw * (1 - (ey - ye) / r.rise), ey), p2 = P(0, backR, yr), p3 = P(0, Math.max(backR, ridge), yr);
    cb.quad(p0, p1, p2, p3, hint, m, PART.roof, id, null);
    cb.quad(p0, p1, [p1[0], p1[1] - 0.12, p1[2]], [p0[0], p0[1] - 0.12, p0[2]], side, m, PART.trim, id, trim);
    if (d.hip) cb.quad(p0, P(0, front, ey), P(0, front, ey - 0.12), [p0[0], p0[1] - 0.12, p0[2]], out, m, PART.trim, id, trim);
  }
  const ev = hw + oh * 0.7, ey = y1 - (yr - y1) * ((oh * 0.7) / hw), front = face + oh;
  if (d.hip) cb.tri(P(-ev, front, ey), P(ev, front, ey), P(0, Math.max(backR, face - hw * 0.8), yr), [out[0] * 0.5, 1, out[2] * 0.5], z, z, z, m, PART.roof, id, null);
  else cb.tri(P(-hw, face, y1), P(hw, face, y1), P(0, face, yr), out, z, z, z, m, PART.trim, id, wall);
}

/** A flat cap over the whole footprint at the eave (under the pitched roofs; covers wings without one). */
function addCap(cb: ChunkBuilder, b: Building, plan: HousePlan): void {
  const ring = b.footprint;
  const tris = THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), []);
  const y = b.eave + 0.01;
  const z: [number, number] = [0, 100];
  for (const [i, j, k] of tris) {
    cb.tri([ring[i][0], y, ring[i][1]], [ring[j][0], y, ring[j][1]], [ring[k][0], y, ring[k][1]], [0, 1, 0], z, z, z, plan.mat, PART.roof, b.index, null);
  }
}

export type HouseChunk = MeshChunk & { color: Float32Array };

export function roofChunks(world: World, plans: ReadonlyMap<number, HousePlan>, cell = 600): HouseChunk[] {
  const cbs = new Map<string, ChunkBuilder>();
  for (const plan of plans.values()) {
    if (!plan.roofs.length) continue;
    const b = world.buildings[plan.bid];
    const k = `${Math.floor(b.center[0] / cell)},${Math.floor(b.center[1] / cell)}`;
    let cb = cbs.get(k);
    if (!cb) { cb = new ChunkBuilder(); cbs.set(k, cb); }
    addCap(cb, b, plan);
    for (const r of plan.roofs) addRoof(cb, b, plan, r);
    if (plan.dormer) addDormer(cb, b, plan, plan.roofs[0], plan.porch?.nx ?? 0, plan.porch?.nz ?? 1);
  }
  return [...cbs.values()].map((cb) => cb.build()).filter((c): c is HouseChunk => !!c);
}

// ------------------------------------------------------------------------------------------------
// Close-up pieces (building detail calls this from buildingPieces).

export type HousePieceApi = PieceApi;

/** Bay glazing: a little sky in it, like the facade shader's panes by day. */
const GLASS: RGB = [0.09, 0.12, 0.15];
const BRICK: RGB = linearRGB(0x8a4a3a);
const BRICK_DARK: RGB = linearRGB(0x6a3a2e);
const STEP_WOOD: RGB = linearRGB(0x6e6258);
const CONCRETE: RGB = [0.36, 0.35, 0.33];
const LAMP: RGB = [0.8, 0.78, 0.72];
const IRON: RGB = [0.05, 0.05, 0.055];
const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** The run a world point lies on (within 0.5 m), and its u. */
export function runAt(runs: readonly WallRun[], x: number, z: number): { run: WallRun; u: number } | null {
  let best: { run: WallRun; u: number } | null = null, bd = 0.5;
  for (const r of runs) {
    const t = (x - r.x0) * r.dx + (z - r.z0) * r.dz;
    const len = r.u1 - r.u0;
    if (t < -0.05 || t > len + 0.05) continue;
    const d = Math.abs((x - r.x0) * r.nx + (z - r.z0) * r.nz);
    if (d < bd) { bd = d; best = { run: r, u: r.u0 + Math.max(0, Math.min(len, t)) }; }
  }
  return best;
}

/** Every house piece of one building: porch, bay window, chimney, rafter tails and outriggers, fence, balconies. */
export function housePieces(plan: HousePlan, s: BuildingStyle, runs: readonly WallRun[], doors: readonly DoorSpec[], api: HousePieceApi): void {
  const { b, p } = s;
  const wall = s.wall;
  const trim = linearRGB(plan.trim);
  const roofC = linearRGB(plan.roof);
  const wh = p.wh;
  const rr = (k: number) => hash1(plan.bid * 211 + k * 4001);
  const IN = -0.03;
  const { box } = api;
  const pp = plan.porch;
  const front = pp ? runAt(runs, pp.x, pp.z) : null;
  const door = front ? doors.find((d) => d.run === front.run) ?? null : null;

  if (plan.kind === 'apartment') {
    if (plan.flats) flatsPieces(plan.flats, s, runs, doors, api); else apartmentPieces();
    return;
  }

  // ---- porch
  let porchU0 = Infinity, porchU1 = -Infinity;
  if (pp && front && door) {
    const r = front.run;
    const c = door.u + pp.off, w = pp.w, d = pp.d, deck = pp.deck;
    porchU0 = c - w / 2; porchU1 = c + w / 2;
    const g = pp.ground;
    const craftsman = plan.style === 'craftsman' || plan.style === 'shingle';
    const stucco = plan.style === 'stucco' || plan.style === 'tudor', revival = plan.style === 'revival';
    const deckC: RGB = stucco ? scale(wall, 0.95) : craftsman ? scale(wall, 0.9) : trim;
    // Deck (skirted down into the ground) and its floor edge.
    box(BAND.run, r, c, g - 0.5, deck, w, IN, d, deckC, SURF.paint);
    box(BAND.trim, r, c, deck - 0.12, deck + 0.02, w + 0.06, d - 0.04, d + 0.04, stucco ? scale(wall, 1.05) : trim, SURF.paint);
    // Steps down to the path, centred on the door.
    const sw = pp.stepW;
    for (let k = 1; k <= pp.steps; k++) {
      const topV = deck - k * RISER;
      if (topV < g - 0.05) break;
      box(BAND.run, r, door.u, g - 0.5, topV, sw, d - 0.02, d + k * 0.3, stucco ? CONCRETE : craftsman ? CONCRETE : STEP_WOOD, SURF.stone);
    }
    if (pp.roofV > 0) {
      const rv = pp.roofV;
      const postW = craftsman ? 0.3 : revival ? 0.26 : 0.16;
      const pierH = craftsman ? 0.95 : 0;
      const posts = [c - w / 2 + 0.25, c + w / 2 - 0.25];
      if (w > 6) posts.push(door.u + (door.u > c ? -1.3 : 1.3));
      for (const u of posts) {
        if (pierH > 0) box(BAND.run, r, u, deck, deck + pierH, 0.55, d - 0.55, d, plan.style === 'shingle' ? scale(wall, 0.95) : wall, SURF.paint);
        // Tapered Craftsman post: wider at the foot.
        if (craftsman) {
          box(BAND.trim, r, u, deck + pierH, deck + pierH + (rv - deck - pierH) * 0.5, postW, d - 0.27 - postW / 2, d - 0.27 + postW / 2, trim, SURF.paint);
          box(BAND.trim, r, u, deck + pierH + (rv - deck - pierH) * 0.5, rv, postW * 0.72, d - 0.27 - postW * 0.36, d - 0.27 + postW * 0.36, trim, SURF.paint);
        } else {
          box(BAND.trim, r, u, deck, rv, postW, d - 0.25 - postW / 2, d - 0.25 + postW / 2, trim, SURF.paint);
          // Brackets at the head of turned posts; capital and base on the columns of a Colonial Revival porch.
          if (revival) for (const v of [deck, rv - 0.14]) box(BAND.trim, r, u, v, v + 0.12, 0.36, d - 0.43, d - 0.07, trim, SURF.paint);
          else if (!stucco) box(BAND.frame, r, u, rv - 0.35, rv - 0.02, 0.5, d - 0.3, d - 0.2, trim, SURF.paint);
        }
      }
      // Porch roof: beam, slab, fascia; ceiling lamp by the door.
      box(BAND.run, r, c, rv, rv + 0.24, w + 0.3, IN, d + 0.25, craftsman ? scale(wall, 0.85) : trim, SURF.paint);
      box(BAND.run, r, c, rv + 0.24, rv + 0.34, w + 0.5, IN, d + 0.4, roofC, SURF.stone);
      box(BAND.trim, r, c, rv - 0.22, rv, w - 0.1, d - 0.4, d - 0.15, trim, SURF.paint);
      box(BAND.trim, r, door.u, rv - 0.16, rv - 0.02, 0.22, 0.6, 0.82, LAMP, SURF.lamp);
    }
    // Rails between the posts, with a gap for the steps; closed shingle rails or balusters.
    const railH = 0.85, gap0 = door.u - sw / 2 - 0.05, gap1 = door.u + sw / 2 + 0.05;
    const spans: [number, number][] = [];
    if (gap0 - (c - w / 2 + 0.5) > 0.3) spans.push([c - w / 2 + 0.5, gap0]);
    if (c + w / 2 - 0.5 - gap1 > 0.3) spans.push([gap1, c + w / 2 - 0.5]);
    if (!stucco && deck > 0.45) {
      for (const [a, z] of spans) {
        const mid = (a + z) / 2, len = z - a;
        if (craftsman) box(BAND.run, r, mid, deck, deck + railH, len, d - 0.42, d - 0.18, plan.style === 'shingle' ? scale(wall, 0.95) : wall, SURF.paint);
        else {
          box(BAND.trim, r, mid, deck + railH - 0.08, deck + railH, len, d - 0.32, d - 0.18, trim, SURF.paint);
          box(BAND.trim, r, mid, deck + 0.08, deck + 0.16, len, d - 0.3, d - 0.2, trim, SURF.paint);
          for (let u = a + 0.12; u < z - 0.06; u += 0.16) box(BAND.frame, r, u, deck + 0.16, deck + railH - 0.08, 0.05, d - 0.28, d - 0.22, trim, SURF.paint);
        }
      }
      // Side rails, wall to post.
      for (const u of [c - w / 2 + 0.12, c + w / 2 - 0.12]) {
        if (craftsman) box(BAND.run, r, u, deck, deck + railH, 0.22, 0.05, d - 0.5, plan.style === 'shingle' ? scale(wall, 0.95) : wall, SURF.paint);
        else box(BAND.trim, r, u, deck + railH - 0.08, deck + railH, 0.12, 0.05, d - 0.3, trim, SURF.paint);
      }
    }
    // Picket fence along the front of the yard, a gate gap at the path.
    if (pp.fence > 0) {
      const fo = pp.fence;
      const f0 = r.u0 - 1.5, f1 = r.u1 + 1.5;
      const fc: RGB = plan.style === 'victorian' || rr(9) < 0.6 ? [0.8, 0.78, 0.72] : scale(wall, 0.8);
      for (const [a, z] of [[f0, door.u - 0.6], [door.u + 0.6, f1]] as [number, number][]) {
        if (z - a < 0.4) continue;
        const mid = (a + z) / 2;
        const [fx, fz] = runPoint(r, mid, fo);
        const fy = api.heightAt(fx, fz) - b.base;
        box(BAND.trim, r, mid, fy + 0.25, fy + 0.33, z - a, fo - 0.04, fo + 0.02, fc, SURF.paint);
        box(BAND.trim, r, mid, fy + 0.7, fy + 0.78, z - a, fo - 0.04, fo + 0.02, fc, SURF.paint);
        for (let u = a + 0.06; u < z; u += 0.18) box(BAND.trim, r, u, fy - 0.1, fy + 0.95, 0.07, fo + 0.02, fo + 0.045, fc, SURF.paint);
      }
    }
  }

  // ---- bay window on the front, beside the porch (canted on Victorians, square on Craftsman).
  if (plan.bay && front) {
    const r = front.run;
    const cells = runWindows(r, p, 0.4).filter((c) => c.floor === p.floors[0]?.floor);
    const cell = cells.find((c) => c.uc + c.w / 2 + 0.7 < porchU0 || c.uc - c.w / 2 - 0.7 > porchU1);
    if (cell) {
      const twoStorey = plan.style === 'victorian' && p.floors.length > 1 && rr(10) < 0.6;
      const v0 = Math.max(0.15, (door ? door.sill : 0.4) - 0.1);
      const v1 = (twoStorey ? p.floors[1].v1 : cell.v1) + 0.3;
      const canted = plan.style === 'victorian';
      const litBay = rr(15) < 0.5;
      const bw = cell.w + 1.1;
      const fw = canted ? Math.max(0.9, bw - 1.3) : bw;
      const dep = canted ? (bw - fw) / 2 : 0.75;
      // Front face.
      box(BAND.run, r, cell.uc, v0, v1, fw, IN, dep, wall, SURF.paint);
      const fl = twoStorey ? [p.floors[0], p.floors[1]] : [p.floors[0]];
      for (const f of fl) {
        // Glazing in sashes: a wide centre light between two narrow ones (Craftsman), or one (canted), with a
        // transom bar, casings and a sill.
        const gw = fw - 0.36, tv = f.v0 + (f.v1 - f.v0) * 0.72;
        box(BAND.trim, r, cell.uc, f.v0, f.v1, gw, dep - 0.02, dep + 0.02, GLASS, litBay ? SURF.litGlass : SURF.glass);
        box(BAND.frame, r, cell.uc, f.v0 - 0.12, f.v0, fw - 0.1, dep - 0.02, dep + 0.08, trim, SURF.paint);
        box(BAND.frame, r, cell.uc, f.v1, f.v1 + 0.14, fw - 0.16, dep - 0.02, dep + 0.05, trim, SURF.paint);
        box(BAND.frame, r, cell.uc, tv - 0.035, tv + 0.035, gw, dep, dep + 0.05, trim, SURF.paint);
        const mull = fw > 1.6 ? [-gw / 4, gw / 4] : [];
        for (const m of mull) box(BAND.frame, r, cell.uc + m, f.v0, f.v1, 0.09, dep, dep + 0.05, trim, SURF.paint);
        for (const sg of [-1, 1]) box(BAND.frame, r, cell.uc + sg * (fw / 2 - 0.1), f.v0 - 0.05, f.v1 + 0.05, 0.16, dep - 0.01, dep + 0.05, trim, SURF.paint);
      }
      // Sides: canted at 45 degrees or square.
      for (const sg of [-1, 1]) {
        if (canted) {
          const nsx = (r.nx + sg * r.dx) / Math.SQRT2, nsz = (r.nz + sg * r.dz) / Math.SQRT2;
          const yaw = Math.atan2(nsx, nsz);
          const sideW = Math.SQRT2 * dep + 0.1;
          const [x, z] = runPoint(r, cell.uc + sg * (fw + bw) / 4, dep / 2);
          api.raw(BAND.run, x - nsx * 0.1, b.base + (v0 + v1) / 2, z - nsz * 0.1, yaw, sideW, v1 - v0, 0.2, wall, SURF.paint);
          for (const f of fl) api.raw(BAND.trim, x + nsx * 0.01, b.base + (f.v0 + f.v1) / 2, z + nsz * 0.01, yaw, sideW - 0.36, f.v1 - f.v0, 0.04, GLASS, litBay ? SURF.litGlass : SURF.glass);
        } else {
          box(BAND.run, r, cell.uc + sg * (bw / 2 - 0.08), v0, v1, 0.16, IN, dep, wall, SURF.paint);
        }
      }
      // Roof cap and base.
      box(BAND.run, r, cell.uc, v1, v1 + 0.16, bw + 0.2, IN, dep + 0.15, roofC, SURF.stone);
      box(BAND.trim, r, cell.uc, v1 - 0.06, v1 + 0.02, bw + 0.1, IN, dep + 0.1, trim, SURF.paint);
      box(BAND.trim, r, cell.uc, v0, v0 + 0.12, fw + 0.1, IN, dep + 0.05, trim, SURF.paint);
    }
  }

  // ---- chimney on a side wall.
  if (plan.chimney && plan.roofs.length) {
    const main = plan.roofs[0];
    const fn = front ? [front.run.nx, front.run.nz] : [0, 0];
    let best: WallRun | null = null, bs = -Infinity;
    for (const r of runs) {
      if (r.u1 - r.u0 < 2.5 || !r.level) continue;
      if (Math.abs(r.nx * fn[0] + r.nz * fn[1]) > 0.4) continue;
      const gable = !main.hip && Math.abs(r.nx * main.ax + r.nz * main.az) > 0.9;
      const sc = (gable ? 10 : 0) + (r.u1 - r.u0) + rr(11 + runs.indexOf(r));
      if (sc > bs) { bs = sc; best = r; }
    }
    if (best) {
      const r = best;
      const gable = !main.hip && Math.abs(r.nx * main.ax + r.nz * main.az) > 0.9;
      const [mx, mz] = runPoint(r, (r.u0 + r.u1) / 2, 0);
      // On a gable end: up the middle, past the ridge. On an eave side: off-centre, past the eave.
      const across = (mx - main.cx) * -main.az + (mz - main.cz) * main.ax;
      const u = gable ? (r.u0 + r.u1) / 2 - across * (r.dx * -main.az + r.dz * main.ax) : r.u0 + (r.u1 - r.u0) * (0.3 + 0.4 * rr(12));
      const top = gable ? b.top - b.base + 0.7 : wh + 1.9 + 0.4 * rr(13);
      const [gx, gz] = runPoint(r, u, 0.4);
      const g = api.heightAt(gx, gz) - b.base;
      const c = rr(14) < 0.7 ? BRICK : BRICK_DARK;
      box(BAND.run, r, u, g - 0.4, wh - 0.6, 1.3, IN, 0.6, c, SURF.stone);
      box(BAND.run, r, u, wh - 0.6, top, 0.75, IN, 0.55, c, SURF.stone);
      box(BAND.run, r, u, top, top + 0.12, 0.9, -0.08, 0.63, scale(c, 1.1), SURF.stone);
      box(BAND.trim, r, u - 0.12, top + 0.12, top + 0.42, 0.2, 0.2, 0.36, [0.25, 0.2, 0.17], SURF.stone);
    }
  }

  if (plan.style === 'revival') cornerBoards();
  if (plan.style === 'tudor') halfTimber();

  // ---- rafter tails along the eaves and outriggers under the gable rakes; blocks under the eaves of Colonial Revival boxes.
  const blocks = plan.style === 'revival';
  if ((plan.tails || blocks) && plan.roofs.length) {
    const oh = plan.overhang;
    const tailC = plan.style === 'shingle' ? SOFFIT_WOOD : trim;
    for (const r of runs) {
      if (!r.level || r.u1 - r.u0 < 1.5) continue;
      const mid = (r.u0 + r.u1) / 2, [mx, mz] = runPoint(r, mid, 0);
      // The roof whose edge runs over this wall, and how far the wall stands in front of that edge's own wall line
      // (a bay under the gable): the timbers belong to the roof.
      let roof: RoofRect | null = null, out = 1.6, end = false, s0 = 0;
      for (const q of plan.roofs) {
        const n = r.nx * q.ax + r.nz * q.az, gable = Math.abs(n) > 0.9;
        if ((q.hip && !blocks) || (!gable && Math.abs(n) > 0.3) || (gable && (n > 0 ? q.extB : q.extA) > 0)) continue;
        const d = (mx - q.cx) * r.nx + (mz - q.cz) * r.nz - (gable ? q.hl : q.hw);
        const s = (mx - q.cx) * r.dx + (mz - q.cz) * r.dz;
        if (Math.abs(d) >= Math.abs(out) || Math.abs(s) > (gable ? q.hw : q.hl)) continue;
        roof = q; out = d; end = gable; s0 = s;
      }
      if (!roof) continue;
      const sl = roof.rise / Math.max(0.5, roof.hw);
      if (!end || (blocks && roof.hip)) {
        // Eave side: rafter tails every ~0.6 m.
        const len = r.u1 - r.u0, n = Math.max(2, Math.round(len / 0.6));
        for (let i = 0; i <= n; i++) {
          const u = r.u0 + 0.1 + ((len - 0.2) * i) / n;
          if (Math.abs(s0 + u - mid) > (end ? roof.hw : roof.hl)) continue;
          // Under the soffit at the fascia (boxes cannot follow the pitch, so they stop short of the wall).
          const top = wh - oh * sl - 0.15;
          if (blocks) { box(BAND.frame, r, u, wh - 0.33 - 0.24 * sl, wh - 0.19 - 0.24 * sl, 0.13, IN, 0.24 - out, tailC, SURF.paint); continue; }
          box(BAND.frame, r, u, top - 0.13, top, 0.08, oh * 0.4 - out, oh - 0.04 - out, tailC, SURF.paint);
        }
      } else if (!blocks) {
        // Gable end: outriggers under the rake at the eaves, the quarter points and the ridge.
        for (const a of [-0.92, -0.5, 0, 0.5, 0.92]) {
          const u = mid + a * roof.hw - s0;
          if (u < r.u0 - 0.1 || u > r.u1 + 0.1) continue;
          const v = wh + roof.rise - sl * Math.abs(a * roof.hw) - 0.18 - 0.14;
          box(BAND.trim, r, u, v - 0.18, v, 0.12, -0.05 - out, oh * 0.85 - out, tailC, SURF.paint);
        }
      }
    }
  }

  /** Corner boards and a frieze, as on the painted boxes of the 1900s. */
  function cornerBoards() {
    for (const r of runs) {
      if (r.u1 - r.u0 < 2.4) continue;
      for (const u of [r.u0 + 0.13, r.u1 - 0.13]) box(BAND.run, r, u, 0.2, wh - 0.02, 0.26, IN, 0.05, trim, SURF.paint);
      if (r.level) box(BAND.run, r, (r.u0 + r.u1) / 2, wh - 0.42, wh - 0.02, r.u1 - r.u0, IN, 0.06, trim, SURF.paint);
    }
  }

  /** Dark boards on the plaster of the upper floor and in the gables. */
  function halfTimber() {
    const lo = p.floors.length > 1 ? p.fh : wh; // one-storey houses have them in the gables only
    for (const r of runs) {
      const len = r.u1 - r.u0, mid = (r.u0 + r.u1) / 2;
      if (len < 2 || lo >= wh - 1) continue;
      const cs = runWindows(r, p, 0.1);
      for (const v of [lo - 0.1, wh - 0.24]) box(BAND.run, r, mid, v, v + 0.2, len, IN, 0.04, trim, SURF.paint);
      const n = Math.max(2, Math.round(len / 0.95));
      for (let k = 0; k <= n; k++) {
        const u = r.u0 + 0.08 + ((len - 0.16) * k) / n;
        const over = cs.filter((c) => c.v1 > lo && Math.abs(c.uc - u) < c.w / 2 + 0.12);
        if (!over.length) box(BAND.run, r, u, lo + 0.1, wh - 0.24, 0.15, IN, 0.035, trim, SURF.paint);
        else for (const c of over) if (c.v0 - lo > 0.5) box(BAND.run, r, u, lo + 0.1, c.v0 - 0.12, 0.15, IN, 0.035, trim, SURF.paint);
      }
    }
    for (const q of plan.roofs) {
      if (q.hip) continue;
      for (const [sg, ext] of [[-1, q.extA], [1, q.extB]]) {
        if (ext > 0) continue;
        const nx = q.ax * sg, nz = q.az * sg, yaw = Math.atan2(nx, nz), bx = -q.az, bz = q.ax;
        const at = (a: number, v0: number, v1: number, w: number) => api.raw(BAND.run, q.cx + nx * (q.hl + 0.01) + bx * a, b.eave + (v0 + v1) / 2,
          q.cz + nz * (q.hl + 0.01) + bz * a, yaw, w, v1 - v0, 0.06, trim, SURF.paint);
        at(0, 0.02, 0.22, 2 * q.hw - 0.1);
        const n = Math.max(2, Math.round(q.hw / 0.95));
        for (let k = -n + 1; k < n; k++) {
          const a = (q.hw * k) / n, h = q.rise * (1 - Math.abs(a) / q.hw) - 0.22;
          if (h > 0.5) at(a, 0.2, h, 0.15);
        }
        if (q.rise > 2.6) at(0, q.rise * 0.45, q.rise * 0.45 + 0.17, 2 * q.hw * 0.5);
      }
    }
  }

  function apartmentPieces() {
    // Balconies on the street side (every other window column, upper floors) and a canopy at the entrance
    // (building detail adds the canopy itself for apartments).
    if (!plan.balconies || !door) return;
    const r = door.run;
    const cells = runWindows(r, p, 0.3);
    const metal: RGB = rr(20) < 0.5 ? IRON : [0.5, 0.51, 0.52];
    for (const c of cells) {
      if (c.floor < 1 || c.col % 2 !== 0) continue;
      if (Math.abs(c.uc - door.u) < c.w / 2 + 1.5 && c.floor < 1) continue;
      const fv = c.floor * p.fh;
      const bw = c.w + 1.3, dep = 1.05;
      box(BAND.run, r, c.uc, fv - 0.05, fv + 0.12, bw, IN, dep, scale(wall, 1.02), SURF.stone);
      box(BAND.trim, r, c.uc, fv + 0.12, fv + 1.05, bw, dep - 0.06, dep - 0.03, metal, SURF.metal);
      box(BAND.trim, r, c.uc, fv + 1.0, fv + 1.07, bw + 0.04, dep - 0.08, dep, metal, SURF.metal);
      for (const sg of [-1, 1]) box(BAND.trim, r, c.uc + sg * (bw / 2 - 0.02), fv + 0.12, fv + 1.05, 0.04, 0.05, dep, metal, SURF.metal);
    }
  }
}

export type { WindowCell };
