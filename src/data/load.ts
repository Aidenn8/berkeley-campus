/**
 * Loads the baked world from public/data: world.json (metadata, tables, vector data) plus gzip binary packs.
 * GitHub Pages serves the packs as plain files (no Content-Encoding), so they are inflated here with
 * DecompressionStream('gzip'). Decoding is pure (`decodeWorld`) so it can be tested without a network.
 *
 * Pack format (see pipeline/bake/pack.py): named little-endian typed arrays at 4-byte aligned offsets.
 * Height grids use "pred16": planar-predictor residuals, zigzag-mapped, split into low/high byte planes.
 */
import type {
  Building, BuildingZone, BusStop, Creek, Crossing, Details, Entrance, Facade, FlatsType, GroundDetail, GroundTile, HeightGrid, HouseStyleId, LoadWorld, MeshChunk, PathLine, Place,
  FacadeLook, Points, Pond, RoadControl, RoadEdge, RoadNode, RoofKindId, RoofUnit, ShopCategory, Shops, StoreStyle, Traffic, Trees, Understorey, World, WorldMeta, XZ, MatId, RoofId,
} from './types';
import { fillPits } from './pits';
import { terraceHeights } from './terraces';

type ArrayType = 'u8' | 'i8' | 'u16' | 'i16' | 'u32' | 'f32';
export interface ArrayDesc { type: ArrayType; offset: number; length: number }
export interface PackDesc { file: string; bytes: number; arrays: Record<string, ArrayDesc> }
export interface GridDesc {
  x0: number; z0: number; cell: number; nx: number; nz: number;
  pack: string; lo: string; hi: string; base: number; step: number;
}
export interface ShellDesc {
  min: [number, number, number]; max: [number, number, number]; vertices: number; indices: number; uStep: number;
  position: string; normal: string; u: string; part: string; bid: string; index: string;
  /** u8 per vertex: zone of the building (optional). */
  zone?: string;
  /** u16 per vertex: roof tint (optional). */
  tint?: string;
}
/** [roof, eave, top, flags (1 blank, 2 open), lo, mat, wallColor, rings in cm from the building's centre]. */
export type ZoneJson = [number, number, number, number, number | null, number | null, number | null, number[][]];
export interface BuildingJson {
  index: number; id: string; name?: string; mat: number; roof: number; roofColor: number; wallColor: number;
  base: number; eave: number; top: number; levels: number; footprint: XZ[]; holes: XZ[][]; center: XZ;
  /** Roof covering (RoofKindId), and index into the file's "looks". */
  rk?: number; look?: number; ws?: number; ft?: FlatsType; pt?: string; hs?: HouseStyleId; yr?: number;
  zones?: ZoneJson[]; floor?: number;
}
/** world.json "traffic": counts and small lists; the big arrays live in its pack (see pipeline/bake/world.py). */
export interface TrafficJson {
  pack: string;
  /** Heights in the pack are centimetres above this. */
  yBase: number;
  nodes: number;
  edges: number;
  points: number;
  crossings: number;
  /** Street names; edge name index n refers to names[n - 1] (0 = unnamed). */
  names: string[];
  busStops: BusStop[];
  busRoutes: { ref: string; edges: number[]; reversed: (0 | 1)[]; stops: number[]; trips?: number[] }[];
  ped: { nodes: number; edges: number };
  entrances: number;
  /**
   * [road node, edge, control]: the approaches OSM marks with a stop / give-way sign (so two-way and all-way
   * stops can be told apart). Not part of the Traffic contract yet, so it is not decoded.
   */
  approaches?: [number, number, 'stop' | 'yield'][];
}
/** world.json "shops" (pipeline/bake/shops.py). */
export interface ShopsJson {
  /** units: [s0, s1, 1 empty | 2 lobby | 3 quiet | 4 wall]. */
  fronts: { b: number; a: XZ; c: XZ; n: XZ; street: string; units?: [number, number, number][]; style?: StoreStyle }[];
  facades?: (Pick<Facade, 'a' | 'c' | 'n'> & Partial<Pick<Facade, 'boxes' | 'fine' | 'quads' | 'polys' | 'signs'>> & { b: number; clear?: number })[];
  list: {
    name: string; cat: ShopCategory; f: number; s0: number; s1: number; bg: number; fg: number; key: number;
    aw?: number; awn?: 1; brand?: 1; hours?: ([number, number] | 0)[]; seats?: 1;
  }[];
}

const UNIT_KINDS = ['empty', 'lobby', 'quiet', 'wall'] as const;

/** Decodes world.json "shops"; fronts on buildings that are not in the table are dropped with their shops. */
export function decodeShops(j: ShopsJson, buildingCount: number): Shops {
  const remap = new Int32Array(j.fronts.length).fill(-1);
  const fronts: Shops['fronts'] = [];
  j.fronts.forEach((f, i) => {
    if (!(f.b >= 0 && f.b < buildingCount)) return;
    remap[i] = fronts.length;
    fronts.push({
      building: f.b, a: f.a, c: f.c, n: f.n, street: f.street,
      ...(f.units ? { units: f.units.map(([s0, s1, k]) => ({ s0, s1, kind: UNIT_KINDS[k - 1] ?? 'quiet' })) } : {}),
      ...(f.style ? { style: f.style } : {}),
    });
  });
  const list: Shops['list'] = [];
  for (const s of j.list) {
    const front = remap[s.f] ?? -1;
    if (front < 0 || !(s.s1 > s.s0)) continue;
    list.push({
      name: s.name, cat: s.cat, front, s0: s.s0, s1: s.s1, bg: s.bg, fg: s.fg, key: s.key, brand: s.brand === 1,
      seats: s.seats === 1,
      ...(s.aw !== undefined ? { awning: s.aw } : {}),
      ...(s.awn ? { awningSeen: true } : {}),
      ...(s.hours ? { hours: s.hours.map((h) => (h === 0 ? null : h)) } : {}),
    });
  }
  const facades = (j.facades ?? []).filter((f) => f.b >= 0 && f.b < buildingCount)
    .map(({ b, clear, ...f }): Facade => ({ boxes: [], fine: [], quads: [], polys: [], signs: [], ...f, ...(clear ? { clear: true } : {}), building: b }));
  return { fronts, list, ...(facades.length ? { facades } : {}) };
}

export interface WorldFile {
  format: number;
  meta: WorldMeta;
  terrain: GridDesc;
  outer: GridDesc;
  ground: GroundTile[];
  groundDetail?: GroundDetail;
  buildings: BuildingJson[];
  /** Curated facades, shared by index. */
  looks?: FacadeLook[];
  /** [0xRRGGBB, RoofKindId] per roof tint. */
  roofTints?: [number, number][];
  shells: { pack: string; chunks: ShellDesc[] };
  /** 8 integers per unit: building, x, y, z, along, height, across (dm), yaw (hundredths of a radian). */
  units?: number[];
  trees: { pack: string; count: number; x0: number; x1: number; z0: number; z1: number; yBase: number; under?: Omit<Understorey, 'height'> };
  points: Points;
  creeks: (Creek & { name?: string })[];
  ponds: (Pond & { name?: string })[];
  paths: PathLine[];
  places: Place[];
  traffic?: TrafficJson;
  details?: Details;
  shops?: ShopsJson;
  packs: Record<string, PackDesc>;
  files: { path: string; bytes: number }[];
}

const CTORS = {
  u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, f32: Float32Array,
} as const;

/** A typed view of one array in a decompressed pack. */
export function view(buf: ArrayBuffer, d: ArrayDesc) {
  return new CTORS[d.type](buf, d.offset, d.length);
}

function arr(packs: Record<string, ArrayBuffer>, json: WorldFile, pack: string, name: string) {
  const p = json.packs[pack];
  const d = p?.arrays[name];
  const buf = packs[pack];
  if (!d || !buf) throw new Error(`world data: missing array ${pack}.${name}`);
  return view(buf, d);
}

/** Inverse of pipeline pack.encode_grid ("pred16"). */
export function decodeGrid(lo: Uint8Array, hi: Uint8Array, nx: number, nz: number, base: number, step: number): Float32Array {
  const out = new Float32Array(nx * nz);
  let prev = new Uint16Array(nx);
  let cur = new Uint16Array(nx);
  for (let iz = 0; iz < nz; iz++) {
    const row = iz * nx;
    for (let ix = 0; ix < nx; ix++) {
      const zz = lo[row + ix] | (hi[row + ix] << 8);
      const r = (zz >>> 1) ^ -(zz & 1);
      let q: number;
      if (iz === 0) q = ix === 0 ? r : r + cur[ix - 1];
      else q = ix === 0 ? r + prev[0] : r + cur[ix - 1] + prev[ix] - prev[ix - 1];
      cur[ix] = q & 0xffff; // Uint16Array store wraps like the encoder
      out[row + ix] = base + cur[ix] * step;
    }
    const t = prev; prev = cur; cur = t;
  }
  return out;
}

/** Bilinear height on a grid, NaN outside it or where data is NaN. */
export function sampleHeight(g: HeightGrid, x: number, z: number): number {
  const fx = (x - g.x0) / g.cell, fz = (z - g.z0) / g.cell;
  if (!(fx >= 0 && fz >= 0 && fx <= g.nx - 1 && fz <= g.nz - 1)) return NaN;
  const ix = Math.min(Math.floor(fx), g.nx - 2), iz = Math.min(Math.floor(fz), g.nz - 2);
  const tx = fx - ix, tz = fz - iz;
  const d = g.data, i = iz * g.nx + ix;
  const a = d[i] * (1 - tx) + d[i + 1] * tx;
  const b = d[i + g.nx] * (1 - tx) + d[i + g.nx + 1] * tx;
  return a * (1 - tz) + b * tz;
}

function grid(packs: Record<string, ArrayBuffer>, json: WorldFile, g: GridDesc): HeightGrid {
  const lo = arr(packs, json, g.pack, g.lo) as Uint8Array;
  const hi = arr(packs, json, g.pack, g.hi) as Uint8Array;
  return { x0: g.x0, z0: g.z0, cell: g.cell, nx: g.nx, nz: g.nz, data: decodeGrid(lo, hi, g.nx, g.nz, g.base, g.step) };
}

function shells(packs: Record<string, ArrayBuffer>, json: WorldFile, buildings: Building[]): MeshChunk[] {
  const out: MeshChunk[] = [];
  for (const c of json.shells.chunks) {
    const get = (n: string) => arr(packs, json, json.shells.pack, n);
    const q = get(c.position) as Uint16Array;
    const n8 = get(c.normal) as Int8Array;
    const u16 = get(c.u) as Uint16Array;
    const part = new Uint8Array(get(c.part) as Uint8Array);
    const bid = new Uint16Array(get(c.bid) as Uint16Array);
    const zone = c.zone ? new Uint8Array(get(c.zone) as Uint8Array) : undefined;
    const idx = get(c.index);
    const nv = c.vertices;
    const position = new Float32Array(nv * 3);
    const normal = new Float32Array(nv * 3);
    const uv = new Float32Array(nv * 2);
    const mat = new Uint8Array(nv);
    const k = [0, 1, 2].map((i) => (c.max[i] - c.min[i]) / 65535);
    for (let v = 0; v < nv; v++) {
      const x = c.min[0] + q[v * 3] * k[0];
      const y = c.min[1] + q[v * 3 + 1] * k[1];
      const z = c.min[2] + q[v * 3 + 2] * k[2];
      position[v * 3] = x; position[v * 3 + 1] = y; position[v * 3 + 2] = z;
      let nx = n8[v * 3] / 127, ny = n8[v * 3 + 1] / 127, nz = n8[v * 3 + 2] / 127;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      normal[v * 3] = nx; normal[v * 3 + 1] = ny; normal[v * 3 + 2] = nz;
      const b = buildings[bid[v]];
      mat[v] = b ? b.zones?.[zone?.[v] ?? 0]?.mat ?? b.mat : 6;
      if (part[v] === 0) {
        uv[v * 2] = u16[v] * c.uStep;
        uv[v * 2 + 1] = y - (b ? b.base : 0);
      } else {
        uv[v * 2] = x;
        uv[v * 2 + 1] = z;
      }
    }
    out.push({
      min: [c.min[0], c.min[1], c.min[2]], max: [c.max[0], c.max[1], c.max[2]], position, normal, uv, mat, part, bid,
      index: idx instanceof Uint32Array ? new Uint32Array(idx) : Uint32Array.from(idx as Uint16Array),
      ...(zone ? { zone } : {}),
      ...(c.tint ? { tint: new Uint16Array(get(c.tint) as Uint16Array) } : {}),
    });
  }
  return out;
}

function trees(packs: Record<string, ArrayBuffer>, json: WorldFile): Trees {
  const t = json.trees;
  const get = (n: string) => arr(packs, json, t.pack, n);
  const n = t.count;
  const qx = get('x') as Uint16Array, qz = get('z') as Uint16Array, qy = get('y') as Uint16Array;
  const qh = get('height') as Uint16Array, qr = get('radius') as Uint8Array;
  const out: Trees = {
    count: n, x: new Float32Array(n), z: new Float32Array(n), y: new Float32Array(n),
    height: new Float32Array(n), radius: new Float32Array(n), species: new Uint8Array(get('species') as Uint8Array),
  };
  const kx = (t.x1 - t.x0) / 65535, kz = (t.z1 - t.z0) / 65535;
  for (let i = 0; i < n; i++) {
    out.x[i] = t.x0 + qx[i] * kx;
    out.z[i] = t.z0 + qz[i] * kz;
    out.y[i] = t.yBase + qy[i] / 100;
    out.height[i] = qh[i] / 100;
    out.radius[i] = qr[i] / 10;
  }
  if (t.under) out.under = { ...t.under, height: new Uint8Array(get('under') as Uint8Array) };
  return out;
}

const CONTROLS: readonly RoadControl[] = ['none', 'signal', 'stop', 'yield'];
const ROAD_KINDS: readonly RoadEdge['kind'][] = ['major', 'road', 'service'];
const CROSSING_PAINT: readonly Crossing['paint'][] = [undefined, 'none', 'lines', 'bars', 'ladder'];

/** Road graph, crossings, bus lines, walking graph and doors (quantised in the pack: decimetres, cm heights). */
function traffic(packs: Record<string, ArrayBuffer>, json: WorldFile, t: TrafficJson): Traffic {
  const get = (n: string) => arr(packs, json, t.pack, n);
  const rnX = get('rnX') as Int16Array, rnZ = get('rnZ') as Int16Array, rnY = get('rnY') as Uint16Array;
  const rnC = get('rnC') as Uint8Array;
  const nodes: RoadNode[] = [];
  for (let i = 0; i < t.nodes; i++) {
    nodes.push({ x: rnX[i] / 10, z: rnZ[i] / 10, y: t.yBase + rnY[i] / 100, control: CONTROLS[rnC[i]] ?? 'none' });
  }
  const reA = get('reA') as Uint32Array, reB = get('reB') as Uint32Array, reP = get('reP') as Uint32Array;
  const rpX = get('rpX') as Int16Array, rpZ = get('rpZ') as Int16Array;
  const reL = get('reL') as Uint8Array, reS = get('reS') as Uint8Array, reK = get('reK') as Uint8Array;
  const reW = get('reW') as Uint16Array, reN = get('reN') as Uint16Array, reF = get('reF') as Uint8Array;
  const edges: RoadEdge[] = [];
  for (let i = 0; i < t.edges; i++) {
    const points: XZ[] = [];
    for (let k = reP[i]; k < reP[i + 1]; k++) points.push([rpX[k] / 10, rpZ[k] / 10]);
    const name = reN[i] ? t.names[reN[i] - 1] : undefined;
    edges.push({
      a: reA[i], b: reB[i], points, lanesAB: reL[i] & 15, lanesBA: reL[i] >> 4, speed: reS[i] / 10,
      kind: ROAD_KINDS[reK[i]] ?? 'road', width: reW[i] / 100, ...(name ? { name } : {}),
      parkingAB: (reF[i] & 1) !== 0, parkingBA: (reF[i] & 2) !== 0,
    });
  }
  const cX = get('cX') as Int16Array, cZ = get('cZ') as Int16Array, cE = get('cE') as Uint32Array;
  const cT = get('cT') as Uint16Array, cS = get('cS') as Uint8Array, cW = get('cW') as Uint8Array;
  const crossings: Crossing[] = [];
  for (let i = 0; i < t.crossings; i++) {
    const paint = CROSSING_PAINT[cS[i] >> 1];
    crossings.push({ x: cX[i] / 10, z: cZ[i] / 10, edge: cE[i], t: cT[i] / 65535, signal: (cS[i] & 1) === 1, width: cW[i] / 10, ...(paint ? { paint } : {}) });
  }
  const pnX = get('pnX') as Int16Array, pnZ = get('pnZ') as Int16Array, pnY = get('pnY') as Uint16Array;
  const pn = new Float32Array(t.ped.nodes * 3);
  for (let i = 0; i < t.ped.nodes; i++) {
    pn[i * 3] = pnX[i] / 10;
    pn[i * 3 + 1] = t.yBase + pnY[i] / 100;
    pn[i * 3 + 2] = pnZ[i] / 10;
  }
  // edges are stored sorted by first node, as (delta of the first node, second minus first)
  const peA = get('peA') as Uint32Array, peD = get('peD') as Uint32Array;
  const pe = new Uint32Array(t.ped.edges * 2);
  let a = 0;
  for (let i = 0; i < t.ped.edges; i++) {
    a += peA[i];
    pe[i * 2] = a;
    pe[i * 2 + 1] = a + peD[i];
  }
  const enX = get('enX') as Int16Array, enZ = get('enZ') as Int16Array, enB = get('enB') as Uint16Array;
  const enY = get('enY') as Int16Array, enM = get('enM') as Uint8Array;
  const entrances: Entrance[] = [];
  for (let i = 0; i < t.entrances; i++) {
    entrances.push({ x: enX[i] / 10, z: enZ[i] / 10, building: enB[i], yaw: enY[i] / 10000, main: enM[i] === 1 });
  }
  return {
    nodes, edges, crossings,
    approaches: (t.approaches ?? []).map(([node, edge, control]) => ({ node, edge, control })),
    busStops: t.busStops.map((s) => ({ ...s })),
    busRoutes: t.busRoutes.map((r) => ({
      ref: r.ref, edges: r.edges.slice(), reversed: r.reversed.map((v) => v === 1), stops: r.stops.slice(),
      ...(r.trips ? { trips: r.trips.slice() } : {}),
    })),
    ped: { nodes: pn, edges: pe, kind: new Uint8Array(get('peK') as Uint8Array) },
    entrances,
  };
}

/** Resolves a data-relative path against the data base folder (absolute or page-relative). */
export function resolveUrl(base: string, path: string): string {
  const b = base.endsWith('/') ? base : `${base}/`;
  const page = (globalThis as { location?: { href?: string } }).location?.href;
  try {
    return new URL(path, page ? new URL(b, page) : new URL(b)).href;
  } catch {
    return b + path;
  }
}

function decodeZone(z: ZoneJson, center: XZ): BuildingZone {
  const ring = (r: number[]): XZ[] => {
    const out: XZ[] = [];
    for (let i = 0; i + 1 < r.length; i += 2) out.push([center[0] + r[i] / 100, center[1] + r[i + 1] / 100]);
    return out;
  };
  const [roof, eave, top, flags, lo, mat, wallColor, rings] = z;
  return {
    roof: roof as RoofId, eave, top, ring: ring(rings[0]), holes: rings.slice(1).map(ring),
    ...(flags & 1 ? { blank: true } : {}), ...(flags & 2 ? { open: true } : {}),
    ...(lo !== null ? { lo } : {}), ...(mat !== null ? { mat: mat as MatId } : {}), ...(wallColor !== null ? { wallColor } : {}),
  };
}

function roofUnits(v: number[]): RoofUnit[] {
  const out: RoofUnit[] = [];
  for (let i = 0; i + 7 < v.length; i += 8) {
    out.push({ building: v[i], x: v[i + 1] / 10, y: v[i + 2] / 10, z: v[i + 3] / 10, sx: v[i + 4] / 10, sy: v[i + 5] / 10, sz: v[i + 6] / 10, yaw: v[i + 7] / 100 });
  }
  return out;
}

/** Pure decode of world.json + decompressed packs into the World contract. */
export function decodeWorld(json: WorldFile, packs: Record<string, ArrayBuffer>, base = ''): World {
  if (json.format !== 1) throw new Error(`world data: unsupported format ${json.format}`);
  const terrain = grid(packs, json, json.terrain);
  // Lidar pits (vaults, light wells) drew as dark square holes in paths.
  fillPits(terrain.data, terrain.nx, terrain.nz);
  const outer = grid(packs, json, json.outer);
  const buildings: Building[] = json.buildings.map((b) => ({
    index: b.index, id: b.id, ...(b.name ? { name: b.name } : {}),
    mat: b.mat as MatId, roof: b.roof as RoofId, roofColor: b.roofColor, wallColor: b.wallColor,
    base: b.base, eave: b.eave, top: b.top, levels: b.levels,
    footprint: b.footprint, holes: b.holes, center: b.center,
    ...(b.zones ? { zones: b.zones.map((z) => decodeZone(z, b.center)) } : {}),
    ...(b.floor !== undefined ? { floor: b.floor } : {}),
    ...(b.rk !== undefined ? { roofKind: b.rk as RoofKindId } : {}),
    ...(b.look !== undefined && json.looks?.[b.look] ? { look: json.looks[b.look] } : {}),
    ...(b.ws ? { wallSeen: true } : {}),
    ...(b.ft ? { flats: b.ft } : {}),
    ...(b.pt ? { flatsParts: b.pt } : {}),
    ...(b.hs ? { house: b.hs } : {}),
    ...(b.yr ? { year: b.yr } : {}),
  }));
  const ground: GroundTile[] = json.ground.map((g) => ({ ...g, url: resolveUrl(base, g.url), ...(g.surface ? { surface: resolveUrl(base, g.surface) } : {}) }));
  const gd = json.groundDetail;
  const terraceAt = gd?.terraces ? terraceHeights(gd.terraces) : null;
  const world: World = {
    meta: json.meta,
    terrain,
    outer,
    ground,
    ...(gd ? { groundDetail: { ...gd, tint: { ...gd.tint, url: resolveUrl(base, gd.tint.url) } } } : {}),
    buildings,
    ...(json.roofTints ? { roofTints: json.roofTints.map(([color, kind]) => ({ color, kind: kind as RoofKindId })) } : {}),
    shells: shells(packs, json, buildings),
    ...(json.units ? { roofUnits: roofUnits(json.units) } : {}),
    trees: trees(packs, json),
    points: json.points,
    creeks: json.creeks,
    ponds: json.ponds,
    paths: json.paths,
    places: json.places,
    ...(json.traffic ? { traffic: traffic(packs, json, json.traffic) } : {}),
    ...(json.details ? { details: json.details } : {}),
    ...(json.shops ? { shops: decodeShops(json.shops, buildings.length) } : {}),
    heightAt(x: number, z: number): number {
      const h = sampleHeight(terrain, x, z);
      if (!Number.isNaN(h)) return terraceAt ? Math.max(h, terraceAt(x, z)) : h;
      const o = sampleHeight(outer, x, z);
      return Number.isNaN(o) ? 0 : o;
    },
  };
  return world;
}

/**
 * Inflates a gzip pack. Returns the bytes unchanged when they are not gzip: some servers (e.g. Vite's dev
 * server) send `.gz` files with `Content-Encoding: gzip`, so the browser has already inflated them.
 */
export async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buf;
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

async function fetchBytes(url: string, onChunk: (n: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`world data: ${url} returned ${res.status}`);
  if (!res.body) {
    const b = await res.arrayBuffer();
    onChunk(b.byteLength);
    return b;
  }
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    total += value.byteLength;
    onChunk(value.byteLength);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.byteLength; }
  return out.buffer;
}

/**
 * Fetches world.json and the packs under `base` (e.g. "./data/"), reporting progress 0 -> 1 by bytes
 * (world.json counts as a small fixed slice; the rest is the packs' compressed bytes).
 */
export const loadWorld: LoadWorld = async (base, onProgress) => {
  let last = 0;
  const report = (f: number) => {
    const v = Math.min(1, Math.max(last, f));
    if (v !== last || f === 0) { last = v; onProgress?.(v); }
  };
  report(0);
  const jsonBuf = await fetchBytes(resolveUrl(base, 'world.json'), () => {});
  const json = JSON.parse(new TextDecoder().decode(jsonBuf)) as WorldFile;
  const JSON_SLICE = 0.04, DECODE_SLICE = 0.04;
  report(JSON_SLICE);
  const entries = Object.entries(json.packs);
  const total = entries.reduce((s, [, p]) => s + p.bytes, 0) || 1;
  let loaded = 0;
  const raw = await Promise.all(entries.map(([, p]) => fetchBytes(resolveUrl(base, p.file), (n) => {
    loaded += n;
    report(JSON_SLICE + (1 - JSON_SLICE - DECODE_SLICE) * Math.min(1, loaded / total));
  })));
  const packs: Record<string, ArrayBuffer> = {};
  const inflated = await Promise.all(raw.map((b) => gunzip(b)));
  entries.forEach(([name], i) => { packs[name] = inflated[i]; });
  report(1 - DECODE_SLICE);
  const world = decodeWorld(json, packs, base);
  report(1);
  return world;
};
