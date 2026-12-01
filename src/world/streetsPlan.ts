/**
 * Street layout, planned from the shared lane geometry (src/traffic/lanes.ts) so every painted line, kerb and
 * signal head agrees with where the vehicles drive and stop. Pure (no three.js): the street renderer
 * (streets.ts) turns this plan into meshes.
 *
 * - Junctions: each node's road ends sorted round it; neighbouring ends meet at a rounded kerb corner (a fillet
 *   tangent to both kerbs), a mitred outer bend, or a straight kerb. Each road's asphalt starts at its "mouth"
 *   (where both corner kerbs have become straight); the junction area inside the mouths is one polygon.
 * - Kerb runs: polylines along every kerb (road sides between corners, and the corners), oriented so the
 *   sidewalk side is on the right of travel. Sidewalks where the walking graph has a sidewalk or footway
 *   alongside; kerbs where there is a sidewalk, parking or a median. Ramps where crosswalks meet the kerb.
 * - Markings: centre and lane lines from roadMarkings(), stop bars and yield teeth from the approaches,
 *   crosswalks at the crossings (continental bars at signals, on major roads and mid-block, parallel lines
 *   elsewhere), manhole covers and kerb inlets.
 * - Signals: a mast arm on the far right of each signalised approach with one head per approach lane over the
 *   lanes it feeds, a pole-mounted head on the same pole, pedestrian heads at both ends of signalised crossings.
 * - Signs (World.details.signs) on posts, kept out of the carriageway; street-name blades along their streets.
 * - Fire hydrants at corners and wooden utility poles with wires along residential streets.
 *
 * Coordinates: x east, z south. Yaw is three.js rotation.y; a face with yaw looks along (-sin yaw, -cos yaw).
 */
import type { Details, RoadEdge, SignKind, Traffic, XZ } from '../data/types';
import { cutLine, densify, hash01, lineLength, offsetLine, RANK, roadMarkings, type LaneGraph } from '../traffic/lanes';
import { planSignals, type SignalPlan } from '../traffic/signals';

// ---------------------------------------------------------------------------------------------------------
// Constants

/** Kerb height above the gutter (m). The lidar ground already rises behind the kerb; the sidewalk meets it. */
export const KERB_H = 0.13;
/** Kerb stone top width (m). */
export const KERB_TOP = 0.16;
/** Concrete sidewalk width on commercial and campus streets (m, from the kerb face). */
export const WALK_FULL = 3.0;
/** Residential: planter strip then a sidewalk (m from the kerb face). */
export const PLANTER_TO = 1.05;
export const WALK_RES = 2.6;
/** Asphalt / paint lift above the ground (m). */
export const ROAD_LIFT = 0.02;
export const PAINT_LIFT = 0.03;
/** Curb ramp: flat width either side of the crosswalk line and flare length (m). */
export const RAMP_HALF = 1.2;
export const RAMP_FLARE = 0.9;
/** Line widths (m). */
export const LINE_W = 0.1;
export const STOP_W = 0.45;
/** Lane line dash and gap (m). */
export const DASH = 3;
export const GAP = 9;

// ---------------------------------------------------------------------------------------------------------
// Small geometry helpers

const TAU = Math.PI * 2;

function cleanLine(p0: readonly XZ[]): XZ[] {
  const out: XZ[] = [];
  for (const q of p0) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(q[0] - last[0], q[1] - last[1]) > 1e-4) out.push([q[0], q[1]]);
  }
  if (out.length === 1) out.push([out[0][0] + 1e-3, out[0][1]]);
  return out;
}

function cumLength(p: readonly XZ[]): number[] {
  const c = [0];
  for (let i = 1; i < p.length; i++) c.push(c[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return c;
}

/** Point and unit direction at arc length s on a polyline with cumulative lengths `cum`. */
export function sampleLine(p: readonly XZ[], cum: readonly number[], s: number): { x: number; z: number; dx: number; dz: number } {
  const n = p.length;
  if (n < 2) return { x: p[0]?.[0] ?? 0, z: p[0]?.[1] ?? 0, dx: 1, dz: 0 };
  let i = 1;
  if (s >= cum[n - 1]) i = n - 1;
  else if (s > 0) { let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; } i = hi; }
  const seg = cum[i] - cum[i - 1];
  const t = seg > 0 ? Math.max(0, Math.min(1, (s - cum[i - 1]) / seg)) : 0;
  const dx = p[i][0] - p[i - 1][0], dz = p[i][1] - p[i - 1][1], l = Math.hypot(dx, dz) || 1;
  return { x: p[i - 1][0] + dx * t, z: p[i - 1][1] + dz * t, dx: dx / l, dz: dz / l };
}

/** Intersection of segment p0→p1 with segment q0→q1: parameters along each, or null. */
function segSeg(p0x: number, p0z: number, p1x: number, p1z: number, q0x: number, q0z: number, q1x: number, q1z: number): [number, number] | null {
  const rx = p1x - p0x, rz = p1z - p0z, sx = q1x - q0x, sz = q1z - q0z;
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-12) return null;
  const qpx = q0x - p0x, qpz = q0z - p0z;
  const t = (qpx * sz - qpz * sx) / den, u = (qpx * rz - qpz * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}

/** Intersection of two infinite lines (point + direction): parameters along each, or null when parallel. */
function lineLine(px: number, pz: number, dx: number, dz: number, qx: number, qz: number, ex: number, ez: number): [number, number] | null {
  const den = dx * ez - dz * ex;
  if (Math.abs(den) < 1e-6) return null;
  const wx = qx - px, wz = qz - pz;
  return [(wx * ez - wz * ex) / den, (wx * dz - wz * dx) / den];
}

export function pointInPoly(x: number, z: number, poly: readonly XZ[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Yaw (three.js rotation.y) whose face looks along (fx, fz). */
export function yawFacing(fx: number, fz: number): number {
  return Math.atan2(-fx, -fz);
}

/** Unit direction a face with this yaw looks along. */
export function faceDir(yaw: number): [number, number] {
  return [-Math.sin(yaw), -Math.cos(yaw)];
}

/** Segments in a uniform grid for radius queries. */
export class SegGrid {
  readonly ax: number[] = [];
  readonly az: number[] = [];
  readonly bx: number[] = [];
  readonly bz: number[] = [];
  readonly tag: number[] = [];
  readonly sub: number[] = [];
  private readonly cells = new Map<number, number[]>();
  private seen = new Int32Array(0);
  private mark = 0;
  constructor(readonly size = 16) {}
  private key(ix: number, iz: number) { return (ix + 32768) * 65536 + (iz + 32768); }
  add(x0: number, z0: number, x1: number, z1: number, tag: number, sub = 0): number {
    const id = this.ax.length;
    this.ax.push(x0); this.az.push(z0); this.bx.push(x1); this.bz.push(z1); this.tag.push(tag); this.sub.push(sub);
    const s = this.size;
    const i0 = Math.floor(Math.min(x0, x1) / s), i1 = Math.floor(Math.max(x0, x1) / s);
    const j0 = Math.floor(Math.min(z0, z1) / s), j1 = Math.floor(Math.max(z0, z1) / s);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = this.key(i, j);
      let l = this.cells.get(k);
      if (!l) this.cells.set(k, (l = []));
      l.push(id);
    }
    return id;
  }
  /** Calls fn once for each segment whose cell lies within r of (x, z). */
  near(x: number, z: number, r: number, fn: (id: number) => void): void {
    if (this.seen.length < this.ax.length) this.seen = new Int32Array(this.ax.length + 256);
    const m = ++this.mark;
    const s = this.size;
    const i0 = Math.floor((x - r) / s), i1 = Math.floor((x + r) / s), j0 = Math.floor((z - r) / s), j1 = Math.floor((z + r) / s);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const l = this.cells.get(this.key(i, j));
      if (!l) continue;
      for (const id of l) { if (this.seen[id] !== m) { this.seen[id] = m; fn(id); } }
    }
  }
  /** Distance from (x, z) to segment id, and the parameter along it. */
  dist(id: number, x: number, z: number): { d: number; t: number } {
    const ax = this.ax[id], az = this.az[id], vx = this.bx[id] - ax, vz = this.bz[id] - az;
    const l2 = vx * vx + vz * vz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2)) : 0;
    return { d: Math.hypot(x - ax - vx * t, z - az - vz * t), t };
  }
}

// ---------------------------------------------------------------------------------------------------------
// Road ends and junction shapes

/** One road edge leaving a node: its polyline oriented away from the node. */
export interface RoadEnd {
  edge: number;
  node: number;
  atA: boolean;
  line: XZ[];
  cum: number[];
  len: number;
  /** Half the carriageway width. */
  hw: number;
  /** Leaving direction (~8 m out) and its angle atan2(uz, ux). */
  ux: number;
  uz: number;
  ang: number;
  rank: number;
  /** Kerbside parking on the right / left of the leaving direction. */
  parkRight: boolean;
  parkLeft: boolean;
  /** Distance from the node where the asphalt ribbon starts, and where the right / left straight kerbs start. */
  mouth: number;
  sRight: number;
  sLeft: number;
}

/** Point on an end's kerb: side +1 = right of the leaving direction, -1 = left, 0 = centre line. */
export function endKerb(e: RoadEnd, s: number, side: number): { x: number; z: number; dx: number; dz: number } {
  const q = sampleLine(e.line, e.cum, s);
  return { x: q.x - q.dz * side * e.hw, z: q.z + q.dx * side * e.hw, dx: q.dx, dz: q.dz };
}

export type CornerKind = 'fillet' | 'mitre' | 'straight';

/** The kerb between two neighbouring road ends at a node, from end `left`'s left kerb to end `right`'s right kerb. */
export interface Corner {
  node: number;
  kind: CornerKind;
  /** End ids (into StreetPlan.ends): the corner runs along `right`'s right kerb and `left`'s left kerb. */
  right: number;
  left: number;
  /** Angle between the two ends (rad, from `right` round to `left`). */
  angle: number;
  /** Kerb points, sidewalk on the right of travel. */
  pts: XZ[];
}

export interface JunctionShape {
  node: number;
  x: number;
  z: number;
  /** End ids sorted by angle. */
  ends: number[];
  corners: Corner[];
  /** Asphalt outline (mouths and kerbs), wound by increasing angle round the node. Empty for dead ends. */
  ring: XZ[];
  /** Number of ring points on each end's mouth (equal to that road ribbon's columns + 1), in `ends` order. */
}

function leaveDir(line: readonly XZ[], cum: readonly number[]): [number, number] {
  const L = cum[cum.length - 1];
  const q = sampleLine(line, cum, Math.min(8, L * 0.5));
  const dx = q.x - line[0][0], dz = q.z - line[0][1], l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}

/** Columns across a road ribbon (segments). */
export function ribbonCols(width: number): number {
  return Math.max(2, Math.ceil(width / 1.8));
}

function filletRadius(a: RoadEnd, b: RoadEnd): number {
  if (a.rank === 0 || b.rank === 0) return 2.5;
  if (a.rank === 2 || b.rank === 2) return 6;
  return 4.5;
}

function bezier2(a: XZ, c: XZ, b: XZ, n: number): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
  }
  return out;
}

/**
 * Road ends per node and the junction shapes: corners, mouths and the asphalt outline.
 */
export function junctionShapes(t: Traffic): { ends: RoadEnd[]; nodeEnds: number[][]; junctions: JunctionShape[] } {
  const ends: RoadEnd[] = [];
  const nodeEnds: number[][] = t.nodes.map(() => []);
  t.edges.forEach((e, ei) => {
    const fwd = cleanLine(e.points);
    for (const atA of [true, false]) {
      const line = atA ? fwd : [...fwd].reverse();
      const cum = cumLength(line);
      const [ux, uz] = leaveDir(line, cum);
      const node = atA ? e.a : e.b;
      const id = ends.length;
      ends.push({
        edge: ei, node, atA, line, cum, len: cum[cum.length - 1], hw: Math.max(1.2, e.width / 2), ux, uz, ang: Math.atan2(uz, ux),
        rank: RANK[e.kind] ?? 1, parkRight: atA ? e.parkingAB : e.parkingBA, parkLeft: atA ? e.parkingBA : e.parkingAB,
        mouth: 0, sRight: 0, sLeft: 0,
      });
      nodeEnds[node].push(id);
    }
  });
  // Longest reach into an edge from one end (the two ends never overlap).
  const cap = (e: RoadEnd) => Math.min(28, e.len * 0.45);

  interface Pending { kind: CornerKind; right: number; left: number; angle: number; sR: number; sL: number }
  const pend: Pending[][] = t.nodes.map(() => []);
  t.nodes.forEach((_, ni) => {
    const list = nodeEnds[ni];
    if (list.length < 2) return;
    list.sort((p, q) => ends[p].ang - ends[q].ang || p - q);
    for (let k = 0; k < list.length; k++) {
      const A = ends[list[k]], B = ends[list[(k + 1) % list.length]];
      const delta = (((B.ang - A.ang) % TAU) + TAU) % TAU;
      if (delta >= 0.42 && delta <= 2.7) {
        // Kerb lines: A's right, B's left (straight model from the node).
        const rAx = -A.uz, rAz = A.ux, rBx = -B.uz, rBz = B.ux;
        const wx = -rBx * B.hw - rAx * A.hw, wz = -rBz * B.hw - rAz * A.hw;
        const det = -(A.ux * B.uz - A.uz * B.ux);
        let s = 0, u = 0;
        if (Math.abs(det) > 1e-6) {
          s = (-wx * B.uz + B.ux * wz) / det;
          u = (A.ux * wz - A.uz * wx) / det;
        }
        const R = filletRadius(A, B);
        const tau = Math.min(12, R / Math.tan(delta / 2));
        const sR = Math.min(cap(A), Math.max(0, s) + tau), sL = Math.min(cap(B), Math.max(0, u) + tau);
        pend[ni].push({ kind: 'fillet', right: list[k], left: list[(k + 1) % list.length], angle: delta, sR, sL });
      } else {
        pend[ni].push({ kind: delta > Math.PI && delta < 4.0 ? 'mitre' : 'straight', right: list[k], left: list[(k + 1) % list.length], angle: delta, sR: 0, sL: 0 });
      }
    }
  });
  // Mouths: where both kerbs of an end are straight.
  for (const list of pend) for (const c of list) {
    const A = ends[c.right], B = ends[c.left];
    A.mouth = Math.max(A.mouth, c.sR);
    B.mouth = Math.max(B.mouth, c.sL);
  }
  for (const list of pend) for (const c of list) {
    const A = ends[c.right], B = ends[c.left];
    A.sRight = c.kind === 'fillet' ? c.sR : A.mouth;
    B.sLeft = c.kind === 'fillet' ? c.sL : B.mouth;
  }

  const junctions: JunctionShape[] = t.nodes.map((n, ni) => {
    const list = nodeEnds[ni];
    const corners: Corner[] = [];
    const ring: XZ[] = [];
    if (list.length < 2) return { node: ni, x: n.x, z: n.z, ends: list, corners, ring };
    for (const c of pend[ni]) {
      const A = ends[c.right], B = ends[c.left];
      let pts: XZ[];
      if (c.kind === 'fillet') {
        const ta = endKerb(A, c.sR, 1), tb = endKerb(B, c.sL, -1);
        // Control point: where the two kerb tangents meet (behind both tangent points), else their mid-point.
        const hit = lineLine(tb.x, tb.z, -tb.dx, -tb.dz, ta.x, ta.z, -ta.dx, -ta.dz);
        let cx: number, cz: number;
        if (hit && hit[0] > 0 && hit[1] > 0 && hit[0] < 40 && hit[1] < 40) { cx = tb.x - tb.dx * hit[0]; cz = tb.z - tb.dz * hit[0]; } else { cx = (ta.x + tb.x) / 2; cz = (ta.z + tb.z) / 2; }
        const n = Math.max(3, Math.min(10, Math.ceil(c.angle < 1.2 ? 10 : (Math.PI - c.angle) * 4 + 3)));
        pts = bezier2([tb.x, tb.z], [cx, cz], [ta.x, ta.z], n);
      } else {
        const ra = endKerb(A, A.mouth, 1), lb = endKerb(B, B.mouth, -1);
        pts = [[lb.x, lb.z]];
        if (c.kind === 'mitre') {
          const hit = lineLine(lb.x, lb.z, -lb.dx, -lb.dz, ra.x, ra.z, -ra.dx, -ra.dz);
          if (hit && hit[0] > 0 && hit[1] > 0) {
            const mx = lb.x - lb.dx * hit[0], mz = lb.z - lb.dz * hit[0];
            if (Math.hypot(mx - n.x, mz - n.z) < 2.5 * Math.max(A.hw, B.hw)) pts.push([mx, mz]);
          }
        }
        pts.push([ra.x, ra.z]);
      }
      corners.push({ node: ni, kind: c.kind, right: c.right, left: c.left, angle: c.angle, pts });
    }
    // Asphalt outline: each end's mouth (left kerb → right kerb), then back along its right kerb to the corner,
    // round the corner, and out along the next end's left kerb.
    for (let k = 0; k < list.length; k++) {
      const A = ends[list[k]];
      const e = t.edges[A.edge];
      const cols = ribbonCols(e.width);
      for (let j = 0; j <= cols; j++) {
        const side = -1 + (2 * j) / cols;
        const p = endKerb(A, A.mouth, side);
        ring.push([p.x, p.z]);
      }
      const c = corners[k];
      if (c.kind === 'fillet') {
        // Right kerb from the mouth back to the tangent point.
        for (const s of kerbStations(A, c.pts.length ? A.sRight : A.mouth, A.mouth).reverse().slice(1)) {
          const p = endKerb(A, s, 1);
          ring.push([p.x, p.z]);
        }
        const rev = [...c.pts].reverse();
        for (let i = 1; i < rev.length - 1; i++) ring.push(rev[i]);
        const B = ends[c.left];
        for (const s of kerbStations(B, B.sLeft, B.mouth).slice(0, -1)) {
          const p = endKerb(B, s, -1);
          ring.push([p.x, p.z]);
        }
      } else if (c.pts.length === 3) {
        ring.push(c.pts[1]);
      }
    }
    return { node: ni, x: n.x, z: n.z, ends: list, corners, ring };
  });
  return { ends, nodeEnds, junctions };
}

/** Distances from s0 to s1 along an end, every ~2 m (both ends included). */
function kerbStations(_e: RoadEnd, s0: number, s1: number): number[] {
  const n = Math.max(1, Math.ceil((s1 - s0) / 2));
  const out: number[] = [];
  for (let i = 0; i <= n; i++) out.push(s0 + ((s1 - s0) * i) / n);
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Kerb runs

export interface KerbRun {
  /** Kerb line, sidewalk on the right of travel. */
  pts: XZ[];
  cum: number[];
  /** Road edge (-1 for a junction corner) and its side (1 right of a → b, -1 left). */
  edge: number;
  side: 1 | -1 | 0;
  /** Junction node for corners, else -1. */
  node: number;
  rank: number;
  parking: boolean;
  /** Planter strip and narrow sidewalk (residential) instead of full-width concrete. */
  residential: boolean;
  /** Per point: kerb present, sidewalk width from the kerb face (0 = no sidewalk). */
  kerb: Uint8Array;
  walk: Float32Array;
  /** Curb ramps (arc length of the crosswalk line, half the flat width). */
  ramps: { s: number; half: number }[];
  /** Kerb painted red (arc-length intervals). */
  red: [number, number][];
  /** Kerb inlet openings (storm drains). */
  inlets: [number, number][];
}

export interface Area { kind: 'campus' | 'downtown' | 'other' }

/** Campus core and downtown Berkeley (underground utilities, full-width concrete sidewalks). */
export function areaAt(x: number, z: number): Area['kind'] {
  if (x > -700 && x < 380 && z > -330 && z < 385) return 'campus';
  if (x < -690 && z > -420 && z < 720) return 'downtown';
  return 'other';
}

function makeRun(pts: XZ[], edge: number, side: 1 | -1 | 0, node: number, rank: number, parking: boolean, residential: boolean): KerbRun {
  const cum = cumLength(pts);
  return {
    pts, cum, edge, side, node, rank, parking, residential,
    kerb: new Uint8Array(pts.length), walk: new Float32Array(pts.length), ramps: [], red: [], inlets: [],
  };
}

// ---------------------------------------------------------------------------------------------------------
// Markings

export type PaintKind = 'white' | 'yellow';

/** A painted strip along a polyline (lines and dashes), or a filled polygon (bars, teeth, covers). */
export interface PaintLine { kind: PaintKind; pts: XZ[]; width: number }
export interface PaintPoly { kind: PaintKind | 'iron'; pts: XZ[]; /** Thin direction and half-width for anti-aliasing (0 = none). */ tx: number; tz: number; half: number }

export interface Crosswalk { crossing: number; style: 'continental' | 'lines'; x: number; z: number; dx: number; dz: number; hw: number; width: number }

// ---------------------------------------------------------------------------------------------------------
// Signals

export interface SignalHead {
  kind: 'vehicle' | 'ped';
  x: number;
  y: number;
  z: number;
  /** Face direction as a yaw. */
  yaw: number;
  /** Vehicle heads: the junction node and approach (LaneGraph id) whose light it shows. */
  node: number;
  approach: number;
  edge: number;
  /** Ped heads: the crossing. */
  crossing: number;
}

export interface SignalPole {
  x: number;
  y: number;
  z: number;
  height: number;
  /** Mast arm: direction (unit, horizontal) and length (m), at `armY` above the base; null for a plain pole. */
  arm: { dx: number; dz: number; length: number; y: number } | null;
}

// ---------------------------------------------------------------------------------------------------------
// Signs and small props

export interface SignPlate {
  kind: SignKind;
  text?: string;
  /** Face yaw. Street-name blades: the blade's long axis yaw (text on both faces). */
  yaw: number;
  /** Height of the plate centre above the ground (m). */
  y: number;
}

export interface SignPost {
  x: number;
  y: number;
  z: number;
  height: number;
  plates: SignPlate[];
}

export interface Hydrant { x: number; y: number; z: number; yaw: number }
export interface UtilityPole { x: number; y: number; z: number; /** Crossarm direction (across the street). */ ax: number; az: number; transformer: boolean }
export interface Wire { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; sag: number; radius: number }

// ---------------------------------------------------------------------------------------------------------
// The plan

export interface StreetPlan {
  traffic: Traffic;
  graph: LaneGraph;
  ends: RoadEnd[];
  junctions: JunctionShape[];
  /** Per edge: arc length range (from node a) of its asphalt ribbon, or null when the junctions cover it. */
  ribbons: ({ s0: number; s1: number } | null)[];
  runs: KerbRun[];
  lines: PaintLine[];
  polys: PaintPoly[];
  crosswalks: Crosswalk[];
  heads: SignalHead[];
  poles: SignalPole[];
  posts: SignPost[];
  hydrants: Hydrant[];
  utility: UtilityPole[];
  wires: Wire[];
  /** Bus-route edges (centre lines, full sidewalks). */
  busEdges: Set<number>;
}

export interface StreetPlanOptions {
  heightAt(x: number, z: number): number;
  signs?: Details['signs'];
  /** Signal plan (default: planSignals(traffic, graph)); only its structure is used (which crossings walk). */
  signalPlan?: SignalPlan;
}

/** Two-way roads that get a double yellow centre line: arterials, bus routes and wide streets. */
export function hasCentreLine(e: RoadEdge, bus: boolean): boolean {
  if (e.kind === 'service' || e.lanesAB === 0 || e.lanesBA === 0) return false;
  return e.kind === 'major' || bus || e.width >= 13;
}

/** Continental (ladder) bars at signals, on major roads and mid-block; two parallel lines elsewhere. */
export function crosswalkStyle(signal: boolean, kind: RoadEdge['kind'], nearJunction: boolean): 'continental' | 'lines' {
  return signal || kind === 'major' || !nearJunction ? 'continental' : 'lines';
}

export function planStreets(t: Traffic, graph: LaneGraph, opts: StreetPlanOptions): StreetPlan {
  const H = opts.heightAt;
  const { ends, nodeEnds, junctions } = junctionShapes(t);
  const busEdges = new Set<number>();
  for (const r of t.busRoutes) for (const e of r.edges) busEdges.add(e);
  const edgeEnd = (ei: number, atA: boolean) => ends[ei * 2 + (atA ? 0 : 1)];

  // ---- asphalt ribbons -------------------------------------------------------------------------------------
  const ribbons = t.edges.map((_, ei) => {
    const A = edgeEnd(ei, true), B = edgeEnd(ei, false);
    const s0 = A.mouth, s1 = A.len - B.mouth;
    return s1 - s0 > 0.3 ? { s0, s1 } : null;
  });

  // ---- road centre lines in a grid (inside-carriageway tests) ----------------------------------------------
  const roadGrid = new SegGrid(24);
  t.edges.forEach((e, ei) => {
    const p = cleanLine(e.points);
    for (let i = 1; i < p.length; i++) roadGrid.add(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1], ei);
  });
  /** Edge whose carriageway contains (x, z) (other than `skip`), with the depth inside, or -1. */
  const inRoad = (x: number, z: number, skip: number, margin = 0): number => {
    let hit = -1;
    roadGrid.near(x, z, 16, (id) => {
      const ei = roadGrid.tag[id];
      if (ei === skip || hit >= 0) return;
      if (roadGrid.dist(id, x, z).d < t.edges[ei].width / 2 + margin) hit = ei;
    });
    return hit;
  };
  // Junction outlines by their bounding circles.
  const ringGrid = new SegGrid(32);
  junctions.forEach((j, ni) => {
    if (j.ring.length < 3) return;
    let r = 0;
    for (const [x, z] of j.ring) r = Math.max(r, Math.hypot(x - j.x, z - j.z));
    ringGrid.add(j.x - r, j.z - r, j.x + r, j.z + r, ni);
  });
  const inJunction = (x: number, z: number, skipNode = -1): number => {
    let hit = -1;
    ringGrid.near(x, z, 0, (id) => {
      const ni = ringGrid.tag[id];
      if (hit >= 0 || ni === skipNode) return;
      if (x < ringGrid.ax[id] || x > ringGrid.bx[id] || z < ringGrid.az[id] || z > ringGrid.bz[id]) return;
      if (pointInPoly(x, z, junctions[ni].ring)) hit = ni;
    });
    return hit;
  };

  // ---- walking lines (sidewalk detection) ------------------------------------------------------------------
  const pedGrid = new SegGrid(16);
  {
    const pn = t.ped.nodes, pe = t.ped.edges, pk = t.ped.kind;
    for (let i = 0; i < pk.length; i++) {
      const k = pk[i];
      if (k !== 0 && k !== 1 && k !== 2 && k !== 5) continue;
      const a = pe[i * 2], b = pe[i * 2 + 1];
      pedGrid.add(pn[a * 3], pn[a * 3 + 2], pn[b * 3], pn[b * 3 + 2], i);
    }
  }
  const walkAlong = (x: number, z: number, dx: number, dz: number, r: number): boolean => {
    let ok = false;
    pedGrid.near(x, z, r, (id) => {
      if (ok) return;
      const { d } = pedGrid.dist(id, x, z);
      if (d > r) return;
      const vx = pedGrid.bx[id] - pedGrid.ax[id], vz = pedGrid.bz[id] - pedGrid.az[id], l = Math.hypot(vx, vz);
      if (l < 0.5 || Math.abs((vx * dx + vz * dz) / l) > 0.55) ok = true;
    });
    return ok;
  };

  // ---- kerb runs -------------------------------------------------------------------------------------------
  const runs: KerbRun[] = [];
  const edgeRun: [number, number][] = t.edges.map(() => [-1, -1]); // [right, left] run ids
  t.edges.forEach((e, ei) => {
    if (e.kind === 'service') return;
    const A = edgeEnd(ei, true), B = edgeEnd(ei, false);
    const mid = sampleLine(A.line, A.cum, A.len / 2);
    const residential = e.kind === 'road' && !busEdges.has(ei) && areaAt(mid.x, mid.z) === 'other';
    for (const side of [1, -1] as const) {
      const s0 = side === 1 ? A.sRight : B.sRight, s1 = side === 1 ? A.len - B.sLeft : A.len - A.sLeft;
      if (s1 - s0 < 1) continue;
      const base = side === 1 ? A.line : B.line;
      const pts = offsetLine(densify(cutLine(base, s0, s1), 4), A.hw);
      const run = makeRun(pts, ei, side, -1, RANK[e.kind] ?? 1, side === 1 ? e.parkingAB : e.parkingBA, residential);
      edgeRun[ei][side === 1 ? 0 : 1] = runs.length;
      runs.push(run);
    }
  });
  // Sidewalk, median and kerb flags per point.
  for (const run of runs) {
    const n = run.pts.length;
    const has = new Uint8Array(n);
    const median = new Uint8Array(n);
    const width = run.residential ? WALK_RES : WALK_FULL;
    for (let i = 0; i < n; i++) {
      const q = sampleLine(run.pts, run.cum, run.cum[i]);
      const ox = -q.dz, oz = q.dx; // outward = right of travel
      const [x, z] = run.pts[i];
      if (walkAlong(x + ox * 2.0, z + oz * 2.0, q.dx, q.dz, 1.7) || walkAlong(x + ox * 3.4, z + oz * 3.4, q.dx, q.dz, 1.4)) has[i] = 1;
      // Room before another carriageway or junction.
      let room = width + 0.3;
      for (const u of [1.0, 2.6]) {
        if (u > room) break;
        if (inRoad(x + ox * u, z + oz * u, run.edge, 0.2) >= 0 || inJunction(x + ox * u, z + oz * u) >= 0) { room = u - 0.5; break; }
      }
      if (room < width) median[i] = 1;
      run.walk[i] = Math.max(0, Math.min(width, room));
    }
    // Fill short gaps, drop lone points.
    fillGaps(has, 2);
    dropShort(has, 2);
    for (let i = 0; i < n; i++) {
      run.kerb[i] = has[i] || run.parking || median[i] ? 1 : 0;
      if (!has[i]) run.walk[i] = run.kerb[i] ? Math.min(run.walk[i], median[i] ? run.walk[i] : 0.6) : 0;
      else if (run.walk[i] < 0.5) run.walk[i] = Math.max(run.walk[i], 0.35);
    }
  }
  // Corners: kerb and sidewalk where the kerbs on either side have them.
  for (const j of junctions) {
    for (const c of j.corners) {
      const A = ends[c.right], B = ends[c.left];
      const rA = edgeRun[A.edge][A.atA ? 0 : 1], rB = edgeRun[B.edge][B.atA ? 1 : 0];
      const runA = rA >= 0 ? runs[rA] : null, runB = rB >= 0 ? runs[rB] : null;
      if (!runA && !runB) continue;
      // The run along A's right kerb starts at the corner (A leaving the node); B's left kerb run ends there.
      const kA = runA ? runA.kerb[0] : 0;
      const kB = runB ? runB.kerb[runB.kerb.length - 1] : 0;
      const wA = runA ? runA.walk[0] : 0, wB = runB ? runB.walk[runB.walk.length - 1] : 0;
      if (!kA && !kB) continue;
      const ea = t.edges[A.edge], eb = t.edges[B.edge];
      if (ea.kind === 'service' && eb.kind === 'service') continue;
      const run = makeRun(c.pts.length >= 2 ? c.pts : [c.pts[0], c.pts[0]], -1, 0, c.node, Math.max(A.rank, B.rank), false, false);
      const w = Math.max(wA, wB);
      for (let i = 0; i < run.pts.length; i++) {
        run.kerb[i] = 1;
        run.walk[i] = w > 0.7 ? Math.min(WALK_FULL, Math.max(w, 2.2)) : w;
        const [x, z] = run.pts[i];
        const q = sampleLine(run.pts, run.cum, run.cum[i]);
        for (const u of [0.8, 1.6, 2.4]) {
          if (u > run.walk[i]) break;
          if (inRoad(x - q.dz * u, z + q.dx * u, -1, 0.1) >= 0) { run.walk[i] = Math.max(0.35, u - 0.6); break; }
        }
      }
      // Red kerb at corners of parking streets (no stopping at the corner).
      if (j.ends.length >= 3 && (A.parkRight || B.parkLeft)) run.red.push([0, run.cum[run.cum.length - 1]]);
      runs.push(run);
    }
  }

  // ---- run segment grid (ramps, inlets) --------------------------------------------------------------------
  const runGrid = new SegGrid(16);
  runs.forEach((r, ri) => { for (let i = 1; i < r.pts.length; i++) runGrid.add(r.pts[i - 1][0], r.pts[i - 1][1], r.pts[i][0], r.pts[i][1], ri, i - 1); });

  // ---- crosswalks and ramps --------------------------------------------------------------------------------
  const crosswalks: Crosswalk[] = [];
  t.crossings.forEach((c, ci) => {
    const e = t.edges[c.edge];
    if (!e) return;
    const A = edgeEnd(c.edge, true);
    const q = sampleLine(A.line, A.cum, c.t * A.len);
    const hw = e.width / 2;
    const nodeA = t.nodes[e.a], nodeB = t.nodes[e.b];
    const dA = Math.hypot(c.x - nodeA.x, c.z - nodeA.z), dB = Math.hypot(c.x - nodeB.x, c.z - nodeB.z);
    const near = (dA < 30 && nodeEnds[e.a].length >= 3) || (dB < 30 && nodeEnds[e.b].length >= 3);
    if (e.kind !== 'service') crosswalks.push({ crossing: ci, style: crosswalkStyle(c.signal, e.kind, near), x: c.x, z: c.z, dx: q.dx, dz: q.dz, hw, width: c.width });
    // Ramps where the crosswalk meets each kerb.
    for (const side of [1, -1]) {
      const nx = -q.dz * side, nz = q.dx * side;
      const x0 = c.x + nx * Math.max(0, hw - 2.5), z0 = c.z + nz * Math.max(0, hw - 2.5);
      const x1 = c.x + nx * (hw + 3), z1 = c.z + nz * (hw + 3);
      let best = Infinity, bestRun = -1, bestS = 0;
      runGrid.near((x0 + x1) / 2, (z0 + z1) / 2, 6, (id) => {
        const hit = segSeg(x0, z0, x1, z1, runGrid.ax[id], runGrid.az[id], runGrid.bx[id], runGrid.bz[id]);
        if (!hit || hit[0] >= best) return;
        const r = runs[runGrid.tag[id]], k = runGrid.sub[id];
        best = hit[0]; bestRun = runGrid.tag[id]; bestS = r.cum[k] + (r.cum[k + 1] - r.cum[k]) * hit[1];
      });
      if (bestRun >= 0) runs[bestRun].ramps.push({ s: bestS, half: Math.min(RAMP_HALF, c.width / 2) });
    }
  });

  // ---- bus zones (red kerb) and inlets -----------------------------------------------------------------------
  t.busStops.forEach((b, bi) => {
    const e = t.edges[b.edge];
    if (!e) return;
    let reversed: boolean | null = null;
    for (const r of t.busRoutes) {
      const k = r.stops.indexOf(bi);
      if (k < 0) continue;
      const i = r.edges.indexOf(b.edge);
      if (i >= 0) { reversed = r.reversed[i]; break; }
    }
    if (reversed === null) reversed = e.lanesAB === 0;
    const ri = edgeRun[b.edge][reversed ? 1 : 0];
    if (ri < 0) return;
    const run = runs[ri];
    const A = edgeEnd(b.edge, true);
    const sAB = b.t * A.len;
    // Run arc length: right runs start at A.sRight (a → b); left runs start at B.sRight from b (b → a).
    const s = reversed ? (A.len - sAB) - edgeEnd(b.edge, false).sRight : sAB - A.sRight;
    run.red.push([s - 18, s + 8]);
  });
  for (const run of runs) {
    if (run.edge < 0 || run.cum[run.cum.length - 1] < 25 || !run.kerb[0]) continue;
    const L = run.cum[run.cum.length - 1];
    const h0 = H(run.pts[0][0], run.pts[0][1]), h1 = H(run.pts[run.pts.length - 1][0], run.pts[run.pts.length - 1][1]);
    if (Math.abs(h1 - h0) < 0.25) continue;
    const s = h1 < h0 ? L - 4.2 : 3;
    if (run.ramps.some((r) => Math.abs(r.s - s) < 4)) continue;
    run.inlets.push([s, s + 1.2]);
  }

  // ---- markings --------------------------------------------------------------------------------------------
  const lines: PaintLine[] = [];
  const polys: PaintPoly[] = [];
  for (const m of roadMarkings(t, graph)) {
    const e = t.edges[m.edge];
    if (m.kind === 'centre') {
      if (!hasCentreLine(e, busEdges.has(m.edge))) continue;
      lines.push({ kind: 'yellow', pts: offsetLine(m.points, -0.12), width: LINE_W });
      lines.push({ kind: 'yellow', pts: offsetLine(m.points, 0.12), width: LINE_W });
    } else if (m.kind === 'lane') {
      for (const d of dashes(m.points, DASH, GAP, hash01(m.edge, 5) * (DASH + GAP))) lines.push({ kind: 'white', pts: d, width: LINE_W });
    }
  }
  // Stop bars and yield teeth across each controlled approach, from its stop line out to the kerb.
  for (const a of graph.approaches) {
    if (a.control !== 'signal' && a.control !== 'stop' && a.control !== 'yield') continue;
    const e = t.edges[a.edge];
    const lay = graph.layouts[a.edge];
    const hw = e.width / 2;
    // Offsets in the travel frame (+ right of travel).
    const div = lay.divider === null ? null : (a.dir === 1 ? lay.divider : -lay.divider);
    const left = div === null ? -hw + 0.15 : div + 0.2;
    const right = hw - 0.15;
    const rx = -a.dz, rz = a.dx;
    // The approach point sits in the middle of its own lanes; recover the centre line point.
    const offs = a.dir === 1 ? lay.ab : lay.ba.map((o) => -o);
    const band = (offs[0] + offs[offs.length - 1]) / 2;
    const cx = a.x - rx * band, cz = a.z - rz * band;
    if (a.control === 'yield') {
      const depth = 0.65, base = 0.45, gap = 0.2;
      const back = 0.15;
      for (let o = left + 0.05; o + base <= right; o += base + gap) {
        const p = (u: number, v: number): XZ => [cx + rx * u - a.dx * v, cz + rz * u - a.dz * v];
        // Apex points toward the approaching driver (against the direction of travel).
        polys.push({ kind: 'white', pts: [p(o, back), p(o + base, back), p(o + base / 2, back + depth)], tx: 0, tz: 0, half: 0 });
      }
    } else {
      const v0 = 0.1, v1 = 0.1 + STOP_W;
      const p = (u: number, v: number): XZ => [cx + rx * u - a.dx * v, cz + rz * u - a.dz * v];
      polys.push({ kind: 'white', pts: [p(left, v0), p(right, v0), p(right, v1), p(left, v1)], tx: a.dx, tz: a.dz, half: STOP_W / 2 });
    }
  }
  // Crosswalk paint.
  for (const cw of crosswalks) {
    const ax = cw.dx, az = cw.dz, nx = -az, nz = ax;
    const p = (u: number, v: number): XZ => [cw.x + nx * u + ax * v, cw.z + nz * u + az * v];
    const half = cw.width / 2;
    if (cw.style === 'continental') {
      const bar = 0.6, gap = 0.6;
      const span = 2 * cw.hw - 0.6;
      const n = Math.max(1, Math.floor((span + gap) / (bar + gap)));
      const used = n * bar + (n - 1) * gap;
      for (let k = 0; k < n; k++) {
        const u0 = -used / 2 + k * (bar + gap);
        polys.push({ kind: 'white', pts: [p(u0, -half), p(u0 + bar, -half), p(u0 + bar, half), p(u0, half)], tx: nx, tz: nz, half: bar / 2 });
      }
    } else {
      const w = 0.3;
      for (const v of [-half + w / 2, half - w / 2]) {
        polys.push({ kind: 'white', pts: [p(-cw.hw + 0.2, v - w / 2), p(cw.hw - 0.2, v - w / 2), p(cw.hw - 0.2, v + w / 2), p(-cw.hw + 0.2, v + w / 2)], tx: ax, tz: az, half: w / 2 });
      }
    }
  }
  // Manhole covers in some lanes, kerb inlet grates in the gutter.
  for (let li = 0; li < graph.edgeLaneCount; li++) {
    const l = graph.lanes[li];
    if (l.rank === 0 || l.length < 30) continue;
    for (let s = 14 + hash01(li, 3) * 20; s < l.length - 10; s += 38 + hash01(li, Math.floor(s)) * 30) {
      if (hash01(li, Math.floor(s), 9) < 0.45) continue;
      const k = Math.min(l.pts.length / 2 - 1, Math.floor((s / l.length) * (l.pts.length / 2 - 1)));
      const x = l.pts[k * 2] + (hash01(li, k, 1) - 0.5) * 0.8, z = l.pts[k * 2 + 1];
      polys.push({ kind: 'iron', pts: circle(x, z, 0.33, 10), tx: 0, tz: 0, half: 0 });
    }
  }
  for (const run of runs) {
    for (const [s0, s1] of run.inlets) {
      const a = sampleLine(run.pts, run.cum, s0), b = sampleLine(run.pts, run.cum, s1);
      const ix = a.dz, iz = -a.dx; // into the road (left of travel)
      polys.push({ kind: 'iron', pts: [[a.x + ix * 0.05, a.z + iz * 0.05], [b.x + ix * 0.05, b.z + iz * 0.05], [b.x + ix * 0.5, b.z + iz * 0.5], [a.x + ix * 0.5, a.z + iz * 0.5]], tx: 0, tz: 0, half: 0 });
    }
  }

  // ---- signals ---------------------------------------------------------------------------------------------
  const sp = opts.signalPlan ?? planSignals(t, graph);
  const { heads, poles } = planSignalHeads(t, graph, sp, ends, junctions, H);

  // ---- signs -------------------------------------------------------------------------------------------------
  const laneGrid = new SegGrid(16);
  graph.lanes.forEach((l) => { for (let i = 0; i + 3 < l.pts.length; i += 2) laneGrid.add(l.pts[i], l.pts[i + 1], l.pts[i + 2], l.pts[i + 3], l.id); });
  const inLane = (x: number, z: number): boolean => {
    let hit = false;
    laneGrid.near(x, z, 4, (id) => { if (!hit && laneGrid.dist(id, x, z).d < graph.lanes[laneGrid.tag[id]].width / 2 + 0.3) hit = true; });
    return hit;
  };
  const posts = planSignPosts(t, opts.signs ?? [], H, inRoad, inJunction, junctions, inLane);

  // ---- hydrants and utility poles ------------------------------------------------------------------------------
  const hydrants: Hydrant[] = [];
  const takenGrid = new SegGrid(8);
  const taken = { push: ([x, z]: XZ) => { takenGrid.add(x, z, x, z, 0); } };
  for (const p of posts) taken.push([p.x, p.z]);
  for (const p of poles) taken.push([p.x, p.z]);
  const free = (x: number, z: number, r: number) => {
    let ok = true;
    takenGrid.near(x, z, r, (id) => { if (ok && Math.hypot(takenGrid.ax[id] - x, takenGrid.az[id] - z) < r) ok = false; });
    return ok;
  };
  const nearRamp = (run: KerbRun, s: number, r: number) => run.ramps.some((rp) => Math.abs(rp.s - s) < rp.half + RAMP_FLARE + r);
  runs.forEach((run, ri) => {
    if (run.edge < 0 || !run.kerb[0]) return;
    const L = run.cum[run.cum.length - 1];
    const tries: number[] = [];
    if (hash01(ri, 77) < 0.42 && L > 8) tries.push(2.5);
    if (L > 150 && hash01(ri, 78) < 0.7) tries.push(L * (0.4 + hash01(ri, 79) * 0.2));
    for (const s of tries) {
      const k = Math.min(run.pts.length - 1, Math.round((s / L) * (run.pts.length - 1)));
      if (!run.walk[k] || nearRamp(run, s, 1.2)) continue;
      const q = sampleLine(run.pts, run.cum, s);
      const x = q.x - q.dz * 0.55, z = q.z + q.dx * 0.55;
      if (!free(x, z, 1.5)) continue;
      taken.push([x, z]);
      hydrants.push({ x, y: H(x, z), z, yaw: yawFacing(q.dz, -q.dx) });
      run.red.push([s - 2, s + 2]);
    }
  });
  const utility: UtilityPole[] = [];
  const wires: Wire[] = [];
  const nameHash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x9e3779b1); return (h >>> 0) / 4294967296; };
  t.edges.forEach((e, ei) => {
    if (e.kind !== 'road' || busEdges.has(ei)) return;
    const A = edgeEnd(ei, true);
    const mid = sampleLine(A.line, A.cum, A.len / 2);
    if (areaAt(mid.x, mid.z) !== 'other') return;
    // One side per street, the same along its length: the north-west side or the south-east side, by name.
    const rightNW = mid.dz - mid.dx > 0; // right of a → b is (-dz, dx); north-west is (-1, -1)
    const nw = nameHash(e.name ?? `e${ei}`) < 0.5;
    const pick: 1 | -1 = rightNW === nw ? 1 : -1;
    const ri = edgeRun[ei][pick === 1 ? 0 : 1];
    if (ri < 0) return;
    const run = runs[ri];
    const L = run.cum[run.cum.length - 1];
    if (L < 20) return;
    let prev: UtilityPole | null = null;
    const n = Math.max(1, Math.round((L - 8) / 38));
    for (let k = 0; k <= n; k++) {
      let s = 4 + ((L - 8) * k) / n + (hash01(ei, k, 4) - 0.5) * 4;
      s = Math.max(2, Math.min(L - 2, s));
      if (nearRamp(run, s, 0.8)) s += 3.5;
      const q = sampleLine(run.pts, run.cum, s);
      const i = Math.min(run.pts.length - 1, Math.round((s / L) * (run.pts.length - 1)));
      if (!run.kerb[i]) { prev = null; continue; }
      const x = q.x - q.dz * 0.45, z = q.z + q.dx * 0.45;
      if (!free(x, z, 1.2)) { prev = null; continue; }
      taken.push([x, z]);
      const pole: UtilityPole = { x, y: H(x, z), z, ax: -q.dz, az: q.dx, transformer: hash01(ei, k, 6) < 0.22 };
      utility.push(pole);
      if (prev) {
        const span = Math.hypot(pole.x - prev.x, pole.z - prev.z);
        if (span < 60) {
          for (const o of [-0.75, 0, 0.75]) {
            wires.push({ x0: prev.x + prev.ax * o, y0: prev.y + 10.35, z0: prev.z + prev.az * o, x1: pole.x + pole.ax * o, y1: pole.y + 10.35, z1: pole.z + pole.az * o, sag: span * 0.011, radius: 0.011 });
          }
          for (const [hy, sg] of [[7.3, 0.02], [6.8, 0.024]] as const) {
            wires.push({ x0: prev.x - prev.ax * 0.12, y0: prev.y + hy, z0: prev.z - prev.az * 0.12, x1: pole.x - pole.ax * 0.12, y1: pole.y + hy, z1: pole.z - pole.az * 0.12, sag: span * sg, radius: 0.02 });
          }
        }
      }
      prev = pole;
    }
  });

  return { traffic: t, graph, ends, junctions, ribbons, runs, lines, polys, crosswalks, heads, poles, posts, hydrants, utility, wires, busEdges };
}

function circle(x: number, z: number, r: number, n: number): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < n; i++) out.push([x + Math.cos((i / n) * TAU) * r, z + Math.sin((i / n) * TAU) * r]);
  return out;
}

function fillGaps(a: Uint8Array, maxGap: number): void {
  let last = -1;
  for (let i = 0; i < a.length; i++) {
    if (!a[i]) continue;
    if (last >= 0 && i - last - 1 <= maxGap) for (let k = last + 1; k < i; k++) a[k] = 1;
    last = i;
  }
}

function dropShort(a: Uint8Array, minLen: number): void {
  let i = 0;
  while (i < a.length) {
    if (!a[i]) { i++; continue; }
    let j = i;
    while (j < a.length && a[j]) j++;
    if (j - i < minLen) for (let k = i; k < j; k++) a[k] = 0;
    i = j;
  }
}

/** Dashes of length `dash` every dash + gap along a polyline, starting `phase` metres into the pattern. */
export function dashes(p: readonly XZ[], dash: number, gap: number, phase = 0): XZ[][] {
  const L = lineLength(p);
  const out: XZ[][] = [];
  const period = dash + gap;
  let s = -(phase % period);
  for (; s < L; s += period) {
    const a = Math.max(0, s), b = Math.min(L, s + dash);
    if (b - a > 0.4) out.push(cutLine(p, a, b));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Signal heads

/** Approaches that show a light (signalised, not the median link of a divided road). */
export function signalApproaches(g: LaneGraph, sp: SignalPlan): number[] {
  return g.approaches.filter((a) => a.control === 'signal' && sp.approachPhase[a.id] >= 0).map((a) => a.id);
}

/**
 * The lane graph exit lanes reached going straight on from an approach, following a divided road's median link
 * (an approach with no light of its own) to the far carriageway.
 */
export function straightExit(g: LaneGraph, approach: number): number[] | null {
  let app = g.approaches[approach];
  for (let hop = 0; hop < 3; hop++) {
    const outs = app.turns.map((id) => g.lanes[id]).filter((l) => l.turn === 'straight').map((l) => l.to);
    if (outs.length === 0) return null;
    const exitEdge = g.lanes[outs[0]].edge;
    const ex = g.edgeLanes[exitEdge];
    const lanes = ex.ab.includes(outs[0]) ? ex.ab : ex.ba;
    // A median link: continue from its approach at the far node when that approach has no light.
    const first = g.lanes[lanes[0]];
    const next = first.approach >= 0 ? g.approaches[first.approach] : null;
    if (next && next.control === 'none' && g.junctions[next.node].approaches.some((id) => g.approaches[id].control === 'signal') && first.length < 40 && hop < 2) {
      app = next;
      continue;
    }
    return lanes;
  }
  return null;
}

/** Heads and poles for every signalised approach and walk-controlled crossing. */
export function planSignalHeads(t: Traffic, g: LaneGraph, sp: SignalPlan, ends: RoadEnd[], junctions: JunctionShape[], H: (x: number, z: number) => number): { heads: SignalHead[]; poles: SignalPole[] } {
  const heads: SignalHead[] = [];
  const poles: SignalPole[] = [];
  const tmp = { x: 0, z: 0, dx: 0, dz: 0 };
  const lanePt = (id: number, s: number) => {
    const l = g.lanes[id];
    let acc = 0;
    for (let k = 1; k < l.pts.length / 2; k++) {
      const x0 = l.pts[k * 2 - 2], z0 = l.pts[k * 2 - 1], x1 = l.pts[k * 2], z1 = l.pts[k * 2 + 1];
      const seg = Math.hypot(x1 - x0, z1 - z0);
      if (seg <= 0) continue;
      if (s <= acc + seg || k === l.pts.length / 2 - 1) {
        const u = Math.max(0, Math.min(1, (s - acc) / seg));
        tmp.x = x0 + (x1 - x0) * u; tmp.z = z0 + (z1 - z0) * u; tmp.dx = (x1 - x0) / seg; tmp.dz = (z1 - z0) / seg;
        return tmp;
      }
      acc += seg;
    }
    tmp.x = l.pts[0]; tmp.z = l.pts[1]; tmp.dx = 1; tmp.dz = 0;
    return tmp;
  };
  const addPole = (x: number, z: number, height: number, arm: SignalPole['arm']): SignalPole => {
    const p: SignalPole = { x, y: H(x, z), z, height, arm };
    poles.push(p);
    return p;
  };
  // Pole-mounted vehicle heads sit above the pedestrian heads that may share their pole.
  const MAST_Y = 6.3, HEAD_Y = 5.35, POLE_HEAD_Y = 3.65, PED_Y = 2.45;
  for (const id of signalApproaches(g, sp)) {
    const a = g.approaches[id];
    const fyaw = yawFacing(-a.dx, -a.dz);
    const nHeads = Math.max(1, Math.min(3, a.lanes.length));
    const exit = straightExit(g, id);
    if (exit) {
      const l0 = g.lanes[exit[0]];
      const p0 = { ...lanePt(exit[0], Math.min(1.5, l0.length * 0.3)) };
      // The kerb right of the exit lanes.
      const e = t.edges[l0.edge];
      const lay = g.layouts[l0.edge];
      const laneOff = l0.dir === 1 ? lay.ab[0] : -lay.ba[0];
      const toKerb = e.width / 2 - laneOff + 0.8;
      const rx = -p0.dz, rz = p0.dx;
      const px = p0.x + rx * toKerb, pz = p0.z + rz * toKerb;
      // Heads over the exit lanes, one per approach lane (rightmost first), lined up across the approach.
      const spots: XZ[] = [];
      for (let k = 0; k < nHeads; k++) {
        if (k < exit.length) {
          const q = lanePt(exit[k], Math.min(1.5, g.lanes[exit[k]].length * 0.3));
          spots.push([q.x, q.z]);
        } else {
          const [lx, lz] = spots[spots.length - 1];
          spots.push([lx - rx * l0.width, lz - rz * l0.width]);
        }
      }
      const far = spots[spots.length - 1];
      const dx = far[0] - px, dz = far[1] - pz, len = Math.hypot(dx, dz) || 1;
      const pole = addPole(px, pz, MAST_Y + 0.4, { dx: dx / len, dz: dz / len, length: len + 0.7, y: MAST_Y });
      for (const [x, z] of spots) heads.push({ kind: 'vehicle', x, y: pole.y + HEAD_Y, z, yaw: fyaw, node: a.node, approach: id, edge: a.edge, crossing: -1 });
      heads.push({ kind: 'vehicle', x: px - a.dx * 0.3, y: pole.y + POLE_HEAD_Y, z: pz - a.dz * 0.3, yaw: fyaw, node: a.node, approach: id, edge: a.edge, crossing: -1 });
    } else {
      // No straight-on exit (the stem of a T): poles on the far side of the junction, left and right.
      const j = junctions[a.node];
      let tFar = 0;
      const reach = 60;
      const x1 = a.x + a.dx * reach, z1 = a.z + a.dz * reach;
      for (let i = 0; i < j.ring.length; i++) {
        const p = j.ring[i], q = j.ring[(i + 1) % j.ring.length];
        const hit = segSeg(a.x, a.z, x1, z1, p[0], p[1], q[0], q[1]);
        if (hit) tFar = Math.max(tFar, hit[0] * reach);
      }
      if (tFar <= 0) tFar = 2 * Math.hypot(t.nodes[a.node].x - a.x, t.nodes[a.node].z - a.z) + 2;
      const rx = -a.dz, rz = a.dx;
      const half = Math.hypot(a.right[0] - a.left[0], a.right[1] - a.left[1]) / 2;
      for (const side of [1, -1]) {
        const x = a.x + a.dx * (tFar + 0.9) + rx * side * (half + 0.6), z = a.z + a.dz * (tFar + 0.9) + rz * side * (half + 0.6);
        const pole = addPole(x, z, POLE_HEAD_Y + 0.9, null);
        heads.push({ kind: 'vehicle', x: x - a.dx * 0.3, y: pole.y + POLE_HEAD_Y, z: z - a.dz * 0.3, yaw: fyaw, node: a.node, approach: id, edge: a.edge, crossing: -1 });
      }
    }
  }
  // Pedestrian heads: both ends of each walk-controlled crossing, facing across the road.
  t.crossings.forEach((c, ci) => {
    if (sp.crossingSignal[ci] < 0) return;
    const e = t.edges[c.edge];
    const A = ends[c.edge * 2];
    const q = sampleLine(A.line, A.cum, c.t * A.len);
    const hw = e.width / 2;
    const na = t.nodes[e.a], nb = t.nodes[e.b];
    const towardB = Math.hypot(c.x - nb.x, c.z - nb.z) < Math.hypot(c.x - na.x, c.z - na.z) ? 1 : -1;
    for (const side of [1, -1]) {
      const nx = -q.dz * side, nz = q.dx * side;
      let x = c.x + nx * (hw + 0.8) + q.dx * towardB * (c.width / 2 + 0.45);
      let z = c.z + nz * (hw + 0.8) + q.dz * towardB * (c.width / 2 + 0.45);
      // Share a signal pole close by.
      let host: SignalPole | null = null;
      for (const p of poles) if (Math.hypot(p.x - x, p.z - z) < 2.2) { host = p; break; }
      if (host) { x = host.x; z = host.z; } else host = addPole(x, z, PED_Y + 0.45, null);
      const y = host.y + PED_Y;
      heads.push({ kind: 'ped', x: x - nx * 0.26, y, z: z - nz * 0.26, yaw: yawFacing(-nx, -nz), node: -1, approach: -1, edge: c.edge, crossing: ci });
    }
  });
  return { heads, poles };
}

// ---------------------------------------------------------------------------------------------------------
// Signs

/** Plate sizes (m): width, height. */
export const PLATE: Record<Exclude<SignKind, 'street-name'>, [number, number]> = {
  stop: [0.76, 0.76],
  yield: [0.9, 0.78],
  'no-entry': [0.76, 0.76],
  'one-way': [0.9, 0.3],
  speed: [0.6, 0.76],
  info: [0.7, 0.5],
};
const ORDER: Record<SignKind, number> = { stop: 0, yield: 0, 'no-entry': 1, speed: 2, 'one-way': 3, info: 4, 'street-name': 9 };
export const BLADE_H = 0.22;

/** Street names on a street-name sign ("A / B"). */
export function streetNames(text: string | undefined): string[] {
  return (text ?? '').split('/').map((s) => s.trim()).filter((s) => s.length > 0).slice(0, 2);
}

export function planSignPosts(
  t: Traffic, signs: Details['signs'], H: (x: number, z: number) => number,
  inRoad: (x: number, z: number, skip: number, margin?: number) => number,
  inJunction: (x: number, z: number, skip?: number) => number,
  junctions: JunctionShape[],
  inLane: (x: number, z: number) => boolean = () => false,
): SignPost[] {
  // Move signs that stand in a carriageway or junction out to the kerb.
  const placed = signs.map((s) => {
    let x = s.x, z = s.z;
    for (let iter = 0; iter < 3; iter++) {
      const ei = inRoad(x, z, -1, 0.35);
      if (ei >= 0) {
        const e = t.edges[ei];
        const p = cleanLine(e.points);
        let best = Infinity, bx = x, bz = z;
        for (let i = 1; i < p.length; i++) {
          const ax = p[i - 1][0], az = p[i - 1][1], vx = p[i][0] - ax, vz = p[i][1] - az, l2 = vx * vx + vz * vz;
          const u = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2)) : 0;
          const d = Math.hypot(x - ax - vx * u, z - az - vz * u);
          if (d < best) { best = d; bx = ax + vx * u; bz = az + vz * u; }
        }
        let ox = x - bx, oz = z - bz;
        const ol = Math.hypot(ox, oz);
        if (ol < 1e-3) { const f = faceDir(s.yaw); ox = -f[1]; oz = f[0]; } else { ox /= ol; oz /= ol; }
        x = bx + ox * (e.width / 2 + 0.6); z = bz + oz * (e.width / 2 + 0.6);
        continue;
      }
      const ni = inJunction(x, z);
      if (ni >= 0) {
        const j = junctions[ni];
        let ox = x - j.x, oz = z - j.z;
        const ol = Math.hypot(ox, oz) || 1;
        ox /= ol; oz /= ol;
        // Out along the ray from the node to the outline, then 0.6 m beyond.
        let tMax = 0;
        for (let i = 0; i < j.ring.length; i++) {
          const p = j.ring[i], q = j.ring[(i + 1) % j.ring.length];
          const hit = segSeg(j.x, j.z, j.x + ox * 60, j.z + oz * 60, p[0], p[1], q[0], q[1]);
          if (hit) tMax = Math.max(tMax, hit[0] * 60);
        }
        x = j.x + ox * (tMax + 0.6); z = j.z + oz * (tMax + 0.6);
        continue;
      }
      break;
    }
    return { ...s, x, z };
  }).filter((s) => !inLane(s.x, s.z)); // still in a travel lane (overlapping carriageways): left out
  const byName = new Map<string, number[]>();
  t.edges.forEach((e, ei) => { if (e.name) { let l = byName.get(e.name); if (!l) byName.set(e.name, (l = [])); l.push(ei); } });
  // Group signs standing within 1.2 m of each other onto one post.
  const used = new Uint8Array(placed.length);
  const posts: SignPost[] = [];
  const order = placed.map((_, i) => i).sort((a, b) => placed[a].x - placed[b].x);
  for (let oi = 0; oi < order.length; oi++) {
    const i = order[oi];
    if (used[i]) continue;
    used[i] = 1;
    const group = [placed[i]];
    for (let oj = oi + 1; oj < order.length && placed[order[oj]].x - placed[i].x <= 1.2; oj++) {
      const j = order[oj];
      if (used[j]) continue;
      if (Math.hypot(placed[j].x - placed[i].x, placed[j].z - placed[i].z) < 1.2 && group.length < 4) { used[j] = 1; group.push(placed[j]); }
    }
    const x = group.reduce((a, s) => a + s.x, 0) / group.length, z = group.reduce((a, s) => a + s.z, 0) / group.length;
    const plates: SignPlate[] = [];
    // Regulatory plates bottom-up from 2.1 m (stop lowest), street-name blades crossed on top.
    let y = 2.1;
    for (const s of group.filter((g) => g.kind !== 'street-name').sort((a, b) => ORDER[a.kind] - ORDER[b.kind])) {
      if (plates.some((p) => p.kind === s.kind && p.text === s.text && Math.abs(Math.cos(p.yaw - s.yaw)) > 0.95)) continue;
      const h = PLATE[s.kind as Exclude<SignKind, 'street-name'>][1];
      plates.push({ kind: s.kind, text: s.text, yaw: s.yaw, y: y + h / 2 });
      y += h + 0.06;
    }
    let top = y + 0.02;
    const blade = group.find((g) => g.kind === 'street-name');
    if (blade) {
      const names = streetNames(blade.text);
      let by = Math.max(y + 0.1, 2.75) + BLADE_H / 2;
      // The post stops at the lower blade's bracket, so it never runs through the names.
      top = by - BLADE_H / 2 - 0.03;
      names.forEach((name, k) => {
        const dir = streetDir(t, name, x, z, byName);
        const yaw = dir ? Math.atan2(-dir[1], dir[0]) : blade.yaw + (k ? Math.PI / 2 : 0) + Math.PI / 2;
        plates.push({ kind: 'street-name', text: name, yaw, y: by });
        by += BLADE_H + 0.035;
      });
    }
    posts.push({ x, y: H(x, z), z, height: top, plates });
  }
  return posts;
}

/** Direction of the named street nearest to (x, z) (within 45 m), or null. */
export function streetDir(t: Traffic, name: string, x: number, z: number, byName?: Map<string, number[]>): [number, number] | null {
  let best = 45, dir: [number, number] | null = null;
  for (const ei of byName ? byName.get(name) ?? [] : t.edges.map((_, i) => i)) {
    const e = t.edges[ei];
    if (e.name !== name) continue;
    const p = e.points;
    for (let i = 1; i < p.length; i++) {
      const ax = p[i - 1][0], az = p[i - 1][1], vx = p[i][0] - ax, vz = p[i][1] - az, l2 = vx * vx + vz * vz;
      if (l2 < 1e-6) continue;
      const u = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2));
      const d = Math.hypot(x - ax - vx * u, z - az - vz * u);
      if (d < best) { best = d; const l = Math.sqrt(l2); dir = [vx / l, vz / l]; }
    }
  }
  return dir;
}


// ---------------------------------------------------------------------------------------------------------
// Ground meshes: asphalt, kerbs, sidewalks and paint, in square cells

/** Surface classes (vertex attribute aSurf), used by the shader for wear, grain and joints. */
export const SURF = { asphalt: 0, concrete: 1, paint: 2, kerb: 3, planter: 4, tactile: 5, iron: 6 } as const;

/** Linear albedos. */
export const COL = {
  asphalt: [0.138, 0.136, 0.132],
  junction: [0.13, 0.128, 0.125],
  concrete: [0.40, 0.385, 0.35],
  kerb: [0.48, 0.465, 0.43],
  red: [0.42, 0.045, 0.035],
  inlet: [0.05, 0.05, 0.05],
  planter: [0.12, 0.13, 0.06],
  white: [0.74, 0.74, 0.72],
  yellow: [0.72, 0.46, 0.035],
  tactile: [0.78, 0.55, 0.04],
  iron: [0.055, 0.052, 0.05],
} as const satisfies Record<string, readonly [number, number, number]>;

/** Vertical depth tolerance (m) per layer: the shader pulls these surfaces toward the camera along the view ray. */
export const BIAS = { road: 0.03, walk: 0.02, paint: 0.05, kerb: 0 } as const;
/** aBias is stored as a byte of BIAS_MAX. */
export const BIAS_MAX = 0.1;
/** aThin.w (half-width) is stored as a signed byte of THIN_MAX. */
export const THIN_MAX = 0.5;

/**
 * One cell's ground geometry (indexed). Compact attributes: normal, thin and colour as normalised bytes.
 * aThin: paint: unit across direction (x, z), side (-1 / 1, 0 = no widening), half-width / THIN_MAX;
 * kerbs and sidewalks: the run direction (for slab joints) with side 0.
 */
export interface MeshData {
  ix: number;
  iz: number;
  /** Bounding circle of the vertices. */
  cx: number;
  cz: number;
  r: number;
  pos: Float32Array;
  nrm: Int8Array;
  col: Uint8Array;
  surf: Uint8Array;
  thin: Int8Array;
  bias: Uint8Array;
  index: Uint32Array;
}

const q8 = (v: number) => { const q = Math.round(v * 127); return q > 127 ? 127 : q < -127 ? -127 : q; };
const u8 = (v: number) => { const q = Math.round(v * 255); return q > 255 ? 255 : q < 0 ? 0 : q; };

type TypedArr = Float32Array | Int8Array | Uint8Array | Uint32Array;
/** A growable typed array; one class per element type so each push site stays monomorphic. */
function growable<T extends TypedArr>(make: (n: number) => T) {
  return class {
    arr: T = make(4096);
    n = 0;
    push(v: number): void {
      if (this.n === this.arr.length) { const a = make(this.arr.length * 2); a.set(this.arr as never); this.arr = a; }
      this.arr[this.n++] = v;
    }
    done(): T { return this.arr.slice(0, this.n) as T; }
  };
}
const GrowF32 = growable((n) => new Float32Array(n));
const GrowI8 = growable((n) => new Int8Array(n));
const GrowU8 = growable((n) => new Uint8Array(n));
const GrowU32 = growable((n) => new Uint32Array(n));

class Bucket {
  pos = new GrowF32(); nrm = new GrowI8(); col = new GrowU8(); surf = new GrowU8(); thin = new GrowI8(); bias = new GrowU8(); idx = new GrowU32();
  n = 0;
  x0 = Infinity; z0 = Infinity; x1 = -Infinity; z1 = -Infinity;
  constructor(readonly ix: number, readonly iz: number) {}
}

type V3 = readonly [number, number, number];

/** A grid vertex; without `n` the normal comes from the grid's own neighbours (the mesh's true slope). */
export interface GridVertex { x: number; y: number; z: number; n?: V3; c: V3; surf: number; tx?: number; tz?: number; side?: number; half?: number; bias: number }

export class GroundBuilder {
  readonly buckets = new Map<number, Bucket>();
  constructor(readonly H: (x: number, z: number) => number, readonly cell = 128) {}
  bucket(x: number, z: number): Bucket {
    const ix = Math.floor(x / this.cell), iz = Math.floor(z / this.cell);
    const k = (ix + 1000) * 2000 + (iz + 1000);
    let b = this.buckets.get(k);
    if (!b) this.buckets.set(k, (b = new Bucket(ix, iz)));
    return b;
  }
  /** Ground normal from the height field. */
  private readonly nScratch: [number, number, number] = [0, 1, 0];
  /** Ground normal from the height field (a shared scratch array: use it before the next call, never in grid()). */
  normal(x: number, z: number): V3 {
    const e = 0.75, H = this.H;
    const gx = (H(x + e, z) - H(x - e, z)) / (2 * e), gz = (H(x, z + e) - H(x, z - e)) / (2 * e);
    const l = 1 / Math.sqrt(gx * gx + 1 + gz * gz);
    const n = this.nScratch;
    n[0] = -gx * l; n[1] = l; n[2] = -gz * l;
    return n;
  }
  vert(b: Bucket, x: number, y: number, z: number, n: V3, c: V3, surf: number, tx: number, tz: number, side: number, half: number, bias: number): number {
    b.pos.push(x); b.pos.push(y); b.pos.push(z);
    b.nrm.push(q8(n[0])); b.nrm.push(q8(n[1])); b.nrm.push(q8(n[2]));
    b.col.push(u8(c[0])); b.col.push(u8(c[1])); b.col.push(u8(c[2]));
    b.surf.push(surf);
    b.thin.push(q8(tx)); b.thin.push(q8(tz)); b.thin.push(q8(side)); b.thin.push(q8(half / THIN_MAX));
    b.bias.push(u8(bias / BIAS_MAX));
    if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (z < b.z0) b.z0 = z; if (z > b.z1) b.z1 = z;
    return b.n++;
  }
  tri(b: Bucket, a: number, c: number, d: number) { b.idx.push(a); b.idx.push(c); b.idx.push(d); }
  /**
   * A grid of rows × cols vertices from `at(i, j)` (i along, j across to the right of the direction of increasing
   * i), split into pieces of a few rows so each piece lands in the cell of its middle; triangles face up (or,
   * for vertical strips, to the left of travel when j increases upward).
   */
  private scratch = new Float64Array(4096 * 16);
  private readonly gv: GridVertex = { x: 0, y: 0, z: 0, c: [0, 0, 0], surf: 0, bias: 0 };
  grid(rows: number, cols: number, at: (i: number, j: number, v: GridVertex) => void): void {
    const STEP = 8, K = 16;
    const N = rows * cols;
    if (this.scratch.length < N * K) this.scratch = new Float64Array(N * K * 2);
    const S = this.scratch, v = this.gv;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      v.n = undefined; v.tx = 0; v.tz = 0; v.side = 0; v.half = 0;
      at(i, j, v);
      const o = (i * cols + j) * K;
      S[o] = v.x; S[o + 1] = v.y; S[o + 2] = v.z;
      if (v.n) { S[o + 3] = v.n[0]; S[o + 4] = v.n[1]; S[o + 5] = v.n[2]; S[o + 6] = 1; } else S[o + 6] = 0;
      S[o + 7] = v.c[0]; S[o + 8] = v.c[1]; S[o + 9] = v.c[2]; S[o + 10] = v.surf;
      S[o + 11] = v.tx ?? 0; S[o + 12] = v.tz ?? 0; S[o + 13] = v.side ?? 0; S[o + 14] = v.half ?? 0; S[o + 15] = v.bias;
    }
    // Normals from the grid's own neighbours where none was given.
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const o = (i * cols + j) * K;
      if (S[o + 6]) continue;
      const f = (Math.min(rows - 1, i + 1) * cols + j) * K, bk = (Math.max(0, i - 1) * cols + j) * K;
      const r = (i * cols + Math.min(cols - 1, j + 1)) * K, l = (i * cols + Math.max(0, j - 1)) * K;
      const ax = S[f] - S[bk], ay = S[f + 1] - S[bk + 1], az = S[f + 2] - S[bk + 2];
      const cx = S[r] - S[l], cy = S[r + 1] - S[l + 1], cz = S[r + 2] - S[l + 2];
      // across × along: up for a flat grid whose j runs to the right of increasing i.
      let nx = cy * az - cz * ay, ny = cz * ax - cx * az, nz = cx * ay - cy * ax;
      const nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (nl < 1e-9 || ny <= 0) { nx = 0; ny = 1; nz = 0; } else { nx /= nl; ny /= nl; nz /= nl; }
      S[o + 3] = nx; S[o + 4] = ny; S[o + 5] = nz;
    }
    const n3: [number, number, number] = [0, 1, 0], c3: [number, number, number] = [0, 0, 0];
    for (let i0 = 0; i0 < rows - 1; i0 += STEP) {
      const i1 = Math.min(rows - 1, i0 + STEP);
      const m = (Math.floor((i0 + i1) / 2) * cols + Math.floor((cols - 1) / 2)) * K;
      const b = this.bucket(S[m], S[m + 2]);
      const base = b.n;
      for (let i = i0; i <= i1; i++) for (let j = 0; j < cols; j++) {
        const o = (i * cols + j) * K;
        n3[0] = S[o + 3]; n3[1] = S[o + 4]; n3[2] = S[o + 5];
        c3[0] = S[o + 7]; c3[1] = S[o + 8]; c3[2] = S[o + 9];
        this.vert(b, S[o], S[o + 1], S[o + 2], n3, c3, S[o + 10], S[o + 11], S[o + 12], S[o + 13], S[o + 14], S[o + 15]);
      }
      for (let i = 0; i < i1 - i0; i++) for (let j = 0; j < cols - 1; j++) {
        const a = base + i * cols + j, c = a + 1, d = a + cols, e = d + 1;
        this.tri(b, a, c, d);
        this.tri(b, c, e, d);
      }
    }
  }
  meshes(): MeshData[] {
    const out: MeshData[] = [];
    for (const b of this.buckets.values()) {
      if (b.idx.n === 0) continue;
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      out.push({
        ix: b.ix, iz: b.iz, cx, cz, r: Math.hypot(b.x1 - cx, b.z1 - cz),
        pos: b.pos.done(), nrm: b.nrm.done(), col: b.col.done(), surf: b.surf.done(), thin: b.thin.done(), bias: b.bias.done(), index: b.idx.done(),
      });
    }
    return out;
  }
}

function shade(c: V3, k: number): V3 { return [c[0] * k, c[1] * k, c[2] * k]; }
const BEVEL = shade(COL.concrete, 0.9);

/** Splits long polygon sides so painted bars follow the road's crown. Convex polygons only. */
function subdividePoly(p: readonly XZ[], maxSeg: number): { pts: XZ[]; tris: [number, number, number][] } {
  if (p.length !== 4) {
    const tris: [number, number, number][] = [];
    for (let i = 1; i + 1 < p.length; i++) tris.push([0, i, i + 1]);
    return { pts: p.map((q) => [q[0], q[1]] as XZ), tris };
  }
  // Quad a b c d: split along the longer pair of sides (a→b and d→c).
  let [a, b, c, d] = p;
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < Math.hypot(d[0] - a[0], d[1] - a[1])) [a, b, c, d] = [b, c, d, a];
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / maxSeg));
  const pts: XZ[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    pts.push([d[0] + (c[0] - d[0]) * t, d[1] + (c[1] - d[1]) * t]);
  }
  const tris: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const p0 = i * 2, p1 = p0 + 1, q0 = p0 + 2, q1 = p0 + 3;
    tris.push([p0, q0, p1], [q0, q1, p1]);
  }
  return { pts, tris };
}

/** Station values along a kerb run. */
export interface Station { s: number; x: number; z: number; dx: number; dz: number; kerb: number; walk: number; ramp: number; red: number; inlet: number }

export function runStations(run: KerbRun): Station[] {
  const L = run.cum[run.cum.length - 1];
  const ss = new Set<number>(run.cum.map((c) => Math.round(c * 100) / 100));
  const add = (v: number) => { if (v > 0.01 && v < L - 0.01) ss.add(Math.round(v * 100) / 100); };
  for (const r of run.ramps) for (const d of [-r.half - RAMP_FLARE, -r.half, r.half, r.half + RAMP_FLARE]) add(r.s + d);
  for (const [a, b] of [...run.red, ...run.inlets]) for (const v of [a - 0.03, a + 0.03, b - 0.03, b + 0.03]) add(v);
  const list = [...ss].sort((p, q) => p - q);
  const out: Station[] = [];
  let k = 0;
  for (const s of list) {
    while (k + 1 < run.cum.length - 1 && run.cum[k + 1] <= s) k++;
    const q = sampleLine(run.pts, run.cum, s);
    const seg = run.cum[k + 1] - run.cum[k];
    const t = seg > 0 ? Math.max(0, Math.min(1, (s - run.cum[k]) / seg)) : 0;
    const kn = Math.min(run.pts.length - 1, k + 1);
    let ramp = 0;
    for (const r of run.ramps) {
      const d = Math.abs(s - r.s);
      ramp = Math.max(ramp, d <= r.half + 1e-3 ? 1 : d < r.half + RAMP_FLARE ? 1 - (d - r.half) / RAMP_FLARE : 0);
    }
    const inside = (iv: [number, number][]) => (iv.some(([a, b]) => s > a && s < b) ? 1 : 0);
    out.push({
      s, x: q.x, z: q.z, dx: q.dx, dz: q.dz,
      kerb: t < 0.5 ? run.kerb[k] : run.kerb[kn],
      walk: run.walk[k] + (run.walk[kn] - run.walk[k]) * t,
      ramp, red: inside(run.red), inlet: inside(run.inlets),
    });
  }
  return out;
}

/** Kerb top height at a station: KERB_H above the gutter, down to the road on ramps. */
export function kerbTopAt(H: (x: number, z: number) => number, s: Pick<Station, 'x' | 'z' | 'ramp'>): number {
  return H(s.x, s.z) + ROAD_LIFT + (KERB_H - ROAD_LIFT) * (1 - s.ramp);
}

/** Sidewalk surface u metres out from the kerb face: at least the kerb top near the kerb, else the ground. */
export function walkHeight(H: (x: number, z: number) => number, s: Pick<Station, 'x' | 'z' | 'dx' | 'dz' | 'ramp'>, u: number): number {
  const x = s.x - s.dz * u, z = s.z + s.dx * u;
  return Math.max(H(x, z) + 0.025, kerbTopAt(H, s) - 0.02 * u);
}

/** Asphalt, junction areas, kerbs, sidewalks, ramps and paint for the whole plan, bucketed into cells. */
export function buildGround(plan: StreetPlan, H: (x: number, z: number) => number, cell = 128): MeshData[] {
  const gb = new GroundBuilder(H, cell);
  const t = plan.traffic;

  // ---- asphalt ribbons along the edges -----------------------------------------------------------------
  t.edges.forEach((e, ei) => {
    const r = plan.ribbons[ei];
    if (!r) return;
    const A = plan.ends[ei * 2];
    const centre = densify(cutLine(A.line, r.s0, r.s1), 4);
    const cols = ribbonCols(e.width);
    const hw = A.hw;
    const lines: XZ[][] = [];
    for (let j = 0; j <= cols; j++) lines.push(offsetLine(centre, -hw + (2 * hw * j) / cols));
    const tone = shade(COL.asphalt, 0.94 + hash01(ei, 11) * 0.12);
    gb.grid(centre.length, cols + 1, (i, j, v) => {
      const [x, z] = lines[j][i];
      v.x = x; v.y = H(x, z) + ROAD_LIFT; v.z = z; v.c = tone; v.surf = SURF.asphalt; v.bias = BIAS.road;
    });
  });

  // ---- junction areas (polar fill from the node) -------------------------------------------------------
  for (const j of plan.junctions) {
    if (j.ring.length < 3) continue;
    const ring: XZ[] = [];
    for (let k = 0; k < j.ring.length; k++) {
      const p = j.ring[k], q = j.ring[(k + 1) % j.ring.length];
      const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 3));
      for (let i = 0; i < n; i++) ring.push([p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n]);
    }
    let maxR = 0;
    for (const [x, z] of ring) maxR = Math.max(maxR, Math.hypot(x - j.x, z - j.z));
    const steps = Math.max(1, Math.ceil(maxR / 3.5));
    const b = gb.bucket(j.x, j.z);
    const tone = shade(COL.junction, 0.95 + hash01(j.node, 12) * 0.1);
    const vtx = (x: number, z: number) => gb.vert(b, x, H(x, z) + ROAD_LIFT, z, gb.normal(x, z), tone, SURF.asphalt, 0, 0, 0, 0, BIAS.road);
    const centre = vtx(j.x, j.z);
    const rays: number[][] = ring.map(([x, z]) => {
      const ids = [centre];
      for (let i = 1; i <= steps; i++) ids.push(vtx(j.x + ((x - j.x) * i) / steps, j.z + ((z - j.z) * i) / steps));
      return ids;
    });
    for (let k = 0; k < rays.length; k++) {
      const A = rays[k], B = rays[(k + 1) % rays.length];
      // The ring winds by increasing angle (clockwise seen from above with north up): these face up.
      gb.tri(b, centre, B[1], A[1]);
      for (let i = 1; i < steps; i++) {
        gb.tri(b, A[i], B[i], A[i + 1]);
        gb.tri(b, B[i], B[i + 1], A[i + 1]);
      }
    }
  }

  // ---- kerbs, sidewalks, ramps -------------------------------------------------------------------------
  for (const run of plan.runs) {
    const st = runStations(run);
    let i0 = 0;
    while (i0 < st.length) {
      if (!st[i0].kerb) { i0++; continue; }
      let i1 = i0;
      while (i1 + 1 < st.length && st[i1 + 1].kerb) i1++;
      if (i1 > i0) emitKerb(gb, H, run, st.slice(i0, i1 + 1));
      i0 = i1 + 1;
    }
    // Tactile warning pads on the ramps.
    for (const r of run.ramps) {
      const k = st.findIndex((s) => Math.abs(s.s - r.s) < r.half + 0.01);
      if (k < 0 || !st[k].kerb) continue;
      const a = sampleLine(run.pts, run.cum, r.s - r.half + 0.12), c = sampleLine(run.pts, run.cum, r.s + r.half - 0.12);
      const b = gb.bucket(a.x, a.z);
      const ids: number[] = [];
      for (const q of [a, c]) for (const u of [0.12, 0.8]) {
        const x = q.x - q.dz * u, z = q.z + q.dx * u;
        ids.push(gb.vert(b, x, walkHeight(H, { ...q, ramp: 1 }, u) + 0.012, z, gb.normal(x, z), COL.tactile, SURF.tactile, q.dx, q.dz, 0, 0, BIAS.paint));
      }
      gb.tri(b, ids[0], ids[1], ids[2]);
      gb.tri(b, ids[1], ids[3], ids[2]);
    }
  }

  // ---- paint ---------------------------------------------------------------------------------------------
  for (const l of plan.lines) {
    const pts = densify(l.pts, 4);
    if (pts.length < 2) continue;
    const c = l.kind === 'yellow' ? COL.yellow : COL.white;
    const hwid = l.width / 2;
    const dirs = pts.map((_, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
      return [-dz / len, dx / len] as const; // right of travel
    });
    gb.grid(pts.length, 2, (i, j, v) => {
      const side = j === 0 ? -1 : 1;
      const [nx, nz] = dirs[i];
      const x = pts[i][0] + nx * hwid * side, z = pts[i][1] + nz * hwid * side;
      v.x = x; v.y = H(x, z) + PAINT_LIFT; v.z = z; v.c = c; v.surf = SURF.paint; v.tx = nx; v.tz = nz; v.side = side; v.half = hwid; v.bias = BIAS.paint;
    });
  }
  for (const p of plan.polys) {
    const c = p.kind === 'iron' ? COL.iron : p.kind === 'yellow' ? COL.yellow : COL.white;
    const surf = p.kind === 'iron' ? SURF.iron : SURF.paint;
    let cx = 0, cz = 0;
    for (const q of p.pts) { cx += q[0]; cz += q[1]; }
    cx /= p.pts.length; cz /= p.pts.length;
    const { pts, tris } = subdividePoly(p.pts, 1.5);
    const b = gb.bucket(cx, cz);
    const ids = pts.map(([x, z]) => {
      const side = p.half > 0 ? Math.sign((x - cx) * p.tx + (z - cz) * p.tz) : 0;
      return gb.vert(b, x, H(x, z) + PAINT_LIFT, z, gb.normal(x, z), c, surf, p.tx, p.tz, side, p.half, BIAS.paint);
    });
    for (const [i, j, k] of tris) {
      const [ax, az] = pts[i], [bx, bz] = pts[j], [qx, qz] = pts[k];
      const cross = (bx - ax) * (qz - az) - (bz - az) * (qx - ax);
      if (cross < 0) gb.tri(b, ids[i], ids[j], ids[k]); else gb.tri(b, ids[i], ids[k], ids[j]);
    }
  }
  return gb.meshes();
}

/**
 * Kerb face, kerb top, planter strip (residential), sidewalk and a small outer bevel down to the ground, along
 * stations with a kerb. The sidewalk keeps at least the kerb top's height near the kerb and meets the lidar
 * ground (which already rises behind real kerbs) further out, so people walking it stay on the ground.
 */
function emitKerb(gb: GroundBuilder, H: (x: number, z: number) => number, run: KerbRun, st: Station[]): void {
  const res = run.residential;
  const out = (s: Station, u: number) => [s.x - s.dz * u, s.z + s.dx * u] as const;
  const kerbCol = (s: Station): V3 => (s.inlet ? COL.inlet : s.red ? COL.red : COL.kerb);
  const UP: V3 = [0, 1, 0];
  // Kerb face: j = 0 at the gutter, j = 1 on top; with the sidewalk on the right of travel it faces the road.
  gb.grid(st.length, 2, (i, j, v) => {
    const s = st[i];
    const y = j === 1 ? kerbTopAt(H, s) : H(s.x, s.z) + ROAD_LIFT - 0.04;
    const c = j === 0 ? shade(kerbCol(s), 0.85) : s.inlet ? COL.kerb : kerbCol(s);
    v.x = s.x; v.y = y; v.z = s.z; v.n = [s.dz, 0, -s.dx]; v.c = c; v.surf = SURF.kerb; v.tx = s.dx; v.tz = s.dz; v.bias = BIAS.kerb;
  });
  // Kerb top.
  gb.grid(st.length, 2, (i, j, v) => {
    const s = st[i];
    const u = j === 0 ? 0 : KERB_TOP;
    const [x, z] = out(s, u);
    const top = kerbTopAt(H, s);
    const y = j === 0 ? top : Math.max(top - 0.004, walkHeight(H, s, u) - 0.002);
    v.x = x; v.y = y; v.z = z; v.n = UP; v.c = s.red ? COL.red : COL.kerb; v.surf = SURF.kerb; v.tx = s.dx; v.tz = s.dz; v.bias = BIAS.walk;
  });
  // Planter strip (residential) and the sidewalk.
  const planter = (s: Station) => (res && s.walk >= WALK_RES - 0.2 && s.ramp < 0.5 ? PLANTER_TO : KERB_TOP);
  if (res) {
    gb.grid(st.length, 2, (i, j, v) => {
      const s = st[i];
      const u = j === 0 ? KERB_TOP : planter(s);
      const [x, z] = out(s, u);
      const dip = planter(s) > KERB_TOP + 0.1 ? 0.03 : 0;
      v.x = x; v.y = walkHeight(H, s, u) - dip; v.z = z; v.c = COL.planter; v.surf = SURF.planter; v.tx = s.dx; v.tz = s.dz; v.bias = BIAS.walk;
    });
  }
  gb.grid(st.length, 3, (i, j, v) => {
    const s = st[i];
    const u0 = planter(s), u1 = Math.max(u0 + 0.05, s.walk);
    const u = u0 + ((u1 - u0) * j) / 2;
    const [x, z] = out(s, u);
    v.x = x; v.y = walkHeight(H, s, u); v.z = z; v.c = COL.concrete; v.surf = SURF.concrete; v.tx = s.dx; v.tz = s.dz; v.bias = BIAS.walk;
  });
  // Outer bevel down to the ground.
  gb.grid(st.length, 2, (i, j, v) => {
    const s = st[i];
    const w = Math.max(KERB_TOP + 0.05, s.walk);
    const u = j === 0 ? w : w + 0.14;
    const [x, z] = out(s, u);
    const y = j === 0 ? walkHeight(H, s, w) : H(x, z) - 0.05;
    const ox = -s.dz, oz = s.dx;
    v.x = x; v.y = y; v.z = z; v.n = [ox * 0.6, 0.8, oz * 0.6]; v.c = BEVEL; v.surf = SURF.concrete; v.tx = s.dx; v.tz = s.dz; v.bias = BIAS.walk;
  });
}

/**
 * Fast bilinear height on a 1 m grid with a fallback outside it (the same values as gridHeight / heightAt).
 */
export function fastHeights(g: { x0: number; z0: number; cell: number; nx: number; nz: number; data: Float32Array }, fallback: (x: number, z: number) => number): (x: number, z: number) => number {
  const { x0, z0, cell, nx, nz, data } = g;
  return (x, z) => {
    const fx = (x - x0) / cell, fz = (z - z0) / cell;
    if (!(fx >= 0 && fz >= 0 && fx <= nx - 1 && fz <= nz - 1)) return fallback(x, z);
    const ix = Math.min(fx | 0, nx - 2), iz = Math.min(fz | 0, nz - 2);
    const tx = fx - ix, tz = fz - iz, i = iz * nx + ix;
    const a = data[i] + (data[i + 1] - data[i]) * tx, b = data[i + nx] + (data[i + nx + 1] - data[i + nx]) * tx;
    const h = a + (b - a) * tz;
    return h === h ? h : fallback(x, z);
  };
}
