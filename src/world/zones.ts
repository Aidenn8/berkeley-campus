/**
 * Buildings of several masses (Building.zones): wings, towers, podiums and penthouses with their own walls and roofs.
 * Code that dresses walls or roofs asks for a zone's view of the building: the same building with that zone's outline,
 * eave, top and roof, so it needs no special cases. A building of one mass is its own only view.
 */
import { ROOF, type Building, type BuildingZone, type XZ } from '../data/types';
import { floorHeight } from './shellFilter';

const views = new WeakMap<Building, Building[]>();

/** One entry per zone; [b] itself for a building of one mass. */
export function zoneViews(b: Building): readonly Building[] {
  if (!b.zones || b.zones.length < 2) return [b];
  let v = views.get(b);
  if (!v) {
    const fh = floorHeight(b);
    v = b.zones.map((z) => ({
      ...b, zones: undefined, roof: z.roof, eave: z.eave, top: z.top, mat: z.mat ?? b.mat, wallColor: z.wallColor ?? b.wallColor,
      footprint: z.ring, holes: z.holes, floor: fh, levels: Math.max(1, Math.round((z.eave - b.base) / fh)),
    }));
    views.set(b, v);
  }
  return v;
}

export function zoneView(b: Building, zone: number): Building {
  const v = zoneViews(b);
  return v[zone] ?? v[0];
}

export function inRing(x: number, z: number, ring: readonly XZ[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export const inZone = (x: number, z: number, o: Pick<BuildingZone, 'ring' | 'holes'>) => inRing(x, z, o.ring) && !o.holes.some((h) => inRing(x, z, h));

/** Zones standing at a point of the plan (several where parts are stacked). */
export function zonesAt(b: Building, x: number, z: number): number[] {
  if (!b.zones) return inRing(x, z, b.footprint) && !b.holes.some((h) => inRing(x, z, h)) ? [0] : [];
  const out: number[] = [];
  b.zones.forEach((o, i) => { if (inZone(x, z, o)) out.push(i); });
  return out;
}

/** Is a point inside the building (not in a courtyard, not above a low wing's roof or under an overhang)? */
export function insideBuilding(b: Building, x: number, y: number, z: number, slack = 0): boolean {
  for (const i of zonesAt(b, x, z)) {
    const o = b.zones?.[i];
    if (y > (o?.lo ?? b.base) - 1 && y < (o ? o.top : b.top) + slack) return true;
  }
  return false;
}

/** The zone whose wall a point just outside a ground-level wall looks at: the one 0.4 m behind it along (-nx, -nz). */
export function zoneBehind(b: Building, x: number, z: number, nx: number, nz: number): number {
  if (!b.zones) return 0;
  for (const d of [0.3, 0.8, 1.6]) {
    const hit = zonesAt(b, x - nx * d, z - nz * d).find((i) => b.zones![i].lo === undefined);
    if (hit !== undefined) return hit;
  }
  return 0;
}

/**
 * A ring with holes as one ring: each hole is joined to the outer ring by a slit of no width, which point-in-polygon
 * tests and wall distances from outside do not notice.
 */
export function keyhole(ring: readonly XZ[], holes: readonly (readonly XZ[])[]): XZ[] {
  let out: XZ[] = [...ring];
  const todo = holes.filter((h) => h.length >= 3).map((h) => [...h]);
  // the hole with the corner furthest to the right first, so a slit never crosses a hole that is still to come
  todo.sort((a, b) => Math.max(...b.map((p) => p[0])) - Math.max(...a.map((p) => p[0])));
  for (const h of todo) {
    let bi = 0, bj = 0, best = Infinity;
    for (let i = 0; i < out.length; i++) for (let j = 0; j < h.length; j++) {
      const d = (out[i][0] - h[j][0]) ** 2 + (out[i][1] - h[j][1]) ** 2;
      if (d < best && !crosses(out[i], h[j], out, todo)) { best = d; bi = i; bj = j; }
    }
    // a hole runs the other way round than the ring it is cut from
    const same = area(h) * area(ring) > 0;
    const loop = [...h.slice(bj), ...h.slice(0, bj)];
    if (same) loop.reverse();
    if (same) { const f = loop.pop()!; loop.unshift(f); }
    out = [...out.slice(0, bi + 1), ...loop, loop[0], out[bi], ...out.slice(bi + 1)];
  }
  return out;
}

const area = (r: readonly XZ[]) => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
};
export const zoneArea = (o: Pick<BuildingZone, 'ring' | 'holes'>) => Math.abs(area(o.ring)) - o.holes.reduce((s, h) => s + Math.abs(area(h)), 0);

function crosses(a: XZ, b: XZ, ring: readonly XZ[], holes: readonly XZ[][]): boolean {
  const side = (p: XZ, q: XZ, r: XZ) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  for (const r of [ring, ...holes]) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const c = r[j], d = r[i];
      if (c === a || d === a || c === b || d === b) continue;
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
    }
  }
  return false;
}

export interface SolidZone { polygon: XZ[]; yMin: number; yMax: number; walkableTop: boolean }

/**
 * What to collide with: one upright prism per zone, up to its eave. Flat zones are walkable on top; pitched ones are
 * walked on through their roof meshes. Holes stay open unless a taller zone fills them.
 */
export function buildingSolids(b: Building): SolidZone[] {
  const prism = (ring: readonly XZ[], holes: readonly XZ[][], lo: number, eave: number, top: number, flat: boolean): SolidZone => ({
    polygon: holes.length ? keyhole(ring, holes) : ring as XZ[], yMin: lo, yMax: flat ? top : eave, walkableTop: flat,
  });
  if (!b.zones) return [prism(b.footprint, b.holes, b.base - 1, b.eave, b.top, b.roof === ROOF.flat)];
  return b.zones.map((z) => {
    const flat = z.roof === ROOF.flat;
    if (z.open) return prism(z.ring, z.holes, z.eave - 0.45, z.eave, z.eave, true);
    return prism(z.ring, z.holes, z.lo ?? b.base - 1, z.eave, z.eave, flat);
  });
}
