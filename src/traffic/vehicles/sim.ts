/**
 * Vehicle simulation on the lane graph (pure: no three.js, deterministic for a seed).
 *
 * - Lane following with the Intelligent Driver Model: each vehicle brakes for the nearest of its leader, a stop
 *   line it may not pass, a crosswalk in use, the player or a road cyclist in its path (followed at their speed
 *   like a leader), or its bus stop; it slows ahead of tighter turns. Positions are clamped so a vehicle never runs into the one ahead.
 * - Junctions: the first vehicle of each approach lane registers at the node when it gets close and decides
 *   each step whether it may go: its light (yellow: go only if it can't stop comfortably; right on red after a
 *   stop), a full stop at stop signs, room to leave the junction on the far side, no conflicting turn in use,
 *   and no conflicting vehicle with priority about to go. Priority is a strict order (no deadlocks): higher
 *   control class first (right of way > yield > stop) within a time gap, then straight/right before left, then
 *   arrival (stop completion at all-way stops), then id. A vehicle commits once it can no longer stop
 *   comfortably; committed and occupied turns block every conflicting turn.
 * - Lane changes on multi-lane roads to reach the lane its next turn leaves from; indicators before turns.
 * - Buses follow their route, change into the kerb lane and dwell 15–25 s at each stop in order.
 * - Population: a target by Berkeley hour × density within `radius` of the player; vehicles spawn out of view
 *   (or far away) and despawn far away or after being stuck a long time, out of view.
 */
import type { Traffic } from '../../data/types';
import type { RoadCyclists } from '../types';
import { buildLaneGraph, lanePoint, PARK_SLOT, parkingRuns, projectOnLine, type Lane, type LaneGraph, type ParkingRun } from '../lanes';
import { planSignals, Signals } from '../signals';
import { sphereInCone, type ViewCone } from '../../world/cull';
import { BusService, type Trip } from './service';
import { BUS_WHITE, MIX, PAINTS, pickWeighted, rng, SPECS, trafficLevel, type VehicleKind, type VehicleSpec } from './specs';

/** Simulation sub-step (s): long frames are split so following stays stable. */
const MAX_STEP = 1 / 30;
/** Standstill gap to the vehicle ahead (m). */
const S0 = 2.0;
/** Where a vehicle's front stops before a stop line (m). */
const STOP_MARGIN = 1.0;
/** Seconds of clear road a vehicle wants before crossing in front of one with priority. */
const GAP_CROSS = 5.0;
/** A yellow light is run only when stopping would need more than this deceleration (m/s²). */
const YELLOW_DECEL = 3.2;
/** Lookahead for leaders and obstacles (m). */
const LOOKAHEAD = 90;
const PLAN_LEN = 5;
/** Two paths out of one lane are clear of each other where they are this far apart (m). */
const PART = 2.4;
/** A vehicle this far off its lane's middle (m) is still in the way of the lane it comes from. */
const ASIDE = 1;
/** A road cyclist's half width plus room to spare (m), added to a vehicle's half width. */
const CYCLIST_HALF = 0.55;
/** Front bumper to a road cyclist's centre when standing behind one (m). */
const CYCLIST_GAP = 2.6;

export interface BusState {
  route: number;
  /** Index into route.edges of the edge the bus is on (or last was on). */
  leg: number;
  /** Index into route.stops of the next stop to serve. */
  next: number;
  /** Seconds left at the current stop (0 = driving). */
  dwell: number;
  /** The stop ahead on the current lane (index into Traffic.busStops), its distance along the lane, or -1. */
  stop: number;
  stopS: number;
  /** Left the route (data gap): drives on at random until it leaves. */
  off: boolean;
  /** Served stops (indices into Traffic.busStops) with arrival time and dwell, for checks. */
  log: { stop: number; at: number; dwell: number }[];
  cyclic: boolean;
  /** Route plan cursor: leg of the last edge lane in the plan. */
  planLeg: number;
  /** The trip of the timetable it drives; null: none (round again on a circular line, waiting for the next departure). */
  trip: Trip | null;
}

export class Vehicle {
  id = 0;
  kind: VehicleKind = 'sedan';
  spec: VehicleSpec = SPECS.sedan;
  paint = 0xffffff;
  /** Seed for small per-vehicle variation (indicator phase, etc.). */
  seed = 0;
  lane = -1;
  /** Front bumper position along the lane (m). */
  s = 0;
  v = 0;
  acc = 0;
  /** Lanes ahead: plan[0] follows the current lane. */
  plan: number[] = [];
  /** Lanes behind, most recent first (for drawing a body that spans two lanes). */
  hist: number[] = [-1, -1];
  // Driver.
  v0f = 1;
  T = 1.4;
  // Junction state.
  reg = -1;
  arrive = 0;
  stopped = false;
  go = false;
  committed = false;
  /** Turns this vehicle keeps busy (committed, on it, or its rear still on it) and metres its rear still needs. */
  holds: number[] = [];
  holdLeft: number[] = [];
  redWait = 0;
  /** Seconds waiting at the line for room beyond the junction. */
  roomWait = 0;
  /** Turn after a link too short to stop in, committed together with the turn before it (-1: none). */
  through = -1;
  /** Waiting at a red light (not stuck). */
  atRed = false;
  wantLane = -1;
  /** Lateral offset while changing lanes (m, + = right of travel), easing to 0, and the lane it comes from. */
  lat = 0;
  latFrom = -1;
  /** Room to the rear of one that turns off the same lane another way (m). */
  sideRoom = Infinity;
  lcCool = 0;
  stuck = 0;
  /** Seconds the player has been blocking this vehicle. */
  blocked = 0;
  /** 0..1 brake light (smoothed); indicator: -1 left, 1 right, 0 off. */
  brake = 0;
  ind = 0;
  indHold = 0;
  wheel = 0;
  bus: BusState | null = null;
  /** Pose, filled by VehicleSim.pose(). */
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  /** Front wheel steer (rad, + = left) or the articulated bus's bend at the joint (rad, + = left). */
  steer = 0;
  remove = false;
}

export interface ParkedCar {
  kind: VehicleKind;
  paint: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

export interface PlayerInput {
  x: number;
  y: number;
  z: number;
  /** Velocity (m/s), for cars following a cycling player. */
  vx: number;
  vz: number;
  /** Collision radius (m): larger on the bike. */
  radius: number;
}

export interface StepInput {
  dt: number;
  /** Berkeley local time (hours). */
  hours: number;
  /** 0–1 multiplier on the time-of-day target. */
  density: number;
  player?: PlayerInput | null;
  /** Road cyclists (the people simulation's, last frame): a vehicle keeps behind one in its path. */
  cyclists?: RoadCyclists | null;
  /** Camera view cone; vehicles are only spawned or removed outside it. Null: everything counts as out of view. */
  view?: ViewCone | null;
}

export interface SimOptions {
  seed?: number;
  /** Ground height for drawing (default 0). */
  heightAt?: (x: number, z: number) => number;
  /** Crossing use by walkers (read) and vehicles about to cross (written); default: own arrays. */
  crossingUse?: Uint16Array;
  crossingTraffic?: Uint16Array;
  /** Most moving vehicles at full density and peak hour. */
  maxVehicles?: number;
  /** Simulation radius around the player (m). */
  radius?: number;
  /** Spawn and remove vehicles automatically (off in some tests). */
  populate?: boolean;
  /** Share of parking slots taken (0 = no parked cars). */
  parkedShare?: number;
  /** Bays beside the streets with a car's middle x, z and yaw (Details.aisles). */
  bays?: readonly (readonly [number, number, number])[];
  graph?: LaneGraph;
}

const RANK_W = [0.12, 1, 2.4];
const TURN_W: Record<string, number> = { straight: 1, right: 0.5, left: 0.42, uturn: 0.05 };
const CTL_CLASS: Record<string, number> = { stop: 0, yield: 1, none: 2, signal: 2 };

interface Sample { x: number; y: number; z: number; dx: number; dz: number }

export class VehicleSim {
  readonly traffic: Traffic;
  readonly graph: LaneGraph;
  readonly signals: Signals;
  readonly vehicles: Vehicle[] = [];
  readonly parked: ParkedCar[] = [];
  readonly crossingUse: Uint16Array;
  readonly crossingTraffic: Uint16Array;
  readonly radius: number;
  readonly maxVehicles: number;
  populate: boolean;
  /** Simulation clock (s). */
  clock = 0;
  /** Target number of moving vehicles (last population pass). */
  target = 0;
  /** Debug counters. */
  stats = { spawned: 0, removed: 0, stuckRemoved: 0, gated: 0 };

  private readonly rand: () => number;
  private readonly laneY: Float32Array[];
  private readonly onLane: Vehicle[][];
  private readonly busy: Uint16Array;
  private readonly reg: Vehicle[][];
  private readonly heightAt: (x: number, z: number) => number;
  private nextId = 1;
  private popTimer = 0;
  private candCentre = { x: NaN, z: NaN };
  private cand: number[] = [];
  private candW: number[] = [];
  private candKm = 0;
  private lastPlayer: { x: number; z: number } | null = null;
  private refill = true;
  private readonly tmp: Sample = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
  /** Where paths out of one lane part (partsAt), and the gap aside() found. */
  private readonly parts = new Map<number, number>();
  private asideGap = Infinity;
  /** Player (-1) and road cyclists near the vehicle being stepped. */
  private readonly nearOthers = new Int32Array(65);
  private readonly tmp2: Sample = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
  private readonly lp = { x: 0, z: 0, dx: 0, dz: 0 };
  /** Route legs as lane lists: per route, per leg, the edge lanes of that leg's direction. */
  private readonly routeLegs: number[][][];
  /** Metres along each route where each leg starts. */
  private readonly routeAlong: number[][];
  private readonly service: BusService;

  constructor(traffic: Traffic, opts: SimOptions = {}) {
    this.traffic = traffic;
    this.graph = opts.graph ?? buildLaneGraph(traffic);
    const seed = opts.seed ?? 1;
    this.rand = rng(seed * 7919 + 13);
    this.signals = new Signals(traffic, planSignals(traffic, this.graph, seed));
    this.crossingUse = opts.crossingUse ?? new Uint16Array(traffic.crossings.length);
    this.crossingTraffic = opts.crossingTraffic ?? new Uint16Array(traffic.crossings.length);
    this.radius = opts.radius ?? 600;
    this.maxVehicles = opts.maxVehicles ?? 150;
    this.populate = opts.populate ?? true;
    this.heightAt = opts.heightAt ?? (() => 0);
    const lanes = this.graph.lanes;
    this.laneY = lanes.map((l) => {
      const y = new Float32Array(l.cum.length);
      for (let i = 0; i < y.length; i++) y[i] = this.heightAt(l.pts[i * 2], l.pts[i * 2 + 1]);
      return y;
    });
    this.onLane = lanes.map(() => []);
    this.busy = new Uint16Array(lanes.length);
    this.reg = traffic.nodes.map(() => []);
    this.routeLegs = traffic.busRoutes.map((r) => r.edges.map((e, i) => {
      const el = this.graph.edgeLanes[e];
      return el ? (r.reversed[i] ? el.ba : el.ab) : [];
    }));
    const total: number[] = [];
    this.routeAlong = this.routeLegs.map((legs) => {
      let at = 0;
      const out = legs.map((l) => { const a = at; at += l.length ? this.graph.lanes[l[0]].length : 0; return a; });
      total.push(at);
      return out;
    });
    this.service = new BusService(traffic.busRoutes, total, rng(seed * 31 + 7));
    if ((opts.parkedShare ?? 0.72) > 0) this.placeParked(opts.parkedShare ?? 0.72, seed, opts.bays ?? []);
  }

  // -------------------------------------------------------------------------------------------------------
  // Public helpers

  get lanes(): Lane[] { return this.graph.lanes; }

  count(): number { return this.vehicles.length; }

  /** Vehicles on a lane, front first. */
  laneVehicles(lane: number): readonly Vehicle[] { return this.onLane[lane]; }

  /** Vehicles keeping a turn busy. */
  turnBusy(lane: number): number { return this.busy[lane]; }

  /** Adds a vehicle with its front at s on an edge lane. */
  addVehicle(kind: VehicleKind, lane: number, s: number, v = 0, paint?: number): Vehicle {
    const veh = new Vehicle();
    veh.id = this.nextId++;
    veh.kind = kind;
    veh.spec = SPECS[kind];
    veh.seed = this.rand();
    veh.paint = paint ?? (kind === 'bus' || kind === 'bus18' ? BUS_WHITE : this.pickPaint(kind));
    veh.lane = lane;
    veh.s = s;
    veh.v = v;
    veh.v0f = 0.92 + this.rand() * 0.16;
    veh.T = 1.1 + this.rand() * 0.7;
    this.insertOnLane(veh, lane);
    this.vehicles.push(veh);
    this.extendPlan(veh);
    this.onEnterLane(veh);
    this.pose(veh);
    return veh;
  }

  /** Puts a bus on route r at leg `leg`, front at s on the leg's kerb lane. */
  addBus(route: number, leg: number, s: number, articulated = false, on = this.routeLegs[route]?.[leg]?.[0]): Vehicle | null {
    const lanes = this.routeLegs[route]?.[leg];
    if (!lanes || lanes.length === 0) return null;
    const r = this.traffic.busRoutes[route];
    const firstEdge = this.traffic.edges[r.edges[0]], lastEdge = this.traffic.edges[r.edges[r.edges.length - 1]];
    const startNode = r.reversed[0] ? firstEdge.b : firstEdge.a;
    const endNode = r.reversed[r.edges.length - 1] ? lastEdge.a : lastEdge.b;
    const veh = new Vehicle();
    veh.bus = {
      route, leg, next: 0, dwell: 0, stop: -1, stopS: 0, off: false, log: [], cyclic: startNode === endNode, planLeg: leg, trip: null,
    };
    // Next stop: the first in driving order on this leg ahead of s, or on a later leg.
    const lane = this.graph.lanes[lanes[0]];
    let next = -1;
    for (let k = 0; k < r.stops.length && next < 0; k++) {
      const st = this.traffic.busStops[r.stops[k]];
      const li = r.edges.indexOf(st.edge, leg);
      if (li < 0) continue;
      if (li > leg) { next = k; break; }
      const p = projectOnLine(lane.pts, lane.cum, st.x, st.z);
      if (p.s > s) next = k;
    }
    veh.bus.next = next < 0 ? 0 : next;
    veh.id = this.nextId++;
    veh.kind = articulated ? 'bus18' : 'bus';
    veh.spec = SPECS[veh.kind];
    veh.seed = this.rand();
    veh.paint = BUS_WHITE;
    veh.lane = on;
    veh.s = s;
    veh.v0f = 1;
    veh.T = 1.6;
    this.insertOnLane(veh, veh.lane);
    this.vehicles.push(veh);
    this.extendPlan(veh);
    this.onEnterLane(veh);
    this.pose(veh);
    return veh;
  }

  /** `later`: its trip goes on out of sight, and may come back. */
  removeVehicle(v: Vehicle, later = false): void {
    if (v.bus?.trip) { v.bus.trip.onRoad = false; v.bus.trip.done = !later; v.bus.trip = null; }
    const list = this.onLane[v.lane];
    const i = list.indexOf(v);
    if (i >= 0) list.splice(i, 1);
    this.unregister(v);
    for (const h of v.holds) if (this.busy[h] > 0) this.busy[h]--;
    v.holds.length = 0;
    v.holdLeft.length = 0;
    const k = this.vehicles.indexOf(v);
    if (k >= 0) { this.vehicles[k] = this.vehicles[this.vehicles.length - 1]; this.vehicles.pop(); }
    this.stats.removed++;
  }

  // -------------------------------------------------------------------------------------------------------
  // Stepping

  step(inp: StepInput): void {
    if (!(inp.dt > 0)) return;
    const n = Math.max(1, Math.ceil(inp.dt / MAX_STEP - 1e-6));
    const h = inp.dt / n;
    for (let k = 0; k < n; k++) this.tick(h, inp);
    if (this.populate) {
      this.popTimer -= inp.dt;
      if (this.popTimer <= 0 || this.refill) {
        this.popTimer = 0.25;
        this.population(inp);
      }
    }
    this.markCrossings();
    for (const v of this.vehicles) this.pose(v);
  }

  private tick(h: number, inp: StepInput): void {
    this.clock += h;
    this.signals.update(this.clock);
    const vs = this.vehicles;
    const player = inp.player ?? null, cyclists = inp.cyclists ?? null;
    for (let i = 0; i < vs.length; i++) vs[i].acc = this.accel(vs[i], h, player, cyclists);
    for (let i = 0; i < vs.length; i++) this.move(vs[i], h);
    for (let i = vs.length - 1; i >= 0; i--) if (vs[i].remove) this.removeVehicle(vs[i]);
  }

  /** IDM acceleration against a leader or a standing obstacle at gap (bumper to obstacle) closing at dv. */
  private idm(veh: Vehicle, v0: number, gap: number, dv: number): number {
    const a = veh.spec.accel, b = veh.spec.decel, v = veh.v;
    const sStar = S0 + Math.max(0, v * veh.T + (v * dv) / (2 * Math.sqrt(a * b)));
    const g = Math.max(gap, 0.05);
    return a * (1 - (v / Math.max(v0, 0.5)) ** 4 - (sStar / g) ** 2);
  }

  private freeAccel(veh: Vehicle, v0: number): number {
    const v = veh.v;
    if (v > v0) return -Math.min(veh.spec.decel, (v - v0) * 0.8 + 0.3);
    return veh.spec.accel * (1 - (v / Math.max(v0, 0.5)) ** 4);
  }

  private accel(veh: Vehicle, h: number, player: PlayerInput | null, cyclists: RoadCyclists | null = null): number {
    const lanes = this.graph.lanes;
    const lane = lanes[veh.lane];
    const toEnd = lane.length - veh.s;
    // Desired speed: the limit, eased down ahead of slower lanes (tight turns).
    let v0 = lane.speed * veh.v0f * veh.spec.speedFactor;
    let dist = toEnd;
    for (let k = 0; k < veh.plan.length && dist < 80; k++) {
      const L = lanes[veh.plan[k]];
      const vl = L.speed * veh.spec.speedFactor * (L.kind === 'turn' ? 1 : veh.v0f);
      v0 = Math.min(v0, Math.sqrt(vl * vl + 2 * 1.3 * Math.max(0, dist)));
      dist += L.length;
    }
    let acc = this.freeAccel(veh, v0);
    const obstacle = (d: number, margin: number, speed = 0) => {
      const a = this.idm(veh, v0, d - margin + S0, veh.v - speed);
      if (a < acc) acc = a;
    };

    // Leader.
    const list = this.onLane[veh.lane];
    const idx = list.indexOf(veh);
    if (idx > 0) {
      const ld = list[idx - 1];
      const gap = ld.s - ld.spec.length - veh.s;
      acc = Math.min(acc, this.idm(veh, v0, gap, veh.v - ld.v));
    } else {
      let d = toEnd;
      for (let k = 0; k < veh.plan.length && d < LOOKAHEAD; k++) {
        const L = veh.plan[k];
        const ll = this.onLane[L];
        if (ll.length) {
          const ld = ll[ll.length - 1];
          acc = Math.min(acc, this.idm(veh, v0, d + ld.s - ld.spec.length, veh.v - ld.v));
          break;
        }
        d += lanes[L].length;
      }
    }
    // One half way between two lanes counts in both of them.
    if (lane.kind === 'edge') {
      for (const id of [lane.id - 1, lane.id + 1]) {
        const l = lanes[id];
        if (!l || l.edge !== lane.edge || l.dir !== lane.dir) continue;
        const me = veh.latFrom === id && Math.abs(veh.lat) > ASIDE;
        for (const u of this.onLane[id]) {
          if (!me && !(u.latFrom === lane.id && Math.abs(u.lat) > ASIDE)) continue;
          const gap = u.s - u.spec.length - veh.s;
          if (gap > -1.5 && gap < LOOKAHEAD) acc = Math.min(acc, this.idm(veh, v0, gap, veh.v - u.v));
        }
      }
    }
    // Vehicles that turn off the same lane another way, until their rear is out of this one's way.
    veh.sideRoom = Infinity;
    const aside = idx === 0 || lane.kind === 'turn' ? this.aside(veh) : null;
    if (aside) {
      veh.sideRoom = this.asideGap - 0.3;
      acc = Math.min(acc, this.idm(veh, v0, this.asideGap, veh.v - aside.v));
    }

    // Junction ahead: the first vehicle in the lane decides, and so does one right behind a leader that has
    // already committed (it may follow through only if it is allowed to go too).
    const first = idx === 0 || (idx > 0 && list[idx - 1].committed);
    if (lane.kind === 'edge' && first) {
      const stop = this.junction(veh, lane, toEnd, h);
      if (stop < Infinity) obstacle(stop, STOP_MARGIN);
    } else {
      this.unregister(veh);
    }

    // Crosswalks in use ahead (stop short of them); a vehicle already on one keeps going.
    this.crossingsAhead(veh, (d, half, c) => {
      if (this.crossingUse[c] > 0 && d - half > 0.3) obstacle(d - half, 1.2);
    });

    // Bus stop.
    const bus = veh.bus;
    if (bus && bus.stop >= 0) {
      if (bus.dwell > 0) obstacle(0.0, 0.0);
      else if (bus.stopS > veh.s - 2) obstacle(bus.stopS - veh.s, 0.0);
    }

    // The player or a road cyclist in (or moving into) the path ahead.
    if (player || (cyclists && cyclists.count > 0)) this.othersAhead(veh, player, cyclists, obstacle);

    return Math.max(-9, Math.min(veh.spec.accel, acc));
  }

  /** Calls fn(distance ahead of the front, half width, crossing) for crossings within reach ahead. */
  private crossingsAhead(veh: Vehicle, fn: (d: number, half: number, c: number) => void, behind = 0): void {
    const reach = Math.max(25, (veh.v * veh.v) / (2 * veh.spec.decel) + 12);
    const g = this.graph;
    let base = -veh.s;
    let lane = veh.lane;
    for (let k = -1; k < veh.plan.length; k++) {
      if (k >= 0) { base += g.lanes[lane].length; lane = veh.plan[k]; }
      if (base > reach) break;
      for (const lc of g.laneCrossings[lane]) {
        const d = base + lc.s;
        if (d + lc.half < -behind || d > reach) continue;
        fn(d, lc.half, lc.crossing);
      }
    }
  }

  /**
   * The player and road cyclists in (or about to be in) the path ahead: stand for one in the way, follow one
   * moving along the lane at its speed. The path is sampled once and tested against everyone within reach.
   */
  private othersAhead(veh: Vehicle, p: PlayerInput | null, cy: RoadCyclists | null,
    obstacle: (d: number, margin: number, speed?: number) => void): void {
    const near = this.nearOthers;
    let nn = 0;
    if (p) {
      const dx = p.x - veh.x, dz = p.z - veh.z;
      if (dx * dx + dz * dz <= 60 * 60 && Math.abs(p.y - veh.y) <= 4) near[nn++] = -1;
    }
    if (cy) {
      for (let i = 0; i < cy.count && nn < near.length; i++) {
        const dx = cy.x[i] - veh.x, dz = cy.z[i] - veh.z;
        if (dx * dx + dz * dz <= 60 * 60 && Math.abs(cy.y[i] - veh.y) <= 4) near[nn++] = i;
      }
    }
    if (!nn) return;
    const reach = Math.min(45, (veh.v * veh.v) / (2 * veh.spec.decel) + 14);
    for (let d = 0; d <= reach; d += 1.5) {
      this.ahead(veh, d, this.tmp);
      for (let k = 0; k < nn; k++) {
        const i = near[k], isPlayer = i < 0;
        const x = isPlayer ? p!.x : cy!.x[i], z = isPlayer ? p!.z : cy!.z[i];
        const vx = isPlayer ? p!.vx : cy!.vx[i], vz = isPlayer ? p!.vz : cy!.vz[i];
        const half = veh.spec.width / 2 + (isPlayer ? p!.radius + 0.45 : CYCLIST_HALF);
        // Where they will be in a moment, too.
        const ex = this.tmp.x - x, ez = this.tmp.z - z;
        const ex2 = this.tmp.x - (x + vx * 0.7), ez2 = this.tmp.z - (z + vz * 0.7);
        if (ex * ex + ez * ez < half * half || ex2 * ex2 + ez2 * ez2 < half * half) {
          // Follow someone moving along the lane; stand for someone in the way.
          const along = vx * this.tmp.dx + vz * this.tmp.dz;
          obstacle(d, isPlayer ? 2.2 : CYCLIST_GAP, Math.max(0, along));
          if (isPlayer) veh.blocked = 1;
          return;
        }
      }
    }
  }

  /** Arc length along turn `b` up to which a vehicle there is in the way of one in turn `a`, both from the same lane. */
  private partsAt(a: number, b: number): number {
    const key = a * this.graph.lanes.length + b;
    let s = this.parts.get(key);
    if (s === undefined) {
      const A = this.graph.lanes[a], B = this.graph.lanes[b];
      for (s = 0; s < B.length; s += 0.5) {
        this.sampleLane(b, s, this.tmp);
        if (Math.abs(projectOnLine(A.pts, A.cum, this.tmp.x, this.tmp.z).d) > PART) break;
      }
      this.parts.set(key, s);
    }
    return s;
  }

  /** The nearest vehicle that turns off the same lane another way and is still in this one's way; the gap to its rear in asideGap. */
  private aside(veh: Vehicle): Vehicle | null {
    const lanes = this.graph.lanes, lane = lanes[veh.lane], turning = lane.kind === 'turn';
    const turn = turning ? veh.lane : veh.plan[0];
    if (turn === undefined || lanes[turn].kind !== 'turn') return null;
    const toFork = turning ? -veh.s : lane.length - veh.s;
    if (toFork > LOOKAHEAD) return null;
    let best: Vehicle | null = null;
    this.asideGap = Infinity;
    for (const t of lanes[lanes[turn].from].next) {
      if (t === turn) continue;
      const len = lanes[t].length;
      for (const on of [t, lanes[t].to]) {
        for (const u of this.onLane[on]) {
          if (u === veh || (on !== t && (u.hist[0] !== t || u.s > u.spec.length))) continue;
          const front = on === t ? u.s : len + u.s, rear = front - u.spec.length;
          if ((turning && (front <= veh.s || veh.s > this.partsAt(t, turn))) || rear >= this.partsAt(turn, t)) continue;
          if (toFork + rear < this.asideGap) { this.asideGap = toFork + rear; best = u; }
        }
      }
    }
    return best;
  }

  /** Position on the vehicle's path `d` metres ahead of its front (negative: behind). */
  private ahead(veh: Vehicle, d: number, out: Sample): Sample {
    const lanes = this.graph.lanes;
    let s = veh.s + d;
    let lane = veh.lane;
    if (s < 0) return this.behind(veh, -d, out);
    for (let k = 0; s > lanes[lane].length && k < veh.plan.length; k++) { s -= lanes[lane].length; lane = veh.plan[k]; }
    return this.sampleLane(lane, s, out);
  }

  /** Position on the path at distance `back` behind the front (through the lanes behind). */
  private behind(veh: Vehicle, back: number, out: Sample): Sample {
    let s = veh.s - back;
    let lane = veh.lane;
    for (let k = 0; s < 0 && k < veh.hist.length && veh.hist[k] >= 0; k++) {
      lane = veh.hist[k];
      s += this.graph.lanes[lane].length;
    }
    return this.sampleLane(lane, Math.max(0, s), out);
  }

  private sampleLane(lane: number, s: number, out: Sample): Sample {
    const L = this.graph.lanes[lane];
    lanePoint(L, s, this.lp);
    out.x = this.lp.x; out.z = this.lp.z; out.dx = this.lp.dx; out.dz = this.lp.dz;
    // Height: linear between lane points.
    const cum = L.cum, ys = this.laneY[lane];
    const n = cum.length;
    if (s <= 0) out.y = ys[0];
    else if (s >= L.length) out.y = ys[n - 1];
    else {
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= s) lo = mid; else hi = mid; }
      const t = (s - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
      out.y = ys[lo] + (ys[hi] - ys[lo]) * t;
    }
    return out;
  }

  // -------------------------------------------------------------------------------------------------------
  // Junctions

  private register(veh: Vehicle, node: number): void {
    if (veh.reg === node) return;
    this.unregister(veh);
    veh.reg = node;
    veh.arrive = this.clock;
    veh.stopped = false;
    veh.go = false;
    veh.redWait = 0;
    this.reg[node].push(veh);
  }

  private unregister(veh: Vehicle): void {
    if (veh.reg < 0) return;
    const list = this.reg[veh.reg];
    const i = list.indexOf(veh);
    if (i >= 0) list.splice(i, 1);
    veh.reg = -1;
    veh.go = false;
  }

  /** Distance to stop at (the stop line) or Infinity if the vehicle may go on. */
  private junction(veh: Vehicle, lane: Lane, toEnd: number, h: number): number {
    const turn = veh.plan[0];
    if (turn === undefined || this.graph.lanes[turn].kind !== 'turn') { this.unregister(veh); return Infinity; }
    if (veh.committed) return Infinity;
    // A bus about to stop, or with its doors open, has no claim on the junction yet.
    if (veh.bus && (veh.bus.dwell > 0 || (veh.bus.stop >= 0 && veh.bus.stopS > veh.s + 0.5))) { this.unregister(veh); return toEnd; }
    const reach = Math.max(30, (veh.v * veh.v) / 3 + 15);
    if (toEnd > reach) { this.unregister(veh); return Infinity; }
    const node = lane.toNode;
    this.register(veh, node);
    // Too late to change lanes for the planned turn: take one from this lane.
    if (this.graph.lanes[turn].from !== veh.lane) {
      if (toEnd < 14) this.replanFromLane(veh);
      return toEnd;
    }
    const go = this.canGo(veh, turn, toEnd, h);
    veh.go = go;
    if (!go) return toEnd;
    const stopDist = (veh.v * veh.v) / (2 * veh.spec.decel) + 2;
    if (toEnd <= stopDist) {
      // A link too short to hold the vehicle (a divided road's median): it must be able to go straight on
      // through the next junction too, and commits to both turns at once.
      const through = this.throughTurn(veh);
      if (through >= 0 && !this.canGoThrough(veh, through)) { veh.go = false; return toEnd; }
      veh.committed = true;
      veh.holds.push(veh.plan[0]);
      veh.holdLeft.push(Infinity);
      this.busy[veh.plan[0]]++;
      if (through >= 0) {
        veh.through = through;
        veh.holds.push(through);
        veh.holdLeft.push(Infinity);
        this.busy[through]++;
      }
    }
    return Infinity;
  }

  /** The turn after the vehicle's next link if that link is too short to stop in, else -1. */
  private throughTurn(veh: Vehicle): number {
    const lanes = this.graph.lanes;
    const link = veh.plan[1], t2 = veh.plan[2];
    if (link === undefined || t2 === undefined) return -1;
    const L = lanes[link];
    if (L.kind !== 'edge' || L.length >= veh.spec.length + 2 || lanes[t2].kind !== 'turn' || lanes[t2].from !== link) return -1;
    const app = L.approach >= 0 ? this.graph.approaches[L.approach] : null;
    if (app && app.control === 'stop') return -1;
    return t2;
  }

  /** May the vehicle carry on through the turn after a short link without stopping? */
  private canGoThrough(veh: Vehicle, t2: number): boolean {
    const g = this.graph;
    const L = g.lanes[g.lanes[t2].from];
    const app = g.approaches[L.approach];
    if (app.control === 'signal' && this.signals.approachLight(app.id, app.node) === 'red') return false;
    const j = g.junctions[app.node];
    const m = j.turns.length, li = g.turnLocal[t2];
    for (let k = 0; k < m; k++) if (j.conflicts[li * m + k] && this.busy[j.turns[k]] > 0) return false;
    for (const w of this.reg[app.node]) {
      if (w === veh || !w.go || w.committed || w.plan[0] === undefined) continue;
      const lw = g.turnLocal[w.plan[0]];
      if (lw >= 0 && j.conflicts[li * m + lw] && w.lane !== L.id) {
        const eta = (g.lanes[w.lane].length - w.s) / Math.max(w.v, 1.5);
        if (eta < 4) return false;
      }
    }
    return true;
  }

  /** Last-moment junction check for a vehicle reaching the line uncleared; commits it when it may go. */
  private gate(veh: Vehicle, turn: number, h: number): boolean {
    const lane = this.graph.lanes[veh.lane];
    this.register(veh, lane.toNode);
    if (this.graph.lanes[turn].from !== veh.lane || !this.canGo(veh, turn, 0, h)) return false;
    veh.committed = true;
    veh.holds.push(turn);
    veh.holdLeft.push(Infinity);
    this.busy[turn]++;
    return true;
  }

  private turnRank(turn: number): number {
    const t = this.graph.lanes[turn].turn;
    return t === 'left' || t === 'uturn' ? 0 : 1;
  }

  /** Does w go before v (both registered at the same node, wanting conflicting turns)? */
  private before(w: Vehicle, v: Vehicle, signal: boolean): boolean {
    const g = this.graph;
    const aw = g.approaches[g.lanes[w.lane].approach], av = g.approaches[g.lanes[v.lane].approach];
    const tw = w.plan[0], tv = v.plan[0];
    if (!signal) {
      const cw = CTL_CLASS[aw.control], cv = CTL_CLASS[av.control];
      if (cw !== cv) {
        if (cw < cv) return false;
        const eta = (g.lanes[w.lane].length - w.s) / Math.max(w.v, 1.5);
        return eta < GAP_CROSS;
      }
      if (aw.control === 'stop') {
        if (!w.stopped) return false;
        if (!v.stopped) return true;
        return w.arrive < v.arrive || (w.arrive === v.arrive && w.id < v.id);
      }
    }
    const rw = this.turnRank(tw), rv = this.turnRank(tv);
    if (rw !== rv) return rw > rv;
    return w.arrive < v.arrive || (w.arrive === v.arrive && w.id < v.id);
  }

  private canGo(veh: Vehicle, turn: number, toEnd: number, h: number): boolean {
    const g = this.graph;
    const lane = g.lanes[veh.lane];
    const app = g.approaches[lane.approach];
    const node = app.node;
    const j = g.junctions[node];
    let lowest = false;
    veh.atRed = false;
    if (app.control === 'signal') {
      const light = this.signals.approachLight(app.id, node);
      veh.atRed = light !== 'green';
      if (light === 'red') {
        // Right on red: after a full stop, giving way to everything.
        if (g.lanes[turn].turn !== 'right' || !(veh.v < 0.3 && toEnd < 3.5)) { veh.redWait = 0; return false; }
        veh.redWait += h;
        if (veh.redWait < 2) return false;
        for (const lc of g.laneCrossings[turn]) if (this.crossingUse[lc.crossing] > 0 || this.signals.walk(lc.crossing)) return false;
        lowest = true;
      } else if (light === 'yellow') {
        const need = (veh.v * veh.v) / (2 * Math.max(toEnd - STOP_MARGIN, 0.1));
        // Stop if it comfortably can; a car already waiting at the line (to turn) may clear out early in the yellow.
        if (need < YELLOW_DECEL && !(veh.v < 0.5 && toEnd < 3 && this.signals.remaining(node) > 2.4)) return false;
      }
    } else if (app.control === 'stop') {
      if (!veh.stopped) {
        if (toEnd < 2.8 && veh.v < 0.3) { veh.stopped = true; veh.arrive = this.clock; } else return false;
      }
      if (this.clock - veh.arrive < 0.7) return false;
    }
    if (!this.exitHasRoom(veh, turn)) {
      if (toEnd < 3 && veh.v < 0.3) veh.roomWait += h;
      return false;
    }
    veh.roomWait = 0;
    // The one before it turned off another way and waits with its tail still here.
    const tail = this.aside(veh);
    if (tail && tail.v < 2 && this.asideGap < toEnd + 12) return false;
    const m = j.turns.length;
    const li = g.turnLocal[turn];
    for (let k = 0; k < m; k++) {
      if (j.conflicts[li * m + k] && this.busy[j.turns[k]] > 0) return false;
    }
    const signal = app.control === 'signal';
    const allWay = app.control === 'stop' && j.allWay;
    for (const w of this.reg[node]) {
      if (w === veh || w.committed) continue;
      const tw = w.plan[0];
      if (tw === undefined) continue;
      const lw = g.turnLocal[tw];
      if (lw < 0 || !j.conflicts[li * m + lw]) continue;
      if (!(lowest || this.before(w, veh, signal))) continue;
      // At an all-way stop an earlier arrival keeps its turn even while it waits; elsewhere only one about to go.
      if (w.go || (allWay && w.stopped)) return false;
    }
    return true;
  }

  /**
   * Room on the far side for the whole vehicle (don't block the junction). A link too short to hold it counts
   * only if the lane after it (on the vehicle's plan) has room at its start too.
   */
  private exitHasRoom(veh: Vehicle, turn: number): boolean {
    const lanes = this.graph.lanes;
    const need = veh.spec.length + 1.5;
    let k = veh.plan[0] === turn ? 1 : -1;
    let id = lanes[turn].next[0];
    for (let hop = 0; hop < 2 && id !== undefined; hop++) {
      const L = lanes[id];
      let taken = 0;
      for (const t of L.prev) for (const u of this.onLane[t]) if (u !== veh) taken += u.spec.length + 2;
      const list = this.onLane[id];
      if (list.length) {
        const last = list[list.length - 1];
        let room = last.s - last.spec.length - 1 - taken;
        if (last.v > 3) room += last.v * 1.5;
        return room >= Math.min(need, L.length - 0.5);
      }
      if (L.length - taken >= need) return true;
      if (taken > 0) return false;
      // Empty but short: look at the lane after the next turn.
      if (k < 0 || k + 2 >= veh.plan.length) return true;
      id = veh.plan[k + 2];
      k += 2;
    }
    return true;
  }

  /** Re-picks the next turn from the lane the vehicle is in (it couldn't change lanes in time). */
  private replanFromLane(veh: Vehicle): void {
    veh.plan.length = 0;
    if (veh.bus) veh.bus.planLeg = veh.bus.leg;
    veh.wantLane = -1;
    const t = this.chooseTurn(veh, this.graph.lanes[veh.lane], true);
    if (t >= 0) veh.plan.push(t);
    this.extendPlan(veh);
    if (veh.bus && !veh.bus.off) {
      // Did the forced turn keep the bus on its route?
      const r = this.traffic.busRoutes[veh.bus.route];
      const nextLeg = (veh.bus.leg + 1) % r.edges.length;
      const to = t >= 0 ? this.graph.lanes[this.graph.lanes[t].to] : null;
      if (!to || to.edge !== r.edges[nextLeg]) veh.bus.off = true;
    }
  }

  // -------------------------------------------------------------------------------------------------------
  // Moving

  private move(veh: Vehicle, h: number): void {
    const lanes = this.graph.lanes;
    let v = veh.v + veh.acc * h;
    let ds: number;
    if (v < 0) { ds = veh.v > 0 ? (veh.v * veh.v) / (2 * -veh.acc) : 0; v = 0; } else ds = (veh.v + v) * 0.5 * h;
    // Never into the vehicle ahead.
    const list = this.onLane[veh.lane];
    const idx = list.indexOf(veh);
    let room = Infinity;
    if (idx > 0) {
      const ld = list[idx - 1];
      room = ld.s - ld.spec.length - veh.s - 0.5;
    } else {
      let d = lanes[veh.lane].length - veh.s;
      for (let k = 0; k < veh.plan.length && d < 40; k++) {
        const ll = this.onLane[veh.plan[k]];
        if (ll.length) { const ld = ll[ll.length - 1]; room = d + ld.s - ld.spec.length - 0.5; break; }
        d += lanes[veh.plan[k]].length;
      }
    }
    room = Math.min(room, veh.sideRoom);
    if (ds > room) { ds = Math.max(0, room); v = Math.min(v, ds / h); }
    veh.v = v;
    veh.s += ds;
    veh.wheel = (veh.wheel + ds / veh.spec.wheelRadius) % (Math.PI * 2);
    // Turns the rear has cleared.
    for (let k = veh.holds.length - 1; k >= 0; k--) {
      if (veh.holdLeft[k] === Infinity) continue;
      veh.holdLeft[k] -= ds;
      if (veh.holdLeft[k] <= 0) {
        if (this.busy[veh.holds[k]] > 0) this.busy[veh.holds[k]]--;
        veh.holds.splice(k, 1);
        veh.holdLeft.splice(k, 1);
      }
    }
    // Into the next lanes.
    while (veh.s > lanes[veh.lane].length) {
      const cur = lanes[veh.lane];
      const next = veh.plan.shift();
      if (next === undefined) {
        // End of the road (edge of the map): leave.
        veh.remove = true;
        veh.s = cur.length;
        break;
      }
      // Safety gate: nobody enters a junction without having been cleared to go.
      if (cur.kind === 'edge' && lanes[next].kind === 'turn' && !veh.committed && !this.gate(veh, next, h)) {
        veh.plan.unshift(next);
        veh.s = cur.length;
        veh.v = 0;
        this.stats.gated++;
        break;
      }
      veh.s -= cur.length;
      const old = veh.lane;
      const ol = this.onLane[old];
      const oi = ol.indexOf(veh);
      if (oi >= 0) ol.splice(oi, 1);
      veh.lane = next;
      this.insertOnLane(veh, next);
      veh.hist[1] = veh.hist[0];
      veh.hist[0] = old;
      const nl = lanes[next];
      if (nl.kind === 'turn') {
        this.unregister(veh);
        if (!veh.committed) {
          veh.holds.push(next);
          veh.holdLeft.push(Infinity);
          this.busy[next]++;
        }
        veh.committed = false;
      } else if (cur.kind === 'turn') {
        // Front left the turn: the rear still has the body length to go (less what is already past).
        const k = veh.holds.indexOf(old);
        if (k >= 0) veh.holdLeft[k] = veh.spec.length - veh.s;
      }
      this.extendPlan(veh);
      if (nl.kind === 'edge') {
        this.onEnterLane(veh);
        veh.roomWait = 0;
        // Already cleared through the junction after this short link.
        if (veh.through >= 0 && veh.plan[0] === veh.through) veh.committed = true;
        veh.through = -1;
      }
    }
    // Lane changes towards the lane the next turn leaves from.
    veh.lcCool -= h;
    const cur = lanes[veh.lane];
    if (veh.wantLane >= 0 && veh.wantLane !== veh.lane && cur.kind === 'edge' && veh.lcCool <= 0 && !veh.committed) {
      this.tryLaneChange(veh, cur);
    }
    if (veh.lat !== 0) {
      const k = Math.min(1, h * 1.6);
      veh.lat -= veh.lat * k;
      if (Math.abs(veh.lat) < 0.02) veh.lat = 0;
    }
    // Lights.
    const braking = veh.acc < -0.9 || (veh.v < 0.15 && !veh.remove);
    const easing = veh.acc > -0.25 && veh.v > 0.3;
    if (braking) veh.brake = Math.min(1, veh.brake + h * 8);
    else if (easing) veh.brake = Math.max(0, veh.brake - h * 5);
    this.indicator(veh, h);
    // Stuck: not moving while it would like to.
    if (veh.v < 0.1 && !(veh.bus && veh.bus.dwell > 0) && !(veh.atRed && veh.reg >= 0)) veh.stuck += h; else veh.stuck = 0;
    veh.blocked = Math.max(0, veh.blocked - h);
    // Bus stops.
    if (veh.bus) this.busTick(veh, h);
  }

  private indicator(veh: Vehicle, h: number): void {
    const lanes = this.graph.lanes;
    const cur = lanes[veh.lane];
    let want = 0;
    if (cur.kind === 'turn') {
      want = cur.turn === 'left' || cur.turn === 'uturn' ? -1 : cur.turn === 'right' ? 1 : 0;
    } else {
      const t = veh.plan[0];
      const tl = t !== undefined ? lanes[t] : null;
      if (tl && tl.kind === 'turn' && cur.length - veh.s < 38) {
        want = tl.turn === 'left' || tl.turn === 'uturn' ? -1 : tl.turn === 'right' ? 1 : 0;
      }
      if (veh.wantLane >= 0 && veh.wantLane !== veh.lane) want = lanes[veh.wantLane].index > cur.index ? -1 : 1;
      if (veh.bus && veh.bus.dwell > 0 && veh.bus.dwell < 3) want = -1;
    }
    if (veh.lat !== 0 && Math.abs(veh.lat) > 0.3) want = veh.lat > 0 ? -1 : 1;
    if (want !== 0) { veh.ind = want; veh.indHold = 1.2; }
    else if (veh.indHold > 0) { veh.indHold -= h; if (veh.indHold <= 0) veh.ind = 0; }
  }

  private tryLaneChange(veh: Vehicle, cur: Lane): void {
    const lanes = this.graph.lanes;
    // One lane at a time.
    const goal = lanes[veh.wantLane], step = Math.sign(goal.index - cur.index);
    const target = Math.abs(goal.index - cur.index) < 2 ? goal : [lanes[cur.id - 1], lanes[cur.id + 1]].find((l) => l && l.edge === cur.edge && l.dir === cur.dir && l.index === cur.index + step) ?? goal;
    const toEnd = cur.length - veh.s;
    if (toEnd < 8 || veh.s < veh.spec.length) return;
    const s2 = veh.s * (target.length / cur.length);
    if (s2 > target.length - 6) return;
    const list = this.onLane[target.id];
    let ahead: Vehicle | null = null, behind: Vehicle | null = null;
    for (const u of list) {
      if (u.s >= s2) ahead = u;
      else if (!behind) behind = u;
    }
    const gapA = ahead ? ahead.s - ahead.spec.length - s2 : Infinity;
    const gapB = behind ? s2 - veh.spec.length - behind.s : Infinity;
    if (gapA < Math.max(3, veh.v * 0.7) || gapB < Math.max(4, (behind?.v ?? 0) * 1.0 + 2)) { veh.lcCool = 0.4; return; }
    // Somebody who is just leaving that lane, or crossing into the one beyond, is not out of it yet.
    for (const id of [target.id - 1, target.id + 1]) {
      const l = lanes[id];
      if (!l || l.edge !== target.edge || l.dir !== target.dir || l === cur) continue;
      for (const u of this.onLane[id]) if (Math.abs(u.lat) > ASIDE && u.s - u.spec.length < s2 + 3 && u.s > s2 - veh.spec.length - 3) { veh.lcCool = 0.4; return; }
    }
    // Move across: keep the drawn position, then ease into the new lane.
    this.sampleLane(veh.lane, veh.s, this.tmp);
    const p = projectOnLine(target.pts, target.cum, this.tmp.x, this.tmp.z);
    this.unregister(veh);
    const ol = this.onLane[veh.lane];
    ol.splice(ol.indexOf(veh), 1);
    veh.lane = target.id;
    veh.s = s2;
    this.insertOnLane(veh, target.id);
    veh.lat = p.d;
    veh.latFrom = cur.id;
    veh.lcCool = 3;
    veh.wantLane = goal === target ? -1 : goal.id;
    if (veh.plan[0] !== undefined && lanes[veh.plan[0]].from !== veh.lane) veh.wantLane = lanes[veh.plan[0]].from;
  }

  private insertOnLane(veh: Vehicle, lane: number): void {
    const list = this.onLane[lane];
    let i = list.length;
    while (i > 0 && list[i - 1].s < veh.s) i--;
    list.splice(i, 0, veh);
  }

  /** Arrived on a new edge lane: lane wanted for the next turn, bus leg and stop. */
  private onEnterLane(veh: Vehicle): void {
    const lanes = this.graph.lanes;
    veh.stopped = false;
    veh.go = false;
    veh.wantLane = -1;
    const t = veh.plan[0];
    if (t !== undefined && lanes[t].kind === 'turn' && lanes[t].from !== veh.lane) veh.wantLane = lanes[t].from;
    if (veh.bus) {
      const b = veh.bus;
      const r = this.traffic.busRoutes[b.route];
      const e = lanes[veh.lane].edge;
      if (!b.off && r.edges[b.leg] !== e) {
        const n = r.edges.length;
        const nl = b.leg + 1 < n ? b.leg + 1 : b.cyclic ? 0 : -1;
        if (nl >= 0 && r.edges[nl] === e) b.leg = nl; else b.off = true;
        if ((b.off || nl === 0) && b.trip) { b.trip.onRoad = false; b.trip.done = true; b.trip = null; }
      }
      this.findStop(veh);
    }
  }

  /** The bus's next stop, if it is on the current lane's edge. */
  private findStop(veh: Vehicle): void {
    const b = veh.bus!;
    b.stop = -1;
    if (b.off) return;
    const r = this.traffic.busRoutes[b.route];
    if (b.next >= r.stops.length) return;
    const st = this.traffic.busStops[r.stops[b.next]];
    const lane = this.graph.lanes[veh.lane];
    if (st.edge !== lane.edge || r.edges[b.leg] !== st.edge) return;
    const p = projectOnLine(lane.pts, lane.cum, st.x, st.z);
    // The front stops a little past the stop pole, but clear of the junction's stop line.
    const end = Math.max(lane.length - 3.5, lane.length / 2);
    b.stop = r.stops[b.next];
    b.stopS = Math.max(Math.min(end, veh.spec.length + 1), Math.min(end, p.s + 3));
    // Serve it from the kerb lane.
    const el = this.graph.edgeLanes[lane.edge];
    const kerb = (lane.dir === 1 ? el.ab : el.ba)[0];
    if (kerb !== veh.lane && b.stopS - veh.s > 25) veh.wantLane = kerb;
  }

  private busTick(veh: Vehicle, h: number): void {
    const b = veh.bus!;
    if (b.stop < 0) return;
    if (b.dwell > 0) {
      b.dwell -= h;
      if (b.dwell <= 0) {
        b.dwell = 0;
        const r = this.traffic.busRoutes[b.route];
        b.next = b.next + 1 < r.stops.length ? b.next + 1 : b.cyclic ? 0 : r.stops.length;
        this.findStop(veh);
        if (b.stop >= 0 && b.stopS < veh.s + 1) b.stop = -1; // two stops in one spot: serve the next lane's
      }
      return;
    }
    if (veh.v < 0.2 && Math.abs(b.stopS - veh.s) < 2.5) {
      b.dwell = 15 + this.rand() * 10;
      b.log.push({ stop: b.stop, at: this.clock, dwell: b.dwell });
    } else if (veh.s > b.stopS + 3) {
      // Passed it (couldn't stop in time): count it as served.
      const r = this.traffic.busRoutes[b.route];
      b.next = b.next + 1 < r.stops.length ? b.next + 1 : b.cyclic ? 0 : r.stops.length;
      this.findStop(veh);
    }
  }

  // -------------------------------------------------------------------------------------------------------
  // Routing

  private extendPlan(veh: Vehicle): void {
    const lanes = this.graph.lanes;
    let guard = 0;
    while (veh.plan.length < PLAN_LEN && guard++ < 10) {
      const last = veh.plan.length ? veh.plan[veh.plan.length - 1] : veh.lane;
      const L = lanes[last];
      if (L.kind === 'turn') { veh.plan.push(L.next[0]); continue; }
      // The edge lane two steps before L (for spotting U-turns).
      const n = veh.plan.length;
      const before = n >= 3 ? veh.plan[n - 3] : n === 2 ? veh.lane : n === 1 ? veh.hist[0] : veh.hist[1];
      const t = this.chooseTurn(veh, L, veh.plan.length === 0 && L.id === veh.lane && L.length - veh.s < 40, before ?? -1);
      if (t < 0) break;
      veh.plan.push(t);
    }
  }

  /** Can a bus on this lane of this leg follow its route on? On a short link between junctions there is no room to change lanes. */
  private staysOn(b: Pick<BusState, 'route' | 'cyclic'>, leg: number, lane: number, depth = 3): boolean {
    const g = this.graph, n = this.traffic.busRoutes[b.route].edges.length;
    const next = leg + 1 < n ? leg + 1 : b.cyclic ? 0 : -1;
    if (next < 0 || depth === 0 || g.lanes[lane].length > 60 || g.lanes[lane].approach < 0) return true;
    const want = this.routeLegs[b.route][next];
    return g.approaches[g.lanes[lane].approach].turns.some((t) => g.lanes[t].from === lane && want.includes(g.lanes[t].to) && this.staysOn(b, next, g.lanes[t].to, depth - 1));
  }

  /** Picks the turn at the end of edge lane L (any lane of its approach unless `fromLaneOnly`). */
  private chooseTurn(veh: Vehicle, L: Lane, fromLaneOnly: boolean, before = -1): number {
    const g = this.graph;
    if (L.approach < 0) return -1;
    const app = g.approaches[L.approach];
    const local = fromLaneOnly || L.length < 45;
    let opts = app.turns.filter((t) => !local || g.lanes[t].from === L.id);
    // No U-turns through a short link (a divided road's median): leaving opposite to the way it came in.
    const prev = before >= 0 ? g.lanes[before] : null;
    if (prev && prev.kind === 'edge' && L.length < 40 && opts.length > 1) {
      const n = prev.cum.length - 1;
      const dx = prev.pts[n * 2] - prev.pts[n * 2 - 2], dz = prev.pts[n * 2 + 1] - prev.pts[n * 2 - 1];
      const dl = Math.hypot(dx, dz) || 1;
      const keep = opts.filter((t) => {
        const out = g.lanes[g.lanes[t].to];
        const ox = out.pts[2] - out.pts[0], oz = out.pts[3] - out.pts[1];
        return (dx * ox + dz * oz) / (dl * (Math.hypot(ox, oz) || 1)) > -0.6;
      });
      if (keep.length) opts = keep;
    }
    if (opts.length === 0) return L.next[0] ?? -1;
    // Buses keep to their route.
    const b = veh.bus;
    if (b && !b.off) {
      const r = this.traffic.busRoutes[b.route];
      const n = r.edges.length;
      // Which leg is L on? Track along the plan.
      let leg = b.planLeg;
      if (r.edges[leg] !== L.edge) {
        const nl = leg + 1 < n ? leg + 1 : b.cyclic ? 0 : -1;
        if (nl >= 0 && r.edges[nl] === L.edge) leg = nl;
      }
      const nextLeg = leg + 1 < n ? leg + 1 : b.cyclic ? 0 : -1;
      if (nextLeg >= 0) {
        const want = this.routeLegs[b.route][nextLeg];
        let best = -1, bestScore = -Infinity;
        for (const t of opts) {
          const tl = g.lanes[t];
          if (!want.includes(tl.to)) continue;
          const score = -g.lanes[tl.to].index * 2 - (tl.from === L.id ? 0 : 1) - g.lanes[tl.from].index - (this.staysOn(b, nextLeg, tl.to) ? 0 : 100);
          if (score > bestScore) { bestScore = score; best = t; }
        }
        if (best >= 0) { b.planLeg = nextLeg; return best; }
      }
    }
    let total = 0;
    const w = opts.map((t) => {
      const tl = g.lanes[t];
      const out = g.lanes[tl.to];
      const j = g.junctions[out.toNode];
      let x = (TURN_W[tl.turn ?? 'straight'] ?? 1) * RANK_W[out.rank] * (j.boundary ? 0.5 : 1);
      if (tl.from !== L.id) x *= 0.6;
      total += x;
      return x;
    });
    let u = this.rand() * total;
    for (let i = 0; i < opts.length; i++) { u -= w[i]; if (u < 0) return opts[i]; }
    return opts[opts.length - 1];
  }

  // -------------------------------------------------------------------------------------------------------
  // Crossings for walkers

  private markCrossings(): void {
    const ct = this.crossingTraffic;
    ct.fill(0);
    for (const veh of this.vehicles) {
      this.crossingsAhead(veh, (d, half, c) => {
        // Body over the crosswalk, or about to pass it.
        if (d - half < 0 && d + half + veh.spec.length > 0) ct[c]++;
        else if (veh.v > 0.5 && d < 25) ct[c]++;
      }, veh.spec.length);
      // A body whose rear is still over a crosswalk on the lane behind.
      const back = veh.s - veh.spec.length;
      if (back < 0 && veh.hist[0] >= 0) {
        const L = this.graph.lanes[veh.hist[0]];
        for (const lc of this.graph.laneCrossings[veh.hist[0]]) if (lc.s + lc.half > L.length + back) ct[lc.crossing]++;
      }
    }
  }

  // -------------------------------------------------------------------------------------------------------
  // Population

  private pickPaint(kind: VehicleKind): number {
    const u = this.rand();
    if ((kind === 'van' && u < 0.6) || (kind === 'truck' && u < 0.75)) return 0xf1f1ee;
    return pickWeighted(PAINTS, this.rand());
  }

  private updateCandidates(px: number, pz: number): void {
    if (Math.hypot(px - this.candCentre.x, pz - this.candCentre.z) < 40) return;
    this.candCentre = { x: px, z: pz };
    const g = this.graph;
    this.cand = [];
    this.candW = [];
    let km = 0;
    const R2 = this.radius * this.radius;
    for (let i = 0; i < g.edgeLaneCount; i++) {
      const L = g.lanes[i];
      if (L.length < 14) continue;
      const k = (L.cum.length >> 1) * 2;
      const dx = L.pts[k] - px, dz = L.pts[k + 1] - pz;
      if (dx * dx + dz * dz > R2) continue;
      const w = L.length * RANK_W[L.rank];
      this.cand.push(i);
      this.candW.push(w);
      km += (L.length / 1000) * (L.rank === 0 ? 0.15 : 1);
    }
    this.candKm = km;
  }

  /** Moving vehicles wanted near (px, pz) at this hour and density. */
  targetFor(hours: number, density: number): number {
    return Math.round(Math.min(this.maxVehicles, this.candKm * 7) * trafficLevel(hours) * Math.max(0, density));
  }

  private inView(view: ViewCone | null | undefined, x: number, y: number, z: number, r: number): boolean {
    if (!view) return false;
    const dx = x - view.x, dy = y - view.y, dz = z - view.z;
    if (dx * dx + dy * dy + dz * dz > 900 * 900) return false;
    return sphereInCone(view, x, y + 1, z, r);
  }

  private population(inp: StepInput): void {
    const p = inp.player;
    const px = p?.x ?? 0, pz = p?.z ?? 0;
    // A jump (teleport, first frame): fill the area at once, anywhere.
    if (this.lastPlayer && Math.hypot(px - this.lastPlayer.x, pz - this.lastPlayer.z) > 150) this.refill = true;
    this.lastPlayer = { x: px, z: pz };
    this.updateCandidates(px, pz);
    this.target = this.targetFor(inp.hours, inp.density);
    const R = this.radius;
    const refill = this.refill;
    this.refill = false;

    // Remove: far away, stuck for long, or too many (out of view, farthest first).
    let excess = this.vehicles.length - this.target;
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      const d = Math.hypot(v.x - px, v.z - pz);
      const seen = !refill && this.inView(inp.view, v.x, v.y, v.z, v.spec.length);
      if (seen) {
        // A jam in view that never clears: let a far one go eventually.
        if (v.stuck > 120 && v.blocked <= 0 && d > 150) { this.removeVehicle(v); this.stats.stuckRemoved++; excess--; }
        continue;
      }
      if (d > R + 60 || (v.bus?.off && d > 70)) { this.removeVehicle(v, true); excess--; continue; }
      // Stuck: a jam at a junction clears sooner than a long queue.
      const jammed = (v.reg >= 0 && !v.atRed) || this.graph.lanes[v.lane].kind === 'turn';
      if (v.stuck > (v.bus ? 150 : jammed ? 45 : 90) && v.blocked <= 0) { this.removeVehicle(v); this.stats.stuckRemoved++; excess--; continue; }
      if (excess > 2 && !v.bus && d > 140) { this.removeVehicle(v); excess--; }
    }
    // Spawn.
    let tries = refill ? 400 : 6;
    let made = 0;
    while (this.nonBusCount() < this.target && tries-- > 0 && made < (refill ? 400 : 2)) {
      if (this.trySpawn(inp, px, pz, refill)) made++;
    }
    this.spawnBuses(inp, px, pz, refill);
  }

  private nonBusCount(): number {
    let n = 0;
    for (const v of this.vehicles) if (!v.bus) n++;
    return n;
  }

  private trySpawn(inp: StepInput, px: number, pz: number, refill: boolean): boolean {
    if (this.cand.length === 0) return false;
    const g = this.graph;
    // Weighted lane pick, favouring lanes nearer the player.
    let total = 0;
    const R = this.radius;
    const pick = this.rand();
    for (let i = 0; i < this.cand.length; i++) total += this.candW[i];
    let u = pick * total, li = this.cand[this.cand.length - 1];
    for (let i = 0; i < this.cand.length; i++) { u -= this.candW[i]; if (u < 0) { li = this.cand[i]; break; } }
    const L = g.lanes[li];
    const kind = pickWeighted(MIX.map(([k, w]) => [k, k === 'truck' ? w * (inp.hours > 6 && inp.hours < 19 ? 1 : 0.3) : w] as [VehicleKind, number]), this.rand());
    const spec = SPECS[kind];
    const lo = spec.length + 1, hi = L.length - 6;
    if (hi <= lo) return false;
    const s = lo + this.rand() * (hi - lo);
    this.sampleLane(li, s, this.tmp);
    const d = Math.hypot(this.tmp.x - px, this.tmp.z - pz);
    if (d > R) return false;
    // Nearer lanes are likelier: keep with a chance falling with distance.
    if (this.rand() > 1.25 - d / R) return false;
    if (refill) {
      if (d < 30) return false;
    } else {
      const seen = this.inView(inp.view, this.tmp.x, this.tmp.y, this.tmp.z, spec.length);
      if (seen && d < 0.85 * R) return false;
      if (d < 70) return false;
    }
    // Free spot on the lane.
    for (const u2 of this.onLane[li]) {
      if (u2.s + 10 > s - spec.length && u2.s - u2.spec.length - 10 < s) return false;
    }
    if (!this.roomAt(li, s, spec.length)) return false;
    // Not right before a busy junction.
    if (L.length - s < 25 && this.onLane[li].length > 0) return false;
    // Speed: what the gap ahead allows.
    let v = L.speed * 0.8;
    const list = this.onLane[li];
    let lead: Vehicle | null = null;
    for (const u2 of list) if (u2.s > s) lead = u2;
    if (lead) v = Math.min(v, Math.sqrt(Math.max(0, 2 * 1.5 * (lead.s - lead.spec.length - s - 6))));
    const veh = this.addVehicle(kind, li, s, v);
    if (refill && this.rand() < 0.3) veh.v *= 0.5;
    this.stats.spawned++;
    return true;
  }

  /** Whether nobody's body is where a new vehicle would stand: the tail of one that turns off, one that cuts the corner. */
  private roomAt(lane: number, s: number, length: number): boolean {
    this.sampleLane(lane, s, this.tmp);
    const { x, z } = this.tmp;
    const near = this.vehicles.filter((v) => Math.hypot(v.x - x, v.z - z) < length + v.spec.length + 6);
    for (let d = -6; near.length && d <= length + 1; d += 2) {
      this.sampleLane(lane, Math.max(0, s - d), this.tmp);
      for (const v of near) {
        for (let e = 0; e <= v.spec.length + 1; e += 2) {
          const p = this.behind(v, e, this.tmp2);
          if (Math.hypot(p.x - this.tmp.x, p.z - this.tmp.z) < 2.8) return false;
        }
      }
    }
    return true;
  }

  /** Puts a bus on the road for each trip of the timetable that is due near the player, out of sight. */
  private spawnBuses(inp: StepInput, px: number, pz: number, refill: boolean): void {
    const sv = this.service, R = this.radius;
    const jump = sv.update(this.clock, inp.hours, Math.min(1, Math.max(0, inp.density) + 0.3));
    if (jump) for (const v of this.vehicles) if (v.bus) v.bus.trip = null;
    this.traffic.busRoutes.forEach((r, ri) => {
      const along = this.routeAlong[ri];
      for (const t of sv.trips[ri]) {
        if (t.onRoad || t.done) continue;
        const at = sv.place(t, this.clock);
        // A bus of the line without a trip takes it over: one that came round again, or one from before a jump of the clock.
        let free: Vehicle | null = null, best = Infinity;
        for (const v of this.vehicles) {
          const b = v.bus;
          if (!b || b.route !== ri || b.off || b.trip) continue;
          const d = Math.abs(along[b.leg] + v.s - at);
          if (d < best) { best = d; free = v; }
        }
        if (free) { free.bus!.trip = t; t.onRoad = true; continue; }
        let leg = 0;
        while (leg + 1 < r.edges.length && along[leg + 1] <= at) leg++;
        const lanes = this.routeLegs[ri][leg];
        if (!lanes.length) continue;
        const L = this.graph.lanes[lanes.find((l) => this.staysOn({ route: ri, cyclic: false }, leg, l)) ?? lanes[0]];
        const art = hashRoute(r.ref) < 0.35;
        const spec = SPECS[art ? 'bus18' : 'bus'];
        if (L.length < spec.length + 8) continue;
        const s = Math.min(L.length - 6, Math.max(spec.length + 1, at - along[leg]));
        this.sampleLane(L.id, s, this.tmp);
        const d = Math.hypot(this.tmp.x - px, this.tmp.z - pz);
        if (d > R) continue;
        if (!refill && (d < 90 || (this.inView(inp.view, this.tmp.x, this.tmp.y, this.tmp.z, spec.length) && d < 0.85 * R))) continue;
        if (refill && d < 30) continue;
        let clear = true;
        for (const u of this.onLane[L.id]) if (u.s + 12 > s - spec.length && u.s - u.spec.length - 12 < s) clear = false;
        if (!clear || !this.roomAt(L.id, s, spec.length)) continue;
        const v = this.addBus(ri, leg, s, art, L.id);
        if (v) { v.v = L.speed * 0.6; v.bus!.trip = t; t.onRoad = true; this.stats.spawned++; }
      }
    });
    // Out of service: no trip to drive, and none to wait for.
    for (const v of this.vehicles) if (v.bus && !v.bus.trip && !v.bus.off && (jump || !v.bus.cyclic || !sv.running(v.bus.route))) v.bus.off = true;
  }

  // -------------------------------------------------------------------------------------------------------
  // Parked cars

  private placeParked(share: number, seed: number, bays: NonNullable<SimOptions['bays']>): void {
    const runs = parkingRunsCache(this.traffic, this.graph);
    const cells = new Map<number, ParkedCar[]>();
    /** Whether a car stands in one that is parked already (slots of two kerbs at a bend or a corner, a bay beside the kerb). */
    const taken = (c: ParkedCar) => {
      const i = Math.floor(c.x / 16), j = Math.floor(c.z / 16);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of cells.get(cellKey(i + a, j + b)) ?? []) if (carsTouch(c, o, 0.15)) return true;
      const k = cellKey(i, j), l = cells.get(k);
      if (l) l.push(c); else cells.set(k, [c]);
      return false;
    };
    const park = (r: () => number, at: { x: number; z: number; yaw: number }, slack: number) => {
      const kind = pickWeighted([['sedan', 0.34], ['suv', 0.3], ['hatch', 0.2], ['pickup', 0.08], ['van', 0.08]] as [VehicleKind, number][], r());
      const spec = SPECS[kind];
      // Not quite centred in the slot, a little off the kerb line.
      const fx = -Math.sin(at.yaw), fz = -Math.cos(at.yaw);
      const jitter = (r() - 0.5) * Math.min(slack, Math.max(0, PARK_SLOT - spec.length - 0.3));
      const x = at.x + fx * jitter, z = at.z + fz * jitter;
      const half = spec.wheelbase / 2;
      const yf = this.heightAt(x + fx * half, z + fz * half), yr = this.heightAt(x - fx * half, z - fz * half);
      const paintU = r();
      const paint = kind === 'van' && paintU < 0.5 ? 0xf1f1ee : pickWeighted(PAINTS, r());
      const car: ParkedCar = { kind, paint, x, y: (yf + yr) / 2, z, yaw: at.yaw + (r() - 0.5) * 0.03, pitch: Math.atan2(yf - yr, spec.wheelbase) };
      if (!taken(car)) this.parked.push(car);
    };
    const r = rng(seed * 31 + 5);
    for (const run of runs) for (const slot of run.slots) if (r() <= share) park(r, slot, 1.2);
    const b = rng(seed * 37 + 9); // (its own numbers: the cars along the kerbs stay the same)
    for (const [x, z, yaw] of bays) if (b() <= share) park(b, { x, z, yaw }, 0.3);
  }

  // -------------------------------------------------------------------------------------------------------
  // Drawing pose and the player

  /** Fills x, y, z, yaw, pitch and steer from the front and rear axles on the path (rear follows the front). */
  pose(veh: Vehicle): void {
    const sp = veh.spec;
    const f = this.behind(veh, sp.frontOverhang, this.tmp);
    const fx = f.x, fy = f.y, fz = f.z, pdx = f.dx, pdz = f.dz;
    const rr = this.behind(veh, sp.frontOverhang + sp.wheelbase, this.tmp2);
    let hx = fx - rr.x, hz = fz - rr.z;
    const hl = Math.hypot(hx, hz);
    if (hl < 1e-3) { hx = pdx; hz = pdz; } else { hx /= hl; hz /= hl; }
    const toCentre = sp.length / 2 - sp.frontOverhang;
    veh.x = fx - hx * toCentre - hz * veh.lat;
    veh.z = fz - hz * toCentre + hx * veh.lat;
    veh.y = fy + (rr.y - fy) * (toCentre / sp.wheelbase);
    veh.yaw = Math.atan2(-hx, -hz);
    veh.pitch = Math.atan2(fy - rr.y, sp.wheelbase);
    if (sp.joint !== undefined && sp.rearAxle2 !== undefined) {
      const j = this.behind(veh, sp.joint, this.tmp);
      const jx = j.x, jz = j.z;
      const r2 = this.behind(veh, sp.rearAxle2, this.tmp2);
      // Bend: the rear unit's yaw relative to the front unit's (rotation about +y, like yaw).
      veh.steer = wrapAngle(Math.atan2(-(jx - r2.x), -(jz - r2.z)) - veh.yaw);
    } else {
      // Front wheels: towards the path direction at the front axle (relative yaw).
      veh.steer = Math.max(-0.6, Math.min(0.6, wrapAngle(Math.atan2(-pdx, -pdz) - veh.yaw) * 1.6));
    }
  }

  /**
   * Push needed to move a circle (x, z, radius r, feet at y) out of every vehicle body (moving or parked);
   * returns false when it touches none. Writes the push into out.
   */
  pushOut(x: number, y: number, z: number, r: number, out: { x: number; z: number }): boolean {
    out.x = 0; out.z = 0;
    let hit = false;
    const test = (cx: number, cy: number, cz: number, yaw: number, spec: VehicleSpec, moving: number) => {
      const dx = x + out.x - cx, dz = z + out.z - cz;
      if (dx * dx + dz * dz > (spec.length / 2 + r + 1) ** 2) return;
      if (y > cy + spec.height + 0.2 || y < cy - 1.5) return;
      // Local frame: right (cos yaw, -sin yaw), forward (-sin yaw, -cos yaw).
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const lx = dx * c - dz * s, lz = -dx * s - dz * c;
      const hw = spec.width / 2 + r, hl = spec.length / 2 + r;
      if (Math.abs(lx) >= hw || Math.abs(lz) >= hl) return;
      const px = hw - Math.abs(lx), pz = hl - Math.abs(lz);
      let ox = 0, oz = 0;
      if (px < pz || moving > 0.5) ox = Math.sign(lx || 1) * px; else oz = Math.sign(lz || 1) * pz;
      // Back to world.
      out.x += ox * c - oz * s;
      out.z += -ox * s - oz * c;
      hit = true;
    };
    for (const v of this.vehicles) test(v.x, v.y, v.z, v.yaw, v.spec, v.v);
    for (const p of this.parkedNear(x, z, 12)) test(p.x, p.y, p.z, p.yaw, SPECS[p.kind], 0);
    return hit;
  }

  private parkedGrid: Map<number, ParkedCar[]> | null = null;

  /** Parked cars within about `r` metres of (x, z) (grid cells of 32 m). */
  parkedNear(x: number, z: number, r: number): ParkedCar[] {
    if (!this.parkedGrid) {
      this.parkedGrid = new Map();
      for (const p of this.parked) {
        const k = cellKey(Math.floor(p.x / 32), Math.floor(p.z / 32));
        let l = this.parkedGrid.get(k);
        if (!l) this.parkedGrid.set(k, (l = []));
        l.push(p);
      }
    }
    const out: ParkedCar[] = [];
    const x0 = Math.floor((x - r) / 32), x1 = Math.floor((x + r) / 32), z0 = Math.floor((z - r) / 32), z1 = Math.floor((z + r) / 32);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const l = this.parkedGrid.get(cellKey(cx, cz));
      if (l) for (const p of l) out.push(p);
    }
    return out;
  }
}

type Body = Pick<ParkedCar, 'kind' | 'x' | 'z' | 'yaw'>;
/** Whether two vehicles, seen from above, come closer than `gap` metres (two rectangles, by their four axes). */
export function carsTouch(a: Body, b: Body, gap = 0): boolean {
  const dx = b.x - a.x, dz = b.z - a.z;
  const reach = (c: Body, ux: number, uz: number) => {
    const { length, width } = SPECS[c.kind], cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
    return (Math.abs(sy * ux + cy * uz) * length + Math.abs(cy * ux - sy * uz) * width) / 2;
  };
  for (const c of [a, b]) for (const t of [c.yaw, c.yaw + Math.PI / 2]) {
    const ux = Math.cos(t), uz = -Math.sin(t);
    if (Math.abs(dx * ux + dz * uz) > reach(a, ux, uz) + reach(b, ux, uz) + gap) return false;
  }
  return true;
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function cellKey(cx: number, cz: number): number {
  return (cx + 4096) * 8192 + (cz + 4096);
}

function hashRoute(ref: string): number {
  let h = 2166136261;
  for (let i = 0; i < ref.length; i++) { h ^= ref.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 1000) / 1000;
}

const runCache = new WeakMap<LaneGraph, ParkingRun[]>();
function parkingRunsCache(t: Traffic, g: LaneGraph): ParkingRun[] {
  let r = runCache.get(g);
  if (!r) { r = parkingRuns(t, g); runCache.set(g, r); }
  return r;
}
