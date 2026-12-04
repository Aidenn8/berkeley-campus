/**
 * What lies beside the carriageways, from the pipeline's streets.json and the lidar survey: planted medians and roundabout
 * islands with their posts and chains, and the one-way aisles with angled parking along Shattuck Avenue.
 */
import type { Details, Traffic, XZ } from '../data/types';
import { pointInPoly, sampleLine } from './streetsPlan';

type Median = NonNullable<Details['medians']>[number];
type Aisle = NonNullable<Details['aisles']>[number];

/** The planted or paved median at a point (`plain`: the concrete ones too, which have no kind). */
export function medianLookup(medians: Details['medians'], plain = false): (x: number, z: number) => Median | null {
  const list = (medians ?? []).filter((m) => plain || m.kind).map((m) => {
    const xs = m.ring.map((p) => p[0]), zs = m.ring.map((p) => p[1]);
    return { m, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  });
  return (x, z) => list.find((l) => x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1 && pointInPoly(x, z, l.m.ring))?.m ?? null;
}

/** Round wooden posts and the chain between them (a slack link from post to post). */
export interface ChainPost { x: number; y: number; z: number }
export interface ChainLink { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }

/** Posts this far apart and this far inside the kerb; gaps where people cross the median. */
const CHAIN_STEP = 2.6, CHAIN_IN = 0.5;
export const CHAIN_POST_H = 0.85;

/**
 * Posts and chains round the medians that have them (HALS CA-2, photographs 8, 13, 15 and 16: Piedmont Avenue and its circle).
 * `open`: places where a path or crosswalk goes over the median.
 */
export function planChains(medians: Details['medians'], H: (x: number, z: number) => number, open: (x: number, z: number) => boolean): { posts: ChainPost[]; links: ChainLink[] } {
  const posts: ChainPost[] = [], links: ChainLink[] = [];
  for (const m of medians ?? []) {
    if (!m.chain || m.ring.length < 3) continue;
    let area = 0;
    m.ring.forEach(([x, z], i) => { const [u, v] = m.ring[(i + 1) % m.ring.length]; area += x * v - u * z; });
    const turn = area > 0 ? 1 : -1; // inside is on this side of the outline's direction
    const ring = [...m.ring, m.ring[0]];
    const cum = [0];
    for (let i = 1; i < ring.length; i++) cum.push(cum[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]));
    const L = cum[cum.length - 1], n = Math.max(3, Math.round(L / CHAIN_STEP));
    let prev: ChainPost | null = null, first: ChainPost | null = null;
    for (let k = 0; k <= n; k++) {
      if (k === n) { if (prev && first && prev !== first) link(prev, first); break; }
      const q = sampleLine(ring, cum, ((k + 0.5) * L) / n);
      const x = q.x - q.dz * turn * CHAIN_IN, z = q.z + q.dx * turn * CHAIN_IN;
      if (!pointInPoly(x, z, m.ring) || open(x, z)) { prev = null; continue; }
      const p = { x, y: H(x, z), z };
      posts.push(p);
      if (prev) link(prev, p);
      prev = p;
      if (k === 0) first = p;
    }
  }
  function link(a: ChainPost, b: ChainPost): void {
    if (Math.hypot(a.x - b.x, a.z - b.z) < CHAIN_STEP * 1.6) links.push({ x0: a.x, y0: a.y + CHAIN_POST_H - 0.1, z0: a.z, x1: b.x, y1: b.y + CHAIN_POST_H - 0.1, z1: b.z });
  }
  return { posts, links };
}

/** The kerb round an island, closed, with the island on the right of travel; it starts in the middle of the longest side. */
export function isleKerb(ring: XZ[]): XZ[] {
  let area = 0, k = 0, best = 0;
  ring.forEach(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length], l = Math.hypot(u - x, v - z);
    area += x * v - u * z;
    if (l > best) { best = l; k = i; }
  });
  const n = ring.length, a = ring[k], b = ring[(k + 1) % n], mid: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const pts = [mid, ...ring.map((_, i) => ring[(k + 1 + i) % n]), mid];
  return area > 0 ? pts : pts.reverse();
}

/** Length of the painted lines between angled bays (m). */
const BAY_LINE = 5.2;

/** White lines between the bays of an aisle, along the cars. */
export function bayLines(a: Aisle): XZ[][] {
  if (a.bays.length < 2) return [];
  const [p, q] = a.bays;
  const ex = (q[0] - p[0]) / 2, ez = (q[1] - p[1]) / 2; // half a bay along the kerb
  const at = (x: number, z: number, yaw: number): XZ[] => {
    const fx = -Math.sin(yaw) * BAY_LINE / 2, fz = -Math.cos(yaw) * BAY_LINE / 2;
    return [[x - fx, z - fz], [x + fx, z + fz]];
  };
  const last = a.bays[a.bays.length - 1];
  return [...a.bays.map(([x, z, yaw]) => at(x - ex, z - ez, yaw)), at(last[0] + ex, last[1] + ez, last[2])];
}

/** The kerb behind the bays, with the sidewalk on the right of travel. */
export function aisleKerb(a: Aisle): XZ[] {
  return a.side === 1 ? a.kerb : [...a.kerb].reverse();
}

/** The kerb of the strip between aisle and street: along the aisle and round both ends, with the strip on the right of travel. */
export function islandKerb(a: Aisle, half: number): XZ[] {
  const n = a.line.length;
  const at = (k: number, off: number): XZ => {
    const p = a.line[Math.max(0, k - 1)], q = a.line[Math.min(n - 1, k + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [a.line[k][0] + ((q[1] - p[1]) / l) * a.side * off, a.line[k][1] - ((q[0] - p[0]) / l) * a.side * off];
  };
  const pts = [at(0, a.gap - 0.2), ...a.line.map((_, k) => at(k, half)), at(n - 1, a.gap - 0.2)];
  return a.side === 1 ? pts.reverse() : pts;
}

/** A main street going on past the edge of the map: a straight strip from a to b with its carriageways (offset right of a → b, width). */
export interface OuterStreet { name: string; a: XZ; b: XZ; dx: number; dz: number; lanes: { off: number; width: number }[]; left: number; right: number }

/**
 * The main streets that leave the map (University, Shattuck, Telegraph, College, ... run on for kilometres), continued in the
 * direction of their last 250 m. Nothing is built on them, and their asphalt goes on as far as it is drawn.
 */
export function outerStreets(t: Traffic, length = 1300): OuterStreet[] {
  const at: number[][] = t.nodes.map(() => []);
  t.edges.forEach((e, i) => { if (e.kind !== 'service') { at[e.a].push(i); at[e.b].push(i); } });
  const xs = t.nodes.map((n) => n.x), zs = t.nodes.map((n) => n.z);
  const box = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const ends: { name: string; x: number; z: number; dx: number; dz: number; width: number }[] = [];
  t.nodes.forEach((n, i) => {
    if (at[i].length !== 1 || Math.min(n.x - box[0], box[1] - n.x, n.z - box[2], box[3] - n.z) > 12) return;
    const e0 = t.edges[at[i][0]];
    if (e0.kind !== 'major' || !e0.name) return;
    // Back along the street, to see which way it runs.
    let node = i, edge = at[i][0], far: [number, number] = [n.x, n.z];
    for (let hop = 0; hop < 12; hop++) {
      const e = t.edges[edge];
      node = e.a === node ? e.b : e.a;
      far = [t.nodes[node].x, t.nodes[node].z];
      if (Math.hypot(far[0] - n.x, far[1] - n.z) > 250) break;
      const ux = n.x - far[0], uz = n.z - far[1];
      const next = at[node].filter((k) => k !== edge && t.edges[k].name === e0.name).map((k) => {
        const o = t.nodes[t.edges[k].a === node ? t.edges[k].b : t.edges[k].a];
        const vx = far[0] - o.x, vz = far[1] - o.z;
        return { k, c: (vx * ux + vz * uz) / ((Math.hypot(vx, vz) || 1) * (Math.hypot(ux, uz) || 1)) };
      }).sort((p, q) => q.c - p.c)[0];
      if (!next || next.c < 0.9) break;
      edge = next.k;
    }
    const L = Math.hypot(n.x - far[0], n.z - far[1]) || 1;
    ends.push({ name: e0.name, x: n.x, z: n.z, dx: (n.x - far[0]) / L, dz: (n.z - far[1]) / L, width: e0.width });
  });
  const out: OuterStreet[] = [];
  const done = new Set<number>();
  ends.forEach((e, i) => {
    if (done.has(i)) return;
    // Both carriageways of a divided street go on together.
    const twins = ends.map((q, k) => ({ q, k })).filter(({ q, k }) => !done.has(k) && q.name === e.name && Math.hypot(q.x - e.x, q.z - e.z) < 40);
    for (const { k } of twins) done.add(k);
    let dx = 0, dz = 0, x = 0, z = 0;
    for (const { q } of twins) { dx += q.dx; dz += q.dz; x += q.x / twins.length; z += q.z / twins.length; }
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    const lanes = twins.map(({ q }) => ({ off: (q.x - x) * -dz + (q.z - z) * dx, width: q.width })).sort((p, q) => p.off - q.off);
    const back = Math.max(...twins.map(({ q }) => Math.abs((q.x - x) * dx + (q.z - z) * dz))) + 1;
    out.push({
      name: e.name, a: [x - dx * back, z - dz * back], b: [x + dx * length, z + dz * length], dx, dz, lanes,
      left: lanes[0].off - lanes[0].width / 2, right: lanes[lanes.length - 1].off + lanes[lanes.length - 1].width / 2,
    });
  });
  return out;
}
