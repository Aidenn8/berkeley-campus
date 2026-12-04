/**
 * People: walkers and cyclists on the walking network and kerb lanes near the player (sim.ts), drawn as an
 * instanced, vertex-animated crowd (render.ts). Reads the walk signals and vehicles at crossings from
 * TrafficShared and writes how many people are on or stepping onto each crossing.
 */
import type { StartPeople, SimView } from '../types';
import { createSharedUniforms } from '../../world/uniforms';
import * as THREE from 'three';
import { crowdFocus } from '../focus';
import { PeopleSim, type SolidWorld, type StepContext } from './sim';
import { CrowdRenderer } from './render';
import { weekdayOf } from './schedule';

export interface PeopleView extends SimView {
  readonly sim: PeopleSim;
  readonly view: CrowdRenderer;
  /** Smoothed simulation + pose cost per frame, ms. */
  simMs(): number;
  /** The same split: simulation step and pose/instance writes, ms. */
  costMs(): { step: number; draw: number };
}

export const startPeople: StartPeople = (engine, world, shared, density): PeopleView => {
  const sim = new PeopleSim(world, shared, { seed: 1, density });
  // At runtime the engine's physics is a PhysicsWorld: walkers keep out of its colliders (props, walls).
  const phys = engine.physics as unknown as {
    capsuleFree?: (x: number, y: number, z: number, r?: number, h?: number) => boolean;
    pushOut?: (pos: THREE.Vector3, r: number, h: number) => boolean;
  };
  // The vehicle simulation (started before people) installs its push-out on the shared state; road cyclists use
  // it to brake behind cars and buses and keep out of them. They publish themselves in shared.roadCyclists.
  const vpush = shared.vehiclePushOut;
  if (vpush) sim.vehicles = { pushOut: vpush };
  if (typeof phys.capsuleFree === 'function' && typeof phys.pushOut === 'function') {
    const cf = phys.capsuleFree.bind(phys), po = phys.pushOut.bind(phys);
    // Feet go on what is walked on (decks, terraces, stairs), not on the bare ground under it.
    const solids: SolidWorld = { capsuleFree: cf, pushOut: (pos, r, h) => po(pos as THREE.Vector3, r, h), groundAt: engine.physics.groundAt.bind(engine.physics) };
    sim.solids = solids;
  }
  const view = new CrowdRenderer(createSharedUniforms(engine));
  engine.scene.add(view.group);
  const player = { x: engine.player.position.x, z: engine.player.position.z, vx: 0, vz: 0, onBike: false };
  const ctx: StepContext = {
    dt: 0, hours: engine.env.hours, weekday: weekdayOf(new Date()), player,
    inView: (x, y, z) => view.inView(x, y, z),
  };
  const camBerth = { x: 0, z: 0, r: 3 };
  let dayCheck = 0, ms = 0, stepMs = 0, drawMs = 0;
  let lastHours = engine.env.hours;
  const focus = new THREE.Vector3(), look = new THREE.Vector3();
  const off = engine.onUpdate((dt, t) => {
    const t0 = performance.now();
    // The crowd lives round the player, or, for the title flyover and photo mode, round what the camera sees.
    const pp = engine.cameraRig.mode === 'follow' ? engine.player.position
      : crowdFocus(engine.camera, (x, z) => world.heightAt(x, z), focus, look);
    const mx = pp.x - player.x, mz = pp.z - player.z;
    const jump = mx * mx + mz * mz > 30 * 30;
    // A teleport, or a scripted camera cutting to another spot: start over there, as on a fresh load.
    ctx.cut = engine.cameraRig.mode === 'follow' ? jump : mx * mx + mz * mz > 60 * 60;
    player.vx = dt > 0 && !jump ? mx / dt : 0;
    player.vz = dt > 0 && !jump ? mz / dt : 0;
    player.x = pp.x; player.z = pp.z;
    player.onBike = engine.player.onBike;
    ctx.dt = dt;
    ctx.hours = engine.env.hours;
    // A clock jump (settings, Scooter Chaos, a bench) to a busier hour fills the streets at once.
    const dh = Math.abs(ctx.hours - lastHours);
    if (Math.min(dh, 24 - dh) > 0.2 && sim.target(ctx.hours, ctx.weekday) > sim.nearCount * 1.3) sim.rewarm();
    lastHours = ctx.hours;
    dayCheck -= dt;
    if (dayCheck <= 0) { ctx.weekday = weekdayOf(new Date()); dayCheck = 60; }
    // Title flyover and photo mode: a camera near the ground gets a berth, so no one walks through the lens.
    const cam = engine.camera.position;
    if (engine.cameraRig.mode !== 'follow' && cam.y - world.heightAt(cam.x, cam.z) < 4) {
      camBerth.x = cam.x; camBerth.z = cam.z;
      camBerth.r = 3;
      ctx.camera = camBerth;
    } else if (engine.cameraRig.mode === 'follow') {
      // Following the player: keep the stretch between the lens and the player clear, so nobody walks across the
      // shot right in front of the camera and hides the player.
      const pl = engine.player.position, dx = cam.x - pl.x, dz = cam.z - pl.z, d = Math.hypot(dx, dz);
      if (d < 9 && cam.y - pl.y < 6) {
        camBerth.x = pl.x + dx * 0.55; camBerth.z = pl.z + dz * 0.55; camBerth.r = d * 0.5 + 0.8;
        ctx.camera = camBerth;
      } else ctx.camera = null;
    } else ctx.camera = null;
    view.updateView(engine.camera);
    sim.step(ctx);
    const t1 = performance.now();
    view.update(sim, engine.quality, t);
    const t2 = performance.now();
    stepMs += (t1 - t0 - stepMs) * 0.05;
    drawMs += (t2 - t1 - drawMs) * 0.05;
    ms += (t2 - t0 - ms) * 0.05;
  });
  view.group.userData.people = { sim, view, simMs: () => ms, costMs: () => ({ step: stepMs, draw: drawMs }) };
  return {
    group: view.group,
    sim,
    view,
    simMs: () => ms,
    costMs: () => ({ step: stepMs, draw: drawMs }),
    count: () => sim.n,
    setDensity: (d) => sim.setDensity(d),
    dispose: () => { off(); view.dispose(); },
  };
};

