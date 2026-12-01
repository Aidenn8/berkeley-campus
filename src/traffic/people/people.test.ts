import { describe, expect, it } from 'vitest';
import { makeStubWorld } from '../../data/stub';
import type { World } from '../../data/types';
import { NO_SIGNALS } from '../signals';
import { makeRoadCyclists, type SignalState, type TrafficShared } from '../types';
import { EK, PathCache, RoadIndex, buildWalkGraph, findPath, pathLength } from './graph';
import { capacityFor, classChange, crowdFraction, weekdayOf, ZONE, ZONE_DENSITY, zoneActivity } from './schedule';
import { PeopleSim, ST, type SolidWorld, type StepContext, type VehicleWorld } from './sim';

const MONDAY = 1;
const SATURDAY = 6;

function sharedFor(world: World, signals: SignalState = NO_SIGNALS): TrafficShared {
  const n = world.traffic!.crossings.length;
  return { signals, crossingUse: new Uint16Array(n), crossingTraffic: new Uint16Array(n) };
}

/** A context with the player parked far away (so it never interferes) and nothing in view. */
function ctx(over: Partial<StepContext> = {}): StepContext {
  return {
    dt: 1 / 30, hours: 10 + 55 / 60, weekday: MONDAY,
    player: { x: 0, z: 20, vx: 0, vz: 0, onBike: false },
    inView: () => false,
    ...over,
  };
}

function run(sim: PeopleSim, seconds: number, c: StepContext, each?: (sim: PeopleSim) => void): void {
  const steps = Math.round(seconds / c.dt);
  for (let s = 0; s < steps; s++) {
    sim.step(c);
    each?.(sim);
  }
}

describe('walking graph', () => {
  const world = makeStubWorld();
  const g = buildWalkGraph(world);

  it('joins the stub sidewalk ring, crossings and doors into one network', () => {
    expect(g.n).toBeGreaterThan(world.traffic!.ped.nodes.length / 3 - 1);
    // Every crossing edge maps to a Crossing.
    let crossings = 0;
    for (let e = 0; e < g.edgeCount; e++) if (g.ekind[e] === EK.crossing) { crossings++; expect(g.ecross[e]).toBeGreaterThanOrEqual(0); }
    expect(crossings).toBe(world.traffic!.crossings.length);
    // Doors inside the stub's crossing blocks reach the network; the rest would need to cross a road.
    expect(g.doors.filter((d) => d.node >= 0).length).toBeGreaterThanOrEqual(6);
    expect(g.doors.filter((d) => d.node >= 0 && d.academic).length).toBeGreaterThanOrEqual(2);
    // One connected network.
    let inMain = 0;
    for (let i = 0; i < g.n; i++) if (g.comp[i] === g.main) inMain++;
    expect(inMain).toBe(g.n);
  });

  it('finds shortest paths along edges', () => {
    // Opposite corners of the sidewalk ring: two 62 m sides apart.
    const a = g.nearest(-31, -31, 2), b = g.nearest(31, 31, 2);
    expect(a).toBeGreaterThanOrEqual(0);
    const p = findPath(g, a, b)!;
    expect(p[0]).toBe(a);
    expect(p[p.length - 1]).toBe(b);
    for (let i = 0; i + 1 < p.length; i++) expect(g.edgeBetween(p[i], p[i + 1])).toBeGreaterThanOrEqual(0);
    expect(pathLength(g, p)).toBeCloseTo(124, 0);
    expect(findPath(g, a, a)).toEqual([a]);
  });

  it('caches paths', () => {
    const cache = new PathCache(g, 8);
    const a = g.nearest(-31, -31, 2), b = g.nearest(31, 31, 2);
    const p1 = cache.get(a, b, false);
    expect(cache.get(a, b, false)).toBe(p1);
    expect(cache.hits).toBe(1);
  });

  it('never links a door or loose end across a road', () => {
    const roads = new RoadIndex(world.traffic!);
    for (let e = 0; e < g.edgeCount; e++) {
      if (g.ekind[e] !== EK.link) continue;
      const a = g.ea[e], b = g.eb[e];
      expect(roads.segmentCrosses(g.x[a], g.z[a], g.x[b], g.z[b], 0)).toBe(false);
    }
  });
});

describe('schedule', () => {
  it('the :50 surge raises the target and night lowers it', () => {
    expect(classChange(10 + 55 / 60)).toBeGreaterThan(0.9);
    expect(classChange(10 + 20 / 60)).toBe(0);
    const surge = crowdFraction(10 + 55 / 60, MONDAY);
    const steady = crowdFraction(14 + 20 / 60, MONDAY);
    const evening = crowdFraction(19.5, MONDAY);
    const night = crowdFraction(22.5, MONDAY);
    const late = crowdFraction(3, MONDAY);
    expect(surge).toBeGreaterThan(steady * 1.4);
    expect(steady).toBeGreaterThan(evening);
    expect(evening).toBeGreaterThan(night);
    expect(night).toBeGreaterThan(late);
    expect(late).toBeGreaterThan(0);
    expect(crowdFraction(10 + 55 / 60, SATURDAY)).toBeLessThan(surge * 0.6);
  });

  it('caps the crowd by tier density', () => {
    expect(capacityFor(1)).toBe(400);
    expect(capacityFor(0.45)).toBeLessThanOrEqual(150);
  });

  it('reads the Berkeley weekday', () => {
    // 2026-11-30 12:00 Berkeley (20:00 UTC) is a Monday; 07:00 UTC on Dec 5 is still Friday night in Berkeley.
    expect(weekdayOf(new Date(Date.UTC(2026, 10, 30, 20)))).toBe(1);
    expect(weekdayOf(new Date(Date.UTC(2026, 11, 5, 7)))).toBe(5);
  });

  it('the simulation target follows the schedule', () => {
    const world = makeStubWorld();
    const sim = new PeopleSim(world, sharedFor(world), { seed: 3, density: 1, placeDensity: false });
    expect(sim.target(10 + 55 / 60, MONDAY)).toBeGreaterThan(sim.target(14 + 20 / 60, MONDAY));
    expect(sim.target(22.5, MONDAY)).toBeLessThan(sim.target(14 + 20 / 60, MONDAY));
  });
});

describe('people simulation', { timeout: 30000 }, () => {
  it('fills toward the target and pours out of doors at the class change', () => {
    const world = makeStubWorld();
    const sim = new PeopleSim(world, sharedFor(world), { seed: 5, density: 1, warm: false, placeDensity: false });
    run(sim, 40, ctx());
    expect(sim.n).toBeGreaterThan(20);
    expect(sim.stats.spawnDoor).toBeGreaterThan(sim.stats.spawnEdge);
    const night = new PeopleSim(world, sharedFor(world), { seed: 5, density: 1, warm: false, placeDensity: false });
    run(night, 40, ctx({ hours: 22.5 }));
    expect(night.n).toBeLessThan(sim.n);
  });

  it('thins out after a jump from the class change to late evening, without vanishing in view', () => {
    const world = makeStubWorld();
    const sim = new PeopleSim(world, sharedFor(world), { seed: 8, density: 1, placeDensity: false });
    const inView = (x: number) => x > 0; // half the area is on screen
    run(sim, 20, ctx({ inView }));
    const busy = sim.n;
    const late = ctx({ inView, hours: 22.5 });
    // Doors people step into (inside the wall, hidden by the building).
    const atDoor = (x: number, z: number) => sim.graph.doors.some((d) => Math.hypot(d.ix - x, d.iz - z) < 1.6);
    let vanishedInView = 0, intoDoors = 0;
    let prev = new Map<number, [number, number]>();
    run(sim, 150, late, (s) => {
      const now = new Map<number, [number, number]>();
      for (let i = 0; i < s.n; i++) now.set(s.id[i], [s.x[i], s.z[i]]);
      for (const [id, [x, z]] of prev) {
        if (now.has(id) || !inView(x)) continue;
        if (atDoor(x, z)) intoDoors++; else vanishedInView++;
      }
      prev = now;
    });
    expect(busy).toBeGreaterThan(300);
    expect(sim.n).toBeLessThan(busy * 0.5);
    // People go home through doors even in view; nobody else pops out of sight.
    expect(vanishedInView).toBe(0);
    expect(intoDoors).toBeGreaterThan(0);
  });

  it('walkers never stand on a road except on a crossing', () => {
    const world = makeStubWorld();
    const roads = new RoadIndex(world.traffic!);
    const sim = new PeopleSim(world, sharedFor(world), { seed: 11, density: 1, placeDensity: false });
    let checked = 0, bad = 0;
    run(sim, 90, ctx(), (s) => {
      for (let i = 0; i < s.n; i++) {
        if (s.kind[i] === 2) continue; // road cyclists ride the kerb lane
        if (!roads.inside(s.x[i], s.z[i])) continue;
        checked++;
        if (s.crossingOf(i) < 0) bad++;
      }
    });
    expect(checked).toBeGreaterThan(0); // people did cross
    expect(bad).toBe(0);
  });

  it('waits for the walk signal and counts itself in crossingUse', () => {
    const world = makeStubWorld();
    let walk = false;
    const signals: SignalState = { nodes: [5, 6, 9, 10], vehicleLight: () => 'green', walk: () => walk };
    const shared = sharedFor(world, signals);
    const sim = new PeopleSim(world, shared, { seed: 2, density: 1, placeDensity: false });
    let onCrossing = 0, waiting = 0;
    run(sim, 45, ctx(), (s) => {
      for (let i = 0; i < s.n; i++) {
        if (s.segKind(i) === EK.crossing && s.kind[i] !== 2) onCrossing++;
        if (s.state[i] === ST.wait) waiting++;
      }
    });
    // Warm start never places anyone on a crossing, and nobody steps on while the signal says don't walk.
    expect(onCrossing).toBe(0);
    expect(waiting).toBeGreaterThan(0);
    for (const u of shared.crossingUse) expect(u).toBe(0);

    walk = true;
    let used = 0, mismatches = 0;
    run(sim, 30, ctx(), (s) => {
      const expected = new Uint16Array(shared.crossingUse.length);
      for (let i = 0; i < s.n; i++) { const c = s.crossingOf(i); if (c >= 0) expected[c]++; }
      for (let c = 0; c < expected.length; c++) {
        if (expected[c] !== shared.crossingUse[c]) mismatches++;
        used += shared.crossingUse[c];
      }
    });
    expect(used).toBeGreaterThan(0);
    expect(mismatches).toBe(0);
  });

  it('crosses a two-part crossing (kerb, middle, kerb) in one go, never waiting in the road', () => {
    const world = makeStubWorld();
    // Split every crossing edge at a middle node that sits on the Crossing point, as in the real data.
    const P = world.traffic!.ped;
    const nodes = Array.from(P.nodes), edges = Array.from(P.edges), kind = Array.from(P.kind);
    const m = edges.length / 2;
    for (let e = 0; e < m; e++) {
      if (kind[e] !== EK.crossing) continue;
      const a = edges[e * 2], b = edges[e * 2 + 1];
      const mid = nodes.length / 3;
      const mx = (nodes[a * 3] + nodes[b * 3]) / 2, mz = (nodes[a * 3 + 2] + nodes[b * 3 + 2]) / 2;
      nodes.push(mx, (nodes[a * 3 + 1] + nodes[b * 3 + 1]) / 2, mz);
      edges[e * 2 + 1] = mid;
      edges.push(mid, b); kind.push(EK.crossing);
      const c = world.traffic!.crossings.reduce((best, cc, ci) => (Math.hypot(cc.x - mx, cc.z - mz) < Math.hypot(world.traffic!.crossings[best].x - mx, world.traffic!.crossings[best].z - mz) ? ci : best), 0);
      world.traffic!.crossings[c].x = mx; world.traffic!.crossings[c].z = mz;
    }
    world.traffic!.ped = { nodes: new Float32Array(nodes), edges: new Uint32Array(edges), kind: new Uint8Array(kind) };
    let walk = true;
    const signals: SignalState = { nodes: [], vehicleLight: () => 'green', walk: () => walk };
    const shared = sharedFor(world, signals);
    const roads = new RoadIndex(world.traffic!);
    const sim = new PeopleSim(world, shared, { seed: 21, density: 1, placeDensity: false });
    let crossed = 0, waitingInRoad = 0, mismatches = 0, t = 0, longest = 0;
    const inRoadSince = new Map<number, number>();
    run(sim, 90, ctx(), (s) => {
      t += 1 / 30;
      walk = t % 30 < 12; // the signal changes while people are crossing
      const expected = new Uint16Array(shared.crossingUse.length);
      const seen = new Set<number>();
      for (let i = 0; i < s.n; i++) {
        const c = s.crossingOf(i);
        if (c >= 0) expected[c]++;
        if (s.kind[i] === 2 || !roads.inside(s.x[i], s.z[i])) continue;
        crossed++;
        if (s.state[i] === ST.wait) waitingInRoad++;
        const id = s.id[i];
        seen.add(id);
        if (!inRoadSince.has(id)) inRoadSince.set(id, t);
        longest = Math.max(longest, t - inRoadSince.get(id)!);
      }
      for (const id of [...inRoadSince.keys()]) if (!seen.has(id)) inRoadSince.delete(id);
      for (let c = 0; c < expected.length; c++) if (expected[c] !== shared.crossingUse[c]) mismatches++;
    });
    expect(crossed).toBeGreaterThan(0);
    // Nobody stops for the signal in the road, and nobody gets stuck there (a 16 m crossing takes ~12 s).
    expect(waitingInRoad).toBe(0);
    expect(longest).toBeLessThan(30);
    expect(mismatches).toBe(0);
  });

  it('at an unsignalised crossing waits until no vehicle is coming', () => {
    const world = makeStubWorld();
    for (const c of world.traffic!.crossings) c.signal = false;
    const shared = sharedFor(world);
    shared.crossingTraffic.fill(1);
    const sim = new PeopleSim(world, shared, { seed: 4, density: 1, placeDensity: false });
    let onCrossing = 0;
    run(sim, 40, ctx(), (s) => { for (let i = 0; i < s.n; i++) if (s.crossingOf(i) >= 0) onCrossing++; });
    expect(onCrossing).toBe(0);
    shared.crossingTraffic.fill(0);
    run(sim, 30, ctx(), (s) => { for (let i = 0; i < s.n; i++) if (s.crossingOf(i) >= 0) onCrossing++; });
    expect(onCrossing).toBeGreaterThan(0);
  });

  it('avoidance keeps a minimum separation', () => {
    const world = makeStubWorld();
    const sim = new PeopleSim(world, sharedFor(world), { seed: 9, density: 1, auto: false });
    const g = sim.graph;
    const a = g.nearest(-31, -31, 2), b = g.nearest(31, -31, 2);
    // Two streams walking at each other along one side of the ring, staggered starts.
    for (let k = 0; k < 18; k++) {
      sim.spawnWalker(a, b, k * 1.1);
      sim.spawnWalker(b, a, k * 1.1);
    }
    expect(sim.n).toBe(36);
    let minD = Infinity;
    run(sim, 75, ctx(), (s) => {
      for (let i = 0; i < s.n; i++) for (let j = i + 1; j < s.n; j++) {
        minD = Math.min(minD, Math.hypot(s.x[i] - s.x[j], s.z[i] - s.z[j]));
      }
    });
    // Personal space is 0.56 m; head-on streams squeeze briefly (0.40-0.55 m over seeds), never overlap.
    expect(minD).toBeGreaterThan(0.38);
    // They got past each other (not jammed): most arrived and left.
    expect(sim.n).toBeLessThan(12);
  });

  it('walkers step aside for the player and look at them', () => {
    const world = makeStubWorld();
    const sim = new PeopleSim(world, sharedFor(world), { seed: 1, density: 1, auto: false });
    const g = sim.graph;
    const a = g.nearest(-31, 31, 2), b = g.nearest(31, 31, 2);
    const i = sim.spawnWalker(a, b, 0);
    expect(i).toBe(0);
    const lane = sim.z[0];
    const player = { x: 0, z: lane, vx: 0, vz: 0, onBike: false };
    let minD = Infinity, looked = 0, passed = false;
    run(sim, 60, ctx({ player }), (s) => {
      if (s.n === 0) { passed = true; return; }
      minD = Math.min(minD, Math.hypot(s.x[0] - player.x, s.z[0] - player.z));
      if (Math.abs(s.headYaw[0]) > 0.3) looked++;
      if (s.x[0] > 5) passed = true;
    });
    expect(minD).toBeGreaterThan(0.7);
    expect(looked).toBeGreaterThan(0);
    expect(passed).toBe(true);
  });

  it('walks around solid props (a club table on the walkway), never through them', () => {
    const world = makeStubWorld();
    const sim = new PeopleSim(world, sharedFor(world), { seed: 1, density: 1, auto: false });
    // A table across the right-hand part of the south sidewalk.
    const T = { x0: -1, x1: 1, z0: 31.0, z1: 31.85 };
    const gap = (x: number, z: number) => Math.hypot(Math.max(T.x0 - x, 0, x - T.x1), Math.max(T.z0 - z, 0, z - T.z1));
    const solids: SolidWorld = {
      capsuleFree: (x, _y, z, r = 0.35) => gap(x, z) >= r,
      pushOut: (pos, r) => {
        const d = gap(pos.x, pos.z);
        if (d >= r) return false;
        // Out through the nearest side.
        const out = [pos.x - T.x0 + r, T.x1 - pos.x + r, pos.z - T.z0 + r, T.z1 - pos.z + r];
        const k = out.indexOf(Math.min(...out));
        if (k === 0) pos.x = T.x0 - r; else if (k === 1) pos.x = T.x1 + r; else if (k === 2) pos.z = T.z0 - r; else pos.z = T.z1 + r;
        return true;
      },
    };
    sim.solids = solids;
    const g = sim.graph;
    const a = g.nearest(-31, 31, 2), b = g.nearest(31, 31, 2);
    for (let k = 0; k < 4; k++) sim.spawnWalker(a, b, k * 3);
    let minGap = Infinity, passed = 0;
    const seen = new Set<number>();
    run(sim, 70, ctx(), (s) => {
      for (let i = 0; i < s.n; i++) {
        minGap = Math.min(minGap, gap(s.x[i], s.z[i]));
        if (s.x[i] > 4) seen.add(s.id[i]);
      }
      passed = seen.size;
    });
    expect(minGap).toBeGreaterThan(0.2);
    expect(passed).toBe(4);
  });

  it('road cyclists brake behind vehicles and never ride into one', () => {
    const world = makeStubWorld();
    const sim = new PeopleSim(world, sharedFor(world), { seed: 12, density: 1, placeDensity: false });
    // A stopped bus across the middle of every road (3 m long, kerb to kerb).
    const blocks = world.traffic!.edges.map((e) => {
      const [ax, az] = e.points[0], [bx, bz] = e.points[e.points.length - 1];
      const L = Math.hypot(bx - ax, bz - az);
      return { x: (ax + bx) / 2, z: (az + bz) / 2, ux: (bx - ax) / L, uz: (bz - az) / L, hl: 1.5, hw: e.width / 2 };
    });
    const local = (b: (typeof blocks)[number], x: number, z: number) => {
      const dx = x - b.x, dz = z - b.z;
      return { a: dx * b.ux + dz * b.uz, l: -dx * b.uz + dz * b.ux };
    };
    const vehicles: VehicleWorld = {
      pushOut: (x, _y, z, r, out) => {
        out.x = 0; out.z = 0;
        for (const b of blocks) {
          const { a, l } = local(b, x, z);
          if (Math.abs(a) >= b.hl + r || Math.abs(l) >= b.hw + r) continue;
          const push = Math.sign(a || 1) * (b.hl + r - Math.abs(a));
          out.x = b.ux * push; out.z = b.uz * push;
          return true;
        }
        return false;
      },
    };
    sim.vehicles = vehicles;
    let riders = 0, inside = 0, stopped = 0;
    run(sim, 60, ctx({ hours: 14 }), (s) => {
      for (let i = 0; i < s.n; i++) {
        if (s.kind[i] !== 2) continue;
        riders++;
        for (const b of blocks) {
          const { a, l } = local(b, s.x[i], s.z[i]);
          if (Math.abs(a) < b.hl && Math.abs(l) < b.hw) inside++;
          else if (Math.abs(a) < b.hl + 4 && Math.abs(l) < b.hw && s.speed[i] < 0.3) stopped++;
        }
      }
    });
    expect(riders).toBeGreaterThan(0);
    expect(inside).toBe(0);
    expect(stopped).toBeGreaterThan(0);
  });

  it('publishes its road cyclists for the vehicles every step', () => {
    const world = makeStubWorld();
    const shared = { ...sharedFor(world), roadCyclists: makeRoadCyclists(64) };
    const sim = new PeopleSim(world, shared, { seed: 12, density: 1, placeDensity: false });
    let seen = 0;
    run(sim, 20, ctx({ hours: 14 }), (s) => {
      const out = shared.roadCyclists;
      const riders: number[] = [];
      for (let i = 0; i < s.n; i++) if (s.kind[i] === 2) riders.push(i);
      expect(out.count).toBe(Math.min(64, riders.length));
      riders.slice(0, out.count).forEach((i, k) => {
        expect(out.x[k]).toBeCloseTo(s.x[i], 4);
        expect(out.z[k]).toBeCloseTo(s.z[i], 4);
        expect(out.vx[k]).toBeCloseTo(s.vx[i], 4);
      });
      seen = Math.max(seen, out.count);
    });
    expect(seen).toBeGreaterThan(0);
  });

  it('a walker the player runs into staggers back a step and carries on', () => {
    const world = makeStubWorld();
    const sim = new PeopleSim(world, sharedFor(world), { seed: 1, density: 1, auto: false });
    const g = sim.graph;
    const a = g.nearest(-31, 31, 2), b = g.nearest(31, 31, 2);
    sim.spawnWalker(a, b, 25);
    const x0 = sim.x[0], z0 = sim.z[0];
    // The player sprints in from the side and runs straight into the walker.
    const player = { x: x0, z: z0 - 12, vx: 0, vz: 6, onBike: false };
    let staggered = false, resumed = false, hit = false;
    const c = ctx({ player });
    run(sim, 8, c, (s) => {
      if (!hit && s.n) {
        const dx = s.x[0] - player.x, dz = s.z[0] - player.z, d = Math.hypot(dx, dz);
        player.vx = (6 * dx) / d; player.vz = (6 * dz) / d;
        if (d < 0.5) hit = true;
      }
      player.x += player.vx * c.dt;
      player.z += player.vz * c.dt;
      if (s.state[0] === ST.stagger) staggered = true;
      else if (staggered && s.state[0] === ST.walk) resumed = true;
      expect(Number.isFinite(s.x[0]) && Number.isFinite(s.z[0])).toBe(true);
    });
    expect(staggered).toBe(true);
    expect(resumed).toBe(true);
  });

  it('is deterministic for a seed', () => {
    const world = makeStubWorld();
    const make = (seed: number) => new PeopleSim(world, sharedFor(world), { seed, density: 1, placeDensity: false });
    const s1 = make(7), s2 = make(7), s3 = make(8);
    const c = ctx({ player: { x: 5, z: 25, vx: 1, vz: 0, onBike: false } });
    run(s1, 20, c); run(s2, 20, c); run(s3, 20, c);
    expect(s1.n).toBe(s2.n);
    expect(Array.from(s1.x.subarray(0, s1.n))).toEqual(Array.from(s2.x.subarray(0, s2.n)));
    expect(Array.from(s1.z.subarray(0, s1.n))).toEqual(Array.from(s2.z.subarray(0, s2.n)));
    expect(Array.from(s3.x.subarray(0, s3.n))).not.toEqual(Array.from(s1.x.subarray(0, s1.n)));
  });

  it('only spawns where the camera cannot see, except out of doors', () => {
    const world = makeStubWorld();
    const sim = new PeopleSim(world, sharedFor(world), { seed: 6, density: 1, warm: false, placeDensity: false });
    let seenSpawn = 0;
    const inView = (x: number, _y: number, z: number) => Math.hypot(x, z - 20) < 60;
    run(sim, 30, ctx({ inView, hours: 14 + 20 / 60 }), (s) => { seenSpawn += s.stats.lastSpawnInViewNotDoor; });
    expect(seenSpawn).toBe(0);
  });

  it('sizes the crowd by walkway and kind of place: a residential street gets a few people, Sproul many', () => {
    const world = makeStubWorld();
    const make = (zone: number) => {
      const sim = new PeopleSim(world, sharedFor(world), { seed: 3, density: 1 });
      sim.zone.fill(zone);
      run(sim, 6, ctx({ hours: 10 }));
      return sim;
    };
    const home = make(ZONE.residential), core = make(ZONE.core);
    expect(home.zoneLen[ZONE.residential]).toBeGreaterThan(0);
    // Target = walkway metres x people per metre x the hour's activity.
    const want = home.zoneLen[ZONE.residential] * ZONE_DENSITY[ZONE.residential] * zoneActivity(ZONE.residential, 10, MONDAY);
    expect(home.target(10, MONDAY)).toBe(Math.round(want));
    expect(core.target(10, MONDAY)).toBeGreaterThan(home.target(10, MONDAY) * 6);
    expect(home.n).toBeLessThanOrEqual(home.target(10, MONDAY) + 3);
    expect(core.n).toBeGreaterThan(home.n * 4);
  });

  it('keeps the shopping streets alive by day and into the evening, and residential streets quiet at night', () => {
    for (const h of [9.5, 11, 13, 15, 17, 19]) expect(zoneActivity(ZONE.commercial, h, MONDAY)).toBeGreaterThan(0.55);
    const evening = zoneActivity(ZONE.commercial, 21.5, MONDAY);
    expect(evening).toBeGreaterThan(0.4);
    expect(evening).toBeLessThan(zoneActivity(ZONE.commercial, 13, MONDAY));
    expect(zoneActivity(ZONE.residential, 3, MONDAY)).toBeLessThan(0.15);
    expect(ZONE_DENSITY[ZONE.core]).toBeGreaterThan(ZONE_DENSITY[ZONE.campus]);
    expect(ZONE_DENSITY[ZONE.commercial]).toBeGreaterThan(ZONE_DENSITY[ZONE.campus]);
    expect(ZONE_DENSITY[ZONE.campus]).toBeGreaterThan(ZONE_DENSITY[ZONE.residential] * 1.5);
  });

  it('a clock jump to a busy hour fills part of the shortfall at once and the rest walks in', () => {
    const world = makeStubWorld();
    const sim = new PeopleSim(world, sharedFor(world), { seed: 4, density: 1, placeDensity: false });
    run(sim, 3, ctx({ hours: 3 }));
    const before = sim.n;
    const T = sim.target(10 + 55 / 60, MONDAY);
    sim.rewarm();
    sim.step(ctx({ hours: 10 + 55 / 60, dt: 0 }));
    expect(sim.n).toBeLessThan(before + (T - before) * 0.75);
    expect(sim.n).toBeGreaterThan(before);
    run(sim, 10, ctx({ hours: 10 + 55 / 60 }));
    expect(sim.n).toBeGreaterThan(T * 0.85);
  });

  it('a teleport (a cut) starts the crowd over round the new spot, and repeated cuts never drain it', () => {
    const world = makeStubWorld();
    const sim = new PeopleSim(world, sharedFor(world), { seed: 9, density: 1 });
    const fresh = new PeopleSim(world, sharedFor(world), { seed: 9, density: 1 });
    const h = 10 + 52 / 60;
    run(fresh, 4, ctx({ hours: h }));
    const spots: [number, number, number][] = [[0, 20, h], [25, -20, 16.3], [-20, 0, 3], [0, 20, 21.5], [20, 10, h], [0, 20, h]];
    for (const [x, z, hours] of spots) {
      sim.step(ctx({ hours, cut: true, player: { x, z, vx: 0, vz: 0, onBike: false } }));
      run(sim, 1.5, ctx({ hours, player: { x, z, vx: 0, vz: 0, onBike: false } }));
    }
    run(sim, 2.5, ctx({ hours: h }));
    const T = sim.target(h, MONDAY);
    expect(sim.nearCount).toBeGreaterThan(T * 0.85);
    expect(sim.n).toBeGreaterThan(fresh.n * 0.8);
    expect(sim.stats.near).toBeGreaterThan(sim.stats.nearWant * 0.7);
  });

  it('a plaza fills by area at the class change, people spread across its width', () => {
    const world = makeStubWorld();
    world.places.push({
      id: 'sproul', name: 'Sproul Plaza', caption: '', kind: 'open', center: [0, 0], radius: 26, berkeleyTime: false, source: 'stub',
      polygon: [[-26, -26], [26, -26], [26, 26], [-26, 26]],
    });
    const sim = new PeopleSim(world, sharedFor(world), { seed: 13, density: 1 });
    expect(sim.plazas.length).toBe(1);
    const h = 10 + 53 / 60;
    run(sim, 20, ctx({ hours: h }));
    const pl = sim.plazas[0];
    expect(sim.stats.spawnPlaza).toBeGreaterThan(10);
    expect(pl.have).toBeGreaterThan(15);
    // Spread: occupied 6 m cells inside the plaza, not one line.
    const cells = new Set<number>();
    for (let i = 0; i < sim.n; i++) {
      if (Math.abs(sim.x[i]) < 25 && Math.abs(sim.z[i]) < 25) cells.add(Math.floor(sim.x[i] / 6) * 100 + Math.floor(sim.z[i] / 6));
    }
    expect(cells.size).toBeGreaterThan(10);
  });
});
