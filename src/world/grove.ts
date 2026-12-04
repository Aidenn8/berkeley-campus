/**
 * Eucalyptus Grove (west end of campus; Tasmanian blue gums planted in 1877, the tallest ~61 m). Newer bakes have
 * its gums one by one from the lidar, and nothing is added. Older ones saw the closed canopy as one or two trees: there
 * the grove polygon is filled with blue gums on a jittered grid (6–8 m apart, 45–62 m tall, tallest toward the
 * middle), kept off paths, the creek and the trees the data already has. The ground inside gets a leaf-litter mask
 * for the terrain shader.
 */
import type { World, XZ } from '../data/types';
import { SPECIES } from '../data/types';
import { hash1 } from './glsl';
import { pathIndex, type SuburbTree } from './suburbs';

export const GROVE_PLACE_ID = 'eucalyptus-grove';

export function pointInPolygon(x: number, z: number, ring: readonly XZ[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function distToPolygonEdge(x: number, z: number, ring: readonly XZ[]): number {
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

export interface GroveOptions {
  /** Grid spacing (m) before jitter. */
  spacing?: number;
  /** Jitter as a share of the spacing (each way). */
  jitter?: number;
  /** Minimum distance between trunks, and to trees already in the data (m). */
  minGap?: number;
  /** Keep trunks this far inside the polygon edge (m). */
  edge?: number;
  minH?: number;
  maxH?: number;
  seed?: number;
}

/**
 * Blue gums filling `polygon`: deterministic jittered grid, skipping points where `blocked(x, z)` (paths,
 * creek) and points closer than `minGap` to `existing` trunks or to each other. `groundAt` gives the base y.
 */
export function groveTrees(polygon: readonly XZ[], groundAt: (x: number, z: number) => number,
  blocked: (x: number, z: number) => boolean, existing: readonly { x: number; z: number }[], opts: GroveOptions = {}): SuburbTree[] {
  const spacing = opts.spacing ?? 7, jitter = opts.jitter ?? 0.32, minGap = opts.minGap ?? 4.6, edge = opts.edge ?? 1.2;
  const minH = opts.minH ?? 45, maxH = opts.maxH ?? 62, seed = opts.seed ?? 1877;
  if (polygon.length < 3) return [];
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of polygon) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  const out: SuburbTree[] = [];
  const near = (x: number, z: number, list: readonly { x: number; z: number }[]) => list.some((t) => Math.hypot(t.x - x, t.z - z) < minGap);
  // Depth inside the grove at which trees reach their full height (they're shorter at the edges).
  const deep = 18;
  const ix0 = Math.floor(minX / spacing), ix1 = Math.ceil(maxX / spacing);
  const iz0 = Math.floor(minZ / spacing), iz1 = Math.ceil(maxZ / spacing);
  for (let iz = iz0; iz <= iz1; iz++) {
    for (let ix = ix0; ix <= ix1; ix++) {
      const k = ix * 7349 + iz * 91 + seed * 13;
      // Alternate rows shift half a cell: a looser, less gridded stand.
      const x = (ix + 0.5 + (iz & 1 ? 0.5 : 0) + (hash1(k) - 0.5) * 2 * jitter) * spacing;
      const z = (iz + 0.5 + (hash1(k + 1) - 0.5) * 2 * jitter) * spacing;
      if (!pointInPolygon(x, z, polygon)) continue;
      const d = distToPolygonEdge(x, z, polygon);
      if (d < edge) continue;
      if (blocked(x, z)) continue;
      if (near(x, z, existing) || near(x, z, out)) continue;
      const depth = Math.min(1, d / deep);
      const h = minH + (maxH - minH) * Math.min(1, 0.55 * hash1(k + 2) + 0.55 * depth * (0.6 + 0.4 * hash1(k + 3)));
      out.push({ x, z, y: groundAt(x, z), h, r: 6 + 2.5 * hash1(k + 4), species: SPECIES.eucalyptus });
    }
  }
  return out;
}

/** Share of the polygon the data's own gums have to cover (crowns, overlaps counted twice) for the grove to be there. */
const HAS_GUMS = 0.5;

/**
 * Blue gums for the grove polygon of `world`: off paths (1.2 m clear) and the creek, clear of the data's trees. None when
 * the data has the grove's own.
 */
export function fillGrove(world: Pick<World, 'paths' | 'creeks' | 'trees' | 'heightAt'>, polygon: readonly XZ[], opts?: GroveOptions): SuburbTree[] {
  if (polygon.length < 3) return [];
  const lines = [
    ...world.paths.map((p) => ({ width: p.width + 2.4, points: p.points as [number, number][] })),
    ...world.creeks.map((c) => ({ width: c.width + 3, points: c.points as [number, number][] })),
  ];
  const blocked = pathIndex(lines, 30);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of polygon) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  const t = world.trees;
  const existing: { x: number; z: number }[] = [];
  let gums = 0, area = 0;
  for (let i = 0; i < t.count; i++) {
    const x = t.x[i], z = t.z[i];
    if (!(x > minX - 10 && x < maxX + 10 && z > minZ - 10 && z < maxZ + 10)) continue;
    existing.push({ x, z });
    if (t.species[i] === SPECIES.eucalyptus && pointInPolygon(x, z, polygon)) gums += Math.PI * t.radius[i] ** 2;
  }
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) area += (polygon[j][0] * polygon[i][1] - polygon[i][0] * polygon[j][1]) / 2;
  if (gums > HAS_GUMS * Math.abs(area)) return [];
  return groveTrees(polygon, (x, z) => world.heightAt(x, z), (x, z) => blocked(x, z, 0), existing, opts);
}

export interface GroundMask {
  data: Uint8Array;
  w: number;
  h: number;
  /** x0, z0, width, depth (world metres). */
  rect: [number, number, number, number];
}

/**
 * A soft mask of the polygon (1 inside, fading to 0 over `feather` metres across the edge), rows north to
 * south, sized `mPerPx` per pixel plus a margin. For the terrain shader's leaf-litter blend.
 */
export function polygonMask(polygon: readonly XZ[], mPerPx = 0.5, feather = 3): GroundMask {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of polygon) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  const pad = feather + 2;
  minX -= pad; minZ -= pad; maxX += pad; maxZ += pad;
  const w = Math.max(2, Math.ceil((maxX - minX) / mPerPx)), h = Math.max(2, Math.ceil((maxZ - minZ) / mPerPx));
  const data = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    const z = minZ + (j + 0.5) * mPerPx;
    for (let i = 0; i < w; i++) {
      const x = minX + (i + 0.5) * mPerPx;
      const d = distToPolygonEdge(x, z, polygon) * (pointInPolygon(x, z, polygon) ? 1 : -1);
      const t = Math.min(1, Math.max(0, (d + feather * 0.5) / feather));
      data[j * w + i] = Math.round(255 * t * t * (3 - 2 * t));
    }
  }
  return { data, w, h, rect: [minX, minZ, w * mPerPx, h * mPerPx] };
}
