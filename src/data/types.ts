/**
 * World data contract. Produced by `loadWorld` (src/data/load.ts) from the baked packs in public/data,
 * or by `makeStubWorld` (src/data/stub.ts) for development.
 *
 * Coordinates: x = east (m), y = up (m above sea level), z = south (m), so north is -z.
 * Origin (0, 0) = centroid of the Campanile (Sather Tower) footprint. Horizontal projection: UTM zone 10N.
 */

export type XZ = [number, number];
export type Vec3 = [number, number, number];

/** Regular height grid. Cell centres at (x0 + ix * cell, z0 + iz * cell); row 0 is the northern edge. */
export interface HeightGrid {
  x0: number;
  z0: number;
  cell: number;
  nx: number;
  nz: number;
  /** Row-major heights: data[iz * nx + ix]. NaN means no data. */
  data: Float32Array;
}

/** Facade / roof material classes (per building and per shell vertex). */
export const MAT = {
  granite: 0, // Beaux-Arts white/grey granite, usually with red tile roofs (Doe, Wheeler, California Hall)
  brick: 1,
  concrete: 2,
  stucco: 3,
  modern: 4, // glass + metal panels
  wood: 5, // shingle / timber (Berkeley brown-shingle style)
  generic: 6,
} as const;
export type MatId = (typeof MAT)[keyof typeof MAT];

export const ROOF = {
  flat: 0,
  hipped: 1,
  gabled: 2,
  dome: 3,
  mansard: 4,
  skillion: 5,
  pyramid: 6,
} as const;
export type RoofId = (typeof ROOF)[keyof typeof ROOF];

/** Which part of a baked building shell a vertex belongs to. */
export const PART = { wall: 0, roof: 1, trim: 2 } as const;
export type PartId = (typeof PART)[keyof typeof PART];

export const SPECIES = {
  oak: 0, // coast live oak (default)
  redwood: 1,
  eucalyptus: 2,
  palm: 3,
  plane: 4, // London plane / sycamore
  pine: 5,
  broadleaf: 6, // other deciduous
} as const;
export type SpeciesId = (typeof SPECIES)[keyof typeof SPECIES];

export interface Building {
  /** Position in World.buildings; equals the `bid` vertex attribute in the shells. */
  index: number;
  /** OSM id: "w<way id>" or "r<relation id>". */
  id: string;
  name?: string;
  mat: MatId;
  roof: RoofId;
  /** 0xRRGGBB */
  roofColor: number;
  /** 0xRRGGBB */
  wallColor: number;
  /** Ground y at the lowest footprint corner (walls start here). */
  base: number;
  /** y where the walls end and the roof begins. */
  eave: number;
  /** Highest roof y. */
  top: number;
  /** Floors above ground, >= 1. */
  levels: number;
  /** Outer ring, counter-clockwise seen from above (+y), not closed (first point not repeated). */
  footprint: XZ[];
  holes: XZ[][];
  center: XZ;
  /**
   * Set at runtime by the landmark registry when a hand-built landmark replaces this building.
   * Its shell triangles and colliders are then skipped.
   */
  landmark?: string;
}

/** A baked chunk of building shells (walls + roofs). Decoded form; storage format is up to the pipeline. */
export interface MeshChunk {
  min: Vec3;
  max: Vec3;
  /** xyz world positions */
  position: Float32Array;
  /** xyz unit normals */
  normal: Float32Array;
  /** Walls: u = metres along the wall, v = metres above the wall base. Roofs/trim: world x, z. */
  uv: Float32Array;
  /** MatId per vertex */
  mat: Uint8Array;
  /** PartId per vertex */
  part: Uint8Array;
  /** Building index per vertex */
  bid: Uint16Array;
  index: Uint32Array;
}

export interface Trees {
  count: number;
  x: Float32Array;
  z: Float32Array;
  /** ground y at the trunk */
  y: Float32Array;
  /** total tree height (m) */
  height: Float32Array;
  /** crown radius (m) */
  radius: Float32Array;
  species: Uint8Array;
}

/** A tile of the baked ground colour map: the image covers [x0, x1] x [z0, z1]; image top row is at z0 (north). */
export interface GroundTile {
  /** URL relative to the data base folder, already resolved to a full URL by the loader. */
  url: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface Points {
  lamps: XZ[];
  benches: { x: number; z: number; yaw: number }[];
  fountains: { x: number; z: number; r: number; name?: string }[];
  bikeRacks: { x: number; z: number; yaw: number }[];
}

/** Open (above-ground) creek sections; water surface follows terrain + small offset. */
export interface Creek {
  points: XZ[];
  width: number;
}

export interface Pond {
  ring: XZ[];
  level: number;
}

export type PathKind = 'footway' | 'path' | 'cycleway' | 'steps' | 'service' | 'road' | 'major';

export interface PathLine {
  kind: PathKind;
  width: number;
  points: XZ[];
  name?: string;
}

export type PlaceKind = 'landmark' | 'building' | 'open' | 'residence' | 'sport' | 'nature' | 'street';

export interface Place {
  id: string;
  name: string;
  /** One short checked fact, e.g. "307 feet, 1914". */
  caption: string;
  kind: PlaceKind;
  center: XZ;
  /** Area radius used when there is no polygon. */
  radius: number;
  polygon?: XZ[];
  /** Indices into World.buildings that belong to this place. */
  buildings?: number[];
  /** Can be a Berkeley Time class destination. */
  berkeleyTime: boolean;
  /** URL of the source for the caption fact. */
  source: string;
}

export interface WorldMeta {
  version: string;
  origin: { lat: number; lon: number };
  /** Playable bounds in world metres. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** yaw: three.js rotation.y; 0 faces north (-z). */
  spawn: { x: number; z: number; yaw: number };
  attributions: string[];
}

export interface World {
  meta: WorldMeta;
  /** ~1 m lidar ground model of the playable area. */
  terrain: HeightGrid;
  /** Coarse outer ring (~30 m) for the horizon and the Bay; sea level is y = 0. */
  outer: HeightGrid;
  ground: GroundTile[];
  buildings: Building[];
  shells: MeshChunk[];
  trees: Trees;
  points: Points;
  creeks: Creek[];
  ponds: Pond[];
  paths: PathLine[];
  places: Place[];
  /** Ground height: bilinear on `terrain`, falling back to `outer`, never NaN (0 over open water). */
  heightAt(x: number, z: number): number;
}

export type LoadWorld = (base: string, onProgress?: (fraction: number) => void) => Promise<World>;
