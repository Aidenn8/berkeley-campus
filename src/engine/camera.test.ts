import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createPhysics } from './physics';
import { flatSource } from './physics/testWorld';
import { CROWN_CLEAR, createCameraRig, SIDE_CLEAR } from './camera';

const target = (x: number, z: number) => ({ position: new THREE.Vector3(x, 0, z), yaw: 0, speed: 0, onBike: false });
const still = { lookX: 0, lookY: 0, zoom: 0, moveX: 0, moveY: 0, moveZ: 0, fast: false };

function rigWith(collider: Parameters<ReturnType<typeof createPhysics>['addCollider']>[0]) {
  const physics = createPhysics(flatSource());
  physics.addCollider(collider);
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.25, 1000);
  const rig = createCameraRig(camera, physics, () => 0);
  return { camera, rig };
}

describe('follow camera side clearance', () => {
  it('keeps the lens off a trunk it is not looking through', () => {
    // Trunk 0.3 m beside where the camera would sit 5.5 m behind the player (looking north, -z).
    const { camera, rig } = rigWith({ kind: 'cylinder', center: [0.45, 5.4], radius: 0.25, yMin: -0.5, yMax: 6 });
    rig.setOrbit(0, 0.18, 5.5);
    rig.snap(target(0, 0));
    for (let i = 0; i < 30; i++) rig.update(1 / 60, still, target(0, 0), false);
    const d = Math.hypot(camera.position.x - 0.45, camera.position.z - 5.4) - 0.25;
    expect(d).toBeGreaterThanOrEqual(SIDE_CLEAR - 0.02);
  });

  it('stays further from a trunk whose fork is just below the lens', () => {
    const { camera, rig } = rigWith({ kind: 'cylinder', center: [0.6, 5.4], radius: 0.25, yMin: -0.5, yMax: 1.9 });
    rig.setOrbit(0, 0.18, 5.5);
    rig.snap(target(0, 0));
    for (let i = 0; i < 30; i++) rig.update(1 / 60, still, target(0, 0), false);
    expect(camera.position.y).toBeGreaterThan(1.95);
    const d = Math.hypot(camera.position.x - 0.6, camera.position.z - 5.4) - 0.25;
    expect(d).toBeGreaterThanOrEqual(CROWN_CLEAR - 0.02);
  });

  it('leaves the camera alone in the open', () => {
    const { camera, rig } = rigWith({ kind: 'cylinder', center: [20, 20], radius: 0.25, yMin: -0.5, yMax: 6 });
    rig.setOrbit(0, 0.18, 5.5);
    rig.snap(target(0, 0));
    for (let i = 0; i < 30; i++) rig.update(1 / 60, still, target(0, 0), false);
    expect(camera.position.x).toBeCloseTo(0, 5);
  });
});
