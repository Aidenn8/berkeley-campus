import { describe, expect, it } from 'vitest';
import { makeStubWorld } from '../../data/stub';
import { carsTouch, VehicleSim, type PlayerInput } from './sim';
import { busLevel, trafficLevel } from './specs';
import { crossTraffic, dividedTraffic, forkTraffic } from './testNets';
import { makeRoadCyclists } from '../types';

/** Bumper gaps on every lane and into the next lane of each lane's front vehicle. */
function minGap(sim: VehicleSim): number {
  let min = Infinity;
  for (const L of sim.lanes) {
    const list = sim.laneVehicles(L.id);
    for (let i = 1; i < list.length; i++) min = Math.min(min, list[i - 1].s - list[i - 1].spec.length - list[i].s);
    const first = list[0];
    if (first && first.plan[0] !== undefined) {
      const next = sim.laneVehicles(first.plan[0]);
      const last = next[next.length - 1];
      if (last) min = Math.min(min, L.length - first.s + last.s - last.spec.length);
    }
  }
  return min;
}

/** No two conflicting turns of a junction have a vehicle on them at once. */
function conflictFree(sim: VehicleSim): boolean {
  for (const j of sim.graph.junctions) {
    const m = j.turns.length;
    for (let a = 0; a < m; a++) {
      if (!sim.laneVehicles(j.turns[a]).length) continue;
      for (let b = a + 1; b < m; b++) {
        if (j.conflicts[a * m + b] && sim.laneVehicles(j.turns[b]).length) return false;
      }
    }
  }
  return true;
}

const run = (sim: VehicleSim, seconds: number, opts: { dt?: number; hours?: number; density?: number; player?: PlayerInput | null; each?: () => void } = {}) => {
  const dt = opts.dt ?? 1 / 60;
  for (let t = 0; t < seconds; t += dt) {
    sim.step({ dt, hours: opts.hours ?? 12, density: opts.density ?? 1, player: opts.player ?? null });
    opts.each?.();
  }
};

describe('car following', () => {
  it('a queue behind a busy crosswalk forms without overlap, at any frame rate', () => {
    for (const dt of [1 / 60, 1 / 30, 0.1]) {
      const t = crossTraffic({ arm: 400, control: 'none' });
      const sim = new VehicleSim(t, { populate: false, parkedShare: 0 });
      // Northbound lane on the south arm (edge 2 runs centre → south; b → a is northbound).
      const lane = sim.graph.edgeLanes[2].ba[0];
      const ci = 2;
      sim.crossingUse[ci] = 1;
      const kinds = ['sedan', 'bus', 'suv', 'truck', 'hatch', 'van', 'pickup', 'sedan'] as const;
      kinds.forEach((k, i) => sim.addVehicle(k, lane, 20 + i * 2 + i * 14, 11));
      let worst = Infinity;
      run(sim, 60, { dt, each: () => { worst = Math.min(worst, minGap(sim)); } });
      expect(worst).toBeGreaterThan(0.3);
      // Everyone stopped short of the crosswalk (it lies past the stop line, on the turns into the junction).
      const L = sim.lanes[lane];
      for (const id of L.next) expect(sim.graph.laneCrossings[id].some((c) => c.crossing === ci)).toBe(true);
      expect(sim.laneVehicles(lane)).toHaveLength(kinds.length);
      for (const v of sim.laneVehicles(lane)) expect(v.s).toBeLessThan(L.length + 0.01);
      expect(Math.max(...sim.vehicles.map((v) => v.v))).toBeLessThan(0.05);
      // Released: they drive on over it.
      sim.crossingUse[ci] = 0;
      run(sim, 20, { dt });
      expect(sim.laneVehicles(lane).length).toBeLessThan(kinds.length);
    }
  });

  it('brakes for the player standing in the lane and never reaches them', () => {
    const t = crossTraffic({ arm: 400, control: 'none' });
    const sim = new VehicleSim(t, { populate: false, parkedShare: 0 });
    const lane = sim.lanes[sim.graph.edgeLanes[2].ba[0]];
    // Player in the middle of the northbound lane, 200 m from its start.
    const p = { x: 0, z: 0, dx: 0, dz: 0 };
    const pts = lane.pts;
    const k = Math.floor(lane.cum.length / 2);
    p.x = pts[k * 2]; p.z = pts[k * 2 + 1];
    const player: PlayerInput = { x: p.x, y: 0, z: p.z, vx: 0, vz: 0, radius: 0.35 };
    const cars = [0, 1, 2].map((i) => sim.addVehicle('sedan', lane.id, 30 + i * 25, 11));
    let closest = Infinity;
    run(sim, 40, {
      player, each: () => {
        for (const c of cars) {
          // Distance from the player to the car's front bumper corners' line.
          const fx = c.x - Math.sin(c.yaw) * c.spec.length / 2, fz = c.z - Math.cos(c.yaw) * c.spec.length / 2;
          closest = Math.min(closest, Math.hypot(fx - p.x, fz - p.z));
        }
      },
    });
    expect(closest).toBeGreaterThan(1.2);
    expect(cars[0].v).toBeLessThan(0.05);
    expect(minGap(sim)).toBeGreaterThan(0.3);
    // The player steps away: traffic moves on.
    run(sim, 15, { player: { ...player, x: p.x + 30 } });
    expect(cars[0].s).toBeGreaterThan(lane.cum[k] + 5);
  });

  it('keeps behind a road cyclist riding the kerb edge of its lane, and passes one in a bike lane', () => {
    const t = crossTraffic({ arm: 400, control: 'none' });
    const sim = new VehicleSim(t, { populate: false, parkedShare: 0 });
    const lane = sim.lanes[sim.graph.edgeLanes[2].ba[0]];
    // Unit direction along the lane at its middle and the lane's right-hand side.
    const x0 = lane.pts[0], z0 = lane.pts[1], x1 = lane.pts[lane.pts.length - 2], z1 = lane.pts[lane.pts.length - 1];
    const L = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / L, dz = (z1 - z0) / L, rx = -dz, rz = dx;
    const cy = makeRoadCyclists(4);
    cy.count = 1;
    // Riding 4.5 m/s along the right edge of the lane (1.2 m off its centre), from 60 m ahead of the car.
    let s = 90;
    const place = (side: number) => {
      cy.x[0] = x0 + dx * s + rx * side; cy.z[0] = z0 + dz * s + rz * side; cy.y[0] = 0;
      cy.vx[0] = dx * 4.5; cy.vz[0] = dz * 4.5;
    };
    const car = sim.addVehicle('sedan', lane.id, 30, 11);
    let closest = Infinity;
    for (let f = 0; f < 60 * 30; f++) {
      s += 4.5 / 60;
      place(1.2);
      sim.step({ dt: 1 / 60, hours: 12, density: 1, player: null, cyclists: cy });
      closest = Math.min(closest, s - car.s);
    }
    // Never closer than a bike length behind the rider, and down to the rider's speed.
    expect(closest).toBeGreaterThan(2.2);
    expect(car.v).toBeLessThan(5.2);
    expect(car.v).toBeGreaterThan(3.5);
    // The same rider out in a bike lane beside the traffic lane (2.4 m off centre): the car passes.
    const car2 = sim.addVehicle('sedan', lane.id, 5, 11);
    s = car2.s + 30;
    for (let f = 0; f < 60 * 12; f++) {
      s += 4.5 / 60;
      place(2.4);
      sim.step({ dt: 1 / 60, hours: 12, density: 1, player: null, cyclists: cy });
    }
    expect(car2.v).toBeGreaterThan(6);
  });

  it('pushes a player out of a vehicle body', () => {
    const t = crossTraffic({ arm: 400, control: 'none' });
    const sim = new VehicleSim(t, { populate: false, parkedShare: 0 });
    const v = sim.addVehicle('suv', sim.graph.edgeLanes[2].ba[0], 100, 0);
    const out = { x: 0, z: 0 };
    expect(sim.pushOut(v.x + 0.2, v.y, v.z, 0.35, out)).toBe(true);
    const nx = v.x + 0.2 + out.x, nz = v.z + out.z;
    expect(sim.pushOut(nx, v.y, nz, 0.35, out)).toBe(false);
    expect(sim.pushOut(v.x + 6, v.y, v.z, 0.35, out)).toBe(false);
  });
});

describe('junctions', () => {
  it('signals: vehicles enter only on green or yellow, and crossing streams never meet', () => {
    const t = crossTraffic({ arm: 300, control: 'signal' });
    const sim = new VehicleSim(t, { populate: false, parkedShare: 0, seed: 3 });
    const approachLanes = sim.graph.approaches.filter((a) => a.node === 0).map((a) => a.lanes[0]);
    let violations = 0, entries = 0, ok = true;
    const last = new Map<number, number>();
    const committed = new Set<number>();
    for (let step = 0; step < 60 * 240; step++) {
      if (step % 90 === 0) {
        for (const l of approachLanes) {
          const list = sim.laneVehicles(l);
          const tail = list[list.length - 1];
          if (!tail || tail.s > 30) sim.addVehicle('sedan', l, 8, 9);
        }
      }
      sim.step({ dt: 1 / 60, hours: 12, density: 1 });
      for (const v of sim.vehicles) {
        const prev = last.get(v.id);
        const L = sim.lanes[v.lane];
        // The moment a vehicle commits to crossing the stop line, its light is green or yellow (or it turns right on red).
        if (v.committed && !committed.has(v.id)) {
          committed.add(v.id);
          const turn = sim.lanes[v.plan[0]];
          if (sim.signals.approachLight(L.approach, 0) === 'red' && turn.turn !== 'right') violations++;
        }
        if (prev !== undefined && prev !== v.lane && L.kind === 'turn') {
          entries++;
          if (!committed.has(v.id)) violations++;
        }
        last.set(v.id, v.lane);
      }
      if (!conflictFree(sim)) ok = false;
    }
    expect(entries).toBeGreaterThan(60);
    expect(violations).toBe(0);
    expect(ok).toBe(true);
  });

  it('all-way stop: full stop, then in arrival order', () => {
    const t = crossTraffic({ arm: 200, control: 'stop' });
    const sim = new VehicleSim(t, { populate: false, parkedShare: 0 });
    const g = sim.graph;
    const appOf = (edge: number) => g.approaches.find((a) => a.node === 0 && a.edge === edge)!;
    // East, south, west approaches (edges 1, 2, 3), all driving straight on; east arrives first.
    const straight = (edge: number) => appOf(edge).turns.find((id) => g.lanes[id].turn === 'straight')!;
    const order: number[] = [];
    const cars = [[1, 20], [2, 34], [3, 48]].map(([edge, back]) => {
      const lane = g.lanes[appOf(edge).lanes[0]];
      const v = sim.addVehicle('sedan', lane.id, lane.length - back, 8);
      v.plan = [straight(edge), g.lanes[straight(edge)].to];
      return v;
    });
    let minSpeedAtLine = cars.map(() => Infinity);
    run(sim, 40, {
      each: () => {
        cars.forEach((c, i) => {
          const L = g.lanes[c.lane];
          if (L.kind === 'edge' && L.length - c.s < 3) minSpeedAtLine[i] = Math.min(minSpeedAtLine[i], c.v);
          if (L.kind === 'turn' && !order.includes(c.id)) order.push(c.id);
        });
        expect(conflictFree(sim)).toBe(true);
      },
    });
    expect(order).toEqual(cars.map((c) => c.id));
    for (const s of minSpeedAtLine) expect(s).toBeLessThan(0.3);
    minSpeedAtLine = [];
  });

  it('two-way stop: the minor road waits for a car on the major road', () => {
    const t = crossTraffic({ arm: 300, control: 'stop', major: [false, true, false, true] });
    const sim = new VehicleSim(t, { populate: false, parkedShare: 0 });
    const g = sim.graph;
    const app = (edge: number) => g.approaches.find((a) => a.node === 0 && a.edge === edge)!;
    expect(app(1).control).toBe('none');
    expect(app(2).control).toBe('stop');
    const minor = sim.addVehicle('sedan', app(2).lanes[0], g.lanes[app(2).lanes[0]].length - 12, 0);
    minor.plan = [app(2).turns.find((id) => g.lanes[id].turn === 'straight')!];
    minor.plan.push(g.lanes[minor.plan[0]].to);
    // Major-road car from the west at speed, 70 m out, going straight.
    const mLane = g.lanes[app(3).lanes[0]];
    const major = sim.addVehicle('sedan', mLane.id, mLane.length - 70, 11);
    major.plan = [app(3).turns.find((id) => g.lanes[id].turn === 'straight')!];
    major.plan.push(g.lanes[major.plan[0]].to);
    let minorFirst = false, majorIn = false, majorMinSpeed = Infinity;
    run(sim, 25, {
      each: () => {
        if (g.lanes[major.lane].kind === 'turn') majorIn = true;
        if (g.lanes[minor.lane].kind === 'turn' && !majorIn) minorFirst = true;
        if (!majorIn) majorMinSpeed = Math.min(majorMinSpeed, major.v);
        expect(conflictFree(sim)).toBe(true);
      },
    });
    expect(minorFirst).toBe(false);
    expect(majorIn).toBe(true);
    // The major road car did not have to stop.
    expect(majorMinSpeed).toBeGreaterThan(5);
    expect(g.lanes[minor.lane].kind === 'turn' || g.lanes[minor.lane].edge === 0).toBe(true);
  });

  it('divided road: traffic through both halves of the junction never jams the median', () => {
    const sim = new VehicleSim(dividedTraffic(250), { seed: 5, parkedShare: 0, radius: 400 });
    let ok = true;
    run(sim, 300, { hours: 17.5, dt: 1 / 30, each: () => { if (!conflictFree(sim)) ok = false; } });
    expect(ok).toBe(true);
    expect(sim.stats.stuckRemoved).toBe(0);
    expect(minGap(sim)).toBeGreaterThan(0.3);
  });

  it('bodies never cut into each other: where paths part, at a fork, during lane changes, where one appears', () => {
    for (const [net, seeds] of [[crossTraffic({ lanes: 2, arm: 280 }), [1, 2, 3]], [forkTraffic(300), [4, 5, 6]]] as const) {
      for (const seed of seeds) {
        const sim = new VehicleSim(net, { seed, parkedShare: 0, radius: 400 });
        const cut = new Set<string>();
        let seen = 0;
        run(sim, 180, {
          hours: 17.5, dt: 1 / 30,
          each: () => {
            const V = sim.vehicles;
            seen = Math.max(seen, V.length);
            for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) if (carsTouch(V[i], V[j], -0.1)) cut.add(`${V[i].id} ${V[j].id}`);
          },
        });
        expect(seen).toBeGreaterThan(6);
        expect([...cut]).toEqual([]);
      }
    }
  });

  it('busy stub grid at rush hour: no overlaps, no crossing conflicts, traffic keeps moving', () => {
    const w = makeStubWorld();
    const sim = new VehicleSim(w.traffic!, { seed: 11, heightAt: w.heightAt });
    let worst = Infinity, ok = true, moving = 0, samples = 0;
    run(sim, 240, {
      hours: 17.5, dt: 1 / 30,
      each: () => {
        worst = Math.min(worst, minGap(sim));
        if (!conflictFree(sim)) ok = false;
        for (const v of sim.vehicles) { samples++; if (v.v > 1) moving++; }
      },
    });
    expect(sim.count()).toBeGreaterThan(15);
    expect(worst).toBeGreaterThan(0.3);
    expect(ok).toBe(true);
    expect(moving / samples).toBeGreaterThan(0.35);
    expect(sim.stats.stuckRemoved).toBeLessThan(5);
  });
});

describe('population', () => {
  it('traffic level peaks at the commutes and is quiet in the small hours', () => {
    expect(trafficLevel(8.5)).toBeCloseTo(1);
    expect(trafficLevel(17.5)).toBeCloseTo(1);
    expect(trafficLevel(12)).toBeLessThan(0.8);
    for (const h of [1, 2, 3, 4, 5]) expect(trafficLevel(h)).toBeLessThan(0.1);
    expect(trafficLevel(12)).toBeGreaterThan(trafficLevel(22));
    expect(busLevel(3)).toBe(0);
    expect(busLevel(12)).toBe(1);
  });

  it('spawn and despawn follow the time of day and density', () => {
    const w = makeStubWorld();
    const counts: Record<string, number> = {};
    for (const [label, hours, density] of [['rush', 8.5, 1], ['noon', 12.5, 1], ['night', 3, 1], ['phone', 8.5, 0.45]] as const) {
      const sim = new VehicleSim(w.traffic!, { seed: 2, heightAt: w.heightAt });
      run(sim, 30, { hours, density, dt: 1 / 30 });
      counts[label] = sim.vehicles.filter((v) => !v.bus).length;
      expect(Math.abs(counts[label] - sim.target)).toBeLessThanOrEqual(Math.max(3, sim.target * 0.25));
    }
    expect(counts.rush).toBeGreaterThan(counts.noon);
    expect(counts.noon).toBeGreaterThan(counts.night * 3);
    expect(counts.phone).toBeLessThan(counts.rush * 0.6);
    // Evening falls off: the same sim thins out as the hour moves to the small hours.
    const sim = new VehicleSim(w.traffic!, { seed: 4, heightAt: w.heightAt });
    run(sim, 20, { hours: 17.5, dt: 1 / 30 });
    const before = sim.count();
    run(sim, 60, { hours: 3, dt: 1 / 30 });
    expect(sim.count()).toBeLessThan(before * 0.5);
  });

  it('parks cars along the kerbs with parking', () => {
    const w = makeStubWorld();
    const sim = new VehicleSim(w.traffic!, { seed: 2, heightAt: w.heightAt });
    expect(sim.parked.length).toBeGreaterThan(30);
    for (let i = 0; i < sim.parked.length; i++) for (let j = 0; j < i; j++) expect(carsTouch(sim.parked[i], sim.parked[j])).toBe(false);
    for (const p of sim.parked) expect(['sedan', 'suv', 'hatch', 'pickup', 'van']).toContain(p.kind);
  });
});

describe('buses', () => {
  it('dwell 15–25 s at each stop, in route order', () => {
    const w = makeStubWorld();
    const t = w.traffic!;
    const sim = new VehicleSim(t, { populate: false, parkedShare: 0, seed: 9 });
    const bus = sim.addBus(0, 0, 14)!;
    expect(bus).not.toBeNull();
    run(sim, 420, { dt: 1 / 30 });
    const log = bus.bus!.log;
    expect(log.length).toBeGreaterThanOrEqual(6);
    const stops = t.busRoutes[0].stops;
    const first = stops.indexOf(log[0].stop);
    log.forEach((e, i) => {
      expect(e.stop).toBe(stops[(first + i) % stops.length]);
      expect(e.dwell).toBeGreaterThanOrEqual(15);
      expect(e.dwell).toBeLessThanOrEqual(25);
    });
    // It stood at each stop for the dwell (next arrival is at least the dwell later).
    for (let i = 1; i < log.length; i++) expect(log[i].at - log[i - 1].at).toBeGreaterThan(log[i - 1].dwell);
    expect(bus.bus!.off).toBe(false);
  });
});

describe('determinism', () => {
  it('same seed, same traffic; another seed, other traffic', () => {
    const w = makeStubWorld();
    const snap = (seed: number) => {
      const sim = new VehicleSim(w.traffic!, { seed, heightAt: w.heightAt });
      run(sim, 60, { hours: 8.5, dt: 1 / 30, player: { x: 0, y: 80, z: 20, vx: 0, vz: 0, radius: 0.35 } });
      return sim.vehicles.map((v) => `${v.id}:${v.kind}:${v.lane}:${v.s.toFixed(3)}:${v.paint}`).sort().join('|');
    };
    expect(snap(5)).toBe(snap(5));
    expect(snap(5)).not.toBe(snap(6));
  });
});
