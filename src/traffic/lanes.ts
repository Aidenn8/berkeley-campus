/**
 * Lane geometry shared by the vehicle simulation, the street renderer (lane lines, stop lines, signal heads,
 * parking marks) and the people simulation, so every layer agrees on where the lanes are.
 *
 * Pure functions on the World.traffic road graph; no three.js. Coordinates are world x (east), z (south).
 * Right-hand traffic: the lanes of each direction lie to the right of the road centre line, seen in the
 * direction of travel. "Right of travel" for a heading (dx, dz) is (-dz, dx).
 *
 * Offsets across a road are measured in the a → b frame: positive = right of a → b. Lane index 0 is the
 * rightmost lane of its own direction (next to the kerb or the parking lane).
 */
import type { RoadEdge, Traffic, XZ } from '../data/types';

/** Travel lane width limits (m). */
export const LANE_MIN = 2.8;
export const LANE_MAX = 3.6;
/** Width a kerbside parking lane takes from the carriageway (m). */
export const PARK_WIDTH = 2.3;
/** Parked-car centre line, measured in from the kerb (m). */
export const PARK_FROM_KERB = 1.15;
/** Length of one kerbside parking slot (m). */
export const PARK_SLOT = 6.0;
/** Stop line distance before the near edge of a crosswalk (m). */
export const STOP_BEFORE_CROSSING = 1.0;

export type Dir = 1 | -1;
export type Turn = 'straight' | 'right' | 'left' | 'uturn';
/**
 * Control an approach actually obeys. A node's `stop` / `yield` applies only to the minor approaches when the
 * junction joins roads of different classes (two-way stop); the major road gets `none` (right of way).
 */
export type ApproachControl = 'signal' | 'stop' | 'yield' | 'none';

/** How an edge's carriageway is split across (offsets in the a → b frame, + = right of a → b). */
export interface EdgeLayout {
  laneWidth: number;
  /** Centre-line offsets of the a → b lanes, index 0 = rightmost (positive side). */
  ab: number[];
  /** Centre-line offsets of the b → a lanes, index 0 = rightmost of b → a (the negative side). */
  ba: number[];
  /** Line between the two directions (two-way roads), else null. */
  divider: number | null;
  /** Outer edges of the travel lanes. */
  bandLeft: number;
  bandRight: number;
  /** Kerbs: ±width / 2. */
  kerbLeft: number;
  kerbRight: number;
  /** Parked-car centre lines on the right kerb (parkingAB) and the left kerb (parkingBA), or null. */
  parkRight: number | null;
  parkLeft: number | null;
}

/** A lane of the lane graph: a travel lane along a road edge, or a turn connector through a junction. */
export interface Lane {
  id: number;
  kind: 'edge' | 'turn';
  /** Edge lanes: the road edge. Turns: -1. */
  edge: number;
  /** Edge lanes: 1 = a → b, -1 = b → a. Turns: 1. */
  dir: Dir;
  /** Edge lanes: 0 = rightmost lane of its direction. Turns: -1. */
  index: number;
  /** Node the lane starts from / ends at (turns: both are the junction node). */
  fromNode: number;
  toNode: number;
  /** Centre line as x, z pairs from start to end. */
  pts: Float32Array;
  /** Arc length at each point (cum[0] = 0, last = length). */
  cum: Float32Array;
  length: number;
  /** Lane width (m). */
  width: number;
  /** Speed limit (edge lanes) or comfortable cornering speed (turns), m/s. */
  speed: number;
  /** Lanes that may follow this one. Edge lanes: turn connectors (or nothing at a dead end). Turns: the exit lane. */
  next: number[];
  prev: number[];
  /** Turns only. */
  turn: Turn | null;
  /** Turns: the edge lane they leave and the one they join. Edge lanes: -1. */
  from: number;
  to: number;
  /** Edge lanes: the approach this lane belongs to at its end (-1 at a network boundary). Turns: the approach they leave. */
  approach: number;
  /** Road class: 2 major, 1 road, 0 service. */
  rank: number;
}

/** The lanes of one road edge arriving at one node, with their stop line. */
export interface Approach {
  id: number;
  node: number;
  edge: number;
  /** Direction of travel along the edge. */
  dir: Dir;
  /** Incoming edge lanes, index 0 = rightmost. */
  lanes: number[];
  control: ApproachControl;
  rank: number;
  /** Stop line centre and unit travel direction. */
  x: number;
  z: number;
  dx: number;
  dz: number;
  /** Stop line ends: left (at the centre line / left edge of the lanes) and right (outer edge of lane 0). */
  left: XZ;
  right: XZ;
  /** Turn connectors leaving this approach. */
  turns: number[];
}

/** One node of the road network and its turns. */
export interface Junction {
  node: number;
  /** Number of road edges meeting here. */
  degree: number;
  approaches: number[];
  /** Turn connector lane ids. */
  turns: number[];
  /** Turn conflicts, conflicts[i * turns.length + j] = 1 when turns i and j cross or merge (local indices). */
  conflicts: Uint8Array;
  /** Stop control applies to every approach (all-way stop). */
  allWay: boolean;
  /** A dead end at the edge of the mapped network: vehicles leave the map here. */
  boundary: boolean;
}

/** A crossing as seen from a lane: distance along the lane of the crossing centre, half its width. */
export interface LaneCrossing {
  crossing: number;
  s: number;
  half: number;
}

export interface LaneGraph {
  lanes: Lane[];
  /** lanes[0 … edgeLaneCount-1] are edge lanes; the rest are turn connectors. */
  edgeLaneCount: number;
  approaches: Approach[];
  /** One per node. */
  junctions: Junction[];
  /** Per edge: lane ids a → b and b → a (index 0 = rightmost). */
  edgeLanes: { ab: number[]; ba: number[] }[];
  layouts: EdgeLayout[];
  /** Per edge: distance along the centre line from node a / node b to where the lanes end (the stop line). */
  trimA: Float32Array;
  trimB: Float32Array;
  /** Turn lane id → index within its junction's `turns` (-1 for edge lanes). */
  turnLocal: Int32Array;
  /** Per lane: crossings on it, by s. */
  laneCrossings: LaneCrossing[][];
  /** Mapped network bounds. */
  bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
}

export interface LaneOptions {
  /** Longest segment of an edge lane polyline after densifying (m). Default 4. */
  maxSeg?: number;
}

// ---------------------------------------------------------------------------------------------------------
// Polyline helpers

export const RANK: Record<RoadEdge['kind'], number> = { major: 2, road: 1, service: 0 };
const DEFAULT_SPEED: Record<RoadEdge['kind'], number> = { major: 11.2, road: 8.9, service: 4.5 };

/** Total length of a polyline. */
export function lineLength(p: readonly XZ[]): number {
  let l = 0;
  for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return l;
}

/** Polyline without repeated points (zero-length segments). */
function clean(p: readonly XZ[]): XZ[] {
  const out: XZ[] = [];
  for (const q of p) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(q[0] - last[0], q[1] - last[1]) > 1e-4) out.push([q[0], q[1]]);
  }
  if (out.length === 1) out.push([out[0][0] + 1e-3, out[0][1]]);
  return out;
}

/** The part of a polyline between arc lengths `from` and `to` (clamped; endpoints interpolated). */
export function cutLine(p0: readonly XZ[], from: number, to: number): XZ[] {
  const p = clean(p0);
  const L = lineLength(p);
  const a = Math.max(0, Math.min(from, L)), b = Math.max(a, Math.min(to, L));
  const out: XZ[] = [];
  let acc = 0;
  for (let i = 1; i < p.length; i++) {
    const [x0, z0] = p[i - 1], [x1, z1] = p[i];
    const seg = Math.hypot(x1 - x0, z1 - z0);
    const s0 = acc, s1 = acc + seg;
    if (out.length === 0 && a <= s1) {
      const t = seg > 0 ? (a - s0) / seg : 0;
      out.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
    }
    if (out.length > 0) {
      if (b <= s1) {
        const t = seg > 0 ? (b - s0) / seg : 0;
        out.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
        break;
      }
      out.push([x1, z1]);
    }
    acc = s1;
  }
  if (out.length < 2) out.push([...(out[0] ?? p[p.length - 1])] as XZ);
  return clean(out);
}

/** Point and unit direction at arc length s along a polyline (clamped to its ends). */
export function pointOnLine(p: readonly XZ[], s: number): { x: number; z: number; dx: number; dz: number } {
  let acc = 0;
  for (let i = 1; i < p.length; i++) {
    const [x0, z0] = p[i - 1], [x1, z1] = p[i];
    const seg = Math.hypot(x1 - x0, z1 - z0);
    if (seg <= 0) continue;
    if (s <= acc + seg || i === p.length - 1) {
      const t = Math.max(0, Math.min(1, (s - acc) / seg));
      return { x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, dx: (x1 - x0) / seg, dz: (z1 - z0) / seg };
    }
    acc += seg;
  }
  const q = p[0];
  return { x: q[0], z: q[1], dx: 1, dz: 0 };
}

/**
 * The polyline shifted sideways by `offset` (m, + = right of the direction of travel from the first point to
 * the last), with mitred joins (miter length capped at 2.5 × offset on very sharp bends).
 */
export function offsetLine(p0: readonly XZ[], offset: number): XZ[] {
  const p = clean(p0);
  const n = p.length;
  const out: XZ[] = [];
  const right = (i: number): [number, number] => {
    const [x0, z0] = p[i], [x1, z1] = p[i + 1];
    const l = Math.hypot(x1 - x0, z1 - z0) || 1;
    return [-(z1 - z0) / l, (x1 - x0) / l];
  };
  for (let i = 0; i < n; i++) {
    let nx: number, nz: number;
    if (i === 0) [nx, nz] = right(0);
    else if (i === n - 1) [nx, nz] = right(n - 2);
    else {
      const [ax, az] = right(i - 1), [bx, bz] = right(i);
      let mx = ax + bx, mz = az + bz;
      const ml = Math.hypot(mx, mz);
      if (ml < 1e-6) { mx = ax; mz = az; } else { mx /= ml; mz /= ml; }
      const k = 1 / Math.max(0.4, mx * ax + mz * az);
      nx = mx * k; nz = mz * k;
    }
    out.push([p[i][0] + nx * offset, p[i][1] + nz * offset]);
  }
  return out;
}

/** Adds points so that no segment is longer than maxSeg. */
export function densify(p: readonly XZ[], maxSeg: number): XZ[] {
  const out: XZ[] = [[p[0][0], p[0][1]]];
  for (let i = 1; i < p.length; i++) {
    const [x0, z0] = p[i - 1], [x1, z1] = p[i];
    const k = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / maxSeg));
    for (let j = 1; j <= k; j++) out.push([x0 + ((x1 - x0) * j) / k, z0 + ((z1 - z0) * j) / k]);
  }
  return out;
}

/** Nearest point on a polyline: arc length s, signed distance d (+ = right of travel) and the distance. */
export function projectOnLine(pts: Float32Array, cum: Float32Array, x: number, z: number): { s: number; d: number; dist: number } {
  let best = Infinity, bs = 0, bd = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const x0 = pts[i], z0 = pts[i + 1], x1 = pts[i + 2], z1 = pts[i + 3];
    const vx = x1 - x0, vz = z1 - z0;
    const l2 = vx * vx + vz * vz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - x0) * vx + (z - z0) * vz) / l2)) : 0;
    const px = x0 + vx * t, pz = z0 + vz * t;
    const d2 = (x - px) ** 2 + (z - pz) ** 2;
    if (d2 < best) {
      best = d2;
      const k = i >> 1;
      bs = cum[k] + (cum[k + 1] - cum[k]) * t;
      const l = Math.sqrt(l2) || 1;
      bd = ((x - x0) * -vz + (z - z0) * vx) / l; // right of travel = (-vz, vx)
    }
  }
  return { s: bs, d: bd, dist: Math.sqrt(best) };
}

/** Point and unit heading at distance s along a lane (clamped). Writes into `out`. */
export function lanePoint(lane: Lane, s: number, out: { x: number; z: number; dx: number; dz: number }): typeof out {
  const { pts, cum } = lane;
  const n = cum.length;
  if (s <= 0) {
    out.x = pts[0]; out.z = pts[1];
    setDir(pts, 0, out);
    return out;
  }
  if (s >= lane.length) {
    out.x = pts[(n - 1) * 2]; out.z = pts[(n - 1) * 2 + 1];
    setDir(pts, n - 2, out);
    return out;
  }
  // Binary search for the segment.
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid; else hi = mid;
  }
  const seg = cum[hi] - cum[lo];
  const t = seg > 0 ? (s - cum[lo]) / seg : 0;
  out.x = pts[lo * 2] + (pts[hi * 2] - pts[lo * 2]) * t;
  out.z = pts[lo * 2 + 1] + (pts[hi * 2 + 1] - pts[lo * 2 + 1]) * t;
  setDir(pts, lo, out);
  return out;
}

function setDir(pts: Float32Array, i: number, out: { dx: number; dz: number }) {
  const dx = pts[i * 2 + 2] - pts[i * 2], dz = pts[i * 2 + 3] - pts[i * 2 + 1];
  const l = Math.hypot(dx, dz) || 1;
  out.dx = dx / l; out.dz = dz / l;
}

function toArrays(p: readonly XZ[]): { pts: Float32Array; cum: Float32Array; length: number } {
  const pts = new Float32Array(p.length * 2), cum = new Float32Array(p.length);
  let acc = 0;
  for (let i = 0; i < p.length; i++) {
    pts[i * 2] = p[i][0]; pts[i * 2 + 1] = p[i][1];
    if (i > 0) acc += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    cum[i] = acc;
  }
  return { pts, cum, length: acc };
}

// ---------------------------------------------------------------------------------------------------------
// Cross-section

/** How an edge's carriageway is split into lanes and parking (see EdgeLayout). */
export function edgeLayout(e: Pick<RoadEdge, 'width' | 'lanesAB' | 'lanesBA' | 'parkingAB' | 'parkingBA'>): EdgeLayout {
  const nAB = Math.max(0, e.lanesAB | 0), nBA = Math.max(0, e.lanesBA | 0);
  const n = Math.max(1, nAB + nBA);
  const W = Math.max(e.width > 0 ? e.width : 0, n * LANE_MIN);
  const half = W / 2;
  const pR = e.parkingAB ? PARK_WIDTH : 0, pL = e.parkingBA ? PARK_WIDTH : 0;
  const avail = W - pR - pL;
  let laneWidth = Math.min(LANE_MAX, Math.max(LANE_MIN, avail / n));
  if (laneWidth * n > W) laneWidth = W / n;
  const band = laneWidth * n;
  // Travel band centred in the space between the parking lanes, kept inside the kerbs.
  let centre = (pL - pR) / 2;
  centre = Math.max(-half + band / 2, Math.min(half - band / 2, centre));
  const bandLeft = centre - band / 2, bandRight = centre + band / 2;
  const ab: number[] = [], ba: number[] = [];
  for (let k = 0; k < nAB; k++) ab.push(bandRight - (k + 0.5) * laneWidth);
  for (let k = 0; k < nBA; k++) ba.push(bandLeft + (k + 0.5) * laneWidth);
  return {
    laneWidth, ab, ba,
    divider: nAB > 0 && nBA > 0 ? bandLeft + nBA * laneWidth : null,
    bandLeft, bandRight, kerbLeft: -half, kerbRight: half,
    parkRight: e.parkingAB ? half - PARK_FROM_KERB : null,
    parkLeft: e.parkingBA ? -(half - PARK_FROM_KERB) : null,
  };
}

// ---------------------------------------------------------------------------------------------------------
// Junction setbacks

/** Unit direction leaving `node` along edge e, measured ~8 m out (stable on curvy edges). */
function leaveDir(t: Traffic, ei: number, atA: boolean): [number, number] {
  const p = clean(t.edges[ei].points);
  const line = atA ? p : [...p].reverse();
  const q = pointOnLine(line, Math.min(8, lineLength(line) * 0.5));
  const dx = q.x - line[0][0], dz = q.z - line[0][1];
  const l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}

interface EdgeEnd { edge: number; atA: boolean; ux: number; uz: number; half: number }

function nodeEnds(t: Traffic): EdgeEnd[][] {
  const ends: EdgeEnd[][] = t.nodes.map(() => []);
  t.edges.forEach((e, i) => {
    const [ax, az] = leaveDir(t, i, true), [bx, bz] = leaveDir(t, i, false);
    ends[e.a].push({ edge: i, atA: true, ux: ax, uz: az, half: e.width / 2 });
    ends[e.b].push({ edge: i, atA: false, ux: bx, uz: bz, half: e.width / 2 });
  });
  return ends;
}

/**
 * Where each edge's lanes stop short of its end nodes (m along the centre line): clear of the crossing roads'
 * kerbs plus a corner radius, and before any crosswalk near the junction (STOP_BEFORE_CROSSING before its near
 * edge). Straight-through nodes keep a short gap so the joining connector is smooth.
 */
export function junctionTrims(t: Traffic): { a: Float32Array; b: Float32Array } {
  const a = new Float32Array(t.edges.length), b = new Float32Array(t.edges.length);
  const ends = nodeEnds(t);
  const lens = t.edges.map((e) => lineLength(clean(e.points)));
  for (const list of ends) {
    for (const ei of list) {
      let setback = 0;
      if (list.length === 2) {
        // A bend or a change of lanes: a short connector, longer if the lane layout changes.
        const other = list[0] === ei ? list[1] : list[0];
        const ea = t.edges[ei.edge], eb = t.edges[other.edge];
        setback = ea.lanesAB + ea.lanesBA !== eb.lanesAB + eb.lanesBA ? 6 : 1;
      }
      if (list.length >= 2) {
        for (const ej of list) {
          if (ej === ei) continue;
          const cos = ei.ux * ej.ux + ei.uz * ej.uz;
          const theta = Math.acos(Math.max(-1, Math.min(1, cos)));
          if (theta > (150 * Math.PI) / 180) continue; // straight on: no corner
          const d = (ej.half + ei.half * Math.cos(theta)) / Math.max(0.25, Math.sin(theta));
          setback = Math.max(setback, d + 1.5);
        }
      }
      setback = Math.min(setback, 25);
      (ei.atA ? a : b)[ei.edge] = setback;
    }
  }
  // Crosswalks close to a junction: stop line before them, also where they slant towards the lanes that arrive.
  const cross = crossLines(t);
  t.crossings.forEach((c, ci) => {
    const { half, skew } = cross[ci], e = t.edges[c.edge], w = e.width / 2;
    const out = half + Math.max(0, -skew * w, e.lanesAB && e.lanesBA ? 0 : skew * w) + STOP_BEFORE_CROSSING;
    const L = lens[c.edge];
    const da = c.t * L, db = (1 - c.t) * L;
    const nodeA = t.nodes[t.edges[c.edge].a], nodeB = t.nodes[t.edges[c.edge].b];
    const nearA = da < a[c.edge] + 8 && (ends[t.edges[c.edge].a].length >= 2 || nodeA.control !== 'none');
    const nearB = db < b[c.edge] + 8 && (ends[t.edges[c.edge].b].length >= 2 || nodeB.control !== 'none');
    if (nearA && da <= db) a[c.edge] = Math.max(a[c.edge], da + out);
    else if (nearB) b[c.edge] = Math.max(b[c.edge], db + out);
  });
  // Short edges: shrink both trims so some lane is left.
  for (let i = 0; i < t.edges.length; i++) {
    const L = lens[i], keep = Math.min(4, L * 0.3);
    const sum = a[i] + b[i];
    if (sum > L - keep && sum > 0) {
      const k = Math.max(0, L - keep) / sum;
      a[i] *= k; b[i] *= k;
    }
  }
  return { a, b };
}

// ---------------------------------------------------------------------------------------------------------
// Crosswalks

/** A crosswalk on its street: where it cuts the centre line, the street's direction there, and how it slants. */
export interface CrossLine {
  x: number;
  z: number;
  dx: number;
  dz: number;
  /** Metres along the street (a → b) per metre to the right of it: people cross at an angle where the corners do not face each other. */
  skew: number;
  /** Half its extent along the street, for its width measured square to the way people walk. */
  half: number;
  /** An earlier crossing this one repeats (OSM has some twice, and two ends of one street meet in one), else -1. */
  same: number;
}
/** The steepest slant of a crosswalk (metres along the street per metre across). */
const SKEW_MAX = 1.2;

/**
 * The crosswalks of the streets, one per Traffic.crossings. They run along the mapped walking line (PedGraph crossing
 * edges) from kerb to kerb; without one, square across the street.
 */
export function crossLines(t: Traffic): CrossLine[] {
  const pn = t.ped?.nodes ?? new Float32Array(0), pe = t.ped?.edges ?? new Uint32Array(0), pk = t.ped?.kind ?? new Uint8Array(0);
  const next = new Map<number, number[]>(), cell = new Map<string, number[]>();
  const key = (x: number, z: number) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
  for (let i = 0; i < pk.length; i++) {
    if (pk[i] !== 4) continue;
    for (const [a, b] of [[pe[i * 2], pe[i * 2 + 1]], [pe[i * 2 + 1], pe[i * 2]]]) {
      const l = next.get(a);
      if (l) { l.push(b); continue; }
      next.set(a, [b]);
      const k = key(pn[a * 3], pn[a * 3 + 2]), c = cell.get(k);
      if (c) c.push(a); else cell.set(k, [a]);
    }
  }
  const at = (x: number, z: number): number => {
    let best = -1, bd = 1.5;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const n of cell.get(key(x + i * 4, z + j * 4)) ?? []) {
      const d = Math.hypot(pn[n * 3] - x, pn[n * 3 + 2] - z);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  };
  const out: CrossLine[] = [];
  t.crossings.forEach((c, ci) => {
    const e = t.edges[c.edge];
    if (!e) { out.push({ x: c.x, z: c.z, dx: 1, dz: 0, skew: 0, half: c.width / 2, same: -1 }); return; }
    const line = clean(e.points), L = lineLength(line), s = c.t * L, q = pointOnLine(line, s);
    // The way the traffic runs: that of the street before the corner, not of the last bend of its centre line at the junction.
    const p0 = pointOnLine(line, s < 10 && s <= L - s ? s : Math.max(0, s - (L - s < 10 ? 12 : 5)));
    const p1 = pointOnLine(line, L - s < 10 && s > L - s ? s : Math.min(L, s + (s < 10 ? 12 : 5)));
    const run = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    if (run > 4) { q.dx = (p1.x - p0.x) / run; q.dz = (p1.z - p0.z) / run; }
    // Along the walking line to both kerbs: [metres right of the street, metres along it].
    const ends: [number, number][] = [];
    const start = at(c.x, c.z);
    for (const side of start < 0 ? [] : [1, -1]) {
      let n = start, from = -1, end: [number, number] = [0, 0];
      const here = (m: number): [number, number] => {
        const vx = pn[m * 3] - pn[start * 3], vz = pn[m * 3 + 2] - pn[start * 3 + 2];
        return [-q.dz * vx + q.dx * vz, q.dx * vx + q.dz * vz];
      };
      for (let k = 0; k < 8 && Math.abs(end[0]) < e.width * 0.35; k++) {
        let to = -1, gain = 0.2;
        for (const m of next.get(n) ?? []) {
          const g = (here(m)[0] - here(n)[0]) * side;
          if (m !== from && g > gain) { gain = g; to = m; }
        }
        if (to < 0) break;
        from = n; n = to; end = here(n);
      }
      if (Math.abs(end[0]) > 0.5) ends.push(end);
    }
    let skew = 0;
    if (ends.length) {
      const [p, r] = ends.length === 2 ? ends : [ends[0], [0, 0]];
      if (Math.abs(p[0] - r[0]) > e.width * 0.35) skew = (p[1] - r[1]) / (p[0] - r[0]);
    }
    skew = Math.max(-SKEW_MAX, Math.min(SKEW_MAX, skew));
    let same = -1;
    for (let k = 0; k < ci && same < 0; k++) {
      const o = out[k];
      if (o.same >= 0 || t.edges[t.crossings[k].edge]?.kind !== e.kind) continue;
      const d = Math.hypot(o.x - q.x, o.z - q.z);
      if (d >= 3 || Math.abs(o.dx * q.dx + o.dz * q.dz) < 0.9 || Math.abs((q.x - o.x) * -o.dz + (q.z - o.z) * o.dx) > 1.5) continue;
      if (c.signal && !t.crossings[k].signal) { o.same = ci; break; } // (the one with lights counts)
      same = k;
    }
    out.push({ x: q.x, z: q.z, dx: q.dx, dz: q.dz, skew, half: (c.width / 2) * Math.hypot(1, skew), same });
  });
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Lane graph

function classify(dx0: number, dz0: number, dx1: number, dz1: number): Turn {
  const cross = dx0 * dz1 - dz0 * dx1, dot = dx0 * dx1 + dz0 * dz1;
  const ang = Math.atan2(cross, dot);
  if (Math.abs(ang) < 0.6) return 'straight';
  if (Math.abs(ang) > 2.6) return 'uturn';
  return ang > 0 ? 'right' : 'left';
}

/** Cubic Bezier from (x0, z0) heading d0 to (x1, z1) heading d1, sampled into points. */
function bezier(x0: number, z0: number, d0: [number, number], x1: number, z1: number, d1: [number, number], turn: Turn): XZ[] {
  const chord = Math.hypot(x1 - x0, z1 - z0);
  const k = turn === 'uturn' ? Math.max(3, chord) : turn === 'straight' ? chord / 3 : chord * 0.39;
  const c1x = x0 + d0[0] * k, c1z = z0 + d0[1] * k;
  const c2x = x1 - d1[0] * k, c2z = z1 - d1[1] * k;
  const n = Math.max(2, Math.min(18, Math.ceil((chord + (turn === 'straight' ? 0 : chord * 0.6)) / 1.6)));
  const out: XZ[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const b0 = u * u * u, b1 = 3 * u * u * t, b2 = 3 * u * t * t, b3 = t * t * t;
    out.push([b0 * x0 + b1 * c1x + b2 * c2x + b3 * x1, b0 * z0 + b1 * c1z + b2 * c2z + b3 * z1]);
  }
  return out;
}

/** Smallest radius of curvature along a polyline (from consecutive triples), m. */
function minRadius(p: readonly XZ[]): number {
  let r = Infinity;
  for (let i = 1; i + 1 < p.length; i++) {
    const [ax, az] = p[i - 1], [bx, bz] = p[i], [cx, cz] = p[i + 1];
    const ab = Math.hypot(bx - ax, bz - az), bc = Math.hypot(cx - bx, cz - bz), ca = Math.hypot(ax - cx, az - cz);
    const area2 = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax));
    if (area2 < 1e-6) continue;
    r = Math.min(r, (ab * bc * ca) / (2 * area2));
  }
  return r;
}

function segDist2(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): number {
  // Intersecting segments: 0.
  const d1 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx), d2 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
  const d3 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax), d4 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  const pd = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => {
    const vx = rx - qx, vz = rz - qz, l2 = vx * vx + vz * vz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - qx) * vx + (pz - qz) * vz) / l2)) : 0;
    return (px - qx - vx * t) ** 2 + (pz - qz - vz * t) ** 2;
  };
  return Math.min(pd(ax, az, cx, cz, dx, dz), pd(bx, bz, cx, cz, dx, dz), pd(cx, cz, ax, az, bx, bz), pd(dx, dz, ax, az, bx, bz));
}

/** Closest approach of two lane polylines (m). */
function laneDistance(a: Lane, b: Lane, limit: number): number {
  let best = Infinity;
  const lim2 = limit * limit;
  for (let i = 0; i + 3 < a.pts.length; i += 2) {
    const ax = a.pts[i], az = a.pts[i + 1], bx = a.pts[i + 2], bz = a.pts[i + 3];
    for (let j = 0; j + 3 < b.pts.length; j += 2) {
      const cx = b.pts[j], cz = b.pts[j + 1], dx = b.pts[j + 2], dz = b.pts[j + 3];
      // Cheap reject on boxes.
      if (Math.min(ax, bx) - limit > Math.max(cx, dx) || Math.min(cx, dx) - limit > Math.max(ax, bx)) continue;
      if (Math.min(az, bz) - limit > Math.max(cz, dz) || Math.min(cz, dz) - limit > Math.max(az, bz)) continue;
      const d = segDist2(ax, az, bx, bz, cx, cz, dx, dz);
      if (d < best) { best = d; if (best < lim2 * 0.01) return Math.sqrt(best); }
    }
  }
  return Math.sqrt(best);
}

/** Arc length where a lane's polyline first crosses segment (x0, z0)–(x1, z1), or -1. */
function crossAt(l: Lane, x0: number, z0: number, x1: number, z1: number): number {
  const ux = x1 - x0, uz = z1 - z0;
  for (let i = 0; i + 3 < l.pts.length; i += 2) {
    const ax = l.pts[i], az = l.pts[i + 1], vx = l.pts[i + 2] - ax, vz = l.pts[i + 3] - az;
    const den = vx * uz - vz * ux;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((x0 - ax) * uz - (z0 - az) * ux) / den;
    const u = ((x0 - ax) * vz - (z0 - az) * vx) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
      const k = i >> 1;
      return l.cum[k] + (l.cum[k + 1] - l.cum[k]) * t;
    }
  }
  return -1;
}

/** Straight on, lane to lane: `n` incoming lanes from index `first` on, into `nOut` (each has at least one partner). */
function laneToLane(first: number, n: number, nOut: number): [number, number][] {
  return Array.from({ length: Math.max(n, nOut) }, (_, k) => [first + Math.min(k, n - 1), Math.min(k, nOut - 1)]);
}

/** Paths closer than this (m) through a junction conflict: two vehicles can't be on them at once. */
export const CONFLICT_DISTANCE = 2.3;

/** A link shorter than 40 m between two signalised nodes (a divided road's median): no light of its own. */
function signalLink(t: Traffic, edge: number): boolean {
  const e = t.edges[edge];
  return e.a !== e.b && t.nodes[e.a].control === 'signal' && t.nodes[e.b].control === 'signal' && lineLength(e.points) < 40;
}

/**
 * The control each approach obeys. With signed approaches in the data (Traffic.approaches, from OSM signs),
 * exactly the listed approaches stop or give way and the others have right of way; every approach listed as
 * stop makes an all-way stop. Without them (older data, the stub), a stop or yield junction joining roads of
 * different classes is taken as a two-way stop for the minor roads. At unsigned junctions minor roads give
 * way to a major one.
 */
function effectiveControls(t: Traffic, node: number, apps: Approach[], signed: Map<number, Map<number, 'stop' | 'yield'>> | null): { allWay: boolean } {
  const ctl = t.nodes[node].control;
  if (apps.length === 0) return { allWay: false };
  const maxRank = Math.max(...apps.map((a) => a.rank));
  const mixed = apps.some((a) => a.rank !== maxRank);
  const degree = apps.length;
  const signs = signed?.get(node);
  if (ctl !== 'signal' && signs && signs.size > 0) {
    for (const a of apps) {
      const sgn = signs.get(a.edge);
      a.control = sgn ?? (ctl === 'none' && mixed && a.rank < maxRank ? 'yield' : 'none');
    }
    return { allWay: apps.length >= 2 && apps.every((a) => a.control === 'stop') };
  }
  for (const a of apps) {
    if (ctl === 'signal') a.control = signalLink(t, a.edge) ? 'none' : 'signal';
    else if (ctl === 'stop') a.control = mixed && a.rank === maxRank ? 'none' : 'stop';
    else if (ctl === 'yield') a.control = mixed && a.rank === maxRank ? 'none' : 'yield';
    else a.control = degree >= 2 && mixed && a.rank < maxRank ? 'yield' : 'none';
  }
  return { allWay: ctl === 'stop' && !mixed };
}

/**
 * Builds the lane graph: edge lanes (offset right-hand from the centre line, trimmed at junctions), turn
 * connectors (smooth curves from each approach lane to the exit lanes it may use: right turns from the
 * rightmost lane, left turns from the leftmost, straight lane to lane; U-turns only at dead ends), stop lines,
 * effective approach control, turn conflicts and the crossings on each lane.
 */
export function buildLaneGraph(t: Traffic, opts: LaneOptions = {}): LaneGraph {
  const maxSeg = opts.maxSeg ?? 4;
  const lanes: Lane[] = [];
  const trims = junctionTrims(t);
  const layouts = t.edges.map((e) => edgeLayout(e));
  const edgeLanes = t.edges.map(() => ({ ab: [] as number[], ba: [] as number[] }));
  const ends = nodeEnds(t);

  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const n of t.nodes) { minX = Math.min(minX, n.x); maxX = Math.max(maxX, n.x); minZ = Math.min(minZ, n.z); maxZ = Math.max(maxZ, n.z); }
  if (!Number.isFinite(minX)) { minX = minZ = 0; maxX = maxZ = 0; }

  // Edge lanes.
  t.edges.forEach((e, ei) => {
    const L = lineLength(clean(e.points));
    const centre = cutLine(e.points, trims.a[ei], L - trims.b[ei]);
    const lay = layouts[ei];
    const speed = e.speed > 0 ? e.speed : DEFAULT_SPEED[e.kind] ?? 8.9;
    const rank = RANK[e.kind] ?? 1;
    lay.ab.forEach((off, k) => {
      const p = densify(offsetLine(centre, off), maxSeg);
      const arr = toArrays(p);
      const id = lanes.length;
      lanes.push({
        id, kind: 'edge', edge: ei, dir: 1, index: k, fromNode: e.a, toNode: e.b, ...arr, width: lay.laneWidth, speed,
        next: [], prev: [], turn: null, from: -1, to: -1, approach: -1, rank,
      });
      edgeLanes[ei].ab.push(id);
    });
    const rev = [...centre].reverse();
    lay.ba.forEach((off, k) => {
      const p = densify(offsetLine(rev, -off), maxSeg);
      const arr = toArrays(p);
      const id = lanes.length;
      lanes.push({
        id, kind: 'edge', edge: ei, dir: -1, index: k, fromNode: e.b, toNode: e.a, ...arr, width: lay.laneWidth, speed,
        next: [], prev: [], turn: null, from: -1, to: -1, approach: -1, rank,
      });
      edgeLanes[ei].ba.push(id);
    });
  });
  const edgeLaneCount = lanes.length;

  // Approaches with stop lines.
  const approaches: Approach[] = [];
  const nodeApps: number[][] = t.nodes.map(() => []);
  t.edges.forEach((e, ei) => {
    for (const dir of [1, -1] as Dir[]) {
      const ids = dir === 1 ? edgeLanes[ei].ab : edgeLanes[ei].ba;
      if (ids.length === 0) continue;
      const node = dir === 1 ? e.b : e.a;
      const lay = layouts[ei];
      const L = lineLength(clean(e.points));
      const sStop = dir === 1 ? L - trims.b[ei] : trims.a[ei];
      const c = pointOnLine(clean(e.points), sStop);
      const dx = c.dx * dir, dz = c.dz * dir;
      const rx = -dz, rz = dx;
      // Offsets in the travel frame (+ = right of travel).
      const offs = (dir === 1 ? lay.ab : lay.ba.map((o) => -o));
      const rightEdge = offs[0] + lay.laneWidth / 2, leftEdge = offs[offs.length - 1] - lay.laneWidth / 2;
      const id = approaches.length;
      approaches.push({
        id, node, edge: ei, dir, lanes: ids, control: 'none', rank: RANK[e.kind] ?? 1,
        x: c.x + rx * (leftEdge + rightEdge) / 2, z: c.z + rz * (leftEdge + rightEdge) / 2, dx, dz,
        left: [c.x + rx * leftEdge, c.z + rz * leftEdge], right: [c.x + rx * rightEdge, c.z + rz * rightEdge],
        turns: [],
      });
      for (const l of ids) lanes[l].approach = id;
      nodeApps[node].push(id);
    }
  });

  // Signed approaches from the data: node → edge → sign.
  let signed: Map<number, Map<number, 'stop' | 'yield'>> | null = null;
  if (t.approaches) {
    signed = new Map();
    for (const sa of t.approaches) {
      let m = signed.get(sa.node);
      if (!m) signed.set(sa.node, (m = new Map()));
      m.set(sa.edge, sa.control);
    }
  }

  // Junctions and turn connectors.
  const junctions: Junction[] = [];
  const tmp = { x: 0, z: 0, dx: 0, dz: 0 };
  for (let ni = 0; ni < t.nodes.length; ni++) {
    const degree = ends[ni].length;
    const apps = nodeApps[ni].map((i) => approaches[i]);
    const { allWay } = effectiveControls(t, ni, apps, signed);
    const n = t.nodes[ni];
    const margin = 60;
    const boundary = degree === 1 && (n.x - minX < margin || maxX - n.x < margin || n.z - minZ < margin || maxZ - n.z < margin);
    const turns: number[] = [];
    // Exits: edge lanes starting at this node, grouped by edge.
    const exits: { edge: number; lanes: number[] }[] = [];
    for (const end of ends[ni]) {
      const ids = end.atA ? edgeLanes[end.edge].ab : edgeLanes[end.edge].ba;
      if (ids.length) exits.push({ edge: end.edge, lanes: ids });
    }
    for (const app of apps) {
      const inL = app.lanes;
      const nIn = inL.length;
      const lastIn = lanes[inL[0]];
      lanePoint(lastIn, lastIn.length, tmp);
      const d0: [number, number] = [tmp.dx, tmp.dz];
      const otherExits = exits.filter((x) => x.edge !== app.edge);
      const candidates: { turn: Turn; nOut: number; pairs: [number, number][]; exLanes: number[] }[] = [];
      for (const ex of exits) {
        const sameEdge = ex.edge === app.edge;
        if (sameEdge && (otherExits.length > 0 || boundary)) continue; // U-turns only at dead ends
        const first = lanes[ex.lanes[0]];
        lanePoint(first, 0, tmp);
        const d1: [number, number] = [tmp.dx, tmp.dz];
        const turn: Turn = sameEdge ? 'uturn' : degree === 2 ? 'straight' : classify(d0[0], d0[1], d1[0], d1[1]);
        const nOut = ex.lanes.length;
        const pairs: [number, number][] = [];
        if (turn === 'right') pairs.push([0, 0]);
        else if (turn === 'left' || turn === 'uturn') pairs.push([nIn - 1, nOut - 1]);
        else pairs.push(...laneToLane(0, nIn, nOut));
        candidates.push({ turn, nOut, pairs, exLanes: ex.lanes });
      }
      // A fork: the right lanes go to the right branch and the left ones to the left, so that their paths don't cross.
      const ahead = candidates.filter((c) => c.turn === 'straight');
      if (ahead.length === 2 && nIn > 1) {
        const side = (c: (typeof ahead)[number]) => {
          const l = lanes[c.exLanes[0]];
          lanePoint(l, Math.min(12, l.length), tmp);
          return (tmp.z - lastIn.pts[lastIn.pts.length - 1]) * d0[0] - (tmp.x - lastIn.pts[lastIn.pts.length - 2]) * d0[1];
        };
        const [r, l] = ahead.sort((a, b) => side(b) - side(a));
        let toR = Math.min(nIn, r.nOut), fromL = Math.max(0, nIn - l.nOut);
        if (toR < fromL) { if (r.nOut > l.nOut) toR = fromL; else fromL = toR; }
        r.pairs = laneToLane(0, toR, r.nOut);
        l.pairs = laneToLane(fromL, nIn - fromL, l.nOut);
      }
      // Every incoming lane needs a way out: a lane the lane rules left without a turn takes the nearest exit
      // lane of the straightest exit.
      for (let i = 0; i < nIn; i++) {
        if (candidates.some((c) => c.pairs.some((p) => p[0] === i))) continue;
        const pref: Turn[] = ['straight', i === 0 ? 'right' : 'left', i === 0 ? 'left' : 'right', 'uturn'];
        const c = pref.map((k) => candidates.find((x) => x.turn === k)).find((x) => x);
        if (c) c.pairs.push([i, Math.min(c.nOut - 1, Math.max(0, i - (nIn - c.nOut)))]);
      }
      for (const { turn, pairs, exLanes } of candidates) {
        for (const [i, j] of pairs) {
          const a = lanes[inL[i]], b = lanes[exLanes[j]];
          const ax = a.pts[a.pts.length - 2], az = a.pts[a.pts.length - 1];
          lanePoint(a, a.length, tmp);
          const da: [number, number] = [tmp.dx, tmp.dz];
          lanePoint(b, 0, tmp);
          const db: [number, number] = [tmp.dx, tmp.dz];
          const pts = bezier(ax, az, da, b.pts[0], b.pts[1], db, turn);
          const arr = toArrays(pts);
          const r = minRadius(pts);
          const corner = Math.sqrt(2.6 * Math.max(4, r));
          const id = lanes.length;
          lanes.push({
            id, kind: 'turn', edge: -1, dir: 1, index: -1, fromNode: ni, toNode: ni, ...arr,
            width: Math.min(a.width, b.width), speed: Math.max(2.5, Math.min(a.speed, b.speed, corner)),
            next: [b.id], prev: [a.id], turn, from: a.id, to: b.id, approach: app.id, rank: Math.min(a.rank, b.rank),
          });
          a.next.push(id);
          b.prev.push(id);
          app.turns.push(id);
          turns.push(id);
        }
      }
    }
    // Conflicts between turns.
    const m = turns.length;
    const conflicts = new Uint8Array(m * m);
    for (let i = 0; i < m; i++) {
      for (let j = i + 1; j < m; j++) {
        const A = lanes[turns[i]], B = lanes[turns[j]];
        let c = false;
        if (A.from === B.from) c = false; // same queue: car following handles it
        else if (A.to === B.to) c = true; // merging into one lane
        else {
          const appA = approaches[A.approach], appB = approaches[B.approach];
          const opposite = appA.dx * appB.dx + appA.dz * appB.dz < -0.7;
          if (opposite && A.turn === 'left' && B.turn === 'left') c = false; // opposing lefts pass each other
          else if (A.approach === B.approach && A.turn === 'straight' && B.turn === 'straight') c = false;
          else c = laneDistance(A, B, CONFLICT_DISTANCE) < CONFLICT_DISTANCE;
        }
        if (c) { conflicts[i * m + j] = 1; conflicts[j * m + i] = 1; }
      }
    }
    junctions.push({ node: ni, degree, approaches: nodeApps[ni], turns, conflicts, allWay, boundary });
  }

  const turnLocal = new Int32Array(lanes.length).fill(-1);
  for (const j of junctions) j.turns.forEach((id, k) => { turnLocal[id] = k; });

  // Crossings on lanes: wherever a lane path cuts the crosswalk's line across the road (edge lanes, and the turns
  // through a junction when the crosswalk sits between the stop line and the junction).
  const laneCrossings: LaneCrossing[][] = lanes.map(() => []);
  const cross = crossLines(t);
  t.crossings.forEach((c, ci) => {
    const e = t.edges[c.edge];
    if (!e) return;
    const { dx, dz, skew, half } = cross[ci];
    const nx = -dz + dx * skew, nz = dx + dz * skew, hw = e.width / 2 + 0.5;
    const x0 = c.x - nx * hw, z0 = c.z - nz * hw, x1 = c.x + nx * hw, z1 = c.z + nz * hw;
    const cand = [...edgeLanes[c.edge].ab, ...edgeLanes[c.edge].ba, ...junctions[e.a].turns, ...junctions[e.b].turns];
    for (const id of cand) {
      const s = crossAt(lanes[id], x0, z0, x1, z1);
      if (s >= 0) laneCrossings[id].push({ crossing: ci, s, half });
    }
  });
  for (const list of laneCrossings) list.sort((x, y) => x.s - y.s);

  return {
    lanes, edgeLaneCount, approaches, junctions, edgeLanes, layouts, trimA: trims.a, trimB: trims.b, turnLocal,
    laneCrossings, bounds: { minX, minZ, maxX, maxZ },
  };
}

// ---------------------------------------------------------------------------------------------------------
// Parking

export interface ParkingSlot {
  x: number;
  z: number;
  /** three.js rotation.y of a car parked here facing its side's direction of travel (0 faces north, -z). */
  yaw: number;
  edge: number;
  /** Which kerb: 1 = right of a → b, -1 = left of a → b. */
  side: 1 | -1;
  /** Distance along the edge centre line from node a. */
  s: number;
}

export interface ParkingRun {
  edge: number;
  side: 1 | -1;
  /** Parked-car centre line (in the edge's a → b direction). */
  points: XZ[];
  slots: ParkingSlot[];
}

/** Small deterministic hash in [0, 1). */
export function hash01(a: number, b = 0, c = 0): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Kerbside parking: slots of PARK_SLOT metres along edges with parking, kept clear of junctions (6 m past the
 * stop line), crosswalks (5 m each side), bus stops (18 m before, 8 m after) and the odd driveway.
 */
export function parkingRuns(t: Traffic, g: LaneGraph): ParkingRun[] {
  const runs: ParkingRun[] = [];
  t.edges.forEach((e, ei) => {
    const lay = g.layouts[ei];
    const line = clean(e.points);
    const L = lineLength(line);
    const from = g.trimA[ei] + 6, to = L - g.trimB[ei] - 6;
    if (to - from < PARK_SLOT) return;
    const blocked: [number, number][] = [];
    t.crossings.forEach((c) => { if (c.edge === ei) blocked.push([c.t * L - c.width / 2 - 5, c.t * L + c.width / 2 + 5]); });
    const stops = t.busStops.filter((b) => b.edge === ei);
    for (const side of [1, -1] as const) {
      const off = side === 1 ? lay.parkRight : lay.parkLeft;
      if (off === null) continue;
      // Direction the parked cars face: with the traffic of that side.
      const faceAB = side === 1 ? true : !(e.lanesBA > 0);
      const blk = blocked.slice();
      for (const b of stops) {
        const sb = b.t * L;
        // Bus stops sit on the kerb of the buses' direction; block the side whose traffic runs past it.
        blk.push(faceAB ? [sb - 18, sb + 8] : [sb - 8, sb + 18]);
      }
      const points = offsetLine(cutLine(line, from, to), off);
      const slots: ParkingSlot[] = [];
      let k = 0;
      for (let s = from; s + PARK_SLOT <= to; s += PARK_SLOT, k++) {
        const mid = s + PARK_SLOT / 2;
        if (blk.some(([lo, hi]) => s + PARK_SLOT > lo && s < hi)) continue;
        if (hash01(ei, k, side) < 0.12) continue; // a driveway
        const c = pointOnLine(line, mid);
        const rx = -c.dz, rz = c.dx;
        const hx = faceAB ? c.dx : -c.dx, hz = faceAB ? c.dz : -c.dz;
        slots.push({ x: c.x + rx * off, z: c.z + rz * off, yaw: Math.atan2(-hx, -hz), edge: ei, side, s: mid });
      }
      runs.push({ edge: ei, side, points, slots });
    }
  });
  return runs;
}

// ---------------------------------------------------------------------------------------------------------
// Markings (for the street renderer)

export interface Marking {
  /** centre: double yellow between directions; lane: dashed white between same-direction lanes; stop / yield: across an approach. */
  kind: 'centre' | 'lane' | 'stop' | 'yield';
  edge: number;
  points: XZ[];
}

/** Painted lines from the same geometry the vehicles drive on. Service roads get no lane lines. */
export function roadMarkings(t: Traffic, g: LaneGraph): Marking[] {
  const out: Marking[] = [];
  t.edges.forEach((e, ei) => {
    const lay = g.layouts[ei];
    const L = lineLength(clean(e.points));
    const centre = cutLine(e.points, g.trimA[ei], L - g.trimB[ei]);
    if (e.kind !== 'service' && lay.divider !== null) out.push({ kind: 'centre', edge: ei, points: offsetLine(centre, lay.divider) });
    if (e.kind === 'service') return;
    for (let k = 0; k + 1 < lay.ab.length; k++) out.push({ kind: 'lane', edge: ei, points: offsetLine(centre, (lay.ab[k] + lay.ab[k + 1]) / 2) });
    for (let k = 0; k + 1 < lay.ba.length; k++) out.push({ kind: 'lane', edge: ei, points: offsetLine(centre, (lay.ba[k] + lay.ba[k + 1]) / 2) });
  });
  for (const a of g.approaches) {
    if (a.control === 'signal' || a.control === 'stop') out.push({ kind: 'stop', edge: a.edge, points: [a.left, a.right] });
    else if (a.control === 'yield') out.push({ kind: 'yield', edge: a.edge, points: [a.left, a.right] });
  }
  return out;
}
