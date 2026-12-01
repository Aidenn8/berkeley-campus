/**
 * Scooter Chaos on the road: watches the vehicles around the rider and reports what counts as disruption.
 *
 * - A car or bus that was moving and is brought to a stop because the rider is in its path (the vehicle
 *   simulation's `blocked` flag) — once per vehicle per while; the driver honks.
 * - Drivers held up honk now and then (a "HONK!" over the roof).
 * - A jam: stopped vehicles queued near the rider (not just waiting at a red light), scored as the queue grows.
 * - Running a red light: riding into a signalised junction at speed from an approach whose light is red.
 * - Lane splitting: shaving past a moving vehicle alongside it at speed.
 * - Riding into a vehicle (moving or parked): the rider bounces off, the vehicle stops, the driver honks.
 *
 * Pure: plain objects in, events out (the mode applies the bounce and draws the honks).
 */
import type { ScoreEvent } from './scooterChaos';

/** The parts of a vehicle this needs (VehicleSim's Vehicle has them all). */
export interface VehicleLike {
  x: number;
  y: number;
  z: number;
  /** Facing (three.js rotation.y; forward = (-sin, -cos)). */
  yaw: number;
  /** Speed, m/s. */
  v: number;
  /** Seconds the rider has been in its path (decays). */
  blocked: number;
  /** Waiting at a red light. */
  atRed: boolean;
  kind: string;
  spec: { length: number; width: number; height: number };
}

export interface ParkedLike { x: number; y: number; z: number; yaw: number; kind: string }

export interface SignalNode {
  x: number;
  z: number;
  /** Radius of the junction box, m. */
  r: number;
  /** Incident edges and the unit direction from the node out along each. */
  edges: { edge: number; dx: number; dz: number }[];
}

export interface RiderLike {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  /** On the carriageway. */
  onRoad: boolean;
}

export interface Honk { x: number; y: number; z: number; bus: boolean }
export interface Bump { nx: number; nz: number; strength: number; x: number; y: number; z: number }

export interface TrafficFrame {
  events: ScoreEvent[];
  honks: Honk[];
  bump: Bump | null;
}

interface Track { moving: number; stopCool: number; honkCool: number; weaveCool: number; bumpCool: number; bumpScore: number }

const RIDER_R = 0.45;

/** Signalised junctions with the directions of their approaches, from the road data. */
export function signalNodes(nodes: readonly { x: number; z: number; control: string }[],
  edges: readonly { a: number; b: number; points: readonly (readonly [number, number])[]; width: number }[]): Map<number, SignalNode> {
  const out = new Map<number, SignalNode>();
  edges.forEach((e, k) => {
    for (const end of [e.a, e.b]) {
      const nd = nodes[end];
      if (!nd || nd.control !== 'signal') continue;
      const pts = e.points;
      if (pts.length < 2) continue;
      const far = end === e.a ? pts[Math.min(1, pts.length - 1)] : pts[Math.max(0, pts.length - 2)];
      let dx = far[0] - nd.x, dz = far[1] - nd.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      let s = out.get(end);
      if (!s) { s = { x: nd.x, z: nd.z, r: 6, edges: [] }; out.set(end, s); }
      s.edges.push({ edge: k, dx, dz });
      s.r = Math.max(s.r, e.width / 2 + 2.5);
    }
  });
  return out;
}

export class ChaosTraffic {
  private readonly tracks = new WeakMap<object, Track>();
  private readonly parkedCool = new WeakMap<object, number>();
  private readonly parkedScored = new WeakMap<object, number>();
  private readonly inside = new Set<number>();
  private readonly redCool = new Map<number, number>();
  private jamLevel = 0;
  private jamQuiet = 0;
  private time = 0;
  private readonly frame: TrafficFrame = { events: [], honks: [], bump: null };

  constructor(
    private readonly signals: Map<number, SignalNode>,
    private readonly light: (node: number, fromEdge: number) => string,
    private readonly rand: () => number = Math.random,
  ) {}

  private track(v: object): Track {
    let t = this.tracks.get(v);
    if (!t) { t = { moving: 0, stopCool: 0, honkCool: 0, weaveCool: 0, bumpCool: 0, bumpScore: 0 }; this.tracks.set(v, t); }
    return t;
  }

  /** One frame. Returns the events (the same object every call: copy what you keep). */
  update(dt: number, rider: RiderLike, vehicles: readonly VehicleLike[], parked: readonly ParkedLike[] = [], parkedSpec: (kind: string) => { length: number; width: number; height: number } | null = () => null): TrafficFrame {
    const f = this.frame;
    f.events.length = 0; f.honks.length = 0; f.bump = null;
    if (!(dt > 0)) return f;
    this.time += dt;
    const rs = Math.hypot(rider.vx, rider.vz);
    let queued = 0;
    for (const veh of vehicles) {
      const dx = veh.x - rider.x, dz = veh.z - rider.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 90 * 90) continue;
      const t = this.track(veh);
      t.stopCool = Math.max(0, t.stopCool - dt);
      t.honkCool = Math.max(0, t.honkCool - dt);
      t.weaveCool = Math.max(0, t.weaveCool - dt);
      t.bumpCool = Math.max(0, t.bumpCool - dt);
      t.bumpScore = Math.max(0, t.bumpScore - dt);
      t.moving = veh.v > 3 ? 3 : Math.max(0, t.moving - dt);
      const bus = veh.kind.startsWith('bus');
      // Forced to stop by the rider in its path.
      if (veh.blocked > 0 && veh.v < 0.7 && t.moving > 0 && t.stopCool <= 0) {
        t.stopCool = 15;
        f.events.push({ kind: bus ? 'busHeld' : 'carStop' });
        this.honk(veh, t, bus);
      } else if (veh.blocked > 0 && veh.v < 3 && t.honkCool <= 0 && this.rand() < dt * 1.5) {
        this.honk(veh, t, bus);
      }
      if (veh.v < 0.5 && !veh.atRed && d2 < 70 * 70) queued++;
      // Local frame: right (cos yaw, -sin yaw), forward (-sin yaw, -cos yaw).
      const c = Math.cos(veh.yaw), s = Math.sin(veh.yaw);
      const rx = rider.x - veh.x, rz = rider.z - veh.z;
      const lx = rx * c - rz * s, lz = -rx * s - rz * c;
      const hw = veh.spec.width / 2, hl = veh.spec.length / 2;
      // Ran into it (the vehicle push-out has already moved the rider out, so test with a margin).
      if (Math.abs(lx) < hw + RIDER_R + 0.35 && Math.abs(lz) < hl + RIDER_R + 0.35 && Math.abs(rider.y - veh.y) < 2.5) {
        const rel = Math.hypot(rider.vx + Math.sin(veh.yaw) * veh.v, rider.vz + Math.cos(veh.yaw) * veh.v);
        if (t.bumpCool <= 0 && rel > 2.2 && !f.bump) {
          t.bumpCool = 1.5;
          // Out of the nearer side of the box.
          const px = hw - Math.abs(lx), pz = hl - Math.abs(lz);
          let ox = 0, oz = 0;
          if (px < pz) ox = Math.sign(lx || 1); else oz = Math.sign(lz || 1);
          f.bump = { nx: ox * c - oz * s, nz: -ox * s - oz * c, strength: Math.min(7, 2.5 + rel * 0.45), x: veh.x, y: veh.y, z: veh.z };
          veh.v = 0;
          // Ramming the same car again and again bounces you every time but scores once in a while.
          if (t.bumpScore <= 0) { t.bumpScore = 10; f.events.push({ kind: 'carBump' }); }
          this.honk(veh, t, bus, true);
          continue;
        }
      }
      // Lane split: alongside a moving vehicle at speed, close but not touching.
      if (rider.onRoad && rs > 6 && veh.v > 2 && t.weaveCool <= 0 && Math.abs(lz) < hl && Math.abs(lx) > hw + 0.2 && Math.abs(lx) < hw + 1.6) {
        t.weaveCool = 6;
        f.events.push({ kind: 'weave' });
      }
    }
    // Parked cars: a bump bounces the rider (and sets off a honk) too.
    if (!f.bump) {
      for (const p of parked) {
        const sp = parkedSpec(p.kind);
        if (!sp) continue;
        const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
        const rx = rider.x - p.x, rz = rider.z - p.z;
        const lx = rx * c - rz * s, lz = -rx * s - rz * c;
        const hw = sp.width / 2, hl = sp.length / 2;
        if (Math.abs(lx) >= hw + RIDER_R + 0.35 || Math.abs(lz) >= hl + RIDER_R + 0.35 || Math.abs(rider.y - p.y) > 2.5) continue;
        const lastBump = this.parkedCool.get(p) ?? -1e9;
        if (rs < 2.2 || lastBump > this.time - 1.5) continue;
        this.parkedCool.set(p, this.time);
        const scores = !this.parkedScored.has(p) || (this.parkedScored.get(p) ?? 0) < this.time - 10;
        const px = hw - Math.abs(lx), pz = hl - Math.abs(lz);
        let ox = 0, oz = 0;
        if (px < pz) ox = Math.sign(lx || 1); else oz = Math.sign(lz || 1);
        f.bump = { nx: ox * c - oz * s, nz: -ox * s - oz * c, strength: Math.min(7, 2.5 + rs * 0.45), x: p.x, y: p.y, z: p.z };
        if (scores) { this.parkedScored.set(p, this.time); f.events.push({ kind: 'carBump' }); }
        f.honks.push({ x: p.x, y: p.y + sp.height, z: p.z, bus: false });
        break;
      }
    }
    // Jams: score as the queue grows by three more.
    if (queued >= 3 && queued >= this.jamLevel + 3) {
      this.jamLevel = queued;
      f.events.push({ kind: 'jam', size: queued });
    }
    if (queued < 2) { this.jamQuiet += dt; if (this.jamQuiet > 6) this.jamLevel = 0; } else this.jamQuiet = 0;
    // Red lights.
    for (const [k, cd] of this.redCool) if (cd < this.time - 10) this.redCool.delete(k);
    if (rs > 4) {
      for (const [node, sn] of this.signals) {
        const dx = rider.x - sn.x, dz = rider.z - sn.z;
        const inBox = dx * dx + dz * dz < sn.r * sn.r;
        if (!inBox) { this.inside.delete(node); continue; }
        if (this.inside.has(node)) continue;
        this.inside.add(node);
        if (this.redCool.has(node)) continue;
        // The approach the rider came in on: the edge pointing back along their travel.
        const hx = rider.vx / rs, hz = rider.vz / rs;
        let best = -1, bd = 0.3;
        for (const e of sn.edges) {
          const d = -(e.dx * hx + e.dz * hz);
          if (d > bd) { bd = d; best = e.edge; }
        }
        if (best >= 0 && this.light(node, best) === 'red') {
          this.redCool.set(node, this.time);
          f.events.push({ kind: 'redLight' });
        }
      }
    }
    return f;
  }

  private honk(veh: VehicleLike, t: Track, bus: boolean, force = false): void {
    if (!force && t.honkCool > 0) return;
    t.honkCool = 2.2 + this.rand() * 1.5;
    this.frame.honks.push({ x: veh.x, y: veh.y + veh.spec.height, z: veh.z, bus });
  }
}
