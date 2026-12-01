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

// ---------------------------------------------------------------------------------------------------------
// Traffic and street detail (optional: the stub and older packs may not have them).

export type RoadControl = 'none' | 'signal' | 'stop' | 'yield';

/** A junction or end of the motor-road network. */
export interface RoadNode {
  x: number;
  z: number;
  /** Ground height at the node. */
  y: number;
  /** Traffic control at this junction (OSM highway=traffic_signals / stop / give_way nearby). */
  control: RoadControl;
}

/** A road between two junctions. Geometry runs from node `a` to node `b`. */
export interface RoadEdge {
  a: number;
  b: number;
  /** Centre-line polyline from node a to node b (both ends included). */
  points: XZ[];
  /** Lanes travelling a → b and b → a (0 = one-way the other way). */
  lanesAB: number;
  lanesBA: number;
  /** Speed limit, m/s. */
  speed: number;
  kind: 'major' | 'road' | 'service';
  /** Carriageway width kerb to kerb, m. */
  width: number;
  name?: string;
  /** Kerbside parking on the right-hand side of each travel direction. */
  parkingAB: boolean;
  parkingBA: boolean;
}

/** A pedestrian crossing on a road edge, at fraction t (0 at node a, 1 at node b). */
export interface Crossing {
  x: number;
  z: number;
  edge: number;
  t: number;
  /** Controlled by the junction's signal. */
  signal: boolean;
  /** Crossing width along the road, m. */
  width: number;
}

export interface BusStop {
  x: number;
  z: number;
  edge: number;
  t: number;
  name?: string;
}

/** A bus line as an ordered list of edge traversals. */
export interface BusRoute {
  /** Route number, e.g. "51B". */
  ref: string;
  edges: number[];
  /** reversed[i]: edge i is driven b → a. */
  reversed: boolean[];
  /** Indices into Traffic.busStops, in driving order. */
  stops: number[];
}

/** Walking network (footways, paths, steps, crossings and sidewalks along roads), as an undirected graph. */
export interface PedGraph {
  /** x, y, z per node. */
  nodes: Float32Array;
  /** a, b node index pairs. */
  edges: Uint32Array;
  /** PathKind index per edge: 0 footway, 1 path, 2 cycleway, 3 steps, 4 crossing, 5 sidewalk. */
  kind: Uint8Array;
}

/** A building door (OSM entrance=*), facing out of the footprint. */
export interface Entrance {
  x: number;
  z: number;
  building: number;
  /** three.js rotation.y of the outward direction. */
  yaw: number;
  main: boolean;
}

/** One signed approach: traffic arriving at `node` along `edge` must stop / give way (OSM signs). */
export interface Approach {
  node: number;
  edge: number;
  control: 'stop' | 'yield';
}

export interface Traffic {
  nodes: RoadNode[];
  /**
   * The signed approaches. A node's `control` says a junction has signs; these say which approaches carry them
   * (two-way stops vs all-way stops). Approaches not listed do not stop.
   */
  approaches?: Approach[];
  edges: RoadEdge[];
  crossings: Crossing[];
  busStops: BusStop[];
  busRoutes: BusRoute[];
  ped: PedGraph;
  entrances: Entrance[];
}

export type SignKind = 'stop' | 'yield' | 'no-entry' | 'one-way' | 'speed' | 'street-name' | 'info';

/** Small-scale detail from the map data, drawn near the camera. */
export interface Details {
  hedges: { points: XZ[]; height: number }[];
  /** Planting beds: flowers, shrubs, or scrub/brush. */
  beds: { ring: XZ[]; kind: 'flowers' | 'shrubs' | 'scrub' }[];
  trashCans: XZ[];
  signs: { x: number; z: number; yaw: number; kind: SignKind; text?: string }[];
  /** Public art (OSM tourism=artwork) that no landmark models. */
  artwork: { x: number; z: number; name?: string }[];
}

// ---------------------------------------------------------------------------------------------------------
// Shops (optional: the stub and older packs may not have them).

export type ShopCategory =
  | 'cafe' | 'tea' | 'restaurant' | 'fastfood' | 'bar' | 'sweets' | 'bank' | 'pharmacy' | 'books' | 'music'
  | 'clothes' | 'grocery' | 'beauty' | 'phone' | 'gift' | 'service' | 'cinema';

/** A run of ground-floor shop fronts along one straight building wall. */
export interface ShopFront {
  /** Index into World.buildings. */
  building: number;
  /** Ends of the front along the wall (on the footprint line); s along the front is metres from `a`. */
  a: XZ;
  c: XZ;
  /** Outward unit normal of the wall (toward the street). */
  n: XZ;
  /** Street the front faces. */
  street: string;
}

/** A named business (OSM shop / amenity) on a shop front. Names are drawn as plain text: no logos. */
export interface Shop {
  name: string;
  cat: ShopCategory;
  /** Index into Shops.fronts, and the shop's span along it (metres from the front's `a`). */
  front: number;
  s0: number;
  s1: number;
  /** Sign background and lettering, 0xRRGGBB (a chain's signature colour, or a category palette pick). */
  bg: number;
  fg: number;
  /** Awning fabric colour, when the category takes awnings. */
  awning?: number;
  /** The colours are a chain's signature colours. */
  brand: boolean;
  /** Stable per-shop number for seeded variation. */
  key: number;
  /** Mo..Su: [open, close] in hours (close may pass 24), or null when closed; absent when unknown. */
  hours?: ([number, number] | null)[];
  /** OSM says it has outdoor seating. */
  seats: boolean;
}

export interface Shops {
  fronts: ShopFront[];
  list: Shop[];
}

export interface World {
  meta: WorldMeta;
  /** Road network, walking network and doors for the traffic simulation. */
  traffic?: Traffic;
  /** Hedges, planting beds, signs, bins and art. */
  details?: Details;
  /** Ground-floor shops on the commercial streets. */
  shops?: Shops;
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
