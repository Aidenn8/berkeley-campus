/**
 * The people simulation: walkers and cyclists near the player, in plain typed arrays (no three.js), so it
 * runs in tests and costs little per frame.
 *
 * - Walkers route on the walking graph between doors, busy places and the edge of the simulated area
 *   (shortest paths, cached), 1.1–1.6 m/s, keeping a little to the right, with light local avoidance
 *   (personal space, sidestepping oncoming people to the right, following or overtaking slower ones,
 *   static posts and trunks). They stay inside each path's corridor, so the only way onto a road is a
 *   crossing; at a signalised crossing they wait for the walk signal, elsewhere until no vehicle is coming,
 *   and count themselves in shared.crossingUse while stepping onto or walking over it.
 * - Small groups stand chatting on plazas; some people sit on benches.
 * - Cyclists ride cycleways and paths where cycling is allowed, and the kerb lane of nearby roads (obeying
 *   lights and stopping for people on crossings), slowing down near crowds.
 * - Population follows the clock (schedule.ts): at the class change, doors of academic buildings pour people
 *   out. People appear and vanish only out of view (or inside a door), within ~300 m of the player.
 * - The player: people step aside and glance at them; one the player runs into staggers back a step and
 *   carries on.
 * - Scooter Chaos (only while `chaos` is set): a bump knocks the person down in a slapstick tumble scaled by the
 *   speed (knock.ts), flying people bowl over the ones they land on, bystanders jump aside, point and shout,
 *   groups scatter; everyone gets back up within a few seconds and walks on.
 */
import type { Crossing, RoadEdge, RoadNode, Shop, World } from '../../data/types';
import type { TrafficShared } from '../types';
import { EK, PathCache, RoadIndex, buildWalkGraph, inPlace, lastExpanded, pointInRing, type WalkGraph } from './graph';
import { Footing } from './footing';
import { mulberry32, range, type Rng } from './rng';
import { capacityFor, crowdFraction, doorSurge, isWeekend, ZONE, ZONES, ZONE_DENSITY, zoneActivity } from './schedule';
import { institutional } from '../../world/houses';
import { shopOpen } from '../../world/shopfronts';
import { STYLE, randomAppearance } from './appearance';
import { cycleRate } from './anim';
import { edgeLayout } from '../lanes';
import { KP, LIGHT, MAX_KNOCK, knockAt, knockLength, knockMotion, launchSpeed, onlookerWord, shoutFor, type KnockSample } from './knock';

export const ST = { walk: 0, wait: 1, chat: 2, sit: 3, stagger: 4, knock: 5 } as const;
export const KIND = { walker: 0, pathBike: 1, roadBike: 2 } as const;
const END = { node: 0, door: 1, bench: 2 } as const;
/** Route segment kind for road (kerb lane) segments. */
const SEG_ROAD = 7;
const STOP = { signal: 0, stop: 1, crossing: 2 } as const;

interface StopPoint { s: number; kind: number; node: number; edge: number; crossing: number }

interface Route {
  n: number;
  px: Float32Array; pz: Float32Array;
  /** Node height, NaN where the ground is used. */
  py: Float32Array;
  /** Per segment. */
  ux: Float32Array; uz: Float32Array; len: Float32Array; kind: Uint8Array; cross: Int32Array; lat: Float32Array;
  /** Arc length at each point. */
  cum: Float32Array;
  end: number;
  endRef: number;
  /** Graph node at the end (or -1). */
  endNode: number;
  /** Road cyclists: lights, stop signs and crossings along the way. */
  stops: StopPoint[];
  /** Zone the walk starts in (ZONE.*). */
  zone?: number;
  /** Starts inside a door (the first segment goes through the wall). */
  doorStart: boolean;
  /** Per segment: a road kerb is within a few metres (the last road check runs only there). */
  nearRoad: Uint8Array;
}

export interface PlayerInput {
  x: number;
  z: number;
  vx: number;
  vz: number;
  onBike: boolean;
}

export interface StepContext {
  /** Seconds since the last step (clamped to 0.1). */
  dt: number;
  /** Berkeley local hour, [0, 24). */
  hours: number;
  /** Berkeley weekday, 0 = Sunday. */
  weekday: number;
  player: PlayerInput;
  /** Whether a point would be seen by the camera (spawns and despawns happen only where it is false). */
  inView: (x: number, y: number, z: number) => boolean;
  /**
   * A camera standing on its own near the ground (title flyover, photo mode): people walk round it with this
   * berth (m) instead of through the lens. Absent or null: the camera follows the player.
   */
  camera?: { x: number; z: number; r: number } | null;
  /**
   * The view cut to somewhere else this frame (a teleport, a scripted camera's cut): the crowd starts over round
   * the new spot at once, as on a fresh load.
   */
  cut?: boolean;
}

/** Solid props and buildings (the engine's physics world): club tables, bins, kiosks, hedges, walls. */
export interface SolidWorld {
  /** True when a vertical capsule with feet at y overlaps no collider. */
  capsuleFree(x: number, y: number, z: number, radius?: number, height?: number): boolean;
  /** Pushes a capsule horizontally out of blocking colliders; returns true if it moved. */
  pushOut(pos: { x: number; y: number; z: number }, radius: number, height: number): boolean;
  /** Highest walked surface (ground, decks, terraces, stairs) at or below yFrom. Absent: the bare ground. */
  groundAt?(x: number, z: number, yFrom: number): number;
}

/** The vehicle simulation, when it is running: road cyclists brake behind cars and buses and keep out of them. */
export interface VehicleWorld {
  /** Push that moves a circle out of any vehicle (moving or parked); false when it overlaps none. */
  pushOut(x: number, y: number, z: number, r: number, out: { x: number; z: number }): boolean;
}

/** Something Scooter Chaos scores or shows, written by the simulation while `chaos` is set. */
export interface ChaosEvent {
  /** hit: someone was knocked down; nearMiss: shaved past someone at speed; shout: a word over someone's head. */
  type: 'hit' | 'nearMiss' | 'shout';
  x: number;
  y: number;
  z: number;
  /** Person id (stable while they are simulated). */
  id: number;
  /** hit: 0..1. */
  sev: number;
  /** hit: 0 = the player hit them, n = bowled over by someone flying (n pins down the chain). */
  chain: number;
  /** hit: the player was in the air. */
  air: boolean;
  /** hit: people within 4 m. */
  crowd: number;
  /** hit: a cyclist. */
  bike: boolean;
  /** shout: what they say; onlooker: a bystander rather than the person knocked down. */
  word?: string;
  onlooker?: boolean;
}

/** Scooter Chaos's hold on the crowd. Null (the default) leaves the simulation exactly as in normal play. */
export interface ChaosLink {
  /** Collision radius of the rider and scooter, m. */
  radius: number;
  /** The rider is in the air this step. */
  air: boolean;
  /** Weekday to simulate (a busy weekday), or null for the real one. */
  weekday: number | null;
  /** Filled by the simulation each step; the game drains it. */
  events: ChaosEvent[];
}

export interface PeopleOptions {
  seed?: number;
  /** Tier density, 0..1 (scales the crowd cap). */
  density?: number;
  /** Fill to the target at once on the first step (default true). */
  warm?: boolean;
  /** Manage the population (spawn and despawn by the schedule); false for scripted tests. */
  auto?: boolean;
  /**
   * Size the crowd by the walkways round the player and the kind of place (default true); false keeps the
   * schedule's share of the cap wherever the player is (small test worlds).
   */
  placeDensity?: boolean;
}

/**
 * An open paved area or lawn people cross in every direction (Sproul Plaza, Lower Sproul, the glades): its crowd
 * is sized by area rather than by walkway length, and people crossing it pick their own line across the width.
 */
interface Plaza {
  ring: readonly (readonly [number, number])[];
  x0: number; x1: number; z0: number; z1: number;
  /** People per square metre at a full weekday hour (the class change goes above). */
  density: number;
  /** Standing / passing points on a 3 m grid inside (off roads and clear of trunks and posts). */
  sx: Float32Array; sz: Float32Array;
  /** Square metres each sample stands for. */
  cell: number;
  /** Samples checked against the engine's colliders (props, walls) once they are known. */
  solidChecked: boolean;
  /** Samples within TARGET_R / NEAR_RING of the focus (refreshLocal). */
  reach: number; reachNear: number;
  /** People inside right now (manage). */
  have: number;
}

/** Plazas by name: people per square metre at a full hour. */
const PLAZAS: readonly [RegExp, number][] = [
  [/^sproul plaza/i, 0.024], [/^lower sproul/i, 0.01], [/^memorial glade/i, 0.0045], [/^faculty glade/i, 0.003],
];

interface Group { x: number; z: number; r: number; size: number; until: number; speaker: number; nextTalk: number }
/** A standing spot: on a plaza or glade, or outside a shop (`shop` index, used only while it is open). */
interface Anchor { x: number; z: number; w: number; shop: number }

const LOOK_AHEAD = 1.5;
/** Scooter Chaos: deepest bowling chain (pins knocked by someone who was knocked...). */
const MAX_CHAIN = 4;
const RADIUS = 300;
const INNER = 150;
/** The crowd target counts the walkways within this distance of the player (or the camera's focus). */
const TARGET_R = 130;
/** People beyond this distance don't count toward the target (they are on their way out). */
const NEAR_R = TARGET_R + 50;
/** Inner ring: the crowd within this distance of the focus is kept in proportion too (what the camera sees). */
const NEAR_RING = 60;
const SEP = 0.56;
/** Seconds stalled before someone squeezes past the people in the way. */
const GHOST = 6;
const TAU = Math.PI * 2;

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** Math.hypot is slow in V8; two arguments are all we need. */
const hyp = (a: number, b: number) => Math.sqrt(a * a + b * b);
const wrapAngle = (a: number) => a - TAU * Math.floor((a + Math.PI) / TAU);

function hash2(cx: number, cz: number): number {
  return (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) & 4095;
}
function hashOb(cx: number, cz: number): number {
  return (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) & 65535;
}

export class PeopleSim {
  readonly graph: WalkGraph;
  readonly cache: PathCache;
  readonly roads: RoadIndex;
  readonly cap = 420;
  n = 0;
  time = 0;
  readonly stats = {
    spawnDoor: 0, spawnEdge: 0, spawnGroup: 0, spawnSit: 0, spawnBike: 0, spawnWarm: 0, despawn: 0,
    lastSpawnInViewNotDoor: 0, searches: 0, waiting: 0, target: 0, spawnPlaza: 0, near: 0, nearWant: 0,
  };

  // Per-agent state (structure of arrays).
  readonly x: Float32Array; readonly z: Float32Array; readonly y: Float32Array;
  readonly vx: Float32Array; readonly vz: Float32Array; readonly yaw: Float32Array;
  readonly speed: Float32Array; readonly pref: Float32Array; readonly lat: Float32Array;
  readonly dodge: Float32Array; readonly dodgeT: Float32Array; readonly timer: Float32Array;
  readonly phase: Float32Array; readonly headYaw: Float32Array; readonly lookT: Float32Array;
  readonly stagT: Float32Array; readonly stagVX: Float32Array; readonly stagVZ: Float32Array;
  readonly sitK: Float32Array; readonly talk: Float32Array; readonly crank: Float32Array; readonly wheel: Float32Array;
  readonly lean: Float32Array; readonly seed: Float32Array; readonly leaveAt: Float32Array; readonly gAngle: Float32Array;
  /** Seconds stalled on a crossing; past a few, the person squeezes through (nobody is left standing in a road). */
  readonly stuck: Float32Array;
  /** Sidestep around a solid prop seen ahead (club tables, bins, kiosks). */
  readonly cdodge: Float32Array;
  /** Road cyclists: speed cap from a vehicle ahead (-1: none). */
  readonly vcap: Float32Array;
  /** Height the feet are heading for: y follows it at a person's pace up and down steps. */
  readonly foot: Float32Array;
  private solidWorld: SolidWorld | null = null;
  /** Heights of what people walk on (with the engine's colliders); null: the bare ground. */
  private footing: Footing | null = null;
  /** The engine's colliders, when running in the game (props and buildings people walk around). */
  get solids(): SolidWorld | null { return this.solidWorld; }
  set solids(s: SolidWorld | null) {
    this.solidWorld = s;
    const at = s?.groundAt;
    this.footing = at ? new Footing(this.graph, this.heightAt, (x, z, y) => at.call(s, x, z, y)) : null;
  }
  /** The vehicles (cars, buses, parked cars), when running in the game. */
  vehicles: VehicleWorld | null = null;
  /** Scooter Chaos: knockdowns instead of the gentle stagger, and events for the score. */
  chaos: ChaosLink | null = null;
  // Knockdowns (Scooter Chaos): seconds since the hit, severity, spin start, chain depth, launch velocity,
  // where a cyclist's bike lies, cooldowns, said-something flag, a bystander's pointing, total time knocked.
  readonly kT: Float32Array; readonly kSev: Float32Array; readonly kSpin: Float32Array; readonly kChain: Float32Array;
  readonly kVX: Float32Array; readonly kVZ: Float32Array; readonly kbX: Float32Array; readonly kbZ: Float32Array;
  readonly kbYaw: Float32Array; readonly kCool: Float32Array; readonly nmCool: Float32Array; readonly kSaid: Float32Array;
  readonly pointT: Float32Array; readonly kAge: Float32Array;
  private readonly ks: KnockSample = { phase: KP.done, u: 1, t: 0 };
  private readonly vpush = { x: 0, z: 0 };
  private frame = 0;
  private readonly probe = { x: 0, y: 0, z: 0 };
  readonly state: Uint8Array; readonly kind: Uint8Array; readonly prevState: Uint8Array;
  /** Zone a walker set out from (ZONE.*): the crowd is kept in proportion to each zone's walkways. */
  readonly home: Uint8Array;
  readonly seg: Int32Array; readonly cleared: Int32Array; readonly xing: Int32Array; readonly group: Int32Array;
  readonly seat: Int32Array; readonly id: Int32Array; readonly gSlot: Int32Array;
  // Appearance.
  readonly cSkin: Float32Array; readonly cHair: Float32Array; readonly cTop: Float32Array; readonly cBottom: Float32Array;
  readonly cShoes: Float32Array; readonly cPack: Float32Array; readonly style: Float32Array;
  readonly height: Float32Array; readonly build: Float32Array; readonly cBike: Float32Array;
  readonly routes: (Route | null)[];

  private readonly f32: Float32Array[];
  private readonly i32: Int32Array[];
  private readonly u8: Uint8Array[];
  private rng: Rng;
  private density: number;
  private readonly warm: boolean;
  private readonly auto: boolean;
  private readonly placeDensity: boolean;
  private warmed = false;
  private nextId = 1;
  private spawnAcc = 0;
  private warmRoutes: Route[] = [];
  private recycleAcc = 0;
  private seen = 0;
  private removeAcc = 0;
  private searchesThisStep = 0;
  private expandThisStep = 0;
  private readonly crossings: readonly Crossing[];
  private readonly heightAt: (x: number, z: number) => number;
  // Neighbour grid.
  private readonly head = new Int32Array(4096);
  private readonly next: Int32Array;
  private readonly moved: Uint8Array;
  private readonly prevX: Float32Array;
  private readonly prevZ: Float32Array;
  // Static obstacles (x, z, r) in a hashed grid of 4 m cells.
  private readonly obHead = new Int32Array(65536).fill(-1);
  private obNext = new Int32Array(0);
  private obX = new Float32Array(0);
  private obZ = new Float32Array(0);
  private obR = new Float32Array(0);
  // Places to stand, benches, local lists.
  private readonly anchors: Anchor[] = [];
  private shopList: readonly Shop[] | null = null;
  /** Place kind of each walking-graph node (ZONE.*). */
  readonly zone: Uint8Array;
  /** Walkway each node stands for: half its edges' length, wide walks counting up to three times (m). */
  private readonly nodeLen: Float32Array;
  /** People per metre in each zone right now (density x activity at the hour). */
  private readonly zoneNow = new Float32Array(ZONES);
  /** Walkway metres of each zone within TARGET_R of the player (refreshLocal); plaza walkways count by area instead. */
  readonly zoneLen = new Float32Array(ZONES);
  /** The same within NEAR_RING. */
  private readonly zoneLenNear = new Float32Array(ZONES);
  /** Open plazas and lawns crossed in any direction. */
  readonly plazas: Plaza[] = [];
  /** Plaza each walking-graph node stands in (index), or -1. */
  private readonly nodePlaza: Int8Array;
  /** People within NEAR_R and within NEAR_RING of the focus, wanted within NEAR_RING (manage). */
  private count = 0;
  private wantNear = 0;
  private hourNow = 12;
  private weekdayNow = 1;
  /** Share of the shortfall a warm start fills at once (a clock jump fills part, the rest walks in). */
  private warmShare = 1;
  /** Share of the people round the player who are on campus (doors pour out only there). */
  private campusShare = 1;
  /** Walkers wanted and walking, by the zone they set out from. */
  private readonly zoneWant = new Float32Array(ZONES);
  private readonly zoneHave = new Float32Array(ZONES);
  /** Nodes people may start or end a walk at: in the main network, off the road, not on a crossing. */
  private readonly endOk: Uint8Array;
  private readonly groups = new Map<number, Group>();
  private nextGroup = 1;
  private readonly benches: { x: number; z: number; yaw: number }[];
  private readonly seatOcc: Int32Array;
  private local = { x: Number.NaN, z: Number.NaN, t: -1e9, inner: [] as number[], outer: [] as number[], bikeNodes: [] as number[],
    doors: [] as number[], academic: [] as number[], seats: [] as number[], anchors: [] as number[], roadNodes: [] as number[] };
  private lastPlayer = { x: Number.NaN, z: Number.NaN };
  // Road network for kerb-lane cyclists.
  private readonly rNodes: readonly RoadNode[];
  private readonly rEdges: readonly RoadEdge[];
  private readonly rAdj: number[][];
  /** Signed approaches (node, edge) → stop / yield; approaches not listed don't stop. */
  private readonly approach = new Map<number, 'stop' | 'yield'>();

  constructor(world: World, readonly shared: TrafficShared, opts: PeopleOptions = {}) {
    this.rng = mulberry32((opts.seed ?? 1) * 2654435761);
    this.density = opts.density ?? 1;
    this.warm = opts.warm ?? true;
    this.placeDensity = opts.placeDensity ?? true;
    this.auto = opts.auto ?? true;
    this.graph = buildWalkGraph(world);
    this.cache = new PathCache(this.graph, 3000);
    this.roads = this.graph.roads;
    this.crossings = world.traffic?.crossings ?? [];
    this.heightAt = (x, z) => world.heightAt(x, z);
    const N = this.cap;
    const f = () => new Float32Array(N), i = () => new Int32Array(N), u = () => new Uint8Array(N);
    this.x = f(); this.z = f(); this.y = f(); this.vx = f(); this.vz = f(); this.yaw = f(); this.speed = f(); this.pref = f();
    this.lat = f(); this.dodge = f(); this.dodgeT = f(); this.timer = f(); this.phase = f(); this.headYaw = f(); this.lookT = f();
    this.stagT = f(); this.stagVX = f(); this.stagVZ = f(); this.sitK = f(); this.talk = f(); this.crank = f(); this.wheel = f();
    this.lean = f(); this.seed = f(); this.leaveAt = f(); this.gAngle = f(); this.stuck = f(); this.cdodge = f(); this.vcap = f(); this.foot = f();
    this.cSkin = f(); this.cHair = f(); this.cTop = f(); this.cBottom = f(); this.cShoes = f(); this.cPack = f(); this.style = f();
    this.height = f(); this.build = f(); this.cBike = f();
    this.kT = f(); this.kSev = f(); this.kSpin = f(); this.kChain = f(); this.kVX = f(); this.kVZ = f(); this.kbX = f(); this.kbZ = f();
    this.kbYaw = f(); this.kCool = f(); this.nmCool = f(); this.kSaid = f(); this.pointT = f(); this.kAge = f();
    this.state = u(); this.kind = u(); this.prevState = u(); this.home = u();
    this.seg = i(); this.cleared = i(); this.xing = i(); this.group = i(); this.seat = i(); this.id = i(); this.gSlot = i();
    this.next = i();
    this.moved = u();
    this.prevX = f(); this.prevZ = f();
    this.routes = new Array<Route | null>(N).fill(null);
    this.f32 = [this.x, this.z, this.y, this.vx, this.vz, this.yaw, this.speed, this.pref, this.lat, this.dodge, this.dodgeT,
      this.timer, this.phase, this.headYaw, this.lookT, this.stagT, this.stagVX, this.stagVZ, this.sitK, this.talk, this.crank,
      this.wheel, this.lean, this.seed, this.leaveAt, this.gAngle, this.stuck, this.cdodge, this.vcap, this.cSkin, this.cHair, this.cTop, this.cBottom, this.cShoes,
      this.cPack, this.style, this.height, this.build, this.cBike, this.kT, this.kSev, this.kSpin, this.kChain, this.kVX, this.kVZ,
      this.kbX, this.kbZ, this.foot, this.kbYaw, this.kCool, this.nmCool, this.kSaid, this.pointT, this.kAge];
    this.i32 = [this.seg, this.cleared, this.xing, this.group, this.seat, this.id, this.gSlot];
    this.u8 = [this.state, this.kind, this.prevState, this.home];

    // Static obstacles people walk around: lamp posts, tree trunks, benches, fountains.
    {
      const obs: number[] = [];
      for (const [x, z] of world.points.lamps) obs.push(x, z, 0.2);
      for (const b of world.points.benches) obs.push(b.x, b.z, 0.75);
      for (const fo of world.points.fountains) obs.push(fo.x, fo.z, fo.r + 0.2);
      const T = world.trees;
      for (let k = 0; k < T.count; k++) obs.push(T.x[k], T.z[k], Math.min(0.6, 0.18 + T.height[k] * 0.012));
      const m = obs.length / 3;
      this.obX = new Float32Array(m); this.obZ = new Float32Array(m); this.obR = new Float32Array(m); this.obNext = new Int32Array(m);
      for (let k = 0; k < m; k++) {
        this.obX[k] = obs[k * 3]; this.obZ[k] = obs[k * 3 + 1]; this.obR[k] = obs[k * 3 + 2];
        const h = hashOb(Math.floor(this.obX[k] / 4), Math.floor(this.obZ[k] / 4));
        this.obNext[k] = this.obHead[h];
        this.obHead[h] = k;
      }
    }

    [this.zone, this.nodeLen] = this.zoneNodes(world);
    this.nodePlaza = new Int8Array(this.graph.n).fill(-1);
    this.findPlazas(world);
    this.zoneNow.set(ZONE_DENSITY);
    this.endOk = new Uint8Array(this.graph.n);
    {
      const g = this.graph;
      for (let v = 0; v < g.n; v++) {
        let ok = g.comp[v] === g.main && !this.roads.inside(g.x[v], g.z[v]);
        for (let k = g.adjStart[v]; ok && k < g.adjStart[v + 1]; k++) if (g.ekind[g.adjEdge[k]] === EK.crossing) ok = false;
        this.endOk[v] = ok ? 1 : 0;
      }
    }
    this.benches = world.points.benches;
    this.seatOcc = new Int32Array(this.benches.length * 2);
    this.findAnchors(world);
    this.shopAnchors(world);

    const t = world.traffic;
    this.rNodes = t?.nodes ?? [];
    this.rEdges = t?.edges ?? [];
    this.rAdj = this.rNodes.map(() => []);
    this.rEdges.forEach((e, k) => { this.rAdj[e.a]?.push(k); this.rAdj[e.b]?.push(k); });
    for (const a of t?.approaches ?? []) this.approach.set(a.node * 65536 + a.edge, a.control);
  }

  // -------------------------------------------------------------------------------------------------------
  // Public helpers

  setDensity(d: number): void { this.density = clamp(d, 0, 1); }

  /** Fills up to the target at once on the next step (after a clock jump), people already along their way. */
  /** People within reach of the focus (those further away are on their way out and don't count). */
  get nearCount(): number { return this.count; }

  rewarm(): void { if (this.n < this.cap) { this.warmed = false; this.warmShare = 0.5; } }

  /** Target population at an hour and weekday. */
  target(hours: number, weekday: number): number {
    const cap = capacityFor(this.density);
    // Before the first step there is no place yet (or a small test world): the campus schedule.
    if (!this.placeDensity || !Number.isFinite(this.local.x)) return Math.round(cap * crowdFraction(hours, weekday));
    // People per metre of walkway by kind of place, over the walkways round the player.
    let t = 0;
    for (let z = 0; z < ZONES; z++) t += this.zoneLen[z] * ZONE_DENSITY[z] * zoneActivity(z, hours, weekday);
    // Plazas and lawns by area.
    const core = zoneActivity(ZONE.core, hours, weekday);
    for (const pl of this.plazas) t += pl.reach * pl.cell * pl.density * core;
    return Math.min(cap, Math.round((t * cap) / 400));
  }

  /** Crossing this person is on or stepping onto (index into Traffic.crossings), else -1. */
  crossingOf(i: number): number { return this.xing[i]; }

  /** Kind of the route segment the person is on (EK.*), or -1. */
  segKind(i: number): number {
    const r = this.routes[i];
    return r && this.seg[i] < r.n - 1 ? r.kind[this.seg[i]] : -1;
  }

  /** Adds a walker routed between two graph nodes, `s` metres along the route. Returns its index or -1. */
  spawnWalker(from: number, to: number, s = 0): number {
    const path = this.cache.get(from, to, false);
    if (!path || path.length < 2) return -1;
    const r = this.makeRoute(path, null, null, END.node, -1);
    const i = this.newAgent(KIND.walker);
    if (i < 0) return -1;
    this.placeOnRoute(i, r, s);
    return i;
  }

  // -------------------------------------------------------------------------------------------------------
  // Setup

  private findAnchors(world: World): void {
    const g = this.graph;
    const hot = world.places.filter((p) => /sproul|memorial glade|sather gate|doe library|plaza|glade/i.test(p.name));
    for (const p of hot) {
      const w = /sproul plaza/i.test(p.name) ? 3 : /sather|glade|doe/i.test(p.name) ? 2 : 1;
      const doe = /doe/i.test(p.name);
      const R = p.radius + 12;
      for (let e = 0; e < g.edgeCount; e++) {
        const k = g.ekind[e];
        if (k === EK.crossing || k === EK.link || k === EK.steps) continue;
        const a = g.ea[e], b = g.eb[e];
        const mx = (g.x[a] + g.x[b]) / 2, mz = (g.z[a] + g.z[b]) / 2;
        const dx = mx - p.center[0], dz = mz - p.center[1];
        if (doe ? !(dz < -20 && hyp(dx, dz) < 70) : hyp(dx, dz) > R) continue;
        const len = g.elen[e];
        const ux = (g.x[b] - g.x[a]) / len, uz = (g.z[b] - g.z[a]) / len;
        const room = g.elat[e];
        for (let s = 2; s < len - 1; s += 7) {
          // Stand at the side of the walkway (anywhere across a plaza).
          const side = this.rng() < 0.5 ? -1 : 1;
          const off = room > 1.5 ? range(this.rng, -room + 0.8, room - 0.8) : side * Math.max(0, room - 0.15) + side * 0.9;
          const x = g.x[a] + ux * s - uz * off, z = g.z[a] + uz * s + ux * off;
          if (this.roads.clearance(x, z, 4) < (k === EK.sidewalk ? 2.5 : 1.5)) continue;
          this.anchors.push({ x, z, w, shop: -1 });
        }
      }
    }
  }

  /** Spots outside shops, cafés and bars where people stop and talk (only while the shop is open). */
  private shopAnchors(world: World): void {
    const S = world.shops;
    if (!S) return;
    this.shopList = S.list;
    S.list.forEach((sh, k) => {
      const f = S.fronts[sh.front];
      if (!f) return;
      const dx = f.c[0] - f.a[0], dz = f.c[1] - f.a[1], L = hyp(dx, dz) || 1;
      const s = (sh.s0 + sh.s1) / 2;
      const x = f.a[0] + (dx * s) / L + f.n[0] * 1.9, z = f.a[1] + (dz * s) / L + f.n[1] * 1.9;
      if (this.roads.clearance(x, z, 4) < 1.4) return;
      const food = sh.cat === 'cafe' || sh.cat === 'tea' || sh.cat === 'restaurant' || sh.cat === 'fastfood' || sh.cat === 'bar' || sh.cat === 'sweets';
      this.anchors.push({ x, z, w: food ? 1.5 : 0.6, shop: k });
    });
  }

  /**
   * Zone of each node (campus core, commercial sidewalk, campus path, residential street) and the walkway
   * length it stands for, so the crowd is as dense as the kind of place: Sproul packed, the shopping streets
   * steady, a few people on a residential street.
   */
  private zoneNodes(world: World): [Uint8Array, Float32Array] {
    const g = this.graph;
    const zone = new Uint8Array(g.n), len = new Float32Array(g.n);
    for (let e = 0; e < g.edgeCount; e++) {
      const k = g.ekind[e];
      if (k === EK.crossing) continue;
      const w = (g.elen[e] / 2) * (k === EK.link ? 0.3 : clamp(g.elat[e] / 0.9, 1, 3));
      len[g.ea[e]] += w; len[g.eb[e]] += w;
    }
    // Shop fronts as points 3 m out from the wall, hashed in 16 m cells.
    const shopCells = new Map<number, number[]>();
    const key = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
    for (const f of world.shops?.fronts ?? []) {
      const dx = f.c[0] - f.a[0], dz = f.c[1] - f.a[1], L = hyp(dx, dz) || 1;
      for (let s = 0; s <= L; s += 5) {
        const x = f.a[0] + (dx * s) / L + f.n[0] * 3, z = f.a[1] + (dz * s) / L + f.n[1] * 3;
        const k = key(Math.floor(x / 16), Math.floor(z / 16));
        let list = shopCells.get(k);
        if (!list) shopCells.set(k, (list = []));
        list.push(x, z);
      }
    }
    const nearShop = (x: number, z: number, r: number): boolean => {
      const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const list = shopCells.get(key(cx + i, cz + j));
        if (list) for (let k = 0; k < list.length; k += 2) if (hyp(list[k] - x, list[k + 1] - z) < r) return true;
      }
      return false;
    };
    const core = world.places.filter((p) => /sproul plaza|lower sproul|sather gate|memorial glade/i.test(p.name));
    // Residence halls are student places: as busy as campus paths.
    const halls = world.places.filter((p) => p.kind === 'residence');
    for (let v = 0; v < g.n; v++) {
      const x = g.x[v], z = g.z[v];
      zone[v] = core.some((p) => inPlace(p, x, z, p.polygon ? 4 : 10)) ? ZONE.core
        : nearShop(x, z, 14) ? ZONE.commercial
        : institutional(x, z) || halls.some((p) => inPlace(p, x, z, 25)) ? ZONE.campus : ZONE.residential;
    }
    return [zone, len];
  }

  /** Plazas from the named open places, with a grid of points people can stand on or pass through. */
  private findPlazas(world: World): void {
    const g = this.graph;
    for (const p of world.places) {
      const def = PLAZAS.find(([re]) => re.test(p.name));
      if (!def || !p.polygon || p.polygon.length < 3) continue;
      const ring = p.polygon;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      const step = 3, xs: number[] = [], zs: number[] = [];
      for (let x = x0 + step / 2; x < x1; x += step) for (let z = z0 + step / 2; z < z1; z += step) {
        if (!pointInRing(ring, x, z) || this.roads.clearance(x, z, 3) < 1.2 || this.nearObstacle(x, z, 0.5)) continue;
        xs.push(x); zs.push(z);
      }
      if (xs.length < 8) continue;
      const k = this.plazas.length;
      this.plazas.push({ ring, x0, x1, z0, z1, density: def[1], sx: Float32Array.from(xs), sz: Float32Array.from(zs), cell: step * step,
        solidChecked: false, reach: 0, reachNear: 0, have: 0 });
      for (let v = 0; v < g.n; v++) {
        const x = g.x[v], z = g.z[v];
        if (x >= x0 && x <= x1 && z >= z0 && z <= z1 && this.nodePlaza[v] < 0 && pointInRing(ring, x, z)) this.nodePlaza[v] = k;
      }
    }
  }

  /** A post, trunk, bench or fountain within `pad` of its edge. */
  private nearObstacle(x: number, z: number, pad: number): boolean {
    const ox = Math.floor(x / 4), oz = Math.floor(z / 4);
    for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++) {
      for (let o = this.obHead[hashOb(ox + gx, oz + gz)]; o >= 0; o = this.obNext[o]) {
        if (hyp(this.obX[o] - x, this.obZ[o] - z) < this.obR[o] + pad) return true;
      }
    }
    return false;
  }

  /** Drops plaza points inside the engine's colliders (club tables, kiosks, walls), once they are known. */
  private checkPlazaSolids(pl: Plaza): void {
    if (pl.solidChecked || !this.solids) return;
    pl.solidChecked = true;
    const xs: number[] = [], zs: number[] = [];
    for (let k = 0; k < pl.sx.length; k++) {
      const x = pl.sx[k], z = pl.sz[k];
      if (!Number.isNaN(this.standFree(x, z, 0.45, 1.6))) { xs.push(x); zs.push(z); }
    }
    pl.sx = Float32Array.from(xs); pl.sz = Float32Array.from(zs);
  }

  /** Index of the plaza a point is in, or -1. */
  private plazaAt(x: number, z: number): number {
    for (let k = 0; k < this.plazas.length; k++) {
      const pl = this.plazas[k];
      if (x >= pl.x0 && x <= pl.x1 && z >= pl.z0 && z <= pl.z1 && pointInRing(pl.ring, x, z)) return k;
    }
    return -1;
  }

  /** How many people a node draws right now (its walkway times the zone's people per metre). */
  private nodeW(v: number): number { return this.nodeLen[v] * this.zoneNow[this.zone[v]] + 1e-4; }

  /** How strongly an anchor draws people now: plazas empty out after dark, open restaurants and bars don't. */
  private anchorW(a: Anchor): number {
    const h = this.hourNow, day = h > 8 && h < 19;
    return a.shop < 0 ? (day ? a.w : a.w * 0.25) : day ? a.w : a.w * 2.5;
  }

  /** An anchor people may use now (a shop's only while it is open). */
  private anchorOn(a: Anchor): boolean {
    const shops = this.shopList;
    return a.shop < 0 || !shops || shopOpen(shops[a.shop], this.weekdayNow, this.hourNow);
  }

  private refreshLocal(px: number, pz: number): void {
    const L = this.local;
    if (hyp(px - L.x, pz - L.z) < 20 && this.time - L.t < 2) return;
    L.x = px; L.z = pz; L.t = this.time;
    const g = this.graph;
    this.zoneLen.fill(0);
    this.zoneLenNear.fill(0);
    g.within(px, pz, TARGET_R, (i, d2) => {
      if (this.nodePlaza[i] >= 0) return; // counted by area
      this.zoneLen[this.zone[i]] += this.nodeLen[i];
      if (d2 < NEAR_RING * NEAR_RING) this.zoneLenNear[this.zone[i]] += this.nodeLen[i];
    });
    for (const pl of this.plazas) {
      pl.reach = 0; pl.reachNear = 0;
      if (pl.x1 < px - TARGET_R || pl.x0 > px + TARGET_R || pl.z1 < pz - TARGET_R || pl.z0 > pz + TARGET_R) continue;
      this.checkPlazaSolids(pl);
      for (let k = 0; k < pl.sx.length; k++) {
        const dx = pl.sx[k] - px, dz = pl.sz[k] - pz, d2 = dx * dx + dz * dz;
        if (d2 < TARGET_R * TARGET_R) pl.reach++;
        if (d2 < NEAR_RING * NEAR_RING) pl.reachNear++;
      }
    }
    L.inner.length = 0; L.outer.length = 0; L.bikeNodes.length = 0;
    g.within(px, pz, NEAR_R - 10, (i, d2) => {
      if (!this.endOk[i]) return;
      if (d2 < INNER * INNER) L.inner.push(i); else L.outer.push(i);
      for (let k = g.adjStart[i]; k < g.adjStart[i + 1]; k++) if (g.ebike[g.adjEdge[k]]) { L.bikeNodes.push(i); break; }
    });
    L.doors.length = 0; L.academic.length = 0;
    g.doors.forEach((d, k) => {
      if (d.node < 0 || g.comp[d.node] !== g.main) return;
      if (hyp(d.x - px, d.z - pz) > NEAR_R - 20) return;
      L.doors.push(k);
      if (d.academic) L.academic.push(k);
    });
    L.seats.length = 0;
    this.benches.forEach((b, k) => { if (hyp(b.x - px, b.z - pz) < 170) L.seats.push(k * 2, k * 2 + 1); });
    L.anchors.length = 0;
    this.anchors.forEach((a, k) => { if (hyp(a.x - px, a.z - pz) < NEAR_R - 20) L.anchors.push(k); });
    L.roadNodes.length = 0;
    this.rNodes.forEach((nd, k) => { if (this.rAdj[k].length && hyp(nd.x - px, nd.z - pz) < NEAR_R) L.roadNodes.push(k); });
  }

  // -------------------------------------------------------------------------------------------------------
  // Agents

  private newAgent(kind: number): number {
    if (this.n >= this.cap) return -1;
    const i = this.n++;
    const r = this.rng;
    for (const a of this.f32) a[i] = 0;
    for (const a of this.i32) a[i] = -1;
    for (const a of this.u8) a[i] = 0;
    this.id[i] = this.nextId++;
    this.kind[i] = kind;
    this.state[i] = ST.walk;
    this.seed[i] = r();
    this.phase[i] = r();
    const ap = randomAppearance(r);
    this.cSkin[i] = ap.skin; this.cHair[i] = ap.hair; this.cTop[i] = ap.top; this.cBottom[i] = ap.bottom;
    this.cShoes[i] = ap.shoes; this.cPack[i] = ap.pack; this.height[i] = ap.height; this.build[i] = ap.build; this.cBike[i] = ap.bike;
    let style = ap.style;
    if (kind !== KIND.walker) style &= ~STYLE.phone;
    this.style[i] = style;
    const g = (r() + r() + r() - 1.5) / 0.5;
    this.pref[i] = kind === KIND.walker ? clamp(1.35 + 0.12 * g, 1.1, 1.6) * Math.sqrt(ap.height)
      : kind === KIND.pathBike ? range(r, 3.4, 4.8) : range(r, 4.5, 6.5);
    // Keep a little to the right, some more than others.
    this.lat[i] = kind === KIND.walker ? range(r, 0.12, 0.55) : range(r, 0.2, 0.5);
    return i;
  }

  private remove(i: number): void {
    const last = this.n - 1;
    this.freeSeat(i);
    const r = this.routes[i];
    if (r && r.end === END.bench && this.seatOcc[r.endRef] === -1) this.seatOcc[r.endRef] = 0;
    if (i !== last) {
      for (const a of this.f32) a[i] = a[last];
      for (const a of this.i32) a[i] = a[last];
      for (const a of this.u8) a[i] = a[last];
      this.routes[i] = this.routes[last];
    }
    this.routes[last] = null;
    this.n--;
    this.stats.despawn++;
  }

  private freeSeat(i: number): void {
    const s = this.seat[i];
    if (s >= 0 && this.seatOcc[s] === this.id[i]) this.seatOcc[s] = 0;
    this.seat[i] = -1;
  }

  /**
   * Side offset a walker keeps on a path `room` metres to either side: their own lane on a sidewalk, and on a
   * wide walk or plaza a spot of their own across it (mostly right of the middle), so a crowd crossing a
   * plaza spreads out instead of following one line.
   */
  private latFor(i: number, room: number): number {
    if (this.kind[i] !== KIND.walker || room < 0.7) return clamp(this.lat[i], -room, room);
    // Paths a couple of metres wide: two or three abreast (keeping right), not one file along the right edge.
    const f = (this.seed[i] * 5.17) % 1;
    return clamp(this.lat[i] * 0.6 + (f * 1.6 - 0.6) * (room - 0.35), -room, room);
  }

  /** Puts agent i on route r at arc length s, offset to its side, facing along the route. */
  private placeOnRoute(i: number, r: Route, s: number): void {
    this.routes[i] = r;
    let k = 0;
    s = clamp(s, 0, r.cum[r.n - 1]);
    while (k < r.n - 2 && s > r.cum[k + 1]) k++;
    const along = s - r.cum[k];
    const off = this.kind[i] === KIND.roadBike ? 0 : this.latFor(i, r.lat[k]);
    this.x[i] = r.px[k] + r.ux[k] * along - r.uz[k] * off;
    this.z[i] = r.pz[k] + r.uz[k] * along + r.ux[k] * off;
    this.seg[i] = k;
    this.yaw[i] = Math.atan2(-r.ux[k], -r.uz[k]);
    this.vx[i] = r.ux[k] * this.pref[i] * 0.9;
    this.vz[i] = r.uz[k] * this.pref[i] * 0.9;
    this.speed[i] = this.pref[i] * 0.9;
    this.setFeet(i, this.routeY(i));
  }

  private makeRoute(path: readonly number[] | null, startAt: [number, number] | null, end: [number, number] | null,
    endKind: number, endRef: number): Route {
    const g = this.graph;
    let start = startAt;
    const xs: number[] = [], zs: number[] = [], ys: number[] = [], kinds: number[] = [], cross: number[] = [], lats: number[] = [];
    if (!start && path && path.length >= 2) {
      // Never start on a crossing: begin a step back from the kerb, so the wait happens on the pavement.
      const e = g.edgeBetween(path[0], path[1]);
      if (e >= 0 && g.ekind[e] === EK.crossing) {
        const a = path[0], b = path[1];
        const L = Math.max(1e-3, hyp(g.x[b] - g.x[a], g.z[b] - g.z[a]));
        start = [g.x[a] - ((g.x[b] - g.x[a]) / L) * 0.8, g.z[a] - ((g.z[b] - g.z[a]) / L) * 0.8];
      }
    }
    if (start) { xs.push(start[0]); zs.push(start[1]); ys.push(Number.NaN); }
    if (path) {
      for (let k = 0; k < path.length; k++) {
        const v = path[k];
        if (k > 0 || start) {
          const e = k > 0 ? g.edgeBetween(path[k - 1], v) : -1;
          kinds.push(e >= 0 ? g.ekind[e] : EK.link);
          cross.push(e >= 0 ? g.ecross[e] : -1);
          lats.push(e >= 0 ? g.elat[e] : 0.3);
        }
        xs.push(g.x[v]); zs.push(g.z[v]); ys.push(g.y[v]);
      }
    }
    if (end) {
      xs.push(end[0]); zs.push(end[1]); ys.push(Number.NaN);
      kinds.push(EK.link); cross.push(-1); lats.push(0.25);
    }
    const r = this.packRoute(xs, zs, ys, kinds, cross, lats);
    r.end = endKind; r.endRef = endRef; r.endNode = path ? path[path.length - 1] : -1;
    return r;
  }

  private packRoute(xs: number[], zs: number[], ys: number[], kinds: number[], cross: number[], lats: number[]): Route {
    const n = xs.length, m = Math.max(0, n - 1);
    const r: Route = {
      n, px: Float32Array.from(xs), pz: Float32Array.from(zs), py: Float32Array.from(ys),
      ux: new Float32Array(m), uz: new Float32Array(m), len: new Float32Array(m), kind: Uint8Array.from(kinds.slice(0, m)),
      cross: Int32Array.from(cross.slice(0, m)), lat: Float32Array.from(lats.slice(0, m)), cum: new Float32Array(n),
      end: END.node, endRef: -1, endNode: -1, stops: [], doorStart: false, nearRoad: new Uint8Array(m),
    };
    for (let k = 0; k < m; k++) {
      const dx = xs[k + 1] - xs[k], dz = zs[k + 1] - zs[k];
      const L = Math.max(1e-3, hyp(dx, dz));
      r.ux[k] = dx / L; r.uz[k] = dz / L; r.len[k] = L;
      r.cum[k + 1] = r.cum[k] + L;
      const kd = r.kind[k];
      r.nearRoad[k] = kd === EK.crossing || kd === EK.link || kd === EK.sidewalk || kd === SEG_ROAD
        || this.roads.clearance((xs[k] + xs[k + 1]) / 2, (zs[k] + zs[k + 1]) / 2, L / 2 + 4) < L / 2 + 3 ? 1 : 0;
    }
    return r;
  }

  /**
   * Height somebody can stand at on a spot (the deck, terrace or paving people walk there, over the bare ground) with
   * r and h metres round them free of solids. NaN when there is no room or no floor (the top of a wall, a bench).
   */
  private standFree(x: number, z: number, r: number, h: number): number {
    const y = this.footing ? this.footing.stand(x, z) : this.heightAt(x, z);
    return this.solids && !Number.isNaN(y) && !this.solids.capsuleFree(x, y, z, r, h) ? Number.NaN : y;
  }

  /** Height of somebody put down on their route. */
  private routeY(i: number): number {
    const x = this.x[i], z = this.z[i];
    return this.footing && this.kind[i] !== KIND.roadBike ? this.footing.at(x, z) : this.bareY(i, x, z);
  }

  private setFeet(i: number, y: number): void { this.y[i] = y; this.foot[i] = y; }

  /** Without colliders: the ground, or the walking network's own height where a bridge takes it clearly off it. */
  private bareY(i: number, x: number, z: number): number {
    const h = this.heightAt(x, z);
    const r = this.routes[i];
    if (!r || this.state[i] === ST.chat) return h;
    const k = Math.min(this.seg[i], r.n - 2);
    if (k < 0) return h;
    const ya = r.py[k], yb = r.py[k + 1];
    if (Number.isNaN(ya) || Number.isNaN(yb)) return h;
    const t = clamp(((x - r.px[k]) * r.ux[k] + (z - r.pz[k]) * r.uz[k]) / r.len[k], 0, 1);
    const yl = ya + (yb - ya) * t;
    return Math.abs(yl - h) > 1.2 ? yl : h;
  }

  /**
   * Feet after this step: they follow what is walked on, as the player's do. Looked up every frame near the camera and
   * every fourth further off; people who stand still keep their height.
   */
  private followGround(i: number, dt: number): void {
    const x = this.x[i], z = this.z[i];
    if (this.state[i] === ST.sit) return;
    const F = this.footing;
    if (!F || this.kind[i] === KIND.roadBike) { this.setFeet(i, this.bareY(i, x, z)); return; }
    const dx = x - this.lastPlayer.x, dz = z - this.lastPlayer.z, far = dx * dx + dz * dz > 45 * 45;
    const still = Math.abs(this.vx[i]) + Math.abs(this.vz[i]) < 0.02;
    if (((this.frame + i) & (still ? 31 : far ? 3 : 0)) === 0) this.foot[i] = F.step(x, z, this.foot[i]);
    const d = this.foot[i] - this.y[i];
    this.y[i] += clamp(d, -6 * dt, 4 * dt);
  }

  // -------------------------------------------------------------------------------------------------------
  // Choosing where to go

  private pathTo(from: number, to: number, bike: boolean): number[] | null {
    if (from < 0 || to < 0 || from === to) return null;
    if (!this.cache.has(from, to, bike)) {
      if (this.searchesThisStep >= 4 || this.expandThisStep > 20000) return null;
      this.searchesThisStep++;
      this.stats.searches++;
      const p = this.cache.get(from, to, bike);
      this.expandThisStep += lastExpanded(this.graph);
      return p;
    }
    return this.cache.get(from, to, bike);
  }

  /**
   * A node near the player: a few random candidates, picked in proportion to how busy the spot is and how
   * close it is to the player (falloff metres), so crowds gather where people really do.
   */
  private pickNode(innerBias: number, px: number, pz: number, minD: number, ctx: StepContext | null, bike = false, falloff = 45, zone = -1,
    maxD = Infinity): number {
    const L = this.local, g = this.graph;
    let best = -1, tot = 0;
    for (let tries = 0; tries < (zone < 0 ? 12 : 24); tries++) {
      const list = bike ? L.bikeNodes : (this.rng() < innerBias && L.inner.length) || !L.outer.length ? L.inner : L.outer;
      if (!list.length) return -1;
      const v = list[Math.floor(this.rng() * list.length)];
      const d = hyp(g.x[v] - px, g.z[v] - pz);
      if (d < minD || d > maxD || (zone >= 0 && this.zone[v] !== zone)) continue;
      if (ctx && ctx.inView(g.x[v], g.y[v] + 0.9, g.z[v])) continue;
      const w = this.nodeW(v) * Math.exp(-d / falloff);
      tot += w;
      if (this.rng() * tot < w) best = v;
    }
    return best;
  }

  /** A busy standing spot near the player (anchors are on plazas and glades), as a node to pass through. */
  private pickVia(px: number, pz: number): number {
    const L = this.local;
    if (!L.anchors.length) return -1;
    let best = -1, tot = 0;
    for (let tries = 0; tries < 10; tries++) {
      const a = this.anchors[L.anchors[Math.floor(this.rng() * L.anchors.length)]];
      const d = hyp(a.x - px, a.z - pz);
      if (d > 140 || !this.anchorOn(a)) continue;
      const w = this.anchorW(a) * Math.exp(-d / 60);
      tot += w;
      if (this.rng() * tot < w) best = this.graph.nearest(a.x, a.z, 15, (v) => this.endOk[v] === 1);
    }
    return best;
  }

  /** A busy node the camera sees, within reach: people walk into the shot. */
  private pickNodeInView(px: number, pz: number, ctx: StepContext, maxD = 90): number {
    const L = this.local, g = this.graph;
    let best = -1, tot = 0;
    for (let tries = 0; tries < 14 && L.inner.length; tries++) {
      const v = L.inner[Math.floor(this.rng() * L.inner.length)];
      const d = hyp(g.x[v] - px, g.z[v] - pz);
      if (d > maxD || d < 15 || !ctx.inView(g.x[v], g.y[v] + 0.9, g.z[v])) continue;
      // Into the middle distance of the shot, not round the player's feet.
      const w = this.nodeW(v) * Math.exp(-Math.abs(d - 45) / 30);
      tot += w;
      if (this.rng() * tot < w) best = v;
    }
    return best;
  }

  private pickDoor(academicBias: number, notBuilding: number, falloff = 80, px = this.local.x, pz = this.local.z): number {
    const L = this.local;
    let best = -1, tot = 0;
    for (let tries = 0; tries < 8; tries++) {
      const list = L.academic.length && this.rng() < academicBias ? L.academic : L.doors;
      if (!list.length) return -1;
      const k = list[Math.floor(this.rng() * list.length)];
      const d = this.graph.doors[k];
      if (d.building === notBuilding) continue;
      // Doors on busy kinds of place (Sproul, the shopping streets) see more people than doors on quiet ones.
      const w = (d.main ? 1.5 : 1) * this.zoneNow[this.zone[d.node]] * Math.exp(-hyp(d.x - px, d.z - pz) / falloff);
      tot += w;
      if (this.rng() * tot < w) best = k;
    }
    return best;
  }

  private pickAnchorNode(): number {
    const L = this.local;
    if (!L.anchors.length) return -1;
    let best: Anchor | null = null, tot = 0;
    for (let tries = 0; tries < 10; tries++) {
      const a = this.anchors[L.anchors[Math.floor(this.rng() * L.anchors.length)]];
      if (!this.anchorOn(a)) continue;
      const w = this.anchorW(a) * Math.exp(-hyp(a.x - L.x, a.z - L.z) / 90);
      tot += w;
      if (this.rng() * tot < w) best = a;
    }
    return best ? this.graph.nearest(best.x, best.z, 20, (v) => this.endOk[v] === 1) : -1;
  }

  /** A route from `from` (graph node) to a fitting destination for the hour. */
  private planRoute(from: number, start: [number, number] | null, surge: number, hours: number, ctx: StepContext, srcBuilding = -1): Route | null {
    const p = ctx.player, g = this.graph, rnd = this.rng();
    const day = hours > 8 && hours < 20;
    let endKind: number = END.node, endRef = -1, to = -1;
    let end: [number, number] | null = null;
    const fz = this.zone[from];
    if ((fz === ZONE.commercial || fz === ZONE.residential) && this.rng() < 0.65) {
      // Off campus people mostly stay on their street: shoppers stroll the shopping streets, residents walk
      // their block (campus doors and plazas are for the campus crowd).
      to = this.pickNode(0.8, g.x[from], g.z[from], 40, null, false, 90, fz);
    } else if (rnd < (0.25 + 0.55 * surge) * (fz === ZONE.commercial || fz === ZONE.residential ? this.campusShare : 1)) {
      // Destination doors spread wider than the doors people come out of, so no one door gets a queue.
      const d = this.pickDoor(0.3 + 0.65 * surge, srcBuilding, 170);
      if (d >= 0) { to = g.doors[d].node; endKind = END.door; endRef = d; end = [g.doors[d].ix, g.doors[d].iz]; }
    } else if (rnd < 0.47 + 0.4 * surge) {
      to = this.pickAnchorNode();
    } else if (day && rnd < 0.53 + 0.4 * surge) {
      const s = this.freeSeat2();
      if (s >= 0) {
        const b = this.benches[s >> 1];
        const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
        const sx = this.seatX(s), sz = this.seatZ(s);
        to = g.nearest(b.x, b.z, 25, (v) => this.endOk[v] === 1);
        if (to >= 0 && !this.roads.segmentCrosses(g.x[to], g.z[to], sx + fx * 0.6, sz + fz * 0.6, 0)) {
          endKind = END.bench; endRef = s; end = [sx + fx * 0.6, sz + fz * 0.6];
          this.seatOcc[s] = -1; // reserved (claimed on arrival)
        } else to = -1;
      }
    }
    if (to < 0 && this.rng() < 0.5) to = this.pickNodeInView(p.x, p.z, ctx);
    if (to < 0) to = this.pickNode(0.7, p.x, p.z, 0, null, false, 75);
    if (to < 0) return null;
    // Many walks pass through a busy spot near the player on the way (Sproul, Sather Gate, the Glade):
    // crowds funnel through plazas rather than spreading evenly over every path.
    let path: number[] | null = null;
    const via = this.rng() < 0.3 ? this.pickVia(p.x, p.z) : -1;
    if (via >= 0 && via !== from && via !== to) {
      const a = this.pathTo(from, via, false), b = a ? this.pathTo(via, to, false) : null;
      if (a && b && a.length > 1 && b.length > 1) path = a.concat(b.slice(1));
    }
    if (!path) path = this.pathTo(from, to, false);
    if (!path || path.length < 2) { if (endKind === END.bench) this.seatOcc[endRef] = 0; return null; }
    const r = this.makeRoute(path, start, end, endKind, endRef);
    if (r.cum[r.n - 1] < 25) { if (endKind === END.bench) this.seatOcc[endRef] = 0; return null; }
    return r;
  }

  private seatX(s: number): number { const b = this.benches[s >> 1]; const lx = (s & 1 ? 0.45 : -0.45); return b.x + lx * Math.cos(b.yaw); }
  private seatZ(s: number): number { const b = this.benches[s >> 1]; const lx = (s & 1 ? 0.45 : -0.45); return b.z - lx * Math.sin(b.yaw); }

  private freeSeat2(): number {
    const L = this.local;
    for (let tries = 0; tries < 5 && L.seats.length; tries++) {
      const s = L.seats[Math.floor(this.rng() * L.seats.length)];
      if (this.seatOcc[s] === 0) return s;
    }
    return -1;
  }

  // -------------------------------------------------------------------------------------------------------
  // Spawning

  private spawnWalkerFrom(ctx: StepContext, surge: number, warm: boolean, maxD = Infinity): number {
    const p = ctx.player, g = this.graph;
    let from = -1, start: [number, number] | null = null, door = -1;
    if (!warm && this.rng() < (0.2 + 0.7 * surge) * this.campusShare) {
      door = this.pickDoor(0.35 + 0.6 * surge, -1);
      if (door >= 0) { const d = g.doors[door]; from = d.node; start = [d.ix, d.iz]; }
    }
    // Start in the kind of place furthest below its share (Telegraph keeps its shoppers next to Sproul).
    let dz = -1, gap = 0;
    for (let z = 0; z < ZONES; z++) { const d = this.zoneWant[z] - this.zoneHave[z]; if (d > gap) { gap = d; dz = z; } }
    let r: Route | null = null;
    if (warm && maxD === Infinity && this.warmRoutes.length >= 40 && this.rng() < 0.55) {
      // Filling the scene at once: share routes already planned, people at different points along them.
      for (let t = 0; t < 6; t++) {
        r = this.warmRoutes[Math.floor(this.rng() * this.warmRoutes.length)];
        if (dz < 0 || r.zone === dz) break;
      }
    }
    if (!r || (dz >= 0 && r.zone !== dz && from < 0)) {
      r = null;
      if (from < 0) {
        const md = warm ? 0 : 30, vc = warm ? null : ctx;
        if (dz >= 0) from = this.pickNode(warm ? 0.75 : 0.7, p.x, p.z, md, vc, false, 60, dz, maxD);
        if (from < 0) from = this.pickNode(warm ? 0.75 : 0.7, p.x, p.z, md, vc, false, 45, -1, maxD);
        door = -1;
      }
      if (from < 0) return -1;
      r = this.planRoute(from, start, surge, ctx.hours, ctx, door >= 0 ? g.doors[door].building : -1);
      if (!r) return -1;
      r.doorStart = door >= 0;
      r.zone = this.zone[from];
      if (warm && r.end !== END.bench) this.warmRoutes.push(r);
    }
    const i = this.newAgent(KIND.walker);
    if (i < 0) return -1;
    this.home[i] = r.zone ?? ZONE.campus;
    this.zoneHave[this.home[i]]++;
    if (warm) {
      // Somewhere along the way, never on or right before a crossing.
      let s = range(this.rng, 0.05, 0.9) * r.cum[r.n - 1];
      for (let k = 0; k < r.n - 1; k++) {
        if (r.kind[k] !== EK.crossing) continue;
        if (s > r.cum[k] - 3 && s < r.cum[k + 1] + 1) s = r.cum[k + 1] + 1.5;
      }
      this.placeOnRoute(i, r, s);
      this.stats.spawnWarm++;
    } else {
      this.placeOnRoute(i, r, 0);
      if (door >= 0) this.stats.spawnDoor++; else this.stats.spawnEdge++;
      if (door < 0 && ctx.inView(this.x[i], this.y[i] + 0.9, this.z[i])) this.stats.lastSpawnInViewNotDoor++;
    }
    // Friends walk together: a second (now and then a third) person on the same route, side by side.
    if (this.rng() < 0.2 && this.n < this.cap - 2) {
      const extra = this.rng() < 0.2 ? 2 : 1;
      for (let k = 0; k < extra; k++) {
        const j = this.newAgent(KIND.walker);
        if (j < 0) break;
        this.pref[j] = this.pref[i];
        this.home[j] = this.home[i];
        this.zoneHave[this.home[j]]++;
        this.lat[j] = this.lat[i] - 0.65 * (k + 1);
        this.placeOnRoute(j, r, Math.max(0, (this.seg[i] >= 0 ? r.cum[this.seg[i]] : 0) +
          (this.x[i] - r.px[this.seg[i]]) * r.ux[this.seg[i]] + (this.z[i] - r.pz[this.seg[i]]) * r.uz[this.seg[i]] - 0.2 * (k + 1)));
        if (!warm && door < 0 && ctx.inView(this.x[j], this.y[j] + 0.9, this.z[j])) this.stats.lastSpawnInViewNotDoor++;
      }
    }
    return i;
  }

  /** A plaza point near (fx, fz), weighted toward it; out of view unless `ctx` is null. -1 when none fits. */
  private pickPlazaPoint(pl: Plaza, fx: number, fz: number, falloff: number, ctx: StepContext | null, minD = 0, maxD = Infinity,
    ax = Number.NaN, az = Number.NaN): number {
    let best = -1, tot = 0;
    const N = pl.sx.length;
    for (let t = 0; t < 10; t++) {
      const k = Math.floor(this.rng() * N), x = pl.sx[k], z = pl.sz[k];
      const d = hyp(x - fx, z - fz);
      if (d > TARGET_R) continue;
      if (Number.isFinite(ax)) { const da = hyp(x - ax, z - az); if (da < minD || da > maxD) continue; }
      if (ctx) {
        if (ctx.inView(x, this.heightAt(x, z) + 0.9, z) || hyp(x - ctx.player.x, z - ctx.player.z) < 5) continue;
        if (ctx.camera && hyp(x - ctx.camera.x, z - ctx.camera.z) < ctx.camera.r + 3) continue;
      }
      const w = Math.exp(-d / falloff);
      tot += w;
      if (this.rng() * tot < w) best = k;
    }
    return best;
  }

  /** A straight line across a plaza people can walk: on it (but for the last `outEnd` m), off roads, clear of solids. */
  private plazaLineFree(pl: Plaza, ax: number, az: number, bx: number, bz: number, outEnd = 0): boolean {
    const L = hyp(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 2));
    for (let k = 1; k <= n; k++) {
      const t = k / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      if (L * (1 - t) > outEnd && !pointInRing(pl.ring, x, z)) return false;
      if (this.roads.clearance(x, z, 2) < 0.8 || this.nearObstacle(x, z, 0.05)) return false;
      if (this.solids && Number.isNaN(this.standFree(x, z, 0.3, 1.5))) return false;
    }
    return true;
  }

  /**
   * Someone crossing a plaza on their own line: from a point on it out of view (or a door beside it at the class
   * change), through two points across it near the focus, to the walkway at its edge, then on as usual.
   */
  private spawnPlazaWalker(ctx: StepContext, surge: number, warm: boolean, k: number): boolean {
    const pl = this.plazas[k], p = ctx.player, g = this.graph;
    const fx = p.x, fz = p.z;
    const xs: number[] = [], zs: number[] = [], ys: number[] = [], kinds: number[] = [], cross: number[] = [], lats: number[] = [];
    let doorStart = false;
    let s0 = -1;
    // At the class change many come straight out of the buildings round the plaza.
    if (!warm && this.rng() < 0.15 + 0.6 * surge) {
      const d = this.pickDoor(0.6, -1, 30, fx, fz);
      if (d >= 0) {
        const D = g.doors[d];
        const q = this.pickPlazaPoint(pl, D.x, D.z, 15, null, 0, 30, D.x, D.z);
        if (q >= 0 && this.plazaLineFree(pl, D.x, D.z, pl.sx[q], pl.sz[q], 30)) {
          xs.push(D.ix, D.x); zs.push(D.iz, D.z); ys.push(Number.NaN, Number.NaN);
          kinds.push(EK.link); cross.push(-1); lats.push(0.3);
          s0 = q; doorStart = true;
        }
      }
    }
    if (s0 < 0) s0 = this.pickPlazaPoint(pl, fx, fz, 45, warm ? null : ctx);
    if (s0 < 0) return false;
    const ax = pl.sx[s0], az = pl.sz[s0];
    if (!doorStart) { xs.push(ax); zs.push(az); ys.push(Number.NaN); }
    else { xs.push(ax); zs.push(az); ys.push(Number.NaN); kinds.push(EK.footway); cross.push(-1); lats.push(1.0); }
    // Across, through the part the camera looks at.
    let w1 = -1;
    for (let t = 0; t < 4 && w1 < 0; t++) {
      const q = this.pickPlazaPoint(pl, fx, fz, 35, null, 14, 55, ax, az);
      if (q >= 0 && this.plazaLineFree(pl, ax, az, pl.sx[q], pl.sz[q])) w1 = q;
    }
    if (w1 < 0) return false;
    const bx = pl.sx[w1], bz = pl.sz[w1];
    const ux = (bx - ax) / (hyp(bx - ax, bz - az) || 1), uz = (bz - az) / (hyp(bx - ax, bz - az) || 1);
    // On, roughly the same way, to a walkway node at or beyond the edge.
    let end = -1;
    for (let t = 0; t < 6 && end < 0; t++) {
      const ang = range(this.rng, -0.7, 0.7), c = Math.cos(ang), sn = Math.sin(ang);
      const dx = ux * c - uz * sn, dz = uz * c + ux * sn, L = range(this.rng, 18, 50);
      const v = g.nearest(bx + dx * L, bz + dz * L, 14, (n) => this.endOk[n] === 1);
      if (v >= 0 && hyp(g.x[v] - bx, g.z[v] - bz) > 8 && this.plazaLineFree(pl, bx, bz, g.x[v], g.z[v], 14)) end = v;
    }
    if (end < 0) return false;
    xs.push(bx, g.x[end]); zs.push(bz, g.z[end]); ys.push(Number.NaN, g.y[end]);
    kinds.push(EK.footway, EK.footway); cross.push(-1, -1); lats.push(1.2, 0.9);
    const r = this.packRoute(xs, zs, ys, kinds, cross, lats);
    r.end = END.node; r.endRef = -1; r.endNode = end; r.doorStart = doorStart; r.zone = ZONE.core;
    const i = this.newAgent(KIND.walker);
    if (i < 0) return false;
    this.home[i] = ZONE.core;
    pl.have++;
    this.stats.spawnPlaza++;
    if (warm) {
      // Somewhere on the plaza part of the walk.
      const sEnd = r.cum[r.n - 2];
      this.placeOnRoute(i, r, range(this.rng, doorStart ? r.cum[1] : 0, sEnd));
      this.stats.spawnWarm++;
    } else {
      this.placeOnRoute(i, r, 0);
      if (doorStart) this.stats.spawnDoor++; else this.stats.spawnEdge++;
    }
    // Some cross together.
    if (this.rng() < 0.18 && this.n < this.cap - 1) {
      const j = this.newAgent(KIND.walker);
      if (j >= 0) {
        this.pref[j] = this.pref[i];
        this.home[j] = ZONE.core;
        this.lat[j] = this.lat[i] - 0.65;
        const s = r.cum[this.seg[i]] + (this.x[i] - r.px[this.seg[i]]) * r.ux[this.seg[i]] + (this.z[i] - r.pz[this.seg[i]]) * r.uz[this.seg[i]];
        this.placeOnRoute(j, r, Math.max(0, s - 0.3));
        pl.have++;
      }
    }
    return true;
  }

  private spawnGroup(ctx: StepContext, warm: boolean): boolean {
    for (let tries = 0; tries < 5; tries++) if (this.spawnGroupOnce(ctx, warm)) return true;
    return false;
  }

  private spawnGroupOnce(ctx: StepContext, warm: boolean): boolean {
    const L = this.local;
    if (!L.anchors.length) return false;
    // Near the player and open (shops), weighted.
    let a: Anchor | null = null, tot = 0;
    for (let tries = 0; tries < 12; tries++) {
      const c = this.anchors[L.anchors[Math.floor(this.rng() * L.anchors.length)]];
      if (!this.anchorOn(c)) continue;
      const w = this.anchorW(c) * Math.exp(-hyp(c.x - L.x, c.z - L.z) / 90);
      tot += w;
      if (this.rng() * tot < w) a = c;
    }
    // Not right on top of the player (a group standing round the spawn reads as a mob).
    if (!a || hyp(a.x - ctx.player.x, a.z - ctx.player.z) < 7) return false;
    const cam = ctx.camera;
    if (cam && hyp(a.x - cam.x, a.z - cam.z) < cam.r + 6) return false;
    const size = this.rng() < 0.5 ? 2 : this.rng() < 0.7 ? 3 : 4;
    const r = 0.42 + 0.13 * size;
    const base = this.rng() * TAU;
    const pts: [number, number, number][] = [];
    for (let k = 0; k < size; k++) {
      const ang = base + (k / size) * TAU + range(this.rng, -0.25, 0.25);
      const x = a.x + Math.cos(ang) * r, z = a.z + Math.sin(ang) * r;
      if (this.roads.inside(x, z) || (!warm && ctx.inView(x, this.heightAt(x, z) + 0.9, z))) return false;
      const y = this.standFree(x, z, 0.3, 1.6);
      if (Number.isNaN(y)) return false;
      pts.push([x, y, z]);
    }
    // Not on top of someone already standing there.
    for (let i = 0; i < this.n; i++) if (hyp(this.x[i] - a.x, this.z[i] - a.z) < r + 1.2) return false;
    if (this.n + size > this.cap) return false;
    const gid = this.nextGroup++;
    const until = this.time + range(this.rng, 50, 260);
    this.groups.set(gid, { x: a.x, z: a.z, r, size, until, speaker: 0, nextTalk: this.time + range(this.rng, 1, 4) });
    pts.forEach(([x, y, z], k) => {
      const i = this.newAgent(KIND.walker);
      if (i < 0) return;
      this.state[i] = ST.chat;
      this.group[i] = gid;
      this.gSlot[i] = k;
      this.gAngle[i] = Math.atan2(z - a.z, x - a.x);
      this.x[i] = x; this.z[i] = z;
      this.yaw[i] = Math.atan2(-(a.x - x), -(a.z - z)) + range(this.rng, -0.2, 0.2);
      this.leaveAt[i] = until + range(this.rng, 0, 6) * k;
      this.setFeet(i, y);
    });
    this.stats.spawnGroup++;
    return true;
  }

  private spawnSitter(ctx: StepContext, warm: boolean): boolean {
    const s = this.freeSeat2();
    if (s < 0) return false;
    const x = this.seatX(s), z = this.seatZ(s);
    if (!warm && ctx.inView(x, this.heightAt(x, z) + 0.7, z)) return false;
    const i = this.newAgent(KIND.walker);
    if (i < 0) return false;
    this.sitDown(i, s);
    this.sitK[i] = 1;
    this.stats.spawnSit++;
    return true;
  }

  private sitDown(i: number, s: number): void {
    const b = this.benches[s >> 1];
    this.state[i] = ST.sit;
    this.seat[i] = s;
    this.seatOcc[s] = this.id[i];
    this.x[i] = this.seatX(s); this.z[i] = this.seatZ(s);
    this.yaw[i] = b.yaw;
    this.vx[i] = 0; this.vz[i] = 0;
    this.leaveAt[i] = this.time + range(this.rng, 60, 420);
    this.routes[i] = null;
    // Benches stand on the bare ground; one on a deck or terrace has its floor in front of it.
    const h = this.heightAt(b.x, b.z), f = this.footing ? this.footing.at(b.x - Math.sin(b.yaw) * 0.6, b.z - Math.cos(b.yaw) * 0.6) : h;
    this.setFeet(i, Math.abs(f - h) > 0.3 ? f : h);
  }

  private spawnPathBike(ctx: StepContext, warm: boolean): boolean {
    const p = ctx.player, g = this.graph;
    const from = this.pickNode(0.6, p.x, p.z, warm ? 0 : 30, warm ? null : ctx, true);
    if (from < 0 || (!warm && this.bikeNear(g.x[from], g.z[from], 25))) return false;
    let to = -1;
    for (let k = 0; k < 4 && to < 0; k++) {
      const v = this.pickNode(0.3, p.x, p.z, 0, null, true);
      if (v >= 0 && hyp(g.x[v] - g.x[from], g.z[v] - g.z[from]) > 90) to = v;
    }
    if (to < 0) return false;
    const path = this.pathTo(from, to, true);
    if (!path || path.length < 2) return false;
    const r = this.makeRoute(path, null, null, END.node, -1);
    if (r.cum[r.n - 1] < 60) return false;
    const i = this.newAgent(KIND.pathBike);
    if (i < 0) return false;
    this.placeOnRoute(i, r, warm ? range(this.rng, 0.05, 0.8) * r.cum[r.n - 1] : 0);
    if (warm) this.avoidCrossingStart(i);
    this.stats.spawnBike++;
    return true;
  }

  /**
   * Cyclist line, right of the centre line in the direction of travel (the shared lane layout, lanes.ts): in the
   * spare room between the travel lanes and the kerb when there is any, else along the right edge of the
   * kerbside lane, clear of a car in the middle of it.
   */
  private kerbOffset(e: RoadEdge, forward: boolean): number {
    const L = edgeLayout(e);
    const edge = forward ? L.bandRight : -L.bandLeft;
    const kerb = L.kerbRight;
    const park = forward ? e.parkingAB : e.parkingBA;
    if (!park && kerb - edge >= 1.0) return edge + (kerb - edge) / 2;
    return Math.max(0.8, edge - 0.4);
  }

  private spawnRoadBike(ctx: StepContext, warm: boolean): boolean {
    const L = this.local;
    if (!L.roadNodes.length) return false;
    const node = L.roadNodes[Math.floor(this.rng() * L.roadNodes.length)];
    const nd = this.rNodes[node];
    if (!warm && (ctx.inView(nd.x, nd.y + 1, nd.z) || hyp(nd.x - ctx.player.x, nd.z - ctx.player.z) < 40)) return false;
    // Cyclists come one at a time, not in a train: none starts within 35 m of another.
    if (!warm && this.bikeNear(nd.x, nd.z, 35)) return false;
    const r = this.roadRoute(node);
    if (!r) return false;
    const i = this.newAgent(KIND.roadBike);
    if (i < 0) return false;
    this.placeOnRoute(i, r, warm ? range(this.rng, 0.05, 0.6) * r.cum[r.n - 1] : 0);
    if (warm) {
      // Spread along the ride, clear of other cyclists (a bunch at one light reads as a queue).
      for (let t = 0; t < 4 && this.bikeNear(this.x[i], this.z[i], 25, i); t++) this.placeOnRoute(i, r, range(this.rng, 0.05, 0.9) * r.cum[r.n - 1]);
      if (this.bikeNear(this.x[i], this.z[i], 25, i)) { this.remove(i); return false; }
    }
    this.stats.spawnBike++;
    return true;
  }

  /** Is a cyclist (other than `skip`) within r metres? */
  private bikeNear(x: number, z: number, r: number, skip = -1): boolean {
    for (let j = 0; j < this.n; j++) if (j !== skip && this.kind[j] !== KIND.walker && hyp(this.x[j] - x, this.z[j] - z) < r) return true;
    return false;
  }

  /** A ride along road edges from a node: mostly straight on, never back the way it came, one-ways respected. */
  private roadRoute(start: number): Route | null {
    const xs: number[] = [], zs: number[] = [], ys: number[] = [], kinds: number[] = [], cross: number[] = [], lats: number[] = [];
    const stops: StopPoint[] = [];
    let node = start, prevEdge = -1, total = 0;
    for (let hop = 0; hop < 10 && total < 420; hop++) {
      const opts = this.rAdj[node].filter((e) => {
        if (e === prevEdge) return false;
        const E = this.rEdges[e];
        if (E.kind === 'service') return false;
        return E.a === node ? E.lanesAB > 0 : E.lanesBA > 0;
      });
      if (!opts.length) break;
      // Prefer going straight on.
      let e = opts[0];
      if (prevEdge >= 0 && opts.length > 1) {
        const P = this.rEdges[prevEdge];
        const pin = P.a === node ? P.points[1] : P.points[P.points.length - 2];
        const nd = this.rNodes[node];
        const hx = nd.x - pin[0], hz = nd.z - pin[1], hl = hyp(hx, hz) || 1;
        let best = -Infinity;
        for (const c of opts) {
          const E = this.rEdges[c];
          const q = E.a === node ? E.points[1] : E.points[E.points.length - 2];
          const qx = q[0] - nd.x, qz = q[1] - nd.z, ql = hyp(qx, qz) || 1;
          const sc = (hx * qx + hz * qz) / (hl * ql) + this.rng() * 0.9;
          if (sc > best) { best = sc; e = c; }
        }
      } else e = opts[Math.floor(this.rng() * opts.length)];
      const E = this.rEdges[e];
      const fwd = E.a === node;
      const pts = fwd ? E.points : [...E.points].reverse();
      const off = this.kerbOffset(E, fwd);
      const base = xs.length;
      for (let k = 0; k < pts.length; k++) {
        const [ax, az] = pts[Math.max(0, k - 1)], [bx, bz] = pts[Math.min(pts.length - 1, k + 1)];
        const dl = hyp(bx - ax, bz - az) || 1;
        const rx = -(bz - az) / dl, rz = (bx - ax) / dl;
        if (k === 0 && base > 0) continue;
        xs.push(pts[k][0] + rx * off); zs.push(pts[k][1] + rz * off); ys.push(Number.NaN);
        if (xs.length > 1) { kinds.push(SEG_ROAD); cross.push(-1); lats.push(0.3); }
      }
      const endNode = fwd ? E.b : E.a;
      // Arc length so far (approximate, recomputed exactly in packRoute; stops use it relative to the end).
      let segLen = 0;
      for (let k = base; k + 1 < xs.length; k++) segLen += hyp(xs[k + 1] - xs[k], zs[k + 1] - zs[k]);
      const sEnd = total + segLen + (base > 0 ? hyp(xs[base] - xs[base - 1], zs[base] - zs[base - 1]) : 0);
      this.crossings.forEach((c, ci) => {
        if (c.edge !== e) return;
        const t = fwd ? c.t : 1 - c.t;
        stops.push({ s: total + t * (sEnd - total) - 2.5 - c.width / 2, kind: STOP.crossing, node: -1, edge: e, crossing: ci });
      });
      const nodeCtl = this.rNodes[endNode].control;
      const ctl = nodeCtl === 'signal' ? 'signal' : this.approach.size ? this.approach.get(endNode * 65536 + e) ?? 'none' : nodeCtl;
      if (ctl === 'signal' || ctl === 'stop') {
        let w = 0;
        for (const o of this.rAdj[endNode]) if (o !== e) w = Math.max(w, this.rEdges[o].width);
        stops.push({ s: sEnd - w / 2 - 3.5, kind: ctl === 'signal' ? STOP.signal : STOP.stop, node: endNode, edge: e, crossing: -1 });
      }
      total = sEnd;
      prevEdge = e;
      node = endNode;
    }
    if (xs.length < 2 || total < 40) return null;
    const r = this.packRoute(xs, zs, ys, kinds, cross, lats);
    r.stops = stops.sort((a, b) => a.s - b.s);
    return r;
  }

  private avoidCrossingStart(i: number): void {
    const r = this.routes[i];
    if (!r) return;
    const k = this.seg[i];
    if (r.kind[k] === EK.crossing || (k + 1 < r.n - 1 && r.kind[k + 1] === EK.crossing)) {
      const s = r.cum[Math.min(r.n - 1, k + 2)] + 1.5;
      if (s < r.cum[r.n - 1]) this.placeOnRoute(i, r, s);
    }
  }

  // -------------------------------------------------------------------------------------------------------
  // Population

  private manage(ctx: StepContext): void {
    const p = ctx.player;
    const surge = doorSurge(ctx.hours, ctx.weekday);
    this.hourNow = ctx.hours; this.weekdayNow = ctx.weekday;
    for (let z = 0; z < ZONES; z++) this.zoneNow[z] = ZONE_DENSITY[z] * zoneActivity(z, ctx.hours, ctx.weekday);
    const T = this.target(ctx.hours, ctx.weekday);
    this.stats.target = T;
    const h = ctx.hours, day = h > 8.5 && h < 19.5;
    const weekend = isWeekend(ctx.weekday);
    const P = this.plazas;
    for (const pl of P) pl.have = 0;
    let bikes = 0, chat = 0, sit = 0, far = 0, nearRing = 0;
    this.zoneHave.fill(0);
    for (let i = 0; i < this.n; i++) {
      const d = hyp(this.x[i] - p.x, this.z[i] - p.z);
      if (d > NEAR_R) far++;
      else if (d < NEAR_RING) nearRing++;
      if (this.kind[i] !== KIND.walker) { bikes++; continue; }
      const st = this.state[i];
      if (st === ST.chat) { chat++; continue; }
      if (st === ST.sit) { sit++; continue; }
      // Walkers on a plaza count toward the plaza, the rest toward the kind of place they set out from.
      const k = P.length && d < NEAR_R ? this.plazaAt(this.x[i], this.z[i]) : -1;
      if (k >= 0) P[k].have++;
      else this.zoneHave[this.home[i]]++;
    }
    // Shares of the target: walkways by kind of place, plazas by area; and the part within the inner ring.
    const coreAct = this.zoneNow[ZONE.core] / ZONE_DENSITY[ZONE.core];
    let all = 0, near = 0;
    for (let z = 0; z < ZONES; z++) { all += this.zoneLen[z] * this.zoneNow[z]; near += this.zoneLenNear[z] * this.zoneNow[z]; }
    for (const pl of P) { all += pl.reach * pl.cell * pl.density * coreAct; near += pl.reachNear * pl.cell * pl.density * coreAct; }
    const share = all > 0 ? T / all : 0;
    const plazaWant = P.map((pl) => pl.reach * pl.cell * pl.density * coreAct * share);
    const shopShare = all > 0 ? (this.zoneLen[ZONE.commercial] * this.zoneNow[ZONE.commercial]) / all : 0;
    for (let z = 0; z < ZONES; z++) this.zoneWant[z] = this.zoneLen[z] * this.zoneNow[z] * share;
    this.campusShare = all > 0 ? 1 - shopShare - (this.zoneLen[ZONE.residential] * this.zoneNow[ZONE.residential]) / all : 1;
    this.wantNear = near * share;
    this.stats.near = nearRing; this.stats.nearWant = Math.round(this.wantNear);
    let count = this.n - far;
    this.count = count;
    const evening = h > 18.5 || h < 1.5;
    const groupWant = T * ((day ? (weekend ? 0.16 : 0.12) : 0.05) * (1 - 0.5 * surge) + (evening ? 0.18 * shopShare : 0));
    const sitWant = Math.min(this.local.seats.length * (day ? 0.3 : 0.08), T * 0.12);
    const bikeWant = T * 0.07;
    // Short of people where the camera looks (after walking or flying a long way): new ones start in the inner ring.
    const nearShort = () => nearRing < this.wantNear * 0.8 - 1;
    const plazaGap = (): number => {
      let best = -1, gap = 0;
      for (let k = 0; k < P.length; k++) { const g = plazaWant[k] - P[k].have; if (g > gap) { gap = g; best = k; } }
      return best;
    };
    const fill = (warm: boolean, budget: number) => {
      let made = 0, fails = 0;
      while (made < budget && this.n < this.cap && fails < 12 && (count < T || (nearShort() && count < T * 1.3 + 10))) {
        let ok = false;
        const before = this.n;
        if (bikes < bikeWant) {
          ok = this.local.roadNodes.length && this.rng() < 0.5 ? this.spawnRoadBike(ctx, warm) : this.spawnPathBike(ctx, warm);
          if (ok) bikes++;
          else if (fails > 4) bikes = bikeWant;
        } else if (chat < groupWant && this.rng() < 0.7) {
          ok = this.spawnGroup(ctx, warm);
          if (ok) chat += this.n - before;
          else if (fails > 4) chat = groupWant;
        } else if (sit < sitWant && this.rng() < 0.6) {
          ok = this.spawnSitter(ctx, warm);
          if (ok) sit++;
          else if (fails > 4) sit = sitWant;
        } else {
          // Plaza or walkway, in proportion to what each is short of.
          const k = plazaGap();
          let lin = 0;
          for (let z = 0; z < ZONES; z++) lin += Math.max(0, this.zoneWant[z] - this.zoneHave[z]);
          const pg = k >= 0 ? plazaWant[k] - P[k].have : 0;
          if (k >= 0 && this.rng() * (pg + lin) < pg) ok = this.spawnPlazaWalker(ctx, surge, warm, k);
          if (!ok) ok = this.spawnWalkerFrom(ctx, surge, warm, nearShort() ? NEAR_RING : Infinity) >= 0;
        }
        if (ok) {
          made++;
          for (let j = before; j < this.n; j++) {
            count++;
            if (hyp(this.x[j] - p.x, this.z[j] - p.z) < NEAR_RING) nearRing++;
          }
        } else fails++;
      }
    };
    if (!this.warmed) {
      this.warmed = true;
      if (this.warm) {
        // A clock jump fills only part of the shortfall at once; the rest arrive from doors and out of view.
        const goal = Math.round(this.n + Math.max(0, T - count) * this.warmShare);
        this.warmShare = 1;
        this.warmRoutes = [];
        for (let k = 0; k < 40 && this.n < goal; k++) { this.searchesThisStep = 0; this.expandThisStep = 0; fill(true, goal - this.n); }
        this.warmRoutes = [];
        return;
      }
    }
    const rate = 3 + 45 * surge + Math.max(0, T - count) / 6 + (nearShort() ? 10 : 0);
    this.spawnAcc = Math.min(this.spawnAcc + rate * ctx.dt, 8);
    if ((count < T || nearShort()) && this.spawnAcc >= 1) {
      const want = Math.floor(this.spawnAcc);
      const before = this.n;
      fill(false, want);
      this.spawnAcc -= Math.max(1, this.n - before);
      if (this.spawnAcc < 0) this.spawnAcc = 0;
    }
    // People beyond NEAR_R no longer count: out of view, they go.
    if (far > 0) {
      for (let i = this.n - 1, budget = 4; i >= 0 && budget > 0; i--) {
        if (this.state[i] === ST.knock) continue;
        const d = hyp(this.x[i] - p.x, this.z[i] - p.z);
        if (d > NEAR_R && !ctx.inView(this.x[i], this.y[i] + 0.9, this.z[i])) { this.remove(i); budget--; }
      }
    }
    // Most of the crowd where the camera looks: walkers out of view and away from the player make room for
    // new ones, who start just out of view and often head into it.
    if (this.frame % 10 === 0) {
      let seen = 0;
      for (let i = 0; i < this.n; i++) if (ctx.inView(this.x[i], this.y[i] + 0.9, this.z[i])) seen++;
      this.seen = seen;
    }
    this.recycleAcc = Math.min(this.recycleAcc + ctx.dt * (nearShort() ? 12 : 6), 6);
    if (this.seen < this.n * 0.5 || (nearShort() && count >= T)) {
      for (let i = this.n - 1; i >= 0 && this.recycleAcc >= 1; i--) {
        if (this.kind[i] !== KIND.walker || this.state[i] !== ST.walk || this.routes[i]?.end === END.bench) continue;
        const d = hyp(this.x[i] - p.x, this.z[i] - p.z);
        if (d > Math.max(55, NEAR_RING) && !ctx.inView(this.x[i], this.y[i] + 0.9, this.z[i])) { this.remove(i); this.recycleAcc -= 1; }
      }
    }
    // Over the target (evening, a time jump): send people home out of view, outer ring first while the inner
    // ring is short.
    this.removeAcc = Math.min(this.removeAcc + ctx.dt * 10, 10);
    if (count > T * 1.05 + 2) {
      const minD = nearRing <= this.wantNear ? NEAR_RING : 20;
      for (let i = this.n - 1; i >= 0 && this.removeAcc >= 1 && count > T; i--) {
        if (this.state[i] === ST.knock) continue;
        const d = hyp(this.x[i] - p.x, this.z[i] - p.z);
        if (d > minD && d <= NEAR_R && !ctx.inView(this.x[i], this.y[i] + 0.9, this.z[i])) { this.remove(i); this.removeAcc -= 1; count--; }
      }
      // Well over: chats wrap up and sitters get going a little sooner.
      if (count > T * 1.5 + 5 && this.frame % 30 === 0) {
        for (const gr of this.groups.values()) gr.until = Math.min(gr.until, this.time + 20 + this.rng() * 20);
        for (let i = 0; i < this.n; i++) {
          if (this.state[i] === ST.sit || this.state[i] === ST.chat) this.leaveAt[i] = Math.min(this.leaveAt[i], this.time + 20 + this.rng() * 30);
        }
      }
    }
    this.count = count;
  }

  // -------------------------------------------------------------------------------------------------------
  // Step

  step(ctxIn: StepContext): void {
    const ch = this.chaos;
    // Scooter Chaos runs on a busy weekday whatever the real date is.
    const ctx = ch && ch.weekday !== null && ch.weekday !== ctxIn.weekday ? { ...ctxIn, weekday: ch.weekday } : ctxIn;
    const dt = Math.min(0.1, Math.max(0, ctx.dt));
    this.time += dt;
    this.frame++;
    this.searchesThisStep = 0;
    this.expandThisStep = 0;
    this.stats.lastSpawnInViewNotDoor = 0;
    const p = ctx.player;
    // A long jump (fast travel): start over around the new spot.
    if (ctx.cut || (Number.isFinite(this.lastPlayer.x) && hyp(p.x - this.lastPlayer.x, p.z - this.lastPlayer.z) > 120)) {
      for (let i = this.n - 1; i >= 0; i--) this.remove(i);
      this.groups.clear();
      this.seatOcc.fill(0);
      this.warmed = false;
      this.warmShare = 1;
      this.local.t = -1e9;
    }
    this.lastPlayer.x = p.x; this.lastPlayer.z = p.z;
    this.refreshLocal(p.x, p.z);
    if (this.auto) this.manage(ctx);
    if (dt <= 0) { this.writeCrossings(); this.writeRoadCyclists(); return; }

    this.buildGrid();
    this.prevX.set(this.x.subarray(0, this.n));
    this.prevZ.set(this.z.subarray(0, this.n));
    const gone: number[] = [];
    const pSpeed = hyp(p.vx, p.vz);
    for (let i = 0; i < this.n; i++) {
      // Far away and out of view: gone.
      const dP = hyp(this.x[i] - p.x, this.z[i] - p.z);
      if (this.auto && dP > RADIUS + 20 && (dP > RADIUS + 150 || !ctx.inView(this.x[i], this.y[i] + 0.9, this.z[i]))) { gone.push(i); continue; }
      if (ch) this.chaosContact(i, p, pSpeed, dP, dt, ch);
      else this.contact(i, p, pSpeed, dP);
      switch (this.state[i]) {
        case ST.chat: this.updateChat(i, dt, ctx); break;
        case ST.sit: this.updateSit(i, dt, ctx); break;
        case ST.stagger: this.updateStagger(i, dt); break;
        case ST.knock: if (this.updateKnock(i, dt, ctx, p)) gone.push(i); break;
        default: if (this.updateMove(i, dt, ctx, p, dP)) gone.push(i);
      }
      this.updateLook(i, dt, p, dP, pSpeed);
    }
    this.separate();
    for (let i = 0; i < this.n; i++) this.finish(i, dt);
    // Remove from the highest index down so swaps don't disturb pending removals.
    gone.sort((a, b) => b - a);
    for (const i of gone) this.remove(i);
    this.writeCrossings();
    this.writeRoadCyclists();
    let waiting = 0;
    for (let i = 0; i < this.n; i++) if (this.state[i] === ST.wait) waiting++;
    this.stats.waiting = waiting;
  }

  /** Publishes the cyclists riding on the road (shared.roadCyclists), so vehicles keep behind them. */
  private writeRoadCyclists(): void {
    const out = this.shared.roadCyclists;
    if (!out) return;
    let n = 0;
    const cap = out.x.length;
    for (let i = 0; i < this.n && n < cap; i++) {
      if (this.kind[i] !== KIND.roadBike) continue;
      out.x[n] = this.x[i]; out.y[n] = this.y[i]; out.z[n] = this.z[i];
      out.vx[n] = this.vx[i]; out.vz[n] = this.vz[i];
      n++;
    }
    out.count = n;
  }

  private writeCrossings(): void {
    const use = this.shared.crossingUse;
    use.fill(0);
    for (let i = 0; i < this.n; i++) {
      const c = this.xing[i];
      if (c >= 0 && c < use.length) use[c]++;
    }
  }

  private buildGrid(): void {
    this.head.fill(-1);
    for (let i = 0; i < this.n; i++) {
      const h = hash2(Math.floor(this.x[i] / 2.5), Math.floor(this.z[i] / 2.5));
      this.next[i] = this.head[h];
      this.head[h] = i;
    }
  }

  /** Crossing index for the run of crossing segments containing segment k (-1 if none is mapped). */
  private crossingAt(r: Route, k: number): number {
    for (let q = k; q < r.n - 1 && r.kind[q] === EK.crossing; q++) if (r.cross[q] >= 0) return r.cross[q];
    for (let q = k - 1; q >= 0 && r.kind[q] === EK.crossing; q--) if (r.cross[q] >= 0) return r.cross[q];
    return -1;
  }

  private permitted(c: number): boolean {
    if (c < 0 || c >= this.crossings.length) return true;
    if (this.crossings[c].signal) return this.shared.signals.walk(c);
    return (this.shared.crossingTraffic[c] ?? 0) === 0;
  }

  /** The player running into someone: they stagger back a step. */
  private contact(i: number, p: PlayerInput, pSpeed: number, dP: number): void {
    const st = this.state[i];
    if (this.kind[i] !== KIND.walker || st === ST.sit || st === ST.stagger) return;
    if (dP > 0.66 || pSpeed < 2) return;
    const ux = p.vx / pSpeed, uz = p.vz / pSpeed;
    // Shoved along the player's direction and a little away from them.
    const ax = (this.x[i] - p.x) / Math.max(dP, 1e-3), az = (this.z[i] - p.z) / Math.max(dP, 1e-3);
    const k = Math.min(2.2, 0.9 + pSpeed * 0.25);
    this.stagVX[i] = (ux * 0.7 + ax * 0.5) * k;
    this.stagVZ[i] = (uz * 0.7 + az * 0.5) * k;
    this.prevState[i] = st === ST.chat ? ST.chat : ST.walk;
    this.state[i] = ST.stagger;
    this.stagT[i] = 0.9;
    this.lookT[i] = 2.2;
  }

  private updateStagger(i: number, dt: number): void {
    const t = 0.9 - this.stagT[i];
    const decay = Math.exp(-4.5 * t);
    this.vx[i] = this.stagVX[i] * decay;
    this.vz[i] = this.stagVZ[i] * decay;
    this.x[i] += this.vx[i] * dt;
    this.z[i] += this.vz[i] * dt;
    this.clampCorridor(i);
    this.stagT[i] -= dt;
    if (this.stagT[i] <= 0) {
      this.stagT[i] = 0;
      this.state[i] = this.prevState[i];
      if (this.state[i] === ST.walk && !this.routes[i]) this.state[i] = ST.walk;
    }
  }

  // -------------------------------------------------------------------------------------------------------
  // Scooter Chaos: knockdowns

  /** The scooter meeting someone: a knockdown scaled by the closing speed, or a near miss. */
  private chaosContact(i: number, p: PlayerInput, pSpeed: number, dP: number, dt: number, ch: ChaosLink): void {
    if (this.kCool[i] > 0) this.kCool[i] = Math.max(0, this.kCool[i] - dt);
    if (this.nmCool[i] > 0) this.nmCool[i] = Math.max(0, this.nmCool[i] - dt);
    const st = this.state[i];
    if (st === ST.knock && this.kT[i] < 0.6) return;
    const R = ch.radius + (this.kind[i] === KIND.walker ? 0.28 : 0.45);
    if (dP > R + 1.3 || pSpeed < 1) return;
    const ax = (this.x[i] - p.x) / Math.max(dP, 1e-3), az = (this.z[i] - p.z) / Math.max(dP, 1e-3);
    const closing = (p.vx - this.vx[i]) * ax + (p.vz - this.vz[i]) * az;
    if (dP < R) {
      if (this.kCool[i] > 0 || closing < 0.6) return;
      const ux = p.vx / pSpeed, uz = p.vz / pSpeed;
      let dx = ux * 0.75 + ax * 0.45, dz = uz * 0.75 + az * 0.45;
      const dl = hyp(dx, dz) || 1;
      dx /= dl; dz /= dl;
      const sev = clamp((closing - 0.6) / 8.5, 0.06, 1) + (ch.air ? 0.25 : 0);
      this.knock(i, Math.min(1, sev), dx, dz, 0, ch.air, ch);
      this.kCool[i] = 0.9;
    } else if (pSpeed > 6.5 && closing > 2 && st !== ST.knock && this.nmCool[i] <= 0 && dP < R + 0.7) {
      // Shaved past at speed: they flinch, and it counts.
      this.nmCool[i] = 8;
      ch.events.push({ type: 'nearMiss', x: this.x[i], y: this.y[i], z: this.z[i], id: this.id[i], sev: 0, chain: 0, air: ch.air, crowd: 0, bike: this.kind[i] !== KIND.walker });
      if (this.kind[i] === KIND.walker && (st === ST.walk || st === ST.wait)) {
        this.stagVX[i] = ax * 1.6; this.stagVZ[i] = az * 1.6;
        this.prevState[i] = ST.walk;
        this.state[i] = ST.stagger;
        this.stagT[i] = 0.9;
      }
      this.lookT[i] = 2;
    }
  }

  /** Knocks person i down along (dx, dz) (unit). `chain`: pins down a bowling chain (0 = hit by the player). */
  knock(i: number, sev: number, dx: number, dz: number, chain: number, air: boolean, ch: ChaosLink | null = this.chaos): void {
    if (i < 0 || i >= this.n || !(sev > 0)) return;
    const st = this.state[i];
    // A long pile-up never keeps anyone down: past the cap they shrug further bumps off.
    if (st === ST.knock && this.kAge[i] > MAX_KNOCK) return;
    if (st !== ST.knock) {
      this.prevState[i] = st === ST.chat ? ST.chat : st === ST.sit ? ST.sit : ST.walk;
      this.kAge[i] = 0;
      if (this.kind[i] !== KIND.walker) { this.kbX[i] = this.x[i]; this.kbZ[i] = this.z[i]; this.kbYaw[i] = this.yaw[i]; }
      if (st === ST.chat) {
        const gr = this.groups.get(this.group[i]);
        if (gr) gr.until = Math.min(gr.until, this.time);
      }
      if (st === ST.sit) { this.freeSeat(i); this.sitK[i] = 0; }
    } else sev = Math.max(sev, this.kSev[i] * 0.8);
    // Cyclists always come off the bike (a wobble on a bike reads as nothing happening).
    if (this.kind[i] !== KIND.walker) sev = Math.max(sev, LIGHT + 0.02);
    // They end up facing back up the hit and fall backwards along it; the spin starts from where they faced.
    const finalYaw = Math.atan2(dx, dz);
    let spin = wrapAngle(this.yaw[i] - finalYaw);
    if (sev > 0.6 && this.rng() < 0.5) spin += (spin >= 0 ? 1 : -1) * TAU;
    this.kSpin[i] = spin;
    this.yaw[i] = finalYaw;
    const v = launchSpeed(sev);
    this.kVX[i] = dx * v; this.kVZ[i] = dz * v;
    this.vx[i] = this.kVX[i]; this.vz[i] = this.kVZ[i];
    this.kT[i] = 0; this.kSev[i] = sev; this.kChain[i] = chain; this.kSaid[i] = 0;
    // Not bowled over again for a moment after getting up.
    this.kCool[i] = Math.max(this.kCool[i], knockLength(sev, this.seed[i]) + 1.5);
    this.state[i] = ST.knock;
    this.stagT[i] = 0; this.lookT[i] = 0; this.talk[i] = 0;
    if (this.kind[i] === KIND.walker) this.xing[i] = -1;
    if (!ch) return;
    let crowd = 0;
    for (let j = 0; j < this.n; j++) {
      if (j === i) continue;
      const ddx = this.x[j] - this.x[i], ddz = this.z[j] - this.z[i];
      if (ddx * ddx + ddz * ddz < 16) crowd++;
    }
    ch.events.push({ type: 'hit', x: this.x[i], y: this.y[i], z: this.z[i], id: this.id[i], sev, chain, air, crowd, bike: this.kind[i] !== KIND.walker });
    this.bystanders(i, ch);
  }

  /** Everyone nearby reacts: jump aside, scatter from groups, point, one of them shouts. */
  private bystanders(i: number, ch: ChaosLink): void {
    const x = this.x[i], z = this.z[i];
    let shoutJ = -1, shoutD = Infinity;
    for (let j = 0; j < this.n; j++) {
      if (j === i || this.state[j] === ST.knock) continue;
      const dx = this.x[j] - x, dz = this.z[j] - z, d = hyp(dx, dz);
      if (d > 8) continue;
      this.lookT[j] = 2.4;
      const st = this.state[j];
      const ux = d > 1e-3 ? dx / d : 1, uz = d > 1e-3 ? dz / d : 0;
      if (st === ST.chat && (this.group[j] === this.group[i] || d < 4.5)) {
        // The group breaks up: everyone hops back and heads off.
        const gr = this.groups.get(this.group[j]);
        if (gr) gr.until = Math.min(gr.until, this.time);
        this.leaveAt[j] = this.time + 0.3 + this.rng() * 0.7;
        this.stagVX[j] = ux * 2.6; this.stagVZ[j] = uz * 2.6;
        this.prevState[j] = ST.chat;
        this.state[j] = ST.stagger;
        this.stagT[j] = 0.9;
      } else if ((st === ST.walk || st === ST.wait) && this.kind[j] === KIND.walker && d < 3.5) {
        // Jump out of the way.
        this.stagVX[j] = ux * 2.8; this.stagVZ[j] = uz * 2.8;
        this.prevState[j] = ST.walk;
        this.state[j] = ST.stagger;
        this.stagT[j] = 0.9;
      } else if (this.kind[j] === KIND.walker && this.rng() < (st === ST.sit ? 0.7 : 0.4)) {
        this.pointT[j] = 1.4 + this.rng();
      }
      if (d > 2.5 && d < shoutD && this.kind[j] === KIND.walker) { shoutD = d; shoutJ = j; }
    }
    if (shoutJ >= 0 && this.rng() < 0.75) {
      ch.events.push({ type: 'shout', x: this.x[shoutJ], y: this.y[shoutJ], z: this.z[shoutJ], id: this.id[shoutJ], sev: 0, chain: 0, air: false, crowd: 0, bike: false, word: onlookerWord(this.rng()), onlooker: true });
    }
  }

  /** One step of a knockdown. Returns true when the person should leave the simulation. */
  private updateKnock(i: number, dt: number, ctx: StepContext, p: PlayerInput): boolean {
    this.kT[i] += dt;
    this.kAge[i] += dt;
    const sev = this.kSev[i];
    const smp = knockAt(sev, this.seed[i], this.kT[i], this.ks);
    if (smp.phase === KP.done || this.kAge[i] > MAX_KNOCK * 2) return this.endKnock(i, ctx);
    const m = knockMotion(sev, smp);
    this.vx[i] = this.kVX[i] * m; this.vz[i] = this.kVZ[i] * m;
    this.x[i] += this.vx[i] * dt; this.z[i] += this.vz[i] * dt;
    const sp = hyp(this.vx[i], this.vz[i]);
    // Flying into people bowls them over too.
    if (sp > 2.2 && this.kChain[i] < MAX_CHAIN && (smp.phase === KP.fly || smp.phase === KP.slide || smp.phase === KP.stumble)) {
      const ux = this.vx[i] / sp, uz = this.vz[i] / sp;
      for (let j = 0; j < this.n; j++) {
        if (j === i || this.state[j] === ST.knock || this.kCool[j] > 0) continue;
        const dx = this.x[j] - this.x[i], dz = this.z[j] - this.z[i];
        if (dx > 0.62 || dx < -0.62 || dz > 0.62 || dz < -0.62 || dx * dx + dz * dz > 0.62 * 0.62) continue;
        if (dx * ux + dz * uz < -0.1) continue;
        this.knock(j, Math.min(1, sp / 8.5) * 0.7, ux, uz, this.kChain[i] + 1, false);
        // The flyer loses much of their speed to the pin.
        this.kVX[i] *= 0.6; this.kVZ[i] *= 0.6;
      }
    }
    // A cyclist walks back to the bike once up.
    if (this.kind[i] !== KIND.walker && smp.phase >= KP.rise) {
      const k = Math.min(1, dt * 2.5);
      this.x[i] += (this.kbX[i] - this.x[i]) * k; this.z[i] += (this.kbZ[i] - this.z[i]) * k;
    }
    // Brushing off and telling the rider what they think, facing them.
    if (smp.phase === KP.brush || smp.phase === KP.react) {
      const want = Math.atan2(-(p.x - this.x[i]), -(p.z - this.z[i]));
      this.yaw[i] += wrapAngle(want - this.yaw[i]) * Math.min(1, dt * 4);
    }
    if (smp.phase === KP.react && this.kSaid[i] === 0) {
      this.kSaid[i] = 1;
      this.chaos?.events.push({ type: 'shout', x: this.x[i], y: this.y[i], z: this.z[i], id: this.id[i], sev, chain: 0, air: false, crowd: 0, bike: this.kind[i] !== KIND.walker, word: shoutFor(this.seed[i]) });
    }
    return false;
  }

  /** Up again: back to the ride, the chat, or a fresh walk from here. Returns true when they leave instead. */
  private endKnock(i: number, ctx: StepContext): boolean {
    this.vx[i] = 0; this.vz[i] = 0;
    this.kT[i] = 0; this.kAge[i] = 0; this.kSpin[i] = 0;
    if (this.kind[i] !== KIND.walker) {
      this.x[i] = this.kbX[i]; this.z[i] = this.kbZ[i]; this.yaw[i] = this.kbYaw[i];
      this.state[i] = ST.walk;
      return !this.routes[i];
    }
    const gr = this.groups.get(this.group[i]);
    if (this.prevState[i] === ST.chat && gr && this.time < gr.until && this.time < this.leaveAt[i]) { this.state[i] = ST.chat; return false; }
    this.freeSeat(i);
    this.leave(i, ctx);
    if (this.state[i] === ST.walk) return false;
    // Nowhere to walk to from here (rare): carry on along the old route if there is one, else leave.
    if (this.routes[i]) { this.state[i] = ST.walk; return false; }
    return true;
  }

  private updateChat(i: number, dt: number, ctx: StepContext): void {
    const gr = this.groups.get(this.group[i]);
    if (!gr || this.time >= this.leaveAt[i]) { this.leave(i, ctx); return; }
    // Something solid now stands here (club tables come out in the morning): break up and walk on.
    if (this.solids && ((this.frame + i) % 30) === 0) {
      const tx = gr.x + Math.cos(this.gAngle[i]) * gr.r, tz = gr.z + Math.sin(this.gAngle[i]) * gr.r;
      if (!this.solids.capsuleFree(tx, this.y[i], tz, 0.25, 1.6)) { gr.until = Math.min(gr.until, this.time); this.leaveAt[i] = this.time; }
    }
    // Hold the place in the circle (drift back if pushed), face the middle.
    const tx = gr.x + Math.cos(this.gAngle[i]) * gr.r, tz = gr.z + Math.sin(this.gAngle[i]) * gr.r;
    this.vx[i] = (tx - this.x[i]) * 1.5; this.vz[i] = (tz - this.z[i]) * 1.5;
    this.x[i] += this.vx[i] * dt; this.z[i] += this.vz[i] * dt;
    if (this.time > gr.nextTalk) {
      gr.speaker = Math.floor(this.rng() * gr.size);
      gr.nextTalk = this.time + range(this.rng, 2.5, 7);
    }
    const speaking = gr.speaker === this.gSlot[i];
    this.talk[i] += ((speaking ? 1 : 0) - this.talk[i]) * Math.min(1, dt * 3);
    const face = Math.atan2(-(gr.x - this.x[i]), -(gr.z - this.z[i]));
    this.yaw[i] += wrapAngle(face - this.yaw[i]) * Math.min(1, dt * 2);
  }

  private updateSit(i: number, dt: number, ctx: StepContext): void {
    if (this.time >= this.leaveAt[i]) {
      this.sitK[i] -= dt / 0.9;
      if (this.sitK[i] <= 0) { this.sitK[i] = 0; this.leave(i, ctx); }
      return;
    }
    this.sitK[i] = Math.min(1, this.sitK[i] + dt / 0.9);
    const s = this.seat[i];
    if (s >= 0) {
      const b = this.benches[s >> 1];
      this.x[i] += (this.seatX(s) - this.x[i]) * Math.min(1, dt * 4);
      this.z[i] += (this.seatZ(s) - this.z[i]) * Math.min(1, dt * 4);
      this.yaw[i] += wrapAngle(b.yaw - this.yaw[i]) * Math.min(1, dt * 4);
    }
    this.vx[i] = 0; this.vz[i] = 0;
  }

  /** From standing or sitting to walking somewhere. */
  private leave(i: number, ctx: StepContext): void {
    const g = this.graph;
    this.group[i] = -1;
    let start: [number, number] | null = [this.x[i], this.z[i]];
    if (this.seat[i] >= 0) {
      const b = this.benches[this.seat[i] >> 1];
      start = [this.x[i] - Math.sin(b.yaw) * 0.6, this.z[i] - Math.cos(b.yaw) * 0.6];
      this.x[i] = start[0]; this.z[i] = start[1];
      this.freeSeat(i);
    }
    const from = g.nearest(this.x[i], this.z[i], 30, (v) => this.endOk[v] === 1);
    const r = from >= 0 ? this.planRoute(from, start, doorSurge(ctx.hours, ctx.weekday), ctx.hours, ctx) : null;
    if (!r) {
      // Try again in a moment.
      this.leaveAt[i] = this.time + 1 + this.rng() * 2;
      if (this.state[i] === ST.chat && !this.groups.has(this.group[i])) this.state[i] = ST.chat;
      return;
    }
    this.state[i] = ST.walk;
    this.talk[i] = 0;
    this.routes[i] = r;
    this.seg[i] = 0;
    this.cleared[i] = -1;
  }

  /** Arrived at the end of the route. Returns true when the person leaves the simulation. */
  private arrive(i: number, ctx: StepContext): boolean {
    const r = this.routes[i]!;
    if (r.end === END.door) return true; // stepped inside
    if (r.end === END.bench) {
      const s = r.endRef;
      if (this.seatOcc[s] === -1 || this.seatOcc[s] === 0) { this.sitDown(i, s); this.sitK[i] = 0; return false; }
    }
    if (!this.auto) return true;
    const p = ctx.player;
    const d = hyp(this.x[i] - p.x, this.z[i] - p.z);
    if (!ctx.inView(this.x[i], this.y[i] + 0.9, this.z[i]) && (d > 60 || this.count > this.stats.target)) return true;
    if (this.kind[i] === KIND.roadBike) {
      // Ride on from where the last ride ended.
      let best = -1, bd = 12;
      this.rNodes.forEach((nd, k) => { const dd = hyp(nd.x - this.x[i], nd.z - this.z[i]); if (dd < bd) { bd = dd; best = k; } });
      const nr = best >= 0 ? this.roadRoute(best) : null;
      if (!nr) return !ctx.inView(this.x[i], this.y[i] + 0.9, this.z[i]);
      this.routes[i] = nr; this.seg[i] = 0; this.cleared[i] = -1;
      return false;
    }
    // Still in view: carry on somewhere else (retrying now and then, not every frame).
    if (this.time < this.leaveAt[i]) { this.vx[i] *= 0.8; this.vz[i] *= 0.8; return false; }
    this.leaveAt[i] = this.time + 0.6 + this.rng() * 0.8;
    const from = r.endNode >= 0 && this.endOk[r.endNode] ? r.endNode : this.graph.nearest(this.x[i], this.z[i], 30, (v) => this.endOk[v] === 1);
    let nr: Route | null = null;
    if (from >= 0 && this.kind[i] === KIND.walker) {
      // More people about than the hour wants (evening, a time jump): head somewhere out of view, and go.
      if (this.count > this.stats.target) {
        const to = this.pickNode(0.5, p.x, p.z, 40, ctx, false, 90);
        const path = to >= 0 ? this.pathTo(from, to, false) : null;
        if (path && path.length > 1) nr = this.makeRoute(path, null, null, END.node, -1);
      }
      if (!nr) nr = this.planRoute(from, null, doorSurge(ctx.hours, ctx.weekday), ctx.hours, ctx);
    }
    if (!nr) {
      if (this.kind[i] === KIND.pathBike && from >= 0) {
        const to = this.pickNode(0.3, p.x, p.z, 0, null, true);
        const path = to >= 0 ? this.pathTo(from, to, true) : null;
        if (path && path.length > 2) { this.routes[i] = this.makeRoute(path, null, null, END.node, -1); this.seg[i] = 0; this.cleared[i] = -1; return false; }
      }
      // Wait a moment and try again (stand still).
      this.vx[i] *= 0.5; this.vz[i] *= 0.5;
      return false;
    }
    this.routes[i] = nr; this.seg[i] = 0; this.cleared[i] = -1;
    return false;
  }

  /** Route following with avoidance. Returns true when the person leaves the simulation. */
  private updateMove(i: number, dt: number, ctx: StepContext, p: PlayerInput, dP: number): boolean {
    const r = this.routes[i];
    if (!r || r.n < 2) return true;
    const bike = this.kind[i] !== KIND.walker;
    const road = this.kind[i] === KIND.roadBike;
    let x = this.x[i], z = this.z[i];
    // 1. Progress along the route.
    let k = this.seg[i];
    let along = 0;
    for (;;) {
      along = (x - r.px[k]) * r.ux[k] + (z - r.pz[k]) * r.uz[k];
      if (along < r.len[k] - (bike ? 0.8 : 0.35)) {
        // Cutting a corner: already nearer the next segment than this one (past this one's middle).
        if (k + 1 < r.n - 1 && along > r.len[k] * 0.5 && !(r.kind[k + 1] === EK.crossing && this.cleared[i] < k + 1)) {
          const dk = Math.abs((x - r.px[k]) * -r.uz[k] + (z - r.pz[k]) * r.ux[k]);
          const a1 = clamp((x - r.px[k + 1]) * r.ux[k + 1] + (z - r.pz[k + 1]) * r.uz[k + 1], 0, r.len[k + 1]);
          const d1 = hyp(x - r.px[k + 1] - r.ux[k + 1] * a1, z - r.pz[k + 1] - r.uz[k + 1] * a1);
          if (d1 < dk - 0.05) { k++; continue; }
        }
        break;
      }
      if (k + 1 >= r.n - 1) {
        if (along >= r.len[k] - (bike ? 1.2 : 0.4)) { this.seg[i] = k; return this.arrive(i, ctx); }
        break;
      }
      if (r.kind[k + 1] === EK.crossing && this.cleared[i] < k + 1) break;
      k++;
    }
    this.seg[i] = k;
    along = clamp(along, 0, r.len[k]);
    const s = r.cum[k] + along;
    const remaining = r.len[k] - along;
    // 2. Crossings: permission at the kerb (the next segment, or this one when a route starts at a kerb).
    let stopAt = -1; // arc length to stop at, if any
    let waiting = false;
    const nk = r.kind[k] === EK.crossing && this.cleared[i] < k && along < 0.8 ? k
      : k + 1 < r.n - 1 && r.kind[k + 1] === EK.crossing && this.cleared[i] < k + 1 && remaining < 2.2 ? k + 1 : -1;
    if (nk >= 0) {
      // A crossing is often two walking edges (kerb, middle, kerb): once clear, the whole way over is clear.
      if (this.permitted(this.crossingAt(r, nk))) {
        let last = nk;
        while (last + 1 < r.n - 1 && r.kind[last + 1] === EK.crossing) last++;
        this.cleared[i] = last;
      }
      else { waiting = true; stopAt = Math.max(0, r.cum[nk] - 0.5); }
    }
    // Road cyclists: lights, stop signs, people on crossings.
    if (road) {
      for (const st of r.stops) {
        if (st.s < s - 0.5) continue;
        if (st.s > s + 18) break;
        let stop = false;
        if (st.kind === STOP.signal) {
          const light = this.shared.signals.vehicleLight(st.node, st.edge);
          stop = light === 'red' || (light === 'yellow' && st.s - s > 5);
        } else if (st.kind === STOP.crossing) stop = (this.shared.crossingUse[st.crossing] ?? 0) > 0;
        else if (st.kind === STOP.stop) stop = this.timer[i] < 1 && st.s - s > 0.6;
        if (stop) { stopAt = st.s; break; }
      }
      if (stopAt >= 0 && stopAt - s < 0.8) this.timer[i] += dt; else if (stopAt < 0) this.timer[i] = 0;
    }
    this.state[i] = waiting && (stopAt - s) < 1.5 ? ST.wait : ST.walk;
    // 3. Carrot ahead on the route, offset to the person's side.
    const ahead = bike ? 3.2 : LOOK_AHEAD + 0.4 * this.pref[i];
    let cs = s + ahead;
    if (stopAt >= 0) cs = Math.min(cs, stopAt);
    let kc = k;
    while (kc < r.n - 2 && cs > r.cum[kc + 1]) kc++;
    const ca = clamp(cs - r.cum[kc], 0, r.len[kc]);
    const toEnd = r.cum[r.n - 1] - s;
    const latMax = r.lat[kc];
    let latWant = this.latFor(i, latMax) + this.dodge[i];
    latWant = clamp(latWant, -latMax - 0.25, latMax + 0.25) * Math.min(1, toEnd / 3);
    let tx = r.px[kc] + r.ux[kc] * ca - r.uz[kc] * latWant;
    let tz = r.pz[kc] + r.uz[kc] * ca + r.ux[kc] * latWant;
    if (waiting) {
      // Wait on the pavement in a loose cluster along the kerb, a step or two back from it.
      const ux = r.ux[nk], uz = r.uz[nk];
      const half = Math.max(0.4, r.lat[nk] - 0.1);
      // Keep to the right half of the crosswalk mouth, leaving the left for people coming off it.
      let spread = 0.2 + ((this.seed[i] * 13.7) % 1) * Math.max(0, half - 0.2);
      const back = 0.55 + ((this.seed[i] * 7.31) % 1) * 0.8;
      // Near a corner the kerb line runs into the cross street: draw the spot in until it's clear of every road.
      for (let tries = 0; tries < 4; tries++) {
        tx = r.px[nk] - ux * back - uz * spread;
        tz = r.pz[nk] - uz * back + ux * spread;
        if (this.roads.clearance(tx, tz, 2) > 0.45) break;
        spread *= tries < 2 ? 0.5 : 0;
      }
    }
    // Desired speed: preferred, slowed to stop at a kerb or the end.
    let want = this.pref[i];
    if (waiting) want = Math.min(want, 1.4 * hyp(tx - x, tz - z));
    else if (stopAt >= 0) want = Math.min(want, Math.sqrt(2 * (bike ? 2.5 : 3) * Math.max(0, stopAt - s - 0.2)));
    if (r.end !== END.node && toEnd < 2) want = Math.min(want, 0.6 + toEnd * 0.5);
    // 4. Avoidance.
    let hx = tx - x, hz = tz - z;
    const hl = hyp(hx, hz);
    if (hl > 1e-4) { hx /= hl; hz /= hl; } else { hx = r.ux[k]; hz = r.uz[k]; }
    const rx = -hz, rzv = hx; // right normal
    let sepX = 0, sepZ = 0, dodgeWant = 0, cap = want, crowd = 0;
    const vxi = this.vx[i], vzi = this.vz[i];
    const curLat = (x - r.px[k]) * -r.uz[k] + (z - r.pz[k]) * r.ux[k];
    const roomR = latMax + 0.25 - curLat, roomL = latMax + 0.25 + curLat;
    const pr = bike ? 0.95 : 0.62;
    const onCrossing = r.kind[k] === EK.crossing;
    const ghost = this.stuck[i] > GHOST;
    const cx0 = Math.floor(x / 2.5), cz0 = Math.floor(z / 2.5);
    const reach = bike ? 7 : 3.4;
    for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++) {
      for (let j = this.head[hash2(cx0 + gx, cz0 + gz)]; j >= 0; j = this.next[j]) {
        if (j === i) continue;
        const dx = this.x[j] - x, dz = this.z[j] - z;
        if (dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
        const d = hyp(dx, dz);
        if (d > reach) continue;
        if (d < 6) crowd++;
        const standing = this.state[j] === ST.chat || this.state[j] === ST.sit || this.state[j] === ST.wait;
        // Coming off a crossing: people waiting at the kerb make way, so they only nudge us aside.
        const yieldsToMe = this.state[j] === ST.wait && onCrossing;
        const R = (this.kind[j] !== KIND.walker ? 0.95 : 0.62) + (standing ? 0.08 : 0);
        const space = Math.max(pr, R);
        if (d < space && d > 1e-4) {
          const push = (space - d) / space;
          sepX -= (dx / d) * push * 1.3; sepZ -= (dz / d) * push * 1.3;
        }
        const fwd = (dx * hx + dz * hz) / Math.max(d, 1e-4);
        if (fwd < 0.25 || d > (bike ? 7 : 3.2)) continue;
        const lj = dx * rx + dz * rzv; // + : on my right
        const lane = bike ? 1.0 : 0.72;
        if (Math.abs(lj) > lane) continue;
        const vj = this.vx[j] * hx + this.vz[j] * hz;
        const need = lane - Math.abs(lj);
        if (bike && this.kind[j] !== KIND.walker && fwd > 0.6) {
          // Bikes queue a bike length apart (at lights, behind a slower rider).
          cap = Math.min(cap, Math.max(0, (d - 2.1) * 1.2 + Math.max(0, vj)));
          continue;
        }
        if (!standing && vj < -0.3) {
          // Oncoming: both keep right.
          dodgeWant += need;
          if (d < 1.4) cap = Math.min(cap, want * 0.6);
        } else if (!standing && vj > 0.2) {
          // Same way: follow a slower one, overtake on the left when there is room.
          if (vj < want - 0.15 && d < 2.4 && roomL > 0.9) dodgeWant -= need;
          else cap = Math.min(cap, Math.max(0.15, vj + (d - 0.9) * 0.9));
        } else {
          // Standing or crossing our way: pass on the side with room, slow down a little.
          const side = Math.abs(lj) > 0.15 ? -Math.sign(lj) : roomL > roomR ? -1 : 1;
          dodgeWant += side * need;
          if (!yieldsToMe) {
            cap = Math.min(cap, Math.max(0.25, want * (0.45 + 0.2 * d)));
            if (d < 0.95 && Math.abs(lj) < 0.4) cap = Math.min(cap, Math.max(0, (d - 0.7) * 2));
          }
        }
      }
    }
    // The player: a wider berth, more if they're running or riding. (Scooter Chaos: they notice the scooter late.)
    {
      const dx = p.x - x, dz = p.z - z;
      if (dP < (this.chaos ? 2.0 : 6)) {
        const pSpeed = hyp(p.vx, p.vz);
        const R = this.chaos ? 0.4 : 0.78 + (pSpeed > 2.5 ? 0.35 : 0) + (p.onBike ? 0.5 : 0);
        if (dP < R && dP > 1e-4) {
          const push = (R - dP) / R;
          sepX -= (dx / dP) * push * 2.2; sepZ -= (dz / dP) * push * 2.2;
        }
        const fwd = (dx * hx + dz * hz) / Math.max(dP, 1e-4);
        const lj = dx * rx + dz * rzv;
        if (fwd > 0.1 && Math.abs(lj) < 1.15) {
          const side = Math.abs(lj) > 0.2 ? -Math.sign(lj) : roomL > roomR ? -1 : 1;
          const need = 1.15 - Math.abs(lj);
          dodgeWant += side * (need + 0.1);
          const room = side > 0 ? roomR : roomL;
          // Not enough room to pass: stop short of them.
          if (room < need + 0.2) cap = Math.min(cap, Math.max(0, (dP - 0.9) * 1.5));
          else cap = Math.min(cap, Math.max(0.5, want * 0.75));
        }
      }
    }
    // A free camera near the ground: pass round it like round a post, a little wider.
    const cam = ctx.camera;
    if (cam) {
      const dx = cam.x - x, dz = cam.z - z, dC = hyp(dx, dz);
      if (dC < cam.r + 4) {
        if (dC < cam.r && dC > 1e-4) {
          const push = (cam.r - dC) / cam.r;
          sepX -= (dx / dC) * push * 2.2; sepZ -= (dz / dC) * push * 2.2;
        }
        const fwd = (dx * hx + dz * hz) / Math.max(dC, 1e-4);
        const lj = dx * rx + dz * rzv;
        if (fwd > 0.1 && Math.abs(lj) < cam.r) {
          const side = Math.abs(lj) > 0.2 ? -Math.sign(lj) : roomL > roomR ? -1 : 1;
          dodgeWant += side * (cam.r - Math.abs(lj) + 0.1);
        }
      }
    }
    // Posts, trunks, benches.
    {
      const ox = Math.floor(x / 4), oz = Math.floor(z / 4);
      for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++) {
        for (let o = this.obHead[hashOb(ox + gx, oz + gz)]; o >= 0; o = this.obNext[o]) {
          const dx = this.obX[o] - x, dz = this.obZ[o] - z, R = this.obR[o] + 0.32;
          if (dx > R + 2.5 || dx < -R - 2.5 || dz > R + 2.5 || dz < -R - 2.5) continue;
          const d = hyp(dx, dz);
          if (d > R + 2.5) continue;
          if (d < R && d > 1e-4) { sepX -= (dx / d) * (R - d) / R * 1.6; sepZ -= (dz / d) * (R - d) / R * 1.6; }
          const fwd = (dx * hx + dz * hz) / Math.max(d, 1e-4);
          const lj = dx * rx + dz * rzv;
          if (fwd > 0.3 && Math.abs(lj) < R + 0.1) dodgeWant += (lj > 0 ? -1 : 1) * (R + 0.1 - Math.abs(lj));
        }
      }
    }
    // Solid props ahead (club tables, bins, kiosks): look a step ahead now and then, sidestep to a free side.
    const S = this.solids;
    if (S && !road && dP < 75 && ((this.frame + i) & 3) === 0) {
      const y = this.y[i], ax = x + hx * 1.2, az = z + hz * 1.2;
      let side = 0;
      if (!S.capsuleFree(ax, y, az, 0.3, 1.5)) {
        // Try the roomier side first; stay within the walkway (plus a little).
        const first = roomL > roomR ? -1 : 1;
        for (const off of [0.9 * first, -0.9 * first, 1.6 * first, -1.6 * first]) {
          if (Math.abs(curLat + off) > latMax + 1.0) continue;
          if (S.capsuleFree(ax + rx * off, y, az + rzv * off, 0.3, 1.5)) { side = off; break; }
        }
        if (side === 0) cap = Math.min(cap, 0.4);
      }
      if (side !== 0) this.cdodge[i] = side;
    }
    if (this.cdodge[i] !== 0) {
      dodgeWant += this.cdodge[i];
      const c = this.cdodge[i], dec = dt * 1.2;
      this.cdodge[i] = Math.abs(c) <= dec ? 0 : c - Math.sign(c) * dec;
    }
    // Road cyclists: brake behind a car or bus ahead; never inside one.
    const V = this.vehicles;
    if (V && road) {
      if (((this.frame + i) & 1) === 0) {
        // Probe every other frame; the brake holds in between.
        const sp = hyp(vxi, vzi), look = 1.6 + sp * 0.7;
        if (V.pushOut(x + hx * look, this.y[i], z + hz * look, 0.45, this.vpush)) this.vcap[i] = sp > 1 ? sp * 0.4 : 0;
        else if (V.pushOut(x + hx * (look + 3), this.y[i], z + hz * (look + 3), 0.45, this.vpush)) this.vcap[i] = Math.max(1.2, sp * 0.7);
        else this.vcap[i] = -1;
      }
      if (this.vcap[i] >= 0) cap = Math.min(cap, this.vcap[i]);
    }
    if (ghost) { cap = want; sepX *= 0.2; sepZ *= 0.2; }
    if (bike && crowd >= 3) cap = Math.min(cap, road ? 3.5 : 2.2);
    if (bike && crowd >= 6) cap = Math.min(cap, 1.6);
    // Ease the sidestep in and out: the target is the current sidestep plus whatever shift is still needed.
    const dw = clamp(dodgeWant, -1.6, 1.6);
    if (dw !== 0) this.dodgeT[i] += (clamp(this.dodge[i] + dw, -1.8, 1.8) - this.dodgeT[i]) * Math.min(1, dt * 4);
    else this.dodgeT[i] *= Math.max(0, 1 - dt * 0.7);
    const md = 1.3 * dt;
    this.dodge[i] += clamp(this.dodgeT[i] - this.dodge[i], -md, md);
    // 5. Move.
    const spd = Math.min(want, cap);
    const dvx = hx * spd + sepX, dvz = hz * spd + sepZ;
    const acc = Math.min(1, dt * (bike ? 2.5 : 5));
    let nvx = vxi + (dvx - vxi) * acc, nvz = vzi + (dvz - vzi) * acc;
    const vmax = Math.max(this.pref[i] * 1.25, 1.6);
    const vl = hyp(nvx, nvz);
    if (vl > vmax) { nvx *= vmax / vl; nvz *= vmax / vl; }
    this.vx[i] = nvx; this.vz[i] = nvz;
    x += nvx * dt; z += nvz * dt;
    if (V && road && V.pushOut(x, this.y[i], z, 0.4, this.vpush)) { x += this.vpush.x; z += this.vpush.z; }
    this.x[i] = x; this.z[i] = z;
    this.clampCorridor(i);
    // 6. Which crossing we count toward.
    this.updateXing(i);
    // Stalled for a while (a knot of people in a narrow spot): squeeze through for a few seconds.
    if (waiting || (r.end !== END.node && toEnd < 1.5)) this.stuck[i] = 0;
    else if (hyp(nvx, nvz) < 0.2) {
      this.stuck[i] += dt;
      if (this.stuck[i] > GHOST && this.stuck[i] < GHOST + 1) this.stuck[i] = GHOST + 3;
    } else this.stuck[i] = Math.max(0, this.stuck[i] - dt * 0.5);
    return false;
  }

  private updateXing(i: number): void {
    const r = this.routes[i];
    this.xing[i] = -1;
    if (!r || this.state[i] === ST.chat || this.state[i] === ST.sit) return;
    const k = this.seg[i];
    if (k >= r.n - 1) return;
    const along = (this.x[i] - r.px[k]) * r.ux[k] + (this.z[i] - r.pz[k]) * r.uz[k];
    if (r.kind[k] === EK.crossing) { this.xing[i] = this.crossingAt(r, k); return; }
    if (k + 1 < r.n - 1 && r.kind[k + 1] === EK.crossing && this.cleared[i] >= k + 1 && r.len[k] - along < 2.2) {
      this.xing[i] = this.crossingAt(r, k + 1);
    }
  }

  /** Keeps a person inside the corridor of the route segment they are on (or the next/previous one). */
  private clampCorridor(i: number): void {
    const r = this.routes[i];
    if (!r || this.state[i] === ST.chat || this.state[i] === ST.sit || this.state[i] === ST.knock) return;
    const k = Math.min(this.seg[i], r.n - 2);
    if (k < 0) return;
    const x = this.x[i], z = this.z[i];
    let bestOver = Infinity, bx = 0, bz = 0;
    for (let q = Math.max(0, k - 1); q <= Math.min(r.n - 2, k + 1); q++) {
      const allow = r.lat[q] + (this.kind[i] === KIND.roadBike ? 0.4 : 0.3) + Math.min(0.9, Math.abs(this.cdodge[i]));
      // An uncleared crossing ahead only lends the pavement side of its kerb end.
      if (r.kind[q] === EK.crossing && q >= k && this.cleared[i] < q) {
        const kx = r.px[q], kz = r.pz[q];
        const a = (x - kx) * r.ux[q] + (z - kz) * r.uz[q];
        let px = x, pz = z;
        if (a > 0.05) { px -= r.ux[q] * (a - 0.05); pz -= r.uz[q] * (a - 0.05); }
        const d = hyp(px - kx, pz - kz);
        if (d > allow) { px = kx + ((px - kx) * allow) / d; pz = kz + ((pz - kz) * allow) / d; }
        const over = hyp(px - x, pz - z);
        if (over <= 1e-6) return;
        if (over < bestOver) { bestOver = over; bx = px; bz = pz; }
        continue;
      }
      const t = clamp((x - r.px[q]) * r.ux[q] + (z - r.pz[q]) * r.uz[q], 0, r.len[q]);
      const qx = r.px[q] + r.ux[q] * t, qz = r.pz[q] + r.uz[q] * t;
      const d = hyp(x - qx, z - qz);
      const over = d - allow;
      if (over <= 0) return;
      if (over < bestOver) { bestOver = over; const f = allow / d; bx = qx + (x - qx) * f; bz = qz + (z - qz) * f; }
    }
    if (bestOver < Infinity) { this.x[i] = bx; this.z[i] = bz; }
  }

  /** Hard minimum spacing between people (after everyone has moved). */
  private separate(): void {
    this.buildGrid();
    this.moved.fill(0, 0, this.n);
    for (let iter = 0; iter < 1; iter++) {
      for (let i = 0; i < this.n; i++) {
        const xi = this.x[i], zi = this.z[i];
        const fixedI = this.state[i] === ST.sit || this.state[i] === ST.chat;
        const cx0 = Math.floor(xi / 2.5), cz0 = Math.floor(zi / 2.5);
        for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++) {
          for (let j = this.head[hash2(cx0 + gx, cz0 + gz)]; j >= 0; j = this.next[j]) {
            if (j <= i) continue;
            // Squeezing past (stalled a while): shoulder to shoulder instead of the usual personal space.
            const squeeze = this.stuck[i] > GHOST || this.stuck[j] > GHOST;
            const sep = squeeze ? 0.47 : this.kind[i] !== KIND.walker || this.kind[j] !== KIND.walker ? 0.9 : SEP;
            const dx = this.x[j] - this.x[i], dz = this.z[j] - this.z[i];
            if (dx > sep || dx < -sep || dz > sep || dz < -sep) continue;
            const d2 = dx * dx + dz * dz;
            if (d2 >= sep * sep) continue;
            const fixedJ = this.state[j] === ST.sit || this.state[j] === ST.chat;
            if (fixedI && fixedJ) continue;
            // People waiting at a kerb give way to people stepping off the crossing.
            const yieldI = this.state[i] === ST.wait && this.xing[j] >= 0 && this.state[j] === ST.walk;
            const yieldJ = this.state[j] === ST.wait && this.xing[i] >= 0 && this.state[i] === ST.walk;
            let d = Math.sqrt(d2), ux: number, uz: number;
            if (d < 1e-4) { const a = (this.id[i] * 2.399) % TAU; ux = Math.cos(a); uz = Math.sin(a); d = 0; } else { ux = dx / d; uz = dz / d; }
            const corr = sep - d;
            const wi = fixedI ? 0 : fixedJ ? 1 : yieldI && !yieldJ ? 1 : yieldJ && !yieldI ? 0 : 0.5, wj = 1 - wi;
            this.x[i] -= ux * corr * wi; this.z[i] -= uz * corr * wi;
            this.x[j] += ux * corr * wj; this.z[j] += uz * corr * wj;
            if (wi > 0) this.moved[i] = 1;
            if (wj > 0) this.moved[j] = 1;
          }
        }
      }
    }
    for (let i = 0; i < this.n; i++) if (this.moved[i]) this.clampCorridor(i);
  }

  private updateLook(i: number, dt: number, p: PlayerInput, dP: number, pSpeed: number): void {
    if (this.pointT[i] > 0) this.pointT[i] = Math.max(0, this.pointT[i] - dt);
    if (this.state[i] === ST.knock) { this.headYaw[i] = 0; return; }
    if (this.kind[i] !== KIND.walker) { this.headYaw[i] *= Math.max(0, 1 - dt * 3); return; }
    // Glance at the player when they come close (more so when they run or ride at people).
    if (dP < 4.5 && this.lookT[i] <= 0 && (pSpeed > 1.8 || dP < 2.2) && this.timer[i] <= 0) {
      this.lookT[i] = 1.2 + this.seed[i];
      this.timer[i] = 5 + this.seed[i] * 4; // cooldown
    }
    if (this.timer[i] > 0 && this.kind[i] === KIND.walker) this.timer[i] -= dt;
    let want = 0;
    if (this.lookT[i] > 0) {
      this.lookT[i] -= dt;
      const ang = Math.atan2(-(p.x - this.x[i]), -(p.z - this.z[i]));
      want = clamp(wrapAngle(ang - this.yaw[i]), -1.15, 1.15);
    } else if (this.state[i] === ST.chat) {
      const gr = this.groups.get(this.group[i]);
      if (gr && gr.speaker !== this.gSlot[i]) {
        // Look at whoever is talking.
        let sx = gr.x, sz = gr.z;
        for (let j = Math.max(0, i - 4); j < Math.min(this.n, i + 5); j++) {
          if (this.group[j] === this.group[i] && this.gSlot[j] === gr.speaker) { sx = this.x[j]; sz = this.z[j]; break; }
        }
        const ang = Math.atan2(-(sx - this.x[i]), -(sz - this.z[i]));
        want = clamp(wrapAngle(ang - this.yaw[i]), -0.9, 0.9);
      }
    }
    this.headYaw[i] += (want - this.headYaw[i]) * Math.min(1, dt * 5);
  }

  /** Facing, height, gait phase, wheels. */
  private finish(i: number, dt: number): void {
    // Insurance: a non-finite position (never expected) falls back to the last good one.
    if (!Number.isFinite(this.x[i]) || !Number.isFinite(this.z[i]) || !Number.isFinite(this.vx[i]) || !Number.isFinite(this.vz[i])) {
      this.x[i] = Number.isFinite(this.prevX[i]) ? this.prevX[i] : this.lastPlayer.x;
      this.z[i] = Number.isFinite(this.prevZ[i]) ? this.prevZ[i] : this.lastPlayer.z;
      this.vx[i] = 0; this.vz[i] = 0; this.dodge[i] = 0; this.dodgeT[i] = 0;
    }
    // Never inside a solid prop or a wall (except going through a door, or sitting on a bench).
    const S = this.solids;
    if (S && this.state[i] !== ST.sit && this.kind[i] !== KIND.roadBike) {
      const r = this.routes[i], k = this.seg[i];
      const doorway = r && ((r.doorStart && k === 0) || (r.end === END.door && k >= r.n - 2));
      const dx = this.x[i] - this.lastPlayer.x, dz = this.z[i] - this.lastPlayer.z;
      if (!doorway && dx * dx + dz * dz < 75 * 75) {
        const q = this.probe;
        q.x = this.x[i]; q.y = this.y[i]; q.z = this.z[i];
        if (S.pushOut(q, this.kind[i] === KIND.walker ? 0.26 : 0.4, 1.6)) { this.x[i] = q.x; this.z[i] = q.z; }
      }
    }
    // Last guard: off a crossing, nobody ends a step on the road (road cyclists ride there).
    const rr = this.routes[i];
    const nearRoad = !rr || this.seg[i] >= rr.n - 1 || rr.nearRoad[this.seg[i]] === 1;
    if (this.kind[i] !== KIND.roadBike && this.xing[i] < 0 && nearRoad && this.roads.inside(this.x[i], this.z[i])
      && !this.roads.inside(this.prevX[i], this.prevZ[i])) {
      this.x[i] = this.prevX[i]; this.z[i] = this.prevZ[i];
      this.vx[i] *= 0.3; this.vz[i] *= 0.3;
    }
    const st = this.state[i];
    const v = hyp(this.vx[i], this.vz[i]);
    this.speed[i] += (v - this.speed[i]) * Math.min(1, dt * 6);
    if ((st === ST.walk || st === ST.wait) && v > 0.25) {
      const want = Math.atan2(-this.vx[i], -this.vz[i]);
      const turn = (this.kind[i] === KIND.walker ? 6 : 2.5) * dt;
      const dyaw = clamp(wrapAngle(want - this.yaw[i]), -turn, turn);
      this.yaw[i] += dyaw;
      if (this.kind[i] !== KIND.walker) this.lean[i] += (clamp(-dyaw / Math.max(dt, 1e-3) * v * 0.06, -0.35, 0.35) - this.lean[i]) * Math.min(1, dt * 4);
    } else if (st === ST.wait) {
      const r = this.routes[i];
      const k = this.seg[i] + 1;
      if (r && k < r.n - 1) this.yaw[i] += wrapAngle(Math.atan2(-r.ux[k], -r.uz[k]) - this.yaw[i]) * Math.min(1, dt * 3);
    }
    this.yaw[i] = wrapAngle(this.yaw[i]);
    this.followGround(i, dt);
    if (this.kind[i] === KIND.walker) {
      this.phase[i] = (this.phase[i] + dt * cycleRate(this.speed[i], this.height[i])) % 1;
    } else {
      this.wheel[i] = (this.wheel[i] + dt * this.speed[i] / 0.34) % TAU;
      // Pedal when moving (coasting now and then), about one turn per 5.5 m.
      const pedal = this.speed[i] > 0.6 && Math.sin(this.time * 0.35 + this.seed[i] * 20) > -0.6;
      if (pedal) this.crank[i] = (this.crank[i] + dt * this.speed[i] * TAU / 5.5) % TAU;
    }
  }
}
