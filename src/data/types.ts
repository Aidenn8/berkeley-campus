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
  plane: 4, // London plane, pollarded as on campus
  pine: 5,
  broadleaf: 6, // other deciduous, green to dull yellow and tan in December
  cedar: 7, // deodar and Atlas cedar
  stonePine: 8, // Italian stone pine (umbrella)
  fanPalm: 9, // Washingtonia and other fan palms (palm: the Canary Island date palm)
  evergreen: 10, // evergreen broadleaf: magnolia, camphor, bay, pittosporum, olive
  sweetgum: 11, // wine red to yellow in December
  ginkgo: 12, // gold: ginkgo, tuliptree, birch
  maple: 13, // orange and red: maples, pistache, pear, tallowtree
  dawnRedwood: 14, // deciduous conifers (dawn redwood, bald cypress), rust in December
  poplar: 15, // Lombardy poplar: a tall column, olive going yellow
  streetPlane: 16, // London plane outside the campus: not cut back every winter, so an ordinary round crown
} as const;
export type SpeciesId = (typeof SPECIES)[keyof typeof SPECIES];

/** Roof coverings (RoofTint.kind, Building.roofKind); order as in pipeline/bake/colours.py KINDS. */
export const ROOF_KIND = {
  plain: 0, tile: 1, shingle: 2, membrane: 3, gravel: 4, copper: 5, metal: 6, solar: 7, glass: 8, garden: 9, paving: 10,
} as const;
export type RoofKindId = (typeof ROOF_KIND)[keyof typeof ROOF_KIND];

/** Colour and covering of an area of roof, sampled from the aerial photo. */
export interface RoofTint {
  /** 0xRRGGBB */
  color: number;
  kind: RoofKindId;
}

/** What walls are finished with, over the material class (FacadeLook.finish). */
export const FINISH = {
  plain: 1, // painted plaster or smooth concrete
  ashlar: 2, // coursed stone blocks
  board: 3, // board-formed concrete
  panel: 4, // precast concrete panels with open joints
  tile: 5, // small glazed tiles
  brick: 6,
  shingle: 7, // wood shingles
  slate: 8, // large stone shingles
  metal: 9, // metal panels with upright seams
  terracotta: 10, // long terracotta planks on a rainscreen
  siding: 11, // painted or stained boards
} as const;
export type FinishId = (typeof FINISH)[keyof typeof FINISH];

/**
 * How one building's walls really look (pipeline/styles.json), in place of its material class's defaults. Lengths in
 * metres; ww, wb, wt are shares (of the bay; of the floor height); colours 0xRRGGBB.
 */
export interface FacadeLook {
  finish: FinishId;
  /** Window bay, and the window's width, sill and head within bay and floor (sill = head: no windows). */
  bay: number;
  ww: number;
  wb: number;
  wt: number;
  /** Top of the base course, and depth of the band under the eave. */
  plinth: number;
  corn: number;
  /** Bare wall kept beside a corner. */
  edge: number;
  /** Glass behind the wall face. */
  depth: number;
  /** Window surrounds, ledges and the band under the eave. */
  trim: number;
  /** Base course. */
  base: number;
  /** Sashes and mullions. */
  frame: number;
  /** Tinted glass; the usual near-black when absent. */
  glass?: number;
  /** Panels between the windows of one column, floor to floor; none when absent. */
  spandrel?: number;
  /** Upright divisions of a window (1 = undivided), and the height of its transom bar as a share (0 = none). */
  panes: number;
  transom: number;
  /** Stonework round windows up close: 0 none, 1 sill, 2 frame and sill, 3 frame, sill and hood. */
  surround: 0 | 1 | 2 | 3;
  /** Top of the wall up close: 0 coping only, 1 flat band, 2 projecting classical cornice, 3 that with dentils. */
  cornice: 0 | 1 | 2 | 3;
  /** How far upright fins between the windows stand out; 0 = none. */
  fins: number;
  /** A ledge at every floor line. */
  ledges?: boolean;
}

/** One mass of a building: a wing, a tower, a podium, a penthouse. The zones of a building tile its footprint. */
export interface BuildingZone {
  /** Roof of this zone; a zone with `open` is a roof on posts. */
  roof: RoofId;
  /** y where its walls end (lowest roof edge), and its highest roof point. */
  eave: number;
  top: number;
  /** y where its walls start when that is not the building's base (storeys over a passage, a terrace building). */
  lo?: number;
  /** Plant room or lift head standing on a roof: no windows. */
  blank?: boolean;
  open?: boolean;
  /** Material class and wall colour when they are not the building's. */
  mat?: MatId;
  wallColor?: number;
  /** Outer ring (counter-clockwise seen from above, not closed) and holes. */
  ring: XZ[];
  holes: XZ[][];
}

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
  /** Covering of most of the roof, when the aerial photo shows it. */
  roofKind?: RoofKindId;
  /** Curated facade; absent = the material class's. */
  look?: FacadeLook;
  /** wallColor was read off the building itself (its west walls show in the aerial photo), not guessed. */
  wallSeen?: boolean;
  /** What kind of block of flats this is (pipeline/bake/lots.py), where nothing more is known of its facade. */
  flats?: FlatsType;
  /** Which parts that block has, in words flats.ts knows ("gallery slab"), when photos show it. */
  flatsParts?: string;
  /** The kind of house, when photos show it. */
  house?: HouseStyleId;
  /** The year it was built, where known (north of campus). */
  year?: number;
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
   * The building's masses when it has more than one; `roof` and `eave` are then those of the largest, `top` the highest
   * point of all. Absent = one mass, as the other fields say.
   */
  zones?: BuildingZone[];
  /** Storey height (m) where the bake fixes it (several zones, or a basement clear of the slope); absent = from the wall height and `levels`. */
  floor?: number;
  /**
   * Set at runtime by the landmark registry when a hand-built landmark replaces this building.
   * Its shell triangles and colliders are then skipped.
   */
  landmark?: string;
}

/** House styles (src/world/houses.ts): brown shingle, Craftsman, Victorian, Colonial Revival, plaster, half-timber. */
export type HouseStyleId = 'shingle' | 'craftsman' | 'victorian' | 'revival' | 'stucco' | 'tudor';

/**
 * Blocks of flats: stucco over open parking (1950s-70s), the plain walk-up of the same years, the flat-fronted block of
 * the 1910s-20s with its bays, the tiled Mediterranean one, the pitched-roof one, recent infill.
 */
export type FlatsType = 'dingbat' | 'fifties' | 'prewar' | 'medit' | 'revival' | 'infill';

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
  /** Zone per vertex: index into Building.zones (0 for buildings of one mass; absent = all 0). */
  zone?: Uint8Array;
  /** Roof vertices: index into World.roofTints; 0 = the building's own roofColor. */
  tint?: Uint16Array;
  index: Uint32Array;
}

/** A box standing on a roof: centre of its foot, size (along, up, across), and the rotation.y that turns +x along it. */
export interface RoofUnit { building: number; x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw: number }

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
  /** Shrubs, hedges and ivy banks the lidar saw; absent in older bakes. */
  under?: Understorey;
}

/** Height of low growth (0.3-3 m) on a square grid: cell (i, j) is centred at x0 + i * cell, z0 + j * cell. */
export interface Understorey {
  x0: number;
  z0: number;
  cell: number;
  nx: number;
  nz: number;
  /** Decimetres, 0 = none; row by row from the north-west. */
  height: Uint8Array;
}

/** A tile of the baked ground colour map: the image covers [x0, x1] x [z0, z1]; image top row is at z0 (north). */
export interface GroundTile {
  /** URL relative to the data base folder, already resolved to a full URL by the loader. */
  url: string;
  /**
   * Surface classes of the tile (lossless image, resolved like url): what each half metre is made of, how far the next
   * surface is and which way the paving runs; see src/world/surface.ts. Absent in older bakes.
   */
  surface?: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** What the ground shader draws from besides the tiles. */
export interface GroundDetail {
  /** The 32 paving directions the surface tiles number, in degrees from +x toward +z. */
  axes: number[];
  /** Photo tint over the whole map: R brightness (128 = the surface's usual), G parched plants (128 = usual), B tree crown overhead. */
  tint: { url: string; x0: number; z0: number; x1: number; z1: number };
  /** Painted lines (parking stalls, courts, pitches): 0xRRGGBB, and ax, az, bx, bz, width in turn. `laid`: not paint but
   *  courses of that brick or stone laid through the paving (absent in older bakes). */
  paint: { color: number; lines: number[]; laid?: true }[];
  /** Stalls of the car parks: a car's middle x, z and its yaw in turn (absent in older bakes). */
  bays?: number[];
  /** Absent in older bakes: the ground there is the terrain alone. */
  terraces?: Terraces;
}

/**
 * Raised paved decks and the steps up to them, which the terrain grid runs under (World.heightAt includes them).
 * src/world/terraces.ts draws them, except the ones `built` by a landmark module (its id), which only give heights here.
 */
export interface Terraces {
  /** `ring` is the outer face of the wall; levels on a grid, row by row from the north-west, in cm above `base`. */
  decks: { ring: XZ[]; x0: number; z0: number; cell: number; nx: number; base: number; y: number[]; built?: string }[];
  /** Flights of steps: [x, z, y] along the middle, width over their side walls. */
  ramps: { width: number; pts: [number, number, number][]; built?: string }[];
  /** Pieces of wall: [x, z, x, z, level at either end, foot, height of the parapet (0 where a bridge leads off)]. The line is
   *  the outer face; going along it by (dx, dz), the deck lies towards (-dz, dx). */
  walls: [number, number, number, number, number, number, number, number][];
  /** For each of `walls`: m between the upright slots its parapet is cut into, 0 = solid (absent: all solid). */
  slots?: number[];
  /** Footbridges, parallelograms: the two corners of one end, then those of the other, going round. */
  bridges: { ring: XZ[]; y: number }[];
}

export interface Points {
  /** [x, z] of a campus lantern, or [x, z, yaw] of a city street mast whose arm reaches over the road towards `yaw`. */
  lamps: [x: number, z: number, arm?: number][];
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
  /** What is painted, where OpenStreetMap says so (crossing:markings) or has no crossing there at all ('none'). */
  paint?: 'none' | 'lines' | 'bars' | 'ladder';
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
  /** Buses an hour on a weekday, for each hour of the day (from the published timetables). */
  trips?: number[];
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
  /**
   * Strips between the carriageways of divided streets and islands of roundabouts. `kind`: what grows or lies on them, painted
   * on the ground tiles (none = plain concrete); `chain`: low posts with a chain stand round the edge; `isle`: a kerb runs all round it.
   */
  medians?: { ring: XZ[]; kind?: 'lawn' | 'planting' | 'mulch' | 'brick'; chain?: boolean; isle?: boolean }[];
  /**
   * One-way aisles with angled parking beside a street: middle line of the whole way and of its straight part, side of the bays
   * seen along it (1 = right), metres from the street's kerb to its middle line, its far kerb, and the bays (middle x, z, yaw).
   */
  aisles?: { way: XZ[]; line: XZ[]; side: number; gap: number; kerb: XZ[]; bays: [number, number, number][] }[];
  /** Per road edge: wooden poles with wires on the right (1) or left (-1) of a → b, or none (0), from the lidar survey. */
  wires?: number[];
  /** Traffic signals on long arms, from the lidar survey: foot of the arm x, z and its tip x, z. */
  arms?: [number, number, number, number][];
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
  /** Stretches without a business whose state is known: metres from `a`, and what is there. */
  units?: { s0: number; s1: number; kind: 'empty' | 'lobby' | 'quiet' | 'wall' }[];
  /** How the shop fronts are built, when photos show it. */
  style?: StoreStyle;
}

/** Shop-front parts read off photos; whatever is absent keeps the game's own pick. Colours 0xRRGGBB. */
export interface StoreStyle {
  /** Piers between the units, window frames and door, wall under the windows, sign band, moulding on top. */
  pier?: number;
  frame?: number;
  base?: number;
  band?: number;
  cornice?: number;
  /** Top of the shop fronts and of the glass, metres above the highest sidewalk point. */
  h?: number;
  glaze?: number;
  /** Width of the piers (0 = none). */
  pw?: number;
  /** A row of small panes over the windows. */
  transom?: boolean;
  /** Names as letters on the band, not on boards. */
  letters?: boolean;
  /** false: no name over the shop front (the wall carries it, as on a marquee). */
  sign?: boolean;
  /** Windows divided into openings about this wide, with piers between them. */
  bays?: number;
}

/**
 * What stands on one street wall of a building, described from photos (pipeline/fronts.json). s runs from `a` to `c`; heights
 * are metres above the sidewalk in the middle of the wall, or, over 500, 1000 + the height over the top of the wall.
 */
export interface Facade {
  building: number;
  a: XZ;
  c: XZ;
  n: XZ;
  /** The parts bring every window of this wall: the building's own pattern is left out. */
  clear?: boolean;
  /** 7 numbers per box: s of its middle, bottom, top, width, nearest and farthest distance out of the wall, colour. */
  boxes: number[];
  /** The same for small parts, drawn near the camera only. */
  fine: number[];
  /** 13 numbers per sloped or skewed face: four corners (s, height, out), colour + 2^24 * finish. */
  quads: number[];
  /** Flat outlines (s, height pairs) between two distances out of the wall. */
  polys: { p: number[]; o: [number, number]; c: number }[];
  /** Plain-text signs: middle (s, y, o), size, text, colours; m 2 = letters alone; d = seen from along the wall. */
  signs: { s: number; y: number; o: number; w: number; h: number; t: string; bg: number; fg: number; m?: number; d?: number }[];
}
/** Finish of a Facade face (colour + 2^24 * finish); boxes and outlines know plain and glass (1). */
export const FACADE_FINISH = { plain: 0, tile: 1, glass: 2, shingle: 3 } as const;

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
  /** The awning is in the photos: draw it, whatever the seed says. */
  awningSeen?: boolean;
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
  /** Street walls described from photos. */
  facades?: Facade[];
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
  /** Goes with the tiles' `surface`; absent in older bakes. */
  groundDetail?: GroundDetail;
  buildings: Building[];
  /** Roof colours and coverings the shells' `tint` points into. */
  roofTints?: RoofTint[];
  shells: MeshChunk[];
  /** Plant on flat roofs as the lidar shows it; absent = none known. */
  roofUnits?: RoofUnit[];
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
