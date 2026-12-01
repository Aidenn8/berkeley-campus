/**
 * The walking network the crowd routes on: Traffic.ped (footways, paths, steps, sidewalks and crossings),
 * plus short "link" edges this module adds where the data leaves gaps: loose ends a few metres apart, small
 * islands, and building doors to their nearest walkway. A link never crosses a road carriageway or a building,
 * so the only way over a road is a crossing.
 */
import type { Building, Place, Traffic, World } from '../../data/types';

/** Edge kinds: Traffic.ped kinds 0..5 plus our own links. */
export const EK = { footway: 0, path: 1, cycleway: 2, steps: 3, crossing: 4, sidewalk: 5, link: 6 } as const;

export interface Door {
  entrance: number;
  building: number;
  /** Just outside the door. */
  x: number;
  z: number;
  /** Just inside the wall (people appear and vanish here, hidden by the building). */
  ix: number;
  iz: number;
  /** Outward facing, three.js rotation.y. */
  yaw: number;
  /** Graph node at the door, or -1 when no walkway can be reached without crossing a road. */
  node: number;
  /** Building of a class destination (a Berkeley Time place). */
  academic: boolean;
  main: boolean;
}

// ---------------------------------------------------------------------------------------------------------
// Geometry helpers

function segPointDist2(ax: number, az: number, bx: number, bz: number, px: number, pz: number): number {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = ax + dx * t - px, ez = az + dz * t - pz;
  return ex * ex + ez * ez;
}

function segsIntersect(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): boolean {
  const d1 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx);
  const d2 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
  const d3 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  const d4 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function segSegDist(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): number {
  if (segsIntersect(ax, az, bx, bz, cx, cz, dx, dz)) return 0;
  return Math.sqrt(Math.min(
    segPointDist2(cx, cz, dx, dz, ax, az), segPointDist2(cx, cz, dx, dz, bx, bz),
    segPointDist2(ax, az, bx, bz, cx, cz), segPointDist2(ax, az, bx, bz, dx, dz),
  ));
}

export function pointInRing(ring: readonly (readonly [number, number])[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Segments in a uniform grid (cell metres), each with a half width. */
class SegGrid {
  readonly ax: number[] = []; readonly az: number[] = []; readonly bx: number[] = []; readonly bz: number[] = [];
  readonly hw: number[] = [];
  readonly tag: number[] = [];
  private cells = new Map<number, number[]>();
  private stamp: Int32Array = new Int32Array(0);
  private mark = 0;
  constructor(private cell = 24) {}
  private key(cx: number, cz: number): number { return (cx + 32768) * 65536 + (cz + 32768); }
  add(ax: number, az: number, bx: number, bz: number, hw: number, tag: number): void {
    const i = this.ax.length;
    this.ax.push(ax); this.az.push(az); this.bx.push(bx); this.bz.push(bz); this.hw.push(hw); this.tag.push(tag);
    const c = this.cell;
    const x0 = Math.floor((Math.min(ax, bx) - hw) / c), x1 = Math.floor((Math.max(ax, bx) + hw) / c);
    const z0 = Math.floor((Math.min(az, bz) - hw) / c), z1 = Math.floor((Math.max(az, bz) + hw) / c);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const k = this.key(cx, cz);
      let list = this.cells.get(k);
      if (!list) this.cells.set(k, (list = []));
      list.push(i);
    }
  }
  /** Calls fn for each segment whose cell overlaps the box (each once). */
  each(minX: number, minZ: number, maxX: number, maxZ: number, fn: (i: number) => boolean | void): boolean {
    if (this.stamp.length < this.ax.length) this.stamp = new Int32Array(this.ax.length);
    const m = ++this.mark;
    const c = this.cell;
    for (let cx = Math.floor(minX / c); cx <= Math.floor(maxX / c); cx++) {
      for (let cz = Math.floor(minZ / c); cz <= Math.floor(maxZ / c); cz++) {
        const list = this.cells.get(this.key(cx, cz));
        if (!list) continue;
        for (const i of list) {
          if (this.stamp[i] === m) continue;
          this.stamp[i] = m;
          if (fn(i)) return true;
        }
      }
    }
    return false;
  }
}

/** Road carriageways (centre lines with half widths) for "is this on the road" questions. */
export class RoadIndex {
  private grid = new SegGrid(24);
  constructor(traffic: Pick<Traffic, 'edges'>) {
    traffic.edges.forEach((e, ei) => {
      for (let i = 0; i + 1 < e.points.length; i++) {
        const [ax, az] = e.points[i], [bx, bz] = e.points[i + 1];
        this.grid.add(ax, az, bx, bz, e.width / 2, ei);
      }
    });
  }
  /** Inside a carriageway (kerb to kerb). */
  inside(x: number, z: number): boolean {
    const g = this.grid;
    return g.each(x - 1, z - 1, x + 1, z + 1, (i) => segPointDist2(g.ax[i], g.az[i], g.bx[i], g.bz[i], x, z) < g.hw[i] * g.hw[i]);
  }
  /** Distance from the nearest kerb, negative inside a carriageway (capped at `max`). */
  clearance(x: number, z: number, max = 12): number {
    const g = this.grid;
    let best = max;
    g.each(x - max, z - max, x + max, z + max, (i) => {
      const d = Math.sqrt(segPointDist2(g.ax[i], g.az[i], g.bx[i], g.bz[i], x, z)) - g.hw[i];
      if (d < best) best = d;
    });
    return best;
  }
  /** Whether a straight walk from a to b would touch a carriageway (widened by margin). */
  segmentCrosses(ax: number, az: number, bx: number, bz: number, margin: number): boolean {
    const g = this.grid;
    const pad = 16 + margin;
    return g.each(Math.min(ax, bx) - pad, Math.min(az, bz) - pad, Math.max(ax, bx) + pad, Math.max(az, bz) + pad,
      (i) => segSegDist(ax, az, bx, bz, g.ax[i], g.az[i], g.bx[i], g.bz[i]) < g.hw[i] + margin);
  }
}

/** Building walls, for links that must not pass through a building and for path clearance. */
class WallIndex {
  private grid = new SegGrid(24);
  constructor(buildings: readonly Building[]) {
    for (const b of buildings) {
      const rings = [b.footprint, ...b.holes];
      for (const r of rings) for (let i = 0; i < r.length; i++) {
        const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length];
        this.grid.add(ax, az, bx, bz, 0, b.index);
      }
    }
  }
  crosses(ax: number, az: number, bx: number, bz: number, skipBuilding = -1): boolean {
    const g = this.grid;
    return g.each(Math.min(ax, bx) - 1, Math.min(az, bz) - 1, Math.max(ax, bx) + 1, Math.max(az, bz) + 1,
      (i) => g.tag[i] !== skipBuilding && segsIntersect(ax, az, bx, bz, g.ax[i], g.az[i], g.bx[i], g.bz[i]));
  }
  clearance(x: number, z: number, max = 8): number {
    const g = this.grid;
    let best = max * max;
    g.each(x - max, z - max, x + max, z + max, (i) => {
      const d = segPointDist2(g.ax[i], g.az[i], g.bx[i], g.bz[i], x, z);
      if (d < best) best = d;
    });
    return Math.sqrt(best);
  }
}

// ---------------------------------------------------------------------------------------------------------

/** Open paved areas where people spread across the whole width (plazas) and cyclists dismount. */
export function plazaZones(places: readonly Place[]): { ring?: [number, number][]; x: number; z: number; r: number }[] {
  return places
    .filter((p) => /plaza|sproul|sather gate/i.test(p.name))
    .map((p) => ({ ring: p.polygon as [number, number][] | undefined, x: p.center[0], z: p.center[1], r: p.radius }));
}

/** Whether a point is inside a place (its polygon, or its radius around the centre). */
export function inPlace(p: Pick<Place, 'polygon' | 'center' | 'radius'>, x: number, z: number, pad = 0): boolean {
  if (p.polygon && p.polygon.length >= 3 && pad === 0) return pointInRing(p.polygon, x, z);
  return Math.hypot(x - p.center[0], z - p.center[1]) < p.radius + pad;
}

function inZones(zones: ReturnType<typeof plazaZones>, x: number, z: number): boolean {
  for (const zn of zones) {
    if (zn.ring && zn.ring.length >= 3 ? pointInRing(zn.ring, x, z) : Math.hypot(x - zn.x, z - zn.z) < zn.r) return true;
  }
  return false;
}

/** How far to either side of an edge's centre line people may walk, by kind (footways and paths as wide as the walls and roads beside them allow, so a stream walks two or three abreast). */
const LAT_MAX = [1.5, 1.5, 0.9, 1.1, 1.4, 0.55, 0.35];

export interface WalkGraphOptions {
  /** Longest door-to-walkway link, m. */
  doorReach?: number;
  /** Loose ends closer than this are joined, m. */
  joinGap?: number;
}

export class WalkGraph {
  n = 0;
  x: Float32Array; y: Float32Array; z: Float32Array;
  edgeCount = 0;
  ea: Int32Array; eb: Int32Array; ekind: Uint8Array; elen: Float32Array;
  /** Crossing index (Traffic.crossings) for crossing edges, else -1. */
  ecross: Int32Array;
  /** Allowed sideways spread from the centre line, m. */
  elat: Float32Array;
  /** Cycling allowed. */
  ebike: Uint8Array;
  adjStart: Int32Array; adjEdge: Int32Array;
  /** Connected component per node; `main` is the largest. */
  comp: Int32Array;
  main = 0;
  doors: Door[] = [];
  readonly roads: RoadIndex;
  private cells = new Map<number, number[]>();
  private readonly cell = 16;

  constructor(nodes: { x: number[]; y: number[]; z: number[] }, edges: { a: number[]; b: number[]; kind: number[]; cross: number[] }, roads: RoadIndex) {
    this.roads = roads;
    const n = nodes.x.length;
    this.n = n;
    this.x = Float32Array.from(nodes.x); this.y = Float32Array.from(nodes.y); this.z = Float32Array.from(nodes.z);
    const m = edges.a.length;
    this.edgeCount = m;
    this.ea = Int32Array.from(edges.a); this.eb = Int32Array.from(edges.b);
    this.ekind = Uint8Array.from(edges.kind); this.ecross = Int32Array.from(edges.cross);
    this.elen = new Float32Array(m); this.elat = new Float32Array(m); this.ebike = new Uint8Array(m);
    for (let e = 0; e < m; e++) {
      const a = this.ea[e], b = this.eb[e];
      this.elen[e] = Math.max(0.01, Math.hypot(this.x[b] - this.x[a], this.z[b] - this.z[a]));
      this.elat[e] = LAT_MAX[this.ekind[e]] ?? 0.8;
    }
    const deg = new Int32Array(n + 1);
    for (let e = 0; e < m; e++) { deg[this.ea[e]]++; deg[this.eb[e]]++; }
    this.adjStart = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) this.adjStart[i + 1] = this.adjStart[i] + deg[i];
    this.adjEdge = new Int32Array(this.adjStart[n]);
    const fill = this.adjStart.slice(0, n);
    for (let e = 0; e < m; e++) { this.adjEdge[fill[this.ea[e]]++] = e; this.adjEdge[fill[this.eb[e]]++] = e; }
    this.comp = new Int32Array(n).fill(-1);
    const size: number[] = [];
    const stack: number[] = [];
    for (let s = 0; s < n; s++) {
      if (this.comp[s] >= 0) continue;
      const c = size.length;
      size.push(0);
      this.comp[s] = c;
      stack.push(s);
      while (stack.length) {
        const u = stack.pop()!;
        size[c]++;
        for (let k = this.adjStart[u]; k < this.adjStart[u + 1]; k++) {
          const v = this.other(this.adjEdge[k], u);
          if (this.comp[v] < 0) { this.comp[v] = c; stack.push(v); }
        }
      }
    }
    let best = 0;
    size.forEach((s, c) => { if (s > size[best]) best = c; });
    this.main = best;
    for (let i = 0; i < n; i++) {
      const k = this.cellKey(Math.floor(this.x[i] / this.cell), Math.floor(this.z[i] / this.cell));
      let list = this.cells.get(k);
      if (!list) this.cells.set(k, (list = []));
      list.push(i);
    }
  }

  private cellKey(cx: number, cz: number): number { return (cx + 32768) * 65536 + (cz + 32768); }

  other(e: number, a: number): number { return this.ea[e] === a ? this.eb[e] : this.ea[e]; }

  edgeBetween(a: number, b: number): number {
    for (let k = this.adjStart[a]; k < this.adjStart[a + 1]; k++) {
      const e = this.adjEdge[k];
      if (this.other(e, a) === b) return e;
    }
    return -1;
  }

  degree(a: number): number { return this.adjStart[a + 1] - this.adjStart[a]; }

  /** Nearest node within maxDist (optionally passing a filter), or -1. */
  nearest(x: number, z: number, maxDist: number, filter?: (i: number) => boolean): number {
    let best = -1, bd = maxDist * maxDist;
    this.within(x, z, maxDist, (i, d2) => { if (d2 < bd && (!filter || filter(i))) { bd = d2; best = i; } });
    return best;
  }

  /** Calls fn(node, squared distance) for nodes within r. */
  within(x: number, z: number, r: number, fn: (i: number, d2: number) => void): void {
    const c = this.cell, r2 = r * r;
    for (let cx = Math.floor((x - r) / c); cx <= Math.floor((x + r) / c); cx++) {
      for (let cz = Math.floor((z - r) / c); cz <= Math.floor((z + r) / c); cz++) {
        const list = this.cells.get(this.cellKey(cx, cz));
        if (!list) continue;
        for (const i of list) {
          const dx = this.x[i] - x, dz = this.z[i] - z, d2 = dx * dx + dz * dz;
          if (d2 <= r2) fn(i, d2);
        }
      }
    }
  }
}

/** Builds the walking graph for a world (empty when the world has no traffic data). */
export function buildWalkGraph(world: Pick<World, 'traffic' | 'buildings' | 'places' | 'heightAt'>, opts: WalkGraphOptions = {}): WalkGraph {
  const t = world.traffic;
  const roads = new RoadIndex(t ?? { edges: [] });
  const nodes = { x: [] as number[], y: [] as number[], z: [] as number[] };
  const edges = { a: [] as number[], b: [] as number[], kind: [] as number[], cross: [] as number[] };
  if (!t) return new WalkGraph(nodes, edges, roads);
  const walls = new WallIndex(world.buildings);
  const P = t.ped;
  const n0 = P.nodes.length / 3;
  for (let i = 0; i < n0; i++) { nodes.x.push(P.nodes[i * 3]); nodes.y.push(P.nodes[i * 3 + 1]); nodes.z.push(P.nodes[i * 3 + 2]); }
  const adj: Set<number>[] = Array.from({ length: n0 }, () => new Set<number>());
  const addEdge = (a: number, b: number, kind: number, cross = -1) => {
    if (a === b || adj[a].has(b)) return;
    adj[a].add(b); adj[b].add(a);
    edges.a.push(a); edges.b.push(b); edges.kind.push(kind); edges.cross.push(cross);
  };
  const nodeKey = (x: number, z: number) => `${Math.round(x * 4)},${Math.round(z * 4)}`;
  const crossAt = new Map<string, number>();
  t.crossings.forEach((c, ci) => crossAt.set(nodeKey(c.x, c.z), ci));
  for (let e = 0; e < P.edges.length / 2; e++) {
    const a = P.edges[e * 2], b = P.edges[e * 2 + 1];
    if (a >= n0 || b >= n0) continue;
    const kind = P.kind[e] ?? 0;
    let cross = -1;
    if (kind === EK.crossing) {
      // A Crossing sits exactly on a walking node of its crossing edges; fall back to the nearest one.
      cross = crossAt.get(nodeKey(nodes.x[a], nodes.z[a])) ?? crossAt.get(nodeKey(nodes.x[b], nodes.z[b])) ?? -1;
      if (cross < 0) {
        const mx = (nodes.x[a] + nodes.x[b]) / 2, mz = (nodes.z[a] + nodes.z[b]) / 2;
        let bd = 12 * 12;
        t.crossings.forEach((c, ci) => {
          const d = (c.x - mx) ** 2 + (c.z - mz) ** 2;
          if (d < bd) { bd = d; cross = ci; }
        });
      }
    }
    addEdge(a, b, kind, cross);
  }

  // Node grid for the repairs below.
  const cell = 16;
  const grid = new Map<number, number[]>();
  const gkey = (x: number, z: number) => (Math.floor(x / cell) + 32768) * 65536 + (Math.floor(z / cell) + 32768);
  const addToGrid = (i: number) => {
    const k = gkey(nodes.x[i], nodes.z[i]);
    let l = grid.get(k);
    if (!l) grid.set(k, (l = []));
    l.push(i);
  };
  for (let i = 0; i < n0; i++) addToGrid(i);
  const near = (x: number, z: number, r: number, fn: (i: number, d: number) => void) => {
    for (let cx = Math.floor((x - r) / cell); cx <= Math.floor((x + r) / cell); cx++) {
      for (let cz = Math.floor((z - r) / cell); cz <= Math.floor((z + r) / cell); cz++) {
        const l = grid.get((cx + 32768) * 65536 + (cz + 32768));
        if (l) for (const i of l) { const d = Math.hypot(nodes.x[i] - x, nodes.z[i] - z); if (d <= r) fn(i, d); }
      }
    }
  };
  const clearLink = (a: number, b: number, skipBuilding = -1) =>
    !roads.segmentCrosses(nodes.x[a], nodes.z[a], nodes.x[b], nodes.z[b], 0.2) &&
    !walls.crosses(nodes.x[a], nodes.z[a], nodes.x[b], nodes.z[b], skipBuilding);

  // 1. Loose ends (degree 0 or 1): join to the nearest other node within the gap.
  const gap = opts.joinGap ?? 6;
  for (let i = 0; i < n0; i++) {
    if (adj[i].size > 1) continue;
    const cands: [number, number][] = [];
    near(nodes.x[i], nodes.z[i], gap, (j, d) => { if (j !== i && !adj[i].has(j)) cands.push([d, j]); });
    cands.sort((p, q) => p[0] - q[0]);
    for (const [, j] of cands.slice(0, 4)) if (clearLink(i, j)) { addEdge(i, j, EK.link); break; }
  }

  // 2. Islands: join each smaller component to another within 15 m, closest pair first, until none can join.
  const comps = (): Int32Array => {
    const comp = new Int32Array(nodes.x.length).fill(-1);
    let c = 0;
    for (let s = 0; s < comp.length; s++) {
      if (comp[s] >= 0) continue;
      const stack = [s];
      comp[s] = c;
      while (stack.length) {
        const u = stack.pop()!;
        for (const v of adj[u]) if (comp[v] < 0) { comp[v] = c; stack.push(v); }
      }
      c++;
    }
    return comp;
  };
  for (let round = 0; round < 6; round++) {
    const comp = comps();
    const members = new Map<number, number[]>();
    comp.forEach((c, i) => { let l = members.get(c); if (!l) members.set(c, (l = [])); l.push(i); });
    let largest = 0;
    for (const [c, l] of members) if (l.length > (members.get(largest)?.length ?? 0)) largest = c;
    let joined = 0;
    for (const [c, l] of members) {
      if (c === largest || l.length > 4000) continue;
      let best: [number, number, number] | null = null;
      for (const i of l) {
        near(nodes.x[i], nodes.z[i], 15, (j, d) => {
          if (comp[j] !== c && (!best || d < best[0])) best = [d, i, j];
        });
      }
      const b = best as [number, number, number] | null;
      if (b && clearLink(b[1], b[2])) { addEdge(b[1], b[2], EK.link); joined++; }
    }
    if (!joined) break;
  }

  // 3. Doors: a node just outside each entrance, linked to the nearest walkway reachable in a straight line.
  const academic = new Set<number>();
  for (const p of world.places) if (p.berkeleyTime && p.buildings) for (const b of p.buildings) academic.add(b);
  const reach = opts.doorReach ?? 65;
  const doors: Door[] = [];
  t.entrances.forEach((en, k) => {
    const fx = -Math.sin(en.yaw), fz = -Math.cos(en.yaw);
    const x = en.x + fx * 0.6, z = en.z + fz * 0.6;
    const door: Door = {
      entrance: k, building: en.building, x, z, ix: en.x - fx * 0.8, iz: en.z - fz * 0.8, yaw: en.yaw, node: -1,
      academic: academic.has(en.building), main: en.main,
    };
    doors.push(door);
    if (roads.inside(x, z)) return;
    const cands: [number, number][] = [];
    for (const r of [12, 24, reach]) {
      if (r > reach || cands.length) break;
      near(x, z, r, (j, d) => cands.push([d, j]));
    }
    cands.sort((p, q) => p[0] - q[0]);
    const id = nodes.x.length;
    nodes.x.push(x); nodes.y.push(world.heightAt(x, z)); nodes.z.push(z);
    adj.push(new Set());
    let linked = false;
    for (const [, j] of cands.slice(0, 10)) {
      if (clearLink(id, j, en.building)) { addEdge(id, j, EK.link); linked = true; break; }
    }
    if (linked) { door.node = id; addToGrid(id); }
    else { nodes.x.pop(); nodes.y.pop(); nodes.z.pop(); adj.pop(); }
  });

  const g = new WalkGraph(nodes, edges, roads);
  g.doors = doors;

  // 4. Sideways room per edge (plazas spread wide, sidewalks stay narrow) and where cycling is allowed.
  const zones = plazaZones(world.places);
  for (let e = 0; e < g.edgeCount; e++) {
    const a = g.ea[e], b = g.eb[e], kind = g.ekind[e];
    const mx = (g.x[a] + g.x[b]) / 2, mz = (g.z[a] + g.z[b]) / 2;
    const plaza = inZones(zones, mx, mz);
    if (kind === EK.crossing) {
      const c = g.ecross[e] >= 0 ? t.crossings[g.ecross[e]] : null;
      g.elat[e] = Math.max(0.5, Math.min(1.6, (c?.width ?? 3) / 2 - 0.4));
    } else {
      // Links (doors, joins) get room to pass where there is room; door links run into a wall, so only roads count.
      const room = Math.min(roads.clearance(mx, mz, 8), kind === EK.link ? 8 : walls.clearance(mx, mz, 8)) - 0.7;
      const want = plaza && (kind === EK.footway || kind === EK.path) ? 4 : kind === EK.link ? 1.0 : g.elat[e];
      g.elat[e] = Math.max(0.3, Math.min(want, room));
    }
    g.ebike[e] = (kind === EK.cycleway || kind === EK.path || kind === EK.crossing || (kind === EK.footway && !plaza)) ? 1 : 0;
  }
  return g;
}

// ---------------------------------------------------------------------------------------------------------
// Shortest paths

/** Walking cost per metre by edge kind (steps and crossings cost a little more, so people avoid needless ones). */
const WALK_COST = [1, 1, 1.05, 1.25, 1.1, 1, 1.3];
const BIKE_COST = [1.15, 0.95, 0.8, 99, 1.1, 99, 99];

class MinHeap {
  private f: number[] = [];
  private v: number[] = [];
  get size(): number { return this.v.length; }
  clear(): void { this.f.length = 0; this.v.length = 0; }
  push(f: number, v: number): void {
    const F = this.f, V = this.v;
    let i = V.length;
    F.push(f); V.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (F[p] <= f) break;
      F[i] = F[p]; V[i] = V[p];
      i = p;
    }
    F[i] = f; V[i] = v;
  }
  pop(): number {
    const F = this.f, V = this.v;
    const top = V[0];
    const lf = F.pop()!, lv = V.pop()!;
    const n = V.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= n) break;
        const r = l + 1;
        const c = r < n && F[r] < F[l] ? r : l;
        if (F[c] >= lf) break;
        F[i] = F[c]; V[i] = V[c];
        i = c;
      }
      F[i] = lf; V[i] = lv;
    }
    return top;
  }
}

interface SearchState { g: Float64Array; from: Int32Array; seen: Int32Array; mark: number; heap: MinHeap; expanded: number }
const states = new WeakMap<WalkGraph, SearchState>();

/**
 * A* shortest path between nodes (node list, both ends included), or null when unreachable within
 * `maxExpand` node expansions. Cyclists (`bike`) use only edges where cycling is allowed.
 */
export function findPath(g: WalkGraph, from: number, to: number, bike = false, maxExpand = 60000): number[] | null {
  if (from < 0 || to < 0 || from >= g.n || to >= g.n) return null;
  if (from === to) return [from];
  if (g.comp[from] !== g.comp[to]) return null;
  let st = states.get(g);
  if (!st) {
    st = { g: new Float64Array(g.n), from: new Int32Array(g.n), seen: new Int32Array(g.n), mark: 0, heap: new MinHeap(), expanded: 0 };
    states.set(g, st);
  }
  const s = st;
  const mark = ++s.mark;
  s.heap.clear();
  const tx = g.x[to], tz = g.z[to];
  const minCost = bike ? 0.8 : 1;
  s.g[from] = 0; s.from[from] = -1; s.seen[from] = mark;
  s.heap.push(Math.hypot(g.x[from] - tx, g.z[from] - tz) * minCost, from);
  const cost = bike ? BIKE_COST : WALK_COST;
  let expanded = 0;
  while (s.heap.size) {
    const u = s.heap.pop();
    if (u === to) break;
    if (++expanded > maxExpand) { s.expanded = expanded; return null; }
    const gu = s.g[u];
    for (let k = g.adjStart[u]; k < g.adjStart[u + 1]; k++) {
      const e = g.adjEdge[k];
      if (bike && !g.ebike[e]) continue;
      const kind = g.ekind[e];
      const v = g.other(e, u);
      const ng = gu + g.elen[e] * cost[kind] + (kind === EK.crossing ? 3 : 0);
      if (s.seen[v] === mark && ng >= s.g[v]) continue;
      s.seen[v] = mark; s.g[v] = ng; s.from[v] = u;
      s.heap.push(ng + Math.hypot(g.x[v] - tx, g.z[v] - tz) * minCost, v);
    }
  }
  s.expanded = expanded;
  if (s.seen[to] !== mark) return null;
  const path: number[] = [];
  for (let v = to; v !== -1; v = s.from[v]) path.push(v);
  path.reverse();
  return path;
}

/** Last search's node expansions (for budgeting searches per frame). */
export function lastExpanded(g: WalkGraph): number { return states.get(g)?.expanded ?? 0; }

export function pathLength(g: WalkGraph, path: readonly number[]): number {
  let L = 0;
  for (let i = 0; i + 1 < path.length; i++) L += Math.hypot(g.x[path[i + 1]] - g.x[path[i]], g.z[path[i + 1]] - g.z[path[i]]);
  return L;
}

/** Least-recently-used cache of shortest paths (unreachable pairs are cached too). */
export class PathCache {
  private map = new Map<number, number[] | null>();
  hits = 0;
  misses = 0;
  constructor(private g: WalkGraph, private max = 3000) {}
  has(from: number, to: number, bike: boolean): boolean { return this.map.has(this.key(from, to, bike)); }
  private key(from: number, to: number, bike: boolean): number { return (from * this.g.n + to) * 2 + (bike ? 1 : 0); }
  get(from: number, to: number, bike: boolean): number[] | null {
    const k = this.key(from, to, bike);
    const hit = this.map.get(k);
    if (hit !== undefined) {
      this.hits++;
      this.map.delete(k);
      this.map.set(k, hit);
      return hit;
    }
    this.misses++;
    const p = findPath(this.g, from, to, bike);
    this.map.set(k, p);
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value as number);
    return p;
  }
}
