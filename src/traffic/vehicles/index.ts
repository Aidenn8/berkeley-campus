/**
 * Vehicles: the simulation (sim.ts) on World.traffic, drawn by the instanced renderer (render.ts). Installs the
 * live traffic signals into shared.signals, reads walkers' crossing use and writes vehicles' crossing traffic,
 * brakes for the player and pushes the player out of any vehicle they walk into.
 */
import * as THREE from 'three';
import type { StartVehicles } from '../types';
import { crowdFocus } from '../focus';
import { makeCone, setCone, frustumHalfAngle } from '../../world/cull';
import { VehicleSim, type PlayerInput } from './sim';
import { createVehicleRenderer, type VehicleRenderer } from './render';
import { LANDMARKS } from '../../landmarks/registry';

export interface VehicleDebug {
  sim: VehicleSim;
  renderer: VehicleRenderer;
  /** Smoothed simulation time per frame (ms). */
  simMs: number;
  /** Pause the simulation (drawing goes on). */
  frozen: boolean;
}

export const startVehicles: StartVehicles = (engine, world, shared, density) => {
  const group = new THREE.Group();
  group.name = 'vehicles';
  engine.scene.add(group);
  const t = world.traffic;
  if (!t || t.edges.length === 0) {
    return { group, count: () => 0, setDensity: () => {}, dispose: () => { group.removeFromParent(); } };
  }
  const sim = new VehicleSim(t, {
    seed: 1,
    heightAt: (x, z) => world.heightAt(x, z),
    crossingUse: shared.crossingUse,
    crossingTraffic: shared.crossingTraffic,
    bays: [...(world.details?.aisles?.flatMap((a) => a.bays) ?? []), ...triples(world.groundDetail?.bays)],
  });
  shared.signals = sim.signals;
  keepViewsClear(sim, (x, z) => world.heightAt(x, z));
  // Road cyclists (people) keep out of cars and buses through this.
  shared.vehiclePushOut = (x, y, z, r, out) => sim.pushOut(x, y, z, r, out);
  const renderer = createVehicleRenderer(engine, sim, group);
  let dens = density;
  const debug: VehicleDebug = { sim, renderer, simMs: 0, frozen: false };
  // For dev tools: scene.getObjectByName('vehicles').userData.debug.
  group.userData.debug = debug;

  const view = makeCone();
  const camPos = new THREE.Vector3(), fwd = new THREE.Vector3();
  const last = new THREE.Vector3(NaN, 0, 0);
  const player: PlayerInput = { x: 0, y: 0, z: 0, vx: 0, vz: 0, radius: 0.35 };
  const push = { x: 0, z: 0 };
  const focus = new THREE.Vector3(), look = new THREE.Vector3();

  const off = engine.onUpdate((dt) => {
    const cam = engine.camera;
    if (!engine.paused && !debug.frozen && dt > 0) {
      // Title flyover and photo mode: traffic round what the camera sees (the walker is parked meanwhile).
      const follow = engine.cameraRig.mode === 'follow';
      const p = follow ? engine.player.position : crowdFocus(cam, (x, z) => world.heightAt(x, z), focus, look);
      const moved = Number.isNaN(last.x) ? 0 : Math.hypot(p.x - last.x, p.z - last.z);
      // Velocity for cars following a cycling player (a teleport is not a speed).
      if (moved < 5) { player.vx = (p.x - last.x) / dt || 0; player.vz = (p.z - last.z) / dt || 0; } else { player.vx = 0; player.vz = 0; }
      last.copy(p);
      // Off follow the focus point is no one: lifted well clear so no car brakes for it.
      player.x = p.x; player.y = follow ? p.y : p.y + 50; player.z = p.z;
      player.radius = engine.player.onBike ? 0.75 : 0.35;
      cam.getWorldPosition(camPos);
      cam.getWorldDirection(fwd);
      setCone(view, camPos.x, camPos.y, camPos.z, fwd.x, fwd.y, fwd.z, frustumHalfAngle(cam.fov, cam.aspect) + 0.15);
      const t0 = performance.now();
      sim.step({ dt, hours: engine.env.hours, density: dens, player, view, cyclists: shared.roadCyclists ?? null });
      debug.simMs += (performance.now() - t0 - debug.simMs) * 0.1;
      // Walked into a vehicle: step back out of it.
      if (follow && sim.pushOut(p.x, p.y, p.z, player.radius, push)) {
        p.x += push.x;
        p.z += push.z;
      }
    }
    renderer.update(cam, engine.quality, engine.env.night);
  });

  const view0 = {
    group,
    count: () => sim.count(),
    setDensity(d: number) { dens = Math.max(0, d); },
    dispose() { off(); renderer.dispose(); shared.vehiclePushOut = undefined; },
    debug,
  };
  return view0;
};

/** x, z and yaw in turn as triples. */
const triples = (v: readonly number[] = []) => Array.from({ length: Math.floor(v.length / 3) }, (_, i) => [v[3 * i], v[3 * i + 1], v[3 * i + 2]] as const);

/**
 * The landmarks' camera views (title flyover, photo angles) near the ground open without a parked car in the
 * foreground: no parked cars within 15 m of the camera or of the point 10 m ahead of it.
 */
function keepViewsClear(sim: VehicleSim, heightAt: (x: number, z: number) => number): void {
  const spots: [number, number][] = [];
  for (const l of LANDMARKS) {
    for (const v of l.views ?? []) {
      if (v.pos[1] - heightAt(v.pos[0], v.pos[2]) > 12) continue;
      const dx = v.target[0] - v.pos[0], dz = v.target[2] - v.pos[2], len = Math.hypot(dx, dz) || 1;
      spots.push([v.pos[0], v.pos[2]], [v.pos[0] + (dx / len) * 10, v.pos[2] + (dz / len) * 10]);
    }
  }
  const r2 = 15 * 15;
  for (let i = sim.parked.length - 1; i >= 0; i--) {
    const p = sim.parked[i];
    if (spots.some(([x, z]) => (p.x - x) ** 2 + (p.z - z) ** 2 < r2)) sim.parked.splice(i, 1);
  }
}
