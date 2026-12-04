/**
 * Plants at player height: clipped box hedges (OSM hedges, plus low hedges along some building fronts), rounded
 * shrubs, low mixed flower clumps and loose brush on the hills. Built near the camera only, in world-anchored
 * 32 m cells that are planned once (deterministically) when they first come within reach, a few per frame:
 *
 * - the understorey map (`World.trees.under`, newer bakes): shrub masses, ivy banks and hedges where the lidar saw
 *   leaves 0.3-3 m up, at the height it saw them. It then decides every place shrubs may stand: the guesses below
 *   only fill worlds without it, and beds it leaves empty get flowers and low ground cover;
 * - data: `World.details` hedges and planting beds (flowers / shrubs / scrub), when the packs have them;
 * - the ground map: "planting" areas (OSM shrubbery, planters, flowerbeds) filled with shrubs and flower
 *   patches, scrub / dry grass / woodland floors given brush, yards given garden shrubs, lawns that meet a road
 *   or car park given a screening shrub here and there;
 * - foundation planting: rows of shrubs (or a low hedge) along building walls that face a lawn or a yard, with
 *   gaps at doors; a few shrubs round trees standing in planted ground.
 *
 * Nothing goes on paths or paving, inside footprints, near hand-built landmarks (they model their own planting)
 * or where a collider already stands (benches, lamps, trunks, landmark steps and terraces). Hedges are solid but
 * low enough to jump; everything else is walk-through. Three instanced draws (hedges, shrubs, flowers) with one
 * shared shader: wind sway, leaf-cluster shading and relief up close, night lamp pools, and a shrink-away fade
 * at the edge of the radius so nothing pops.
 */
import * as THREE from 'three';
import { injectNearFade } from '../engine/nearFade';
import type { Building, Details, GroundTile, PathLine, Trees, Understorey, XZ } from '../data/types';
import type { Collider, Physics } from '../engine/types';
import { hash1, linearRGB, NOISE_GLSL, ROUGH_IBL_FRAGMENT } from './glsl';
import { ATLAS_ROWS, CARD_ALPHA_GLSL, cellRect, LEAF_CELL, LEAF_SHADOW_GLSL, leafTexture } from './treeShapes';
import { distToPolygonEdge, pointInPolygon } from './grove';
import { indexGeometry } from './indexGeometry';
import { frustumHalfAngle, makeCone, setCone, sphereInCone } from './cull';
import { surfaceAt, SURFACE, type SurfaceId, type SurfaceName } from './surface';
import type { SharedUniforms } from './uniforms';
import type { WorldTier } from './settings';

// ---------------------------------------------------------------------------------------------------------
// Ground-map classes

export type GroundClass =
  | 'lawn' | 'planting' | 'yard' | 'field' | 'woodland' | 'scrub' | 'dryGrass' | 'plaza' | 'footway' | 'road'
  | 'parking' | 'building' | 'water' | 'bare' | 'sport' | 'other';

/** The baked ground map's palette (pipeline/palette.json), sRGB. */
const PALETTE: [GroundClass, number][] = [
  ['other', 0xcbc5b6], ['yard', 0xa9b17f], ['lawn', 0x86b552], ['field', 0x74ad47], ['field', 0x7fb94f],
  ['sport', 0xb9573f], ['sport', 0x5f8f74], ['plaza', 0xddd3c1], ['plaza', 0xc8bca7], ['footway', 0xe6dccb],
  ['footway', 0xbfb29b], ['bare', 0xb99a6c], ['road', 0x5a5d63], ['road', 0xa9a396], ['parking', 0x7f8186],
  ['woodland', 0x5d6b3c], ['dryGrass', 0xcdb36a], ['scrub', 0x8e8f55], ['planting', 0x5f8a3f], ['water', 0x6d7c78],
  ['water', 0x55613f], ['water', 0x4f86a8], ['water', 0x5fb3d2], ['bare', 0xbba88a], ['bare', 0xd9c79c],
  ['building', 0xcfc6b4],
];
const PAL_RGB = PALETTE.map(([k, hex]) => [k, (hex >> 16) & 255, (hex >> 8) & 255, hex & 255] as const);

/** Nearest palette class of a ground-map texel (sRGB bytes); 'other' when nothing is close. */
export function classifyTexel(r: number, g: number, b: number): GroundClass {
  let best: GroundClass = 'other', bd = Infinity;
  for (const [k, pr, pg, pb] of PAL_RGB) {
    const d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
    if (d < bd) { bd = d; best = k; }
  }
  return bd < 40 * 40 ? best : 'other';
}

/** Surface classes of the newer bakes (src/world/surface.ts), in this file's terms. */
const FROM_SURFACE: Record<SurfaceName, GroundClass> = {
  none: 'other', asphalt: 'footway', road: 'road', concrete: 'footway', slab: 'plaza', brick: 'plaza', tile: 'plaza', stone: 'plaza',
  gravel: 'bare', lawn: 'lawn', dry: 'dryGrass', ivy: 'planting', mulch: 'planting', woodland: 'woodland', turf: 'field', court: 'sport',
  track: 'sport', pool: 'water', pond: 'water', creekBed: 'water', creekBank: 'woodland', clay: 'sport', steps: 'footway', aqua: 'sport',
  dirt: 'bare', planting: 'planting', sand: 'bare', bare: 'bare', yard: 'yard', scrub: 'scrub', field: 'field', courtEdge: 'sport',
};
const SURFACE_CLASS: GroundClass[] = [];
for (const [k, v] of Object.entries(FROM_SURFACE)) SURFACE_CLASS[SURFACE[k as SurfaceName]] = v;

/** Plant class of a surface class. */
export function classOfSurface(c: SurfaceId): GroundClass {
  return SURFACE_CLASS[c];
}

/** Ground where planting grows (lawns, beds, yards). */
const GREEN = new Set<GroundClass>(['lawn', 'planting', 'yard']);

// ---------------------------------------------------------------------------------------------------------
// Palettes (sRGB). Late November in Berkeley: evergreen shrubs with some bronze and red-tipped ones, beds of
// cyclamen, pansies, violas and the last salvias; golden dry grass and dark coyote brush on the hills.

export const SHRUB_COLORS = [0x4a6a2e, 0x55753a, 0x3c5a2a, 0x627c3a, 0x5d7446, 0x5a6630, 0x456c3a];
/** Bronze-green shrubs (nandina, photinia going over in late autumn), a few. */
export const SHRUB_RED = [0x5e5a2a, 0x6a5a30];
export const HEDGE_COLORS = [0x3e5e2a, 0x46662f, 0x3a5527];
export const SCRUB_COLORS = [0x4d5a2c, 0x5c6234, 0x667050, 0x6a6238, 0x3f4a26];
/** Ivy, ferns, toyon and bay saplings on the creek banks and under the woods. */
export const WOOD_COLORS = [0x33502a, 0x3c5a2a, 0x46662f, 0x3f5e38];
/** Poison oak turns rust-red in autumn. */
export const SCRUB_RED = 0x8a4c2c;
/** Agapanthus, dietes and low evergreens out of flower: what fills campus beds in winter (Commons photos of Campanile Way and the Glade). */
export const CLUMP_COLORS = [0x5a7436, 0x4c6a30, 0x687c3e, 0x55703a, 0x72803f, 0x466232];
/** Blooms: only in mapped flower beds and in front of small houses. */
export const FLOWER_COLORS = [0xc2306e, 0xa8232e, 0xeeeae0, 0xe58fb0, 0x6a3d9a, 0xe8c547, 0xa990d0, 0x4f5fb5, 0xe07a2e];

// ---------------------------------------------------------------------------------------------------------
// Planner (pure: no WebGL), so placement rules can be unit-tested.

/** Cell size (m) of the world-anchored planting grid. */
export const PLANT_CELL = 32;

/** Item record: x, y, z, yaw, sx, sy, sz, r, g, b (linear), k (density hash 0..1). */
export const ITEM = 11;

export interface PlantCell {
  hedge: Float32Array;
  shrub: Float32Array;
  flower: Float32Array;
  colliders: Collider[];
}

export interface PlantEnv {
  /** Ground class at (x, z); null while the ground map there is not loaded yet. */
  classify(x: number, z: number): GroundClass | null;
  heightAt(x: number, z: number): number;
  /** Something solid stands within r of (x, z) (benches, lamps, trunks, landmark steps…). */
  blocked?(x: number, z: number, r: number): boolean;
}

export interface PlantSource {
  buildings: readonly Building[];
  paths: readonly PathLine[];
  trees: Trees;
  details?: Details;
  /** Building doors (World.traffic.entrances), kept clear of foundation planting. */
  entrances?: readonly { x: number; z: number }[];
  /** Spots kept clear without colliders of their own (bike racks and the bikes in them, bins), radius r. */
  keepClear?: readonly { x: number; z: number; r: number }[];
}

/** Margin (m) round landmark footprints where nothing is generated: the landmark models its own surroundings. */
export const LANDMARK_MARGIN = 9;

/**
 * Upper Sproul's local frame (the Sproul Hall landmark's, src/landmarks/sproul-hall/frame.ts): u runs east across
 * the hall, v south along its front. Copied here so the world view doesn't load landmark modules.
 */
export const SPROUL = { x: -97.3, z: 277.2, th: (9.75 * Math.PI) / 180 };
export const sproulX = (u: number, v: number) => SPROUL.x + u * Math.cos(SPROUL.th) + v * Math.sin(SPROUL.th);
export const sproulZ = (u: number, v: number) => SPROUL.z - u * Math.sin(SPROUL.th) + v * Math.cos(SPROUL.th);
const sproulRect = (u0: number, u1: number, v0: number, v1: number): XZ[] =>
  [[sproulX(u0, v0), sproulZ(u0, v0)], [sproulX(u1, v0), sproulZ(u1, v0)], [sproulX(u1, v1), sproulZ(u1, v1)], [sproulX(u0, v1), sproulZ(u0, v1)]];

/** Rectangle in a hall's own frame: origin (world metres), bearing in degrees as src/landmarks/halls/kit.ts turns it. */
const hallRect = (x: number, z: number, deg: number, u0: number, u1: number, v0: number, v1: number): XZ[] => {
  const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
  return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]): XZ => [x + u * c - v * s, z + u * s + v * c]);
};

/**
 * Ground a landmark paves or plants itself, away from its footprint (no generated planting here): Upper Sproul
 * and the brick plaza round Ludwig's Fountain, from Sather Gate's south side to the Savio Steps.
 */
export const LANDMARK_GROUND: XZ[][] = [
  sproulRect(-56.5, -19.3, -78, 13),
  // the openings of Sather Gate and the ground round its piers
  sproulRect(-47.5, -21.5, -86, -77.9),
  // the plaza's south half and the brick corner at Bancroft Way, the cafe terrace, Lower Sproul with the stairs up from
  // it, and the strip between the Student Union, Eshleman Hall and Bancroft Way
  sproulRect(-45, -20.3, 13, 70), sproulRect(-47, 1, 66, 84.5), sproulRect(-68, -44, -58, -15),
  sproulRect(-138, -56.5, -16, 58), sproulRect(-105, -44, 58, 80),
  // the corner's beds, the sidewalk of Bancroft Way, the walk to the west and its stairs and ramps
  sproulRect(-24, -4, 65, 77), sproulRect(-178, 30, 75, 87.2), sproulRect(-223, -151, -30.2, -20), sproulRect(-158, -134, -21, 3),
  // Dwinelle Hall's north forecourt and steps, Moffitt Library's forecourt with the cafe's sign, the brick plaza and
  // platform at the west doors of Physics North (each in its module's frame)
  hallRect(-260, 125, -17.4, -10.6, 6.8, -45, -27.7),
  hallRect(-266.3, -52.3, -16.43, -9.2, 14.5, 21.7, 31.4), hallRect(-266.3, -52.3, -16.43, -5.8, 14.9, 15.9, 21.7),
  hallRect(33.3, -69.7, -16.91, -25.5, -11.5, -11, 20),
  // the Gateway: the way through under the building, the disc before the court doors, the planted bank on Hearst
  [[-547.4, -255.9], [-529.5, -261.9], [-528.1, -238.5], [-527.6, -217.2], [-524.3, -187.7], [-540.5, -185.8], [-543, -200.8], [-544.1, -220.4], [-553.6, -245.1]],
  [[-465.7, -219], [-469.1, -211.4], [-477.4, -208.2], [-485.6, -211.3], [-489.1, -218.9], [-485.7, -226.4], [-477.4, -229.6], [-469.2, -226.5]],
  [[-588.6, -241.1], [-553.4, -252.9], [-550.5, -245], [-576.9, -238.3]],
  // Haas School: the foot of the entrance stairs, paving round one big tree
  [[300.5, 62], [306, 60.5], [312.5, 66], [312, 72], [306, 74], [300.5, 71]],
  // Undergraduate Academic Building: the plaza under its raised floors and the open ground floor
  [[-377.4, 128.8], [-357.0, 122.7], [-353.2, 135.4], [-310.3, 122.6], [-308.2, 129.7], [-346.8, 141.2], [-350.0, 146.2], [-348.8, 154.6], [-355.8, 156.1], [-361.6, 153.4], [-368.1, 150.4]],
  // the bed of the sign at Oxford and Center Streets (oxford-entrance)
  [[-695, 139], [-695, 150], [-693.5, 154.5], [-688, 155], [-683, 153], [-678.5, 150.5], [-678.5, 145], [-688, 139.5]],
  // the front garden of the Berkeley City Club
  [[-440.9, 515.8], [-401.2, 507.1], [-399.7, 515.7], [-439.8, 522.4]],
  // the floor of the Greek Theatre's orchestra
  [[318.6, -179.3], [316.9, -173.1], [312.4, -168.5], [306.1, -166.8], [299.9, -168.5], [295.3, -173.1], [293.6, -179.3], [295.3, -185.6], [299.9, -190.1], [306.1, -191.8], [312.4, -190.1], [316.9, -185.6]],
];
const groundBoxes = LANDMARK_GROUND.map((g) => bboxOf(g));

interface Poly { ring: readonly XZ[]; minX: number; minZ: number; maxX: number; maxZ: number; landmark: boolean }

/** Grid of polygons by bounding box. */
function polyGrid(polys: Poly[], cell: number, pad: (p: Poly) => number) {
  const grid = new Map<number, Poly[]>();
  const key = (i: number, j: number) => i * 73856093 ^ j * 19349663;
  for (const p of polys) {
    const m = pad(p);
    for (let i = Math.floor((p.minX - m) / cell); i <= Math.floor((p.maxX + m) / cell); i++) {
      for (let j = Math.floor((p.minZ - m) / cell); j <= Math.floor((p.maxZ + m) / cell); j++) {
        const k = key(i, j);
        let l = grid.get(k);
        if (!l) { l = []; grid.set(k, l); }
        l.push(p);
      }
    }
  }
  return (x: number, z: number): readonly Poly[] => grid.get(key(Math.floor(x / cell), Math.floor(z / cell))) ?? [];
}

function bboxOf(ring: readonly XZ[]) {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const [x, z] of ring) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  return { minX, minZ, maxX, maxZ };
}

/** Footprint and landmark tests shared by the plant and prop planners. */
export function siteIndex(buildings: readonly Building[], margin = LANDMARK_MARGIN) {
  const polys: Poly[] = buildings.filter((b) => b.footprint.length >= 3).map((b) => ({ ring: b.footprint, ...bboxOf(b.footprint), landmark: !!b.landmark }));
  const at = polyGrid(polys, 24, (p) => (p.landmark ? margin : 0));
  return {
    /** Inside any footprint, or closer than `pad` to its walls. */
    inBuilding(x: number, z: number, pad = 0): boolean {
      for (const p of at(x, z)) {
        if (x < p.minX - pad || x > p.maxX + pad || z < p.minZ - pad || z > p.maxZ + pad) continue;
        if (pointInPolygon(x, z, p.ring)) return true;
        if (pad > 0 && distToPolygonEdge(x, z, p.ring) < pad) return true;
      }
      return false;
    },
    /** Within `margin` of a building a landmark replaces, or on ground a landmark paves itself. */
    nearLandmark(x: number, z: number): boolean {
      for (let i = 0; i < LANDMARK_GROUND.length; i++) {
        const b = groundBoxes[i];
        if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && pointInPolygon(x, z, LANDMARK_GROUND[i])) return true;
      }
      for (const p of at(x, z)) {
        if (!p.landmark) continue;
        if (x < p.minX - margin || x > p.maxX + margin || z < p.minZ - margin || z > p.maxZ + margin) continue;
        if (pointInPolygon(x, z, p.ring) || distToPolygonEdge(x, z, p.ring) < margin) return true;
      }
      return false;
    },
  };
}

/** Height (m) of the shrubs and other low growth the lidar saw at (x, z); 0 where it saw none or outside its box. */
export function underAt(u: Understorey, x: number, z: number): number {
  const i = Math.floor((x - u.x0) / u.cell + 0.5), j = Math.floor((z - u.z0) / u.cell + 0.5);
  return i < 0 || j < 0 || i >= u.nx || j >= u.nz ? 0 : u.height[j * u.nx + i] / 10;
}

/** Ground that stays clear whatever the lidar saw over it: one walks, drives, plays or floats there. */
const OPEN = new Set<GroundClass>(['plaza', 'footway', 'road', 'parking', 'building', 'water', 'sport', 'field']);
/**
 * One single cell of low growth with paving on two sides or more: on a street corner the lidar saw a news rack, a
 * cabinet or people there, not a bush that would stand in everyone's way.
 */
export function loneOnPaving(u: Understorey, i: number, j: number, cls: (x: number, z: number) => GroundClass): boolean {
  for (let a = -1; a <= 1; a++) {
    for (let b = -1; b <= 1; b++) {
      const p = i + a, q = j + b;
      if ((a || b) && p >= 0 && q >= 0 && p < u.nx && q < u.nz && u.height[q * u.nx + p]) return false;
    }
  }
  const x = u.x0 + i * u.cell, z = u.z0 + j * u.cell;
  let open = 0;
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (OPEN.has(cls(x + a * u.cell, z + b * u.cell))) open++;
  return open >= 2;
}

/** Shrub masses come this close to a landmark's walls (m): where real shrubs stand, its own ground is planted. */
const MASS_MARGIN = 1.2;

const cellKey = (i: number, j: number) => `${i},${j}`;

/**
 * Path / road centre lines in a grid (numeric keys, no allocation per query): near(x, z, r) is true when (x, z)
 * is within r of a line's edge (its half width plus r of the centre line).
 */
export function pathGrid(paths: readonly { width: number; points: readonly XZ[] }[], cell = 16) {
  const grid = new Map<number, number[]>();
  const segs: number[] = [];
  const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);
  for (const p of paths) {
    const hw = p.width / 2;
    for (let i = 0; i + 1 < p.points.length; i++) {
      const [ax, az] = p.points[i], [bx, bz] = p.points[i + 1];
      const id = segs.length;
      segs.push(ax, az, bx, bz, hw);
      for (let gi = Math.floor((Math.min(ax, bx) - hw) / cell); gi <= Math.floor((Math.max(ax, bx) + hw) / cell); gi++) {
        for (let gj = Math.floor((Math.min(az, bz) - hw) / cell); gj <= Math.floor((Math.max(az, bz) + hw) / cell); gj++) {
          const k = key(gi, gj);
          let l = grid.get(k);
          if (!l) { l = []; grid.set(k, l); }
          l.push(id);
        }
      }
    }
  }
  return (x: number, z: number, r: number): boolean => {
    for (let gi = Math.floor((x - r) / cell); gi <= Math.floor((x + r) / cell); gi++) {
      for (let gj = Math.floor((z - r) / cell); gj <= Math.floor((z + r) / cell); gj++) {
        const l = grid.get(key(gi, gj));
        if (!l) continue;
        for (const id of l) {
          const ax = segs[id], az = segs[id + 1], dx = segs[id + 2] - ax, dz = segs[id + 3] - az, hw = segs[id + 4];
          const l2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
          const ex = x - ax - dx * t, ez = z - az - dz * t, lim = r + hw;
          if (ex * ex + ez * ez < lim * lim) return true;
        }
      }
    }
    return false;
  };
}

/** A hedge polyline cut into straight pieces of at most `maxLen` (m): centre, direction, length. */
export function hedgePieces(points: readonly XZ[], maxLen = 2): { x: number; z: number; dx: number; dz: number; len: number; corner: boolean }[] {
  const out: { x: number; z: number; dx: number; dz: number; len: number; corner: boolean }[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, az] = points[i], [bx, bz] = points[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.05) continue;
    const dx = (bx - ax) / L, dz = (bz - az) / L;
    const n = Math.max(1, Math.ceil(L / maxLen));
    for (let k = 0; k < n; k++) {
      const t0 = (k / n) * L, t1 = ((k + 1) / n) * L;
      out.push({ x: ax + dx * (t0 + t1) / 2, z: az + dz * (t0 + t1) / 2, dx, dz, len: t1 - t0, corner: false });
    }
    // A corner block where the line turns, so the outside of the bend has no notch.
    if (i + 2 < points.length) {
      const [cx, cz] = points[i + 2];
      const L2 = Math.hypot(cx - bx, cz - bz);
      if (L2 > 0.05) {
        const ex = (cx - bx) / L2, ez = (cz - bz) / L2;
        if (dx * ex + dz * ez < 0.995) {
          const hx = dx + ex, hz = dz + ez, hl = Math.hypot(hx, hz) || 1;
          out.push({ x: bx, z: bz, dx: hx / hl, dz: hz / hl, len: 0, corner: true });
        }
      }
    }
  }
  return out;
}

/** Hedge width (m) for a clipped hedge of this height. */
export const hedgeWidth = (h: number) => Math.min(1.3, Math.max(0.6, 0.45 + 0.4 * h));

/**
 * The plant planner: `cell(i, j, env)` plans the 32 m cell (i, j) once its ground map is loaded (null until
 * then). Deterministic for a given world and env.
 */
export function createPlantPlanner(src: PlantSource) {
  const sites = siteIndex(src.buildings);
  const nearPath = pathGrid(src.paths);
  const under = src.trees.under;
  const closeSites = under ? siteIndex(src.buildings, MASS_MARGIN) : sites;
  const nearHedge = pathGrid((under && src.details?.hedges ? src.details.hedges : []).map((h) => ({ width: 1, points: h.points })));
  const C = PLANT_CELL;

  // Data hedges, cut into pieces and bucketed by piece centre.
  const hedgeCells = new Map<string, { x: number; z: number; dx: number; dz: number; len: number; corner: boolean; h: number; tint: number }[]>();
  (src.details?.hedges ?? []).forEach((hd, hi) => {
    const h = hd.height > 0.2 ? Math.min(2.4, hd.height) : 1.1;
    const tint = HEDGE_COLORS[Math.floor(hash1(hi * 977 + 5) * HEDGE_COLORS.length)];
    for (const p of hedgePieces(hd.points)) {
      const k = cellKey(Math.floor(p.x / C), Math.floor(p.z / C));
      let l = hedgeCells.get(k);
      if (!l) { l = []; hedgeCells.set(k, l); }
      l.push({ ...p, h, tint });
    }
  });

  // Data beds by the cells their boxes touch.
  const beds = (src.details?.beds ?? []).filter((b) => b.ring.length >= 3).map((b, i) => ({ ...b, ...bboxOf(b.ring), i }));
  const bedCells = new Map<string, typeof beds>();
  for (const b of beds) {
    for (let i = Math.floor(b.minX / C); i <= Math.floor(b.maxX / C); i++) {
      for (let j = Math.floor(b.minZ / C); j <= Math.floor(b.maxZ / C); j++) {
        const k = cellKey(i, j);
        let l = bedCells.get(k);
        if (!l) { l = []; bedCells.set(k, l); }
        l.push(b);
      }
    }
  }
  const inBed = (x: number, z: number, list: typeof beds) => list.some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && pointInPolygon(x, z, b.ring));

  // Building walls (non-landmark, any size) by the cells they pass through.
  interface Wall { ax: number; az: number; bx: number; bz: number; nx: number; nz: number; len: number; id: number; small: boolean }
  const wallCells = new Map<string, Wall[]>();
  src.buildings.forEach((b, bi) => {
    if (b.landmark || b.footprint.length < 3) return;
    const f = b.footprint;
    const { minX, minZ, maxX, maxZ } = bboxOf(f);
    const small = (maxX - minX) * (maxZ - minZ) < 400;
    for (let e = 0; e < f.length; e++) {
      const [ax, az] = f[e], [bx, bz] = f[(e + 1) % f.length];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 2.5) continue;
      let nx = -(bz - az) / len, nz = (bx - ax) / len;
      // Make sure the normal points out of the footprint.
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if (pointInPolygon(mx + nx * 0.3, mz + nz * 0.3, f)) { nx = -nx; nz = -nz; }
      const w: Wall = { ax, az, bx, bz, nx, nz, len, id: bi * 1009 + e, small };
      for (let i = Math.floor((Math.min(ax, bx) - 2) / C); i <= Math.floor((Math.max(ax, bx) + 2) / C); i++) {
        for (let j = Math.floor((Math.min(az, bz) - 2) / C); j <= Math.floor((Math.max(az, bz) + 2) / C); j++) {
          const k = cellKey(i, j);
          let l = wallCells.get(k);
          if (!l) { l = []; wallCells.set(k, l); }
          l.push(w);
        }
      }
    }
  });

  // Trees and doors by cell.
  const treeCells = new Map<string, number[]>();
  for (let i = 0; i < src.trees.count; i++) {
    const k = cellKey(Math.floor(src.trees.x[i] / C), Math.floor(src.trees.z[i] / C));
    let l = treeCells.get(k);
    if (!l) { l = []; treeCells.set(k, l); }
    l.push(i);
  }
  const clearCells = new Map<string, { x: number; z: number; r: number }[]>();
  for (const k of src.keepClear ?? []) {
    for (let i = Math.floor((k.x - k.r) / C); i <= Math.floor((k.x + k.r) / C); i++) {
      for (let j = Math.floor((k.z - k.r) / C); j <= Math.floor((k.z + k.r) / C); j++) {
        const key = cellKey(i, j);
        let l = clearCells.get(key);
        if (!l) { l = []; clearCells.set(key, l); }
        l.push(k);
      }
    }
  }
  const doorCells = new Map<string, { x: number; z: number }[]>();
  for (const d of src.entrances ?? []) {
    for (let i = Math.floor((d.x - 3) / C); i <= Math.floor((d.x + 3) / C); i++) {
      for (let j = Math.floor((d.z - 3) / C); j <= Math.floor((d.z + 3) / C); j++) {
        const k = cellKey(i, j);
        let l = doorCells.get(k);
        if (!l) { l = []; doorCells.set(k, l); }
        l.push(d);
      }
    }
  }

  function cell(ci: number, cj: number, env: PlantEnv): PlantCell | null {
    const x0 = ci * C, z0 = cj * C;
    // Wait for the ground map here (corners and centre).
    for (const [px, pz] of [[x0 + 0.5, z0 + 0.5], [x0 + C - 0.5, z0 + 0.5], [x0 + 0.5, z0 + C - 0.5], [x0 + C - 0.5, z0 + C - 0.5], [x0 + C / 2, z0 + C / 2]]) {
      if (env.classify(px, pz) === null) return null;
    }
    const key = cellKey(ci, cj);
    const seed = (ci * 92837111) ^ (cj * 689287499);
    const hedge: number[] = [], shrub: number[] = [], flower: number[] = [];
    const colliders: Collider[] = [];
    const inCell = (x: number, z: number) => x >= x0 && x < x0 + C && z >= z0 && z < z0 + C;
    const cls = (x: number, z: number) => env.classify(x, z) ?? 'other';
    let n = 0;
    const rnd = () => hash1(seed + 7919 * ++n);
    const push = (arr: number[], x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number, hex: number, k: number, shade = 1) => {
      const [r, g, b] = linearRGB(hex);
      arr.push(x, y, z, yaw, sx, sy, sz, r * shade, g * shade, b * shade, k);
    };
    const keep = clearCells.get(key) ?? [];
    /** Free ground for a plant of radius r: not in a footprint, a landmark's surroundings, a path or a collider. */
    const free = (x: number, z: number, r: number, pathGap = 0.25, at = sites) =>
      !keep.some((k) => (k.x - x) ** 2 + (k.z - z) ** 2 < (k.r + r * 0.6) ** 2)
      && !nearPath(x, z, r * 0.7 + pathGap) && !at.inBuilding(x, z, r * 0.5) && !at.nearLandmark(x, z)
      && !(env.blocked?.(x, z, r * 0.55) ?? false);
    const doors = doorCells.get(key) ?? [];

    const addShrub = (x: number, z: number, r: number, hex: number, opts: { flat?: number; k?: number } = {}) => {
      const h = r * (1.0 + rnd() * 0.5) * (opts.flat ?? 1);
      const y = env.heightAt(x, z) - 0.06;
      push(shrub, x, y, z, rnd() * Math.PI * 2, r * (0.9 + rnd() * 0.2), h, r * (0.9 + rnd() * 0.2), hex, opts.k ?? rnd(), 0.9 + rnd() * 0.2);
    };
    const shrubColor = () => (rnd() < 0.04 ? SHRUB_RED[Math.floor(rnd() * SHRUB_RED.length)] : SHRUB_COLORS[Math.floor(rnd() * SHRUB_COLORS.length)]);
    const scrubColor = () => (rnd() < 0.07 ? SCRUB_RED : SCRUB_COLORS[Math.floor(rnd() * SCRUB_COLORS.length)]);
    const addFlower = (x: number, z: number, hex: number) => {
      const s = 0.75 + rnd() * 0.55;
      push(flower, x, env.heightAt(x, z) - 0.03, z, rnd() * Math.PI * 2, s, s * (0.8 + rnd() * 0.5), s, hex, rnd());
    };
    /** Flower colour for a spot: patches of one colour a few metres across, some mixed. */
    const flowerColor = (x: number, z: number) => {
      const p = hash1(Math.floor(x / 2.2) * 7349 ^ Math.floor(z / 2.2) * 9157 ^ seed);
      return FLOWER_COLORS[Math.floor((rnd() < 0.75 ? p : rnd()) * FLOWER_COLORS.length)];
    };

    // 1. Data hedges: clipped, solid, low enough to jump.
    for (const p of hedgeCells.get(key) ?? []) {
      if (sites.nearLandmark(p.x, p.z) || sites.inBuilding(p.x, p.z)) continue;
      const w = hedgeWidth(p.h);
      addHedgePiece(p.x, p.z, p.dx, p.dz, p.corner ? w : p.len, p.h + (p.corner ? 0.03 : 0), p.corner ? w + 0.02 : w, p.tint);
    }

    function addHedgePiece(x: number, z: number, dx: number, dz: number, len: number, h: number, w: number, hex: number) {
      // Sink the base by the slope under the piece so it never floats.
      const ya = env.heightAt(x - dx * len / 2, z - dz * len / 2), yb = env.heightAt(x + dx * len / 2, z + dz * len / 2);
      const yc = env.heightAt(x, z);
      const lo = Math.min(ya, yb, yc), hi = Math.max(ya, yb, yc);
      const y = lo - 0.08;
      const top = Math.max(yc + h, hi + h * 0.85);
      const yaw = Math.atan2(-dz, dx);
      push(hedge, x, y, z, yaw, len, top - y, w, hex, 0);
      colliders.push({ kind: 'box', center: [x, (y + top) / 2, z], half: [len / 2, (top - y) / 2, w / 2], yaw, climbable: true, walkableTop: true });
    }

    // 2. Data beds.
    const myBeds = bedCells.get(key) ?? [];
    for (const b of myBeds) {
      const step = b.kind === 'flowers' ? 0.5 : b.kind === 'shrubs' ? 1.15 : 2.0;
      const i0 = Math.ceil(Math.max(b.minX, x0) / step), i1 = Math.floor(Math.min(b.maxX, x0 + C - 1e-6) / step);
      const j0 = Math.ceil(Math.max(b.minZ, z0) / step), j1 = Math.floor(Math.min(b.maxZ, z0 + C - 1e-6) / step);
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const h0 = hash1((i * 48271) ^ (j * 16807) ^ (b.i * 131));
          const x = (i + (hash1((i * 7) ^ (j * 13) ^ b.i) - 0.5) * 0.7) * step, z = (j + (hash1((i * 11) ^ (j * 17) ^ b.i) - 0.5) * 0.7) * step;
          if (!inCell(x, z) || !pointInPolygon(x, z, b.ring)) continue;
          if (b.kind === 'flowers') {
            if (h0 > 0.88 || !free(x, z, 0.22, 0.1)) continue;
            if (h0 < 0.06) addShrub(x, z, 0.35 + rnd() * 0.2, shrubColor());
            else addFlower(x, z, flowerColor(x, z));
          } else if (under) {
            // The understorey map plants what is tall here; the rest of the bed is low ground cover.
            if (h0 > (b.kind === 'shrubs' ? 0.8 : 0.25) || underAt(under, x, z) > 0) continue;
            const r = 0.5 + rnd() * 0.3;
            if (free(x, z, r)) addShrub(x, z, r, shrubColor(), { flat: 0.45 });
          } else if (b.kind === 'shrubs') {
            if (h0 > 0.85) continue;
            const r = 0.45 + rnd() * 0.4;
            if (!free(x, z, r)) continue;
            addShrub(x, z, r, shrubColor());
          } else {
            if (h0 > 0.6) continue;
            const r = 0.6 + rnd() * 0.9;
            if (!free(x, z, r)) continue;
            addShrub(x, z, r, scrubColor(), { flat: 0.75 });
          }
        }
      }
    }

    // 3. The ground map: planting areas, brush on the hills, garden shrubs in yards, screening at lawn edges.
    for (let gi = 0; gi < C; gi++) {
      for (let gj = 0; gj < C; gj++) {
        const id = seed ^ (gi * 2654435761) ^ (gj * 40503);
        const x = x0 + gi + 0.15 + 0.7 * hash1(id + 1), z = z0 + gj + 0.15 + 0.7 * hash1(id + 2);
        const c = cls(x, z);
        const h0 = hash1(id + 3);
        if (c === 'planting') {
          if (inBed(x, z, myBeds) || (under && underAt(under, x, z) > 0)) continue;
          // Patches of one evergreen clump where a low-frequency hash says so, shrubs elsewhere.
          const patch = hash1(Math.floor(x / 5) * 15731 ^ Math.floor(z / 5) * 789221);
          if (patch < 0.3) {
            for (let s = 0; s < 4; s++) {
              const fx = x - 0.25 + (s & 1) * 0.5 + (hash1(id + 10 + s) - 0.5) * 0.2, fz = z - 0.25 + (s >> 1) * 0.5 + (hash1(id + 20 + s) - 0.5) * 0.2;
              if (hash1(id + 30 + s) > 0.85 || cls(fx, fz) !== 'planting' || !free(fx, fz, 0.22, 0.1)) continue;
              addFlower(fx, fz, CLUMP_COLORS[Math.floor(hash1(Math.floor(x / 5) * 7349 ^ Math.floor(z / 5) * 9157) * CLUMP_COLORS.length)]);
            }
          } else if (h0 < 0.55) {
            const r = 0.4 + hash1(id + 4) * 0.38;
            if ((!under || h0 < 0.3) && free(x, z, r)) addShrub(x, z, r, shrubColor(), under ? { flat: 0.5 } : {});
          }
        } else if (under) {
          continue; // the map below has the rest
        } else if (c === 'scrub' && (gi % 2) + (gj % 2) === 0) {
          if (h0 < 0.62) {
            const r = 0.7 + hash1(id + 4) * 1.1;
            if (free(x, z, r)) addShrub(x, z, r, scrubColor(), { flat: 0.7 + hash1(id + 5) * 0.3 });
          }
        } else if (c === 'dryGrass' && gi % 2 === 0 && gj % 2 === 0) {
          // Coyote brush grows in drifts on the grass hills, not dotted evenly: dense in some 14 m patches,
          // a stray bush elsewhere.
          const drift = hash1(Math.floor(x / 14) * 15731 ^ Math.floor(z / 14) * 789221 ^ 0x5eed);
          if (h0 < (drift > 0.62 ? 0.22 : 0.02)) {
            const r = 0.6 + hash1(id + 4) * 0.9;
            if (free(x, z, r)) addShrub(x, z, r, scrubColor(), { flat: 0.7 });
          }
        } else if (c === 'woodland' && gi % 3 === 0 && gj % 3 === 0) {
          if (h0 < 0.35) {
            const r = 0.5 + hash1(id + 4) * 0.7;
            if (free(x, z, r)) addShrub(x, z, r, SHRUB_COLORS[2], { flat: 0.85 });
          }
        } else if (c === 'yard' && gi % 3 === 1 && gj % 3 === 1) {
          if (h0 < 0.22) {
            const r = 0.5 + hash1(id + 4) * 0.6;
            if (free(x, z, r, 0.6)) addShrub(x, z, r, shrubColor());
          }
        } else if (c === 'lawn' && gi % 2 === 0 && gj % 2 === 1 && h0 < 0.35) {
          // A lawn that meets a road or car park gets a screening shrub here and there.
          let edge = false;
          for (const [ex, ez] of [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) {
            const o = cls(x + ex, z + ez);
            if (o === 'road' || o === 'parking') { edge = true; break; }
          }
          if (edge) {
            const r = 0.5 + hash1(id + 4) * 0.4;
            if (free(x, z, r, 0.4)) addShrub(x, z, r, shrubColor());
          }
        }
      }
    }

    // 4. Foundation planting along walls that face a lawn or a yard.
    for (const w of under ? [] : wallCells.get(key) ?? []) {
      const wh = hash1(w.id * 31 + 7);
      const style = hash1(w.id * 31 + 11);
      const tint = SHRUB_COLORS[Math.floor(hash1(w.id * 31 + 13) * SHRUB_COLORS.length)];
      const rBase = 0.42 + hash1(w.id * 31 + 17) * 0.3;
      const tx = (w.bx - w.ax) / w.len, tz = (w.bz - w.az) / w.len;
      const step = 1.05;
      // Low hedge instead of shrubs along some big walls (pieces of up to 2 m, one per 2 steps).
      const hedgeRun = !w.small && style < 0.22;
      const flowersInFront = w.small && style > 0.7;
      const hedgeH = 0.75 + hash1(w.id * 31 + 19) * 0.35;
      for (let t = 0.8; t <= w.len - 0.8; t += hedgeRun ? 2 : step) {
        const wx = w.ax + tx * t, wz = w.az + tz * t;
        if (!inCell(wx, wz)) continue;
        // The ground a couple of metres out decides: lawn or yard → planting; paving, paths, roads → none.
        const probe = cls(wx + w.nx * 2.2, wz + w.nz * 2.2);
        if (!GREEN.has(probe) || probe === 'planting') continue;
        if (wh > (probe === 'yard' ? 0.85 : 0.68)) continue;
        if (doors.some((d) => (d.x - wx) ** 2 + (d.z - wz) ** 2 < 2.6 * 2.6)) continue;
        if (hedgeRun) {
          const len = Math.min(2, w.len - 0.8 - t);
          if (len < 0.8) continue;
          const hw = hedgeWidth(hedgeH) * 0.85;
          const cx = wx + tx * len / 2 + w.nx * (0.45 + hw / 2), cz = wz + tz * len / 2 + w.nz * (0.45 + hw / 2);
          if (!free(cx, cz, hw / 2, 0.3)) continue;
          addHedgePiece(cx, cz, tx, tz, len, hedgeH, hw, HEDGE_COLORS[Math.floor(wh * 97) % HEDGE_COLORS.length]);
          continue;
        }
        if (rnd() < 0.12) continue;
        const r = rBase * (0.85 + rnd() * 0.3);
        const out = 0.4 + r;
        const sx = wx + w.nx * out + tx * (rnd() - 0.5) * 0.3, sz = wz + w.nz * out + tz * (rnd() - 0.5) * 0.3;
        if (!free(sx, sz, r, 0.3)) continue;
        addShrub(sx, sz, r, rnd() < 0.15 ? shrubColor() : tint);
        if (flowersInFront) {
          const fo = out + r + 0.35;
          const fx = wx + w.nx * fo, fz = wz + w.nz * fo;
          if (free(fx, fz, 0.22, 0.2) && GREEN.has(cls(fx, fz))) addFlower(fx, fz, flowerColor(fx, fz));
        }
      }
    }

    // 5. A few shrubs round trees standing in planted ground (beds, yards; seldom on open lawn).
    for (const ti of under ? [] : treeCells.get(key) ?? []) {
      const tx = src.trees.x[ti], tz = src.trees.z[ti];
      const c = cls(tx, tz);
      const p = c === 'planting' || c === 'yard' ? 0.45 : c === 'lawn' ? 0.06 : 0;
      if (hash1(ti * 613 + 3) >= p) continue;
      const m = 2 + Math.floor(hash1(ti * 613 + 5) * 3);
      const a0 = hash1(ti * 613 + 7) * Math.PI * 2;
      for (let s = 0; s < m; s++) {
        const a = a0 + (s / m) * Math.PI * 2 + (rnd() - 0.5) * 0.8;
        const d = 1.1 + rnd() * 0.9;
        const x = tx + Math.cos(a) * d, z = tz + Math.sin(a) * d;
        const r = 0.4 + rnd() * 0.35;
        if (!GREEN.has(cls(x, z)) || !free(x, z, r)) continue;
        addShrub(x, z, r, shrubColor());
      }
    }

    // 6. Shrub masses of the understorey map: one plant a cell, wide enough to close up with its neighbours, as tall as
    // what the lidar saw. Colours hold over a few metres, as a bed or a thicket of one plant does.
    if (under) {
      const u = under, i0 = Math.ceil((x0 - u.x0) / u.cell), j0 = Math.ceil((z0 - u.z0) / u.cell);
      for (let j = Math.max(0, j0); j < u.nz && u.z0 + j * u.cell < z0 + C; j++) {
        for (let i = Math.max(0, i0); i < u.nx && u.x0 + i * u.cell < x0 + C; i++) {
          const h = u.height[j * u.nx + i] / 10;
          if (!h) continue;
          const id = (i * 73856093) ^ (j * 19349663);
          const x = u.x0 + (i + (hash1(id + 1) - 0.5) * 0.45) * u.cell, z = u.z0 + (j + (hash1(id + 2) - 0.5) * 0.45) * u.cell;
          const c = cls(x, z);
          if (OPEN.has(c) || nearHedge(x, z, 0.5) || doors.some((d) => (d.x - x) ** 2 + (d.z - z) ** 2 < 2.6 * 2.6)) continue;
          if (loneOnPaving(u, i, j, cls)) continue;
          if (inBed(x, z, myBeds) && myBeds.some((b) => b.kind === 'flowers' && pointInPolygon(x, z, b.ring))) continue;
          // Full size where it fits; smaller beside a path or a wall.
          let r = u.cell * (0.58 + 0.16 * hash1(id + 3));
          if (!free(x, z, r, 0.15 + 0.35 * r, closeSites)) { r *= 0.55; if (!free(x, z, r, 0.15 + 0.35 * r, closeSites)) continue; }
          const wild = c === 'scrub' || c === 'dryGrass';
          const patch = hash1(Math.floor(x / 7) * 15731 ^ Math.floor(z / 7) * 789221), v = hash1(id + 4) < 0.7 ? patch : hash1(id + 5);
          const hex = wild ? (hash1(id + 6) < 0.04 ? SCRUB_RED : SCRUB_COLORS[Math.floor(v * SCRUB_COLORS.length)])
            : c === 'woodland' ? WOOD_COLORS[Math.floor(v * WOOD_COLORS.length)]
              : v > 0.97 ? SHRUB_RED[0] : SHRUB_COLORS[Math.floor(v / 0.97 * SHRUB_COLORS.length)];
          push(shrub, x, env.heightAt(x, z) - 0.06, z, hash1(id + 7) * Math.PI * 2, r, h * (0.85 + 0.3 * hash1(id + 8)), r, hex, hash1(id + 9), 0.88 + 0.22 * hash1(id + 10));
        }
      }
    }

    return { hedge: new Float32Array(hedge), shrub: new Float32Array(shrub), flower: new Float32Array(flower), colliders };
  }

  return { cell };
}

// ---------------------------------------------------------------------------------------------------------
// Geometry (unit models; instances scale them)

/**
 * Vertex attributes every plant model carries: position, normal, color, aPaint (instance tint share), aSway
 * (0 at the foot, 1 at the top) and aLeaf (1 foliage, 0 blooms).
 */
function finish(pos: number[], nor: number[], col: number[], paint: number[], sway: number[], leaf?: number[], card?: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint, 1));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
  g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(leaf ?? new Array<number>(sway.length).fill(1), 1));
  g.setAttribute('aCard', new THREE.Float32BufferAttribute(card ?? new Array<number>(sway.length * 4).fill(0), 4));
  g.computeBoundingSphere();
  return g;
}

/**
 * Clipped hedge piece: a profile with a soft rounded top (slightly wider at the foot), extruded 1 m along x,
 * 1 m tall, 1 m wide. Flat ends, so pieces abut without a notch. Light baked occlusion toward the foot.
 */
export function hedgeGeometry(): THREE.BufferGeometry {
  const prof: [number, number][] = [[-0.5, 0], [-0.48, 0.45], [-0.47, 0.72], [-0.44, 0.84], [-0.38, 0.92], [-0.27, 0.975], [-0.12, 1.0],
    [0.12, 1.0], [0.27, 0.975], [0.38, 0.92], [0.44, 0.84], [0.47, 0.72], [0.48, 0.45], [0.5, 0]];
  // Profile normals: average of the neighbouring segment normals.
  const pn = prof.map((_, i) => {
    let nx = 0, ny = 0;
    for (const [a, b] of [[i - 1, i], [i, i + 1]]) {
      if (a < 0 || b >= prof.length) continue;
      const dz = prof[b][0] - prof[a][0], dy = prof[b][1] - prof[a][1];
      const l = Math.hypot(dz, dy);
      nx += -dy / l; ny += dz / l;
    }
    const l = Math.hypot(nx, ny) || 1;
    // Profile runs from -z to +z over the top: (-dy, dz) points out.
    return [nx / l, ny / l];
  });
  const pos: number[] = [], nor: number[] = [], col: number[] = [], paint: number[] = [], sway: number[] = [];
  const ao = (y: number) => 0.62 + 0.38 * Math.min(1, y / 0.8);
  const v = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    pos.push(x, y, z); nor.push(nx, ny, nz);
    const a = ao(y);
    col.push(a, a, a); paint.push(1); sway.push(y * 0.3);
  };
  for (let i = 0; i + 1 < prof.length; i++) {
    const [za, ya] = prof[i], [zb, yb] = prof[i + 1];
    const [na, ma] = pn[i], [nb, mb] = pn[i + 1];
    // Two triangles per profile segment, x from -0.5 to 0.5; wound so the outside faces out.
    v(-0.5, ya, za, 0, ma, na); v(0.5, yb, zb, 0, mb, nb); v(0.5, ya, za, 0, ma, na);
    v(-0.5, ya, za, 0, ma, na); v(-0.5, yb, zb, 0, mb, nb); v(0.5, yb, zb, 0, mb, nb);
  }
  // End caps (fans from the profile's mid-height centre).
  for (const sx of [-0.5, 0.5]) {
    for (let i = 0; i + 1 < prof.length; i++) {
      const [za, ya] = prof[i], [zb, yb] = prof[i + 1];
      if (sx > 0) { v(sx, 0.5, 0, 1, 0, 0); v(sx, ya, za, 1, 0, 0); v(sx, yb, zb, 1, 0, 0); }
      else { v(sx, 0.5, 0, -1, 0, 0); v(sx, yb, zb, -1, 0, 0); v(sx, ya, za, -1, 0, 0); }
    }
  }
  const g = finish(pos, nor, col, paint, sway);
  fixWinding(g);
  return g;
}

/** Flips any triangle whose face normal points against its vertex normals (so FrontSide culling is right). */
function fixWinding(g: THREE.BufferGeometry): void {
  const P = g.getAttribute('position') as THREE.BufferAttribute, N = g.getAttribute('normal') as THREE.BufferAttribute;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const attrs = Object.values(g.attributes) as THREE.BufferAttribute[];
  for (let t = 0; t < P.count; t += 3) {
    a.fromBufferAttribute(P, t); b.fromBufferAttribute(P, t + 1); c.fromBufferAttribute(P, t + 2);
    const fn = b.sub(a).cross(c.sub(a));
    n.set(N.getX(t) + N.getX(t + 1) + N.getX(t + 2), N.getY(t) + N.getY(t + 1) + N.getY(t + 2), N.getZ(t) + N.getZ(t + 1) + N.getZ(t + 2));
    if (fn.dot(n) >= 0) continue;
    for (const at of attrs) {
      for (let k = 0; k < at.itemSize; k++) {
        const x = at.getComponent(t + 1, k);
        at.setComponent(t + 1, k, at.getComponent(t + 2, k));
        at.setComponent(t + 2, k, x);
      }
    }
  }
}

/** Seeded RNG for model building. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A lumpy foliage ball: icosahedron with smooth bumps, its foot flattened onto the ground. Normals blend the
 * face normal with the direction from the centre (soft, painterly shading); occlusion darkens the foot.
 */
function lumpInto(out: { pos: number[]; nor: number[]; col: number[]; paint: number[]; sway: number[] },
  cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, detail: number, seed: number, foot: number, colour: (y: number, n: THREE.Vector3) => [number, number, number], paintV = 1) {
  const g0 = new THREE.IcosahedronGeometry(1, detail);
  const g = g0.index ? g0.toNonIndexed() : g0;
  const P = g.getAttribute('position');
  const r = rng(seed);
  const ph = [r() * 6.28, r() * 6.28, r() * 6.28];
  // Gentle, broad bumps only (fine relief read as rock).
  const bump = (x: number, y: number, z: number) => 1 + 0.12 * Math.sin(2.6 * x + ph[0]) * Math.sin(2.4 * y + ph[1]) * Math.sin(2.8 * z + ph[2])
    + 0.05 * Math.sin(4.3 * x + 2.1 * z + ph[1]) * Math.sin(3.9 * y - 1.7 * x + ph[2]);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const s = bump(x, y, z);
    pts.push(new THREE.Vector3(cx + x * rx * s, Math.max(foot, cy + y * ry * s), cz + z * rz * s));
  }
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3(), rn = new THREE.Vector3();
  for (let t = 0; t < pts.length; t += 3) {
    e1.subVectors(pts[t + 1], pts[t]); e2.subVectors(pts[t + 2], pts[t]);
    fn.crossVectors(e1, e2).normalize();
    for (let k = 0; k < 3; k++) {
      const p = pts[t + k];
      rn.set((p.x - cx) / rx, (p.y - cy) / ry * 0.8 + 0.25, (p.z - cz) / rz).normalize();
      const n = rn.clone().multiplyScalar(0.85).addScaledVector(fn, 0.15).normalize();
      out.pos.push(p.x, p.y, p.z);
      out.nor.push(n.x, n.y, n.z);
      const c = colour(p.y, n);
      out.col.push(c[0], c[1], c[2]);
      out.paint.push(paintV);
      out.sway.push(Math.max(0, p.y));
    }
  }
  g.dispose();
  if (g !== g0) g0.dispose();
}

/** Normalises a plant model to 1 m tall (aSway follows). */
function unitHeight(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.computeBoundingBox();
  const top = g.boundingBox!.max.y;
  g.scale(1, 1 / top, 1);
  const S = g.getAttribute('aSway') as THREE.BufferAttribute;
  for (let i = 0; i < S.count; i++) S.setX(i, S.getX(i) / top);
  g.computeBoundingSphere();
  return g;
}

const shrubShade = (y: number): [number, number, number] => { const a = 0.62 + 0.42 * Math.min(1, Math.max(0, y / 0.8)); return [a, a, a]; };

/**
 * Rounded shrub, unit crown radius, 1 m tall (instances scale by radius, height, radius). Near level: a bumpy
 * main mass with four small clusters on its upper flanks that break the outline (~160 triangles); far level:
 * the main mass alone at the coarsest step (~20 triangles), same footprint and height.
 */
export function shrubGeometry(far = false): THREE.BufferGeometry {
  const o = { pos: [] as number[], nor: [] as number[], col: [] as number[], paint: [] as number[], sway: [] as number[] };
  // Near: a darker inner mass under leaf cards; far: the mass alone, full size.
  // Far: a smaller core under nine big cards, so the silhouette stays leafy (a bare low-poly ball read as a
  // faceted rock from the path up the hill).
  const k = far ? 0.84 : 0.76;
  const inner = (y: number): [number, number, number] => { const a = shrubShade(y)[0] * (far ? 0.68 : 0.66); return [a, a, a]; };
  lumpInto(o, 0, 0.52 * k, 0, 0.92 * k, 0.6 * k, 0.92 * k, far ? 0 : 1, 0x51f1, 0, inner);
  const leaf: number[] = new Array<number>(o.sway.length).fill(1);
  const card: number[] = new Array<number>(o.sway.length * 4).fill(0);
  {
    // Camera-facing leaf cards over the mass (more on top), normals bent outward and up.
    const r = rng(far ? 0xfa4d : 0xca4d);
    const n = far ? 9 : 40;
    const [u0, v0, du, dv] = cellRect(LEAF_CELL.broad);
    for (let i = 0; i < n; i++) {
      // Evenly spread (golden-angle spiral, jittered) so no side of the bush is left bare.
      const z = 0.95 - ((i + 0.2 + r() * 0.6) / n) * 1.6, phi = i * 2.39996 + r() * 0.5, s = Math.sqrt(1 - z * z);
      const d = 0.94 + r() * 0.12;
      const x = Math.cos(phi) * s * 0.92 * d, y = 0.52 + z * 0.6 * d, zz = Math.sin(phi) * s * 0.92 * d;
      const nl = Math.hypot(x, (y - 0.4) * 1.3 + 0.3, zz);
      const nx = x / nl, ny = ((y - 0.4) * 1.3 + 0.3) / nl, nz = zz / nl;
      const sh = shrubShade(y)[0] * (0.9 + r() * 0.2);
      const half = far ? 0.48 + r() * 0.14 : 0.3 + r() * 0.12, rot = r() * Math.PI * 2;
      const cr = Math.cos(rot), sr = Math.sin(rot);
      for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        o.pos.push(x, y, zz); o.nor.push(nx, ny, nz); o.col.push(sh, sh, sh); o.paint.push(1); o.sway.push(Math.max(0, y));
        leaf.push(2);
        card.push((cx * cr - cy * sr) * half, (cx * sr + cy * cr) * half, u0 + (cx * 0.5 + 0.5) * du, v0 + (cy * 0.5 + 0.5) * dv);
      }
    }
    return unitHeight(finish(o.pos, o.nor, o.col, o.paint, o.sway, leaf, card));
  }
}

/**
 * Flower clump (bedding plants: pansies, violas, cyclamen, salvias): a low tuft of strap leaves over a small
 * dark leaf mass (green, unpainted), and nine small blooms on thin stems, each a flat five-lobed rosette of
 * petals (painted with the instance colour, paler at the tips) round a dark eye. About 0.4 m across and 0.3 m
 * tall before instance scale; ~200 triangles.
 */
export function flowerGeometry(): THREE.BufferGeometry {
  const o = { pos: [] as number[], nor: [] as number[], col: [] as number[], paint: [] as number[], sway: [] as number[] };
  const leaf = linearRGB(0x47672f);
  lumpInto(o, 0, 0.03, 0, 0.12, 0.06, 0.12, 0, 0xf10e, 0, (y) => { const a = 0.45 + 0.4 * Math.min(1, y / 0.1); return [leaf[0] * a, leaf[1] * a, leaf[2] * a]; }, 0);
  const r = rng(0xb100);
  const vtx = (x: number, y: number, z: number, nx: number, ny: number, nz: number, c: [number, number, number], paint: number, sway: number) => {
    const l = Math.hypot(nx, ny, nz) || 1;
    o.pos.push(x, y, z); o.nor.push(nx / l, ny / l, nz / l); o.col.push(c[0], c[1], c[2]); o.paint.push(paint); o.sway.push(sway);
  };
  // Strap leaves arching out from the crown.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + r() * 0.6;
    const len = 0.16 + r() * 0.09, w = 0.035 + r() * 0.015;
    const ca = Math.cos(a), sa = Math.sin(a), px = -sa * w, pz = ca * w;
    const mx = ca * len * 0.55, mz = sa * len * 0.55, my = 0.1 + r() * 0.04;
    const tx = ca * len, tz = sa * len, ty = 0.05 + r() * 0.04;
    const k = 0.8 + r() * 0.25;
    const cb: [number, number, number] = [leaf[0] * 0.6 * k, leaf[1] * 0.6 * k, leaf[2] * 0.6 * k];
    const cm: [number, number, number] = [leaf[0] * k, leaf[1] * k, leaf[2] * k];
    const ct: [number, number, number] = [leaf[0] * 1.15 * k, leaf[1] * 1.15 * k, leaf[2] * 1.1 * k];
    vtx(-px * 0.4, 0.03, -pz * 0.4, ca * 0.3, 1, sa * 0.3, cb, 0, 0.2); vtx(mx + px, my, mz + pz, ca * 0.3, 1, sa * 0.3, cm, 0, 0.6); vtx(mx - px, my, mz - pz, ca * 0.3, 1, sa * 0.3, cm, 0, 0.6);
    vtx(px * 0.4, 0.03, pz * 0.4, ca * 0.3, 1, sa * 0.3, cb, 0, 0.2); vtx(mx + px, my, mz + pz, ca * 0.3, 1, sa * 0.3, cm, 0, 0.6); vtx(mx - px, my, mz - pz, ca * 0.3, 1, sa * 0.3, cm, 0, 0.6);
    vtx(mx + px, my, mz + pz, ca * 0.5, 1, sa * 0.5, cm, 0, 0.6); vtx(tx, ty, tz, ca * 0.5, 1, sa * 0.5, ct, 0, 0.8); vtx(mx - px, my, mz - pz, ca * 0.5, 1, sa * 0.5, cm, 0, 0.6);
  }
  // Blooms on stems.
  const blooms = 9;
  const eye: [number, number, number] = [0.09, 0.07, 0.03];
  for (let i = 0; i < blooms; i++) {
    const a = (i / blooms) * Math.PI * 2 + r() * 0.7;
    const d = i === 0 ? 0.01 : 0.05 + r() * 0.11;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const y = 0.17 + r() * 0.14 - d * 0.35;
    // Stem: a thin sliver from the crown.
    const sw = 0.006;
    vtx(x * 0.3 - sw, 0.04, z * 0.3, 0, 1, 0.2, [leaf[0] * 0.8, leaf[1] * 0.8, leaf[2] * 0.8], 0, 0.3);
    vtx(x * 0.3 + sw, 0.04, z * 0.3, 0, 1, 0.2, [leaf[0] * 0.8, leaf[1] * 0.8, leaf[2] * 0.8], 0, 0.3);
    vtx(x, y, z, 0, 1, 0.2, [leaf[0], leaf[1], leaf[2]], 0, 1);
    // Rosette facing up and out (tilted 20-45 degrees toward its side of the clump).
    const R = 0.032 + r() * 0.016;
    const tilt = 0.35 + r() * 0.4;
    const n = new THREE.Vector3(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt));
    const u = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 0, 1)).normalize();
    const v = new THREE.Vector3().crossVectors(n, u).normalize();
    const spin = r() * Math.PI * 2;
    const ring: THREE.Vector3[] = [];
    const segs = 15;
    for (let k = 0; k < segs; k++) {
      const t = spin + (k / segs) * Math.PI * 2;
      const rr = R * (0.5 + 0.5 * Math.abs(Math.cos(2.5 * (t - spin))));
      ring.push(new THREE.Vector3(x, y, z).addScaledVector(u, Math.cos(t) * rr).addScaledVector(v, Math.sin(t) * rr));
    }
    const kk = 0.9 + r() * 0.2;
    const inner: [number, number, number] = [0.72 * kk, 0.72 * kk, 0.72 * kk];
    const tip: [number, number, number] = [1.12 * kk, 1.12 * kk, 1.12 * kk];
    for (let k = 0; k < segs; k++) {
      const p0 = ring[k], p1 = ring[(k + 1) % segs];
      vtx(x + n.x * 0.004, y + n.y * 0.004, z + n.z * 0.004, n.x, n.y + 0.6, n.z, inner, 1, 1);
      vtx(p0.x, p0.y, p0.z, n.x, n.y + 0.6, n.z, tip, 1, 1);
      vtx(p1.x, p1.y, p1.z, n.x, n.y + 0.6, n.z, tip, 1, 1);
    }
    // Dark eye: a small triangle at the centre, unpainted.
    const e = R * 0.22;
    const c0 = new THREE.Vector3(x, y, z).addScaledVector(n, 0.006);
    const e0 = c0.clone().addScaledVector(u, e), e1 = c0.clone().addScaledVector(u, -e * 0.5).addScaledVector(v, e * 0.87), e2 = c0.clone().addScaledVector(u, -e * 0.5).addScaledVector(v, -e * 0.87);
    for (const q of [e0, e1, e2]) vtx(q.x, q.y, q.z, n.x, n.y + 0.6, n.z, eye, 0, 1);
  }
  // Leaves get the leaf-cluster shading, blooms (the painted part) do not.
  const g = finish(o.pos, o.nor, o.col, o.paint, o.sway, o.paint.map((v) => 1 - v));
  fixWinding(g);
  return g;
}

// ---------------------------------------------------------------------------------------------------------
// Shader

const VERT_PARS = /* glsl */ `
uniform float uTimeP;
uniform vec2 uWindP;
uniform float uFarP;
uniform float uSwayP;
attribute float aPaint;
attribute float aSway;
attribute float aLeaf;
attribute vec4 aCard;
varying vec3 vWPosP;
varying float vLeafP;
varying vec2 vUvP;
`;

/** Paint: the instance colour tints only the painted share of a model (aPaint), the rest keeps its own colour. */
export const PAINT_COLOR_VERTEX = /* glsl */ `
vColor = vec4(1.0);
#if defined( USE_COLOR_ALPHA )
  vColor.rgb *= color.rgb;
#elif defined( USE_COLOR )
  vColor.rgb *= color;
#endif
{
  vec3 pTint = vec3(1.0);
  #ifdef USE_INSTANCING_COLOR
    pTint = instanceColor.rgb;
  #endif
  #ifdef USE_BATCHING_COLOR
    pTint = getBatchingColor( getIndirectIndex( gl_DrawID ) ).rgb;
  #endif
  vColor.rgb *= mix(vec3(1.0), pTint, aPaint);
}
`;

const VERT = /* glsl */ `
#include <begin_vertex>
{
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  // Shrink away toward the edge of the radius (no popping).
  float d = length(ip - cameraPosition);
  float shrinkP = 1.0 - smoothstep(uFarP * 0.78, uFarP, d);
  transformed *= shrinkP;
  mat3 im = mat3(instanceMatrix);
  vUvP = aCard.zw;
  // Wide shrubs have more leaves, not bigger ones: the finer spray of the same atlas cell, three rows up.
  if (aLeaf > 1.5 && length(im[0]) > 0.95) vUvP.y += 3.0 / ${ATLAS_ROWS}.0;
  if (aLeaf > 1.5) {
    // Leaf card: pushed from its centre to its corner along the camera's right/up axes (faces the camera).
    vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 cw = (camR * aCard.x + camU * aCard.y) * length(im[0]) * shrinkP;
    transformed += vec3(dot(im[0], cw) / dot(im[0], im[0]), dot(im[1], cw) / dot(im[1], im[1]), dot(im[2], cw) / dot(im[2], im[2]));
  }
  // Sway in world space, converted to the instance's local frame.
  float ph = dot(ip.xz, vec2(0.37, 0.61));
  float gust = 0.6 + 0.4 * sin(uTimeP * 1.7 + ph) + 0.15 * sin(uTimeP * 4.3 + ph * 2.3);
  vec3 w = vec3(uWindP.x, 0.0, uWindP.y) * aSway * aSway * uSwayP * gust;
  transformed += vec3(dot(im[0], w) / dot(im[0], im[0]), 0.0, dot(im[2], w) / dot(im[2], im[2]));
  vLeafP = aLeaf;
}
`;

const VERT_END = /* glsl */ `
#include <project_vertex>
vWPosP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
`;

const FRAG_PARS = /* glsl */ `
uniform sampler2D uLampMapP;
uniform vec4 uLampRectP;
uniform float uNightP;
uniform float uLeafScaleP;
uniform sampler2D uLeafTexP;
varying vec3 vWPosP;
varying float vLeafP;
varying vec2 vUvP;
${NOISE_GLSL}
${CARD_ALPHA_GLSL}
float pNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(wHash13(i), wHash13(i + vec3(1, 0, 0)), u.x), mix(wHash13(i + vec3(0, 1, 0)), wHash13(i + vec3(1, 1, 0)), u.x), u.y);
  float b = mix(mix(wHash13(i + vec3(0, 0, 1)), wHash13(i + vec3(1, 0, 1)), u.x), mix(wHash13(i + vec3(0, 1, 1)), wHash13(i + vec3(1, 1, 1)), u.x), u.y);
  return mix(a, b, u.z);
}
`;

const FRAG_COLOR = /* glsl */ `
#include <color_fragment>
{
  if (vLeafP > 1.5) {
    vec4 lt = texture2D(uLeafTexP, vUvP);
    float a = cardAlpha(lt, vUvP);
    a = clamp((a - 0.5) / max(fwidth(a), 1e-4) + 0.5, 0.0, 1.0);
    if (a < 0.02) { discard; return; }
    diffuseColor.a = a;
    diffuseColor.rgb *= 0.5 + 0.62 * lt.r;
  }
  // Broad, gentle variation only (fine noise read as camouflage).
  diffuseColor.rgb *= 0.92 + 0.16 * wNoise(vWPosP.xz * 0.35 + vWPosP.y * 0.3);
  // Foliage surfaces: a soft leafy grain close up, fading out with distance (no relief).
  if (vLeafP > 0.5 && vLeafP < 1.5) {
    float distP = length(cameraPosition - vWPosP);
    float g = pNoise3(vWPosP * uLeafScaleP) * 0.6 + pNoise3(vWPosP * uLeafScaleP * 2.3 + 7.0) * 0.4;
    diffuseColor.rgb *= 1.0 + (g - 0.5) * 0.22 * (1.0 - smoothstep(6.0, 30.0, distP));
  }
}
`;

/** Night lamp pools on the ground also light what stands in them (as grass and trees do). */
export const LAMP_EMIT = (suffix: string, pos: string) => /* glsl */ `
#include <emissivemap_fragment>
if (uNight${suffix} > 0.01) {
  vec2 lUv = vec2((${pos}.x - uLampRect${suffix}.x) / uLampRect${suffix}.z, 1.0 - (${pos}.z - uLampRect${suffix}.y) / uLampRect${suffix}.w);
  float lamp = texture2D(uLampMap${suffix}, lUv).r;
  vec3 litC = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), diffuseColor.rgb, 0.6);
  totalEmissiveRadiance += litC * vec3(1.0, 0.63, 0.32) * lamp * lamp * 1.3 * uNight${suffix};
}
`;

export function plantMaterial(shared: SharedUniforms, name: string, far: number, sway: number, leafScale: number): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 });
  mat.name = name;
  // Shrub leaf cards write their coverage as alpha (soft edges with MSAA).
  mat.alphaToCoverage = true;
  const leafTex = leafTexture();
  const uFar = { value: far };
  mat.userData.uFar = uFar;
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTimeP = shared.env.uTime;
    s.uniforms.uWindP = shared.env.uWind;
    s.uniforms.uFarP = uFar;
    s.uniforms.uSwayP = { value: sway };
    s.uniforms.uLampMapP = shared.uLampMap;
    s.uniforms.uLampRectP = shared.uLampRect;
    s.uniforms.uNightP = shared.env.uNight;
    s.uniforms.uLeafScaleP = { value: leafScale };
    s.uniforms.uLeafTexP = { value: leafTex };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <color_vertex>', PAINT_COLOR_VERTEX)
      .replace('#include <begin_vertex>', VERT)
      .replace('#include <project_vertex>', VERT_END);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${LEAF_SHADOW_GLSL}`)
      .replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <emissivemap_fragment>', LAMP_EMIT('P', 'vWPosP'))
      .replace('#include <lights_fragment_maps>', ROUGH_IBL_FRAGMENT);
    injectNearFade(s);
  };
  // One program for every plant material (the uniforms differ, the code does not).
  mat.customProgramCacheKey = () => 'plants-v4';
  return mat;
}

// ---------------------------------------------------------------------------------------------------------
// Ground-map tiles decoded on demand (classify near the camera)

interface DecodedTile { tile: GroundTile; data: Uint8ClampedArray; w: number; h: number; used: number }

function tileCache(tiles: readonly GroundTile[], keep = 6) {
  const ready = new Map<GroundTile, DecodedTile>();
  const loading = new Set<GroundTile>();
  const failed = new Set<GroundTile>();
  let clock = 0;
  async function load(tile: GroundTile) {
    loading.add(tile);
    try {
      const res = await fetch(tile.url);
      const bmp = await createImageBitmap(await res.blob());
      const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
      const ctx = c.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
      if (ctx) {
        ctx.drawImage(bmp, 0, 0);
        ready.set(tile, { tile, data: ctx.getImageData(0, 0, bmp.width, bmp.height).data, w: bmp.width, h: bmp.height, used: ++clock });
        if (ready.size > keep) {
          let old: DecodedTile | null = null;
          for (const d of ready.values()) if (!old || d.used < old.used) old = d;
          if (old) ready.delete(old.tile);
        }
      } else failed.add(tile);
      bmp.close();
    } catch (err) { failed.add(tile); console.warn('plants: ground tile failed', tile.url, err); }
    loading.delete(tile);
  }
  let last: DecodedTile | null = null;
  return {
    /** Ground class at (x, z): null while its tile is loading; 'other' outside the map or if it failed. */
    classify(x: number, z: number): GroundClass | null {
      let d = last && x >= last.tile.x0 && x < last.tile.x1 && z >= last.tile.z0 && z < last.tile.z1 ? last : null;
      if (!d) {
        let tile: GroundTile | null = null;
        for (const t of tiles) if (x >= t.x0 && x < t.x1 && z >= t.z0 && z < t.z1) { tile = t; break; }
        if (!tile) return 'other';
        if (tile.surface) {
          const c = surfaceAt(tiles, x, z);
          return c === undefined ? null : c === null ? 'other' : classOfSurface(c);
        }
        d = ready.get(tile) ?? null;
        if (!d) {
          if (failed.has(tile) || typeof createImageBitmap !== 'function') return 'other';
          if (!loading.has(tile)) void load(tile);
          return null;
        }
        d.used = ++clock;
        last = d;
      }
      const t = d.tile;
      const i = Math.min(d.w - 1, Math.floor(((x - t.x0) / (t.x1 - t.x0)) * d.w));
      const j = Math.min(d.h - 1, Math.floor(((z - t.z0) / (t.z1 - t.z0)) * d.h));
      const k = (j * d.w + i) * 4;
      return classifyTexel(d.data[k], d.data[k + 1], d.data[k + 2]);
    },
  };
}

// ---------------------------------------------------------------------------------------------------------
// Runtime

/**
 * "Something solid stands here" from the engine's physics: a collider within r of (x, z) at ground level
 * (benches, lamp posts, trunks, walls, landmark parts), or a walkable top above the ground (steps, terraces).
 */
export function solidAt(physics: Physics, heightAt: (x: number, z: number) => number): (x: number, z: number, r: number) => boolean {
  const ph = physics as Physics & { capsuleFree?(x: number, y: number, z: number, r?: number, h?: number): boolean };
  return (x, z, r) => {
    const y = heightAt(x, z);
    if (ph.capsuleFree && !ph.capsuleFree(x, y + 0.12, z, Math.max(0.05, r), 1.2)) return true;
    return physics.groundAt(x, z, y + 3) > y + 0.2;
  };
}

export interface PlantsView {
  group: THREE.Group;
  update(camera: THREE.Camera, tier: WorldTier, force?: boolean): void;
  stats(): { cells: number; hedges: number; shrubs: number; shrubsNear: number; flowers: number; colliders: number };
  dispose(): void;
}

export interface PlantsOptions {
  heightAt(x: number, z: number): number;
  /** Solid things already standing at (x, z) within r (checked once landmarks exist, i.e. from the first update). */
  blocked?(x: number, z: number, r: number): boolean;
  addCollider?(c: Collider): number;
  removeCollider?(handle: number): void;
}

/** Flowers are drawn within this share of the plant radius (they are small). */
const FLOWER_SHARE = 0.42;
const MAX = { hedge: 4000, shrub: 3000, shrubFar: 9000, flower: 7000 };
/** Shrubs nearer than this share of the plant radius use the detailed model (and cast shadows). */
const SHRUB_NEAR = 0.33;
/** Plants this close are drawn whichever way the camera looks (their shadows can fall into view). */
const SHADOW_REACH = 28;
const CONE_PAD = (14 * Math.PI) / 180;
const TURN_RECULL = Math.cos((7 * Math.PI) / 180);

export function createPlants(src: PlantSource, tiles: readonly GroundTile[], shared: SharedUniforms, tier: WorldTier, opts: PlantsOptions): PlantsView {
  const group = new THREE.Group();
  group.name = 'plants';
  const planner = createPlantPlanner(src);
  const ground = tileCache(tiles);
  const env: PlantEnv = { classify: ground.classify, heightAt: opts.heightAt, blocked: opts.blocked };

  // Indexed copies (shared corners shade once; same triangles).
  const geos = { hedge: indexGeometry(hedgeGeometry()), shrub: indexGeometry(shrubGeometry()), shrubFar: indexGeometry(shrubGeometry(true)), flower: indexGeometry(flowerGeometry()) };
  const shrubMat = plantMaterial(shared, 'shrubs', tier.plantFar, 0.09, 6.5);
  const mats = {
    hedge: plantMaterial(shared, 'hedges', tier.plantFar, 0.04, 6.0),
    shrub: shrubMat,
    shrubFar: shrubMat,
    flower: plantMaterial(shared, 'flowers', tier.plantFar * FLOWER_SHARE, 0.12, 6.0),
  };
  type MeshKind = keyof typeof geos;
  const mk = (kind: MeshKind) => {
    const m = new THREE.InstancedMesh(geos[kind], mats[kind], MAX[kind]);
    m.name = `plants ${kind}`;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX[kind] * 3), 3);
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.count = 0;
    m.visible = false;
    m.receiveShadow = true;
    m.castShadow = kind === 'hedge' || kind === 'shrub';
    group.add(m);
    return m;
  };
  const meshes = { hedge: mk('hedge'), shrub: mk('shrub'), shrubFar: mk('shrubFar'), flower: mk('flower') };

  const cells = new Map<string, PlantCell & { cx: number; cz: number }>();
  const handles: number[] = [];
  const camPos = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const last = new THREE.Vector3(Infinity, 0, 0);
  const lastFwd = new THREE.Vector3();
  const cone = makeCone();
  let lastFar = -1, lastDensity = -1, dirty = false, frames = 0;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);

  /** Plans missing cells within reach, nearest first, within a time budget (ms). */
  function plan(far: number, budget: number): void {
    const C = PLANT_CELL;
    const r = far + C;
    const i0 = Math.floor((camPos.x - r) / C), i1 = Math.floor((camPos.x + r) / C);
    const j0 = Math.floor((camPos.z - r) / C), j1 = Math.floor((camPos.z + r) / C);
    const todo: [number, number, number][] = [];
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        if (cells.has(cellKey(i, j))) continue;
        const d = Math.hypot((i + 0.5) * C - camPos.x, (j + 0.5) * C - camPos.z);
        if (d < far + C * 0.71) todo.push([d, i, j]);
      }
    }
    if (!todo.length) return;
    todo.sort((a, b) => a[0] - b[0]);
    const t0 = performance.now();
    for (const [, i, j] of todo) {
      const c = planner.cell(i, j, env);
      if (!c) continue;
      cells.set(cellKey(i, j), { ...c, cx: (i + 0.5) * C, cz: (j + 0.5) * C });
      if (opts.addCollider) for (const col of c.colliders) handles.push(opts.addCollider(col));
      dirty = true;
      if (performance.now() - t0 > budget) break;
    }
  }

  function gather(t: WorldTier): void {
    const far = t.plantFar, density = t.plantDensity;
    const lim = { hedge: far, shrub: far, flower: far * FLOWER_SHARE };
    const counts = { hedge: 0, shrub: 0, shrubFar: 0, flower: 0 };
    const reach2 = SHADOW_REACH * SHADOW_REACH;
    const near2 = (far * SHRUB_NEAR) ** 2;
    for (const c of cells.values()) {
      const dc = Math.hypot(c.cx - camPos.x, c.cz - camPos.z);
      if (dc > far + PLANT_CELL * 0.71) continue;
      for (const kind of ['hedge', 'shrub', 'flower'] as const) {
        const arr = c[kind];
        if (!arr.length || dc > lim[kind] + PLANT_CELL * 0.71) continue;
        const l2 = lim[kind] * lim[kind];
        for (let o = 0; o < arr.length; o += ITEM) {
          // Hedges are never thinned (they are lines; gaps would read as broken).
          if (kind !== 'hedge' && arr[o + 10] >= density) continue;
          const x = arr[o], y = arr[o + 1], z = arr[o + 2];
          const dx = x - camPos.x, dy = y - camPos.y, dz = z - camPos.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > l2) continue;
          const rad = Math.max(arr[o + 4], arr[o + 5]) * 0.6 + 0.5;
          if (d2 > reach2 && !sphereInCone(cone, x, y + rad * 0.5, z, rad)) continue;
          const mk = kind === 'shrub' && d2 > near2 ? 'shrubFar' : kind;
          if (counts[mk] >= MAX[mk]) continue;
          const mesh = meshes[mk];
          q.setFromAxisAngle(Y, arr[o + 3]);
          m4.compose(p.set(x, y, z), q, s.set(arr[o + 4], arr[o + 5], arr[o + 6]));
          const n = counts[mk]++;
          m4.toArray(mesh.instanceMatrix.array as Float32Array, n * 16);
          const cArr = mesh.instanceColor!.array as Float32Array;
          cArr[n * 3] = arr[o + 7]; cArr[n * 3 + 1] = arr[o + 8]; cArr[n * 3 + 2] = arr[o + 9];
        }
      }
    }
    for (const kind of ['hedge', 'shrub', 'shrubFar', 'flower'] as const) {
      const mesh = meshes[kind];
      mesh.count = counts[kind];
      mesh.visible = counts[kind] > 0;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, counts[kind] * 16);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.clearUpdateRanges();
      mesh.instanceColor!.addUpdateRange(0, counts[kind] * 3);
      mesh.instanceColor!.needsUpdate = true;
    }
  }

  return {
    group,
    update(camera, t, force = false) {
      camera.getWorldPosition(camPos);
      camera.getWorldDirection(fwd);
      mats.hedge.userData.uFar.value = t.plantFar;
      shrubMat.userData.uFar.value = t.plantFar;
      mats.flower.userData.uFar.value = t.plantFar * FLOWER_SHARE;
      // High above the campus (flyover) nothing this small reads; skip planning there.
      const high = camPos.y - opts.heightAt(camPos.x, camPos.z) > t.plantFar * 0.8;
      if (!high) plan(t.plantFar, frames++ < 30 ? 14 : 4);
      const moved = camPos.distanceToSquared(last) > 5 * 5 || fwd.dot(lastFwd) < TURN_RECULL;
      if (!force && !dirty && !moved && t.plantFar === lastFar && t.plantDensity === lastDensity) return;
      last.copy(camPos);
      lastFwd.copy(fwd);
      lastFar = t.plantFar;
      lastDensity = t.plantDensity;
      dirty = false;
      const persp = camera as THREE.PerspectiveCamera;
      const half = persp.isPerspectiveCamera ? frustumHalfAngle(persp.fov, persp.aspect) : Math.PI / 2;
      setCone(cone, camPos.x, camPos.y, camPos.z, fwd.x, fwd.y, fwd.z, half + CONE_PAD);
      gather(t);
    },
    stats() {
      return {
        cells: cells.size, hedges: meshes.hedge.count, shrubs: meshes.shrub.count + meshes.shrubFar.count, shrubsNear: meshes.shrub.count,
        flowers: meshes.flower.count, colliders: handles.length,
      };
    },
    dispose() {
      if (opts.removeCollider) for (const h of handles) opts.removeCollider(h);
      for (const m of Object.values(meshes)) m.dispose();
      for (const g of Object.values(geos)) g.dispose();
      for (const m of new Set(Object.values(mats))) m.dispose();
    },
  };
}
