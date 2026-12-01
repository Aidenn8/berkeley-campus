import { describe, expect, it } from 'vitest';
import { makeStubWorld } from '../../data/stub';
import type { World } from '../../data/types';
import { NO_SIGNALS } from '../signals';
import type { TrafficShared } from '../types';
import { POSE } from './anim';
import {
  HARD, KP, LIGHT, MAX_KNOCK, knockAt, knockBody, knockLength, knockMotion, knockPose, knockTimeline, launchSpeed,
  shoutFor, type KnockBody,
} from './knock';
import { PeopleSim, ST, type ChaosLink, type StepContext } from './sim';

function sharedFor(world: World): TrafficShared {
  const n = world.traffic!.crossings.length;
  return { signals: NO_SIGNALS, crossingUse: new Uint16Array(n), crossingTraffic: new Uint16Array(n) };
}

function ctx(over: Partial<StepContext> = {}): StepContext {
  return {
    dt: 1 / 30, hours: 10 + 52 / 60, weekday: 1,
    player: { x: 0, z: 20, vx: 0, vz: 0, onBike: false },
    inView: () => false,
    ...over,
  };
}

const chaosLink = (): ChaosLink => ({ radius: 0.5, air: false, weekday: 3, events: [] });

describe('knockdown timeline', () => {
  it('picks a stumble, a fall onto the bottom or a tumble by severity', () => {
    expect(knockTimeline(0.1, 0.5)[0][0]).toBe(KP.stumble);
    expect(knockTimeline(0.4, 0.5).map(([p]) => p)).toEqual([KP.fly, KP.sit, KP.rise, KP.brush, KP.react]);
    expect(knockTimeline(0.9, 0.5).map(([p]) => p)).toEqual([KP.fly, KP.slide, KP.down, KP.sit, KP.rise, KP.brush, KP.react]);
  });

  it('always ends (everyone gets up) within MAX_KNOCK, for any severity and seed, even bad input', () => {
    for (let s = -0.5; s <= 1.5; s += 0.01) {
      for (let r = 0; r <= 1; r += 0.1) {
        const len = knockLength(s, r);
        expect(len).toBeGreaterThan(1);
        expect(len).toBeLessThanOrEqual(MAX_KNOCK);
        expect(knockAt(s, r, len + 0.01).phase).toBe(KP.done);
      }
    }
    expect(knockAt(Number.NaN, 0.5, 100).phase).toBe(KP.done);
    expect(knockAt(0.7, 0.5, Number.POSITIVE_INFINITY).phase).toBe(KP.done);
  });

  it('every knockdown passes through getting up (rise or stumble) and a react, in order', () => {
    for (const s of [0.1, LIGHT + 0.05, HARD + 0.05, 1]) {
      const seen: number[] = [];
      for (let t = 0; t < knockLength(s, 0.3); t += 0.02) {
        const ph = knockAt(s, 0.3, t).phase;
        if (seen[seen.length - 1] !== ph) seen.push(ph);
      }
      for (let k = 1; k < seen.length; k++) expect(seen[k]).toBeGreaterThan(seen[k - 1]);
      expect(seen[seen.length - 1]).toBe(KP.react);
      if (s >= LIGHT) expect(seen).toContain(KP.rise);
    }
  });

  it('flies harder and farther with speed, and stands still once down', () => {
    expect(launchSpeed(1)).toBeGreaterThan(launchSpeed(0.6));
    expect(launchSpeed(0.6)).toBeGreaterThan(launchSpeed(0.1));
    expect(knockMotion(0.8, { phase: KP.fly, u: 0.1, t: 0.05 })).toBeGreaterThan(0.9);
    expect(knockMotion(0.8, { phase: KP.down, u: 0.5, t: 0.5 })).toBe(0);
    expect(knockMotion(0.8, { phase: KP.react, u: 0.5, t: 0.5 })).toBe(0);
  });

  it('lies flat when down, upright when back on the feet, and the pose is finite throughout', () => {
    const b: KnockBody = { tilt: 0, roll: 0, air: 0, spin: 0 };
    const out = new Float32Array(POSE);
    for (const s of [0.15, 0.45, 0.95]) {
      const len = knockLength(s, 0.7);
      for (let t = 0; t < len; t += 0.05) {
        const smp = knockAt(s, 0.7, t);
        knockBody(s, 0.7, smp, 1.2, b);
        knockPose(out, 0, s, 0.7, smp, t);
        for (const v of out) expect(Number.isFinite(v)).toBe(true);
        expect(Number.isFinite(b.tilt + b.roll + b.air + b.spin)).toBe(true);
        expect(b.air).toBeGreaterThanOrEqual(0);
        if (smp.phase === KP.down) expect(b.tilt).toBeCloseTo(Math.PI / 2, 5);
        if (smp.phase >= KP.rise) { expect(b.tilt).toBe(0); expect(b.spin).toBe(0); }
      }
    }
  });

  it('shouts a word', () => {
    for (let r = 0; r < 1; r += 0.05) expect(shoutFor(r).length).toBeGreaterThan(1);
  });
});

describe('knockdowns in the crowd', () => {
  /** A walker on the north side of the stub ring and a rider coming in from the south at `speed`. */
  function rideInto(chaos: ChaosLink | null, speed: number, seconds: number, each?: (sim: PeopleSim) => void) {
    const world = makeStubWorld();
    const sim = new PeopleSim(world, sharedFor(world), { seed: 1, density: 1, auto: false });
    sim.chaos = chaos;
    const g = sim.graph;
    sim.spawnWalker(g.nearest(-31, 31, 2), g.nearest(31, 31, 2), 25);
    const x0 = sim.x[0], z0 = sim.z[0];
    const player = { x: x0, z: z0 - 14, vx: 0, vz: speed, onBike: true };
    const c = ctx({ player });
    let hit = false;
    const steps = Math.round(seconds / c.dt);
    for (let s = 0; s < steps; s++) {
      if (!hit && sim.n) {
        const dx = sim.x[0] - player.x, dz = sim.z[0] - player.z, d = Math.hypot(dx, dz);
        player.vx = (speed * dx) / d; player.vz = (speed * dz) / d;
        if (d < 0.4) hit = true;
      } else if (hit) { player.vx *= 0.9; player.vz *= 0.9; }
      player.x += player.vx * c.dt;
      player.z += player.vz * c.dt;
      sim.step(c);
      each?.(sim);
    }
    return sim;
  }

  it('normal play (no chaos link): a fast rider only makes people stagger, never knocks anyone down', () => {
    let staggered = false;
    rideInto(null, 10, 6, (s) => {
      expect(s.state[0]).not.toBe(ST.knock);
      if (s.state[0] === ST.stagger) staggered = true;
    });
    expect(staggered).toBe(true);
  });

  it('in Scooter Chaos a fast hit knocks them down, they get back up and walk on, and it is reported', () => {
    const link = chaosLink();
    let knocked = false, resumed = false, maxDown = 0, downFor = 0;
    rideInto(link, 9, 12, (s) => {
      if (!s.n) return;
      if (s.state[0] === ST.knock) { knocked = true; downFor += 1 / 30; maxDown = Math.max(maxDown, downFor); } else {
        downFor = 0;
        if (knocked && s.state[0] === ST.walk) resumed = true;
      }
      expect(Number.isFinite(s.x[0]) && Number.isFinite(s.z[0])).toBe(true);
    });
    expect(knocked).toBe(true);
    expect(resumed).toBe(true);
    expect(maxDown).toBeLessThanOrEqual(MAX_KNOCK + 0.1);
    const hits = link.events.filter((e) => e.type === 'hit');
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0].sev).toBeGreaterThan(HARD);
    expect(hits[0].chain).toBe(0);
    // They said something when they got up.
    expect(link.events.some((e) => e.type === 'shout' && !e.onlooker)).toBe(true);
  });

  it('a gentle bump is a stumble, not a fall', () => {
    const link = chaosLink();
    rideInto(link, 2.4, 10);
    const hit = link.events.find((e) => e.type === 'hit');
    expect(hit).toBeDefined();
    expect(hit!.sev).toBeLessThan(LIGHT);
  });

  it('a flying person bowls over the people they land on (chain)', () => {
    const world = makeStubWorld();
    const link = chaosLink();
    const sim = new PeopleSim(world, sharedFor(world), { seed: 3, density: 1, auto: false });
    sim.chaos = link;
    const g = sim.graph;
    const a = g.nearest(-31, 31, 2), b = g.nearest(31, 31, 2);
    sim.spawnWalker(a, b, 20);
    sim.spawnWalker(a, b, 21.2);
    sim.spawnWalker(a, b, 22.4);
    // Knock the first straight along the line of the others.
    const ux = sim.x[1] - sim.x[0], uz = sim.z[1] - sim.z[0], l = Math.hypot(ux, uz);
    sim.knock(0, 1, ux / l, uz / l, 0, false);
    const c = ctx();
    for (let s = 0; s < 60; s++) sim.step(c);
    const chains = link.events.filter((e) => e.type === 'hit' && e.chain > 0);
    expect(chains.length).toBeGreaterThanOrEqual(1);
    // And after a while everyone is up.
    for (let s = 0; s < 30 * 14; s++) sim.step(c);
    for (let i = 0; i < sim.n; i++) expect(sim.state[i]).not.toBe(ST.knock);
  });

  it('nobody stays down in a long pile-up: repeated hits are shrugged off past the cap', () => {
    const world = makeStubWorld();
    const link = chaosLink();
    const sim = new PeopleSim(world, sharedFor(world), { seed: 5, density: 1, auto: false });
    sim.chaos = link;
    const g = sim.graph;
    sim.spawnWalker(g.nearest(-31, 31, 2), g.nearest(31, 31, 2), 20);
    const c = ctx();
    let downFor = 0, maxDown = 0;
    for (let s = 0; s < 30 * 30; s++) {
      if (sim.n && s % 20 === 0) sim.knock(0, 0.9, 1, 0, 0, false);
      sim.step(c);
      if (sim.n && sim.state[0] === ST.knock) downFor += c.dt; else downFor = 0;
      maxDown = Math.max(maxDown, downFor);
    }
    expect(maxDown).toBeLessThan(MAX_KNOCK * 2.2);
  });
});

import { squashSpring, knockBody as kbFn, knockAt as kaFn } from './knock';

describe('knockdown squash and stretch', () => {
  it('squashes at the impact, overshoots into a stretch and settles', () => {
    expect(squashSpring(0.3, 0)).toBeCloseTo(0.7, 6);
    let maxS = 0;
    for (let t = 0; t < 0.3; t += 0.01) maxS = Math.max(maxS, squashSpring(0.3, t));
    expect(maxS).toBeGreaterThan(1.02);
    expect(Math.abs(squashSpring(0.3, 0.6) - 1)).toBeLessThan(0.02);
    expect(squashSpring(0, 0.1)).toBe(1);
  });
  it('the body stretch stays in a sane range through every knockdown and ends at 1', () => {
    const out = { tilt: 0, roll: 0, air: 0, spin: 0 } as { tilt: number; roll: number; air: number; spin: number; stretch?: number };
    for (const sev of [0.1, 0.4, 0.7, 0.95]) {
      for (let t = 0; t < 7; t += 0.02) {
        kbFn(sev, 0.3, kaFn(sev, 0.3, t), 0, out);
        expect(out.stretch).toBeGreaterThan(0.5);
        expect(out.stretch).toBeLessThan(1.3);
      }
      kbFn(sev, 0.3, kaFn(sev, 0.3, 20), 0, out);
      expect(out.stretch).toBe(1);
    }
  });
});
