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
 * - Signals: posts on the corner sidewalks, shared between the streets, with a head on the far right and the far left of
 *   each signalised approach; long arms where the survey shows them; pedestrian heads at both ends of signalised crossings.
 * - Signs (World.details.signs) on posts, kept out of the carriageway; street-name blades along their streets, on the signal
 *   posts where there are signals.
 * - Fire hydrants at corners, wooden poles with wires on the streets and sides where the survey shows wires.
 * - Planted medians, their chains, and the side aisles with angled parking: streetsSides.ts.
 *
 * Coordinates: x east, z south. Yaw is three.js rotation.y; a face with yaw looks along (-sin yaw, -cos yaw).
 */
import type { Crossing, Details, RoadEdge, SignKind, Traffic, XZ } from '../data/types';
import { crossLines, cutLine, densify, hash01, lineLength, offsetLine, RANK, roadMarkings, type LaneGraph } from '../traffic/lanes';
import { planSignals, type SignalPlan } from '../traffic/signals';
import { aisleKerb, bayLines, isleKerb, islandKerb, medianLookup, outerStreets, planChains, type ChainLink, type ChainPost, type OuterStreet } from './streetsSides';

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
/** Courses of brick or stone lie flush in their paving (a step would throw a shadow line). */
const LAID_LIFT = 0.01;
/** How far the main streets go on past the edge of the map (m). */
const OUTER_DRAWN = 420;
/** Half the width of a side aisle's lane (pipeline/bake/streetside.py). */
const AISLE_HALF = 1.75;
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
// Where the roadway is

/**
 * How far inside the nearest carriageway or junction a point lies (m; negative = that far from its kerb, at most 9).
 * Driveways and other service roads don't count.
 */
export function roadDepth(t: Traffic, junctions: readonly JunctionShape[]): (x: number, z: number) => number {
  const lines = new SegGrid(16), kerbs = new SegGrid(16), boxes = new SegGrid(32);
  const first = new Set<number>(), last = new Set<number>(); // pieces at the ends of a street: it stops there with a straight edge
  t.edges.forEach((e, ei) => {
    if (e.kind === 'service') return;
    for (let i = 1; i < e.points.length; i++) {
      const id = lines.add(e.points[i - 1][0], e.points[i - 1][1], e.points[i][0], e.points[i][1], ei);
      if (i === 1) first.add(id);
      if (i === e.points.length - 1) last.add(id);
    }
  });
  junctions.forEach((j, ni) => {
    if (j.ring.length < 3 || !t.edges.some((e) => e.kind !== 'service' && (e.a === ni || e.b === ni))) return;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    j.ring.forEach(([x, z], i) => {
      const q = j.ring[(i + 1) % j.ring.length];
      kerbs.add(x, z, q[0], q[1], ni);
      x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z);
    });
    boxes.add(x0, z0, x1, z1, ni);
  });
  return (x, z) => {
    let d = -9;
    lines.near(x, z, 14, (id) => {
      const q = lines.dist(id, x, z), hw = t.edges[lines.tag[id]].width / 2;
      let past = 0;
      if ((q.t === 0 && first.has(id)) || (q.t === 1 && last.has(id))) {
        const vx = lines.bx[id] - lines.ax[id], vz = lines.bz[id] - lines.az[id], L = Math.hypot(vx, vz) || 1;
        const s = ((x - lines.ax[id]) * vx + (z - lines.az[id]) * vz) / L;
        past = Math.max(-s, s - L);
      }
      d = Math.max(d, past > 0.01 ? -Math.hypot(past, Math.max(0, Math.sqrt(Math.max(0, q.d * q.d - past * past)) - hw)) : hw - q.d);
    });
    const inside: number[] = [];
    boxes.near(x, z, 0, (id) => {
      if (x < boxes.ax[id] || x > boxes.bx[id] || z < boxes.az[id] || z > boxes.bz[id]) return;
      if (pointInPoly(x, z, junctions[boxes.tag[id]].ring)) inside.push(boxes.tag[id]);
    });
    if (inside.length) {
      for (const ni of inside) {
        let m = Infinity;
        const r = junctions[ni].ring;
        for (let i = 0; i < r.length; i++) m = Math.min(m, segDist(x, z, r[i], r[(i + 1) % r.length]));
        d = Math.max(d, m);
      }
    } else kerbs.near(x, z, 4, (id) => { d = Math.max(d, -kerbs.dist(id, x, z).d); });
    return d;
  };
}

/** The nearest point to (x, z), up to `reach` metres off, that is `ok`. */
function nearestSpot(x: number, z: number, ok: (x: number, z: number) => boolean, reach: number): XZ | null {
  if (ok(x, z)) return [x, z];
  for (let r = 0.25; r <= reach; r += 0.25) {
    const n = Math.max(12, Math.ceil(r * 16));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (ok(px, pz)) return [px, pz];
    }
  }
  return null;
}

function segDist(x: number, z: number, a: XZ, b: XZ): number {
  const vx = b[0] - a[0], vz = b[1] - a[1], l2 = vx * vx + vz * vz;
  const u = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / l2)) : 0;
  return Math.hypot(x - a[0] - vx * u, z - a[1] - vz * u);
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
  /** Runs round a median or traffic island. */
  isle?: boolean;
}

export interface Area { kind: 'campus' | 'downtown' | 'other' }

/**
 * Where the asphalt goes on past the side of the street, to a kerb the ground shows itself (pipeline/surfaces.json): the south-east of
 * the circle at Springer Gateway (aerial; Wikimedia Commons photograph from that corner).
 */
const NO_KERB: XZ[][] = [[[-511, 16], [-486.2, 7.4], [-484, 12], [-490, 20], [-506, 28], [-513, 26]]];

/** Campus core and downtown Berkeley (underground utilities, full-width concrete sidewalks). */
export function areaAt(x: number, z: number): Area['kind'] {
  if (x > -700 && x < 380 && z > -330 && z < 385) return 'campus';
  if (x < -690 && z > -420 && z < 720) return 'downtown';
  return 'other';
}

/**
 * City blocks south of the campus: the streets have a sidewalk on both sides even where the map has no line for it (round People's
 * Park, on Fulton and Ellsworth; aerial of May 2022).
 */
const southside = (x: number, z: number): boolean => x > -720 && x < 330 && z > 390 && z < 959;

function makeRun(pts: XZ[], edge: number, side: 1 | -1 | 0, node: number, rank: number, parking: boolean, residential: boolean): KerbRun {
  const cum = cumLength(pts);
  return {
    pts, cum, edge, side, node, rank, parking, residential,
    kerb: new Uint8Array(pts.length), walk: new Float32Array(pts.length), ramps: [], red: [], inlets: [],
  };
}

/** Puts a point into a run `at` metres along it, from which its kerb stands onwards (dir 1) or back (-1), to the next point that has one. */
export function startKerb(run: KerbRun, at: number, dir: 1 | -1): void {
  let k = run.cum.findIndex((s) => s > at - 0.2);
  if (k < 0) k = run.cum.length - 1;
  if (Math.abs(run.cum[k] - at) > 0.2) {
    const q = sampleLine(run.pts, run.cum, at);
    run.pts.splice(k, 0, [q.x, q.z]);
    run.cum.splice(k, 0, at);
    run.kerb = Uint8Array.from([...run.kerb.slice(0, k), 0, ...run.kerb.slice(k)]);
    run.walk = Float32Array.from([...run.walk.slice(0, k), 0, ...run.walk.slice(k)]);
  }
  let e = k;
  while (run.kerb[e + dir] === 0 && Math.abs(run.cum[e + dir] - at) < 9) e += dir;
  for (let i = k; i !== e + dir; i += dir) {
    run.kerb[i] = 1;
    run.walk[i] = Math.max(0.35, run.walk[e + dir] ?? 0);
  }
}

// ---------------------------------------------------------------------------------------------------------
// Markings

export type PaintKind = 'white' | 'yellow';

/** A painted strip along a polyline (lines and dashes), or a filled polygon (bars, teeth, covers). */
/**
 * Strips from a flat list of straight pieces (x0, z0, x1, z1, width). Pieces that carry on from one another round a bend are drawn as
 * one, so that a kerb or a brick course does not open up at its joints; at a sharp corner a new strip starts.
 */
export function strips(lines: ArrayLike<number>): { pts: XZ[]; width: number }[] {
  const out: { pts: XZ[]; width: number }[] = [];
  for (let i = 0; i + 4 < lines.length; i += 5) {
    const a: XZ = [lines[i], lines[i + 1]], b: XZ = [lines[i + 2], lines[i + 3]], width = lines[i + 4];
    const last = out[out.length - 1], n = last?.pts.length ?? 0;
    if (last && last.width === width && n < 40) {
      const [p, q] = [last.pts[n - 2], last.pts[n - 1]];
      const ux = q[0] - p[0], uz = q[1] - p[1], vx = b[0] - a[0], vz = b[1] - a[1];
      const along = (ux * vx + uz * vz) / (Math.hypot(ux, uz) * Math.hypot(vx, vz) || 1);
      if (Math.hypot(a[0] - q[0], a[1] - q[1]) < 0.03 && along > 0.7) { last.pts.push(b); continue; }
    }
    out.push({ pts: [a, b], width });
  }
  return out;
}

/** `laid`: a course of brick or stone in the paving, in this linear colour, instead of paint. `on`: the surface class under it (surface.ts) where that is not a street. */
export interface PaintLine { kind: PaintKind; pts: XZ[]; width: number; laid?: [number, number, number]; on?: number }
export interface PaintPoly { kind: PaintKind | 'iron' | 'brick' | 'concrete'; pts: XZ[]; /** Thin direction and half-width for anti-aliasing (0 = none). */ tx: number; tz: number; half: number }

/** `ladder`: bars between two side lines. `brick`: a field of red brick between bands of pale concrete. */
export type CrosswalkStyle = 'continental' | 'lines' | 'ladder' | 'brick' | 'none';
/** `skew`: metres along the street per metre to the right of it; `half`: half its extent along the street (lanes.ts crossLines). */
export interface Crosswalk { crossing: number; style: CrosswalkStyle; x: number; z: number; dx: number; dz: number; hw: number; width: number; skew: number; half: number }
/** The point `u` to the right of the street on the middle line of a crosswalk and `v` along the street from there. */
const onCrosswalk = (c: Pick<Crosswalk, 'x' | 'z' | 'dx' | 'dz' | 'skew'>, u: number, v = 0): XZ => [c.x - c.dz * u + c.dx * (v + u * c.skew), c.z + c.dx * u + c.dz * (v + u * c.skew)];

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
  /** Mast arms over the road and short brackets that carry a head: direction (unit, horizontal), length and height (m) above the base. */
  arms: { dx: number; dz: number; length: number; y: number; mast: boolean }[];
}

/** A signal on a long arm, as the lidar survey shows it: foot of the arm x, z and its tip x, z. */
export type SignalArm = readonly [number, number, number, number];

// ---------------------------------------------------------------------------------------------------------
// Signs and small props

export interface SignPlate {
  kind: SignKind;
  text?: string;
  /** Face yaw. Street-name blades: the blade's long axis yaw (text on both faces). */
  yaw: number;
  /** Height of the plate centre above the ground (m). */
  y: number;
  /** Street-name blades: colour, and the side they stick out to when fixed to a pole by one end (+1 = local +x). */
  tone?: BladeTone;
  flag?: 1 | -1;
}

/**
 * Street-name blades: brown in photographs of Center Street, Hearst Avenue, Warring Street, Dwight Way and Piedmont Avenue, blue
 * along Telegraph Avenue, green on the long signal arms (Oxford Street at Addison Street).
 */
export type BladeTone = 'brown' | 'blue' | 'green';
const bladeTone = (x: number, z: number): BladeTone => (x > -150 && x < -20 && z > 350 && z < 700 ? 'blue' : 'brown');

export interface SignPost {
  x: number;
  y: number;
  z: number;
  /** 0 = the plates hang on a signal post or arm, which is drawn already. */
  height: number;
  plates: SignPlate[];
}

export interface Hydrant { x: number; y: number; z: number; yaw: number }
export interface UtilityPole { x: number; y: number; z: number; /** Crossarm direction (across the street). */ ax: number; az: number; transformer: boolean; /** A second, longer row of crossarms. */ heavy?: boolean }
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
  /** Low posts and chains round the planted medians. */
  chains: { posts: ChainPost[]; links: ChainLink[] };
  /** The main streets past the edge of the map, as far as the ground layer is drawn. */
  outer: OuterStreet[];
  /** Bus-route edges (centre lines, full sidewalks). */
  busEdges: Set<number>;
  drivesInGround?: boolean;
}

export interface StreetPlanOptions {
  heightAt(x: number, z: number): number;
  signs?: Details['signs'];
  /** What the survey and the photographs say about the streets themselves. */
  details?: Pick<Details, 'medians' | 'aisles' | 'wires' | 'arms'>;
  /** Signal plan (default: planSignals(traffic, graph)); only its structure is used (which crossings walk). */
  signalPlan?: SignalPlan;
  /** The ground itself shows the drives (service ways) with their true edges: no asphalt of theirs is laid over it. */
  drivesInGround?: boolean;
  /** Marked bays of the car parks (x, z, yaw each): a sidewalk beside them is only as wide as they leave it. */
  bays?: ArrayLike<number>;
}

/** Half a marked bay across and along, as the cars in it stand (m). */
const BAY_HALF = [1, 2.4] as const;

/** Two-way roads that get a double yellow centre line: arterials, bus routes and wide streets. */
export function hasCentreLine(e: RoadEdge, bus: boolean): boolean {
  if (e.kind === 'service' || e.lanesAB === 0 || e.lanesBA === 0) return false;
  return e.kind === 'major' || bus || e.width >= 13;
}

/** Continental (ladder) bars at signals, on major roads and mid-block; two parallel lines elsewhere. */
/**
 * Junctions whose crosswalks look their own way in photographs: red brick across Telegraph Avenue and its side streets at
 * Bancroft Way, Durant Avenue, Channing Way and Haste Street (Dwight Way has painted bars), long ladders round the circle at
 * Piedmont Avenue and Channing Way.
 */
const CROSSWALK_LOOKS: readonly { x: number; z: number; r: number; style: CrosswalkStyle }[] = [
  { x: -116, z: 374, r: 24, style: 'brick' }, { x: -99, z: 472, r: 24, style: 'brick' },
  { x: -83, z: 571, r: 24, style: 'brick' }, { x: -67, z: 671, r: 24, style: 'brick' },
  { x: 526, z: 467, r: 48, style: 'ladder' },
];

export function crosswalkStyle(signal: boolean, kind: RoadEdge['kind'], nearJunction: boolean, x = Infinity, z = Infinity, paint?: Crossing['paint']): CrosswalkStyle {
  const look = CROSSWALK_LOOKS.find((l) => Math.hypot(l.x - x, l.z - z) < l.r);
  if (look) return look.style;
  if (paint) return paint === 'bars' ? 'continental' : paint;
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
    if (opts.drivesInGround && t.edges[ei].kind === 'service') return null;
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
  const planted = medianLookup(opts.details?.medians);
  const aisles = opts.details?.aisles ?? [];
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
      if (southside(x, z)) has[i] = 1;
      // Room before another carriageway or junction.
      let room = width + 0.3;
      for (const u of [1.0, 2.6]) {
        if (u > room) break;
        if (inRoad(x + ox * u, z + oz * u, run.edge, 0.2) >= 0 || inJunction(x + ox * u, z + oz * u) >= 0) { room = u - 0.5; break; }
      }
      if (planted(x + ox * 0.8, z + oz * 0.8)) { room = 0.35; median[i] = 1; has[i] = 0; } // grass, bark or brick up to the kerb
      // The strip between the street and a side aisle: a kerb round the trees, or a narrow walk of concrete.
      for (const a of aisles) {
        for (let k = 1; k < a.line.length; k++) {
          const strip = segDist(x, z, a.line[k - 1], a.line[k]) - AISLE_HALF;
          if (strip < a.gap - AISLE_HALF + 0.6) { room = Math.min(room, strip > 1.2 ? 0.35 : Math.max(0.35, strip)); median[i] = 1; has[i] = 0; }
        }
      }
      if (room < width) median[i] = 1;
      run.walk[i] = Math.max(0, Math.min(width, room));
    }
    // Fill short gaps, drop lone points.
    fillGaps(has, 2);
    dropShort(has, 2);
    for (let i = 0; i < n; i++) {
      // Downtown the paving of a square goes up to the kerb (the BART plaza); side aisles need their way in and out.
      const [x, z] = run.pts[i];
      if (NO_KERB.some((ring) => pointInPoly(x, z, ring))) { run.kerb[i] = run.walk[i] = 0; continue; }
      const square = areaAt(x, z) === 'downtown' && !aisles.some((a) => a.line.some((q, k) => k > 0 && segDist(x, z, a.line[k - 1], q) < 24));
      run.kerb[i] = has[i] || run.parking || median[i] || square ? 1 : 0;
      if (!has[i]) run.walk[i] = run.kerb[i] ? Math.min(run.walk[i], median[i] ? run.walk[i] : 0.6) : 0;
      else if (run.walk[i] < 0.5) run.walk[i] = Math.max(run.walk[i], 0.35);
    }
  }
  const bays = opts.bays ?? [];
  if (bays.length) {
    const sides = new SegGrid(16), cut = new Set<KerbRun>();
    runs.forEach((run, ri) => { for (let i = 1; i < run.pts.length; i++) if (run.kerb[i - 1] || run.kerb[i]) sides.add(run.pts[i - 1][0], run.pts[i - 1][1], run.pts[i][0], run.pts[i][1], ri, i); });
    for (let b = 0; b + 2 < bays.length; b += 3) for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const c = Math.cos(bays[b + 2]), n = Math.sin(bays[b + 2]), x = bays[b] + u * BAY_HALF[0] * c + v * BAY_HALF[1] * n, z = bays[b + 1] - u * BAY_HALF[0] * n + v * BAY_HALF[1] * c;
      sides.near(x, z, WALK_FULL + 0.4, (id) => {
        const run = runs[sides.tag[id]], k = sides.sub[id], { d } = sides.dist(id, x, z);
        if ((sides.bx[id] - sides.ax[id]) * (z - sides.az[id]) - (sides.bz[id] - sides.az[id]) * (x - sides.ax[id]) < 0) return;
        for (const i of [k - 1, k]) if (run.walk[i] > 1 && d < run.walk[i] + 0.4) { run.walk[i] = Math.max(1, d - 0.4); cut.add(run); }
      });
    }
    // Little by little, not in steps.
    for (const run of cut) for (const dir of [1, -1]) for (let i = dir === 1 ? 1 : run.pts.length - 2; i >= 0 && i < run.pts.length; i += dir) {
      if (run.walk[i - dir] >= 1) run.walk[i] = Math.min(run.walk[i], run.walk[i - dir] + 0.08 * Math.abs(run.cum[i] - run.cum[i - dir]));
    }
  }
  // Corners: kerb and sidewalk where the kerbs on either side have them.
  const joints: [KerbRun, KerbRun, KerbRun][] = []; // between two pieces of one street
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
      if (j.ends.length === 2 && runA && runB) joints.push([run, runA, runB]);
      runs.push(run);
    }
  }

  // Medians and traffic islands have one kerb all round them instead of the kerbs of the streets beside them. And there is none
  // inside a junction, where roadways cover the ground on both sides, nor along a gap between roadways too narrow for an island.
  const isles = (opts.details?.medians ?? []).filter((m) => m.isle);
  const isleAt = medianLookup(isles, true);
  const isleEdge = new SegGrid(16);
  isles.forEach((m, k) => m.ring.forEach(([x, z], i) => { const q = m.ring[(i + 1) % m.ring.length]; isleEdge.add(x, z, q[0], q[1], k); }));
  const beds = roadDepth(t, junctions);
  // (The ground round the rounded tips of the islands is roadway too.)
  const depth = (x: number, z: number): number => {
    const d = beds(x, z);
    if (d >= 0 || d < -2.5 || isleAt(x, z)) return d;
    let near = 3;
    isleEdge.near(x, z, 3, (id) => { near = Math.min(near, isleEdge.dist(id, x, z).d); });
    return near < 3 ? Math.max(0.15, near) : d;
  };
  for (const run of runs) for (let i = 0; i < run.pts.length; i++) {
    const q = sampleLine(run.pts, run.cum, run.cum[i]), [x, z] = run.pts[i];
    const out = (u: number): XZ => [x - q.dz * u, z + q.dx * u];
    if ([0.3, 0.6, 1, 1.5].some((u) => isleAt(...out(u))) || [0.5, 0.8, 1.1, 1.4, 1.7, 2].some((u) => depth(...out(u)) > 0.05)) run.kerb[i] = run.walk[i] = 0;
  }
  // Where a street goes on a little wider or narrower, its kerb jogs across.
  for (const [c, a, b] of joints) {
    const n = b.pts.length, l = c.cum[c.cum.length - 1];
    if (l > 3 || a.pts.length < 3 || n < 3 || !a.kerb[1] || !b.kerb[n - 2]) continue;
    const [p, q] = [b.pts[n - 1], a.pts[0]], end = sampleLine(b.pts, b.cum, b.cum[n - 1]);
    if ((q[0] - p[0]) * end.dx + (q[1] - p[1]) * end.dz < -0.35 * l) continue; // the two overlap
    a.kerb[0] = b.kerb[n - 1] = 1;
    c.kerb.fill(1);
    a.walk[0] ||= a.walk[1];
    b.walk[n - 1] ||= b.walk[n - 2];
    c.walk.forEach((w, i) => { c.walk[i] = w || 0.2; });
  }
  dropScraps(runs, 9);
  for (const m of isles) {
    const run = makeRun(densify(isleKerb(m.ring), 2), -1, 0, -1, RANK.major, false, false);
    run.isle = true;
    run.kerb.fill(1);
    run.pts.forEach(([x, z], i) => {
      // Concrete from kerb to kerb at the tips, else as wide as the kerb.
      const q = sampleLine(run.pts, run.cum, run.cum[i]);
      let gap = 0.4;
      while (gap < 2.6 && pointInPoly(x - q.dz * gap, z + q.dx * gap, m.ring)) gap += 0.1;
      run.walk[i] = gap < 2.6 ? Math.max(0.35, gap / 2 + 0.1) : 0.35;
    });
    runs.push(run);
  }

  // The kerb behind the bays of the side aisles.
  for (const a of aisles) {
    const run = makeRun(densify(aisleKerb(a), 4), -1, 0, -1, RANK.major, true, false);
    run.kerb.fill(1);
    run.walk.fill(WALK_FULL);
    runs.push(run);
    if (a.gap - AISLE_HALF < 0.7) continue;
    const isle = makeRun(densify(islandKerb(a, AISLE_HALF), 4), -1, 0, -1, RANK.major, true, false);
    isle.kerb.fill(1);
    isle.walk.fill(0.3);
    runs.push(isle);
    // The kerb on the street's side begins and ends where this one comes round to it.
    const mid = a.line.reduce<XZ>((m, q) => [m[0] + q[0] / a.line.length, m[1] + q[1] / a.line.length], [0, 0]);
    for (const tip of [isle.pts[0], isle.pts[isle.pts.length - 1]]) {
      let run: KerbRun | null = null, at = 0, best = 1.5;
      for (const c of runs) {
        if (c.edge < 0) continue;
        for (let i = 1; i < c.pts.length; i++) {
          const [p, q] = [c.pts[i - 1], c.pts[i]], d = segDist(tip[0], tip[1], p, q);
          if (d >= best) continue;
          best = d; run = c;
          at = c.cum[i - 1] + Math.max(0, Math.min(c.cum[i] - c.cum[i - 1], ((tip[0] - p[0]) * (q[0] - p[0]) + (tip[1] - p[1]) * (q[1] - p[1])) / (c.cum[i] - c.cum[i - 1] || 1)));
        }
      }
      if (!run) continue;
      const q = sampleLine(run.pts, run.cum, at);
      startKerb(run, at, q.dx * (mid[0] - q.x) + q.dz * (mid[1] - q.z) > 0 ? 1 : -1);
    }
  }

  // ---- run segment grid (ramps, inlets) --------------------------------------------------------------------
  const runGrid = new SegGrid(16);
  runs.forEach((r, ri) => { for (let i = 1; i < r.pts.length; i++) runGrid.add(r.pts[i - 1][0], r.pts[i - 1][1], r.pts[i][0], r.pts[i][1], ri, i - 1); });

  // ---- crosswalks and ramps --------------------------------------------------------------------------------
  const crosswalks: Crosswalk[] = [];
  const crossed = crossLines(t);
  t.crossings.forEach((c, ci) => {
    const e = t.edges[c.edge], q = crossed[ci];
    if (!e || q.same >= 0) return;
    const hw = e.width / 2;
    const nodeA = t.nodes[e.a], nodeB = t.nodes[e.b];
    const dA = Math.hypot(c.x - nodeA.x, c.z - nodeA.z), dB = Math.hypot(c.x - nodeB.x, c.z - nodeB.z);
    const near = (dA < 30 && nodeEnds[e.a].length >= 3) || (dB < 30 && nodeEnds[e.b].length >= 3);
    // (The mapped points lie on the mapped centre lines, up to 2 m from the measured ones.)
    if (e.kind !== 'service') crosswalks.push({ crossing: ci, style: crosswalkStyle(c.signal, e.kind, near, q.x, q.z, c.paint), x: q.x, z: q.z, dx: q.dx, dz: q.dz, hw, width: c.width, skew: q.skew, half: q.half });
    // Ramps where the crosswalk meets each kerb.
    for (const side of [1, -1]) {
      const [x0, z0] = onCrosswalk(q, side * Math.max(0, hw - 2.5)), [x1, z1] = onCrosswalk(q, side * (hw + 3));
      let best = Infinity, bestRun = -1, bestS = 0;
      runGrid.near((x0 + x1) / 2, (z0 + z1) / 2, 6, (id) => {
        const hit = segSeg(x0, z0, x1, z1, runGrid.ax[id], runGrid.az[id], runGrid.bx[id], runGrid.bz[id]);
        if (!hit || hit[0] >= best) return;
        const r = runs[runGrid.tag[id]], k = runGrid.sub[id];
        if (!r.kerb[k] && !r.kerb[k + 1]) return;
        best = hit[0]; bestRun = runGrid.tag[id]; bestS = r.cum[k] + (r.cum[k + 1] - r.cum[k]) * hit[1];
      });
      if (bestRun >= 0) runs[bestRun].ramps.push({ s: bestS, half: Math.min(RAMP_HALF, c.width / 2) });
    }
  });

  // Driveways of the side aisles.
  for (const a of aisles) for (let k = 1; k < a.way.length; k++) {
    runGrid.near((a.way[k - 1][0] + a.way[k][0]) / 2, (a.way[k - 1][1] + a.way[k][1]) / 2, Math.hypot(a.way[k][0] - a.way[k - 1][0], a.way[k][1] - a.way[k - 1][1]) / 2 + 2, (id) => {
      const r = runs[runGrid.tag[id]], i = runGrid.sub[id];
      const hit = segSeg(a.way[k - 1][0], a.way[k - 1][1], a.way[k][0], a.way[k][1], runGrid.ax[id], runGrid.az[id], runGrid.bx[id], runGrid.bz[id]);
      if (hit && r.edge >= 0) r.ramps.push({ s: r.cum[i] + (r.cum[i + 1] - r.cum[i]) * hit[1], half: AISLE_HALF });
    });
  }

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
  const onWalk = (x: number, z: number, room: number, of: readonly Crosswalk[] = crosswalks) => of.some((c) => {
    if (Math.abs(x - c.x) > 40 || Math.abs(z - c.z) > 40) return false;
    const u = -(x - c.x) * c.dz + (z - c.z) * c.dx, v = (x - c.x) * c.dx + (z - c.z) * c.dz - u * c.skew;
    return Math.abs(u) < c.hw && Math.abs(v) < c.half + room;
  });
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
      // (A link too short for its crosswalk has no room for a stop bar.)
      if ([0.1, 0.5, 0.9].some((f) => onWalk(...p(left + (right - left) * f, v0), 0.2))) continue;
      polys.push({ kind: 'white', pts: [p(left, v0), p(right, v0), p(right, v1), p(left, v1)], tx: a.dx, tz: a.dz, half: STOP_W / 2 });
    }
  }
  for (const a of aisles) for (const pts of bayLines(a)) lines.push({ kind: 'white', pts, width: LINE_W });
  // Crosswalk paint.
  const kerbAcross = (a: XZ, b: XZ) => {
    let hit = false;
    runGrid.near((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, (id) => {
      hit ||= !!runs[runGrid.tag[id]].kerb[runGrid.sub[id]] && !!segSeg(a[0], a[1], b[0], b[1], runGrid.ax[id], runGrid.az[id], runGrid.bx[id], runGrid.bz[id]);
    });
    return hit;
  };
  // Where two meet at a corner, or two halves in the middle of the street, only one is painted.
  const painted: Crosswalk[] = [];
  const isPainted = (x: number, z: number) => onWalk(x, z, 0.2, painted);
  const order = [...crosswalks].sort((a, b) => Number(a.style === 'lines') - Number(b.style === 'lines') || Math.abs(a.skew) - Math.abs(b.skew));
  for (const cw of order) {
    if (cw.style === 'none') continue;
    const ax = cw.dx, az = cw.dz, nx = -az, nz = ax;
    const p = (u: number, v: number): XZ => onCrosswalk(cw, u, v);
    const half = cw.half;
    if (cw.style === 'brick') {
      const band = 0.3, u = cw.hw - 0.12;
      polys.push({ kind: 'brick', pts: [p(-u, -half + band), p(u, -half + band), p(u, half - band), p(-u, half - band)], tx: nx, tz: nz, half: 0 });
      for (const v of [-half, half - band]) polys.push({ kind: 'concrete', pts: [p(-u, v), p(u, v), p(u, v + band), p(-u, v + band)], tx: nx, tz: nz, half: 0 });
      painted.push(cw);
      continue;
    }
    if (cw.style === 'ladder') for (const v of [-half, half]) lines.push({ kind: 'white', pts: [p(-cw.hw + 0.3, v), p(cw.hw - 0.3, v)], width: 0.2 });
    if (cw.style === 'continental' || cw.style === 'ladder') {
      const bar = 0.6, gap = 0.6;
      const span = 2 * cw.hw - 0.6;
      const n = Math.max(1, Math.floor((span + gap) / (bar + gap)));
      const used = n * bar + (n - 1) * gap;
      for (let k = 0; k < n; k++) {
        const u0 = -used / 2 + k * (bar + gap);
        if ([-half, 0, half].some((v) => depth(...p(u0 + bar / 2, v)) < 0.1)) continue; // the nose of a median or a rounded corner
        if ([0.1, bar - 0.1].some((u) => kerbAcross(p(u0 + u, -half), p(u0 + u, half)))) continue;
        if ([-half, 0, half].some((v) => isPainted(...p(u0, v)) || isPainted(...p(u0 + bar, v)))) continue;
        polys.push({ kind: 'white', pts: [p(u0, -half), p(u0 + bar, -half), p(u0 + bar, half), p(u0, half)], tx: nx, tz: nz, half: bar / 2 });
      }
    } else {
      const w = 0.3;
      for (const v of [-half + w / 2, half - w / 2]) {
        let u0 = -cw.hw + 0.2, u1 = cw.hw - 0.2;
        while (u0 < 0 && isPainted(...p(u0, v))) u0 += 0.2;
        while (u1 > 0 && isPainted(...p(u1, v))) u1 -= 0.2;
        if (u1 - u0 > 1) polys.push({ kind: 'white', pts: [p(u0, v - w / 2), p(u1, v - w / 2), p(u1, v + w / 2), p(u0, v + w / 2)], tx: ax, tz: az, half: w / 2 });
      }
    }
    painted.push(cw);
  }
  // Where the two halves of a crosswalk over a divided street meet in front of the median, the bars run on between them.
  const gaps: [XZ, XZ, Crosswalk, Crosswalk][] = [];
  crosswalks.forEach((c, i) => {
    if (c.style !== 'continental' && c.style !== 'ladder') return;
    for (const b of crosswalks.slice(i + 1)) {
      if (b.style !== c.style || Math.hypot(b.x - c.x, b.z - c.z) > 34) continue;
      const end = (w: Crosswalk, o: Crosswalk): XZ => onCrosswalk(w, (Math.sign(-w.dz * (o.x - w.x) + w.dx * (o.z - w.z)) || 1) * w.hw);
      const p = end(c, b), q = end(b, c), l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const ux = (q[0] - p[0]) / l, uz = (q[1] - p[1]) / l;
      if (l < 1.2 || l > 17 || [c, b].some((w) => Math.abs((ux * w.dx + uz * w.dz) - w.skew * (-ux * w.dz + uz * w.dx)) / Math.hypot(1, w.skew) > 0.4)) continue;
      const steps = Array.from({ length: Math.ceil(l) + 1 }, (_, k) => k / Math.ceil(l));
      if (steps.every((f) => depth(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f) > 0.3) && !gaps.some((g) => Math.hypot(g[0][0] - p[0], g[0][1] - p[1]) + Math.hypot(g[1][0] - q[0], g[1][1] - q[1]) < 1)) gaps.push([p, q, c, b]);
    }
  });
  for (const [p, q, c, b] of gaps) {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round((l - 0.6) / 1.2)), ux = (q[0] - p[0]) / l, uz = (q[1] - p[1]) / l;
    const same = Math.sign(c.dx * b.dx + c.dz * b.dz) || 1;
    if (c.style === 'ladder') for (const v of [-0.5, 0.5]) lines.push({ kind: 'white', pts: [[p[0] + c.dx * c.half * v * 2, p[1] + c.dz * c.half * v * 2], [q[0] + b.dx * same * b.half * v * 2, q[1] + b.dz * same * b.half * v * 2]], width: 0.2 });
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n, dx = c.dx + (b.dx * same - c.dx) * f, dz = c.dz + (b.dz * same - c.dz) * f, d = Math.hypot(dx, dz), h = (c.half + (b.half - c.half) * f) / d;
      const at = (u: number, v: number): XZ => [p[0] + ux * (l * f + u) + dx * v * h, p[1] + uz * (l * f + u) + dz * v * h];
      const bar = [at(-0.3, -1), at(0.3, -1), at(0.3, 1), at(-0.3, 1)];
      if (bar.every((r) => depth(...r) > 0.1 && !isPainted(...r))) polys.push({ kind: 'white', pts: bar, tx: ux, tz: uz, half: 0.3 });
    }
  }
  const outer = outerStreets(t, OUTER_DRAWN);
  for (const o of outer) {
    const strip = (off: number): XZ[] => [[o.a[0] - o.dz * off, o.a[1] + o.dx * off], [o.b[0] - o.dz * off, o.b[1] + o.dx * off]];
    if (o.lanes.length === 1) for (const d of [-0.12, 0.12]) lines.push({ kind: 'yellow', pts: strip(o.lanes[0].off + d), width: LINE_W });
    else for (const l of o.lanes) for (const d of dashes(strip(l.off), DASH, GAP)) lines.push({ kind: 'white', pts: d, width: LINE_W });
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
  // Behind a kerb: not on the asphalt between two carriageways, where a median ends before the junction. (True where no kerb is near.)
  const behindKerb = (x: number, z: number) => {
    let best = Infinity, ok = true, any = false;
    runGrid.near(x, z, 12, (id) => {
      const run = runs[runGrid.tag[id]], k = runGrid.sub[id], kerb = !!run.kerb[k] && !!run.kerb[k + 1], { d } = runGrid.dist(id, x, z);
      if (d < 12 && kerb) any = true;
      if (d >= best) return;
      best = d;
      ok = kerb && (runGrid.bx[id] - runGrid.ax[id]) * (z - runGrid.az[id]) - (runGrid.bz[id] - runGrid.az[id]) * (x - runGrid.ax[id]) > 0;
    });
    return ok || !any;
  };
  const { heads, poles } = planSignalHeads(t, graph, sp, ends, junctions, H, depth, opts.details?.arms, behindKerb);

  // ---- signs -------------------------------------------------------------------------------------------------
  const laneGrid = new SegGrid(16);
  graph.lanes.forEach((l) => { for (let i = 0; i + 3 < l.pts.length; i += 2) laneGrid.add(l.pts[i], l.pts[i + 1], l.pts[i + 2], l.pts[i + 3], l.id); });
  const inLane = (x: number, z: number): boolean => {
    let hit = false;
    laneGrid.near(x, z, 4, (id) => { if (!hit && laneGrid.dist(id, x, z).d < graph.lanes[laneGrid.tag[id]].width / 2 + 0.3) hit = true; });
    return hit;
  };
  const posts = planSignPosts(t, opts.signs ?? [], H, inRoad, inJunction, junctions, inLane, poles, depth);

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
      if (!free(x, z, 1.5) || depth(x, z) > -0.3) continue;
      taken.push([x, z]);
      hydrants.push({ x, y: H(x, z), z, yaw: yawFacing(q.dz, -q.dx) });
      run.red.push([s - 2, s + 2]);
    }
  });
  const utility: UtilityPole[] = [];
  const wires: Wire[] = [];
  const nameHash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x9e3779b1); return (h >>> 0) / 4294967296; };
  /** Wires from pole to pole: power on the crossarms, telephone cables lower down. */
  const span = (a: UtilityPole, b: UtilityPole) => {
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    if (L >= 62) return;
    const turned = a.ax * b.ax + a.az * b.az < 0 ? -1 : 1; // the arms of the two poles may point opposite ways
    const string = (oa: number, ob: number, y: number, sag: number, radius: number) => wires.push({
      x0: a.x + a.ax * oa, y0: a.y + y, z0: a.z + a.az * oa, x1: b.x + b.ax * ob, y1: b.y + y, z1: b.z + b.az * ob, sag: L * sag, radius,
    });
    for (const o of [-0.75, 0, 0.75]) string(o, o * turned, 10.35, 0.011, 0.011);
    if (a.heavy && b.heavy) for (const o of [-0.95, -0.35, 0.35, 0.95]) string(o, o * turned, 9.15, 0.011, 0.014);
    for (const [y, sag] of [[7.3, 0.02], [6.8, 0.024]] as const) string(-0.12, -0.12 * turned, y, sag, 0.02);
  };
  const measured = opts.details?.wires;
  const lineEnds: { pole: UtilityPole; name: string; edge: number; /** Away from the edge. */ dx: number; dz: number }[] = [];
  t.edges.forEach((e, ei) => {
    if (e.kind === 'service') return;
    const A = edgeEnd(ei, true);
    let pick: number;
    if (measured) pick = measured[ei] ?? 0;
    else {
      // No survey: one side per street, the same along its length: the north-west side or the south-east side, by name.
      const mid = sampleLine(A.line, A.cum, A.len / 2);
      if (e.kind !== 'road' || busEdges.has(ei) || areaAt(mid.x, mid.z) !== 'other') return;
      const rightNW = mid.dz - mid.dx > 0; // right of a → b is (-dz, dx); north-west is (-1, -1)
      pick = rightNW === (nameHash(e.name ?? `e${ei}`) < 0.5) ? 1 : -1;
    }
    if (!pick) return;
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
      if (!measured && !run.kerb[i]) { prev = null; continue; }
      const x = q.x - q.dz * 0.45, z = q.z + q.dx * 0.45;
      if (!free(x, z, 1.2) || depth(x, z) > -0.3) { if (!measured) prev = null; continue; }
      taken.push([x, z]);
      // Durant Avenue's poles carry two rows of crossarms (2021 survey: two lines of wires side by side the whole way).
      const pole: UtilityPole = { x, y: H(x, z), z, ax: -q.dz, az: q.dx, transformer: hash01(ei, k, 6) < 0.22, heavy: !!measured && e.name === 'Durant Avenue' };
      utility.push(pole);
      if (prev) span(prev, pole);
      else lineEnds.push({ pole, name: e.name ?? '', edge: ei, dx: -q.dx, dz: -q.dz });
      prev = pole;
      if (k === n) lineEnds.push({ pole, name: e.name ?? '', edge: ei, dx: q.dx, dz: q.dz });
    }
  });
  // The line goes on over the side streets.
  if (measured) {
    const joined = new Set<(typeof lineEnds)[number]>();
    for (const a of lineEnds) {
      if (joined.has(a) || !a.name) continue;
      let best: (typeof lineEnds)[number] | null = null, bd = 62;
      for (const b of lineEnds) {
        if (b.edge === a.edge || b.name !== a.name || joined.has(b) || a.dx * b.dx + a.dz * b.dz > -0.7) continue;
        const d = Math.hypot(b.pole.x - a.pole.x, b.pole.z - a.pole.z);
        if (d < bd && (b.pole.x - a.pole.x) * a.dx + (b.pole.z - a.pole.z) * a.dz > d * 0.7) { best = b; bd = d; }
      }
      if (best) { span(a.pole, best.pole); joined.add(a); joined.add(best); }
    }
  }
  const walked = new SegGrid(16);
  crosswalks.forEach((c, i) => { const r = c.hw + 12; walked.add(...onCrosswalk(c, -r), ...onCrosswalk(c, r), i); });
  const chains = planChains(opts.details?.medians, H, (x, z) => {
    let hit = false;
    walked.near(x, z, 4, (id) => { if (walked.dist(id, x, z).d < crosswalks[walked.tag[id]].width / 2 + 0.3) hit = true; });
    return hit;
  });

  return { traffic: t, graph, ends, junctions, ribbons, runs, lines, polys, crosswalks, heads, poles, posts, hydrants, utility, wires, chains, outer, busEdges, drivesInGround: opts.drivesInGround };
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

/** Takes away kerbs that are shorter than `least` metres, counted over all runs that meet end to end. */
function dropScraps(runs: KerbRun[], least: number): void {
  const parts: { run: KerbRun; i: number; j: number; len: number; up: number }[] = [];
  for (const run of runs) {
    for (let i = 0; i < run.kerb.length; i++) {
      if (!run.kerb[i]) continue;
      let j = i;
      while (j + 1 < run.kerb.length && run.kerb[j + 1]) j++;
      parts.push({ run, i, j, len: run.cum[j] - run.cum[i], up: parts.length });
      i = j;
    }
  }
  const root = (k: number): number => (parts[k].up === k ? k : (parts[k].up = root(parts[k].up)));
  const ends = new Map<string, [number, number, number][]>();
  parts.forEach((p, k) => {
    for (const e of [p.i, p.j]) {
      const [x, z] = p.run.pts[e];
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
        for (const [a, b, o] of ends.get(`${Math.floor(x) + u},${Math.floor(z) + v}`) ?? []) {
          if (Math.hypot(a - x, b - z) > 0.4 || root(o) === root(k)) continue;
          parts[root(o)].len += parts[root(k)].len;
          parts[root(k)].up = root(o);
        }
      }
      const cell = `${Math.floor(x)},${Math.floor(z)}`;
      ends.set(cell, [...(ends.get(cell) ?? []), [x, z, k]]);
    }
  });
  parts.forEach((p, k) => { if (parts[root(k)].len < least) for (let i = p.i; i <= p.j; i++) p.run.kerb[i] = p.run.walk[i] = 0; });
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

/** Posts stand this far outside the kerb (m, to the middle of the post). */
export const POST_OUT = 0.65;
/** Heights above the sidewalk (m): mast arm, head under it, head on a post, walk head. */
const MAST_Y = 6.3, HEAD_Y = 5.35, POLE_HEAD_Y = 3.65, PED_Y = 2.45;

/** Short brackets hold the heads away from the posts south of campus (photographs of Telegraph at Durant and at Channing). */
const bracketLength = (x: number, z: number) => (x > -340 && z > 360 ? 1.1 : 0.5);

/**
 * Heads and poles for every signalised approach and walk-controlled crossing. Posts stand on the sidewalk at the corners
 * (`depth`: see roadDepth) and beside the crosswalks, not on them, and are shared. Nearly all of the city's signals hang
 * on such posts: one head on the far right corner, one on the far left. A long arm reaches over the road only where the
 * survey shows one (`arms`).
 */
export function planSignalHeads(
  t: Traffic, g: LaneGraph, sp: SignalPlan, ends: RoadEnd[], junctions: JunctionShape[], H: (x: number, z: number) => number,
  depth: (x: number, z: number) => number = roadDepth(t, junctions), arms: readonly SignalArm[] = [],
  behindKerb: (x: number, z: number) => boolean = () => true,
): { heads: SignalHead[]; poles: SignalPole[] } {
  const heads: SignalHead[] = [];
  const poles: SignalPole[] = [];
  const lanePt = (id: number, s: number) => {
    const l = g.lanes[id];
    const pts = Array.from({ length: l.pts.length / 2 }, (_, k): XZ => [l.pts[k * 2], l.pts[k * 2 + 1]]);
    return sampleLine(pts, cumLength(pts), s);
  };
  // Where people step onto the crosswalks.
  const landings = new SegGrid(16);
  const mids = crossLines(t);
  t.crossings.forEach((c, ci) => {
    const r = ends[c.edge * 2].hw + 2.5;
    if (t.edges[c.edge].kind !== 'service') landings.add(...onCrosswalk(mids[ci], -r), ...onCrosswalk(mids[ci], r), ci);
  });
  const clear = (x: number, z: number) => {
    if (depth(x, z) > -POST_OUT || !behindKerb(x, z)) return false;
    let ok = true;
    landings.near(x, z, 4, (id) => { if (landings.dist(id, x, z).d < t.crossings[landings.tag[id]].width / 2 + 0.15) ok = false; });
    return ok;
  };
  /** The nearest place for a post. */
  const sidewalk = (x: number, z: number, reach = 9) => nearestSpot(x, z, clear, reach);
  /** A post at (x, z), or one standing close by on the same corner. */
  const postAt = (x: number, z: number, height: number, share: number): SignalPole => {
    let best: SignalPole | null = null, bd = share;
    for (const p of poles) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d >= bd) continue;
      let across = false;
      for (let u = 0.2; u < 0.9; u += 0.2) if (depth(x + (p.x - x) * u, z + (p.z - z) * u) > 0.2) across = true;
      if (!across) { best = p; bd = d; }
    }
    if (!best) poles.push((best = { x, y: H(x, z), z, height, arms: [] }));
    best.height = Math.max(best.height, height);
    return best;
  };
  const approaches = signalApproaches(g, sp).map((id) => {
    const a = g.approaches[id];
    const exit = straightExit(g, id);
    const at = exit ? lanePt(exit[0], Math.min(1.5, g.lanes[exit[0]].length * 0.3)) : null;
    return { id, a, exit, at };
  });
  // Each long arm carries the lights of the approach that looks at it, over the lanes it drives into.
  const armOf = new Map<number, SignalArm>();
  const pairs = arms.flatMap((m) => approaches.flatMap((q) => {
    if (!q.at) return [];
    const L = Math.hypot(m[2] - m[0], m[3] - m[1]), across = ((m[2] - m[0]) * q.a.dx + (m[3] - m[1]) * q.a.dz) / L;
    const d = Math.hypot(m[2] - q.at.x, m[3] - q.at.z);
    const ahead = (m[2] - q.a.x) * q.a.dx + (m[3] - q.a.z) * q.a.dz;
    return Math.abs(across) < 0.45 && d < 11 && ahead > 5 ? [{ m, q, d }] : [];
  })).sort((p, q) => p.d - q.d);
  for (const { m, q } of pairs) if (!armOf.has(q.id) && ![...armOf.values()].includes(m)) armOf.set(q.id, m);

  for (const { id, a, exit, at } of approaches) {
    const yaw = yawFacing(-a.dx, -a.dz);
    const head = (x: number, y: number, z: number) => heads.push({ kind: 'vehicle', x, y, z, yaw, node: a.node, approach: id, edge: a.edge, crossing: -1 });
    /** A head on a post, held out on a bracket towards the lanes: side 1 = the post is on the right of the road. */
    const onPost = (p: SignalPole, side: 1 | -1) => {
      const reach = side === 1 ? bracketLength(p.x, p.z) : 0.5;
      const bx = a.dz * side, bz = -a.dx * side;
      p.arms.push({ dx: bx, dz: bz, length: reach, y: POLE_HEAD_Y + 0.62, mast: false });
      head(p.x + bx * reach, p.y + POLE_HEAD_Y, p.z + bz * reach);
    };
    const spots: { x: number; z: number; side: 1 | -1 }[] = [];
    if (exit && at) {
      const l0 = g.lanes[exit[0]], e = t.edges[l0.edge], lay = g.layouts[l0.edge];
      const off = l0.dir === 1 ? lay.ab[0] : -lay.ba[0]; // of the lane, right of the centre line
      for (const side of [1, -1] as const) {
        const u = side * (e.width / 2 + POST_OUT + 0.05) - off;
        spots.push({ x: at.x - at.dz * u, z: at.z + at.dx * u, side });
      }
      const m = armOf.get(id);
      if (m) {
        const L = Math.hypot(m[2] - m[0], m[3] - m[1]), ux = (m[2] - m[0]) / L, uz = (m[3] - m[1]) / L;
        // The survey loses the foot of the arm: follow it back to the sidewalk.
        let foot: XZ | null = null;
        for (let s = -0.5; s <= 6 && !foot; s += 0.25) if (clear(m[0] - ux * s, m[1] - uz * s)) foot = [m[0] - ux * s, m[1] - uz * s];
        foot ??= sidewalk(m[0], m[1], 5);
        if (foot) {
          const p = postAt(foot[0], foot[1], MAST_Y + 0.4, 2.5);
          const dx = m[2] - p.x, dz = m[3] - p.z, len = Math.hypot(dx, dz);
          p.arms.push({ dx: dx / len, dz: dz / len, length: len, y: MAST_Y, mast: true });
          for (const s of len > 5.5 ? [len - 0.3, len - 3.3] : [len - 0.3]) head(p.x + (dx / len) * s, p.y + HEAD_Y, p.z + (dz / len) * s);
          const right = (p.x - at.x) * -at.dz + (p.z - at.z) * at.dx > 0 ? 1 : -1;
          onPost(p, right);
          spots.splice(right === 1 ? 0 : 1, 1);
        }
      }
    } else {
      // No straight-on exit (the stem of a T): posts on the far side of the junction, right and left.
      let far = 0;
      const ring = junctions[a.node].ring;
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length];
        const hit = segSeg(a.x, a.z, a.x + a.dx * 60, a.z + a.dz * 60, p[0], p[1], q[0], q[1]);
        if (hit) far = Math.max(far, hit[0] * 60);
      }
      if (far <= 0) far = 2 * Math.hypot(t.nodes[a.node].x - a.x, t.nodes[a.node].z - a.z) + 2;
      const half = Math.hypot(a.right[0] - a.left[0], a.right[1] - a.left[1]) / 2 + 0.6;
      for (const side of [1, -1] as const) {
        spots.push({ x: a.x + a.dx * (far + 0.9) - a.dz * side * half, z: a.z + a.dz * (far + 0.9) + a.dx * side * half, side });
      }
    }
    const used: SignalPole[] = [];
    for (const s of spots) {
      const q = sidewalk(s.x, s.z);
      if (!q) continue;
      const p = postAt(q[0], q[1], POLE_HEAD_Y + 0.85, 5);
      if (used.includes(p)) continue;
      used.push(p);
      onPost(p, s.side);
    }
    if (!heads.some((h) => h.approach === id)) {
      const q = sidewalk(a.right[0] - a.dz * 0.7, a.right[1] + a.dx * 0.7, 14); // at least one on the near corner
      if (q) onPost(postAt(q[0], q[1], POLE_HEAD_Y + 0.85, 5), 1);
    }
  }
  // Pedestrian heads: both ends of each walk-controlled crossing, facing across the road.
  t.crossings.forEach((c, ci) => {
    if (sp.crossingSignal[ci] < 0 || mids[ci].same >= 0) return;
    const e = t.edges[c.edge], q = mids[ci], hw = e.width / 2;
    const na = t.nodes[e.a], nb = t.nodes[e.b];
    const towardB = Math.hypot(c.x - nb.x, c.z - nb.z) < Math.hypot(c.x - na.x, c.z - na.z) ? 1 : -1;
    for (const side of [1, -1]) {
      const nx = -q.dz * side, nz = q.dx * side;
      const [x, z] = onCrosswalk(q, side * (hw + POST_OUT + 0.1), towardB * (q.half + 0.45));
      // A crossing of one carriageway may end in the gap of the median: then the light stands on the far sidewalk.
      let at = sidewalk(x, z, 3.5);
      for (let d = 2; d <= 34 && !at; d += 1) at = sidewalk(x + nx * d, z + nz * d, 1.5);
      at ??= sidewalk(x, z, 14) ?? [x, z];
      const host = postAt(at[0], at[1], PED_Y + 0.45, 4.5);
      heads.push({ kind: 'ped', x: host.x - nx * 0.26, y: host.y + PED_Y, z: host.z - nz * 0.26, yaw: yawFacing(-nx, -nz), node: -1, approach: -1, edge: c.edge, crossing: ci });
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
  poles: readonly SignalPole[] = [], depth: (x: number, z: number) => number = () => -9,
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
    // (Pushed out of one road, it may stand in the next.)
    const q = nearestSpot(x, z, (u, v) => depth(u, v) < -0.3, 6)
      ?? nearestSpot(x, z, (u, v) => depth(u, v) < -0.1, 9); // the narrow strip between two carriageways
    return { ...s, x: q ? q[0] : x, z: q ? q[1] : z };
  }).filter((s) => depth(s.x, s.z) < 0 && !inLane(s.x, s.z)); // still in the roadway (overlapping carriageways): left out
  const byName = new Map<string, number[]>();
  t.edges.forEach((e, ei) => { if (e.name) { let l = byName.get(e.name); if (!l) byName.set(e.name, (l = [])); l.push(ei); } });
  const named = new Set<SignalPole>();
  const poleOn = (x: number, z: number): SignalPole | null => {
    let best: SignalPole | null = null, bd = 11;
    for (const p of poles) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d >= bd || p.height < POLE_HEAD_Y) continue;
      if ([0.25, 0.5, 0.75].some((u) => depth(x + (p.x - x) * u, z + (p.z - z) * u) > 0.2)) continue; // another corner
      best = p; bd = d;
    }
    return best;
  };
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
    // At signals the names are fixed to the signal post on that corner, pointing away from the road.
    const pole = blade ? poleOn(x, z) : null;
    if (blade && pole) {
      if (!named.has(pole)) {
        named.add(pole);
        const names = streetNames(blade.text);
        posts.push({
          x: pole.x, y: pole.y, z: pole.z, height: 0,
          plates: names.map((name, k) => {
            const dir = streetDir(t, name, x, z, byName) ?? [Math.cos(k * Math.PI / 2), Math.sin(k * Math.PI / 2)];
            const inward = depth(pole.x + dir[0] * 1.5, pole.z + dir[1] * 1.5) > depth(pole.x - dir[0] * 1.5, pole.z - dir[1] * 1.5);
            return { kind: 'street-name' as const, text: name, yaw: Math.atan2(-dir[1], dir[0]), y: 2.9 + k * (BLADE_H + 0.035), tone: bladeTone(x, z), flag: inward ? -1 as const : 1 as const };
          }),
        });
      }
      if (!plates.length) continue;
    } else if (blade) {
      const names = streetNames(blade.text);
      let by = Math.max(y + 0.1, 2.75) + BLADE_H / 2;
      // The post stops at the lower blade's bracket, so it never runs through the names.
      top = by - BLADE_H / 2 - 0.03;
      names.forEach((name, k) => {
        const dir = streetDir(t, name, x, z, byName);
        const yaw = dir ? Math.atan2(-dir[1], dir[0]) : blade.yaw + (k ? Math.PI / 2 : 0) + Math.PI / 2;
        plates.push({ kind: 'street-name', text: name, yaw, y: by, tone: bladeTone(x, z) });
        by += BLADE_H + 0.035;
      });
    }
    posts.push({ x, y: H(x, z), z, height: top, plates });
  }
  // Long arms carry the name of the street they reach along.
  for (const p of poles) for (const a of p.arms) {
    if (!a.mast) continue;
    let best = 30, name = '';
    for (const e of t.edges) {
      if (!e.name || e.kind === 'service') continue;
      for (let i = 1; i < e.points.length; i++) {
        const [ax, az] = e.points[i - 1], [bx, bz] = e.points[i], l = Math.hypot(bx - ax, bz - az);
        if (l < 0.5 || Math.abs(((bx - ax) * a.dx + (bz - az) * a.dz) / l) < 0.8) continue;
        const d = segDist(p.x, p.z, e.points[i - 1], e.points[i]);
        if (d < best) { best = d; name = e.name; }
      }
    }
    if (name) posts.push({ x: p.x + a.dx * a.length * 0.35, y: p.y, z: p.z + a.dz * a.length * 0.35, height: 0, plates: [{ kind: 'street-name', text: name, yaw: Math.atan2(-a.dz, a.dx), y: a.y - 0.4, tone: 'green' }] });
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
export const SURF = { asphalt: 0, concrete: 1, paint: 2, kerb: 3, planter: 4, tactile: 5, iron: 6, laid: 7, pavers: 8, /** Paint on the surface class n - 32. */ paintOn: 32 } as const;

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
  brick: [0.29, 0.1, 0.072],
} as const satisfies Record<string, readonly [number, number, number]>;

/** Vertical depth tolerance (m) per layer: the shader pulls these surfaces toward the camera along the view ray. */
export const BIAS = { road: 0.03, walk: 0.02, laid: 0.065, paint: 0.09, kerb: 0 } as const;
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
export interface GridVertex { x: number; y: number; z: number; n?: V3; c: V3; surf: number; tx?: number; tz?: number; side?: number; half?: number; /** Metres along the run, for the joints of a walk that turns. */ run?: number; bias: number }

/** Joints of sidewalks, metres apart. */
export const JOINT = 1.5;
/** Metres along a walk as the two free bytes of aThin: panels from 1 on (side, as n / 127) and the share of the panel (half). */
export function packRun(m: number): [side: number, half: number] {
  const n = Math.max(0, Math.min(61, Math.floor(m / JOINT)));
  return [(n + 1) / 127, Math.min(1, Math.max(0, m / JOINT - n)) * THIN_MAX];
}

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
  private scratch = new Float64Array(4096 * 17);
  private readonly gv: GridVertex = { x: 0, y: 0, z: 0, c: [0, 0, 0], surf: 0, bias: 0 };
  grid(rows: number, cols: number, at: (i: number, j: number, v: GridVertex) => void): void {
    const STEP = 8, K = 17;
    const N = rows * cols;
    if (this.scratch.length < N * K) this.scratch = new Float64Array(N * K * 2);
    const S = this.scratch, v = this.gv;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      v.n = undefined; v.tx = 0; v.tz = 0; v.side = 0; v.half = 0; v.run = undefined;
      at(i, j, v);
      const o = (i * cols + j) * K;
      S[o] = v.x; S[o + 1] = v.y; S[o + 2] = v.z;
      if (v.n) { S[o + 3] = v.n[0]; S[o + 4] = v.n[1]; S[o + 5] = v.n[2]; S[o + 6] = 1; } else S[o + 6] = 0;
      S[o + 7] = v.c[0]; S[o + 8] = v.c[1]; S[o + 9] = v.c[2]; S[o + 10] = v.surf;
      S[o + 11] = v.tx ?? 0; S[o + 12] = v.tz ?? 0; S[o + 13] = v.side ?? 0; S[o + 14] = v.half ?? 0; S[o + 15] = v.bias; S[o + 16] = v.run ?? NaN;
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
      const from = Math.floor(S[i0 * cols * K + 16] / JOINT) * JOINT; // whole panels, so the joints go on in the next piece
      for (let i = i0; i <= i1; i++) for (let j = 0; j < cols; j++) {
        const o = (i * cols + j) * K;
        if (from === from) [S[o + 13], S[o + 14]] = packRun(S[o + 16] - from);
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

/** Where the kerbs and sidewalks of the plan lie over the ground (and a little beside them): nothing grows there. */
export function walkCover(plan: Pick<StreetPlan, 'runs'>, beside = 0.2): (x: number, z: number) => boolean {
  const grid = new SegGrid(16);
  let most = 0;
  plan.runs.forEach((run, r) => {
    for (let i = 1; i < run.pts.length; i++) if (run.kerb[i - 1] && run.kerb[i]) {
      grid.add(run.pts[i - 1][0], run.pts[i - 1][1], run.pts[i][0], run.pts[i][1], r, i);
      most = Math.max(most, run.walk[i - 1], run.walk[i]);
    }
  });
  return (x, z) => {
    let hit = false;
    grid.near(x, z, most + beside, (id) => {
      if (hit) return;
      const { d, t } = grid.dist(id, x, z), run = plan.runs[grid.tag[id]], i = grid.sub[id];
      if (d > Math.max(KERB_TOP, run.walk[i - 1] + (run.walk[i] - run.walk[i - 1]) * t) + beside) return;
      const vx = grid.bx[id] - grid.ax[id], vz = grid.bz[id] - grid.az[id], px = x - grid.ax[id], pz = z - grid.az[id];
      // past the end of a piece only as far as the wedge of a bend reaches
      const l = Math.hypot(vx, vz), s = (px * vx + pz * vz) / (l || 1);
      if (Math.max(-s, s - l) > 0.35 * d) return;
      const right = vx * pz - vz * px > 0; // the sidewalk is to the right of the run
      // in front of houses a planter strip lies between kerb and sidewalk
      if (right ? !(run.residential && run.walk[i] >= WALK_RES - 0.2 && d > KERB_TOP + beside && d < PLANTER_TO - beside) : d < beside) hit = true;
    });
    return hit;
  };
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

  // ---- main streets past the edge of the map: asphalt, sidewalks, and what lies between the carriageways ------
  for (const o of plan.outer) {
    const strips: { u0: number; u1: number; surf: number; c: V3; lift: number }[] = [
      { u0: o.left - WALK_FULL, u1: o.left, surf: SURF.concrete, c: COL.concrete, lift: KERB_H }, { u0: o.right, u1: o.right + WALK_FULL, surf: SURF.concrete, c: COL.concrete, lift: KERB_H },
      ...o.lanes.map((l) => ({ u0: l.off - l.width / 2, u1: l.off + l.width / 2, surf: SURF.asphalt, c: COL.asphalt, lift: ROAD_LIFT })),
    ];
    for (let k = 1; k < o.lanes.length; k++) {
      const u0 = o.lanes[k - 1].off + o.lanes[k - 1].width / 2, u1 = o.lanes[k].off - o.lanes[k].width / 2;
      if (u1 > u0 + 0.2) strips.push({ u0, u1, surf: SURF.planter, c: COL.planter, lift: KERB_H });
    }
    const n = Math.ceil(Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) / 6);
    for (const q of strips) {
      const cols = Math.max(1, Math.ceil((q.u1 - q.u0) / 4));
      gb.grid(n + 1, cols + 1, (i, j, v) => {
        const u = q.u0 + ((q.u1 - q.u0) * j) / cols;
        const x = o.a[0] + ((o.b[0] - o.a[0]) * i) / n - o.dz * u, z = o.a[1] + ((o.b[1] - o.a[1]) * i) / n + o.dx * u;
        v.x = x; v.y = H(x, z) + q.lift; v.z = z; v.c = q.c; v.surf = q.surf; v.tx = o.dx; v.tz = o.dz; v.bias = BIAS.road;
      });
    }
  }

  // ---- junction areas (polar fill from the node) -------------------------------------------------------
  const street = new Set(t.edges.flatMap((e) => (e.kind === 'service' && plan.drivesInGround ? [] : [e.a, e.b])));
  for (const j of plan.junctions) {
    if (j.ring.length < 3 || !street.has(j.node)) continue;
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
    const laid: { st: Station[]; rows: [number, number, number][][] }[] = [];
    let i0 = 0;
    while (i0 < st.length) {
      if (!st[i0].kerb) { i0++; continue; }
      let i1 = i0;
      while (i1 + 1 < st.length && st[i1 + 1].kerb) i1++;
      if (i1 > i0) laid.push({ st: st.slice(i0, i1 + 1), rows: emitKerb(gb, H, run, st.slice(i0, i1 + 1)) });
      i0 = i1 + 1;
    }
    /** The sidewalk as drawn, u metres out at s along the run. */
    const drawn = (s: number, u: number): number => {
      for (const { st: q, rows } of laid) {
        const i = q.findIndex((v, k) => k > 0 && q[k - 1].s <= s && s <= v.s);
        if (i < 0) continue;
        const f = (s - q[i - 1].s) / (q[i].s - q[i - 1].s || 1);
        const at = (k: number) => {
          const row = rows[k], d = row.map((p) => Math.hypot(p[0] - q[k].x, p[2] - q[k].z)), j = u < d[1] ? 1 : 2;
          return row[j - 1][1] + (row[j][1] - row[j - 1][1]) * Math.max(0, Math.min(1, (u - d[j - 1]) / (d[j] - d[j - 1] || 1)));
        };
        return at(i - 1) + (at(i) - at(i - 1)) * f;
      }
      return -Infinity;
    };
    // Tactile warning pads on the ramps.
    for (const r of run.ramps) {
      const k = st.findIndex((s) => Math.abs(s.s - r.s) < r.half + 0.01);
      if (k < 0 || !st[k].kerb || st[k].walk < 0.9 || run.isle) continue; // none on an island or in the way into a side aisle
      const a = sampleLine(run.pts, run.cum, r.s - r.half + 0.12), c = sampleLine(run.pts, run.cum, r.s + r.half - 0.12);
      const b = gb.bucket(a.x, a.z);
      const ids: number[] = [];
      for (const [q, at] of [[a, r.s - r.half + 0.12], [c, r.s + r.half - 0.12]] as const) for (const u of [0.12, 0.8]) {
        const x = q.x - q.dz * u, z = q.z + q.dx * u;
        ids.push(gb.vert(b, x, Math.max(walkHeight(H, { ...q, ramp: 1 }, u), drawn(at, u)) + 0.012, z, gb.normal(x, z), COL.tactile, SURF.tactile, q.dx, q.dz, 0, 0, BIAS.paint));
      }
      gb.tri(b, ids[0], ids[1], ids[2]);
      gb.tri(b, ids[1], ids[3], ids[2]);
    }
  }

  // ---- paint ---------------------------------------------------------------------------------------------
  for (const l of plan.lines) {
    // Pulled as far toward the camera as paint, a broad course would stand in the depth like a kerb, with a kerb's shade beside
    // it: it follows the ground more closely instead.
    const broad = l.laid !== undefined && l.width > 0.25, cols = broad ? 3 : 2, bias = broad ? BIAS.road : BIAS.paint;
    const pts = densify(l.pts, broad ? 0.75 : l.laid ? 1.5 : 4), lift = l.laid ? LAID_LIFT : PAINT_LIFT;
    if (pts.length < 2) continue;
    const c = l.laid ?? (l.kind === 'yellow' ? COL.yellow : COL.white), surf = l.laid ? SURF.laid : l.on ? SURF.paintOn + l.on : SURF.paint;
    const hwid = l.width / 2;
    const dirs = pts.map((_, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
      return [-dz / len, dx / len] as const; // right of travel
    });
    gb.grid(pts.length, cols, (i, j, v) => {
      const side = (2 * j) / (cols - 1) - 1;
      const [nx, nz] = dirs[i];
      const x = pts[i][0] + nx * hwid * side, z = pts[i][1] + nz * hwid * side;
      v.x = x; v.y = H(x, z) + lift; v.z = z; v.c = c; v.surf = surf; v.tx = nx; v.tz = nz; v.side = side; v.half = hwid; v.bias = bias;
    });
  }
  for (const p of plan.polys) {
    const laid = p.kind === 'brick' || p.kind === 'concrete';
    const c = laid ? COL[p.kind as 'brick' | 'concrete'] : p.kind === 'iron' ? COL.iron : p.kind === 'yellow' ? COL.yellow : COL.white;
    const surf = p.kind === 'brick' ? SURF.pavers : p.kind === 'concrete' ? SURF.concrete : p.kind === 'iron' ? SURF.iron : SURF.paint;
    let cx = 0, cz = 0;
    for (const q of p.pts) { cx += q[0]; cz += q[1]; }
    cx /= p.pts.length; cz /= p.pts.length;
    const { pts, tris } = subdividePoly(p.pts, 1.5);
    const b = gb.bucket(cx, cz);
    const ids = pts.map(([x, z]) => {
      const side = p.half > 0 ? Math.sign((x - cx) * p.tx + (z - cz) * p.tz) : 0;
      return gb.vert(b, x, H(x, z) + (laid ? (ROAD_LIFT + PAINT_LIFT) / 2 : PAINT_LIFT), z, gb.normal(x, z), c, surf, p.tx, p.tz, side, p.half, laid ? BIAS.laid : BIAS.paint);
    });
    for (const [i, j, k] of tris) {
      const [ax, az] = pts[i], [bx, bz] = pts[j], [qx, qz] = pts[k];
      const cross = (bx - ax) * (qz - az) - (bz - az) * (qx - ax);
      if (cross < 0) gb.tri(b, ids[i], ids[j], ids[k]); else gb.tri(b, ids[i], ids[k], ids[j]);
    }
  }
  return gb.meshes();
}

/** Lifts the points of a surface (rows of [x, y, z]) where the ground bulges through between them, by 12 cm at most. */
export function overGround(H: (x: number, z: number) => number, rows: [number, number, number][][], clear = 0.012): void {
  for (let i = 1; i < rows.length; i++) for (let j = 1; j < rows[i].length; j++) {
    const a = rows[i - 1][j - 1], b = rows[i - 1][j], c = rows[i][j - 1], d = rows[i][j];
    let most = 0;
    for (const [u, v] of [[0.5, 0.5], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5], [0.25, 0.25], [0.75, 0.75], [0.25, 0.75], [0.75, 0.25]]) {
      const ka = (1 - u) * (1 - v), kb = (1 - u) * v, kc = u * (1 - v), kd = u * v;
      const y = a[1] * ka + b[1] * kb + c[1] * kc + d[1] * kd;
      most = Math.max(most, H(a[0] * ka + b[0] * kb + c[0] * kc + d[0] * kd, a[2] * ka + b[2] * kb + c[2] * kc + d[2] * kd) + clear - y);
    }
    if (most > 0) for (const p of [a, b, c, d]) p[1] += Math.min(0.12, most);
  }
}

/**
 * Kerb face, kerb top, planter strip (residential), sidewalk and a small outer bevel down to the ground, along
 * stations with a kerb. The sidewalk keeps at least the kerb top's height near the kerb and meets the lidar
 * ground (which already rises behind real kerbs) further out, so people walking it stay on the ground. Returns the rows of the sidewalk.
 */
function emitKerb(gb: GroundBuilder, H: (x: number, z: number) => number, run: KerbRun, st: Station[]): [number, number, number][][] {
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
  // Where the planter strip (residential) ends and the sidewalk starts.
  const planter = (s: Station) => (res && s.walk >= WALK_RES - 0.2 && s.ramp < 0.5 ? PLANTER_TO : KERB_TOP);
  const walk = st.map((s) => {
    const u0 = planter(s), u1 = Math.max(u0 + 0.05, s.walk);
    return [0, 1, 2].map((j) => { const u = u0 + ((u1 - u0) * j) / 2, [x, z] = out(s, u); return [x, walkHeight(H, s, u), z] as [number, number, number]; });
  });
  overGround(H, walk);
  // Kerb top, up to the edge of the sidewalk where that is lifted over the ground.
  gb.grid(st.length, 2, (i, j, v) => {
    const s = st[i];
    const u = j === 0 ? 0 : KERB_TOP;
    const [x, z] = out(s, u);
    const top = kerbTopAt(H, s);
    const y = j === 0 ? top : Math.max(top - 0.004, (planter(s) > u + 0.01 ? walkHeight(H, s, u) : walk[i][0][1]) - 0.002);
    v.x = x; v.y = y; v.z = z; v.n = UP; v.c = s.red ? COL.red : COL.kerb; v.surf = SURF.kerb; v.tx = s.dx; v.tz = s.dz; v.bias = BIAS.walk;
  });
  // Planter strip and sidewalk.
  if (res) {
    gb.grid(st.length, 2, (i, j, v) => {
      const s = st[i];
      const u = j === 0 ? KERB_TOP : planter(s);
      const [x, z] = out(s, u);
      const dip = planter(s) > KERB_TOP + 0.1 ? 0.03 : 0;
      v.x = x; v.y = (j === 1 && planter(s) > KERB_TOP + 0.01 ? walk[i][0][1] : walkHeight(H, s, u)) - dip; v.z = z; v.c = COL.planter; v.surf = SURF.planter; v.tx = s.dx; v.tz = s.dz; v.bias = BIAS.walk;
    });
  }
  gb.grid(st.length, 3, (i, j, v) => {
    const s = st[i], [x, y, z] = walk[i][j];
    v.x = x; v.y = y; v.z = z; v.c = COL.concrete; v.surf = SURF.concrete; v.tx = s.dx; v.tz = s.dz; v.run = s.s; v.bias = BIAS.walk;
  });
  // Outer bevel down to the ground.
  gb.grid(st.length, 2, (i, j, v) => {
    const s = st[i];
    const w = Math.max(KERB_TOP + 0.05, s.walk);
    const u = j === 0 ? w : w + 0.14;
    const [x, z] = out(s, u);
    const y = j === 0 ? walk[i][2][1] : H(x, z) - 0.05;
    const ox = -s.dz, oz = s.dx;
    v.x = x; v.y = y; v.z = z; v.n = [ox * 0.12, 0.99, oz * 0.12]; v.c = BEVEL; // (lit like the walk: a face turned from the sun drew a dark broken line where walk and paving meet)
    v.surf = SURF.concrete; v.tx = s.dx; v.tz = s.dz; v.run = s.s; v.bias = BIAS.walk;
  });
  return walk;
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
