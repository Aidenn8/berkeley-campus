/**
 * Building detail up close: window frames and mullions, sills, lintels, soldier courses and stone surrounds,
 * base courses, floor ledges, cornices and parapet copings, doors with steps, sconces and canopies, and roof
 * vents and railings on the generic baked buildings (the hand-built landmarks model their own).
 *
 * Everything lines up with the facade shader's painted windows: the style table below is the one the shader
 * is generated from (buildings.ts), wall runs are read straight from the baked shell walls (the same u/v the
 * shader reads), and the shader's per-building bay stretch and blank-column hash are mirrored in float32.
 *
 * Drawing: every piece is one instance of a unit box (12 triangles), placed, sized and turned per instance, in
 * a fixed pool of pages drawn with one call (plus one for shadows). Buildings near the camera get blocks of
 * pages in three distance bands (thin frames; trims and doors; ledges, cornices and roofs), built nearest
 * first within a small time budget per frame. Each piece dithers out with distance before its band lets go
 * of it, so nothing pops.
 */
import * as THREE from 'three';
import { MAT, PART, ROOF, type Building, type Entrance, type FacadeLook, type MeshChunk, type World } from '../data/types';
import { floorHeight } from './shellFilter';
import { shopHolesFor, type FrontLine, type ShopHole } from './shopfronts';
import type { SharedUniforms } from './uniforms';
import { hasFireEscape, sideRuns } from './flats';
import { housePieces, runAt, type HousePlan } from './houses';
import { linearRGB } from './glsl';
import { lookRow } from './looks';
import { insideBuilding, zoneViews } from './zones';

// ------------------------------------------------------------------------------------------------
// Facade styles (shared with the facade shader).

export interface FacadeStyle {
  /** Bay width (m) before the per-building stretch. */
  bay: number;
  /** Window width as a share of the bay. */
  ww: number;
  /** Window sill and head as shares of the floor height. */
  wb: number;
  wt: number;
  /** Top of the base course (m above the wall base). */
  plinth: number;
  /** Depth of the cornice band below the eave (m). */
  corn: number;
  /** Wall left either side of a window within its straight wall (m): the shader drops windows with less (they
   * would wrap round a corner), and frames and surrounds fit in it. */
  edge: number;
}

/** Window layout per material class (index = MatId). The facade shader is generated from this table. */
export const FACADE_STYLES: readonly FacadeStyle[] = [
  { bay: 3.9, ww: 0.40, wb: 0.16, wt: 0.86, plinth: 1.6, corn: 1.3, edge: 0.32 }, // granite (Beaux-Arts)
  { bay: 3.1, ww: 0.42, wb: 0.24, wt: 0.80, plinth: 0.7, corn: 0.6, edge: 0.16 }, // brick
  { bay: 4.4, ww: 0.74, wb: 0.34, wt: 0.82, plinth: 0.6, corn: 0.7, edge: 0.16 }, // concrete ribbons
  { bay: 3.4, ww: 0.40, wb: 0.30, wt: 0.80, plinth: 0.45, corn: 0.4, edge: 0.16 }, // stucco
  { bay: 1.55, ww: 0.88, wb: 0.08, wt: 0.94, plinth: 0.3, corn: 0.5, edge: 0.02 }, // glass curtain wall
  { bay: 2.8, ww: 0.40, wb: 0.32, wt: 0.78, plinth: 0.5, corn: 0.35, edge: 0.16 }, // brown shingle
  { bay: 3.8, ww: 0.50, wb: 0.30, wt: 0.80, plinth: 0.5, corn: 0.4, edge: 0.16 }, // generic
];

/**
 * Tall concrete blocks (six floors and up, e.g. Evans Hall): a brutalist grid of narrow, deep-set windows
 * between closely spaced fins, a tall recessed base and a deep top band, instead of ribbon windows.
 */
export const BRUTALIST_STYLE: FacadeStyle = { bay: 1.95, ww: 0.58, wb: 0.12, wt: 0.86, plinth: 3.2, corn: 1.3, edge: 0.3 };

/** Is this a brutalist tower (the shader's test: concrete with a wall at least 5.5 floors high)? */
export function isBrutalist(mat: number, fh: number, wh: number): boolean {
  return mat === MAT.concrete && f32(wh) >= f32(f32(5.5) * f32(fh));
}

/** The style the shader uses for a building (its class's, or the brutalist grid). */
export function facadeStyle(mat: number, fh: number, wh: number): FacadeStyle {
  if (isBrutalist(mat, fh, wh)) return BRUTALIST_STYLE;
  return FACADE_STYLES[mat] ?? FACADE_STYLES[MAT.generic];
}

/** How far the glass sits behind the wall face (m) per class; the shader draws the reveals by parallax. */
export const GLASS_DEPTH: readonly number[] = [0.34, 0.26, 0.36, 0.22, 0, 0.12, 0.24];
export const BRUTALIST_DEPTH = 0.6;

const glslNum = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

/** GLSL that sets bay, ww, wb, wt, plinth, corn and edge from the material class `m` (declared by the caller). */
export function facadeStyleGlsl(): string {
  const last = FACADE_STYLES.length - 1;
  return FACADE_STYLES.map((s, m) => {
    const body = `bay = ${glslNum(s.bay)}; ww = ${glslNum(s.ww)}; wb = ${glslNum(s.wb)}; wt = ${glslNum(s.wt)}; plinth = ${glslNum(s.plinth)}; corn = ${glslNum(s.corn)}; edge = ${glslNum(s.edge)};`;
    if (m === 0) return `if (m < 0.5) { ${body} }`;
    if (m === last) return `else { ${body} }`;
    return `else if (m < ${m}.5) { ${body} }`;
  }).join('\n    ');
}

/** GLSL after the style chain: the brutalist override (declares \`brut\`) and the glass depth \`dep\`. */
export function facadeDepthGlsl(): string {
  return `float brut = step(1.5, m) * step(m, 2.5) * step(5.5 * fh, wh);
    if (brut > 0.5) { bay = ${glslNum(BRUTALIST_STYLE.bay)}; ww = ${glslNum(BRUTALIST_STYLE.ww)}; wb = ${glslNum(BRUTALIST_STYLE.wb)}; wt = ${glslNum(BRUTALIST_STYLE.wt)}; plinth = ${glslNum(BRUTALIST_STYLE.plinth)}; corn = ${glslNum(BRUTALIST_STYLE.corn)}; edge = ${glslNum(BRUTALIST_STYLE.edge)}; }
    float dep = ${GLASS_DEPTH.map((d, i) => (i === GLASS_DEPTH.length - 1 ? glslNum(d) : `m < ${i}.5 ? ${glslNum(d)} : `)).join('')};
    if (brut > 0.5) dep = ${glslNum(BRUTALIST_DEPTH)};`;
}

/** Material classes whose facades leave some window columns blank (stucco, shingle, generic). */
export function hasBlankColumns(mat: number): boolean {
  return mat === MAT.stucco || mat > MAT.modern;
}

// ------------------------------------------------------------------------------------------------
// Float32 mirror of the shader arithmetic.

const f32 = Math.fround;
const fract32 = (x: number) => f32(x - Math.floor(x));
const K1031 = f32(0.1031), K3333 = f32(33.33);

/** GLSL wHash12(vec2(px, py)) (glsl.ts) evaluated in float32 like the GPU does. */
export function shaderHash12(px: number, py: number): number {
  const x0 = fract32(f32(f32(px) * K1031)), y0 = fract32(f32(f32(py) * K1031)), z0 = x0;
  const d = f32(f32(f32(x0 * f32(y0 + K3333)) + f32(y0 * f32(z0 + K3333))) + f32(z0 * f32(x0 + K3333)));
  const x = f32(x0 + d), y = f32(y0 + d), z = f32(z0 + d);
  return fract32(f32(f32(x + y) * z));
}

/** The shader's bay width for a building: the style's bay stretched by its seed (`bay *= 0.9 + 0.22 * fract(seed * 7.13)`). */
export function bayWidth(mat: number, seed: number, style?: FacadeStyle): number {
  const st = style ?? FACADE_STYLES[mat] ?? FACADE_STYLES[MAT.generic];
  return f32(f32(st.bay) * f32(f32(0.9) + f32(f32(0.22) * fract32(f32(f32(seed) * f32(7.13))))));
}

/** Is window column `col` left blank by the shader (`wHash12(vec2(cu, seed * 71.0)) >= 0.84`)? */
export function blankColumn(mat: number, col: number, seed: number): boolean {
  if (!hasBlankColumns(mat)) return false;
  return shaderHash12(col, f32(f32(seed) * 71)) >= f32(0.84);
}

export interface WindowFloor {
  floor: number;
  /** Sill and head, metres above the wall base. */
  v0: number;
  v1: number;
}

/** Per-building facade parameters exactly as the shader sees them (vInfo: floor height, wall height, seed). */
export interface FacadeParams {
  mat: number;
  seed: number;
  fh: number;
  wh: number;
  bay: number;
  /** Floors that have windows (the shader's zone: above the base course, below the cornice). */
  floors: WindowFloor[];
  /** The window layout the shader uses (the class's, the brutalist grid on tall concrete, or the curated look's). */
  style: FacadeStyle;
  /** Curated look (styles.json). */
  look?: FacadeLook;
}

export function facadeParams(b: Pick<Building, 'mat' | 'base' | 'eave' | 'levels' | 'look' | 'floor'>, seed: number): FacadeParams {
  const mat = b.mat in FACADE_STYLES ? b.mat : MAT.generic;
  const fh = f32(floorHeight(b)), wh = f32(Math.max(0.5, b.eave - b.base)), s = f32(seed);
  const st: FacadeStyle = b.look ?? facadeStyle(mat, fh, wh);
  const floors: WindowFloor[] = [];
  const lo = f32(f32(st.plinth) + f32(0.15)), hi = f32(f32(f32(wh) - f32(st.corn)) - f32(0.05));
  for (let cv = 0; cv * fh < wh && cv < 64; cv++) {
    if (b.look) {
      const row = lookRow(b.look, fh, wh, cv);
      if (row) floors.push({ floor: cv, v0: f32(row[0]), v1: f32(row[1]) });
      continue;
    }
    const base = f32(cv * fh);
    const v0 = f32(base + f32(f32(st.wb) * fh)), v1 = f32(base + f32(f32(st.wt) * fh));
    if (v0 >= lo && hi >= v1) floors.push({ floor: cv, v0, v1 });
  }
  // A curated look has its measured bay; class styles are stretched a little per building.
  return { mat, seed: s, fh, wh, bay: b.look ? f32(b.look.bay) : bayWidth(mat, s, st), floors, style: st, ...(b.look ? { look: b.look } : {}) };
}

// ------------------------------------------------------------------------------------------------
// Wall runs from the baked shells.

/** A straight stretch of one building's wall (consecutive colinear wall quads of the baked shell). */
export interface WallRun {
  bid: number;
  /** Wall line point at u = u0 (bottom edge), unit direction of increasing u, outward normal. */
  x0: number;
  z0: number;
  dx: number;
  dz: number;
  nx: number;
  nz: number;
  /** three.js rotation.y that turns +z to the outward normal. */
  yaw: number;
  u0: number;
  u1: number;
  /** Lowest wall top along the run (m above the base). */
  top: number;
  /** The top is level at the eave along the whole run (not a gable end). */
  level: boolean;
  /** Zone of the building the wall belongs to, and where it starts (m above the base): walls over a lower wing's
   * roof start there. Absent = 0. */
  zone?: number;
  bottom?: number;
}

/** Walls that start higher than this above the base stand on a lower roof. */
const RAISED = 0.06;
/** Wall left between a lower roof and the sill of a window over it (m): the shader drops windows with less. */
export const SILL_CLEAR = 0.3;
/** Where the wall of a run starts (m above the base), and the lowest sill it has room for. */
const bottomOf = (r: Pick<WallRun, 'bottom'>) => r.bottom ?? 0;
const sillFrom = (bottom: number) => (bottom > RAISED ? bottom + SILL_CLEAR : -1);

export interface ShellWalls {
  runs: Map<number, WallRun[]>;
  /** Highest parapet (trim) y per building and zone (see zoneKey). */
  parapetTop: Map<number, number>;
}

/** Key of a building's zone in ShellWalls.parapetTop. */
export const zoneKey = (bid: number, zone = 0) => bid * 256 + zone;

// Bottom vertices have v = 0 up to the pack's height quantization (a few mm); walls are >= 0.5 m tall.
const EPS_V = 0.05, EPS_U = 1e-3;

interface WallSegments {
  /** Bottom-edge vertex at the low-u and high-u end of each wall quad. */
  segA: number[];
  segB: number[];
  /** Per vertex: v of the top vertex above it (bottom vertices only, else -1). */
  top: Float32Array;
  /** Per segment: the segment that carries on from its end (same building, zone, u, point and bottom), or -1. */
  next: Int32Array;
  /** Per segment: where its wall starts (m above the base). */
  bottom: number[];
}

/**
 * One bottom segment per wall quad of non-landmark buildings, and how they continue each other. Quads are baked as
 * a-b-top(b), a-top(b)-top(a): in a wall that starts on a lower roof the bottom edge is told by the pair of vertices
 * that share a u, which stand at the high-u end in the first triangle and at the low-u end in the second.
 */
function wallSegments(buildings: readonly Building[], chunk: MeshChunk): WallSegments {
  const { index: idx, uv, part, bid, position: pos, zone } = chunk;
  const nv = pos.length / 3;
  const top = new Float32Array(nv).fill(-1);
  const segA: number[] = [], segB: number[] = [], bottom: number[] = [];
  const tri = [0, 0, 0];
  // Raised walls: quads seen by their first triangle, and second triangles whose first may be missing (no height at b).
  const quads = new Set<number>();
  const halves: number[] = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t];
    if (part[a] !== PART.wall) continue;
    const bld = buildings[bid[a]];
    if (!bld || bld.landmark) continue;
    tri[0] = idx[t]; tri[1] = idx[t + 1]; tri[2] = idx[t + 2];
    let nb = 0, i0 = -1, i1 = -1;
    for (const i of tri) {
      if (uv[i * 2 + 1] >= EPS_V) continue;
      if (nb === 0) i0 = i; else i1 = i;
      nb++;
      for (const q of tri) {
        if (uv[q * 2 + 1] >= EPS_V && Math.abs(uv[q * 2] - uv[i * 2]) < EPS_U) top[i] = Math.max(top[i], uv[q * 2 + 1]);
      }
    }
    if (nb === 2) {
      if (uv[i0 * 2] <= uv[i1 * 2]) { segA.push(i0); segB.push(i1); } else { segA.push(i1); segB.push(i0); }
      bottom.push(0);
      if (zone) quads.add(segA[segA.length - 1] * nv + tri.find((i) => i !== i0 && i !== i1)!);
      continue;
    }
    if (!zone) continue;
    const u = (i: number) => uv[i * 2], v = (i: number) => uv[i * 2 + 1];
    const k = Math.abs(u(tri[0]) - u(tri[1])) < EPS_U ? 2 : Math.abs(u(tri[1]) - u(tri[2])) < EPS_U ? 0 : Math.abs(u(tri[0]) - u(tri[2])) < EPS_U ? 1 : -1;
    if (k < 0) continue;
    const r = tri[k], p = tri[(k + 1) % 3], q = tri[(k + 2) % 3];
    const lo = v(p) < v(q) ? p : q, hi = lo === p ? q : p;
    if (Math.abs(u(r) - u(lo)) < EPS_U) continue;
    top[lo] = Math.max(top[lo], v(hi));
    if (u(r) < u(lo)) {
      segA.push(r); segB.push(lo); bottom.push(Math.max(v(r), v(lo)));
      quads.add(r * nv + hi);
    } else halves.push(lo, r);
  }
  for (let i = 0; i < halves.length; i += 2) {
    const a = halves[i], b = halves[i + 1];
    if (quads.has(a * nv + b)) continue;
    top[b] = Math.max(top[b], uv[b * 2 + 1]);
    segA.push(a); segB.push(b); bottom.push(Math.max(uv[a * 2 + 1], uv[b * 2 + 1]));
  }
  // Successor: the quad that starts where this one ends (same building, same u, same point). The baker emits a
  // ring's quads in order, so the next quad is tried first; otherwise a numeric point key finds it.
  const n = segA.length;
  const same = (i: number, j: number) => bid[i] === bid[j] && (!zone || zone[i] === zone[j]) && Math.abs(uv[i * 2] - uv[j * 2]) < EPS_U
    && Math.abs(pos[i * 3] - pos[j * 3]) < 0.005 && Math.abs(pos[i * 3 + 2] - pos[j * 3 + 2]) < 0.005;
  const pkey = (i: number) => (Math.round(pos[i * 3] * 100) + 524288) * 2097152 + (Math.round(pos[i * 3 + 2] * 100) + 524288);
  const level = (s: number, k: number) => Math.abs(bottom[s] - bottom[k]) < 0.3;
  let startOf: Map<number, number> | null = null;
  let chain: Int32Array | null = null;
  const next = new Int32Array(n).fill(-1);
  for (let s = 0; s < n; s++) {
    if (s + 1 < n && level(s, s + 1) && same(segB[s], segA[s + 1])) { next[s] = s + 1; continue; }
    if (!startOf) {
      startOf = new Map();
      chain = new Int32Array(n).fill(-1);
      for (let k = n - 1; k >= 0; k--) {
        const key = pkey(segA[k]);
        const prev = startOf.get(key);
        if (prev !== undefined) chain[k] = prev;
        startOf.set(key, k);
      }
    }
    for (let k = startOf.get(pkey(segB[s])) ?? -1; k >= 0; k = chain![k]) {
      if (k !== s && level(s, k) && same(segB[s], segA[k])) { next[s] = k; break; }
    }
  }
  return { segA, segB, top, next, bottom };
}

/** A baked wall quad: from a to b (world xz) with its outward normal, where it starts and how high it reaches at a and b (m above the base). */
export interface WallQuad { bid: number; zone: number; ax: number; az: number; bx: number; bz: number; nx: number; nz: number; bottom: number; topA: number; topB: number }

/** The walls that stand on a lower roof (a zone against a lower zone of its building). */
export function raisedWalls(buildings: readonly Building[], chunk: MeshChunk): WallQuad[] {
  if (!chunk.zone) return [];
  const { segA, segB, top, bottom } = wallSegments(buildings, chunk);
  const { position: p, normal: n, bid, zone } = chunk;
  const out: WallQuad[] = [];
  for (let s = 0; s < segA.length; s++) {
    if (bottom[s] <= RAISED) continue;
    const a = segA[s], b = segB[s];
    out.push({
      bid: bid[a], zone: zone[a], ax: p[a * 3], az: p[a * 3 + 2], bx: p[b * 3], bz: p[b * 3 + 2], nx: n[a * 3], nz: n[a * 3 + 2],
      bottom: bottom[s], topA: Math.max(top[a], bottom[s]), topB: Math.max(top[b], bottom[s]),
    });
  }
  return out;
}

/**
 * Straight wall runs of every non-landmark building in a chunk. Wall quads come from the pipeline as
 * a-b-top(b)-top(a) with v = 0 along the bottom edge, so each quad contributes one bottom segment; segments
 * that continue each other (same u and point) with the same outward normal and on one line are merged.
 */
export function extractWalls(buildings: readonly Building[], chunk: MeshChunk, into?: ShellWalls): ShellWalls {
  const out: ShellWalls = into ?? { runs: new Map(), parapetTop: new Map() };
  const { uv, part, bid, position: pos, normal: nor, zone } = chunk;
  const nv = pos.length / 3;
  for (let v = 0; v < nv; v++) {
    if (part[v] !== PART.trim) continue;
    if (buildings[bid[v]]?.landmark) continue;
    const y = pos[v * 3 + 1], k = zoneKey(bid[v], zone?.[v]);
    if (y > (out.parapetTop.get(k) ?? -Infinity)) out.parapetTop.set(k, y);
  }
  const { segA, segB, top, next, bottom } = wallSegments(buildings, chunk);
  const n = segA.length;
  const link = new Int32Array(n).fill(-1);
  const hasPrev = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    const nx = next[s];
    if (nx < 0) continue;
    const a = segA[s], c = segA[nx];
    if (nor[a * 3] * nor[c * 3] + nor[a * 3 + 2] * nor[c * 3 + 2] < 0.9994) continue;
    link[s] = nx;
    hasPrev[nx] = 1;
  }
  const visited = new Uint8Array(n);
  const emit = (first: number, last: number, minTop: number, level: boolean, bot: number) => {
    const a = segA[first], b = segB[last];
    const ax = pos[a * 3], az = pos[a * 3 + 2], bx = pos[b * 3], bz = pos[b * 3 + 2];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.05) return;
    const nx = nor[a * 3], nz = nor[a * 3 + 2];
    const nl = Math.hypot(nx, nz) || 1;
    const run: WallRun = {
      bid: bid[a], x0: ax, z0: az, dx: (bx - ax) / len, dz: (bz - az) / len, nx: nx / nl, nz: nz / nl,
      yaw: Math.atan2(nx / nl, nz / nl), u0: uv[a * 2], u1: uv[b * 2], top: minTop, level, zone: zone?.[a] ?? 0, bottom: bot,
    };
    let list = out.runs.get(run.bid);
    if (!list) { list = []; out.runs.set(run.bid, list); }
    list.push(run);
  };
  const walk = (s0: number) => {
    let first = s0, cur = s0;
    visited[s0] = 1;
    const b = buildings[bid[segA[s0]]];
    const wh = Math.max(0.5, (b.zones?.[zone?.[segA[s0]] ?? 0] ?? b).eave - b.base);
    let bot = bottom[s0];
    let minTop = Math.min(top[segA[s0]], top[segB[s0]]);
    let level = Math.abs(top[segA[s0]] - wh) < 0.05 && Math.abs(top[segB[s0]] - wh) < 0.05;
    let ox = pos[segA[s0] * 3], oz = pos[segA[s0] * 3 + 2];
    let ddx = pos[segB[s0] * 3] - ox, ddz = pos[segB[s0] * 3 + 2] - oz;
    let dl = Math.hypot(ddx, ddz) || 1;
    ddx /= dl; ddz /= dl;
    while (link[cur] >= 0 && !visited[link[cur]]) {
      const nx = link[cur];
      visited[nx] = 1;
      const ex = pos[segB[nx] * 3] - ox, ez = pos[segB[nx] * 3 + 2] - oz;
      const dev = Math.abs(ex * ddz - ez * ddx);
      const ta = top[segA[nx]], tb = top[segB[nx]];
      if (dev < 0.02) {
        minTop = Math.min(minTop, ta, tb);
        bot = Math.max(bot, bottom[nx]);
        level = level && Math.abs(ta - wh) < 0.05 && Math.abs(tb - wh) < 0.05;
      } else {
        emit(first, cur, minTop, level, bot);
        first = nx;
        bot = bottom[nx];
        minTop = Math.min(ta, tb);
        level = Math.abs(ta - wh) < 0.05 && Math.abs(tb - wh) < 0.05;
        ox = pos[segA[nx] * 3]; oz = pos[segA[nx] * 3 + 2];
        ddx = pos[segB[nx] * 3] - ox; ddz = pos[segB[nx] * 3 + 2] - oz;
        dl = Math.hypot(ddx, ddz) || 1;
        ddx /= dl; ddz /= dl;
      }
      cur = nx;
    }
    emit(first, cur, minTop, level, bot);
  };
  for (let s = 0; s < n; s++) if (!hasPrev[s] && !visited[s]) walk(s);
  for (let s = 0; s < n; s++) if (!visited[s]) walk(s);
  return out;
}


/**
 * Per vertex of a chunk: the u range (start, end) of the wall stretch it belongs to and where its wall starts (m above
 * the base, 0 at the ground), for the facade shader, which leaves out windows that would wrap round a corner or stand
 * in a lower roof. Stretches follow gentle bends (up to ~25° between
 * neighbouring quads, so curved walls keep their windows) and break at corners and at the ring's u seam.
 * Vertices that are not walls get zeros ("no range": the shader then keeps every window); walls of plant rooms on a
 * roof get a range no window fits in.
 */
export function wallRunRanges(buildings: readonly Building[], chunk: MeshChunk, turnCos = 0.9): Float32Array {
  const { index: idx, uv, part, normal: nor, bid, zone } = chunk;
  const nv = chunk.position.length / 3;
  const out = new Float32Array(nv * 3);
  const { segA, segB, next, bottom } = wallSegments(buildings, chunk);
  const n = segA.length;
  const prev = new Int32Array(n).fill(-1);
  for (let s = 0; s < n; s++) {
    const nx = next[s];
    if (nx < 0) continue;
    const a = segA[s], c = segA[nx];
    if (nor[a * 3] * nor[c * 3] + nor[a * 3 + 2] * nor[c * 3 + 2] < turnCos) next[s] = -1;
    else prev[nx] = s;
  }
  // Range of each segment's stretch: walk to its first and last segment (chains are short).
  const lo = new Float32Array(n), hi = new Float32Array(n);
  const done = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (done[s]) continue;
    let first = s, guard = 0;
    while (prev[first] >= 0 && prev[first] !== s && guard++ < n) first = prev[first];
    const chain: number[] = [];
    let cur = first;
    guard = 0;
    do { chain.push(cur); cur = next[cur]; } while (cur >= 0 && cur !== first && guard++ < n);
    const u0 = uv[segA[first] * 2], u1 = uv[segB[chain[chain.length - 1]] * 2];
    for (const c of chain) { lo[c] = u0; hi[c] = u1; done[c] = 1; }
  }
  // Each quad's vertices take its segment's range: bottom pair first, then the tops beside them.
  const segOf = new Int32Array(nv).fill(-1);
  for (let s = 0; s < n; s++) { segOf[segA[s]] = s; segOf[segB[s]] = s; }
  for (let pass = 0; pass < 2; pass++) {
    for (let t = 0; t < idx.length; t += 3) {
      if (part[idx[t]] !== PART.wall) continue;
      let s = -1;
      for (let k = 0; k < 3; k++) { const i = idx[t + k]; if (uv[i * 2 + 1] < EPS_V && segOf[i] >= 0) { s = segOf[i]; break; } }
      if (s < 0) for (let k = 0; k < 3; k++) { const i = idx[t + k]; if (segOf[i] >= 0) { s = segOf[i]; break; } }
      if (s < 0) continue;
      for (let k = 0; k < 3; k++) { const i = idx[t + k]; if (segOf[i] < 0) segOf[i] = s; }
    }
  }
  for (let v = 0; v < nv; v++) {
    const blank = part[v] === PART.wall && !!zone && !!buildings[bid[v]]?.zones?.[zone[v]]?.blank;
    const s = segOf[v];
    if (s >= 0) {
      out[v * 3] = lo[s];
      out[v * 3 + 1] = hi[s];
      out[v * 3 + 2] = bottom[s] > RAISED ? bottom[s] : 0;
    }
    if (blank) { out[v * 3] = -2; out[v * 3 + 1] = -1; }
  }
  return out;
}

/** World point on a run at (u, v above the base) pushed `out` metres in front of the wall. */
export function runPoint(r: WallRun, u: number, out = 0): [number, number] {
  const t = u - r.u0;
  return [r.x0 + r.dx * t + r.nx * out, r.z0 + r.dz * t + r.nz * out];
}

// ------------------------------------------------------------------------------------------------
// Windows.

export interface WindowCell {
  col: number;
  floor: number;
  /** Centre along the wall and width (m). */
  uc: number;
  w: number;
  /** Sill and head, m above the base. */
  v0: number;
  v1: number;
}

/**
 * The shader's painted windows on a run whose opening (plus `margin` either side) lies wholly inside it;
 * windows that straddle a corner keep only their paint.
 */
export function runWindows(r: WallRun, p: FacadeParams, margin: number, out: WindowCell[] = []): WindowCell[] {
  const st = p.style;
  const hw = st.ww * 0.5, bay = p.bay;
  const c0 = Math.max(0, Math.floor(r.u0 / bay) - 1), c1 = Math.floor(r.u1 / bay) + 1;
  const from = sillFrom(bottomOf(r));
  for (let col = c0; col <= c1; col++) {
    const uL = (col + 0.5 - hw) * bay, uR = (col + 0.5 + hw) * bay;
    if (uL - margin < r.u0 || uR + margin > r.u1) continue;
    if (!p.look && blankColumn(p.mat, col, p.seed)) continue;
    for (const f of p.floors) {
      if (f.v1 > r.top - 0.05 || f.v0 < from) continue;
      out.push({ col, floor: f.floor, uc: (col + 0.5) * bay, w: uR - uL, v0: f.v0, v1: f.v1 });
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------
// Doors.

export interface DoorSpec {
  run: WallRun;
  /** Centre along the wall, leaf width and height (m). */
  u: number;
  w: number;
  h: number;
  /** Threshold height above the wall base, and how many steps lead up to it. */
  sill: number;
  steps: number;
  main: boolean;
  /** Side frame width (m). */
  frame: number;
  /** The painted window the door stands over (its frame pieces are left out), or null. */
  covers: WindowCell | null;
}

/** Share of the painted blocks of no known type that have mouldings (buildings.ts uses it too). */
export const CLASSIC_SHARE = 0.34;

export const RISER = 0.16;
/** Door frame width per class. */
const DOOR_FRAME: readonly number[] = [0.34, 0.2, 0.22, 0.12, 0.08, 0.13, 0.12];

const overlaps = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;

/** Lowest a door leaf may be (m). */
const DOOR_MIN_H = 2.05;

/**
 * Fits a door near `uWant` on a run: centred on a window column or on the pier between two, never cutting
 * a painted window except the one it stands over (then it is widened and raised to hide it). A main door that
 * does not fit falls back to a single one; doors stop under the next window up (low floors, sloping ground).
 * `groundV(u)`: ground height in front of the wall at u, metres above the wall base.
 */
export function placeDoor(r: WallRun, uWant: number, p: FacadeParams, main: boolean, groundV: (u: number) => number): DoorSpec | null {
  const bay = p.bay;
  const wins = runWindows(r, p, 0);
  const cands: number[] = [];
  const k0 = Math.floor(uWant / bay);
  for (let k = k0 - 3; k <= k0 + 3; k++) cands.push((k + 0.5) * bay, k * bay);
  cands.sort((a, b) => Math.abs(a - uWant) - Math.abs(b - uWant));
  const sizes: [number, number, boolean][] = main ? [[1.9, 2.9, true], [1.05, 2.35, false]] : [[1.05, 2.35, false]];
  for (const c of cands) {
    for (const [baseW, baseH, big] of sizes) {
      const frame = DOOR_FRAME[p.mat] * (big ? 1.15 : 1);
      const steps = big ? 2 : 1;
      const sill = Math.max(0, groundV(c)) + steps * RISER;
      // Windows beside the opening that reach above the threshold.
      const beside = (ww: number) => wins.filter((wn) => wn.v1 > sill + 0.05
        && overlaps(c - ww / 2 - frame, c + ww / 2 + frame, wn.uc - wn.w / 2, wn.uc + wn.w / 2));
      let w = baseW, h = baseH;
      let covers: WindowCell | null = null;
      let hit = beside(w);
      const cut = hit.filter((wn) => wn.v0 < sill + DOOR_MIN_H + frame);
      if (cut.length > 1) continue;
      if (cut.length === 1) {
        if (Math.abs(cut[0].uc - c) > 0.01) continue;
        covers = cut[0];
        w = Math.max(w, covers.w + 0.14);
        h = Math.max(h, covers.v1 + 0.1 - sill);
        hit = beside(w);
        if (hit.some((wn) => wn !== covers && wn.v0 < covers!.v1 + frame + 0.15)) continue;
      }
      // Stop under the next window up and under the eave.
      let hMax = r.top - 0.3 - sill - frame;
      for (const wn of hit) if (wn !== covers) hMax = Math.min(hMax, wn.v0 - sill - frame - 0.06);
      if (covers ? h > hMax : (h = Math.min(h, hMax)) < DOOR_MIN_H) continue;
      if (w > 3.6) continue;
      const reach = w / 2 + frame + 0.2;
      if (c - reach < r.u0 || c + reach > r.u1) continue;
      return { run: r, u: c, w, h, sill, steps, main: big, frame, covers };
    }
  }
  return null;
}

/** Spatial grid of path and road segments (for doors that face the nearest path). */
export class SegmentGrid {
  private cells = new Map<number, number[]>();
  private seg: number[] = [];
  private half: number[] = [];
  constructor(lines: readonly { points: readonly [number, number][]; width?: number }[], private cell = 40) {
    for (const l of lines) {
      for (let i = 1; i < l.points.length; i++) {
        const [ax, az] = l.points[i - 1], [bx, bz] = l.points[i];
        const id = this.seg.length / 4;
        this.seg.push(ax, az, bx, bz);
        this.half.push((l.width ?? 0) / 2);
        const i0 = Math.floor(Math.min(ax, bx) / cell), i1 = Math.floor(Math.max(ax, bx) / cell);
        const j0 = Math.floor(Math.min(az, bz) / cell), j1 = Math.floor(Math.max(az, bz) / cell);
        if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) continue;
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
          const k = (i + 32768) * 65536 + (j + 32768);
          let c = this.cells.get(k);
          if (!c) { c = []; this.cells.set(k, c); }
          c.push(id);
        }
      }
    }
  }

  /** Distance from (x, z) to the nearest path or road edge within `radius` (Infinity if none). */
  nearest(x: number, z: number, radius: number): number {
    const c = this.cell, s = this.seg;
    let best = Infinity;
    const i0 = Math.floor((x - radius) / c), i1 = Math.floor((x + radius) / c);
    const j0 = Math.floor((z - radius) / c), j1 = Math.floor((z + radius) / c);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const list = this.cells.get((i + 32768) * 65536 + (j + 32768));
      if (!list) continue;
      for (const id of list) {
        const ax = s[id * 4], az = s[id * 4 + 1], bx = s[id * 4 + 2], bz = s[id * 4 + 3];
        const dx = bx - ax, dz = bz - az;
        const l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const d = Math.max(0, Math.hypot(x - ax - dx * t, z - az - dz * t) - this.half[id]);
        if (d < best) best = d;
      }
    }
    return best <= radius ? best : Infinity;
  }
}

/** Run nearest to an entrance point (within 3 m), and the entrance's position along it. */
export function runForEntrance(runs: readonly WallRun[], e: Pick<Entrance, 'x' | 'z'>): { run: WallRun; u: number } | null {
  let best: { run: WallRun; u: number } | null = null, bestD = 3;
  for (const r of runs) {
    const t = (e.x - r.x0) * r.dx + (e.z - r.z0) * r.dz;
    const len = r.u1 - r.u0;
    const tc = Math.max(0, Math.min(len, t));
    const d = Math.hypot(e.x - r.x0 - r.dx * tc, e.z - r.z0 - r.dz * tc) + Math.max(0, -t, t - len);
    if (d < bestD) { bestD = d; best = { run: r, u: r.u0 + tc }; }
  }
  return best;
}

/**
 * Where a building without mapped entrances gets its doors: the run (and spot along it) whose outside faces
 * the nearest path, skipping spots that open into another building. Big buildings get a second, side door.
 */
export function chooseDoorSpots(runs: readonly WallRun[], paths: SegmentGrid, blocked: (x: number, z: number) => boolean,
  perimeter: number): { run: WallRun; u: number; main: boolean }[] {
  type Spot = { run: WallRun; u: number; d: number };
  const spots: Spot[] = [];
  for (const r of runs) {
    const len = r.u1 - r.u0;
    if (len < 2.8) continue;
    const n = Math.max(1, Math.floor(len / 3));
    let best: Spot | null = null;
    for (let i = 0; i < n; i++) {
      const u = r.u0 + (len * (i + 0.5)) / n;
      const [qx, qz] = runPoint(r, u, 2.5);
      if (blocked(qx, qz)) continue;
      const d = paths.nearest(qx, qz, 80) + 0.01 * Math.abs(i + 0.5 - n / 2);
      if (!best || d < best.d) best = { run: r, u, d };
    }
    if (best) spots.push(best);
  }
  if (!spots.length) return [];
  spots.sort((a, b) => a.d - b.d || (b.run.u1 - b.run.u0) - (a.run.u1 - a.run.u0));
  const out = [{ run: spots[0].run, u: spots[0].u, main: true }];
  if (perimeter > 140) {
    const m = spots[0].run;
    const side = spots.find((s) => s.d < 40 && m.nx * s.run.nx + m.nz * s.run.nz < 0.5);
    if (side) out.push({ run: side.run, u: side.u, main: false });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------
// Pieces.

/**
 * Floats per piece: centre xyz, code (band * 8 + surface) | size xyz (along the wall, up, out of the wall),
 * frame-ring bar width | colour rgb (linear), yaw.
 */
export const STRIDE = 12;
/** Distance bands: thin frames and mullions; trims, surrounds and doors; ledges, cornices, steps and roofs. */
export const BAND = { frame: 0, trim: 1, run: 2 } as const;
/** Surface kinds (roughness/metalness/glow in the shader). */
export const SURF = { stone: 0, paint: 1, metal: 2, glass: 3, litGlass: 4, lamp: 5 } as const;

/**
 * Piece layers: which mesh draws them and in which band. Boxes of the two near bands, frame rings of the two
 * near bands, and the far boxes (the only layer that casts shadows: cornices, ledges, copings, steps, canopies).
 */
export const LAYERS: readonly { band: number; mesh: number }[] = [
  { band: BAND.frame, mesh: 0 },
  { band: BAND.trim, mesh: 0 },
  { band: BAND.frame, mesh: 1 },
  { band: BAND.trim, mesh: 1 },
  { band: BAND.run, mesh: 2 },
];
/** Triangles per instance of each mesh: unit box, frame ring (no back faces), box. */
export const MESH_TRIS: readonly number[] = [12, 24, 12];

export class PieceList {
  data: Float32Array;
  n = 0;
  constructor(cap = 64) { this.data = new Float32Array(cap * STRIDE); }
  push(x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number, code: number, c: RGB, bar = 0): void {
    if (!(sx > 0.001 && sy > 0.001 && sz > 0.001)) return;
    if ((this.n + 1) * STRIDE > this.data.length) {
      const d = new Float32Array(this.data.length * 2);
      d.set(this.data);
      this.data = d;
    }
    const d = this.data, o = this.n++ * STRIDE;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = code;
    d[o + 4] = sx; d[o + 5] = sy; d[o + 6] = sz; d[o + 7] = bar;
    d[o + 8] = c[0]; d[o + 9] = c[1]; d[o + 10] = c[2]; d[o + 11] = yaw;
  }
  view(): Float32Array { return this.data.subarray(0, this.n * STRIDE); }
}

export type RGB = readonly [number, number, number];
const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const mixC = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Linear colours (the facade shader's frame/trim colours where pieces stand over its paint).
const FRAME_DARK: RGB = [0.16, 0.17, 0.18];
const PALE_STONE: RGB = [0.62, 0.58, 0.52];
const STUCCO_TRIM: RGB = [0.78, 0.76, 0.72];
const ALUMINIUM: RGB = [0.5, 0.51, 0.52];
const DOOR_WOOD: RGB = [0.1, 0.058, 0.032];
const DOOR_GREEN: RGB = [0.035, 0.07, 0.05];
const GLASS: RGB = [0.025, 0.032, 0.04];
const LIT_GLASS: RGB = [0.05, 0.045, 0.035];
const STEP_CONCRETE: RGB = [0.36, 0.35, 0.33];
const WOOD_WHITE: RGB = [0.78, 0.76, 0.7];
const WOOD_DARK: RGB = [0.13, 0.085, 0.05];
const WOOD_GREEN: RGB = [0.12, 0.16, 0.12];
const EAVE_WOOD: RGB = [0.11, 0.07, 0.04];
const LAMP: RGB = [0.8, 0.78, 0.72]; // frosted glass by day (the night glow is set in the shader)

/** What the piece builder needs to know about one building. */
export interface BuildingStyle {
  b: Building;
  p: FacadeParams;
  /** Linear wall colour (as the shell is painted). */
  wall: RGB;
  /** Parapet height above the eave (0 = none). */
  parapet: number;
  /** Residential house kit (houses.ts): porch, bay window, chimney, trim colour; apartment balconies. */
  house?: HousePlan;
  /** A further mass of a house: its trim colours only. */
  plain?: boolean;
  /** The house roof is the baked one (no soffits of its own). */
  bakedRoof?: boolean;
}

const hashS = (seed: number, k: number) => {
  const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

export function splitSpan(a: number, b: number, holes: readonly (readonly [number, number])[]): [number, number][] {
  let spans: [number, number][] = [[a, b]];
  for (const [h0, h1] of holes) {
    const next: [number, number][] = [];
    for (const [s0, s1] of spans) {
      if (h1 <= s0 || h0 >= s1) { next.push([s0, s1]); continue; }
      if (h0 > s0) next.push([s0, h0]);
      if (h1 < s1) next.push([h1, s1]);
    }
    spans = next;
  }
  return spans.filter(([s0, s1]) => s1 - s0 > 0.05);
}

/** Pieces of one building, per layer (see LAYERS). */
export interface BuildingPieces {
  /** Per layer; buildings of several masses add up the pieces of each zone. */
  layers: PieceList[];
  doors: DoorSpec[];
  /** Windows that got frames. */
  windows: number;
}

export interface PieceContext {
  /** Ground height (world y) at (x, z). */
  heightAt(x: number, z: number): number;
}

const isHouse = (s: BuildingStyle) => !!s.house && s.house.kind !== 'apartment';

/** Builds every detail piece of a building. `doorSpots`: where its doors go (mapped entrances or chosen spots). */
export function buildingPieces(s: BuildingStyle, runs: readonly WallRun[], doorSpots: readonly { run: WallRun; u: number; main: boolean }[],
  ctx: PieceContext, shopHoles?: ReadonlyMap<WallRun, readonly ShopHole[]>, into?: BuildingPieces): BuildingPieces {
  const { b, p } = s;
  const base = b.base;
  const layers = into?.layers ?? LAYERS.map(() => new PieceList(32));
  const mat = p.mat;
  const st = p.style;
  const seed = p.seed;
  const wall = s.wall;

  // A box on a run: centred at u, spanning v0..v1 above the base, from `o0` to `o1` metres in front of the wall.
  const box = (band: number, r: WallRun, u: number, v0: number, v1: number, w: number, o0: number, o1: number, c: RGB, surf: number) => {
    if (bottomOf(r) > RAISED) { // nothing below the roof this wall stands on
      if (v1 < bottomOf(r) + 0.02) return;
      v0 = Math.max(v0, bottomOf(r) - 0.02);
    }
    const t = u - r.u0, o = (o0 + o1) / 2;
    const li = band === BAND.frame ? 0 : band === BAND.trim ? 1 : 4;
    layers[li].push(r.x0 + r.dx * t + r.nx * o, base + (v0 + v1) / 2, r.z0 + r.dz * t + r.nz * o, r.yaw, w, v1 - v0, o1 - o0, band * 8 + surf, c);
  };
  // A frame ring (four bars of width `bar`) round the opening [u - w/2, u + w/2] x [v0, v1].
  const ring = (band: number, r: WallRun, u: number, v0: number, v1: number, w: number, bar: number, o0: number, o1: number, c: RGB, surf: number) => {
    const t = u - r.u0, o = (o0 + o1) / 2;
    layers[band === BAND.frame ? 2 : 3].push(r.x0 + r.dx * t + r.nx * o, base + (v0 + v1) / 2, r.z0 + r.dz * t + r.nz * o, r.yaw,
      w + 2 * bar, v1 - v0 + 2 * bar, o1 - o0, band * 8 + surf, c, bar);
  };
  const IN = -0.03; // pieces start a little inside the wall, so slight wall bends never show a gap

  // Shop fronts (shopfronts.ts) own the ground floor where they stand: no doors, frames or ledges there.
  const shopsOn = (r: WallRun) => shopHoles?.get(r) ?? [];
  // Doors first: windows they stand over lose their frames, ledges break around them.
  const doors: DoorSpec[] = [];
  for (const spot of doorSpots) {
    const r = spot.run;
    if (shopsOn(r).some((h) => spot.u > h.u0 - 1.5 && spot.u < h.u1 + 1.5)) continue;
    const porch = isHouse(s) ? s.house!.porch : null;
    // A house door opens onto its porch deck (houses.ts planned the same door with this ground).
    const gv = porch ? () => porch.deck - RISER : (u: number) => { const [x, z] = runPoint(r, u, 0.8); return ctx.heightAt(x, z) - base; };
    const d = placeDoor(r, spot.u, p, spot.main, gv);
    if (!d) continue;
    if (doors.some((o) => o.run === r && Math.abs(o.u - d.u) < (o.w + d.w) / 2 + 1)) continue;
    doors.push(d);
  }
  const doorHoles = (r: WallRun, v0: number, v1: number): [number, number][] => [
    ...doors.filter((d) => d.run === r && overlaps(v0, v1, d.sill - 0.6, d.sill + d.h + d.frame + 0.5))
      .map((d): [number, number] => [d.u - d.w / 2 - d.frame - 0.08, d.u + d.w / 2 + d.frame + 0.08]),
    ...shopsOn(r).filter((h) => v0 < h.top + 0.1).map((h): [number, number] => [h.u0 - 0.05, h.u1 + 0.05]),
  ];

  // Per-class trim choices (seeded, stable per building).
  const look = p.look;
  const lookTrim: RGB = look ? linearRGB(look.trim) : PALE_STONE;
  const lookMetal = !!look && mat === MAT.modern;
  const stoneTrim = hashS(seed, 1) < 0.5; // brick: pale stone vs brick soldier course
  // Painted blocks nothing more is known of: about a third have the mouldings of the 1900s-20s (string course, cornice on
  // brackets, casings on half of those), the others plain walls under a thin coping. The shader draws them by the same rule.
  const moulded = fract32(f32(seed * f32(3.9))) < f32(CLASSIC_SHARE);
  const stuccoTrim = moulded && fract32(f32(seed * f32(5.3))) >= 0.5; // the shader paints trim round these windows
  const woodTrim: RGB = s.house && s.house.kind !== 'apartment' ? linearRGB(s.house.trim) : [WOOD_WHITE, WOOD_DARK, WOOD_GREEN, WOOD_WHITE][Math.floor(hashS(seed, 3) * 4)];
  // Concrete: tall blocks are finned (Evans, Barker), lower ones half the time.
  const finned = b.levels >= 6 || hashS(seed, 4) < 0.5;
  const stucco: RGB = scale(wall, 1.04);
  // Painted stucco blocks (shops, apartments): a trim colour for cornice, string course and casings — cream
  // on coloured or darker walls, a deeper shade of the wall (or a dark green / oxblood) on pale ones.
  const painted = (mat === MAT.stucco || mat === MAT.generic) && !isHouse(s) && !b.landmark && !look;
  const lum = wall[0] * 0.2126 + wall[1] * 0.7152 + wall[2] * 0.0722;
  const accent: RGB = lum < 0.42 ? mixC(wall, [0.72, 0.68, 0.6], 0.8)
    : hashS(seed, 12) < 0.55 ? scale(wall, 0.62) : hashS(seed, 13) < 0.5 ? [0.09, 0.16, 0.12] : [0.24, 0.07, 0.06];
  const anyShop = runs.some((r) => shopsOn(r).length > 0);

  let windows = 0;
  const cells: WindowCell[] = [];
  for (const r of runs) {
    const len = r.u1 - r.u0;
    // ---- windows
    cells.length = 0;
    runWindows(r, p, st.edge, cells);
    const covered = new Set(doors.filter((d) => d.run === r && d.covers).map((d) => d.covers!.col * 64 + d.covers!.floor));
    if (mat !== MAT.modern) {
      const sh = shopsOn(r);
      for (const c of cells) {
        if (covered.has(c.col * 64 + c.floor)) continue;
        if (sh.some((h) => c.v0 < h.top + 0.15 && overlaps(c.uc - c.w / 2 - 0.15, c.uc + c.w / 2 + 0.15, h.u0, h.u1))) continue;
        windows++;
        windowPieces(c, r);
      }
    }
    // ---- run-level pieces
    if (len < 0.4) continue;
    const ledge = (v0: number, v1: number, dep: number, c: RGB, surf: number = SURF.stone) => {
      // Ends run on by the ledge depth, so ledges close round outside corners (inside corners hide the overlap). Where
      // shop fronts or a described wall take the whole end, the bit past the corner goes too.
      for (const [s0, s1] of splitSpan(r.u0 - dep, r.u1 + dep, doorHoles(r, v0, v1))) {
        if (s1 > r.u0 + 0.02 && s0 < r.u1 - 0.02) box(BAND.run, r, (s0 + s1) / 2, v0, v1, s1 - s0, IN, dep, c, surf);
      }
    };
    const wh = p.wh;
    if (look) { lookRun(r, cells, ledge); continue; }
    // Base course / water table at the top of the plinth.
    if (mat === MAT.granite) ledge(st.plinth - 0.24, st.plinth, 0.11, scale(wall, 1.02));
    else if (mat === MAT.brick) ledge(st.plinth - 0.1, st.plinth, 0.05, stoneTrim ? PALE_STONE : scale(wall, 0.85));
    else if (mat === MAT.concrete) ledge(st.plinth - 0.08, st.plinth, 0.04, scale(wall, 0.92));
    else if (mat === MAT.wood) ledge(0, st.plinth, 0.03, woodTrim, SURF.paint);
    // Floor ledges where the shader draws concrete slab bands.
    if (mat === MAT.concrete && cells.length) {
      for (let k = 1; k * p.fh < wh - st.corn - 0.2; k++) ledge(k * p.fh, k * p.fh + 0.1 * p.fh, 0.12, scale(wall, 1.05));
    }
    // Concrete fins on the piers between ribbon windows and at the ends of each wall, base course to cornice.
    if (mat === MAT.concrete && finned && cells.length) {
      const vLo = st.plinth, vHi = wh - 0.05;
      const fw = b.levels >= 6 ? 0.32 : 0.24, fd = b.levels >= 6 ? 0.55 : 0.42;
      const holes = doorHoles(r, vLo, vHi);
      const at: number[] = [r.u0 + fw / 2, r.u1 - fw / 2];
      for (let k = Math.ceil(r.u0 / p.bay); k * p.bay <= r.u1; k++) {
        const u = k * p.bay;
        if (u - fw < r.u0 || u + fw > r.u1) continue;
        if (cells.some((c) => Math.abs(c.uc - u) < p.bay * 0.6)) at.push(u);
      }
      for (const u of at) {
        if (holes.some(([h0, h1]) => u > h0 - fw && u < h1 + fw)) continue;
        if (cells.some((c) => Math.abs(c.uc - u) < c.w / 2 + fw / 2)) continue; // never across a window
        box(BAND.run, r, u, vLo, vHi, fw, IN, fd, scale(wall, 1.03), SURF.stone);
      }
    }
    // String course at the first floor line on painted and brick blocks of two floors or more (the shop
    // fascias do that job where there are shops).
    if (((painted && moulded) || (mat === MAT.brick && !b.name)) && p.wh > 1.6 * p.fh && !shopsOn(r).length && len > 2) {
      ledge(p.fh - 0.16, p.fh + 0.04, 0.08, painted ? accent : stoneTrim ? PALE_STONE : scale(wall, 0.85), painted ? SURF.paint : SURF.stone);
    }
    // Curtain-wall mullion grid.
    if (mat === MAT.modern && cells.length) curtainGrid(r, cells);
    // Cornice / eave / coping.
    if (r.level) {
      if (mat === MAT.granite) {
        const c = scale(wall, 1.06);
        ledge(wh - st.corn, wh - st.corn + 0.22, 0.1, c);
        ledge(wh - 0.58, wh - 0.16, 0.3, c);
        ledge(wh - 0.16, wh + 0.03, 0.62, scale(wall, 1.1));
        // Dentil course under the corona.
        for (let u = r.u0 + 0.2; u < r.u1 - 0.12; u += 0.34) box(BAND.trim, r, u, wh - 0.31, wh - 0.16, 0.16, 0.2, 0.44, c, SURF.stone);
      } else if (mat === MAT.brick) {
        ledge(wh - 0.36, wh - 0.22, 0.05, stoneTrim ? PALE_STONE : scale(wall, 0.9));
        ledge(wh - 0.22, wh, 0.13, stoneTrim ? PALE_STONE : scale(wall, 0.9));
      } else if (mat === MAT.concrete) {
        ledge(wh - st.corn, wh, 0.09, scale(wall, 1.06));
      } else if (isHouse(s) && !s.bakedRoof) {
        // The house roof (houses.ts) has its own soffits: a frieze board under them.
        ledge(wh - 0.3, wh, 0.035, woodTrim, SURF.paint);
      } else if (b.roof !== ROOF.flat) {
        // Eave soffit and fascia under the pitched roof.
        if (mat === MAT.wood) ledge(wh - 0.2, wh + 0.04, 0.68, EAVE_WOOD, SURF.paint);
        else ledge(wh - 0.14, wh + 0.04, 0.34, scale(stucco, 0.92), SURF.paint);
      } else if (painted && !moulded) {
        if (hashS(seed, 14) < 0.4) ledge(wh - 0.14, wh + 0.04, 0.06, accent, SURF.paint);
        else if (s.parapet <= 0) ledge(wh - 0.1, wh + 0.02, 0.04, scale(stucco, 0.86), SURF.metal);
      } else if (painted && p.wh > 1.6 * p.fh) {
        // A built-up cornice: frieze, bed moulding and a projecting corona, on brackets on the shop streets.
        ledge(wh - 0.4, wh - 0.18, 0.03, accent, SURF.paint);
        ledge(wh - 0.18, wh - 0.06, 0.15, accent, SURF.paint);
        ledge(wh - 0.06, wh + 0.12, 0.38, scale(accent, 1.04), SURF.paint);
        if (anyShop || hashS(seed, 14) < 0.4) {
          const n = Math.floor((len - 0.4) / 0.75);
          for (let k = 0; k <= n; k++) box(BAND.trim, r, r.u0 + 0.2 + ((len - 0.4) * k) / Math.max(1, n), wh - 0.36, wh - 0.06, 0.11, IN, 0.3, accent, SURF.paint);
        }
      } else if (s.parapet <= 0) {
        ledge(wh - 0.22, wh, 0.05, mat === MAT.modern ? ALUMINIUM : scale(stucco, 0.95), mat === MAT.modern ? SURF.metal : SURF.paint);
      }
      if (s.parapet > 0) {
        const cop: RGB = mat === MAT.modern ? ALUMINIUM : mat <= MAT.concrete ? scale(wall, 1.1) : hashS(seed, 5) < 0.5 ? [0.3, 0.31, 0.32] : scale(stucco, 1.04);
        const surf = mat === MAT.modern || (mat > MAT.concrete && cop[0] < 0.35) ? SURF.metal : SURF.stone;
        box(BAND.run, r, (r.u0 + r.u1) / 2, wh + s.parapet - 0.03, wh + s.parapet + 0.09, len + 0.12, -0.36, 0.06, cop, surf);
      }
    }
  }

  for (const d of doors) doorPieces(d);
  if (b.roof === ROOF.flat) roofPieces();
  // Fire escapes on about half of the unnamed brick blocks of three floors and up, and on some plastered ones of the same
  // age; the shop fronts hang their own on buildings with shops.
  const flats = s.house?.flats;
  if (!anyShop && !s.plain && b.levels <= 7) {
    if (flats) { if (hasFireEscape(flats, b.index, b.levels)) fireEscape(sideRuns(runs, flats.sides[0] ?? { x: 0, z: 0, nx: 0, nz: 0 })); }
    else if (!b.name && b.levels >= 3 && hashS(seed, 15) < (mat === MAT.brick ? 0.45 : painted && moulded && b.levels >= 4 ? 0.3 : 0)) fireEscape(runs);
  }
  if (s.house && !s.plain) {
    housePieces(s.house, s, runs, doors, {
      box,
      raw: (band, x, y, z, yaw, sx, sy, sz, c, surf) => layers[band === BAND.frame ? 0 : band === BAND.trim ? 1 : 4].push(x, y, z, yaw, sx, sy, sz, band * 8 + surf, c),
      layers,
      heightAt: ctx.heightAt,
      shops: shopsOn,
    });
  }

  if (into) { into.doors.push(...doors); into.windows += windows; return into; }
  return { layers, doors, windows };

  // ---------------------------------------------------------------------------------------------
  function fireEscape(where: readonly WallRun[]) {
    // On the longest level run, in front of a window column a third of the way along.
    let best: WallRun | null = null;
    for (const r of where) if (r.level && bottomOf(r) <= RAISED && r.u1 - r.u0 > 9 && (!best || r.u1 - r.u0 > best.u1 - best.u0)) best = r;
    if (!best) return;
    const r = best;
    const cs = runWindows(r, p, st.edge);
    if (!cs.length) return;
    const cols = [...new Set(cs.map((c) => c.uc))].sort((a, z) => a - z);
    const uc = cols[Math.floor(cols.length * (0.25 + 0.3 * hashS(seed, 16)))];
    const w = Math.min(3.6, Math.max(2.6, p.bay * 1.1)), dep = 1.15, steel: RGB = [0.045, 0.045, 0.05];
    const lo = uc - w / 2;
    if (lo < r.u0 + 0.2 || uc + w / 2 > r.u1 - 0.2) return;
    for (const f of p.floors) {
      if (f.floor < 1) continue;
      const y = f.v0 - 0.08; // the platform just under the sill
      if (y + 1.1 > r.top) break;
      box(BAND.run, r, uc, y - 0.06, y, w, IN, dep, steel, SURF.metal);
      // Rails: top and mid rails along the front and ends, balusters.
      box(BAND.trim, r, uc, y + 0.95, y + 1.0, w, dep - 0.04, dep, steel, SURF.metal);
      box(BAND.trim, r, uc, y + 0.45, y + 0.49, w, dep - 0.035, dep - 0.005, steel, SURF.metal);
      for (const e of [lo + 0.02, uc + w / 2 - 0.02]) box(BAND.trim, r, e, y, y + 1.0, 0.04, IN, dep, steel, SURF.metal);
      for (let k = 1; k < 8; k++) box(BAND.frame, r, lo + (w * k) / 8, y, y + 0.95, 0.02, dep - 0.03, dep - 0.01, steel, SURF.metal);
      // Stair down to the platform below (or a drop ladder over the street at the first floor): stepped treads.
      if (f.floor >= 2) {
        const rise = p.fh, n = 9, run = Math.min(w - 0.5, 2.5);
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n;
          box(BAND.trim, r, lo + 0.3 + run * t, y - rise + rise * t - 0.03, y - rise + rise * t, run / n + 0.04, 0.3, dep - 0.08, steel, SURF.metal);
        }
      } else {
        for (const e of [uc + w / 2 - 0.55, uc + w / 2 - 0.15]) box(BAND.trim, r, e, y - 2.2, y, 0.035, dep - 0.2, dep - 0.16, steel, SURF.metal);
        for (let k = 1; k < 7; k++) box(BAND.frame, r, uc + w / 2 - 0.35, y - (2.2 * k) / 7 - 0.015, y - (2.2 * k) / 7 + 0.015, 0.4, dep - 0.2, dep - 0.16, steel, SURF.metal);
      }
    }
  }

  /** Ledges, fins, cornice and coping of a curated look on one wall. */
  function lookRun(r: WallRun, cs: readonly WindowCell[], ledge: (v0: number, v1: number, dep: number, c: RGB, surf?: number) => void) {
    const k = look!, wh = p.wh, len = r.u1 - r.u0;
    const surf = lookMetal ? SURF.metal : SURF.stone;
    if (k.plinth > 0.9) ledge(k.plinth - 0.14, k.plinth, 0.07, linearRGB(k.base), SURF.stone);
    if (k.ledges && cs.length) for (let f = 1; f * p.fh < wh - k.corn - 0.3; f++) ledge(f * p.fh - 0.14, f * p.fh + 0.1, 0.1, lookTrim, surf);
    if (mat === MAT.modern && cs.length && look!.ww >= 0.85) curtainGrid(r, cs); // glass walls only, not punched windows
    if (k.fins > 0 && cs.length) {
      const vLo = Math.max(bottomOf(r), p.floors[0].floor > 0 ? p.floors[0].floor * p.fh - 0.1 : k.plinth), vHi = wh - 0.05, fw = 0.3;
      const holes = doorHoles(r, vLo, vHi);
      for (let n = Math.ceil(r.u0 / p.bay); n * p.bay <= r.u1; n++) {
        const u = n * p.bay;
        if (u - fw < r.u0 || u + fw > r.u1 || holes.some(([h0, h1]) => u > h0 - fw && u < h1 + fw)) continue;
        if (!cs.some((c) => Math.abs(c.uc - u) < p.bay * 0.6) || cs.some((c) => Math.abs(c.uc - u) < c.w / 2 + fw / 2)) continue;
        box(BAND.run, r, u, vLo, vHi, fw, IN, k.fins, lookTrim, surf);
      }
    }
    if (!r.level) return;
    if (k.cornice >= 2) {
      ledge(wh - k.corn, wh - k.corn + 0.2, 0.09, lookTrim, surf);
      ledge(wh - 0.5, wh - 0.16, 0.28, lookTrim, surf);
      ledge(wh - 0.16, wh + 0.03, 0.58, scale(lookTrim, 1.04), surf);
      if (k.cornice === 3) for (let u = r.u0 + 0.2; u < r.u1 - 0.12; u += 0.34) box(BAND.trim, r, u, wh - 0.31, wh - 0.16, 0.16, 0.2, 0.44, lookTrim, surf);
    } else if (k.cornice === 1) ledge(wh - k.corn, wh, 0.1, lookTrim, surf);
    if (s.parapet > 0) box(BAND.run, r, (r.u0 + r.u1) / 2, wh + s.parapet - 0.03, wh + s.parapet + 0.09, len + 0.12, -0.36, 0.06, k.cornice ? lookTrim : scale(wall, 1.05), surf);
    else if (b.roof !== ROOF.flat && k.cornice < 2) ledge(wh - 0.14, wh + 0.04, 0.5, scale(lookTrim, 0.8), SURF.paint);
  }

  function windowPieces(c: WindowCell, r: WallRun) {
    const { uc, w, v0, v1 } = c;
    if (look) {
      const surf = mat === MAT.wood || mat === MAT.modern ? SURF.paint : SURF.stone;
      if (look.surround >= 2) ring(BAND.trim, r, uc, v0, v1, w, 0.14, IN, look.surround === 3 ? 0.1 : 0.05, lookTrim, surf);
      if (look.surround >= 1) box(BAND.trim, r, uc, v0 - 0.15, v0 - 0.01, w + (look.surround >= 2 ? 0.5 : 0.2), IN, 0.14, lookTrim, surf);
      if (look.surround === 3) box(BAND.trim, r, uc, v1 + 0.14, v1 + 0.3, w + 0.6, IN, 0.2, scale(lookTrim, 1.03), surf);
      return;
    }
    // Sash frames, mullions and transoms are the shader's: they sit on the glass, behind the reveal it draws by
    // parallax. The pieces here are what stands at the wall face: casings, sills, lintels and hoods.
    switch (mat) {
      case MAT.granite: {
        // Stone architrave, projecting sill and a cornice hood (some with a keystone), bronze mullions.
        const a = 0.2, stone = scale(wall, 1.1);
        ring(BAND.trim, r, uc, v0, v1, w, a, IN, 0.11, stone, SURF.stone);
        box(BAND.trim, r, uc, v0 - 0.22, v0 - 0.02, w + 2 * a + 0.24, IN, 0.18, stone, SURF.stone);
        box(BAND.trim, r, uc, v1 + a, v1 + a + 0.16, w + 2 * a + 0.36, IN, 0.23, scale(wall, 1.12), SURF.stone);
        if (hashS(seed, 6) < 0.6) box(BAND.trim, r, uc, v1 - 0.02, v1 + a + 0.06, 0.3, IN, 0.12, stone, SURF.stone);
        break;
      }
      case MAT.brick: {
        // Sill (pale stone or a brick rowlock), lintel (stone or a soldier course).
        box(BAND.trim, r, uc, v0 - 0.12, v0, w + 0.24, IN, 0.09, stoneTrim ? PALE_STONE : scale(wall, 0.78), SURF.stone);
        box(BAND.trim, r, uc, v1, v1 + 0.05 * p.fh, w + 0.08 * p.bay, IN, 0.025, stoneTrim ? PALE_STONE : scale(wall, 0.8), SURF.stone);
        break;
      }
      case MAT.concrete: {
        // A precast sill where there are no fins.
        if (!finned) box(BAND.trim, r, uc, v0 - 0.08, v0, w + 0.1, IN, 0.1, scale(wall, 1.05), SURF.stone);
        break;
      }
      case MAT.stucco: {
        // Painted trim (where the shader paints it) and a stucco sill.
        if (stuccoTrim) ring(BAND.trim, r, uc, v0 - 0.04, v1 + 0.04, w + 0.08, 0.13, IN, 0.035, painted ? accent : mixC(wall, STUCCO_TRIM, 0.5), SURF.paint);
        box(BAND.trim, r, uc, v0 - 0.08, v0 - 0.01, w + 0.2, IN, 0.075, scale(stucco, 1.03), SURF.stone);
        break;
      }
      case MAT.wood: {
        // Wide painted casing with a head cap and sill, divided lights.
        ring(BAND.trim, r, uc, v0, v1, w, 0.1, IN, 0.04, woodTrim, SURF.paint);
        box(BAND.trim, r, uc, v1 + 0.1, v1 + 0.19, w + 0.4, IN, 0.08, woodTrim, SURF.paint);
        box(BAND.trim, r, uc, v0 - 0.12, v0 - 0.05, w + 0.32, IN, 0.08, woodTrim, SURF.paint);
        break;
      }
      default: {
        box(BAND.trim, r, uc, v0 - 0.08, v0 - 0.01, w + 0.18, IN, 0.07, scale(wall, 1.05), SURF.stone);
      }
    }
  }

  function curtainGrid(r: WallRun, cs: readonly WindowCell[]) {
    const c: RGB = look ? linearRGB(look.frame) : hashS(seed, 7) < 0.5 ? ALUMINIUM : FRAME_DARK;
    const fl = p.floors.filter((f) => f.v0 >= sillFrom(bottomOf(r)));
    if (!fl.length) return;
    const vLo = fl[0].v0 - 0.06, vHi = fl[fl.length - 1].v1 + 0.06;
    let uMin = Infinity, uMax = -Infinity;
    for (const w of cs) { uMin = Math.min(uMin, w.uc - w.w / 2); uMax = Math.max(uMax, w.uc + w.w / 2); }
    uMin = Math.max(r.u0, uMin - 0.1); uMax = Math.min(r.u1, uMax + 0.1);
    const doorsHere = doors.filter((d) => d.run === r);
    for (let k = Math.ceil(uMin / p.bay - 1e-6); k * p.bay <= uMax + 1e-6; k++) {
      const u = k * p.bay;
      let lo = vLo;
      for (const d of doorsHere) if (Math.abs(u - d.u) < d.w / 2 + d.frame + 0.1) lo = Math.max(lo, d.sill + d.h + d.frame + 0.05);
      for (const h of shopsOn(r)) if (u > h.u0 - 0.1 && u < h.u1 + 0.1) lo = Math.max(lo, h.top + 0.05);
      if (lo < vHi) box(BAND.trim, r, u, lo, vHi, 0.1, IN, 0.16, c, SURF.metal);
    }
    for (const f of fl) {
      for (const [v0, v1] of [[f.v0 - 0.06, f.v0 + 0.03], [f.v1 - 0.03, f.v1 + 0.06]]) {
        for (const [s0, s1] of splitSpan(uMin, uMax, doorHoles(r, v0, v1))) box(BAND.trim, r, (s0 + s1) / 2, v0, v1, s1 - s0, IN, 0.11, c, SURF.metal);
      }
    }
  }

  function doorPieces(d: DoorSpec) {
    const r = d.run, u = d.u, w = d.w, sill = d.sill, top = sill + d.h, fw = d.frame;
    const glassDoor = mat === MAT.modern || mat === MAT.concrete || (mat === MAT.stucco && hashS(seed, 8) < 0.45);
    const leafC: RGB = glassDoor ? GLASS : (mat === MAT.wood && hashS(seed, 9) < 0.4) ? DOOR_GREEN : DOOR_WOOD;
    const frameC: RGB = look ? (mat === MAT.modern ? linearRGB(look.frame) : lookTrim) : mat === MAT.granite ? scale(wall, 1.08) : mat === MAT.brick ? (stoneTrim ? PALE_STONE : scale(wall, 0.82))
      : mat === MAT.concrete ? scale(wall, 1.04) : mat === MAT.modern ? FRAME_DARK : mat === MAT.wood ? woodTrim : mixC(stucco, STUCCO_TRIM, 0.6);
    const frameS = mat === MAT.modern ? SURF.metal : mat <= MAT.concrete ? SURF.stone : SURF.paint;
    const fDep = mat === MAT.granite ? 0.16 : mat === MAT.concrete ? 0.18 : mat === MAT.brick ? 0.1 : 0.06;
    const transom = d.main && d.h >= 2.8;
    const leafTop = transom ? top - 0.62 : top;
    // Leaf (or glazed door), with a centre stile on double doors.
    box(BAND.trim, r, u, sill, leafTop, w, IN, 0.04, leafC, glassDoor ? (d.main ? SURF.litGlass : SURF.glass) : SURF.paint);
    if (glassDoor) {
      box(BAND.trim, r, u, sill, sill + 0.12, w, IN, 0.055, FRAME_DARK, SURF.metal);
      box(BAND.trim, r, u, sill + 1.02, sill + 1.08, w, IN, 0.055, FRAME_DARK, SURF.metal);
    } else if (w < 1.5) {
      box(BAND.trim, r, u, sill + d.h * 0.55, leafTop - 0.18, w * 0.56, IN, 0.05, LIT_GLASS, d.main ? SURF.litGlass : SURF.glass);
    }
    if (w >= 1.5) box(BAND.trim, r, u, sill, leafTop, 0.06, IN, 0.06, glassDoor ? FRAME_DARK : scale(leafC, 0.7), glassDoor ? SURF.metal : SURF.paint);
    if (transom) {
      box(BAND.trim, r, u, leafTop, leafTop + 0.08, w, IN, 0.06, frameC, frameS);
      box(BAND.trim, r, u, leafTop + 0.08, top, w, IN, 0.035, LIT_GLASS, SURF.litGlass);
      box(BAND.trim, r, u, leafTop + 0.08, top, 0.05, IN, 0.05, frameC, frameS);
    }
    // Frame / surround.
    box(BAND.trim, r, u - w / 2 - fw / 2, sill, top + fw, fw, IN, fDep, frameC, frameS);
    box(BAND.trim, r, u + w / 2 + fw / 2, sill, top + fw, fw, IN, fDep, frameC, frameS);
    box(BAND.trim, r, u, top, top + fw, w, IN, fDep, frameC, frameS);
    let over = top + fw;
    if (mat === MAT.granite || (mat === MAT.brick && d.main)) {
      box(BAND.trim, r, u, over, over + 0.24, w + 2 * fw + 0.42, IN, fDep + 0.14, scale(frameC, 1.03), SURF.stone);
      over += 0.24;
    } else if (mat === MAT.wood) {
      box(BAND.trim, r, u, over, over + 0.12, w + 2 * fw + 0.3, IN, 0.14, woodTrim, SURF.paint);
      over += 0.12;
    }
    // A house door stands on its porch (houses.ts builds the deck, steps, posts and porch light).
    if (isHouse(s) && s.house!.porch) return;
    // Steps up to the threshold, sunk into the ground below (far band: they are big, and cast shadows).
    const stepC: RGB = mat === MAT.granite ? scale(wall, 0.95) : STEP_CONCRETE;
    const land = d.main ? 1.1 : 0.75, tread = 0.34;
    const g = sill - d.steps * RISER;
    for (let k = 1; k <= d.steps; k++) {
      const dep = land + (d.steps - k) * tread;
      const sw = w + 2 * fw + (d.main ? 0.9 : 0.5) + (d.steps - k) * 0.4;
      box(BAND.run, r, u, g - 0.6, g + k * RISER, sw, IN, dep, stepC, SURF.stone);
    }
    // Canopy on modern and concrete buildings and on some apartment main doors; otherwise a lamp.
    const canopy = mat === MAT.modern || mat === MAT.concrete || (d.main && (mat === MAT.stucco || mat === MAT.generic) && (hashS(seed, 10) < 0.5 || s.house?.kind === 'apartment'));
    if (canopy && over + 0.6 < r.top - 0.3) {
      const cw = w + 2 * fw + (d.main ? 1.8 : 1.0);
      const cDep = d.main ? 2.2 : 1.3;
      const cc: RGB = mat === MAT.modern ? FRAME_DARK : mat === MAT.concrete ? scale(wall, 1.05) : scale(stucco, 0.95);
      box(BAND.run, r, u, over + 0.22, over + 0.4, cw, IN, cDep, cc, mat === MAT.modern ? SURF.metal : SURF.stone);
      box(BAND.trim, r, u, over + 0.19, over + 0.225, 0.5, cDep * 0.4, cDep * 0.4 + 0.5, LAMP, SURF.lamp);
    } else {
      const lv = sill + Math.min(2.1, d.h - 0.1);
      for (const side of d.main ? [-1, 1] : [1]) {
        const lu = u + side * (w / 2 + fw + 0.22);
        if (lu - 0.1 < r.u0 || lu + 0.1 > r.u1) continue;
        box(BAND.trim, r, lu, lv - 0.1, lv + 0.04, 0.1, IN, 0.08, FRAME_DARK, SURF.metal);
        box(BAND.trim, r, lu, lv + 0.04, lv + 0.3, 0.17, 0.03, 0.17, LAMP, SURF.lamp);
      }
    }
  }

  function roofPieces() {
    const fp = b.footprint;
    let area = 0, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0, j = fp.length - 1; i < fp.length; j = i++) {
      area += fp[j][0] * fp[i][1] - fp[i][0] * fp[j][1];
      minX = Math.min(minX, fp[i][0]); maxX = Math.max(maxX, fp[i][0]);
      minZ = Math.min(minZ, fp[i][1]); maxZ = Math.max(maxZ, fp[i][1]);
    }
    area = Math.abs(area) / 2;
    if (area < 60) return;
    const y = b.eave;
    const metal: RGB = [0.42, 0.43, 0.44];
    const far = layers[4];
    const code = BAND.run * 8 + SURF.metal;
    // Vents and pipes.
    const n = Math.min(6, 1 + Math.floor(area / 280));
    let placed = 0;
    for (let k = 0; k < 20 && placed < n; k++) {
      const x = minX + (maxX - minX) * hashS(seed, 20 + k), z = minZ + (maxZ - minZ) * hashS(seed, 40 + k);
      if (!pointInRing(x, z, fp) || distToRing(x, z, fp) < 1.4) continue;
      if (b.holes.some((h) => pointInRing(x, z, h) || distToRing(x, z, h) < 1.4)) continue;
      const yaw = hashS(seed, 80 + k) * Math.PI;
      if (hashS(seed, 60 + k) < 0.45) far.push(x, y + 0.4, z, yaw, 0.16, 0.8, 0.16, code, metal);
      else {
        far.push(x, y + 0.22, z, yaw, 0.62, 0.44, 0.62, code, scale(metal, 1.15));
        far.push(x, y + 0.5, z, yaw, 0.78, 0.08, 0.78, code, scale(metal, 1.15));
      }
      placed++;
    }
    // A guard rail along the longest open roof edge of some low flat roofs without a parapet.
    if (s.parapet <= 0 && area >= 80 && hashS(seed, 11) < 0.35) {
      let best: WallRun | null = null;
      for (const r of runs) if (r.level && (!best || r.u1 - r.u0 > best.u1 - best.u0)) best = r;
      if (best && best.u1 - best.u0 > 4) {
        const r = best, len = r.u1 - r.u0;
        const wh = p.wh, rail: RGB = [0.1, 0.105, 0.11];
        const np = Math.max(2, Math.round(len / 1.6) + 1);
        for (let i = 0; i < np; i++) {
          const u = r.u0 + 0.3 + ((len - 0.6) * i) / (np - 1);
          box(BAND.run, r, u, wh, wh + 1.05, 0.05, -0.33, -0.27, rail, SURF.metal);
        }
        box(BAND.run, r, (r.u0 + r.u1) / 2, wh + 1.0, wh + 1.06, len - 0.5, -0.34, -0.26, rail, SURF.metal);
        box(BAND.run, r, (r.u0 + r.u1) / 2, wh + 0.5, wh + 0.54, len - 0.5, -0.32, -0.28, rail, SURF.metal);
      }
    }
  }
}

export function pointInRing(x: number, z: number, ring: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function distToRing(x: number, z: number, ring: readonly (readonly [number, number])[]): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j], [bx, bz] = ring[i];
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

// ------------------------------------------------------------------------------------------------
// Distance selection.

/** Band radii (m) at full detail; tiers scale them. Pieces dither out over the last ~16% of their band. */
export const BAND_RADII: readonly [number, number, number] = [55, 105, 190];
/** Extra distance before a band lets go of a building it holds. */
export const BAND_HYST = 14;

/** Distance from a point to an axis-aligned box [minX, minY, minZ, maxX, maxY, maxZ]. */
export function distToBox(px: number, py: number, pz: number, b: ArrayLike<number>): number {
  const dx = Math.max(b[0] - px, 0, px - b[3]);
  const dy = Math.max(b[1] - py, 0, py - b[4]);
  const dz = Math.max(b[2] - pz, 0, pz - b[5]);
  return Math.hypot(dx, dy, dz);
}

/** Should a band hold a building at `dist`? Takes it inside the radius, keeps it until `hyst` past. */
export function bandWanted(dist: number, radius: number, held: boolean, hyst = BAND_HYST): boolean {
  return radius > 0 && (dist < radius || (held && dist < radius + hyst));
}

/**
 * Fixed pool of pages of instances: lowest pages first, so the drawn prefix stays short, and pages can be moved
 * down into holes (relocate) when buildings come and go.
 */
export class PagePool {
  readonly used: Uint8Array;
  /** Pages in the drawn prefix (one past the highest used page). */
  top = 0;
  /** Pages in use. */
  count = 0;
  private firstFree = 0;
  constructor(readonly pages: number) { this.used = new Uint8Array(pages); }

  alloc(n: number): number[] | null {
    if (this.count + n > this.pages) return null;
    const out: number[] = [];
    for (let i = this.firstFree; i < this.pages && out.length < n; i++) if (!this.used[i]) out.push(i);
    if (out.length < n) return null;
    for (const i of out) this.used[i] = 1;
    this.count += n;
    this.top = Math.max(this.top, out[out.length - 1] + 1);
    this.advance();
    return out;
  }

  free(list: readonly number[]): void {
    for (const i of list) {
      if (!this.used[i]) continue;
      this.used[i] = 0;
      this.count--;
      if (i < this.firstFree) this.firstFree = i;
    }
    while (this.top > 0 && !this.used[this.top - 1]) this.top--;
  }

  /**
   * When the drawn prefix has holes, moves its highest page into the lowest hole: returns [from, to] (the caller
   * moves the data), or null when the prefix is already tight.
   */
  relocate(): [number, number] | null {
    if (this.top <= this.count || this.firstFree >= this.top - 1) return null;
    const from = this.top - 1, to = this.firstFree;
    this.used[to] = 1;
    this.used[from] = 0;
    while (this.top > 0 && !this.used[this.top - 1]) this.top--;
    this.advance();
    return [from, to];
  }

  usedCount(): number { return this.count; }

  private advance() { while (this.firstFree < this.pages && this.used[this.firstFree]) this.firstFree++; }
}

// ------------------------------------------------------------------------------------------------
// Rendering.

/** Instances per page. */
export const PAGE = 16;

/**
 * Unit frame ring: the outer rectangle is the instance size, the opening is inset by the bar width
 * (attribute aIn says which way each inner vertex moves). Front, outer and inner (reveal) faces; no back.
 */
export function ringGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], ins: number[] = [], idx: number[] = [];
  const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const quad = (v: [number, number, number, number, number][], n: [number, number, number]) => {
    const i0 = pos.length / 3;
    for (const [x, y, z, ix, iy] of v) { pos.push(x, y, z); nor.push(...n); ins.push(ix, iy); }
    // Wind so the face looks along n (checked with a sample inset, as the shader applies it).
    const at = (q: [number, number, number, number, number]) => [q[0] - q[3] * 0.2, q[1] - q[4] * 0.2, q[2]];
    const a = at(v[0]), b = at(v[1]), c = at(v[2]);
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const flip = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0;
    if (flip) idx.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
    else idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  };
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = corners[i], [bx, by] = corners[(i + 1) % 4];
    const o = [(ax + bx) / 2, (ay + by) / 2]; // outward direction of this side (one of ±x, ±y)
    const out: [number, number, number] = [o[0], o[1], 0];
    const inw: [number, number, number] = [-o[0], -o[1], 0];
    // Front face (z = +0.5): outer edge a-b, inner edge b-a (inset).
    quad([[ax * 0.5, ay * 0.5, 0.5, 0, 0], [bx * 0.5, by * 0.5, 0.5, 0, 0], [bx * 0.5, by * 0.5, 0.5, bx, by], [ax * 0.5, ay * 0.5, 0.5, ax, ay]], [0, 0, 1]);
    // Outer side.
    quad([[ax * 0.5, ay * 0.5, -0.5, 0, 0], [bx * 0.5, by * 0.5, -0.5, 0, 0], [bx * 0.5, by * 0.5, 0.5, 0, 0], [ax * 0.5, ay * 0.5, 0.5, 0, 0]], out);
    // Inner side (the reveal round the opening).
    quad([[ax * 0.5, ay * 0.5, -0.5, ax, ay], [bx * 0.5, by * 0.5, -0.5, bx, by], [bx * 0.5, by * 0.5, 0.5, bx, by], [ax * 0.5, ay * 0.5, 0.5, ax, ay]], inw);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aIn', new THREE.Float32BufferAttribute(ins, 2));
  g.setIndex(idx);
  return g;
}

const DETAIL_VERT_PARS = /* glsl */ `
attribute vec4 iA;
attribute vec4 iB;
attribute vec4 iC;
#ifdef DETAIL_RING
attribute vec2 aIn;
#endif
uniform vec3 uDetailEye;
uniform vec3 uBandFar;
`;

/** Placement shared by the colour and depth passes: rotate/scale the unit piece, collapse pieces past their band. */
const DETAIL_BEGIN = /* glsl */ `
float dS = sin(iC.w), dC = cos(iC.w);
#ifdef DETAIL_RING
vec3 dP = vec3(position.xy * iB.xy - aIn * iB.w, position.z * iB.z);
#else
vec3 dP = position * iB.xyz;
#endif
vec3 transformed = iA.xyz + vec3(dC * dP.x + dS * dP.z, dP.y, -dS * dP.x + dC * dP.z);
float dBand = floor(iA.w / 8.0);
float dFar = dBand < 0.5 ? uBandFar.x : dBand < 1.5 ? uBandFar.y : uBandFar.z;
if (distance(iA.xyz, uDetailEye) > dFar + 0.5 * length(iB.xyz)) transformed = iA.xyz;
`;

const DETAIL_VERT = /* glsl */ `
${DETAIL_BEGIN}
vDCol = iC.rgb;
vDSurf = iA.w - dBand * 8.0;
vDFar = dFar;
vDPos = transformed;
`;

const DETAIL_NORMAL = /* glsl */ `
float nS = sin(iC.w), nC = cos(iC.w);
vec3 objectNormal = vec3(nC * normal.x + nS * normal.z, normal.y, -nS * normal.x + nC * normal.z);
`;

const DETAIL_FRAG_PARS = /* glsl */ `
uniform vec3 uDetailEye;
uniform float uNight;
uniform sampler2D uLampMap;
uniform vec4 uLampRect;
uniform vec2 uLampRange;
varying vec3 vDCol;
varying float vDSurf;
varying float vDFar;
varying vec3 vDPos;
float detailBayer(vec2 p) {
  ivec2 q = ivec2(mod(p, 4.0));
  int i = q.x + q.y * 4;
  float m[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  return (m[i] + 0.5) / 16.0;
}
`;

const DETAIL_COLOR = /* glsl */ `
{
  // Ordered-dither fade over the last part of the band, so pieces dissolve instead of popping.
  float dd = distance(vDPos, uDetailEye);
  float keep = 1.0 - smoothstep(vDFar * 0.84, vDFar, dd);
  if (keep < 0.999 && keep < detailBayer(gl_FragCoord.xy)) discard;
  diffuseColor.rgb = vDCol;
}
`;

const DETAIL_ROUGH = /* glsl */ `
#include <metalnessmap_fragment>
roughnessFactor = vDSurf < 0.5 ? 0.86 : vDSurf < 1.5 ? 0.62 : vDSurf < 2.5 ? 0.42 : vDSurf < 4.5 ? 0.12 : 0.6;
metalnessFactor = (vDSurf > 1.5 && vDSurf < 2.5) ? 0.5 : 0.0;
`;

const DETAIL_EMIT = /* glsl */ `
#include <emissivemap_fragment>
{
  // Lobby glass and transoms glow warm at night; door lamps light up.
  float lit = step(3.5, vDSurf) * step(vDSurf, 4.5);
  float lamp = step(4.5, vDSurf);
  totalEmissiveRadiance += vec3(1.0, 0.62, 0.3) * lit * uNight * 0.9;
  totalEmissiveRadiance += vec3(1.0, 0.74, 0.44) * lamp * uNight * 2.4;
  // Street-lamp light on pieces low on the walls (as on the facades).
  vec2 lUv = vec2((vDPos.x - uLampRect.x) / uLampRect.z, 1.0 - (vDPos.z - uLampRect.y) / uLampRect.w);
  vec4 lt = texture2D(uLampMap, lUv);
  float gy = mix(uLampRange.x, uLampRange.y, lt.g);
  float low = 1.0 - smoothstep(1.0, 7.0, vDPos.y - gy);
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.64, 0.34) * lt.r * lt.r * low * 1.6 * uNight * (1.0 - lamp);
}
`;

export interface DetailSettings {
  /** Band radius scale (0 = off). */
  scale: number;
  /** The far layer (cornices, ledges, steps, canopies) casts sun shadows. */
  shadows: boolean;
}

export interface BuildingDetailStats {
  /** Buildings holding at least one band. */
  buildings: number;
  /** Pieces in use. */
  pieces: number;
  /** Instances drawn per mesh (pages in use, including their empty slots). */
  instances: number[];
  /** Triangles submitted by the three meshes in the colour pass (empty slots included). */
  triangles: number;
  /** Triangles the far layer adds to the shadow pass. */
  shadowTriangles: number;
  queued: number;
  /** CPU time of update(): smoothed and the worst since the last stats() call (ms). */
  updateMs: number;
  peakMs: number;
}

export interface BuildingDetail {
  group: THREE.Group;
  update(camera: THREE.Camera, settings: DetailSettings, force?: boolean): void;
  stats(): BuildingDetailStats;
  dispose(): void;
}

export interface BuildingDetailInput {
  world: World;
  shared: SharedUniforms;
  heightAt(x: number, z: number): number;
  /** Per-building seed and linear wall colour (of a zone), as the shells are painted. */
  seed(bid: number): number;
  wallColor(bid: number, zone?: number): RGB;
  /** Pool size per mesh (pieces). */
  capacity?: readonly number[];
  /** Shop fronts (shopfronts.ts): their ground floors get no frames, doors or ledges. */
  shopFronts?: readonly FrontLine[];
  /** House plans (houses.ts) by building. */
  houses?: ReadonlyMap<number, HousePlan>;
}

interface MeshPool {
  pool: PagePool;
  data: Float32Array;
  ib: THREE.InstancedInterleavedBuffer;
  geo: THREE.InstancedBufferGeometry;
  mesh: THREE.Mesh;
  dirty: number[];
  /** Per page: owning building and layer (for moving pages down). */
  owner: Int32Array;
}

interface BState {
  /** Pages per layer, or null when the layer does not hold this building. */
  pages: (number[] | null)[];
  pieces: BuildingPieces | null;
}

export function createBuildingDetail(input: BuildingDetailInput): BuildingDetail {
  const { world, shared, heightAt } = input;
  const caps = input.capacity ?? [36864, 24576, 16384];
  const group = new THREE.Group();
  group.name = 'building detail';

  const uDetailEye = { value: new THREE.Vector3(1e9, 1e9, 1e9) };
  const uBandFar = { value: new THREE.Vector3(...BAND_RADII) };

  const makeMaterial = (ring: boolean) => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
    m.name = ring ? 'building detail rings' : 'building detail';
    if (ring) m.defines = { DETAIL_RING: '' };
    m.onBeforeCompile = (s) => {
      s.uniforms.uDetailEye = uDetailEye;
      s.uniforms.uBandFar = uBandFar;
      s.uniforms.uNight = shared.env.uNight;
      s.uniforms.uLampMap = shared.uLampMap;
      s.uniforms.uLampRect = shared.uLampRect;
      s.uniforms.uLampRange = shared.uLampRange;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n${DETAIL_VERT_PARS}\nvarying vec3 vDCol;\nvarying float vDSurf;\nvarying float vDFar;\nvarying vec3 vDPos;`)
        .replace('#include <beginnormal_vertex>', DETAIL_NORMAL)
        .replace('#include <begin_vertex>', DETAIL_VERT);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\n${DETAIL_FRAG_PARS}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${DETAIL_COLOR}`)
        .replace('#include <metalnessmap_fragment>', DETAIL_ROUGH)
        .replace('#include <emissivemap_fragment>', DETAIL_EMIT);
    };
    m.customProgramCacheKey = () => (ring ? 'building-detail-ring-v1' : 'building-detail-v1');
    return m;
  };
  const boxMat = makeMaterial(false), ringMat = makeMaterial(true);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (s) => {
    s.uniforms.uDetailEye = uDetailEye;
    s.uniforms.uBandFar = uBandFar;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${DETAIL_VERT_PARS}`)
      .replace('#include <begin_vertex>', DETAIL_BEGIN);
  };
  depth.customProgramCacheKey = () => 'building-detail-depth-v1';

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitRing = ringGeometry();
  const meshes: MeshPool[] = [unitBox, unitRing, unitBox].map((unit, k) => {
    const capacity = Math.ceil(caps[k] / PAGE) * PAGE;
    const data = new Float32Array(capacity * STRIDE);
    const ib = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1);
    ib.setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(unit.getIndex());
    geo.setAttribute('position', unit.getAttribute('position'));
    geo.setAttribute('normal', unit.getAttribute('normal'));
    if (unit.getAttribute('aIn')) geo.setAttribute('aIn', unit.getAttribute('aIn'));
    geo.setAttribute('iA', new THREE.InterleavedBufferAttribute(ib, 4, 0));
    geo.setAttribute('iB', new THREE.InterleavedBufferAttribute(ib, 4, 4));
    geo.setAttribute('iC', new THREE.InterleavedBufferAttribute(ib, 4, 8));
    geo.instanceCount = 0;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    const mesh = new THREE.Mesh(geo, k === 1 ? ringMat : boxMat);
    mesh.name = ['building detail near', 'building detail frames', 'building detail far'][k];
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    mesh.castShadow = k === 2;
    if (k === 2) mesh.customDepthMaterial = depth;
    mesh.visible = false;
    group.add(mesh);
    return { pool: new PagePool(capacity / PAGE), data, ib, geo, mesh, dirty: [], owner: new Int32Array((capacity / PAGE) * 2).fill(-1) };
  });

  // ---- per-building data, made lazily
  const nb = world.buildings.length;
  const boxes = new Float32Array(nb * 6);
  const live = new Uint8Array(nb);
  const cellSize = 64;
  const grid = new Map<number, number[]>();
  const cellKey = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);
  world.buildings.forEach((b, i) => {
    if (b.landmark || b.footprint.length < 3) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of b.footprint) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    boxes.set([minX, b.base, minZ, maxX, b.top, maxZ], i * 6);
    live[i] = 1;
    for (let gi = Math.floor(minX / cellSize); gi <= Math.floor(maxX / cellSize); gi++) {
      for (let gj = Math.floor(minZ / cellSize); gj <= Math.floor(maxZ / cellSize); gj++) {
        const k = cellKey(gi, gj);
        let c = grid.get(k);
        if (!c) { c = []; grid.set(k, c); }
        c.push(i);
      }
    }
  });
  const otherFootprintAt = (x: number, z: number, except: number) => {
    const c = grid.get(cellKey(Math.floor(x / cellSize), Math.floor(z / cellSize)));
    if (!c) return false;
    for (const i of c) {
      if (i === except) continue;
      const o = i * 6;
      if (x < boxes[o] || x > boxes[o + 3] || z < boxes[o + 2] || z > boxes[o + 5]) continue;
      if (pointInRing(x, z, world.buildings[i].footprint)) return true;
    }
    return false;
  };

  // Wall runs per shell chunk, extracted the first time a building of that chunk is needed.
  const chunkOf = new Int32Array(nb).fill(-1);
  world.shells.forEach((c, ci) => { for (let v = 0; v < c.bid.length; v++) if (chunkOf[c.bid[v]] < 0) chunkOf[c.bid[v]] = ci; });
  const walls: ShellWalls = { runs: new Map(), parapetTop: new Map() };
  const chunkDone = new Uint8Array(world.shells.length);
  const runsOf = (bid: number): WallRun[] => {
    const ci = chunkOf[bid];
    if (ci < 0) return [];
    if (!chunkDone[ci]) { extractWalls(world.buildings, world.shells[ci], walls); chunkDone[ci] = 1; }
    return walls.runs.get(bid) ?? [];
  };

  let paths: SegmentGrid | null = null;
  const entrancesOf = new Map<number, Entrance[]>();
  for (const e of world.traffic?.entrances ?? []) {
    const l = entrancesOf.get(e.building);
    if (l) l.push(e); else entrancesOf.set(e.building, [e]);
  }

  const shopLines = new Map<number, FrontLine[]>();
  for (const l of input.shopFronts ?? []) {
    const a = shopLines.get(l.building);
    if (a) a.push(l); else shopLines.set(l.building, [l]);
  }
  const makePieces = (bid: number): BuildingPieces => {
    const b = world.buildings[bid];
    const runs = runsOf(bid);
    const holes = shopHolesFor(runs, shopLines.get(bid));
    const house = input.houses?.get(bid);
    const roofed = !!house && house.kind !== 'apartment';
    // One style per mass of the building (a single one for most); plant rooms on roofs stay bare.
    const masses = zoneViews(b).flatMap((v, zone) => {
      if (b.zones?.[zone].blank || b.zones?.[zone].open) return [];
      const own = b.zones ? runs.filter((r) => (r.zone ?? 0) === zone) : runs;
      const pt = walls.parapetTop.get(zoneKey(bid, zone));
      const style: BuildingStyle = {
        b: v, p: facadeParams(v, input.seed(bid)), wall: input.wallColor(bid, zone),
        parapet: pt !== undefined && (!roofed || b.zones) ? Math.max(0, pt - v.eave) : 0, house, bakedRoof: !!b.zones,
      };
      return own.length ? [{ style, runs: own }] : [];
    });
    if (!masses.length) return { layers: LAYERS.map(() => new PieceList(1)), doors: [], windows: 0 };
    type Spots = { run: WallRun; u: number; main: boolean }[];
    const build = (spots: Spots): BuildingPieces => {
      // The house kit goes to the mass with the front door.
      const front = masses.find((m) => m.runs.some((r) => spots.some((s) => s.run === r))) ?? masses[0];
      let out: BuildingPieces | undefined;
      for (const m of masses) {
        const made = buildingPieces({ ...m.style, plain: m !== front }, m.runs, spots.filter((s) => m.runs.includes(s.run)), { heightAt }, holes, out);
        out = made;
      }
      return out!;
    };
    const ground = runs.filter((r) => bottomOf(r) <= RAISED && !b.zones?.[r.zone ?? 0].blank && !b.zones?.[r.zone ?? 0].open);
    const spots: Spots = [];
    if (roofed && house.porch) {
      const at = runAt(ground, house.porch.x, house.porch.z);
      if (at) return build([{ run: at.run, u: at.u, main: false }]);
    }
    const mapped = entrancesOf.get(bid);
    if (mapped?.length) {
      const sorted = [...mapped].sort((a, c) => Number(c.main) - Number(a.main)).slice(0, 4);
      for (const e of sorted) {
        const hit = runForEntrance(ground, e);
        if (hit) spots.push({ run: hit.run, u: hit.u, main: e.main });
      }
    }
    const chosen = (): Spots => {
      if (b.eave - b.base < 2.4) return [];
      if (!paths) paths = new SegmentGrid(world.paths);
      let per = 0;
      for (const r of ground) per += r.u1 - r.u0;
      return chooseDoorSpots(ground, paths, (x, z) => otherFootprintAt(x, z, bid) || pointInRing(x, z, b.footprint), per);
    };
    if (!spots.length) return build(chosen());
    // Mapped doors; if none of them fits the walls, doors facing the nearest path instead.
    const made = build(spots);
    return made.doors.length ? made : build(chosen());
  };

  const states = new Map<number, BState>();
  const radii = [0, 0, 0];

  const writePages = (mp: MeshPool, pages: readonly number[], src: Float32Array | null) => {
    const per = PAGE * STRIDE;
    pages.forEach((pg, k) => {
      const o = pg * per;
      if (src) {
        const from = k * per, to = Math.min(src.length, from + per);
        if (to > from) mp.data.set(src.subarray(from, to), o);
        if (to - from < per) mp.data.fill(0, o + Math.max(0, to - from), o + per);
      } else mp.data.fill(0, o, o + per);
      mp.dirty.push(pg);
    });
  };
  const flush = (mp: MeshPool) => {
    const d = mp.dirty;
    if (!d.length) return;
    d.sort((a, b) => a - b);
    const per = PAGE * STRIDE;
    const ranges: [number, number][] = [];
    let s = d[0], e = s;
    for (let i = 1; i < d.length; i++) {
      if (d[i] <= e + 1) { e = Math.max(e, d[i]); continue; }
      ranges.push([s, e]);
      s = e = d[i];
    }
    ranges.push([s, e]);
    if (mp.ib.updateRanges.length + ranges.length > 32) {
      mp.ib.clearUpdateRanges();
      mp.ib.addUpdateRange(0, Math.max(1, mp.pool.top) * per);
    } else for (const [a, z] of ranges) mp.ib.addUpdateRange(a * per, (z - a + 1) * per);
    mp.ib.needsUpdate = true;
    d.length = 0;
  };

  const release = (bid: number, layer: number) => {
    const st = states.get(bid);
    const pg = st?.pages[layer];
    if (!st || !pg) return;
    const mp = meshes[LAYERS[layer].mesh];
    writePages(mp, pg, null);
    mp.pool.free(pg);
    st.pages[layer] = null;
    if (!st.pages.some((x) => x)) states.delete(bid);
  };

  /** Moves up to `max` of the highest pages of a mesh down into holes, so the drawn prefix stays tight. */
  const compact = (mp: MeshPool, max: number) => {
    const per = PAGE * STRIDE;
    for (let k = 0; k < max; k++) {
      const mv = mp.pool.relocate();
      if (!mv) return;
      const [from, to] = mv;
      const bid = mp.owner[from * 2], layer = mp.owner[from * 2 + 1];
      const list = states.get(bid)?.pages[layer];
      const at = list ? list.indexOf(from) : -1;
      if (list && at >= 0) list[at] = to;
      mp.owner[to * 2] = bid; mp.owner[to * 2 + 1] = layer;
      mp.owner[from * 2] = -1; mp.owner[from * 2 + 1] = -1;
      mp.data.copyWithin(to * per, from * per, from * per + per);
      mp.data.fill(0, from * per, from * per + per);
      mp.dirty.push(to, from);
    }
  };

  const queue: { bid: number; layer: number; d: number }[] = [];
  let lastX = Infinity, lastY = Infinity, lastZ = Infinity, frames = 0, warned = false;
  let lastScale = -1;
  const seen = new Set<number>();

  /**
   * The eye is inside this building's shell. Shell walls are single-sided, so from in there they vanish while
   * the pieces (boxes and rings, solid from every side) would hang in the air as white frames: drop them.
   */
  const eyeInside = (bid: number, ex: number, ey: number, ez: number) => {
    const o = bid * 6;
    if (ex < boxes[o] || ex > boxes[o + 3] || ez < boxes[o + 2] || ez > boxes[o + 5]) return false;
    if (ey < boxes[o + 1] - 1 || ey > boxes[o + 4] + 0.3) return false;
    const b = world.buildings[bid];
    return b.zones ? insideBuilding(b, ex, ey, ez, 0.3) : pointInRing(ex, ez, b.footprint);
  };

  /** Re-picks which buildings each layer holds; `hyst` 0 applies new radii at once (a tier change). */
  const select = (ex: number, ey: number, ez: number, hyst = BAND_HYST) => {
    queue.length = 0;
    seen.clear();
    const consider = (bid: number) => {
      if (seen.has(bid)) return;
      seen.add(bid);
      const d = distToBox(ex, ey, ez, boxes.subarray(bid * 6, bid * 6 + 6));
      const inside = d === 0 && eyeInside(bid, ex, ey, ez);
      const st = states.get(bid);
      for (let l = 0; l < LAYERS.length; l++) {
        const has = !!st?.pages[l];
        const want = !inside && bandWanted(d, radii[LAYERS[l].band], has, hyst);
        if (has && !want) release(bid, l);
        else if (!has && want) queue.push({ bid, layer: l, d });
      }
    };
    for (const bid of [...states.keys()]) consider(bid);
    const reach = radii[2] + BAND_HYST;
    if (reach > BAND_HYST) {
      for (let gi = Math.floor((ex - reach) / cellSize); gi <= Math.floor((ex + reach) / cellSize); gi++) {
        for (let gj = Math.floor((ez - reach) / cellSize); gj <= Math.floor((ez + reach) / cellSize); gj++) {
          const c = grid.get(cellKey(gi, gj));
          if (c) for (const bid of c) if (live[bid]) consider(bid);
        }
      }
    }
    queue.sort((a, b) => b.d - a.d); // nearest last (popped first)
  };

  const fill = (budgetMs: number) => {
    const t0 = performance.now();
    while (queue.length) {
      const q = queue.pop()!;
      let st = states.get(q.bid);
      if (st?.pages[q.layer]) continue;
      if (!st) { st = { pages: LAYERS.map(() => null), pieces: null }; states.set(q.bid, st); }
      if (!st.pieces) st.pieces = makePieces(q.bid);
      const list = st.pieces.layers[q.layer];
      if (list.n > 0) {
        const mp = meshes[LAYERS[q.layer].mesh];
        const pages = mp.pool.alloc(Math.ceil(list.n / PAGE));
        if (!pages) {
          if (!warned) { console.warn('building detail: pool full'); warned = true; }
          if (!st.pages.some((x) => x)) states.delete(q.bid);
          continue;
        }
        st.pages[q.layer] = pages;
        for (const pg of pages) { mp.owner[pg * 2] = q.bid; mp.owner[pg * 2 + 1] = q.layer; }
        writePages(mp, pages, list.view());
      } else st.pages[q.layer] = [];
      if (performance.now() - t0 > budgetMs) break;
    }
  };

  let pieceCount = 0, updateMs = 0, peakMs = 0;
  return {
    group,
    update(camera, settings, force = false) {
      const t0 = performance.now();
      const e = camera.position;
      uDetailEye.value.copy(e);
      let rescaled = false;
      if (settings.scale !== lastScale) {
        rescaled = lastScale >= 0;
        lastScale = settings.scale;
        for (let k = 0; k < 3; k++) radii[k] = BAND_RADII[k] * Math.max(0, settings.scale);
        uBandFar.value.set(radii[0], radii[1], radii[2]);
        force = true;
      }
      meshes[2].mesh.castShadow = settings.shadows;
      frames++;
      const moved = Math.hypot(e.x - lastX, e.y - lastY, e.z - lastZ);
      if (force || moved > 1.5 || frames % 20 === 0) {
        lastX = e.x; lastY = e.y; lastZ = e.z;
        select(e.x, e.y, e.z, rescaled ? 0 : BAND_HYST);
      }
      fill(force ? 40 : 1.2);
      for (const mp of meshes) {
        compact(mp, force ? 1e6 : 24);
        flush(mp);
        mp.geo.instanceCount = mp.pool.top * PAGE;
        mp.mesh.visible = settings.scale > 0 && mp.pool.top > 0;
      }
      pieceCount = 0;
      for (const st of states.values()) {
        if (!st.pieces) continue;
        for (let l = 0; l < LAYERS.length; l++) if (st.pages[l]) pieceCount += st.pieces.layers[l].n;
      }
      const ms = performance.now() - t0;
      updateMs += (ms - updateMs) * 0.05;
      if (!force) peakMs = Math.max(peakMs, ms);
    },
    stats() {
      const instances = meshes.map((m) => (m.mesh.visible ? m.pool.top * PAGE : 0));
      const triangles = instances.reduce((s, n, k) => s + n * MESH_TRIS[k], 0);
      const shadowTriangles = meshes[2].mesh.castShadow ? instances[2] * MESH_TRIS[2] : 0;
      const peak = peakMs;
      peakMs = 0;
      return { buildings: states.size, pieces: pieceCount, instances, triangles, shadowTriangles, queued: queue.length, updateMs: +updateMs.toFixed(3), peakMs: +peak.toFixed(2) };
    },
    dispose() {
      for (const mp of meshes) mp.geo.dispose();
      unitBox.dispose();
      unitRing.dispose();
      boxMat.dispose();
      ringMat.dispose();
      depth.dispose();
    },
  };
}
