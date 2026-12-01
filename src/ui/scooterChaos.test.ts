// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Engine } from '../engine/types';
import type { World } from '../data/types';
import { createPhysics } from '../engine/physics';
import { flatSource } from '../engine/physics/testWorld';
import { createPlayer } from '../engine/player';
import { createCameraRig } from '../engine/camera';
import { createTimeControl } from '../engine/time';
import type { TrafficView } from '../traffic/types';
import type { ChaosLink } from '../traffic/people/sim';
import { chaosStore } from '../game/scooterChaos';
import { createScooterChaos, hotspot } from './scooterChaos';

/** The parts of the engine the mode touches, made of the real player, camera rig and clock on a flat world. */
function fakeEngine() {
  const src = flatSource();
  const physics = createPhysics(src);
  const scene = new THREE.Scene();
  const player = createPlayer(physics, scene);
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.25, 4000);
  const cameraRig = createCameraRig(camera, physics, () => 0);
  const time = createTimeControl();
  const updates = new Set<(dt: number) => void>();
  const engine = {
    scene, camera, player, cameraRig, time, physics,
    env: { get hours() { return time.getHours(); } },
    input: { held: () => false },
    onUpdate(fn: (dt: number) => void) { updates.add(fn); return () => updates.delete(fn); },
  } as unknown as Engine;
  const world = { ...src, traffic: undefined, places: [] } as unknown as World;
  return { engine, world, player, scene, camera, time };
}

function fakeTraffic() {
  const sim = { chaos: null as ChaosLink | null, n: 0, roads: { inside: () => false } };
  const traffic = { people: { sim }, vehicles: { group: { userData: {} } } } as unknown as TrafficView;
  return { traffic, sim };
}

function mount(storage: Storage | null = null) {
  const f = fakeEngine();
  const { traffic, sim } = fakeTraffic();
  const root = document.createElement('div');
  let left = 0;
  const ui = createScooterChaos(root, root, f.engine, f.world, {
    touch: false, traffic, rig: null, audio: null, soundOn: () => false,
    store: chaosStore(storage), onLeave: () => { left++; },
  });
  return { ...f, ui, root, sim, left: () => left };
}

describe('Scooter Chaos mode', () => {
  it('starting sets a busy hour, the scooter ride and the crowd link; leaving restores all of it', () => {
    const m = mount();
    m.time.setLive();
    const step0 = m.player.step;
    const dist0 = 7, pitch0 = 0.3;
    (m.engine.cameraRig as unknown as { setOrbit(y: number, p: number, d: number): void }).setOrbit(0, pitch0, dist0);
    expect(m.player.onBike).toBe(false);

    m.ui.start();
    expect(m.ui.active).toBe(true);
    expect(m.time.mode).toBe('fixed');
    const h = m.time.getHours();
    expect(Math.abs(h - (10 + 52 / 60)) < 1e-6 || Math.abs(h - (15 + 52 / 60)) < 1e-6 || h === 17.5).toBe(true);
    expect(m.player.step).not.toBe(step0);
    expect(m.player.onBike).toBe(true);
    expect(m.sim.chaos).not.toBeNull();
    expect(m.player.object.getObjectByName('scooter')).toBeDefined();
    expect(m.root.querySelector('.bk-chaos')!.hasAttribute('hidden')).toBe(false);
    expect(m.ui.run.phase).toBe('countdown');

    // Ride a little (the countdown holds the scooter still, then it goes).
    const input = { moveX: 0, moveY: 1, sprint: false, jumpHeld: false, jumpPressed: false, camYaw: m.player.yaw };
    for (let k = 0; k < 60; k++) { m.player.step(1 / 60, input); m.ui.update(1 / 60, true); }
    expect(m.player.state.speed).toBe(0);
    for (let k = 0; k < 200; k++) { m.player.step(1 / 60, input); m.ui.update(1 / 60, true); }
    expect(m.ui.run.phase).toBe('running');
    expect(m.player.state.speed).toBeGreaterThan(3);

    m.ui.stop();
    expect(m.ui.active).toBe(false);
    expect(m.time.mode).toBe('live');
    expect(m.player.step).toBe(step0);
    expect(m.player.onBike).toBe(false);
    expect(m.sim.chaos).toBeNull();
    expect(m.player.object.getObjectByName('scooter')).toBeUndefined();
    expect(m.engine.cameraRig.distance).toBeCloseTo(dist0, 5);
    expect(m.engine.cameraRig.pitch).toBeCloseTo(pitch0, 5);
    expect(m.root.querySelector('.bk-chaos')!.hasAttribute('hidden')).toBe(true);
    expect(m.ui.run.phase).toBe('idle');
    // Walking works again.
    for (let k = 0; k < 30; k++) m.player.step(1 / 60, input);
    expect(m.player.state.mode).not.toBe('bike');
  });

  it('restores a fixed clock to the hour it was at, and keeps the bike if you were on one', () => {
    const m = mount();
    m.time.setHours(21.25);
    m.player.setBike(true);
    m.ui.start();
    m.ui.start(); // ride again: still one level of saved state
    m.ui.stop();
    expect(m.time.mode).toBe('fixed');
    expect(m.time.getHours()).toBeCloseTo(21.25, 6);
    expect(m.player.onBike).toBe(true);
  });

  it('stop without start, and double stop, change nothing', () => {
    const m = mount();
    m.time.setHours(9);
    const step0 = m.player.step;
    m.ui.stop();
    m.ui.stop();
    expect(m.time.getHours()).toBeCloseTo(9, 6);
    expect(m.player.step).toBe(step0);
    expect(m.sim.chaos).toBeNull();
  });

  it('the end card keys: R rides again, Enter leaves', () => {
    const m = mount();
    expect(m.ui.key('KeyR')).toBe(false);
    m.ui.start();
    expect(m.ui.key('KeyR')).toBe(false); // nothing to ride again from mid-run
    const input = { moveX: 0, moveY: 0, sprint: false, jumpHeld: false, jumpPressed: false, camYaw: 0 };
    for (let k = 0; k < 60 * 95; k++) { m.player.step(1 / 60, input); m.ui.update(1 / 60, true); }
    expect(m.ui.run.phase).toBe('done');
    expect(m.ui.key('Enter')).toBe(true);
    expect(m.left()).toBe(1);
    expect(m.ui.key('KeyR')).toBe(true);
    expect(m.ui.run.phase).toBe('countdown');
  });

  it('the run clock stops while the game is paused', () => {
    const m = mount();
    m.ui.start();
    for (let k = 0; k < 60 * 4; k++) m.ui.update(1 / 60, true);
    const left = m.ui.run.left;
    for (let k = 0; k < 60 * 5; k++) m.ui.update(1 / 60, false);
    expect(m.ui.run.left).toBe(left);
  });

  it('starts on Sproul in the morning', () => {
    const { world } = fakeEngine();
    expect(hotspot(world, 10.9)).toEqual({ x: -150, z: 218, yaw: -0.45 });
  });
});
