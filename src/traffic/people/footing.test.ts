import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { makeStubWorld } from '../../data/stub';
import { createPhysics } from '../../engine/physics/world';
import { NO_SIGNALS } from '../signals';
import { Footing } from './footing';
import { PeopleSim, ST, type StepContext } from './sim';

/** The stub campus on level ground. */
function flatWorld() { const w = makeStubWorld(); w.heightAt = () => 80; return w; }

/** A deck over the south sidewalk (z = 31) from x = -8 to 8, `h` above the ground, with stairs at both ends. */
function withDeck(h: number) {
  const world = flatWorld();
  const physics = createPhysics(world);
  const ground = world.heightAt(0, 31);
  const slab = (x0: number, x1: number, top: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.1, 6));
    m.position.set((x0 + x1) / 2, ground + top - 0.05, 31);
    physics.addWalkable(m);
  };
  slab(-8, 8, h);
  const n = Math.ceil(h / 0.15);
  for (let k = 1; k < n; k++) { const a = 8 + (n - k - 1) * 0.3; slab(a, a + 0.3, (h * k) / n); slab(-a - 0.3, -a, (h * k) / n); }
  const n2 = world.traffic!.crossings.length;
  const sim = new PeopleSim(world, { signals: NO_SIGNALS, crossingUse: new Uint16Array(n2), crossingTraffic: new Uint16Array(n2) }, { seed: 1, density: 1, auto: false });
  sim.solids = { capsuleFree: physics.capsuleFree, pushOut: (p, r, hh) => physics.pushOut(p as THREE.Vector3, r, hh), groundAt: physics.groundAt };
  return { world, physics, ground, sim };
}

const ctx: StepContext = { dt: 1 / 30, hours: 11, weekday: 1, player: { x: 0, z: 20, vx: 0, vz: 0, onBike: false }, inView: () => false };

describe('people stand on what is walked on', () => {
  for (const h of [0.6, 1.4, 3.2]) {
    it(`walkers go over a deck ${h} m above the ground and down again`, () => {
      const { sim, ground } = withDeck(h);
      const g = sim.graph;
      expect(sim.spawnWalker(g.nearest(-31, 31, 2), g.nearest(31, 31, 2), 0)).toBe(0);
      const top: number[] = [], low: number[] = [];
      for (let s = 0; s < 60 * 30 && sim.n; s++) {
        const before = sim.y[0];
        sim.step(ctx);
        if (!sim.n) break;
        expect(Math.abs(sim.y[0] - before)).toBeLessThan(0.21); // no jumps
        if (Math.abs(sim.x[0]) < 7) top.push(sim.y[0] - ground);
        if (Math.abs(sim.x[0]) > 17) low.push(sim.y[0] - ground);
      }
      expect(top.length).toBeGreaterThan(100);
      expect(low.length).toBeGreaterThan(100);
      for (const y of top) expect(y).toBeCloseTo(h, 2);
      for (const y of low) expect(Math.abs(y)).toBeLessThan(0.02);
    });

    it(`somebody put down in the middle of a deck ${h} m up stands on it`, () => {
      const { sim, physics, world, ground } = withDeck(h);
      const F = new Footing(sim.graph, (x, z) => world.heightAt(x, z), physics.groundAt);
      for (const x of [-6, 0, 5]) { expect(F.at(x, 31.5) - ground).toBeCloseTo(h, 3); expect(F.stand(x, 31.5) - ground).toBeCloseTo(h, 3); }
      expect(F.at(25, 31) - ground).toBeCloseTo(0, 3);
    });
  }

  it('the top of a wall or a bench is no floor', () => {
    const world = flatWorld();
    const physics = createPhysics(world);
    const y = world.heightAt(0, 31);
    physics.addCollider({ kind: 'box', center: [0, y + 0.45, 31], half: [0.2, 0.45, 4], yaw: 0, climbable: false, walkableTop: true });
    const n = world.traffic!.crossings.length;
    const sim = new PeopleSim(world, { signals: NO_SIGNALS, crossingUse: new Uint16Array(n), crossingTraffic: new Uint16Array(n) }, { seed: 1, auto: false });
    const F = new Footing(sim.graph, (x, z) => world.heightAt(x, z), physics.groundAt);
    expect(F.stand(0, 31)).toBeNaN();
    expect(F.stand(1.5, 31)).toBeCloseTo(y, 3);
    expect(F.step(0, 31, y)).toBeCloseTo(y, 3);
  });

  it('groups and walkers on a busy plaza keep their feet on its deck', () => {
    const world = flatWorld();
    const physics = createPhysics(world);
    // Everything paved 1.2 m up.
    const m = new THREE.Mesh(new THREE.BoxGeometry(400, 0.1, 400));
    m.position.set(0, world.heightAt(0, 0) + 1.2, 0);
    physics.addWalkable(m);
    const n = world.traffic!.crossings.length;
    const sim = new PeopleSim(world, { signals: NO_SIGNALS, crossingUse: new Uint16Array(n), crossingTraffic: new Uint16Array(n) }, { seed: 4, density: 1, placeDensity: false });
    sim.solids = { capsuleFree: physics.capsuleFree, pushOut: (p, r, h) => physics.pushOut(p as THREE.Vector3, r, h), groundAt: physics.groundAt };
    for (let s = 0; s < 150; s++) sim.step(ctx);
    let seen = 0;
    for (let i = 0; i < sim.n; i++) {
      if (sim.kind[i] === 2 || sim.state[i] === ST.sit) continue; // road cyclists ride on the road
      seen++;
      expect(sim.y[i]).toBeCloseTo(physics.groundAt(sim.x[i], sim.z[i], 1e3), 1);
    }
    expect(seen).toBeGreaterThan(20);
  });
});
