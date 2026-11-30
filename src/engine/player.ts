/**
 * The Player the contract exposes: a thin wrapper over the physics controller that also owns what is
 * drawn for the player (a capsule placeholder until a character rig is attached).
 */
import * as THREE from 'three';
import type { Player } from './types';
import type { CharacterRig, CharacterState } from '../character/types';
import { PLAYER_HEIGHT, PLAYER_RADIUS, PlayerController, type ControlInput, type PhysicsWorld } from './physics';

export interface PlayerImpl extends Player {
  readonly controller: PlayerController;
  readonly object: THREE.Object3D;
  step(dt: number, input: ControlInput): void;
  /** Positions the capsule or the rig at the feet and advances the rig's animation. */
  sync(dt: number): void;
  setCharacter(rig: CharacterRig): void;
  dispose(): void;
}

function makeCapsule(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'player capsule';
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe9e2d0, roughness: 0.6 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x2f4b7c, roughness: 0.5 });
  const len = PLAYER_HEIGHT - 2 * PLAYER_RADIUS;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(PLAYER_RADIUS, len, 6, 16), bodyMat);
  body.position.y = PLAYER_HEIGHT / 2;
  // A visor so you can see which way it faces (-z).
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.2), accentMat);
  visor.position.set(0, PLAYER_HEIGHT - 0.32, -0.26);
  const bike = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 1.7), accentMat);
  bike.name = 'bike';
  bike.position.y = 0.45;
  bike.visible = false;
  for (const m of [body, visor, bike]) { m.castShadow = true; m.receiveShadow = true; }
  g.add(body, visor, bike);
  return g;
}

export function createPlayer(physics: PhysicsWorld, scene: THREE.Scene): PlayerImpl {
  const controller = new PlayerController(physics);
  const capsule = makeCapsule();
  const bikeMesh = capsule.getObjectByName('bike') as THREE.Object3D;
  scene.add(capsule);
  let rig: CharacterRig | null = null;
  let object: THREE.Object3D = capsule;
  let enabled = true;

  const player: PlayerImpl = {
    controller,
    get object() { return object; },
    get position() { return controller.position; },
    get yaw() { return controller.yaw; },
    set yaw(v: number) { controller.yaw = v; },
    get state(): CharacterState { return controller.state; },
    get onBike() { return controller.onBike; },
    get enabled() { return enabled; },
    set enabled(v: boolean) { enabled = v; },
    teleport(x, z, yaw) { controller.teleport(x, z, yaw); },
    setBike(on) { controller.setBike(on); },
    step(dt, input) { controller.step(dt, input); },
    sync(dt) {
      object.position.copy(controller.position);
      object.rotation.y = controller.yaw;
      if (rig) rig.update(dt, controller.state);
      else {
        // The placeholder shows the bike and its lean; a real rig animates lean itself from state.lean.
        bikeMesh.visible = controller.onBike;
        capsule.rotation.set(0, controller.yaw, controller.onBike ? -controller.state.lean : 0, 'YXZ');
      }
    },
    setCharacter(r) {
      if (rig === r) return;
      if (rig) scene.remove(rig.root);
      rig = r;
      scene.remove(capsule);
      object = r.root;
      r.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      scene.add(r.root);
      player.sync(0);
    },
    dispose() {
      scene.remove(capsule);
      capsule.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
      });
      if (rig) scene.remove(rig.root);
    },
  };
  return player;
}
